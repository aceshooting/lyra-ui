import {
  Color,
  Group,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  WebGLRenderer,
} from 'three';
import { Lyra3dUnsupportedError, type Lyra3dHost, type Lyra3dPickModifiers } from './contract.js';
export { Lyra3dUnsupportedError };
import {
  DEFAULT_ORBIT_CAMERA,
  LYRA_3D_FIELD_OF_VIEW,
  interpolateOrbit,
  normalizeOrbitCamera,
  orbitBy,
  orbitCameraPose,
  panBy,
  projectOrbitPoint,
  zoomAt,
  zoomBy,
  type Lyra3dOrbitCamera,
  type Lyra3dZoomAnchor,
} from './orbit.js';
import { Lyra3dIdPicker } from './picking.js';
import { createShownItem, placeHit, withinClickSlop } from './shown-item.js';
import { guardContextEpoch } from './context-epoch.js';
import { resolveLyra3dStyle, type Lyra3dRgba, type ResolvedLyra3dStyle } from './style.js';
import type { Lyra3dGlow } from './glow.js';
import {
  createViewportResources, replaceViewportGlow, restoreViewportContextMethods, retireViewportExtras,
  type ViewportResourceRecord,
} from './viewport-resources.js';
import { getViewportXrLifetimeStamp, invalidateViewportXr, registerViewportXr, unregisterViewportXr } from './viewport-xr.js';
import {
  LYRA_3D_MAX_BACKING_PIXELS,
  backingStoreAxisLimit,
  cappedPixelRatio,
  clientLayoutScale,
  shrinkBackingHeight,
} from './viewport-sizing.js';
export { LYRA_3D_MAX_BACKING_PIXELS, cappedPixelRatio, clientLayoutScale };

const ORBIT_RADIANS_PER_PIXEL = 0.008;
/** A second click within this time, in milliseconds, makes a double click. */
const DOUBLE_CLICK_MS = 500;
/** Camera transitions; reduced motion replaces them with an immediate jump. */
const TRANSITION_MS = 320;

type GlContext = WebGL2RenderingContext | WebGLRenderingContext;

function releaseContext(context: GlContext | null): void {
  if (context && !context.isContextLost()) context.getExtension('WEBGL_lose_context')?.loseContext();
}

/**
 * Whether the browser only offers WebGL2 with a major performance caveat (software rasterization).
 * The probe context is released at once, so it does not count against the page's context budget.
 */
export function probeSoftwareRendering(createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas')): boolean {
  const context = createCanvas().getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  releaseContext(context);
  return context === null;
}

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|lavapipe|software|microsoft basic render/iu;

/** Whether a WebGL renderer string names a software rasterizer (SwiftShader, llvmpipe and similar). */
export function isSoftwareRendererName(name: unknown): boolean {
  return typeof name === 'string' && SOFTWARE_RENDERER.test(name);
}

/**
 * The renderer string of a context: the plain `RENDERER` parameter, or the unmasked one when the
 * browser reports only a generic name and still offers the debug extension.
 */
function rendererName(gl: GlContext): string {
  const plain: unknown = gl.getParameter(gl.RENDERER);
  if (typeof plain === 'string' && !/^webkit webgl$/iu.test(plain.trim())) return plain;
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const unmasked: unknown = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : undefined;
  return typeof unmasked === 'string' ? unmasked : typeof plain === 'string' ? plain : '';
}

import type { Lyra3dViewport, Lyra3dViewportOptions, Lyra3dViewportServices } from './viewport-types.js';
export type { Lyra3dViewport, Lyra3dViewportOptions, Lyra3dViewportServices };

/** Internal to companion engines. A frame callback runs before rendering and can still be skipped. */
export const viewportDraw = Symbol('viewportDraw');
export type ViewportDrawOptions = Lyra3dViewportOptions & { [viewportDraw]?: () => void };

function setColor(target: Color, value: Lyra3dRgba): Color {
  return target.setRGB(value.r, value.g, value.b, SRGBColorSpace);
}

function mirroredGroup(): Group {
  const group = new Group();
  group.scale.set(1, -1, 1);
  return group;
}

interface ViewportApplication {
  hover: Lyra3dHost['hover'];
  pick: Lyra3dHost['pick'];
  camera: Lyra3dHost['camera'];
  lost: Lyra3dHost['lost'];
  rendering: Lyra3dHost['rendering'];
  restored: Lyra3dHost['restored'];
  primaryPan: Lyra3dViewportOptions['primaryPan'];
  wheelZoom: Lyra3dViewportOptions['wheelZoom'];
  pickAt: Lyra3dViewportOptions['pick'];
  constrain: Lyra3dViewportOptions['constrain'];
  onRestore: Lyra3dViewportOptions['onRestore'];
  drawn: ViewportDrawOptions[typeof viewportDraw];
  loadGlow: Lyra3dViewportServices['loadGlow'];
}

interface ViewportTransition {
  readonly from: Lyra3dOrbitCamera;
  readonly to: Lyra3dOrbitCamera;
  readonly start: number;
}
interface ViewportGesture {
  id: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
  pan: boolean;
  scaleX: number;
  scaleY: number;
}
interface ViewportState {
  lost: boolean;
  failed: boolean;
  restoring: boolean;
  width: number;
  height: number;
  allocatedWidth: number;
  allocatedHeight: number;
  style: ResolvedLyra3dStyle;
  orbit: Lyra3dOrbitCamera;
  transition: ViewportTransition | undefined;
  gesture: ViewportGesture | undefined;
  cameraChanged: boolean;
  pendingRender: boolean;
  glowGeneration: number;
  glowRequested: boolean;
  glowPending: boolean;
}

function loadGlowModule(): Promise<typeof import('./glow.js')> { return import('./glow.js'); }

/**
 * Creates the renderer, scene, orbit camera and pointer handling every engine shares, inside
 * `container`. The viewport owns its canvas: a fallback renderer always gets a fresh canvas,
 * because a canvas cannot change from a WebGL to a 2D context.
 *
 * Pointer input belongs to the viewport (drag to orbit, Shift-drag or a secondary button to pan,
 * optional wheel zoom, hover and activation through `options.pick`); keyboard input stays with
 * the component, which drives the camera through {@link Lyra3dViewport.transitionTo}.
 */
export function createLyra3dViewport(container: HTMLElement, host: Lyra3dHost, options: Lyra3dViewportOptions = {}, services: Lyra3dViewportServices = {}): Lyra3dViewport {
  return createViewport(container, {
    hover: host.hover?.bind(host), pick: host.pick?.bind(host), camera: host.camera?.bind(host), lost: host.lost?.bind(host),
    rendering: host.rendering?.bind(host), restored: host.restored?.bind(host),
    primaryPan: options.primaryPan?.bind(options), wheelZoom: options.wheelZoom?.bind(options), pickAt: options.pick,
    constrain: options.constrain?.bind(options), onRestore: options.onRestore?.bind(options), loadGlow: services.loadGlow,
    drawn: (options as ViewportDrawOptions)[viewportDraw],
  }, options.antialias, options.zoomAnchor);
}

// Nested work sees only this clearable callback cell, never the caller's host/options/services bags.
function createViewport(
  container: HTMLElement,
  application: ViewportApplication | undefined,
  antialias: boolean | undefined,
  zoomAnchor: Lyra3dZoomAnchor | undefined,
): Lyra3dViewport {
  const doc = typeof container.ownerDocument?.createElement === 'function' ? container.ownerDocument : document;
  const view = container.ownerDocument?.defaultView ?? doc.defaultView ?? globalThis;
  const scheduleFrame = (cb: FrameRequestCallback): number =>
    (view.requestAnimationFrame ?? requestAnimationFrame)(cb);
  const cancelFrame = (id: number): void =>
    (view.cancelAnimationFrame ?? cancelAnimationFrame)(id);
  const now = (): number => (view.performance ?? performance).now();
  const caveat = probeSoftwareRendering(() => doc.createElement('canvas'));
  const canvas = doc.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.inlineSize = '100%';
  canvas.style.blockSize = '100%';
  canvas.style.touchAction = 'none';
  let renderer: WebGLRenderer;
  let ownedContext: WebGL2RenderingContext | null = null;
  let restoreContextMethods: () => void = () => {};
  try {
    const attributes: WebGLContextAttributes = {
      alpha: true, depth: true, stencil: false, antialias: antialias ?? !caveat,
      premultipliedAlpha: true, preserveDrawingBuffer: false,
      powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false,
    };
    ownedContext = canvas.getContext('webgl2', attributes);
    if (!ownedContext) throw new Lyra3dUnsupportedError();
    restoreContextMethods = guardContextEpoch(ownedContext);
    renderer = new WebGLRenderer({ canvas, context: ownedContext, ...attributes });
  } catch {
    try { releaseContext(ownedContext); } finally { restoreContextMethods(); }
    throw new Lyra3dUnsupportedError();
  }
  let ownedPicker: Lyra3dIdPicker | undefined;
  let ownedResources: ViewportResourceRecord | undefined;
  let stopInitialization: (() => void) | undefined;
  const installedListeners: [EventTarget, string, EventListener, AddEventListenerOptions?][] = [];
  try {
    const gl = renderer.getContext();
    const isWebGL2 =
      (typeof view.WebGL2RenderingContext !== 'undefined' && gl instanceof view.WebGL2RenderingContext) ||
      (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext);
    if (!isWebGL2) {
      throw new Lyra3dUnsupportedError();
    }
    renderer.outputColorSpace = SRGBColorSpace;
    const software = caveat || isSoftwareRendererName(rendererName(gl));

    const scene = new Scene();
    const world = mirroredGroup();
    scene.add(world);
    const pickScene = new Scene();
    const pickWorld = mirroredGroup();
    pickScene.add(pickWorld);
    const camera = new PerspectiveCamera((LYRA_3D_FIELD_OF_VIEW * 180) / Math.PI, 1, 0.01, 1e8);
    ownedPicker = new Lyra3dIdPicker(renderer);
    const resources = ownedResources = createViewportResources({ renderer, canvas, scene, pickScene, camera, picker: ownedPicker, restoreContextMethods });
    ownedPicker = undefined;
    restoreContextMethods = () => {};
    const clear = new Color();
    const shown = createShownItem();
    /** The camera and size of the last frame; a record made under others says nothing about the picture. */
    let shownView: { readonly orbit: Lyra3dOrbitCamera; readonly width: number; readonly height: number } | undefined;
    const viewShown = () => shownView?.orbit === cell.orbit && shownView.width === cell.width && shownView.height === cell.height;
    const maxBackingAxis = backingStoreAxisLimit(gl);
    /** The style's ratio, lowered so the backing store stays within GPU limits and a pixel budget. */
    const pixelRatio = (): number => cappedPixelRatio(cell.width, cell.height, cell.style.devicePixelRatio, maxBackingAxis);
    const frameCallbacks = new Set<(time: number) => void>();
    const pick = (x: number, y: number) => {
      const custom = application?.pickAt;
      return custom ? custom(x, y) : viewport.pickAt(x, y);
    };
    /** The pick scene carries the node count of its own graph, if it shows one. */
    const hitAt = (x: number, y: number) => placeHit(pick(x, y), pickWorld.userData['nodeCount'] as number | undefined);
    const constrain = (value: Lyra3dOrbitCamera) => (application?.constrain ? normalizeOrbitCamera(application.constrain(value), value) : value);

    const cell: ViewportState = {
      lost: false, failed: false, restoring: false,
      width: 1, height: 1, allocatedWidth: 0, allocatedHeight: 0,
      style: resolveLyra3dStyle(undefined), orbit: DEFAULT_ORBIT_CAMERA,
      transition: undefined, gesture: undefined, cameraChanged: false, pendingRender: false,
      glowGeneration: 0, glowRequested: false, glowPending: false,
    };
    const glowAllocated = () => cell.allocatedWidth > 0 && cell.allocatedHeight > 0;
    let disposed = false;
    let frame = 0;
    let glowWork: object | undefined;
    let hoverPoint: { x: number; y: number } | undefined;
    /** The last pointer position over the canvas, re-picked after a restored context, new content or a new size. */
    let pointer: { x: number; y: number } | undefined;
    /** The last press. A lifted finger leaves the canvas before the second tap of a double click. */
    let press: { x: number; y: number; time: number } | undefined;
    const recentPress = () => (press && now() - press.time < DOUBLE_CLICK_MS ? press : undefined);
    /** The item last reported; `undefined` once new content made its index meaningless. */
    let hovered: number | null | undefined = null;
    let suppressContextMenu = false;

    const stopInteraction = (preservePointer = false) => {
      const captured = cell.gesture?.id;
      cell.gesture = undefined;
      cell.transition = undefined;
      cell.cameraChanged = false;
      hoverPoint = undefined;
      if (!preservePointer) pointer = undefined;
      suppressContextMenu = false;
      if (frame !== 0) cancelFrame(frame);
      frame = 0;
      if (captured !== undefined) {
        try { canvas.releasePointerCapture(captured); } catch { /* Capture may already be released. */ }
      }
    };
    const releaseGlow = () => { replaceViewportGlow(resources, undefined)?.dispose(); };
    const detachApplication = (removeCanvas: boolean) => {
      if (disposed) return;
      glowWork = undefined;
      disposed = true; cell.glowGeneration++; cell.glowPending = false; cell.glowRequested = false;
      application = undefined;
      const captured = cell.gesture?.id, scheduled = frame;
      cell.gesture = undefined; cell.transition = undefined; cell.cameraChanged = false;
      hoverPoint = undefined; pointer = undefined; hovered = null; suppressContextMenu = false;
      frame = 0; cell.pendingRender = false; cell.restoring = false;
      frameCallbacks.clear();
      let cleanupFailed = false, failure: unknown;
      const cleanup = (run: () => void) => { try { run(); } catch (error) { if (!cleanupFailed) { cleanupFailed = true; failure = error; } } };
      for (const [target, type, listener, listenerOptions] of installedListeners) {
        cleanup(() => target.removeEventListener(type, listener, listenerOptions));
      }
      installedListeners.length = 0; listeners.length = 0;
      if (scheduled !== 0) cleanup(() => cancelFrame(scheduled));
      if (captured !== undefined) {
        try { canvas.releasePointerCapture(captured); } catch { /* Capture may already be released. */ }
      }
      if (removeCanvas) cleanup(() => canvas.remove());
      if (cleanupFailed) throw failure;
    };
    stopInitialization = () => { detachApplication(false); };
    // Host callbacks stay outside the renderer catch so application errors remain observable.
    const renderOperation = (operation: () => void): boolean => {
      let threw = false;
      try { operation(); } catch { threw = true; }
      if (threw) {
        if (!disposed && !cell.failed) {
          cell.failed = true;
          cell.lost = true; cell.restoring = false; cell.glowGeneration++; cell.glowPending = false;
          glowWork = undefined;
          stopInteraction();
          try { releaseGlow(); } catch { /* Preserve the rendering failure and still notify the host. */ }
          invalidateViewportXr(viewport);
          if (!disposed) application?.lost('error', 'Rendering failed.');
        }
        return false;
      }
      return !disposed && !cell.lost;
    };
    const abortGlow = () => { const error = new Error('Glow setup was superseded'); error.name = 'AbortError'; return error; };
    const finishRestore = (generation: number, work: object | undefined) => {
      if (!cell.restoring || disposed || cell.lost || cell.glowPending || generation !== cell.glowGeneration || work !== glowWork) return;
      cell.restoring = false;
      if (pointer && !cell.gesture) hoverPoint = pointer;
      invalidate(); application?.restored?.();
    };
    const syncGlow = async (): Promise<void> => {
      cell.glowGeneration++;
      const work = glowWork = {};
      const generation = cell.glowGeneration, lifetime = getViewportXrLifetimeStamp(viewport);
      const current = () => !disposed && !cell.lost && work === glowWork && generation === cell.glowGeneration &&
        lifetime === getViewportXrLifetimeStamp(viewport);
      let created: Lyra3dGlow | undefined;
      try {
        if (disposed) return;
        if (!cell.glowRequested || cell.style.forcedColors || !glowAllocated() || cell.lost) {
          cell.glowPending = false; releaseGlow(); if (current()) invalidate(); return;
        }
        const existing = resources.glow;
        if (existing) {
          existing.resize(cell.width, cell.height, pixelRatio());
          if (!current() || resources.glow !== existing) throw abortGlow();
          applyCamera();
          if (!current() || resources.glow !== existing) throw abortGlow();
          existing.prepare(scene, camera);
          if (!current() || resources.glow !== existing) throw abortGlow();
          invalidate(); return;
        }
        cell.glowPending = true;
        const module = await (application?.loadGlow ?? loadGlowModule)();
        if (!current()) throw abortGlow();
        if (!module || typeof module.createLyra3dGlow !== 'function') throw new Error('Glow module is unavailable');
        created = module.createLyra3dGlow(renderer);
        if (!current()) throw abortGlow();
        created.resize(cell.width, cell.height, pixelRatio());
        if (!current()) throw abortGlow();
        applyCamera();
        if (!current()) throw abortGlow();
        created.prepare(scene, camera);
        if (!current()) throw abortGlow();
        replaceViewportGlow(resources, created); created = undefined; cell.glowPending = false; invalidate();
      } catch (error) {
        try { created?.dispose(); } catch { /* Preserve the setup error after independent resource cleanup. */ }
        if (work === glowWork && generation === cell.glowGeneration) cell.glowPending = false;
        if (!current()) throw abortGlow();
        renderOperation(() => { throw error; });
        throw error;
      }
    };
    const applyCamera = () => {
      const pose = orbitCameraPose(cell.orbit);
      camera.position.set(...pose.position);
      camera.up.set(...pose.up);
      camera.lookAt(...pose.target);
      camera.near = pose.near;
      camera.far = Math.max(pose.near * 10, cell.orbit.distance * 4 + 1e4);
      camera.aspect = cell.width / cell.height;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    };
    const applyRendererState = () => {
      if (disposed || cell.lost) return;
      const style = cell.style, width = cell.width, height = cell.height;
      const ratio = cappedPixelRatio(width, height, style.devicePixelRatio, maxBackingAxis);
      // The renderer floors each edge, so a very thin viewport is widened to one device pixel
      // instead of getting an empty drawing buffer.
      const edge = (size: number) => size * ratio < 1 ? (1 + 1e-9) / ratio : size;
      // Even assigning the same dimensions clears a canvas. Keep the picture on style-only updates.
      if (!shownView || shownView.width !== width || shownView.height !== height || renderer.getPixelRatio() !== ratio) {
        if (shownView) shown.blank();
        shownView = undefined;
        shrinkBackingHeight(renderer.domElement, Math.floor(edge(height) * ratio));
        renderer.setDrawingBufferSize(edge(width), edge(height), ratio);
      }
      if (disposed || cell.lost || cell.style !== style) return;
      renderer.setClearColor(setColor(clear, style.background), style.background.a);
    };
    const render = (time: number) => {
      if (disposed || cell.lost || cell.restoring || cell.glowPending) return;
      if (cell.transition) {
        const t = Math.min(1, (time - cell.transition.start) / TRANSITION_MS);
        const eased = 1 - Math.pow(1 - t, 3);
        cell.orbit = interpolateOrbit(cell.transition.from, cell.transition.to, eased);
        cell.cameraChanged = true;
        if (t >= 1) {
          cell.orbit = cell.transition.to;
          cell.transition = undefined;
        }
      }
      for (const callback of frameCallbacks) {
        callback(time);
        if (disposed || cell.lost || cell.restoring || cell.glowPending) return;
      }
      applyCamera();
      if (!renderOperation(() => { if (resources.glow) resources.glow.render(scene, camera); else renderer.render(scene, camera); })) return;
      const replaced = shown.pending;
      if (replaced || !viewShown()) shown.drawn();
      shownView = { orbit: cell.orbit, width: cell.width, height: cell.height };
      if (application?.drawn && glowAllocated()) {
        application.drawn();
        if (disposed || cell.lost) return;
      }
      if (cell.cameraChanged) {
        cell.cameraChanged = false;
        application?.camera(cell.orbit);
        if (disposed || cell.lost) return;
      }
      const hovering = hoverPoint && !cell.gesture ? hoverPoint : undefined;
      let point = hovering;
      if (!point && replaced && !cell.gesture?.moved) point = cell.gesture ? press : pointer ?? recentPress();
      if (point && application?.pickAt !== null) {
        const hit = hitAt(point.x, point.y), { item } = hit;
        if (disposed || cell.lost) return;
        shown.record(hit, point.x, point.y);
        if (hovering) hoverPoint = undefined;
        if (hovering && item !== hovered) {
          hovered = item;
          application?.hover(item);
        }
      }
      if (cell.transition) invalidate();
    };
    // After each render one idle frame stays armed, so a host that changes the camera from its own
    // animation-frame callback is drawn in that same frame. A request made from inside an animation
    // frame otherwise lands in the next one, and a per-frame camera writer would render every other frame.
    const tick = (time: number) => {
      frame = 0;
      if (!cell.pendingRender) return;
      cell.pendingRender = false;
      render(time);
      if (!disposed && !cell.lost && frame === 0) frame = scheduleFrame(tick);
    };
    function invalidate(contentChanged?: boolean): void {
      if (disposed || cell.lost) return;
      if (contentChanged === true) {
        // The canvas still shows the content before: its item under a press is read now, once.
        const point = cell.gesture ? press : recentPress();
        if (point && !shown.pending && !cell.gesture?.moved && !cell.restoring && viewShown() && !shown.at(point.x, point.y)) {
          shown.record(hitAt(point.x, point.y), point.x, point.y);
          if (disposed || cell.lost) return;
        }
        shown.replaced();
      }
      if (contentChanged === true && pointer) {
        if (hovered !== null) hovered = undefined;
        if (!cell.gesture) hoverPoint = pointer;
      }
      cell.pendingRender = true;
      if (frame === 0) frame = scheduleFrame(tick);
    }
    const commitUserCamera = (target: Lyra3dOrbitCamera) => {
      if (disposed || cell.lost) return;
      cell.transition = undefined;
      cell.orbit = target;
      cell.cameraChanged = true;
      invalidate();
    };
    const userCamera = (next: Lyra3dOrbitCamera) => {
      if (disposed || cell.lost) return;
      commitUserCamera(constrain(next));
    };
    const pressAt = (x: number, y: number) => {
      pointer = { x, y };
      press = { x, y, time: now() };
    };
    const clickedItem = (x: number, y: number, start?: { x: number; y: number }) => {
      // Only a release may use its own press within the click tolerance. A nearby hover is unrelated.
      const hit = shown.clicked(start?.x ?? x, start?.y ?? y, () => hitAt(x, y));
      if (hit && viewShown()) shown.record(hit, x, y);
      return hit?.item;
    };
    const local = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const { scaleX, scaleY } = clientLayoutScale(rect, cell);
      return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY, scaleX, scaleY };
    };
    const modifiers = (event: MouseEvent, double: boolean): Lyra3dPickModifiers => ({
      shift: event.shiftKey,
      ctrl: event.ctrlKey || event.metaKey,
      double,
    });

    const pointerDown = (event: PointerEvent) => {
      if (disposed || cell.lost || cell.gesture || (event.button !== 0 && event.button !== 1 && event.button !== 2)) return;
      const pan = event.shiftKey || event.button !== 0 || application?.primaryPan?.() === true;
      if (disposed || cell.lost) return;
      const point = pan || application?.pickAt !== null ? local(event) : undefined;
      if (disposed || cell.lost || cell.gesture) return;
      cell.gesture = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        moved: false,
        pan,
        scaleX: point?.scaleX ?? 1,
        scaleY: point?.scaleY ?? 1,
      };
      suppressContextMenu = event.button === 2;
      // A touch has no move before it.
      if (point && application?.pickAt !== null) pressAt(point.x, point.y);
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic pointers have no capture to set.
      }
    };
    const pointerMove = (event: PointerEvent) => {
      if (disposed || cell.lost) return;
      // Without picking there is nothing to hover, so a resting pointer neither measures nor renders.
      const picking = application?.pickAt !== null;
      if (picking) pointer = local(event);
      if (!cell.gesture) {
        if (picking) {
          hoverPoint = pointer;
          invalidate();
        }
        return;
      }
      if (cell.gesture.id !== event.pointerId) return;
      cell.gesture.moved ||= !withinClickSlop(event, cell.gesture);
      const dx = event.clientX - cell.gesture.x, dy = event.clientY - cell.gesture.y;
      cell.gesture.x = event.clientX;
      cell.gesture.y = event.clientY;
      if (!cell.gesture.moved) return;
      userCamera(cell.gesture.pan ? panBy(cell.orbit, dx * cell.gesture.scaleX, dy * cell.gesture.scaleY, { width: cell.width, height: cell.height }) : orbitBy(cell.orbit, dx * ORBIT_RADIANS_PER_PIXEL, -dy * ORBIT_RADIANS_PER_PIXEL));
    };
    const endGesture = (event: PointerEvent, activate: boolean) => {
      const current = cell.gesture;
      if (!current || current.id !== event.pointerId) return;
      cell.gesture = undefined;
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {
        // Already released.
      }
      if (!disposed && !cell.lost && activate && event.button === 0 && !current.moved && application?.pickAt !== null && withinClickSlop(event, current)) {
        const point = local(event);
        const item = clickedItem(point.x, point.y, press);
        if (item !== undefined && !disposed && !cell.lost) application?.pick(item, modifiers(event, false));
      }
    };
    const pointerUp = (event: PointerEvent) => endGesture(event, true);
    const pointerCancel = (event: PointerEvent) => endGesture(event, false);
    const pointerLeave = () => {
      hoverPoint = undefined;
      pointer = undefined;
      if (!disposed && !cell.lost && !cell.gesture && hovered !== null) {
        hovered = null;
        application?.hover(null);
      }
    };
    const doubleClick = (event: MouseEvent) => {
      if (application?.pickAt === null || disposed || cell.lost) return;
      const point = local(event);
      const item = clickedItem(point.x, point.y);
      if (item !== undefined && !disposed && !cell.lost) application?.pick(item, modifiers(event, true));
    };
    const wheel = (event: WheelEvent) => {
      if (disposed || cell.lost || !application?.wheelZoom?.(event)) return;
      if (disposed || cell.lost) return;
      event.preventDefault();
      const delta = Math.min(300, Math.max(-300, Number.isFinite(event.deltaY) ? event.deltaY : 0));
      const factor = Math.exp(delta * 0.002);
      if (zoomAnchor === 'center') {
        userCamera(zoomBy(cell.orbit, factor));
        return;
      }
      const point = local(event);
      commitUserCamera(zoomAt(cell.orbit, factor, point, { width: cell.width, height: cell.height }, constrain));
    };
    const contextMenu = (event: MouseEvent) => {
      if (!suppressContextMenu) return;
      suppressContextMenu = false;
      event.preventDefault();
    };
    const contextLost = () => {
      if (disposed || cell.lost) return;
      cell.lost = true;
      glowWork = undefined;
      invalidateViewportXr(viewport);
      cell.restoring = false; cell.glowGeneration++; cell.glowPending = false;
      stopInteraction(true);
      let cleanupError: unknown, cleanupFailed = false;
      try { releaseGlow(); } catch (error) { cleanupFailed = true; cleanupError = error; }
      if (!disposed) application?.lost('context-lost');
      if (cleanupFailed) throw cleanupError;
    };
    const contextRestored = () => {
      // The renderer restores its programs and buffers itself, but not renderer-level state such as
      // the clear color, so every setting is applied again before the first restored frame.
      if (disposed || cell.failed || !cell.lost) return;
      cell.lost = false;
      // The restored canvas is blank.
      shown.blank();
      shownView = undefined;
      invalidateViewportXr(viewport);
      if (!renderOperation(applyRendererState)) return;
      cell.restoring = cell.glowRequested && !cell.style.forcedColors && glowAllocated();
      try { application?.onRestore?.(); }
      catch (error) { renderOperation(() => { throw error; }); throw error; }
      if (disposed || cell.lost) return;
      if (cell.glowRequested && !cell.style.forcedColors && glowAllocated()) {
        cell.restoring = true;
        const pending = syncGlow(), active = cell.glowGeneration, work = glowWork;
        void pending.then(() => finishRestore(active, work), () => { /* Current failure reports lost; stale work has no owner. */ });
        return;
      }
      cell.restoring = false;
      // The item under a resting pointer is checked again against the restored pick scene.
      if (pointer && !cell.gesture) hoverPoint = pointer;
      invalidate();
      application?.restored?.();
    };
    const listeners: [EventTarget, string, EventListener, AddEventListenerOptions?][] = [
      [canvas, 'pointerdown', pointerDown as EventListener],
      [canvas, 'pointermove', pointerMove as EventListener],
      [canvas, 'pointerup', pointerUp as EventListener],
      [canvas, 'pointercancel', pointerCancel as EventListener],
      [canvas, 'lostpointercapture', pointerCancel as EventListener],
      [canvas, 'pointerleave', pointerLeave],
      [canvas, 'dblclick', doubleClick as EventListener],
      [canvas, 'wheel', wheel as EventListener, { passive: false }],
      [canvas, 'contextmenu', contextMenu as EventListener],
      [canvas, 'webglcontextlost', contextLost],
      [canvas, 'webglcontextrestored', contextRestored],
    ];
    const viewport: Lyra3dViewport = {
      canvas,
      renderer,
      scene,
      world,
      pickScene,
      pickWorld,
      camera,
      software,
      get width() {
        return cell.width;
      },
      get height() {
        return cell.height;
      },
      get orbit() {
        return cell.orbit;
      },
      get style() {
        return cell.style;
      },
      get lost() {
        return cell.lost || cell.restoring;
      },
      get disposed() {
        return disposed;
      },
      setOrbit(next) {
        if (disposed) return;
        cell.transition = undefined;
        cell.cameraChanged = false;
        cell.orbit = normalizeOrbitCamera(next, cell.orbit);
        invalidate();
      },
      transitionTo(next) {
        if (disposed || cell.lost) return;
        const target = constrain(normalizeOrbitCamera(next, cell.orbit));
        if (disposed || cell.lost) return;
        if (cell.style.reducedMotion) {
          cell.transition = undefined;
          cell.orbit = target;
          cell.cameraChanged = true;
          invalidate();
          return;
        }
        cell.transition = { from: cell.orbit, to: target, start: now() };
        invalidate();
      },
      setStyle(next) {
        const wasForced = cell.style.forcedColors;
        cell.style = resolveLyra3dStyle(next);
        if (cell.style.reducedMotion && cell.transition) {
          cell.orbit = cell.transition.to;
          cell.transition = undefined;
          cell.cameraChanged = true;
        }
        if (!disposed && !cell.lost) renderOperation(applyRendererState);
        if (!disposed && cell.glowRequested && wasForced !== cell.style.forcedColors) {
          const pending = syncGlow(), active = cell.glowGeneration, work = glowWork;
          void pending.then(() => finishRestore(active, work), () => {});
        }
        else if (resources.glow && !disposed && !cell.lost) renderOperation(() => resources.glow?.resize(cell.width, cell.height, pixelRatio()));
        invalidate();
        return cell.style;
      },
      async setGlow(enabled) {
        if (typeof enabled !== 'boolean') throw new TypeError('Glow must be a boolean');
        if (disposed) return;
        cell.glowRequested = enabled;
        const pending = syncGlow(), active = cell.glowGeneration, work = glowWork;
        await pending; finishRestore(active, work);
      },
      resize(nextWidth, nextHeight) {
        const wasAllocated = glowAllocated(), { width: previousWidth, height: previousHeight } = cell;
        if (Number.isFinite(nextWidth)) { cell.allocatedWidth = Math.max(0, Math.round(nextWidth)); cell.width = Math.max(1, cell.allocatedWidth); }
        if (Number.isFinite(nextHeight)) { cell.allocatedHeight = Math.max(0, Math.round(nextHeight)); cell.height = Math.max(1, cell.allocatedHeight); }
        if (!disposed && !cell.lost) renderOperation(() => {
          applyRendererState();
          if (!disposed && !cell.lost && glowAllocated()) resources.glow?.resize(cell.width, cell.height, pixelRatio());
        });
        if (!disposed && cell.glowRequested && wasAllocated !== glowAllocated()) {
          const pending = syncGlow(), active = cell.glowGeneration, work = glowWork;
          void pending.then(() => finishRestore(active, work), () => {});
        }
        if (pointer && !cell.gesture && (cell.width !== previousWidth || cell.height !== previousHeight)) hoverPoint = pointer;
        invalidate();
      },
      invalidate,
      onFrame(callback) {
        if (disposed) return () => {};
        frameCallbacks.add(callback);
        return () => frameCallbacks.delete(callback);
      },
      clickedItem(x, y) {
        pressAt(x, y);
        return clickedItem(x, y);
      },
      pickAt(x, y) {
        if (disposed || cell.lost || cell.restoring) return null;
        applyCamera();
        let item: number | null = null;
        return renderOperation(() => { item = resources.picker?.read(pickScene, camera, x, y, cell.width, cell.height) ?? null; }) ? item : null;
      },
      project(point) {
        return projectOrbitPoint(point, cell.orbit, { width: cell.width, height: cell.height });
      },
      renderNow() {
        if (frame !== 0) cancelFrame(frame);
        frame = 0; cell.pendingRender = false;
        render(now());
      },
      dispose() {
        unregisterViewportXr(viewport);
        if (disposed) return;
        let failure: unknown; let threw = false;
        const cleanup = (run: () => void) => { try { run(); } catch (error) { if (!threw) { threw = true; failure = error; } } };
        cleanup(() => detachApplication(false));
        if (!resources.transferred) {
          cleanup(() => retireViewportExtras(resources));
          cleanup(() => renderer.dispose());
          // Frees the GPU context now instead of at garbage collection; pages hold only a few at once.
          cleanup(() => releaseContext(gl));
          cleanup(() => restoreViewportContextMethods(resources));
        }
        cleanup(() => canvas.remove());
        if (threw) throw failure;
      },
    };
    for (const entry of listeners) {
      installedListeners.push(entry);
      const [target, type, listener, listenerOptions] = entry;
      target.addEventListener(type, listener, listenerOptions);
    }
    container.append(canvas);
    applyRendererState();
    applyCamera();
    application?.rendering?.({ software });
    registerViewportXr(viewport, resources, {}, () => { detachApplication(true); });
    return viewport;
  } catch (error) {
    // No caller received the viewport, so release every acquired resource independently while
    // preserving the initialization or application callback error that made mounting fail.
    application = undefined;
    try { stopInitialization?.(); } catch { /* Continue with native resource cleanup. */ }
    for (const [target, type, listener, listenerOptions] of installedListeners) {
      try { target.removeEventListener(type, listener, listenerOptions); } catch { /* Continue detaching. */ }
    }
    installedListeners.length = 0;
    try { if (ownedResources) retireViewportExtras(ownedResources); else ownedPicker?.dispose(); } catch { /* Renderer and context still need release. */ }
    try { renderer.dispose(); } catch { /* The WebGL context remains independently owned. */ }
    try { releaseContext(ownedContext); } catch { /* Preserve the original failure. */ }
    try { if (ownedResources) restoreViewportContextMethods(ownedResources); else restoreContextMethods(); } catch { /* Preserve the original failure. */ }
    try { canvas.remove(); } catch { /* Preserve the original failure. */ }
    throw error;
  }
}
