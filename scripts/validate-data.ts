import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadDataset } from '../src/engine/data.ts';
import { flexEligible, getSlotPools, isCompleteRoster } from '../src/engine/draft.ts';
import { BANDS, CANDIDATE_VISITS, draftOpponent, mapSlotPools, opponentSignature, RANDOM_ATTEMPTS, searchRosters } from '../src/engine/opponent.ts';
import { POWER_UNITS, teamPower } from '../src/engine/power.ts';
import { createRng } from '../src/engine/random.ts';
import { SLOTS, type CompleteRoster, type GameData, type Stage } from '../src/engine/types.ts';

export const stages = ['group', 'qf', 'sf', 'final'] as const satisfies readonly Stage[];
export const fullSchedule = ['group', 'group', 'group', 'qf', 'sf', 'final'] as const;

export function readPreparedData(path = 'data/champions.json') {
  const json = readFileSync(path, 'utf8');
  const data = loadDataset(JSON.parse(json));
  return { data, sha256: createHash('sha256').update(json).digest('hex') };
}

export function rosterCards(roster: CompleteRoster, data: GameData) {
  return SLOTS.map((slot) => {
    const card = data.cardById.get(roster[slot]);
    assert(card && card.overall_rating !== null, `Missing rated ${slot} card ${roster[slot]}`);
    return { ...card, overall_rating: card.overall_rating };
  });
}

export function describeRoster(roster: CompleteRoster, data: GameData) {
  const cards = rosterCards(roster, data);
  return {
    ...teamPower(cards.map((card) => card.overall_rating)),
    flexQualified: cards.filter(flexEligible).length,
    cards: cards.map((card, index) => ({
      slot: SLOTS[index], cardId: card.id, playerId: card.player_id,
      handle: card.handle, year: card.year, rating: card.overall_rating,
    })),
  };
}

export function validateOpponent(
  result: Extract<ReturnType<typeof draftOpponent>, { ok: true }>,
  stage: Stage,
  data: GameData,
  userIds: readonly string[],
  faced: readonly string[],
) {
  assert(isCompleteRoster(result.roster, data), `Illegal ${stage} opponent composition`);
  const cards = rosterCards(result.roster, data);
  const ids = cards.map((card) => card.player_id);
  assert(ids.every((id) => !userIds.includes(id)), `User identity in ${stage} opponent roster`);
  assert.equal(result.signature, opponentSignature(ids));
  assert(!faced.includes(result.signature), `Repeated ${stage} opponent signature`);
  const { power, units } = teamPower(cards.map((card) => card.overall_rating));
  const band = BANDS[stage];
  assert(result.band[0] === band[0] && result.band[1] === band[1], `Wrong ${stage} power band`);
  assert(units >= band[0] * POWER_UNITS && units <= band[1] * POWER_UNITS, `Out-of-band ${stage} opponent power ${units / POWER_UNITS}`);
  assert.equal(result.power, power);
  assert(result.attempts >= 1 && result.attempts <= RANDOM_ATTEMPTS);
  assert(result.visits >= 0 && result.visits <= CANDIDATE_VISITS);
  return units;
}

function validatePreparedData(path: string) {
  const { data, sha256 } = readPreparedData(path);
  const pools = getSlotPools(data);
  const lowFirst = mapSlotPools(pools, (pool) => [...pool].sort((a, b) => a.overall_rating - b.overall_rating));
  const highFirst = mapSlotPools(lowFirst, (pool) => [...pool].reverse());
  const flexHeavy = mapSlotPools(lowFirst, (pool) =>
    [...pool].sort((a, b) => Number(flexEligible(b)) - Number(flexEligible(a))),
  );
  const witnesses = [
    { scenario: 'low', seed: 31001, search: searchRosters(lowFirst, 0, 90 * POWER_UNITS, CANDIDATE_VISITS) },
    { scenario: 'high', seed: 31002, search: searchRosters(highFirst, 90 * POWER_UNITS + 1, 99 * POWER_UNITS, CANDIDATE_VISITS) },
    { scenario: 'flex-heavy', seed: 31003, search: searchRosters(flexHeavy, 0, 99 * POWER_UNITS, CANDIDATE_VISITS) },
  ].map(({ scenario, seed, search }) => {
    assert(search.match, `No ${scenario} roster witness found after ${search.visits} candidate visits`);
    const { roster } = search.match;
    assert(isCompleteRoster(roster, data));
    const user = describeRoster(roster, data);
    const userIds = user.cards.map((card) => card.playerId);
    const faced: string[] = [];
    const rng = createRng(seed);
    const opponents = fullSchedule.map((stage) => {
      const result = draftOpponent(stage, data, userIds, faced, rng);
      assert(result.ok, `${scenario} seed ${seed} ${stage}: ${JSON.stringify(result)}`);
      const units = validateOpponent(result, stage, data, userIds, faced);
      faced.push(result.signature);
      return { stage, ...result, units };
    });
    return { scenario, seed, user, opponents };
  });

  const identities = new Map<string, Set<number>>();
  for (const { player_id: id, year } of data.cards) {
    const years = identities.get(id) ?? new Set<number>();
    years.add(year);
    identities.set(id, years);
  }
  const eligible = data.cards.filter((card) => card.draft_eligible);
  const ratings = eligible.flatMap((card) => card.overall_rating ?? []);
  return {
    path, sha256, schemaVersion: data.schema_version, ratingVersion: data.rating_version,
    dataVersion: data.data_version, fingerprint: data.fingerprint,
    cards: data.cards.length, teams: data.team_versions.length, eligible: eligible.length,
    nullPowerCards: data.cards.filter((card) => card.overall_rating === null).length,
    cardsWithNullStats: data.cards.filter((card) => Object.values(card.stats).includes(null)).length,
    distinctIds: identities.size, multiYearIds: [...identities.values()].filter((years) => years.size > 1).length,
    playerPower: [Math.min(...ratings), Math.max(...ratings)],
    years: data.years.map((year) => ({
      year,
      cards: data.cards.filter((card) => card.year === year).length,
      teams: data.team_versions.filter((team) => team.year === year).length,
      eligible: eligible.filter((card) => card.year === year).length,
      flex: pools.flex.filter((card) => card.year === year).length,
    })),
    slots: SLOTS.map((slot) => ({
      slot, cards: pools[slot].length, ids: new Set(pools[slot].map((card) => card.player_id)).size,
    })),
    witnesses,
  };
}

if (import.meta.main) {
  console.log(JSON.stringify(validatePreparedData(process.argv[2] ?? 'data/champions.json'), null, 2));
}
