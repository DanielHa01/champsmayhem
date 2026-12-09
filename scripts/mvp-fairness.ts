import assert from 'node:assert/strict';
import { createRng } from '../src/engine/random.ts';
import { championMvp, simulateSeries } from '../src/engine/simulation.ts';
import { ENGINE_VERSION, SLOTS, type CompleteRoster } from '../src/engine/types.ts';
import { syntheticGameData, syntheticLineup } from '../tests/fixtures.ts';

// Isolated MVP audit: synthetic 65-power opponents intentionally do not model
// production stage bands. Prepared-pool balance is measured by qa:balance.
const cards = [...syntheticLineup([65, 75, 85, 95, 99], 2021, 'fair-user'), ...syntheticLineup(65, 2021, 'fair-opponent')];
const data = syntheticGameData(cards);
const user = Object.fromEntries(SLOTS.map((slot, i) => [slot, cards[i].id])) as CompleteRoster;
const opponent = Object.fromEntries(SLOTS.map((slot, i) => [slot, cards[i + 5].id])) as CompleteRoster;
const mvps = new Map(cards.slice(0, 5).map(card => [card.id, 0]));
const rounds = new Map(mvps), tiers = [0, 0, 0];
let champions = 0, attempts = 0;
const started = performance.now();
for (let seed = 0; champions < 100_000; seed++) {
  attempts++;
  const rng = createRng(seed);
  const history = (['group', 'group', 'qf', 'sf', 'final'] as const).map(stage => simulateSeries(stage, user, opponent, data, rng));
  if (history.some(series => series.winner !== 'user')) continue;
  const mvp = championMvp(history, user, 'champion', seed);
  assert(mvp);
  mvps.set(mvp, mvps.get(mvp)! + 1);
  assert.equal(championMvp(history, user, 'eliminated', seed), null);
  for (const series of history) for (const map of series.maps) for (const event of map.events) {
    if (event.side !== 'user') continue;
    rounds.set(event.cardId, rounds.get(event.cardId)! + 1);
    tiers[event.points - 1]++;
  }
  champions++;
}
const total = [...rounds.values()].reduce((a, b) => a + b, 0);
for (const count of mvps.values()) assert(Math.abs(count / champions - 0.2) < 0.01);
for (const count of rounds.values()) assert(Math.abs(count / total - 0.2) < 0.001);
tiers.forEach((count, i) => assert(Math.abs(count / total - [0.7, 0.25, 0.05][i]) < 0.001));
console.log(JSON.stringify({ engineVersion: ENGINE_VERSION, node: process.version, synthetic: true,
  purpose: 'MVP fairness only; synthetic opponent power 65 is outside production stage bands',
  champions, attemptedSeeds: attempts, firstSeed: 0, lastSeed: attempts - 1, elapsedMs: performance.now() - started,
  players: cards.slice(0, 5).map(card => ({ cardId: card.id, power: card.overall_rating,
    mvpCount: mvps.get(card.id), mvpRate: mvps.get(card.id)! / champions,
    contributionCount: rounds.get(card.id), contributionRate: rounds.get(card.id)! / total })),
  totalContributions: total, tiers: tiers.map((count, i) => ({ points: i + 1, count, rate: count / total })),
}, null, 2));
