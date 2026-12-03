import { DEFAULT_LIMITS, resolveLimits } from '../../src/schema.js';
import { LINES_LIMITS, type LyraGenLinesLimits } from '../../src/lines.js';
import { MARKUP_LIMITS, type MarkupLimits } from '../../src/parser.js';
import type { LyraGenLimits } from '../../src/types.js';

const { maxComponents, maxComponentDepth, ...legacyLimits } = DEFAULT_LIMITS;
const { maxComponents: markupCount, maxComponentDepth: markupDepth, ...legacyMarkup } = MARKUP_LIMITS;
const { maxComponents: linesCount, maxComponentDepth: linesDepth, ...legacyLines } = LINES_LIMITS;

export const applicationLimits: LyraGenLimits = legacyLimits;
export const markupLimits: MarkupLimits = legacyMarkup;
export const linesLimits: LyraGenLinesLimits = legacyLines;
export const numericLimits: readonly number[] = [
  maxComponents, maxComponentDepth, markupCount, markupDepth, linesCount, linesDepth,
  resolveLimits(applicationLimits).maxComponents, resolveLimits(applicationLimits).maxComponentDepth,
];
