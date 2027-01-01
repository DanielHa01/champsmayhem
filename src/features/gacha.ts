import { eligibleSlots } from '../engine/draft.ts';
import type { GameData } from '../engine/types.ts';
import { PROGRESS_KEY, readLocalProgress, rebuildProgress, type Progress } from './progression.ts';
import { decodeProgress } from './storage.ts';

export const GACHA_KEY = 'cm:gacha';
export const EXCHANGE_COST = 10;
export const CARD_TIERS = ['discover', 'champions', 'mvp'] as const;
export type CardTier = typeof CARD_TIERS[number];
export const TIER_LABELS: Record<CardTier, string> = { discover: 'Discover', champions: 'Champions', mvp: 'MVP' };
export type CardCopies = Record<CardTier, number>;
export type Inventory = Record<string, CardCopies>;
export type CardSelection = Record<string, number>;
export interface Exchange { tier: CardTier; spent: CardSelection; received: string; at: string }
export interface GachaStore { version: 1; fingerprint: string; exchanges: Exchange[] }

export const emptyGacha = (data: GameData): GachaStore => ({ version: 1, fingerprint: data.fingerprint, exchanges: [] });
export const collectibleCards = (data: GameData) => data.cards.filter(card => eligibleSlots(card).length);

export function readGacha(raw: string | null, data: GameData): GachaStore {
  if (raw === null) return emptyGacha(data);
  const value = JSON.parse(raw) as GachaStore;
  if (!value || value.version !== 1 || value.fingerprint !== data.fingerprint || !Array.isArray(value.exchanges)) {
    throw new Error('Saved exchanges are incompatible with this dataset. Existing exchange data has been kept.');
  }
  const ids = new Set(collectibleCards(data).map(card => card.id));
  for (const exchange of value.exchanges) {
    if (!exchange || !CARD_TIERS.includes(exchange.tier) || !ids.has(exchange.received) ||
        typeof exchange.at !== 'string' || !Number.isFinite(Date.parse(exchange.at)) ||
        !exchange.spent || typeof exchange.spent !== 'object' || Array.isArray(exchange.spent) ||
        Object.entries(exchange.spent).some(([id, count]) => !ids.has(id) || !Number.isSafeInteger(count) || count <= 0) ||
        Object.values(exchange.spent).reduce((sum, count) => sum + count, 0) !== EXCHANGE_COST) {
      throw new Error('Saved exchanges could not be validated. Existing exchange data has been kept.');
    }
  }
  return value;
}

// Match the album: each finish earns only its highest edition. History stays immutable.
export function collectionInventory(progress: Progress, store: GachaStore, data: GameData): Inventory {
  const inventory: Inventory = Object.fromEntries(collectibleCards(data).map(card => {
    const earned = progress.collection[card.id];
    return [card.id, { discover: (earned?.drafts ?? 0) - (earned?.wins ?? 0),
      champions: (earned?.wins ?? 0) - (earned?.mvps ?? 0), mvp: earned?.mvps ?? 0 }];
  }));
  for (const exchange of store.exchanges) {
    for (const [id, count] of Object.entries(exchange.spent)) inventory[id][exchange.tier] -= count;
    inventory[exchange.received][exchange.tier]++;
  }
  // Deleting source history removes its credit, but never refunds previously spent copies.
  for (const copies of Object.values(inventory)) {
    for (const tier of CARD_TIERS) copies[tier] = Math.max(0, copies[tier]);
  }
  return inventory;
}

export function duplicateCount(inventory: Inventory, tier: CardTier): number {
  return Object.values(inventory).reduce((sum, copies) => sum + Math.max(0, copies[tier] - 1), 0);
}

export function autoPick(inventory: Inventory, tier: CardTier): CardSelection {
  const selection: CardSelection = {};
  let remaining = EXCHANGE_COST;
  for (const id of Object.keys(inventory).sort()) {
    const count = Math.min(remaining, Math.max(0, inventory[id][tier] - 1));
    if (count) { selection[id] = count; remaining -= count; }
    if (!remaining) break;
  }
  return selection;
}

// Rejection sampling avoids modulo bias. Called only by the committed exchange action.
export function randomCardIndex(size: number, draw = () => crypto.getRandomValues(new Uint32Array(1))[0]): number {
  if (!Number.isSafeInteger(size) || size <= 0 || size > 0x100000000) throw new Error('No collectible cards are available.');
  const limit = Math.floor(0x100000000 / size) * size;
  let value: number;
  do { value = draw(); } while (value >= limit);
  return value % size;
}

export function exchangeCards(store: GachaStore, inventory: Inventory, data: GameData, tier: CardTier,
  selection: CardSelection, at: string, draw?: () => number): { store: GachaStore; reward: Exchange } {
  if (!CARD_TIERS.includes(tier) || !selection || typeof selection !== 'object' || Array.isArray(selection) ||
      Object.values(selection).reduce((sum, count) => sum + count, 0) !== EXCHANGE_COST ||
      Object.entries(selection).some(([id, count]) => !Object.hasOwn(inventory, id) || !Number.isSafeInteger(count) || count <= 0 || count > inventory[id][tier])) {
    throw new Error('Select exactly 10 cards of one tier without exceeding the copies you own.');
  }
  const pool = collectibleCards(data);
  const received = pool[randomCardIndex(pool.length, draw)].id;
  const reward: Exchange = { tier, spent: { ...selection }, received, at };
  return { store: { ...store, exchanges: [...store.exchanges, reward] }, reward };
}

export async function exchangeStoredCards(storage: Pick<Storage, 'getItem' | 'setItem'>, data: GameData,
  tier: CardTier, selection: CardSelection, expected: GachaStore, draw?: () => number) {
  async function commit() {
    for (;;) {
      const historyRaw = storage.getItem(PROGRESS_KEY);
      const ledgerRaw = storage.getItem(GACHA_KEY);
      const store = readGacha(ledgerRaw, data);
      if (JSON.stringify(store) !== JSON.stringify(expected)) throw new Error('Your collection changed in another tab. Review your selection and try again.');
      const history = readLocalProgress(historyRaw === null ? null : await decodeProgress(historyRaw), data);
      const inventory = collectionInventory(rebuildProgress(history.store.runs, data), store, data);
      if (historyRaw !== storage.getItem(PROGRESS_KEY) || ledgerRaw !== storage.getItem(GACHA_KEY)) continue;
      const result = exchangeCards(store, inventory, data, tier, selection, new Date().toISOString(), draw);
      // One synchronous write spends all ten and saves the reward before it is revealed.
      storage.setItem(GACHA_KEY, JSON.stringify(result.store));
      return { ...result, history: history.store };
    }
  }
  // Share the archive lock with imports/deletions, as those change available copies.
  return globalThis.navigator?.locks ? navigator.locks.request(PROGRESS_KEY, commit) : commit();
}
