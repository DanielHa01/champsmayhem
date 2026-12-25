import { useRef, useState } from 'react';
import { ENGINE_VERSION, type GameData, type RunState } from '../engine/types.ts';
import { FEEDBACK_CATEGORIES, feedbackDestination, feedbackReport } from './feedback.ts';
import { runId } from './progression.ts';
export function Feedback({ data, run, screen }: { data: GameData; run: RunState | null; screen: string }) {
  const [category, setCategory] = useState<string>('Bug report'), [description, setDescription] = useState(''), [contact, setContact] = useState(''), [playerId, setPlayerId] = useState(''), [include, setInclude] = useState(false), [message, setMessage] = useState('');
  const preview = useRef<HTMLTextAreaElement>(null);
  const destination = feedbackDestination(import.meta.env.VITE_FEEDBACK_URL);
  const diagnostics = { 'Application version': `1.7.0 / ${ENGINE_VERSION}`, 'Dataset version': data.data_version, Browser: navigator.userAgent, 'Screen resolution': `${window.screen.width}×${window.screen.height}; viewport ${innerWidth}×${innerHeight}`, 'Current game screen': screen, ...(playerId ? { 'Historical card ID': playerId } : {}), ...(run ? { 'Tournament run ID': runId(run), Seed: String(run.seed) } : {}) };
  const report = feedbackReport({ category, description, contact, playerId, ...(include ? { diagnostics } : {}) });
  const copy = async () => { try { await navigator.clipboard.writeText(report); setMessage('Feedback report copied.'); } catch { preview.current?.focus(); preview.current?.select(); setMessage('Select and copy the report below.'); } };
  const open = () => {
    if (!destination) return;
    const url = new URL(destination);
    if (url.hostname === 'github.com') { url.searchParams.set('title', `[${category}] ${description.trim().slice(0, 70)}`); url.searchParams.set('body', report); }
    window.open(url.href, '_blank', 'noopener,noreferrer');
    setMessage(url.hostname === 'github.com' ? 'Review and submit your report on GitHub.' : 'The feedback form is open. Copy your report into it.');
  };
  return <section className="feature-page feedback-page"><header className="feature-heading"><p className="eyebrow">Help improve the game</p><h1>Feedback</h1></header><label>Category<select value={category} onChange={event => setCategory(event.target.value)}>{FEEDBACK_CATEGORIES.map(value => <option key={value}>{value}</option>)}</select></label><label>Description<textarea value={description} onChange={event => setDescription(event.target.value)} rows={5} maxLength={5000} required /></label><label>Contact (optional)<input value={contact} maxLength={200} onChange={event => setContact(event.target.value)} autoComplete="off" /></label>{category.startsWith('Incorrect') && <label>Historical player (optional)<select value={playerId} onChange={event => setPlayerId(event.target.value)}><option value="">No player selected</option>{data.cards.map(card => <option key={card.id} value={card.id}>{card.handle} · {card.team_name} {card.year}</option>)}</select></label>}<label className="toggle-label"><input type="checkbox" checked={include} onChange={event => setInclude(event.target.checked)} />Include diagnostics</label>{include && <dl className="diagnostic-preview">{Object.entries(diagnostics).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>}<label>Report preview<textarea ref={preview} readOnly value={report} rows={8} /></label><div className="hero-actions"><button className="outline" disabled={!description.trim()} onClick={copy}>Copy Feedback Report</button>{destination && <button className="primary" disabled={!description.trim()} onClick={open}>Open feedback {new URL(destination).hostname === 'github.com' ? 'issue' : 'form'}</button>}</div><p className="feature-status" role="status">{message}</p></section>;
}
