import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { exportLyraStyle, getLyraStyle, importLyraStyle, lyraThemeBootstrap, selectLyraLook, selectLyraStyle, selectLyraStyleChange, selectLyraStyleDefaults, setLyraStyle, startLyraStyle } from './theme.js';

const loaderUrl = new URL('./optional-look-bootstrap.mjs', import.meta.url);
const looks = new URL('../looks/', import.meta.url).href;
const theme = new URL('../theme.css', import.meta.url).href;
const loaderKey = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');

interface FixtureLoader {
  ensureField?(field: string, value: string): Promise<boolean> | undefined;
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

it('falls back to restoring all sheets when data-lr-theme-restore is blank or contains only unknown tokens', async () => {
  for (const restore of ['', '   ', 'bogus MODE']) {
    const { document, root } = await loadPage('terminal', looks, restore);
    expect(root.dataset['initialDisplay'], JSON.stringify(restore)).to.equal('none');
    expect(
      document.defaultView!.getComputedStyle(root).getPropertyValue('--_lr-look-installed').trim(),
      JSON.stringify(restore),
    ).to.equal('terminal-1');
  }
});

it('keeps stylesheet axes host-owned when data-lr-theme-restore names only option axes', async () => {
  for (const restore of ['motion', 'chartPalette']) {
    const { document, root, loader } = await loadPage('terminal', looks, restore);
    expect(root.dataset['initialDisplay'], restore).to.equal('');
    expect(document.querySelectorAll('link').length, restore).to.equal(1);
    expect(loader.failed, restore).to.equal('');
  }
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
    expect((await data).look).to.equal('data');
    expect(getLyraStyle().mode).to.equal('dark');
    older.resolve(true);
    expect((await terminal).look, 'a replaced choice resolves with the look that won').to.equal('data');
    expect(getLyraStyle().look).to.equal('data');

    const pending = selectLyraLook('terminal');
    importLyraStyle(preset);
    expect((await pending).look).to.equal('shadcn');
    expect(getLyraStyle().look).to.equal('shadcn');
    expect(exportLyraStyle()).to.equal(preset);

    const slow = deferredLoad();
    doc[loaderKey] = { failed: '', pending: '', ensure: look => look === 'terminal' ? Promise.resolve(true) : slow.promise };
    const replaced = selectLyraLook('terminal');
    const newer = selectLyraLook('data');
    expect((await replaced).look, 'the previous look while the newer sheet loads').to.equal('shadcn');
    slow.resolve(true);
    expect((await newer).look).to.equal('data');
  } finally {
    if (previousLoader) doc[loaderKey] = previousLoader;
    else delete doc[loaderKey];
    setLyraStyle({ look: previous.look, mode: previous.mode });
    if (cached === null) localStorage.removeItem('lyra-theme');
    else localStorage.setItem('lyra-theme', cached);
    document.adoptedStyleSheets = previousSheets;
  }
});


it('resolves a replaced look even when its stylesheet fails, and rejects only the current choice', async () => {
  const doc = document as unknown as Record<symbol, FixtureLoader | undefined>;
  const oldLoader = doc[loaderKey];
  const stored = localStorage.getItem('lyra-theme');
  const previous = exportLyraStyle();
  let load = deferredLoad();
  doc[loaderKey] = { failed: '', pending: '', ensure: look => look === 'lyra' ? undefined : load.promise };
  try {
    setLyraStyle({ look: 'lyra', mode: 'light' });
    const replaced = selectLyraLook('terminal');
    const newer = selectLyraLook('lyra');
    load.resolve(false);
    expect((await replaced).look).to.equal('lyra');
    expect((await newer).look).to.equal('lyra');

    load = deferredLoad();
    const current = selectLyraLook('data');
    load.resolve(false);
    let error: unknown;
    try { await current; } catch (reason) { error = reason; }
    expect(error instanceof Error).to.equal(true);
    expect(getLyraStyle().look).to.equal('lyra');
  } finally {
    if (oldLoader) doc[loaderKey] = oldLoader;
    else delete doc[loaderKey];
    importLyraStyle(previous);
    if (stored === null) localStorage.removeItem('lyra-theme');
    else localStorage.setItem('lyra-theme', stored);
  }
});

it('returns a promise and applies the look in the same task when the page has no sheet loader', async () => {
  const doc = document as unknown as Record<symbol, FixtureLoader | undefined>;
  const oldLoader = doc[loaderKey];
  const stored = localStorage.getItem('lyra-theme');
  const previous = exportLyraStyle();
  delete doc[loaderKey];
  try {
    setLyraStyle({ look: 'shadcn' });
    const selection = selectLyraLook('lyra');
    expect(getLyraStyle().look, 'applied before the promise settles').to.equal('lyra');
    expect(selection instanceof Promise).to.equal(true);
    expect((await selection).look).to.equal('lyra');
    expect((await selectLyraLook('lyra')).look, 'choosing the current look again').to.equal('lyra');
  } finally {
    if (oldLoader) doc[loaderKey] = oldLoader;
    importLyraStyle(previous);
    if (stored === null) localStorage.removeItem('lyra-theme');
    else localStorage.setItem('lyra-theme', stored);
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
    let error: unknown;
    try { await selectLyraLook('material'); } catch (reason) { error = reason; }
    expect(String(error)).to.contain('look');
    expect((error as { axis?: string }).axis).to.equal('look');
    expect(root.getAttribute('data-lr-look')).to.equal('shadcn');

    loaded = true;
    document.adoptedStyleSheets = [...previousSheets, material];
    expect((await selectLyraLook('material')).look).to.equal('material');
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

it('applies a selection atomically and preserves newer writes to individual fields', async () => {
  const doc = document as unknown as Record<symbol, FixtureLoader | undefined>;
  const oldLoader = doc[loaderKey];
  const stored = localStorage.getItem('lyra-theme');
  const previous = exportLyraStyle();
  let load = deferredLoad();
  doc[loaderKey] = {
    failed: '', pending: '', ensure: () => undefined,
    ensureField: field => field === 'surface' ? load.promise : undefined,
  };
  try {
    setLyraStyle({ surface: 'solid', mode: 'light' });
    const failed = selectLyraStyle({ surface: 'glass', mode: 'dark' });
    load.resolve(false);
    let error: unknown;
    try { await failed; } catch (reason) { error = reason; }
    expect(String(error)).to.contain('surface');
    expect(getLyraStyle().surface).to.equal('solid');
    expect(getLyraStyle().mode).to.equal('light');

    load = deferredLoad();
    const waiting = selectLyraStyle({ surface: 'glass', mode: 'dark' });
    setLyraStyle({ surface: 'solid' });
    load.resolve(true);
    const applied = await waiting;
    expect(applied.surface).to.equal('solid');
    expect(applied.mode).to.equal('dark');
  } finally {
    if (oldLoader) doc[loaderKey] = oldLoader;
    else delete doc[loaderKey];
    importLyraStyle(previous);
    if (stored === null) localStorage.removeItem('lyra-theme');
    else localStorage.setItem('lyra-theme', stored);
  }
});

it('holds first paint for managed axes, falls back per failed sheet and reuses successful sheets', async () => {
  const script = await (await fetch(loaderUrl)).text();
  const base = new URL('../', import.meta.url).href;
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Style preview"></iframe>`);
  const loaded = new Promise<void>(resolve => frame.addEventListener('load', () => resolve(), { once: true }));
  frame.srcdoc = `<!doctype html><html data-lr-look="terminal" data-lr-density="compact" data-lr-surface="glass" data-lr-accent="ruby"><head>
    <script data-lr-theme-restore="surface density accent" data-lr-optional-sheets="look surface density accent" data-lr-look-styles-base="${base}">
    ${script}
    document.documentElement.dataset.initialDisplay = document.documentElement.style.display;
    </script></head><body>Content</body></html>`;
  await loaded;
  const doc = frame.contentDocument!;
  const root = doc.documentElement;
  await waitUntil(() => root.style.display !== 'none');
  expect(root.dataset['initialDisplay']).to.equal('none');
  expect(root.getAttribute('data-lr-surface')).to.equal('solid');
  expect(root.getAttribute('data-lr-density')).to.equal('compact');
  expect(root.getAttribute('data-lr-accent')).to.equal('ruby');
  expect(root.getAttribute('data-lr-look')).to.equal('terminal');
  const loader = (doc as unknown as Record<symbol, FixtureLoader>)[loaderKey]!;
  expect(await loader.ensureField!('accent', 'emerald')).to.equal(true);
  const links = [...doc.querySelectorAll('link')].map(link => link.href);
  expect(links).to.have.members([base + 'density.css', base + 'accents.css']);
});

it('loads content-named sheets from the build file map instead of the directory', async () => {
  const script = await (await fetch(loaderUrl)).text();
  const base = new URL('../', import.meta.url).href;
  const files = JSON.stringify({ density: `${base}density.css`, accents: 'javascript:void 0' }).replace(/"/g, '&quot;');
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Style preview"></iframe>`);
  const loaded = new Promise<void>(resolve => frame.addEventListener('load', () => resolve(), { once: true }));
  frame.srcdoc = `<!doctype html><html data-lr-density="compact"><head>
    <script data-lr-theme-restore="density accent" data-lr-optional-sheets="density accent" data-lr-look-styles-base="${base}missing/" data-lr-optional-sheet-files="${files}">
    ${script}
    document.documentElement.dataset.initialDisplay = document.documentElement.style.display;
    </script></head><body>Content</body></html>`;
  await loaded;
  const doc = frame.contentDocument!;
  const root = doc.documentElement;
  await waitUntil(() => root.style.display !== 'none');
  expect(root.dataset['initialDisplay']).to.equal('none');
  expect(root.getAttribute('data-lr-density')).to.equal('compact');
  const loader = (doc as unknown as Record<symbol, FixtureLoader>)[loaderKey]!;
  expect(loader.ensureField!('accent', 'emerald')).to.equal(undefined);
  expect([...doc.querySelectorAll('link')].map(link => link.href)).to.deep.equal([base + 'density.css']);
});

it('resets to sheet-backed defaults only after loading, letting newer writes win', async () => {
  const doc = document as unknown as Record<symbol, FixtureLoader | undefined>;
  const oldLoader = doc[loaderKey];
  const stored = localStorage.getItem('lyra-theme');
  const previous = exportLyraStyle();
  let load = deferredLoad();
  const requested: string[] = [];
  doc[loaderKey] = {
    failed: '', pending: '', ensure: () => undefined,
    ensureField: (field, value) => { requested.push(`${field}:${value}`); return field === 'surface' ? load.promise : undefined; },
  };
  try {
    setLyraStyle({ surface: 'solid', mode: 'dark' });
    startLyraStyle({ defaults: { surface: 'glass', mode: 'light' } });
    const pending = selectLyraStyleDefaults(['surface', 'mode']);
    expect(requested).to.deep.equal(['surface:glass']);
    expect(getLyraStyle().surface).to.equal('solid');
    load.resolve(true);
    const reset = await pending;
    expect([reset.surface, reset.mode]).to.deep.equal(['glass', 'light']);

    setLyraStyle({ surface: 'solid', mode: 'dark' });
    load = deferredLoad();
    const superseded = selectLyraStyleDefaults(['surface', 'mode']);
    setLyraStyle({ surface: 'solid' });
    load.resolve(false);
    const kept = await superseded;
    expect([kept.surface, kept.mode]).to.deep.equal(['solid', 'light']);
  } finally {
    if (oldLoader) doc[loaderKey] = oldLoader;
    else delete doc[loaderKey];
    importLyraStyle(previous);
    if (stored === null) localStorage.removeItem('lyra-theme');
    else localStorage.setItem('lyra-theme', stored);
    startLyraStyle();
  }
});

it('loads only the look sheet through a look-only loader, and none for a token look', async () => {
  const doc = document as unknown as Record<symbol, FixtureLoader | undefined>;
  const oldLoader = doc[loaderKey];
  const stored = localStorage.getItem('lyra-theme');
  const previous = exportLyraStyle();
  const requested: string[] = [];
  let result = false;
  // A loader from before per-field sheets: it exposes only ensure(look).
  doc[loaderKey] = { failed: '', pending: '', ensure: look => { requested.push(look); return Promise.resolve(result); } };
  const previousSheets = document.adoptedStyleSheets;
  const sheets = await Promise.all([new URL('terminal.css', looks), new URL('../density.css', import.meta.url)].map(async url => {
    const response = await fetch(url);
    expect(response.ok).to.equal(true);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await response.text());
    return sheet;
  }));
  document.adoptedStyleSheets = [...previousSheets, ...sheets];
  try {
    setLyraStyle({ look: 'lyra', density: 'comfortable' });
    let error: unknown;
    try { await selectLyraStyle({ look: 'terminal', density: 'compact' }); } catch (reason) { error = reason; }
    expect(String(error)).to.contain('look');
    expect(requested).to.deep.equal(['terminal']);
    expect([getLyraStyle().look, getLyraStyle().density]).to.deep.equal(['lyra', 'comfortable']);

    result = true;
    const applied = await selectLyraStyle({ look: 'terminal', density: 'compact' });
    expect([applied.look, applied.density]).to.deep.equal(['terminal', 'compact']);

    requested.length = 0;
    const custom = await selectLyraStyle({ look: { id: 'house', tokens: { '--lr-theme-font-family-body': 'serif' } } });
    expect(requested).to.deep.equal([]);
    expect(custom.look).to.equal('house');
  } finally {
    if (oldLoader) doc[loaderKey] = oldLoader;
    else delete doc[loaderKey];
    importLyraStyle(previous);
    document.adoptedStyleSheets = previousSheets;
    if (stored === null) localStorage.removeItem('lyra-theme');
    else localStorage.setItem('lyra-theme', stored);
    startLyraStyle();
  }
});

it('clears bootstrap-owned inline glass properties when the optional surface sheet falls back to solid', async () => {
  const response = await fetch(loaderUrl);
  expect(response.ok).to.equal(true);
  const loaderScript = await response.text();
  const themeCore = new URL('../theme-core.css', import.meta.url).href;
  const missingBase = new URL('../nonexistent-surfaces/', import.meta.url).href;
  const key = 'lyra-test-surface-fallback';
  const previous = localStorage.getItem(key);
  localStorage.setItem(key, JSON.stringify({ version: 2, surface: 'glass', mode: 'light' }));
  try {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Surface fallback preview"></iframe>`);
    const loaded = new Promise<void>(resolve => frame.addEventListener('load', () => resolve(), { once: true }));
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8">
      <script data-lr-theme-storage-key="${key}" data-lr-optional-sheets="surface" data-lr-look-styles-base="${missingBase}">
      ${lyraThemeBootstrap};${loaderScript}
      </script>
      <link rel="stylesheet" href="${themeCore}">
      </head><body>Content</body></html>`;
    await loaded;
    const doc = frame.contentDocument!;
    const root = doc.documentElement;
    await waitUntil(() => root.style.display !== 'none', 'surface gate clears');
    expect(root.getAttribute('data-lr-surface')).to.equal('solid');
    const computed = doc.defaultView!.getComputedStyle(root);
    expect(computed.getPropertyValue('--_lr-surface-enabled').trim()).to.equal('0');
    expect(computed.getPropertyValue('--_lr-glass-blocker').trim()).to.equal('none');
  } finally {
    if (previous === null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
  }
});

it('emits non-empty changed fields from selectLyraStyle and selectLyraStyleDefaults on startup fallback recovery', async () => {
  const doc = document as unknown as Record<symbol, (FixtureLoader & { failedFields?: Map<string, string> }) | undefined>;
  const oldLoader = doc[loaderKey];
  const oldRecord = localStorage.getItem('lyra-theme');
  const previous = exportLyraStyle();
  const previousSheets = document.adoptedStyleSheets;
  const material = new CSSStyleSheet();
  material.replaceSync(await (await fetch(new URL('material.css', looks))).text());
  const failedFields = new Map<string, string>([['look', 'material']]);
  let available = false;
  doc[loaderKey] = {
    failed: 'material',
    pending: '',
    failedFields,
    ensure: async () => available,
    ensureField: async (field, value) => {
      if (field !== 'look' || value !== 'material' || !available) return false;
      failedFields.delete('look');
      doc[loaderKey]!.failed = '';
      return true;
    },
  };
  const emitted: Array<readonly string[]> = [];
  const onChange = (event: Event): void => {
    emitted.push((event as CustomEvent<{ changed: readonly string[] }>).detail.changed);
  };
  window.addEventListener('lr-style-change', onChange);
  try {
    localStorage.setItem('lyra-theme', JSON.stringify({ version: 2, look: 'material', mode: 'light' }));
    startLyraStyle();
    expect(document.documentElement.getAttribute('data-lr-look')).to.equal('shadcn');

    available = true;
    document.adoptedStyleSheets = [...previousSheets, material];
    emitted.length = 0;
    await selectLyraStyle({ look: 'material' });
    expect(document.documentElement.getAttribute('data-lr-look')).to.equal('material');
    expect(emitted.at(-1)).to.deep.equal(['look']);

    failedFields.set('look', 'material');
    doc[loaderKey]!.failed = 'material';
    startLyraStyle({ defaults: { look: 'material', mode: 'light' } });
    expect(document.documentElement.getAttribute('data-lr-look')).to.equal('shadcn');
    emitted.length = 0;
    await selectLyraStyleDefaults(['look']);
    expect(document.documentElement.getAttribute('data-lr-look')).to.equal('material');
    expect(emitted.at(-1)).to.deep.equal(['look']);
  } finally {
    window.removeEventListener('lr-style-change', onChange);
    if (oldLoader) doc[loaderKey] = oldLoader;
    else delete doc[loaderKey];
    importLyraStyle(previous);
    if (oldRecord === null) localStorage.removeItem('lyra-theme');
    else localStorage.setItem('lyra-theme', oldRecord);
    document.adoptedStyleSheets = previousSheets;
    startLyraStyle();
  }
});

it('reports a failed surface, density or accent as changed once choosing the same value again recovers it', async () => {
  const doc = document as unknown as Record<symbol, (FixtureLoader & { failedFields?: Map<string, string> }) | undefined>;
  const oldLoader = doc[loaderKey];
  const oldRecord = localStorage.getItem('lyra-theme');
  const previous = exportLyraStyle();
  const failedFields = new Map<string, string>();
  doc[loaderKey] = {
    failed: '',
    pending: '',
    failedFields,
    ensure: async () => true,
    ensureField: async field => { failedFields.delete(field); return true; },
  };
  const choice = {
    choices: { surface: 'glass', density: 'compact', accent: 'emerald', accentName: 'emerald' },
  } as const;
  try {
    await selectLyraStyleChange(choice);
    expect((await selectLyraStyleChange(choice))?.changed ?? []).to.deep.equal([]);
    failedFields.set('surface', 'glass').set('density', 'compact').set('accent', 'emerald');
    const detail = await selectLyraStyleChange(choice);
    expect([...detail!.changed].sort()).to.deep.equal(['accent', 'density', 'surface']);
  } finally {
    if (oldLoader) doc[loaderKey] = oldLoader;
    else delete doc[loaderKey];
    importLyraStyle(previous);
    if (oldRecord === null) localStorage.removeItem('lyra-theme');
    else localStorage.setItem('lyra-theme', oldRecord);
    startLyraStyle();
  }
});
