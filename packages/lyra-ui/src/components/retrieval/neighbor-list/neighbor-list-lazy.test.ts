import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../../../test/once-per-page.js';
import '../../lr-neighbor-list.js';
import type { LyraNeighborRow } from '../../lr-neighbor-list.js';

const row = (index: number): LyraNeighborRow => ({
  relation: 'knows',
  direction: 'out',
  node: { id: `n${index}`, label: `Node ${index}` },
});

it('registers lr-virtual-list only once a list first needs it', async function () {
  oncePerPage(this);
  await fixture(html`<lr-neighbor-list .rows=${[row(0), row(1)]}></lr-neighbor-list>`);
  expect(customElements.get('lr-virtual-list') === undefined, 'registered eagerly').to.equal(true);
  const el = await fixture<HTMLElementTagNameMap['lr-neighbor-list']>(html`<lr-neighbor-list
    .rows=${Array.from({ length: 150 }, (_, index) => row(index))}
  ></lr-neighbor-list>`);
  // updateComplete (awaited by fixture) covers the virtualizer's registration and first render.
  const virtual = el.shadowRoot!.querySelector('lr-virtual-list')!;
  expect(virtual.matches(':defined'), 'virtual list registered').to.equal(true);
  expect(virtual.hasUpdated).to.equal(true);
  const escaped: string[] = [];
  for (const type of ['lr-visible-range-change', 'lr-virtual-scroll']) el.addEventListener(type, () => escaped.push(type));
  await waitUntil(
    () => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part~="row"]') != null,
    'virtualized rows rendered',
    { timeout: 5000 }
  );
  expect(escaped).to.deep.equal([]);
});

it('loads the pager when source navigation first needs it and settles its first render in updateComplete', async function () {
  oncePerPage(this);
  const el = await fixture<HTMLElementTagNameMap['lr-neighbor-list']>(html`<lr-neighbor-list></lr-neighbor-list>`);
  expect(customElements.get('lr-pagination') === undefined).to.equal(true);
  el.centerKey = 'node:a';
  el.graphSource = { revision: 1, records: { revision: 1,
    query: async () => ({rows: [], total: 0, summary: {nodes:0, edges:0}}), lookup: async () => [], locate: async () => null },
    scene: async () => ({nodes:[], edges:[], total:{nodes:0, edges:0}, coverage:'complete', worldBounds:null}) };
  // updateComplete covers the pager's registration and its first render, with no extra wait.
  await el.updateComplete;
  const pager = el.shadowRoot!.querySelector('lr-pagination')!;
  expect(pager.matches(':defined')).to.equal(true);
  expect(pager.hasUpdated).to.equal(true);
  expect(pager.isUpdatePending).to.equal(false);
  expect(pager.shadowRoot!.querySelector('[part~="base"]') !== null).to.equal(true);
  expect(pager.page).to.equal(1);
  let escaped = 0;
  for (const type of ['lr-before-page-change', 'lr-activate']) {
    el.addEventListener(type, () => escaped++);
    pager.dispatchEvent(new CustomEvent(type, { detail: { page: 2 }, bubbles: true, composed: true, cancelable: true }));
  }
  expect(escaped, 'pager request stays inside').to.equal(0);
});
