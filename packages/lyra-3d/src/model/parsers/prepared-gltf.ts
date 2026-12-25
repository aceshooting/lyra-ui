import { ModelAdmissionError } from '../admission.js';
import { createGltfAccessorLayout, gltfComponentBytes } from '../model-gltf-layout.js';
import { createModelGeneratorWork, modelWorkBatch, type ModelWorkGenerator } from '../model-work-generator.js';
import type {
  AdmittedModelInput, ModelAttributeDescriptor, ModelAttributeScalarKind, ModelDescriptor,
  ModelGeometryDescriptor, ModelJsonRecord, ModelJsonValue, ModelMaterialBase, ModelMaterialDescriptor,
  ModelNodeDescriptor, ModelNumericArray, ModelPreparedDecoder, ModelRgb, ModelTextureDescriptor,
} from '../model-prepared-types.js';

type Task<T> = ModelWorkGenerator<T>;
type GltfPlan = Extract<AdmittedModelInput['plan'], { format: 'gltf' | 'glb' }>;
type MutableNode = { -readonly [Key in keyof ModelNodeDescriptor]: ModelNodeDescriptor[Key] } & { children: number[] };
type StandardMaterial = Extract<ModelMaterialDescriptor, { kind: 'mesh-standard' }>;
type MutableTexture = { -readonly [Key in keyof ModelTextureDescriptor]: ModelTextureDescriptor[Key] };
const attributes = { POSITION: 'position', NORMAL: 'normal', TANGENT: 'tangent', TEXCOORD_0: 'uv', TEXCOORD_1: 'uv1', COLOR_0: 'color' } as const;
const identity = (): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const record = (value: ModelJsonValue | undefined): ModelJsonRecord => value as ModelJsonRecord;
const list = (value: ModelJsonValue | undefined): readonly ModelJsonValue[] => value === undefined ? [] : value as readonly ModelJsonValue[];
const number = (value: ModelJsonValue | undefined, fallback = 0): number => value === undefined ? fallback : value as number;
const name = (value: ModelJsonValue | undefined): string => typeof value === 'string' ? value : '';
const rgb = (value: ModelJsonValue | undefined, fallback: ModelRgb): ModelRgb => value === undefined ? fallback : [number(list(value)[0]), number(list(value)[1]), number(list(value)[2])];

function scalarKind(component: number): ModelAttributeScalarKind {
  switch (component) {
    case 5120: return 'i8';
    case 5121: return 'u8';
    case 5122: return 'i16';
    case 5123: return 'u16';
    case 5125: return 'u32';
    case 5126: return 'f32';
    default: throw new ModelAdmissionError('invalid');
  }
}
function readScalar(view: DataView, offset: number, component: number): number {
  switch (component) {
    case 5120: return view.getInt8(offset);
    case 5121: return view.getUint8(offset);
    case 5122: return view.getInt16(offset, true);
    case 5123: return view.getUint16(offset, true);
    case 5125: return view.getUint32(offset, true);
    case 5126: return view.getFloat32(offset, true);
    default: throw new ModelAdmissionError('invalid');
  }
}
function sanitizeNodeName(value: string): string {
  return value.replace(/\s/gu, '_').replace(/[[\].:/]/gu, '');
}
function composeMatrix(
  px: number, py: number, pz: number,
  qx: number, qy: number, qz: number, qw: number,
  sx: number, sy: number, sz: number,
): number[] {
  const x2 = qx + qx; const y2 = qy + qy; const z2 = qz + qz;
  const xx = qx * x2; const xy = qx * y2; const xz = qx * z2;
  const yy = qy * y2; const yz = qy * z2; const zz = qz * z2;
  const wx = qw * x2; const wy = qw * y2; const wz = qw * z2;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    px, py, pz, 1,
  ];
}
function decomposeTransform(m: readonly number[]): number[] {
  const px = m[12]!; const py = m[13]!; const pz = m[14]!;
  const n11 = m[0]!; const n21 = m[1]!; const n31 = m[2]!;
  const n12 = m[4]!; const n22 = m[5]!; const n32 = m[6]!;
  const n13 = m[8]!; const n23 = m[9]!; const n33 = m[10]!;
  const det = n11 * (n22 * n33 - n23 * n32) - n12 * (n21 * n33 - n23 * n31) + n13 * (n21 * n32 - n22 * n31);
  if (det === 0) return composeMatrix(px, py, pz, 0, 0, 0, 1, 1, 1, 1);
  let sx = Math.sqrt(n11 * n11 + n21 * n21 + n31 * n31);
  const sy = Math.sqrt(n12 * n12 + n22 * n22 + n32 * n32);
  const sz = Math.sqrt(n13 * n13 + n23 * n23 + n33 * n33);
  if (det < 0) sx = -sx;
  const invSX = 1 / sx; const invSY = 1 / sy; const invSZ = 1 / sz;
  const m11 = n11 * invSX; const m21 = n21 * invSX; const m31 = n31 * invSX;
  const m12 = n12 * invSY; const m22 = n22 * invSY; const m32 = n32 * invSY;
  const m13 = n13 * invSZ; const m23 = n23 * invSZ; const m33 = n33 * invSZ;
  const trace = m11 + m22 + m33;
  let qx: number; let qy: number; let qz: number; let qw: number;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    qw = 0.25 / s; qx = (m32 - m23) * s; qy = (m13 - m31) * s; qz = (m21 - m12) * s;
  } else if (m11 > m22 && m11 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m22 - m33);
    qw = (m32 - m23) / s; qx = 0.25 * s; qy = (m12 + m21) / s; qz = (m13 + m31) / s;
  } else if (m22 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m11 - m33);
    qw = (m13 - m31) / s; qx = (m12 + m21) / s; qy = 0.25 * s; qz = (m23 + m32) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m33 - m11 - m22);
    qw = (m21 - m12) / s; qx = (m13 + m31) / s; qy = (m23 + m32) / s; qz = 0.25 * s;
  }
  return composeMatrix(px, py, pz, qx, qy, qz, qw, sx, sy, sz);
}
function transform(definition: ModelJsonRecord): number[] {
  if (definition['matrix'] !== undefined) {
    // Object3D.applyMatrix4 decomposes before the next matrix update.
    return decomposeTransform(list(definition['matrix']) as readonly number[]);
  }
  const t = definition['translation'] !== undefined ? list(definition['translation']) as readonly number[] : undefined;
  const r = definition['rotation'] !== undefined ? list(definition['rotation']) as readonly number[] : undefined;
  const s = definition['scale'] !== undefined ? list(definition['scale']) as readonly number[] : undefined;
  return composeMatrix(
    t ? t[0]! : 0, t ? t[1]! : 0, t ? t[2]! : 0,
    r ? r[0]! : 0, r ? r[1]! : 0, r ? r[2]! : 0, r ? r[3]! : 1,
    s ? s[0]! : 1, s ? s[1]! : 1, s ? s[2]! : 1,
  );
}

export const createPreparedGltf: ModelPreparedDecoder = (input, services) => {
  if ((input.plan.format !== 'gltf' && input.plan.format !== 'glb') || input.input.format !== input.plan.format) throw new ModelAdmissionError('unsupported');
  const nodes: MutableNode[] = []; const geometries: ModelGeometryDescriptor[] = [];
  const materials: ModelMaterialDescriptor[] = []; const textures: MutableTexture[] = []; const roots: number[] = [];
  const accessorCache = new Map<number, ModelAttributeDescriptor>(); const storageCache = new Map<number, ModelNumericArray>();
  const layouts: ReturnType<ReturnType<typeof createGltfAccessorLayout>>[] = [];
  const baseMaterials = new Map<number, StandardMaterial>();
  const geometryCache = new Map<string, number>(); const materialCache = new Map<string, number>(); const textureCache = new Map<string, number>();
  const meshTemplates = new Map<number, readonly MutableNode[]>(); const nodeNames = new Map<number, string>();
  const uniqueNames = new Map<string, number>(); const meshReferences = new Map<number, number>(); const meshUses = new Map<number, number>();
  const imageResources = new Map<number, number>(); const nodeIds = new Map<number, number>();

  function unique(value: string): string {
    const cleaned = sanitizeNodeName(value); const count = uniqueNames.get(cleaned);
    if (count === undefined) { uniqueNames.set(cleaned, 0); return cleaned; }
    uniqueNames.set(cleaned, count + 1); return `${cleaned}_${count + 1}`;
  }
  function* accessor(plan: GltfPlan, index: number): Task<ModelAttributeDescriptor> {
    const cached = accessorCache.get(index); if (cached) return cached;
    yield 'records';
    const definition = plan.accessors[index]!; const source = plan.views[definition.view]!; const layout = layouts[index]!;
    const resource = input.resources[source.resource]!; const kind = scalarKind(definition.component);
    const size = gltfComponentBytes(definition.component); const { components, count, component } = definition;
    if (definition.offset + (count - 1) * layout.strideBytes + layout.elementBytes > source.length) throw new ModelAdmissionError('invalid');
    const interleaved = layout.kind === 'interleaved';
    const stride = interleaved ? layout.strideBytes / size : components;
    const offset = interleaved ? (definition.offset - layout.start) / size : 0;
    let array = interleaved ? storageCache.get(definition.view) : undefined;
    if (!array) {
      const target = services.allocateAttribute(kind, count * stride); array = target;
      const view = new DataView(resource.bytes.buffer, resource.bytes.byteOffset + source.offset, source.length);
      if (interleaved) {
        storageCache.set(definition.view, target);
        // The final row can end before the stride boundary. Preserve the shared layout and
        // leave any unprovided padding zeroed without reading beyond the buffer view.
        const provided = Math.min(target.length, Math.floor((source.length - layout.start) / size));
        yield modelWorkBatch('scalars', provided, (scalar) => { target[scalar] = readScalar(view, layout.start + scalar * size, component); });
      } else {
        let row = layout.start; let axis = 0;
        yield modelWorkBatch('scalars', count * components, (scalar) => {
          target[scalar] = readScalar(view, row + axis * size, component);
          if (++axis === components) { axis = 0; row += layout.strideBytes; }
        });
      }
    }
    const result: ModelAttributeDescriptor = { array, itemSize: definition.components, normalized: definition.normalized, count: definition.count, stride, offset };
    accessorCache.set(index, result); return result;
  }
  function* geometry(plan: GltfPlan, primitive: ModelJsonRecord): Task<number> {
    yield 'records';
    const definitions = record(primitive['attributes']); const mode = number(primitive['mode'], 4);
    let key = `${String(primitive['indices'])}:${String(primitive['mode'])}`;
    for (const semantic of Object.keys(attributes) as (keyof typeof attributes)[]) if (definitions[semantic] !== undefined) key += `:${semantic}:${String(definitions[semantic])}`;
    const existing = geometryCache.get(key); if (existing !== undefined) return existing;
    const result: Record<string, ModelAttributeDescriptor> = {};
    for (const semantic of Object.keys(attributes) as (keyof typeof attributes)[]) {
      if (definitions[semantic] === undefined) continue;
      result[attributes[semantic]] = yield* accessor(plan, number(definitions[semantic]));
    }
    let index: Uint8Array | Uint16Array | Uint32Array | null = null;
    let sourceIndex: ModelAttributeDescriptor | undefined;
    if (primitive['indices'] !== undefined) {
      sourceIndex = yield* accessor(plan, number(primitive['indices']));
      if (sourceIndex.stride !== 1 || sourceIndex.offset !== 0) throw new ModelAdmissionError('invalid');
    }
    const count = sourceIndex?.count ?? result['position']!.count;
    const at = (position: number): number => sourceIndex ? sourceIndex.array[position]! : position;
    if (mode === 5 || mode === 6) {
      let maximum = 0;
      yield modelWorkBatch('scalars', count, (i) => { maximum = Math.max(maximum, at(i)); });
      const target = services.allocateIndex(maximum >= 65535 ? 'u32' : 'u16', (count - 2) * 3);
      index = target;
      yield modelWorkBatch('scalars', (count - 2) * 3, (cursor) => {
        const corner = cursor % 3; const triangle = (cursor - corner) / 3;
        const a = mode === 6 ? 0 : triangle % 2 === 0 ? triangle : triangle + 2;
        const b = triangle + 1; const c = mode === 6 ? triangle + 2 : triangle % 2 === 0 ? triangle + 2 : triangle;
        target[cursor] = at(corner === 0 ? a : corner === 1 ? b : c);
      });
    } else if (sourceIndex) {
      index = sourceIndex.array as Uint8Array | Uint16Array | Uint32Array;
    }
    const id = geometries.length;
    geometries.push({ attributes: result, index, groups: [], drawRange: { start: 0, count: null } });
    geometryCache.set(key, id); return id;
  }
  function texture(document: ModelJsonRecord, info: ModelJsonRecord, colorSpace?: 'srgb'): number {
    const definition = record(list(document['textures'])[number(info['index'])]);
    const source = number(definition['source']); const samplerIndex = definition['sampler'];
    const sampler: ModelJsonRecord = samplerIndex === undefined ? {} : record(list(document['samplers'])[number(samplerIndex)]);
    const space: 'none' | 'srgb' = colorSpace ?? 'none';
    const texCoord = number(info['texCoord']) > 0 ? 1 : 0;
    // Materials reusing one texture, sampler, colour space and channel share a single descriptor.
    const key = `${source}:${String(samplerIndex)}:${space}:${texCoord}`; let selected = textureCache.get(key);
    if (selected === undefined) {
      const image = record(list(document['images'])[source]); const minFilter = number(sampler['minFilter'], 9987) as ModelTextureDescriptor['minFilter'];
      selected = textures.length; textureCache.set(key, selected);
      textures.push({ name: name(definition['name']) || name(image['name']), resource: imageResources.get(source)!,
        magFilter: number(sampler['magFilter'], 9729) as ModelTextureDescriptor['magFilter'], minFilter,
        wrapS: number(sampler['wrapS'], 10497) as ModelTextureDescriptor['wrapS'], wrapT: number(sampler['wrapT'], 10497) as ModelTextureDescriptor['wrapT'],
        texCoord, colorSpace: space, flipY: false, generateMipmaps: minFilter !== 9728 && minFilter !== 9729 });
    }
    return selected;
  }
  function* baseMaterial(document: ModelJsonRecord, index: number): Task<StandardMaterial> {
    const cached = baseMaterials.get(index); if (cached) return cached;
    yield 'records';
    const definition: ModelJsonRecord = index < 0 ? {} : record(list(document['materials'])[index]);
    const pbr: ModelJsonRecord = definition['pbrMetallicRoughness'] === undefined ? {} : record(definition['pbrMetallicRoughness']);
    const factor = pbr['baseColorFactor']; const alpha = definition['alphaMode'];
    const base: ModelMaterialBase = { name: name(definition['name']), color: rgb(factor, [1, 1, 1]),
      ...(factor === undefined ? index < 0 ? { colorConversion: 'srgb' as const } : {} : { colorConversion: 'linear-srgb' as const }),
      opacity: factor === undefined ? 1 : number(list(factor)[3]), transparent: alpha === 'BLEND', depthWrite: alpha !== 'BLEND',
      alphaTest: alpha === 'MASK' ? number(definition['alphaCutoff'], 0.5) : 0, side: definition['doubleSided'] === true ? 2 : 0,
      vertexColors: false };
    const maps: { baseColor: number | null; normal: number | null; metalness: number | null; roughness: number | null; emissive: number | null; ao: number | null } = { baseColor: null, normal: null, metalness: null, roughness: null, emissive: null, ao: null };
    for (const [value, slot, colorSpace] of [
      [pbr['baseColorTexture'], 'baseColor', 'srgb'], [pbr['metallicRoughnessTexture'], 'metalness', undefined],
      [pbr['metallicRoughnessTexture'], 'roughness', undefined], [definition['normalTexture'], 'normal', undefined],
      [definition['occlusionTexture'], 'ao', undefined], [definition['emissiveTexture'], 'emissive', 'srgb'],
    ] as const) {
      if (value !== undefined) { yield 'records'; maps[slot] = texture(document, record(value), colorSpace); }
    }
    const normal: ModelJsonRecord = definition['normalTexture'] === undefined ? {} : record(definition['normalTexture']);
    const occlusion: ModelJsonRecord = definition['occlusionTexture'] === undefined ? {} : record(definition['occlusionTexture']);
    const scale = number(normal['scale'], 1);
    const result: StandardMaterial = { ...base, kind: 'mesh-standard', flatShading: false,
      roughness: number(pbr['roughnessFactor'], 1), metalness: number(pbr['metallicFactor'], 1),
      emissive: rgb(definition['emissiveFactor'], [0, 0, 0]), ...(definition['emissiveFactor'] === undefined ? {} : { emissiveConversion: 'linear-srgb' as const }),
      normalScale: [scale, scale], aoMapIntensity: number(occlusion['strength'], 1), maps };
    baseMaterials.set(index, result); return result;
  }
  function* material(document: ModelJsonRecord, primitive: ModelJsonRecord, geometryId: number): Task<number> {
    yield 'records';
    const geometry = geometries[geometryId]!; const mode = number(primitive['mode'], 4);
    const kind = mode === 0 ? 'points' : mode <= 3 ? 'line-basic' : 'mesh-standard';
    const vertexColors = geometry.attributes['color'] !== undefined; const flatShading = geometry.attributes['normal'] === undefined;
    const derivative = geometry.attributes['tangent'] === undefined;
    const key = `${String(primitive['material'])}:${kind}:${vertexColors}:${flatShading}:${derivative}`;
    const previous = materialCache.get(key); if (previous !== undefined) return previous;
    const standard = yield* baseMaterial(document, number(primitive['material'], -1));
    const base: ModelMaterialBase = { name: standard.name, color: standard.color,
      ...(standard.colorConversion ? { colorConversion: standard.colorConversion } : {}), opacity: standard.opacity,
      transparent: standard.transparent, depthWrite: standard.depthWrite, alphaTest: standard.alphaTest, side: standard.side,
      vertexColors, ...(flatShading || kind === 'mesh-standard' ? { flatShading } : {}) };
    let result: ModelMaterialDescriptor;
    if (kind === 'points') result = { ...base, kind, size: 1, sizeAttenuation: false, map: standard.maps.baseColor };
    else if (kind === 'line-basic') result = { ...base, kind, linewidth: 1, map: standard.maps.baseColor };
    else result = { ...standard, ...base, kind, flatShading, normalScale: [standard.normalScale[0], derivative ? -standard.normalScale[1] : standard.normalScale[1]] };
    const id = materials.length; materials.push(result); materialCache.set(key, id); return id;
  }
  function* discover(document: ModelJsonRecord, index: number): Task<void> {
    yield 'records';
    const definition = record(list(document['nodes'])[index]); const nodeName = name(definition['name']);
    nodeNames.set(index, nodeName ? unique(nodeName) : '');
    for (const child of list(definition['children'])) yield* discover(document, number(child));
  }
  function* mesh(plan: GltfPlan, index: number): Task<readonly MutableNode[]> {
    const previous = meshTemplates.get(index); if (previous) return previous;
    const definition = record(list(plan.document['meshes'])[index]); const templates: MutableNode[] = [];
    for (const value of list(definition['primitives'])) {
      const primitive = record(value); const geometryId = yield* geometry(plan, primitive);
      const materialId = yield* material(plan.document, primitive, geometryId); yield 'records';
      const mode = number(primitive['mode'], 4); const kind = mode === 0 ? 'points' : mode === 1 ? 'line-segments' : mode === 2 ? 'line-loop' : mode === 3 ? 'line' : 'mesh';
      templates.push({ kind, name: unique(name(definition['name']) || `mesh_${index}`), matrix: identity(), children: [], geometry: geometryId, materials: [materialId] });
    }
    meshTemplates.set(index, templates); return templates;
  }
  function* node(plan: GltfPlan, index: number): Task<number> {
    const previous = nodeIds.get(index); if (previous !== undefined) return previous;
    yield 'records'; const definition = record(list(plan.document['nodes'])[index]);
    let result: MutableNode;
    if (definition['mesh'] === undefined) result = { kind: 'object', name: '', matrix: identity(), children: [], geometry: null, materials: [] };
    else {
      const meshIndex = number(definition['mesh']); const templates = yield* mesh(plan, meshIndex);
      if (templates.length === 1) result = { ...templates[0]!, children: [] };
      else {
        result = { kind: 'group', name: '', matrix: identity(), children: [], geometry: null, materials: [] };
        for (const template of templates) { yield 'records'; result.children.push(nodes.length); nodes.push({ ...template, children: [] }); }
      }
      if ((meshReferences.get(meshIndex) ?? 0) > 1) {
        const use = meshUses.get(meshIndex) ?? 0; meshUses.set(meshIndex, use + 1); result.name += `_instance_${use}`;
      }
    }
    yield 'records';
    if (nodeNames.get(index)) result.name = nodeNames.get(index)!;
    result.matrix = transform(definition); const id = nodes.length; nodes.push(result); nodeIds.set(index, id);
    for (const child of list(definition['children'])) result.children.push(yield* node(plan, number(child)));
    return id;
  }
  function* generate(): Task<ModelDescriptor> {
    const plan = input.plan as GltfPlan; const document = plan.document; const layout = createGltfAccessorLayout(plan.views);
    yield modelWorkBatch('records', plan.accessors.length, (index) => { layouts.push(layout(plan.accessors[index]!)); });
    for (let i = 0; i < input.resources.length; i++) { yield 'records'; const resource = input.resources[i]!; if (resource.kind === 'image') imageResources.set(resource.index, i); }
    for (const value of list(document['nodes'])) { yield 'records'; const definition = record(value); if (definition['mesh'] !== undefined) { const index = number(definition['mesh']); meshReferences.set(index, (meshReferences.get(index) ?? 0) + 1); } }
    for (const value of list(document['scenes'])) {
      yield 'records'; const definition = record(value); const sceneName = name(definition['name']);
      roots.push(nodes.length); nodes.push({ kind: 'group', name: sceneName ? unique(sceneName) : '', matrix: identity(), children: [], geometry: null, materials: [] });
      for (const child of list(definition['nodes'])) yield* discover(document, number(child));
    }
    const scenes = list(document['scenes']);
    for (let scene = 0; scene < scenes.length; scene++) {
      const definition = record(scenes[scene]);
      for (const child of list(definition['nodes'])) nodes[roots[scene]!]!.children.push(yield* node(plan, number(child)));
    }
    if (!roots.length) { yield 'records'; roots.push(nodes.length); nodes.push({ kind: 'group', name: '', matrix: identity(), children: [], geometry: null, materials: [] }); }
    return { protocol: 1, roots, selectedRoot: roots[number(document['scene'])]!, nodes, geometries, materials, textures };
  }
  return createModelGeneratorWork(generate);
};
