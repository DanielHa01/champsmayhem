import { describe, expect, test, vi } from 'vitest';
import { createRng } from '../src/engine/random.ts';
import * as random from '../src/engine/random.ts';
import { buildBroadcast } from '../src/engine/commentary.ts';
import { restoreSave } from '../src/engine/save.ts';
import { createRun } from '../src/engine/state.ts';
import { opponentSignature } from '../src/engine/opponent.ts';
import { simulateSeries, validateSeries } from '../src/engine/simulation.ts';
import { targetSeriesProbability } from '../src/engine/balance.ts';
import { interpolateDistribution, planSeries, SCORE_DISTRIBUTIONS } from '../src/engine/scores.ts';
import { SLOTS, type CompleteRoster, type SeriesResult, type Stage } from '../src/engine/types.ts';
import { consumeMaps, createMapPool } from '../src/engine/maps.ts';
import { syntheticGameData, syntheticLineup } from './fixtures.ts';

const cards = [...syntheticLineup(90, 2021, 'user'), ...syntheticLineup(90, 2021, 'opponent')];
const data = syntheticGameData(cards);
const user = Object.fromEntries(SLOTS.map((slot, index) => [slot, cards[index].id])) as CompleteRoster;
const opponent = Object.fromEntries(SLOTS.map((slot, index) => [slot, cards[index + 5].id])) as CompleteRoster;
function fixed(value: number) { let count = 0; return { next: () => { count++; return value; }, state: () => count }; }
const outcomes = (series: SeriesResult) => series.maps.map(map => ({ winner: map.winner, score: map.score, rounds: map.events.map(event => event.side) }));

describe('outcome-first score generation', () => {
  test.each([
    [-5, [0.15, 0.4, 0.45]], [0, [0.15, 0.4, 0.45]], [3, [0.25, 0.45, 0.3]],
    [6, [0.4, 0.4, 0.2]], [10, [0.55, 0.32, 0.13]], [15, [0.7, 0.23, 0.07]],
    [25, [0.7, 0.23, 0.07]], [1.5, [0.2, 0.425, 0.375]],
  ])('interpolates final score weights at advantage %s', (advantage, expected) => {
    interpolateDistribution(SCORE_DISTRIBUTIONS.bo5, advantage).forEach((value, i) => expect(value).toBeCloseTo(expected[i], 14));
  });

  test('interpolates BO3 and map tables using actual power, without hidden advantage', () => {
    expect(interpolateDistribution(SCORE_DISTRIBUTIONS.bo3, 0)).toEqual([0.3, 0.7]);
    expect(interpolateDistribution(SCORE_DISTRIBUTIONS.bo3, 15)).toEqual([0.82, 0.18]);
    const expected = [0.15, 0.425, 0.35, 0.075];
    interpolateDistribution(SCORE_DISTRIBUTIONS.map, 2.5).forEach((p, i) => expect(p).toBeCloseTo(expected[i], 14));
    expect(interpolateDistribution(SCORE_DISTRIBUTIONS.map, -5)).toEqual([0.1, 0.4, 0.4, 0.1]);
    expect(interpolateDistribution(SCORE_DISTRIBUTIONS.map, 15)).toEqual([0.5, 0.38, 0.1, 0.02]);
  });

  test('an upset map uses its own winner’s base advantage, not the series winner’s', () => {
    const draws = [
      0.9, 0.99, // 2–1 series, loss first.
      0.15, 0, ...Array<number>(17).fill(0.5), // Lower-power map winner: comfortable 13–6.
      0.15, 0, ...Array<number>(11).fill(0.5), // Higher-power map winner: dominant 13–0.
      0.15, 0,
    ];
    let position = 0;
    const scores = { next: () => draws[position++] ?? 0.5, state: () => position };
    const plan = planSeries('qf', 95, 85, fixed(0.5), scores);
    expect(plan.winner).toBe('user');
    expect(plan.score).toEqual([2, 1]);
    expect(plan.maps.map(map => map.score)).toEqual([[6, 13], [13, 0], [13, 0]]);
  });

  test('uses exactly one Bernoulli draw at the series probability boundary', () => {
    for (const [draw, winner] of [[0.049999, 'opponent'], [0.050001, 'user']] as const) {
      const outcome = fixed(draw);
      const plan = planSeries('final', 90, 90, outcome, createRng(1));
      expect(plan.winner).toBe(winner);
      expect(outcome.state()).toBe(1);
    }
    expect(targetSeriesProbability(90, 90, 'final')).toBeCloseTo(0.95, 14);
    expect(targetSeriesProbability(90, 84, 'qf')).toBeGreaterThanOrEqual(0.999);
  });

  test('an actual seeded zero draw permits an upset beyond the upper RNG endpoint', () => {
    // Mulberry32 reaches unsigned state zero from this seed on its next draw.
    const seed = (-0x6d2b79f5) >>> 0;
    expect(createRng(seed).next()).toBe(0);
    const series = planSeries('group', 95, 78, createRng(seed), createRng(1));
    expect(series.probability).toBeGreaterThan(1 - 1 / 2 ** 32);
    expect(series.winner).toBe('opponent');

    const extremeData = syntheticGameData(cards.map(card => ({
      ...card, overall_rating: Object.values(user).includes(card.id) ? 95 : 78,
    })));
    const parentSeed = (seed ^ 0x6f757463) >>> 0;
    const rng = createRng(parentSeed);
    const simulated = simulateSeries('group', user, opponent, extremeData, rng);
    expect(simulated.winner).toBe('opponent');
    expect(simulateSeries('group', user, opponent, extremeData, createRng(parentSeed))).toEqual(simulated);
    simulated.broadcast = buildBroadcast(simulated, user, extremeData, parentSeed);
    const assigned = consumeMaps(createMapPool(1, 'group'), simulated.maps.length);
    simulated.maps.forEach((map, index) => { map.mapId = assigned.ids[index]; });
    const signature = opponentSignature(SLOTS.map(slot => extremeData.cardById.get(opponent[slot])!.player_id));
    const run = {
      ...createRun(1, extremeData), mapPool: assigned.pool, roster: user, screen: 'tournament', offers: [], ordinal: 1,
      rngState: rng.state(), facedSignatures: [signature], currentSeries: {
        ...simulated, rngStart: 1, rngSimulation: parentSeed, rngEnd: rng.state(),
        opponent: { id: '1:1', label: 'Challenger 1', roster: opponent, signature, power: 78, band: [76, 80] },
      },
    };
    expect(restoreSave(JSON.stringify(run), extremeData)).toEqual({ ok: true, state: run });
    // Another legal result cannot replace the winner frozen by this seed.
    const substituted = simulateSeries('group', user, opponent, extremeData, createRng(parentSeed + 1));
    expect(substituted.winner).toBe('user');
    Object.assign(run.currentSeries, substituted);
    expect(restoreSave(JSON.stringify(run), extremeData).ok).toBe(false);
  });

  test('a one-bit difference in recomputed probability preserves frozen results on restore', () => {
    const series = simulateSeries('final', user, opponent, data, createRng(12));
    series.probability += Number.EPSILON;
    expect(() => validateSeries(series, user, opponent, data)).not.toThrow();
    series.probability += 1e-8;
    expect(() => validateSeries(series, user, opponent, data)).toThrow();
  });

  test('reserves the clinching map and permits every legal progression in both directions', () => {
    for (const stage of ['qf', 'final'] as const) {
      const paths = new Set<string>();
      for (let seed = 0; seed < 1000; seed++) for (const draw of [0, 0.99999]) {
        const plan = planSeries(stage, 90, 90, fixed(draw), createRng(seed));
        const target = stage === 'final' ? 3 : 2;
        const score = [0, 0];
        for (const [index, map] of plan.maps.entries()) {
          expect(Math.max(...score)).toBeLessThan(target);
          score[map.winner === 'user' ? 0 : 1]++;
          expect(index === plan.maps.length - 1).toBe(Math.max(...score) === target);
        }
        expect(score).toEqual(plan.score);
        paths.add(plan.maps.map(map => map.winner === plan.winner ? 'W' : 'L').join(''));
      }
      expect(paths).toContain(stage === 'final' ? 'LLWWW' : 'LWW');
      expect(paths).toContain(stage === 'final' ? 'WLWLW' : 'WLW');
      expect(paths.size).toBe(stage === 'final' ? 10 : 3);
    }
  });

  test('every map score has a legal regulation finish or split overtime pairs', () => {
    const finalScores = new Set<string>();
    for (let seed = 0; seed < 500; seed++) {
      const series = simulateSeries('final', user, opponent, data, createRng(seed));
      expect(() => validateSeries(series, user, opponent, data)).not.toThrow();
      for (const map of series.maps) {
        const sorted = [...map.score].sort((a, b) => b - a);
        finalScores.add(sorted.join(':'));
        expect(sorted[0] === 13 ? sorted[1] <= 11 : sorted[0] <= 17 && sorted[0] - sorted[1] === 2).toBe(true);
        if (sorted[0] > 13) {
          expect(map.events[23].score).toEqual([12, 12]);
          const pairs = map.events.slice(24);
          for (let i = 0; i < pairs.length - 2; i += 2) expect(pairs[i].side).not.toBe(pairs[i + 1].side);
          expect(pairs.at(-1)!.side).toBe(pairs.at(-2)!.side);
        }
      }
    }
    expect(finalScores.size).toBe(16); // 12 regulation scores, four overtime scores.
  });

  test('changing score tables cannot alter winners or the next parent RNG state', () => {
    const extended = { bo3: [[0, [0, 1]]], bo5: [[0, [0, 0, 1]]], map: [[0, [0, 0, 0, 1]]] } as const;
    for (let seed = 0; seed < 200; seed++) {
      const a = createRng(seed), b = createRng(seed);
      for (const stage of ['group', 'qf', 'sf', 'final'] as Stage[]) {
        const original = simulateSeries(stage, user, opponent, data, a);
        const changed = simulateSeries(stage, user, opponent, data, b, extended);
        expect(changed.winner).toBe(original.winner);
        expect(changed.score.includes(stage === 'final' ? 2 : 1)).toBe(true);
        expect(a.state()).toBe(b.state());
      }
    }
  });

  test('form and contribution draws cannot modify any round or future outcomes', () => {
    const originalStreams = random.seriesStreams;
    const baseline = simulateSeries('final', user, opponent, data, createRng(123));
    const spy = vi.spyOn(random, 'seriesStreams').mockImplementation(rng => ({ ...originalStreams(rng), contributions: fixed(0) }));
    try {
      const changed = simulateSeries('final', user, opponent, data, createRng(123));
      expect(outcomes(changed)).toEqual(outcomes(baseline));
      expect(changed.maps[0].forms.user).toEqual([-8, -8, -8, -8, -8]);
      expect(changed.maps[0].events).not.toEqual(baseline.maps[0].events);
    } finally { spy.mockRestore(); }
  });

  test('equal-power victories include close series, even with 95% series odds', () => {
    const counts = [0, 0, 0];
    let wins = 0;
    for (let seed = 0; seed < 10_000; seed++) {
      const series = simulateSeries('final', user, opponent, data, createRng(seed));
      if (series.winner === 'user') { wins++; counts[series.score[1]]++; }
    }
    expect(wins / 10_000).toBeGreaterThan(0.94);
    expect(wins / 10_000).toBeLessThan(0.96);
    [0.15, 0.4, 0.45].forEach((expected, i) => expect(Math.abs(counts[i] / wins - expected)).toBeLessThan(0.02));
  });
});
