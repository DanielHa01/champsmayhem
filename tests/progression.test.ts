import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Achievements } from '../src/features/Progression.tsx';
import * as stats from '../src/features/stats.ts';
import { readLocalProgress } from '../src/features/progression.ts';
import { decodeProgress, updateProgress } from '../src/features/storage.ts';
import type { ArchivedRun } from '../src/features/progression.ts';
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
  it('unlocks the group comeback award on a simulated championship after a group loss', () => {
    let run = completed(1);
    for (let seed = 2; (run.status !== 'champion' || run.groupLosses !== 1) && seed <= 500; seed++) {
      run = completed(seed);
    }
    expect(run.status).toBe('champion');
    expect(run.history.filter(series => series.stage === 'group' && series.winner === 'opponent')).toHaveLength(1);
    const progress = addCompletedRun(emptyProgress(), run, data, '2026-01-01T00:00:00.000Z');
    expect(rebuildProgress(progress.runs, data).unlocked['the-long-road']).toMatchObject({ runId: runId(run) });
  });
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
  expect(rebuildProgress(syntheticEntries([old]), data).unlocked['team-loyalty']).toBeUndefined();
  const across = awardFixture(); across.roster = Object.fromEntries(SLOTS.map((slot, i) => [slot, data.cards[i * 5 + i].id])) as RunState['roster'];
  const diverse = syntheticGameData(data.cards.map((card, i) => ({ ...card, team_id: `synthetic-organization-${i}` })));
  const awards = rebuildProgress(syntheticEntries([across]), diverse).unlocked;
  expect(awards['across-the-eras']).toBeDefined(); expect(awards['international-squad']).toBeDefined();
  expect(awards['against-all-odds']).toBeDefined();
  across.status = 'eliminated';
  const loss = rebuildProgress(syntheticEntries([across]), diverse).unlocked;
  expect(loss['across-the-eras']).toBeUndefined();
  expect(loss['international-squad']).toBeUndefined();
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


describe('Stats from synthetic archived tournaments', () => {
  const run = completed(1);
  function entry(day: number, win = true, id = String(day)): ArchivedRun {
    return {
      id, completedAt:new Date(2026, 2, day, 12).toISOString(),
      run:{...run, status:win?'champion':'eliminated'}
    };
  }
  const today = stats.localDay(new Date(2026,2,12));
  it('keeps yesterday through today and resets after a full missed day', () => {
    const runs = [entry(9),entry(9,true,'second'),entry(10),entry(11,false,'loss'),entry(11)];
    expect(stats.daily(runs,today)).toMatchObject({current:3,best:3,most:2,secured:false});
    expect(stats.daily(runs,today+1)).toMatchObject({current:0,best:3});
    expect(stats.daily([...runs,entry(12)],today)).toMatchObject({current:4,best:4,secured:true});
    expect(stats.daily([...runs,entry(13)],today+1)).toMatchObject({current:1,best:3});
    expect(stats.monday(today)).toBe(today-3);
    expect(stats.overview(stats.completed(runs)).longest).toBe(3);
  });
  it('uses local midnight, excludes estimated dates and applies inclusive calendar windows', () => {
    const before = new Date(2026,2,11,23,59,59,999);
    const after = new Date(before.getTime()+1);
    expect(stats.localDay(before)).toBe(today-1);
    expect(stats.localDay(after)).toBe(today);
    const estimated = {...entry(12),dateEstimated:true};
    expect(stats.daily([estimated],today).current).toBe(0);
    const runs = [entry(5),entry(6),estimated];
    expect(stats.inRange(runs,today,7)).toEqual([runs[1]]);
    expect(stats.inRange(runs,today,0)).toHaveLength(3);
    expect(stats.timeline(runs,30).points).toHaveLength(2);
    expect(stats.timeline(runs,90).points).toHaveLength(1);
    expect(stats.timeline(runs,0).points).toHaveLength(1);
  });
  it('deduplicates completed runs, ignores abandoned runs and rebuilds after deletion', () => {
    const first = entry(12);
    const active = {...entry(11),run:createRun(2,data)};
    const list = stats.completed([first,first,active]);
    expect(list).toHaveLength(1);
    expect(stats.daily(list,today).current).toBe(1);
    expect(stats.daily(list.filter(row=>row.id!==first.id),today).current).toBe(0);
    expect(stats.overview([]).used).toBe(0);
  });
  it('counts stage attempts, maps and rerolls once per applicable outcome', () => {
    const loss = entry(10,false), win = entry(11);
    loss.run.rerolls=1;
    win.run.rerolls=3;
    const result = stats.overview([loss,win]);
    expect(result.used).toBe(2);
    expect(result.rolls[0]).toEqual({played:1,wins:1});
    expect(result.rolls[2]).toEqual({played:1,wins:0});
    expect(result.stages.group.played).toBe(2);
    expect(result.stages.final.played).toBe(run.history.some(item=>item.stage==='final')?2:0);
    expect(result.maps.played).toBe(run.history.reduce((n,item)=>n+2*item.maps.length,0));
    expect(stats.overview([{...win,run:{...win.run,rerolls:NaN}}]).used).toBeNull();
  });
  it('combines editions, preserving assigned slots and unordered pair counts', () => {
    const picks = stats.drafts([entry(1),entry(2,false)],data);
    const first = picks[0];
    picks[5].card = {...first.card,id:'synthetic-other-version',year:first.card.year+1};
    expect(stats.players(picks,false)).toHaveLength(6);
    expect(stats.players(picks,true)).toHaveLength(5);
    const summary = stats.drafting([...picks.slice(0,5),...picks.slice(5).reverse()]);
    expect(summary.pairs).toHaveLength(10);
    expect(summary.pairs.every(row=>row.played===2 && row.wins===1)).toBe(true);
    expect(summary.slots.get(first.slot)?.get(first.card.player_id)?.played).toBe(2);
    expect(summary.teams.reduce((n,team)=>n+team.count,0)).toBe(10);
  });
});

describe('local history recovery', () => {
  function memoryStorage(initial: string | null) {
    let raw = initial;
    return {
      getItem: () => raw,
      setItem: (_key: string, value: string) => { raw = value; },
    };
  }

  it('retains invalid records while restoring valid achievements and saving later runs', async () => {
    const first = addCompletedRun(emptyProgress(), completed(41), data, '2026-01-01T00:00:00.000Z');
    const invalid = { ...first.runs[0], run: { ...first.runs[0].run, fingerprint: 'older-release' } };
    const raw = JSON.stringify({ version: 2, runs: [invalid, ...first.runs] });
    expect(() => importProgress(raw, emptyProgress(), data)).toThrow();
    const storage = memoryStorage(raw);
    await updateProgress(storage, data, current => addCompletedRun(current, completed(2), data, '2026-01-02'));
    const restored = readLocalProgress(await decodeProgress(storage.getItem()!), data);
    expect(restored.skipped).toEqual([invalid]);
    expect(restored.store.runs).toHaveLength(2);
    const awards = rebuildProgress(first.runs, data).unlocked;
    expect(Object.keys(awards).length).toBeGreaterThan(0);
    expect(rebuildProgress(restored.store.runs, data).unlocked).toMatchObject(awards);
  });

  it('merges overlapping saves once and keeps deletions when another run arrives', async () => {
    const storage = memoryStorage(null);
    const save = (seed: number) => updateProgress(storage, data, current =>
      addCompletedRun(current, completed(seed), data, new Date(2026, 0, seed).toISOString()));
    await Promise.all([save(1), save(2), save(1)]);
    const read = async () => readLocalProgress(await decodeProgress(storage.getItem()!), data).store.runs.map(entry => entry.run.seed);
    expect(await read()).toEqual([1, 2]);
    await Promise.all([
      updateProgress(storage, data, current => ({ version: 2, runs: current.runs.filter(entry => entry.run.seed !== 1) })),
      save(3),
    ]);
    expect(await read()).toEqual([2, 3]);
  });

  it('leaves unreadable archives intact', async () => {
    const storage = memoryStorage('{broken');
    await expect(updateProgress(storage, data, () => emptyProgress())).rejects.toThrow();
    expect(storage.getItem()).toBe('{broken');
  });
});

// Synthetic archives exercise cumulative thresholds without simulating calendar time.
describe('expanded achievement archive', () => {
  const win = awardFixture({ rerolls: 0 });
  const loss = { ...win, status: 'eliminated' as const, mvpCardId: null };
  function dated(runs: RunState[]) {
    return runs.map((run, index) => ({
      id: String(index), run, completedAt: new Date(2020, 0, index + 1, 12).toISOString(),
    }));
  }

  it('backfills imported champion history with stable award IDs and no invented daily dates', () => {
    let champion = completed(1);
    for (let seed = 2; seed <= 300 && champion.status !== 'champion'; seed++) champion = completed(seed);
    expect(champion.status).toBe('champion');
    const store = addCompletedRun(emptyProgress(), champion, data, '2020-01-01T12:00:00Z', true);
    const legacy = JSON.stringify({ ...store, version: 1, unlocked: { 'team-loyalty': {}, completionist: {} } });
    const migrated = importProgress(legacy, emptyProgress(), data);
    const result = rebuildProgress(migrated.runs, data);
    expect(result.unlocked['world-champion']).toMatchObject({runId: runId(champion), dateEstimated:true});
    expect(result.unlocked['star-player']).toMatchObject({runId: runId(champion), dateEstimated:true});
    expect(result.unlocked['team-loyalty']).toBeUndefined();
    expect(result.unlocked.completionist).toBeUndefined();
    expect(result.values.daily).toBe(0);
    const roundTrip = importProgress(JSON.stringify(migrated), emptyProgress(), data);
    expect(rebuildProgress(roundTrip.runs, data)).toEqual(result);
  });

  it('replays unique completed runs in order, keeping historical daily best across gaps', () => {
    const entries = dated(Array<RunState>(100).fill(win));
    const duplicateDay = { ...entries[0], id: 'second' };
    const interruption = { ...entries[0], id: 'loss', run: loss };
    const estimated = { ...entries[2], dateEstimated: true };
    expect(rebuildProgress([entries[0], duplicateDay, interruption, entries[1], estimated], data).values.daily).toBe(2);
    const result = rebuildProgress([...entries, entries[0], { ...interruption, completedAt: '2022-01-01' }].reverse(), data);
    expect(result.values).toMatchObject({ completed: 101, wins: 100, streak10: 0, daily: 100, cardWins: 100, mvpCards: 1 });
    for (const award of ACHIEVEMENTS.filter(a => a.category === 'Daily Streak' || ['completed','wins','streak10','cardWins'].includes(a.condition))) {
      expect(result.unlocked[award.id]?.runId, award.name).toBe(String(award.target! - 1));
    }
    expect(result.unlocked['last-chance']).toBeDefined();
    expect(rebuildProgress(dated([win, win, loss, ...Array<RunState>(9).fill(win)]), data).unlocked['dynasty-builder']).toBeUndefined();
    expect(rebuildProgress(dated([loss]), data).unlocked['last-chance']).toBeUndefined();
  });

  it('counts each edition once, even with repeated MVP wins, and excludes undraftable cards', async () => {
    const { syntheticLineup } = await import('./fixtures.ts');
    const teams = Array.from({length: 70}, (_, i) => syntheticLineup(89, 2021, 'mock-' + i));
    const cards = teams.flat();
    const pool = syntheticGameData([...cards, { ...cards[0], id: 'ineligible', draft_eligible: false, overall_rating: null }]);
    const runs = teams.flatMap(team => team.map(card => ({
      ...win, mvpCardId: card.id,
      roster: Object.fromEntries(SLOTS.map((slot,i) => [slot, team[i].id])) as RunState['roster'],
    })));
    const entries = dated(runs);
    const result = rebuildProgress([...entries, ...entries], pool);
    expect(result.values).toMatchObject({ draft50: 350, champion100: 350, mvpCards: 350, cardWins: 5 });
    expect(result.targets.draft50).toBe(350);
    for (const item of ACHIEVEMENTS.filter(item => item.group)) {
      const count = item.target ?? result.targets[item.condition]!;
      const index = item.group === 'MVP' ? count - 1 : (Math.ceil(count / 5) - 1) * 5;
      if (['cardWins', 'mvpYears'].includes(item.condition)) continue;
      expect(result.unlocked[item.id]?.runId, item.name).toBe(String(index));
    }
    expect(result.unlocked['franchise-player']).toBeUndefined();
    expect(result.unlocked['timeless-talent']).toBeUndefined();
    expect(result.unlocked.completionist).toBeUndefined();
    expect(result.targets.completionist).toBe(ACHIEVEMENTS.length - 1);
    expect(result.values.completionist).toBe(Object.keys(result.unlocked).length);
  });

  it('uses stable identities across years and collects one team edition across different runs', async () => {
    const { syntheticLineup } = await import('./fixtures.ts');
    const teams = [2021,2022,2023].map(year => syntheticLineup(86, year, 'same'));
    for (const team of teams) team[0].player_id = 'same-player';
    const pool = syntheticGameData(teams.flat());
    const runs = SLOTS.map((_, i) => {
      const picks = SLOTS.map((_, j) => teams[i === j ? 0 : 1][j]);
      return { ...win, mvpCardId: picks[i].id, roster: Object.fromEntries(SLOTS.map((s,j) => [s,picks[j].id])) as RunState['roster'] };
    });
    const partial = rebuildProgress(dated(runs.slice(0,4)), pool);
    expect(partial.values.goldenGeneration).toBe(4);
    expect(partial.targets.goldenGeneration).toBe(5);
    expect(partial.unlocked['golden-generation']).toBeUndefined();
    const result = rebuildProgress(dated(runs), pool);
    expect(result.unlocked['full-roster']).toBeDefined();
    expect(result.unlocked['golden-generation']).toBeDefined();
    const editions = teams.map(team => ({ ...win, mvpCardId: team[0].id,
      roster: Object.fromEntries(SLOTS.map((s,j) => [s,team[j].id])) as RunState['roster'] }));
    expect(rebuildProgress(dated([...editions.slice(0,2), editions[0]]), pool).unlocked['timeless-talent']).toBeUndefined();
    expect(rebuildProgress(dated(editions), pool).unlocked['timeless-talent']).toBeDefined();
  });

  it('unlocks Completionist on the last active requirement and rebuilds after deletion', async () => {
    const { syntheticLineup } = await import('./fixtures.ts');
    const teams = Array.from({ length: 70 }, (_, i) => syntheticLineup(80, 2021 + i % 6, 'archive-' + i));
    for (const team of teams.slice(0, 3)) team[0].player_id = 'returning';
    const pool = syntheticGameData(teams.flat());
    const titles = teams.flatMap(team => team.map(card => ({
      ...win, mvpCardId: card.id,
      roster: Object.fromEntries(SLOTS.map((slot,i) => [slot,team[i].id])) as RunState['roster'],
      history: [series('WWW')],
    })));
    const group = series('LL', 'group');
    group.maps[0].score = [0,13];
    const lossFinal = series('WWLLL');
    lossFinal.maps[4].score = [12,14];
    const final = series('LLWWW');
    final.maps[2].score = [13,0];
    final.maps[3].score = [14,12];
    const mixed = Object.fromEntries(SLOTS.map((slot,i) => [slot,teams[i][i].id])) as RunState['roster'];
    const history = dated([
      { ...titles[0], status:'eliminated', mvpCardId:null, history:[group] },
      { ...titles[0], rerolls:3, groupLosses:1, roster:mixed, history:[series('WLW','qf'),series('WLW','sf'),final] },
      { ...titles[0], status:'eliminated', mvpCardId:null, history:[lossFinal] },
      ...titles, ...Array<RunState>(4).fill(titles[0]),
    ]);
    const before = rebuildProgress(history.slice(0,-1),pool);
    expect(before.unlocked.completionist).toBeUndefined();
    const all = rebuildProgress(history,pool);
    expect(ACHIEVEMENTS.filter(item => !all.unlocked[item.id]).map(item => item.name)).toEqual([]);
    expect(all.unlocked.completionist.runId).toBe(history.at(-1)!.id);
    expect(all.values.completionist).toBe(ACHIEVEMENTS.length - 1);
    const later = rebuildProgress([...history, {...history[0], id:'another', completedAt:'2023-01-01'}],pool);
    expect(later.unlocked.completionist).toEqual(all.unlocked.completionist);
    expect(later.values.completionist).toBe(ACHIEVEMENTS.length - 1);
  });

  it('verifies all six deciding sequences per side and both shutouts in seeded finals', async () => {
    const { planSeries } = await import('../src/engine/scores.ts');
    const { seriesStreams, createRng } = await import('../src/engine/random.ts');
    const paths = new Set<string>();
    const seen = new Set<string>();
    for (let seed = 1; seed <= 10000; seed++) {
      const streams = seriesStreams(createRng(seed));
      const series = planSeries('final', 90, 90, streams.outcome, streams.scores);
      const path = series.maps.map(map => map.winner === 'user' ? 'W' : 'L').join('');
      if (series.maps.length === 5) paths.add(path);
      if (series.maps.at(-1)?.winner !== series.winner || series.maps.length !== series.score[0] + series.score[1]) throw new Error(path);
      for (const map of series.maps) seen.add(map.score.join('-'));
    }
    expect(paths.size).toBe(12);
    expect([...seen]).toEqual(expect.arrayContaining(['13-0','0-13','14-12','12-14']));
  });

  function series(path: string, stage: RunState['stage'] = 'final') {
    const maps = [...path].map(letter => ({
      ...win.history[0].maps[0], winner: letter === 'W' ? 'user' as const : 'opponent' as const,
      score: (letter === 'W' ? [13, 7] : [7, 13]) as [number, number],
    }));
    const wins = maps.filter(map => map.winner === 'user').length;
    return { ...win.history[0], stage, maps, winner: maps.at(-1)!.winner, score: [wins, maps.length - wins] as [number, number] };
  }
  function evaluate(...history: RunState['history']) {
    const base = history.at(-1)!.winner === 'user' ? win : loss;
    return rebuildProgress(dated([{ ...base, history }]), data).unlocked;
  }
  it('distinguishes ordered reverse sweeps from ordinary deciding series', () => {
    expect(evaluate(series('LLWWW'))['never-back-down']).toBeDefined();
    expect(evaluate(series('WWLLL'))['generational-choke']).toBeDefined();
    expect(evaluate(series('WLWLW'))['never-back-down']).toBeUndefined();
    expect(evaluate(series('LWLWL'))['generational-choke']).toBeUndefined();
    expect(evaluate(series('WLW','qf'),series('LWW','sf'),series('LLWWW'))['the-long-way-home']).toBeDefined();
    expect(evaluate(series('WW','qf'),series('LWW','sf'),series('LLWWW'))['the-long-way-home']).toBeUndefined();
  });
  it('credits maps on losses and requires a deciding overtime defeat for Heartbreaker', () => {
    const final = series('WWLLL');
    final.maps[0].score = [13,0];
    final.maps[1].score = [15,13];
    final.maps[2].score = [12,14];
    const awards = evaluate(final);
    expect(awards['perfect-final']).toBeDefined();
    expect(awards['overtime-hero']).toBeDefined();
    expect(awards.heartbreaker).toBeUndefined();
    final.maps[4].score = [12,14];
    expect(evaluate(final).heartbreaker).toBeDefined();
    const short = series('WLLL');
    short.maps[3].score = [12,14];
    expect(evaluate(short).heartbreaker).toBeUndefined();
    const group = series('LL','group');
    group.maps[0].score = [0,13];
    expect(evaluate(group)['airport-speedrun']).toBeDefined();
    expect(evaluate(group)['perfect-final']).toBeUndefined();
  });
});


it('renders every active award, grouped collection and live archive targets', () => {
  const progress = rebuildProgress([], data);
  const html = renderToStaticMarkup(createElement(Achievements, {progress}));
  expect(new Set(ACHIEVEMENTS.map(item => item.id)).size).toBe(ACHIEVEMENTS.length);
  expect(html.match(/achievement-card locked/g)).toHaveLength(ACHIEVEMENTS.length);
  for (const label of ['Player Collection · Discovery','Player Collection · Champion','Player Collection · MVP','Daily Streak']) expect(html).toContain('>' + label + '<');
  expect(html).toContain('0/' + progress.targets.draft50);
  expect(html).toContain('0/' + (ACHIEVEMENTS.length - 1));
  expect(html).not.toContain('Team Loyalty');
});
