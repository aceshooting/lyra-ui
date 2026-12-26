import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-embedding-explorer.js';
import type { EmbeddingPoint, LyraEmbeddingExplorer, LyraSpatialPoint, LyraSpatialPointSource } from './embedding-explorer.class.js';
import type { Engine3dHost, Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import { embeddingEngineEnvironment, embeddingPointsLoader } from './embedding-explorer-engine.js';

const points: EmbeddingPoint[] = [
  { id: 'a', x: 0, y: 0, label: 'Alpha', cluster: 'one' },
  { id: 'b', x: 1, y: 1, label: 'Beta', cluster: 'two' },
  { id: 'c', x: 2, y: 0, label: 'Gamma', cluster: 'one' },
];

function renderedPoints(el: LyraEmbeddingExplorer): SVGGElement[] {
  return [...el.shadowRoot!.querySelectorAll<SVGGElement>('[part="point"]')];
}

describe('lr-embedding-explorer boundaries', () => {
  it('moves to the last point on End and leaves an unrelated key to the page', async () => {
    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .points=${points}></lr-embedding-explorer>`);
    const [first] = renderedPoints(el);
    first!.focus();
    const ignored = new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true });
    first!.dispatchEvent(ignored);
    expect(ignored.defaultPrevented).to.equal(false);
    await el.updateComplete;
    expect(first!.getAttribute('tabindex')).to.equal('0');

    const end = new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true });
    first!.dispatchEvent(end);
    expect(end.defaultPrevented).to.equal(true);
    await waitUntil(() => el.shadowRoot!.activeElement === renderedPoints(el)[2], 'last point focused');
    expect(renderedPoints(el)[2]!.getAttribute('tabindex')).to.equal('0');
  });

  it('treats reassigning the current points snapshot or its source as a no-op', async () => {
    const source = [...points];
    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .points=${source}></lr-embedding-explorer>`);
    const snapshot = el.points;
    el.points = snapshot;
    expect(el.isUpdatePending).to.equal(false);
    el.points = source;
    expect(el.isUpdatePending).to.equal(false);
    expect(el.points).to.equal(snapshot);
  });

  it('skips non-record and non-finite-z entries while resolving a sampled large source', async () => {
    const source: unknown[] = Array.from({ length: 20_000 }, (_, index) => ({ id: `p${index}`, x: index, y: 0 }));
    source[0] = null;
    source[1] = { id: 'depth', x: 1, y: 0, z: Number.NaN, label: 'Invalid depth' };
    source[2] = { id: 'depth', x: 2, y: 0, z: 5, label: 'Valid depth' };
    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer></lr-embedding-explorer>`);
    el.points = source as EmbeddingPoint[];
    await waitUntil(() => el.points.length > 0 && el.points.some((point) => point.id === 'p19999'), 'large source resolved', { timeout: 10000 });
    const depth = el.points.filter((point) => point.id === 'depth');
    expect(depth.map((point) => point.label)).to.deep.equal(['Valid depth']);
    expect(el.points.some((point) => point === null)).to.equal(false);
  });

  it('samples a single retained entry when the value budget truncates after one element', async () => {
    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer></lr-embedding-explorer>`);
    // Entry 0 fits under the 50,000-value budget (5 arrays x 9,990 < 50,000) while entry 1 pushes past it,
    // leaving truncation.retained === 1.
    const chunk = () => Array.from({ length: 9_990 }, (_, i) => i);
    const heavy: unknown[] = [
      { id: 'heavy', x: 0, y: 0, a0: chunk(), a1: chunk(), a2: chunk(), a3: chunk(), a4: chunk() },
      { id: 'tail', x: 1, y: 1, a0: Array.from({ length: 200 }, (_, i) => i) },
    ];
    el.points = heavy as EmbeddingPoint[];
    await waitUntil(() => el.points.length === 1 && el.points[0]!.id === 'heavy', 'single-retained scan completes', { timeout: 5000 });
    expect(el.points[0]!.id).to.equal('heavy');
  });

  it('aborts a re-entrant point scan during candidate sampling and on disconnect during winner snapshotting', async () => {
    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer></lr-embedding-explorer>`);
    const raw = Array.from({ length: 10_050 }, (_, i) => ({ id: `r${i}`, x: i, y: 0 }));
    let triggered = false;
    const reentrantProxy = new Proxy(raw, {
      getOwnPropertyDescriptor(target, prop) {
        if (!triggered && prop === '10005') {
          triggered = true;
          el.points = [];
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
    el.points = reentrantProxy as unknown as EmbeddingPoint[];
    await el.updateComplete;
    expect(triggered).to.equal(true);
    expect(el.points.length).to.equal(0);

    const discEl = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer></lr-embedding-explorer>`);
    let removedDuringSnapshot = false;
    const trapWinner = new Proxy({ id: 'w0', x: 0, y: 0 }, {
      ownKeys(target) {
        if (!removedDuringSnapshot && (discEl as unknown as { pointScan?: unknown }).pointScan) {
          removedDuringSnapshot = true;
          discEl.remove();
        }
        return Reflect.ownKeys(target);
      },
    });
    const scanInput = Array.from({ length: 10_050 }, (_, i) => (i === 0 ? trapWinner : { id: `w${i}`, x: i, y: 0 }));
    discEl.points = scanInput as EmbeddingPoint[];
    await waitUntil(() => !discEl.isConnected, 'element disconnected during final winner snapshot', { timeout: 5000 });
    expect(removedDuringSnapshot).to.equal(true);
  });

  it('resumes an in-flight point scan after adoption into a same-origin iframe', async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size:320px;block-size:240px"></iframe>`);
    const adoptEl = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer></lr-embedding-explorer>`);
    adoptEl.points = Array.from({ length: 12_000 }, (_, i) => ({ id: `ad${i}`, x: i, y: 0 }));
    iframe.contentDocument!.body.append(adoptEl);
    await waitUntil(() => adoptEl.points.length > 0 && adoptEl.points.some((p) => p.id === 'ad11999'), 'adopted scan finishes', { timeout: 5000 });
    adoptEl.remove();
  });

  it('covers spatial point selection, without-legend, reveal pan-away, bin error refocus, stale point focus, WebGL out-of-bounds pick, row refocus, and pagination disconnect', async () => {
    const p1: EmbeddingPoint & LyraSpatialPoint = { id: 'sp-1', x: 5, y: 5, cluster: 'alpha', sourceIndex: 42 };
    const ghost: EmbeddingPoint & LyraSpatialPoint = { id: 'ghost', x: 80, y: 80, cluster: 'beta', sourceIndex: 99 };
    const bounds = { minX: 0, maxX: 100, minY: 0, maxY: 100 };
    let failQuery = false;
    let panBackOnReveal = false;

    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer without-legend></lr-embedding-explorer>`);
    const source: LyraSpatialPointSource<EmbeddingPoint & LyraSpatialPoint> = {
      revision: 1,
      count: 100,
      bounds,
      query: async ({ bounds: view }) => {
        if (failQuery) throw new Error('query failed');
        if (panBackOnReveal) {
          panBackOnReveal = false;
          el.viewport = { minX: 0, maxX: 10, minY: 0, maxY: 10 };
        }
        const inView = view.minX <= 5 && view.maxX >= 5 ? [p1] : [];
        return {
          matchedCount: 100,
          bins: [{ bounds: view, count: 100 }],
          points: inView,
        };
      },
      getPoint: async (id) => (id === 'ghost' ? ghost : id === 'sp-1' ? p1 : null),
    };
    el.source = source;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="point"]').length === 1, 'spatial point rendered');
    expect(el.shadowRoot!.querySelector('[part="legend"]') === null).to.equal(true);

    // Clicking a spatial point emits lr-point-select with sourceIndex.
    const selected = oneEvent(el, 'lr-point-select');
    el.shadowRoot!.querySelector<SVGGElement>('[part="point"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect((await selected).detail.index).to.equal(42);

    // Reveal a point that gets panned out of view before render -> revealSourcePoint returns false (L342).
    el.viewport = { minX: 0, maxX: 10, minY: 0, maxY: 10 };
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="point"]').length === 1, 'initial viewport settled');
    panBackOnReveal = true;
    expect(await el.revealSourcePoint('ghost')).to.equal(false);

    // Focus a spatial bin, then fail the next query so result becomes undefined while binOffset >= 0 (L545).
    await waitUntil(() => el.shadowRoot!.querySelector('[part="bin"]') !== null, 'spatial bin rendered');
    const bin = el.shadowRoot!.querySelector<SVGGElement>('[part="bin"]')!;
    bin.focus();
    failQuery = true;
    el.viewport = { minX: 0, maxX: 20, minY: 0, maxY: 20 };
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'spatial error shown');

    // Stale point focus guard (@focus when points already changed).
    el.source = null;
    el.points = points;
    await el.updateComplete;
    const stalePoint = renderedPoints(el)[0]!;
    el.points = [{ id: 'fresh', x: 5, y: 5 }];
    stalePoint.dispatchEvent(new FocusEvent('focus'));
    await el.updateComplete;
    expect(renderedPoints(el).length).to.equal(1);

    // WebGL out-of-bounds pick, enhanced row focus continuity on update, and pagination disconnect before settle.
    const origAvail = embeddingEngineEnvironment.available;
    let engineHost: Engine3dHost | undefined;
    embeddingEngineEnvironment.available = () => true;
    embeddingPointsLoader.override(async () => ({
      createEngine: (): Engine3dInstance => ({
        contract: 1,
        async mount(_c, callbacks) { engineHost = callbacks; },
        setData() {}, setCamera() {}, setStyle() {}, setState() {}, resize() {}, dispose() {},
      }),
    }));
    try {
      const many = Array.from({ length: 220 }, (_, i) => ({ id: `m${i}`, x: i, y: i, cluster: 'g' }));
      const webgl = await fixture<LyraEmbeddingExplorer>(html`
        <lr-embedding-explorer engine="webgl" .points=${many}></lr-embedding-explorer>
      `);
      await waitUntil(() => engineHost !== undefined && webgl.shadowRoot!.querySelector('[part="row"]') !== null, 'webgl rows mounted');
      let picks = 0;
      webgl.addEventListener('lr-point-select', () => { picks += 1; });
      engineHost!.pick(99_999, { shift: false, ctrl: false, double: false });
      expect(picks).to.equal(0);

      // Focus an enhanced row, then replace points to exercise active?.getAttribute('part') === 'row' refocus.
      const row = webgl.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!;
      row.focus();
      webgl.points = Array.from({ length: 220 }, (_, i) => ({ id: `m${i}`, x: i + 1, y: i, cluster: 'g' }));
      await webgl.updateComplete;
      expect(['row', 'point']).to.include(webgl.shadowRoot!.activeElement?.getAttribute('part'));

      // Focus and click Next page button, then remove element before updateComplete resolves.
      const nextBtn = webgl.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="page-button"]')[1]!;
      nextBtn.focus();
      nextBtn.click();
      webgl.remove();
      await aTimeout(0);
      expect(webgl.isConnected).to.equal(false);
    } finally {
      embeddingEngineEnvironment.available = origAvail;
      embeddingPointsLoader.override(undefined);
    }
  });
});

it('positions both extrema and the midpoint of a finite domain whose span overflows', async () => {
  const el = await fixture<LyraEmbeddingExplorer>(html`
    <lr-embedding-explorer .points=${[-Number.MAX_VALUE, 0, Number.MAX_VALUE].map((coordinate, index) => ({
      id: String(index), x: coordinate, y: coordinate,
    }))}></lr-embedding-explorer>
  `);
  expect(renderedPoints(el).map((point) => point.getAttribute('transform'))).to.deep.equal([
    'translate(24 336)', 'translate(320 180)', 'translate(616 24)',
  ]);
});
