import { expect, oneEvent, waitUntil } from '@open-wc/testing';
import { applyLyraStyleScope, createLyraThemeBootstrap, setLyraStyle, startLyraStyle } from './theme.js';
import { setColorScheme } from '../../test/wtr-media.js';

const key = 'lyra-chrome-test';
const managed = () => document.head.querySelector<HTMLMetaElement>('meta[data-lr-theme-color]');
const fallback = (color: string, media?: string) => {
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = color;
  if (media) meta.media = media;
  document.head.append(meta);
  return meta;
};

describe('document browser chrome color', () => {
  const root = document.documentElement;
  let previousSheets: CSSStyleSheet[];
  let themeSheet: CSSStyleSheet;
  before(async () => {
    const response = await fetch(new URL('../theme.css', import.meta.url));
    if (!response.ok) throw new Error('Missing document theme stylesheet.');
    themeSheet = new CSSStyleSheet();
    themeSheet.replaceSync(await response.text());
  });
  let previous: string | null;
  let attributes: [string, string][];
  let fallbacks: HTMLMetaElement[];
  beforeEach(() => {
    previousSheets = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...previousSheets, themeSheet];
    attributes = [...root.attributes].map(attr => [attr.name, attr.value]);
    previous = localStorage.getItem(key);
    localStorage.removeItem(key);
    fallbacks = [fallback('#eee', '(prefers-color-scheme: light)'), fallback('#111', '(prefers-color-scheme: dark)')];
  });
  afterEach(async () => {
    startLyraStyle({ storageKey: key, themeColorMeta: false });
    await setColorScheme('no-preference');
    startLyraStyle();
    for (const attr of [...root.attributes]) root.removeAttribute(attr.name);
    for (const [name, value] of attributes) root.setAttribute(name, value);
    document.adoptedStyleSheets = previousSheets;
    for (const meta of fallbacks) meta.remove();
    if (previous === null) localStorage.removeItem(key); else localStorage.setItem(key, previous);
  });

  it('creates only on opt-in, reads the actual cascade before notifying and releases host fallbacks', () => {
    startLyraStyle({ storageKey: key });
    expect(managed() === null).to.equal(true);
    root.style.setProperty('--lr-color-surface', 'color-mix(in srgb, red 25%, blue)');
    setLyraStyle({}, { themeColorMeta: 'surface' });
    const first = managed()!;
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--lr-color-surface)';
    document.body.append(probe);
    try {
      const expected = getComputedStyle(probe).backgroundColor;
      expect(first.content).to.equal(expected);
      expect(document.head.querySelector('meta[name="theme-color"]') === first).to.equal(true);
      applyLyraStyleScope(probe, { overrides: { '--lr-theme-color-surface-default': '#00ff00' } });
      expect(managed()!.content).to.equal(expected);
    } finally { applyLyraStyleScope(probe, null); probe.remove(); }
    root.style.setProperty('--lr-color-surface', 'rgb(9 17 33)');
    let announced = '';
    window.addEventListener('lr-style-change', () => { announced = managed()!.content; }, { once: true });
    setLyraStyle({ mode: 'dark' });
    expect(announced).to.equal('rgb(9, 17, 33)');
    expect(managed() === first).to.equal(true);
    expect(localStorage.getItem(key)).not.to.include('themeColorMeta');
    setLyraStyle({}, { themeColorMeta: false });
    expect(managed() === null).to.equal(true);
    expect(fallbacks.map(meta => [meta.content, meta.media])).to.deep.equal([
      ['#eee', '(prefers-color-scheme: light)'], ['#111', '(prefers-color-scheme: dark)'],
    ]);
    setLyraStyle({ mode: 'light' });
    expect(managed() === null).to.equal(true);
  });

  it('falls back for an unsupported surface and honors a new author media color after release', () => {
    root.style.setProperty('--lr-color-surface', 'not-a-css-color');
    startLyraStyle({ storageKey: key, defaults: { look: 'shadcn', mode: 'dark' }, themeColorMeta: true });
    const owned = managed()!;
    expect(owned.content).to.equal('rgb(10, 10, 10)');
    const newest = fallback('#497654', '(orientation: landscape)');
    fallbacks.push(newest);
    document.head.insertBefore(newest, owned);
    root.style.setProperty('--lr-color-surface', '#17232f');
    setLyraStyle({});
    expect(document.head.querySelector('meta[name="theme-color"]') === owned).to.equal(true);
    expect(owned.content).to.equal('rgb(23, 35, 47)');
    newest.content = '#123456';
    startLyraStyle({ storageKey: key, themeColorMeta: false });
    expect(document.head.querySelector('meta[name="theme-color"]') === newest).to.equal(true);
    expect(newest.content).to.equal('#123456');
    expect(newest.media).to.equal('(orientation: landscape)');
  });

  it('keeps a bootstrap-inserted tag in sync when the start omits the policy', () => {
    // The opted-in classic bootstrap leaves this managed tag with its first-paint color.
    const bootstrapped = document.createElement('meta');
    bootstrapped.setAttribute('data-lr-theme-color', '');
    bootstrapped.name = 'theme-color';
    bootstrapped.content = 'rgb(1, 2, 3)';
    document.head.prepend(bootstrapped);
    root.style.setProperty('--lr-color-surface', 'rgb(40 50 60)');
    startLyraStyle({ storageKey: key });
    expect(managed() === bootstrapped).to.equal(true);
    expect(bootstrapped.content).to.equal('rgb(40, 50, 60)');
    root.style.setProperty('--lr-color-surface', 'rgb(70 80 90)');
    setLyraStyle({ mode: 'dark' });
    expect(bootstrapped.content).to.equal('rgb(70, 80, 90)');
    startLyraStyle({ storageKey: key, themeColorMeta: false });
    expect(bootstrapped.isConnected).to.equal(false);
    startLyraStyle({ storageKey: key });
    setLyraStyle({ mode: 'light' });
    expect(managed() === null).to.equal(true);
  });

  it('tracks both branches of a surface override on system-mode changes', async () => {
    await setColorScheme('light');
    startLyraStyle({ storageKey: key, themeColorMeta: true });
    setLyraStyle({ mode: 'system', overrides: { '--lr-theme-color-surface-default': { light: '#112233', dark: '#556677' } } });
    expect(managed()!.content).to.equal('rgb(17, 34, 51)');
    await setColorScheme('dark');
    await waitUntil(() => managed()!.content === 'rgb(85, 102, 119)');
  });

  it('paints from the look in a classic head script, then reads later styles before startup', async () => {
    const frame = document.createElement('iframe');
    const script = createLyraThemeBootstrap({ storageKey: key, defaults: { look: 'material', mode: 'dark' }, themeColorMeta: true });
    expect(createLyraThemeBootstrap()).not.to.include('data-lr-theme-color');
    frame.srcdoc = `<!doctype html><head><script>${script}</script>
      <script>document.documentElement.dataset.initial = document.querySelector('meta[data-lr-theme-color]').content</script>
      <style>:root{--lr-color-surface:rgb(8 32 64)}</style></head><body></body>`;
    const loaded = oneEvent(frame, 'load');
    document.body.append(frame);
    try {
      await loaded;
      const doc = frame.contentDocument!;
      expect(doc.documentElement.dataset['initial']).to.equal('rgb(24, 18, 15)');
      expect(doc.querySelector<HTMLMetaElement>('meta[data-lr-theme-color]')!.content).to.equal('rgb(8, 32, 64)');
    } finally { frame.remove(); }
  });

  it('reads an author page-background token in light and dark, falling back to the surface', async () => {
    await setColorScheme('light');
    root.style.setProperty('--lr-color-surface', 'rgb(1 2 3)');
    root.style.setProperty('--test-page-bg', 'rgb(200 210 220)');
    startLyraStyle({ storageKey: key, themeColorMeta: { token: '--test-page-bg' } });
    expect(managed()!.content).to.equal('rgb(200, 210, 220)');
    root.style.setProperty('--test-page-bg', 'rgb(5 6 7)');
    setLyraStyle({ mode: 'dark' });
    expect(managed()!.content).to.equal('rgb(5, 6, 7)');
    // The runtime follows a policy-less start with the token the managed tag recorded.
    startLyraStyle({ storageKey: key });
    expect(managed()!.content).to.equal('rgb(5, 6, 7)');
    root.style.removeProperty('--test-page-bg');
    setLyraStyle({});
    expect(managed()!.content).to.equal('rgb(1, 2, 3)');
    startLyraStyle({ storageKey: key, themeColorMeta: true });
    root.style.setProperty('--test-page-bg', 'rgb(9 9 9)');
    setLyraStyle({});
    expect(managed()!.content).to.equal('rgb(1, 2, 3)');
  });

  it('applies the token in the first-paint script and ignores a malformed token', async () => {
    const script = createLyraThemeBootstrap({ storageKey: key, themeColorMeta: { token: '--page-bg' } });
    expect(script).to.include('"--page-bg"');
    expect(createLyraThemeBootstrap({ themeColorMeta: { token: 'x;y' } })).not.to.include('x;y');
    const frame = document.createElement('iframe');
    frame.srcdoc = `<!doctype html><head><style>:root{--lr-color-surface:rgb(1 2 3);--page-bg:rgb(30 40 50)}</style>
      <script>${script}</script></head><body></body>`;
    const loaded = oneEvent(frame, 'load');
    document.body.append(frame);
    try {
      await loaded;
      expect(frame.contentDocument!.querySelector<HTMLMetaElement>('meta[data-lr-theme-color]')!.content).to.equal('rgb(30, 40, 50)');
    } finally { frame.remove(); }
  });
});
