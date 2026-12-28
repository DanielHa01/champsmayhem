"""Synthetic fixtures only. Real-photo export checks are validate_outputs.py."""
import argparse
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts/portraits'));sys.path.insert(0,str(ROOT))
from core import clean_mask,clear_background,digest,load_image,meaningful_alpha,normalize,normalized_box,remove_alpha_floor
from inventory import cards_from,expected_row,inspect_sources
from process import choose_face,manual_face,output_path,valid_export

class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
    def tearDown(self):self.temp.cleanup()
    def card(self,year=2021,team='Team',handle='Player',ident='1'):
        return dict(id=f'champions-{year}:10:{ident}',player_id=ident,team_id='10',team_version_id=f'champions-{year}:10',team_name=team,year=year,handle=handle,draft_eligible=True)
    def source(self,path,color='red'):
        p=self.root/path;p.parent.mkdir(parents=True,exist_ok=True);Image.new('RGB',(120,180),color).save(p);return p
    def test_alpha_requires_subject_and_background(self):
        self.assertFalse(meaningful_alpha(Image.new('RGBA',(100,100),'red')))
        self.assertFalse(meaningful_alpha(Image.new('RGBA',(100,100),(0,0,0,0))))
        im=Image.new('RGBA',(100,100));ImageDraw.Draw(im).rectangle((20,10,80,99),fill='red');self.assertTrue(meaningful_alpha(im))
    def test_uniform_alpha_floor_is_not_a_clear_background(self):
        im=Image.new('RGBA',(100,100),(0,0,0,77));ImageDraw.Draw(im).rectangle((20,10,80,99),fill=(200,20,40,255))
        self.assertTrue(meaningful_alpha(im));self.assertFalse(clear_background(im))
        repaired=remove_alpha_floor(im.getchannel('A'),77/255)
        self.assertEqual(repaired.getpixel((0,0)),0);self.assertEqual(repaired.getpixel((50,50)),255)
        for value in [-.1,1,float('nan')]:
            with self.assertRaises(ValueError):remove_alpha_floor(im.getchannel('A'),value)
    def test_exif_orientation(self):
        p=self.root/'exif.jpg';im=Image.new('RGB',(80,120),'red');exif=Image.Exif();exif[274]=6;im.save(p,exif=exif)
        oriented,fmt,original=load_image(p);self.assertEqual(oriented.size,(120,80));self.assertEqual(original,(80,120));self.assertEqual(fmt,'JPEG')
    def test_unicode_case_matching(self):
        self.source('2021/KRÜ Esports/PLAYER.png');c=self.card(team='KRÜ Esports',handle='Player');a,s=inspect_sources(self.root,[c],{});self.assertEqual(s[0]['status'],'matched');self.assertEqual(len(a[c['id']]),1)
    def test_years_do_not_merge(self):
        self.source('2021/Team/Player.jpg');self.source('2022/Team/Player.jpg','blue');cards=[self.card(),self.card(2022)];a,s=inspect_sources(self.root,cards,{});self.assertEqual(len(a),2);self.assertNotEqual(a[cards[0]['id']][0]['sha256'],a[cards[1]['id']][0]['sha256'])
    def test_no_fuzzy_handle_guess(self):
        self.source('2021/Team/Plaer.jpg');c=self.card();a,s=inspect_sources(self.root,[c],{});self.assertEqual(s[0]['status'],'unrecognized_filename');self.assertFalse(a)
    def test_explicit_filename_alias(self):
        self.source('2021/Team/Alias.jpg');c=self.card();a,s=inspect_sources(self.root,[c],{c['id']:{'source':'2021/Team/Alias.jpg'}});self.assertEqual(s[0]['card_ids'],[c['id']])
    def test_multiple_photos_block_export(self):
        self.source('2021/Team/Player.jpg');self.source('2021/Team/Player.png');c=self.card();a,s=inspect_sources(self.root,[c],{});self.assertEqual(expected_row(c,a[c['id']],{}, {})['status'],'ambiguous_match')
    def test_explicit_source_resolves_duplicates(self):
        self.source('2021/Team/Player.jpg');self.source('2021/Team/Player.png');c=self.card();a,s=inspect_sources(self.root,[c],{c['id']:{'source':'2021/Team/Player.png'}});self.assertEqual(len(a[c['id']]),1);self.assertTrue(a[c['id']][0]['path'].endswith('.png'))
    def test_missing_explicit_source_never_falls_back_silently(self):
        self.source('2021/Team/Player.jpg');c=self.card();a,s=inspect_sources(self.root,[c],{c['id']:{'source':'2021/Team/Chosen.png'}});self.assertEqual(a[c['id']],[]);self.assertIn('selection_note',s[0])
    def test_corrupt_source_reported(self):
        p=self.root/'2021/Team/Player.jpg';p.parent.mkdir(parents=True);p.write_bytes(b'not-an-image');a,s=inspect_sources(self.root,[self.card()],{});self.assertEqual(s[0]['status'],'invalid_source')
    def test_unsupported_file_reported(self):
        p=self.root/'2021/Team/Player.xyz';p.parent.mkdir(parents=True);p.write_bytes(b'hello');a,s=inspect_sources(self.root,[self.card()],{});self.assertEqual(s[0]['status'],'unsupported_format')
    def test_identical_sources_cross_card_reported(self):
        self.source('2021/Team/Player.png');self.source('2022/Team/Player.png');a,s=inspect_sources(self.root,[self.card(),self.card(2022)],{});self.assertTrue(all(len(x['duplicate_source_cards'])==2 for x in s))
    def test_missing_card_not_excluded_by_eligibility(self):
        c=self.card();c['draft_eligible']=False;self.assertEqual(expected_row(c,[],{}, {})['status'],'missing_source')
    def test_multiple_faces_require_selection(self):
        faces=[manual_face([.1,.1,.3,.3],(100,100)),manual_face([.5,.1,.7,.3],(100,100))]
        with self.assertRaises(ValueError):choose_face(faces,{},(100,100))
        face,result=choose_face(faces,{'subject_point':[.6,.2]},(100,100));self.assertEqual(face,faces[1]);self.assertEqual(result,'explicit_subject')
    def test_no_faces_uses_recorded_fallback(self):
        face,result=choose_face([],{},(100,100));self.assertIsNone(face);self.assertEqual(result,'failed')
    def test_manual_face_takes_precedence(self):
        face,result=choose_face([],{'face_box':[.1,.1,.3,.4]},(100,100));self.assertEqual(result,'manual');self.assertEqual(face['box'],[10,10,30,40])
    def test_normalized_boxes_validate(self):
        self.assertEqual(normalized_box([.1,.2,.9,.8],(100,200)),(10,40,90,160))
        for box in [[0,0,2,1],[.5,0,.2,1],[0,0,float('nan'),1]]:
            with self.assertRaises(ValueError):normalized_box(box,(100,100))
    def test_isotropic_face_normalization(self):
        im=Image.new('RGBA',(500,900));ImageDraw.Draw(im).rectangle((60,50,440,899),fill='red');face=manual_face([.35,.08,.65,.30],im.size)
        out,diag,warn=normalize(im,face,{})
        self.assertEqual(out.size,(512,640));self.assertAlmostEqual(diag['face_size'][0]/diag['face_size'][1],150/198,places=3);self.assertGreaterEqual(diag['head_top_output'],27);self.assertTrue(meaningful_alpha(out))
    def test_empty_mask_rejected(self):
        with self.assertRaises(ValueError):normalize(Image.new('RGBA',(100,100)),None,{})
    def test_fallback_visible_no_invention(self):
        im=Image.new('RGBA',(100,100));ImageDraw.Draw(im).rectangle((20,20,80,90),fill='red');out,d,w=normalize(im,None,{});self.assertIn('face_detection_failed_foreground_fit_fallback',w);self.assertEqual(out.size,(512,640))
    def test_mask_exclusion_polygon(self):
        mask=Image.new('L',(100,100),255);cleaned=clean_mask(mask,None,[[[0,0],[.4,0],[.4,1],[0,1]]]);self.assertEqual(cleaned.getpixel((20,20)),0);self.assertEqual(cleaned.getpixel((80,80)),255)
    def test_paths_use_historical_ids(self):
        self.assertEqual(output_path(self.card(),Path('public/portraits')).as_posix(),'public/portraits/2021/10/1.webp')
    def test_webp_requires_decodable_nonempty_pixels_and_valid_hash(self):
        p=self.root/'p.webp';Image.new('RGB',(512,640),'red').save(p);self.assertTrue(valid_export(p));im=Image.new('RGBA',(512,640));ImageDraw.Draw(im).rectangle((100,10,400,639),fill='red');im.save(p);self.assertTrue(valid_export(p));self.assertFalse(valid_export(p,'bad-hash'))
    def test_real_dataset_membership_contract(self):
        cards=cards_from(ROOT/'data/champions.json');self.assertEqual(len([c for c in cards if c['year']==2021]),82)

class ProcessingIntegrationTests(unittest.TestCase):
    """Synthetic extraction to test real cache, export and batch state behavior."""
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
        self.card=dict(id='champions-2021:10:1',player_id='1',team_id='10',team_version_id='champions-2021:10',team_name='Team',year=2021,handle='Player',draft_eligible=True)
        self.path=self.root/'raw/2021/Team/Player.png';self.path.parent.mkdir(parents=True);Image.new('RGB',(300,500),'red').save(self.path)
        self.args=argparse.Namespace(model='birefnet-portrait',quality=90,provider='cpu',output=self.root/'out',reports=self.root/'reports',models=self.root/'models',force=False,refresh_masks=False)
        class FakeModels:
            backends={}
            def __init__(self):self.calls=0
            def model_hash(self,name):return 'synthetic-test-weight-'+name
            def faces(self,im):return [manual_face([.35,.08,.65,.32],im.size)]
            def segment(self,im,name):
                self.calls+=1;mask=Image.new('L',im.size);ImageDraw.Draw(mask).rectangle((30,10,270,499),fill=255);return mask
        self.models=FakeModels()
    def tearDown(self):self.temp.cleanup()
    def row(self):
        return expected_row(self.card,[dict(status='matched',path=str(self.path),format='PNG',width=300,height=500,sha256=digest(self.path))],{}, {})
    def process(self,override=None):
        from process import process_one
        return process_one(self.card,self.row(),override or {},self.models,self.args)
    def test_resume_verifies_output_hash_and_does_not_reinfer(self):
        a=self.process();b=self.process();self.assertTrue(a['exported']);self.assertTrue(b['reused']);self.assertEqual(self.models.calls,1);self.assertEqual(a['output_sha256'],b['output_sha256'])
    def test_config_change_reframes_using_cached_mask(self):
        a=self.process();b=self.process({'offset_x':.04});self.assertNotEqual(a['fingerprint'],b['fingerprint']);self.assertEqual(self.models.calls,1);self.assertFalse(b['reused'])
    def test_damaged_export_is_rebuilt(self):
        a=self.process();Path(a['output_file']).write_bytes(b'corrupt');b=self.process();self.assertTrue(valid_export(Path(b['output_file'])));self.assertFalse(b['reused']);self.assertEqual(self.models.calls,1)
    def test_source_change_invalidates_mask(self):
        a=self.process();Image.new('RGB',(300,500),'blue').save(self.path);b=self.process();self.assertNotEqual(a['fingerprint'],b['fingerprint']);self.assertEqual(self.models.calls,2)
    def test_refresh_masks_explicitly_reinfers(self):
        self.process();self.args.force=True;self.args.refresh_masks=True;self.process();self.assertEqual(self.models.calls,2)
    def test_review_only_asset_not_claimed_success(self):
        a=self.process({'needs_attention':True});self.assertEqual(a['status'],'needs_attention');self.assertTrue(a['exported'])
    def test_alpha_floor_repair_preserves_mask_without_model_inference(self):
        im=Image.new('RGBA',(300,500),(0,0,0,77));ImageDraw.Draw(im).rectangle((30,10,270,499),fill=(200,20,40,255));im.save(self.path)
        a=self.process({'alpha_floor':77/255});self.assertTrue(a['exported']);self.assertEqual(self.models.calls,0);self.assertIn('repair_alpha_floor',a['strategy'])
    def test_supplied_full_source_mask_preserves_full_foreground_and_bypasses_inference(self):
        mask=Image.new('L',(300,500));ImageDraw.Draw(mask).rectangle((30,10,270,499),fill=255)
        path=self.root/'manual-mask.png';mask.save(path)
        a=self.process({'mask':str(path),'crop':[.1,0,.9,1]})
        self.assertTrue(a['exported']);self.assertEqual(a['model'],'manual-mask');self.assertEqual(self.models.calls,0);self.assertTrue(valid_export(Path(a['output_file'])));self.assertEqual(load_image(a['output_file'])[0].size,(241,490))
    def test_segmentation_failure_is_typed(self):
        with patch.object(self.models,'segment',side_effect=RuntimeError('synthetic failure')):a=self.process()
        self.assertEqual(a['status'],'segmentation_failed');self.assertFalse(a['exported'])
    def test_failed_face_detection_exports_labeled_fallback(self):
        with patch.object(self.models,'faces',return_value=[]):a=self.process()
        self.assertTrue(a['exported']);self.assertEqual(a['face_detection'],'failed');self.assertIn('face_detection_failed_foreground_fit_fallback',a['quality_warnings'])
    def test_ambiguous_person_exports_nothing(self):
        f=manual_face([.1,.1,.3,.3],(300,500))
        with patch.object(self.models,'faces',return_value=[f,f]):a=self.process()
        self.assertEqual(a['status'],'needs_attention');self.assertFalse(a['exported']);self.assertEqual(self.models.calls,0)

    def test_restored_default_model_and_existing_transparency(self):
        from process import parser
        self.assertEqual(parser().parse_args([]).model,'birefnet-portrait')
        im=Image.new('RGBA',(300,500));ImageDraw.Draw(im).rectangle((30,10,270,499),fill='red');im.save(self.path)
        a=self.process();self.assertEqual(a['model'],'existing-alpha');self.assertEqual(self.models.calls,0)
    def test_processing_offsets_change_metadata_without_changing_cutout_or_raw_photo(self):
        before=self.path.read_bytes();a=self.process();old=Path(a['output_file']).read_bytes()
        b=self.process({'offset_x':.04});self.assertEqual(Path(b['output_file']).read_bytes(),old);self.assertNotEqual(a['diagnostics']['reference_transform'],b['diagnostics']['reference_transform'])
        self.assertEqual(self.path.read_bytes(),before);self.assertEqual(b['output_width'],241)
    def test_accepts_variable_size_exports(self):
        path=self.root/'variable.webp';im=Image.new('RGBA',(300,500));ImageDraw.Draw(im).rectangle((30,10,270,499),fill='red');im.save(path)
        self.assertTrue(valid_export(path))

    def test_manual_batch_all_missing_only_force_and_manifest_dimensions(self):
        from process import main
        import contextlib,io
        dataset=self.root/'data.json'
        dataset.write_text(json.dumps(dict(schema_version=1,cards=[self.card],team_versions=[dict(id='champions-2021:10',team_id='10',year=2021,player_card_ids=[self.card['id']])])) )
        edits={'crop':[.05,0,.95,1],'scale':.98,'offset_x':.01}
        override=self.root/'overrides.json';override.write_text(json.dumps({self.card['id']:edits}));original=override.read_bytes()
        argv=['process.py','--all','--data',str(dataset),'--originals',str(self.root/'raw'),'--output',str(self.args.output),'--reports',str(self.args.reports),'--models',str(self.args.models),'--overrides',str(override),'--observations',str(self.root/'none.json'),'--framing',str(self.root/'framing.json')]
        def run(extra=[]):
            with patch('process.Models',return_value=self.models),patch.object(sys,'argv',argv+extra),contextlib.redirect_stdout(io.StringIO()):self.assertEqual(main(),0)
            return json.loads((self.args.reports/'portraits.json').read_text())[0]
        a=run();b=run();self.assertTrue(b['reused']);self.assertEqual(self.models.calls,2)
        c=run(['--force']);self.assertFalse(c['reused']);self.assertEqual(c['output_sha256'],a['output_sha256'])
        self.assertEqual(override.read_bytes(),original)
        Image.new('RGB',(300,500),'blue').save(self.path)
        d=run(['--missing-only']);self.assertTrue(d['reused']);self.assertEqual(d['output_sha256'],a['output_sha256'])
        manifest=json.loads((self.args.reports/'portrait-manifest.json').read_text())['portraits'][self.card['id']]
        self.assertEqual((manifest['width'],manifest['height']),(240,490))
        framing=json.loads((self.root/'framing.json').read_text())[self.card['id']]
        self.assertEqual((framing['width'],framing['height']),(240,490))

    def test_audit_after_processing_preserves_export_and_record(self):
        from process import main
        import contextlib,io
        a=self.process()
        (self.args.reports/'portraits.json').write_text(json.dumps([a]))
        dataset=self.root/'data.json'
        dataset.write_text(json.dumps(dict(schema_version=1,cards=[self.card],team_versions=[dict(id='champions-2021:10',team_id='10',year=2021,player_card_ids=[self.card['id']])])) )
        argv=['process.py','--audit-only','--data',str(dataset),'--originals',str(self.root/'raw'),'--output',str(self.args.output),'--reports',str(self.args.reports),'--models',str(self.args.models),'--overrides',str(self.root/'none.json'),'--observations',str(self.root/'none.json')]
        stamp=Path(a['output_file']).stat().st_mtime_ns
        with patch('process.Models',return_value=self.models),patch.object(sys,'argv',argv),contextlib.redirect_stdout(io.StringIO()):status=main()
        record=json.loads((self.args.reports/'portraits.json').read_text())[0]
        self.assertEqual(status,0);self.assertTrue(record['exported']);self.assertEqual(record['card_id'],self.card['id']);self.assertEqual(Path(a['output_file']).stat().st_mtime_ns,stamp)

    def test_batch_continues_after_one_source_fails(self):
        from process import main
        import contextlib,io
        other=dict(self.card,id='champions-2021:10:2',player_id='2',handle='Second')
        second=self.path.parent/'Second.png';Image.new('RGB',(300,500),'blue').save(second)
        dataset=self.root/'data.json'
        dataset.write_text(json.dumps(dict(schema_version=1,cards=[self.card,other],team_versions=[dict(id='champions-2021:10',team_id='10',year=2021,player_card_ids=[self.card['id'],other['id']])])) )
        argv=['process.py','--data',str(dataset),'--originals',str(self.root/'raw'),'--output',str(self.args.output),'--reports',str(self.args.reports),'--models',str(self.args.models),'--overrides',str(self.root/'none.json'),'--observations',str(self.root/'none.json'),'--provider','cpu','--framing',str(self.root/'framing.json')]
        face=manual_face([.35,.08,.65,.32],(300,500))
        with patch('process.Models',return_value=self.models),patch.object(self.models,'faces',side_effect=[RuntimeError('synthetic face failure'),[face]]),patch.object(sys,'argv',argv),contextlib.redirect_stdout(io.StringIO()):
            status=main()
        rows=json.loads((self.args.reports/'portraits.json').read_text())
        self.assertEqual(status,2);self.assertEqual(rows[0]['status'],'processing_failed');self.assertTrue(rows[1]['exported'])

if __name__=='__main__':unittest.main()
