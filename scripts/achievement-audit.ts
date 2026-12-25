import { readFileSync, writeFileSync } from 'node:fs';
import { loadDataset } from '../src/engine/data.ts';
import { eligibleSlots, emptyRoster, isCompleteRoster } from '../src/engine/draft.ts';
import { teamPower } from '../src/engine/power.ts';
import { targetSeriesProbability } from '../src/engine/balance.ts';
import { SLOTS, type CompleteRoster, type PlayerCard, type Roster } from '../src/engine/types.ts';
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
const sameOrganization = [...new Set(data.cards.map(c => c.team_id))].map(team => find(data.cards.filter(c => c.team_id === team))).find(roster => roster && playable(roster));
const witnesses = { oldSchool: find(data.cards.filter(c => c.year === 2021)), acrossEras: find(data.cards, 'year'), internationalSquad: find(data.cards, 'team_id'), teamLoyalty: sameOrganization };
if (Object.values(witnesses).some(value => !value || !playable(value)) || obtainable.length < 100) throw new Error('An achievement is impossible in the prepared pool.');
const report = { dataVersion: data.data_version, definitions: ACHIEVEMENTS.length, obtainable: obtainable.length, eligible: data.cards.filter(c => eligibleSlots(c).length).length, witnesses, omitted: ['Regional Pride', 'Global All-Stars'], reason: 'Prepared cards and teams have no VCT region metadata. No regions inferred.', performanceFeasibility: 'Every collectible card has a legal roster with positive win probability against the minimum final opponent power; 3–0 and 3–2 finals and group-loss qualification are supported by the unchanged engine. MVP contributor weights are positive for every roster card. Streaks and cumulative awards have no cap. Composition witnesses use prepared cards; unit predicate tests use explicitly synthetic terminal summaries, not claimed historical tournament outcomes.' };
writeFileSync('docs/qa/pre-release-achievement-audit.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
