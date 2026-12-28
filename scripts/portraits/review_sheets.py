#!/usr/bin/env python3
"""Make a complete per-team visual survey and a local HTML report index."""
import argparse
import html
import json
from collections import defaultdict
from pathlib import Path
from PIL import Image,ImageDraw
from core import load_image
from sheets import tile,font
ROOT=Path(__file__).resolve().parents[2]

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--year',type=int,default=2021)
    parser.add_argument('--reports',type=Path,default=ROOT/'portrait-reports')
    args=parser.parse_args()
    report=args.reports
    rows=json.loads((report/'portraits.json').read_text())
    teams=defaultdict(list)
    for r in rows:
        if r['year']==args.year:teams[r['team']].append(r)
    dest=report/'review';dest.mkdir(exist_ok=True)
    links=[]
    for team,entries in sorted(teams.items()):
        entries.sort(key=lambda r:r['player'].casefold())
        canvas=Image.new('RGB',(len(entries)*256,1120),'#dfe4e5');draw=ImageDraw.Draw(canvas)
        for i,r in enumerate(entries):
            x=i*256
            draw.text((x+5,4),r['player'],font=font(17),fill='black')
            draw.text((x+5,26),'Original',font=font(14),fill='black')
            original=load_image(r['original_file'])[0] if r['original_file'] else None
            out=load_image(r['output_file'])[0] if r['exported'] else None
            if original:canvas.paste(tile(original),(x,48))
            draw.text((x+5,373),r['status'],font=font(14),fill='black')
            draw.text((x+5,394),r['strategy'][:31],font=font(12),fill='black')
            if out:
                canvas.paste(tile(out),(x,420))
                for j,kind in enumerate(['dark','light','checker','game']):
                    bx=x+(j%2)*128;by=766+(j//2)*176
                    canvas.paste(tile(out,(128,160),kind),(bx,by))
                    draw.text((bx+3,by+160),kind,font=font(12),fill='black')
            else:draw.text((x+10,500),'No source / no portrait',font=font(16),fill='black')
        name=f'{args.year}-{team}.jpg';canvas.save(dest/name,quality=96)
        links.append(f'<section><h2>{html.escape(team)}</h2><a href="review/{html.escape(name,quote=True)}"><img loading="lazy" src="review/{html.escape(name,quote=True)}" alt="{html.escape(team,quote=True)} originals, portraits and four backgrounds"></a></section>')
    index='''<!doctype html><html lang="en"><meta charset="utf-8"><title>Champs Mayhem portrait QA</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{background:#111b20;color:#e9eeee;font:16px system-ui;margin:24px auto;max-width:1560px;padding:0 16px}a{color:#f5c5a3}img{max-width:100%;height:auto}section{margin:40px 0}p{max-width:850px;line-height:1.6}</style><h1>Historical portrait QA · Champions 2021</h1><p>Originals, normalized portraits and dark/light/checkerboard/game-background previews for all 16 teams. Click a sheet for full resolution. Review-only portraits are explicitly labeled; missing Lakia has no invented replacement.</p><p><a href="initial-audit.md">Initial audit</a> · <a href="final-report.md">Final report</a> · <a href="portrait-tracking.csv">Tracking CSV</a> · <a href="portrait-manifest.json">Manifest</a> · <a href="validation.json">Asset checks</a></p>'''+''.join(links)+'</html>'
    index=index.replace('Champions 2021',f'Champions {args.year}').replace('Review-only portraits are explicitly labeled; missing Lakia has no invented replacement.','Source limitations and review-only portraits are explicitly recorded in the processing report.')
    (report/'index.html').write_text(index)
    print(f'{len(teams)} complete team review sheets; {report/"index.html"}')

if __name__=='__main__':main()
