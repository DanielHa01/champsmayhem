import type { PlayerCard } from '../engine/types.ts';
import type { PortraitFraming, PortraitPresentationOverride } from '../components/portrait-presentation.ts';
export const REVIEW_STATUSES = ['unreviewed', 'accepted', 'needs presentation correction', 'needs reprocessing', 'needs replacement source', 'fixed'] as const;
export type ReviewStatus = typeof REVIEW_STATUSES[number];
export const ISSUE_TYPES = ['Incorrect face alignment', 'Incorrect scale', 'Insufficient visible torso', 'Excessive transparent padding', 'Incorrect segmentation', 'Clipped head or face', 'Excessive fading', 'Unusable source photograph', 'Other visual issues'] as const;
export interface PortraitReview { status: ReviewStatus; issues: string[]; notes: string; reviewedAt?: string; assetSha256?: string }
export type ProcessingOverride = Record<string, unknown>;
export interface PortraitReport {
  card_id: string; original_file?: string; original_width?: number; original_height?: number;
  output_sha256?: string; quality_warnings?: string[]; model?: string;
  diagnostics?: { scale?: number; offset?: number[]; face_size?: number[]; eyes_output?: number[]; foreground?: number[]; head_top_output?: number; source_face_box?: number[]; source_eyes?: number[][] };
}
export interface PortraitCollection {
  revision: string; cards: PlayerCard[]; presentation: Record<string, PortraitPresentationOverride>;
  processing: Record<string, ProcessingOverride>; reviews: Record<string, PortraitReview>;
  framing: Record<string, PortraitFraming>; reports: Record<string, PortraitReport>;
}
