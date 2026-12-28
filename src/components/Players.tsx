import { createContext, useContext } from 'react';
import { teamPower } from '../engine/power.ts';
import { SLOTS, type GameData, type PlayerCard, type Roster } from '../engine/types.ts';

export const DebugContext = createContext(false);

export const PLAYER_PLACEHOLDER = '/portraits/player-placeholder.svg';

export function PlayerPortrait({ card }: { card: PlayerCard }) {
  const portrait = card.portrait_path && /^\/portraits\/[a-zA-Z0-9/_-]+\.(svg|webp|png|jpe?g|avif)$/.test(card.portrait_path)
    ? card.portrait_path : PLAYER_PLACEHOLDER;
  return <span className="player-portrait">
    <img src={portrait} alt={`${card.handle} portrait`} width={80} height={100} loading="lazy" onError={event => {
      if (event.currentTarget.getAttribute('src') !== PLAYER_PLACEHOLDER) event.currentTarget.src = PLAYER_PLACEHOLDER;
    }} />
  </span>;
}

export function CardStrength({ card }: { card: PlayerCard }) {
  const debug = useContext(DebugContext);
  if (!debug) return null;
  return <span className="card-strength"><span>{card.overall_rating === null ? 'Power unavailable' : `Power ${card.overall_rating.toFixed(2)}`}</span><span>{typeof card.stats.rating === 'number' ? `Event rating ${card.stats.rating.toFixed(2)}` : 'Event rating unavailable'}</span></span>;
}

export function TeamStrength({ roster, data }: { roster: Roster; data: GameData }) {
  const debug = useContext(DebugContext);
  const ratings = SLOTS.map(slot => data.cardById.get(roster[slot] ?? '')?.overall_rating);
  if (!debug || !ratings.every((rating): rating is number => typeof rating === 'number')) return null;
  const strength = teamPower(ratings);
  return <p className="team-strength">Power <strong>{strength.power.toFixed(2)}</strong><span>Mean {strength.mean.toFixed(2)} · Penalty {strength.penalty.toFixed(2)}</span></p>;
}
