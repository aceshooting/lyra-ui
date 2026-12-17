import { expect } from '@open-wc/testing';
import { applyLyraStyleScope, getLyraStyle, setLyraStyle, type LyraStyleChangeDetail } from './theme.js';
import {
  setStyleForTest,
  legacyFixtureSnapshot,
  STORAGE_KEY,
  BRAND_RAMP_PROPERTIES,
  ALL_RAMP_PROPERTIES,
  OWNERSHIP_KEY,
  ownershipList,
  deleteOwnershipList,
  appliedThemeValue,
  inlineThemeProperties,
  contrast,
  type TokenGrammarFixture,
  inline,
  T,
  withCanvasFailure,
  FLOOR_MAP,
  hostileExpandos,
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

let grammarFixturePromise: Promise<TokenGrammarFixture> | undefined;

/**
 * The shared grammar vectors, served from the package root like `../theme.css` elsewhere. The
 * test server hands JSON out as a module, so it is imported rather than fetched as text.
 */
async function tokenGrammar(): Promise<TokenGrammarFixture> {
  const url = new URL('../../scripts/fixtures/theme-token-grammar.json', import.meta.url).href;
  grammarFixturePromise ??= (import(url) as Promise<{ default: TokenGrammarFixture }>).then((module) => module.default);
  const fixture = await grammarFixturePromise;
  // A 404 must fail loudly, never pass a vector loop vacuously.
  expect(fixture.values.accept.length).to.be.greaterThan(0);
  expect(fixture.values.reject.length).to.be.greaterThan(0);
  expect(fixture.names.accept.length).to.be.greaterThan(0);
  expect(fixture.names.reject.length).to.be.greaterThan(0);
  return fixture;
}

function storedRecord(): Record<string, unknown> {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>;
}

function mockColorScheme(initiallyDark: boolean) {
  const originalMatchMedia = window.matchMedia;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  let matches = initiallyDark;
  const media = {
    get matches() {
      return matches;
    },
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
    addListener: (listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
    removeListener: (listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
    dispatchEvent: () => true,
  } as MediaQueryList;
  window.matchMedia = (() => media) as typeof window.matchMedia;
  return {
    flip(dark: boolean) {
      matches = dark;
      for (const listener of [...listeners]) listener({ matches } as MediaQueryListEvent);
    },
    restore() {
      window.matchMedia = originalMatchMedia;
    },
  };
}

describe('theme token maps', () => {
  afterEach(resetRoot);

  it('leaves the snapshot, the record and the inline set unchanged when no map is used', () => {
    setStyleForTest({ mode: 'light', accent: '#e63950' });
    expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'light', accent: '#e63950', surface: null });
    expect(Object.keys(legacyFixtureSnapshot())).to.not.include('tokens');
    expect(Object.keys(storedRecord())).to.not.include('tokens');
    const expectedNames = new Set<string>(['--lr-theme-accent', ...ALL_RAMP_PROPERTIES]);
    for (const name of Object.keys(inlineThemeProperties())) expect(expectedNames.has(name), name).to.equal(true);
    expect(ownershipList()).to.have.members([...BRAND_RAMP_PROPERTIES]);
    // The same cross-look contrast floor applies with no token map selected.
    expect(Object.fromEntries(BRAND_RAMP_PROPERTIES.map((name) => [name, inline(name)]))).to.deep.equal({
      '--lr-theme-color-brand-fill-quiet': 'rgb(252 227 230)',
      '--lr-theme-color-brand-fill-normal': 'rgb(241 146 159)',
      '--lr-theme-color-brand-fill-loud': 'rgb(184 46 64)',
      '--lr-theme-color-brand-border-quiet': 'rgb(246 180 189)',
      '--lr-theme-color-brand-border-normal': 'rgb(190 90 103)',
      '--lr-theme-color-brand-border-loud': 'rgb(147 37 51)',
      '--lr-theme-color-brand-on-quiet': 'rgb(0 0 0)',
      '--lr-theme-color-brand-on-normal': 'rgb(0 0 0)',
      '--lr-theme-color-brand-on-loud': 'rgb(255 255 255)',
      '--lr-theme-color-focus': 'rgb(230 57 80)',
    });
  });

  it('writes bare values inline and round-trips them through the getter, storage and the event', async () => {
    const tokens = { [T('font-size-m')]: '0.875rem', [T('border-radius-m')]: ' 0.5rem ' };
    const event = new Promise<CustomEvent>((resolve) => {
      window.addEventListener('lr-style-change', (changed) => resolve(changed as CustomEvent), { once: true });
    });
    setStyleForTest({ mode: 'light', tokens });
    const detail = (await event).detail as { style: { overrides?: unknown } };
    const expected = { [T('font-size-m')]: '0.875rem', [T('border-radius-m')]: '0.5rem' };
    expect(inline(T('font-size-m'))).to.equal('0.875rem');
    expect(inline(T('border-radius-m'))).to.equal('0.5rem');
    expect(legacyFixtureSnapshot().tokens).to.deep.equal(expected);
    expect(storedRecord()['overrides']).to.deep.equal(expected);
    expect(detail.style.overrides).to.deep.equal(expected);
    expect(ownershipList()).to.deep.equal([T('font-size-m'), T('border-radius-m')]);
  });

  it('writes the branch for the resolved mode and swaps it on an automatic flip', () => {
    const tokens = { [T('color-surface-default')]: { light: '#fafafa', dark: '#111111' } };
    setStyleForTest({ mode: 'light', tokens });
    expect(inline(T('color-surface-default'))).to.equal('#fafafa');
    setStyleForTest({ mode: 'dark' });
    expect(inline(T('color-surface-default'))).to.equal('#111111');

    const scheme = mockColorScheme(false);
    const details: Array<{ style?: { overrides?: unknown } }> = [];
    const onChange = (event: Event) => details.push((event as CustomEvent).detail);
    window.addEventListener('lr-style-change', onChange);
    try {
      setStyleForTest({ mode: 'auto' });
      expect(inline(T('color-surface-default'))).to.equal('#fafafa');
      scheme.flip(true);
      expect(inline(T('color-surface-default'))).to.equal('#111111');
      expect(details[details.length - 1]?.style?.overrides).to.deep.equal({ [T('color-surface-default')]: { light: '#fafafa', dark: '#111111' } });
    } finally {
      window.removeEventListener('lr-style-change', onChange);
      scheme.restore();
    }
  });

  it('writes only bare values with mode unset, keeps per-mode entries in the snapshot, and applies no floor', () => {
    setStyleForTest({
      mode: 'unset',
      tokens: {
        [T('color-text-quiet')]: '#fafafa',
        [T('color-surface-default')]: { light: '#fafafa', dark: '#111111' },
      },
    });
    expect(inline(T('color-text-quiet'))).to.equal('#fafafa');
    expect(inline(T('color-surface-default'))).to.equal('');
    expect(legacyFixtureSnapshot().tokens).to.deep.equal({
      [T('color-text-quiet')]: '#fafafa',
      [T('color-surface-default')]: { light: '#fafafa', dark: '#111111' },
    });
  });

  it('keeps the map when tokens is omitted, and removes it for null, {} and an all-invalid map', () => {
    for (const removal of [null, {}, { color: 'red', [T('x')]: 'url(x)' }] as const) {
      setStyleForTest({ mode: 'light', tokens: { [T('x')]: '1px', [T('y')]: '2px' } });
      setStyleForTest({ mode: 'dark' });
      expect(inline(T('x'))).to.equal('1px');
      setStyleForTest({ tokens: removal as never });
      expect(inline(T('x')), JSON.stringify(removal)).to.equal('');
      expect(inline(T('y'))).to.equal('');
      expect(Object.keys(legacyFixtureSnapshot())).to.not.include('tokens');
      expect(Object.keys(storedRecord())).to.not.include('tokens');
      expect(ownershipList()).to.deep.equal([]);
    }
  });

  it('replaces the previous map wholesale', () => {
    setStyleForTest({ mode: 'light', tokens: { [T('a')]: '1px', [T('b')]: '2px' } });
    setStyleForTest({ tokens: { [T('b')]: '3px', [T('c')]: '4px' } });
    expect(inline(T('a'))).to.equal('');
    expect(inline(T('b'))).to.equal('3px');
    expect(inline(T('c'))).to.equal('4px');
    expect(legacyFixtureSnapshot().tokens).to.deep.equal({ [T('b')]: '3px', [T('c')]: '4px' });
  });

  it('never touches an application-owned inline value that is not in a map', () => {
    document.documentElement.style.setProperty(T('font-size-m'), '1.25rem');
    try {
      setStyleForTest({ mode: 'light', tokens: { [T('x')]: '1px' } });
      setStyleForTest({ tokens: { [T('y')]: '1px' } });
      setStyleForTest({ tokens: null, accent: '#e63950' });
      setStyleForTest({ accent: null });
      expect(inline(T('font-size-m'))).to.equal('1.25rem');
    } finally {
      document.documentElement.style.removeProperty(T('font-size-m'));
    }
  });

  it('drops every rejected name while valid siblings survive', async () => {
    const { names } = await tokenGrammar();
    for (const name of names.reject) {
      setStyleForTest({ mode: 'light', tokens: { [name]: '1px', [T('sibling')]: '2px' } as never });
      expect(legacyFixtureSnapshot().tokens, name).to.deep.equal({ [T('sibling')]: '2px' });
      expect(inline(T('sibling'))).to.equal('2px');
      if (name.startsWith('--')) expect(inline(name), name).to.equal('');
    }
    const accepted = Object.fromEntries(names.accept.map((name) => [name, '1px']));
    setStyleForTest({ tokens: accepted });
    expect(Object.keys(legacyFixtureSnapshot().tokens ?? {})).to.deep.equal(names.accept);
  });

  it('drops every rejected value and non-string shape, writing nothing for them', async () => {
    const { values } = await tokenGrammar();
    for (const value of values.reject) {
      setStyleForTest({ mode: 'light', tokens: { [T('hostile')]: value } });
      expect(legacyFixtureSnapshot().tokens, JSON.stringify(value)).to.equal(undefined);
      expect(inlineThemeProperties(), JSON.stringify(value)).to.deep.equal({});
    }
    const shapes: unknown[] = [42, [], {}, { light: 'url(x)', dark: 'url(y)' }, { light: 'red', other: 'blue' }, null, true];
    for (const shape of shapes) {
      setStyleForTest({ tokens: { [T('hostile')]: shape } as never });
      expect(legacyFixtureSnapshot().tokens, JSON.stringify(shape)).to.equal(undefined);
      expect(inlineThemeProperties()).to.deep.equal({});
    }
  });

  it('caps a map at 512 entries', () => {
    const map = (size: number) => Object.fromEntries(Array.from({ length: size }, (_, index) => [T(`cap-${index}`), '1px']));
    setStyleForTest({ mode: 'unset', tokens: map(513) });
    expect(legacyFixtureSnapshot().tokens).to.equal(undefined);
    expect(inline(T('cap-0'))).to.equal('');
    setStyleForTest({ tokens: map(512) });
    expect(Object.keys(legacyFixtureSnapshot().tokens ?? {}).length).to.equal(512);
    expect(inline(T('cap-511'))).to.equal('1px');
  });

  it('never throws for a hostile map, and rejects a map that is not a plain object', () => {
    const hostile = new Proxy({ [T('x')]: '1px' }, {
      getPrototypeOf() {
        throw new Error('hostile prototype');
      },
      ownKeys() {
        throw new Error('hostile keys');
      },
    });
    expect(() => setStyleForTest({ mode: 'light', tokens: hostile })).to.not.throw();
    expect(legacyFixtureSnapshot().tokens).to.equal(undefined);
    expect(inline(T('x'))).to.equal('');

    const throwingValue = { get [T('x')]() {
      throw new Error('hostile getter');
    } };
    expect(() => setStyleForTest({ tokens: throwingValue as never })).to.not.throw();
    expect(legacyFixtureSnapshot().tokens).to.equal(undefined);

    class ForeignMap {
      readonly [key: string]: string;
    }
    const instance = Object.assign(new ForeignMap(), { [T('x')]: '1px' });
    setStyleForTest({ tokens: instance as never });
    expect(legacyFixtureSnapshot().tokens).to.equal(undefined);
    expect(inline(T('x'))).to.equal('');
    setStyleForTest({ tokens: { [T('x')]: Object.assign(new ForeignMap(), { light: '1px' }) } as never });
    expect(legacyFixtureSnapshot().tokens).to.equal(undefined);
  });

  it('uses canonical Shadcn references without a document stylesheet', () => {
    document.adoptedStyleSheets = originalSheets;
    setLyraStyle({ look: 'shadcn', mode: 'dark', accent: 'emerald', overrides: { [T('color-text-quiet')]: '#8a8a8a' } });
    expect(inline(T('color-text-quiet'))).to.equal('#8a8a8a');
    expect(contrast(inline(T('color-text-quiet')), '#171717')).to.be.at.least(4.5);
  });

  it('restores an authored important reference after clearing runtime ownership', () => {
    const root = document.documentElement;
    const slot = '--_lr-ll-color-surface-default';
    const before = root.style.getPropertyValue(slot);
    const priority = root.style.getPropertyPriority(slot);
    root.style.setProperty(slot, '#eeeeee', 'important');
    try {
      setLyraStyle({ look: 'shadcn', mode: 'light', accent: null, overrides: { [T('color-surface-default')]: '#666666' } });
      setLyraStyle({ overrides: { [T('color-surface-default')]: '#444444', [T('color-text-quiet')]: '#cccccc' } });
      expect(root.style.getPropertyPriority(slot)).to.equal('');
      expect(root.style.getPropertyValue(slot)).to.equal('#444444');
      setLyraStyle({ overrides: { [T('color-text-quiet')]: '#737373' } });
      expect(root.style.getPropertyValue(slot)).to.equal('#eeeeee');
      expect(root.style.getPropertyPriority(slot)).to.equal('important');
    } finally {
      if (before) root.style.setProperty(slot, before, priority);
      else root.style.removeProperty(slot);
    }
  });

  it('projects a changed page override before resolving a raised-surface alias', () => {
    const root = document.documentElement;
    const slot = '--_lr-ll-color-surface-raised';
    const before = root.style.getPropertyValue(slot);
    const priority = root.style.getPropertyPriority(slot);
    root.style.setProperty(slot, 'var(--_lr-ll-color-surface-default)');
    try {
      setLyraStyle({ look: 'shadcn', mode: 'light', accent: null, overrides: { [T('color-surface-default')]: '#666666' } });
      setLyraStyle({ overrides: { [T('color-surface-default')]: '#ffffff', [T('color-text-quiet')]: '#737373' } });
      expect(inline(T('color-text-quiet'))).to.equal('#737373');
      expect(contrast(inline(T('color-text-quiet')), '#ffffff')).to.be.at.least(4.5);
      expect(getComputedStyle(root).getPropertyValue(T('color-surface-raised')).trim()).to.equal('#ffffff');
    } finally {
      if (before) root.style.setProperty(slot, before, priority);
      else root.style.removeProperty(slot);
    }
  });

  it('clears old page ownership before resolving a raised-surface alias', () => {
    const root = document.documentElement;
    const slot = '--_lr-ll-color-surface-raised';
    const before = root.style.getPropertyValue(slot);
    const priority = root.style.getPropertyPriority(slot);
    root.style.setProperty(slot, 'var(--_lr-ll-color-surface-default)');
    try {
      setLyraStyle({ look: 'shadcn', mode: 'light', accent: null, overrides: { [T('color-surface-default')]: '#666666' } });
      setLyraStyle({ overrides: { [T('color-text-quiet')]: '#737373' } });
      expect(inline(T('color-text-quiet'))).to.equal('#737373');
      expect(contrast(inline(T('color-text-quiet')), '#ffffff')).to.be.at.least(4.5);
      expect(getComputedStyle(root).getPropertyValue(T('color-surface-raised')).trim()).to.equal('#ffffff');
    } finally {
      if (before) root.style.setProperty(slot, before, priority);
      else root.style.removeProperty(slot);
    }
  });

  it('recomputes scoped floors when the inherited look changes with the same page surface', () => {
    const region = document.createElement('section');
    document.body.append(region);
    try {
      setLyraStyle({ look: 'shadcn', mode: 'light', accent: null, overrides: null });
      const choices = { mode: 'light' as const, overrides: { [T('color-text-quiet')]: '#737373' } };
      applyLyraStyleScope(region, choices);
      const read = () => getComputedStyle(region).getPropertyValue(T('color-text-quiet')).trim();
      expect(region.hasAttribute('data-lr-look')).to.equal(false);
      expect(read()).to.equal('#737373');
      expect(contrast(read(), '#fafafa')).to.be.at.least(4.5);
      setLyraStyle({ look: 'lyra' });
      applyLyraStyleScope(region, choices);
      expect(read()).to.not.equal('#737373');
      expect(contrast(read(), '#f6f8fa')).to.be.at.least(4.5);
      setLyraStyle({ look: 'shadcn' });
      applyLyraStyleScope(region, choices);
      expect(read()).to.equal('#737373');
    } finally {
      applyLyraStyleScope(region, null);
      region.remove();
    }
  });

  it('floors body and quiet text against the page and the raised surface', () => {
    setStyleForTest({ mode: 'light', tokens: { [T('color-surface-default')]: '#f0f0f0', [T('color-text-quiet')]: '#cccccc' } });
    expect(contrast(inline(T('color-text-quiet')), '#f0f0f0')).to.be.at.least(4.5);
    expect(legacyFixtureSnapshot().tokens?.[T('color-text-quiet')]).to.equal('#cccccc');

    setStyleForTest({
      tokens: { [T('color-surface-default')]: '#ffffff', [T('color-surface-raised')]: '#e0e0e0', [T('color-text-quiet')]: '#767676' },
    });
    expect(contrast('#767676', '#ffffff')).to.be.at.least(4.5);
    expect(inline(T('color-text-quiet'))).to.not.equal('#767676');
    expect(contrast(inline(T('color-text-quiet')), '#ffffff')).to.be.at.least(4.5);
    expect(contrast(inline(T('color-text-quiet')), '#e0e0e0')).to.be.at.least(4.5);

    // An explicit Lyra look supplies its raised reference when the map omits it.
    setLyraStyle({ look: 'lyra' });
    setStyleForTest({ mode: 'light', tokens: { [T('color-text-quiet')]: '#757575' } });
    expect(contrast(inline(T('color-text-quiet')), '#f6f8fa')).to.be.at.least(4.5);
    setStyleForTest({ mode: 'dark', tokens: { [T('color-text-quiet')]: '#8a8a8a' } });
    expect(contrast('#8a8a8a', '#1a1a1a')).to.be.at.least(4.5);
    expect(inline(T('color-text-quiet'))).to.not.equal('#8a8a8a');
    expect(contrast(inline(T('color-text-quiet')), '#22272e')).to.be.at.least(4.5);
    expect(legacyFixtureSnapshot().tokens?.[T('color-text-quiet')]).to.equal('#8a8a8a');
  });

  it('floors on-* against its fill and the strong-scrim foreground, synthesizing missing partners', () => {
    setStyleForTest({ mode: 'light', tokens: { [T('color-brand-fill-loud')]: '#1d4ed8', [T('color-brand-on-loud')]: '#333333' } });
    expect(inline(T('color-brand-on-loud'))).to.equal('rgb(255 255 255)');

    setStyleForTest({ tokens: { [T('color-success-fill-loud')]: '#0c7830' } });
    const synthesized = inline(T('color-success-on-loud'));
    expect(contrast(synthesized, '#0c7830')).to.be.at.least(4.5);
    expect(ownershipList()).to.include(T('color-success-on-loud'));
    expect(legacyFixtureSnapshot().tokens).to.deep.equal({ [T('color-success-fill-loud')]: '#0c7830' });
    setStyleForTest({ tokens: null });
    expect(inline(T('color-success-on-loud'))).to.equal('');

    setStyleForTest({ tokens: { [T('color-overlay-strong')]: 'rgb(0 0 0 / 0.92)', [T('color-on-strong-overlay')]: '#333333' } });
    expect(inline(T('color-on-strong-overlay'))).to.equal('rgb(255 255 255)');

    setStyleForTest({ tokens: { [T('color-overlay-strong')]: 'rgb(255 255 255 / 0.9)' } });
    expect(inline(T('color-on-strong-overlay'))).to.equal('rgb(0 0 0)');
    expect(ownershipList()).to.include(T('color-on-strong-overlay'));
  });

  it('floors boundaries, chart series and terminal colours, and leaves decorative tokens verbatim', () => {
    setStyleForTest({ mode: 'light', accent: null, tokens: FLOOR_MAP });
    for (const name of ['color-brand-border-normal', 'color-surface-border', 'color-border-strong', 'color-focus', 'color-chart-3']) {
      expect(contrast(inline(T(name)), '#ffffff'), name).to.be.at.least(3);
      expect(inline(T(name)), name).to.match(/^rgb\(/);
    }
    expect(contrast(inline(T('terminal-color-red')), '#e0e0e0')).to.be.at.least(4.5);
    const text = inline(T('color-text-normal'));
    expect(text).to.not.equal('#777777');
    expect(contrast(inline(T('terminal-bg-black')), text)).to.be.at.least(4.5);

    setStyleForTest({
      tokens: {
        [T('color-brand-border-quiet')]: '#fefefe',
        [T('color-surface-border-subtle')]: '#fdfdfd',
        [T('color-danger-on-quiet')]: '#fefefe',
      },
    });
    expect(inline(T('color-brand-border-quiet'))).to.equal('#fefefe');
    expect(inline(T('color-surface-border-subtle'))).to.equal('#fdfdfd');
    expect(inline(T('color-danger-on-quiet'))).to.equal('#fefefe');
  });

  it('writes passing literal colours and light-dark() values string-identical to the input', () => {
    const tokens = {
      [T('color-text-normal')]: '#111111',
      [T('color-text-quiet')]: '#333333',
      [T('color-focus')]: 'light-dark(#eeeeee, #111111)',
      [T('color-chart-1')]: 'oklch(0.3 0.1 250)',
    };
    setStyleForTest({ mode: 'light', accent: null, tokens });
    for (const [name, value] of Object.entries(tokens)) expect(inline(name), name).to.equal(value);
  });

  it('rejects unsupported external references while retaining valid overrides', () => {
    const tokens = {
      [T('color-surface-raised')]: 'var(--application-raised)',
      [T('color-text-quiet')]: '#333333',
      [T('terminal-color-red')]: '#771111',
      [T('color-text-normal')]: 'var(--application-text)',
      [T('terminal-bg-black')]: '#fafafa',
    };
    setStyleForTest({ mode: 'light', tokens });
    expect(inline(T('color-surface-raised'))).to.equal('');
    expect(inline(T('color-text-normal'))).to.equal('');
    for (const name of [T('color-text-quiet'), T('terminal-color-red'), T('terminal-bg-black')]) {
      expect(inline(name), name).to.equal(tokens[name]);
    }
  });

  it('prefers an explicit surface over the map surface, and mixes the accent over the map surface otherwise', () => {
    setStyleForTest({
      mode: 'light',
      surface: '#000000',
      tokens: { [T('color-surface-default')]: '#ffffff', [T('color-text-normal')]: '#111111' },
    });
    expect(contrast(inline(T('color-text-normal')), '#000000')).to.be.at.least(4.5);

    const capture = () => Object.fromEntries(BRAND_RAMP_PROPERTIES.map((name) => [name, inline(name)]));
    setStyleForTest({ mode: 'dark', accent: '#e63950', surface: '#101418', tokens: null });
    const expected = capture();
    setStyleForTest({ surface: null, tokens: { [T('color-surface-default')]: '#101418' } });
    expect(capture()).to.deep.equal(expected);
    expect(expected['--lr-theme-color-brand-fill-quiet']).to.not.equal('');
  });

  it('lets an accent override the map ramp, and reveals the map again when the accent is cleared', () => {
    setStyleForTest({ mode: 'light', accent: '#e63950', tokens: { [T('color-brand-fill-loud')]: '#123456' } });
    expect(inline(T('color-brand-fill-loud'))).to.equal('rgb(184 46 64)');
    setStyleForTest({ accent: null });
    expect(inline(T('color-brand-fill-loud'))).to.equal('#123456');
  });

  for (const blocked of ['setItem', 'getItem'] as const) {
    it(`keeps the map and the snapshot shape when Storage.${blocked} throws`, () => {
      setStyleForTest({ mode: 'light', tokens: null });
      const original = Storage.prototype[blocked];
      (Storage.prototype as unknown as Record<string, unknown>)[blocked] = () => {
        throw new Error('unavailable');
      };
      const details: LyraStyleChangeDetail[] = [];
      const onChange = (event: CustomEvent<LyraStyleChangeDetail>) => { details.push(event.detail); };
      window.addEventListener('lr-style-change', onChange);
      try {
        setStyleForTest({ mode: 'light', tokens: { [T('x')]: '1px' } });
        setStyleForTest({ mode: 'dark' });
        expect(inline(T('x'))).to.equal('1px');
        expect(legacyFixtureSnapshot().tokens).to.deep.equal({ [T('x')]: '1px' });
        setStyleForTest({ tokens: null });
        expect(legacyFixtureSnapshot()).to.deep.equal({ mode: 'dark', accent: 'emerald', surface: null });
        expect(Object.keys(details[details.length - 1]?.style ?? {})).to.not.include('overrides');
      } finally {
        window.removeEventListener('lr-style-change', onChange);
        (Storage.prototype as unknown as Record<string, unknown>)[blocked] = original;
        setStyleForTest({ mode: 'auto', accent: null, tokens: null });
      }
    });
  }

  it('dispatches the map on an automatic flip only while one is applied', () => {
    const scheme = mockColorScheme(false);
      const details: LyraStyleChangeDetail[] = [];
      const onChange = (event: CustomEvent<LyraStyleChangeDetail>) => { details.push(event.detail); };
    window.addEventListener('lr-style-change', onChange);
    try {
      setStyleForTest({ mode: 'auto', tokens: null });
      scheme.flip(true);
      expect(Object.keys(details[details.length - 1]?.style ?? {})).to.not.include('overrides');
      setStyleForTest({ tokens: { [T('x')]: '1px' } });
      scheme.flip(false);
      expect(details[details.length - 1]?.['style']?.['overrides']).to.deep.equal({ [T('x')]: '1px' });
    } finally {
      window.removeEventListener('lr-style-change', onChange);
      scheme.restore();
    }
  });

  it('exposes only frozen maps, so a mutated event detail cannot change a later flip', () => {
    const scheme = mockColorScheme(false);
    let detail: { style?: { overrides?: Record<string, unknown> } } | undefined;
    const onChange = (event: Event) => {
      detail ??= (event as CustomEvent).detail;
    };
    window.addEventListener('lr-style-change', onChange);
    try {
      setStyleForTest({ mode: 'auto', tokens: { [T('space-m')]: { light: '1px', dark: '2px' }, [T('space-s')]: '3px' } });
      const tokens = legacyFixtureSnapshot().tokens as Record<string, unknown>;
      expect(Object.isFrozen(tokens)).to.equal(true);
      expect(Object.isFrozen(tokens[T('space-m')])).to.equal(true);
      if (!detail?.style?.overrides) throw new Error('Expected a detail map');
      const map = detail.style.overrides;
      expect(() => {
        map[T('space-s')] = '9px';
      }).to.throw(TypeError);
      expect(() => {
        (map[T('space-m')] as Record<string, string>)['dark'] = '9px';
      }).to.throw(TypeError);
      scheme.flip(true);
      expect(inline(T('space-m'))).to.equal('2px');
      expect(inline(T('space-s'))).to.equal('3px');
    } finally {
      window.removeEventListener('lr-style-change', onChange);
      scheme.restore();
    }
  });

  it('normalizes corrupt stored overrides safely', () => {
    for (const overrides of ['red', ['red'], { [T('x')]: 'url(x)', color: 'red' }, 42]) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'light', accent: null, surface: null, overrides }));
      expect(() => legacyFixtureSnapshot()).to.not.throw();
      expect(legacyFixtureSnapshot(), JSON.stringify(overrides)).to.deep.equal({ mode: 'light', accent: null, surface: null });
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'light', overrides: { [T('x')]: '1px', [T('y')]: 'url(y)' } }));
    expect(legacyFixtureSnapshot().tokens).to.deep.equal({ [T('x')]: '1px' });
  });

  it('reads a saved v1 token map into a runtime look and drops unsafe values', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      mode: 'light',
      tokens: { [T('x')]: '1px', [T('y')]: 'url(y)' },
    }));
    setLyraStyle({});
    const style = getLyraStyle();
    expect(style.look).to.equal('custom');
    expect(style.lookForm).to.equal('runtime');
    expect(style.overrides).to.equal(undefined);
    expect(inline(T('x'))).to.equal('1px');
    expect(inline(T('y'))).to.equal('');
    expect(storedRecord()['tokens']).to.deep.equal({ [T('x')]: '1px' });
  });

  it('survives a style-attribute re-parse with every owned, ramp and accent value intact', async () => {
    const { values } = await tokenGrammar();
    const tokens = Object.fromEntries(values.accept.map((value, index) => [T(`round-trip-${index}`), value]));
    setStyleForTest({ mode: 'light', accent: '#e63950', tokens });
    const copy = document.createElement('div');
    copy.setAttribute('style', document.documentElement.getAttribute('style') ?? '');
    const names = [...ownershipList(), ...ALL_RAMP_PROPERTIES, '--lr-theme-accent'];
    expect(ownershipList()).to.have.members([...Object.keys(tokens), ...BRAND_RAMP_PROPERTIES]);
    for (const name of names) expect(copy.style.getPropertyValue(name), name).to.equal(document.documentElement.style.getPropertyValue(name));
  });

  it('fails an unbalanced accent, surface or accent branch closed', () => {
    setStyleForTest({ mode: 'light', accent: 'rgb(0 0 0' });
    expect(legacyFixtureSnapshot().accent).to.equal(null);
    expect(inline('--lr-theme-accent')).to.equal('');
    for (const name of ALL_RAMP_PROPERTIES) expect(inline(name), name).to.equal('');
    setStyleForTest({ accent: null, surface: 'color-mix(in srgb, red, blue' });
    expect(legacyFixtureSnapshot().surface).to.equal(null);
    setStyleForTest({ mode: 'dark', surface: null, accent: { brand: { light: 'rgb(0 0 0', dark: '#ffffff' } } });
    expect(legacyFixtureSnapshot().accent).to.deep.equal({ brand: { light: null, dark: '#ffffff' } });
  });

  for (const kind of ['context', 'pixels'] as const) {
    it(`writes every token verbatim when the canvas ${kind === 'context' ? 'has no 2D context' : 'cannot read pixels'}`, () => {
      const tokens = {
        [T('color-text-quiet')]: '#cccccc',
        [T('color-success-fill-loud')]: '#0c7830',
        [T('font-size-m')]: '1rem',
      };
      withCanvasFailure(kind, () => {
        setStyleForTest({ mode: 'light', accent: '#e63950', tokens });
        for (const [name, value] of Object.entries(tokens)) expect(inline(name), name).to.equal(value);
        expect(inline(T('color-success-on-loud'))).to.equal('');
        expect(ownershipList()).to.deep.equal(Object.keys(tokens));
        expect(legacyFixtureSnapshot().accent).to.equal(null);
        expect(inline('--lr-theme-accent')).to.equal('');
        expect(legacyFixtureSnapshot().tokens).to.deep.equal(tokens);
        expect(storedRecord()['overrides']).to.deep.equal(tokens);
      });
    });
  }

  for (const [label, install] of hostileExpandos) {
    it(`survives a hostile ownership expando: ${label}`, () => {
      const root = document.documentElement;
      root.style.setProperty('display', 'block');
      root.style.setProperty('color', 'red');
      root.style.setProperty('--lr-theme-font-size-m', '1.5rem');
      root.style.setProperty('--lr-theme-hostile-0', '1px');
      root.style.setProperty('--lr-theme-hostile-600', '1px');
      install(root);
      try {
        expect(() => setStyleForTest({ mode: 'light', tokens: { [T('x')]: '1px' } })).to.not.throw();
        expect(() => setStyleForTest({ tokens: null })).to.not.throw();
        expect(root.style.getPropertyValue('display')).to.equal('block');
        expect(root.style.getPropertyValue('color')).to.equal('red');
        if (label === 'foreign names') expect(inline('--lr-theme-font-size-m')).to.equal('');
        else expect(inline('--lr-theme-font-size-m')).to.equal('1.5rem');
        if (label === '10,000 valid names') {
          expect(inline('--lr-theme-hostile-0')).to.equal('');
          expect(inline('--lr-theme-hostile-600')).to.equal('1px');
        }
      } finally {
        delete (root as unknown as Record<symbol, unknown>)[OWNERSHIP_KEY];
        for (const name of ['display', 'color', '--lr-theme-font-size-m', '--lr-theme-hostile-0', '--lr-theme-hostile-600']) {
          root.style.removeProperty(name);
        }
      }
    });
  }

  for (const surface of [null, '#fafafa']) {
    it(`diff-writes: identical re-apply and one-value change with accent background ${surface}`, async () => {
      // A quoted value too: WebKit re-serializes it with double quotes, which must not read as a change.
      const tokens = { [T('a')]: '1px', [T('b')]: '2px', [T('color-text-normal')]: '#111111', [T('font-family-body')]: '\'Geist\', sans-serif' };
      setStyleForTest({ mode: 'light', accent: '#e63950', surface, tokens });
      const rootStyle = document.documentElement.style;
      const originalSet = CSSStyleDeclaration.prototype.setProperty;
      const originalRemove = CSSStyleDeclaration.prototype.removeProperty;
      const calls = { set: 0, remove: 0 };
      CSSStyleDeclaration.prototype.setProperty = function (this: CSSStyleDeclaration, ...args: Parameters<CSSStyleDeclaration['setProperty']>) {
        if (this === rootStyle) calls.set += 1;
        return originalSet.apply(this, args);
      };
      CSSStyleDeclaration.prototype.removeProperty = function (this: CSSStyleDeclaration, ...args: Parameters<CSSStyleDeclaration['removeProperty']>) {
        if (this === rootStyle) calls.remove += 1;
        return originalRemove.apply(this, args);
      };
      const records: MutationRecord[] = [];
      const observer = new MutationObserver((batch) => records.push(...batch));
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
      try {
        setStyleForTest({ mode: 'light', accent: '#e63950', surface, tokens });
        await Promise.resolve();
        records.push(...observer.takeRecords());
        expect(calls).to.deep.equal({ set: 0, remove: 0 });
        expect(records.length).to.equal(0);

        setStyleForTest({ tokens: { ...tokens, [T('b')]: '3px' } });
        expect(calls).to.deep.equal({ set: 1, remove: 0 });

        calls.set = 0;
        rootStyle.removeProperty(T('a'));
        calls.remove = 0;
        setStyleForTest({ tokens: null });
        expect(calls).to.deep.equal({ set: 0, remove: 5 });
        for (const name of [T('b'), T('color-text-normal'), T('font-family-body'), '--_lr-ll-color-text-normal', '--_lr-ld-color-text-normal']) {
          expect(appliedThemeValue(name), name).to.equal('');
        }
      } finally {
        observer.disconnect();
        CSSStyleDeclaration.prototype.setProperty = originalSet;
        CSSStyleDeclaration.prototype.removeProperty = originalRemove;
      }
    });
  }
});
