import { disposeAll } from '../core/dispose.js';
import { isThreeInstancedMesh } from '../core/three-brands.js';
import { CanvasTexture, Color, ConeGeometry, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';
import type { Lyra3dState, Lyra3dWorldPoint } from '../core/contract.js';
import { encodePickId, createPickMaterial } from '../core/picking.js';
import type { Lyra3dViewport } from '../core/viewport.js';
import type { Lyra3dRgba, ResolvedLyra3dStyle } from '../core/style.js';

import type { GraphSpatialAppearance } from './spatial-appearance.js';
import { spatialEdgePoint, spatialNodeWorldRadius } from './spatial-paths.js';
import { changedVisualRows } from '../core/visual-state.js';
import { markAttributeFull, markAttributeRows } from '../core/attribute-updates.js';
import { createPaintColors, type PaintColors } from '../core/paint-colors.js';
import { admitGraphDecorations, type GraphDecorationData, type GraphNodeLabelsMode } from './decoration-admission.js';

export { admitGraphDecorations, type GraphDecorationData, type GraphNodeLabelsMode };
const GRAPH_MAX_PAINTED_LABELS = 256;
const GRAPH_MAX_PARTICLES = 16_384;
const MAX_LABEL_CANVAS = 2048;

export function graphItemColor(style: ResolvedLyra3dStyle, state: Lyra3dState, item: number, base: Lyra3dRgba, color = new Color(), paintColor?: PaintColors): Color {
  const value = state.focus === item ? style.focus : state.selected.has(item) || state.hover === item ? style.accent : style.forcedColors ? style.foreground : base;
  if (paintColor) paintColor(value, color); else color.setRGB(value.r, value.g, value.b, SRGBColorSpace);
  if (!style.forcedColors && state.dimmed.has(item)) color.multiplyScalar(0.3);
  return color;
}

interface DecorationGraph extends GraphDecorationData {
  nodeCount: number;
  source: Uint32Array;
  target: Uint32Array;
  sizes?: Float32Array;
  spatialAppearance?: GraphSpatialAppearance;
}
export interface GraphDecorationFrame {
  positionOf(item: number): Lyra3dWorldPoint | null;
  state: Lyra3dState;
  fittedDistance: number;
  /** Increases when positions change in place. */
  revision: number;
  time: number;
}

export type GraphDecorationsView = Pick<Lyra3dViewport, 'width' | 'height' | 'orbit' | 'style'>;
/** Native owners only; semantic data and canvas contexts never enter this retirement record. */
interface GraphDecorationResources {
  readonly arrows: InstancedMesh<ConeGeometry, MeshBasicMaterial>;
  readonly arrowPick: InstancedMesh<ConeGeometry, MeshBasicMaterial>;
  readonly particles: InstancedMesh<SphereGeometry, MeshBasicMaterial>;
  readonly canvas?: HTMLCanvasElement;
  /** Replaced whenever the label canvas changes size. */
  labelTexture?: CanvasTexture;
  readonly labelMesh?: Mesh<PlaneGeometry, ShaderMaterial>;
  disposed: boolean;
}

function disposeGraphDecorationResources(resources: GraphDecorationResources): void {
  if (resources.disposed) return;
  resources.disposed = true;
  const { arrows, arrowPick, particles, canvas, labelTexture, labelMesh } = resources;
  disposeAll([
    ...[arrows, arrowPick, particles].flatMap(mesh => [() => mesh.removeFromParent(), () => mesh.material.dispose(), () => mesh.dispose()]),
    () => arrows.geometry.dispose(), () => particles.geometry.dispose(), () => labelMesh?.removeFromParent(), () => labelMesh?.geometry.dispose(),
    () => labelMesh?.material.dispose(), () => labelTexture?.dispose(), () => { if (canvas) canvas.width = 1; }, () => { if (canvas) canvas.height = 1; },
  ]);
}

type DecorationProjection = GraphDecorationsView & Pick<Lyra3dViewport, 'project'>;
function decorationColumns(data: DecorationGraph): DecorationGraph {
  const appearance = data.spatialAppearance;
  return { nodeCount: data.nodeCount, source: data.source, target: data.target, sizes: data.sizes,
    labels: data.labels, edgeLabels: data.edgeLabels, nodeLabels: data.nodeLabels, withEdgeLabels: data.withEdgeLabels,
    edgeLabelMinZoom: data.edgeLabelMinZoom, directed: appearance ? undefined : data.directed,
    particlesPerEdge: data.particlesPerEdge, particleSpeed: data.particleSpeed,
    spatialAppearance: appearance ? { sizeUnits: appearance.sizeUnits, edgeWidths: appearance.edgeWidths, edgeColors: appearance.edgeColors,
      edgeCurvatures: appearance.edgeCurvatures, dangling: appearance.dangling, labelLimit: appearance.labelLimit, dimmedOpacity: appearance.dimmedOpacity } : undefined };
}
function decorationBuffers(resources: GraphDecorationResources, edgeIndices: Uint32Array): ArrayBufferLike[] {
  const arrays: ArrayBufferView[] = [edgeIndices];
  for (const mesh of [resources.arrows, resources.arrowPick, resources.particles, ...(resources.labelMesh ? [resources.labelMesh] : [])]) {
    for (const attribute of Object.values(mesh.geometry.attributes)) arrays.push(attribute.array);
    if (mesh.geometry.index) arrays.push(mesh.geometry.index.array);
    if (isThreeInstancedMesh(mesh)) { arrays.push(mesh.instanceMatrix.array); if (mesh.instanceColor) arrays.push(mesh.instanceColor.array); }
  }
  return [...new Set(arrays.map(array => array.buffer))];
}
/** Label textures whose storage three.js has allocated, which a glow pass can do before the first label pass. */
const uploadedLabelTextures = new WeakSet<CanvasTexture>();
function decorationLabelTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace; texture.generateMipmaps = false; texture.minFilter = LinearFilter;
  texture.onUpdate = () => { uploadedLabelTextures.add(texture); };
  return texture;
}
function decorationLabelMaterial(texture: CanvasTexture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { labels: { value: texture } }, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 labelUv; void main() { labelUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D labels; varying vec2 labelUv; void main() { gl_FragColor = texture2D(labels, labelUv);\n#include <colorspace_fragment>\n}',
  });
}
interface DecorationLabelPaint { text: string; x: number; y: number; width: number; alpha: number; }
interface DecorationLabels {
  ratio: number;
  width: number;
  height: number;
  resized: boolean;
  scan: boolean;
  /** Enabled scan rows: node rows only when node labels paint, edge rows only when edge labels do. */
  start: number;
  end: number;
  limit: number;
  painted: number;
}

function createDecorationController(data: DecorationGraph, resources: GraphDecorationResources, edgeIndices: Uint32Array,
  arrowRows: Map<number, number>, initialContext: CanvasRenderingContext2D | null) {
  const spatialData = data.spatialAppearance ? { ...data, spatialAppearance: data.spatialAppearance } : undefined;
  const { arrows, arrowPick, particles } = resources;
  let context = initialContext;
  const perEdge = data.particlesPerEdge ?? 0, particleCount = particles.count;
  const color = new Color(), matrix = new Matrix4(), point = new Vector3(), scale = new Vector3();
  const direction = new Vector3(), rotation = new Quaternion(), up = new Vector3(0, 1, 0);
  let phase = 0, previousTime: number | undefined;
  let lastPainted = -1;
  let lastLabelRevision = -1, lastLabelWidth = -1, lastLabelHeight = -1, lastLabelFitted = Number.NaN;
  let lastLabelYaw = Number.NaN, lastLabelPitch = Number.NaN, lastLabelDistance = Number.NaN;
  let lastLabelTargetX = Number.NaN, lastLabelTargetY = Number.NaN, lastLabelTargetZ = Number.NaN;
  let lastArrowRevision = -1, lastArrowWidth = -1, lastArrowHeight = -1;
  let lastArrowYaw = Number.NaN, lastArrowPitch = Number.NaN, lastArrowDistance = Number.NaN;
  let lastArrowTargetX = Number.NaN, lastArrowTargetY = Number.NaN, lastArrowTargetZ = Number.NaN;
  let lastArrowStyle: ResolvedLyra3dStyle | undefined, lastState: Lyra3dState | undefined, lastStyle: ResolvedLyra3dStyle | undefined;
  let lastPaintState: Lyra3dState | undefined, lastPaintStyle: ResolvedLyra3dStyle | undefined;
  const arrowViewMatches = (view: DecorationProjection, frame: GraphDecorationFrame) => {
    const camera = view.orbit;
    return lastArrowRevision === frame.revision && lastArrowWidth === view.width && lastArrowHeight === view.height &&
      lastArrowYaw === camera.yaw && lastArrowPitch === camera.pitch && lastArrowDistance === camera.distance &&
      lastArrowTargetX === camera.target.x && lastArrowTargetY === camera.target.y && lastArrowTargetZ === camera.target.z;
  };
  const rememberArrowView = (view: DecorationProjection, frame: GraphDecorationFrame) => {
    const camera = view.orbit;
    lastArrowRevision = frame.revision; lastArrowWidth = view.width; lastArrowHeight = view.height;
    lastArrowYaw = camera.yaw; lastArrowPitch = camera.pitch; lastArrowDistance = camera.distance;
    lastArrowTargetX = camera.target.x; lastArrowTargetY = camera.target.y; lastArrowTargetZ = camera.target.z;
  };
  const writeArrow = (index: number, view: DecorationProjection, frame: GraphDecorationFrame) => {
    const edge = edgeIndices[index]!, style = view.style;
    const a = frame.positionOf(data.source[edge]!)!, b = frame.positionOf(data.target[edge]!)!;
    direction.set(b.x - a.x, b.y - a.y, b.z - a.z); const length = direction.length();
    const projection = view.project(b);
    const nodeRadius = projection ? (data.sizes?.[data.target[edge]!] ?? style.pointSize) / (2 * projection.scale) : 0;
    const height = projection && style.lineWidth > 0 ? Math.min(Math.max(6, style.lineWidth * 3) / projection.scale, Math.max(0, length - nodeRadius)) : 0;
    if (length) direction.divideScalar(length);
    rotation.setFromUnitVectors(up, length ? direction : up);
    point.set(b.x, b.y, b.z).addScaledVector(direction, -nodeRadius - height / 2);
    scale.set(height * Math.tan(0.45), height, height * Math.tan(0.45)); matrix.compose(point, rotation, scale);
    arrows.setMatrixAt(index, matrix); arrowPick.setMatrixAt(index, matrix);
  };
  const writeParticle = (index: number, view: DecorationProjection, frame: GraphDecorationFrame) => {
    const style = view.style, edge = Math.floor(index / perEdge), t = (phase + (index % perEdge) / perEdge) % 1;
    const a = frame.positionOf(data.source[edge]!)!, b = frame.positionOf(data.target[edge]!)!;
    // The spatial helpers use only style/project from this owned projection facade.
    const path = spatialData ? spatialEdgePoint(spatialData, edge, t, frame.positionOf, view as Lyra3dViewport) : null;
    point.set(path?.x ?? a.x + (b.x - a.x) * t, path?.y ?? a.y + (b.y - a.y) * t, path?.z ?? a.z + (b.z - a.z) * t);
    const projection = view.project(point);
    const radius = projection && (spatialData || a.x !== b.x || a.y !== b.y || a.z !== b.z)
      && (data.spatialAppearance?.edgeWidths?.[edge] ?? style.lineWidth) > 0 && (data.spatialAppearance?.edgeColors?.[edge * 4 + 3] ?? 1) > 0
      ? Math.max(2, style.lineWidth) / projection.scale : 0;
    rotation.identity(); scale.setScalar(radius); matrix.compose(point, rotation, scale); particles.setMatrixAt(index, matrix);
  };
  const paintArrow = (index: number, view: DecorationProjection, frame: GraphDecorationFrame, paintColor?: PaintColors) =>
    arrows.setColorAt(index, graphItemColor(view.style, frame.state, data.nodeCount + edgeIndices[index]!, view.style.muted, color, paintColor));
  const paintParticle = (index: number, view: DecorationProjection, frame: GraphDecorationFrame, paintColor?: PaintColors) =>
    particles.setColorAt(index, graphItemColor(view.style, frame.state, data.nodeCount + Math.floor(index / perEdge), view.style.accent, color, paintColor));
  const beginLabels = (view: DecorationProjection, frame: GraphDecorationFrame): DecorationLabels | undefined => {
    if (!resources.canvas || !context || !resources.labelTexture) return undefined;
    const { style, orbit: camera } = view;
    if (
      lastLabelWidth === view.width && lastLabelHeight === view.height &&
      lastLabelYaw === camera.yaw && lastLabelPitch === camera.pitch && lastLabelDistance === camera.distance &&
      lastLabelTargetX === camera.target.x && lastLabelTargetY === camera.target.y && lastLabelTargetZ === camera.target.z &&
      lastLabelRevision === frame.revision && lastLabelFitted === frame.fittedDistance &&
      lastState === frame.state && lastStyle === style
    ) return undefined;
    lastLabelWidth = view.width; lastLabelHeight = view.height;
    lastLabelYaw = camera.yaw; lastLabelPitch = camera.pitch; lastLabelDistance = camera.distance;
    lastLabelTargetX = camera.target.x; lastLabelTargetY = camera.target.y; lastLabelTargetZ = camera.target.z;
    lastLabelRevision = frame.revision; lastLabelFitted = frame.fittedDistance;
    lastState = frame.state; lastStyle = style;
    const ratio = Math.min(style.devicePixelRatio, MAX_LABEL_CANVAS / Math.max(1, view.width, view.height));
    const width = Math.max(1, Math.floor(view.width * ratio)), height = Math.max(1, Math.floor(view.height * ratio));
    const previousWidth = resources.canvas.width;
    const previousHeight = resources.canvas.height;
    const zoom = frame.fittedDistance / camera.distance;
    const nodesPaint = !!data.labels && data.nodeLabels !== 'none' && (data.nodeLabels === 'always' || zoom >= 0.5);
    const edgesPaint = !!data.edgeLabels && !!data.withEdgeLabels && zoom >= (data.edgeLabelMinZoom ?? 0.6);
    const start = nodesPaint ? 0 : data.nodeCount, end = edgesPaint ? data.nodeCount + data.source.length : data.nodeCount;
    return { ratio, width, height, resized: previousWidth !== width || previousHeight !== height,
      scan: start < end, start, end, limit: data.spatialAppearance?.labelLimit ?? GRAPH_MAX_PAINTED_LABELS, painted: 0 };
  };
  const considerLabel = (item: number, labels: DecorationLabels, view: DecorationProjection, frame: GraphDecorationFrame): DecorationLabelPaint | undefined => {
    if (labels.painted >= labels.limit || item < 0 || item >= data.nodeCount + data.source.length) return undefined;
    const style = view.style, zoom = frame.fittedDistance / view.orbit.distance, node = item < data.nodeCount;
    if (node ? data.nodeLabels === 'none' || (data.nodeLabels !== 'always' && zoom < 0.5) : !data.withEdgeLabels || zoom < (data.edgeLabelMinZoom ?? 0.6)) return undefined;
    const edge = item - data.nodeCount, appearance = data.spatialAppearance;
    if (!node && appearance && ((appearance.edgeWidths?.[edge] ?? style.lineWidth) <= 0 || (appearance.edgeColors?.[edge * 4 + 3] ?? style.muted.a) <= 0)) return undefined;
    const text = node ? data.labels?.[item] : data.edgeLabels?.[edge]; if (!text) return undefined;
    const a = frame.positionOf(node ? item : data.source[edge]!), b = node ? a : frame.positionOf(data.target[edge]!);
    if (!a || !b) return undefined;
    const anchor = !node && spatialData ? spatialEdgePoint(spatialData, edge, 0.5, frame.positionOf, view as Lyra3dViewport)
      : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
    const projected = anchor ? view.project(anchor) : null; if (!projected) return undefined;
    const rtl = style.direction === 'rtl';
    const radius = node && spatialData ? spatialNodeWorldRadius(spatialData, item, a, view as Lyra3dViewport) * projected.scale : (data.sizes?.[item] ?? style.pointSize) / 2;
    const x = projected.x + (node ? (rtl ? -(radius + 4) : radius + 4) : 0), y = projected.y - (node ? 0 : style.fontSize);
    if (x < 0 || y < 0 || x >= view.width || y >= view.height) return undefined;
    return { text, x, y, width: Math.max(1, Math.min(512, rtl ? x : view.width - x)),
      alpha: !style.forcedColors && frame.state.dimmed.has(item) ? appearance?.dimmedOpacity ?? 0.3 : 1 };
  };
  const labelContextOperation = (operation: number, labels: DecorationLabels, view: DecorationProjection) => {
    const style = view.style, foreground = style.foreground;
    switch (operation) {
      case 0: context!.setTransform(labels.ratio, 0, 0, labels.ratio, 0, 0); break;
      case 1: context!.clearRect(0, 0, view.width, view.height); break;
      // Font-family admission is unchanged; string composition and the native setter are indivisible.
      case 2: context!.font = `${style.fontSize}px ${style.fontFamily}`; break;
      case 3: context!.textBaseline = 'middle'; break;
      case 4: context!.direction = style.direction; context!.textAlign = style.direction === 'rtl' ? 'right' : 'left'; break;
      case 5: context!.fillStyle = `rgba(${foreground.r * 255}, ${foreground.g * 255}, ${foreground.b * 255}, ${foreground.a})`; break;
      case 6: {
        const { r, g, b } = foreground;
        const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
        context!.shadowColor = luminance > Math.sqrt(0.05 * 1.05) - 0.05 ? 'black' : 'white';
        break;
      }
      case 7: context!.shadowBlur = 2 * labels.ratio; break;
    }
  };
  const finishLabels = (labels: DecorationLabels) => {
    if (labels.painted > 0 || lastPainted !== 0 || labels.resized) resources.labelTexture!.needsUpdate = true;
    lastPainted = labels.painted;
  };
  // three.js allocates immutable texture storage on the first upload, so a canvas whose size
  // changes needs a fresh texture rather than an upload into the old storage.
  const resizeLabels = (labels: DecorationLabels) => {
    const canvas = resources.canvas!, previous = resources.labelTexture!;
    canvas.width = labels.width; canvas.height = labels.height;
    // A texture that was never uploaded takes the new size as it is.
    if (lastPainted < 0 && !uploadedLabelTextures.has(previous)) return;
    const texture = resources.labelTexture = decorationLabelTexture(canvas);
    resources.labelMesh!.material.uniforms['labels']!.value = texture;
    previous.dispose();
  };
  const drawLabels = (view: DecorationProjection, frame: GraphDecorationFrame) => {
    const labels = beginLabels(view, frame); if (!labels) return;
    if (labels.resized) resizeLabels(labels);
    for (let operation = 0; operation < 8; operation++) labelContextOperation(operation, labels, view);
    const paint = (item: number) => {
      const value = considerLabel(item, labels, view, frame); if (!value) return;
      context!.globalAlpha = value.alpha; context!.fillText(value.text, value.x, value.y, value.width); labels.painted++;
    };
    if (labels.scan) {
      paint(frame.state.focus); if (frame.state.hover !== frame.state.focus) paint(frame.state.hover);
      for (let item = labels.start; item < labels.end && labels.painted < labels.limit; item++) {
        if (item !== frame.state.focus && item !== frame.state.hover) paint(item);
      }
    }
    context!.globalAlpha = 1; finishLabels(labels);
  };
  const update = (view: DecorationProjection, frame: GraphDecorationFrame): boolean => {
    if (resources.disposed) return false;
    const style = view.style, repaint = lastPaintState !== frame.state || lastPaintStyle !== style;
    const paintColor = repaint ? createPaintColors(style) : undefined;
    let changedEdges: number[] | undefined;
    if (!repaint || (edgeIndices.length === 0 && particleCount === 0)) changedEdges = [];
    else if (lastPaintState !== undefined && lastPaintStyle === style) {
      const rows = changedVisualRows(lastPaintState, frame.state, data.nodeCount + data.source.length);
      changedEdges = rows?.filter(item => item >= data.nodeCount).map(item => item - data.nodeCount);
    }
    lastPaintState = frame.state; lastPaintStyle = style;
    const transformArrows = !arrowViewMatches(view, frame) || lastArrowStyle !== style;
    rememberArrowView(view, frame); lastArrowStyle = style;
    if (transformArrows) {
      for (let index = 0; index < edgeIndices.length; index++) writeArrow(index, view, frame);
      arrows.instanceMatrix.needsUpdate = true; arrowPick.instanceMatrix.needsUpdate = true;
    }
    if (repaint) {
      const rows = changedEdges?.flatMap(edge => { const row = arrowRows.get(edge); return row === undefined ? [] : [row]; });
      if (rows === undefined) for (let index = 0; index < edgeIndices.length; index++) paintArrow(index, view, frame, paintColor);
      else for (const index of rows) paintArrow(index, view, frame, paintColor);
      if (arrows.instanceColor) { if (rows === undefined) markAttributeFull(arrows.instanceColor); else markAttributeRows(arrows.instanceColor, rows); }
    }
    const enabled = !style.reducedMotion && !style.forcedColors && style.lineWidth > 0;
    particles.visible = enabled;
    if (enabled && previousTime !== undefined && Number.isFinite(frame.time)) phase = (phase + Math.max(0, Math.min(100, frame.time - previousTime)) * (data.particleSpeed ?? 0.25) / 1000) % 1;
    previousTime = enabled && Number.isFinite(frame.time) ? frame.time : undefined;
    if (enabled) {
      for (let index = 0; index < particleCount; index++) writeParticle(index, view, frame);
      particles.instanceMatrix.needsUpdate = true;
    }
    if (enabled && repaint) {
      const rows = changedEdges?.flatMap(edge => Array.from({ length: Math.max(0, Math.min(perEdge, particleCount - edge * perEdge)) }, (_, offset) => edge * perEdge + offset));
      if (rows === undefined) for (let index = 0; index < particleCount; index++) paintParticle(index, view, frame, paintColor);
      else for (const index of rows) paintParticle(index, view, frame, paintColor);
      if (particles.instanceColor) { if (rows === undefined) markAttributeFull(particles.instanceColor); else markAttributeRows(particles.instanceColor, rows); }
    }
    drawLabels(view, frame);
    return enabled && particleCount > 0 && (data.particleSpeed ?? 0.25) > 0;
  };
  return {
    update,
    allocationBuffers() { return decorationBuffers(resources, edgeIndices); },
    dispose() { context = null; disposeGraphDecorationResources(resources); },
  };
}

/** Bounded visual-only labels and particles; arrows reuse the owning edge's pick identity.
 * A construction failure releases every native owner already created and detaches it. */
export function createGraphDecorations(viewport: Lyra3dViewport, data: DecorationGraph, createCanvas = () => viewport.canvas.ownerDocument.createElement('canvas')) {
  const owned: { canvas?: HTMLCanvasElement; cone?: ConeGeometry; sphere?: SphereGeometry; arrowMaterial?: MeshBasicMaterial; pickMaterial?: MeshBasicMaterial;
    particleMaterial?: MeshBasicMaterial; arrows?: InstancedMesh<ConeGeometry, MeshBasicMaterial>; arrowPick?: InstancedMesh<ConeGeometry, MeshBasicMaterial>;
    particles?: InstancedMesh<SphereGeometry, MeshBasicMaterial>; labelTexture?: CanvasTexture; labelMaterial?: ShaderMaterial; plane?: PlaneGeometry;
    labelMesh?: Mesh<PlaneGeometry, ShaderMaterial> } = {};
  try {
    const preparedCanvas = owned.canvas = data.labels?.some(Boolean) || data.edgeLabels?.some(Boolean) ? createCanvas() : undefined;
    const context = preparedCanvas?.getContext('2d') ?? null;
    const directed = data.spatialAppearance ? undefined : data.directed;
    let directedCount = 0;
    if (directed) for (let edge = 0; edge < directed.length; edge++) if (directed[edge]) directedCount++;
    const edgeIndices = new Uint32Array(directedCount), arrowRows = new Map<number, number>();
    if (directed) for (let edge = 0, row = 0; edge < directed.length; edge++) if (directed[edge]) { edgeIndices[row] = edge; arrowRows.set(edge, row++); }
    owned.cone = new ConeGeometry(1, 1, 6); owned.sphere = new SphereGeometry(1, 6, 4);
    owned.arrowMaterial = new MeshBasicMaterial(); owned.pickMaterial = createPickMaterial(); owned.particleMaterial = new MeshBasicMaterial();
    const arrows = owned.arrows = new InstancedMesh(owned.cone, owned.arrowMaterial, edgeIndices.length);
    const arrowPick = owned.arrowPick = new InstancedMesh(owned.cone, owned.pickMaterial, edgeIndices.length);
    const particles = owned.particles = new InstancedMesh(owned.sphere, owned.particleMaterial, Math.min(GRAPH_MAX_PARTICLES, data.source.length * (data.particlesPerEdge ?? 0)));
    for (const mesh of [arrows, arrowPick, particles]) mesh.frustumCulled = false;
    if (edgeIndices.length) { viewport.world.add(arrows); viewport.pickWorld.add(arrowPick); }
    if (particles.count) viewport.world.add(particles);
    const pickColor = new Color();
    for (let index = 0; index < edgeIndices.length; index++) {
      const rgb = encodePickId(data.nodeCount + edgeIndices[index]!)!;
      arrowPick.setColorAt(index, pickColor.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255));
    }
    let labelTexture: CanvasTexture | undefined, labelMesh: Mesh<PlaneGeometry, ShaderMaterial> | undefined;
    if (context) {
      labelTexture = owned.labelTexture = decorationLabelTexture(preparedCanvas!);
      owned.labelMaterial = decorationLabelMaterial(labelTexture); owned.plane = new PlaneGeometry(2, 2);
      labelMesh = owned.labelMesh = new Mesh(owned.plane, owned.labelMaterial); labelMesh.frustumCulled = false; labelMesh.renderOrder = 100;
      viewport.scene.add(labelMesh);
    }
    const resources: GraphDecorationResources = { arrows, arrowPick, particles, canvas: preparedCanvas, labelTexture, labelMesh, disposed: false };
    const controller = createDecorationController(decorationColumns(data), resources, edgeIndices, arrowRows, context);
    return { update(frame: GraphDecorationFrame) { return controller.update(viewport, frame); },
      allocationBuffers: controller.allocationBuffers, dispose: controller.dispose };
  } catch (error) {
    const { canvas, cone, sphere, arrowMaterial, pickMaterial, particleMaterial, arrows, arrowPick, particles, labelTexture, labelMaterial, plane, labelMesh } = owned;
    try { disposeAll([
      () => arrows?.removeFromParent(), () => arrowPick?.removeFromParent(), () => particles?.removeFromParent(), () => labelMesh?.removeFromParent(),
      () => arrows?.dispose(), () => arrowPick?.dispose(), () => particles?.dispose(), () => cone?.dispose(), () => sphere?.dispose(),
      () => arrowMaterial?.dispose(), () => pickMaterial?.dispose(), () => particleMaterial?.dispose(), () => labelTexture?.dispose(),
      () => labelMaterial?.dispose(), () => plane?.dispose(), () => { if (canvas) canvas.width = 1; }, () => { if (canvas) canvas.height = 1; },
    ]); } catch { /* Keep the construction failure; every owner was attempted. */ }
    throw error;
  }
}
