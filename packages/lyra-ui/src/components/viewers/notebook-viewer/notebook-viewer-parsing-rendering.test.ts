import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-notebook-viewer.js';
import type { LyraNotebookViewer } from '../../lr-notebook-viewer.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import { type NotebookDocument, NOTEBOOK, rowRoot } from '../../../../test/notebook-viewer-fixtures.js';

afterEach(() => {
  __setDompurifyImporterForTesting();
});

expectLocaleFallback('tr', ['loadingDocument', 'notebookViewerInPromptEmpty', 'notebookViewerLabel', 'notebookViewerRawCell']);

describe('defaults', () => {
  it('defaults to empty src/notebook/name, outputCollapseLines 40', async () => {
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    expect(el.src).to.equal('');
    expect(el.notebook).to.be.undefined;
    expect(el.source).to.equal(null);
    expect(el.outputCollapseLines).to.equal(40);
  });

  it('exposes a readonly discriminated effective-source snapshot', () => {
    const el = document.createElement('lr-notebook-viewer') as LyraNotebookViewer;
    el.src = 'https://example.test/fallback.ipynb';
    expect(el.source).to.deep.equal({ kind: 'url', url: 'https://example.test/fallback.ipynb' });
    el.notebook = '';
    expect(el.source).to.deep.equal({ kind: 'inline', value: '' });
    el.notebook = undefined;
    expect(el.source).to.deep.equal({ kind: 'url', url: 'https://example.test/fallback.ipynb' });
  });

  it('does not throw when source is assigned, e.g. from a lit-html property binding', async () => {
    const el = (await fixture(html`<lr-notebook-viewer src="https://example.test/a.ipynb"></lr-notebook-viewer>`)) as LyraNotebookViewer;
    expect(el.source).to.deep.equal({ kind: 'url', url: 'https://example.test/a.ipynb' });
    expect(() => {
      (el as unknown as { source: unknown }).source = { kind: 'inline', value: 'x' };
    }).to.not.throw();
    // The assignment is inert -- source stays live-derived from src/notebook.
    expect(el.source).to.deep.equal({ kind: 'url', url: 'https://example.test/a.ipynb' });
  });

  it('synchronously owns and freezes parsed notebook assignments', () => {
    const el = document.createElement('lr-notebook-viewer') as LyraNotebookViewer;
    const source = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{ cell_type: 'markdown', source: ['before'] }],
    };

    el.notebook = source as typeof el.notebook;
    source.cells[0]!.source[0] = 'after';
    source.cells.push({ cell_type: 'markdown', source: ['later'] });

    const snapshot = el.notebook;
    expect(snapshot).not.to.equal(source);
    expect(typeof snapshot).to.equal('object');
    if (typeof snapshot !== 'object' || snapshot === null) throw new Error('expected parsed notebook');
    expect(snapshot.cells.length).to.equal(1);
    expect(snapshot.cells[0]!.source).to.deep.equal(['before']);
    expect(Object.isFrozen(snapshot)).to.be.true;
    expect(Object.isFrozen(snapshot.cells)).to.be.true;
    expect(Object.isFrozen(snapshot.cells[0])).to.be.true;
    expect(Object.isFrozen(snapshot.cells[0]!.source)).to.be.true;
  });
});

describe('parsing and rendering', () => {
  it('renders one row per cell and fires lr-load with cellCount and language', async () => {
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    const eventPromise = oneEvent(el, 'lr-load');
    el.notebook = NOTEBOOK;
    const event = await eventPromise;
    expect(event.detail).to.deep.equal({ cellCount: 3, language: 'python' });
    // lr-virtual-list measures its own viewport asynchronously (ResizeObserver), so its first
    // paint after this element's own updateComplete can still be an empty window.
    await waitUntil(() => rowRoot(el).querySelectorAll('[part~="cell"]').length > 0);
    const cells = [...rowRoot(el).querySelectorAll('[part~="cell"]')];
    expect(cells.length).to.equal(3);
    expect(cells[0]!.getAttribute('data-cell-type')).to.equal('markdown');
    expect(cells[1]!.getAttribute('data-cell-type')).to.equal('code');
    expect(cells[2]!.getAttribute('data-cell-type')).to.equal('raw');
  });

  it('renders a markdown cell through lr-markdown and a code cell through lr-code-block', async () => {
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelectorAll('[part~="cell"]').length > 0);
    const cells = [...rowRoot(el).querySelectorAll('[part~="cell"]')];
    expect(cells[0]!.querySelector('lr-markdown')).to.exist;
    expect(cells[1]!.querySelector('lr-code-block')).to.exist;
    expect((cells[1]!.querySelector('lr-code-block') as HTMLElement).getAttribute('language')).to.equal('python');
  });

  it('renders a stream output tinted by stream name and a stdout/stderr data attribute', async () => {
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${NOTEBOOK}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"]') !== null);
    const output = rowRoot(el).querySelector('[part~="output"]')!;
    expect(output.getAttribute('data-output-type')).to.equal('stream');
    expect(output.getAttribute('data-stream')).to.equal('stdout');
    expect(output.textContent).to.include('hi');
  });

  it('renders an error output with the localized label as its own element, not string-joined onto the traceback', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'x', execution_count: 1, metadata: {},
        outputs: [{ output_type: 'error', ename: 'NameError', evalue: "name 'x' is not defined", traceback: ['Traceback line 1'] }],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"][data-output-type="error"]') !== null);
    const output = rowRoot(el).querySelector('[part~="output"][data-output-type="error"]')!;
    const label = output.querySelector('[part="error-output-label"]')!;
    expect((label) != null).to.equal(true);
    expect(label.textContent).to.equal('Error');
    expect(output.textContent).to.include("NameError: name 'x' is not defined");
    expect(output.textContent).to.include('Traceback line 1');
    // no hardcoded "<label>: " joiner between the label and the data
    expect(output.textContent).to.not.include('Error: NameError');
  });

  it('interprets ANSI SGR codes in a stream output as styled spans, stripping the escape sequences', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'print(x)', execution_count: 1, metadata: {},
        outputs: [{ output_type: 'stream', name: 'stdout', text: '[31mred text[0m plain' }],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"]') !== null);
    const output = rowRoot(el).querySelector('[part~="output"]')!;
    expect(output.textContent).to.equal('red text plain');
    const styledSpan = output.querySelector('span')!;
    expect((styledSpan) != null).to.equal(true);
    expect(styledSpan.textContent).to.equal('red text');
    expect(styledSpan.style.color).to.equal('var(--lr-terminal-color-red)');
  });

  it('interprets ANSI SGR codes in an error traceback the same way', async () => {
    const notebook = {
      nbformat: 4, nbformat_minor: 5,
      cells: [{
        cell_type: 'code', id: 'c1', source: 'x', execution_count: 1, metadata: {},
        outputs: [{
          output_type: 'error', ename: 'NameError', evalue: "name 'x' is not defined",
          traceback: ['[1mbold frame[0m plain frame'],
        }],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`)) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelector('[part~="output"][data-output-type="error"]') !== null);
    const output = rowRoot(el).querySelector('[part~="output"][data-output-type="error"]')!;
    expect(output.textContent).to.include('bold frame plain frame');
    const styledSpan = [...output.querySelectorAll('span')].find((s) => s.textContent === 'bold frame');
    expect((styledSpan) != null).to.equal(true);
    expect(styledSpan!.style.fontWeight).to.equal('bold');
  });

  it('rejects an unsupported nbformat major version with the localized error', async () => {
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    el.notebook = { nbformat: 3, nbformat_minor: 0, cells: [] };
    await eventPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')).to.exist;
  });

  it('rejects malformed notebook shape as invalid', async () => {
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    (el as unknown as { notebook: unknown }).notebook = { not: 'a notebook' };
    await eventPromise;
    expect(el.shadowRoot!.querySelector('[part="error"]')).to.exist;
  });

  it('rejects malformed nested cell/output shapes without rejecting updateComplete', async () => {
    const malformed = [
      { nbformat: 4, nbformat_minor: 5, cells: [null] },
      { nbformat: 4, nbformat_minor: 5, cells: [{ cell_type: 'raw', source: 42 }] },
      {
        nbformat: 4,
        nbformat_minor: 5,
        cells: [{
          cell_type: 'code',
          source: '',
          outputs: [{ output_type: 'display_data', data: { 'application/json': '{bad json' } }],
        }],
      },
    ];
    for (const notebook of malformed) {
      const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
      const errorPromise = oneEvent(el, 'lr-render-error');
      el.notebook = notebook as never;
      await errorPromise;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
        'This file is not a valid Jupyter notebook.',
      );
    }
  });

  it('rejects invalid notebook cell fields, output fields, and MIME payloads independently', async () => {
    const codeCell = (overrides: Record<string, unknown> = {}) => ({
      cell_type: 'code',
      source: '',
      ...overrides,
    });
    const output = (overrides: Record<string, unknown>) =>
      codeCell({ outputs: [{ output_type: 'display_data', ...overrides }] });
    const oversizedArray = new Array(100_001);
    const malformed: Array<[string, unknown]> = [
      ['null notebook', null],
      ['unknown cell type', codeCell({ cell_type: 'heading' })],
      ['non-string cell id', codeCell({ id: 42 })],
      ['fractional execution count', codeCell({ execution_count: 1.5 })],
      ['negative execution count', codeCell({ execution_count: -1 })],
      ['non-array outputs', codeCell({ outputs: {} })],
      ['null output', codeCell({ outputs: [null] })],
      ['unknown output type', codeCell({ outputs: [{ output_type: 'unknown' }] })],
      ['mixed text array', codeCell({ outputs: [{ output_type: 'stream', text: ['ok', 42] }] })],
      ['mixed traceback array', codeCell({
        outputs: [{ output_type: 'error', traceback: ['frame', false] }],
      })],
      ['non-string error name', output({ ename: 42 })],
      ['non-string error value', output({ evalue: 42 })],
      ['unknown stream name', codeCell({
        outputs: [{ output_type: 'stream', name: 'console', text: 'message' }],
      })],
      ['null MIME bundle', output({ data: null })],
      ['array MIME bundle', output({ data: [] })],
      ['non-finite JSON number', output({ data: { 'application/json': Number.NaN } })],
      ['unsupported MIME payload', output({ data: { 'application/octet-stream': Symbol('bytes') } })],
      ['oversized JSON array', output({ data: { 'application/json': oversizedArray } })],
    ];

    for (const [description, cell] of malformed) {
      const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
      const errorPromise = oneEvent(el, 'lr-render-error');
      el.notebook = (cell === null
        ? cell
        : { nbformat: 4, nbformat_minor: 5, cells: [cell] }) as never;
      await errorPromise;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')?.textContent,
        description,
      ).to.equal('This file is not a valid Jupyter notebook.');
    }
  });

  it('rejects coerced enum values and malformed language metadata before load', async () => {
    const cell = { cell_type: 'code', source: '' };
    const malformed = [
      { ...NOTEBOOK, cells: [{ ...cell, cell_type: ['code'] }] },
      { ...NOTEBOOK, cells: [{ ...cell, outputs: [{ output_type: ['stream'], text: 'x' }] }] },
      ...[null, [], 'python', { language_info: null }, { language_info: [] },
        { language_info: { name: 42 } }, { kernelspec: { language: {} } }]
        .map((metadata) => ({ ...NOTEBOOK, metadata })),
    ];
    for (const notebook of malformed) {
      for (const value of [notebook, JSON.stringify(notebook)]) {
        const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
        let loads = 0;
        el.addEventListener('lr-load', () => loads++);
        el.notebook = value as never;
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
          'This file is not a valid Jupyter notebook.',
        );
        expect(loads).to.equal(0);
      }
    }
    for (const metadata of [{}, { language_info: { name: 'python' } },
      { kernelspec: { language: 'julia' } }, { custom: { unconstrained: true } }]) {
      const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
      const loaded = oneEvent(el, 'lr-load');
      el.notebook = { nbformat: 4, nbformat_minor: 5, cells: [], metadata };
      const event = await loaded as CustomEvent<{ language: string }>;
      expect(event.detail.language).to.be.a('string');
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    }
  });

  it('accepts dense text arrays and bounded JSON values without inspecting inherited properties', async () => {
    const inheritedPayload = Object.create({ ignored: Symbol('inherited') }) as Record<string, unknown>;
    inheritedPayload['own'] = true;
    const notebook = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{
        cell_type: 'code',
        source: ['print(', '"ok"', ')'],
        outputs: [
          { output_type: 'stream', name: 'stdout', text: ['first', ' second'] },
          {
            output_type: 'display_data',
            data: {
              'application/json': '{"count": 2, "ready": true, "empty": null}',
              'application/x-custom+json': inheritedPayload,
            },
          },
        ],
      }],
    };
    const el = (await fixture(
      html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`,
    )) as LyraNotebookViewer;
    await waitUntil(() => rowRoot(el).querySelectorAll('[part~="output"]').length === 2);
    expect(rowRoot(el).textContent).to.include('first second');
    const snapshot = el.notebook as {
      readonly cells: readonly {
        readonly outputs?: readonly {
          readonly data?: Readonly<Record<string, unknown>>;
        }[];
      }[];
    };
    const snapshotPayload = snapshot.cells[0]!.outputs![1]!.data![
      'application/x-custom+json'
    ] as Readonly<Record<string, unknown>>;
    inheritedPayload['own'] = false;
    expect(snapshot).not.to.equal(notebook);
    expect(snapshotPayload).to.deep.equal({ own: true });
    expect(Object.getPrototypeOf(snapshotPayload)).to.equal(Object.prototype);
    expect(Object.isFrozen(snapshot)).to.be.true;
    expect(Object.isFrozen(snapshot.cells)).to.be.true;
    expect(Object.isFrozen(snapshotPayload)).to.be.true;
  });

  it('rejects notebook accessors without invoking them', async () => {
    let getterReads = 0;
    const payload = Object.create({ ignored: true }) as Record<string, unknown>;
    Object.defineProperty(payload, 'own', {
      enumerable: true,
      get() {
        getterReads += 1;
        return true;
      },
    });
    const notebook = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{
        cell_type: 'code',
        source: '',
        outputs: [{
          output_type: 'display_data',
          data: { 'application/x-custom+json': payload },
        }],
      }],
    };
    const el = (await fixture(
      html`<lr-notebook-viewer></lr-notebook-viewer>`,
    )) as LyraNotebookViewer;
    const errorPromise = oneEvent(el, 'lr-render-error');

    el.notebook = notebook as never;
    await errorPromise;

    expect(getterReads).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
      'This file is not a valid Jupyter notebook.',
    );
  });

  it('atomically rejects cycles outside the fields traversed by nbformat validation', async () => {
    const metadata: { language_info?: unknown } = {};
    metadata.language_info = metadata;
    const el = (await fixture(
      html`<lr-notebook-viewer></lr-notebook-viewer>`,
    )) as LyraNotebookViewer;
    let loadCount = 0;
    el.addEventListener('lr-load', () => loadCount++);
    const errorPromise = oneEvent(el, 'lr-render-error');

    el.notebook = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [],
      metadata,
    } as never;
    await errorPromise;

    expect(loadCount).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
      'This file is not a valid Jupyter notebook.',
    );
  });

  it('rejects sparse cell arrays supplied as public values or serialized with null holes', async () => {
    const validCell = { cell_type: 'raw', id: 'raw1', source: 'plain text', metadata: {} };
    const sparseCells = [validCell, validCell];
    delete sparseCells[1];
    const values: unknown[] = [
      { nbformat: 4, nbformat_minor: 5, cells: sparseCells },
      JSON.stringify({ nbformat: 4, nbformat_minor: 5, cells: [validCell, null] }),
    ];
    for (const notebook of values) {
      const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
      const errorPromise = oneEvent(el, 'lr-render-error');
      el.notebook = notebook as never;
      await errorPromise;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
        'This file is not a valid Jupyter notebook.',
      );
    }
  });

  it('rejects sparse nested public arrays without firing lr-load', async () => {
    const sparse = (value: unknown): unknown[] => {
      const values = [value, value];
      delete values[1];
      return values;
    };
    const validStream = { output_type: 'stream', name: 'stdout', text: 'ok' };
    const notebooks = [
      {
        nbformat: 4, nbformat_minor: 5,
        cells: [{ cell_type: 'raw', source: sparse('plain text') }],
      },
      {
        nbformat: 4, nbformat_minor: 5,
        cells: [{ cell_type: 'code', source: '', outputs: sparse(validStream) }],
      },
      {
        nbformat: 4, nbformat_minor: 5,
        cells: [{
          cell_type: 'code',
          source: '',
          outputs: [{ output_type: 'stream', name: 'stdout', text: sparse('line') }],
        }],
      },
      {
        nbformat: 4, nbformat_minor: 5,
        cells: [{
          cell_type: 'code',
          source: '',
          outputs: [{ output_type: 'error', ename: 'Error', evalue: 'bad', traceback: sparse('frame') }],
        }],
      },
    ];
    for (const notebook of notebooks) {
      const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
      let loadCount = 0;
      let errorCount = 0;
      el.addEventListener('lr-load', () => loadCount++);
      el.addEventListener('lr-render-error', () => errorCount++);
      el.notebook = notebook as never;
      await el.updateComplete;
      expect(loadCount).to.equal(0);
      expect(errorCount).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
        'This file is not a valid Jupyter notebook.',
      );
    }
  });

  it('rejects pathologically deep JSON output without overflowing the JavaScript stack', async () => {
    const payload: Record<string, unknown> = {};
    let cursor = payload;
    for (let depth = 0; depth < 120_000; depth++) {
      const child: Record<string, unknown> = {};
      cursor['child'] = child;
      cursor = child;
    }
    const notebook = {
      nbformat: 4,
      nbformat_minor: 5,
      cells: [{
        cell_type: 'code',
        source: '',
        outputs: [{ output_type: 'display_data', data: { 'application/json': payload } }],
      }],
    };
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    const errorPromise = oneEvent(el, 'lr-render-error');
    expect(() => { el.notebook = notebook as never; }).to.not.throw();
    const event = await errorPromise;
    await el.updateComplete;
    expect(event.detail.error).to.not.be.instanceOf(RangeError);
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(
      'This file is not a valid Jupyter notebook.',
    );
  });

  it('parses a JSON string passed to notebook, winning over src', async () => {
    const el = (await fixture(html`<lr-notebook-viewer src="https://example.test/should-not-fetch.ipynb"></lr-notebook-viewer>`)) as LyraNotebookViewer;
    el.notebook = JSON.stringify(NOTEBOOK);
    await waitUntil(() => (el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="cell"]').length ?? 0) > 0);
    expect(rowRoot(el).querySelectorAll('[part~="cell"]').length).to.equal(3);
  });

  it('rejects a malformed JSON string passed to notebook, surfacing the invalid-notebook error', async () => {
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    el.notebook = '{not valid json';
    const event = await eventPromise;
    expect(event.detail.error).to.exist;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This file is not a valid Jupyter notebook.');
  });

  it('rejects a notebook with more cells than the MAX_CELLS cap', async () => {
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    const cells: NotebookDocument['cells'] = Array.from(
      { length: 2001 },
      (_value, index) => ({ cell_type: 'code', id: `c${index}`, source: '' }),
    );
    const eventPromise = oneEvent(el, 'lr-render-error');
    el.notebook = { nbformat: 4, nbformat_minor: 5, cells };
    const event = await eventPromise;
    expect(event.detail.error).to.exist;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This notebook has too many cells to display.');
  });

  it('accepts a valid notebook with zero cells, firing lr-load with cellCount 0 and rendering an empty virtualized list', async () => {
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    const eventPromise = oneEvent(el, 'lr-load');
    el.notebook = { nbformat: 4, nbformat_minor: 5, cells: [] };
    const event = await eventPromise;
    expect(event.detail).to.deep.equal({ cellCount: 0, language: '' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(rowRoot(el).querySelectorAll('[part~="cell"]').length).to.equal(0);
  });

  it('rejects a valid major with an unsupported minor version, interpolating the version into the localized message', async () => {
    // The sibling "unsupported nbformat major version" test above always fails on the major-mismatch
    // arm of `raw.nbformat !== SUPPORTED_MAJOR || !SUPPORTED_MINORS.includes(raw.nbformat_minor)`
    // short-circuiting before the minor check ever runs -- this exercises the second arm directly,
    // and also asserts the interpolated `{version}` text, which no existing test does.
    const el = (await fixture(html`<lr-notebook-viewer></lr-notebook-viewer>`)) as LyraNotebookViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    el.notebook = { nbformat: 4, nbformat_minor: 99, cells: [] };
    const event = await eventPromise;
    expect(event.detail.error).to.exist;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
      'Notebook format 4.99 is not supported.',
    );
    el.strings = { notebookViewerUnsupportedVersion: 'Unsupported version {version}' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Unsupported version 4.99');
  });
});
