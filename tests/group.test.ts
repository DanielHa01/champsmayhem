import { describe, expect, it } from 'vitest';
import { targetSeriesProbability } from '../src/engine/balance.ts';
import { comebackProbability, groupOdds, sampleGroup, type GroupPowers } from '../src/engine/group.ts';

describe('group qualification', () => {
  it.each([[65, 60], [75, 60], [77.5, 52.5], [80, 45], [85, 35], [90, 25],
    [92, 23], [95, 20], [100, 15], [105, 15]])('interpolates and clamps power %d to %d%%', (power, percent) => {
    expect(comebackProbability(power)).toBeCloseTo(percent / 100, 12);
  });

  it('redistributes only qualified runs for unequal matchup odds', () => {
    const schedule: GroupPowers = [76, 79, 80];
    const [a, b, c] = schedule.map(other => targetSeriesProbability(77, other, 'group'));
    const expected = a * b + a * (1 - b) * c + (1 - a) * b * c;
    const odds = groupOdds(77, schedule);
    expect(odds.qualify).toBeCloseTo(expected, 14);
    expect(odds.decider).toBeCloseTo(expected * 0.54, 14);
    expect(odds.sweep).toBeCloseTo(expected * 0.46, 14);
    expect(odds.eliminated).toBeCloseTo(1 - expected, 14);
  });

  it('replays all six legal routes from the opener seed', () => {
    const opponents: GroupPowers = [78, 79, 77];
    const paths = new Set<string>();
    for (let seed = 0; seed < 1000; seed++) {
      const path = sampleGroup(77, opponents, seed);
      expect(sampleGroup(77, opponents, seed)).toBe(path);
      paths.add(path);
    }
    expect(paths).toEqual(new Set(['WW', 'WLW', 'LWW', 'LL', 'WLL', 'LWL']));
  });
});
