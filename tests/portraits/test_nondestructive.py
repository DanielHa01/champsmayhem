"""Synthetic regression fixtures; real-photo checks are staged separately."""
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image, ImageDraw
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts/portraits'))
import test_pipeline
from core import digest, load_image

class NonDestructiveTests(unittest.TestCase):
    def setUp(self):
        self.fixture=test_pipeline.ProcessingIntegrationTests();self.fixture.setUp()
    def tearDown(self):self.fixture.tearDown()
    def test_full_body_and_faint_fingers_are_not_cropped_or_rescaled(self):
        f=self.fixture
        im=Image.new('RGBA',(300,1000));ImageDraw.Draw(im).rectangle((30,10,270,999),fill='red');im.putpixel((29,800),(255,0,0,1));im.save(f.path)
        row=f.process();out=load_image(row['output_file'])[0]
        self.assertEqual(out.size,(242,990));self.assertEqual(out.getpixel((0,790))[3],1)
        self.assertIn('reference_frame',row['diagnostics'])
    def test_source_crop_never_destroys_visible_foreground(self):
        f=self.fixture;row=f.process({'crop':[.2,0,.8,.7]});out=load_image(row['output_file'])[0]
        self.assertEqual(out.height,490)
    def test_large_restored_object_does_not_change_face_camera(self):
        f=self.fixture;a=f.process();p=f.root/'corrections.json'
        p.write_text(json.dumps(dict(version=1,card_id=f.card['id'],source_sha256=digest(f.path),size=[300,500],operations=[dict(tool='polygon',action='restore',points=[[0,.4],[1,.4],[1,1],[0,1]],opacity=1)])))
        b=f.process({'mode':'include-objects','mask_corrections':str(p)})
        self.assertEqual(a['diagnostics']['reference_frame'],b['diagnostics']['reference_frame'])
        out=load_image(b['output_file'])[0];self.assertEqual(out.width,300)
        self.assertEqual(out.getpixel((0,out.height-1))[3],255)
    def test_crop_reference_keeps_the_previous_segmentation_input_and_camera(self):
        f=self.fixture
        from core import normalize,clean_mask
        from process import manual_face
        crop=(60,0,240,350);photo=load_image(f.path)[0].crop(crop)
        face=manual_face([.35,.08,.65,.32],photo.size)
        automatic=f.models.segment(photo,'birefnet-portrait')
        photo.putalpha(clean_mask(automatic,face))
        canvas,diag,_=normalize(photo,face,{})
        bounds=canvas.getchannel('A').point(lambda v:255 if v>24 else 0).getbbox()
        result=f.process({'crop':[.2,0,.8,.7]})['diagnostics']['reference_frame']
        self.assertEqual(result['subjectBounds'],dict(x=bounds[0]/512,y=bounds[1]/640,width=(bounds[2]-bounds[0])/512,height=(bounds[3]-bounds[1])/640))

    def test_changed_source_blocks_corrections_even_when_forced(self):
        f=self.fixture;p=f.root/'corrections.json';p.write_text(json.dumps(dict(version=1,card_id=f.card['id'],source_sha256='0'*64,size=[300,500],operations=[])))
        f.args.force=True
        with self.assertRaisesRegex(ValueError,'source.*review'):f.process({'mask_corrections':str(p)})
    def test_manual_erase_survives_force_and_can_restore_raw_pixels(self):
        f=self.fixture;p=f.root/'corrections.json';p.write_text(json.dumps(dict(version=1,card_id=f.card['id'],source_sha256=digest(f.path),size=[300,500],operations=[dict(tool='brush',action='erase',points=[[.5,.5]],radius=.1,hardness=1,opacity=1),dict(tool='brush',action='restore',points=[[.5,.5]],radius=.03,hardness=1,opacity=1)])))
        a=f.process({'mode':'manual-mask','mask_corrections':str(p)});f.args.force=True;b=f.process({'mode':'manual-mask','mask_corrections':str(p)})
        self.assertEqual(a['output_sha256'],b['output_sha256'])
        out=load_image(b['output_file'])[0];self.assertGreater(out.getpixel((120,240))[0],240);self.assertEqual(out.getpixel((140,240))[3],0)
    def test_legacy_mask_source_binding_blocks_replaced_photos(self):
        f=self.fixture;mask=f.root/'legacy.png';Image.new('L',(300,500),255).save(mask)
        f.args.force=True
        with self.assertRaisesRegex(ValueError,'source.*review'):f.process({'mask':str(mask),'mask_source_sha256':'0'*64})

    def test_mask_document_rejects_invalid_identity_and_nonfinite_controls(self):
        from masking import validate_document
        doc=dict(version=1,card_id='card',source_sha256='sha',size=[100,100],operations=[])
        with self.assertRaises(ValueError):validate_document(doc,'another-card','sha',(100,100))
        for change in [dict(opacity=float('nan')),dict(points=[[2,.5]]),dict(hardness=-1),dict(tool='synthesize')]:
            op=dict(tool='brush',action='restore',points=[[.5,.5]],opacity=1)
            with self.assertRaises(ValueError):validate_document({**doc,'operations':[{**op,**change}]},'card','sha',(100,100))

    def test_saved_corrections_match_the_manual_batch_command(self):
        import contextlib,io
        from process import main
        from unittest.mock import patch
        f=self.fixture;p=f.root/'corrections.json'
        doc=dict(version=1,card_id=f.card['id'],source_sha256=digest(f.path),size=[300,500],operations=[dict(tool='brush',action='restore',points=[[.04,.6]],radius=.03,hardness=.7,opacity=.8)])
        p.write_text(json.dumps(doc));settings=dict(mode='manual-mask',mask_corrections=str(p))
        direct=f.process(settings)
        data=f.root/'data.json';data.write_text(json.dumps(dict(schema_version=1,cards=[f.card],team_versions=[dict(id='champions-2021:10',team_id='10',year=2021,player_card_ids=[f.card['id']])])))
        overrides=f.root/'overrides.json';overrides.write_text(json.dumps({f.card['id']:settings}));before=overrides.read_bytes()
        argv=['process.py','--card',f.card['id'],'--force','--data',str(data),'--originals',str(f.root/'raw'),'--output',str(f.root/'batch-output'),'--reports',str(f.root/'batch-reports'),'--models',str(f.args.models),'--overrides',str(overrides),'--observations',str(f.root/'none.json'),'--framing',str(f.root/'batch-framing.json')]
        with patch('process.Models',return_value=f.models),patch.object(sys,'argv',argv),contextlib.redirect_stdout(io.StringIO()):self.assertEqual(main(),0)
        row=json.loads((f.root/'batch-reports/portraits.json').read_text())[0]
        self.assertEqual(row['output_sha256'],direct['output_sha256']);self.assertEqual(overrides.read_bytes(),before);self.assertEqual(json.loads(p.read_text()),doc)

    def test_box_segmentation_preserves_original_scene_coordinates(self):
        from masking import apply_corrections
        im=Image.new('RGBA',(100,100),'white');ImageDraw.Draw(im).rectangle((30,40,70,80),fill='blue')
        mask=Image.new('L',im.size)
        def grab(rgb,labels,rect,bg,fg,iterations,mode):
            labels[:]=0;labels[40:81,30:71]=1
        doc=dict(version=1,card_id='test',source_sha256='x',size=[100,100],operations=[dict(tool='object-box',points=[[.2,.3],[.8,.9]],action='restore',opacity=1)])
        with patch('cv2.grabCut',side_effect=grab):result=apply_corrections(im,mask,doc)
        self.assertEqual(result.getpixel((50,60)),255);self.assertEqual(result.getpixel((10,10)),0)
