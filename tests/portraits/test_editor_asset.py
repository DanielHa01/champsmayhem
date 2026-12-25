"""Synthetic checks for selected-card correction; no game images are written."""
import sys
import unittest
from pathlib import Path
from PIL import Image,ImageDraw
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts/portraits'))
from core import normalize
from process import manual_face
class EditorAssetTests(unittest.TestCase):
    def test_disable_automatic_crop_preserves_available_subject(self):
        image=Image.new('RGBA',(400,1200));ImageDraw.Draw(image).rectangle((30,20,370,1190),fill='red')
        face=manual_face([.3,.08,.7,.23],image.size)
        normal,_,_=normalize(image,face,{})
        uncropped,diagnostics,_=normalize(image,face,{'disable_auto_crop':True})
        bounds=uncropped.getchannel('A').point(lambda a:255 if a>24 else 0).getbbox()
        self.assertLess(bounds[3],640)
        self.assertLess(diagnostics['scale'],1)
        self.assertNotEqual(normal.tobytes(),uncropped.tobytes());self.assertEqual(uncropped.size,(512,640))
    def test_processing_records_face_coordinates_for_the_processed_preview(self):
        image=Image.new('RGBA',(400,700));ImageDraw.Draw(image).rectangle((30,20,370,699),fill='red')
        face=manual_face([.3,.08,.7,.3],image.size)
        _,diagnostics,_=normalize(image,face,{})
        self.assertEqual(diagnostics.get('source_face_box'),face['box'])
        self.assertEqual(diagnostics.get('source_eyes'),face['eyes'])
        self.assertEqual(len(diagnostics.get('face_box_output',[])),4)
if __name__=='__main__':unittest.main()

class StagedReplacementTests(unittest.TestCase):
    def test_accept_and_undo_preserve_other_entries_and_previous_pixels(self):
        for year in range(2021,2027):
            with self.subTest(year=year):self.replacement_round_trip(year)

    def replacement_round_trip(self,year):
        import tempfile,json
        from unittest.mock import patch
        import editor_asset as asset
        from core import digest
        with tempfile.TemporaryDirectory() as temporary:
            root=Path(temporary);card=dict(id=f'champions-{year}:10:1',year=year,team_id='10',player_id='1')
            def put(name,value):
                path=root/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(value));return path
            raw=root/f'portrait-originals/{year}/Team/Player.png';raw.parent.mkdir(parents=True);Image.new('RGB',(50,50),'red').save(raw)
            path=root/f'public/portraits/{year}/10/1.webp';path.parent.mkdir(parents=True);Image.new('RGBA',(512,640),(255,0,0,80)).save(path);original=path.read_bytes()
            oldrow=dict(card_id=card['id'],original_file=str(raw),output_file=str(path),output_sha256=digest(path))
            other=f'champions-{2022 if year==2021 else 2021}:10:1';protected={'untouched':True}
            put('src/components/portrait-framing.json',{card['id']:{'old':True},other:protected})
            put('scripts/portraits/overrides.json',{other:protected})
            directory='portrait-reports' if year==2021 else f'portrait-reports/{year}'
            put(f'{directory}/portraits.json',[oldrow,{'card_id':other,**protected}])
            put('data/champions.json',{'cards':[card]})
            for name in set(['portrait-reports/portrait-manifest.json',f'{directory}/portrait-manifest.json']):put(name,{'portraits':{card['id']:{'old':True},other:protected}})
            with patch.object(asset,'ROOT',root):
                self.assertEqual(asset.selected_card(card['id']),card)
                self.assertEqual(asset.get_row(card),oldrow)
                stage=asset.stage_dir(card);stage.mkdir(parents=True)
                candidate=stage/'new.webp';Image.new('RGBA',(512,640),(0,255,0,100)).save(candidate)
                report={**oldrow,'output_file':str(candidate),'output_sha256':digest(candidate),'quality_warnings':[],'status':'success'}
                put(str((stage/'candidate.json').relative_to(root)),dict(previous_sha256=digest(path),source_sha256=digest(raw),processing={'offset_x':.02},framing={'cameraVersion':2},report=report))
                result=asset.accept(card)
                self.assertNotEqual(path.read_bytes(),original)
                self.assertEqual((root/result['backup']/'previous.webp').read_bytes(),original)
                self.assertEqual(json.loads((root/'src/components/portrait-framing.json').read_text())[other],protected)
                with self.assertRaisesRegex(ValueError,'changed'):asset.accept(card)
                asset.undo(card)
                self.assertEqual(path.read_bytes(),original)
                self.assertEqual(json.loads((root/'src/components/portrait-framing.json').read_text())[card['id']],{'old':True})
                self.assertEqual(json.loads((root/f'{directory}/portraits.json').read_text())[0],oldrow)
                self.assertEqual(digest(raw),asset.digest(raw))

class ReplacedSourceTests(unittest.TestCase):
    """Same-path replacements must invalidate masks without touching live assets."""
    def test_preview_refreshes_source_hash_dimensions_and_segmentation(self):
        import tempfile,json
        from types import SimpleNamespace
        from unittest.mock import patch
        import editor_asset as asset
        from core import digest
        from inventory import atomic_json,expected_row
        from process import process_one
        with tempfile.TemporaryDirectory() as temporary:
            root=Path(temporary)
            card=dict(id='champions-2022:10:1',year=2022,team_id='10',player_id='1',handle='Synthetic',team_name='Team',draft_eligible=True)
            source=root/'portrait-originals/2022/Team/Synthetic.png';source.parent.mkdir(parents=True)
            Image.new('RGB',(300,500),'red').save(source)
            row=expected_row(card,[dict(status='matched',path=str(source),format='PNG',width=300,height=500,sha256=digest(source))],{}, {})
            class LocalModels:
                backends={}
                def __init__(self):self.calls=0
                def model_hash(self,name):return 'synthetic-'+name
                def faces(self,image):return [manual_face([.35,.08,.65,.32],image.size)]
                def segment(self,image,name):
                    self.calls+=1
                    mask=Image.new('L',image.size)
                    ImageDraw.Draw(mask).rectangle((image.width*.1,image.height*.02,image.width*.9,image.height-1),fill=255)
                    return mask
            models=LocalModels()
            args=SimpleNamespace(model='birefnet-portrait',quality=90,provider='cpu',output=root/'public/portraits',reports=root/'portrait-reports/2022',models=root/'.cache/portrait-models',force=True,refresh_masks=False)
            old=process_one(card,row,{},models,args)
            self.assertTrue(old['exported']);self.assertEqual(models.calls,1)
            live=Path(old['output_file']);previous=live.read_bytes()
            atomic_json(args.reports/'portraits.json',[old])
            atomic_json(root/'scripts/portraits/observations.json',{})
            atomic_json(root/'src/components/portrait-framing.json',{})
            with patch.object(asset,'ROOT',root),patch.object(asset,'Models',return_value=models):
                for size,color in [((300,500),'blue'),((400,600),'green')]:
                    Image.new('RGB',size,color).save(source)
                    source_bytes=source.read_bytes()
                    asset.preview(card,{})
                    candidate=json.loads((asset.stage_dir(card)/'candidate.json').read_text())
                    self.assertEqual(candidate['report']['source_sha256'],digest(source))
                    self.assertEqual((candidate['report']['original_width'],candidate['report']['original_height']),size)
                    self.assertEqual(live.read_bytes(),previous)
                    self.assertEqual(source.read_bytes(),source_bytes)
                self.assertEqual(models.calls,3)
                replacement=source.with_suffix('.webp')
                Image.new('RGB',(420,620),'yellow').save(replacement)
                source.unlink()
                # A stale explicitly saved extension must also find the replacement.
                asset.preview(card,{'source':'2022/Team/Synthetic.png'})
                candidate=json.loads((asset.stage_dir(card)/'candidate.json').read_text())
                self.assertEqual(Path(candidate['report']['original_file']),replacement.resolve())
                self.assertEqual(candidate['report']['original_format'],'WEBP')
                self.assertEqual(candidate['processing']['source'],'2022/Team/Synthetic.webp')
                self.assertEqual(candidate['report']['source_sha256'],digest(replacement))
                self.assertEqual(models.calls,4)
                self.assertEqual(live.read_bytes(),previous)
                inspection=asset.inspect(card)
                self.assertTrue(inspection['sourceChanged'])
                self.assertEqual(inspection['sourceFormat'],'WEBP')
                self.assertFalse(inspection.get('mask',False))

class SourceFormatDiscoveryTests(unittest.TestCase):
    """Synthetic files: extension discovery must agree across inspect and preview."""
    def test_discovers_new_extension_and_sniffs_format_with_stale_explicit_path(self):
        import tempfile
        from unittest.mock import patch
        import editor_asset as asset
        with tempfile.TemporaryDirectory() as temporary:
            root=Path(temporary);old=root/'portrait-originals/2022/Team/Synthetic.jpg';old.parent.mkdir(parents=True)
            replacement=old.with_suffix('.webp');Image.new('RGB',(80,120),'blue').save(replacement)
            card=dict(id='champions-2022:1:2',year=2022,team_name='Team',handle='Synthetic')
            row=dict(original_file=str(old))
            with patch.object(asset,'ROOT',root):
                self.assertEqual(asset.resolve_source(card,row),replacement.resolve())
                self.assertEqual(asset.resolve_source(card,row,{'source':'2022/Team/Synthetic.jpg'}),replacement.resolve())
                # The actual encoding can differ even when the extension is unchanged.
                replacement.unlink();Image.new('RGB',(80,120),'red').save(old,format='PNG')
                with patch.object(asset,'get_row',return_value=row):
                    result=asset.resolve_info(card)
                self.assertEqual(result['format'],'PNG')
                self.assertEqual(result['path'],str(old.resolve()))
    def test_ambiguous_sources_require_explicit_choice_and_reject_outside_year(self):
        import tempfile
        from unittest.mock import patch
        import editor_asset as asset
        with tempfile.TemporaryDirectory() as temporary:
            root=Path(temporary);old=root/'portrait-originals/2022/Team/Synthetic.jpg';old.parent.mkdir(parents=True)
            Image.new('RGB',(80,120),'red').save(old);new=old.with_suffix('.png');Image.new('RGB',(80,120),'blue').save(new)
            card=dict(id='champions-2022:1:2',year=2022,team_name='Team',handle='Synthetic');row=dict(original_file=str(old))
            with patch.object(asset,'ROOT',root):
                with self.assertRaisesRegex(ValueError,'Multiple source'):asset.resolve_source(card,row)
                self.assertEqual(asset.resolve_source(card,row,{'source':'2022/Team/Synthetic.png'}),new.resolve())
                with self.assertRaisesRegex(ValueError,'outside'):asset.resolve_source(card,row,{'source':'../secret.png'})
