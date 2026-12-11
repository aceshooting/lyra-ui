import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-sequence-playback.js';
import type { LyraSequencePlayback } from '../../lr-sequence-playback.js';

function rateSelect(el: LyraSequencePlayback): HTMLSelectElement {
  return el.shadowRoot!.querySelector<HTMLSelectElement>('[part="rate"]')!;
}

function rateValues(el: LyraSequencePlayback): string[] {
  return [...rateSelect(el).options].map((option) => option.value);
}

describe('lr-sequence-playback rate choice edges', () => {
  it('falls back to the default rate choices when rates is not a list', async () => {
    const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback with-rate item-count="4"></lr-sequence-playback>`);
    el.rates = [0.25, 3];
    await el.updateComplete;
    expect(rateValues(el)).to.deep.equal(['0.25', '1', '3']);
    Reflect.set(el, 'rates', 'fast');
    await el.updateComplete;
    expect(el.rates).to.deep.equal([0.5, 1, 1.5, 2]);
    expect(rateValues(el)).to.deep.equal(['0.5', '1', '1.5', '2']);
  });

  it('announces a rate change only when the chosen rate differs from the current one', async () => {
    const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback with-rate item-count="4"></lr-sequence-playback>`);
    const rates: number[] = [];
    el.addEventListener('lr-sequence-rate', (event) => rates.push((event as CustomEvent<{ rate: number }>).detail.rate));
    const select = rateSelect(el);
    select.value = '1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(rates).to.deep.equal([]);
    expect(el.playbackRate).to.equal(1);
    select.value = '2';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(rates).to.deep.equal([2]);
    expect(el.playbackRate).to.equal(2);
    select.value = '2';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(rates).to.deep.equal([2]);
  });
});
