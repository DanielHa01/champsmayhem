import assets from '../../public/maps/maps.json' with { type: 'json' };
import { createRng, sampleDistinct } from './random.ts';
import type { MapPool, Stage } from './types.ts';

export const ELIGIBLE_MAP_IDS = Object.entries(assets)
  .filter(([id, map]) => map.id === id && map.name &&
    map.banner === `/maps/${id}-banner.webp` && map.thumbnail === `/maps/${id}-thumbnail.webp`)
  .map(([id]) => id).sort();
const STAGE_DOMAINS: Record<Stage, number> = { group: 0x6772706d, qf: 0x71666d70, sf: 0x73666d70, final: 0x66696d70 };
const CAPACITY: Record<Stage, number> = { group: 9, qf: 3, sf: 3, final: 5 };

export function validateMapCapacity(ids: readonly string[] = ELIGIBLE_MAP_IDS): void {
  const valid = new Set(ids.filter(id => ELIGIBLE_MAP_IDS.includes(id)));
  for (const [stage, required] of Object.entries(CAPACITY)) {
    if (valid.size < required) throw new Error(`Map configuration error: ${stage} requires ${required} unique eligible maps; found ${valid.size}.`);
  }
}

export function createMapPool(seed: number, stage: Stage, legacyUsed: readonly string[] = []): MapPool {
  validateMapCapacity();
  const used = [...new Set(legacyUsed.filter(id => ELIGIBLE_MAP_IDS.includes(id)))];
  const rng = createRng(seed ^ STAGE_DOMAINS[stage]);
  const shuffled = sampleDistinct(ELIGIBLE_MAP_IDS, ELIGIBLE_MAP_IDS.length, rng);
  return { stage, ids: [...used, ...shuffled.filter(id => !used.includes(id))], position: used.length };
}

export function consumeMaps(pool: MapPool, count: number): { ids: string[]; pool: MapPool } {
  if (!Number.isInteger(count) || count < 0 || pool.position + count > pool.ids.length) {
    throw new Error(`Map configuration error: ${pool.stage} map pool exhausted.`);
  }
  return { ids: pool.ids.slice(pool.position, pool.position + count), pool: { ...pool, position: pool.position + count } };
}
