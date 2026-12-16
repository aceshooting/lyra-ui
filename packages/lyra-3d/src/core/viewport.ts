import {
  Color,
  Group,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  WebGLRenderer,
} from 'three';
import type { Lyra3dHost, Lyra3dPickModifiers, Lyra3dStyle, Lyra3dWorldPoint } from './contract.js';
import {
  DEFAULT_ORBIT_CAMERA,
  LYRA_3D_FIELD_OF_VIEW,
  interpolateOrbit,
  normalizeOrbitCamera,
  orbitBy,
  orbitCameraPose,
  panBy,
  projectOrbitPoint,
  zoomBy,
  type Lyra3dOrbitCamera,
  type Lyra3dProjectedPoint,
} from './orbit.js';
import { Lyra3dIdPicker } from './picking.js';
import { guardContextEpoch } from './context-epoch.js';
import { resolveLyra3dStyle, type Lyra3dRgba, type ResolvedLyra3dStyle } from './style.js';
import type { Lyra3dGlow } from './glow.js';
import {
  createViewportResources, replaceViewportGlow, restoreViewportContextMethods, retireViewportExtras,
  type ViewportResourceRecord,
} from './viewport-resources.js';
import { getViewportXrLifetimeStamp, invalidateViewportXr, registerViewportXr, unregisterViewportXr } from './viewport-xr.js';
import { registerViewportTransaction, unregisterViewportTransaction, type ViewportTransactionCell } from './viewport-transaction.js';

/** Thrown by {@link createLyra3dViewport} when the browser cannot create a WebGL2 context. */
export class Lyra3dUnsupportedError extends Error {
  readonly code = 'webgl-unavailable';
  constructor(message = 'WebGL2 is not available.') {
    super(message);
    this.name = 'Lyra3dUnsupportedError';
  }
}

/** Pointer movement, in CSS pixels, below which a press counts as a click rather than a drag. */
const CLICK_SLOP = 5;
const ORBIT_RADIANS_PER_PIXEL = 0.008;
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

export interface Lyra3dViewportOptions {
  readonly antialias?: boolean;
  /** Evaluated at primary press: true pans instead of orbiting. Missing or false keeps orbit. */
  readonly primaryPan?: () => boolean;
  /** Whether a wheel event zooms; by default the page keeps scrolling over the view. */
  readonly wheelZoom?: (event: WheelEvent) => boolean;
  /**
   * Item under a CSS-pixel point, used for hover and activation. Defaults to
   * {@link Lyra3dViewport.pickAt}; `null` turns hover and activation off.
   */
  readonly pick?: ((x: number, y: number) => number | null) | null;
  /** Applies camera limits after every gesture (zoom range, locked pitch). */
  readonly constrain?: (camera: Lyra3dOrbitCamera) => Lyra3dOrbitCamera;
  /** Runs after a restored context got its renderer state back, before {@link Lyra3dHost.restored}. */
  readonly onRestore?: () => void;
}

/** Injectable module loading for deterministic viewport lifecycle checks. */
export interface Lyra3dViewportServices {
  readonly loadGlow?: () => Promise<Pick<typeof import('./glow.js'), 'createLyra3dGlow'>>;
}

export interface Lyra3dViewport {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  /** Add content here in world units; it is mirrored on `y` to keep the y-down convention. */
  readonly world: Group;
  /** A scene for id-colored pick meshes, mirrored like {@link Lyra3dViewport.world}. */
  readonly pickScene: Scene;
  readonly pickWorld: Group;
  readonly camera: PerspectiveCamera;
  /**
   * Whether the context renders in software: the browser refused a context without a major
   * performance caveat, or the renderer names a software rasterizer.
   */
  readonly software: boolean;
  readonly width: number;
  readonly height: number;
  readonly orbit: Lyra3dOrbitCamera;
  readonly style: ResolvedLyra3dStyle;
  readonly lost: boolean;
  readonly disposed: boolean;
  /** Moves the camera without notifying the host, cancelling a running transition. */
  setOrbit(camera: Lyra3dOrbitCamera): void;
  /** Moves to `camera`, animated unless the style asks for reduced motion; the host is notified. */
  transitionTo(camera: Lyra3dOrbitCamera): void;
  setStyle(style: Lyra3dStyle): ResolvedLyra3dStyle;
  /** Enables a lazily loaded static halo. False releases its render targets. */
  setGlow(enabled: boolean): Promise<void>;
  resize(width: number, height: number): void;
  /** Schedules one render on the next animation frame. */
  invalidate(): void;
  /** Runs `callback` before every render; returns an unsubscribe function. */
  onFrame(callback: (time: number) => void): () => void;
  /** The item at a CSS-pixel point in {@link Lyra3dViewport.pickScene}, rendered now. */
  pickAt(x: number, y: number): number | null;
  project(point: Lyra3dWorldPoint): Lyra3dProjectedPoint | null;
  /** Renders immediately (tests, and engines that need a synchronous frame). */
  renderNow(): void;
  dispose(): void;
}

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
  loadGlow: Lyra3dViewportServices['loadGlow'];
}

/** Largest backing store edge the viewport requests, whatever the GPU reports. */
export const LYRA_3D_MAX_BACKING_AXIS = 8192;
/** Largest backing store area, in device pixels, the viewport requests (8192 by 4096). */
export const LYRA_3D_MAX_BACKING_PIXELS = 33_554_432;
// WebGL 2 guarantees at least 2048 for every one of these limits.
const WEBGL2_MIN_LIMIT = 2048;

function backingStoreAxisLimit(gl: WebGL2RenderingContext): number {
  let limit = LYRA_3D_MAX_BACKING_AXIS;
  const take = (value: unknown) => {
    if (typeof value === 'number' && Number.isFinite(value)) limit = Math.min(limit, Math.max(WEBGL2_MIN_LIMIT, Math.floor(value)));
  };
  try {
    const dims: unknown = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    if (dims && typeof dims === 'object' && 'length' in dims) { const pair = dims as ArrayLike<unknown>; take(pair[0]); take(pair[1]); }
    take(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    take(gl.getParameter(gl.MAX_TEXTURE_SIZE));
  } catch { return 4096; }
  return limit;
}

/**
 * The device pixel ratio actually used for a `width` by `height` CSS-pixel viewport: `requested`
 * lowered until neither backing store edge exceeds `maxAxis` and the area stays within
 * {@link LYRA_3D_MAX_BACKING_PIXELS}. Logical (CSS) coordinates are unaffected.
 */
export function cappedPixelRatio(width: number, height: number, requested: number, maxAxis = LYRA_3D_MAX_BACKING_AXIS): number {
  const w = Math.min(Number.MAX_VALUE, Math.max(1, width)), h = Math.min(Number.MAX_VALUE, Math.max(1, height));
  // Separate roots: the product of two large finite sizes would overflow.
  const ratio = Math.min(requested, maxAxis / w, maxAxis / h, Math.sqrt(LYRA_3D_MAX_BACKING_PIXELS) / Math.sqrt(w) / Math.sqrt(h));
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

/**
 * The factors that turn client (transformed) pixel distances into the viewport's layout pixels.
 * Pickers, projection and panning work in the size the host passed to `resize()`, so a CSS
 * transform such as `scale()` is divided out.
 */
export function clientLayoutScale(rect: { readonly width: number; readonly height: number }, size: { readonly width: number; readonly height: number }): { scaleX: number; scaleY: number } {
  const factor = (layout: number, client: number) => {
    const value = client > 0 && Number.isFinite(client) ? layout / client : 1;
    return Number.isFinite(value) && value > 0 ? value : 1;
  };
  return { scaleX: factor(size.width, rect.width), scaleY: factor(size.height, rect.height) };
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
  }, options.antialias);
}

// Nested work sees only this clearable callback cell, never the caller's host/options/services bags.
function createViewport(container: HTMLElement, application: ViewportApplication | undefined, antialias: boolean | undefined): Lyra3dViewport {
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
    const maxBackingAxis = backingStoreAxisLimit(gl);
    /** The style's ratio, lowered so the backing store stays within GPU limits and a pixel budget. */
    const pixelRatio = (): number => cappedPixelRatio(cell.width, cell.height, cell.style.devicePixelRatio, maxBackingAxis);
    const frameCallbacks = new Set<(time: number) => void>();
    const pick = (x: number, y: number) => {
      const custom = application?.pickAt;
      return custom ? custom(x, y) : viewport.pickAt(x, y);
    };
    const constrain = (value: Lyra3dOrbitCamera) => (application?.constrain ? normalizeOrbitCamera(application.constrain(value), value) : value);

    const cell: ViewportTransactionCell = {
      active: true, lost: false, failed: false, restoring: false,
      epoch: 0, sizeEpoch: 0, cameraEpoch: 0, styleEpoch: 0,
      width: 1, height: 1, allocatedWidth: 0, allocatedHeight: 0,
      style: resolveLyra3dStyle(undefined), orbit: DEFAULT_ORBIT_CAMERA,
      transition: undefined, gesture: undefined, cameraChanged: false, pendingRender: false,
      pendingEffects: undefined, pendingReducedMotion: undefined,
      glowGeneration: 0, glowRequested: false, glowPending: false,
    };
    const advance = (key: 'epoch' | 'sizeEpoch' | 'cameraEpoch' | 'styleEpoch' | 'glowGeneration') => {
      if (Number.isSafeInteger(cell[key]) && cell[key] < Number.MAX_SAFE_INTEGER) cell[key]++;
      else cell.active = false;
    };
    const glowAllocated = () => cell.allocatedWidth > 0 && cell.allocatedHeight > 0;
    let disposed = false;
    let frame = 0;
    let effectsInProgress = false;
    let glowWork: object | undefined;
    let hoverPoint: { x: number; y: number } | undefined;
    /** The last pointer position over the canvas, re-picked after a restored context. */
    let pointer: { x: number; y: number } | undefined;
    let hovered: number | null = null;
    let suppressContextMenu = false;

    const stopInteraction = (preservePointer = false) => {
      const captured = cell.gesture?.id;
      cell.gesture = undefined;
      if (cell.transition) advance('cameraEpoch');
      cell.pendingReducedMotion = undefined;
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
      unregisterViewportTransaction(viewport);
      if (disposed) return;
      glowWork = undefined;
      cell.active = false; cell.pendingEffects = undefined; cell.pendingReducedMotion = undefined;
      disposed = true; advance('glowGeneration'); cell.glowPending = false; cell.glowRequested = false;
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
          cell.lost = true; cell.restoring = false; advance('epoch'); advance('glowGeneration'); cell.glowPending = false;
          cell.pendingEffects = undefined; glowWork = undefined;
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
      advance('glowGeneration');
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
    const applyRendererState = (valid?: () => boolean) => {
      const style = cell.style, sizeEpoch = cell.sizeEpoch, styleEpoch = cell.styleEpoch;
      const current = () => !disposed && !cell.lost && cell.style === style &&
        cell.sizeEpoch === sizeEpoch && cell.styleEpoch === styleEpoch && (valid?.() ?? true);
      if (!current()) return;
      const ratio = cappedPixelRatio(cell.width, cell.height, style.devicePixelRatio, maxBackingAxis);
      renderer.setPixelRatio(ratio);
      if (!current()) return;
      // The renderer floors each edge, so a very thin viewport is widened to one device pixel
      // instead of getting an empty drawing buffer.
      const edge = (size: number) => size * ratio < 1 ? (1 + 1e-9) / ratio : size;
      renderer.setSize(edge(cell.width), edge(cell.height), false);
      if (!current()) return;
      renderer.setClearColor(setColor(clear, style.background), style.background.a);
    };
    const flushEffects = (): boolean => {
      if (disposed || cell.lost) return false;
      const pending = cell.pendingEffects;
      if (!pending) return true;
      cell.pendingEffects = undefined;
      const current = () => !disposed && !cell.lost &&
        pending.lifetime === getViewportXrLifetimeStamp(viewport) &&
        pending.styleEpoch === cell.styleEpoch && pending.glowGeneration === cell.glowGeneration;
      if (!current()) return false;
      const outerEffects = effectsInProgress;
      effectsInProgress = true;
      try {
        if (!renderOperation(() => applyRendererState(current))) return false;
        if (!current()) return !disposed && !cell.lost && !cell.pendingEffects;
        if (cell.glowRequested || cell.glowPending || resources.glow) {
          const setup = syncGlow(), generation = cell.glowGeneration, work = glowWork;
          void setup.then(() => finishRestore(generation, work), () => {});
        }
        return !disposed && !cell.lost && !cell.pendingEffects;
      } finally { effectsInProgress = outerEffects; }
    };
    const render = (time: number) => {
      if (!flushEffects() || cell.restoring || cell.glowPending) return;
      const completion = cell.pendingReducedMotion;
      cell.pendingReducedMotion = undefined;
      if (completion && completion.transition === cell.transition && completion.styleEpoch === cell.styleEpoch) {
        cell.orbit = completion.transition.to;
        cell.transition = undefined;
        cell.cameraChanged = true;
        advance('cameraEpoch');
      }
      if (cell.transition) {
        advance('cameraEpoch');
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
        if (disposed || cell.lost || cell.restoring || cell.glowPending || cell.pendingEffects) return;
      }
      applyCamera();
      if (!renderOperation(() => { if (resources.glow) resources.glow.render(scene, camera); else renderer.render(scene, camera); }) || cell.pendingEffects) return;
      if (cell.cameraChanged) {
        cell.cameraChanged = false;
        application?.camera(cell.orbit);
        if (disposed || cell.lost || cell.pendingEffects) return;
      }
      if (hoverPoint && !cell.gesture && application?.pickAt !== null) {
        const item = pick(hoverPoint.x, hoverPoint.y);
        if (disposed || cell.lost || cell.pendingEffects) return;
        hoverPoint = undefined;
        if (item !== hovered) {
          hovered = item;
          application?.hover(item);
        }
      }
      if (!cell.pendingEffects && cell.transition) invalidate();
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
    function invalidate(): void {
      if (disposed || cell.lost) return;
      cell.pendingRender = true;
      if (frame === 0) frame = scheduleFrame(tick);
    }
    const userCamera = (next: Lyra3dOrbitCamera) => {
      if (disposed || cell.lost) return;
      const target = constrain(next);
      if (disposed || cell.lost) return;
      cell.pendingReducedMotion = undefined;
      advance('cameraEpoch');
      cell.transition = undefined;
      cell.orbit = target;
      cell.cameraChanged = true;
      invalidate();
    };
    const local = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const { scaleX, scaleY } = clientLayoutScale(rect, cell);
      return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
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
      const { scaleX, scaleY } = pan ? clientLayoutScale(canvas.getBoundingClientRect(), cell) : { scaleX: 1, scaleY: 1 };
      if (disposed || cell.lost || cell.gesture) return;
      cell.gesture = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        moved: false,
        pan,
        scaleX,
        scaleY,
      };
      suppressContextMenu = event.button === 2;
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
      cell.gesture.moved ||= Math.hypot(event.clientX - cell.gesture.startX, event.clientY - cell.gesture.startY) > CLICK_SLOP;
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
      if (!disposed && !cell.lost && activate && event.button === 0 && !current.moved && application?.pickAt !== null) {
        const point = local(event);
        const item = pick(point.x, point.y);
        if (!disposed && !cell.lost) application?.pick(item, modifiers(event, false));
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
      const item = pick(point.x, point.y);
      if (!disposed && !cell.lost) application?.pick(item, modifiers(event, true));
    };
    const wheel = (event: WheelEvent) => {
      if (disposed || cell.lost || !application?.wheelZoom?.(event)) return;
      if (disposed || cell.lost) return;
      event.preventDefault();
      const delta = Math.min(300, Math.max(-300, Number.isFinite(event.deltaY) ? event.deltaY : 0));
      userCamera(zoomBy(cell.orbit, Math.exp(delta * 0.002)));
    };
    const contextMenu = (event: MouseEvent) => {
      if (!suppressContextMenu) return;
      suppressContextMenu = false;
      event.preventDefault();
    };
    const contextLost = () => {
      if (disposed || cell.lost) return;
      cell.lost = true;
      advance('epoch'); cell.pendingEffects = undefined; glowWork = undefined;
      invalidateViewportXr(viewport);
      cell.restoring = false; advance('glowGeneration'); cell.glowPending = false;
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
      advance('epoch'); cell.pendingEffects = undefined; cell.pendingReducedMotion = undefined;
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
        cell.pendingReducedMotion = undefined;
        advance('cameraEpoch');
        cell.transition = undefined;
        cell.cameraChanged = false;
        cell.orbit = normalizeOrbitCamera(next, cell.orbit);
        invalidate();
      },
      transitionTo(next) {
        if (disposed || cell.lost) return;
        const target = constrain(normalizeOrbitCamera(next, cell.orbit));
        if (disposed || cell.lost) return;
        cell.pendingReducedMotion = undefined;
        advance('cameraEpoch');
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
        const wasForced = cell.style.forcedColors, deferred = cell.pendingEffects !== undefined || effectsInProgress;
        cell.style = resolveLyra3dStyle(next);
        advance('styleEpoch');
        cell.pendingEffects = undefined; cell.pendingReducedMotion = undefined;
        if (cell.style.reducedMotion && cell.transition) {
          advance('cameraEpoch');
          cell.orbit = cell.transition.to;
          cell.transition = undefined;
          cell.cameraChanged = true;
        }
        if (!disposed && !cell.lost) renderOperation(applyRendererState);
        if (!disposed && cell.glowRequested && (wasForced !== cell.style.forcedColors || deferred)) {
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
        if (cell.pendingEffects || effectsInProgress) {
          cell.pendingEffects = undefined;
          if (!cell.lost && !renderOperation(applyRendererState)) return;
          if (disposed || cell.lost) return;
        }
        const pending = syncGlow(), active = cell.glowGeneration, work = glowWork;
        await pending; finishRestore(active, work);
      },
      resize(nextWidth, nextHeight) {
        const wasAllocated = glowAllocated(), oldWidth = cell.allocatedWidth, oldHeight = cell.allocatedHeight;
        if (Number.isFinite(nextWidth)) { cell.allocatedWidth = Math.max(0, Math.round(nextWidth)); cell.width = Math.max(1, cell.allocatedWidth); }
        if (Number.isFinite(nextHeight)) { cell.allocatedHeight = Math.max(0, Math.round(nextHeight)); cell.height = Math.max(1, cell.allocatedHeight); }
        if (oldWidth !== cell.allocatedWidth || oldHeight !== cell.allocatedHeight) advance('sizeEpoch');
        if (cell.pendingEffects) { flushEffects(); invalidate(); return; }
        if (!disposed && !cell.lost) renderOperation(() => {
          applyRendererState();
          if (!disposed && !cell.lost && glowAllocated()) resources.glow?.resize(cell.width, cell.height, pixelRatio());
        });
        if (!disposed && cell.glowRequested && wasAllocated !== glowAllocated()) {
          const pending = syncGlow(), active = cell.glowGeneration, work = glowWork;
          void pending.then(() => finishRestore(active, work), () => {});
        }
        invalidate();
      },
      invalidate,
      onFrame(callback) {
        if (disposed) return () => {};
        frameCallbacks.add(callback);
        return () => frameCallbacks.delete(callback);
      },
      pickAt(x, y) {
        if (!flushEffects() || cell.restoring) return null;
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
        unregisterViewportTransaction(viewport);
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
    registerViewportTransaction(viewport, cell);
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
