import { useCallback, useContext, useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { ENGINE_VERSION, SLOTS, type CompleteRoster, type GameData, type PlayerCard, type PlayedSeries, type Roster, type RunState, type Slot, type Stage } from './engine/types.ts';
import { canReroll, eligibleSlots, getLegalSlots, unavailableReason } from './engine/draft.ts';
import { commentaryForMap, playbackDelay } from './engine/commentary.ts';
import { commitRun, createRun, pickCount, prepareOpponentAction, prepareSeriesAction, reduceRun, totalRounds, type RunAction } from './engine/state.ts';
import { SAVE_KEY } from './engine/save.ts';
import { shareText } from './engine/share.ts';
import { teamPower } from './engine/power.ts';
import { BANDS } from './engine/opponent.ts';
import { CardStrength, DebugContext, PlayerPortrait, TeamStrength } from './components/Players.tsx';
import { JourneyMapCard, MapPreview, MapScoreCard } from './components/Maps.tsx';
import teamLogos from '../public/team-logos/team-logos.json';

const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const stageName: Record<Stage, string> = { group: 'Group stage', qf: 'Quarterfinal', sf: 'Semifinal', final: 'Grand Final' };
type Page = 'home' | 'game' | 'help' | 'credits';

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

function RoleIcon({ slot }: { slot: Slot }) {
  const paths = {
    duelist: <><path d="M5 20 19 4M4 7l13 13M5 20l6-2M19 4l-1 6" /><path d="m4 4 3 1-2 3M20 20l-3-1 2-3" /></>,
    initiator: <><path d="m12 3 8 9-8 9-8-9zM12 7v10M8 12h8" /></>,
    controller: <><path d="M5 8a8 8 0 0 1 14 0M5 16a8 8 0 0 0 14 0M3 12h18" /><circle cx="12" cy="12" r="3" /></>,
    sentinel: <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM9 12l2 2 4-5" /></>,
    flex: <><path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3zM12 8v8M8 12h8" /></>,
  };
  return <svg className={`role-icon role-${slot}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden="true">{paths[slot]}</svg>;
}
function Mark({ small = false }: { small?: boolean }) {
  return <svg className={small ? 'brand-mark small' : 'brand-mark'} viewBox="0 0 40 40" aria-hidden="true"><path d="M2 5h11l7 13 7-13h11L25 35H15z" fill="currentColor" /><path d="M14 5h12l-6 11z" fill="#f0eee7" /></svg>;
}
function Trophy({ small = false }: { small?: boolean }) {
  return <svg className={small ? 'trophy small-trophy' : 'trophy'} viewBox="0 0 420 440" aria-hidden="true">
    <defs><linearGradient id="metal" x1="0" x2="1"><stop stopColor="#e8e7e0" /><stop offset=".48" stopColor="#a8aaa6" /><stop offset=".49" stopColor="#f8f7ec" /><stop offset="1" stopColor="#7d8480" /></linearGradient><linearGradient id="coral" x1="0" x2="1" y2="1"><stop stopColor="#ff8274" /><stop offset="1" stopColor="#d74742" /></linearGradient></defs>
    <path d="M92 97H42l17 88 74 44M328 97h50l-17 88-74 44" fill="none" stroke="#59605d" strokeWidth="14" />
    <path d="m92 65 38 146 62 66v66l-51 29v20h138v-20l-51-29v-66l62-66 38-146z" fill="url(#metal)" />
    <path d="m210 65 0 278 51 29v20h18v-20l-51-29v-66l62-66 38-146z" fill="#303c3b" opacity=".45" />
    <path d="m112 65 98 148 98-148-25 144-73 68-73-68z" fill="url(#coral)" />
    <path d="m151 66 59 89 59-89z" fill="#161d20" />
    <path d="M128 393h164v20H128z" fill="#535d5a" /><path d="M144 393h132v5H144z" fill="#b9bdb3" />
    <path d="M210 32v-14M186 39l-7-12M234 39l7-12" stroke="#ff655b" strokeWidth="3" />
  </svg>;
}
function Pill({ children, coral = false }: { children: ReactNode; coral?: boolean }) { return <span className={`pill ${coral ? 'coral' : ''}`}>{children}</span>; }

function RosterStrip({ roster, data, mvpCardId }: { roster: Roster; data: GameData; mvpCardId?: string | null }) {
  return <div className="roster-strip">{SLOTS.map(slot => {
    const card = roster[slot] ? data.cardById.get(roster[slot]!) : null;
    const mvp = !!card && card.id === mvpCardId;
    return <div className={`roster-slot ${card ? 'locked' : ''} ${mvp ? 'roster-mvp' : ''}`} key={slot}>
      <span className="slot-label"><RoleIcon slot={slot} />{title(slot)}<span className={`slot-state ${mvp ? 'mvp-badge' : ''}`}>{mvp ? <><span aria-hidden="true">♛</span><span>MVP</span></> : card ? <span aria-label="Locked">✓</span> : 'OPEN'}</span></span>
      {card && <PlayerPortrait card={card} />}<strong title={card?.handle}>{card?.handle ?? '—'}</strong>
      {card && <span className="muted">{card.team_name} · {card.year}</span>}
      {card && <CardStrength card={card} />}
    </div>;
  })}</div>;
}
function RosterTable({ roster, data, label }: { roster: CompleteRoster; data: GameData; label: string }) {
  return <section className="roster-table" aria-label={label}>{SLOTS.map(slot => {
    const c = data.cardById.get(roster[slot])!;
    return <div className="player-line" key={slot}><PlayerPortrait card={c} /><div className="player-identity"><span className="tiny-label"><RoleIcon slot={slot} />{title(slot)}</span><strong>{c.handle}</strong><span className="muted">{c.team_name} · {c.year}</span><CardStrength card={c} /></div><div className="player-role"><span>{title(c.primary_role)}</span>{eligibleSlots(c).includes('flex') && <span className="flex-badge">FLEX</span>}</div></div>;
  })}</section>;
}
function Home({ data, run, onPlay, onHelp }: { data: GameData; run: RunState | null; onPlay: () => void; onHelp: () => void }) {
  return <>
    <section className="hero">
      <div className="hero-copy"><h1>BUILD A TEAM.<br />BREAK THE<br /><span>BRACKET.</span></h1><p>Draft five Champions players from 2021–2026 and play for the trophy.</p><div className="hero-actions"><button className="primary large" onClick={onPlay}>{run ? 'Resume' : 'Play'}<span className="button-notch" /></button><button className="text-button" onClick={onHelp}>How to Play <span className="circle-info">i</span></button></div><div className="hero-meta"><span>FREE TO PLAY</span><span>2–5 MIN PER RUN</span></div></div>
      <div className="hero-art"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="art-cross cross-one">+</div><div className="art-cross cross-two">+</div><div className="trophy-glow" /><Trophy /><div className="art-stamp"><span>CHAMPIONS</span><strong>2021—2026</strong></div><div className="hero-role-row">{SLOTS.map(slot => <span key={slot} title={title(slot)}><RoleIcon slot={slot} /></span>)}</div></div>
    </section>
    <div className="home-bottom"><span>{data.cards.filter(c => c.draft_eligible).length} PLAYER CARDS <span className="muted">/</span> {data.team_versions.length} TEAMS</span></div>
  </>;
}
function TeamOffer({ id, data, run, onOpen }: { id: string; data: GameData; run: RunState; onOpen: () => void }) {
  const team = data.teamById.get(id)!;
  const cards = team.player_card_ids.map(cardId => data.cardById.get(cardId)!);
  const eligible = cards.filter(c => getLegalSlots(c, run.roster, data).length).length;
  const initials = team.name.replace(/[^a-zA-Z0-9 ]/g, '').split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
  const logo = (teamLogos as Partial<Record<string, string>>)[team.id];
  return <article className="team-offer" role="button" tabIndex={0} onClick={onOpen} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(); } }} aria-label={`Choose ${team.name} ${team.year}`}><div className="team-top">{logo ? <img className="team-logo" src={logo} alt="" width={64} height={56} /> : <span className="team-initials" aria-hidden="true">{initials}</span>}<Pill>CHAMPIONS {team.year}</Pill></div><h2>{team.name}</h2><p className="team-subtitle">{eligible} available</p><div className="team-player-list">{cards.map(c => {
    const legal = getLegalSlots(c, run.roster, data);
    return <div key={c.id} className={`preview-player ${legal.length ? '' : 'unavailable'}`}><PlayerPortrait card={c} /><RoleIcon slot={c.primary_role === 'unknown' ? 'flex' : c.primary_role} /><span className="preview-identity"><strong>{c.handle}</strong><span>{title(c.primary_role)}</span>{!legal.length && <span className="unavailable-reason"><svg width="10" height="12" viewBox="0 0 12 14" fill="none" stroke="currentColor" aria-label="Locked"><rect x="1" y="6" width="10" height="7" /><path d="M3 6V4a3 3 0 0 1 6 0v2" /></svg>{unavailableReason(c, run.roster, data)}</span>}</span><CardStrength card={c} />{eligibleSlots(c).includes('flex') && <span className="flex-badge">FLEX</span>}</div>;
  })}</div></article>;
}
function Draft({ run, data, dispatch }: { run: RunState; data: GameData; dispatch: (action: RunAction) => void }) {
  const teamId = run.selectedTeamId ?? null;
  const reducedMotion = useReducedMotion();
  const [rolling, setRolling] = useState(!teamId && !reducedMotion);
  const isRolling = rolling && !reducedMotion;
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const pickerRef = useRef<HTMLHeadingElement>(null);
  const offersRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (teamId) pickerRef.current?.focus(); }, [teamId]);
  useEffect(() => {
    if (!isRolling) return;
    const timer = setTimeout(() => setRolling(false), 1200);
    return () => clearTimeout(timer);
  }, [isRolling]);
  useEffect(() => {
    if (!isRolling && !teamId) offersRef.current?.querySelector<HTMLElement>('[role="button"]')?.focus();
  }, [isRolling, teamId]);
  const chooseCard = (card: PlayerCard) => {
    setSelected(card.id);
    const slots = getLegalSlots(card, run.roster, data);
    setSelectedSlot(slots.length === 1 ? slots[0] : null);
  };
  const card = selected ? data.cardById.get(selected)! : null;
  return <>
    <div className="section-heading"><div><p className="eyebrow">THE DRAFT / PICK {pickCount(run.roster) + 1} OF 5</p><h1>Draft <span>Your Team.</span></h1></div><div className="reroll-control"><button className="outline" disabled={isRolling || !!teamId || !canReroll(run.roster, data, run.offers) || run.rerolls === 0} onClick={() => { dispatch({ type: 'REROLL', offersKey: run.offers.join('|') }); setSelected(null); }}><span aria-hidden="true">⟳</span> Reroll <b>{run.rerolls}/3</b></button></div></div>
    {teamId ? <section className="picker-panel"><div className="picker-heading"><h2 tabIndex={-1} ref={pickerRef}>{data.teamById.get(teamId)!.name} <span className="muted">/ {data.teamById.get(teamId)!.year}</span></h2><Pill>LOCKED</Pill></div><div className="picker-players">{data.teamById.get(teamId)!.player_card_ids.map(id => data.cardById.get(id)!).filter(c => getLegalSlots(c, run.roster, data).length).map(c => <button key={c.id} className={`picker-player ${selected === c.id ? 'selected' : ''}`} aria-pressed={selected === c.id} onClick={() => chooseCard(c)}><PlayerPortrait card={c} /><RoleIcon slot={c.primary_role as Slot} /><strong title={c.handle}>{c.handle}</strong><span className="picker-role">{title(c.primary_role)}<span>{eligibleSlots(c).includes('flex') ? 'Flex' : ''}</span></span><CardStrength card={c} /><span className="select-dot" /></button>)}</div>
      {card && <div className="pick-confirmation"><div><span className="tiny-label">ASSIGN {card.handle.toUpperCase()} TO</span><fieldset><legend className="sr-only">Choose assigned slot for {card.handle}</legend>{getLegalSlots(card, run.roster, data).map(slot => <label key={slot} className={`slot-choice ${selectedSlot === slot ? 'chosen' : ''}`}><input type="radio" name="slot" value={slot} checked={selectedSlot === slot} onChange={() => setSelectedSlot(slot)} /><RoleIcon slot={slot} />{title(slot)}</label>)}</fieldset>{!selectedSlot && <p className="choice-hint">Choose one role before locking your pick.</p>}</div><button className="primary" disabled={!selectedSlot} onClick={() => { if (selectedSlot) dispatch({ type: 'PICK', cardId: card.id, slot: selectedSlot, pick: pickCount(run.roster) }); setSelected(null); setSelectedSlot(null); }}>Lock {card.handle}</button></div>}
    </section> : isRolling ? <div className="team-grid rolling-teams" role="status" aria-label="Rolling teams" aria-busy="true"><span className="sr-only">Drawing your next historical teams…</span>{[1, 2, 3].map(index => <div className="roll-card" key={index}><Mark /><span>CHAMPIONS POOL</span><strong>ROLLING YOUR NEXT PICK</strong><span className="roll-track" /></div>)}</div> : <div className="team-grid revealed-teams" ref={offersRef}>{run.offers.map(id => <TeamOffer key={id} id={id} data={data} run={run} onOpen={() => { dispatch({ type: 'CHOOSE_TEAM', teamId: id }); setSelected(null); setSelectedSlot(null); }} />)}</div>}
    <div className="roster-heading"><h2>Your Team</h2><span className="muted">{pickCount(run.roster)}/5</span></div><RosterStrip roster={run.roster} data={data} />
  </>;
}
function Review({ run, data, dispatch }: { run: RunState; data: GameData; dispatch: (action: RunAction) => void }) {
  return <>
    <div className="section-heading"><div><h1>Your <span>Team.</span></h1></div></div>
    <div className="review-layout">
      <div><RosterTable roster={run.roster as CompleteRoster} data={data} label="Your locked roster" /><TeamStrength roster={run.roster} data={data} /></div>
      <aside className="run-preview"><h2>Champions</h2><div><span>Rerolls used</span><b>{3 - run.rerolls}/3</b></div><button className="primary" onClick={() => dispatch({ type: 'START_TOURNAMENT' })}>Start Champions</button></aside>
    </div>
  </>;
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
function BroadcastRoster({ roster, data, label }: { roster: CompleteRoster; data: GameData; label: string }) {
  const debug = useContext(DebugContext);
  return <section className="broadcast-roster" aria-label={label}>{SLOTS.map(slot => {
    const card = data.cardById.get(roster[slot])!;
    const logo = (teamLogos as Partial<Record<string, string>>)[card.team_version_id];
    return <article className="broadcast-player" key={slot}>
      <span className="broadcast-role"><RoleIcon slot={slot} />{title(slot)}</span>
      <PlayerPortrait card={card} />
      <strong title={card.handle}>{card.handle}</strong>
      <span className="broadcast-provenance" title={`${card.team_name} · ${card.year}`}>
        {logo ? <img src={logo} alt={card.team_name} /> : <span className="logo-fallback" role="img" aria-label={card.team_name}>{card.team_name.slice(0, 2)}</span>}
        <span>{card.year}</span>
      </span>
      {debug && <span className="broadcast-power">{card.overall_rating!.toFixed(2)} <small>PWR</small></span>}
    </article>;
  })}</section>;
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
function MatchRoster({ roster, data, opponent, power }: { roster: CompleteRoster; data: GameData; opponent?: boolean; power: number }) {
  const debug = useContext(DebugContext);
  return <div className={opponent ? 'opponent-roster' : 'user-roster'}><h3><span>{opponent ? 'Opponent' : 'Your Team'}</span>{debug && <b>{power.toFixed(2)} PWR</b>}</h3><BroadcastRoster roster={roster} data={data} label={opponent ? 'Opponent roster' : 'Your roster'} /></div>;
}
function Tournament({ run, data, dispatch, onSimulate }: { run: RunState; data: GameData; dispatch: (action: RunAction) => void; onSimulate: () => void }) {
  const reducedMotion = useReducedMotion();
  const debug = useContext(DebugContext);
  const playRef = useRef<HTMLButtonElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const current = run.currentSeries ?? (run.recap ? run.history.at(-1)! : null);
  const revealed = run.recap && current ? totalRounds(current) : run.revealed;
  const complete = current ? revealed === totalRounds(current) : false;
  const ordinal = run.ordinal;
  useEffect(() => {
    if (run.pendingOpponent) playRef.current?.focus();
  }, [run.pendingOpponent]);
  useEffect(() => {
    if (!run.currentSeries) return;
    if (complete) { dispatch({ type: 'COMPLETE_SERIES', ordinal }); return; }
    if (reducedMotion) { dispatch({ type: 'SKIP' }); return; }
    const timer = setTimeout(() => dispatch({ type: 'REVEAL', ordinal }), playbackDelay(run.currentSeries.stage));
    return () => clearTimeout(timer);
  }, [run.currentSeries, complete, reducedMotion, ordinal, revealed, dispatch]);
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
  const opponent = current?.opponent ?? run.pendingOpponent?.opponent;
  const stage = current?.stage ?? run.stage;
  const band = opponent?.band ?? BANDS[stage];
  const opponentRoster = opponent && <MatchRoster roster={opponent.roster} data={data} opponent power={opponent.power} />;
  const userRoster = <MatchRoster roster={run.roster as CompleteRoster} data={data} power={power} />;
  return <div className="broadcast-dashboard">
    <div className="section-heading broadcast-heading"><div><h1>Champions</h1></div><span className="muted">Groups {run.groupWins}–{run.groupLosses}</span></div>
    <TournamentProgress run={run} stage={stage} />
    <section className="match-panel" aria-label={current ? 'Match broadcast' : 'Pre-match preview'}>
      <div className="match-top"><span className="eyebrow">{stageName[stage].toUpperCase()} <span className="separator">/</span> BEST OF {stage === 'final' ? '5' : '3'}</span>{debug && <span className="band-label">OPPONENT BAND {band[0].toFixed(2)}–{band[1].toFixed(2)}</span>}</div>
      {!current ? <div className="pre-match"><div className="preview-rosters">{opponentRoster}<div className="preview-play"><strong aria-label="versus">VS</strong><button ref={playRef} className="primary large" disabled={!opponent || !!run.error} onClick={onSimulate}>Play</button></div>{userRoster}</div></div> : <>
        <div className="match-body">
          <div className="match-rosters">{opponentRoster}<MapPreview mapId={activeMap?.map.mapId} index={activeMap?.index ?? 0} />{userRoster}</div>
          <div className="match-live">
            <div className="scoreboard"><div><h2>Your Team</h2>{debug && <span className="score-power">{power.toFixed(2)} PWR</span>}</div><div className="series-score"><strong className={complete ? current.winner === 'user' ? 'win-text' : 'loss-text' : ''}>{visibleScore[0]} : {visibleScore[1]}</strong><span>SERIES SCORE</span></div><div><h2>Opponent</h2>{debug && <span className="score-power">{opponent!.power.toFixed(2)} PWR</span>}</div></div>
            {finished.length > 0 && <section className="completed-maps" aria-label="Completed map scores">{finished.map(({ map, index }) => <MapScoreCard key={index} mapId={map.mapId} index={index} score={map.score} status={map.winner === 'user' ? 'win' : 'loss'} />)}</section>}
            <MapScoreCard mapId={activeMap?.map.mapId} index={activeMap?.index ?? 0} score={activeMap?.score ?? [0, 0]} status={complete ? current.winner === 'user' ? 'win' : 'loss' : 'live'} round={activeMap?.count ?? 0} seriesComplete={complete} />
            {(stage === 'sf' || stage === 'final') && <div className={`live-commentary ${moments.length ? '' : 'sr-only'}`} ref={feedRef} role="log" aria-label="Current map commentary" aria-live="polite" aria-relevant="additions" tabIndex={moments.length ? 0 : undefined}>{moments.map(event => <p className={`highlight ${event.side}`} key={`${activeMap!.index}:${event.round}`}><span><strong className="highlight-round">ROUND {event.round}</strong>{event.text}</span></p>)}</div>}
          </div>
        </div>
        <div className="match-actions"><p className={`broadcast-status ${complete ? current.winner === 'user' ? 'win-text' : 'loss-text' : 'sr-only'}`} role="status">{complete ? `${current.winner === 'user' ? 'SERIES WON' : 'SERIES LOST'} · ${current.score.join('–')}` : null}</p>{!complete && <button className="outline" onClick={() => dispatch({ type: 'SKIP' })}>Skip</button>}</div>
      </>}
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
          setExpandedSeriesId(expanded ? null : seriesId); setExpandedMapId(null);
        }}><span className={series.winner === 'user' ? 'history-win' : 'history-loss'}>{series.winner === 'user' ? 'Win' : 'Loss'}</span><span className="journey-stage">{seriesLabel}</span><strong className="journey-score">{series.score.join('–')}</strong><span className="journey-chevron" aria-hidden="true">⌄</span></button></h3>
        {expanded && <div id={panelId} className="journey-content">
          <BroadcastRoster roster={series.opponent.roster} data={data} label={`${seriesLabel} opponent roster`} />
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
function Results({ run, data, onRestart }: { run: RunState; data: GameData; onRestart: () => void }) {
  const [copyStatus, setCopyStatus] = useState('');
  const [fallback, setFallback] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (fallback) { textRef.current?.focus(); textRef.current?.select(); } }, [fallback]);
  const champion = run.status === 'champion';
  const copy = async () => {
    try { await navigator.clipboard.writeText(shareText(run, data)); setCopyStatus('Result copied.'); }
    catch { setFallback(true); setCopyStatus('Select and copy your result below.'); }
  };
  return <><section className={`result-hero ${champion ? 'champion' : ''}`}><div><h1>{champion ? <>WORLD <span>CHAMPIONS.</span></> : run.history.at(-1)?.stage === 'final' ? <span>RUNNER-UP.</span> : <span>ELIMINATED.</span>}</h1>{!champion && <p>{stageName[run.history.at(-1)!.stage]}</p>}</div><div className="result-art"><Trophy /></div></section>
    <section className="result-roster" aria-label="Your Team"><div className="roster-heading"><h2>Your Team</h2><span className="muted">{3 - run.rerolls}/3 rerolls used</span></div><RosterStrip roster={run.roster} data={data} mvpCardId={champion ? run.mvpCardId : null} /><TeamStrength roster={run.roster} data={data} /></section>
    <MatchHistory history={run.history} data={data} />
    <section className="result-actions" aria-label="Result actions"><div className="hero-actions"><button className="outline" onClick={copy}>Share Result</button><button className="primary" onClick={onRestart}>Play Again</button></div><p className={`copy-status ${copyStatus ? '' : 'sr-only'}`} role="status">{copyStatus}</p>{fallback && <label className="share-fallback">Your result<textarea ref={textRef} readOnly value={shareText(run, data)} rows={7} /></label>}</section>
  </>;
}

function Help({ onBack }: { onBack: () => void }) { return <section className="prose-page"><button className="text-button" onClick={onBack}>Back to the game</button><h1>How to <span>Play.</span></h1><h2>Draft with a plan.</h2><p>Each pick offers up to three historical Champions team versions. Clicking a team commits you to that team for the pick. Choose one eligible player and permanently lock a slot: Duelist, Initiator, Controller, Sentinel or Flex. You can pick in any order. You have three shared team rerolls for the entire draft, available before committing to a team.</p><h2>Roles are the rules.</h2><p>Core slots use the card’s historical primary role. Flex requires at least 20% event usage in two core roles and at least 80% known-role usage. A Flex-qualified player can fill their primary slot or Flex. The same person cannot appear twice, even from different years. Picks that would prevent a complete roster are unavailable.</p><h2>Survive the run.</h2><p>Win two group series before losing two, then win a quarterfinal, semifinal and best-of-five final. All other series are best of three. A map needs 13 rounds with a two-round lead, with overtime at 12–12. Every series draws a new fantasy opponent that excludes your five identities.</p><h2>Nothing is guaranteed.</h2><p>Draft quality drives your chances of winning. A strong roster is heavily favored, with tougher opponents as you progress. Strong teams can still lose.</p><h2>The moments that matter.</h2><p>Semifinals and finals reveal tactical commentary as rounds play. Skip moves straight to the recorded result.</p><h2>Pick up where you left off.</h2><p>Your browser saves each committed action. Opponents are saved before each preview. Press Play to begin; matches are recorded before animation, so refresh and Skip reveal the same results. Reduced-motion mode shows a static recap. Restart asks before discarding an active run. Completed series briefly show their score, then automatically open the next pre-match preview or your results. Play again returns to the starting screen; choose Play to begin a fresh run. No login or external service is needed.</p><button className="primary" onClick={onBack}>Back to the game</button></section>; }
function Credits({ data, onBack }: { data: GameData; onBack: () => void }) { return <section className="prose-page"><button className="text-button" onClick={onBack}>Back to the game</button><h1>BUILT FOR<br /><span>THE FANS.</span></h1><h2>Champs Mayhem</h2><p>An independent, free-to-play fan game inspired by the draft-and-tournament loop of LoLdle Worlds Mayhem. Interface, simulation, commentary templates and MVP mechanics are original to this project.</p><p>Not affiliated with or endorsed by Riot Games, VALORANT, the VALORANT Champions Tour, participating teams or players. Team and player names identify historical provenance. Fantasy match results and impact highlights are fictional.</p><h2>The historical pool</h2><p>Prepared Champions main-event cards from 2021–2026. Runtime data is supplied by this repository’s champions.json export, sourced from <a href="https://vct-reference.com/dataset" target="_blank" rel="noreferrer">VCT Reference’s dataset</a>. The game never fetches live esports statistics or recalculates historical ratings.</p><dl className="release-info"><div><dt>Dataset release</dt><dd>{data.data_version}</dd></div><div><dt>Schema / engine</dt><dd>1 / {ENGINE_VERSION}</dd></div><div><dt>Cards / team versions</dt><dd>{data.cards.length} / {data.team_versions.length}</dd></div></dl><p>Flex qualification is a gameplay threshold, not an official player classification.</p><button className="primary" onClick={onBack}>Back to the game</button></section>; }

export function App({ data, initial, initialSaveError, initialStorageWarning }: { data: GameData; initial: RunState | null; initialSaveError: string | null; initialStorageWarning: string | null }) {
  const [run, baseDispatch] = useReducer(commitRun, initial);
  const [debug, setDebug] = useState(false);
  const [page, setPage] = useState<Page>(initial ? 'game' : 'home');
  const [returnPage, setReturnPage] = useState<Page>(initial ? 'game' : 'home');
  const [saveError, setSaveError] = useState(initialSaveError);
  const [storageWarning, setStorageWarning] = useState(initialStorageWarning);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const dispatch = useCallback((action: RunAction) => {
    if (run) baseDispatch({ base: run, next: reduceRun(run, action, data) });
  }, [run, data]);
  const [runEpoch, setRunEpoch] = useState(0);
  const preparedFor = useRef<RunState | null>(null);
  useEffect(() => {
    if (!run || page !== 'game' || run.screen !== 'tournament' || run.status !== 'active' || run.currentSeries || run.pendingOpponent || run.recap || run.error || preparedFor.current === run) return;
    preparedFor.current = run;
    dispatch(prepareOpponentAction(run, data));
  }, [run, page, data, dispatch]);
  useEffect(() => {
    if (!run) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(run));
      // Retire the source only after its upgraded copy has been saved.
      if (run.legacySeriesCount !== undefined) localStorage.removeItem('champs-mayhem:v1.6');
    }
    catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Report a failed browser storage write to the player.
      setStorageWarning('This browser could not save your run. Keep this tab open to finish.');
    }
  }, [run]);
  useEffect(() => { mainRef.current?.focus(); }, [page, run?.screen]);
  useEffect(() => { if (confirmRestart) dialogRef.current?.showModal(); else dialogRef.current?.close(); }, [confirmRestart]);
  const start = () => {
    // Starting after confirmation retires incompatible saves so they cannot
    // reappear after this run ends and Play again clears the current key.
    try {
      for (const key of Object.keys(localStorage)) {
        if (/champs.*mayhem/i.test(key) && key !== SAVE_KEY) localStorage.removeItem(key);
      }
    } catch { setStorageWarning('Local saving is unavailable in this browser. Keep this tab open to finish your run.'); }
    baseDispatch({ base: run, next: createRun(crypto.getRandomValues(new Uint32Array(1))[0], data) });
    setRunEpoch(value => value + 1); setPage('game'); setSaveError(null); setConfirmRestart(false);
  };
  const navigate = (next: Page) => { setReturnPage(page === 'help' || page === 'credits' ? returnPage : page); setPage(next); };
  const restart = () => setConfirmRestart(true);
  const returnHome = () => {
    try { localStorage.removeItem(SAVE_KEY); }
    catch { setStorageWarning('This browser could not clear your saved run.'); }
    baseDispatch({ base: run, next: null });
    setPage('home');
    setReturnPage('home');
    setConfirmRestart(false);
  };
  return <DebugContext.Provider value={debug}><div className={`app-shell ${page === 'game' && run?.screen === 'tournament' && !saveError ? 'broadcast-shell' : ''}`}><a className="skip-link" href="#main">Skip to content</a><header className="site-header"><button className="brand" onClick={() => setPage('home')} aria-label="Champs Mayhem home"><Mark /><span>CHAMPS<br /><b>MAYHEM</b></span></button><div className="header-edition"><span className="edition-line" />CHAMPIONS 2021—2026</div><nav aria-label="Main navigation">{run && page !== 'game' && <button onClick={() => setPage('game')}>Resume run</button>}<button onClick={() => navigate('help')}>How to play</button><button onClick={() => navigate('credits')}>Credits</button>{run && page === 'game' && <button className="restart-button" onClick={restart}>Restart</button>}</nav></header><div className="debug-toolbar"><label><input type="checkbox" checked={debug} onChange={event => setDebug(event.target.checked)} />Debug: show power and ratings</label></div><main id="main" ref={mainRef} tabIndex={-1} className={page === 'home' ? 'home-main' : 'game-main'}>{storageWarning && <p className="notice" role="status">{storageWarning}</p>}{page === 'help' ? <Help onBack={() => setPage(returnPage)} /> : page === 'credits' ? <Credits data={data} onBack={() => setPage(returnPage)} /> : saveError ? <section className="save-error"><p className="eyebrow">SAVED RUN NEEDS ATTENTION</p><h1>LET’S START <span>FRESH.</span></h1><p role="alert">{saveError}</p><p>Your existing save has been kept. Confirm a new run to replace it with a compatible {ENGINE_VERSION} run.</p><button className="primary" onClick={restart}>Start a new run</button></section> : page === 'home' ? <Home data={data} run={run} onPlay={() => run ? setPage('game') : start()} onHelp={() => navigate('help')} /> : run ? <>{run.error && <div className="notice error" role="alert"><strong>We couldn’t continue this run.</strong><p>{run.error}</p><button className="outline" onClick={restart}>Restart draft</button></div>}{run.screen === 'draft' && <Draft key={`${runEpoch}:${pickCount(run.roster)}:${run.offers.join('|')}`} run={run} data={data} dispatch={dispatch} />}{run.screen === 'review' && <Review run={run} data={data} dispatch={dispatch} />}{run.screen === 'tournament' && <Tournament run={run} data={data} dispatch={dispatch} onSimulate={() => dispatch(prepareSeriesAction(run, data))} />}{run.screen === 'results' && <Results run={run} data={data} onRestart={returnHome} />}</> : null}</main><footer className="site-footer"><div><Mark small /><span>AN INDEPENDENT VALORANT FAN GAME.</span></div></footer><dialog ref={dialogRef} className="restart-dialog" aria-labelledby="restart-title" onCancel={() => setConfirmRestart(false)}><p className="eyebrow">A CLEAN SLATE</p><h2 id="restart-title">Draft a new legacy?</h2><p>Your current run will be replaced. Locked picks, results and rerolls will reset.</p><div><button className="outline" autoFocus onClick={() => setConfirmRestart(false)}>Keep current run</button><button className="primary" onClick={start}>Confirm new run</button></div></dialog></div></DebugContext.Provider>;
}
