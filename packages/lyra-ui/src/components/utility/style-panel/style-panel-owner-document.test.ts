import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LyraStyleChangeEvent } from '../../../event-classes.js';
import '../../lr-style-panel.js';
import type { LyraStylePanel } from '../../lr-style-panel.js';
import {
  applyLyraStyleScope,
  getLyraStyle,
  resetLyraStyle,
  setLyraStyle,
  type LyraLookId,
  type LyraStyleChangeDetail,
  type LyraStyleChoices,
} from '../../../theme/theme.js';
import {
  applyOwnerDocumentStyle,
  isForeignStyleDocument,
  readOwnerDocumentStyle,
  rememberOwnerDocumentStyle,
  selectOwnerDocumentLookChange,
  selectOwnerDocumentStyleChange,
} from './style-panel-owner-document.js';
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
  const classMatches: boolean[] = [];
  const onFrameChange = (event: Event) => {
    classMatches.push(event instanceof LyraStyleChangeEvent);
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

    expect(classMatches.length > 0 && classMatches.every(Boolean), 'events of the panel match their class').to.equal(true);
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

for (const [name, act, expected] of [
  ['No accent', (panel: LyraStylePanel) => panel.shadowRoot!.querySelector<HTMLElement>('[part="clear-accent"]')!.click(), 'none'],
  ['a custom color', (panel: LyraStylePanel) => panel.shadowRoot!.querySelector<HTMLElement>('[part="custom-accent"]')!
    .dispatchEvent(new CustomEvent('lr-change', { detail: { value: '#ef4444' }, bubbles: true, composed: true })), 'custom'],
] as const) {
  it(`keeps ${name} when a named accent chosen before it finishes loading in a frame`, async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size: 400px; block-size: 200px"></iframe>`);
    const doc = iframe.contentDocument!;
    adoptThemeSheets(doc);
    doc.documentElement.setAttribute('data-lr-accent', 'ruby');
    let load!: (loaded: boolean) => void;
    (doc as unknown as Record<symbol, unknown>)[OPTIONAL_LOOK_LOADER_KEY] = {
      failed: '', pending: '', ensure: () => Promise.resolve(true),
      ensureField: () => new Promise<boolean>((resolve) => { load = resolve; }),
    };
    const panel = document.createElement('lr-style-panel') as LyraStylePanel;
    panel.axes = 'accent custom-accent';
    doc.body.append(panel);
    await settled(panel);
    const finals: (string | null)[] = [];
    panel.addEventListener('lr-change', (event) => { if ('style' in event.detail) finals.push(event.detail.style.accentName); });
    const swatches = panel.shadowRoot!.querySelector<LyraSwatchPicker>('[part="accent-picker"]')!;
    swatches.dispatchEvent(new CustomEvent('lr-change', { detail: { value: 'sapphire' }, bubbles: true, composed: true }));
    act(panel);
    load(true);
    await new Promise((resolve) => { setTimeout(resolve); });
    await settled(panel);
    expect(doc.documentElement.getAttribute('data-lr-accent')).to.equal(expected);
    expect(finals).to.deep.equal([null]);
  });
}

describe('style-panel-owner-document helpers', () => {
  it('reads defaults from documents without documentElement, honors data-lr-look, and resolves system mode across views', () => {
    expect(isForeignStyleDocument(document)).to.equal(false);
    const xmlNoRoot = document.implementation.createDocument(null, null);
    expect(isForeignStyleDocument(xmlNoRoot)).to.equal(true);
    const fallbackStyle = readOwnerDocumentStyle(xmlNoRoot);
    expect(fallbackStyle.mode).to.equal('system');
    expect(fallbackStyle.resolvedMode).to.equal('light');

    const detached = document.implementation.createHTMLDocument('detached');
    detached.documentElement.setAttribute('data-lr-look', 'material');
    detached.documentElement.setAttribute('data-lr-mode', 'system');
    const detachedStyle = readOwnerDocumentStyle(detached);
    expect(detachedStyle.look).to.equal('material');
    expect(detachedStyle.resolvedMode).to.equal('light');

    // View without matchMedia also falls back cleanly to light for mode="system".
    const noMatchMediaRoot = document.createElement('html');
    noMatchMediaRoot.setAttribute('data-lr-mode', 'system');
    const noMatchMediaDoc = { documentElement: noMatchMediaRoot, defaultView: {} } as unknown as Document;
    expect(readOwnerDocumentStyle(noMatchMediaDoc).resolvedMode).to.equal('light');

    // View matchMedia dark vs light resolution for mode="system", plus fallback CustomEvent constructor.
    const dispatched: LyraStyleChangeDetail[] = [];
    const makeMockDoc = (dark: boolean) => {
      const root = document.createElement('html');
      root.setAttribute('data-lr-mode', 'system');
      const view = {
        matchMedia: () => ({ matches: dark }),
        dispatchEvent: (event: Event) => {
          dispatched.push((event as CustomEvent<LyraStyleChangeDetail>).detail);
          return true;
        },
      };
      return { documentElement: root, defaultView: view } as unknown as Document;
    };
    const darkDoc = makeMockDoc(true);
    expect(readOwnerDocumentStyle(darkDoc).resolvedMode).to.equal('dark');
    const lightDoc = makeMockDoc(false);
    expect(readOwnerDocumentStyle(lightDoc).resolvedMode).to.equal('light');

    // applyOwnerDocumentStyle on view without CustomEvent falls back to ambient CustomEvent; detached skips dispatch.
    const detail = applyOwnerDocumentStyle(darkDoc, { mode: 'dark' });
    expect(detail.style.mode).to.equal('dark');
    expect(dispatched.length).to.equal(1);
    const detachedDetail = applyOwnerDocumentStyle(detached, { mode: 'light' });
    expect(detachedDetail.style.mode).to.equal('light');
    rememberOwnerDocumentStyle(detached, detachedDetail.style);
    expect(readOwnerDocumentStyle(detached).mode).to.equal('light');
  });

  it('merges explicit resets, object looks, and accentName overrides cleanly', () => {
    const doc = document.implementation.createHTMLDocument('merge');
    const setDetail = applyOwnerDocumentStyle(doc, {
      look: { id: 'material' } as unknown as LyraLookId,
      surface: 'glass',
      surfaceOpacity: 0.8,
      density: 'compact',
      mode: 'dark',
      contrast: 'more',
      motion: 'reduce',
      shape: 'square',
      elevation: 'flat',
      typography: 'arabic',
      chartPalette: 'lyra',
      accentName: 'ruby',
    });
    expect(setDetail.style.look).to.equal('material');
    expect(setDetail.style.accentName).to.equal('ruby');
    expect(setDetail.style.contrast).to.equal('more');
    expect(setDetail.style.motion).to.equal('reduce');
    expect(setDetail.style.shape).to.equal('square');
    expect(setDetail.style.typography).to.equal('arabic');
    expect(setDetail.style.chartPalette).to.equal('lyra');

    // Unknown accentName leaves accent untouched; null accentName removes accentName while keeping color.
    const keepAccent = applyOwnerDocumentStyle(doc, { accentName: 'not-a-gemstone' as never });
    expect(keepAccent.style.accentName).to.equal('ruby');
    const clearedName = applyOwnerDocumentStyle(doc, { accentName: null });
    expect(clearedName.style.accentName).to.equal(null);

    // Null resets every axis back to defaults (and deletes optional axes).
    const resetDetail = applyOwnerDocumentStyle(doc, {
      look: null,
      surface: null,
      surfaceOpacity: null,
      density: null,
      mode: null,
      contrast: null,
      motion: null,
      shape: null,
      elevation: null,
      typography: null,
      chartPalette: null,
      accent: null,
    } as unknown as LyraStyleChoices);
    expect(resetDetail.style.contrast).to.equal(undefined);
    expect(resetDetail.style.motion).to.equal(undefined);
    expect(resetDetail.style.elevation).to.equal(undefined);
    expect(resetDetail.style.typography).to.equal(undefined);
    expect(resetDetail.style.accent).to.equal(null);
  });

  it('supports accentName selection, look-only loaders, retries, superseding failures, and no-op look picks', async () => {
    const doc = document.implementation.createHTMLDocument('select');
    const accentDetail = selectOwnerDocumentStyleChange(doc, { choices: { accentName: 'emerald' } }) as LyraStyleChangeDetail;
    expect(accentDetail.style.accentName).to.equal('emerald');

    // No-op look change returns null when already on that look.
    const initialLook = readOwnerDocumentStyle(doc).look;
    expect(selectOwnerDocumentLookChange(doc, initialLook)).to.equal(null);

    // Loader without ensureField delegates look to ensure() and skips non-look fields.
    const lookOnlyLoader = {
      failed: 'material',
      pending: '',
      ensure: () => Promise.resolve(true),
    };
    (doc as unknown as Record<symbol, unknown>)[OPTIONAL_LOOK_LOADER_KEY] = lookOnlyLoader;
    const lookRetry = await selectOwnerDocumentStyleChange(doc, {
      choices: { look: 'material', density: 'compact' },
    });
    expect(lookRetry?.changed).to.include('look');
    expect(lookRetry?.style.density).to.equal('compact');

    // Retrying failedFields for look, surface, and density marks each recovered, and superseded failures do not reject.
    let resolveFailingDensity: ((ok: boolean) => void) | undefined;
    const fieldLoader = {
      failed: '',
      pending: '',
      failedFields: new Map<string, string>([
        ['look', 'lyra'],
        ['surface', 'glass'],
        ['density', 'comfortable'],
      ]),
      ensure: () => Promise.resolve(true),
      ensureField(field: string, value: string): Promise<boolean> {
        if (field === 'density' && value === 'compact') {
          return new Promise<boolean>((resolve) => { resolveFailingDensity = resolve; });
        }
        return Promise.resolve(true);
      },
    };
    (doc as unknown as Record<symbol, unknown>)[OPTIONAL_LOOK_LOADER_KEY] = fieldLoader;
    const recoveredAll = await selectOwnerDocumentStyleChange(doc, {
      choices: { look: 'lyra', surface: 'glass', density: 'comfortable' },
    });
    expect(recoveredAll?.changed).to.include('look');
    expect(recoveredAll?.changed).to.include('surface');
    expect(recoveredAll?.changed).to.include('density');

    // Superseded failing density request resolves to null without throwing.
    const stalePromise = selectOwnerDocumentStyleChange(doc, { choices: { density: 'compact' } });
    const winningPromise = selectOwnerDocumentStyleChange(doc, { choices: { density: 'touch' } });
    resolveFailingDensity?.(false);
    expect(await stalePromise).to.equal(null);
    expect((await winningPromise)?.style.density).to.equal('touch');

    // Resetting fields (including non-sheet fields like mode) with a loader hits resetChoicesFor and the empty-sheet skip.
    const resetWithLoader = await selectOwnerDocumentStyleChange(doc, { fields: ['look', 'mode'] });
    expect(resetWithLoader?.changed).to.include('mode');

    // Superseded selectOwnerDocumentLookChange resolves null whether the superseded promise resolves true or false.
    let resolveFirstLook: ((ok: boolean) => void) | undefined;
    let resolveSecondLook: ((ok: boolean) => void) | undefined;
    let lookCalls = 0;
    (doc as unknown as Record<symbol, unknown>)[OPTIONAL_LOOK_LOADER_KEY] = {
      failed: '',
      pending: '',
      ensure: () => {
        lookCalls += 1;
        if (lookCalls === 1) return new Promise<boolean>((resolve) => { resolveFirstLook = resolve; });
        if (lookCalls === 2) return new Promise<boolean>((resolve) => { resolveSecondLook = resolve; });
        return Promise.resolve(true);
      },
    };
    let failureCalls = 0;
    const supersededTrue = selectOwnerDocumentLookChange(doc, 'shadcn', () => { failureCalls += 1; });
    const supersededFalse = selectOwnerDocumentLookChange(doc, 'lyra', () => { failureCalls += 1; });
    const winner = selectOwnerDocumentLookChange(doc, 'material', () => { failureCalls += 1; });
    resolveFirstLook?.(true);
    resolveSecondLook?.(false);
    expect(await supersededTrue).to.equal(null);
    expect(await supersededFalse).to.equal(null);
    expect((await winner)?.style.look).to.equal('material');
    expect(failureCalls).to.equal(0);
  });
});

for (const outcome of ['loads', 'fails', 'failed before the move'] as const) {
  it(`leaves a pick of the former document there when its sheet ${outcome}`, async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameDoc = iframe.contentDocument!;
    adoptThemeSheets(frameDoc);
    setLyraStyle({ surface: 'solid' });
    const slots = document as unknown as Record<symbol, unknown>;
    const previousLoader = slots[OPTIONAL_LOOK_LOADER_KEY];
    let settle!: (loaded: boolean) => void;
    const loaded = new Promise<boolean>((resolve) => { settle = resolve; });
    slots[OPTIONAL_LOOK_LOADER_KEY] = {
      failed: '', pending: '', ensure: () => undefined,
      ensureField: (field: string) => (field === 'surface' ? loaded : undefined),
    };
    try {
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface"></lr-style-panel>`);
      await settled(panel);
      const events: string[] = [];
      const errors: string[] = [];
      panel.addEventListener('lr-style-error', () => errors.push('error'));
      const shown = (): string | null | undefined => panel.shadowRoot!.querySelector<LyraSegmented>('[part="surface"]')!.value;
      const segmented = panel.shadowRoot!.querySelector<LyraSegmented>('[part="surface"]')!;
      segmented.dispatchEvent(new CustomEvent('lr-change', { detail: { value: 'glass' }, bubbles: true, composed: true }));
      if (outcome === 'failed before the move') {
        settle(false);
        await waitUntil(() => errors.length === 1, 'the failure is reported');
      }
      frameDoc.body.append(panel);
      await settled(panel);
      const before = shown();
      const frameSurface = readOwnerDocumentStyle(frameDoc).surface;
      for (const name of ['lr-change', 'lr-style-error']) panel.addEventListener(name, () => events.push(name));
      settle(outcome === 'loads');
      await waitUntil(() => outcome !== 'loads' || getLyraStyle().surface === 'glass', 'the former document gets its pick');
      await new Promise((resolve) => setTimeout(resolve, 20));
      panel.retry();
      await settled(panel);
      expect(events).to.deep.equal([]);
      expect(shown()).to.equal(before);
      expect(readOwnerDocumentStyle(frameDoc).surface).to.equal(frameSurface);
    } finally {
      if (previousLoader === undefined) delete slots[OPTIONAL_LOOK_LOADER_KEY];
      else slots[OPTIONAL_LOOK_LOADER_KEY] = previousLoader;
    }
  });
}

it('clears the choices that the page itself had set in its markup', async () => {
  const names = ['contrast', 'motion', 'shape', 'elevation', 'typography', 'chart-palette'].map((name) => `data-lr-${name}`);
  const values = ['more', 'reduce', 'square', 'flat', 'arabic', 'material'];
  for (const mode of ['dark', null]) {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size: 640px; block-size: 480px"></iframe>`);
    const doc = iframe.contentDocument!;
    const page = doc.documentElement;
    adoptThemeSheets(doc);
    names.forEach((name, index) => page.setAttribute(name, values[index]!));
    if (mode) page.setAttribute('data-lr-mode', mode);
    page.setAttribute('data-theme', 'dark');
    const panel = document.createElement('lr-style-panel') as LyraStylePanel;
    panel.axes = 'mode contrast motion shape elevation typography chart-palette';
    doc.body.append(panel);
    await settled(panel);
    panel.shadowRoot!.querySelector<HTMLElement>('[part="reset"]')!.click();
    await settled(panel);
    expect(names.filter((name) => page.hasAttribute(name))).to.deep.equal([]);
  }
});

it('clears a mode of the page, but not a theme of its own', async () => {
  for (const [mode, theme, left] of [['dark', 'dark', null], [null, 'dark', 'dark'], ['dark', 'corporate', 'corporate']] as const) {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size: 400px; block-size: 200px"></iframe>`);
    const doc = iframe.contentDocument!;
    if (mode) doc.documentElement.setAttribute('data-lr-mode', mode);
    doc.documentElement.setAttribute('data-theme', theme);
    applyOwnerDocumentStyle(doc, { mode: 'unset', shape: 'square' });
    expect(doc.documentElement.hasAttribute('data-lr-mode')).to.equal(false);
    expect(doc.documentElement.getAttribute('data-theme')).to.equal(left);
    applyOwnerDocumentStyle(doc, { mode: 'light' });
    applyOwnerDocumentStyle(doc, { mode: 'unset' });
    expect(doc.documentElement.getAttribute('data-theme'), 'after another mode').to.equal(left);
  }
});
