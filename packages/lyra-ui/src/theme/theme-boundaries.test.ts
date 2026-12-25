import { expect, fixture, html } from '@open-wc/testing';
import {
  applyLyraStyleScope,
  applyLyraThemeBootstrapForTesting,
  defineLyraLook,
  exportLyraStyle,
  getLyraStyle,
  importLyraStyle,
  lyraStyleAttributes,
  parseLyraStyleRecord,
  resetLyraStyle,
  setLyraStyle,
  startLyraStyle,
  type LyraLook,
  type LyraStyleChoices,
  type LyraThemeTokenValue,
} from './theme.js';
import { isSafeLyraThemeTokenValue } from './theme-tokens.js';

describe('theme validation and document ownership boundaries', () => {
  for (const mode of ['light', 'dark'] as const) {
    it(`paints ${mode} accents in a standalone SVG document using the same colors as an HTML document`, () => {
      const owner = document.implementation.createDocument('http://www.w3.org/2000/svg', 'svg');
      const scope = owner.documentElement as unknown as SVGSVGElement;
      const reference = document.implementation.createHTMLDocument('Reference').createElement('section');
      const choices = { mode, accent: '#123456', accentBackground: '#ffffff', overrides: {
        '--lr-theme-color-surface-default': '#ffffff', '--lr-theme-font-sans': 'monospace',
      } };
      scope.style.setProperty('--lr-theme-font-sans', 'serif', 'important');
      try {
        applyLyraStyleScope(reference, choices);
        applyLyraStyleScope(scope, choices);
        expect(scope.getAttribute('data-lr-theme')).to.equal(mode);
        const accent = '--_lr-al-color-brand-fill-loud';
        expect(reference.style.getPropertyValue(accent).length).to.be.greaterThan(0);
        expect(scope.style.getPropertyValue(accent)).to.equal(reference.style.getPropertyValue(accent));
        expect(scope.style.getPropertyValue('--_lr-ll-color-surface-default')).to.equal('#ffffff');
        expect(scope.style.getPropertyValue('--lr-theme-font-sans')).to.include('monospace');
        applyLyraStyleScope(scope, null);
        expect(scope.style.getPropertyValue('--lr-theme-font-sans')).to.equal('serif');
        expect(scope.style.getPropertyPriority('--lr-theme-font-sans')).to.equal('important');
        expect(scope.style.getPropertyValue(accent)).to.equal('');
        expect(scope.hasAttribute('data-lr-theme')).to.equal(false);
      } finally {
        applyLyraStyleScope(scope, null);
        applyLyraStyleScope(reference, null);
      }
    });

    it(`applies and restores ${mode} scope attributes on an XML element without a CSS style declaration`, () => {
      const owner = document.implementation.createDocument('urn:application:theme', 'panel');
      const scope = owner.documentElement;
      scope.setAttribute('data-theme', 'application');
      scope.setAttribute('data-lr-density', 'touch');
      try {
        applyLyraStyleScope(scope, { mode, density: 'compact', overrides: { '--lr-theme-space-m': '1.25rem' } });
        expect(scope.getAttribute('data-lr-theme')).to.equal(mode);
        expect(scope.getAttribute('data-lr-density')).to.equal('compact');
        expect(scope.hasAttribute('style')).to.equal(false);
        applyLyraStyleScope(scope, { mode: mode === 'light' ? 'dark' : 'light' });
        expect(scope.getAttribute('data-lr-density')).to.equal('touch');
        applyLyraStyleScope(scope, null);
        expect(scope.getAttribute('data-theme')).to.equal('application');
        expect(scope.hasAttribute('data-lr-theme')).to.equal(false);
        expect(scope.hasAttribute('data-lr-mode')).to.equal(false);
        expect(scope.getAttribute('data-lr-density')).to.equal('touch');
      } finally { applyLyraStyleScope(scope, null); }
    });
  }

  let originalSheets: CSSStyleSheet[];
  let themeSheet: CSSStyleSheet;
  before(async () => {
    const response = await fetch(new URL('../theme.css', import.meta.url));
    if (!response.ok) throw new Error('Missing theme stylesheet fixture');
    themeSheet = new CSSStyleSheet();
    themeSheet.replaceSync(await response.text());
  });
  beforeEach(() => {
    originalSheets = [...document.adoptedStyleSheets];
    document.adoptedStyleSheets = [...originalSheets, themeSheet];
  });
  afterEach(() => { document.adoptedStyleSheets = originalSheets; });

  it('restores an authored reference surface when an override retires but an accent remains', () => {
    const scope = document.createElement('section');
    document.body.append(scope);
    const background = '--_lr-ll-color-surface-default';
    const fill = '--_lr-al-color-brand-fill-normal';
    const accent = { mode: 'light', accent: '#2255aa' } as const;
    scope.style.setProperty(background, '#000', 'important');
    try {
      applyLyraStyleScope(scope, accent);
      const original = scope.style.getPropertyValue(fill);
      expect(original.length).to.be.greaterThan(0);
      applyLyraStyleScope(scope, { ...accent, overrides: { '--lr-theme-color-surface-default': '#fff' } });
      expect(scope.style.getPropertyValue(fill)).to.not.equal(original);
      expect(scope.style.getPropertyPriority(background)).to.equal('');
      applyLyraStyleScope(scope, accent);
      expect(scope.style.getPropertyValue(background)).to.equal('#000');
      expect(scope.style.getPropertyPriority(background)).to.equal('important');
      expect(scope.style.getPropertyValue(fill)).to.equal(original);
    } finally {
      applyLyraStyleScope(scope, null);
      scope.remove();
    }
  });

  it('migrates a saved token map without a valid look id to a custom look', () => {
    const parsed = parseLyraStyleRecord({ version: 2, look: 'INVALID', tokens: { '--lr-theme-font-sans': 'serif' } });
    expect(parsed.look).to.equal('custom');
    expect(parsed.lookForm).to.equal('runtime');
  });

  it('rejects missing, reserved, inherited and accessor look identifiers without invoking getters', () => {
    let reads = 0;
    const accessor = Object.defineProperty({ tokens: {} }, 'id', {
      get() { reads += 1; return 'application'; },
    });
    const inherited: unknown = Object.assign(Object.create({ id: 'application' }) as object, { tokens: {} });
    for (const value of [null, undefined, { tokens: {} }, { id: 'custom', tokens: {} },
      { id: 'Uppercase', tokens: {} }, { id: 'a'.repeat(65), tokens: {} }, accessor, inherited]) {
      expect(() => defineLyraLook(value as LyraLook)).to.throw(TypeError, 'Invalid look id');
    }
    expect(reads).to.equal(0);
  });

  it('rejects invalid or oversized look maps before reading their values', () => {
    let reads = 0;
    const oversized = Object.fromEntries(Array.from({ length: 513 }, (_, index) => [`--lr-theme-input-${index}`, '1rem']));
    Object.defineProperty(oversized, '--lr-theme-input-0', {
      enumerable: true, get() { reads += 1; return '1rem'; },
    });
    for (const tokens of [null, [], new Map(), oversized]) {
      expect(() => defineLyraLook({ id: 'application', tokens } as unknown as LyraLook))
        .to.throw(TypeError, 'Invalid look tokens');
    }
    expect(reads).to.equal(0);
    const empty = defineLyraLook({ id: 'application', tokens: Object.create(null) as Record<string, never> });
    expect(empty.id).to.equal('application');
    expect(Object.keys(empty.tokens)).to.deep.equal([]);
    expect(Object.isFrozen(empty.tokens)).to.equal(true);
  });

  it('serializes partial server accent choices without requiring a complete runtime snapshot', () => {
    expect(lyraStyleAttributes({ accent: 'ruby' })).to.deep.equal({ 'data-lr-accent': 'ruby' });
    expect(lyraStyleAttributes({ accent: '#123456' })).to.deep.equal({ 'data-lr-accent': 'custom' });
    expect(lyraStyleAttributes({ accent: { brand: '#123456' } })).to.deep.equal({ 'data-lr-accent': 'custom' });
    expect(lyraStyleAttributes({ accent: null })).to.deep.equal({ 'data-lr-accent': 'none' });
    expect(lyraStyleAttributes({})).to.deep.equal({});
  });

  for (const unavailable of ['document window', 'media query API'] as const) {
    it(`applies and releases system-mode scopes with an unavailable ${unavailable}`, () => {
      const owner = unavailable === 'document window' ? document.implementation.createHTMLDocument('Staged theme') : document;
      const scope = owner.createElement('section');
      scope.setAttribute('data-theme', 'application');
      scope.style.setProperty('--lr-theme-font-sans', 'serif', 'important');
      owner.body.append(scope);
      const descriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
      try {
        if (unavailable === 'media query API') Object.defineProperty(window, 'matchMedia', { configurable: true, value: undefined });
        applyLyraStyleScope(scope, { mode: 'system', overrides: { '--lr-theme-font-sans': 'monospace' } });
        expect(scope.getAttribute('data-lr-mode')).to.equal('system');
        expect(scope.getAttribute('data-lr-theme')).to.equal('light');
        expect(scope.style.getPropertyValue('--lr-theme-font-sans')).to.include('monospace');
        applyLyraStyleScope(scope, { mode: 'dark' });
        expect(scope.getAttribute('data-lr-theme')).to.equal('dark');
        expect(scope.style.getPropertyValue('--lr-theme-font-sans')).to.equal('serif');
        expect(scope.style.getPropertyPriority('--lr-theme-font-sans')).to.equal('important');
        applyLyraStyleScope(scope, null);
        expect(scope.getAttribute('data-theme')).to.equal('application');
        expect(scope.hasAttribute('data-lr-mode')).to.equal(false);
        expect(scope.hasAttribute('data-lr-theme')).to.equal(false);
      } finally {
        if (descriptor) Object.defineProperty(window, 'matchMedia', descriptor);
        else Reflect.deleteProperty(window, 'matchMedia');
        applyLyraStyleScope(scope, null);
        scope.remove();
      }
    });
  }

  for (const freezeBeforeFirstApply of [false, true]) {
    it(`restores author values on a scope frozen ${freezeBeforeFirstApply ? 'before' : 'after'} its first style application`, () => {
      const scope = document.createElement('section');
      scope.setAttribute('data-theme', 'application');
      scope.style.setProperty('--lr-theme-font-sans', 'serif', 'important');
      document.body.append(scope);
      const apply = (mode: 'light' | 'dark', font: string): void => {
        applyLyraStyleScope(scope, { mode, overrides: { '--lr-theme-font-sans': font } });
      };
      try {
        if (freezeBeforeFirstApply) Object.freeze(scope);
        apply('light', 'monospace');
        if (!freezeBeforeFirstApply) Object.freeze(scope);
        apply('dark', 'sans-serif');
        expect(scope.getAttribute('data-lr-theme')).to.equal('dark');
        expect(getComputedStyle(scope).getPropertyValue('--lr-theme-font-sans').trim()).to.equal('sans-serif');
        expect(scope.style.getPropertyPriority('--lr-theme-font-sans')).to.equal('');
        applyLyraStyleScope(scope, null);
        expect(scope.getAttribute('data-theme')).to.equal('application');
        expect(scope.hasAttribute('data-lr-theme')).to.equal(false);
        expect(scope.style.getPropertyValue('--lr-theme-font-sans')).to.equal('serif');
        expect(scope.style.getPropertyPriority('--lr-theme-font-sans')).to.equal('important');
      } finally {
        applyLyraStyleScope(scope, null);
        scope.remove();
      }
    });
  }

  for (const throws of [false, true]) {
    it(`keeps ownership private when an application accessor ${throws ? 'throws' : 'ignores writes'}`, () => {
      const scope = document.createElement('section');
      const key = Symbol.for('@aceshooting/lyra-ui.style-ownership.v1');
      let writes = 0;
      scope.setAttribute('data-theme', 'application');
      document.body.append(scope);
      try {
        applyLyraStyleScope(scope, { mode: 'light' });
        const previous: unknown = Reflect.get(scope, key);
        Object.defineProperty(scope, key, {
          configurable: true,
          get: () => previous,
          set(value: unknown) {
            writes += 1;
            const captured = value as { attributes: Map<string, unknown> };
            captured.attributes.clear();
            if (throws) throw new Error('Application setter rejected the value');
          },
        });
        applyLyraStyleScope(scope, { mode: 'dark' });
        expect(scope.getAttribute('data-lr-theme')).to.equal('dark');
        applyLyraStyleScope(scope, null);
        expect(scope.getAttribute('data-theme')).to.equal('application');
        expect(scope.hasAttribute('data-lr-theme')).to.equal(false);
        expect(writes).to.equal(0);
      } finally {
        applyLyraStyleScope(scope, null);
        scope.remove();
      }
    });
  }

  it('rejects malformed mode pairs and their accessors without evaluating application code', () => {
    let reads = 0;
    const accessor = Object.defineProperty({}, 'light', {
      enumerable: true,
      get() { reads += 1; return '1rem'; },
    });
    const invalid: LyraThemeTokenValue[] = [
      {},
      { light: 'url(application.css)' },
      { light: '1rem', dark: 'red; color: blue' },
      { light: '1rem', extra: '2rem' } as LyraThemeTokenValue,
      accessor,
    ];
    for (const value of invalid) {
      expect(() => defineLyraLook({ id: 'invalid-pair', tokens: { '--lr-theme-space-m': value } }))
        .to.throw(TypeError, 'Invalid look mode pair');
    }
    expect(reads).to.equal(0);
    const valid = defineLyraLook({ id: 'sparse-pair', tokens: { '--lr-theme-space-m': { light: '1rem', dark: null } } });
    expect(valid.tokens['--lr-theme-space-m']).to.deep.equal({ light: '1rem', dark: null });
    expect(Object.isFrozen(valid.tokens['--lr-theme-space-m'])).to.equal(true);
  });

  for (const look of ['constructor', '__proto__', 'toString', 'application-look']) {
    it(`uses fallback colors for an inherited custom look named ${look}`, () => {
      const owner = document.implementation.createHTMLDocument('Style scope');
      const ancestor = owner.createElement('section');
      const scope = owner.createElement('section');
      ancestor.setAttribute('data-lr-look', look);
      ancestor.append(scope);
      owner.body.append(ancestor);
      try {
        expect(() => applyLyraStyleScope(scope, {
          mode: 'light', overrides: { '--lr-theme-space-m': '1.25rem' },
        })).to.not.throw();
        expect(scope.style.getPropertyValue('--_lr-ll-space-m')).to.equal('1.25rem');
        expect(ancestor.getAttribute('data-lr-look')).to.equal(look);
      } finally {
        applyLyraStyleScope(scope, null);
      }
    });
  }

  it('discards an inaccessible legacy ownership list without partially adopting its entries', () => {
    const root = document.documentElement;
    const ownershipKey = Symbol.for('@aceshooting/lyra-ui.theme-tokens.v1');
    const name = '--lr-theme-application-owned';
    const previousStyle = root.style.getPropertyValue(name);
    const previousPriority = root.style.getPropertyPriority(name);
    const previousRecord = localStorage.getItem('lyra-theme');
    const previousOwnership = Object.getOwnPropertyDescriptor(root, ownershipKey);
    const legacy = [name, '--lr-theme-inaccessible'];
    Object.defineProperty(legacy, '1', { get() { throw new Error('Inaccessible application state'); } });
    root.style.setProperty(name, '7px', 'important');
    Object.defineProperty(root, ownershipKey, { configurable: true, value: legacy });
    try {
      expect(() => setLyraStyle({ mode: 'unset', accent: null, overrides: null })).to.not.throw();
      expect(root.style.getPropertyValue(name)).to.equal('7px');
      expect(root.style.getPropertyPriority(name)).to.equal('important');
      expect(Object.hasOwn(root, ownershipKey)).to.equal(false);
    } finally {
      applyLyraStyleScope(root, null);
      if (previousStyle) root.style.setProperty(name, previousStyle, previousPriority);
      else root.style.removeProperty(name);
      if (previousOwnership) Object.defineProperty(root, ownershipKey, previousOwnership);
      else Reflect.deleteProperty(root, ownershipKey);
      if (previousRecord === null) localStorage.removeItem('lyra-theme');
      else localStorage.setItem('lyra-theme', previousRecord);
    }
  });

  for (const keepLiveScope of [false, true]) {
    it(`prunes a scope adopted into another document${keepLiveScope ? ' while retaining its live sibling' : ' and releases the last system listener'}`, () => {
      const originalMatchMedia = window.matchMedia;
      const listeners = new Set<() => void>();
      let matches = false;
      let additions = 0;
      let removals = 0;
      const media: MediaQueryList = {
        get matches() { return matches; },
        media: '(prefers-color-scheme: dark)',
        onchange: null,
        addEventListener(_type: string, listener: EventListenerOrEventListenerObject | null): void {
          if (typeof listener === 'function') {
            additions += 1;
            listeners.add(listener as () => void);
          }
        },
        removeEventListener(_type: string, listener: EventListenerOrEventListenerObject | null): void {
          if (typeof listener === 'function') {
            removals += 1;
            listeners.delete(listener as () => void);
          }
        },
        addListener(): void {},
        removeListener(): void {},
        dispatchEvent(): boolean { return true; },
      };
      window.matchMedia = () => media;
      const scope = document.createElement('section');
      const sibling = document.createElement('section');
      scope.setAttribute('data-theme', 'application');
      document.body.append(scope, sibling);
      const otherDocument = document.implementation.createHTMLDocument('Other application');
      try {
        applyLyraStyleScope(scope, { mode: 'system' });
        if (keepLiveScope) applyLyraStyleScope(sibling, { mode: 'system' });
        expect(additions).to.equal(1);
        expect(scope.getAttribute('data-lr-theme')).to.equal('light');
        otherDocument.body.append(otherDocument.adoptNode(scope));
        matches = true;
        for (const listener of [...listeners]) listener();
        expect(scope.getAttribute('data-lr-theme'), 'the old window no longer changes an adopted scope').to.equal('light');
        expect(listeners.size).to.equal(keepLiveScope ? 1 : 0);
        expect(removals).to.equal(keepLiveScope ? 0 : 1);
        if (keepLiveScope) {
          expect(sibling.getAttribute('data-lr-theme')).to.equal('dark');
          otherDocument.body.append(otherDocument.adoptNode(sibling));
          for (const listener of [...listeners]) listener();
          expect(listeners.size).to.equal(0);
          expect(removals).to.equal(1);
        }

        document.body.append(document.adoptNode(scope));
        applyLyraStyleScope(scope, { mode: 'system' });
        expect(additions).to.equal(2);
        expect(scope.getAttribute('data-lr-theme')).to.equal('dark');
        matches = false;
        for (const listener of [...listeners]) listener();
        expect(scope.getAttribute('data-lr-theme')).to.equal('light');
        applyLyraStyleScope(scope, null);
        expect(scope.getAttribute('data-theme')).to.equal('application');
        expect(scope.hasAttribute('data-lr-theme')).to.equal(false);
        expect(listeners.size).to.equal(0);
        expect(removals).to.be.at.least(2);
      } finally {
        applyLyraStyleScope(scope, null);
        applyLyraStyleScope(sibling, null);
        scope.remove();
        sibling.remove();
        window.matchMedia = originalMatchMedia;
      }
    });
  }
});

describe('theme validation, canvas fallback, legacy ownership, and preset boundaries', () => {
  let previousSheets: CSSStyleSheet[];
  before(async () => {
    previousSheets = document.adoptedStyleSheets;
    const sheets = await Promise.all(['theme.css', 'density.css', 'accents.css', 'looks/shadcn.css', 'surfaces/glass.css'].map(async (path) => {
      const response = await fetch(new URL(`../${path}`, import.meta.url));
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(await response.text());
      return sheet;
    }));
    document.adoptedStyleSheets = [...previousSheets, ...sheets];
  });
  after(() => {
    document.adoptedStyleSheets = previousSheets;
  });
  afterEach(() => {
    localStorage.removeItem('lyra-theme');
    resetLyraStyle();
  });

  it('rejects disallowed CSS functions, all-invalid mode branches, hostile token proxies, and invalid style choices', () => {
    expect(isSafeLyraThemeTokenValue('url(https://example.test/bg.png)')).to.equal(false);
    expect(isSafeLyraThemeTokenValue('expression(1)')).to.equal(false);
    expect(isSafeLyraThemeTokenValue('rgb(1, 2, 3')).to.equal(false);
    expect(isSafeLyraThemeTokenValue('inherit')).to.equal(false);

    // Per-mode entry where both light and dark branches fail validation is dropped cleanly.
    const dropped = parseLyraStyleRecord({
      version: 2,
      look: 'bad look!',
      tokens: {
        '--lr-theme-color-text-normal': { light: 'inherit', dark: 'url(https://example.test/x)' },
        '--lr-theme-space-m': '1rem',
      },
      accent: 'oklch(0.6 0.15 240)',
      surface: 'not-a-color-123!',
    });
    expect(dropped.look).to.equal('custom');
    expect(dropped.accent).to.equal('oklch(0.6 0.15 240)');
    expect(dropped.accentBackground).to.equal(null);

    // Hostile Proxy throwing from ownKeys is caught inside normalizeTokens without throwing.
    const throwingTokens = new Proxy({}, {
      ownKeys() { throw new Error('hostile ownKeys'); },
    });
    expect(parseLyraStyleRecord({ version: 2, tokens: throwingTokens }).lookForm).to.equal('stylesheet');

    // Non-record choice input and invalid mode fall back safely.
    const before = setLyraStyle({ mode: 'dark' });
    expect(setLyraStyle(null as unknown as LyraStyleChoices).mode).to.equal(before.mode);
    expect(setLyraStyle({ mode: 'bogus' as unknown as 'dark' }).mode).to.equal('system');
  });

  it('rejects unsafe authored reference surface colors and handles single-mode/null accent roles', () => {
    const scope = document.createElement('section');
    document.body.append(scope);
    try {
      for (const unsafe of [
        'rgb(1, 2, 3',
        'inherit',
        'currentColor',
        'light-dark(#fff, #000)',
        'var(--custom-bg)',
        'rgb(from red r g b)',
        'CanvasText',
        'not-a-color',
      ]) {
        scope.style.setProperty('--_lr-ll-color-surface-default', unsafe);
        applyLyraStyleScope(scope, { mode: 'light', accent: '#2563eb' });
        expect(scope.style.getPropertyValue('--_lr-al-color-brand-fill-loud')).to.match(/^rgb\(/);
        applyLyraStyleScope(scope, null);
      }

      // Single-mode role evaluated in the opposite mode and explicit null role.
      applyLyraStyleScope(scope, {
        mode: 'dark',
        accent: { brand: { light: '#2563eb' }, danger: null },
      });
      expect(scope.getAttribute('data-lr-accent')).to.equal('custom');
      expect(scope.style.getPropertyValue('--_lr-ad-color-brand-fill-loud')).to.equal('');

      // Authored !important reference slot survives projection when an override is added and retired.
      applyLyraStyleScope(scope, null);
      scope.style.setProperty('--_lr-ll-color-surface-default', '#f4f4f5', 'important');
      applyLyraStyleScope(scope, {
        mode: 'light',
        accent: '#2563eb',
        overrides: { '--lr-theme-color-surface-default': '#e4e4e7' },
      });
      applyLyraStyleScope(scope, { mode: 'light', accent: '#2563eb' });
      expect(scope.style.getPropertyValue('--_lr-ll-color-surface-default')).to.equal('#f4f4f5');
      expect(scope.style.getPropertyPriority('--_lr-ll-color-surface-default')).to.equal('important');
    } finally {
      applyLyraStyleScope(scope, null);
      scope.remove();
    }
  });

  it('degrades gracefully when 2D canvas rendering fails and composites alpha in direct bootstrap', () => {
    const storageKey = 'lyra-theme-canvas-boundary';
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    try {
      // First exercise normal canvas alpha-compositing, disallowed function filtering, and surface-token fallback.
      localStorage.setItem(storageKey, JSON.stringify({
        version: 2,
        mode: 'light',
        accent: 'rgba(16, 64, 180, 0.5)',
        tokens: {
          '--lr-theme-color-surface-default': '#f1f5f9',
          '--lr-theme-color-text-normal': 'url(https://example.test/blocked)',
        },
      }));
      applyLyraThemeBootstrapForTesting({ storageKey });
      expect(document.documentElement.style.getPropertyValue('--_lr-al-color-brand-fill-loud')).to.match(/^rgb\(/);
      expect(document.documentElement.style.getPropertyValue('--_lr-ll-color-text-normal')).to.equal('');

      // Simulate canvas context creation returning null: bare accents drop to none while per-mode roles survive.
      HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
      const bare = setLyraStyle({ mode: 'light', accent: '#2563eb' });
      expect(bare.accent).to.equal(null);
      expect(document.documentElement.getAttribute('data-lr-accent')).to.equal('none');

      const mixed = setLyraStyle({
        mode: 'light',
        accent: { brand: '#2563eb', danger: { light: '#dc2626', dark: '#f87171' } },
      });
      expect(mixed.accent).to.deep.equal({ danger: { light: '#dc2626', dark: '#f87171' } });
      expect(() => applyLyraThemeBootstrapForTesting({ storageKey })).to.not.throw();

      // Simulate a 2D context whose getImageData throws during bootstrap accent painting.
      HTMLCanvasElement.prototype.getContext = (() => ({
        clearRect() {},
        fillRect() {},
        fillStyle: '',
        getImageData() { throw new Error('tainted canvas'); },
      })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
      expect(() => applyLyraThemeBootstrapForTesting({ storageKey })).to.not.throw();
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
      localStorage.removeItem(storageKey);
      resetLyraStyle();
    }
  });

  it('adopts valid v1 legacy ownership lists in both direct bootstrap and runtime start', () => {
    const root = document.documentElement;
    const legacyKey = Symbol.for('@aceshooting/lyra-ui.theme-tokens.v1');
    const storageKey = 'lyra-theme-legacy-adopt';
    const token = '--lr-theme-color-text-normal';
    try {
      // Runtime start adoption via readOwnershipList / adoptLegacyOwnership.
      root.style.setProperty(token, '#222222');
      (root as unknown as Record<symbol, unknown>)[legacyKey] = [token, 'invalid-name', 42];
      startLyraStyle({ storageKey });
      expect(Object.hasOwn(root, legacyKey)).to.equal(false);
      expect(root.style.getPropertyValue(token)).to.equal('');

      // Direct bootstrap adoption of legacy token list.
      root.style.setProperty(token, '#333333');
      (root as unknown as Record<symbol, unknown>)[legacyKey] = [token, 'invalid-name'];
      applyLyraThemeBootstrapForTesting({ storageKey });
      expect(Object.hasOwn(root, legacyKey)).to.equal(false);
      expect(root.style.getPropertyValue(token)).to.equal('');
    } finally {
      Reflect.deleteProperty(root, legacyKey);
      root.style.removeProperty(token);
      localStorage.removeItem(storageKey);
      resetLyraStyle();
    }
  });

  it('adopts a legacy ownership list it cannot delete, at runtime and before paint', () => {
    const root = document.documentElement;
    const legacyKey = Symbol.for('@aceshooting/lyra-ui.theme-tokens.v1');
    const storageKey = 'lyra-theme-legacy-sealed';
    const token = '--lr-theme-color-text-normal';
    Object.defineProperty(root, legacyKey, { configurable: false, writable: true, value: [token] });
    try {
      for (const start of [() => startLyraStyle({ storageKey }), () => applyLyraThemeBootstrapForTesting({ storageKey })]) {
        root.style.setProperty(token, '#222222');
        start();
        expect(root.style.getPropertyValue(token)).to.equal('');
      }
    } finally {
      (root as unknown as Record<symbol, unknown>)[legacyKey] = undefined;
      root.style.removeProperty(token);
      localStorage.removeItem(storageKey);
      resetLyraStyle();
    }
  });

  it('replaces an ownership record with malformed entries instead of trusting any of it', () => {
    const key = Symbol.for('@aceshooting/lyra-ui.style-ownership.v1');
    for (const entry of [null, 'light', { before: 1, written: null, priority: '' }]) {
      const scope = document.createElement('section');
      Reflect.set(scope, key, { attributes: new Map([['data-theme', entry]]), properties: new Map() });
      scope.setAttribute('data-theme', 'application');
      applyLyraStyleScope(scope, { mode: 'dark' });
      expect(scope.getAttribute('data-lr-theme')).to.equal('dark');
      applyLyraStyleScope(scope, null);
      expect(scope.getAttribute('data-theme')).to.equal('application');
    }
  });

  it('falls back to legacy MediaQueryList addListener/removeListener when addEventListener is absent', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Legacy media query"></iframe>`);
    const frameDoc = frame.contentDocument!;
    const frameWin = frameDoc.defaultView!;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    let matches = false;
    let added = 0;
    let removed = 0;
    const legacyMedia = {
      get matches() { return matches; },
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addListener(listener: ((event: MediaQueryListEvent) => void) | null) {
        if (listener) {
          added += 1;
          listeners.add(listener);
        }
      },
      removeListener(listener: ((event: MediaQueryListEvent) => void) | null) {
        if (listener) {
          removed += 1;
          listeners.delete(listener);
        }
      },
      dispatchEvent() { return true; },
    } as unknown as MediaQueryList;
    const originalMatchMedia = frameWin.matchMedia;
    frameWin.matchMedia = () => legacyMedia;
    const scope = frameDoc.createElement('section');
    frameDoc.body.append(scope);
    try {
      applyLyraStyleScope(scope, { mode: 'system' });
      expect(added).to.equal(1);
      expect(scope.getAttribute('data-lr-theme')).to.equal('light');
      matches = true;
      for (const listener of [...listeners]) listener({ matches: true, media: legacyMedia.media } as MediaQueryListEvent);
      expect(scope.getAttribute('data-lr-theme')).to.equal('dark');
      applyLyraStyleScope(scope, null);
      expect(removed).to.equal(1);
    } finally {
      applyLyraStyleScope(scope, null);
      frameWin.matchMedia = originalMatchMedia;
    }
  });

  it('resolves hostStyleMode for light, dark, and absent host modes under partial restore policies', () => {
    const root = document.documentElement;
    const storageKey = 'lyra-theme-partial-host-mode';
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        version: 2,
        look: 'lyra',
        density: 'compact',
        accent: '#2563eb',
        tokens: { '--lr-theme-space-m': '1rem' },
      }));

      // Host owns mode='dark'; restore=['accent'] paints dark accent without touching look/mode.
      root.setAttribute('data-lr-mode', 'dark');
      startLyraStyle({ storageKey, restore: ['accent'] });
      expect(root.getAttribute('data-lr-mode')).to.equal('dark');
      expect(root.style.getPropertyValue('--_lr-ad-color-brand-fill-loud')).to.match(/^rgb\(/);

      // Host owns mode='light'; restore=['density'] strips look tokens and accent from root paint.
      root.setAttribute('data-lr-mode', 'light');
      startLyraStyle({ storageKey, restore: ['density'] });
      expect(root.getAttribute('data-lr-density')).to.equal('compact');

      // Absent/invalid host data-lr-mode falls back to 'system'.
      root.removeAttribute('data-lr-mode');
      startLyraStyle({ storageKey, restore: ['density'] });
      expect(root.getAttribute('data-lr-density')).to.equal('compact');
    } finally {
      localStorage.removeItem(storageKey);
      startLyraStyle();
      resetLyraStyle();
    }
  });

  it('rejects invalid size, version, look id, and mismatched nested fields in importLyraStyle', () => {
    expect(() => importLyraStyle(123 as unknown as string)).to.throw(TypeError, 'Invalid style preset size');
    expect(() => importLyraStyle(' '.repeat(2_097_153))).to.throw(TypeError, 'Invalid style preset size');
    expect(() => importLyraStyle('[]')).to.throw(TypeError, 'Invalid style preset');
    expect(() => importLyraStyle('null')).to.throw(TypeError, 'Invalid style preset');
    expect(() => importLyraStyle(JSON.stringify({ version: 1, look: 'shadcn' }))).to.throw(TypeError, 'Invalid style preset');
    expect(() => importLyraStyle(JSON.stringify({ version: 2, look: 'BAD LOOK' }))).to.throw(TypeError, 'Invalid style preset');

    // Valid exported preset round-trips, while changing a nested object field to a mismatched primitive fails.
    setLyraStyle({ mode: 'dark', overrides: { '--lr-theme-color-text-normal': { light: '#111111', dark: '#eeeeee' } } });
    const exported = JSON.parse(exportLyraStyle()) as Record<string, unknown>;
    expect(importLyraStyle(JSON.stringify(exported)).mode).to.equal('dark');
    exported['overrides'] = { '--lr-theme-color-text-normal': { light: '#111111', dark: null, extra: '#222222' } };
    expect(() => importLyraStyle(JSON.stringify(exported))).to.throw(TypeError, 'Invalid style preset fields');
    exported['overrides'] = 'not-a-record';
    expect(() => importLyraStyle(JSON.stringify(exported))).to.throw(TypeError, 'Invalid style preset fields');
    expect(getLyraStyle().mode).to.equal('dark');
  });

  it('rejects an importLyraStyle preset whose scalar field only normalizes to its canonical value', () => {
    setLyraStyle({ mode: 'dark' });
    const exported = JSON.parse(exportLyraStyle()) as Record<string, unknown>;
    // The retired 'auto' spelling still restores as 'system' from storage, but a preset must be canonical.
    exported['mode'] = 'auto';
    expect(() => importLyraStyle(JSON.stringify(exported))).to.throw(TypeError, 'Invalid style preset fields');
    exported['mode'] = 'system';
    expect(importLyraStyle(JSON.stringify(exported)).mode).to.equal('system');
    expect(getLyraStyle().mode).to.equal('system');
  });

  it('treats an accent record that names no semantic role as no accent', () => {
    setLyraStyle({ accent: { brand: '#123456' } });
    expect(getLyraStyle().accentName).to.equal(null);
    setLyraStyle({ accent: { highlight: '#123456' } as never });
    expect([getLyraStyle().accent, getLyraStyle().accentName]).to.deep.equal([null, null]);
  });

  it('rejects proxies with throwing getPrototypeOf traps and forged prototypes cleanly', () => {
    const throwingProto = new Proxy({}, {
      getPrototypeOf() { throw new Error('hostile getPrototypeOf'); },
    });
    expect(() => defineLyraLook({ id: 'hostile-proto', tokens: throwingProto as never }))
      .to.throw(TypeError, 'Invalid look tokens');
    expect(parseLyraStyleRecord({ version: 2, tokens: throwingProto }).lookForm).to.equal('stylesheet');
    const before = setLyraStyle({ mode: 'dark' });
    expect(setLyraStyle(throwingProto as unknown as LyraStyleChoices).mode).to.equal(before.mode);
    expect(setLyraStyle({ accent: throwingProto as never }).accent).to.equal(null);

    const forgedProto = Object.assign(Object.create(null) as Record<string, unknown>, { constructor: Object });
    const forgedRecord = Object.assign(Object.create(forgedProto) as Record<string, unknown>, { '--lr-theme-space-m': '1rem' });
    expect(() => defineLyraLook({ id: 'forged-proto', tokens: forgedRecord as never }))
      .to.throw(TypeError, 'Invalid look tokens');
  });
});
