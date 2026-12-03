import { describe, expect, it } from 'vitest';
import {
  canCompleteRoster, canReroll, eligibleSlots, emptyRoster, getEligibleTeams,
  getLegalSlots, isCompleteRoster, makeOffers, unavailableReason,
} from '../src/engine/draft';
import { createRng } from '../src/engine/random';
import type { Roster } from '../src/engine/types';
import { syntheticCard, syntheticGameData, syntheticLineup } from './fixtures';

describe('role locks and completion matching', () => {
  it('uses four-decimal shares for both Flex thresholds', () => {
    const source = syntheticCard('duelist', 'floating-boundary');
    expect(eligibleSlots({ ...source, role_shares: { duelist: 0.6, initiator: 0.2 } }))
      .toEqual(['duelist', 'flex']);
    expect(eligibleSlots({ ...source, role_shares: { duelist: 0.6001, initiator: 0.1999 } }))
      .toEqual(['duelist']);
    expect(eligibleSlots({ ...source, role_shares: { duelist: 0.5999, initiator: 0.2 } }))
      .toEqual(['duelist']);
    expect(eligibleSlots({ ...source, agents: { one: 20, two: 20 } })).toEqual(['duelist']);
    expect(eligibleSlots({ ...source, draft_eligible: false })).toEqual([]);
  });

  it('retains Flex as a choice after the primary slot locks', () => {
    const cards = syntheticLineup(85);
    const [duelist] = cards;
    const flexibleDuelist = syntheticCard('duelist', 'flexible', 85, { flex: true });
    const backup = syntheticCard('duelist', 'alternate');
    const data = syntheticGameData([...cards, flexibleDuelist, backup]);
    expect(getLegalSlots(flexibleDuelist, emptyRoster(), data)).toEqual(['duelist', 'flex']);
    const roster = { ...emptyRoster(), duelist: duelist.id };
    expect(getLegalSlots(flexibleDuelist, roster, data)).toEqual(['flex']);
    expect(unavailableReason(backup, roster, data)).toBe('Duelist filled');
    expect(getLegalSlots(flexibleDuelist, { ...roster, flex: cards[4].id }, data)).toEqual([]);
  });

  it('protects the last usable Flex identity even across years and primary roles', () => {
    const flexible = syntheticCard('duelist', 'shared', 85, { flex: true });
    const alternateYear = syntheticCard('initiator', 'shared', 88, { year: 2022 });
    const duelist = syntheticCard('duelist', 'other-duelist');
    const initiator = syntheticCard('initiator', 'other-initiator');
    const controller = syntheticCard('controller', 'only-controller');
    const sentinel = syntheticCard('sentinel', 'only-sentinel');
    const data = syntheticGameData([flexible, alternateYear, duelist, initiator, controller, sentinel]);
    const roster = emptyRoster();
    expect(canCompleteRoster(roster, data)).toBe(true);
    expect(getLegalSlots(flexible, roster, data)).toEqual(['flex']);
    expect(getLegalSlots(alternateYear, roster, data)).toEqual([]);
    expect(unavailableReason(alternateYear, roster, data)).toBe('Would block completion');
    expect(unavailableReason(alternateYear, { ...roster, flex: flexible.id }, data)).toBe('Already drafted');
    expect(isCompleteRoster({
      duelist: duelist.id, initiator: alternateYear.id, controller: controller.id,
      sentinel: sentinel.id, flex: flexible.id,
    }, data)).toBe(false);
  });

  it('filters teams whose participants cannot make any legal pick', () => {
    const cards = syntheticLineup(85);
    const weakCard = syntheticCard('controller', 'null-ovr', null, { team: 'null-only' });
    const data = syntheticGameData([...cards, weakCard]);
    expect(getEligibleTeams(emptyRoster(), data).map((team) => team.id)).toEqual([cards[0].team_version_id]);
    expect(unavailableReason(weakCard, emptyRoster(), data)).toBe('Insufficient data');
  });

  it('rejects malformed partial rosters before matching or offering a pick', () => {
    const data = syntheticGameData();
    const extraSlot = { ...emptyRoster(), sixth: null };
    const missingSlot = { duelist: null, initiator: null, controller: null, sentinel: null };
    expect(canCompleteRoster(extraSlot, data)).toBe(false);
    expect(canCompleteRoster(missingSlot as Roster, data)).toBe(false);
    expect(getEligibleTeams(extraSlot, data)).toEqual([]);
  });
});

describe('team offers', () => {
  it('gives distinct legal initial offers and swaps all three when enough alternatives exist', () => {
    const data = syntheticGameData();
    const roster = emptyRoster();
    const rng = createRng(7);
    const original = makeOffers(roster, data, [], rng);
    const replacement = makeOffers(roster, data, original, rng);
    expect(new Set(original).size).toBe(3);
    expect(new Set(replacement).size).toBe(3);
    expect(replacement.some((id) => original.includes(id))).toBe(false);
    expect([...original, ...replacement].every((id) => data.teamById.has(id))).toBe(true);
  });

  it('includes remaining alternatives before overlap and preserves RNG on a no-op', () => {
    const data = syntheticGameData([2021, 2022, 2023, 2024].flatMap((year) => syntheticLineup(85, year)));
    const roster = emptyRoster();
    const rng = createRng(17);
    const original = makeOffers(roster, data, [], rng);
    const replacement = makeOffers(roster, data, original, rng);
    expect(replacement.filter((id) => !original.includes(id))).toHaveLength(1);
    expect(new Set(replacement).size).toBe(3);
    const narrow = syntheticGameData(syntheticLineup(85));
    const onlyTeam = makeOffers(roster, narrow, [], rng);
    const previousState = rng.state();
    expect(onlyTeam).toHaveLength(1);
    expect(canReroll(roster, narrow, onlyTeam)).toBe(false);
    expect(makeOffers(roster, narrow, onlyTeam, rng)).toEqual(onlyTeam);
    expect(rng.state()).toBe(previousState);
  });
});
