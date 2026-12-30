import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-notebook-viewer.js';
import type { LyraNotebookViewer } from '../../lr-notebook-viewer.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';

type Notebook = Exclude<LyraNotebookViewer['notebook'], string | undefined>;
type Output = NonNullable<Notebook['cells'][number]['outputs']>[number];

const doc = (outputs: unknown[], extra: Partial<Notebook['cells'][number]> = {}): Notebook => ({
  nbformat: 4, nbformat_minor: 5,
  cells: [{ cell_type: 'code', source: 'x', outputs: outputs as Output[], ...extra }],
});

function rows(el: LyraNotebookViewer): ShadowRoot {
  return el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!.shadowRoot!;
}

async function mount(notebook: Notebook | string): Promise<LyraNotebookViewer> {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`);
  await waitUntil(() => (el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="cell"]').length ?? 0) > 0);
  return el;
}

describe('lr-notebook-viewer content remediation', () => {
  it('keeps a string traceback as one line in render and search', async () => {
    const el = await mount(doc([{ output_type: 'error', ename: 'E', evalue: 'v', traceback: 'Trace line' }]));
    expect(rows(el).querySelector('[part~="output-error"]')!.textContent).to.include('Trace line');
    expect(await el.search('Trace line')).to.equal(1);
  });

  it('keeps the danger tone on unstyled error text and keeps inverse text visible', async () => {
    const el = await mount(doc([{ output_type: 'stream', name: 'stderr', text: 'plain\u001b[7minverse' }]));
    const output = rows(el).querySelector<HTMLElement>('[part~="output-error"]')!;
    const spans = [...output.querySelectorAll<HTMLElement>('span')].filter(span => !span.getAttribute('part'));
    const plain = spans.find(span => span.textContent === 'plain')!;
    const inverse = spans.find(span => span.textContent === 'inverse')!;
    expect(getComputedStyle(plain).color).to.equal(getComputedStyle(output).color);
    expect(getComputedStyle(inverse).color).not.to.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(inverse).color).not.to.equal(getComputedStyle(inverse).backgroundColor);
  });

  it('falls through MIME payloads of the wrong type and renders falsy JSON values', async () => {
    const el = await mount(doc([
      { output_type: 'display_data', data: { 'image/png': [], 'text/plain': 'fallback text' } },
      { output_type: 'execute_result', data: { 'application/json': 0 } },
    ]));
    expect(rows(el).querySelectorAll('img').length).to.equal(0);
    expect(rows(el).textContent).to.include('fallback text');
    expect(rows(el).querySelectorAll('lr-json-viewer').length).to.equal(1);
  });

  it('searches the rendered plain text across split ANSI changes and skips invalid text payloads', async () => {
    const el = await mount(doc([
      { output_type: 'execute_result', data: { 'text/plain': ['fore\x1b[3', '1mcast\x1b[0m'] } },
      { output_type: 'display_data', data: { 'text/plain': ['invisible', 4] } },
    ]));
    expect(rows(el).textContent).to.include('forecast');
    expect(rows(el).textContent).not.to.include('invisible');
    expect(await el.search('forecast')).to.equal(1);
    expect(await el.search('[31m')).to.equal(0);
    expect(await el.search('invisible')).to.equal(0);
  });

  it('charges each empty plain-text entry against the search budget without adding separators', async () => {
    // The source and its folded copy leave 20 units. The output and its folded copy need 16.
    const source = 'x'.repeat(1_999_990);
    for (const [parts, count] of [
      [['nee', '', '', '', '', 'dle'], 1],
      [[...Array<string>(32).fill(''), 'needle'], 0],
    ] as const) {
      const el = document.createElement('lr-notebook-viewer');
      el.notebook = doc([{ output_type: 'display_data', data: { 'text/plain': parts } }], { source });
      const changed = oneEvent(el, 'lr-search-change');
      expect(await el.search('needle')).to.equal(count);
      expect((await changed).detail).to.deep.include({ matchCount: count, matchCountExact: count === 1 });
    }
  });

  it('keeps the collapse boundary for trailing empty lines and a disabled limit', async () => {
    const el = await mount(doc([{ output_type: 'stream', text: 'one\ntwo\n' }]));
    const toggle = () => rows(el).querySelector('[part="output-toggle"]');
    el.outputCollapseLines = 2;
    await el.updateComplete;
    expect(toggle()?.getAttribute('aria-expanded')).to.equal('false');
    expect(rows(el).querySelector('[part~="output"] span')?.textContent).to.equal('one\ntwo');
    for (const limit of [3, 0]) {
      el.outputCollapseLines = limit;
      await el.updateComplete;
      expect(toggle() === null).to.equal(true);
      expect(rows(el).querySelector('[part~="output"] span')?.textContent).to.equal('one\ntwo\n');
    }
  });

  it('searches JSON object outputs by key and value', async () => {
    const el = await mount(doc([{ output_type: 'execute_result', data: { 'application/json': { needleKey: ['deep value'] } } }]));
    expect(await el.search('needlekey')).to.equal(1);
    expect(await el.search('deep value')).to.equal(1);
    expect(await el.search('absent')).to.equal(0);
  });

  it('keeps rows distinct when cell ids repeat or are empty', async () => {
    const el = await mount({ nbformat: 4, nbformat_minor: 5, cells: [
      { cell_type: 'raw', id: 'same', source: 'First' },
      { cell_type: 'raw', id: 'same', source: 'Second' },
      { cell_type: 'raw', id: '', source: 'Third' },
    ] });
    const texts = [...rows(el).querySelectorAll('[part~="cell"]')].map(cell => cell.textContent?.trim());
    expect(texts).to.deep.equal(['First', 'Second', 'Third']);
    const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
    const activeIds = [];
    for (const index of [0, 1, 2]) {
      expect(await el.scrollToAnchor({ kind: 'node-path', path: [index] })).to.equal(true);
      activeIds.push(list.activeItemId);
    }
    expect(new Set(activeIds).size).to.equal(3);
    expect(activeIds).not.to.include('');
    await el.updateComplete;
    expect(rows(el).querySelectorAll('[part~="cell-active"]').length).to.equal(1);
    expect(rows(el).querySelector('[part~="cell-active"]')!.textContent).to.include('Third');
  });

  it('keeps markdown cell errors inside the viewer', async () => {
    const el = await mount({ nbformat: 4, nbformat_minor: 5, cells: [{ cell_type: 'markdown', source: '# Title' }] });
    let leaked = 0;
    el.addEventListener('lr-error', () => { leaked++; });
    await waitUntil(() => !!rows(el).querySelector('lr-markdown'));
    rows(el).querySelector('lr-markdown')!.dispatchEvent(new CustomEvent('lr-error', { bubbles: true, composed: true }));
    expect(leaked).to.equal(0);
  });

  it('puts the collapse toggle on its own line with a minimum target', async () => {
    const text = Array.from({ length: 50 }, (_, index) => `line ${index}`).join('\n');
    const el = await mount(doc([{ output_type: 'stream', name: 'stdout', text }]));
    const toggle = rows(el).querySelector<HTMLElement>('[part="output-toggle"]')!;
    expect(getComputedStyle(toggle).display).to.equal('block');
    expect(toggle.getBoundingClientRect().width).to.be.at.least(24);
  });

  it('rejects an oversized inline notebook string', async () => {
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
    const failed = oneEvent(el, 'lr-render-error');
    el.notebook = ' '.repeat(26214401);
    expect((await failed).detail.error).to.be.instanceOf(Error);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.include('too large');
  });
});

describe('lr-notebook-viewer source and search lifecycle', () => {
  const many = (prefix: string): Notebook => ({ nbformat: 4, nbformat_minor: 5,
    cells: Array.from({ length: 60 }, (_, index) => ({ cell_type: 'raw' as const, id: `${prefix}-${index}`, source: `${prefix} ${index}` })) });

  it('cancels a pending anchor retry when the notebook is replaced', async () => {
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${many('a')}></lr-notebook-viewer>`);
    const pending = el.scrollToAnchor({ kind: 'fragment', id: 'b-40' });
    el.notebook = many('b');
    expect(await pending).to.equal(false);
  });

  it('drops a search superseded while it was navigating', async () => {
    const el = await mount(many('a'));
    const events: number[] = [];
    el.addEventListener('lr-search-change', event => { events.push(event.detail.matchCount); });
    const first = el.search('a 50');
    el.clearSearch();
    expect(await first).to.equal(0);
    await el.updateComplete;
    expect(events).to.deep.equal([0]);
    const next = el.search('a 5');
    const nextResult = await next;
    expect(nextResult).to.be.greaterThan(0);
    const advancing = el.searchNext();
    el.notebook = many('b');
    expect(await advancing).to.equal(false);
  });
});

describe('lr-notebook-viewer src replacement and anchors', () => {
  const url = (prefix: string): string => 'data:application/json,' + encodeURIComponent(JSON.stringify({
    nbformat: 4, nbformat_minor: 5, cells: Array.from({ length: 30 }, (_, index) => ({ cell_type: 'raw', id: `${prefix}-${index}`, source: `${prefix} ${index}` })),
  }));

  it('cancels a pending anchor when src is replaced but keeps a co-assigned declarative anchor', async () => {
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer src=${url('a')}></lr-notebook-viewer>`);
    await waitUntil(() => !!el.shadowRoot!.querySelector('lr-virtual-list'));
    const pending = el.scrollToAnchor({ kind: 'fragment', id: 'b-20' });
    const results: boolean[] = [];
    el.addEventListener('lr-anchor-result', event => { results.push((event as CustomEvent<{ found: boolean }>).detail.found); });
    el.src = url('b');
    el.anchor = { kind: 'fragment', id: 'b-10' };
    expect(await pending).to.equal(false);
    await waitUntil(() => results.includes(true), 'the co-assigned anchor did not resolve');
  });
});

describe('lr-notebook-viewer caller-owned notebook objects', () => {
  const jsonViewer = (el: LyraNotebookViewer) =>
    el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('lr-json-viewer') as (Element & { data?: unknown }) | null;

  it('renders the notebook it validated, so mutating the caller object afterwards cannot break rendering', async () => {
    const notebook = doc([{ output_type: 'execute_result', data: { 'application/json': '{"ok": true}' } }]);
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => { errors.push(event.error); event.preventDefault(); };
    window.addEventListener('error', onError);
    try {
      const el = await mount(notebook);
      const output = (notebook.cells[0] as unknown as { outputs: { data: Record<string, unknown> }[] }).outputs[0]!;
      output.data['application/json'] = '{not json';
      el.requestUpdate();
      await el.updateComplete;
      expect(errors.map(String)).to.deep.equal([]);
      await waitUntil(() => jsonViewer(el) !== null);
      expect(jsonViewer(el)!.data).to.deep.equal({ ok: true });
    } finally {
      window.removeEventListener('error', onError);
    }
  });

  it('rejects a revoked proxy as an invalid notebook without throwing from the setter', async () => {
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(() => { el.notebook = proxy as never; }).to.not.throw();
    await el.updateComplete;
  });
});
