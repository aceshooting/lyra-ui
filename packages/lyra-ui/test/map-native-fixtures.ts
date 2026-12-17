import { getWorkerUrl, setWorkerUrl } from '@aceshooting/lyra-map';
import { expect, fixture, fixtureCleanup, html, oneEvent } from '@open-wc/testing';
import { sendMouse } from './wtr-mouse.js';
import { requireWebgl2 } from './webgl2.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap, type LyraMapInstance, type LyraMapOverlays } from '../src/components/lr-map.js';
import {
  loadMapControlRuntime, loadMapDrawingRuntime, loadMapFeatureStateRuntime, loadMapHashRuntime, loadMapOwnedFeatureRuntime,
} from '../src/components/media/map/map-feature-loader.js';

/** Register native setup and return the cleanup to run after releasing the pointer. */
export function setupNativeMap(): () => void {
  let previousWorkerUrl: string;
  // These cases need a real WebGL2 context; a browser without one shows the map's fallback instead.
  before(requireWebgl2);
  // Exercises the steady state after the on-demand runtime has loaded; map-lazy-runtimes.test.ts covers the loading itself.
  before(() => Promise.all([loadMapDrawingRuntime(), loadMapFeatureStateRuntime(), loadMapHashRuntime(), loadMapOwnedFeatureRuntime(), loadMapControlRuntime()]));
  beforeEach(() => {
    previousWorkerUrl = getWorkerUrl();
    setWorkerUrl(new URL('/__lyra-map-worker__/worker.mjs', location.origin).href);
  });
  return () => {
    try { fixtureCleanup(); } finally { setWorkerUrl(previousWorkerUrl); }
  };
}

/** Only real native methods, reached through the documented map getter. */
interface NativeMap extends LyraMapInstance {
  on(type: string, callback: () => void): this;
  off(type: string, callback: () => void): this;
  triggerRepaint(): void;
  getSource(id: string): unknown;
  getStyle(): { sources: Record<string, unknown>; layers: { id: string }[] };
  getLayer(id: string): unknown;
  getPaintProperty(id: string, property: string): unknown;
  isStyleLoaded(): boolean;
  hasImage(id: string): boolean;
  project(coordinates: [number, number]): { x: number; y: number };
  queryRenderedFeatures(point: { x: number; y: number }, options: { layers: string[] }): { layer: { id: string } }[];
  doubleClickZoom: { isEnabled(): boolean };
  dragPan: { isEnabled(): boolean };
}
export const localStyle = () => ({ ...LYRA_MAP_EMPTY_STYLE, layers: [{ id: 'plain-background', type: 'background', paint: { 'background-color': '#ffffff' } }] });
export function geometry(id: number | string = 7) {
  return { type: 'FeatureCollection', features: [{ type: 'Feature', id, properties: { name: 'Local area' },
    geometry: { type: 'Polygon', coordinates: [[[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]]] } }] };
}
export function overlays(data = geometry()): LyraMapOverlays {
  return { sources: [{ id: 'local-area', source: { type: 'geojson', data, attribution: 'Local test geometry' } }], layers: [
    { interactive: true, layer: { id: 'local-fill', type: 'fill', source: 'local-area', paint: {
      'fill-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#0000ff', '#ff0000'], 'fill-opacity': 1,
    } } },
  ] };
}

export async function mount(configure: (el: LyraMap, wrapper: HTMLElement) => void = () => {}): Promise<{ el: LyraMap; wrapper: HTMLDivElement; outside: HTMLButtonElement }> {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size:480px;position:relative"><button type="button">Outside map</button></div>`);
  const outside = wrapper.querySelector('button')!;
  const el = document.createElement('lr-map') as LyraMap;
  el.style.cssText = 'inline-size:480px;block-size:360px'; el.engine = 'modular';
  el.mapStyle = localStyle(); el.center = [0, 0]; el.zoom = 3; el.overlays = overlays();
  configure(el, wrapper);
  const loaded = oneEvent(el, 'lr-map-load'); wrapper.append(el); await loaded;
  await el.updateComplete; await el.whenIdle();
  expect(el.map !== undefined).to.equal(true);
  expect(el.map!.getCanvas().getContext('webgl2') !== null).to.equal(true);
  return { el, wrapper, outside };
}
export const peer = (el: LyraMap): NativeMap => el.map as NativeMap;
export async function clickCanvas(el: LyraMap, x = 0.5, y = 0.5): Promise<void> {
  const box = peer(el).getCanvas().getBoundingClientRect();
  await sendMouse({ type: 'click', position: [Math.round(box.left + box.width * x), Math.round(box.top + box.height * y)] });
}

/** Read synchronously inside an actual fresh render event; no retained drawing buffer needed. */
export async function centerPixel(el: LyraMap, x = 0.5, y = 0.5): Promise<number[]> {
  await el.whenIdle(); const map = peer(el), canvas = map.getCanvas();
  return new Promise(resolve => {
    const rendered = () => {
      map.off('render', rendered);
      const gl = canvas.getContext('webgl2')!, rgba = new Uint8Array(4);
      gl.readPixels(Math.floor(canvas.width * x), Math.floor(canvas.height * (1 - y)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      resolve(Array.from(rgba));
    };
    map.on('render', rendered); map.triggerRepaint();
  });
}
export function color(actual: readonly number[], expected: readonly number[]): void {
  expect(expected.every((value, i) => Math.abs(value - actual[i]!) < 25)).to.equal(true);
}
