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
