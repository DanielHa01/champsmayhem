import { describe, expect, it } from 'vitest';
import { framePortrait, portraitFraming } from '../src/components/portrait-presentation.ts';

describe('portrait correction camera', () => {
  it('preserves TENNN face size and head while using available chest at the footer', () => {
    const metadata = { ...portraitFraming['champions-2022:5448:1395'], cameraVersion: 2 as const };
    const frame = framePortrait(metadata);
    expect(metadata.faceSize!.height * frame.height).toBeCloseTo(.42, 2);
    expect(metadata.headTop! * frame.height + frame.offsetY).toBeGreaterThanOrEqual(.039);
    expect(frame.bottom).toBeGreaterThanOrEqual(1);
    expect(frame.fade).toBe(false);
  });
});
