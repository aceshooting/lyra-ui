import { expect } from '@open-wc/testing';
import {
  applyLyraThemeBootstrapForTesting,
  createLyraThemeBootstrap,
  getLyraStyle,
  resetLyraStyle,
  setLyraStyle,
  startLyraStyle,
} from './theme.js';

describe('style profile storage', () => {
  const key = 'theme storage test';
  const storage = { type: 'cookie', secure: false, maxAge: 300 } as const;

  let originalSheets: CSSStyleSheet[];
  before(async () => {
    originalSheets = document.adoptedStyleSheets;
    const sheets = await Promise.all(['theme.css', 'density.css', 'accents.css', 'looks/shadcn.css', 'surfaces/glass.css'].map(async path => {
      const response = await fetch(new URL('../' + path, import.meta.url));
      if (!response.ok) throw new Error('Missing fixture stylesheet ' + path);
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(await response.text());
      return sheet;
    }));
    document.adoptedStyleSheets = [...originalSheets, ...sheets];
  });
  after(() => { document.adoptedStyleSheets = originalSheets; });
  afterEach(() => {
    document.cookie = encodeURIComponent(key) + '=; Path=/; Max-Age=0';
    localStorage.removeItem(key);
    startLyraStyle();
  });

  it('restores a legacy cookie in both paint phases and writes only the cookie', () => {
    const record = JSON.stringify({ version: 1, mode: 'dark', accent: '#aabbcc' });
    document.cookie = encodeURIComponent(key) + '=' + encodeURIComponent(record) + '; Path=/';
    localStorage.setItem(key, '{"mode":"light"}');
    new Function(createLyraThemeBootstrap({ storageKey: key, storage }))();
    expect(document.documentElement.getAttribute('data-lr-mode')).to.equal('dark');
    expect(startLyraStyle({ storageKey: key, storage }).mode).to.equal('dark');
    expect(document.cookie).to.include(encodeURIComponent(record));
    setLyraStyle({ mode: 'light' });
    expect(getLyraStyle().mode).to.equal('light');
    expect(document.cookie).to.include(encodeURIComponent('"mode":"light"'));
    expect(localStorage.getItem(key)).to.equal('{"mode":"light"}');
  });

  it('isolates failed writes and switches same-key adapters on direct setters', () => {
    const readOnly = { get: () => '{"mode":"light"}' };
    startLyraStyle({ storageKey: key, storage: readOnly });
    setLyraStyle({ mode: 'dark' });
    expect(getLyraStyle().mode).to.equal('dark');
    const records = new Map<string, string>();
    const adapter = { get: (name: string) => records.get(name) ?? null, set: (name: string, value: string) => { records.set(name, value); } };
    expect(setLyraStyle({ density: 'touch' }, { storage: adapter }).mode).to.equal('system');
    expect(JSON.parse(records.get(key)!).density).to.equal('touch');
    expect(startLyraStyle({ storageKey: key, storage: readOnly }).mode).to.equal('light');
    expect(localStorage.getItem(key)).to.equal(null);
  });
  const hasCookie = () => document.cookie.split(';').some(entry => entry.trimStart().startsWith(encodeURIComponent(key) + '='));

  it('writes a session cookie with the requested SameSite policy and restores it', () => {
    const session = { type: 'cookie', sameSite: 'Strict', secure: false, path: '/' } as const;
    startLyraStyle({ storageKey: key, storage: session });
    setLyraStyle({ mode: 'dark' });
    expect(hasCookie()).to.equal(true);
    startLyraStyle();
    expect(startLyraStyle({ storageKey: key, storage: session }).mode).to.equal('dark');
  });

  for (const [name, settings] of [
    ['SameSite=None without Secure', { sameSite: 'None', secure: false }],
    ['a zero Max-Age', { secure: false, maxAge: 0 }],
    ['a fractional Max-Age', { secure: false, maxAge: 1.5 }],
    ['a relative path', { secure: false, path: 'settings' }],
    ['a path carrying a cookie separator', { secure: false, path: '/a;b' }],
    ['a malformed domain', { secure: false, domain: 'bad domain' }],
    ['an unknown SameSite value', { secure: false, sameSite: 'Loose' }],
  ] as const) {
    it(`keeps the session choice but writes no cookie for ${name}`, () => {
      const invalid = { type: 'cookie', ...settings } as unknown as typeof storage;
      startLyraStyle({ storageKey: key, storage: invalid });
      expect(() => setLyraStyle({ mode: 'dark' })).not.to.throw();
      expect(getLyraStyle().mode).to.equal('dark');
      expect(hasCookie()).to.equal(false);
      expect(localStorage.getItem(key)).to.equal(null);
    });
  }

  it('keeps the session choice when the browser rejects a well-formed cookie for another domain', () => {
    startLyraStyle({ storageKey: key, storage: { type: 'cookie', domain: 'example.invalid', sameSite: 'Strict', secure: true, maxAge: 60 } });
    expect(() => setLyraStyle({ mode: 'dark' })).not.to.throw();
    expect(getLyraStyle().mode).to.equal('dark');
    expect(hasCookie()).to.equal(false);
  });

  it('exercises direct bootstrap cookie reads, theme-color meta sync, option axes, and resolver-active token branches', () => {
    const otherCookie = 'unrelated-style-cookie';
    const managedMeta = () => document.head.querySelector<HTMLMetaElement>('meta[data-lr-theme-color]');
    try {
      // Missing target cookie with another cookie present falls back to defaults and creates managed theme-color meta.
      document.cookie = `${otherCookie}=1; Path=/`;
      applyLyraThemeBootstrapForTesting({ storageKey: key, storage, themeColorMeta: true });
      expect(managedMeta()?.content).to.be.a('string').and.not.equal('');

      // Cookie record with runtime tokens (density + follow + per-mode surface), custom accent, and chartPalette.
      const saved = JSON.stringify({
        version: 2,
        mode: 'light',
        look: 'custom-direct',
        density: 'compact',
        treatment: 'solid',
        chartPalette: 'material',
        accent: '#2563eb',
        surface: { light: '#f8fafc', dark: '#0f172a' },
        tokens: {
          '--lr-theme-space-m': '1rem',
          '--lr-theme-form-control-height-m': '2.5rem',
          '--lr-theme-color-brand-fill-loud': '#1d4ed8',
          '--lr-theme-color-neutral-fill-loud': 'var(--lr-theme-color-brand-fill-loud)',
          '--lr-theme-color-text-normal': { light: '#111827', dark: '#f9fafb' },
          '--lr-theme-color-on-strong-overlay': '#888888',
          '--lr-theme-terminal-color-ansi-green': '#22c55e',
          '--lr-theme-terminal-bg-ansi-black': '#111111',
        },
      });
      document.cookie = `${encodeURIComponent(key)}=${encodeURIComponent(saved)}; Path=/`;

      // With theme.css adopted (resolver === 1), direct bootstrap emits styleResolvedInput & styleBranch expressions.
      applyLyraThemeBootstrapForTesting({
        storageKey: key,
        storage,
        themeColorMeta: { token: '--lr-theme-color-surface-raised' },
      });
      expect(document.documentElement.getAttribute('data-lr-chart-palette')).to.equal('material');
      expect(document.documentElement.style.getPropertyValue('--lr-theme-space-m')).to.include('--_lr-density-space');
      expect(document.documentElement.style.getPropertyValue('--lr-theme-form-control-height-m')).to.include('--_lr-density-control');
      expect(document.documentElement.style.getPropertyValue('--lr-theme-color-neutral-fill-loud')).to.include('--_lr-fl-');
      expect(document.documentElement.style.getPropertyValue('--lr-theme-color-brand-fill-loud')).to.include('--_lr-al-');
      expect(managedMeta()?.content).to.be.a('string').and.not.equal('');

      // Partial restore picking mode + chartPalette preserves host axes and cleans up owned option attributes on change.
      const updated = JSON.stringify({ version: 2, mode: 'dark', chartPalette: 'lyra' });
      document.cookie = `${encodeURIComponent(key)}=${encodeURIComponent(updated)}; Path=/`;
      applyLyraThemeBootstrapForTesting({ storageKey: key, storage, restore: ['mode', 'chartPalette'] });
      expect(document.documentElement.getAttribute('data-lr-mode')).to.equal('dark');
      expect(document.documentElement.getAttribute('data-lr-chart-palette')).to.equal('lyra');
      const cleared = JSON.stringify({ version: 2, mode: 'light' });
      document.cookie = `${encodeURIComponent(key)}=${encodeURIComponent(cleared)}; Path=/`;
      applyLyraThemeBootstrapForTesting({ storageKey: key, storage, restore: ['mode', 'chartPalette'] });
      expect(document.documentElement.hasAttribute('data-lr-chart-palette')).to.equal(false);
    } finally {
      startLyraStyle({ themeColorMeta: false });
      document.cookie = `${otherCookie}=; Path=/; Max-Age=0`;
      resetLyraStyle();
    }
  });

  it('supports storageKey-only or storage-only setLyraStyle options and refreshes default opacity after failed persistence', () => {
    const records = new Map<string, string>();
    const adapter = {
      get: (name: string) => records.get(name) ?? null,
      set: (name: string, value: string) => { records.set(name, value); },
    };
    const readOnly = { get: () => null };
    const altKey = `${key}-alt`;
    try {
      // storageKey-only preserves existing adapter; storage-only preserves existing key.
      startLyraStyle({ storageKey: key, storage: adapter });
      setLyraStyle({ mode: 'dark' }, { storageKey: altKey });
      expect(JSON.parse(records.get(altKey)!).mode).to.equal('dark');

      const recordsTwo = new Map<string, string>();
      const adapterTwo = {
        get: (name: string) => recordsTwo.get(name) ?? null,
        set: (name: string, value: string) => { recordsTwo.set(name, value); },
      };
      setLyraStyle({ mode: 'light' }, { storage: adapterTwo });
      expect(JSON.parse(recordsTwo.get(altKey)!).mode).to.equal('light');

      // After a persistence failure without explicit opacity, startLyraStyle adopts new defaults and falls back to DEFAULT_STYLE.
      startLyraStyle({ storageKey: key, storage: readOnly });
      setLyraStyle({ mode: 'dark' });
      expect(startLyraStyle({ storageKey: key, storage: readOnly, defaults: { surfaceOpacity: 0.45 } }).surfaceOpacity).to.equal(0.45);
      expect(startLyraStyle({ storageKey: key, storage: readOnly }).surfaceOpacity).to.equal(0.6);
    } finally {
      localStorage.removeItem(altKey);
      resetLyraStyle();
    }
  });
});
