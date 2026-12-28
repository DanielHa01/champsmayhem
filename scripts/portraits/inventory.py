"""Historical card matching, source auditing and durable report helpers."""
import csv
import json
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from PIL import Image
from core import digest, load_image, meaningful_alpha

SUPPORTED={'.jpg','.jpeg','.png','.webp','.avif','.bmp','.tif','.tiff','.gif','.heic','.heif'}

def key(value):
    return unicodedata.normalize('NFC',str(value)).casefold()

def atomic_json(path,data):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(path.suffix+'.tmp');tmp.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n');tmp.replace(path)

def write_csv(path,rows):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    keys=list(dict.fromkeys(k for row in rows for k in row)) or ['path','status','error']
    tmp=path.with_suffix('.csv.tmp')
    with tmp.open('w',encoding='utf-8-sig',newline='') as stream:
        w=csv.DictWriter(stream,fieldnames=keys);w.writeheader()
        for row in rows:
            w.writerow({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(list,dict)) else v for k,v in row.items()})
    tmp.replace(path)

def cards_from(path):
    d=json.loads(Path(path).read_text(encoding='utf-8-sig'))
    if d.get('schema_version') != 1 or not isinstance(d.get('cards'),list):
        raise ValueError('Expected schema_version 1 historical cards dataset')
    cards=d['cards'];seen=set();teams={t['id']:t for t in d['team_versions']}
    for c in cards:
        if c['id'] in seen:raise ValueError(f'Duplicate card ID {c["id"]}')
        seen.add(c['id'])
        t=teams.get(c['team_version_id'])
        if not t or c['id'] not in t['player_card_ids'] or t['year']!=c['year'] or str(t['team_id'])!=str(c['team_id']):
            raise ValueError(f'Invalid historical membership {c["id"]}')
        if c['id']!=f'champions-{c["year"]}:{c["team_id"]}:{c["player_id"]}':raise ValueError('Malformed historical ID')
    return cards

def inspect_sources(root,cards,overrides,years=None):
    """No fuzzy identity matching: exact year/team/handle (Unicode/case normalized)."""
    from prepare_portrait_checklist import safe_name
    index=defaultdict(list)
    for c in cards:
        index[(str(c['year']),key(safe_name(c['team_name'])),key(safe_name(c['handle'])))].append(c['id'])
    assigned=defaultdict(list);sources=[];hashes=defaultdict(list)
    explicit={}
    for ident,ov in overrides.items():
        if 'source' in ov:
            explicit.setdefault(Path(ov['source']).as_posix(),[]).append(ident)
    roots=[Path(root)/str(y) for y in sorted(set(years))] if years else [Path(root)]
    for path in sorted(p for directory in roots for p in directory.rglob('*')):
        if not path.is_file() or path.name.startswith('.'):
            continue
        relative=path.relative_to(root)
        rec=dict(path=path.as_posix(),relative=relative.as_posix(),card_ids=[],status='unrecognized_filename')
        ids=explicit.get(relative.as_posix())
        if ids is None and len(relative.parts)==3:
            y,t,filename=relative.parts
            ids=index.get((y,key(t),key(Path(filename).stem)),[])
        ids=ids or []
        rec['card_ids']=ids
        if path.suffix.lower() not in SUPPORTED:
            rec['status']='unsupported_format'
        else:
            try:
                image,fmt,original=load_image(path)
                rec.update(format=fmt,width=image.width,height=image.height,original_size=original,meaningful_alpha=meaningful_alpha(image),sha256=digest(path),orientation='square' if image.width==image.height else ('landscape' if image.width>image.height else 'portrait'))
                rec['status']='matched' if len(ids)==1 else ('ambiguous_match' if ids else 'unrecognized_filename')
                hashes[rec['sha256']].append(rec)
            except Exception as e:
                rec.update(status='invalid_source',error=str(e))
        for ident in ids: assigned[ident].append(rec)
        sources.append(rec)
    for ident,entries in assigned.items():
        chosen=overrides.get(ident,{}).get('source')
        if chosen:
            chosen_entries=[r for r in entries if r['relative']==chosen]
            assigned[ident]=chosen_entries
            for r in entries:
                if r['relative']!=chosen:
                    r['selection_note']='Alternative source not selected by explicit override'
            if len(chosen_entries)==1:continue
        if len(entries)>1:
            # Explicit source is a deliberate choice; other matches remain reported.
            for r in entries:r['status']='ambiguous_match'
    for entries in hashes.values():
        identities={i for r in entries for i in r['card_ids']}
        if len(identities)>1:
            for r in entries:r['duplicate_source_cards']=sorted(identities)
    return assigned,sources

def expected_row(card,entries,observation,override):
    row=dict(card_id=card['id'],year=card['year'],team=card['team_name'],player=card['handle'],draft_eligible=card['draft_eligible'],original_file='',original_format='',original_width='',original_height='',category=observation.get('category','unclassified'),strategy='',model='',face_detection='',face_count='',original_face_size=[],normalized_face_size=[],output_file='',output_dimensions='',output_bytes=0,status='missing_source',exported=False,quality_warnings=observation.get('warnings',[])[:],error='',override_applied=bool(override),source_sha256='',output_sha256='',fingerprint='',reused=False)
    if not entries:return row
    if len(entries)!=1 or entries[0]['status']=='ambiguous_match':
        row.update(status='ambiguous_match',error='Multiple sources or historical matches; explicit source override required');return row
    s=entries[0]
    row.update(original_file=s['path'],original_format=s.get('format',''),original_width=s.get('width',''),original_height=s.get('height',''),source_sha256=s.get('sha256',''))
    if s['status']!='matched':row.update(status='processing_failed',error=s.get('error',s['status']));return row
    row['status']='pending'
    if s.get('duplicate_source_cards'):row['quality_warnings'].append('identical_source_assigned_to_multiple_cards')
    return row
