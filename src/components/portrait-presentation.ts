import measurements from './portrait-framing.json' with { type: 'json' };
import overrides from './portrait-presentation.json' with { type: 'json' };

type Point = { x: number; y: number };
type Bounds = Point & { width: number; height: number };
export interface PortraitFraming {
  cameraVersion?: 2;
  referenceFrame?: PortraitFraming;
  referenceTransform?: { scale:number; x:number; y:number };
  width: number;
  height: number;
  subjectBounds: Bounds;
  faceSize?: { width: number; height: number };
  faceBounds?: Bounds;
  eyeCenter?: Point;
  headTop?: number;
  lowResolution?: boolean;
  method: 'pipeline' | 'yunet' | 'alpha-fallback';
  sha256?: string;
}

export interface PortraitPresentationOverride {
  scale?: number;
  /** Fractions of the stage, applied after automatic camera framing. */
  offsetX?: number;
  offsetY?: number;
  /** Optional corrected anchor in processed-image coordinates. */
  anchorSpace?: 'cutout';
  anchorX?: number;
  anchorY?: number;
  fade?: 'auto' | 'off' | 'on';
  fadeHeight?: number;
  fadeStrength?: number;
}

export const portraitFraming = measurements as Readonly<Record<string, PortraitFraming>>;

// Exceptional presentation changes only. Never change a historical card's data.
export const portraitPresentation = overrides as Readonly<Record<string, PortraitPresentationOverride>>;

const fallback: PortraitFraming = {
  width: 512, height: 640, subjectBounds: { x: .04, y: .04, width: .92, height: .96 },
  method: 'alpha-fallback',
};

/** Camera geometry in stage-height units. CSS container units keep it responsive
 * without observers, browser image processing, or score-update measurements. */
function frameReference(metadata: PortraitFraming = fallback, override: PortraitPresentationOverride = {}) {
  const subject = metadata.subjectBounds;
  const detectedEye = metadata.eyeCenter ?? { x: subject.x + subject.width / 2, y: subject.y + subject.height * .23 };
  const faceCenterX = metadata.cameraVersion === 2 && metadata.faceBounds ? metadata.faceBounds.x + metadata.faceBounds.width / 2 : detectedEye.x;
  const eye = { x: override.anchorX ?? faceCenterX, y: override.anchorY ?? detectedEye.y };
  const faceHeight = metadata.faceSize?.height ?? subject.height * .32;
  const headTop = metadata.headTop ?? subject.y;
  const bottom = subject.y + subject.height;
  // Consistent face size, with slightly gentler magnification for soft sources.
  let scale = (metadata.lowResolution ? .40 : .42) / faceHeight;
  // Head clearance takes priority over strict eye alignment for unusual poses.
  scale = Math.min(scale, (metadata.cameraVersion === 2 ? .46 : .33) / Math.max(.01, eye.y - headTop));
  let offsetY = Math.max(.36 - eye.y * scale, .055 - headTop * scale);
  // Short cutouts can reach the floor with modest enlargement. Larger gaps get
  // a bottom fade rather than sacrificing recognizable face/head framing.
  const needed = .64 / Math.max(.01, bottom - eye.y);
  if (needed > scale && needed <= scale * 1.08 && .36 - (eye.y - headTop) * needed >= .04) {
    scale = needed;
    offsetY = .36 - eye.y * scale;
  }
  // v2 preserves natural face size before trying to enforce an eye line.
  // Small remaining gaps can use existing torso without excessive enlargement.
  if (metadata.cameraVersion === 2) {
    const gap = 1 - (offsetY + bottom * scale);
    if (gap > 0 && gap <= .08 && offsetY + eye.y * scale + gap <= .48) offsetY += gap;
  }
  const automaticScale = scale;
  scale *= override.scale ?? 1;
  offsetY += eye.y * (automaticScale - scale) + (override.offsetY ?? 0);
  const aspect = metadata.width / metadata.height;
  return {
    width: scale * aspect,
    height: scale,
    eyeOffsetX: eye.x * scale * aspect,
    anchorX: eye.x,
    anchorY: eye.y,
    offsetX: override.offsetX ?? 0,
    offsetY,
    bottom: offsetY + bottom * scale,
    fade: override.fade === 'on' || (override.fade !== 'off' && offsetY + bottom * scale < (metadata.cameraVersion === 2 ? .999 : 1.015)),
    fadeHeight: override.fadeHeight ?? .06,
    fadeStrength: override.fadeStrength ?? 1,
    method: metadata.method,
  };
}

/** A full-source export uses the same face camera as its old virtual canvas.
 * Object/mask bounds never participate in the automatic scale calculation. */
export function framePortrait(metadata: PortraitFraming = fallback, override: PortraitPresentationOverride = {}) {
  const reference=metadata.referenceFrame, transform=metadata.referenceTransform;
  if(!reference||!transform)return frameReference(metadata,override);
  const adjusted={...override};
  if(override.anchorSpace==='cutout'&&override.anchorX!==undefined)adjusted.anchorX=(override.anchorX*metadata.width*transform.scale+transform.x)/reference.width;
  if(override.anchorSpace==='cutout'&&override.anchorY!==undefined)adjusted.anchorY=(override.anchorY*metadata.height*transform.scale+transform.y)/reference.height;
  const frame=frameReference(reference,adjusted);
  const unit=frame.height/reference.height;
  return {...frame,
    width:metadata.width*transform.scale*unit,
    height:metadata.height*transform.scale*unit,
    eyeOffsetX:frame.eyeOffsetX-transform.x*unit,
    offsetY:frame.offsetY+transform.y*unit,
    anchorX:(frame.anchorX*reference.width-transform.x)/(metadata.width*transform.scale),
    anchorY:(frame.anchorY*reference.height-transform.y)/(metadata.height*transform.scale),
  };
}

// Only visually checked dark assets receive a treatment. Colored marks retain
// their historical colors. No filter is applied to Cloud9, Gambit, Fnatic or LOUD.
export const watermarkTreatment: Readonly<Record<string, string>> = {
  'champions-2021:427': 'monochrome',
  'champions-2021:6199': 'monochrome',
  'champions-2021:420': 'monochrome',
  'champions-2022:5448': 'monochrome',
  'champions-2022:624': 'monochrome',
  'champions-2022:8127': 'dark-color',
  'champions-2024:11058': 'dark-color',
  'champions-2025:11058': 'dark-color',
  'champions-2026:11058': 'dark-color',
};
