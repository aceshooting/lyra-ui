import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { ref } from 'lit/directives/ref.js';
import { setVirtualListRecycledContent } from '../../../internal/virtual-list-composition.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { PackedOffsetBuffer } from './virtual-list-measurements.js';
expectDevWarning('virtual-list-scroll-scaling');
async function settle<T>(el: LyraVirtualList<T>) {
  for (let i = 0; i < 4; i++) { await el.updateComplete; await nextFrame(); }
}
it('extends identities for a five thousand row prefix append', async () => {
  let keys = 0;
  const items = Array.from({ length: 5000 }, (_, i) => i);
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list row-height="40" style="--lr-virtual-list-height:200px" .items=${items} .keyFunction=${(item: unknown) => { keys++; return item as number; }}></lr-virtual-list>`);
  await settle(el); keys = 0;
  el.items = [...items, 5000]; await settle(el);
  expect(keys).lessThan(100);
  recordScaleMeasurement('lr-virtual-list', 'n=5000 append', { keys });
  keys = 0; el.activeItemId = 4999; await settle(el);
  expect(keys).lessThan(100);
  recordScaleMeasurement('lr-virtual-list', 'n=5001 active key lookup', { keys });
});
for (const variable of [false, true]) it(`keeps adjacent rows contiguous across a million-row ${variable ? 'variable' : 'fixed'} source`, async () => {
  const source = { count: 1000000, itemAt: (index: number) => index };
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:240px" row-height=${variable ? 'auto' : '48'} .source=${source} .renderItem=${(item: unknown) => html`<div style=${`height:${variable ? 40 + ((item as number) % 3) * 10 : 48}px`}>${item}</div>`}></lr-virtual-list>`);
  await settle(el);
  for (const index of [0, 500000, 999999]) {
    el.scrollToIndex(index, { align: index === 999999 ? 'end' : 'start', behavior: 'auto' });
    await settle(el); await settle(el);
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]')];
    expect(rows.some(row => Number(row.dataset['rowIndex']) === index)).equal(true);
    for (let i = 1; i < rows.length; i++) {
      expect(Math.abs(rows[i]!.getBoundingClientRect().top - rows[i - 1]!.getBoundingClientRect().bottom)).lessThan(1.1);
    }
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const target = rows.find(row => Number(row.dataset['rowIndex']) === index)!;
    expect(target.getBoundingClientRect().bottom).greaterThan(base.getBoundingClientRect().top);
    expect(target.getBoundingClientRect().top).lessThan(base.getBoundingClientRect().bottom);
    recordScaleMeasurement('lr-virtual-list', `n=1000000 ${variable ? 'variable' : 'fixed'} index=${index}`, { mountedRows: rows.length, scrollHeight: base.scrollHeight });
  }
});
it('does not sweep row and group DOM on a stable scroll frame', async () => {
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px" .items=${Array.from({ length: 5000 }, (_, i) => i)} .renderItem=${() => html`<div style="height:48px"></div>`}></lr-virtual-list>`);
  await settle(el);
  const root = el.shadowRoot!;
  const original = root.querySelectorAll.bind(root);
  let sweeps = 0;
  root.querySelectorAll = ((selector: string) => { sweeps++; return original(selector); }) as typeof root.querySelectorAll;
  try {
    el.requestUpdate(); await settle(el);
    expect(sweeps).equal(0);
    recordScaleMeasurement('lr-virtual-list', 'n=5000 stable DOM observers', { sweeps });
  } finally { root.querySelectorAll = original; }
});
it('reuses external transform metrics across five scroll frames', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="height:200px;overflow:auto"><lr-virtual-list row-height="40" .source=${{ count: 5000, itemAt: (i: number) => i }}></lr-virtual-list></div>`);
  const el = wrapper.querySelector<LyraVirtualList>('lr-virtual-list')!;
  el.scrollElement = wrapper; await settle(el);
  const seam = (el as unknown as { scrollGeometry: { relativeBlockScale: (...args: unknown[]) => number } }).scrollGeometry;
  const original = seam.relativeBlockScale;
  let walks = 0;
  seam.relativeBlockScale = function(...args) { walks++; return original.apply(this, args); };
  try {
    for (let i = 1; i <= 5; i++) { wrapper.scrollTop = i * 100; wrapper.dispatchEvent(new Event('scroll')); await settle(el); }
    expect(walks).equal(0);
    recordScaleMeasurement('lr-virtual-list', 'n=5000 external scroll', { walks });
  } finally { seam.relativeBlockScale = original; }
});
it('updates only the tail offsets and retains the group prefix on row measurement', async () => {
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:200px" .items=${Array.from({ length: 5000 }, (_, i) => i)} .renderItem=${() => html`<div style="height:48px"></div>`}></lr-virtual-list>`);
  await settle(el);
  const seam = el as unknown as { rowIdentities: string[]; pendingRowMeasurements: Map<string, { index: number; height: number }>; applyPendingRowMeasurements: () => void; groupHeightAt: (index: number) => number; recomputeGroupHeightPrefix: () => void };
  const height = seam.groupHeightAt; const prefix = seam.recomputeGroupHeightPrefix;
  let offsets = 0; let prefixes = 0;
  seam.groupHeightAt = function(index) { offsets++; return height.call(this, index); };
  seam.recomputeGroupHeightPrefix = function() { prefixes++; prefix.call(this); };
  try {
    seam.pendingRowMeasurements.set(seam.rowIdentities[4999]!, { index: 4999, height: 60 });
    seam.applyPendingRowMeasurements(); await settle(el);
    expect(offsets).at.most(15); expect(prefixes).equal(0);
    expect(el.offsetForIndex(5000) - el.offsetForIndex(4999)).equal(60);
    recordScaleMeasurement('lr-virtual-list', 'n=5000 tail measurement', { offsets, prefixes });
  } finally { seam.groupHeightAt = height; seam.recomputeGroupHeightPrefix = prefix; }
});
it('keeps external million-row windows contiguous and invalidates changed ancestor transforms', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="height:240px;overflow:auto"><lr-virtual-list row-height="auto" .source=${{ count: 1000000, itemAt: (i: number) => i }} .renderItem=${(item: unknown) => html`<div style=${`height:${40 + ((item as number) % 3) * 10}px`}>${item}</div>`}></lr-virtual-list></div>`);
  const el = wrapper.querySelector<LyraVirtualList>('lr-virtual-list')!;
  el.scrollElement = wrapper; await settle(el);
  for (const index of [0, 500000, 999999]) {
    el.scrollToIndex(index, { align: index === 999999 ? 'end' : 'start', behavior: 'auto' });
    await settle(el); await settle(el);
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]')];
    expect(rows.some(row => Number(row.dataset['rowIndex']) === index)).equal(true);
    for (let i = 1; i < rows.length; i++) expect(Math.abs(rows[i]!.getBoundingClientRect().top - rows[i - 1]!.getBoundingClientRect().bottom)).lessThan(1.1);
    const target = rows.find(row => Number(row.dataset['rowIndex']) === index)!;
    expect(target.getBoundingClientRect().bottom).greaterThan(wrapper.getBoundingClientRect().top);
    expect(target.getBoundingClientRect().top).lessThan(wrapper.getBoundingClientRect().bottom);
  }
  wrapper.style.transform = 'scale(1.5)'; wrapper.style.transformOrigin = 'top left';
  await settle(el);
  el.scrollToIndex(500000, { align: 'start', behavior: 'auto' }); await settle(el); await settle(el);
  const target = el.shadowRoot!.querySelector<HTMLElement>('[part="row"][data-row-index="500000"]')!;
  expect(target !== null).equal(true);
  expect(Math.abs(target.getBoundingClientRect().top - wrapper.getBoundingClientRect().top)).lessThan(3);
});
it('keeps a focused offscreen row from enlarging a scaled spacer', async () => {
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list row-height="48" style="--lr-virtual-list-height:240px" .source=${{ count: 1000000, itemAt: (i: number) => i }} .renderItem=${(item: unknown) => html`<button>${item}</button>`}></lr-virtual-list>`);
  await settle(el);
  el.scrollToIndex(999999, { align: 'end', behavior: 'auto' }); await settle(el);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-row-index="999999"] button')!;
  await focusByKeyboard(button);
  el.scrollToIndex(0, { align: 'start', behavior: 'auto' }); await settle(el);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(base.scrollHeight).at.most(8000001);
  expect(el.shadowRoot!.activeElement === button).equal(true);
});
it('refreshes mutable identity items on a new array assignment without changing an earlier snapshot', async () => {
  const items = Array.from({ length: 5000 }, (_, index) => ({ index, label: String(index) }));
  const el = await fixture<LyraVirtualList>(html`<lr-virtual-list row-height="40" .items=${items} .keyFunction=${(item: unknown) => (item as { index: number }).index} .renderItem=${(item: unknown) => html`${(item as { label: string }).label}`}></lr-virtual-list>`);
  await settle(el);
  const retained = el.items;
  items[0]!.label = 'Updated'; items.push({ index: 5000, label: 'Tail' });
  el.items = [...items]; await settle(el);
  expect(retained.length).equal(5000); expect(el.items.length).equal(5001);
  expect(el.shadowRoot!.querySelector('[data-row-index="0"]')!.textContent).contain('Updated');
  items.splice(0, 1); el.items = [...items]; await settle(el);
  expect(el.items.length).equal(5000);
  expect(el.shadowRoot!.querySelector('[data-row-index="0"]')!.textContent).contain('1');
});

it('skips Lit re-renders on pure scroll frames that stay inside the already-rendered window', async () => {
  let renderItemCalls = 0;
  const items = Array.from({ length: 500 }, (_, index) => `Row ${index}`);
  const el = await fixture<LyraVirtualList<string>>(html`
    <lr-virtual-list
      row-height="48"
      overscan="6"
      style="--lr-virtual-list-height: 240px"
      .items=${items}
      .renderItem=${(item: string) => {
        renderItemCalls += 1;
        return html`<div>${item}</div>`;
      }}
    ></lr-virtual-list>
  `);
  await settle(el);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  // Position past the exact row-multiple boundary (240 = 5 * 48) so the next 20 1px frames
  // stay strictly inside the same rendered window (rows 0..11).
  base.scrollTop = 1;
  base.dispatchEvent(new Event('scroll'));
  await settle(el);

  let scrollEvents = 0;
  el.addEventListener('lr-virtual-scroll', () => { scrollEvents += 1; });

  const callsBeforeScroll = renderItemCalls;
  for (let top = 2; top <= 21; top += 1) {
    base.scrollTop = top;
    base.dispatchEvent(new Event('scroll'));
    await nextFrame();
    await el.updateComplete;
  }
  expect(scrollEvents).to.equal(20);
  expect(renderItemCalls - callsBeforeScroll, 'zero extra renderItem calls inside unchanged window').to.equal(0);

  // Crossing a row boundary expands the rendered window and triggers a render.
  base.scrollTop = 96;
  base.dispatchEvent(new Event('scroll'));
  await settle(el);
  expect(renderItemCalls).to.be.greaterThan(callsBeforeScroll);
});

it('handles 10k uniform-unkeyed fixed-height items in O(1) without per-row Fenwick or identity allocations', async () => {
  const items = Array.from({ length: 10_000 }, (_, index) => `Item ${index}`);
  const el = await fixture<LyraVirtualList<string>>(html`
    <lr-virtual-list
      row-height="36"
      style="--lr-virtual-list-height: 240px"
      .items=${items}
      .renderItem=${(item: string, index: number) => html`<button id=${`btn-${index}`} type="button">${item}</button>`}
    ></lr-virtual-list>
  `);
  await settle(el);

  const internals = el as unknown as {
    offsetIndex: { length: number };
    rowIdentities: string[];
  };
  expect(internals.offsetIndex.length).to.equal(0);
  expect(internals.rowIdentities.length).to.equal(0);

  expect(el.offsetForIndex(0)).to.equal(0);
  expect(el.offsetForIndex(5000)).to.equal(180_000);
  expect(el.offsetForIndex(10_000)).to.equal(360_000);
  expect(el.indexAtOffset(0)).to.equal(0);
  expect(el.indexAtOffset(35.9)).to.equal(0);
  expect(el.indexAtOffset(36)).to.equal(1);
  expect(el.indexAtOffset(180_000)).to.equal(5000);
  expect(el.indexAtOffset(999_999)).to.equal(9999);

  // Typed activeItemId resolution in O(1): integer numbers match; strings and -0 do not.
  el.activeItemId = '42';
  await settle(el);
  expect(el.shadowRoot!.querySelector('[part="row"][aria-current="true"]') === null).to.equal(true);
  el.activeItemId = -0;
  await settle(el);
  expect(el.shadowRoot!.querySelector('[part="row"][aria-current="true"]') === null).to.equal(true);
  el.activeItemId = 42;
  await waitUntil(
    () => el.shadowRoot!.querySelector('[part="row"][aria-current="true"]')?.getAttribute('data-row-index') === '42',
    'activeItemId=42 scrolls row 42 into view and marks aria-current',
  );

  // Focus retention across distant scroll in uniform-unkeyed mode.
  el.scrollToIndex(0, { align: 'start', behavior: 'instant' });
  await settle(el);
  const firstBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('#btn-0')!;
  await focusByKeyboard(firstBtn);
  el.scrollToIndex(500, { align: 'start', behavior: 'instant' });
  await settle(el);
  expect(el.shadowRoot!.activeElement?.id).to.equal('btn-0');

  // Switching dynamically into keyFunction or groups rebuilds indexed structures, and switching back drops them again.
  el.groups = [{ key: 'g0', label: 'Group 0', startIndex: 0 }];
  await settle(el);
  expect(internals.offsetIndex.length).to.equal(10_000);
  el.groups = [];
  await settle(el);
  expect(internals.offsetIndex.length).to.equal(0);
  expect(internals.rowIdentities.length).to.equal(0);
});

it('PackedOffsetBuffer handles reset, append, incremental delta resize, saturation, and binary search boundaries', () => {
  const buf = new PackedOffsetBuffer(40);
  expect(buf.length).to.equal(0);
  expect(buf.total).to.equal(0);
  expect(buf.indexAt(0)).to.equal(-1);
  expect(buf.indexBefore(0)).to.equal(-1);

  buf.reset([30, 50, 20]);
  expect(buf.length).to.equal(3);
  expect(buf.total).to.equal(100);
  expect(buf.offsetOf(0)).to.equal(0);
  expect(buf.offsetOf(1)).to.equal(30);
  expect(buf.offsetOf(2)).to.equal(80);
  expect(buf.offsetOf(3)).to.equal(100);
  expect(buf.indexAt(0)).to.equal(0);
  expect(buf.indexAt(29.9)).to.equal(0);
  expect(buf.indexAt(30)).to.equal(1);
  expect(buf.indexAt(79.9)).to.equal(1);
  expect(buf.indexAt(80)).to.equal(2);
  expect(buf.indexAt(999)).to.equal(2);
  expect(buf.indexBefore(0)).to.equal(0);
  expect(buf.indexBefore(30)).to.equal(0);
  expect(buf.indexBefore(30.1)).to.equal(1);
  expect(buf.indexBefore(80)).to.equal(1);
  expect(buf.indexBefore(80.1)).to.equal(2);

  // Incremental delta updates sweep from earliest dirty index only.
  buf.set(1, 70);
  buf.set(-1, 999);
  buf.set(99, 999);
  buf.set(1, 70); // no-op
  expect(buf.total).to.equal(120);
  expect(buf.offsetOf(2)).to.equal(100);
  expect(buf.indexAt(99)).to.equal(1);
  expect(buf.indexAt(100)).to.equal(2);

  // Geometric append + empty append + invalid height clamp + MAX_VALUE saturation.
  buf.append([]);
  buf.append(Array.from({ length: 20 }, (_, i) => (i === 0 ? Number.NaN : 10)));
  expect(buf.length).to.equal(23);
  expect(buf.offsetOf(4)).to.equal(120 + 40);
  buf.set(22, Number.MAX_VALUE);
  expect(buf.total).to.equal(Number.MAX_VALUE);
  buf.reset([]);
  expect(buf.length).to.equal(0);
  expect(buf.total).to.equal(0);
});

it('recycles shadow row wrappers in FIFO order across distant jumps without keeping a deleted focused row mounted', async () => {
  const source = {
    count: 20_000,
    itemAt: (index: number) => `Row ${index}`,
  };
  const el = await fixture<LyraVirtualList<string>>(html`
    <lr-virtual-list
      row-height="40"
      overscan="4"
      style="--lr-virtual-list-height: 200px"
      .source=${source}
      .renderItem=${(item: string, index: number) => html`<button id=${`rec-${index}`} type="button">${item}</button>`}
    ></lr-virtual-list>
  `);
  await settle(el);
  const initialRows = new Set(el.renderedRows);
  expect(initialRows.size).to.be.greaterThan(4);

  // Distant jump reuses the existing shadow wrapper elements instead of churning DOM nodes.
  const base = el.scrollContainer!;
  base.scrollTop = 400_000;
  base.dispatchEvent(new Event('scroll'));
  await settle(el);
  const afterJump = el.renderedRows;
  let reused = 0;
  for (const row of afterJump) {
    if (initialRows.has(row)) reused += 1;
  }
  expect(reused, 'distant jump reuses existing shadow row slots').to.be.greaterThan(0);

  // Deleting a focused keyed row unmounts that focused wrapper cleanly rather than recycling it.
  let items = Array.from({ length: 40 }, (_, i) => ({ id: `id-${i}`, text: `Item ${i}` }));
  const keyed = await fixture<LyraVirtualList<{ id: string; text: string }>>(html`
    <lr-virtual-list
      row-height="40"
      style="--lr-virtual-list-height: 200px"
      .items=${items}
      .keyFunction=${(item: { id: string }) => item.id}
      .renderItem=${(item: { id: string; text: string }) => html`<button data-id=${item.id} type="button">${item.text}</button>`}
    ></lr-virtual-list>
  `);
  await settle(keyed);
  const targetBtn = keyed.shadowRoot!.querySelector<HTMLButtonElement>('button[data-id="id-1"]')!;
  await focusByKeyboard(targetBtn);
  items = items.filter((item) => item.id !== 'id-1');
  keyed.items = items;
  await settle(keyed);
  expect(targetBtn.isConnected, 'deleted focused button is not kept connected under a recycled slot').to.equal(false);
});

it('gives a row with its own key new content instead of the state of a row that left', async () => {
  type Row = { id: string };
  const rows: Row[] = Array.from({ length: 200 }, (_, index) => ({ id: `id-${index}` }));
  const renderRow = (row: Row) => html`<details data-id=${row.id}><summary>${row.id}</summary></details>`;
  for (const keyed of [
    { items: rows, keyFunction: (row: Row) => row.id },
    { source: { count: rows.length, itemAt: (index: number) => rows[index]!, keyAt: (index: number) => rows[index]!.id } },
  ]) {
    const el = document.createElement('lr-virtual-list') as LyraVirtualList<Row>;
    Object.assign(el, { ...keyed, renderItem: renderRow, rowHeight: 40 });
    el.style.setProperty('--lr-virtual-list-height', '200px');
    (await fixture<HTMLElement>(html`<div></div>`)).append(el);
    await settle(el);
    el.shadowRoot!.querySelector<HTMLDetailsElement>('[data-id="id-0"]')!.open = true;
    const base = el.scrollContainer!;
    base.scrollTop = 4000;
    base.dispatchEvent(new Event('scroll'));
    await settle(el);
    expect(el.shadowRoot!.querySelectorAll('[data-id="id-100"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('details[open]').length).to.equal(0);
  }
});

it('unsets the refs of a row with its own key when the row leaves the window', async () => {
  const mounted = new Set<number>();
  const callbacks = Array.from({ length: 200 }, (_, index) => (element?: Element) => {
    if (element) mounted.add(index);
    else mounted.delete(index);
  });
  const el = await fixture<LyraVirtualList<number>>(html`
    <lr-virtual-list
      row-height="40"
      style="--lr-virtual-list-height: 200px"
      .items=${callbacks.map((_, index) => index)}
      .keyFunction=${(item: number) => `row-${item}`}
      .renderItem=${(item: number) => html`<span ${ref(callbacks[item])}>${item}</span>`}
    ></lr-virtual-list>
  `);
  await settle(el);
  expect(mounted.has(0)).to.equal(true);
  el.scrollContainer!.scrollTop = 4000;
  el.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle(el);
  expect(mounted.has(0)).to.equal(false);
  expect(mounted.has(100)).to.equal(true);
  expect(mounted.size).to.equal(el.renderedRows.length);
});

it('recycles keyed row content in place when opted in via setVirtualListRecycledContent without changing roles', async () => {
  type Row = { id: string };
  const rows: Row[] = Array.from({ length: 200 }, (_, index) => ({ id: `id-${index}` }));
  const el = await fixture<LyraVirtualList<Row>>(html`
    <lr-virtual-list
      row-height="40"
      style="--lr-virtual-list-height: 200px"
      .items=${rows}
      .keyFunction=${(row: Row) => row.id}
      .renderItem=${(row: Row) => html`<span class="recycled-cell" data-id=${row.id}>${row.id}</span>`}
    ></lr-virtual-list>
  `);
  setVirtualListRecycledContent(el, true);
  await settle(el);
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')).to.equal('list');
  expect(el.shadowRoot!.querySelector('[part="row"]')!.getAttribute('role')).to.equal('listitem');
  const initialCells = new Set(el.shadowRoot!.querySelectorAll('.recycled-cell'));
  el.scrollContainer!.scrollTop = 4000;
  el.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle(el);
  const scrolledCells = [...el.shadowRoot!.querySelectorAll('.recycled-cell')];
  expect(scrolledCells.some(cell => initialCells.has(cell))).to.equal(true);
  setVirtualListRecycledContent(el, false);
  await settle(el);
  const beforeSecondScroll = new Set(el.shadowRoot!.querySelectorAll('.recycled-cell'));
  el.scrollContainer!.scrollTop = 0;
  el.scrollContainer!.dispatchEvent(new Event('scroll'));
  await settle(el);
  const afterSecondScroll = [...el.shadowRoot!.querySelectorAll('.recycled-cell')];
  expect(afterSecondScroll.some(cell => beforeSecondScroll.has(cell))).to.equal(false);
});

it('reaches the last row when the content is refreshed before the rows are measured', async () => {
  const el = await fixture<LyraVirtualList<number>>(html`
    <lr-virtual-list
      style="--lr-virtual-list-height: 200px"
      .source=${{ count: 200, itemAt: (index: number) => index }}
      .renderItem=${(item: number) => html`<div style="height:101px">${item}</div>`}
    ></lr-virtual-list>
  `);
  await settle(el);
  el.scrollToIndex(199, { align: 'auto', behavior: 'instant' });
  el.requestUpdate();
  await settle(el);
  await settle(el);
  const last = el.renderedRows.find((row) => row.dataset['rowIndex'] === '199');
  expect(last !== undefined).to.equal(true);
  const view = el.scrollContainer!.getBoundingClientRect();
  expect(last!.getBoundingClientRect().bottom).to.be.closeTo(view.bottom, 2);
});
