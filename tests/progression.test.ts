import { describe, expect, it } from 'vitest';
import { createRun, reduceRun } from '../src/engine/state.ts';
import { getLegalSlots } from '../src/engine/draft.ts';
import { SLOTS, type RunState } from '../src/engine/types.ts';
import { syntheticGameData } from './fixtures.ts';
import { ACHIEVEMENTS } from '../src/features/achievements.ts';
import { addCompletedRun, emptyProgress, rebuildProgress, importProgress, runId } from '../src/features/progression.ts';
const data = syntheticGameData();
function completed(seed: number): RunState {
  let run = createRun(seed, data);
  for (let i = 0; i < 5; i++) {
    const card = run.offers.flatMap(id => data.teamById.get(id)!.player_card_ids).map(id => data.cardById.get(id)!).find(c => getLegalSlots(c, run.roster, data).length)!;
    run = reduceRun(run, { type: 'PICK', cardId: card.id, slot: getLegalSlots(card, run.roster, data)[0], pick: i }, data);
  }
  run = reduceRun(run, { type: 'START_TOURNAMENT' }, data);
  while (run.status === 'active') {
    run = reduceRun(run, { type: 'SIMULATE', ordinal: run.ordinal }, data);
    if (run.error) throw new Error(run.error);
    run = reduceRun(run, { type: 'SKIP' }, data);
    run = reduceRun(run, { type: 'ADVANCE', ordinal: run.ordinal }, data);
  }
  return run;
}
describe('completed-run progression', () => {
  it('records only completed runs and never counts refresh/import processing twice', () => {
    const active = createRun(1, data);
    expect(addCompletedRun(emptyProgress(), active, data, '2026-01-01T00:00:00.000Z')).toEqual(emptyProgress());
    const run = completed(1);
    const first = addCompletedRun(emptyProgress(), run, data, '2026-01-01T00:00:00.000Z');
    expect(first.runs).toHaveLength(1);
    expect(addCompletedRun(first, run, data, '2026-02-01T00:00:00.000Z')).toEqual(first);
    const progress = rebuildProgress(first.runs, data);
    for (const slot of SLOTS) expect(progress.collection[run.roster[slot]!].drafts).toBe(1);
    expect(Object.keys(progress.collection)).toHaveLength(5);
    expect(runId(run)).toBe(first.runs[0].id);
    expect(rebuildProgress([], data).collection).toEqual({});
  });
  it('backfills champion awards, collection and consecutive streaks in chronological order', () => {
    let winner = completed(1);
    for (let seed = 2; winner.status !== 'champion' && seed < 300; seed++) winner = completed(seed);
    expect(winner.status).toBe('champion');
    const store = addCompletedRun(emptyProgress(), winner, data, '2026-01-01T00:00:00.000Z');
    const progress = rebuildProgress(store.runs, data);
    expect(progress.unlocked['world-champion']).toMatchObject({ runId: runId(winner) });
    expect(progress.unlocked['trust-your-instincts']).toBeDefined();
    expect(progress.collection[winner.mvpCardId!].mvps).toBe(1);
    expect(Object.values(progress.collection).every(c => c.wins === 1)).toBe(true);
    expect(new Set(ACHIEVEMENTS.map(a => a.id)).size).toBe(ACHIEVEMENTS.length);
  });
  it('rejects malformed imported archives without overwriting the current history', () => {
    expect(() => importProgress('{broken', emptyProgress(), data)).toThrow();
    expect(() => importProgress(JSON.stringify({ version: 1, runs: [{ run: {} }] }), emptyProgress(), data)).toThrow();
  });
});

// Synthetic terminal summaries isolate achievement predicates; they are not historical outcomes.
function awardFixture(options: Partial<RunState> = {}) {
  const run = completed(1);
  run.status = 'champion'; run.groupWins = 2; run.groupLosses = 0; run.rerolls = 3;
  run.mvpCardId = run.roster.duelist;
  run.history = [{ ...run.history[0], stage: 'final', score: [3, 0], winner: 'user', opponent: { ...run.history[0].opponent, power: 90 } }];
  return Object.assign(run, options);
}
function syntheticEntries(runs: RunState[]) { return runs.map((run, i) => ({ id: `synthetic-run-${i}`, completedAt: `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`, run })); }
it('evaluates map perfection, final scores, rerolls, lower-power MVP and prior group redemption', () => {
  const perfect = awardFixture();
  const result = rebuildProgress(syntheticEntries([perfect]), data).unlocked;
  for (const id of ['world-champion', 'invincible', 'clean-sweep', 'trust-your-instincts']) expect(result[id], id).toBeDefined();
  const decider = awardFixture({ rerolls: 2, groupLosses: 1 }); decider.history[0].score = [3, 2];
  const lower = SLOTS.map(s => data.cardById.get(decider.roster[s]!)!).sort((a, b) => a.overall_rating! - b.overall_rating!)[0]; decider.mvpCardId = lower.id;
  const groupLoss = awardFixture({ status: 'eliminated', mvpCardId: null }); groupLoss.history[0].stage = 'group';
  const backfill = rebuildProgress(syntheticEntries([groupLoss, decider]), data).unlocked;
  for (const id of ['redemption', 'the-long-road', 'down-to-the-wire', 'unlikely-hero']) expect(backfill[id], id).toBeDefined();
  expect(backfill['invincible']).toBeUndefined(); expect(backfill['clean-sweep']).toBeUndefined(); expect(backfill['trust-your-instincts']).toBeUndefined();
});
it('counts streaks in time order, resets them on elimination, and does not give loss-state MVP credit', () => {
  const winner = awardFixture(), loss = awardFixture({ status: 'eliminated' });
  const entries = syntheticEntries([winner, winner, winner, winner, winner]);
  const progress = rebuildProgress([...entries].reverse(), data);
  expect(progress.unlocked['back-to-back'].runId).toBe('synthetic-run-1');
  expect(progress.unlocked.dynasty.runId).toBe('synthetic-run-4');
  const interrupted = rebuildProgress(syntheticEntries([winner, loss, winner]), data);
  expect(interrupted.unlocked['back-to-back']).toBeUndefined();
  const lossOnly = rebuildProgress(syntheticEntries([loss]), data);
  expect(Object.values(lossOnly.collection).every(c => c.mvps === 0 && c.wins === 0)).toBe(true);
});
it('keeps editions of the same stable player distinct and imports v1 once without trusting award totals', () => {
  const winner = awardFixture();
  const first = data.cardById.get(winner.roster.duelist!)!;
  const alternate = { ...first, id: `${first.id}:another-edition`, year: 2026 };
  const pool = syntheticGameData([...data.cards, alternate]);
  const second = { ...winner, roster: { ...winner.roster, duelist: alternate.id }, mvpCardId: alternate.id };
  const progress = rebuildProgress(syntheticEntries([winner, second]), pool);
  expect(progress.collection[first.id].drafts).toBe(1); expect(progress.collection[alternate.id].drafts).toBe(1);
  const real = completed(3);
  const store = addCompletedRun(emptyProgress(), real, data, '2026-01-01T00:00:00.000Z');
  const imported = importProgress(JSON.stringify({ ...store, version: 1, unlocked: { fake: {} } }), emptyProgress(), data);
  expect(imported.version).toBe(2); expect(importProgress(JSON.stringify(store), imported, data).runs).toHaveLength(1);
  expect(rebuildProgress(imported.runs, data).unlocked.fake).toBeUndefined();
});

it('unlocks year/organization composition awards independently and requires tournament victory', () => {
  const old = awardFixture(); old.roster = Object.fromEntries(SLOTS.map((slot, i) => [slot, data.cards[i].id])) as RunState['roster'];
  expect(rebuildProgress(syntheticEntries([old]), data).unlocked['old-school']).toBeDefined();
  expect(rebuildProgress(syntheticEntries([old]), data).unlocked['team-loyalty']).toBeDefined();
  const across = awardFixture(); across.roster = Object.fromEntries(SLOTS.map((slot, i) => [slot, data.cards[i * 5 + i].id])) as RunState['roster'];
  const diverse = syntheticGameData(data.cards.map((card, i) => ({ ...card, team_id: `synthetic-organization-${i}` })));
  const awards = rebuildProgress(syntheticEntries([across]), diverse).unlocked;
  expect(awards['across-the-eras']).toBeDefined(); expect(awards['international-squad']).toBeDefined();
  expect(awards['against-all-odds']).toBeDefined();
  across.status = 'eliminated';
  expect(Object.keys(rebuildProgress(syntheticEntries([across]), diverse).unlocked)).toHaveLength(0);
});

it('cumulative goals count unique historical cards, survive backfill, and rebuild after deletion', async () => {
  const { syntheticLineup } = await import('./fixtures.ts');
  const cards = Array.from({ length: 20 }, (_, i) => syntheticLineup(89, 2021, `synthetic-collection-${i}`)).flat();
  const pool = syntheticGameData(cards);
  const base = awardFixture();
  const runs = Array.from({ length: 50 }, (_, i) => ({ ...base, seed: i, roster: Object.fromEntries(SLOTS.map((slot, index) => [slot, cards[(i % 20) * 5 + index].id])) as RunState['roster'] }));
  const entries = runs.map((run, i) => ({ id: `synthetic-collection-run-${i}`, completedAt: new Date(Date.UTC(2026, 0, i + 1)).toISOString(), run }));
  const progress = rebuildProgress(entries, pool);
  for (const id of ['talent-scout', 'veteran-manager', 'champion-collector']) expect(progress.unlocked[id], id).toBeDefined();
  expect(progress.values).toMatchObject({ draft50: 100, champion100: 100, complete50: 50 });
  expect(rebuildProgress(entries.slice(0, -1), pool).unlocked['veteran-manager']).toBeUndefined();
  expect(rebuildProgress([...entries, ...entries], pool)).toEqual(progress);
});
