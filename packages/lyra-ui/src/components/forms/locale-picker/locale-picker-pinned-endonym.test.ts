import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { fetchedModule } from '../../../../test/resource-entries.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-locale-picker.js';
import type { LyraLocalePicker } from '../../lr-locale-picker.js';

describe('lr-locale-picker pinned endonym fallback', () => {
  it('loads fallback names only for a missing display name, including the first type-ahead key', async () => {
    const tableLoaded = () => fetchedModule(/\/locale-names\.generated\.(?:ts|js)$/u, {
      control: /\/locale-picker-catalog\.(?:ts|js)$/u,
    });
    const labels = [{ tag: 'en', label: 'English' }, { tag: 'el', label: 'Greek' }];
    const labeled = await fixture<LyraLocalePicker>(html`
      <lr-locale-picker value="en" without-flags .locales=${labels}></lr-locale-picker>
    `);
    labeled.open = true;
    await labeled.updateComplete;
    const options = () => [...labeled.shadowRoot!.querySelectorAll('[part="option-label"] > span:first-child')]
      .map(row => row.textContent?.trim());
    expect(options()).to.deep.equal(['English', 'Greek']);
    expect(tableLoaded(), 'explicit labels').to.equal(false);
    labeled.open = false;
    await labeled.updateComplete;

    const original = Intl.DisplayNames.prototype.of;
    Intl.DisplayNames.prototype.of = tag => tag;
    try {
      const el = await fixture<LyraLocalePicker>(html`
        <lr-locale-picker value="en" without-flags .locales=${[labels[0], { tag: 'el', label: ' ' }]}></lr-locale-picker>
      `);
      const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
      await focusByKeyboard(trigger);
      expect(tableLoaded(), 'unseen option').to.equal(false);
      const requested: string[] = [];
      el.addEventListener('lr-change-request', event => { event.preventDefault(); requested.push(event.detail.value); });
      trigger.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ε' }));
      await waitUntil(() => requested.length > 0, 'matches the native label on the first key');
      expect(requested).to.deep.equal(['el']);
      expect(tableLoaded()).to.equal(true);
      el.open = true;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[data-value="el"] [part="option-label"]')?.textContent).to.contain('Ελληνικά');
      labeled.open = true;
      await labeled.updateComplete;
      expect(options()).to.deep.equal(['English', 'Greek']);
    } finally { Intl.DisplayNames.prototype.of = original; }
  });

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
