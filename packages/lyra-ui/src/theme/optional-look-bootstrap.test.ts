import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { exportLyraStyle, getLyraStyle, importLyraStyle, lyraThemeBootstrap, selectLyraLook, setLyraStyle, startLyraStyle } from './theme.js';

const loaderUrl = new URL('./optional-look-bootstrap.mjs', import.meta.url);
const looks = new URL('../looks/', import.meta.url).href;
const theme = new URL('../theme.css', import.meta.url).href;
const loaderKey = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');

interface FixtureLoader {
  failed: string;
  pending: string;
  ensure(look: string): Promise<boolean> | undefined;
}

function deferredLoad() {
  let resolve!: (loaded: boolean) => void;
  const promise = new Promise<boolean>(complete => { resolve = complete; });
  return { promise, resolve };
}

for (const failure of [false, true]) {
  it(`holds visible content under strict CSP until a delayed stylesheet ${failure ? 'fails' : 'loads'}`, async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Style preview"></iframe>`);
    const base = `/__lyra-look/${crypto.randomUUID()}/`;
    const release = () => fetch(`${base}${failure ? 'fail' : 'release'}`);
    frame.src = `${base}page`;
    try {
      await waitUntil(() => !!frame.contentDocument?.querySelector('main'));
      const doc = frame.contentDocument!;
      const main = doc.querySelector('main')!;
      expect(doc.documentElement.style.display).to.equal('none');
      expect(main.getClientRects().length).to.equal(0);
      expect(doc.querySelectorAll('link[href$="/terminal.css"]').length).to.equal(1);
      await waitUntil(async () => (await (await release()).text()) === 'released');
      await waitUntil(() => main.getClientRects().length > 0, 'the app content becomes visible');
      expect(doc.documentElement.getAttribute('data-lr-look')).to.equal(failure ? 'shadcn' : 'terminal');
      expect(doc.defaultView!.getComputedStyle(doc.documentElement).getPropertyValue('--_lr-look-installed').trim())
        .to.equal(failure ? 'shadcn-1' : 'terminal-1');
    } finally {
      await release();
    }
  });
}

async function loadPage(look: string, stylesBase = looks, restore = 'all') {
  const response = await fetch(loaderUrl);
  expect(response.ok).to.equal(true);
  const loaderScript = await response.text();
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Style preview"></iframe>`);
  const key = 'lyra-test-optional-look';
  const previous = localStorage.getItem(key);
  localStorage.setItem(key, JSON.stringify({ version: 2, look, mode: 'light' }));
  try {
    const loaded = new Promise<void>(resolve => frame.addEventListener('load', () => resolve(), { once: true }));
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8">
      <script data-lr-theme-storage-key="${key}" data-lr-theme-restore="${restore}" data-lr-look-styles-base="${stylesBase}">
      ${lyraThemeBootstrap};${loaderScript}
      document.documentElement.dataset.initialDisplay = document.documentElement.style.display;
      </script>
      <link rel="stylesheet" href="${theme}">
      </head><body>Content</body></html>`;
    await loaded;
    const document = frame.contentDocument!;
    await waitUntil(() => document.documentElement.style.display !== 'none', 'the look gate is cleared');
    return {
      root: document.documentElement,
      document,
      loader: (document as unknown as Record<symbol, FixtureLoader>)[loaderKey]!,
    };
  } finally {
    if (previous === null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
  }
}

it('loads only the saved stylesheet before revealing the page and deduplicates later selections', async () => {
  const { document, root, loader } = await loadPage('terminal');
  const lookSheets = () => Array.from(document.querySelectorAll<HTMLLinkElement>('link'))
    .filter(link => link.href.startsWith(looks)).map(link => new URL(link.href).pathname.split('/').at(-1));
  expect(root.dataset['initialDisplay']).to.equal('none');
  expect(document.defaultView!.getComputedStyle(root).getPropertyValue('--_lr-look-installed').trim()).to.equal('terminal-1');
  expect(lookSheets()).to.deep.equal(['terminal.css']);
  expect(await loader.ensure('terminal')).to.equal(true);
  const next = loader.ensure('material');
  expect(loader.ensure('material') === next).to.equal(true);
  expect(await next).to.equal(true);
  expect(lookSheets()).to.deep.equal(['terminal.css', 'material.css']);
  expect(loader.ensure('https://example.test/unknown.css')).to.equal(undefined);
});

it('reveals the bundled look when the saved stylesheet request fails', async () => {
  const { loader, root } = await loadPage('material', new URL('../nonexistent-looks/', import.meta.url).href);
  expect(root.dataset['initialDisplay']).to.equal('none');
  expect(root.getAttribute('data-lr-look')).to.equal('shadcn');
  expect(loader.failed).to.equal('material');
});

it('performs no startup load when the look axis is host-owned', async () => {
  const { document, root, loader } = await loadPage('terminal', looks, 'mode');
  expect(root.dataset['initialDisplay']).to.equal('');
  expect(document.querySelectorAll('link').length).to.equal(1);
  expect(loader.failed).to.equal('');
});

it('commits only the newest loaded look and preserves intervening style changes', async () => {
  const doc = document as unknown as Record<symbol, FixtureLoader | undefined>;
  const previousLoader = doc[loaderKey];
  const cached = localStorage.getItem('lyra-theme');
  const previous = getLyraStyle();
  const older = deferredLoad();
  const latest = deferredLoad();
  const previousSheets = document.adoptedStyleSheets;
  const sheets = await Promise.all([theme, new URL('data.css', looks)].map(async url => {
    const response = await fetch(url);
    expect(response.ok).to.equal(true);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await response.text());
    return sheet;
  }));
  document.adoptedStyleSheets = [...previousSheets, ...sheets];
  doc[loaderKey] = {
    failed: '',
    pending: '',
    ensure: look => look === 'terminal' ? older.promise : latest.promise,
  };
  try {
    setLyraStyle({ look: 'shadcn' });
    const preset = exportLyraStyle();
    const terminal = selectLyraLook('terminal');
    const data = selectLyraLook('data');
    setLyraStyle({ mode: 'dark' });
    expect(getLyraStyle().look).to.equal('shadcn');
    latest.resolve(true);
    expect((await data)?.style.look).to.equal('data');
    expect(getLyraStyle().mode).to.equal('dark');
    older.resolve(true);
    expect(await terminal).to.equal(null);
    expect(getLyraStyle().look).to.equal('data');

    const pending = selectLyraLook('terminal');
    importLyraStyle(preset);
    expect(await pending).to.equal(null);
    expect(getLyraStyle().look).to.equal('shadcn');
    expect(exportLyraStyle()).to.equal(preset);
  } finally {
    if (previousLoader) doc[loaderKey] = previousLoader;
    else delete doc[loaderKey];
    setLyraStyle({ look: previous.look, mode: previous.mode });
    if (cached === null) localStorage.removeItem('lyra-theme');
    else localStorage.setItem('lyra-theme', cached);
    document.adoptedStyleSheets = previousSheets;
  }
});


it('keeps the bundled look after startup failure until a selection retry succeeds', async () => {
  const doc = document as unknown as Record<symbol, FixtureLoader | undefined>;
  const oldLoader = doc[loaderKey];
  const oldRecord = localStorage.getItem('lyra-theme');
  const previous = getLyraStyle();
  const root = document.documentElement;
  const previousSheets = document.adoptedStyleSheets;
  const material = new CSSStyleSheet();
  const response = await fetch(new URL('material.css', looks));
  expect(response.ok).to.equal(true);
  material.replaceSync(await response.text());
  let loaded = false;
  const loader: FixtureLoader = {
    failed: 'material',
    pending: '',
    async ensure(look) {
      if (look !== 'material' || !loaded) return false;
      this.failed = '';
      return true;
    },
  };
  doc[loaderKey] = loader;
  try {
    localStorage.setItem('lyra-theme', JSON.stringify({ version: 2, look: 'material', mode: 'light' }));
    startLyraStyle();
    expect(root.getAttribute('data-lr-look')).to.equal('shadcn');
    expect(await selectLyraLook('material')).to.equal(null);
    expect(root.getAttribute('data-lr-look')).to.equal('shadcn');

    loaded = true;
    document.adoptedStyleSheets = [...previousSheets, material];
    const retry = await selectLyraLook('material');
    expect(retry?.changed).to.deep.equal(['look']);
    expect(root.getAttribute('data-lr-look')).to.equal('material');
    expect(getComputedStyle(root).getPropertyValue('--_lr-look-installed').trim()).to.equal('material-1');
  } finally {
    if (oldLoader) doc[loaderKey] = oldLoader;
    else delete doc[loaderKey];
    setLyraStyle({ look: previous.look, mode: previous.mode });
    if (oldRecord === null) localStorage.removeItem('lyra-theme');
    else localStorage.setItem('lyra-theme', oldRecord);
    document.adoptedStyleSheets = previousSheets;
    startLyraStyle();
  }
});
