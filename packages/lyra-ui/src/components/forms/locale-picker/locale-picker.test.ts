import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, oneEvent, html, aTimeout, waitUntil } from '@open-wc/testing';
import { sendKeys, setViewport } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import type { PropertyValues } from 'lit';
import '../../lr-locale-picker.js';
import '../../../translations/fa.js';
import '../../../translations/he.js';
import type { LyraLocalePicker } from '../../lr-locale-picker.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { getRegisteredLyraLocales, registerLyraLocale, setLyraLocale, getLyraLocale } from '../../../internal/localization.js';
import { localeNativeName } from '../../media/flag/language-map.js';
import { setFlagUrlResolver } from '../../media/flag/flag.class.js';
import { setForcedColors } from "../../../../test/wtr-media.js";
import { restoreLyraLocaleAfterEach } from '../../../../test/active-locale.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-locale-picker', 'show-flags');

// These selection/formatting fixtures intentionally omit a translated catalog. Declare only
// their expected English fallbacks; warnings for any other key or locale stay visible.
before(() => {
  expectLocaleFallback('fr', [
  'localePickerLabel',
  'loading',
  'localePickerRequired',
]);
  expectLocaleFallback('de', ['localePickerLabel', 'loading']);
  expectLocaleFallback('it', [
  'localePickerLabel',
  'loading',
  'localePickerRequired',
]);
  expectLocaleFallback('qaa-QA', ['loading']);
  expectLocaleFallback('x-lp-before-connect', ['loading']);
});

// Tests here switch the page locale; a failing one must not leave its locale for the next.
restoreLyraLocaleAfterEach();

const TEST_FLAG_SRC = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"%3E%3C/svg%3E';
setFlagUrlResolver(async () => TEST_FLAG_SRC);

function trigger(el: LyraLocalePicker): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
}
function rows(el: LyraLocalePicker): NodeListOf<HTMLElement> {
  return el.shadowRoot!.querySelectorAll('[part="option"]');
}
interface ManagedLocalePickerPopup {
  isActive(): boolean;
  isTopmost(): boolean;
}
function popupOverlay(el: LyraLocalePicker): ManagedLocalePickerPopup | undefined {
  return (el as unknown as { overlayHandle?: ManagedLocalePickerPopup }).overlayHandle;
}
function requiredItem<T>(items: ArrayLike<T>, index: number, description: string): T {
  const item = items[index];
  if (item === undefined) throw new Error(`Missing ${description} at index ${index}.`);
  return item;
}

it('renders the localized catalog limit and removes it when the catalog fits', async () => {
  const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags></lr-locale-picker>`);
  el.strings = { localePickerInputLimit: 'Catalog admission is limited' };
  el.locales = Array(513).fill('en');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Catalog admission is limited');
  el.locales = ['en'];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(0);
});

it('keeps the default flag-label trigger and exposes independent trigger label styling', async () => {
  const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker open value="fr" .locales=${['en', 'fr']}></lr-locale-picker>`);
  expect(el.triggerDisplay).to.equal('flag-label');
  const label = () => el.shadowRoot!.querySelector<HTMLElement>('[part="trigger-label"]')!;
  expect(label()?.textContent).to.equal(localeNativeName('fr'));
  expect(el.shadowRoot!.querySelectorAll('[part="trigger-flag"]').length).to.equal(1);
  const style = document.createElement('style');
  style.textContent = 'lr-locale-picker::part(trigger-label) { font-weight: 800; }';
  document.head.append(style);
  try { expect(getComputedStyle(label()).fontWeight).to.equal('800'); } finally { style.remove(); }
  el.triggerDisplay = 'label';
  el.open = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="trigger-flag"]').length).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part="option-flag"]').length).to.equal(2);
  expect(getComputedStyle(label()).position).to.not.equal('absolute');
  el.setAttribute('trigger-display', 'flag');
  await el.updateComplete;
  el.removeAttribute('trigger-display');
  await el.updateComplete;
  expect(el.triggerDisplay).to.equal('flag-label');
  expect(el.shadowRoot!.querySelectorAll('[part="trigger-flag"]').length).to.equal(1);
});

for (const direction of ['ltr', 'rtl'] as const) {
  it(`renders a 36px flag-only trigger with an accessible current language in ${direction}`, async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker dir=${direction} value="fr"
      trigger-display="flag" aria-label="Interface language" hint="Choose your language"
      size="s" style="inline-size:36px;--lr-theme-form-control-height-s:36px"
      .locales=${['en', 'fr', 'he']}></lr-locale-picker>`);
    const button = trigger(el);
    const rect = button.getBoundingClientRect();
    expect(rect.width).to.equal(36);
    expect(rect.height).to.equal(36);
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger-label"]')!;
    expect(label?.textContent).to.equal(localeNativeName('fr'));
    expect(label.getBoundingClientRect().width).to.be.at.most(1);
    expect(button.getAttribute('aria-label')).to.equal('Interface language');
    expect(button.getAttribute('aria-describedby')?.split(' ')).to.include(label.id);
    expect(button.getAttribute('aria-describedby')?.split(' ')).to.include('locale-picker-hint');
    expect(el.shadowRoot!.querySelectorAll('[part="expand-icon"]').length).to.equal(0);
    const flag = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger-flag"]')!;
    const flagRect = flag.getBoundingClientRect();
    expect(Math.abs(flagRect.left + flagRect.width / 2 - rect.left - rect.width / 2)).to.be.at.most(1);
    await expect(el).to.be.accessible();
    el.open = true;
    await el.updateComplete;
    expect(rows(el).length).to.equal(3);
    const selected = el.shadowRoot!.querySelector<HTMLElement>('[part="option"][aria-selected="true"]')!;
    expect(selected.textContent).to.include(localeNativeName('fr'));
    expect(selected.querySelector<HTMLElement>('[part="option-label"]')!.getBoundingClientRect().width).to.be.greaterThan(1);
    await expect(el).to.be.accessible();
    el.style.setProperty('--lr-locale-picker-trigger-height', '48px');
    expect(button.getBoundingClientRect().width).to.equal(48);
    expect(button.getBoundingClientRect().height).to.equal(48);
  });
}

it('keeps compact keyboard commits, form values, locale preview and flag opt-out coherent', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-locale-picker trigger-display="flag" name="language"
    value="en" .locales=${['en', 'fr']}></lr-locale-picker></form>`);
  const el = form.querySelector('lr-locale-picker')!;
  el.focus();
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => el.open);
  await sendKeys({ press: 'End' });
  const changed = oneEvent(el, 'lr-change');
  await sendKeys({ press: 'Enter' });
  expect((await changed).detail.value).to.equal('fr');
  await el.updateComplete;
  expect(new FormData(form).get('language')).to.equal('fr');
  const label = () => el.shadowRoot!.querySelector<HTMLElement>('[part="trigger-label"]')!;
  expect(label().textContent).to.equal(localeNativeName('fr'));
  expect(el.open).to.equal(false);
  el.withoutFlags = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('lr-flag').length).to.equal(0);
  expect(getComputedStyle(label()).position).to.not.equal('absolute');
  expect(el.shadowRoot!.querySelectorAll('[part="expand-icon"]').length).to.equal(1);
  el.value = '';
  el.locale = 'he';
  el.required = true;
  el.withoutFlags = false;
  await el.updateComplete;
  expect(label().textContent).to.equal(localeNativeName('he'));
  expect(el.value).to.equal('');
  expect(el.validity.valueMissing).to.equal(true);
  expect(trigger(el).getAttribute('aria-describedby')?.split(' ')).to.include(label().id);
});

it('rejects direct open writes while disabled or synchronously fieldset-disabled', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset><lr-locale-picker .locales=${['en', 'fr']}></lr-locale-picker></fieldset>
  `);
  const el = fieldset.querySelector('lr-locale-picker') as LyraLocalePicker;
  el.disabled = true;
  el.open = true;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;

  el.disabled = false;
  fieldset.disabled = true;
  el.setAttribute('open', '');
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;
});

it("restores its declared size default when the attribute is removed", async () => {
  const el = (await fixture(
    html`<lr-locale-picker size="xl"></lr-locale-picker>`
  )) as LyraLocalePicker;
  el.removeAttribute("size");
  await el.updateComplete;
  expect(el.size).to.equal("m");
});

it("keeps active and selected options visually distinct in forced-colors mode", async () => {
  await setForcedColors("active");
  try {
    const el = (await fixture(html`
      <lr-locale-picker value="en" .locales=${["en", "fr"]}></lr-locale-picker>
    `)) as LyraLocalePicker;
    el.open = true;
    await el.updateComplete;
    const [selected, active] = rows(el);
    active!.setAttribute("data-active", "");

    expect(getComputedStyle(selected!).borderStyle).to.equal("double");
    expect(getComputedStyle(active!).outlineStyle).to.equal("dashed");
  } finally {
    await setForcedColors("none");
  }
});

it('inherits public trigger geometry from an ancestor across a size tier', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-locale-picker-trigger-padding: 7px 11px; --lr-locale-picker-trigger-min-height: 49px; --lr-locale-picker-font-size: 18px; --lr-locale-picker-expand-size: 22px; --lr-locale-picker-gap: 13px; --lr-locale-picker-radius: 17px">
      <lr-locale-picker size="2xs" .locales=${['en', 'fr']}></lr-locale-picker>
    </div>
  `);
  const el = wrapper.querySelector('lr-locale-picker') as LyraLocalePicker;
  await el.updateComplete;
  const button = trigger(el);
  const computed = getComputedStyle(button);
  expect(computed.paddingTop).to.equal('7px');
  expect(computed.paddingInlineStart).to.equal('11px');
  expect(computed.minBlockSize).to.equal('49px');
  expect(computed.fontSize).to.equal('18px');
  expect(computed.gap).to.equal('13px');
  expect(computed.borderTopLeftRadius).to.equal('17px');
  const expand = el.shadowRoot!.querySelector('[part="expand-icon"]') as HTMLElement;
  expect(getComputedStyle(expand).minInlineSize).to.equal('22px');
});

it('inherits the theme-wide form-control radius at a compact size tier', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-theme-form-control-radius: 17px">
      <lr-locale-picker size="xs" .locales=${['en', 'fr']}></lr-locale-picker>
    </div>
  `);
  const el = wrapper.querySelector('lr-locale-picker') as LyraLocalePicker;
  await el.updateComplete;
  expect(getComputedStyle(trigger(el)).borderTopLeftRadius).to.equal('17px');
});

it('uses the scoped selected-option font weight inherited from an ancestor', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-locale-picker-option-selected-font-weight: 350">
      <lr-locale-picker open value="fr" .locales=${['en', 'fr']}></lr-locale-picker>
    </div>
  `);
  const el = wrapper.querySelector('lr-locale-picker') as LyraLocalePicker;
  await el.updateComplete;
  const selected = el.shadowRoot!.querySelector<HTMLElement>('[part="option"][aria-selected="true"]')!;
  expect(getComputedStyle(selected).fontWeight).to.equal('350');
});

// -- Baseline rendering / form participation --------------------------------

it('renders a trigger button and a closed listbox by default', async () => {
  const el = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
  expect(trigger(el) != null).to.equal(true);
  expect(el.open).to.be.false;
});

it('opens the listbox by clicking the trigger, and closes it by clicking again', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.be.true;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('disabled prevents opening and reflects the attribute', async () => {
  const el = (await fixture(
    html`<lr-locale-picker disabled .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  expect(el.hasAttribute('disabled')).to.be.true;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('participates in native form submission via name/value', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-locale-picker name="locale" value="fr" .locales=${['fr', 'de']}></lr-locale-picker>
    </form>
  `);
  const data = new FormData(form);
  expect(data.get('locale')).to.equal('fr');
});

it('formResetCallback restores the value-attribute default', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-locale-picker name="locale" value="fr" .locales=${['fr', 'de']}></lr-locale-picker>
    </form>
  `);
  const el = form.querySelector('lr-locale-picker') as LyraLocalePicker;
  el.value = 'de';
  await el.updateComplete;
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal('fr');
});

it('relays trigger blur/focus once as native FocusEvents with relatedTarget, and never lr-focus/lr-blur', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const outside = document.createElement('button');
  const aliases: string[] = [];
  el.addEventListener('lr-focus', () => aliases.push('lr-focus'));
  el.addEventListener('lr-blur', () => aliases.push('lr-blur'));

  const focusEvent = oneEvent(el, 'focus');
  trigger(el).dispatchEvent(new FocusEvent('focus', { relatedTarget: outside }));
  const focus: Event = await focusEvent;
  if (!(focus instanceof FocusEvent)) throw new Error('The relayed focus was not a FocusEvent.');
  expect(focus.relatedTarget === outside).to.be.true;
  const blurEvent = oneEvent(el, 'blur');
  trigger(el).dispatchEvent(new FocusEvent('blur', { relatedTarget: outside }));
  const blur: Event = await blurEvent;
  if (!(blur instanceof FocusEvent)) throw new Error('The relayed blur was not a FocusEvent.');
  expect(blur.relatedTarget === outside).to.be.true;
  // v9 dropped the v8 lr-focus/lr-blur compatibility aliases -- only the native pair remains.
  expect(aliases).to.deep.equal([]);
});

it('click()/focus()/blur() forward to the internal trigger', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.click();
  await el.updateComplete;
  expect(el.open).to.be.true;
  el.open = false;
  await el.updateComplete;

  // Compare a derived primitive, never the DOM node itself, as chai's actual/expected -- a
  // failing DOM-node assertion hangs the whole file under wtr (see docs/agents/testing.md).
  el.focus();
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.be.true;
});

it('suppresses host focus/click in the same task that fieldset disablement starts', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset><lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker></fieldset>
  `);
  const el = fieldset.querySelector('lr-locale-picker') as LyraLocalePicker;
  fieldset.disabled = true;
  el.focus();
  el.click();
  expect(el.shadowRoot!.activeElement === null).to.be.true;
  expect(el.open).to.be.false;
});

// -- Registry export behavior is covered by localization.test.ts;
//    obligations below map to this component's own contract. --------------

// An unset locales catalog matches getRegisteredLyraLocales() and updates live.
it('with locales unset, the offered list matches getRegisteredLyraLocales and updates live when a new locale registers', async () => {
  const el = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const before = getRegisteredLyraLocales();
  expect(rows(el).length).to.equal(before.length);

  registerLyraLocale('x-locale-picker-live-test', { noData: 'test' });
  await el.updateComplete;
  const after = getRegisteredLyraLocales();
  expect(after.length).to.equal(before.length + 1);
  expect(rows(el).length).to.equal(after.length);
});

// An explicit `locales` catalog overrides auto-discovery entirely, in both forms.
it('locales set as a plain string[] overrides the auto-discovered list', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  expect(rows(el).length).to.equal(2);
  expect(requiredItem(rows(el), 0, 'French locale').dataset['value']).to.equal('fr');
  expect(requiredItem(rows(el), 1, 'German locale').dataset['value']).to.equal('de');
});

it('treats an explicit empty locale catalog as authoritative and undefined as automatic', async () => {
  const el = await fixture<LyraLocalePicker>(html`
    <lr-locale-picker .locales=${[]}></lr-locale-picker>
  `);
  el.open = true;
  await el.updateComplete;
  expect(rows(el)).to.have.length(0);

  el.locales = undefined;
  await el.updateComplete;
  expect(rows(el).length).to.equal(getRegisteredLyraLocales().length);
});

it('owns a bounded readonly snapshot of an explicit locale catalog', async () => {
  const source = [{ tag: 'fr', label: 'Français' }];
  const el = await fixture<LyraLocalePicker>(html`
    <lr-locale-picker .locales=${source}></lr-locale-picker>
  `);
  el.open = true;
  await el.updateComplete;
  source[0]!.label = 'Forged';
  source.push({ tag: 'de', label: 'Deutsch' });
  expect(el.locales).to.deep.equal([{ tag: 'fr', label: 'Français' }]);
  expect(Object.isFrozen(el.locales)).to.be.true;
  expect(Object.isFrozen(el.locales![0])).to.be.true;
  expect(rows(el)).to.have.length(1);
  expect(rows(el)[0]!.textContent).to.contain('Français');
});

it('rejects malformed and hostile locale rows while retaining valid siblings', async () => {
  const hostile = Object.create(null) as Record<string, unknown>;
  Object.defineProperty(hostile, 'tag', {
    get(): never {
      throw new Error('hostile locale row');
    },
  });
  const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker></lr-locale-picker>`);
  el.locales = [
    null,
    42,
    { tag: '' },
    { tag: 'fr', label: 42 },
    hostile,
    { tag: 'de', label: 'Deutsch', country: 'de' },
  ] as unknown as LyraLocalePicker['locales'];
  el.open = true;
  await el.updateComplete;

  expect(el.locales).to.deep.equal([{ tag: 'de', label: 'Deutsch', country: 'de' }]);
  expect(rows(el)).to.have.length(1);
  expect(requiredItem(rows(el), 0, 'normalized locale').dataset['value']).to.equal('de');

  el.locales = 'not-an-array' as unknown as LyraLocalePicker['locales'];
  await el.updateComplete;
  expect(el.locales).to.deep.equal([]);
  expect(rows(el)).to.have.length(0);
});

it('locales set as {tag,label}[] overrides the auto-discovered list and honors a custom label', async () => {
  const el = (await fixture(
    html`<lr-locale-picker
      .locales=${[{ tag: 'fr', label: 'Français (bientôt)' }, { tag: 'de' }]}
    ></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  expect(requiredItem(rows(el), 0, 'French locale').textContent).to.contain('Français (bientôt)');
  const german = requiredItem(rows(el), 1, 'German locale');
  expect(german.dataset['value']).to.equal('de');
  expect(german.textContent).to.contain(localeNativeName('de'));
});

// Each row includes its flag, native name, and tag; withoutFlags omits the flag entirely.
it('shows a flag, native name, and tag per row when withoutFlags is off (the default)', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const row = requiredItem(rows(el), 0, 'French locale');
  expect(row.querySelector('lr-flag')).to.exist;
  expect(row.textContent).to.contain(localeNativeName('fr'));
  expect(row.textContent).to.contain('fr');
});

it('renders Persian and Hebrew regional entries with native names and derived regional flags', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fa-IR', 'he-IL']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;

  const offered = [...rows(el)];
  expect(offered.map((row) => row.dataset['value'])).to.deep.equal(['fa-IR', 'he-IL']);
  const persian = requiredItem(offered, 0, 'Persian locale');
  const hebrew = requiredItem(offered, 1, 'Hebrew locale');
  expect(persian.textContent).to.contain(localeNativeName('fa-IR'));
  expect(hebrew.textContent).to.contain(localeNativeName('he-IL'));
  expect((persian.querySelector('lr-flag') as HTMLElement).getAttribute('language')).to.equal('fa-IR');
  expect((hebrew.querySelector('lr-flag') as HTMLElement).getAttribute('language')).to.equal('he-IL');
});

it('auto-discovers imported Persian and Hebrew catalogs', async () => {
  const el = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const offered = [...rows(el)].map((row) => row.dataset['value']);
  expect(offered).to.include('fa');
  expect(offered).to.include('he');
});

it('uses the Persian and Hebrew catalog labels through regional fallback', async () => {
  const persian = (await fixture(
    html`<lr-locale-picker locale="fa-IR" .locales=${['fa', 'he']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const hebrew = (await fixture(
    html`<lr-locale-picker locale="he-IL" .locales=${['fa', 'he']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  expect(trigger(persian).getAttribute('aria-label')).to.equal('زبان');
  expect(trigger(hebrew).getAttribute('aria-label')).to.equal('שפה');
});

it('withoutFlags omits the flag element entirely, not just visually', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr']} without-flags></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  // .length (a number), never the queried node itself, as chai's actual -- see the
  // click()/focus()/blur() test above for why a failing DOM-node assertion hangs the file.
  expect(requiredItem(rows(el), 0, 'French locale').querySelectorAll('lr-flag').length).to.equal(0);
});

it("a locales entry with country overrides that row's flag; a row without it keeps deriving from the tag", async () => {
  const el = (await fixture(
    html`<lr-locale-picker
      .locales=${[
        { tag: 'ar', country: 'lbn' },
        { tag: 'fr' },
      ]}
    ></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;

  const arFlag = requiredItem(rows(el), 0, 'Arabic locale').querySelector('lr-flag') as HTMLElement;
  expect(arFlag.getAttribute('country')).to.equal('lbn');
  expect(arFlag.hasAttribute('language')).to.be.false;

  const frFlag = requiredItem(rows(el), 1, 'French locale').querySelector('lr-flag') as HTMLElement;
  expect(frFlag.getAttribute('language')).to.equal('fr');
  expect(frFlag.hasAttribute('country')).to.be.false;
});

it('a plain string[] locales catalog never emits a country attribute', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['ar']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const flag = requiredItem(rows(el), 0, 'Arabic locale').querySelector('lr-flag') as HTMLElement;
  expect(flag.getAttribute('language')).to.equal('ar');
  expect(flag.hasAttribute('country')).to.be.false;
});

it("shows the current value's flag in the trigger, not just in the open listbox", async () => {
  const el = (await fixture(
    html`<lr-locale-picker open value="fr" .locales=${['en', 'fr']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const flag = trigger(el).querySelector('lr-flag') as HTMLElement;
  expect(flag != null).to.equal(true);
  expect(flag.getAttribute('language')).to.equal('fr');
});

it("trigger flag honors a locales entry's country override, same as the row does", async () => {
  const el = (await fixture(
    html`<lr-locale-picker value="ar" .locales=${[{ tag: 'ar', country: 'lb' }]}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const flag = trigger(el).querySelector('lr-flag') as HTMLElement;
  expect(flag.getAttribute('country')).to.equal('lb');
  expect(flag.hasAttribute('language')).to.be.false;
});

it('withoutFlags omits the trigger flag too, not just the row flags', async () => {
  const el = (await fixture(
    html`<lr-locale-picker open value="fr" .locales=${['fr']} without-flags></lr-locale-picker>`,
  )) as LyraLocalePicker;
  expect(trigger(el).querySelectorAll('lr-flag').length).to.equal(0);
});

// Selecting a row commits value, fires lr-change, and applies setLyraLocale().
it('selecting a row updates value, fires lr-change with {value, previousValue}, and calls setLyraLocale', async () => {
  setLyraLocale('en');
  const el = (await fixture(
    html`<lr-locale-picker open value="fr" .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;

  let detail:
    | { value: string; previousValue: string; direction: string } | undefined;
  el.addEventListener('lr-change', (e) => (detail = (e as CustomEvent).detail));
  setTimeout(() => requiredItem(rows(el), 1, 'German locale').click());
  await oneEvent(el, 'lr-change');
  expect(el.value).to.equal('de');
  expect(detail).to.deep.equal({ value: 'de', previousValue: 'fr', direction: 'ltr' });
  expect(getLyraLocale()).to.equal('de');
  setLyraLocale('en');
});

// The picked locale's writing direction travels with the pick, so a host applying `dir` to the
// page does not have to keep its own tag -> direction table.
it('reports the picked locale writing direction in lr-change detail', async () => {
  setLyraLocale('en');
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['he', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;

  let detail: { direction: string } | undefined;
  el.addEventListener('lr-change', (e) => (detail = (e as CustomEvent).detail));
  setTimeout(() => requiredItem(rows(el), 0, 'Hebrew locale').click());
  await oneEvent(el, 'lr-change');
  expect(detail?.direction).to.equal('rtl');
  setLyraLocale('en');
});

it('vetoes locale selection before changing value, popup, or global locale', async () => {
  setLyraLocale('en');
  const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`);
  let requests = 0;
  let notifications = 0;
  el.addEventListener('lr-change-request', (event) => { requests++; event.preventDefault(); });
  el.addEventListener('lr-change', () => notifications++);
  el.open = true;
  await el.updateComplete;
  requiredItem(rows(el), 0, 'French locale').click();
  expect(requests).to.equal(1);
  expect(notifications).to.equal(0);
  expect(el.value).to.equal('');
  expect(el.open).to.equal(true);
  expect(getLyraLocale()).to.equal('en');
});

it('notifies after commit without allowing a notification to veto the locale', async () => {
  setLyraLocale('en');
  const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`);
  let observations: unknown;
  el.addEventListener('lr-change', (event) => {
    event.preventDefault();
    observations = [event.cancelable, el.value, el.open, getLyraLocale()];
  });
  el.open = true;
  await el.updateComplete;
  requiredItem(rows(el), 0, 'French locale').click();
  expect(observations).to.deep.equal([false, 'fr', false, 'fr']);
  setLyraLocale('en');
});

// An unset value previews effectiveLocale, but required stays invalid until a real commit.
it('with value unset, the trigger previews effectiveLocale but required stays invalid until a real commit', async () => {
  // Pin the page-level locale explicitly -- effectiveLocale falls back to it, and other tests in
  // this file call setLyraLocale(), so this test does not rely on running after them in order.
  setLyraLocale('en');
  const el = (await fixture(
    html`<lr-locale-picker required .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  await el.updateComplete;
  expect(el.value).to.equal('');
  expect(trigger(el).textContent).to.contain(localeNativeName('en'));
  expect(el.checkValidity()).to.be.false;

  el.open = true;
  await el.updateComplete;
  setTimeout(() => requiredItem(rows(el), 0, 'French locale').click());
  await oneEvent(el, 'lr-change');
  expect(el.checkValidity()).to.be.true;
});

it('the default English required-validation message is localized via this.localize(), not hardcoded', async () => {
  const el = (await fixture(
    html`<lr-locale-picker required .locales=${['fr']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  await el.updateComplete;
  expect(el.validationMessage).to.equal('Please choose a language.');
});

it('recomputes localized intrinsic validity after strings and effective-locale changes without replacing a custom error', async () => {
  registerLyraLocale('qaa-QA', {
    localePickerLabel: 'Langue du catalogue',
    localePickerRequired: 'Choisissez dans le catalogue…',
  });
  const el = (await fixture(
    html`<lr-locale-picker required .locales=${['fr']}></lr-locale-picker>`,
  )) as LyraLocalePicker;

  el.strings = {
    localePickerLabel: 'Langue',
    localePickerRequired: 'Choisissez…',
  };
  await el.updateComplete;
  expect(trigger(el).getAttribute('aria-label'), 'the localized trigger is rendered').to.equal('Langue');
  expect(el.validationMessage).to.equal('Choisissez…');

  el.setCustomValidity('The server has not enabled this language.');
  el.strings = {};
  el.locale = 'qaa-QA';
  await el.updateComplete;
  expect(trigger(el).getAttribute('aria-label'), 'the catalog label is rendered').to.equal(
    'Langue du catalogue',
  );
  expect(trigger(el).textContent, 'the effective locale preview is rendered').to.contain(
    localeNativeName('qaa-QA'),
  );
  expect(el.validationMessage, 'caller custom validity survives library revalidation').to.equal(
    'The server has not enabled this language.',
  );

  el.setCustomValidity('');
  expect(el.validationMessage, 'clearing the caller error restores the current intrinsic message').to.equal(
    'Choisissez dans le catalogue…',
  );
});

it('uses a programmatic locale set before connection for its first localized intrinsic message', async () => {
  registerLyraLocale('x-lp-before-connect', {
    localePickerLabel: 'Langue avant connexion',
    localePickerRequired: 'Choisissez avant connexion…',
  });
  const el = document.createElement('lr-locale-picker') as LyraLocalePicker;
  el.required = true;
  el.locale = 'x-lp-before-connect';
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(trigger(el).getAttribute('aria-label')).to.equal('Langue avant connexion');
    expect(el.validationMessage).to.equal('Choisissez avant connexion…');
  } finally {
    el.remove();
  }
});

// Keyboard navigation.
it('navigates with ArrowDown/ArrowUp and commits the active row with Enter', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de', 'it']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const btn = trigger(el);
  el.open = true;
  await el.updateComplete;

  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  await el.updateComplete;
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  await el.updateComplete;
  setTimeout(() =>
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })),
  );
  await oneEvent(el, 'lr-change');
  expect(el.value).to.equal('de');
});

it('Home/End jump to the first/last row', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de', 'it']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const btn = trigger(el);

  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  await el.updateComplete;
  setTimeout(() =>
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })),
  );
  await oneEvent(el, 'lr-change');
  expect(el.value).to.equal('it');
});

it('scrolls Arrow, Home, End, typeahead, and replacement active rows into view safely', async () => {
  const catalog = Array.from({ length: 60 }, (_, index) => ({
    tag: `x-scroll-${index}`,
    label: index === 59 ? 'Zulu last locale' : `Locale ${String(index).padStart(2, '0')}`,
  }));
  const el = await fixture<LyraLocalePicker>(html`
    <lr-locale-picker .locales=${catalog} without-flags></lr-locale-picker>
  `);
  el.open = true;
  await el.updateComplete;
  const btn = trigger(el);
  const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(listbox.scrollTop).to.be.greaterThan(0);
  const endScrollTop = listbox.scrollTop;

  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(listbox.scrollTop).to.be.lessThan(endScrollTop);

  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(listbox.scrollTop).to.be.greaterThan(0);

  el.locales = catalog.slice(0, 2);
  await el.updateComplete;
  expect(btn.getAttribute('aria-activedescendant')).to.equal(rows(el)[1]?.id);
  expect(listbox.scrollTop).to.be.at.least(0);

  el.remove();
  await Promise.resolve();
});

it('rehomes the active option immediately when an open locale catalog shrinks', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de', 'it']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const btn = trigger(el);
  el.open = true;
  await el.updateComplete;

  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  await el.updateComplete;
  el.locales = ['fr'];
  await el.updateComplete;

  const optionIds = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]'), (row) => row.id);
  expect(optionIds).to.have.length(1);
  expect(btn.getAttribute('aria-activedescendant')).to.equal(optionIds[0]);
  expect(el.shadowRoot!.querySelectorAll('[part="option"][data-active]').length).to.equal(1);

  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(btn.getAttribute('aria-activedescendant')).to.equal(optionIds[0]);
});

it('type-ahead by native-name first letter jumps the active row to the match while open', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de', 'it']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const btn = trigger(el);
  const firstLetter = localeNativeName('de').charAt(0);
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: firstLetter, bubbles: true, cancelable: true }));
  await el.updateComplete;
  const active = el.shadowRoot!.querySelector('[part="option"][data-active]') as HTMLElement;
  expect(active.dataset['value']).to.equal('de');
});

it('Escape closes the listbox without changing value', async () => {
  const el = (await fixture(
    html`<lr-locale-picker open value="fr" .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const btn = trigger(el);
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  await el.updateComplete;
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(el.value).to.equal('fr');
});

// Accessibility checks in closed and open states.
it('is accessible', async () => {
  const el = (await fixture(
    html`<lr-locale-picker label="Language" .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  await expect(el).to.be.accessible();
});

it('is accessible while open', async () => {
  const el = (await fixture(
    html`<lr-locale-picker label="Language" .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  // `[part='listbox']`'s opacity transition (gated by :host([open])) is still running right after
  // `open` is set and the update settles. Left running, axe's color-contrast check factors in the
  // listbox's current (transitional) opacity, so sampling mid-fade blends its text and background
  // toward each other and reports a false "serious" violation. Finishing it outright matches the
  // idiom overlay.test.ts already uses for this same kind of reveal animation.
  el.shadowRoot!.querySelector('[part="listbox"]')?.getAnimations().forEach((animation) => animation.finish());
  await expect(el).to.be.accessible();
});

it('falls back to the derived native name when a locale entry has an explicit blank label', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .optionDisplay=${'label'} .locales=${[{ tag: 'fr', label: '' }]}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  el.shadowRoot!.querySelector('[part="listbox"]')?.getAnimations().forEach((animation) => animation.finish());
  const option = el.shadowRoot!.querySelector('[part="option"]');
  expect(option!.textContent!.trim()).to.equal(localeNativeName('fr'));
  await expect(el).to.be.accessible();
});

// RTL fixture: logical layout with no accidental Left/Right remap.
it('mirrors row text-align via logical properties under dir="rtl", with no Left/Right remap added', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div dir="rtl" lang="fa-IR"><lr-locale-picker .locales=${['fa-IR', 'he-IL']}></lr-locale-picker></div>
  `);
  const el = wrapper.querySelector('lr-locale-picker') as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const option = el.shadowRoot!.querySelector('[part="option"]') as HTMLElement;
  expect(getComputedStyle(option).textAlign).to.equal('start');

  const btn = trigger(el);
  const before = el.value;
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  await el.updateComplete;
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(el.value).to.equal(before);
});

it('applies size="2xs" with a 20px trigger min-height', async () => {
  const el = await fixture(html`<lr-locale-picker size="2xs"></lr-locale-picker>`);
  const triggerEl = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement;
  expect(getComputedStyle(triggerEl).minBlockSize).to.equal('20px');
});

it('reflects size="2xs" as a host attribute', async () => {
  const el = (await fixture(html`<lr-locale-picker size="2xs"></lr-locale-picker>`)) as LyraLocalePicker;
  expect(el.size).to.equal('2xs');
  expect(el.getAttribute('size')).to.equal('2xs');
});

it('renders the shared trigger height at every tier', async () => {
  const expected: ReadonlyArray<readonly [string, string]> = [
    ['2xs', '20px'],
    ['xs', '24px'],
    ['s', '32px'],
    ['m', '36px'],
    ['l', '40px'],
    ['xl', '56px'],
  ];
  for (const [size, px] of expected) {
    const el = await fixture(html`<lr-locale-picker size=${size}></lr-locale-picker>`);
    const triggerEl = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement;
    expect(getComputedStyle(triggerEl).minBlockSize, `size=${size}`).to.equal(px);
  }
});

it('accepts the Web Awesome size spellings, rendering small/medium/large as s/m/l', async () => {
  const pairs: ReadonlyArray<readonly [string, string]> = [
    ['small', 's'],
    ['medium', 'm'],
    ['large', 'l'],
  ];
  const box = (el: Element) => el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement;
  for (const [alias, step] of pairs) {
    const aliasEl = await fixture(html`<lr-locale-picker size=${alias}></lr-locale-picker>`);
    const stepEl = await fixture(html`<lr-locale-picker size=${step}></lr-locale-picker>`);
    expect(getComputedStyle(box(aliasEl)).minBlockSize, `min-block-size for ${alias}`).to.equal(
      getComputedStyle(box(stepEl)).minBlockSize,
    );
    expect(getComputedStyle(box(aliasEl)).fontSize, `font-size for ${alias}`).to.equal(
      getComputedStyle(box(stepEl)).fontSize,
    );
    expect(box(aliasEl).getBoundingClientRect().height, `laid-out height for ${alias}`).to.equal(
      box(stepEl).getBoundingClientRect().height,
    );
  }
});

// Unset-property behavior.
it('unset (only locales, or nothing) renders deterministically with no other new property touched', async () => {
  const el = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
  expect(el.value).to.equal('');
  expect(el.required).to.be.false;
  expect(el.withoutFlags).to.be.false;
  expect(el.open).to.be.false;
  expect(el.size).to.equal('m');
  expect(el.disabled).to.be.false;
  expect(trigger(el) != null).to.equal(true);
});

// -- Attribute parsing, ElementInternals fallback/passthrough,
//    setter edge cases, form-state restoration, type-ahead edge cases, keyboard
//    edge cases, and aria/describedby wiring. -------------------------------

describe('retired show-flags alias', () => {
  const flagCount = async (el: LyraLocalePicker): Promise<number> => {
    el.open = true;
    await el.updateComplete;
    return el.shadowRoot!.querySelectorAll('lr-flag').length;
  };

  it('keeps the flags for a bare or true show-flags attribute', async () => {
    for (const el of [
      (await fixture(html`<lr-locale-picker show-flags value="fr" .locales=${['fr']}></lr-locale-picker>`)) as LyraLocalePicker,
      (await fixture(html`<lr-locale-picker show-flags="true" value="fr" .locales=${['fr']}></lr-locale-picker>`)) as LyraLocalePicker,
    ]) {
      expect(el.withoutFlags).to.equal(false);
      expect(await flagCount(el)).to.equal(2);
    }
  });

  it('renders the canonical without-flags and the default flags', async () => {
    const without = (await fixture(html`<lr-locale-picker without-flags value="fr" .locales=${['fr']}></lr-locale-picker>`)) as LyraLocalePicker;
    const plain = (await fixture(html`<lr-locale-picker value="fr" .locales=${['fr']}></lr-locale-picker>`)) as LyraLocalePicker;
    expect(without.withoutFlags).to.equal(true);
    expect(await flagCount(without)).to.equal(0);
    expect(await flagCount(plain)).to.equal(2);
  });

});

it('falls back to a no-op ElementInternals when attachInternals is unavailable', async () => {
  const proto = HTMLElement.prototype as unknown as { attachInternals: unknown;
  };
  const original = proto.attachInternals;
  proto.attachInternals = undefined;
  try {
    const el = document.createElement('lr-locale-picker') as LyraLocalePicker;
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.form === null).to.be.true;
    expect(el.labels.length).to.equal(0);
    expect(el.willValidate).to.be.false;
    el.remove();
  } finally {
    proto.attachInternals = original;
  }
});

it('falls back to a no-op ElementInternals when attachInternals throws', async () => {
  const proto = HTMLElement.prototype as unknown as { attachInternals: () => ElementInternals;
  };
  const original = proto.attachInternals;
  proto.attachInternals = () => {
    throw new Error('simulated attachInternals failure');
  };
  try {
    const el = document.createElement('lr-locale-picker') as LyraLocalePicker;
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.form === null).to.be.true;
    expect(el.checkValidity()).to.be.true;
    el.remove();
  } finally {
    proto.attachInternals = original;
  }
});

it('exposes form/labels/validity/willValidate via ElementInternals passthrough getters', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-locale-picker name="locale" .locales=${['fr', 'de']}></lr-locale-picker></form>
  `);
  const el = form.querySelector('lr-locale-picker') as LyraLocalePicker;
  expect(el.form === form).to.be.true;
  expect(el.labels.length).to.equal(0);
  expect(el.validity.valid).to.be.true;
  expect(el.willValidate).to.be.true;
});

it('name setter removes the attribute when cleared, and tolerates a null assignment', async () => {
  const el = (await fixture(html`<lr-locale-picker name="locale"></lr-locale-picker>`)) as LyraLocalePicker;
  expect(el.getAttribute('name')).to.equal('locale');
  el.name = '';
  // Checked synchronously (before any pending Lit update flush): the hand-written setter calls
  // removeAttribute() immediately. A later microtask can re-add it via Lit's own separate
  // reflect:true property-to-attribute sync (using the default string converter, unrelated to
  // this setter's own removeAttribute call), so this assertion intentionally does not await
  // updateComplete first.
  expect(el.hasAttribute('name')).to.be.false;

  (el as unknown as { name: string | null }).name = null;
  expect(el.name).to.equal('');
});

it('value setter tolerates a null assignment, normalizing to an empty string', async () => {
  const el = (await fixture(html`<lr-locale-picker value="fr"></lr-locale-picker>`)) as LyraLocalePicker;
  expect(el.value).to.equal('fr');
  (el as unknown as { value: string | null }).value = null;
  expect(el.value).to.equal('');
});

it('defaultValue normalizes a null assignment and removes its reflected value attribute', async () => {
  const el = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
  el.defaultValue = 'fr';
  expect(el.getAttribute('value')).to.equal('fr');
  (el as unknown as { defaultValue: string | null }).defaultValue = null;
  expect(el.defaultValue).to.equal('');
  expect(el.hasAttribute('value')).to.equal(false);
  expect(el.value).to.equal('');
});

it('formStateRestoreCallback restores a string state and clears on a non-string state', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const restore = (
    el as unknown as { formStateRestoreCallback(state: string | File | FormData | null): void;
    }
  ).formStateRestoreCallback;
  restore.call(el, 'de');
  expect(el.value).to.equal('de');

  restore.call(el, null);
  expect(el.value).to.equal('');
});

it('reportValidity() delegates to the internal ElementInternals', async () => {
  const el = (await fixture(
    html`<lr-locale-picker required .locales=${['fr']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  await el.updateComplete;
  expect(el.reportValidity()).to.be.false;
  el.value = 'fr';
  await el.updateComplete;
  expect(el.reportValidity()).to.be.true;
});

it('resets the type-ahead buffer once the debounce window elapses', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de', 'it']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const btn = trigger(el);
  const deFirstLetter = localeNativeName('de').charAt(0);
  const itFirstLetter = localeNativeName('it').charAt(0);

  btn.dispatchEvent(new KeyboardEvent('keydown', { key: itFirstLetter, bubbles: true, cancelable: true }));
  await el.updateComplete;
  let active = el.shadowRoot!.querySelector('[part="option"][data-active]') as HTMLElement;
  expect(active.dataset['value']).to.equal('it');

  // wait-reason: the type-ahead buffer reset (~500 ms real timer) is the behavior under test
  await aTimeout(600); // let the debounce timer clear the buffer

  btn.dispatchEvent(new KeyboardEvent('keydown', { key: deFirstLetter, bubbles: true, cancelable: true }));
  await el.updateComplete;
  active = el.shadowRoot!.querySelector('[part="option"][data-active]') as HTMLElement;
  // If the buffer had NOT been reset by the debounce timer, this keystroke would search for
  // "<i-letter><d-letter>" (no match) and the active row would stay on "it" instead of moving.
  expect(active.dataset['value']).to.equal('de');
});

it('type-ahead while closed commits the matching row immediately', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de', 'it']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const btn = trigger(el);
  const firstLetter = localeNativeName('de').charAt(0);
  setTimeout(() =>
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: firstLetter, bubbles: true, cancelable: true })),
  );
  await oneEvent(el, 'lr-change');
  expect(el.value).to.equal('de');
});

it('type-ahead with no matching row leaves the active row unchanged', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const btn = trigger(el);
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="option"][data-active]') === null).to.be.true;
});

it('typeAhead no-ops defensively when there are no offered rows', async () => {
  const el = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
  Object.defineProperty(el, 'normalizedEntries', { get: () => [], configurable: true });
  expect(() => (el as unknown as { typeAhead(char: string): void }).typeAhead('a')).to.not.throw();
  expect(el.value).to.equal('');
});

it('show()/hide() are no-ops in already-settled states (open, disabled, or already closed)', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const api = el as unknown as { show(): void; hide(): void };
  api.hide(); // already closed -- no-op
  expect(el.open).to.be.false;

  api.show();
  await el.updateComplete;
  expect(el.open).to.be.true;
  api.show(); // already open -- no-op
  expect(el.open).to.be.true;

  el.disabled = true;
  await el.updateComplete;
  expect(el.open).to.be.false; // the disabled setter itself hides
  api.show(); // disabled -- no-op
  expect(el.open).to.be.false;
});

it('the trigger-click handler no-ops while disabled even when invoked directly', async () => {
  const el = (await fixture(
    html`<lr-locale-picker open .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  (el as unknown as { onTriggerClick(): void }).onTriggerClick();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('contains a synthetic trigger focus delivered during same-task disablement', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  let relayed = 0;
  el.addEventListener('focus', () => relayed++);
  el.disabled = true;
  trigger(el).dispatchEvent(new FocusEvent('focus'));
  expect(relayed).to.equal(0);
  expect(el.open).to.equal(false);
});

it('ignores listbox row clicks while disabled', async () => {
  const el = (await fixture(
    html`<lr-locale-picker open .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.disabled = true;
  requiredItem(rows(el), 0, 'French locale').click();
  await el.updateComplete;
  expect(el.value).to.equal('');
});

it('clicking the listbox background (not a row) does not commit anything', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const listbox = el.shadowRoot!.querySelector('[part="listbox"]') as HTMLElement;
  listbox.click();
  await el.updateComplete;
  expect(el.value).to.equal('');
});

it('ArrowDown/ArrowUp open a closed listbox instead of moving the active row', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const btn = trigger(el);
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(el.open).to.be.true;

  el.open = false;
  await el.updateComplete;
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(el.open).to.be.true;
});

it('Enter with no active row hides the listbox without committing', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const btn = trigger(el);
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(el.value).to.equal('');
});

it('Home jumps to the first row while open', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de', 'it']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const btn = trigger(el);
  el.open = true;
  await el.updateComplete;
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  await el.updateComplete;
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
  await el.updateComplete;
  setTimeout(() =>
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })),
  );
  await oneEvent(el, 'lr-change');
  expect(el.value).to.equal('fr');
});

it('wires aria-describedby to the visible hint/error text', async () => {
  const el = (await fixture(
    html`<lr-locale-picker hint="Pick one" error-text="Required"></lr-locale-picker>`,
  )) as LyraLocalePicker;
  await el.updateComplete;
  const describedBy = trigger(el).getAttribute('aria-describedby') ?? '';
  expect(describedBy).to.include('locale-picker-hint');
  expect(describedBy).to.include('locale-picker-error');
});

it('reflects aria-invalid=true on the trigger once a required field is touched and empty', async () => {
  const el = (await fixture(
    html`<lr-locale-picker required .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  await el.updateComplete;
  expect(trigger(el).getAttribute('aria-invalid')).to.equal('false');
  trigger(el).dispatchEvent(new FocusEvent('blur'));
  await el.updateComplete;
  expect(trigger(el).getAttribute('aria-invalid')).to.equal('true');
});

// Regression coverage for the lifecycle-super-call-omitted defect class. Scoped by tagName rather
// than the fixture()-returned reference: <lr-locale-picker> renders <lr-flag> children in its
// shadow DOM, and those extend LyraElement and override the same hooks on their own, so an
// unscoped flag would be satisfied by a *different* element's call. Mirrors flag.test.ts's pair.
it('calls super.willUpdate so a future LyraElement/mixin lifecycle hook stays wired in (regression)', async () => {
  const proto = LyraElement.prototype as unknown as { willUpdate: (changed: PropertyValues) => void;
  };
  const original = proto.willUpdate;
  let calledOnSelf = false;
  proto.willUpdate = function (this: LyraElement, changed: PropertyValues): void {
    if (this.tagName === 'LR-LOCALE-PICKER') calledOnSelf = true;
    original.call(this, changed);
  };
  try {
    const el = (await fixture(html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`)) as LyraLocalePicker;
    await el.updateComplete;
    expect(calledOnSelf).to.be.true;
  } finally {
    proto.willUpdate = original;
  }
});

it('calls super.updated so a future LyraElement/mixin lifecycle hook stays wired in (regression)', async () => {
  const proto = LyraElement.prototype as unknown as { updated: (changed: PropertyValues) => void;
  };
  const original = proto.updated;
  let calledOnSelf = false;
  proto.updated = function (this: LyraElement, changed: PropertyValues): void {
    if (this.tagName === 'LR-LOCALE-PICKER') calledOnSelf = true;
    original.call(this, changed);
  };
  try {
    const el = (await fixture(html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`)) as LyraLocalePicker;
    await el.updateComplete;
    expect(calledOnSelf).to.be.true;
  } finally {
    proto.updated = original;
  }
});

// -- Dismissal, slotted supporting text, listbox pointer, validity ----------

it('closes an open listbox on an outside pointerdown but not one inside the host', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.open, 'a pointerdown on the host stays open').to.be.true;
  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.open).to.be.false;
});

describe('managed popup overlay lifecycle', () => {
  it('uses one activation-ordered handle per open popup so Escape and outside pointer dismiss only the topmost picker', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <lr-locale-picker id="older" .locales=${['fr', 'de']}></lr-locale-picker>
        <lr-locale-picker id="newer" .locales=${['fr', 'de']}></lr-locale-picker>
        <button id="outside" type="button">Outside</button>
      </div>
    `);
    const older = root.querySelector('#older') as LyraLocalePicker;
    const newer = root.querySelector('#newer') as LyraLocalePicker;
    const outside = root.querySelector('#outside') as HTMLButtonElement;

    older.open = true;
    await older.updateComplete;
    newer.open = true;
    await newer.updateComplete;

    const olderHandle = popupOverlay(older);
    const newerHandle = popupOverlay(newer);
    expect(olderHandle?.isActive(), 'the older open picker has one live overlay handle').to.be.true;
    expect(olderHandle?.isTopmost(), 'the older picker is below the newest open picker').to.be.false;
    expect(newerHandle?.isActive(), 'the newer open picker has one live overlay handle').to.be.true;
    expect(newerHandle?.isTopmost(), 'activation order makes the newer picker topmost').to.be.true;

    newer.locales = ['fr'];
    await newer.updateComplete;
    expect(popupOverlay(newer), 'repositioning an open picker reuses its handle').to.equal(newerHandle);

    const escape = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    document.dispatchEvent(escape);
    await older.updateComplete;
    await newer.updateComplete;
    expect(escape.defaultPrevented, 'the owner-document overlay stack owns Escape').to.be.true;
    expect(newer.open, 'one Escape closes the newest picker').to.be.false;
    expect(older.open, 'one Escape leaves the older picker open').to.be.true;

    newer.open = true;
    await newer.updateComplete;
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await older.updateComplete;
    await newer.updateComplete;
    expect(newer.open, 'one outside pointer closes only the newest picker').to.be.false;
    expect(older.open, 'the older picker remains open after the same outside pointer').to.be.true;

    older.open = false;
    await older.updateComplete;
  });

  it('paints popup listboxes in activation order even when the later DOM picker opened first', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <lr-locale-picker id="earlier" .locales=${['fr', 'de']}></lr-locale-picker>
        <lr-locale-picker id="later" .locales=${['fr', 'de']}></lr-locale-picker>
      </div>
    `);
    const earlier = root.querySelector('#earlier') as LyraLocalePicker;
    const later = root.querySelector('#later') as LyraLocalePicker;

    later.open = true;
    await later.updateComplete;
    earlier.open = true;
    await earlier.updateComplete;

    const earlierListbox = earlier.shadowRoot!.querySelector('[part="listbox"]') as HTMLElement;
    const laterListbox = later.shadowRoot!.querySelector('[part="listbox"]') as HTMLElement;
    const earlierZIndex = Number.parseInt(getComputedStyle(earlierListbox).zIndex, 10);
    const laterZIndex = Number.parseInt(getComputedStyle(laterListbox).zIndex, 10);
    expect(Number.isFinite(earlierZIndex), 'the later activation has a rendered z-index').to.be.true;
    expect(Number.isFinite(laterZIndex), 'the first activation has a rendered z-index').to.be.true;
    expect(earlierZIndex, 'the later activation paints above the earlier activation').to.be.greaterThan(laterZIndex);

    earlier.open = false;
    later.open = false;
    await earlier.updateComplete;
    await later.updateComplete;
  });

  it('returns focus for manager-owned Escape while native Tab leaves the trigger without a focus rebound', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>
        <button id="after" type="button">After</button>
      </div>
    `);
    const el = root.querySelector('lr-locale-picker') as LyraLocalePicker;
    const after = root.querySelector('#after') as HTMLButtonElement;

    el.focus();
    await waitUntil(
      () => el.shadowRoot!.activeElement === trigger(el),
      'the trigger never received initial focus',
    );
    el.open = true;
    await el.updateComplete;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open, 'owner-document Escape closes the popup').to.be.false;
    expect(el.shadowRoot!.activeElement === trigger(el), 'Escape returns focus to the trigger').to.be.true;

    el.open = true;
    await el.updateComplete;
    const syntheticTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true });
    trigger(el).dispatchEvent(syntheticTab);
    expect(syntheticTab.defaultPrevented, 'a nonmodal picker never traps Tab').to.be.false;
    expect(el.open, 'synthetic Tab does not itself close the popup before focus moves').to.be.true;

    await sendKeys({ press: 'Tab' });
    await el.updateComplete;
    await aTimeout(0);
    expect(el.open, 'native Tab blur closes the popup').to.be.false;
    expect(document.activeElement?.id, 'Tab retains its native destination').to.equal(after.id);
  });

  it('releases the old owner-document overlay before adoption and creates a new one only after a destination reopen', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <lr-locale-picker open .locales=${['fr', 'de']}></lr-locale-picker>
        <iframe title="Locale picker adoption target"></iframe>
      </div>
    `);
    const el = root.querySelector('lr-locale-picker') as LyraLocalePicker;
    const frame = root.querySelector('iframe') as HTMLIFrameElement;
    await waitUntil(
      () => Boolean(frame.contentDocument?.body),
      'the adoption target document never became ready',
    );
    const oldHandle = popupOverlay(el);
    expect(oldHandle?.isActive(), 'the original owner document has a live handle').to.be.true;

    try {
      const frameDocument = frame.contentDocument!;
      frameDocument.adoptNode(el);
      expect(el.hasAttribute('open'), 'disconnect/adoption removes open attribute synchronously').to.be.false;
      await el.updateComplete;
      expect(el.ownerDocument === frameDocument).to.be.true;
      expect(el.open, 'adoption closes rather than leaving a half-open popup').to.be.false;
      expect(oldHandle?.isActive(), 'the original document no longer owns an overlay entry').to.be.false;

      // Adopting an already-detached element that has open set also closes and strips the open attribute.
      el.open = true;
      el.setAttribute('open', '');
      document.adoptNode(el);
      expect(el.open, 'adopting a detached open picker closes it').to.be.false;
      expect(el.hasAttribute('open'), 'adopting a detached open picker removes its open attribute').to.be.false;
      frameDocument.adoptNode(el);

      frameDocument.body.append(el);
      await el.updateComplete;
      el.open = true;
      await el.updateComplete;
      const destinationHandle = popupOverlay(el);
      expect(destinationHandle?.isActive(), 'the destination document receives a new handle').to.be.true;
      expect(destinationHandle === oldHandle, 'an adopted popup never reuses its former document handle').to.be.false;

      document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.open, 'the former owner document cannot dismiss the adopted popup').to.be.true;
      frameDocument.dispatchEvent(new frame.contentWindow!.PointerEvent('pointerdown', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.open, 'the destination owner document dismisses the popup').to.be.false;
    } finally {
      if (el.ownerDocument !== document) document.adoptNode(el);
      if (!root.contains(el)) root.append(el);
      el.open = false;
      await el.updateComplete;
    }
  });

  it('deactivates a disconnected popup and makes a fresh handle only after a controlled reconnect reopen', async () => {
    const el = (await fixture(
      html`<lr-locale-picker open .locales=${['fr', 'de']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    const parent = el.parentElement!;
    const initialHandle = popupOverlay(el);
    expect(initialHandle?.isActive(), 'an open connected picker has a live handle').to.be.true;

    el.remove();
    await el.updateComplete;
    expect(el.open, 'disconnect closes the popup instead of retaining a stale handle').to.be.false;
    expect(initialHandle?.isActive(), 'disconnect deactivates the previous handle').to.be.false;

    parent.append(el);
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    const reopenedHandle = popupOverlay(el);
    expect(reopenedHandle?.isActive(), 'a controlled reopen creates a live replacement handle').to.be.true;
    expect(reopenedHandle === initialHandle, 'the reconnect uses a fresh handle').to.be.false;

    document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open, 'the replacement handle still routes outside dismissal').to.be.false;
  });
});

it('tracks slotted label, hint and error content through slotchange', async () => {
  const el = (await fixture(html`
    <lr-locale-picker .locales=${['fr', 'de']}>
      <span slot="label">Language</span>
      <span slot="hint">Applies immediately</span>
      <span slot="error">Required</span>
    </lr-locale-picker>
  `)) as LyraLocalePicker;
  await el.updateComplete;
  const chrome = (part: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
  expect(chrome('form-control-label').hidden).to.be.false;
  expect(chrome('hint').hidden).to.be.false;
  expect(chrome('error').hidden).to.be.false;

  for (const slot of ['label', 'hint', 'error']) el.querySelector(`[slot="${slot}"]`)!.remove();
  await waitUntil(() => chrome('hint').hidden);
  expect(chrome('form-control-label').hidden).to.be.true;
  expect(chrome('error').hidden).to.be.true;
});

it('prevents mousedown on every listbox press so a scrollbar or padding press cannot blur the trigger', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  el.open = true;
  await el.updateComplete;
  const onOption = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  el.shadowRoot!.querySelector('[part="option"]')!.dispatchEvent(onOption);
  expect(onOption.defaultPrevented).to.be.true;

  const onChrome = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  el.shadowRoot!.querySelector('[part="listbox"]')!.dispatchEvent(onChrome);
  expect(onChrome.defaultPrevented).to.be.true;
});

it('reports validity through the native surface', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  await el.updateComplete;
  expect(el.reportValidity()).to.be.true;
});

// -- Degraded-DOM form-association fallback ---------------------------------

describe('ElementInternals fallback (lr-locale-picker)', () => {
  /** Mirrors a DOM implementation without form-association support (a consumer's happy-dom/Vitest
   *  suite). `attachInternals()` is browser-only, so the component swaps in inert no-op internals
   *  rather than throwing at construction -- every member has to answer, and value changes must
   *  still work with form participation simply unavailable. */
  const withoutAttachInternals = async (
    impl: undefined | (() => never),
    assertion: (el: LyraLocalePicker) => void | Promise<void>,
  ): Promise<void> => {
    const proto = HTMLElement.prototype as unknown as { attachInternals?: unknown;
    };
    const original = proto.attachInternals;
    if (impl === undefined) delete proto.attachInternals;
    else proto.attachInternals = impl;
    try {
      const el = (await fixture(html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`)) as LyraLocalePicker;
      await el.updateComplete;
      await assertion(el);
    } finally {
      proto.attachInternals = original;
    }
  };

  it('answers inertly when attachInternals is missing', async () => {
    await withoutAttachInternals(undefined, async (el) => {
      const internals = (el as unknown as { internals: ElementInternals }).internals;
      expect(internals.form === null).to.equal(true);
      expect(internals.willValidate).to.be.false;
      expect(internals.validationMessage).to.equal('');
      expect(internals.checkValidity()).to.be.true;
      expect(internals.reportValidity()).to.be.true;
      expect(() => internals.setFormValue('x')).to.not.throw();
      expect(() => internals.setValidity({}, '')).to.not.throw();
      el.value = 'de';
      await el.updateComplete;
    });
  });

  it('answers inertly when attachInternals throws', async () => {
    await withoutAttachInternals(
      () => {
        throw new DOMException('unsupported');
      },
      (el) => {
        const internals = (el as unknown as { internals: ElementInternals }).internals;
        expect(internals.willValidate).to.be.false;
        expect(internals.reportValidity()).to.be.true;
        expect(internals.checkValidity()).to.be.true;
      },
    );
  });
});

// `CustomStateSet` and the `:state()` selector ship separately from each other and from the rest
// of `ElementInternals` -- these two guards are why the same block passes on WebKit, where a
// missing `CustomStateSet` would otherwise throw on the very first assertion.
const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === 'function';
  } catch {
    return false;
  }
})();
const supportsStateSelector = (() => {
  try {
    document.createElement('div').matches(':state(x)');
    return true;
  } catch {
    return false;
  }
})();

describe('validity custom states', () => {
  it('publishes required/optional and valid/invalid from the first update', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-locale-picker required name="locale" .locales=${['fr', 'de']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    expect(el.matches(':state(required)'), 'required').to.be.true;
    expect(el.matches(':state(optional)'), 'optional').to.be.false;
    expect(el.matches(':state(invalid)'), 'invalid').to.be.true;
    expect(el.matches(':state(valid)'), 'valid').to.be.false;

    el.value = 'fr';
    await el.updateComplete;
    expect(el.matches(':state(valid)'), 'valid once committed').to.be.true;
    expect(el.matches(':state(invalid)'), 'invalid once committed').to.be.false;

    el.required = false;
    await el.updateComplete;
    expect(el.matches(':state(optional)'), 'optional after clearing required').to.be.true;
    expect(el.matches(':state(required)'), 'required after clearing required').to.be.false;
  });

  it('keeps user-valid/user-invalid off a pristine control and turns them on at first interaction', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-locale-picker required name="locale" .locales=${['fr', 'de']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    expect(el.matches(':state(invalid)'), 'invalid while pristine').to.be.true;
    expect(el.matches(':state(user-invalid)'), 'user-invalid while pristine').to.be.false;
    expect(el.matches(':state(user-valid)'), 'user-valid while pristine').to.be.false;

    trigger(el).dispatchEvent(new FocusEvent('blur'));
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)'), 'user-invalid after the trigger blurs').to.be.true;

    el.value = 'de';
    await el.updateComplete;
    expect(el.matches(':state(user-valid)'), 'user-valid once satisfied').to.be.true;
    expect(el.matches(':state(user-invalid)'), 'user-invalid once satisfied').to.be.false;
  });

  it('counts a reportValidity() call as interaction, and a form reset as going pristine again', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const form = (await fixture(html`
      <form><lr-locale-picker required name="locale" .locales=${['fr']}></lr-locale-picker></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-locale-picker') as LyraLocalePicker;
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)'), 'user-invalid before reporting').to.be.false;
    el.reportValidity();
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)'), 'user-invalid after reporting').to.be.true;

    form.reset();
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)'), 'user-invalid after reset').to.be.false;
    expect(el.matches(':state(invalid)'), 'invalid after reset').to.be.true;
  });
});

describe('touched state', () => {
  it('a real trigger blur marks the field touched', async () => {
    const el = (await fixture(
      html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    expect((el as unknown as { touched: boolean }).touched, 'touched before blur').to.be.false;
    trigger(el).dispatchEvent(new FocusEvent('blur'));
    expect((el as unknown as { touched: boolean }).touched, 'touched after a real blur').to.be.true;
  });

  // Regression coverage: a focused native control's own `disabled`
  // state becoming true force-blurs it as a platform reaction, not a user interaction -- that
  // blur must not mark the field touched.
  it('does not mark touched from a blur caused by the trigger itself becoming disabled', async () => {
    const el = (await fixture(
      html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part'), 'trigger holds focus before disabling').to.equal(
      'trigger',
    );

    el.disabled = true;
    await el.updateComplete;

    expect((el as unknown as { touched: boolean }).touched, 'touched after disable-forced blur').to.be.false;
  });
});

describe('lr-locale-picker setCustomValidity()', () => {
  it('normalizes a nullish custom validity message to an empty string', async () => {
    const el = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
    el.setCustomValidity(undefined as unknown as string);
    expect(el.validationMessage).to.equal('');
    expect(el.validity.customError).to.equal(false);
  });

  it('blocks form submission and becomes the validationMessage', async () => {
    const form = (await fixture(html`
      <form><lr-locale-picker name="locale"></lr-locale-picker></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-locale-picker') as LyraLocalePicker;
    let submits = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submits += 1;
    });

    form.requestSubmit();
    expect(submits, 'an otherwise-valid picker submits').to.equal(1);

    el.setCustomValidity('That locale is not enabled for your account');
    expect(el.validationMessage).to.equal('That locale is not enabled for your account');
    expect(el.validity.customError, 'customError').to.be.true;
    expect(el.checkValidity()).to.be.false;

    form.requestSubmit();
    expect(submits, 'a custom error blocks submission').to.equal(1);
  });

  it('survives an intrinsic revalidation', async () => {
    const el = (await fixture(html`<lr-locale-picker required></lr-locale-picker>`)) as LyraLocalePicker;
    el.setCustomValidity('Server says no');
    el.value = 'en'; // clears valueMissing and re-runs the intrinsic recompute
    expect(el.validity.valueMissing, 'valueMissing cleared').to.be.false;
    expect(el.validity.customError, 'custom error survives the recompute').to.be.true;
    expect(el.validationMessage).to.equal('Server says no');
  });

  // Native `setCustomValidity()` is sticky: `form.reset()` restores values, never the custom
  // error, which only another `setCustomValidity('')` clears. Matching that here.
  it('keeps the custom error across a form reset', async () => {
    const form = (await fixture(html`
      <form><lr-locale-picker name="locale"></lr-locale-picker></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-locale-picker') as LyraLocalePicker;
    el.setCustomValidity('Server says no');
    form.reset();
    await el.updateComplete;
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage).to.equal('Server says no');
  });

  it('restores the computed validity when cleared, rather than forcing the control valid', async () => {
    const el = (await fixture(html`<lr-locale-picker required></lr-locale-picker>`)) as LyraLocalePicker;
    el.setCustomValidity('Server says no');
    el.setCustomValidity('');
    expect(el.validity.customError, 'custom error cleared').to.be.false;
    expect(
      el.validity.valueMissing,
      'an empty custom error must not force a still-uncommitted required picker valid',
    ).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.not.equal('');
    el.value = 'en';
    expect(el.checkValidity()).to.be.true;
  });

  it('drives the valid/invalid custom states', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
    await el.updateComplete;
    expect(el.matches(':state(valid)'), 'valid before').to.be.true;
    el.setCustomValidity('Server says no');
    expect(el.matches(':state(invalid)'), 'invalid while a custom error is set').to.be.true;
    expect(el.matches(':state(valid)')).to.be.false;
    el.setCustomValidity('');
    expect(el.matches(':state(valid)'), 'valid again once cleared').to.be.true;
  });
});

// A control barred from constraint validation is neither :valid nor :invalid natively -- a real
// `<input required disabled>` matches neither -- so a barred picker must publish no violation at
// all. Before the shared `isBarredFromValidation()` guard reached this component, a disabled
// required picker kept `valueMissing` raised and painted itself with the documented
// `:state(user-invalid)` error styling.
describe('barred from constraint validation', () => {
  it('reports no violation while disabled, and restores it on re-enable', async () => {
    const el = (await fixture(
      html`<lr-locale-picker required disabled name="locale" .locales=${['fr']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing while disabled').to.be.false;
    expect(el.validity.valid, 'valid while disabled').to.be.true;
    expect(el.validationMessage, 'no message while disabled').to.equal('');

    el.disabled = false;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing once enabled').to.be.true;
    expect(el.validationMessage, 'a message once enabled').to.not.equal('');
  });

  it('keeps the invalid custom states off a disabled required picker', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-locale-picker required name="locale" .locales=${['fr']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)'), 'user-invalid while enabled').to.be.true;

    el.disabled = true;
    await el.updateComplete;
    expect(el.matches(':state(invalid)'), 'invalid while disabled').to.be.false;
    expect(el.matches(':state(user-invalid)'), 'user-invalid while disabled').to.be.false;
    expect(el.matches(':state(valid)'), 'a barred control is not valid either').to.be.false;
  });

  it('reports no violation inside a disabled fieldset', async () => {
    const form = (await fixture(html`
      <form>
        <fieldset disabled>
          <lr-locale-picker required name="locale" .locales=${['fr']}></lr-locale-picker>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-locale-picker') as LyraLocalePicker;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing inside a disabled fieldset').to.be.false;
    expect(el.checkValidity(), 'checkValidity() inside a disabled fieldset').to.be.true;
  });
});

describe('explicitly empty host aria-label', () => {
  it('keeps the trigger explicitly unnamed instead of substituting the localized fallback', async () => {
    const explicit = (await fixture(
      html`<lr-locale-picker aria-label=""></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await explicit.updateComplete;
    const explicitTrigger = trigger(explicit);
    expect(explicitTrigger.hasAttribute('aria-label')).to.equal(true);
    expect(explicitTrigger.getAttribute('aria-label')).to.equal('');

    const omitted = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
    await omitted.updateComplete;
    expect(trigger(omitted).getAttribute('aria-label')).to.equal('Language');
  });
});

/** Resolves what a `declaration` would compute to *inside this component's shadow root*, where the
 *  `--lr-*` design tokens actually live (declared on `:host`, so a light-DOM probe would see none
 *  of them). */
function resolvedInShadow(el: LyraLocalePicker, declaration: string, property: string): string {
  const probe = document.createElement('span');
  probe.setAttribute('style', declaration);
  el.shadowRoot!.appendChild(probe);
  const value = getComputedStyle(probe).getPropertyValue(property);
  probe.remove();
  return value;
}

describe('trigger/option hover-active paint transition', () => {
  it('declares a non-zero transition on background-color so the paint eases like lr-button', async () => {
    const el = await fixture<LyraLocalePicker>(
      html`<lr-locale-picker open value="fr" .locales=${['en', 'fr']}></lr-locale-picker>`,
    );
    el.open = true;
    await el.updateComplete;
    const triggerButton = trigger(el);
    const option = requiredItem(rows(el), 0, 'option');
    expect(getComputedStyle(triggerButton).transitionDuration).to.not.equal('0s');
    expect(getComputedStyle(triggerButton).transitionProperty).to.include('background-color');
    expect(getComputedStyle(option).transitionDuration).to.not.equal('0s');
    expect(getComputedStyle(option).transitionProperty).to.include('background-color');
  });

  it('leaves the resting trigger and option backgrounds unchanged (unset-regression)', async () => {
    const el = await fixture<LyraLocalePicker>(
      html`<lr-locale-picker open value="fr" .locales=${['en', 'fr']}></lr-locale-picker>`,
    );
    el.open = true;
    await el.updateComplete;
    const triggerButton = trigger(el);
    // Picks an option that is neither the current selection nor keyboard-active, so it is
    // genuinely at rest.
    const restingOption = [...rows(el)].find(
      (row) => row.getAttribute('aria-selected') !== 'true' && !row.hasAttribute('data-active'),
    )!;
    expect(getComputedStyle(triggerButton).backgroundColor).to.equal(
      resolvedInShadow(el, 'background-color: var(--lr-color-surface)', 'background-color'),
    );
    expect(getComputedStyle(restingOption).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });
});

it('preserves synchronous host value writes and blocks recursive locale requests', async () => {
  setLyraLocale('en');
  const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`);
  el.open = true;
  await el.updateComplete;
  const row = requiredItem(rows(el), 0, 'French locale');
  let requests = 0;
  let notifications = 0;
  el.addEventListener('lr-change-request', () => {
    requests++;
    el.value = 'de';
    if (requests === 1) row.dispatchEvent(new MouseEvent('click'));
  });
  el.addEventListener('lr-change', () => notifications++);
  row.click();
  expect(requests).to.equal(1);
  expect(notifications).to.equal(0);
  expect(el.value).to.equal('de');
  expect(getLyraLocale()).to.equal('en');
});


for (const direction of ['ltr', 'rtl'] as const) {
  for (const topLayer of [false, true]) {
    it(`bounds the enlarged locale listbox in a narrow viewport in ${direction}, topLayer=${topLayer}`, async () => {
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      const rootFont = document.documentElement.style.fontSize;
      let el: LyraLocalePicker | undefined;
      try {
        await setViewport({ width: 320, height: 800 });
        document.documentElement.style.fontSize = '32px';
        el = await fixture<LyraLocalePicker>(html`<lr-locale-picker dir=${direction} locale="en"
          label="Interface language" value="en" .topLayer=${topLayer}
          .locales=${[{ tag: 'en', label: 'English' }, { tag: 'fr', label: 'Français — langue de l’interface et des préférences' }]}></lr-locale-picker>`);
        const button = trigger(el);
        await focusByKeyboard(button);
        await sendKeys({ press: 'ArrowDown' });
        await el.updateComplete;
        expect(el.open).to.equal(true);
        const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
        await waitUntil(() => getComputedStyle(listbox).visibility === 'visible');
        const bounds = listbox.getBoundingClientRect();
        expect(bounds.width, 'the rem minimum must not override the viewport maximum').to.be.at.most(320);
        const limit = Number.parseFloat(getComputedStyle(listbox).maxInlineSize);
        expect(Number.isFinite(limit), 'the listbox maximum resolves to a measurable width').to.equal(true);
        expect(bounds.width, 'the minimum remains bounded by the existing maximum').to.be.at.most(limit + 1);
        expect(bounds.left, 'the listbox stays within the leading viewport edge').to.be.at.least(-1);
        expect(bounds.right, 'the listbox stays within the trailing viewport edge').to.be.at.most(321);
        expect(listbox.scrollWidth, 'long caller labels do not widen the listbox').to.be.at.most(listbox.clientWidth + 1);
        await sendKeys({ press: 'End' });
        await el.updateComplete;
        expect(button.getAttribute('aria-activedescendant')).to.equal(requiredItem(rows(el), 1, 'last locale').id);
        await sendKeys({ press: 'Home' });
        await el.updateComplete;
        expect(button.getAttribute('aria-activedescendant')).to.equal(requiredItem(rows(el), 0, 'first locale').id);
        await sendKeys({ press: 'Escape' });
        await el.updateComplete;
        expect(el.open).to.equal(false);
        expect(el.shadowRoot!.activeElement === button, 'Escape returns keyboard focus').to.equal(true);
      } finally {
        el?.remove();
        document.documentElement.style.fontSize = rootFont;
        await setViewport(viewport);
      }
    });
  }
}

it('retains the locale listbox baseline minimum when the viewport has room', async () => {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const rootFont = document.documentElement.style.fontSize;
  let el: LyraLocalePicker | undefined;
  try {
    await setViewport({ width: 1024, height: 800 });
    document.documentElement.style.fontSize = '16px';
    el = await fixture<LyraLocalePicker>(html`<lr-locale-picker locale="en" value="en"
      .locales=${['en', 'fr']}></lr-locale-picker>`);
    el.open = true;
    await el.updateComplete;
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    expect(listbox.getBoundingClientRect().width).to.be.at.least(192);
  } finally {
    el?.remove();
    document.documentElement.style.fontSize = rootFont;
    await setViewport(viewport);
  }
});

for (const width of [640, 320]) {
  for (const direction of ['ltr', 'rtl']) {
    it(`contains a flag-only description in a nested scroller at ${width}px in ${direction}`, async () => {
      const labelText = 'Langue actuelle avec une description longue '.repeat(20);
      const outer = await fixture<HTMLElement>(html`
        <div dir=${direction} style=${`position:relative;inline-size:${width}px;block-size:400px`}>
          <div data-scroller style="block-size:350px;overflow:auto">
            <div style="block-size:800px"></div>
            <lr-locale-picker
              value="en"
              trigger-display="flag"
              .locales=${[{ tag: 'en', label: labelText }]}
            ></lr-locale-picker>
          </div>
        </div>
      `);
      const scroller = outer.querySelector<HTMLElement>('[data-scroller]')!;
      const el = outer.querySelector<LyraLocalePicker>('lr-locale-picker')!;
      await el.updateComplete;
      const control = trigger(el);
      const description = el.shadowRoot!.querySelector<HTMLElement>('#locale-picker-value')!;
      expect(scroller.scrollHeight).to.be.greaterThan(scroller.clientHeight);
      expect(outer.scrollHeight, 'hidden value stays within the inner scrollport').to.equal(outer.clientHeight);
      expect(description.offsetParent === control).to.equal(true);
      expect(description.textContent).to.equal(labelText);
      expect(control.getAttribute('aria-describedby')?.split(' ')).to.include(description.id);
      expect(description.hasAttribute('aria-hidden')).to.equal(false);
      expect(description.hidden).to.equal(false);
      expect(getComputedStyle(description).display).to.not.equal('none');
      expect(getComputedStyle(description).clipPath).to.not.equal('none');

      scroller.scrollTop = scroller.scrollHeight;
      expect(scroller.scrollTop).to.be.greaterThan(0);
      expect(outer.scrollHeight, 'inner scrolling cannot grow the outer shell').to.equal(outer.clientHeight);
      await focusByKeyboard(control);
      expect(el.shadowRoot!.activeElement === control).to.equal(true);
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => el.open);
      expect(control.getAttribute('aria-expanded')).to.equal('true');
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !el.open);
      expect(outer.scrollHeight, 'closing the popup preserves the scroll owner').to.equal(outer.clientHeight);
    });
  }
}


describe('popup lifecycle notifications', () => {
  const names = ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'] as const;
  function track(el: LyraLocalePicker): string[] {
    const events: string[] = [];
    for (const name of names) el.addEventListener(name, () => events.push(name));
    return events;
  }

  it('announces direct open writes and settles both directions once', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const events = track(el);
    el.open = true;
    await el.updateComplete;
    expect(events[0]).to.equal('lr-show');
    await waitUntil(() => events.includes('lr-after-show'));
    el.open = false;
    await waitUntil(() => events.includes('lr-after-hide'));
    expect(events).to.deep.equal([...names]);
  });

  it('lets ordinary show and hide requests be vetoed before rendering', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const veto = (event: Event) => event.preventDefault();
    const events = track(el);
    el.addEventListener('lr-show', veto);
    el.open = true;
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    expect(events).to.deep.equal(['lr-show']);
    el.removeEventListener('lr-show', veto);
    el.open = true;
    await waitUntil(() => events.includes('lr-after-show'));
    el.addEventListener('lr-hide', veto);
    el.open = false;
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(el.hasAttribute('open')).to.equal(true);
    expect(events.filter(name => name === 'lr-after-hide')).to.have.length(0);
  });

  it('never emits a settled show superseded by a hide in its request listener', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const events = track(el);
    el.addEventListener('lr-show', () => { el.open = false; }, { once: true });
    el.open = true;
    await el.updateComplete;
    expect(events[0]).to.equal('lr-show');
    expect(el.open).to.equal(false);
    await aTimeout(50);
    expect(events).to.deep.equal(['lr-show']);
  });

  it('announces a forced disabled close without allowing a hide veto', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker open without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const events = track(el);
    let cancelable: boolean | undefined;
    el.addEventListener('lr-hide', event => { cancelable = event.cancelable; event.preventDefault(); });
    el.disabled = true;
    await el.updateComplete;
    expect(cancelable).to.equal(false);
    expect(el.open).to.equal(false);
    await waitUntil(() => events.includes('lr-after-hide'));
    expect(events).to.deep.equal(['lr-hide', 'lr-after-hide']);
  });

  it('keeps initial markup and same-task net-zero writes silent', async () => {
    for (const initial of [false, true]) {
      const events: string[] = [];
      const record = (event: Event) => events.push(event.type);
      const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker ?open=${initial} without-flags .locales=${['en']}
        @lr-show=${record} @lr-hide=${record} @lr-after-show=${record} @lr-after-hide=${record}></lr-locale-picker>`);
      await aTimeout(30);
      expect(events).to.deep.equal([]);
      el.open = !initial;
      el.open = initial;
      await el.updateComplete;
      expect(events).to.deep.equal([]);
    }
  });

  it('cancels stale settled events on removal and reconnects closed', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en']}></lr-locale-picker>`);
    const events = track(el);
    const parent = el.parentNode!;
    el.open = true;
    await el.updateComplete;
    expect(events[0]).to.equal('lr-show');
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    await aTimeout(50);
    expect(el.open).to.equal(false);
    expect(events).to.deep.equal(['lr-show', 'lr-hide']);
    el.open = true;
    await waitUntil(() => events.includes('lr-after-show'));
  });

  it('does not reopen when a show listener disables and cancels the request', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en']}></lr-locale-picker>`);
    const events = track(el);
    el.addEventListener('lr-show', event => { el.disabled = true; event.preventDefault(); });
    el.open = true;
    await el.updateComplete;
    expect(events[0]).to.equal('lr-show');
    await aTimeout(50);
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    expect(events.includes('lr-after-show')).to.equal(false);
  });

  it('keeps search text when an ordinary hide is cancelled', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker open searchable without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    input.value = 'fr';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    el.addEventListener('lr-hide', event => event.preventDefault());
    el.open = false;
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(input.value).to.equal('fr');
  });


  it('lets an in-flight opening settle after an intervening hide is vetoed', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const events = track(el);
    el.addEventListener('lr-hide', event => event.preventDefault());
    el.open = true;
    await el.updateComplete;
    expect(events).to.deep.equal(['lr-show']);
    el.open = false;
    await el.updateComplete;
    expect(el.open).to.equal(true);
    await waitUntil(() => events.includes('lr-after-show'));
    expect(events).to.deep.equal(['lr-show', 'lr-hide', 'lr-after-show']);
  });


  it('retains Escape ownership when a close is vetoed', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    await focusByKeyboard(trigger(el));
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.open).to.equal(true);
    const veto = (event: Event) => event.preventDefault();
    el.addEventListener('lr-hide', veto);
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(popupOverlay(el)?.isActive()).to.equal(true);
    expect(el.shadowRoot!.activeElement === trigger(el)).to.equal(true);
    el.removeEventListener('lr-hide', veto);
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.shadowRoot!.activeElement === trigger(el)).to.equal(true);
  });

  it('announces one forced hide when removal overtakes an unrendered close', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker open without-flags .locales=${['en']}></lr-locale-picker>`);
    const events = track(el);
    el.open = false;
    el.remove();
    await el.updateComplete;
    await aTimeout(30);
    expect(events).to.deep.equal(['lr-hide']);
  });

});

it('commits once while Enter is held on the open trigger', async () => {
  const el = (await fixture(
    html`<lr-locale-picker .locales=${['fr', 'de', 'it']}></lr-locale-picker>`,
  )) as LyraLocalePicker;
  const btn = trigger(el);
  el.open = true;
  await el.updateComplete;
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
  await el.updateComplete;
  let changes = 0;
  el.addEventListener('lr-change', () => { changes += 1; });
  const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
  btn.dispatchEvent(held);
  await el.updateComplete;
  expect(held.defaultPrevented).to.equal(true);
  expect([changes, el.open, el.value]).to.deep.equal([0, true, '']);
});

it('retains the active locale when an earlier option disappears', async () => {
  const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker open value="fr"
    .locales=${['en', 'fr', 'he']}></lr-locale-picker>`);
  el.locales = ['fr', 'he'];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[aria-activedescendant]')!.getAttribute('aria-activedescendant'))
    .to.equal(rows(el)[0]?.id);
});
