import { LyraResourceLimitError } from '../../../internal/resource-loader.js';

/** Maximum encoded TIFF input size accepted (25 MiB). */
const MAX_TIFF_BYTES = 25 * 1024 * 1024;
const MAX_TIFF_PAGES = 200;
const MAX_TIFF_IFD_ENTRIES = 512;
const MAX_TIFF_DIMENSION = 16_384;
const MAX_TIFF_PIXELS = 33_554_432;
/** One tile, which may be larger than its page. */
const MAX_TIFF_TILE_PIXELS = 4_096 * 4_096;
/** Every strip or tile of one page, decoded: eight 16-bit samples for each of the pixels above. */
const MAX_TIFF_DECODED_BYTES = MAX_TIFF_PIXELS * 16;
/** Tag values kept for the whole document; pages can point at the same bytes. */
const MAX_TIFF_TAG_VALUES = 4_000_000;
const MAX_TIFF_SAMPLES = 8;
const DEFLATE_INPUT_SLICE_BYTES = 16 * 1024;

const TAG_IMAGE_WIDTH = 256;
const TAG_IMAGE_LENGTH = 257;
const TAG_BITS_PER_SAMPLE = 258;
const TAG_COMPRESSION = 259;
const TAG_PHOTOMETRIC = 262;
const TAG_STRIP_OFFSETS = 273;
const TAG_SAMPLES_PER_PIXEL = 277;
const TAG_ROWS_PER_STRIP = 278;
const TAG_STRIP_BYTE_COUNTS = 279;
const TAG_PLANAR_CONFIG = 284;
const TAG_PREDICTOR = 317;
const TAG_COLOR_MAP = 320;
const TAG_TILE_WIDTH = 322;
const TAG_TILE_LENGTH = 323;
const TAG_TILE_OFFSETS = 324;
const TAG_TILE_BYTE_COUNTS = 325;

const COMP_NONE = 1;
const COMP_LZW = 5;
const COMP_DEFLATE_ADOBE = 8;
const COMP_DEFLATE_LEGACY = 32_946;
const COMP_PACKBITS = 32_773;

const PHOTO_WHITE_IS_ZERO = 0;
const PHOTO_BLACK_IS_ZERO = 1;
const PHOTO_RGB = 2;
const PHOTO_PALETTE = 3;
const PHOTO_CMYK = 5;

const TYPE_SIZES: Readonly<Record<number, number>> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  6: 1, // SBYTE
  7: 1, // UNDEFINED
  8: 2, // SSHORT
  9: 4, // SLONG
  10: 8, // SRATIONAL
  11: 4, // FLOAT
  12: 8, // DOUBLE
};

interface TiffPageDescriptor {
  readonly width: number;
  readonly height: number;
  readonly bitsPerSample: readonly number[];
  readonly compression: number;
  readonly photometric: number;
  readonly samplesPerPixel: number;
  readonly planarConfig: number;
  readonly predictor: number;
  readonly rowsPerStrip: number;
  readonly stripOffsets: readonly number[];
  readonly stripByteCounts: readonly number[];
  readonly tileWidth: number;
  readonly tileLength: number;
  readonly tileOffsets: readonly number[];
  readonly tileByteCounts: readonly number[];
  readonly colorMap?: Uint16Array;
}

export interface ParsedTiffDocument {
  readonly bytes: Uint8Array;
  readonly littleEndian: boolean;
  readonly pages: readonly TiffPageDescriptor[];
}

export interface DecodedTiffPage {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
}

function malformed(message = 'The TIFF image is malformed.'): Error {
  return new Error(message);
}

/** @internal True when `bytes` begins with classic little-endian (`II*\0`) or big-endian (`MM\0*`) TIFF magic. */
export function hasTiffMagic(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  const isLe = bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00;
  const isBe = bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a;
  return isLe || isBe;
}

function readTagNumbers(
  view: DataView,
  byteLength: number,
  entryOffset: number,
  type: number,
  count: number,
  littleEndian: boolean,
  maxValues = count,
): number[] {
  const unitSize = TYPE_SIZES[type];
  if (!unitSize || count === 0) return [];
  const totalBytes = count * unitSize;
  let dataOffset: number;
  if (totalBytes <= 4) {
    dataOffset = entryOffset + 8;
  } else {
    dataOffset = view.getUint32(entryOffset + 8, littleEndian);
    if (dataOffset + totalBytes > byteLength) throw malformed();
  }
  const kept = Math.min(count, maxValues);
  const values = new Array<number>(kept);
  for (let i = 0; i < kept; i += 1) {
    const pos = dataOffset + i * unitSize;
    if (type === 1 || type === 7) values[i] = view.getUint8(pos);
    else if (type === 3) values[i] = view.getUint16(pos, littleEndian);
    else if (type === 4) values[i] = view.getUint32(pos, littleEndian);
    else if (type === 6) values[i] = view.getInt8(pos);
    else if (type === 8) values[i] = view.getInt16(pos, littleEndian);
    else if (type === 9) values[i] = view.getInt32(pos, littleEndian);
    else values[i] = 0;
  }
  return values;
}

/**
 * Parses all IFD directory headers in a classic TIFF buffer without allocating pixel buffers.
 * Enforces byte, page, IFD entry, dimension, pixel, and IFD cycle ceilings upfront.
 */
export function parseTiffDocument(buffer: ArrayBuffer): ParsedTiffDocument {
  if (buffer.byteLength > MAX_TIFF_BYTES) {
    throw new LyraResourceLimitError('The TIFF image exceeds the size limit.');
  }
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < 8 || !hasTiffMagic(bytes)) {
    throw malformed('The file is not a valid TIFF image.');
  }
  const littleEndian = bytes[0] === 0x49;
  const view = new DataView(buffer);
  let ifdOffset = view.getUint32(4, littleEndian);
  const seenOffsets = new Set<number>();
  const pages: TiffPageDescriptor[] = [];
  let tagValues = 0;
  const chargeTagValues = (count: number): void => {
    tagValues += count;
    if (tagValues > MAX_TIFF_TAG_VALUES) throw new LyraResourceLimitError('The TIFF image contains too many tag values.');
  };

  while (ifdOffset !== 0) {
    if (seenOffsets.has(ifdOffset)) throw malformed('Cyclic TIFF IFD chain.');
    seenOffsets.add(ifdOffset);
    if (pages.length >= MAX_TIFF_PAGES) {
      throw new LyraResourceLimitError('The TIFF image contains too many pages.');
    }
    if (ifdOffset + 2 > bytes.byteLength) throw malformed();
    const entryCount = view.getUint16(ifdOffset, littleEndian);
    if (entryCount > MAX_TIFF_IFD_ENTRIES) {
      throw new LyraResourceLimitError('The TIFF IFD contains too many entries.');
    }
    const entriesEnd = ifdOffset + 2 + entryCount * 12;
    if (entriesEnd + 4 > bytes.byteLength) throw malformed();

    let width = 0;
    let height = 0;
    let bitsPerSample: number[] = [1];
    let compression = COMP_NONE;
    let photometric = PHOTO_BLACK_IS_ZERO;
    let samplesPerPixel = 1;
    let planarConfig = 1;
    let predictor = 1;
    let rowsPerStrip = 0;
    let stripOffsets: number[] = [];
    let stripByteCounts: number[] = [];
    let tileWidth = 0;
    let tileLength = 0;
    let tileOffsets: number[] = [];
    let tileByteCounts: number[] = [];
    let colorMap: Uint16Array | undefined;

    for (let i = 0; i < entryCount; i += 1) {
      const entryOffset = ifdOffset + 2 + i * 12;
      const tag = view.getUint16(entryOffset, littleEndian);
      const type = view.getUint16(entryOffset + 2, littleEndian);
      const count = view.getUint32(entryOffset + 4, littleEndian);
      if (tag === TAG_COLOR_MAP) {
        if (count > 3 * 65_536) throw new LyraResourceLimitError('The TIFF color map is too large.');
        chargeTagValues(count);
        const vals = readTagNumbers(view, bytes.byteLength, entryOffset, type, count, littleEndian);
        colorMap = Uint16Array.from(vals);
        continue;
      }
      const isOffsetTag = tag === TAG_STRIP_OFFSETS || tag === TAG_STRIP_BYTE_COUNTS
        || tag === TAG_TILE_OFFSETS || tag === TAG_TILE_BYTE_COUNTS;
      if (isOffsetTag && count > 65_536) {
        throw new LyraResourceLimitError('The TIFF page contains too many strips or tiles.');
      }
      if (isOffsetTag) chargeTagValues(count);
      if (
        !isOffsetTag
        && tag !== TAG_IMAGE_WIDTH && tag !== TAG_IMAGE_LENGTH && tag !== TAG_BITS_PER_SAMPLE
        && tag !== TAG_COMPRESSION && tag !== TAG_PHOTOMETRIC && tag !== TAG_SAMPLES_PER_PIXEL
        && tag !== TAG_ROWS_PER_STRIP && tag !== TAG_PLANAR_CONFIG && tag !== TAG_PREDICTOR
        && tag !== TAG_TILE_WIDTH && tag !== TAG_TILE_LENGTH
      ) {
        continue;
      }
      const maxValues = isOffsetTag ? count : tag === TAG_BITS_PER_SAMPLE ? MAX_TIFF_SAMPLES : 1;
      const values = readTagNumbers(view, bytes.byteLength, entryOffset, type, count, littleEndian, maxValues);
      const first = values[0] ?? 0;
      switch (tag) {
        case TAG_IMAGE_WIDTH: width = first; break;
        case TAG_IMAGE_LENGTH: height = first; break;
        case TAG_BITS_PER_SAMPLE: bitsPerSample = values; break;
        case TAG_COMPRESSION: compression = first; break;
        case TAG_PHOTOMETRIC: photometric = first; break;
        case TAG_SAMPLES_PER_PIXEL: samplesPerPixel = first; break;
        case TAG_ROWS_PER_STRIP: rowsPerStrip = first; break;
        case TAG_PLANAR_CONFIG: planarConfig = first; break;
        case TAG_PREDICTOR: predictor = first; break;
        case TAG_STRIP_OFFSETS: stripOffsets = values; break;
        case TAG_STRIP_BYTE_COUNTS: stripByteCounts = values; break;
        case TAG_TILE_WIDTH: tileWidth = first; break;
        case TAG_TILE_LENGTH: tileLength = first; break;
        case TAG_TILE_OFFSETS: tileOffsets = values; break;
        case TAG_TILE_BYTE_COUNTS: tileByteCounts = values; break;
      }
    }

    if (width <= 0 || height <= 0) throw malformed('TIFF page has invalid dimensions.');
    if (width > MAX_TIFF_DIMENSION || height > MAX_TIFF_DIMENSION || width * height > MAX_TIFF_PIXELS) {
      throw new LyraResourceLimitError('The TIFF page dimensions exceed limits.');
    }
    if (samplesPerPixel < 1 || samplesPerPixel > MAX_TIFF_SAMPLES) throw malformed();
    if (tileWidth > MAX_TIFF_DIMENSION || tileLength > MAX_TIFF_DIMENSION || tileWidth * tileLength > MAX_TIFF_TILE_PIXELS) {
      throw new LyraResourceLimitError('The TIFF tile dimensions exceed limits.');
    }
    if (bitsPerSample.length === 1 && samplesPerPixel > 1) {
      bitsPerSample = new Array<number>(samplesPerPixel).fill(bitsPerSample[0]!);
    }
    pages.push({
      width,
      height,
      bitsPerSample,
      compression,
      photometric,
      samplesPerPixel,
      planarConfig,
      predictor,
      rowsPerStrip: rowsPerStrip > 0 ? Math.min(rowsPerStrip, height) : height,
      stripOffsets,
      stripByteCounts,
      tileWidth,
      tileLength,
      tileOffsets,
      tileByteCounts,
      colorMap,
    });
    ifdOffset = view.getUint32(entriesEnd, littleEndian);
  }

  if (pages.length === 0) throw malformed('The TIFF image contains no pages.');
  return { bytes, littleEndian, pages };
}

function decompressPackBits(input: Uint8Array, expectedBytes: number): Uint8Array {
  const output = new Uint8Array(expectedBytes);
  let inPos = 0;
  let outPos = 0;
  while (inPos < input.length && outPos < expectedBytes) {
    const raw = input[inPos++]!;
    const header = raw >= 128 ? raw - 256 : raw;
    if (header >= 0) {
      const count = header + 1;
      if (inPos + count > input.length) throw malformed('Truncated PackBits literal run.');
      const take = Math.min(count, expectedBytes - outPos);
      output.set(input.subarray(inPos, inPos + take), outPos);
      inPos += count;
      outPos += take;
    } else if (header !== -128) {
      const count = 1 - header;
      if (inPos >= input.length) throw malformed('Truncated PackBits repeat run.');
      const value = input[inPos++]!;
      const take = Math.min(count, expectedBytes - outPos);
      output.fill(value, outPos, outPos + take);
      outPos += take;
    }
  }
  return output;
}

function decompressLzw(input: Uint8Array, expectedBytes: number): Uint8Array {
  const CLEAR_CODE = 256;
  const EOI_CODE = 257;
  const MAX_TABLE = 4096;

  const prefix = new Int32Array(MAX_TABLE);
  const suffix = new Uint8Array(MAX_TABLE);
  const stack = new Uint8Array(MAX_TABLE);
  const output = new Uint8Array(expectedBytes);

  let tableSize = 258;
  let codeWidth = 9;
  let bitPos = 0;
  const totalBits = input.length * 8;
  let outPos = 0;

  const resetTable = (): void => {
    tableSize = 258;
    codeWidth = 9;
  };

  const readCode = (): number => {
    if (bitPos + codeWidth > totalBits) return EOI_CODE;
    let code = 0;
    let remaining = codeWidth;
    while (remaining > 0) {
      const byteIndex = bitPos >>> 3;
      const bitOffset = bitPos & 7;
      const avail = Math.min(8 - bitOffset, remaining);
      const shift = 8 - bitOffset - avail;
      const bits = (input[byteIndex]! >>> shift) & ((1 << avail) - 1);
      code = (code << avail) | bits;
      bitPos += avail;
      remaining -= avail;
    }
    return code;
  };

  let prevCode = -1;
  let firstByte = 0;
  while (outPos < expectedBytes) {
    const code = readCode();
    if (code === EOI_CODE) break;
    if (code === CLEAR_CODE) {
      resetTable();
      prevCode = -1;
      continue;
    }
    if (code > tableSize || code >= MAX_TABLE) throw malformed('Invalid TIFF LZW code.');
    let stackTop = 0;
    let current = code;
    if (code === tableSize) {
      if (prevCode < 0) throw malformed('Invalid TIFF LZW sequence.');
      stack[stackTop++] = firstByte;
      current = prevCode;
    }
    while (current >= 256) {
      if (stackTop >= MAX_TABLE) throw malformed('Corrupt TIFF LZW table.');
      stack[stackTop++] = suffix[current]!;
      current = prefix[current]!;
    }
    firstByte = current;
    stack[stackTop++] = firstByte;
    while (stackTop > 0 && outPos < expectedBytes) {
      output[outPos++] = stack[--stackTop]!;
    }
    if (prevCode >= 0 && tableSize < MAX_TABLE) {
      prefix[tableSize] = prevCode;
      suffix[tableSize] = firstByte;
      tableSize += 1;
      // TIFF LZW uses early-change bit width increments at 511, 1023, 2047.
      if (tableSize === 511 || tableSize === 1023 || tableSize === 2047) {
        codeWidth += 1;
      }
    }
    prevCode = code;
  }
  return output;
}

async function decompressDeflate(input: Uint8Array, expectedBytes: number): Promise<Uint8Array> {
  const stream = new DecompressionStream('deflate');
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  let stopped = false;
  const writePromise = (async () => {
    try {
      for (let offset = 0; offset < input.byteLength && !stopped; offset += DEFLATE_INPUT_SLICE_BYTES) {
        await writer.write(input.subarray(offset, offset + DEFLATE_INPUT_SLICE_BYTES) as Uint8Array<ArrayBuffer>);
      }
      if (!stopped) await writer.close();
    } finally {
      writer.releaseLock();
    }
  })();
  const output = new Uint8Array(expectedBytes);
  let outPos = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const take = Math.min(value.byteLength, expectedBytes - outPos);
      if (take > 0) {
        output.set(value.subarray(0, take), outPos);
        outPos += take;
      }
      if (outPos >= expectedBytes && value.byteLength > take) {
        throw new LyraResourceLimitError('Decompressed TIFF strip exceeds expected pixel size.');
      }
    }
    await writePromise;
  } catch (error) {
    stopped = true;
    void writePromise.catch(() => undefined);
    void reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  return output;
}

async function decompressBlock(input: Uint8Array, compression: number, expectedBytes: number): Promise<Uint8Array> {
  if (compression === COMP_NONE) {
    if (input.byteLength >= expectedBytes) return input.slice(0, expectedBytes);
    const padded = new Uint8Array(expectedBytes);
    padded.set(input);
    return padded;
  }
  if (compression === COMP_PACKBITS) return decompressPackBits(input, expectedBytes);
  if (compression === COMP_LZW) return decompressLzw(input, expectedBytes);
  if (compression === COMP_DEFLATE_ADOBE || compression === COMP_DEFLATE_LEGACY) {
    return decompressDeflate(input, expectedBytes);
  }
  throw new Error(`Unsupported TIFF compression (${compression}).`);
}

function undoHorizontalPredictor(
  data: Uint8Array,
  rowWidth: number,
  rowCount: number,
  samplesPerPixel: number,
  bps: number,
  littleEndian: boolean,
): void {
  if (bps === 8) {
    const stride = rowWidth * samplesPerPixel;
    for (let y = 0; y < rowCount; y += 1) {
      const base = y * stride;
      for (let i = samplesPerPixel; i < stride; i += 1) {
        data[base + i] = (data[base + i]! + data[base + i - samplesPerPixel]!) & 0xff;
      }
    }
  } else if (bps === 16) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const rowSamples = rowWidth * samplesPerPixel;
    for (let y = 0; y < rowCount; y += 1) {
      const rowOffset = y * rowSamples * 2;
      for (let i = samplesPerPixel; i < rowSamples; i += 1) {
        const cur = view.getUint16(rowOffset + i * 2, littleEndian);
        const prev = view.getUint16(rowOffset + (i - samplesPerPixel) * 2, littleEndian);
        view.setUint16(rowOffset + i * 2, (cur + prev) & 0xffff, littleEndian);
      }
    }
  }
}

function readSampleValue(
  rowBytes: Uint8Array,
  pixelIndex: number,
  sampleIndex: number,
  samplesPerPixel: number,
  bps: number,
  littleEndian: boolean,
): number {
  const flatIndex = pixelIndex * samplesPerPixel + sampleIndex;
  if (bps === 8) return rowBytes[flatIndex] ?? 0;
  if (bps === 16) {
    const pos = flatIndex * 2;
    if (pos + 1 >= rowBytes.length) return 0;
    const raw = littleEndian
      ? (rowBytes[pos]! | (rowBytes[pos + 1]! << 8))
      : ((rowBytes[pos]! << 8) | rowBytes[pos + 1]!);
    return raw >>> 8;
  }
  if (bps === 1) {
    const byte = rowBytes[flatIndex >>> 3] ?? 0;
    return (byte >>> (7 - (flatIndex & 7))) & 1;
  }
  // Page decoding admits only 1, 4, 8 and 16 bits.
  const byte = rowBytes[flatIndex >>> 1] ?? 0;
  return (flatIndex & 1) === 0 ? (byte >>> 4) & 0x0f : byte & 0x0f;
}

/** Converts the first four samples of one pixel, at the depth `readSampleValue` returns, to RGBA. */
function writePixel(rgba: Uint8ClampedArray, dst: number, page: TiffPageDescriptor,
  s0: number, s1: number, s2: number, s3: number): void {
  const { photometric, samplesPerPixel, colorMap } = page;
  const paletteEntries = colorMap ? Math.floor(colorMap.length / 3) : 0;
  if (photometric === PHOTO_RGB) {
    rgba[dst] = s0;
    rgba[dst + 1] = s1;
    rgba[dst + 2] = s2;
    rgba[dst + 3] = samplesPerPixel >= 4 ? s3 : 255;
  } else if (photometric === PHOTO_PALETTE && colorMap && paletteEntries > 0) {
    const index = Math.min(s0, paletteEntries - 1);
    rgba[dst] = colorMap[index]! >>> 8;
    rgba[dst + 1] = colorMap[paletteEntries + index]! >>> 8;
    rgba[dst + 2] = colorMap[paletteEntries * 2 + index]! >>> 8;
    rgba[dst + 3] = 255;
  } else if (photometric === PHOTO_CMYK && samplesPerPixel >= 4) {
    const light = 255 - s3;
    rgba[dst] = Math.round(((255 - s0) * light) / 255);
    rgba[dst + 1] = Math.round(((255 - s1) * light) / 255);
    rgba[dst + 2] = Math.round(((255 - s2) * light) / 255);
    rgba[dst + 3] = 255;
  } else if (photometric === PHOTO_WHITE_IS_ZERO || photometric === PHOTO_BLACK_IS_ZERO) {
    const bps = page.bitsPerSample[0] ?? 8;
    const scaled = bps === 1 ? s0 * 255 : bps === 4 ? s0 * 17 : s0;
    const gray = photometric === PHOTO_WHITE_IS_ZERO ? 255 - scaled : scaled;
    rgba[dst] = gray;
    rgba[dst + 1] = gray;
    rgba[dst + 2] = gray;
    rgba[dst + 3] = samplesPerPixel >= 2 ? s1 : 255;
  } else {
    throw new Error(`Unsupported TIFF PhotometricInterpretation (${photometric}).`);
  }
}

/** Converts a page whose planes `writeBlockToRgba` stored one per channel. */
function convertPlanarPage(rgba: Uint8ClampedArray, page: TiffPageDescriptor): void {
  for (let dst = 0; dst < rgba.length; dst += 4) {
    writePixel(rgba, dst, page, rgba[dst]!, rgba[dst + 1]!, rgba[dst + 2]!, rgba[dst + 3]!);
  }
}

/** Writes one strip or tile. A planar block only stores its raw samples in the channel of its plane;
 *  `convertPlanarPage` finishes the page. */
function writeBlockToRgba(
  rgba: Uint8ClampedArray,
  page: TiffPageDescriptor,
  block: Uint8Array,
  blockX: number,
  blockY: number,
  blockWidth: number,
  blockHeight: number,
  littleEndian: boolean,
  planeIndex?: number,
): void {
  const bps = page.bitsPerSample[0] ?? 8;
  const spp = planeIndex !== undefined ? 1 : page.samplesPerPixel;
  const rowBytesLen = Math.ceil((blockWidth * spp * bps) / 8);
  const copyW = Math.min(blockWidth, page.width - blockX);
  const copyH = Math.min(blockHeight, page.height - blockY);

  for (let row = 0; row < copyH; row += 1) {
    const rowSlice = block.subarray(row * rowBytesLen, (row + 1) * rowBytesLen);
    const dstRowBase = (blockY + row) * page.width + blockX;
    for (let col = 0; col < copyW; col += 1) {
      const dst = (dstRowBase + col) * 4;
      if (planeIndex !== undefined) {
        if (planeIndex < 4) rgba[dst + planeIndex] = readSampleValue(rowSlice, col, 0, 1, bps, littleEndian);
        continue;
      }
      writePixel(rgba, dst, page,
        readSampleValue(rowSlice, col, 0, spp, bps, littleEndian),
        spp > 1 ? readSampleValue(rowSlice, col, 1, spp, bps, littleEndian) : 0,
        spp > 2 ? readSampleValue(rowSlice, col, 2, spp, bps, littleEndian) : 0,
        spp > 3 ? readSampleValue(rowSlice, col, 3, spp, bps, littleEndian) : 0);
    }
  }
}

/**
 * Refuses a page whose strips or tiles name more compressed or decoded bytes than a real page has:
 * each one may point at the same bytes, so a small file could otherwise be decoded thousands of times.
 */
function assertBlockBudgets(byteCounts: readonly number[], blocks: number, blockBytes: number): void {
  let compressed = 0;
  for (let index = 0; index < blocks; index += 1) compressed += byteCounts[index] ?? 0;
  if (compressed > MAX_TIFF_BYTES || blocks * blockBytes > MAX_TIFF_DECODED_BYTES) {
    throw new LyraResourceLimitError('The TIFF page expands too far.');
  }
}

/** Decodes a single zero-based page of a parsed TIFF document into RGBA pixel data. */
export async function decodeTiffPage(doc: ParsedTiffDocument, pageIndex: number): Promise<DecodedTiffPage> {
  const page = doc.pages[pageIndex];
  if (!page) throw malformed('TIFF page index out of range.');
  const bps = page.bitsPerSample[0] ?? 8;
  if (bps !== 1 && bps !== 4 && bps !== 8 && bps !== 16) {
    throw new Error(`Unsupported TIFF BitsPerSample (${bps}).`);
  }
  const rgba = new Uint8ClampedArray(page.width * page.height * 4);
  const isTiled = page.tileOffsets.length > 0 && page.tileWidth > 0 && page.tileLength > 0;
  const planar = page.planarConfig === 2;

  if (isTiled) {
    if (page.tileOffsets.length !== page.tileByteCounts.length) throw malformed();
    const tilesAcross = Math.ceil(page.width / page.tileWidth);
    const tilesDown = Math.ceil(page.height / page.tileLength);
    const tilesPerPlane = tilesAcross * tilesDown;
    const planeCount = planar ? page.samplesPerPixel : 1;
    const samplesPerBlock = planar ? 1 : page.samplesPerPixel;
    const expectedTileBytes = Math.ceil((page.tileWidth * samplesPerBlock * bps) / 8) * page.tileLength;
    assertBlockBudgets(page.tileByteCounts, planeCount * tilesPerPlane, expectedTileBytes);
    for (let plane = 0; plane < planeCount; plane += 1) {
      for (let ty = 0; ty < tilesDown; ty += 1) {
        for (let tx = 0; tx < tilesAcross; tx += 1) {
          const tileIndex = plane * tilesPerPlane + ty * tilesAcross + tx;
          const offset = page.tileOffsets[tileIndex];
          const byteCount = page.tileByteCounts[tileIndex];
          if (offset === undefined || byteCount === undefined || offset + byteCount > doc.bytes.byteLength) {
            throw malformed();
          }
          const block = await decompressBlock(doc.bytes.subarray(offset, offset + byteCount), page.compression, expectedTileBytes);
          if (page.predictor === 2) {
            undoHorizontalPredictor(block, page.tileWidth, page.tileLength, samplesPerBlock, bps, doc.littleEndian);
          }
          writeBlockToRgba(rgba, page, block, tx * page.tileWidth, ty * page.tileLength, page.tileWidth, page.tileLength, doc.littleEndian, planar ? plane : undefined);
        }
      }
    }
    if (planar) convertPlanarPage(rgba, page);
    return { width: page.width, height: page.height, rgba };
  }

  if (page.stripOffsets.length === 0 || page.stripOffsets.length !== page.stripByteCounts.length) {
    throw malformed('TIFF page is missing strip data.');
  }
  const stripsPerPlane = Math.ceil(page.height / page.rowsPerStrip);
  const planeCount = planar ? page.samplesPerPixel : 1;
  const samplesPerBlock = planar ? 1 : page.samplesPerPixel;
  assertBlockBudgets(page.stripByteCounts, planeCount * stripsPerPlane, 0);

  for (let plane = 0; plane < planeCount; plane += 1) {
    for (let s = 0; s < stripsPerPlane; s += 1) {
      const stripIndex = plane * stripsPerPlane + s;
      const offset = page.stripOffsets[stripIndex];
      const byteCount = page.stripByteCounts[stripIndex];
      if (offset === undefined || byteCount === undefined || offset + byteCount > doc.bytes.byteLength) {
        throw malformed();
      }
      const startRow = s * page.rowsPerStrip;
      const rowCount = Math.min(page.rowsPerStrip, page.height - startRow);
      const expectedStripBytes = Math.ceil((page.width * samplesPerBlock * bps) / 8) * rowCount;
      const block = await decompressBlock(doc.bytes.subarray(offset, offset + byteCount), page.compression, expectedStripBytes);
      if (page.predictor === 2) {
        undoHorizontalPredictor(block, page.width, rowCount, samplesPerBlock, bps, doc.littleEndian);
      }
      writeBlockToRgba(rgba, page, block, 0, startRow, page.width, rowCount, doc.littleEndian, planar ? plane : undefined);
    }
  }
  if (planar) convertPlanarPage(rgba, page);
  return { width: page.width, height: page.height, rgba };
}

/** Encodes a decoded RGBA TIFF page as a PNG Blob URL owned by `ownerDocument.defaultView`. */
export async function renderTiffPageToObjectUrl(
  page: DecodedTiffPage,
  ownerDocument: Document,
): Promise<string> {
  const view = ownerDocument.defaultView;
  if (!view) throw new Error('No browsing context is available to render the TIFF page.');
  const canvas = ownerDocument.createElement('canvas');
  canvas.width = page.width;
  canvas.height = page.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');
  const imageData = ctx.createImageData(page.width, page.height);
  imageData.data.set(page.rgba);
  ctx.putImageData(imageData, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/png');
  });
  if (!blob) throw new Error('Failed to encode decoded TIFF page.');
  return view.URL.createObjectURL(blob);
}
