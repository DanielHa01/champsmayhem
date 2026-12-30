import manifest from './image-assets.json';
import maps from '../public/maps/maps.json';
import type { PlayerCard, GameData, Roster } from './engine/types.ts';

export const PLAYER_PLACEHOLDER = '/portraits/player-card-placeholder.svg';
export type Size = 'thumbnail' | 'standard' | 'large';
type Entry = (typeof manifest.portraits)[keyof typeof manifest.portraits];
const portraits: Partial<Record<string, Entry>> = manifest.portraits;
export const teamLogos: Partial<Record<string, string>> = manifest.logos;
export const mapUrls: Partial<Record<string, string>> = manifest.maps;
const mapAssets: Partial<Record<string, {banner?: string; thumbnail?: string}>> = maps;

export function artwork(id?: string) {
  const map = mapAssets[id ?? ''];
  return [mapUrls[map?.banner ?? ''], mapUrls[map?.thumbnail ?? '']];
}

export function portraitSource(card: PlayerCard, size: Size = 'standard', preview?: {source?: string}) {
  const localPortrait = `/portraits/${card.year}/${card.team_id}/${card.player_id}.webp`;
  const entry = portraits[card.id];
  const candidate = card.portrait_path ?? localPortrait;
  if (import.meta.env.DEV && preview) return { source: preview.source ?? candidate, localPortrait };
  if (candidate !== localPortrait) {
    const safe = /^\/portraits\/[a-zA-Z0-9/_-]+\.(svg|webp|png|jpe?g|avif)$/.test(candidate);
    return { source: safe ? candidate : PLAYER_PLACEHOLDER, localPortrait };
  }
  // Use the smallest suitable file within the context's quality ceiling.
  const compact = typeof window !== 'undefined' && window.innerWidth < 480;
  const pixels = Math.ceil((size === 'standard' ? (compact ? 230 : 300) : size === 'large' ? (compact ? 580 : 800) : 256) *
    (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1));
  const variant = entry && (size !== 'thumbnail' && pixels <= Math.max(entry.thumbnail.width, entry.thumbnail.height)
    ? entry.thumbnail : size === 'large' && pixels <= Math.max(entry.standard.width, entry.standard.height)
      ? entry.standard : entry[size]);
  return { source: variant?.url ?? PLAYER_PLACEHOLDER, localPortrait, entry };
}

export function rosterImages(roster: Roster, data: GameData, size: Size = 'standard') {
  return Object.values(roster).flatMap(id => {
    const card = id && data.cardById.get(id);
    return card ? [portraitSource(card, size).source, teamLogos[card.team_version_id]] : [];
  });
}

type Priority = 'critical' | 'normal' | 'background';
const order = { critical: 0, normal: 1, background: 2 };
type Job = {
  url: string;
  priority: Priority;
  promise: Promise<HTMLImageElement | null>;
  resolve: (image: HTMLImageElement | null) => void;
  image?: HTMLImageElement;
};
export const imageLimits = { concurrency: 7, timeout: 8000, wait: 1500, cache: 36 };
const jobs = new Map<string, Job>();
const decoded = new Map<string, HTMLImageElement>();
const queue: Job[] = [];
let running = 0;

function connection() {
  if (typeof navigator === 'undefined') return;
  return (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
}

export function cached(url: string) {
  return decoded.get(url);
}

function pump() {
  const slow = /2g|3g/.test(connection()?.effectiveType ?? '');
  queue.sort((a,b) => order[a.priority] - order[b.priority]);
  while (queue.length && running < imageLimits.concurrency) {
    if (queue[0].priority === 'background' && running >= (slow ? 1 : 2)) return;
    const job = queue.shift()!;
    running++;
    const image = job.image = new Image();
    const timer = setTimeout(() => {
      image.removeAttribute('src');
      finish(null);
    }, imageLimits.timeout);
    function finish(result: HTMLImageElement | null) {
      if (jobs.get(job.url) !== job) return;
      clearTimeout(timer);
      jobs.delete(job.url);
      running--;
      if (result) {
        decoded.set(job.url, result);
        while (decoded.size > imageLimits.cache) decoded.delete(decoded.keys().next().value!);
      }
      job.resolve(result);
      pump();
    }
    image.fetchPriority = job.priority === 'critical' ? 'high' : job.priority === 'background' ? 'low' : 'auto';
    if (typeof image.decode === 'function') {
      image.src = job.url;
      image.decode().then(() => finish(image), () => finish(null));
    } else {
      image.onload = () => finish(image);
      image.onerror = () => finish(null);
      image.src = job.url;
    }
  }
}

export function loadImage(url: string, priority: Priority = 'normal') {
  const hit = cached(url);
  if (hit) {
    decoded.delete(url);
    decoded.set(url, hit);
    return Promise.resolve(hit);
  }
  const existing = jobs.get(url);
  if (existing) {
    if (order[priority] < order[existing.priority]) {
      existing.priority = priority;
      if (existing.image) existing.image.fetchPriority = priority === 'critical' ? 'high' : 'auto';
      pump();
    }
    return existing.promise;
  }
  let resolve!: Job['resolve'];
  const promise = new Promise<HTMLImageElement | null>(done => { resolve = done; });
  const job = {url, priority, promise, resolve};
  jobs.set(url, job);
  queue.push(job);
  pump();
  return promise;
}

type Sources = (string | undefined)[];
export function prepare(urls: Sources, priority: Priority = 'normal') {
  return Promise.all([...new Set(urls)].filter((url): url is string => !!url).map(url => loadImage(url, priority)));
}

export function speculate(urls: Sources) {
  const net = connection();
  if (net?.saveData || /2g/.test(net?.effectiveType ?? '')) return;
  void prepare(urls, 'background');
  const stale = new Set(urls);
  return () => {
    for (let index = queue.length - 1; index >= 0; index--) {
      const job = queue[index];
      if (job.priority !== 'background' || !stale.has(job.url)) continue;
      queue.splice(index, 1);
      jobs.delete(job.url);
      job.resolve(null);
    }
  };
}

// The display deadline never cancels a transfer or changes a saved series.
export function whenReady(urls: Sources, show: () => void, wait = imageLimits.wait, minimum = 0) {
  let active = true;
  let ready = false;
  let minimumElapsed = minimum <= 0;
  const finish = () => {
    if (!active || !ready || !minimumElapsed) return;
    active = false;
    clearTimeout(timer);
    clearTimeout(minimumTimer);
    show();
  };
  const markReady = () => { ready = true; finish(); };
  const timer = setTimeout(markReady, wait);
  const minimumTimer = setTimeout(() => { minimumElapsed = true; finish(); }, minimum);
  void prepare(urls, 'critical').then(markReady);
  return () => {
    active = false;
    clearTimeout(timer);
    clearTimeout(minimumTimer);
  };
}
