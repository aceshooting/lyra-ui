import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-document-library.js';
import type { DocumentLibraryCursorSource, LibraryDocument, LyraDocumentLibrary } from './document-library.class.js';
import type { LyraTable } from '../table/table.class.js';

const table = (el: LyraDocumentLibrary) => el.shadowRoot!.querySelector<LyraTable<LibraryDocument>>('lr-table')!;
const source = (queries: string[] = []): DocumentLibraryCursorSource => ({
  revision: 'r1', scope: 'documents',
  query: async request => {
    queries.push(`${request.query.sortKey}:${request.query.sortDir}`);
    return { rows: [{ key: 'one', value: { id: 'one', name: 'One' } }], nextCursor: null };
  },
});
async function library(cursorSource: DocumentLibraryCursorSource): Promise<LyraDocumentLibrary> {
  const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library .cursorSource=${cursorSource}></lr-document-library>`);
  await waitUntil(() => el.cursorNavigation.status === 'ready', 'first page', { timeout: 5_000 });
  await el.updateComplete;
  return el;
}
const sort = (type: string, detail: object): CustomEvent => new CustomEvent(type, { detail, cancelable: true, bubbles: true, composed: true });
const request = { phase: 'request', sortKey: 'name', sortDir: 'desc' };

it('vetoes sorting and retrying from the table of a removed library', async () => {
  const el = await library(source());
  const grid = table(el);
  const { sortKey, sortDir } = el;
  let reported = 0;
  for (const name of ['lr-sort-request', 'lr-retry-request']) el.addEventListener(name, () => { reported += 1; });
  el.remove();
  for (const event of [sort('lr-sort-request', request), new CustomEvent('lr-retry-request', { detail: null, cancelable: true })]) {
    grid.dispatchEvent(event);
    expect(event.defaultPrevented, event.type).to.equal(true);
  }
  expect(reported).to.equal(0);
  expect([el.sortKey, el.sortDir]).to.deep.equal([sortKey, sortDir]);
});

it('ignores a sort commit that no accepted request preceded', async () => {
  const queries: string[] = [];
  const el = await library(source(queries));
  const { sortKey, sortDir } = el;
  const asked = queries.length;
  table(el).dispatchEvent(sort('lr-sort', { sortKey: 'name', sortDir: 'desc' }));
  await el.updateComplete;
  expect([el.sortKey, el.sortDir]).to.deep.equal([sortKey, sortDir]);
  expect(queries.length).to.equal(asked);
});

it('drops an accepted sort when its listener removes the library', async () => {
  const el = await library(source());
  const grid = table(el);
  const before = [el.sortKey, el.sortDir];
  el.addEventListener('lr-sort-request', () => el.remove(), { once: true });
  const event = sort('lr-sort-request', request);
  grid.dispatchEvent(event);
  expect(event.defaultPrevented).to.equal(true);
  grid.dispatchEvent(sort('lr-sort', { sortKey: 'name', sortDir: 'desc' }));
  expect([el.sortKey, el.sortDir]).to.deep.equal(before);
});
