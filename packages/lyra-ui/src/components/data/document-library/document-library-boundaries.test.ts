import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-document-library.js';
import type { LibraryDocument, LyraDocumentLibrary } from '../../lr-document-library.js';
import type { LyraTable } from '../../lr-table.js';

const documents: LibraryDocument[] = [
  { id: 'stale', name: 'Stale', owner: 'Owner 10', freshness: 'stale', tags: ['shared'] },
  { id: 'unknown', name: 'Unknown' },
  { id: 'fresh', name: 'Fresh', owner: 'Owner 2', freshness: 'fresh', tags: ['shared'] },
  { id: 'aging', name: 'Aging', owner: 'Owner 1', freshness: 'aging' },
];

function table(element: LyraDocumentLibrary): LyraTable<LibraryDocument> {
  return element.shadowRoot!.querySelector<LyraTable<LibraryDocument>>('lr-table')!;
}

function names(element: LyraDocumentLibrary): string[] {
  return [...table(element).shadowRoot!.querySelectorAll('[part="document-name"]')].map(node => node.textContent!.trim());
}

it('sorts missing owners and freshness after changing sort keys and directions', async () => {
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${documents} sort-key="owner"></lr-document-library>`);
  await waitUntil(() => names(element).length === 4);
  expect(names(element)).to.deep.equal(['Unknown', 'Aging', 'Fresh', 'Stale']);
  element.sortDir = 'desc';
  await element.updateComplete;
  await table(element).updateComplete;
  expect(names(element)).to.deep.equal(['Stale', 'Fresh', 'Aging', 'Unknown']);
  element.sortKey = 'freshness';
  element.sortDir = 'asc';
  await element.updateComplete;
  await table(element).updateComplete;
  expect(names(element)).to.deep.equal(['Fresh', 'Aging', 'Stale', 'Unknown']);
});

it('deselects only the filtered visible documents with the native select-all control', async () => {
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${documents} .selectedDocumentIds=${['stale', 'fresh', 'aging']} .tagFilter=${['shared']}></lr-document-library>`);
  await waitUntil(() => names(element).length === 2);
  const control = table(element).shadowRoot!.querySelector<HTMLElement>('thead lr-checkbox')!;
  await waitUntil(() => control.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-checked') === 'true');
  const pending = oneEvent(element, 'lr-selection-change');
  control.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.click();
  expect((await pending).detail.documentIds).to.deep.equal(['aging']);
  expect(element.selectedDocumentIds).to.deep.equal(['aging']);
  await waitUntil(() => control.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-checked') === 'false');
});

it('contains an unsupported composed-table sort proposal without committing or leaking an owned request', async () => {
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${documents}></lr-document-library>`);
  let requests = 0;
  element.addEventListener('lr-sort-request', () => requests++);
  const proposal = new CustomEvent('lr-sort-request', { detail: { phase: 'request', sortKey: 'unsupported', sortDir: 'desc' }, bubbles: true, composed: true, cancelable: true });
  table(element).dispatchEvent(proposal);
  expect(proposal.defaultPrevented).to.equal(true);
  expect(requests).to.equal(0);
  expect(element.sortKey).to.equal('name');
});

it('ignores an unsupported composed-table sort commit and keeps the current sort', async () => {
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${documents} sort-dir="desc"></lr-document-library>`);
  let commits = 0;
  element.addEventListener('lr-sort', () => commits++);
  table(element).dispatchEvent(new CustomEvent('lr-sort', { detail: { phase: 'commit', sortKey: 'unsupported', sortDir: 'asc' }, bubbles: true, composed: true }));
  expect(commits).to.equal(0);
  expect(element.sortKey).to.equal('name');
  expect(element.sortDir).to.equal('desc');
  table(element).dispatchEvent(new CustomEvent('lr-sort', { detail: { phase: 'commit', sortKey: 'owner', sortDir: 'asc' }, bubbles: true, composed: true }));
  expect(commits).to.equal(1);
  expect(element.sortKey).to.equal('owner');
});

it('updates the failed-load slot when authored content changes its slot assignment after mount', async () => {
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library error><div>Recovery controls</div></lr-document-library>`);
  const content = element.querySelector('div')!;
  const libraryTable = table(element);
  await waitUntil(() => libraryTable.shadowRoot!.querySelector('[part~="error"]') !== null);
  content.slot = 'error';
  await waitUntil(() => element.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="error"]')?.assignedElements().length === 1);
  await libraryTable.updateComplete;
  expect(libraryTable.shadowRoot!.querySelector<HTMLElement>('[part~="error"]')?.getClientRects().length).to.equal(0);
  content.removeAttribute('slot');
  await waitUntil(() => element.shadowRoot!.querySelector('slot[name="error"]') === null);
  await libraryTable.updateComplete;
  expect(libraryTable.shadowRoot!.querySelector<HTMLElement>('[part~="error"]')!.getClientRects().length).to.be.greaterThan(0);
});

it('rejects revoked records and tag arrays and invalid date objects without reserving a later valid document id', async () => {
  const record = Proxy.revocable({ id: 'safe', name: 'Rejected record' }, {});
  const tags = Proxy.revocable(['tag'], {});
  record.revoke();
  tags.revoke();
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${[
    record.proxy,
    { id: 'safe', name: 'Rejected tags', tags: tags.proxy },
    { id: 'safe', name: 'Rejected date', updatedAt: { getTime: () => 1 } },
    { id: 'safe', name: 'Usable record', updatedAt: new Date(0) },
  ]}></lr-document-library>`);
  await waitUntil(() => names(element).length === 1);
  expect(names(element)).to.deep.equal(['Usable record']);
  expect(element.documents.map(document => document.id)).to.deep.equal(['safe']);
  const collection = Proxy.revocable(documents, {});
  collection.revoke();
  element.documents = collection.proxy;
  await element.updateComplete;
  await table(element).updateComplete;
  expect(element.documents.length).to.equal(0);
  expect(names(element)).to.deep.equal([]);
});

it('ignores array iterators and retains safe own selection entries when descriptor inspection fails', async () => {
  let iteratorCalls = 0;
  const selected = ['fresh', 'stale'];
  selected[Symbol.iterator] = function* () {
    iteratorCalls += 1;
    yield 'fresh';
    throw new Error('remaining selection unavailable');
  };
  const guarded = new Proxy(selected, {
    getOwnPropertyDescriptor(target, key) {
      if (key === '1') throw new Error('remaining selection unavailable');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${documents} .selectedDocumentIds=${guarded}></lr-document-library>`);
  expect(iteratorCalls).to.equal(0);
  expect(element.selectedDocumentIds).to.deep.equal(['fresh']);
  expect(element.shadowRoot!.querySelector('[part="selection-count"]')?.textContent).to.contain('1');
});

for (const sortKey of ['version', 'updatedAt'] as const) {
  it(`sorts missing ${sortKey} values with stable ties in both directions`, async () => {
    const records: LibraryDocument[] = [
      { id: 'missing-first', name: 'Missing first' },
      { id: 'newer', name: 'Newer', version: 'v10', updatedAt: '2026-02-01T00:00:00Z' },
      { id: 'older', name: 'Older', version: 'v2', updatedAt: '2026-01-01T00:00:00Z' },
      { id: 'missing-last', name: 'Missing last', updatedAt: new Date(NaN) },
    ];
    const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${records} .sortKey=${sortKey}></lr-document-library>`);
    await waitUntil(() => names(element).length === 4);
    expect(names(element)).to.deep.equal(['Missing first', 'Missing last', 'Older', 'Newer']);
    element.sortDir = 'desc';
    await element.updateComplete; await table(element).updateComplete;
    expect(names(element)).to.deep.equal(['Newer', 'Older', 'Missing first', 'Missing last']);
    expect(element.documents.map(record => record.id)).to.deep.equal(['missing-first', 'newer', 'older', 'missing-last']);
  });
}

it('keeps the assigned update date when a local filter edits its input date', async () => {
  const updatedAt = new Date('2026-01-01T00:00:00Z');
  const filter = (document: LibraryDocument): boolean => {
    if (document.updatedAt instanceof Date) document.updatedAt.setUTCFullYear(2040);
    return true;
  };
  const element = await fixture<LyraDocumentLibrary>(html`<lr-document-library query="recent"
    .documents=${[{ id: 'record', name: 'Record', updatedAt }]} .filter=${filter}
  ></lr-document-library>`);
  await waitUntil(() => names(element).length === 1);
  const retained = element.documents[0]?.updatedAt;
  expect(retained instanceof Date ? retained.getTime() : retained).to.equal(updatedAt.getTime());
});
