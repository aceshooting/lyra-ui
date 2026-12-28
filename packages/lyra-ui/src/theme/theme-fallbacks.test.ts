import { expect } from '@open-wc/testing';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import {
  defineLyraLook,
  getLyraStyle,
  getLyraStyleFallbacks,
  resetLyraStyle,
  retryLyraStyle,
  selectLyraLook,
  selectLyraLookChange,
  selectLyraStyle,
  setLyraStyle,
  startLyraStyle,
} from './theme.js';
import { LyraEvent, LyraStyleChangeEvent, LyraStyleFallbackEvent } from '../event-classes.js';

const loaderKey = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
type Slot = Record<symbol, unknown>;

function install(
  failed: [string, string][],
  loaded: boolean,
  options: { failedLook?: string; lookFallback?: 'lyra' | 'shadcn'; withEnsureField?: boolean; ensureLook?: (look: string) => Promise<boolean> | undefined } = {},
) {
  const loader: Record<string, unknown> & {
    failed: string;
    pending: string;
    failedFields: Map<string, string>;
    calls: string[];
    lookFallback?: 'lyra' | 'shadcn';
  } = {
    failed: options.failedLook ?? '',
    pending: '',
    failedFields: new Map(failed),
    calls: [] as string[],
    ...(options.lookFallback ? { lookFallback: options.lookFallback } : {}),
    ensure(look: string) {
      return options.ensureLook ? options.ensureLook(look) : undefined;
    },
    ...(options.withEnsureField === false
      ? {}
      : {
          ensureField(field: string, value: string) {
            loader.calls.push(`${field}:${value}`);
            return Promise.resolve(loaded);
          },
        }),
  };
  (document as unknown as Slot)[loaderKey] = loader;
  return loader;
}

describe('startup style fallbacks', () => {
  let previousSheets: CSSStyleSheet[];
  before(async () => {
    previousSheets = document.adoptedStyleSheets;
    const sheets = await Promise.all(['theme.css', 'density.css', 'accents.css', 'looks/shadcn.css', 'surfaces/glass.css'].map(async (path) => {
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

  it('dispatches events that their published classes recognise', async () => {
    const seen: Event[] = [];
    const listener = (event: Event): void => { seen.push(event); };
    window.addEventListener('lr-style-change', listener);
    window.addEventListener('lr-style-fallback', listener);
    try {
      setLyraStyle({ density: 'touch' });
      install([['density', 'touch']], false);
      await retryLyraStyle();
      const [change, fallback] = seen;
      expect(seen.length).to.equal(2);
      expect(change instanceof LyraStyleChangeEvent && change.detail.style.density).to.equal('touch');
      expect(fallback instanceof LyraStyleFallbackEvent && fallback.detail.axis).to.equal('density');
      expect(change instanceof LyraEvent).to.equal(true);
      expect(change instanceof LyraStyleFallbackEvent).to.equal(false);
    } finally {
      window.removeEventListener('lr-style-change', listener);
      window.removeEventListener('lr-style-fallback', listener);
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

  it('reports and paints safe fallbacks across look, surface, density, and accent axes', async () => {
    setLyraStyle({ look: 'lyra', surface: 'glass', density: 'compact', accent: 'emerald' });
    const loader = install(
      [['look', 'lyra'], ['surface', 'glass'], ['density', 'compact'], ['accent', 'emerald']],
      true,
      { failedLook: 'lyra', lookFallback: 'shadcn' },
    );
    startLyraStyle();
    expect(document.documentElement.getAttribute('data-lr-look')).to.equal('shadcn');
    expect(document.documentElement.getAttribute('data-lr-surface')).to.equal('solid');
    expect(document.documentElement.getAttribute('data-lr-density')).to.equal('comfortable');
    expect(document.documentElement.getAttribute('data-lr-accent')).to.equal('none');

    expect(getLyraStyleFallbacks().map(f => [f.axis, f.requested, f.applied])).to.deep.equal([
      ['look', 'lyra', 'shadcn'],
      ['surface', 'glass', 'solid'],
      ['density', 'compact', 'comfortable'],
      ['accent', 'emerald', null],
    ]);

    // Without an explicit lookFallback, fallbackApplied defaults to DEFAULT_STYLE.look ('shadcn').
    delete loader.lookFallback;
    expect(getLyraStyleFallbacks().find(f => f.axis === 'look')?.applied).to.equal('shadcn');

    // Retrying only the 'look' axis clears loader.failed and leaves the remaining axes failed.
    const afterLookRetry = await retryLyraStyle('look');
    expect(loader.failed).to.equal('');
    expect(afterLookRetry.map(f => f.axis)).to.deep.equal(['surface', 'density', 'accent']);

    // A runtime token look does not report a stylesheet look fallback.
    const runtimeLook = defineLyraLook({ id: 'custom-runtime', tokens: { '--lr-theme-color-text-normal': '#111111' } });
    setLyraStyle({ look: runtimeLook });
    install([['look', 'custom-runtime']], true);
    expect(getLyraStyleFallbacks()).to.deep.equal([]);

    // Without ensureField, retryLyraStyle returns the current fallbacks without failing.
    setLyraStyle({ surface: 'glass' });
    install([['surface', 'glass']], true, { withEnsureField: false });
    expect((await retryLyraStyle()).map(f => f.axis)).to.deep.equal(['surface']);
  });

  it('handles superseded selectLyraStyle races and already-active vs retry selectLyraLookChange calls', async () => {
    setLyraStyle({ look: 'shadcn' });
    // Already active look with no failure returns null synchronously.
    expect(selectLyraLookChange('shadcn')).to.equal(null);

    let release!: (loaded: boolean) => void;
    install([], true, {
      failedLook: 'shadcn',
      ensureLook: () => new Promise<boolean>((resolve) => { release = resolve; }),
    });
    const retryPromise = selectLyraLookChange('shadcn');
    expect(retryPromise).to.be.instanceOf(Promise);
    release(true);
    const retried = await retryPromise;
    expect(retried?.changed).to.deep.equal(['look']);

    for (const failure of [{ failedLook: 'shadcn' }, { fields: [['look', 'shadcn']] as [string, string][] }]) {
      install(failure.fields ?? [], true, { ...('failedLook' in failure ? { failedLook: failure.failedLook } : {}), ensureLook: () => Promise.resolve(true) });
      const changes: unknown[] = [];
      const listen = (event: Event) => changes.push((event as LyraStyleChangeEvent).detail.changed);
      window.addEventListener('lr-style-change', listen);
      await selectLyraLook('shadcn');
      window.removeEventListener('lr-style-change', listen);
      expect(changes).to.deep.equal([['look']]);
    }

    // Superseding an in-flight selectLyraStyle returns the latest getLyraStyle() snapshot.
    let releaseField!: (loaded: boolean) => void;
    const loader = install([], true);
    loader['ensureField'] = () => new Promise<boolean>((resolve) => { releaseField = resolve; });
    const pending = selectLyraStyle({ density: 'compact' });
    setLyraStyle({ density: 'touch' });
    releaseField(true);
    const result = await pending;
    expect(result.density).to.equal('touch');
    expect(getLyraStyle().density).to.equal('touch');
  });

  it('ignores stale retryLyraStyle results when the saved selection changes during the load', async () => {
    let release!: (loaded: boolean) => void;
    const changes: string[][] = [];
    const fallbacks: string[] = [];
    const onChange = (event: CustomEvent<{ changed: readonly string[] }>): void => {
      changes.push([...event.detail.changed]);
    };
    const onFallback = (event: CustomEvent<{ axis: string; requested: string }>): void => {
      fallbacks.push(`${event.detail.axis}:${event.detail.requested}`);
    };
    try {
      setLyraStyle({ surface: 'glass' });
      const successLoader = install([['surface', 'glass']], true);
      successLoader['ensureField'] = () => new Promise<boolean>((resolve) => { release = resolve; });
      const pendingSuccess = retryLyraStyle('surface');
      setLyraStyle({ surface: 'solid' });
      window.addEventListener('lr-style-change', onChange as EventListener);
      release(true);
      expect(await pendingSuccess).to.deep.equal([]);
      expect(changes).to.deep.equal([]);
      expect(getLyraStyle().surface).to.equal('solid');
      expect(document.documentElement.getAttribute('data-lr-surface')).to.equal('solid');
      window.removeEventListener('lr-style-change', onChange as EventListener);

      setLyraStyle({ density: 'touch' });
      const failureLoader = install([['density', 'touch']], false);
      failureLoader['ensureField'] = () => new Promise<boolean>((resolve) => { release = resolve; });
      const pendingFailure = retryLyraStyle('density');
      setLyraStyle({ density: 'compact' });
      window.addEventListener('lr-style-fallback', onFallback as EventListener);
      release(false);
      expect(await pendingFailure).to.deep.equal([]);
      expect(fallbacks).to.deep.equal([]);
      window.removeEventListener('lr-style-fallback', onFallback as EventListener);

      // These looks stand for stylesheets that failed to load, so none is adopted here.
      expectDevWarning('lyra-style:--_lr-look-installed:material-1');
      expectDevWarning('lyra-style:--_lr-look-installed:terminal-1');
      setLyraStyle({ look: 'material' });
      const lookLoader = install([['look', 'material']], true, { failedLook: 'material' });
      lookLoader['ensureField'] = () => new Promise<boolean>((resolve) => { release = resolve; });
      const pendingLook = retryLyraStyle('look');
      setLyraStyle({ look: 'terminal' });
      lookLoader.failedFields.set('look', 'terminal');
      lookLoader.failed = 'terminal';
      release(true);
      const remaining = await pendingLook;
      expect(lookLoader.failedFields.get('look')).to.equal('terminal');
      expect(lookLoader.failed).to.equal('terminal');
      expect(remaining.map(f => [f.axis, f.requested])).to.deep.equal([['look', 'terminal']]);
    } finally {
      window.removeEventListener('lr-style-change', onChange as EventListener);
      window.removeEventListener('lr-style-fallback', onFallback as EventListener);
    }
  });
});
