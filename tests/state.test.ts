import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadDataset } from '../src/engine/data.ts';
import { createRun, prepareSeriesAction, reduceRun, totalRounds } from '../src/engine/state.ts';
import { getLegalSlots } from '../src/engine/draft.ts';
import { restoreSave } from '../src/engine/save.ts';
import { shareText } from '../src/engine/share.ts';
import * as opponents from '../src/engine/opponent.ts';
import * as simulation from '../src/engine/simulation.ts';
import { SLOTS, type GameData, type PlayedSeries, type RunState } from '../src/engine/types.ts';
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
  it('prepares outside the React reducer and commits without consuming randomness again', () => {
    const state = reduceRun(reviewed(), { type: 'START_TOURNAMENT' }, data);
    const draw = vi.spyOn(opponents, 'draftOpponent');
    const simulate = vi.spyOn(simulation, 'simulateSeries');
    const action = prepareSeriesAction(state, data);
    expect(draw).toHaveBeenCalledTimes(1);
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
    const badValues = [null, {}, { ...state, engineVersion: 'v1.2' }, { ...state, fingerprint: 'fake' },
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
  it('runs every legal group path, ends in results, keeps loss share free of awards', () => {
    const paths = new Set<string>();
    for (let seed = 1; seed <= 45; seed++) {
      let state = reduceRun(reviewed(seed), { type: 'START_TOURNAMENT' }, data);
      while (state.status === 'active') {
        state = reduceRun(state, { type: 'SIMULATE', ordinal: state.ordinal }, data);
        expect(state.error).toBeNull();
        state = reduceRun(state, { type: 'SKIP' }, data);
        state = reduceRun(state, { type: 'ADVANCE', ordinal: state.ordinal }, data);
      }
      paths.add(state.history.filter(s => s.stage === 'group').map(s => s.winner === 'user' ? 'W' : 'L').join(''));
      expect(state.screen).toBe('results');
      expect(reduceRun(state, { type: 'SIMULATE', ordinal: state.ordinal }, data)).toBe(state);
      expect(restoreSave(JSON.stringify(state), data).ok).toBe(true);
      expect(restoreSave(JSON.stringify({ ...state, error: 'Fake terminal error' }), data).ok).toBe(false);
      const text = shareText(state, data);
      if (state.status === 'champion') expect(text).toContain('MVP:');
      else { expect(state.mvpCardId).toBeNull(); expect(text).not.toContain('MVP'); }
    }
    expect([...paths].sort()).toEqual(['LL', 'LWL', 'LWW', 'WLW', 'WLL', 'WW'].sort());
  });
});
