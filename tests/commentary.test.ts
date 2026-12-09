import { describe, expect, test } from 'vitest';
import { buildBroadcast, commentaryForMap, playbackDelay, validateBroadcast } from '../src/engine/commentary.ts';
import { createRng } from '../src/engine/random.ts';
import { ledger, simulateSeries } from '../src/engine/simulation.ts';
import { SLOTS, type CompleteRoster, type SeriesResult, type Side, type SimMap } from '../src/engine/types.ts';
import { syntheticGameData, syntheticLineup } from './fixtures.ts';
import { positivePlayer } from '../src/engine/commentary-templates.ts';
import legacyBroadcast from './legacy-broadcast.json';

const cards = [...syntheticLineup(90, 2021, 'user'), ...syntheticLineup(90, 2021, 'opponent')];
const data = syntheticGameData(cards);
const user = Object.fromEntries(SLOTS.map((slot, i) => [slot, cards[i].id])) as CompleteRoster;
const opponent = Object.fromEntries(SLOTS.map((slot, i) => [slot, cards[i + 5].id])) as CompleteRoster;
function simulated(seed = 12, stage: SeriesResult['stage'] = 'final') {
  return simulateSeries(stage, user, opponent, data, createRng(seed));
}
function withBroadcast(seed = 12) {
  const series = simulated(seed);
  return { ...series, broadcast: buildBroadcast(series, user, data, seed) };
}
// Synthetic round histories cover every legal score, including unbounded overtime.
function mapAt(won: number, lost: number, clustered = false): SimMap {
  const winner = won > lost ? 'user' : 'opponent';
  let sides: Side[];
  if (Math.max(won, lost) > 13) {
    sides = [...Array.from({ length: Math.min(won, lost) }, (): Side[] => ['user', 'opponent']).flat(), winner, winner];
  } else {
    sides = clustered ? [...Array<Side>(Math.min(won, lost)).fill(winner === 'user' ? 'opponent' : 'user'), ...Array<Side>(13).fill(winner)]
      : [...Array.from({ length: Math.min(won, lost) }, (): Side[] => ['user', 'opponent']).flat(), ...Array<Side>(13 - Math.min(won, lost)).fill(winner)];
  }
  const score: [number, number] = [0, 0];
  const events = sides.map((side, index) => {
    score[side === 'user' ? 0 : 1]++;
    const slot = SLOTS[index % 5];
    return { cardId: (side === 'user' ? user : opponent)[slot], slot, side, tier: 'routine' as const, points: 1, round: index + 1, score: [...score] as [number, number] };
  });
  return { forms: { user: [0, 0, 0, 0, 0], opponent: [0, 0, 0, 0, 0] }, events, winner, score: [won, lost] };
}

describe('fixed five-message broadcast', () => {
  test('positive individual calls use the existing role arrays for every contribution tier without throwing', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 100; seed++) {
      const series = simulated(seed);
      expect(() => { series.broadcast = buildBroadcast(series, user, data, seed, { positiveIndividual: 1 }); }).not.toThrow();
      for (const [i] of series.maps.entries()) for (const call of commentaryForMap(series, i)) {
        if (call.side !== 'user' || !call.actor) continue;
        const event = series.maps[i].events[call.round - 1];
        expect(call.actor).toEqual({ cardId: event.cardId, slot: event.slot });
        const pool = positivePlayer[event.slot];
        expect(pool.map(line => line.replace('{player}', data.cardById.get(event.cardId)!.handle))).toContain(call.text);
        seen.add(event.tier);
      }
    }
    expect([...seen].sort()).toEqual(['decisive', 'impact', 'routine']);
  });

  test('weighted calls favor severity while individual proportions remain 80% positive and 40% negative', () => {
    const eligible = [0, 0, 0], chosen = [0, 0, 0];
    const calls = { positive: 0, positiveIndividual: 0, negative: 0, negativeIndividual: 0 };
    for (let seed = 0; seed < 2000; seed++) {
      const series = withBroadcast(seed);
      for (const [index, map] of series.maps.entries()) {
        for (const event of map.events) if (event.side === 'user') eligible[event.points - 1]++;
        for (const call of commentaryForMap(series, index)) {
          if (call.side === 'user') {
            calls.positive++;
            if (call.actor) { calls.positiveIndividual++; chosen[map.events[call.round - 1].points - 1]++; }
          } else {
            calls.negative++;
            calls.negativeIndividual += Number(call.actor !== null);
          }
        }
      }
    }
    expect(calls.positiveIndividual / calls.positive).toBeCloseTo(0.8, 1);
    expect(calls.negativeIndividual / calls.negative).toBeCloseTo(0.4, 1);
    const rates = chosen.map((count, i) => count / eligible[i]);
    expect(rates[1]).toBeGreaterThan(rates[0] * 1.5);
    expect(rates[2]).toBeGreaterThan(rates[1] * 1.2);
  }, 30_000);

  test('selection weights change the visible performances without changing the ledger or gameplay RNG', () => {
    const series = simulated(23), original = JSON.stringify(series);
    const weighted = buildBroadcast(series, user, data, 23, { positiveIndividual: 1,
      selectionWeights: { routine: 1, impact: 3, decisive: 6 } });
    const flat = buildBroadcast(series, user, data, 23, { positiveIndividual: 1,
      selectionWeights: { routine: 1, impact: 1, decisive: 1 } });
    expect(weighted.maps).not.toEqual(flat.maps);
    expect(ledger([{ ...series, broadcast: weighted }], user)).toEqual(ledger([{ ...series, broadcast: flat }], user));
    expect(JSON.stringify(series)).toBe(original);
    const persisted = JSON.parse(JSON.stringify({ ...series, broadcast: weighted }));
    expect(() => validateBroadcast(persisted, user, data)).not.toThrow();
    for (const weights of [{ routine: 0, impact: 3, decisive: 6 }, { routine: 1, impact: -1, decisive: 6 },
      { routine: 1, impact: NaN, decisive: 6 }]) {
      expect(() => buildBroadcast(series, user, data, 23, { selectionWeights: weights })).toThrow(/weight/i);
    }
  });

  test('frozen v2 broadcasts remain valid and are never rewritten', () => {
    const series = structuredClone(legacyBroadcast) as SeriesResult;
    const frozen = JSON.stringify(series);
    expect(() => validateBroadcast(series, user, data)).not.toThrow();
    expect(commentaryForMap(series, 0)).toHaveLength(5);
    expect(JSON.stringify(series)).toBe(frozen);
  });
  test('score quotas cover every regulation score and overtime through 100–98, both directions', () => {
    const scores = [...Array.from({ length: 12 }, (_, i) => [13, i]), ...Array.from({ length: 87 }, (_, i) => [14 + i, 12 + i])];
    for (const score of scores) for (const reverse of [false, true]) for (const stage of ['sf', 'final'] as const) {
      const [won, lost] = reverse ? [...score].reverse() : score;
      const series = { ...simulated(1, stage), maps: [mapAt(won, lost)] };
      series.broadcast = buildBroadcast(series, user, data, 22);
      const calls = commentaryForMap(series, 0);
      const positive = won === 0 ? 0 : lost === 0 ? 5 : Math.max(1, Math.min(4, Math.round(5 * won / (won + lost))));
      expect(calls).toHaveLength(5);
      expect(calls.filter(call => call.side === 'user')).toHaveLength(positive);
      expect(new Set(calls.map(call => call.round)).size).toBe(5);
      expect(calls.map(call => call.round)).toEqual(calls.map(call => call.round).sort((a, b) => a - b));
      for (const call of calls) expect(call.side).toBe(series.maps[0].events[call.round - 1].side);
      expect(() => validateBroadcast(series, user, data)).not.toThrow();
    }
  });

  test('spreads routine fallback calls and avoids adjacency whenever the required sides permit it', () => {
    for (const [won, lost] of [[13, 0], [0, 13], [13, 11], [11, 13], [15, 13]]) {
      const series = { ...simulated(), maps: [mapAt(won, lost)] };
      series.broadcast = buildBroadcast(series, user, data, 2);
      const rounds = commentaryForMap(series, 0).map(call => call.round);
      expect(rounds.every((round, i) => i === 0 || round - rounds[i - 1] > 1)).toBe(true);
      expect(rounds[0]).toBeLessThanOrEqual(5);
      expect(rounds.at(-1)).toBeGreaterThanOrEqual(won + lost - 5);
    }
    const clustered = { ...simulated(), maps: [mapAt(13, 2, true)] };
    clustered.broadcast = buildBroadcast(clustered, user, data, 1);
    expect(commentaryForMap(clustered, 0)).toHaveLength(5);
  });

  test('uses actual credited positive actors and preserves template wording with no added entry metadata', () => {
    for (let seed = 0; seed < 50; seed++) {
      const series = withBroadcast(seed);
      for (const [i] of series.maps.entries()) for (const call of commentaryForMap(series, i)) {
        if (call.actor && call.side === 'user') expect(call.actor.cardId).toBe(series.maps[i].events[call.round - 1].cardId);
        if (call.actor) expect(call.text).toContain(data.cardById.get(call.actor.cardId)!.handle);
        if (call.actor && call.side === 'user') {
          expect(positivePlayer[call.actor.slot].map(line => line.replace('{player}', data.cardById.get(call.actor!.cardId)!.handle)))
            .toContain(call.text);
        }
        expect(call.text).not.toMatch(/Round \d|Map \d|\d+[–:]\d+/i);
      }
    }
  });

  test('gates all group and quarterfinal commentary', () => {
    for (const stage of ['group', 'qf'] as const) {
      const series = simulated(12, stage);
      series.broadcast = buildBroadcast(series, user, data, 12);
      expect(series.broadcast.maps.flat().every(round => round.line === null)).toBe(true);
      expect(commentaryForMap(series, 0)).toEqual([]);
    }
  });

  test('stage speed stays constant across commentary rounds', () => {
    expect(playbackDelay('group')).toBe(150);
    expect(playbackDelay('qf')).toBe(150);
    expect(playbackDelay('sf')).toBe(600);
    expect(playbackDelay('final')).toBe(600);
  });

  test('annotation options and seeds never alter outcomes, contributions or gameplay RNG', () => {
    const rng = createRng(123);
    const series = simulateSeries('final', user, opponent, data, rng);
    const frozen = JSON.stringify(series), end = rng.state();
    for (const seed of [0, 123]) for (const individual of [0, 1]) {
      const broadcast = buildBroadcast(series, user, data, seed, { positiveIndividual: individual, negativeIndividual: individual });
      expect(ledger([{ ...series, broadcast }], user)).toEqual(ledger([series], user));
      expect(broadcast.maps.every(rounds => rounds.filter(round => round.line).length === 5)).toBe(true);
    }
    expect(rng.state()).toBe(end);
    expect(JSON.stringify(series)).toBe(frozen);
    expect(simulateSeries('final', user, opponent, data, createRng(123))).toEqual(series);
  });

  test('rejects malformed selection, actor, text and configuration while preserving frozen template wording', () => {
    const mutations: Array<(series: SeriesResult) => void> = [
      series => { series.broadcast!.maps[0].pop(); },
      series => { series.broadcast!.maps[0][0].round = 99; },
      series => { series.broadcast!.maps[0][0].side = 'invalid' as Side; },
      series => { series.broadcast!.config.positiveIndividual = 2; },
      series => { series.broadcast!.maps[0].find(round => round.line)!.line = null; },
      series => { series.broadcast!.maps[0].find(round => round.line)!.line += ' Invented extra call.'; },
      series => { const round = series.broadcast!.maps.flat().find(round => round.actor)!; round.actor!.cardId = opponent.duelist; },
    ];
    for (const mutate of mutations) {
      const series = withBroadcast(); mutate(series);
      expect(() => validateBroadcast(series, user, data)).toThrow();
    }
    const series = withBroadcast(), frozen = JSON.stringify(series);
    const original = positivePlayer.duelist[0];
    try {
      positivePlayer.duelist[0] = '{player} makes a contribution.';
      expect(() => validateBroadcast(JSON.parse(frozen), user, data)).not.toThrow();
      expect(commentaryForMap(JSON.parse(frozen), 0)).toEqual(commentaryForMap(series, 0));
    } finally { positivePlayer.duelist[0] = original; }
  });
});
