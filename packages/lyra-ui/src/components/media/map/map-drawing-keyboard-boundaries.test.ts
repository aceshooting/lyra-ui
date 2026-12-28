import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import {
  ControlMapEngine,
  FakeAttributionControl as AttributionControl,
  installMapTestEnv,
} from '../../../../test/map-test-harness.js';
import { MapDrawing, type LyraMapDrawingSnapshot } from './map-drawing.js';
import { loadMapDrawingRuntime } from './map-feature-loader.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';

class DrawingMap extends ControlMapEngine {
  offsetX = 0;
  override project(point: readonly [number, number]) {
    this.beforeProject?.();
    return { x: point[0] * 10 + 100 + this.offsetX, y: point[1] * 10 + 100 };
  }
  unproject(point: readonly [number, number]) {
    return { lng: (point[0] - 100 - this.offsetX) / 10, lat: (point[1] - 100) / 10 };
  }
}

let restoreEnv: (() => void) | undefined;

async function settle(element: LyraMap, peer: DrawingMap) {
  await element.updateComplete;
  peer.idle = true; peer.fire('idle');
  await element.whenIdle(); await element.updateComplete;
}

async function mount() {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.engine = 'maplibre'; element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  element.setAttribute('dir', 'ltr');
  element.style.cssText = 'inline-size:320px;block-size:320px';
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: DrawingMap, AttributionControl });
  wrapper.append(element);
  await waitUntil(() => element.map !== undefined); await element.updateComplete;
  const peer = element.map as unknown as DrawingMap;
  peer.fire('load'); await element.whenStyleReady(); await element.updateComplete;
  peer.canvas.style.cssText = 'width:100%;height:100%;display:block';
  element.shadowRoot!.querySelector('[part="container"]')!.append(peer.canvas);
  await waitUntil(() => peer.canvas.clientWidth > 0 && peer.canvas.clientHeight > 0);
  return { element, peer };
}

function completed() {
  const drawing = new MapDrawing('line');
  drawing.add([0, 0]); drawing.add([5, 0]); drawing.add([10, 0]);
  return drawing.complete().state;
}

function handles(element: LyraMap) {
  return [...element.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="drawing-vertex"]')];
}

describe('lr-map drawing keyboard boundaries', () => {
  before(() => loadMapDrawingRuntime());
  beforeEach(() => {
    DrawingMap.initialReady = true; DrawingMap.prepare = undefined; DrawingMap.initialZoomGesture = true;
    restoreEnv = installMapTestEnv({ preserveHistory: true });
  });
  afterEach(() => {
    fixtureCleanup();
    restoreEnv?.();
    restoreEnv = undefined;
  });

  it('moves selection to End and PageUp without changing geometry and clamps at the first handle', async () => {
    const { element, peer } = await mount();
    expect(element.editDrawing(completed())).to.equal(true); await settle(element, peer);
    await waitUntil(() => handles(element).length === 3);
    let changes = 0;
    element.addEventListener('lr-map-draw-change', () => { changes += 1; });
    await focusByKeyboard(handles(element)[0]!);
    for (const [key, selected] of [['End', 2], ['PageUp', 1], ['PageUp', 0], ['PageUp', 0]] as const) {
      await sendKeys({ press: key }); await element.updateComplete;
      await waitUntil(() => element.shadowRoot!.activeElement === handles(element)[selected]);
      expect(handles(element).map(handle => handle.tabIndex)).to.deep.equal([0, 1, 2].map(index => index === selected ? 0 : -1));
    }
    expect(changes).to.equal(0);
  });

  it('moves focus to the map surface when Escape removes the focused vertex handle', async () => {
    const { element, peer } = await mount();
    peer.canvas.tabIndex = 0;
    expect(element.editDrawing(completed())).to.equal(true); await settle(element, peer);
    await waitUntil(() => handles(element).length === 3);
    await focusByKeyboard(handles(element)[0]!);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => handles(element).length === 0);
    expect(element.shadowRoot!.activeElement === peer.canvas).to.equal(true);
  });

  it('moves focus to the map surface when Escape restarts a sticky drawing', async () => {
    const { element, peer } = await mount();
    peer.canvas.tabIndex = 0;
    element.drawingSticky = true; element.drawMode = 'line'; await settle(element, peer);
    peer.fire('click', { point: { x: 100, y: 100 }, lngLat: { lng: 0, lat: 0 } }); await settle(element, peer);
    await waitUntil(() => handles(element).length === 1);
    await focusByKeyboard(handles(element)[0]!);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => handles(element).length === 0);
    expect(element.drawMode).to.equal('line');
    expect(element.shadowRoot!.activeElement === peer.canvas).to.equal(true);
  });

  it('moves an LTR vertex by normal and accelerated arrow steps with one end event per accepted move', async () => {
    const { element, peer } = await mount();
    expect(element.editDrawing(completed())).to.equal(true); await settle(element, peer);
    await waitUntil(() => handles(element).length === 3);
    const changes: LyraMapDrawingSnapshot[] = [], ends: number[] = [];
    element.addEventListener('lr-map-draw-change', event => { changes.push((event as CustomEvent<LyraMapDrawingSnapshot>).detail); });
    element.addEventListener('lr-map-draw-vertex-end', event => { ends.push((event as CustomEvent<{ index: number }>).detail.index); });
    await focusByKeyboard(handles(element)[0]!);
    for (const init of [{ key: 'ArrowLeft', altKey: true }, { key: 'ArrowRight', ctrlKey: true },
      { key: 'ArrowDown', isComposing: true }, { key: 'End', keyCode: 229 }, { key: 'End', shiftKey: true }]) {
      const key = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      handles(element)[0]!.dispatchEvent(key);
      expect(key.defaultPrevented).to.equal(false);
    }
    expect(changes).to.have.length(0);
    expect(ends).to.have.length(0);
    for (const [key, expected] of [
      ['ArrowRight', [0.8, 0]], ['Shift+ArrowLeft', [-2.4, 0]],
      ['Shift+ArrowUp', [-2.4, -3.2]], ['ArrowDown', [-2.4, -2.4]],
    ] as const) {
      const count = changes.length;
      await sendKeys({ press: key }); await settle(element, peer);
      expect(changes.length).to.equal(count + 1);
      expect(changes.at(-1)!.vertices[0]![0]).to.be.closeTo(expected[0], 0.0001);
      expect(changes.at(-1)!.vertices[0]![1]).to.be.closeTo(expected[1], 0.0001);
      expect(changes.at(-1)!.vertices.slice(1)).to.deep.equal([[5, 0], [10, 0]]);
    }
    expect(ends).to.deep.equal([0, 0, 0, 0]);
  });

  it('selects the first remaining visible vertex after a pan removes the selected handle', async () => {
    const { element, peer } = await mount();
    expect(element.editDrawing(completed())).to.equal(true); await settle(element, peer);
    await waitUntil(() => handles(element).length === 3);
    expect(handles(element)[0]!.tabIndex).to.equal(0);
    peer.offsetX = -125; peer.fire('move'); await settle(element, peer);
    await waitUntil(() => handles(element).length === 2);
    expect(handles(element).map(handle => handle.getAttribute('aria-label'))).to.deep.equal(['Vertex 2', 'Vertex 3']);
    expect(handles(element).map(handle => handle.tabIndex)).to.deep.equal([0, -1]);
    peer.offsetX = 0; peer.fire('move'); await settle(element, peer);
    await waitUntil(() => handles(element).length === 3);
    expect(handles(element).map(handle => handle.tabIndex)).to.deep.equal([-1, 0, -1]);
  });

  it('keeps arrow keys on the focused vertex when a pan hides one before it', async () => {
    const { element, peer } = await mount();
    expect(element.editDrawing(completed())).to.equal(true); await settle(element, peer);
    await waitUntil(() => handles(element).length === 3);
    const ends: { index: number; vertices: LyraMapDrawingSnapshot['vertices'] }[] = [];
    let vertices: LyraMapDrawingSnapshot['vertices'] = [];
    element.addEventListener('lr-map-draw-change', event => { vertices = (event as CustomEvent<LyraMapDrawingSnapshot>).detail.vertices; });
    element.addEventListener('lr-map-draw-vertex-end', event => { ends.push({ index: (event as CustomEvent<{ index: number }>).detail.index, vertices }); });
    const focused = () => (element.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('aria-label');
    await focusByKeyboard(handles(element)[1]!);
    peer.offsetX = -125; peer.fire('move'); await settle(element, peer);
    await waitUntil(() => handles(element).length === 2);
    expect(focused()).to.equal('Vertex 2');
    await sendKeys({ press: 'ArrowRight' }); await settle(element, peer);
    expect(ends.map(({ index }) => index)).to.deep.equal([1]);
    expect(ends[0]!.vertices[2]).to.deep.equal([10, 0]);
    // A hidden vertex hands focus to the first one that is still shown.
    peer.offsetX = -175; peer.fire('move'); await settle(element, peer);
    await waitUntil(() => handles(element).length === 1);
    await waitUntil(() => focused() === 'Vertex 3', 'focus stays on a shown vertex');
    expect(handles(element)[0]!.tabIndex).to.equal(0);
  });

  it('keeps focus on the middle vertex when a pan exchanges both ends of the visible line', async () => {
    const { element, peer } = await mount();
    const drawing = new MapDrawing('line');
    drawing.add([0, 0]); drawing.add([15, 0]); drawing.add([30, 0]);
    expect(element.editDrawing(drawing.complete().state)).to.equal(true); await settle(element, peer);
    await waitUntil(() => handles(element).length === 2);
    await focusByKeyboard(handles(element)[1]!);
    peer.offsetX = -125; peer.fire('move'); await settle(element, peer);
    await waitUntil(() => handles(element)[1]?.getAttribute('aria-label') === 'Vertex 3');
    expect(element.shadowRoot!.activeElement === handles(element)[0]).to.equal(true);
    const moved: number[] = [];
    element.addEventListener('lr-map-draw-vertex-end', event => { moved.push(event.detail.index); });
    await sendKeys({ press: 'ArrowRight' }); await settle(element, peer);
    expect(moved).to.deep.equal([1]);
  });

  for (const move of ['pan', 'arrow'] as const) {
    it(`returns focus to the canvas when the last visible vertex leaves the map by ${move}`, async () => {
      const { element, peer } = await mount();
      peer.canvas.tabIndex = 0;
      peer.offsetX = -175;
      expect(element.editDrawing(completed())).to.equal(true); await settle(element, peer);
      await waitUntil(() => handles(element).length === 1);
      await focusByKeyboard(handles(element)[0]!);
      if (move === 'pan') { peer.offsetX -= 32; peer.fire('move'); }
      else await sendKeys({ press: 'Shift+ArrowLeft' });
      await settle(element, peer);
      await waitUntil(() => handles(element).length === 0);
      expect(element.shadowRoot!.activeElement === peer.canvas).to.equal(true);
      expect(element.cancelDrawing(), 'editing was still active').to.equal(true);
    });
  }

  it('restores pre-existing canvas shortcuts after cancelling an editing session', async () => {
    const { element, peer } = await mount();
    peer.canvas.setAttribute('aria-keyshortcuts', 'Alt+ArrowLeft Alt+ArrowRight');
    expect(element.editDrawing(completed())).to.equal(true); await settle(element, peer);
    expect(peer.canvas.getAttribute('aria-keyshortcuts')).to.equal('Enter');
    expect(element.cancelDrawing()).to.equal(true); await settle(element, peer);
    expect(peer.canvas.getAttribute('aria-keyshortcuts')).to.equal('Alt+ArrowLeft Alt+ArrowRight');
    expect(handles(element).length).to.equal(0);
  });

  it('reports a failed native center lookup without adding a vertex and allows the next center action', async () => {
    const { element, peer } = await mount();
    element.strings = { mapDrawingUnavailable: 'Center is unavailable' };
    element.drawMode = 'line'; await settle(element, peer);
    const add = element.shadowRoot!.querySelector<HTMLButtonElement>('[part="drawing-add"]')!;
    await waitUntil(() => !add.disabled);
    const changes: LyraMapDrawingSnapshot[] = [];
    element.addEventListener('lr-map-draw-change', event => { changes.push((event as CustomEvent<LyraMapDrawingSnapshot>).detail); });
    peer.beforeGetCenter = () => { peer.beforeGetCenter = undefined; throw new Error('Native center read failed'); };
    await focusByKeyboard(add); await sendKeys({ press: 'Enter' }); await settle(element, peer);
    expect(changes.length).to.equal(0); expect(element.drawMode).to.equal('line');
    expect(element.shadowRoot!.textContent).to.include('Center is unavailable');
    peer.beforeGetCenter = undefined; peer.center = { lng: 2, lat: 3 };
    await sendKeys({ press: 'Enter' }); await settle(element, peer);
    expect(changes.length).to.equal(1); expect(changes[0]!.vertices).to.deep.equal([[2, 3]]);
    expect(element.shadowRoot!.textContent).not.to.include('Center is unavailable');
  });
  it('leaves modified, composing and already-handled canvas keys to their owners', async () => {
    const { element, peer } = await mount();
    element.drawMode = 'line'; await settle(element, peer);
    const add = element.shadowRoot!.querySelector<HTMLButtonElement>('[part="drawing-add"]')!;
    await waitUntil(() => !add.disabled);
    const changes: LyraMapDrawingSnapshot[] = [];
    element.addEventListener('lr-map-draw-change', event => { changes.push((event as CustomEvent<LyraMapDrawingSnapshot>).detail); });
    peer.center = { lng: 0, lat: 0 }; await focusByKeyboard(add); await sendKeys({ press: 'Enter' }); await settle(element, peer);
    peer.center = { lng: 1, lat: 0 }; await sendKeys({ press: 'Enter' }); await settle(element, peer);
    expect(changes.length).to.equal(2);
    const press = (init: KeyboardEventInit, handled = false): boolean => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, composed: true, ...init });
      const veto = (inner: Event) => { inner.preventDefault(); };
      if (handled) peer.canvas.addEventListener('keydown', veto, { capture: true, once: true });
      return peer.canvas.dispatchEvent(event);
    };
    for (const modifier of ['shiftKey', 'ctrlKey', 'altKey', 'metaKey', 'isComposing'] as const) {
      expect(press({ key: 'Backspace', [modifier]: true }), modifier).to.equal(true);
      expect(press({ key: 'Enter', [modifier]: true }), modifier).to.equal(true);
    }
    expect(press({ key: 'Process', keyCode: 229 })).to.equal(true);
    press({ key: 'Backspace' }, true);
    await settle(element, peer);
    expect(changes.length, 'no ignored key undid or completed the line').to.equal(2);
    expect(element.drawMode).to.equal('line');
    expect(press({ key: 'Backspace' }), 'an unmodified Backspace is consumed').to.equal(false);
    await settle(element, peer);
    expect(changes.length).to.equal(3);
    expect(changes[2]!.vertices).to.deep.equal([[0, 0]]);
  });

  it('does not steal focus back to an unrelated opener when drawing cancels or disables', async () => {
    const opener = document.createElement('button');
    opener.id = 'map-draw-opener';
    const unrelated = document.createElement('input');
    unrelated.id = 'map-draw-unrelated';
    document.body.append(opener, unrelated);
    try {
      const { element, peer } = await mount();
      opener.focus();
      element.drawMode = 'line';
      await settle(element, peer);

      unrelated.focus();
      expect(document.activeElement === unrelated).to.equal(true);
      element.drawMode = 'none';
      await settle(element, peer);
      expect(document.activeElement === unrelated).to.equal(true);

      opener.focus();
      element.drawMode = 'line';
      await settle(element, peer);
      (document.activeElement as HTMLElement | null)?.blur?.();
      element.setAttribute('disabled', '');
      await settle(element, peer);
      expect(document.activeElement === opener).to.equal(false);
    } finally {
      opener.remove();
      unrelated.remove();
    }
  });
});
