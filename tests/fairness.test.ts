import { expect, test, vi } from 'vitest';
import * as balance from '../src/engine/balance.ts';
import { createRng } from '../src/engine/random.ts';
import { championMvp, ledger, simulateSeries } from '../src/engine/simulation.ts';
import { SLOTS, type CompleteRoster, type SeriesResult } from '../src/engine/types.ts';
import { syntheticGameData, syntheticLineup } from './fixtures.ts';

const cards = [...syntheticLineup([65, 75, 85, 95, 99], 2021, 'fair-user'), ...syntheticLineup(65, 2021, 'fair-opponent')];
const data = syntheticGameData(cards);
const user = Object.fromEntries(SLOTS.map((slot, i) => [slot, cards[i].id])) as CompleteRoster;
const opponent = Object.fromEntries(SLOTS.map((slot, i) => [slot, cards[i + 5].id])) as CompleteRoster;

function championship(seed: number, roster = user, gameData = data): SeriesResult[] {
  const rng = createRng(seed);
  return (['group', 'group', 'qf', 'sf', 'final'] as const).map(stage => simulateSeries(stage, roster, opponent, gameData, rng));
}

test('changing powers at fixed total and contribution seeds preserves all credits and MVPs', () => {
  // Reverse the unequal powers: team mean/minimum and every predetermined result stay fixed.
  const changed = cards.map((card, i) => ({ ...card, overall_rating: i < 5 ? cards[4 - i].overall_rating : card.overall_rating }));
  const changedData = syntheticGameData(changed);
  for (let seed = 0; seed < 100; seed++) {
    const first = championship(seed), second = championship(seed, user, changedData);
    expect(second).toEqual(first);
    expect(championMvp(second, user, 'champion', seed)).toBe(championMvp(first, user, 'champion', seed));
  }
});

test('reassigning roles preserves individual contribution scores and MVP selection', () => {
  const reassigned = Object.fromEntries(SLOTS.map((slot, i) => [slot, user[SLOTS[(i + 1) % 5]]])) as CompleteRoster;
  for (let seed = 0; seed < 100; seed++) {
    const first = championship(seed), second = championship(seed, reassigned);
    expect(ledger(second, reassigned).sort((a, b) => a.cardId.localeCompare(b.cardId)))
      .toEqual(ledger(first, user).sort((a, b) => a.cardId.localeCompare(b.cardId)));
    expect(championMvp(second, reassigned, 'champion', seed)).toBe(championMvp(first, user, 'champion', seed));
  }
});

test('mixed 65–99 power players have uniform contributions and MVP opportunities across 100,000 seeded championships', () => {
  // Isolate contribution/MVP fairness from the new stage threshold odds.
  const winner = vi.spyOn(balance, 'selectSeriesWinner').mockReturnValue('user');
  try {
  const mvps = new Map(cards.slice(0, 5).map(card => [card.id, 0]));
  const rounds = new Map(mvps), tiers = [0, 0, 0];
  let champions = 0;
  for (let seed = 0; seed < 100_000; seed++) {
    const history = championship(seed);
    // Isolated synthetic MVP study: opponents have 65 power, outside production bands.
    if (history.some(series => series.winner !== 'user')) continue;
    const mvp = championMvp(history, user, 'champion', seed)!;
    expect(mvp).not.toBeNull();
    mvps.set(mvp, mvps.get(mvp)! + 1);
    for (const series of history) for (const map of series.maps) for (const event of map.events) {
      if (event.side !== 'user') continue;
      rounds.set(event.cardId, rounds.get(event.cardId)! + 1);
      tiers[event.points - 1]++;
    }
    champions++;
  }
  const total = [...rounds.values()].reduce((a, b) => a + b, 0);
  for (const count of mvps.values()) expect(count / champions).toBeGreaterThan(0.19);
  for (const count of mvps.values()) expect(count / champions).toBeLessThan(0.21);
  for (const count of rounds.values()) expect(Math.abs(count / total - 0.2)).toBeLessThan(0.001);
  tiers.forEach((count, i) => expect(Math.abs(count / total - [0.7, 0.25, 0.05][i])).toBeLessThan(0.001));
  console.log(JSON.stringify({ synthetic: true, forcedWinners: true, champions, ratings: cards.slice(0, 5).map(card => card.overall_rating),
    mvp: [...mvps.values()], contributions: [...rounds.values()], tiers, total }, null, 2));
  } finally { winner.mockRestore(); }
}, 120_000);
