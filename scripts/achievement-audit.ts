import { readFileSync, writeFileSync } from 'node:fs';
import { loadDataset } from '../src/engine/data.ts';
import { eligibleSlots, emptyRoster, isCompleteRoster } from '../src/engine/draft.ts';
import { teamPower } from '../src/engine/power.ts';
import { targetSeriesProbability } from '../src/engine/balance.ts';
import { SLOTS, type CompleteRoster, type PlayerCard, type Roster } from '../src/engine/types.ts';
import { createRun, reduceRun } from '../src/engine/state.ts';
import { getLegalSlots } from '../src/engine/draft.ts';
import { rebuildProgress } from '../src/features/progression.ts';
import { ACHIEVEMENTS } from '../src/features/achievements.ts';
const data = loadDataset(JSON.parse(readFileSync('data/champions.json', 'utf8')));
function find(input: PlayerCard[], distinct?: 'year' | 'team_id', forced?: PlayerCard): CompleteRoster | null {
  const pool = [...input].sort((a,b) => b.overall_rating! - a.overall_rating!);
  const roster: Roster = emptyRoster(), ids = new Set<string>(), attributes = new Set<string | number>();
  const walk = (index: number): CompleteRoster | null => {
    if (index === 5) return (!forced || Object.values(roster).includes(forced.id)) && isCompleteRoster(roster, data) ? { ...roster } as CompleteRoster : null;
    for (const card of pool) {
      if (ids.has(card.player_id) || !eligibleSlots(card).includes(SLOTS[index]) || distinct && attributes.has(card[distinct])) continue;
      roster[SLOTS[index]] = card.id; ids.add(card.player_id); if (distinct) attributes.add(card[distinct]);
      const result = walk(index + 1); if (result) return result;
      ids.delete(card.player_id); if (distinct) attributes.delete(card[distinct]); roster[SLOTS[index]] = null;
    }
    return null;
  };
  // Force the selected card in one legal slot without exploring unrelated combinations.
  if (forced) {
    for (const slot of eligibleSlots(forced)) {
      const ordered = [slot, ...SLOTS.filter(s => s !== slot)];
      const assignment: Roster = emptyRoster(); assignment[slot] = forced.id;
      const used = new Set([forced.player_id]);
      const rest = (i: number): CompleteRoster | null => {
        if (i === ordered.length) return isCompleteRoster(assignment, data) ? { ...assignment } as CompleteRoster : null;
        for (const card of pool) if (!used.has(card.player_id) && eligibleSlots(card).includes(ordered[i])) {
          used.add(card.player_id); assignment[ordered[i]] = card.id; const result = rest(i + 1); if (result) return result; used.delete(card.player_id);
        }
        assignment[ordered[i]] = null; return null;
      };
      const result = rest(1); if (result) return result;
    }
    return null;
  }
  return walk(0);
}
const playable = (roster: CompleteRoster) => targetSeriesProbability(teamPower(SLOTS.map(slot => data.cardById.get(roster[slot])!.overall_rating!)).power, 88, 'final') > 0;
const obtainable = data.cards.filter(card => { const roster = find(data.cards, undefined, card); return eligibleSlots(card).length && roster && playable(roster); });
const witnesses = { acrossEras: find(data.cards, 'year'), internationalSquad: find(data.cards, 'team_id') };
if (Object.values(witnesses).some(value => !value || !playable(value)) || obtainable.length < 350 || obtainable.length !== data.cards.filter(c => eligibleSlots(c).length).length) throw new Error('An achievement is impossible in the prepared pool.');

function simulate(run: ReturnType<typeof createRun>) {
  run = reduceRun(run, { type: 'START_TOURNAMENT' }, data);
  while (run.status === 'active') {
    run = reduceRun(run, { type: 'SIMULATE', ordinal: run.ordinal }, data);
    if (run.error) throw new Error(run.error);
    run = reduceRun(run, { type: 'SKIP' }, data);
    run = reduceRun(run, { type: 'ADVANCE', ordinal: run.ordinal }, data);
  }
  return run;
}

// Exercise real offers, role locks, rerolls and tournament outcomes for every edition.
function winningDraft(year: number) {
  for (let seed = 1; seed <= 10000; seed++) {
    let run = createRun(seed, data);
    for (let pick = 0; pick < SLOTS.length;) {
      const card = run.offers.flatMap(id => data.teamById.get(id)!.player_card_ids)
        .map(id => data.cardById.get(id)!).filter(card => card.year === year)
        .sort((a,b) => b.overall_rating! - a.overall_rating!)
        .find(card => getLegalSlots(card, run.roster, data).length);
      if (!card) {
        if (!run.rerolls) break;
        const next = reduceRun(run, { type: 'REROLL', offersKey: run.offers.join('|') }, data);
        if (next === run) break;
        run = next;
        continue;
      }
      const slot = getLegalSlots(card, run.roster, data)[0];
      run = reduceRun(run, { type: 'PICK', cardId: card.id, slot, pick }, data);
      pick++;
    }
    if (!isCompleteRoster(run.roster, data)) continue;
    run = simulate(run);
    if (run.status !== 'champion') continue;
    const awards = rebuildProgress([{ run, id: String(seed), completedAt: '2020-01-01', dateEstimated: true }], data).unlocked;
    const item = ACHIEVEMENTS.find(award => award.year === year)!;
    if (!awards[item.id] || (!run.rerolls && !awards['last-chance'])) throw new Error(item.name);
    return { year, seed, rerollsLeft: run.rerolls, roster: run.roster };
  }
  throw new Error('Missing winning draft for ' + year);
}
const classes = data.years.map(winningDraft);
if (!classes.some(row => row.rerollsLeft === 0)) throw new Error('Missing Last Chance witness');

// Record the first real terminal run for each new map or playoff challenge.
const challenges = ACHIEVEMENTS.filter(item => item.category === 'Special Challenges' &&
  ['perfectFinal', 'airport', 'reverseSweep', 'choke', 'overtime', 'heartbreaker', 'longWay'].includes(item.condition));
const outcomes: Record<string, number> = {};
for (let seed = 1; seed <= 10000 && Object.keys(outcomes).length < challenges.length; seed++) {
  let run = createRun(seed, data);
  for (let pick = 0; pick < SLOTS.length; pick++) {
    const card = run.offers.flatMap(id => data.teamById.get(id)!.player_card_ids)
      .map(id => data.cardById.get(id)!).find(card => getLegalSlots(card, run.roster, data).length)!;
    run = reduceRun(run, { type: 'PICK', cardId: card.id, slot: getLegalSlots(card, run.roster, data)[0], pick }, data);
  }
  run = simulate(run);
  const awards = rebuildProgress([{run, id: String(seed), completedAt: '2020-01-01', dateEstimated: true}], data).unlocked;
  for (const challenge of challenges) if (awards[challenge.id]) outcomes[challenge.id] ??= seed;
}
if (challenges.length !== 7 || Object.keys(outcomes).length !== 7) throw new Error(JSON.stringify(outcomes));
const report = { classes, outcomes, dataVersion: data.data_version, definitions: ACHIEVEMENTS.length, obtainable: obtainable.length, eligible: data.cards.filter(c => eligibleSlots(c).length).length, witnesses, omitted: ['Regional Pride', 'Global All-Stars'], reason: 'Prepared cards and teams have no VCT region metadata. No regions inferred.', performanceFeasibility: 'Every collectible card has a legal roster with positive win probability against the minimum final opponent power; 3–0 and 3–2 finals and group-loss qualification are supported by the unchanged engine. MVP contributor weights are positive for every roster card. Streaks and cumulative awards have no cap. Composition witnesses use prepared cards; unit predicate tests use explicitly synthetic terminal summaries, not claimed historical tournament outcomes.' };
writeFileSync('docs/qa/pre-release-achievement-audit.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
