import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import manifest from '../src/image-assets.json' with { type: 'json' };
import { loadDataset } from '../src/engine/data.ts';
import { imageLimits, loadImage, portraitSource, prepare, whenReady, cached, speculate } from '../src/images.ts';

const data = loadDataset(JSON.parse(readFileSync(new URL('../data/champions.json', import.meta.url), 'utf8')));
const bytes = (url: string) => readFileSync(new URL('../public' + url, import.meta.url));

it('binds every edition to the correct master and immutable, proportional, non-upscaled variants', () => {
  expect(Object.keys(manifest.portraits).length).toEqual(data.cards.length);
  const urls = new Set([...Object.values(manifest.maps), ...Object.values(manifest.logos)]);
  for (const card of data.cards) {
    const entry = manifest.portraits[card.id as keyof typeof manifest.portraits];
    const master = bytes(`/portraits/${card.year}/${card.team_id}/${card.player_id}.webp`);
    expect(createHash('sha256').update(master).digest('hex')).toBe(entry.hash);
    for (const [variant, edge] of [[entry.thumbnail, 256], [entry.standard, 640], [entry.large, 1024]] as const) {
      expect(Math.max(variant.width, variant.height)).toBe(Math.min(edge, Math.max(entry.width, entry.height)));
      expect(Math.abs(variant.width * entry.height - variant.height * entry.width)).toBeLessThanOrEqual(Math.max(entry.width, entry.height));
      urls.add(variant.url);
    }
    expect(portraitSource(card, 'thumbnail').source).toBe(entry.thumbnail.url);
  }
  for (const url of urls) {
    const hash = createHash('sha256').update(bytes(url)).digest('hex');
    expect(url).toMatch(new RegExp('/v/' + hash + '[.]webp$'));
  }
});

describe('image readiness', () => {
  const pending: {src:string; resolve:()=>void; reject:()=>void}[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('Image', class {
      src = '';
      removeAttribute() { this.src = ''; }
      decode() {
        return new Promise<void>((resolve, reject) => pending.push({ src: this.src, resolve, reject }));
      }
    });
  });
  afterEach(async () => {
    await vi.runAllTimersAsync();
    pending.length = 0;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('shares pending decodes, promotes selected cards, cancels stale work and bounds retained images', async () => {
    const urls = Array.from({length: imageLimits.cache + 2}, (_, n) => 'card-' + n);
    const cancel = speculate(urls);
    expect(pending).toHaveLength(2);
    const chosen = loadImage(urls[4], 'critical');
    expect(loadImage(urls[4])).toBe(chosen);
    expect(pending.map(job => job.src)).toEqual([urls[0], urls[1], urls[4]]);
    cancel?.();
    for (const job of pending) job.resolve();
    expect(await chosen).toBe(cached(urls[4]));
    const batch = prepare(urls);
    for (let index = 3; index < pending.length; index++) {
      pending[index].resolve();
      await Promise.resolve();
    }
    await batch;
    expect(cached(urls[0])).toBeUndefined();
    expect(cached(urls.at(-1)!)).toBeDefined();
  });
  it('ignores superseded callbacks, releases the display once and keeps slow decodes alive', async () => {
    const show = vi.fn();
    const cancel = whenReady(['stale'], show);
    cancel();
    whenReady(['slow', 'bad'], show);
    pending[0].resolve();
    pending[2].reject();
    await vi.advanceTimersByTimeAsync(1499);
    expect(show).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(show).toHaveBeenCalledOnce();
    pending[1].resolve();
    await vi.advanceTimersByTimeAsync(1);
    expect(show).toHaveBeenCalledOnce();
    expect(cached('slow')).toBeDefined();
    expect(cached('bad')).toBeUndefined();
  });
  it('times out hung images and permits a retry', async () => {
    const request = loadImage('blocked');
    await vi.advanceTimersByTimeAsync(imageLimits.timeout);
    expect(await request).toBeNull();
    const retry = loadImage('blocked');
    pending.at(-1)!.resolve();
    expect(await retry).toBeTruthy();
  });
});
