import { cloneElement, memo, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { GameData, PlayerCard } from '../engine/types.ts';
import { portraitSource, prepare, speculate, whenReady } from '../images.ts';
import { collectible } from './Progression.tsx';
import { ExperienceContext } from './settings.ts';
import { autoPick, CARD_TIERS, collectibleCards, duplicateCount, EXCHANGE_COST, TIER_LABELS,
  type CardSelection, type CardTier, type Exchange, type Inventory } from './gacha.ts';
import './gacha.css';

const edition = { discover: 'Discovered', champions: 'Champion', mvp: 'MVP' } as const;
const WHEEL_PIXELS_PER_CARD = 150;
const WHEEL_IDLE_MS = 150;
const FOLLOW_MS = 58;
const SETTLE_MS = 76;
const MAX_TARGET_LAG = 2.1;
const MAX_WHEEL_DELTA_CARDS = 1.5;
const POSITION_EPSILON = .0001;
const modulo = (value: number, size: number) => ((value % size) + size) % size;
const CardPrint = memo(function CardPrint({ card, tier, copies }: { card: PlayerCard; tier: CardTier; copies: number }) {
  const print = collectible(card, edition[tier], copies);
  return cloneElement(print, undefined, print.props.children, copies === 0 && <span className="copy-count">×0</span>);
});

function CardCarousel({ cards, inventory, tier, selection, selected, disabled, onChange }: {
  cards: PlayerCard[]; inventory: Inventory; tier: CardTier; selection: CardSelection; selected: number;
  disabled: boolean; onChange: (id: string, delta: number) => void;
}) {
  const [currentPosition, setCurrentPosition] = useState(0);
  // Input reads the live positions, including between animation frames.
  const position = useRef({ currentPosition: 0, targetPosition: 0 });
  const navigation = useRef<{
    move: (delta: number) => void;
    focus: (cardIndex: number) => void;
    drag: (destination: number) => void;
    settle: () => void;
  } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; position: number; dragging: boolean } | null>(null);
  const suppressClick = useRef(0);
  const size = cards.length;
  const loop = size >= 7;
  const index = size ? (loop ? modulo(Math.round(currentPosition), size) : Math.max(0, Math.min(Math.round(currentPosition), size - 1))) : 0;
  const move = (delta: number) => navigation.current?.move(delta);

  useEffect(() => {
    const nearby = [-3, -2, -1, 0, 1, 2, 3].flatMap(offset => {
      const position = index + offset;
      const card = loop ? cards[modulo(position, size)] : cards[position];
      return card ? [portraitSource(card).source] : [];
    });
    return speculate(nearby);
  }, [cards, index, loop, size]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const motion = position.current;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let frame: number | undefined;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let lastFrame = 0, direction = 0;
    let scrolling = false;
    const bound = (value: number) => loop ? value : Math.max(0, Math.min(Math.max(0, size - 1), value));

    function tick(now: number) {
      frame = undefined;
      const deltaTime = Math.max(0, now - lastFrame);
      lastFrame = now;
      const alpha = media.matches ? 1 : 1 - Math.exp(-deltaTime / (scrolling ? FOLLOW_MS : SETTLE_MS));
      motion.currentPosition += (motion.targetPosition - motion.currentPosition) * alpha;
      if (Math.abs(motion.targetPosition - motion.currentPosition) < POSITION_EPSILON) motion.currentPosition = motion.targetPosition;
      setCurrentPosition(motion.currentPosition);
      if (motion.currentPosition !== motion.targetPosition) frame = requestAnimationFrame(tick);
    }
    function animate() {
      if (frame !== undefined) return;
      lastFrame = performance.now();
      frame = requestAnimationFrame(tick);
    }
    function interrupt() {
      clearTimeout(idle);
      scrolling = false;
      direction = 0;
    }
    function settle() {
      interrupt();
      motion.targetPosition = bound(Math.round(motion.targetPosition));
      animate();
    }
    navigation.current = {
      move(delta) {
        if (disabled || size < 2) return;
        interrupt();
        motion.targetPosition = bound(Math.round(motion.targetPosition) + delta);
        animate();
      },
      focus(cardIndex) {
        if (disabled || size < 2) return;
        interrupt();
        motion.targetPosition = loop ? cardIndex + Math.round((motion.currentPosition - cardIndex) / size) * size : cardIndex;
        animate();
      },
      drag(destination) {
        if (disabled || size < 2) return;
        interrupt();
        motion.targetPosition = bound(destination);
        // Follow the pointer directly, without a second easing layer.
        motion.currentPosition = motion.targetPosition;
        setCurrentPosition(motion.currentPosition);
      },
      settle,
    };

    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || disabled || size < 2) return;
      const raw = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!raw) return;
      event.preventDefault();
      const nextDirection = Math.sign(raw);
      // Reversals and interrupted snaps start at the actual visual position.
      if (!scrolling || direction !== nextDirection) motion.targetPosition = motion.currentPosition;
      scrolling = true;
      direction = nextDirection;
      const multiplier = event.deltaMode === 1 ? 50 : event.deltaMode === 2 ? WHEEL_PIXELS_PER_CARD : 1;
      const delta = Math.max(-MAX_WHEEL_DELTA_CARDS, Math.min(MAX_WHEEL_DELTA_CARDS, raw * multiplier / WHEEL_PIXELS_PER_CARD));
      motion.targetPosition = bound(Math.max(motion.currentPosition - MAX_TARGET_LAG,
        Math.min(motion.currentPosition + MAX_TARGET_LAG, motion.targetPosition + delta)));
      clearTimeout(idle);
      idle = setTimeout(settle, WHEEL_IDLE_MS);
      animate();
    };
    const reduce = () => { if (media.matches) animate(); };
    motion.targetPosition = bound(Math.round(motion.targetPosition));
    if (motion.currentPosition !== motion.targetPosition) animate();
    element.addEventListener('wheel', wheel, { passive: false });
    media.addEventListener('change', reduce);
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      clearTimeout(idle);
      element.removeEventListener('wheel', wheel);
      media.removeEventListener('change', reduce);
      navigation.current = null;
      gesture.current = null;
      delete element.dataset.dragging;
    };
  }, [disabled, loop, size]);

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || size < 2 || !event.isPrimary || event.button !== 0 || (event.target as HTMLElement).closest('button:not(.gacha-focus-card), input')) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, position: position.current.currentPosition, dragging: false };
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = gesture.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.dragging) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) { gesture.current = null; return; }
      if (Math.abs(dx) < 6) return;
      drag.dragging = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.dataset.dragging = 'true';
    }
    navigation.current?.drag(drag.position - dx / WHEEL_PIXELS_PER_CARD);
  }
  function finishDrag(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const drag = gesture.current;
    if (!drag || drag.id !== event.pointerId) return;
    gesture.current = null;
    delete event.currentTarget.dataset.dragging;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!drag.dragging) return;
    // Suppress only the synthetic click after a drag, never navigation input.
    suppressClick.current = performance.now() + 400;
    if (cancelled) navigation.current?.drag(position.current.currentPosition);
    navigation.current?.settle();
  }

  return <div className="gacha-carousel">
    <div className="gacha-carousel-navigation">
      <button className="outline gacha-arrow" aria-label="Previous card" disabled={disabled || size < 2 || (!loop && index === 0)} onClick={() => move(-1)}>←</button>
      <p className="gacha-position" role="status" aria-live="polite" aria-atomic="true">{size ? index + 1 : 0} / {size}</p>
      <button className="outline gacha-arrow" aria-label="Next card" disabled={disabled || size < 2 || (!loop && index === size - 1)} onClick={() => move(1)}>→</button>
    </div>
    <div ref={stage} className="gacha-card-grid" role="region" aria-roledescription="carousel" tabIndex={0}
      aria-label={`${TIER_LABELS[tier]} cards`} aria-busy={disabled} aria-describedby="gacha-carousel-help"
      onKeyDown={event => {
        if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        event.currentTarget.focus();
        move(event.key === 'ArrowRight' ? 1 : -1);
      }}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={event => finishDrag(event)}
      onPointerCancel={event => finishDrag(event, true)} onLostPointerCapture={event => {
        // Touch starts with implicit capture on the portrait; transferring it to
        // the stage must not cancel the gesture when the child's capture ends.
        if (event.target === event.currentTarget) finishDrag(event, true);
      }}
      onDragStart={event => event.preventDefault()}>
      <p id="gacha-carousel-help" className="sr-only">Use left and right arrow keys, drag, swipe or scroll to browse your owned cards. Manual selection can use every copy. Auto-pick keeps one copy of each card.</p>
      {cards.map((card, cardIndex) => {
        let offset = cardIndex - index;
        if (loop) offset = modulo(offset + Math.floor(size / 2), size) - Math.floor(size / 2);
        let visualOffset = cardIndex - currentPosition;
        if (loop) visualOffset = modulo(visualOffset + size / 2, size) - size / 2;
        const distance = Math.abs(visualOffset);
        const copies = inventory[card.id][tier];
        const count = selection[card.id] ?? 0;
        const name = `${card.handle} ${card.team_name} ${card.year}`;
        return <article className={`gacha-card ${count ? 'selected' : ''}`} key={card.id} data-card-id={card.id}
          data-offset={offset} aria-hidden={Math.abs(offset) > 2 || undefined} inert={Math.abs(offset) > 2 || undefined}
          style={{ '--offset': visualOffset, '--distance': Math.min(3, distance), zIndex: Math.round((size - distance) * 100), visibility: distance >= 3 ? 'hidden' : undefined } as CSSProperties}
          onClick={event => {
            if (offset && performance.now() >= suppressClick.current && !(event.target as HTMLElement).closest('button')) navigation.current?.focus(cardIndex);
          }}>
          <CardPrint card={card} tier={tier} copies={copies - count} />
          {offset !== 0 && <button className="gacha-focus-card" tabIndex={-1} aria-label={`Focus ${name}`} disabled={disabled}
            onClick={() => { if (performance.now() >= suppressClick.current) navigation.current?.focus(cardIndex); }} />}
          <div className="gacha-quantity" role="group" aria-label={`Select copies of ${name}`}>
            <button className="outline" tabIndex={offset === 0 ? 0 : -1} aria-label={`Remove one ${name}`} disabled={!count || disabled} onClick={() => onChange(card.id, -1)}>−</button>
            <output aria-label={`Selected copies of ${name}`}>{count}</output>
            <button className="outline" tabIndex={offset === 0 ? 0 : -1} aria-label={`Add one ${name}`} disabled={count >= copies || selected >= EXCHANGE_COST || disabled} onClick={() => onChange(card.id, 1)}>+</button>
          </div>
        </article>;
      })}
      {!size && <p className="feature-empty">No owned cards in this tier.</p>}
    </div>
  </div>;
}

function CardBack() {
  return <div className="gacha-card-back" aria-hidden="true">
    <div className="gacha-back-frame"><svg viewBox="0 0 40 40"><path d="M2 5h11l7 13 7-13h11L25 35H15z" fill="currentColor" /><path d="M14 5h12l-6 11z" fill="var(--cream)" /></svg>
      <span>Champs<br /><b>Mayhem</b></span></div>
    <span className="gacha-back-edition">Champions 2021—2026</span>
  </div>;
}

type RevealSnapshot = { exchange: Exchange; copies: number; previousCopies: number; animate?: boolean };
function RewardReveal({ data, snapshot, onContinue }: { data: GameData; snapshot: RevealSnapshot; onContinue: () => void }) {
  const { settings } = useContext(ExperienceContext);
  const { exchange, copies, previousCopies, animate = true } = snapshot;
  const [phase, setPhase] = useState(() => !animate || matchMedia('(prefers-reduced-motion: reduce)').matches || settings.speed === 'instant' ? 'reward' : 'absorption');
  const dialog = useRef<HTMLDialogElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const skip = useRef(false);
  const card = data.cardById.get(exchange.received)!;

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const fallback = element?.closest('.gacha-page')?.querySelector<HTMLElement>('.gacha-card-grid');
    element?.showModal();
    return () => {
      element?.close();
      if (previous?.isConnected && previous !== document.body && !previous.matches(':disabled')) previous.focus();
      else if (fallback?.isConnected) fallback.focus();
    };
  }, []);

  useEffect(() => {
    const url = portraitSource(card).source;
    void prepare([url], 'critical');
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    if (!animate || media.matches || settings.speed === 'instant') return;
    let ready: (() => void) | undefined;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const advance = (next: string) => { if (!skip.current) setPhase(next); };
    timers.push(setTimeout(() => advance('mystery'), 800));
    timers.push(setTimeout(() => {
      ready = whenReady([url], () => {
        advance('reveal');
        timers.push(setTimeout(() => advance('reward'), 800));
      }, 700);
    }, 2000));
    const reduce = () => { if (media.matches) { skip.current = true; setPhase('reward'); } };
    media.addEventListener('change', reduce);
    return () => { timers.forEach(clearTimeout); ready?.(); media.removeEventListener('change', reduce); };
  }, [animate, card, settings.speed]);

  useEffect(() => { if (phase === 'reward') continueButton.current?.focus(); }, [phase]);
  const done = phase === 'reward';
  return <dialog ref={dialog} className="gacha-reveal" data-tier={exchange.tier} data-phase={phase} data-new-card={previousCopies === 0} aria-labelledby="gacha-reveal-title"
    onCancel={event => { event.preventDefault(); if (done) onContinue(); else { skip.current = true; setPhase('reward'); } }}>
    <div className="gacha-reveal-atmosphere" aria-hidden="true"><i /><i /><i /></div>
    <div className="gacha-new-fireworks" aria-hidden="true">
      <div className="gacha-celebration-rays" />
      <div className="gacha-celebration-waves"><i /><i /></div>
      {Array.from({ length: 7 }, (_, burst) => <span className="gacha-firework" key={burst} style={{ '--burst': burst } as CSSProperties}>
        {Array.from({ length: 24 }, (_, ray) => <i key={ray} style={{ '--angle': `${ray * 15}deg` } as CSSProperties} />)}
      </span>)}
      <div className="gacha-celebration-sparks">{Array.from({ length: 36 }, (_, index) => <i key={index} style={{
        '--spark-x': `${(index * 37 + 11) % 100}%`, '--spark-top': `${index * 13 % 38}%`,
        '--spark-drift': `${(index % 5 - 2) * 36}px`, '--spark-turn': `${index * 47}deg`, '--spark-delay': `${index % 8 * 40}ms`,
      } as CSSProperties} />)}</div>
    </div>
    <header className="gacha-reveal-heading">
      <p className="eyebrow">{TIER_LABELS[exchange.tier]} exchange</p>
      <h2 id="gacha-reveal-title">{done ? 'Your next champion.' : 'Something extraordinary.'}</h2>
    </header>
    <div className="gacha-reveal-stage">
      <div className="gacha-absorption" aria-hidden="true">{Array.from({ length: EXCHANGE_COST }, (_, index) =>
        <div className="gacha-mini-card" key={index} style={{ '--i': index, '--angle': `${index * 36}deg` } as CSSProperties}><CardBack /></div>)}</div>
      <div className="gacha-energy-ring" aria-hidden="true" />
      <div className="gacha-mystery-card">
        <div className="gacha-reveal-back"><CardBack /></div>
        <div className="gacha-reveal-front" aria-hidden={!done && phase !== 'reveal'}>
          <CardPrint card={card} tier={exchange.tier} copies={copies} />
        </div>
      </div>
      <div className="gacha-reveal-burst" aria-hidden="true">{Array.from({ length: 12 }, (_, index) => <i key={index} style={{ '--angle': `${index * 30}deg` } as CSSProperties} />)}</div>
      <div className="gacha-new-card-effect" aria-hidden="true">
        <div className="gacha-new-card-aura" />
        <div className="gacha-new-card-frame" />
        {Array.from({ length: 24 }, (_, index) => <i key={index} style={{ '--angle': `${index * 15 + 7.5}deg` } as CSSProperties} />)}
      </div>
    </div>
    <div className="gacha-reveal-details" aria-hidden={!done}>
      <p className="gacha-reward-kind">{previousCopies === 0 ? 'New Card' : '+1 Duplicate'}</p>
      <h3>{card.handle} <span>· {card.year}</span></h3>
      <p>{TIER_LABELS[exchange.tier]}</p>
      <button ref={continueButton} className="primary" tabIndex={done ? 0 : -1} disabled={!done} onClick={onContinue}>Continue</button>
    </div>
    {!done && <button className="text-button gacha-skip" autoFocus onClick={() => { skip.current = true; setPhase('reward'); }}>Skip Animation</button>}
    <p className="sr-only" role="status" aria-live="polite">{done ? `${card.handle}, ${TIER_LABELS[exchange.tier]}. ${previousCopies === 0 ? 'New Card' : '+1 Duplicate'}. Saved to your collection.` : 'Your exchange is saved. Opening your mystery card.'}</p>
  </dialog>;
}

export function Gacha({ data, inventory, lastReward, error, onExchange, onCollection }: {
  data: GameData;
  inventory: Inventory;
  lastReward?: Exchange;
  error: string | null;
  onExchange: (tier: CardTier, selection: CardSelection) => Promise<void>;
  onCollection: () => void;
}) {
  const [tier, setTier] = useState<CardTier>('discover');
  const [selection, setSelection] = useState<CardSelection>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [opening, setOpening] = useState<{ previous?: Exchange; before: Inventory } | null>(null);
  const [replay, setReplay] = useState<RevealSnapshot | null>(null);
  const pending = useRef(false);
  const selected = Object.values(selection).reduce((sum, count) => sum + count, 0);
  const duplicates = duplicateCount(inventory, tier);
  const cards = useMemo(() => collectibleCards(data).filter(card => inventory[card.id][tier] > 0), [data, inventory, tier]);
  const valid = selected === EXCHANGE_COST && Object.entries(selection).every(([id, count]) => Number.isSafeInteger(count) && count > 0 && count <= (inventory[id]?.[tier] ?? 0));
  const reward = lastReward && data.cardById.get(lastReward.received);
  const reveal = opening && lastReward && lastReward !== opening.previous ? {
    exchange: lastReward, copies: inventory[lastReward.received][lastReward.tier], previousCopies: opening.before[lastReward.received][lastReward.tier],
  } : replay;
  const locked = busy || !!opening || !!replay || !!error;

  function change(id: string, delta: number) {
    if (locked) return;
    setSelection(current => {
      const total = Object.values(current).reduce((sum, count) => sum + count, 0);
      const next = Math.max(0, Math.min((current[id] ?? 0) + delta, inventory[id][tier], EXCHANGE_COST - total + (current[id] ?? 0)));
      const updated = { ...current };
      if (next) updated[id] = next;
      else delete updated[id];
      return updated;
    });
    setNotice('');
  }
  async function roll() {
    if (pending.current || !valid || locked) return;
    pending.current = true;
    setBusy(true);
    setNotice('');
    const before = inventory;
    try {
      await onExchange(tier, selection);
      setSelection({});
      setOpening({ previous: lastReward, before });
      setNotice('');
    } catch (reason) { setNotice(`${reason instanceof Error ? reason.message : 'Exchange could not be saved.'} No cards were spent.`); }
    finally { pending.current = false; setBusy(false); }
  }
  function closeReveal() {
    setOpening(null);
    setReplay(null);
  }

  return <section className="feature-page gacha-page" data-tier={tier} aria-labelledby="gacha-title">
    <header className="feature-heading"><h1 id="gacha-title">GACHA <span>EXCHANGE.</span></h1></header>
    {error && <p className="notice error" role="alert">{error} Exchanges are unavailable until the saved data can be read.</p>}
    <div className="category-filters gacha-tiers" role="group" aria-label="Exchange tier">
      {CARD_TIERS.map(value => <button key={value} className="outline" data-tier={value} aria-pressed={tier === value} disabled={locked}
        onClick={() => { setTier(value); setSelection({}); setNotice(''); }}>
        {TIER_LABELS[value]} <span>{duplicateCount(inventory, value)} duplicates</span>
      </button>)}
    </div>
    <div className="gacha-layout">
      <div className="gacha-picker">
        <div className="gacha-picker-heading"><h2>Choose your cards</h2></div>
        <CardCarousel key={tier} cards={cards} inventory={inventory} tier={tier} selection={selection} selected={selected} disabled={locked} onChange={change} />
        {!cards.length && <p className="gacha-empty-note">No {TIER_LABELS[tier]} cards owned yet.</p>}
      </div>
      <aside className="gacha-exchange" aria-label="Your exchange">
        <div className="gacha-selection-heading"><h2>{TIER_LABELS[tier]}</h2>
          <p className="gacha-counter sr-only" role="status" aria-live="polite">{selected}<span> / {EXCHANGE_COST}<span className="sr-only"> selected</span></span></p>
        </div>
        <progress className="sr-only" aria-label="Selected exchange cards" value={selected} max={EXCHANGE_COST} />
        <div className="gacha-segments" aria-hidden="true" style={{ '--progress': `${selected / EXCHANGE_COST * 100}%` } as CSSProperties}>
          <div className="gacha-progress-fill" />
          {Array.from({ length: EXCHANGE_COST }, (_, index) => <span key={index} data-filled={index < selected}><i /><i /><i /></span>)}
        </div>
        <div className="gacha-selected-chips" aria-label="Selected players">
          {!selected && <p className="sr-only">Select 10 cards of this tier.</p>}
          {Object.entries(selection).map(([id, count]) => <button key={id} className="gacha-chip" disabled={locked}
            aria-label={`Remove all ${data.cardById.get(id)!.handle} ${data.cardById.get(id)!.year} selected copies`} onClick={() => change(id, -count)}>
            {data.cardById.get(id)!.handle} <span>×{count}</span><span aria-hidden="true">×</span>
          </button>)}
        </div>
        <div className="gacha-actions">
          <button className="primary" disabled={!valid || locked} onClick={() => void roll()}>
            <svg className="gacha-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" focusable="false"><path d="M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4" /></svg>
            <span>{busy ? 'Saving…' : 'Exchange'}<span className="sr-only"> {EXCHANGE_COST} cards</span></span>
          </button>
          <button className="outline" disabled={duplicates < EXCHANGE_COST || locked} onClick={() => { setSelection(autoPick(inventory, tier)); setNotice(''); }}>
            <svg className="gacha-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" focusable="false"><path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5zM20 2v4m-2-2h4" /></svg>
            Auto-pick
          </button>
          <button className="text-button" disabled={!selected || locked} onClick={() => setSelection({})}>
            <svg className="gacha-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18" /></svg>
            <span>Clear<span className="sr-only"> selection</span></span>
          </button>
        </div>
        <p className="gacha-notice" role="status" aria-live="polite">{notice}</p>
      </aside>
    </div>
    {reward && lastReward && <section className="gacha-reward" aria-labelledby="gacha-reward-title">
      <div><p className="eyebrow">Latest exchange · {TIER_LABELS[lastReward.tier]}</p><h3 id="gacha-reward-title">{reward.handle} · {reward.year}</h3></div>
      <button className="text-button" disabled={locked} onClick={() => setReplay({ exchange: lastReward, copies: inventory[reward.id][lastReward.tier], previousCopies: inventory[reward.id][lastReward.tier] - 1 + (lastReward.spent[reward.id] ?? 0), animate: false })}>View reward</button>
      <button className="text-button" disabled={locked} onClick={onCollection}>View Hall of Fame</button>
    </section>}
    {reveal && <FrozenRewardReveal data={data} snapshot={reveal} onContinue={closeReveal} />}
  </section>;
}

// Freeze the saved result and ownership at opening, including across storage events.
function FrozenRewardReveal({ data, snapshot, onContinue }: { data: GameData; snapshot: RevealSnapshot; onContinue: () => void }) {
  const [saved] = useState(snapshot);
  return <RewardReveal data={data} snapshot={saved} onContinue={onContinue} />;
}
