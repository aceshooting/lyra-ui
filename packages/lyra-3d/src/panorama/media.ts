import type { PanoramaSource } from './types.js';
export interface PanoramaMedia { kind: 'image' | 'video'; element: HTMLImageElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap | HTMLVideoElement; width: number; height: number }
type MediaInterface = 'HTMLVideoElement' | 'HTMLImageElement' | 'HTMLCanvasElement' | 'OffscreenCanvas' | 'ImageBitmap';
/** Each interface's own width/height (and readiness) accessors. */
const ACCESSORS: Record<MediaInterface, readonly string[]> = {
  HTMLVideoElement: ['videoWidth', 'videoHeight', 'readyState'],
  HTMLImageElement: ['naturalWidth', 'naturalHeight', 'complete'],
  HTMLCanvasElement: ['width', 'height'],
  OffscreenCanvas: ['width', 'height'],
  ImageBitmap: ['width', 'height'],
};
function accessorOf(prototype: unknown, name: string): ((this: unknown) => unknown) | undefined {
  for (let target = prototype; target !== null && (typeof target === 'object' || typeof target === 'function'); target = Object.getPrototypeOf(target)) {
    const descriptor = Object.getOwnPropertyDescriptor(target, name);
    if (descriptor) return typeof descriptor.get === 'function' ? descriptor.get as (this: unknown) => unknown : undefined;
  }
  return undefined;
}
/**
 * Reads `element` through this realm's own interface accessors. Platform brand checks accept
 * objects of the same interface from any window (an iframe's canvas or bitmap) and reject
 * imitations, whatever their `ownerDocument` claims. Returns `undefined` when this realm has no
 * such interface (outside a browser), `null` when the element is not one.
 */
function readBranded(name: MediaInterface, element: unknown): unknown[] | null | undefined {
  const constructor = (globalThis as unknown as Record<string, unknown>)[name];
  if (typeof constructor !== 'function') return undefined;
  const getters = ACCESSORS[name].map((key) => accessorOf((constructor as { prototype?: unknown }).prototype, key));
  if (getters.some((getter) => !getter)) return undefined;
  try { return getters.map((getter) => getter!.call(element)); } catch { return null; }
}
export function inspectPanoramaMedia(source: PanoramaSource): PanoramaMedia {
  if (!source || (source.kind !== 'image' && source.kind !== 'video')) throw new TypeError('Panorama requires loaded media');
  const element = source.kind === 'image' ? source.image : source.video;
  // Without brand-checked accessors (outside a browser), only this realm's own constructors count;
  // nothing the element claims about its document or window is consulted.
  const legacy = (name: MediaInterface): unknown[] | null => {
    const constructor = (globalThis as unknown as Record<string, unknown>)[name];
    if (typeof constructor !== 'function' || !(element instanceof constructor)) return null;
    return ACCESSORS[name].map((key) => (element as unknown as Record<string, unknown>)[key]);
  };
  const read = (name: MediaInterface): unknown[] | null => {
    const branded = readBranded(name, element);
    return branded === undefined ? legacy(name) : branded;
  };
  let width: unknown, height: unknown;
  if (source.kind === 'video') {
    const facts = read('HTMLVideoElement');
    if (!facts || typeof facts[2] !== 'number' || facts[2] < 2) throw new TypeError('Panorama video must have a decoded frame');
    [width, height] = facts;
  } else {
    const image = read('HTMLImageElement');
    if (image) {
      if (!image[2]) throw new TypeError('Panorama image must already be loaded');
      [width, height] = image;
    } else {
      const drawable = read('HTMLCanvasElement') ?? read('OffscreenCanvas') ?? read('ImageBitmap');
      if (!drawable) throw new TypeError('Unsupported panorama image');
      [width, height] = drawable;
    }
  }
  if (!Number.isInteger(width) || !Number.isInteger(height) || (width as number) <= 0 || (height as number) <= 0 || (width as number) > 8192 || (height as number) > 8192 || (width as number) * (height as number) > 33554432) throw new RangeError('Panorama media dimensions exceed the supported range');
  return { kind: source.kind, element, width: width as number, height: height as number };
}
/** Rejects tainted media before a renderer starts uploading it. */
export function probePanoramaMedia(media: PanoramaMedia): void {
  const owner = 'ownerDocument' in media.element ? media.element.ownerDocument : globalThis.document;
  if (!owner) throw new Error('Panorama media validation is unavailable');
  const canvas = owner.createElement('canvas'); canvas.width = 1; canvas.height = 1;
  try {
    const context = canvas.getContext('2d', { willReadFrequently: true }); if (!context) throw new Error('Panorama media validation is unavailable');
    context.drawImage(media.element, 0, 0, 1, 1); context.getImageData(0, 0, 1, 1);
  } finally { canvas.width = 0; canvas.height = 0; }
}
