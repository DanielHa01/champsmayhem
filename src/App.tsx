import { Dashboard, StreakButton, useDailyStats } from './features/StatsDashboard.tsx';
import { useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { ENGINE_VERSION, SLOTS, type CompleteRoster, type GameData, type PlayerCard, type PlayedSeries, type Roster, type RunState, type Slot, type Stage } from './engine/types.ts';
import { canReroll, getLegalSlots, unavailableReason } from './engine/draft.ts';
import { commentaryForMap, playbackDelay } from './engine/commentary.ts';
import { commitRun, createRun, pickCount, prepareOpponentAction, prepareSeriesAction, reduceRun, totalRounds, type RunAction } from './engine/state.ts';
import { SAVE_KEY } from './engine/save.ts';
import { teamPower } from './engine/power.ts';
import { BANDS } from './engine/opponent.ts';
import { DebugContext, portraitSource, PlayerDraftCard, PlayerListItem, PlayerRosterCard, PlayerSlotCard, RoleIcon, TeamStrength } from './components/Players.tsx';
import { JourneyMapCard, MapPreview, MapScoreCard } from './components/Maps.tsx';
import { teamLogos, artwork, rosterImages, prepare, speculate, whenReady } from './images.ts';
import { DEFAULT_SETTINGS, ExperienceContext, parseSettings, SETTINGS_KEY, speedDelay, type Settings } from './features/settings.ts';
import { SettingsPanel, SpeedControl, Tutorial } from './features/Experience.tsx';
import { audio } from './features/audio.ts';
import { updateProgress } from './features/storage.ts';
import { Sharing } from './features/Sharing.tsx';
import { Feedback } from './features/Feedback.tsx';
import { Achievements, HallOfFame } from './features/Progression.tsx';
import { RunArchive } from './features/RunArchive.tsx';
import { Gacha } from './features/Gacha.tsx';
import { collectionInventory } from './features/gacha.ts';
import { useGacha } from './features/useGacha.ts';
import { ACHIEVEMENTS } from './features/achievements.ts';
import { addCompletedRun, emptyProgress, importProgress, readLocalProgress, PROGRESS_KEY, rebuildProgress, runId, type ArchivedRun, type ProgressStore } from './features/progression.ts';

const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const stageName: Record<Stage, string> = { group: 'Group stage', qf: 'Quarterfinal', sf: 'Semifinal', final: 'Grand Final' };
type Page = 'stats' | 'home' | 'game' | 'help' | 'credits' | 'settings' | 'achievements' | 'collection' | 'gacha' | 'archive' | 'feedback';

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

function Mark({ small = false }: { small?: boolean }) {
  return <svg className={small ? 'brand-mark small' : 'brand-mark'} viewBox="0 0 40 40" aria-hidden="true"><path d="M2 5h11l7 13 7-13h11L25 35H15z" fill="currentColor" /><path d="M14 5h12l-6 11z" fill="var(--color-bone)" /></svg>;
}
function Trophy({ small = false }: { small?: boolean }) {
  return <svg className={small ? 'trophy small-trophy' : 'trophy'} viewBox="0 0 420 440" aria-hidden="true">
    <defs><linearGradient id="metal" x1="0" x2="1"><stop stopColor="var(--color-bone)" /><stop offset=".48" stopColor="var(--color-muted)" /><stop offset=".49" stopColor="var(--color-bone)" /><stop offset="1" stopColor="var(--color-line)" /></linearGradient><linearGradient id="coral" x1="0" x2="1" y2="1"><stop stopColor="var(--color-coral)" /><stop offset="1" stopColor="var(--color-rival)" /></linearGradient></defs>
    <path d="M92 97H42l17 88 74 44M328 97h50l-17 88-74 44" fill="none" stroke="var(--color-muted)" strokeWidth="14" />
    <path d="m92 65 38 146 62 66v66l-51 29v20h138v-20l-51-29v-66l62-66 38-146z" fill="url(#metal)" />
    <path d="m210 65 0 278 51 29v20h18v-20l-51-29v-66l62-66 38-146z" fill="var(--color-surface)" opacity=".45" />
    <path d="m112 65 98 148 98-148-25 144-73 68-73-68z" fill="url(#coral)" />
    <path d="m151 66 59 89 59-89z" fill="var(--color-bg)" />
    <path d="M128 393h164v20H128z" fill="var(--color-line)" /><path d="M144 393h132v5H144z" fill="var(--color-muted)" />
    <path d="M210 32v-14M186 39l-7-12M234 39l7-12" stroke="var(--color-gold)" strokeWidth="3" />
  </svg>;
}
function Pill({ children, coral = false }: { children: ReactNode; coral?: boolean }) { return <span className={`pill ${coral ? 'coral' : ''}`}>{children}</span>; }

function RosterStrip({ roster, data, mvpCardId }: { roster: Roster; data: GameData; mvpCardId?: string | null }) {
  return <div className="roster-strip">{SLOTS.map(slot => <PlayerSlotCard key={roster[slot] ?? slot} slot={slot} card={data.cardById.get(roster[slot] ?? '')} mvp={roster[slot] === mvpCardId} />)}</div>;
}
function RosterTable({ roster, data, label }: { roster: CompleteRoster; data: GameData; label: string }) {
  return <section className="roster-table" aria-label={label}>{SLOTS.map(slot => <PlayerRosterCard key={roster[slot]} card={data.cardById.get(roster[slot])!} slot={slot} variant="review" />)}</section>;
}
function Home({ data, run, onPlay, onHelp }: { data: GameData; run: RunState | null; onPlay: () => void; onHelp: () => void }) {
  return <>
    <section className="hero">
      <div className="hero-copy"><p className="eyebrow"><span className="short-line" />Your cross-era Champions draft</p><h1>BUILD A TEAM.<br />BREAK THE<br /><span>BRACKET.</span></h1><p>Draft five Champions players from 2021–2026 and play for the trophy.</p><div className="hero-actions"><button className="primary large" onClick={onPlay}>{run ? 'Resume' : 'Play'}<span className="button-notch" /></button><button className="text-button" onClick={onHelp}>How to Play <span className="circle-info">i</span></button></div><div className="hero-meta"><span>Free to play</span><span>2–5 min per run</span></div></div>
      <div className="hero-art"><div className="art-label">The objective <span>Win Champions</span></div><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="art-cross cross-one">+</div><div className="art-cross cross-two">+</div><div className="trophy-glow" /><Trophy /><div className="art-stamp"><span>Champions editions</span><strong>2021—2026</strong></div><div className="hero-role-row">{SLOTS.map(slot => <span key={slot} title={title(slot)}><RoleIcon slot={slot} /><span>{title(slot)}</span></span>)}</div><p className="art-caption">Five roles. <span>One trophy.</span></p></div>
    </section>
    <div className="home-bottom"><span><strong>{data.cards.filter(c => c.draft_eligible).length}</strong> player cards <span className="separator">/</span> <strong>{data.team_versions.length}</strong> historical teams</span><span>Draft your five. Make your run.</span></div>
  </>;
}
function TeamOffer({ id, data, run, onOpen }: { id: string; data: GameData; run: RunState; onOpen: () => void }) {
  const team = data.teamById.get(id)!;
  const cards = team.player_card_ids.map(cardId => data.cardById.get(cardId)!);
  const eligible = cards.filter(c => getLegalSlots(c, run.roster, data).length).length;
  const initials = team.name.replace(/[^a-zA-Z0-9 ]/g, '').split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
  const logo = (teamLogos as Partial<Record<string, string>>)[team.id];
  return <article className="team-offer" role="button" tabIndex={0} onClick={onOpen} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(); } }} aria-label={`Choose ${team.name} ${team.year}`}><div className="team-top">{logo ? <img className="team-logo" src={logo} alt="" width={64} height={56} /> : <span className="team-initials" aria-hidden="true">{initials}</span>}<Pill><span>Champions</span><strong>{team.year}</strong></Pill></div><div className="team-offer-identity"><h2>{team.name}</h2><p className="team-subtitle"><span className="availability-dot" aria-hidden="true" />{eligible} available</p></div><div className="team-player-list">{cards.map(c => {
    const legal = getLegalSlots(c, run.roster, data);
    return <PlayerListItem key={c.id} card={c} unavailable={legal.length ? undefined : unavailableReason(c, run.roster, data)} />;
  })}</div></article>;
}
function TeamOfferSkeleton({ id, data }: { id: string; data: GameData }) {
  const team = data.teamById.get(id)!;
  return <article className="team-offer-skeleton" aria-hidden="true">
    <div className="team-top"><span className="team-logo skeleton-block" /><Pill><span className="skeleton-block">Champions</span><strong className="skeleton-block">0000</strong></Pill></div>
    <div className="team-offer-identity"><h2><span className="skeleton-block">{team.name}</span></h2>
    <p className="team-subtitle"><span className="skeleton-block">0 available</span></p></div>
    <div className="team-player-list">{team.player_card_ids.map(id => <div key={id} className="player-card player-card--list preview-player" data-density="list">
      <span className="player-portrait-stage skeleton-block" /><span className="skeleton-role skeleton-block" />
      <span className="preview-identity"><strong className="skeleton-block">{data.cardById.get(id)!.handle}</strong><span className="skeleton-block">{title(data.cardById.get(id)!.primary_role)}</span></span>
    </div>)}</div>
  </article>;
}
function offerImages(offers: string[], data: GameData) {
  return offers.flatMap(id => [
    teamLogos[id],
    ...data.teamById.get(id)!.player_card_ids.map(key => portraitSource(data.cardById.get(key)!, 'thumbnail').source),
  ]);
}

function Draft({ run, data, dispatch }: { run: RunState; data: GameData; dispatch: (action: RunAction) => void }) {
  const teamId = run.selectedTeamId ?? null;
  const [rolling, setRolling] = useState(!teamId);
  const isRolling = rolling;
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const pickerRef = useRef<HTMLHeadingElement>(null);
  const offersRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (teamId) pickerRef.current?.focus(); }, [teamId]);
  useEffect(() => {
    const sources = offerImages(run.offers, data);
    if (!isRolling) {
      if (!teamId) void prepare(sources, 'critical');
      return;
    }
    return whenReady(sources, () => setRolling(false), undefined, 1200);
  }, [isRolling, data, run.offers, teamId]);
  useEffect(() => {
    if (isRolling) return;
    const teams = teamId ? [teamId] : run.offers;
    const selectable = teams.flatMap(id => data.teamById.get(id)!.player_card_ids)
      .map(key => data.cardById.get(key)!)
      .filter(card => getLegalSlots(card, run.roster, data).length)
      .map(card => portraitSource(card).source);
    if (teamId) void prepare(selectable, 'critical');
    else return speculate(selectable);
  }, [isRolling, teamId, data, run.offers, run.roster]);
  useEffect(() => {
    if (!isRolling && !teamId) offersRef.current?.querySelector<HTMLElement>('[role="button"]')?.focus();
  }, [isRolling, teamId]);
  const chooseCard = (card: PlayerCard) => {
    void prepare([portraitSource(card).source, teamLogos[card.team_version_id]], 'critical');
    setSelected(card.id);
    const slots = getLegalSlots(card, run.roster, data);
    setSelectedSlot(slots[0] ?? null);
  };
  const card = selected ? data.cardById.get(selected)! : null;
  return <div className="draft-screen">
    <div className="section-heading"><div><p className="eyebrow">THE DRAFT / PICK {pickCount(run.roster) + 1} OF 5</p><h1>Draft <span>Your Team.</span></h1></div><div className="reroll-control"><button className="outline" disabled={isRolling || !!teamId || !canReroll(run.roster, data, run.offers) || run.rerolls === 0} onClick={() => { dispatch({ type: 'REROLL', offersKey: run.offers.join('|') }); setSelected(null); }}><span aria-hidden="true">⟳</span> Reroll <b>{run.rerolls}/3</b></button></div></div>
    <div className="mobile-roster-summary" aria-label="Current draft roster">{SLOTS.map(slot => <span key={slot}><RoleIcon slot={slot} /><span>{run.roster[slot] ? data.cardById.get(run.roster[slot]!)!.handle : title(slot)}</span></span>)}</div>
    <div className="draft-workspace"><div className="draft-choices">{teamId ? <section className="picker-panel"><div className="picker-heading"><div><p className="tiny-label">Choose your player</p><h2 tabIndex={-1} ref={pickerRef}>{data.teamById.get(teamId)!.name} <span className="muted">/ {data.teamById.get(teamId)!.year}</span></h2></div><Pill>LOCKED</Pill></div><div className="picker-players">{data.teamById.get(teamId)!.player_card_ids.map(id => data.cardById.get(id)!).filter(c => getLegalSlots(c, run.roster, data).length).map(c => <PlayerDraftCard key={c.id} card={c} selected={selected === c.id} onSelect={() => chooseCard(c)} />)}</div>
      {card && <div className="pick-confirmation"><div><span className="tiny-label">Assign {card.handle} to</span><fieldset><legend className="sr-only">Choose assigned slot for {card.handle}</legend>{getLegalSlots(card, run.roster, data).map(slot => <label key={slot} className={`slot-choice ${selectedSlot === slot ? 'chosen' : ''}`}><input type="radio" name="slot" value={slot} checked={selectedSlot === slot} onChange={() => setSelectedSlot(slot)} /><RoleIcon slot={slot} />{title(slot)}</label>)}</fieldset>{!selectedSlot && <p className="choice-hint">Choose one role before locking your pick.</p>}</div><button className="primary" disabled={!selectedSlot} onClick={() => { if (selectedSlot) dispatch({ type: 'PICK', cardId: card.id, slot: selectedSlot, pick: pickCount(run.roster) }); setSelected(null); setSelectedSlot(null); }}>Lock {card.handle}</button></div>}
    </section> : isRolling ? <div className="team-grid rolling-teams" role="status" aria-label="Rolling teams" aria-busy="true"><span className="sr-only">Revealing your next historical teams…</span>{run.offers.map(id => <TeamOfferSkeleton key={id} id={id} data={data} />)}</div> : <div className="team-grid revealed-teams" ref={offersRef}>{run.offers.map(id => <TeamOffer key={id} id={id} data={data} run={run} onOpen={() => { dispatch({ type: 'CHOOSE_TEAM', teamId: id }); setSelected(null); setSelectedSlot(null); }} />)}</div>}</div>
    <aside className="draft-roster"><div className="roster-heading"><div><h2>Your team</h2><p>Each pick locks one role.</p></div><span className="muted">{pickCount(run.roster)}/5</span></div><RosterStrip roster={run.roster} data={data} /></aside></div>
  </div>;
}
function Review({ run, data, dispatch }: { run: RunState; data: GameData; dispatch: (action: RunAction) => void }) {
  return <div className="review-screen">
    <div className="section-heading"><div><p className="eyebrow">Roster complete</p><h1>Your <span>Team.</span></h1></div><span className="review-lock"><span aria-hidden="true">✓</span> Five roles locked</span></div>
    <div className="review-layout">
      <div><RosterTable roster={run.roster as CompleteRoster} data={data} label="Your locked roster" /><TeamStrength roster={run.roster} data={data} /></div>
      <aside className="run-preview"><div className="review-destination"><span className="tiny-label">Next stop</span><h2>Champions</h2></div><div className="review-rerolls"><span>Rerolls used</span><b>{3 - run.rerolls}/3</b></div><div className="review-start-actions"><button className="primary" onClick={() => dispatch({ type: 'START_TOURNAMENT', autoPlay: false })}>Start Champions</button><button className="outline" onClick={() => dispatch({ type: 'START_TOURNAMENT', autoPlay: true })}>Auto play</button></div></aside>
    </div>
  </div>;
}

function publicMaps(series: PlayedSeries, revealed: number) {
  let remaining = revealed;
  return series.maps.flatMap((map, index) => {
    if (remaining < 0) return [];
    const count = Math.min(remaining, map.events.length);
    remaining -= map.events.length;
    if (count === 0 && index > 0) return [];
    const score = count ? map.events[count - 1].score : [0, 0];
    return [{ map, index, count, score, complete: count === map.events.length }];
  });
}
function BroadcastRoster({ roster, data, label, variant = 'simulation' }: { roster: CompleteRoster; data: GameData; label: string; variant?: 'simulation' | 'journey' }) {
  return <section className="broadcast-roster" aria-label={label}>{SLOTS.map(slot => <PlayerRosterCard key={roster[slot]} card={data.cardById.get(roster[slot])!} slot={slot} variant={variant} />)}</section>;
}

function TournamentProgress({ run, stage }: { run: RunState; stage: Stage }) {
  const completed = [...run.history, ...(run.currentSeries && run.revealed === totalRounds(run.currentSeries) ? [run.currentSeries] : [])];
  const stages: Stage[] = ['group', 'qf', 'sf', 'final'];
  return <nav className="stage-ladder" aria-label="Tournament progress">{stages.map((item, i) => {
    const results = completed.filter(series => series.stage === item);
    const active = stage === item;
    const upcoming = stages.indexOf(stage) < i;
    return <div key={item} aria-current={active ? 'step' : undefined} className={`ladder-step ${active ? 'current' : ''} ${upcoming ? 'upcoming' : results.length ? 'passed' : ''}`}>
      <span className="ladder-dot">{!active && !upcoming && results.at(-1)?.winner === 'user' ? '✓' : String(i + 1).padStart(2, '0')}</span>
      <strong>{stageName[item]}</strong>
      {results.length > 0 && <span className="stage-results">{results.map(series => <span key={series.opponent.id} className={`stage-result ${series.winner === 'user' ? 'win-text' : 'loss-text'}`} aria-label={`Opponent: ${series.winner === 'user' ? 'Win' : 'Loss'} ${series.score.join('–')}`}>{series.winner === 'user' ? 'W' : 'L'} {series.score.join('–')}</span>)}</span>}
    </div>;
  })}</nav>;
}
function MatchRoster({ roster, data, opponent, power, waiting }: { roster: CompleteRoster; data: GameData; opponent?: boolean; power: number; waiting?: boolean }) {
  const debug = useContext(DebugContext);
  const [expanded, setExpanded] = useState(true);
  return <div className={opponent ? 'opponent-roster' : 'user-roster'}><h3><span>{opponent ? 'Opponent' : 'Your Team'}</span>{debug && <b>{power.toFixed(2)} PWR</b>}</h3><button className="roster-collapse text-button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Collapse roster' : 'Show roster'}</button><div style={waiting ? { visibility: 'hidden' } : undefined} className={`roster-disclosure ${expanded ? 'expanded' : ''}`}><BroadcastRoster roster={roster} data={data} label={opponent ? 'Opponent roster' : 'Your roster'} /></div></div>;
}
function Tournament({ run, data, dispatch, onSimulate }: { run: RunState; data: GameData; dispatch: (action: RunAction) => void; onSimulate: () => void }) {
  const reducedMotion = useReducedMotion();
  const { settings } = useContext(ExperienceContext);
  const debug = useContext(DebugContext);
  const playRef = useRef<HTMLButtonElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const current = run.currentSeries ?? (run.recap ? run.history.at(-1)! : null);
  const revealed = run.recap && current ? totalRounds(current) : run.revealed;
  const complete = current ? revealed === totalRounds(current) : false;
  const ordinal = run.ordinal;
  const instant = reducedMotion || settings.speed === 'instant';
  const opponent = current?.opponent ?? run.pendingOpponent?.opponent;
  const series = run.currentSeries;
  const critical = useMemo(() => {
    const opponent = run.currentSeries?.opponent ?? run.pendingOpponent?.opponent;
    const pool = run.mapPool;
    const mapId = run.currentSeries ? run.currentSeries.maps[0]?.mapId : pool?.ids[pool.position];
    return [
      ...rosterImages(run.roster, data),
      ...(opponent ? rosterImages(opponent.roster, data) : []),
      ...(!instant && !run.recap ? artwork(mapId) : []),
    ];
  }, [run.roster, data, run.pendingOpponent, instant, run.recap, run.currentSeries, run.mapPool]);
  const [readyPreview, setReadyPreview] = useState<RunState['pendingOpponent']>();
  const readySeries = useRef<number | null>(null);
  const pending = run.pendingOpponent;
  useEffect(() => {
    if (pending && !instant) {
      return whenReady(critical, () => setReadyPreview(pending));
    }
    void prepare(critical, 'critical');
  }, [critical, pending, instant]);
  useEffect(() => {
    if (!series || instant) return;
    return speculate(series.maps.slice(1).flatMap(map => artwork(map.mapId)));
  }, [series, instant]);
  useEffect(() => {
    if (!run.autoPlay || run.status !== 'active' || run.error || !run.pendingOpponent || run.currentSeries || run.recap) return;
    const timer = setTimeout(() => {
      readySeries.current = ordinal + 1;
      onSimulate();
    }, 1500);
    return () => clearTimeout(timer);
  }, [run.autoPlay, run.status, run.error, run.pendingOpponent, run.currentSeries, run.recap, onSimulate, ordinal]);
  useEffect(() => {
    if (run.pendingOpponent) playRef.current?.focus();
  }, [run.pendingOpponent]);
  useEffect(() => {
    if (!run.currentSeries) return;
    if (complete) { dispatch({ type: 'COMPLETE_SERIES', ordinal }); return; }
    if (reducedMotion || settings.speed === 'instant') { dispatch({ type: 'SKIP' }); return; }
    let timer: ReturnType<typeof setTimeout>;
    const start = () => {
      timer = setTimeout(() => dispatch({ type: 'REVEAL', ordinal }), speedDelay(playbackDelay(run.currentSeries!.stage), settings.speed));
    };
    // Save the series immediately. Gate only its first playback timer.
    const cancel = !revealed && readySeries.current !== ordinal ? whenReady(critical, start) : undefined;
    if (!cancel) start();
    return () => { cancel?.(); clearTimeout(timer); };
  }, [critical, run.currentSeries, complete, reducedMotion, ordinal, revealed, dispatch, settings.speed]);
  useEffect(() => {
    if (!run.recap) return;
    const timer = setTimeout(() => dispatch({ type: 'ADVANCE', ordinal }), 1500);
    return () => clearTimeout(timer);
  }, [run.recap, ordinal, dispatch]);
  const visible = current ? publicMaps(current, revealed) : [];
  const activeMap = visible.at(-1);
  const finished = visible.filter(map => map.complete);
  const visibleScore = [finished.filter(m => m.map.winner === 'user').length, finished.filter(m => m.map.winner === 'opponent').length];
  const moments = current && activeMap ? commentaryForMap(current, activeMap.index).filter(event => event.round <= activeMap.count) : [];
  const lastMoment = moments.at(-1)?.round;
  useEffect(() => {
    const feed = feedRef.current;
    if (feed) feed.scrollTop = feed.scrollHeight;
  }, [activeMap?.index, lastMoment]);
  const power = teamPower(SLOTS.map(slot => data.cardById.get(run.roster[slot]!)!.overall_rating!)).power;
  const stage = current?.stage ?? run.stage;
  const band = opponent?.band ?? BANDS[stage];
  const previewPending = !!pending && !instant && readyPreview !== pending;
  const opponentRoster = opponent && <MatchRoster roster={opponent.roster} data={data} opponent power={opponent.power} waiting={previewPending} />;
  const userRoster = <MatchRoster roster={run.roster as CompleteRoster} data={data} power={power} />;
  return <div className="broadcast-dashboard">
    <div className="section-heading broadcast-heading"><div><h1>Champions</h1></div></div>
    <TournamentProgress run={run} stage={stage} />
    <section className="match-panel" aria-label={current ? 'Match broadcast' : 'Pre-match preview'}>
      <div className="match-top"><span className="eyebrow">{stageName[stage].toUpperCase()} <span className="separator">/</span> BEST OF {stage === 'final' ? '5' : '3'}</span>{debug && <span className="band-label">OPPONENT BAND {band[0].toFixed(2)}–{band[1].toFixed(2)}</span>}</div>
      {!current ? <div className="pre-match"><div className="preview-rosters">{opponentRoster}<div className="preview-play"><strong aria-label="versus">VS</strong><button ref={playRef} hidden={run.autoPlay} className="primary large" disabled={!opponent || !!run.error} onClick={onSimulate}>Play</button></div>{userRoster}</div></div> : <>
        <div className="match-body">
          <div className="match-rosters">{opponentRoster}<MapPreview mapId={activeMap?.map.mapId} index={activeMap?.index ?? 0} />{userRoster}</div>
          <div className="match-live">
            <div className="scoreboard"><div className="scoreboard-user"><h2>Your team</h2>{debug && <span className="score-power">{power.toFixed(2)} PWR</span>}</div><div className="series-score"><strong className={complete ? current.winner === 'user' ? 'win-text' : 'loss-text' : ''}>{visibleScore[0]} : {visibleScore[1]}</strong><span>Series score</span></div><div className="scoreboard-opponent"><h2>Opponent</h2>{debug && <span className="score-power">{opponent!.power.toFixed(2)} PWR</span>}</div></div>
            {finished.length > 0 && <section className="completed-maps" aria-label="Completed map scores">{finished.map(({ map, index }) => <MapScoreCard key={index} mapId={map.mapId} index={index} score={map.score} status={map.winner === 'user' ? 'win' : 'loss'} />)}</section>}
            <MapScoreCard mapId={activeMap?.map.mapId} index={activeMap?.index ?? 0} score={activeMap?.score ?? [0, 0]} status={complete ? current.winner === 'user' ? 'win' : 'loss' : 'live'} round={activeMap?.count ?? 0} seriesComplete={complete} />
            {(stage === 'sf' || stage === 'final') && <div className={`live-commentary ${moments.length ? '' : 'sr-only'}`} ref={feedRef} role="log" aria-label="Current map commentary" aria-live="polite" aria-relevant="additions" tabIndex={moments.length ? 0 : undefined}>{moments.map(event => <p className={`highlight ${event.side}`} key={`${activeMap!.index}:${event.round}`}><span><strong className="highlight-round">ROUND {event.round}</strong>{event.text}</span></p>)}</div>}
          </div>
        </div>
      </>}
      <div className="match-actions">{current && <p className={`broadcast-status ${complete ? current.winner === 'user' ? 'win-text' : 'loss-text' : 'sr-only'}`} role="status">{complete ? `${current.winner === 'user' ? 'SERIES WON' : 'SERIES LOST'} · ${current.score.join('–')}` : null}</p>}<div className="simulation-toolbar"><SpeedControl /></div></div>
    </section>
  </div>;
}
function MatchHistory({ history, data }: { history: PlayedSeries[]; data: GameData }) {
  const debug = useContext(DebugContext);
  const [journeyExpanded, setJourneyExpanded] = useState(true);
  const [expandedSeriesId, setExpandedSeriesId] = useState<string | null>(null);
  const [expandedMapId, setExpandedMapId] = useState<string | null>(null);
  const wins = history.filter(series => series.winner === 'user').length;
  let groupMatch = 0;
  return <section className="history" aria-label="Tournament journey">
    <h2><button type="button" className="journey-toggle" aria-expanded={journeyExpanded} aria-controls={journeyExpanded ? 'journey-history' : undefined} onClick={() => {
      setJourneyExpanded(!journeyExpanded); setExpandedSeriesId(null); setExpandedMapId(null);
    }}><span>Tournament journey</span><span className="journey-record" aria-label={`${wins} series wins, ${history.length - wins} series losses`}>{wins}–{history.length - wins}</span><span className="journey-chevron" aria-hidden="true">⌄</span></button></h2>
    {journeyExpanded && <div id="journey-history" className="journey-history">{history.map(series => {
      const seriesId = series.opponent.id;
      const expanded = expandedSeriesId === seriesId;
      const seriesLabel = `${stageName[series.stage]}${series.stage === 'group' ? ` · Match ${++groupMatch}` : ''}`;
      const panelId = `journey-series-${seriesId}`;
      const selectedMapIndex = series.maps.findIndex((_, index) => expandedMapId === `${seriesId}:map:${index}`);
      const commentary = selectedMapIndex < 0 ? [] : commentaryForMap(series, selectedMapIndex);
      const commentaryPanelId = `journey-commentary-${expandedMapId}`;
      return <article className="journey-series" key={seriesId}>
        <h3><button type="button" className="journey-heading" aria-expanded={expanded} aria-controls={expanded ? panelId : undefined} onClick={() => {
          if (!expanded) {
            void prepare([...rosterImages(series.opponent.roster, data),
              ...series.maps.map(map => artwork(map.mapId)[1])]);
          }
          setExpandedSeriesId(expanded ? null : seriesId); setExpandedMapId(null);
        }}><span className={series.winner === 'user' ? 'history-win' : 'history-loss'}>{series.winner === 'user' ? 'Win' : 'Loss'}</span><span className="journey-stage">{seriesLabel}</span><strong className="journey-score">{series.score.join('–')}</strong><span className="journey-chevron" aria-hidden="true">⌄</span></button></h3>
        {expanded && <div id={panelId} className="journey-content">
          <BroadcastRoster roster={series.opponent.roster} data={data} label={`${seriesLabel} opponent roster`} variant="journey" />
          <div className="journey-map-grid" style={{ gridTemplateColumns: `repeat(${series.maps.length}, minmax(0, 1fr))` }}>{series.maps.map((map, index) => {
            const mapId = `${seriesId}:map:${index}`;
            const selected = expandedMapId === mapId;
            return <JourneyMapCard key={mapId} map={map} index={index} expanded={selected} commentaryPanelId={`journey-commentary-${mapId}`} onToggle={commentaryForMap(series, index).length ? () => setExpandedMapId(selected ? null : mapId) : undefined} />;
          })}</div>
          {commentary.length > 0 && <div id={commentaryPanelId} className="journey-commentary" role="region" aria-label={`Map ${selectedMapIndex + 1} recorded commentary`}>{commentary.map(event => <p className={`journey-moment ${event.side}`} key={event.round}><span className="journey-round">R{event.round}</span><span> — {event.text}</span></p>)}</div>}
          {debug && <p className="journey-debug">Power {series.opponent.power.toFixed(2)} · Band {series.opponent.band.map(value => value.toFixed(2)).join('–')} · Win probability {(series.probability * 100).toFixed(2)}%</p>}
        </div>}
      </article>;
    })}</div>}
  </section>;
}
function ResultEffect({ run }: { run: RunState }) {
  const outcome = run.status === 'champion' ? 'champion' : run.history.at(-1)?.stage;
  return <div aria-hidden="true" className={`result-effect outcome-${outcome}`}>
    {outcome === 'champion' && Array.from({ length: 84 }, (_, index) => (
      <i key={index} style={{
        left: `${(index * 37) % 100}%`,
        animationDelay: `${(index * 71) % 950}ms`,
        animationDuration: `${1400 + (index * 131) % 900}ms`,
      }} />
    ))}
  </div>;
}

function AchievementPopup({ awards, onDismiss }: { awards: typeof ACHIEVEMENTS; onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const award = awards[index];
  useEffect(() => {
    dialog.current?.showModal();
  }, [index]);

  return <dialog key={award.id} ref={dialog} className="unlock-notice" aria-labelledby="award-title"
    aria-describedby="award-description" onClose={() => {
      if (index + 1 === awards.length) onDismiss();
      else setIndex(index + 1);
    }}>
    <p className="eyebrow">Achievement unlocked · {index + 1} of {awards.length}</p>
    <div className="award-icon" aria-hidden="true">{award.icon}</div>
    <h2 id="award-title">{award.name}</h2>
    <p id="award-description">{award.description}</p>
    <form method="dialog"><button className="primary" autoFocus>Close</button></form>
  </dialog>;
}

function Results({ run, data, onRestart, progress }: { run: RunState; data: GameData; onRestart: () => void; progress: ReturnType<typeof rebuildProgress> }) {
  const champion = run.status === 'champion';
  const id = runId(run);
  const awards = ACHIEVEMENTS.filter(item => progress.unlocked[item.id]?.runId === id);
  return <div className="results-screen"><section className={`result-hero ${champion ? 'champion' : ''}`}><div><h1>{champion ? <>WORLD <span>CHAMPIONS.</span></> : run.history.at(-1)?.stage === 'final' ? <span>RUNNER-UP.</span> : <span>ELIMINATED.</span>}</h1>{!champion && <p>{stageName[run.history.at(-1)!.stage]}</p>}</div><div className="result-art"><Trophy /></div></section>
    <section className="result-roster" aria-label="Your Team"><div className="roster-heading"><h2>Your Team</h2><span className="muted">{3 - run.rerolls}/3 rerolls used</span></div><RosterStrip roster={run.roster} data={data} mvpCardId={champion ? run.mvpCardId : null} /><TeamStrength roster={run.roster} data={data} /></section>
    <div className="result-achievements">{awards.map(item => <span key={item.id}>{item.name}</span>)}</div>
    <MatchHistory history={run.history} data={data} />
    <Sharing run={run} data={data} onRestart={onRestart} />
  </div>;
}

function Help({ onBack, onReplay }: { onBack: () => void; onReplay: () => void }) { return <section className="prose-page help-page"><header className="prose-heading"><p className="eyebrow">The game guide</p><h1>How to <span>Play.</span></h1><button className="outline" onClick={onReplay}>Replay tutorial</button></header><div className="help-grid"><section className="prose-panel"><h2>Draft with a plan.</h2><p>Each pick offers up to three historical Champions team versions. Clicking a team commits you to that team for the pick. Choose one eligible player and permanently lock a slot: Duelist, Initiator, Controller, Sentinel or Flex. You can pick in any order. You have three shared team rerolls for the entire draft, available before committing to a team.</p></section><section className="prose-panel"><h2>Roles are the rules.</h2><p>Core slots use the card’s historical primary role. Flex requires at least 20% event usage in two core roles and at least 80% known-role usage. A Flex-qualified player can fill their primary slot or Flex. The same person cannot appear twice, even from different years. Picks that would prevent a complete roster are unavailable.</p></section><section className="prose-panel"><h2>Survive the run.</h2><p>Win two group series before losing two, then win a quarterfinal, semifinal and best-of-five final. All other series are best of three. A map needs 13 rounds with a two-round lead, with overtime at 12–12. Every series draws a new fantasy opponent that excludes your five identities.</p></section><section className="prose-panel"><h2>Nothing is guaranteed.</h2><p>Draft quality drives your chances of winning. A strong roster is heavily favored, with tougher opponents as you progress. Strong teams can still lose.</p></section><section className="prose-panel"><h2>The moments that matter.</h2><p>Semifinals and finals reveal tactical commentary as rounds play. Skip moves straight to the recorded result.</p></section><section className="prose-panel"><h2>Pick up where you left off.</h2><p>Your browser saves each committed action. Opponents are saved before each preview. Press Play to begin; matches are recorded before animation, so refresh and Skip reveal the same results. Reduced-motion mode shows a static recap. Completed series briefly show their score, then automatically open the next pre-match preview or your results. Play again returns to the starting screen; choose Play to begin a fresh run. No login or external service is needed.</p></section></div><button className="outline game-back" onClick={onBack}>Back to the game</button></section>; }
function Credits({ data, onBack }: { data: GameData; onBack: () => void }) { return <section className="prose-page credits-page"><header className="prose-heading"><p className="eyebrow">Independent by design</p><h1>BUILT FOR<br /><span>THE FANS.</span></h1></header><div className="credits-grid"><section className="prose-panel"><h2>Champs Mayhem</h2><p>An independent, free-to-play fan game inspired by the draft-and-tournament loop of LoLdle Worlds Mayhem. Interface, simulation, commentary templates and MVP mechanics are original to this project.</p><p>Not affiliated with or endorsed by Riot Games, VALORANT, the VALORANT Champions Tour, participating teams or players. Team and player names identify historical provenance. Fantasy match results and impact highlights are fictional.</p></section><section className="prose-panel"><h2>The historical pool</h2><p>Prepared Champions main-event cards from 2021–2026. Runtime data is supplied by this repository’s champions.json export, sourced from <a href="https://vct-reference.com/dataset" target="_blank" rel="noreferrer">VCT Reference’s dataset</a>. The game never fetches live esports statistics or recalculates historical ratings.</p><dl className="release-info"><div><dt>Dataset release</dt><dd>{data.data_version}</dd></div><div><dt>Schema / engine</dt><dd>1 / {ENGINE_VERSION}</dd></div><div><dt>Cards / team versions</dt><dd>{data.cards.length} / {data.team_versions.length}</dd></div></dl><p>Flex qualification is a gameplay threshold, not an official player classification.</p></section></div><button className="outline game-back" onClick={onBack}>Back to the game</button></section>; }

const resetKey = 'cm:dev:excludedAchievementRuns';

function loadExcludedRuns(): Set<string> {
  try {
    const ids = JSON.parse(localStorage.getItem(resetKey) ?? '[]');
    if (Array.isArray(ids)) return new Set(ids);
  } catch { /* Storage may be disabled. */ }
  return new Set();
}

export function App({ data, initial, initialSaveError, initialStorageWarning, initialProgress, initialProgressError }: { data: GameData; initial: RunState | null; initialSaveError: string | null; initialStorageWarning: string | null; initialProgress?: string | null; initialProgressError?: string | null }) {
  const [settings, setSettings] = useState<Settings>(() => {
    try { const raw = localStorage.getItem(SETTINGS_KEY); return raw ? parseSettings(raw) : { ...DEFAULT_SETTINGS, tutorialDone: !!initial || !!initialProgress || !!initialSaveError }; }
    catch { return { ...DEFAULT_SETTINGS, tutorialDone: !!initial || !!initialProgress || !!initialSaveError }; }
  });
  const [tutorial, setTutorial] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const updateSettings = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch, version: 2 as const };
    setSettings(next); audio.configure(next.sound, next.volume); audio.unlock();
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); }
    catch { setStorageWarning('Preferences could not be saved in this browser.'); }
  };
  const [run, baseDispatch] = useReducer(commitRun, initial);
  const [archiveState] = useState(() => {
    try {
      if (initialProgressError) throw new Error(initialProgressError);
      const raw = initialProgress === undefined ? localStorage.getItem(PROGRESS_KEY) : initialProgress;
      return { ...readLocalProgress(raw, data), error: null };
    } catch (error) { return { store: emptyProgress(), skipped: [], error: error instanceof Error ? error.message : 'History could not be read.' }; }
  });
  const [archive, setArchive] = useState<ProgressStore>(archiveState.store);
  const gacha = useGacha(data);
  const { entries, streak, celebrate, markWin } = useDailyStats(archive.runs);

  const [historyError, setHistoryError] = useState(archiveState.error);
  const [viewedRun, setViewedRun] = useState<ArchivedRun | null>(null);
  const [newAwards, setNewAwards] = useState<typeof ACHIEVEMENTS>([]);
  const [showRatings, setShowRatings] = useState(false);
  const [excludedRuns, setExcludedRuns] = useState(() => import.meta.env.DEV ? loadExcludedRuns() : null);
  const clearAchievements = () => {
    const ids = archive.runs.map(entry => entry.id);
    setExcludedRuns(new Set(ids));
    setNewAwards([]);
    try { localStorage.setItem(resetKey, JSON.stringify(ids)); }
    catch { setStorageWarning('Achievements cleared for this session only.'); }
  };
  const achievementProgress = useCallback((runs: ArchivedRun[]) => {
    const eligible = excludedRuns?.size ? runs.filter(entry => !excludedRuns.has(entry.id)) : runs;
    return rebuildProgress(eligible, data);
  }, [excludedRuns, data]);
  const progress = useMemo(() => {
    const full = rebuildProgress(archive.runs, data);
    if (!excludedRuns?.size) return full;
    return { ...achievementProgress(archive.runs), collection: full.collection };
  }, [archive, data, excludedRuns, achievementProgress]);
  const inventory = useMemo(() => collectionInventory(progress, gacha.store, data), [progress, gacha.store, data]);
  const [skippedCount, setSkippedCount] = useState(archiveState.skipped.length);
  const persistArchive = useCallback(async (change: (current: ProgressStore) => ProgressStore) => {
    const { store, skipped } = await updateProgress(localStorage, data, change);
    setArchive(store);
    setSkippedCount(skipped.length);
    setHistoryError(null);
    return store;
  }, [data, setHistoryError, setArchive]);
  useEffect(() => {
    const refresh = () => {
      void persistArchive(current => current).catch(() => setHistoryError('History could not be refreshed. Existing data has been kept.'));
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === PROGRESS_KEY || event.key === null) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', refresh);
    };
  }, [persistArchive]);
  const [page, setPage] = useState<Page>(initial ? 'game' : 'home');
  const [returnPage, setReturnPage] = useState<Page>(initial ? 'game' : 'home');
  const [saveError, setSaveError] = useState(initialSaveError);
  const [storageWarning, setStorageWarning] = useState(initialStorageWarning);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const dispatch = useCallback((action: RunAction) => {
    if (run) {
      const next = reduceRun(run, action, data);
      if (next !== run) {
        if (next.offers !== run.offers && next.screen === 'draft') {
          void prepare(offerImages(next.offers, data), 'critical');
        }
        if (next.pendingOpponent && next.pendingOpponent !== run.pendingOpponent) {
          void prepare(rosterImages(next.pendingOpponent.opponent.roster, data), 'critical');
        }
        if (next.screen === 'results' && run.screen !== 'results') {
          void prepare(rosterImages(next.roster, data), 'critical');
        }
        const key = `${run.seed}:${run.rngState}:${action.type}:${run.ordinal}`;
        if (action.type === 'PICK') audio.play(next.screen === 'review' ? 'draft' : 'select', key);
        if (action.type === 'REROLL') audio.play('reroll', key);
        if (action.type === 'COMMIT_SERIES') audio.play('start', key);
        if (action.type === 'REVEAL' && run.currentSeries) {
          let end = 0;
          run.currentSeries.maps.forEach((map, index) => { end += map.events.length; if (run.revealed < end && next.revealed >= end) audio.play(map.winner === 'user' ? 'mapWin' : 'mapLoss', `${run.seed}:${run.ordinal}:map:${index}`); });
        }
        if (action.type === 'COMPLETE_SERIES' && run.currentSeries) audio.play(run.currentSeries.winner === 'user' ? 'seriesWin' : 'seriesLoss', key);
      }
      baseDispatch({ base: run, next });
    }
  }, [run, data, baseDispatch]);
  const resultAudio = useRef(initial?.status !== 'active' ? initial?.seed : undefined);
  useEffect(() => {
    if (run?.screen !== 'results' || run.status !== 'champion' || page !== 'game' || resultAudio.current === run.seed) return;
    resultAudio.current = run.seed;
    audio.play('champion', `${run.seed}:champion`);
    const timer = setTimeout(() => audio.play('mvp', `${run.seed}:mvp`), 450);
    return () => clearTimeout(timer);
  }, [run?.screen, run?.status, run?.seed, page]);
  const [runEpoch, setRunEpoch] = useState(0);
  const preparedFor = useRef<RunState | null>(null);
  useEffect(() => {
    if (!run || page !== 'game' || run.screen !== 'tournament' || run.status !== 'active' || run.currentSeries || run.pendingOpponent || run.recap || run.error || preparedFor.current === run) return;
    if (run.mapPool && settings.speed !== 'instant') void prepare(artwork(run.mapPool.ids[run.mapPool.position]), 'critical');
    preparedFor.current = run;
    dispatch(prepareOpponentAction(run, data));
  }, [run, page, data, dispatch, settings.speed]);
  useEffect(() => {
    if (!run) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(run));
      // Retire the source only after its upgraded copy has been saved.
      if (run.legacySeriesCount !== undefined) localStorage.removeItem('champs-mayhem:v1.6');
    }
    catch {
      setStorageWarning('This browser could not save your run. Keep this tab open to finish.');
    }
  }, [run]);
  const recordedRun = useRef<string | null>(null);
  useEffect(() => {
    if (!run || run.status === 'active') {
      recordedRun.current = null;
      return;
    }
    const id = runId(run);
    if (recordedRun.current === id) return;
    recordedRun.current = id;
    const estimated = run === initial;
    const completedAt = new Date().toISOString();
    void persistArchive(current => addCompletedRun(current, run, data, completedAt, estimated)).then(next => {
      const entry = next.runs.find(item => item.id === id);
      if (!entry || estimated || recordedRun.current !== id) return;
      if (run.status === 'champion') markWin(entry);
      const previous = achievementProgress(next.runs.filter(item => item.id !== id)).unlocked;
      const updated = achievementProgress(next.runs).unlocked;
      const awards = ACHIEVEMENTS.filter(item => updated[item.id]?.runId === id && !previous[item.id]);
      if (awards.length) setNewAwards(awards);
    }).catch(() => setHistoryError('History could not be saved. Reload before restarting to retry from the saved result.'));
  }, [run, initial, data, persistArchive, achievementProgress, markWin]);
  useEffect(() => {
    if (!newAwards.length || page !== 'game' || run?.screen !== 'results') return;
    const sound = setTimeout(() => audio.play('achievement', newAwards.map(item => item.name).join(' · ')), 1100);
    return () => clearTimeout(sound);
  }, [newAwards, page, run?.seed, run?.screen]);
  useEffect(() => { mainRef.current?.focus(); }, [page, run?.screen]);
  useEffect(() => { if (confirmRestart) dialogRef.current?.showModal(); else dialogRef.current?.close(); }, [confirmRestart]);
  useEffect(() => {
    audio.configure(settings.sound, settings.volume);
    const unlock = () => audio.unlock();
    document.addEventListener('pointerdown', unlock); document.addEventListener('keydown', unlock);
    return () => { document.removeEventListener('pointerdown', unlock); document.removeEventListener('keydown', unlock); };
  }, [settings.sound, settings.volume]);
  useEffect(() => { return () => audio.stop(); }, [page, run?.seed]);
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenuOpen(false); document.querySelector<HTMLButtonElement>('.mobile-menu')?.focus(); } };
    const outside = (event: PointerEvent) => { if (!(event.target as Element).closest('.site-header')) setMenuOpen(false); };
    document.addEventListener('keydown', dismiss); document.addEventListener('pointerdown', outside);
    return () => { document.removeEventListener('keydown', dismiss); document.removeEventListener('pointerdown', outside); };
  }, [menuOpen]);
  const start = () => {
    // Starting after confirmation retires incompatible saves so they cannot
    // reappear after this run ends and Play again clears the current key.
    try {
      for (const key of Object.keys(localStorage)) {
        if (/^champs-mayhem:v\d+(?:\.\d+)?$/.test(key) && key !== SAVE_KEY) localStorage.removeItem(key);
      }
    } catch { setStorageWarning('Local saving is unavailable in this browser. Keep this tab open to finish your run.'); }
    audio.stop(); setNewAwards([]);
    const next = createRun(crypto.getRandomValues(new Uint32Array(1))[0], data);
    void prepare(offerImages(next.offers, data), 'critical');
    baseDispatch({ base: run, next });
    setRunEpoch(value => value + 1); setViewedRun(null); setPage('game'); if (!settings.tutorialDone) setTutorial(true); setSaveError(null); setConfirmRestart(false);
  };
  const navigate = (next: Page) => { setReturnPage(page === 'game' || page === 'home' ? page : returnPage); setViewedRun(null); setNewAwards([]); setPage(next); setMenuOpen(false); };
  const replayTutorial = () => {
    setPage(run?.screen === 'draft' ? 'game' : returnPage);
    setTutorial(true);
  };
  const backToGame = (
    <>
      <button className="outline game-back" onClick={() => setPage(returnPage)}>Back to the game</button>
    </>
  );
  const restart = () => { setMenuOpen(false); setConfirmRestart(true); };
  const returnHome = () => {
    try { localStorage.removeItem(SAVE_KEY); }
    catch { setStorageWarning('This browser could not clear your saved run.'); }
    baseDispatch({ base: run, next: null });
    setViewedRun(null); setPage('home');
    setReturnPage('home');
    setConfirmRestart(false);
  };
  return <ExperienceContext.Provider value={{ settings, update: updateSettings }}>
    <DebugContext.Provider value={import.meta.env.DEV && showRatings}>
    {import.meta.env.DEV && <aside className="dev-controls" aria-label="Development tools">
      <button className="outline" aria-pressed={showRatings} onClick={() => setShowRatings(!showRatings)}>
        {showRatings ? 'Hide ratings' : 'Show ratings'}
      </button>
      <button className="outline" onClick={clearAchievements}>Clear achievements</button>
    </aside>}
    <div className={`app-shell ${page === 'game' && run?.screen === 'tournament' && !saveError ? 'broadcast-shell' : ''}`}><a className="skip-link" href="#main">Skip to content</a><header className="site-header"><div className="header-identity"><button className="brand" onClick={() => navigate('home')} aria-label="Champs Mayhem home"><Mark /><span>Champs<br /><b>Mayhem</b></span></button><div className="header-edition"><span className="edition-line" />Champions 2021—2026</div></div><StreakButton streak={streak} celebrate={celebrate} /><button className="mobile-menu outline" aria-expanded={menuOpen} aria-controls="main-navigation" onClick={() => setMenuOpen(!menuOpen)}>Menu<span className="menu-icon" aria-hidden="true" /></button><nav id="main-navigation" className={`page-${page} ${menuOpen ? 'menu-open' : ''}`} aria-label="Main navigation"><button className="nav-help" onClick={() => navigate('help')}>How to play</button><button className="nav-credits" onClick={() => navigate('credits')}>Credits</button><button className="nav-achievements" onClick={() => navigate('achievements')}>Achievements</button><button className="nav-collection" onClick={() => navigate('collection')}>Hall of Fame</button><button className="nav-gacha" onClick={() => navigate('gacha')}>Exchange</button><button className="nav-stats" onClick={() => navigate('stats')}>Stats</button><button className="nav-archive" onClick={() => navigate('archive')}>History</button><button className="nav-settings" onClick={() => navigate('settings')}>Settings</button><button className="nav-feedback" onClick={() => navigate('feedback')}>Feedback</button>{run && page === 'game' && <button className="restart-button" onClick={restart}>Restart</button>}</nav></header><main id="main" ref={mainRef} tabIndex={-1} className={page === 'home' ? 'home-main' : 'game-main'}>{tutorial && run?.screen !== 'draft' && <p className="notice" role="status">The tutorial will start with your next draft.</p>}{storageWarning && <p className="notice storage-notice" role="status">{storageWarning}</p>}{skippedCount > 0 && <p className="notice history-notice" role="status">History contains {skippedCount} unverified {skippedCount === 1 ? 'tournament' : 'tournaments'}. Only validated runs count toward achievements and appear in exports.</p>}{historyError && <p className="notice history-notice" role="alert">{historyError} Existing stored history has been kept.</p>}{viewedRun ? <><button className="text-button" onClick={() => setViewedRun(null)}>Back to history</button><Results key={viewedRun.id} run={viewedRun.run} data={data} progress={progress} onRestart={() => { if (run?.status === 'active') setConfirmRestart(true); else returnHome(); }} /></> : page === 'achievements' ? <><Achievements progress={progress} />{backToGame}</> : page === 'stats' ? <><Dashboard entries={entries} streak={streak} data={data} progress={progress} runs={archive.runs} onRun={entry => { setPage('archive'); setViewedRun(entry); }} />{backToGame}</> : page === 'collection' ? <><HallOfFame data={data} inventory={inventory} progress={progress} runs={archive.runs} onRun={entry => { setPage('archive'); setViewedRun(entry); }} />{backToGame}</> : page === 'gacha' ? <><Gacha data={data} inventory={inventory} lastReward={gacha.store.exchanges.at(-1)} error={gacha.error || historyError} onExchange={async (tier, selection) => { const result = await gacha.exchange(tier, selection); setArchive(result.history); }} onCollection={() => navigate('collection')} />{backToGame}</> : page === 'archive' ? <RunArchive store={archive} data={data} onBack={() => setPage(returnPage)}
      progress={progress} journey={saved => <MatchHistory history={saved.history} data={data} />}
      onRun={setViewedRun} onImport={async raw => { await persistArchive(current => importProgress(raw, current, data)); }} onDelete={async id => { try { await persistArchive(current => ({ version: 2, runs: current.runs.filter(entry => entry.id !== id) })); if (run && run.status !== 'active' && runId(run) === id) { localStorage.removeItem(SAVE_KEY); baseDispatch({ base: run, next: null }); } } catch { setHistoryError('History deletion could not be saved.'); } }} /> : page === 'feedback' ? <><Feedback data={data} run={run} screen={run ? `${returnPage}/${run.screen}` : returnPage} />{backToGame}</> : page === 'settings' ? <><SettingsPanel onTutorial={replayTutorial} onFeedback={() => navigate('feedback')} />{backToGame}</> : page === 'help' ? <Help onBack={() => setPage(returnPage)} onReplay={replayTutorial} /> : page === 'credits' ? <Credits data={data} onBack={() => setPage(returnPage)} /> : saveError ? <section className="save-error"><p className="eyebrow">Saved run needs attention</p><h1>LET’S START <span>FRESH.</span></h1><p role="alert">{saveError}</p><p>Your existing save has been kept. Confirm a new run to replace it with a compatible {ENGINE_VERSION} run.</p><button className="primary" onClick={restart}>Start a new run</button></section> : page === 'home' ? <Home data={data} run={run} onPlay={() => run ? setPage('game') : start()} onHelp={() => navigate('help')} /> : run ? <>{run.error && <div className="notice error" role="alert"><strong>We couldn’t continue this run.</strong><p>{run.error}</p><button className="outline" onClick={restart}>Restart draft</button></div>}{run.screen === 'draft' && <Draft key={`${runEpoch}:${pickCount(run.roster)}:${run.offers.join('|')}`} run={run} data={data} dispatch={dispatch} />}{run.screen === 'review' && <Review run={run} data={data} dispatch={dispatch} />}{run.screen === 'tournament' && <Tournament run={run} data={data} dispatch={dispatch} onSimulate={() => dispatch(prepareSeriesAction(run, data))} />}{run.screen === 'results' && <Results run={run} data={data} onRestart={returnHome} progress={progress} />}</> : null}</main>{page === 'game' && run?.screen === 'results' && !saveError && <>
      <ResultEffect run={run} />
      {newAwards.length > 0 && <AchievementPopup awards={newAwards} onDismiss={() => setNewAwards([])} />}
    </>}<footer className="site-footer"><div><Mark small /></div><span>Champions 2021–2026</span></footer><dialog ref={dialogRef} className="restart-dialog" aria-labelledby="restart-title" onCancel={() => setConfirmRestart(false)}><p className="eyebrow">A clean slate</p><h2 id="restart-title">Draft a new legacy?</h2><p>Your current run will be replaced. Locked picks, results and rerolls will reset.</p><div className="dialog-actions"><button className="outline" autoFocus onClick={() => setConfirmRestart(false)}>Keep current run</button><button className="primary" onClick={start}>Confirm new run</button></div></dialog>{tutorial && page === 'game' && run?.screen === 'draft' && !saveError && <Tutorial onDone={() => { setTutorial(false); updateSettings({ tutorialDone: true }); }} />}</div>
    </DebugContext.Provider>
  </ExperienceContext.Provider>;
}
