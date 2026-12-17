import {
  createMapModule,
  createMapModuleDemo,
  createMapModulePublisher,
} from '../../test/map-module-composition.js';
import type { StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import type {
  LyraMap,
  LyraMapCanvasDataLayer,
  LyraMapInteractionDetail,
  LyraMapPointerDetail,
} from '../../src/components/lr-map.js';
import { LYRA_MAP_EMPTY_STYLE as emptyStyle } from '../../src/components/lr-map.js';
import { storyColor } from '../../../../.storybook/theme-contract.js';
import { offlineStyle } from './basemaps.js';

export const sprites = () => {
  const shape = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="${fill}"/></svg>`;
  const catalog = Array.from({ length: 96 }, (_, index) => ({ id: `poi-${index}`, width: 24, height: 24, pixelRatio: 1,
    source: { kind: 'svg' as const, markup: shape(index % 2 ? storyColor('success') : storyColor('warning')) } }));
  const points = Array.from({ length: 12 }, (_, index) => ({ type: 'Feature' as const, id: index,
    properties: { icon: index < 6 ? `poi-${index * 16}` : `station-${index}` },
    geometry: { type: 'Point' as const, coordinates: [(index % 6) * 4 - 10, index < 6 ? 3 : -3] } }));
  return html`
      <p>The top row uses the 96-image catalog; the bottom row is supplied on demand as SDF icons.</p>
      <lr-map label="Sprite catalog and lazy icons" center="[0, 0]" zoom="4" style="block-size: 20rem"
        .mapStyle=${emptyStyle} .images=${catalog}
        .imageProvider=${(id: string) => id.startsWith('station-')
          ? { id, width: 32, height: 32, pixelRatio: 1, sdf: true, source: { kind: 'svg', markup: shape(storyColor('text')) } }
          : undefined}
        .overlays=${{
          sources: [{ id: 'places', source: { type: 'geojson', data: { type: 'FeatureCollection', features: points } } }],
          layers: [{ interactive: true, layer: { id: 'places-icon', type: 'symbol', source: 'places',
            layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true },
            paint: { 'icon-color': storyColor('brand') } } }],
        }}
      ></lr-map>
    `;
};

function canvasLayer(sourceId: string, category: string, width: number): LyraMapCanvasDataLayer {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d')!;
  context.fillStyle = storyColor('brand');
  context.fillRect(0, 0, width, canvas.height);
  return {
    kind: 'canvas', sourceId, canvas, animate: false,
    coordinates: [[-5, 5], [5, 5], [5, -5], [-5, -5]],
    interactive: true, category, priority: 1,
  };
}

export const canvasFootprint = () => {
  const layer = canvasLayer('local-heat', 'heat', 32);
  let map: LyraMap | undefined;
  let status: HTMLElement | undefined;
  return html`
      <p>The full four-corner footprint is clickable, including its transparent half.</p>
      <lr-button @click=${() => { if (map) map.hiddenCategories = map.hiddenCategories.length ? [] : ['heat']; }}>Toggle category</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Canvas footprint interaction" center="[0, 0]" zoom="3" style="block-size: 22rem"
        .mapStyle=${emptyStyle} .dataLayers=${[layer]}
        .legend=${[{ value: 'heat', label: 'Heat footprint', color: storyColor('brand'), pattern: 'solid' }]}
        @lr-map-click=${(event: CustomEvent<{ sourceId?: string }>) => {
          if (status) status.textContent = event.detail.sourceId ?? 'Map background';
        }}
      ></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Click the footprint or the surrounding map.</p>
    `;
};

export const readiness = () => {
  let status: HTMLElement | undefined;
  return html`
      <p>Owned native resources survive style replacement; overrides style the base layer.</p>
      <lr-map label="Owned native resources" initialization="eager" style="block-size: 22rem"
        .mapStyle=${{ version: 8, sources: {}, layers: [{ id: 'background', type: 'background' }] }}
        .overlays=${{
          sources: [{ id: 'local-shape', source: { type: 'geojson', data: {
            type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[-5, 0], [5, 0]] },
          } } }],
          layers: [{ layer: { id: 'local-line', type: 'line', source: 'local-shape',
            paint: { 'line-color': storyColor('brand'), 'line-width': 4 } }, interactive: true }],
        }}
        .images=${[{ id: 'local-icon', source: { kind: 'svg', markup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="currentColor"/></svg>' }, width: 32, height: 32, pixelRatio: 1 }]}
        .styleOverrides=${[{ layerId: 'background', paint: { 'background-color': storyColor('brand') } }]}
        @lr-map-style-load=${async (event: Event) => {
          try { await (event.currentTarget as LyraMap).whenIdle(); if (status) status.textContent = 'Current resources are idle'; }
          catch { if (status) status.textContent = 'Readiness was interrupted'; }
        }}
      ></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Waiting for style readiness</p>
    `;
};

export const pickingAndFeatureState: NonNullable<StoryObj['render']> = args => {
  let map: LyraMap | undefined;
  let status: HTMLElement | undefined;
  return html`
      <lr-button @click=${() => { if (map) map.pickMode = !map.pickMode; }}>Toggle coordinate picking</lr-button>
      <lr-button @click=${() => {
        const accepted = map?.setFeatureState({ origin: 'data-layer', source: 'site', id: 1 }, { selected: true });
        if (status) status.textContent = accepted ? JSON.stringify(map?.getFeatureState({ source: 'site', id: 1 })) : 'State was not admitted';
      }}>Set and read feature state</lr-button>
      <lr-button @click=${() => map?.removeFeatureState({ source: 'site', id: 1 })}>Clear feature state</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Picking and feature state" style="block-size: 22rem" .mapStyle=${emptyStyle}
        .controls=${{ navigation: true, scale: true, geolocate: false, attribution: true }}
        .hash=${false} .interactiveBasemapLayers=${[]}
        .dataLayers=${[{ sourceId: 'site', interactive: true, priority: 2, geojson: {
          type: 'FeatureCollection', features: [{ type: 'Feature', id: 1, properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } }],
        } }]}
        @lr-map-pick-cancel-request=${(event: Event) => { if (!args['allowPickCancellation']) event.preventDefault(); }}
        @lr-map-pick-cancel=${() => { if (status) status.textContent = 'Coordinate picking canceled.'; }}
        @lr-map-pick=${(event: CustomEvent) => { if (status) status.textContent = JSON.stringify(event.detail); }}
        @lr-map-contextmenu=${(event: CustomEvent) => { if (status) status.textContent = JSON.stringify(event.detail); }}
      ></lr-map>
      <p>Hash synchronization is disabled in this embedded demo. Set a distinct string key to enroll a map.</p>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Pick a coordinate or open the map context menu.</p>
    `;
};

export const imageExport = () => {
  let map: LyraMap | undefined;
  let status: HTMLElement | undefined;
  return html`
      <p>The first map constructs when visible; the others request idle and eager construction.</p>
      <lr-button @click=${async () => {
        if (!map) return;
        try {
          const blob = await map.exportImage({ type: 'image/png', attribution: true });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a'); link.href = url; link.download = 'map.png'; link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          if (status) status.textContent = 'PNG exported with attribution';
        } catch { if (status) status.textContent = 'Image export unavailable'; }
      }}>Download PNG with attribution</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Visible initialization and image export" initialization="visible"
        style="block-size: 18rem" .mapStyle=${offlineStyle}></lr-map>
      <lr-map label="Idle initialization" initialization="idle" style="block-size: 12rem" .mapStyle=${emptyStyle}></lr-map>
      <lr-map label="Eager initialization" initialization="eager" style="block-size: 12rem" .mapStyle=${emptyStyle}></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>The export includes the native frame; DOM overlays are excluded.</p>
    `;
};

export const canvasZoom = () => {
  const layer: LyraMapCanvasDataLayer = {
    ...canvasLayer('local-canvas', 'canvas', 64), minZoom: 0, maxZoom: 12, opacity: 0.5,
  };
  return html`
      <p>The local canvas source has explicit zoom limits, opacity and category identity.</p>
      <lr-map label="Local canvas source options" style="block-size: 22rem" zoom="3"
        .mapStyle=${emptyStyle} .dataLayers=${[layer]}></lr-map>
    `;
};

/** A local "basemap" whose layers the selectors below address by source and type. */
const selectorBasemap = () => ({
  version: 8,
  sources: { places: { type: 'geojson', data: { type: 'FeatureCollection', features: [
    { type: 'Feature', id: 1, properties: { name: 'North square' }, geometry: { type: 'Polygon', coordinates: [[[-8, 2], [-2, 2], [-2, 8], [-8, 8], [-8, 2]]] } },
    { type: 'Feature', id: 2, properties: { name: 'South square' }, geometry: { type: 'Polygon', coordinates: [[[2, -8], [8, -8], [8, -2], [2, -2], [2, -8]]] } },
  ] } } },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': storyColor('surface') } },
    { id: 'places-fill', type: 'fill', source: 'places', paint: { 'fill-color': storyColor('quiet') } },
    { id: 'places-outline', type: 'line', source: 'places', paint: { 'line-color': storyColor('text') } },
  ],
});

export const keyboard = () => {
  let status: HTMLElement | undefined;
  return html`
      <lr-map label="Map with keyboard activation" keyboard-activation style="block-size: 18rem" .mapStyle=${selectorBasemap()}
        .interactiveBasemapLayers=${[{ layerId: 'places-fill' }]} center="[0, 0]" zoom="2"
        @lr-map-click=${(event: CustomEvent<{ readonly hit?: { readonly properties: Record<string, unknown> }; readonly trigger?: 'keyboard' }>) => {
          const map = event.currentTarget as LyraMap;
          const box = map.getVisibleBounds({ padded: false });
          const name = event.detail.hit?.properties['name'];
          if (status) status.textContent = `${typeof name === 'string' ? name : 'No feature'}${event.detail.trigger === 'keyboard' ? ' (keyboard)' : ''}` +
            (box ? `, viewport ${box[0][0].toFixed(1)} to ${box[1][0].toFixed(1)}` : '');
        }}></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Nothing activated yet.</p>
    `;
};

export const overlayPaint = () => {
  let wrapper: HTMLElement | undefined;
  return html`
      <lr-button @click=${() => { wrapper?.style.setProperty('--story-overlay', wrapper.style.getPropertyValue('--story-overlay') ? '' : 'oklch(0.6 0.2 30)'); }}>
        Toggle the overlay token</lr-button>
      <div ${ref(node => { wrapper = node as HTMLElement | undefined; })}>
        <lr-map label="Theme tokens in overlay paint" style="block-size: 20rem" zoom="3" .mapStyle=${selectorBasemap()}
          .overlays=${{ layers: [{ layer: { id: 'places-highlight', type: 'line', source: 'places',
            paint: { 'line-color': 'var(--story-overlay, var(--lr-color-brand))', 'line-width': 5 } } }] }}></lr-map>
      </div>
      <p>The highlight layer reads the basemap's own <code>places</code> source; its color is a token that follows the theme.</p>
    `;
};

export const selectors = () => {
  let map: LyraMap | undefined;
  let catalog: HTMLElement | undefined;
  let pointer: HTMLElement | undefined;
  let hover: HTMLElement | undefined;
  return html`
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })} label="Basemap selectors" style="block-size: 20rem" zoom="3"
        .mapStyle=${selectorBasemap()}
        .styleOverrides=${[{ source: 'places', layerType: 'fill', paint: { 'fill-color': 'var(--lr-color-brand)' } }]}
        .interactiveBasemapLayers=${[{ source: 'places', layerType: 'fill' }]}
        @lr-map-style-load=${() => { if (catalog && map) catalog.textContent = map.styleLayers.map(layer => `${layer.id} (${layer.type})`).join(', '); }}
        @lr-map-pointer-move=${(event: CustomEvent<LyraMapPointerDetail>) => {
          if (pointer) pointer.textContent = event.detail.lngLat.map(value => value.toFixed(3)).join(', ');
        }}
        @lr-map-pointer-leave=${() => { if (pointer) pointer.textContent = 'Outside the map'; }}
        @lr-map-feature-enter=${(event: CustomEvent<LyraMapInteractionDetail>) => {
          if (hover) hover.textContent = `${String(event.detail.feature?.properties?.['name'])}: ${event.detail.feature?.geometry?.type ?? 'no geometry'}`;
        }}
        @lr-map-feature-leave=${() => { if (hover) hover.textContent = 'No feature'; }}
      ></lr-map>
      <p>Style layers: <span ${ref(node => { catalog = node as HTMLElement | undefined; })}>loading</span></p>
      <p>Pointer: <span ${ref(node => { pointer = node as HTMLElement | undefined; })}>Outside the map</span></p>
      <p>Hovered feature: <span ${ref(node => { hover = node as HTMLElement | undefined; })}>No feature</span></p>
    `;
};

export const canvasRedraw = () => {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d')!;
  let map: LyraMap | undefined, revision = 0;
  const draw = () => { context.fillStyle = storyColor(revision % 2 ? 'danger' : 'brand'); context.fillRect(0, 0, 64, 64); };
  draw();
  const rows = () => [{ kind: 'canvas' as const, sourceId: 'drawing', canvas, animate: false, redrawRevision: revision,
    coordinates: [[-12, 6], [-2, 6], [-2, -6], [-12, -6]] as const },
    { kind: 'image' as const, sourceId: 'snapshot', url: canvas.toDataURL('image/png'),
      coordinates: [[2, 6], [12, 6], [12, -6], [2, -6]] as const }];
  return html`
      <p>Redraw the canvas and update its image snapshot.</p>
      <button type="button" @click=${() => { revision++; draw(); if (map) map.dataLayers = rows(); }}>Change colors</button>
      <lr-map label="Canvas drawing and image snapshot" style="block-size:22rem" zoom="3"
        ${ref(node => { map = node as LyraMap | undefined; })}
        .mapStyle=${emptyStyle} .dataLayers=${rows()}></lr-map>
    `;
};

export const modules = () => {
  let map: LyraMap | undefined, status: HTMLElement | undefined;
  let modules = createMapModuleDemo(storyColor('brand'));
  const publish = createMapModulePublisher(value => { if (map) map.overlays = value; });
  return html`
      <p>Eight city layers. Click an area to highlight it; change the roads or remove alerts independently.</p>
      <lr-button @click=${() => {
        modules = Object.freeze({ ...modules, roads: createMapModule('roads', modules.roads!.sources[0]!.source['data'] as object, storyColor('warning')) });
        publish(modules);
      }}>Change roads</lr-button>
      <lr-button @click=${() => {
        const { alerts: _removed, ...remaining } = modules; modules = Object.freeze(remaining); publish(modules);
      }}>Remove alerts</lr-button>
      <lr-button @click=${() => {
        if (map) map.mapStyle = { ...emptyStyle };
      }}>Reload base style</lr-button>
      <lr-button @click=${() => {
        try { publish({ ...modules, selection: modules.districts }); }
        catch { if (status) status.textContent = 'Duplicate layer rejected. The city layers are unchanged.'; }
      }}>Try conflicting module</lr-button>
      <lr-map ${ref(node => {
        map = node as LyraMap | undefined;
        if (map) publish(modules);
      })} label="Independent city layers" center="[0, 0]" zoom="4" style="block-size: 24rem"
        .mapStyle=${emptyStyle}
        @lr-map-click=${(event: CustomEvent<{ sourceId?: string; hit?: { origin: string; id?: string | number } }>) => {
          const { sourceId, hit } = event.detail;
          if (map && hit?.origin === 'overlay' && sourceId && hit.id !== undefined) {
            map.setFeatureState({ origin: 'overlay', source: sourceId, id: hit.id }, { color: storyColor('danger') });
            if (status) status.textContent = `Selected ${sourceId}`;
          }
        }}></lr-map>
      <p role="status" ${ref(node => { status = node as HTMLElement | undefined; })}>Click a city area.</p>
    `;
};

export const typedVectorStyle = () => html`
    <p>Vector country polygons use a typed fill style. This example loads public demonstration tiles.</p>
    <lr-map label="Typed vector polygons" center="[0, 20]" zoom="1" style="block-size: 24rem"
      .mapStyle=${emptyStyle}
      .dataLayers=${[{
        kind: 'vector', sourceId: 'countries', source: { url: 'https://demotiles.maplibre.org/tiles/tiles.json' },
        sourceLayer: 'countries', render: 'fill', opacity: 0.7,
        paint: { 'fill-color': storyColor('brand'), 'fill-outline-color': storyColor('border') },
        filter: ['has', 'name'],
      }]}>
    </lr-map>
  `;

export const basemapPlacement = () => {
  let map: LyraMap | undefined;
  let raised = false;
  const shape = { type: 'Feature', properties: {}, geometry: { type: 'Polygon',
    coordinates: [[[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]]] } };
  return html`
      <p>Raise the existing boundary above the fill, then restore its original placement.</p>
      <lr-button @click=${() => {
        raised = !raised;
        if (map) map.styleOverrides = raised ? [{ layerId: 'boundary', before: null }] : [];
      }}>Toggle boundary placement</lr-button>
      <lr-map ${ref(node => { map = node as LyraMap | undefined; })}
        label="Basemap boundary placement" center="[0, 0]" zoom="3" style="block-size: 22rem"
        .mapStyle=${{ version: 8, sources: { shape: { type: 'geojson', data: shape } }, layers: [
          { id: 'background', type: 'background', paint: { 'background-color': storyColor('surface') } },
          { id: 'boundary', type: 'line', source: 'shape', paint: { 'line-color': storyColor('danger'), 'line-width': 8 } },
          { id: 'area', type: 'fill', source: 'shape', paint: { 'fill-color': storyColor('brand') } },
        ] }}
      ></lr-map>
    `;
};

export const fullBleedCanvas = () => html`
    <style>
      .canvas-extent-demo { position: relative; isolation: isolate; inline-size: 100%; block-size: 26rem; overflow: hidden; }
      .canvas-extent-demo > lr-map { position: absolute; inset: 4rem 1rem 1rem 6rem; width: auto; height: auto; }
      .canvas-extent-header, .canvas-extent-rail {
        position: absolute; z-index: 2; display: grid; place-items: center;
        color: var(--lr-color-text); background: color-mix(in srgb, var(--lr-color-surface) 75%, transparent);
        backdrop-filter: blur(var(--lr-space-s)); border: var(--lr-border-width-thin) solid var(--lr-color-border);
      }
      .canvas-extent-header { inset: 0 0 auto; block-size: 3rem; }
      .canvas-extent-rail { inset: 3rem auto 0 0; inline-size: 5rem; }
    </style>
    <section class="canvas-extent-demo" aria-label="Map behind application chrome">
      <lr-map label="Full bleed map" .mapStyle=${offlineStyle} .center=${[6.13, 49.61]} .zoom=${5}
        ${ref(node => { if (node instanceof HTMLElement) (node as LyraMap).canvasTarget = node.parentElement ?? undefined; })}>
        <span slot="legend">The legend and controls stay inside the usable map region.</span>
      </lr-map>
      <header class="canvas-extent-header">Area overview</header>
      <aside class="canvas-extent-rail" aria-label="Map context">Places</aside>
    </section>
  `;
