import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import {
  applyLyraStyleScope, createLyraThemeBootstrap, defineLyraLook, getLyraStyle, LYRA_LOOKS,
  lyraStyleAttributes, parseLyraStyleRecord, resetLyraStyle, setLyraStyle,
} from './theme.js';
import { LYRA_SHADCN_LOOK } from './looks/shadcn.js';
import { LYRA_MATERIAL_LOOK } from './looks/material.js';
import { lyraLookCss } from './look-css.js';

const input = (element: Element, name: string): string => getComputedStyle(element).getPropertyValue(`--lr-theme-${name}`).trim();
let sheets: CSSStyleSheet[];
let previousSheets: CSSStyleSheet[];
let previousRecord: string | null;

async function isolatedFrame(): Promise<HTMLIFrameElement> {
  const frame = document.createElement('iframe');
  const loaded = oneEvent(frame, 'load');
  frame.srcdoc = '<!doctype html><html><head></head><body></body></html>';
  document.body.append(frame);
  await loaded;
  return frame;
}

function captureStyleDiagnostics(body: () => void, development = true): string[] {
  const signal = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
  const previous = signal.litIssuedWarnings;
  const previousWarn = console.warn;
  const messages: string[] = [];
  if (development) signal.litIssuedWarnings = new Set();
  else delete signal.litIssuedWarnings;
  console.warn = (...values: unknown[]) => messages.push(values.map(String).join(' '));
  try {
    body();
    return messages;
  } finally {
    console.warn = previousWarn;
    if (previous === undefined) delete signal.litIssuedWarnings;
    else signal.litIssuedWarnings = previous;
  }
}

before(async () => {
  sheets = await Promise.all(['theme.css', 'looks/shadcn.css', 'looks/material.css', 'density.css', 'accents.css', 'surfaces/glass.css'].map(async path => {
    const response = await fetch(new URL(`../${path}`, import.meta.url));
    if (!response.ok) throw new Error(`Missing style fixture: ${path}`);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await response.text());
    return sheet;
  }));
});
beforeEach(() => {
  previousSheets = document.adoptedStyleSheets;
  previousRecord = localStorage.getItem('lyra-theme');
  document.adoptedStyleSheets = [...previousSheets, ...sheets];
  resetLyraStyle();
  setLyraStyle({ mode: 'light' });
});
afterEach(() => {
  // Runtime cleanup needs its resolver even after a fixture models startup without stylesheets.
  document.adoptedStyleSheets = [...previousSheets, ...sheets];
  setLyraStyle({ mode: 'unset', look: null, surface: null, density: null, accent: null, overrides: null, accentBackground: null, surfaceOpacity: null });
  applyLyraStyleScope(document.documentElement, null);
  document.adoptedStyleSheets = previousSheets;
  if (previousRecord === null) localStorage.removeItem('lyra-theme');
  else localStorage.setItem('lyra-theme', previousRecord);
});

describe('independent style axes', () => {
  it('theme.css alone restores canonical nested and explicit root looks from the startup profile', async () => {
    const frame = await isolatedFrame();
    try {
      const document = frame.contentDocument!;
      const root = document.documentElement;
      const style = document.createElement('style');
      style.textContent = await (await fetch(new URL('../theme.css', import.meta.url))).text();
      document.head.append(style);
      root.setAttribute('data-lr-mode', 'dark');
      document.body.innerHTML = '<div id="inherited"></div><section data-lr-look="lyra"><div id="lyra"></div><div data-lr-look="shadcn" id="shadcn"></div></section>';
      const read = (element: Element) => frame.contentWindow!.getComputedStyle(element).getPropertyValue('--lr-theme-color-surface-default').trim();
      expect(read(root)).to.equal('#0a0a0a');
      expect(read(document.getElementById('inherited')!)).to.equal('#0a0a0a');
      expect(read(document.getElementById('lyra')!)).to.equal('#1a1a1a');
      expect(read(document.getElementById('shadcn')!)).to.equal('#0a0a0a');
      root.setAttribute('data-lr-look', 'lyra');
      expect(read(root)).to.equal('#1a1a1a');
      root.setAttribute('data-lr-look', 'shadcn');
      expect(read(root)).to.equal('#0a0a0a');
      root.removeAttribute('data-lr-look');
      expect(read(root)).to.equal('#0a0a0a');
    } finally { frame.remove(); }
  });

  describe('theme-core.css', () => {
    const fetchSheet = async (path: string): Promise<string> => {
      const response = await fetch(new URL(`../${path}`, import.meta.url));
      expect(response.ok, path).to.equal(true);
      return response.text();
    };
    /** Every custom property either stylesheet set names, resolved on a probe element, profile sentinels included. */
    const customProperties = async (files: readonly string[], attributes: Readonly<Record<string, string>>): Promise<Record<string, string>> => {
      const frame = await isolatedFrame();
      try {
        const frameDocument = frame.contentDocument!;
        for (const file of files) {
          const style = frameDocument.createElement('style');
          style.textContent = await fetchSheet(file);
          frameDocument.head.append(style);
        }
        for (const [name, value] of Object.entries(attributes)) frameDocument.documentElement.setAttribute(name, value);
        const probe = frameDocument.body.appendChild(frameDocument.createElement('div'));
        const computed = frame.contentWindow!.getComputedStyle(probe);
        const names = new Set((await fetchSheet('theme.css')).match(/--[_a-zA-Z0-9-]+(?=\s*:)/g));
        return Object.fromEntries([...names].map(name => [name, computed.getPropertyValue(name).trim()]));
      } finally { frame.remove(); }
    };
    const differences = (actual: Record<string, string>, expected: Record<string, string>): string[] =>
      [...new Set([...Object.keys(actual), ...Object.keys(expected)])].filter(name => actual[name] !== expected[name]).sort();

    for (const mode of ['light', 'dark'] as const) {
      it(`resolves exactly as theme.css for Lyra, Solid and no accent in ${mode} mode`, async () => {
        const attributes = { 'data-lr-look': 'lyra', 'data-lr-surface': 'solid', 'data-lr-accent': 'none', 'data-lr-mode': mode };
        const full = await customProperties(['theme.css'], attributes);
        expect(Object.values(full).filter(Boolean).length).to.be.greaterThan(100);
        expect(differences(await customProperties(['theme-core.css'], attributes), full)).to.deep.equal([]);
      });

      it(`makes attribute-free Lyra, Solid and no accent the root default in ${mode} mode`, async () => {
        const explicit = await customProperties(['theme-core.css'], { 'data-lr-look': 'lyra', 'data-lr-surface': 'solid', 'data-lr-accent': 'none', 'data-lr-mode': mode });
        const implicit = await customProperties(['theme-core.css'], { 'data-lr-mode': mode });
        expect(differences(implicit, explicit)).to.deep.equal([]);
      });

      it(`recomposes the built-in profile from the opt-in sheets in ${mode} mode`, async () => {
        const attributes = { 'data-lr-look': 'shadcn', 'data-lr-surface': 'glass', 'data-lr-accent': 'emerald', 'data-lr-mode': mode };
        const full = await customProperties(['theme.css'], attributes);
        const composed = await customProperties(['theme-core.css', 'looks/shadcn.css', 'surfaces/glass.css', 'accents.css'], attributes);
        expect(differences(composed, full)).to.deep.equal([]);
      });
    }

    for (const mode of ['light', 'dark', undefined] as const) {
      it(`matches attribute-free theme.css with the documented Shadcn, Glass and Emerald lean pair in ${mode ?? 'system'} mode`, async () => {
        const modeAttribute: Record<string, string> = mode ? { 'data-lr-mode': mode } : {};
        const full = await customProperties(['theme.css'], modeAttribute);
        const lean = await customProperties(['theme-core.css', 'looks/shadcn.css', 'surfaces/glass.css', 'accents.css'],
          { ...modeAttribute, 'data-lr-look': 'shadcn', 'data-lr-surface': 'glass', 'data-lr-accent': 'emerald' });
        expect(full['--_lr-look-installed']).to.equal('shadcn-1');
        expect(differences(lean, full)).to.deep.equal([]);
        // Without the attributes, the same sheets fall back to the Lyra look instead.
        const unselected = await customProperties(['theme-core.css', 'looks/shadcn.css', 'surfaces/glass.css', 'accents.css'], modeAttribute);
        expect(differences(unselected, full)).to.not.deep.equal([]);
      });
    }

    it('omits the built-in profile that theme.css carries', async () => {
      const core = await fetchSheet('theme-core.css');
      expect(core.length).to.be.lessThan((await fetchSheet('theme.css')).length * 0.85);
      for (const absent of ["[data-lr-look='shadcn']", "[data-lr-accent='emerald']", "[data-lr-surface='glass']", '.lr-surface-chrome']) {
        expect(core.includes(absent), absent).to.equal(false);
      }
    });

    it('reports a default profile choice whose sheet theme-core.css leaves out, and stays quiet once it is selected away', async () => {
      const frame = await isolatedFrame();
      const root = frame.contentDocument!.documentElement;
      try {
        const style = frame.contentDocument!.createElement('style');
        style.textContent = await fetchSheet('theme-core.css');
        frame.contentDocument!.head.append(style);
        const missing = captureStyleDiagnostics(() => applyLyraStyleScope(root, { look: 'shadcn', surface: 'glass', accent: 'emerald' }));
        for (const expected of ["look 'shadcn'", 'surfaces/glass.css', 'accents.css']) {
          expect(missing.some(message => message.includes(expected)), expected).to.equal(true);
        }
        expect(captureStyleDiagnostics(() => applyLyraStyleScope(root, { look: 'lyra', surface: 'solid', accent: null }))).to.deep.equal([]);
      } finally {
        applyLyraStyleScope(root, null);
        frame.remove();
      }
    });

    it('keeps the built-in profile quiet under theme.css and with no stylesheet at all', async () => {
      const choices = { look: 'shadcn', surface: 'glass', accent: 'emerald' } as const;
      for (const files of [['theme.css'], []]) {
        const frame = await isolatedFrame();
        const root = frame.contentDocument!.documentElement;
        try {
          for (const file of files) {
            const style = frame.contentDocument!.createElement('style');
            style.textContent = await fetchSheet(file);
            frame.contentDocument!.head.append(style);
          }
          expect(captureStyleDiagnostics(() => applyLyraStyleScope(root, choices))).to.deep.equal([]);
        } finally {
          applyLyraStyleScope(root, null);
          frame.remove();
        }
      }
    });
  });

  it('keeps application lr-theme overrides above implicit root defaults', async () => {
    const frame = await isolatedFrame();
    try {
      const document = frame.contentDocument!;
      const theme = document.createElement('style');
      theme.textContent = await (await fetch(new URL('../theme.css', import.meta.url))).text();
      const author = document.createElement('style');
      author.textContent = '@layer lr-theme { :root { --lr-theme-font-family-body: serif; --lr-theme-color-text-normal: rgb(10 20 30); } }';
      document.head.append(theme, author);
      const root = document.documentElement;
      root.setAttribute('data-lr-mode', 'dark');
      const read = (name: string) => frame.contentWindow!.getComputedStyle(root).getPropertyValue(name).trim();
      expect(read('--lr-theme-font-family-body')).to.equal('serif');
      expect(read('--lr-theme-color-text-normal')).to.equal('rgb(10 20 30)');
      root.setAttribute('data-lr-look', 'shadcn');
      expect(read('--lr-theme-font-family-body')).to.include('Geist');
      root.removeAttribute('data-lr-look');
      expect(read('--lr-theme-font-family-body')).to.equal('serif');
    } finally { frame.remove(); }
  });

  it('composes shadcn, glass, density and accent and resets only the requested field', () => {
    setLyraStyle({ look: 'shadcn', accent: 'sapphire', mode: 'dark' });
    setLyraStyle({ surface: 'glass', density: 'compact' });
    expect(getLyraStyle()).to.include({ look: 'shadcn', surface: 'glass', density: 'compact', accent: 'sapphire', mode: 'dark' });
    const accent = input(document.documentElement, 'color-brand-fill-loud');
    resetLyraStyle(['look']);
    expect(getLyraStyle()).to.include({ look: 'shadcn', surface: 'glass', density: 'compact', accent: 'sapphire', mode: 'dark' });
    expect(input(document.documentElement, 'color-brand-fill-loud')).to.equal(accent);
  });

  it('inherits the runtime look through mode islands and resets it at a nested look', async () => {
    setLyraStyle({ look: LYRA_SHADCN_LOOK, mode: 'light' });
    const wrapper = await fixture<HTMLDivElement>(html`<div data-lr-mode="dark"><span id="inherited"></span><section data-lr-look="lyra"><span id="reset"></span></section></div>`);
    expect(input(wrapper.querySelector('#inherited')!, 'color-surface-default')).to.equal('#0a0a0a');
    expect(input(wrapper.querySelector('#reset')!, 'color-surface-default')).to.equal('#1a1a1a');
  });

  it('inherits density through a mode boundary without multiplying it twice', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div data-lr-density="compact"><span id="parent"></span><section data-lr-mode="dark"><span id="child"></span></section></div>`);
    for (const element of wrapper.querySelectorAll('span')) (element as HTMLElement).style.padding = 'var(--lr-theme-space-m)';
    expect(getComputedStyle(wrapper.querySelector('#child')!).paddingTop).to.equal(getComputedStyle(wrapper.querySelector('#parent')!).paddingTop);
  });

  it('replaces a scope and restores author values without losing an important declaration', async () => {
    const region = await fixture<HTMLDivElement>(html`<div data-lr-look="lyra" style="--lr-theme-font-family-body: serif !important"></div>`);
    const look = defineLyraLook({ id: 'custom-font', tokens: { '--lr-theme-font-family-body': 'monospace' } });
    applyLyraStyleScope(region, { look, mode: 'dark' });
    expect(input(region, 'font-family-body')).to.equal('monospace');
    applyLyraStyleScope(region, { density: 'compact' });
    expect(region.getAttribute('data-lr-look')).to.equal('lyra');
    expect(region.hasAttribute('data-lr-mode')).to.equal(false);
    expect(region.style.getPropertyPriority('--lr-theme-font-family-body')).to.equal('important');
    expect(input(region, 'font-family-body')).to.equal('serif');
    applyLyraStyleScope(region, null);
    expect(region.hasAttribute('data-lr-density')).to.equal(false);
  });

  it('keeps author edits made after a scoped write when the scope is removed', async () => {
    const region = await fixture<HTMLDivElement>(html`<div></div>`);
    applyLyraStyleScope(region, { look: LYRA_SHADCN_LOOK, mode: 'dark' });
    region.setAttribute('data-lr-look', 'material');
    applyLyraStyleScope(region, null);
    expect(region.getAttribute('data-lr-look')).to.equal('material');
  });

  it('restores priority when an owned token had the same value before applying a scope', async () => {
    const region = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style="--lr-theme-font-family-body: serif !important"></div>`);
    applyLyraStyleScope(region, { overrides: { '--lr-theme-font-family-body': 'serif' } });
    expect(region.style.getPropertyPriority('--lr-theme-font-family-body')).to.equal('');
    applyLyraStyleScope(region, null);
    expect(region.style.getPropertyValue('--lr-theme-font-family-body')).to.equal('serif');
    expect(region.style.getPropertyPriority('--lr-theme-font-family-body')).to.equal('important');
  });

  it('retains built-in look identity while composing independent axes', () => {
    setLyraStyle({ surface: 'glass', density: 'compact', mode: 'dark' });
    setLyraStyle({ look: LYRA_SHADCN_LOOK });
    expect(getLyraStyle()).to.include({ look: 'shadcn', surface: 'glass', density: 'compact', mode: 'dark' });
    resetLyraStyle(['look']);
    expect(input(document.documentElement, 'color-surface-default')).to.equal('#0a0a0a');
  });

  it('defaults a malformed saved record instead of reporting a previous valid record', () => {
    setLyraStyle({ look: 'material', mode: 'dark' });
    localStorage.setItem('lyra-theme', '{broken');
    expect(getLyraStyle()).to.include({ look: 'shadcn', mode: 'system' });
  });

  it('applies stylesheet and runtime look definitions to the same rendered values', async () => {
    for (const look of [LYRA_SHADCN_LOOK, LYRA_MATERIAL_LOOK]) {
      const region = await fixture<HTMLDivElement>(html`<div></div>`);
      for (const mode of ['light', 'dark'] as const) {
        applyLyraStyleScope(region, { look: look.id, mode });
        const expected = input(region, 'color-surface-default');
        applyLyraStyleScope(region, { look, mode });
        expect(input(region, 'color-surface-default')).to.equal(expected);
      }
      applyLyraStyleScope(region, null);
    }
  });

  it('installs the same resolver explicitly inside a foreign shadow root', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.adoptedStyleSheets = sheets;
    const region = document.createElement('section');
    shadow.append(region);
    applyLyraStyleScope(region, { look: 'shadcn', mode: 'dark', density: 'touch' });
    expect(input(region, 'color-surface-default')).to.equal('#0a0a0a');
    applyLyraStyleScope(region, null);
  });

  for (const bootstrap of [false, true]) {
    const applyRecord = (record: Record<string, unknown>): void => {
      localStorage.setItem('lyra-theme', JSON.stringify(record));
      if (bootstrap) new Function(createLyraThemeBootstrap())();
      else setLyraStyle({});
    };

    it(`leaves null token and accent branches to authored styles (${bootstrap ? 'bootstrap' : 'runtime'})`, () => {
      const author = new CSSStyleSheet();
      author.replaceSync(':root { --lr-theme-color-text-quiet: #abcdef; --lr-theme-color-brand-fill-loud: #fedcba; }');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, author];
      applyRecord({ version: 2, mode: 'dark', tokens: { '--lr-theme-color-text-quiet': { light: '#222222', dark: null } }, accent: { brand: { light: '#123456', dark: null } } });
      expect(input(document.documentElement, 'color-text-quiet')).to.equal('#abcdef');
      expect(input(document.documentElement, 'color-brand-fill-loud')).to.equal('#fedcba');
      setLyraStyle({ mode: 'light' });
      expect(input(document.documentElement, 'color-text-quiet')).to.equal('#222222');
      setLyraStyle({ mode: 'dark' });
      expect(input(document.documentElement, 'color-text-quiet')).to.equal('#abcdef');
    });

    it(`preserves raw plain inputs in unset mode (${bootstrap ? 'bootstrap' : 'runtime'})`, () => {
      applyRecord({ mode: 'unset', tokens: { '--lr-theme-color-text-quiet': '#000000' } });
      expect(document.documentElement.style.getPropertyValue('--lr-theme-color-text-quiet')).to.equal('#000000');
    });
  }

  it('restores the selected contrast branch before theme.css loads', () => {
    document.adoptedStyleSheets = [];
    setLyraStyle({ mode: 'light', overrides: { '--lr-theme-color-text-quiet': '#000000' } });
    const expected = input(document.documentElement, 'color-text-quiet');
    applyLyraStyleScope(document.documentElement, null);
    new Function(createLyraThemeBootstrap())();
    expect(input(document.documentElement, 'color-text-quiet')).to.equal(expected);
  });

  it('normalizes bootstrap maps independently before composition', () => {
    const tokens = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`--lr-theme-look-${i}`, '1px']));
    const overrides = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`--lr-theme-override-${i}`, '2px']));
    localStorage.setItem('lyra-theme', JSON.stringify({ version: 2, mode: 'light', tokens, overrides }));
    new Function(createLyraThemeBootstrap())();
    expect(input(document.documentElement, 'look-299')).to.equal('1px');
    expect(input(document.documentElement, 'override-299')).to.equal('2px');
  });

  it('does not let invalid bootstrap overrides mask valid look entries or slot legacy references', () => {
    localStorage.setItem('lyra-theme', JSON.stringify({ version: 2, mode: 'light', tokens: {
      '--lr-theme-font-family-body': 'serif', '--lr-theme-color-text-normal': 'var(--application-text)',
    }, overrides: { '--lr-theme-font-family-body': 'inherit' } }));
    new Function(createLyraThemeBootstrap())();
    expect(input(document.documentElement, 'font-family-body')).to.equal('serif');
    expect(document.documentElement.style.getPropertyValue('--_lr-ll-color-text-normal')).to.equal('');
    expect(document.documentElement.style.getPropertyValue('--lr-theme-color-text-normal')).to.equal('var(--application-text)');
  });

  for (const hostile of ['expando', 'record', 'entry']) {
    it(`retains ownership with a hostile ${hostile} getter`, async () => {
      const region = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style="--lr-theme-font-family-body: serif"></div>`);
      const symbol = Symbol.for('@aceshooting/lyra-ui.style-ownership.v1');
      const fail = () => { throw new Error('hostile ownership'); };
      if (hostile === 'expando') Object.defineProperty(region, symbol, { configurable: true, get: fail });
      else {
        const record = hostile === 'record' ? Object.defineProperty({}, 'properties', { get: fail })
          : { attributes: new Map(), properties: new Map([['--lr-theme-font-family-body', Object.defineProperty({}, 'written', { get: fail })]]) };
        Object.defineProperty(region, symbol, { configurable: true, value: record });
      }
      try {
        expect(() => applyLyraStyleScope(region, { overrides: { '--lr-theme-font-family-body': 'monospace' } })).to.not.throw();
        expect(input(region, 'font-family-body')).to.equal('monospace');
        expect(() => applyLyraStyleScope(region, null)).to.not.throw();
        expect(input(region, 'font-family-body')).to.equal('serif');
      } finally { delete (region as unknown as Record<symbol, unknown>)[symbol]; }
    });
  }

  it('reuses prepared RGB backgrounds without reading canvas on a mode flip', () => {
    setLyraStyle({ mode: 'light', accent: '#123456', accentBackground: 'rgb(248 248 248)' });
    const original = HTMLCanvasElement.prototype.getContext;
    let reads = 0;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<HTMLCanvasElement['getContext']>) {
      reads += 1;
      return original.apply(this, args);
    } as HTMLCanvasElement['getContext'];
    try {
      setLyraStyle({ mode: 'dark' });
      setLyraStyle({ mode: 'light' });
      expect(reads).to.equal(0);
    } finally { HTMLCanvasElement.prototype.getContext = original; }
  });

  it('restores both mode branches before the runtime takes over from the bootstrap', async () => {
    setLyraStyle({ look: LYRA_SHADCN_LOOK, accent: 'sapphire', surface: 'glass', density: 'compact', mode: 'light' });
    const record = localStorage.getItem('lyra-theme')!;
    applyLyraStyleScope(document.documentElement, null);
    localStorage.setItem('lyra-theme', record);
    const script = document.createElement('script');
    script.textContent = createLyraThemeBootstrap();
    document.head.append(script);
    script.remove();
    expect(document.documentElement.getAttribute('data-lr-surface')).to.equal('glass');
    const region = await fixture<HTMLDivElement>(html`<div data-lr-mode="dark"></div>`);
    const before = input(region, 'color-brand-border-normal');
    setLyraStyle({});
    expect(input(region, 'color-brand-border-normal')).to.equal(before);
  });

  it('restores concrete runtime tokens before theme.css has loaded', () => {
    setLyraStyle({ look: LYRA_SHADCN_LOOK, mode: 'dark' });
    const record = localStorage.getItem('lyra-theme')!;
    applyLyraStyleScope(document.documentElement, null);
    document.adoptedStyleSheets = [];
    localStorage.setItem('lyra-theme', record);
    const script = document.createElement('script');
    script.textContent = createLyraThemeBootstrap();
    document.head.append(script);
    script.remove();
    expect(input(document.documentElement, 'color-surface-default')).to.equal('#0a0a0a');
    document.adoptedStyleSheets = [...previousSheets, ...sheets];
    setLyraStyle({});
    expect(input(document.documentElement, 'color-surface-default')).to.equal('#0a0a0a');
  });

  it('does not floor a replacement look against the previous runtime surface', async () => {
    const region = await fixture<HTMLDivElement>(html`<div></div>`);
    const sparse = defineLyraLook({ id: 'sparse', tokens: { '--lr-theme-color-focus': '#222222' } });
    applyLyraStyleScope(region, { look: sparse, mode: 'light' });
    const expected = input(region, 'color-focus');
    applyLyraStyleScope(region, { look: defineLyraLook({
      id: 'old-surface', tokens: { '--lr-theme-color-surface-default': '#000000' },
    }), mode: 'light' });
    applyLyraStyleScope(region, { look: sparse, mode: 'light' });
    expect(input(region, 'color-focus')).to.equal(expected);
    applyLyraStyleScope(region, null);
  });

  it('restores author values from bootstrap ownership created in another realm', async () => {
    const frame = await isolatedFrame();
    try {
      const doc = frame.contentDocument!;
      const root = doc.documentElement;
      root.setAttribute('data-lr-look', 'lyra');
      root.setAttribute('data-lr-mode', 'light');
      root.style.setProperty('--lr-theme-font-family-body', 'serif', 'important');
      localStorage.setItem('lyra-theme', JSON.stringify({
        version: 2, mode: 'dark', look: 'frame-look',
        tokens: { '--lr-theme-font-family-body': 'monospace' },
      }));
      const script = doc.createElement('script');
      script.textContent = createLyraThemeBootstrap();
      doc.head.append(script);
      script.remove();
      expect(root.getAttribute('data-lr-mode')).to.equal('dark');
      expect(root.style.getPropertyValue('--lr-theme-font-family-body')).to.equal('monospace');
      applyLyraStyleScope(root, null);
      expect(root.getAttribute('data-lr-look')).to.equal('lyra');
      expect(root.getAttribute('data-lr-mode')).to.equal('light');
      expect(root.style.getPropertyValue('--lr-theme-font-family-body')).to.equal('serif');
      expect(root.style.getPropertyPriority('--lr-theme-font-family-body')).to.equal('important');
    } finally {
      frame.remove();
    }
  });

  it('reports missing optional stylesheets once in development and stays silent without its signal', async () => {
    const frame = await isolatedFrame();
    const root = frame.contentDocument!.documentElement;
    const choices = { look: 'material', surface: 'glass', density: 'compact', accent: 'sapphire', mode: 'dark' } as const;
    try {
      const messages = captureStyleDiagnostics(() => {
        applyLyraStyleScope(root, choices);
        applyLyraStyleScope(root, choices);
      });
      expect(messages.length).to.equal(4);
      for (const expected of ['theme.css', "look 'material'", 'density.css', 'accents.css']) {
        expect(messages.some(message => message.includes(expected)), expected).to.equal(true);
      }
      const production = captureStyleDiagnostics(() => applyLyraStyleScope(root, choices), false);
      expect(production).to.deep.equal([]);
    } finally {
      applyLyraStyleScope(root, null);
      frame.remove();
    }
  });

  it('diagnoses an uninstalled resolver for a scoped runtime look', async () => {
    const frame = await isolatedFrame();
    const root = frame.contentDocument!.documentElement;
    try {
      const messages = captureStyleDiagnostics(() => {
        applyLyraStyleScope(root, { look: LYRA_SHADCN_LOOK, mode: 'dark' });
      });
      expect(messages.length).to.equal(1);
      expect(messages[0]).to.include('theme.css');
    } finally {
      applyLyraStyleScope(root, null);
      frame.remove();
    }
  });

  it('shares one system-mode listener across scopes and retains it when another axis changes', async () => {
    const originalMatchMedia = window.matchMedia;
    const listeners = new Set<() => void>();
    let matches = false;
    let additions = 0;
    let removals = 0;
    const media = {
      get matches() { return matches; },
      addEventListener(_type: string, listener: () => void) { additions += 1; listeners.add(listener); },
      removeEventListener(_type: string, listener: () => void) { removals += 1; listeners.delete(listener); },
    } as unknown as MediaQueryList;
    const region = await fixture<HTMLDivElement>(html`<div></div>`);
    window.matchMedia = (() => media) as typeof window.matchMedia;
    try {
      setLyraStyle({ mode: 'system' });
      applyLyraStyleScope(region, { mode: 'system' });
      setLyraStyle({ density: 'compact' });
      setLyraStyle({ look: 'shadcn' });
      expect(additions).to.equal(1);
      expect(removals).to.equal(0);
      matches = true;
      for (const listener of listeners) listener();
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
      expect(region.getAttribute('data-lr-theme')).to.equal('dark');
      expect(getLyraStyle()).to.include({ look: 'shadcn', density: 'compact' });
      setLyraStyle({ mode: 'light' });
      expect(removals).to.equal(0);
      applyLyraStyleScope(region, null);
      expect(removals).to.equal(1);
      expect(listeners.size).to.equal(0);
    } finally {
      setLyraStyle({ mode: 'light' });
      applyLyraStyleScope(region, null);
      window.matchMedia = originalMatchMedia;
    }
  });
});

describe('portable style definitions', () => {
  it('accepts data-only look definitions created in another realm', async () => {
    const frame = await isolatedFrame();
    try {
      const view = frame.contentWindow as Window & typeof globalThis;
      const value = view.JSON.parse('{"id":"frame-look","tokens":{"--lr-theme-font-family-body":"serif"}}');
      const look = defineLyraLook(value);
      expect(look['id']).to.equal('frame-look');
      expect(look['tokens']['--lr-theme-font-family-body']).to.equal('serif');
    } finally {
      frame.remove();
    }
  });

  it('rejects unsafe values and cross-axis look references', () => {
    expect(() => defineLyraLook({ id: 'bad', tokens: { '--lr-theme-surface-blur': '8px' } })).to.throw(TypeError);
    expect(() => defineLyraLook({ id: 'bad', tokens: { '--lr-theme-color-focus': 'red; color: blue' } })).to.throw(TypeError);
    expect(() => defineLyraLook({ id: 'bad', tokens: { '--lr-theme-space-m': 'var(--application-space)' } })).to.throw(TypeError);
  });

  it('emits CSS without a global registration and freezes the definition', () => {
    const look = defineLyraLook({ id: 'sample', tokens: { '--lr-theme-border-radius-m': '0.75rem' } });
    expect(Object.isFrozen(look.tokens)).to.equal(true);
    expect(lyraLookCss(look)).to.include("[data-lr-look='sample']");
    expect(getLyraStyle().look).to.equal('shadcn');
  });

  it('keeps further data fields of a definition and never runs an accessor', () => {
    let reads = 0;
    const input = Object.defineProperty({ id: 'sunrise', tokens: {}, name: 'Sunrise' }, 'extra', {
      enumerable: true, get() { reads += 1; return 1; },
    });
    const look = defineLyraLook(input);
    expect(look.name).to.equal('Sunrise');
    expect(Object.keys(look)).to.have.members(['id', 'tokens', 'name']);
    expect([Object.isFrozen(look), look.tokens === input.tokens, reads]).to.deep.equal([true, false, 0]);
  });

  it('preserves symbol and non-enumerable look data on the frozen copy', () => {
    const label = Symbol('label');
    const computed = Symbol('computed');
    const tokens = { '--lr-theme-border-radius-m': '0.75rem' };
    const input = { id: 'sunrise', tokens, [label]: 'Sunrise', rank: 2 };
    Object.defineProperties(input, {
      rank: { enumerable: false },
      tokens: { enumerable: false, configurable: false, writable: false },
      [computed]: { get() { throw new Error('Unexpected getter call'); } },
    });
    const look = defineLyraLook(input);
    expect(look[label]).to.equal('Sunrise');
    expect(Object.getOwnPropertyDescriptor(look, 'rank')).to.deep.equal({
      value: 2, enumerable: false, configurable: false, writable: false,
    });
    expect(Object.hasOwn(look, computed)).to.equal(false);
    expect(Object.keys(look)).to.deep.equal(['id']);
    expect(look.tokens['--lr-theme-border-radius-m']).to.equal('0.75rem');
    expect(look.tokens === input.tokens).to.equal(false);
    expect(Object.isFrozen(look.tokens)).to.equal(true);
  });

  it('switches between accent maps of one role each and announces every change', () => {
    const changes: string[][] = [];
    const listen = (event: WindowEventMap['lr-style-change']) => { changes.push([...event.detail.changed]); };
    window.addEventListener('lr-style-change', listen);
    try {
      const pair = { brand: { light: '#123456', dark: '#abcdef' } };
      for (const accent of [pair, { success: '#123456' }, pair]) setLyraStyle({ accent });
    } finally {
      window.removeEventListener('lr-style-change', listen);
    }
    expect(changes.length).to.equal(3);
    for (const changed of changes) expect(changed).to.include('accent');
  });

  it('rejects accessor inputs without executing them', () => {
    let reads = 0;
    const tokens = Object.defineProperty({}, '--lr-theme-color-focus', {
      enumerable: true, get() { reads += 1; return 'red'; },
    });
    expect(() => defineLyraLook({ id: 'accessor', tokens })).to.throw(TypeError);
    expect(reads).to.equal(0);
  });

  it('validates raw runtime definitions before selecting their id', () => {
    setLyraStyle({ surface: 'glass', density: 'compact' });
    setLyraStyle({ look: { id: 'invalid', tokens: { '--lr-theme-unknown-input': { light: '1rem' } } } });
    expect(getLyraStyle()).to.include({ look: 'shadcn', surface: 'glass', density: 'compact' });
  });

  it('does not reinterpret a saved CSS color keyword as a named palette during SSR', () => {
    const style = parseLyraStyleRecord({ mode: 'auto', accent: 'aquamarine' });
    expect(style.accentName).to.equal(null);
    expect(lyraStyleAttributes(style)['data-lr-accent']).to.equal('custom');
  });

  it('parses an explicit v1 record during SSR like a version-less one', () => {
    const style = parseLyraStyleRecord({ version: 1, mode: 'dark', accent: 'aquamarine', surface: '#0b0f1a' });
    expect(style).to.include({ mode: 'dark', accent: 'aquamarine', accentName: null, accentBackground: '#0b0f1a' });
    expect(parseLyraStyleRecord({ version: 3, mode: 'dark' }).mode).to.equal('system');
  });

  it('keeps SSR parsing free of a fabricated resolved system mode', () => {
    const style = parseLyraStyleRecord({ version: 2, look: 'shadcn', treatment: 'glass', mode: 'system', density: 'compact', accentName: 'sapphire' });
    expect(style.resolvedMode).to.equal(null);
    expect(lyraStyleAttributes(style)).to.deep.equal({ 'data-lr-look': 'shadcn', 'data-lr-surface': 'glass', 'data-lr-density': 'compact', 'data-lr-mode': 'system', 'data-lr-accent': 'sapphire' });
  });
});

describe('surfaceOpacity style field', () => {
  const opacity = (element: Element = document.documentElement): string => getComputedStyle(element).getPropertyValue('--lr-theme-surface-opacity').trim();

  it('sets, persists, reports and resets the Glass opacity on the 0-1 token scale', async () => {
    expect(getLyraStyle().surfaceOpacity).to.equal(0.6);
    expect(opacity()).to.equal('0.6');
    const changed = oneEvent(window, 'lr-style-change');
    expect(setLyraStyle({ surfaceOpacity: 0.35 }).surfaceOpacity).to.equal(0.35);
    const { detail } = await changed;
    expect(detail.changed).to.deep.equal(['surfaceOpacity']);
    expect(detail.style.surfaceOpacity).to.equal(0.35);
    expect(opacity()).to.equal('0.35');
    expect(JSON.parse(localStorage.getItem('lyra-theme')!).surfaceOpacity).to.equal(0.35);
    expect(getLyraStyle().surfaceOpacity).to.equal(0.35);
    setLyraStyle({ density: 'compact' });
    expect(getLyraStyle().surfaceOpacity, 'an unrelated axis keeps the opacity').to.equal(0.35);
    resetLyraStyle(['surfaceOpacity']);
    expect(getLyraStyle()).to.include({ surfaceOpacity: 0.6, density: 'compact' });
    expect(document.documentElement.style.getPropertyValue('--lr-theme-surface-opacity')).to.equal('');
    expect(opacity()).to.equal('0.6');
    expect(JSON.parse(localStorage.getItem('lyra-theme')!)).to.not.have.property('surfaceOpacity');
  });

  it('clamps out-of-range values and restores the default for invalid ones', () => {
    expect(setLyraStyle({ surfaceOpacity: 1.4 }).surfaceOpacity).to.equal(1);
    expect(opacity()).to.equal('1');
    expect(setLyraStyle({ surfaceOpacity: -0.05 }).surfaceOpacity).to.equal(0);
    expect(opacity()).to.equal('0');
    for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, '40' as unknown as number, null]) {
      setLyraStyle({ surfaceOpacity: 0.2 });
      expect(setLyraStyle({ surfaceOpacity: invalid }).surfaceOpacity, String(invalid)).to.equal(0.6);
    }
  });

  it('restores an author-owned inline opacity when the field returns to its default', () => {
    const root = document.documentElement;
    root.style.setProperty('--lr-theme-surface-opacity', '0.8');
    try {
      setLyraStyle({ surfaceOpacity: 0.25 });
      expect(opacity()).to.equal('0.25');
      resetLyraStyle(['surfaceOpacity']);
      expect(opacity()).to.equal('0.8');
    } finally { root.style.removeProperty('--lr-theme-surface-opacity'); }
  });

  it('parses saved records with, without and with corrupt opacity', () => {
    expect(parseLyraStyleRecord({ version: 2, look: 'shadcn' }).surfaceOpacity).to.equal(0.6);
    expect(parseLyraStyleRecord({ version: 2, surfaceOpacity: 0.425 }).surfaceOpacity).to.equal(0.425);
    expect(parseLyraStyleRecord({ version: 2, surfaceOpacity: 3 }).surfaceOpacity).to.equal(1);
    expect(parseLyraStyleRecord({ version: 2, surfaceOpacity: -2 }).surfaceOpacity).to.equal(0);
    expect(parseLyraStyleRecord({ version: 2, surfaceOpacity: '0.3' }).surfaceOpacity).to.equal(0.6);
    expect(parseLyraStyleRecord({ version: 2, surfaceOpacity: null }).surfaceOpacity).to.equal(0.6);
  });

  it('scopes an opacity on one element only', async () => {
    const scope = await fixture<HTMLDivElement>(html`<div></div>`);
    applyLyraStyleScope(scope, { surfaceOpacity: 0.9 });
    expect(opacity(scope)).to.equal('0.9');
    expect(opacity()).to.equal('0.6');
    applyLyraStyleScope(scope, null);
    expect(scope.style.getPropertyValue('--lr-theme-surface-opacity')).to.equal('');
  });

  it('writes an explicit scoped factory-default surfaceOpacity over a different ancestor opacity', async () => {
    setLyraStyle({ surface: 'glass', surfaceOpacity: 0.3 });
    const scope = await fixture<HTMLDivElement>(html`<div></div>`);
    try {
      applyLyraStyleScope(scope, { surface: 'glass' });
      expect(opacity(scope)).to.equal('0.3');
      expect(scope.style.getPropertyValue('--lr-theme-surface-opacity')).to.equal('');

      applyLyraStyleScope(scope, { surface: 'glass', surfaceOpacity: 0.6 });
      expect(scope.style.getPropertyValue('--lr-theme-surface-opacity')).to.equal('0.6');
      expect(opacity(scope)).to.equal('0.6');
      expect(opacity()).to.equal('0.3');

      applyLyraStyleScope(scope, null);
      expect(scope.style.getPropertyValue('--lr-theme-surface-opacity')).to.equal('');
      expect(opacity(scope)).to.equal('0.3');
    } finally {
      applyLyraStyleScope(scope, null);
    }
  });
});

describe('LYRA_LOOKS', () => {
  it('lists every built-in look once, frozen, with a stylesheet that selects it', async () => {
    expect(Object.isFrozen(LYRA_LOOKS)).to.equal(true);
    expect(LYRA_LOOKS.every(entry => Object.isFrozen(entry))).to.equal(true);
    expect(LYRA_LOOKS.map(entry => entry.id)).to.deep.equal(['shadcn', 'lyra', 'material', 'data', 'terminal', 'high-contrast']);
    expect(LYRA_LOOKS.map(entry => entry.labelKey)).to.deep.equal([
      'styleLookShadcn', 'styleLookLyra', 'styleLookMaterial', 'styleLookData', 'styleLookTerminal', 'styleLookHighContrast',
    ]);
    const theme = await (await fetch(new URL('../theme.css', import.meta.url))).text();
    for (const entry of LYRA_LOOKS) {
      expect(theme.includes(`data-lr-look='${entry.id}'`), entry.id).to.equal(!entry.optional);
      if (entry.stylesheet === null) continue;
      const response = await fetch(new URL(`../${entry.stylesheet}`, import.meta.url));
      expect(response.ok, entry.stylesheet).to.equal(true);
      expect((await response.text()).includes(`--_lr-look-installed: ${entry.id}-`), entry.stylesheet).to.equal(true);
    }
  });

  it('selects each listed look through setLyraStyle', () => {
    for (const { id } of LYRA_LOOKS) {
      // The fixture installs only some look sheets; the missing-sheet diagnostic is not under test.
      captureStyleDiagnostics(() => expect(setLyraStyle({ look: id }).look).to.equal(id));
      expect(document.documentElement.getAttribute('data-lr-look')).to.equal(id);
    }
  });
});

it('keeps native modal dialogs centered on solid and glass surfaces', async () => {
  const frame = await isolatedFrame();
  try {
    const doc = frame.contentDocument!;
    const theme = doc.createElement('style');
    theme.textContent = await (await fetch(new URL('../theme.css', import.meta.url))).text();
    doc.head.append(theme);
    const dialog = doc.createElement('dialog');
    dialog.className = 'lr-surface-chrome';
    dialog.textContent = 'Details';
    doc.body.append(dialog);
    dialog.showModal();
    for (const surface of ['solid', 'glass']) {
      dialog.setAttribute('data-lr-surface', surface);
      expect(frame.contentWindow!.getComputedStyle(dialog).position).to.equal('fixed');
      const box = dialog.getBoundingClientRect();
      expect(box.left + box.right).to.be.closeTo(frame.contentWindow!.innerWidth, 1);
      expect(box.top + box.bottom).to.be.closeTo(frame.contentWindow!.innerHeight, 1);
    }
  } finally {
    frame.remove();
  }
});

it('adopts glass chrome in a shadow root with the same material as the surrounding page', async () => {
  const scope = await fixture<HTMLElement>(html`<section data-lr-surface="glass">
    <header class="lr-surface-chrome">Light</header><div></div>
  </section>`);
  const root = scope.querySelector('div')!.attachShadow({ mode: 'open' });
  const response = await fetch(new URL('../surfaces/glass.css', import.meta.url));
  expect(response.ok).to.equal(true);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(await response.text());
  root.adoptedStyleSheets = [sheet];
  const inner = document.createElement('header');
  inner.className = 'lr-surface-chrome';
  root.append(inner);
  const outer = scope.querySelector('header')!;
  const material = (element: Element) => [
    getComputedStyle(element).backgroundColor,
    getComputedStyle(element, '::before').backdropFilter,
    getComputedStyle(element, '::before').content,
  ];
  for (const surface of ['glass', 'solid']) {
    scope.setAttribute('data-lr-surface', surface);
    for (const opacity of ['0.65', '0.95']) {
      scope.style.setProperty('--lr-theme-surface-opacity', opacity);
      expect(material(inner)).to.deep.equal(material(outer));
    }
  }
  expect(getComputedStyle(inner, '::before').content).to.equal('none');
});
