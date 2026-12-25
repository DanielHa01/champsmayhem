"""Stage six real-photo examples without replacing any public portrait or override.

Run explicitly: .venv/bin/python scripts/portraits/qa_nondestructive.py
Selections are QA examples, not approved production corrections.
"""
import json
from pathlib import Path
from PIL import Image,ImageDraw,ImageOps
import numpy as np
from core import digest,load_image
from inventory import atomic_json
import editor_asset as asset

ROOT=Path(__file__).resolve().parents[2]
EXAMPLES=[
 ('full-body','champions-2021:682:458',None),
 ('studio','champions-2021:2:45',None),
 ('trophy','champions-2022:6961:683',[[.02,.34],[.96,.99]]),
 ('obstructing-monitor','champions-2021:427:261',[[.005,.24],[.44,.92]]),
 ('damaged-monitor-edge','champions-2022:628:2858',[[.001,.69],[.999,.999]]),
 ('complex-trophy','champions-2023:2593:438',[[.19,.04],[.55,.999]]),
]


def main():
    work=ROOT/'.cache/portrait-qa/non-destructive';work.mkdir(parents=True,exist_ok=True)
    output=ROOT/'docs/qa/portrait-masks';output.mkdir(parents=True,exist_ok=True)
    public={str(p):digest(p) for p in (ROOT/'public/portraits').rglob('*.webp')}
    overrides=json.loads((ROOT/'scripts/portraits/overrides.json').read_text())
    originals={};results=[]
    sheet=Image.new('RGB',(1000,len(EXAMPLES)*310),'#1d2929');draw=ImageDraw.Draw(sheet)
    for index,(scenario,ident,box) in enumerate(EXAMPLES):
        card=asset.selected_card(ident);settings=dict(overrides.get(ident,{}));source=asset.resolve_source(card,asset.get_row(card),settings)
        originals[str(source)]=digest(source);raw,_,_=load_image(source)
        directory=work/ident.replace(':','-')
        before=asset.preview(card,settings,directory/'automatic')
        before_row=json.loads((directory/'automatic/candidate.json').read_text())['report']
        selected=[]
        if box:selected=[dict(tool='object-box',action='restore',points=box,opacity=1)]
        if scenario=='obstructing-monitor':
            selected += [dict(tool='polygon',action='erase',points=[[0,.24],[.44,.24],[.44,.29],[.378,.262],[0,.397]],opacity=1),dict(tool='polygon',action='restore',points=[[0,.397],[.378,.262],[.492,.782],[.087,.852],[0,.55]],opacity=1)]
        if scenario=='damaged-monitor-edge':
            # Deliberate synthetic damage to this real-photo mask, then restore
            # the authentic bezel pixels from the raw photograph.
            selected += [dict(tool='brush',action='erase',points=[[.25,.85],[.70,.78]],radius=.015,hardness=1,opacity=1),dict(tool='brush',action='restore',points=[[.25,.85],[.70,.78]],radius=.015,hardness=1,opacity=1),dict(tool='polygon',action='erase',points=[[0,.69],[.2,.69],[.2,.87],[0,.90]],opacity=1),dict(tool='polygon',action='restore',points=[[0,.90],[.20,.87],[.50,.84],[.80,.76],[1,.70],[1,1],[0,1]],opacity=1)]
        if selected:
            doc=dict(version=1,card_id=ident,source_sha256=digest(source),size=list(raw.size),operations=selected)
            corrections=directory/'qa-corrections.json';atomic_json(corrections,doc)
            settings.update(mode='include-objects',mask_corrections=str(corrections))
        after=asset.preview(card,settings,directory/'corrected')
        after_row=json.loads((directory/'corrected/candidate.json').read_text())['report']
        replay=asset.preview(card,settings,directory/'replay')
        assert before['framing']['referenceFrame']==after['framing']['referenceFrame'],ident+' changed camera'
        assert after['sha256']==replay['sha256'],ident+' replay mismatch'
        base=np.asarray(Image.open(before_row['current_mask']).convert('L')).astype(int)
        final=np.asarray(Image.open(after_row['current_mask']).convert('L')).astype(int)
        restored=int(np.count_nonzero(final>base));removed=int(np.count_nonzero(final<base))
        if box:assert restored>0,ident+' did not retain additional pixels'
        row=dict(scenario=scenario,card_id=ident,handle=card['handle'],source_sha256=digest(source),source_size=list(raw.size),output_size=[after['framing']['width'],after['framing']['height']],restored_pixels=restored,removed_pixels=removed,reference_camera_unchanged=True,replay_identical=True,qa_operations=selected,workspace=str(directory.relative_to(ROOT)))
        results.append(row);print(json.dumps(row),flush=True)
        for column,im in enumerate([raw,Image.open(before_row['output_file']).convert('RGBA'),Image.open(after_row['output_file']).convert('RGBA')]):
            im.thumbnail((315,270));x=column*330+(315-im.width)//2;y=index*310+35
            background=Image.new('RGBA',im.size,'#384943');background.alpha_composite(im);sheet.paste(background.convert('RGB'),(x,y))
        draw.text((5,index*310+5),f"{scenario}: {card['handle']} {card['year']} | original / automatic full cutout / corrected full cutout",fill='white')
    assert all(digest(Path(p))==sha for p,sha in public.items()),'Public portrait changed'
    assert all(digest(Path(p))==sha for p,sha in originals.items()),'Raw photo changed'
    sheet.save(output/'representative-cutouts.jpg',quality=92)
    atomic_json(output/'evidence.json',dict(real_photo_examples=results,public_webps_verified=len(public),originals_verified=len(originals),public_assets_unchanged=True,raw_photos_unchanged=True,production_settings_unchanged=json.loads((ROOT/'scripts/portraits/overrides.json').read_text())==overrides,scope='Staged QA only; object selections are examples requiring owner review.'))


if __name__=='__main__':main()
