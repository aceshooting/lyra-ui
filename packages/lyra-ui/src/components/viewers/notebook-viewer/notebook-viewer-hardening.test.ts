import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-notebook-viewer.js';
import type { LyraNotebookViewer } from '../../lr-notebook-viewer.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { VIEWER_SEARCH_WORK_LIMIT } from '../viewer-search-limits.js';

type NotebookDocument = Exclude<LyraNotebookViewer['notebook'], string | undefined>;

function rowRoot(el: LyraNotebookViewer): ShadowRoot {
  return el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
}

async function mount(notebook: unknown): Promise<LyraNotebookViewer> {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${notebook as NotebookDocument}></lr-notebook-viewer>`);
  await waitUntil(() => (el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="cell"]').length ?? 0) > 0, 'cells did not render');
  return el;
}

function codeCell(outputs: unknown[], source = 'x', id = 'c1') {
  return { cell_type: 'code', id, source, metadata: {}, execution_count: 1, outputs };
}

afterEach(() => {
  __setDompurifyImporterForTesting();
});

describe('lr-notebook-viewer hardening', () => {
  it('keeps a composed code block lr-load from reaching the notebook load contract', async () => {
    const el = await mount({ nbformat: 4, nbformat_minor: 5, metadata: { language_info: { name: 'python' } }, cells: [codeCell([], 'print(1)')] });
    await waitUntil(() => rowRoot(el).querySelector('lr-code-block') !== null, 'the code block did not render');
    const leaked: unknown[] = [];
    el.addEventListener('lr-load', (event) => { leaked.push((event as CustomEvent).detail); });
    rowRoot(el).querySelector('lr-code-block')!.dispatchEvent(new CustomEvent('lr-load', { bubbles: true, composed: true, detail: { highlighted: true } }));
    expect(leaked).to.deep.equal([]);
  });

  it('keeps script text hidden after a length-expanding lowercase character', async () => {
    const el = await mount({
      nbformat: 4, nbformat_minor: 5,
      cells: [codeCell([{ output_type: 'display_data', data: { 'text/html': 'İ<script>secretcall()</script><b>shownvalue</b>' } }])],
    });
    expect(await el.search('secretcall')).to.equal(0);
    expect(await el.search('shownvalue')).to.equal(1);
  });

  // Leading filler cells keep the heavy output outside the rendered virtual window.
  const filler = Array.from({ length: 60 }, (_, index) => ({ cell_type: 'raw', id: `f${index}`, source: `filler ${index}`, metadata: {} }));

  async function searchPast(...outputs: unknown[]) {
    const el = await mount({
      nbformat: 4, nbformat_minor: 5,
      cells: [
        ...filler,
        codeCell(outputs, 'first'),
        { cell_type: 'raw', id: 'r1', source: 'needle', metadata: {} },
      ],
    });
    let exact: boolean | undefined;
    el.addEventListener('lr-search-change', event => { exact = event.detail.matchCountExact; });
    const count = await el.search('needle');
    return { count, exact };
  }

  function comment(length: number) {
    const text = `<!--${'x'.repeat(length - '<!---->'.length)}-->`;
    return { output_type: 'display_data', data: { 'text/html': text } };
  }

  it('charges stripped markup against the search work ceiling', async () => {
    const length = VIEWER_SEARCH_WORK_LIMIT / 2 + 1;
    expect(await searchPast(comment(length), comment(length))).to.deep.equal({ count: 0, exact: false });
  });

  it('charges stripped ANSI escapes against the search work ceiling', async () => {
    const stream = { output_type: 'stream', name: 'stdout', text: '\u001b[0m'.repeat(1_100_000) };
    expect(await searchPast(stream)).to.deep.equal({ count: 0, exact: false });
  });

  it('charges the JSON root and both empty containers even though they have no searchable text', async () => {
    const half = VIEWER_SEARCH_WORK_LIMIT / 2;
    const json = { output_type: 'display_data', data: { 'application/json': [[], {}] } };
    expect(await searchPast(comment(half), comment(half - 2), json)).to.deep.equal({ count: 0, exact: false });
    expect(await searchPast(comment(half), comment(half - 3), json)).to.deep.equal({ count: 1, exact: true });
  });

  it('treats a non-string search query as empty instead of throwing', async () => {
    const el = await mount({ nbformat: 4, nbformat_minor: 5, cells: [codeCell([], 'value')] });
    expect(await el.search(42 as unknown as string)).to.equal(0);
    expect(await el.search(null as unknown as string)).to.equal(0);
    expect(await el.search('value')).to.equal(1);
  });

  it('renders a sanitizer fallback inside one output part', async () => {
    expectDevWarning('lyra-dompurify-unavailable');
    __setDompurifyImporterForTesting(() => Promise.resolve(null));
    const el = await mount({
      nbformat: 4, nbformat_minor: 5,
      cells: [codeCell([{ output_type: 'display_data', data: { 'text/html': '<b>Chart</b>', 'text/plain': 'Chart fallback' } }])],
    });
    await waitUntil(() => rowRoot(el).textContent?.includes('Chart fallback') ?? false, 'fallback did not render');
    expect(rowRoot(el).querySelectorAll('[part~="output"] [part~="output"]').length).to.equal(0);
    expect(rowRoot(el).querySelectorAll('[part~="output"]').length).to.equal(1);
  });

  it('forwards strings overrides to composed markdown, code and JSON children', async () => {
    const el = await mount({
      nbformat: 4, nbformat_minor: 5,
      cells: [
        { cell_type: 'markdown', id: 'm1', source: 'Text', metadata: {} },
        codeCell([{ output_type: 'execute_result', data: { 'application/json': { a: 1 } } }], 'x', 'c2'),
      ],
    });
    el.strings = { copy: 'Copier', copiedToClipboard: 'Copie' };
    await el.updateComplete;
    for (const tagName of ['lr-markdown', 'lr-code-block', 'lr-json-viewer']) {
      await waitUntil(() => rowRoot(el).querySelector(tagName) !== null, `${tagName} did not render`);
      const child = rowRoot(el).querySelector(tagName) as unknown as { strings: LyraLocaleStrings };
      expect(child.strings.copy, tagName).to.equal('Copier');
    }
  });

  it('paints a resolvable highlight behind more than 100 unresolved entries', async () => {
    const el = await mount({
      nbformat: 4, nbformat_minor: 5,
      cells: [{ cell_type: 'raw', id: 'target', source: 'Target', metadata: {} }],
    });
    el.highlights = [
      ...Array.from({ length: 150 }, (_, index) => ({ id: `missing-${index}`, anchor: { kind: 'fragment' as const, id: `missing-${index}` } })),
      { id: 'real', anchor: { kind: 'fragment' as const, id: 'target' } },
    ];
    await el.updateComplete;
    await waitUntil(() => rowRoot(el).querySelector('[part~="cell-highlighted"]') !== null, 'the resolvable highlight was not painted');
  });
});
