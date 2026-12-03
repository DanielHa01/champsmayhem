import { canAssignSlots, emptyRoster, getSlotPools, type SlotPools } from './draft.ts';
import { POWER_UNITS, powerUnits, teamPower } from './power.ts';
import { sampleDistinct, type Rng } from './random.ts';
import { SLOTS, type CompleteRoster, type GameData, type Slot, type Stage } from './types.ts';

export const BANDS: Record<Stage, readonly [number, number]> = {
  group: [76, 80],
  qf: [80, 84],
  sf: [84, 87],
  final: [88, 90],
};

export const RANDOM_ATTEMPTS = 2048;
export const CANDIDATE_VISITS = 250_000;

type Candidate = SlotPools[Slot][number];
type CandidateRoster = Record<Slot, Candidate>;
type Match = { roster: CompleteRoster; signature: string; power: number };

type DraftResult =
  | (Match & { ok: true; band: readonly [number, number]; attempts: number; visits: number })
  | { ok: false; reason: 'no_in_band_roster' | 'search_budget_exhausted'; attempts: number; visits: number; poolCounts: Record<Slot, number> };

function boundedLimit(value: number, maximum: number): number {
  return Number.isNaN(value) ? 0 : Math.max(0, Math.min(maximum, Math.trunc(value)));
}

export function opponentSignature(playerIds: readonly string[]): string {
  return JSON.stringify([...playerIds].sort());
}

export function mapSlotPools(pools: SlotPools, map: (pool: readonly Candidate[]) => readonly Candidate[]): SlotPools {
  return Object.fromEntries(SLOTS.map((slot) => [slot, map(pools[slot])])) as SlotPools;
}

function constrainedOrder(pools: SlotPools): Slot[] {
  return [...SLOTS].sort((left, right) => pools[left].length - pools[right].length);
}

function hasFiveIdentities(pool: readonly Candidate[]): boolean {
  const ids = new Set<string>();
  for (const card of pool) {
    ids.add(card.player_id);
    if (ids.size === SLOTS.length) return true;
  }
  return false;
}

function matchRoster(roster: CompleteRoster, cards: CandidateRoster, signatures: ReadonlySet<string>): Match | null {
  const signature = opponentSignature(SLOTS.map((slot) => cards[slot].player_id));
  if (signatures.has(signature)) return null;
  const power = teamPower(SLOTS.map((slot) => cards[slot].overall_rating)).power;
  return { roster: { ...roster }, signature, power };
}

export function searchRosters(
  pools: SlotPools,
  lowerUnits: number,
  upperUnits: number,
  limit: number,
  signatures: ReadonlySet<string> = new Set(),
): { match: Match | null; visits: number; exhausted: boolean } {
  const maxVisits = boundedLimit(limit, CANDIDATE_VISITS);
  const order = constrainedOrder(pools);
  const lowFirst = mapSlotPools(pools, (pool) =>
    [...pool].sort((left, right) => left.overall_rating - right.overall_rating),
  );
  const highFirst = mapSlotPools(lowFirst, (pool) => [...pool].reverse());
  const used = new Set<string>();
  const roster = emptyRoster();
  const cards: Partial<CandidateRoster> = {};
  let visits = 0;
  let exhausted = false;

  function search(depth: number, sum: number, minimum: number): Match | null {
    if (depth === SLOTS.length) {
      const units = powerUnits(sum, minimum);
      return units >= lowerUnits && units <= upperUnits
        ? matchRoster(roster as CompleteRoster, cards as CandidateRoster, signatures)
        : null;
    }

    let lowerSum = sum;
    let upperSum = sum;
    let lowerMin = minimum;
    let upperMin = minimum;
    for (let index = depth; index < order.length; index++) {
      const slot = order[index];
      const low = lowFirst[slot].find((card) => !used.has(card.player_id));
      const high = highFirst[slot].find((card) => !used.has(card.player_id));
      if (!low || !high) return null;
      const lowCents = Math.round(low.overall_rating * 100);
      const highCents = Math.round(high.overall_rating * 100);
      lowerSum += lowCents;
      upperSum += highCents;
      lowerMin = Math.min(lowerMin, lowCents);
      upperMin = Math.min(upperMin, highCents);
    }
    // Adjusted power is nondecreasing in every player's rating. Reusing an
    // available identity across these relaxed bounds can only widen them.
    if (powerUnits(lowerSum, lowerMin) > upperUnits || powerUnits(upperSum, upperMin) < lowerUnits) {
      return null;
    }

    const slot = order[depth];
    for (const card of pools[slot]) {
      if (visits >= maxVisits) {
        exhausted = true;
        return null;
      }
      visits++;
      if (used.has(card.player_id)) continue;
      used.add(card.player_id);
      cards[slot] = card;
      roster[slot] = card.id;
      const cents = Math.round(card.overall_rating * 100);
      const result = search(depth + 1, sum + cents, Math.min(minimum, cents));
      if (result || exhausted) return result;
      used.delete(card.player_id);
    }
    return null;
  }

  const match = search(0, 0, Infinity);
  return { match, visits, exhausted };
}

export function draftOpponent(
  stage: Stage,
  data: GameData,
  userIds: readonly string[],
  facedSignatures: readonly string[],
  rng: Rng,
  limits?: { randomAttempts?: number; candidateVisits?: number },
): DraftResult {
  const band = BANDS[stage];
  const lower = band[0] * POWER_UNITS;
  const upper = band[1] * POWER_UNITS;
  const excluded = new Set(userIds);
  const signatures = new Set(facedSignatures);
  const pools = mapSlotPools(getSlotPools(data), (pool) => pool.filter((card) => !excluded.has(card.player_id)));
  const order = constrainedOrder(pools);
  const poolCounts = Object.fromEntries(SLOTS.map((slot) => [slot, pools[slot].length])) as Record<Slot, number>;
  if (!canAssignSlots(order, pools, new Set())) {
    return { ok: false, reason: 'no_in_band_roster', attempts: 0, visits: 0, poolCounts };
  }

  // Five distinct identities in every pool guarantees an available card
  // at every later pick, even after four other identities are used.
  const alwaysCompletable = order.every((slot) => hasFiveIdentities(pools[slot]));
  const maxAttempts = boundedLimit(limits?.randomAttempts ?? RANDOM_ATTEMPTS, RANDOM_ATTEMPTS);
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const used = new Set<string>();
    const roster = emptyRoster();
    const cards: Partial<CandidateRoster> = {};
    let sum = 0;
    let minimum = Infinity;
    for (let depth = 0; depth < order.length; depth++) {
      const slot = order[depth];
      const pool = pools[slot];
      let card = pool[Math.floor(rng.next() * pool.length)];
      if (used.has(card.player_id)) {
        // A second uniform draw over legal cards preserves uniformity; only
        // stable-identity collisions pay for scanning the full slot pool.
        const available = pool.filter((candidate) => !used.has(candidate.player_id));
        if (available.length === 0) break;
        card = available[Math.floor(rng.next() * available.length)];
      }
      used.add(card.player_id);
      cards[slot] = card;
      roster[slot] = card.id;
      const cents = Math.round(card.overall_rating * 100);
      sum += cents;
      minimum = Math.min(minimum, cents);
      if (!alwaysCompletable && !canAssignSlots(order.slice(depth + 1), pools, used)) break;
    }

    if (used.size !== SLOTS.length) continue;
    const units = powerUnits(sum, minimum);
    if (units < lower || units > upper) continue;
    const match = matchRoster(roster as CompleteRoster, cards as CandidateRoster, signatures);
    if (match) return { ...match, ok: true, band, attempts: attempt, visits: 0 };
  }

  const searchPools = mapSlotPools(pools, (pool) => sampleDistinct(pool, pool.length, rng));
  const { match, visits, exhausted } = searchRosters(
    searchPools, lower, upper, limits?.candidateVisits ?? CANDIDATE_VISITS, signatures,
  );
  if (match) return { ...match, ok: true, band, attempts: maxAttempts, visits };
  return {
    ok: false, reason: exhausted ? 'search_budget_exhausted' : 'no_in_band_roster',
    attempts: maxAttempts, visits, poolCounts,
  };
}
