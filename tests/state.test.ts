import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadDataset } from '../src/engine/data.ts';
import { createRun, prepareOpponentAction, prepareSeriesAction, reduceRun, totalRounds } from '../src/engine/state.ts';
import { getLegalSlots } from '../src/engine/draft.ts';
import { restoreSave } from '../src/engine/save.ts';
import { shareText } from '../src/engine/share.ts';
import { createRng } from '../src/engine/random.ts';
import * as opponents from '../src/engine/opponent.ts';
import * as simulation from '../src/engine/simulation.ts';
import * as group from '../src/engine/group.ts';
import * as balance from '../src/engine/balance.ts';
import { createMapPool } from '../src/engine/maps.ts';
import * as scores from '../src/engine/scores.ts';
import { SLOTS, type CompleteRoster, type GameData, type PlayedSeries, type RunState } from '../src/engine/types.ts';
import { syntheticGameData, syntheticLineup } from './fixtures.ts';

const data = loadDataset(JSON.parse(readFileSync(new URL('../data/champions.json', import.meta.url), 'utf8')));
function reviewed(seed = 14, dataset: GameData = data): RunState {
  let state = createRun(seed, dataset);
  for (let pick = 0; pick < 5; pick++) {
    const card = state.offers.flatMap(id => dataset.teamById.get(id)!.player_card_ids).map(id => dataset.cardById.get(id)!).find(c => getLegalSlots(c, state.roster, dataset).length)!;
    state = reduceRun(state, { type: 'PICK', cardId: card.id, slot: getLegalSlots(card, state.roster, dataset)[0], pick }, dataset);
  }
  return state;
}

function pending(seed = 14): RunState {
  const active = reduceRun(reviewed(seed), { type: 'START_TOURNAMENT' }, data);
  return reduceRun(active, { type: 'SIMULATE', ordinal: 0 }, data);
}
describe('committed run state and strict saves', () => {
  it('persists auto play as a boolean preference without changing outcomes or RNG', () => {
    const state = reviewed(144);
    const enabled = reduceRun(state, { type: 'SET_AUTO_PLAY', enabled: true }, data);
    expect(enabled).toEqual({ ...state, autoPlay: true });
    expect(restoreSave(JSON.stringify(enabled), data)).toEqual({ ok: true, state: enabled });
    const withoutPreference = { ...state };
    delete withoutPreference.autoPlay;
    expect(restoreSave(JSON.stringify(withoutPreference), data).ok).toBe(true);
    for (const invalid of ['true', 1, null, {}]) {
      expect(restoreSave(JSON.stringify({ ...state, autoPlay: invalid }), data).ok).toBe(false);
    }
    const draft = createRun(144, data);
    expect(reduceRun(draft, { type: 'SET_AUTO_PLAY', enabled: true }, data)).toBe(draft);
    expect(restoreSave(JSON.stringify({ ...draft, autoPlay: true }), data).ok).toBe(false);
    let manual = reduceRun(state, { type: 'START_TOURNAMENT' }, data);
    let automatic = reduceRun(enabled, { type: 'START_TOURNAMENT' }, data);
    while (manual.status === 'active') {
      for (const action of [
        { type: 'SIMULATE', ordinal: manual.ordinal }, { type: 'SKIP' }, { type: 'ADVANCE', ordinal: manual.ordinal + 1 },
      ] as const) {
        manual = reduceRun(manual, action, data);
        automatic = reduceRun(automatic, action, data);
      }
      expect(automatic).toEqual({ ...manual, autoPlay: true });
    }
    expect(restoreSave(JSON.stringify(automatic), data).ok).toBe(true);
    expect(reduceRun(automatic, { type: 'SET_AUTO_PLAY', enabled: false }, data)).toBe(automatic);
    const failed = { ...enabled, screen: 'tournament' as const, error: 'Opponent unavailable.' };
    expect(reduceRun(failed, { type: 'SET_AUTO_PLAY', enabled: false }, data)).toBe(failed);
  });
  it('freezes map artwork assignments without changing simulation or RNG', () => {
    const state = pending();
    const series = state.currentSeries!;
    expect(series.maps.map(map => map.mapId)).toEqual(createMapPool(state.seed, 'group').ids.slice(0, series.maps.length));
    const rng = createRng(series.rngSimulation);
    const reference = simulation.simulateSeries(series.stage, state.roster as CompleteRoster, series.opponent.roster, data, rng, undefined, series.winner);
    const unassigned = structuredClone(series.maps);
    for (const map of unassigned) delete map.mapId;
    expect(unassigned).toEqual(reference.maps);
    expect(series.rngEnd).toBe(rng.state());
    expect(restoreSave(JSON.stringify(state), data)).toEqual({ ok: true, state });
    const legacy = structuredClone(state);
    legacy.currentSeries!.maps = unassigned;
    expect(restoreSave(JSON.stringify(legacy), data).ok).toBe(false);
  });
  it('rejects pool, cursor and frozen map tampering', () => {
    for (const corrupt of [
      (s: RunState) => { s.mapPool!.position--; },
      (s: RunState) => { s.mapPool!.ids.reverse(); },
      (s: RunState) => { s.mapPool!.stage = 'final'; },
      (s: RunState) => { s.currentSeries!.maps[0].mapId = 'unknown'; },
      (s: RunState) => { s.currentSeries!.maps[1].mapId = s.currentSeries!.maps[0].mapId; },
      (s: RunState) => { delete s.mapPool; },
    ]) {
      const state = pending(); corrupt(state);
      expect(restoreSave(JSON.stringify(state), data).ok).toBe(false);
    }
  });
  it('upgrades v1.6 frozen outcomes and known maps without inventing missing assignments', () => {
    const probability = vi.spyOn(balance, 'targetSeriesProbability').mockImplementation(balance.legacySeriesProbability);
    const winner = vi.spyOn(balance, 'selectSeriesWinner').mockImplementation(balance.legacySeriesWinner);
    let old: RunState;
    try { old = pending(); } finally { probability.mockRestore(); winner.mockRestore(); }
    Object.assign(old, { engineVersion: 'v1.6' });
    delete old.mapPool;
    old.currentSeries!.maps[0].mapId = 'ascent';
    delete old.currentSeries!.maps[1].mapId;
    const restored = restoreSave(JSON.stringify(old), data);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.state.engineVersion).toBe('v1.7');
    expect(restored.state.currentSeries).toEqual(old.currentSeries);
    expect(restored.state.legacySeriesCount).toBe(1);
    expect(restored.state.mapPool!.ids[0]).toBe('ascent');
    expect(restoreSave(JSON.stringify(restored.state), data)).toEqual(restored);
    let next = reduceRun(restored.state, { type: 'SKIP' }, data);
    next = reduceRun(next, { type: 'ADVANCE', ordinal: next.ordinal }, data);
    next = reduceRun(next, { type: 'SIMULATE', ordinal: next.ordinal }, data);
    expect(next.currentSeries!.maps.map(map => map.mapId)).not.toContain('ascent');
    expect(restoreSave(JSON.stringify(next), data).ok).toBe(true);
  });
  it('preserves a completed v1.6 championship, including repeated maps and its original MVP', () => {
    const probability = vi.spyOn(balance, 'targetSeriesProbability').mockImplementation(balance.legacySeriesProbability);
    const winner = vi.spyOn(balance, 'selectSeriesWinner').mockImplementation(balance.legacySeriesWinner);
    let old = reduceRun(reviewed(10), { type: 'START_TOURNAMENT' }, data);
    try {
      while (old.status === 'active') {
        old = reduceRun(old, { type: 'SIMULATE', ordinal: old.ordinal }, data);
        old = reduceRun(old, { type: 'SKIP' }, data);
        old = reduceRun(old, { type: 'ADVANCE', ordinal: old.ordinal }, data);
      }
    } finally { probability.mockRestore(); winner.mockRestore(); }
    expect(old.status).toBe('champion');
    Object.assign(old, { engineVersion: 'v1.6' }); delete old.mapPool;
    old.history.forEach(series => series.maps.forEach((map, i) => { map.mapId = ['ascent', 'bind', 'haven', 'split', 'icebox'][i]; }));
    const restored = restoreSave(JSON.stringify(old), data);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.state.history).toEqual(old.history);
    expect(restored.state.mvpCardId).toBe(old.mvpCardId);
    expect(restoreSave(JSON.stringify(restored.state), data)).toEqual(restored);
  });
  it('consumes nine distinct group maps across three BO3s and resets only on the next stage', () => {
    const plan = scores.planSeries;
    const scorePlan = vi.spyOn(scores, 'planSeries').mockImplementation((stage, user, opponent, outcome, rng, _table, planned) =>
      plan(stage, user, opponent, outcome, rng, { ...scores.SCORE_DISTRIBUTIONS, bo3: [[0, [0, 1]]] }, planned));
    const groups = vi.spyOn(group, 'sampleGroup').mockReturnValue('WLW');
    const path = ['user', 'user', 'user'] as const;
    const outcomes = new Map<string, 'user' | 'opponent'>();
    const winner = vi.spyOn(balance, 'selectSeriesWinner').mockImplementation((...inputs) => {
      const key = JSON.stringify(inputs);
      if (!outcomes.has(key)) outcomes.set(key, path[outcomes.size]);
      return outcomes.get(key)!;
    });
    try {
      let state = reduceRun(reviewed(461), { type: 'START_TOURNAMENT' }, data);
      while (state.status === 'active') {
        const before = state.mapPool!.position;
        state = reduceRun(state, { type: 'SIMULATE', ordinal: state.ordinal }, data);
        expect(state.mapPool!.position - before).toBe(state.currentSeries!.maps.length);
        expect(restoreSave(JSON.stringify(state), data).ok).toBe(true);
        const skipped = reduceRun(state, { type: 'SKIP' }, data);
        expect(skipped.mapPool).toEqual(state.mapPool);
        state = reduceRun(skipped, { type: 'ADVANCE', ordinal: state.ordinal }, data);
        if (state.history.length === 3) expect(state.mapPool).toEqual(createMapPool(state.seed, 'qf'));
      }
      const groups = state.history.filter(series => series.stage === 'group').flatMap(series => series.maps.map(map => map.mapId));
      expect(groups).toHaveLength(9);
      expect(new Set(groups).size).toBe(9);
      for (const stage of ['group', 'qf', 'sf', 'final'] as const) {
        const ids = state.history.filter(series => series.stage === stage).flatMap(series => series.maps.map(map => map.mapId));
        expect(new Set(ids).size).toBe(ids.length);
      }
      const allIds = state.history.flatMap(series => series.maps.map(map => map.mapId));
      expect(new Set(allIds).size).toBeLessThan(allIds.length); // repeats across stages are allowed.
    } finally { groups.mockRestore(); scorePlan.mockRestore(); winner.mockRestore(); }
  });
  it('changing only the map pool order leaves the full tournament, ledger and MVP unchanged', () => {
    let original = reduceRun(reviewed(144), { type: 'START_TOURNAMENT' }, data);
    let changed = original;
    const withoutArtwork = (series: PlayedSeries) => ({ ...series, maps: series.maps.map(map => {
      const { mapId, ...simulation } = map; void mapId; return simulation;
    }) });
    while (original.status === 'active') {
      // Simulate an alternative map-selection configuration with the same
      // gameplay state; map IDs must have no causal role in simulation.
      if (changed.mapPool!.position === 0) changed = { ...changed, mapPool: { ...changed.mapPool!, ids: [...changed.mapPool!.ids].reverse() } };
      original = reduceRun(original, { type: 'SIMULATE', ordinal: original.ordinal }, data);
      changed = reduceRun(changed, { type: 'SIMULATE', ordinal: changed.ordinal }, data);
      expect(withoutArtwork(changed.currentSeries!)).toEqual(withoutArtwork(original.currentSeries!));
      expect(changed.currentSeries!.maps.map(map => map.mapId)).not.toEqual(original.currentSeries!.maps.map(map => map.mapId));
      for (const action of [{ type: 'SKIP' }, { type: 'ADVANCE', ordinal: original.ordinal }] as const) {
        original = reduceRun(original, action, data); changed = reduceRun(changed, action, data);
      }
    }
    expect(original.status).toBe('champion');
    expect(changed.mvpCardId).toBe(original.mvpCardId);
    expect(simulation.ledger(changed.history, changed.roster as CompleteRoster)).toEqual(simulation.ledger(original.history, original.roster as CompleteRoster));
    expect(changed.rngState).toBe(original.rngState);
  });
  it('saves an opponent preview without simulating and reuses it exactly on Play', () => {
    const active = reduceRun(reviewed(), { type: 'START_TOURNAMENT' }, data);
    const simulate = vi.spyOn(simulation, 'simulateSeries');
    const draw = vi.spyOn(opponents, 'draftOpponent');
    try {
      const action = prepareOpponentAction(active, data);
      const preview = reduceRun(active, action, data);
      expect(preview.pendingOpponent?.opponent).toBeDefined();
      expect(preview.currentSeries).toBeNull();
      expect(preview.ordinal).toBe(0);
      expect(simulate).not.toHaveBeenCalled();
      expect(draw).toHaveBeenCalledTimes(1);
      expect(reduceRun(preview, action, data)).toBe(preview);
      const restored = restoreSave(JSON.stringify(preview), data);
      expect(restored).toEqual({ ok: true, state: preview });
      draw.mockClear();
      const play = prepareSeriesAction(preview, data);
      const started = reduceRun(preview, play, data);
      expect(started.currentSeries?.opponent).toEqual(preview.pendingOpponent!.opponent);
      expect(started.pendingOpponent).toBeNull();
      // Only the two private power forecasts run after preview.
      expect(draw).toHaveBeenCalledTimes(2);
      expect(draw.mock.calls[0][3]).toEqual([started.currentSeries!.opponent.signature]);
      expect(reduceRun(started, play, data)).toBe(started);
      expect(restoreSave(JSON.stringify(started), data)).toEqual({ ok: true, state: started });
      expect(started.currentSeries).toEqual(pending().currentSeries);
      for (const mutate of [
        (s: RunState) => { s.pendingOpponent!.opponent.power += 0.01; },
        (s: RunState) => { s.pendingOpponent!.opponent.roster.duelist = s.roster.duelist!; },
        (s: RunState) => { s.pendingOpponent!.rngStart++; },
        (s: RunState) => { s.pendingOpponent!.rngSimulation = -1; },
        (s: RunState) => { s.revealed = 1; },
      ]) {
        const corrupt = structuredClone(preview); mutate(corrupt);
        expect(restoreSave(JSON.stringify(corrupt), data).ok).toBe(false);
      }
    } finally { simulate.mockRestore(); draw.mockRestore(); }
  });
  it('records a completed series once before the recap and restores terminal recaps', () => {
    let active = reduceRun(reviewed(12), { type: 'START_TOURNAMENT' }, data);
    while (active.status === 'active') {
      const started = reduceRun(active, { type: 'SIMULATE', ordinal: active.ordinal }, data);
      const action = { type: 'COMPLETE_SERIES' as const, ordinal: started.ordinal };
      expect(reduceRun(started, action, data)).toBe(started);
      const skipped = reduceRun(started, { type: 'SKIP' }, data);
      const recap = reduceRun(skipped, action, data);
      expect(recap.history).toEqual([...active.history, started.currentSeries]);
      expect(recap).toMatchObject({ recap: true, currentSeries: null, screen: 'tournament', revealed: 0 });
      expect(reduceRun(recap, action, data)).toBe(recap);
      expect(reduceRun(recap, { type: 'SKIP' }, data)).toBe(recap);
      expect(restoreSave(JSON.stringify(recap), data)).toEqual({ ok: true, state: recap });
      active = reduceRun(recap, { type: 'ADVANCE', ordinal: recap.ordinal }, data);
      expect(active.recap).toBe(false);
      expect(active.history).toEqual(recap.history);
      expect(active.rngState).toBe(recap.rngState);
    }
    expect(active.screen).toBe('results');
    expect(active.mvpCardId).toBeNull();
  });
  it('preview and automatic recap preserve every seeded result and champion MVP', () => {
    let direct = reduceRun(reviewed(144), { type: 'START_TOURNAMENT' }, data);
    let previewed = direct;
    while (direct.status === 'active') {
      direct = reduceRun(direct, { type: 'SIMULATE', ordinal: direct.ordinal }, data);
      previewed = reduceRun(previewed, prepareOpponentAction(previewed, data), data);
      expect(restoreSave(JSON.stringify(previewed), data)).toEqual({ ok: true, state: previewed });
      previewed = reduceRun(previewed, prepareSeriesAction(previewed, data), data);
      expect(previewed.currentSeries).toEqual(direct.currentSeries);
      direct = reduceRun(direct, { type: 'SKIP' }, data);
      previewed = reduceRun(previewed, { type: 'SKIP' }, data);
      previewed = reduceRun(previewed, { type: 'COMPLETE_SERIES', ordinal: previewed.ordinal }, data);
      expect(restoreSave(JSON.stringify(previewed), data)).toEqual({ ok: true, state: previewed });
      direct = reduceRun(direct, { type: 'ADVANCE', ordinal: direct.ordinal }, data);
      previewed = reduceRun(previewed, { type: 'ADVANCE', ordinal: previewed.ordinal }, data);
      expect(previewed.history).toEqual(direct.history);
      expect(previewed.rngState).toBe(direct.rngState);
    }
    expect(previewed.status).toBe('champion');
    expect(previewed.mvpCardId).toBe(direct.mvpCardId);
  });
  it('freezes the separate tactical broadcast before reveal without changing outcome RNG', () => {
    const state = pending();
    expect(state.currentSeries).toHaveProperty('broadcast');
    expect(state.currentSeries).toMatchObject({ broadcast: { version: 3, config: {
      positiveIndividual: 0.8, negativeIndividual: 0.4, selectionWeights: { routine: 1, impact: 3, decisive: 6 },
    } } });
    expect(restoreSave(JSON.stringify(state), data)).toEqual({ ok: true, state });
  });
  it('rejects missing runtime broadcast at every stage and in completed history', () => {
    let state = pending(10);
    const stages: string[] = [];
    while (state.status === 'active') {
      if (!state.currentSeries) state = reduceRun(state, { type: 'SIMULATE', ordinal: state.ordinal }, data);
      stages.push(state.currentSeries!.stage);
      const damaged = structuredClone(state);
      delete damaged.currentSeries!.broadcast;
      expect(restoreSave(JSON.stringify(damaged), data).ok).toBe(false);
      state = reduceRun(reduceRun(state, { type: 'SKIP' }, data), { type: 'ADVANCE', ordinal: state.ordinal }, data);
    }
    expect(stages).toEqual(['group', 'group', 'qf', 'sf', 'final']);
    expect(restoreSave(JSON.stringify(state), data).ok).toBe(true);
    delete state.history[3].broadcast;
    expect(restoreSave(JSON.stringify(state), data).ok).toBe(false);
  });
  it('commentary actor proportions preserve the opponent, every outcome, RNG chain and MVP', () => {
    let quiet = reduceRun(reviewed(144), { type: 'START_TOURNAMENT' }, data);
    let verbose = quiet;
    while (quiet.status === 'active') {
      const quietAction = prepareSeriesAction(quiet, data, { positiveIndividual: 0, negativeIndividual: 0,
        selectionWeights: { routine: 1, impact: 1, decisive: 1 } });
      const verboseAction = prepareSeriesAction(verbose, data, { positiveIndividual: 1, negativeIndividual: 1,
        selectionWeights: { routine: 1, impact: 3, decisive: 6 } });
      const withoutBroadcast = (series: PlayedSeries | null) => {
        if (!series) throw new Error('Expected a generated series.');
        const { broadcast, ...outcome } = series;
        void broadcast;
        return outcome;
      };
      expect(withoutBroadcast(quietAction.series)).toEqual(withoutBroadcast(verboseAction.series));
      quiet = reduceRun(quiet, quietAction, data);
      verbose = reduceRun(verbose, verboseAction, data);
      for (const action of [{ type: 'SKIP' }, { type: 'ADVANCE', ordinal: quiet.ordinal }] as const) {
        quiet = reduceRun(quiet, action, data);
        verbose = reduceRun(verbose, action, data);
      }
      expect(quiet.rngState).toBe(verbose.rngState);
    }
    expect(quiet.status).toBe('champion');
    expect(quiet.mvpCardId).toBe(verbose.mvpCardId);
    expect(restoreSave(JSON.stringify(quiet), data).ok).toBe(true);
    expect(restoreSave(JSON.stringify(verbose), data).ok).toBe(true);
  });
  it('validates broadcasts and rejects missing annotations without inventing replacements', () => {
    const state = pending();
    const legacy = structuredClone(state);
    delete legacy.currentSeries!.broadcast;
    expect(restoreSave(JSON.stringify(legacy), data).ok).toBe(false);
    const malformed = structuredClone(state);
    malformed.currentSeries!.broadcast!.maps[0][0].actor = { slot: 'duelist', cardId: 'missing' };
    expect(restoreSave(JSON.stringify(malformed), data).ok).toBe(false);
    const wrongSeed = structuredClone(state);
    wrongSeed.currentSeries!.broadcast!.seed++;
    expect(restoreSave(JSON.stringify(wrongSeed), data).ok).toBe(false);
  });
  it('commits a team choice, preserves it on restore and prevents changing or rerolling it', () => {
    const initial = createRun(14, data);
    const [teamId, otherTeamId] = initial.offers;
    const chosen = reduceRun(initial, { type: 'CHOOSE_TEAM', teamId }, data);
    expect(chosen).toMatchObject({ selectedTeamId: teamId, roster: initial.roster, rerolls: 3, rngState: initial.rngState });
    expect(restoreSave(JSON.stringify(chosen), data)).toEqual({ ok: true, state: chosen });
    expect(reduceRun(chosen, { type: 'CHOOSE_TEAM', teamId: otherTeamId }, data)).toBe(chosen);
    expect(reduceRun(chosen, { type: 'REROLL', offersKey: chosen.offers.join('|') }, data)).toBe(chosen);
    const other = data.teamById.get(otherTeamId)!.player_card_ids.map(id => data.cardById.get(id)!).find(card => getLegalSlots(card, chosen.roster, data).length)!;
    expect(reduceRun(chosen, { type: 'PICK', cardId: other.id, slot: getLegalSlots(other, chosen.roster, data)[0], pick: 0 }, data)).toBe(chosen);
    const card = data.teamById.get(teamId)!.player_card_ids.map(id => data.cardById.get(id)!).find(card => getLegalSlots(card, chosen.roster, data).length)!;
    const picked = reduceRun(chosen, { type: 'PICK', cardId: card.id, slot: getLegalSlots(card, chosen.roster, data)[0], pick: 0 }, data);
    expect(picked.selectedTeamId).toBeNull();
    expect(Object.values(picked.roster).filter(Boolean)).toEqual([card.id]);
    expect(reduceRun(initial, { type: 'CHOOSE_TEAM', teamId: 'missing' }, data)).toBe(initial);
    expect(restoreSave(JSON.stringify({ ...chosen, selectedTeamId: 'missing' }), data).ok).toBe(false);
    expect(restoreSave(JSON.stringify({ ...chosen, selectedTeamId: 3 }), data).ok).toBe(false);
    expect(restoreSave(JSON.stringify({ ...reviewed(), selectedTeamId: teamId }), data).ok).toBe(false);
    const legacy = { ...initial };
    delete legacy.selectedTeamId;
    expect(restoreSave(JSON.stringify(legacy), data).ok).toBe(true);
  });
  it('prepares outside the React reducer and commits without consuming randomness again', () => {
    const state = reduceRun(reviewed(), { type: 'START_TOURNAMENT' }, data);
    const draw = vi.spyOn(opponents, 'draftOpponent');
    const simulate = vi.spyOn(simulation, 'simulateSeries');
    const action = prepareSeriesAction(state, data);
    expect(draw).toHaveBeenCalledTimes(3);
    expect(simulate).toHaveBeenCalledTimes(1);
    draw.mockClear(); simulate.mockClear();
    const next = reduceRun(state, action, data);
    expect(next.currentSeries).not.toBeNull();
    expect(reduceRun(state, action, data)).toEqual(next);
    expect(reduceRun(next, action, data)).toBe(next);
    expect(draw).not.toHaveBeenCalled();
    expect(simulate).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
  it('locks five picks, refuses duplicates and starts only a complete review', () => {
    const initial = createRun(14, data);
    expect(reduceRun(initial, { type: 'START_TOURNAMENT' }, data)).toBe(initial);
    const review = reviewed();
    expect(review.screen).toBe('review');
    expect(SLOTS.map(s => review.roster[s])).toHaveLength(5);
    expect(reduceRun(review, { type: 'PICK', cardId: review.roster.duelist!, slot: 'duelist', pick: 4 }, data)).toBe(review);
  });
  it('charges reroll only when current offer set changes and ignores double dispatch', () => {
    const initial = createRun(27, data);
    const action = { type: 'REROLL' as const, offersKey: initial.offers.join('|') };
    const next = reduceRun(initial, action, data);
    expect(next.rerolls).toBe(2);
    expect(next.roster).toEqual(initial.roster);
    expect(next.offers).not.toEqual(initial.offers);
    expect(reduceRun(next, action, data)).toBe(next);
  });
  it('freezes an entire series before reveal and reloads without redrafting', () => {
    const state = pending();
    expect(state.currentSeries?.maps.length).toBeGreaterThanOrEqual(2);
    expect(state.revealed).toBe(0);
    expect(reduceRun(state, { type: 'SIMULATE', ordinal: 0 }, data)).toBe(state);
    const draft = vi.spyOn(opponents, 'draftOpponent');
    const simulate = vi.spyOn(simulation, 'simulateSeries');
    try {
      const duringReveal = reduceRun(state, { type: 'REVEAL', ordinal: state.ordinal }, data);
      expect(duringReveal.revealed).toBe(1);
      const restored = restoreSave(JSON.stringify(duringReveal), data);
      expect(restored).toEqual({ ok: true, state: duringReveal });
      expect(draft).not.toHaveBeenCalled();
      expect(simulate).not.toHaveBeenCalled();
    } finally {
      draft.mockRestore();
      simulate.mockRestore();
    }
    const skipped = reduceRun(state, { type: 'SKIP' }, data);
    expect(skipped.revealed).toBe(totalRounds(state.currentSeries!));
    expect(skipped.currentSeries).toEqual(state.currentSeries);
    expect(skipped.rngState).toBe(state.rngState);
  });
  it('rejects malformed, old, foreign-dataset and tampered event saves', () => {
    const state = pending();
    const badValues = [null, {}, { ...state, engineVersion: 'v1.2' }, { ...state, engineVersion: 'v1.3' }, { ...state, engineVersion: 'v1.4' }, { ...state, fingerprint: 'fake' },
      { ...state, rerolls: -1 }, { ...state, seed: '14' }, { ...state, rngState: String(state.rngState) },
      { ...state, groupWins: '0' }, { ...state, mvpCardId: state.roster.duelist },
      { ...state, error: 'Fake error during reveal' }, { ...state, revealed: 99999 },
      { ...state, currentSeries: false }, { ...state, facedSignatures: [...state.facedSignatures, state.facedSignatures[0]] }];
    for (const value of badValues) {
      expect(restoreSave(JSON.stringify(value), data).ok).toBe(false);
    }
    const tampered = structuredClone(state);
    tampered.currentSeries!.maps[0].events[0].points = 99;
    expect(restoreSave(JSON.stringify(tampered), data).ok).toBe(false);
  });
  const corruptions: Array<[string, (series: PlayedSeries, state: RunState) => void]> = [
    ['power string', (series) => { Object.assign(series.opponent, { power: String(series.opponent.power) }); }],
    ['power mismatch', (series) => { series.opponent.power += 0.01; }],
    ['wrong band', (series) => { series.opponent.band = [76, 81]; }],
    ['wrong opponent ID', (series) => { series.opponent.id += 'x'; }],
    ['wrong opponent label', (series) => { series.opponent.label = 'Challenger 2'; }],
    ['unknown card', (series) => { series.opponent.roster.duelist = 'missing'; }],
    ['invalid slot', (series) => { series.opponent.roster.duelist = series.opponent.roster.sentinel; }],
    ['extra roster slot', (series) => { Object.assign(series.opponent.roster, { extra: 'missing' }); }],
    ['user identity', (series, state) => { series.opponent.roster.duelist = state.roster.duelist!; }],
    ['wrong signature', (series) => { series.opponent.signature = 'fake'; }],
    ['wrong RNG end', (series, state) => { series.rngEnd = (series.rngEnd + 1) >>> 0; state.rngState = series.rngEnd; }],
    ['wrong simulation RNG start', (series) => { series.rngSimulation = (series.rngSimulation + 1) >>> 0; }],
  ];
  it.each(corruptions)('rejects a frozen series with %s', (_, corrupt) => {
    const state = pending();
    corrupt(state.currentSeries!, state);
    expect(restoreSave(JSON.stringify(state), data).ok).toBe(false);
  });
  it('rejects a broken RNG chain across a completed and pending series', () => {
    const first = pending();
    const skipped = reduceRun(first, { type: 'SKIP' }, data);
    const advanced = reduceRun(skipped, { type: 'ADVANCE', ordinal: first.ordinal }, data);
    const second = reduceRun(advanced, { type: 'SIMULATE', ordinal: advanced.ordinal }, data);
    expect(restoreSave(JSON.stringify(second), data)).toEqual({ ok: true, state: second });
    Object.assign(second.currentSeries!, { rngStart: (second.history[0].rngEnd + 1) >>> 0 });
    expect(restoreSave(JSON.stringify(second), data).ok).toBe(false);
  });
  it('preserves an opponent generation error without recording a loss', () => {
    const fixture = syntheticGameData([
      ...syntheticLineup(95, 2021, 'synthetic-a'), ...syntheticLineup(99, 2022, 'synthetic-b'),
    ]);
    const active = reduceRun(reviewed(14, fixture), { type: 'START_TOURNAMENT' }, fixture);
    const failed = reduceRun(active, { type: 'SIMULATE', ordinal: 0 }, fixture);
    expect(failed.error).toContain('no_in_band_roster');
    expect(failed).toMatchObject({ status: 'active', ordinal: 0, history: [], currentSeries: null, groupLosses: 0, mvpCardId: null });
    expect(failed.rngState).toBe(active.rngState);
    expect(restoreSave(JSON.stringify(failed), fixture)).toEqual({ ok: true, state: failed });
  });
  it.each([
    ['WW', 'WWW', 'champion', 'final'], ['WLW', 'WWW', 'champion', 'final'],
    ['LWW', 'WWW', 'champion', 'final'], ['LL', '', 'eliminated', 'group'],
    ['WLL', '', 'eliminated', 'group'], ['LWL', '', 'eliminated', 'group'],
    ['WW', 'L', 'eliminated', 'qf'], ['WW', 'WL', 'eliminated', 'sf'],
    ['WW', 'WWL', 'eliminated', 'final'],
  ] as const)('scripted path %s / %s reaches %s at %s without loss awards', (groups, playoffs, status, stage) => {
    // Synthetic trial overrides cover rare progression paths. Bind each result
    // to its actual trial inputs so save validation checks the same selection.
    const route = vi.spyOn(group, 'sampleGroup').mockReturnValue(groups);
    const outcomes = [...playoffs];
    const winners = new Map<string, 'user' | 'opponent'>();
    const streams = vi.spyOn(balance, 'selectSeriesWinner').mockImplementation((...inputs) => {
      const key = JSON.stringify(inputs);
      if (!winners.has(key)) winners.set(key, outcomes.shift() === 'W' ? 'user' : 'opponent');
      return winners.get(key)!;
    });
    try {
      let state = reduceRun(reviewed(14), { type: 'START_TOURNAMENT' }, data);
      while (state.status === 'active') {
        state = reduceRun(state, { type: 'SIMULATE', ordinal: state.ordinal }, data);
        expect(state.error).toBeNull();
        state = reduceRun(state, { type: 'SKIP' }, data);
        state = reduceRun(state, { type: 'ADVANCE', ordinal: state.ordinal }, data);
      }
      expect(state.history.filter(s => s.stage === 'group').map(s => s.winner === 'user' ? 'W' : 'L').join('')).toBe(groups);
      expect(outcomes).toEqual([]);
      expect(state).toMatchObject({ status, stage });
      expect(state.screen).toBe('results');
      expect(reduceRun(state, { type: 'SIMULATE', ordinal: state.ordinal }, data)).toBe(state);
      expect(restoreSave(JSON.stringify(state), data).ok).toBe(true);
      expect(restoreSave(JSON.stringify({ ...state, error: 'Fake terminal error' }), data).ok).toBe(false);
      const text = shareText(state, data);
      expect(text).not.toMatch(/power|rating|OVR/i);
      if (state.status === 'champion') expect(text).toContain('MVP:');
      else { expect(state.mvpCardId).toBeNull(); expect(text).not.toContain('MVP'); }
    } finally { route.mockRestore(); streams.mockRestore(); }
  });
});
