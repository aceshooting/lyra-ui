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
});
