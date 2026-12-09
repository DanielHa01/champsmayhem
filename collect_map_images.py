#!/usr/bin/env python3
"""Download VALORANT map art and export two local WebP variants for Champs Mayhem.

Run from the repository root: python collect_map_images.py
Dependencies: pip install requests pillow
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from PIL import Image, ImageOps

API = 'https://valorant-api.com/v1/maps'
STANDARD_MAPS = ('Abyss', 'Ascent', 'Bind', 'Breeze', 'Corrode', 'Fracture',
                 'Haven', 'Icebox', 'Lotus', 'Pearl', 'Split', 'Summit', 'Sunset')
MAX_BYTES = 30 * 1024 * 1024


def slug(name):
    return re.sub(r'[^a-z0-9]+', '-', name.casefold()).strip('-')


def atomic_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + '.tmp')
    temp.write_bytes(data)
    temp.replace(path)


def write_json(path, obj):
    atomic_write(path, (json.dumps(obj, indent=2, ensure_ascii=False) + '\n').encode())


def read_json(path, default):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else default


def session():
    s = requests.Session()
    s.headers['User-Agent'] = 'ChampsMayhem-MapAssetCollector/1.0'
    retry = Retry(total=3, backoff_factor=1, status_forcelist=[429, 500, 502, 503, 504],
                  allowed_methods={'GET'}, respect_retry_after_header=True)
    s.mount('https://', HTTPAdapter(max_retries=retry))
    return s


def get_catalog(http, local=None):
    if local:
        payload = json.loads(local.read_text(encoding='utf-8'))
    else:
        response = http.get(API, params={'language': 'en-US'}, timeout=(10, 45))
        response.raise_for_status()
        payload = response.json()
    rows = payload.get('data') if isinstance(payload, dict) else payload
    if not isinstance(rows, list) or not rows:
        raise ValueError('Map catalog does not contain a nonempty data array')
    return {slug(m['displayName']): m for m in rows if isinstance(m, dict) and m.get('displayName')}


def decode(raw):
    with Image.open(io.BytesIO(raw)) as im:
        im.load()
        return ImageOps.exif_transpose(im).convert('RGBA')


def download(http, url, cache, refresh=False):
    parsed = urlparse(url)
    if parsed.scheme != 'https' or parsed.hostname != 'media.valorant-api.com':
        raise ValueError(f'Unexpected asset host: {url}')
    path = cache / (hashlib.sha256(url.encode()).hexdigest() + '.img')
    if path.exists() and not refresh:
        try:
            return decode(path.read_bytes())
        except (OSError, ValueError):
            pass  # Replace corrupt cache entries.
    with http.get(url, stream=True, timeout=(10, 45)) as response:
        response.raise_for_status()
        if urlparse(response.url).hostname != 'media.valorant-api.com':
            raise ValueError('Unexpected asset redirect')
        raw = bytearray()
        for chunk in response.iter_content(65536):
            raw.extend(chunk)
            if len(raw) > MAX_BYTES:
                raise ValueError('Image exceeds download size limit')
    im = decode(bytes(raw))
    atomic_write(path, raw)
    return im


def render(im, size, quality):
    # Crop, never stretch. Keep artwork clean; overlays belong in React.
    cropped = ImageOps.fit(im, size, Image.Resampling.LANCZOS, centering=(0.5, 0.5))
    rgb = Image.new('RGB', size, '#151c20')
    if cropped.mode == 'RGBA':
        rgb.paste(cropped, mask=cropped.getchannel('A'))
    else:
        rgb.paste(cropped.convert('RGB'))
    buf = io.BytesIO()
    rgb.save(buf, 'WEBP', quality=quality, method=6)
    return buf.getvalue()


def valid_image(path, size):
    try:
        with Image.open(path) as im:
            return im.format == 'WEBP' and im.size == size and im.verify() is None
    except (OSError, ValueError, SyntaxError):
        return False


def asset_path(prefix, name):
    return prefix.rstrip('/') + '/' + name


def build_map(http, row, key, out, cache, prefix, banner_size, thumb_size, refresh=False):
    # Download splash once. If unavailable, use the list artwork for both variants.
    loaded = {}
    errors = []
    def get(field):
        url = row.get(field)
        if not url:
            return None
        if url not in loaded:
            try:
                loaded[url] = download(http, url, cache, refresh)
            except (requests.RequestException, OSError, ValueError) as exc:
                loaded[url] = None
                errors.append(f'{field}: {exc}')
        return loaded[url]

    splash = get('splash')
    icon = get('listViewIcon')
    if splash is None and icon is None:
        raise ValueError('No usable artwork: ' + '; '.join(errors))
    banner = splash if splash is not None else icon
    thumb = icon if icon is not None else banner
    banner_field = 'splash' if splash is not None else 'listViewIcon'
    thumb_field = 'listViewIcon' if icon is not None else banner_field
    # Avoid upscaling a tiny list icon if a larger splash can supply the thumbnail.
    if splash is not None and (thumb.width < thumb_size[0] or thumb.height < thumb_size[1]):
        thumb = splash
        thumb_field = 'splash'
    banner_file, thumb_file = f'{key}-banner.webp', f'{key}-thumbnail.webp'
    banner_bytes = render(banner, banner_size, 85)
    thumb_bytes = render(thumb, thumb_size, 80)
    atomic_write(out / banner_file, banner_bytes)
    atomic_write(out / thumb_file, thumb_bytes)
    entry = {'id': key, 'name': row['displayName'], 'uuid': row.get('uuid'),
             'banner': asset_path(prefix, banner_file), 'thumbnail': asset_path(prefix, thumb_file)}
    provenance = {'banner_source': row.get(banner_field), 'thumbnail_source': row.get(thumb_field),
                  'banner_field': banner_field, 'thumbnail_field': thumb_field,
                  'banner_size': list(banner_size), 'thumbnail_size': list(thumb_size),
                  'banner_bytes': len(banner_bytes), 'thumbnail_bytes': len(thumb_bytes),
                  'warnings': errors}
    return entry, provenance


def size_arg(value):
    try:
        w, h = (int(x) for x in value.lower().split('x'))
        if not (1 <= w <= 4096 and 1 <= h <= 4096):
            raise ValueError()
        return w, h
    except ValueError:
        raise argparse.ArgumentTypeError('Use WIDTHxHEIGHT (1–4096 pixels each)')


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out', type=Path, default=Path('public/maps'))
    p.add_argument('--cache', type=Path, default=Path('.cache/valorant-maps'))
    p.add_argument('--maps', nargs='+', help='Map names, e.g. Ascent Haven Bind; default: all 13 standard maps')
    p.add_argument('--catalog', type=Path, help='Optional locally saved API JSON response')
    p.add_argument('--banner-size', type=size_arg, default=(960, 400))
    p.add_argument('--thumbnail-size', type=size_arg, default=(320, 128))
    p.add_argument('--url-prefix', help='Public browser URL prefix; defaults to path relative to public/')
    p.add_argument('--refresh', action='store_true', help='Redownload cached artwork and rebuild outputs')
    args = p.parse_args(argv)
    out = args.out
    if args.url_prefix is None:
        try:
            rel = out.resolve().relative_to(Path('public').resolve())
            prefix = '/' + rel.as_posix().strip('/') if rel.parts else ''
        except ValueError:
            p.error('--url-prefix is required when --out is outside public/')
    else:
        prefix = args.url_prefix
    wanted = list(dict.fromkeys(slug(n) for n in (args.maps or STANDARD_MAPS)))
    if any(not n for n in wanted):
        p.error('Invalid map name')
    out.mkdir(parents=True, exist_ok=True)
    manifest_path = out / 'maps.json'
    sources_path = out / 'map-sources.json'
    # Partial runs merge mappings, preserving previously collected assets.
    manifest = read_json(manifest_path, {})
    sources = read_json(sources_path, {})
    report = {'requested': len(wanted), 'built': [], 'skipped': [], 'failed': {}}
    with session() as http:
        try:
            catalog = get_catalog(http, args.catalog)
        except (requests.RequestException, OSError, ValueError) as exc:
            print(f'Catalog request failed: {exc}', file=sys.stderr)
            return 1
        for key in wanted:
            row = catalog.get(key)
            if not row:
                report['failed'][key] = 'Not found in map catalog'
                print(f'MISSING {key}')
                continue
            expected_paths = (asset_path(prefix, f'{key}-banner.webp'), asset_path(prefix, f'{key}-thumbnail.webp'))
            entry = manifest.get(key, {})
            if (not args.refresh and key in sources and entry.get('uuid') == row.get('uuid')
                and (entry.get('banner'), entry.get('thumbnail')) == expected_paths
                and valid_image(out / f'{key}-banner.webp', args.banner_size)
                and valid_image(out / f'{key}-thumbnail.webp', args.thumbnail_size)):
                report['skipped'].append(key)
                print(f'SKIP {key}')
                continue
            try:
                entry, source = build_map(http, row, key, out, args.cache, prefix,
                                          args.banner_size, args.thumbnail_size, args.refresh)
                manifest[key], sources[key] = entry, source
                report['built'].append(key)
                print(f'OK {key}: {(source["banner_bytes"] + source["thumbnail_bytes"]) / 1024:.1f} KiB')
            except (requests.RequestException, OSError, ValueError) as exc:
                report['failed'][key] = str(exc)
                print(f'FAILED {key}: {exc}', file=sys.stderr)
    write_json(manifest_path, manifest)
    write_json(sources_path, sources)
    report['total_mapped'] = len(manifest)
    write_json(out / 'map-image-report.json', report)
    print(f'Built {len(report["built"])}, skipped {len(report["skipped"])}, failed {len(report["failed"])}; mapped {len(manifest)}')
    return int(bool(report['failed']))


if __name__ == '__main__':
    raise SystemExit(main())
