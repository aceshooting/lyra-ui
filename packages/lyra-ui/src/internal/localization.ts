import {
  resolveLyraString as resolveRuntimeLyraString,
  trustedLyraDefaultStrings,
} from './localization-runtime.js';
import { workspace } from './default-strings/workspace.messages.js';
import { composition } from './default-strings/composition.messages.js';
import { retrieval } from './default-strings/retrieval.messages.js';
import { presentation } from './default-strings/presentation.messages.js';

import type {
  LyraLocaleStrings,
  LyraMessage,
  LyraMessageKey,
} from './localization-types.js';
export type {
  LyraLocaleDirection,
  LyraLocaleMeta,
  LyraLocaleStrings,
  LyraMessage,
  LyraMessageKey,
  LyraPluralCategory,
  LyraPluralMessage,
} from './localization-types.js';

export {
  getLyraLocale,
  getLyraLocaleDirection,
  getRegisteredLyraLocaleKeys,
  getRegisteredLyraLocales,
  registerLyraLocale,
  registerLyraLocaleDelta,
  resolveLocalizedParts,
  resolveLyraDirection,
  resolveLyraLocale,
  setLyraLocale,
  subscribeLyraLocale,
  subscribeLyraLocaleRegistry,
} from './localization-runtime.js';

// The spread order is the review order shared by all translations. Assemble it inside
// the pure initializer so a scoped localization import can drop the full catalog.
function freezeDefaultStrings(): Readonly<Record<LyraMessageKey, LyraMessage>> {
  const DEFAULT_STRINGS: Record<LyraMessageKey, LyraMessage> = {
    ...workspace,
    ...composition,
    ...retrieval,
    ...presentation,
  };
  for (const message of Object.values(DEFAULT_STRINGS)) {
    if (typeof message === 'object') Object.freeze(message);
  }
  return Object.freeze(DEFAULT_STRINGS);
}

export const LYRA_DEFAULT_STRINGS: Readonly<Record<LyraMessageKey, LyraMessage>> =
  /* @__PURE__ */ freezeDefaultStrings();

/**
 * Resolve a message through the public full-catalog entry. Component classes use the lean runtime
 * directly with their generated per-class defaults, keeping this complete compatibility catalog
 * out of granular component bundles.
 */
export function resolveLyraString(
  host: Element,
  key: string,
  overrides?: LyraLocaleStrings,
  fallback?: string,
  values?: Record<string, string | number>
): string {
  return resolveRuntimeLyraString(
    host,
    key,
    overrides,
    fallback,
    values,
    trustedLyraDefaultStrings(LYRA_DEFAULT_STRINGS)
  );
}
