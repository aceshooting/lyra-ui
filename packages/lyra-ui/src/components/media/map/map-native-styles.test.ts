import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { centerPixel, clickCanvas, color, geometry, localStyle, mount, overlays, peer, setupNativeMap } from '../../../../test/map-native-fixtures.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';
import type { LyraMapImage, LyraMapOverlays, LyraMapStyleSpecification } from './map.class.js';

describe('lr-map actual modular companion integration', function () {
  this.timeout(45000);
  const cleanup = setupNativeMap();
  afterEach(async () => {
    try { await resetMouse(); } finally { cleanup(); }
  });

  it('settles an unchanged native object diff without waiting for a style event', async () => {
    const { el } = await mount(element => { element.engine = 'maplibre'; element.overlays = {}; });
    const map = peer(el), layer = map.getLayer('plain-background');
    const initialCenter = { ...map.getCenter() }, initialZoom = map.getZoom();
    let nativeStyleEvents = 0;
    map.on('style.load', () => { nativeStyleEvents += 1; });
    // The connected native peer still supports synchronous diffs after this configuration write.
    el.engine = 'modular';
    el.mapStyle = localStyle();
    await el.whenStyleReady(); await el.whenIdle();
    expect(nativeStyleEvents).to.equal(0);
    expect(el.map === map).to.equal(true);
    expect(map.getLayer('plain-background') === layer).to.equal(true);
    expect({ ...map.getCenter() }).to.deep.equal(initialCenter);
    expect(map.getZoom()).to.equal(initialZoom);
    expect(el.styleLayers.map(entry => entry.id)).to.deep.equal(['plain-background']);
  });

  for (const engine of ['modular', 'maplibre'] as const) {
    it(`restores basemap ordering and paint after object style replacements in ${engine}`, async () => {
      const style = (id: string): LyraMapStyleSpecification => ({ version: 8, sources: {
        boundary: { type: 'geojson', data: { type: 'FeatureCollection', features: [
          { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[-10, 0], [10, 0]] } },
        ] } },
      }, layers: [
        { id: 'background', type: 'background', paint: { 'background-color': '#ffffff' } },
        { id, type: 'line', source: 'boundary', paint: { 'line-color': '#000000', 'line-width': 4 } },
        { id: 'cover', type: 'line', source: 'boundary', paint: { 'line-color': '#0000ff', 'line-width': 8 } },
      ] });
      const { el } = await mount(element => {
        element.engine = engine; element.mapStyle = style('boundary-country');
        element.styleOverrides = ['boundary-country', 'boundary_country_inner'].map(layerId => ({
          layerId, before: null, paint: { 'line-color': '#ff0000' },
        }));
      });
      const map = peer(el);
      expect(map.getStyle().layers.map(layer => layer.id)).to.deep.equal(['background', 'cover', 'local-fill', 'boundary-country']);
      const initialCenter = { ...map.getCenter() }, initialZoom = map.getZoom();
      let styleEvents = 0;
      el.addEventListener('lr-map-style-load', () => { styleEvents += 1; });
      el.mapStyle = el.mapStyle;
      await el.updateComplete; await el.whenStyleReady(); await el.whenIdle();
      expect(styleEvents, 'Reassigning the same style object stays idle').to.equal(0);
      // Engine changes are deferred to reconnect, including when a new style arrives with them.
      el.engine = engine === 'modular' ? 'maplibre' : 'modular';
      for (const id of ['boundary_country_inner', 'boundary_country_inner', 'boundary-country']) {
        el.mapStyle = style(id);
        await el.whenStyleReady(); await el.whenIdle();
        expect(el.map === map).to.equal(true);
        expect(map.getStyle().layers.map(layer => layer.id)).to.deep.equal(['background', 'cover', 'local-fill', id]);
        expect(Boolean(map.getSource('local-area'))).to.equal(true);
        expect({ ...map.getCenter() }).to.deep.equal(initialCenter);
        expect(map.getZoom()).to.equal(initialZoom);
        expect(map.getPaintProperty(id, 'line-color')).to.equal('#ff0000');
        expect(el.styleLayers.map(layer => layer.id)).to.deep.equal(['background', id, 'cover']);
      }
      expect(styleEvents).to.equal(3);
      el.styleOverrides = [];
      await el.updateComplete; await el.whenIdle();
      expect(map.getStyle().layers.map(layer => layer.id)).to.deep.equal(['background', 'boundary-country', 'cover', 'local-fill']);
      expect(map.getPaintProperty('boundary-country', 'line-color')).to.equal('#000000');
    });

    it(`rejects an invalid URL style and keeps the loaded map in ${engine}`, async () => {
      const { el } = await mount(element => { element.engine = engine; element.overlays = {}; });
      const map = peer(el);
      const originalError = console.error; const diagnostics: unknown[] = [];
      console.error = (...args: unknown[]) => {
        if (args[0] === 'lr-map:') { diagnostics.push(args[1]); return; }
        Reflect.apply(originalError, console, args);
      };
      const originalFetch = window.fetch;
      const url = new URL('/invalid-map-style.json', location.href).href;
      window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
        const requestedUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (requestedUrl === url) return Promise.resolve(new Response(JSON.stringify({ ...localStyle(), version: 99 }), {
          headers: { 'Content-Type': 'application/json' },
        }));
        return originalFetch.call(window, input, init);
      }) as typeof window.fetch;
      try {
        el.mapStyle = url; await el.updateComplete;
        expect(await el.whenStyleReady().then(() => false, () => true)).to.equal(true);
        await waitUntil(() => el.shadowRoot!.querySelector('[part="configuration-error"]') !== null, 'The failed style shows recoverable feedback');
        expect(diagnostics.length).to.be.greaterThan(0);
        expect(el.map === map, 'the loaded engine is kept').to.equal(true);
        expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
        el.mapStyle = localStyle();
        await el.whenStyleReady(); await el.whenIdle();
        expect(el.map === map).to.equal(true);
        expect(el.shadowRoot!.querySelector('[part="configuration-error"]') === null).to.equal(true);
      } finally { window.fetch = originalFetch; console.error = originalError; }
    });

    for (const supersession of ['replacement', 'successive replacements', 'reconnect'] as const) {
      const reconnect = supersession === 'reconnect';
      it(`cancels a pending URL style ${reconnect ? 'across reconnect' : `on ${supersession}`} in ${engine}`, async () => {
        const { el, wrapper } = await mount(element => { element.engine = engine; element.overlays = {}; });
        const originalFetch = window.fetch;
        const url = new URL('/obsolete-map-style.json', location.href).href;
        let requested = false;
        let respond!: (response: Response) => void;
        const response = new Promise<Response>(resolve => { respond = resolve; });
        window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
          const requestedUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
          if (requestedUrl === url) { requested = true; return response; }
          return originalFetch.call(window, input, init);
        }) as typeof window.fetch;
        try {
          el.mapStyle = url; await el.updateComplete;
          const abandoned = el.whenStyleReady().then(() => 'ready', (error: unknown) => (error as DOMException).name);
          await waitUntil(() => requested, 'The obsolete style was requested');
          if (reconnect) el.remove();
          el.mapStyle = { ...localStyle(), layers: [{ id: 'plain-background', type: 'background', paint: { 'background-color': '#ff0000' } }] };
          if (reconnect) { await Promise.resolve(); wrapper.append(el); }
          await el.updateComplete;
          if (supersession === 'successive replacements') {
            const intermediate = el.whenStyleReady().then(() => 'ready', (error: unknown) => (error as DOMException).name);
            const pending = !peer(el).isStyleLoaded();
            if (engine === 'maplibre') expect(pending, 'The intermediate inline style is still pending').to.equal(true);
            el.mapStyle = { ...localStyle(), layers: [{ id: 'plain-background', type: 'background', paint: { 'background-color': '#0000ff' } }] };
            await el.updateComplete;
            if (pending) expect(await intermediate).to.equal('AbortError');
          }
          await el.whenIdle();
          expect(await abandoned).to.equal('AbortError');
          const retained = el.map;
          let lateReady = 0;
          const onReady = () => { lateReady += 1; };
          el.addEventListener('lr-map-style-load', onReady);
          try {
            const obsolete = new Response(JSON.stringify(localStyle()), { headers: { 'Content-Type': 'application/json' } });
            respond(obsolete);
            await waitUntil(() => obsolete.bodyUsed, 'The obsolete response was consumed');
            await new Promise<void>(resolve => { setTimeout(resolve, 0); });
            expect(el.map === retained).to.equal(true);
            expect(peer(el).getPaintProperty('plain-background', 'background-color')).to.equal(supersession === 'successive replacements' ? '#0000ff' : '#ff0000');
            expect(lateReady).to.equal(0);
          } finally { el.removeEventListener('lr-map-style-load', onReady); }
        } finally {
          window.fetch = originalFetch;
          respond(new Response(JSON.stringify(localStyle()), { headers: { 'Content-Type': 'application/json' } }));
        }
      });
    }

    it(`waits for an unchanged URL style response before readiness in ${engine}`, async () => {
      const { el } = await mount(element => { element.engine = engine; element.overlays = {}; });
      const originalFetch = window.fetch;
      const url = new URL('/unchanged-map-style.json', location.href).href;
      let requested = false;
      let respond!: (response: Response) => void;
      const response = new Promise<Response>(resolve => { respond = resolve; });
      window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
        const requestedUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (requestedUrl === url) { requested = true; return response; }
        return originalFetch.call(window, input, init);
      }) as typeof window.fetch;
      let ready = false;
      try {
        el.mapStyle = url;
        await el.updateComplete;
        const settled = el.whenStyleReady().then(() => { ready = true; });
        await waitUntil(() => requested, 'The replacement style was requested');
        // Let already-queued readiness microtasks drain while the response is explicitly held.
        await new Promise<void>(resolve => { setTimeout(resolve, 0); });
        expect(ready, 'The previous style must not satisfy replacement readiness').to.equal(false);
        respond(new Response(JSON.stringify(localStyle()), { headers: { 'Content-Type': 'application/json' } }));
        await settled;
        await el.whenIdle();
        expect(peer(el).getStyle().layers.map(layer => layer.id)).to.deep.equal(['plain-background']);
      } finally {
        window.fetch = originalFetch;
        respond(new Response(JSON.stringify(localStyle()), { headers: { 'Content-Type': 'application/json' } }));
      }
    });

    it(`restores owned layers and overrides after a URL style commits in ${engine}`, async () => {
      const style = localStyle();
      const { el } = await mount(element => {
        element.engine = engine;
        element.styleOverrides = [{ layerId: 'plain-background', paint: { 'background-color': '#0000ff' } }];
        element.images = [{ id: 'retained-icon', width: 8, height: 8, pixelRatio: 1, source: { kind: 'svg',
          markup: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#ffffff"/></svg>' } } satisfies LyraMapImage];
      });
      const map = peer(el);
      const url = new URL('/replacement-map-style.json', location.href).href;
      const originalFetch = window.fetch;
      let requested = false;
      let respond!: (response: Response) => void;
      const response = new Promise<Response>(resolve => { respond = resolve; });
      window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
        const requestedUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (requestedUrl === url) { requested = true; return response; }
        return originalFetch.call(window, input, init);
      }) as typeof window.fetch;
      let committed = false;
      const loaded = () => { committed = true; };
      map.on('style.load', loaded);
      try {
        el.mapStyle = url;
        await el.updateComplete;
        await waitUntil(() => requested, 'The replacement style was requested');
        await new Promise<void>(resolve => { setTimeout(resolve, 0); });
        respond(new Response(JSON.stringify(style), { headers: { 'Content-Type': 'application/json' } }));
        await waitUntil(() => committed, 'The native URL style commits', { timeout: 5000 });
        let ready = false;
        const restored = el.whenStyleReady().then(() => { ready = true; });
        await waitUntil(() => ready, 'Owned resources reach style readiness after the native commit', { timeout: 5000 });
        await restored;
        await el.whenIdle();
        expect(el.map === map).to.equal(true);
        expect([map.getCenter().lng, map.getCenter().lat]).to.deep.equal([0, 0]);
        expect(map.getZoom()).to.equal(3);
        expect(map.hasImage('retained-icon')).to.equal(true);
        expect(map.getSource('local-area') !== undefined).to.equal(true);
        expect(map.getLayer('local-fill') !== undefined).to.equal(true);
        expect(map.getPaintProperty('plain-background', 'background-color')).to.equal('#0000ff');
        color(await centerPixel(el), [255, 0, 0, 255]);
        color(await centerPixel(el, 0.1, 0.1), [0, 0, 255, 255]);
      } finally {
        map.off('style.load', loaded);
        window.fetch = originalFetch;
        respond(new Response(JSON.stringify(style), { headers: { 'Content-Type': 'application/json' } }));
      }
    });
  }

  it('shows a paint-only ramp switch on an idle map without replacing its source or layer', async () => {
    const data = geometry(); Object.assign(data.features[0]!.properties, { value: 1 });
    const { el } = await mount(element => {
      element.overlays = {}; element.style.setProperty('--lr-map-choropleth-fill-opacity', '1');
      element.choropleth = { sourceId: 'metric', geojson: data as NonNullable<LyraMap['choropleth']>['geojson'], field: 'value', stops: [[0, '#ff0000'], [2, '#ff0000']] };
    });
    const map = peer(el), id = Object.keys(map.getStyle().sources)[0]!, source = map.getSource(id), layer = map.getLayer(`${id}-fill`);
    color(await centerPixel(el), [255, 0, 0, 255]);
    let painted: number[] | undefined;
    let renders = 0;
    let lastPixel: number[] | undefined;
    const samples: number[][] = [];
    const rendered = () => {
      const canvas = map.getCanvas(), gl = canvas.getContext('webgl2')!, rgba = new Uint8Array(4);
      gl.readPixels(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      const sample = Array.from(rgba); renders++; lastPixel = sample;
      if (samples.length < 8) samples.push(sample);
      if ([0, 0, 255, 255].every((value, index) => Math.abs(value - sample[index]!) < 25)) painted = sample;
    };
    map.on('render', rendered);
    try {
      el.choropleth = { ...el.choropleth!, stops: [[0, '#0000ff'], [2, '#0000ff']] }; await el.updateComplete;
      // Data-driven paint can reload worker tiles; observe its own frames without forcing one.
      try { await waitUntil(() => painted !== undefined, 'The changed ramp did not render', { timeout: 5000 }); }
      catch (error) { throw new Error(`The changed ramp did not render: frames=${renders}, firstPixels=${JSON.stringify(samples)}, lastPixel=${JSON.stringify(lastPixel)}`, { cause: error }); }
      color(painted!, [0, 0, 255, 255]); await el.whenIdle();
    } finally { map.off('render', rendered); }
    expect(map.getSource(id) === source).to.equal(true); expect(map.getLayer(`${id}-fill`) === layer).to.equal(true);
  });

  for (const engine of ['modular', 'maplibre'] as const) {
    it(`updates mutable owned-layer fields in place and preserves feature state in ${engine}`, async () => {
      const data = geometry();
      const target = { origin: 'overlay' as const, source: 'local-area', id: 7 };
      const initial: LyraMapOverlays = {
        sources: [{ id: 'local-area', source: { type: 'geojson', data } }],
        layers: [{ interactive: true, layer: {
          id: 'local-fill', type: 'fill', source: 'local-area', minzoom: 2, maxzoom: 6,
          filter: ['==', ['get', 'name'], 'Local area'], layout: { visibility: 'visible' },
          paint: { 'fill-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#0000ff', '#ff0000'], 'fill-opacity': 1 },
        } }],
      };
      const { el } = await mount(element => { element.engine = engine; element.overlays = initial; });
      const map = peer(el), source = map.getSource('local-area'), layer = map.getLayer('local-fill');
      expect(source !== undefined && layer !== undefined).to.equal(true);
      expect(el.setFeatureState(target, { selected: true })).to.equal(true); await el.whenIdle();
      color(await centerPixel(el), [0, 0, 255, 255]);

      el.overlays = { sources: initial.sources, layers: [{ interactive: true, layer: {
        id: 'local-fill', type: 'fill', source: 'local-area', minzoom: 1, maxzoom: 10,
        filter: ['has', 'name'],
        paint: { 'fill-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#00ff00', '#ff0000'] },
      } }] };
      await el.updateComplete; await el.whenIdle();
      expect(map.getSource('local-area') === source).to.equal(true);
      expect(map.getLayer('local-fill') === layer).to.equal(true);
      expect(el.getFeatureState(target)).to.deep.equal({ selected: true });
      const changed = map.getStyle().layers.find(row => row.id === 'local-fill') as {
        paint?: Record<string, unknown>; layout?: Record<string, unknown>; filter?: unknown; minzoom?: number; maxzoom?: number;
      };
      expect(changed.paint?.['fill-opacity'] === undefined || changed.paint?.['fill-opacity'] === null).to.equal(true);
      expect(changed.layout?.['visibility'] === undefined || changed.layout?.['visibility'] === null).to.equal(true);
      expect(changed.filter).to.deep.equal(['has', 'name']);
      expect(changed.minzoom).to.equal(1); expect(changed.maxzoom).to.equal(10);
      color(await centerPixel(el), [0, 255, 0, 255]);
      const clicked = oneEvent(el, 'lr-map-click'); await clickCanvas(el);
      const detail = (await clicked).detail;
      expect(detail.hit?.origin).to.equal('overlay'); expect(detail.sourceId).to.equal('local-area');

      el.overlays = { sources: initial.sources, layers: [{ interactive: true, layer: {
        id: 'local-fill', type: 'fill', source: 'local-area',
        paint: { 'fill-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#00ff00', '#ff0000'] },
      } }] };
      await el.updateComplete; await el.whenIdle();
      expect(map.getLayer('local-fill') === layer).to.equal(true);
      const reset = map.getStyle().layers.find(row => row.id === 'local-fill') as { filter?: unknown; minzoom?: number; maxzoom?: number };
      expect(reset.filter === undefined || reset.filter === null).to.equal(true);
      expect(reset.minzoom ?? 0).to.equal(0); expect(reset.maxzoom ?? 24).to.equal(24);
      expect(el.getFeatureState(target)).to.deep.equal({ selected: true });
    });
  }

  it('admits font-face maps through the full native validator on construction and style replacement', async () => {
    // No symbol layer requests these fonts; this exercises native style validation without a font service.
    const initial = { ...localStyle(), 'font-faces': { Demo: [{ url: '/unused-font.woff2', 'unicode-range': ['U+0-7F'] }] } };
    const el = await fixture<LyraMap>(html`<lr-map engine="maplibre" initialization="eager"
      style="display:block;inline-size:480px;block-size:360px" .mapStyle=${initial}></lr-map>`);
    await el.whenStyleReady(); await el.whenIdle();
    const map = peer(el);
    expect(map !== undefined).to.equal(true);
    expect((map.getStyle() as unknown as Record<string, unknown>)['font-faces']).to.deep.equal(initial['font-faces']);
    const replacement = { ...localStyle(), 'font-faces': { Other: 'unused-other-font.woff2' } };
    el.mapStyle = replacement;
    await el.updateComplete; await el.whenStyleReady(); await el.whenIdle();
    expect(el.map === map).to.equal(true);
    expect((map.getStyle() as unknown as Record<string, unknown>)['font-faces']).to.deep.equal(replacement['font-faces']);
  });

  it('paints theme-token overlay colors and repaints them after a real theme change', async () => {
    const { el, wrapper } = await mount(map => {
      map.style.setProperty('--native-overlay', 'rgb(0, 160, 0)');
      map.overlays = { ...overlays(), layers: [{ layer: { id: 'local-fill', type: 'fill', source: 'local-area', paint: { 'fill-color': 'var(--native-overlay)', 'fill-opacity': 1 } } }] };
    });
    color(await centerPixel(el), [0, 160, 0, 255]);
    wrapper.style.setProperty('--unused', '1'); el.style.setProperty('--native-overlay', 'oklch(0.45 0.3 264)');
    let lastPixel: number[] = [];
    try {
      await waitUntil(async () => { lastPixel = await centerPixel(el); return lastPixel[2]! > 150; }, 'theme change repaints the overlay');
    } catch (error) {
      throw new Error(`Theme repaint failed: ${JSON.stringify({ lastPixel,
        token: getComputedStyle(el).getPropertyValue('--native-overlay'), layer: peer(el).getStyle().layers.find(layer => layer.id === 'local-fill') })}`, { cause: error });
    }
  });

  it('selects real basemap layers by source and type for overrides and interaction, and lists the style', async () => {
    const basemap = () => ({ ...LYRA_MAP_EMPTY_STYLE, sources: { base: { type: 'geojson', data: geometry(3) } }, layers: [
      { id: 'plain-background', type: 'background', paint: { 'background-color': '#ffffff' } },
      { id: 'base-fill', type: 'fill', source: 'base', paint: { 'fill-color': '#ff0000' } },
      { id: 'base-outline', type: 'line', source: 'base', paint: { 'line-color': '#000000' } },
    ] });
    const { el } = await mount(map => {
      map.overlays = {}; map.mapStyle = basemap() as never;
      map.styleOverrides = [{ source: 'base', layerType: 'fill', paint: { 'fill-color': 'rgb(0, 0, 255)' } }];
      map.interactiveBasemapLayers = [{ source: 'base', layerType: 'fill' }];
    });
    expect(el.styleLayers.map(layer => layer.id)).to.deep.equal(['plain-background', 'base-fill', 'base-outline']);
    expect(el.styleLayers[1]).to.deep.equal({ id: 'base-fill', type: 'fill', source: 'base' });
    expect(el.styleSources).to.deep.equal([{ id: 'base', type: 'geojson' }]);
    color(await centerPixel(el), [0, 0, 255, 255]);
    const clicked = oneEvent(el, 'lr-map-click'); await clickCanvas(el);
    const hit = (await clicked).detail.hit!; expect(hit.origin).to.equal('basemap'); expect(hit.layerId).to.equal('base-fill');
    el.styleOverrides = []; await el.updateComplete; await el.whenIdle(); color(await centerPixel(el), [255, 0, 0, 255]);
  });

});
