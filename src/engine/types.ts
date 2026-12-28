export const ROLES = ['duelist', 'initiator', 'controller', 'sentinel'] as const;
export const ENGINE_VERSION = 'v1.7';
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
  portrait_path?: string; // Optional bundled local asset; never fetch historical portraits.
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
export interface MapPool { stage: Stage; ids: string[]; position: number }
export type Side = 'user' | 'opponent';
export type Tier = 'routine' | 'impact' | 'decisive';
export interface RoundEvent {
  cardId: string; slot: Slot; side: Side; tier: Tier; points: number;
  round: number; score: [number, number];
}
export interface SimMap {
  mapId?: string; // Optional persisted presentation assignment; legacy maps stay neutral.
  forms: { user: number[]; opponent: number[] };
  events: RoundEvent[]; winner: Side; score: [number, number];
}
export interface SeriesResult {
  stage: Stage; maps: SimMap[]; score: [number, number]; winner: Side; probability: number;
  broadcast?: Broadcast; // Engine-only QA records may omit presentation annotations.
}
export interface BroadcastConfig {
  positiveIndividual: number; negativeIndividual: number;
  selectionWeights?: Record<Tier, number>; // Present on v3; frozen v2 keeps its original selection.
}
export interface BroadcastRound {
  round: number; side: Side;
  actor: { cardId: string; slot: Slot } | null;
  line: string | null;
}
export interface Broadcast {
  version: 2 | 3; seed: number; config: BroadcastConfig; maps: BroadcastRound[][]; textChecksum: number;
}
export interface Opponent {
  id: string; label: string; roster: CompleteRoster; signature: string;
  power: number; band: readonly [number, number];
}
export interface PlayedSeries extends SeriesResult {
  groupPowers?: import('./group.ts').GroupPowers; // Opener only. Older runs use independent series.
  opponent: Opponent; rngStart: number; rngSimulation: number; rngEnd: number;
}
export interface PendingOpponent {
  opponent: Opponent; rngStart: number; rngSimulation: number;
}
export interface RunState {
  engineVersion: typeof ENGINE_VERSION; dataVersion: string; fingerprint: string;
  seed: number; rngState: number; screen: 'draft' | 'review' | 'tournament' | 'results';
  roster: Roster; offers: string[]; rerolls: number; groupWins: number; groupLosses: number;
  selectedTeamId?: string | null;
  stage: Stage; ordinal: number; facedSignatures: string[]; history: PlayedSeries[];
  currentSeries: PlayedSeries | null; revealed: number; status: 'active' | 'champion' | 'eliminated';
  pendingOpponent?: PendingOpponent | null;
  mapPool?: MapPool; // Absent until the tournament starts.
  legacySeriesCount?: number; // Frozen v1.6 prefix, never extended by new play.
  recap?: boolean;
  autoPlay?: boolean; // Optional presentation preference for existing saves.
  mvpCardId: string | null; error: string | null;
}
