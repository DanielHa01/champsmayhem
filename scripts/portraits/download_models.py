#!/usr/bin/env python3
"""Explicit, one-time model download. Processing itself never uses the network."""
import argparse
import hashlib
import json
import urllib.request
from pathlib import Path

MODELS = {
    'birefnet-portrait': ('https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-portrait-epoch_150.onnx', 'c3a64a6abf20250d090cd055f12a3b67'),
    'birefnet-general-lite': ('https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx', '4fab47adc4ff364be1713e97b7e66334'),
    'u2net_human_seg': ('https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net_human_seg.onnx', 'c09ddc2e0104f800e3e1bb4652583d1f'),
    'yunet': ('https://media.githubusercontent.com/media/opencv/opencv_zoo/47534e27c9851bb1128ccc0102f1145e27f23f98/models/face_detection_yunet/face_detection_yunet_2026may.onnx', None),
}
YUNET_SHA256 = 'ebafce4e3c118d6554634be5c27ab333b4c047a9a8c3faf1d7cf93101c22f0f0'

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--models', nargs='+', choices=MODELS, default=['yunet', 'birefnet-portrait', 'u2net_human_seg'])
    p.add_argument('--directory', type=Path, default=Path('.cache/portrait-models'))
    args = p.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)
    records = {}
    for name in args.models:
        url, md5 = MODELS[name]
        dest = args.directory / (name + '.onnx')
        if not dest.exists():
            print('Downloading', name, flush=True)
            tmp = dest.with_suffix('.download')
            with urllib.request.urlopen(url, timeout=120) as response, tmp.open('wb') as out:
                while block := response.read(1024 * 1024):
                    out.write(block)
            if md5 and hashlib.md5(tmp.read_bytes()).hexdigest() != md5:
                raise ValueError(f'Checksum mismatch: {name}')
            tmp.replace(dest)
        payload = dest.read_bytes()
        if md5 and hashlib.md5(payload).hexdigest() != md5:
            raise ValueError(f'Checksum mismatch: {name}')
        if name == 'yunet' and hashlib.sha256(payload).hexdigest() != YUNET_SHA256:
            raise ValueError('YuNet SHA256 mismatch')
        records[name] = dict(url=url, sha256=hashlib.sha256(payload).hexdigest(), bytes=len(payload))
        print(name, records[name], flush=True)
    record_path = args.directory / 'downloads.json'
    prior = json.loads(record_path.read_text()) if record_path.exists() else {}
    prior.update(records)
    record_path.write_text(json.dumps(prior, indent=2) + '\n')

if __name__ == '__main__':
    main()
