"""Group actual Playwright player-card screenshots by historical team, no rendering emulation."""
import argparse
import json
import html
from collections import defaultdict
from pathlib import Path
from PIL import Image,ImageDraw
from sheets import font
from core import digest
from inventory import atomic_json
ROOT=Path(__file__).resolve().parents[2]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--year',type=int,required=True)
    p.add_argument('--reports',type=Path,required=True)
    args=p.parse_args();cards=json.loads((ROOT/'data/champions.json').read_text())['cards']
    teams=defaultdict(list);evidence=[]
    for card in cards:
        if card['year']!=args.year:continue
        path=args.reports/'application/cards'/(card['id'].replace(':','-')+'.png')
        if not path.is_file():raise FileNotFoundError(f'Missing actual browser evidence for {card["id"]}: {path}')
        teams[card['team_name']].append((card,path))
        evidence.append(dict(card_id=card['id'],screenshot=str(path),sha256=digest(path)))
    dest=args.reports/'card-presentation';dest.mkdir(exist_ok=True)
    links=[]
    for team,entries in sorted(teams.items()):
        entries.sort(key=lambda e:e[0]['handle'].casefold())
        images=[Image.open(path).convert('RGB') for _,path in entries]
        height=max(im.height for im in images)+40
        sheet=Image.new('RGB',(sum(im.width+12 for im in images)+12,height+12),'#11191b')
        ImageDraw.Draw(sheet).text((12,8),f'{team} | Champions {args.year} | actual game draft cards',font=font(17),fill='white')
        x=12
        for im in images:sheet.paste(im,(x,40));x+=im.width+12
        filename=f'{args.year}-{team}.jpg'
        sheet.save(dest/filename,quality=96)
        links.append(f'<section><h2>{html.escape(team)}</h2><a href="{html.escape(filename,quote=True)}"><img src="{html.escape(filename,quote=True)}" loading="lazy" alt="{html.escape(team,quote=True)} actual game portraits"></a></section>')
    (dest/'index.html').write_text(f'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Champions {args.year} player card review</title><style>body{{font:16px system-ui;background:#101719;color:#eee;max-width:1500px;margin:30px auto;padding:0 16px}}img{{max-width:100%;height:auto}}a{{color:#ffaca2}}section{{margin:32px 0}}</style><h1>Champions {args.year}: actual game player cards</h1><p>All historical cards, rendered by the existing React components and their measured camera metadata. Source limitations are recorded in the <a href="../final-report.md">processing report</a>.</p>'+''.join(links)+'</html>')
    atomic_json(args.reports/'card-presentation-evidence.json',evidence)
    print(f'{len(evidence)} actual game cards grouped into {len(teams)} team sheets')
if __name__=='__main__':main()
