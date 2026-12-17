import { expect } from '@open-wc/testing';
import { getLyraStyle } from './theme.js';
import {
  setStyleForTest,
  legacyFixtureSnapshot,
  STORAGE_KEY,
  BRAND_RAMP_PROPERTIES,
  ALL_RAMP_PROPERTIES,
  ownershipList,
  deleteOwnershipList,
  appliedThemeValue,
  inlineThemeProperties,
  parseColor,
  contrast,
} from '../../test/theme-fixtures.js';

/**
 * Captured at module-evaluation time, immediately after `./theme.js` is imported and before any
 * test has run. `theme.js` is declared side-effect-free (no `package.json#sideEffects` entry), so
 * merely importing it must leave the document and storage exactly as they were.
 */
const stateAfterImport = {
  dataTheme: document.documentElement.getAttribute('data-theme'),
  dataLrTheme: document.documentElement.getAttribute('data-lr-theme'),
  accent: appliedThemeValue('--lr-theme-accent'),
  stored: localStorage.getItem(STORAGE_KEY),
};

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

describe('theme runtime', () => {
  afterEach(resetRoot);

  it('changes nothing on import, and reports the built-in profile when unset', () => {
    expect(stateAfterImport.dataTheme).to.equal(null);
    expect(stateAfterImport.dataLrTheme).to.equal(null);
    expect(stateAfterImport.accent).to.equal('');
    expect(stateAfterImport.stored).to.equal(null);
    expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'auto', accent: 'emerald', surface: null });
  });

  it('round-trips mode through localStorage and reflects it on the root', () => {
    setStyleForTest({ mode: 'dark' });
    expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
    expect(legacyFixtureSnapshot().mode).to.equal('dark');
  });

  it('reflects the mode on data-lr-theme, the selector theme.css actually keys on', () => {
    setStyleForTest({ mode: 'dark' });
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
    setStyleForTest({ mode: 'light' });
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('light');
  });

  it('applies the accent as --lr-theme-accent and removes it again when cleared', () => {
    setStyleForTest({ mode: 'light', accent: '#e63950' });
    expect(appliedThemeValue('--lr-theme-accent')).to.equal('#e63950');
    setStyleForTest({ accent: null });
    expect(appliedThemeValue('--lr-theme-accent')).to.equal('');
    expect(legacyFixtureSnapshot().accent).to.equal(null);
  });

  it('makes mode="auto" follow the current OS preference and keeps following changes', () => {
    const originalMatchMedia = window.matchMedia;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    let matches = true;
    const media = {
      get matches() {
        return matches;
      },
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.add(listener),
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.delete(listener),
      addListener: (listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
      removeListener: (listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
      dispatchEvent: () => true,
    } as MediaQueryList;
    window.matchMedia = (() => media) as typeof window.matchMedia;
    try {
      setStyleForTest({ mode: 'auto' });
      expect(listeners.size).to.equal(1);
      setStyleForTest({ mode: 'auto' });
      expect(listeners.size, 'reapplying auto replaces rather than stacks listeners').to.equal(1);
      expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');

      matches = false;
      for (const listener of listeners) listener({ matches } as MediaQueryListEvent);
      expect(document.documentElement.getAttribute('data-theme')).to.equal('light');
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('light');
      expect(legacyFixtureSnapshot().mode).to.equal('auto');

      setStyleForTest({ mode: 'light' });
      expect(listeners.size, 'leaving auto detaches its listener').to.equal(0);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('supports legacy MediaQueryList listeners and removes them when leaving auto', () => {
    const originalMatchMedia = window.matchMedia;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const media: MediaQueryList = {
      matches: false,
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addEventListener(): void {},
      removeEventListener(): void {},
      addListener(listener: (event: MediaQueryListEvent) => void): void {
        listeners.add(listener);
      },
      removeListener(listener: (event: MediaQueryListEvent) => void): void {
        listeners.delete(listener);
      },
      dispatchEvent: () => true,
    };
    Object.defineProperties(media, {
      addEventListener: { configurable: true, value: undefined },
      removeEventListener: { configurable: true, value: undefined },
    });
    window.matchMedia = (() => media) as typeof window.matchMedia;
    try {
      setStyleForTest({ mode: 'auto' });
      expect(listeners.size).to.equal(1);
      setStyleForTest({ mode: 'dark' });
      expect(listeners.size).to.equal(0);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('uses mode="unset" for a genuine no-override state', () => {
    setStyleForTest({ mode: 'dark' });
    setStyleForTest({ mode: 'unset' });
    expect(document.documentElement.getAttribute('data-theme')).to.equal(null);
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal(null);
    expect(legacyFixtureSnapshot().mode).to.equal('unset');
  });

  it('persists an accent without a visual ramp when mode is unset, since there is no known surface to contrast against', () => {
    setStyleForTest({ mode: 'unset', accent: '#e63950' });
    expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'unset', accent: '#e63950', surface: null });
    expect(appliedThemeValue('--lr-theme-accent')).to.equal('');
    for (const property of BRAND_RAMP_PROPERTIES) {
      expect(appliedThemeValue(property), property).to.equal('');
    }
  });

  it('rejects CSS-wide keywords and var() references through the runtime accent validator', () => {
    // The bootstrap's own regex-based rejection of these is covered separately below; this
    // exercises the same class of value through setStyleForTest()/normalizeAccent() directly.
    for (const accent of ['inherit', 'initial', 'revert', 'revert-layer', 'unset', 'var(--brand)']) {
      setStyleForTest({ mode: 'light', accent });
      expect(legacyFixtureSnapshot().accent, accent).to.equal(null);
      expect(appliedThemeValue('--lr-theme-accent'), accent).to.equal('');
    }
  });

  it('derives a custom accent ramp without a canvas per reference surface', () => {
    const create = Document.prototype.createElement;
    let canvases = 0;
    Document.prototype.createElement = function (this: Document, name: string, options?: ElementCreationOptions) {
      if (name === 'canvas') canvases++;
      return create.call(this, name, options);
    } as typeof Document.prototype.createElement;
    try {
      setStyleForTest({ mode: 'dark', accent: '#7c3aed' });
    } finally {
      Document.prototype.createElement = create;
    }
    expect(appliedThemeValue('--lr-theme-color-brand-fill-loud')).to.not.equal('');
    expect(canvases).to.be.at.most(6);
  });

  it('turns a valid accent into a complete contrast-checked semantic brand ramp', () => {
    setStyleForTest({ mode: 'light', accent: '#e63950' });
    for (const property of BRAND_RAMP_PROPERTIES) {
      expect(appliedThemeValue(property), property).to.not.equal('');
    }
    for (const tier of ['quiet', 'normal', 'loud'] as const) {
      const fill = appliedThemeValue(`--lr-theme-color-brand-fill-${tier}`);
      const foreground = appliedThemeValue(`--lr-theme-color-brand-on-${tier}`);
      expect(contrast(fill, foreground), `${tier} brand contrast`).to.be.at.least(4.5);
    }
  });

  it('preserves the semantic border and focus contrast contracts for adversarial accents', () => {
    for (const [mode, accent, surface] of [
      ['light', '#ffffff', '#ffffff'],
      ['dark', '#1a1a1a', '#1a1a1a'],
    ] as const) {
      setStyleForTest({ mode, accent });
        for (const tier of ['normal', 'loud'] as const) {
        const border = appliedThemeValue(`--lr-theme-color-brand-border-${tier}`);
        expect(contrast(border, surface), `${mode} ${tier} border contrast`).to.be.at.least(3);
      }
      expect(
        contrast(appliedThemeValue('--lr-theme-color-focus'), surface),
        `${mode} focus contrast`,
      ).to.be.at.least(3);
    }
  });

  it('derives a contrast-checked semantic ramp for a role beyond brand, e.g. danger', () => {
    setStyleForTest({ mode: 'light', accent: { danger: '#c81e3a' } });
    const dangerRampProperties = BRAND_RAMP_PROPERTIES
      .filter((property) => property !== '--lr-theme-color-focus')
      .map((property) => property.replace('-brand-', '-danger-'));
    for (const property of dangerRampProperties) {
      expect(appliedThemeValue(property), property).to.not.equal('');
    }
    for (const tier of ['quiet', 'normal', 'loud'] as const) {
      const fill = appliedThemeValue(`--lr-theme-color-danger-fill-${tier}`);
      const foreground = appliedThemeValue(`--lr-theme-color-danger-on-${tier}`);
      expect(contrast(fill, foreground), `${tier} danger contrast`).to.be.at.least(4.5);
    }
    for (const tier of ['normal', 'loud'] as const) {
      const border = appliedThemeValue(`--lr-theme-color-danger-border-${tier}`);
      expect(contrast(border, '#ffffff'), `${tier} danger border contrast`).to.be.at.least(3);
    }
    // A role beyond brand never touches the brand ramp or the (brand-only) focus token.
    expect(appliedThemeValue('--lr-theme-color-brand-fill-loud')).to.equal('');
    expect(appliedThemeValue('--lr-theme-color-focus')).to.equal('');
    expect(legacyFixtureSnapshot().accent).to.deep.equal({ danger: '#c81e3a' });
  });

  it('derives a distinct accent hue per resolved mode from a { light, dark } per-role value, not just a different tint weight', () => {
    const lightBrand = '#2563eb';
    const darkBrand = '#f59e0b';
    setStyleForTest({ mode: 'light', accent: lightBrand });
    const expectedLight = appliedThemeValue('--lr-theme-color-brand-fill-loud');
    setStyleForTest({ mode: 'dark', accent: darkBrand });
    const expectedDark = appliedThemeValue('--lr-theme-color-brand-fill-loud');
    setStyleForTest({ mode: 'light', accent: { brand: { light: lightBrand, dark: darkBrand } } });
    expect(appliedThemeValue('--lr-theme-accent')).to.equal(lightBrand);
    const lightLoud = appliedThemeValue('--lr-theme-color-brand-fill-loud');
    expect(parseColor(lightLoud)).to.deep.equal(parseColor(expectedLight));

    // Same stored record, only the mode changes -- the OTHER base color must now paint.
    setStyleForTest({ mode: 'dark' });
    expect(appliedThemeValue('--lr-theme-accent')).to.equal(darkBrand);
    const darkLoud = appliedThemeValue('--lr-theme-color-brand-fill-loud');
    expect(parseColor(darkLoud)).to.deep.equal(parseColor(expectedDark));

    // Prove this is a hue change, not merely a different tint weight of the same base color.
    expect(parseColor(lightLoud)).to.not.deep.equal(parseColor(darkLoud));
    expect(legacyFixtureSnapshot().accent).to.deep.equal({ brand: { light: lightBrand, dark: darkBrand } });
  });

  it('keeps following the OS preference with the correct per-mode accent branch after an auto flip', () => {
    const originalMatchMedia = window.matchMedia;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    let matches = false;
    const media = {
      get matches() {
        return matches;
      },
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.add(listener),
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.delete(listener),
      addListener: (listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
      removeListener: (listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
      dispatchEvent: () => true,
    } as MediaQueryList;
    window.matchMedia = (() => media) as typeof window.matchMedia;
    try {
      setStyleForTest({ mode: 'auto', accent: { brand: { light: '#2563eb', dark: '#f59e0b' } } });
      expect(appliedThemeValue('--lr-theme-accent')).to.equal(
        matches ? '#f59e0b' : '#2563eb',
      );
      matches = !matches;
      for (const listener of listeners) listener({ matches } as MediaQueryListEvent);
      expect(appliedThemeValue('--lr-theme-accent')).to.equal(
        matches ? '#f59e0b' : '#2563eb',
      );
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('mixes every role\'s ramp against a supplied surface reference instead of the hardcoded default background', () => {
    const customSurface = '#123456';
    setStyleForTest({ mode: 'light', accent: '#e63950', surface: customSurface });
    expect(legacyFixtureSnapshot().surface).to.equal(customSurface);
    for (const tier of ['normal', 'loud'] as const) {
      const border = appliedThemeValue(`--lr-theme-color-brand-border-${tier}`);
      expect(contrast(border, customSurface), `${tier} border contrast against the supplied surface`)
        .to.be.at.least(3);
    }
    expect(
      contrast(appliedThemeValue('--lr-theme-color-focus'), customSurface),
      'focus contrast against the supplied surface',
    ).to.be.at.least(3);
    const withSurfaceQuiet = appliedThemeValue('--lr-theme-color-brand-fill-quiet');

    resetRoot();
    setStyleForTest({ mode: 'light', accent: '#e63950' });
    const withDefaultQuiet = appliedThemeValue(
      '--lr-theme-color-brand-fill-quiet',
    );
    expect(withSurfaceQuiet, 'a supplied surface must change the mix base').to.not.equal(
      withDefaultQuiet,
    );
  });

  it('resolves modern absolute CSS colors through their painted sRGB pixels', () => {
    setStyleForTest({ mode: 'light', accent: 'color(display-p3 1 0 0)' });
    const loud = parseColor(
      appliedThemeValue('--lr-theme-color-brand-fill-loud'),
    );
    expect(loud[0]).to.be.greaterThan(loud[1]);
    expect(loud[0]).to.be.greaterThan(loud[2]);
  });

  it('fails a malformed accent closed instead of persisting an inert CSS hook', () => {
    setStyleForTest({ mode: 'light', accent: 'definitely-not-a-color' });
    expect(legacyFixtureSnapshot().accent).to.equal(null);
    expect(appliedThemeValue('--lr-theme-accent')).to.equal('');
    for (const property of BRAND_RAMP_PROPERTIES) {
      expect(appliedThemeValue(property), property).to.equal('');
    }
  });

  it('still applies mode and fails accent closed when canvas color resolution is unavailable', () => {
    const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = () => {
      throw new DOMException('Canvas pixels are unavailable', 'SecurityError');
    };
    try {
      expect(() => setStyleForTest({ mode: 'light', accent: '#e63950' })).to.not.throw();
      expect(document.documentElement.getAttribute('data-theme')).to.equal('light');
      expect(legacyFixtureSnapshot().accent).to.equal(null);
      expect(appliedThemeValue('--lr-theme-accent')).to.equal('');
    } finally {
      CanvasRenderingContext2D.prototype.getImageData = originalGetImageData;
    }
  });

  it('still applies mode and fails accent closed when a 2D canvas context is unavailable', () => {
    // Distinct from the getImageData-throws case above: here canvas 2D context creation itself
    // fails (parseResolvedRgb's `!context` guard), before getImageData is ever reached.
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
    try {
      expect(() => setStyleForTest({ mode: 'light', accent: '#e63950' })).to.not.throw();
      expect(document.documentElement.getAttribute('data-theme')).to.equal('light');
      expect(legacyFixtureSnapshot().accent).to.equal(null);
      expect(appliedThemeValue('--lr-theme-accent')).to.equal('');
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }
  });

  it('treats missing canvas pixel channels as zero instead of throwing', () => {
    const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    const emptyPixel: ImageData = {
      colorSpace: 'srgb',
      data: new Uint8ClampedArray(0),
      height: 0,
      width: 0,
    };
    CanvasRenderingContext2D.prototype.getImageData = () => emptyPixel;
    try {
      expect(() => setStyleForTest({ mode: 'light', accent: '#e63950' })).to.not.throw();
      // A fully-empty pixel resolves every channel (including alpha) to 0 via the `?? 0`
      // fallback, so the "resolved" accent degrades to the mode's own background color instead
      // of throwing or leaving a stale ramp; the cross-look contrast floor still applies.
      expect(
        appliedThemeValue('--lr-theme-color-brand-fill-loud'),
      ).to.equal('rgb(77 77 77)');
    } finally {
      CanvasRenderingContext2D.prototype.getImageData = originalGetImageData;
    }
  });

  it('fails environment-relative color values closed', () => {
    for (const accent of [
      'currentColor',
      'color-mix(in srgb, currentColor, red)',
      'rgb(from red r g b)',
      'light-dark(red, blue)',
      'CanvasText',
    ]) {
      setStyleForTest({ mode: 'light', accent });
      expect(legacyFixtureSnapshot().accent, accent).to.equal(null);
      expect(appliedThemeValue('--lr-theme-accent'), accent).to.equal(
        '',
      );
    }
  });

  it('normalizes a malformed direct mode instead of persisting inconsistent state', () => {
    setStyleForTest({ mode: 'sepia' as never });
    const expected = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    expect(legacyFixtureSnapshot().mode).to.equal('auto');
    expect(document.documentElement.getAttribute('data-theme')).to.equal(expected);
  });

  it('keeps unspecified fields at their current value', () => {
    setStyleForTest({ mode: 'dark', accent: '#4f8ff7' });
    setStyleForTest({ mode: 'light' });
    expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'light', accent: '#4f8ff7', surface: null });
    expect(appliedThemeValue('--lr-theme-accent')).to.equal('#4f8ff7');
  });

  it('dispatches lr-style-change on window', async () => {
    const event = new Promise<CustomEvent>((resolve) =>
      window.addEventListener('lr-style-change', (e) => resolve(e as CustomEvent), { once: true }),
    );
    setStyleForTest({ mode: 'light', accent: '#4f8ff7' });
    const detail = (await event).detail;
    expect(detail.style).to.deep.equal(getLyraStyle());
    expect(detail.changed).to.include('mode');
    expect(detail.changed).to.include('accent');
  });

  it('re-reads localStorage on every call, so a cold read sees another session’s value', () => {
    setStyleForTest({ mode: 'dark', accent: '#e63950' });
    // What a fresh page load (or another tab) leaves behind: storage written outside this
    // module. An in-memory cache would still report the setStyleForTest() values above.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'light', accent: '#4f8ff7' }));
    expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'light', accent: '#4f8ff7', surface: null });
  });

  it('falls back to the default for malformed or unknown stored values', () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'auto', accent: 'emerald', surface: null });
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'sepia', accent: 42 }));
    expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'auto', accent: 'emerald', surface: null });
  });

  it('does not throw when localStorage is unavailable, and still applies the theme', () => {
    // Storage still works here, so this leaves the module's "last applied" fallback at a known
    // value and the assertions below do not depend on what earlier tests left behind.
    setStyleForTest({ mode: 'auto', accent: null });

    const originalSetItem = Storage.prototype.setItem;
    const originalGetItem = Storage.prototype.getItem;
    Storage.prototype.setItem = () => {
      throw new Error('unavailable');
    };
    Storage.prototype.getItem = () => {
      throw new Error('unavailable');
    };
    try {
      expect(() => setStyleForTest({ mode: 'dark' })).to.not.throw();
      expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
      expect(() => legacyFixtureSnapshot()).to.not.throw();
      // The getter describes what the document is actually showing, so a bound toggle UI is not
      // stuck rendering "auto" while the page is visibly dark.
      expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'dark', accent: null, surface: null });

      // Apply-without-persist has to hold across more than one call: merging over the default
      // would silently reset the mode set above.
      setStyleForTest({ accent: '#e63950' });
      expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'dark', accent: '#e63950', surface: null });
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
      expect(appliedThemeValue('--lr-theme-accent')).to.equal(
        '#e63950',
      );
    } finally {
      Storage.prototype.setItem = originalSetItem;
      Storage.prototype.getItem = originalGetItem;
      // Clear the module's latched persistence failure so later tests read real storage again.
      setStyleForTest({ mode: 'auto', accent: null });
    }
  });

  it('keeps merging over the applied theme when writes fail but reads succeed', () => {
    setStyleForTest({ mode: 'auto', accent: null });

    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    try {
      setStyleForTest({ mode: 'dark' });
      // Storage is readable but now stale — the write above never landed, so it still says
      // `auto`. Merging over that read would drop the mode the document is actually showing.
      setStyleForTest({ accent: '#4f8ff7' });
      expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'dark', accent: '#4f8ff7', surface: null });
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
    } finally {
      Storage.prototype.setItem = originalSetItem;
      setStyleForTest({ mode: 'auto', accent: null });
    }
  });

  it('does not throw when the corrective persistence write after an accent correction itself fails', () => {
    setStyleForTest({ mode: 'auto', accent: null });
    const originalSetItem = Storage.prototype.setItem;
    const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    Storage.prototype.setItem = () => {
      throw new Error('unavailable');
    };
    CanvasRenderingContext2D.prototype.getImageData = () => {
      throw new DOMException('Canvas pixels are unavailable', 'SecurityError');
    };
    try {
      // The first persistence attempt fails (setItem always throws), and the canvas failure then
      // corrects the accent to null, triggering a second, corrective localStorage.setItem call
      // that must also fail closed without throwing.
      expect(() => setStyleForTest({ mode: 'light', accent: '#e63950' })).to.not.throw();
      expect(document.documentElement.getAttribute('data-theme')).to.equal('light');
      // Storage is fully unreachable, so the getter falls back to what was actually applied.
      expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'light', accent: null, surface: null });
    } finally {
      Storage.prototype.setItem = originalSetItem;
      CanvasRenderingContext2D.prototype.getImageData = originalGetImageData;
      setStyleForTest({ mode: 'auto', accent: null });
    }
  });

  it('does not expose mutable references to its storage fallback state', () => {
    setStyleForTest({ mode: 'light', accent: '#4f8ff7' });
    const originalGetItem = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error('unavailable');
    };
    try {
      const first = legacyFixtureSnapshot();
      first.mode = 'dark';
      first.accent = null;
      expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'light', accent: '#4f8ff7', surface: null });
    } finally {
      Storage.prototype.getItem = originalGetItem;
    }
  });

  it('does not let event-detail mutation corrupt later automatic theme updates', () => {
    const originalMatchMedia = window.matchMedia;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    let matches = false;
    const media = {
      get matches() {
        return matches;
      },
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.add(listener),
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.delete(listener),
      addListener: (listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
      removeListener: (listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
      dispatchEvent: () => true,
    } as MediaQueryList;
    window.matchMedia = (() => media) as typeof window.matchMedia;
    let detail: { style: Readonly<{ accent: unknown }> } | undefined;
    window.addEventListener('lr-style-change', (event) => {
      detail ??= (event as CustomEvent).detail;
    }, { once: true });
    try {
      setStyleForTest({ mode: 'auto', accent: '#4f8ff7' });
      if (!detail) throw new Error('Expected lr-style-change detail');
      expect(Object.isFrozen(detail.style)).to.equal(true);
      matches = true;
      for (const listener of listeners) listener({ matches } as MediaQueryListEvent);
      expect(appliedThemeValue('--lr-theme-accent')).to.equal(
        '#4f8ff7',
      );
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
