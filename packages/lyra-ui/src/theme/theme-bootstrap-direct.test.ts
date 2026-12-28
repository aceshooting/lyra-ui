import { expect } from '@open-wc/testing';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import { lyraLookCss } from './look-css.js';
import {
  applyLyraThemeBootstrapForTesting,
  createLyraThemeBootstrap,
  defineLyraLook,
  lyraThemeBootstrap,
  setLyraStyle,
  startLyraStyle,
  resetLyraStyle,
  getLyraStyle,
  exportLyraStyle,
  importLyraStyle,
  type LyraStyleChoices,
} from './theme.js';

const KEY = 'lyra-theme';
const ROOT_ATTRIBUTES = ['data-lr-look', 'data-lr-density', 'data-lr-surface', 'data-lr-accent', 'data-lr-mode', 'data-lr-theme', 'data-theme'];
const systemDark = () => matchMedia('(prefers-color-scheme: dark)').matches;

function clearRoot(): void {
  setLyraStyle({ mode: 'unset', accent: null });
  localStorage.removeItem(KEY);
  const root = document.documentElement;
  for (const name of [...ROOT_ATTRIBUTES, 'data-lr-theme-scope']) root.removeAttribute(name);
  root.removeAttribute('style');
  delete (root as unknown as Record<symbol, unknown>)[Symbol.for('@aceshooting/lyra-ui.style-ownership.v1')];
}

function snapshot(): { attributes: Record<string, string | null>; style: string } {
  const root = document.documentElement;
  return {
    attributes: Object.fromEntries([...ROOT_ATTRIBUTES, 'data-lr-theme-scope'].map(name => [name, root.getAttribute(name)])),
    style: root.getAttribute('style') ?? '',
  };
}

/** Persist the choices through the runtime writer, then return the raw record a page would boot from. */
function storedRecord(choices: LyraStyleChoices): string {
  clearRoot();
  setLyraStyle(choices);
  const raw = localStorage.getItem(KEY)!;
  clearRoot();
  return raw;
}

describe('theme pre-paint bootstrap (module functions, called directly)', () => {
  let sheets: CSSStyleSheet[] = [];
  let previousSheets: CSSStyleSheet[] = [];
  before(async () => {
    sheets = await Promise.all(['theme.css', 'looks/shadcn.css', 'looks/material.css', 'density.css', 'accents.css', 'surfaces/glass.css'].map(async path => {
      const response = await fetch(new URL(`../${path}`, import.meta.url));
      if (!response.ok) throw new Error(`Missing style fixture: ${path}`);
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(await response.text());
      return sheet;
    }));
    const customLookSheet = new CSSStyleSheet();
    customLookSheet.replaceSync(lyraLookCss({ id: 'constructor', tokens: {} }));
    sheets.push(customLookSheet);
  });
  beforeEach(() => {
    previousSheets = [...document.adoptedStyleSheets];
    document.adoptedStyleSheets = [...previousSheets, ...sheets];
  });
  afterEach(() => {
    clearRoot();
    document.adoptedStyleSheets = previousSheets;
  });

  const cases: ReadonlyArray<{
    name: string;
    choices: LyraStyleChoices;
    attributes: Record<string, string | null>;
    painted?: string;
  }> = [
    { name: 'explicit dark + look + density + accent', choices: { mode: 'dark', look: 'material', density: 'compact', accent: 'ruby' },
      attributes: { 'data-lr-mode': 'dark', 'data-lr-theme': 'dark', 'data-theme': 'dark', 'data-lr-look': 'material', 'data-lr-density': 'compact', 'data-lr-accent': 'ruby' } },
    { name: 'explicit light, solid surface, touch density', choices: { mode: 'light', surface: 'solid', density: 'touch' },
      attributes: { 'data-lr-mode': 'light', 'data-lr-theme': 'light', 'data-lr-surface': 'solid', 'data-lr-density': 'touch' } },
    { name: 'custom accent colour paints the ramp', choices: { mode: 'dark', accent: '#e63950' },
      attributes: { 'data-lr-accent': 'custom', 'data-lr-theme': 'dark' }, painted: '--lr-theme-accent: #e63950' },
    { name: 'per-mode accent picks the branch of the resolved mode', choices: { mode: 'light', accent: { brand: { light: '#2563eb', dark: '#f59e0b' } } },
      attributes: { 'data-lr-accent': 'custom', 'data-lr-theme': 'light' }, painted: '--lr-theme-accent: #2563eb' },
    { name: 'null accent stays unaccented', choices: { mode: 'dark', accent: null },
      attributes: { 'data-lr-accent': 'none' } },
    { name: 'token overrides are validated and painted', choices: { mode: 'dark', overrides: { '--lr-theme-color-surface-default': '#101418' } },
      attributes: { 'data-lr-theme': 'dark' }, painted: '#101418' },
    { name: 'system follows prefers-color-scheme', choices: { mode: 'system' },
      attributes: { 'data-lr-mode': 'system', 'data-lr-theme': systemDark() ? 'dark' : 'light' } },
    { name: 'saved Glass opacity is applied before first paint', choices: { mode: 'light', surfaceOpacity: 0.35 },
      attributes: { 'data-lr-surface': 'glass' }, painted: '--lr-theme-surface-opacity: 0.35' },
    { name: 'unset leaves the mode attributes absent', choices: { mode: 'unset' },
      attributes: { 'data-lr-mode': null, 'data-lr-theme': null, 'data-theme': null } },
  ];

  for (const { name, choices, attributes, painted } of cases) {
    it(`${name}: matches the serialized string and the expected document state`, () => {
      localStorage.setItem(KEY, storedRecord(choices));
      applyLyraThemeBootstrapForTesting();
      const direct = snapshot();
      for (const [attribute, value] of Object.entries(attributes)) {
        expect(direct.attributes[attribute], attribute).to.equal(value);
      }
      if (painted) expect(direct.style).to.include(painted);

      clearRoot();
      localStorage.setItem(KEY, storedRecord(choices));
      new Function(lyraThemeBootstrap)();
      expect(snapshot()).to.deep.equal(direct);
    });
  }

  it('clamps a saved Glass opacity outside 0-1 before first paint', () => {
    for (const [saved, painted] of [[40, '1'], [-3, '0']] as const) {
      for (const run of [applyLyraThemeBootstrapForTesting, () => new Function(lyraThemeBootstrap)()]) {
        clearRoot();
        localStorage.setItem(KEY, JSON.stringify({ version: 2, mode: 'light', surfaceOpacity: saved }));
        run();
        expect(document.documentElement.style.getPropertyValue('--lr-theme-surface-opacity'), String(saved)).to.equal(painted);
      }
    }
  });

  it('falls back to the built-in profile for missing, corrupt, hostile or unreadable storage', () => {
    const resolved = systemDark() ? 'dark' : 'light';
    const readers: Array<() => void> = [
      () => localStorage.removeItem(KEY),
      () => localStorage.setItem(KEY, '{not json'),
      () => localStorage.setItem(KEY, JSON.stringify({ version: 2, mode: 'sepia', density: 9, accent: 'nope', surfaceOpacity: 'opaque', overrides: { '--lr-theme-color-surface-default': 'url(javascript:alert(1))', '--other': 'red' } })),
    ];
    for (const prepare of readers) {
      clearRoot();
      prepare();
      applyLyraThemeBootstrapForTesting();
      const { attributes, style } = snapshot();
      expect(attributes['data-lr-theme']).to.equal(resolved);
      expect(attributes['data-lr-look']).to.equal('shadcn');
      expect(attributes['data-lr-surface']).to.equal('glass');
      expect(attributes['data-lr-accent']).to.equal('emerald');
      expect(style).to.not.include('javascript');
      expect(style, 'a default or corrupt opacity is not written').to.not.include('surface-opacity');
    }
    clearRoot();
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => { throw new DOMException('blocked', 'SecurityError'); };
    try {
      expect(() => applyLyraThemeBootstrapForTesting()).to.not.throw();
      expect(snapshot().attributes['data-lr-look']).to.equal('shadcn');
    } finally {
      Storage.prototype.getItem = original;
    }
  });

  it('resolves script defaults, invalid configuration and saved values independently in the direct bootstrap', () => {
    const script = document.createElement('script');
    const original = Object.getOwnPropertyDescriptor(document, 'currentScript');
    Object.defineProperty(document, 'currentScript', { configurable: true, value: script });
    const factory = { defaults: { look: { id: 'house', tokens: { '--lr-theme-font-family-body': 'serif' } },
      density: 'touch', accent: 'ruby', contrast: 'more' } } as const;
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: 2, mode: 'dark', density: 4 }));
      for (const invalid of ['{', 'null', '[]', '"compact"']) {
        script.setAttribute('data-lr-theme-defaults', invalid);
        applyLyraThemeBootstrapForTesting(factory);
        const attrs = snapshot().attributes;
        expect([attrs['data-lr-look'], attrs['data-lr-density'], attrs['data-lr-mode'], attrs['data-lr-accent']])
          .to.deep.equal(['house', 'touch', 'dark', 'ruby']);
        expect(document.documentElement.style.getPropertyValue('--lr-theme-font-family-body')).to.equal('serif');
      }
      script.setAttribute('data-lr-theme-defaults', JSON.stringify({ density: 'compact', accent: null, motion: 'reduce' }));
      applyLyraThemeBootstrapForTesting(factory);
      const attrs = snapshot().attributes;
      expect([attrs['data-lr-look'], attrs['data-lr-density'], attrs['data-lr-mode'], attrs['data-lr-accent']])
        .to.deep.equal(['shadcn', 'compact', 'dark', 'none']);
      expect(document.documentElement.getAttribute('data-lr-motion')).to.equal('reduce');
      expect(document.documentElement.style.getPropertyValue('--lr-theme-font-family-body')).to.equal('');
    } finally {
      if (original) Object.defineProperty(document, 'currentScript', original);
      else Reflect.deleteProperty(document, 'currentScript');
    }
  });

  it('keeps unsaved defaults per profile through unavailable storage and a limited restore policy', () => {
    const root = document.documentElement;
    const get = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    const first = 'theme-test-unavailable-one';
    const second = 'theme-test-unavailable-two';
    const originalMode = root.getAttribute('data-lr-mode');
    root.setAttribute('data-lr-mode', 'dark');
    try {
      Storage.prototype.getItem = Storage.prototype.setItem = () => { throw new DOMException('Denied', 'SecurityError'); };
      const restore = ['surface', 'accent', 'shape'] as const;
      const defaults = { shape: 'square', surface: 'solid', accent: null } as const;
      expect(startLyraStyle({ storageKey: first, restore, defaults })).to.include(defaults);
      setLyraStyle({ shape: 'rounded', mode: 'light', accent: 'ruby' });
      expect(getLyraStyle()).to.include({ shape: 'rounded', mode: 'light' });
      expect(root.getAttribute('data-lr-mode')).to.equal('dark');
      expect(resetLyraStyle(['shape', 'accent'])).to.include({ shape: 'square', accent: null, mode: 'light' });
      expect(startLyraStyle({ storageKey: second, restore, defaults: { shape: 'rounded' } }))
        .to.include({ shape: 'rounded', accent: 'emerald', surface: 'glass' });
      expect(root.getAttribute('data-lr-shape')).to.equal('rounded');
    } finally {
      Storage.prototype.getItem = get;
      Storage.prototype.setItem = set;
      if (originalMode === null) root.removeAttribute('data-lr-mode'); else root.setAttribute('data-lr-mode', originalMode);
      startLyraStyle();
    }
  });

  it('uses the Glass profile for runtime, reset and portable presets while preserving an explicit factory opacity across starts', () => {
    const storageKey = 'app-glass-opacity';
    const defaults = { surfaceOpacity: 0.72 };
    const painted = () => document.documentElement.style.getPropertyValue('--lr-theme-surface-opacity');
    try {
      expect(startLyraStyle({ storageKey, defaults }).surfaceOpacity).to.equal(0.72);
      defaults.surfaceOpacity = 0.9;
      expect(painted()).to.equal('0.72');
      expect(localStorage.getItem(storageKey)).to.equal(null);
      const profilePreset = exportLyraStyle();
      expect(JSON.parse(profilePreset).surfaceOpacity).to.equal(0.72);
      setLyraStyle({ density: 'touch' });
      expect(JSON.parse(localStorage.getItem(storageKey)!)).not.to.have.property('surfaceOpacity');
      setLyraStyle({ surfaceOpacity: 0.72 });
      setLyraStyle({ density: 'compact' });
      expect(startLyraStyle({ storageKey, defaults }).surfaceOpacity).to.equal(0.72);
      setLyraStyle({ surfaceOpacity: 0.6, density: 'compact' });
      expect(JSON.parse(localStorage.getItem(storageKey)!).surfaceOpacity).to.equal(0.6);
      expect(startLyraStyle({ storageKey, defaults }).surfaceOpacity).to.equal(0.6);
      expect(painted()).to.equal('');
      expect(resetLyraStyle(['surfaceOpacity'])).to.include({ surfaceOpacity: 0.9, density: 'compact' });
      expect(JSON.parse(localStorage.getItem(storageKey)!)).not.to.have.property('surfaceOpacity');
      expect(importLyraStyle(profilePreset).surfaceOpacity).to.equal(0.72);
      expect(setLyraStyle({ surfaceOpacity: null }).surfaceOpacity).to.equal(0.9);
      setLyraStyle({ surfaceOpacity: 0 });
      expect(resetLyraStyle().surfaceOpacity).to.equal(0.9);
      expect(painted()).to.equal('0.9');
      expect(startLyraStyle({ storageKey }).surfaceOpacity).to.equal(0.6);
    } finally {
      localStorage.removeItem(storageKey);
      startLyraStyle();
    }
  });

  it('updates inherited Glass opacity across starts when storage writes fail and keeps explicit opacity until reset', () => {
    const storageKey = 'app-glass-opacity-blocked';
    const set = Storage.prototype.setItem;
    try {
      Storage.prototype.setItem = () => { throw new DOMException('Denied', 'SecurityError'); };
      startLyraStyle({ storageKey, defaults: { surfaceOpacity: 0.72 } });
      setLyraStyle({ density: 'touch' });
      expect(startLyraStyle({ storageKey, defaults: { surfaceOpacity: 0.8 } }))
        .to.include({ density: 'touch', surfaceOpacity: 0.8 });

      setLyraStyle({ surfaceOpacity: 0 });
      expect(startLyraStyle({ storageKey, defaults: { surfaceOpacity: 0.9 } }))
        .to.include({ density: 'touch', surfaceOpacity: 0 });
      expect(resetLyraStyle(['surfaceOpacity']).surfaceOpacity).to.equal(0.9);
      expect(startLyraStyle({ storageKey, defaults: { surfaceOpacity: 0.7 } }).surfaceOpacity).to.equal(0.7);
      expect(document.documentElement.style.getPropertyValue('--lr-theme-surface-opacity')).to.equal('0.7');
      expect(localStorage.getItem(storageKey)).to.equal(null);
    } finally {
      Storage.prototype.setItem = set;
      startLyraStyle();
    }
  });

  it('restore "mode" repaints only the mode and keeps host-owned axes and the app storage key', () => {
    const root = document.documentElement;
    localStorage.setItem('app-theme', storedRecord({ mode: 'dark', look: 'material', density: 'compact', accent: 'ruby', surfaceOpacity: 0.2 }));
    root.setAttribute('data-lr-look', 'host-look');
    root.setAttribute('data-lr-density', 'host-density');
    applyLyraThemeBootstrapForTesting({ storageKey: 'app-theme', restore: 'mode' });
    try {
      expect(root.getAttribute('data-lr-theme')).to.equal('dark');
      expect(root.getAttribute('data-lr-look')).to.equal('host-look');
      expect(root.getAttribute('data-lr-density')).to.equal('host-density');
      expect(root.getAttribute('data-lr-accent')).to.equal(null);
      expect(root.style.getPropertyValue('--lr-theme-surface-opacity')).to.equal('');
    } finally {
      localStorage.removeItem('app-theme');
    }
  });

  for (const run of [applyLyraThemeBootstrapForTesting, () => new Function(lyraThemeBootstrap)()]) {
    it('restores a custom look named constructor with fallback reference colors', () => {
      localStorage.setItem(KEY, JSON.stringify({ version: 2, look: 'constructor', mode: 'dark', accent: null }));
      run();
      expect(document.documentElement.getAttribute('data-lr-look')).to.equal('constructor');
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
      expect(document.documentElement.getAttribute('data-lr-accent')).to.equal('none');
    });
  }

  it('shares its output with the factory entry point', () => {
    expect(createLyraThemeBootstrap()).to.equal(lyraThemeBootstrap);
  });

  for (const [label, run] of [['direct', applyLyraThemeBootstrapForTesting], ['serialized', () => new Function(lyraThemeBootstrap)()]] as const) {
    it(`falls back to light system mode and preserves other axes when matchMedia is unavailable (${label})`, () => {
      const descriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
      localStorage.setItem(KEY, JSON.stringify({ version: 2, mode: 'system', look: 'material', density: 'compact', accent: null }));
      Object.defineProperty(window, 'matchMedia', { configurable: true, value: undefined });
      try {
        expect(() => run()).to.not.throw();
        const { attributes } = snapshot();
        expect(attributes['data-lr-mode']).to.equal('system');
        expect(attributes['data-lr-theme']).to.equal('light');
        expect(attributes['data-theme']).to.equal('light');
        expect(attributes['data-lr-look']).to.equal('material');
        expect(attributes['data-lr-density']).to.equal('compact');
        expect(attributes['data-lr-accent']).to.equal('none');
      } finally {
        if (descriptor) Object.defineProperty(window, 'matchMedia', descriptor);
        else Reflect.deleteProperty(window, 'matchMedia');
      }
    });
  }

  it('never paints host-owned look or accent inline tokens or data-lr-theme-scope under partial restore', () => {
    const root = document.documentElement;
    clearRoot();
    new Function(createLyraThemeBootstrap({
      restore: ['look'],
      defaults: { accent: '#e63950' },
    }))();
    expect(root.getAttribute('data-lr-look')).to.equal('shadcn');
    expect(root.getAttribute('data-lr-accent')).to.equal(null);
    expect(root.getAttribute('data-lr-theme-scope')).to.equal(null);
    expect(root.style.getPropertyValue('--lr-theme-accent')).to.equal('');
    expect(root.style.getPropertyValue('--_lr-al-color-brand-fill-loud')).to.equal('');

    clearRoot();
    const customLook = defineLyraLook({
      id: 'custom-host-look',
      tokens: { '--lr-theme-color-surface-default': '#f5f0e6', '--lr-theme-font-family-body': 'serif' },
    });
    new Function(createLyraThemeBootstrap({
      restore: ['accent'],
      defaults: { look: customLook, accent: null },
    }))();
    expect(root.getAttribute('data-lr-look')).to.equal(null);
    expect(root.getAttribute('data-lr-theme-scope')).to.equal(null);
    expect(root.style.getPropertyValue('--_lr-ll-color-surface-default')).to.equal('');
    expect(root.style.getPropertyValue('--lr-theme-font-family-body')).to.equal('');

    clearRoot();
    new Function(createLyraThemeBootstrap({
      restore: ['mode'],
      defaults: { mode: 'unset', look: customLook },
    }))();
    expect(root.getAttribute('data-lr-theme-scope')).to.equal(null);
    expect(root.style.getPropertyValue('--lr-theme-font-family-body')).to.equal('');
  });

  it('clears temporary pre-paint surface tokens and upgrades slotted mode tokens once theme.css loads', async () => {
    const themeHref = new URL('../theme.css', import.meta.url).href;
    const key = 'lyra-bootstrap-reconcile-test';
    const scriptBody = createLyraThemeBootstrap({ storageKey: key });
    const record = JSON.stringify({
      version: 2,
      mode: 'dark',
      treatment: 'glass',
      accent: { brand: { light: '#2563eb', dark: '#f59e0b' } },
      overrides: { '--lr-theme-color-surface-default': { light: '#f4f4f5', dark: '#111827' } },
    });
    localStorage.setItem(key, record);
    const frame = document.createElement('iframe');
    try {
      const loaded = new Promise<void>((resolve, reject) => {
        frame.addEventListener('load', () => resolve(), { once: true });
        frame.addEventListener('error', () => reject(new Error('Bootstrap iframe failed to load')), { once: true });
      });
      // Bootstrap runs in <head> BEFORE <link rel="stylesheet" href="theme.css">, matching SSR/MPA order.
      frame.srcdoc = [
        '<!doctype html>',
        '<html style="--lr-theme-font-family-body: Georgia">',
        '<head>',
        `<script>${scriptBody}</script>`,
        `<link rel="stylesheet" href="${themeHref}">`,
        '</head>',
        '<body><div class="lr-surface-chrome" id="chrome">Chrome</div></body>',
        '</html>',
      ].join('');
      document.body.append(frame);
      await loaded;
      const doc = frame.contentDocument!;
      const view = frame.contentWindow!;
      const root = doc.documentElement;
      expect(view.getComputedStyle(root).getPropertyValue('--_lr-style-resolver').trim()).to.equal('1');
      // Temporary inline --_lr-surface-* material fallbacks were cleared once theme.css loaded.
      for (const prop of ['--_lr-surface-enabled', '--_lr-surface-content', '--_lr-surface-isolation', '--_lr-surface-root-filter', '--_lr-glass-blocker']) {
        expect(root.style.getPropertyValue(prop), `${prop} cleared`).to.equal('');
      }
      // Author-owned inline property written before bootstrap is untouched.
      expect(root.style.getPropertyValue('--lr-theme-font-family-body')).to.equal('Georgia');
      // Switching surface and mode via attributes works without invoking startLyraStyle() or setLyraStyle().
      const chrome = doc.getElementById('chrome')!;
      expect(view.getComputedStyle(chrome, '::before').content).to.not.equal('none');
      root.setAttribute('data-lr-surface', 'solid');
      expect(view.getComputedStyle(chrome, '::before').content).to.equal('none');
      expect(view.getComputedStyle(root).getPropertyValue('--lr-theme-color-surface-default').trim()).to.equal('#111827');
      root.setAttribute('data-lr-mode', 'light');
      root.setAttribute('data-lr-theme', 'light');
      expect(view.getComputedStyle(root).getPropertyValue('--lr-theme-color-surface-default').trim()).to.equal('#f4f4f5');
      expect(view.getComputedStyle(root).getPropertyValue('--lr-theme-color-brand-fill-loud').trim()).to.not.equal('');
    } finally {
      localStorage.removeItem(key);
      frame.remove();
    }
  });

  it('reconciles direct bootstrap pre-paint fallbacks when theme.css arrives on load', () => {
    const root = document.documentElement;
    document.adoptedStyleSheets = [];
    root.style.setProperty('--_lr-surface-enabled', '0');
    localStorage.setItem(KEY, JSON.stringify({
      version: 2,
      mode: 'dark',
      treatment: 'glass',
      overrides: { '--lr-theme-color-surface-default': { light: '#f4f4f5', dark: '#111827' } },
    }));
    applyLyraThemeBootstrapForTesting();
    expect(root.style.getPropertyValue('--_lr-surface-enabled')).to.equal('1');
    expect(root.style.getPropertyValue('--lr-theme-color-surface-default')).to.equal('#111827');
    // Before theme.css is present, DOMContentLoaded leaves fallbacks intact.
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(root.style.getPropertyValue('--_lr-surface-enabled')).to.equal('1');
    // Once theme.css arrives and load fires, surface fallbacks restore/clear and slotted inputs upgrade.
    document.adoptedStyleSheets = [...previousSheets, ...sheets];
    window.dispatchEvent(new Event('load'));
    expect(root.style.getPropertyValue('--_lr-surface-enabled')).to.equal('0');
    expect(root.style.getPropertyValue('--_lr-surface-content')).to.equal('');
    expect(root.style.getPropertyValue('--lr-theme-color-surface-default')).to.include('var(--_lr-dark-on');
    // Subsequent events are idempotent no-ops.
    window.dispatchEvent(new Event('load'));
    expect(root.style.getPropertyValue('--_lr-surface-enabled')).to.equal('0');
    root.style.removeProperty('--_lr-surface-enabled');
  });

  it('hands its inline values over to a runtime that starts before theme.css', () => {
    const root = document.documentElement;
    const input = '--lr-theme-color-surface-default';
    for (const run of [applyLyraThemeBootstrapForTesting, () => new Function(lyraThemeBootstrap)()]) {
      clearRoot();
      document.adoptedStyleSheets = [];
      localStorage.setItem(KEY, JSON.stringify({ version: 2, mode: 'dark', overrides: { [input]: { light: '#f4f4f5', dark: '#111827' } } }));
      run();
      startLyraStyle();
      expect(root.style.getPropertyValue(input)).to.equal('#111827');
      document.adoptedStyleSheets = [...previousSheets, ...sheets];
      window.dispatchEvent(new Event('load'));
      expect(root.style.getPropertyValue(input)).to.include('var(--_lr-dark-on');
      setLyraStyle({ overrides: null });
      expect(root.style.getPropertyValue(input)).to.equal('');
    }
  });

  it('keeps a per-mode spacing right when only the mode attribute changes', () => {
    const root = document.documentElement;
    const read = () => getComputedStyle(root).getPropertyValue('--lr-theme-space-m').trim();
    const flip = (mode: string) => { root.setAttribute('data-lr-mode', mode); root.setAttribute('data-lr-theme', mode); return read(); };
    for (const [pair, dark, light] of [
      [{ light: '10px', dark: '20px' }, '20px', '10px'], [{ light: '10px' }, '10px', '10px'], [{ dark: '20px' }, '20px', '20px'],
    ] as const) {
      const choices: LyraStyleChoices = { mode: 'dark', density: 'comfortable', overrides: { '--lr-theme-space-m': pair } };
      const record = storedRecord(choices);
      for (const run of [() => { setLyraStyle(choices); }, applyLyraThemeBootstrapForTesting, () => new Function(lyraThemeBootstrap)()]) {
        clearRoot();
        localStorage.setItem(KEY, record);
        run();
        const px = (value: string) => { const probe = document.createElement('i'); probe.style.cssText = `position:absolute;width:${value}`; document.body.append(probe); const { width } = getComputedStyle(probe); probe.remove(); return width; };
        expect([px(read()), px(flip('light')), px(flip('dark'))]).to.deep.equal([dark, light, dark]);
      }
    }
  });

  const bootstraps = [applyLyraThemeBootstrapForTesting, () => new Function(lyraThemeBootstrap)()];
  const space = '--lr-theme-space-m';
  const onRoot = (name: string) => document.documentElement.style.getPropertyValue(name);
  const start = (record: object, run: () => void) => {
    clearRoot();
    document.adoptedStyleSheets = [];
    localStorage.setItem(KEY, JSON.stringify({ version: 2, ...record }));
    run();
  };
  const arrive = (target: EventTarget, type: string) => {
    document.adoptedStyleSheets = [...previousSheets, ...sheets];
    target.dispatchEvent(new Event(type));
  };

  it('keeps plain values without a mode when theme.css arrives after the bootstrap', () => {
    // The runtime starts before any stylesheet is there.
    expectDevWarning('lyra-style:resolver');
    expectDevWarning('lyra-style:--_lr-density-installed:1');
    const text = '--lr-theme-color-text-normal';
    const record = { mode: 'unset', density: 'compact', overrides: { [text]: '#aaaaaa', [space]: '16px' } };
    const read = () => [text, space].map(name => getComputedStyle(document.documentElement).getPropertyValue(name).trim());
    for (const run of bootstraps) {
      for (const runtime of [false, true]) {
        for (const [target, type] of [[document, 'DOMContentLoaded'], [window, 'load']] as const) {
          start(record, run);
          if (runtime) startLyraStyle();
          expect(read(), 'before load').to.deep.equal(['#aaaaaa', '16px']);
          arrive(target, type);
          expect(read(), `after ${type}, runtime ${runtime}`).to.deep.equal(['#aaaaaa', '16px']);
        }
      }
    }
  });

  it('follows a mode that the runtime set or cleared before theme.css arrived', () => {
    for (const run of bootstraps) {
      for (const [from, to] of [['unset', 'dark'], ['dark', 'unset']] as const) {
        start({ mode: from, overrides: { [space]: '16px' } }, run);
        startLyraStyle();
        setLyraStyle({ mode: to });
        arrive(window, 'load');
        expect(onRoot(space).includes('var('), `${from} to ${to}`).to.equal(to === 'dark');
      }
    }
  });

  it('paints a pair with one branch in both modes before theme.css arrives', () => {
    for (const run of [...bootstraps, () => { startLyraStyle(); }]) {
      for (const mode of ['light', 'dark']) {
        for (const pair of [{ light: '10px' }, { dark: '10px' }]) {
          start({ mode, density: 'comfortable', overrides: { [space]: pair } }, run);
          expect(onRoot(space), `${mode} ${JSON.stringify(pair)}`).to.equal('10px');
        }
        start({ mode, overrides: { [space]: { light: '10px', dark: '20px' } } }, run);
        expect(onRoot(space), mode).to.equal(mode === 'light' ? '10px' : '20px');
      }
      start({ mode: 'unset', overrides: { [space]: { light: '10px' } } }, run);
      expect(onRoot(space), 'without a mode').to.equal('');
    }
  });
});
