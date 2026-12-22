import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-document-library.js';
import type { DocumentLibrarySource, LibraryDocument, LyraDocumentLibrary } from '../../lr-document-library.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import type { LyraTable } from '../../lr-table.js';

const documents: LibraryDocument[] = [{ id: 'alpha', name: 'Alpha' }, { id: 'beta', name: 'Beta' }];
function nameButtons(element: LyraDocumentLibrary): HTMLButtonElement[] {
  return [...element.shadowRoot!.querySelector('lr-table')!.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="document-name"]')];
}

it('removes search-term as absence in the composed table without changing null readback', async () => {
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library search-term="Alpha" .documents=${documents}></lr-document-library>`);
  expect(nameButtons(element).map((button) => button.textContent!.trim())).to.deep.equal(['Alpha']);
  element.removeAttribute('search-term');
  await element.updateComplete;
  await waitUntil(() => nameButtons(element).length === 2);
  expect(element.searchTerm as unknown).to.equal(null);
  const opened: string[] = [];
  element.addEventListener('lr-open', (event) => opened.push((event as CustomEvent<{ documentId: string }>).detail.documentId));
  nameButtons(element)[1]!.click();
  expect(opened).to.deep.equal(['beta']);
  element.setAttribute('search-term', 'Beta');
  await element.updateComplete;
  await waitUntil(() => nameButtons(element).length === 1);
  expect(nameButtons(element)[0]!.textContent!.trim()).to.equal('Beta');
  element.setAttribute('search-term', '');
  await element.updateComplete;
  await waitUntil(() => nameButtons(element).length === 2);
  expect(element.searchTerm).to.equal('');
});

it('retains own undefined tags like omission through projection, rows, selection and open events', async () => {
  let accessorReads = 0;
  const accessor = { id: 'accessor', name: 'Accessor', get tags() { accessorReads++; return ['bad']; } };
  const malformed = [null, 'tag', [null], [1], { length: 0 }].map((tags, index) => ({ id: `bad-${index}`, name: 'Bad', tags }));
  const source = [{ id: 'undefined', name: 'Undefined', tags: undefined }, { id: 'omitted', name: 'Omitted' }, { id: 'empty', name: 'Empty', tags: [] }, accessor, ...malformed] as unknown as LibraryDocument[];
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${source} .selectedDocumentIds=${['undefined']}></lr-document-library>`);
  expect(accessorReads).to.equal(0);
  expect(element.documents.map((record) => record.id)).to.deep.equal(['undefined', 'omitted', 'empty']);
  expect(Object.hasOwn(element.documents[0]!, 'tags')).to.equal(false);
  expect(source[0]!.tags).to.equal(undefined);
  expect(Object.hasOwn(source[0]!, 'tags')).to.equal(true);
  expect(nameButtons(element).map((button) => button.textContent!.trim())).to.deep.equal(['Empty', 'Omitted', 'Undefined']);
  const table = element.shadowRoot!.querySelector<LyraTable<LibraryDocument>>('lr-table')!;
  expect(table.rows.map((record) => record.id)).to.deep.equal(['empty', 'omitted', 'undefined']);
  expect([...table.selectedRowKeys]).to.deep.equal(['undefined']);
  expect(nameButtons(element)[2]!.closest('tr')?.getAttribute('aria-selected')).to.equal('true');
  const opened: string[] = [];
  element.addEventListener('lr-open', (event) => opened.push((event as CustomEvent<{ documentId: string }>).detail.documentId));
  nameButtons(element)[2]!.click();
  expect(opened).to.deep.equal(['undefined']);
});

it('keeps one stable documents snapshot and ignores re-assigned identical collections', async () => {
  const selected = ['alpha'];
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${documents} .selectedDocumentIds=${selected}></lr-document-library>`);
  expect(element.documents === element.documents).to.equal(true);
  element.documents = documents;
  element.selectedDocumentIds = selected;
  element.tagFilter = element.tagFilter;
  expect(element.isUpdatePending).to.equal(false);
});

it('styles document names inside the composed table and exports their part', async () => {
  const host = await fixture(html`<div><style>.probe::part(document-name) { outline-color: rgb(1, 2, 3); }</style><lr-document-library class="probe" .documents=${documents}></lr-document-library></div>`);
  const button = nameButtons(host.querySelector('lr-document-library')!)[0]!;
  const style = getComputedStyle(button);
  expect([style.borderTopStyle, style.backgroundColor, style.outlineColor]).to.deep.equal(['none', 'rgba(0, 0, 0, 0)', 'rgb(1, 2, 3)']);
});

it('counts search matches without sorting and sorts names through the cached collator', async () => {
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${[...documents, { id: 'gamma', name: 'Gamma' }]}></lr-document-library>`);
  const target = element as unknown as { compareDocuments: (a: LibraryDocument, b: LibraryDocument) => number };
  const compare = target.compareDocuments;
  let comparisons = 0;
  target.compareDocuments = (a, b) => { comparisons += 1; return compare(a, b); };
  const localeCompare = String.prototype.localeCompare;
  let localeCompares = 0;
  String.prototype.localeCompare = function (this: string, ...args: Parameters<string['localeCompare']>) { localeCompares += 1; return localeCompare.apply(this, args); };
  try {
    const search = element.shadowRoot!.querySelector('[part="search"]')!;
    search.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'a' } }));
    expect(comparisons).to.equal(0);
    await element.updateComplete;
  } finally {
    String.prototype.localeCompare = localeCompare;
  }
  expect(localeCompares).to.equal(0);
});

it('reuses the selection set and tag list across renders until their inputs are replaced', async () => {
  const element = await fixture<LyraDocumentLibrary>(
    html`<lr-document-library .documents=${[{ id: 'a', name: 'A', tags: ['x'] }]} .selectedDocumentIds=${['a']}></lr-document-library>`,
  );
  const selected = Reflect.get(element, 'selectedIdSet');
  const tags = Reflect.get(element, 'allTags');
  element.searchTerm = 'a';
  await element.updateComplete;
  expect(Reflect.get(element, 'selectedIdSet') === selected).to.equal(true);
  expect(Reflect.get(element, 'allTags') === tags).to.equal(true);
  element.selectedDocumentIds = ['a', 'b'];
  element.documents = [{ id: 'a', name: 'A', tags: ['y'] }];
  await element.updateComplete;
  expect(Reflect.get(element, 'selectedIdSet') === selected).to.equal(false);
  expect(Reflect.get(element, 'allTags')).to.deep.equal(['y']);
});

it('names the open button and selection checkbox from the id when a document name is blank', async () => {
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library
    .documents=${[{ id: 'alpha', name: '   ' }, { id: 'beta', name: '' }]}></lr-document-library>`);
  await waitUntil(() => nameButtons(element).length === 2);
  expect(nameButtons(element).map((button) => button.textContent!.trim()).sort()).to.deep.equal(['alpha', 'beta']);
  const boxes = [...element.shadowRoot!.querySelector('lr-table')!.shadowRoot!.querySelectorAll('lr-checkbox[aria-label]')];
  const rowBoxes = boxes.map((box) => box.getAttribute('aria-label')!).filter((name) => /alpha|beta/.test(name));
  expect(rowBoxes.length).to.equal(2);
});

it('snapshots only string ids and bounds the positions it inspects', async () => {
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${documents}></lr-document-library>`);
  element.tagFilter = [7, 'alpha', null, 'alpha'] as unknown as string[];
  expect([...element.tagFilter]).to.deep.equal(['alpha']);
  const sparse = new Array<string>(2 ** 32 - 1);
  sparse[1] = 'beta';
  const started = performance.now();
  element.selectedDocumentIds = sparse;
  expect(performance.now() - started < 1000).to.equal(true);
  expect([...element.selectedDocumentIds]).to.deep.equal(['beta']);
});

it('sorts only by documented keys and reports a cleared search term as empty text', async () => {
  const tagged: LibraryDocument[] = [{ id: 'z', name: 'Zed', tags: ['alpha'] }, { id: 'a', name: 'Ann', tags: ['kappa'] }];
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library sort-key="tags" search-term="e" .documents=${tagged}></lr-document-library>`);
  expect(element.sortKey).to.equal('name');
  await waitUntil(() => nameButtons(element).length === 1);
  element.removeAttribute('search-term');
  await element.updateComplete;
  await waitUntil(() => nameButtons(element).length === 2);
  expect(nameButtons(element).map((button) => button.textContent!.trim())).to.deep.equal(['Ann', 'Zed']);
  const input = element.shadowRoot!.querySelector<HTMLElement & { value: unknown }>('[part="search"]')!;
  expect(input.value).to.equal('');
  const reported: unknown[] = [];
  element.addEventListener('lr-filter-change', (event) => reported.push((event as CustomEvent<{ searchTerm: unknown }>).detail.searchTerm));
  const facet = element.shadowRoot!.querySelector<HTMLElement & { value: unknown }>('[part="tag-filter"]')!;
  facet.value = ['alpha'];
  facet.dispatchEvent(new Event('change'));
  expect(reported).to.deep.equal(['']);
});

it('withdraws pointer affordances from blocked source controls', async () => {
  let calls = 0;
  const pending = new Promise<never>(() => {});
  const record: LibraryDocument = { id: 'd0', name: 'Document' };
  const provider: DocumentLibrarySource = {
    revision: 1,
    query: async () => {
      calls += 1;
      if (calls > 1) return pending;
      return { total: 1, rows: [{ key: 'd0', order: 0, value: record }], tags: { total: 0, values: [], unavailableSelected: [] } };
    },
    lookup: async () => [{ key: 'd0', order: 0, value: record }],
    locate: async () => null,
  };
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .dataSource=${provider} .selectedDocumentIds=${['d0']}></lr-document-library>`);
  await waitUntil(() => nameButtons(element).length === 1 && !nameButtons(element)[0]!.disabled, 'the source page never rendered');
  element.searchTerm = 'Doc';
  const clear = () => element.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-selection"]');
  await waitUntil(() => clear()?.disabled === true, 'a pending query never blocked the selection bar');
  expect(getComputedStyle(clear()!).cursor).to.equal('not-allowed');
  try {
    await hoverUntilMatched(clear()!, 'the blocked clear-selection never registered :hover');
    expect(getComputedStyle(clear()!).textDecorationLine).to.equal('none');
  } finally {
    await resetMouse();
  }
});

it('greys unavailable cursor navigation with the system disabled colour in forced colours', async () => {
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const source = {
      revision: 'r1', scope: 'documents',
      query: async () => ({ rows: [{ key: 'a', value: { id: 'a', name: 'A' } }], nextCursor: 'next' }),
    };
    const host = await fixture<HTMLElement>(html`<div><span style="color: GrayText">probe</span>
      <lr-document-library .cursorSource=${source}></lr-document-library></div>`);
    const element = host.querySelector<LyraDocumentLibrary>('lr-document-library')!;
    const grayText = getComputedStyle(host.querySelector('span')!).color;
    const control = (part: string) => element.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`);
    await waitUntil(() => control('cursor-previous')?.getAttribute('aria-disabled') === 'true' &&
      control('cursor-next')?.getAttribute('aria-disabled') === 'false', 'the first cursor batch never settled');
    expect(getComputedStyle(control('cursor-previous')!).color).to.equal(grayText);
    expect(getComputedStyle(control('cursor-previous')!).borderTopColor).to.equal(grayText);
  } finally {
    await setForcedColors('none');
  }
});
