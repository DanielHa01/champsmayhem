import { SLOTS, type GameData, type PlayerCard, type Slot } from '../engine/types.ts';
import type { ArchivedRun } from './progression.ts';

// Local calendar ordinals keep adjacent dates one unit apart across DST changes.
export function localDay(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}
export function monday(day: number) {
  return day - (day + 3) % 7;
}
export function completionDay(entry: ArchivedRun) {
  return entry.dateEstimated ? NaN : localDay(new Date(entry.completedAt));
}
export function completed(entries: ArchivedRun[]) {
  const unique = new Map<string, ArchivedRun>();
  for (const entry of entries) {
    if ((entry.run.status === 'champion' || entry.run.status === 'eliminated') &&
        entry.run.history.length && !entry.run.error) unique.set(entry.id, entry);
  }
  return [...unique.values()].sort((a,b) => a.completedAt.localeCompare(b.completedAt));
}
export function inRange(entries: ArchivedRun[], today: number, days: number) {
  if (!days) return entries;
  return entries.filter(entry => {
    const day = completionDay(entry);
    return day > today - days && day <= today;
  });
}
// Both the dashboard and achievement replay process winning days in date order.
export function winStreak() {
  return {
    last: -Infinity, current: 0, best: 0,
    add(day: number) {
      if (!Number.isFinite(day) || day <= this.last) return;
      this.current = day === this.last + 1 ? this.current + 1 : 1;
      this.last = day;
      this.best = Math.max(this.best, this.current);
    },
  };
}

export function daily(entries: ArchivedRun[], today: number) {
  const wins = new Map<number, number>();
  for (const entry of entries) {
    const day = completionDay(entry);
    if (entry.run.status === 'champion' && day <= today) wins.set(day, (wins.get(day) ?? 0) + 1);
  }
  const streak = winStreak();
  let most = 0;
  for (const day of [...wins.keys()].sort((a,b) => a-b)) {
    streak.add(day);
    most = Math.max(most, wins.get(day)!);
  }
  const {last, current, best} = streak;
  return { today, wins, secured: wins.has(today), current: last >= today - 1 ? current : 0, best, most };
}

const tally = () => ({ played: 0, wins: 0 });
export type Tally = ReturnType<typeof tally>;
function record(row: Tally, won: boolean) {
  row.played++;
  if (won) row.wins++;
}
function bucket<K,V>(map: Map<K,V>, key: K, create: () => V) {
  if (!map.has(key)) map.set(key, create());
  return map.get(key)!;
}
export function overview(entries: ArchivedRun[]) {
  const stages = { group: tally(), qf: tally(), sf: tally(), final: tally() };
  const maps = tally(), tournaments = tally();
  const rolls = [tally(), tally(), tally(), tally()];
  let streak = 0, longest = 0, used = 0;
  for (const { run } of entries) {
    const won = run.status === 'champion';
    record(tournaments, won);
    streak = won ? streak + 1 : 0;
    longest = Math.max(longest, streak);
    const count = 3 - run.rerolls;
    if (rolls[count]) {
      record(rolls[count], won);
      used += count;
    }
    record(stages.group, run.groupWins === 2);
    for (const series of run.history) {
      if (series.stage !== 'group') record(stages[series.stage], series.winner === 'user');
      for (const map of series.maps) record(maps, map.winner === 'user');
    }
  }
  const known = rolls.reduce((sum,row) => sum + row.played, 0);
  const mode = rolls.flatMap((row,i) => row.played && rolls.every(other => other.played <= row.played) ? [i] : []);
  return { tournaments, stages, maps, longest, rolls, mode, used: known === entries.length ? used : null };
}
export function timeline(entries: ArchivedRun[], days: number) {
  const points = new Map<number,Tally>();
  const interval = days === 90 ? 'Weekly' : days ? 'Daily' : 'Monthly';
  for (const entry of entries) {
    const day = completionDay(entry);
    if (!Number.isFinite(day)) continue;
    const date = new Date(day * 86400000);
    const start = interval === 'Weekly' ? monday(day) : interval === 'Daily' ? day : day - date.getUTCDate() + 1;
    record(bucket(points, start, tally), entry.run.status === 'champion');
  }
  return { interval, points: [...points].sort(([a],[b]) => a-b) };
}

export interface PlayerRow extends Tally {
  card: PlayerCard;
  versions: Map<string,PlayerCard>;
  roles: Set<Slot>;
  mvps: number | null;
}
export function drafts(entries: ArchivedRun[], data: GameData) {
  return entries.flatMap(({run}) => SLOTS.flatMap(slot => {
    const card = data.cardById.get(run.roster[slot]!);
    return card ? [{card, slot, run}] : [];
  }));
}
export function players(picks: ReturnType<typeof drafts>, combined: boolean) {
  const rows = new Map<string,PlayerRow>();
  for (const {card, slot, run} of picks) {
    const row = bucket(rows, combined ? card.player_id : card.id, () => ({
      ...tally(), card, versions: new Map(), roles: new Set<Slot>(), mvps: 0
    }));
    row.card = card;
    row.roles.add(slot);
    row.versions.set(card.id, card);
    const won = run.status === 'champion';
    record(row, won);
    if (won && !run.mvpCardId) row.mvps = null;
    if (won && row.mvps !== null && run.mvpCardId === card.id) row.mvps++;
  }
  return [...rows.values()];
}
export function drafting(picks: ReturnType<typeof drafts>) {
  const teams = new Map<string,{name:string, count:number}>();
  const years = new Map<number,number>();
  const pairs = new Map<string,Tally & {a:PlayerCard,b:PlayerCard}>();
  const slots = new Map<Slot,Map<string,PlayerRow>>();
  const lineups = new Map<ArchivedRun['run'], typeof picks>();
  for (const pick of picks) bucket(lineups, pick.run, () => []).push(pick);
  for (const [run, lineup] of lineups) {
    lineup.forEach(({card:a, slot}, index) => {
      const team = bucket(teams, a.team_id, () => ({ name:a.team_name, count:0 }));
      team.count++;
      years.set(a.year, (years.get(a.year) ?? 0) + 1);
      const slotRows = bucket(slots, slot, () => new Map<string,PlayerRow>());
      const row = bucket(slotRows, a.player_id, () => ({
        ...tally(), card:a, versions:new Map(), roles:new Set<Slot>(), mvps:0
      }));
      row.card = a;
      row.played++;
      for (const {card:b} of lineup.slice(index+1)) {
        const key = JSON.stringify([a.player_id,b.player_id].sort());
        record(bucket(pairs, key, () => ({a,b,...tally()})), run.status === 'champion');
      }
    });
  }
  return { teams:[...teams.values()].sort((a,b) => b.count-a.count), years, pairs:[...pairs.values()], slots };
}
