"""Single-card staged correction for every edition. Original photographs are never written."""
import argparse
import hashlib
import json
import shutil
from pathlib import Path
from types import SimpleNamespace
from PIL import Image
from core import Models, digest, load_image, normalized_box
from inventory import SUPPORTED, atomic_json, key, write_csv
from process import process_one
from presentation_metadata import measure

ROOT=Path(__file__).resolve().parents[2]

def stage_dir(card):return ROOT/'.cache/portrait-editor'/card['id'].replace(':','-')
def report_path(card):
    directory=ROOT/'portrait-reports' if card['year']==2021 else ROOT/'portrait-reports'/str(card['year'])
    return directory/'portraits.json'
def output_path(card):return ROOT/f"public/portraits/{card['year']}/{card['team_id']}/{card['player_id']}.webp"
def get_row(card):
    shared=ROOT/'portrait-reports/portraits.json'
    paths=[shared,report_path(card)] if shared!=report_path(card) else [shared]
    rows=[r for path in paths if path.exists() for r in json.loads(path.read_text()) if r['card_id']==card['id']]
    if not rows:raise ValueError('No source report; run batch audit first')
    return next((r for r in rows if r.get('exported') and Path(r.get('output_file','')).is_file() and r.get('output_sha256')==digest(Path(r['output_file']))),rows[0])
def selected_card(card_id):
    card=next((c for c in json.loads((ROOT/'data/champions.json').read_text())['cards'] if c['id']==card_id),None)
    if not card:raise ValueError('Unknown historical card')
    return card

def resolve_source(card,row,processing=None):
    processing=processing or {}
    explicit=processing.get('source')
    recorded=row.get('original_file')
    if not explicit and not recorded:raise ValueError('No source recorded; audit this card before processing')
    reference=(ROOT/'portrait-originals'/explicit).resolve() if explicit else Path(recorded).resolve()
    allowed=(ROOT/'portrait-originals'/str(card['year'])).resolve()
    if not reference.is_relative_to(allowed):raise ValueError('Source outside selected edition')
    # An explicit existing path resolves an ambiguity. A stale extension may
    # still be rediscovered after a same-stem source replacement.
    if explicit and reference.is_file():
        if reference.suffix.lower() not in SUPPORTED:raise ValueError('Unsupported source extension')
        return reference
    if not reference.parent.is_dir():raise ValueError('Source folder is missing')
    candidates=[]
    for file in reference.parent.iterdir():
        if file.name.startswith('.') or file.suffix.lower() not in SUPPORTED or key(file.stem)!=key(reference.stem) or not file.is_file():continue
        if not file.resolve().is_relative_to(allowed):raise ValueError('Source outside selected edition')
        candidates.append(file.resolve())
    candidates=sorted(set(candidates))
    if len(candidates)>1:raise ValueError('Multiple source images match this player: '+', '.join(p.name for p in candidates)+'. Set source in processing overrides to choose one.')
    if not candidates:raise ValueError('No supported source image matches '+reference.stem)
    return candidates[0]

def resolve_info(card,processing=None):
    source=resolve_source(card,get_row(card),processing)
    image,fmt,_=load_image(source)
    return dict(path=str(source),sourceFile=str(source.relative_to((ROOT/'portrait-originals').resolve())),format=fmt,width=image.width,height=image.height)

def inspect(card,processing=None):
    row=get_row(card);source=resolve_source(card,row,processing)
    image,fmt,_=load_image(source)
    source_changed=digest(source)!=row.get('source_sha256')
    override=row.get('provenance',{}).get('override',{})
    crop=override.get('crop',[0,0,1,1]);cropped=image.crop(normalized_box(crop,image.size))
    faces=Models(ROOT/'.cache/portrait-models','cpu').faces(cropped)
    result=dict(faces=faces,crop=crop,size=list(cropped.size),sourceSize=list(image.size),sourceChanged=source_changed,sourceFile=str(source.relative_to((ROOT/'portrait-originals').resolve())),sourceFormat=fmt,sourceSha256=digest(source))
    stage=stage_dir(card);stage.mkdir(parents=True,exist_ok=True)
    model=row.get('model');mask=None
    if source_changed:
        # The cached/manual mask belongs to the exported photo, not its replacement.
        mask=None
    elif model=='existing-alpha':mask=cropped.getchannel('A')
    elif model=='manual-mask' and override.get('mask'):mask=Image.open(ROOT/override['mask']).convert('L').crop(normalized_box(crop,image.size))
    elif model and row.get('provenance',{}).get('weights',{}).get(model):
        key=hashlib.sha256(json.dumps(dict(source=row['source_sha256'],crop=override.get('crop'),model=model,weights=row['provenance']['weights'][model],segmentation_version=1),sort_keys=True).encode()).hexdigest()
        path=ROOT/'.cache/portrait-masks'/f'{key}.png'
        if path.exists():mask=Image.open(path).convert('L')
    if mask and mask.size==cropped.size:
        mask.save(stage/'mask.png');result['mask']=True
    result['diagnostics']=row.get('diagnostics',{})
    atomic_json(stage/'inspection.json',result)
    return result

def preview(card,processing,workspace=None):
    row=get_row(card).copy();stage=workspace or stage_dir(card);stage.mkdir(parents=True,exist_ok=True)
    source=resolve_source(card,row,processing)
    processing=dict(processing)
    if processing.get('source'):processing['source']=str(source.relative_to((ROOT/'portrait-originals').resolve()))
    # Always fingerprint the actual file: same-name replacements must not reuse
    # a mask keyed by the previous source hash or report stale dimensions.
    image,fmt,_=load_image(source)
    row.update(previous_source_sha256=row.get('source_sha256'),previous_mask=row.get('provenance',{}).get('override',{}).get('mask'))
    if processing.get('mask') and not processing.get('mask_source_sha256'):
        bound=row.get('previous_source_sha256') if row.get('previous_mask')==processing['mask'] else digest(source)
        if bound:processing['mask_source_sha256']=bound
    row.update(original_file=str(source),original_width=image.width,original_height=image.height,original_format=fmt,source_sha256=digest(source))
    # Start with source observations, not old derived processing warnings.
    observations=json.loads((ROOT/'scripts/portraits/observations.json').read_text()).get(card['id'],{})
    row.update(quality_warnings=list(observations.get('warnings',[])),exported=False,reused=False,error='',status='pending')
    args=SimpleNamespace(model='birefnet-portrait',quality=90,provider='cpu',output=stage/'output',reports=stage,models=ROOT/'.cache/portrait-models',force=True,refresh_masks=False)
    result=process_one(card,row,processing,Models(args.models,'cpu'),args)
    if not result.get('exported'):raise ValueError(result.get('error') or result['status'])
    path=Path(result['output_file']);metadata=measure(path,result)
    old_metadata=json.loads((ROOT/'src/components/portrait-framing.json').read_text()).get(card['id'],{})
    if card['year']>=2022:metadata['cameraVersion']=2
    atomic_json(stage/'candidate.json',dict(card_id=card['id'],source_sha256=row['source_sha256'],previous_sha256=digest(output_path(card)) if output_path(card).exists() else None,processing=processing,report=result,framing=metadata,previous_framing=old_metadata))
    return dict(sha256=digest(path),framing=metadata,warnings=result['quality_warnings'])

def accept(card):
    stage=stage_dir(card);candidate=json.loads((stage/'candidate.json').read_text());path=output_path(card)
    if (digest(path) if path.exists() else None)!=candidate['previous_sha256']:raise ValueError('Existing portrait changed; regenerate preview')
    if digest(Path(candidate['report']['original_file']))!=candidate['source_sha256']:raise ValueError('Source changed; regenerate preview')
    generated=Path(candidate['report']['output_file'])
    if not generated.resolve().is_relative_to(stage.resolve()) or digest(generated)!=candidate['report']['output_sha256']:raise ValueError('Candidate integrity mismatch')
    from datetime import datetime,timezone
    backup=ROOT/'portrait-reports/correction-backups'/card['id'].replace(':','-')/datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%f')
    backup.mkdir(parents=True)
    if path.exists():shutil.copy2(path,backup/'previous.webp')
    names=['src/components/portrait-framing.json','scripts/portraits/overrides.json','portrait-reports/portrait-manifest.json',str(report_path(card).relative_to(ROOT)),'portrait-reports/portraits.json',str(report_path(card).with_name('portrait-manifest.json').relative_to(ROOT))]
    snapshot={}
    for name in names:
        d=json.loads((ROOT/name).read_text()) if (ROOT/name).exists() else {}
        entry=next((r for r in d if r['card_id']==card['id']),None) if isinstance(d,list) else d.get('portraits',d).get(card['id'])
        snapshot[name]=entry
    atomic_json(backup/'snapshot.json',snapshot)
    shutil.copy2(generated,path)
    row=candidate['report'];row['output_file']=str(path);row['visual_review']='pending';row['reused']=False
    for name,old in snapshot.items():
        file=ROOT/name;d=json.loads(file.read_text()) if file.exists() else ([] if name.endswith('/portraits.json') else {})
        if name.endswith('portrait-framing.json'):d[card['id']]=candidate['framing']
        elif name.endswith('overrides.json'):d[card['id']]=candidate['processing']
        elif isinstance(d,list):
            exists=any(r['card_id']==card['id'] for r in d)
            d=[row if r['card_id']==card['id'] else r for r in d]
            if not exists:d.append(row)
        else:
            portraits=d.setdefault('portraits',{})
            portraits[card['id']]=dict(file='/'+str(path.relative_to(ROOT/'public')),sha256=digest(path),width=row.get('output_width',512),height=row.get('output_height',640),status=row['status'],usable=row['status'] in ['success','success_with_warnings'],warnings=row['quality_warnings'])
        atomic_json(file,d)
    rows=json.loads(report_path(card).read_text())
    write_csv(report_path(card).with_name('portrait-tracking.csv'),[{k:v for k,v in r.items() if k not in ['provenance','diagnostics']} for r in rows])
    atomic_json(stage/'last-backup.json',dict(path=str(backup),accepted_sha256=digest(path)))
    return dict(backup=str(backup.relative_to(ROOT)),sha256=digest(path))

def undo(card):
    stage=stage_dir(card);last=json.loads((stage/'last-backup.json').read_text());backup=Path(last['path'])
    if not backup.resolve().is_relative_to((ROOT/'portrait-reports/correction-backups'/card['id'].replace(':','-')).resolve()):raise ValueError('Invalid backup')
    path=output_path(card)
    if digest(path)!=last['accepted_sha256']:raise ValueError('Asset changed since replacement; refusing stale undo')
    snapshot=json.loads((backup/'snapshot.json').read_text())
    if (backup/'previous.webp').exists():shutil.copy2(backup/'previous.webp',path)
    else:path.unlink(missing_ok=True)
    for name,entry in snapshot.items():
        file=ROOT/name;d=json.loads(file.read_text())
        if isinstance(d,list):d=[entry if r['card_id']==card['id'] else r for r in d if r['card_id']!=card['id'] or entry is not None]
        else:
            entries=d.get('portraits',d)
            if entry is None:entries.pop(card['id'],None)
            else:entries[card['id']]=entry
        atomic_json(file,d)
    rows=json.loads(report_path(card).read_text())
    write_csv(report_path(card).with_name('portrait-tracking.csv'),[{k:v for k,v in r.items() if k not in ['provenance','diagnostics']} for r in rows])
    return dict(restored_sha256=digest(path) if path.exists() else None)

def object_previews(image, document):
    import base64,io
    import numpy as np
    from masking import operation_coverage
    objects={}
    for index,op in enumerate(document['operations']):
        if op['tool']!='object-box':continue
        stream=io.BytesIO();Image.fromarray(np.uint8(operation_coverage(image,op)*255)).save(stream,format='PNG')
        objects[str(index)]='data:image/png;base64,'+base64.b64encode(stream.getvalue()).decode()
    return objects


def mask_state(card, processing):
    source=resolve_source(card,get_row(card),processing)
    image,_,_=load_image(source);sha=digest(source)
    from masking import load_document
    corrections=None;incompatible=bool(processing.get('mask') and (processing.get('mask_source_sha256') or get_row(card).get('source_sha256'))!=sha)
    if processing.get('mask_corrections'):
        try:corrections=load_document(ROOT/processing['mask_corrections'],card['id'],sha,image.size)
        except ValueError:incompatible=True
    automatic=dict(processing)
    automatic.pop('mask_corrections',None)
    automatic.pop('mask',None)
    # Generate only a staged asset: opening the editor never replaces a WebP.
    stage=stage_dir(card);work=stage/'mask-work'
    preview(card,automatic,work)
    row=json.loads((work/'candidate.json').read_text())['report']
    shutil.copy2(row['automatic_mask'],stage/'automatic-mask.png')
    if corrections:
        from masking import apply_corrections
        mask=apply_corrections(image,Image.open(stage/'automatic-mask.png').convert('L'),corrections)
    elif processing.get('mask') and not incompatible:
        mask=Image.open(ROOT/processing['mask']).convert('L')
        if mask.size!=image.size:raise ValueError('Legacy manual mask source dimensions changed; review required')
    else:mask=Image.open(stage/'automatic-mask.png').convert('L')
    if processing.get('mask') and not incompatible:
        Image.open(ROOT/processing['mask']).convert('L').save(stage/'editing-base.png')
    else:shutil.copy2(stage/'automatic-mask.png',stage/'editing-base.png')
    mask.save(stage/'editing-mask.png')
    return dict(base='legacy-mask' if processing.get('mask') and not incompatible else 'automatic',version=1,card_id=card['id'],source_sha256=sha,size=list(image.size),operations=(corrections or {}).get('operations',[]),incompatible=incompatible,objects=object_previews(image,corrections or {'operations':[]}))


def stage_mask(card, body):
    processing=body.get('processing',{})
    source=resolve_source(card,get_row(card),processing);image,_,_=load_image(source)
    from masking import validate_document,apply_corrections
    document=validate_document(body['document'],card['id'],digest(source),image.size)
    # Recompute the baseline when the source/settings changed. Corrections are
    # immutable; save/undo and backups can safely retain any older reference.
    baseline=dict(processing);baseline.pop('mask_corrections',None)
    if document.get('base','automatic')=='automatic':baseline.pop('mask',None)
    stage=stage_dir(card);work=stage/'mask-work'
    preview(card,baseline,work)
    row=json.loads((work/'candidate.json').read_text())['report']
    automatic=Image.open(row['base_mask']).convert('L')
    corrected=apply_corrections(image,automatic,document)
    content=json.dumps(document,sort_keys=True,separators=(',',':')).encode()
    filename=hashlib.sha256(content).hexdigest()+'.json'
    path=ROOT/'scripts/portraits/masks/corrections'/card['id'].replace(':','-')/filename
    if not path.exists():atomic_json(path,document)
    corrected.save(stage/'editing-mask.png')
    return dict(path=str(path.relative_to(ROOT)),source_sha256=digest(source),objects=object_previews(image,document))

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('action',choices=['variants','inspect','preview','resolve','accept','undo','mask-state','stage-mask']);p.add_argument('card');args=p.parse_args()
    card=selected_card(args.card)
    import sys
    body=sys.stdin.read() if args.action in ['inspect','preview','resolve','mask-state','stage-mask'] and not sys.stdin.isatty() else ''
    processing=json.loads(body) if body.strip() else {}
    if args.action=='variants':result={}
    elif args.action=='inspect':result=inspect(card,processing)
    elif args.action=='resolve':result=resolve_info(card,processing)
    elif args.action=='preview':result=preview(card,processing)
    elif args.action=='mask-state':result=mask_state(card,processing)
    elif args.action=='stage-mask':result=stage_mask(card,processing)
    elif args.action=='accept':result=accept(card)
    else:result=undo(card)
    if args.action in ('variants', 'accept', 'undo'):
        from variants import build
        build(player=card['id'], changed=True)
    print(json.dumps(result))
if __name__=='__main__':main()
