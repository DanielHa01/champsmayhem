import { useEffect, useRef, useState } from 'react';
import { shareText } from '../engine/share.ts';
import { type GameData, type RunState } from '../engine/types.ts';
import { ResultExport, type ExportHandle } from './ResultExport.tsx';

const icons = {
  image: 'M3 3H21V21H3Z M3 17L9 11L13 15L16 12L21 17 M16 7a1 1 0 1 0 0 2a1 1 0 1 0 0-2',
  text: 'M4 5H20 M4 10H16 M4 15H20 M4 20H13',
  check: 'M4 12L10 18L20 6',
  share: 'M12 15V3 M6 9L12 3L18 9 M4 13V21H20V13',
};

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>;
}

export function Sharing({ run, data, onRestart }: { run: RunState; data: GameData; onRestart: () => void }) {
  const [status, setStatus] = useState('');
  const [fallback, setFallback] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<'image' | 'text' | null>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const exporter = useRef<ExportHandle>(null);
  const cached = useRef<Blob | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (fallback) {
      text.current?.focus();
      text.current?.select();
    }
  }, [fallback]);

  const resultImage = async () => {
    cached.current ??= await exporter.current!.image();
    return cached.current;
  };

  const act = async (action: 'image' | 'text' | 'share') => {
    if (busy) return;
    setBusy(true);
    setStatus('');
    setCopied(null);
    setFallback(false);
    try {
      if (action === 'text') {
        await navigator.clipboard.writeText(shareText(run, data));
        setCopied('text');
      } else if (action === 'image') {
        // Start the clipboard write during the click while the PNG renders.
        if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
          setStatus('This browser can’t copy images. Try copying the text.');
          return;
        }
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': resultImage() })]);
        setCopied('image');
      } else {
        const file = new File([await resultImage()], `champs-mayhem-${run.seed}.png`, { type: 'image/png' });
        const payload = { files: [file], text: shareText(run, data), title: 'Champs Mayhem' };
        if (navigator.canShare && !navigator.canShare(payload)) {
          setStatus('This browser can’t share both together. Paste the image into your post, then copy and paste the text.');
          return;
        }
        await navigator.share(payload);
        setStatus('Result shared.');
      }
    } catch (error) {
      if (action === 'text') {
        setFallback(true);
        setStatus('Select and copy your result below.');
      } else if (action === 'image') {
        setStatus('Couldn’t copy the image. Allow clipboard access and try again.');
      } else if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setStatus('Sharing failed. Paste the image into your post, then copy and paste the text.');
      }
    } finally {
      setBusy(false);
    }
  };

  const nativeShare = typeof navigator.share === 'function';
  return (
    <section className="result-actions" aria-label="Result actions">
      <ResultExport run={run} data={data} ref={exporter} />
      <div className="sharing-heading" hidden={nativeShare}>
        <p>To share on social media, copy and paste the image into your post, then do the same for the text.</p>
      </div>
      <div className="hero-actions col-end-[-1]">
        {(['image', 'text'] as const).map(kind => (
          <button key={kind} className="outline" aria-label={kind === 'image' ? 'Copy image' : 'Copy result'}
            title={kind === 'image' ? 'Copy image' : 'Copy result text'} onClick={() => void act(kind)} disabled={busy}>
            <span className="inline-flex items-center gap-2 align-middle">
              <Icon name={kind} />
              <span className="inline-flex min-w-[4ch] justify-center">{copied === kind ? <Icon name="check" /> : 'Copy'}</span>
            </span>
          </button>
        ))}
        {nativeShare && <button className="outline" onClick={() => void act('share')} disabled={busy}>
          <span className="inline-flex items-center gap-2 align-middle"><Icon name="share" />Share</span>
        </button>}
        <button className="primary" onClick={onRestart}>Play Again</button>
      </div>
      <p className={`copy-status ${status ? '' : 'sr-only'}`} role="status">
        {copied ? (copied === 'image' ? 'Image copied.' : 'Text copied.') : status}
      </p>
      {fallback && <label className="share-fallback">Your result<textarea ref={text} readOnly value={shareText(run, data)} rows={12} /></label>}
    </section>
  );
}
