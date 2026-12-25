#!/usr/bin/env python3
"""Build durable model comparisons from real sample-run reports (no inference)."""
import json
import argparse
from pathlib import Path
from PIL import Image,ImageDraw
from core import load_image
from sheets import tile,font
ROOT=Path(__file__).resolve().parents[2]

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--reports',type=Path,default=ROOT/'portrait-reports')
    parser.add_argument('--year',type=int)
    args=parser.parse_args();report=args.reports
    portrait={r['card_id']:r for r in json.loads((report/'portraits.json').read_text())}
    human={r['card_id']:r for r in json.loads((report/'evaluation-human/portraits.json').read_text()) if r['exported']}
    ids=sorted(k for k in human if portrait[k]['exported'] and (not args.year or portrait[k]['year']==args.year))
    out=report/'model-comparison';out.mkdir(exist_ok=True)
    for start in range(0,len(ids),3):
        sheet=Image.new('RGB',(1000,3*310),'#dfe4e5');draw=ImageDraw.Draw(sheet)
        for i,ident in enumerate(ids[start:start+3]):
            p=portrait[ident];h=human[ident];y=i*310
            draw.text((6,y+2),f'{p["player"]} | {p["team"]} | {ident}',font=font(17),fill='black')
            pictures=[(p['original_file'],'source','checker'),(p['output_file'],'Portrait / dark','dark'),(h['output_file'],'Human / dark','dark'),(p['output_file'],'Portrait / light','light'),(h['output_file'],'Human / light','light')]
            for j,(path,label,bg) in enumerate(pictures):
                sheet.paste(tile(load_image(path)[0],(200,250),bg),(j*200,y+28));draw.text((j*200+4,y+282),label,font=font(15),fill='black')
        sheet.save(out/f'models-{start//3+1:02}.jpg',quality=96)
    print(f'{len(ids)} real samples compared in {out}')

if __name__=='__main__':main()
