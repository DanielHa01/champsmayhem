import { roundPower, teamPower } from './power.ts';
import { createRng, seriesStreams, type Rng } from './random.ts';
import { SLOTS } from './types.ts';
import { legacySeriesProbability, targetSeriesProbability } from './balance.ts';
import { planSeries, type ScoreDistributions } from './scores.ts';
import type { CompleteRoster, GameData, RoundEvent, SeriesResult, Side, SimMap, Slot, Stage, Tier } from './types.ts';

type Score = [number, number];

const tierPoints: Record<Tier, number> = { routine: 1, impact: 2, decisive: 3 };
const stageUnits: Record<Stage, number> = { group: 4, qf: 4, sf: 5, final: 6 };

export function sampleForm(rng: Rng): number {
  return roundPower((rng.next() - 0.5) * 16);
}

function ratingsFor(roster: CompleteRoster, data: GameData): number[] {
  return SLOTS.map((slot) => {
    const rating = data.cardById.get(roster[slot])?.overall_rating;
    if (typeof rating !== 'number' || !Number.isFinite(rating)) throw new Error(`Missing power for ${slot}.`);
    return rating;
  });
}

// Identity order gives every player one equal interval regardless of assigned role.
function contributorOrder(roster: CompleteRoster, data: GameData): Slot[] {
  return [...SLOTS].sort((a, b) => {
    const left = data.cardById.get(roster[a])!.player_id;
    const right = data.cardById.get(roster[b])!.player_id;
    return left < right ? -1 : Number(left > right);
  });
}

function tierFor(draw: number): Tier {
  if (draw < 0.7) return 'routine';
  if (draw < 0.95) return 'impact';
  return 'decisive';
}

function sideIndex(side: Side): 0 | 1 {
  return side === 'user' ? 0 : 1;
}

function mapWinner([user, opponent]: Score): Side | null {
  if (user >= 13 && user - opponent >= 2) return 'user';
  if (opponent >= 13 && opponent - user >= 2) return 'opponent';
  return null;
}

export function winsNeeded(stage: Stage): number {
  return stage === 'final' ? 3 : 2;
}

export function simulateSeries(
  stage: Stage, user: CompleteRoster, opponent: CompleteRoster, data: GameData, rng: Rng,
  distributions?: ScoreDistributions, groupWinner?: Side,
): SeriesResult {
  const rosters = { user, opponent };
  const ratings = { user: ratingsFor(user, data), opponent: ratingsFor(opponent, data) };
  const base = { user: teamPower(ratings.user).power, opponent: teamPower(ratings.opponent).power };
  const streams = seriesStreams(rng);
  const plan = planSeries(stage, base.user, base.opponent, streams.outcome, streams.scores, distributions, groupWinner);
  const maps: SimMap[] = [];
  const performance = streams.contributions;
  const order = { user: contributorOrder(user, data), opponent: contributorOrder(opponent, data) };
  for (const planned of plan.maps) {
    const forms = { user: SLOTS.map(() => sampleForm(performance)), opponent: SLOTS.map(() => sampleForm(performance)) };
    const mapScore: Score = [0, 0];
    const events: RoundEvent[] = [];
    for (const side of planned.rounds) {
      mapScore[sideIndex(side)]++;
      const slot = order[side][Math.floor(performance.next() * SLOTS.length)];
      const tier = tierFor(performance.next());
      events.push({
        cardId: rosters[side][slot], slot, side, tier, points: tierPoints[tier],
        round: events.length + 1, score: [...mapScore],
      });
    }
    maps.push({ forms, events, winner: planned.winner, score: mapScore });
  }
  return { stage, maps, probability: plan.probability, score: plan.score, winner: plan.winner };
}

export function ledger(history: readonly SeriesResult[], roster: CompleteRoster) {
  const entries = SLOTS.map((slot) => ({ cardId: roster[slot], units: 0, finalUnits: 0, semifinalUnits: 0, rounds: 0 }));
  const byCard = new Map(entries.map((entry) => [entry.cardId, entry]));
  for (const series of history) {
    for (const map of series.maps) {
      for (const event of map.events) {
        const entry = event.side === 'user' ? byCard.get(event.cardId) : undefined;
        if (!entry) continue;
        const units = event.points * stageUnits[series.stage];
        entry.units += units;
        entry.rounds++;
        if (series.stage === 'sf') entry.semifinalUnits += units;
        if (series.stage === 'final') entry.finalUnits += units;
      }
    }
  }
  return entries;
}

function equalScore(actual: unknown, expected: Score): boolean {
  return Array.isArray(actual) && actual.length === 2 && actual[0] === expected[0] && actual[1] === expected[1];
}

function validSeriesScore(series: SeriesResult): boolean {
  if (!series || typeof series.stage !== 'string' || !Object.hasOwn(stageUnits, series.stage) ||
      !Array.isArray(series.maps)) return false;
  const target = winsNeeded(series.stage);
  if (series.maps.length < target || series.maps.length >= 2 * target) return false;
  const score: Score = [0, 0];
  for (const map of series.maps) {
    if (!map || score[0] === target || score[1] === target) return false;
    if (map.winner !== 'user' && map.winner !== 'opponent') return false;
    score[sideIndex(map.winner)]++;
  }
  const winner = score[0] === target ? 'user' : score[1] === target ? 'opponent' : null;
  return winner !== null && series.winner === winner && equalScore(series.score, score);
}

export function championMvp(
  history: readonly SeriesResult[], roster: CompleteRoster, status: 'active' | 'champion' | 'eliminated', seed = 0,
): string | null {
  if (status !== 'champion' || (history.length !== 5 && history.length !== 6)) return null;
  if (!history.every(validSeriesScore)) return null;
  const groups = history.slice(0, -3);
  if (groups.some((series) => series.stage !== 'group')) return null;
  const path = groups.map((series) => series.winner === 'user' ? 'W' : 'L').join('');
  if (path !== 'WW' && path !== 'WLW' && path !== 'LWW') return null;
  const playoffs: Stage[] = ['qf', 'sf', 'final'];
  if (!history.slice(-3).every((series, index) => series.stage === playoffs[index] && series.winner === 'user')) return null;

  const compare = (a: ReturnType<typeof ledger>[number], b: ReturnType<typeof ledger>[number]) =>
    b.units - a.units || b.finalUnits - a.finalUnits || b.semifinalUnits - a.semifinalUnits || b.rounds - a.rounds;
  const ranked = ledger(history, roster).sort(compare);
  // IDs only canonicalize the random sample population; they never rank performance.
  const tied = ranked.filter(entry => compare(entry, ranked[0]) === 0).map(entry => entry.cardId).sort();
  return tied[Math.floor(createRng(seed ^ 0x6d767074).next() * tied.length)];
}

function validForms(forms: unknown): forms is number[] {
  return Array.isArray(forms) && forms.length === SLOTS.length && SLOTS.every((_, index) => {
    const form: unknown = forms[index];
    return typeof form === 'number' && form >= -8 && form <= 8 && roundPower(form) === form;
  });
}

export function validateSeries(series: SeriesResult, user: CompleteRoster, opponent: CompleteRoster, data: GameData, legacy = false): void {
  if (!validSeriesScore(series)) throw new Error('Invalid saved series score or match completion.');
  const rosters = { user, opponent };
  const base = { user: teamPower(ratingsFor(user, data)).power, opponent: teamPower(ratingsFor(opponent, data)).power };
  const probability = (legacy ? legacySeriesProbability : targetSeriesProbability)(base.user, base.opponent, series.stage);
  // Math.exp may differ by a final bit between JS engines. Preserve the saved
  // value while accepting only machine-precision variation in its recomputation.
  if (typeof series.probability !== 'number' || !Number.isFinite(series.probability) ||
      series.probability < 0 || series.probability > 1 || Math.abs(series.probability - probability) > Number.EPSILON) {
    throw new Error('Invalid saved series probability.');
  }

  for (const map of series.maps) {
    if (!validForms(map.forms?.user) || !validForms(map.forms?.opponent)) throw new Error('Invalid saved map form.');
    if (!Array.isArray(map.events)) throw new Error('Missing saved round events.');

    const score: Score = [0, 0];
    for (const [index, event] of map.events.entries()) {
      if (mapWinner(score) !== null || !event || event.round !== index + 1) {
        throw new Error('Invalid saved round chronology.');
      }
      if ((event.side !== 'user' && event.side !== 'opponent') || !SLOTS.includes(event.slot) ||
          event.cardId !== rosters[event.side][event.slot]) {
        throw new Error('Invalid saved round contributor.');
      }
      if (typeof event.tier !== 'string' || !Object.hasOwn(tierPoints, event.tier) || event.points !== tierPoints[event.tier]) {
        throw new Error('Invalid saved round impact.');
      }
      score[sideIndex(event.side)]++;
      if (!equalScore(event.score, score)) throw new Error('Invalid saved round score.');
    }
    if (map.winner !== mapWinner(score) || !equalScore(map.score, score)) throw new Error('Invalid saved map completion.');
    const [won, lost] = [...score].sort((a, b) => b - a);
    if (won === 13 ? lost > 11 : won < 14 || won > 17 || won - lost !== 2) throw new Error('Invalid saved map score category.');
    if (won > 13) {
      if (!equalScore(map.events[23]?.score, [12, 12])) throw new Error('Invalid saved overtime start.');
      for (let i = 24; i < map.events.length - 2; i += 2) {
        if (map.events[i].side === map.events[i + 1].side) throw new Error('Invalid saved split overtime pair.');
      }
      if (map.events.at(-1)!.side !== map.events.at(-2)!.side) throw new Error('Invalid saved decisive overtime pair.');
    }
  }
}
