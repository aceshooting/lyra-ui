import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable } from '../../lr-table.js';

it('keeps the normalized pageSizeOptions snapshot when an equivalent list is reassigned', async () => {
  const el = await fixture<LyraTable<{ id: string }>>(html`<lr-table aria-label="Results" page-size="10"></lr-table>`);
  el.pageSizeOptions = [25, 10, 50];
  await el.updateComplete;
  const first = el.pageSizeOptions;
  // A host re-rendering with a fresh array of the same sizes (in any order, with duplicates or
  // invalid entries dropped by normalization) is not a change and must not churn the snapshot.
  el.pageSizeOptions = [50, 10, 25, 10, -3];
  expect(el.isUpdatePending).to.equal(false);
  expect(el.pageSizeOptions === first).to.equal(true);
  // The same length with a different size is a real change.
  el.pageSizeOptions = [10, 25, 100];
  expect(el.isUpdatePending).to.equal(true);
  expect([...el.pageSizeOptions]).to.deep.equal([10, 25, 100]);
  await el.updateComplete;
});
