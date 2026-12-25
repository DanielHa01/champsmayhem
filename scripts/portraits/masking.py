"""Original-coordinate, non-generative mask corrections shared by editor and batch."""
import json
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw


def validate_document(doc, card_id, source_sha256, size):
    if doc.get('version') != 1 or doc.get('card_id') != card_id:
        raise ValueError('Mask version/card mismatch; review required')
    if doc.get('source_sha256') != source_sha256 or doc.get('size') != list(size):
        raise ValueError('Mask source changed; review incompatible corrections before processing')
    if doc.get('base','automatic') not in ['automatic','legacy-mask']:raise ValueError('Invalid mask base')
    operations = doc.get('operations')
    if not isinstance(operations, list) or len(operations) > 2000:
        raise ValueError('Expected at most 2000 mask operations')
    total = 0
    for op in operations:
        if op.get('tool') not in ['brush', 'polygon', 'object-box'] or op.get('action') not in ['restore', 'erase']:
            raise ValueError('Invalid mask tool/action')
        points = op.get('points', [])
        minimum = 3 if op['tool'] == 'polygon' else 2 if op['tool'] == 'object-box' else 1
        if not isinstance(points, list) or not minimum <= len(points) <= 20000 or (op['tool'] == 'object-box' and len(points) != 2):
            raise ValueError('Invalid mask points')
        total += len(points)
        if total > 100000:raise ValueError('Too many mask points')
        for point in points:
            if not isinstance(point,list) or len(point)!=2 or any(isinstance(v,bool) or not isinstance(v,(int,float)) or not math.isfinite(v) or not 0<=v<=1 for v in point):
                raise ValueError('Mask points must be normalized original coordinates')
        for key,lo,hi,default in [('opacity',.01,1,1),('radius',.00000001,.5,.03),('hardness',0,1,1)]:
            value=op.get(key,default)
            if isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or not lo<=value<=hi:raise ValueError('Invalid brush '+key)
    return doc


def load_document(path, card_id, source_sha256, size):
    return validate_document(json.loads(path.read_text()),card_id,source_sha256,size)


def operation_coverage(image, op):
    w,h=image.size
    if op['tool']=='brush':
        coverage=np.zeros((h,w),np.float32)
        radius=op.get('radius',.03)*min(w,h);hardness=op.get('hardness',1)
        points=op['points'];samples=[points[0]]
        for a,b in zip(points,points[1:]):
            steps=max(1,math.ceil(math.hypot((b[0]-a[0])*w,(b[1]-a[1])*h)/max(.5,radius*.25)))
            samples.extend([[a[0]+(b[0]-a[0])*i/steps,a[1]+(b[1]-a[1])*i/steps] for i in range(1,steps+1)])
        for x,y in samples:
            cx,cy=x*w,y*h
            l,t=max(0,math.floor(cx-radius)),max(0,math.floor(cy-radius))
            r,b=min(w,math.ceil(cx+radius+1)),min(h,math.ceil(cy+radius+1))
            yy,xx=np.ogrid[t:b,l:r];distance=np.hypot(xx+.5-cx,yy+.5-cy)/radius
            strength=(distance<=1).astype(np.float32) if hardness==1 else np.clip((1-distance)/max(1e-8,1-hardness),0,1)
            coverage[t:b,l:r]=np.maximum(coverage[t:b,l:r],strength)
        return coverage
    if op['tool']=='polygon':
        result=Image.new('L',image.size)
        ImageDraw.Draw(result).polygon([(round(x*w),round(y*h)) for x,y in op['points']],fill=255)
        return np.asarray(result).astype(np.float32)/255
    (x0,y0),(x1,y1)=op['points']
    l,t,r,b=round(min(x0,x1)*w),round(min(y0,y1)*h),round(max(x0,x1)*w),round(max(y0,y1)*h)
    if r-l<3 or b-t<3 or (l==0 and t==0 and r==w and b==h):raise ValueError('Object box needs a tight rectangle and some background outside it')
    labels=np.zeros((h,w),np.uint8)
    # GrabCut estimates foreground only inside the chosen box. No object categories,
    # synthesis, or global background retention. Difficult edges remain editable.
    cv2.setRNGSeed(0)
    cv2.grabCut(np.asarray(image.convert('RGB')),labels,(l,t,r-l,b-t),np.zeros((1,65)),np.zeros((1,65)),5,cv2.GC_INIT_WITH_RECT)
    selected=np.isin(labels,[cv2.GC_FGD,cv2.GC_PR_FGD]).astype(np.float32)
    selected[:t]=0;selected[b:]=0;selected[:,:l]=0;selected[:,r:]=0
    return selected


def apply_corrections(image, automatic, document):
    alpha=np.asarray(automatic).astype(np.float32)
    for op in document['operations']:
        strength=operation_coverage(image,op)*op.get('opacity',1)
        target=255 if op['action']=='restore' else 0
        alpha=np.floor(alpha+(target-alpha)*strength+.5)
    return Image.fromarray(np.uint8(np.clip(alpha,0,255)))
