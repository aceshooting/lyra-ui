import { sharedBrowserRegistry } from '../browser-registry.js';
import { devWarnOnce } from '../dev-mode-attribute-warning.js';
import { hasPeerMethods, unwrapOptionalPeerDefault } from '../optional-peer-capabilities.js';

/** Maximum UTF-16 source code units admitted to synchronous syntax tokenization. */
export const SHIKI_SOURCE_MAX_CODE_UNITS = 8192;

/** One token returned by Shiki's `codeToTokens()`. */
export interface ShikiThemedToken {
  readonly content: string;
  readonly offset: number;
  readonly htmlStyle?: Readonly<Record<string, string>>;
  readonly color?: string;
  readonly bgColor?: string;
  readonly fontStyle?: number;
}

/** Structured output of Shiki's `codeToTokens()`. */
interface ShikiTokensResult {
  readonly tokens: readonly (readonly ShikiThemedToken[])[];
  readonly fg?: string;
  readonly bg?: string;
  readonly themeName?: string;
  readonly rootStyle?: string;
}

/** One scoped token span returned by `grammar.tokenizeLine()`. */
export interface ShikiGrammarToken {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly scopes: readonly string[];
}

/** Minimal public TextMate grammar capability returned by Shiki's `getLanguage()`. */
export interface ShikiGrammar {
  tokenizeLine(
    lineText: string,
    prevState: unknown,
    timeLimit?: unknown,
  ): {
    readonly tokens: readonly ShikiGrammarToken[];
    readonly ruleStack: unknown;
    readonly stoppedEarly?: boolean;
  };
}

/**
 * The peer-neutral highlighter capability used by Lyra's code-rendering components.
 *
 * This deliberately describes only the operations Lyra invokes. It keeps public declarations
 * useful without requiring consumers to install Shiki merely to type-check an element reference.
 */
export interface ShikiHighlighter {
  codeToHtml(code: string, options: Record<string, unknown>): string;
  getLoadedLanguages(): string[];
  loadLanguage(language: string | ShikiLanguageInput): Promise<void>;
}

/** The further Shiki operations the direct token path uses when a highlighter has them. They stay out
 *  of the public {@link ShikiHighlighter}, which an application can implement. @internal */
export interface ShikiTokenHighlighter extends ShikiHighlighter {
  codeToTokens?(code: string, options: Record<string, unknown>): ShikiTokensResult;
  getLanguage?(name: string): ShikiGrammar;
}

const nativeCodeToHtml = new WeakMap<ShikiHighlighter, ShikiHighlighter['codeToHtml']>();

/** Records a highlighter's constructed `codeToHtml` reference so callers can detect when a
 *  wrapper replaced `codeToHtml` and honor that override. @internal */
export function recordNativeShikiCodeToHtml(hl: ShikiHighlighter): void {
  nativeCodeToHtml.set(hl, hl.codeToHtml);
}

/** True when `hl` exposes Shiki's public `codeToTokens` API and its `codeToHtml` method has not
 *  been replaced since construction. @internal */
export function supportsDirectShikiTokens(
  hl: ShikiTokenHighlighter,
): hl is ShikiTokenHighlighter & Required<Pick<ShikiTokenHighlighter, 'codeToTokens'>> {
  if (typeof hl.codeToTokens !== 'function') return false;
  const expected = nativeCodeToHtml.get(hl);
  return expected === undefined || hl.codeToHtml === expected;
}

/**
 * A fine-grained Shiki highlighter has the same capability surface Lyra consumes as the default
 * highlighter, but is constructed from application-supplied grammars.
 */
export type ShikiHighlighterCore = ShikiHighlighter;

/**
 * Narrows an unknown value (the resolved output of `shiki`'s `createHighlighter()`/
 * `createHighlighterCore()`) to the highlighter capability Lyra actually calls. Both
 * `loadShikiHighlighter()` (`code-loader.ts`) and `loadShikiHighlighterCore()` below validate
 * their built instance through this before caching/returning it, so a malformed or spoofed peer
 * fails closed at load time -- resolving `null` with the documented warning -- instead of reaching
 * `<lr-code-block>`/`<lr-markdown>`'s render path and throwing there. Exported so a call site that
 * receives an already-resolved highlighter from elsewhere (e.g. `syncHighlight()`'s live
 * per-language check) can also tolerate a shape-valid peer whose method throws only when actually
 * invoked, which a load-time shape check alone cannot catch.
 */
export function isShikiHighlighter(candidate: unknown): candidate is ShikiHighlighter {
  return hasPeerMethods(candidate, 'getLoadedLanguages', 'loadLanguage', 'codeToHtml');
}

/** The peer-neutral shape of one TextMate grammar registration. */
export interface ShikiLanguageRegistration {
  name: string;
  scopeName: string;
  displayName?: string;
  aliases?: string[];
  patterns?: unknown[];
  repository?: Record<string, unknown>;
}

/** A pre-imported Shiki language module's default export. Shiki 4 language modules export an
 *  array because one language entry can register multiple related TextMate grammars. */
export type ShikiLanguageInput =
  | ShikiLanguageRegistration
  | readonly ShikiLanguageRegistration[];

/** Loads a grammar on demand. Concurrent requests share the attempt, and a later request
 *  retries a rejected load. */
export type ShikiLanguageLoader = () => Promise<ShikiLanguageInput | { default: ShikiLanguageInput }>;

/** One `languages` map entry: either an already-resolved grammar (seeded eagerly
 *  into the `HighlighterCore` at creation) or a {@link ShikiLanguageLoader}, resolved and loaded
 *  into the core lazily via `HighlighterCore.loadLanguage()` the first time a fence actually
 *  requests that key -- see `resolvedShikiLanguages()` and `ensureShikiLanguageLoaded()`. */
export type ShikiLanguageSource = ShikiLanguageInput | ShikiLanguageLoader;

/** The subset of a Shiki/HAST element node that Lyra's transformers mutate. */
interface ShikiTransformerNode {
  properties: Record<string, unknown> & {
    part?: unknown;
    role?: unknown;
  };
}

/**
 * The peer-neutral transformer hooks used by Lyra's code and Markdown renderers.
 * Consumers do not need Shiki installed merely to consume the generated declarations.
 */
export interface ShikiTransformer {
  name?: string;
  pre?(node: ShikiTransformerNode): void;
  code?(node: ShikiTransformerNode): void;
  line?(node: ShikiTransformerNode, line: number): void;
  span?(node: ShikiTransformerNode, line: number, col: number, lineElement: ShikiTransformerNode, token: ShikiTransformerToken): void;
}

/** The subset of a Shiki token a `span` hook reads. `explanation` is present only when the
 *  highlight call asks for it (`includeExplanation`). */
interface ShikiTransformerToken {
  content: string;
  explanation?: readonly {
    content: string;
    scopes: readonly { scopeName: string }[];
  }[];
}

// Peer-neutral values shared by the full and fine-grained loaders. This module must never import
// Shiki's main entry: lean component entry points depend on it and promise not to reach the full
// language table.
export const SHIKI_LIGHT_THEME: string = 'github-light';
export const SHIKI_DARK_THEME: string = 'github-dark';

/** Passed directly as `codeToHtml()`'s dual-theme option. */
export const SHIKI_THEMES: Record<'light' | 'dark', string> = {
  light: SHIKI_LIGHT_THEME,
  dark: SHIKI_DARK_THEME,
};

/** Normalizes ids supplied by filename-oriented integrations and templates. */
export function normalizeShikiLanguage(lang: string): string {
  return lang.trim().toLowerCase().replace(/^\./, '');
}

/**
 * The peer-neutral regex-scanning capability `createHighlighterCore()`'s own `engine` option
 * accepts. Lyra never calls either method itself -- a resolved value is only ever forwarded
 * straight through to Shiki's own `createHighlighterCore()` -- so this need only describe the
 * shape well enough to type-check a consumer-supplied factory, the same "just enough to
 * type-check" contract as {@link ShikiHighlighter} above.
 */
export interface ShikiRegexEngine {
  createScanner(patterns: readonly (string | RegExp)[]): unknown;
  createString(value: string): unknown;
}

/** A factory `setShikiCoreEngine()` accepts directly: called once per distinct `languages` object
 *  on first use, producing (synchronously or via a promise) the engine `loadShikiHighlighterCore()`
 *  builds its `HighlighterCore` with. */
export type ShikiRegexEngineFactory = () => ShikiRegexEngine | Promise<ShikiRegexEngine>;

/** `setShikiCoreEngine()`'s accepted values -- the JavaScript preset, or a caller-
 *  supplied factory for a pre-instantiated engine or a WASM asset served from elsewhere. */
export type ShikiEngineOption = 'javascript' | ShikiRegexEngineFactory;

/** The pure-JS regex engine -- no WebAssembly at all, at the cost of not every TextMate grammar
 *  being supported (an unsupported pattern throws while loading a grammar unless a `languages`
 *  entry is itself built with `forgiving` semantics). Use an explicit Oniguruma factory for
 *  custom grammars requiring its regex behavior. */
function javascriptEngineFactory(): Promise<ShikiRegexEngine> {
  // WebKit compiles the `v`-flag patterns Shiki prefers there several times slower than the ES2018 ones.
  const preferES2018 = globalThis.CSS?.supports?.('-webkit-backdrop-filter', 'none');
  return import('shiki/engine/javascript').then(({ createJavaScriptRegexEngine, defaultJavaScriptRegexConstructor: compile }) => {
    const regexConstructor = (pattern: string): RegExp => {
      try {
        return compile(pattern, { target: 'ES2018' });
      } catch {
        return compile(pattern); // Some patterns of haskell, julia and others exist only with the `v` flag.
      }
    };
    return createJavaScriptRegexEngine(preferES2018 ? { regexConstructor } : {}) as unknown as ShikiRegexEngine;
  });
}

const shikiCoreRegistryKey = Symbol.for('@aceshooting/lyra-ui.shiki-core.v1');
type ShikiHighlighterCoreLoader = (
  languages: Record<string, ShikiLanguageInput>
) => Promise<ShikiHighlighterCore | null>;
interface ShikiCoreState {
  engineFactory: ShikiRegexEngineFactory;
  /** Set while the application's own engine factory is selected. */
  customEngine?: boolean;
  readonly highlighterCores: WeakMap<
    Record<string, ShikiLanguageInput>,
    Map<ShikiRegexEngineFactory, Promise<ShikiHighlighterCore | null>>
  >;
  readonly recentHighlighterCores: {
    languages: WeakRef<Record<string, ShikiLanguageInput>>;
    engine: ShikiRegexEngineFactory;
    promise: WeakRef<Promise<ShikiHighlighterCore | null>>;
  }[];
  readonly coreLangAliases: WeakMap<ShikiHighlighterCore, Record<string, string>>;
  recentCorePromises?: WeakMap<ShikiHighlighterCore, Promise<ShikiHighlighterCore | null>>;
  loaderDerivedLanguageMaps?: WeakSet<object>;
  resolvedLanguagesCache?: WeakMap<
    Readonly<Record<string, ShikiLanguageSource>>,
    Record<string, ShikiLanguageInput>
  >;
  loadedLanguageSources?: WeakMap<ShikiHighlighterCore, Map<string, Promise<boolean>>>;
  highlighterCoreLoaderForTesting: ShikiHighlighterCoreLoader | undefined;
}
const shikiCoreState = sharedBrowserRegistry<ShikiCoreState>(
  shikiCoreRegistryKey,
  () => ({
    engineFactory: javascriptEngineFactory,
    highlighterCores: new WeakMap(),
    recentHighlighterCores: [],
    coreLangAliases: new WeakMap(),
    recentCorePromises: new WeakMap(),
    loaderDerivedLanguageMaps: new WeakSet(),
    resolvedLanguagesCache: new WeakMap(),
    loadedLanguageSources: new WeakMap(),
    highlighterCoreLoaderForTesting: undefined,
  }),
);
const { highlighterCores, recentHighlighterCores, coreLangAliases } = shikiCoreState;
// Lazy-initialize companion collections on the shared registry object so an existing v1 registry
// created by another module copy still shares state safely.
const recentCorePromises = (shikiCoreState.recentCorePromises ??= new WeakMap());
const loaderDerivedLanguageMaps = (shikiCoreState.loaderDerivedLanguageMaps ??= new WeakSet());
const resolvedLanguagesCache = (shikiCoreState.resolvedLanguagesCache ??= new WeakMap());
const loadedLanguageSources = (shikiCoreState.loadedLanguageSources ??= new WeakMap());

export function setShikiCoreEngine(engine: ShikiEngineOption): void {
  if (engine !== 'javascript' && typeof engine !== 'function') {
    throw new TypeError('Expected the javascript preset or a regex engine factory.');
  }
  shikiCoreState.engineFactory = engine === 'javascript' ? javascriptEngineFactory : engine;
  shikiCoreState.customEngine = engine !== 'javascript';
}

export function hasCustomShikiEngine(): boolean {
  return shikiCoreState.customEngine === true;
}

/** The selected engine for a highlighter that can do without it: `undefined` when it cannot load. */
export async function loadShikiEngine(): Promise<ShikiRegexEngine | undefined> {
  try {
    return await shikiCoreState.engineFactory();
  } catch {
    return undefined;
  }
}

/** @internal Test-only reset back to the built-in JavaScript default. */
export function __resetShikiCoreEngineForTesting(): void {
  setShikiCoreEngine('javascript');
}

/** Exact, bounded comparison of immutable grammar data; unusual inputs keep identity-only reuse. */
function equalFrozenGrammars(left: unknown, right: unknown): boolean {
  let remaining = 20_000;
  const leftSeen = new WeakSet<object>();
  const rightSeen = new WeakSet<object>();
  const equal = (a: unknown, b: unknown, depth: number): boolean => {
    if (--remaining < 0 || depth > 32 || typeof a !== typeof b) return false;
    if (typeof a === 'function' || typeof a === 'symbol') return false;
    if (typeof a === 'number' && (!Number.isFinite(a) || !Number.isFinite(b))) return false;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object')
      return Object.is(a, b);
    if (!Object.isFrozen(a) || !Object.isFrozen(b) || leftSeen.has(a) || rightSeen.has(b))
      return false;
    const prototype = Object.getPrototypeOf(a) as object | null;
    if (
      prototype !== Object.getPrototypeOf(b) ||
      (prototype !== Object.prototype && prototype !== Array.prototype && prototype !== null) ||
      Array.isArray(a) !== Array.isArray(b)
    ) return false;
    leftSeen.add(a);
    rightSeen.add(b);
    const leftKeys = Reflect.ownKeys(a);
    const rightKeys = Reflect.ownKeys(b);
    if (leftKeys.length !== rightKeys.length || leftKeys.length > remaining) return false;
    for (let i = 0; i < leftKeys.length; i += 1) {
      const key = leftKeys[i]!;
      if (typeof key !== 'string' || key !== rightKeys[i]) return false;
      const first = Object.getOwnPropertyDescriptor(a, key)!;
      const second = Object.getOwnPropertyDescriptor(b, key)!;
      if (
        !('value' in first) || !('value' in second) ||
        first.enumerable !== second.enumerable ||
        !equal(first.value, second.value, depth + 1)
      ) return false;
    }
    return true;
  };
  try {
    return equal(left, right, 0);
  } catch {
    return false;
  }
}

/** A registration's own registered `name` (if any) plus every name Shiki resolves to it without
 *  help -- its `name` and its declared `aliases`.
 *
 *  Tolerant of a *malformed* grammar by itself: a null, primitive, or wrong-shaped registration,
 *  and a non-string `name`/`aliases`, all degrade to "not a known name" rather than failing. It is
 *  NOT tolerant of a *reflection-hostile* one: the property reads below are plain, so a registration
 *  whose `name` is a throwing accessor throws out of this function, and the caller's own try/catch
 *  is what absorbs it (returning whatever aliases were derived before the throw).
 *
 *  Note the separate, larger limitation this cannot fix: Shiki's own `createHighlighterCore()`
 *  reads the same properties while registering `langs`, outside any of this module's guards, so a
 *  single throwing accessor anywhere in the `languages` map fails the whole load and drops every
 *  valid sibling grammar with it -- degrading to unhighlighted code rather than to partial
 *  highlighting. Isolating that would mean pre-probing every property Shiki might touch, which is
 *  unbounded; it is recorded rather than guessed at, and left until a consumer actually hits it. */
function shikiGrammarOwnNames(input: ShikiLanguageInput): {
  primaryName: string | undefined;
  known: Set<string>;
} {
  const known = new Set<string>();
  let primaryName: string | undefined;
  const registrations = Array.isArray(input) ? input : [input];
  for (const registration of registrations) {
    if (!registration || typeof registration !== 'object') continue;
    const name = (registration as ShikiLanguageRegistration).name;
    if (typeof name === 'string' && name !== '') {
      known.add(name);
      primaryName ??= name;
    }
    const aliases = (registration as ShikiLanguageRegistration).aliases;
    if (Array.isArray(aliases)) {
      for (const alias of aliases) if (typeof alias === 'string') known.add(alias);
    }
  }
  return { primaryName, known };
}

/**
 * Derives a Shiki `langAlias` map (`{ [authorKey]: grammarOwnName }`) for every `languages` map
 * key that is neither the grammar's own registered `name` nor one of its declared `aliases`.
 * Shiki resolves a `lang` id (from `codeToHtml()`/`loadLanguage()`) strictly against each loaded
 * grammar's own name/aliases -- a `languages` entry keyed by anything else (e.g. reusing a
 * TypeScript grammar under the author-chosen key `'tsx'`, a common way to avoid bundling a second,
 * near-identical grammar) registers correctly but never matches that key, so
 * `codeToHtml({ lang: authorKey })` throws "Language `authorKey` not found" -- caught by every
 * caller here and downgraded to the plain-text fallback, so highlighting silently never activates
 * for that key. Passing the derived map as `createHighlighterCore()`'s own `langAlias` teaches
 * Shiki the author's key without renaming anything the grammar itself declares.
 *
 * Pure in `languages`: two maps `equalFrozenGrammars()` (this module's own highlighter-core reuse
 * check, above) considers equal always derive equal alias maps, so reusing a cached/recent core
 * for an equal `languages` object never carries a stale `langAlias` -- this needs no cache key of
 * its own.
 */
function buildShikiLangAlias(
  languages: Record<string, ShikiLanguageInput>,
): Record<string, string> | undefined {
  let aliases: Record<string, string> | undefined;
  try {
    for (const key of Object.keys(languages)) {
      const grammar = languages[key];
      if (grammar === undefined) continue;
      const { primaryName, known } = shikiGrammarOwnNames(grammar);
      if (!primaryName || known.has(key)) continue;
      aliases ??= Object.create(null) as Record<string, string>;
      aliases[key] = primaryName;
    }
  } catch {
    // Reflection failure on a hostile `languages` map -- fall back to whatever was already
    // derived, same as this module's other defensive catches.
    return aliases;
  }
  return aliases;
}

const FINE_GRAINED_SHIKI_WARNING_KEY = 'lyra-fine-grained-shiki-highlighter-unavailable';
const FINE_GRAINED_SHIKI_WARNING =
  'Lyra syntax highlighting failed to build a fine-grained shiki highlighter from the supplied grammars. Code is rendered as plain text.';

/** @internal Replaces the fine-grained loader for deterministic async-generation tests. */
export function __setShikiHighlighterCoreLoaderForTesting(
  loader: ShikiHighlighterCoreLoader | undefined
): void {
  shikiCoreState.highlighterCoreLoaderForTesting = loader;
}

/**
 * Builds and caches a fine-grained `HighlighterCore` seeded with only the supplied grammars.
 * The identity cache also shares recently used equivalent, deeply frozen plain grammar maps.
 * This bounded weak reuse never changes mutable or unusual inputs' identity-only caching.
 * Only Shiki subpaths are imported here; the package's main entry and full grammar table remain
 * unreachable from lean component graphs.
 */
function isFrozenSafely(value: object): boolean {
  try {
    return Object.isFrozen(value);
  } catch {
    return false;
  }
}

export function loadShikiHighlighterCore(
  languages: Record<string, ShikiLanguageInput>
): Promise<ShikiHighlighterCore | null> {
  if (shikiCoreState.highlighterCoreLoaderForTesting)
    return shikiCoreState.highlighterCoreLoaderForTesting(languages);
  const engine = shikiCoreState.engineFactory;
  let perEngine = highlighterCores.get(languages);
  let cached = perEngine?.get(engine);
  const frozen = !cached && !loaderDerivedLanguageMaps.has(languages) && isFrozenSafely(languages);
  if (frozen) {
    for (let i = recentHighlighterCores.length - 1; i >= 0; i -= 1) {
      const entry = recentHighlighterCores[i]!;
      const previous = entry.languages.deref();
      const promise = entry.promise.deref();
      if (!previous || !promise) recentHighlighterCores.splice(i, 1);
      else if (entry.engine === engine && equalFrozenGrammars(languages, previous)) {
        cached = promise;
        recentHighlighterCores.splice(i, 1);
        recentHighlighterCores.push({ languages: new WeakRef(languages), engine, promise: entry.promise });
        perEngine ??= new Map();
        perEngine.set(engine, cached);
        highlighterCores.set(languages, perEngine);
        const engineCache = perEngine;
        const matching = cached;
        void matching.then(core => {
          if (!core && engineCache.get(engine) === matching) engineCache.delete(engine);
        });
        break;
      }
    }
  }
  if (!cached) {
    cached = Promise.all([
      import('shiki/core'),
      Promise.resolve().then(() => engine()),
      import('shiki/themes/github-light.mjs'),
      import('shiki/themes/github-dark.mjs'),
    ])
      .then(
        async ([{ createHighlighterCore }, resolvedEngine, light, dark]) => {
          const langAlias =
            buildShikiLangAlias(languages) ?? (Object.create(null) as Record<string, string>);
          const core = await createHighlighterCore({
            themes: [light.default, dark.default],
            langs: Object.values(languages) as never,
            langAlias,
            engine: resolvedEngine as never,
          });
          if (!isShikiHighlighter(core)) {
            throw new Error(
              'Invalid optional peer `shiki`: `createHighlighterCore()` did not produce a usable highlighter capability.',
            );
          }
          coreLangAliases.set(core, langAlias);
          recordNativeShikiCodeToHtml(core);
          return core;
        }
      )
      .catch(() => {
        devWarnOnce(FINE_GRAINED_SHIKI_WARNING_KEY, FINE_GRAINED_SHIKI_WARNING);
        return null;
      });
    perEngine ??= new Map();
    perEngine.set(engine, cached);
    highlighterCores.set(languages, perEngine);
    const engineCache = perEngine;
    const pendingCore = cached;
    void pendingCore.then(core => {
      if (!core && engineCache.get(engine) === pendingCore) engineCache.delete(engine);
    });
    if (frozen) {
      recentHighlighterCores.push({ languages: new WeakRef(languages), engine, promise: new WeakRef(cached) });
      if (recentHighlighterCores.length > 8) recentHighlighterCores.shift();
      const pending = cached;
      void pending.then(core => {
        if (core) {
          recentCorePromises.set(core, pending);
          return;
        }
        evictRecentHighlighterCore(pending);
      });
    }
  }
  return cached;
}

function evictRecentHighlighterCore(promise: Promise<ShikiHighlighterCore | null>): void {
  for (let i = recentHighlighterCores.length - 1; i >= 0; i -= 1) {
    if (recentHighlighterCores[i]!.promise.deref() === promise)
      recentHighlighterCores.splice(i, 1);
  }
}

/**
 * The already-resolved subset of a `languages` map that may also contain lazy
 * {@link ShikiLanguageLoader} entries -- the subset `loadShikiHighlighterCore()` seeds a
 * `HighlighterCore` with at creation; a loader entry contributes nothing at seed time and is
 * loaded lazily instead, via `ensureShikiLanguageLoaded()`, the first time a fence actually
 * requests it.
 *
 * When `languages` contains no loader at all, the very same object is returned unchanged --
 * preserving `loadShikiHighlighterCore()`'s own identity-keyed cache for every caller that never
 * uses a loader. Otherwise the derived subset is
 * memoized per input object identity, so a caller that re-derives it on every render for the same
 * stable `languages` object still gets the same output object back, and therefore still hits
 * `loadShikiHighlighterCore()`'s identity cache instead of rebuilding (and re-seeding) a
 * `HighlighterCore` on every call.
 */
export function resolvedShikiLanguages(
  languages: Readonly<Record<string, ShikiLanguageSource>>,
): Record<string, ShikiLanguageInput> {
  let hasLoader = false;
  for (const key of Object.keys(languages)) {
    if (typeof languages[key] === 'function') {
      hasLoader = true;
      break;
    }
  }
  if (!hasLoader) return languages as Record<string, ShikiLanguageInput>;
  let cached = resolvedLanguagesCache.get(languages);
  if (!cached) {
    cached = Object.create(null) as Record<string, ShikiLanguageInput>;
    for (const key of Object.keys(languages)) {
      const value = languages[key];
      if (value !== undefined && typeof value !== 'function') cached[key] = value;
    }
    if (isFrozenSafely(languages)) Object.freeze(cached);
    loaderDerivedLanguageMaps.add(cached);
    resolvedLanguagesCache.set(languages, cached);
  }
  return cached;
}

const LAZY_LANGUAGE_SOURCE_WARNING_KEY = 'lyra-shiki-lazy-language-source-failed';
const LAZY_LANGUAGE_SOURCE_WARNING =
  'Lyra syntax highlighting could not load a lazy `languages` grammar loader. That language renders as plain text.';

/**
 * Lets `core` find the loaded language `name` under `alias` too. Shiki 4.7 and later copy the alias
 * table a highlighter is created with and take further aliases through `setLangAlias()`; earlier
 * versions keep reading the table itself.
 */
function aliasLanguage(core: ShikiHighlighterCore, alias: string, name: string): void {
  const own = core as ShikiHighlighterCore & { setLangAlias?(alias: string, name: string): void };
  if (typeof own.setLangAlias === 'function') {
    own.setLangAlias(alias, name);
    return;
  }
  const aliases = coreLangAliases.get(core);
  if (aliases) aliases[alias] = name;
}

/**
 * Resolves one `languages` entry that may be a {@link ShikiLanguageLoader}, loading it into `core`
 * via `HighlighterCore.loadLanguage()` the first time a given (core, key) pair is seen. Resolves to
 * `true` immediately, with no work done, for an entry that is already a plain grammar --
 * `loadShikiHighlighterCore()` already seeded that one into `core` at creation. Never rejects: a
 * loader that throws, or a `loadLanguage()` call that rejects, resolves to `false` instead (with a
 * one-time dev warning), so a caller can render the plain-text fallback for that key the same way
 * it already does for a key absent from `languages` altogether. A failed attempt is evicted, so the
 * next request for that key on the same core retries instead of reusing the `false` result.
 *
 * A `key` that is neither the grammar's name nor a declared alias is aliased to it, as `buildShikiLangAlias()` does.
 */
export function ensureShikiLanguageLoaded(
  core: ShikiHighlighterCore,
  key: string,
  source: ShikiLanguageSource,
): Promise<boolean> {
  if (typeof source !== 'function') return Promise.resolve(true);
  const recentPromise = recentCorePromises.get(core);
  if (recentPromise) {
    recentCorePromises.delete(core);
    evictRecentHighlighterCore(recentPromise);
  }
  let perCore = loadedLanguageSources.get(core);
  if (!perCore) {
    perCore = new Map();
    loadedLanguageSources.set(core, perCore);
  }
  let pending = perCore.get(key);
  if (!pending) {
    pending = Promise.resolve()
      .then(source)
      .then(async (resolved) => {
        const grammar = unwrapOptionalPeerDefault(resolved) as ShikiLanguageInput;
        await core.loadLanguage(grammar);
        const { primaryName, known } = shikiGrammarOwnNames(grammar);
        if (primaryName && !known.has(key)) aliasLanguage(core, key, primaryName);
      })
      .then(() => true)
      .catch(() => {
        perCore.delete(key);
        devWarnOnce(LAZY_LANGUAGE_SOURCE_WARNING_KEY, LAZY_LANGUAGE_SOURCE_WARNING);
        return false;
      });
    perCore.set(key, pending);
  }
  return pending;
}
