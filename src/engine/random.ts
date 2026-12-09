export interface Rng {
  next: () => number;
  state: () => number;
}

// Mulberry32. The unsigned state is saved after each committed action.
export function createRng(state: number): Rng {
  let current = state >>> 0;
  return {
    next: () => {
      current = (current + 0x6d2b79f5) >>> 0;
      let mixed = Math.imul(current ^ (current >>> 15), current | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
    },
    state: () => current,
  };
}

// Consume exactly one parent draw per series. Variable map/round counts never
// shift future opponents or outcomes. Commentary uses its existing own domains.
export function seriesStreams(rng: Rng): { outcome: Rng; scores: Rng; contributions: Rng } {
  const seed = rng.state();
  rng.next();
  return {
    outcome: createRng(seed ^ 0x6f757463),
    scores: createRng(seed ^ 0x73636f72),
    contributions: createRng(seed ^ 0x70657266),
  };
}

// Partial Fisher–Yates preserves uniform choices without replacing any value.
export function sampleDistinct<T>(values: readonly T[], count: number, rng: Rng): T[] {
  const pool = [...values];
  const size = Math.min(pool.length, count);
  for (let index = 0; index < size && index < pool.length - 1; index++) {
    const selected = index + Math.floor(rng.next() * (pool.length - index));
    [pool[index], pool[selected]] = [pool[selected], pool[index]];
  }
  return pool.slice(0, size);
}
