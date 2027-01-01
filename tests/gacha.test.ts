import { describe, expect, it, vi } from 'vitest';
import { syntheticGameData } from './fixtures.ts';
import { createRun, reduceRun } from '../src/engine/state.ts';
import { SLOTS } from '../src/engine/types.ts';
import { addCompletedRun, emptyProgress, PROGRESS_KEY, rebuildProgress, type Progress } from '../src/features/progression.ts';
import { encodeProgress } from '../src/features/storage.ts';
import { autoPick, CARD_TIERS, collectibleCards, collectionInventory, duplicateCount, emptyGacha, exchangeCards,
  exchangeStoredCards, GACHA_KEY, randomCardIndex, readGacha, type CardSelection, type CardTier, type Inventory } from '../src/features/gacha.ts';

const data = syntheticGameData();
const ids = data.cards.map(card => card.id);
const at = '2026-12-31T00:00:00.000Z';
const empty = (): Progress => ({ collection: {}, unlocked: {}, targets: {}, values: {} });
const inventory = (): Inventory => Object.fromEntries(ids.map(id => [id, { discover: 0, champions: 0, mvp: 0 }]));

describe('same-tier duplicate exchange (synthetic fixtures)', () => {
  it('uses exclusive finish editions without changing tournament statistics or achievements', () => {
    const progress = empty();
    progress.collection[ids[0]] = { drafts: 20, wins: 7, mvps: 2, firstDraft: at, runIds: ['synthetic-run'] };
    const before = structuredClone(progress);
    const owned = collectionInventory(progress, emptyGacha(data), data);
    expect(owned[ids[0]]).toEqual({ discover: 13, champions: 5, mvp: 2 });
    const exchanged = exchangeCards(emptyGacha(data), owned, data, 'discover', { [ids[0]]: 10 }, at, () => 1);
    const next = collectionInventory(progress, exchanged.store, data);
    expect(next[ids[0]]).toEqual({ discover: 3, champions: 5, mvp: 2 });
    expect(next[ids[1]].discover).toBe(1);
    expect(progress).toEqual(before);
    expect(owned[ids[0]].discover).toBe(13);
  });

  for (const tier of CARD_TIERS) it(`spends exactly ten ${tier} copies and grants only that tier`, () => {
    const owned = inventory();
    owned[ids[0]][tier] = 11;
    const { store, reward } = exchangeCards(emptyGacha(data), owned, data, tier, { [ids[0]]: 10 }, at, () => 2);
    expect(reward).toEqual({ tier, spent: { [ids[0]]: 10 }, received: ids[2], at });
    expect(store.exchanges).toHaveLength(1);
    const progress = empty();
    progress.collection[ids[0]] = { drafts: 11, wins: tier === 'discover' ? 0 : 11, mvps: tier === 'mvp' ? 11 : 0, firstDraft: at, runIds: [] };
    const next = collectionInventory(progress, store, data);
    expect(next[ids[0]][tier]).toBe(1);
    expect(next[ids[2]]).toEqual({ discover: tier === 'discover' ? 1 : 0, champions: tier === 'champions' ? 1 : 0, mvp: tier === 'mvp' ? 1 : 0 });
    expect(Object.values(next).reduce((sum, copies) => sum + copies[tier], 0)).toBe(2);
  });

  it('auto-picks across cards and keeps the last copy of every edition', () => {
    const owned = inventory();
    owned[ids[0]] = { discover: 7, champions: 50, mvp: 1 };
    owned[ids[1]].discover = 5;
    owned[ids[2]].discover = 1;
    expect(duplicateCount(owned, 'discover')).toBe(10);
    const selection = autoPick(owned, 'discover');
    expect(selection).toEqual({ [ids[0]]: 6, [ids[1]]: 4 });
    expect(selection[ids[2]]).toBeUndefined();
    for (const [id, count] of Object.entries(selection)) expect(owned[id].discover - count).toBeGreaterThanOrEqual(1);
    expect(owned[ids[0]].champions).toBe(50);
  });

  it('returns a partial selection with fewer than ten duplicates, and no singletons', () => {
    const owned = inventory();
    owned[ids[0]].mvp = 3;
    owned[ids[1]].mvp = 1;
    expect(autoPick(owned, 'mvp')).toEqual({ [ids[0]]: 2 });
    expect(autoPick(owned, 'champions')).toEqual({});
  });

  it.each([9, 11, 10.5, -10, NaN, Infinity])('rejects invalid quantities (%s) before drawing a reward', count => {
    const owned = inventory(); owned[ids[0]].discover = 30;
    const draw = vi.fn(() => 1);
    expect(() => exchangeCards(emptyGacha(data), owned, data, 'discover', { [ids[0]]: count }, at, draw)).toThrow();
    expect(draw).not.toHaveBeenCalled();
  });

  it('rejects spending a last copy, an unknown card, mixing tiers or an unsupported tier', () => {
    const owned = inventory();
    owned[ids[0]] = { discover: 10, champions: 11, mvp: 11 };
    const invalid: CardSelection[] = [{ [ids[0]]: 10 }, { missing: 10 }, { toString: 10 }, { [ids[0]]: 5, [ids[1]]: 5 }];
    for (const selection of invalid) {
      expect(() => exchangeCards(emptyGacha(data), owned, data, 'discover', selection, at)).toThrow();
    }
    expect(() => exchangeCards(emptyGacha(data), owned, data, 'other' as CardTier, { [ids[0]]: 10 }, at)).toThrow();
  });

  it('allows repeats and undiscovered rewards with no rating, ownership or pity weighting', () => {
    const owned = inventory(); owned[ids[0]].discover = 30;
    for (let index = 0; index < data.cards.length; index++) {
      const result = exchangeCards(emptyGacha(data), owned, data, 'discover', { [ids[0]]: 10 }, at, () => index);
      expect(result.reward.received).toBe(ids[index]);
    }
    const first = exchangeCards(emptyGacha(data), owned, data, 'discover', { [ids[0]]: 10 }, at, () => 0);
    const second = exchangeCards(first.store, owned, data, 'discover', { [ids[0]]: 10 }, at, () => 0);
    expect(second.store.exchanges.map(entry => entry.received)).toEqual([ids[0], ids[0]]);
  });

  it('includes only data-eligible cards in the reward pool', () => {
    const altered = syntheticGameData(data.cards.map((card, i) => i === 0 ? { ...card, draft_eligible: false } : card));
    expect(collectibleCards(altered)).toHaveLength(data.cards.length - 1);
    const owned = inventory(); owned[ids[1]].discover = 11;
    expect(exchangeCards(emptyGacha(altered), owned, altered, 'discover', { [ids[1]]: 10 }, at, () => 0).reward.received).toBe(ids[1]);
  });

  it('rejects the biased tail when drawing a uniform random card index', () => {
    const draw = vi.fn().mockReturnValueOnce(0xffffffff).mockReturnValueOnce(29);
    expect(randomCardIndex(30, draw)).toBe(29);
    expect(draw).toHaveBeenCalledTimes(2);
    expect(randomCardIndex(1, () => 0xffffffff)).toBe(0);
    for (const size of [0, -1, 1.5]) expect(() => randomCardIndex(size)).toThrow();
  });

  it('preserves spend across history deletion and reimport without negative displayed counts', () => {
    const owned = inventory(); owned[ids[0]].discover = 11;
    const { store } = exchangeCards(emptyGacha(data), owned, data, 'discover', { [ids[0]]: 10 }, at, () => 1);
    expect(collectionInventory(empty(), store, data)[ids[0]].discover).toBe(0);
    expect(collectionInventory(empty(), store, data)[ids[1]].discover).toBe(1);
    const restored = empty();
    restored.collection[ids[0]] = { drafts: 11, wins: 0, mvps: 0, firstDraft: at, runIds: [] };
    expect(collectionInventory(restored, store, data)[ids[0]].discover).toBe(1);
  });

  it('round-trips the saved reward without drawing again and rejects malformed ledgers', () => {
    const owned = inventory(); owned[ids[0]].mvp = 11;
    const { store } = exchangeCards(emptyGacha(data), owned, data, 'mvp', { [ids[0]]: 10 }, at, () => 1);
    expect(readGacha(JSON.stringify(store), data)).toEqual(store);
    expect(readGacha(null, data)).toEqual(emptyGacha(data));
    const invalid = [null, {}, { ...store, version: 2 }, { ...store, fingerprint: 'old' },
      ...[{ tier: 'other' }, { received: 'missing' }, { at: 'bad' }, { spent: { [ids[0]]: 9 } },
        { spent: { [ids[0]]: 10.5, [ids[1]]: -0.5 } }, { spent: [] }, { spent: null }]
        .map(patch => ({ ...store, exchanges: [{ ...store.exchanges[0], ...patch }] }))];
    for (const value of invalid) expect(() => readGacha(JSON.stringify(value), data)).toThrow();
    expect(() => readGacha('{bad', data)).toThrow();
  });
});

describe('atomic exchange persistence (synthetic completed history)', () => {
  function history() {
    let store = emptyProgress();
    for (let seed = 1; store.runs.length < 3; seed++) {
      let run = createRun(seed, data);
      const cards = data.cards.filter(card => card.year === 2021);
      run = { ...run, screen: 'review', offers: [], roster: Object.fromEntries(SLOTS.map((slot, i) => [slot, cards[i].id])) as typeof run.roster };
      run = reduceRun(run, { type: 'START_TOURNAMENT' }, data);
      while (run.status === 'active') {
        run = reduceRun(run, { type: 'SIMULATE', ordinal: run.ordinal }, data);
        if (run.error) throw new Error(run.error);
        run = reduceRun(reduceRun(run, { type: 'SKIP' }, data), { type: 'ADVANCE', ordinal: run.ordinal }, data);
      }
      if (run.status === 'eliminated') store = addCompletedRun(store, run, data, at);
    }
    return store;
  }
  const archived = history();
  const initialInventory = collectionInventory(rebuildProgress(archived.runs, data), emptyGacha(data), data);
  const selection: CardSelection = autoPick(initialInventory, 'discover');
  function storage(raw = JSON.stringify(archived)) {
    const values = new Map([[PROGRESS_KEY, raw]]);
    return { values, getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); } };
  }

  it('reads compressed history and saves debit/reward together, leaving the original history untouched', async () => {
    const memory = storage(await encodeProgress(JSON.stringify(archived)));
    const before = memory.getItem(PROGRESS_KEY);
    const result = await exchangeStoredCards(memory, data, 'discover', selection, emptyGacha(data), () => 0);
    expect(result.history).toEqual(archived);
    expect(readGacha(memory.getItem(GACHA_KEY), data)).toEqual(result.store);
    expect(memory.getItem(PROGRESS_KEY)).toBe(before);
  });

  it('does not spend copies or show a reward when saving fails', async () => {
    const memory = storage();
    memory.setItem = () => { throw new Error('Quota exceeded'); };
    await expect(exchangeStoredCards(memory, data, 'discover', selection, emptyGacha(data), () => 0)).rejects.toThrow('Quota exceeded');
    expect(memory.getItem(GACHA_KEY)).toBeNull();
  });

  it('allows only one of two concurrent exchanges based on the same displayed ledger', async () => {
    const memory = storage();
    const results = await Promise.allSettled([1, 2].map(() => exchangeStoredCards(memory, data, 'discover', selection, emptyGacha(data), () => 0)));
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(readGacha(memory.getItem(GACHA_KEY), data).exchanges).toHaveLength(1);
  });

  it('rechecks current ownership after history deletion and leaves storage unchanged on invalid data', async () => {
    const memory = storage(JSON.stringify(emptyProgress()));
    await expect(exchangeStoredCards(memory, data, 'discover', selection, emptyGacha(data), () => 0)).rejects.toThrow('10 duplicate');
    expect(memory.getItem(GACHA_KEY)).toBeNull();
    memory.values.set(GACHA_KEY, '{broken');
    await expect(exchangeStoredCards(memory, data, 'discover', selection, emptyGacha(data), () => 0)).rejects.toThrow();
    expect(memory.getItem(GACHA_KEY)).toBe('{broken');
  });
});
