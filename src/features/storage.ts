import type { GameData } from '../engine/types.ts';
import { PROGRESS_KEY, readLocalProgress, type ProgressStore } from './progression.ts';

// Native gzip keeps full frozen ledgers affordable within LocalStorage quotas.
// The portable history export remains plain, versioned JSON.
const PREFIX = 'cm2:gzip:';
export async function encodeProgress(raw: string): Promise<string> {
  if (typeof CompressionStream === 'undefined') return raw;
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return PREFIX + btoa(binary);
}
export async function decodeProgress(raw: string): Promise<string> {
  if (!raw.startsWith(PREFIX)) return raw;
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open compressed history. Use a browser supporting native compression.');
  const bytes = Uint8Array.from(atob(raw.slice(PREFIX.length)), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

// Always apply the operation to the latest archive, including edits by other tabs.
export async function updateProgress(storage: Pick<Storage, 'getItem' | 'setItem'>, data: GameData, change: (current: ProgressStore) => ProgressStore) {
  async function commit() {
    for (;;) {
      const original = storage.getItem(PROGRESS_KEY);
      const { store, skipped } = readLocalProgress(original === null ? null : await decodeProgress(original), data);
      const next = change(store);
      // Keep incompatible entries in the original schema for future recovery.
      const encoded = next === store ? original : await encodeProgress(JSON.stringify({
        version: 2, runs: [...next.runs, ...skipped],
      }));
      // Retry if storage changed during decoding/compression (including browsers without Web Locks).
      if (storage.getItem(PROGRESS_KEY) !== original) continue;
      if (encoded !== original && encoded !== null) storage.setItem(PROGRESS_KEY, encoded);
      return { store: next, skipped };
    }
  }
  return globalThis.navigator?.locks ? navigator.locks.request(PROGRESS_KEY, commit) : commit();
}
