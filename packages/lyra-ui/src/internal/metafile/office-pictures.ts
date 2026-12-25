import { BinaryReader } from '../binary-reader.js';
import type { RasterPicture, StoredPicture } from '../office-art.js';
import { decodeDib, finishedPicture } from './dib-decoder.js';
import { parseEmf } from './emf-parser.js';
import { MetafileBudget } from './metafile-budget.js';
import { parseWmf } from './wmf-parser.js';

/** How long pictures are drawn before the page gets a turn. */
const SLICE_MILLISECONDS = 30;

/** Inflates zlib data to its declared length; fewer bytes are malformed, more are never read. */
async function inflate(bytes: Uint8Array, size: number): Promise<Uint8Array> {
  const stream = new DecompressionStream('deflate');
  const writer = stream.writable.getWriter();
  // The reads below report the failure of a write.
  void writer.write(bytes as Uint8Array<ArrayBuffer>).then(() => writer.close()).catch(() => {});
  const reader = stream.readable.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  const output = new Uint8Array(size);
  let filled = 0;
  try {
    while (filled < size) {
      const { done, value } = await reader.read();
      if (done) throw new TypeError('A document picture is truncated.');
      const part = value.subarray(0, size - filled);
      output.set(part, filled);
      filled += part.length;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  return output;
}

/** The drawing as a stand-alone SVG file, stretched to whatever box shows it, as documents do. */
function svgPicture(drawing: SVGSVGElement): RasterPicture {
  drawing.setAttribute('preserveAspectRatio', 'none');
  drawing.removeAttribute('style');
  return { mimeType: 'image/svg+xml', bytes: new TextEncoder().encode(new XMLSerializer().serializeToString(drawing)) };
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
      const bytes = picture.size ? await inflate(picture.bytes, picture.size) : picture.bytes;
      if (picture.format === 'dib') {
        const dib = decodeDib(new BinaryReader(bytes), { header: 0, bits: null }, budget);
        picture.drawn = dib && finishedPicture(dib.content, budget);
        continue;
      }
      const drawn = svgPicture((picture.format === 'emf' ? parseEmf : parseWmf)(bytes, document, budget));
      budget.output.spend(drawn.bytes.length);
      picture.drawn = drawn;
    } catch (error) {
      // Only document data can fail here, and only its own picture is lost.
      if (!(error instanceof Error)) throw error;
    }
  }
}
