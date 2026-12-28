import assert from 'node:assert/strict';
import { arch, cpus, platform } from 'node:os';
import { loadDataset } from '../src/engine/data.ts';
import { getSlotPools, isCompleteRoster } from '../src/engine/draft.ts';
import { BANDS, CANDIDATE_VISITS, draftOpponent, mapSlotPools, searchRosters } from '../src/engine/opponent.ts';
import { POWER_UNITS } from '../src/engine/power.ts';
import { createRng, type Rng } from '../src/engine/random.ts';
import { ledger, simulateSeries, validateSeries } from '../src/engine/simulation.ts';
import { STAGE_SCALES, TRANSITION_RANGE, targetSeriesProbability, USER_ADVANTAGE } from '../src/engine/balance.ts';
import { groupPowers, groupWinner, sampleGroup, type GroupPath } from '../src/engine/group.ts';
import { consumeMaps } from '../src/engine/maps.ts';
import { createRun, reduceRun } from '../src/engine/state.ts';
import { SCORE_DISTRIBUTIONS } from '../src/engine/scores.ts';
import { ENGINE_VERSION, SLOTS, type CompleteRoster, type GameData, type PlayedSeries, type SeriesResult, type Stage } from '../src/engine/types.ts';
import { syntheticDataset, syntheticGameData, syntheticLineup } from '../tests/fixtures.ts';
import { describeRoster, fullSchedule, readPreparedData, stages, validateOpponent } from './validate-data.ts';

const strengths = [82, 86, 88, 90, 92, 95];
const fixedStrengths = [75, 80, 85, 88, 90, 92, 95];
const seedStride = 100_000;
const auditSeedMask = 0x8000_0000;
const trials = Number(process.argv[2] ?? 10_000);
assert(Number.isInteger(trials) && trials > 0 && trials <= seedStride, 'Use between 1 and 100,000 trials per scenario.');

function byStage<T>(create: () => T): Record<Stage, T> {
  return { group: create(), qf: create(), sf: create(), final: create() };
}

function seriesCounts() {
  return { series: 0, seriesWins: 0, maps: 0, mapWins: 0, scoredUserRounds: 0,
    mapCategories: { user: [0, 0, 0, 0], opponent: [0, 0, 0, 0] },
    victoryScorelines: {} as Record<string, number>, defeatScorelines: {} as Record<string, number> };
}

function recordSeries(counts: ReturnType<typeof seriesCounts>, series: SeriesResult) {
  const scorelines = series.winner === 'user' ? counts.victoryScorelines : counts.defeatScorelines;
  const key = series.score.join('–');
  scorelines[key] = (scorelines[key] ?? 0) + 1;
  for (const map of series.maps) {
    const lost = Math.min(...map.score);
    counts.mapCategories[map.winner][lost <= 5 ? 0 : lost <= 9 ? 1 : lost <= 11 ? 2 : 3]++;
  }
  counts.series++;
  counts.seriesWins += Number(series.winner === 'user');
  counts.maps += series.maps.length;
  counts.mapWins += series.score[0];
  counts.scoredUserRounds += series.maps.reduce((total, map) => total + map.score[0], 0);
}

function generationCounts() {
  return {
    actual: 0, audit: 0, fallback: 0, latencyMs: [] as number[], attempts: [] as number[],
    fallbackVisits: [] as number[], unitsMin: Infinity, unitsMax: -Infinity,
    signatures: new Set<string>(), failures: { no_in_band_roster: 0, search_budget_exhausted: 0 },
  };
}

function percentiles(values: number[]) {
  if (values.length === 0) return null;
  const ordered = values.sort((left, right) => left - right);
  const rank = (p: number) => ordered[Math.ceil(ordered.length * p) - 1];
  return { p50: rank(0.5), p95: rank(0.95), p99: rank(0.99), max: rank(1) };
}

function summarizeGeneration(stage: Stage, counts: ReturnType<typeof generationCounts>) {
  const { latencyMs, attempts, fallbackVisits, unitsMin, unitsMax, signatures, ...rest } = counts;
  return {
    ...rest, band: BANDS[stage],
    uniqueSignatures: signatures.size,
    underlyingPower: signatures.size > 0 ? [unitsMin / POWER_UNITS, unitsMax / POWER_UNITS] : null,
    firstAttempt: attempts.filter((count) => count === 1).length,
    attemptPercentiles: percentiles(attempts),
    fallbackVisitPercentiles: percentiles(fallbackVisits),
    latencyMsPercentiles: percentiles(latencyMs),
  };
}

function strengthRoster(data: GameData, strength: number): CompleteRoster {
  const pools = mapSlotPools(getSlotPools(data), (pool) => [...pool].sort((left, right) =>
    Math.abs(left.overall_rating - strength) - Math.abs(right.overall_rating - strength),
  ));
  // Find an actual prepared-data roster rounding to the requested strength.
  const units = strength * POWER_UNITS;
  const { match, visits } = searchRosters(pools, units - 10, units + 9, CANDIDATE_VISITS);
  assert(match, `No prepared ${strength.toFixed(2)} roster found in ${visits} candidate visits.`);
  assert(isCompleteRoster(match.roster, data));
  assert.equal(match.power, strength);
  return match.roster;
}

function syntheticRoster(cards: ReturnType<typeof syntheticLineup>): CompleteRoster {
  return Object.fromEntries(SLOTS.map((slot, index) => [slot, cards[index].id])) as CompleteRoster;
}

function runTournaments(data: GameData, roster: CompleteRoster, firstSeed: number) {
  const user = describeRoster(roster, data);
  const userIds = user.cards.map((card) => card.playerId);
  const highestRating = Math.max(...user.cards.map((card) => card.rating));
  const baseRun = createRun(firstSeed, data);
  const generated = byStage(generationCounts);
  const realSeries = byStage(seriesCounts);
  const reached = byStage(() => 0);
  const passed = byStage(() => 0);
  const groupPaths = { WW: 0, WLW: 0, LWW: 0, LL: 0, WLL: 0, LWL: 0 };
  const impactRounds = SLOTS.map(() => 0);
  const impactPoints = SLOTS.map(() => 0);
  const mvpSlots = SLOTS.map(() => 0);
  let lowerPowerMvp = 0;
  let lowerPowerExample: { seed: number; winner: string; rating: number; highestRating: number; units: number } | null = null;
  let interrupted = 0;
  let nonChampionMvpAwards = 0;
  const failures: { stage: Stage; seed: number; audit: boolean; reason: string }[] = [];

  function draft(stage: Stage, faced: readonly string[], rng: Rng, seed: number, audit: boolean) {
    const counts = generated[stage];
    const start = performance.now();
    const result = draftOpponent(stage, data, userIds, faced, rng);
    counts.latencyMs.push(performance.now() - start);
    counts.attempts.push(result.attempts);
    if (audit) counts.audit++;
    else counts.actual++;
    if (result.visits > 0) {
      counts.fallback++;
      counts.fallbackVisits.push(result.visits);
    }
    if (!result.ok) {
      counts.failures[result.reason]++;
      if (failures.length < 10) failures.push({ stage, seed, audit, reason: result.reason });
      return null;
    }

    const units = validateOpponent(result, stage, data, userIds, faced);
    counts.unitsMin = Math.min(counts.unitsMin, units);
    counts.unitsMax = Math.max(counts.unitsMax, units);
    counts.signatures.add(result.signature);
    return result;
  }

  const started = performance.now();
  for (let seed = firstSeed; seed < firstSeed + trials; seed++) {
    const rng = createRng(seed);
    let run = reduceRun({
      ...baseRun, seed, rngState: seed, roster, screen: 'review', offers: [],
    }, { type: 'START_TOURNAMENT' }, data);
    assert.equal(run.screen, 'tournament');

    let groupPath: GroupPath | undefined;
    const attempted = byStage(() => 0);
    while (run.status === 'active') {
      const { stage } = run;
      if (attempted[stage] === 0) reached[stage]++;
      attempted[stage]++;
      const rngStart = rng.state();
      const result = draft(stage, run.facedSignatures, rng, seed, false);
      if (!result) {
        interrupted++;
        break;
      }
      const ordinal = run.ordinal + 1;
      const rngSimulation = rng.state();
      if (stage === 'group' && !groupPath) {
        const powers = groupPowers(data, userIds, result, rngSimulation);
        groupPath = sampleGroup(user.power, powers, rngSimulation);
      }
      const winner = stage === 'group' && groupPath ? groupWinner(groupPath, run.history.length) : undefined;
      const series = simulateSeries(stage, roster, result.roster, data, rng, undefined, winner);
      const assigned = consumeMaps(run.mapPool!, series.maps.length);
      series.maps.forEach((map, index) => { map.mapId = assigned.ids[index]; });
      run = { ...run, mapPool: assigned.pool };
      const stageIds = [...run.history.filter(series => series.stage === stage).flatMap(series => series.maps), ...series.maps].map(map => map.mapId);
      assert.equal(new Set(stageIds).size, stageIds.length, 'Repeated map within a stage');
      validateSeries(series, roster, result.roster, data);
      recordSeries(realSeries[stage], series);

      // Freeze the series as the game would before handing it to the normal
      // reducer. Generation runs here so it can be timed independently.
      const currentSeries: PlayedSeries = {
        ...series,
        opponent: {
          id: `${seed}:${ordinal}`, label: `Challenger ${ordinal}`, roster: result.roster,
          signature: result.signature, power: result.power, band: result.band,
        },
        rngStart, rngSimulation, rngEnd: rng.state(),
      };
      run = reduceRun({
        ...run, ordinal, currentSeries, rngState: rng.state(),
        facedSignatures: [...run.facedSignatures, result.signature],
      }, { type: 'SKIP' }, data);
      run = reduceRun(run, { type: 'ADVANCE', ordinal }, data);
      assert.equal(run.currentSeries, null);
      if (run.stage !== stage || run.status === 'champion') passed[stage]++;
      if (run.status !== 'champion' && run.mvpCardId !== null) nonChampionMvpAwards++;
    }

    if (run.groupWins === 2 || run.groupLosses === 2) {
      const path = run.history.filter((series) => series.stage === 'group')
        .map((series) => series.winner === 'user' ? 'W' : 'L').join('');
      assert(Object.hasOwn(groupPaths, path), `Unexpected group result ${path}`);
      groupPaths[path as keyof typeof groupPaths]++;
    }

    for (const [index, entry] of ledger(run.history, roster).entries()) {
      impactRounds[index] += entry.rounds;
      impactPoints[index] += entry.units / 4;
      if (run.status !== 'champion' || entry.cardId !== run.mvpCardId) continue;
      mvpSlots[index]++;
      const card = user.cards[index];
      if (card.rating < highestRating) {
        lowerPowerMvp++;
        lowerPowerExample ??= { seed, winner: card.cardId, rating: card.rating, highestRating, units: entry.units };
      }
    }

    // Probe every unplayed series on an independent seed stream. Preserve
    // identity exclusions and no-repeat signatures, even after elimination.
    const auditSeed = (seed ^ auditSeedMask) >>> 0;
    const auditRng = createRng(auditSeed);
    const auditFaced = [...run.facedSignatures];
    for (const stage of fullSchedule) {
      if (attempted[stage] > 0) {
        attempted[stage]--;
        continue;
      }
      const result = draft(stage, auditFaced, auditRng, auditSeed, true);
      if (!result) continue;
      auditFaced.push(result.signature);
      simulateSeries(stage, roster, result.roster, data, auditRng);
    }
  }

  const champions = passed.final;
  assert.equal(mvpSlots.reduce((sum, count) => sum + count, 0), champions, 'Champion without exactly one MVP');
  assert.equal(nonChampionMvpAwards, 0, 'MVP awarded to a non-champion');
  assert.equal(impactRounds.reduce((sum, count) => sum + count, 0),
    stages.reduce((sum, stage) => sum + realSeries[stage].scoredUserRounds, 0), 'Incomplete user impact ledger');
  return {
    user, trials, firstSeed, lastSeed: firstSeed + trials - 1, interrupted, champions, groupPaths,
    nonChampionMvpAwards, lowerPowerMvp, lowerPowerExample, failures,
    elapsedMs: performance.now() - started,
    slots: SLOTS.map((slot, index) => ({ slot, rounds: impactRounds[index], impactPoints: impactPoints[index], mvp: mvpSlots[index] })),
    stages: stages.map((stage) => ({
      stage, reached: reached[stage], passed: passed[stage], ...realSeries[stage],
      generation: summarizeGeneration(stage, generated[stage]),
    })),
  };
}

function fixedMatchup(strength: number, firstSeed: number, stage: Stage = 'final', opponentPower = 90) {
  const userCards = syntheticLineup(strength, 2021, 'fixed-user');
  const opponentCards = syntheticLineup(opponentPower, 2021, 'fixed-opponent');
  const data = syntheticGameData([...userCards, ...opponentCards]);
  const user = syntheticRoster(userCards);
  const opponent = syntheticRoster(opponentCards);
  const counts = seriesCounts();
  for (let seed = firstSeed; seed < firstSeed + fixedTrials; seed++) {
    const series = simulateSeries(stage, user, opponent, data, createRng(seed));
    validateSeries(series, user, opponent, data);
    recordSeries(counts, series);
  }
  return {
    strength, opponentPower, stage, trials: fixedTrials, firstSeed, lastSeed: firstSeed + fixedTrials - 1, ...counts,
    expectedSeriesWinProbability: targetSeriesProbability(strength, opponentPower, stage),
  };
}

const fixedTrials = Number(process.argv[4] ?? 100_000);
assert(Number.isInteger(fixedTrials) && fixedTrials > 0 && fixedTrials <= 100_000);
const start = performance.now();
const { data: prepared, sha256 } = readPreparedData(process.argv[3]);
const actualTournaments = strengths.map((strength, index) => {
  const result = runTournaments(prepared, strengthRoster(prepared, strength), 1_000_000 + seedStride * index);
  console.error(`Prepared ${strength.toFixed(2)}: ${result.champions}/${trials} champions (${(result.elapsedMs / 1000).toFixed(2)} s)`);
  return result;
});
const syntheticTournaments = strengths.map((strength, index) => {
  const ratings = [strength - 3, strength + 3, strength, strength - 1, strength + 1] as const;
  const userCards = syntheticLineup(ratings, 2026, 'synthetic-user');
  const data = loadDataset(syntheticDataset([...syntheticDataset().cards, ...userCards]));
  const result = runTournaments(data, syntheticRoster(userCards), 2_000_000 + seedStride * index);
  console.error(`Synthetic ${strength.toFixed(2)}: ${result.champions}/${trials} champions (${(result.elapsedMs / 1000).toFixed(2)} s)`);
  return result;
});
const fixed = fixedStrengths.map((strength, index) => fixedMatchup(strength, 3_000_000 + seedStride * index));
const quarterfinal = fixedMatchup(90, 4_000_000, 'qf', 84);
const thresholdMatchups = ([['group', 76, 76], ['group', 76, 80], ['qf', 80, 80],
  ['sf', 84, 87], ['final', 88, 90], ['final', 85, 90], ['final', 89, 90]] as const)
  .map(([stage, user, opponent], i) => fixedMatchup(user, 5_000_000 + i * seedStride, stage, opponent));
const report = {
  engineVersion: ENGINE_VERSION, balance: { userAdvantage: USER_ADVANTAGE, stageScales: STAGE_SCALES, transitionRange: TRANSITION_RANGE, stageMinimums: Object.fromEntries(stages.map(stage => [stage, BANDS[stage][0]])) },
  node: process.version, platform: platform(), arch: arch(), cpu: cpus()[0]?.model,
  preparedVersion: prepared.data_version, preparedFingerprint: prepared.fingerprint, preparedSha256: sha256,
  trialsPerScenario: trials, fixedTrialsPerScenario: fixedTrials, scoreDistributions: SCORE_DISTRIBUTIONS, auditSeedMask, elapsedMs: performance.now() - start,
  actualTournaments, syntheticTournaments, fixedBo5: fixed, fixedQuarterfinal: quarterfinal, thresholdMatchups,
};
console.log(JSON.stringify(report, null, 2));
if ([...actualTournaments, ...syntheticTournaments].some((result) => result.failures.length > 0)) {
  process.exitCode = 1;
}
