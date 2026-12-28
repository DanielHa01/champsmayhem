#!/usr/bin/env python3
"""Generate a local, interactive portrait checklist and CSV from champions.json.
Python 3.10+, standard library only. No network requests or image downloads.
"""
import argparse, csv, html, json, re, hashlib
from pathlib import Path
from collections import defaultdict, Counter
from urllib.parse import urlencode


def safe_name(value):
    value = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_', str(value)).strip(' .') or 'unknown'
    if re.fullmatch(r'(?i:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?', value):
        value = '_' + value
    return value


def rows_from(data, all_cards=False):
    cards = data.get('cards')
    if not isinstance(cards, list) or not cards:
        raise ValueError('Expected a nonempty champions.json cards array.')
    rows, seen = [], set()
    for c in cards:
        if not all_cards and c.get('draft_eligible') is False:
            continue
        ident = str(c['id'])
        if ident in seen:
            raise ValueError(f'Duplicate card ID: {ident}')
        seen.add(ident)
        name, team, year = str(c['handle']), str(c['team_name']), int(c['year'])
        query = f'{name} {team} VALORANT Champions {year} media day portrait'
        rows.append(dict(year=year, team=team, player=name, card_id=ident,
                         folder=f'{year}/{safe_name(team)}', filename=safe_name(name),
                         status='Pending', source_url='', notes='',
                         image_search='https://www.google.com/search?'+urlencode({'tbm':'isch','q':query})))
    rows.sort(key=lambda x:(x['year'], x['team'].casefold(), x['player'].casefold(), x['card_id']))
    counts=Counter((r['folder'].casefold(),r['filename'].casefold()) for r in rows)
    for r in rows:
        if counts[(r['folder'].casefold(),r['filename'].casefold())]>1:
            r['filename'] += '-'+hashlib.sha256(r['card_id'].encode()).hexdigest()[:8]
    return rows


def make_html(rows):
    # JSON is embedded safely even when a source label contains markup.
    payload=json.dumps(rows,ensure_ascii=False).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
    return '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Champs Mayhem · Portrait checklist</title>
<style>*{box-sizing:border-box}body{margin:0;background:#111719;color:#e7ece8;font:15px system-ui,sans-serif}main{max-width:1000px;margin:auto;padding:24px}h1{font-size:26px;margin:0 0 12px}header{position:sticky;top:0;background:#111719;padding:16px 0;z-index:1}input,select,button{font:inherit;background:#242f32;color:inherit;border:1px solid #475552;border-radius:6px;padding:8px}button{cursor:pointer}a{color:#a9d8c0}progress{width:100%;height:12px;accent-color:#a9d8c0}details{margin:8px 0;background:#1c2527;border:1px solid #394644;border-radius:6px;padding:10px}summary{cursor:pointer;font-weight:600}section{padding:8px 0}label{display:flex;align-items:center;gap:10px;padding:7px;border-bottom:1px solid #303b3a}label input{width:18px;height:18px;accent-color:#a9d8c0}.name{flex:1;min-width:90px}small{color:#b0bcb8;overflow-wrap:anywhere}.controls{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.done .name{text-decoration:line-through;color:#a0b2a8}label a{white-space:nowrap} @media(max-width:600px){main{padding:12px}label{flex-wrap:wrap}}</style>
<main><header><h1>Champs Mayhem · Portrait checklist</h1><div id="count"></div><progress id="progress"></progress><div class="controls"><select id="year"><option value="">All years</option></select><input id="search" placeholder="Search team or player"><label style="border:0;padding:0"><input id="pending" type="checkbox">Missing only</label><button id="export">Export progress CSV</button></div><small>Save originals under portrait-originals/ using the displayed filename and any image extension. Check off each photo after downloading. Progress is stored in this browser; export CSV as a backup.</small></header><div id="list"></div></main>
<script>const rows='''+payload+''';
const key='champsmayhem-portrait-checklist-v1';let done={};try{done=JSON.parse(localStorage.getItem(key)||'{}')}catch(e){};const el=id=>document.getElementById(id);const make=(tag,txt)=>{const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;return x};
const years=[...new Set(rows.map(r=>r.year))];for(const y of years){const o=make('option',y);o.value=y;el('year').append(o)}
let open=new Set();function update(){const n=rows.filter(r=>done[r.card_id]).length;el('count').textContent=`${n} / ${rows.length} downloaded`;el('progress').max=rows.length||1;el('progress').value=n;}
function draw(){const root=el('list');root.replaceChildren();const q=el('search').value.toLowerCase();const groups=new Map();for(const r of rows){if(el('year').value&&String(r.year)!==el('year').value)continue;if(q&&!`${r.player} ${r.team}`.toLowerCase().includes(q))continue;const k=r.year+' · '+r.team;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)}for(const [k,all] of groups){const visible=all.filter(r=>!el('pending').checked||!done[r.card_id]);if(!visible.length)continue;const d=make('details');d.open=open.has(k)||!!q;const s=make('summary');const refresh=()=>s.textContent=`${k}  —  ${all.filter(r=>done[r.card_id]).length}/${all.length}`;refresh();d.append(s);d.addEventListener('toggle',()=>{if(d.open)open.add(k);else open.delete(k)});for(const r of visible){const l=make('label');l.className=done[r.card_id]?'done':'';const c=make('input');c.type='checkbox';c.checked=!!done[r.card_id];const nm=make('span',r.player);nm.className='name';const path=make('small',r.folder+'/'+r.filename+'.*');const a=make('a','Find photo ↗');a.href=r.image_search;a.target='_blank';a.rel='noopener noreferrer';c.onchange=()=>{done[r.card_id]=c.checked;try{localStorage.setItem(key,JSON.stringify(done))}catch(e){};l.className=c.checked?'done':'';refresh();update();if(el('pending').checked)draw()};l.append(c,nm,path,a);d.append(l)}root.append(d)}update()}
for(const id of ['year','search','pending'])el(id).addEventListener(id==='search'?'input':'change',draw);el('export').onclick=()=>{const cols=Object.keys(rows[0]||{});const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';const csv=[cols.join(','),...rows.map(r=>cols.map(k=>quote(k==='status'?(done[r.card_id]?'Downloaded':'Pending'):r[k])).join(','))].join('\\r\\n');const url=URL.createObjectURL(new Blob(['\\ufeff'+csv],{type:'text/csv;charset=utf-8'}));const a=make('a');a.href=url;a.download='portrait-checklist-progress.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};draw();</script>'''


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--data',type=Path,default=Path('data/champions.json'))
    p.add_argument('--out',type=Path,default=Path('portrait-checklist'))
    p.add_argument('--originals',type=Path,default=Path('portrait-originals'))
    p.add_argument('--all-cards',action='store_true',help='Include cards explicitly marked not draft eligible.')
    args=p.parse_args()
    rows=rows_from(json.loads(args.data.read_text(encoding='utf-8-sig')),args.all_cards)
    if not rows: p.error('No eligible cards found.')
    args.out.mkdir(parents=True,exist_ok=True)
    for r in rows:
        (args.originals/r['folder']).mkdir(parents=True,exist_ok=True)
    csvpath=args.out/'portrait-checklist.csv'
    # Keep manually entered tracking fields when refreshing the checklist.
    if csvpath.exists():
        with csvpath.open(encoding='utf-8-sig',newline='') as f:
            old={r['card_id']:r for r in csv.DictReader(f)}
        for r in rows:
            for k in ('status','source_url','notes'):
                r[k]=old.get(r['card_id'],{}).get(k) or r[k]
    with csvpath.open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
    (args.out/'portrait-checklist.html').write_text(make_html(rows),encoding='utf-8')
    for year in sorted({r['year'] for r in rows}):
        subset=[r for r in rows if r['year']==year]
        print(f'{year}: {len(set(r["team"] for r in subset))} teams, {len(subset)} portraits')
    print(f'Total: {len(rows)} portraits. Open {args.out / "portrait-checklist.html"}')

if __name__=='__main__': main()
