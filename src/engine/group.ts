import { targetSeriesProbability } from './balance.ts';
import { draftOpponent } from './opponent.ts';
import { createRng, seriesStreams } from './random.ts';
import type { GameData, Side } from './types.ts';

export type GroupPath = 'WW' | 'WLW' | 'LWW' | 'LL' | 'WLL' | 'LWL';
export type GroupPowers = [number, number, number];

export function comebackProbability(power: number): number {
  const rates = [0.60, 0.45, 0.35, 0.25, 0.20, 0.15];
  const position = (Math.max(75, Math.min(100, power)) - 75) / 5;
  const index = Math.min(Math.floor(position), rates.length - 2);
  return rates[index] + (rates[index + 1] - rates[index]) * (position - index);
}

// Each series consumes one parent draw regardless of its scores. Forecast only
// powers on a private stream, leaving live opponent previews and RNG untouched.
export function groupPowers(data: GameData, ids: string[], first: { power: number; signature: string }, seed: number): GroupPowers {
  const rng = createRng(seed);
  const faced = [first.signature];
  const powers: GroupPowers = [first.power, 0, 0];
  for (const index of [1, 2]) {
    rng.next();
    const draft = draftOpponent('group', data, ids, [...faced], rng);
    if (!draft.ok) throw new Error(`Group opponent generation failed (${draft.reason}).`);
    faced.push(draft.signature);
    powers[index] = draft.power;
  }
  return powers;
}

export function groupOdds(power: number, opponents: GroupPowers) {
  const [a, b, c] = opponents.map(other => targetSeriesProbability(power, other, 'group'));
  const wl = a * (1 - b);
  const lw = (1 - a) * b;
  const qualify = a * b + (wl + lw) * c;
  const comeback = comebackProbability(power);
  return {
    qualify, decider: qualify * comeback, sweep: qualify * (1 - comeback),
    eliminated: 1 - qualify, ll: (1 - a) * (1 - b), wll: wl * (1 - c),
  };
}

export function sampleGroup(power: number, opponents: GroupPowers, seed: number): GroupPath {
  const { qualify, decider, ll, wll } = groupOdds(power, opponents);
  const { outcome } = seriesStreams(createRng(seed));
  const draw = outcome.next();
  if (draw < decider) return draw < decider / 2 ? 'WLW' : 'LWW';
  if (draw < qualify) return 'WW';
  // Retain the original relative frequencies of the three elimination paths.
  if (draw < qualify + ll) return 'LL';
  return draw < qualify + ll + wll ? 'WLL' : 'LWL';
}

export function groupWinner(path: GroupPath, index: number): Side {
  if (!path[index]) throw new Error('Group stage already complete.');
  return path[index] === 'W' ? 'user' : 'opponent';
}
