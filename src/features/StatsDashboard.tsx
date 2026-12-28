import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SLOTS, type PlayerCard } from '../engine/types.ts';
import { PlayerPortrait } from '../components/Players.tsx';
import { usePlayerDetails } from './Progression.tsx';
import type { ArchivedRun } from './progression.ts';
import {
  completed, completionDay, daily, drafting, drafts, inRange, localDay, monday,
  overview, players, timeline, type PlayerRow, type Tally
} from './stats.ts';
import './stats.css';

type Streak = ReturnType<typeof daily>;
type Details = Parameters<typeof usePlayerDetails>[0];
type Open = ReturnType<typeof usePlayerDetails>['openCard'];
type Picks = ReturnType<typeof drafts>;
const percent = (value: number, total: number) => total ? Math.round(100 * value / total) + '%' : '—';
const rate = (row: Tally) => percent(row.wins, row.played);
const roleName = (role: string) => role[0].toUpperCase() + role.slice(1);

export function useDailyStats(runs: ArchivedRun[]) {
  const [today, setToday] = useState(() => localDay(new Date()));
  const [celebrate, setCelebrate] = useState<number>();
  useEffect(() => {
    let timer: number;
    function update() {
      window.clearTimeout(timer);
      const now = new Date();
      setToday(localDay(now));
      const next = new Date(now);
      next.setHours(24,0,0,0);
      timer = window.setTimeout(update, next.getTime() - now.getTime() + 20);
    }
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, []);
  const entries = useMemo(() => completed(runs), [runs]);
  const streak = useMemo(() => daily(entries, today), [entries, today]);
  const markWin = useCallback((entry: ArchivedRun) => {
    const day = completionDay(entry);
    if (!streak.wins.has(day) && day === localDay(new Date())) setCelebrate(day);
  }, [streak]);
  return { entries, streak, celebrate, markWin };
}

function Flame() {
  return <svg width="20" height="22" viewBox="0 0 24 26" fill="currentColor" aria-hidden="true">
    <path d="M11 1C13 8 3 10 3 17a9 9 0 0 0 18 0c0-4-1-6-3-8 .1 3-1 4-2 4 1-5-1-9-5-12Zm1 22c-4-1-4-4 0-9 0 3 4 4 3 7-.4 1-1 2-3 2Z"/>
  </svg>;
}

function Calendar({ streak }: {streak: Streak}) {
  return <div className="daily">
    <div className="stat-line"><h2>Daily win streak</h2><small>All time</small></div>
    <div className="daily-numbers"><Flame/><strong>{streak.current}</strong> current <strong>{streak.best}</strong> personal best</div>
    <div className="week">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((name,i) => {
      const day = monday(streak.today) + i;
      const win = streak.wins.has(day);
      const state = win ? 'Champion' : day > streak.today ? 'Upcoming' : day === streak.today ? 'Pending' : 'Missed';
      return <span key={name} data-day={state} aria-current={day === streak.today ? 'date' : undefined}>
        {name}{win ? <Flame/> : <i/>}<span className="sr-only">{state}</span>
      </span>;
    })}</div>
    <p>{streak.secured ? 'Championship secured today' : 'No championship yet today'}</p>
  </div>;
}

export function StreakButton({streak, celebrate}: {streak:Streak, celebrate?:number}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button className="daily-button" aria-label={`Daily win streak: ${streak.current}`} aria-haspopup="dialog"
      data-secured={streak.secured} onClick={() => dialog.current?.showModal()}>
      <span key={celebrate} className={celebrate === streak.today ? 'ignite' : ''}><Flame/></span>{streak.current}
    </button>
    <dialog className="feature-dialog daily-popup" aria-label="Daily win streak" ref={dialog}>
      <button className="dialog-close outline" aria-label="Close streak" onClick={() => dialog.current?.close()}>×</button>
      <Calendar streak={streak}/>
    </dialog>
  </>;
}

function Tiles({items}: {items:[string, ReactNode, string?][]}) {
  return <div className="stat-tiles">{items.map(([label,value,tone]) =>
    <div key={label}><span>{label}</span><strong key={String(value)} className={tone}>{value}</strong></div>
  )}</div>;
}
function Records({items}: {items:[string, ReactNode][]}) {
  return <dl>{items.map(([name,value]) => <div key={name} className="stat-line"><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}
function Bar({label, count, max, children}: {label:string,count:number,max:number,children?:ReactNode}) {
  return <div className="stat-bar">
    <span>{label}</span><span className="stat-track"><i style={{width:(max ? count/max*100 : 0)+'%'}}/></span>
    {children ?? <b>{count}</b>}
  </div>;
}

function Trend({entries,days}: {entries:ArchivedRun[],days:number}) {
  const [metric,setMetric] = useState('Tournament win rate');
  const {interval,points} = useMemo(() => timeline(entries,days), [entries,days]);
  const isRate = metric === 'Tournament win rate';
  const values = points.map(([,row]) => isRate ? row.wins/row.played*100 : metric === 'Championships won' ? row.wins : row.played);
  const max = isRate ? 100 : Math.max(1,...values);
  const label = (value:number) => Math.round(value)+(isRate?'%':'');
  const date = (day:number) => new Date(day*86400000).toLocaleDateString(undefined,{
    month:'short', day:days ? 'numeric' : undefined, year:days ? undefined : 'numeric', timeZone:'UTC'
  });
  // Spread points by calendar time, including periods with no tournaments.
  const firstDay = points[0]?.[0];
  const span = points.length ? points.at(-1)![0] - firstDay : 0;
  const coords = values.map((value,i) => [
    span ? 8 + 304 * (points[i][0] - firstDay) / span : 160,
    105 - 94 * value / max
  ]);
  return <article className="trend">
    <div className="stat-line"><h2>Performance over time</h2>
      <select aria-label="Chart metric" value={metric} onChange={e=>setMetric(e.target.value)}>
        {['Tournament win rate','Championships won','Tournaments played'].map(item=><option key={item}>{item}</option>)}
      </select>
    </div>
    {points.length ? <div key={metric} className={isRate?'teal':metric === 'Championships won'?'gold':''}>
      <div className="stat-line"><small>{interval}</small><b>{label(max)}</b></div>
      <svg viewBox="0 0 320 116" role="img" aria-label={metric}>
        {[11,58,105].map(y=><path key={y} d={`M0 ${y}H320`} stroke="var(--line)"/>)}
        <polyline points={coords.join(' ')} stroke="currentColor" fill="none" strokeWidth="2"/>
        {coords.map(([x,y],i)=><circle key={i} cx={x} cy={y} r="4" fill="currentColor">
          <title>{date(points[i][0])} · {label(values[i])}</title>
        </circle>)}
      </svg>
      <div className="stat-line"><span>{date(points[0][0])}</span>{points.length>1 && <span>{date(points.at(-1)![0])}</span>}</div>
      <details><summary>Chart values</summary>{points.map(([day],i)=><div className="stat-line" key={day}>{date(day)}<b>{label(values[i])}</b></div>)}</details>
    </div> : <p>No dated tournaments in this range.</p>}
  </article>;
}

function Overview({entries,days,streak}: {entries:ArchivedRun[],days:number,streak:Streak}) {
  const {tournaments, maps, stages, longest, rolls, used} = useMemo(() => overview(entries), [entries]);
  const dates = daily(entries,streak.today);
  const labels = {group:'Group Stage',qf:'Quarterfinal',sf:'Semifinal',final:'Grand Final'};
  return <>
    <Tiles items={[
      ['Tournaments played',tournaments.played],['Championships won',tournaments.wins,'gold'],
      ['Tournament win rate',rate(tournaments),'teal'],['Map win rate',rate(maps),'teal']
    ]}/>
    <div className="stat-grid">
      <article><Calendar streak={streak}/></article>
      <article><h2>Stage performance</h2>
        {Object.entries(stages).map(([key,row])=><Bar key={key} label={labels[key as keyof typeof labels]} count={row.wins} max={row.played}>
          <span>{row.wins} / {row.played}</span><b className="teal">{rate(row)}</b>
        </Bar>)}
      </article>
      <Trend entries={entries} days={days}/>
      <article><h2>Personal records</h2>
        <Records items={[
          ['Longest tournament win streak',longest],['Longest daily win streak · All time',streak.best],
          ['Most championships in a day',dates.most || (tournaments.wins ? '—' : 0)],
          ['Championships without rerolls',used === null ? '—' : rolls[0].wins],['Total rerolls used',used ?? '—']
        ]}/>
      </article>
    </div>
  </>;
}

function Player({card,open,meta=false}: {card:PlayerCard,open:Open,meta?:boolean}) {
  return <button className="stat-player" aria-haspopup="dialog" onClick={event => open(card.id,event.currentTarget)}>
    <span className="stat-face"><PlayerPortrait card={card} size="thumbnail" loading="lazy" watermark={false}/></span>
    <span>{card.handle}{meta && <small>{card.team_name} · {card.year}</small>}</span>
  </button>;
}
function Highlight({label,row,value,open}: {label:string,row?:PlayerRow,value:ReactNode,open:Open}) {
  return <article><h3>{label}</h3>{row ? <div className="stat-line"><Player card={row.card} open={open} meta/><strong>{value}</strong></div> : '—'}</article>;
}
function Pager({count,page,change}: {count:number,page:number,change:(n:number)=>void}) {
  if (count <= 10) return null;
  return <div className="stat-pages">
    <button className="outline" disabled={!page} onClick={()=>change(page-1)}>Previous</button>
    {page+1} / {Math.ceil(count/10)}
    <button className="outline" disabled={(page+1)*10>=count} onClick={()=>change(page+1)}>Next</button>
  </div>;
}
function SortHeaders({names,index,asc,onSort}: {names:string[],index:number,asc:boolean,onSort:(i:number)=>void}) {
  return names.map((name,i)=><th key={name} aria-sort={index!==i?'none':asc?'ascending':'descending'}>
    <button onClick={()=>onSort(i)}>{name} {index===i ? asc?'↑':'↓':''}</button>
  </th>);
}
function useTable() {
  const [page,change] = useState(0);
  const [sort,setSort] = useState({index:0,asc:false});
  function onSort(index:number) {
    change(0);
    setSort({index,asc:index===sort.index && !sort.asc});
  }
  return {page,change,headers:{...sort,onSort},compare:(a:number[],b:number[])=>
    (a[sort.index]-b[sort.index])*(sort.asc?1:-1)};
}

function Players({picks,total,open}: {picks:Picks,total:number,open:Open}) {
  const [filters,set] = useState({mode:'Historical versions',name:'',year:'',team:'',role:'',min:'1'});
  const {page,change,headers,compare} = useTable();
  function update(key:keyof typeof filters,value:string) {
    set({...filters,[key]:value});
    change(0);
  }
  const combined = filters.mode === 'Combined players';
  const all = useMemo(() => players(picks,combined), [picks,combined]);
  const most = [...all].sort((a,b)=>b.played-a.played)[0];
  const best = all.filter(r=>r.played>=5).sort((a,b)=>b.wins/b.played-a.wins/a.played)[0];
  const mvp = all.filter(row => row.mvps).sort((a,b) => (b.mvps ?? 0) - (a.mvps ?? 0))[0];
  const orgs = new Map(picks.map(({card})=>[card.team_id,card.team_name]));
  const years = [...new Set(picks.map(({card})=>card.year))].sort();
  const rows = players(picks.filter(({card,slot}) =>
    (!filters.team || filters.team===card.team_id) && (!filters.year || filters.year===String(card.year)) &&
    (!filters.role || filters.role===slot) && card.handle.toLowerCase().includes(filters.name.trim().toLowerCase())
  ),combined).filter(row=>row.played>=Number(filters.min));
  const metrics = (r:PlayerRow) => [
    r.played, r.played/total, r.wins, r.wins/r.played, r.mvps??-1, r.mvps === null ? -1 : r.mvps/r.played
  ];
  rows.sort((a,b)=>compare(metrics(a),metrics(b)) || a.card.handle.localeCompare(b.card.handle) || a.card.id.localeCompare(b.card.id));
  return <>
    <div className="stat-filters">
      <select aria-label="Player versions" value={filters.mode} onChange={e=>update('mode',e.target.value)}>
        <option>Historical versions</option><option>Combined players</option>
      </select>
      <input type="search" placeholder="Search players" aria-label="Search players" value={filters.name} onChange={e=>update('name',e.target.value)}/>
      <select aria-label="Champions year" value={filters.year} onChange={e=>update('year',e.target.value)}>
        <option value="">All years</option>{years.map(year=><option key={year}>{year}</option>)}
      </select>
      <select aria-label="Organization" value={filters.team} onChange={e=>update('team',e.target.value)}>
        <option value="">All organizations</option>{[...orgs].sort((a,b)=>a[1].localeCompare(b[1])).map(([id,name])=><option value={id} key={id}>{name}</option>)}
      </select>
      <select aria-label="Role" value={filters.role} onChange={e=>update('role',e.target.value)}>
        <option value="">All roles</option>{SLOTS.map(slot=><option key={slot} value={slot}>{roleName(slot)}</option>)}
      </select>
      <label>Min. appearances <input type="number" min="1" value={filters.min} onChange={e=>update('min',e.target.value)}/></label>
    </div>
    <div className="stat-features">
      <Highlight label="Most drafted" row={most} value={most?.played} open={open}/>
      <Highlight label="Highest win rate · 5+ drafts" row={best} value={best && rate(best)} open={open}/>
      <Highlight label="Most MVP awards" row={mvp} value={mvp?.mvps} open={open}/>
    </div>
    <article><div className="stat-scroll" tabIndex={0}>
      <table aria-label="Player statistics"><thead><tr><th>Player</th><th>Organization</th><th>Champions year</th><th>Role</th>
        <SortHeaders {...headers} names={['Times drafted','Pick rate','Championships won','Championship win rate','MVP awards','MVP rate']}/>
      </tr></thead><tbody>
        {rows.slice(page*10,page*10+10).map(row=>{
          const cards = [...row.versions.values()];
          return <tr key={row.card.id}><td><Player card={row.card} open={open}/></td>
            <td>{[...new Set(cards.map(c=>c.team_name))].join(', ')}</td>
            <td>{cards.map(card => cards.length === 1 ? card.year :
              <button key={card.id} className="stat-version" aria-label={card.handle+' · '+card.team_name+' '+card.year}
                onClick={event => open(card.id,event.currentTarget)}>{card.year}</button>)}</td><td>{[...row.roles].map(roleName).join(', ')}</td>
            <td>{row.played}</td><td>{percent(row.played,total)}</td><td className="gold">{row.wins}</td>
            <td className="teal">{rate(row)}</td><td className="mvp-stat">{row.mvps??'—'}</td>
            <td className="mvp-stat">{row.mvps===null?'—':percent(row.mvps,row.played)}</td>
          </tr>;
        })}
      </tbody></table>
      {!rows.length && <p>No matching players.</p>}
    </div><Pager count={rows.length} page={page} change={change}/></article>
  </>;
}

function Pairs({pairs,open}: {pairs:ReturnType<typeof drafting>['pairs'],open:Open}) {
  const [min,setMin] = useState('5');
  const {page,change,headers,compare} = useTable();
  const metrics = (r:Tally) => [r.played,r.wins,r.wins/r.played];
  const rows = pairs.filter(row=>headers.index!==2 || row.played>=Math.max(1,Number(min)))
    .sort((a,b)=>compare(metrics(a),metrics(b)));
  return <article>
    <div className="stat-line"><h2>Player combinations</h2>
      <label>Min. for win rate <input type="number" min="1" value={min} onChange={e=>{setMin(e.target.value);change(0);}}/></label>
    </div>
    <div className="stat-scroll" tabIndex={0}><table aria-label="Player combinations">
      <thead><tr><th>Player</th><th>Teammate</th>
        <SortHeaders {...headers} names={['Drafted together','Championships won','Win rate']}/>
      </tr></thead><tbody>
        {rows.slice(page*10,page*10+10).map(({a,b,played,wins})=><tr key={[a.player_id,b.player_id].join('|')}>
          <td><Player card={a} open={open}/></td><td><Player card={b} open={open}/></td>
          <td>{played}</td><td className="gold">{wins}</td><td className="teal">{percent(wins,played)}</td>
        </tr>)}
      </tbody></table>
      {!rows.length && <p>No matching pairs.</p>}
    </div><Pager count={rows.length} page={page} change={change}/>
  </article>;
}

function Drafting({entries,picks,open}: {entries:ArchivedRun[],picks:Picks,open:Open}) {
  const {teams,years,pairs,slots} = useMemo(() => drafting(picks), [picks]);
  const {rolls,mode,used} = overview(entries);
  return <>
    <div className="stat-grid">
      <article><h2>Favorites by draft slot</h2>{SLOTS.map(slot=>{
        const top = [...(slots.get(slot)?.values() ?? [])].sort((a,b)=>b.played-a.played)[0];
        return <div className="stat-line" key={slot}><span>{roleName(slot)}</span>
          {top ? <><Player card={top.card} open={open} meta/><b>{top.played}</b></> : '—'}
        </div>;
      })}</article>
      <article><h2>Favorite organizations</h2><div className="team-bars">
        {teams.map(team=><Bar key={team.name} label={team.name} count={team.count} max={teams[0].count}/>)}
        {!teams.length && '—'}
      </div></article>
      <article><h2>Champions year distribution</h2>
        {[...years].sort(([a],[b])=>a-b).map(([year,count])=>
          <Bar key={year} label={String(year)} count={count} max={Math.max(...years.values())}/>)}
        {!years.size && '—'}
      </article>
      <article><h2>Rerolls</h2>
        <Records items={[['Total rerolls used',used??'—'],['Average per tournament',entries.length && used!==null?(used/entries.length).toFixed(2):'—'],['Most common reroll count',mode.join(', ')||'—'],['Championships without rerolls',used===null?'—':rolls[0].wins]]}/>
        {rolls.map((row,i)=><Bar label={i===1?'1 reroll':i+' rerolls'} key={i} count={row.wins} max={row.played}>
          <span>{row.played} played</span><b className="teal">{rate(row)}</b>
        </Bar>)}
      </article>
    </div>
    <Pairs pairs={pairs} open={open}/>
  </>;
}

export function Dashboard(props: Details & {entries:ArchivedRun[],streak:Streak}) {
  const [tab,setTab] = useState('Overview');
  const [days,setDays] = useState(0);
  const {dialog,openCard} = usePlayerDetails(props);
  const entries = useMemo(()=>inRange(props.entries,props.streak.today,days),[props.entries,props.streak.today,days]);
  const picks = useMemo(()=>tab==='Overview'?[]:drafts(entries,props.data),[entries,props.data,tab]);
  return <section className="dashboard">
    <header><h1>Stats</h1>
      <div role="group" aria-label="Stats sections">
        {['Overview','Players','Drafting'].map(name=><button key={name} aria-pressed={name===tab} onClick={()=>setTab(name)}>{name}</button>)}
      </div>
      <select aria-label="Time range" value={days} onChange={e=>setDays(Number(e.target.value))}>
        <option value={0}>All time</option>{[7,30,90].map(n=><option key={n} value={n}>Last {n} days</option>)}
      </select>
    </header>
    <div key={tab+days} className="stat-content">
      {!entries.length && <p role="status">No completed tournaments in this range.</p>}
      {tab==='Overview' ? <Overview entries={entries} days={days} streak={props.streak}/> :
       tab==='Players' ? <Players picks={picks} total={entries.length} open={openCard}/> :
       <Drafting entries={entries} picks={picks} open={openCard}/>}
    </div>
    {dialog}
  </section>;
}
