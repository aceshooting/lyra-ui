import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { withClipboard } from '../../../../test/clipboard.js';
import '../../lr-diff-view.js';
import type { LyraDiffView } from './diff-view.class.js';
import type { ShikiHighlighterCore } from '../../../internal/shiki/core.js';

const part = (el: LyraDiffView, selector: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(selector)!;

describe('lr-diff-view boundaries', () => {
  it('handles virtual-list chunk load failures and then loads and virtualizes unified and split diffs with folds', async () => {
    // Runs before lr-virtual-list is defined in this page so ensureVirtualList() and getUpdateComplete() wait paths execute.
    const oldLines = Array.from({ length: 260 }, (_, i) => (i % 4 === 0 ? `old-${i}` : `same-${i}`));
    const newLines = Array.from({ length: 260 }, (_, i) => (i % 4 === 0 ? `new-${i}` : `same-${i}`));
    const makeFoldable = (count: number): { oldText: string; newText: string } => {
      const a = Array.from({ length: count }, (_, i) => `row-${i}`);
      const b = [...a];
      for (let i = 15; i < count - 15; i += 1) {
        if (i % 7 === 0) b[i] = `changed-${i}`;
      }
      b.splice(80, 1);
      b.splice(52, 0, 'inserted-extra-line');
      return { oldText: a.join('\n'), newText: b.join('\n') };
    };

    const failHost = await fixture<HTMLDivElement>(html`<div></div>`);
    const failing = document.createElement('lr-diff-view') as LyraDiffView;
    const originalLoader = Reflect.get(failing, 'loadVirtualList') as () => Promise<unknown>;
    Reflect.set(failing, 'loadVirtualList', () => Promise.reject(new Error('chunk offline')));
    failing.maxHeight = '160px';
    failing.oldText = oldLines.join('\n');
    failing.newText = newLines.join('\n');
    failHost.append(failing);
    await failing.updateComplete;
    expect(failing.shadowRoot!.querySelector('lr-virtual-list') === null, 'a list that cannot load is not left empty').to.equal(true);
    expect(failing.shadowRoot!.querySelectorAll('[part~="line"]').length).to.be.greaterThan(259);
    // Restoring loader lets ensureVirtualList() load and register the real lr-virtual-list element.
    Reflect.set(failing, 'loadVirtualList', originalLoader);
    failing.oldText = [...oldLines, 'extra-old'].join('\n');
    await failing.updateComplete;
    await waitUntil(() => Boolean(customElements.get('lr-virtual-list')), 'lr-virtual-list registers');
    await nextFrame();
    failing.remove();

    // Virtualized unified diff with leading, interior, and trailing folds, event isolation, highlight refresh, and indexOfKey remap.
    const folded = makeFoldable(360);
    const unified = await fixture<LyraDiffView>(html`
      <lr-diff-view
        max-height="160px"
        context-lines="10"
        .oldText=${folded.oldText}
        .newText=${folded.newText}
      ></lr-diff-view>
    `);
    await unified.updateComplete;
    await nextFrame();
    await nextFrame();
    // Tightening contextLines shifts existing measured op keys, exercising unified source.indexOfKey.
    unified.contextLines = 2;
    await unified.updateComplete;
    await nextFrame();
    const unifiedList = unified.shadowRoot!.querySelector<HTMLElement>('lr-virtual-list')!;
    expect(unifiedList !== null).to.equal(true);
    expect(unified.shadowRoot!.querySelectorAll('[part="line"][data-type="fold"]').length).to.be.greaterThan(0);

    // Internal virtual-list scroll/load-more events stay contained inside lr-diff-view.
    let leaked = 0;
    unified.addEventListener('lr-virtual-scroll', () => { leaked += 1; });
    unified.addEventListener('lr-load-more', () => { leaked += 1; });
    unifiedList.dispatchEvent(new CustomEvent('lr-virtual-scroll', { bubbles: true, composed: true }));
    unifiedList.dispatchEvent(new CustomEvent('lr-load-more', { bubbles: true, composed: true }));
    expect(leaked).to.equal(0);

    // Same source refresh (activeHighlightId change) schedules pendingVirtualRowRefresh.
    unified.highlights = [{ id: 'h1', anchor: { kind: 'line-range', start: 20 } }];
    unified.activeHighlightId = 'h1';
    await unified.updateComplete;
    await nextFrame();

    // Highlighted virtualized unified and split diffs hit highlightedOldLines/highlightedNewLines lookup in both renderers.
    const shortA = Array.from({ length: 220 }, (_, i) => `a${i}`).join('\n');
    const shortB = Array.from({ length: 220 }, (_, i) => (i === 5 ? 'b5' : `a${i}`)).join('\n');
    const fakeHl = {
      getLoadedLanguages: () => ['js'],
      loadLanguage: async () => {},
      codeToHtml: (code: string) =>
        `<pre><code>${code.split('\n').map((line) => `<span class="line"><span>${line}</span></span>`).join('\n')}</code></pre>`,
    } as unknown as ShikiHighlighterCore;
    const hlUnified = await fixture<LyraDiffView>(html`
      <lr-diff-view max-height="160px" language="js" .oldText=${shortA} .newText=${shortB}></lr-diff-view>
    `);
    Reflect.set(hlUnified, 'loadHighlighterCore', () => Promise.resolve(fakeHl));
    hlUnified.languages = { js: { name: 'js' } as never };
    await waitUntil(() => hlUnified.shadowRoot!.querySelectorAll('[part="line"] span').length > 0, 'virtual unified highlight');
    hlUnified.layout = 'split';
    await hlUnified.updateComplete;
    await nextFrame();
    expect(hlUnified.shadowRoot!.querySelectorAll('[part="line"] span').length).to.be.greaterThan(0);
    hlUnified.layout = 'unified';
    await hlUnified.updateComplete;
    // Collapsing below DIFF_VIRTUAL_THRESHOLD clears unifiedVirtualCache.
    hlUnified.contextLines = 1;
    await hlUnified.updateComplete;
    expect(hlUnified.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
    hlUnified.remove();

    // Virtualized unified diff with a large replaced block jumps straight to an add op whose remove partner is off-window.
    const blockOld = [
      ...Array.from({ length: 180 }, (_, i) => `head-${i}`),
      ...Array.from({ length: 30 }, (_, i) => `removed-${i} word`),
      ...Array.from({ length: 40 }, (_, i) => `tail-${i}`),
    ].join('\n');
    const blockNew = [
      ...Array.from({ length: 180 }, (_, i) => `head-${i}`),
      ...Array.from({ length: 30 }, (_, i) => `added-${i} word`),
      ...Array.from({ length: 40 }, (_, i) => `tail-${i}`),
    ].join('\n');
    const addFirst = await fixture<LyraDiffView>(html`
      <lr-diff-view max-height="120px" .oldText=${blockOld} .newText=${blockNew}></lr-diff-view>
    `);
    await addFirst.updateComplete;
    await nextFrame();
    expect(await addFirst.scrollToAnchor({ kind: 'line-range', start: 235 })).to.equal(true);
    addFirst.remove();

    // Hidden virtualized diff cannot resolve an unmounted off-window op element and returns false cleanly.
    const hiddenVirtual = await fixture<LyraDiffView>(html`
      <lr-diff-view style="display:none" max-height="160px" .oldText=${shortA} .newText=${shortB}></lr-diff-view>
    `);
    await hiddenVirtual.updateComplete;
    // A jump keeps trying for five seconds, in case the viewer is shown.
    Object.assign(hiddenVirtual, { anchorRetryIntervalMs: 10, anchorTimeoutMs: 100 });
    expect(await hiddenVirtual.scrollToAnchor({ kind: 'line-range', start: 200 })).to.equal(false);
    hiddenVirtual.remove();

    // Host height-bounded and max-block-size-bounded classes.
    const heightBounded = await fixture<LyraDiffView>(html`
      <lr-diff-view style="display:block;block-size:160px" .oldText=${oldLines.join('\n')} .newText=${newLines.join('\n')}></lr-diff-view>
    `);
    await heightBounded.updateComplete;
    expect(part(heightBounded, '[part="base"]').classList.contains('host-height-bounded')).to.equal(true);

    const maxBounded = await fixture<LyraDiffView>(html`
      <lr-diff-view style="display:block;max-block-size:160px" .oldText=${oldLines.join('\n')} .newText=${newLines.join('\n')}></lr-diff-view>
    `);
    await maxBounded.updateComplete;
    expect(part(maxBounded, '[part="base"]').classList.contains('host-max-bounded')).to.equal(true);

    // Virtualized split diff: mount unfolded so top sp:* rows are measured, then fold to shift keys and invoke split indexOfKey.
    const split = await fixture<LyraDiffView>(html`
      <lr-diff-view
        layout="split"
        max-height="160px"
        .oldText=${folded.oldText}
        .newText=${folded.newText}
      ></lr-diff-view>
    `);
    await split.updateComplete;
    await waitUntil(() => split.shadowRoot!.querySelectorAll('[part="line"]').length > 0, 'split virtual rows rendered');
    await new Promise((resolve) => setTimeout(resolve, 60));
    await nextFrame();
    await nextFrame();
    split.contextLines = 2;
    await split.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 60));
    await nextFrame();
    split.contextLines = 4;
    await split.updateComplete;
    await nextFrame();
    expect(split.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
    expect(split.shadowRoot!.querySelectorAll('[part="line"][data-type="fold"]').length).to.be.greaterThan(0);

    split.highlights = [{ id: 's1', anchor: { kind: 'line-range', start: 20 } }];
    split.activeHighlightId = 's1';
    await split.updateComplete;
    await nextFrame();

    expect(await split.search('changed-21')).to.be.greaterThan(0);
    split.clearSearch();
    await split.updateComplete;

    // Tight folding shrinks split rows below the virtualization threshold and clears the virtual cache.
    const sparseOld = Array.from({ length: 240 }, (_, i) => `line-${i}`);
    const sparseNew = [...sparseOld];
    sparseNew[120] = 'edited-120';
    split.contextLines = 1;
    split.oldText = sparseOld.join('\n');
    split.newText = sparseNew.join('\n');
    await split.updateComplete;
    expect(split.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
  });

  it('paints no highlight for an anchor of another kind and keeps resolving line ranges', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'a\nb'} .newText=${'a\nc'}
      .highlights=${[{ id: 'page', anchor: { kind: 'page', page: 1 } }, { id: 'line', anchor: { kind: 'line-range', start: 1 } }]}></lr-diff-view>`);
    expect(el.shadowRoot!.querySelectorAll('[part="line-highlight-action"]').length).to.equal(1);
    expect(await el.scrollToAnchor('line')).to.equal(true);
  });

  it('renders plain text when its grammars are an array rather than a map', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view language="json" .oldText=${'{"a":1}'} .newText=${'{"a":2}'}></lr-diff-view>`);
    Reflect.set(el, 'languages', [{ name: 'json' }]);
    await el.updateComplete;
    expect([...el.shadowRoot!.querySelectorAll('[part="line"]')].map(line => line.textContent?.trim()))
      .to.deep.equal(['- {"a":1}', '+ {"a":2}']);
    expect(el.shadowRoot!.querySelectorAll('[part="line"] span[style]').length).to.equal(0);
  });

  it('applies its height cap to the notice shown for an oversized diff', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view max-lines="2" max-height="48px" .oldText=${'a\nb\nc\nd'} .newText=${'a'}></lr-diff-view>`);
    expect(part(el, '[part="limit"]').textContent).to.equal('Diff is too large to display.');
    expect(part(el, '[part="base"]').style.getPropertyValue('--lr-diff-view-max-height')).to.equal('48px');
  });

  it('does not copy after copying was switched off in the same task', async () => {
    const written: string[] = [];
    await withClipboard({ writeText: async (text: string) => { written.push(text); } }, async () => {
      const el = await fixture<LyraDiffView>(html`<lr-diff-view copyable .oldText=${'a'} .newText=${'b'}></lr-diff-view>`);
      let copies = 0;
      el.addEventListener('lr-copy', () => { copies += 1; });
      const button = part(el, '[part="copy-button"]');
      button.click();
      await waitUntil(() => copies === 1, 'the enabled button did not copy');
      button.click();
      await waitUntil(() => copies === 2, 'the enabled button did not copy again');
      written.length = 0;
      el.copyable = false;
      button.click();
      await el.updateComplete;
      expect(written).to.deep.equal([]);
      expect(copies).to.equal(2);
    });
  });

  it('reports no matches for a search superseded by a newer one', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'alpha\nbeta'} .newText=${'alpha\nbeta\nalphabet'}></lr-diff-view>`);
    const superseded = el.search('beta');
    const current = el.search('alpha');
    expect(await superseded).to.equal(0);
    expect(await current).to.equal(2);
    expect(await el.search('beta')).to.equal(1);
    expect(part(el, '[data-active-match]').textContent).to.include('beta');
  });

  it('brings earlier and later matches of a capped split diff back into its block range', async () => {
    const lines = Array.from({ length: 40 }, (_, index) => (index === 3 ? 'x'.repeat(400) : `line ${index}${index === 1 || index === 38 ? ' needle' : ''}`));
    const el = await fixture<LyraDiffView>(html`<lr-diff-view layout="split" max-height="60px"
      .oldText=${lines.join('\n')} .newText=${[...lines.slice(0, -1), 'changed'].join('\n')}></lr-diff-view>`);
    const base = part(el, '[part="base"]');
    const inRange = (): boolean => {
      const match = el.shadowRoot!.querySelector('[data-active-match]')!.getBoundingClientRect();
      const port = base.getBoundingClientRect();
      return match.top >= port.top - 1 && match.bottom <= port.bottom + 1;
    };
    expect(await el.search('needle')).to.equal(2);
    expect(inRange()).to.equal(true);
    expect(await el.searchNext()).to.equal(true);
    expect(base.scrollTop).to.be.greaterThan(0);
    expect(inRange()).to.equal(true);
    const bottom = base.scrollTop;
    expect(await el.searchPrevious()).to.equal(true);
    expect(base.scrollTop).to.be.lessThan(bottom);
    expect(inRange()).to.equal(true);
  });
});

it('searches with the case rules of the viewer locale', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view locale="en" .oldText=${'TITLE'} .newText=${'TITLE two'}></lr-diff-view>`);
  // Turkish and Azeri lower-case I to a dotless letter; a longer code such as `trv` is another language.
  for (const [locale, matches] of [['en', 2], ['tr', 0], ['tr-TR', 0], ['az-Latn', 0], ['trv', 2]] as const) {
    expectLocaleFallback(locale, ['diffViewLabel', 'viewerSearchNoMatches', 'viewerSearchMatchCount', 'viewerSearchActiveMatch']);
    el.locale = locale;
    await el.updateComplete;
    expect(await el.search('title'), locale).to.equal(matches);
  }
});

describe('lr-diff-view copy errors, search announcements, inline cache, and highlight lifecycles', () => {
  it('shows copy-failed feedback on clipboard error and resets feedback when maxLines changes', async () => {
    await withClipboard({ writeText: () => Promise.reject(new Error('denied')) }, async () => {
      const el = await fixture<LyraDiffView>(html`<lr-diff-view copyable .oldText=${'alpha word'} .newText=${'beta word'}></lr-diff-view>`);
      let errors = 0;
      el.addEventListener('lr-copy-error', () => { errors += 1; });
      part(el, '[part="copy-button"]').click();
      await waitUntil(() => errors === 1, 'lr-copy-error fired');
      await el.updateComplete;
      expect(part(el, '[part="copy-button"]').textContent).to.equal('Copy failed');
      expect(part(el, '[part="copy-button"]').getAttribute('aria-label')).to.equal('Copy failed');

      // Changing maxLines resets copy feedback and re-renders paired lines (hitting inlineDiffCache for both segments and null).
      el.oldText = `${'a '.repeat(300)}\nalpha word`;
      el.newText = `${'b '.repeat(300)}\nbeta word`;
      await el.updateComplete;
      el.copyable = false;
      await el.updateComplete;
      el.copyable = true;
      el.maxLines = 4000;
      await el.updateComplete;
      expect(part(el, '[part="copy-button"]').textContent).to.equal('Copy');
    });
  });

  it('flushes debounced search announcements, skips empty ASCII lines, and aborts search when disconnected mid-scroll', async () => {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'alpha\n\nbeta'} .newText=${'alpha\n\ngamma'}></lr-diff-view>`);
    expect(await el.search('alpha')).to.equal(1);
    await waitUntil(() => {
      const regions = [...document.querySelectorAll<HTMLElement>('[aria-live="polite"]')];
      return regions.some((region) => (region.textContent ?? '').includes('1'));
    }, 'polite search announcement flushed', { timeout: 2000 });

    // Disconnect immediately during lr-search-change so scrollOpIndexIntoView returns false and search resolves 0.
    el.addEventListener('lr-search-change', () => {
      el.remove();
    }, { once: true });
    expect(await el.search('gamma')).to.equal(0);
  });

  it('handles empty-side tokenization, live dark-theme switches, and superseded or disconnected highlight loads', async () => {
    const fakeHighlighter = {
      getLoadedLanguages: () => ['js'],
      loadLanguage: async () => {},
      codeToHtml: (code: string) =>
        `<pre><code>${code.split('\n').map((line) => `<span class="line"><span>${line}</span></span>`).join('\n')}</code></pre>`,
    } as unknown as ShikiHighlighterCore;
    const languages = { js: { name: 'js' } as never };

    const el = await fixture<LyraDiffView>(html`<lr-diff-view language="js" .oldText=${''} .newText=${'const a = 1;'}></lr-diff-view>`);
    Reflect.set(el, 'loadHighlighterCore', () => Promise.resolve(fakeHighlighter));
    el.languages = languages;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="line"] span').length > 0, 'highlighted newText rendered');

    const prevMode = document.documentElement.getAttribute('data-lr-mode');
    try {
      document.documentElement.setAttribute('data-lr-mode', 'dark');
      await waitUntil(() => part(el, '[part="base"]').getAttribute('data-dark-theme') === 'true', 'ThemeWatcher updated dark theme');
    } finally {
      if (prevMode === null) document.documentElement.removeAttribute('data-lr-mode');
      else document.documentElement.setAttribute('data-lr-mode', prevMode);
    }

    // Supersede a pending highlighter promise that later rejects.
    let rejectFirst: ((reason: unknown) => void) | undefined;
    Reflect.set(el, 'loadHighlighterCore', () => new Promise<ShikiHighlighterCore | null>((_resolve, reject) => {
      rejectFirst = reject;
    }));
    el.newText = 'const b = 2;';
    await el.updateComplete;
    Reflect.set(el, 'loadHighlighterCore', () => Promise.resolve(fakeHighlighter));
    el.newText = 'const c = 3;';
    rejectFirst?.(new Error('superseded failure'));
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="line"] span').length > 0, 'newer highlight succeeded');

    // Non-string language normalizes cleanly, and oversized source with a language renders the highlight limit notice.
    Reflect.set(el, 'language', 42);
    await el.updateComplete;
    el.language = 'js';
    el.oldText = 'x'.repeat(9000);
    await el.updateComplete;
    expect(part(el, '[part="limit"]').getAttribute('role')).to.equal('note');
    el.oldText = '';
    el.newText = 'const c = 3;';
    await el.updateComplete;

    // Disconnect while ensureShikiLanguageLoaded is awaiting loadLanguage via languageLoaders.
    let resolveLang: (() => void) | undefined;
    const slowHighlighter = {
      getLoadedLanguages: () => [],
      loadLanguage: () => new Promise<void>((resolve) => { resolveLang = resolve; }),
      codeToHtml: () => '<pre><code></code></pre>',
    } as unknown as ShikiHighlighterCore;
    Reflect.set(el, 'loadHighlighterCore', () => Promise.resolve(slowHighlighter));
    el.languages = undefined;
    el.language = 'ts';
    el.languageLoaders = { ts: async () => ({ name: 'ts' } as never) };
    await waitUntil(() => resolveLang !== undefined, 'loadLanguage started');
    el.remove();
    resolveLang?.();
    await Promise.resolve();
    expect(el.isConnected).to.equal(false);
  });
});
