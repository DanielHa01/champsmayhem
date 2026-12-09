import { createRng, type Rng } from './random.ts';
import { negativePlayer, negativeTeam, positivePlayer, positiveTeam } from './commentary-templates.ts';
import { SLOTS, type Broadcast, type BroadcastConfig, type BroadcastRound, type CompleteRoster,
  type GameData, type SeriesResult, type SimMap, type Stage } from './types.ts';

export const DEFAULT_COMMENTARY = { positiveIndividual: 0.8, negativeIndividual: 0.4,
  selectionWeights: { routine: 1, impact: 3, decisive: 6 } } as const;
export const ROUND_ANIMATION_MS: Readonly<Record<Stage, number>> = { group: 150, qf: 150, sf: 600, final: 600 };

function proportions(config: BroadcastConfig): void {
  if (![config.positiveIndividual, config.negativeIndividual].every(value =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1)) {
    throw new Error('Commentary proportions must be between 0 and 1.');
  }
}
function configuration(options: Partial<BroadcastConfig>): Required<BroadcastConfig> {
  const config = { ...DEFAULT_COMMENTARY, ...options,
    selectionWeights: { ...(options.selectionWeights ?? DEFAULT_COMMENTARY.selectionWeights) } };
  proportions(config);
  if (Object.keys(config).length !== 3 || Object.keys(config.selectionWeights).length !== 3 ||
      !(['routine', 'impact', 'decisive'] as const).every(tier => {
        const weight = config.selectionWeights[tier];
        return typeof weight === 'number' && Number.isFinite(weight) && weight > 0;
      })) throw new Error('Commentary selection weights must be finite positive numbers for each tier.');
  return config;
}
function pick<T>(values: readonly T[], rng: Rng): T { return values[Math.floor(rng.next() * values.length)]; }

// A small dynamic program meets both side quotas exactly. First minimize adjacent
// calls, then distance from five evenly spaced targets, preferring impact tiers
// near those targets. It also works when a scarce side forces adjacent calls.
function legacySelectedRounds(map: SimMap, rng: Rng): Set<number> {
  const [user, opponent] = map.score;
  let positive = Math.round(5 * user / (user + opponent));
  if (user > 0 && opponent > 0) positive = Math.max(1, Math.min(4, positive));
  type Choice = { positive: number; rounds: number[]; cost: number; adjacent: boolean };
  let states = new Map<string, Choice>([['0:0:0', { positive: 0, rounds: [], cost: 0, adjacent: false }]]);
  for (const event of map.events) {
    const next = new Map<string, Choice>();
    const keep = (choice: Choice) => {
      const key = `${choice.rounds.length}:${choice.positive}:${Number(choice.adjacent)}`;
      if (!next.has(key) || next.get(key)!.cost > choice.cost) next.set(key, choice);
    };
    const jitter = rng.next() * 0.01;
    for (const choice of states.values()) {
      keep({ ...choice, adjacent: false });
      const count = choice.rounds.length;
      const positives = choice.positive + Number(event.side === 'user');
      if (count === 5 || positives > positive || count + 1 - positives > 5 - positive) continue;
      const target = (count + 0.5) * map.events.length / 5 + 0.5;
      const distance = (event.round - target) / map.events.length;
      keep({ positive: positives, rounds: [...choice.rounds, event.round], adjacent: true,
        cost: choice.cost + (choice.adjacent ? 1000 : 0) + distance ** 2 * 100 - event.points * 0.05 + jitter });
    }
    states = next;
  }
  const best = [...states.values()].filter(choice => choice.rounds.length === 5 && choice.positive === positive)
    .sort((a, b) => a.cost - b.cost)[0];
  if (!best) throw new Error('Map cannot supply five valid commentary rounds.');
  return new Set(best.rounds);
}

function legacyRecordedRounds(series: SeriesResult, user: CompleteRoster, seed: number, config: BroadcastConfig) {
  const selection = createRng(seed ^ 0x76697369), actors = createRng(seed ^ 0x74616374);
  return series.maps.map(map => {
    const selected = series.stage === 'sf' || series.stage === 'final' ? legacySelectedRounds(map, selection) : new Set<number>();
    return map.events.map(event => {
      const individual = actors.next() < (event.side === 'user' ? config.positiveIndividual : config.negativeIndividual);
      const slot = event.side === 'user' ? event.slot : pick(SLOTS, actors);
      return { round: event.round, side: event.side, actor: individual ? { cardId: user[slot], slot } : null,
        selected: selected.has(event.round) };
    });
  });
}

// Sample a weighted subset without replacement, conditioned on the score's side
// quotas and the minimum possible number of adjacent calls. A soft preference
// for five evenly spaced targets keeps the map readable. Suffix partition sums
// let each choice account for all remaining feasible rounds; log weights avoid
// overflow even for large configurable weights. No MVP or ratings enter here.
function selectedRounds(map: SimMap, rng: Rng, config: Required<BroadcastConfig>, individualRng: Rng): Map<number, boolean> {
  const [user, opponent] = map.score;
  const quota = user === 0 ? 0 : opponent === 0 ? 5 : Math.max(1, Math.min(4, Math.round(5 * user / (user + opponent))));
  // Choose the call types before weighted sampling, so selecting a stronger
  // contribution cannot inflate the long-run individual/team proportions.
  const individual = {
    user: Array.from({ length: quota }, () => individualRng.next() < config.positiveIndividual),
    opponent: Array.from({ length: 5 - quota }, () => individualRng.next() < config.negativeIndividual),
  };
  type Paths = { adjacent: number; logMass: number };
  const impossible: Paths = { adjacent: Infinity, logMass: -Infinity };
  const memo = new Map<number, Paths>();
  const taking = (index: number, count: number, positive: number, previous: boolean): Paths => {
    const event = map.events[index], isPositive = event.side === 'user';
    const next = suffix(index + 1, count + 1, positive + Number(isPositive), true);
    const isIndividual = individual[event.side][isPositive ? positive : count - positive];
    const weight = isPositive && isIndividual ? config.selectionWeights[event.tier] : 1;
    const target = (count + 0.5) * map.events.length / 5 + 0.5;
    const distance = (event.round - target) / map.events.length;
    return { adjacent: next.adjacent + Number(previous), logMass: next.logMass + Math.log(weight) - distance ** 2 * 100 };
  };
  const suffix = (index: number, count: number, positive: number, previous: boolean): Paths => {
    if (positive > quota || count - positive > 5 - quota) return impossible;
    if (count === 5) return { adjacent: 0, logMass: 0 };
    if (map.events.length - index < 5 - count) return impossible;
    const key = ((index * 6 + count) * 6 + positive) * 2 + Number(previous);
    const cached = memo.get(key);
    if (cached) return cached;
    const skip = suffix(index + 1, count, positive, false), take = taking(index, count, positive, previous);
    const adjacent = Math.min(skip.adjacent, take.adjacent);
    const best = Math.max(skip.adjacent === adjacent ? skip.logMass : -Infinity,
      take.adjacent === adjacent ? take.logMass : -Infinity);
    const logMass = best === -Infinity ? -Infinity : best + Math.log(
      (skip.adjacent === adjacent ? Math.exp(skip.logMass - best) : 0) +
      (take.adjacent === adjacent ? Math.exp(take.logMass - best) : 0));
    const paths = { adjacent, logMass };
    memo.set(key, paths);
    return paths;
  };
  if (suffix(0, 0, 0, false).logMass === -Infinity) throw new Error('Map cannot supply five valid commentary rounds.');
  const selected = new Map<number, boolean>();
  let count = 0, positive = 0, previous = false;
  for (let index = 0; count < 5; index++) {
    const paths = suffix(index, count, positive, previous), take = taking(index, count, positive, previous);
    if (take.adjacent === paths.adjacent && rng.next() < Math.exp(take.logMass - paths.logMass)) {
      const event = map.events[index], isPositive = event.side === 'user';
      selected.set(event.round, individual[event.side][isPositive ? positive : count - positive]);
      count++;
      positive += Number(isPositive);
      previous = true;
    } else previous = false;
  }
  return selected;
}

function recordedRounds(series: SeriesResult, user: CompleteRoster, seed: number, config: Required<BroadcastConfig>) {
  const selection = createRng(seed ^ 0x76697369), actors = createRng(seed ^ 0x74616374);
  return series.maps.map(map => {
    const selected = series.stage === 'sf' || series.stage === 'final'
      ? selectedRounds(map, selection, config, actors) : new Map<number, boolean>();
    return map.events.map(event => {
      const slot = event.side === 'user' ? event.slot : selected.get(event.round) ? pick(SLOTS, actors) : null;
      return { round: event.round, side: event.side,
        actor: selected.get(event.round) && slot ? { cardId: user[slot], slot } : null,
        selected: selected.has(event.round) };
    });
  });
}
function actorName(round: BroadcastRound, data: GameData): string {
  const card = round.actor && data.cardById.get(round.actor.cardId);
  if (round.actor && !card) throw new Error('Missing commentary player.');
  return card ? card.handle : '';
}
function textChecksum(maps: BroadcastRound[][]): number {
  const value = JSON.stringify(maps.map(rounds => rounds.map(round => round.line)));
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}
export function buildBroadcast(series: SeriesResult, user: CompleteRoster, data: GameData, seed: number,
  options: Partial<BroadcastConfig> = {}): Broadcast {
  const config = configuration(options), wording = createRng(seed ^ 0x776f7264);
  const maps = recordedRounds(series, user, seed, config).map(rounds => rounds.map(({ selected, ...round }) => {
    const pool = round.actor ? round.side === 'user' ? positivePlayer[round.actor.slot] : negativePlayer
      : round.side === 'user' ? positiveTeam : negativeTeam;
    return { ...round, line: selected ? pick(pool, wording).replace('{player}', actorName({ ...round, line: null }, data)) : null };
  }));
  return { version: 3, seed: seed >>> 0, config, maps, textChecksum: textChecksum(maps) };
}
export function commentaryForMap(series: SeriesResult, mapIndex: number) {
  if (series.stage !== 'sf' && series.stage !== 'final') return [];
  return (series.broadcast?.maps[mapIndex] ?? []).filter(round => round.line !== null)
    .map(round => ({ ...round, text: round.line! }));
}
export function playbackDelay(stage: Stage): number { return ROUND_ANIMATION_MS[stage]; }

// Validate immutable structure/selection and checksum without expanding templates:
// editing wording affects future series only, never a frozen saved broadcast.
export function validateBroadcast(series: SeriesResult, user: CompleteRoster, data: GameData): void {
  const broadcast = series.broadcast;
  if (broadcast === undefined) return;
  const invalid = () => { throw new Error('Invalid saved tactical broadcast.'); };
  if (!broadcast || (broadcast.version !== 2 && broadcast.version !== 3) || !Number.isInteger(broadcast.seed) || broadcast.seed < 0 || broadcast.seed > 0xffffffff ||
      !broadcast.config || !Array.isArray(broadcast.maps) || broadcast.maps.length !== series.maps.length) invalid();
  proportions(broadcast.config);
  if (broadcast.version === 2 && Object.keys(broadcast.config).length !== 2) invalid();
  if (broadcast.version === 3 && !broadcast.config.selectionWeights) invalid();
  const expected = broadcast.version === 2 ? legacyRecordedRounds(series, user, broadcast.seed, broadcast.config)
    : recordedRounds(series, user, broadcast.seed, configuration(broadcast.config));
  for (const [i, rounds] of expected.entries()) {
    if (!Array.isArray(broadcast.maps[i]) || broadcast.maps[i].length !== rounds.length) invalid();
    for (const [j, { selected, ...facts }] of rounds.entries()) {
      const actual = broadcast.maps[i][j];
      if (!actual) invalid();
      const { line, ...actualFacts } = actual;
      if (JSON.stringify(actualFacts) !== JSON.stringify(facts)) invalid();
      if (!selected) { if (line !== null) invalid(); continue; }
      if (typeof line !== 'string' || !line.trim() || line.length > 500) invalid();
      if (facts.actor && !line!.includes(actorName(actual, data))) invalid();
    }
  }
  if (broadcast.textChecksum !== textChecksum(broadcast.maps)) invalid();
}
