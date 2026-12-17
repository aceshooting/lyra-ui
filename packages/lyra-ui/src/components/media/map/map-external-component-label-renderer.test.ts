import { expect, fixtureCleanup, waitUntil } from '@open-wc/testing';
import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMapChoroplethLayer } from '../../lr-map.js';
import { loadMapFeatureStateRuntime } from './map-feature-loader.js';
import { OwnedMap, originalObserver, originalContext, POINTS, mount, load } from '../../../../test/map-external-component-fixtures.js';

describe('lr-map external data layers and labels: label, renderer', () => {
  // Exercises the steady state after the on-demand runtime has loaded; map-lazy-runtimes.test.ts covers the loading itself.
  before(() => loadMapFeatureStateRuntime());

  beforeEach(() => {
    OwnedMap.initialReady = false; OwnedMap.prepare = undefined;
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, writable: true,
      value(this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        return id === 'webgl2' ? {} : originalContext.call(this, id as never, ...(rest as []));
      } });
  });

  afterEach(() => {
    fixtureCleanup();
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: originalObserver });
    HTMLCanvasElement.prototype.getContext = originalContext;
  });

  it('updates and removes label-specific zoom bounds in place while retaining the row bounds', async () => {
    const row = { sourceId: 'places', geojson: POINTS, minZoom: 2, maxZoom: 9,
      label: { field: 'name', minZoom: 4 } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
    });
    await load(element, peer); await element.whenIdle();
    const labelId = [...peer.layers.keys()].find(id => id.endsWith('-label'));
    if (!labelId) throw new Error('Expected a rendered label layer');
    const label = peer.layers.get(labelId), source = [...peer.sources.values()][0];
    expect(label).to.include({ minzoom: 4, maxzoom: 9 });
    element.dataLayers = [{ ...row, label: { ...row.label, minZoom: 6 } }];
    await element.updateComplete; await element.whenIdle();
    expect(peer.layers.get(labelId) === label).to.equal(true);
    expect(label).to.include({ minzoom: 6, maxzoom: 9 });
    element.dataLayers = [{ ...row, label: { field: 'name' } }];
    await element.updateComplete; await element.whenIdle();
    expect(peer.layers.get(labelId) === label).to.equal(true);
    expect([...peer.sources.values()][0] === source).to.equal(true);
    expect(peer.layers.size).to.equal(4);
    for (const layer of peer.layers.values()) expect(layer).to.include({ minzoom: 2, maxzoom: 9 });
  });

  it('keeps a label off cluster bubbles only while its row is clustered', async () => {
    const row = { sourceId: 'places', geojson: POINTS, label: { field: 'name' } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [{ ...row, cluster: {} }];
    });
    await load(element, peer); await element.whenIdle();
    const labelFilter = (): unknown => {
      const id = [...peer.layers.keys()].find(layer => layer.endsWith('-label'));
      if (!id) throw new Error('Expected a rendered label layer');
      return (peer.layers.get(id) as Record<string, unknown>)['filter'];
    };
    const clustered = JSON.stringify(labelFilter());
    expect(clustered, 'a clustered label excludes cluster bubbles').to.include('point_count');
    element.dataLayers = [row];
    await element.updateComplete; await element.whenIdle();
    expect(labelFilter(), 'an unclustered label labels every feature').to.equal(undefined);
    element.dataLayers = [{ ...row, cluster: {} }];
    await element.updateComplete; await element.whenIdle();
    expect(JSON.stringify(labelFilter())).to.equal(clustered);
  });

  it('restores a label zoom update that mutates before throwing and reports localized failure', async () => {
    const row = { sourceId: 'places', geojson: POINTS, minZoom: 2, maxZoom: 9,
      label: { field: 'name', minZoom: 4 } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
      el.strings = { mapInitializationFailed: 'Label update unavailable' };
    });
    await load(element, peer); await element.whenIdle();
    const labelId = [...peer.layers.keys()].find(id => id.endsWith('-label'));
    if (!labelId) throw new Error('Expected a rendered label layer');
    const setRange = peer.setLayerZoomRange.bind(peer), remove = peer.remove.bind(peer);
    const writes: number[] = [];
    let retiredLabel: unknown;
    peer.remove = () => { retiredLabel = structuredClone(peer.layers.get(labelId)); remove(); };
    peer.setLayerZoomRange = (id, min, max) => {
      setRange(id, min, max);
      if (id === labelId) {
        writes.push(min);
        if (writes.length === 1) throw new Error('Renderer label update failed');
      }
      return peer;
    };
    element.dataLayers = [{ ...row, label: { ...row.label, minZoom: 6 } }];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* The failed native transaction rejects readiness. */ }
    await waitUntil(() => peer.removed, 'label failure did not retire the peer');
    expect(writes).to.deep.equal([6, 4]);
    expect(retiredLabel).to.include({ minzoom: 4, maxzoom: 9 });
    await waitUntil(() => element.shadowRoot?.textContent?.includes('Label update unavailable') === true);
    expect(element.shadowRoot?.textContent?.includes('Renderer label update failed')).to.equal(false);
  });

  it('rolls back a newly added label offset when the native paint update fails', async () => {
    const row = { sourceId: 'places', geojson: POINTS, label: { field: 'name', color: '#112233' } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
    });
    await load(element, peer); await element.whenIdle();
    const id = peer.order.find(layer => layer.endsWith('-label'))!;
    const label = peer.getLayer(id) as { layout: Record<string, unknown> };
    const offsets: unknown[] = [], colors: unknown[] = [];
    const layout = peer.setLayoutProperty.bind(peer), paint = peer.setPaintProperty.bind(peer);
    peer.setLayoutProperty = (target, key, value) => {
      if (target === id && key === 'text-offset') offsets.push(value);
      return layout(target, key, value);
    };
    peer.setPaintProperty = (target, key, value) => {
      paint(target, key, value);
      if (target === id && key === 'text-color') {
        colors.push(value);
        if (colors.length === 1) throw new Error('Cannot apply new label color');
      }
      return peer;
    };
    element.dataLayers = [{ ...row, label: { ...row.label, offset: [1, 2], color: '#334455' } }];
    await element.updateComplete;
    await waitUntil(() => peer.removed, 'failed label transaction retired the engine');
    expect(offsets).to.deep.equal([[1, 2], null]);
    expect(colors).to.deep.equal(['#334455', '#112233']);
    expect(Object.hasOwn(label.layout, 'text-offset')).to.equal(false);
  });

  it('repaints installed label colors after an inherited token change without replacing resources', async () => {
    const row = { sourceId: 'places', geojson: POINTS,
      label: { field: 'name', color: 'var(--label-ink)', haloColor: 'var(--label-halo)', haloWidth: 1 } };
    const { element, peer, wrapper } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
    });
    wrapper.style.setProperty('--label-ink', 'rgb(1, 2, 3)');
    wrapper.style.setProperty('--label-halo', 'rgb(4, 5, 6)');
    await load(element, peer); await element.whenIdle();
    const labelId = [...peer.layers.keys()].find(id => id.endsWith('-label'));
    if (!labelId) throw new Error('Expected a rendered label layer');
    const label = peer.layers.get(labelId), source = [...peer.sources.values()][0];
    expect(label).to.have.nested.property('paint.text-color', 'rgb(1, 2, 3)');
    expect(label).to.have.nested.property('paint.text-halo-color', 'rgb(4, 5, 6)');
    const sourceWrites = peer.sourceWrites, order = [...peer.order];
    wrapper.style.setProperty('--label-ink', 'rgb(7, 8, 9)');
    wrapper.style.setProperty('--label-halo', 'rgb(10, 11, 12)');
    await waitUntil(() => peer.paint.get(`${labelId}:text-color`) === 'rgb(7, 8, 9)' &&
      peer.paint.get(`${labelId}:text-halo-color`) === 'rgb(10, 11, 12)', 'label paint did not follow inherited tokens');
    await element.whenIdle();
    expect(peer.layers.get(labelId) === label).to.equal(true);
    expect([...peer.sources.values()][0] === source).to.equal(true);
    expect(peer.sourceWrites).to.equal(sourceWrites);
    expect(peer.order).to.deep.equal(order);
    expect(peer.removed).to.equal(false);
  });

  it('keeps positioned labels and sources installed across updates, removal and RTL', async () => {
    const row = { sourceId: 'places', geojson: POINTS, minZoom: 2, maxZoom: 8,
      label: { field: 'name', anchor: 'top' as const, offset: [0, 1.25] as const } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
    });
    await load(element, peer); await element.whenIdle();
    const label = [...peer.layers.values()].find(layer => (layer as Record<string, unknown>)['type'] === 'symbol') as Record<string, unknown>;
    expect(label !== undefined).to.equal(true);
    const source = [...peer.sources.values()][0];
    expect(label['layout']).to.include({ 'text-anchor': 'top' });
    expect((label['layout'] as Record<string, unknown>)['text-offset']).to.deep.equal([0, 1.25]);
    element.dir = 'rtl';
    element.dataLayers = [{ ...row, label: { ...row.label, offset: [-1, 2] as const } }];
    await element.updateComplete; await element.whenIdle();
    expect(peer.layers.get(label['id'] as string) === label).to.equal(true);
    expect((label['layout'] as Record<string, unknown>)['text-offset']).to.deep.equal([-1, 2]);
    element.dataLayers = [{ ...row, label: { field: 'name' } }];
    await element.updateComplete; await element.whenIdle();
    expect(peer.layers.get(label['id'] as string) === label).to.equal(true);
    expect([...peer.sources.values()][0] === source).to.equal(true);
    expect(Object.hasOwn(label['layout'] as object, 'text-anchor')).to.equal(false);
    expect(Object.hasOwn(label['layout'] as object, 'text-offset')).to.equal(false);
  });

  it('rejects an invalid live GeoJSON range before changing native state, then recovers', async () => {
    const row = { sourceId: 'bounded', geojson: POINTS, minZoom: 2, maxZoom: 8 };
    const { element, peer } = await mount(el => { el.dataLayers = [row]; });
    await load(element, peer); await element.whenIdle();
    const source = [...peer.sources.values()][0], writes = peer.sourceWrites, order = [...peer.order];
    element.dataLayers = [{ ...row, minZoom: 9, maxZoom: 1 }];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* Rejected proposal. */ }
    expect(peer.removed).to.equal(false); expect(peer.sourceWrites).to.equal(writes);
    expect(peer.order).to.deep.equal(order);
    element.dataLayers = [{ ...row, minZoom: 3 }];
    await element.updateComplete; await element.whenIdle();
    expect([...peer.sources.values()][0] === source).to.equal(true);
    for (const layer of peer.layers.values()) expect(layer).to.include({ minzoom: 3, maxzoom: 8 });
  });

  it('resolves an owned anchor to a default GeoJSON group without another ordering opt-in', async () => {
    const { element, peer } = await mount(el => {
      el.dataLayers = [{ sourceId: 'geo', geojson: POINTS }];
      el.overlays = { sources: [{ id: 'owned', source: { type: 'geojson', data: POINTS } }],
        layers: [{ before: 'geo', layer: { id: 'owned-circle', type: 'circle', source: 'owned' } }] };
    });
    await load(element, peer); await element.whenIdle();
    expect(peer.order[0]).to.equal('owned-circle');
    expect(peer.order.slice(1).every(id => id.startsWith('lr-data-layer-'))).to.equal(true);
  });

  it('recovers a corrected overlay proposal without requiring a new dataLayers array', async () => {
    const dataLayers = [{ sourceId: 'geo', geojson: POINTS, minZoom: 1, maxZoom: 9 }];
    const { element, peer } = await mount(el => { el.dataLayers = dataLayers; });
    await load(element, peer); await element.whenIdle();
    const retainedRows = element.dataLayers;
    const layer = { id: 'owned-circle', type: 'circle', source: 'owned' };
    const sources = [{ id: 'owned', source: { type: 'geojson', data: POINTS } }];
    element.overlays = { sources, layers: [{ layer }, { layer }] };
    await element.updateComplete; try { await element.whenIdle(); } catch { /* Rejected duplicate. */ }
    expect(peer.removed).to.equal(false);
    element.overlays = { sources, layers: [{ layer }] };
    await element.updateComplete; await element.whenIdle();
    expect(peer.layers.has(layer.id)).to.equal(true);
    expect(element.dataLayers === retainedRows).to.equal(true);
    expect(peer.removed).to.equal(false);
  });

  it('refreshes an edited choropleth in place and preserves its source across repeated refreshes', async () => {
    const feature = { ...POINTS.features[0]!, id: 'district', properties: { density: 5 } };
    const geojson = { ...POINTS, features: [feature] };
    const { element, peer } = await mount(el => {
      el.choropleth = { sourceId: 'density', geojson, field: 'density', stops: [[0, '#ffffff'], [100, '#102040']] };
    });
    await load(element, peer); await element.whenIdle();
    const source = peer.sources.get('density')!;
    const updates: unknown[] = [], replacements: unknown[] = [];
    source.updateData = diff => { updates.push(diff); };
    source.setData = data => { replacements.push(data); };
    feature.properties.density = 25;
    element.requestUpdate();
    await element.updateComplete; await element.whenIdle();
    expect(updates).to.deep.equal([{ update: [{ id: 'district', addOrUpdateProperties: [{ key: 'density', value: 25 }], removeProperties: [] }] }]);
    element.requestUpdate();
    await element.updateComplete; await element.whenIdle();
    expect(updates.length).to.equal(1);
    expect(replacements.length).to.equal(0);
    expect(peer.sources.get('density') === source).to.equal(true);
    expect(peer.order).to.deep.equal(['density-fill']);
  });

  it('prepares missing-value line capability for a choropleth and retires it with the source', async () => {
    const density: LyraMapChoroplethLayer = { sourceId: 'density', geojson: POINTS, field: 'density',
      stops: [[0, '#ffffff'], [100, '#102040']], noData: { color: '#808080', strokeColor: '#202040', strokeWidth: 3 } };
    const capabilities: unknown[] = [];
    OwnedMap.prepare = async requirements => { capabilities.push(requirements); };
    try {
      const { element, peer } = await mount(el => { el.choropleth = density; });
      await load(element, peer);
      await element.whenIdle();
      const layers = (capabilities.at(-1) as { layers: { type: string }[] }).layers;
      expect(layers.map(layer => layer.type)).to.deep.equal(['fill', 'line']);
      expect(peer.order).to.deep.equal(['density-fill', 'density-no-data-outline']);
      element.choropleth = undefined;
      await element.updateComplete; await element.whenIdle();
      expect(peer.order).to.deep.equal([]);
      expect(peer.sources.has('density')).to.equal(false);
    } finally { OwnedMap.prepare = undefined; }
  });

  it('appends a no-data outline when a peer cannot yet report the fill in its serialized order', async () => {
    const density: LyraMapChoroplethLayer = { sourceId: 'density', geojson: POINTS, field: 'density',
      stops: [[0, '#ffffff'], [100, '#102040']], noData: { color: '#808080', strokeColor: '#202040', strokeWidth: 3 } };
    const { element, peer } = await mount(el => { el.choropleth = density; });
    const style = peer.getStyle.bind(peer);
    // Some peers publish an incomplete style snapshot during resource installation.
    peer.getStyle = () => ({ layers: style().layers.filter(layer => layer.id !== 'density-fill') });
    peer.addLayer({ id: 'existing-layer' });
    await load(element, peer); await element.whenIdle();
    expect(peer.order).to.deep.equal(['existing-layer', 'density-fill', 'density-no-data-outline']);
    expect(peer.layers.get('density-no-data-outline')).to.include({ type: 'line', source: 'density' });
  });

  it('does not publish an initialization failure for a style replaced during renderer teardown', async () => {
    const { element, peer } = await mount();
    const remove = peer.remove.bind(peer);
    const replacement = { ...LYRA_MAP_EMPTY_STYLE, name: 'Replacement' };
    peer.remove = () => {
      remove();
      element.mapStyle = replacement;
    };
    peer.fire('error', { error: new Error('The previous renderer could not initialize') });
    await element.updateComplete;
    await waitUntil(() => element.map !== undefined && element.map !== (peer as unknown));
    const next = element.map as unknown as OwnedMap;
    await load(element, next);
    next.idle = true;
    next.fire('idle');
    await element.whenIdle();
    expect(next.options['style']).to.deep.equal(replacement);
    expect(peer.removed).to.equal(true);
    expect(element.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('uses admitted style sources for state when a renderer cannot serialize its basemap', async () => {
    const nativeLayer = { id: 'authored-circle', type: 'circle', source: 'authored' };
    const source = { type: 'geojson', data: POINTS };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, sources: { authored: source }, layers: [nativeLayer] };
    });
    peer.addSource('authored', source);
    peer.addLayer(nativeLayer);
    Object.defineProperty(peer, 'getStyle', { configurable: true, value: () => undefined });
    element.interactiveBasemapLayers = [{ layerId: nativeLayer.id }];
    await load(element, peer); await element.whenIdle();
    const target = { origin: 'basemap' as const, source: 'authored', id: 0 };
    expect(element.setFeatureState(target, { selected: true })).to.equal(true);
    expect(element.getFeatureState(target)).to.deep.equal({ selected: true });
    expect(peer.stateWrites.at(-1)).to.deep.equal({ source: 'authored', id: 0 });
  });

  it('clears rows from a revoked input array and accepts a readable replacement', async () => {
    const first = { sourceId: 'first', geojson: POINTS };
    const second = { sourceId: 'second', geojson: POINTS };
    const { element, peer } = await mount(el => { el.dataLayers = [first]; });
    await load(element, peer); await element.whenIdle();
    expect(peer.sources.size).to.equal(1);
    const revoked = Proxy.revocable([second], {});
    revoked.revoke();
    element.dataLayers = revoked.proxy;
    await element.updateComplete; await element.whenIdle();
    expect(peer.removed).to.equal(false);
    expect(peer.order).to.deep.equal([]);
    expect(peer.sources.size).to.equal(0);

    element.dataLayers = [first, second];
    await element.updateComplete; await element.whenIdle();
    expect(peer.sources.size).to.equal(2);
    expect(element.shadowRoot!.querySelector('[part="configuration-error"]') === null).to.equal(true);
  });

  it('keeps accepted layers until the renderer supports a requested group placement', async () => {
    const first = { sourceId: 'first', geojson: POINTS };
    const second = { sourceId: 'second', geojson: POINTS, before: 'first' };
    const { element, peer } = await mount(el => {
      el.dataLayers = [first];
      el.strings = { mapInitializationFailed: 'Layer placement unavailable' };
    });
    await load(element, peer); await element.whenIdle();
    const original = [...peer.order];
    const move = peer.moveLayer;
    Object.defineProperty(peer, 'moveLayer', { configurable: true, value: undefined });
    try {
      element.dataLayers = [first, second];
      await element.updateComplete;
      await waitUntil(() => element.shadowRoot!.querySelector('[part="configuration-error"]')?.textContent ===
        'Layer placement unavailable');
      expect(peer.order).to.deep.equal(original);
      expect(peer.sources.size).to.equal(1);
      expect(peer.removed).to.equal(false);
    } finally { Object.defineProperty(peer, 'moveLayer', { configurable: true, value: move, writable: true }); }

    element.dataLayers = [first, second];
    await element.updateComplete; await element.whenIdle();
    await waitUntil(() => element.shadowRoot!.querySelector('[part="configuration-error"]') === null);
    expect(peer.sources.size).to.equal(2);
    expect(peer.order.slice(-original.length)).to.deep.equal(original);
  });

  it('restores owned groups after a failed move without moving unrelated basemap layers', async () => {
    const first = { sourceId: 'first', geojson: POINTS, before: 'labels' };
    const second = { sourceId: 'second', geojson: POINTS, before: 'labels' };
    const { element, peer } = await mount(el => { el.dataLayers = [first, second]; });
    peer.addLayer({ id: 'base' }); peer.addLayer({ id: 'labels' });
    await load(element, peer); await element.whenIdle();
    const original = [...peer.order], moved: string[] = [];
    const move = peer.moveLayer.bind(peer), remove = peer.remove.bind(peer);
    let retired: string[] = [];
    peer.remove = () => { retired = [...peer.order]; remove(); };
    peer.moveLayer = (id, before) => {
      moved.push(id); move(id, before);
      if (moved.length === 1) throw new Error('Renderer could not finish the move');
    };
    element.dataLayers = [second, first];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* Failed renderer is retired after restoration. */ }
    await waitUntil(() => peer.removed);
    expect(retired).to.deep.equal(original);
    expect(moved.length).to.be.greaterThan(1);
    expect(moved.some(id => id === 'base' || id === 'labels')).to.equal(false);
    expect(element.shadowRoot!.textContent).not.to.include('Renderer could not finish the move');
  });

  for (const failure of [false, true]) {
    it(`stops the old group ${failure ? 'rollback' : 'move'} when a renderer callback replaces public rows`, async () => {
      const first = { sourceId: 'first', geojson: POINTS, before: 'labels' };
      const second = { sourceId: 'second', geojson: POINTS, before: 'labels' };
      const { element, peer } = await mount(el => { el.dataLayers = [first, second]; });
      peer.addLayer({ id: 'base' }); peer.addLayer({ id: 'labels' });
      await load(element, peer); await element.whenIdle();
      const retained = [...peer.sources][0]!, original = [...peer.order];
      const move = peer.moveLayer.bind(peer);
      let calls = 0, resume: (() => void) | undefined;
      peer.moveLayer = (id, before) => {
        calls++; move(id, before);
        if (calls !== 1) return;
        OwnedMap.prepare = () => new Promise<void>(resolve => { resume = resolve; });
        element.dataLayers = [first];
        if (failure) throw new Error('Superseded renderer move');
      };
      try {
        await captureReentrantUpdateWarning(element.localName, async () => {
          element.dataLayers = [second, first];
          await element.updateComplete;
          await waitUntil(() => resume !== undefined, 'the replacement reached feature preparation');
          expect(calls, 'the obsolete move or rollback must stop before the replacement prepares').to.equal(1);
          expect(peer.removed).to.equal(false);
          OwnedMap.prepare = undefined;
          resume!();
          await element.whenIdle();
        });
        expect(peer.sources.size).to.equal(1);
        expect(peer.sources.get(retained[0]) === retained[1]).to.equal(true);
        expect(peer.order).to.deep.equal(original.filter(id => id === 'base' || id === 'labels' || id.startsWith(`${retained[0]}-`)));
        expect(element.shadowRoot!.querySelectorAll('[part="error"], [part="configuration-error"]').length).to.equal(0);
      } finally { OwnedMap.prepare = undefined; resume?.(); }
    });
  }

  it('routes a final mixed-order move failure through settled resource failure', async () => {
    const first = { sourceId: 'first', geojson: POINTS, minZoom: 1, before: 'owned-circle' };
    const second = { sourceId: 'second', geojson: POINTS, minZoom: 1, before: 'owned-circle' };
    const { element, peer } = await mount(el => {
      el.dataLayers = [first, second];
      el.overlays = { sources: [{ id: 'owned', source: { type: 'geojson', data: POINTS } }],
        layers: [{ layer: { id: 'owned-circle', type: 'circle', source: 'owned' } }] };
    });
    await load(element, peer); await element.whenIdle();
    let moves = 0;
    peer.moveLayer = () => { moves++; throw new Error('Native order failure'); };
    element.dataLayers = [second, first]; await element.updateComplete;
    try { await element.whenIdle(); } catch { /* Expected sanitized resource failure. */ }
    await waitUntil(() => peer.removed, 'failed final order did not retire peer');
    expect(moves).to.be.greaterThan(0);
    expect(element.shadowRoot?.textContent?.includes('Native order failure')).to.equal(false);
  });

  for (const removeLabel of [false, true]) it(`stops obsolete label and range work when a layout callback ${removeLabel ? 'removes labels' : 'replaces rows'}`, async () => {
    const row = { sourceId: 'places', geojson: POINTS, minZoom: 1, maxZoom: 9,
      label: { field: 'name', anchor: 'top' as const, offset: [0, 1] as const } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
    });
    await load(element, peer); await element.whenIdle();
    const layout = peer.setLayoutProperty.bind(peer), range = peer.setLayerZoomRange.bind(peer);
    let interrupted = false; const ranges: number[] = [];
    peer.setLayoutProperty = (id, key, value) => {
      layout(id, key, value);
      if (!interrupted && key === 'text-anchor') {
        interrupted = true;
        element.dataLayers = [{ ...row, minZoom: 4, maxZoom: 6, ...(removeLabel ? { label: undefined } : {}) }];
      }
      return peer;
    };
    peer.setLayerZoomRange = (id, min, max) => { if (interrupted) ranges.push(max); return range(id, min, max); };
    await captureReentrantUpdateWarning(element.localName, async () => {
      element.dataLayers = [{ ...row, minZoom: 2, maxZoom: 8, label: { ...row.label, anchor: 'bottom' as const } }];
      await element.updateComplete; await element.whenIdle();
    });
    expect(interrupted).to.equal(true);
    expect(ranges.includes(8)).to.equal(false);
    expect(ranges.length).to.be.greaterThan(0);
    expect(ranges.every(value => value === 6)).to.equal(true);
    expect(peer.removed).to.equal(false);
    for (const layer of peer.layers.values()) expect(layer).to.include({ minzoom: 4, maxzoom: 6 });
    expect([...peer.layers.values()].filter(layer => (layer as Record<string, unknown>)['type'] === 'symbol').length).to.equal(removeLabel ? 0 : 1);
  });

  it('releases ordering limits after restoring a proposal with no anchors', async () => {
    const { element, peer } = await mount(el => {
      el.dataLayers = [{ sourceId: 'geo', geojson: POINTS, before: 'owned-circle' }];
      el.overlays = { sources: [{ id: 'owned', source: { type: 'geojson', data: POINTS } }],
        layers: [{ layer: { id: 'owned-circle', type: 'circle', source: 'owned' } }] };
    });
    await load(element, peer); await element.whenIdle();
    element.dataLayers = [{ sourceId: 'geo', geojson: POINTS }];
    await element.updateComplete; await element.whenIdle();
    const previous = [...peer.sources.keys()].find(id => id !== 'owned')!;
    element.dataLayers = [{ sourceId: 'g'.repeat(1025), geojson: POINTS, minZoom: 1, maxZoom: 7 }];
    await element.updateComplete; await element.whenIdle();
    expect(peer.sources.has(previous)).to.equal(false);
    expect(peer.removed).to.equal(false);
    const generated = [...peer.layers.entries()].filter(([id]) => id.startsWith('lr-data-layer-'));
    expect(generated.length).to.equal(3);
    for (const [, layer] of generated) expect(layer).to.include({ minzoom: 1, maxzoom: 7 });
  });

  it('coalesces generated paint changes and keeps equal snapshots repaint-free', async () => {
    const row = { sourceId: 'points', geojson: POINTS, color: '#ff0000' };
    const { element, peer } = await mount(el => { el.dataLayers = [row]; });
    await load(element, peer); await element.whenIdle();
    const source = [...peer.sources.values()][0], layers = [...peer.layers.values()]; peer.repaints = 0;
    element.dataLayers = [{ ...row, color: '#0000ff' }]; await element.updateComplete; await element.whenIdle();
    expect(peer.repaints).to.equal(1);
    expect([...peer.sources.values()][0] === source).to.equal(true);
    expect([...peer.layers.values()].every((layer, index) => layer === layers[index])).to.equal(true);
    element.dataLayers = [{ ...row, color: '#0000ff' }]; await element.updateComplete; await element.whenIdle();
    expect(peer.repaints).to.equal(1);
  });
});
