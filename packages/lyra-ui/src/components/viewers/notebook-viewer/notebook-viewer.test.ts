import { twoFrames } from '../../../../test/frames.js';
import { glyphRect } from '../../../../test/geometry.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-notebook-viewer.js';
import type { LyraNotebookViewer } from '../../lr-notebook-viewer.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import { LyraUserFacingError } from '../../../internal/resource-loader.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { type NotebookDocument, NOTEBOOK, rowRoot } from '../../../../test/notebook-viewer-fixtures.js';

afterEach(() => {
  __setDompurifyImporterForTesting();
});

expectLocaleFallback('tr', ['loadingDocument', 'notebookViewerInPromptEmpty', 'notebookViewerLabel', 'notebookViewerRawCell']);

// `renderCell`/`renderOutput` emit their parts into `<lr-virtual-list>`'s own shadow root, so this
// component's stylesheet reaches them through `lr-virtual-list::part(...)` rather than a bare
// `[part='...']` selector. Everything below asserts the RENDERED result on the real element in the
// real state -- a stylesheet-text assertion cannot tell a matching selector apart from an inert one.
describe('virtualized cell part styling', () => {
  const LONG_OUTPUT = { output_type: 'stream', name: 'stdout', text: Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n') };
  const ERROR_NOTEBOOK = {
    nbformat: 4, nbformat_minor: 5,
    cells: [{
      cell_type: 'code', id: 'c1', source: 'x', execution_count: 1, metadata: {},
      outputs: [
        { output_type: 'error', ename: 'NameError', evalue: "name 'x' is not defined", traceback: ['Traceback line 1'] },
        { output_type: 'stream', name: 'stderr', text: 'warning\n' },
        LONG_OUTPUT,
      ],
    }],
  };

  it('makes an overflowing raw cell independently keyboard-scrollable at 320px', async () => {
    const notebook = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{ cell_type: 'raw', source: 'x'.repeat(400) }, { cell_type: 'raw', source: 'short' }],
    };
    const wrapper = await fixture<HTMLElement>(
      html`<div style="width: 320px"><lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer></div>`,
    );
    const el = wrapper.querySelector('lr-notebook-viewer') as LyraNotebookViewer;
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector(
      '[part="raw-source"]',
    ) !== null);
    const [raw, short] = Array.from(rowRoot(el).querySelectorAll<HTMLElement>('[part="raw-source"]'));
    await waitUntil(() => raw!.getAttribute('tabindex') === '0', 'the overflowing raw cell becomes a tab stop');
    expect(getComputedStyle(raw!).overflowX).to.equal('auto');
    expect(raw!.scrollWidth).to.be.greaterThan(raw!.clientWidth);
    expect(short!.hasAttribute('tabindex'), 'a raw cell that fits adds no tab stop').to.equal(false);
  });

  /** A design token's own rendered value, resolved by a throwaway probe in the same shadow root and
   *  custom-property context -- `getComputedStyle().getPropertyValue()` hands back the token's raw
   *  declared text (`#cf222e`), never the `rgb()` form a computed color assertion compares against. */
  function tokenValue(root: ShadowRoot, declaration: string, property: string): string {
    const probe = document.createElement('span');
    probe.setAttribute('style', declaration);
    root.appendChild(probe);
    const value = getComputedStyle(probe).getPropertyValue(property);
    probe.remove();
    return value;
  }

  async function mount(notebook: unknown, wrapperStyle = ''): Promise<{ el: LyraNotebookViewer; vlistRoot: ShadowRoot }> {
    const wrapper = (await fixture(
      html`<div data-lr-theme-scope style=${wrapperStyle}><lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer></div>`,
    )) as HTMLElement;
    const el = wrapper.querySelector('lr-notebook-viewer') as LyraNotebookViewer;
    await waitUntil(() => (el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="cell"]').length ?? 0) > 0);
    return { el, vlistRoot: rowRoot(el) };
  }

  async function activeCell(wrapperStyle = ''): Promise<{ el: LyraNotebookViewer; vlistRoot: ShadowRoot; cell: HTMLElement }> {
    const { el, vlistRoot } = await mount(NOTEBOOK, wrapperStyle);
    // Public anchor API is the supported way to mark a cell active.
    await el.scrollToAnchor({ kind: 'node-path', path: [0] });
    await el.updateComplete;
    const cell = vlistRoot.querySelector('[part~="cell-active"]') as HTMLElement;
    expect((cell) != null, 'a cell is marked active').to.equal(true);
    expect(cell.hasAttribute('data-active'), 'the active cell still carries data-active').to.equal(true);
    return { el, vlistRoot, cell };
  }

  it('lays out a cell as a two-column grid with the gutter treatment', async () => {
    const { vlistRoot } = await mount(NOTEBOOK, 'inline-size: 900px');
    const cell = vlistRoot.querySelector('[part~="cell"]') as HTMLElement;
    expect(getComputedStyle(cell).display).to.equal('grid');
    expect(getComputedStyle(cell).gridTemplateColumns.split(' ').length, 'two grid columns at a wide allocation').to.equal(2);
    const gutter = vlistRoot.querySelector('[part="cell-gutter"]') as HTMLElement;
    expect(getComputedStyle(gutter).textAlign).to.equal('end');
    const fontProbe = document.createElement('span');
    fontProbe.style.fontFamily = 'var(--lr-font-mono)';
    cell.append(fontProbe);
    expect(getComputedStyle(gutter).fontFamily).to.equal(getComputedStyle(fontProbe).fontFamily);
    fontProbe.remove();
  });

  it('aligns sources across long code prompts and empty markdown gutters', async () => {
    const notebook = { ...NOTEBOOK, cells: NOTEBOOK.cells.map(cell =>
      cell.cell_type === 'code' ? { ...cell, execution_count: 123456789012345 } : cell) };
    const { vlistRoot } = await mount(notebook, 'inline-size: 900px');
    const cells = [...vlistRoot.querySelectorAll('[part="cell-source"]')];
    expect(cells).to.have.length(3);
    const edges = cells.map(cell => cell.getBoundingClientRect().left);
    expect(edges[1]).to.be.closeTo(edges[0]!, 1);
  });

  it('collapses the cell grid to one column in a narrow container', async () => {
    const { vlistRoot } = await mount(NOTEBOOK, 'inline-size: 320px');
    const cell = vlistRoot.querySelector('[part~="cell"]') as HTMLElement;
    const columns = getComputedStyle(cell).gridTemplateColumns;
    // `none` would mean the cell never became a grid at all -- i.e. an inert base rule, not a
    // narrow-container collapse.
    expect(columns, 'the cell is still a grid').to.not.equal('none');
    expect(columns.split(' ').length, 'one grid column at a narrow allocation').to.equal(1);
    const gutter = vlistRoot.querySelector('[part="cell-gutter"]') as HTMLElement;
    expect(getComputedStyle(gutter).textAlign).to.equal('start');
  });

  it('paints the active cell with --lr-notebook-viewer-active-bg', async () => {
    const { cell } = await activeCell('--lr-notebook-viewer-active-bg: rgb(0, 51, 102)');
    expect(getComputedStyle(cell).backgroundColor).to.equal('rgb(0, 51, 102)');
  });

  it('falls back to the brand-quiet token when the active-cell prop is unset', async () => {
    const { vlistRoot, cell } = await activeCell();
    expect(getComputedStyle(cell).backgroundColor).to.equal(
      tokenValue(vlistRoot, 'background: var(--lr-color-brand-quiet)', 'background-color'),
    );
  });

  it('tints stderr streams and error outputs danger, and blocks out the error label', async () => {
    const { vlistRoot } = await mount(ERROR_NOTEBOOK);
    const errorOutput = vlistRoot.querySelector('[part~="output"][data-output-type="error"]') as HTMLElement;
    const danger = tokenValue(vlistRoot, 'color: var(--lr-color-danger)', 'color');
    expect(getComputedStyle(errorOutput).color).to.equal(danger);
    const stderr = vlistRoot.querySelector('[part~="output"][data-stream="stderr"]') as HTMLElement;
    expect(getComputedStyle(stderr).color).to.equal(danger);
    const stdout = vlistRoot.querySelector('[part~="output"][data-stream="stdout"]') as HTMLElement;
    expect(getComputedStyle(stdout).color, 'a stdout stream keeps the default text color').to.not.equal(danger);
    const label = vlistRoot.querySelector('[part="error-output-label"]') as HTMLElement;
    expect(getComputedStyle(label).display).to.equal('block');
    expect(getComputedStyle(label).fontWeight).to.equal(getComputedStyle(label).getPropertyValue('--lr-font-weight-semibold').trim());
  });

  it('styles the outputs wrapper and the output-toggle button', async () => {
    const { vlistRoot } = await mount(ERROR_NOTEBOOK);
    const outputs = vlistRoot.querySelector('[part="outputs"]') as HTMLElement;
    expect(getComputedStyle(outputs).display).to.equal('flex');
    expect(getComputedStyle(outputs).flexDirection).to.equal('column');
    const toggle = vlistRoot.querySelector('[part="output-toggle"]') as HTMLElement;
    // A raw UA button would report a border, a grey background and 1px 6px padding here.
    expect(getComputedStyle(toggle).borderStyle).to.equal('none');
    expect(getComputedStyle(toggle).padding).to.equal('0px');
    expect(getComputedStyle(toggle).cursor).to.equal('pointer');
    expect(getComputedStyle(toggle).color).to.equal(tokenValue(vlistRoot, 'color: var(--lr-color-brand)', 'color'));
  });

  it('keeps a stream output LTR-isolated and left-aligned under dir="rtl", matching the code input', async () => {
    const wrapper = await fixture<HTMLElement>(
      html`<div dir="rtl" style="inline-size: 900px"><lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer></div>`,
    );
    const el = wrapper.querySelector('lr-notebook-viewer') as LyraNotebookViewer;
    await waitUntil(() => (el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="output"]').length ?? 0) > 0);
    const vlistRoot = rowRoot(el);
    const output = vlistRoot.querySelector('[part~="output"]') as HTMLElement;
    const codeBlock = vlistRoot.querySelector('lr-code-block') as HTMLElement;
    // lr-code-block may render a loading skeleton before shiki resolves and swaps in
    // [part="pre"] (see code-block.test.ts's "shiki highlighting" describe block) -- wait for it
    // instead of assuming it's already there, so this isn't racy against shiki's load time.
    await waitUntil(() => codeBlock.shadowRoot!.querySelector('[part="pre"]') !== null, undefined, { timeout: 10_000 });
    const codePre = codeBlock.shadowRoot!.querySelector('[part="pre"]') as HTMLElement;

    // The output stays LTR-isolated, matching the code input rendered above it, instead of
    // inheriting the ambient dir="rtl" from the host.
    expect(getComputedStyle(output).direction).to.equal('ltr');
    expect(getComputedStyle(output).direction).to.equal(getComputedStyle(codePre).direction);
    expect(getComputedStyle(output).unicodeBidi).to.equal('isolate');

    // Confirm the rendered pixels: a short output line hugs the output box's own start (left) edge
    // rather than right-aligning under the ambient RTL direction.
    const textNode = output.querySelector('span')!.firstChild as Text;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 2); // "hi", excluding the trailing newline
    const outputRect = output.getBoundingClientRect();
    const textRect = range.getBoundingClientRect();
    expect(textRect.left - outputRect.left).to.be.lessThan(20);
  });

  it('exposes the cell parts to a consumer through exportparts', async () => {
    const style = document.createElement('style');
    style.textContent = `
      lr-notebook-viewer::part(cell) { outline-color: rgb(1, 2, 3); }
      lr-notebook-viewer::part(cell-gutter) { color: rgb(4, 5, 6); }
      lr-notebook-viewer::part(output-toggle) { color: rgb(7, 8, 9); }
      lr-notebook-viewer::part(error-output-label) { color: rgb(10, 11, 12); }
    `;
    document.head.append(style);
    try {
      const { vlistRoot } = await mount(ERROR_NOTEBOOK);
      expect(getComputedStyle(vlistRoot.querySelector('[part~="cell"]') as HTMLElement).outlineColor).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(vlistRoot.querySelector('[part="cell-gutter"]') as HTMLElement).color).to.equal('rgb(4, 5, 6)');
      expect(getComputedStyle(vlistRoot.querySelector('[part="output-toggle"]') as HTMLElement).color).to.equal('rgb(7, 8, 9)');
      expect(getComputedStyle(vlistRoot.querySelector('[part="error-output-label"]') as HTMLElement).color).to.equal('rgb(10, 11, 12)');
    } finally {
      style.remove();
    }
  });

  // A light themed value: the override now genuinely paints the cell, so a dark one would put the
  // cell's own quiet-toned gutter text below the contrast threshold.
  it('is accessible in the active-cell state with the prop themed', async () => {
    const { el, cell } = await activeCell('--lr-notebook-viewer-active-bg: rgb(255, 255, 240)');
    expect(getComputedStyle(cell).backgroundColor).to.equal('rgb(255, 255, 240)');
    await expect(el).to.be.accessible();
  });
});

it('renders output-toggle hover and keyboard focus-visible feedback', async () => {
  const longText = Array.from(
    { length: 3 },
    (_value, index) => `line ${index}`,
  ).join('\n');
  const notebook = {
    nbformat: 4,
    nbformat_minor: 5,
    cells: [
      {
        cell_type: 'code',
        id: 'c1',
        source: 'x',
        execution_count: 1,
        metadata: {},
        outputs: [
          {
            output_type: 'execute_result',
            data: { 'text/plain': longText },
          },
        ],
      },
    ],
  };
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="before-notebook">Before notebook</button>
      <lr-notebook-viewer
        output-collapse-lines="1"
        style="--lr-focus-ring: 5px dashed rgb(1, 2, 3)"
        .notebook=${notebook}
      ></lr-notebook-viewer>
    </div>
  `);
  const el = wrapper.querySelector('lr-notebook-viewer') as LyraNotebookViewer;
  await waitUntil(
    () => rowRoot(el).querySelector('[part="output-toggle"]') !== null,
  );
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement;
  list.style.setProperty('--lr-focus-ring', '5px dashed rgb(1, 2, 3)');
  const toggle = rowRoot(el).querySelector(
    '[part="output-toggle"]',
  ) as HTMLButtonElement;
  try {
    expect(getComputedStyle(toggle).textDecorationLine).to.equal('none');
    await hoverUntilMatched(toggle, 'the output toggle must receive the pointer');
    await waitUntil(
      () => getComputedStyle(toggle).textDecorationLine.includes('underline'),
      'the output toggle never entered its rendered hover state',
    );

    await resetMouse();
    const codeBlock = rowRoot(el).querySelector('lr-code-block') as HTMLElement;
    codeBlock.inert = true;
    (wrapper.querySelector('#before-notebook') as HTMLButtonElement).focus();
    for (let index = 0; index < 6 && !toggle.matches(':focus-visible'); index++) {
      await sendKeys({ press: 'Tab' });
    }
    await waitUntil(
      () => toggle.matches(':focus-visible'),
      'keyboard Tab never reached the output toggle as focus-visible',
    );
    const focused = getComputedStyle(toggle);
    expect(focused.outlineStyle).to.equal('dashed');
    expect(focused.outlineWidth).to.equal('5px');
    expect(focused.outlineColor).to.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

it('validates maxHeight before assigning the base custom property', async () => {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
  el.maxHeight = '10rem;position:fixed';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal('');
  expect(base.style.getPropertyValue('--lr-notebook-viewer-max-height')).to.equal('');
  el.maxHeight = 'calc(10rem + 2px)';
  await el.updateComplete;
  expect(base.style.getPropertyValue('--lr-notebook-viewer-max-height')).to.equal('calc(10rem + 2px)');
});

// -- Document-renderer registry entry ---------------------------------------

it('registers a application/x-ipynb+json renderer whose matches() and render() behave as declared', async () => {
  const { getDefaultDocumentRendererRegistry } = await import('../document-viewer/registry.js');
  const def = getDefaultDocumentRendererRegistry().get('application/x-ipynb+json');
  expect(def, 'importing the module registers the renderer').to.exist;
  expect(def!.matches!({ name: 'Analysis.IPYNB', mimeType: 'application/x-ipynb+json', src: 'https://example.test/f' }), 'Analysis.IPYNB').to.be.true;
  expect(def!.matches!({ name: 'script.py', mimeType: 'text/x-python', src: 'https://example.test/f' }), 'script.py').to.be.false;
  expect(def!.capabilities, 'capabilities are declared for host feature-detection').to.exist;

  const host = (await fixture(html`<div>${def!.render!({
    name: 'Analysis.IPYNB', mimeType: 'application/x-ipynb+json', src: 'https://example.test/f',
  })}</div>`)) as HTMLElement;
  expect(host.querySelector('lr-notebook-viewer'), 'render() produces the viewer element').to.exist;
});

describe('hostile notebook snapshot boundaries', () => {
  it('preserves an explicitly user-facing fetch failure message', async () => {
    const originalFetch = window.fetch;
    window.fetch = (() => Promise.reject(
      new LyraUserFacingError('Localized policy rejection.'),
    )) as typeof window.fetch;
    try {
      const el = await fixture<LyraNotebookViewer>(html`
        <lr-notebook-viewer></lr-notebook-viewer>
      `);
      const event = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/notebook.ipynb';
      await event;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent)
        .to.equal('Localized policy rejection.');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('rejects nested proxies whose prototype, array identity, length, keys, or descriptors become unreadable', () => {
    const el = document.createElement('lr-notebook-viewer') as LyraNotebookViewer;
    const rejected: unknown[] = [];

    rejected.push(new Proxy({}, {
      getPrototypeOf: () => { throw new Error('prototype denied'); },
    }));

    const revoked = Proxy.revocable([], {});
    revoked.revoke();
    rejected.push(revoked.proxy);

    rejected.push(new Proxy([], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('length denied');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    }));

    rejected.push(new Proxy({}, {
      ownKeys: () => { throw new Error('keys denied'); },
    }));

    let descriptorReads = 0;
    rejected.push(new Proxy({ retained: true }, {
      getOwnPropertyDescriptor(target, key) {
        descriptorReads++;
        if (descriptorReads > 1) throw new Error('descriptor denied');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    }));

    let disappearingReads = 0;
    rejected.push(new Proxy({ retained: true }, {
      getOwnPropertyDescriptor(target, key) {
        disappearingReads++;
        return disappearingReads > 1
          ? undefined
          : Reflect.getOwnPropertyDescriptor(target, key);
      },
    }));

    for (const hostile of rejected) {
      el.notebook = {
        nbformat: 4,
        nbformat_minor: 5,
        cells: [],
        metadata: hostile,
      } as typeof el.notebook;
      expect(el.notebook).to.deep.equal({});
    }
  });

  it('validates JSON arrays iteratively and searches only their string fragments', async () => {
    const el = document.createElement('lr-notebook-viewer') as LyraNotebookViewer;
    el.notebook = JSON.stringify({
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{
        cell_type: 'code',
        source: '',
        outputs: [{
          output_type: 'display_data',
          data: { 'application/json': [1, true, 'hidden needle', null] },
        }],
      }],
    });

    expect(await el.search('needle')).to.equal(1);

    el.notebook = JSON.stringify({
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{
        cell_type: 'code',
        source: '',
        outputs: [{
          output_type: 'display_data',
          data: { 'application/json': new Array(100_000).fill(null) },
        }],
      }],
    });
    expect(el.notebook).to.be.a('string');
  });

  it('reports a lower-bound search result when one admitted cell exhausts the work budget', async () => {
    const el = document.createElement('lr-notebook-viewer') as LyraNotebookViewer;
    el.notebook = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{ cell_type: 'raw', source: 'x'.repeat(4_000_000) }],
    } as typeof el.notebook;

    const events: CustomEvent[] = [];
    el.addEventListener('lr-search-change', (event) => events.push(event));
    expect(await el.search('absent')).to.equal(0);
    expect(events.at(-1)?.detail).to.deep.include({
      matchCount: 0,
      matchCountExact: false,
      activeIndex: -1,
    });
  });

  for (const encoding of ['string', 'chunks'] as const) {
    it(`reports a lower-bound search result for oversized rich output encoded as ${encoding}`, async () => {
      const el = document.createElement('lr-notebook-viewer') as LyraNotebookViewer;
      const parts = ['<strong>Early result</strong>', '<!--', 'x'.repeat(4_000_000), '--><em>Later result</em>'];
      const rich = encoding === 'chunks' ? parts : parts.join('');
      el.notebook = {
        nbformat: 4, nbformat_minor: 5,
        cells: [
          { cell_type: 'code', id: 'output', source: '', outputs: [
            { output_type: 'display_data', data: { 'text/html': rich } },
          ] },
          { cell_type: 'raw', id: 'next', source: 'Early result and Later result' },
        ],
      } as typeof el.notebook;

      let searchChange: { matchCount: number; matchCountExact?: boolean; activeIndex: number } | undefined;
      el.addEventListener('lr-search-change', (event) => { searchChange = event.detail; });
      expect(await el.search('early result')).to.equal(1);
      expect(searchChange).to.deep.include({ matchCount: 1, matchCountExact: false, activeIndex: 0 });
      expect(await el.search('later result')).to.equal(0);
      expect(searchChange).to.deep.include({ matchCount: 0, matchCountExact: false, activeIndex: -1 });
    });
  }

  it('keeps stale, duplicate, and unloaded private transitions inert', async () => {
    const el = document.createElement('lr-notebook-viewer') as LyraNotebookViewer;
    const target = el as unknown as {
      generation: number;
      loadState: unknown;
      highlightedCells: Map<number, unknown>;
      parseInline(): void;
      loadFromSrc(): Promise<void>;
      setDoc(raw: unknown, generation: number): void;
      repaintHighlights(): void;
    };
    target.parseInline();
    await target.loadFromSrc();
    target.setDoc(NOTEBOOK, target.generation - 1);
    target.highlightedCells = new Map([[1, {}]]);
    target.loadState = { kind: 'idle' };
    target.repaintHighlights();
    expect(target.highlightedCells.size).to.equal(0);

    el.notebook = JSON.stringify(NOTEBOOK);
    const first = el.notebook;
    el.notebook = first;
    expect(el.notebook).to.equal(first);
  });
});

describe('template whitespace', () => {
  it('renders no template whitespace from a JSON output inside the pre-wrap output row', async () => {
    const notebook: NotebookDocument = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{
        cell_type: 'code',
        source: ['data'],
        outputs: [{ output_type: 'display_data', data: { 'application/json': '{"count": 2, "ready": true}' } }],
      }],
    };
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`);
    await waitUntil(() => rowRoot(el).querySelector('lr-json-viewer') !== null, 'the JSON output never rendered');
    const viewer = rowRoot(el).querySelector('lr-json-viewer') as HTMLElement & { updateComplete: Promise<boolean> };
    await viewer.updateComplete;
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
  });
});

it('keeps a raw cell source LTR-isolated and start-aligned under RTL', async () => {
  const wrapper = await fixture<HTMLElement>(
    html`<div dir="rtl" style="inline-size: 600px"><lr-notebook-viewer .notebook=${{ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [{ cell_type: 'raw', id: 'raw', source: 'const a = foo(1);', metadata: {} }] }}></lr-notebook-viewer></div>`,
  );
  const el = wrapper.querySelector('lr-notebook-viewer') as LyraNotebookViewer;
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part~="raw-source"]')));
  const raw = rowRoot(el).querySelector<HTMLElement>('[part~="raw-source"]')!;
  const style = getComputedStyle(raw);
  expect([style.direction, style.unicodeBidi]).to.deep.equal(['ltr', 'isolate']);
  const start = raw.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
  expect(glyphRect(raw, 'const').left - start).to.be.at.most(2);
  expect(glyphRect(raw, ';').left).to.be.greaterThan(glyphRect(raw, 'const').right);
});

describe('identity re-assignment', () => {
  it('does not re-parse or reset rendering when the identical notebook is re-assigned', async () => {
    const prototype = customElements.get('lr-notebook-viewer')!.prototype as unknown as {
      parseInline(...args: unknown[]): unknown;
    };
    const original = prototype.parseInline;
    let parses = 0;
    prototype.parseInline = function (this: unknown, ...args: unknown[]) {
      parses++;
      return original.apply(this, args);
    };
    try {
      const el = (await fixture(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`)) as LyraNotebookViewer;
      await el.updateComplete;
      const before = parses;
      el.notebook = NOTEBOOK;
      await el.updateComplete;
      el.notebook = el.notebook;
      await el.updateComplete;
      expect(parses).to.equal(before);
    } finally {
      prototype.parseInline = original;
    }
  });
});

describe('DOM moves', () => {
  it('keeps a src-loaded notebook across a same-task move, and reloads after a genuine reconnect', async () => {
    let fetches = 0;
    const original = window.fetch;
    window.fetch = (() => {
      fetches++;
      return Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: { get: () => null },
        text: () => Promise.resolve(JSON.stringify(NOTEBOOK)),
      } as unknown as Response);
    }) as typeof window.fetch;
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const el = (await fixture(html`<lr-notebook-viewer src="https://example.test/a.ipynb"></lr-notebook-viewer>`)) as LyraNotebookViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null && fetches === 1);
      await el.updateComplete;
      host.append(el); // a move: disconnect and reconnect within one task
      await twoFrames();
      expect(fetches).to.equal(1);
      expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
      el.remove();
      await aTimeout(0); // a genuine disconnect
      host.append(el);
      await waitUntil(() => fetches === 2);
    } finally {
      host.remove();
      window.fetch = original;
    }
  });
});

for (const tagName of ['scripture', 'script-note', 'stylesheet', 'style-note']) {
  it(`searches visible text inside the non-raw-text ${tagName} element`, async () => {
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', source: 'render()', outputs: [{
        output_type: 'display_data',
        data: { 'text/html': `<${tagName}>visible-needle</${tagName}>` },
      }] }],
    }}></lr-notebook-viewer>`);
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"]')?.textContent?.includes('visible-needle') === true);
    expect(await el.search('visible-needle')).to.equal(1);
  });
}

for (const tagName of ['script', 'style']) {
  it(`ignores a closing-tag prefix inside ${tagName} while searching only visible output`, async () => {
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', source: 'render()', outputs: [{
        output_type: 'display_data',
        data: { 'text/html': `<${tagName}>hidden-needle</${tagName}-note><p>still-hidden-needle</p></${tagName}><p>visible-needle</p>` },
      }] }],
    }}></lr-notebook-viewer>`);
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"]')?.textContent?.includes('visible-needle') === true);
    const output = rowRoot(el).querySelector('[part~="output"]')!.textContent;
    expect(output).not.to.include('hidden-needle');
    expect(await el.search('visible-needle')).to.equal(1);
    expect(await el.search('hidden-needle')).to.equal(0);
  });
}

for (const suffix of ['<!-- hidden-needle', '<partial hidden-needle', '<script>hidden-needle', '<style>hidden-needle</style']) {
  it(`keeps visible output searchable before incomplete markup (${suffix})`, async () => {
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', source: 'render()', outputs: [{
        output_type: 'display_data',
        data: { 'text/html': `<p>visible-needle</p>${suffix}` },
      }] }],
    }}></lr-notebook-viewer>`);
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"]')?.textContent?.includes('visible-needle') === true);
    expect(rowRoot(el).querySelector('[part~="output"]')!.textContent).not.to.include('hidden-needle');
    expect(await el.search('visible-needle')).to.equal(1);
    expect(await el.search('hidden-needle')).to.equal(0);
  });
}

for (const quote of ['"', "'"]) {
  it(`retains visible output after a quote inside an unquoted attribute (${quote})`, async () => {
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', source: 'render()', outputs: [{
        output_type: 'display_data',
        data: { 'text/html': `<p title=can${quote}t>visible-needle</p>` },
      }] }],
    }}></lr-notebook-viewer>`);
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"]')?.textContent?.includes('visible-needle') === true);
    expect(await el.search('visible-needle')).to.equal(1);
  });

  it(`does not search quoted attribute text after a greater-than character (${quote})`, async () => {
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'code', source: 'render()', outputs: [{
        output_type: 'display_data',
        data: { 'text/html': `<p title=${quote}hidden > attribute-needle${quote}>visible-needle</p>` },
      }] }],
    }}></lr-notebook-viewer>`);
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"]')?.textContent?.includes('visible-needle') === true);
    expect(rowRoot(el).querySelector('[part~="output"]')!.textContent).not.to.include('attribute-needle');
    expect(await el.search('visible-needle')).to.equal(1);
    expect(await el.search('attribute-needle')).to.equal(0);
  });

  for (const tagName of ['script', 'style']) {
    it(`skips a quoted greater-than character in the ${tagName} closing tag (${quote})`, async () => {
      const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{
        nbformat: 4, nbformat_minor: 5,
        cells: [{ cell_type: 'code', source: 'render()', outputs: [{
          output_type: 'display_data',
          data: { 'text/html': `<${tagName}>hidden-needle</${tagName} title=${quote}> attribute-needle${quote}><p>visible-needle</p>` },
        }] }],
      }}></lr-notebook-viewer>`);
      await waitUntil(() => rowRoot(el).querySelector('[part~="output"]')?.textContent?.includes('visible-needle') === true);
      expect(rowRoot(el).querySelector('[part~="output"]')!.textContent).not.to.include('attribute-needle');
      expect(await el.search('visible-needle')).to.equal(1);
      expect(await el.search('attribute-needle')).to.equal(0);
    });
  }
}

describe('notebook record ownership and aggregate limits', () => {
  it('owns null-prototype records and keeps their original visible text searchable', async () => {
    const source = ['visible original'];
    const cell = Object.assign(Object.create(null), { cell_type: 'raw', source });
    const language = Object.assign(Object.create(null), { name: 'python' });
    const metadata = Object.assign(Object.create(null), { language_info: language });
    const notebook = Object.assign(Object.create(null), { nbformat: 4, nbformat_minor: 5, cells: [cell], metadata });
    const el = document.createElement('lr-notebook-viewer') as LyraNotebookViewer;
    el.notebook = notebook;
    source[0] = 'mutated later';
    language.name = 'javascript';
    const snapshot = el.notebook as NotebookDocument;
    expect(Object.getPrototypeOf(snapshot)).to.equal(Object.prototype);
    expect(Object.isFrozen(snapshot.metadata!.language_info)).to.be.true;
    expect(Object.isFrozen(snapshot.cells[0])).to.be.true;
    expect(snapshot.metadata!.language_info).to.deep.equal({ name: 'python' });
    expect(await el.search('visible original')).to.equal(1);
    expect(await el.search('mutated later')).to.equal(0);
  });

  it('rejects class and constructor-accessor roots without evaluating their properties, then recovers', async () => {
    class NotebookInstance {
      nbformat = 4;
      nbformat_minor = 5;
      cells = [{ cell_type: 'raw', source: 'hidden instance' }];
    }
    let constructorReads = 0;
    const prototype = Object.defineProperty({}, 'constructor', {
      get() { constructorReads++; throw new Error('constructor must not execute'); },
    });
    const accessorRoot = Object.assign(Object.create(prototype), {
      nbformat: 4, nbformat_minor: 5, cells: [{ cell_type: 'raw', source: 'hidden accessor' }],
    });
    const el = document.createElement('lr-notebook-viewer') as LyraNotebookViewer;
    for (const rejected of [new NotebookInstance(), accessorRoot]) {
      el.notebook = rejected as NotebookDocument;
      expect(el.notebook).to.deep.equal({});
      expect(await el.search('hidden')).to.equal(0);
    }
    expect(constructorReads).to.equal(0);
    el.notebook = { nbformat: 4, nbformat_minor: 5, cells: [{ cell_type: 'raw', source: 'recovered record' }] };
    expect(await el.search('recovered record')).to.equal(1);
  });

  it('applies one node budget across sibling metadata arrays and replaces rejected input atomically', async () => {
    const el = document.createElement('lr-notebook-viewer') as LyraNotebookViewer;
    const valid: NotebookDocument = {
      nbformat: 4, nbformat_minor: 5, cells: [{ cell_type: 'raw', source: 'retained record' }],
    };
    el.notebook = valid;
    expect(await el.search('retained record')).to.equal(1);
    el.notebook = {
      ...valid,
      metadata: { first: new Array(50_000).fill(null), second: new Array(50_000).fill(null) },
    } as NotebookDocument;
    expect(el.notebook).to.deep.equal({});
    expect(await el.search('retained record')).to.equal(0);
    el.notebook = valid;
    expect(await el.search('retained record')).to.equal(1);
  });
});

it('finds visible stream and traceback text across ANSI style changes', async () => {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{
    nbformat: 4, nbformat_minor: 5,
    cells: [{ cell_type: 'code', source: '', outputs: [
      { output_type: 'error', ename: 'ValueError', evalue: 'bad input', traceback: ['stack\x1b[31mframe\x1b[0m'] },
      { output_type: 'stream', name: 'stderr', text: ['part\x1b[3', '2mition\x1b[0m'] },
    ] }],
  }}></lr-notebook-viewer>`);
  for (const query of ['ValueError', 'bad input', 'stackframe', 'partition']) {
    expect(await el.search(query), query).to.equal(1);
  }
  expect(await el.search('[31m')).to.equal(0);
});

it('draws the load-failure block without an inline-start danger bar', async () => {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
  const errorPromise = oneEvent(el, 'lr-render-error');
  el.notebook = { nbformat: 4, nbformat_minor: 5, cells: [{ cell_type: 'heading' }] } as never;
  await errorPromise;
  await el.updateComplete;
  const error = getComputedStyle(el.shadowRoot!.querySelector('[part="error"]')!);
  expect([error.borderInlineStartWidth, error.paddingInlineStart, error.textAlign]).to.deep.equal(['0px', error.paddingInlineEnd, 'center']);
});
