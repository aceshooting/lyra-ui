import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-style-panel.js';
import type { LyraStylePanel } from '../../lr-style-panel.js';
import {
  applyLyraStyleScope,
  getLyraStyle,
  resetLyraStyle,
  setLyraStyle,
  type LyraStyleChangeDetail,
} from '../../../theme/theme.js';
import type { LyraSegmented } from '../../layout/segmented/segmented.class.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraSlider } from '../../forms/slider/slider.class.js';
import type { LyraSwatchPicker } from '../../forms/swatch-picker/swatch-picker.class.js';

const OPTIONAL_LOOK_LOADER_KEY = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');

let previousRecord: string | null;
let previousSheets: CSSStyleSheet[];
let sheetTexts: string[];
let parentSheets: CSSStyleSheet[];

before(async () => {
  sheetTexts = await Promise.all(['theme.css', 'density.css', 'accents.css', 'surfaces/glass.css', 'looks/material.css'].map(async (path) => {
    const response = await fetch(new URL(`../../../${path}`, import.meta.url));
    if (!response.ok) throw new Error(`Missing style fixture: ${path}`);
    return response.text();
  }));
  parentSheets = sheetTexts.map((text) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(text);
    return sheet;
  });
});

function adoptThemeSheets(doc: Document): void {
  const Ctor = doc.defaultView?.CSSStyleSheet ?? CSSStyleSheet;
  const sheets = sheetTexts.map((text) => {
    const sheet = new Ctor();
    sheet.replaceSync(text);
    return sheet;
  });
  doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, ...sheets];
}

beforeEach(() => {
  previousRecord = localStorage.getItem('lyra-theme');
  previousSheets = document.adoptedStyleSheets;
  document.adoptedStyleSheets = [...previousSheets, ...parentSheets];
  resetLyraStyle();
  setLyraStyle({ mode: 'light', look: 'lyra' });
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

async function settled(el: LyraStylePanel): Promise<void> {
  await el.updateComplete;
  for (const child of el.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>('*')) {
    await child.updateComplete;
  }
}

it('isolates style reads, writes, resets, and lr-style-change events to the iframe owner document', async () => {
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size: 640px; block-size: 480px"></iframe>`);
  const frameDoc = iframe.contentDocument!;
  const frameWin = iframe.contentWindow!;
  adoptThemeSheets(frameDoc);

  frameDoc.documentElement.setAttribute('data-lr-mode', 'dark');
  frameDoc.documentElement.setAttribute('data-lr-density', 'compact');
  frameDoc.documentElement.setAttribute('data-lr-accent', 'ruby');
  frameDoc.documentElement.setAttribute('data-lr-surface', 'glass');
  frameDoc.documentElement.setAttribute('data-lr-contrast', 'more');
  frameDoc.documentElement.setAttribute('data-lr-motion', 'reduced');
  frameDoc.documentElement.setAttribute('data-lr-shape', 'sharp');
  frameDoc.documentElement.setAttribute('data-lr-elevation', 'flat');
  frameDoc.documentElement.setAttribute('data-lr-typography', 'editorial');
  frameDoc.documentElement.setAttribute('data-lr-chart-palette', 'warm');
  frameDoc.documentElement.style.setProperty('--lr-theme-surface-opacity', '0.72');

  let parentEvents = 0;
  const onParentChange = () => { parentEvents += 1; };
  window.addEventListener('lr-style-change', onParentChange);

  const frameEvents: LyraStyleChangeDetail[] = [];
  const onFrameChange = (event: Event) => {
    frameEvents.push((event as CustomEvent<LyraStyleChangeDetail>).detail);
  };
  frameWin.addEventListener('lr-style-change', onFrameChange);

  try {
    const panel = document.createElement('lr-style-panel') as LyraStylePanel;
    panel.axes = 'mode look surface surface-opacity density accent contrast motion shape elevation typography chart-palette';
    frameDoc.body.append(panel);
    await settled(panel);

    const modeControl = panel.shadowRoot!.querySelector<LyraSegmented>('[part="mode"]')!;
    expect(modeControl.value).to.equal('dark');
    expect(getLyraStyle().mode).to.equal('light');

    // Change mode inside iframe: only iframe document + iframe window update.
    modeControl.value = 'light';
    modeControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 'light' }, bubbles: true, composed: true }));
    await settled(panel);
    expect(frameDoc.documentElement.getAttribute('data-lr-mode')).to.equal('light');
    expect(frameEvents.length).to.equal(1);
    expect(frameEvents[0]!.changed).to.include('mode');
    expect(parentEvents).to.equal(0);

    // Change look, surface, surfaceOpacity, and accent inside iframe.
    const lookControl = panel.shadowRoot!.querySelector<LyraSelect>('[part="look"]')!;
    lookControl.value = 'material';
    lookControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 'material' }, bubbles: true, composed: true }));
    await settled(panel);
    expect(frameDoc.documentElement.getAttribute('data-lr-look')).to.equal('material');
    expect(getLyraStyle().look).to.equal('lyra');

    const surfaceControl = panel.shadowRoot!.querySelector<LyraSegmented>('[part="surface"]')!;
    surfaceControl.value = 'glass';
    surfaceControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 'glass' }, bubbles: true, composed: true }));
    await settled(panel);

    const opacityControl = panel.shadowRoot!.querySelector<LyraSlider>('[part="surface-opacity"]')!;
    opacityControl.valueAsNumber = 0.55;
    opacityControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 0.55 }, bubbles: true, composed: true }));
    await settled(panel);
    expect(frameDoc.documentElement.style.getPropertyValue('--lr-theme-surface-opacity').trim()).to.equal('0.55');

    const swatchControl = panel.shadowRoot!.querySelector<LyraSwatchPicker>('[part="accent-picker"]')!;
    swatchControl.value = 'sapphire';
    swatchControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 'sapphire' }, bubbles: true, composed: true }));
    await settled(panel);
    expect(frameDoc.documentElement.getAttribute('data-lr-accent')).to.equal('sapphire');

    // Reset button resets iframe axes without touching parent window.
    const resetButton = panel.shadowRoot!.querySelector<HTMLElement>('[part="reset"]')!;
    resetButton.click();
    await settled(panel);
    expect(frameDoc.documentElement.getAttribute('data-lr-look')).to.equal('shadcn');
    expect(parentEvents).to.equal(0);

    // External lr-style-change on iframe window syncs panel; parent window event is ignored.
    const nextStyle = { ...frameEvents.at(-1)!.style, mode: 'dark' as const, resolvedMode: 'dark' as const };
    frameWin.dispatchEvent(new frameWin.CustomEvent('lr-style-change', { detail: { style: nextStyle, changed: ['mode'] } }));
    await settled(panel);
    expect(panel.shadowRoot!.querySelector<LyraSegmented>('[part="mode"]')!.value).to.equal('dark');

    setLyraStyle({ mode: 'light' });
    await settled(panel);
    expect(panel.shadowRoot!.querySelector<LyraSegmented>('[part="mode"]')!.value).to.equal('dark');

    // Disconnecting removes the owner-window listener.
    panel.remove();
    const afterRemoveStyle = { ...nextStyle, mode: 'light' as const, resolvedMode: 'light' as const };
    frameWin.dispatchEvent(new frameWin.CustomEvent('lr-style-change', { detail: { style: afterRemoveStyle, changed: ['mode'] } }));
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelector<LyraSegmented>('[part="mode"]')!.value).to.equal('dark');
  } finally {
    window.removeEventListener('lr-style-change', onParentChange);
    frameWin.removeEventListener('lr-style-change', onFrameChange);
  }
});

it('handles optional look/axis loaders and adoption on a foreign owner document', async () => {
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size: 640px; block-size: 480px"></iframe>`);
  const frameDoc = iframe.contentDocument!;
  const frameWin = iframe.contentWindow!;
  adoptThemeSheets(frameDoc);

  let failLook = true;
  const loader = {
    failed: '',
    pending: '',
    failedFields: new Map<string, string>(),
    ensure(look: string): Promise<boolean> {
      if (failLook) {
        failLook = false;
        loader.failed = look;
        return Promise.resolve(false);
      }
      loader.failed = '';
      return Promise.resolve(true);
    },
    ensureField(field: string, value: string): Promise<boolean> {
      if (field === 'density' && value === 'compact' && loader.failedFields.get('density') !== 'compact') {
        loader.failedFields.set('density', 'compact');
        return Promise.resolve(false);
      }
      loader.failedFields.delete(field);
      return Promise.resolve(true);
    },
  };
  (frameDoc as unknown as Record<symbol, unknown>)[OPTIONAL_LOOK_LOADER_KEY] = loader;

  // Start in parent document, then adopt into iframe to verify adoptedCallback rebinds listeners.
  const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="look density mode"></lr-style-panel>`);
  await settled(panel);
  frameDoc.body.append(panel);
  await settled(panel);

  const errors: string[] = [];
  panel.addEventListener('lr-style-error', (event) => {
    errors.push(`${event.detail.axis}:${event.detail.value}`);
  });

  const lookControl = panel.shadowRoot!.querySelector<LyraSelect>('[part="look"]')!;
  lookControl.value = 'material';
  lookControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 'material' }, bubbles: true, composed: true }));
  await waitUntil(() => errors.includes('look:material'), 'look error did not emit');
  expect(frameDoc.documentElement.getAttribute('data-lr-look')).to.not.equal('material');

  // Retry succeeds and applies to iframe document.
  lookControl.value = 'material';
  lookControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 'material' }, bubbles: true, composed: true }));
  await waitUntil(() => frameDoc.documentElement.getAttribute('data-lr-look') === 'material');
  expect(frameDoc.documentElement.getAttribute('data-lr-look')).to.equal('material');

  // Failing density sheet reports failure; retry succeeds.
  const densityControl = panel.shadowRoot!.querySelector<LyraSegmented>('[part="density"]')!;
  densityControl.value = 'compact';
  densityControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 'compact' }, bubbles: true, composed: true }));
  await waitUntil(() => errors.includes('density:compact'), 'density error did not emit');

  densityControl.value = 'compact';
  densityControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 'compact' }, bubbles: true, composed: true }));
  await waitUntil(() => frameDoc.documentElement.getAttribute('data-lr-density') === 'compact');
  expect(frameDoc.documentElement.getAttribute('data-lr-density')).to.equal('compact');
});

it('supports focus() and blur() across panel and launcher layouts', async () => {
  const panel = await fixture<LyraStylePanel>(html`<lr-style-panel layout="launcher" without-language></lr-style-panel>`);
  await settled(panel);

  panel.focus();
  await waitUntil(() => Boolean(panel.shadowRoot?.activeElement), 'launcher did not receive focus');
  expect(panel.shadowRoot!.activeElement !== null).to.equal(true);

  panel.blur();
  expect(panel.shadowRoot!.activeElement === null).to.equal(true);

  panel.layout = 'panel';
  await settled(panel);
  panel.focus();
  await waitUntil(() => Boolean(panel.shadowRoot?.activeElement), 'panel did not receive focus');
  expect(panel.shadowRoot!.activeElement !== null).to.equal(true);

  panel.blur();
  expect(panel.shadowRoot!.activeElement === null).to.equal(true);
});

it('handles custom and cleared accents plus superseded optional sheet loads in a foreign document', async () => {
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size: 640px; block-size: 480px"></iframe>`);
  const frameDoc = iframe.contentDocument!;
  const frameWin = iframe.contentWindow!;
  adoptThemeSheets(frameDoc);

  // Initial read of data-lr-accent="none" on a fresh document.
  const noneIframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size: 400px; block-size: 200px"></iframe>`);
  const noneDoc = noneIframe.contentDocument!;
  adoptThemeSheets(noneDoc);
  noneDoc.documentElement.setAttribute('data-lr-accent', 'none');
  const nonePanel = document.createElement('lr-style-panel') as LyraStylePanel;
  nonePanel.axes = 'accent';
  noneDoc.body.append(nonePanel);
  await settled(nonePanel);
  expect(nonePanel.shadowRoot!.querySelector<LyraSwatchPicker>('[part="accent-picker"]')!.value).to.equal(null);

  // Initial read of data-lr-accent="custom" with --lr-theme-accent.
  frameDoc.documentElement.setAttribute('data-lr-accent', 'custom');
  frameDoc.documentElement.style.setProperty('--lr-theme-accent', '#2563eb');
  let resolveFirstAccent: ((ok: boolean) => void) | undefined;
  let accentAttempt = 0;
  const loader = {
    failed: '',
    pending: '',
    failedFields: new Map<string, string>(),
    ensure: () => Promise.resolve(true),
    ensureField(field: string, value: string): Promise<boolean> {
      if (field === 'accent') {
        accentAttempt += 1;
        if (accentAttempt === 1) {
          return new Promise<boolean>((resolve) => { resolveFirstAccent = resolve; });
        }
        if (accentAttempt === 2) {
          loader.failedFields.set('accent', value);
          return Promise.resolve(false);
        }
        loader.failedFields.delete('accent');
        return Promise.resolve(true);
      }
      return Promise.resolve(true);
    },
  };
  (frameDoc as unknown as Record<symbol, unknown>)[OPTIONAL_LOOK_LOADER_KEY] = loader;

  const panel = document.createElement('lr-style-panel') as LyraStylePanel;
  panel.axes = 'accent custom-accent contrast';
  frameDoc.body.append(panel);
  await settled(panel);

  const customPicker = panel.shadowRoot!.querySelector<HTMLElement & { value: string }>('[part="custom-accent"]')!;
  customPicker.value = '#ef4444';
  customPicker.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: '#ef4444' }, bubbles: true, composed: true }));
  await settled(panel);
  expect(frameDoc.documentElement.getAttribute('data-lr-accent')).to.equal('custom');

  // Clear accent via button.
  panel.shadowRoot!.querySelector<HTMLElement>('[part="clear-accent"]')!.click();
  await settled(panel);
  expect(frameDoc.documentElement.getAttribute('data-lr-accent')).to.equal('none');

  // Supersede an in-flight accent load, then fail and retry accent optional sheet.
  const swatchControl = panel.shadowRoot!.querySelector<LyraSwatchPicker>('[part="accent-picker"]')!;
  const errors: string[] = [];
  panel.addEventListener('lr-style-error', (event) => {
    errors.push(`${event.detail.axis}:${event.detail.value}`);
  });
  swatchControl.value = 'ruby';
  swatchControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 'ruby' }, bubbles: true, composed: true }));
  swatchControl.value = 'sapphire';
  swatchControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 'sapphire' }, bubbles: true, composed: true }));
  resolveFirstAccent?.(true);
  await waitUntil(() => errors.includes('accent:sapphire'), 'accent error did not emit');

  swatchControl.value = 'sapphire';
  swatchControl.dispatchEvent(new frameWin.CustomEvent('lr-change', { detail: { value: 'sapphire' }, bubbles: true, composed: true }));
  await waitUntil(() => frameDoc.documentElement.getAttribute('data-lr-accent') === 'sapphire');
  expect(frameDoc.documentElement.getAttribute('data-lr-accent')).to.equal('sapphire');
});
