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
    let deadline: ReturnType<typeof setTimeout>;
    function start() {
      // If a slow request outlives the display deadline, keep the stage occupied.
      deadline = setTimeout(() => {
        if (active) setResult({target: source, url: fallback ?? PLAYER_PLACEHOLDER});
      }, imageLimits.wait);
      void loadImage(source, 'critical').then(image => {
        clearTimeout(deadline);
        if (active) setResult({target: source, url: image ? source : fallback ?? PLAYER_PLACEHOLDER});
      });
    }
    const cleanup = () => { active = false; clearTimeout(deadline); };
    if (loading === 'eager' || !window.IntersectionObserver) start();
    else {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer.disconnect();
          start();
        }
      }, { rootMargin: '80px' });
      observer.observe(ref.current);
      return () => { cleanup(); observer.disconnect(); };
    }
    return cleanup;
  }, [source, loading, fallback, ref]);
  return url;
}
