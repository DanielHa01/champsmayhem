export const POWER_UNITS = 2000;

export function roundPower(value: number): number {
  const magnitude = Math.abs(value);
  const rounded = Math.round((magnitude + Number.EPSILON * magnitude) * 100) / 100;
  return rounded === 0 ? 0 : Math.sign(value) * rounded;
}

export function powerUnits(sumCents: number, minCents: number): number {
  return 4 * sumCents - Math.max(0, sumCents - 5 * minCents - 4000);
}

export function teamPower(ratings: readonly number[]): {
  power: number;
  units: number;
  mean: number;
  penalty: number;
} {
  if (ratings.length !== 5) throw new RangeError('Team power requires five ratings.');
  const cents = ratings.map((rating) => Math.round(rating * 100));
  const sum = cents.reduce((total, rating) => total + rating, 0);
  const units = powerUnits(sum, Math.min(...cents));
  return {
    power: Math.floor((units + 10) / 20) / 100,
    units,
    mean: sum / 500,
    penalty: (4 * sum - units) / POWER_UNITS,
  };
}

export function inBand(ratings: readonly number[], band: readonly [number, number]): boolean {
  const { units } = teamPower(ratings);
  return units >= POWER_UNITS * band[0] && units <= POWER_UNITS * band[1];
}
