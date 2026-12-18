import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { ControlMapEngine } from '../../../../test/map-control-engine.js';
import { MapDrawing, type LyraMapDrawingSnapshot } from './map-drawing.js';
import { loadMapDrawingRuntime } from './map-feature-loader.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';

class DrawingMap extends ControlMapEngine {
  override project(point: readonly [number, number]) { return { x: point[0] * 10 + 100, y: point[1] * 10 + 100 }; }
  unproject(point: readonly [number, number]) { return { lng: (point[0] - 100) / 10, lat: (point[1] - 100) / 10 }; }
}
const observerDescriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
const contextDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')!;
const originalContext = HTMLCanvasElement.prototype.getContext;

async function settle(element: LyraMap, peer: DrawingMap): Promise<void> {
  await element.updateComplete;
  peer.idle = true;
  peer.fire('idle');
  await element.whenIdle();
  await element.updateComplete;
}

async function mount(): Promise<{ element: LyraMap; peer: DrawingMap }> {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.engine = 'maplibre';
  element.initialization = 'eager';
  element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  element.controls = { attribution: false };
  element.style.cssText = 'inline-size:320px;block-size:320px';
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: DrawingMap });
  wrapper.append(element);
  await waitUntil(() => element.map !== undefined);
  await element.updateComplete;
  const peer = element.map as unknown as DrawingMap;
  peer.fire('load');
  await element.whenStyleReady();
  peer.canvas.style.cssText = 'width:100%;height:100%;display:block';
  element.shadowRoot!.querySelector('[part="container"]')!.append(peer.canvas);
  await settle(element, peer);
  return { element, peer };
}

function saved(...points: [number, number][]): LyraMapDrawingSnapshot {
  const drawing = new MapDrawing('line');
  for (const point of points) drawing.add(point);
  return drawing.complete().state;
}
const handles = (element: LyraMap): HTMLButtonElement[] => [...element.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="drawing-vertex"]')];

describe('lr-map drawing sessions that change while they are handled', () => {
  before(() => loadMapDrawingRuntime());
  beforeEach(() => {
    DrawingMap.initialReady = true;
    DrawingMap.prepare = undefined;
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, writable: true,
      value(this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        return id === 'webgl2' ? {} : originalContext.call(this, id as never, ...(rest as []));
      } });
  });
  afterEach(() => {
    fixtureCleanup();
    if (observerDescriptor) Object.defineProperty(window, 'IntersectionObserver', observerDescriptor);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', contextDescriptor);
  });

  it('refuses to edit a saved drawing over an armed mode and admits it once that mode is cancelled', async () => {
    const { element, peer } = await mount();
    element.drawMode = 'line';
    await settle(element, peer);
    expect(element.editDrawing(saved([0, 0], [5, 5]))).to.equal(false);
    expect(element.drawMode).to.equal('line');
    const cancelled: LyraMapDrawingSnapshot[] = [];
    element.addEventListener('lr-map-draw-cancel', event => { cancelled.push(event.detail); });
    expect(element.cancelDrawing()).to.equal(true);
    expect(cancelled.map(detail => [detail.mode, detail.vertices.length])).to.deep.equal([['line', 0]]);
    expect(element.editDrawing(saved([0, 0], [5, 5]))).to.equal(true);
  });

  it('rearms sticky drawing after a controller cancels during a map update', async () => {
    const { element, peer } = await mount();
    element.drawingSticky = true;
    element.drawMode = 'line';
    await settle(element, peer);
    const starts: LyraMapDrawingSnapshot[] = [];
    element.addEventListener('lr-map-draw-start', event => { starts.push(event.detail); });
    peer.fire('click', { point: { x: 100, y: 100 }, lngLat: { lng: 0, lat: 0 } });
    await settle(element, peer);

    const controller = {
      hostUpdate() {
        element.removeController(controller);
        expect(element.cancelDrawing()).to.equal(true);
        expect(peer.zoomGesture).to.equal(true);
      },
    };
    element.addController(controller);
    element.requestUpdate();
    await settle(element, peer);
    expect(peer.zoomGesture).to.equal(false);
    peer.fire('click', { point: { x: 120, y: 130 }, lngLat: { lng: 2, lat: 3 } });
    expect(starts.map(state => state.vertices)).to.deep.equal([[[0, 0]], [[2, 3]]]);
  });

  it('moves a vertex by keyboard only while the map accepts input', async () => {
    const { element, peer } = await mount();
    element.editDrawing(saved([0, 0], [5, 5]));
    await settle(element, peer);
    await waitUntil(() => handles(element).length === 2);
    let changes = 0;
    element.addEventListener('lr-map-draw-change', () => { changes += 1; });
    const press = (): void => { handles(element)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true })); };
    press();
    expect(changes).to.equal(1);
    element.inert = true;
    press();
    expect(changes).to.equal(1);
  });
});
