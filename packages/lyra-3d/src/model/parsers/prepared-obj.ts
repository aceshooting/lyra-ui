import { ModelAdmissionError } from '../admission.js';
import { scanModelLine } from '../model-text-work.js';
import type { ModelAttributeDescriptor, ModelDescriptor, ModelGeometryDescriptor, ModelMaterialDescriptor, ModelNodeDescriptor, ModelPreparedDecoder } from '../model-prepared-types.js';
import { createModelGeneratorWork, modelWorkBatch, type ModelWorkGenerator } from '../model-work-generator.js';

interface ObjSection {
  name: string; declared: boolean; smooth: boolean; kind: 'mesh' | 'line-segments' | 'points';
  position: number; normal: number; color: number; uv: number;
  positions: number; normals: number; colors: number; uvs: number; hasUV: boolean;
}
const identity = (): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const indexOf = (value: string | undefined, count: number): number => { const index = Number.parseInt(value ?? '', 10); return index >= 0 ? index - 1 : count + index; };

export const createPreparedObj: ModelPreparedDecoder = (input, services) => {
  if (input.plan.format !== 'obj' || input.input.format !== 'obj') throw new ModelAdmissionError('unsupported');
  const plan = input.plan;
  function* decode(): ModelWorkGenerator<ModelDescriptor> {
    yield 'records'; const sourcePositions = services.allocateAttribute('f64', plan.vertices * 3) as Float64Array;
    const sourceColors = plan.hasColors ? (yield 'records', services.allocateAttribute('f64', plan.vertices * 3) as Float64Array) : undefined;
    const sourceNormals = plan.normals > 0 ? (yield 'records', services.allocateAttribute('f64', plan.normals * 3) as Float64Array) : undefined;
    const sourceUvs = plan.uvs > 0 ? (yield 'records', services.allocateAttribute('f64', plan.uvs * 2) as Float64Array) : undefined;
    yield 'records'; const positions = services.allocateAttribute('f32', input.counts.vertices * 3) as Float32Array;
    yield 'records'; const normals = services.allocateAttribute('f32', input.counts.vertices * 3) as Float32Array;
    const colors = plan.hasColors ? (yield 'records', services.allocateAttribute('f64', input.counts.vertices * 3) as Float64Array) : undefined;
    const uvs = plan.uvs > 0 ? (yield 'records', services.allocateAttribute('f32', input.counts.vertices * 2) as Float32Array) : undefined;
    let vertexCount = 0; let normalCount = 0; let uvCount = 0;
    let positionOffset = 0; let normalOffset = 0; let colorOffset = 0; let uvOffset = 0;
    const section = (name: string, declared: boolean): ObjSection => ({ name, declared, smooth: true, kind: 'mesh', position: positionOffset, normal: normalOffset, color: colorOffset, uv: uvOffset, positions: 0, normals: 0, colors: 0, uvs: 0, hasUV: false });
    let current = section('', false); const sections = [current];
    const addPositions = (vertices: readonly number[]) => modelWorkBatch('scalars', vertices.length * 3, (scalar) => {
      const axis = scalar % 3; positions[positionOffset++] = sourcePositions[vertices[(scalar - axis) / 3]! * 3 + axis]!; current.positions++;
    });
    function* addColors(vertices: readonly number[]): ModelWorkGenerator<void> {
      // Admission keeps authored and unauthored colors out of one section.
      if (!sourceColors || !colors || Number.isNaN(sourceColors[vertices[0]! * 3]!)) return;
      yield modelWorkBatch('scalars', vertices.length * 3, (scalar) => {
        const axis = scalar % 3; colors[colorOffset++] = sourceColors[vertices[(scalar - axis) / 3]! * 3 + axis]!; current.colors++;
      });
    }
    function* face(a: string[], b: string[], c: string[]): ModelWorkGenerator<void> {
      const references = [a, b, c];
      const vertices = references.map(reference => indexOf(reference[0], vertexCount));
      yield addPositions(vertices); yield* addColors(vertices);
      if (a[2] !== undefined && a[2] !== '') {
        const sources = references.map(reference => indexOf(reference[2], normalCount));
        yield modelWorkBatch('scalars', 9, (scalar) => { const axis = scalar % 3; normals[normalOffset++] = sourceNormals![sources[(scalar - axis) / 3]! * 3 + axis]!; current.normals++; });
      } else {
        yield 'records';
        const [ia, ib, ic] = vertices as [number, number, number];
        const edge = (from: number, axis: number): number => sourcePositions[from * 3 + axis]! - sourcePositions[ib * 3 + axis]!;
        const abx = edge(ia, 0); const aby = edge(ia, 1); const abz = edge(ia, 2); const cbx = edge(ic, 0); const cby = edge(ic, 1); const cbz = edge(ic, 2);
        const x = cby * abz - cbz * aby; const y = cbz * abx - cbx * abz; const z = cbx * aby - cby * abx;
        const inverseLength = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); const normal = [x * inverseLength, y * inverseLength, z * inverseLength];
        yield modelWorkBatch('scalars', 9, (scalar) => { normals[normalOffset++] = normal[scalar % 3]!; current.normals++; });
      }
      if (sourceUvs && uvs) {
        const hasUV = a[1] !== undefined && a[1] !== '';
        if (hasUV) current.hasUV = true;
        const sources = hasUV ? references.map(reference => indexOf(reference[1], uvCount)) : [];
        yield modelWorkBatch('scalars', 6, (scalar) => { const axis = scalar % 2; uvs[uvOffset++] = hasUV ? sourceUvs[sources[(scalar - axis) / 2]! * 2 + axis]! : 0; current.uvs++; });
      }
    }
    const bytes = input.input.bytes; const decoder = new TextDecoder(); let start = 0;
    while (start < bytes.length) {
      const offset = yield* scanModelLine(bytes, start);
      yield 'records';
      let line = decoder.decode(bytes.subarray(start, offset)); start = offset + 1;
      if (line.endsWith('\r')) line = line.slice(0, -1);
      line = line.trimStart();
      if (!line || line.startsWith('#')) continue;
      const row = line.split(/\s+/); const directive = row[0];
      if (directive === 'v') {
        yield modelWorkBatch('scalars', 3, (axis) => {
          sourcePositions[vertexCount * 3 + axis] = Number.parseFloat(row[axis + 1]!);
          if (sourceColors) sourceColors[vertexCount * 3 + axis] = row.length >= 7 ? Number.parseFloat(row[axis + 4]!) : NaN;
        });
        vertexCount++;
      } else if (directive === 'vn') {
        yield modelWorkBatch('scalars', 3, (axis) => { sourceNormals![normalCount * 3 + axis] = Number.parseFloat(row[axis + 1]!); });
        normalCount++;
      } else if (directive === 'vt') {
        yield modelWorkBatch('scalars', 2, (axis) => { sourceUvs![uvCount * 2 + axis] = Number.parseFloat(row[axis + 1]!); });
        uvCount++;
      } else if (directive === 'o' || directive === 'g') {
        const name = line.slice(1).trim();
        if (!current.declared) { current.name = name; current.declared = true; }
        else { current = section(name, true); sections.push(current); }
      } else if (directive === 's') {
        const value = line.split(' ')[1]; current.smooth = value === undefined || !['0', 'off'].includes(value.trim().toLowerCase());
      } else if (directive === 'f') {
        const values = line.slice(1).trim().split(/\s+/);
        const first = values[0]!.split('/');
        for (let index = 1; index < values.length - 1; index++) {
          yield 'records'; yield* face(first, values[index]!.split('/'), values[index + 1]!.split('/'));
        }
      } else if (directive === 'p') {
        current.kind = 'points';
        const vertices = line.slice(1).trim().split(/\s+/).map(reference => indexOf(reference, vertexCount));
        yield addPositions(vertices); yield* addColors(vertices);
      } else if (directive === 'l') {
        // A line statement is a polyline; like the native loader, expand it into segment vertex pairs.
        current.kind = 'line-segments';
        const values = line.slice(1).trim().split(/\s+/); const hasUV = line.includes('/');
        const lineVertices: string[] = []; const lineUvs: string[] = [];
        for (const reference of values) {
          if (!hasUV) { lineVertices.push(reference); continue; }
          const parts = reference.split('/');
          if (parts[0] !== '') lineVertices.push(parts[0]!);
          if (parts[1] !== undefined && parts[1] !== '') lineUvs.push(parts[1]);
        }
        for (let index = 0; index < lineVertices.length - 1; index++) {
          yield addPositions([indexOf(lineVertices[index], vertexCount), indexOf(lineVertices[index + 1], vertexCount)]);
        }
        if (sourceUvs && uvs) {
          for (let index = 0; index < lineUvs.length - 1; index++) for (const part of [lineUvs[index], lineUvs[index + 1]]) {
            const uv = indexOf(part, uvCount);
            yield modelWorkBatch('scalars', 2, (axis) => { uvs[uvOffset++] = sourceUvs[uv * 2 + axis]!; current.uvs++; });
          }
        }
      }
    }
    const nodes: ModelNodeDescriptor[] = [{ kind: 'group', name: '', matrix: identity(), children: [], geometry: null, materials: [] }];
    const children: number[] = []; const geometries: ModelGeometryDescriptor[] = []; const materials: ModelMaterialDescriptor[] = [];
    const cache = new Map<string, number>();
    const attribute = (array: Float32Array | Float64Array, itemSize: 2 | 3): ModelAttributeDescriptor => ({ array, itemSize, normalized: false, count: array.length / itemSize, stride: itemSize, offset: 0 });
    const cloud = sections.length === 1 && current.positions === 0;
    if (cloud && vertexCount) {
      current.kind = 'points'; current.name = ''; current.smooth = true;
      yield modelWorkBatch('scalars', vertexCount * 3, (scalar) => { positions[positionOffset++] = sourcePositions[scalar]!; current.positions++; });
      if (sourceColors && colors && !Number.isNaN(sourceColors[0]!)) yield modelWorkBatch('scalars', vertexCount * 3, (scalar) => { colors[colorOffset++] = sourceColors[scalar]!; current.colors++; });
    }
    for (const object of sections) {
      yield 'records'; if (!object.positions) continue;
      const attributes: Record<string, ModelAttributeDescriptor> = { position: attribute(positions.subarray(object.position, object.position + object.positions), 3) };
      if (object.normals) attributes['normal'] = attribute(normals.subarray(object.normal, object.normal + object.normals), 3);
      if (object.colors && colors) attributes['color'] = { ...attribute(colors.subarray(object.color, object.color + object.colors), 3), colorConversion: { space: 'srgb', scale: 1, output: 'f32' } };
      if (object.hasUV && uvs) attributes['uv'] = attribute(uvs.subarray(object.uv, object.uv + object.uvs), 2);
      const key = `${object.kind}_${object.smooth}_${!!object.colors}`;
      let material = cache.get(key);
      if (material === undefined) {
        material = materials.length;
        const base = { name: '', color: [1, 1, 1] as const, opacity: 1, transparent: false, alphaTest: 0, depthWrite: true, side: 0 as const, vertexColors: !!object.colors, ...(!cloud ? { flatShading: !object.smooth } : {}) };
        if (object.kind === 'points') materials.push({ ...base, kind: 'points', size: 1, sizeAttenuation: false, map: null });
        else if (object.kind === 'line-segments') materials.push({ ...base, kind: 'line-basic', linewidth: 1, map: null });
        else materials.push({ ...base, kind: 'mesh-phong', flatShading: !object.smooth, emissive: [0, 0, 0], specular: [17 / 255, 17 / 255, 17 / 255], specularConversion: 'srgb', shininess: 30, aoMapIntensity: 1 });
        cache.set(key, material);
      }
      const geometry = geometries.length; geometries.push({ attributes, index: null, groups: [], drawRange: { start: 0, count: null } });
      children.push(nodes.length); nodes.push({ kind: object.kind, name: object.name, matrix: identity(), children: [], geometry, materials: [material] });
    }
    nodes[0] = { ...nodes[0]!, children };
    return { protocol: 1, roots: [0], selectedRoot: 0, nodes, geometries, materials, textures: [] };
  }
  return createModelGeneratorWork(decode);
};
