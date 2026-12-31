import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { Engine3dHost, Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import { LyraGraph } from '../../lr-graph.js';
import type { GraphEngineAdapterServices } from './graph-engine-adapter.js';
import type { LyraGraphCamera, LyraGraphPosition } from './graph-model.js';
import { projectSpatialPoint, zoomGraphCameraAt } from './graph-spatial.js';
import { GraphSpatialController } from './graph-spatial-controller.js';

void LyraGraph;

const FIELD_OF_VIEW = Math.PI / 4;

function targetPlanePoint(
  camera: LyraGraphCamera,
  point: { readonly x: number; readonly y: number },
  viewport: { readonly width: number; readonly height: number },
): LyraGraphPosition {
  const units = (2 * camera.distance * Math.tan(FIELD_OF_VIEW / 2)) / viewport.height;
  const ox = point.x - viewport.width / 2;
  const oy = point.y - viewport.height / 2;
  const sy = Math.sin(camera.yaw);
  const cy = Math.cos(camera.yaw);
  const sp = Math.sin(camera.pitch);
  const cp = Math.cos(camera.pitch);
  return {
    x: camera.target.x + units * (cy * ox - sy * sp * oy),
    y: camera.target.y + units * cp * oy,
    z: camera.target.z + units * (-sy * ox - cy * sp * oy),
  };
}

function setupMockWebglGraph(initialCamera: LyraGraphCamera, nodes: readonly { id: string; position: LyraGraphPosition }[]) {
  let host: Engine3dHost | undefined;
  let canvas: HTMLCanvasElement | undefined;
  const cameras: LyraGraphCamera[] = [];
  let size = { width: 1, height: 1 };
  let activeCamera = initialCamera;

  const engine: Engine3dInstance & { setAppearance(value: unknown): void } = {
    contract: 1,
    async mount(container, callbacks) {
      host = callbacks;
      canvas = container.ownerDocument.createElement('canvas');
      canvas.style.cssText = 'display:block;inline-size:100%;block-size:100%';
      container.append(canvas);
    },
    setData() {},
    setAppearance() {},
    setStyle() {},
    setState() {},
    resize(width, height) {
      size = { width: Math.max(1, width), height: Math.max(1, height) };
    },
    setCamera(value) {
      activeCamera = value as LyraGraphCamera;
      cameras.push(activeCamera);
    },
    positionOf(row) {
      return nodes[row]?.position ?? null;
    },
    project(row) {
      const point = nodes[row]?.position;
      if (!point) return null;
      const projected = projectSpatialPoint(point, activeCamera, size);
      return projected ? { x: projected.x, y: projected.y } : null;
    },
    pick() {
      return null;
    },
    dispose() {
      canvas?.remove();
    },
  };

  const services: GraphEngineAdapterServices = {
    available: () => true,
    create: async () => engine,
  };

  class InjectedSpatial extends GraphSpatialController {
    constructor(...args: ConstructorParameters<typeof GraphSpatialController>) {
      super(args[0], { ...args[1], engineServices: services });
    }
  }

  const graph = document.createElement('lr-graph') as LyraGraph;
  graph.style.cssText = 'display:block;inline-size:480px;block-size:360px';
  graph.view = '3d';
  graph.engine = 'webgl';
  graph.camera = initialCamera;
  graph.nodes = nodes.map((entry) => ({ ...entry }));
  (
    graph as unknown as {
      loadSpatialController(): Promise<{ GraphSpatialController: typeof GraphSpatialController }>;
    }
  ).loadSpatialController = async () => ({ GraphSpatialController: InjectedSpatial });

  return { graph, cameras, host: () => host };
}

describe('graph spatial pointer-anchored wheel zoom', () => {
  it('zoomGraphCameraAt preserves the target-plane anchor, roundtrips and falls back cleanly on invalid inputs', () => {
    const viewport = { width: 480, height: 320 };
    const start: LyraGraphCamera = { yaw: 0.4, pitch: -0.3, distance: 360, target: { x: 10, y: -20, z: 15 } };
    const pointer = { x: 380, y: 70 };
    const anchor = targetPlanePoint(start, pointer, viewport);

    const zoomedIn = zoomGraphCameraAt(start, 240, pointer, viewport);
    const projected = projectSpatialPoint(anchor, zoomedIn, viewport)!;
    expect(Math.hypot(projected.x - pointer.x, projected.y - pointer.y)).to.be.lessThan(0.5);

    const back = zoomGraphCameraAt(zoomedIn, 360, pointer, viewport);
    expect(back.distance).to.be.closeTo(start.distance, 1e-6);
    expect(back.target.x).to.be.closeTo(start.target.x, 1e-6);
    expect(back.target.y).to.be.closeTo(start.target.y, 1e-6);
    expect(back.target.z).to.be.closeTo(start.target.z, 1e-6);

    // Center, absent, non-finite, zero-size, degenerate distance and unchanged distance leave target untouched.
    expect(zoomGraphCameraAt(start, 240, { x: 240, y: 160 }, viewport).target).to.deep.equal(start.target);
    expect(zoomGraphCameraAt(start, 240, undefined, viewport).target).to.deep.equal(start.target);
    expect(zoomGraphCameraAt(start, 240, { x: Number.NaN, y: 50 }, viewport).target).to.deep.equal(start.target);
    expect(zoomGraphCameraAt(start, 240, { x: 50, y: Number.POSITIVE_INFINITY }, viewport).target).to.deep.equal(start.target);
    expect(zoomGraphCameraAt(start, 240, pointer, { width: 0, height: 320 }).target).to.deep.equal(start.target);
    expect(zoomGraphCameraAt(start, 240, pointer, { width: 480, height: -5 }).target).to.deep.equal(start.target);
    expect(zoomGraphCameraAt(start, start.distance, pointer, viewport).target).to.deep.equal(start.target);
    expect(zoomGraphCameraAt({ ...start, distance: 0 }, 240, pointer, viewport).target).to.deep.equal(start.target);
    expect(zoomGraphCameraAt({ ...start, distance: Number.MIN_VALUE }, 240, pointer, viewport).target).to.deep.equal(start.target);
  });

  it('zooms toward the pointer identically in both builtin Canvas and WebGL surfaces', async () => {
    const start: LyraGraphCamera = { yaw: 0.3, pitch: -0.2, distance: 400, target: { x: 0, y: 0, z: 0 } };
    const anchor = { id: 'anchor', position: { x: 90, y: -55, z: -30 } };
    const origin = { id: 'origin', position: { x: 0, y: 0, z: 0 } };

    const builtin = await fixture<LyraGraph>(html`<lr-graph
      view="3d"
      engine="builtin"
      style="display:block;inline-size:480px;block-size:360px"
      .nodes=${[anchor, origin]}
      .camera=${start}
    ></lr-graph>`);
    await builtin.updateComplete;
    const canvas = builtin.shadowRoot!.querySelector<HTMLCanvasElement>('canvas[part="spatial-canvas"]')!;
    const canvasSize = { width: canvas.clientWidth, height: canvas.clientHeight };

    // Place a node on the exact target plane under an off-center pointer for crisp screen-point verification.
    const localPointer = { x: Math.round(canvasSize.width * 0.78), y: Math.round(canvasSize.height * 0.24) };
    const planeNode = { id: 'plane', position: targetPlanePoint(start, localPointer, canvasSize) };
    builtin.nodes = [planeNode, origin];
    await builtin.updateComplete;

    const webgl = setupMockWebglGraph(start, [planeNode, origin]);
    await fixture(webgl.graph);
    await waitUntil(() => webgl.cameras.length > 0, 'mock webgl mounted');
    await webgl.graph.updateComplete;
    const surface = webgl.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
    expect(surface.clientWidth).to.equal(canvasSize.width);
    expect(surface.clientHeight).to.equal(canvasSize.height);

    // Focus and dispatch the exact same local-pointer wheel zoom on both surfaces.
    await focusByKeyboard(canvas);
    const canvasRect = canvas.getBoundingClientRect();
    const builtinBefore = builtin.getNodeScreenPosition('plane')!;
    const builtinChanged = oneEvent(builtin, 'lr-camera-change');
    const builtinWheel = new WheelEvent('wheel', {
      deltaY: -120,
      clientX: canvasRect.left + localPointer.x,
      clientY: canvasRect.top + localPointer.y,
      bubbles: true,
      cancelable: true,
    });
    canvas.dispatchEvent(builtinWheel);
    const builtinCam = (await builtinChanged).detail.camera as LyraGraphCamera;
    const builtinAfter = builtin.getNodeScreenPosition('plane')!;
    expect(builtinWheel.defaultPrevented).to.equal(true);
    expect(builtinCam.distance).to.be.lessThan(start.distance);
    expect(Math.hypot(builtinAfter.x - builtinBefore.x, builtinAfter.y - builtinBefore.y)).to.be.lessThan(0.5);

    await focusByKeyboard(surface);
    const surfaceRect = surface.getBoundingClientRect();
    const webglBefore = webgl.graph.getNodeScreenPosition('plane')!;
    const webglChanged = oneEvent(webgl.graph, 'lr-camera-change');
    const webglWheel = new WheelEvent('wheel', {
      deltaY: -120,
      clientX: surfaceRect.left + localPointer.x,
      clientY: surfaceRect.top + localPointer.y,
      bubbles: true,
      cancelable: true,
    });
    surface.dispatchEvent(webglWheel);
    const webglCam = (await webglChanged).detail.camera as LyraGraphCamera;
    const webglAfter = webgl.graph.getNodeScreenPosition('plane')!;
    expect(webglWheel.defaultPrevented).to.equal(true);
    expect(Math.hypot(webglAfter.x - webglBefore.x, webglAfter.y - webglBefore.y)).to.be.lessThan(0.5);

    // Both Canvas and WebGL surfaces produce the exact same camera.
    expect(webglCam.distance).to.be.closeTo(builtinCam.distance, 1e-9);
    expect(webglCam.target.x).to.be.closeTo(builtinCam.target.x, 1e-9);
    expect(webglCam.target.y).to.be.closeTo(builtinCam.target.y, 1e-9);
    expect(webglCam.target.z).to.be.closeTo(builtinCam.target.z, 1e-9);

    // Zooming back out at the same pointer returns to the starting camera.
    await focusByKeyboard(canvas);
    const canvasRectBack = canvas.getBoundingClientRect();
    const backChanged = oneEvent(builtin, 'lr-camera-change');
    canvas.dispatchEvent(new WheelEvent('wheel', {
      deltaY: 120,
      clientX: canvasRectBack.left + localPointer.x,
      clientY: canvasRectBack.top + localPointer.y,
      bubbles: true,
      cancelable: true,
    }));
    const backCam = (await backChanged).detail.camera as LyraGraphCamera;
    expect(backCam.distance).to.be.closeTo(start.distance, 1e-5);
    expect(backCam.target.x).to.be.closeTo(start.target.x, 1e-5);
    expect(backCam.target.y).to.be.closeTo(start.target.y, 1e-5);
    expect(backCam.target.z).to.be.closeTo(start.target.z, 1e-5);
  });

  it('keeps the pointer anchor exact under a CSS transform scale ancestor on both Canvas and WebGL', async () => {
    const start: LyraGraphCamera = { yaw: -0.25, pitch: 0.2, distance: 400, target: { x: 0, y: 0, z: 0 } };
    const seed = [{ id: 'seed', position: { x: 0, y: 0, z: 0 } }];
    const wrapper = await fixture<HTMLDivElement>(html`<div style="transform:scale(0.5);transform-origin:top left;inline-size:480px;block-size:360px">
      <lr-graph view="3d" engine="builtin" style="display:block;inline-size:480px;block-size:360px" .nodes=${seed} .camera=${start}></lr-graph>
    </div>`);
    const builtin = wrapper.querySelector<LyraGraph>('lr-graph')!;
    await builtin.updateComplete;
    const canvas = builtin.shadowRoot!.querySelector<HTMLCanvasElement>('canvas[part="spatial-canvas"]')!;
    const canvasSize = { width: canvas.clientWidth, height: canvas.clientHeight };
    const localPointer = { x: Math.round(canvasSize.width * 0.8), y: Math.round(canvasSize.height * 0.25) };
    const planeNode = { id: 'scaled', position: targetPlanePoint(start, localPointer, canvasSize) };
    builtin.nodes = [planeNode];
    await builtin.updateComplete;

    await focusByKeyboard(canvas);
    const beforeBuiltin = builtin.getNodeScreenPosition('scaled')!;
    const hostBounds = builtin.getBoundingClientRect();
    const changed = oneEvent(builtin, 'lr-camera-change');
    canvas.dispatchEvent(new WheelEvent('wheel', {
      deltaY: -120,
      clientX: hostBounds.left + beforeBuiltin.x,
      clientY: hostBounds.top + beforeBuiltin.y,
      bubbles: true,
      cancelable: true,
    }));
    const builtinCam = (await changed).detail.camera as LyraGraphCamera;
    const afterBuiltin = builtin.getNodeScreenPosition('scaled')!;
    expect(Math.hypot(afterBuiltin.x - beforeBuiltin.x, afterBuiltin.y - beforeBuiltin.y)).to.be.lessThan(0.5);

    // Same scaled ancestor around a WebGL surface.
    const webglWrapper = await fixture<HTMLDivElement>(html`<div style="transform:scale(0.5);transform-origin:top left;inline-size:480px;block-size:360px"></div>`);
    const webgl = setupMockWebglGraph(start, [planeNode]);
    webglWrapper.append(webgl.graph);
    await waitUntil(() => webgl.cameras.length > 0, 'scaled mock webgl mounted');
    await webgl.graph.updateComplete;
    const surface = webgl.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
    await focusByKeyboard(surface);
    const beforeWebgl = webgl.graph.getNodeScreenPosition('scaled')!;
    const webglHostBounds = webgl.graph.getBoundingClientRect();
    const webglChanged = oneEvent(webgl.graph, 'lr-camera-change');
    surface.dispatchEvent(new WheelEvent('wheel', {
      deltaY: -120,
      clientX: webglHostBounds.left + beforeWebgl.x,
      clientY: webglHostBounds.top + beforeWebgl.y,
      bubbles: true,
      cancelable: true,
    }));
    const webglCam = (await webglChanged).detail.camera as LyraGraphCamera;
    const afterWebgl = webgl.graph.getNodeScreenPosition('scaled')!;
    expect(Math.hypot(afterWebgl.x - beforeWebgl.x, afterWebgl.y - beforeWebgl.y)).to.be.lessThan(0.5);
    expect(webglCam.target.x).to.be.closeTo(builtinCam.target.x, 1e-6);
    expect(webglCam.target.y).to.be.closeTo(builtinCam.target.y, 1e-6);
    expect(webglCam.target.z).to.be.closeTo(builtinCam.target.z, 1e-6);
  });

  it('produces zero sideways drift at both minZoom and maxZoom limits on Canvas and WebGL', async () => {
    const start: LyraGraphCamera = { yaw: 0.2, pitch: -0.15, distance: 400, target: { x: 5, y: -5, z: 10 } };
    const nodes = [{ id: 'a', position: { x: 0, y: 0, z: 0 } }];

    const checkLimits = async (graph: LyraGraph, surface: HTMLElement) => {
      graph.minZoom = 0.5;
      graph.maxZoom = 2;
      await graph.updateComplete;
      await focusByKeyboard(surface);
      const rect = surface.getBoundingClientRect();
      const wheel = (deltaY: number) => {
        const event = oneEvent(graph, 'lr-camera-change');
        surface.dispatchEvent(new WheelEvent('wheel', {
          deltaY,
          clientX: rect.left + rect.width * 0.85,
          clientY: rect.top + rect.height * 0.15,
          bubbles: true,
          cancelable: true,
        }));
        return event;
      };

      // Zoom in until pinned at maxZoom (minimum distance), then keep turning.
      let last = start;
      for (let i = 0; i < 6; i += 1) last = (await wheel(-300)).detail.camera as LyraGraphCamera;
      const pinnedMin = last;
      for (let i = 0; i < 4; i += 1) {
        const next = (await wheel(-300)).detail.camera as LyraGraphCamera;
        expect(next.distance).to.equal(pinnedMin.distance);
        expect(next.target).to.deep.equal(pinnedMin.target);
      }

      // Zoom out until pinned at minZoom (maximum distance), then keep turning.
      for (let i = 0; i < 10; i += 1) last = (await wheel(300)).detail.camera as LyraGraphCamera;
      const pinnedMax = last;
      for (let i = 0; i < 4; i += 1) {
        const next = (await wheel(300)).detail.camera as LyraGraphCamera;
        expect(next.distance).to.equal(pinnedMax.distance);
        expect(next.target).to.deep.equal(pinnedMax.target);
      }
    };

    const builtin = await fixture<LyraGraph>(html`<lr-graph
      view="3d"
      engine="builtin"
      style="display:block;inline-size:420px;block-size:300px"
      .nodes=${nodes}
      .camera=${start}
    ></lr-graph>`);
    await builtin.updateComplete;
    await checkLimits(builtin, builtin.shadowRoot!.querySelector<HTMLCanvasElement>('canvas[part="spatial-canvas"]')!);

    const webgl = setupMockWebglGraph(start, nodes);
    await fixture(webgl.graph);
    await waitUntil(() => webgl.cameras.length > 0, 'limit mock webgl mounted');
    await webgl.graph.updateComplete;
    await checkLimits(webgl.graph, webgl.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!);
  });

  it('keeps keyboard zoom, toolbar buttons, API focusNode centered and preserves wheel focus ownership', async () => {
    const start: LyraGraphCamera = { yaw: 0.2, pitch: -0.1, distance: 350, target: { x: 12, y: -8, z: 4 } };
    const nodes = [{ id: 'n1', position: { x: 40, y: 20, z: -10 } }];
    const graph = await fixture<LyraGraph>(html`<lr-graph
      view="3d"
      style="display:block;inline-size:420px;block-size:300px"
      .nodes=${nodes}
      .camera=${start}
    ></lr-graph>`);
    await graph.updateComplete;
    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('canvas[part="spatial-canvas"]')!;
    const zoomInButton = graph.shadowRoot!.querySelector<HTMLButtonElement>('[data-spatial-action="zoom-in"]')!;
    const zoomOutButton = graph.shadowRoot!.querySelector<HTMLButtonElement>('[data-spatial-action="zoom-out"]')!;

    // Unfocused canvas does not zoom or preventDefault on wheel.
    await focusByKeyboard(zoomInButton);
    const changes: LyraGraphCamera[] = [];
    graph.addEventListener('lr-camera-change', (event) => changes.push(event.detail.camera));
    const unfocused = new WheelEvent('wheel', { deltaY: -120, clientX: 300, clientY: 60, bubbles: true, cancelable: true });
    canvas.dispatchEvent(unfocused);
    await nextFrame();
    expect(unfocused.defaultPrevented).to.equal(false);
    expect(changes).to.have.lengthOf(0);

    // Toolbar buttons stay centered.
    const btnIn = oneEvent(graph, 'lr-camera-change');
    zoomInButton.click();
    const afterBtnIn = (await btnIn).detail.camera as LyraGraphCamera;
    expect(afterBtnIn.distance).to.be.lessThan(start.distance);
    expect(afterBtnIn.target).to.deep.equal(start.target);

    const btnOut = oneEvent(graph, 'lr-camera-change');
    zoomOutButton.click();
    const afterBtnOut = (await btnOut).detail.camera as LyraGraphCamera;
    expect(afterBtnOut.distance).to.be.closeTo(start.distance, 1e-6);
    expect(afterBtnOut.target).to.deep.equal(start.target);

    // Keyboard +/- stay centered.
    await focusByKeyboard(canvas);
    const keyIn = oneEvent(graph, 'lr-camera-change');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
    const afterKeyIn = (await keyIn).detail.camera as LyraGraphCamera;
    expect(afterKeyIn.distance).to.be.lessThan(start.distance);
    expect(afterKeyIn.target).to.deep.equal(start.target);

    const keyOut = oneEvent(graph, 'lr-camera-change');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true, cancelable: true }));
    const afterKeyOut = (await keyOut).detail.camera as LyraGraphCamera;
    expect(afterKeyOut.distance).to.be.closeTo(start.distance, 1e-6);
    expect(afterKeyOut.target).to.deep.equal(start.target);

    // Programmatic focusNode keeps its requested node target centered.
    const focused = oneEvent(graph, 'lr-camera-change');
    expect(await graph.focusNode('n1', { zoom: 1.5 })).to.equal(true);
    const afterFocus = (await focused).detail.camera as LyraGraphCamera;
    expect(afterFocus.target).to.deep.equal(nodes[0]!.position);
  });
});
