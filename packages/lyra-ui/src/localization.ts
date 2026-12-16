import { GEMSTONE_LABEL_KEYS } from './internal/gemstone-labels.js';
import type { GemstoneKey } from './theme/gemstones-data.js';
import {
  getLyraLocale,
  getLyraLocaleDirection,
  resolveLyraString as resolveRuntimeLyraString,
  subscribeLyraLocale,
  trustedLyraDefaultStrings,
} from './internal/localization-runtime.js';
import { LYRA_DEFAULT_styleAccentAmethyst, LYRA_DEFAULT_styleAccentAquamarine, LYRA_DEFAULT_styleAccentEmerald, LYRA_DEFAULT_styleAccentHematite, LYRA_DEFAULT_styleAccentPeridot, LYRA_DEFAULT_styleAccentRuby, LYRA_DEFAULT_styleAccentSapphire, LYRA_DEFAULT_styleAccentTopaz, LYRA_DEFAULT_styleAccentTourmaline } from './internal/default-strings/shared.generated.js';
import type { LyraLocaleStrings } from './internal/localization-types.js';
export { createLocaleLoader, type LyraLocaleLoader, type LyraLocaleLoaderOptions } from './internal/locale-loader.js';

/**
 * Side-effect-free public access to Lyra's application-level localization runtime.
 *
 * Import this entry when an application needs to register or select a locale without registering
 * the component graph exposed by the package root. Locale tags share one canonical public BCP-47
 * spelling across registration, active selection and enumeration (`PT_BR` becomes `pt-BR`), while
 * catalogs are retained as bounded immutable snapshots rather than caller-owned objects.
 *
 * It also carries the active-locale subscription (`subscribeLyraLocale()`), the opt-in `lang`/`dir`
 * bridge (`bridgeLyraLocale()`) and the scoped resolver (`resolveLyraScopedString()`). These are the
 * same bindings exposed by the retained root and utility barrels.
 */
// The runtime functions come from the lean runtime module. Only the complete English catalog and
// its resolver come from the catalog module, so an application that registers or selects a locale
// never loads the full English table.
export {
  getLyraLocale,
  getLyraLocaleDirection,
  getRegisteredLyraLocaleKeys,
  getRegisteredLyraLocales,
  registerLyraLocale,
  registerLyraLocaleDelta,
  resolveLyraDirection,
  resolveLyraLocale,
  setLyraLocale,
  subscribeLyraLocaleRegistry,
} from './internal/localization-runtime.js';
export { resolveLyraString, LYRA_DEFAULT_STRINGS } from './internal/localization.js';
export type {
  LyraLocaleDirection,
  LyraLocaleMeta,
  LyraLocaleStrings,
  LyraMessage,
  LyraMessageKey,
  LyraPluralCategory,
  LyraPluralMessage,
} from './internal/localization.js';
export { subscribeLyraLocale } from './internal/localization-runtime.js';

/**
 * Scoped variant of the full-catalog `resolveLyraString()` (`@aceshooting/lyra-ui/localization.js`):
 * resolves `key` through the same override -> fallback -> registered-locale-catalog chain, but
 * against a caller-supplied `defaults` record instead of the complete built-in English catalog.
 *
 * It never reads the compatibility catalog, so a consumer resolving a handful of messages for its
 * own component never needs it: pass a small `defaults` object of just the keys used, built from
 * imported per-key constants (mirroring how a generated Lyra component's own `defaultStrings` slice
 * is built) or authored by hand. `localization.js` is side-effect-free, so a bundler drops the
 * unused catalog; an unbundled graph that imports `localization.js` still loads it.
 *
 * Import it from `@aceshooting/lyra-ui/localization.js`.
 *
 * ```ts
 * import { resolveLyraScopedString } from '@aceshooting/lyra-ui/localization.js';
 *
 * const label = resolveLyraScopedString(host, 'save', { save: 'Save' });
 * ```
 */
export function resolveLyraScopedString(
  host: Element,
  key: string,
  defaults: Readonly<LyraLocaleStrings>,
  overrides?: LyraLocaleStrings,
  fallback?: string,
  values?: Record<string, string | number>
): string {
  return resolveRuntimeLyraString(host, key, overrides, fallback, values, defaults);
}

/**
 * Options for {@linkcode bridgeLyraLocale}. Import it from `@aceshooting/lyra-ui/localization.js`.
 */
export interface LyraLocaleBridgeOptions {
  /** Element whose `lang`/`dir` mirror the active locale. Defaults to `document.documentElement`.
   *  Pass an application root when the bridge should scope to a subtree instead of the page. */
  target?: Element | undefined;
  /** Also mirror the locale's writing direction onto `dir`, resolved through
   *  `getLyraLocaleDirection()`. Default `true`; set `false` when the application owns `dir`
   *  itself (a bidi editor, a preview pane rendering the opposite direction on purpose). */
  direction?: boolean | undefined;
}

/**
 * Idempotent disposer returned by {@linkcode bridgeLyraLocale}. Import it from
 * `@aceshooting/lyra-ui/localization.js`.
 */
export type LyraLocaleBridgeCleanup = () => void;

interface LocaleBridgeState {
  readonly previousLang: string | null;
  previousDir?: string | null | undefined;
  count: number;
  directionCount: number;
  revision: number;
  unsubscribe: () => void;
}

// One active-locale subscription and one authored-state snapshot per target. A WeakMap keeps the
// ownership bookkeeping from extending a detached target's lifetime after every handle releases.
const localeBridgeStates = new WeakMap<Element, LocaleBridgeState>();

function restoreAttribute(target: Element, name: string, value: string | null): void {
  if (value === null) target.removeAttribute(name);
  else target.setAttribute(name, value);
}

function applyLocaleBridge(target: Element, state: LocaleBridgeState): void {
  const revision = ++state.revision;
  const locale = state.count ? getLyraLocale() : '';
  restoreAttribute(target, 'lang', locale || state.previousLang);
  // A synchronous lang reaction can install a bridge or change the active locale.
  if (revision !== state.revision || state.previousDir === undefined) return;
  const dir = locale && state.directionCount ? getLyraLocaleDirection(locale) : state.previousDir;
  if (!state.directionCount) state.previousDir = undefined;
  restoreAttribute(target, 'dir', dir);
}

/**
 * Mirrors the active Lyra locale onto an element's `lang` (and, by default, `dir`), keeping them in
 * sync for as long as the returned disposer has not been called. `lang` receives the runtime's
 * canonical public spelling (`PT_BR` supplied to `setLyraLocale()` is mirrored as `pt-BR`).
 *
 * `setLyraLocale()` only tells *this library* which locale is in force. Everything else on the page
 * reads the platform `lang`/`dir` cascade instead: `:lang()` selectors, hyphenation and quote
 * marks, spelling dictionaries, a screen reader's pronunciation of untranslated prose, and any
 * third-party widget. An application that switches locale at runtime therefore has to write those
 * attributes itself, and hand-rolling that is where the two drift apart. This is that glue, in one
 * supported place.
 *
 * Strictly opt-in: nothing here runs at import time, and the library never calls it for you --
 * components read the inherited cascade and no component forces a direction of its own.
 *
 * With no active locale set (the default state, where components inherit from the document), the
 * bridge leaves the target's authored `lang`/`dir` exactly as it found them rather than blanking
 * them, and it restores them again if the active locale is later cleared. Multiple bridges for the
 * same target share one subscription and one authored-state snapshot. Their cleanup handles are
 * independent and order-insensitive; the authored state is restored only after the final handle
 * releases. Direction is mirrored while at least one active handle requests it.
 *
 * Import it from `@aceshooting/lyra-ui/localization.js`.
 *
 * ```ts
 * import { bridgeLyraLocale, setLyraLocale } from '@aceshooting/lyra-ui/localization.js';
 *
 * const stop = bridgeLyraLocale();       // mirrors onto <html>
 * setLyraLocale('ar');                   // <html lang="ar" dir="rtl">
 * stop();                                // restores whatever <html> carried before
 * ```
 *
 * @throws TypeError when no target element is given and no ambient `document` exists (SSR) -- the
 * bridge is a DOM operation and silently doing nothing there would hide the mistake.
 */
export function bridgeLyraLocale(options: LyraLocaleBridgeOptions = {}): LyraLocaleBridgeCleanup {
  const target = options.target ?? globalThis.document?.documentElement;
  if (
    !target ||
    typeof target.getAttribute !== 'function' ||
    typeof target.setAttribute !== 'function' ||
    typeof target.removeAttribute !== 'function'
  ) {
    throw new TypeError('bridgeLyraLocale() requires a target element when there is no document.');
  }
  const mirrorDirection = options.direction !== false;
  let state = localeBridgeStates.get(target);
  const hadState = state !== undefined;
  const initialLang = hadState ? null : target.getAttribute('lang');
  const initialDir = mirrorDirection && (!state || state.previousDir === undefined) ? target.getAttribute('dir') : undefined;
  state = localeBridgeStates.get(target);
  if (!state) {
    const previousLang = hadState ? target.getAttribute('lang') : initialLang;
    const created: LocaleBridgeState = {
      previousLang,
      count: 0,
      directionCount: 0,
      revision: 0,
      unsubscribe: () => undefined,
    };
    created.unsubscribe = subscribeLyraLocale(() => applyLocaleBridge(target, created));
    localeBridgeStates.set(target, created);
    // A registration reachable from the active locale also notifies: a declared `dir` arrives
    // with its catalog, so direction can only resolve correctly once that import has landed.
    // Unrelated registrations are filtered, and every handle shares this one subscription.
    state = created;
  }
  const bridgeState = state;
  const previousDir = bridgeState.previousDir;
  bridgeState.count += 1;
  if (mirrorDirection) {
    if (bridgeState.previousDir === undefined) bridgeState.previousDir = initialDir;
    bridgeState.directionCount += 1;
  }
  try {
    applyLocaleBridge(target, bridgeState);
  } catch (error) {
    // A handle that is never returned must not keep its count or the shared subscription alive.
    bridgeState.count -= 1;
    if (mirrorDirection) {
      bridgeState.directionCount -= 1;
      if (!bridgeState.directionCount) bridgeState.previousDir = previousDir;
    }
    if (!bridgeState.count && localeBridgeStates.get(target) === bridgeState) {
      bridgeState.unsubscribe();
      localeBridgeStates.delete(target);
    }
    throw error;
  }
  let disposed = false;

  return () => {
    if (disposed) return;
    disposed = true;
    if (localeBridgeStates.get(target) !== bridgeState) return;
    if (mirrorDirection) bridgeState.directionCount -= 1;
    bridgeState.count -= 1;
    try {
      applyLocaleBridge(target, bridgeState);
    } finally {
      // Preserve the original authored snapshot and subscription if restoration acquired a handle.
      if (!bridgeState.count && localeBridgeStates.get(target) === bridgeState) {
        bridgeState.unsubscribe();
        localeBridgeStates.delete(target);
      }
    }
  };
}


/** Resolve a built-in gemstone name using the host locale and optional message overrides. */
export function localizedGemstoneName(host: Element, gemstone: GemstoneKey, overrides?: LyraLocaleStrings): string {
  return resolveRuntimeLyraString(host, GEMSTONE_LABEL_KEYS[gemstone], overrides, undefined, undefined, trustedLyraDefaultStrings(GEMSTONE_DEFAULT_STRINGS));
}

const GEMSTONE_DEFAULT_STRINGS: Readonly<LyraLocaleStrings> = {
  styleAccentEmerald: LYRA_DEFAULT_styleAccentEmerald,
  styleAccentPeridot: LYRA_DEFAULT_styleAccentPeridot,
  styleAccentTopaz: LYRA_DEFAULT_styleAccentTopaz,
  styleAccentRuby: LYRA_DEFAULT_styleAccentRuby,
  styleAccentTourmaline: LYRA_DEFAULT_styleAccentTourmaline,
  styleAccentAmethyst: LYRA_DEFAULT_styleAccentAmethyst,
  styleAccentAquamarine: LYRA_DEFAULT_styleAccentAquamarine,
  styleAccentSapphire: LYRA_DEFAULT_styleAccentSapphire,
  styleAccentHematite: LYRA_DEFAULT_styleAccentHematite,
};
