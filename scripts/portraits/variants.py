"""Build immutable game images from finished cutouts. Never run segmentation here."""
import argparse
import hashlib
import io
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import get_ident

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / 'public'
MANIFEST = ROOT / 'src/image-assets.json'
# Long edge, normal quality and soft byte budget. No extra alpha quantization.
SIZES = {
    'thumbnail': (256, 77, 20_000),
    'standard': (640, 82, 70_000),
    'large': (1024, 85, 150_000),
}


def digest(content):
    return hashlib.sha256(content).hexdigest()


RECIPE = digest(json.dumps(SIZES).encode())


def publish(folder, content):
    path = PUBLIC / folder / 'v' / (digest(content) + '.webp')
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists() or path.read_bytes() != content:
        tmp = path.with_suffix(f'.{os.getpid()}.{get_ident()}.tmp')
        tmp.write_bytes(content)
        tmp.replace(path)
    return '/' + path.relative_to(PUBLIC).as_posix()


def generate(card, previous, changed):
    path = PUBLIC / 'portraits' / str(card['year']) / card['team_id'] / (card['player_id'] + '.webp')
    raw = path.read_bytes()
    fingerprint = digest(raw)

    def valid(name):
        asset = previous.get(name, {})
        target = PUBLIC / asset.get('url', '')[1:]
        return target.is_file() and digest(target.read_bytes()) == target.stem

    if changed and previous.get('hash') == fingerprint and all(valid(name) for name in SIZES):
        return previous

    with Image.open(io.BytesIO(raw)) as master:
        entry = dict(width=master.width, height=master.height, hash=fingerprint)
        # Resample the entire canvas with premultiplied alpha. The original
        # framing remains valid because it is expressed in stage units.
        rgba = master.convert('RGBA')
        by_size = {}
        for name, (edge, quality, budget) in SIZES.items():
            edge = min(edge, max(master.size))
            if edge not in by_size:
                image = rgba.copy()
                image.thumbnail((edge, edge), Image.Resampling.LANCZOS)
                # Allow a few unusually detailed cutouts to exceed the budget
                # rather than blurring their edges or discarding fine props.
                for q in range(quality, quality - 16, -5):
                    buf = io.BytesIO()
                    image.save(buf, 'WEBP', quality=q, method=4)
                    encoded = buf.getvalue()
                    if len(encoded) <= budget:
                        break
                if edge == max(master.size) and len(raw) <= len(encoded):
                    encoded = raw
                by_size[edge] = dict(url=publish('portraits', encoded),
                                     width=image.width, height=image.height)
            entry[name] = by_size[edge]
        return entry


def build(year=None, player=None, changed=False):
    cards = json.loads((ROOT / 'data/champions.json').read_text())['cards']
    selected = [c for c in cards if (not year or c['year'] == year)
                and (not player or player in (c['id'], c['player_id']))]
    if not selected:
        raise ValueError('No historical cards match these filters')
    previous = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    portraits = previous.get('portraits', {})
    if previous.get('recipe') != RECIPE and changed:
        selected = cards
        changed = False
    with ThreadPoolExecutor(max_workers=4) as pool:
        entries = pool.map(lambda c: generate(c, portraits.get(c['id'], {}), changed), selected)
        portraits.update({card['id']: entry for card, entry in zip(selected, entries)})
    if not year and not player:
        portraits = {c['id']: portraits[c['id']] for c in cards}
    maps = {}
    for path in sorted((PUBLIC / 'maps').glob('*.webp')):
        maps['/maps/' + path.name] = publish('maps', path.read_bytes())
    logos = {team: publish('team-logos', (PUBLIC / url[1:]).read_bytes())
             for team, url in json.loads((PUBLIC / 'team-logos/team-logos.json').read_text()).items()}
    manifest = {'recipe': RECIPE, 'portraits': dict(sorted(portraits.items())), 'maps': maps, 'logos': logos}
    tmp = MANIFEST.with_suffix('.tmp')
    tmp.write_text(json.dumps(manifest, separators=(',', ':')) + '\n')
    tmp.replace(MANIFEST)
    if not year and not player:
        used = set(logos.values()) | set(maps.values()) | {entry[key]['url'] for entry in portraits.values() for key in SIZES}
        for folder in ('maps', 'portraits', 'team-logos'):
            for path in (PUBLIC / folder / 'v').glob('*.webp'):
                if '/' + path.relative_to(PUBLIC).as_posix() not in used:
                    path.unlink()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--year', type=int)
    parser.add_argument('--player', help='Stable player ID or historical card ID')
    parser.add_argument('--changed', action='store_true', help='Only missing or modified assets')
    build(**vars(parser.parse_args()))
