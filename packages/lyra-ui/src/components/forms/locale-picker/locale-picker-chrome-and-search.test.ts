import { expect, fixture, fixtureCleanup, html } from '@open-wc/testing';
import '../../lr-locale-picker.js';
import type { LyraLocalePicker } from './locale-picker.class.js';
import { setFlagUrlResolver } from '../../media/flag/flag.class.js';

const TEST_FLAG_SRC = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"%3E%3C/svg%3E';

describe('lr-locale-picker live search sync, strings forwarding, and chrome tokens', () => {
  before(() => setFlagUrlResolver(async () => TEST_FLAG_SRC));
  after(() => {
    fixtureCleanup();
    setFlagUrlResolver(null);
  });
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

  it('honors --lr-locale-picker-trigger-shadow and --lr-locale-picker-trigger-flag-size without resizing option flags', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div>
      <lr-locale-picker .locales=${['en', 'fr']} value="fr"></lr-locale-picker>
      <lr-locale-picker
        open
        .locales=${['en', 'fr']}
        value="fr"
        style="--lr-locale-picker-trigger-shadow: 0px 2px 6px rgb(11, 12, 13); --lr-locale-picker-trigger-flag-size: 28px;"
      ></lr-locale-picker>
      <lr-locale-picker
        trigger-display="flag"
        .locales=${['en', 'fr']}
        value="fr"
        style="--lr-locale-picker-trigger-flag-size: 24px; --lr-locale-picker-trigger-shadow: 0px 2px 6px rgb(11, 12, 13); --lr-form-control-focus-shadow: 0px 0px 0px 3px rgb(21, 22, 23);"
      ></lr-locale-picker>
    </div>`);
    const [defEl, themedEl, compactEl] = Array.from(wrap.querySelectorAll<LyraLocalePicker>('lr-locale-picker'));
    await Promise.all([defEl!.updateComplete, themedEl!.updateComplete, compactEl!.updateComplete]);

    // Unset regression: no trigger shadow and trigger flag inherits trigger font-size.
    const defTrigger = defEl!.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    const defFlag = defEl!.shadowRoot!.querySelector<HTMLElement>('[part="trigger-flag"]')!;
    expect(getComputedStyle(defTrigger).boxShadow).to.equal('none');
    expect(getComputedStyle(defFlag).fontSize).to.equal(getComputedStyle(defTrigger).fontSize);

    // Trigger shadow paints on resting/open trigger and trigger-flag-size scales only trigger-flag.
    const themedTrigger = themedEl!.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    const themedFlag = themedEl!.shadowRoot!.querySelector<HTMLElement>('[part="trigger-flag"]')!;
    const optionFlag = themedEl!.shadowRoot!.querySelector<HTMLElement>('[part="option-flag"]')!;
    expect(getComputedStyle(themedTrigger).boxShadow).to.include('rgb(11, 12, 13)');
    expect(getComputedStyle(themedFlag).fontSize).to.equal('28px');
    expect(getComputedStyle(themedFlag).blockSize).to.equal('28px');
    expect(getComputedStyle(optionFlag).fontSize).to.not.equal('28px');

    // Flag-only mode also honors trigger-flag-size, and focus halo still overrides trigger shadow on focus.
    const compactTrigger = compactEl!.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    const compactFlag = compactEl!.shadowRoot!.querySelector<HTMLElement>('[part="trigger-flag"]')!;
    expect(getComputedStyle(compactFlag).fontSize).to.equal('24px');
    expect(getComputedStyle(compactTrigger).boxShadow).to.include('rgb(11, 12, 13)');
    compactTrigger.focus();
    expect(getComputedStyle(compactTrigger).boxShadow).to.include('rgb(21, 22, 23)');
  });

  it('reflects the searchable property onto the host attribute', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker .locales=${['en', 'fr']}></lr-locale-picker>`);
    expect(el.hasAttribute('searchable')).to.equal(false);
    el.searchable = true;
    await el.updateComplete;
    expect(el.hasAttribute('searchable')).to.equal(true);
    el.searchable = false;
    await el.updateComplete;
    expect(el.hasAttribute('searchable')).to.equal(false);
  });
});
