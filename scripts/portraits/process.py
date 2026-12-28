#!/usr/bin/env python3
"""Audit and process historical portraits locally. See scripts/portraits/README.md."""
import argparse
import json
import sys
import time
from collections import Counter
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
from PIL import Image,ImageOps
from core import VERSION,Models,SIZE,clean_mask,clear_background,digest,fingerprint,load_image,meaningful_alpha,normalize,normalized_box,remove_alpha_floor
from inventory import atomic_json,cards_from,expected_row,inspect_sources,write_csv
from sheets import generate

ALLOWED_MODELS=['birefnet-portrait','birefnet-general-lite','u2net_human_seg']

def output_path(card,output):
    # Compatible with the existing UI's local-path allowlist; no colon in filenames.
    return Path(output)/str(card['year'])/str(card['team_id'])/(str(card['player_id'])+'.webp')

def manual_face(box,size):
    x0,y0,x1,y1=normalized_box(box,size)
    w,h=x1-x0,y1-y0
    return dict(box=[x0,y0,x1,y1],eyes=[[x0+w*.3,y0+h*.38],[x0+w*.7,y0+h*.38]],confidence=None,manual=True)

def choose_face(faces,override,size):
    if 'face_box' in override:return manual_face(override['face_box'],size),'manual'
    if 'subject_point' in override:
        x,y=override['subject_point'];x*=size[0];y*=size[1]
        selected=[f for f in faces if f['box'][0]<=x<=f['box'][2] and f['box'][1]<=y<=f['box'][3]]
        if len(selected)!=1:raise ValueError('Subject point must fall inside exactly one detected face; set face_box if needed')
        return selected[0],'explicit_subject'
    if len(faces)>1:raise ValueError('Multiple faces detected; set subject_point or face_box; identity cannot be inferred from size/position')
    return (faces[0],'detected') if faces else (None,'failed')

def valid_export(path,expected_hash=None):
    try:
        im,fmt,_=load_image(path)
        return fmt=='WEBP' and im.width>0 and im.height>0 and im.getchannel('A').getbbox() is not None and (not expected_hash or digest(path)==expected_hash)
    except Exception:return False

def cached_segmentation(image, source_sha256, crop, model, models, args):
    import hashlib
    cache_key=hashlib.sha256(json.dumps(dict(source=source_sha256,crop=crop,model=model,weights=models.model_hash(model),segmentation_version=1),sort_keys=True).encode()).hexdigest()
    path=args.models.parent/'portrait-masks'/f'{cache_key}.png'
    if path.exists() and not args.refresh_masks:
        with Image.open(path) as saved:mask=saved.convert('L')
        if mask.size!=image.size:raise ValueError('Cached mask dimensions mismatch')
        return mask
    mask=models.segment(image,model)
    path.parent.mkdir(parents=True,exist_ok=True)
    mask.save(path.with_suffix('.tmp.png'));path.with_suffix('.tmp.png').replace(path)
    return mask


def process_one(card,row,override,models,args):
    started=time.monotonic()
    if override.get('mode','automatic') not in ['automatic','include-objects','manual-mask']:raise ValueError('Invalid processing mode')
    image,_,_=load_image(row['original_file'])
    original_size=image.size
    original=image.copy()
    crop=normalized_box(override.get('crop',[0,0,1,1]),image.size)
    detection=image.crop(crop)
    faces=models.faces(detection)
    row['face_count']=len(faces)
    try:face,result=choose_face(faces,override,detection.size)
    except ValueError as e:
        row.update(status='needs_attention',face_detection='ambiguous',error=str(e));return row
    row['face_detection']=result
    if face:row['original_face_size']=[round(face['box'][2]-face['box'][0],2),round(face['box'][3]-face['box'][1],2)]
    cropped_face=face
    if face:
        face={**face,'box':[v+crop[i%2] for i,v in enumerate(face['box'])],'eyes':[[x+crop[0],y+crop[1]] for x,y in face['eyes']]}
    category=row['category']
    if category=='unclassified':
        ratio=(face['box'][3]-face['box'][1])/detection.height if face else 0
        category='existing_cutout' if meaningful_alpha(detection) else ('closeup' if ratio>.45 else ('long_body' if 0<ratio<.16 else ('landscape_unclassified' if image.width>image.height else 'portrait_unclassified')))
        row['category']=category
    keep_alpha=meaningful_alpha(detection) and (clear_background(detection) or 'alpha_floor' in override) and not override.get('resegment',False)
    if meaningful_alpha(image) and not clear_background(image) and 'alpha_floor' not in override:
        row['quality_warnings'].append('existing_alpha_has_no_clear_background_resegmented')
    model=override.get('model',args.model)
    if keep_alpha or override.get('skip_background_removal'):model='existing-alpha'
    if override.get('mask'):
        bound=override.get('mask_source_sha256')
        if not bound and row.get('previous_mask')==override['mask']:bound=row.get('previous_source_sha256')
        if bound and bound!=digest(row['original_file']):raise ValueError('Manual mask source changed; review incompatible mask before processing')
        model='manual-mask'
    if model not in ALLOWED_MODELS+['existing-alpha','manual-mask']:raise ValueError('Unsupported local model '+model)
    row['model']=model
    row['strategy']=('preserve_alpha' if model=='existing-alpha' else 'extract_subject')+'_'+('face_eye_alignment' if face else 'foreground_fallback')
    if override.get('framing'):row['strategy']+='_'+override['framing']
    config=dict(export='full-source-v1',quality=args.quality,provider=args.provider,category=category,observation_warnings=row['quality_warnings'],output_size=SIZE)
    ov=dict(override)
    if override.get('mask'):ov['mask_sha256']=digest(ROOT/override['mask'])
    correction=None
    if override.get('mask_corrections'):
        from masking import load_document
        correction_path=ROOT/override['mask_corrections']
        correction=load_document(correction_path,card['id'],digest(row['original_file']),original_size)
        ov['corrections_sha256']=digest(correction_path)
    fp,provenance=fingerprint(row['original_file'],ov,model,models,config)
    path=output_path(card,args.output)
    if path.resolve()==Path(row['original_file']).resolve():raise ValueError('Refusing to overwrite raw photograph')
    state_path=args.reports/'state'/f'{card["year"]}-{card["team_id"]}-{card["player_id"]}.json'
    if not args.force and state_path.exists():
        previous=json.loads(state_path.read_text())
        if previous.get('fingerprint')==fp and previous.get('output_file')==str(path) and valid_export(path,previous.get('output_sha256')):
            previous['reused']=True
            return previous
    if model=='manual-mask':
        mask=Image.open(ROOT/override['mask']).convert('L')
        if mask.size!=original_size:raise ValueError('Manual mask must match EXIF-oriented full source dimensions')
    elif model=='existing-alpha':
        if not meaningful_alpha(image):raise ValueError('skip_background_removal requires meaningful existing alpha or manual mask')
        mask=image.getchannel('A')
        if 'alpha_floor' in override:
            mask=remove_alpha_floor(mask,override['alpha_floor'])
            row['strategy']+='_repair_alpha_floor'
    else:
        try:mask=cached_segmentation(image,row['source_sha256'],None,model,models,args)
        except Exception as e:
            row.update(status='segmentation_failed',error=str(e));return row
    # Preserve the exact old segmentation input and camera for source crops.
    # Extend with full-source inference only outside that selected rectangle.
    reference_mask=mask.crop(crop)
    if crop!=(0,0,image.width,image.height) and model in ALLOWED_MODELS:
        try:reference_mask=cached_segmentation(detection,row['source_sha256'],override.get('crop'),model,models,args)
        except Exception as e:
            row.update(status='segmentation_failed',error=str(e));return row
    reference_mask=clean_mask(reference_mask,cropped_face,override.get('exclude_polygons',[]))
    # Keep the original cleanup pipeline. Legacy exclusion coordinates are crop-relative.
    polygons=[[[ (crop[0]+x*(crop[2]-crop[0]))/image.width,
                 (crop[1]+y*(crop[3]-crop[1]))/image.height] for x,y in polygon]
              for polygon in override.get('exclude_polygons',[])]
    if model!='manual-mask':
        mask=clean_mask(mask,face,polygons)
        mask.paste(reference_mask,(crop[0],crop[1]))
    automatic=mask.copy()
    image.putalpha(automatic)
    framing=dict(override)
    # Full foreground fitting is obsolete: the face camera must never shrink for objects.
    framing.pop('disable_auto_crop',None)
    if category=='closeup':framing.setdefault('framing','closeup')
    reference_image=detection.copy();reference_image.putalpha(reference_mask)
    reference,reference_diag,warnings=normalize(reference_image,cropped_face,framing)
    ref_bounds=reference.getchannel('A').point(lambda v:255 if v>24 else 0).getbbox()
    if not ref_bounds:raise ValueError('Empty automatic camera reference; check face/crop')
    rl,rt,rr,rb=ref_bounds
    reference_frame=dict(width=512,height=640,subjectBounds=dict(x=rl/512,y=rt/640,width=(rr-rl)/512,height=(rb-rt)/640),method='pipeline' if face else 'alpha-fallback',lowResolution=row['original_width']<400 or row['original_height']<400)
    if face:
        fw,fh=reference_diag['face_size'];ex,ey=reference_diag['eyes_output'];x0,y0,x1,y1=reference_diag['face_box_output']
        reference_frame.update(faceSize=dict(width=fw/512,height=fh/640),eyeCenter=dict(x=ex/512,y=ey/640),headTop=reference_diag['head_top_output']/640,faceBounds=dict(x=x0/512,y=y0/640,width=(x1-x0)/512,height=(y1-y0)/640))
    if card['year']>=2022:reference_frame['cameraVersion']=2
    if correction:
        from masking import apply_corrections
        mask=apply_corrections(original,mask,correction)
    image=original.copy();image.putalpha(mask)
    # Only exactly transparent padding may be removed. Never resize, fit, or crop
    # retained body/object pixels. All stored corrections remain in source space.
    bounds=mask.getbbox()
    if not bounds:raise ValueError('Empty corrected foreground')
    canvas=image.crop(bounds)
    l,t,r,b=bounds;scale=reference_diag['scale'];tx,ty=reference_diag['offset']
    diagnostics=dict(reference_diag,reference_frame=reference_frame,
        reference_transform=dict(scale=scale,x=(l-crop[0])*scale+round(tx),y=(t-crop[1])*scale+round(ty)),
        trim_bounds=list(bounds),source_size=list(original_size),scale=1,offset=[-l,-t],foreground=[0,0,r-l,b-t])
    if face:
        x0,y0,x1,y1=face['box'];ex=sum(p[0] for p in face['eyes'])/2;ey=sum(p[1] for p in face['eyes'])/2
        diagnostics.update(face_box_output=[x0-l,y0-t,x1-l,y1-t],face_size=[x1-x0,y1-y0],eyes_output=[ex-l,ey-t],head_top_output=(reference_diag['head_top_output']-ty)/scale+crop[1]-t)
    mask_dir=args.reports/'masks'/card['id'].replace(':','-');mask_dir.mkdir(parents=True,exist_ok=True)
    auto_path=mask_dir/('legacy-base.png' if model=='manual-mask' else 'automatic.png');current_path=mask_dir/'current.png'
    automatic.save(auto_path);mask.save(current_path)
    row.update(automatic_mask=str(auto_path) if model!='manual-mask' else None,base_mask=str(auto_path),current_mask=str(current_path))
    row['quality_warnings']=list(dict.fromkeys(row['quality_warnings']+warnings+override.get('warnings',[])))
    if row['original_width']<400 or row['original_height']<400:
        row['quality_warnings']=list(dict.fromkeys(row['quality_warnings']+['low_resolution_source']))
    if face and min(row['original_face_size'])<75:row['quality_warnings'].append('small_source_face')
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix('.tmp.webp')
    canvas.save(tmp,format='WEBP',quality=args.quality,method=6,exact=True)
    if not valid_export(tmp):
        row.update(status='segmentation_failed',error='Export did not contain meaningful transparent foreground');tmp.unlink(missing_ok=True);return row
    tmp.replace(path)
    status='success_with_warnings' if row['quality_warnings'] else 'success'
    if override.get('needs_attention'):status='needs_attention'
    row.update(output_file=str(path),output_dimensions=f'{canvas.width}x{canvas.height}',output_width=canvas.width,output_height=canvas.height,output_bytes=path.stat().st_size,output_sha256=digest(path),exported=True,status=status,normalized_face_size=diagnostics['face_size'],diagnostics=diagnostics,fingerprint=fp,provenance=provenance,seconds=round(time.monotonic()-started,3),backend=models.backends.get(model,[]),visual_review=override.get('visual_review','pending'))
    atomic_json(state_path,row)
    return row

def selected(card,args):
    return (not args.year or card['year'] in args.year) and (not args.team or card['team_name'].casefold() in [t.casefold() for t in args.team]) and (not args.player or card['handle'].casefold() in [p.casefold() for p in args.player]) and (not args.card or card['id'] in args.card)

def parser():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--data',type=Path,default=ROOT/'data/champions.json')
    p.add_argument('--originals',type=Path,default=ROOT/'portrait-originals')
    p.add_argument('--output',type=Path,default=ROOT/'public/portraits')
    p.add_argument('--reports',type=Path,default=ROOT/'portrait-reports')
    p.add_argument('--manifest',type=Path,help='Optional shared manifest; preserve entries outside the selected cards')
    p.add_argument('--models',type=Path,default=ROOT/'.cache/portrait-models')
    p.add_argument('--overrides',type=Path,default=ROOT/'scripts/portraits/overrides.json')
    p.add_argument('--observations',type=Path,default=ROOT/'scripts/portraits/observations.json')
    selection=p.add_mutually_exclusive_group()
    selection.add_argument('--year',type=int,nargs='+')
    selection.add_argument('--all',action='store_true',help='Process every available year')
    p.add_argument('--missing-only',action='store_true',help='Skip existing valid exports, even if source/settings changed')
    p.add_argument('--framing',type=Path,default=ROOT/'src/components/portrait-framing.json')
    p.add_argument('--team',nargs='+')
    p.add_argument('--player',nargs='+')
    p.add_argument('--card',nargs='+')
    p.add_argument('--model',choices=ALLOWED_MODELS,default='birefnet-portrait')
    p.add_argument('--provider',default='auto',help='auto, cpu, or an ONNX execution provider name')
    p.add_argument('--quality',type=int,default=90)
    p.add_argument('--force',action='store_true')
    p.add_argument('--refresh-masks',action='store_true',help='Re-run extraction even if a raw segmentation mask is cached (implies --force)')
    p.add_argument('--audit-only',action='store_true')
    p.add_argument('--contact-sheets',action='store_true')
    p.add_argument('--sheets-only',action='store_true',help='Regenerate QA sheets from current reports, no inference')
    return p

def main():
    p=parser();args=p.parse_args()
    if not 1<=args.quality<=100:p.error('quality must be 1..100')
    if args.missing_only and (args.force or args.refresh_masks):p.error('--missing-only cannot be combined with --force/--refresh-masks')
    if args.refresh_masks:args.force=True
    # The processor must never overwrite raw photographs.
    if args.output.resolve()==args.originals.resolve() or args.output.resolve().is_relative_to(args.originals.resolve()):p.error('Output must be outside originals')
    args.reports.mkdir(parents=True,exist_ok=True)
    overrides=json.loads(args.overrides.read_text()) if args.overrides.exists() else {}
    observations=json.loads(args.observations.read_text()) if args.observations.exists() else {}
    cards=cards_from(args.data);card_by_id={c['id']:c for c in cards}
    if args.all:
        args.year=sorted({c['year'] for c in cards if (args.originals/str(c['year'])).is_dir()})
        if not args.year:p.error('No available source years under originals')
    unknown=set(overrides)-set(card_by_id)
    if unknown:p.error('Override IDs absent from dataset: '+str(sorted(unknown)))
    targets=[c for c in cards if selected(c,args)]
    if not targets:p.error('No historical cards matched filters')
    assigned,sources=inspect_sources(args.originals,cards,overrides,years=sorted({c['year'] for c in targets}))
    atomic_json(args.reports/'source-inventory.json',sources)
    # A separate immutable baseline allows QA to prove originals stayed unchanged.
    baseline=args.reports/'original-hashes.json'
    original_hashes=json.loads(baseline.read_text()) if baseline.exists() else {}
    for s in sources:original_hashes.setdefault(s['path'],s.get('sha256'))
    atomic_json(baseline,original_hashes)
    write_csv(args.reports/'source-issues.csv',[s for s in sources if s['status']!='matched' or s.get('duplicate_source_cards') or s.get('selection_note')])
    report_path=args.reports/'portraits.json'
    prior={}
    if args.reports.resolve()==(ROOT/'portrait-reports').resolve():
        for year in sorted({c['year'] for c in cards}):
            legacy=args.reports/str(year)/'portraits.json'
            if legacy.exists():prior.update({r['card_id']:r for r in json.loads(legacy.read_text())})
    if report_path.exists():
        for r in json.loads(report_path.read_text()):
            if r.get('exported') or r['card_id'] not in prior:prior[r['card_id']]=r
    rows=[prior.get(c['id'],expected_row(c,assigned.get(c['id'],[]),observations.get(c['id'],{}),overrides.get(c['id'],{}))) for c in cards]
    by_id={r['card_id']:r for r in rows}
    target_ids={c['id'] for c in targets}
    shared=json.loads(args.manifest.read_text()) if args.manifest and args.manifest.exists() else {}
    models=Models(args.models,args.provider)
    local_manifest_path=args.reports/'portrait-manifest.json'
    local_manifest=json.loads(local_manifest_path.read_text()) if local_manifest_path.exists() else {}
    def persist():
        atomic_json(report_path,rows)
        write_csv(args.reports/'portrait-tracking.csv',[{k:v for k,v in r.items() if k not in ['provenance','diagnostics']} for r in rows])
        portraits=dict(local_manifest.get('portraits',{}))
        for r in rows:
            if r['card_id'] in portraits and r['card_id'] not in target_ids:continue
            if r.get('exported') and Path(r['output_file']).exists():
                file=Path(r['output_file'])
                try:url='/'+file.relative_to(ROOT/'public').as_posix()
                except ValueError:url=file.as_posix()
                portraits[r['card_id']]=dict(file=url,sha256=r['output_sha256'],width=r.get('output_width',512),height=r.get('output_height',640),status=r['status'],usable=r['status'] in ['success','success_with_warnings'],warnings=r['quality_warnings'])
        atomic_json(local_manifest_path,{**local_manifest,'schema_version':1,'pipeline_version':VERSION,'dataset_sha256':digest(args.data),'portraits':portraits})
        if args.manifest:
            preserved={k:v for k,v in shared.get('portraits',{}).items() if k not in target_ids}
            preserved.update({k:v for k,v in portraits.items() if k in target_ids})
            atomic_json(args.manifest,{**shared,'schema_version':1,'pipeline_version':VERSION,'dataset_sha256':digest(args.data),'portraits':preserved})
    if not args.sheets_only:
        for i,card in enumerate(targets,1):
            row=expected_row(card,assigned.get(card['id'],[]),observations.get(card['id'],{}),overrides.get(card['id'],{}))
            if args.audit_only:
                # Auditing must never erase successful exports or resume state.
                existing=prior.get(card['id'])
                if existing and existing.get('exported') and existing.get('source_sha256')==row['source_sha256']:
                    row=existing
            elif args.missing_only and valid_export(output_path(card,args.output)):
                path=output_path(card,args.output);im,_,_=load_image(path)
                row=dict(prior.get(card['id'],row),reused=True,exported=True,output_file=str(path),output_sha256=digest(path),output_bytes=path.stat().st_size,output_width=im.width,output_height=im.height,output_dimensions=f'{im.width}x{im.height}',status=prior.get(card['id'],{}).get('status','success_with_warnings'))
            elif row['status']=='pending':
                try:
                    previous=prior.get(card['id'],{})
                    row['previous_source_sha256']=previous.get('source_sha256')
                    row['previous_mask']=previous.get('provenance',{}).get('override',{}).get('mask')
                    row=process_one(card,row,overrides.get(card['id'],{}),models,args)
                except Exception as e:row.update(status='processing_failed',error=f'{type(e).__name__}: {e}')
            # Audit reuse can refer to the same object already in rows.
            snapshot=dict(row)
            by_id[card['id']].clear();by_id[card['id']].update(snapshot)
            if row.get('exported') and not row.get('reused') and not args.audit_only:
                from presentation_metadata import measure
                framing=json.loads(args.framing.read_text()) if args.framing.exists() else {}
                framing[card['id']]=measure(Path(row['output_file']),row)
                if card['year']>=2022:framing[card['id']]['cameraVersion']=2
                atomic_json(args.framing,framing)
            persist() # committed per card: interruption cannot discard a completed batch
            print(f'[{i}/{len(targets)}] {card["year"]} {card["team_name"]} / {card["handle"]}: {row["status"]}'+(' (reused)' if row.get('reused') else '')+(f' — {row["error"]}' if row['error'] else ''),flush=True)
    subset=[by_id[c['id']] for c in targets]
    if args.output.resolve() == ROOT/'public/portraits' and any(
        row.get('exported') and not row.get('reused') for row in subset
    ) and not args.audit_only and not args.sheets_only:
        from variants import build
        build(changed=True)
    if args.contact_sheets or args.sheets_only:generate(subset,args.reports)
    summary=dict(pipeline_version=VERSION,selected=len(subset),statuses=dict(Counter(r['status'] for r in subset)),exported=sum(r['exported'] for r in subset),reused=sum(r.get('reused',False) for r in subset),source_files=len(sources),source_statuses=dict(Counter(s['status'] for s in sources)),providers=models.backends)
    atomic_json(args.reports/'last-run.json',summary)
    print(json.dumps(summary,indent=2),flush=True)
    return 2 if any(r['status'] in ['processing_failed','segmentation_failed','ambiguous_match','needs_attention','missing_source'] for r in subset) else 0

if __name__=='__main__':sys.exit(main())
