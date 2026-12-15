import { expect } from '@open-wc/testing';
import { applyLyraThemeBootstrapForTesting, setLyraStyle } from './theme.js';
import { contrastRatio, resolvedColorToken } from '../../test/color-contrast.js';

const KEY = 'lyra-theme';
const OWNERSHIP = Symbol.for('@aceshooting/lyra-ui.style-ownership.v1');
const LEGACY_TOKENS = Symbol.for('@aceshooting/lyra-ui.theme-tokens.v1');
const ROOT_ATTRIBUTES = ['data-lr-look', 'data-lr-density', 'data-lr-surface', 'data-lr-accent', 'data-lr-mode', 'data-lr-theme', 'data-theme', 'data-lr-theme-scope'];

function clearRoot(): void {
  setLyraStyle({ mode: 'unset', accent: null });
  localStorage.removeItem(KEY);
  const root = document.documentElement;
  for (const name of ROOT_ATTRIBUTES) root.removeAttribute(name);
  root.removeAttribute('style');
  delete (root as unknown as Record<symbol, unknown>)[OWNERSHIP];
  delete (root as unknown as Record<symbol, unknown>)[LEGACY_TOKENS];
}

function bootWith(record: Record<string, unknown>): CSSStyleDeclaration {
  localStorage.setItem(KEY, JSON.stringify({ version: 2, ...record }));
  applyLyraThemeBootstrapForTesting();
  return document.documentElement.style;
}

describe('theme pre-paint bootstrap token handling (module functions, called directly)', () => {
  let sheets: CSSStyleSheet[] = [];
  let previousSheets: CSSStyleSheet[] = [];
  before(async () => {
    sheets = await Promise.all(['theme.css', 'looks/shadcn.css', 'density.css', 'accents.css', 'surfaces/glass.css'].map(async path => {
      const response = await fetch(new URL(`../${path}`, import.meta.url));
      if (!response.ok) throw new Error(`Missing style fixture: ${path}`);
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(await response.text());
      return sheet;
    }));
  });
  beforeEach(() => {
    previousSheets = [...document.adoptedStyleSheets];
    document.adoptedStyleSheets = [...previousSheets, ...sheets];
    clearRoot();
  });
  afterEach(() => {
    clearRoot();
    document.adoptedStyleSheets = previousSheets;
  });

  const root = () => document.documentElement;

  for (const [name, value] of [
    ['blank', '   '],
    ['oversized', 'x'.repeat(257)],
    ['CSS-wide', 'inherit'],
    ['unbalanced parentheses', 'calc(1rem))'],
    ['unsupported function', 'unknown(1rem)'],
    ['declaration injection', '1rem;display:none'],
    ['array', ['1rem']],
    ['numeric', 12],
  ] as const) {
    it(`preserves the authored spacing when a stored ${name} override is invalid`, () => {
      root().style.setProperty('--lr-theme-space-m', '1.5rem');
      const style = bootWith({ mode: 'light', overrides: {
        '--lr-theme-space-m': value,
        '--lr-theme-font-sans': 'serif',
      } });
      expect(style.getPropertyValue('--lr-theme-space-m')).to.equal('1.5rem');
      expect(style.getPropertyValue('--lr-theme-font-sans')).to.equal('serif');
      expect(root().getAttribute('data-lr-mode')).to.equal('light');
    });
  }

  for (const mode of ['light', 'dark'] as const) {
    it(`paints the selected ${mode} branch before the style resolver is installed`, () => {
      root().style.setProperty('--_lr-style-resolver', '0');
      try {
        const style = bootWith({ mode, overrides: {
          '--lr-theme-color-brand-fill-loud': { light: '#123456', dark: '#abcdef' },
        } });
        expect(style.getPropertyValue('--lr-theme-color-brand-fill-loud')).to.equal(mode === 'light' ? '#123456' : '#abcdef');
        expect(style.getPropertyValue('--_lr-ll-color-brand-fill-loud')).to.equal('#123456');
        expect(style.getPropertyValue('--_lr-ld-color-brand-fill-loud')).to.equal('#abcdef');
      } finally {
        root().style.removeProperty('--_lr-style-resolver');
      }
    });
  }

  it('keeps balanced quoted token values and drops malformed light/dark branches', () => {
    const style = bootWith({ mode: 'dark', overrides: {
      '--lr-theme-font-sans': '"Inter Tight", sans-serif',
      '--lr-theme-font-bad': '"Unclosed (',
      '--lr-theme-color-text-quiet': { light: 5, dark: '#cccccc' },
      '--lr-theme-color-border-strong': { sepia: '#ffffff' },
      '--lr-theme-color-focus': {},
    } });
    expect(style.getPropertyValue('--lr-theme-font-sans')).to.equal('"Inter Tight", sans-serif');
    expect(style.getPropertyValue('--lr-theme-font-bad')).to.equal('');
    expect(style.getPropertyValue('--_lr-ld-color-text-quiet')).to.equal('#cccccc');
    expect(style.getPropertyValue('--_lr-ll-color-text-quiet')).to.equal('');
    expect(style.getPropertyValue('--_lr-ld-color-border-strong')).to.equal('');
    expect(style.getPropertyValue('--_lr-ld-color-focus')).to.equal('');
  });

  it('repairs a supplied foreground that cannot be read against its fill', () => {
    const style = bootWith({ mode: 'dark', overrides: {
      '--lr-theme-color-brand-fill-loud': '#ffeb3b',
      '--lr-theme-color-brand-on-loud': '#ffffff',
    } });
    expect(style.getPropertyValue('--_lr-ld-color-brand-fill-loud')).to.equal('#ffeb3b');
    expect(style.getPropertyValue('--_lr-ld-color-brand-on-loud')).to.equal('rgb(0 0 0)');
  });

  it('derives the foreground of a supplied fill that has none', () => {
    const style = bootWith({ mode: 'dark', overrides: { '--lr-theme-color-warning-fill-loud': '#aa3300' } });
    expect(style.getPropertyValue('--_lr-ld-color-warning-on-loud')).to.equal('rgb(255 255 255)');
  });

  it('leaves a foreground alone when its fill is not a resolvable color', () => {
    const style = bootWith({ mode: 'dark', overrides: {
      '--lr-theme-color-brand-fill-loud': 'var(--host-fill)',
      '--lr-theme-color-brand-on-loud': '#123456',
    } });
    expect(style.getPropertyValue('--_lr-ld-color-brand-on-loud')).to.equal('#123456');
  });

  it('pairs a strong overlay with a readable foreground, with or without an authored overlay color', () => {
    const withOverlay = bootWith({ mode: 'dark', overrides: { '--lr-theme-color-overlay-strong': '#202020' } });
    expect(withOverlay.getPropertyValue('--_lr-ld-color-on-strong-overlay')).to.equal('rgb(255 255 255)');
    clearRoot();
    const foregroundOnly = bootWith({ mode: 'dark', overrides: { '--lr-theme-color-on-strong-overlay': '#101010' } });
    expect(foregroundOnly.getPropertyValue('--_lr-ld-color-on-strong-overlay')).to.match(/^rgb\(/);
  });

  it('falls back to the extreme foreground when no blend reaches the contrast floor', () => {
    const style = bootWith({ mode: 'dark', overrides: {
      '--lr-theme-color-surface-default': '#777777',
      '--lr-theme-color-text-normal': '#777777',
    } });
    expect(style.getPropertyValue('--_lr-ld-color-text-normal')).to.equal('rgb(0 0 0)');
  });

  for (const mode of ['light', 'dark'] as const) {
    it(`repairs low-contrast boundary and terminal tokens before the first ${mode} paint`, () => {
      const background = mode === 'light' ? '#ffffff' : '#101010';
      const raised = mode === 'light' ? '#eeeeee' : '#202020';
      const text = mode === 'light' ? '#111111' : '#eeeeee';
      const boundaryNames = ['color-brand-border-normal', 'color-success-border-loud',
        'color-surface-border', 'color-border-strong', 'color-focus', 'color-chart-1'];
      const overrides = {
        '--lr-theme-color-surface-default': background,
        '--lr-theme-color-surface-raised': raised,
        '--lr-theme-color-text-normal': text,
        '--lr-theme-terminal-color-red': raised,
        '--lr-theme-terminal-bg-black': text,
        '--lr-theme-color-brand-fill-quiet': 'rgb(128 128 128 / 0.25)',
        ...Object.fromEntries(boundaryNames.map(name => [`--lr-theme-${name}`, background])),
      };
      bootWith({ mode, accent: null, overrides });
      const color = (name: string) => resolvedColorToken(root(), `--lr-theme-${name}`);
      for (const name of boundaryNames) {
        expect(contrastRatio(color(name), color('color-surface-default')), name).to.be.at.least(3);
      }
      expect(contrastRatio(color('terminal-color-red'), color('color-surface-raised'))).to.be.at.least(4.5);
      expect(contrastRatio(color('terminal-bg-black'), color('color-text-normal'))).to.be.at.least(4.5);
      const branch = mode === 'light' ? 'll' : 'ld';
      expect(root().style.getPropertyValue(`--_lr-${branch}-color-brand-fill-quiet`)).to.equal('rgb(128 128 128 / 0.25)');
      expect(root().style.getPropertyValue(`--_lr-${branch}-color-brand-on-quiet`)).to.equal(mode === 'light' ? 'rgb(0 0 0)' : 'rgb(255 255 255)');
    });
  }

  it('preserves system boundary and terminal colors for the active browser palette', () => {
    const overrides = {
      '--lr-theme-color-focus': 'CanvasText',
      '--lr-theme-terminal-color-red': 'ButtonText',
      '--lr-theme-terminal-bg-black': 'Canvas',
    };
    bootWith({ mode: 'light', accent: null, overrides });
    for (const [name, value] of Object.entries(overrides)) {
      expect(root().style.getPropertyValue(name.replace('--lr-theme-', '--_lr-ll-'))).to.equal(value);
      const probe = document.createElement('span');
      probe.style.color = value; root().append(probe);
      try { expect(resolvedColorToken(root(), name), name).to.equal(getComputedStyle(probe).color); }
      finally { probe.remove(); }
    }
  });

  it('records which semantic roles follow the brand and routes density-scaled tokens through the resolver', () => {
    const style = bootWith({ mode: 'dark', overrides: {
      '--lr-theme-color-danger-fill-loud': 'var(--lr-theme-color-brand-fill-loud)',
      '--lr-theme-color-danger-fill-quiet': '#ffd0d0',
      '--lr-theme-space-m': '1rem',
      '--lr-theme-icon-button-size': '2.5rem',
    } });
    expect(style.getPropertyValue('--_lr-od-color-danger-fill-loud')).to.equal('initial');
    expect(style.getPropertyValue('--_lr-ld-color-danger-fill-loud')).to.equal('');
    expect(style.getPropertyValue('--_lr-od-color-danger-fill-quiet')).to.equal('');
    expect(style.getPropertyValue('--_lr-fd-color-danger-fill-quiet')).to.equal('initial');
    expect(style.getPropertyValue('--lr-theme-space-m')).to.contain('--_lr-density-space');
    expect(style.getPropertyValue('--lr-theme-icon-button-size')).to.contain('--_lr-density-control');
    expect(style.getPropertyValue('--lr-theme-color-danger-fill-loud')).to.contain('--_lr-od-color-danger-fill-loud');
    expect(style.getPropertyValue('--lr-theme-color-danger-fill-loud')).to.contain('var(--lr-theme-color-brand-fill-loud)');
    expect(style.getPropertyValue('--lr-theme-color-danger-fill-loud')).to.not.contain('--_lr-ad-color-brand-fill-loud');

    setLyraStyle({ mode: 'dark', accent: null, overrides: { '--lr-theme-color-danger-fill-loud': 'var(--lr-theme-color-brand-fill-loud)' } });
    expect(root().style.getPropertyValue('--lr-theme-color-danger-fill-loud')).to.contain('var(--lr-theme-color-brand-fill-loud)');
    expect(root().style.getPropertyValue('--lr-theme-color-danger-fill-loud')).to.not.contain('--_lr-ad-color-brand-fill-loud');
  });

  it('resolves a brand-following status token to a public brand override on the same element', () => {
    const override = 'rgb(18, 52, 86)';
    bootWith({ mode: 'dark', overrides: {
      '--lr-theme-color-danger-fill-loud': 'var(--lr-theme-color-brand-fill-loud)',
    } });
    root().style.setProperty('--lr-theme-color-brand-fill-loud', override);
    expect(resolvedColorToken(root(), '--lr-theme-color-danger-fill-loud'), 'bootstrap').to.equal(override);

    root().style.removeProperty('--lr-theme-color-brand-fill-loud');
    setLyraStyle({ mode: 'dark', accent: null, overrides: { '--lr-theme-color-danger-fill-loud': 'var(--lr-theme-color-brand-fill-loud)' } });
    root().style.setProperty('--lr-theme-color-brand-fill-loud', override);
    expect(resolvedColorToken(root(), '--lr-theme-color-danger-fill-loud'), 'runtime').to.equal(override);
  });

  it('writes plain token values directly while the mode is left unset', () => {
    const style = bootWith({ mode: 'unset', overrides: {
      '--lr-theme-font-sans': 'serif',
      '--lr-theme-color-text-quiet': { light: '#222222', dark: '#dddddd' },
    } });
    expect(style.getPropertyValue('--lr-theme-font-sans')).to.equal('serif');
    expect(style.getPropertyValue('--lr-theme-color-text-quiet')).to.equal('');
  });

  it('retires attributes and tokens the next stored profile no longer paints, restoring host values', () => {
    root().style.setProperty('--lr-theme-font-sans', 'host-sans');
    const first = bootWith({ mode: 'dark', overrides: { '--lr-theme-font-sans': 'serif', '--lr-theme-font-mono': 'monospace' } });
    expect(root().getAttribute('data-lr-mode')).to.equal('dark');
    expect(first.getPropertyValue('--lr-theme-font-sans')).to.equal('serif');
    expect(first.getPropertyValue('--lr-theme-font-mono')).to.equal('monospace');

    const second = bootWith({ mode: 'unset' });
    expect(root().getAttribute('data-lr-mode')).to.equal(null);
    expect(root().getAttribute('data-lr-theme')).to.equal(null);
    expect(second.getPropertyValue('--lr-theme-font-sans')).to.equal('host-sans');
    expect(second.getPropertyValue('--lr-theme-font-mono')).to.equal('');
  });

  it('adopts tokens painted by the legacy ownership record and releases them when unused', () => {
    root().style.setProperty('--lr-theme-font-sans', 'legacy-sans');
    (root() as unknown as Record<symbol, unknown>)[LEGACY_TOKENS] = ['--lr-theme-font-sans', 7, 'not a token'];
    const style = bootWith({ mode: 'dark' });
    expect(style.getPropertyValue('--lr-theme-font-sans')).to.equal('');
    expect((root() as unknown as Record<symbol, unknown>)[LEGACY_TOKENS]).to.equal(undefined);
  });

  it('writes environment-relative token colors verbatim at runtime instead of resolving them', () => {
    for (const value of ['CanvasText', 'rgb(from red r g b)']) {
      setLyraStyle({ mode: 'dark', overrides: { '--lr-theme-color-text-normal': value } });
      expect(root().style.getPropertyValue('--_lr-ld-color-text-normal'), value).to.equal(value);
    }
  });

  it('still paints verbatim tokens and attributes when the canvas cannot be read back', () => {
    const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = () => { throw new DOMException('blocked', 'SecurityError'); };
    try {
      const style = bootWith({ mode: 'dark', accent: '#e63950', overrides: { '--lr-theme-color-text-normal': '#eeeeee' } });
      expect(root().getAttribute('data-lr-theme')).to.equal('dark');
      expect(style.getPropertyValue('--_lr-ld-color-text-normal')).to.equal('#eeeeee');
      expect(style.getPropertyValue('--_lr-ld-color-brand-fill-loud')).to.equal('');
    } finally {
      CanvasRenderingContext2D.prototype.getImageData = originalGetImageData;
    }
  });

  it('still paints verbatim tokens and attributes when a canvas context is unavailable', () => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = () => { throw new DOMException('blocked', 'SecurityError'); };
    try {
      const style = bootWith({ mode: 'dark', accent: '#e63950', overrides: { '--lr-theme-color-text-normal': '#eeeeee' } });
      expect(root().getAttribute('data-lr-theme')).to.equal('dark');
      expect(style.getPropertyValue('--_lr-ld-color-text-normal')).to.equal('#eeeeee');
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }
  });

  it('rejects a color whose canvas fillStyle assignment is ignored instead of painting a stale fill', () => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    const pixels: Record<string, [number, number, number, number]> = {
      '#010203': [1, 2, 3, 255],
      '#040506': [4, 5, 6, 255],
      '#ffffff': [255, 255, 255, 255],
      '#0a0a0a': [10, 10, 10, 255],
    };
    HTMLCanvasElement.prototype.getContext = (() => {
      let current: [number, number, number, number] = [255, 0, 0, 255];
      return {
        get fillStyle(): string { return ''; },
        set fillStyle(next: string) {
          const mapped = pixels[next.toLowerCase()];
          if (mapped) current = mapped;
        },
        clearRect() {},
        fillRect() {},
        getImageData() { return { data: new Uint8ClampedArray(current) }; },
      };
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    try {
      const style = bootWith({ mode: 'light', accent: '#123456' });
      expect(style.getPropertyValue('--_lr-al-color-brand-fill-loud')).to.equal('');
      expect(style.getPropertyValue('--lr-theme-accent')).to.equal('');
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }
  });
});
