import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-embedding-explorer.js';
import type { LyraEmbeddingExplorer } from './embedding-explorer.class.js';
import { embeddingEngineEnvironment, embeddingPointsLoader } from './embedding-explorer-engine.js';
import type { Engine3dHost, Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import type { SpatialPoint } from '../../../internal/spatial-source-controller.js';
import type { LyraSpatialPointSource } from '../../../utilities/data-spatial.js';

const bounds = Object.freeze({ minX: 0, maxX: 100, minY: 0, maxY: 100 });
const point = (id: string, sourceIndex: number, at: number): SpatialPoint => ({ id, sourceIndex, x: at, y: at });
const all = (el: LyraEmbeddingExplorer, selector: string): SVGGElement[] => [...el.shadowRoot!.querySelectorAll<SVGGElement>(selector)];
const key = (target: Element, name: string): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true }));
};

/** Two density bins everywhere; the narrow view shows one more exact point than the global one. */
const source = (): LyraSpatialPointSource<SpatialPoint> => ({
  revision: 1, count: 10, bounds,
  query: ({ bounds: view }) => {
    const points = view.maxX === 100 ? [point('a', 1, 20)] : [point('z', 0, 10), point('a', 1, 20)];
    const middle = (view.minX + view.maxX) / 2;
    return {
      matchedCount: 10, points,
      bins: [{ bounds: { ...view, maxX: middle }, count: 6 }, { bounds: { ...view, minX: middle }, count: 4 }],
    };
  },
  getPoint: () => null,
});

it('keeps focus on the same density bin when a viewport change adds points before it', async () => {
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .source=${source()}></lr-embedding-explorer>`);
  await waitUntil(() => all(el, '[part="bin"]').length === 2 && all(el, '[part="point"]').length === 1, 'global view');
  await focusByKeyboard(all(el, '[part="bin"]')[1]!);
  el.viewport = { minX: 0, maxX: 90, minY: 0, maxY: 90 };
  await waitUntil(() => all(el, '[part="point"]').length === 2, 'narrow view');
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === all(el, '[part="bin"]')[1]).to.equal(true);
  expect(all(el, '[tabindex="0"]').map((node) => node.getAttribute('part'))).to.deep.equal(['bin']);
});

it('focuses only the final target when arrow keys arrive faster than rendering', async () => {
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .points=${[
    { id: 'a', x: 0, y: 0 }, { id: 'b', x: 1, y: 1 }, { id: 'c', x: 2, y: 2 },
  ]}></lr-embedding-explorer>`);
  const [first, second] = all(el, '[part="point"]');
  await focusByKeyboard(first!);
  const focused: (string | null)[] = [];
  el.shadowRoot!.addEventListener('focusin', (event) => { focused.push((event.target as Element).getAttribute('data-id')); });
  key(first!, 'ArrowRight');
  key(second!, 'ArrowRight');
  await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('data-id') === 'c', 'final point focused');
  expect(focused).to.deep.equal(['c']);
});

it('keeps a focused typed-column row focused when earlier rows are added', async () => {
  const columns = (ids: string[]) => ({ ids, x: Float32Array.from(ids, (_, i) => i), y: Float32Array.from(ids, (_, i) => i) });
  const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .pointColumns=${columns(['a', 'b'])}></lr-embedding-explorer>`);
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part="row"][data-id="b"], [part="point"][data-id="b"]')!;
  await focusByKeyboard(row);
  el.pointColumns = columns(['x', 'y', 'a', 'b']);
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('data-id') === 'b', 'focus follows the row');
});

it('ignores an engine pick outside the data and remounts the engine in the document it moves to', async () => {
  const available = embeddingEngineEnvironment.available;
  const hosts: Engine3dHost[] = [];
  embeddingEngineEnvironment.available = () => true;
  embeddingPointsLoader.override(async () => ({ createEngine: (): Engine3dInstance => ({
    contract: 1,
    async mount(_container, host) { hosts.push(host); },
    setData() {}, setStyle() {}, setState() {}, setCamera() {}, resize() {}, fit() {}, dispose() {},
  }) }));
  try {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-embedding-explorer engine="webgl" .points=${[
      { id: 'a', x: 0, y: 0 }, { id: 'b', x: 1, y: 1 },
    ]}></lr-embedding-explorer><iframe title="Other document"></iframe></div>`);
    const el = wrapper.querySelector('lr-embedding-explorer')!;
    await waitUntil(() => hosts.length === 1, 'engine mounted');
    const picked: string[] = [];
    el.addEventListener('lr-point-select', (event) => { picked.push(event.detail.id); });
    const modifiers = { shift: false, ctrl: false, double: false };
    hosts[0]!.pick(7, modifiers);
    hosts[0]!.pick(1, modifiers);
    expect(picked).to.deep.equal(['b']);
    const foreign = wrapper.querySelector('iframe')!.contentDocument!;
    foreign.body.append(el);
    await waitUntil(() => hosts.length === 2, 'engine remounted after adoption');
    hosts[0]!.pick(0, modifiers);
    expect(picked).to.deep.equal(['b']);
    hosts[1]!.pick(0, modifiers);
    expect(picked).to.deep.equal(['b', 'a']);
  } finally {
    embeddingEngineEnvironment.available = available;
    embeddingPointsLoader.override(undefined);
  }
});
