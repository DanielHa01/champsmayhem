"""Synthetic fixtures verify that selected-year work preserves earlier delivery."""
import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts/portraits'))
from inventory import inspect_sources
from process import main

class YearIsolationTests(unittest.TestCase):
    def test_discovery_never_opens_unselected_year(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for year in [2021,2022]:
                p=root/str(year)/'Team/Player.png';p.parent.mkdir(parents=True);Image.new('RGB',(80,100),'red').save(p)
            from inventory import load_image
            with patch('inventory.load_image',wraps=load_image) as load:
                _,sources=inspect_sources(root,[],{},years=[2022])
            self.assertEqual(len(sources),1)
            self.assertEqual(load.call_count,1)
            self.assertIn('/2022/',str(load.call_args.args[0]))

    def test_audit_merges_shared_manifest_without_erasing_previous_year(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);cards=[];teams=[]
            for year in [2021,2022]:
                ident=f'champions-{year}:10:1'
                cards.append(dict(id=ident,year=year,team_id='10',team_version_id=f'champions-{year}:10',player_id='1',team_name='Team',handle='Player',draft_eligible=True))
                teams.append(dict(id=f'champions-{year}:10',year=year,team_id='10',player_card_ids=[ident]))
                p=root/'raw'/str(year)/'Team/Player.png';p.parent.mkdir(parents=True);Image.new('RGB',(80,100),'red').save(p)
            data=root/'data.json';data.write_text(json.dumps(dict(schema_version=1,cards=cards,team_versions=teams)))
            manifest=root/'shared.json';old={'file':'/portraits/2021/10/1.webp','status':'success','custom':'preserve exactly'}
            manifest.write_text(json.dumps(dict(schema_version=1,portraits={cards[0]['id']:old})))
            local=root/'reports/portrait-manifest.json';local.parent.mkdir();local.write_text(json.dumps(dict(schema_version=1,custom_metadata='keep',portraits={cards[0]['id']:old})))
            argv=['process.py','--year','2022','--audit-only','--data',str(data),'--originals',str(root/'raw'),'--reports',str(root/'reports'),'--manifest',str(manifest),'--overrides',str(root/'none'),'--observations',str(root/'none')]
            with patch.object(sys,'argv',argv),contextlib.redirect_stdout(io.StringIO()):self.assertEqual(main(),0)
            self.assertEqual(json.loads(manifest.read_text())['portraits'],{cards[0]['id']:old})
            self.assertEqual(json.loads(local.read_text())['portraits'],{cards[0]['id']:old})
            self.assertEqual(json.loads(local.read_text())['custom_metadata'],'keep')
            inventory=json.loads((root/'reports/source-inventory.json').read_text())
            self.assertEqual(len(inventory),1);self.assertTrue(inventory[0]['relative'].startswith('2022/'))

if __name__=='__main__':unittest.main()
