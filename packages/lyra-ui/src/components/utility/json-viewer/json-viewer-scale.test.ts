import { expect, fixture, html } from '@open-wc/testing';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import { describeVirtualizedTreeToggleContract } from '../../../../test/contracts/viewer-scale-contracts.js';
import type { LyraJsonViewer } from './json-viewer.class.js';
import '../../lr-json-viewer.js';

it('moves the search cursor without rebuilding a 1,000-value JSON tree', async () => {
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer .data=${Array.from({ length: 1000 }, (_, index) => `Match ${index}`)}></lr-json-viewer>`);
  await el.runSearch('Match');
  await el.searchNext();
  const seam = el as unknown as { renderNode(...args: unknown[]): unknown };
  const original = seam.renderNode;
  let nodes = 0;
  seam.renderNode = function (...args) { nodes++; return original.apply(this, args); };
  try {
    await el.searchNext();
    await el.updateComplete;
    recordScaleMeasurement('lr-json-viewer', 'cursor@1000', { nodes });
    expect(nodes).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="value"][data-active]').length).to.equal(1);
  } finally { seam.renderNode = original; }
});

it('keeps already search-expanded branches stable when navigating nested matches', async () => {
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer .data=${Array.from({ length: 1000 }, (_, index) => ({ value: `Match ${index}` }))}></lr-json-viewer>`);
  await el.runSearch('Match');
  const seam = el as unknown as { renderNode(...args: unknown[]): unknown };
  const original = seam.renderNode;
  let nodes = 0;
  seam.renderNode = function (...args) { nodes++; return original.apply(this, args); };
  try {
    await el.searchNext();
    await el.updateComplete;
    recordScaleMeasurement('lr-json-viewer', 'nested-cursor@1000', { nodes });
    expect(nodes).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="value"][data-active]').length).to.equal(1);
  } finally { seam.renderNode = original; }
});

it('reopens a manually collapsed ancestor when navigating to its search match', async () => {
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer .data=${[{ value: 'Match one' }, { value: 'Match two' }]}></lr-json-viewer>`);
  await el.runSearch('Match');
  const seam = el as unknown as { toggle(pathKey: string, expanded: boolean): void; expandedOverrides: Map<string, boolean> };
  seam.expandedOverrides = new Map([['[0]', false]]);
  await el.updateComplete;
  await el.searchNext();
  await el.updateComplete;
  expect(seam.expandedOverrides.get('[0]')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="value"][data-active]')?.textContent).to.include('Match one');
});

it('renders a chevron only where a row can expand, keeping leaf keys aligned with container keys', async () => {
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer .data=${{ leaf: 1, branch: { inner: 2 }, empty: {} }}></lr-json-viewer>`);
  const root = el.shadowRoot!;
  expect(root.querySelectorAll('[part="toggle"][hidden]').length).to.equal(3);
  expect(root.querySelectorAll('[part="toggle"][hidden] svg').length).to.equal(0);
  expect(root.querySelectorAll('[part="toggle"]:not([hidden]) svg').length).to.equal(2);
  const left = (name: string): number => [...root.querySelectorAll('[part="key"]')]
    .find((key) => key.textContent === name)!.getBoundingClientRect().left;
  expect(left('leaf')).to.be.closeTo(left('branch'), 0.5);
  expect(left('empty')).to.be.closeTo(left('branch'), 0.5);
});

it('virtualizes height-capped legacy JSON beyond 250 rows and reveals off-screen search matches', async () => {
  const data = Array.from({ length: 1_000 }, (_, i) => ({ id: i, label: `Match ${i}` }));
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer max-height="320px" expand-depth="3" .data=${data}></lr-json-viewer>`);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.be.lessThan(150);

  expect(await el.runSearch('Match 900')).to.equal(1);
  await el.searchNext();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="value"][data-active]')?.textContent).to.include('Match 900');

  el.clearSearch();
  await el.updateComplete;

  const small = await fixture<LyraJsonViewer>(html`<lr-json-viewer max-height="320px" .data=${Array.from({ length: 50 }, (_, i) => i)}></lr-json-viewer>`);
  await small.updateComplete;
  expect(small.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
  expect(small.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(52);
});

it('virtualizes legacy JSON under CSS max-height, host height/max-height, ancestor scroller, and escaped keys', async () => {
  const data = Array.from({ length: 400 }, (_, i) => (
    i === 350
      ? { 'quoted"key\\path': `Special ${i}`, empty: {}, nested: { deep: 'hit-deep' } }
      : { id: i, label: `Item ${i}` }
  ));

  for (const tpl of [
    html`<lr-json-viewer style="--lr-json-viewer-max-height: 280px" .data=${data}></lr-json-viewer>`,
    html`<lr-json-viewer style="height: 280px" .data=${data}></lr-json-viewer>`,
    html`<lr-json-viewer style="max-height: 280px" .data=${data}></lr-json-viewer>`,
    html`<div style="height: 280px; overflow-y: auto"><lr-json-viewer .data=${data}></lr-json-viewer></div>`,
  ]) {
    const wrap = await fixture<HTMLElement>(tpl);
    const el = (wrap.matches('lr-json-viewer') ? wrap : wrap.querySelector('lr-json-viewer')!) as LyraJsonViewer;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.be.lessThan(150);

    expect(await el.runSearch('Special 350')).to.equal(1);
    await el.searchNext();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.be.lessThan(150);
    expect(el.shadowRoot!.querySelector('[part="value"][data-active]')?.textContent).to.include('Special 350');
    wrap.remove();
  }

  const collapsed = await fixture<LyraJsonViewer>(html`<lr-json-viewer max-height="280px" expand-depth="1" .data=${data}></lr-json-viewer>`);
  await collapsed.updateComplete;
  expect(collapsed.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
  expect(await collapsed.runSearch('hit-deep')).to.equal(1);
  await collapsed.searchNext();
  await collapsed.updateComplete;
  expect(collapsed.shadowRoot!.querySelector('[part="value"][data-active]')?.textContent).to.include('hit-deep');

  const truncated = await fixture<LyraJsonViewer>(html`<lr-json-viewer max-height="280px" max-nodes="250" .data=${data}></lr-json-viewer>`);
  await truncated.updateComplete;
  expect(truncated.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
  expect(truncated.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);
});

describeVirtualizedTreeToggleContract<LyraJsonViewer>({
  label: 'JSON',
  mount: () => {
    const data = {
      first: { a: 1, b: 2, nested: { x: 10, y: 20 } },
      items: Array.from({ length: 300 }, (_, i) => ({ id: i, text: `Entry ${i}` })),
    };
    return fixture<LyraJsonViewer>(html`<lr-json-viewer max-height="320px" .data=${data}></lr-json-viewer>`);
  },
  secondBranchKey: '["items"]',
  toggleSelector: '[part="toggle"]:not([hidden])',
  rowSelector: '[part="row"]',
  heights: [28, 34],
});

it('lets go of the rows of cleared data and reuses them while the data stays', async () => {
  const data = Array.from({ length: 5000 }, (_, index) => index);
  const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer max-height="20rem" max-nodes="50000" .data=${data}></lr-json-viewer>`);
  const cache = () => (el as unknown as { virtualProjectionCache?: { projection: object | null } }).virtualProjectionCache;
  const rows = cache()!.projection;
  expect(rows !== null).to.equal(true);
  el.copyable = true;
  await el.updateComplete;
  expect(cache()!.projection === rows).to.equal(true);
  el.data = null;
  await el.updateComplete;
  expect(cache() === undefined).to.equal(true);
});
