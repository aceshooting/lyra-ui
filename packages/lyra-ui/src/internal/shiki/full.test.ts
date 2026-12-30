import { expect } from '@open-wc/testing';
import { __setShikiModuleLoaderForTesting, loadShikiHighlighter, loadShikiLanguage } from './full.js';
import { GREYCAT_LANGUAGE } from './greycat-language.js';
import {
  SHIKI_THEMES,
  __resetShikiCoreEngineForTesting,
  setShikiCoreEngine,
  type ShikiHighlighter,
  type ShikiLanguageInput,
  type ShikiTokenHighlighter,
} from './core.js';

it('loads a normalized bundled language without a custom language map', async () => {
  const loaded: unknown[] = [];
  const highlighter: ShikiHighlighter = {
    codeToHtml: () => '',
    getLoadedLanguages: () => [],
    async loadLanguage(language) { loaded.push(language); },
  };
  expect(await loadShikiLanguage(highlighter, ' .JSON ')).to.equal(true);
  expect(loaded).to.deep.equal(['json']);
});

it('lazy-loads the built-in GreyCat grammar for both gcl and greycat aliases', async () => {
  const loaded: unknown[] = [];
  const loadedNames = new Set<string>();
  const highlighter: ShikiHighlighter = {
    codeToHtml: () => '',
    getLoadedLanguages: () => [...loadedNames],
    async loadLanguage(language) {
      loaded.push(language);
      loadedNames.add('gcl');
      loadedNames.add('greycat');
    },
  };
  expect(await loadShikiLanguage(highlighter, 'GreyCat')).to.equal(true);
  expect(loaded).to.deep.equal([GREYCAT_LANGUAGE]);
  expect(await loadShikiLanguage(highlighter, 'gcl')).to.equal(true);
  expect(loaded).to.have.lengthOf(1);
});

it('prefers an explicit custom language override over the built-in GreyCat grammar', async () => {
  const loaded: unknown[] = [];
  const override: ShikiLanguageInput = { name: 'gcl', scopeName: 'source.custom-gcl', patterns: [] };
  const highlighter: ShikiHighlighter = {
    codeToHtml: () => '',
    getLoadedLanguages: () => [],
    async loadLanguage(language) { loaded.push(language); },
  };
  expect(await loadShikiLanguage(highlighter, 'gcl', { gcl: override })).to.equal(true);
  expect(loaded).to.deep.equal([override]);
});

describe('regex engine of the full highlighter', () => {
  const noEngine = () => Promise.reject(new Error('engine module missing'));
  const plain = (name: string, load = async () => {}): ShikiHighlighter => ({
    codeToHtml: () => name,
    getLoadedLanguages: () => [],
    loadLanguage: load,
  });

  afterEach(() => {
    __resetShikiCoreEngineForTesting();
    __setShikiModuleLoaderForTesting(undefined);
  });

  it('passes the selected engine to Shiki, and none when it cannot load', async () => {
    const custom = { createScanner: () => ({}), createString: () => ({}) };
    for (const [select, expected] of [
      [() => {}, 'other'],
      [() => setShikiCoreEngine(() => custom), 'custom'],
      [() => setShikiCoreEngine(noEngine), 'none'],
    ] as const) {
      let options: Record<string, unknown> = {};
      select();
      __setShikiModuleLoaderForTesting(async () => ({
        createHighlighter: async (given: Record<string, unknown>) => { options = given; return plain('shared'); },
      }));
      expect(await loadShikiHighlighter() === null).to.equal(false);
      expect(!('engine' in options) ? 'none' : options['engine'] === custom ? 'custom' : 'other').to.equal(expected);
      if (expected === 'other') expect(typeof (options['engine'] as typeof custom).createScanner).to.equal('function');
    }
  });

  it('shares one highlighter with the default engine between the languages that need it', async () => {
    const engines: boolean[] = [];
    let failures = 1;
    let disposed = 0;
    __setShikiModuleLoaderForTesting(async () => ({
      createHighlighter: async (options: object) => {
        engines.push('engine' in options);
        const load = async () => { if (failures-- > 0) throw new Error(); };
        return engines.length === 1 ? plain('shared') : { ...plain('own', load), dispose: () => { disposed++; } };
      },
    }));
    const hl = (await loadShikiHighlighter())!;
    expect(await loadShikiLanguage(hl, 'bash')).to.equal(true);
    expect(engines).to.deep.equal([true]);
    expect(await loadShikiLanguage(hl, 'verse')).to.equal(false);
    expect(disposed, 'a highlighter nobody uses is released').to.equal(1);
    expect(hl.codeToHtml('', { lang: 'verse' })).to.equal('shared');
    failures = 1;
    expect(await Promise.all(['agda', 'verse', 'Verse'].map((lang) => loadShikiLanguage(hl, lang)))).to.deep.equal([false, true, true]);
    expect(await loadShikiLanguage(hl, 'agda')).to.equal(true);
    expect(engines).to.deep.equal([true, false, false]);
    expect(disposed, 'a highlighter in use stays').to.equal(1);
    expect(hl.getLoadedLanguages()).to.deep.equal(['verse', 'agda']);
    expect(['verse', 'agda', 'bash'].map((lang) => hl.codeToHtml('', { lang }))).to.deep.equal(['own', 'own', 'shared']);
  });

  it('delegates codeToTokens and getLanguage for default-engine languages when supported', async () => {
    let index = 0;
    const withTokens = (name: string): ShikiTokenHighlighter => ({
      codeToHtml: () => name,
      codeToTokens: () => ({ tokens: [[{ content: name, offset: 0 }]] }),
      getLanguage: () => ({
        tokenizeLine: () => ({ tokens: [{ startIndex: 0, endIndex: name.length, scopes: [name] }], ruleStack: null }),
      }),
      getLoadedLanguages: () => [],
      loadLanguage: async () => undefined,
    });
    __setShikiModuleLoaderForTesting(async () => ({
      createHighlighter: async () => (++index === 1 ? withTokens('shared') : withTokens('own')),
    }));
    const hl: ShikiTokenHighlighter = (await loadShikiHighlighter())!;
    expect(await loadShikiLanguage(hl, 'verse')).to.equal(true);
    expect(['verse', 'bash'].map((lang) => hl.codeToTokens!('', { lang }).tokens[0]![0]!.content)).to.deep.equal(['own', 'shared']);
    expect(['verse', 'bash'].map((lang) => hl.getLanguage!(lang).tokenizeLine('x', null).tokens[0]!.scopes[0])).to.deep.equal(['own', 'shared']);
  });

  it("runs every language with the application's own engine", async () => {
    let created = 0;
    setShikiCoreEngine(() => ({ createScanner: () => ({}), createString: () => ({}) }));
    __setShikiModuleLoaderForTesting(async () => ({ createHighlighter: async () => { created++; return plain('custom'); } }));
    const hl = (await loadShikiHighlighter())!;
    expect(await Promise.all(['agda', 'verse'].map((lang) => loadShikiLanguage(hl, lang)))).to.deep.equal([true, true]);
    expect(created).to.equal(1);
    expect(hl.codeToHtml('', { lang: 'verse' })).to.equal('custom');
  });

  it('colours code as the default engine of Shiki does', async function () {
    this.timeout(120_000);
    const samples = {
      bash: 'log() { echo "[$(date)] ${1:-none} ${2##*/}" >&2; } # note\ncat <<EOF | sort > out\nname=${NAME}\nEOF\nif [[ -f $x ]]; then echo \'a\'; fi',
      agda: 'data ℕ : Set where\n  zero : ℕ\n  suc : ℕ → ℕ',
      verse: 'Add(X:int, Y:int):int = X + Y\n# note',
    };
    const render = async () => {
      const hl = (await loadShikiHighlighter())!;
      const markup: string[] = [];
      for (const [lang, code] of Object.entries(samples)) {
        expect(await loadShikiLanguage(hl, lang), lang).to.equal(true);
        markup.push(hl.codeToHtml(code, { lang, themes: SHIKI_THEMES }));
      }
      return markup;
    };
    __setShikiModuleLoaderForTesting(undefined);
    const actual = await render();
    setShikiCoreEngine(noEngine);
    __setShikiModuleLoaderForTesting(undefined);
    expect(actual).to.deep.equal(await render());
    expect(actual[2]).to.include('#6F42C1');
  });
});
