import { expect, fixtureCleanup, waitUntil } from '@open-wc/testing';
import type { Feature } from 'geojson';
import { installCameraPeerEnvironment } from '../../../../test/map-camera-peer.js';
import { choropleth, click, COLLECTION, layerWithSuffix, liveScriptedMap, loadStyle } from '../../../../test/map-scripted-engine.js';
import '../../lr-map.js';

describe('map live data and style workflows', () => {
  let restore: () => void;
  beforeEach(() => { restore = installCameraPeerEnvironment(); });
  afterEach(() => { fixtureCleanup(); restore(); });

  it('moves an existing choropleth to a free namespace when a newly requested no-data outline conflicts', async () => {
    const harness = await liveScriptedMap(el => {
      el.choropleth = choropleth();
      el.choroplethLegend = true;
    });
    const { el, engine } = harness;
    await loadStyle(harness);
    await el.whenStyleReady();
    const previous = layerWithSuffix(engine, '-fill');
    const previousSource = previous.source!;
    const occupied = previousSource + '-no-data-outline';
    engine.addLayer({ id: occupied, type: 'background', paint: { 'background-color': '#f0f0f0' } });
    const callerLayer = engine.getLayer(occupied);
    el.choropleth = choropleth({ noData: { color: '#ccc', strokeColor: '#222', strokeWidth: 3, label: 'No observations' } });
    await waitUntil(() => [...engine.layers.values()].some(layer => layer.type === 'line' && layer.id.endsWith('-no-data-outline')));
    const outline = [...engine.layers.values()].find(layer => layer.type === 'line' && layer.id.endsWith('-no-data-outline'))!;
    expect(outline.source).not.to.equal(previousSource);
    expect(engine.getSource(previousSource) === undefined).to.equal(true);
    expect(engine.getLayer(previous.id) === undefined).to.equal(true);
    expect(engine.getLayer(occupied) === callerLayer).to.equal(true);
    expect(engine.getLayer(outline.source + '-fill')?.source).to.equal(outline.source);
    expect(el.shadowRoot!.textContent).to.include('No observations');
    el.choropleth = undefined;
    await waitUntil(() => engine.getSource(outline.source!) === undefined);
    expect(engine.getLayer(occupied) === callerLayer).to.equal(true);
  });

  it('admits a cluster page only after its replacement source projection is applied', async () => {
    const initial = { sourceId: 'stops', geojson: COLLECTION, cluster: {} };
    const harness = await liveScriptedMap(el => { el.dataLayers = [initial]; });
    const { el, engine } = harness;
    await loadStyle(harness);
    await el.whenStyleReady();
    const source = engine.getSource(layerWithSuffix(engine, '-cluster').source!)!;
    const old = { ...COLLECTION.features[0]!, id: 'old' } as Feature;
    const updated = { ...COLLECTION.features[0]!, id: 'new' } as Feature;
    source.leaves = [old];
    expect((await el.getClusterLeaves('stops', 3))[0]?.id).to.equal('old');
    el.dataLayers = [{ ...initial, geojson: { type: 'FeatureCollection', features: [updated] } }];
    const precommit = el.getClusterLeaves('stops', 3);
    expect(await precommit).to.deep.equal([]);
    expect(source.leafRequests).to.have.length(1);
    await el.updateComplete;
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    source.leaves = [updated];
    expect((await el.getClusterLeaves('stops', 4))[0]?.id).to.equal('new');
    const clicked: string[] = [];
    el.addEventListener('lr-map-click', event => { if (event.detail.sourceId) clicked.push(event.detail.sourceId); });
    engine.hits = [{ ...updated, layer: { id: layerWithSuffix(engine, '-cluster').id }, properties: { cluster: true, cluster_id: 4 } }];
    click(engine);
    expect(clicked).to.deep.equal(['stops']);
  });

  it('publishes the style with the data view chosen by the application during map load', async () => {
    const harness = await liveScriptedMap(el => { el.dataLayers = [{ sourceId: 'stops', geojson: COLLECTION }]; });
    const { el, engine } = harness;
    const snapshots: string[][] = [];
    const installed = () => [...engine.layers.values()].map(layer => layer.type).sort();
    el.addEventListener('lr-map-load', () => {
      snapshots.push(installed());
      el.dataLayers = [{ sourceId: 'density', geojson: COLLECTION, kind: 'heatmap' }];
    }, { once: true });
    el.addEventListener('lr-map-style-load', () => { snapshots.push(installed()); });
    await loadStyle(harness);
    await el.whenStyleReady();
    expect(snapshots).to.deep.equal([['circle', 'fill', 'line'], ['heatmap']]);
    expect(engine.sources.size).to.equal(1);
    expect(engine.getSource(layerWithSuffix(engine, '-heatmap').source!)?.spec['data']).to.deep.equal(COLLECTION);
  });
});
