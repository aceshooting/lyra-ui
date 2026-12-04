import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-locale-picker.js';
import type { LyraLocalePicker } from '../../lr-locale-picker.js';

describe('lr-locale-picker pinned endonym fallback', () => {
  it('shows the pinned endonym when the running Intl has no display names', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(Intl, 'DisplayNames')!;
    class Empty {
      of(tag: string): string { return tag; }
    }
    Object.defineProperty(Intl, 'DisplayNames', { ...descriptor, value: Empty });
    try {
      const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker value="ga" without-flags .locales=${['ga', 'zz-ZZ']}></lr-locale-picker>`);
      await el.updateComplete;
      const label = el.shadowRoot!.querySelector('[part="trigger-label"]')!.textContent!.trim();
      expect(label).to.equal('Gaeilge');
    } finally {
      Object.defineProperty(Intl, 'DisplayNames', descriptor);
    }
  });
});
