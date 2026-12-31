/**
 * Clean-room zero-dependency raw WebGL2 graph engine (`@aceshooting/lyra-3d/graph-gl2`).
 * Renders up to 200k nodes and 1M edges in 2 instanced draw calls backed by `RGBA32F` data
 * textures, with compile-time specialized shaders, flat cached uniform locations, persistent
 * half-res FBO + non-blocking async PBO/fenceSync hover picking, and a hybrid transparent 2D
 * canvas overlay for crisp Unicode/RTL labels & WCAG focus rings.
 */

import {
  LYRA_3D_CONTRACT,
  Lyra3dUnsupportedError,
  type Lyra3dEngine,
  type Lyra3dHost,
  type Lyra3dScreenPoint,
  type Lyra3dState,
  type Lyra3dWorldPoint,
} from '../core/contract.js';
import { disposeAll } from '../core/dispose.js';
import { createShownItem, placeHit, withinClickSlop, type PlaceHit } from '../core/shown-item.js';
import {
  DEFAULT_ORBIT_CAMERA,
  LYRA_3D_FIELD_OF_VIEW,
  LYRA_3D_WORLD_LIMIT,
  focusOrbitCamera,
  normalizeOrbitCamera,
  orbitBy,
  orbitNearPlane,
  panBy,
  projectOrbitPoint,
  zoomAt,
  zoomBy,
  type Lyra3dOrbitCamera,
  type Lyra3dZoomAnchor,
} from '../core/orbit.js';
import {
  DEFAULT_LYRA_3D_STYLE,
  resolveLyra3dStyle,
  snapshotLyra3dStyle,
  type Lyra3dRgba,
  type ResolvedLyra3dStyle,
} from '../core/style.js';
import { copyTypedArray, inspectTypedArray } from '../core/typed-arrays.js';
import {
  LYRA_3D_MAX_BACKING_AXIS,
  backingStoreAxisLimit,
  cappedPixelRatio,
  clientLayoutScale,
  shrinkBackingHeight,
} from '../core/viewport-sizing.js';
import { changedVisualRows, snapshotVisualState } from '../core/visual-state.js';
import {
  admitGraphDirectedMask,
  admitGraphLabelRows,
  graphDecorationMode,
  isGraphDirectedValue,
  type GraphNodeLabelsMode,
} from '../graph/decoration-admission.js';
import {
  admitGraphSpatialAppearance,
  validateGraphSpatialSizes,
  type GraphSpatialAppearance,
} from '../graph/spatial-appearance.js';
import { fitGraphCamera } from '../graph/graph-fit.js';
import type { GraphLayoutPinUpdate } from '../graph/types.js';
import {
  EdgeDataTexture,
  GL2_FLOATS_PER_ITEM,
  GL2_STATE_DIMMED,
  GL2_STATE_SELECTED,
  NodeDataTexture,
  packEdgeDashes,
  packEdgeFlags,
  packRgb24,
} from './gl2-data-texture.js';
import {
  compileGl2EdgeLineProgram,
  compileGl2EdgeProgram,
  compileGl2NodePickProgram,
  compileGl2NodeProgram,
  EDGE_CURVE_SEGMENTS,
  type BoundGl2Program,
  type Gl2EdgeDefine,
  type Gl2EdgeLineUniforms,
  type Gl2EdgeUniforms,
  type Gl2NodePickUniforms,
  type Gl2NodeUniforms,
} from './gl2-shaders.js';
import { Gl2Picker } from './gl2-picking.js';
import { Gl2LabelOverlay } from './gl2-labels.js';

export type GraphGl2NodeLabelsMode = GraphNodeLabelsMode;

export interface GraphGl2DecorationData {
  readonly labels?: readonly string[];
  readonly nodeLabels?: GraphGl2NodeLabelsMode;
  readonly directed?: Uint8Array;
}

/** The paint of `/graph` without custom node meshes, which this engine cannot draw. */
export interface GraphGl2SpatialAppearance extends Omit<GraphSpatialAppearance, 'nodeMeshes'> {
  readonly nodeMeshes?: never;
}

export interface GraphGl2Data extends GraphGl2DecorationData {
  readonly nodeCount: number;
  readonly source: Uint32Array;
  readonly target: Uint32Array;
  readonly positions?: Float32Array;
  readonly sizes?: Float32Array;
  readonly spatialAppearance?: GraphGl2SpatialAppearance;
  readonly categories?: Uint16Array;
  readonly options?: { readonly seed?: number };
}

export interface GraphGl2Appearance extends GraphGl2DecorationData {
  readonly spatialAppearance?: GraphGl2SpatialAppearance;
}

export interface GraphGl2EngineOptions {
  /** Opt in to wheel zooming on the canvas; returning true prevents page scrolling. */
  readonly wheelZoom?: (event: WheelEvent) => boolean;
  /**
   * Where wheel zooming anchors the view (`'pointer'` by default). `'pointer'` keeps the point
   * under the pointer on the target plane fixed on screen; `'center'` zooms toward the viewport
   * center.
   */
  readonly zoomAnchor?: Lyra3dZoomAnchor;
}

export interface GraphGl2Engine extends Lyra3dEngine<GraphGl2Data, Lyra3dOrbitCamera> {
  setPins(update: GraphLayoutPinUpdate): void;
  setAppearance(appearance: GraphGl2Appearance): void;
}

const ORBIT_RADIANS_PER_PIXEL = 0.008;
const BATCH_THRESHOLD = 64;
const EDGE_PICK_THRESHOLD = 1024;
const NODE_BATCH_SIZE = 512;
const EDGE_BATCH_SIZE = 256;
const CURVED_BATCH_SIZE = 64;
const LINE_BATCH_SIZE = 512;
const CAMERA_MOTION_WINDOW_MS = 120;
const CAMERA_LABEL_SETTLE_MS = 120;
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|lavapipe|software|microsoft basic render/iu;

const FOCAL_LENGTH = 1 / Math.tan(LYRA_3D_FIELD_OF_VIEW * 0.5);

/** @internal Builds the exact column-major 4x4 projection*view matrix matching `projectOrbitPoint()`. */
export function buildOrbitViewProj(
  camera: Lyra3dOrbitCamera,
  width: number,
  height: number,
  out: Float32Array = new Float32Array(16),
): Float32Array {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;
  const sx = FOCAL_LENGTH / aspect;
  const syProj = -FOCAL_LENGTH;
  const near = orbitNearPlane(camera);
  const far = Math.max(near * 100, camera.distance * 8, 1000);
  const invRange = 1 / (far - near);
  const a = (far + near) * invRange;
  const b = (-2 * far * near) * invRange;

  const cy = Math.cos(camera.yaw);
  const sy = Math.sin(camera.yaw);
  const cp = Math.cos(camera.pitch);
  const sp = Math.sin(camera.pitch);
  const tx = camera.target.x;
  const ty = camera.target.y;
  const tz = camera.target.z;

  const rx0 = cy;
  const rx1 = 0;
  const rx2 = -sy;
  const rx3 = -cy * tx + sy * tz;

  const ry0 = -sp * sy;
  const ry1 = cp;
  const ry2 = -sp * cy;
  const ry3 = sp * sy * tx - cp * ty + sp * cy * tz;

  const rz0 = -cp * sy;
  const rz1 = -sp;
  const rz2 = -cp * cy;
  const rz3 = cp * sy * tx + sp * ty + cp * cy * tz + camera.distance;

  out[0] = sx * rx0; out[1] = syProj * ry0; out[2] = a * rz0; out[3] = rz0;
  out[4] = sx * rx1; out[5] = syProj * ry1; out[6] = a * rz1; out[7] = rz1;
  out[8] = sx * rx2; out[9] = syProj * ry2; out[10] = a * rz2; out[11] = rz2;
  out[12] = sx * rx3; out[13] = syProj * ry3; out[14] = a * rz3 + b; out[15] = rz3;
  return out;
}

function buildRibbonMesh(segments: number): { vertices: Float32Array; indices: Uint16Array } {
  const cols = segments + 1;
  const vertices = new Float32Array(cols * 2 * 2);
  const indices = new Uint16Array(segments * 6);
  for (let i = 0; i < cols; i++) {
    const t = i / segments;
    const v = i * 4;
    vertices[v] = t; vertices[v + 1] = -1;
    vertices[v + 2] = t; vertices[v + 3] = 1;
  }
  for (let i = 0; i < segments; i++) {
    const base = i * 2;
    const idx = i * 6;
    indices[idx] = base;
    indices[idx + 1] = base + 1;
    indices[idx + 2] = base + 2;
    indices[idx + 3] = base + 2;
    indices[idx + 4] = base + 1;
    indices[idx + 5] = base + 3;
  }
  return { vertices, indices };
}

function isSoftwareGl(gl: WebGL2RenderingContext, createCanvas: () => HTMLCanvasElement): boolean {
  try {
    const probe = createCanvas().getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (probe) {
      if (!probe.isContextLost()) probe.getExtension('WEBGL_lose_context')?.loseContext();
    } else {
      return true;
    }
  } catch {
    // Fall through to renderer string inspection.
  }
  const plain: unknown = gl.getParameter(gl.RENDERER);
  if (typeof plain === 'string' && SOFTWARE_RENDERER.test(plain)) return true;
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const unmasked: unknown = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : undefined;
  return typeof unmasked === 'string' && SOFTWARE_RENDERER.test(unmasked);
}

function stateFlagsFor(state: Lyra3dState, item: number): number {
  let flags = 0;
  if (state.selected.has(item)) flags |= GL2_STATE_SELECTED;
  if (state.dimmed.has(item)) flags |= GL2_STATE_DIMMED;
  return flags;
}

function sameRgba(a: Lyra3dRgba, b: Lyra3dRgba): boolean {
  return a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a;
}

function styleAffectsTextures(a: ResolvedLyra3dStyle, b: ResolvedLyra3dStyle): boolean {
  if (a.pointSize !== b.pointSize || a.lineWidth !== b.lineWidth || !sameRgba(a.muted, b.muted)) return true;
  if (a.palette.length !== b.palette.length) return true;
  for (let i = 0; i < a.palette.length; i++) {
    if (!sameRgba(a.palette[i]!, b.palette[i]!)) return true;
  }
  return false;
}

function detectStyledEdges(
  edgeCount: number,
  directed: Uint8Array | undefined,
  appearance: GraphSpatialAppearance | undefined,
  defaultLineWidth: number,
): boolean {
  if (edgeCount === 0) return false;
  const widths = appearance?.edgeWidths;
  const dangling = appearance?.dangling;
  const dashes = appearance?.edgeDashes;
  if (!directed && !widths && !dangling && !dashes) return defaultLineWidth > 2;
  for (let i = 0; i < edgeCount; i++) {
    const width = widths ? widths[i]! : defaultLineWidth;
    if (directed?.[i] === 1 || dangling?.[i] === 1 || width > 2 || (dashes?.[i]?.length ?? 0) > 0) {
      return true;
    }
  }
  return false;
}

function renderablePositions(positions: Float32Array): boolean {
  for (let i = 0; i < positions.length; i++) {
    if (!(Math.abs(positions[i]!) <= LYRA_3D_WORLD_LIMIT)) return false;
  }
  return true;
}

function hasEdgeCurvature(curvatures: Float32Array | undefined): boolean {
  if (!curvatures) return false;
  for (let i = 0; i < curvatures.length; i++) {
    if (curvatures[i] !== 0) return true;
  }
  return false;
}

function admitGl2Appearance(value: GraphSpatialAppearance, nodes: number, edges: number, isCurrent: () => boolean): GraphSpatialAppearance {
  const appearance = admitGraphSpatialAppearance(value, nodes, edges, isCurrent);
  if (appearance.nodeMeshes?.some((mesh) => mesh !== null)) {
    throw new TypeError('graph-gl2 cannot draw nodeMeshes; use @aceshooting/lyra-3d/graph');
  }
  return appearance;
}

interface MeshVaoHandles {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
}

interface Gl2GpuState {
  nodeProgram: BoundGl2Program<Gl2NodeUniforms>;
  edgeLineProgram: BoundGl2Program<Gl2EdgeLineUniforms>;
  nodeForcedProgram: BoundGl2Program<Gl2NodeUniforms> | null;
  nodePickProgram: BoundGl2Program<Gl2NodePickUniforms> | null;
  /** A list of edges over the mesh of a curve; made for the first loop or edge that stands out. */
  listed: { readonly vao: WebGLVertexArrayObject; readonly vbo: WebGLBuffer; rows: Float32Array | null } | null;
  /** The ribbon programs that a scene needed so far, by their defines. */
  ribbonPrograms: Map<string, BoundGl2Program<Gl2EdgeUniforms>>;
  edgeLineForcedProgram: BoundGl2Program<Gl2EdgeLineUniforms> | null;
  nodeVao: WebGLVertexArrayObject;
  nodeVbo: WebGLBuffer;
  nodeIbo: WebGLBuffer;
  nodeBatchVao: WebGLVertexArrayObject;
  nodeBatchVbo: WebGLBuffer;
  nodeBatchIbo: WebGLBuffer;
  straightVao: WebGLVertexArrayObject;
  straightVbo: WebGLBuffer;
  straightIbo: WebGLBuffer;
  straightBatchVao: WebGLVertexArrayObject;
  straightBatchVbo: WebGLBuffer;
  straightBatchIbo: WebGLBuffer;
  curvedVao: WebGLVertexArrayObject;
  curvedVbo: WebGLBuffer;
  curvedIbo: WebGLBuffer;
  curvedBatchVao: WebGLVertexArrayObject;
  curvedBatchVbo: WebGLBuffer;
  curvedBatchIbo: WebGLBuffer;
  lineBatchVao: WebGLVertexArrayObject;
  lineBatchVbo: WebGLBuffer;
  lineBatchIbo: WebGLBuffer;
}

interface StoredGraph {
  nodeCount: number;
  edgeCount: number;
  source: Uint32Array;
  target: Uint32Array;
  positions: Float32Array;
  sizes?: Float32Array;
  categories?: Uint16Array;
  directed?: Uint8Array;
  labels?: readonly string[];
  nodeLabels: GraphGl2NodeLabelsMode;
  spatialAppearance?: GraphSpatialAppearance;
  degrees: Uint32Array;
  hasCurvature: boolean;
  hasStyledEdges: boolean;
  hasTranslucentEdges: boolean;
  loopRows: Float32Array;
  /** The loops and the edges that stand out from the lines, for the state they were listed in. */
  raised?: { readonly selected: ReadonlySet<number>; readonly hover: number; readonly focus: number; readonly rows: Float32Array };
  hasDashTable: boolean;
}

export function createGraphGl2Engine(options: GraphGl2EngineOptions = {}): GraphGl2Engine {
  const zoomAnchor = options.zoomAnchor;
  let container: HTMLElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGL2RenderingContext | null = null;
  let host: Lyra3dHost | undefined;
  let gpu: Gl2GpuState | null = null;
  let mounted = false;
  let disposed = false;
  let contextLost = false;
  let failed = false;
  let revision = -1;
  let dataTransaction = 0;

  let cssWidth = 300;
  let cssHeight = 150;
  let maxBackingAxis = LYRA_3D_MAX_BACKING_AXIS;
  let style: ResolvedLyra3dStyle = resolveLyra3dStyle(DEFAULT_LYRA_3D_STYLE);
  let camera: Lyra3dOrbitCamera = DEFAULT_ORBIT_CAMERA;
  let fittedDistance = DEFAULT_ORBIT_CAMERA.distance;
  let state: Lyra3dState = { selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 };
  let graph: StoredGraph | null = null;

  const nodeTex = new NodeDataTexture();
  const edgeTex = new EdgeDataTexture();
  const picker = new Gl2Picker();
  const labelOverlay = new Gl2LabelOverlay();
  const viewProj = new Float32Array(16);

  let rafId = 0;
  /** The window that owns `rafId`; the container may be gone when the frame is cancelled. */
  let frameWindow: Pick<typeof globalThis, 'requestAnimationFrame' | 'cancelAnimationFrame'> = globalThis;
  let needsDraw = false;
  const shown = createShownItem();
  /** A lookup saves the displayed hit shapes before a click can upload the next graph. */
  let drawn: { readonly graph: StoredGraph; readonly camera: Lyra3dOrbitCamera; readonly width: number; readonly height: number; picked: boolean } | undefined;
  let awaitingResizeFrame = false;
  let needsLabelDraw = false;
  let pendingCameraNotify = false;
  /** `undefined` once new data made the reported index meaningless. */
  let lastHoverReported: number | null | undefined = null;
  let pendingHoverCoords: { x: number; y: number } | null = null;
  /** The last pointer position over the canvas, in client coordinates. */
  let hoverPointer: { x: number; y: number } | null = null;
  let lastCameraMoveMs = -Infinity;
  let cameraInteracting = false;
  let suppressContextMenu = false;
  let labelSettleTimer: ReturnType<typeof setTimeout> | undefined;

  let drag: {
    id: number;
    button: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
    scaleX: number;
    scaleY: number;
    moved: boolean;
    pan: boolean;
  } | null = null;

  const effectivePixelRatio = (): number =>
    cappedPixelRatio(cssWidth, cssHeight, style.devicePixelRatio, maxBackingAxis);

  const clearLabelSettle = (): void => {
    if (labelSettleTimer === undefined) return;
    clearTimeout(labelSettleTimer);
    labelSettleTimer = undefined;
  };

  const cancelFrame = (): void => {
    if (!rafId) return;
    frameWindow.cancelAnimationFrame?.(rafId);
    rafId = 0;
  };

  const releaseDragCapture = (targetCanvas: HTMLCanvasElement | null = canvas): void => {
    const active = drag;
    drag = null;
    suppressContextMenu = false;
    if (!active || !targetCanvas?.hasPointerCapture?.(active.id)) return;
    try { targetCanvas.releasePointerCapture(active.id); } catch { /* Ignore release failures. */ }
  };

  const scheduleFrame = (): void => {
    if (disposed || !mounted || failed || rafId) return;
    frameWindow = container?.ownerDocument?.defaultView ?? globalThis;
    if (typeof frameWindow.requestAnimationFrame !== 'function') return;
    rafId = frameWindow.requestAnimationFrame(() => {
      rafId = 0;
      tickFrame();
    });
  };

  const deferLabelsDuringMotion = (): void => {
    cameraInteracting = true;
    needsLabelDraw = false;
    labelOverlay.clear();
    clearLabelSettle();
    labelSettleTimer = setTimeout(() => {
      labelSettleTimer = undefined;
      if (disposed || !mounted || drag) return;
      cameraInteracting = false;
      needsLabelDraw = true;
      scheduleFrame();
    }, CAMERA_LABEL_SETTLE_MS);
  };

  const createMeshVao = (
    context: WebGL2RenderingContext,
    vertices: Float32Array,
    indices: Uint16Array,
    batchSize = 1,
  ): MeshVaoHandles => {
    const vertsPerItem = vertices.length / 2;
    const batchedVerts = new Float32Array(vertsPerItem * 3 * batchSize);
    const batchedIndices = new Uint16Array(indices.length * batchSize);
    for (let b = 0; b < batchSize; b++) {
      const vOffset = b * vertsPerItem * 3;
      for (let v = 0; v < vertsPerItem; v++) {
        batchedVerts[vOffset + v * 3] = vertices[v * 2]!;
        batchedVerts[vOffset + v * 3 + 1] = vertices[v * 2 + 1]!;
        batchedVerts[vOffset + v * 3 + 2] = b;
      }
      const iOffset = b * indices.length;
      const baseVertex = b * vertsPerItem;
      for (let k = 0; k < indices.length; k++) {
        batchedIndices[iOffset + k] = baseVertex + indices[k]!;
      }
    }
    const vao = context.createVertexArray();
    const vbo = context.createBuffer();
    const ibo = context.createBuffer();
    if (!vao || !vbo || !ibo) {
      if (!context.isContextLost()) {
        if (vao) context.deleteVertexArray(vao);
        if (vbo) context.deleteBuffer(vbo);
        if (ibo) context.deleteBuffer(ibo);
      }
      throw new Error('Unable to allocate WebGL2 mesh buffers');
    }
    try {
      context.bindVertexArray(vao);
      context.bindBuffer(context.ARRAY_BUFFER, vbo);
      context.bufferData(context.ARRAY_BUFFER, batchedVerts, context.STATIC_DRAW);
      context.enableVertexAttribArray(0);
      context.vertexAttribPointer(0, 2, context.FLOAT, false, 12, 0);
      context.enableVertexAttribArray(1);
      context.vertexAttribPointer(1, 1, context.FLOAT, false, 12, 8);
      context.bindBuffer(context.ELEMENT_ARRAY_BUFFER, ibo);
      context.bufferData(context.ELEMENT_ARRAY_BUFFER, batchedIndices, context.STATIC_DRAW);
      context.bindVertexArray(null);
      return { vao, vbo, ibo };
    } catch (error) {
      if (!context.isContextLost()) {
        context.bindVertexArray(null);
        context.deleteVertexArray(vao);
        context.deleteBuffer(vbo);
        context.deleteBuffer(ibo);
      }
      throw error;
    }
  };

  const initGpu = (context: WebGL2RenderingContext): Gl2GpuState => {
    const cleanups: (() => void)[] = [];
    const trackMesh = (mesh: MeshVaoHandles): MeshVaoHandles => {
      cleanups.push(() => {
        if (context.isContextLost()) return;
        context.deleteVertexArray(mesh.vao);
        context.deleteBuffer(mesh.vbo);
        context.deleteBuffer(mesh.ibo);
      });
      return mesh;
    };
    try {
      // Compile the 2 hot-path visual programs eagerly (gl.POINTS nodes + gl.LINES edges) so
      // first-frame rendering on 10k-200k graphs compiles zero extra shaders.
      const nodeProgram = compileGl2NodeProgram(context, FOCAL_LENGTH, false);
      cleanups.push(() => nodeProgram.dispose(context));
      const edgeLineProgram = compileGl2EdgeLineProgram(context, false);
      cleanups.push(() => edgeLineProgram.dispose(context));
      const pointVerts = new Float32Array([0, 0]);
      const pointIndices = new Uint16Array([0]);
      const nodeMesh = trackMesh(createMeshVao(context, pointVerts, pointIndices, 1));
      const nodeBatchMesh = trackMesh(createMeshVao(context, pointVerts, pointIndices, NODE_BATCH_SIZE));
      const straight = buildRibbonMesh(1);
      const straightMesh = trackMesh(createMeshVao(context, straight.vertices, straight.indices, 1));
      const straightBatchMesh = trackMesh(createMeshVao(context, straight.vertices, straight.indices, EDGE_BATCH_SIZE));
      const curved = buildRibbonMesh(EDGE_CURVE_SEGMENTS);
      const curvedMesh = trackMesh(createMeshVao(context, curved.vertices, curved.indices, 1));
      const curvedBatchMesh = trackMesh(createMeshVao(context, curved.vertices, curved.indices, CURVED_BATCH_SIZE));
      const lineVerts = new Float32Array([0, 0, 1, 0]);
      const lineIndices = new Uint16Array([0, 1]);
      const lineBatchMesh = trackMesh(createMeshVao(context, lineVerts, lineIndices, LINE_BATCH_SIZE));
      return {
        nodeProgram,
        edgeLineProgram,
        nodeForcedProgram: null,
        nodePickProgram: null,
        listed: null,
        ribbonPrograms: new Map(),
        edgeLineForcedProgram: null,
        nodeVao: nodeMesh.vao,
        nodeVbo: nodeMesh.vbo,
        nodeIbo: nodeMesh.ibo,
        nodeBatchVao: nodeBatchMesh.vao,
        nodeBatchVbo: nodeBatchMesh.vbo,
        nodeBatchIbo: nodeBatchMesh.ibo,
        straightVao: straightMesh.vao,
        straightVbo: straightMesh.vbo,
        straightIbo: straightMesh.ibo,
        straightBatchVao: straightBatchMesh.vao,
        straightBatchVbo: straightBatchMesh.vbo,
        straightBatchIbo: straightBatchMesh.ibo,
        curvedVao: curvedMesh.vao,
        curvedVbo: curvedMesh.vbo,
        curvedIbo: curvedMesh.ibo,
        curvedBatchVao: curvedBatchMesh.vao,
        curvedBatchVbo: curvedBatchMesh.vbo,
        curvedBatchIbo: curvedBatchMesh.ibo,
        lineBatchVao: lineBatchMesh.vao,
        lineBatchVbo: lineBatchMesh.vbo,
        lineBatchIbo: lineBatchMesh.ibo,
      };
    } catch (error) {
      try { disposeAll(cleanups); } catch { /* Preserve the original initialization failure. */ }
      throw error;
    }
  };

  const disposeGpu = (context: WebGL2RenderingContext | null): void => {
    const current = gpu;
    gpu = null;
    if (!current) return;
    const ops: (() => void)[] = [
      () => current.nodeProgram.dispose(context),
      () => current.edgeLineProgram.dispose(context),
      () => current.nodeForcedProgram?.dispose(context),
      () => current.nodePickProgram?.dispose(context),
      ...[...current.ribbonPrograms.values()].map((program) => () => program.dispose(context)),
      () => current.edgeLineForcedProgram?.dispose(context),
    ];
    if (context && !context.isContextLost()) {
      const { listed } = current;
      if (listed) ops.push(() => context.deleteVertexArray(listed.vao), () => context.deleteBuffer(listed.vbo));
      for (const vao of [
        current.nodeVao, current.nodeBatchVao,
        current.straightVao, current.straightBatchVao,
        current.curvedVao, current.curvedBatchVao,
        current.lineBatchVao,
      ]) {
        ops.push(() => context.deleteVertexArray(vao));
      }
      for (const buf of [
        current.nodeVbo, current.nodeIbo,
        current.nodeBatchVbo, current.nodeBatchIbo,
        current.straightVbo, current.straightIbo,
        current.straightBatchVbo, current.straightBatchIbo,
        current.curvedVbo, current.curvedIbo,
        current.curvedBatchVbo, current.curvedBatchIbo,
        current.lineBatchVbo, current.lineBatchIbo,
      ]) {
        ops.push(() => context.deleteBuffer(buf));
      }
    }
    disposeAll(ops);
  };

  const populateTextures = (current: StoredGraph, resized = true): void => {
    const { nodeCount, edgeCount, positions, sizes, categories, directed, source, target, spatialAppearance } = current;
    const palette = style.palette;
    const defaultSize = style.pointSize;
    const defaultLineWidth = style.lineWidth;
    current.hasStyledEdges = detectStyledEdges(edgeCount, directed, spatialAppearance, defaultLineWidth);

    const hasStateFlags = state.selected.size > 0 || state.dimmed.size > 0;
    const paletteRgb = new Uint32Array(palette.length);
    for (let i = 0; i < palette.length; i++) {
      const swatch = palette[i]!;
      paletteRgb[i] = packRgb24(swatch.r, swatch.g, swatch.b);
    }

    if (resized || nodeTex.count !== nodeCount) nodeTex.resize(nodeCount);
    const nodeColors = spatialAppearance?.nodeColors;
    const nodeShapes = spatialAppearance?.nodeShapes;
    const expandable = spatialAppearance?.expandable;
    const paletteLen = palette.length;
    for (let i = 0; i < nodeCount; i++) {
      const diameter = sizes ? sizes[i]! : defaultSize;
      const radius = diameter * 0.5;
      let rgb24: number;
      let a: number;
      if (nodeColors) {
        const c = i * 4;
        rgb24 = packRgb24(nodeColors[c]!, nodeColors[c + 1]!, nodeColors[c + 2]!);
        a = nodeColors[c + 3]!;
      } else {
        const idx = (categories?.[i] ?? 0) % paletteLen;
        rgb24 = paletteRgb[idx]!;
        a = palette[idx]!.a;
      }
      nodeTex.setNode(
        i,
        positions[i * 3]!,
        positions[i * 3 + 1]!,
        positions[i * 3 + 2]!,
        radius,
        rgb24,
        a,
        nodeShapes ? nodeShapes[i]! : 0,
        expandable ? expandable[i] === 1 : false,
        hasStateFlags ? stateFlagsFor(state, i) : 0,
      );
    }

    const dashes = spatialAppearance?.edgeDashes && packEdgeDashes(spatialAppearance.edgeDashes);
    const edgeItems = edgeCount + (dashes ? dashes.table.length / GL2_FLOATS_PER_ITEM : 0);
    if (resized || edgeTex.count !== edgeItems) edgeTex.resize(edgeItems);
    if (dashes) edgeTex.setDashTable(edgeCount, dashes.table);
    current.hasDashTable = edgeItems > edgeCount;
    const loopRows: number[] = [];
    const edgeColors = spatialAppearance?.edgeColors;
    const edgeWidths = spatialAppearance?.edgeWidths;
    const edgeCurvatures = spatialAppearance?.edgeCurvatures;
    const dangling = spatialAppearance?.dangling;
    const defaultEdgeColor = style.muted;
    const defaultEdgeRgb = packRgb24(defaultEdgeColor.r, defaultEdgeColor.g, defaultEdgeColor.b);
    let translucentEdges = false;
    for (let i = 0; i < edgeCount; i++) {
      const width = edgeWidths ? edgeWidths[i]! : defaultLineWidth;
      const isDirected = directed ? directed[i] === 1 : false;
      const isDangling = dangling ? dangling[i] === 1 : false;
      if (source[i] === target[i] && !isDangling && width > 0) loopRows.push(i);
      let rgb24: number;
      let a: number;
      if (edgeColors) {
        const c = i * 4;
        rgb24 = packRgb24(edgeColors[c]!, edgeColors[c + 1]!, edgeColors[c + 2]!);
        a = edgeColors[c + 3]!;
      } else {
        rgb24 = defaultEdgeRgb;
        a = defaultEdgeColor.a;
      }
      if (a < 1) translucentEdges = true;
      edgeTex.setEdge(
        i,
        source[i]!,
        target[i]!,
        width,
        packEdgeFlags(isDirected, isDangling, dashes ? dashes.bits[i]! : 0),
        rgb24,
        a,
        edgeCurvatures ? edgeCurvatures[i]! : 0,
        hasStateFlags ? stateFlagsFor(state, nodeCount + i) : 0,
      );
    }
    current.hasTranslucentEdges = translucentEdges;
    current.loopRows = Float32Array.from(loopRows);
    current.raised = undefined;
  };

  const syncCanvasBackingSize = (): boolean => {
    if (!canvas) return false;
    const dpr = effectivePixelRatio();
    const pixelW = Math.max(1, Math.min(maxBackingAxis, Math.floor(Math.max(1, cssWidth) * dpr)));
    const pixelH = Math.max(1, Math.min(maxBackingAxis, Math.floor(Math.max(1, cssHeight) * dpr)));
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      if (drawn) {
        drawn = undefined;
        shown.blank();
        awaitingResizeFrame = true;
      }
      shrinkBackingHeight(canvas, pixelH);
      canvas.width = pixelW;
      canvas.height = pixelH;
      picker.markDirty();
      return true;
    }
    return false;
  };

  /** The segmented mesh, with one edge row per instance instead of one per batch. */
  const createListVao = (context: WebGL2RenderingContext, current: Gl2GpuState): NonNullable<Gl2GpuState['listed']> => {
    const vao = context.createVertexArray();
    const vbo = context.createBuffer();
    if (!vao || !vbo) {
      if (vao) context.deleteVertexArray(vao);
      if (vbo) context.deleteBuffer(vbo);
      throw new Error('Unable to allocate WebGL2 mesh buffers');
    }
    context.bindVertexArray(vao);
    context.bindBuffer(context.ARRAY_BUFFER, current.curvedVbo);
    context.enableVertexAttribArray(0);
    context.vertexAttribPointer(0, 2, context.FLOAT, false, 12, 0);
    context.bindBuffer(context.ARRAY_BUFFER, vbo);
    context.enableVertexAttribArray(2);
    context.vertexAttribPointer(2, 1, context.FLOAT, false, 0, 0);
    context.vertexAttribDivisor(2, 1);
    context.bindBuffer(context.ELEMENT_ARRAY_BUFFER, current.curvedIbo);
    return { vao, vbo, rows: null };
  };

  /** Lines are one pixel wide, so selected, hovered and focused edges are drawn as ribbons, the focused one on top. */
  const raisedRows = (scene: StoredGraph): Float32Array => {
    const { selected, hover, focus } = state;
    if (scene.raised?.selected !== selected || scene.raised.hover !== hover || scene.raised.focus !== focus) {
      const rows = [...scene.loopRows];
      const add = (item: number): void => {
        const row = item - scene.nodeCount;
        if (row >= 0 && row < scene.edgeCount && scene.source[row] !== scene.target[row]) rows.push(row);
      };
      for (const item of selected) if (item !== hover && item !== focus) add(item);
      if (hover !== focus) add(hover);
      add(focus);
      scene.raised = { selected, hover, focus, rows: Float32Array.from(rows) };
    }
    return scene.raised.rows;
  };

  /**
   * Draws the edges as ribbons, unless `linesDrawn`, and then the self-loops, which always need the segments.
   * `viewProj` is up to date and both textures are bound.
   */
  const drawRibbons = (context: WebGL2RenderingContext, current: Gl2GpuState, scene: StoredGraph, picking: boolean, linesDrawn = false): void => {
    const { nodeCount, edgeCount, hasCurvature, spatialAppearance } = scene;
    const segmentIndices = EDGE_CURVE_SEGMENTS * 6;
    const useProgram = (listed: boolean, batchSize: number): void => {
      const defines: Gl2EdgeDefine[] = [];
      if (picking) defines.push('PICKING_MODE');
      else {
        if (style.forcedColors) defines.push('FORCED_COLORS');
        if (scene.hasDashTable) defines.push('DASH_TABLE');
      }
      if (listed) defines.push('LISTED');
      const key = defines.join();
      let bound = current.ribbonPrograms.get(key);
      if (!bound) {
        bound = compileGl2EdgeProgram(context, FOCAL_LENGTH, defines);
        current.ribbonPrograms.set(key, bound);
      }
      const { program, u } = bound;
      const { foreground: fg, accent: ac, focus: fc } = style;
      context.useProgram(program);
      context.uniformMatrix4fv(u.uViewProj, false, viewProj);
      context.uniform2f(u.uViewport, Math.max(1, cssWidth), Math.max(1, cssHeight));
      context.uniform1i(u.uSizeMode, spatialAppearance?.sizeUnits === 'world' ? 1 : 0);
      context.uniform1i(u.uNodeCount, nodeCount);
      context.uniform1i(u.uItemCount, edgeCount);
      context.uniform1i(u.uBatchSize, batchSize);
      if (picking) return;
      context.uniform4f(u.uForeground, fg.r, fg.g, fg.b, fg.a);
      context.uniform1f(u.uDimmedOpacity, spatialAppearance?.dimmedOpacity ?? 0.35);
      context.uniform4f(u.uAccent, ac.r, ac.g, ac.b, ac.a);
      context.uniform1i(u.uHoverIndex, state.hover);
      context.uniform4f(u.uFocus, fc.r, fc.g, fc.b, fc.a);
      context.uniform1i(u.uFocusIndex, state.focus);
    };
    if (!linesDrawn) {
      const edgeBatch = edgeCount > BATCH_THRESHOLD
        ? (hasCurvature ? CURVED_BATCH_SIZE : EDGE_BATCH_SIZE)
        : 1;
      useProgram(false, edgeBatch);
      context.bindVertexArray(hasCurvature
        ? (edgeBatch > 1 ? current.curvedBatchVao : current.curvedVao)
        : (edgeBatch > 1 ? current.straightBatchVao : current.straightVao));
      context.drawElementsInstanced(
        context.TRIANGLES,
        (hasCurvature ? segmentIndices : 6) * edgeBatch,
        context.UNSIGNED_SHORT,
        0,
        Math.ceil(edgeCount / edgeBatch),
      );
    }
    const rows = linesDrawn ? raisedRows(scene) : scene.loopRows;
    if (rows.length === 0) return;
    useProgram(true, 1);
    const listed = (current.listed ??= createListVao(context, current));
    context.bindVertexArray(listed.vao);
    if (listed.rows !== rows) {
      context.bindBuffer(context.ARRAY_BUFFER, listed.vbo);
      context.bufferData(context.ARRAY_BUFFER, rows, context.DYNAMIC_DRAW);
      listed.rows = rows;
    }
    context.drawElementsInstanced(context.TRIANGLES, segmentIndices, context.UNSIGNED_SHORT, 0, rows.length);
  };

  const drawVisualPass = (context: WebGL2RenderingContext): void => {
    if (!gpu || !graph) return;
    const { nodeCount, edgeCount, spatialAppearance, hasCurvature } = graph;
    if (nodeCount === 0 && edgeCount === 0) return;

    if (nodeCount > 0) nodeTex.sync(context, 0);
    if (edgeCount > 0) edgeTex.sync(context, 1);

    buildOrbitViewProj(camera, cssWidth, cssHeight, viewProj);
    const sizeMode = spatialAppearance?.sizeUnits === 'world' ? 1 : 0;
    const dimmedOpacity = spatialAppearance?.dimmedOpacity ?? 0.35;
    const forced = style.forcedColors;
    const fg = style.foreground;
    const ac = style.accent;
    const fc = style.focus;
    const viewW = Math.max(1, cssWidth);
    const viewH = Math.max(1, cssHeight);

    // Pass 1: Batched instanced edges (1 draw call for up to 1M edges).
    // The depth buffer was just cleared to 1.0 and edges do not write depth, so DEPTH_TEST is a no-op here.
    if (edgeCount > 0) {
      const useLines = !hasCurvature && edgeCount > BATCH_THRESHOLD && !graph.hasStyledEdges;
      const opaqueLines = useLines && !graph.hasTranslucentEdges && state.dimmed.size === 0;
      context.disable(context.DEPTH_TEST);
      context.depthMask(false);
      if (opaqueLines) context.disable(context.BLEND);

      if (useLines) {
        const ep = forced
          ? (gpu.edgeLineForcedProgram ??= compileGl2EdgeLineProgram(context, true))
          : gpu.edgeLineProgram;
        const u = ep.u;
        context.useProgram(ep.program);
        context.uniformMatrix4fv(u.uViewProj, false, viewProj);
        context.uniform1i(u.uNodeCount, nodeCount);
        if (forced) context.uniform4f(u.uForeground, fg.r, fg.g, fg.b, fg.a);
        else context.uniform1f(u.uDimmedOpacity, dimmedOpacity);
        context.uniform1i(u.uBatchSize, LINE_BATCH_SIZE);
        context.uniform1i(u.uItemCount, edgeCount);
        context.uniform1i(u.uHoverIndex, state.hover);
        context.uniform1i(u.uFocusIndex, state.focus);
        context.bindVertexArray(gpu.lineBatchVao);
        context.drawElementsInstanced(
          context.LINES,
          LINE_BATCH_SIZE * 2,
          context.UNSIGNED_SHORT,
          0,
          Math.ceil(edgeCount / LINE_BATCH_SIZE),
        );
        if (opaqueLines) context.enable(context.BLEND);
      }
      drawRibbons(context, gpu, graph, false, useLines);

      context.enable(context.DEPTH_TEST);
      context.depthMask(true);
    }

    // Pass 2: Batched instanced SDF point-sprite nodes (1 draw call for up to 200k nodes).
    if (nodeCount > 0) {
      const batched = nodeCount > BATCH_THRESHOLD;
      const nodeBatch = batched ? NODE_BATCH_SIZE : 1;
      const np = forced
        ? (gpu.nodeForcedProgram ??= compileGl2NodeProgram(context, FOCAL_LENGTH, true))
        : gpu.nodeProgram;
      const u = np.u;
      context.useProgram(np.program);
      context.uniformMatrix4fv(u.uViewProj, false, viewProj);
      context.uniform2f(u.uViewport, viewW, viewH);
      context.uniform1f(u.uDpr, effectivePixelRatio());
      context.uniform1i(u.uSizeMode, sizeMode);
      if (forced) context.uniform4f(u.uForeground, fg.r, fg.g, fg.b, fg.a);
      else context.uniform1f(u.uDimmedOpacity, dimmedOpacity);
      context.uniform4f(u.uAccent, ac.r, ac.g, ac.b, ac.a);
      context.uniform4f(u.uFocus, fc.r, fc.g, fc.b, fc.a);
      context.uniform1i(u.uBatchSize, nodeBatch);
      context.uniform1i(u.uItemCount, nodeCount);
      context.uniform1i(u.uHoverIndex, state.hover);
      context.uniform1i(u.uFocusIndex, state.focus);

      context.bindVertexArray(batched ? gpu.nodeBatchVao : gpu.nodeVao);
      context.drawElementsInstanced(
        context.POINTS,
        nodeBatch,
        context.UNSIGNED_SHORT,
        0,
        Math.ceil(nodeCount / nodeBatch),
      );
    }
    context.bindVertexArray(null);
  };

  const drawPickPass = (context: WebGL2RenderingContext, scene: StoredGraph, view: Lyra3dOrbitCamera, upload: boolean): void => {
    if (!gpu) return;
    const { nodeCount, edgeCount, spatialAppearance } = scene;
    if (nodeCount === 0 && edgeCount === 0) return;

    const pickEdges = edgeCount > 0 && edgeCount <= EDGE_PICK_THRESHOLD;
    if (nodeCount > 0) nodeTex[upload ? 'sync' : 'bind'](context, 0);
    if (pickEdges) edgeTex[upload ? 'sync' : 'bind'](context, 1);

    buildOrbitViewProj(view, cssWidth, cssHeight, viewProj);
    const sizeMode = spatialAppearance?.sizeUnits === 'world' ? 1 : 0;
    const viewW = Math.max(1, cssWidth);
    const viewH = Math.max(1, cssHeight);

    // Dense graphs (> EDGE_PICK_THRESHOLD edges) skip Pass 1 completely in the pick FBO, cutting
    // pick-pass rasterization by ~70%+; small interactive graphs retain full edge picking.
    if (pickEdges) {
      drawRibbons(context, gpu, scene, true);
    }

    if (nodeCount > 0) {
      const batched = nodeCount > BATCH_THRESHOLD;
      const nodeBatch = batched ? NODE_BATCH_SIZE : 1;
      const np = (gpu.nodePickProgram ??= compileGl2NodePickProgram(context, FOCAL_LENGTH));
      const u = np.u;
      context.useProgram(np.program);
      context.uniformMatrix4fv(u.uViewProj, false, viewProj);
      context.uniform2f(u.uViewport, viewW, viewH);
      context.uniform1f(u.uDpr, effectivePixelRatio() * 0.5);
      context.uniform1i(u.uSizeMode, sizeMode);
      context.uniform1f(u.uMinPickRadius, nodeCount > EDGE_PICK_THRESHOLD ? 4.0 : 12.0);
      context.uniform1i(u.uBatchSize, nodeBatch);
      context.uniform1i(u.uItemCount, nodeCount);
      context.bindVertexArray(batched ? gpu.nodeBatchVao : gpu.nodeVao);
      context.drawElementsInstanced(
        context.POINTS,
        nodeBatch,
        context.UNSIGNED_SHORT,
        0,
        Math.ceil(nodeCount / nodeBatch),
      );
    }
    context.bindVertexArray(null);
  };

  const renderOperation = <T>(operation: () => T, fallback: T): T => {
    try {
      return operation();
    } catch {
      if (!failed && !disposed) {
        failed = true;
        contextLost = true;
        cancelFrame();
        clearLabelSettle();
        cameraInteracting = false;
        releaseDragCapture();
        pendingHoverCoords = null;
        picker.cancelAsyncHover(gl);
        host?.lost('error', 'WebGL2 graph rendering failed');
      }
      return fallback;
    }
  };

  const renderVisible = (): void => {
    if (!gl || !canvas || !gpu || contextLost || failed || gl.isContextLost()) return;
    renderOperation(() => {
      syncCanvasBackingSize();
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
      gl!.viewport(0, 0, canvas!.width, canvas!.height);
      gl!.enable(gl!.DEPTH_TEST);
      gl!.depthFunc(gl!.LEQUAL);
      gl!.depthMask(true);
      gl!.enable(gl!.BLEND);
      // The canvas holds premultiplied colors: alpha adds up by itself, it is not weighted by the source once more.
      gl!.blendFuncSeparate(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA, gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
      const bg = style.background;
      gl!.clearColor(bg.r * bg.a, bg.g * bg.a, bg.b * bg.a, bg.a);
      gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
      drawVisualPass(gl!);
      shown.drawn();
      awaitingResizeFrame = false;
      drawn = graph ? { graph, camera, width: cssWidth, height: cssHeight, picked: false } : undefined;
    }, undefined);
  };

  const renderPickPass = (): void => {
    if (!gl || !graph || contextLost || failed || gl.isContextLost()) return;
    drawPickPass(gl, graph, camera, true);
  };

  const drawLabels = (): void => {
    if (!container || !graph) return;
    if (graph.nodeLabels === 'none' && (state.focus < 0 || state.focus >= graph.nodeCount)) {
      labelOverlay.clear();
      return;
    }
    labelOverlay.draw(container, {
      nodeCount: graph.nodeCount,
      positions: graph.positions,
      sizes: graph.sizes,
      sizeUnits: graph.spatialAppearance?.sizeUnits ?? 'css',
      labels: graph.labels,
      nodeLabels: graph.nodeLabels,
      degrees: graph.degrees,
      camera,
      fittedDistance,
      viewport: { width: cssWidth, height: cssHeight },
      style,
      state,
      dimmedOpacity: graph.spatialAppearance?.dimmedOpacity ?? 0.35,
      labelLimit: graph.spatialAppearance?.labelLimit ?? 256,
      maxBackingAxis,
    });
  };

  const reportHover = (hit: number | null): void => {
    const safeHit = hit !== null && graph && hit >= 0 && hit < graph.nodeCount + graph.edgeCount ? hit : null;
    if (safeHit === lastHoverReported || disposed) return;
    lastHoverReported = safeHit;
    host?.hover(safeHit);
  };

  const tickFrame = (): void => {
    if (disposed || !mounted || failed) return;
    if (needsDraw) {
      needsDraw = false;
      renderVisible();
    }
    if (failed || disposed) return;
    // Labels alone would hang over the dead canvas; the restored context draws both again.
    if (needsLabelDraw && !contextLost) {
      needsLabelDraw = false;
      drawLabels();
    }
    if (gl && !contextLost && !gl.isContextLost()) {
      const polled = renderOperation(() => picker.pollAsyncHover(gl!), undefined);
      if (polled !== undefined) reportHover(polled);
      // A hover callback may have replaced the graph. Leave its textures and pick buffer alone until it paints.
      if (!failed && pendingHoverCoords && !drag && !shown.pending) {
        const coords = pendingHoverCoords;
        pendingHoverCoords = null;
        const result = renderOperation(
          () => picker.requestAsyncHover(gl!, coords.x, coords.y, cssWidth, cssHeight, effectivePixelRatio(), renderPickPass),
          { queued: false },
        );
        if (result.immediate !== undefined) reportHover(result.immediate);
        // Both readbacks are still on their way: ask again, or a pointer that now rests is never looked up.
        else if (!result.queued && !failed && picker.hasPendingHover()) pendingHoverCoords ??= coords;
      }
      if (!failed && picker.hasPendingHover()) scheduleFrame();
    }
    if (!failed && !disposed && pendingCameraNotify) {
      pendingCameraNotify = false;
      host?.camera(camera);
    }
  };

  const requestRedraw = (markPickDirty = false, drawLabelsFlag = !cameraInteracting): void => {
    if (markPickDirty) picker.markDirty();
    needsDraw = true;
    if (drawLabelsFlag) needsLabelDraw = true;
    scheduleFrame();
  };

  const canvasCoords = (clientX: number, clientY: number): { x: number; y: number } => {
    if (!canvas) return { x: -1, y: -1 };
    const rect = canvas.getBoundingClientRect();
    const { scaleX, scaleY } = clientLayoutScale(rect, { width: cssWidth, height: cssHeight });
    return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
  };

  const pickAt = (x: number, y: number, renderPass = renderPickPass): number | null => {
    if (disposed || !gl || contextLost || failed) return null;
    return renderOperation(
      () => picker.pickSync(gl!, x, y, cssWidth, cssHeight, effectivePixelRatio(), renderPass),
      null,
    );
  };

  /** Only a lookup while new data waits builds the pick buffer for the displayed graph. */
  const readDrawn = (x: number, y: number): PlaceHit | undefined => {
    if (!drawn || !gl || contextLost || failed || gl.isContextLost() || drawn.width !== cssWidth || drawn.height !== cssHeight) return undefined;
    const { graph: scene, camera: view } = drawn;
    if (drawn.picked) {
      return renderOperation(() => placeHit(picker.readRendered(gl!, x, y, cssWidth, cssHeight), scene.nodeCount), undefined);
    }
    // Until the first comparison the GPU textures still hold the displayed rows.
    picker.markDirty();
    const item = pickAt(x, y, () => { if (gl && !gl.isContextLost()) drawPickPass(gl, scene, view, false); });
    if (picker.isDirty) return undefined;
    drawn.picked = true;
    picker.markDirty();
    return placeHit(item, scene.nodeCount);
  };

  const clickedItem = (event: MouseEvent): number | null | undefined => {
    const { x, y } = canvasCoords(event.clientX, event.clientY);
    return shown.clicked(x, y, (before) => {
      const item = before
        ? renderOperation(() => picker.comparePixel(gl!, x, y, cssWidth, cssHeight, before.item, renderPickPass), null)
        : pickAt(x, y);
      return placeHit(item, graph?.nodeCount);
    }, () => readDrawn(x, y))?.item;
  };

  const onContextMenu = (event: MouseEvent): void => {
    if (!suppressContextMenu) return;
    suppressContextMenu = false;
    event.preventDefault();
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (disposed || contextLost || failed || !event.isPrimary || drag) return;
    if (event.button !== 0 && event.button !== 1 && event.button !== 2) return;
    picker.cancelAsyncHover(gl);
    pendingHoverCoords = null;
    const pan = event.shiftKey || event.button !== 0;
    const { scaleX, scaleY } = pan && canvas
      ? clientLayoutScale(canvas.getBoundingClientRect(), { width: cssWidth, height: cssHeight })
      : { scaleX: 1, scaleY: 1 };
    suppressContextMenu = event.button === 2;
    // A touch has no move before it.
    hoverPointer = { x: event.clientX, y: event.clientY };
    drag = {
      id: event.pointerId,
      button: event.button,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      scaleX,
      scaleY,
      moved: false,
      pan,
    };
    try { canvas?.setPointerCapture(event.pointerId); } catch { /* Synthetic pointers may not capture. */ }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (event.isPrimary) hoverPointer = { x: event.clientX, y: event.clientY };
    if (disposed || contextLost || failed) return;
    if (drag && drag.id === event.pointerId) {
      if (!drag.moved && withinClickSlop(event, drag)) return;
      drag.moved = true;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag.x = event.clientX;
      drag.y = event.clientY;
      camera = drag.pan
        ? panBy(camera, dx * drag.scaleX, dy * drag.scaleY, { width: cssWidth, height: cssHeight })
        : orbitBy(camera, dx * ORBIT_RADIANS_PER_PIXEL, -dy * ORBIT_RADIANS_PER_PIXEL);
      pendingCameraNotify = true;
      deferLabelsDuringMotion();
      requestRedraw(true, false);
      return;
    }
    if (!drag) {
      pendingHoverCoords = canvasCoords(event.clientX, event.clientY);
      scheduleFrame();
    }
  };

  const finishPointer = (event: PointerEvent): void => {
    if (!drag || drag.id !== event.pointerId) return;
    const ended = drag;
    drag = null;
    if (canvas?.hasPointerCapture?.(event.pointerId)) {
      try { canvas.releasePointerCapture(event.pointerId); } catch { /* Ignore release failures. */ }
    }
    if (ended.moved) {
      clearLabelSettle();
      cameraInteracting = false;
      needsLabelDraw = true;
      scheduleFrame();
      return;
    }
    if (event.type === 'pointerup' && ended.button === 0 && gl && !contextLost && !failed && withinClickSlop(event, ended)) {
      const hit = clickedItem(event);
      if (hit !== undefined && !disposed && !failed) {
        host?.pick(hit, { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey, double: false });
      }
    }
  };

  const onDblClick = (event: MouseEvent): void => {
    if (disposed || contextLost || failed || !gl) return;
    const hit = clickedItem(event);
    if (hit !== undefined && !disposed && !failed) {
      host?.pick(hit, { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey, double: true });
    }
  };

  /** Drops a lookup made for the old scene and asks again what is now under the pointer. */
  const restartHover = (): void => {
    picker.cancelAsyncHover(gl);
    pendingHoverCoords = hoverPointer && !drag ? canvasCoords(hoverPointer.x, hoverPointer.y) : null;
  };

  const onPointerLeave = (): void => {
    hoverPointer = null;
    pendingHoverCoords = null;
    picker.cancelAsyncHover(gl);
    if (!drag) reportHover(null);
  };

  const onWheel = (event: WheelEvent): void => {
    if (disposed || contextLost || failed || !options.wheelZoom || !event.deltaY) return;
    if (!options.wheelZoom(event)) return;
    event.preventDefault();
    // The callback may have disposed this engine.
    if (disposed) return;
    const delta = Math.max(-300, Math.min(300, event.deltaY));
    const factor = Math.exp(delta * 0.002);
    camera = zoomAnchor === 'center'
      ? zoomBy(camera, factor)
      : zoomAt(camera, factor, canvasCoords(event.clientX, event.clientY), { width: cssWidth, height: cssHeight });
    pendingCameraNotify = true;
    deferLabelsDuringMotion();
    requestRedraw(true, false);
  };

  const onContextLost = (event: Event): void => {
    event.preventDefault();
    if (disposed || contextLost) return;
    contextLost = true;
    releaseDragCapture();
    pendingHoverCoords = null;
    clearLabelSettle();
    labelOverlay.clear();
    cameraInteracting = false;
    disposeGpu(null);
    drawn = undefined;
    shown.drawn();
    nodeTex.resetContext();
    edgeTex.resetContext();
    picker.resetContext();
    host?.lost('context-lost');
  };

  const onContextRestored = (): void => {
    if (disposed || failed || !contextLost || !gl) return;
    try {
      maxBackingAxis = backingStoreAxisLimit(gl);
      gpu = initGpu(gl);
      contextLost = false;
      shown.replaced();
      syncCanvasBackingSize();
      picker.markDirty();
      restartHover();
      requestRedraw(true, true);
      host?.restored?.();
    } catch {
      contextLost = true;
      disposeGpu(gl);
      host?.lost('error', 'Unable to restore WebGL2 graph shaders');
    }
  };

  /** Takes a camera from the host, which therefore does not hear of it, nor of a gesture that it replaces. */
  const showCamera = (next: Lyra3dOrbitCamera): void => {
    camera = next;
    pendingCameraNotify = false;
  };

  const positionOf = (item: number): Lyra3dWorldPoint | null => {
    if (!graph || !Number.isInteger(item) || item < 0 || item >= graph.nodeCount) return null;
    const p = item * 3;
    return { x: graph.positions[p]!, y: graph.positions[p + 1]!, z: graph.positions[p + 2]! };
  };

  const project = (item: number): Lyra3dScreenPoint | null => {
    const point = positionOf(item);
    if (!point) return null;
    const projected = projectOrbitPoint(point, camera, { width: cssWidth, height: cssHeight });
    return projected ? { x: projected.x, y: projected.y } : null;
  };

  const teardownRuntime = (currentCanvas: HTMLCanvasElement | null, currentGl: WebGL2RenderingContext | null): void => {
    cancelFrame();
    clearLabelSettle();
    cameraInteracting = false;
    pendingHoverCoords = null;
    const ops: (() => void)[] = [
      () => releaseDragCapture(currentCanvas),
    ];
    if (currentCanvas) {
      ops.push(() => {
        currentCanvas.removeEventListener('pointerdown', onPointerDown);
        currentCanvas.removeEventListener('pointermove', onPointerMove);
        currentCanvas.removeEventListener('pointerup', finishPointer);
        currentCanvas.removeEventListener('pointercancel', finishPointer);
        currentCanvas.removeEventListener('lostpointercapture', finishPointer);
        currentCanvas.removeEventListener('pointerleave', onPointerLeave);
        currentCanvas.removeEventListener('dblclick', onDblClick);
        currentCanvas.removeEventListener('contextmenu', onContextMenu);
        if (options.wheelZoom) currentCanvas.removeEventListener('wheel', onWheel);
        currentCanvas.removeEventListener('webglcontextlost', onContextLost);
        currentCanvas.removeEventListener('webglcontextrestored', onContextRestored);
      });
    }
    ops.push(
      () => disposeGpu(currentGl),
      () => nodeTex.dispose(currentGl),
      () => edgeTex.dispose(currentGl),
      () => picker.dispose(currentGl),
      () => labelOverlay.dispose(),
      () => {
        if (currentGl && !currentGl.isContextLost()) {
          currentGl.getExtension('WEBGL_lose_context')?.loseContext();
        }
      },
      () => { currentCanvas?.remove(); },
    );
    disposeAll(ops);
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    dataTransaction += 1;
    const currentCanvas = canvas;
    const currentGl = gl;
    canvas = null;
    gl = null;
    container = null;
    host = undefined;
    graph = null;
    drawn = undefined;
    teardownRuntime(currentCanvas, currentGl);
  };

  return {
    contract: LYRA_3D_CONTRACT,

    async mount(nextContainer, nextHost) {
      if (disposed || mounted) throw new Error('Graph GL2 engine cannot be mounted twice');
      mounted = true;
      container = nextContainer;
      host = nextHost;

      const doc = nextContainer.ownerDocument ?? globalThis.document;
      const createCanvas = () => doc.createElement('canvas');
      const nextCanvas = createCanvas();
      nextCanvas.style.display = 'block';
      nextCanvas.style.width = '100%';
      nextCanvas.style.height = '100%';
      nextCanvas.style.touchAction = 'none';

      const context = nextCanvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        depth: true,
        premultipliedAlpha: true,
        powerPreference: 'high-performance',
      });
      if (!context) {
        container = null;
        host = undefined;
        mounted = false;
        throw new Lyra3dUnsupportedError();
      }

      try {
        const software = isSoftwareGl(context, createCanvas);
        maxBackingAxis = backingStoreAxisLimit(context);
        const nextGpu = initGpu(context);
        canvas = nextCanvas;
        gl = context;
        gpu = nextGpu;
        nextContainer.append(nextCanvas);

        nextCanvas.addEventListener('pointerdown', onPointerDown);
        nextCanvas.addEventListener('pointermove', onPointerMove);
        nextCanvas.addEventListener('pointerup', finishPointer);
        nextCanvas.addEventListener('pointercancel', finishPointer);
        nextCanvas.addEventListener('lostpointercapture', finishPointer);
        nextCanvas.addEventListener('pointerleave', onPointerLeave);
        nextCanvas.addEventListener('dblclick', onDblClick);
        nextCanvas.addEventListener('contextmenu', onContextMenu);
        if (options.wheelZoom) nextCanvas.addEventListener('wheel', onWheel, { passive: false });
        nextCanvas.addEventListener('webglcontextlost', onContextLost);
        nextCanvas.addEventListener('webglcontextrestored', onContextRestored);

        const rect = nextCanvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && cssWidth === 300 && cssHeight === 150) {
          cssWidth = rect.width;
          cssHeight = rect.height;
        }
        syncCanvasBackingSize();
        host.rendering?.({ software });
        if (disposed) return;
        if (graph) populateTextures(graph, true);
        shown.replaced();
        requestRedraw(true, true);
      } catch (error) {
        const currentCanvas = canvas ?? nextCanvas;
        const currentGl = gl ?? context;
        canvas = null;
        gl = null;
        container = null;
        host = undefined;
        mounted = false;
        try { teardownRuntime(currentCanvas, currentGl); } catch { /* Preserve the mount failure. */ }
        throw error;
      }
    },

    setData(input, nextRevision) {
      if (disposed) return;
      if (!Number.isSafeInteger(nextRevision) || nextRevision <= revision) {
        throw new RangeError('Graph revision must increase');
      }
      if (input === null || typeof input !== 'object') throw new TypeError('Invalid graph data');
      const tx = ++dataTransaction;
      const currentTransaction = (): boolean => !disposed && tx === dataTransaction;

      const nodeCount = input.nodeCount;
      const rawSource = input.source;
      const rawTarget = input.target;
      const rawPositions = input.positions;
      const rawOptions = input.options;
      const rawSeed = rawOptions !== undefined && rawOptions !== null && typeof rawOptions === 'object' ? rawOptions.seed : undefined;
      const rawSizes = input.sizes;
      const rawCategories = input.categories;
      const rawDirected = input.directed;
      const rawLabels = input.labels;
      const rawNodeLabels = input.nodeLabels;
      const rawSpatialAppearance = input.spatialAppearance;

      if (!Number.isSafeInteger(nodeCount) || nodeCount < 0 || nodeCount > 200_000) {
        throw new RangeError('Invalid graph node count');
      }
      const checkedSource = inspectTypedArray(rawSource, ['Uint32Array']);
      const checkedTarget = inspectTypedArray(rawTarget, ['Uint32Array']);
      if (!checkedSource || !checkedTarget || checkedSource.length !== checkedTarget.length || checkedSource.length > 1_000_000) {
        throw new RangeError('Invalid graph edge indices');
      }
      const source = copyTypedArray(checkedSource);
      const target = copyTypedArray(checkedTarget);
      const edgeCount = source.length;
      const degrees = new Uint32Array(nodeCount);
      for (let i = 0; i < edgeCount; i++) {
        const s = source[i]!;
        const t = target[i]!;
        if (s >= nodeCount || t >= nodeCount) throw new RangeError('Graph edge endpoint out of range');
        degrees[s]!++;
        if (t !== s) degrees[t]!++;
      }

      let positions: Float32Array;
      if (rawPositions !== undefined) {
        const checked = inspectTypedArray(rawPositions, ['Float32Array']);
        if (!checked || checked.length !== nodeCount * 3) throw new RangeError('Invalid graph positions');
        positions = copyTypedArray(checked);
        if (!renderablePositions(positions)) throw new RangeError('Graph positions exceed supported world range');
      } else {
        positions = new Float32Array(nodeCount * 3);
        let seed = (typeof rawSeed === 'number' && Number.isFinite(rawSeed) ? rawSeed : 1) >>> 0;
        const radius = Math.max(10, Math.cbrt(Math.max(1, nodeCount)) * 10);
        for (let i = 0; i < positions.length; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          positions[i] = (seed / 4294967296 - 0.5) * radius;
        }
      }

      let sizes: Float32Array | undefined;
      if (rawSizes !== undefined) {
        const checked = inspectTypedArray(rawSizes, ['Float32Array']);
        if (!checked || checked.length !== nodeCount) throw new RangeError('Invalid graph node sizes');
        sizes = copyTypedArray(checked);
        for (let i = 0; i < sizes.length; i++) {
          const value = sizes[i]!;
          if (!Number.isFinite(value) || value < 0) throw new RangeError('Invalid graph node sizes');
        }
      }

      let categories: Uint16Array | undefined;
      if (rawCategories !== undefined) {
        const checked = inspectTypedArray(rawCategories, ['Uint16Array']);
        if (!checked || checked.length !== nodeCount) throw new RangeError('Invalid graph categories');
        categories = copyTypedArray(checked);
      }

      const directed = admitGraphDirectedMask(rawDirected, edgeCount);
      const labels = admitGraphLabelRows(rawLabels, nodeCount);
      const nodeLabels = graphDecorationMode(rawNodeLabels);
      const spatialAppearance = rawSpatialAppearance !== undefined
        ? admitGl2Appearance(rawSpatialAppearance, nodeCount, edgeCount, currentTransaction)
        : undefined;
      if (spatialAppearance) validateGraphSpatialSizes(sizes, nodeCount, spatialAppearance);
      if (!currentTransaction()) return;

      revision = nextRevision;
      graph = {
        nodeCount,
        edgeCount,
        source,
        target,
        positions,
        sizes,
        categories,
        directed,
        labels,
        nodeLabels,
        spatialAppearance,
        degrees,
        hasCurvature: hasEdgeCurvature(spatialAppearance?.edgeCurvatures),
        hasStyledEdges: false,
        hasTranslucentEdges: false,
        loopRows: new Float32Array(),
        hasDashTable: false,
      };
      if (lastHoverReported !== null) lastHoverReported = undefined;
      restartHover();
      clearLabelSettle();
      cameraInteracting = false;
      populateTextures(graph, true);
      shown.replaced();
      requestRedraw(true, true);
    },

    setAppearance(appearance) {
      if (disposed || !graph) return;
      if (appearance === null || typeof appearance !== 'object') throw new TypeError('Invalid graph appearance');
      const currentGraph = graph;
      const tx = ++dataTransaction;
      const currentTransaction = (): boolean => !disposed && graph === currentGraph && tx === dataTransaction;

      const rawSpatialAppearance = appearance.spatialAppearance;
      const rawLabels = appearance.labels;
      const rawNodeLabels = appearance.nodeLabels;
      const rawDirected = appearance.directed;

      const spatialAppearance = rawSpatialAppearance !== undefined
        ? admitGl2Appearance(rawSpatialAppearance, currentGraph.nodeCount, currentGraph.edgeCount, currentTransaction)
        : undefined;
      if (spatialAppearance) validateGraphSpatialSizes(currentGraph.sizes, currentGraph.nodeCount, spatialAppearance);
      const labels = admitGraphLabelRows(rawLabels, currentGraph.nodeCount);
      const nodeLabels = rawNodeLabels !== undefined ? graphDecorationMode(rawNodeLabels) : undefined;
      const directed = admitGraphDirectedMask(rawDirected, currentGraph.edgeCount);
      if (!currentTransaction()) return;

      let textureDirty = false;
      if (spatialAppearance !== undefined) {
        currentGraph.spatialAppearance = spatialAppearance;
        currentGraph.hasCurvature = hasEdgeCurvature(spatialAppearance.edgeCurvatures);
        textureDirty = true;
      }
      if (labels !== undefined) currentGraph.labels = labels;
      if (nodeLabels !== undefined) currentGraph.nodeLabels = nodeLabels;
      if (directed !== undefined) {
        currentGraph.directed = directed;
        textureDirty = true;
      }
      if (textureDirty) {
        restartHover();
        populateTextures(currentGraph, false);
      }
      clearLabelSettle();
      cameraInteracting = false;
      requestRedraw(textureDirty, true);
    },

    setPins(update) {
      if (disposed || !graph) return;
      if (update === null || typeof update !== 'object') throw new TypeError('Invalid graph pin transaction');
      const currentGraph = graph;
      const rawIndices = update.indices;
      const rawPositions = update.positions;
      const rawPinned = update.pinned;

      const checkedIndices = inspectTypedArray(rawIndices, ['Uint32Array']);
      const checkedPositions = inspectTypedArray(rawPositions, ['Float32Array']);
      const checkedPinned = inspectTypedArray(rawPinned, ['Uint8Array']);
      if (
        !checkedIndices ||
        !checkedPositions ||
        !checkedPinned ||
        checkedPositions.length !== checkedIndices.length * 3 ||
        checkedPinned.length !== checkedIndices.length
      ) {
        throw new RangeError('Invalid graph pin transaction');
      }
      const indices = copyTypedArray(checkedIndices);
      const positions = copyTypedArray(checkedPositions);
      const pinned = copyTypedArray(checkedPinned);
      if (!renderablePositions(positions)) {
        throw new RangeError('Graph pin coordinates exceed supported world range');
      }
      if (!pinned.every(isGraphDirectedValue)) {
        throw new RangeError('Invalid graph pin mask');
      }
      const seen = new Set<number>();
      for (let i = 0; i < indices.length; i++) {
        const idx = indices[i]!;
        if (idx >= currentGraph.nodeCount || seen.has(idx)) throw new RangeError('Invalid graph pin index');
        seen.add(idx);
      }
      if (disposed || graph !== currentGraph) return;

      for (let i = 0; i < indices.length; i++) {
        const idx = indices[i]!;
        const x = positions[i * 3]!;
        const y = positions[i * 3 + 1]!;
        const z = positions[i * 3 + 2]!;
        currentGraph.positions[idx * 3] = x;
        currentGraph.positions[idx * 3 + 1] = y;
        currentGraph.positions[idx * 3 + 2] = z;
        // Dirty-row update ONLY in NodeDataTexture — zero edge buffer rebuilds!
        nodeTex.setPosition(idx, x, y, z);
      }
      restartHover();
      requestRedraw(true);
    },

    setStyle(next) {
      if (disposed) return;
      const snapshot = snapshotLyra3dStyle(next);
      if (disposed) return;
      const previous = style;
      style = resolveLyra3dStyle(snapshot);
      syncCanvasBackingSize();
      if (graph && styleAffectsTextures(previous, style)) populateTextures(graph, false);
      // Point and line sizes are the pick shapes too.
      const resized = previous.pointSize !== style.pointSize || previous.lineWidth !== style.lineWidth;
      if (resized) restartHover();
      requestRedraw(resized, true);
    },

    setState(next) {
      if (disposed) return;
      const total = graph ? graph.nodeCount + graph.edgeCount : 0;
      const update = snapshotVisualState(next, state, total);
      if (disposed || !update.changed) return;
      const previous = state;
      state = update.state;
      if (graph) {
        const rows = update.rows ?? changedVisualRows(previous, state, total);
        if (rows === null) {
          for (let i = 0; i < graph.nodeCount; i++) nodeTex.setStateFlags(i, stateFlagsFor(state, i));
          for (let i = 0; i < graph.edgeCount; i++) edgeTex.setStateFlags(i, stateFlagsFor(state, graph.nodeCount + i));
        } else {
          for (const row of rows) {
            if (row < graph.nodeCount) nodeTex.setStateFlags(row, stateFlagsFor(state, row));
            else edgeTex.setStateFlags(row - graph.nodeCount, stateFlagsFor(state, row));
          }
        }
      }
      requestRedraw(false, !cameraInteracting);
    },

    setCamera(next) {
      if (disposed) return;
      showCamera(normalizeOrbitCamera(next, camera));
      const now = performance.now();
      const rapid = now - lastCameraMoveMs < CAMERA_MOTION_WINDOW_MS;
      lastCameraMoveMs = now;
      if (rapid) {
        deferLabelsDuringMotion();
        requestRedraw(true, false);
      } else {
        requestRedraw(true, true);
      }
    },

    fit(padding) {
      showCamera(fitGraphCamera(graph, graph?.positions ?? [], style.pointSize, { width: cssWidth, height: cssHeight }, padding));
      fittedDistance = camera.distance;
      clearLabelSettle();
      cameraInteracting = false;
      requestRedraw(true, true);
      return camera;
    },

    focus(item, zoom) {
      const point = positionOf(item);
      if (!point) return null;
      showCamera(focusOrbitCamera(camera, point, zoom));
      clearLabelSettle();
      cameraInteracting = false;
      requestRedraw(true, true);
      return camera;
    },

    // The displayed pick buffer survives comparisons with the waiting graph.
    pick(x, y) {
      if (awaitingResizeFrame) return null;
      if (!shown.pending || !drawn || !graph) return pickAt(x, y);
      const { edge = false, row = null } = readDrawn(x, y) ?? {};
      if (row === null || row >= (edge ? graph.edgeCount : graph.nodeCount)) return null;
      return edge ? row + graph.nodeCount : row;
    },
    project,
    positionOf,

    resize(width, height) {
      if (disposed) return;
      if (Number.isFinite(width) && width >= 0) cssWidth = Math.max(1, width);
      if (Number.isFinite(height) && height >= 0) cssHeight = Math.max(1, height);
      if (syncCanvasBackingSize()) awaitingResizeFrame = true;
      restartHover();
      requestRedraw(true, true);
    },

    dispose,
  };
}
