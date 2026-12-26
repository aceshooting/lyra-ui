import { expect, waitUntil } from '@open-wc/testing';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import jsonGrammar from 'shiki/langs/json.mjs';
import '../../lr-diff-view.js';
it('declines oversized diff highlighting before calling the tokenizer', () => {
  const el = document.createElement('lr-diff-view'); let calls = 0;
  const seam = el as unknown as { tokenizeLines(highlighter: unknown, text: string, language: string): string[] | null };
  expect(seam.tokenizeLines({ codeToHtml() { calls++; return ''; } }, '', 'json')).to.deep.equal([]);
  seam.tokenizeLines({ codeToHtml() { calls++; return ''; } }, 'x'.repeat(8193), 'json');
  expect(calls).equal(0);
  recordScaleMeasurement('lr-diff-view', 'n=8193 highlight admission', { calls });
});
it('caps rendered operations when max-lines is unbounded', async () => {
  const el = document.createElement('lr-diff-view'); el.maxLines = Infinity;
  el.oldText = 'same\n'.repeat(10001); el.newText = el.oldText; document.body.append(el);
  try {
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).at.most(10000);
    expect(Boolean(el.shadowRoot!.querySelector('[part="limit"]'))).equal(true);
    recordScaleMeasurement('lr-diff-view', 'n=10002 lines render admission', { lines: el.shadowRoot!.querySelectorAll('[part="line"]').length });
  } finally { el.remove(); }
});
it('loads a requested lazy diff grammar without the full highlighter module', async () => {
  const el = document.createElement('lr-diff-view');
  let calls = 0;
  let unused = 0;
  let grammarRequested!: () => void;
  const requested = new Promise<void>(resolve => { grammarRequested = resolve; });
  el.languageLoaders = {
    json: async () => { calls++; grammarRequested(); return { default: jsonGrammar }; },
    unused: async () => { unused++; return { default: jsonGrammar }; },
  };
  el.language = 'json';
  el.oldText = '{"x":1}';
  el.newText = '{"x":2}';
  document.body.append(el);
  try {
    await requested;
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part="line"] [style]')), 'loaded grammar colors the rendered diff');
    expect(calls).to.equal(1);
    expect(unused).to.equal(0);
  } finally {
    el.remove();
  }
});

it('keeps both oversized diff inputs readable with a localized highlighting notice', async () => {
  const el = document.createElement('lr-diff-view');
  el.language = 'json'; el.oldText = 'x'.repeat(8193); el.newText = 'y'.repeat(8193);
  el.strings = { diffViewHighlightLimit: 'Custom diff limit' }; document.body.append(el);
  try {
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).equal('Custom diff limit');
    expect(el.shadowRoot!.textContent).contain(el.oldText).and.contain(el.newText);
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).equal(2);
    const line = el.shadowRoot!.querySelector('[part="line"]')!;
    expect(getComputedStyle(line).contentVisibility).equal('auto');
  } finally { el.remove(); }
});
it('admits exactly ten thousand diff operations and keeps split cells bounded', async () => {
  const el = document.createElement('lr-diff-view'); el.maxLines = Infinity;
  el.oldText = Array(10000).fill('same').join('\n'); el.newText = el.oldText; document.body.append(el);
  try {
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).equal(10000);
    el.layout = 'split'; await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).equal(20000);
  } finally { el.remove(); }
});
it('retires a disconnected lazy grammar result and highlights again after reconnect', async () => {
  const el = document.createElement('lr-diff-view');
  let resolveGrammar!: (value: typeof jsonGrammar) => void;
  const pending = new Promise<typeof jsonGrammar>((resolve) => { resolveGrammar = resolve; });
  let grammarRequested!: () => void;
  const requested = new Promise<void>(resolve => { grammarRequested = resolve; });
  el.languageLoaders = { json: () => { grammarRequested(); return pending; } };
  el.language = 'json'; el.oldText = '{"x":1}'; el.newText = '{"x":2}'; document.body.append(el);
  const seam = el as unknown as { highlightedOldLines: string[] | null };
  try {
    await requested;
    el.remove(); resolveGrammar(jsonGrammar);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(seam.highlightedOldLines === null).equal(true);
    document.body.append(el); await el.updateComplete;
    await waitUntil(() => seam.highlightedOldLines !== null, 'reconnected diff did not highlight');
  } finally { el.remove(); }
});

it('shows current plain source while a replacement lazy grammar is unresolved', async () => {
  const el = document.createElement('lr-diff-view');
  el.language = 'json'; el.languages = { json: jsonGrammar };
  el.oldText = '{"previousOld":1}'; el.newText = '{"previousNew":2}'; document.body.append(el);
  const seam = el as unknown as { highlightedOldLines: string[] | null };
  let resolveGrammar!: (value: typeof jsonGrammar) => void;
  const pending = new Promise<typeof jsonGrammar>((resolve) => { resolveGrammar = resolve; });
  try {
    await waitUntil(() => seam.highlightedOldLines !== null, 'initial highlighting missing');
    await el.updateComplete;
    el.languageLoaders = { replacement: () => pending }; el.language = 'replacement';
    el.oldText = '{"currentOld":3}'; el.newText = '{"currentNew":4}';
    await el.updateComplete;
    const rendered = el.shadowRoot!.textContent ?? '';
    expect(rendered).contain('currentOld').and.contain('currentNew');
    expect(rendered).not.contain('previousOld').and.not.contain('previousNew');
    resolveGrammar(jsonGrammar);
    await waitUntil(() => seam.highlightedOldLines !== null, 'replacement highlighting missing');
    await el.updateComplete;
    expect(el.shadowRoot!.textContent).contain('currentOld').and.contain('currentNew');
  } finally { resolveGrammar(jsonGrammar); el.remove(); }
});

it('keeps concrete diff grammars readable and gives them priority over opt-in loaders', async () => {
  const el = document.createElement('lr-diff-view');
  expect(el.languageLoaders).equal(undefined);
  let calls = 0;
  const languages = { json: jsonGrammar };
  el.languages = languages;
  el.language = 'json'; el.oldText = '{"old":1}'; el.newText = '{"new":2}'; document.body.append(el);
  try {
    const seam = el as unknown as { highlightedOldLines: string[] | null };
    await waitUntil(() => seam.highlightedOldLines !== null, 'concrete grammar did not highlight');
    expect(el.languages).equal(languages);
    el.languageLoaders = { json: async () => { calls++; return jsonGrammar; } };
    await el.updateComplete;
    await waitUntil(() => seam.highlightedOldLines !== null, 'concrete grammar lost priority');
    expect(calls).equal(0);
    el.languages = undefined;
    await el.updateComplete;
    await waitUntil(() => calls === 1, 'loader did not become active after removing concrete grammar');
  } finally { el.remove(); }
});

it('bounds concrete and lazy grammar descriptor reads before combining opt-in maps', async () => {
  const grammar = { name: 'example', scopeName: 'source.example' };
  const concrete = Object.fromEntries(Array.from({ length: 30_000 }, (_, index) => [`grammar-${index}`, grammar]));
  const lazy = Object.fromEntries(Array.from({ length: 30_000 }, (_, index) => [`loader-${index}`, async () => grammar]));
  let concreteReads = 0;
  let loaderReads = 0;
  const el = document.createElement('lr-diff-view');
  const seam = el as unknown as { loadHighlighterCore(languages: Record<string, unknown>): Promise<null> };
  let admitted = 0;
  seam.loadHighlighterCore = async (languages) => { admitted = Object.keys(languages).length; return null; };
  el.languages = new Proxy(concrete, {
    getOwnPropertyDescriptor(target, key) { concreteReads++; return Reflect.getOwnPropertyDescriptor(target, key); },
  });
  el.languageLoaders = new Proxy(lazy, {
    getOwnPropertyDescriptor(target, key) { loaderReads++; return Reflect.getOwnPropertyDescriptor(target, key); },
  });
  el.language = 'grammar-0'; el.oldText = 'old'; el.newText = 'new'; document.body.append(el);
  try {
    await el.updateComplete;
    expect(concreteReads).at.most(10_000);
    expect(loaderReads).at.most(10_000);
    expect(admitted).at.most(10_000);
    expect(admitted).greaterThan(0);
  } finally { el.remove(); }
});

it('highlights changed words inline on paired plain lines and skips disjoint or oversized lines', async () => {
  const el = document.createElement('lr-diff-view');
  el.oldText = 'const timeoutMs = 1000;\nalpha beta\n' + 'a '.repeat(300);
  el.newText = 'const timeoutMs = 5000;\ngamma delta\n' + 'b '.repeat(300);
  document.body.append(el);
  try {
    await el.updateComplete;
    const removed = [...el.shadowRoot!.querySelectorAll('[part="inline-remove"]')].map((n) => n.textContent);
    const added = [...el.shadowRoot!.querySelectorAll('[part="inline-add"]')].map((n) => n.textContent);
    expect(removed).to.deep.equal(['1000']);
    expect(added).to.deep.equal(['5000']);
  } finally {
    el.remove();
  }
});

it('virtualizes height-capped diffs beyond 500 rows in unified and split layouts and reveals off-screen matches', async () => {
  const oldLines = Array.from({ length: 1_200 }, (_, i) => `fn step_${i}() { return ${i}; }`);
  const newLines = oldLines.slice();
  newLines[1_000] = 'fn step_1000() { return processTargetV2(); }';
  const el = document.createElement('lr-diff-view');
  el.maxHeight = '320px';
  el.oldText = oldLines.join('\n');
  el.newText = newLines.join('\n');
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.be.lessThan(200);

    expect(await el.search('processTargetV2')).to.equal(1);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="line"][data-active-match]')?.textContent).to.include('processTargetV2');

    el.layout = 'split';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.be.lessThan(250);
  } finally {
    el.remove();
  }
});

it('virtualizes diffs constrained by CSS custom property, host height, host max-height, or ancestor scroller', async () => {
  const oldLines = Array.from({ length: 600 }, (_, i) => `fn row_${i}() { return ${i}; }`);
  const newLines = oldLines.slice();
  newLines[500] = 'fn row_500() { return foundTarget(); }';
  const oldText = oldLines.join('\n');
  const newText = newLines.join('\n');

  for (const style of [
    '--lr-diff-view-max-height: 280px',
    'height: 280px',
    'max-height: 280px',
  ]) {
    const el = document.createElement('lr-diff-view');
    el.setAttribute('style', style);
    el.oldText = oldText;
    el.newText = newText;
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null, style).to.equal(true);
      expect(el.shadowRoot!.querySelectorAll('[part="line"]').length, style).to.be.lessThan(150);
      expect(await el.search('foundTarget')).to.equal(1);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="line"]').length, `${style} after search`).to.be.lessThan(150);
      expect(el.shadowRoot!.querySelector('[part="line"][data-active-match]')?.textContent).to.include('foundTarget');
    } finally {
      el.remove();
    }
  }

  const scroller = document.createElement('div');
  scroller.style.height = '280px';
  scroller.style.overflowY = 'auto';
  const nested = document.createElement('lr-diff-view');
  nested.oldText = oldText;
  nested.newText = newText;
  scroller.append(nested);
  document.body.append(scroller);
  try {
    await nested.updateComplete;
    expect(nested.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
    expect(nested.shadowRoot!.querySelectorAll('[part="line"]').length).to.be.lessThan(150);

    // Folding a height-capped diff below the threshold falls back to direct rendering in both layouts.
    nested.contextLines = 1;
    await nested.updateComplete;
    expect(nested.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
    nested.layout = 'split';
    await nested.updateComplete;
    expect(nested.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);

    // Multiple scattered changes with contextLines keep visible rows above threshold with fold rows.
    const multiOld = Array.from({ length: 600 }, (_, i) => (i % 40 === 0 ? '' : `line-${i}`));
    const multiNew = multiOld.slice();
    for (let i = 10; i < 580; i += 20) multiNew[i] = `changed-${i}`;
    nested.oldText = multiOld.join('\n');
    nested.newText = multiNew.join('\n');
    nested.contextLines = 3;
    await nested.updateComplete;
    expect(nested.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
    expect(await nested.search('changed-550')).to.equal(1);
    nested.layout = 'unified';
    await nested.updateComplete;
    expect(nested.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
  } finally {
    scroller.remove();
  }
});

it('steps search matches in virtualized unified and split diffs without rebuilding line context or renderItem', async () => {
  const oldLines = Array.from({ length: 1_200 }, (_, i) => `const match_${i} = ${i};`);
  const newLines = oldLines.slice();
  newLines[10] = 'const match_10 = 999;';
  const el = document.createElement('lr-diff-view');
  el.style.height = '280px';
  el.oldText = oldLines.join('\n');
  el.newText = newLines.join('\n');
  document.body.append(el);
  try {
    await el.updateComplete;
    for (const layout of ['unified', 'split'] as const) {
      el.layout = layout;
      await el.updateComplete;
      const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
        renderItem: unknown;
        source: { count: number; indexOfKey?: (key: string | number) => number };
      };
      expect(list !== null, layout).to.equal(true);
      expect(typeof list.source.indexOfKey, layout).to.equal('function');
      expect(await el.search('match_'), layout).to.equal(1_201);
      await el.updateComplete;

      const renderItemBefore = list.renderItem;
      const sourceBefore = list.source;
      const seam = el as unknown as {
        lineRenderContext(): unknown;
        matchedOpIndexes(): ReadonlySet<number>;
      };
      const originalLineContext = seam.lineRenderContext;
      const matchedSet = seam.matchedOpIndexes();
      let contextRebuilds = 0;
      seam.lineRenderContext = function () {
        contextRebuilds += 1;
        return originalLineContext.call(this);
      };
      try {
        expect(await el.searchNext(), `${layout} searchNext`).to.equal(true);
        await el.updateComplete;
        expect(await el.searchNext(), `${layout} second searchNext`).to.equal(true);
        await el.updateComplete;
        expect(await el.searchPrevious(), `${layout} searchPrevious`).to.equal(true);
        await el.updateComplete;
        expect(contextRebuilds, `${layout} stepping avoids rebuilding line context`).to.equal(0);
        expect(seam.matchedOpIndexes(), `${layout} reuses memoized matchedOpIndexes set`).to.equal(matchedSet);
        expect(list.renderItem, `${layout} keeps renderItem stable`).to.equal(renderItemBefore);
        expect(list.source, `${layout} keeps virtual source stable`).to.equal(sourceBefore);
        expect(el.shadowRoot!.querySelectorAll('[part="line"][data-active-match]').length, layout).to.be.greaterThan(0);
      } finally {
        seam.lineRenderContext = originalLineContext;
      }

      // Highlights update visible virtual rows even while .source and .renderItem stay identical.
      el.highlights = [{ id: 'hl-0', anchor: { kind: 'line-range', start: 1, end: 1 }, label: 'First line' }];
      await el.updateComplete;
      expect(list.renderItem, `${layout} keeps renderItem stable across highlights`).to.equal(renderItemBefore);
      expect(el.shadowRoot!.querySelector('[part="line-highlight-action"][data-highlight-id="hl-0"]') !== null, layout).to.equal(true);
      el.highlights = [];
      el.clearSearch();
      await el.updateComplete;
    }
  } finally {
    el.remove();
  }
});
