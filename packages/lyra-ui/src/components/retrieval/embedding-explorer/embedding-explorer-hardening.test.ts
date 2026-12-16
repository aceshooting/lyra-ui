import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-embedding-explorer.js';
import type { LyraEmbeddingExplorer } from './embedding-explorer.class.js';
import type { LyraSpatialPointSource } from '../../../utilities/data-spatial.js';
import type { SpatialPoint } from '../../../internal/spatial-source-controller.js';

const points = [
  { id: 'left', x: -1, y: -1, cluster: 'a' },
  { id: 'center', x: 0, y: 0, cluster: 'b' },
  { id: 'right', x: 1, y: 1, cluster: 'a' },
];
const globalBounds = Object.freeze({ minX: 0, maxX: 100, minY: 0, maxY: 100 });
function provider(): LyraSpatialPointSource<SpatialPoint> {
  return { revision: 1, count: 100, bounds: globalBounds,
    query: () => ({ matchedCount: 100, bins: [{ bounds: globalBounds, count: 100 }], points: [{ id: '50', sourceIndex: 50, x: 50, y: 50 }] }),
    getPoint: (id) => (Number(id) < 100 ? { id, sourceIndex: Number(id), x: Number(id), y: Number(id) } : null) };
}
const settled = (el: LyraEmbeddingExplorer) =>
  waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false', 'the explorer settles');

describe('embedding-explorer hardening', () => {
  it('reads a removed or non-string selected-point-id as no selection, in source mode too', async () => {
    const el = await fixture<LyraEmbeddingExplorer & { revealSourcePoint(id: string): Promise<boolean> }>(html`<lr-embedding-explorer
      .source=${provider()} selected-point-id="20"></lr-embedding-explorer>`);
    await settled(el);
    el.removeAttribute('selected-point-id');
    expect(el.selectedPointId).to.equal('');
    await settled(el);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(await el.revealSourcePoint('70')).to.equal(true);
    (el as unknown as Record<string, unknown>)['selectedPointId'] = null;
    expect(el.selectedPointId).to.equal('');
  });

  it('keeps point activation working after adoption into another document', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .points=${points}></lr-embedding-explorer>`);
      const other = frame.contentDocument!;
      other.body.append(other.adoptNode(el));
      await el.updateComplete;
      const selected: string[] = [];
      el.addEventListener('lr-point-select', (event) => selected.push(event.detail.id));
      el.shadowRoot!.querySelector<SVGGElement>('[part="point"][data-id="right"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(selected).to.deep.equal(['right']);
    } finally {
      frame.remove();
    }
  });

  it('treats source = undefined as unset so points render', async () => {
    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .source=${provider()}></lr-embedding-explorer>`);
    await settled(el);
    (el as unknown as Record<string, unknown>)['source'] = undefined;
    expect(el.source).to.equal(null);
    el.points = points;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.equal(3);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('does not resume a superseded points scan after switching to pointColumns while detached', async () => {
    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer></lr-embedding-explorer>`);
    const parent = el.parentElement!;
    el.points = Array.from({ length: 20_000 }, (_, index) => ({ id: `p${index}`, x: index, y: 0 }));
    el.remove();
    el.pointColumns = { ids: ['a', 'b'], x: new Float32Array([0, 1]), y: new Float32Array([0, 1]) };
    parent.append(el);
    // wait-reason: the superseded scan must never publish; nothing to poll for, so give it time to try.
    await aTimeout(100);
    await el.updateComplete;
    expect(el.points.length, 'the superseded scan never publishes').to.equal(0);
    el.pointColumns = null;
    await waitUntil(() => el.points.length > 0, 'unsetting the columns scans the points again', { timeout: 5000 });
  });

  it('forwards .strings to the composed legend', async () => {
    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer .points=${points}></lr-embedding-explorer>`);
    const strings = { graphLegendLabel: 'Légende' };
    el.strings = strings;
    await el.updateComplete;
    const legend = el.shadowRoot!.querySelector<HTMLElement & { strings?: unknown }>('[part="legend"]')!;
    // `strings` is snapshotted on assignment, so compare the forwarded override, not identity.
    expect((legend.strings as Record<string, unknown>)['graphLegendLabel']).to.equal('Légende');

  });

  it('restores the 360px default height when the attribute is removed', async () => {
    const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer height="200px" .points=${points}></lr-embedding-explorer>`);
    const plot = el.shadowRoot!.querySelector<SVGSVGElement>('[part="plot"]')!;
    expect(getComputedStyle(plot).blockSize).to.equal('200px');
    el.removeAttribute('height');
    await el.updateComplete;
    expect(el.height).to.equal('360px');
    expect(getComputedStyle(plot).blockSize).to.equal('360px');
  });

  it('keeps typed-column points working after adoption into another document', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const el = await fixture<LyraEmbeddingExplorer>(html`<lr-embedding-explorer
        .pointColumns=${{ ids: ['left', 'center', 'right'], x: new Float32Array([-1, 0, 1]), y: new Float32Array([-1, 0, 1]) }}></lr-embedding-explorer>`);
      const other = frame.contentDocument!;
      other.body.append(other.adoptNode(el));
      await el.updateComplete;
      const selected: string[] = [];
      el.addEventListener('lr-point-select', (event) => selected.push(event.detail.id));
      const point = (id: string) => el.shadowRoot!.querySelector<SVGGElement>(`[part="point"][data-id="${id}"]`)!;
      point('right').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      point('center').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      expect(selected).to.deep.equal(['right', 'center']);
      point('left').dispatchEvent(new FocusEvent('focus'));
      await el.updateComplete;
      expect(point('left').getAttribute('tabindex')).to.equal('0');
    } finally {
      frame.remove();
    }
  });

  it('recovers from a rejected reveal id on the next lookup', async () => {
    const el = await fixture<LyraEmbeddingExplorer & { revealSourcePoint(id: string): Promise<boolean> }>(html`<lr-embedding-explorer
      .source=${provider()}></lr-embedding-explorer>`);
    await settled(el);
    for (const id of [null, 123, ' ', 'x'.repeat(257)] as unknown as string[]) {
      expect(await el.revealSourcePoint(id)).to.equal(false);
      el.selectedPointId = el.selectedPointId === '20' ? '30' : '20';
      await el.updateComplete; await aTimeout(20); await settled(el);
      expect(el.shadowRoot!.querySelectorAll('[part="error"]').length, String(id).slice(0, 5)).to.equal(0);
    }
  });
});
