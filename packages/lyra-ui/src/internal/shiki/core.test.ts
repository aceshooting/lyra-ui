import { expect } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import { captureDevWarnings } from '../../../test/expected-dev-warnings.js';
import {
  __resetShikiCoreEngineForTesting,
  __setShikiHighlighterCoreLoaderForTesting,
  ensureShikiLanguageLoaded,
  isShikiHighlighter,
  loadShikiHighlighterCore,
  normalizeShikiLanguage,
  resolvedShikiLanguages,
  setShikiCoreEngine,
  SHIKI_THEMES,
  type ShikiHighlighterCore,
  type ShikiLanguageLoader,
  type ShikiLanguageRegistration,
} from './core.js';

// The two one-time diagnostics these failure paths may raise; any other warning still reaches the console.
const LAZY_SOURCE_KEY = 'lyra-shiki-lazy-language-source-failed';
const FINE_GRAINED_KEY = 'lyra-fine-grained-shiki-highlighter-unavailable';

const LAZY_WARNING =
  'Lyra syntax highlighting could not load a lazy `languages` grammar loader. That language renders as plain text.';
const CORE_WARNING =
  'Lyra syntax highlighting failed to build a fine-grained shiki highlighter from the supplied grammars. Code is rendered as plain text.';

let grammarSequence = 0;
function uniqueGrammar(): ShikiLanguageRegistration {
  const name = `lyra-internal-shiki-${++grammarSequence}`;
  return { name, scopeName: `source.${name}`, patterns: [{ match: 'alpha', name: 'keyword.control' }] };
}

function deepFrozen<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFrozen(child);
    Object.freeze(value);
  }
  return value;
}

function recordingCore(failLoads = 0): ShikiHighlighterCore & { loads: unknown[] } {
  const loads: unknown[] = [];
  return {
    loads,
    codeToHtml: () => '',
    getLoadedLanguages: () => [],
    async loadLanguage(grammar) {
      loads.push(grammar);
      if (loads.length <= failLoads) throw new Error('grammar rejected');
    },
  };
}

function dispose(core: ShikiHighlighterCore | null): void {
  (core as (ShikiHighlighterCore & { dispose?: () => void }) | null)?.dispose?.();
}

afterEach(() => {
  __resetShikiCoreEngineForTesting();
  __setShikiHighlighterCoreLoaderForTesting(undefined);
});

// Runs first, because the page keeps the engine that it built.
it('highlights every token where WebKit prefers ES2018 patterns, with a grammar that needs newer syntax', async () => {
  const supports = CSS.supports;
  CSS.supports = ((...args: [string, string]) => args[0] === '-webkit-backdrop-filter' || (Reflect.apply(supports, CSS, args) as boolean)) as typeof CSS.supports;
  let core: ShikiHighlighterCore | null = null;
  try {
    const grammar = { ...uniqueGrammar(), patterns: [
      { match: 'alpha', name: 'keyword.control' },
      { match: '[\\p{L}&&[^b]]+', name: 'string.quoted' },
    ] };
    core = await loadShikiHighlighterCore({ sample: [grammar] as never });
    const markup = core!.codeToHtml('alpha 12 zed', { lang: grammar.name, themes: SHIKI_THEMES } as never);
    const shown = new DOMParser().parseFromString(markup, 'text/html');
    expect(shown.body.textContent!.trim()).to.equal('alpha 12 zed');
    const colors = new Map([...shown.querySelectorAll<HTMLElement>('.line > span')].map((span) => [span.textContent!.trim(), span.getAttribute('style')]));
    expect([...colors.keys()]).to.deep.equal(['alpha', '12', 'zed']);
    for (const [text, style] of colors) expect(style, text).to.match(/color|--shiki/);
    expect(colors.get('alpha')).to.not.equal(colors.get('12'));
    expect(colors.get('zed')).to.not.equal(colors.get('12'));
  } finally {
    CSS.supports = supports;
    dispose(core);
  }
});

describe('ensureShikiLanguageLoaded', () => {
  it('shares one attempt, evicts a rejected loader and retries on the next request', async () => {
    const core = recordingCore();
    const grammar = uniqueGrammar();
    let attempts = 0;
    const loader: ShikiLanguageLoader = () => ++attempts === 1
      ? Promise.reject(new Error('chunk unavailable'))
      : Promise.resolve({ default: grammar });
    const warnings = await captureDevWarnings(async () => {
      const first = ensureShikiLanguageLoaded(core, 'demo', loader);
      expect(ensureShikiLanguageLoaded(core, 'demo', loader) === first, 'concurrent requests share the attempt').to.equal(true);
      expect(await first).to.equal(false);
      expect(await ensureShikiLanguageLoaded(core, 'demo', loader)).to.equal(true);
      expect(await ensureShikiLanguageLoaded(core, 'demo', loader)).to.equal(true);
    });
    expect(attempts, 'the success is cached; only the failure is retried').to.equal(2);
    expect(core.loads.length).to.equal(1);
    expect(core.loads[0] === grammar).to.equal(true);
    expect(warnings).to.deep.equal([LAZY_WARNING]);
  });

  it('retries a grammar the core rejected, and keeps keys and cores independent', async () => {
    const core = recordingCore(1);
    const other = recordingCore();
    const grammar = uniqueGrammar();
    const loader: ShikiLanguageLoader = () => Promise.resolve([grammar]);
    await captureDevWarnings(async () => {
      expect(await ensureShikiLanguageLoaded(core, 'demo', loader)).to.equal(false);
      expect(await ensureShikiLanguageLoaded(core, 'demo', loader)).to.equal(true);
      expect(await ensureShikiLanguageLoaded(other, 'demo', loader)).to.equal(true);
      expect(await ensureShikiLanguageLoaded(core, 'alias', loader)).to.equal(true);
    }, [LAZY_SOURCE_KEY, FINE_GRAINED_KEY]);
    expect(core.loads.length).to.equal(3);
    expect(other.loads.length).to.equal(1);
  });

  it('resolves a concrete grammar without loading anything', async () => {
    const core = recordingCore();
    expect(await ensureShikiLanguageLoaded(core, 'demo', uniqueGrammar())).to.equal(true);
    expect(core.loads.length).to.equal(0);
  });

  it('aliases a lazily loaded grammar under its requested key in a built core', async function () {
    this.timeout(60_000);
    const core = await loadShikiHighlighterCore({});
    expect(core).to.not.equal(null);
    try {
      const grammar = uniqueGrammar();
      expect(await ensureShikiLanguageLoaded(core!, 'custom-key', () => Promise.resolve(grammar))).to.equal(true);
      expect(core!.codeToHtml('alpha', { lang: 'custom-key', themes: SHIKI_THEMES })).to.match(/<span style="[^"]*">alpha<\/span>/);
    } finally {
      dispose(core);
    }
  });

  it('gives a later alias to the setter of Shiki 4.7, or to the table an older version reads', async () => {
    const registry = (window as unknown as Record<symbol, { coreLangAliases: WeakMap<object, Record<string, string>> }>)[
      Symbol.for('@aceshooting/lyra-ui.shiki-core.v1')
    ]!;
    const given: string[][] = [];
    const current = Object.assign(recordingCore(), { setLangAlias: (...alias: string[]) => void given.push(alias) });
    const older = recordingCore();
    const grammar = uniqueGrammar();
    for (const core of [current, older]) {
      registry.coreLangAliases.set(core, {});
      expect(await ensureShikiLanguageLoaded(core, 'custom-key', () => Promise.resolve(grammar))).to.equal(true);
      expect(await ensureShikiLanguageLoaded(core, grammar.name, () => Promise.resolve(grammar))).to.equal(true);
    }
    expect(given).to.deep.equal([['custom-key', grammar.name]]);
    expect(registry.coreLangAliases.get(current)).to.deep.equal({});
    expect(registry.coreLangAliases.get(older)).to.deep.equal({ 'custom-key': grammar.name });
  });
});

describe('loadShikiHighlighterCore', () => {
  it('builds one core per languages identity, under an author key the grammar does not declare', async function () {
    this.timeout(60_000);
    const grammar = uniqueGrammar();
    const languages = { 'author-key': grammar };
    const pending = loadShikiHighlighterCore(languages);
    expect(loadShikiHighlighterCore(languages) === pending).to.equal(true);
    const core = await pending;
    try {
      expect(isShikiHighlighter(core)).to.equal(true);
      expect(core!.codeToHtml('alpha', { lang: 'author-key', themes: SHIKI_THEMES })).to.match(/<span style="[^"]*">alpha<\/span>/);
    } finally {
      dispose(core);
    }
  });

  it('reuses a core for an equal frozen grammar map but not for a different one', async function () {
    this.timeout(60_000);
    const grammar = deepFrozen(uniqueGrammar());
    const first = await loadShikiHighlighterCore(Object.freeze({ demo: grammar }));
    const equal = await loadShikiHighlighterCore(deepFrozen({ demo: structuredClone(grammar) }));
    const different = await loadShikiHighlighterCore(deepFrozen({ demo: uniqueGrammar() }));
    try {
      expect(first !== null && equal === first).to.equal(true);
      expect(different !== null && different !== first).to.equal(true);
    } finally {
      dispose(first);
      dispose(different);
    }
  });

  it('caches a pending recent-core hit synchronously and evicts it when the shared build fails', async function () {
    this.timeout(60_000);
    let attempts = 0;
    setShikiCoreEngine(() => {
      if (++attempts === 1) throw new Error('temporary engine failure');
      return createJavaScriptRegexEngine() as never;
    });
    const grammar = deepFrozen(uniqueGrammar());
    const firstMap = Object.freeze({ demo: grammar });
    const equalMap = deepFrozen({ demo: structuredClone(grammar) });
    let recovered: ShikiHighlighterCore | null = null;
    await captureDevWarnings(async () => {
      const pendingFirst = loadShikiHighlighterCore(firstMap);
      const pendingHit = loadShikiHighlighterCore(equalMap);
      const pendingRepeat = loadShikiHighlighterCore(equalMap);
      expect(pendingHit === pendingFirst).to.equal(true);
      expect(pendingRepeat === pendingFirst).to.equal(true);
      expect(await pendingHit).to.equal(null);
      recovered = await loadShikiHighlighterCore(equalMap);
    }, [LAZY_SOURCE_KEY, FINE_GRAINED_KEY]);
    try {
      expect(attempts).to.equal(2);
      expect(isShikiHighlighter(recovered)).to.equal(true);
    } finally {
      dispose(recovered);
    }
  });

  it('keeps identity-only reuse for frozen grammar data it cannot prove equal', async function () {
    this.timeout(120_000);
    class Opaque {}
    const nested = (depth: number): unknown => depth === 0 ? 'leaf' : { next: nested(depth - 1) };
    const variants: readonly [string, () => unknown, () => unknown][] = [
      ['a function value', () => () => undefined, () => () => undefined],
      ['a symbol value', () => Symbol('a'), () => Symbol('a')],
      ['a changed value type', () => 'one', () => 1],
      ['nesting past the depth limit', () => nested(40), () => nested(40)],
      ['a non-plain prototype', () => new Opaque(), () => new Opaque()],
      ['an array-like object against an array', () => Object.setPrototypeOf({}, Array.prototype), () => []],
    ];
    for (const [label, left, right] of variants) {
      const grammar = uniqueGrammar();
      const first = await loadShikiHighlighterCore(deepFrozen({ demo: { ...grammar, extra: right() } }));
      const second = await loadShikiHighlighterCore(deepFrozen({ demo: { ...grammar, extra: left() } }));
      try {
        expect(first !== null && second !== null && second !== first, label).to.equal(true);
      } finally {
        dispose(first);
        dispose(second);
      }
    }
  });

  it('skips an undefined languages entry while deriving aliases for its siblings', async function () {
    this.timeout(60_000);
    const grammar = uniqueGrammar();
    const core = await loadShikiHighlighterCore({ missing: undefined, 'sibling-key': grammar } as never);
    try {
      expect(core!.codeToHtml('alpha', { lang: 'sibling-key', themes: SHIKI_THEMES })).to.match(/<span style="[^"]*">alpha<\/span>/);
    } finally {
      dispose(core);
    }
  });

  it('retries a rejected engine and warns once', async function () {
    this.timeout(60_000);
    let calls = 0;
    setShikiCoreEngine(() => {
      if (++calls === 1) throw new Error('engine asset unavailable');
      return createJavaScriptRegexEngine() as never;
    });
    const languages = { json: jsonGrammar };
    let core: ShikiHighlighterCore | null = null;
    const warnings = await captureDevWarnings(async () => {
      expect(await loadShikiHighlighterCore(languages)).to.equal(null);
      core = await loadShikiHighlighterCore(languages);
    });
    try {
      expect(isShikiHighlighter(core)).to.equal(true);
      expect(calls).to.equal(2);
      expect(warnings).to.deep.equal([CORE_WARNING]);
    } finally {
      dispose(core);
    }
  });

  it('routes every request through an installed test loader', async () => {
    const core = recordingCore();
    const seen: unknown[] = [];
    __setShikiHighlighterCoreLoaderForTesting(async (languages) => { seen.push(languages); return core; });
    const languages = { json: jsonGrammar };
    expect(await loadShikiHighlighterCore(languages) === core).to.equal(true);
    expect(seen.length === 1 && seen[0] === languages).to.equal(true);
  });

  it('accepts only the javascript preset or a factory', () => {
    expect(() => setShikiCoreEngine('oniguruma' as never)).to.throw(TypeError);
    expect(() => setShikiCoreEngine('javascript')).to.not.throw();
  });
});

describe('peer-neutral helpers', () => {
  it('normalizes filename-style language ids and narrows highlighter candidates', () => {
    expect(normalizeShikiLanguage('  .TSX ')).to.equal('tsx');
    expect(isShikiHighlighter(recordingCore())).to.equal(true);
    expect(isShikiHighlighter(Object.assign(() => undefined, recordingCore()))).to.equal(true);
    expect(isShikiHighlighter({ codeToHtml: () => '' })).to.equal(false);
    expect(isShikiHighlighter(null)).to.equal(false);
    expect(isShikiHighlighter('highlighter')).to.equal(false);
  });

  it('keeps a loader-free map and memoizes the concrete subset of one with loaders', () => {
    const concrete = { json: jsonGrammar };
    expect(resolvedShikiLanguages(concrete) === concrete).to.equal(true);
    const grammar = uniqueGrammar();
    const mixed = { json: jsonGrammar, lazy: () => Promise.resolve(grammar), missing: undefined } as never;
    const subset = resolvedShikiLanguages(mixed);
    expect(Object.keys(subset)).to.deep.equal(['json']);
    expect(Object.isFrozen(subset)).to.equal(false);
    expect(resolvedShikiLanguages(mixed) === subset).to.equal(true);

    const frozenMixed = Object.freeze({ json: jsonGrammar, lazy: () => Promise.resolve(grammar) });
    const frozenSubset = resolvedShikiLanguages(frozenMixed);
    expect(Object.keys(frozenSubset)).to.deep.equal(['json']);
    expect(Object.isFrozen(frozenSubset)).to.equal(true);

    const hostile = new Proxy({ json: jsonGrammar, lazy: () => Promise.resolve(grammar) }, {
      isExtensible() {
        throw new TypeError('blocked');
      },
    });
    const fallbackSubset = resolvedShikiLanguages(hostile);
    expect(Object.keys(fallbackSubset)).to.deep.equal(['json']);
    expect(Object.isFrozen(fallbackSubset)).to.equal(false);
  });

  it('does not share cores across distinct frozen maps with lazy loaders or after lazy mutation', async function () {
    this.timeout(60_000);
    const grammar = deepFrozen(uniqueGrammar());
    let firstCalls = 0;
    let secondCalls = 0;
    const firstMap = Object.freeze({ lazy: () => { firstCalls += 1; return Promise.resolve(grammar); } });
    const secondMap = Object.freeze({ lazy: () => { secondCalls += 1; return Promise.resolve(grammar); } });
    const firstCore = await loadShikiHighlighterCore(resolvedShikiLanguages(firstMap));
    const secondCore = await loadShikiHighlighterCore(resolvedShikiLanguages(secondMap));
    const directFrozen = await loadShikiHighlighterCore(Object.freeze({}));
    let afterMutation: ShikiHighlighterCore | null = null;
    try {
      expect(firstCore !== null && secondCore !== null && secondCore !== firstCore).to.equal(true);
      expect(await ensureShikiLanguageLoaded(firstCore!, 'lazy', firstMap.lazy)).to.equal(true);
      expect(await ensureShikiLanguageLoaded(secondCore!, 'lazy', secondMap.lazy)).to.equal(true);
      expect(firstCalls).to.equal(1);
      expect(secondCalls).to.equal(1);
      expect(directFrozen).to.not.equal(null);
      expect(await ensureShikiLanguageLoaded(directFrozen!, 'lazy', () => Promise.resolve(grammar))).to.equal(true);
      afterMutation = await loadShikiHighlighterCore(Object.freeze({}));
      expect(afterMutation !== null && afterMutation !== directFrozen).to.equal(true);
    } finally {
      dispose(firstCore);
      dispose(secondCore);
      dispose(directFrozen);
      dispose(afterMutation);
    }
  });

  it('uses null-prototype maps for resolvedShikiLanguages and langAlias so Object.prototype keys never collide', async function () {
    this.timeout(60_000);
    const grammar = uniqueGrammar();
    const protoKey = '__proto__';
    const mixed = Object.create(null) as Record<string, ShikiLanguageRegistration | ShikiLanguageLoader>;
    mixed[protoKey] = grammar;
    mixed['toString'] = grammar;
    mixed['constructor'] = grammar;
    mixed['lazy'] = () => Promise.resolve(grammar);

    const subset = resolvedShikiLanguages(mixed);
    expect(Object.getPrototypeOf(subset)).to.equal(null);
    expect(Object.keys(subset).sort()).to.deep.equal(['__proto__', 'constructor', 'toString']);
    expect(subset[protoKey] === grammar).to.equal(true);

    const core = await loadShikiHighlighterCore(subset);
    const emptyCore = await loadShikiHighlighterCore({});
    try {
      expect(core).to.not.equal(null);
      for (const key of [protoKey, 'toString', 'constructor']) {
        expect(core!.codeToHtml('alpha', { lang: key, themes: SHIKI_THEMES }), key)
          .to.match(/<span style="[^"]*">alpha<\/span>/);
      }
      expect(emptyCore).to.not.equal(null);
      // Not `__proto__` here: a later alias goes through Shiki's own setter, a plain assignment that ignores that name.
      for (const key of ['toString', 'constructor']) {
        expect(await ensureShikiLanguageLoaded(emptyCore!, key, () => Promise.resolve(grammar))).to.equal(true);
        expect(emptyCore!.codeToHtml('alpha', { lang: key, themes: SHIKI_THEMES }), `late ${key}`)
          .to.match(/<span style="[^"]*">alpha<\/span>/);
      }
    } finally {
      dispose(core);
      dispose(emptyCore);
    }
  });

  it('shares companion WeakMaps across compatible module copies and lazy-initializes a legacy v1 registry', async function () {
    this.timeout(60_000);
    const other = (await import(new URL('./core.ts?other-copy', import.meta.url).href)) as typeof import('./core.js');
    const grammar = deepFrozen(uniqueGrammar());
    const mixed = Object.freeze({ lazy: () => Promise.resolve(grammar) });
    expect(other.resolvedShikiLanguages(mixed) === resolvedShikiLanguages(mixed)).to.equal(true);

    const core = recordingCore();
    let loads = 0;
    const loader: ShikiLanguageLoader = () => {
      loads += 1;
      return Promise.resolve(grammar);
    };
    const first = ensureShikiLanguageLoaded(core, 'shared-key', loader);
    const second = other.ensureShikiLanguageLoaded(core, 'shared-key', loader);
    expect(first === second).to.equal(true);
    expect(await first).to.equal(true);
    expect(loads).to.equal(1);

    // A seed of its own: an empty map equals one an earlier test used, and the recent-core cache could
    // still return that test's disposed core until garbage collection clears it.
    const seed = deepFrozen(uniqueGrammar());
    const directFrozen = await loadShikiHighlighterCore(Object.freeze({ seed }));
    let afterCrossCopyMutation: ShikiHighlighterCore | null = null;
    try {
      expect(directFrozen).to.not.equal(null);
      expect(await other.ensureShikiLanguageLoaded(directFrozen!, 'lazy', () => Promise.resolve(grammar))).to.equal(true);
      afterCrossCopyMutation = await loadShikiHighlighterCore(Object.freeze({ seed }));
      expect(afterCrossCopyMutation !== null && afterCrossCopyMutation !== directFrozen).to.equal(true);
    } finally {
      dispose(directFrozen);
      dispose(afterCrossCopyMutation);
    }

    // Simulate a pre-existing v1 registry created without the four companion fields.
    const registryKey = Symbol.for('@aceshooting/lyra-ui.shiki-core.v1');
    const view = window as unknown as Record<symbol, Record<string, unknown> | undefined>;
    const previous = view[registryKey];
    view[registryKey] = {
      engineFactory: () => createJavaScriptRegexEngine(),
      highlighterCores: new WeakMap(),
      recentHighlighterCores: [],
      coreLangAliases: new WeakMap(),
      highlighterCoreLoaderForTesting: undefined,
    };
    try {
      const legacy = (await import(new URL('./core.ts?legacy-v1-registry', import.meta.url).href)) as typeof import('./core.js');
      const legacyMixed = { lazy: () => Promise.resolve(grammar) };
      const derived = legacy.resolvedShikiLanguages(legacyMixed);
      expect(legacy.resolvedShikiLanguages(legacyMixed) === derived).to.equal(true);
      const legacyCore = recordingCore();
      expect(await legacy.ensureShikiLanguageLoaded(legacyCore, 'k', () => Promise.resolve(grammar))).to.equal(true);
      expect(view[registryKey]!['recentCorePromises'] instanceof WeakMap).to.equal(true);
      expect(view[registryKey]!['loaderDerivedLanguageMaps'] instanceof WeakSet).to.equal(true);
      expect(view[registryKey]!['resolvedLanguagesCache'] instanceof WeakMap).to.equal(true);
      expect(view[registryKey]!['loadedLanguageSources'] instanceof WeakMap).to.equal(true);
    } finally {
      view[registryKey] = previous;
    }
  });
});
