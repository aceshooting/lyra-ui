import { ModelAdmissionError } from '../admission.js';
import { scanModelLine } from '../model-text-work.js';
import { createModelGeneratorWork, modelWorkBatch, type ModelWorkGenerator } from '../model-work-generator.js';
import type { ModelAttributeDescriptor, ModelDescriptor, ModelGeometryDescriptor, ModelMaterialDescriptor, ModelPreparedDecoder } from '../model-prepared-types.js';

const identity = (): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export const createPreparedStl: ModelPreparedDecoder = (input, services) => {
  if (input.plan.format !== 'stl' || input.input.format !== 'stl') throw new ModelAdmissionError('unsupported');
  const plan = input.plan;
  function* decode(): ModelWorkGenerator<ModelDescriptor> {
    const bytes = input.input.bytes;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // Admission validated the records of exactly one variant, so nothing is probed again here.
    const variant = plan.variant;
    let binaryFacets = 0;
    if (variant === 'binary') {
      if (bytes.length < 84) throw new ModelAdmissionError('invalid');
      yield 'scalars'; binaryFacets = view.getUint32(80, true);
    }
    const facets = variant === 'binary' ? binaryFacets : plan.facets;
    // A plan that does not describe its own bytes is refused before allocation.
    if (facets * 3 > input.counts.vertices || (variant === 'binary' && 84 + facets * 50 > bytes.length)) throw new ModelAdmissionError('invalid');
    const count = facets * 9;
    yield 'records'; const positions = services.allocateAttribute('f32', count) as Float32Array;
    yield 'records'; const normals = services.allocateAttribute('f32', count) as Float32Array;
    let colors: Float64Array | undefined;
    let alpha: number | undefined;
    const groups: { start: number; count: number; materialIndex: number }[] = [];
    const groupNames: string[] = [];
    if (variant === 'binary') {
      const header: { color?: [number, number, number]; alpha?: number } = {};
      yield modelWorkBatch('bytes', 71, (index) => {
        if (view.getUint32(index, false) === 0x434f4c4f && view.getUint8(index + 4) === 0x52 && view.getUint8(index + 5) === 0x3d) {
          header.color = [view.getUint8(index + 6) / 255, view.getUint8(index + 7) / 255, view.getUint8(index + 8) / 255];
          header.alpha = view.getUint8(index + 9) / 255;
        }
      });
      const defaultColor = header.color; alpha = header.alpha;
      if (defaultColor) {
        yield 'records'; colors = services.allocateAttribute('f64', count) as Float64Array;
      }
      let color = defaultColor;
      yield modelWorkBatch('scalars', count, (target) => {
        const corner = target % 9; const axis = corner % 3; const start = 84 + (target - corner) / 9 * 50;
        if (corner === 0 && defaultColor) {
          const packed = view.getUint16(start + 48, true);
          color = packed & 0x8000 ? defaultColor : [(packed & 31) / 31, ((packed >> 5) & 31) / 31, ((packed >> 10) & 31) / 31];
        }
        positions[target] = view.getFloat32(start + 12 + corner * 4, true);
        normals[target] = view.getFloat32(start + axis * 4, true);
        if (colors && color) colors[target] = color[axis]!;
      });
    } else {
      const decoder = new TextDecoder(); let start = 0; let output = 0; let groupStart = 0;
      let normal = [0, 0, 0]; let pendingName = -1;
      while (start < bytes.length) {
        const offset = yield* scanModelLine(bytes, start);
        yield 'records';
        const line = decoder.decode(bytes.subarray(start, offset)); start = offset + 1;
        const row = line.trim().split(/\s+/);
        if (pendingName >= 0) {
          const ending = line.indexOf('endsolid');
          groupNames[pendingName] = (ending >= 0 ? line.slice(0, ending + 8) : line).match(/^[^\r\n]+/)?.[0] ?? '';
          pendingName = -1;
        }
        if (row[0] === 'solid') {
          groupStart = output / 3; groupNames.push(line.match(/solid\s(.+)/)?.[1] ?? '');
          if (line.endsWith('solid')) pendingName = groupNames.length - 1;
        }
        else if (row[0] === 'facet') normal = row.slice(2).map(Number);
        else if (row[0] === 'vertex') yield modelWorkBatch('scalars', 3, (axis) => {
          positions[output] = Number(row[axis + 1]); normals[output++] = normal[axis]!;
        });
        else if (row[0] === 'endsolid') groups.push({ start: groupStart, count: output / 3 - groupStart, materialIndex: groups.length });
      }
    }
    const attribute = (array: Float32Array | Float64Array): ModelAttributeDescriptor => ({ array, itemSize: 3, normalized: false, count: array.length / 3, stride: 3, offset: 0 });
    const attributes: Record<string, ModelAttributeDescriptor> = { position: attribute(positions), normal: attribute(normals) };
    if (colors) attributes['color'] = { ...attribute(colors), colorConversion: { space: 'srgb', scale: 1, output: 'f32' } };
    const geometry: ModelGeometryDescriptor = { attributes, index: null, groups, drawRange: { start: 0, count: null },
      ...(variant === 'ascii' ? { groupNames } : {}), ...(colors ? { hasColors: true, alpha } : {}) };
    const material: ModelMaterialDescriptor = {
      kind: 'mesh-standard', name: '', color: [1, 1, 1], opacity: 1, transparent: false, alphaTest: 0, depthWrite: true, side: 0,
      vertexColors: !!colors, flatShading: false, roughness: 1, metalness: 0, emissive: [0, 0, 0], normalScale: [1, 1], aoMapIntensity: 1,
      maps: { baseColor: null, normal: null, metalness: null, roughness: null, emissive: null, ao: null },
    };
    return { protocol: 1, roots: [0], selectedRoot: 0, nodes: [{ kind: 'mesh', name: '', matrix: identity(), children: [], geometry: 0, materials: [0] }], geometries: [geometry], materials: [material], textures: [] };
  }
  return createModelGeneratorWork(decode);
};
