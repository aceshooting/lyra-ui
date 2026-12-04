import { expect } from '@open-wc/testing';
import { createLyraThemeBootstrap, getLyraStyle, setLyraStyle, startLyraStyle } from './theme.js';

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
});
