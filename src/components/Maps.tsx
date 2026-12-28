import { mapUrls } from '../images.ts';
import maps from '../../public/maps/maps.json';
import type { SimMap } from '../engine/types.ts';

type MapAsset = { name: string; banner?: string; thumbnail?: string };
const mapAssets: Partial<Record<string, MapAsset>> = maps;

function MapArtwork({ src, loading = 'eager' }: { src?: string; loading?: 'lazy' | 'eager' }) {
  return <span className="map-artwork" aria-hidden="true">
    {src && <img loading={loading} decoding="async" key={src} src={mapUrls[src]} alt="" onError={event => { event.currentTarget.hidden = true; }} />}
  </span>;
}

export function MapPreview({ mapId, index }: { mapId?: string; index: number }) {
  const map = mapAssets[mapId ?? ''];
  const name = map?.name ?? `Map ${index + 1}`;
  return <section className="map-preview" aria-label={`${name} preview`}>
    <MapArtwork src={map?.banner} />
    <span>{name}</span>
  </section>;
}

export function MapScoreCard({ mapId, index, score, status, round, seriesComplete = false }: {
  mapId?: string;
  index: number;
  score?: readonly number[];
  status: 'win' | 'loss' | 'live' | 'upcoming';
  round?: number;
  seriesComplete?: boolean;
}) {
  const map = mapAssets[mapId ?? ''];
  const name = map?.name ?? `Map ${index + 1}`;
  const live = round !== undefined;
  const resultClass = status === 'win' ? 'win-text' : status === 'loss' ? 'loss-text' : '';
  const Tag = live ? 'section' : 'div';
  return <Tag className={`${live ? 'current-map' : 'map-row'} map-image-card`} aria-label={live ? 'Current map' : undefined} data-map-state={status}>
    <MapArtwork src={map?.thumbnail} />
    {live ? <div className="current-map-info">
      <span className="tiny-label"><span className="map-status">{seriesComplete ? 'SERIES COMPLETE' : 'LIVE MAP'}</span> / {name}</span>
      <strong className="live-map-score">{score?.join(' : ') ?? '—'}</strong>
      <span className="round-label">ROUND {round}{round > 24 ? ' · OVERTIME' : ''}</span>
    </div> : <div className="map-score">
      <span>{name}</span>
      <strong className={resultClass}>{score ? <>{score[0]} <span>:</span> {score[1]}</> : '—'}</strong>
      <span className={resultClass}>{status.toUpperCase()}</span>
    </div>}
  </Tag>;
}

export function JourneyMapCard({ map, index, expanded, commentaryPanelId, onToggle }: {
  map: SimMap;
  index: number;
  expanded: boolean;
  commentaryPanelId: string;
  onToggle?: () => void;
}) {
  const asset = mapAssets[map.mapId ?? ''];
  const name = asset?.name ?? `Map ${index + 1}`;
  const result = map.winner === 'user' ? 'win' : 'loss';
  const content = <>
    <MapArtwork loading="lazy" src={asset?.thumbnail} />
    <span className="journey-map-name">{name}</span>
    <strong className="journey-map-score">{map.score.join(' : ')}</strong>
    <span className="journey-map-result">{result}</span>
    {onToggle && <span className="journey-map-chevron journey-chevron" aria-hidden="true">⌄</span>}
  </>;
  const className = `journey-map-card ${result}-text`;
  const accessibleLabel = `${name}: ${result === 'win' ? 'Win' : 'Loss'} ${map.score.join('–')}${onToggle ? ', commentary' : ''}`;
  return onToggle
    ? <button type="button" className={className} aria-label={accessibleLabel} aria-expanded={expanded} aria-controls={expanded ? commentaryPanelId : undefined} onClick={onToggle}>{content}</button>
    : <div className={className} role="group" aria-label={accessibleLabel}>{content}</div>;
}
