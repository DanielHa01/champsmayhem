import { eligibleSlots } from '../engine/draft.ts';
import { restoreSave } from '../engine/save.ts';
import { teamPower } from '../engine/power.ts';
import { SLOTS, type GameData, type RunState } from '../engine/types.ts';
import { ACHIEVEMENTS, type Condition } from './achievements.ts';
export const PROGRESS_KEY = 'cm:progress';
export interface ArchivedRun { id: string; completedAt: string; dateEstimated?: boolean; run: RunState }
export interface ProgressStore { version: 2; runs: ArchivedRun[] }
export interface CardCollection { drafts: number; wins: number; mvps: number; firstDraft: string; firstWin?: string; firstMvp?: string; firstDraftEstimated?: boolean; firstWinEstimated?: boolean; firstMvpEstimated?: boolean; runIds: string[] }
export interface Unlock { at: string; runId: string; dateEstimated?: boolean }
export interface Progress { collection: Record<string, CardCollection>; unlocked: Record<string, Unlock>; values: Partial<Record<Condition, number>> }
export const emptyProgress = (): ProgressStore => ({ version: 2, runs: [] });
// The entire deterministic identity avoids collisions from a short hash/seed alone.
export function runId(run: RunState) { return `${run.fingerprint}:${run.seed}:${SLOTS.map(s => run.roster[s]).join('|')}:${run.rngState}`; }
export function addCompletedRun(store: ProgressStore, run: RunState, data: GameData, completedAt: string, dateEstimated = false): ProgressStore {
  if (run.status === 'active' || !run.history.length || run.error || store.runs.some(entry => entry.id === runId(run)) || !SLOTS.every(s => data.cardById.has(run.roster[s]!))) return store;
  return { version: 2, runs: [...store.runs, { id: runId(run), completedAt, dateEstimated, run: { ...run, recap: false, screen: 'results' } }] };
}
export function rebuildProgress(entries: ArchivedRun[], data: GameData): Progress {
  const collection: Progress['collection'] = {}, unlocked: Progress['unlocked'] = {}, values: Progress['values'] = {};
  let streak = 0, previousGroupLoss = false, completed = 0;
  const seen = new Set<string>();
  for (const entry of [...entries].sort((a, b) => a.completedAt.localeCompare(b.completedAt))) {
    const { run } = entry;
    if (seen.has(entry.id) || run.status === 'active') continue;
    seen.add(entry.id);
    const cards = SLOTS.map(s => data.cardById.get(run.roster[s]!));
    if (cards.some(c => !c)) continue;
    const roster = cards.filter(c => c !== undefined);
    const won = run.status === 'champion'; completed++; streak = won ? streak + 1 : 0;
    for (const card of roster) {
      if (!eligibleSlots(card).length) continue;
      const stats = collection[card.id] ??= { drafts: 0, wins: 0, mvps: 0, firstDraft: entry.completedAt, firstDraftEstimated: entry.dateEstimated, runIds: [] };
      stats.drafts++; stats.runIds.push(entry.id);
      if (won) { stats.wins++; if (!stats.firstWin) { stats.firstWin = entry.completedAt; stats.firstWinEstimated = entry.dateEstimated; } }
      if (won && card.id === run.mvpCardId) { stats.mvps++; if (!stats.firstMvp) { stats.firstMvp = entry.completedAt; stats.firstMvpEstimated = entry.dateEstimated; } }
    }
    const final = run.history.find(s => s.stage === 'final');
    const draftCount = Object.keys(collection).length;
    const championCount = Object.values(collection).filter(c => c.wins > 0).length;
    const conditions: Record<Condition, boolean> = {
      firstWin: won, streak2: streak >= 2, streak5: streak >= 5,
      noMapsLost: won && run.history.every(s => s.score[1] === 0),
      finalSweep: won && final?.score[1] === 0, finalDecider: won && final?.score[1] === 2,
      upset: won && !!final && teamPower(roster.map(c => c.overall_rating!)).power < final.opponent.power,
      noRerolls: won && run.rerolls === 3, year2021: won && roster.every(c => c.year === 2021),
      fiveYears: won && new Set(roster.map(c => c.year)).size === 5,
      fiveTeams: won && new Set(roster.map(c => c.team_id)).size === 5,
      oneTeam: won && new Set(roster.map(c => c.team_id)).size === 1,
      lowestMvp: won && roster.find(c => c.id === run.mvpCardId)?.overall_rating === Math.min(...roster.map(c => c.overall_rating!)),
      redemption: won && previousGroupLoss, groupLoss: won && run.groupLosses > 0,
      draft50: draftCount >= 50, complete50: completed >= 50, champion100: championCount >= 100,
    };
    Object.assign(values, { streak2: Math.min(2, streak), streak5: Math.min(5, streak), draft50: draftCount, complete50: completed, champion100: championCount });
    for (const definition of ACHIEVEMENTS) if (conditions[definition.condition] && !unlocked[definition.id]) unlocked[definition.id] = { at: entry.completedAt, runId: entry.id, dateEstimated: entry.dateEstimated };
    previousGroupLoss = run.status === 'eliminated' && run.history.at(-1)?.stage === 'group';
  }
  return { collection, unlocked, values };
}
export function importProgress(raw: string, current: ProgressStore, data: GameData): ProgressStore {
  const value = JSON.parse(raw);
  if (!value || ![1, 2].includes(value.version) || !Array.isArray(value.runs)) throw new Error('Unsupported history format. Existing history was kept.');
  // Validate the whole import before merging any of it; never trust exported award totals.
  const incoming: ArchivedRun[] = value.runs.map((entry: ArchivedRun) => {
    if (!entry || typeof entry.completedAt !== 'string' || !Number.isFinite(Date.parse(entry.completedAt))) throw new Error('Invalid history date.');
    const restored = restoreSave(JSON.stringify(entry.run), data);
    if (!restored.ok) throw new Error(restored.error);
    if (restored.state.status === 'active') throw new Error('History can only contain completed tournaments.');
    return { id: runId(restored.state), completedAt: new Date(entry.completedAt).toISOString(), dateEstimated: entry.dateEstimated === true, run: { ...restored.state, recap: false, screen: 'results' as const } };
  });
  const merged = new Map(current.runs.map(entry => [entry.id, entry]));
  for (const entry of incoming) if (!merged.has(entry.id)) merged.set(entry.id, entry);
  return { version: 2, runs: [...merged.values()].sort((a, b) => a.completedAt.localeCompare(b.completedAt)) };
}
