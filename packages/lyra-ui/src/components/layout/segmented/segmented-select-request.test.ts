import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-segmented.js';
import type { LyraSegmented, LyraSegmentedChangeRequestDetail } from '../../lr-segmented.js';

const items = [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' },
  { value: 'c', label: 'C' },
];
const segment = (el: LyraSegmented, index: number): HTMLElement =>
  el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')[index]!;

describe('segmented select request', () => {
  it('keeps the previous selection when a request handler disables the control', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    const log: string[] = [];
    for (const event of ['lr-change', 'lr-activate']) el.addEventListener(event, () => log.push(event));
    el.addEventListener('lr-change-request', () => { el.disabled = true; }, { once: true });
    await focusByKeyboard(segment(el, 0));
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value).to.equal('a');
    expect(segment(el, 0).getAttribute('aria-checked')).to.equal('true');
    expect(log).to.deep.equal([]);

    el.disabled = false;
    await el.updateComplete;
    await focusByKeyboard(segment(el, 0));
    await sendKeys({ press: 'ArrowRight' });
    expect(el.value).to.equal('b');
    expect(log).to.deep.equal(['lr-change', 'lr-activate']);
  });

  it('lets a listener veto or resolve a user selection before anything commits', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    const log: string[] = [];
    const requests: LyraSegmentedChangeRequestDetail[] = [];
    let mode: 'veto' | 'resolve' | 'allow' = 'veto';
    el.addEventListener('lr-change-request', (event) => {
      requests.push({ ...event.detail });
      log.push(`request:${el.value}:${String(event.cancelable)}`);
      if (mode === 'veto') event.preventDefault();
      if (mode === 'resolve') el.value = 'c';
    });
    for (const name of ['lr-change', 'lr-activate']) el.addEventListener(name, () => log.push(name));

    segment(el, 1).click();
    await el.updateComplete;
    expect(el.value).to.equal('a');
    expect(segment(el, 0).getAttribute('aria-checked')).to.equal('true');
    expect(log).to.deep.equal(['request:a:true']);
    expect(requests).to.deep.equal([{ value: 'b', previousValue: 'a' }]);

    log.length = 0;
    await focusByKeyboard(segment(el, 0));
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value, 'a vetoed arrow key keeps the selection').to.equal('a');
    expect(segment(el, 1).getAttribute('aria-checked')).to.equal('false');
    expect(log).to.deep.equal(['request:a:true']);

    log.length = 0;
    mode = 'resolve';
    await focusByKeyboard(segment(el, 0));
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value, 'a listener write wins over the proposal').to.equal('c');
    expect(log).to.deep.equal(['request:a:true']);

    log.length = 0;
    mode = 'allow';
    segment(el, 1).click();
    await el.updateComplete;
    expect(el.value).to.equal('b');
    expect(log).to.deep.equal(['request:c:true', 'lr-change', 'lr-activate']);

    log.length = 0;
    segment(el, 1).click();
    expect(log, 're-picking the current value never asks').to.deep.equal(['lr-activate']);
  });
  for (const change of ['removes', 'disables'] as const) {
    it(`commits nothing when a request listener ${change} the requested segment`, async () => {
      const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
      const log: string[] = [];
      for (const name of ['lr-change', 'lr-activate']) el.addEventListener(name, () => log.push(name));
      el.addEventListener('lr-change-request', () => {
        el.items = change === 'removes'
          ? items.filter(item => item.value !== 'b')
          : items.map(item => item.value === 'b' ? { ...item, disabled: true } : item);
      }, { once: true });
      segment(el, 1).click();
      await el.updateComplete;
      expect([el.value, log.join()]).to.deep.equal(['a', '']);
    });
  }

  it('keeps focus on the requested value when the request listener changes its position', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    const first = segment(el, 0);
    await focusByKeyboard(first);
    el.addEventListener('lr-change-request', () => { el.items = [items[0]!, items[2]!, items[1]!]; });
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(el.value).to.equal('b');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-value')).to.equal('b');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-value')).to.equal('b');
  });

  it('activates an equivalent item recreated in a change listener', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    const activated: string[] = [];
    el.addEventListener('lr-change', () => { el.items = [{ ...items[1]! }]; });
    el.addEventListener('lr-activate', (event) => activated.push(event.detail.value));
    segment(el, 1).click();
    expect(activated).to.deep.equal(['b']);
    await el.updateComplete;
    expect(segment(el, 0).getAttribute('aria-checked')).to.equal('true');
  });

  it('does not activate a replacement with a different accessible name in a change listener', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    const activated: string[] = [];
    el.addEventListener('lr-change', () => { el.items = [{ ...items[1]!, ariaLabel: 'Replacement' }]; });
    el.addEventListener('lr-activate', (event) => activated.push(event.detail.value));
    segment(el, 1).click();
    expect([el.value, ...activated]).to.deep.equal(['b']);
  });

  it('does not activate a segment disabled in the change listener', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    const activated: string[] = [];
    el.addEventListener('lr-change', () => { el.items = [{ value: 'b', label: 'B', disabled: true }]; });
    el.addEventListener('lr-activate', (event) => activated.push(event.detail.value));
    segment(el, 1).click();
    expect(activated).to.deep.equal([]);
  });

  it('commits an equivalent segment and emits lr-activate when a request listener re-assigns identical items', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    const log: string[] = [];
    for (const name of ['lr-change', 'lr-activate']) el.addEventListener(name, () => log.push(name));
    el.addEventListener('lr-change-request', () => { el.items = items.map(item => ({ ...item })); }, { once: true });
    segment(el, 1).click();
    await el.updateComplete;
    expect([el.value, log.join(), segment(el, 1).getAttribute('aria-checked')]).to.deep.equal(['b', 'lr-change,lr-activate', 'true']);
  });

  it('emits lr-activate but not lr-change when a request listener accepts by assigning the same value directly', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Plan" value="a" .items=${items}></lr-segmented>`);
    const log: string[] = [];
    for (const name of ['lr-change', 'lr-activate']) el.addEventListener(name, () => log.push(name));
    el.addEventListener('lr-change-request', () => { el.value = 'b'; }, { once: true });
    segment(el, 1).click();
    await el.updateComplete;
    expect([el.value, log.join()]).to.deep.equal(['b', 'lr-activate']);
  });

  it('commits nothing when a request listener disconnects the control', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-segmented label="Plan" value="a" .items=${items}></lr-segmented></div>`);
    const el = wrapper.querySelector<LyraSegmented>('lr-segmented')!;
    const log: string[] = [];
    el.addEventListener('lr-change', () => log.push('lr-change'));
    el.addEventListener('lr-change-request', () => el.remove(), { once: true });
    segment(el, 1).click();
    expect([el.value, log.join()]).to.deep.equal(['a', '']);
  });
});
