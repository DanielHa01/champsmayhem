import { SLOTS, type GameData, type RunState } from './types.ts';
import { teamPower } from './power.ts';
export function shareText(state: RunState, data: GameData): string {
  const cards = SLOTS.map(s => data.cardById.get(state.roster[s]!)!);
  const history = state.history;
  const results = [`Groups ${state.groupWins}–${state.groupLosses}`];
  for (const [stage, label] of [['qf', 'QF'], ['sf', 'SF'], ['final', 'Final']] as const) {
    const series = history.find(s => s.stage === stage);
    if (series) results.push(`${label} ${series.score[0]}–${series.score[1]}`);
  }
  const outcome = state.status === 'champion' ? '🏆 Champs Mayhem — CHAMPIONS' : `Champs Mayhem — ${history.at(-1)?.stage === 'final' ? 'RUNNER-UP' : 'ELIMINATED'}`;
  return [outcome, `Roster: ${cards.map(c => `${c.handle} '${String(c.year).slice(-2)}`).join(' / ')}`, `Power: ${teamPower(cards.map(c => c.overall_rating!)).power.toFixed(2)}`, results.join(' | '), `Rerolls used: ${3 - state.rerolls}/3`, ...(state.status === 'champion' && state.mvpCardId ? [`MVP: ${data.cardById.get(state.mvpCardId)!.handle} '${String(data.cardById.get(state.mvpCardId)!.year).slice(-2)}`] : [])].join('\n');
}
