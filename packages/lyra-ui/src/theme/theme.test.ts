import { expect } from '@open-wc/testing';
import { applyLyraStyleScope, createLyraThemeBootstrap, lyraThemeBootstrap, setLyraStyle } from './theme.js';
import {
  setStyleForTest,
  STORAGE_KEY,
  ALL_RAMP_PROPERTIES,
  OWNERSHIP_KEY,
  ownershipList,
  deleteOwnershipList,
  appliedThemeValue,
  inlineThemeProperties,
  parseColor,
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

// This exercises the config-resolution prelude that lets the external, non-module
// `theme-bootstrap.js` asset (byte-identical to `lyraThemeBootstrap`) read its own <script>
// element's `data-lr-theme-storage-key`/`data-lr-theme-attributes` overrides at parse time -- see
// `applyStoredThemeBeforePaint` in theme.ts. Every case here runs the serialized IIFE *string*
// through `new Function(...)()`, exactly like the generated static asset is executed, rather than
// calling the exported factory as an ordinary in-process function: a helper that only survives
// direct invocation, and throws once serialized because it referenced something outside its own
// closure, would pass the latter and fail the former.
describe('lyraThemeBootstrap script-tag configuration', () => {
  function withCurrentScript<T>(script: HTMLScriptElement | null, run: () => T): T {
    Object.defineProperty(document, 'currentScript', { configurable: true, get: () => script });
    try {
      return run();
    } finally {
      delete (document as unknown as { currentScript?: unknown }).currentScript;
    }
  }

  function scriptTag(attributes: Record<string, string> = {}): HTMLScriptElement {
    const script = document.createElement('script');
    for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value);
    return script;
  }

  const customStorageKey = 'application-theme';

  for (const mode of ['light', 'dark', 'system'] as const) {
    it(`restores ${mode} prepaint without replacing host-owned style axes`, () => {
      const root = document.documentElement;
      const fixed = { 'data-lr-look': 'lyra', 'data-lr-surface': 'solid', 'data-lr-density': 'compact', 'data-lr-accent': 'none' };
      const previous = Object.fromEntries(Object.keys(fixed).map(name => [name, root.getAttribute(name)]));
      const previousStyle = root.getAttribute('style');
      try {
        for (const [name, value] of Object.entries(fixed)) root.setAttribute(name, value);
        root.style.setProperty('--lr-theme-radius', '7px', 'important');
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, mode, look: 'material', treatment: 'glass', accentName: 'ruby',
          tokens: { '--lr-theme-radius': '12px' } }));
        const stored = localStorage.getItem(STORAGE_KEY);
        withCurrentScript(scriptTag({ 'data-lr-theme-restore': 'mode' }), () => new Function(lyraThemeBootstrap)());
        for (const [name, value] of Object.entries(fixed)) expect(root.getAttribute(name), name).to.equal(value);
        expect(root.getAttribute('data-lr-mode')).to.equal(mode);
        expect(root.getAttribute('data-theme')).to.equal(mode === 'system'
          ? matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' : mode);
        expect(root.style.getPropertyValue('--lr-theme-radius')).to.equal('7px');
        expect(root.style.getPropertyPriority('--lr-theme-radius')).to.equal('important');
        expect(localStorage.getItem(STORAGE_KEY)).to.equal(stored);
      } finally {
        for (const [name, value] of Object.entries(previous)) {
          if (value === null) root.removeAttribute(name); else root.setAttribute(name, value);
        }
        if (previousStyle === null) root.removeAttribute('style'); else root.setAttribute('style', previousStyle);
      }
    });
  }

  it('restores a space-separated axis list prepaint, painting a custom accent without host axes', () => {
    const root = document.documentElement;
    const fixed = { 'data-lr-look': 'lyra', 'data-lr-surface': 'solid', 'data-lr-density': 'compact' };
    const previous = Object.fromEntries(Object.keys(fixed).map(name => [name, root.getAttribute(name)]));
    try {
      for (const [name, value] of Object.entries(fixed)) root.setAttribute(name, value);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, mode: 'dark', look: 'shadcn', treatment: 'glass',
        accent: '#e63950', overrides: { '--lr-theme-radius': '12px' } }));
      const stored = localStorage.getItem(STORAGE_KEY);
      withCurrentScript(scriptTag({ 'data-lr-theme-restore': 'mode accent' }), () => new Function(lyraThemeBootstrap)());
      for (const [name, value] of Object.entries(fixed)) expect(root.getAttribute(name), name).to.equal(value);
      expect(root.getAttribute('data-lr-mode')).to.equal('dark');
      expect(root.getAttribute('data-lr-accent')).to.equal('custom');
      expect(appliedThemeValue('--lr-theme-accent')).to.equal('#e63950');
      expect(root.style.getPropertyValue('--lr-theme-radius')).to.equal('');
      expect(localStorage.getItem(STORAGE_KEY)).to.equal(stored);
    } finally {
      for (const [name, value] of Object.entries(previous)) {
        if (value === null) root.removeAttribute(name); else root.setAttribute(name, value);
      }
    }
  });

  it('keeps factory mode-only restoration when the script policy is invalid', () => {
    const root = document.documentElement;
    const previous = root.getAttribute('data-lr-surface');
    try {
      root.setAttribute('data-lr-surface', 'solid');
      withCurrentScript(scriptTag({ 'data-lr-theme-restore': 'invalid' }), () =>
        new Function(createLyraThemeBootstrap({ restore: 'mode' }))());
      expect(root.getAttribute('data-lr-surface')).to.equal('solid');
      expect(root.getAttribute('data-lr-mode')).to.equal('system');
    } finally {
      if (previous === null) root.removeAttribute('data-lr-surface'); else root.setAttribute('data-lr-surface', previous);
    }
  });

  afterEach(() => {
    resetRoot();
    localStorage.removeItem(customStorageKey);
  });

  it('behaves identically to today when the hosting <script> carries no configuration attributes', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'dark', accent: null }));
    withCurrentScript(scriptTag(), () => new Function(lyraThemeBootstrap)());
    expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
  });

  it('falls back to the defaults, and never throws, when currentScript is null (module/async misuse)', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'light', accent: null }));
    expect(() => withCurrentScript(null, () => new Function(lyraThemeBootstrap)())).to.not.throw();
    expect(document.documentElement.getAttribute('data-theme')).to.equal('light');
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('light');
  });

  it('reads the host defaults JSON from the classic script and ignores malformed JSON', () => {
    withCurrentScript(scriptTag({ 'data-lr-theme-defaults': '{"density":"compact","accent":null}' }), () =>
      new Function(lyraThemeBootstrap)());
    expect(document.documentElement.getAttribute('data-lr-density')).to.equal('compact');
    expect(document.documentElement.getAttribute('data-lr-accent')).to.equal('none');
    withCurrentScript(scriptTag({ 'data-lr-theme-defaults': '{' }), () =>
      new Function(createLyraThemeBootstrap({ defaults: { density: 'touch' } }))());
    expect(document.documentElement.getAttribute('data-lr-density')).to.equal('touch');
  });

  it('reads a valid data-lr-theme-storage-key override from the hosting <script>', () => {
    localStorage.setItem(customStorageKey, JSON.stringify({ mode: 'dark', accent: null }));
    const script = scriptTag({ 'data-lr-theme-storage-key': customStorageKey });
    withCurrentScript(script, () => new Function(lyraThemeBootstrap)());
    expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
  });

  it('keeps createLyraThemeBootstrap({ storageKey }) inline output unaffected by an absent script-tag override', () => {
    localStorage.setItem(customStorageKey, JSON.stringify({ mode: 'dark', accent: null }));
    withCurrentScript(scriptTag(), () =>
      new Function(createLyraThemeBootstrap({ storageKey: customStorageKey }))());
    expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
  });

  it('reads a valid data-lr-theme-attributes override, replacing (not merging with) the default attribute list', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'dark', accent: null }));
    const script = scriptTag({ 'data-lr-theme-attributes': 'data-app-mode' });
    try {
      withCurrentScript(script, () => new Function(lyraThemeBootstrap)());
      expect(document.documentElement.getAttribute('data-app-mode')).to.equal('dark');
      expect(document.documentElement.getAttribute('data-theme')).to.equal(null);
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal(null);
    } finally {
      document.documentElement.removeAttribute('data-app-mode');
    }
  });

  it('accepts a space-separated multi-attribute override', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'light', accent: null }));
    const script = scriptTag({ 'data-lr-theme-attributes': 'data-app-a  data-app-b' });
    try {
      withCurrentScript(script, () => new Function(lyraThemeBootstrap)());
      expect(document.documentElement.getAttribute('data-app-a')).to.equal('light');
      expect(document.documentElement.getAttribute('data-app-b')).to.equal('light');
    } finally {
      document.documentElement.removeAttribute('data-app-a');
      document.documentElement.removeAttribute('data-app-b');
    }
  });

  it('falls back to the default storage key when the override exceeds the length bound', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'dark', accent: null }));
    const oversizedKey = 'a'.repeat(201);
    const script = scriptTag({ 'data-lr-theme-storage-key': oversizedKey });
    withCurrentScript(script, () => new Function(lyraThemeBootstrap)());
    expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
    expect(localStorage.getItem(oversizedKey)).to.equal(null);
  });

  it('falls back to the default storage key when the override is an empty string', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'dark', accent: null }));
    const script = scriptTag({ 'data-lr-theme-storage-key': '' });
    withCurrentScript(script, () => new Function(lyraThemeBootstrap)());
    expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
  });

  const rejectedAttributeLists: ReadonlyArray<readonly [string, string]> = [
    ['an on* event handler name', 'onload'],
    ['the style attribute', 'style'],
    ['the class attribute', 'class'],
    ['the id attribute', 'id'],
    ['names with no data- prefix', 'x y'],
    ['a name containing a quote', 'data-x"y'],
    ['a name containing =', 'data-x=y'],
    ['a name containing a control character', 'data-x\0y'],
    ['a duplicated name', 'data-lr-theme data-lr-theme'],
    ['an empty list', ''],
  ];

  for (const [description, rawValue] of rejectedAttributeLists) {
    it(`rejects ${description} and falls back to the default attribute list`, () => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'dark', accent: null }));
      const script = scriptTag({ 'data-lr-theme-attributes': rawValue });
      withCurrentScript(script, () => new Function(lyraThemeBootstrap)());
      expect(document.documentElement.getAttribute('data-theme')).to.equal('dark');
      expect(document.documentElement.getAttribute('data-lr-theme')).to.equal('dark');
    });
  }
});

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

describe('lyraThemeBootstrap token maps', () => {
  afterEach(resetRoot);

  /** Applies `record` through the runtime, captures the inline state, then clears it for the bootstrap. */
  function runtimeThenBootstrap(record: Parameters<typeof setStyleForTest>[0]) {
    setStyleForTest(record);
    const expected = { inline: inlineThemeProperties(), owned: ownershipList() };
    applyLyraStyleScope(document.documentElement, null);
    deleteOwnershipList();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-lr-theme');
    new Function(lyraThemeBootstrap)();
    return { expected, actual: { inline: inlineThemeProperties(), owned: ownershipList() } };
  }

  const records: Array<[string, Parameters<typeof setStyleForTest>[0]]> = [
    ['bare values only', { mode: 'light', accent: null, tokens: { [T('font-size-m')]: '1rem', [T('border-radius-m')]: '4px' } }],
    ['per-mode values (light)', { mode: 'light', accent: null, tokens: { [T('color-surface-default')]: { light: '#fafafa', dark: '#111111' }, [T('x')]: { light: '1px', dark: null } } }],
    ['per-mode values (dark)', { mode: 'dark', accent: null, tokens: { [T('color-surface-default')]: { light: '#fafafa', dark: '#111111' }, [T('x')]: { light: '1px', dark: null } } }],
    ['a map plus accent plus surface', {
      mode: 'dark',
      accent: { brand: '#e63950', danger: '#c81e3a' },
      surface: '#101418',
      tokens: { [T('color-brand-fill-loud')]: '#123456', [T('color-text-normal')]: '#eeeeee', [T('color-chart-1')]: '#202020' },
    }],
    ['repairs in every floor row, light', { mode: 'light', accent: null, tokens: FLOOR_MAP }],
    ['repairs in every floor row, dark', { mode: 'dark', accent: '#4f8ff7', tokens: FLOOR_MAP }],
    ['unresolved references', {
      mode: 'light',
      accent: null,
      tokens: {
        [T('color-surface-raised')]: 'var(--application-raised)',
        [T('color-text-quiet')]: '#cccccc',
        [T('terminal-color-red')]: '#ffeeee',
        [T('color-text-normal')]: 'var(--application-text)',
        [T('terminal-bg-black')]: '#fafafa',
      },
    }],
    ['a strong scrim foreground repair', { mode: 'light', accent: null, tokens: { [T('color-overlay-strong')]: 'rgb(0 0 0 / 0.92)', [T('color-on-strong-overlay')]: '#333333' } }],
    ['unset', { mode: 'unset', accent: '#e63950', tokens: { [T('x')]: '1px', [T('color-surface-default')]: { light: '#fafafa', dark: '#111111' } } }],
  ];

  for (const [label, record] of records) {
    it(`applies the same inline values as the runtime: ${label}`, () => {
      const { expected, actual } = runtimeThenBootstrap(record);
      expect(actual).to.deep.equal(expected);
      expect(Object.keys(expected.inline).length).to.be.greaterThan(0);
    });
  }

  it('keeps modern absolute accent colors consistent in the pre-paint bootstrap', function () {
    const accent = 'color(display-p3 1 0 0)';
    if (!CSS.supports('color', accent)) this.skip();

    const { expected, actual } = runtimeThenBootstrap({ mode: 'light', accent });
    const accentValue = expected.inline[T('accent')];
    const loud = expected.inline[T('color-brand-fill-loud')] ?? '';
    expect(accentValue).to.be.a('string').and.not.empty;
    expect(loud).to.be.a('string').and.not.empty;
    const [red, green, blue] = parseColor(loud);
    expect(red).to.be.greaterThan(green);
    expect(red).to.be.greaterThan(blue);
    expect(actual).to.deep.equal(expected);
  });

  for (const look of ['shadcn', 'lyra']) {
    it(`uses the selected raised surface in runtime and bootstrap: ${look}`, () => {
      setLyraStyle({ look, mode: 'dark', accent: null, overrides: { [T('color-text-quiet')]: '#8a8a8a' } });
      const expected = inlineThemeProperties();
      const color = inline(T('color-text-quiet'));
      expect(color === '#8a8a8a').to.equal(look === 'shadcn');
      expect(contrast(color, look === 'lyra' ? '#22272e' : '#171717')).to.be.at.least(4.5);
      applyLyraStyleScope(document.documentElement, null);
      new Function(lyraThemeBootstrap)();
      expect(inlineThemeProperties()).to.deep.equal(expected);
    });
  }

  it('includes the repaired and synthesized values (non-vacuous floor parity)', () => {
    const { expected, actual } = runtimeThenBootstrap({ mode: 'light', accent: null, tokens: FLOOR_MAP });
    expect(actual).to.deep.equal(expected);
    expect(expected.inline[T('color-success-on-loud')]).to.match(/^rgb\(/);
    expect(expected.inline[T('color-on-strong-overlay')]).to.equal('rgb(0 0 0)');
    expect(expected.inline[T('color-text-quiet')]).to.not.equal('#999999');
    expect(expected.owned).to.include(T('color-success-on-loud'));
  });

  it('writes nothing before paint for any rejected value or name', async () => {
    const { names, values } = await tokenGrammar();
    const cases = [
      ...values.reject.map((value) => ({ [T('hostile')]: value })),
      ...names.reject.map((name) => ({ [name]: '1px' })),
    ];
    for (const tokens of cases) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'light', accent: null, tokens }));
      new Function(lyraThemeBootstrap)();
      expect(inlineThemeProperties(), JSON.stringify(tokens)).to.deep.equal({});
      expect(ownershipList()).to.deep.equal([]);
    }
  });

  it('writes nothing before paint for a stored map above the entry cap', () => {
    const map = (size: number) => Object.fromEntries(Array.from({ length: size }, (_, index) => [T(`cap-${index}`), '1px']));
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'light', accent: null, tokens: map(513) }));
    new Function(lyraThemeBootstrap)();
    expect(inlineThemeProperties()).to.deep.equal({});
    expect(ownershipList()).to.deep.equal([]);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'light', accent: null, tokens: map(512) }));
    new Function(lyraThemeBootstrap)();
    expect(Object.keys(inlineThemeProperties()).length).to.equal(512);
  });

  it('writes bare values only for a stored unset mode', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      mode: 'unset',
      tokens: { [T('x')]: '1px', [T('color-text-quiet')]: '#fafafa', [T('y')]: { light: '1px', dark: '2px' } },
    }));
    new Function(lyraThemeBootstrap)();
    expect(inlineThemeProperties()).to.deep.equal({ [T('x')]: '1px', [T('color-text-quiet')]: '#fafafa' });
  });

  it('hands its ownership list to the runtime, which removes every bootstrap-written name', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      mode: 'light',
      tokens: { [T('x')]: '1px', [T('color-success-fill-loud')]: '#0c7830' },
    }));
    // No expando: a map stored by a previous page.
    deleteOwnershipList();
    new Function(lyraThemeBootstrap)();
    expect(ownershipList()).to.deep.equal([T('x'), T('color-success-fill-loud'), T('color-success-on-loud')]);
    expect(inline(T('color-success-on-loud'))).to.not.equal('');
    // This module never wrote these names itself (the previous test cleared its own list), so only
    // the handed-over list can remove them.
    setLyraStyle({ look: 'lyra' });
    expect(inlineThemeProperties()).to.deep.equal({});
  });

  it('is inline-script safe', () => {
    expect(lyraThemeBootstrap).to.not.match(/<\/|<!--|<script/i);
    expect(lyraThemeBootstrap.includes(String.fromCharCode(0x2028))).to.equal(false);
    expect(lyraThemeBootstrap.includes(String.fromCharCode(0x2029))).to.equal(false);
  });

  it('uses the named default without an inline ramp for a stored unbalanced accent', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'light', accent: 'rgb(0 0 0' }));
    new Function(lyraThemeBootstrap)();
    expect(document.documentElement.getAttribute('data-lr-accent')).to.equal('emerald');
    expect(inlineThemeProperties()).to.deep.equal({});
  });

  for (const kind of ['context', 'pixels'] as const) {
    it(`matches the runtime when the canvas ${kind === 'context' ? 'has no 2D context' : 'cannot read pixels'}`, () => {
      withCanvasFailure(kind, () => {
        const { expected, actual } = runtimeThenBootstrap({
          mode: 'light',
          accent: '#e63950',
          tokens: { [T('color-text-quiet')]: '#cccccc', [T('color-success-fill-loud')]: '#0c7830' },
        });
        expect(actual).to.deep.equal(expected);
        expect(expected.inline).to.deep.equal({ [T('color-text-quiet')]: '#cccccc', [T('color-success-fill-loud')]: '#0c7830' });
      });
    });
  }

  for (const [label, install] of hostileExpandos) {
    it(`still applies the mode and the tokens with a hostile ownership expando: ${label}`, () => {
      const root = document.documentElement;
      root.style.setProperty('display', 'block');
      root.style.setProperty('color', 'red');
      root.style.setProperty('--lr-theme-font-size-m', '1.5rem');
      root.style.setProperty('--lr-theme-hostile-0', '1px');
      root.style.setProperty('--lr-theme-hostile-600', '1px');
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: 'dark', tokens: { [T('x')]: '1px' } }));
      install(root);
      try {
        expect(() => new Function(lyraThemeBootstrap)()).to.not.throw();
        expect(root.getAttribute('data-lr-theme')).to.equal('dark');
        expect(inline(T('x'))).to.equal('1px');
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
});
