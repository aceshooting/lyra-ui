import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraSearchChangeDetail } from '../../internal/text-viewer-target.js';
import '../lr-document-preview.js';
import '../lr-document-compare.js';
import '../lr-document-viewer.js';
import '../lr-highlight-layer.js';
import '../lr-notebook-viewer.js';
import '../lr-spreadsheet-viewer.js';
import '../lr-csv-viewer.js';

const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const rect = { x: 10, y: 10, width: 20, height: 20 };

it('ignores a retired region reference and preserves valid image annotations and error ownership', async () => {
  const valid = { id: 'target', anchor: { kind: 'region' as const, rect } };
  const el = await fixture<HTMLElementTagNameMap['lr-document-preview']>(html`<lr-document-preview
    mime-type="image/png" src=${image} .highlights=${[valid, { id: 'page', anchor: { kind: 'page', page: 1 } }]}></lr-document-preview>`);
  const retired = Proxy.revocable({}, {});
  retired.revoke();
  expect(await el.scrollToAnchor(retired.proxy as typeof valid.anchor)).to.be.false;
  expect(await el.scrollToAnchor(null as never)).to.be.false;
  expect(await el.scrollToAnchor('page')).to.be.false;
  expect(await el.scrollToAnchor('target')).to.be.true;
  let errors = 0;
  el.addEventListener('lr-render-error', () => { errors++; });
  const img = el.shadowRoot!.querySelector('img')!;
  img.dispatchEvent(new Event('error'));
  img.dispatchEvent(new Event('error'));
  await el.updateComplete;
  expect(errors).to.equal(1);
  expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.be.true;
});

it('removes the keyboard action when its last highlight loses its geometry', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-highlight-layer']>(html`<lr-highlight-layer></lr-highlight-layer>`);
  el.items = [{ id: 'visible', rects: [rect] }];
  await el.updateComplete;
  expect(el.items.map(item => item.id)).to.deep.equal(['visible']);
  expect(el.shadowRoot!.querySelector('[data-item-action]')?.getAttribute('tabindex')).to.equal('0');
  el.items = [{ id: 'visible', rects: [] }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[data-item-action]').length).to.equal(0);
});

it('treats a text-only renderer without a search element as a visible, non-searchable document', async () => {
  const registry = new Map([['text/x-note', { capabilities: { search: true }, render: () => html`Plain note` }]]);
  const el = await fixture<HTMLElementTagNameMap['lr-document-viewer']>(html`<lr-document-viewer open
    mime-type="text/x-note" .registry=${registry}></lr-document-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="body"]')?.textContent?.includes('Plain note') === true);
  expect(await el.search('Plain')).to.equal(0);
  expect(await el.searchNext()).to.be.false;
  expect(await el.scrollToAnchor({ kind: 'page', page: 1 })).to.be.false;
  el.open = false;
  expect(await el.searchPrevious()).to.be.false;
});

it('searches the visible output of a nameless notebook error and keeps the newest cell jump', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-notebook-viewer']>(html`<lr-notebook-viewer></lr-notebook-viewer>`);
  expect(await el.scrollToAnchor({ kind: 'fragment', id: 'missing' })).to.be.false;
  const notebook = { nbformat: 4, nbformat_minor: 5, cells: [
    { cell_type: 'code' as const, id: 'error', source: '', outputs: [{ output_type: 'error' as const }] },
    { cell_type: 'raw' as const, id: 'later', source: 'other cell' },
  ] };
  el.notebook = notebook;
  await el.updateComplete;
  expect(await el.search(':')).to.equal(1);
  const old = el.scrollToAnchor({ kind: 'fragment', id: 'error' });
  const current = el.scrollToAnchor({ kind: 'fragment', id: 'later' });
  expect(await current).to.be.true;
  await old;
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => list.shadowRoot?.querySelector('[part~="cell-active"]')?.textContent?.includes('other cell') === true);
  el.notebook = el.notebook;
  await el.updateComplete;
  expect(await el.search('other cell')).to.equal(1);
});

it('allows a source workbook to refresh its selected sheet after an in-place value change', async () => {
  let message = 'initial';
  const table = { revision: 1, rowCount: 2, columnCount: 1,
    columnAt: () => ({ key: 'name', label: 'Name' }), cellAt: () => message };
  const el = await fixture<HTMLElementTagNameMap['lr-spreadsheet-viewer']>(html`<lr-spreadsheet-viewer
    .dataSource=${{ revision: 1, sheets: [{ key: 'a', name: 'First', data: table }, { key: 'b', name: 'Second', data: table }] }}></lr-spreadsheet-viewer>`);
  expect(await el.scrollToAnchor({ kind: 'cell-range', sheet: 'Second', range: 'A2' })).to.be.true;
  const text = () => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.textContent;
  await waitUntil(() => text()?.includes('initial') === true);
  message = 'revised';
  el.requestUpdate();
  await waitUntil(() => text()?.includes('revised') === true);
  expect(text()).not.to.include('initial');
});

it('reports an inexact bounded search when early spreadsheet and CSV text exhausts the search budget', async () => {
  const text = 'x'.repeat(48_000);
  const rows = [['Heading'], ...Array.from({ length: 100 }, () => ['short']),
    ...Array.from({ length: 45 }, () => [text]), ['uninspected']];
  const csv = await fixture<HTMLElementTagNameMap['lr-csv-viewer']>(html`<lr-csv-viewer .rows=${rows}></lr-csv-viewer>`);
  const book = await fixture<HTMLElementTagNameMap['lr-spreadsheet-viewer']>(html`<lr-spreadsheet-viewer
    .workbook=${{ sheets: [{ name: 'Data', rows }] }}></lr-spreadsheet-viewer>`);
  for (const viewer of [csv, book]) {
    let exact: boolean | undefined;
    viewer.addEventListener('lr-search-change', event => { exact = (event as CustomEvent<LyraSearchChangeDetail>).detail.matchCountExact; });
    expect(await viewer.search('uninspected')).to.equal(0);
    expect(exact).to.equal(false);
  }
});

it('continues mirroring pane positions while a comparison is adopted into a document without a window', async () => {
  const compare = await fixture<HTMLElementTagNameMap['lr-document-compare']>(
    html`<lr-document-compare view="side-by-side"></lr-document-compare>`,
  );
  const oldPane = compare.shadowRoot!.querySelector<HTMLElement>('[part="pane-old"]')!;
  const newPane = compare.shadowRoot!.querySelector<HTMLElement>('[part="pane-new"]')!;
  const detached = document.implementation.createHTMLDocument();
  detached.adoptNode(compare);
  // A document without a viewport has no intrinsic scroll metrics. Model positions restored
  // by a document host while transferring its content between windows.
  for (const [pane, height] of [[oldPane, 500], [newPane, 300]] as const) {
    Object.defineProperties(pane, {
      scrollHeight: { value: height }, clientHeight: { value: 100 }, scrollTop: { value: 0, writable: true },
    });
  }
  oldPane.scrollTop = 300;
  oldPane.dispatchEvent(new Event('scroll'));
  expect(newPane.scrollTop).to.equal(150);
  newPane.scrollTop = 100;
  newPane.dispatchEvent(new Event('scroll'));
  expect(oldPane.scrollTop).to.equal(200);
});
