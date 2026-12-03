import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { SLOTS, type CompleteRoster, type GameData, type PlayerCard, type PlayedSeries, type Roster, type RunState, type Slot, type Stage } from './engine/types.ts';
import { canReroll, eligibleSlots, getLegalSlots, unavailableReason } from './engine/draft.ts';
import { teamPower } from './engine/power.ts';
import { BANDS } from './engine/opponent.ts';
import { commentary, highlights } from './engine/simulation.ts';
import { commitRun, createRun, pickCount, prepareSeriesAction, reduceRun, totalRounds, type RunAction } from './engine/state.ts';
import { SAVE_KEY } from './engine/save.ts';
import { shareText } from './engine/share.ts';

const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const stageName: Record<Stage, string> = { group: 'Group stage', qf: 'Quarterfinal', sf: 'Semifinal', final: 'Grand Final' };
type Page = 'home' | 'game' | 'help' | 'credits';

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

function RosterStrip({ roster, data, reveal = false }: { roster: Roster; data: GameData; reveal?: boolean }) {
  return <div className="roster-strip">{SLOTS.map(slot => {
    const card = roster[slot] ? data.cardById.get(roster[slot]!) : null;
    return <div className={`roster-slot ${card ? 'locked' : ''}`} key={slot}>
      <span className="slot-label"><RoleIcon slot={slot} />{title(slot)}<span className="slot-state">{card ? 'LOCKED' : 'OPEN'}</span></span>
      <strong>{card?.handle ?? 'Awaiting pick'}</strong>
      <span className="muted">{card ? `${card.team_name} · ${card.year}` : 'Your next difference maker'}</span>
      {card && reveal && <span className="slot-power">{card.overall_rating!.toFixed(2)} <small>POWER</small></span>}
    </div>;
  })}</div>;
}
function RosterTable({ roster, data, label }: { roster: CompleteRoster; data: GameData; label: string }) {
  return <div className="roster-table" aria-label={label}>{SLOTS.map(slot => {
    const c = data.cardById.get(roster[slot])!;
    return <div className="player-line" key={slot}><RoleIcon slot={slot} /><div className="player-identity"><span className="tiny-label">{title(slot)}</span><strong>{c.handle}</strong><span className="muted">{c.team_name} · {c.year}</span></div><div className="player-role"><span>{title(c.primary_role)}</span>{eligibleSlots(c).includes('flex') && <span className="flex-badge">FLEX</span>}</div><strong className="numeric">{c.overall_rating!.toFixed(2)}</strong></div>;
  })}</div>;
}
function Home({ data, run, onPlay, onHelp }: { data: GameData; run: RunState | null; onPlay: () => void; onHelp: () => void }) {
  return <>
    <section className="hero">
      <div className="hero-copy"><div className="eyebrow"><span className="short-line" /> THE ULTIMATE CROSS-ERA DRAFT</div><h1>BUILD A TEAM.<br />BREAK THE<br /><span>BRACKET.</span></h1><p>Five players. Six years of Champions.<br />One shot at a legacy of your own.</p><div className="hero-actions"><button className="primary large" onClick={onPlay}>{run ? 'Resume your run' : 'Draft your roster'}<span className="button-notch" /></button><button className="text-button" onClick={onHelp}>How it works <span className="circle-info">i</span></button></div><div className="hero-meta"><span>FREE TO PLAY</span><span>2–5 MIN PER RUN</span><span>NO SIGN-UP</span></div></div>
      <div className="hero-art"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="art-cross cross-one">+</div><div className="art-cross cross-two">+</div><div className="art-label">HISTORY IS YOUR PLAYER POOL.</div><div className="trophy-glow" /><Trophy /><div className="art-stamp"><span>CHAMPIONS</span><strong>2021—2026</strong></div><div className="hero-role-row">{SLOTS.map(slot => <span key={slot} title={title(slot)}><RoleIcon slot={slot} /></span>)}</div><div className="art-caption">THE GREATS NEVER PLAYED TOGETHER. <span>UNTIL NOW.</span></div></div>
    </section>
    <section className="home-steps" aria-label="The road to Champions"><div><span className="step-index">01 / THE DRAFT</span><h2>Know your players.</h2><p>Pick from historical team versions. Lock four core roles and one Flex.</p></div><div><span className="step-index">02 / THE RUN</span><h2>Earn every round.</h2><p>Fresh fantasy opponents. A group stage. Three knockout rounds.</p></div><div><span className="step-index">03 / THE LEGACY</span><h2>Lift the trophy.</h2><p>Go all the way, crown your tournament MVP, then share your five.</p></div></section>
    <div className="home-bottom"><span>{data.cards.filter(c => c.draft_eligible).length} HISTORICAL PLAYER CARDS <span className="muted">/</span> {data.team_versions.length} TEAM VERSIONS</span><span>YOUR KNOWLEDGE. YOUR ROSTER. YOUR RUN.</span></div>
  </>;
}
function TeamOffer({ id, data, run, onOpen }: { id: string; data: GameData; run: RunState; onOpen: () => void }) {
  const team = data.teamById.get(id)!;
  const cards = team.player_card_ids.map(cardId => data.cardById.get(cardId)!);
  const eligible = cards.filter(c => getLegalSlots(c, run.roster, data).length).length;
  const initials = team.name.replace(/[^a-zA-Z0-9 ]/g, '').split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
  return <article className="team-offer"><div className="team-top"><span className="team-initials" aria-hidden="true">{initials}</span><Pill>CHAMPIONS {team.year}</Pill></div><h2>{team.name}</h2><p className="team-subtitle">Historical team version <span>· {eligible} eligible</span></p><div className="team-player-list">{cards.map(c => {
    const legal = getLegalSlots(c, run.roster, data);
    return <div key={c.id} className={`preview-player ${legal.length ? '' : 'unavailable'}`}><RoleIcon slot={c.primary_role === 'unknown' ? 'flex' : c.primary_role} /><span className="preview-identity"><strong>{c.handle}</strong><span>{title(c.primary_role)}</span>{!legal.length && <span className="unavailable-reason"><svg width="10" height="12" viewBox="0 0 12 14" fill="none" stroke="currentColor" aria-label="Locked"><rect x="1" y="6" width="10" height="7" /><path d="M3 6V4a3 3 0 0 1 6 0v2" /></svg>{unavailableReason(c, run.roster, data)}</span>}</span>{eligibleSlots(c).includes('flex') && <span className="flex-badge">FLEX</span>}</div>;
  })}</div><button className="outline team-choose" onClick={onOpen} aria-label={`Choose ${team.name} ${team.year}`}>View eligible players <span>{eligible}</span></button></article>;
}
function Draft({ run, data, dispatch }: { run: RunState; data: GameData; dispatch: (action: RunAction) => void }) {
  const [teamId, setTeamId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const pickerRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (teamId) pickerRef.current?.focus(); }, [teamId]);
  const chooseCard = (card: PlayerCard) => {
    setSelected(card.id);
    const slots = getLegalSlots(card, run.roster, data);
    setSelectedSlot(slots.length === 1 ? slots[0] : null);
  };
  const card = selected ? data.cardById.get(selected)! : null;
  return <>
    <div className="section-heading"><div><p className="eyebrow">THE DRAFT / PICK {pickCount(run.roster) + 1} OF 5</p><h1>FIVE PICKS. <span>NO TAKEBACKS.</span></h1><p>Choose a team version, find your player, lock their role.</p></div><div className="reroll-control"><span>Need a different pool?</span><button className="outline" disabled={!canReroll(run.roster, data, run.offers) || run.rerolls === 0} onClick={() => { dispatch({ type: 'REROLL', offersKey: run.offers.join('|') }); setTeamId(null); setSelected(null); }}><span aria-hidden="true">⟳</span> Reroll teams <b>{run.rerolls}/3</b></button></div></div>
    {teamId ? <section className="picker-panel"><button className="text-button" onClick={() => { setTeamId(null); setSelected(null); }}>Back to teams</button><div className="picker-heading"><h2 tabIndex={-1} ref={pickerRef}>{data.teamById.get(teamId)!.name} <span className="muted">/ {data.teamById.get(teamId)!.year}</span></h2><Pill>RATINGS HIDDEN UNTIL REVIEW</Pill></div><div className="picker-players">{data.teamById.get(teamId)!.player_card_ids.map(id => data.cardById.get(id)!).filter(c => getLegalSlots(c, run.roster, data).length).map(c => <button key={c.id} className={`picker-player ${selected === c.id ? 'selected' : ''}`} aria-pressed={selected === c.id} onClick={() => chooseCard(c)}><RoleIcon slot={c.primary_role as Slot} /><strong>{c.handle}</strong><span>{title(c.primary_role)}{eligibleSlots(c).includes('flex') ? ' · Flex qualified' : ''}</span><span className="select-dot" /></button>)}</div>
      {card && <div className="pick-confirmation"><div><span className="tiny-label">ASSIGN {card.handle.toUpperCase()} TO</span><fieldset><legend className="sr-only">Choose assigned slot for {card.handle}</legend>{getLegalSlots(card, run.roster, data).map(slot => <label key={slot} className={`slot-choice ${selectedSlot === slot ? 'chosen' : ''}`}><input type="radio" name="slot" value={slot} checked={selectedSlot === slot} onChange={() => setSelectedSlot(slot)} /><RoleIcon slot={slot} />{title(slot)}</label>)}</fieldset>{!selectedSlot && <p className="choice-hint">Choose one role before locking your pick.</p>}</div><button className="primary" disabled={!selectedSlot} onClick={() => { if (selectedSlot) dispatch({ type: 'PICK', cardId: card.id, slot: selectedSlot, pick: pickCount(run.roster) }); setTeamId(null); setSelected(null); setSelectedSlot(null); }}>Lock {card.handle}</button></div>}
    </section> : <div className="team-grid">{run.offers.map(id => <TeamOffer key={id} id={id} data={data} run={run} onOpen={() => { setTeamId(id); setSelected(null); }} />)}</div>}
    <div className="roster-heading"><h2>Your five</h2><span className="muted">{pickCount(run.roster)}/5 locked <span className="separator">/</span> Ratings revealed at review</span></div><RosterStrip roster={run.roster} data={data} /><p className="draft-note">Your picks are permanent. Flex requires at least 20% usage in two roles and 80% known-role usage. A player can appear only once, across all years.</p>
  </>;
}
function Review({ run, data, dispatch }: { run: RunState; data: GameData; dispatch: (action: RunAction) => void }) {
  const power = teamPower(SLOTS.map(s => data.cardById.get(run.roster[s]!)!.overall_rating!));
  return <><div className="section-heading"><div><p className="eyebrow">DRAFT COMPLETE / YOUR STARTING FIVE</p><h1>THIS IS <span>YOUR TEAM.</span></h1><p>The picks are locked. Time to make your run.</p></div><Pill coral>READY FOR CHAMPIONS</Pill></div><div className="review-layout"><div><RosterTable roster={run.roster as CompleteRoster} data={data} label="Your locked roster" /><div className="information-box"><h3>Power, explained.</h3><p>Each card’s Power comes from that player’s historical Champions performance. Team power is the mean of your five cards, minus a weak-link penalty. Event rating is a separate historical statistic.</p><p>Per-map form changes temporarily. Every round is a new chance.</p></div></div><aside className="power-panel"><span className="eyebrow">TEAM POWER</span><strong className="big-power">{power.power.toFixed(2)}</strong><div><span>Mean player Power</span><b>{power.mean.toFixed(2)}</b></div><div><span>Weak-link penalty</span><b>−{power.penalty.toFixed(2)}</b></div><div><span>Rerolls used</span><b>{3 - run.rerolls}/3</b></div><button className="primary" onClick={() => dispatch({ type: 'START_TOURNAMENT' })}>Start Champions</button><p>Two group wins to qualify.<br />Three knockout rounds to make history.</p></aside></div></>;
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
function SeriesRecap({ series, data, revealed }: { series: PlayedSeries; data: GameData; revealed: number }) {
  const maps = publicMaps(series, revealed);
  return <div className="maps-list">{maps.map(({ map, index, count, score, complete }) => <section className="map-row" key={index}><div className="map-score"><span>MAP {index + 1}</span><strong className={complete && map.winner === 'user' ? 'win-text' : ''}>{score[0]} <span>:</span> {score[1]}</strong><span>{complete ? map.winner === 'user' ? 'WIN' : 'LOSS' : 'LIVE'}</span></div>{highlights(map, series.stage).filter(e => e.round <= count).map(event => <p className={`highlight ${event.side}`} key={event.round}><span className="highlight-marker">{event.tier === 'decisive' ? '◆' : '◇'}</span>{commentary(event, data.cardById.get(event.cardId)!)}</p>)}</section>)}</div>;
}
function Tournament({ run, data, dispatch, onSimulate }: { run: RunState; data: GameData; dispatch: (action: RunAction) => void; onSimulate: () => void }) {
  const [reducedMotion, setReducedMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const current = run.currentSeries;
  const complete = current ? run.revealed === totalRounds(current) : false;
  const ordinal = run.ordinal;
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const listener = () => setReducedMotion(query.matches);
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }, []);
  useEffect(() => {
    if (!current || complete) return;
    if (reducedMotion) { dispatch({ type: 'SKIP' }); return; }
    const timer = setInterval(() => dispatch({ type: 'REVEAL', ordinal }), 110);
    return () => clearInterval(timer);
  }, [current, complete, reducedMotion, ordinal, dispatch]);
  const power = teamPower(SLOTS.map(s => data.cardById.get(run.roster[s]!)!.overall_rating!)).power;
  const visible = current ? publicMaps(current, run.revealed) : [];
  const visibleScore = [visible.filter(m => m.complete && m.map.winner === 'user').length, visible.filter(m => m.complete && m.map.winner === 'opponent').length];
  const band = BANDS[run.stage];
  return <><div className="section-heading"><div><p className="eyebrow">THE ROAD TO CHAMPIONS</p><h1>MAKE EVERY <span>ROUND COUNT.</span></h1><p>Groups {run.groupWins}–{run.groupLosses} <span className="separator">/</span> {current ? `Series ${run.ordinal}` : 'Your next challenge awaits'}</p></div><Pill>ROSTER LOCKED</Pill></div><div className="tournament-layout"><aside className="stage-ladder" aria-label="Tournament progress">{(['group', 'qf', 'sf', 'final'] as Stage[]).map((stage, i) => <div key={stage} className={`ladder-step ${run.stage === stage ? 'current' : ''} ${(['group', 'qf', 'sf', 'final'] as Stage[]).indexOf(run.stage) > i ? 'passed' : ''}`}><span className="ladder-dot">{(['group', 'qf', 'sf', 'final'] as Stage[]).indexOf(run.stage) > i ? '✓' : String(i + 1).padStart(2, '0')}</span><div><strong>{stageName[stage]}</strong><span>{stage === 'group' ? '2 wins to qualify' : stage === 'final' ? 'Best of 5' : 'Best of 3'}</span><small>{BANDS[stage][0].toFixed(2)}–{BANDS[stage][1].toFixed(2)} POWER</small></div></div>)}<div className="ladder-trophy"><Trophy small /><span>ONE TROPHY. YOUR FIVE.</span></div></aside><section className="match-panel"><div className="match-top"><span className="eyebrow">{stageName[run.stage].toUpperCase()}</span><Pill>BEST OF {run.stage === 'final' ? '5' : '3'}</Pill></div><div className="scoreboard"><div><span className="tiny-label">YOUR ROSTER</span><h2>Your five</h2><span className="team-power">{power.toFixed(2)} <small>POWER</small></span></div><div className="series-score"><strong>{current ? `${visibleScore[0]} : ${visibleScore[1]}` : 'VS'}</strong><span>SERIES SCORE</span></div><div><span className="tiny-label">FANTASY OPPONENT</span><h2>{current?.opponent.label ?? `Challenger ${run.ordinal + 1}`}</h2><span className="team-power">{current ? current.opponent.power.toFixed(2) : '—'} <small>POWER</small></span></div></div><div className="band-notice">STAGE BAND <b>{band[0].toFixed(2)}–{band[1].toFixed(2)}</b><span>BASE POWER / HARD CEILING 90.00</span></div>
      {current ? <><div className="match-reveal"><SeriesRecap series={current} data={data} revealed={run.revealed} />{complete && <p className={`series-outcome ${current.winner === 'user' ? 'win-text' : ''}`} role="status">{current.winner === 'user' ? 'SERIES WON' : 'SERIES LOST'} · {current.score[0]}–{current.score[1]}</p>}</div><div className="match-actions">{complete ? <button className="primary" onClick={() => dispatch({ type: 'ADVANCE', ordinal: run.ordinal })}>{run.stage === 'final' || current.winner === 'opponent' && (run.stage !== 'group' || run.groupLosses === 1) ? 'View results' : 'Advance'}</button> : <><span className="muted">Revealing recorded rounds…</span><button className="outline" onClick={() => dispatch({ type: 'SKIP' })}>Skip animation</button></>}</div><details className="opponent-details"><summary>View {current.opponent.label} roster <span>HISTORICAL PROVENANCE</span></summary><RosterTable roster={current.opponent.roster} data={data} label="Opponent roster" /></details></> : <div className="match-ready"><div className="match-emblem"><Mark /></div><h3>A fresh challenger. A clean scoreboard.</h3><p>A new five-player fantasy roster will be drawn from the historical pool. No mirrors. No adaptive difficulty.</p><button className="primary" disabled={!!run.error} onClick={onSimulate}>Simulate {stageName[run.stage]}</button></div>}
    </section></div>{run.history.length > 0 && <MatchHistory history={run.history} data={data} />}<details className="your-roster-details"><summary>Your locked roster · {power.toFixed(2)} Power</summary><RosterStrip roster={run.roster} data={data} reveal /></details></>;
}
function MatchHistory({ history, data }: { history: PlayedSeries[]; data: GameData }) {
  return <section className="history"><div className="roster-heading"><h2>Your path</h2><span className="muted">The results are written.</span></div>{history.map(series => <details key={series.opponent.id}><summary><span className={series.winner === 'user' ? 'history-win' : 'history-loss'}>{series.winner === 'user' ? 'W' : 'L'}</span><strong>{stageName[series.stage]}</strong><span>{series.opponent.label} · {series.opponent.power.toFixed(2)} Power</span><b>{series.score[0]}–{series.score[1]}</b></summary><SeriesRecap series={series} data={data} revealed={totalRounds(series)} /></details>)}</section>;
}
function Results({ run, data, onRestart }: { run: RunState; data: GameData; onRestart: () => void }) {
  const [copyStatus, setCopyStatus] = useState('');
  const [fallback, setFallback] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (fallback) { textRef.current?.focus(); textRef.current?.select(); } }, [fallback]);
  const champion = run.status === 'champion';
  const mvp = champion && run.mvpCardId ? data.cardById.get(run.mvpCardId)! : null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(shareText(run, data)); setCopyStatus('Result copied.'); }
    catch { setFallback(true); setCopyStatus('Select and copy your result below.'); }
  };
  return <><section className={`result-hero ${champion ? 'champion' : ''}`}><div><p className="eyebrow">{champion ? 'THE TROPHY IS YOURS' : 'EVERY RUN WRITES A STORY'}</p><h1>{champion ? <>WORLD<br /><span>CHAMPIONS.</span></> : run.history.at(-1)?.stage === 'final' ? <>SO CLOSE.<br /><span>RUNNER-UP.</span></> : <>THE RUN<br /><span>ENDS HERE.</span></>}</h1><p>{champion ? 'Five picks. One unforgettable run. You made history.' : `Eliminated in the ${stageName[run.history.at(-1)!.stage].toLowerCase()}. Your next five could change everything.`}</p><div className="hero-actions"><button className="primary" onClick={onRestart}>Play again</button><button className="outline" onClick={copy}>Copy result</button></div><p className="copy-status" role="status">{copyStatus}</p></div><div className="result-art"><Trophy /></div></section>{fallback && <label className="share-fallback">Your result<textarea ref={textRef} readOnly value={shareText(run, data)} rows={7} /></label>}{mvp && <div className="mvp-card"><span className="mvp-icon">✦</span><div><p className="eyebrow">TOURNAMENT MVP</p><h2>{mvp.handle} <span>’{String(mvp.year).slice(-2)}</span></h2><p>{mvp.team_name} · {title(SLOTS.find(s => run.roster[s] === mvp.id)!)}</p></div><Pill coral>CHAMPION’S DIFFERENCE MAKER</Pill></div>}<div className="roster-heading"><h2>The roster behind the run</h2><span className="muted">{3 - run.rerolls}/3 rerolls used</span></div><RosterStrip roster={run.roster} data={data} reveal /><MatchHistory history={run.history} data={data} /></>;
}

function Help({ onBack }: { onBack: () => void }) { return <section className="prose-page"><button className="text-button" onClick={onBack}>Back to the game</button><p className="eyebrow">THE PLAYBOOK</p><h1>FIVE PLAYERS.<br /><span>ONE TROPHY.</span></h1><h2>Draft with a plan.</h2><p>Each pick offers up to three historical Champions team versions. Choose one eligible player and permanently lock a slot: Duelist, Initiator, Controller, Sentinel or Flex. You can pick in any order. You have three shared team rerolls for the entire draft.</p><h2>Roles are the rules.</h2><p>Core slots use the card’s historical primary role. Flex requires at least 20% event usage in two core roles and at least 80% known-role usage. A Flex-qualified player fills their primary slot or Flex with the same Power. The same person cannot appear twice, even from different years. Picks that would prevent a complete roster are unavailable.</p><h2>Know the numbers.</h2><p>Player Power uses the prepared historical overall rating. Your team Power is the mean of your five, minus 0.25 × max(0, mean − weakest player − 8). Ratings stay hidden until review. Power uses two decimal places. A player’s original event rating is a different statistic.</p><h2>Survive the run.</h2><p>Win two group series before losing two, then win a quarterfinal, semifinal and best-of-five final. All other series are best of three. A map needs 13 rounds with a two-round lead, with overtime at 12–12. Every series draws a new fantasy opponent that excludes your five identities.</p><div className="help-bands">{Object.entries(BANDS).map(([s, band]) => <div key={s}><span>{stageName[s as Stage]}</span><b>{band[0].toFixed(2)}–{band[1].toFixed(2)}</b></div>)}</div><h2>Nothing is guaranteed.</h2><p>Each player independently gets temporary form from −8.00 to +8.00 per map. The round-win probability is 1 / (1 + exp(−power difference / 32)). No adaptive difficulty, scripted outcomes or automatic wins. Base opponent Power never exceeds 90.00.</p><h2>The moments that matter.</h2><p>Each played round credits one winning player with routine, impact or decisive contribution. Only semifinals and finals reveal up to three non-routine highlights per map, in chronological order. These are fictional events, not real kills or combat statistics.</p><h2>One champion MVP.</h2><p>Only a championship-winning roster receives an MVP. Contributions from every played round count, including rounds in lost maps. Group and quarterfinal contributions have weight 1, semifinals 1.25 and the final 1.5. Ties use final contribution, then semifinal contribution, credited round count and card ID. Player Power never breaks a tie.</p><h2>Pick up where you left off.</h2><p>Your browser saves each committed action. Matches are recorded before animation; refresh and Skip reveal the same results. Reduced-motion mode shows a static recap. Restart asks before discarding a run. No login or external service is needed.</p><button className="primary" onClick={onBack}>Back to the game</button></section>; }
function Credits({ data, onBack }: { data: GameData; onBack: () => void }) { return <section className="prose-page"><button className="text-button" onClick={onBack}>Back to the game</button><p className="eyebrow">INDEPENDENTLY MADE / HISTORICALLY INSPIRED</p><h1>BUILT FOR<br /><span>THE FANS.</span></h1><h2>Champs Mayhem</h2><p>An independent, free-to-play fan game inspired by the draft-and-tournament loop of LoLdle Worlds Mayhem. Interface, simulation, commentary templates and MVP mechanics are original to this project.</p><p>Not affiliated with or endorsed by Riot Games, VALORANT, the VALORANT Champions Tour, participating teams or players. Team and player names identify historical provenance. Fantasy match results and impact highlights are fictional.</p><h2>The historical pool</h2><p>Prepared Champions main-event cards from 2021–2026. Runtime data is supplied by this repository’s champions.json export, sourced from <a href="https://vct-reference.com/dataset" target="_blank" rel="noreferrer">VCT Reference’s dataset</a>. The game never fetches live esports statistics or recalculates historical ratings.</p><dl className="release-info"><div><dt>Dataset release</dt><dd>{data.data_version}</dd></div><div><dt>Rating version</dt><dd>{data.rating_version}</dd></div><div><dt>Schema / engine</dt><dd>1 / v1.3</dd></div><div><dt>Cards / team versions</dt><dd>{data.cards.length} / {data.team_versions.length}</dd></div></dl><p>Power is a game-specific metric. Flex qualification is a gameplay threshold, not an official player classification.</p><button className="primary" onClick={onBack}>Back to the game</button></section>; }

export function App({ data, initial, initialSaveError, initialStorageWarning }: { data: GameData; initial: RunState | null; initialSaveError: string | null; initialStorageWarning: string | null }) {
  const [run, baseDispatch] = useReducer(commitRun, initial);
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
  useEffect(() => {
    if (!run) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(run)); }
    catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Report a failed browser storage write to the player.
      setStorageWarning('This browser could not save your run. Keep this tab open to finish.');
    }
  }, [run]);
  useEffect(() => { mainRef.current?.focus(); }, [page, run?.screen]);
  useEffect(() => { if (confirmRestart) dialogRef.current?.showModal(); else dialogRef.current?.close(); }, [confirmRestart]);
  const start = () => { baseDispatch({ base: run, next: createRun(crypto.getRandomValues(new Uint32Array(1))[0], data) }); setRunEpoch(value => value + 1); setPage('game'); setSaveError(null); setConfirmRestart(false); };
  const navigate = (next: Page) => { setReturnPage(page === 'help' || page === 'credits' ? returnPage : page); setPage(next); };
  const restart = () => setConfirmRestart(true);
  return <div className="app-shell"><a className="skip-link" href="#main">Skip to content</a><header className="site-header"><button className="brand" onClick={() => setPage('home')} aria-label="Champs Mayhem home"><Mark /><span>CHAMPS<br /><b>MAYHEM</b></span></button><div className="header-edition"><span className="edition-line" />CHAMPIONS 2021—2026</div><nav aria-label="Main navigation">{run && page !== 'game' && <button onClick={() => setPage('game')}>Resume run</button>}<button onClick={() => navigate('help')}>How to play</button><button onClick={() => navigate('credits')}>Credits</button>{run && page === 'game' && <button className="restart-button" onClick={restart}>Restart</button>}</nav></header><main id="main" ref={mainRef} tabIndex={-1} className={page === 'home' ? 'home-main' : 'game-main'}>{storageWarning && <p className="notice" role="status">{storageWarning}</p>}{page === 'help' ? <Help onBack={() => setPage(returnPage)} /> : page === 'credits' ? <Credits data={data} onBack={() => setPage(returnPage)} /> : saveError ? <section className="save-error"><p className="eyebrow">SAVED RUN NEEDS ATTENTION</p><h1>LET’S START <span>FRESH.</span></h1><p role="alert">{saveError}</p><p>Your existing save has been kept. Confirm a new run to replace it with a compatible v1.3 run.</p><button className="primary" onClick={restart}>Start a new run</button></section> : page === 'home' ? <Home data={data} run={run} onPlay={() => run ? setPage('game') : start()} onHelp={() => navigate('help')} /> : run ? <>{run.error && <div className="notice error" role="alert"><strong>We couldn’t continue this run.</strong><p>{run.error}</p><button className="outline" onClick={restart}>Restart draft</button></div>}{run.screen === 'draft' && <Draft key={runEpoch} run={run} data={data} dispatch={dispatch} />}{run.screen === 'review' && <Review run={run} data={data} dispatch={dispatch} />}{run.screen === 'tournament' && <Tournament run={run} data={data} dispatch={dispatch} onSimulate={() => dispatch(prepareSeriesAction(run, data))} />}{run.screen === 'results' && <Results run={run} data={data} onRestart={restart} />}</> : null}</main><footer className="site-footer"><div><Mark small /><span>AN INDEPENDENT VALORANT FAN GAME.</span></div><span>HISTORICAL PLAYERS. FICTIONAL MATCHES. <b>REAL WHAT-IFS.</b></span></footer><dialog ref={dialogRef} className="restart-dialog" aria-labelledby="restart-title" onCancel={() => setConfirmRestart(false)}><p className="eyebrow">A CLEAN SLATE</p><h2 id="restart-title">Draft a new legacy?</h2><p>Your current run will be replaced. Locked picks, results and rerolls will reset.</p><div><button className="outline" autoFocus onClick={() => setConfirmRestart(false)}>Keep current run</button><button className="primary" onClick={start}>Confirm new run</button></div></dialog></div>;
}
