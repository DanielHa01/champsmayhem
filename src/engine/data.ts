import { canCompleteRoster, emptyRoster, flexEligible, getSlotPools } from './draft.ts';
import { CANDIDATE_VISITS, draftOpponent, mapSlotPools, searchRosters } from './opponent.ts';
import { POWER_UNITS } from './power.ts';
import { createRng } from './random.ts';
import { ROLES, SLOTS, type Dataset, type GameData, type PlayerCard, type Stage, type TeamVersion } from './types.ts';

const YEARS = [2021, 2022, 2023, 2024, 2025, 2026];
const RATING_VERSION = 'v3-decimal';
const STATS = ['rating', 'acs', 'adr', 'kast', 'kills', 'deaths', 'assists', 'first_kills', 'first_deaths'];
const RATES = ['kpr', 'dpr', 'apr', 'fkpr', 'fdpr'];

function invalid(field: string, expectation: string): never {
  throw new Error(`Invalid Champions dataset: ${field} ${expectation}.`);
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    invalid(field, 'must be an object');
  }
  return value as Record<string, unknown>;
}

function array(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) invalid(field, 'must be an array');
  return value;
}

function string(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.length || value.trim() !== value) {
    invalid(field, 'must be a nonempty, trimmed string');
  }
  return value;
}

function identity(value: unknown, field: string): string {
  const id = string(value, field);
  if (id.includes(':')) invalid(field, 'must be a single identity component');
  return id;
}

function yearNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !YEARS.includes(value)) {
    invalid(field, 'must be a supported Champions year (2021–2026)');
  }
  return value;
}

function number(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    invalid(field, 'must be a finite nonnegative number');
  }
  return value;
}

function whole(value: unknown, field: string): number {
  const count = number(value, field);
  if (!Number.isSafeInteger(count)) invalid(field, 'must be a whole number');
  return count;
}

function onGrid(value: unknown, scale: number, field: string): number {
  const decimal = number(value, field);
  if (Math.round(decimal * scale) / scale !== decimal) {
    invalid(field, `must be on the 1/${scale} grid`);
  }
  return decimal;
}

function parseCard(value: unknown, index: number): PlayerCard {
  const path = `cards[${index}]`;
  const card = record(value, path);
  const playerId = identity(card.player_id, `${path}.player_id`);
  const teamId = identity(card.team_id, `${path}.team_id`);
  const year = yearNumber(card.year, `${path}.year`);
  const teamVersionId = `champions-${year}:${teamId}`;
  const id = `${teamVersionId}:${playerId}`;
  if (card.id !== id) invalid(`${path}.id`, `must be ${id}`);
  if (card.team_version_id !== teamVersionId) {
    invalid(`${path}.team_version_id`, `must be ${teamVersionId}`);
  }

  const rounds = whole(card.rounds_played, `${path}.rounds_played`);
  const agentData = record(card.agents, `${path}.agents`);
  const agents = Object.fromEntries(Object.keys(agentData).sort().map((agent) =>
    [agent, whole(agentData[agent], `${path}.agents.${agent}`)],
  ));
  if (Object.values(agents).reduce((total, count) => total + count, 0) > rounds) {
    invalid(`${path}.agents`, 'cannot exceed the played rounds');
  }

  const role = ROLES.find((candidate) => candidate === card.primary_role);
  if (!role && card.primary_role !== 'unknown') invalid(`${path}.primary_role`, 'must be a core role or unknown');
  const shares = record(card.role_shares, `${path}.role_shares`);
  const roleShares: PlayerCard['role_shares'] = {};
  let knownUnits = 0;
  for (const key of Object.keys(shares).sort()) {
    const knownRole = ROLES.find((candidate) => candidate === key);
    if (!knownRole) invalid(`${path}.role_shares`, `has unknown role ${key}`);
    const share = onGrid(shares[key], 10_000, `${path}.role_shares.${key}`);
    if (share > 1) invalid(`${path}.role_shares.${key}`, 'cannot exceed one');
    roleShares[knownRole] = share;
    knownUnits += Math.round(share * 10_000);
  }
  // The export rounds up to four role shares independently. Their sum may
  // exceed one by at most two ten-thousandths due to that input precision.
  if (knownUnits > 10_002) invalid(`${path}.role_shares`, 'cannot exceed all played rounds');
  if (role && !roleShares[role]) invalid(`${path}.role_shares`, 'must include the known primary role');

  const statData = record(card.stats, `${path}.stats`);
  const stats = Object.fromEntries([...STATS, ...RATES].map((stat) => {
    const value = statData[stat];
    if (value === null) return [stat, null];
    const field = `${path}.stats.${stat}`;
    return [stat, stat === 'rating' ? onGrid(value, 100, field) : number(value, field)];
  }));
  const coverageData = record(card.coverage_rounds, `${path}.coverage_rounds`);
  const coverage = Object.fromEntries(STATS.map((stat) => {
    const field = `${path}.coverage_rounds.${stat}`;
    const value = whole(coverageData[stat], field);
    if (value > rounds) invalid(field, 'cannot exceed the played rounds');
    return [stat, value];
  }));

  const power = card.overall_rating === null
    ? null
    : onGrid(card.overall_rating, 100, `${path}.overall_rating`);
  if (power !== null && (power < 65 || power > 99)) {
    invalid(`${path}.overall_rating`, 'must be within 65–99');
  }
  if (typeof card.draft_eligible !== 'boolean') invalid(`${path}.draft_eligible`, 'must be a boolean');
  if (card.draft_eligible && (power === null || !role)) {
    invalid(`${path}.draft_eligible`, 'requires a rating and known primary role');
  }

  return {
    ...(typeof card.portrait_path === 'string' ? { portrait_path: card.portrait_path } : {}),
    id, player_id: playerId, handle: string(card.handle, `${path}.handle`),
    team_version_id: teamVersionId, team_id: teamId,
    team_name: string(card.team_name, `${path}.team_name`), year,
    maps_played: whole(card.maps_played, `${path}.maps_played`), rounds_played: rounds,
    agents, role_shares: roleShares, primary_role: role ?? 'unknown',
    stats, coverage_rounds: coverage, overall_rating: power, draft_eligible: card.draft_eligible,
  };
}

function parseTeam(value: unknown, index: number): TeamVersion {
  const path = `team_versions[${index}]`;
  const team = record(value, path);
  const teamId = identity(team.team_id, `${path}.team_id`);
  const year = yearNumber(team.year, `${path}.year`);
  const id = `champions-${year}:${teamId}`;
  if (team.id !== id) invalid(`${path}.id`, `must be ${id}`);
  const ids = array(team.player_card_ids, `${path}.player_card_ids`).map((id) =>
    string(id, `${path}.player_card_ids`),
  );
  if (ids.length === 0 || new Set(ids).size !== ids.length) {
    invalid(`${path}.player_card_ids`, 'must list unique participants');
  }
  return { id, team_id: teamId, name: string(team.name, `${path}.name`), year, player_card_ids: ids };
}

function indexRecords<T extends { id: string }>(records: readonly T[], field: string): Map<string, T> {
  const index = new Map(records.map((entry) => [entry.id, entry]));
  if (index.size !== records.length) invalid(field, 'must contain unique IDs');
  return index;
}

function fingerprint(dataset: Dataset): string {
  // FNV-1a over normalized game data. Ignored legacy metadata therefore
  // neither influences selection nor invalidates a run.
  const value = JSON.stringify(dataset);
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < value.length; index++) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(value.charCodeAt(index))) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

function assertFeasible(data: GameData): void {
  if (!canCompleteRoster(emptyRoster(), data)) {
    invalid('cards', 'do not contain a complete roster of five distinct stable player IDs');
  }

  const pools = getSlotPools(data);
  const highFirst = mapSlotPools(pools, (pool) =>
    [...pool].sort((left, right) => right.overall_rating - left.overall_rating),
  );
  const strong = searchRosters(highFirst, 90 * POWER_UNITS + 1, 99 * POWER_UNITS, CANDIDATE_VISITS);
  if (!strong.match) {
    if (strong.exhausted) invalid('cards', 'could not verify a legal roster above 90 within the search budget');
    invalid('cards', 'must support a legal roster with underlying power above 90');
  }

  const lowFirst = mapSlotPools(highFirst, (pool) => [...pool].reverse());
  const flexFirst = mapSlotPools(pools, (pool) =>
    [...pool].sort((left, right) => Number(flexEligible(right)) - Number(flexEligible(left))),
  );
  const low = searchRosters(lowFirst, 0, 99 * POWER_UNITS, CANDIDATE_VISITS);
  const flexHeavy = searchRosters(flexFirst, 0, 99 * POWER_UNITS, CANDIDATE_VISITS);
  const ladder: Stage[] = ['group', 'group', 'group', 'qf', 'sf', 'final'];
  for (const [label, candidate] of [
    ['high power', strong.match],
    ['low power', low.match],
    ['Flex-heavy', flexHeavy.match],
  ] as const) {
    if (!candidate) invalid('cards', `could not verify a representative ${label} roster`);
    const excluded = SLOTS.map((slot) => data.cardById.get(candidate.roster[slot])!.player_id);
    const faced: string[] = [];
    const rng = createRng(0x72a4f031);
    for (const stage of ladder) {
      const opponent = draftOpponent(stage, data, excluded, faced, rng);
      if (!opponent.ok) invalid('cards', `could not verify the ${stage} opponent band for a ${label} roster (${opponent.reason})`);
      faced.push(opponent.signature);
    }
  }
}

export function loadDataset(raw: unknown): GameData {
  const input = record(raw, 'root');
  if (input.schema_version !== 1) invalid('schema_version', 'must be 1');
  if (input.rating_version !== RATING_VERSION) invalid('rating_version', `must be ${RATING_VERSION}`);
  const dataVersion = string(input.data_version, 'data_version');
  const years = array(input.years, 'years').map((year) => yearNumber(year, 'years'));
  if (years.length !== YEARS.length || new Set(years).size !== YEARS.length) {
    invalid('years', 'must include each Champions event from 2021 through 2026 exactly once');
  }

  const cards = array(input.cards, 'cards').map(parseCard);
  const teams = array(input.team_versions, 'team_versions').map(parseTeam);
  const cardById = indexRecords(cards, 'cards');
  const teamById = indexRecords(teams, 'team_versions');
  const memberships = new Set<string>();
  for (const team of teams) {
    for (const id of team.player_card_ids) {
      const card = cardById.get(id);
      if (!card || card.team_version_id !== team.id || card.team_name !== team.name) {
        invalid(`team_versions[${team.id}].player_card_ids`, `has an invalid participant reference ${id}`);
      }
      memberships.add(id);
    }
  }
  if (memberships.size !== cards.length) invalid('cards', 'include a card without its historical team membership');
  for (const year of YEARS) {
    if (!cards.some((card) => card.year === year)) invalid('cards', `do not represent Champions ${year}`);
  }

  const dataset: Dataset = {
    schema_version: 1, rating_version: RATING_VERSION, data_version: dataVersion,
    years: [...YEARS], cards, team_versions: teams,
  };
  const data = { ...dataset, fingerprint: fingerprint(dataset), cardById, teamById };
  assertFeasible(data);
  return data;
}
