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
