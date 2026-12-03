export const ROLES = ['duelist', 'initiator', 'controller', 'sentinel'] as const;
export const SLOTS = [...ROLES, 'flex'] as const;
export type Role = typeof ROLES[number];
export type Slot = typeof SLOTS[number];
export type Roster = Record<Slot, string | null>;
export type CompleteRoster = Record<Slot, string>;
export interface PlayerCard {
  id: string; player_id: string; handle: string; team_version_id: string;
  team_id: string; team_name: string; year: number; maps_played: number;
  rounds_played: number; agents: Record<string, number>;
  role_shares: Partial<Record<Role, number>>; primary_role: Role | 'unknown';
  stats: Record<string, number | null>; coverage_rounds: Record<string, number>;
  overall_rating: number | null; draft_eligible: boolean;
}
export interface TeamVersion {
  id: string; team_id: string; name: string; year: number; player_card_ids: string[];
  lineup_ids?: string[]; opponent_eligible?: boolean;
}
export interface Dataset {
  schema_version: 1; rating_version: string; data_version: string; years: number[];
  cards: PlayerCard[]; team_versions: TeamVersion[];
}
export interface GameData extends Dataset {
  fingerprint: string; cardById: Map<string, PlayerCard>; teamById: Map<string, TeamVersion>;
}
export type Stage = 'group' | 'qf' | 'sf' | 'final';
export type Side = 'user' | 'opponent';
export type Tier = 'routine' | 'impact' | 'decisive';
export interface RoundEvent {
  cardId: string; slot: Slot; side: Side; tier: Tier; points: number;
  round: number; score: [number, number];
}
export interface SimMap {
  forms: { user: number[]; opponent: number[] }; probability: number;
  events: RoundEvent[]; winner: Side; score: [number, number];
}
export interface SeriesResult {
  stage: Stage; maps: SimMap[]; score: [number, number]; winner: Side;
}
export interface Opponent {
  id: string; label: string; roster: CompleteRoster; signature: string;
  power: number; band: readonly [number, number];
}
export interface PlayedSeries extends SeriesResult {
  opponent: Opponent; rngStart: number; rngSimulation: number; rngEnd: number;
}
export interface RunState {
  engineVersion: 'v1.3'; dataVersion: string; fingerprint: string;
  seed: number; rngState: number; screen: 'draft' | 'review' | 'tournament' | 'results';
  roster: Roster; offers: string[]; rerolls: number; groupWins: number; groupLosses: number;
  stage: Stage; ordinal: number; facedSignatures: string[]; history: PlayedSeries[];
  currentSeries: PlayedSeries | null; revealed: number; status: 'active' | 'champion' | 'eliminated';
  mvpCardId: string | null; error: string | null;
}
