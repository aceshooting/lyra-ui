// The style axes and the values each option accepts.

export const OPTION_VALUES = {
  contrast: ['system', 'more'], motion: ['system', 'reduce'], shape: ['rounded', 'square', null],
  elevation: ['flat', 'raised', 'tonal', null],
  typography: ['automatic', 'system', 'arabic', 'urdu', 'devanagari', 'hebrew', 'thai', 'japanese', 'korean', 'simplified-chinese', 'traditional-chinese'],
  chartPalette: ['automatic', 'lyra', 'shadcn', 'material'],
} as const;

export type LyraSurface = 'solid' | 'glass';

export type LyraDensity = 'compact' | 'comfortable' | 'touch';

export type LyraMode = 'light' | 'dark' | 'system' | 'unset';
