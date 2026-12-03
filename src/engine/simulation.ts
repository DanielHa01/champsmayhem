import { roundPower, teamPower } from './power.ts';
import type { Rng } from './random.ts';
import { SLOTS } from './types.ts';
import type { CompleteRoster, GameData, PlayerCard, RoundEvent, SeriesResult, Side, SimMap, Slot, Stage, Tier } from './types.ts';

type Score = [number, number];

const tierPoints: Record<Tier, number> = { routine: 1, impact: 2, decisive: 3 };
const stageUnits: Record<Stage, number> = { group: 4, qf: 4, sf: 5, final: 6 };

export function sampleForm(rng: Rng): number {
  return roundPower((rng.next() - 0.5) * 16);
}

export function roundProbability(userPower: number, opponentPower: number): number {
  return 1 / (1 + Math.exp(-(userPower - opponentPower) / 32));
}

function ratingsFor(roster: CompleteRoster, data: GameData): number[] {
  return SLOTS.map((slot) => {
    const rating = data.cardById.get(roster[slot])?.overall_rating;
    if (typeof rating !== 'number' || !Number.isFinite(rating)) throw new Error(`Missing power for ${slot}.`);
    return rating;
  });
}

function mapProbability(base: Record<Side, number>, forms: SimMap['forms']): number {
  const effective = (side: Side) => {
    const totalForm = forms[side].reduce((sum, value) => sum + value, 0);
    return roundPower(base[side] + totalForm / SLOTS.length);
  };
  return roundProbability(effective('user'), effective('opponent'));
}

function contributorWeights(ratings: readonly number[], forms: readonly number[]): number[] {
  const weights = ratings.map((rating, index) => Math.exp((roundPower(rating + forms[index]) - 82) / 12));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => weight / total);
}

function contributor(weights: readonly number[], draw: number): Slot {
  let cumulative = 0;
  for (const [index, weight] of weights.entries()) {
    cumulative += weight;
    if (draw < cumulative) return SLOTS[index];
  }
  return SLOTS[SLOTS.length - 1];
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

function winsNeeded(stage: Stage): number {
  return stage === 'final' ? 3 : 2;
}

export function simulateSeries(
  stage: Stage, user: CompleteRoster, opponent: CompleteRoster, data: GameData, rng: Rng,
): SeriesResult {
  const rosters = { user, opponent };
  const ratings = { user: ratingsFor(user, data), opponent: ratingsFor(opponent, data) };
  const base = { user: teamPower(ratings.user).power, opponent: teamPower(ratings.opponent).power };
  const maps: SimMap[] = [];
  const score: Score = [0, 0];
  const target = winsNeeded(stage);

  while (score[0] < target && score[1] < target) {
    const forms = { user: SLOTS.map(() => sampleForm(rng)), opponent: SLOTS.map(() => sampleForm(rng)) };
    const probability = mapProbability(base, forms);
    const weights = {
      user: contributorWeights(ratings.user, forms.user),
      opponent: contributorWeights(ratings.opponent, forms.opponent),
    };
    const mapScore: Score = [0, 0];
    const events: RoundEvent[] = [];
    let winner: Side | null;
    do {
      const side: Side = rng.next() < probability ? 'user' : 'opponent';
      mapScore[sideIndex(side)]++;
      const slot = contributor(weights[side], rng.next());
      const tier = tierFor(rng.next());
      events.push({
        cardId: rosters[side][slot], slot, side, tier, points: tierPoints[tier],
        round: events.length + 1, score: [...mapScore],
      });
      winner = mapWinner(mapScore);
    } while (winner === null);

    score[sideIndex(winner)]++;
    maps.push({ forms, probability, events, winner, score: mapScore });
  }
  return { stage, maps, score, winner: score[0] === target ? 'user' : 'opponent' };
}

export function highlights(map: SimMap, stage: Stage): RoundEvent[] {
  if (stage !== 'sf' && stage !== 'final') return [];
  return map.events.filter((event) => event.tier !== 'routine')
    .sort((a, b) => b.points - a.points || a.round - b.round)
    .slice(0, 3)
    .sort((a, b) => a.round - b.round);
}

const phrases: Record<Slot, Record<'impact' | 'decisive', string>> = {
  duelist: { impact: 'creates an opening for the team', decisive: 'breaks through in a decisive round' },
  initiator: { impact: 'sets up teammates with utility', decisive: 'finds a decisive opening with utility' },
  controller: { impact: 'controls the sightlines for the team', decisive: 'denies space in a decisive round' },
  sentinel: { impact: 'holds ground under pressure', decisive: 'anchors the team through a decisive round' },
  flex: { impact: 'adapts to the play', decisive: 'adapts when the team needs it most' },
};

export function commentary(event: RoundEvent, card: PlayerCard): string {
  const side = event.side === 'user' ? 'Your team' : 'Opponent';
  const action = event.tier === 'routine' ? 'wins a round for the team' : phrases[event.slot][event.tier];
  return `Round ${event.round} · ${side} · ${card.handle} (${card.year}) ${action} · ${event.score.join('–')}`;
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
  history: readonly SeriesResult[], roster: CompleteRoster, status: 'active' | 'champion' | 'eliminated',
): string | null {
  if (status !== 'champion' || (history.length !== 5 && history.length !== 6)) return null;
  if (!history.every(validSeriesScore)) return null;
  const groups = history.slice(0, -3);
  if (groups.some((series) => series.stage !== 'group')) return null;
  const path = groups.map((series) => series.winner === 'user' ? 'W' : 'L').join('');
  if (path !== 'WW' && path !== 'WLW' && path !== 'LWW') return null;
  const playoffs: Stage[] = ['qf', 'sf', 'final'];
  if (!history.slice(-3).every((series, index) => series.stage === playoffs[index] && series.winner === 'user')) return null;

  const ranked = ledger(history, roster).sort((a, b) =>
    b.units - a.units || b.finalUnits - a.finalUnits || b.semifinalUnits - a.semifinalUnits ||
    b.rounds - a.rounds || (a.cardId < b.cardId ? -1 : Number(a.cardId > b.cardId)),
  );
  return ranked[0].cardId;
}

function validForms(forms: unknown): forms is number[] {
  return Array.isArray(forms) && forms.length === SLOTS.length && SLOTS.every((_, index) => {
    const form: unknown = forms[index];
    return typeof form === 'number' && form >= -8 && form <= 8 && roundPower(form) === form;
  });
}

export function validateSeries(series: SeriesResult, user: CompleteRoster, opponent: CompleteRoster, data: GameData): void {
  if (!validSeriesScore(series)) throw new Error('Invalid saved series score or match completion.');
  const rosters = { user, opponent };
  const base = { user: teamPower(ratingsFor(user, data)).power, opponent: teamPower(ratingsFor(opponent, data)).power };

  for (const map of series.maps) {
    if (!validForms(map.forms?.user) || !validForms(map.forms?.opponent)) throw new Error('Invalid saved map form.');
    if (map.probability !== mapProbability(base, map.forms)) throw new Error('Invalid saved map probability.');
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
  }
}
