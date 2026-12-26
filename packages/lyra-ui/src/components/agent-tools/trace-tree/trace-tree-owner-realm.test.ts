import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import '../../lr-trace-tree.js';
import type { LyraTraceTree } from './trace-tree.class.js';
import type { LyraSpan } from './span.js';

before(() => expectDevWarning('change-in-update'));

const spans = (count: number): LyraSpan[] => Array.from({ length: count }, (_, i) => ({
  id: `s${i}`, name: `Span ${i}`, kind: 'tool', startMs: i, endMs: i + 5, status: 'success',
  ...(i % 3 === 0 ? {} : { parentId: `s${i - 1}` }),
}));
const tree = (el: LyraTraceTree): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!;
const rows = (el: LyraTraceTree): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]')];
const press = (target: HTMLElement, key: string): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};
const mount = async (count = 1_200): Promise<{ box: HTMLElement; el: LyraTraceTree }> => {
  const box = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
    <lr-trace-tree .maxNodes=${5_000} .spans=${spans(count)}></lr-trace-tree></div>`);
  const el = box.querySelector<LyraTraceTree>('lr-trace-tree')!;
  await nextFrame();
  await el.updateComplete;
  return { box, el };
};

it('keeps the roving row on a visible ancestor and ignores a toggle press as focus', async () => {
  const { el } = await mount(9);
  el.activeSpanId = 's2';
  await el.updateComplete;
  el.collapseAll();
  await el.updateComplete;
  expect(rows(el).find((row) => row.tabIndex === 0)?.dataset['id']).to.equal('s0');
  const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!;
  const down = new MouseEvent('mousedown', { bubbles: true, composed: true, cancelable: true });
  toggle.dispatchEvent(down);
  expect(down.defaultPrevented).to.equal(true);
  el.expandAll();
  await el.updateComplete;
  expect(rows(el).length).to.equal(9);
});

it('ignores pointer and key input that reaches rows after removal', async () => {
  const { el } = await mount(9);
  let selected = 0;
  el.addEventListener('lr-span-select', () => { selected += 1; });
  const stale = tree(el);
  const row = rows(el)[0]!;
  const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!;
  el.remove();
  press(stale, 'Enter');
  press(stale, 'ArrowLeft');
  row.click();
  toggle.click();
  expect(selected).to.equal(0);
});

it('cancels pending scroll work and survives adoption into a document without a window', async () => {
  const { box, el } = await mount();
  box.scrollTop = 4_000;
  box.dispatchEvent(new Event('scroll'));
  box.dispatchEvent(new Event('scroll'));
  await waitUntil(() => !rows(el).some((row) => row.dataset['id'] === 's5'));
  el.collapseAll();
  await el.updateComplete;
  el.expandAll();
  await el.updateComplete;
  box.dispatchEvent(new Event('scroll'));
  const owner = document.implementation.createHTMLDocument();
  try {
    owner.body.append(el);
    el.spans = spans(1_300);
    el.activeSpanId = 's1000';
    await el.updateComplete;
    press(tree(el), 'End');
    await el.updateComplete;
    press(tree(el), 'Home');
    await el.updateComplete;
    el.activeSpanId = 'missing';
    await el.updateComplete;
    expect(rows(el).length).to.be.greaterThan(0);
  } finally {
    el.remove();
  }
});

it('handles row selection, toggles, and shadow-ancestor scrolling inside a same-origin iframe', async () => {
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size: 600px; block-size: 360px"></iframe>`);
  const frameDoc = iframe.contentDocument!;
  const scroller = frameDoc.createElement('div');
  scroller.style.blockSize = '240px';
  scroller.style.overflow = 'auto';
  const shadowHost = frameDoc.createElement('div');
  const shadow = shadowHost.attachShadow({ mode: 'open' });
  scroller.append(shadowHost);
  frameDoc.body.append(scroller);

  const el = document.createElement('lr-trace-tree') as LyraTraceTree;
  el.maxNodes = 5_000;
  el.spans = spans(300);
  shadow.append(el);
  await nextFrame();
  await el.updateComplete;

  const selected: string[] = [];
  el.addEventListener('lr-span-select', (event: Event) => {
    selected.push((event as CustomEvent<{ spanId: string }>).detail.spanId);
  });

  const firstRow = rows(el)[0]!;
  expect(scroller instanceof HTMLElement).to.equal(false);
  expect(el.ownerDocument === frameDoc).to.equal(true);
  firstRow.click();
  await el.updateComplete;
  expect(selected).to.deep.equal(['s0']);

  const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!;
  const down = new iframe.contentWindow!.MouseEvent('mousedown', { bubbles: true, composed: true, cancelable: true });
  toggle.dispatchEvent(down);
  expect(down.defaultPrevented).to.equal(true);
  toggle.click();
  await el.updateComplete;
  expect(rows(el).some((row) => row.dataset['id'] === 's1')).to.equal(false);
  toggle.click();
  await el.updateComplete;
  expect(rows(el).some((row) => row.dataset['id'] === 's1')).to.equal(true);

  scroller.scrollTop = scroller.scrollHeight;
  scroller.dispatchEvent(new iframe.contentWindow!.Event('scroll'));
  await waitUntil(() => {
    scroller.scrollTop = scroller.scrollHeight;
    return rows(el).some((row) => row.dataset['id'] === 's299');
  }, 'iframe shadow-ancestor scroll did not reach last trace row', { timeout: 5000 });
  expect(rows(el).some((row) => row.dataset['id'] === 's299')).to.equal(true);
});

it('handles SVG ancestors, non-HTML focus targets, text clicks, stale keydown, truncated roots, empty spans, and detached iframe realm', async () => {
  // SVG foreignObject ancestor with >1,000 rows exercises non-HTMLElement skip in resolveVirtualScrollTarget.
  const svgWrap = await fixture<HTMLDivElement>(html`<div style="block-size:200px;overflow:auto">
    <svg width="400" height="300"><foreignObject width="400" height="300">
      <lr-trace-tree .maxNodes=${5_000} .spans=${spans(1_200)}></lr-trace-tree>
    </foreignObject></svg>
  </div>`);
  const svgTree = svgWrap.querySelector<LyraTraceTree>('lr-trace-tree')!;
  await nextFrame();
  await svgTree.updateComplete;
  expect(rows(svgTree).length).to.be.greaterThan(0);

  // Shrink spans inside an earlier rAF of the same frame as onVirtualScroll so syncVirtualScrollPosition sees <= 1,000 rows.
  requestAnimationFrame(() => { svgTree.spans = spans(5); });
  svgWrap.scrollTop = 500;
  svgWrap.dispatchEvent(new Event('scroll'));
  await nextFrame();
  await nextFrame();
  await svgTree.updateComplete;

  // Non-HTML focus target (SVG icon inside shadowRoot) and Text-node click inside [part="base"].
  const iconSvg = svgTree.shadowRoot!.querySelector('svg');
  iconSvg?.dispatchEvent(new FocusEvent('focus'));
  const labelText = rows(svgTree)[0]!.querySelector('[part="name"]')!.firstChild!;
  labelText.dispatchEvent(new MouseEvent('click', { bubbles: true }));

  // Stale focusedId on synchronous keydown after spans replacement before updateComplete.
  const staleTree = tree(svgTree);
  svgTree.spans = [{ id: 'fresh-only', name: 'Fresh', kind: 'tool', startMs: 0, endMs: 5, status: 'success' }];
  press(staleTree, 'ArrowDown');
  await svgTree.updateComplete;

  // Truncated focused root span (without activeSpanId reservation) exercises visibleAncestor's root fallback, then empty spans.
  svgTree.maxNodes = 10;
  svgTree.spans = [
    { id: 'r1', name: 'Root 1', kind: 'tool', startMs: 0, endMs: 5, status: 'success' },
    { id: 'r2', name: 'Root 2', kind: 'tool', startMs: 10, endMs: 15, status: 'success' },
  ];
  await svgTree.updateComplete;
  rows(svgTree)[1]!.click();
  await svgTree.updateComplete;
  svgTree.maxNodes = 1;
  await svgTree.updateComplete;
  expect(rows(svgTree).map(r => r.dataset['id'])).to.deep.equal(['r1']);
  svgTree.spans = [];
  await svgTree.updateComplete;
  expect(rows(svgTree)).to.have.length(0);

  // Keydown on a stale [role="tree"] reference after switching to treeSource.
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${spans(3)}></lr-trace-tree>`);
  const oldTree = tree(el);
  const singleRow = {
    key: 'n1',
    parentKey: null,
    level: 1,
    position: 1,
    setSize: 1,
    childCount: 0,
    expanded: false,
    selected: false,
    value: { id: 'n1', name: 'Node', kind: 'tool' as const, startMs: 0, endMs: 10, status: 'success' as const },
  };
  el.treeSource = {
    revision: 1,
    project: async () => ({
      state: 's1',
      total: 1,
      summary: { startMs: 0, endMs: 10 },
      rows: {
        count: 1,
        keyAt: () => singleRow.key,
        itemAt: () => singleRow,
        indexOfKey: (key: string | number) => (key === singleRow.key ? 0 : -1),
      },
    }),
  };
  press(oldTree, 'ArrowDown');
  await el.updateComplete;
  expect(el.treeSource !== undefined).to.equal(true);

  // Detaching an iframe while a virtual trace-tree remains connected inside it clears defaultView while virtualScrollTarget is active.
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size:400px;block-size:200px"></iframe>`);
  const frameDoc = iframe.contentDocument!;
  const scroller = frameDoc.createElement('div');
  scroller.style.blockSize = '180px';
  scroller.style.overflow = 'auto';
  const vTree = document.createElement('lr-trace-tree') as LyraTraceTree;
  vTree.maxNodes = 5_000;
  vTree.spans = spans(1_200);
  scroller.append(vTree);
  frameDoc.body.append(scroller);
  await nextFrame();
  await vTree.updateComplete;
  iframe.remove();
  // Owner window is now null while vTree stays connected to frameDoc with an attached scroller listener.
  const internals = vTree as unknown as { onVirtualScroll(): void; syncVirtualScrollPosition(count: number): void };
  internals.onVirtualScroll();
  internals.syncVirtualScrollPosition(5);
  internals.syncVirtualScrollPosition(1_200);
  vTree.requestUpdate();
  await vTree.updateComplete;
  expect(vTree.ownerDocument.defaultView === null).to.equal(true);
});
