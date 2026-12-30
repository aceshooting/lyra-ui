import { DoubleSide, Color, ColorManagement, InstancedBufferAttribute, InstancedBufferGeometry, LinearSRGBColorSpace, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector2 } from 'three';
import type { Lyra3dState } from '../core/contract.js';
import { createPickColors } from '../core/picking.js';
import type { Lyra3dRgba, ResolvedLyra3dStyle } from '../core/style.js';
import { isThreePerspectiveCamera } from '../core/three-brands.js';
import type { AdmittedPointsData } from './data.js';
import { markAttributeFull, markAttributeRows } from '../core/attribute-updates.js';
import type { VisualStateRows } from '../core/visual-state.js';
import { createPaintColors, type PaintColors } from '../core/paint-colors.js';
import { disposeLineBatchResources, disposePointBatchResources, type LineBatchResources, type PointBatchResources } from './resources.js';

// The draw hook retains only uniform resources, not the semantic batch factory's scope.
function pointPickHook(viewportSize: Vector2, pickViewportSize: Vector2, pickMaterial: ShaderMaterial): Mesh['onBeforeRender'] {
  return (_renderer, _scene, camera) => {
    const view = isThreePerspectiveCamera(camera) ? camera.view : null;
    pickViewportSize.copy(viewportSize);
    if (view?.enabled) pickViewportSize.set(viewportSize.x * view.width / view.fullWidth, viewportSize.y * view.height / view.fullHeight);
    pickMaterial.uniformsNeedUpdate = true;
  };
}

function quads(count: number): InstancedBufferGeometry {
  const plane = new PlaneGeometry(2, 2);
  const geometry = new InstancedBufferGeometry();
  geometry.index = plane.index; geometry.attributes = { ...plane.attributes }; geometry.instanceCount = count;
  plane.dispose();
  return geometry;
}
const pointVertex = `
attribute vec3 pointPosition;
attribute float pointSize;
attribute vec3 pointColor;
attribute vec3 pickColor;
uniform vec2 viewportSize;
uniform float worldUnitsPerSize;
varying vec2 disk;
varying vec3 tint;
void main() {
  disk = uv * 2.0 - 1.0;
  #ifdef PICKING
    tint = pickColor;
  #else
    tint = pointColor;
  #endif
  if (worldUnitsPerSize > 0.0) {
    vec4 centre = modelViewMatrix * vec4(pointPosition, 1.0);
    centre.xy += position.xy * pointSize * worldUnitsPerSize * 0.5;
    gl_Position = projectionMatrix * centre;
  } else {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pointPosition, 1.0);
    gl_Position.xy += position.xy * pointSize / viewportSize * gl_Position.w;
  }
}`;
const pointFragment = `
varying vec2 disk;
varying vec3 tint;
void main() {
  if (dot(disk, disk) > 1.0) discard;
  gl_FragColor = vec4(tint, 1.0);
  #ifndef PICKING
    #include <colorspace_fragment>
  #endif
}`;

const sameRgb = (a: Lyra3dRgba, b: Lyra3dRgba): boolean => a.r === b.r && a.g === b.g && a.b === b.b;

/** Point attributes store RGB only. In forced colors the foreground replaces the palette. */
function samePointColors(a: ResolvedLyra3dStyle, b: ResolvedLyra3dStyle, explicit: boolean): boolean {
  if (a.forcedColors !== b.forcedColors || !sameRgb(a.focus, b.focus) || !sameRgb(a.accent, b.accent)) return false;
  if (b.forcedColors) return sameRgb(a.foreground, b.foreground);
  return explicit || a.palette.length === b.palette.length && a.palette.every((value, i) => sameRgb(value, b.palette[i]!));
}

/** One shared attribute geometry for normal and ID passes, without per-point matrices or objects. */
export function createPointBatch(data: AdmittedPointsData) {
  const count = data.positions.length / 3;
  const geometry = quads(count);
  geometry.setAttribute('pointPosition', new InstancedBufferAttribute(data.positions, 3));
  // Admitted sizes are an engine-owned copy that is never written, so the attribute shares them.
  geometry.setAttribute('pointSize', new InstancedBufferAttribute(data.sizes ?? new Float32Array(count), 1));
  geometry.setAttribute('pointColor', new InstancedBufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('pickColor', new InstancedBufferAttribute(createPickColors(count), 3));
  const viewportSize = new Vector2(1, 1);
  const material = new ShaderMaterial({ side: DoubleSide, forceSinglePass: true, uniforms: { viewportSize: { value: viewportSize }, worldUnitsPerSize: { value: 0 } }, vertexShader: pointVertex, fragmentShader: pointFragment });
  const pickViewportSize = new Vector2(1, 1);
  const pickMaterial = new ShaderMaterial({ side: DoubleSide, forceSinglePass: true, uniforms: { viewportSize: { value: pickViewportSize }, worldUnitsPerSize: { value: 0 } }, defines: { PICKING: 1 }, vertexShader: pointVertex, fragmentShader: pointFragment, toneMapped: false });
  const mesh = new Mesh(geometry, material); const pick = new Mesh(geometry, pickMaterial);
  mesh.frustumCulled = pick.frustumCulled = false;
  pick.onBeforeRender = pointPickHook(viewportSize, pickViewportSize, pickMaterial);
  const resources: PointBatchResources = { geometry, material, pickMaterial, mesh, pick, disposed: false };
  const color = new Color();
  const pointColors = geometry.getAttribute('pointColor') as InstancedBufferAttribute;
  const paintRow = (row: number, style: ResolvedLyra3dStyle, state: Lyra3dState, paintColor: PaintColors) => {
    const override = state.focus === row ? style.focus : state.selected.has(row) || state.hover === row ? style.accent : style.forcedColors ? style.foreground : undefined;
    if (data.colors && !override) {
      // Loader colors already use linear-sRGB; only style colors need the input transfer.
      color.setRGB(data.colors[row * 3]!, data.colors[row * 3 + 1]!, data.colors[row * 3 + 2]!, LinearSRGBColorSpace);
    } else {
      const value = override ?? style.palette[(data.categories?.[row] ?? 0) % style.palette.length]!;
      paintColor(value, color);
    }
    if (!style.forcedColors && state.dimmed.has(row)) color.multiplyScalar(0.3);
    pointColors.setXYZ(row, color.r, color.g, color.b);
  };
  let managed = ColorManagement.enabled;
  let space = ColorManagement.workingColorSpace;
  const encodingChanged = () => managed !== ColorManagement.enabled || space !== ColorManagement.workingColorSpace;
  const paintColors = (style: ResolvedLyra3dStyle, state: Lyra3dState, rows: VisualStateRows) => {
    const paintColor = createPaintColors(style);
    if (rows === null || encodingChanged()) {
      for (let row = 0; row < count; row++) paintRow(row, style, state, paintColor);
      markAttributeFull(pointColors);
      managed = ColorManagement.enabled;
      space = ColorManagement.workingColorSpace;
    } else {
      for (const row of rows) if (Number.isInteger(row) && row >= 0 && row < count) paintRow(row, style, state, paintColor);
      markAttributeRows(pointColors, rows);
    }
  };
  return {
    mesh, pick, resources,
    resize(width: number, height: number) { viewportSize.set(Math.max(1, width), Math.max(1, height)); },
    paint(style: ResolvedLyra3dStyle, state: Lyra3dState, previous?: ResolvedLyra3dStyle) {
      if (!previous || encodingChanged() || !samePointColors(previous, style, !!data.colors)) paintColors(style, state, null);
      if (!data.sizes && previous?.pointSize !== style.pointSize) {
        const sizes = geometry.getAttribute('pointSize') as InstancedBufferAttribute;
        (sizes.array as Float32Array).fill(style.pointSize);
        markAttributeFull(sizes);
      }
    },
    paintState: paintColors,
    dispose() { disposePointBatchResources(resources); },
  };
}

const lineVertex = `
attribute vec3 lineStart;
attribute vec3 lineEnd;
uniform vec2 viewportSize;
uniform float lineWidth;
uniform float worldUnitsPerSize;
void main() {
  if (worldUnitsPerSize > 0.0) {
    vec4 eyeStart = modelViewMatrix * vec4(lineStart, 1.0);
    vec4 eyeEnd = modelViewMatrix * vec4(lineEnd, 1.0);
    vec4 a = projectionMatrix * eyeStart;
    vec4 b = projectionMatrix * eyeEnd;
    vec3 direction = eyeEnd.xyz - eyeStart.xyz;
    vec3 midpoint = (eyeStart.xyz + eyeEnd.xyz) * 0.5;
    float segmentLength = length(direction);
    float eyeDistance = length(midpoint);
    vec3 perpendicular = vec3(0.0);
    if (segmentLength > 0.0 && eyeDistance > 0.0) {
      perpendicular = cross(direction / segmentLength, midpoint / eyeDistance);
    }
    float perpendicularLength = length(perpendicular);
    if (a.z < -a.w || b.z < -b.w || perpendicularLength < 0.000001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    } else {
      vec4 endpoint = mix(eyeStart, eyeEnd, uv.x);
      endpoint.xyz += perpendicular / perpendicularLength * position.y * lineWidth * worldUnitsPerSize * 0.5;
      gl_Position = projectionMatrix * endpoint;
    }
    return;
  }
  vec4 a = projectionMatrix * modelViewMatrix * vec4(lineStart, 1.0);
  vec4 b = projectionMatrix * modelViewMatrix * vec4(lineEnd, 1.0);
  vec2 delta = (b.xy / b.w - a.xy / a.w) * viewportSize;
  float span = length(delta);
  if (a.z < -a.w || b.z < -b.w || span < 0.0001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  } else {
    gl_Position = mix(a, b, uv.x);
    vec2 perpendicular = vec2(-delta.y, delta.x) / span;
    gl_Position.xy += perpendicular * position.y * lineWidth / viewportSize * gl_Position.w;
  }
}`;
/** Screen-space-width lines are visual only; the stable point-row pick space stays unchanged. */
export function createLineBatch(endpoints: Float32Array) {
  const count = endpoints.length / 6;
  const start = new Float32Array(count * 3); const end = new Float32Array(count * 3);
  for (let row = 0; row < count; row += 1) {
    for (let axis = 0; axis < 3; axis += 1) { start[row * 3 + axis] = endpoints[row * 6 + axis]!; end[row * 3 + axis] = endpoints[row * 6 + 3 + axis]!; }
  }
  return createLineBatchColumns(start, end);
}

/** Lines between point rows, written straight into the endpoint attributes without an interleaved copy. */
export function createSegmentLineBatch(positions: Float32Array, segments: Uint32Array) {
  const count = segments.length / 2;
  const start = new Float32Array(count * 3); const end = new Float32Array(count * 3);
  for (let row = 0; row < count; row += 1) {
    const from = segments[row * 2]! * 3, to = segments[row * 2 + 1]! * 3;
    for (let axis = 0; axis < 3; axis += 1) { start[row * 3 + axis] = positions[from + axis]!; end[row * 3 + axis] = positions[to + axis]!; }
  }
  return createLineBatchColumns(start, end);
}

function createLineBatchColumns(start: Float32Array, end: Float32Array) {
  const count = start.length / 3;
  const geometry = quads(count);
  geometry.setAttribute('lineStart', new InstancedBufferAttribute(start, 3)); geometry.setAttribute('lineEnd', new InstancedBufferAttribute(end, 3));
  const material = new ShaderMaterial({ side: DoubleSide, forceSinglePass: true, uniforms: { viewportSize: { value: new Vector2(1, 1) }, lineWidth: { value: 1 }, worldUnitsPerSize: { value: 0 }, tint: { value: new Color() } }, vertexShader: lineVertex,
    fragmentShader: 'uniform vec3 tint; void main() { gl_FragColor = vec4(tint, 1.0);\n#include <colorspace_fragment>\n}' });
  const mesh = new Mesh(geometry, material); mesh.frustumCulled = false;
  const resources: LineBatchResources = { geometry, material, mesh, disposed: false };
  let lastStyle: ResolvedLyra3dStyle | undefined, lastWidth = -1, lastHeight = -1, lastAxis: boolean | undefined;
  return {
    mesh, resources,
    update(style: ResolvedLyra3dStyle, width: number, height: number, axis = false) {
      const safeW = Math.max(1, width), safeH = Math.max(1, height);
      if (style === lastStyle && safeW === lastWidth && safeH === lastHeight && axis === lastAxis) return;
      lastStyle = style; lastWidth = safeW; lastHeight = safeH; lastAxis = axis;
      (material.uniforms['viewportSize']!.value as Vector2).set(safeW, safeH);
      material.uniforms['lineWidth']!.value = style.lineWidth;
      const value = style.forcedColors || axis ? style.foreground : style.muted;
      (material.uniforms['tint']!.value as Color).setRGB(value.r, value.g, value.b, SRGBColorSpace);
    },
    dispose() { disposeLineBatchResources(resources); },
  };
}

/** Configures only visible resources: the ID pass of points keeps its inline pixel calibration, and
 *  ribbons keep their endpoint attributes and relative widths. */
export function configureBatchXr(resources: PointBatchResources | LineBatchResources, units: number): void {
  if (resources.disposed || !resources.material) throw new DOMException('The batch is disposed.', 'InvalidStateError');
  if (!Number.isFinite(units) || units <= 0 || !Number.isFinite(Math.fround(units)) || Math.fround(units) === 0) throw new RangeError('Invalid world size units.');
  resources.material.uniforms['worldUnitsPerSize']!.value = units;
  resources.material.uniformsNeedUpdate = true;
}
