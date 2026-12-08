import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-span-waterfall.js';
import type { LyraSpanWaterfall } from '../../lr-span-waterfall.js';
import type { LyraSpan } from '../trace-tree/span.js';

const SPANS: LyraSpan[] = [
  { id: 'early', name: 'Early', kind: 'llm', status: 'success', startMs: 0, endMs: 100 },
  { id: 'late', name: 'Late', kind: 'tool', status: 'success', startMs: 900, endMs: 1000 },
];
const bars = (el: LyraSpanWaterfall) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="bar"]')];

it('reports that no key can be revealed without a source', async () => {
  const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`);
  expect(await el.revealSourceKey('early')).to.equal(false);
  expect(bars(el).length).to.equal(2);
});

it('claims no navigation key while the view window hides every span', async () => {
  const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${SPANS} view-start-ms="300" view-end-ms="600"></lr-span-waterfall>`);
  expect(bars(el).every((bar) => bar.hidden)).to.equal(true);
  const list = el.shadowRoot!.querySelector<HTMLElement>('[role="list"]')!;
  const key = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
  list.dispatchEvent(key);
  expect(key.defaultPrevented).to.equal(false);
});

it('moves and selects only among bars inside a narrowed view window', async () => {
  const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${SPANS}></lr-span-waterfall>`);
  await focusByKeyboard(bars(el)[1]!);
  el.viewStartMs = 0;
  el.viewEndMs = 500;
  await el.updateComplete;
  expect(bars(el).map((bar) => bar.hidden)).to.deep.equal([false, true]);
  expect(bars(el)[0]!.tabIndex, 'the tab stop moves off the hidden bar').to.equal(0);
  await focusByKeyboard(bars(el)[0]!);
  await sendKeys({ press: 'End' });
  expect(el.shadowRoot!.activeElement === bars(el)[0]).to.equal(true);
  const selected = oneEvent(el, 'lr-span-select');
  await sendKeys({ press: 'Enter' });
  expect((await selected).detail.spanId).to.equal('early');
});

it('keeps stale legacy bars inert across source assignment and disconnect', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><lr-span-waterfall .spans=${SPANS}></lr-span-waterfall></div>
  `);
  const el = wrapper.querySelector('lr-span-waterfall')!;
  const selected: string[] = [];
  el.addEventListener('lr-span-select', event => selected.push(event.detail.spanId));
  bars(el)[0]!.click();
  expect(selected).to.deep.equal(['early']);

  // A click can arrive synchronously before Lit replaces the former row.
  el.treeSource = { revision: 1, project: async () => { throw new Error('Unavailable source'); } };
  bars(el)[1]!.click();
  expect(selected).to.deep.equal(['early']);
  el.treeSource = undefined;
  await el.updateComplete;
  const late = bars(el)[1]!;
  el.remove();
  late.click();
  expect(selected).to.deep.equal(['early']);

  wrapper.append(el);
  await el.updateComplete;
  bars(el)[1]!.click();
  expect(selected).to.deep.equal(['early', 'late']);
});

it('matches a quoted span id when updating the active bar in a document without a window', async () => {
  const id = 'tool["quoted"]';
  const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .spans=${[
    ...SPANS, { ...SPANS[0]!, id },
  ]}></lr-span-waterfall>`);
  const owner = document.implementation.createHTMLDocument();
  owner.body.append(el);
  try {
    expect(el.ownerDocument.defaultView).to.equal(null);
    const bar = bars(el).find(candidate => candidate.dataset['id'] === id)!;
    const calls: Array<ScrollIntoViewOptions | boolean | undefined> = [];
    bar.scrollIntoView = options => { calls.push(options); };
    el.activeSpanId = id;
    await el.updateComplete;
    expect(calls).to.deep.equal([{ block: 'nearest', behavior: 'instant' }]);
    expect(bar.tabIndex).to.equal(0);
  } finally { el.remove(); }
});

it('syncs roving tabindex on bar focus/click, ignores repeated Enter/Space activation, and refits a remounted axis', async () => {
  const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall style="inline-size: 160px" .spans=${SPANS}></lr-span-waterfall>`);
  const [early, late] = bars(el);
  expect(early!.tabIndex).to.equal(0);
  expect(late!.tabIndex).to.equal(-1);

  late!.click();
  expect(early!.tabIndex).to.equal(-1);
  expect(late!.tabIndex).to.equal(0);

  let activations = 0;
  el.addEventListener('lr-span-select', () => { activations += 1; });
  const list = el.shadowRoot!.querySelector<HTMLElement>('[role="list"]')!;
  for (const key of ['Enter', ' ']) {
    const repeated = new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true });
    list.dispatchEvent(repeated);
    expect(repeated.defaultPrevented).to.equal(true);
  }
  expect(activations).to.equal(0);

  el.withoutAxis = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="axis"]') === null).to.equal(true);
  el.withoutAxis = false;
  await el.updateComplete;
  const ticks = el.shadowRoot!.querySelectorAll('[part="tick"]');
  expect(ticks.length).to.be.greaterThan(0);
});
