import { portraitSource, speculate, prepare } from '../images.ts';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { eligibleSlots } from '../engine/draft.ts';
import { PlayerCard } from '../components/Players.tsx';
import { SLOTS, type GameData } from '../engine/types.ts';
import { ACHIEVEMENTS, categories, type Category } from './achievements.ts';
import { type ArchivedRun, type Progress } from './progression.ts';
import type { CardCopies, Inventory } from './gacha.ts';

function date(value: string | undefined) { return value ? new Date(value).toLocaleDateString() : '—'; }
export function Achievements({ progress }: { progress: Progress }) {
  const [category, setCategory] = useState<Category | 'All'>('All');
  const total = Object.keys(progress.unlocked).length;
  const visible = ACHIEVEMENTS.filter(item => category === 'All' || item.category === category);
  return <section className="feature-page achievements-page">
    <header className="feature-heading">
      <p className="eyebrow">Your milestones</p>
      <h1>Achievements</h1>
      <p className="feature-summary">{total}/{ACHIEVEMENTS.length} unlocked <span>· {Math.round(total / ACHIEVEMENTS.length * 100)}% complete</span></p>
    </header>
    <div className="category-filters" role="group" aria-label="Achievement categories">
      {(['All', ...categories] as const).map(value =>
        <button className="outline" key={value} aria-pressed={value === category} onClick={() => setCategory(value)}>{value}</button>)}
    </div>
    <div className="achievement-grid">{visible.map((item, index) => {
      const unlock = progress.unlocked[item.id];
      const target = item.target ?? progress.targets[item.condition];
      const count = unlock ? target : Math.min(target ?? 1, progress.values[item.condition] ?? 0);
      const heading = item.group ?? (category === 'All' ? item.category : undefined);
      const previous = visible[index - 1];
      return <Fragment key={item.id}>
        {heading && heading !== (previous?.group ?? previous?.category) &&
          <h2 className="achievement-section">{item.group && category === 'All' ? item.category + ' · ' : ''}{heading}</h2>}
        <article className={`achievement-card ${unlock ? 'unlocked' : 'locked'}`}>
          <span className="achievement-icon" aria-hidden="true">{item.icon}</span>
          <div>
            <h3>{item.name}</h3>
            <p>{item.description}</p>
            {!!target && <label className="achievement-progress">
              <progress value={count} max={target} aria-label={`${item.name} progress`} />
              <span>{count}/{target}</span>
            </label>}
            <small>{item.rarity} · {unlock ? `${unlock.dateEstimated ? 'Recorded' : 'Unlocked'} ${date(unlock.at)}` : 'Locked'}</small>
          </div>
        </article>
      </Fragment>;
    })}</div>
  </section>;
}

const initialView = { year: '', team: '', role: '', status: '', search: '', sort: 'name', offset: 0 };
const albumKey = 'cm:album-view';
function readAlbum() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(albumKey) ?? 'null');
    // Earlier views stored the index of a six-card page.
    if (saved && saved.offset === undefined && Number.isSafeInteger(saved.page)) saved.offset = saved.page * 6;
    if (saved && Number.isSafeInteger(saved.offset) && saved.offset >= 0 &&
        Object.keys(initialView).every(key => key === 'offset' || typeof saved[key] === 'string')) {
      return saved as typeof initialView;
    }
  } catch { /* Browsing also works without session storage. */ }
  return initialView;
}

type Edition = 'Discovered' | 'Champion' | 'MVP';
type CardLevel = Edition | 'Undiscovered';

function ownedEditions(entry?: Progress['collection'][string], owned?: CardCopies) {
  if (owned) return ([['MVP', owned.mvp], ['Champion', owned.champions], ['Discovered', owned.discover]] as [Edition, number][]).filter(([, count]) => count > 0);
  if (!entry) return [];
  // Each completed draft awards only the highest finish for this player-year.
  const copies: [Edition, number][] = [
    ['MVP', entry.mvps],
    ['Champion', entry.wins - entry.mvps],
    ['Discovered', entry.drafts - entry.wins],
  ];
  return copies.filter(([, count]) => count > 0);
}

function AwardIcon({ level }: { level: string }) {
  if (level === 'Discovered') return null;
  return <svg className="album-icon" aria-label={level} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    {level === 'MVP' ? <path fill="currentColor" d="M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/> :
      level === 'Champion' ? <path d="M6 3h12v5q0 7-6 7T6 8zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v5m-5 1h10"/> :
      <path d="M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>}
  </svg>;
}

export function collectible(item: GameData['cards'][number], level: CardLevel, copies: number, detail = false) {
  return <div className="album-print" data-award={level}>
    <PlayerCard card={item} slot={item.primary_role === 'unknown' ? 'flex' : item.primary_role} variant="journey" loading="eager" size={detail ? "large" : "standard"} />
    <AwardIcon level={level} />
    {copies > 0 && <span className="copy-count">×{copies}</span>}
  </div>;
}

export function usePlayerDetails({ data, progress, runs, onRun, inventory }: {
  data: GameData
  progress: Progress
  runs: ArchivedRun[]
  onRun: (entry: ArchivedRun) => void
  inventory?: Inventory
}, onDismiss?: (id: string) => void) {
  const detail = useRef<HTMLDialogElement>(null);
  const [selection, setSelection] = useState<{
    id: string;
    level: CardLevel;
    origin: DOMRect;
    trigger: HTMLButtonElement;
  } | null>(null);
  const origin = selection?.origin;
  const selected = selection?.id;
  useLayoutEffect(() => {
    const dialog = detail.current;
    if (!origin || !dialog) return;
    dialog.showModal();
    dialog.scrollTop = 0;
    const hero = dialog.querySelector<HTMLElement>('.album-hero');
    if (!hero || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = origin;
    const to = hero.getBoundingClientRect();
    const x = from.left + from.width / 2 - to.left - to.width / 2;
    const y = from.top + from.height / 2 - to.top - to.height / 2;
    const lift = hero.animate([
      { transform: `translate(${x}px, ${y}px) scale(${from.width / to.width})` },
      { transform: 'translate(0,0) scale(1)' },
    ], { duration: 320, easing: 'ease-out' });
    return () => lift.cancel();
  }, [origin]);
  const card = selected ? data.cardById.get(selected) : undefined;
  const stats = selected ? progress.collection[selected] : undefined;
  const versions = ownedEditions(stats, selected ? inventory?.[selected] : undefined).reverse();
  const selectedCount = versions.find(([level]) => level === selection?.level)?.[1] ?? 0;

  const dialog = (
    <dialog ref={detail} className="feature-dialog album-detail" aria-labelledby="card-detail-title" onClose={() => {
        if (selection) {
          onDismiss?.(selection.id);
          selection.trigger.focus({ preventScroll: true });
        }
        setSelection(null);
      }}>
      <button className="dialog-close outline" aria-label="Close player details" onClick={() => detail.current?.close()}>×</button>
      {card && selection && <>
        <div className="album-hero">{collectible(card, selection.level, selectedCount, true)}</div>
        <div className="album-info">
          <h2 id="card-detail-title">{card.handle} · {card.year}</h2>
          <p>{card.team_name} · {card.primary_role}{eligibleSlots(card).includes('flex') ? ' · Flex eligible' : ' · Not Flex eligible'}</p>
          {versions.length > 0 && <div className="edition-picker" role="group" aria-label="Collected versions">
            {versions.map(([level, copies]) =>
              <button key={level} data-edition={level} aria-pressed={selection.level === level}
                onClick={() => setSelection({ ...selection, level })}>
                {level} <strong>×{copies}</strong>
              </button>)}
          </div>}
          <dl className="detail-stats">{[['Times drafted', stats?.drafts ?? 0], ['Tournaments won', stats?.wins ?? 0], ['Win rate', `${stats ? Math.round(stats.wins / stats.drafts * 100) : 0}%`], ['MVP awards', stats?.mvps ?? 0], ['First discovery', `${stats?.firstDraftEstimated ? 'Recorded ' : ''}${date(stats?.firstDraft)}`], ['First championship', `${stats?.firstWinEstimated ? 'Recorded ' : ''}${date(stats?.firstWin)}`], ['First MVP', `${stats?.firstMvpEstimated ? 'Recorded ' : ''}${date(stats?.firstMvp)}`]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {stats && <details key={card.id}><summary>Completed runs ({stats.runIds.length})</summary><div className="related-runs">{runs.filter(entry => stats.runIds.includes(entry.id)).map(entry => <button className="text-button" key={entry.id} onClick={() => { detail.current?.close(); onRun(entry); }}>{date(entry.completedAt)} · {entry.run.status === 'champion' ? 'Champion' : 'Eliminated'} · Seed {entry.run.seed}</button>)}</div></details>}
        </div>
      </>}
    </dialog>
  );
  function openCard(id: string, trigger: HTMLButtonElement) {
    const level = ownedEditions(progress.collection[id], inventory?.[id])[0]?.[0] ?? 'Undiscovered';
    const item = data.cardById.get(id);
    if (item) void prepare([portraitSource(item, 'large').source], 'critical');
    setSelection({ id, level, origin: trigger.getBoundingClientRect(), trigger });
  }
  return { selection, setSelection, detail, dialog, openCard };
}

export function HallOfFame({ data, progress, runs, onRun, inventory }: { data: GameData; progress: Progress; runs: ArchivedRun[]; onRun: (entry: ArchivedRun) => void; inventory?: Inventory }) {
  const [view, setView] = useState(readAlbum);
  const { year, team, role, status, search, sort } = view;
  const [spreadId, setSpreadId] = useState<string | null>(null);
  const { selection, setSelection, detail, dialog } = usePlayerDetails({ data, progress, runs, onRun, inventory }, setSpreadId);
  const [single, setSingle] = useState(() => matchMedia('(max-width: 900px)').matches);
  const [target, setTarget] = useState<number | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const binder = useRef<HTMLDivElement>(null);
  const eligible = useMemo(() => data.cards.filter(card => eligibleSlots(card).length), [data]);
  const organizations = useMemo(() => [...new Map(eligible.map(card => [card.team_id, card.team_name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [eligible]);
  const counts = inventory
    ? [Object.values(inventory).filter(c => c.discover + c.champions + c.mvp > 0).length, Object.values(inventory).filter(c => c.champions + c.mvp > 0).length, Object.values(inventory).filter(c => c.mvp > 0).length]
    : [Object.values(progress.collection).filter(c => c.drafts).length, Object.values(progress.collection).filter(c => c.wins).length, Object.values(progress.collection).filter(c => c.mvps).length];
  const cards = useMemo(() => eligible.filter(card => {
    const stats = progress.collection[card.id];
    const copies = inventory?.[card.id];
    const discovered = copies ? copies.discover + copies.champions + copies.mvp > 0 : !!stats?.drafts;
    const champion = copies ? copies.champions + copies.mvp > 0 : !!stats?.wins;
    const mvp = copies ? copies.mvp > 0 : !!stats?.mvps;
    return (!year || String(card.year) === year) && (!team || card.team_id === team) && (!role || eligibleSlots(card).includes(role as typeof SLOTS[number])) && card.handle.toLowerCase().includes(search.toLowerCase()) && (!status || (status === 'undiscovered' ? !discovered : status === 'discovered' ? discovered : status === 'champion' ? champion : mvp));
  }).sort((a, b) => {
    const left = progress.collection[a.id], right = progress.collection[b.id];
    const difference = sort === 'team' ? a.team_name.localeCompare(b.team_name) || a.year - b.year
      : sort === 'year' ? a.year - b.year
      : sort === 'drafts' ? (right?.drafts ?? 0) - (left?.drafts ?? 0)
      : sort === 'wins' ? (right?.wins ?? 0) - (left?.wins ?? 0)
      : sort === 'mvps' ? (right?.mvps ?? 0) - (left?.mvps ?? 0) : 0;
    return difference || a.handle.localeCompare(b.handle) || a.year - b.year || a.id.localeCompare(b.id);
  }), [eligible, progress.collection, inventory, year, team, role, status, search, sort]);
  const size = single ? 1 : 2;
  const perPage = single ? 6 : 9;
  const capacity = perPage * size;
  const total = Math.ceil(cards.length / capacity);
  const current = Math.min(Math.floor(view.offset / capacity), Math.max(0, total - 1));
  const start = current * size;
  const destination = (target ?? current) * size;
  const forward = destination > start;
  const percent = eligible.length ? Math.round(counts[0] / eligible.length * 100) : 0;
  const tabs = [['', 'All players', eligible.length], ['discovered', 'Discovered', counts[0]],
    ['champion', 'Champions', counts[1]], ['mvp', 'MVPs', counts[2]], ['undiscovered', 'Undiscovered', eligible.length - counts[0]]] as const;

  useEffect(() => {
    const query = matchMedia('(max-width: 900px)');
    function resize() {
      setTarget(null);
      setSingle(query.matches);
    }
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);
  useEffect(() => {
    try { sessionStorage.setItem(albumKey, JSON.stringify(view)); } catch { /* Session storage is optional. */ }
  }, [view]);

  function filter(change: Partial<typeof view>) {
    setSpreadId(null);
    setTarget(null);
    setView({ ...view, ...change, offset: 0 });
  }
  function go(index: number) {
    if (target !== null || index < 0 || index >= total || index === current || detail.current?.open) return;
    setSpreadId(null);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setView({ ...view, offset: index * capacity });
    } else setTarget(index);
  }
  useEffect(() => {
    if (target === null) return;
    function finish() {
      setView(previous => ({ ...previous, offset: destination * perPage }));
      setTarget(null);
    }
    const leaf = binder.current?.querySelector('.turning');
    leaf?.addEventListener('animationend', finishTurn);
    function finishTurn(event: Event) {
      if (event.target === leaf) finish();
    }
    const fallback = window.setTimeout(finish, 760);
    return () => {
      leaf?.removeEventListener('animationend', finishTurn);
      clearTimeout(fallback);
    };
  }, [target, destination, perPage]);

  useEffect(() => {
    function arrows(event: KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey || event.repeat || document.querySelector('dialog[open]') ||
          (event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable]'))) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        if (event.target instanceof Element && binder.current?.contains(event.target)) binder.current.focus();
        go(current + (event.key === 'ArrowLeft' ? -1 : 1));
      }
    }
    window.addEventListener('keydown', arrows);
    return () => window.removeEventListener('keydown', arrows);
  });

  useEffect(() => {
    const nearby = [start - size, start + size].filter(offset => offset >= 0)
      .flatMap(offset => cards.slice(offset * perPage, (offset + size) * perPage));
    return speculate(nearby.map(item => portraitSource(item).source));
  }, [cards, size, start, perPage]);

  // Mark only awards actually shown on a settled spread as seen.
  useEffect(() => {
    if (target !== null) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const element of binder.current?.querySelectorAll<HTMLElement>('.collection-card > .album-print') ?? []) {
      const id = element.querySelector('[data-card-id]')?.getAttribute('data-card-id');
      const level = element.dataset.award;
      if (!id || !level || level === 'Undiscovered') continue;
      const key = 'cm:album-award:' + id;
      try {
        if (sessionStorage.getItem(key) === level) continue;
        sessionStorage.setItem(key, level);
      } catch { continue; }
      if (reduced) continue;
      if (level === 'Discovered') {
        element.animate([{ transform: 'translateY(-12px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], 360);
      } else {
        element.animate([{ opacity: 0 }, { opacity: 1, offset: .4 }, { opacity: 0 }],
          { duration: 620, pseudoElement: '::after' });
      }
    }
  }, [cards, start, single, target]);

  function page(number: number) {
    return <div className="binder-page" key={number}>
      {Array.from({ length: perPage }, (_, index) => {
        const item = cards[number * perPage + index];
        if (!item) return <div className="sleeve vacant" key={index} />;
        const editions = ownedEditions(progress.collection[item.id], inventory?.[item.id]);
        const [best, count] = editions[0] ?? ['Undiscovered', 0];
        const expanded = (selection?.id ?? spreadId) === item.id && target === null;
        const name = `${item.handle} ${item.team_name} ${item.year}`;
        const column = index % (single ? 2 : 3);
        const direction = column === 0 ? 'right' : single || column === 2 ? 'left' : 'both';

        function openEdition(level: CardLevel, button: HTMLButtonElement) {
          if (target !== null) return;
          void prepare([portraitSource(item, 'large').source], 'critical');
          setSelection({ id: item.id, level, origin: button.getBoundingClientRect(), trigger: button });
        }

        return <div className="sleeve" key={item.id} data-fan={expanded ? direction : undefined}
          onPointerEnter={event => {
            if (event.pointerType === 'mouse' && target === null && !selection && matchMedia('(any-hover: hover)').matches) setSpreadId(item.id);
          }}
          onPointerLeave={event => {
            if (event.pointerType === 'mouse' && expanded && !selection &&
                !event.currentTarget.matches(':has(:focus-visible)')) setSpreadId(null);
          }}
          onFocus={event => {
            if (event.target.matches(':focus-visible')) setSpreadId(item.id);
          }}
          onBlur={event => {
            if (expanded && !selection && !event.currentTarget.contains(event.relatedTarget)) setSpreadId(null);
          }}
          onKeyDown={event => {
            if (event.key === 'Escape' && expanded) {
              event.currentTarget.querySelector('button')?.focus();
              setSpreadId(null);
            }
          }}>
          <button className={`collection-card ${count ? 'discovered' : 'undiscovered'}`}
            aria-label={`${name}, ${best}${count ? ', ' + count + (count === 1 ? ' copy' : ' copies') : ''}`}
            aria-expanded={editions.length > 1 ? expanded : undefined}
            onClick={event => {
              const tapped = event.nativeEvent instanceof PointerEvent
                ? event.nativeEvent.pointerType === 'touch'
                : event.detail > 0 && matchMedia('(hover: none)').matches;
              if (tapped && !expanded && editions.length > 1) {
                setSpreadId(item.id);
                event.currentTarget.focus();
                return;
              }
              openEdition(best, event.currentTarget);
            }}>{collectible(item, best, count)}</button>
          {expanded && editions.slice(1).map(([level, copies]) =>
            <button className="fan-card" key={level} data-edition={level} aria-label={`${name}, ${level}, ${copies} ${copies === 1 ? 'copy' : 'copies'}`}
              onClick={event => openEdition(level, event.currentTarget)}>
              {collectible(item, level, copies)}
              <span className="fan-label" data-count={`×${copies}`}>{level}</span>
            </button>)}
        </div>;
      })}
      <span className="folio">{number + 1}</span>
    </div>;
  }

  function arrow(delta: number) {
    return <button className="outline binder-arrow" aria-label={delta < 0 ? 'Turn left' : 'Turn right'}
      disabled={target !== null || current + delta < 0 || current + delta >= total}
      onClick={() => go(current + delta)}>{delta < 0 ? '‹' : '›'}</button>;
  }
  return <section className="feature-page collection-page">
    <header className="album-title">
      <h1>Hall of Fame</h1>
      <div className="collection-summary">
        <span>Discovered <strong>{counts[0]}/{eligible.length}</strong></span>
        <span><progress aria-label="Collection completion" value={counts[0]} max={eligible.length || 1} /> {percent}%</span>
        <span>Champion <strong>{counts[1]}/{eligible.length}</strong></span>
        <span>MVP <strong>{counts[2]}/{eligible.length}</strong></span>
      </div>
    </header>
    <div className="album-tabs" role="group" aria-label="Filter by achievement">
      {tabs.map(([id, label, count]) => <button key={id} aria-pressed={status === id}
        onClick={() => filter({ status: id })}>{label} <span>{count}</span></button>)}
    </div>
    <details className="collection-filters" open>
      <summary>Filter collection</summary>
      <div className="filter-grid">
        <label>Player name<input type="search" placeholder="Search player name" value={search} onChange={event => filter({ search: event.target.value })} /></label>
        <label>Champions year<select value={year} onChange={event => filter({ year: event.target.value })}><option value="">All years</option>{data.years.map(y => <option key={y}>{y}</option>)}</select></label>
        <label>Organization<select value={team} onChange={event => filter({ team: event.target.value })}><option value="">All organizations</option>{organizations.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
        <label>Role<select value={role} onChange={event => filter({ role: event.target.value })}><option value="">All roles</option>{SLOTS.map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="album-sort" title="Sort by">Sort by
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 4v16m-3.5-3.5L6 20l3.5-3.5" />
            <path d="M14 10l3-6 3 6m-5-2h4M14 14h6l-6 6h6" />
          </svg>
          <select value={sort} onChange={event => filter({ sort: event.target.value })}>
            <option value="name">Player name</option>
            <option value="team">Team name</option>
            <option value="year">Champions year</option>
            <option value="drafts">Times drafted</option>
            <option value="wins">Championships won</option>
            <option value="mvps">MVP awards</option>
          </select>
        </label>
        <label className="album-native">Collection status<select tabIndex={-1} value={status} onChange={event => filter({ status: event.target.value })}>
          {tabs.map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select></label>
      </div>
    </details>
    <div className="album-stage">
      {arrow(-1)}
      <div className="binder" ref={binder} tabIndex={-1} aria-label="Card binder" role="group"
        onTouchStart={event => {
          const point = event.touches[0];
          touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
        }}
        onTouchEnd={event => {
          if (!touch.current) return;
          const point = event.changedTouches[0];
          const dx = point.clientX - touch.current.x;
          if (Math.abs(dx) > Math.max(48, Math.abs(point.clientY - touch.current.y) * 1.5)) {
            if (event.cancelable) event.preventDefault();
            go(current + (dx < 0 ? 1 : -1));
          }
          touch.current = null;
        }}>
        <div className="sheets" inert={target !== null}>
          {single ? page(forward ? destination : start) : <>{page(forward ? start : destination)}{page(forward ? destination + 1 : start + 1)}</>}
          {target !== null && <div className={`turning ${forward ? 'forward' : 'backward'}`} aria-hidden="true">
            <div className="recto">{page(single ? (forward ? start : destination) : forward ? start + 1 : start)}</div>
            <div className="verso">{page(single ? (forward ? destination : start) : forward ? destination : destination + 1)}</div>
          </div>}
        </div>
        <div className="spine" aria-hidden="true"><i/><i/><i/><i/></div>
        {!cards.length && <p className="feature-empty">No cards match these filters.</p>}
      </div>
      {arrow(1)}
    </div>
    <div className="album-nav">
      <label>
        <span aria-live="polite">{total ? current + 1 : 0} / {total}</span>
        <select aria-label={single ? 'Page' : 'Spread'} value={target ?? current} disabled={!total || target !== null}
          onChange={event => go(Number(event.target.value))}>
          {!total && <option value={0}>0</option>}
          {Array.from({ length: total }, (_, i) => <option value={i} key={i}>{i + 1}</option>)}
        </select>
      </label>
    </div>
    {dialog}
  </section>;
}
