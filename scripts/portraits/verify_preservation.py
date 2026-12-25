"""Verify a recorded file/entry baseline after incrementally adding a new year."""
import argparse
import json
import hashlib
from pathlib import Path
from core import digest
from inventory import atomic_json
ROOT=Path(__file__).resolve().parents[2]
# Shared JSON files may gain entries; all recorded historical entries must match.
SHARED={'portrait-reports/portrait-manifest.json','src/components/portrait-framing.json',
        'scripts/portraits/overrides.json','scripts/portraits/observations.json'}

def verify(baseline,root=ROOT):
    errors=[];checked=0
    for relative,sha in baseline['files'].items():
        if relative in SHARED:continue
        checked+=1;path=root/relative
        if not path.is_file() or digest(path)!=sha:errors.append(relative)
    entry_count=0;metadata_checksums={}
    for relative,entries in baseline['entries'].items():
        data=json.loads((root/relative).read_text());data=data.get('portraits',data)
        def checksum(value):
            return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
        metadata_checksums[relative]=dict(before=checksum(entries),after=checksum({k:data.get(k) for k in entries}))
        for key,value in entries.items():
            entry_count+=1
            if data.get(key)!=value:errors.append(relative+':'+key)
    return dict(protected_files_checked=checked,protected_historical_entries=entry_count,metadata_checksums=metadata_checksums,errors=errors)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--baseline',type=Path,required=True)
    p.add_argument('--output',type=Path,required=True)
    args=p.parse_args();result=verify(json.loads(args.baseline.read_text()))
    atomic_json(args.output,result);print(json.dumps(result,indent=2))
    return int(bool(result['errors']))
if __name__=='__main__':raise SystemExit(main())
