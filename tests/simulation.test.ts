import { describe, expect, test, vi } from 'vitest';
import { createRng } from '../src/engine/random';
import * as random from '../src/engine/random';
import * as balance from '../src/engine/balance';
import type { Rng } from '../src/engine/random';
import {
  championMvp, ledger, sampleForm, simulateSeries, validateSeries,
} from '../src/engine/simulation';
import { SLOTS } from '../src/engine/types';
import type { CompleteRoster, GameData, PlayerCard, SeriesResult, Side, Stage, Tier } from '../src/engine/types';

// Synthetic players and ratings for deterministic simulation tests.
const user: CompleteRoster = {
  duelist: 'synthetic:a', initiator: 'synthetic:A', controller: 'synthetic:C',
  sentinel: 'synthetic:S', flex: 'synthetic:F',
};
const opponent: CompleteRoster = {
  duelist: 'synthetic:OD', initiator: 'synthetic:OI', controller: 'synthetic:OC',
  sentinel: 'synthetic:OS', flex: 'synthetic:OF',
};
const cards: PlayerCard[] = [user, opponent].flatMap((roster, side) => SLOTS.map((slot, index) => ({
  id: roster[slot], player_id: roster[slot], handle: roster[slot].split(':')[1],
  team_version_id: 'synthetic-team', team_id: 'synthetic-team', team_name: 'Synthetic Team',
  year: 2021, maps_played: 10, rounds_played: 200, agents: {},
  role_shares: slot === 'flex' ? { duelist: 0.7, initiator: 0.3 } : { [slot]: 1 },
  primary_role: slot === 'flex' ? 'duelist' : slot, stats: { rating: 1 }, coverage_rounds: {},
  overall_rating: side === 0 ? (index === 0 ? 65 : 93) : 90, draft_eligible: true,
})));
const data: GameData = {
  schema_version: 1, rating_version: 'v3-decimal', data_version: 'synthetic',
  years: [2021], cards, team_versions: [], fingerprint: 'synthetic',
  cardById: new Map(cards.map((card) => [card.id, card])), teamById: new Map(),
};

function scripted(draws: readonly number[], defaultDraw = 0): Rng {
  let count = 0;
  return { next: () => draws[count++] ?? defaultDraw, state: () => count };
}

// Explicit synthetic streams isolate score and contributor contracts.
function controlled(stage: Stage, side: Side, contributions: Rng = scripted(Array.from({ length: 3 }, () => [...Array<number>(10).fill(0), ...Array.from({ length: 13 }, () => [0.8, 0]).flat()]).flat())): SeriesResult {
  const winner = vi.spyOn(balance, 'selectSeriesWinner').mockReturnValue(side);
  const streams = vi.spyOn(random, 'seriesStreams').mockReturnValue({
    outcome: scripted([], side === 'user' ? 0 : 0.999999), scores: scripted([]), contributions,
  });
  try { return simulateSeries(stage, user, opponent, data, createRng(1)); }
  finally { streams.mockRestore(); winner.mockRestore(); }
}
function sweep(stage: Stage, side: Side = 'user'): SeriesResult { return controlled(stage, side); }

function championHistory(path = 'WW'): SeriesResult[] {
  return [
    ...[...path].map((result) => sweep('group', result === 'W' ? 'user' : 'opponent')),
    sweep('qf'), sweep('sf'), sweep('final'),
  ];
}

describe('map and series simulation', () => {
  test('equal-power final victories have about 15 percent sweeps', () => {
    const evenCards = cards.map(card => ({ ...card, overall_rating: 90 }));
    const evenData = { ...data, cardById: new Map(evenCards.map(card => [card.id, card])) };
    let wins = 0, sweeps = 0;
    for (let seed = 0; seed < 2000; seed++) {
      const result = simulateSeries('final', user, opponent, evenData, createRng(seed));
      if (result.winner === 'user') { wins++; sweeps += Number(result.score[1] === 0); }
    }
    expect(sweeps / wins).toBeGreaterThan(0.1);
    expect(sweeps / wins).toBeLessThan(0.2);
  });
  test('form samples hit both endpoints with symmetric rounding', () => {
    expect(sampleForm(scripted([0]))).toBe(-8);
    expect(sampleForm(scripted([1 - Number.EPSILON]))).toBe(8);
    expect(sampleForm(scripted([0.5]))).toBe(0);
    expect(sampleForm(scripted([0.123456]))).toBe(-6.02);
    expect(sampleForm(scripted([0.876544]))).toBe(6.02);
    expect(sampleForm(scripted([0.4921875]))).toBe(-0.13);
    expect(sampleForm(scripted([0.5078125]))).toBe(0.13);
  });

  test('samples ten canonical forms per map and two contribution draws per predetermined round', () => {
    const rng = scripted([
      0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 0.99999, 0.5,
      ...Array<number>(26).fill(0), ...Array<number>(10).fill(0.75),
    ]);
    const result = controlled('group', 'user', rng);
    expect(result.score).toEqual([2, 0]);
    expect(result.maps[0].forms).toEqual({ user: [-8, -6, -4, -2, 0], opponent: [2, 4, 6, 8, 0] });
    expect(result.maps[1].forms).toEqual({ user: [4, 4, 4, 4, 4], opponent: [4, 4, 4, 4, 4] });
    expect(rng.state()).toBe(2 * (10 + 13 * 2));
  });

  test('all contributors can be chosen and tier thresholds remain exact', () => {
    const rng = scripted([
      ...Array<number>(10).fill(0.5),
      0, 0.69999, 0.2, 0.7, 0.4, 0.94999, 0.6, 0.95, 0.8, 0.99999,
    ]);
    const result = controlled('qf', 'user', rng);
    expect(result.maps[0].events.slice(0, 5).map(event => [event.slot, event.tier, event.points])).toEqual([
      ['initiator', 'routine', 1], ['controller', 'impact', 2], ['flex', 'impact', 2],
      ['sentinel', 'decisive', 3], ['duelist', 'decisive', 3],
    ]);
  });

  test('map form never changes contributor odds', () => {
    const hot = controlled('qf', 'user', scripted([0.99999, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.05, 0]));
    const cold = controlled('qf', 'user', scripted([...Array<number>(10).fill(0.5), 0.05, 0]));
    expect(hot.maps[0].events[0].cardId).toBe(user.initiator);
    expect(cold.maps[0].events[0].cardId).toBe(user.initiator);
    expect(hot.score).toEqual(cold.score);
  });

  test('even-power rosters give the user approximately 95% final series wins', () => {
    const evenCards = cards.map((card) => ({ ...card, overall_rating: 90 }));
    const evenData = { ...data, cards: evenCards, cardById: new Map(evenCards.map((card) => [card.id, card])) };
    let wins = 0;
    for (let seed = 0; seed < 10000; seed++) {
      const result = simulateSeries('final', user, opponent, evenData, createRng(seed));
      wins += Number(result.winner === 'user');
    }
    expect(wins / 10000).toBeGreaterThan(0.94);
    expect(wins / 10000).toBeLessThan(0.96);
  });

  test('the same seed reproduces entire series and the next RNG state after serialization', () => {
    const rng = createRng(0xd1edec03);
    const first = simulateSeries('sf', user, opponent, data, rng);
    const restored = createRng(JSON.parse(JSON.stringify(rng.state())));
    const second = simulateSeries('final', user, opponent, data, rng);
    expect(simulateSeries('sf', user, opponent, data, createRng(0xd1edec03))).toEqual(first);
    expect(simulateSeries('final', user, opponent, data, restored)).toEqual(second);
    expect(restored.state()).toBe(rng.state());
    expect(() => validateSeries(JSON.parse(JSON.stringify(second)), user, opponent, data)).not.toThrow();
  });

  test('a lower-power user can win a seeded final', () => {
    const lowerCards = cards.map(card => ({ ...card, overall_rating: Object.values(user).includes(card.id) ? 88 : 90 }));
    const lowerData = { ...data, cardById: new Map(lowerCards.map(card => [card.id, card])) };
    const winners = Array.from({ length: 64 }, (_, seed) =>
      simulateSeries('final', user, opponent, lowerData, createRng(seed)).winner);
    expect(winners).toContain('user');
    expect(winners).toContain('opponent');
  });
});

describe('frozen round events', () => {
  const cases: Array<[string, (series: SeriesResult) => void]> = [
    ['missing map form', (series) => { series.maps[0].forms.user.pop(); }],
    ['non-numeric form', (series) => { series.maps[0].forms.opponent[0] = Infinity; }],
    ['out-of-bounds form', (series) => { series.maps[0].forms.user[0] = -8.01; }],
    ['fractional-cent form', (series) => { series.maps[0].forms.opponent[0] = -1.001; }],
    ['inconsistent probability', (series) => { series.probability = 0.5; }],
    ['invalid event actor', (series) => { series.maps[0].events[0].cardId = opponent.duelist; }],
    ['wrong actor slot', (series) => { series.maps[0].events[0].slot = 'flex'; }],
    ['wrong event side', (series) => { series.maps[0].events[0].side = 'opponent'; }],
    ['wrong tier points', (series) => { series.maps[0].events[0].points = 3; }],
    ['unknown event tier', (series) => { series.maps[0].events[0].tier = 'invalid' as Tier; }],
    ['array event tier', (series) => { Object.assign(series.maps[0].events[0], { tier: ['routine'] }); }],
    ['wrong round number', (series) => { series.maps[0].events[0].round = 2; }],
    ['wrong event score', (series) => { series.maps[0].events[0].score = [2, 0]; }],
    ['premature map finish', (series) => { series.maps[0].events.pop(); series.maps[0].score = [12, 0]; }],
    ['round after map finish', (series) => {
      const map = series.maps[0];
      map.events.push({ ...map.events[12], round: 14, score: [14, 0] });
      map.score = [14, 0];
    }],
    ['map score mismatch', (series) => { series.maps[0].score = [13, 1]; }],
    ['wrong map winner', (series) => { series.maps[0].winner = 'opponent'; }],
    ['premature series finish', (series) => { series.maps.pop(); series.score = [1, 0]; }],
    ['map after clinch', (series) => { series.maps.push(series.maps[0]); series.score = [3, 0]; }],
    ['series score mismatch', (series) => { series.score = [2, 1]; }],
    ['wrong series winner', (series) => { series.winner = 'opponent'; }],
    ['unknown stage', (series) => { series.stage = 'unknown' as Stage; }],
    ['array stage', (series) => { Object.assign(series, { stage: ['group'] }); }],
  ];
  test.each(cases)('rejects %s', (_, corrupt) => {
    const series = sweep('group');
    corrupt(series);
    expect(() => validateSeries(series, user, opponent, data)).toThrow();
  });


});

describe('tournament MVP', () => {
  test('credits user rounds in lost maps and series with exact stage units', () => {
    const result = sweep('sf', 'opponent');
    // A legal synthetic lost map still includes seven credited user rounds.
    const map = result.maps[0];
    const sides: Side[] = [...Array<Side>(7).fill('user'), ...Array<Side>(13).fill('opponent')];
    const score: [number, number] = [0, 0];
    map.events = sides.map((side, index) => {
      score[side === 'user' ? 0 : 1]++;
      return { cardId: (side === 'user' ? user : opponent).duelist, slot: 'duelist', side, tier: 'routine', points: 1, round: index + 1, score: [...score] };
    });
    map.score = [7, 13];
    expect(() => validateSeries(result, user, opponent, data)).not.toThrow();
    expect(result.score).toEqual([0, 2]);
    expect(ledger([sweep('group'), sweep('qf'), result, sweep('final')], user)).toEqual([
      { cardId: user.duelist, units: 477, finalUnits: 234, semifinalUnits: 35, rounds: 98 },
      ...SLOTS.slice(1).map((slot) => ({ cardId: user[slot], units: 0, finalUnits: 0, semifinalUnits: 0, rounds: 0 })),
    ]);
  });

  test.each(['WW', 'WLW', 'LWW'])('a lower-power player may earn MVP after group path %s', (path) => {
    expect(championMvp(championHistory(path), user, 'champion')).toBe(user.duelist);
  });

  test('omits MVP for active, losing and inconsistent championship histories', () => {
    const history = championHistory();
    expect(championMvp(history, user, 'active')).toBeNull();
    expect(championMvp(history, user, 'eliminated')).toBeNull();
    expect(championMvp([...history.slice(0, -1), sweep('final', 'opponent')], user, 'champion')).toBeNull();
    expect(championMvp(history.slice(0, -1), user, 'champion')).toBeNull();
    expect(championMvp(history.slice(-1), user, 'champion')).toBeNull();
    expect(championMvp(championHistory('WWW'), user, 'champion')).toBeNull();
    expect(championMvp(championHistory('WLL'), user, 'champion')).toBeNull();
    expect(championMvp([...history.slice(0, -2), sweep('qf'), history.at(-1)!], user, 'champion')).toBeNull();
  });

  type Adjustment = [Stage, 'duelist' | 'initiator', number, 1 | 2 | 3];
  function tiedHistory(adjustments: readonly Adjustment[]): SeriesResult[] {
    const history = championHistory();
    for (const series of history) {
      const events = series.maps.flatMap((map) => map.events);
      const assign = (slot: 'duelist' | 'initiator', count: number, points: 1 | 2 | 3) => {
        const tier = points === 3 ? 'decisive' : points === 2 ? 'impact' : 'routine';
        for (const event of events.splice(0, count)) Object.assign(event, { cardId: user[slot], slot, tier, points });
      };
      assign('duelist', 4, 3);
      assign('initiator', 4, 3);
      for (const [stage, slot, count, points] of adjustments) {
        if (stage === series.stage && (stage !== 'group' || series === history[0])) assign(slot, count, points);
      }
      const rest = ['controller', 'sentinel', 'flex'] as const;
      events.forEach((event, index) => {
        const slot = rest[index % rest.length];
        Object.assign(event, { cardId: user[slot], slot });
      });
    }
    return history;
  }

  const ties: Array<[string, Adjustment[]]> = [
    ['final units', [['group', 'initiator', 3, 1], ['final', 'duelist', 2, 1]]],
    ['semifinal units', [['group', 'initiator', 5, 1], ['sf', 'duelist', 4, 1]]],
    ['credited round count', [['group', 'initiator', 1, 2], ['group', 'duelist', 2, 1]]],
  ];
  test.each(ties)('prefers %s when earlier MVP criteria tie', (_, adjustments) => {
    const history = tiedHistory(adjustments);
    const [duelist, initiator] = ledger(history, user);
    expect(duelist.units).toBe(initiator.units);
    expect(championMvp(history, user, 'champion')).toBe(user.duelist);
  });

  test('resolves full ties uniformly with a reproducible seed, independent of assigned slots', () => {
    const history = tiedHistory([]);
    const winners = new Set<string>();
    const swapped = { ...user, duelist: user.initiator, initiator: user.duelist };
    for (let seed = 0; seed < 100; seed++) {
      const winner = championMvp(history, user, 'champion', seed);
      winners.add(winner!);
      expect(championMvp(history, swapped, 'champion', seed)).toBe(winner);
    }
    expect([...winners].sort()).toEqual([user.duelist, user.initiator].sort());
  });
});
