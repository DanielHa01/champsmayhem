#!/usr/bin/env python3
"""Stage nine restored-pipeline samples from 2021–2023 without replacing public assets."""
import argparse
import json
import shutil
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw
from core import SIZE, digest, load_image
from editor_asset import ROOT, get_row, preview, resolve_source, selected_card, stage_dir
from inventory import atomic_json

SAMPLES=['champions-2021:2:45','champions-2021:427:263','champions-2021:188:7873',
         'champions-2022:5448:1395','champions-2022:2359:1311','champions-2022:6961:683',
         'champions-2023:2304:10','champions-2023:624:7378','champions-2023:2593:438']

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory',type=Path,required=True)
    args=parser.parse_args();directory=args.directory.resolve()
    if directory==ROOT or directory.is_relative_to(ROOT/'public') or directory.is_relative_to(ROOT/'portrait-originals'):
        parser.error('Use an isolated directory outside public and originals')
    directory.mkdir(parents=True,exist_ok=True)
    overrides=json.loads((ROOT/'scripts/portraits/overrides.json').read_text())
    references={}
    for year in [2022,2023]:
        for row in json.loads((ROOT/f'portrait-reports/{year}/portraits.json').read_text()):
            if row.get('provenance',{}).get('version')=='1.0.0':references[row['card_id']]=row
    original_frames=json.loads((ROOT/'portrait-reports/2023/protection-before.json').read_text())['entries']['src/components/portrait-framing.json']
    results=[];tiles=[]
    for id in SAMPLES:
        card=selected_card(id);settings=overrides.get(id,{})
        source=resolve_source(card,get_row(card),settings);before=digest(source)
        current=ROOT/f"public/portraits/{card['year']}/{card['team_id']}/{card['player_id']}.webp";old_sha=digest(current)
        image,_,_=load_image(source)
        result=preview(card,settings)
        candidate=json.loads((stage_dir(card)/'candidate.json').read_text());row=candidate['report']
        path=Path(row['output_file']);out,_,_=load_image(path)
        assert out.size==SIZE,'Normalization dimensions changed'
        assert digest(source)==before,'Original modified'
        assert digest(current)==old_sha,'Public asset modified'
        target=directory/'normalized'/str(card['year'])/str(card['team_id'])/f"{card['player_id']}.webp"
        target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(path,target)
        expected=references.get(id,{}).get('output_sha256') or original_frames.get(id,{}).get('sha256')
        same_source=references.get(id,{}).get('source_sha256')==before if id in references else None
        results.append(dict(card_id=id,year=card['year'],handle=card['handle'],source_sha256=before,
                            public_before_sha256=old_sha,normalized_file=str(target),output_sha256=digest(path),
                            old_v1_sha256=expected,old_v1_output_identical=digest(path)==expected,
                            old_v1_source_identical=same_source,model=row['model'],status=row['status'],
                            warnings=row['quality_warnings'],framing=result['framing']))
        tile=Image.new('RGB',(600,420),'#202a2c');draw=ImageDraw.Draw(tile)
        for i,im in enumerate([image,out]):
            thumb=ImageOps.contain(im,(296,380));tile.paste(thumb,(i*300+(300-thumb.width)//2,35),thumb)
            draw.text((i*300+5,8),f"{card['year']} {card['handle']} "+('original' if i==0 else 'restored'),fill='white')
        tiles.append(tile)
        atomic_json(directory/'validation.json',results)
        print(id,row['model'],row['status'],'v1 exact:',digest(path)==expected,flush=True)
    sheet=Image.new('RGB',(1800,1260),'#202a2c')
    for i,tile in enumerate(tiles):sheet.paste(tile,((i%3)*600,(i//3)*420))
    sheet.save(directory/'normalized-samples.jpg',quality=95)
    return 0

if __name__=='__main__':raise SystemExit(main())
