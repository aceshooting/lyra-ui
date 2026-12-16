import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-segmented.js';
import type { LyraSegmented } from '../../lr-segmented.js';

const items = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Gamma' },
];
const segment = (el: LyraSegmented, index: number): HTMLElement =>
  el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')[index]!;
const focusedIndex = (el: LyraSegmented): string | null =>
  (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['index'] ?? null;

describe('lr-segmented hardening', () => {
  it('renders no template whitespace inside a segment under a preserving white-space', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"
      ><lr-segmented label="Plan" value="a" .items=${[{ value: 'a', label: 'Alpha', icon: '*' }, ...items.slice(1)]}></lr-segmented
    ></div>`);
    const el = wrapper.querySelector<LyraSegmented>('lr-segmented')!;
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el.shadowRoot!.querySelector('[part="base"]')!)).to.deep.equal([]);
  });

  it('keeps scroll-layout labels on one line and lets wrap layouts break them', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" .items=${[
      { value: 'a', label: 'A rather long segment label' },
    ]}></lr-segmented>`);
    expect(getComputedStyle(segment(el, 0)).whiteSpace).to.equal('nowrap');
    el.layout = 'wrap';
    await el.updateComplete;
    expect(getComputedStyle(segment(el, 0)).whiteSpace).to.equal('normal');
  });

  it('moves focus and emits lr-activate when a controlled listener accepts the request itself', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    const log: string[] = [];
    el.addEventListener('lr-change-request', (event) => { el.value = event.detail.value; });
    el.addEventListener('lr-activate', (event) => log.push(`activate:${event.detail.value}`));
    el.addEventListener('lr-change', (event) => log.push(`change:${event.detail.value}`));
    await focusByKeyboard(segment(el, 0));
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value).to.equal('b');
    expect(focusedIndex(el)).to.equal('1');
    expect(segment(el, 1).tabIndex).to.equal(0);
    expect(log).to.deep.equal(['activate:b']);
  });

  it('still refuses a listener that redirects the request to another value', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    const log: string[] = [];
    el.addEventListener('lr-change-request', () => { el.value = 'c'; });
    el.addEventListener('lr-activate', (event) => log.push(`activate:${event.detail.value}`));
    await focusByKeyboard(segment(el, 0));
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value).to.equal('c');
    expect(focusedIndex(el)).to.equal('0');
    expect(log).to.deep.equal([]);
  });

  it('removes focus from a segment when the whole control becomes disabled', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    await focusByKeyboard(segment(el, 0));
    expect(focusedIndex(el)).to.equal('0');
    el.disabled = true;
    await el.updateComplete;
    expect(focusedIndex(el)).to.equal(null);
  });

  it('removes focus from a segment when every item becomes disabled', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    await focusByKeyboard(segment(el, 0));
    el.items = items.map((item) => ({ ...item, disabled: true }));
    await el.updateComplete;
    expect(focusedIndex(el)).to.equal(null);
  });

  it('restores declared defaults on attribute removal and repairs an invalid label-placement', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" label-placement="start" .items=${items}></lr-segmented>`);
    el.removeAttribute('value');
    await el.updateComplete;
    expect(el.value).to.equal('');
    el.setAttribute('label-placement', 'sideways');
    await el.updateComplete;
    expect(el.labelPlacement).to.equal('top');
    expect(el.getAttribute('label-placement')).to.equal('top');
    el.removeAttribute('label-placement');
    await el.updateComplete;
    expect(el.labelPlacement).to.equal('top');
    (el as unknown as { labelPlacement: unknown }).labelPlacement = 'diagonal';
    expect(el.labelPlacement).to.equal('top');
    (el as unknown as { value: unknown }).value = null;
    expect(el.value).to.equal('');
  });

  it('still reflects the default label-placement on first render', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" .items=${items}></lr-segmented>`);
    expect(el.getAttribute('label-placement')).to.equal('top');
  });

  it('moves focus without lr-activate when a listener prevents the request and assigns the value itself', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    const log: string[] = [];
    el.addEventListener('lr-change-request', (event) => {
      event.preventDefault();
      el.value = event.detail.value;
    });
    el.addEventListener('lr-activate', (event) => log.push(`activate:${event.detail.value}`));
    el.addEventListener('lr-change', (event) => log.push(`change:${event.detail.value}`));
    await focusByKeyboard(segment(el, 0));
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value).to.equal('b');
    expect(focusedIndex(el)).to.equal('1');
    expect(segment(el, 1).tabIndex).to.equal(0);
    expect(log).to.deep.equal([]);
  });

  it('normalizes size from markup, removal and script, and reflects the default', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" .items=${items}></lr-segmented>`);
    expect(el.getAttribute('size')).to.equal('m');
    el.size = 'l';
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal('l');
    el.removeAttribute('size');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    el.setAttribute('size', 'gigantic');
    expect([el.size, el.getAttribute('size')]).to.deep.equal(['m', 'm']);
    (el as unknown as { size: unknown }).size = 'huge';
    await el.updateComplete;
    expect([el.size, el.getAttribute('size')]).to.deep.equal(['m', 'm']);
  });
});
