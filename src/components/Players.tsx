import { createContext, memo, useContext, useState, type CSSProperties, type ReactNode } from 'react';
import { eligibleSlots } from '../engine/draft.ts';
import teamLogos from '../../public/team-logos/team-logos.json';
import { framePortrait, portraitFraming, portraitPresentation, watermarkTreatment, type PortraitFraming, type PortraitPresentationOverride } from './portrait-presentation.ts';
import { teamPower } from '../engine/power.ts';
import { SLOTS, type GameData, type PlayerCard as HistoricalCard, type Roster, type Slot } from '../engine/types.ts';

export const PortraitPreviewContext = createContext<Record<string, { presentation?: PortraitPresentationOverride; framing?: PortraitFraming; source?: string }>>({});

export const DebugContext = createContext(false);
export const PLAYER_PLACEHOLDER = '/portraits/player-card-placeholder.svg';

const bundledPortraits = new Set(Object.keys(import.meta.glob(
  '/public/portraits/**/*.{svg,webp,png,jpg,jpeg,avif}',
  { eager: true, query: '?url', import: 'default' },
)).map(path => path.replace('/public', '')));

export function portraitSource(card: HistoricalCard, preview?: { source?: string }) {
  const localPortrait = `/portraits/${card.year}/${card.team_id}/${card.player_id}.webp`;
  const candidate = (import.meta.env.DEV ? preview?.source : undefined) ?? card.portrait_path ?? (bundledPortraits.has(localPortrait) ? localPortrait : PLAYER_PLACEHOLDER);
  const source = (import.meta.env.DEV && candidate === preview?.source) || /^\/portraits\/[a-zA-Z0-9/_-]+\.(svg|webp|png|jpe?g|avif)$/.test(candidate) ? candidate : PLAYER_PLACEHOLDER;
  return { localPortrait, source };
}

// A single fixed viewport for every context. Geometry uses measured visible
// subjects, never the transparent source canvas or a full-image object-fit.
export const PlayerPortrait = memo(function PlayerPortrait({ card, loading = 'lazy', watermark = true }: {
  card: HistoricalCard; loading?: 'eager' | 'lazy'; watermark?: boolean;
}) {
  const preview = useContext(PortraitPreviewContext)[card.id];
  const { localPortrait, source } = portraitSource(card, preview);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const missing = source === PLAYER_PLACEHOLDER || failedSource === source;
  // Explicit alternative images must never inherit another file's measurements.
  const metadata = preview?.framing ?? (source === localPortrait ? portraitFraming[card.id] : undefined);
  const frame = framePortrait(metadata, preview?.presentation ?? portraitPresentation[card.id]);
  const logo = (teamLogos as Partial<Record<string, string>>)[card.team_version_id];
  const style = {
    '--portrait-width': `${frame.width * 100}cqh`,
    '--portrait-height': `${frame.height * 100}cqh`,
    '--portrait-left': `calc(${50 + frame.offsetX * 100}% - ${frame.eyeOffsetX * 100}cqh)`,
    '--portrait-top': `${frame.offsetY * 100}%`,
    '--portrait-fade-start': `${((frame.bottom - frame.offsetY - frame.fadeHeight) / frame.height) * 100}%`,
    '--portrait-fade-opacity': 1 - frame.fadeStrength,
    '--portrait-fade-end': `${((frame.bottom - frame.offsetY) / frame.height) * 100}%`,
  } as CSSProperties;
  return <span className="player-portrait player-portrait-stage" data-placeholder={missing} data-framing={missing ? 'placeholder' : frame.method} style={style}>
    {watermark && logo && failedLogo !== logo && <img className="player-team-watermark" data-treatment={watermarkTreatment[card.team_version_id]}
      src={logo} alt="" aria-hidden="true" width={160} height={160} loading={loading} decoding="async" onError={() => setFailedLogo(logo)} />}
    <img className={`player-portrait-image ${!missing && frame.fade ? 'portrait-edge-fade' : ''}`}
      src={missing ? PLAYER_PLACEHOLDER : source} alt={`${card.handle} portrait`}
      width={missing ? 80 : metadata?.width ?? 512} height={missing ? 100 : metadata?.height ?? 640}
      loading={loading} decoding="async" onError={event => {
        if (event.currentTarget.getAttribute('src') !== PLAYER_PLACEHOLDER) {
          event.currentTarget.src = PLAYER_PLACEHOLDER;
          setFailedSource(source);
        }
      }} />
  </span>;
});

export function RoleIcon({ slot }: { slot: Slot }) {
  const paths = {
    duelist: <><path d="M5 20 19 4M4 7l13 13M5 20l6-2M19 4l-1 6" /><path d="m4 4 3 1-2 3M20 20l-3-1 2-3" /></>,
    initiator: <><path d="m12 3 8 9-8 9-8-9zM12 7v10M8 12h8" /></>,
    controller: <><path d="M5 8a8 8 0 0 1 14 0M5 16a8 8 0 0 0 14 0M3 12h18" /><circle cx="12" cy="12" r="3" /></>,
    sentinel: <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM9 12l2 2 4-5" /></>,
    flex: <><path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3zM12 8v8M8 12h8" /></>,
  };
  return <svg className={`role-icon role-${slot}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden="true">{paths[slot]}</svg>;
}

const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
function FlexBadge({ card }: { card: HistoricalCard }) {
  return eligibleSlots(card).includes('flex') ? <span className="flex-badge">Flex</span> : null;
}

function PlayerCardHeader({ slot, children }: { slot: Slot; children?: ReactNode }) {
  return <span className="player-card-header slot-label broadcast-role"><RoleIcon slot={slot} /><span className="picker-role">{title(slot)}</span><span className="player-card-indicators">{children}</span></span>;
}

function PlayerCardFooter({ card }: { card: HistoricalCard }) {
  return <span className="player-card-footer"><strong title={card.handle}>{card.handle}</strong>
    <span className="player-provenance broadcast-provenance" title={`${card.team_name} · ${card.year}`}>
      <span className="player-team-name">{card.team_name}</span><span className="player-year">{card.year}</span>
    </span>
  </span>;
}

export type PlayerCardVariant = 'draft' | 'standard' | 'compact' | 'list';
type CardContext = 'slot' | 'review' | 'simulation' | 'journey';

function PlayerCardContent({ card, slot, loading = 'lazy', children }: {
  card: HistoricalCard; slot: Slot; loading?: 'eager' | 'lazy'; children?: ReactNode;
}) {
  return <><PlayerCardHeader slot={slot}>{children}</PlayerCardHeader><PlayerPortrait card={card} loading={loading} /><PlayerCardFooter card={card} /></>;
}

// The context names preserve existing callers; only density changes geometry.
export function PlayerCard({ card, slot, variant, mvp = false }: {
  card: HistoricalCard; slot: Slot; variant: CardContext; mvp?: boolean;
}) {
  const debug = useContext(DebugContext);
  const compact = variant === 'simulation' || variant === 'journey';
  const className = variant === 'slot' ? `roster-slot locked ${mvp ? 'roster-mvp' : ''}` : variant === 'review' ? 'player-line' : 'broadcast-player';
  return <article className={`player-card player-card--${variant} ${className}`} data-density={compact ? 'compact' : 'standard'} data-card-id={card.id}>
    <PlayerCardContent card={card} slot={slot} loading={variant === 'journey' ? 'lazy' : 'eager'}>
      {mvp ? <span className="mvp-badge"><span aria-hidden="true">♛</span><span>MVP</span></span>
        : variant === 'slot' ? <span className="slot-state" aria-label="Locked"><span aria-hidden="true">✓</span> Locked</span>
        : variant === 'review' ? <FlexBadge card={card} /> : null}
    </PlayerCardContent>
    {debug && (compact ? <span className="broadcast-power">{card.overall_rating!.toFixed(2)} <small>PWR</small></span> : <CardStrength card={card} />)}
  </article>;
}

export function PlayerSlotCard({ card, slot, mvp }: { card?: HistoricalCard; slot: Slot; mvp?: boolean }) {
  if (card) return <PlayerCard card={card} slot={slot} variant="slot" mvp={mvp} />;
  return <article className="player-card player-card--slot roster-slot empty-slot" data-density="standard">
    <PlayerCardHeader slot={slot}><span className="slot-state">Open</span></PlayerCardHeader>
    <span className="empty-portrait-stage" aria-hidden="true"><span>+</span></span>
    <span className="player-card-footer"><strong aria-label="Empty slot">Open slot</strong><span className="empty-slot-label">Awaiting pick</span></span>
  </article>;
}

export const PlayerRosterCard = PlayerCard;

export function PlayerDraftCard({ card, selected, onSelect }: { card: HistoricalCard; selected: boolean; onSelect: () => void }) {
  return <button className={`player-card player-card--draft picker-player ${selected ? 'selected' : ''}`} data-density="draft" data-card-id={card.id} aria-pressed={selected} onClick={onSelect}>
    <PlayerCardContent card={card} slot={card.primary_role === 'unknown' ? 'flex' : card.primary_role} loading="lazy">
      <FlexBadge card={card} /><span className="select-dot" aria-hidden="true" />
    </PlayerCardContent><CardStrength card={card} />
  </button>;
}

export function PlayerListItem({ card, unavailable }: { card: HistoricalCard; unavailable?: string }) {
  return <div className={`player-card player-card--list preview-player ${unavailable ? 'unavailable' : ''}`} data-density="list" data-card-id={card.id}>
    <PlayerPortrait card={card} loading="eager" watermark={false} /><RoleIcon slot={card.primary_role === 'unknown' ? 'flex' : card.primary_role} />
    <span className="preview-identity"><strong title={card.handle}>{card.handle}</strong><span>{title(card.primary_role)}</span>
      {unavailable && <span className="unavailable-reason"><svg width="10" height="12" viewBox="0 0 12 14" fill="none" stroke="currentColor" aria-label="Locked"><rect x="1" y="6" width="10" height="7" /><path d="M3 6V4a3 3 0 0 1 6 0v2" /></svg>{unavailable}</span>}
    </span><FlexBadge card={card} /><CardStrength card={card} />
  </div>;
}

export function CardStrength({ card }: { card: HistoricalCard }) {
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
