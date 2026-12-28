import { selectSeriesWinner, targetSeriesProbability } from './balance.ts';
import { sampleDistinct, type Rng } from './random.ts';
import type { Side, Stage } from './types.ts';

type Distribution = readonly (readonly [number, readonly number[]])[];
export interface ScoreDistributions { bo3: Distribution; bo5: Distribution; map: Distribution }

// Conditional on the chosen winner. Advantages use base power only, never the
// hidden user advantage. Tables may be tuned independently of series win odds.
export const SCORE_DISTRIBUTIONS: ScoreDistributions = {
  bo3: [[0, [0.3, 0.7]], [3, [0.42, 0.58]], [6, [0.58, 0.42]], [10, [0.72, 0.28]], [15, [0.82, 0.18]]],
  bo5: [[0, [0.15, 0.4, 0.45]], [3, [0.25, 0.45, 0.3]], [6, [0.4, 0.4, 0.2]], [10, [0.55, 0.32, 0.13]], [15, [0.7, 0.23, 0.07]]],
  map: [[0, [0.1, 0.4, 0.4, 0.1]], [5, [0.2, 0.45, 0.3, 0.05]], [10, [0.35, 0.45, 0.17, 0.03]], [15, [0.5, 0.38, 0.1, 0.02]]],
};

export function interpolateDistribution(table: Distribution, advantage: number): number[] {
  if (advantage <= table[0][0]) return [...table[0][1]];
  for (let i = 1; i < table.length; i++) {
    const [upper, weights] = table[i];
    if (advantage > upper) continue;
    const [lower, previous] = table[i - 1];
    const fraction = (advantage - lower) / (upper - lower);
    return weights.map((weight, index) => previous[index] + fraction * (weight - previous[index]));
  }
  return [...table[table.length - 1][1]];
}

function category(table: Distribution, advantage: number, rng: Rng): number {
  const weights = interpolateDistribution(table, advantage);
  const draw = rng.next();
  let cumulative = 0;
  for (const [index, weight] of weights.entries()) {
    cumulative += weight;
    if (draw < cumulative) return index;
  }
  return weights.length - 1;
}

function other(side: Side): Side { return side === 'user' ? 'opponent' : 'user'; }
function shuffledRounds(user: number, opponent: number, rng: Rng): Side[] {
  const rounds: Side[] = [...Array<Side>(user).fill('user'), ...Array<Side>(opponent).fill('opponent')];
  return sampleDistinct(rounds, rounds.length, rng);
}

export interface PlannedMap { winner: Side; score: [number, number]; rounds: Side[] }
export interface SeriesPlan {
  winner: Side; probability: number; score: [number, number]; maps: PlannedMap[];
}

function planMap(winner: Side, advantage: number, rng: Rng, table: Distribution): PlannedMap {
  const bucket = category(table, advantage, rng);
  const [min, count] = [[0, 6], [6, 4], [10, 2], [12, 4]][bucket];
  const lost = min + Math.floor(rng.next() * count);
  const won = bucket === 3 ? lost + 2 : 13;
  const score: [number, number] = winner === 'user' ? [won, lost] : [lost, won];
  let rounds: Side[];
  if (bucket === 3) {
    rounds = shuffledRounds(12, 12, rng);
    for (let pair = 0; pair < lost - 12; pair++) {
      const first: Side = rng.next() < 0.5 ? 'user' : 'opponent';
      rounds.push(first, other(first));
    }
    rounds.push(winner, winner);
  } else {
    // The winner's 13th round is always last, even for a 13–0.
    rounds = winner === 'user' ? shuffledRounds(12, lost, rng) : shuffledRounds(lost, 12, rng);
    rounds.push(winner);
  }
  return { winner, score, rounds };
}

export function planSeries(
  stage: Stage, userPower: number, opponentPower: number, outcome: Rng, scores: Rng,
  distributions: ScoreDistributions = SCORE_DISTRIBUTIONS, groupWinner?: Side,
): SeriesPlan {
  const probability = targetSeriesProbability(userPower, opponentPower, stage);
  const winner = stage === 'group' && groupWinner ? groupWinner
    : selectSeriesWinner(userPower, opponentPower, stage, outcome.next());
  const advantage = winner === 'user' ? userPower - opponentPower : opponentPower - userPower;
  const target = stage === 'final' ? 3 : 2;
  const lost = category(stage === 'final' ? distributions.bo5 : distributions.bo3, advantage, scores);
  const score: [number, number] = winner === 'user' ? [target, lost] : [lost, target];
  const wins = [...Array<Side>(target - 1).fill(winner), ...Array<Side>(lost).fill(other(winner))];
  const sequence = [...sampleDistinct(wins, wins.length, scores), winner];
  const maps = sequence.map(side => planMap(side, side === 'user' ? userPower - opponentPower : opponentPower - userPower, scores, distributions.map));
  return { winner, probability, score, maps };
}
