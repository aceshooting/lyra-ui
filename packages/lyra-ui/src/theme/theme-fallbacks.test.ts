import { expect } from '@open-wc/testing';
import { getLyraStyleFallbacks, resetLyraStyle, retryLyraStyle, setLyraStyle } from './theme.js';

const loaderKey = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
type Slot = Record<symbol, unknown>;

function install(failed: [string, string][], loaded: boolean) {
  const loader = {
    failed: '',
    pending: '',
    failedFields: new Map(failed),
    calls: [] as string[],
    ensure() { return undefined; },
    ensureField(field: string, value: string) {
      loader.calls.push(`${field}:${value}`);
      return Promise.resolve(loaded);
    },
  };
  (document as unknown as Slot)[loaderKey] = loader;
  return loader;
}

describe('startup style fallbacks', () => {
  let previousSheets: CSSStyleSheet[];
  before(async () => {
    previousSheets = document.adoptedStyleSheets;
    const sheets = await Promise.all(['theme.css', 'density.css', 'accents.css', 'surfaces/glass.css'].map(async (path) => {
      const response = await fetch(new URL(`../${path}`, import.meta.url));
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(await response.text());
      return sheet;
    }));
    document.adoptedStyleSheets = [...previousSheets, ...sheets];
  });
  after(() => { document.adoptedStyleSheets = previousSheets; });

  afterEach(() => {
    delete (document as unknown as Slot)[loaderKey];
    resetLyraStyle();
  });

  it('is empty without a loader or failures', () => {
    expect(getLyraStyleFallbacks()).to.deep.equal([]);
    install([], true);
    expect(getLyraStyleFallbacks()).to.deep.equal([]);
  });

  it('reports a failed axis while its saved choice is still selected', () => {
    setLyraStyle({ surface: 'glass', density: 'compact' });
    install([['surface', 'glass'], ['density', 'touch']], true);
    const fallbacks = getLyraStyleFallbacks();
    expect(fallbacks.map(f => [f.axis, f.requested, f.applied])).to.deep.equal([['surface', 'glass', 'solid']]);
    expect(fallbacks[0]!.error).to.be.instanceOf(Error);
    expect(getLyraStyleFallbacks()[0]!.error).to.equal(fallbacks[0]!.error);
  });

  it('retries a fallen-back axis, repaints it and announces the change', async () => {
    setLyraStyle({ surface: 'glass' });
    const loader = install([['surface', 'glass']], true);
    const changes: string[][] = [];
    const listener = (event: CustomEvent<{ changed: readonly string[] }>): void => { changes.push([...event.detail.changed]); };
    window.addEventListener('lr-style-change', listener as EventListener);
    try {
      const remaining = await retryLyraStyle('surface');
      expect(remaining).to.deep.equal([]);
      expect(loader.calls).to.deep.equal(['surface:glass']);
      expect(loader.failedFields.size).to.equal(0);
      expect(changes).to.deep.equal([['surface']]);
    } finally {
      window.removeEventListener('lr-style-change', listener as EventListener);
    }
  });

  it('keeps the fallback and dispatches lr-style-fallback when the retry fails again', async () => {
    setLyraStyle({ density: 'touch' });
    install([['density', 'touch']], false);
    const seen: string[] = [];
    const listener = (event: CustomEvent<{ axis: string; requested: string }>): void => { seen.push(`${event.detail.axis}:${event.detail.requested}`); };
    window.addEventListener('lr-style-fallback', listener as EventListener);
    try {
      const remaining = await retryLyraStyle();
      expect(remaining.map(f => f.axis)).to.deep.equal(['density']);
      expect(seen).to.deep.equal(['density:touch']);
    } finally {
      window.removeEventListener('lr-style-fallback', listener as EventListener);
    }
  });
});
