import { useEffect, type RefObject, useState } from 'react';
import { cached, loadImage, imageLimits, PLAYER_PLACEHOLDER } from '../images.ts';

// Reuse decoded lower tiers while the requested URL is in flight.
export function useImage(source: string, loading: 'lazy' | 'eager', lower: string[], ref: RefObject<HTMLImageElement | null>) {
  const [result, setResult] = useState<{target: string; url: string}>();
  const fallback = lower.find(url => url !== source && cached(url));
  const url = cached(source) || (result?.target === source && result.url === source)
    ? source : fallback ?? (result?.target === source ? result.url : undefined);
  useEffect(() => {
    if (!ref.current || cached(source) || source === PLAYER_PLACEHOLDER) return;
    let active = true;
    let visible = loading === 'eager' || !window.IntersectionObserver;
    let inFlight = false;
    let complete = false;
    let retryDelay = 2000;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    function start() {
      if (!active || !visible || inFlight || complete || document.visibilityState === 'hidden' || navigator.onLine === false) return;
      clearTimeout(retryTimer);
      inFlight = true;
      // If a slow request outlives the display deadline, keep the stage occupied.
      deadline = setTimeout(() => {
        if (active) setResult({target: source, url: fallback ?? PLAYER_PLACEHOLDER});
      }, imageLimits.wait);
      void loadImage(source, 'critical').then(image => {
        clearTimeout(deadline);
        if (!active) return;
        inFlight = false;
        complete = !!image;
        setResult({target: source, url: image ? source : fallback ?? PLAYER_PLACEHOLDER});
        if (!image) {
          // Keep transient failures recoverable without repeatedly hammering a missing file.
          retryTimer = setTimeout(start, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 30000);
        }
      });
    }
    // Returning online, to the tab, or to the viewport is another chance to recover.
    window.addEventListener('online', start);
    window.addEventListener('focus', start);
    document.addEventListener('visibilitychange', start);
    const observer = window.IntersectionObserver
      ? new IntersectionObserver(entries => {
        visible = entries.some(entry => entry.isIntersecting);
        if (visible) start();
      }, { rootMargin: '80px' })
      : undefined;
    observer?.observe(ref.current);
    start();
    return () => {
      active = false;
      clearTimeout(deadline);
      clearTimeout(retryTimer);
      observer?.disconnect();
      window.removeEventListener('online', start);
      window.removeEventListener('focus', start);
      document.removeEventListener('visibilitychange', start);
    };
  }, [source, loading, fallback, ref]);
  return url;
}
