import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-time-input.js';
import type { LyraTimeInput } from '../../lr-time-input.js';

describe('lr-time-input actions that lock in the same task', () => {
  for (const lock of ['readonly', 'disabled'] as const) {
    it(`keeps its value when it becomes ${lock} before the clear button is pressed`, async () => {
      const el = await fixture<LyraTimeInput>(html`<lr-time-input value="09:30" with-clear></lr-time-input>`);
      const events: string[] = [];
      for (const name of ['lr-clear', 'lr-input', 'lr-change']) el.addEventListener(name, () => events.push(name));
      const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
      el[lock] = true;
      clear.click();
      await el.updateComplete;
      expect(el.value).to.equal('09:30');
      expect(events).to.deep.equal([]);
      el[lock] = false;
      await el.updateComplete;
      const enabled = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
      enabled.click();
      enabled.click();
      expect(el.value).to.equal('');
      expect(events.filter(name => name === 'lr-clear').length).to.equal(1);
    });
  }
});
