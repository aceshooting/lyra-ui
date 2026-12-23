import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import '../../lr-span-waterfall.js';
import type { LyraSpanWaterfall } from '../../lr-span-waterfall.js';
import type { LyraSpan } from '../trace-tree/span.js';

before(() => expectDevWarning('change-in-update'));

const spans = (count: number): LyraSpan[] => Array.from({ length: count }, (_, i) => ({
  id: `s${i}`, name: `Span ${i}`, kind: 'tool', startMs: i, endMs: i + 5, status: 'success',
}));
const bar = (el: LyraSpanWaterfall, id: string): HTMLButtonElement | null =>
  el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="bar"][data-id="${id}"]`);
const list = (el: LyraSpanWaterfall): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[role="list"]')!;
const press = (target: HTMLElement, key: string): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};
const mount = async (): Promise<{ box: HTMLElement; el: LyraSpanWaterfall }> => {
  const box = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
    <lr-span-waterfall .maxNodes=${5_000} .spans=${spans(1_200)}></lr-span-waterfall></div>`);
  const el = box.querySelector('lr-span-waterfall')!;
  await nextFrame();
  await el.updateComplete;
  return { box, el };
};

it('moves between mounted virtual rows and keeps the focused row mounted outside the window', async () => {
  const { box, el } = await mount();
  await focusByKeyboard(bar(el, 's0')!);
  await sendKeys({ press: 'ArrowDown' });
  expect((el.shadowRoot!.activeElement as HTMLElement).dataset['id']).to.equal('s1');
  el.activeSpanId = 's3';
  await el.updateComplete;
  await focusByKeyboard(bar(el, 's1')!);
  box.scrollTop = box.scrollHeight;
  box.querySelector('lr-span-waterfall')!.dispatchEvent(new Event('scroll'));
  box.dispatchEvent(new Event('scroll'));
  box.dispatchEvent(new Event('scroll'));
  // The last row mounts once the scroll position catches up with the estimated height.
  await waitUntil(() => { box.scrollTop = box.scrollHeight; return bar(el, 's1199') !== null; }, 'last row', { timeout: 5000 });
  expect(bar(el, 's1') !== null, 'focused row pinned above the window').to.equal(true);
  const active = () => (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id'];
  await sendKeys({ press: 'End' });
  await waitUntil(() => active() === 's1199');
  box.scrollTop = 0;
  await waitUntil(() => bar(el, 's2') !== null);
  expect(bar(el, 's1199') !== null, 'focused row pinned below the window').to.equal(true);
  box.scrollTop = 4000;
  el.remove();
  expect(el.isConnected).to.equal(false);
});

it('renders a virtual list whose view window hides every row and ignores input after removal', async () => {
  const { el } = await mount();
  let selected = 0;
  el.addEventListener('lr-span-select', () => { selected += 1; });
  el.viewStartMs = 100_000;
  el.viewEndMs = 100_010;
  await el.updateComplete;
  press(list(el), 'Enter');
  el.viewStartMs = null;
  el.viewEndMs = null;
  await el.updateComplete;
  const stale = list(el);
  el.remove();
  press(stale, 'Enter');
  press(stale, 'x');
  expect(selected).to.equal(0);
});

it('stays usable while adopted into a document without a window', async () => {
  const { el } = await mount();
  const owner = document.implementation.createHTMLDocument();
  try {
    owner.body.append(el);
    el.spans = spans(1_300);
    el.activeSpanId = 's1000';
    await el.updateComplete;
    press(list(el), 'End');
    await el.updateComplete;
    press(list(el), 'Home');
    await el.updateComplete;
    el.activeSpanId = 'missing';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.be.greaterThan(0);
  } finally {
    el.remove();
  }
});
