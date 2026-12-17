import { oneEvent } from '@open-wc/testing';
import { LyraMap as LyraMapElement, type LyraMapInstance, type LyraMapStyleSpecification } from '../src/components/lr-map.js';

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
