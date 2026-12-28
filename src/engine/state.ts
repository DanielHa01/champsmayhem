import { ENGINE_VERSION, SLOTS, type BroadcastConfig, type GameData, type PendingOpponent, type PlayedSeries, type Roster, type RunState, type Slot } from './types.ts';
import { consumeMaps, createMapPool, validateMapCapacity } from './maps.ts';
import { groupPowers, groupWinner, sampleGroup, type GroupPowers } from './group.ts';
import { teamPower } from './power.ts';
import { emptyRoster, getLegalSlots, isCompleteRoster, makeOffers } from './draft.ts';
import { createRng } from './random.ts';
import { draftOpponent } from './opponent.ts';
import { championMvp, simulateSeries } from './simulation.ts';
import { buildBroadcast } from './commentary.ts';

export type RunAction =
  | { type: 'CHOOSE_TEAM'; teamId: string }
  | { type: 'PICK'; cardId: string; slot: Slot; pick: number }
  | { type: 'REROLL'; offersKey: string }
  | { type: 'START_TOURNAMENT'; autoPlay?: boolean }
  | { type: 'SET_AUTO_PLAY'; enabled: boolean }
  | { type: 'COMMIT_OPPONENT'; ordinal: number; rngStart: number; pending: PendingOpponent | null; error: string | null }
  | { type: 'SIMULATE'; ordinal: number }
  | { type: 'COMMIT_SERIES'; ordinal: number; rngStart: number; series: PlayedSeries | null; error: string | null }
  | { type: 'REVEAL'; ordinal: number }
  | { type: 'SKIP' }
  | { type: 'COMPLETE_SERIES'; ordinal: number }
  | { type: 'ADVANCE'; ordinal: number };

export interface RunTransition { base: RunState | null; next: RunState | null }
// React owns the state but commits only precomputed event-handler transitions.
export function commitRun(state: RunState | null, transition: RunTransition): RunState | null {
  return state === transition.base ? transition.next : state;
}

export function createRun(seed: number, data: GameData): RunState {
  validateMapCapacity();
  const rng = createRng(seed);
  const roster = emptyRoster();
  const offers = makeOffers(roster, data, [], rng);
  return {
    engineVersion: ENGINE_VERSION, dataVersion: data.data_version, fingerprint: data.fingerprint,
    seed: seed >>> 0, rngState: rng.state(), screen: 'draft', roster, offers, selectedTeamId: null, rerolls: 3,
    groupWins: 0, groupLosses: 0, stage: 'group', ordinal: 0, facedSignatures: [],
    history: [], currentSeries: null, revealed: 0, status: 'active', mvpCardId: null,
    autoPlay: false, error: offers.length ? null : 'No legal draft offers. The prepared pool cannot complete this roster.',
  };
}
export const pickCount = (roster: Roster) => SLOTS.filter(slot => roster[slot] !== null).length;
export const totalRounds = (series: PlayedSeries) => series.maps.reduce((n, map) => n + map.events.length, 0);

// Preparation happens outside React's reducer/render and is committed once.
export function prepareOpponentAction(state: RunState, data: GameData): Extract<RunAction, { type: 'COMMIT_OPPONENT' }> {
  const action: Extract<RunAction, { type: 'COMMIT_OPPONENT' }> = { type: 'COMMIT_OPPONENT', ordinal: state.ordinal, rngStart: state.rngState, pending: null, error: null };
  if (state.status !== 'active' || state.screen !== 'tournament' || state.currentSeries || state.pendingOpponent || state.recap || state.error || !isCompleteRoster(state.roster, data)) return action;
  const roster = state.roster;
  const rng = createRng(state.rngState);
  const result = draftOpponent(state.stage, data, SLOTS.map(s => data.cardById.get(roster[s])!.player_id), state.facedSignatures, rng);
  if (!result.ok) return { ...action, error: `Opponent generation failed (${result.reason}). Stage ${state.stage}; seed ${state.seed}; attempts ${result.attempts}; visits ${result.visits}; pool ${JSON.stringify(result.poolCounts)}. Your run has not been counted as a loss.` };
  const ordinal = state.ordinal + 1;
  const opponent = { id: `${state.seed}:${ordinal}`, label: `Challenger ${ordinal}`, roster: result.roster, signature: result.signature, power: result.power, band: result.band };
  return { ...action, pending: { opponent, rngStart: state.rngState, rngSimulation: rng.state() } };
}

export function prepareSeriesAction(state: RunState, data: GameData, commentary: Partial<BroadcastConfig> = {}): Extract<RunAction, { type: 'COMMIT_SERIES' }> {
  const action: Extract<RunAction, { type: 'COMMIT_SERIES' }> = { type: 'COMMIT_SERIES', ordinal: state.ordinal, rngStart: state.rngState, series: null, error: null };
  if (state.status !== 'active' || state.screen !== 'tournament' || state.currentSeries || state.recap || state.error || !isCompleteRoster(state.roster, data)) return action;
  // CLI callers may still prepare and play in one action; the UI always previews.
  const prepared = state.pendingOpponent ? { pending: state.pendingOpponent, error: null } : prepareOpponentAction(state, data);
  if (!prepared.pending) return { ...action, error: prepared.error };
  const { opponent, rngStart, rngSimulation } = prepared.pending;
  const roster = state.roster;
  const rng = createRng(rngSimulation);
  let forecast: GroupPowers | undefined;
  let winner;
  if (state.stage === 'group') {
    const opener = state.history[0];
    if (!opener) {
      const ids = SLOTS.map(slot => data.cardById.get(roster[slot])!.player_id);
      try {
        forecast = groupPowers(data, ids, opponent, rngSimulation);
      } catch (error) {
        return { ...action, error: error instanceof Error ? error.message : 'Group generation failed.' };
      }
    }
    const powers = opener?.groupPowers ?? forecast;
    if (powers) {
      const power = teamPower(SLOTS.map(slot => data.cardById.get(roster[slot])!.overall_rating!)).power;
      winner = groupWinner(sampleGroup(power, powers, opener?.rngSimulation ?? rngSimulation), state.history.length);
    }
  }
  const simulation = simulateSeries(state.stage, state.roster, opponent.roster, data, rng, undefined, winner);
  try {
    const assigned = consumeMaps(state.mapPool ?? createMapPool(state.seed, state.stage), simulation.maps.length);
    simulation.maps = simulation.maps.map((map, index) => ({ ...map, mapId: assigned.ids[index] }));
  } catch (error) {
    return { ...action, error: error instanceof Error ? error.message : 'Map configuration error.' };
  }
  simulation.broadcast = buildBroadcast(simulation, state.roster, data, rngSimulation, commentary);
  return { ...action, series: { ...simulation, ...(forecast && { groupPowers: forecast }), opponent, rngStart, rngSimulation, rngEnd: rng.state() } };
}

export function reduceRun(state: RunState, action: RunAction, data: GameData): RunState {
  if (action.type === 'ADVANCE' && state.recap && action.ordinal === state.ordinal) {
    return { ...state, recap: false, screen: state.status === 'active' ? 'tournament' : 'results' };
  }
  if (state.status !== 'active') return state;
  switch (action.type) {
    case 'SET_AUTO_PLAY':
      return (state.screen === 'review' || state.screen === 'tournament') && !state.error
        ? { ...state, autoPlay: action.enabled } : state;
    case 'CHOOSE_TEAM':
      return state.screen === 'draft' && !state.selectedTeamId && state.offers.includes(action.teamId)
        ? { ...state, selectedTeamId: action.teamId } : state;
    case 'PICK': {
      if (state.screen !== 'draft' || action.pick !== pickCount(state.roster)) return state;
      const card = data.cardById.get(action.cardId);
      if (!card || !state.offers.includes(card.team_version_id) || state.selectedTeamId && card.team_version_id !== state.selectedTeamId || !getLegalSlots(card, state.roster, data).includes(action.slot)) return state;
      const roster = { ...state.roster, [action.slot]: card.id };
      const complete = isCompleteRoster(roster, data);
      const rng = createRng(state.rngState);
      const offers = complete ? [] : makeOffers(roster, data, [], rng);
      return { ...state, roster, offers, selectedTeamId: null, screen: complete ? 'review' : 'draft', rngState: rng.state(), error: !complete && !offers.length ? 'The prepared pool has no legal offers. Restart to draft again.' : null };
    }
    case 'REROLL': {
      if (state.screen !== 'draft' || state.selectedTeamId || state.rerolls <= 0 || action.offersKey !== state.offers.join('|')) return state;
      const rng = createRng(state.rngState);
      const offers = makeOffers(state.roster, data, state.offers, rng);
      if ([...offers].sort().join('|') === [...state.offers].sort().join('|')) return state;
      return { ...state, offers, rerolls: state.rerolls - 1, rngState: rng.state() };
    }
    case 'START_TOURNAMENT':
      return state.screen === 'review' && isCompleteRoster(state.roster, data) ? { ...state, screen: 'tournament', autoPlay: action.autoPlay ?? state.autoPlay ?? false, mapPool: createMapPool(state.seed, 'group') } : state;
    case 'SIMULATE': {
      // Convenience for non-React engine callers and reproducible CLI QA.
      if (action.ordinal !== state.ordinal) return state;
      return reduceRun(state, prepareSeriesAction(state, data), data);
    }
    case 'COMMIT_OPPONENT': {
      if (state.screen !== 'tournament' || state.currentSeries || state.pendingOpponent || state.recap || state.error || action.ordinal !== state.ordinal || action.rngStart !== state.rngState) return state;
      if (action.error) return { ...state, error: action.error };
      return action.pending ? { ...state, pendingOpponent: action.pending } : state;
    }
    case 'COMMIT_SERIES': {
      if (state.screen !== 'tournament' || state.currentSeries || state.recap || state.error || action.ordinal !== state.ordinal || action.rngStart !== state.rngState) return state;
      if (action.error) return { ...state, error: action.error };
      const series = action.series;
      if (!series || series.rngStart !== state.rngState || series.stage !== state.stage) return state;
      const assigned = consumeMaps(state.mapPool ?? createMapPool(state.seed, state.stage), series.maps.length);
      if (series.maps.some((map, index) => map.mapId !== assigned.ids[index])) return state;
      return { ...state, mapPool: assigned.pool, pendingOpponent: null, ordinal: state.ordinal + 1, currentSeries: series, revealed: 0, facedSignatures: [...state.facedSignatures, series.opponent.signature], rngState: series.rngEnd };
    }
    case 'REVEAL':
      return state.currentSeries && state.ordinal === action.ordinal ? { ...state, revealed: Math.min(totalRounds(state.currentSeries), state.revealed + 1) } : state;
    case 'SKIP':
      return state.currentSeries ? { ...state, revealed: totalRounds(state.currentSeries) } : state;
    case 'COMPLETE_SERIES': {
      if (state.recap || !state.currentSeries) return state;
      const advanced = reduceRun(state, { type: 'ADVANCE', ordinal: action.ordinal }, data);
      return advanced === state ? state : { ...advanced, screen: 'tournament', recap: true };
    }
    case 'ADVANCE': {
      const series = state.currentSeries;
      if (!series || action.ordinal !== state.ordinal || state.revealed !== totalRounds(series)) return state;
      const history = [...state.history, series];
      let { groupWins, groupLosses, stage } = state;
      let status: RunState['status'] = 'active';
      if (stage === 'group') {
        groupWins += Number(series.winner === 'user');
        groupLosses += Number(series.winner === 'opponent');
        if (groupLosses === 2) status = 'eliminated';
        else if (groupWins === 2) stage = 'qf';
      } else if (series.winner === 'opponent') status = 'eliminated';
      else if (stage === 'final') status = 'champion';
      else stage = stage === 'qf' ? 'sf' : 'final';
      const mvpCardId = championMvp(history, state.roster as Record<Slot, string>, status, state.seed);
      return { ...state, mapPool: stage === state.stage ? state.mapPool : createMapPool(state.seed, stage), history, groupWins, groupLosses, stage, status, currentSeries: null, revealed: 0, screen: status === 'active' ? 'tournament' : 'results', mvpCardId };
    }
  }
}
