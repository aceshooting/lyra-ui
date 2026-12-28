import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../lr-code-block.js';
import '../../lr-code-block-core.js';
import type { LyraCodeBlock } from '../../lr-code-block.js';
import type { LyraCodeBlockCore } from '../../lr-code-block-core.js';
import { loadShikiHighlighter } from './code-loader.js';
import { loadShikiHighlighterCore } from '../../../internal/shiki/core.js';
import {
  getCodeGrammar,
  registerCodeGrammar,
  subscribeCodeGrammars,
  unregisterCodeGrammar,
  withRegisteredCodeGrammars,
} from './code-grammar-registry.js';
import { registerCodeGrammar as rootRegister } from '../../../lyra.js';

const NAMES = ['zz-reg', 'zz-alias', 'zz-late', 'zz-own', 'zz-fail', 'zz-moved'];
const highlighted = (el: Element) => el.shadowRoot!.querySelector('.shiki') !== null;
// The full block may first build the shared ~200-language highlighter, which is slow when the
// whole suite saturates the machine.
const SLOW = { timeout: 15000 };

// The default highlighter and the grammar-map engine are large optional-peer module graphs whose
// first load alone can outlast a test's budget on a saturated runner. Load both once up front so
// each test times only the element's own behavior; every element still requests its own.
before(async function () {
  this.timeout(120_000);
  await Promise.all([loadShikiHighlighter(), loadShikiHighlighterCore({ json: jsonGrammar })]);
});

const cleanup = () => NAMES.forEach(unregisterCodeGrammar);

describe('code grammar registry', () => {
  afterEach(cleanup);

  it('is exported from the root barrel', () => {
    expect(rootRegister).to.equal(registerCodeGrammar);
  });

  it('validates names, aliases and sources without registering anything', () => {
    expect(() => registerCodeGrammar('', jsonGrammar)).to.throw(TypeError);
    expect(() => registerCodeGrammar('bad name!', jsonGrammar)).to.throw(TypeError);
    expect(() => registerCodeGrammar('x'.repeat(65), jsonGrammar)).to.throw(TypeError);
    expect(() => registerCodeGrammar(5 as unknown as string, jsonGrammar)).to.throw(TypeError);
    expect(() => registerCodeGrammar('zz-reg', null as never)).to.throw(TypeError);
    expect(() => registerCodeGrammar('zz-reg', 'json' as never)).to.throw(TypeError);
    expect(() => registerCodeGrammar('zz-reg', jsonGrammar, { aliases: 'a' as never })).to.throw(TypeError);
    expect(() => registerCodeGrammar('zz-reg', jsonGrammar, { aliases: ['ok', '!'] })).to.throw(TypeError);
    expect(() => registerCodeGrammar('zz-reg', jsonGrammar, { aliases: Array(40).fill('a') })).to.throw(TypeError);
    expect(getCodeGrammar('zz-reg')).to.equal(undefined);
    expect(getCodeGrammar('ok')).to.equal(undefined);
  });

  it('registers names and aliases case-insensitively and removes them together', () => {
    registerCodeGrammar('ZZ-Reg', jsonGrammar, { aliases: ['zz-alias'] });
    expect(getCodeGrammar('zz-reg')).to.equal(jsonGrammar);
    expect(getCodeGrammar('.ZZ-ALIAS')).to.equal(jsonGrammar);
    unregisterCodeGrammar('zz-reg');
    expect(getCodeGrammar('zz-reg')).to.equal(undefined);
    expect(getCodeGrammar('zz-alias')).to.equal(undefined);
    unregisterCodeGrammar('never-registered');
  });

  it('removes expired aliases on replacement without deleting an alias claimed by another grammar', () => {
    const loader = async () => jsonGrammar;
    registerCodeGrammar('zz-reg', jsonGrammar, { aliases: ['zz-alias', 'zz-own'] });
    registerCodeGrammar('zz-moved', loader, { aliases: ['zz-own'] });
    registerCodeGrammar('ZZ-Reg', loader);
    expect(getCodeGrammar('zz-reg')).to.equal(loader);
    expect(getCodeGrammar('zz-alias')).to.equal(undefined);
    expect(getCodeGrammar('zz-own')).to.equal(loader);
    unregisterCodeGrammar('zz-reg');
    expect(getCodeGrammar('zz-own')).to.equal(loader);
    unregisterCodeGrammar('zz-moved');
    expect(getCodeGrammar('zz-own')).to.equal(undefined);
  });

  it('uses own enumerable grammar values without evaluating accessors', () => {
    const loader = async () => jsonGrammar;
    registerCodeGrammar('zz-reg', loader);
    registerCodeGrammar('zz-alias', loader);
    const own = {
      'ZZ-Reg': jsonGrammar,
      get 'zz-alias'(): typeof jsonGrammar { throw new Error('Accessors must not run'); },
    };
    Object.defineProperty(own, 'zz-own', { value: jsonGrammar });
    const merged = withRegisteredCodeGrammars(own)!;
    expect(merged['zz-reg']).to.equal(jsonGrammar);
    expect(merged['zz-alias']).to.equal(loader);
    expect(Object.hasOwn(merged, 'zz-own')).to.equal(false);
    expect(withRegisteredCodeGrammars({ 'ZZ-Reg': jsonGrammar, 'zz-reg': loader })?.['zz-reg']).to.equal(loader);
  });


  it('updates a connected code block even if an earlier grammar subscriber throws', async () => {
    const stop = subscribeCodeGrammars(() => { throw new Error('Unrelated subscriber failure'); });
    try {
      const el = await fixture<LyraCodeBlockCore>(html`
        <lr-code-block-core language="zz-reg" code='{"answer":42}'></lr-code-block-core>
      `);
      expect(highlighted(el)).to.equal(false);
      const warnings = await captureDevWarnings(() => registerCodeGrammar('zz-reg', jsonGrammar));
      expect(warnings).to.deep.equal(['<lr-code-block> ignored a throwing code grammar listener.']);
      await waitUntil(() => highlighted(el), 'the connected subscriber still highlights', SLOW);
    } finally { stop(); }
  });

  it('uses the registry when a local map cannot enumerate or inspect its entries', async () => {
    registerCodeGrammar('zz-reg', jsonGrammar);
    const ownKeysUnavailable = new Proxy({}, { ownKeys() { throw new Error('Cannot list grammar keys'); } });
    const descriptorUnavailable = new Proxy({ 'zz-reg': jsonGrammar }, {
      getOwnPropertyDescriptor() { throw new Error('Cannot inspect local grammar'); },
    });
    for (const languages of [ownKeysUnavailable, descriptorUnavailable]) {
      const el = await fixture<LyraCodeBlockCore>(html`
        <lr-code-block-core .languages=${languages} language="zz-reg" code='{"answer":42}'></lr-code-block-core>
      `);
      await waitUntil(() => highlighted(el), 'registry grammar survives inaccessible local map', SLOW);
    }
  });

  it('keeps a stable merged map per registry version and lets element entries win', () => {
    const own = { 'zz-own': jsonGrammar };
    expect(withRegisteredCodeGrammars(own)).to.equal(own);
    registerCodeGrammar('zz-reg', jsonGrammar);
    const merged = withRegisteredCodeGrammars(own)!;
    expect(withRegisteredCodeGrammars(own)).to.equal(merged);
    expect(Object.keys(merged)).to.include.members(['zz-reg', 'zz-own']);
    const loader = async () => jsonGrammar;
    registerCodeGrammar('zz-own', loader);
    expect(withRegisteredCodeGrammars(own)!['zz-own']).to.equal(jsonGrammar);
    expect(withRegisteredCodeGrammars(undefined)!['zz-own']).to.equal(loader);
  });
});

for (const tag of ['lr-code-block', 'lr-code-block-core'] as const) {
  describe(`${tag} with the code grammar registry`, function () {
    // Matches the SLOW waits below; a test may wait on highlighting twice.
    this.timeout(40_000);
    afterEach(cleanup);
    const make = (language: string, extra: Record<string, unknown> = {}) => {
      const el = document.createElement(tag) as LyraCodeBlock | LyraCodeBlockCore;
      el.setAttribute('language', language);
      Object.assign(el, { code: '{"a": 1}' }, extra);
      document.body.append(el);
      return el;
    };

    it('highlights a registered grammar and a registered alias', async () => {
      registerCodeGrammar('zz-reg', jsonGrammar, { aliases: ['zz-alias'] });
      const a = make('zz-reg');
      const b = make('ZZ-Alias');
      try {
        await waitUntil(() => highlighted(a) && highlighted(b), 'registered grammars highlight', SLOW);
      } finally {
        a.remove();
        b.remove();
      }
    });

    it('accepts a lazy loader', async () => {
      let calls = 0;
      registerCodeGrammar('zz-reg', async () => { calls += 1; return { default: jsonGrammar }; });
      const el = make('zz-reg');
      try {
        await waitUntil(() => highlighted(el), undefined, SLOW);
        expect(calls).to.be.greaterThan(0);
      } finally {
        el.remove();
      }
    });

    it('re-highlights a rendered block when its language is registered late, then unregistered', async () => {
      const el = make('zz-late');
      try {
        await el.updateComplete;
        await new Promise((r) => setTimeout(r, 50));
        expect(highlighted(el)).to.equal(false);
        registerCodeGrammar('zz-late', jsonGrammar);
        await waitUntil(() => highlighted(el), 'late registration highlights', SLOW);
        unregisterCodeGrammar('zz-late');
        try {
          await waitUntil(
            () => !highlighted(el) && el.shadowRoot!.querySelector('[part="code"]') !== null,
            'unregister falls back to plain text',
            SLOW,
          );
        } catch (e) {
          throw new Error(String(e) + ' ' + el.shadowRoot!.innerHTML.replace(/\s+/g, ' ').slice(0, 900));
        }
        expect(el.shadowRoot!.querySelector('[part="code"]')!.textContent ?? '').to.contain('"a"');
      } finally {
        el.remove();
      }
    });

    it('prefers the element map over the registry for the same language', async () => {
      let registryCalls = 0;
      registerCodeGrammar('zz-own', async () => { registryCalls += 1; return jsonGrammar; });
      const el = make('zz-own', { languages: { 'zz-own': jsonGrammar } });
      try {
        await waitUntil(() => highlighted(el), undefined, SLOW);
        expect(registryCalls).to.equal(0);
      } finally {
        el.remove();
      }
    });

    it('fails closed to the plain-text fallback when the loader rejects', async () => {
      registerCodeGrammar('zz-fail', async () => { throw new Error('nope'); });
      // The loader failure is reported through a one-time console.warn by design; capture it.
      (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete(
        'lyra-shiki-lazy-language-source-failed',
      );
      const originalWarn = console.warn;
      const warnings: string[] = [];
      console.warn = (...args: unknown[]) => { warnings.push(String(args[0])); };
      const el = make('zz-fail');
      try {
        await waitUntil(() => el.matches(':state(error)'), 'error state set', SLOW);
        expect(highlighted(el)).to.equal(false);
        expect(el.shadowRoot!.querySelector('[part="code"]')!.textContent).to.contain('"a"');
        expect(warnings.join('\n')).to.include('could not load a lazy `languages` grammar loader');
      } finally {
        console.warn = originalWarn;
        el.remove();
      }
    });

    it('ignores registrations while disconnected and does not leak a subscription', async () => {
      const el = make('zz-moved');
      await el.updateComplete;
      el.remove();
      registerCodeGrammar('zz-moved', jsonGrammar);
      await new Promise((r) => setTimeout(r, 30));
      expect(highlighted(el)).to.equal(false);
      // Reconnecting picks the grammar up and resubscribes.
      document.body.append(el);
      try {
        await waitUntil(() => highlighted(el), 'reconnected block highlights', SLOW);
        unregisterCodeGrammar('zz-moved');
        await waitUntil(() => !highlighted(el), undefined, SLOW);
      } finally {
        el.remove();
      }
    });

    it('does not touch a block showing another language', async () => {
      const el = (await fixture(html`<lr-code-block-core language="zz-reg" code="x"></lr-code-block-core>`)) as LyraCodeBlockCore;
      const before = el.shadowRoot!.innerHTML;
      registerCodeGrammar('zz-alias', jsonGrammar);
      await el.updateComplete;
      expect(el.shadowRoot!.innerHTML).to.equal(before);
    });
  });
}

it('preserves cached merged map identity when unregistering an unknown language', () => {
  registerCodeGrammar('zz-reg', jsonGrammar);
  try {
    const elementMap = { own: jsonGrammar };
    const before = withRegisteredCodeGrammars(elementMap);
    unregisterCodeGrammar('zz-does-not-exist');
    const after = withRegisteredCodeGrammars(elementMap);
    expect(before === after).to.equal(true);
  } finally {
    unregisterCodeGrammar('zz-reg');
  }
});

for (const tag of ['lr-code-block', 'lr-code-block-core'] as const) {
  it(`${tag} highlights when an unrelated grammar is registered while its own loads`, async function () {
    this.timeout(20_000);
    let deliver: ((module: { default: typeof jsonGrammar }) => void) | undefined;
    const loader = () => new Promise<{ default: typeof jsonGrammar }>((resolve) => { deliver = resolve; });
    const el = document.createElement(tag);
    Object.assign(el, { code: '{"a": 1}', language: 'json', [tag === 'lr-code-block' ? 'languageLoaders' : 'languages']: { json: loader } });
    try {
      (await fixture<HTMLElement>(html`<div></div>`)).append(el);
      await waitUntil(() => deliver !== undefined, 'loader started', SLOW);
      registerCodeGrammar('zz-late', jsonGrammar);
      deliver!({ default: jsonGrammar });
      await waitUntil(() => highlighted(el), 'highlighted', SLOW);
      expect(el.getAttribute('aria-busy')).to.not.equal('true');
    } finally {
      cleanup();
    }
  });
}

for (const tag of ['lr-code-block', 'lr-code-block-core'] as const) {
  describe(`${tag} moved within one task`, function () {
    this.timeout(40_000);
    afterEach(cleanup);
    const place = async () => {
      const holder = await fixture<HTMLElement>(html`<div></div>`);
      const el = Object.assign(document.createElement(tag), { code: '{"a": 1}', language: 'zz-moved' });
      holder.append(el);
      return { holder, el };
    };

    it('loads a grammar that was replaced during the move, and drops one that was removed', async () => {
      let started = false;
      registerCodeGrammar('zz-moved', () => { started = true; return new Promise<never>(() => {}); });
      const { holder, el } = await place();
      await waitUntil(() => started, 'the first loader started', SLOW);
      el.remove();
      registerCodeGrammar('zz-moved', jsonGrammar);
      holder.append(el);
      await waitUntil(() => highlighted(el), 'the new grammar highlights', SLOW);
      el.remove();
      unregisterCodeGrammar('zz-moved');
      holder.append(el);
      await waitUntil(() => !highlighted(el) && el.matches(':state(error)'), 'plain text without a grammar', SLOW);
      expect(el.getAttribute('aria-busy')).to.not.equal('true');
    });

    it('loads a grammar that an ancestor replaces while it is moved', async () => {
      class GrammarOwner extends HTMLElement {
        left?: () => void;
        disconnectedCallback(): void { this.left?.(); }
      }
      if (!customElements.get('test-grammar-owner')) customElements.define('test-grammar-owner', GrammarOwner);
      let started = false;
      registerCodeGrammar('zz-moved', () => { started = true; return new Promise<never>(() => {}); });
      const { holder, el } = await place();
      const owner = document.createElement('test-grammar-owner') as GrammarOwner;
      holder.append(owner);
      owner.append(el);
      await waitUntil(() => started, 'the first loader started', SLOW);
      owner.left = () => registerCodeGrammar('zz-moved', jsonGrammar);
      owner.remove();
      holder.append(owner);
      await waitUntil(() => highlighted(el), 'the new grammar highlights', SLOW);
    });

    it('keeps its highlighted lines when nothing changed', async () => {
      registerCodeGrammar('zz-moved', jsonGrammar);
      const { holder, el } = await place();
      await waitUntil(() => highlighted(el), 'highlighted', SLOW);
      const painted = el.shadowRoot!.querySelector('.shiki');
      el.remove();
      registerCodeGrammar('zz-late', jsonGrammar);
      holder.append(el);
      await el.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(el.shadowRoot!.querySelector('.shiki') === painted).to.equal(true);
    });
  });
}
