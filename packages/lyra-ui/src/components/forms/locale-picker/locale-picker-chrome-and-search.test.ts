import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-locale-picker.js';
import type { LyraLocalePicker } from './locale-picker.class.js';

describe('lr-locale-picker live search sync, strings forwarding, and chrome tokens', () => {
  it('reverts rejected search input when fieldset disables synchronously in the same task', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-locale-picker searchable open .locales=${['en', 'fr', 'de']}></lr-locale-picker>
      </fieldset>
    `);
    const el = fieldset.querySelector('lr-locale-picker') as LyraLocalePicker;
    await el.updateComplete;

    const search = el.input!;
    fieldset.disabled = true;
    search.value = 'fr';
    search.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(search.value).to.equal('');
  });

  it('forwards .strings overrides onto rendered lr-flag elements', async () => {
    const strings = { localePickerLabel: 'Custom language' };
    const el = await fixture<LyraLocalePicker>(html`
      <lr-locale-picker open .locales=${['en', 'fr']} .strings=${strings}></lr-locale-picker>
    `);
    await el.updateComplete;

    const flags = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement & { strings?: unknown }>('lr-flag'));
    expect(flags.length).to.be.greaterThan(0);
    for (const flag of flags) {
      expect(flag.strings).to.deep.equal(strings);
    }
  });

  it('honors chrome custom properties for color, font-family, shadow, and listbox surface', async () => {
    const el = await fixture<LyraLocalePicker>(html`
      <lr-locale-picker
        open
        data-lr-surface="solid"
        .locales=${['en', 'fr']}
        style="
          --lr-locale-picker-color: rgb(12, 34, 56);
          --lr-locale-picker-font-family: monospace;
          --lr-locale-picker-shadow: 0px 4px 12px rgb(0, 0, 0);
          --lr-locale-picker-listbox-bg: rgb(240, 241, 242);
          --lr-locale-picker-listbox-border-color: rgb(10, 20, 30);
          --lr-locale-picker-listbox-padding: 14px;
        "
      ></lr-locale-picker>
    `);
    await el.updateComplete;

    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

    expect(getComputedStyle(trigger).color).to.equal('rgb(12, 34, 56)');
    expect(getComputedStyle(trigger).fontFamily).to.include('monospace');
    expect(getComputedStyle(listbox).backgroundColor).to.match(
      /^rgb\(240,\s*241,\s*242\)$|^color\(srgb 0\.941\d* 0\.945\d* 0\.949\d*\)$/,
    );
    expect(getComputedStyle(listbox).borderTopColor).to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(listbox).paddingTop).to.equal('14px');
    expect(getComputedStyle(listbox).boxShadow).to.include('rgb(0, 0, 0)');
  });
});
