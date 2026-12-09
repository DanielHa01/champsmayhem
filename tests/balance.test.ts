import { describe, expect, test } from 'vitest';
import { STAGE_SCALES, USER_ADVANTAGE, selectSeriesWinner, targetSeriesProbability } from '../src/engine/balance.ts';
import { BANDS } from '../src/engine/opponent.ts';
import type { Stage } from '../src/engine/types.ts';

describe('preserved draft-first series probabilities', () => {
  test.each([
    ['group', 0.9806575023001649], ['qf', 0.9716212867451176],
    ['sf', 0.9612876586622685], ['final', 0.95],
  ] as const)('%s retains the original equal-power probability', (stage, expected) => {
    expect(targetSeriesProbability(90, 90, stage)).toBeCloseTo(expected, 14);
  });
  test('90 vs 84 quarterfinal exceeds 99.9 percent', () => {
    expect(targetSeriesProbability(90, 84, 'qf')).toBeGreaterThanOrEqual(0.999);
  });
  test.each(Object.keys(STAGE_SCALES) as Stage[])('%s odds improve monotonically without score inputs', stage => {
    let previous = -1;
    for (const power of [65, 75, 80, 82, 85, 86, 88, 90, 92, 95, 99]) {
      const probability = targetSeriesProbability(power, 90, stage);
      expect(probability).toBeGreaterThanOrEqual(previous);
      expect(probability).toBeLessThan(1);
      previous = probability;
    }
  });
});

describe('minimum stage thresholds', () => {
  test.each([
    ['group', 76, 76, 0.10], ['group', 76, 80, 0.02],
    ['qf', 80, 80, 0.10], ['sf', 84, 87, 0.04],
    ['final', 88, 90, 0.06], ['final', 85, 90, 0], ['final', 90, 90, 0.95],
  ] as const)('%s: %s vs %s gives %s', (stage, user, opponent, expected) => {
    expect(targetSeriesProbability(user, opponent, stage)).toBeCloseTo(expected, 14);
  });
  test.each(Object.keys(STAGE_SCALES) as Stage[])('%s transition is continuous and monotonic', stage => {
    const [min, max] = BANDS[stage];
    for (const opponent of [min, max]) {
      let previous = -1;
      for (let cents = 6500; cents <= 9900; cents++) {
        const p = targetSeriesProbability(cents / 100, opponent, stage);
        expect(p).toBeGreaterThanOrEqual(previous);
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThanOrEqual(1);
        previous = p;
      }
      for (const edge of [min, min + 2]) {
        expect(Math.abs(targetSeriesProbability(edge - 1e-8, opponent, stage) - targetSeriesProbability(edge + 1e-8, opponent, stage))).toBeLessThan(1e-7);
      }
    }
  });
  test.each(Object.keys(STAGE_SCALES) as Stage[])('%s blends exactly halfway at one point and restores standard odds at two', stage => {
    const [minimum, opponent] = BANDS[stage];
    const standard = (power: number) => 1 / (1 + Math.exp(-(power - opponent + USER_ADVANTAGE) / STAGE_SCALES[stage]));
    const threshold = Math.max(0, 0.1 - (opponent - minimum) * 0.02);
    expect(targetSeriesProbability(minimum + 1, opponent, stage)).toBe((threshold + standard(minimum + 1)) / 2);
    expect(targetSeriesProbability(minimum + 2, opponent, stage)).toBe(standard(minimum + 2));
  });
  test('zero probability loses for every draw including zero', () => {
    for (const draw of [0, 0.01, 0.5, 1 - 2 ** -32]) expect(selectSeriesWinner(85, 90, 'final', draw)).toBe('opponent');
    expect(selectSeriesWinner(76, 76, 'group', 0.09999)).toBe('user');
    expect(selectSeriesWinner(76, 76, 'group', 0.1)).toBe('opponent');
  });
});
