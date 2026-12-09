import assert from 'node:assert/strict';
import { getSlotPools } from '../src/engine/draft.ts';
import { buildBroadcast, commentaryForMap, DEFAULT_COMMENTARY, validateBroadcast } from '../src/engine/commentary.ts';
import { CANDIDATE_VISITS, mapSlotPools, searchRosters } from '../src/engine/opponent.ts';
import { POWER_UNITS } from '../src/engine/power.ts';
import { restoreSave } from '../src/engine/save.ts';
import { championMvp, ledger } from '../src/engine/simulation.ts';
import { createRun, prepareSeriesAction, reduceRun } from '../src/engine/state.ts';
import { ENGINE_VERSION, SLOTS, type CompleteRoster } from '../src/engine/types.ts';
import { describeRoster, readPreparedData } from './validate-data.ts';

const trials = Number(process.argv[2] ?? 10_000);
assert(Number.isInteger(trials) && trials > 0 && trials <= 100_000);
const { data, sha256 } = readPreparedData(process.argv[3]);
const started = performance.now();

function correlation() {
  let xx = 0, yy = 0, xy = 0, observations = 0;
  return {
    // Center within each tournament: a longer run must not manufacture a
    // correlation merely by giving all five players more rounds and mentions.
    add(impact: number[], mentions: number[]) {
      const meanX = impact.reduce((a, b) => a + b, 0) / 5;
      const meanY = mentions.reduce((a, b) => a + b, 0) / 5;
      impact.forEach((x, i) => {
        const dx = x - meanX, dy = mentions[i] - meanY;
        xx += dx * dx; yy += dy * dy; xy += dx * dy; observations++;
      });
    },
    result: () => ({ observations, withinTournamentPearson: xy / Math.sqrt(xx * yy) }),
  };
}

const scenarios = [82, 86, 88, 90, 92, 95].map((strength, scenario) => {
  const pools = mapSlotPools(getSlotPools(data), pool => [...pool].sort((a, b) =>
    Math.abs(a.overall_rating - strength) - Math.abs(b.overall_rating - strength)));
  const search = searchRosters(pools, strength * POWER_UNITS - 10, strength * POWER_UNITS + 9, CANDIDATE_VISITS);
  assert(search.match, `No prepared roster at ${strength.toFixed(2)}.`);
  const roster: CompleteRoster = search.match.roster;
  const base = createRun(0, data);
  const firstSeed = 2_000_000 + scenario * 100_000;
  const allImpact = correlation(), lateImpact = correlation();
  const counts = { maps: 0, positive: 0, positiveIndividual: 0, negative: 0, negativeIndividual: 0,
    champions: 0, replayChecks: 0, independenceChecks: 0, championsWithMvpMention: 0 };
  const eligible = [0, 0, 0], selected = [0, 0, 0], negativeActors = [0, 0, 0, 0, 0], mvps = [0, 0, 0, 0, 0];
  const contributed = [0, 0, 0, 0, 0], contributionTiers = [0, 0, 0];
  for (let seed = firstSeed; seed < firstSeed + trials; seed++) {
    let run = reduceRun({ ...base, seed, rngState: seed, roster, offers: [], screen: 'review' }, { type: 'START_TOURNAMENT' }, data);
    const mentions = SLOTS.map(() => 0);
    while (run.status === 'active') {
      const action = prepareSeriesAction(run, data);
      assert(action.series, `Seed ${seed}: ${action.error}`);
      const series = action.series;
      const before = JSON.stringify(series);
      // Alternate weights/wording selection never write into contribution data.
      const flat = buildBroadcast(series, roster, data, series.rngSimulation,
        { selectionWeights: { routine: 1, impact: 1, decisive: 1 } });
      assert.deepEqual(ledger([{ ...series, broadcast: flat }], roster), ledger([series], roster));
      assert.equal(JSON.stringify(series), before);
      counts.independenceChecks++;
      validateBroadcast(series, roster, data);
      for (const [i, map] of series.maps.entries()) {
        for (const event of map.events) if (event.side === 'user') {
          contributed[SLOTS.indexOf(event.slot)]++;
          contributionTiers[event.points - 1]++;
          if (series.stage === 'sf' || series.stage === 'final') eligible[event.points - 1]++;
        }
        const calls = commentaryForMap(series, i);
        if (series.stage === 'group' || series.stage === 'qf') { assert.equal(calls.length, 0); continue; }
        assert.equal(calls.length, 5);
        assert.equal(new Set(calls.map(call => call.round)).size, 5);
        counts.maps++;
        for (const [j, call] of calls.entries()) {
          if (j) assert(call.round > calls[j - 1].round);
          const event = map.events[call.round - 1];
          assert.equal(call.side, event.side);
          if (call.side === 'user') {
            counts.positive++;
            if (call.actor) {
              assert.equal(call.actor.cardId, event.cardId);
              assert.equal(call.actor.slot, event.slot);
              counts.positiveIndividual++;
              mentions[SLOTS.indexOf(event.slot)]++;
              selected[event.points - 1]++;
            }
          } else {
            counts.negative++;
            if (call.actor) { counts.negativeIndividual++; negativeActors[SLOTS.indexOf(call.actor.slot)]++; }
          }
        }
      }
      run = reduceRun(run, action, data);
      run = reduceRun(reduceRun(run, { type: 'SKIP' }, data), { type: 'ADVANCE', ordinal: run.ordinal }, data);
    }
    const impact = ledger(run.history, roster).map(entry => entry.units);
    const late = ledger(run.history.filter(s => s.stage === 'sf' || s.stage === 'final'), roster).map(entry => entry.units);
    allImpact.add(impact, mentions); lateImpact.add(late, mentions);
    assert.equal(championMvp(run.history, roster, run.status, seed), run.mvpCardId);
    const flatHistory = run.history.map(series => ({ ...series, broadcast: buildBroadcast(series, roster, data,
      series.rngSimulation, { selectionWeights: { routine: 1, impact: 1, decisive: 1 } }) }));
    assert.equal(championMvp(flatHistory, roster, run.status, seed), run.mvpCardId);
    if (run.status === 'champion') {
      counts.champions++;
      const slot = SLOTS.findIndex(slot => roster[slot] === run.mvpCardId);
      mvps[slot]++;
      counts.championsWithMvpMention += Number(mentions[slot] > 0);
    } else assert.equal(run.mvpCardId, null);
    // Replay a deterministic 1% of complete runs through the actual save loader.
    if ((seed - firstSeed) % 100 === 0) {
      assert.deepEqual(restoreSave(JSON.stringify(run), data), { ok: true, state: run });
      counts.replayChecks++;
    }
  }
  const positiveIndividualRate = counts.positiveIndividual / counts.positive;
  const negativeIndividualRate = counts.negativeIndividual / counts.negative;
  const selectionRates = selected.map((n, i) => n / eligible[i]);
  if (trials >= 10_000) {
    assert(Math.abs(positiveIndividualRate - 0.8) < 0.02);
    assert(Math.abs(negativeIndividualRate - 0.4) < 0.02);
    assert(selectionRates[2] > selectionRates[1] && selectionRates[1] > selectionRates[0]);
    assert(allImpact.result().withinTournamentPearson > 0);
    assert(lateImpact.result().withinTournamentPearson > 0.15);
    const total = contributed.reduce((a, b) => a + b, 0);
    contributed.forEach(n => assert(Math.abs(n / total - 0.2) < 0.005));
    contributionTiers.forEach((n, i) => assert(Math.abs(n / total - [0.7, 0.25, 0.05][i]) < 0.005));
  }
  console.error(`Prepared ${strength.toFixed(2)}: ${trials} tournaments; ${counts.maps} commentary maps; correlation ${allImpact.result().withinTournamentPearson.toFixed(3)}`);
  return { strength, roster: describeRoster(roster, data), firstSeed, lastSeed: firstSeed + trials - 1, trials,
    ...counts, positiveIndividualRate, negativeIndividualRate, eligible, selected, selectionRates,
    allStageImpact: allImpact.result(), lateStageImpact: lateImpact.result(), contributed, contributionTiers, negativeActors, mvps };
});
console.log(JSON.stringify({ node: process.version, engineVersion: ENGINE_VERSION, broadcastVersion: 3,
  prepared: true, dataVersion: data.data_version, fingerprint: data.fingerprint, sha256,
  config: DEFAULT_COMMENTARY, trialsPerScenario: trials, elapsedMs: performance.now() - started, scenarios }, null, 2));
