import type { Side, Stage } from './types.ts';
import { BANDS } from './opponent.ts';

export const USER_ADVANTAGE = 1.2 * Math.log(19);
export const STAGE_SCALES: Record<Stage, number> = { group: 0.9, qf: 1, sf: 1.1, final: 1.2 };
export const TRANSITION_RANGE = 2;

function seriesLogOdds(userPower: number, opponentPower: number, stage: Stage): number {
  return (userPower - opponentPower + USER_ADVANTAGE) / STAGE_SCALES[stage];
}

export function legacySeriesProbability(userPower: number, opponentPower: number, stage: Stage): number {
  return 1 / (1 + Math.exp(-seriesLogOdds(userPower, opponentPower, stage)));
}

export function targetSeriesProbability(userPower: number, opponentPower: number, stage: Stage): number {
  const minimum = BANDS[stage][0];
  const underdog = (power: number) => Math.max(0, 0.10 - Math.max(0, opponentPower - power) * 0.02);
  if (userPower <= minimum) return underdog(userPower);
  const transition = Math.min(1, (userPower - minimum) / TRANSITION_RANGE);
  return underdog(minimum) * (1 - transition) + legacySeriesProbability(userPower, opponentPower, stage) * transition;
}

export function legacySeriesWinner(userPower: number, opponentPower: number, stage: Stage, draw: number): Side {
  const logOdds = seriesLogOdds(userPower, opponentPower, stage);
  // Sample the smaller tail directly. A 32-bit uniform draw includes zero but
  // excludes one, so even extreme legal gaps retain a reachable upset draw.
  // Finite PRNG resolution still quantizes probabilities below 1 / 2^32.
  const minorityWins = draw < 1 / (1 + Math.exp(Math.abs(logOdds)));
  return logOdds >= 0 ? (minorityWins ? 'opponent' : 'user') : (minorityWins ? 'user' : 'opponent');
}

export function selectSeriesWinner(userPower: number, opponentPower: number, stage: Stage, draw: number): Side {
  if (userPower >= BANDS[stage][0] + TRANSITION_RANGE) return legacySeriesWinner(userPower, opponentPower, stage, draw);
  const probability = targetSeriesProbability(userPower, opponentPower, stage);
  return draw < probability ? 'user' : 'opponent';
}
