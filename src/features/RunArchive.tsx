import { rosterImages, speculate } from '../images.ts';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { PlayerPortrait, PlayerSlotCard, TeamStrength } from '../components/Players.tsx';
import { SLOTS, type GameData, type RunState, type Stage } from '../engine/types.ts';
import { usePlayerDetails } from './Progression.tsx';
import type { ArchivedRun, ProgressStore, Progress } from './progression.ts';
import { localDay } from './stats.ts';
import './archive.css';

const stages: Record<Stage, string> = { group: 'Groups', qf: 'QF', sf: 'SF', final: 'Final' };
const dateLabel = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const timeLabel = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const pageSize = 10;
const results = ['All runs', 'Champions', 'Eliminated'] as const;

function StageScores({ run }: { run: RunState }) {
  return <span className="run-scores">{Object.entries(stages).map(([stage, label]) => {
    const series = run.history.find(match => match.stage === stage);
    const score = stage === 'group' ? [run.groupWins, run.groupLosses] : series?.score;
    const reached = series && score?.length === 2 && score.every(Number.isFinite);
    const won = stage === 'group' ? run.groupWins === 2 : series?.winner === 'user';
    if (!reached || !score) return <span key={stage}>{label}<strong>—</strong><span className="sr-only">Unavailable</span></span>;
    return <span key={stage} className={won ? 'passed' : 'lost'}>
      {label}<strong>{score.join('–')}</strong>
      <span className="sr-only">{won ? 'Won' : 'Lost'}</span>
    </span>;
  })}</span>;
}

function Summary({ entry, data }: { entry: ArchivedRun; data: GameData }) {
  const { run, completedAt, dateEstimated } = entry;
  const champion = run.status === 'champion';
  const stage = run.history.at(-1)?.stage;
  return <>
    <span className="run-outcome">
      <strong className={champion ? 'title-win' : ''}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d={champion ? 'M6 3h12v6a6 6 0 0 1-12 0zM6 5H2v2q0 5 5 5m11-7h4v2q0 5-5 5m-5 3v5m-5 1h10' : 'M5 5l14 14M19 5L5 19'} />
        </svg>
        {champion ? 'World Champion' : `Eliminated · ${stage ? stages[stage] : '—'}`}
      </strong>
      <span>{dateEstimated ? 'Recorded ' : ''}{timeLabel.format(new Date(completedAt))} · Seed {run.seed}</span>
    </span>
    <span className="run-five">{SLOTS.map(slot => {
      const card = data.cardById.get(run.roster[slot] ?? '');
      const mvp = champion && card && run.mvpCardId === card.id;
      const info = card ? `${card.team_name} · Champions ${card.year} · ${slot[0].toUpperCase() + slot.slice(1)}` : slot;
      return <span key={slot} className={mvp ? 'player-card run-tile awarded' : 'player-card run-tile'} title={info}>
        {card && <PlayerPortrait card={card} size="thumbnail" loading="lazy" />}
        <b>{card?.handle ?? '—'}</b>
        {mvp && <small>MVP</small>}
        <span className="sr-only">{info}</span>
      </span>;
    })}</span>
    <StageScores run={run} />
  </>;
}

interface ArchiveProps {
  store: ProgressStore;
  data: GameData;
  progress: Progress;
  onBack: () => void;
  journey: (run: RunState) => ReactNode;
  onRun: (entry: ArchivedRun) => void;
  onImport: (raw: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

function RunDetails({ run, data, progress, store, onRun, journey }: Pick<ArchiveProps, 'data' | 'progress' | 'store' | 'onRun' | 'journey'> & { run: RunState }) {
  const { dialog, openCard } = usePlayerDetails({ data, progress, runs: store.runs, onRun });
  return <div className="run-details">
    <section className="result-roster" aria-label="Your Team">
      <div className="roster-heading">
        <h2>Your Team</h2>
        <span>{run.rerolls == null ? '—' : 3 - run.rerolls}/3 rerolls used</span>
      </div>
      <div className="roster-strip">{SLOTS.map(slot => {
        const card = data.cardById.get(run.roster[slot] ?? '');
        return <div className="run-player" key={slot}>
          {card ? <>
            <PlayerSlotCard card={card} slot={slot} mvp={run.status === 'champion' && card.id === run.mvpCardId} />
            <button aria-label={`Player details for ${card.handle} · ${card.year}`} onClick={event => openCard(card.id, event.currentTarget)} />
          </> : '—'}
        </div>;
      })}</div>
      <TeamStrength roster={run.roster} data={data} />
    </section>
    {journey(run)}
    {dialog}
  </div>;
}

export function RunArchive({ store, data, progress, onBack, journey, onRun, onImport, onDelete }: ArchiveProps) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(store)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'champs-mayhem-history.json';
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const [result, setResult] = useState<typeof results[number]>('All runs');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [order, setOrder] = useState('Newest first');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [copyFallback, setCopyFallback] = useState('');
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    const start = from ? localDay(new Date(from + 'T00:00')) : -Infinity;
    const end = to ? localDay(new Date(to + 'T00:00')) : Infinity;
    return store.runs.filter(({ run, completedAt, dateEstimated }) => {
      if (result !== 'All runs' && (result === 'Champions') !== (run.status === 'champion')) return false;
      const day = localDay(new Date(completedAt));
      if ((dateEstimated && (from || to)) || day < start || day > end) return false;
      return String(run.seed).includes(term) || SLOTS.some(slot =>
        data.cardById.get(run.roster[slot] ?? '')?.handle.toLowerCase().includes(term));
    }).sort((a, b) => {
      const difference = Date.parse(a.completedAt) - Date.parse(b.completedAt);
      return order === 'Newest first' ? -difference : difference;
    });
  }, [store.runs, data, result, query, from, to, order]);
  const last = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(last, page);
  const offset = (current - 1) * pageSize;
  useEffect(() => speculate(filtered.slice(offset + pageSize, offset + 2 * pageSize)
    .flatMap(entry => rosterImages(entry.run.roster, data, 'thumbnail'))), [filtered, offset, data]);
  const groups = new Map<string, ArchivedRun[]>();
  for (const entry of filtered.slice(offset, offset + pageSize)) {
    const day = (entry.dateEstimated ? 'Recorded ' : '') + dateLabel.format(new Date(entry.completedAt));
    const group = groups.get(day) ?? [];
    group.push(entry);
    groups.set(day, group);
  }

  function changePage(next: number) {
    setPage(next);
    setExpanded(null);
    setMenu(null);
    setPendingDelete(null);
    setCopyFallback('');
  }

  async function copySeed(seed: number) {
    try {
      await navigator.clipboard.writeText(String(seed));
      setMessage('Seed copied.');
      setCopyFallback('');
    } catch {
      setMessage('Select and copy the seed.');
      setCopyFallback(String(seed));
    }
  }

  return <section className="feature-page archive-page">
    <header className="run-header">
      <h1>RUN HISTORY</h1>
      <div className="archive-actions">
        <button className="outline" onClick={download} disabled={busy}>Export history</button>
        <label className="outline file-label">Import history<input type="file" disabled={busy} accept="application/json,.json" onChange={async event => {
          const file = event.target.files?.[0];
          if (!file) return;
          event.target.value = '';
          setBusy(true);
          try {
            await onImport(await file.text());
            setMessage('History imported.');
            changePage(1);
          } catch (error) {
            setMessage(error instanceof Error ? error.message : 'Import failed.');
          } finally { setBusy(false); }
        }} /></label>
        <button className="outline game-back" onClick={onBack}>Back to the game</button>
      </div>
    </header>
    <div className="run-tools" onChange={() => changePage(1)}>
      <div className="run-tabs" role="group" aria-label="Result">
        {results.map(value =>
          <button key={value} aria-pressed={result === value} onClick={() => { setResult(value); changePage(1); }}>{value}</button>)}
      </div>
      <input type="search" aria-label="Search by player name or tournament seed" placeholder="Search player or seed" value={query} onChange={event => setQuery(event.target.value)} />
      <details className="run-dates" onKeyDown={event => {
        if (event.key === 'Escape') {
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }
      }} onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}>
        <summary>{from || to ? `${from || '…'} – ${to || '…'}` : 'All dates'}</summary>
        <div className="run-pop">
          <label>From<input type="date" value={from} max={to} onChange={event => setFrom(event.target.value)} /></label>
          <label>Through<input type="date" value={to} min={from} onChange={event => setTo(event.target.value)} /></label>
          <button onClick={event => {
            setFrom(''); setTo(''); changePage(1);
            event.currentTarget.closest('details')!.open = false;
          }}>All dates</button>
        </div>
      </details>
      <select aria-label="Sort runs" value={order} onChange={event => setOrder(event.target.value)}>
        <option>Newest first</option><option>Oldest first</option>
      </select>
    </div>
    <p className="feature-status" role="status">{message}</p>
    {copyFallback && <input readOnly aria-label="Seed to copy" value={copyFallback} onFocus={event => event.target.select()} />}
    {!filtered.length && <div className="feature-empty">{store.runs.length ? 'No tournaments match these filters.' : 'No completed tournaments yet'}</div>}
    <div className="archive-list">{Array.from(groups, ([day, entries]) =>
      <section key={day}>
        <h2>{day} <span>({entries.length} {entries.length === 1 ? 'run' : 'runs'})</span></h2>
        {entries.map(entry => {
          const { run, id } = entry;
          const open = expanded === id;
          const toggle = () => {
            setMenu(null);
            setExpanded(open ? null : id);
          };
          return <article key={id} className="run-record">
            <div className="run-row">
              <button className="archive-open" aria-expanded={open} onClick={toggle}><Summary entry={entry} data={data} /></button>
              <div className="run-controls" onKeyDown={event => {
                if (event.key === 'Escape') {
                  setMenu(null);
                  event.currentTarget.querySelector('button')?.focus();
                }
              }} onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setMenu(null);
              }}>
                <button aria-label={`Run actions ${run.seed}`} aria-expanded={menu === id} onClick={event => { event.currentTarget.focus(); setMenu(menu === id ? null : id); }}>•••</button>
                {menu === id && <div className="run-pop" onMouseDown={event => event.preventDefault()}>
                  <button onClick={() => onRun(entry)}>Share result</button>
                  <button onClick={() => { setMenu(null); void copySeed(run.seed); }}>Copy seed</button>
                  <button disabled={busy} aria-label={`Delete run ${run.seed}`} onClick={() => { setMenu(null); setPendingDelete(id); }}>Delete run</button>
                </div>}
                <button className="run-toggle" aria-label={`${open ? 'Collapse' : 'Expand'} run ${run.seed}`} aria-expanded={open} onClick={toggle}>⌄</button>
              </div>
            </div>
            {pendingDelete === id && <div className="archive-delete">
              <span>Remove run and its collection credit?</span>
              <button className="outline" disabled={busy} onClick={async () => {
                setBusy(true);
                try {
                  await onDelete(id);
                  changePage(Math.min(current, Math.max(1, Math.ceil((filtered.length - 1) / pageSize))));
                } finally { setBusy(false); }
              }}>Confirm deletion</button>
              <button className="text-button" onClick={() => setPendingDelete(null)}>Cancel</button>
            </div>}
            {open && <RunDetails run={run} data={data} progress={progress} store={store} onRun={onRun} journey={journey} />}
          </article>;
        })}
      </section>)}</div>
    {!!filtered.length && <nav className="run-pages" aria-label="History pages">
      <span>Showing {offset + 1}–{Math.min(offset + pageSize, filtered.length)} of {filtered.length} runs</span>
      <button aria-label="First page" disabled={current === 1} onClick={() => changePage(1)}>«</button>
      <button aria-label="Previous page" disabled={current === 1} onClick={() => changePage(current - 1)}>‹</button>
      <b>{current} / {last}</b>
      <button aria-label="Next page" disabled={current === last} onClick={() => changePage(current + 1)}>›</button>
      <button aria-label="Last page" disabled={current === last} onClick={() => changePage(last)}>»</button>
    </nav>}
  </section>;
}
