import { BinaryFormatError, type BinaryReader, type BinaryWorkBudget } from './binary-reader.js';

/** One record of an Office binary stream: an 8-byte header followed by `length` data bytes. */
export interface OfficeRecord {
  readonly instance: number;
  readonly type: number;
  /** Offset of the record's data, past its header. */
  readonly start: number;
  readonly end: number;
}

const RECORD_HEADER_BYTES = 8;

/** Reads the record at `offset`; its data must end by `limit`. */
export function officeRecordAt(reader: BinaryReader, offset: number, limit = reader.length): OfficeRecord {
  const start = offset + RECORD_HEADER_BYTES;
  if (start > limit) throw new BinaryFormatError('A document record is truncated.');
  const instance = reader.u16(offset) >>> 4;
  const type = reader.u16(offset + 2);
  const length = reader.u32(offset + 4);
  if (length > limit - start) throw new BinaryFormatError('A document record is longer than its container.');
  return { instance, type, start, end: start + length };
}

/** The sibling records in `[start, end)`. Each step moves at least one header forward. */
export function officeRecords(reader: BinaryReader, start: number, end: number, budget: BinaryWorkBudget): OfficeRecord[] {
  const records: OfficeRecord[] = [];
  let offset = start;
  while (end - offset >= RECORD_HEADER_BYTES) {
    budget.spend();
    const record = officeRecordAt(reader, offset, end);
    records.push(record);
    offset = record.end;
  }
  return records;
}

/** A picture the browser can decode, as stored in the document. */
export interface RasterPicture {
  /** SVG only ever comes from the metafile reader, never from a document. */
  readonly mimeType: 'image/png' | 'image/jpeg' | 'image/svg+xml';
  readonly bytes: Uint8Array;
}

/** A picture that must be drawn before a browser can show it; `drawn` stays `null` until then, or for good. */
export interface StoredPicture {
  readonly format: 'emf' | 'wmf' | 'dib';
  readonly bytes: Uint8Array;
  /** Length once inflated; zero when the bytes are not compressed. */
  readonly size: number;
  drawn: RasterPicture | null;
}

export type OfficePicture = RasterPicture | StoredPicture;

const MAX_PICTURE_BYTES = 10 * 1024 * 1024;
const MAX_PICTURE_PIXELS = 50_000_000;
/** Metadata segments before the frame header; many pictures can name the same bytes, so the scan is short. */
const MAX_JPEG_SEGMENTS = 4_096;
/** Largest metafile, once inflated. */
export const MAX_METAFILE_BYTES = 64 * 1024 * 1024;
/** JPEG, PNG and CMYK JPEG. */
const RASTER_BLIPS = new Set([0xf01d, 0xf01e, 0xf02a]);
const STORED_BLIPS: Readonly<Record<number, StoredPicture['format']>> = { 0xf01a: 'emf', 0xf01b: 'wmf', 0xf01f: 'dib' };
/** Sizes and the compression of a metafile, before its bytes. */
const METAFILE_HEADER_BYTES = 34;
const UNCOMPRESSED = 0xfe;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
export const OFFICE_ART_FBSE = 0xf007;
const FBSE_HEADER_BYTES = 36;

type PictureSize = readonly [width: number, height: number];
const NO_SIZE: PictureSize = [0, 0];

function pngSize(bytes: Uint8Array): PictureSize {
  if (bytes.length < 24 || PNG_SIGNATURE.some((byte, index) => bytes[index] !== byte)) return NO_SIZE;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return [view.getUint32(16), view.getUint32(20)];
}

/** The size declared by the first JPEG frame header; every step moves past a marker. */
function jpegSize(bytes: Uint8Array): PictureSize {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return NO_SIZE;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  for (let step = 0; step < MAX_JPEG_SEGMENTS && offset + 9 <= bytes.length; step += 1) {
    if (bytes[offset] !== 0xff) return NO_SIZE;
    const marker = bytes[offset + 1]!;
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    const frame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (frame) return [view.getUint16(offset + 7), view.getUint16(offset + 5)];
    const length = view.getUint16(offset + 2);
    if (length < 2) return NO_SIZE;
    offset += 2 + length;
  }
  return NO_SIZE;
}

/** The bytes as a PNG or JPEG picture of a plausible size, by their own signature; `null` for anything else. */
export function rasterPicture(
  bytes: Uint8Array,
  maxPixels = MAX_PICTURE_PIXELS,
  onSize?: (width: number, height: number) => void,
): RasterPicture | null {
  if (bytes.length === 0 || bytes.length > MAX_PICTURE_BYTES) return null;
  const png = bytes[0] === PNG_SIGNATURE[0];
  const [width, height] = png ? pngSize(bytes) : jpegSize(bytes);
  const pixels = width * height;
  if (pixels <= 0 || pixels > maxPixels) return null;
  onSize?.(width, height);
  return { mimeType: png ? 'image/png' : 'image/jpeg', bytes };
}

/** The picture in a BLIP record; `null` for another format or an implausible picture. */
export function readBlip(reader: BinaryReader, record: OfficeRecord): OfficePicture | null {
  const raster = RASTER_BLIPS.has(record.type);
  const format = STORED_BLIPS[record.type];
  if (!raster && !format) return null;
  // One or two 16-byte identifiers (the low instance bit) precede the picture and its own header.
  const header = record.start + (record.instance & 1 ? 32 : 16);
  const start = header + (raster || format === 'dib' ? 1 : METAFILE_HEADER_BYTES);
  const length = record.end - start;
  if (length <= 0 || length > MAX_PICTURE_BYTES) return null;
  if (raster) return rasterPicture(reader.slice(start, length));
  if (!format) return null;
  if (format === 'dib') return { format, bytes: reader.slice(start, length), size: 0, drawn: null };
  const size = reader.u32(header);
  const stored = reader.u32(header + 28);
  const plain = reader.u8(header + 32) === UNCOMPRESSED;
  if (size === 0 || size > MAX_METAFILE_BYTES || stored > length) return null;
  return { format, bytes: reader.slice(start, stored), size: plain ? 0 : size, drawn: null };
}

export function isStoredPicture(picture: OfficePicture | null): picture is StoredPicture {
  return picture !== null && 'format' in picture;
}

/**
 * Charges the bytes a picture keeps in memory. A metafile or bitmap past the ceiling returns `false`
 * and is left out like one that cannot be drawn; its inflated and drawn sizes have their own budgets.
 */
export function admitPicture(picture: OfficePicture, budget: BinaryWorkBudget): boolean {
  try {
    budget.spend(picture.bytes.length);
    return true;
  } catch (error) {
    if (isStoredPicture(picture)) return false;
    throw error;
  }
}

/** The picture to show: itself, or what the metafile reader made of it. */
export function shownPicture(picture: OfficePicture): RasterPicture | null {
  return isStoredPicture(picture) ? picture.drawn : picture;
}

/** The picture of a file-block entry: embedded in it, or in `delayed` at its declared offset. */
export function readFileBlock(reader: BinaryReader, block: OfficeRecord, delayed: BinaryReader | null): OfficePicture | null {
  if (block.end - block.start < FBSE_HEADER_BYTES) throw new BinaryFormatError('A picture entry is truncated.');
  const embedded = block.start + FBSE_HEADER_BYTES + reader.u8(block.start + 33);
  if (embedded < block.end) return readBlip(reader, officeRecordAt(reader, embedded, block.end));
  if (!delayed) return null;
  const offset = reader.u32(block.start + 28);
  return offset === 0xffffffff ? null : readBlip(delayed, officeRecordAt(delayed, offset));
}

/** Runs a picture lookup whose malformed data only loses that picture. Ceilings still propagate. */
export function pictureOrNull(read: () => OfficePicture | null): OfficePicture | null {
  try {
    return read();
  } catch (error) {
    if (error instanceof BinaryFormatError) return null;
    throw error;
  }
}

const dataUrls = new WeakMap<RasterPicture, string>();
/** A multiple of three, so every chunk but the last encodes without padding. */
const BASE64_CHUNK_BYTES = 0x6000;

/** A `data:` URL for the picture, built once however often the picture repeats. */
export function pictureDataUrl(picture: RasterPicture): string {
  let url = dataUrls.get(picture);
  if (url === undefined) {
    const parts = [`data:${picture.mimeType};base64,`];
    for (let offset = 0; offset < picture.bytes.length; offset += BASE64_CHUNK_BYTES) {
      parts.push(btoa(String.fromCharCode(...picture.bytes.subarray(offset, offset + BASE64_CHUNK_BYTES))));
    }
    url = parts.join('');
    dataUrls.set(picture, url);
  }
  return url;
}
