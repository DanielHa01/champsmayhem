import { sampleDistinct, type Rng } from './random.ts';
import { ROLES, SLOTS, type CompleteRoster, type GameData, type PlayerCard, type Role, type Roster, type Slot, type TeamVersion } from './types.ts';

export function emptyRoster(): Roster {
  return { duelist: null, initiator: null, controller: null, sentinel: null, flex: null };
}

type RatedCard = PlayerCard & { overall_rating: number; primary_role: Role };
export type SlotPools = Record<Slot, readonly RatedCard[]>;

function isEligible(card: PlayerCard): card is RatedCard {
  return card.draft_eligible && card.primary_role !== 'unknown' && Number.isFinite(card.overall_rating);
}

export function flexEligible(card: PlayerCard): boolean {
  if (!isEligible(card)) return false;
  const shares = ROLES.map((role) => Math.round((card.role_shares[role] ?? 0) * 10_000));
  return shares.filter((share) => share >= 2000).length >= 2
    && shares.reduce((total, share) => total + share, 0) >= 8000;
}

export function eligibleSlots(card: PlayerCard): Slot[] {
  if (!isEligible(card)) return [];
  return flexEligible(card) ? [card.primary_role, 'flex'] : [card.primary_role];
}

function byId<T extends { id: string }>(a: T, b: T): number {
  return a.id < b.id ? -1 : Number(a.id > b.id);
}

// The loaded card collection is fixed for the lifetime of a game dataset.
const slotPoolsCache = new WeakMap<readonly PlayerCard[], SlotPools>();

export function getSlotPools(data: GameData): SlotPools {
  const existing = slotPoolsCache.get(data.cards);
  if (existing) return existing;

  const pools: Record<Slot, RatedCard[]> = {
    duelist: [], initiator: [], controller: [], sentinel: [], flex: [],
  };
  for (const card of [...data.cards].sort(byId)) {
    if (!isEligible(card)) continue;
    for (const slot of eligibleSlots(card)) pools[slot].push(card);
  }
  slotPoolsCache.set(data.cards, pools);
  return pools;
}

export function canAssignSlots(slots: readonly Slot[], pools: SlotPools, used: ReadonlySet<string>): boolean {
  const assigned = new Map<string, Slot>();
  function assign(slot: Slot, visited: Set<string>): boolean {
    for (const { player_id: id } of pools[slot]) {
      if (used.has(id) || visited.has(id)) continue;
      visited.add(id);
      const previous = assigned.get(id);
      if (previous === undefined || assign(previous, visited)) {
        assigned.set(id, slot);
        return true;
      }
    }
    return false;
  }
  return slots.every((slot) => assign(slot, new Set()));
}

function usedIdentities(roster: Roster, data: GameData): Set<string> | null {
  if (roster === null || typeof roster !== 'object' || Object.keys(roster).length !== SLOTS.length) return null;
  const used = new Set<string>();
  for (const slot of SLOTS) {
    if (!Object.hasOwn(roster, slot)) return null;
    const id = roster[slot];
    if (id === null) continue;
    const card = data.cardById.get(id);
    if (!card || used.has(card.player_id) || !eligibleSlots(card).includes(slot)) return null;
    used.add(card.player_id);
  }
  return used;
}

export function canCompleteRoster(roster: Roster, data: GameData): boolean {
  const used = usedIdentities(roster, data);
  return used !== null && canAssignSlots(SLOTS.filter((slot) => roster[slot] === null), getSlotPools(data), used);
}

export function isCompleteRoster(roster: Roster, data: GameData): roster is CompleteRoster {
  return usedIdentities(roster, data)?.size === SLOTS.length;
}

export function getLegalSlots(card: PlayerCard, roster: Roster, data: GameData): Slot[] {
  const canonical = data.cardById.get(card.id);
  const used = usedIdentities(roster, data);
  if (!canonical || used === null || used.has(canonical.player_id)) return [];

  const open = SLOTS.filter((slot) => roster[slot] === null);
  used.add(canonical.player_id);
  const pools = getSlotPools(data);
  return eligibleSlots(canonical).filter((slot) =>
    roster[slot] === null && canAssignSlots(open.filter((remaining) => remaining !== slot), pools, used),
  );
}

export function getEligibleTeams(roster: Roster, data: GameData): TeamVersion[] {
  return data.team_versions.filter((team) =>
    team.player_card_ids.some((id) => {
      const card = data.cardById.get(id);
      return card !== undefined && getLegalSlots(card, roster, data).length > 0;
    }),
  );
}

export function unavailableReason(card: PlayerCard, roster: Roster, data: GameData): string {
  const canonical = data.cardById.get(card.id);
  if (!canonical || !isEligible(canonical)) return 'Insufficient data';
  if (SLOTS.some((slot) => data.cardById.get(roster[slot] ?? '')?.player_id === canonical.player_id)) {
    return 'Already drafted';
  }
  if (getLegalSlots(canonical, roster, data).length > 0) return '';
  const role = canonical.primary_role;
  if (eligibleSlots(canonical).some((slot) => roster[slot] === null)) return 'Would block completion';
  if (flexEligible(canonical) && roster.flex !== null) return 'Flex filled';
  return `${role[0].toUpperCase()}${role.slice(1)} filled`;
}

export function canReroll(roster: Roster, data: GameData, currentIds: readonly string[]): boolean {
  return currentIds.length > 0 && getEligibleTeams(roster, data).some(({ id }) => !currentIds.includes(id));
}

export function makeOffers(roster: Roster, data: GameData, currentIds: readonly string[], rng: Rng): string[] {
  const ids = getEligibleTeams(roster, data).sort(byId).map(({ id }) => id);
  const alternatives = ids.filter((id) => !currentIds.includes(id));
  if (alternatives.length === 0) {
    return currentIds.filter((id) => ids.includes(id));
  }
  const fresh = sampleDistinct(alternatives, 3, rng);
  const overlap = ids.filter((id) => currentIds.includes(id));
  return [...fresh, ...sampleDistinct(overlap, 3 - fresh.length, rng)];
}
