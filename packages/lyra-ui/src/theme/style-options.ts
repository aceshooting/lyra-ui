import type { LyraChartPaletteName } from '../internal/theme-token-types.js';
import type { LyraShapePresetName } from './options/shape.js';
import type { LyraElevationPresetName } from './options/elevation.js';
import type { LyraTypographyPresetName } from './options/typography.js';
import type { LyraContrastPreference, LyraMotionPreference } from './preferences.js';

// The style axes and the values each option accepts.

/** Optional settings remain absent from records written before they were selected. */
export interface LyraStyleOptions {
  contrast?: LyraContrastPreference | undefined;
  motion?: LyraMotionPreference | undefined;
  shape?: LyraShapePresetName | null | undefined;
  elevation?: LyraElevationPresetName | null | undefined;
  typography?: LyraTypographyPresetName | 'automatic' | undefined;
  chartPalette?: LyraChartPaletteName | 'automatic' | undefined;
}

export const OPTION_VALUES = {
  contrast: ['system', 'more'], motion: ['system', 'reduce'], shape: ['rounded', 'square', null],
  elevation: ['flat', 'raised', 'tonal', null],
  typography: ['automatic', 'system', 'arabic', 'urdu', 'devanagari', 'hebrew', 'thai', 'japanese', 'korean', 'simplified-chinese', 'traditional-chinese'],
  chartPalette: ['automatic', 'lyra', 'shadcn', 'material'],
} as const satisfies { [K in keyof Required<LyraStyleOptions>]: readonly Exclude<LyraStyleOptions[K], undefined>[] };

export type LyraSurface = 'solid' | 'glass';

export type LyraDensity = 'compact' | 'comfortable' | 'touch';

export type LyraMode = 'light' | 'dark' | 'system' | 'unset';
