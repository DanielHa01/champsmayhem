"""Read-only portrait measurements for UI camera framing. Never exports images.

Reuse hash-verified pipeline face/eye/head diagnostics. New cutouts can use the
existing local YuNet model; failed/ambiguous detection records an alpha fallback.
Only Pillow is required when every portrait has existing pipeline diagnostics.
"""
import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]


def measure(path, report=None, detector=None):
    image = Image.open(path).convert('RGBA')
    width, height = image.size
    bounds = image.getchannel('A').point(lambda value: 255 if value > 24 else 0).getbbox()
    if not bounds:
        raise ValueError(f'Empty portrait: {path}')
    left, top, right, bottom = bounds
    result = dict(width=width, height=height,
                  subjectBounds=dict(x=left/width, y=top/height,
                                     width=(right-left)/width, height=(bottom-top)/height))
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    diagnostics = (report or {}).get('diagnostics', {})
    if (report or {}).get('output_sha256') == digest and diagnostics.get('reference_frame'):
        result['referenceFrame']=diagnostics['reference_frame']
        result['referenceTransform']=diagnostics['reference_transform']
    if (report or {}).get('output_sha256') == digest and diagnostics.get('eyes_output') and diagnostics.get('face_size'):
        fw, fh = diagnostics['face_size']
        ex, ey = diagnostics['eyes_output']
        result.update(faceSize=dict(width=fw/width, height=fh/height),
                      eyeCenter=dict(x=ex/width, y=ey/height),
                      headTop=diagnostics['head_top_output']/height,
                      method='pipeline',
                      lowResolution='low_resolution_source' in report.get('quality_warnings', []))
        if diagnostics.get('face_box_output'):
            x0,y0,x1,y1=diagnostics['face_box_output']
            result['faceBounds']=dict(x=x0/width,y=y0/height,width=(x1-x0)/width,height=(y1-y0)/height)
    elif detector is not None:
        import cv2
        import numpy as np
        # Composite for detection only; image files are never changed.
        background = Image.new('RGB', image.size, '#d0d0d0')
        background.paste(image, mask=image.getchannel('A'))
        detector.setInputSize((width, height))
        _, faces = detector.detect(cv2.cvtColor(np.asarray(background), cv2.COLOR_RGB2BGR))
        if faces is not None and len(faces) == 1:
            x, y, fw, fh = map(float, faces[0][:4])
            ex = float((faces[0][4] + faces[0][6])/2)
            ey = float((faces[0][5] + faces[0][7])/2)
            head_region = image.getchannel('A').crop((max(0, int(x-fw*.25)), 0, min(width, int(x+fw*1.25)), max(1, int(y+fh))))
            head_bounds = head_region.point(lambda value: 255 if value > 80 else 0).getbbox()
            result.update(faceBounds=dict(x=x/width, y=y/height, width=fw/width, height=fh/height),
                          faceSize=dict(width=fw/width, height=fh/height),
                          eyeCenter=dict(x=ex/width, y=ey/height),
                          headTop=(head_bounds[1] if head_bounds else top)/height, method='yunet')
    if 'eyeCenter' not in result:
        result.update(method='alpha-fallback', warning='No unambiguous face; estimated from subject bounds')
    # Keep the hash so stale metadata is detectable when regenerating.
    result['sha256'] = digest
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT/'src/components/portrait-framing.json')
    parser.add_argument('--year', type=int, nargs='+', help='Measure only these years; preserve all other existing entries')
    parser.add_argument('--detect-source', action='store_true', help='Measure face boxes in originals using existing per-card crops; no image regeneration')
    parser.add_argument('--reports', type=Path, default=ROOT/'portrait-reports')
    args = parser.parse_args()
    reports = args.reports/'portraits.json'
    rows = json.loads(reports.read_text()) if reports.exists() else []
    by_id = {row['card_id']: row for row in rows}
    data = json.loads((ROOT/'data/champions.json').read_text())
    measurements = json.loads(args.output.read_text()) if args.output.exists() else {}
    detector = None
    model = ROOT/'.cache/portrait-models/yunet.onnx'
    for card in sorted(data['cards'], key=lambda card: card['id']):
        if args.year and card['year'] not in args.year:
            continue
        path = ROOT/f"public/portraits/{card['year']}/{card['team_id']}/{card['player_id']}.webp"
        if not path.exists():
            continue
        report = by_id.get(card['id'])
        valid_report = report and report.get('output_sha256') == hashlib.sha256(path.read_bytes()).hexdigest() and report.get('diagnostics', {}).get('eyes_output')
        if not valid_report and detector is None and model.exists():
            try:
                import cv2
                detector = cv2.FaceDetectorYN.create(str(model), '', (512, 640), .8, .3, 5000)
            except ImportError:
                pass
        measurements[card['id']] = measure(path, report, detector)
        if card['year'] >= 2022:
            measurements[card['id']]['cameraVersion']=2
        if args.detect_source and valid_report:
            from core import Models,load_image,normalized_box
            from process import choose_face
            overrides=json.loads((ROOT/'scripts/portraits/overrides.json').read_text())
            override=overrides.get(card['id'],{})
            original,_,_=load_image(report['original_file'])
            if override.get('crop'):original=original.crop(normalized_box(override['crop'],original.size))
            face,_=choose_face(Models(ROOT/'.cache/portrait-models','cpu').faces(original),override,original.size)
            if face:
                scale=report['diagnostics']['scale'];tx,ty=report['diagnostics']['offset']
                x0,y0,x1,y1=face['box']
                measurements[card['id']]['faceBounds']=dict(x=(x0*scale+tx)/512,y=(y0*scale+ty)/640,width=(x1-x0)*scale/512,height=(y1-y0)*scale/640)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(measurements, indent=2)+'\n')
    counts = {method: sum(row['method'] == method for row in measurements.values()) for method in ['pipeline', 'yunet', 'alpha-fallback']}
    print(json.dumps(dict(portraits=len(measurements), methods=counts, output=str(args.output))))


if __name__ == '__main__':
    main()
