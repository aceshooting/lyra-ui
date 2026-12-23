import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-document-library.js';
import type { LibraryDocument, LyraDocumentLibrary } from '../../lr-document-library.js';
import type { LyraTable } from '../../lr-table.js';

const documents: LibraryDocument[] = Array.from({ length: 40 }, (_, index) => ({
  id: `d${index}`,
  name: `Document ${String(index).padStart(2, '0')}`,
  owner: index < 20 ? 'Ada' : 'Lin',
  freshness: index < 20 ? 'fresh' : 'stale',
  tags: index < 20 ? ['first', 'shared'] : ['second'],
}));

async function library(): Promise<{ el: LyraDocumentLibrary; settle(): Promise<void>; rows(): HTMLElement[] }> {
  const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library search-term="ada" .documents=${documents}></lr-document-library>`);
  const table = el.shadowRoot!.querySelector<LyraTable>('lr-table')!;
  const settle = async (): Promise<void> => { await el.updateComplete; await table.updateComplete; };
  await settle();
  return { el, settle, rows: () => [...table.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')] };
}

const cell = (row: HTMLElement, key: string): HTMLElement => row.querySelector<HTMLElement>(`[data-col-key="${key}"]`)!;

it('shows a new page of documents in the row DOM of the page it replaces', async () => {
  const { el, settle, rows } = await library();
  const before = rows();
  expect(before.length).to.equal(20);
  el.searchTerm = 'lin';
  await settle();
  const after = rows();
  expect(after.length).to.equal(20);
  expect(after.every((row, index) => row === before[index])).to.equal(true);
  expect(after.map((row) => row.dataset['rowKey'])).to.deep.equal(documents.slice(20).map(({ id }) => `string:${id}`));
  const first = after[0]!;
  expect(cell(first, 'name').textContent!.trim()).to.equal('Document 20');
  expect(cell(first, 'owner').textContent!.trim()).to.equal('Lin');
  expect([...cell(first, 'tags').querySelectorAll('lr-chip')].map((chip) => chip.textContent)).to.deep.equal(['second']);
  expect(cell(first, 'freshness').querySelector('lr-chip')!.getAttribute('variant')).to.equal('danger');
  expect(cell(first, 'select').querySelector('lr-checkbox')!.getAttribute('aria-label')).to.contain('Document 20');
  let opened = '';
  el.addEventListener('lr-open', (event) => { opened = event.detail.documentId; });
  cell(first, 'name').querySelector('button')!.click();
  expect(opened).to.equal('d20');
});

it('keeps the DOM of a document that stays on the page', async () => {
  const { el, settle, rows } = await library();
  const kept = rows()[5]!;
  el.filter = (document) => document.id === 'd5' || document.owner === 'Lin';
  await settle();
  expect(rows()[0] === kept).to.equal(true);
  expect(kept.dataset['rowKey']).to.equal('string:d5');
});

it('hands over neither a focused row nor a row in another selected state', async () => {
  const { el, settle, rows } = await library();
  el.selectedDocumentIds = ['d1'];
  await settle();
  const [focused, selected] = rows();
  focused!.focus();
  el.searchTerm = 'lin';
  await settle();
  const after = rows();
  expect(after.length).to.equal(20);
  expect(after.includes(focused!)).to.equal(false);
  expect(after.includes(selected!)).to.equal(false);
  expect(after.every((row) => row.getAttribute('aria-selected') === 'false')).to.equal(true);
  el.selectedDocumentIds = ['d1', 'd20'];
  el.searchTerm = 'ada';
  await settle();
  expect(rows().map((row) => row.getAttribute('aria-selected')).indexOf('true')).to.equal(1);
});
