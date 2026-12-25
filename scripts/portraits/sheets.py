"""Labeled visual QA: originals, comparisons, uniform frames and edge backgrounds."""
from collections import defaultdict
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageOps
import textwrap
from core import load_image

def font(size=18):
    for p in ['/System/Library/Fonts/Supplemental/Arial.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']:
        if Path(p).exists():return ImageFont.truetype(p,size)
    return ImageFont.load_default(size=size)

def background(kind,size):
    w,h=size
    if kind=='game':
        # Current Players.css .player-portrait-stage background.
        return Image.new('RGBA',size,'#202a2c')
    im=Image.new('RGBA',size,{'dark':'#101820','light':'#f2f2ed','checker':'#eeeeee'}[kind])
    if kind=='checker':
        d=ImageDraw.Draw(im)
        for y in range(0,h,16):
            for x in range(0,w,16):
                if (x//16+y//16)%2:d.rectangle((x,y,x+15,y+15),fill='#bcbcbc')
    return im

def tile(image,size=(256,320),kind='checker',contain=True):
    bg=background(kind,size)
    if contain:
        image=ImageOps.contain(image,size,Image.Resampling.LANCZOS)
    else:image=image.resize(size,Image.Resampling.LANCZOS)
    bg.alpha_composite(image,((size[0]-image.width)//2,(size[1]-image.height)//2))
    return bg.convert('RGB')

def generate(rows,report_dir,originals=True):
    groups=defaultdict(list)
    for r in rows:
        groups[(r['year'],r['team'])].append(r)
    root=Path(report_dir)
    for (year,team),entries in sorted(groups.items()):
        entries.sort(key=lambda r:r['player'].casefold())
        name=f'{year}-{team}'
        # At most 3 source/result pairs per page so each thumbnail remains legible.
        for mode in ['originals','before-after','teams','backgrounds','alignment']:
            if mode=='originals' and not originals:continue
            dest=root/mode;dest.mkdir(parents=True,exist_ok=True)
            chunk_size=3 if mode=='before-after' else (2 if mode=='backgrounds' else 6)
            for offset in range(0,len(entries),chunk_size):
                chunk=entries[offset:offset+chunk_size]
                count=2 if mode=='before-after' else (4 if mode=='backgrounds' else 1)
                tw,th=(300,375) if mode=='originals' else (256,320)
                width=tw*count*len(chunk);sheet=Image.new('RGB',(width,th+170),'#dfe4e5');d=ImageDraw.Draw(sheet)
                for i,r in enumerate(chunk):
                    x=i*tw*count
                    d.text((x+6,5),f'{r["player"]} | {team}',font=font(16),fill='black')
                    d.text((x+6,26),str(r.get('strategy') or r.get('category',''))[:count*29],font=font(14),fill='black')
                    source=None;out=None
                    try:
                        if r.get('original_file'):source=load_image(r['original_file'])[0]
                        if r.get('exported') and Path(r['output_file']).is_file():out=load_image(r['output_file'])[0]
                    except Exception:pass
                    pictures=[source] if mode=='originals' else ([source,out] if mode=='before-after' else [out]*count)
                    for j,im in enumerate(pictures):
                        bg=['dark','light','checker','game'][j] if mode=='backgrounds' else 'checker'
                        if im:
                            rendered=tile(im,(tw,th),bg)
                            if mode=='alignment':
                                diag=r.get('diagnostics',{});draw=ImageDraw.Draw(rendered)
                                eyes=diag.get('eyes_output')
                                if eyes:draw.line((0,eyes[1]/2,256,eyes[1]/2),fill='#ff4433',width=1)
                                draw.line((128,0,128,320),fill='#20bb88',width=1)
                                head=diag.get('head_top_output')
                                if head is not None:draw.line((0,head/2,256,head/2),fill='#66aaff',width=1)
                            sheet.paste(rendered,(x+j*tw,50))
                        else:d.text((x+j*tw+10,130),'No portrait\n'+r['status'],font=font(16),fill='black')
                        if mode=='backgrounds':d.text((x+j*tw+6,th+54),bg,font=font(16),fill='black')
                    if mode!='backgrounds':d.text((x+6,th+56),r['status'],font=font(14),fill='black')
                    warnings=', '.join(r.get('quality_warnings',[])) or 'No recorded quality warnings'
                    for line_no,line in enumerate(textwrap.wrap(warnings,width=max(28,count*34))[:5]):
                        d.text((x+6,th+78+line_no*16),line,font=font(12),fill='#603020')
                sheet.save(dest/f'{name}-{offset//chunk_size+1:02}.jpg',quality=94)
