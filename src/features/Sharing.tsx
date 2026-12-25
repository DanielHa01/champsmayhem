import { useEffect, useRef, useState } from 'react';
import { shareText } from '../engine/share.ts';
import { type GameData, type RunState } from '../engine/types.ts';
import { ResultExport, type ExportHandle } from './ResultExport.tsx';
export function Sharing({ run, data, onRestart }: { run: RunState; data: GameData; onRestart: () => void }) {
  const [status, setStatus] = useState(''), [fallback, setFallback] = useState(false), [busy, setBusy] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null), exporter = useRef<ExportHandle>(null);
  const busyRef = useRef(false);
  const cached = useRef<Blob | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (fallback) { text.current?.focus(); text.current?.select(); } }, [fallback]);
  const copy = async () => { try { await navigator.clipboard.writeText(shareText(run, data)); setStatus('Result copied.'); } catch { setFallback(true); setStatus('Select and copy your result below.'); text.current?.focus(); text.current?.select(); } };
  const download = (blob: Blob) => { const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `champs-mayhem-${run.seed}.png`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  const image = async (native: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      const blob = cached.current ?? await exporter.current!.image(); cached.current = blob;
      if (!mounted.current) return;
      const file = new File([blob], `champs-mayhem-${run.seed}.png`, { type: 'image/png' });
      if (native && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], text: shareText(run, data), title: 'Champs Mayhem' }); setStatus('Result shared.'); }
        catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') setStatus('Sharing cancelled.');
          else { download(blob); setStatus('Image downloaded. Share the saved image.'); }
        }
      } else { download(blob); setStatus(native ? 'Image downloaded. Share the saved image.' : 'Image downloaded.'); }
    } catch (error) { if (mounted.current) setStatus(error instanceof Error ? error.message : 'Image export failed. Copy your result instead.'); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  return <section className="result-actions" aria-label="Result actions"><ResultExport run={run} data={data} ref={exporter} /><div className="sharing-heading"><h2>Keep this run</h2><p>Save your roster and results, or start again.</p></div><div className="hero-actions"><button className="outline" onClick={() => void image(false)} disabled={busy}>Download Image</button><button className="outline" onClick={copy}>Copy Result</button>{typeof navigator.share === 'function' && <button className="outline" onClick={() => void image(true)} disabled={busy}>Share</button>}<button className="primary" onClick={onRestart}>Play Again</button></div><p className={`copy-status ${status ? '' : 'sr-only'}`} role="status">{busy ? 'Preparing image…' : status}</p>{fallback && <label className="share-fallback">Your result<textarea ref={text} readOnly value={shareText(run, data)} rows={12} /></label>}</section>;
}
