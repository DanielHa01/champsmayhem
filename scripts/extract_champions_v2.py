#!/usr/bin/env python3
"""Export Champions-only player cards and team rosters from an authorized VCT Reference DB.
Install: python -m pip install duckdb
Inspect: python scripts/extract_champions_v2.py --db vct.duckdb --inspect
Export:  python scripts/extract_champions_v2.py --db vct.duckdb --out data --years 2021 2022 2023 2024 2025 2026
No scraping, network calls, or embedded credentials. Requires permission for intended use.
"""
from __future__ import annotations
import argparse
import csv
import hashlib
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

SOURCE = 'https://vct-reference.com/dataset'
RATING_VERSION = 'v3-decimal'
MINIMUM_ACS_COVERAGE = 0.8
STAT_FIELDS = ('rating', 'acs', 'adr', 'kast', 'kills', 'deaths', 'assists',
               'first_kills', 'first_deaths')
# Owner-approved source exception. Never infer exclusions from missing values.
STAT_EXCLUSIONS = {
    ('247096', '137389'): {
        'year': 2023, 'map': 'Bind', 'rounds': 28,
        'metrics': ('rating', 'acs', 'adr', 'kast', 'first_kills', 'first_deaths'),
        'reason': 'Statistics unavailable due to a documented lobby remake.',
        'source': 'https://www.vlr.gg/247096/zeta-division-vs-nrg-esports-valorant-champions-2023-group-stage-elim-c/',
    },
}

def player_power(score, rounds):
    """Game power, not the upstream rating; round once, to two decimals."""
    confidence = min(1, rounds / 150)
    return round(65 + 34 * (0.5 + confidence * (score - 0.5)), 2)

ROLES = {
    'duelist': 'jett reyna raze phoenix yoru neon iso waylay hush',
    'initiator': 'sova breach skye kayo fade gekko tejo',
    'controller': 'brimstone omen viper astra harbor clove miks',
    'sentinel': 'sage cypher killjoy chamber deadlock vyse veto',
}
AGENT_ROLE = {agent: role for role, agents in ROLES.items() for agent in agents.split()}
# Candidate names beyond the published schema are compatibility guesses, not verified columns.
FIELDS = {
 'matches': {
    'match_id': ('match_id',), 'event': ('event_name','event','tournament_name','tournament'),
    'status': ('listing_status','status'), 'showmatch': ('is_showmatch',),
    'team0_id': ('team0_id',), 'team1_id': ('team1_id',),
 },
 'maps': {
    'match_id': ('match_id',), 'game_id': ('game_id','map_id'),
    'round_count': ('round_count','rounds_played','total_rounds','rounds'),
    'score_a': ('team1_score','team_1_score','team_a_score','score_1','score_a','team1_rounds','team_a_rounds','score0'),
    'score_b': ('team2_score','team_2_score','team_b_score','score2','score_2','score_b','team2_rounds','team_b_rounds','score1'),
 },
 'rounds': {'match_id': ('match_id',), 'game_id': ('game_id','map_id')},
 'player_map': {
    'match_id': ('match_id',), 'game_id': ('game_id','map_id'), 'player_id': ('player_id',),
    'team_id': ('team_id','team_idx'), 'agent': ('agent_name','agent','agents','agent_played'),
    'rating': ('rating_all','rating'), 'acs': ('acs_all','acs'), 'adr': ('adr_all','adr'),
    'kast': ('kast_all','kast'), 'kills': ('kills_all','kills'), 'deaths': ('deaths_all','deaths'),
    'assists': ('assists_all','assists'), 'first_kills': ('first_kills_all','fk_all','first_kills','fk'),
    'first_deaths': ('first_deaths_all','fd_all','first_deaths','fd'),
 },
 'players': {'player_id': ('player_id',), 'handle': ('player_name','handle','name')},
 'teams': {'team_id': ('team_id',), 'name': ('team_name','name')},
}
REQUIRED = {
 'matches': {'match_id','event','status','showmatch'},
 'maps': {'match_id','game_id'}, 'rounds': {'match_id','game_id'},
 'player_map': {'match_id','game_id','player_id','team_id','agent','acs','kills','deaths','assists'},
 'players': {'player_id','handle'}, 'teams': {'team_id','name'},
}

def ident(s):
    return '"' + s.replace('"', '""') + '"'


def schema(con, table):
    return [d[0] for d in con.execute(f'SELECT * FROM {ident(table)} LIMIT 0').description]


def load(con, table, overrides):
    cols = schema(con, table)
    selected = []
    for field, aliases in FIELDS[table].items():
        override = overrides.get(table, {}).get(field)
        source = override or next((x for x in aliases if x in cols), None)
        if (override and override not in cols) or (source is None and field in REQUIRED[table]):
            raise ValueError(f'{table}.{field}: missing column. Available: {cols}. Use --inspect and --column-map.')
        selected.append(f'{ident(source) if source else "NULL"} AS {ident(field)}')
    if table == 'player_map' and ('team_idx' in cols and 'team_id' not in cols and not overrides.get(table, {}).get('team_id')):
        selected = [
            '(CASE WHEN CAST("team_idx" AS INTEGER)=0 THEN (SELECT m.team0_id FROM matches m WHERE m.match_id=player_map.match_id) WHEN CAST("team_idx" AS INTEGER)=1 THEN (SELECT m.team1_id FROM matches m WHERE m.match_id=player_map.match_id) ELSE NULL END) AS "team_id"' if field == 'team_id' else expr
            for field, expr in zip(FIELDS[table], selected)
        ]
    cursor = con.execute(f'SELECT {", ".join(selected)} FROM {ident(table)}')
    keys = [d[0] for d in cursor.description]
    return [dict(zip(keys, row)) for row in cursor.fetchall()]


def sid(x):
    if x is None or str(x).strip() == '':
        raise ValueError('Missing identifier in source data')
    return str(x)


def key(row):
    return sid(row['match_id']), sid(row['game_id'])


def num(x):
    if x is None or isinstance(x, bool):
        return None
    try:
        v = float(str(x).strip().rstrip('%'))
        return v if math.isfinite(v) and v >= 0 else None
    except (ValueError, TypeError):
        return None


def kast_pct(x):
    # Supports both 0..1 numeric fractions and explicit percentages.
    v = num(x)
    if v is None:
        return None
    if not str(x).strip().endswith('%') and v <= 1:
        v *= 100
    return v if v <= 100 else None


def event_year(name):
    # The published event list uses exactly 'VCT YYYY: Champions'.
    m = re.fullmatch(r'\s*VCT\s+(20\d\d)\s*:\s*Champions\s*', str(name), re.I) or re.fullmatch(r'\s*Valorant\s+Champions\s+(20\d\d)\s*', str(name), re.I)
    return int(m.group(1)) if m else None


def is_false(value):
    return value is False or str(value).strip().lower() in {'false','0'}


def weighted(rows, field):
    pairs = [(kast_pct(r[field]) if field == 'kast' else num(r[field]), r['rounds']) for r in rows]
    pairs = [(v,w) for v,w in pairs if v is not None]
    weight = sum(w for _,w in pairs)
    return (round(sum(v*w for v,w in pairs)/weight, 2 if field == 'rating' else 4) if weight else None, weight)


def total(rows, field):
    vals = [(num(r[field]), r['rounds']) for r in rows]
    valid = [(v,w) for v,w in vals if v is not None]
    # Don't represent incomplete count totals as complete event totals.
    return (int(sum(v for v,_ in valid)) if valid and len(valid)==len(rows) else None, sum(w for _,w in valid))


def metric_rows(rows, field):
    return [r for r in rows if field not in STAT_EXCLUSIONS.get(key(r), {}).get('metrics', ())]


def coverage_summary(valid, original, adjusted):
    return {
        'valid_rounds': valid,
        'original_denominator_rounds': original,
        'adjusted_denominator_rounds': adjusted,
        'excluded_rounds': original - adjusted,
        'original_percent': round(100 * valid / original, 4) if original else None,
        'adjusted_percent': round(100 * valid / adjusted, 4) if adjusted else None,
    }


def aggregate(data, years, source_hash):
    events = {}
    names = {sid(r['player_id']): r['handle'] for r in data['players']}
    teams = {sid(r['team_id']): r['name'] for r in data['teams']}
    for m in data['matches']:
        y = event_year(m['event'])
        if y in years and str(m['status']).lower() == 'completed' and is_false(m['showmatch']):
            events[sid(m['match_id'])] = y
    absent = set(years)-set(events.values())
    if absent:
        raise ValueError(f'No completed main-event matches found for {sorted(absent)}. Check event labels/status with --inspect.')
    round_counts = Counter(key(r) for r in data['rounds'] if sid(r['match_id']) in events)
    map_rounds = {}
    for m in data['maps']:
        if sid(m['match_id']) not in events:
            continue
        k = key(m)
        a,b = num(m['score_a']),num(m['score_b'])
        n = a+b if a is not None and b is not None and a+b>0 else num(m['round_count']) or round_counts[k]
        if not n or n != int(n):
            raise ValueError(f'No usable map round count for {k}; map score column mapping may be needed.')
        if k in map_rounds:
            raise ValueError(f'Duplicate map key {k}')
        map_rounds[k] = int(n)
        exception = STAT_EXCLUSIONS.get(k)
        if exception and (events[k[0]] != exception['year'] or n != exception['rounds']):
            raise ValueError(f'Documented statistics exception has unexpected year/rounds: {k}')
    grouped = defaultdict(list)
    seen = set()
    unknown_agents = Counter()
    for r in data['player_map']:
        k = key(r)
        if k[0] not in events:
            continue
        if k not in map_rounds:
            raise ValueError(f'Player map without map record: {k}')
        pid,tid = sid(r['player_id']),sid(r['team_id'])
        if pid not in names or tid not in teams:
            raise ValueError(f'Unresolved player/team id: {pid}/{tid}')
        unique = (*k,pid)
        if unique in seen:
            raise ValueError(f'Duplicate player-map row: {unique}')
        seen.add(unique)
        grouped[(events[k[0]],tid,pid)].append({**r,'rounds':map_rounds[k]})
    cards=[]
    adjustments=[]
    affected=defaultdict(list)
    for (year,tid,pid), rows in sorted(grouped.items()):
        rounds=sum(r['rounds'] for r in rows)
        stats,coverage,denominators={},{},{}
        for field in STAT_FIELDS:
            included=metric_rows(rows,field)
            denominators[field]=sum(r['rounds'] for r in included)
            reducer=weighted if field in ('rating','acs','adr','kast') else total
            stats[field],coverage[field]=reducer(included,field)
        for field, rate in [('kills','kpr'),('deaths','dpr'),('assists','apr'),('first_kills','fkpr'),('first_deaths','fdpr')]:
            stats[rate]=round(stats[field]/coverage[field],4) if stats[field] is not None and coverage[field] else None
        agents, roles=Counter(),Counter()
        for r in rows:
            raw=r['agent']
            if isinstance(raw, (list,tuple)):
                raw=raw[0] if len(raw)==1 else None
            if isinstance(raw,str) and raw.strip().startswith('['):
                try:
                    parsed=json.loads(raw)
                    raw=parsed[0] if isinstance(parsed,list) and len(parsed)==1 else None
                except (ValueError,TypeError):
                    pass
            name=str(raw or '').strip().lower()
            if not name:
                continue
            agents[name]+=r['rounds']
            normalized=re.sub(r'[^a-z0-9]','',name)
            role=AGENT_ROLE.get(normalized)
            if role:
                roles[role]+=r['rounds']
            else:
                unknown_agents[name]+=1
        role_shares={k:round(v/rounds,4) for k,v in sorted(roles.items())}
        primary=sorted(roles,key=lambda k:(-roles[k],k))[0] if roles else 'unknown'
        if sum(roles.values()) < rounds*.5:
            primary='unknown'
        cards.append({'id':f'champions-{year}:{tid}:{pid}', 'player_id':pid, 'handle':names[pid],
            'team_version_id':f'champions-{year}:{tid}', 'team_id':tid,'team_name':teams[tid], 'year':year,
            'maps_played':len(rows),'rounds_played':rounds,'agents':dict(sorted(agents.items())),
            'role_shares':role_shares,'primary_role':primary,'stats':stats,'coverage_rounds':coverage,
            'coverage_denominators':denominators})
        exceptions=sorted({key(r) for r in rows if key(r) in STAT_EXCLUSIONS})
        if exceptions:
            card=cards[-1]
            adjustments.append({
                'card_id':card['id'],'handle':card['handle'],'team':card['team_name'],'year':year,
                'metrics':{f:coverage_summary(coverage[f],rounds,denominators[f]) for f in STAT_FIELDS},
            })
            for exception_key in exceptions:
                affected[exception_key].append(card['id'])
    # Role-aware event percentile ratings, shrunk for small samples. Only well-covered ACS/KPR/APR/DPR.
    peers=defaultdict(list)
    def metrics(c):
        s=c['stats']; n=c['coverage_denominators']['acs']
        if not n or c['coverage_rounds']['acs'] < MINIMUM_ACS_COVERAGE*n or any(s[k] is None for k in ('acs','kpr','apr','dpr')):
            return None
        return [s['acs'],s['kpr'],s['apr'],-s['dpr']]
    weights={'duelist':(.40,.35,.05,.20),'initiator':(.25,.20,.35,.20),
             'controller':(.25,.20,.35,.20),'sentinel':(.30,.25,.15,.30),'unknown':(.30,.25,.25,.20)}
    for c in cards:
        v=metrics(c)
        if v is not None:
            peers[(c['year'],c['primary_role'])].append(v)
            peers[(c['year'],'all')].append(v)
    for c in cards:
        v=metrics(c); pool=peers[(c['year'],c['primary_role'])]
        if len(pool)<8:
            pool=peers[(c['year'],'all')]
        if v is None or len(pool)<8:
            c['overall_rating']=None
        else:
            pct=[sum((p[i]<x)+.5*(p[i]==x) for p in pool)/len(pool) for i,x in enumerate(v)]
            score=sum(w*p for w,p in zip(weights[c['primary_role']],pct))
            c['overall_rating']=player_power(score, c['rounds_played'])
        c['draft_eligible']=c['overall_rating'] is not None and c['maps_played']>=2 and c['primary_role']!='unknown'
    # Keep the owner's eligible-only runtime pool. Filter after normalization so
    # removal of a one-map card does not change the historical peer population.
    excluded_cards=[]
    for c in cards:
        if not c['draft_eligible']:
            reasons=[]
            if c['maps_played']<2: reasons.append('fewer_than_two_maps')
            if c['overall_rating'] is None: reasons.append('insufficient_statistics')
            if c['primary_role']=='unknown': reasons.append('unknown_primary_role')
            excluded_cards.append({k:c[k] for k in ('id','player_id','handle','team_name','year')} | {'reasons':reasons})
    cards=[c for c in cards if c['draft_eligible']]
    rosters=defaultdict(list)
    for c in cards:
        rosters[c['team_version_id']].append(c)
    versions=[]
    for tid, roster in sorted(rosters.items()):
        # Legacy historical lineup metadata; v1.1 opponents ignore these fields.
        eligible=sorted((c for c in roster if c['draft_eligible']),key=lambda c:(-c['maps_played'],-c['rounds_played'],c['id']))
        lineup=eligible[:5]
        versions.append({'id':tid,'team_id':roster[0]['team_id'],'name':roster[0]['team_name'],'year':roster[0]['year'],
                         'player_card_ids':[c['id'] for c in roster], 'lineup_ids':[c['id'] for c in lineup],
                         'opponent_eligible':len(lineup)==5})
    report={}
    for year in sorted(years):
        subset=[c for c in cards if c['year']==year]
        tv=[t for t in versions if t['year']==year]
        report[str(year)]={'matches':sum(y==year for y in events.values()),'maps':sum(events[k[0]]==year for k in map_rounds),
            'teams':len(tv),'cards':len(subset),'eligible_cards':sum(c['draft_eligible'] for c in subset),
            'eligible_opponents':sum(t['opponent_eligible'] for t in tv)}
    def flex(c):
        shares=[round(x*10000) for x in c['role_shares'].values()]
        return c['draft_eligible'] and sum(shares)>=8000 and sum(x>=2000 for x in shares)>=2
    slots=('duelist','initiator','controller','sentinel','flex')
    eligible={slot:{c['player_id'] for c in cards if c['draft_eligible'] and (flex(c) if slot=='flex' else c['primary_role']==slot)} for slot in slots}
    def match(remaining,used):
        if not remaining: return True
        slot=min(remaining,key=lambda x:len(eligible[x]-used))
        return any(match([s for s in remaining if s!=slot],used|{p}) for p in sorted(eligible[slot]-used))
    all_rounds=sum(c['rounds_played'] for c in cards)
    metric_coverage={f:coverage_summary(sum(c['coverage_rounds'][f] for c in cards),all_rounds,
        sum(c['coverage_denominators'][f] for c in cards)) for f in STAT_FIELDS}
    coverage={f:round(v['valid_rounds']/all_rounds,4) if all_rounds else None for f,v in metric_coverage.items()}
    adjusted_coverage={f:round(v['valid_rounds']/v['adjusted_denominator_rounds'],4)
        if v['adjusted_denominator_rounds'] else None for f,v in metric_coverage.items()}
    coverage['known_agent_role']=round(sum(sum(c['role_shares'].values())*c['rounds_played'] for c in cards)/all_rounds,4) if all_rounds else None
    metric_exclusions=[{'match_id':k[0],'map_id':k[1],**STAT_EXCLUSIONS[k],
        'affected_card_ids':ids} for k,ids in sorted(affected.items())]
    audit={'coverage':coverage,'adjusted_coverage':adjusted_coverage,'metric_coverage':metric_coverage,
        'minimum_acs_coverage':MINIMUM_ACS_COVERAGE,'metric_exclusions':metric_exclusions,
        'coverage_adjustments':adjustments,'excluded_cards':excluded_cards,
        'distinct_players_per_slot':{s:len(p) for s,p in eligible.items()},'flex_cards':sum(flex(c) for c in cards),'complete_distinct_roster_possible':match(list(slots),set()),'sample_cards':[{'handle':c['handle'],'year':c['year'],'team':c['team_name'],'role':c['primary_role'],'flex':flex(c),'ovr':c['overall_rating'],'stats':c['stats'],'role_shares':c['role_shares'],'rounds':c['rounds_played']} for c in cards if c['handle'].lower() in {'aspas','demon1','leo','mako','f0rsaken','less','ethan','derke','cauanzin'}]}
    # Hash the actual derived data, not just the raw database: old rating-version saves
    # and different export configurations must not silently reuse a data version.
    fingerprint = json.dumps({'source_sha256':source_hash,'schema_version':1,
        'rating_version':RATING_VERSION,'years':sorted(years),'cards':cards,'team_versions':versions},
        sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False)
    data_version = hashlib.sha256(fingerprint.encode('utf-8')).hexdigest()[:16]
    return {'schema_version':1,'rating_version':RATING_VERSION,'data_version':data_version, 'source':SOURCE,
            'source_sha256':source_hash,'years':sorted(years),'cards':cards,'team_versions':versions,
            'report':{'by_year':report,'unknown_agents':dict(unknown_agents),**audit}}


def write_outputs(result, out):
    out.mkdir(parents=True,exist_ok=True)
    for filename,obj in [('champions.json',result),('quality-report.json',result['report'])]:
        (out/filename).write_text(json.dumps(obj,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding='utf-8')
    columns=['id','player_id','handle','team_name','year','maps_played','rounds_played','primary_role','overall_rating','draft_eligible']
    stat_cols=list(result['cards'][0]['stats']) if result['cards'] else []
    with (out/'players.csv').open('w',newline='',encoding='utf-8') as f:
        writer=csv.DictWriter(f,fieldnames=columns+stat_cols)
        writer.writeheader()
        for c in result['cards']:
            row = {**{k:c[k] for k in columns},**c['stats']}
            for field in ('overall_rating', 'rating'):
                if row[field] is not None:
                    row[field] = f'{row[field]:.2f}'
            writer.writerow(row)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db',type=Path,required=True)
    parser.add_argument('--out',type=Path,default=Path('data'))
    parser.add_argument('--years',type=int,nargs='+',default=list(range(2021,2027)))
    parser.add_argument('--inspect',action='store_true')
    parser.add_argument('--column-map',type=Path,help='JSON mapping of table -> canonical field -> actual column name')
    args=parser.parse_args()
    if not args.db.is_file():
        parser.error(f'File not found: {args.db}. Obtain an authorized copy first.')
    try:
        import duckdb
    except ImportError:
        parser.error('Install DuckDB: python -m pip install duckdb')
    con=duckdb.connect(str(args.db),read_only=True)
    overrides=json.loads(args.column_map.read_text()) if args.column_map else {}
    try:
        if args.inspect:
            for table in FIELDS:
                print(table, schema(con,table))
            try:
                matches=load(con,'matches',overrides)
                print('Event labels:', sorted({str(m['event']) for m in matches if 'champion' in str(m['event']).lower()}))
            except ValueError as e:
                print(e)
            return
        data={t:load(con,t,overrides) for t in FIELDS}
        source_hash=hashlib.sha256(args.db.read_bytes()).hexdigest()
        result=aggregate(data,set(args.years),source_hash)
        write_outputs(result,args.out)
        print(json.dumps(result['report'],indent=2))
        print(f'Exported {len(result["cards"])} player cards to {args.out.resolve()}')
    finally:
        con.close()

if __name__=='__main__':
    main()
