import { zlibSync } from 'fflate';
import { concat, emfRecord, longs, record, words } from './legacy-office-fixtures.js';

export interface DibSpec {
  readonly width: number;
  /** Negative for rows stored top first. */
  readonly height: number;
  readonly depth: number;
  readonly compression?: number;
  /** Blue, green, red and a spare byte of each colour. */
  readonly palette?: readonly (readonly [number, number, number, number])[];
  readonly masks?: readonly number[];
  readonly bits: Uint8Array | readonly number[];
}

/** A device-independent bitmap: header, masks, palette and pixels. */
export function buildDib(spec: DibSpec): Uint8Array {
  const { palette = [], masks = [] } = spec;
  return concat(
    longs(40, spec.width, spec.height), words(1, spec.depth),
    longs(spec.compression ?? 0, spec.bits.length, 0, 0, palette.length, 0),
    longs(...masks), palette.flat(), spec.bits,
  );
}

/** Two by two pixels: red and green above blue and white. */
export const COLOR_DIB = buildDib({
  width: 2, height: 2, depth: 24, bits: [255, 0, 0, 255, 255, 255, 0, 0, 0, 0, 255, 0, 255, 0, 0, 0],
});

type Box = readonly [x: number, y: number, width: number, height: number];

/** The offset of the pixels in a bitmap made by `buildDib`, from its start. */
function pixelsAt(dib: Uint8Array): number {
  const view = new DataView(dib.buffer, dib.byteOffset);
  return dib.length - view.getUint32(20, true);
}

/** An enhanced metafile record that stretches a bitmap over a box. */
export function emfStretch(dib: Uint8Array, to: Box, from: Box, operation = 0xcc0020): Uint8Array {
  const bits = pixelsAt(dib);
  return emfRecord(81, concat(
    longs(0, 0, 0, 0, to[0], to[1], ...from, 80, bits, 80 + bits, dib.length - bits, 0, operation, to[2], to[3]), dib,
  ));
}

/** An enhanced metafile record that copies, blends or masks a bitmap: 76, 77, 114 or 116. */
export function emfCopy(type: number, dib: Uint8Array, to: Box, from: Box, operation: number): Uint8Array {
  const bits = pixelsAt(dib);
  const stretched = type === 76 ? [] : [from[2], from[3]];
  const start = 100 + stretched.length * 4;
  return emfRecord(type, concat(
    longs(0, 0, 0, 0, ...to, operation, from[0], from[1]), new Uint8Array(24),
    longs(0, 0, start, bits, start + bits, dib.length - bits, ...stretched), dib,
  ));
}

/** A metafile picture record as Office documents store it, compressed. */
export function metafileBlip(type: number, metafile: Uint8Array, declared = metafile.length): Uint8Array {
  const bytes = zlibSync(metafile);
  const header = concat(new Uint8Array(16), longs(declared, 0, 0, 0, 0, 0, 0, bytes.length), [0, 0xfe]);
  return record(0xf007, concat(new Uint8Array(36), record(type, concat(header, bytes), type === 0xf01a ? 0x3d4 : 0x216)), 2, 2);
}

/** The pixels of an unfiltered PNG in a `data:` URL: one `rrggbb` or `rrggbbaa` text per pixel, by row. */
export async function pngRows(url: string | null | undefined): Promise<string[]> {
  if (!url?.startsWith('data:image/png;base64,')) return [];
  const file = Uint8Array.from(atob(url.slice(22)), (character) => character.charCodeAt(0));
  const view = new DataView(file.buffer);
  const [width, channels] = [view.getUint32(16), file[25] === 6 ? 4 : 3];
  const packed = file.slice(41, 41 + view.getUint32(33));
  const rows = new Uint8Array(await new Response(
    new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate')),
  ).arrayBuffer());
  const stride = width * channels + 1;
  return Array.from({ length: rows.length / stride }, (_row, y) => Array.from({ length: width }, (_pixel, x) =>
    [...rows.subarray(y * stride + 1 + x * channels, y * stride + 1 + (x + 1) * channels)]
      .map((value) => value.toString(16).padStart(2, '0')).join('')).join(' '));
}
