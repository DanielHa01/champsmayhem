import { eligibleSlots } from '../engine/draft.ts';
import { restoreSave } from '../engine/save.ts';
import { teamPower } from '../engine/power.ts';
import { SLOTS, type GameData, type RunState } from '../engine/types.ts';
import { winsNeeded } from '../engine/simulation.ts';
import { completionDay, localDay, winStreak } from './stats.ts';
import { requiredAwards, type Condition } from './achievements.ts';
export const PROGRESS_KEY = 'cm:progress';
export interface ArchivedRun { id: string; completedAt: string; dateEstimated?: boolean; run: RunState }
export interface ProgressStore { version: 2; runs: ArchivedRun[] }
export interface CardCollection { drafts: number; wins: number; mvps: number; firstDraft: string; firstWin?: string; firstMvp?: string; firstDraftEstimated?: boolean; firstWinEstimated?: boolean; firstMvpEstimated?: boolean; runIds: string[] }
export interface Unlock { at: string; runId: string; dateEstimated?: boolean }
export interface Progress { targets: Partial<Record<Condition, number>>; collection: Record<string, CardCollection>; unlocked: Record<string, Unlock>; values: Partial<Record<Condition, number>> }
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
  const targets: Progress['targets'] = { completionist: requiredAwards.length };
  const sizes = new Map<string, number>();
  const collectible = data.cards.filter(card => eligibleSlots(card).length);
  targets.draft50 = collectible.length;
  for (const card of collectible) {
    sizes.set(card.team_version_id, (sizes.get(card.team_version_id) ?? 0) + 1);
  }
  if (sizes.size) {
    targets.fullRoster = targets.goldenGeneration = Math.min(...sizes.values());
  }
  const champions = new Map<string, number>();
  const mvps = new Map<string, number>();
  const years = new Map<string, Set<number>>();
  const days = winStreak();
  const today = localDay(new Date());
  let wins = 0, discoveries = 0, championCards = 0, mvpCards = 0;
  function advanceTeam(counts: Map<string, number>, team: string, key: 'fullRoster' | 'goldenGeneration') {
    const count = (counts.get(team) ?? 0) + 1;
    counts.set(team, count);
    const size = sizes.get(team)!;
    if (!targets[key] || count / size > (values[key] ?? 0) / targets[key]) {
      values[key] = count;
      targets[key] = size;
    }
  }
  for (const entry of [...entries].sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt))) {
    const { run } = entry;
    if (seen.has(entry.id) || run.status === 'active' || run.error || !run.history.length) continue;
    seen.add(entry.id);
    const cards = SLOTS.map(s => data.cardById.get(run.roster[s]!));
    if (cards.some(c => !c)) continue;
    const roster = cards.filter(c => c !== undefined);
    const won = run.status === 'champion';
    completed++;
    streak = won ? streak + 1 : 0;
    for (const card of roster) {
      if (!eligibleSlots(card).length) continue;
      const stats = collection[card.id] ??= { drafts: 0, wins: 0, mvps: 0, firstDraft: entry.completedAt, firstDraftEstimated: entry.dateEstimated, runIds: [] };
      stats.drafts++; stats.runIds.push(entry.id);
      if (won) { stats.wins++; if (!stats.firstWin) { stats.firstWin = entry.completedAt; stats.firstWinEstimated = entry.dateEstimated; } }
      const awardedMvp = won && card.id === run.mvpCardId;
      if (awardedMvp) {
        stats.mvps++;
        if (!stats.firstMvp) {
          stats.firstMvp = entry.completedAt;
          stats.firstMvpEstimated = entry.dateEstimated;
        }
      }
      if (stats.drafts === 1) discoveries++;
      if (won && stats.wins === 1) {
        championCards++;
        advanceTeam(champions, card.team_version_id, 'fullRoster');
      }
      values.cardWins = Math.max(values.cardWins ?? 0, stats.wins);
      if (awardedMvp && stats.mvps === 1) {
        mvpCards++;
        advanceTeam(mvps, card.team_version_id, 'goldenGeneration');
        const editions = years.get(card.player_id) ?? new Set<number>();
        editions.add(card.year);
        years.set(card.player_id, editions);
        values.mvpYears = Math.max(values.mvpYears ?? 0, editions.size);
      }
    }

    if (won) {
      wins++;
      const day = completionDay(entry);
      if (day <= today) days.add(day);
    }
    const final = run.history.find(s => s.stage === 'final');
    const last = final?.maps.at(-1);
    const deciding = (series: RunState['history'][number]) => series.maps.length === 2 * winsNeeded(series.stage) - 1;
    const order = final?.maps.map(map => map.winner === 'user' ? 'W' : 'L').join('');
    const bo5 = !!final && winsNeeded(final.stage) === 3 && deciding(final);
    const checks: Partial<Record<Condition, boolean>> = {
      firstWin: won,
      noMapsLost: won && run.history.every(s => s.score[1] === 0),
      finalSweep: won && final?.score[1] === 0, finalDecider: won && final?.score[1] === 2,
      upset: won && !!final && teamPower(roster.map(c => c.overall_rating!)).power < final.opponent.power,
      noRerolls: won && run.rerolls === 3, lastChance: won && run.rerolls === 0,
      fiveYears: won && new Set(roster.map(c => c.year)).size === 5,
      fiveTeams: won && new Set(roster.map(c => c.team_id)).size === 5,
      lowestMvp: won && roster.find(c => c.id === run.mvpCardId)?.overall_rating === Math.min(...roster.map(c => c.overall_rating!)),
      redemption: won && previousGroupLoss, groupLoss: won && run.groupLosses > 0,
      perfectFinal: final?.maps.some(map => map.score[0] === 13 && map.score[1] === 0),
      airport: run.history.some(series => series.maps.some(map => map.score[0] === 0 && map.score[1] === 13)),
      reverseSweep: bo5 && order === 'LLWWW' && final.winner === 'user',
      choke: bo5 && order === 'WWLLL' && final.winner === 'opponent',
      overtime: final?.maps.some(map => map.score[0] > 13 && map.score[0] === map.score[1] + 2),
      heartbreaker: !!final && deciding(final) && final.winner === 'opponent' && last?.winner === 'opponent' &&
        last.score[1] > 13 && last.score[1] === last.score[0] + 2,
      longWay: won && ['qf', 'sf', 'final'].every(stage =>
        run.history.some(series => series.stage === stage && series.winner === 'user' && deciding(series))),
    };
    Object.assign(values, {
      streak2: Math.min(2, streak), streak5: Math.min(5, streak), streak10: streak,
      draft50: discoveries, champion100: championCards, mvpCards,
      complete50: completed, completed, wins, daily: days.best,
    });
    const credit = { at: entry.completedAt, runId: entry.id, dateEstimated: entry.dateEstimated };
    for (const item of requiredAwards) {
      if (unlocked[item.id]) continue;
      const target = item.target ?? targets[item.condition];
      const earned = item.year ? won && roster.every(card => card.year === item.year)
        : target ? (values[item.condition] ?? 0) >= target : checks[item.condition];
      if (earned) unlocked[item.id] = credit;
    }
    if (!unlocked.completionist) {
      values.completionist = Object.keys(unlocked).length;
      if (values.completionist === requiredAwards.length) unlocked.completionist = credit;
    }
    previousGroupLoss = run.status === 'eliminated' && run.history.at(-1)?.stage === 'group';
  }
  return { collection, unlocked, values, targets };
}
function readEntries(raw: string, data: GameData, skipped?: unknown[]): ProgressStore {
  const value = JSON.parse(raw);
  if (!value || ![1, 2].includes(value.version) || !Array.isArray(value.runs)) throw new Error('Unsupported history format. Existing history was kept.');
  function validate(entry: ArchivedRun): ArchivedRun {
    if (!entry || typeof entry.completedAt !== 'string' || !Number.isFinite(Date.parse(entry.completedAt))) throw new Error('Invalid history date.');
    const restored = restoreSave(JSON.stringify(entry.run), data);
    if (!restored.ok) throw new Error(restored.error);
    if (restored.state.status === 'active') throw new Error('History can only contain completed tournaments.');
    return { id: runId(restored.state), completedAt: new Date(entry.completedAt).toISOString(), dateEstimated: entry.dateEstimated === true, run: { ...restored.state, recap: false, screen: 'results' } };
  }
  const merged = new Map<string, ArchivedRun>();
  for (const rawEntry of value.runs) {
    try {
      const entry = validate(rawEntry);
      if (!merged.has(entry.id)) merged.set(entry.id, entry);
    } catch (error) {
      if (!skipped) throw error;
      skipped.push(rawEntry);
    }
  }
  return { version: 2, runs: [...merged.values()].sort((a, b) => a.completedAt.localeCompare(b.completedAt)) };
}

export function readLocalProgress(raw: string | null, data: GameData) {
  const skipped: unknown[] = [];
  const store = raw === null ? emptyProgress() : readEntries(raw, data, skipped);
  return { store, skipped };
}

export function importProgress(raw: string, current: ProgressStore, data: GameData): ProgressStore {
  const incoming = readEntries(raw, data);
  const known = new Set(current.runs.map(entry => entry.id));
  const additions = incoming.runs.filter(entry => !known.has(entry.id));
  if (!additions.length) return current;
  return { version: 2, runs: [...current.runs, ...additions].sort((a, b) => a.completedAt.localeCompare(b.completedAt)) };
}
