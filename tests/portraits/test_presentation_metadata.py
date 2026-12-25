"""Presentation measurements use existing cutouts; fixtures are synthetic."""
import hashlib
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'scripts/portraits'))
from presentation_metadata import measure


class PresentationMetadataTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.path = Path(self.temporary.name)/'synthetic.png'
        image = Image.new('RGBA', (100, 200))
        ImageDraw.Draw(image).rectangle((20, 30, 79, 179), fill=(80, 120, 100, 255))
        image.save(self.path)
        self.original = self.path.read_bytes()

    def test_actual_alpha_bounds_and_fallback_are_recorded_without_changing_image(self):
        result = measure(self.path)
        self.assertEqual(result['subjectBounds'], dict(x=.2, y=.15, width=.6, height=.75))
        self.assertEqual(result['method'], 'alpha-fallback')
        self.assertIn('warning', result)
        self.assertEqual(self.path.read_bytes(), self.original)

    def test_only_hash_verified_pipeline_measurements_are_reused(self):
        report = dict(output_sha256=hashlib.sha256(self.original).hexdigest(), quality_warnings=[],
                      diagnostics=dict(eyes_output=[50, 60], face_size=[30, 50], head_top_output=30))
        result = measure(self.path, report)
        self.assertEqual(result['method'], 'pipeline')
        self.assertEqual(result['eyeCenter'], dict(x=.5, y=.3))
        self.assertEqual(result['faceSize'], dict(width=.3, height=.25))
        report['output_sha256'] = 'stale'
        self.assertEqual(measure(self.path, report)['method'], 'alpha-fallback')
        self.assertEqual(self.path.read_bytes(), self.original)

    def test_empty_cutout_is_reported(self):
        Image.new('RGBA', (100, 200)).save(self.path)
        with self.assertRaisesRegex(ValueError, 'Empty portrait'):
            measure(self.path)
