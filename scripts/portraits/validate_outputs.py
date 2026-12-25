#!/usr/bin/env python3
"""Check real delivered assets and source integrity, separately from unit fixtures."""
import argparse
import csv
import json
import re
from collections import Counter
from pathlib import Path
from PIL import Image
from core import SIZE,clear_background,digest,meaningful_alpha
from inventory import atomic_json,cards_from

ROOT=Path(__file__).resolve().parents[2]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--year',type=int,default=2021)
    p.add_argument('--reports',type=Path,default=ROOT/'portrait-reports')
    args=p.parse_args()
    rows=json.loads((args.reports/'portraits.json').read_text())
    manifest=json.loads((args.reports/'portrait-manifest.json').read_text())
    cards=cards_from(ROOT/'data/champions.json')
    errors=[];checks=0
    def check(ok,message):
        nonlocal checks
        checks+=1
        if not ok:errors.append(message)
    check(len(rows)==len(cards),'report does not cover every dataset card')
    check({r['card_id'] for r in rows}=={c['id'] for c in cards},'historical report IDs differ from dataset')
    with (args.reports/'portrait-tracking.csv').open(encoding='utf-8-sig',newline='') as stream:csv_rows=list(csv.DictReader(stream))
    check(len(csv_rows)==len(cards),'CSV row count differs from dataset')
    baseline=json.loads((args.reports/'original-hashes.json').read_text())
    for path,sha in baseline.items():
        check(Path(path).is_file() and digest(path)==sha,f'Original changed or missing: {path}')
    check(manifest['dataset_sha256']==digest(ROOT/'data/champions.json'),'manifest bound to wrong dataset')
    subset=[r for r in rows if r['year']==args.year]
    exported=[r for r in subset if r['exported']]
    for row in exported:
        path=Path(row['output_file'])
        check(path.is_file(),f'Missing export {row["card_id"]}')
        if not path.exists():continue
        with Image.open(path) as im:
            check(im.format=='WEBP',f'Wrong format {path}')
            expected=(row.get('output_width',512),row.get('output_height',640))
            check(im.size==expected,f'Wrong dimensions {path}')
            check('A' in im.getbands() and im.getchannel('A').getbbox() is not None,f'Missing meaningful real alpha {path}')

        check(digest(path)==row['output_sha256'],f'Output hash mismatch {path}')
        m=manifest['portraits'].get(row['card_id'])
        check(m is not None,f'Export missing from manifest {path}')
        if m:
            check((m['width'],m['height'])==expected,f'Manifest dimensions mismatch {path}')
            check(bool(re.fullmatch(r'/portraits/\d{4}/\d+/\d+\.webp',m['file'])),f'Invalid local runtime path {m["file"]}')
            check(m['sha256']==row['output_sha256'],f'Manifest hash mismatch {path}')
            check(m['usable']==(row['status'] in ['success','success_with_warnings']),f'Incorrect usable gate {path}')
        c=next(c for c in cards if c['id']==row['card_id'])
        check(path.parts[-3:]==(str(c['year']),str(c['team_id']),str(c['player_id'])+'.webp'),f'Wrong historical asset destination {path}')
    sources=json.loads((args.reports/'source-inventory.json').read_text())
    selected_sources=[s for s in sources if str(args.year)==Path(s['relative']).parts[0]]
    processed_paths={r['original_file'] for r in subset if r['status']!='pending'}
    for s in selected_sources:
        check(s['path'] in processed_paths or s['status']!='matched',f'Valid source left unprocessed {s["path"]}')
    check(not any(r['status']=='pending' for r in subset),'Selected year has unprocessed cards')
    result=dict(year=args.year,checks=checks,errors=errors,expected_cards=len(subset),available_sources=len(selected_sources),exported=len(exported),usable=sum(r['status'] in ['success','success_with_warnings'] for r in subset),statuses=dict(Counter(r['status'] for r in subset)),originals_verified=len(baseline),output_bytes=sum(r['output_bytes'] for r in exported))
    atomic_json(args.reports/'validation.json',result)
    print(json.dumps(result,indent=2))
    return 1 if errors else 0

if __name__=='__main__':raise SystemExit(main())
