import { describe, expect, it } from 'vitest';
import { BANDS, draftOpponent, opponentSignature } from '../src/engine/opponent';
import { inBand, roundPower, teamPower } from '../src/engine/power';
import { createRng } from '../src/engine/random';
import { SLOTS } from '../src/engine/types';
import { syntheticCard, syntheticGameData, syntheticLineup } from './fixtures';

describe('shared power and seeded draws', () => {
  it('applies the weak-link penalty before the final rounding', () => {
    expect(teamPower([80.01, 93.34, 93.34, 93.33, 93.33]))
      .toEqual({ power: 90.01, units: 180010, mean: 90.67, penalty: 0.665 });
    expect(inBand([80.01, 93.34, 93.34, 93.33, 93.33], [88, 90])).toBe(false);
  });

  it('checks underlying units and rejects a power rounding down to the ceiling', () => {
    const ratings = [90.01, 90, 90, 90, 90];
    expect(teamPower(ratings)).toMatchObject({ power: 90, units: 180004 });
    expect(inBand(ratings, [88, 90])).toBe(false);
  });

  it('rounds signed powers symmetrically at decimal ties', () => {
    expect(roundPower(1.005)).toBe(1.01);
    expect(roundPower(-1.005)).toBe(-1.01);
    expect(roundPower(-0.001)).toBe(0);
    expect(roundPower(7.999)).toBe(8);
    expect(roundPower(-7.999)).toBe(-8);
  });

  it('matches the documented Mulberry32 stream and restores from the exposed state', () => {
    const rng = createRng(1);
    expect(rng.next()).toBe(0.6270739405881613);
    const restored = createRng(rng.state());
    expect(restored.next()).toBe(rng.next());
  });
});

describe('opponent search', () => {
  it.each([88, 90])('accepts the exact final band endpoint %s in fallback', (power) => {
    const data = syntheticGameData(syntheticLineup(power));
    expect(draftOpponent('final', data, [], [], createRng(3), { randomAttempts: 0 }))
      .toMatchObject({ ok: true, band: [88, 90], power, attempts: 0 });
  });

  it('rejects underlying final power above the ceiling despite display rounding', () => {
    const data = syntheticGameData(syntheticLineup([90.01, 90, 90, 90, 90]));
    expect(draftOpponent('final', data, [], [], createRng(3), { randomAttempts: 2 }))
      .toMatchObject({ ok: false, reason: 'no_in_band_roster' });
  });

  it('distinguishes incomplete pools, exhaustive failure and the visit cap', () => {
    const incomplete = syntheticGameData(syntheticLineup(89).slice(0, 4));
    expect(draftOpponent('final', incomplete, [], [], createRng(3)))
      .toMatchObject({ ok: false, reason: 'no_in_band_roster', attempts: 0 });
    const valid = syntheticGameData(syntheticLineup(89));
    expect(draftOpponent('final', valid, [], [], createRng(3), { randomAttempts: 0, candidateVisits: 1 }))
      .toMatchObject({ ok: false, reason: 'search_budget_exhausted', visits: 1 });
    expect(draftOpponent('final', valid, [], [], createRng(3), { randomAttempts: 0, candidateVisits: NaN }))
      .toMatchObject({ ok: false, reason: 'search_budget_exhausted', visits: 0 });
  });

  it('rejects repeat five-identity signatures including variations in assignment', () => {
    const cards = syntheticLineup(89);
    const data = syntheticGameData(cards);
    const priorSignature = opponentSignature(cards.map((card) => card.player_id).reverse());
    expect(draftOpponent('final', data, [], [priorSignature], createRng(4), { randomAttempts: 3 }))
      .toMatchObject({ ok: false, reason: 'no_in_band_roster', attempts: 3 });
  });

  it('rejects an apparently complete set of slots that needs one identity twice', () => {
    const cards = syntheticLineup(89).slice(0, 4);
    const onlyFlex = syntheticCard('duelist', cards[0].player_id, 89, { year: 2022, flex: true });
    expect(draftOpponent('final', syntheticGameData([...cards, onlyFlex]), [], [], createRng(4)))
      .toMatchObject({ ok: false, reason: 'no_in_band_roster', attempts: 0, visits: 0 });
  });

  it('stops drawing as soon as the remaining slots cannot match identities', () => {
    const cards = [
      syntheticCard('duelist', 'a', 89),
      syntheticCard('duelist', 'b', 89),
      syntheticCard('initiator', 'a', 89, { year: 2022 }),
      syntheticCard('initiator', 'c', 89),
      syntheticCard('controller', 'a', 89, { year: 2023 }),
      syntheticCard('controller', 'c', 89, { year: 2022 }),
      syntheticCard('sentinel', 'd', 89),
      syntheticCard('sentinel', 'e', 89, { flex: true }),
    ];
    let draws = 0;
    const rng = { next: () => { draws++; return 0; }, state: () => draws };
    const result = draftOpponent('final', syntheticGameData(cards), [], [], rng, { randomAttempts: 1 });

    // Flex e and Duelist a leave Initiator and Controller competing for c.
    // Reject those two random draws, then shuffle the four two-card pools.
    expect(draws).toBe(6);
    expect(result).toMatchObject({ ok: true, attempts: 1, roster: { duelist: cards[1].id }, power: 89 });
    expect(result.visits).toBeGreaterThan(0);
  });

  it('allows individual ratings outside the band and caps rejected randomized attempts', () => {
    const cards = syntheticLineup([76, 94, 94, 94, 94]);
    const data = syntheticGameData(cards);
    expect(draftOpponent('final', data, [], [], createRng(7), { randomAttempts: 0 }))
      .toMatchObject({ ok: true, power: 88.8 });
    const prior = opponentSignature(cards.map((card) => card.player_id));
    expect(draftOpponent('final', data, [], [prior], createRng(7), { randomAttempts: 10_000 }))
      .toMatchObject({ ok: false, reason: 'no_in_band_roster', attempts: 2048 });
  });

  it('matches deterministically across card order and checks each stage without user identities', () => {
    const data = syntheticGameData();
    const userIds = data.cards.filter((card) => card.year === 2026).map((card) => card.player_id);
    const reordered = syntheticGameData([...data.cards].reverse());
    const first = createRng(42);
    const second = createRng(42);
    const signatures: string[] = [];
    for (const stage of ['group', 'qf', 'sf', 'final'] as const) {
      const result = draftOpponent(stage, data, userIds, signatures, first);
      expect(result).toEqual(draftOpponent(stage, reordered, userIds, signatures, second));
      if (!result.ok) throw new Error(result.reason);
      const cards = SLOTS.map((slot) => data.cardById.get(result.roster[slot])!);
      const ids = cards.map((card) => card.player_id);
      expect(new Set(ids).size).toBe(5);
      expect(ids.some((id) => userIds.includes(id))).toBe(false);
      expect(signatures).not.toContain(result.signature);
      expect(inBand(cards.map((card) => card.overall_rating!), BANDS[stage])).toBe(true);
      signatures.push(result.signature);
    }
    expect(first.state()).toBe(second.state());
  });
});
