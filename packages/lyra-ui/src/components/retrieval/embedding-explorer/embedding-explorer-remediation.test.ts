import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-embedding-explorer.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import type { EmbeddingPoint, LyraEmbeddingExplorer } from './embedding-explorer.class.js';
import { embeddingEngineEnvironment, embeddingPointsLoader } from './embedding-explorer-engine.js';
import type { Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import type { LyraPointColumns } from '../../../internal/typed-columns.js';
import type { SpatialPoint } from '../../../internal/spatial-source-controller.js';
import type { LyraSpatialPointSource } from '../../../utilities/data-spatial.js';

const globalBounds = Object.freeze({ minX: 0, maxX: 100, minY: 0, maxY: 100 });
const narrow = Object.freeze({ minX: 0, maxX: 90, minY: 0, maxY: 90 });
const exact = (id: string, sourceIndex: number, at: number): SpatialPoint => ({ id, sourceIndex, x: at, y: at });

/** The global view shows a and b; the narrow view adds z ahead of them. */
function reordering(state: { fail: boolean } = { fail: false }): LyraSpatialPointSource<SpatialPoint> {
  return {
    revision: 1, count: 3, bounds: globalBounds,
    query: ({ bounds }) => {
      if (state.fail) throw new Error('unavailable');
      const points = bounds.maxX === 100
        ? [exact('a', 1, 20), exact('b', 2, 30)]
        : [exact('z', 0, 10), exact('a', 1, 20), exact('b', 2, 30)];
      return { matchedCount: points.length, bins: [{ bounds, count: points.length }], points };
    },
    getPoint: () => null,
  };
}

function columns(ids: readonly string[]): LyraPointColumns {
  return { ids: [...ids], x: Float32Array.from(ids, (_, i) => i), y: Float32Array.from(ids, (_, i) => i) };
}

const plain: EmbeddingPoint[] = [
  { id: 'a', x: 0, y: 0 },
  { id: 'b', x: 1, y: 1 },
  { id: 'c', x: 2, y: 2 },
];

const rendered = (el: LyraEmbeddingExplorer, selector: string): number => el.shadowRoot!.querySelectorAll(selector).length;

function countLabels(el: LyraEmbeddingExplorer): () => number {
  const api = el as unknown as { announceLabel(...args: unknown[]): string };
  const label = api.announceLabel.bind(el);
  let calls = 0;
  api.announceLabel = (...args) => { calls++; return label(...args); };
  return () => calls;
}

it('admits an oversized source whose proxy revokes itself while it is copied', async () => {
  const { proxy, revoke } = Proxy.revocable(plain.map((point) => ({ ...point })), {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === '0') revoke();
      return descriptor;
    },
  });
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer></lr-embedding-explorer>`);
  expectDevWarning(collectionTruncationWarningKey('lr-embedding-explorer', 'points'));
  expect(() => { el.points = proxy; }).to.not.throw();
  await el.updateComplete;
  expect(rendered(el, '[part="point"]')).to.equal(1);
});

it('keeps keyboard focus on the same spatial point when a viewport change reorders the overlay', async () => {
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .source=${reordering()}></lr-embedding-explorer>`);
  await waitUntil(() => rendered(el, '[part="point"]') === 2, 'initial overlay rendered');
  await focusByKeyboard(el.shadowRoot!.querySelector<SVGGElement>('[part="point"][data-id="b"]')!);
  el.viewport = narrow;
  await waitUntil(() => rendered(el, '[part="point"]') === 3, 'reordered overlay rendered');
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('b');
  expect(el.shadowRoot!.querySelector('[tabindex="0"]')?.getAttribute('data-id')).to.equal('b');
});

it('moves focus to the same identity when leaving source mode for typed columns', async () => {
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer
    .pointColumns=${columns(['z', 'a', 'b'])}
    .source=${reordering()}
  ></lr-embedding-explorer>`);
  await waitUntil(() => rendered(el, '[part="point"]') === 2, 'spatial overlay rendered');
  await focusByKeyboard(el.shadowRoot!.querySelector<SVGGElement>('[part="point"][data-id="b"]')!);
  el.source = null;
  await el.updateComplete;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('b');
});

it('drops a deferred arrow-key focus once a click has moved the roving stop', async () => {
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .points=${plain}></lr-embedding-explorer>`);
  const point = (index: number) => el.shadowRoot!.querySelector(`[part="point"][data-index="${index}"]`)!;
  point(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  point(2).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await el.updateComplete;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="point"][tabindex="0"]')?.getAttribute('data-index')).to.equal('2');
});

it('ignores activation from point nodes that are no longer rendered', async () => {
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .points=${plain}></lr-embedding-explorer>`);
  const stale = el.shadowRoot!.querySelector('[part="point"][data-index="2"]')!;
  el.points = [plain[0]!];
  await el.updateComplete;
  let selected = 0;
  el.addEventListener('lr-point-select', () => selected++);
  stale.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  stale.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  const remaining = el.shadowRoot!.querySelector('[part="point"]')!;
  el.remove();
  remaining.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(selected).to.equal(0);
});

it('announces a spatial source failure that arrives after mount', async () => {
  const state = { fail: false };
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .source=${reordering(state)}></lr-embedding-explorer>`);
  await waitUntil(() => rendered(el, '[part="point"]') === 2, 'initial overlay rendered');
  state.fail = true;
  el.viewport = narrow;
  await waitUntil(() => rendered(el, '[part="error"]') === 1, 'error rendered');
  await waitUntil(
    () => sinkTexts('assertive').includes('The spatial source or viewport is invalid or unavailable.'),
    'error announced'
  );
});

it('re-renders only the affected markers when selection, height or label change', async () => {
  const paged = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer
    .pointColumns=${columns(Array.from({ length: 32 }, (_, i) => `p${i}`))}
  ></lr-embedding-explorer>`);
  const pagedCalls = countLabels(paged);
  paged.selectedPointId = 'p3';
  await paged.updateComplete;
  paged.height = '400px';
  await paged.updateComplete;
  expect(pagedCalls()).to.be.at.most(1);

  const spatial = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .source=${reordering()}></lr-embedding-explorer>`);
  await waitUntil(() => rendered(spatial, '[part="point"]') === 2, 'spatial overlay rendered');
  const spatialCalls = countLabels(spatial);
  spatial.height = '400px';
  spatial.label = 'Vectors';
  await spatial.updateComplete;
  expect(spatialCalls()).to.equal(0);
});

it('round-caps density bin hit lines at a non-scaling stroke', async () => {
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .source=${reordering()}></lr-embedding-explorer>`);
  await waitUntil(() => rendered(el, '[part="bin"]') === 1, 'density bin rendered');
  const hit = getComputedStyle(el.shadowRoot!.querySelector('.bin-hit')!);
  expect(hit.strokeLinecap).to.equal('round');
  const effect = hit.getPropertyValue('vector-effect');
  // An engine that does not report the property still receives the declaration.
  if (effect !== '') expect(effect).to.equal('non-scaling-stroke');
});

it('falls back to the point id when a label is whitespace-only', async () => {
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer
    .points=${[{ id: 'a', x: 0, y: 0, label: '   ' }]}
  ></lr-embedding-explorer>`);
  expect(el.shadowRoot!.querySelector('[part="point"]')!.getAttribute('aria-label')).to.equal('a, embedding point 1');
});

it('marks the selected list row with a system outline under forced colors', async function () {
  const available = embeddingEngineEnvironment.available;
  embeddingEngineEnvironment.available = () => true;
  embeddingPointsLoader.override(async () => ({
    createEngine: (): Engine3dInstance => ({
      contract: 1,
      async mount() {},
      setData() {}, setStyle() {}, setState() {}, setCamera() {}, resize() {}, fit() {}, dispose() {},
    }),
  }));
  try {
    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer
      engine="webgl"
      selected-point-id="p1"
      .pointColumns=${columns(['p0', 'p1', 'p2'])}
    ></lr-embedding-explorer>`);
    await waitUntil(() => rendered(el, '[part="row"]') === 3, 'list rows rendered');
    await setForcedColors('active');
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    const row = el.shadowRoot!.querySelector('[part="row"][aria-selected="true"]')!;
    expect(getComputedStyle(row).outlineStyle).to.equal('solid');
  } finally {
    await setForcedColors('none');
    embeddingEngineEnvironment.available = available;
    embeddingPointsLoader.override(undefined);
  }
});

it('rejects clicks on plain points immediately after points is replaced before the next render', async () => {
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .points=${plain}></lr-embedding-explorer>`);
  const stale = el.shadowRoot!.querySelector('[part="point"][data-index="0"]')!;
  let selected = 0;
  el.addEventListener('lr-point-select', () => selected++);
  el.points = [{ id: 'next', x: 5, y: 5 }];
  stale.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(selected).to.equal(0);
  await el.updateComplete;
  el.shadowRoot!.querySelector('[part="point"][data-id="next"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(selected).to.equal(1);
});

it('cancels an active source reveal and re-arms an active point scan across adoption', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <iframe title="Adopted embedding host"></iframe>
  </div>`);
  const foreign = wrapper.querySelector('iframe')!.contentDocument!;
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const slowSource: LyraSpatialPointSource<SpatialPoint> = {
    revision: 1,
    count: 1,
    bounds: globalBounds,
    query: ({ bounds }) => ({ matchedCount: 1, bins: [{ bounds, count: 1 }], points: [exact('a', 0, 20)] }),
    getPoint: async () => { await held; return exact('a', 0, 20); },
  };
  const spatial = document.createElement('lr-embedding-explorer') as LyraEmbeddingExplorer;
  spatial.source = slowSource;
  wrapper.append(spatial);
  await waitUntil(() => rendered(spatial, '[part="point"]') === 1, 'spatial point rendered');
  const pendingReveal = spatial.revealSourcePoint('a');
  spatial.adoptedCallback();
  release();
  expect(await pendingReveal).to.equal(false);

  const oversized = Array.from({ length: 100_005 }, (_, i) => ({ id: `p${i}`, x: i, y: i }));
  const scanner = document.createElement('lr-embedding-explorer') as LyraEmbeddingExplorer;
  wrapper.append(scanner);
  await scanner.updateComplete;
  scanner.points = oversized;
  foreign.body.append(foreign.adoptNode(scanner));
  await waitUntil(() => scanner.points.length > 0 && rendered(scanner, '[part="point"]') > 0, 'point scan completes after adoption', { timeout: 10000 });
  expect(scanner.ownerDocument === foreign).to.equal(true);
});
