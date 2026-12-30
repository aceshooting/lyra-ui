import {
  SHIKI_DARK_THEME,
  SHIKI_LIGHT_THEME,
  hasCustomShikiEngine,
  isShikiHighlighter,
  loadShikiEngine,
  normalizeShikiLanguage,
  recordNativeShikiCodeToHtml,
  type ShikiHighlighter,
  type ShikiLanguageInput,
  type ShikiTokenHighlighter,
} from './core.js';
import { createOptionalPeerLoader, hasPeerMethods, resolveOptionalPeerCapability } from '../optional-peer-capabilities.js';

type ShikiModuleLoader = () => Promise<unknown>;
let shikiModuleLoaderForTesting: ShikiModuleLoader | undefined;
const bundledByHighlighter = new WeakMap<ShikiHighlighter, object>();

/** Bundled grammars the JavaScript engine cannot run (`verse`), colours incompletely (`agda`) or
 *  compiles for up to several seconds (`emacs-lisp`). */
const DEFAULT_ENGINE_LANGUAGES = /* @__PURE__ */ new Set(['agda', 'elisp', 'emacs-lisp', 'verse']);
/** Loads them into one second highlighter with Shiki's default engine, which `hl` then uses for them. */
const defaultEngineLoaders = new WeakMap<ShikiHighlighter, (lang: string) => Promise<void>>();

const FULL_HIGHLIGHTER_WARNING_KEY = 'lyra-code-block-shiki-unavailable';
const FULL_HIGHLIGHTER_WARNING =
  '<lr-code-block>: syntax highlighting is unavailable because the optional Shiki peer could not load. Code is rendered as plain text.';

/** @internal Replaces the optional-peer import for deterministic loader-failure tests. */
export function __setShikiModuleLoaderForTesting(
  loader: ShikiModuleLoader | undefined
): void {
  shikiModuleLoaderForTesting = loader;
  highlighter.reset();
}

/** The shape of the `shiki` module namespace this loader actually calls -- the highlighter
 *  `createHighlighter()` produces is validated separately by `isShikiHighlighter()` below. */
interface ShikiModule {
  bundledLanguages?: object;
  createHighlighter(options: Record<string, unknown>): Promise<unknown>;
}

function isShikiModule(candidate: unknown): candidate is ShikiModule {
  return hasPeerMethods(candidate, 'createHighlighter');
}

function defaultEngineLoader(hl: ShikiTokenHighlighter, create: () => Promise<unknown>): (lang: string) => Promise<void> {
  const languages = new Set<string>();
  let shared: ReturnType<typeof createShared> | undefined;
  let loading = 0;
  const createShared = async (): Promise<ShikiTokenHighlighter & { dispose?(): void }> => {
    const own = await create();
    if (!isShikiHighlighter(own)) throw new TypeError('Expected a Shiki highlighter.');
    return own;
  };
  const delegateTo = (own: ShikiTokenHighlighter): void => {
    const { codeToHtml, getLoadedLanguages, codeToTokens, getLanguage } = hl;
    hl.codeToHtml = (code, options) => languages.has(options['lang'] as string) ? own.codeToHtml(code, options) : codeToHtml.call(hl, code, options);
    if (typeof codeToTokens === 'function' && typeof own.codeToTokens === 'function') {
      const ownCodeToTokens = own.codeToTokens.bind(own);
      hl.codeToTokens = (code, options) => languages.has(options['lang'] as string) ? ownCodeToTokens(code, options) : codeToTokens.call(hl, code, options);
    }
    if (typeof getLanguage === 'function' && typeof own.getLanguage === 'function') {
      const ownGetLanguage = own.getLanguage.bind(own);
      hl.getLanguage = (name) => languages.has(name) ? ownGetLanguage(name) : getLanguage.call(hl, name);
    }
    hl.getLoadedLanguages = () => [...getLoadedLanguages.call(hl), ...languages];
    recordNativeShikiCodeToHtml(hl);
  };
  return async (lang) => {
    const current = (shared ??= createShared());
    loading += 1;
    try {
      const own = await current;
      await own.loadLanguage(lang);
      if (languages.size === 0) delegateTo(own);
      languages.add(lang);
    } catch (error) {
      if (languages.size === 0 && loading === 1) {
        shared = undefined;
        void current.then((own) => own.dispose?.(), () => {});
      }
      throw error;
    } finally {
      loading -= 1;
    }
  };
}

const highlighter = /* @__PURE__ */ createOptionalPeerLoader<ShikiHighlighter>({
  cache: 'generation',
  async load() {
    const custom = hasCustomShikiEngine();
    const [mod, engine] = await Promise.all([shikiModuleLoaderForTesting?.() ?? import('shiki'), loadShikiEngine()]);
    const peer = resolveOptionalPeerCapability(mod, isShikiModule);
    if (!peer) return null;
    const options = { themes: [SHIKI_LIGHT_THEME, SHIKI_DARK_THEME], langs: [] };
    // Without an engine of its own, Shiki uses its WebAssembly one.
    const instance = await peer.createHighlighter(engine ? { ...options, engine } : options);
    if (!isShikiHighlighter(instance)) return null;
    recordNativeShikiCodeToHtml(instance);
    if (engine && !custom) defaultEngineLoaders.set(instance, defaultEngineLoader(instance, () => peer.createHighlighter(options)));
    if (peer.bundledLanguages && typeof peer.bundledLanguages === 'object') {
      bundledByHighlighter.set(instance, peer.bundledLanguages);
    }
    return instance;
  },
  isCapability: isShikiHighlighter,
  warningKey: FULL_HIGHLIGHTER_WARNING_KEY,
  warning: '<lr-code-block>: Shiki could not be resolved to a usable peer for syntax highlighting. Code is rendered as plain text.',
  failedWarning: FULL_HIGHLIGHTER_WARNING,
});

/** Shares the full highlighter and retries a rejected import or construction on the next request. */
export function loadShikiHighlighter(): Promise<ShikiHighlighter | null> {
  return highlighter.load();
}

/**
 * Safely reports whether `lang` is already loaded into `hl`, tolerating a highlighter whose
 * `getLoadedLanguages()` itself throws -- treated the same as "not loaded", which routes the
 * caller into the existing unhighlighted-fallback path instead of throwing out of it.
 * `loadShikiHighlighter()`/`loadShikiHighlighterCore()` already validate a highlighter's
 * capability *shape* at load time, so `hl` here is never missing the method outright; this
 * additionally tolerates a shape-valid peer whose method throws only when actually called (a
 * load-time shape check alone cannot catch that). Shared by `loadShikiLanguage()` below and
 * `<lr-code-block>`'s own synchronous per-render check in `syncHighlight()`.
 */
export function shikiHasLoadedLanguage(hl: ShikiHighlighter, lang: string): boolean {
  try {
    return hl.getLoadedLanguages().includes(lang);
  } catch {
    return false;
  }
}

/** Additional grammars maintained by the library; each loads the first time it is requested. */
const BUILTIN_CUSTOM_LANGUAGE_NAMES = /* @__PURE__ */ new Set(['gcl', 'greycat']);

/** Loads a recognized grammar on demand, allowing a failed chunk to be retried. */
export async function loadShikiLanguage(
  hl: ShikiHighlighter,
  lang: string,
  customLanguages?: Readonly<Record<string, ShikiLanguageInput>>,
): Promise<boolean> {
  const normalizedLanguage = normalizeShikiLanguage(lang);
  if (shikiHasLoadedLanguage(hl, normalizedLanguage)) return true;
  const bundled = bundledByHighlighter.get(hl);
  const explicitCustom = customLanguages && Object.hasOwn(customLanguages, normalizedLanguage)
    ? customLanguages[normalizedLanguage]
    : undefined;
  const isBuiltinCustom = !explicitCustom && BUILTIN_CUSTOM_LANGUAGE_NAMES.has(normalizedLanguage);
  if (!explicitCustom && !isBuiltinCustom && bundled && !Object.hasOwn(bundled, normalizedLanguage)) return false;
  const loadWithDefaultEngine = !explicitCustom && DEFAULT_ENGINE_LANGUAGES.has(normalizedLanguage)
    ? defaultEngineLoaders.get(hl)
    : undefined;
  try {
    if (loadWithDefaultEngine) {
      await loadWithDefaultEngine(normalizedLanguage);
      return true;
    }
    const grammar = explicitCustom ?? (isBuiltinCustom
      ? (await import('./greycat-language.js')).GREYCAT_LANGUAGE
      : normalizedLanguage);
    await hl.loadLanguage(grammar);
    return true;
  } catch {
    return false;
  }
}
