import type { Group, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Lyra3dStyle, Lyra3dWorldPoint } from './contract.js';
import type { Lyra3dOrbitCamera, Lyra3dProjectedPoint, Lyra3dZoomAnchor } from './orbit.js';
import type { ResolvedLyra3dStyle } from './style.js';

export interface Lyra3dViewportOptions {
  readonly antialias?: boolean;
  /** Evaluated at primary press: true pans instead of orbiting. Missing or false keeps orbit. */
  readonly primaryPan?: () => boolean;
  /** Whether a wheel event zooms; by default the page keeps scrolling over the view. */
  readonly wheelZoom?: (event: WheelEvent) => boolean;
  /**
   * Where wheel zooming anchors the view (`'pointer'` by default). `'pointer'` keeps the point
   * under the pointer on the target plane fixed on screen; `'center'` zooms toward the viewport
   * center.
   */
  readonly zoomAnchor?: Lyra3dZoomAnchor;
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
  /**
   * Schedules one render on the next animation frame. After `true` (new content) that render also
   * reports the item under a resting pointer again, even if it has the same index as before. Call it
   * before the change: the item under a press in progress is read from the content still shown.
   */
  invalidate(contentChanged?: boolean): void;
  /** Runs `callback` before every render; returns an unsubscribe function. */
  onFrame(callback: (time: number) => void): () => void;
  /** The item at a CSS-pixel point in {@link Lyra3dViewport.pickScene}, rendered now. */
  pickAt(x: number, y: number): number | null;
  /** The item a press at a CSS-pixel point means, or `undefined` while new content waits for its
   *  frame and the canvas shows another item there. */
  clickedItem?(x: number, y: number): number | null | undefined;
  project(point: Lyra3dWorldPoint): Lyra3dProjectedPoint | null;
  /** Renders immediately (tests, and engines that need a synchronous frame). */
  renderNow(): void;
  dispose(): void;
}
