import type { LyraMapCustomLayer, LyraMapCustomLayerContext, LyraMapCustomLayerFrame,
  LyraMapGeographicOrigin, LyraMapGeographicShader } from '../../../internal/map-custom-layer-types.js';
import { canonicalLongitude, latitudeFromWorldY, lineWorldShift, MERCATOR_LATITUDE_LIMIT, mercatorWorldY,
  TILE_EXTENT } from './map-scene-line-encoding.js';
import type { SceneLineCoordinate } from './map-scene-lines.js';

/** One path or arc with resolved presentation; `rgba` alpha already includes opacity. */
export interface ElevatedSceneLine {
  readonly id: string;
  readonly coordinates: readonly SceneLineCoordinate[];
  /** Per-vertex terrain weight, see `SceneLineGeometry.terrain`. */
  readonly terrain: readonly number[];
  readonly rgba: readonly [number, number, number, number];
  /** CSS pixels. */
  readonly width: number;
}

const FLOATS = 13;
/**
 * Native tile-local units a vertex may lie from its draw chunk's origin tile. The globe shader
 * reserves y values beyond +/-32767.5 for the poles, so chunks keep a margin well inside that.
 */
const CHUNK_RANGE = 3 * TILE_EXTENT;
/** Longest subdivided piece of one segment, in tiles: a chunk starting inside its origin tile still fits. */
const PIECE_TILES = 1.5;
// Shared by the whole layer. Each piece adds one quad and at most one draw chunk.
const PIECE_LIMIT = 262_144;
const mercatorLatitude = (value: number): number => Math.max(-MERCATOR_LATITUDE_LIMIT, Math.min(MERCATOR_LATITUDE_LIMIT, value));
const vertexBody = `
in vec3 a_lr_position;
in vec3 a_lr_other;
in vec2 a_lr_side;
in vec4 a_lr_color;
in float a_lr_width;
uniform vec2 u_lr_viewport;
uniform float u_lr_pixel_ratio;
out vec4 v_lr_color;
out vec3 v_lr_sphere;
const float LR_NEAR_W = 1e-6;
void main() {
  vec4 here = lrProjectPosition(a_lr_position);
  vec4 there = lrProjectPosition(a_lr_other);
  v_lr_color = a_lr_color;
  vec3 position = a_lr_position;
  if (here.w <= LR_NEAR_W && there.w <= LR_NEAR_W) { v_lr_sphere = lrHorizonPosition(position); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // Clip an endpoint behind the camera to the near plane, so the visible part of the segment draws.
  if (here.w <= LR_NEAR_W) {
    float t = (LR_NEAR_W - here.w) / (there.w - here.w);
    here = mix(here, there, t);
    position = mix(a_lr_position, a_lr_other, t);
  } else if (there.w <= LR_NEAR_W) {
    float t = (LR_NEAR_W - there.w) / (here.w - there.w);
    there = mix(there, here, t);
  }
  v_lr_sphere = lrHorizonPosition(position);
  vec2 halfSize = u_lr_viewport * 0.5;
  vec2 direction = (there.xy / there.w - here.xy / here.w) * halfSize * a_lr_side.y;
  float run = length(direction);
  vec2 normal = run > 0.0 ? vec2(-direction.y, direction.x) / run : vec2(0.0);
  vec2 offset = normal * a_lr_side.x * a_lr_width * 0.5 * u_lr_pixel_ratio;
  gl_Position = here + vec4(offset / halfSize * here.w, 0.0, 0.0);
}`;
const fragmentBody = `
in vec4 v_lr_color;
in vec3 v_lr_sphere;
out vec4 lr_color;
void main() {
  if (lrHorizonOccluded(v_lr_sphere)) discard;
  lr_color = vec4(v_lr_color.rgb * v_lr_color.a, v_lr_color.a);
}`;
const attributes = [['a_lr_position', 3, 0], ['a_lr_other', 3, 3], ['a_lr_side', 2, 6], ['a_lr_color', 4, 8], ['a_lr_width', 1, 12]] as const;

interface Program { readonly program: WebGLProgram; readonly shaders: readonly WebGLShader[]; readonly locations: Map<string, WebGLUniformLocation | null> }
interface LineBuffer {
  readonly vao: WebGLVertexArrayObject;
  readonly buffer: WebGLBuffer;
  samples?: ElevatedLineSamples;
  chunks?: readonly ElevatedLineChunk[];
  /** Terrain heights of the uploaded vertices, and the view revision they were resolved for. */
  heights?: Float64Array;
  heightsRevision?: number;
  data?: Float32Array;
  uploaded: boolean;
}

/** One line resampled for a tile zoom: unwrapped longitude, latitude, altitude and terrain weight. */
export interface ElevatedLineSamples {
  readonly zoom: number;
  readonly longitude: Float64Array;
  readonly latitude: Float64Array;
  readonly altitude: Float64Array;
  readonly terrain: Float64Array;
  /** Index of each segment's start; a segment ends at the next vertex. */
  readonly segments: Uint32Array;
  readonly terrainDependent: boolean;
}

function subdivision(line: ElevatedSceneLine, zoom: number, remaining: number) {
  const size = 2 ** zoom, rows = line.coordinates;
  const worldX = (longitude: number): number => (longitude + 180) / 360 * size;
  const pieces = new Uint32Array(Math.max(0, rows.length - 1));
  let count = 0;
  for (let index = 1; index < rows.length; index++) {
    const a = rows[index - 1]!, b = rows[index]!;
    const span = Math.max(Math.abs(worldX(b[0]) - worldX(a[0])),
      Math.abs(mercatorWorldY(b[1]) - mercatorWorldY(a[1])) * size);
    const needed = Math.max(1, Math.ceil(span / PIECE_TILES));
    if (!Number.isFinite(needed) || count + needed > remaining) return undefined;
    pieces[index - 1] = needed;
    count += needed;
  }
  return { pieces, count };
}

/**
 * Resamples a line for `zoom` so no segment spans more than {@link PIECE_TILES} tiles. Long
 * segments are subdivided straight in Mercator space, interpolating altitude and terrain weight.
 */
export function elevatedLineSamples(line: ElevatedSceneLine, zoom: number,
  plan = subdivision(line, zoom, PIECE_LIMIT)): ElevatedLineSamples {
  if (!plan) throw new RangeError('Scene line subdivision limit exceeded');
  const { pieces } = plan, rows = line.coordinates, count = rows.length;
  const total = plan.count + 1;
  const longitude = new Float64Array(total), latitude = new Float64Array(total);
  const altitude = new Float64Array(total), terrain = new Float64Array(total);
  const segments: number[] = [];
  let terrainDependent = false, write = 0;
  const put = (lng: number, lat: number, alt: number, weight: number): void => {
    longitude[write] = lng; latitude[write] = lat; altitude[write] = alt; terrain[write] = weight;
    if (weight !== 0) terrainDependent = true;
    write++;
  };
  put(rows[0]![0], rows[0]![1], rows[0]![2], line.terrain[0]!);
  for (let index = 1; index < count; index++) {
    const a = rows[index - 1]!, b = rows[index]!, steps = pieces[index - 1]!;
    const wa = line.terrain[index - 1]!, wb = line.terrain[index]!;
    const ya = mercatorWorldY(a[1]), yb = mercatorWorldY(b[1]);
    for (let step = 1; step <= steps; step++) {
      segments.push(write - 1);
      if (step === steps) { put(b[0], b[1], b[2], wb); break; }
      const t = step / steps;
      put(a[0] + (b[0] - a[0]) * t, latitudeFromWorldY(ya + (yb - ya) * t), a[2] + (b[2] - a[2]) * t, wa + (wb - wa) * t);
    }
  }
  return { zoom, longitude: longitude.subarray(0, write), latitude: latitude.subarray(0, write),
    altitude: altitude.subarray(0, write), terrain: terrain.subarray(0, write), segments: Uint32Array.from(segments),
    terrainDependent };
}

/** A run of consecutive segments encoded against one origin. */
export interface ElevatedLineChunk {
  readonly origin: LyraMapGeographicOrigin;
  /** First segment (index into `segments`) and segment count. */
  readonly first: number;
  readonly count: number;
}

/**
 * Splits segments into runs whose every vertex encodes within {@link CHUNK_RANGE} of the run's
 * origin, each origin taken at the run's first vertex.
 */
export function elevatedLineChunks(samples: ElevatedLineSamples,
  frameFor: (lngLat: readonly [number, number]) => LyraMapGeographicOrigin): readonly ElevatedLineChunk[] {
  const chunks: ElevatedLineChunk[] = [];
  const { segments, longitude, latitude } = samples;
  const originAt = (vertex: number): LyraMapGeographicOrigin =>
    frameFor([canonicalLongitude(longitude[vertex]!), mercatorLatitude(latitude[vertex]!)]);
  const fits = (vertex: number, start: number, origin: LyraMapGeographicOrigin): boolean => {
    const size = 2 ** origin.tile.z, shift = lineWorldShift(longitude[start]!);
    const x = (((longitude[vertex]! + shift) + 180) / 360 * size - origin.tile.x) * TILE_EXTENT;
    const y = (mercatorWorldY(latitude[vertex]!) * size - origin.tile.y) * TILE_EXTENT;
    return Math.abs(x) <= CHUNK_RANGE && Math.abs(y) <= CHUNK_RANGE;
  };
  let first = 0, start = -1, origin: LyraMapGeographicOrigin | undefined;
  for (let index = 0; index < segments.length; index++) {
    const a = segments[index]!, b = a + 1;
    if (!origin || !fits(b, start, origin)) {
      if (origin && index > first) chunks.push(Object.freeze({ origin, first, count: index - first }));
      first = index; start = a; origin = originAt(a);
      if (!fits(a, start, origin) || !fits(b, start, origin)) throw new RangeError('Scene line outside tile range');
    }
  }
  if (origin && segments.length > first) chunks.push(Object.freeze({ origin, first, count: segments.length - first }));
  return chunks;
}

/**
 * Writes the triangle list for `chunks` into `target` (allocated when absent or too small): each
 * segment is a quad whose corners carry both endpoints, so the vertex shader extrudes `width` CSS
 * pixels perpendicular to the projected segment. `heights` holds absolute terrain heights per sample.
 */
export function writeElevatedLineVertices(line: ElevatedSceneLine, samples: ElevatedLineSamples,
  chunks: readonly ElevatedLineChunk[], heights: Float64Array | undefined, target?: Float32Array): Float32Array {
  const segmentCount = chunks.reduce((sum, chunk) => sum + chunk.count, 0);
  const length = segmentCount * 6 * FLOATS;
  const data = target && target.length >= length ? target : new Float32Array(length);
  const [red, green, blue, alpha] = line.rgba, width = line.width;
  const { longitude, latitude, altitude, terrain, segments } = samples;
  let offset = 0;
  for (const chunk of chunks) {
    const { tile } = chunk.origin, size = 2 ** tile.z;
    const shift = lineWorldShift(longitude[segments[chunk.first]!]!);
    const encodeX = (vertex: number): number => (((longitude[vertex]! + shift) + 180) / 360 * size - tile.x) * TILE_EXTENT;
    const encodeY = (vertex: number): number => (mercatorWorldY(latitude[vertex]!) * size - tile.y) * TILE_EXTENT;
    const encodeZ = (vertex: number): number => altitude[vertex]! + (heights ? terrain[vertex]! * heights[vertex]! : 0);
    for (let index = chunk.first; index < chunk.first + chunk.count; index++) {
      const a = segments[index]!, b = a + 1;
      const ax = encodeX(a), ay = encodeY(a), az = encodeZ(a), bx = encodeX(b), by = encodeY(b), bz = encodeZ(b);
      const corner = (selfX: number, selfY: number, selfZ: number, otherX: number, otherY: number, otherZ: number,
        side: number, direction: number): void => {
        data[offset] = selfX; data[offset + 1] = selfY; data[offset + 2] = selfZ;
        data[offset + 3] = otherX; data[offset + 4] = otherY; data[offset + 5] = otherZ;
        data[offset + 6] = side; data[offset + 7] = direction;
        data[offset + 8] = red; data[offset + 9] = green; data[offset + 10] = blue; data[offset + 11] = alpha;
        data[offset + 12] = width;
        offset += FLOATS;
      };
      corner(ax, ay, az, bx, by, bz, -1, 1); corner(ax, ay, az, bx, by, bz, 1, 1); corner(bx, by, bz, ax, ay, az, -1, -1);
      corner(bx, by, bz, ax, ay, az, -1, -1); corner(ax, ay, az, bx, by, bz, 1, 1); corner(bx, by, bz, ax, ay, az, 1, -1);
    }
  }
  return length === data.length ? data : data.subarray(0, length);
}

/** A custom 3D layer drawing elevated scene paths and arcs at their authored altitude. */
export function createElevatedSceneLineLayer(id: string, lines: readonly ElevatedSceneLine[], before?: string): LyraMapCustomLayer {
  return Object.freeze({ id, label: 'Scene paths and arcs', ...(before ? { before } : {}), create(context: LyraMapCustomLayerContext) {
    const { gl } = context;
    const programs = new Map<string, Program>(), buffers = new Map<string, LineBuffer>();
    const visible = lines.filter(line => line.coordinates.length >= 2 && line.rgba[3] !== 0);
    let disposed = false, plannedZoom: number | undefined;

    function compile(shader: LyraMapGeographicShader): Program {
      const source = `${shader.defines}\n${shader.vertexPrelude}\n${shader.fragmentPrelude}`;
      const cached = programs.get(source);
      if (cached) return cached;
      const shaders: WebGLShader[] = [];
      let program: WebGLProgram | null = null;
      try {
        for (const [type, prelude, body] of [[gl.VERTEX_SHADER, shader.vertexPrelude, vertexBody],
          [gl.FRAGMENT_SHADER, shader.fragmentPrelude, fragmentBody]] as const) {
          const created = gl.createShader(type);
          if (!created) throw new Error('Scene line shader unavailable');
          shaders.push(created);
          gl.shaderSource(created, `#version 300 es\nprecision highp float;\n${shader.defines}\n${prelude}\n${body}`);
          gl.compileShader(created);
          if (!gl.getShaderParameter(created, gl.COMPILE_STATUS)) throw new Error('Scene line shader failed to compile');
        }
        program = gl.createProgram();
        if (!program) throw new Error('Scene line program unavailable');
        for (const created of shaders) gl.attachShader(program, created);
        for (const [index, [name]] of attributes.entries()) gl.bindAttribLocation(program, index, name);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Scene line program failed to link');
        const value: Program = { program, shaders, locations: new Map() };
        programs.set(source, value);
        return value;
      } catch (error) {
        if (program) gl.deleteProgram(program);
        for (const created of shaders) gl.deleteShader(created);
        throw error;
      }
    }
    function location(program: Program, name: string): WebGLUniformLocation | null {
      if (!program.locations.has(name)) program.locations.set(name, gl.getUniformLocation(program.program, name));
      return program.locations.get(name)!;
    }
    function bufferFor(line: ElevatedSceneLine): LineBuffer {
      let owned = buffers.get(line.id);
      if (owned) return owned;
      const vao = gl.createVertexArray();
      if (!vao) throw new Error('Scene line buffer unavailable');
      let buffer: WebGLBuffer | null = null;
      try {
        buffer = gl.createBuffer();
        if (!buffer) throw new Error('Scene line buffer unavailable');
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        attributes.forEach(([, size, offset], index) => {
          gl.enableVertexAttribArray(index);
          gl.vertexAttribPointer(index, size, gl.FLOAT, false, FLOATS * 4, offset * 4);
        });
        gl.bindVertexArray(null);
        owned = { vao, buffer, uploaded: false };
        buffers.set(line.id, owned);
        return owned;
      } catch (error) {
        gl.deleteVertexArray(vao);
        if (buffer) gl.deleteBuffer(buffer);
        throw error;
      }
    }
    /** Absolute terrain heights per sample, or undefined while any needed height is pending. */
    function heights(frame: LyraMapCustomLayerFrame, samples: ElevatedLineSamples): Float64Array | undefined {
      const result = new Float64Array(samples.terrain.length);
      for (let index = 0; index < result.length; index++) {
        if (samples.terrain[index] === 0) continue;
        const resolved = frame.geographic.resolve({ lngLat: [canonicalLongitude(samples.longitude[index]!),
          mercatorLatitude(samples.latitude[index]!)], altitudeReference: 'terrain' });
        if (resolved.status === 'terrain-pending') return undefined;
        // Without displayed terrain the surface is sea level.
        result[index] = resolved.status === 'resolved' ? resolved.altitude : 0;
      }
      return result;
    }
    function sameHeights(first: Float64Array | undefined, second: Float64Array): boolean {
      if (!first || first.length !== second.length) return false;
      for (let index = 0; index < first.length; index++) if (!Object.is(first[index], second[index])) return false;
      return true;
    }
    const frameFor = (lngLat: readonly [number, number]) => context.geographic.frameFor({ lngLat: [lngLat[0], lngLat[1]] });
    /** Current origins for cached chunks, or undefined when the partition no longer matches the view's tiles. */
    function currentOrigins(owned: LineBuffer): readonly LyraMapGeographicOrigin[] | undefined {
      const { samples, chunks } = owned;
      if (!samples || !chunks) return undefined;
      const origins: LyraMapGeographicOrigin[] = [];
      for (const chunk of chunks) {
        const start = samples.segments[chunk.first]!;
        const origin = frameFor([canonicalLongitude(samples.longitude[start]!), mercatorLatitude(samples.latitude[start]!)]);
        const { tile } = chunk.origin;
        if (origin.tile.z !== tile.z || origin.tile.x !== tile.x || origin.tile.y !== tile.y) return undefined;
        origins.push(origin);
      }
      return origins;
    }

    return {
      render(frame: LyraMapCustomLayerFrame) {
        if (disposed || !visible.length) return;
        // The bridge uses a single tile zoom for the view. Count every line before expanding
        // any of them, so a failed layer can fall back without drawing a partial frame.
        const first = visible[0]!.coordinates[0]!;
        const zoom = frameFor([canonicalLongitude(first[0]), mercatorLatitude(first[1])]).tile.z;
        let plans: Map<string, NonNullable<ReturnType<typeof subdivision>>> | undefined;
        if (plannedZoom !== zoom) {
          plans = new Map();
          let remaining = PIECE_LIMIT;
          for (const line of visible) {
            const plan = subdivision(line, zoom, remaining);
            if (!plan) { context.reportState('unavailable', 'resource'); return; }
            plans.set(line.id, plan);
            remaining -= plan.count;
          }
          plannedZoom = zoom;
        }
        const viewport = [frame.width * frame.pixelRatio, frame.height * frame.pixelRatio] as const;
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        for (const line of visible) {
          const owned = bufferFor(line);
          // Geometry depends only on the tile zoom and each chunk's origin tile; panning within the
          // same tiles reuses the uploaded vertices. Rebuilt geometry stays marked for upload until
          // it reaches the buffer, also across frames skipped while terrain is pending.
          if (!owned.samples || owned.samples.zoom !== zoom) {
            owned.samples = elevatedLineSamples(line, zoom, plans?.get(line.id));
            owned.data = undefined; owned.heights = undefined; owned.chunks = undefined; owned.uploaded = false;
          }
          let origins = currentOrigins(owned);
          if (!origins) {
            owned.chunks = elevatedLineChunks(owned.samples, frameFor); owned.uploaded = false;
            origins = owned.chunks.map(chunk => chunk.origin);
          }
          const samples = owned.samples, chunks = owned.chunks!;
          if (samples.terrainDependent && (!owned.uploaded || owned.heightsRevision !== frame.revision)) {
            const sampled = heights(frame, samples);
            // Stale heights are never drawn while the current terrain is pending.
            if (!sampled) { owned.heightsRevision = undefined; continue; }
            owned.heightsRevision = frame.revision;
            if (!sameHeights(owned.heights, sampled)) { owned.heights = sampled; owned.uploaded = false; }
          }
          if (!owned.uploaded) {
            const data = owned.data = writeElevatedLineVertices(line, samples, chunks,
              samples.terrainDependent ? owned.heights : undefined, owned.data);
            gl.bindBuffer(gl.ARRAY_BUFFER, owned.buffer);
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
            owned.uploaded = true;
          }
          gl.bindVertexArray(owned.vao);
          let firstVertex = 0;
          chunks.forEach((chunk, index) => {
            const shader = frame.geographic.shader(origins[index]!), program = compile(shader);
            gl.useProgram(program.program);
            for (const uniform of shader.uniforms) {
              const target = location(program, uniform.name);
              if (!target) continue;
              if (uniform.type === 'float') gl.uniform1f(target, uniform.value);
              else if (uniform.type === 'vec4') gl.uniform4fv(target, uniform.value);
              else gl.uniformMatrix4fv(target, false, uniform.value);
            }
            gl.uniform2f(location(program, 'u_lr_viewport'), viewport[0], viewport[1]);
            gl.uniform1f(location(program, 'u_lr_pixel_ratio'), frame.pixelRatio);
            gl.drawArrays(gl.TRIANGLES, firstVertex, chunk.count * 6);
            firstVertex += chunk.count * 6;
          });
        }
        gl.bindVertexArray(null);
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        if (gl.isContextLost()) { programs.clear(); buffers.clear(); return; }
        for (const owned of buffers.values()) { gl.deleteVertexArray(owned.vao); gl.deleteBuffer(owned.buffer); }
        for (const program of programs.values()) {
          gl.deleteProgram(program.program);
          for (const shader of program.shaders) gl.deleteShader(shader);
        }
        programs.clear(); buffers.clear();
      },
    };
  } });
}
