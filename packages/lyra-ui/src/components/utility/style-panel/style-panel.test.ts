import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { alignmentKeyword } from '../../../../test/computed-alignment.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { setColorScheme, setForcedColors } from '../../../../test/wtr-media.js';
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { getLyraLocale, localizedGemstoneName, resolveLyraString, setLyraLocale } from '../../../localization.js';
import type { LyraStylePanel } from './style-panel.class.js';
import '../../lr-style-panel.js';
import '../../media/flag/flag-peer.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fr/forms.js';
import '../../../translations/fr/utility.js';
import {
  LYRA_LOOKS,
  applyLyraStyleScope,
  getLyraStyle,
  resetLyraStyle,
  selectLyraStyleDefaults,
  startLyraStyle,
  setLyraStyle,
  type LyraLookEntry,
  type LyraStyleChangeDetail,
} from '../../../theme/theme.js';
import type { LyraSegmented } from '../../layout/segmented/segmented.class.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraSlider } from '../../forms/slider/slider.class.js';
import type { LyraSwatchPicker } from '../../forms/swatch-picker/swatch-picker.class.js';
import type { LyraIconButton } from '../../forms/icon-button/icon-button.class.js';
import type { LyraColorPicker } from '../../forms/color-picker/color-picker.class.js';
import type { LyraLocaleChangeDetail, LyraLocalePicker } from '../../forms/locale-picker/locale-picker.class.js';

let previousRecord: string | null;
let previousSheets: CSSStyleSheet[];
let sheets: CSSStyleSheet[];

before(async () => {
  sheets = await Promise.all(['theme.css', 'density.css', 'accents.css', 'surfaces/glass.css'].map(async (path) => {
    const response = await fetch(new URL(`../../../${path}`, import.meta.url));
    if (!response.ok) throw new Error(`Missing style fixture: ${path}`);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await response.text());
    return sheet;
  }));
});

beforeEach(() => {
  previousRecord = localStorage.getItem('lyra-theme');
  previousSheets = document.adoptedStyleSheets;
  document.adoptedStyleSheets = [...previousSheets, ...sheets];
  resetLyraStyle();
  setLyraStyle({ mode: 'light' });
});

afterEach(() => {
  resetLyraStyle(['contrast', 'motion', 'shape', 'elevation', 'typography', 'chartPalette']);
  setLyraStyle({
    mode: 'unset', look: null, surface: null, density: null, accent: null, overrides: null,
    accentBackground: null, surfaceOpacity: null,
  });
  applyLyraStyleScope(document.documentElement, null);
  document.adoptedStyleSheets = previousSheets;
  if (previousRecord === null) localStorage.removeItem('lyra-theme');
  else localStorage.setItem('lyra-theme', previousRecord);
});

const part = <T extends Element>(el: LyraStylePanel, name: string): T =>
  el.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;

async function settled(el: LyraStylePanel): Promise<void> {
  await el.updateComplete;
  for (const child of el.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>('*')) {
    await child.updateComplete;
  }
}

/** Opens a locale picker and clicks the row for `value`, as a user would. */
async function pickLocale(picker: LyraLocalePicker, value: string): Promise<void> {
  picker.open = true;
  await picker.updateComplete;
  picker.shadowRoot!.querySelector<HTMLElement>(`[part="option"][data-value="${value}"]`)!.click();
}

/** Clicks a segmented item by its value, as a user would. */
async function pickSegment(control: LyraSegmented, value: string): Promise<void> {
  await control.updateComplete;
  const index = control.items.findIndex((item) => item.value === value);
  control.shadowRoot!.querySelector<HTMLElement>(`[part="segment"][data-index="${index}"]`)!.click();
}

describe('<lr-style-panel>', () => {
  it('opens the compact controls and applies a mode change through the launcher', async () => {
    setLyraStyle({ accent: 'ruby' });
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher"></lr-style-panel>`);
    await settled(panel);
    const popups = [...panel.shadowRoot!.querySelectorAll('lr-popover')];
    expect(popups.length).to.equal(2);
    expect(popups[0]?.getAttribute('aria-label')).to.equal('Selected accent: Ruby');
    expect(panel.shadowRoot!.querySelectorAll('lr-locale-picker').length).to.equal(1);
    const changed = oneEvent(panel, 'lr-change');
    panel.shadowRoot!.querySelector<HTMLElement>('[part="base"] > lr-icon-button')!.click();
    expect((await changed).detail.style.mode).to.equal('dark');
    expect(getLyraStyle().mode).to.equal('dark');
    popups[1]!.querySelector('lr-icon-button')!.click();
    await waitUntil(() => popups[1]!.open);
    await pickSegment(part<LyraSegmented>(panel, 'mode'), 'system');
    expect(getLyraStyle().mode).to.equal('system');
  });

  it('keeps the language slot control and its existing change listeners', async () => {
    const previousLocale = getLyraLocale();
    try {
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher">
        <lr-locale-picker slot="language" value="en" .locales=${['en', 'fr']}></lr-locale-picker></lr-style-panel>`);
      await settled(panel);
      const picker = panel.querySelector('lr-locale-picker')!;
      const slot = panel.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="language"]')!;
      expect(slot.assignedElements().length).to.equal(1);
      expect(picker.assignedSlot === slot).to.equal(true);
      expect(picker.locales).to.deep.equal(['en', 'fr']);
      let own = 0;
      picker.addEventListener('lr-change', () => { own += 1; });
      let relayed = 0;
      panel.addEventListener('lr-locale-change', () => { relayed += 1; });
      const changed = oneEvent(panel, 'lr-change');
      await pickLocale(picker, 'fr');
      const { detail, target } = (await changed) as CustomEvent<LyraLocaleChangeDetail>;
      expect(target === picker).to.equal(true);
      expect(detail.value).to.equal('fr');
      expect(own).to.equal(1);
      expect(relayed, 'a slotted picker keeps its own events').to.equal(0);
      panel.disabled = true;
      await panel.updateComplete;
      expect(slot.parentElement?.inert).to.equal(true);
    } finally {
      setLyraLocale(previousLocale);
    }
  });

  it('reports a language picked in the built-in launcher picker as lr-locale-change', async () => {
    const previousLocale = getLyraLocale();
    try {
      setLyraLocale('en');
      const wrapper = await fixture<HTMLElement>(html`<div><lr-style-panel layout="launcher" axes="mode"></lr-style-panel></div>`);
      const panel = wrapper.querySelector('lr-style-panel')!;
      await settled(panel);
      const picker = panel.shadowRoot!.querySelector('lr-locale-picker')!;
      picker.locales = ['en', 'fr'];
      await picker.updateComplete;
      const leaked: string[] = [];
      wrapper.addEventListener('lr-change', event => leaked.push((event.target as Element).localName));
      const changed = oneEvent(panel, 'lr-locale-change');
      await pickLocale(picker, 'fr');
      const { detail, target } = (await changed) as CustomEvent<LyraLocaleChangeDetail>;
      expect(target === panel).to.equal(true);
      expect(detail).to.deep.equal({ value: 'fr', previousValue: 'en', direction: 'ltr' });
      expect(Object.isFrozen(detail)).to.equal(true);
      expect(getLyraLocale()).to.equal('fr');
      expect(leaked, 'the picker change is not reported as a style change').to.deep.equal([]);
    } finally {
      setLyraLocale(previousLocale);
    }
  });

  it('omits the design dialog when accent and mode are the only launcher axes', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="accent mode" without-language></lr-style-panel>`);
    await settled(panel);
    const root = panel.shadowRoot!;
    expect(root.querySelectorAll('lr-popover').length, 'only the accent popover').to.equal(1);
    expect(root.querySelectorAll('[part~="mode"], [part~="reset"]').length).to.equal(0);
    expect(root.querySelectorAll('[part="base"] > lr-icon-button').length, 'the mode toggle').to.equal(1);
    panel.axes = 'accent mode look';
    await settled(panel);
    const popups = root.querySelectorAll('lr-popover');
    expect(popups.length).to.equal(2);
    // The design dialog builds its controls when it first opens.
    popups[1]!.open = true;
    await waitUntil(() => popups[1]!.open);
    await settled(panel);
    // With another design axis the dialog keeps the full mode selector, which offers System.
    expect([...popups[1]!.querySelectorAll('[part]')].map(node => node.getAttribute('part')))
      .to.deep.equal(['mode', 'look', 'reset']);
  });

  it('resolves gemstone and selected-accent labels through the public host localization APIs', async () => {
    const strings = { styleAccentRuby: 'Rubis', styleSelectedAccent: 'Accent choisi : {name}' };
    setLyraStyle({ accent: 'ruby' });
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" .strings=${strings}></lr-style-panel>`);
    await settled(panel);
    const name = localizedGemstoneName(panel, 'ruby', strings);
    expect(name).to.equal('Rubis');
    const label = resolveLyraString(panel, 'styleSelectedAccent', strings, undefined, { name });
    expect(label).to.equal('Accent choisi : Rubis');
    expect(panel.shadowRoot!.querySelector<HTMLElement & { label: string }>('.accent-popover lr-icon-button')?.label).to.equal(label);
  });

  it('renders every axis with localized English labels and the current style, and is accessible', async () => {
    setLyraStyle({ look: 'lyra', surface: 'glass', density: 'compact', accent: 'ruby', surfaceOpacity: 0.4 });
    const el = await fixture<LyraStylePanel>(html`<lr-style-panel></lr-style-panel>`);
    await settled(el);
    const base = part<HTMLElement>(el, 'base');
    expect(base.getAttribute('role')).to.equal('group');
    expect(base.querySelectorAll('lr-popover, lr-locale-picker').length).to.equal(0);
    expect(base.querySelectorAll('[part="contrast"], [part="custom-accent"]').length).to.equal(0);
    expect(base.getAttribute('aria-label')).to.equal('Appearance');
    const mode = part<LyraSegmented>(el, 'mode');
    expect(mode.label).to.equal('Color mode');
    expect(mode.items.map((item) => item.label)).to.deep.equal(['Light', 'Dark', 'System']);
    expect(mode.value).to.equal('light');
    const look = part<LyraSelect>(el, 'look');
    expect(look.label).to.equal('Look');
    expect(look.value).to.equal('lyra');
    expect([...look.querySelectorAll('lr-option')].map((option) => option.textContent?.trim()))
      .to.deep.equal(['Lyra']);
    look.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await settled(el);
    expect([...look.querySelectorAll('lr-option')].map((option) => option.textContent?.trim()))
      .to.deep.equal(['shadcn', 'Lyra', 'Material', 'Data', 'Terminal', 'High contrast']);
    expect(part<LyraSegmented>(el, 'surface').value).to.equal('glass');
    const opacity = part<LyraSlider>(el, 'surface-opacity');
    expect(opacity.label).to.equal('Glass opacity');
    expect(opacity.valueAsNumber).to.equal(0.4);
    expect(opacity.shadowRoot!.textContent).to.include('40%');
    expect(opacity.disabled).to.equal(false);
    expect(part<LyraSegmented>(el, 'density').value).to.equal('compact');
    const accent = part<LyraSwatchPicker>(el, 'accent-picker');
    expect(accent.value).to.equal('ruby');
    expect(accent.items.map((item) => item.label)).to.deep.equal([
      'Emerald', 'Peridot', 'Topaz', 'Ruby', 'Tourmaline', 'Amethyst', 'Aquamarine', 'Sapphire', 'Hematite',
    ]);
    expect(part<HTMLElement>(el, 'accent-label').textContent?.trim()).to.equal('Accent color');
    expect(part<HTMLElement>(el, 'reset').textContent?.trim()).to.equal('Reset to defaults');
    await expect(el).to.be.accessible();
  });

  it('writes each axis through setLyraStyle and reports it once as its own lr-change', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-style-panel></lr-style-panel></div>`);
    const el = wrapper.querySelector('lr-style-panel') as LyraStylePanel;
    await settled(el);
    const outer: string[] = [];
    wrapper.addEventListener('lr-change', (event) => outer.push((event.target as Element).localName));
    let requestLeaks = 0;
    wrapper.addEventListener('lr-change-request', () => requestLeaks++);

    let change = oneEvent(el, 'lr-change');
    await pickSegment(part<LyraSegmented>(el, 'mode'), 'dark');
    let detail = ((await change) as CustomEvent<LyraStyleChangeDetail>).detail;
    expect(detail.changed).to.include('mode');
    expect(getLyraStyle().mode).to.equal('dark');

    change = oneEvent(el, 'lr-change');
    await pickSegment(part<LyraSegmented>(el, 'surface'), 'solid');
    await change;
    expect(getLyraStyle().surface).to.equal('solid');
    await settled(el);
    expect(part<LyraSlider>(el, 'surface-opacity').disabled).to.equal(true);

    change = oneEvent(el, 'lr-change');
    await pickSegment(part<LyraSegmented>(el, 'density'), 'touch');
    await change;
    expect(getLyraStyle().density).to.equal('touch');

    const accent = part<LyraSwatchPicker>(el, 'accent-picker');
    change = oneEvent(el, 'lr-change');
    accent.shadowRoot!.querySelectorAll<HTMLElement>('[part~="swatch"]')[7]!.click();
    detail = ((await change) as CustomEvent<LyraStyleChangeDetail>).detail;
    expect(detail.style.accentName).to.equal('sapphire');
    expect(getLyraStyle().accentName).to.equal('sapphire');
    expect(requestLeaks, 'child value requests stay inside the panel').to.equal(0);

    const look = part<LyraSelect>(el, 'look');
    look.value = 'lyra';
    change = oneEvent(el, 'lr-change');
    look.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: {} }));
    await change;
    expect(getLyraStyle().look).to.equal('lyra');

    setLyraStyle({ surface: 'glass' });
    await settled(el);
    const opacity = part<LyraSlider>(el, 'surface-opacity');
    opacity.valueAsNumber = 0.85;
    change = oneEvent(el, 'lr-change');
    opacity.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: {} }));
    await change;
    expect(getLyraStyle().surfaceOpacity).to.equal(0.85);

    // An empty look value and a write that changes nothing emit no panel lr-change.
    look.value = '';
    look.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: {} }));
    opacity.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: {} }));
    expect(outer).to.deep.equal(['lr-style-panel', 'lr-style-panel', 'lr-style-panel', 'lr-style-panel', 'lr-style-panel', 'lr-style-panel']);
  });

  it('moves the glass opacity slider in percent steps and writes the 0-1 value', async () => {
    const el = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface-opacity"></lr-style-panel>`);
    await settled(el);
    const slider = part<LyraSlider>(el, 'surface-opacity');
    const thumb = slider.shadowRoot!.querySelector<HTMLElement>('[part~="thumb"]')!;
    expect(thumb.getAttribute('aria-valuenow')).to.equal('0.6');
    expect(thumb.getAttribute('aria-valuetext')).to.equal('60%');
    for (const [key, expected, text] of [['ArrowRight', 0.61, '61%'], ['End', 1, '100%'], ['Home', 0, '0%']] as const) {
      const change = oneEvent(el, 'lr-change');
      thumb.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      thumb.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
      const { detail } = (await change) as CustomEvent<LyraStyleChangeDetail>;
      expect(detail.changed, key).to.deep.equal(['surfaceOpacity']);
      expect(detail.style.surfaceOpacity, key).to.equal(expected);
      expect(getLyraStyle().surfaceOpacity, key).to.equal(expected);
      expect(getComputedStyle(document.documentElement).getPropertyValue('--lr-theme-surface-opacity').trim(), key).to.equal(String(expected));
      await settled(el);
      expect(thumb.getAttribute('aria-valuetext'), key).to.equal(text);
    }
  });

  it('follows style changes made elsewhere and resets only the axes it shows', async () => {
    setLyraStyle({ density: 'compact', accent: 'ruby', look: 'lyra' });
    const el = await fixture<LyraStylePanel>(html`<lr-style-panel axes="density bogus accent density"></lr-style-panel>`);
    await settled(el);
    expect(el.shadowRoot!.querySelectorAll('[part~="mode"], [part~="look"], [part~="surface"]').length).to.equal(0);
    expect([...part<HTMLElement>(el, 'base').children].map((child) => child.getAttribute('part')))
      .to.deep.equal(['density', 'accent', 'reset']);
    setLyraStyle({ density: 'touch' });
    await waitUntil(() => part<LyraSegmented>(el, 'density').value === 'touch', 'the panel follows outside writes');
    const change = oneEvent(el, 'lr-change');
    part<HTMLElement>(el, 'reset').click();
    const { changed } = ((await change) as CustomEvent<LyraStyleChangeDetail>).detail;
    expect([...changed].sort()).to.deep.equal(['accent', 'density']);
    expect(Object.isFrozen(changed), 'the changed list is a frozen snapshot').to.equal(true);
    expect(getLyraStyle().density).to.equal('comfortable');
    expect(getLyraStyle().accentName).to.equal('emerald');
    expect(getLyraStyle().look).to.equal('lyra');
    el.axes = null as unknown as string;
    el.withoutReset = true;
    setLyraStyle({ mode: 'unset' });
    await settled(el);
    expect(el.shadowRoot!.querySelectorAll('[part~="mode"], [part~="look"], [part~="surface-opacity"]').length).to.equal(3);
    expect(part(el, 'reset')).to.equal(null);
    expect(part<LyraSegmented>(el, 'mode').value).to.equal('');
    el.remove();
    setLyraStyle({ density: 'compact' });
    expect(part<LyraSegmented>(el, 'density').value).to.equal('comfortable');
  });

  it('localizes through .strings, keeps application looks, honours label and disabled, and works under RTL', async () => {
    const custom = [...LYRA_LOOKS.slice(0, 1), { id: 'brand', name: 'Brand', optional: true, stylesheet: null }];
    const wrapper = await fixture<HTMLElement>(html`<div dir="rtl"><lr-style-panel
      .strings=${{ stylePanelMode: 'Mode de couleur', styleLookShadcn: 'Classique', stylePanelReset: 'Réinitialiser' }}
      .looks=${custom}
      label="Préférences"
      disabled
    ></lr-style-panel></div>`);
    const el = wrapper.querySelector('lr-style-panel') as LyraStylePanel;
    await settled(el);
    expect(part<LyraSegmented>(el, 'mode').label).to.equal('Mode de couleur');
    const look = part<LyraSelect>(el, 'look');
    look.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await settled(el);
    expect([...look.querySelectorAll('lr-option')].map((option) => option.textContent?.trim()))
      .to.deep.equal(['Classique', 'Brand']);
    expect(part<HTMLElement>(el, 'reset').textContent?.trim()).to.equal('Réinitialiser');
    expect(part<HTMLElement>(el, 'base').getAttribute('aria-label')).to.equal('Préférences');
    for (const name of ['mode', 'look', 'surface', 'surface-opacity', 'density', 'accent-picker', 'reset']) {
      expect((part<HTMLElement & { disabled: boolean }>(el, name)).disabled, name).to.equal(true);
    }
    el.looks = null as unknown as typeof custom;
    await settled(el);
    expect(part<LyraSelect>(el, 'look').querySelectorAll('lr-option').length).to.equal(LYRA_LOOKS.length);
    // Disabled controls are exempt from the text-contrast minimum.
    await expect(el).to.be.accessible({ ignoredRules: ['color-contrast'] });
  });
  it('fits a 320px allocation with long localized labels, in LTR and RTL', async () => {
    const strings = {
      stylePanelMode: 'Farbmodus der Benutzeroberfläche',
      stylePanelModeLight: 'Heller Darstellungsmodus', stylePanelModeDark: 'Dunkler Darstellungsmodus',
      stylePanelModeSystem: 'Systemeinstellung übernehmen',
      stylePanelDensity: 'Informationsdichte',
      stylePanelDensityCompact: 'Kompaktdarstellung', stylePanelDensityComfortable: 'Komfortabler Abstand',
      stylePanelDensityTouch: 'Berührungsoptimiert',
      stylePanelReset: 'Alle Darstellungseinstellungen zurücksetzen',
    };
    for (const dir of ['ltr', 'rtl'] as const) {
      const wrapper = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size: 320px"><lr-style-panel
        .strings=${strings}></lr-style-panel></div>`);
      const el = wrapper.querySelector('lr-style-panel') as LyraStylePanel;
      await settled(el);
      const box = wrapper.getBoundingClientRect();
      expect(el.scrollWidth, `${dir}: no panel overflow`).to.be.at.most(el.clientWidth);
      for (const name of ['mode', 'look', 'surface', 'density', 'accent-picker', 'reset']) {
        const rect = part<HTMLElement>(el, name).getBoundingClientRect();
        expect(rect.left >= box.left - 1 && rect.right <= box.right + 1, `${dir}: ${name} inside 320px`).to.equal(true);
      }
    }
  });
});

describe('optional appearance axes', () => {
  it('labels opt-in controls through the catalog and honors caller overrides', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel locale="fr" axes="contrast motion shape elevation typography chart-palette custom-accent"
        .strings=${{ stylePanelShape: 'Forme de l’interface' }}></lr-style-panel>
    `);
    await settled(panel);
    expect(part<LyraSelect>(panel, 'contrast').label).to.equal('Contraste');
    expect(part<LyraSelect>(panel, 'shape').label).to.equal('Forme de l’interface');
    part<LyraSelect>(panel, 'motion').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    part<LyraSelect>(panel, 'contrast').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await settled(panel);
    expect(part<LyraSelect>(panel, 'motion').querySelector('[value="reduce"]')?.textContent?.trim())
      .to.equal(resolveLyraString(panel, 'stylePanelMotionReduce'));
    expect(part<LyraSelect>(panel, 'typography').value).to.equal('automatic');
    expect(part<LyraSelect>(panel, 'typography').querySelector('[value="automatic"]')?.textContent?.trim())
      .to.equal('Automatique');
    expect(part<LyraSelect>(panel, 'contrast').querySelector('[value="more"]')?.textContent?.trim())
      .to.equal(resolveLyraString(panel, 'stylePanelContrastMore'));
    expect(part<LyraColorPicker>(panel, 'custom-accent').label).to.equal('Couleur d’accentuation personnalisée');
    expect(part(panel, 'chart-palette-preview').children.length).to.equal(8);
    await expect(panel).to.be.accessible();
  });

  it('restores the application Glass opacity from the panel without resetting other fields', async () => {
    const storageKey = 'panel-glass-profile';
    try {
      startLyraStyle({ storageKey, defaults: { surfaceOpacity: 0.72 } });
      setLyraStyle({ surfaceOpacity: 0.4, density: 'compact' });
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface-opacity"></lr-style-panel>`);
      await settled(panel);
      expect(part<LyraSlider>(panel, 'surface-opacity').valueAsNumber).to.equal(0.4);
      part<HTMLElement>(panel, 'reset').click();
      await waitUntil(() => part<LyraSlider>(panel, 'surface-opacity').valueAsNumber === 0.72);
      expect(getLyraStyle()).to.include({ surfaceOpacity: 0.72, density: 'compact' });
    } finally {
      localStorage.removeItem(storageKey);
      startLyraStyle();
    }
  });

  it('writes each opt-in preference once and resets only displayed fields', async () => {
    setLyraStyle({ density: 'compact' });
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel axes="contrast motion shape elevation typography chart-palette"></lr-style-panel>
    `);
    await settled(panel);
    const choices = [
      ['contrast', 'contrast', 'more'],
      ['motion', 'motion', 'reduce'],
      ['shape', 'shape', 'square'],
      ['elevation', 'elevation', 'raised'],
      ['typography', 'typography', 'japanese'],
      ['chart-palette', 'chartPalette', 'material'],
    ] as const;
    for (const [partName, field, value] of choices) {
      const control = part<LyraSelect>(panel, partName);
      control.value = value;
      const change = oneEvent(panel, 'lr-change');
      control.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
      const { detail, target } = (await change) as CustomEvent<LyraStyleChangeDetail>;
      expect(target === panel).to.equal(true);
      expect(detail.changed).to.include(field);
      expect(detail.style[field]).to.equal(value);
      expect(getLyraStyle()[field]).to.equal(value);
      await settled(panel);
    }
    const reset = oneEvent(panel, 'lr-change');
    part<HTMLElement>(panel, 'reset').click();
    const { detail } = (await reset) as CustomEvent<LyraStyleChangeDetail>;
    expect(detail.changed).to.have.members(choices.map(([, field]) => field));
    expect(getLyraStyle().density).to.equal('compact');
    await settled(panel);
    expect(choices.map(([partName]) => part<LyraSelect>(panel, partName).value))
      .to.deep.equal(['system', 'system', 'default', 'default', 'automatic', 'automatic']);
  });

  it('synchronizes custom accent, retains the clear action focus and blocks disabled changes', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="accent custom-accent"></lr-style-panel>`);
    await settled(panel);
    const picker = part<LyraColorPicker>(panel, 'custom-accent');
    const gemstones = part<LyraSwatchPicker>(panel, 'accent-picker');
    setLyraStyle({ accent: 'ruby' });
    await settled(panel);
    expect(gemstones.value).to.equal('ruby');
    expect(picker.value.toLowerCase()).to.equal('#e63950');
    const pick = oneEvent(panel, 'lr-change');
    picker.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: { value: '#1e5080' } }));
    expect(((await pick) as CustomEvent<LyraStyleChangeDetail>).detail.style.accent).to.equal('#1e5080');
    await settled(panel);
    expect(gemstones.value ?? '').to.equal('');
    const clear = part<HTMLElement>(panel, 'clear-accent');
    await focusByKeyboard(clear);
    const cleared = oneEvent(panel, 'lr-change');
    clear.click();
    expect(((await cleared) as CustomEvent<LyraStyleChangeDetail>).detail.style.accent).to.equal(null);
    await settled(panel);
    expect(panel.shadowRoot!.activeElement?.getAttribute('part')).to.equal('clear-accent');
    panel.disabled = true;
    await settled(panel);
    expect(picker.disabled).to.equal(true);
    picker.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: { value: '#1e5080' } }));
    expect(getLyraStyle().accent).to.equal(null);
    panel.disabled = false;
    setLyraStyle({ accent: '#1e5080' });
    await settled(panel);
    const emptied = oneEvent(panel, 'lr-change');
    picker.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: { value: '' } }));
    expect(((await emptied) as CustomEvent<LyraStyleChangeDetail>).detail.style.accent).to.equal(null);
  });

  it('keeps focus on a retained control when the available axes change', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="contrast motion chart-palette"></lr-style-panel>`);
    await settled(panel);
    const motion = part<LyraSelect>(panel, 'motion');
    const trigger = motion.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    await focusByKeyboard(trigger);
    panel.axes = 'motion shape chart-palette';
    await settled(panel);
    expect(part(panel, 'motion') === motion).to.equal(true);
    expect(panel.shadowRoot!.activeElement === motion).to.equal(true);
    expect(motion.shadowRoot!.activeElement === trigger).to.equal(true);
  });

  it('paints the preview from the live chart series tokens', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="chart-palette"></lr-style-panel>`);
    await settled(panel);
    const preview = part(panel, 'chart-palette-preview');
    const first = preview.children[0]!;
    const second = preview.children[1]!;

    panel.style.setProperty('--lr-color-chart-1', 'rgb(24, 50, 80)');
    panel.style.setProperty('--lr-color-chart-2', 'rgb(95, 40, 25)');
    expect(getComputedStyle(first).backgroundColor).to.equal('rgb(24, 50, 80)');
    expect(getComputedStyle(second).backgroundColor).to.equal('rgb(95, 40, 25)');

    panel.style.setProperty('--lr-color-chart-1', 'rgb(40, 100, 65)');
    expect(getComputedStyle(first).backgroundColor).to.equal('rgb(40, 100, 65)');
    expect(getComputedStyle(second).backgroundColor).to.equal('rgb(95, 40, 25)');
  });

  it('restores the look-defined shape and elevation from their individual controls', async () => {
    setLyraStyle({ shape: 'square', elevation: 'raised', chartPalette: 'material' });
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel axes="shape elevation chart-palette"></lr-style-panel>
    `);
    await settled(panel);
    for (const axis of ['shape', 'elevation'] as const) {
      const select = part<LyraSelect>(panel, axis);
      select.value = 'default';
      const change = oneEvent(panel, 'lr-change');
      select.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
      const { detail } = (await change) as CustomEvent<LyraStyleChangeDetail>;
      expect(detail.changed).to.deep.equal([axis]);
      expect(detail.style[axis]).to.equal(null);
      expect(JSON.parse(localStorage.getItem('lyra-theme')!)[axis]).to.equal(null);
      expect(getLyraStyle().chartPalette).to.equal('material');
    }
  });

  it('keeps the active style on an unsuccessful look load, then emits once on retry', async () => {
    const loaderKey = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
    const doc = document as unknown as Record<symbol, unknown>;
    const oldLoader = doc[loaderKey];
    let finish!: (loaded: boolean) => void;
    const requested: string[] = [];
    doc[loaderKey] = {
      failed: '',
      pending: '',
      ensure(look: string) {
        requested.push(look);
        return new Promise<boolean>(resolve => { finish = resolve; });
      },
    };
    try {
      setLyraStyle({ look: 'shadcn' });
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="look"></lr-style-panel>`);
      await settled(panel);
      const look = part<LyraSelect>(panel, 'look');
      const choices: string[] = [];
      panel.addEventListener('lr-change', event => { choices.push(event.detail.style.look); });
      const select = () => {
        look.value = 'lyra';
        look.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
      };

      panel.disabled = true;
      await settled(panel);
      select();
      expect(requested).to.deep.equal([]);
      expect(getLyraStyle().look).to.equal('shadcn');

      panel.disabled = false;
      await settled(panel);
      select();
      expect(requested).to.deep.equal(['lyra']);
      expect(getLyraStyle().look).to.equal('shadcn');
      finish(false);
      await waitUntil(() => look.value === 'shadcn');
      expect(choices).to.deep.equal([]);

      const change = oneEvent(panel, 'lr-change');
      select();
      finish(true);
      await change;
      await settled(panel);
      expect(requested).to.deep.equal(['lyra', 'lyra']);
      expect(choices).to.deep.equal(['lyra']);
      expect(look.value).to.equal('lyra');
      expect(JSON.parse(localStorage.getItem('lyra-theme')!).look).to.equal('lyra');
    } finally {
      if (oldLoader === undefined) delete doc[loaderKey];
      else doc[loaderKey] = oldLoader;
    }
  });

  it('loads optional surface, density and accent sheets before applying them, newest choice first', async () => {
    const loaderKey = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
    const doc = document as unknown as Record<symbol, unknown>;
    const oldLoader = doc[loaderKey];
    const requests: { field: string; value: string; finish: (loaded: boolean) => void }[] = [];
    doc[loaderKey] = {
      failed: '',
      pending: '',
      ensure: () => undefined,
      ensureField(field: string, value: string) {
        if (!['surface', 'density', 'accent'].includes(field)) return undefined;
        return new Promise<boolean>(resolve => { requests.push({ field, value, finish: resolve }); });
      },
    };
    const root = document.documentElement;
    try {
      setLyraStyle({ surface: 'solid', density: 'comfortable', accent: 'emerald' });
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface density accent"></lr-style-panel>`);
      await settled(panel);
      const changes: string[][] = [];
      panel.addEventListener('lr-change', event => { changes.push([...event.detail.changed]); });

      // A failed glass load keeps solid and returns the control to it.
      const surface = part<LyraSegmented>(panel, 'surface');
      await pickSegment(surface, 'glass');
      await waitUntil(() => requests.length === 1, 'the glass sheet is requested');
      expect(requests.map(({ field, value }) => `${field}:${value}`)).to.deep.equal(['surface:glass']);
      expect(root.getAttribute('data-lr-surface')).to.equal('solid');
      requests[0]!.finish(false);
      await waitUntil(() => surface.value === 'solid', 'the surface control rolls back');
      expect(getLyraStyle().surface).to.equal('solid');
      expect(changes).to.deep.equal([]);

      // The newest density choice wins even when an older load finishes later.
      const density = part<LyraSegmented>(panel, 'density');
      await pickSegment(density, 'compact');
      await waitUntil(() => requests.length === 2, 'the density sheet is requested');
      await pickSegment(density, 'touch');
      await waitUntil(() => requests.length === 3, 'the newer density choice is requested');
      const [compact, touch] = requests.slice(1);
      expect([compact?.value, touch?.value]).to.deep.equal(['compact', 'touch']);
      expect(getLyraStyle().density).to.equal('comfortable');
      const touched = oneEvent(panel, 'lr-change');
      touch!.finish(true);
      await touched;
      compact!.finish(true);
      await settled(panel);
      await waitUntil(() => density.value === 'touch');
      expect(getLyraStyle().density).to.equal('touch');
      expect(root.getAttribute('data-lr-density')).to.equal('touch');
      expect(changes).to.deep.equal([['density']]);

      // A named accent applies only once accents.css has loaded.
      const accent = part<LyraSwatchPicker>(panel, 'accent-picker');
      accent.shadowRoot!.querySelectorAll<HTMLElement>('[part~="swatch"]')[3]!.click();
      await waitUntil(() => requests.length === 4, 'the accent sheet is requested');
      const ruby = requests.at(-1)!;
      expect(`${ruby.field}:${ruby.value}`).to.equal('accent:ruby');
      expect(getLyraStyle().accentName).to.equal('emerald');
      const accented = oneEvent(panel, 'lr-change');
      ruby.finish(true);
      expect(((await accented) as CustomEvent<LyraStyleChangeDetail>).detail.style.accentName).to.equal('ruby');
      expect(getLyraStyle().accentName).to.equal('ruby');
    } finally {
      if (oldLoader === undefined) delete doc[loaderKey];
      else doc[loaderKey] = oldLoader;
    }
  });

  it('loads the sheets profile defaults need before a reset applies them, all or nothing', async () => {
    const loaderKey = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
    const doc = document as unknown as Record<symbol, unknown>;
    const oldLoader = doc[loaderKey];
    const requests: { field: string; value: string; finish: (loaded: boolean) => void }[] = [];
    doc[loaderKey] = {
      failed: '',
      pending: '',
      ensure: () => undefined,
      ensureField(field: string, value: string) {
        if (!['surface', 'density', 'accent'].includes(field)) return undefined;
        return new Promise<boolean>(resolve => { requests.push({ field, value, finish: resolve }); });
      },
    };
    const root = document.documentElement;
    try {
      setLyraStyle({ surface: 'solid', density: 'comfortable' });
      startLyraStyle({ defaults: { surface: 'glass', density: 'compact' } });
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface density"></lr-style-panel>`);
      await settled(panel);
      const changes: string[][] = [];
      panel.addEventListener('lr-change', event => { changes.push([...event.detail.changed]); });

      part<HTMLElement>(panel, 'reset').click();
      await waitUntil(() => requests.length === 2, 'both default sheets are requested');
      expect(requests.map(({ field, value }) => `${field}:${value}`).sort()).to.deep.equal(['density:compact', 'surface:glass']);
      expect(root.getAttribute('data-lr-surface')).to.equal('solid');
      requests.find(request => request.field === 'density')!.finish(false);
      await settled(panel);
      await waitUntil(() => part<LyraSegmented>(panel, 'density').value === 'comfortable');
      expect([getLyraStyle().surface, getLyraStyle().density]).to.deep.equal(['solid', 'comfortable']);
      expect(changes).to.deep.equal([]);

      part<HTMLElement>(panel, 'reset').click();
      await waitUntil(() => requests.length === 4, 'the retry requests both sheets again');
      const reset = oneEvent(panel, 'lr-change');
      for (const request of requests.slice(2)) request.finish(true);
      const { changed } = ((await reset) as CustomEvent<LyraStyleChangeDetail>).detail;
      expect([...changed].sort()).to.deep.equal(['density', 'surface']);
      expect([getLyraStyle().surface, getLyraStyle().density]).to.deep.equal(['glass', 'compact']);
      expect(root.getAttribute('data-lr-surface')).to.equal('glass');
    } finally {
      if (oldLoader === undefined) delete doc[loaderKey];
      else doc[loaderKey] = oldLoader;
      startLyraStyle();
    }
  });

  it('only emits a panel change for the panel whose sheet selection committed', async () => {
    const host = await fixture<HTMLElement>(html`
      <div>
        <lr-style-panel axes="density"></lr-style-panel>
        <lr-style-panel axes="density"></lr-style-panel>
      </div>
    `);
    const [resetPanel, pickerPanel] = [...host.querySelectorAll<LyraStylePanel>('lr-style-panel')] as [LyraStylePanel, LyraStylePanel];
    await settled(resetPanel);
    await settled(pickerPanel);
    const loaderKey = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
    const doc = document as unknown as Record<symbol, unknown>;
    const oldLoader = doc[loaderKey];
    const pending = new Map<string, (loaded: boolean) => void>();
    doc[loaderKey] = {
      ensureField: (field: string, value: string) => new Promise<boolean>(resolve => pending.set(`${field}:${value}`, resolve)),
    };
    try {
      startLyraStyle({ defaults: { density: 'compact' } });
      setLyraStyle({ density: 'comfortable' });
      const relayed: string[] = [];
      resetPanel.addEventListener('lr-change', event => { relayed.push(event.detail.style.density); });
      part<HTMLElement>(resetPanel, 'reset').click();
      await pickSegment(part<LyraSegmented>(pickerPanel, 'density'), 'touch');
      expect([...pending.keys()]).to.deep.equal(['density:compact', 'density:touch']);
      const changed = oneEvent(pickerPanel, 'lr-change');
      pending.get('density:touch')!(true);
      expect((await changed).detail.style.density).to.equal('touch');
      pending.get('density:compact')!(true);
      await settled(resetPanel);
      expect(getLyraStyle().density).to.equal('touch');
      expect(relayed).to.deep.equal([]);

      const reset = selectLyraStyleDefaults(['density']);
      startLyraStyle({ defaults: { density: 'comfortable' } });
      pending.get('density:compact')!(true);
      expect((await reset).density).to.equal('touch');
    } finally {
      if (oldLoader === undefined) delete doc[loaderKey];
      else doc[loaderKey] = oldLoader;
      startLyraStyle();
    }
  });

  it('reconnects a disabled launcher and renders the current mode when re-enabled', async () => {
    const host = await fixture<HTMLElement>(html`
      <div><lr-style-panel layout="launcher" axes="mode" without-reset></lr-style-panel></div>
    `);
    const panel = host.querySelector('lr-style-panel')!;
    await settled(panel);
    const root = panel.shadowRoot!;
    expect(root.querySelectorAll('lr-popover').length, 'mode alone has no design dialog').to.equal(0);
    setLyraStyle({ accent: null });
    panel.axes = 'accent';
    await settled(panel);
    expect(root.querySelectorAll('lr-popover').length).to.equal(1);
    expect(root.querySelector<LyraIconButton>('lr-popover lr-icon-button')?.label).to.equal('Selected accent: No accent');
    panel.remove();
    panel.axes = 'accent mode';
    panel.disabled = true;
    setLyraStyle({ mode: 'dark', accent: 'ruby' });
    host.append(panel);
    await settled(panel);
    const mode = root.querySelector<LyraIconButton>('lr-icon-button:not([slot])')!;
    const language = root.querySelector('lr-locale-picker')!;
    const languageContainer = root.querySelector('slot[name="language"]')?.parentElement;
    expect(mode.label).to.equal('Light');
    expect(mode.disabled).to.equal(true);
    expect(language.disabled).to.equal(true);
    expect(languageContainer?.inert).to.equal(true);
    expect(root.querySelector<LyraIconButton>('lr-popover lr-icon-button')?.label).to.equal('Selected accent: Ruby');
    mode.click();
    expect(getLyraStyle().mode).to.equal('dark');
    panel.disabled = false;
    await settled(panel);
    expect(language.disabled).to.equal(false);
    expect(languageContainer?.inert).to.equal(false);
    const change = oneEvent(panel, 'lr-change');
    mode.click();
    expect(((await change) as CustomEvent<LyraStyleChangeDetail>).detail.style.mode).to.equal('light');
  });
});

describe('<lr-style-panel> failed optional-sheet loads', () => {
  it('emits lr-style-error for a failed pick and retries it through retry()', async () => {
    const loaderKey = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
    const doc = document as unknown as Record<symbol, unknown>;
    const oldLoader = doc[loaderKey];
    let loadResult = false;
    doc[loaderKey] = {
      failed: '',
      pending: '',
      ensure: () => undefined,
      ensureField: (field: string) => (field === 'surface' ? Promise.resolve(loadResult) : undefined),
    };
    try {
      setLyraStyle({ surface: 'solid' });
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface"></lr-style-panel>`);
      await settled(panel);
      const errors: string[] = [];
      const changes: string[][] = [];
      panel.addEventListener('lr-style-error', (event) => {
        errors.push(`${event.detail.axis}:${event.detail.value}:${event.detail.error instanceof Error}`);
      });
      panel.addEventListener('lr-change', (event) => { changes.push([...event.detail.changed]); });
      const surface = part<LyraSegmented>(panel, 'surface');
      await pickSegment(surface, 'glass');
      await waitUntil(() => errors.length === 1, 'the failure is reported');
      expect(errors).to.deep.equal(['surface:glass:true']);
      expect(getLyraStyle().surface).to.equal('solid');

      panel.retry('density');
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(errors).to.have.length(1);

      loadResult = true;
      panel.retry();
      await waitUntil(() => changes.length === 1, 'the retried pick applies');
      expect(getLyraStyle().surface).to.equal('glass');
      expect(changes).to.deep.equal([['surface']]);
    } finally {
      if (oldLoader === undefined) delete doc[loaderKey];
      else doc[loaderKey] = oldLoader;
    }
  });

  it('focus() lands on the first enabled control, even before the first render', async () => {
    const panel = document.createElement('lr-style-panel') as LyraStylePanel;
    panel.setAttribute('axes', 'mode look');
    document.body.append(panel);
    try {
      panel.focus();
      await settled(panel);
      await waitUntil(() => panel.shadowRoot!.activeElement !== null, 'a control takes focus');
      expect(panel.shadowRoot!.activeElement!.getAttribute('part')).to.contain('mode');
    } finally {
      panel.remove();
    }
  });
});

describe('<lr-style-panel> rendered focus and disabled retries', () => {
  const loaderKey = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
  const doc = document as unknown as Record<symbol, unknown>;

  it('focus() after render lands on the first control, and a disabled panel takes no focus', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="mode look"></lr-style-panel>`);
    await settled(panel);
    panel.focus();
    expect(panel.shadowRoot!.activeElement?.getAttribute('part') ?? '').to.contain('mode');
    (panel.shadowRoot!.activeElement as HTMLElement).blur();

    panel.disabled = true;
    await settled(panel);
    panel.focus();
    await settled(panel);
    expect(panel.shadowRoot!.activeElement === null, 'a disabled panel keeps focus out').to.equal(true);
  });

  it('reports a loader rejection without a field name against the picked axis', async () => {
    const oldLoader = doc[loaderKey];
    const offline = new Error('offline');
    doc[loaderKey] = {
      failed: '',
      pending: '',
      ensure: () => undefined,
      ensureField: (field: string) => (field === 'surface' ? Promise.reject(offline) : undefined),
    };
    try {
      setLyraStyle({ surface: 'solid' });
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface"></lr-style-panel>`);
      await settled(panel);
      const failed = oneEvent(panel, 'lr-style-error');
      await pickSegment(part<LyraSegmented>(panel, 'surface'), 'glass');
      const { detail } = (await failed) as CustomEvent<{ axis: string; value: string; error: unknown }>;
      expect([detail.axis, detail.value, detail.error === offline]).to.deep.equal(['surface', 'glass', true]);
      expect(getLyraStyle().surface).to.equal('solid');
    } finally {
      if (oldLoader === undefined) delete doc[loaderKey];
      else doc[loaderKey] = oldLoader;
    }
  });

  it('retry() while disabled requests nothing, and the failed picks apply once re-enabled', async () => {
    const oldLoader = doc[loaderKey];
    let loaded = false;
    const requests: string[] = [];
    doc[loaderKey] = {
      failed: '',
      pending: '',
      ensure: (look: string) => { requests.push(`look:${look}`); return Promise.resolve(loaded); },
      ensureField: (field: string, value: string) => {
        if (field !== 'surface' && field !== 'look') return undefined;
        requests.push(`${field}:${value}`);
        return Promise.resolve(loaded);
      },
    };
    try {
      setLyraStyle({ look: 'shadcn', surface: 'solid' });
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="look surface"></lr-style-panel>`);
      await settled(panel);
      const errors: string[] = [];
      panel.addEventListener('lr-style-error', (event) => { errors.push(event.detail.axis); });
      const look = part<LyraSelect>(panel, 'look');
      look.value = 'lyra';
      look.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
      await pickSegment(part<LyraSegmented>(panel, 'surface'), 'glass');
      await waitUntil(() => errors.length === 2, 'both picks fail');
      expect([...errors].sort()).to.deep.equal(['look', 'surface']);
      const failedRequests = requests.length;

      panel.disabled = true;
      await settled(panel);
      loaded = true;
      panel.retry();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(requests.length, 'a disabled panel retries nothing').to.equal(failedRequests);
      expect([getLyraStyle().look, getLyraStyle().surface]).to.deep.equal(['shadcn', 'solid']);

      panel.disabled = false;
      await settled(panel);
      panel.retry();
      await waitUntil(() => getLyraStyle().look === 'lyra' && getLyraStyle().surface === 'glass', 'the kept failures retry');
      expect(errors).to.have.length(2);
    } finally {
      if (oldLoader === undefined) delete doc[loaderKey];
      else doc[loaderKey] = oldLoader;
    }
  });

  it('forwards top-layer to the launcher Look select inside its popover', async () => {
    const panel = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" axes="look"></lr-style-panel>
    `);
    await settled(panel);
    const dialog = panel.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('lr-popover')!;
    dialog.open = true;
    await waitUntil(() => dialog.open);
    await settled(panel);
    const look = part<LyraSelect>(panel, 'look');
    expect(look.topLayer).to.equal(true);
  });
});

describe('<lr-style-panel> focus delegation, naming and loader rejections', () => {
  const loaderKey = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
  const doc = document as unknown as Record<symbol, unknown>;
  let oldLoader: unknown;
  beforeEach(() => { oldLoader = doc[loaderKey]; });
  afterEach(() => {
    if (oldLoader === undefined) delete doc[loaderKey];
    else doc[loaderKey] = oldLoader;
  });

  it('focus() reaches launcher icon buttons and the custom accent picker, never a closed popover control', async () => {
    const mode = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode" without-language without-reset></lr-style-panel>`);
    await settled(mode);
    mode.focus();
    expect(mode.shadowRoot!.activeElement?.localName ?? '').to.equal('lr-icon-button');

    const look = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="look" without-language></lr-style-panel>`);
    await settled(look);
    look.focus();
    const active = look.shadowRoot!.activeElement;
    expect([active?.localName ?? '', active?.getAttribute('slot') ?? '']).to.deep.equal(['lr-icon-button', 'trigger']);

    const custom = await fixture<LyraStylePanel>(html`<lr-style-panel axes="custom-accent"></lr-style-panel>`);
    await settled(custom);
    custom.focus();
    expect(custom.shadowRoot!.activeElement?.getAttribute('part') ?? '').to.equal('custom-accent');
  });

  it('never forwards a removed locale as the literal "null" and ignores a blank host aria-label', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" locale="fr" label="Theme" aria-label="   "></lr-style-panel>`);
    await settled(panel);
    panel.removeAttribute('locale');
    await settled(panel);
    const picker = panel.shadowRoot!.querySelector('lr-locale-picker')!;
    expect(picker.getAttribute('locale') === 'null').to.equal(false);
    expect(part(panel, 'base').getAttribute('aria-label')).to.equal('Theme');
  });

  it('reports a rejected look load as a look failure', async () => {
    const offline = new Error('offline');
    doc[loaderKey] = { failed: '', pending: '', ensure: () => Promise.reject(offline) };
    setLyraStyle({ look: 'shadcn' });
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="look"></lr-style-panel>`);
    await settled(panel);
    const failed = oneEvent(panel, 'lr-style-error');
    const look = part<LyraSelect>(panel, 'look');
    look.value = 'lyra';
    look.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    const { detail } = (await failed) as CustomEvent<{ axis: string; value: string; error: unknown }>;
    expect([detail.axis, detail.value, detail.error === offline]).to.deep.equal(['look', 'lyra', true]);
    expect(getLyraStyle().look).to.equal('shadcn');
  });

  it('attributes a nameless reset rejection to a failure axis and drops a superseded rejection', async () => {
    const pending: Array<{ value: string; resolve: (loaded: boolean) => void; reject: (error: unknown) => void }> = [];
    doc[loaderKey] = {
      failed: '',
      pending: '',
      ensure: () => undefined,
      ensureField: (field: string, value: string) => field === 'surface'
        ? new Promise<boolean>((resolve, reject) => { pending.push({ value, resolve, reject }); })
        : undefined,
    };
    setLyraStyle({ surface: 'glass' });
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="mode surface"></lr-style-panel>`);
    await settled(panel);
    const axes: string[] = [];
    panel.addEventListener('lr-style-error', (event) => { axes.push(event.detail.axis); });

    part<HTMLElement>(panel, 'reset').click();
    await waitUntil(() => pending.length === 1, 'the reset asks for the surface sheet');
    pending[0]!.reject(new Error('offline'));
    await waitUntil(() => axes.length === 1, 'the reset failure is reported');
    expect(axes).to.deep.equal(['surface']);

    await settled(panel);
    await pickSegment(part<LyraSegmented>(panel, 'surface'), 'solid');
    await waitUntil(() => pending.length === 2, 'the first pick waits');
    await pickSegment(part<LyraSegmented>(panel, 'surface'), 'glass');
    await waitUntil(() => pending.length === 3, 'the newer pick waits');
    pending[2]!.resolve(true);
    await settled(panel);
    pending[1]!.reject(new Error('stale'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(axes, 'a superseded rejection reports nothing').to.deep.equal(['surface']);
    expect(getLyraStyle().surface).to.equal('glass');
  });

  it('reuses the segmented and swatch items across an unrelated update', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel></lr-style-panel>`);
    await settled(panel);
    const before = ['mode', 'surface', 'density', 'accent-picker'].map(name => (part(panel, name) as HTMLElement & { items: unknown }).items);
    panel.label = 'Theme';
    await settled(panel);
    const after = ['mode', 'surface', 'density', 'accent-picker'].map(name => (part(panel, name) as HTMLElement & { items: unknown }).items);
    expect(after.map((items, index) => items === before[index])).to.deep.equal([true, true, true, true]);
  });

  it('focus() lands on assigned controls in launcher language and end slots in DOM order', async () => {
    const withLanguage = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" axes="mode" without-reset>
        <button slot="language" type="button">Language</button>
      </lr-style-panel>
    `);
    await settled(withLanguage);
    const languageButton = withLanguage.querySelector<HTMLButtonElement>('[slot="language"]')!;
    withLanguage.focus();
    expect(document.activeElement === languageButton).to.equal(true);

    const withEnd = await fixture<LyraStylePanel>(html`
      <lr-style-panel layout="launcher" axes="mode" without-language without-reset>
        <button slot="end" type="button">End action</button>
      </lr-style-panel>
    `);
    await settled(withEnd);
    const modeButton = withEnd.shadowRoot!.querySelector<HTMLElement & { disabled: boolean }>('lr-icon-button')!;
    modeButton.disabled = true;
    const endButton = withEnd.querySelector<HTMLButtonElement>('[slot="end"]')!;
    withEnd.focus();
    expect(document.activeElement === endButton).to.equal(true);
  });

  it('supersedes in-flight picks on discardFailed() and re-activation of the current choice', async () => {
    const pending: Array<{ value: string; resolve: (loaded: boolean) => void; reject: (error: unknown) => void }> = [];
    doc[loaderKey] = {
      failed: '',
      pending: '',
      ensure: () => undefined,
      ensureField: (field: string, value: string) => field === 'surface'
        ? new Promise<boolean>((resolve, reject) => { pending.push({ value, resolve, reject }); })
        : undefined,
    };
    setLyraStyle({ surface: 'solid' });
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface"></lr-style-panel>`);
    await settled(panel);
    const errors: string[] = [];
    panel.addEventListener('lr-style-error', (event) => { errors.push(event.detail.axis); });

    await pickSegment(part<LyraSegmented>(panel, 'surface'), 'glass');
    await waitUntil(() => pending.length === 1, 'first pick is in flight');
    panel.discardFailed('surface');
    pending[0]!.reject(new Error('discarded'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(errors, 'discardFailed supersedes an in-flight pick').to.deep.equal([]);
    panel.retry('surface');
    expect(pending.length, 'no stale retry was registered after discardFailed').to.equal(1);

    await pickSegment(part<LyraSegmented>(panel, 'surface'), 'glass');
    await waitUntil(() => pending.length === 2, 'second pick is in flight');
    part<LyraSegmented>(panel, 'surface').dispatchEvent(
      new CustomEvent('lr-activate', { detail: { value: 'solid' }, bubbles: true, composed: true }),
    );
    pending[1]!.reject(new Error('reactivated'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(errors, 're-activating the current choice supersedes an in-flight pick').to.deep.equal([]);
    panel.retry('surface');
    expect(pending.length, 'no stale retry was registered after re-activation').to.equal(2);
  });

  it('snapshots looks defensively, omitting malformed entries, falling back on invalid or revoked inputs, and preserving []', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="look"></lr-style-panel>`);
    await settled(panel);

    const mutable = { id: 'custom', name: 'Custom', optional: true, stylesheet: null };
    const hostileEntry = {};
    Object.defineProperty(hostileEntry, 'id', {
      get(): never {
        throw new Error('hostile id');
      },
    });
    const inherited = Object.create({ id: 'inherited', name: 'Inherited', optional: false, stylesheet: null });
    const revokedEntry = Proxy.revocable({ id: 'revoked', name: 'Revoked', optional: false, stylesheet: null }, {});
    revokedEntry.revoke();

    expect(() => {
      panel.looks = [
        mutable,
        null,
        {},
        { id: '', name: 'Blank id' },
        { id: 'blank-name', name: '   ' },
        hostileEntry,
        inherited,
        revokedEntry.proxy,
      ] as unknown as readonly LyraLookEntry[];
    }).to.not.throw();
    await settled(panel);

    mutable.name = 'Mutated';
    expect(panel.looks.length).to.equal(1);
    expect(panel.looks[0]?.id).to.equal('custom');
    expect(panel.looks[0]?.name).to.equal('Custom');
    expect(Object.isFrozen(panel.looks)).to.equal(true);
    expect(Object.isFrozen(panel.looks[0])).to.equal(true);
    part<LyraSelect>(panel, 'look').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await settled(panel);
    expect([...part<LyraSelect>(panel, 'look').querySelectorAll('lr-option')].map((option) => option.getAttribute('value')))
      .to.deep.equal(['custom']);

    panel.looks = [];
    await settled(panel);
    expect(panel.looks.length).to.equal(0);
    expect(Object.isFrozen(panel.looks)).to.equal(true);
    expect(part<LyraSelect>(panel, 'look').querySelectorAll('lr-option').length).to.equal(0);

    const revokedList = Proxy.revocable([...LYRA_LOOKS], {});
    revokedList.revoke();
    expect(() => {
      panel.looks = revokedList.proxy;
    }).to.not.throw();
    await settled(panel);
    expect(panel.looks.length).to.equal(LYRA_LOOKS.length);

    panel.looks = [];
    await settled(panel);
    const throwingList = new Proxy([], {
      getOwnPropertyDescriptor() {
        throw new Error('hostile list');
      },
    });
    expect(() => {
      panel.looks = throwingList as unknown as readonly LyraLookEntry[];
    }).to.not.throw();
    await settled(panel);
    expect(panel.looks.length).to.equal(LYRA_LOOKS.length);

    const detached = document.createElement('lr-style-panel') as LyraStylePanel;
    detached.looks = Array.from({ length: PUBLIC_COLLECTION_ENTRY_LIMIT + 5 }, (_, index) => ({
      id: `look-${index}`,
      name: `Look ${index}`,
      optional: false,
      stylesheet: null,
    }));
    expect(detached.looks.length).to.equal(PUBLIC_COLLECTION_ENTRY_LIMIT);
  });

  it('preserves chart palette preview colors and draws a border under forced-colors', async () => {
    try {
      await setForcedColors('active');
      if (!matchMedia('(forced-colors: active)').matches) return;
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="chart-palette"></lr-style-panel>`);
      await settled(panel);
      const preview = part<HTMLElement>(panel, 'chart-palette-preview');
      const style = getComputedStyle(preview);
      expect(style.borderTopStyle).to.equal('solid');
      expect(parseFloat(style.borderTopWidth)).to.be.greaterThan(0);
      if (CSS.supports('forced-color-adjust', 'none')) {
        expect(style.getPropertyValue('forced-color-adjust')).to.equal('none');
      }
    } finally {
      await setForcedColors('none');
    }
  });

  it('offers Light and switches to light on first click when mode is unset and OS prefers dark', async () => {
    try {
      await setColorScheme('dark');
      if (!matchMedia('(prefers-color-scheme: dark)').matches) return;
      setLyraStyle({ mode: 'unset' });
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode" without-language without-reset></lr-style-panel>`);
      await settled(panel);
      const modeButton = panel.shadowRoot!.querySelector<HTMLElement>('[part="base"] > lr-icon-button')!;
      expect(modeButton.getAttribute('label')).to.equal('Light');
      const changed = oneEvent(panel, 'lr-change');
      modeButton.click();
      const { detail } = (await changed) as CustomEvent<LyraStyleChangeDetail>;
      expect(detail.style.mode).to.equal('light');
      expect(getLyraStyle().mode).to.equal('light');

      await setColorScheme('light');
      setLyraStyle({ mode: 'unset' });
      await settled(panel);
      expect(modeButton.getAttribute('label')).to.equal('Dark');
    } finally {
      await setColorScheme('no-preference');
    }
  });

  it('follows a live operating-system scheme change while mode is unset', async () => {
    try {
      await setColorScheme('light');
      setLyraStyle({ mode: 'unset' });
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" axes="mode" without-language without-reset></lr-style-panel>`);
      await settled(panel);
      const modeButton = panel.shadowRoot!.querySelector<HTMLElement>('[part="base"] > lr-icon-button')!;
      expect(modeButton.getAttribute('label')).to.equal('Dark');
      await setColorScheme('dark');
      if (!matchMedia('(prefers-color-scheme: dark)').matches) return;
      await waitUntil(() => modeButton.getAttribute('label') === 'Light', 'the launcher follows the dark page');
      modeButton.click();
      expect(getLyraStyle().mode, 'the first click switches the page').to.equal('light');
    } finally {
      await setColorScheme('no-preference');
    }
  });

  it('follows the operating system in another document whose mode is system', async () => {
    const host = await fixture<HTMLElement>(html`<div><iframe></iframe></div>`);
    const frame = host.querySelector('iframe')!;
    const view = frame.contentWindow!;
    const doc = frame.contentDocument!;
    const original = view.matchMedia;
    const listeners = new Set<() => void>();
    let dark = false;
    view.matchMedia = (query: string) => query !== '(prefers-color-scheme: dark)' ? original.call(view, query) : {
      get matches() { return dark; }, media: query, onchange: null, dispatchEvent: () => true,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    } as unknown as MediaQueryList;
    doc.documentElement.setAttribute('data-lr-mode', 'system');
    const panel = document.createElement('lr-style-panel') as LyraStylePanel;
    panel.layout = 'launcher';
    panel.axes = 'mode';
    panel.withoutLanguage = panel.withoutReset = true;
    doc.body.append(panel);
    await settled(panel);
    const button = panel.shadowRoot!.querySelector<HTMLElement>('[part="base"] > lr-icon-button')!;
    expect(button.getAttribute('label')).to.equal('Dark');
    for (const [scheme, label] of [[true, 'Light'], [false, 'Dark'], [true, 'Light']] as const) {
      dark = scheme;
      for (const listener of [...listeners]) listener();
      await settled(panel);
      expect(button.getAttribute('label')).to.equal(label);
    }
    button.click();
    expect(doc.documentElement.getAttribute('data-lr-mode'), 'the first click switches the page').to.equal('light');
  });

  it('watches the scheme only while connected and in its current document', async () => {
    const watch = (view: Window): { listeners: Set<() => void>; dark: boolean; restore: () => void } => {
      const original = view.matchMedia;
      const state = { listeners: new Set<() => void>(), dark: false, restore: () => { view.matchMedia = original; } };
      view.matchMedia = (query: string) => query !== '(prefers-color-scheme: dark)' ? original.call(view, query) : {
        get matches() { return state.dark; },
        media: query, onchange: null, dispatchEvent: () => true,
        addEventListener: (_type: string, listener: () => void) => state.listeners.add(listener),
        removeEventListener: (_type: string, listener: () => void) => state.listeners.delete(listener),
      } as unknown as MediaQueryList;
      return state;
    };
    setLyraStyle({ mode: 'unset' });
    const host = await fixture<HTMLElement>(html`<div><iframe></iframe></div>`);
    const view = host.querySelector('iframe')!.contentWindow!;
    const outer = watch(window);
    const inner = watch(view);
    try {
      const panel = document.createElement('lr-style-panel') as LyraStylePanel;
      panel.layout = 'launcher';
      panel.axes = 'mode';
      panel.withoutLanguage = panel.withoutReset = true;
      host.append(panel);
      await settled(panel);
      const label = (): string | null => panel.shadowRoot!.querySelector('[part="base"] > lr-icon-button')!.getAttribute('label');
      expect([outer.listeners.size, inner.listeners.size]).to.deep.equal([1, 0]);
      expect(label()).to.equal('Dark');

      view.document.body.append(panel);
      await settled(panel);
      expect([outer.listeners.size, inner.listeners.size]).to.deep.equal([0, 1]);
      inner.dark = true;
      for (const listener of inner.listeners) listener();
      await settled(panel);
      expect(label()).to.equal('Light');

      panel.remove();
      expect([outer.listeners.size, inner.listeners.size]).to.deep.equal([0, 0]);
    } finally {
      outer.restore();
      inner.restore();
    }
  });

  it('renders no own template whitespace under inherited white-space: pre in panel and launcher layouts', async () => {
    const allAxes = 'mode look surface surface-opacity density accent contrast motion shape elevation typography chart-palette custom-accent';
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel style="white-space: pre" axes=${allAxes}></lr-style-panel>`);
    await settled(panel);
    expect(
      renderedTemplateWhitespace(panel.shadowRoot!, {
        allow: (text) => text.getRootNode() !== panel.shadowRoot,
      }),
    ).to.deep.equal([]);

    const launcher = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" style="white-space: pre" axes=${allAxes}></lr-style-panel>`);
    await settled(launcher);
    expect(
      renderedTemplateWhitespace(launcher.shadowRoot!, {
        allow: (text) => text.getRootNode() !== launcher.shadowRoot,
      }),
    ).to.deep.equal([]);

    const popups = [...launcher.shadowRoot!.querySelectorAll<HTMLElement & { open: boolean }>('lr-popover')];
    try {
      popups[1]!.open = true;
      await waitUntil(() => popups[1]!.open);
      await settled(launcher);
      expect(
        renderedTemplateWhitespace(launcher.shadowRoot!, {
          allow: (text) => text.getRootNode() !== launcher.shadowRoot,
        }),
      ).to.deep.equal([]);
    } finally {
      popups[1]!.open = false;
    }
  });

  it('normalizes layout, forwards strings, preserves host launcher size, honours label, and supports mode-launcher="menu" and launcher-collapse="compact"', async () => {
    setLyraStyle({ mode: 'dark', accent: 'sapphire' });
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="--lr-icon-button-size-scope: 40px">
        <lr-style-panel
          layout="launcher"
          label="Theme controls"
          axes="accent mode look"
          without-language
          without-reset
          style="--lr-style-panel-launcher-justify: flex-end"
        ></lr-style-panel>
      </div>
    `);
    const panel = wrapper.querySelector<LyraStylePanel>('lr-style-panel')!;
    await settled(panel);

    const base = part<HTMLElement>(panel, 'base');
    expect(alignmentKeyword(getComputedStyle(base).justifyContent)).to.equal('flex-end');
    const triggers = [...base.querySelectorAll<HTMLElement>('lr-icon-button')];
    expect(triggers.length).to.equal(3);
    const designTrigger = panel.shadowRoot!.querySelector<HTMLElement>('lr-popover.design-popover > lr-icon-button')!;
    expect(designTrigger.getAttribute('label')).to.equal('Theme controls');
    expect(Math.round(triggers[0]!.getBoundingClientRect().width), 'preserves ancestor --lr-icon-button-size-scope').to.equal(40);
    expect(panel.modeLauncher).to.equal('toggle');
    expect(panel.launcherCollapse).to.equal('none');

    // Explicit --lr-style-panel-launcher-size overrides the inherited scope size.
    panel.style.setProperty('--lr-style-panel-launcher-size', '44px');
    await settled(panel);
    expect(Math.round(triggers[0]!.getBoundingClientRect().width)).to.equal(44);

    // mode-launcher="menu" opens a mode popover where System can be selected even with axes="accent mode".
    panel.axes = 'accent mode';
    panel.modeLauncher = 'menu';
    await settled(panel);
    const modePopover = panel.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('lr-popover.mode-popover')!;
    expect(modePopover !== null).to.equal(true);
    modePopover.open = true;
    await settled(panel);
    const modeControl = part<HTMLElement & { value: string }>(panel, 'mode');
    modeControl.value = 'system';
    modeControl.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: { value: 'system' } }));
    await settled(panel);
    expect(getLyraStyle().mode).to.equal('system');
    modePopover.open = false;

    // launcher-collapse="compact" collapses all built-in appearance launchers into one design popover button.
    panel.launcherCollapse = 'compact';
    await settled(panel);
    const compactTriggers = [...part<HTMLElement>(panel, 'base').querySelectorAll<HTMLElement>('lr-icon-button')];
    expect(compactTriggers.length).to.equal(1);
    expect(compactTriggers[0]!.getAttribute('label')).to.equal('Theme controls');

    // Strings forward onto launcher popovers, and invalid/removed layout restores "panel".
    panel.strings = { close: 'Dismiss theme' };
    await settled(panel);
    const designPopover = panel.shadowRoot!.querySelector<HTMLElement & { strings?: Record<string, unknown> }>('lr-popover.design-popover')!;
    expect(designPopover.strings?.['close']).to.equal('Dismiss theme');

    panel.removeAttribute('layout');
    await settled(panel);
    expect(panel.layout).to.equal('panel');
    panel.setAttribute('layout', 'bogus');
    await settled(panel);
    expect(panel.layout).to.equal('panel');
  });
});

it('uses the default launcher order when none of the authored names is known', async () => {
  const names = (el: HTMLElement): string[] => [...el.shadowRoot!.querySelectorAll('lr-icon-button')].map((button) => button.getAttribute('part') ?? '');
  const plain = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher"></lr-style-panel>`);
  const bogus = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" launcher-order="bogus unknown"></lr-style-panel>`);
  expect(names(plain).length).to.be.greaterThan(0);
  expect(names(bogus)).to.deep.equal(names(plain));
});

it('returns to the built-in looks when they are assigned after custom ones', async () => {
  const el = await fixture<LyraStylePanel>(html`<lr-style-panel .looks=${[{ id: 'brand', name: 'Brand', optional: true, stylesheet: null }]}></lr-style-panel>`);
  expect(el.looks.length).to.equal(1);
  el.looks = LYRA_LOOKS;
  await el.updateComplete;
  expect(el.looks === LYRA_LOOKS).to.equal(true);
});
