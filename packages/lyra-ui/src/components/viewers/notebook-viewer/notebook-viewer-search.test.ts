import { twoFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-notebook-viewer.js';
import type { LyraNotebookViewer } from '../../lr-notebook-viewer.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import type { LyraTextViewerTarget } from '../../../internal/text-viewer-target.js';
import { type NotebookDocument, NOTEBOOK, rowRoot } from '../../../../test/notebook-viewer-fixtures.js';

/** The search half of the shared viewer contract -- `lr-notebook-viewer` resolves its own anchor
 *  kinds rather than the mixin's, so only the search methods are asserted assignable. */
type SearchContract = Pick<LyraTextViewerTarget, 'search' | 'searchNext' | 'searchPrevious' | 'clearSearch'>;

afterEach(() => {
  __setDompurifyImporterForTesting();
});

expectLocaleFallback('tr', ['loadingDocument', 'notebookViewerInPromptEmpty', 'notebookViewerLabel', 'notebookViewerRawCell']);

describe('event boundaries', () => {
  const COMPOSED_CHILD_NOTEBOOK = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: { language_info: { name: 'python' } },
    cells: [
      { cell_type: 'markdown', id: 'md1', source: '# Heading', metadata: {} },
      {
        cell_type: 'code',
        id: 'code1',
        source: 'alpha\nbeta',
        execution_count: 1,
        metadata: {},
        outputs: [{
          output_type: 'execute_result',
          data: { 'application/json': { ready: true } },
        }],
      },
    ],
  };

  async function mountComposedChildren(): Promise<{
    el: LyraNotebookViewer;
    markdown: HTMLElement;
    codeBlock: HTMLElement & { updateComplete: Promise<unknown> };
    jsonViewer: HTMLElement;
  }> {
    const el = await fixture<LyraNotebookViewer>(
      html`<lr-notebook-viewer .notebook=${COMPOSED_CHILD_NOTEBOOK}></lr-notebook-viewer>`,
    );
    await waitUntil(() => {
      const root = el.shadowRoot?.querySelector('lr-virtual-list')?.shadowRoot;
      return root !== null && root !== undefined
        && root.querySelector('lr-markdown') !== null
        && root.querySelector('lr-code-block') !== null
        && root.querySelector('lr-json-viewer') !== null;
    });
    const root = rowRoot(el);
    const codeBlock = root.querySelector('lr-code-block') as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    await codeBlock.updateComplete;
    return {
      el,
      markdown: root.querySelector('lr-markdown') as HTMLElement,
      codeBlock,
      jsonViewer: root.querySelector('lr-json-viewer') as HTMLElement,
    };
  }

  it('does not expose the internal virtual-list range event under the canonical lr-visible-range-change name', async () => {
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
    let leaked = 0;
    el.addEventListener('lr-visible-range-change', () => leaked++);
    el.shadowRoot!.querySelector('lr-virtual-list')!.dispatchEvent(new CustomEvent(
      'lr-visible-range-change',
      { detail: { start: 0, end: 1 }, bubbles: true, composed: true },
    ));
    expect(leaked).to.equal(0);
  });

  it('does not expose the internal virtual-list scroll event', async () => {
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
    let leaked = 0;
    el.addEventListener('lr-virtual-scroll', () => leaked++);
    el.shadowRoot!.querySelector('lr-virtual-list')!.dispatchEvent(new CustomEvent(
      'lr-virtual-scroll',
      { detail: { scrollTop: 0, viewportHeight: 100 }, bubbles: true, composed: true },
    ));
    expect(leaked).to.equal(0);
  });

  it('seals composed events owned by nested code, markdown, and JSON renderers', async () => {
    const { el, markdown, codeBlock, jsonViewer } = await mountComposedChildren();
    const cases: readonly [HTMLElement, string][] = [
      [codeBlock, 'lr-copy'],
      [codeBlock, 'lr-error'],
      [codeBlock, 'lr-copy-error'],
      [codeBlock, 'lr-toggle-request'],
      [codeBlock, 'lr-toggle'],
      [codeBlock, 'lr-line-activate'],
      [codeBlock, 'lr-text-select'],
      [markdown, 'lr-render-error'],
      [markdown, 'lr-link-activate'],
      [markdown, 'lr-copy'],
      [markdown, 'lr-copy-error'],
      [markdown, 'lr-content-settled'],
      [markdown, 'lr-highlight-activate'],
      [markdown, 'lr-text-select'],
      [markdown, 'lr-anchor-result'],
      [jsonViewer, 'lr-copy'],
      [jsonViewer, 'lr-error'],
      [jsonViewer, 'lr-copy-error'],
      [jsonViewer, 'lr-search-change'],
    ];

    for (const [child, name] of cases) {
      let leaked = 0;
      const listener = () => { leaked++; };
      el.addEventListener(name, listener);
      child.dispatchEvent(new CustomEvent(name, {
        bubbles: true,
        composed: true,
        detail: {},
      }));
      el.removeEventListener(name, listener);
      expect(leaked, `${child.localName} ${name}`).to.equal(0);
    }
  });

  it('keeps a real nested code-block copy event off the notebook host', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.resolve() },
    });
    try {
      const { el, codeBlock } = await mountComposedChildren();
      let leaked = 0;
      el.addEventListener('lr-copy', () => { leaked++; });
      const copied = oneEvent(codeBlock, 'lr-copy');
      // The copy control is a composed <lr-icon-button> whose part list also carries the active
      // appearance token ('copy-button copy-button-text'), so match by token, not by exact value.
      const copyButton = codeBlock.shadowRoot!.querySelector(
        '[part~="copy-button"]',
      ) as HTMLElement;
      copyButton.click();
      await copied;
      await aTimeout(0);
      expect(leaked).to.equal(0);
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('keeps a real nested code selection and its line-range anchor off the notebook host', async function () {
    this.timeout(30000);
    const { el, codeBlock } = await mountComposedChildren();
    await waitUntil(() => codeBlock.shadowRoot!.querySelectorAll('[data-line]').length >= 2, 'the nested code renders its lines', { timeout: 15000 });
    const [line1, line2] = codeBlock.shadowRoot!.querySelectorAll('[data-line]');
    const textNodeOf = (line: Element): Text => {
      const walker = document.createTreeWalker(
        line.querySelector('.line-source')!,
        NodeFilter.SHOW_TEXT,
      );
      let node = walker.nextNode();
      while (node && (node.textContent?.length ?? 0) === 0) node = walker.nextNode();
      if (!(node instanceof Text)) throw new Error('expected rendered code-line text');
      return node;
    };
    const firstText = textNodeOf(line1!);
    const secondText = textNodeOf(line2!);
    const range = document.createRange();
    range.setStart(firstText, 0);
    range.setEnd(secondText, Math.min(2, secondText.data.length));
    const shadowSelection = (
      codeBlock.shadowRoot as unknown as { getSelection?: () => Selection | null }
    ).getSelection?.();
    const selection = shadowSelection ?? window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    if (selection.rangeCount === 0) this.skip();

    let nested = 0;
    let nestedAnchor: unknown;
    let leaked = 0;
    codeBlock.addEventListener('lr-text-select', (event) => {
      nested++;
      nestedAnchor = (event as CustomEvent<{ anchor: unknown }>).detail.anchor;
    });
    el.addEventListener('lr-text-select', () => { leaked++; });
    try {
      codeBlock.shadowRoot!.querySelector('[part="body"]')!.dispatchEvent(
        new MouseEvent('mouseup', { bubbles: true, composed: true }),
      );
      await aTimeout(0);
      expect(nested).to.equal(1);
      expect(nestedAnchor).to.deep.equal({ kind: 'line-range', start: 1, end: 2 });
      expect(leaked).to.equal(0);
    } finally {
      selection.removeAllRanges();
    }
  });
});

describe('output collapsing', () => {
  it('collapses a text/plain output longer than outputCollapseLines behind a toggle', async () => {
    const longText = Array.from({ length: 60 }, (_v, i) => `line ${i}`).join('\n');
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', id: 'c1', source: 'x', execution_count: 1, metadata: {}, outputs: [{ output_type: 'execute_result', data: { 'text/plain': longText } }] }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .strings=${{ notebookViewerFullOutput: 'All lines' }} .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part="output-toggle"]') !== null);
    const toggle = rowRoot(el).querySelector('[part="output-toggle"]') as HTMLButtonElement;
    expect((toggle) != null).to.equal(true);
    expect(toggle.textContent?.trim()).to.equal('All lines');
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    toggle.click();
    await el.updateComplete;
    expect(rowRoot(el).querySelector('[part~="output"]')!.textContent).to.include('line 59');
    const expanded = rowRoot(el).querySelector('[part="output-toggle"]')!;
    expect(expanded.textContent?.trim()).to.equal('All lines');
    expect(expanded.getAttribute('aria-expanded')).to.equal('true');
  });

  it('gives the output toggle the icon-button minimum hit area', async () => {
    const longText = Array.from({ length: 60 }, (_v, i) => `line ${i}`).join('\n');
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', id: 'c1', source: 'x', execution_count: 1, metadata: {}, outputs: [{ output_type: 'execute_result', data: { 'text/plain': longText } }] }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part="output-toggle"]') !== null);
    const toggle = rowRoot(el).querySelector<HTMLElement>('[part="output-toggle"]')!;
    const floor = Number.parseFloat(getComputedStyle(toggle).minBlockSize);
    expect(floor).to.be.greaterThan(20);
    expect(toggle.getBoundingClientRect().height).to.be.at.least(floor - 0.5);
  });

  it('normalizes a NaN outputCollapseLines to the default (40) instead of silently disabling collapsing', async () => {
    const longText = Array.from({ length: 60 }, (_v, i) => `line ${i}`).join('\n');
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', id: 'c1', source: 'x', execution_count: 1, metadata: {}, outputs: [{ output_type: 'execute_result', data: { 'text/plain': longText } }] }],
    };
    const el = (await fixture(
      html`<lr-notebook-viewer .notebook=${notebook} output-collapse-lines="not-a-number"></lr-notebook-viewer>`,
    )) as LyraNotebookViewer;
    expect(Number.isNaN(el.outputCollapseLines)).to.be.true;
    await waitUntil(() => rowRoot(el).querySelector('[part="output-toggle"]') !== null);
    expect(rowRoot(el).querySelector('[part="output-toggle"]')).to.exist;
  });

  it('does not collide expand state across cells sharing a cellIndex*1000+outputIndex product', async () => {
    // cellIndex 0 / outputIndex 1000 and cellIndex 1 / outputIndex 0 both reduce to the numeric
    // key 1000 under a `cellIndex * 1000 + outputIndex` scheme -- expanding the first must not
    // also expand the second.
    const longText = (label: string) => Array.from({ length: 60 }, (_v, i) => `${label} line ${i}`).join('\n');
    const fillerOutputs = Array.from({ length: 1000 }, () => ({ output_type: 'stream', name: 'stdout', text: '' }));
    const notebook = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [
        {
          cell_type: 'code', id: 'c0', source: 'x', execution_count: 1, metadata: {},
          outputs: [...fillerOutputs, { output_type: 'execute_result', data: { 'text/plain': longText('cell0-out1000') } }],
        },
        {
          cell_type: 'code', id: 'c1', source: 'y', execution_count: 2, metadata: {},
          outputs: [{ output_type: 'execute_result', data: { 'text/plain': longText('cell1-out0') } }],
        },
      ],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelectorAll('[part="output-toggle"]').length >= 2);
    const toggles = [...rowRoot(el).querySelectorAll('[part="output-toggle"]')] as HTMLButtonElement[];
    expect(toggles.length).to.equal(2);
    toggles[0]!.click();
    await el.updateComplete;
    expect(toggles[0]!.getAttribute('aria-expanded'), 'cell 0 / output 1000 expands').to.equal('true');
    expect(
      toggles[1]!.getAttribute('aria-expanded'),
      'cell 1 / output 0 shares the colliding numeric key and must stay collapsed',
    ).to.equal('false');
  });

  it('re-collapses the output on a second toggle click and reflects aria-expanded both ways', async () => {
    const longText = Array.from({ length: 60 }, (_v, i) => `line ${i}`).join('\n');
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', id: 'c1', source: 'x', execution_count: 1, metadata: {}, outputs: [{ output_type: 'execute_result', data: { 'text/plain': longText } }] }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part="output-toggle"]') !== null);
    const toggle = rowRoot(el).querySelector('[part="output-toggle"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    toggle.click();
    await el.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    expect(rowRoot(el).querySelector('[part~="output"]')!.textContent).to.include('line 59');
    toggle.click();
    await el.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    expect(rowRoot(el).querySelector('[part~="output"]')!.textContent).to.not.include('line 59');
  });
});

describe('search', () => {
  for (const replacement of ['inline', 'clear'] as const) {
    it(`keeps the document assigned by the search reset listener during ${replacement}`, async () => {
      const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`);
      expect(await el.search('hi')).to.equal(1);
      const loads: number[] = [];
      el.addEventListener('lr-load', event => loads.push(event.detail.cellCount));
      el.addEventListener('lr-search-change', () => {
        el.notebook = { nbformat: 4, nbformat_minor: 5, cells: [{ cell_type: 'raw', source: 'Latest' }] };
      }, { once: true });
      el.notebook = replacement === 'clear' ? undefined : { ...NOTEBOOK };
      await el.updateComplete;
      expect(loads).to.deep.equal([1]);
      expect(await el.search('Latest')).to.equal(1);
      await waitUntil(() => rowRoot(el).textContent?.includes('Latest') === true);
    });
  }

  it('searches inline runs and decoded references without joining separate blocks', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', source: '', outputs: [
        { output_type: 'display_data', data: { 'text/html': '<p>Re<strong>venue</strong> &#65;pril</p><p>Caf&eacute;</p>' } },
        { output_type: 'display_data', data: { 'image/svg+xml': '<svg><text>Ch<tspan>art</tspan> &#x31;</text></svg>' } },
      ] }],
    };
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`);
    for (const query of ['Revenue April', 'Café', 'Chart 1']) expect(await el.search(query), query).to.equal(1);
    for (const query of ['#65', 'eacute', 'AprilCafé']) expect(await el.search(query), query).to.equal(0);
  });

  it('search() matches cell source and text outputs, one match per cell', async () => {
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    const count = await el.search('hi');
    expect(count).to.equal(1);
  });

  it('searches the text an output shows, never image payloads or raw markup', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [
        { cell_type: 'code', source: 'plot()', outputs: [{
          output_type: 'display_data',
          data: { 'image/png': 'iVBORw0KGgoSUMx', 'text/plain': '<Figure size 640x480>' },
        }] },
        { cell_type: 'code', source: 'frame', outputs: [{
          output_type: 'execute_result',
          data: { 'text/html': '<div class="sum"><b>total</b> 4</div>' },
        }] },
        { cell_type: 'code', source: 'chart', outputs: [{
          output_type: 'display_data',
          data: { 'image/svg+xml': '<svg><text id="sum">Revenue</text></svg>' },
        }] },
        { cell_type: 'code', source: 'print(4)', outputs: [{ output_type: 'stream', name: 'stdout', text: 'the sum is 4' }] },
        { cell_type: 'code', source: 'frame2', outputs: [{
          output_type: 'execute_result',
          data: { 'text/html': '<table><tr><td>sum of sales</td></tr></table>' },
        }] },
      ],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    expect(await el.search('sum')).to.equal(2);
    expect(await el.search('div')).to.equal(0);
    expect(await el.search('Revenue')).to.equal(1);
    expect(await el.search('Figure size')).to.equal(1);
  });

  it('searches visible text after a closed HTML comment without indexing the comment', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', source: 'render()', outputs: [{
        output_type: 'execute_result',
        data: { 'text/html': '<p>Visible output</p><!-- hidden-comment-needle --><div>trailing-visible-needle</div> after-markup-needle' },
      }] }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;

    expect(await el.search('trailing-visible-needle')).to.equal(1);
    expect(await el.search('after-markup-needle')).to.equal(1);
    expect(await el.search('hidden-comment-needle')).to.equal(0);
  });

  it('keeps output search linear on markup made of unterminated tags and comments', async () => {
    const hostile = '<'.repeat(400_000) + '<!--'.repeat(100_000) + '<style>'.repeat(50_000);
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', source: 'x', outputs: [{ output_type: 'execute_result', data: { 'text/html': hostile } }] }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    const started = performance.now();
    expect(await el.search('needle')).to.equal(0);
    expect(performance.now() - started).to.be.below(2_000);
  });

  it('scrolls the virtualized target cell for the initial and next search matches', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [
        { cell_type: 'raw', source: 'needle' },
        { cell_type: 'raw', source: 'other' },
        { cell_type: 'raw', source: 'needle' },
      ],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
    const calls: number[] = [];
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
      scrollToIndex(index: number): void;
    };
    list.scrollToIndex = (index) => { calls.push(index); };
    await el.search('needle');
    await twoFrames();
    el.searchNext();
    await twoFrames();
    expect(calls).to.deep.equal([0, 2]);
    expect(rowRoot(el).querySelector('[part~="cell-active"]')?.getAttribute('data-cell-type')).to.equal('raw');
  });

  it('does not scroll to a match once clearSearch() has followed the search', async () => {
    const notebook = { nbformat: 4, nbformat_minor: 5, cells: [{ cell_type: 'raw', source: 'other' }, { cell_type: 'raw', source: 'needle' }] };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
    const calls: number[] = [];
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { scrollToIndex(index: number): void };
    list.scrollToIndex = (index) => { calls.push(index); };
    const cleared = el.search('needle');
    el.clearSearch();
    expect(await cleared).to.equal(0);
    await twoFrames();
    expect(calls).to.deep.equal([]);
    expect(await el.search('needle')).to.equal(1);
    expect(calls).to.deep.equal([1]);
  });

  it('clearSearch() resets and emits lr-search-change', async () => {
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await el.search('hi');
    const eventPromise = oneEvent(el, 'lr-search-change');
    el.clearSearch();
    expect((await eventPromise).detail).to.deep.equal({ query: '', matchCount: 0, matchCountExact: true, activeIndex: -1 });
  });

  it('search() clears matches for a whitespace-only query without matching every cell', async () => {
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await el.search('hi');
    const changes: unknown[] = [];
    el.addEventListener('lr-search-change', (event) => { changes.push((event as CustomEvent).detail); });
    const count = await el.search('   ');
    expect(count).to.equal(0);
    expect(changes).to.deep.equal([{ query: '', matchCount: 0, matchCountExact: true, activeIndex: -1 }]);
    el.lang = 'en-GB';
    await el.updateComplete;
    await aTimeout(20);
    expect(changes.length, 'a language change does not search again').to.equal(1);
  });

  it('searchNext()/searchPrevious() are no-ops without any matches', async () => {
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    // No search() has run yet, so searchMatches is empty -- these must return
    // without touching activeSearchIndex or emitting lr-search-change.
    el.searchNext();
    el.searchPrevious();
    const count = await el.search('nomatch-at-all');
    expect(count).to.equal(0);
  });

  it('searchNext()/searchPrevious() resolve true when they moved and false when they could not', async () => {
    // A host driving several viewers polymorphically through the shared
    // LyraTextViewerTarget shape writes `if (await viewer.searchNext()) { ... }`, or awaits the
    // call before reading its own match counter. Resolving nothing makes the falsy "no more
    // matches" branch fire on every press, even mid-notebook.
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [
        { cell_type: 'code', id: 'c1', source: 'needle', execution_count: 1 },
        { cell_type: 'code', id: 'c2', source: 'needle', execution_count: 2 },
      ],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    // Driven through the shared contract type rather than the concrete class, so a regression back
    // to `void` returns breaks this assignment for any typechecker pointed at the test sources as
    // well as failing the runtime assertions below.
    const viewer: SearchContract = el;

    expect(await viewer.searchNext(), 'no query has run yet').to.be.false;
    expect(await viewer.searchPrevious(), 'no query has run yet').to.be.false;

    expect(await viewer.search('needle')).to.equal(2);
    expect(await viewer.searchNext(), 'advanced to the second match').to.be.true;
    expect(await viewer.searchPrevious(), 'stepped back to the first match').to.be.true;

    expect(await viewer.search('__definitely_absent__')).to.equal(0);
    expect(await viewer.searchNext(), 'the current query has no matches').to.be.false;
    expect(await viewer.searchPrevious(), 'the current query has no matches').to.be.false;
  });

  it('searchNext()/searchPrevious() cycle the active match index and emit lr-search-change', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [
        { cell_type: 'code', id: 'c1', source: 'needle', execution_count: 1 },
        { cell_type: 'code', id: 'c2', source: 'needle', execution_count: 2 },
      ],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    const count = await el.search('needle');
    expect(count).to.equal(2);

    let eventPromise = oneEvent(el, 'lr-search-change');
    el.searchNext();
    expect((await eventPromise).detail).to.deep.equal({ query: 'needle', matchCount: 2, matchCountExact: true, activeIndex: 1 });

    eventPromise = oneEvent(el, 'lr-search-change');
    el.searchNext();
    expect((await eventPromise).detail.activeIndex, 'wraps forward past the last match').to.equal(0);

    eventPromise = oneEvent(el, 'lr-search-change');
    el.searchPrevious();
    expect((await eventPromise).detail.activeIndex, 'wraps backward past the first match').to.equal(1);
  });

  it('recomputes an active search when the host language changes', async () => {
    // Same fixture idiom csv-viewer.test.ts's "recomputes an active search when the host language
    // changes" uses: dotted capital I (U+0130) folds to "i" cleanly only under a Turkish locale, so
    // the match count itself proves updated()'s lastSearchLocale branch actually re-ran search()
    // rather than merely re-rendering with stale matches.
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [
        { cell_type: 'raw', id: 'r1', source: 'İSTANBUL' },
        { cell_type: 'raw', id: 'r2', source: 'istanbul' },
      ],
    };
    const el = (await fixture(html`<lr-notebook-viewer lang="en" .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelectorAll('[part~="cell"]').length > 0);
    expect(await el.search('istanbul')).to.equal(1);

    el.lang = 'tr';
    await el.updateComplete;
    await aTimeout(0);
    expect((el as unknown as { searchMatches: unknown[] }).searchMatches).to.have.lengthOf(2);
  });
});

describe('node-path and fragment anchors', () => {
  it('scrollToAnchor resolves a node-path [cellIndex] and a fragment cell id', async () => {
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    // Shrunk from the 5000ms/250ms defaults -- an anchor that never resolves (out-of-bounds index,
    // an unsupported kind) otherwise retries for the full real timeout before settling false.
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    await el.updateComplete;
    const eventPromise = oneEvent(el, 'lr-anchor-result');
    expect(await el.scrollToAnchor({ kind: 'node-path', path: [1] })).to.be.true;
    const event = await eventPromise as CustomEvent<{ found: boolean }>;
    expect(event.detail).to.deep.equal({ found: true });
    expect(event.cancelable).to.be.false;
    expect(await el.scrollToAnchor({ kind: 'fragment', id: 'raw1' })).to.be.true;
    expect(await el.scrollToAnchor({ kind: 'node-path', path: [99] })).to.be.false;
    expect(await el.scrollToAnchor({ kind: 'page', page: 1 })).to.be.false;
  });
});

describe('highlights', () => {
  async function mountHighlighted(): Promise<{ el: LyraNotebookViewer; vlistRoot: ShadowRoot }> {
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelectorAll('[part~="cell"]').length > 0);
    return { el, vlistRoot: rowRoot(el) };
  }

  it('paints the resolved cell for a node-path highlight with its default accent tone', async () => {
    const { el, vlistRoot } = await mountHighlighted();
    el.highlights = [{ id: 'h1', anchor: { kind: 'node-path', path: [1] } }];
    await el.updateComplete;
    const highlighted = [...vlistRoot.querySelectorAll('[part~="cell-highlighted"]')];
    expect(highlighted.length).to.equal(1);
    expect(highlighted[0]!.getAttribute('data-cell-type')).to.equal('code');
    expect(highlighted[0]!.hasAttribute('data-highlighted')).to.be.true;
    expect(highlighted[0]!.getAttribute('part')).to.contain('cell-highlighted-accent');
  });

  it('resolves a fragment highlight against a cell id and paints its explicit tone', async () => {
    const { el, vlistRoot } = await mountHighlighted();
    el.highlights = [{ id: 'h1', anchor: { kind: 'fragment', id: 'raw1' }, tone: 'danger' }];
    await el.updateComplete;
    const cell = vlistRoot.querySelector('[data-cell-type="raw"]')!;
    expect(cell.getAttribute('part')).to.contain('cell-highlighted-danger');
    expect(cell.getAttribute('part')).to.not.contain('cell-highlighted-accent');
  });

  describe('-bg custom properties and their deprecated -background aliases', () => {
    const tones = ['accent', 'success', 'warning', 'danger', 'neutral'] as const;
    const colorFor = (index: number): string => `rgb(${index + 1}, ${index + 2}, ${index + 3})`;
    const declarations = (suffix: 'bg' | 'background', offset: number): string =>
      tones.map((tone, index) => `--lr-notebook-viewer-highlight-${tone}-${suffix}: ${colorFor(index + offset)};`).join(' ');
    const TONE_NOTEBOOK: NotebookDocument = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: tones.map((tone) => ({ cell_type: 'raw', id: tone, source: `${tone} cell`, metadata: {} })),
    };

    const paints = async (style: string): Promise<string[]> => {
      const el = (await fixture(
        html`<lr-notebook-viewer style=${style} .notebook=${TONE_NOTEBOOK}></lr-notebook-viewer>`,
      )) as LyraNotebookViewer;
      await waitUntil(() => rowRoot(el).querySelectorAll('[part~="cell"]').length === tones.length);
      el.highlights = tones.map((tone) => ({ id: tone, tone, anchor: { kind: 'fragment', id: tone } }));
      await el.updateComplete;
      const root = rowRoot(el);
      await waitUntil(() => root.querySelectorAll('[part~="cell-highlighted"]').length === tones.length);
      return tones.map((tone) =>
        getComputedStyle(root.querySelector(`[part~="cell-highlighted-${tone}"]`)!).backgroundColor,
      );
    };

    const expected = (offset: number): string[] => tones.map((_, index) => colorFor(index + offset));

    it('paints every tone from the canonical -bg properties', async () => {
      expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
    });

    it('ignores the retired -background spellings while canonical paint remains available', async () => {
      expect(await paints(declarations('background', 50))).to.deep.equal(await paints(''));
      expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
    });

    it('lets the canonical -bg property win when both spellings are set', async () => {
      expect(await paints(`${declarations('background', 50)} ${declarations('bg', 0)}`)).to.deep.equal(expected(0));
    });
  });

  it('adds cell-highlight-active only to the entry matching activeHighlightId', async () => {
    const { el, vlistRoot } = await mountHighlighted();
    el.highlights = [
      { id: 'h1', anchor: { kind: 'node-path', path: [0] } },
      { id: 'h2', anchor: { kind: 'node-path', path: [1] } },
    ];
    el.activeHighlightId = 'h2';
    await el.updateComplete;
    const cells = [...vlistRoot.querySelectorAll('[part~="cell"]')];
    expect(cells[0]!.getAttribute('part')).to.not.contain('cell-highlight-active');
    expect(cells[1]!.getAttribute('part')).to.contain('cell-highlight-active');
  });

  it('tells the active highlight from the others in forced colors', async function () {
    const { el, vlistRoot } = await mountHighlighted();
    el.highlights = [
      { id: 'h1', anchor: { kind: 'node-path', path: [0] } },
      { id: 'h2', anchor: { kind: 'node-path', path: [1] } },
    ];
    el.activeHighlightId = 'h2';
    await el.updateComplete;
    if (!(await enterForcedColors())) this.skip();
    try {
      const [other, active] = [...vlistRoot.querySelectorAll('[part~="cell-highlighted"]')]
        .map((cell) => Number.parseFloat(getComputedStyle(cell).outlineWidth));
      expect(other).to.be.greaterThan(0);
      expect(active).to.be.greaterThan(other!);
    } finally {
      await setForcedColors('none');
    }
  });

  it('never paints a highlight whose anchor kind this viewer does not resolve', async () => {
    const { el, vlistRoot } = await mountHighlighted();
    el.highlights = [{ id: 'h1', anchor: { kind: 'text-quote', quote: 'Some text.' } }];
    await el.updateComplete;
    expect(vlistRoot.querySelector('[part~="cell-highlighted"]') === null).to.be.true;
  });

  it('clears painted highlights once highlights is reassigned empty', async () => {
    const { el, vlistRoot } = await mountHighlighted();
    el.highlights = [{ id: 'h1', anchor: { kind: 'node-path', path: [1] } }];
    await el.updateComplete;
    expect(vlistRoot.querySelector('[part~="cell-highlighted"]')).to.not.be.null;
    el.highlights = [];
    await el.updateComplete;
    expect(vlistRoot.querySelector('[part~="cell-highlighted"]') === null).to.be.true;
  });

  it('bounds candidates considered per repaintHighlights() pass at MAX_NOTEBOOK_PAINTED_HIGHLIGHTS while still retaining the active entry', async () => {
    // Mirrors xml-viewer.test.ts's/svg-viewer.test.ts's own "bounds painted highlights ... beyond
    // the candidate cap" tests for their sibling per-pass ceilings. Asserted against the internal
    // `highlightedCells` map (sizes/ids only, never a DOM node) rather than the virtualized DOM,
    // since most of these 1,001 cells are never actually mounted by <lr-virtual-list> at once.
    const notebook = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: Array.from({ length: 1001 }, (_v, index) => ({ cell_type: 'raw', id: `c${index}`, source: `cell ${index}` })),
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await el.updateComplete;
    el.highlights = Array.from({ length: 1001 }, (_v, index) => ({
      id: `h${index}`,
      anchor: { kind: 'node-path' as const, path: [index] },
    }));
    el.activeHighlightId = 'h1000';
    await el.updateComplete;

    const highlightedCells = (el as unknown as { highlightedCells: Map<number, { id: string }> }).highlightedCells;
    expect(highlightedCells.size).to.equal(100);
    expect(highlightedCells.get(1000)?.id, 'the active entry always wins its cell slot').to.equal('h1000');
  });
});

describe('notebookLanguage', () => {
  it('falls back to an empty string when called while no notebook is loaded', async () => {
    // render() only ever invokes renderCell() (and therefore notebookLanguage())
    // while loadState is 'loaded', so this defensive fallback isn't reachable
    // through the component's own render cycle -- exercise it directly, the
    // same way this file already does for anchorTimeoutMs/anchorRetryIntervalMs.
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    expect((el as unknown as { notebookLanguage: () => string }).notebookLanguage()).to.equal('');
  });
});

describe('i18n', () => {
  it('honors a strings override for the default accessible label and the invalid-notebook error', async () => {
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Notebook viewer');
    el.strings = { notebookViewerLabel: 'Visionneuse de bloc-notes', notebookViewerInvalid: 'Bloc-notes invalide.' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Visionneuse de bloc-notes');

    const eventPromise = oneEvent(el, 'lr-render-error');
    (el as unknown as { notebook: unknown }).notebook = { not: 'a notebook' };
    await eventPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Bloc-notes invalide.');
  });
});

describe('accessibility', () => {
  it('keeps a non-empty host name on the host and preserves an explicit-empty shadow owner', async () => {
    const labeled = await fixture<LyraNotebookViewer>(
      html`<lr-notebook-viewer name="demo.ipynb" aria-label="Analysis notebook"></lr-notebook-viewer>`,
    );
    const labeledBase = labeled.shadowRoot!.querySelector('[part="base"]')!;
    expect(labeledBase.getAttribute('role')).to.be.null;
    expect(labeledBase.getAttribute('aria-label')).to.be.null;

    const decorative = await fixture<LyraNotebookViewer>(
      html`<lr-notebook-viewer name="demo.ipynb" aria-label=""></lr-notebook-viewer>`,
    );
    const decorativeBase = decorative.shadowRoot!.querySelector('[part="base"]')!;
    expect(decorativeBase.getAttribute('role')).to.equal('region');
    expect(decorativeBase.hasAttribute('aria-label')).to.be.true;
    expect(decorativeBase.getAttribute('aria-label')).to.equal('');
  });

  it('is accessible with a rendered notebook', async () => {
    const el = await fixture(html`<lr-notebook-viewer name="demo.ipynb" .notebook=${NOTEBOOK}></lr-notebook-viewer>`);
    await expect(el).to.be.accessible();
  });
});
