import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { framePortrait, portraitFraming, type PortraitFraming } from '../src/components/portrait-presentation.ts';

const examples = ['champions-2021:188:7873', 'champions-2021:427:4', 'champions-2021:682:457'];
const reports2022 = JSON.parse(readFileSync(new URL('../portrait-reports/2022/portraits.json', import.meta.url), 'utf8')) as { card_id: string; quality_warnings: string[] }[];
const reports2023 = JSON.parse(readFileSync(new URL('../portrait-reports/2023/portraits.json', import.meta.url), 'utf8')) as { card_id: string; quality_warnings: string[] }[];

describe('subject-aware portrait camera', () => {
  it('binds all generated measurements to the exact unchanged historical WebP', () => {
    expect(Object.keys(portraitFraming).length).toBeGreaterThan(0);
    for (const [id, metadata] of Object.entries(portraitFraming)) {
      const [edition, team, player] = id.split(':');
      const bytes = readFileSync(new URL(`../public/portraits/${edition.slice(-4)}/${team}/${player}.webp`, import.meta.url));
      expect(createHash('sha256').update(bytes).digest('hex'), id).toBe(metadata.sha256);
      expect(metadata.method, id).toBe('pipeline');
    }
  });

  it('aligns leaf, crashies and nAts eyes and visible face sizes without per-card overrides', () => {
    for (const id of examples) {
      const metadata = portraitFraming[id];
      const frame = framePortrait(metadata);
      expect(metadata.eyeCenter!.y * frame.height + frame.offsetY, id).toBeCloseTo(.36, 2);
      expect(metadata.faceSize!.height * frame.height, id).toBeCloseTo(.42, 2);
      expect(metadata.headTop! * frame.height + frame.offsetY, id).toBeGreaterThanOrEqual(.04);
      expect(frame.bottom, id).toBeGreaterThanOrEqual(.99);
    }
  });

  it('automatically retains head clearance, useful face size and a near-floor torso across the available collection', () => {
    for (const [id, metadata] of Object.entries(portraitFraming)) {
      const frame = framePortrait(metadata);
      const faceHeight = metadata.faceSize!.height * frame.height;
      const eyes = metadata.eyeCenter!.y * frame.height + frame.offsetY;
      expect(faceHeight, id).toBeGreaterThanOrEqual(.31);
      expect(faceHeight, id).toBeLessThanOrEqual(.46);
      expect(eyes, id).toBeGreaterThanOrEqual(.35);
      // Latest priority: preserve head and natural face size before rigid eye alignment.
      expect(eyes, id).toBeLessThanOrEqual(metadata.cameraVersion === 2 ? .52 : .42);
      expect(metadata.headTop! * frame.height + frame.offsetY, id).toBeGreaterThanOrEqual(.039);
      if (frame.bottom <= .90) {
        // New event closeups can have no torso below a monitor. The existing
        // camera must fade the authentic source edge, never enlarge the face
        // beyond its normal range or invent body pixels to reach the floor.
        expect(metadata.cameraVersion, id).toBe(2);
        const reports = id.startsWith('champions-2023:') ? reports2023 : reports2022;
        expect(reports.find(row => row.card_id === id)?.quality_warnings, id).toContain('source_torso_ends_above_canvas_bottom');
        expect(frame.fade, id).toBe(true);
        expect(frame.bottom, id).toBeGreaterThan(.55);
      } else expect(frame.bottom, id).toBeGreaterThan(.90);
      // Uniform scaling of image width and height preserves facial proportions.
      expect(frame.width / frame.height, id).toBeCloseTo(metadata.width / metadata.height, 8);
    }
  });

  it('uses bounded fallback geometry for a subject with transparent padding and no detected face', () => {
    const metadata: PortraitFraming = { width: 300, height: 500,
      subjectBounds: { x: .2, y: .15, width: .6, height: .7 }, method: 'alpha-fallback' };
    const frame = framePortrait(metadata);
    expect(frame.method).toBe('alpha-fallback');
    expect(Object.values(frame).filter(value => typeof value === 'number').every(Number.isFinite)).toBe(true);
    expect(frame.height).toBeLessThan(2);
    expect(frame.offsetY + metadata.subjectBounds.y * frame.height).toBeGreaterThanOrEqual(.04);
  });

  it('fades insufficient source content instead of magnifying away a short torso', () => {
    const metadata: PortraitFraming = { width: 512, height: 640, method: 'pipeline',
      subjectBounds: { x: .1, y: .05, width: .8, height: .45 },
      faceSize: { width: .28, height: .32 }, eyeCenter: { x: .5, y: .26 }, headTop: .05 };
    const frame = framePortrait(metadata);
    expect(frame.fade).toBe(true);
    expect(frame.height).toBeLessThan(1.5);
    expect(frame.bottom).toBeLessThan(.8);
  });

  it('gives head clearance priority over strict face size for tall hair or headsets', () => {
    const base: PortraitFraming = { width: 512, height: 640, method: 'pipeline', subjectBounds: { x: .1, y: .1, width: .8, height: .9 }, faceSize: { width: .3, height: .3 }, eyeCenter: { x: .5, y: .3 }, headTop: .1 };
    const metadata = { ...base, headTop: 0, eyeCenter: { x: .5, y: .35 } };
    const frame = framePortrait(metadata);
    expect(frame.offsetY).toBeGreaterThanOrEqual(.04);
    expect(frame.height).toBeLessThan(framePortrait(base).height);
  });

  it('applies manual adjustments after framing and keeps scale anchored to the eyes', () => {
    const metadata = portraitFraming[examples[0]];
    const base = framePortrait(metadata);
    const adjusted = framePortrait(metadata, { scale: 1.05, offsetX: .02, offsetY: .01 });
    expect(adjusted.height).toBeCloseTo(base.height * 1.05);
    expect(adjusted.offsetX).toBe(.02);
    expect(adjusted.offsetY + metadata.eyeCenter!.y * adjusted.height).toBeCloseTo(.37);
  });
});

it('maps a complete cutout through the old camera without shrinking for large objects',()=>{
  const reference: PortraitFraming = { width: 512, height: 640, method: 'pipeline', subjectBounds: { x: .1, y: .1, width: .8, height: .9 }, faceSize: { width: .3, height: .3 }, eyeCenter: { x: .5, y: .3 }, headTop: .1 };
  const referenceTransform={scale: .5,x:-100,y:-40};
  const full:PortraitFraming={width:1600,height:2400,method:'pipeline',subjectBounds:{x:0,y:0,width:1,height:1},referenceFrame:reference,referenceTransform};
  const old=framePortrait(reference,{scale:1.1,offsetX:.02,offsetY:.03});
  const actual=framePortrait(full,{scale:1.1,offsetX:.02,offsetY:.03});
  expect(actual.height).toBeCloseTo(2400*.5/640*old.height);
  expect(actual.offsetY).toBeCloseTo(old.offsetY-40/640*old.height);
  expect(actual.eyeOffsetX).toBeCloseTo(old.eyeOffsetX+100/640*old.height);
  expect(actual.width/actual.height).toBeCloseTo(1600/2400);
  const larger=framePortrait({...full,width:3200,height:4800});
  expect(larger.height/4800).toBeCloseTo(actual.height/2400);
});
