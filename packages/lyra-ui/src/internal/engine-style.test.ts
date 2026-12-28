import { expect, waitUntil } from '@open-wc/testing';
import { ENGINE_CHART_PALETTE, ENGINE_STYLE_MEDIA_QUERIES, resolveEngineStyle } from './engine-style.js';

const CHART = ['#010101', '#020202', '#030303', '#040404', '#050505', '#060606', '#070707', '#080808'];
const TOKENS = [
  '--lr-color-surface: #ffffff',
  '--lr-color-text: #102030',
  '--lr-color-text-quiet: #405060',
  '--lr-color-brand: #0969da',
  '--lr-focus-ring-color: #ff0000',
  ...CHART.map((value, index) => `--lr-color-chart-${index + 1}: ${value}`),
  'color: #102030',
  'font: 16px serif',
].join('; ');

/** The same colours in a notation that only a probe resolves; an opaque hex value needs none. */
const probed = (style: string): string => style.replace(/#([\da-f]{2})([\da-f]{2})([\da-f]{2})/gu,
  (_, ...channels: string[]) => `rgb(${channels.slice(0, 3).map((channel) => parseInt(channel, 16)).join(' ')} / 100%)`);

const created: Element[] = [];

function engineHost(style = TOKENS, doc: Document = document): HTMLElement {
  const host = doc.createElement('div');
  host.attachShadow({ mode: 'open' });
  host.setAttribute('style', style);
  doc.body.append(host);
  created.push(host);
  return host;
}

/** Counts the colour probes `resolveEngineStyle` inserts into the host's shadow root. */
function probeCounter(host: HTMLElement): () => number {
  const observer = new MutationObserver(() => undefined);
  observer.observe(host.shadowRoot!, { childList: true });
  return () => observer.takeRecords().reduce((sum, record) => sum + record.addedNodes.length, 0);
}

function withProperty<T>(target: object, key: string, value: unknown, run: () => T): T {
  const original = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, get: () => value });
  try {
    return run();
  } finally {
    if (original) Object.defineProperty(target, key, original);
    else Reflect.deleteProperty(target, key);
  }
}

afterEach(() => {
  for (const element of created.splice(0)) element.remove();
});

describe('resolveEngineStyle', () => {
  it('resolves theme tokens, the chart palette, fonts and preferences in the owner window', () => {
    const host = engineHost();
    const style = resolveEngineStyle(host);
    expect([style.background, style.foreground, style.muted, style.accent, style.focus]).to.deep.equal([
      'rgb(255, 255, 255)',
      'rgb(16, 32, 48)',
      'rgb(64, 80, 96)',
      'rgb(9, 105, 218)',
      'rgb(255, 0, 0)',
    ]);
    expect([...style.palette]).to.deep.equal(CHART.map((_, index) => `rgb(${index + 1}, ${index + 1}, ${index + 1})`));
    expect(style.fontFamily).to.equal(getComputedStyle(host).fontFamily);
    expect([style.fontSize, style.pointSize, style.lineWidth]).to.deep.equal([16, 8, 1]);
    expect(style.devicePixelRatio).to.equal(Math.min(4, Math.max(0.25, window.devicePixelRatio)));
    expect(style.reducedMotion).to.equal(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    expect(style.forcedColors).to.equal(window.matchMedia('(forced-colors: active)').matches);
    expect(Object.isFrozen(style) && Object.isFrozen(style.palette)).to.equal(true);
    expect([...ENGINE_CHART_PALETTE]).to.deep.equal(CHART.map((_, index) => `--lr-color-chart-${index + 1}`));
    expect([...ENGINE_STYLE_MEDIA_QUERIES]).to.deep.equal([
      '(prefers-reduced-motion: reduce)',
      '(forced-colors: active)',
      '(prefers-color-scheme: dark)',
    ]);
  });

  it('probes no opaque hex colour', () => {
    const host = engineHost();
    const probes = probeCounter(host);
    resolveEngineStyle(host);
    expect(probes()).to.equal(0);
  });

  it('returns the same style until an input changes and probes only colours it has not resolved', () => {
    const host = engineHost(probed(TOKENS));
    const probes = probeCounter(host);
    const first = resolveEngineStyle(host);
    expect(probes()).to.equal(13);
    expect(resolveEngineStyle(host) === first).to.equal(true);
    expect(probes()).to.equal(0);

    host.style.setProperty('--lr-color-brand', probed('#00ff00'));
    const second = resolveEngineStyle(host);
    expect(second === first).to.equal(false);
    expect(second.accent).to.equal('rgb(0, 255, 0)');
    expect(second.background).to.equal(first.background);
    expect(probes()).to.equal(1);

    host.style.color = '#000000';
    resolveEngineStyle(host);
    expect(probes()).to.equal(13);
  });

  it('probes a colour value shared by several tokens once', () => {
    const shared = TOKENS.replace(/--lr-color-chart-(\d): #0\d0\d0\d/gu, '--lr-color-chart-$1: #abcdef');
    const host = engineHost(probed(shared));
    const probes = probeCounter(host);
    const style = resolveEngineStyle(host);
    expect(probes()).to.equal(6);
    expect(new Set(style.palette).size).to.equal(1);
    expect(style.palette[7]).to.equal('rgb(171, 205, 239)');
  });

  it('falls back to the host colour for a token that is not a colour', () => {
    const host = engineHost(`${TOKENS}; --lr-color-brand: not-a-colour`);
    expect(resolveEngineStyle(host).accent).to.equal('rgb(16, 32, 48)');
  });

  it('keeps a translucent token translucent', () => {
    const host = engineHost(`${TOKENS}; --lr-color-text-quiet: rgb(0 0 0 / 50%)`);
    expect(resolveEngineStyle(host).muted).to.match(/^rgba\(0, 0, 0, 0\.5\d*\)$/u);
  });

  it('resolves a custom palette and the fixed sizes a renderer asks for', () => {
    const host = engineHost();
    const style = resolveEngineStyle(host, { palette: ['--lr-color-brand'], pointSize: 24, lineWidth: 2 });
    expect([...style.palette]).to.deep.equal(['rgb(9, 105, 218)']);
    expect([style.pointSize, style.lineWidth]).to.deep.equal([24, 2]);
    const hostile = resolveEngineStyle(host, { pointSize: Number.NaN, lineWidth: 500 });
    expect([hostile.pointSize, hostile.lineWidth]).to.deep.equal([8, 64]);
  });

  it('measures point size and line width live from a probe element, within bounds', () => {
    const host = engineHost();
    const probe = document.createElement('span');
    probe.setAttribute('style', 'display: block; inline-size: 10px; border-block-start: 3px solid');
    host.shadowRoot!.append(probe);
    let style = resolveEngineStyle(host, { probe });
    expect([style.pointSize, style.lineWidth]).to.deep.equal([10, 3]);

    probe.style.inlineSize = '2000px';
    probe.style.borderBlockStartWidth = '100px';
    style = resolveEngineStyle(host, { probe });
    expect([style.pointSize, style.lineWidth]).to.deep.equal([1024, 64]);

    probe.style.display = 'none';
    probe.style.inlineSize = 'auto';
    probe.style.borderBlockStartStyle = 'none';
    style = resolveEngineStyle(host, { probe, pointSize: 5 });
    expect([style.pointSize, style.lineWidth]).to.deep.equal([5, 0]);
  });

  it('bounds the device pixel ratio', () => {
    const host = engineHost();
    const ratio = (value: number): number =>
      withProperty(window, 'devicePixelRatio', value, () => resolveEngineStyle(host).devicePixelRatio);
    expect([ratio(10), ratio(0.1), ratio(Number.NaN), ratio(2)]).to.deep.equal([4, 0.25, 1, 2]);
  });

  it('reads media preferences and colours from the host document window', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    created.push(frame);
    await waitUntil(() => frame.contentDocument?.readyState === 'complete');
    const view = frame.contentWindow!;
    const queries: string[] = [];
    const answer = (query: string): MediaQueryList =>
      ({ matches: query !== '(prefers-color-scheme: dark)', media: query } as MediaQueryList);
    const style = withProperty(view, 'matchMedia', (query: string) => {
      queries.push(query);
      return answer(query);
    }, () => resolveEngineStyle(engineHost(TOKENS, frame.contentDocument!)));
    expect([style.reducedMotion, style.forcedColors]).to.deep.equal([true, true]);
    expect(style.background).to.equal('rgb(255, 255, 255)');
    expect([...queries].sort()).to.deep.equal([...ENGINE_STYLE_MEDIA_QUERIES].sort());
  });

  it('keeps the computed colour when the canvas readback is unavailable', () => {
    const host = engineHost(`${TOKENS}; --lr-color-brand: color(display-p3 1 0 0)`);
    const getContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')!;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: () => null });
    try {
      expect(resolveEngineStyle(host).accent).to.match(/^color\(display-p3 1 0 0\)$/u);
    } finally {
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', getContext);
    }
  });

  it('combines inherited data-lr-motion with OS reduced-motion preferences', () => {
    const ancestor = document.createElement('section');
    const host = document.createElement('div');
    host.attachShadow({ mode: 'open' });
    host.setAttribute('style', TOKENS);
    ancestor.append(host);
    document.body.append(ancestor);
    created.push(ancestor);

    const noOsReduce = (query: string): MediaQueryList =>
      ({ matches: false, media: query } as MediaQueryList);
    const osReduce = (query: string): MediaQueryList =>
      ({ matches: query === '(prefers-reduced-motion: reduce)', media: query } as MediaQueryList);

    withProperty(window, 'matchMedia', noOsReduce, () => {
      const initial = resolveEngineStyle(host);
      expect(initial.reducedMotion).to.equal(false);

      ancestor.setAttribute('data-lr-motion', 'reduce');
      const inherited = resolveEngineStyle(host);
      expect(inherited === initial).to.equal(false);
      expect(inherited.reducedMotion).to.equal(true);

      host.setAttribute('data-lr-motion', 'system');
      const resumed = resolveEngineStyle(host);
      expect(resumed.reducedMotion).to.equal(false);

      host.setAttribute('data-lr-motion', 'reduce');
      expect(resolveEngineStyle(host).reducedMotion).to.equal(true);
    });

    // A local `system` scope resumes following the OS and never disables OS-level reduction.
    host.setAttribute('data-lr-motion', 'system');
    withProperty(window, 'matchMedia', osReduce, () => {
      expect(resolveEngineStyle(host).reducedMotion).to.equal(true);
    });
  });

  it('survives a window without matchMedia or getComputedStyle and a document without defaultView', async () => {
    const host = engineHost();
    host.setAttribute('data-lr-motion', 'reduce');
    withProperty(window, 'matchMedia', undefined, () => {
      const style = resolveEngineStyle(host);
      expect(style.reducedMotion).to.equal(true);
      expect(style.forcedColors).to.equal(false);
    });

    const detachedDoc = document.implementation.createHTMLDocument('detached');
    const detachedHost = detachedDoc.createElement('div');
    detachedHost.setAttribute('data-lr-motion', 'reduce');
    detachedDoc.body.append(detachedHost);
    const fallback = resolveEngineStyle(detachedHost, { palette: ['--a', '--b'], pointSize: 12, lineWidth: 2 });
    expect(Object.isFrozen(fallback) && Object.isFrozen(fallback.palette)).to.equal(true);
    expect(fallback.palette.length).to.equal(2);
    expect([fallback.pointSize, fallback.lineWidth, fallback.devicePixelRatio]).to.deep.equal([12, 2, 1]);
    expect([fallback.reducedMotion, fallback.forcedColors]).to.deep.equal([true, false]);

    const frame = document.createElement('iframe');
    document.body.append(frame);
    created.push(frame);
    await waitUntil(() => frame.contentDocument?.readyState === 'complete');
    const frameHost = engineHost(TOKENS, frame.contentDocument!);
    const live = resolveEngineStyle(frameHost);
    withProperty(frame.contentWindow!, 'getComputedStyle', undefined, () => {
      expect(resolveEngineStyle(frameHost) === live).to.equal(true);
    });
    frame.remove();
    expect(frameHost.ownerDocument.defaultView).to.equal(null);
    expect(resolveEngineStyle(frameHost) === live).to.equal(true);
  });
});

it('falls back to the chart palette for a host in a document without a window', () => {
  const host = document.implementation.createHTMLDocument('').createElement('div');
  expect(resolveEngineStyle(host).palette.length).to.equal(ENGINE_CHART_PALETTE.length);
});
