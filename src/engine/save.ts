import { canCompleteRoster, getEligibleTeams, isCompleteRoster } from './draft.ts';
import { groupWinner, sampleGroup } from './group.ts';
import { BANDS, opponentSignature } from './opponent.ts';
import { POWER_UNITS, teamPower } from './power.ts';
import { createRng, seriesStreams } from './random.ts';
import { reduceRun, totalRounds } from './state.ts';
import { validateSeries } from './simulation.ts';
import { validateBroadcast } from './commentary.ts';
import { legacySeriesWinner, selectSeriesWinner } from './balance.ts';
import { consumeMaps, createMapPool } from './maps.ts';
import { ENGINE_VERSION, SLOTS, type CompleteRoster, type GameData, type Opponent, type PlayedSeries, type RunState } from './types.ts';

export const SAVE_KEY = `champs-mayhem:${ENGINE_VERSION}`;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function isObject(value: unknown): boolean {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function uint32(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
}

function validateOpponent(
  opponent: Opponent, progression: RunState,
  userIds: ReadonlySet<string>, data: GameData,
): void {
  const ordinal = progression.ordinal + 1;
  assert(isObject(opponent) && opponent.id === `${progression.seed}:${ordinal}` && opponent.label === `Challenger ${ordinal}`, 'Invalid saved opponent identity.');
  assert(isObject(opponent.roster) && Object.keys(opponent.roster).length === SLOTS.length &&
    isCompleteRoster(opponent.roster, data), 'Invalid saved opponent roster.');
  const cards = SLOTS.map((slot) => data.cardById.get(opponent.roster[slot])!);
  const ids = cards.map((card) => card.player_id);
  assert(ids.every((id) => !userIds.has(id)), 'Saved opponent uses a drafted player.');
  assert(opponent.signature === opponentSignature(ids) && !progression.facedSignatures.includes(opponent.signature), 'Invalid or repeated opponent signature.');

  const band = BANDS[progression.stage];
  assert(Array.isArray(opponent.band) && opponent.band.length === 2 &&
    opponent.band[0] === band[0] && opponent.band[1] === band[1], 'Invalid saved opponent stage band.');
  const { power, units } = teamPower(cards.map((card) => card.overall_rating!));
  assert(opponent.power === power && units >= band[0] * POWER_UNITS &&
    units <= band[1] * POWER_UNITS && units <= 90 * POWER_UNITS, 'Invalid saved opponent power.');
}

function validateFrozenSeries(
  series: PlayedSeries, progression: RunState, roster: CompleteRoster,
  userIds: ReadonlySet<string>, data: GameData, legacy = false,
): void {
  assert(isObject(series), 'Missing frozen series.');
  assert(series.stage === progression.stage && progression.status === 'active', 'Invalid tournament chronology.');
  assert(uint32(series.rngStart) && uint32(series.rngSimulation) && uint32(series.rngEnd), 'Invalid saved series generator.');
  assert(series.rngStart === progression.rngState && series.rngStart !== series.rngSimulation, 'Invalid saved series generator chain.');
  validateOpponent(series.opponent, progression, userIds, data);

  validateSeries(series, roster, series.opponent.roster, data, legacy);
  assert(series.broadcast !== undefined, 'Missing saved tactical broadcast.');
  validateBroadcast(series, roster, data);
  assert(series.broadcast.seed === series.rngSimulation, 'Invalid broadcast generator.');
  const rng = createRng(series.rngSimulation);
  const { outcome } = seriesStreams(rng);
  const userPower = teamPower(SLOTS.map(slot => data.cardById.get(roster[slot])!.overall_rating!)).power;
  const opener = progression.history[0] ?? series;
  if (series.groupPowers !== undefined) {
    assert(progression.ordinal === 0 && Array.isArray(series.groupPowers) && series.groupPowers.length === 3 &&
      series.groupPowers.every(power => Number.isFinite(power) && power >= BANDS.group[0] && power <= BANDS.group[1] &&
        Math.round(power * 100) / 100 === power), 'Invalid saved group powers.');
  }
  if (!legacy && series.stage === 'group' && opener.groupPowers) {
    assert(opener.groupPowers[progression.ordinal] === series.opponent.power, 'Invalid saved group opponent power.');
    const path = sampleGroup(userPower, opener.groupPowers, opener.rngSimulation);
    assert(series.winner === groupWinner(path, progression.ordinal), 'Invalid saved group winner.');
  } else {
    const select = legacy ? legacySeriesWinner : selectSeriesWinner;
    assert(series.winner === select(userPower, series.opponent.power, series.stage, outcome.next()), 'Invalid saved predetermined winner.');
  }
  assert(rng.state() === series.rngEnd, 'Invalid saved series generator end.');
}

export function validateSave(input: unknown, data: GameData): RunState {
  assert(isObject(input), 'This save is not a game run.');
  const old = input as RunState;
  const migrating = (old.engineVersion as string) === 'v1.6';
  // Only frozen series retain their original odds. All future series use v1.7.
  const state: RunState = migrating ? { ...old, engineVersion: ENGINE_VERSION,
    legacySeriesCount: Array.isArray(old.history) ? old.history.length + Number(!!old.currentSeries) : 0 } : old;
  assert(state.engineVersion === ENGINE_VERSION, `This save uses an incompatible engine version. Expected ${ENGINE_VERSION}.`);
  assert(state.dataVersion === data.data_version && state.fingerprint === data.fingerprint, 'This save belongs to a different dataset release.');
  assert(uint32(state.seed) && uint32(state.rngState), 'Invalid saved random generator.');
  assert(['draft', 'review', 'tournament', 'results'].includes(state.screen), 'Invalid saved screen.');
  assert(['active', 'champion', 'eliminated'].includes(state.status), 'Invalid run status.');
  assert(['group', 'qf', 'sf', 'final'].includes(state.stage), 'Invalid stage.');
  assert(Number.isInteger(state.rerolls) && state.rerolls >= 0 && state.rerolls <= 3, 'Invalid rerolls.');
  assert(Number.isInteger(state.ordinal) && state.ordinal >= 0 && state.ordinal <= 6, 'Invalid match ordinal.');
  assert(Number.isInteger(state.revealed) && state.revealed >= 0, 'Invalid reveal position.');
  assert(state.error === null || (typeof state.error === 'string' && state.error.length > 0), 'Invalid saved error.');
  assert(state.mvpCardId === null || typeof state.mvpCardId === 'string', 'Invalid award.');
  assert(isObject(state.roster) && Object.keys(state.roster).length === SLOTS.length &&
    SLOTS.every((slot) => state.roster[slot] === null || typeof state.roster[slot] === 'string'), 'Invalid roster.');
  assert(canCompleteRoster(state.roster, data), 'The saved draft contains an invalid pick or cannot be completed.');
  assert(Array.isArray(state.offers) && state.offers.length <= 3 && state.offers.every(id => typeof id === 'string') && new Set(state.offers).size === state.offers.length, 'Invalid draft offers.');
  assert(state.selectedTeamId === undefined || state.selectedTeamId === null ||
    (typeof state.selectedTeamId === 'string' && state.screen === 'draft' && state.offers.includes(state.selectedTeamId)), 'Invalid selected draft team.');
  assert(Array.isArray(state.history) && state.history.length <= 6 && Array.isArray(state.facedSignatures) && state.facedSignatures.every(s => typeof s === 'string'), 'Invalid match history.');
  assert(state.currentSeries === null || isObject(state.currentSeries), 'Invalid pending series.');
  const legacyCount = state.legacySeriesCount ?? 0;
  assert(Number.isInteger(legacyCount) && legacyCount >= 0 && legacyCount <= state.history.length + Number(!!state.currentSeries), 'Invalid legacy series prefix.');
  assert(state.recap === undefined || typeof state.recap === 'boolean', 'Invalid recap state.');
  assert(state.autoPlay === undefined || typeof state.autoPlay === 'boolean', 'Invalid auto play preference.');
  assert(state.screen !== 'draft' || !state.autoPlay, 'Auto play is unavailable during the draft.');
  assert(state.pendingOpponent === undefined || state.pendingOpponent === null || isObject(state.pendingOpponent), 'Invalid opponent preview.');
  if (state.recap) assert(state.screen === 'tournament' && state.history.length > 0 && !state.currentSeries && !state.pendingOpponent && state.revealed === 0 && state.error === null, 'Invalid series recap.');
  if (state.pendingOpponent) assert(state.screen === 'tournament' && state.status === 'active' && !state.currentSeries && !state.recap && state.revealed === 0 && state.error === null, 'Invalid opponent preview state.');

  if (state.screen === 'draft' || state.screen === 'review') {
    assert(state.mapPool === undefined && legacyCount === 0, 'Draft contains a tournament map pool.');
    assert(state.status === 'active' && !state.history.length && state.currentSeries === null && state.ordinal === 0 && state.revealed === 0 && !state.facedSignatures.length && state.groupWins === 0 && state.groupLosses === 0 && state.stage === 'group' && state.mvpCardId === null, 'Draft contains tournament outcomes.');
    if (state.screen === 'draft') {
      assert(!isCompleteRoster(state.roster, data), 'Completed draft has not entered review.');
      const eligible = getEligibleTeams(state.roster, data).map(t => t.id);
      assert(state.offers.length === Math.min(3, eligible.length) && state.offers.every(id => eligible.includes(id)), 'Saved offers contain no legal pick.');
      assert((state.error !== null) === (state.offers.length === 0), 'Invalid draft error.');
    } else {
      assert(isCompleteRoster(state.roster, data) && !state.offers.length && state.error === null, 'Review requires a complete locked roster.');
    }
    return state;
  }

  assert(isCompleteRoster(state.roster, data) && !state.offers.length, 'Tournament roster is incomplete.');
  const roster = state.roster;
  const userIds = new Set(SLOTS.map((slot) => data.cardById.get(roster[slot])!.player_id));
  const frozen = [...state.history, ...(state.currentSeries ? [state.currentSeries] : [])];
  const poolFor = (stage: RunState['stage']) => createMapPool(state.seed, stage,
    frozen.slice(0, legacyCount).filter(series => series?.stage === stage)
      .flatMap(series => Array.isArray(series.maps) ? series.maps.flatMap(map => typeof map?.mapId === 'string' ? [map.mapId] : []) : []));
  if (migrating) state.mapPool = poolFor(state.stage);
  assert(frozen.length === state.ordinal && state.facedSignatures.length === frozen.length, 'Invalid match and signature count.');

  let progression: RunState = {
    ...state, screen: 'tournament', stage: 'group', status: 'active', rngState: frozen[0]?.rngStart ?? state.rngState,
    groupWins: 0, groupLosses: 0, ordinal: 0, facedSignatures: [], history: [], currentSeries: null,
    revealed: 0, mvpCardId: null, error: null, recap: false, pendingOpponent: null, mapPool: poolFor('group'),
  };
  for (const [index, series] of frozen.entries()) {
    const legacy = index < legacyCount;
    validateFrozenSeries(series, progression, roster, userIds, data, legacy);
    if (!legacy) {
      const assigned = consumeMaps(progression.mapPool!, series.maps.length);
      assert(series.maps.every((map, i) => map.mapId === assigned.ids[i]), 'Invalid saved map assignment.');
      progression = { ...progression, mapPool: assigned.pool };
    }
    assert(state.facedSignatures[index] === series.opponent.signature, 'Invalid saved signature history.');
    progression = {
      ...progression, currentSeries: series, rngState: series.rngEnd, ordinal: index + 1, revealed: 0,
      facedSignatures: [...progression.facedSignatures, series.opponent.signature],
    };
    if (index < state.history.length) {
      const priorStage = progression.stage;
      progression = reduceRun(progression, { type: 'SKIP' }, data);
      progression = reduceRun(progression, { type: 'ADVANCE', ordinal: progression.ordinal }, data);
      if (progression.stage !== priorStage) progression = { ...progression, mapPool: poolFor(progression.stage) };
    }
  }
  const expected = progression.mapPool!;
  assert(isObject(state.mapPool) && state.mapPool?.stage === expected.stage &&
    state.mapPool.position === expected.position && Array.isArray(state.mapPool.ids) &&
    state.mapPool.ids.length === expected.ids.length && state.mapPool.ids.every((id, i) => id === expected.ids[i]), 'Invalid saved stage map pool.');
  if (state.pendingOpponent) {
    const pending = state.pendingOpponent;
    assert(progression.status === 'active' && uint32(pending.rngStart) && uint32(pending.rngSimulation) && pending.rngStart === progression.rngState && pending.rngStart !== pending.rngSimulation, 'Invalid preview generator.');
    validateOpponent(pending.opponent, progression, userIds, data);
  }
  if (state.recap) progression = { ...progression, screen: 'tournament' };
  for (const field of ['groupWins', 'groupLosses', 'stage', 'ordinal', 'rngState', 'status', 'screen', 'mvpCardId'] as const) {
    assert(state[field] === progression[field], `Invalid saved ${field}.`);
  }
  assert(state.currentSeries ? state.revealed <= totalRounds(state.currentSeries) : state.revealed === 0, 'Reveal is beyond recorded rounds.');
  assert(state.error === null || (state.status === 'active' && state.currentSeries === null), 'A recorded series or terminal run contains a generation error.');
  return state;
}
export function restoreSave(raw: string, data: GameData): { ok: true; state: RunState } | { ok: false; error: string } {
  try { return { ok: true, state: validateSave(JSON.parse(raw), data) }; }
  catch (error) { return { ok: false, error: error instanceof Error ? error.message : 'The saved run is invalid.' }; }
}
