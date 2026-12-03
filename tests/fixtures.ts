import { ROLES, type Dataset, type GameData, type PlayerCard, type Role, type TeamVersion } from '../src/engine/types.ts';

export const syntheticYears = [2021, 2022, 2023, 2024, 2025, 2026];

export function syntheticCard(
  role: Role,
  playerId: string,
  power: number | null = 85,
  options: { year?: number; team?: string; flex?: boolean } = {},
): PlayerCard {
  const year = options.year ?? 2021;
  const team = options.team ?? 'synthetic-team';
  const teamVersionId = `champions-${year}:${team}`;
  const secondaryRole = ROLES.find((candidate) => candidate !== role)!;
  const roleShares = options.flex ? { [role]: 0.8, [secondaryRole]: 0.2 } : { [role]: 1 };
  return {
    id: `${teamVersionId}:${playerId}`,
    player_id: playerId,
    handle: `Synthetic ${playerId}`,
    team_version_id: teamVersionId,
    team_id: team,
    team_name: `Synthetic ${team}`,
    year,
    maps_played: 2,
    rounds_played: 40,
    agents: { synthetic: 40 },
    role_shares: roleShares,
    primary_role: role,
    stats: {
      rating: 1.12, acs: 205.5, adr: 140, kast: 70, kills: 30, deaths: 30, assists: 12,
      first_kills: null, first_deaths: null, kpr: 0.75, dpr: 0.75, apr: 0.3, fkpr: null, fdpr: null,
    },
    coverage_rounds: {
      rating: 40, acs: 40, adr: 40, kast: 40, kills: 40, deaths: 40, assists: 40,
      first_kills: 0, first_deaths: 0,
    },
    overall_rating: power,
    draft_eligible: power !== null,
  };
}

export function syntheticLineup(
  ratings: number | readonly [number, number, number, number, number],
  year = 2021,
  team = 'synthetic-team',
): PlayerCard[] {
  const power = typeof ratings === 'number' ? Array<number>(5).fill(ratings) : ratings;
  return [...ROLES, 'initiator' as const].map((role, index) => syntheticCard(
    role, `${year}-${team}-${index}`, power[index], { year, team, flex: index === 4 },
  ));
}

export function syntheticDataset(
  cards = syntheticYears.flatMap((year, index) =>
    syntheticLineup([76, 78, 82, 85, 89, 95][index], year)),
): Dataset {
  const teams = new Map<string, TeamVersion>();
  for (const card of cards) {
    const team = teams.get(card.team_version_id) ?? {
      id: card.team_version_id, team_id: card.team_id, name: card.team_name,
      year: card.year, player_card_ids: [],
    };
    team.player_card_ids.push(card.id);
    teams.set(team.id, team);
  }
  return {
    schema_version: 1, rating_version: 'v3-decimal', data_version: 'synthetic-v1',
    years: [...syntheticYears], cards, team_versions: [...teams.values()],
  };
}

// Focused engine tests construct already-validated shapes, including deliberately infeasible pools.
export function syntheticGameData(cards?: PlayerCard[]): GameData {
  const data = syntheticDataset(cards);
  return {
    ...data, fingerprint: 'synthetic-v1',
    cardById: new Map(data.cards.map((card) => [card.id, card])),
    teamById: new Map(data.team_versions.map((team) => [team.id, team])),
  };
}
