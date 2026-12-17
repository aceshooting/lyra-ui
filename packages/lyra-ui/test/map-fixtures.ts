import { oneEvent } from '@open-wc/testing';
import { LyraMap as LyraMapElement, type LyraMapInstance, type LyraMapStyleSpecification } from '../src/components/lr-map.js';
import { fixture, html } from '@open-wc/testing';

export interface TestMapSource {
  setData?(data: unknown): unknown;
}

export interface TestMapInstance extends LyraMapInstance {
  addSource(id: string, source: unknown): unknown;
  fire(type: string, event?: unknown): unknown;
  getLayer(id: string): unknown;
  getPaintProperty(layerId: string, property: string): unknown;
  getSource(id: string): TestMapSource | undefined;
  isStyleLoaded(): boolean;
  queryRenderedFeatures(...args: unknown[]): unknown[];
  removeLayer(id: string): unknown;
  setStyle(style: unknown): unknown;
}

export interface LyraMap extends LyraMapElement {
  readonly map: TestMapInstance | undefined;
}

export type CanvasGetContextStub = (
  this: HTMLCanvasElement,
  contextId: string,
  ...rest: unknown[]
) => unknown;

export function setCanvasGetContext(
  prototype: HTMLCanvasElement,
  implementation: CanvasGetContextStub,
): void {
  Object.defineProperty(prototype, 'getContext', {
    configurable: true,
    writable: true,
    value: implementation,
  });
}

export const LOCAL_STYLE = {
  version: 8,
  sources: {
    demo: {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    },
  },
  layers: [{ id: 'demo', type: 'fill', source: 'demo' }],
} satisfies LyraMapStyleSpecification;

export function dataLayerResourceId(el: LyraMap, publicSourceId: string): string {
  return (
    el as unknown as { _appliedDataLayerIds: Map<string, string> }
  )._appliedDataLayerIds.get(publicSourceId) ?? '';
}

export function choroplethResourceId(el: LyraMap): string {
  return (el as unknown as { _appliedChoroplethSourceId?: string })._appliedChoroplethSourceId ?? '';
}

export async function waitUntilMapLoaded(el: LyraMap): Promise<void> {
  const internal = el as unknown as { _styleLoaded: boolean };
  if (!internal._styleLoaded) await oneEvent(el, 'lr-map-load');
  if (!el.map || !internal._styleLoaded) {
    throw new Error('map load handshake completed without a map');
  }
}

export function choropleth(sourceId: string, stops: [number, string][]) {
  return {
    sourceId,
    field: 'value',
    stops,
    geojson: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 1,
          properties: { value: 5 },
          geometry: { type: 'Point', coordinates: [0, 0] },
        },
      ],
    },
  } as unknown as import('../src/components/lr-map.js').LyraMapChoroplethLayer;
}

/** Connects a map without allowing its optional peer to construct a real WebGL map. */
export async function connectedMapWithoutMaplibre(style = ''): Promise<{ wrapper: HTMLElement; el: LyraMap }> {
  const wrapper = (await fixture(html`<div data-lr-theme-scope style=${style}></div>`)) as HTMLElement;
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => new Promise(() => {});
  wrapper.append(el);
  await el.updateComplete;
  return { wrapper, el };
}

export const CATEGORY_LEGEND = [
  { color: '#f00', label: 'Home', pattern: 'solid' as const, value: 'home' },
  { color: '#00f', label: 'Work', pattern: 'dots' as const, value: 'work' },
];

export function legendToggles(el: LyraMap): HTMLButtonElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="legend-toggle"]')];
}

export async function interactiveLegendMap(
  legend: LyraMap['legend'] = CATEGORY_LEGEND,
  hidden?: readonly string[],
): Promise<LyraMap> {
  const el = (await fixture(html`<lr-map engine="maplibre" legend-interactive></lr-map>`)) as LyraMap;
  el.legend = legend;
  if (hidden) el.hiddenCategories = hidden;
  await el.updateComplete;
  return el;
}
