import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import { finiteInteger, finiteRange } from '../../../internal/numbers.js';
import { defaultEditorSettings } from './image-editor-pixels.js';

/** Color adjustments from -100 to 100, with vignette from 0 to 100. Neutral is zero. */
export interface LyraImageEditorAdjustments {
  readonly exposure: number;
  readonly contrast: number;
  readonly highlights: number;
  readonly shadows: number;
  readonly saturation: number;
  readonly vibrance: number;
  readonly warmth: number;
  readonly tint: number;
  readonly vignette: number;
}

/** The complete, immutable edit applied to an image. Coordinates describe the oriented image. */
export interface LyraImageEditorEditState {
  readonly adjustments: LyraImageEditorAdjustments;
  /** Crop width divided by height. Zero uses the oriented image aspect ratio. */
  readonly aspect: number;
  /** Allow the crop handles to change the aspect ratio. */
  readonly freeCrop: boolean;
  /** Size as a percentage of the largest crop of this aspect that fits the oriented image. */
  readonly cropScale: number;
  /** Horizontal position from 0 (left) to 100 (right) within the available travel. */
  readonly cropX: number;
  /** Vertical position from 0 (top) to 100 (bottom) within the available travel. */
  readonly cropY: number;
  /** Fine clockwise rotation in degrees, from -10 to 10. */
  readonly straighten: number;
  /** Clockwise quarter turns, normalized to 0–3. */
  readonly turns: number;
  /** Reflect the oriented image horizontally. */
  readonly flipX: boolean;
  /** Reflect the oriented image vertically. */
  readonly flipY: boolean;
}

function ownValue(input: unknown, key: string): unknown {
  return input !== null && typeof input === 'object' ? readOwnDataValue(input, key) : undefined;
}

function ownNumber(input: unknown, key: string, fallback: number): number {
  const value = ownValue(input, key);
  return typeof value === 'number' ? value : fallback;
}

/** Copies a complete edit, filling missing or invalid fields with neutral defaults. */
export function snapshotEditorState(input: unknown): LyraImageEditorEditState {
  const defaults = defaultEditorSettings();
  const adjustments = defaults.adjustments;
  const suppliedAdjustments = ownValue(input, 'adjustments');
  for (const key of Object.keys(adjustments) as (keyof typeof adjustments)[]) {
    adjustments[key] = finiteRange(ownNumber(suppliedAdjustments, key, 0), 0, key === 'vignette' ? 0 : -100, 100);
  }
  const turns = finiteInteger(ownNumber(input, 'turns', defaults.turns), defaults.turns) % 4;
  return Object.freeze({
    adjustments: Object.freeze(adjustments),
    aspect: finiteRange(ownNumber(input, 'aspect', defaults.aspect), defaults.aspect, 0),
    freeCrop: ownValue(input, 'freeCrop') === true,
    cropScale: finiteRange(ownNumber(input, 'cropScale', defaults.cropScale), defaults.cropScale, 1, 100),
    cropX: finiteRange(ownNumber(input, 'cropX', defaults.cropX), defaults.cropX, 0, 100),
    cropY: finiteRange(ownNumber(input, 'cropY', defaults.cropY), defaults.cropY, 0, 100),
    straighten: finiteRange(ownNumber(input, 'straighten', defaults.straighten), defaults.straighten, -10, 10),
    turns: (turns + 4) % 4,
    flipX: ownValue(input, 'flipX') === true,
    flipY: ownValue(input, 'flipY') === true,
  });
}

/** Compares normalized snapshots by edit value. */
export function sameEditorState(a: LyraImageEditorEditState, b: LyraImageEditorEditState): boolean {
  return a === b || (a.aspect === b.aspect && a.freeCrop === b.freeCrop && a.cropScale === b.cropScale &&
    a.cropX === b.cropX && a.cropY === b.cropY && a.straighten === b.straighten && a.turns === b.turns &&
    a.flipX === b.flipX && a.flipY === b.flipY &&
    (Object.keys(a.adjustments) as (keyof LyraImageEditorAdjustments)[]).every(key => a.adjustments[key] === b.adjustments[key]));
}
