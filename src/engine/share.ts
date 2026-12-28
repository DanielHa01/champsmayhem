import { SLOTS, type GameData, type RunState } from './types.ts';
export const websiteUrl = () => import.meta.env?.VITE_SITE_URL || (typeof location === 'undefined' ? '' : location.origin);
export function shareText(state: RunState, data: GameData, url = websiteUrl()): string {
  const champion = state.status === 'champion';
  const last = state.history.at(-1)?.stage;
  const names = { group: 'Group Stage', qf: 'Quarterfinal', sf: 'Semifinal', final: 'Final' };
  const outcome = champion ? '🏆 Champs Mayhem — World Champion' : `Champs Mayhem — ${last === 'final' ? 'Runner-up' : `Eliminated${last ? ` in ${names[last]}` : ''}`}`;
  const roster = SLOTS.map(slot => {
    const card = data.cardById.get(state.roster[slot]!)!;
    return `${slot[0].toUpperCase()}${slot.slice(1)}: ${card.handle} (${card.team_name} ${card.year})`;
  });
  const results = [`Group Stage: ${state.groupWins}W–${state.groupLosses}L`];
  for (const stage of ['qf', 'sf', 'final'] as const) {
    const series = state.history.find(s => s.stage === stage);
    if (series) results.push(`${names[stage]}: ${series.score.join('–')}`);
  }
  const mvp = champion && state.mvpCardId ? data.cardById.get(state.mvpCardId) : null;
  return [outcome, '', ...roster, ...(mvp ? ['', `MVP: ${mvp.handle} (${mvp.year})`] : []), '', ...results, '', url].join('\n');
}
