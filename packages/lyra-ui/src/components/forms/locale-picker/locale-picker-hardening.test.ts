import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { getLyraLocale, setLyraLocale } from '../../../localization.js';
import { setFlagUrlResolver } from '../../media/flag/flag.class.js';
import '../../lr-locale-picker.js';
import '../../../translations/fr/forms.js';
import '../../../translations/fr/shared.js';
import { LocalePickerCatalogCache, snapshotLocaleCatalog } from './locale-picker-catalog.js';
import type { LyraLocalePicker } from './locale-picker.class.js';

const trigger = (el: LyraLocalePicker) => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
const input = (el: LyraLocalePicker) => el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]');
const rows = (el: LyraLocalePicker) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')];
const activeTag = (el: LyraLocalePicker): string | undefined =>
  el.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-active]')?.dataset['value'];

describe('lr-locale-picker hardening', () => {
  let previousLocale: string;
  beforeEach(() => {
    previousLocale = getLyraLocale();
    setLyraLocale('en');
    setFlagUrlResolver(async () => 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"%3E%3C/svg%3E');
  });
  afterEach(async () => {
    fixtureCleanup();
    setFlagUrlResolver(null);
    setLyraLocale(previousLocale);
    await resetMouse();
  });

  it('never resolves an inherited object member as a locale name', async () => {
    const catalog = ['constructor', 'hasOwnProperty', '__proto__'];
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker searchable without-flags
      .locales=${catalog}></lr-locale-picker>`);
    el.open = true;
    await el.updateComplete;
    const labels = rows(el).map((row) => row.querySelector('[part="option-label"] > span')?.textContent?.trim());
    expect(labels).to.deep.equal(catalog);
    const search = input(el)!;
    search.value = 'has';
    search.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText' }));
    await el.updateComplete;
    expect(rows(el).map((row) => row.dataset['value'])).to.deep.equal(['hasOwnProperty']);
  });

  it('keeps the first match active when a printable key opens a closed searchable picker', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker searchable without-flags
      .locales=${['en', 'fr', 'de']}></lr-locale-picker>`);
    await focusByKeyboard(trigger(el));
    await sendKeys({ press: 'f' });
    await waitUntil(() => el.open && input(el) !== null, 'the printable key never opened the search');
    await el.updateComplete;
    expect(activeTag(el)).to.equal('fr');
    await waitUntil(() => el.shadowRoot!.activeElement === input(el), 'the search input never took focus');
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => el.value === 'fr', 'Enter did not commit the first match');
  });

  it('drops the typed query when a printable-key open is vetoed', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker searchable without-flags
      .locales=${['en', 'fr', 'de']}></lr-locale-picker>`);
    el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
    await focusByKeyboard(trigger(el));
    await sendKeys({ press: 'f' });
    await el.updateComplete;
    expect(el.open).to.equal(false);
    el.open = true;
    await el.updateComplete;
    expect(input(el)!.value).to.equal('');
    expect(rows(el).map((row) => row.dataset['value'])).to.deep.equal(['en', 'fr', 'de']);
  });

  it('does not count reportValidity() on a barred picker as interaction', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker required disabled without-flags
      .locales=${['en', 'fr']}></lr-locale-picker>`);
    expect(el.reportValidity()).to.equal(true);
    el.disabled = false;
    await el.updateComplete;
    expect(el.matches(':state(invalid)')).to.equal(true);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });

  it('removes the name attribute when name is cleared and reflects disabled without re-entry', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en']}></lr-locale-picker>`);
    el.name = 'language';
    await el.updateComplete;
    expect(el.getAttribute('name')).to.equal('language');
    el.name = '';
    await el.updateComplete;
    expect(el.hasAttribute('name')).to.equal(false);

    const host = el as unknown as { updateValidity(): void };
    const original = host.updateValidity;
    let calls = 0;
    host.updateValidity = function (this: unknown) {
      calls += 1;
      return original.call(this);
    };
    try {
      el.disabled = true;
      expect(calls).to.equal(1);
      calls = 0;
      el.required = true;
      expect(calls).to.equal(1);
    } finally {
      host.updateValidity = original;
    }
  });

  it('outlines a hovered option under forced colors', async function () {
    try { await setForcedColors('active'); } catch { this.skip(); }
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags
        .locales=${['en', 'fr', 'de']}></lr-locale-picker>`);
      el.open = true;
      await el.updateComplete;
      const option = rows(el).find((row) => !row.hasAttribute('data-active'))!;
      await hoverUntilMatched(option, 'the option never matched :hover');
      expect(option.hasAttribute('data-active')).to.equal(false);
      expect(getComputedStyle(option).outlineStyle).to.not.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });
});

it('admits no row from a list of unreadable length and searches a tag no runtime can name', () => {
  const endless = new Proxy(['en'], {
    get: (target, key, receiver) => key === 'length' ? Number.NaN : Reflect.get(target, key, receiver) as unknown,
  });
  expect(snapshotLocaleCatalog(endless).rows).to.deep.equal([]);
  const entries = [{ tag: 'not_a_locale!', label: 'House style' }, { tag: 'fr', label: 'French' }];
  expect(new LocalePickerCatalogCache().visibleEntries(entries, true, 'house', 'en')).to.deep.equal([entries[0]]);
});
