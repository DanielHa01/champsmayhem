"""Local, non-generative extraction and similarity transforms (no runtime imports)."""
import hashlib
import importlib.metadata
import json
import math
import os
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageOps

VERSION = '2.0.0'
SIZE = (512, 640)
RESAMPLE = Image.Resampling.LANCZOS

def digest(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()

def load_image(path):
    with Image.open(path) as image:
        fmt, original_size = image.format, image.size
        image = ImageOps.exif_transpose(image)
        image.load()
        # Conversion preserves authentic colors; no relighting, mirroring or synthesis.
        return image.convert('RGBA'), fmt, original_size

def meaningful_alpha(image):
    a = np.asarray(image.getchannel('A'))
    return float(np.mean(a < 250)) > .005 and float(np.mean(a > 200)) > .01

def clear_background(image):
    return float(np.mean(np.asarray(image.getchannel('A')) < 5)) > .005

def remove_alpha_floor(mask, floor):
    if not isinstance(floor,(float,int)) or not math.isfinite(floor) or not 0<=floor<.98:
        raise ValueError('alpha_floor must be a normalized number in [0,.98)')
    a=np.asarray(mask).astype(np.float32)
    return Image.fromarray(np.uint8(np.clip(np.rint((a-255*floor)/(1-floor)),0,255)))

def normalized_box(box, size):
    if len(box) != 4 or not all(isinstance(x, (float, int)) and math.isfinite(x) for x in box):
        raise ValueError('Expected normalized [left, top, right, bottom]')
    l, t, r, b = box
    if not (0 <= l < r <= 1 and 0 <= t < b <= 1):
        raise ValueError('Crop/face rectangle must be within [0,1] with positive area')
    w, h = size
    result=tuple(round(v * (w if i % 2 == 0 else h)) for i, v in enumerate(box))
    if result[0]>=result[2] or result[1]>=result[3]:
        raise ValueError('Normalized rectangle resolves to zero pixels')
    return result

class Models:
    """One face detector and one reusable ONNX session per model/backend."""
    def __init__(self, directory, provider='auto'):
        self.directory = Path(directory)
        self.provider = provider
        self.sessions = {}
        self.hashes = {}
        self.detector = None
        self.backends = {}

    def model_hash(self, name):
        if name not in self.hashes:
            path = self.directory / f'{name}.onnx'
            if not path.is_file():
                raise FileNotFoundError(f'Missing local model {path}; run download_models.py explicitly')
            self.hashes[name] = digest(path)
        return self.hashes[name]

    def faces(self, image):
        self.model_hash('yunet')
        if self.detector is None:
            self.detector = cv2.FaceDetectorYN.create(str(self.directory / 'yunet.onnx'), '', (320, 320), .75, .3, 5000)
        # YuNet works best when faces are <300px; keep source coordinates in report.
        factor = min(1., 960 / max(image.size))
        rgb = np.asarray(image.convert('RGB'))
        if factor != 1:
            rgb = cv2.resize(rgb, None, fx=factor, fy=factor, interpolation=cv2.INTER_AREA)
        self.detector.setInputSize((rgb.shape[1], rgb.shape[0]))
        _, found = self.detector.detect(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
        result = []
        for f in [] if found is None else found:
            x, y, w, h = (float(v / factor) for v in f[:4])
            # Five landmarks are eyes, nose and mouth corners; retain authentic tilt.
            points = (f[4:14].reshape(5, 2) / factor).tolist()
            result.append(dict(box=[x, y, x+w, y+h], eyes=points[:2], landmarks=points, confidence=float(f[14])))
        return sorted(result, key=lambda f: (f['box'][0], f['box'][1]))

    def session(self, name):
        import onnxruntime as ort
        self.model_hash(name)
        if name in self.sessions:
            return self.sessions[name]
        available = ort.get_available_providers()
        accelerators = ['CUDAExecutionProvider', 'ROCMExecutionProvider', 'CoreMLExecutionProvider', 'DmlExecutionProvider', 'OpenVINOExecutionProvider']
        requested = ([p for p in accelerators if p in available][:1] if self.provider == 'auto' else ([] if self.provider == 'cpu' else [self.provider])) + ['CPUExecutionProvider']
        options = ort.SessionOptions()
        options.intra_op_num_threads = min(4, os.cpu_count() or 1)
        options.inter_op_num_threads = 1
        options.log_severity_level = 3
        try:
            session = ort.InferenceSession(str(self.directory / f'{name}.onnx'), sess_options=options, providers=requested)
        except Exception as error:
            print(f'Accelerator initialization failed ({error}); retrying CPU', flush=True)
            session = ort.InferenceSession(str(self.directory / f'{name}.onnx'), sess_options=options, providers=['CPUExecutionProvider'])
        self.backends[name] = session.get_providers()
        self.sessions[name] = session
        return session

    def segment(self, image, name):
        session = self.session(name)
        side = 320 if name == 'u2net_human_seg' else 1024
        a = np.asarray(image.convert('RGB').resize((side, side), RESAMPLE)).astype(np.float32)
        a /= max(float(a.max()), 1.)
        a = (a - np.array([.485, .456, .406], dtype=np.float32)) / np.array([.229, .224, .225], dtype=np.float32)
        inputs = a.transpose(2, 0, 1)[None]
        def infer(s):
            return s.run(None, {s.get_inputs()[0].name: inputs})[0][0, 0]
        try:
            prediction = infer(session)
        except Exception as error:
            import onnxruntime as ort
            if session.get_providers() == ['CPUExecutionProvider']:
                raise
            print(f'Accelerated inference failed ({error}); retrying CPU', flush=True)
            options = ort.SessionOptions(); options.intra_op_num_threads = 4
            session = ort.InferenceSession(str(self.directory / f'{name}.onnx'), sess_options=options, providers=['CPUExecutionProvider'])
            self.sessions[name] = session; self.backends[name] = session.get_providers()
            prediction = infer(session)
        if name.startswith('birefnet'):
            prediction = 1 / (1 + np.exp(-np.clip(prediction, -80, 80)))
        lo, hi = float(prediction.min()), float(prediction.max())
        if not np.isfinite(prediction).all() or hi-lo < 1e-6:
            raise ValueError('Segmentation produced empty/constant/nonfinite mask')
        mask = Image.fromarray(np.uint8(np.clip((prediction-lo)/(hi-lo)*255, 0, 255))).resize(image.size, RESAMPLE)
        return mask

def clean_mask(mask, face=None, polygons=()):
    """Remove disconnected background flecks, retaining face-connected body/accessories.

    Only trim components when a face is known; never pick the largest person.
    Manual exclusion polygons remove observed equipment without filling hidden body.
    """
    from PIL import ImageDraw
    a = np.asarray(mask).copy()
    if face:
        count, labels, stats, _ = cv2.connectedComponentsWithStats((a > 32).astype('uint8'), 8)
        x0,y0,x1,y1 = [int(v) for v in face['box']]
        region = labels[max(0,y0):min(a.shape[0],y1),max(0,x0):min(a.shape[1],x1)]
        candidates = np.unique(region); candidates = candidates[candidates != 0]
        if candidates.size:
            keep = set(int(x) for x in candidates)
            # Retain nearby detached fine detail/hands; discard only small remote flecks.
            for k in range(1,count):
                if stats[k,cv2.CC_STAT_AREA] >= a.size*.004:
                    keep.add(k)
            valid = np.isin(labels,list(keep)).astype('uint8')
            valid = cv2.dilate(valid,np.ones((5,5),np.uint8))
            a[valid == 0] = 0
    result = Image.fromarray(a)
    draw = ImageDraw.Draw(result)
    for polygon in polygons:
        if len(polygon)<3 or any(len(p)!=2 or any(not 0<=v<=1 for v in p) for p in polygon):
            raise ValueError('Exclusion polygons require normalized points')
        draw.polygon([(round(x*mask.width),round(y*mask.height)) for x,y in polygon],fill=0)
    return result

def normalize(image, face, override):
    """Isotropic face/eye alignment constrained by hair and actual available pixels."""
    bounds = image.getchannel('A').point(lambda v: 255 if v>24 else 0).getbbox()
    if not bounds:
        raise ValueError('Empty foreground')
    left,top,right,bottom = bounds
    warnings=[]
    if face:
        x0,y0,x1,y1 = face['box']; fw,fh=x1-x0,y1-y0
        eye_x = sum(p[0] for p in face['eyes'])/2
        eye_y = sum(p[1] for p in face['eyes'])/2
        # Audited chest-up target: face height 180px, eyes ~166px, hair >=28px.
        scale = min(180/fh, 156/fw)
        # Side-on, close-up and wide gestures adapt naturally rather than stretching.
        if override.get('framing') == 'closeup':
            scale = min(scale, 470/(right-left))
        # Avoid a floating lower source edge: modest enlargement only, never synthesize.
        needed = (640-166)/max(1,bottom-eye_y)
        if needed > scale and not override.get('disable_auto_crop'):
            scale = min(needed,scale*1.15)
        if override.get('disable_auto_crop'):
            scale = min(470/(right-left),600/(bottom-top))
        scale *= float(override.get('scale',1))
        tx = 256-eye_x*scale
        ty = 166-eye_y*scale
        # Find head-top in a face-width neighborhood, so raised hands don't lower heads.
        aa=np.asarray(image.getchannel('A'))
        ll=max(0,int(x0-fw*.25));rr=min(image.width,int(x1+fw*.25))
        head_region=aa[:max(1,int(y1)),ll:rr]
        ys=np.where(head_region>80)[0]
        headtop=float(ys.min()) if ys.size else top
        ty=max(ty,28-headtop*scale)
        if override.get('disable_auto_crop'):
            tx=256-(left+right)/2*scale
            ty=28-top*scale
        if top*scale+ty<0: warnings.append('raised_gesture_cropped')
        if bottom*scale+ty<620: warnings.append('source_torso_ends_above_canvas_bottom')
        if scale>1.5: warnings.append('source_upscaled')
        normalized_face=[round(fw*scale,2),round(fh*scale,2)]
    else:
        scale=min(470/(right-left),600/(bottom-top))
        tx=256-(left+right)/2*scale;ty=28-top*scale
        normalized_face=[];warnings.append('face_detection_failed_foreground_fit_fallback')
    tx+=float(override.get('offset_x',0))*512
    ty+=float(override.get('offset_y',0))*640
    if not all(math.isfinite(v) for v in [scale,tx,ty]) or not 0<scale<100:
        raise ValueError('Invalid framing adjustment')
    # PIL affine uses inverse mapping. Premultiplied alpha prevents dark RGB fringe.
    # LANCZOS resize first, then translate; there is no anisotropic scaling or rotation.
    resized=image.resize((max(1,round(image.width*scale)),max(1,round(image.height*scale))),RESAMPLE)
    canvas=Image.new('RGBA',SIZE)
    canvas.alpha_composite(resized,(round(tx),round(ty)))
    shoulder_y=min(image.height-1,max(0,round(face['box'][3]+(face['box'][3]-face['box'][1])*.4))) if face else None
    shoulder_pixels=np.where(np.asarray(image.getchannel('A'))[shoulder_y]>80)[0] if shoulder_y is not None else []
    diagnostics=dict(source_face_box=face['box'] if face else None,source_eyes=face['eyes'] if face else None,face_box_output=[round(face['box'][i]*scale+(tx if i%2==0 else ty),2) for i in range(4)] if face else None,face_size=normalized_face,scale=scale,offset=[tx,ty],foreground=list(bounds),eyes_output=[round(eye_x*scale+tx,2),round(eye_y*scale+ty,2)] if face else None,head_top_output=round(headtop*scale+ty,2) if face else None,shoulder_y=shoulder_y,shoulder_span=([int(shoulder_pixels[0]),int(shoulder_pixels[-1])] if len(shoulder_pixels) else []),available_torso=round(bottom-face['box'][3],2) if face else None)
    return canvas,diagnostics,warnings

def fingerprint(source, override, model, models, config):
    versions={name:importlib.metadata.version(name) for name in ['pillow','numpy','opencv-python-headless','onnxruntime']}
    # Report layout and model-comparison helpers cannot change portrait pixels.
    files={name:digest(Path(__file__).parent/name) for name in ['core.py','process.py','inventory.py','masking.py']}
    body=dict(source=digest(source),override=override,model=model,weights={n:models.model_hash(n) for n in ['yunet']+([model] if model not in ['existing-alpha','manual-mask'] else [])},config=config,version=VERSION,code=files,dependencies=versions)
    return hashlib.sha256(json.dumps(body,sort_keys=True).encode()).hexdigest(),body
