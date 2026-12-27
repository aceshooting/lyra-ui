import type { MarkupOptions, MarkupResult } from './parser.js';
import { validateView } from './runtime.js';
import { trackMarkup } from './markup-preview.js';
import type { LyraGenPartialView, LyraGenProgressiveOptions } from './partial-view.js';
import type { LyraGenCatalog, LyraGenLimits } from './types.js';

export { DEFAULT_PARTIAL_INTERVAL, type LyraGenPartialView, type LyraGenProgressiveOptions } from './partial-view.js';

export interface ProgressiveMarkupOptions extends Omit<MarkupOptions, 'catalog'> {
  /** The active catalog: its reference is written into every view, and previews pass its strict validation. */
  readonly catalog: LyraGenCatalog;
  readonly progressive?: LyraGenProgressiveOptions;
  /** View-validation limits for previews; the Markup syntax limits stay in `limits`. */
  readonly validationLimits?: Partial<LyraGenLimits>;
  /** Apply catalog-directed property normalization while validating previews. */
  readonly normalize?: boolean;
}
export interface ProgressiveMarkupResult extends MarkupResult {
  /** A new validated preview assembled by this `incomplete` push. */
  readonly partial?: LyraGenPartialView;
}
export interface ProgressiveMarkupParser {
  push(chunk: string): ProgressiveMarkupResult;
  /** Exactly the result `createMarkupParser` gives for the same chunks. */
  finish(): MarkupResult;
  cancel(): MarkupResult;
}
/**
 * A Markup stream that also yields validated previews while it streams. Each arriving code unit is
 * lexed once; every start tag, close tag and text run is parsed once, when it is complete, with the
 * same element rules as the batch parser. Any syntax defect stops previews and leaves the verdict to
 * `finish()`, which runs the unchanged batch parse.
 */
export function createProgressiveMarkupParser(options: ProgressiveMarkupOptions): ProgressiveMarkupParser {
  return trackMarkup(options, options.progressive, options.validationLimits, options.normalize ? validateView : undefined);
}
