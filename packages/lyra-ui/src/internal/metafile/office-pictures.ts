import { BinaryReader } from '../binary-reader.js';
import { isErrorLike } from '../object-guards.js';
import type { RasterPicture, StoredPicture } from '../office-art.js';
import { decodeDib, finishedPicture } from './dib-decoder.js';
import { parseEmf } from './emf-parser.js';
import { MetafileBudget } from './metafile-budget.js';
import { parseWmf } from './wmf-parser.js';

/** How long pictures are drawn before the page gets a turn. */
const SLICE_MILLISECONDS = 30;
/** Bounded input slice fed to DecompressionStream for backpressure. */
const INFLATE_SLICE_BYTES = 16 * 1024;
/** Upper bound for initial output buffer allocation before growing geometrically. */
const MAX_INITIAL_INFLATE_BYTES = 1024 * 1024;

/** Inflates zlib data to its declared length; fewer bytes are malformed, more are never read. Returns `null` if cancelled by `stale`. */
async function inflate(
  bytes: Uint8Array,
  size: number,
  stale: () => boolean,
  budget: MetafileBudget,
): Promise<Uint8Array | null> {
  if (stale()) return null;
  const stream = new DecompressionStream('deflate');
  const writer = stream.writable.getWriter();
  let stopped = false;
  // Backpressure: feed bounded slices so the decoder expands only as reads consume output.
  void (async () => {
    for (let offset = 0; offset < bytes.length; offset += INFLATE_SLICE_BYTES) {
      if (stopped || stale()) return;
      const end = Math.min(bytes.length, offset + INFLATE_SLICE_BYTES);
      await writer.write(bytes.subarray(offset, end) as Uint8Array<ArrayBuffer>);
    }
    if (!stopped && !stale()) await writer.close();
  })().catch(() => {});
  const reader = stream.readable.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  let output = new Uint8Array(Math.min(size, Math.max(bytes.length * 4, 4_096), MAX_INITIAL_INFLATE_BYTES));
  let filled = 0;
  try {
    while (filled < size) {
      if (stale()) return null;
      const { done, value } = await reader.read();
      if (stale()) return null;
      budget.checkTime();
      if (done) throw new TypeError('A document picture is truncated.');
      const part = value.subarray(0, size - filled);
      if (filled + part.length > output.length) {
        let next = output.length || 4_096;
        while (next < filled + part.length) next *= 2;
        const grown = new Uint8Array(Math.min(size, next));
        grown.set(output.subarray(0, filled));
        output = grown;
      }
      output.set(part, filled);
      filled += part.length;
    }
  } finally {
    stopped = true;
    void reader.cancel().catch(() => {});
    void writer.abort().catch(() => {});
  }
  return output.length === filled ? output : output.subarray(0, filled);
}

/** The drawing as a stand-alone SVG file, stretched to whatever box shows it, as documents do. */
function svgPicture(drawing: SVGSVGElement, document: Document): RasterPicture {
  const Serializer =
    drawing.ownerDocument?.defaultView?.XMLSerializer ??
    document.defaultView?.XMLSerializer ??
    globalThis.XMLSerializer;
  if (typeof Serializer !== 'function') {
    throw new TypeError('XMLSerializer is unavailable in this document realm.');
  }
  drawing.setAttribute('preserveAspectRatio', 'none');
  drawing.removeAttribute('style');
  return { mimeType: 'image/svg+xml', bytes: new TextEncoder().encode(new Serializer().serializeToString(drawing)) };
}

/**
 * Draws the metafiles and bitmaps of one document under one shared budget, storing each result in its
 * picture. A picture that is malformed, unsupported or over the budget stays undrawn; the document
 * keeps the others. Stops early once `stale` says that nobody waits for the document any more.
 */
export async function drawStoredPictures(
  pictures: readonly StoredPicture[],
  document: Document,
  stale: () => boolean,
  budget = new MetafileBudget(),
): Promise<void> {
  let pause = performance.now() + SLICE_MILLISECONDS;
  for (const picture of pictures) {
    if (performance.now() > pause) {
      await new Promise((resolve) => { setTimeout(resolve); });
      pause = performance.now() + SLICE_MILLISECONDS;
    }
    if (stale()) return;
    try {
      budget.checkTime();
    } catch {
      return;
    }
    try {
      budget.input.spend(picture.size || picture.bytes.length);
      let bytes: Uint8Array;
      if (picture.size) {
        const inflated = await inflate(picture.bytes, picture.size, stale, budget);
        if (!inflated || stale()) return;
        bytes = inflated;
      } else {
        bytes = picture.bytes;
      }
      if (picture.format === 'dib') {
        const dib = decodeDib(new BinaryReader(bytes), { header: 0, bits: null }, budget);
        picture.drawn = dib && finishedPicture(dib.content, budget);
        continue;
      }
      const drawn = svgPicture((picture.format === 'emf' ? parseEmf : parseWmf)(bytes, document, budget), document);
      budget.output.spend(drawn.bytes.length);
      picture.drawn = drawn;
    } catch (error) {
      // Only document data can fail here, and only its own picture is lost.
      if (!isErrorLike(error)) throw error;
    }
  }
}
