import { Group, type Object3D } from 'three';
import { GLTFLoader, type GLTFLoaderPlugin, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EmbeddedTextureLoader } from '../embedded-texture-loader.js';
import { ModelAdmissionError } from '../admission.js';
import { MODEL_LIMITS as LIMIT } from '../limits.js';
import { createGltfAccessorLayout, gltfComponentBytes } from '../model-gltf-layout.js';
import { aborted, requireValid, type ModelParserContext } from '../model-parser-common.js';
import type { ModelEmbeddedResource, ModelParserInput } from '../types.js';

/** The standard loader's optional extension factories never register for this static subset. */
class StaticGLTFLoader extends GLTFLoader {
  override register(_callback: (parser: GLTFParser) => GLTFLoaderPlugin): this { return this; }
}

function gltfDocument(input: ModelParserInput): Record<string, unknown> {
  const bytes = input.format === 'glb' ? input.bytes.subarray(20, 20 + new DataView(input.bytes.buffer).getUint32(12, true)) : input.bytes;
  return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
}

interface SeparateRows { readonly target: number; readonly source: number; readonly stride: number; readonly bytes: number; readonly count: number }
const accessorComponents: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
/**
 * The loader slices whole strides from a view and shares them between accessors. Accessors whose rows
 * do not fit that model move into their own view, and a missing final stride is made addressable.
 */
function arrangeAccessors(document: Record<string, unknown>, views: Record<string, unknown>[], append: (bytes: number) => number, extend: (end: number) => void): SeparateRows[] {
  const layout = createGltfAccessorLayout(views.map((view) => ({ length: view['byteLength'] as number, stride: (view['byteStride'] ?? null) as number | null })));
  const separate: SeparateRows[] = []; const lengths = new Map<Record<string, unknown>, number>();
  for (const accessor of (document['accessors'] ?? []) as Record<string, unknown>[]) {
    const index = accessor['bufferView'] as number; const view = views[index]!; const component = accessor['componentType'] as number;
    const count = accessor['count'] as number; const components = accessorComponents[accessor['type'] as string]!; const offset = (accessor['byteOffset'] ?? 0) as number;
    const result = layout({ view: index, offset, count, components, component });
    if (result.kind === 'interleaved' && result.padding) lengths.set(view, (view['byteLength'] as number) + result.padding);
    if (result.kind !== 'separate') continue;
    const bytes = components * gltfComponentBytes(component); const target = append(count * bytes);
    separate.push({ target, source: (view['byteOffset'] as number) + offset, stride: result.strideBytes, bytes, count });
    accessor['bufferView'] = views.length; accessor['byteOffset'] = 0;
    views.push({ buffer: 0, byteOffset: target, byteLength: count * bytes });
  }
  for (const [view, byteLength] of lengths) { view['byteLength'] = byteLength; extend((view['byteOffset'] as number) + byteLength); }
  return separate;
}

/** Collapse admitted buffers into one BIN, so GLTFLoader never invokes a file loader. */
function embeddedGlb(input: ModelParserInput, imageUris: ReadonlyMap<number, string>): ArrayBuffer {
  const document = gltfDocument(input);
  const buffers = input.resources.filter((resource) => resource.kind === 'buffer');
  const offsets: number[] = []; let length = 0;
  for (const resource of buffers) { offsets.push(length); length += Math.ceil(resource.bytes.length / 4) * 4; }
  requireValid(length <= LIMIT.encodedBytes + LIMIT.resources * 3);
  const views = (document['bufferViews'] ?? []) as Record<string, unknown>[];
  for (const view of views) { view['byteOffset'] = offsets[view['buffer'] as number]! + ((view['byteOffset'] ?? 0) as number); view['buffer'] = 0; }
  const separate = arrangeAccessors(document, views, output => { const start = length; length += Math.ceil(output / 4) * 4; return start; }, end => { length = Math.max(length, Math.ceil(end / 4) * 4); });
  document['buffers'] = length ? [{ byteLength: length }] : [];
  for (const [index, image] of ((document['images'] ?? []) as Record<string, unknown>[]).entries()) {
    delete image['bufferView']; image['uri'] = imageUris.get(index)!;
    image['mimeType'] = input.resources.find((resource) => resource.kind === 'image' && resource.index === index)!.mimeType;
  }
  const json = new TextEncoder().encode(JSON.stringify(document)); const jsonLength = Math.ceil(json.length / 4) * 4;
  const output = new Uint8Array(20 + jsonLength + (length ? 8 + length : 0)); const view = new DataView(output.buffer);
  view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, output.length, true);
  view.setUint32(12, jsonLength, true); view.setUint32(16, 0x4e4f534a, true); output.fill(32, 20, 20 + jsonLength); output.set(json, 20);
  if (length) {
    view.setUint32(20 + jsonLength, length, true); view.setUint32(24 + jsonLength, 0x004e4942, true);
    const body = output.subarray(28 + jsonLength);
    buffers.forEach((resource, index) => body.set(resource.bytes, offsets[index]!));
    for (const { target, source, stride, bytes, count } of separate) for (let row = 0; row < count; row++) body.copyWithin(target + row * bytes, source + row * stride, source + row * stride + bytes);
  }
  return output.buffer;
}
async function decodeImage(resource: ModelEmbeddedResource, images: Set<ImageBitmap>, signal?: AbortSignal): Promise<ImageBitmap> {
  aborted(signal);
  if (typeof createImageBitmap !== 'function') throw new ModelAdmissionError('unsupported');
  const image = await createImageBitmap(new Blob([resource.bytes], { type: resource.mimeType }), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  images.add(image); aborted(signal);
  requireValid(image.width === resource.width && image.height === resource.height);
  return image;
}
export async function parse(context: ModelParserContext): Promise<Object3D> {
  const { input, manager, images, textures, roots, signal } = context;
  const imageMap = new Map<string, ImageBitmap>(); const imageUris = new Map<number, string>();
  for (const resource of input.resources) if (resource.kind === 'image') {
    const uri = `data:${resource.mimeType};lyra-embedded,${resource.index}`;
    imageMap.set(uri, await decodeImage(resource, images, signal)); imageUris.set(resource.index, uri);
  }
  aborted(signal);
  const handler = new EmbeddedTextureLoader(manager, imageMap, textures, signal);
  context.retirement.push(() => handler.retire());
  manager.addHandler(/^data:image\/(?:png|jpeg);lyra-embedded,\d+$/, handler);
  const result = await new StaticGLTFLoader(manager).parseAsync(embeddedGlb(input, imageUris), '');
  roots.push(...result.scenes); const object = result.scene ?? new Group(); if (!roots.includes(object)) roots.push(object);
  aborted(signal); requireValid(!handler.failed);
  return object;
}
