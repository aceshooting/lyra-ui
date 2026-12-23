import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-input.js';
import type { LyraInput } from './input.class.js';

// Its own file: the staged keypad runtime loads once per page, and these presses arrive before it has.
it('keeps a staged draft typed while the keypad runtime is still loading', async () => {
  // A first element settles the shared token layer, so the next renders within a few microtasks.
  await fixture(html`<lr-input label="Warm up"></lr-input>`);
  const el = document.createElement('lr-input') as LyraInput;
  el.keypad = true;
  el.keypadCommit = 'staged';
  el.label = 'PIN';
  document.body.append(el);
  try {
    for (let turn = 0; turn < 50 && !el.shadowRoot?.querySelector('button'); turn += 1) await Promise.resolve();
    const key = (text: string): HTMLButtonElement =>
      [...el.shadowRoot!.querySelectorAll('button')].find((button) => button.textContent!.trim() === text)!;
    key('1').click();
    key('2').click();
    await el.updateComplete;
    expect(el.value).to.equal('');
    await waitUntil(() => sinkTexts('polite').includes('12'));
    key('Apply').click();
    expect(el.value).to.equal('12');
  } finally {
    el.remove();
  }
});
