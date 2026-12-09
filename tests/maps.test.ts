import { describe, expect, test } from 'vitest';
import { createMapPool, consumeMaps, ELIGIBLE_MAP_IDS, validateMapCapacity } from '../src/engine/maps.ts';
import { existsSync } from 'node:fs';

describe('independent seeded stage map pools', () => {
  test('deduplicates valid local map IDs and validates the full stage capacity', () => {
    expect(ELIGIBLE_MAP_IDS.length).toBeGreaterThanOrEqual(9);
    expect(() => validateMapCapacity(ELIGIBLE_MAP_IDS)).not.toThrow();
    expect(() => validateMapCapacity(ELIGIBLE_MAP_IDS.slice(0, 8))).toThrow(/group.*9/i);
    expect(() => validateMapCapacity(Array<string>(9).fill('ascent'))).toThrow();
    expect(() => validateMapCapacity([...ELIGIBLE_MAP_IDS.slice(0, 8), 'unknown'])).toThrow();
    for (const id of ELIGIBLE_MAP_IDS) for (const kind of ['banner', 'thumbnail']) {
      expect(existsSync(new URL(`../public/maps/${id}-${kind}.webp`, import.meta.url))).toBe(true);
    }
  });
  test('is reproducible, shuffled and stage-specific without consuming gameplay RNG', () => {
    const first = createMapPool(123, 'group');
    expect(createMapPool(123, 'group')).toEqual(first);
    expect(first.ids).not.toEqual(createMapPool(124, 'group').ids);
    expect(first.ids).not.toEqual(createMapPool(123, 'final').ids);
    expect([...first.ids].sort()).toEqual([...ELIGIBLE_MAP_IDS].sort());
    expect(first.position).toBe(0);
  });
  test('consumes only played maps and never resets an exhausted pool', () => {
    let pool = createMapPool(1, 'group');
    const played: string[] = [];
    for (const count of [3, 3, 3]) {
      const assigned = consumeMaps(pool, count);
      played.push(...assigned.ids);
      pool = assigned.pool;
    }
    expect(new Set(played).size).toBe(9);
    expect(pool.position).toBe(9);
    expect(() => consumeMaps(pool, pool.ids.length - 8)).toThrow(/exhaust/i);
  });
  test('legacy assignments remain used while unknown/unassigned maps are not invented', () => {
    const pool = createMapPool(1, 'group', ['ascent', 'bind', 'ascent', 'unknown']);
    expect(pool.position).toBe(2);
    expect(pool.ids.slice(0, 2)).toEqual(['ascent', 'bind']);
    expect(consumeMaps(pool, 3).ids).not.toContain('ascent');
    expect(consumeMaps(pool, 3).ids).not.toContain('bind');
  });
});
