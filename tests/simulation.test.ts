import { describe, expect, test } from 'vitest';
import { createRng } from '../src/engine/random';
import type { Rng } from '../src/engine/random';
import {
  championMvp, commentary, highlights, ledger, roundProbability, sampleForm, simulateSeries, validateSeries,
} from '../src/engine/simulation';
import { SLOTS } from '../src/engine/types';
import type { CompleteRoster, GameData, PlayerCard, SeriesResult, Side, SimMap, Stage, Tier } from '../src/engine/types';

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

function mapDraws(winners: readonly Side[], forms = Array<number>(10).fill(0.5)): number[] {
  return [...forms, ...winners.flatMap((side) => [side === 'user' ? 0 : 0.99, 0, 0])];
}

function sweep(stage: Stage, side: Side = 'user'): SeriesResult {
  return simulateSeries(stage, user, opponent, data, scripted([], side === 'user' ? 0 : 0.99));
}

function championHistory(path = 'WW'): SeriesResult[] {
  return [
    ...[...path].map((result) => sweep('group', result === 'W' ? 'user' : 'opponent')),
    sweep('qf'), sweep('sf'), sweep('final'),
  ];
}

describe('map and series simulation', () => {
  test('form samples hit both endpoints with symmetric rounding', () => {
    expect(sampleForm(scripted([0]))).toBe(-8);
    expect(sampleForm(scripted([1 - Number.EPSILON]))).toBe(8);
    expect(sampleForm(scripted([0.5]))).toBe(0);
    expect(sampleForm(scripted([0.123456]))).toBe(-6.02);
    expect(sampleForm(scripted([0.876544]))).toBe(6.02);
    expect(sampleForm(scripted([0.4921875]))).toBe(-0.13);
    expect(sampleForm(scripted([0.5078125]))).toBe(0.13);
  });

  test('the logistic probability stays symmetric, monotonic and unclamped', () => {
    expect(roundProbability(90, 90)).toBe(0.5);
    expect(roundProbability(58, 90)).toBeCloseTo(0.2689414213699951, 15);
    expect(roundProbability(90, 58)).toBeCloseTo(0.7310585786300049, 15);
    expect(roundProbability(55, 100)).toBeGreaterThan(0);
    expect(roundProbability(55, 100)).toBeLessThan(roundProbability(56, 100));
    expect(roundProbability(100, 55)).toBeGreaterThan(roundProbability(100, 56));
  });

  test('samples ten form values in slot order before each map, followed by three draws per round', () => {
    const userRounds = Array<Side>(13).fill('user');
    const rng = scripted([
      ...mapDraws(userRounds, [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 0.99999, 0.5]),
      ...mapDraws(userRounds, Array<number>(10).fill(0.75)),
    ]);
    const result = simulateSeries('group', user, opponent, data, rng);
    expect(result.score).toEqual([2, 0]);
    expect(result.maps).toHaveLength(2);
    expect(result.maps[0].forms).toEqual({ user: [-8, -6, -4, -2, 0], opponent: [2, 4, 6, 8, 0] });
    expect(result.maps[0].probability).toBeCloseTo(0.3908477829747592, 14);
    expect(result.maps[1].forms).toEqual({ user: [4, 4, 4, 4, 4], opponent: [4, 4, 4, 4, 4] });
    expect(result.maps[1].probability).toBeCloseTo(0.45171345820402226, 14);
    expect(rng.state()).toBe(2 * (10 + 13 * 3));
  });

  test('rounds temporary map power to cents after adding the form mean', () => {
    const rng = scripted(mapDraws(Array<Side>(13).fill('user'), [0.500625, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]));
    const result = simulateSeries('group', user, opponent, data, rng);
    expect(result.maps[0].forms.user).toEqual([0.01, 0, 0, 0, 0]);
    expect(result.maps[0].probability).toBeCloseTo(0.45171345820402226, 14);
  });

  test('stops after a two-round lead in overtime and after the third final map win', () => {
    const overtime: Side[] = [
      ...Array.from({ length: 12 }, (): Side[] => ['user', 'opponent']).flat(),
      'user', 'opponent', 'user', 'user',
    ];
    const rng = scripted(mapDraws(overtime));
    const result = simulateSeries('final', user, opponent, data, rng);
    expect(result.score).toEqual([3, 0]);
    expect(result.maps.map((map) => map.score)).toEqual([[15, 13], [13, 0], [13, 0]]);
    expect(result.maps[0].events.slice(24).map((event) => event.score)).toEqual([
      [13, 12], [13, 13], [14, 13], [15, 13],
    ]);
    expect(result.maps[0].events[25]).toEqual({
      cardId: opponent.duelist, slot: 'duelist', side: 'opponent', tier: 'routine',
      points: 1, round: 26, score: [13, 13],
    });
    expect(rng.state()).toBe(30 + 3 * (28 + 13 + 13));
    expect(() => validateSeries(result, user, opponent, data)).not.toThrow();
  });

  test('all contributors can be chosen and the independent tier thresholds are exact', () => {
    const rng = scripted([
      ...Array<number>(10).fill(0.5),
      0, 0, 0.69999,
      0, 0.1, 0.7,
      0, 0.35, 0.94999,
      0, 0.6, 0.95,
      0, 0.99999, 0.99999,
    ]);
    const result = simulateSeries('qf', user, opponent, data, rng);
    expect(result.maps[0].events.slice(0, 5).map((event) => [event.slot, event.tier, event.points])).toEqual([
      ['duelist', 'routine', 1], ['initiator', 'impact', 2], ['controller', 'impact', 2],
      ['sentinel', 'decisive', 3], ['flex', 'decisive', 3],
    ]);
  });

  test('map form changes the winning side’s contributor odds', () => {
    const rng = scripted([
      0.99999, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5,
      0, 0.05, 0,
    ]);
    const result = simulateSeries('qf', user, opponent, data, rng);
    expect(result.maps[0].events[0].cardId).toBe(user.duelist);
  });

  test('even rosters split map wins across many seeded series', () => {
    const evenCards = cards.map((card) => ({ ...card, overall_rating: 90 }));
    const evenData = { ...data, cards: evenCards, cardById: new Map(evenCards.map((card) => [card.id, card])) };
    let maps = 0;
    let wins = 0;
    for (let seed = 0; seed < 1000; seed++) {
      const result = simulateSeries('group', user, opponent, evenData, createRng(seed));
      maps += result.maps.length;
      wins += result.score[0];
    }
    expect(wins / maps).toBeGreaterThan(0.45);
    expect(wins / maps).toBeLessThan(0.55);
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
    const winners = Array.from({ length: 64 }, (_, seed) =>
      simulateSeries('final', user, opponent, data, createRng(seed)).winner);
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
    ['inconsistent probability', (series) => { series.maps[0].probability = 0.5; }],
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

  test('selects three late-stage non-routine highlights by impact, then reveals chronologically', () => {
    const map: SimMap = sweep('sf').maps[0];
    Object.assign(map.events[0], { tier: 'impact', points: 2 });
    Object.assign(map.events[1], { tier: 'impact', points: 2 });
    Object.assign(map.events[3], { tier: 'decisive', points: 3 });
    Object.assign(map.events[5], { tier: 'decisive', points: 3 });
    expect(highlights(map, 'group')).toEqual([]);
    expect(highlights(map, 'qf')).toEqual([]);
    expect(highlights(map, 'sf').map((event) => event.round)).toEqual([1, 4, 6]);
    expect(highlights(map, 'final').map((event) => event.round)).toEqual([1, 4, 6]);
    expect(highlights(sweep('sf').maps[0], 'sf')).toEqual([]);
    expect(map.events.map((event) => event.round)).toEqual(Array.from({ length: 13 }, (_, index) => index + 1));
    const event = sweep('final', 'opponent').maps[0].events[0];
    expect(highlights(sweep('final', 'opponent').maps[0], 'final')[0]).toEqual(event);
    const line = commentary(event, cards[9]);
    expect(line).toContain('Round 1');
    expect(line).toContain('Opponent');
    expect(line).toContain('OF');
    expect(line).toContain('2021');
    expect(line).toContain('0–1');
    expect(line).toContain('adapts');
  });
});

describe('tournament MVP', () => {
  test('credits user rounds in lost maps and series with exact stage units', () => {
    const firstMap = [...Array<Side>(7).fill('user'), ...Array<Side>(13).fill('opponent')];
    const result = simulateSeries('sf', user, opponent, data, scripted(mapDraws(firstMap), 0.99));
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

  test('sorts fully tied MVPs by ascending code-unit card ID', () => {
    expect(championMvp(tiedHistory([]), user, 'champion')).toBe(user.initiator);
  });
});
