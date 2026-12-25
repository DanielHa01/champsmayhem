import { expect, it } from 'vitest';
import { decodeProgress, encodeProgress } from '../src/features/storage.ts';
it('stores a lossless compressed archive and reads previous plain JSON without data loss', async () => {
  const raw = JSON.stringify({ version: 2, runs: Array.from({ length: 50 }, (_, i) => ({ id: String(i), events: Array(1000).fill({ side: 'user', points: 2, cardId: 'champions-2023:474:1427', slot: 'controller' }) })) });
  const encoded = await encodeProgress(raw);
  expect(encoded.length).toBeLessThan(raw.length / 4);
  expect(await decodeProgress(encoded)).toBe(raw);
  expect(await decodeProgress('{"version":1,"runs":[]}')).toBe('{"version":1,"runs":[]}');
  await expect(decodeProgress('cm2:gzip:invalid')).rejects.toThrow();
});
