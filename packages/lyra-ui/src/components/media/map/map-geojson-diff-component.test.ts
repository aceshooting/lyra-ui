import { expect } from '@open-wc/testing';
import '../../lr-map.js';
import type { LyraMap } from './map.class.js';

type Point = { type: 'Point'; coordinates: [number, number] };
type PointFeature = { type: 'Feature'; id?: string; geometry: Point; properties: Record<string, unknown> };
const point = (x: number): Point => ({ type: 'Point', coordinates: [x, 0] });
const points = (...features: PointFeature[]) => ({ type: 'FeatureCollection' as const, features });

/** Mounts lr-map over a scripted peer whose single GeoJSON source records every write. */
async function mountWithRecordingSource() {
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary(): Promise<unknown> }).loadLibrary = () => new Promise(() => {});
  document.body.append(el);
  await el.updateComplete;
  const writes: { kind: 'add' | 'set' | 'update'; value: unknown }[] = [];
  const sources = new Map<string, { setData(data: unknown): void; updateData(diff: unknown): void }>();
  const layers = new Set<string>();
  const seam = el['session'] as unknown as {
    map: unknown; styleLoaded: boolean;
    layers: { applyDataLayers(): void; };
    resources: { reconcileGeneratedLayers(): void };
  };
  seam.map = {
    getSource: (id: string) => sources.get(id),
    addSource(id: string, spec: { data: unknown }) {
      writes.push({ kind: 'add', value: spec.data });
      sources.set(id, {
        setData: (data) => { writes.push({ kind: 'set', value: data }); },
        updateData: (diff) => { writes.push({ kind: 'update', value: diff }); },
      });
    },
    getLayer: (id: string) => layers.has(id), addLayer(layer: { id: string }) { layers.add(layer.id); },
    setPaintProperty() {}, remove() {},
  };
  seam.styleLoaded = true;
  seam.resources.reconcileGeneratedLayers = () => seam.layers.applyDataLayers();
  return { el, writes };
}

describe('lr-map dataLayers geometry updates', () => {
  it('moves a stable-id point with updateData instead of replacing the source', async () => {
    const { el, writes } = await mountWithRecordingSource();
    try {
      const fixed = { type: 'Feature' as const, id: 'b', geometry: point(9), properties: { name: 'fixed' } };
      el.dataLayers = [{ sourceId: 'fleet', geojson: points({ type: 'Feature', id: 'a', geometry: point(0), properties: { name: 'moving' } }, fixed) }];
      await el.updateComplete;
      expect(writes.map((write) => write.kind)).to.deep.equal(['add']);
      const moved = point(1);
      const next = points({ type: 'Feature', id: 'a', geometry: moved, properties: { name: 'moving' } }, fixed);
      const snapshot = structuredClone(next);
      el.dataLayers = [{ sourceId: 'fleet', geojson: next }];
      await el.updateComplete;
      expect(writes.map((write) => write.kind)).to.deep.equal(['add', 'update']);
      const diff = writes[1]!.value as { update: { id: string; newGeometry?: unknown }[] };
      expect(diff).to.deep.equal({ update: [{ id: 'a', newGeometry: point(1), addOrUpdateProperties: [], removeProperties: [] }] });
      expect(diff.update[0]!.newGeometry === moved).to.equal(true);
      expect(next).to.deep.equal(snapshot);
    } finally { el.remove(); }
  });

  it('replaces the source with setData when the next collection is not id-safe', async () => {
    const { el, writes } = await mountWithRecordingSource();
    try {
      el.dataLayers = [{ sourceId: 'fleet', geojson: points({ type: 'Feature', id: 'a', geometry: point(0), properties: {} }) }];
      await el.updateComplete;
      const unsafe = points({ type: 'Feature', id: 'a', geometry: point(1), properties: {} }, { type: 'Feature', geometry: point(2), properties: {} });
      el.dataLayers = [{ sourceId: 'fleet', geojson: unsafe }];
      await el.updateComplete;
      expect(writes.map((write) => write.kind)).to.deep.equal(['add', 'set']);
      expect(writes[1]!.value === unsafe).to.equal(true);
    } finally { el.remove(); }
  });

  it('uses updateData instead of setData for a 20,000-feature collection update', async () => {
    const { el, writes } = await mountWithRecordingSource();
    try {
      const baseFeatures: PointFeature[] = Array.from({ length: 20_000 }, (_, i) => ({
        type: 'Feature', id: `f-${i}`, geometry: point(i * 0.001), properties: { score: 1 },
      }));
      el.dataLayers = [{ sourceId: 'fleet', geojson: { type: 'FeatureCollection', features: baseFeatures } }];
      await el.updateComplete;
      expect(writes.map((w) => w.kind)).to.deep.equal(['add']);
      const nextFeatures = baseFeatures.slice();
      nextFeatures[12_345] = { type: 'Feature', id: 'f-12345', geometry: point(42), properties: { score: 9 } };
      el.dataLayers = [{ sourceId: 'fleet', geojson: { type: 'FeatureCollection', features: nextFeatures } }];
      await el.updateComplete;
      expect(writes.map((w) => w.kind)).to.deep.equal(['add', 'update']);
      const diff = writes[1]!.value as { update: { id: string }[] };
      expect(diff.update.map((u) => u.id)).to.deep.equal(['f-12345']);
    } finally { el.remove(); }
  });

  it('sends a property edited in place when the same features come in a new collection', async () => {
    const { el, writes } = await mountWithRecordingSource();
    try {
      const features: PointFeature[] = [{ type: 'Feature', id: 'a', geometry: point(0), properties: { speed: 1 } }];
      el.dataLayers = [{ sourceId: 'fleet', geojson: points(...features) }];
      await el.updateComplete;
      features[0]!.properties['speed'] = 9;
      el.dataLayers = [{ sourceId: 'fleet', geojson: points(...features) }];
      await el.updateComplete;
      expect(writes.map((write) => write.kind)).to.deep.equal(['add', 'update']);
      expect((writes[1]!.value as { update: unknown[] }).update).to.deep.equal([
        { id: 'a', addOrUpdateProperties: [{ key: 'speed', value: 9 }], removeProperties: [] },
      ]);
    } finally { el.remove(); }
  });
});
