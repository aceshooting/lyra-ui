import { expect } from '@open-wc/testing';
import {
  createLyraThemeBootstrap,
  getLyraStyle,
  exportLyraStyle,
  importLyraStyle,
  lyraThemeBootstrap,
  setLyraStyle,
  resetLyraStyle,
  startLyraStyle,
  type LyraStyleChangeDetail,
  type LyraStyleRestore,
} from './theme.js';
import {
  setStyleForTest,
  STORAGE_KEY,
  BRAND_RAMP_PROPERTIES,
  ALL_RAMP_PROPERTIES,
  ownershipList,
  deleteOwnershipList,
  appliedThemeValue,
  inlineThemeProperties,
} from '../../test/theme-fixtures.js';

let originalSheets: CSSStyleSheet[] = [];

let themeSheet: CSSStyleSheet;

before(async () => {
  originalSheets = [...document.adoptedStyleSheets];
  const response = await fetch(new URL('../theme.css', import.meta.url));
  if (!response.ok) throw new Error('Missing theme stylesheet fixture');
  themeSheet = new CSSStyleSheet();
  themeSheet.replaceSync(await response.text());
});

beforeEach(() => { document.adoptedStyleSheets = [...originalSheets, themeSheet]; });

afterEach(() => { document.adoptedStyleSheets = originalSheets; });

function resetRoot(): void {
  // Restore the resolver before runtime cleanup, including after startup fixtures remove it.
  document.adoptedStyleSheets = [...originalSheets, themeSheet];
  // This also detaches a live prefers-color-scheme listener installed by mode="auto".
  setStyleForTest({ mode: 'unset', accent: null, surface: null, tokens: null });
  localStorage.removeItem(STORAGE_KEY);
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-lr-theme');
  document.documentElement.style.removeProperty('--lr-theme-accent');
  for (const property of ALL_RAMP_PROPERTIES) {
    document.documentElement.style.removeProperty(property);
  }
  for (const property of ownershipList()) document.documentElement.style.removeProperty(property);
  deleteOwnershipList();
  // A bootstrap test can leave names no runtime apply has since owned.
  for (const property of Object.keys(inlineThemeProperties())) {
    document.documentElement.style.removeProperty(property);
  }
}

describe('startLyraStyle', () => {
  type ModeListener = (event: MediaQueryListEvent) => void;
  let originalMatchMedia: typeof window.matchMedia;
  let originalSetItem: typeof Storage.prototype.setItem;
  let originalRemoveItem: typeof Storage.prototype.removeItem;
  let originalClear: typeof Storage.prototype.clear;
  let listeners: Set<ModeListener>;
  let matches: boolean;
  let writes: string[];

  beforeEach(() => {
    originalMatchMedia = window.matchMedia;
    originalSetItem = Storage.prototype.setItem;
    originalRemoveItem = Storage.prototype.removeItem;
    originalClear = Storage.prototype.clear;
    listeners = new Set();
    matches = true;
    writes = [];
    const media = {
      get matches() { return matches; },
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addEventListener: (_type: string, listener: ModeListener) => listeners.add(listener),
      removeEventListener: (_type: string, listener: ModeListener) => listeners.delete(listener),
      addListener: (listener: ModeListener) => listeners.add(listener),
      removeListener: (listener: ModeListener) => listeners.delete(listener),
      dispatchEvent: () => true,
    } as MediaQueryList;
    window.matchMedia = (() => media) as typeof window.matchMedia;
  });

  /** Record every storage mutation from here on; reads stay real. */
  function watchStorageWrites(): void {
    Storage.prototype.setItem = function setItem(this: Storage, key: string, value: string) {
      writes.push(`set:${key}`);
      originalSetItem.call(this, key, value);
    };
    Storage.prototype.removeItem = function removeItem(this: Storage, key: string) {
      writes.push(`remove:${key}`);
      originalRemoveItem.call(this, key);
    };
    Storage.prototype.clear = function clear(this: Storage) {
      writes.push('clear');
      originalClear.call(this);
    };
  }

  function flip(next: boolean): void {
    matches = next;
    for (const listener of [...listeners]) listener({ matches } as MediaQueryListEvent);
  }

  afterEach(() => {
    Storage.prototype.setItem = originalSetItem;
    Storage.prototype.removeItem = originalRemoveItem;
    Storage.prototype.clear = originalClear;
    resetRoot();
    window.matchMedia = originalMatchMedia;
  });

  it('uses the bootstrap storage key for reads, updates and resets until the next start', () => {
    const key = 'theme-test-profile';
    const original = localStorage.getItem(key);
    const defaultRecord = JSON.stringify({ version: 2, mode: 'system' });
    try {
      localStorage.setItem(STORAGE_KEY, defaultRecord);
      localStorage.setItem(key, JSON.stringify({ version: 2, mode: 'dark' }));
      new Function(createLyraThemeBootstrap({ storageKey: key }))();
      expect(document.documentElement.getAttribute('data-lr-mode')).to.equal('dark');
      watchStorageWrites();
      expect(startLyraStyle({ storageKey: key }).mode).to.equal('dark');
      expect(writes).to.deep.equal([]);
      setLyraStyle({ mode: 'light' });
      expect(getLyraStyle().mode).to.equal('light');
      expect(JSON.parse(localStorage.getItem(key)!).mode).to.equal('light');
      resetLyraStyle(['mode']);
      expect(JSON.parse(localStorage.getItem(key)!).mode).to.equal('system');
      expect(localStorage.getItem(STORAGE_KEY)).to.equal(defaultRecord);
      localStorage.removeItem(key);
      expect(getLyraStyle().mode).to.equal('system');
      startLyraStyle();
      setLyraStyle({ mode: 'dark' });
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).mode).to.equal('dark');
      expect(localStorage.getItem(key)).to.equal(null);
    } finally {
      startLyraStyle();
      if (original === null) localStorage.removeItem(key);
      else localStorage.setItem(key, original);
    }
  });

  it('restores saved axes over host defaults before paint and at runtime, then resets selected axes', async () => {
    const response = await fetch(new URL('../density.css', import.meta.url));
    if (!response.ok) throw new Error('Missing density stylesheet fixture');
    const densitySheet = new CSSStyleSheet();
    densitySheet.replaceSync(await response.text());
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, densitySheet];
    const defaults = { look: 'shadcn', surface: 'solid', density: 'compact', mode: 'light', accent: null } as const;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, mode: 'dark', density: 'unknown' }));
    try {
      watchStorageWrites();
      new Function(createLyraThemeBootstrap({ defaults }))();
      const root = document.documentElement;
      const attributes = () => ['look', 'surface', 'density', 'mode', 'accent'].map(axis => root.getAttribute('data-lr-' + axis));
      expect(attributes()).to.deep.equal(['shadcn', 'solid', 'compact', 'dark', 'none']);
      const style = startLyraStyle({ defaults });
      expect(attributes()).to.deep.equal(['shadcn', 'solid', 'compact', 'dark', 'none']);
      expect(style.accent).to.equal(null);
      expect(writes).to.deep.equal([]);
      setLyraStyle({ density: 'touch' });
      expect(resetLyraStyle(['mode']).mode).to.equal('light');
      expect(getLyraStyle().density).to.equal('touch');
      expect(resetLyraStyle().density).to.equal('compact');
    } finally {
      localStorage.removeItem(STORAGE_KEY);
      startLyraStyle();
    }
  });

  it('round-trips optional axes as one validated preset and leaves historical profiles sparse', () => {
    const key = 'lyra-test-optional-profile';
    const original = localStorage.getItem(key);
    const root = document.documentElement;
    const language = root.lang;
    try {
      localStorage.removeItem(key);
      expect(startLyraStyle({ storageKey: key }).shape).to.equal(undefined);
      const old = JSON.parse(exportLyraStyle());
      expect(old).not.to.have.property('shape');
      root.lang = 'ja';
      setLyraStyle({ shape: 'square', elevation: 'flat', typography: 'automatic', chartPalette: 'material', contrast: 'more', motion: 'reduce' });
      const json = exportLyraStyle();
      const saved = JSON.parse(json);
      expect(saved.typography).to.equal('automatic');
      expect(root.getAttribute('data-lr-motion')).to.equal('reduce');
      expect(getComputedStyle(root).getPropertyValue('--lr-theme-font-family-body')).to.contain('Noto Sans JP');
      root.lang = 'ko';
      expect(getComputedStyle(root).getPropertyValue('--lr-theme-font-family-body')).to.contain('Noto Sans KR');
      expect(getComputedStyle(root).getPropertyValue('--lr-theme-border-radius-button').trim()).to.equal('0px');
      expect(getComputedStyle(root).getPropertyValue('--lr-theme-shadow-m').trim()).to.equal('none');
      resetLyraStyle(['shape', 'motion']);
      expect(root.hasAttribute('data-lr-shape')).to.equal(false);
      expect(getLyraStyle().motion).to.equal(undefined);
      expect(importLyraStyle(json).chartPalette).to.equal('material');
      for (const bad of [JSON.stringify({ ...saved, motion: 'force' }), JSON.stringify({ ...saved, version: 3 }), 'x'.repeat(2097153)]) {
        expect(() => importLyraStyle(bad)).to.throw();
        expect(exportLyraStyle()).to.equal(json);
      }
      expect(importLyraStyle(JSON.stringify(old)).elevation).to.equal(undefined);
    } finally {
      root.lang = language;
      startLyraStyle();
      if (original === null) localStorage.removeItem(key);
      else localStorage.setItem(key, original);
    }
  });

  it('adopts the default System style and follows the OS without creating a saved record', () => {
    resetRoot();
    watchStorageWrites();
    const style = startLyraStyle();
    expect(writes).to.deep.equal([]);
    expect(localStorage.getItem(STORAGE_KEY)).to.equal(null);
    expect(style.mode).to.equal('system');
    expect(style.resolvedMode).to.equal('dark');
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
    expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
    expect(listeners.size).to.equal(1);

    flip(false);
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('light');
    expect(document.documentElement.getAttribute('data-theme')).to.equal('light');
    expect(writes, 'an OS flip after a start never writes').to.deep.equal([]);
    expect(localStorage.getItem(STORAGE_KEY)).to.equal(null);
  });

  it('adopts the saved style byte-for-byte and attaches no listener for an explicit mode', () => {
    const saved = JSON.stringify({ mode: 'dark', accent: '#e63950' });
    localStorage.setItem(STORAGE_KEY, saved);
    watchStorageWrites();
    const style = startLyraStyle();
    expect(writes).to.deep.equal([]);
    expect(localStorage.getItem(STORAGE_KEY)).to.equal(saved);
    expect(style.mode).to.equal('dark');
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
    expect(appliedThemeValue('--lr-theme-accent')).to.equal('#e63950');
    expect(listeners.size).to.equal(0);
  });

  it('leaves a legacy v1 record unmigrated in storage while applying it', () => {
    const saved = JSON.stringify({ mode: 'auto', accent: null });
    localStorage.setItem(STORAGE_KEY, saved);
    watchStorageWrites();
    expect(startLyraStyle().mode).to.equal('system');
    expect(writes).to.deep.equal([]);
    expect(localStorage.getItem(STORAGE_KEY)).to.equal(saved);
    expect(listeners.size).to.equal(1);
  });

  it('is idempotent, emits no lr-style-change itself, and emits resolvedMode on an OS flip', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, mode: 'system', accent: null }));
    watchStorageWrites();
    const events: LyraStyleChangeDetail[] = [];
    const record = (event: Event): void => { events.push((event as CustomEvent<LyraStyleChangeDetail>).detail); };
    window.addEventListener('lr-style-change', record);
    try {
      startLyraStyle();
      startLyraStyle();
      expect(listeners.size, 'repeated starts never stack listeners').to.equal(1);
      expect(events).to.deep.equal([]);
      flip(false);
      expect(events.map(detail => [...detail.changed])).to.deep.equal([['resolvedMode']]);
      expect(events[0]!.style.resolvedMode).to.equal('light');
      expect(writes).to.deep.equal([]);
    } finally {
      window.removeEventListener('lr-style-change', record);
    }
  });

  it('hands the listener over to setLyraStyle, which detaches it when leaving System', () => {
    resetRoot();
    startLyraStyle();
    expect(listeners.size).to.equal(1);
    setLyraStyle({ mode: 'system' });
    expect(listeners.size, 'a write after a start reuses the same listener').to.equal(1);
    setLyraStyle({ mode: 'light' });
    expect(listeners.size).to.equal(0);
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('light');
  });

  it('continues the bootstrap: same root attributes, then a live listener, still without writes', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, mode: 'system', accent: null }));
    new Function(lyraThemeBootstrap)();
    const bootstrapped = document.documentElement.getAttribute('data-lr-theme');
    expect(bootstrapped).to.equal('dark');
    watchStorageWrites();
    startLyraStyle();
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal(bootstrapped);
    flip(false);
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('light');
    expect(writes).to.deep.equal([]);
  });

  describe('with a restore policy', () => {
    // Saved choices need no optional stylesheet, so whole-profile applies stay warning-free. Host
    // values differ from the runtime's defaults, which earlier tests leave runtime-owned.
    const host = { 'data-lr-look': 'lyra', 'data-lr-surface': 'solid', 'data-lr-density': 'compact' };
    const profile = { version: 2, mode: 'dark', look: 'shadcn', treatment: 'glass', density: 'comfortable', accent: '#4f8ff7',
      overrides: { '--lr-theme-radius': '9px' } };

    function expectHostAxes(): void {
      for (const [name, value] of Object.entries(host)) expect(document.documentElement.getAttribute(name), name).to.equal(value);
    }

    beforeEach(() => {
      resetRoot();
      for (const [name, value] of Object.entries(host)) document.documentElement.setAttribute(name, value);
    });

    afterEach(() => {
      // An unset start restores the whole-profile policy for the remaining tests.
      startLyraStyle();
      for (const name of [...Object.keys(host), 'data-lr-mode']) document.documentElement.removeAttribute(name);
    });

    it('restores only the listed axes and keeps later runtime applies off host-owned axes', () => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
      watchStorageWrites();
      const style = startLyraStyle({ restore: ['mode', 'accent'] });
      expect(writes).to.deep.equal([]);
      expect(style.look, 'the snapshot still reports the saved profile').to.equal('shadcn');
      expectHostAxes();
      expect(document.documentElement.getAttribute('data-lr-accent')).to.equal('custom');
      expect(appliedThemeValue('--lr-theme-accent')).to.equal('#4f8ff7');
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
      expect(document.documentElement.style.getPropertyValue('--lr-theme-radius'), 'look overrides are host-owned').to.equal('');

      setLyraStyle({ look: 'shadcn', surface: 'glass', density: 'comfortable', accent: '#e63950', overrides: { '--lr-theme-radius': '3px' } });
      expectHostAxes();
      expect(document.documentElement.style.getPropertyValue('--lr-theme-radius')).to.equal('');
      expect(document.documentElement.getAttribute('data-lr-accent')).to.equal('custom');
      expect(appliedThemeValue('--lr-theme-accent')).to.equal('#e63950');
      expect(getLyraStyle().overrides, 'storage keeps the whole profile').to.deep.equal({ '--lr-theme-radius': '3px' });
    });

    it('leaves a host-owned mode alone and follows it for restored paint', () => {
      document.documentElement.setAttribute('data-lr-mode', 'light');
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, mode: 'dark', accent: '#e63950' }));
      watchStorageWrites();
      startLyraStyle({ restore: 'accent' });
      expect(writes).to.deep.equal([]);
      expect(document.documentElement.getAttribute('data-lr-mode')).to.equal('light');
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal(null);
      expect(document.documentElement.getAttribute('data-theme')).to.equal(null);
      expect(listeners.size, 'a fixed host mode needs no system listener').to.equal(0);
      expect(document.documentElement.getAttribute('data-lr-accent')).to.equal('custom');
      expect(appliedThemeValue('--lr-theme-accent')).to.equal('#e63950');
      expectHostAxes();
    });

    it('writes nothing for host-owned axes on a clean profile', () => {
      watchStorageWrites();
      startLyraStyle({ restore: ['density'] });
      expect(writes).to.deep.equal([]);
      expect(localStorage.getItem(STORAGE_KEY)).to.equal(null);
      expect(document.documentElement.getAttribute('data-lr-look')).to.equal('lyra');
      expect(document.documentElement.getAttribute('data-lr-surface')).to.equal('solid');
      expect(document.documentElement.getAttribute('data-lr-density')).to.equal('comfortable');
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal(null);
      expect(document.documentElement.hasAttribute('data-lr-accent')).to.equal(false);
    });

    it('ignores unknown axes and treats a policy without a known axis as the whole profile', () => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
      startLyraStyle({ restore: ['look', 'bogus'] as unknown as LyraStyleRestore });
      expect(document.documentElement.getAttribute('data-lr-look')).to.equal('shadcn');
      expect(document.documentElement.getAttribute('data-lr-surface')).to.equal('solid');
      startLyraStyle({ restore: ['bogus'] as unknown as LyraStyleRestore });
      expect(document.documentElement.getAttribute('data-lr-surface')).to.equal('glass');
      expect(document.documentElement.getAttribute('data-lr-density')).to.equal('comfortable');
    });
  });

  it('applies the last applied style when storage cannot be read', () => {
    setLyraStyle({ mode: 'system', accent: null });
    const originalGetItem = Storage.prototype.getItem;
    Storage.prototype.getItem = () => { throw new Error('unavailable'); };
    watchStorageWrites();
    try {
      let style: ReturnType<typeof startLyraStyle> | undefined;
      expect(() => { style = startLyraStyle(); }).to.not.throw();
      expect(style?.mode).to.equal('system');
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
      expect(listeners.size).to.equal(1);
      expect(writes).to.deep.equal([]);
    } finally {
      Storage.prototype.getItem = originalGetItem;
    }
  });
});

describe('lyraThemeBootstrap', () => {
  const customStorageKey = 'application-theme';

  const hostileStorageKey = '</script><script>globalThis.compromised=true</script>\u2028\u2029';

  afterEach(() => {
    resetRoot();
    localStorage.removeItem(customStorageKey);
    localStorage.removeItem(hostileStorageKey);
  });

  it('is a non-empty string containing no import statements (safe to inline in a <script> tag)', async () => {
    const { lyraThemeBootstrap: bootstrap } = await import('./theme.js');
    expect(bootstrap).to.be.a('string').with.length.greaterThan(0);
    expect(bootstrap).to.not.match(/\bimport\b/);
  });

  it('applies the persisted mode and accent when executed', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'dark', accent: '#e63950' }));
    new Function(lyraThemeBootstrap)();
    expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
    expect(appliedThemeValue('--lr-theme-accent')).to.equal('#e63950');
  });

  it('applies the same complete ramp as the production runtime', () => {
    const record = { mode: 'dark', accent: '#e63950' } as const;
    setStyleForTest(record);
    const expected = Object.fromEntries(
      ['--lr-theme-accent', ...BRAND_RAMP_PROPERTIES].map((property) => [
        property,
        appliedThemeValue(property),
      ]),
    );
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-lr-theme');
    for (const property of Object.keys(expected)) {
      document.documentElement.style.removeProperty(property);
    }

    new Function(lyraThemeBootstrap)();

    const actual = Object.fromEntries(
      Object.keys(expected).map((property) => [
        property,
        appliedThemeValue(property),
      ]),
    );
    expect(actual).to.deep.equal(expected);
  });

  it('applies the same complete multi-role ramp, with a supplied surface, as the production runtime -- zero drift between the two derivations', () => {
    const record = {
      mode: 'dark',
      accent: { brand: '#e63950', danger: '#c81e3a', success: '#1f9d55' },
      surface: '#101418',
    } as const;
    setStyleForTest(record);
    const expected = Object.fromEntries(
      ['--lr-theme-accent', ...ALL_RAMP_PROPERTIES].map((property) => [
        property,
        appliedThemeValue(property),
      ]),
    );
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-lr-theme');
    for (const property of Object.keys(expected)) {
      document.documentElement.style.removeProperty(property);
    }

    new Function(lyraThemeBootstrap)();

    const actual = Object.fromEntries(
      Object.keys(expected).map((property) => [
        property,
        appliedThemeValue(property),
      ]),
    );
    expect(actual).to.deep.equal(expected);
    // Guard against a vacuous pass where both sides agree only because neither wrote anything.
    expect(expected['--lr-theme-color-danger-fill-loud']).to.not.equal('');
    expect(expected['--lr-theme-color-success-fill-loud']).to.not.equal('');
    expect(expected['--lr-theme-accent']).to.equal('#e63950');
  });

  it('resolves the same per-mode { light, dark } accent branch as the production runtime, for both modes -- zero drift', () => {
    const record = {
      accent: { brand: { light: '#2563eb', dark: '#f59e0b' } },
    } as const;

    const capture = (mode: 'light' | 'dark') => {
      setStyleForTest({ mode, ...record });
      const snapshot = Object.fromEntries(
        ['--lr-theme-accent', ...BRAND_RAMP_PROPERTIES].map((property) => [
          property,
          appliedThemeValue(property),
        ]),
      );
      document.documentElement.removeAttribute('data-theme');
      document.documentElement.removeAttribute('data-lr-theme');
      for (const property of Object.keys(snapshot)) {
        document.documentElement.style.removeProperty(property);
      }
      return snapshot;
    };

    const expectedLight = capture('light');
    new Function(lyraThemeBootstrap)();
    const actualLight = Object.fromEntries(
      Object.keys(expectedLight).map((property) => [
        property,
        appliedThemeValue(property),
      ]),
    );
    expect(actualLight).to.deep.equal(expectedLight);
    expect(expectedLight['--lr-theme-accent']).to.equal('#2563eb');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-lr-theme');
    for (const property of Object.keys(expectedLight)) {
      document.documentElement.style.removeProperty(property);
    }

    const expectedDark = capture('dark');
    new Function(lyraThemeBootstrap)();
    const actualDark = Object.fromEntries(
      Object.keys(expectedDark).map((property) => [
        property,
        appliedThemeValue(property),
      ]),
    );
    expect(actualDark).to.deep.equal(expectedDark);
    expect(expectedDark['--lr-theme-accent']).to.equal('#f59e0b');
    // The two modes must genuinely disagree -- otherwise this would vacuously pass even if the
    // bootstrap ignored the per-mode branch entirely and always painted the same one.
    expect(expectedLight['--lr-theme-color-brand-fill-loud']).to.not.equal(
      expectedDark['--lr-theme-color-brand-fill-loud'],
    );
  });

  it('creates a no-flash bootstrap for an application-owned storage key', () => {
    localStorage.setItem(
      customStorageKey,
      JSON.stringify({ mode: 'dark', accent: '#4f8ff7' }),
    );

    new Function(createLyraThemeBootstrap({ storageKey: customStorageKey }))();

    expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
    expect(appliedThemeValue('--lr-theme-accent')).to.equal(
      '#4f8ff7',
    );
  });

  it('escapes an application-owned key for literal inline-script safety', () => {
    localStorage.setItem(hostileStorageKey, JSON.stringify({ mode: 'dark', accent: null }));
    const bootstrap = createLyraThemeBootstrap({ storageKey: hostileStorageKey });

    expect(bootstrap).to.not.match(/<\/script/i);
    expect(bootstrap).to.not.include('\u2028');
    expect(bootstrap).to.not.include('\u2029');
    expect(() => new Function(bootstrap)()).to.not.throw();
    expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
  });

  it('keeps lyraThemeBootstrap as the default-key factory output', () => {
    expect(createLyraThemeBootstrap()).to.equal(lyraThemeBootstrap);
  });

  it('applies the runtime auto default when storage is empty or malformed', () => {
    const expected = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    for (const raw of [null, '{not json', 'null']) {
      if (raw === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, raw);
      document.documentElement.removeAttribute('data-theme');
      document.documentElement.removeAttribute('data-lr-theme');

      expect(() => new Function(lyraThemeBootstrap)()).to.not.throw();
      expect(document.documentElement.getAttribute('data-theme')).to.equal(expected);
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal(expected);
    }
  });

  it('paints the built-in profile when bootstrap storage access is blocked', () => {
    const originalGetItem = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new DOMException('Storage is unavailable', 'SecurityError');
    };
    document.documentElement.setAttribute('data-theme', 'application');
    document.documentElement.setAttribute('data-lr-theme', 'application');
    try {
      expect(() => new Function(lyraThemeBootstrap)()).to.not.throw();
      const resolved = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      expect(document.documentElement.getAttribute('data-theme')).to.equal(resolved);
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal(resolved);
      expect(document.documentElement.getAttribute('data-lr-look')).to.equal('shadcn');
      expect(document.documentElement.getAttribute('data-lr-surface')).to.equal('glass');
      expect(document.documentElement.getAttribute('data-lr-accent')).to.equal('emerald');
    } finally {
      Storage.prototype.getItem = originalGetItem;
    }
  });

  it('resolves stored auto from the OS and reserves unset for removing an override', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'auto', accent: null }));
    new Function(lyraThemeBootstrap)();
    const expected = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    expect(document.documentElement.getAttribute('data-theme')).to.equal(expected);
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal(expected);

    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'dark', accent: null }));
    new Function(lyraThemeBootstrap)();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'unset', accent: null }));
    new Function(lyraThemeBootstrap)();
    expect(document.documentElement.getAttribute('data-theme')).to.equal(null);
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal(null);
  });

  it('uses the runtime auto default when a stored record omits or corrupts mode', () => {
    for (const record of [
      { accent: '#4f8ff7' },
      { mode: 'sepia', accent: '#4f8ff7' },
    ]) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
      new Function(lyraThemeBootstrap)();
      const expected = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      expect(document.documentElement.getAttribute('data-theme')).to.equal(expected);
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal(expected);
      expect(appliedThemeValue('--lr-theme-accent')).to.equal(
        '#4f8ff7',
      );
    }
  });

  it('rejects relative and CSS-wide accent values before first paint, like the runtime', () => {
    for (const accent of [
      'currentColor',
      'inherit',
      'var(--application-accent)',
      'rgb(from red r g b)',
      'light-dark(red, blue)',
      'CanvasText',
    ]) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'light', accent }));
      new Function(lyraThemeBootstrap)();
      expect(appliedThemeValue('--lr-theme-accent'), accent).to.equal(
        '',
      );
      for (const property of BRAND_RAMP_PROPERTIES) {
        expect(appliedThemeValue(property), `${accent}: ${property}`)
          .to.equal('');
      }
    }
  });
});
