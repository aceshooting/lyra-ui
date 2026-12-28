import { hasParquetMagic } from '../../../internal/file-signatures.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { utf8ByteLength } from '../../../internal/utf8.js';

const MAX_PARQUET_FOOTER_BYTES = 8 * 1024 * 1024;
const MAX_PARQUET_ROW_GROUPS = 10_000;
const MAX_PARQUET_PAGES_PER_COLUMN = 10_000;
const MAX_THRIFT_DEPTH = 32;
const MAX_THRIFT_COLLECTION = 100_000;
/** Lists, sets, maps and structs in one metadata stream; each can take a single byte and much more memory. */
const MAX_THRIFT_CONTAINERS = 1_000_000;
const MAX_SCHEMA_DEPTH = 64;
const MAX_DECIMAL_SCALE = 76;
const MAX_DECIMAL_BINARY_BYTES = 32;
const GZIP_INPUT_SLICE_BYTES = 16 * 1024;
const INITIAL_SNAPPY_CAPACITY = 4_096;
const MAX_INITIAL_SNAPPY_CAPACITY = 65_536;
const CHECKPOINT_PAGE_INTERVAL = 16;
const CHECKPOINT_BYTES_INTERVAL = 256 * 1024;
const MAX_CELLS_DEFAULT = 1_000_000;
const DAY_MS = 86_400_000;
const JULIAN_EPOCH_UNIX_DAYS = 2_440_588;

const TYPE_BOOLEAN = 0;
const TYPE_INT32 = 1;
const TYPE_INT64 = 2;
const TYPE_INT96 = 3;
const TYPE_FLOAT = 4;
const TYPE_DOUBLE = 5;
const TYPE_BYTE_ARRAY = 6;
const TYPE_FIXED_LEN_BYTE_ARRAY = 7;

const CODEC_UNCOMPRESSED = 0;
const CODEC_SNAPPY = 1;
const CODEC_GZIP = 2;

const ENCODING_PLAIN = 0;
const ENCODING_PLAIN_DICTIONARY = 2;
const ENCODING_RLE = 3;
const ENCODING_RLE_DICTIONARY = 8;

const PAGE_DATA_V1 = 0;
const PAGE_DICTIONARY = 2;
const PAGE_DATA_V2 = 3;

const CONVERTED_UTF8 = 0;
const CONVERTED_DECIMAL = 5;
const CONVERTED_DATE = 6;
const CONVERTED_TIMESTAMP_MILLIS = 9;
const CONVERTED_TIMESTAMP_MICROS = 10;
const CONVERTED_UINT_8 = 11;
const CONVERTED_UINT_64 = 14;

const utf8Decoder = new TextDecoder('utf-8');
const utf8FatalDecoder = new TextDecoder('utf-8', { fatal: true });

export interface ParquetReadLimits {
  maxRows: number;
  maxColumns: number;
  maxBytes: number;
  maxCells?: number;
}

export interface ParquetTableResult {
  fields: string[];
  rows: Record<string, string>[];
}

interface ThriftReaderState {
  offset: number;
  readonly end: number;
  containers?: number;
}

type ThriftObject = Record<number, unknown>;

function malformed(message = 'The Parquet file is malformed.'): Error {
  return new Error(message);
}

function readVarint(bytes: Uint8Array, state: ThriftReaderState): bigint {
  let result = 0n;
  let shift = 0n;
  for (let count = 0; count < 10; count += 1) {
    if (state.offset >= state.end) throw malformed();
    const byte = bytes[state.offset++]!;
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return result;
    shift += 7n;
  }
  throw malformed();
}

function readVarintNumber(bytes: Uint8Array, state: ThriftReaderState): number {
  const value = Number(readVarint(bytes, state));
  if (!Number.isSafeInteger(value) || value < 0) throw malformed();
  return value;
}

function zigzagToNumber(value: bigint): number {
  const decoded = (value >> 1n) ^ -(value & 1n);
  const num = Number(decoded);
  if (!Number.isSafeInteger(num)) throw malformed();
  return num;
}

function countThriftContainer(state: ThriftReaderState): void {
  state.containers = (state.containers ?? 0) + 1;
  if (state.containers > MAX_THRIFT_CONTAINERS) {
    throw new LyraResourceLimitError('The Parquet metadata contains too many values.');
  }
}

/** A collection element. A boolean takes one byte here; only a struct field keeps it in its type. */
function readThriftElement(bytes: Uint8Array, view: DataView, state: ThriftReaderState, type: number, depth: number): unknown {
  if (type !== 1 && type !== 2) return readThriftValue(bytes, view, state, type, depth);
  if (state.offset >= state.end) throw malformed();
  return bytes[state.offset++] === 1;
}

function readThriftValue(bytes: Uint8Array, view: DataView, state: ThriftReaderState, type: number, depth: number): unknown {
  if (depth > MAX_THRIFT_DEPTH) throw new LyraResourceLimitError('The Parquet metadata is too deeply nested.');
  switch (type) {
    case 1: return true;
    case 2: return false;
    case 3: {
      if (state.offset >= state.end) throw malformed();
      return view.getInt8(state.offset++);
    }
    case 4:
    case 5:
    case 6:
      return zigzagToNumber(readVarint(bytes, state));
    case 7: {
      if (state.offset + 8 > state.end) throw malformed();
      const value = view.getFloat64(state.offset, true);
      state.offset += 8;
      return value;
    }
    case 8: {
      const length = readVarintNumber(bytes, state);
      if (state.offset + length > state.end) throw malformed();
      const slice = bytes.subarray(state.offset, state.offset + length);
      state.offset += length;
      return slice;
    }
    case 9:
    case 10: {
      countThriftContainer(state);
      if (state.offset >= state.end) throw malformed();
      const header = bytes[state.offset++]!;
      const elemType = header & 0x0f;
      let size = header >>> 4;
      if (size === 15) size = readVarintNumber(bytes, state);
      if (size > MAX_THRIFT_COLLECTION) throw new LyraResourceLimitError('The Parquet metadata collection is too large.');
      const list: unknown[] = [];
      for (let i = 0; i < size; i += 1) {
        list.push(readThriftElement(bytes, view, state, elemType, depth + 1));
      }
      return list;
    }
    case 11: {
      countThriftContainer(state);
      const size = readVarintNumber(bytes, state);
      if (size > MAX_THRIFT_COLLECTION) throw new LyraResourceLimitError('The Parquet metadata map is too large.');
      if (size === 0) return {};
      if (state.offset >= state.end) throw malformed();
      const kv = bytes[state.offset++]!;
      const keyType = kv >>> 4;
      const valType = kv & 0x0f;
      for (let i = 0; i < size; i += 1) {
        readThriftElement(bytes, view, state, keyType, depth + 1);
        readThriftElement(bytes, view, state, valType, depth + 1);
      }
      return {};
    }
    case 12:
      return readThriftStruct(bytes, view, state, depth + 1);
    default:
      throw malformed();
  }
}

function readThriftStruct(bytes: Uint8Array, view: DataView, state: ThriftReaderState, depth = 0): ThriftObject {
  if (depth > MAX_THRIFT_DEPTH) throw new LyraResourceLimitError('The Parquet metadata is too deeply nested.');
  countThriftContainer(state);
  const struct: ThriftObject = Object.create(null) as ThriftObject;
  let fieldId = 0;
  while (true) {
    if (state.offset >= state.end) throw malformed();
    const header = bytes[state.offset++]!;
    if (header === 0) return struct;
    const delta = header >>> 4;
    const type = header & 0x0f;
    fieldId = delta === 0 ? zigzagToNumber(readVarint(bytes, state)) : fieldId + delta;
    struct[fieldId] = readThriftValue(bytes, view, state, type, depth);
  }
}

function decompressSnappy(input: Uint8Array, expectedSize: number): Uint8Array {
  const state: ThriftReaderState = { offset: 0, end: input.length };
  const declared = readVarintNumber(input, state);
  if (declared !== expectedSize) throw malformed('Snappy uncompressed size mismatch.');
  const initialCapacity = expectedSize === 0
    ? 0
    : Math.min(expectedSize, Math.max(INITIAL_SNAPPY_CAPACITY, Math.min(input.length * 4, MAX_INITIAL_SNAPPY_CAPACITY)));
  let output = new Uint8Array(initialCapacity);
  let outPos = 0;

  const ensureCapacity = (needed: number): void => {
    if (needed <= output.length) return;
    let next = Math.max(INITIAL_SNAPPY_CAPACITY, output.length);
    while (next < needed) next = Math.min(expectedSize, next * 2);
    const grown = new Uint8Array(next);
    grown.set(output.subarray(0, outPos));
    output = grown;
  };

  while (state.offset < state.end) {
    const tag = input[state.offset++]!;
    const tagType = tag & 0x03;
    if (tagType === 0) {
      let length = (tag >>> 2) + 1;
      if (length > 60) {
        const extraBytes = length - 60;
        if (state.offset + extraBytes > state.end) throw malformed();
        length = 0;
        for (let i = 0; i < extraBytes; i += 1) {
          length |= input[state.offset++]! << (i * 8);
        }
        length = (length >>> 0) + 1;
      }
      if (state.offset + length > state.end || outPos + length > expectedSize) throw malformed();
      ensureCapacity(outPos + length);
      output.set(input.subarray(state.offset, state.offset + length), outPos);
      state.offset += length;
      outPos += length;
    } else {
      let length: number;
      let copyOffset: number;
      if (tagType === 1) {
        if (state.offset >= state.end) throw malformed();
        length = ((tag >>> 2) & 0x07) + 4;
        copyOffset = ((tag & 0xe0) << 3) | input[state.offset++]!;
      } else if (tagType === 2) {
        if (state.offset + 2 > state.end) throw malformed();
        length = (tag >>> 2) + 1;
        copyOffset = input[state.offset]! | (input[state.offset + 1]! << 8);
        state.offset += 2;
      } else {
        if (state.offset + 4 > state.end) throw malformed();
        length = (tag >>> 2) + 1;
        copyOffset = (input[state.offset]!
          | (input[state.offset + 1]! << 8)
          | (input[state.offset + 2]! << 16)
          | (input[state.offset + 3]! << 24)) >>> 0;
        state.offset += 4;
      }
      if (copyOffset === 0 || copyOffset > outPos || outPos + length > expectedSize) throw malformed();
      ensureCapacity(outPos + length);
      let src = outPos - copyOffset;
      for (let i = 0; i < length; i += 1) {
        output[outPos++] = output[src++]!;
      }
    }
  }
  if (outPos !== expectedSize) throw malformed('Truncated Snappy stream.');
  return output;
}

async function decompressGzip(input: Uint8Array, expectedSize: number): Promise<Uint8Array> {
  const stream = new DecompressionStream('gzip');
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  let stopped = false;
  const writePromise = (async () => {
    try {
      for (let offset = 0; offset < input.byteLength && !stopped; offset += GZIP_INPUT_SLICE_BYTES) {
        const end = Math.min(offset + GZIP_INPUT_SLICE_BYTES, input.byteLength);
        await writer.write(input.subarray(offset, end) as Uint8Array<ArrayBuffer>);
      }
      if (!stopped) await writer.close();
    } finally {
      writer.releaseLock();
    }
  })();
  const chunks: Uint8Array[] = [];
  let outPos = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (outPos + value.byteLength > expectedSize) {
        stopped = true;
        await Promise.allSettled([reader.cancel(), writer.abort()]);
        throw new LyraResourceLimitError('Parquet page exceeded declared uncompressed size.');
      }
      chunks.push(value);
      outPos += value.byteLength;
    }
    await writePromise;
  } catch (error) {
    stopped = true;
    void reader.cancel().catch(() => undefined);
    void writer.abort().catch(() => undefined);
    void writePromise.catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  if (outPos !== expectedSize) throw malformed('Truncated gzip Parquet page.');
  if (chunks.length === 0) return new Uint8Array(0);
  if (chunks.length === 1) return chunks[0]!;
  const output = new Uint8Array(outPos);
  let cursor = 0;
  for (const chunk of chunks) {
    output.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return output;
}

async function decompressPage(
  compressed: Uint8Array,
  uncompressedSize: number,
  codec: number,
): Promise<Uint8Array> {
  if (codec === CODEC_UNCOMPRESSED) {
    if (compressed.byteLength !== uncompressedSize) throw malformed();
    return compressed;
  }
  if (codec === CODEC_SNAPPY) return decompressSnappy(compressed, uncompressedSize);
  if (codec === CODEC_GZIP) return decompressGzip(compressed, uncompressedSize);
  throw new Error(`Unsupported Parquet compression codec (${codec}).`);
}

function decodeRleHybrid(
  bytes: Uint8Array,
  start: number,
  end: number,
  bitWidth: number,
  count: number,
): { values: number[]; nextOffset: number } {
  if (bitWidth < 0 || bitWidth > 32) throw malformed();
  const values = new Array<number>(count);
  if (bitWidth === 0) {
    values.fill(0);
    return { values, nextOffset: start };
  }
  const state: ThriftReaderState = { offset: start, end };
  const byteWidth = Math.ceil(bitWidth / 8);
  const mask = bitWidth === 32 ? 0xffffffff : ((1 << bitWidth) - 1);
  let produced = 0;
  while (produced < count) {
    const header = readVarintNumber(bytes, state);
    if ((header & 1) === 0) {
      const runLength = header >>> 1;
      if (runLength === 0 || state.offset + byteWidth > end) throw malformed();
      let value = 0;
      for (let i = 0; i < byteWidth; i += 1) {
        value |= bytes[state.offset++]! << (i * 8);
      }
      value >>>= 0;
      const take = Math.min(runLength, count - produced);
      for (let i = 0; i < take; i += 1) values[produced++] = value;
    } else {
      const groups = header >>> 1;
      const totalPacked = groups * 8;
      const bytesNeeded = groups * bitWidth;
      if (groups === 0 || state.offset + bytesNeeded > end) throw malformed();
      let bitPos = 0;
      const runStart = state.offset;
      const take = Math.min(totalPacked, count - produced);
      for (let i = 0; i < take; i += 1) {
        let value = 0;
        let bitsRead = 0;
        while (bitsRead < bitWidth) {
          const byteIndex = runStart + (bitPos >>> 3);
          const bitOffset = bitPos & 7;
          const avail = Math.min(8 - bitOffset, bitWidth - bitsRead);
          const chunk = (bytes[byteIndex]! >>> bitOffset) & ((1 << avail) - 1);
          value |= chunk << bitsRead;
          bitPos += avail;
          bitsRead += avail;
        }
        values[produced++] = (value & mask) >>> 0;
      }
      state.offset = runStart + bytesNeeded;
    }
  }
  return { values, nextOffset: state.offset };
}

interface LeafColumn {
  name: string;
  type: number;
  typeLength: number;
  maxDefLevel: number;
  convertedType?: number;
  scale?: number;
  logicalKind?: 'string' | 'date' | 'timestamp' | 'decimal' | 'uuid';
  timestampUnit?: 'millis' | 'micros' | 'nanos';
  /** Stored bits above the largest signed number mean a larger number, not a negative one. */
  unsigned?: boolean;
}

interface TextByteBudget {
  used: number;
  readonly max: number;
}

function chargeTextBudget(budget: TextByteBudget, text: string): string {
  budget.used += utf8ByteLength(text);
  if (budget.used > budget.max) throw new LyraResourceLimitError();
  return text;
}

function formatScaledDecimal(unscaled: bigint, scale: number): string {
  if (!Number.isSafeInteger(scale) || scale < 0) throw malformed('Invalid Parquet decimal scale.');
  if (scale > MAX_DECIMAL_SCALE) throw new LyraResourceLimitError('The Parquet decimal scale exceeds limits.');
  if (scale === 0) return unscaled.toString();
  const negative = unscaled < 0n;
  const digits = (negative ? -unscaled : unscaled).toString().padStart(scale + 1, '0');
  const split = digits.length - scale;
  return `${negative ? '-' : ''}${digits.slice(0, split)}.${digits.slice(split)}`;
}

function bytesToBigIntSigned(slice: Uint8Array): bigint {
  let value = 0n;
  for (const byte of slice) value = (value << 8n) | BigInt(byte);
  if (slice.length > 0 && (slice[0]! & 0x80) !== 0) {
    value -= 1n << BigInt(slice.length * 8);
  }
  return value;
}

function bytesToHex(slice: Uint8Array): string {
  let out = '';
  for (const byte of slice) out += byte.toString(16).padStart(2, '0');
  return out;
}

function formatUuid(slice: Uint8Array): string {
  const hex = bytesToHex(slice);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function formatTimestampMs(ms: number): string {
  const date = new Date(ms);
  return Number.isFinite(date.getTime()) ? date.toISOString() : '';
}

function formatBinaryCell(slice: Uint8Array, col: LeafColumn): string {
  if (col.logicalKind === 'uuid' && slice.length === 16) return formatUuid(slice);
  if (col.logicalKind === 'decimal' || col.convertedType === CONVERTED_DECIMAL) {
    if (slice.length > MAX_DECIMAL_BINARY_BYTES) {
      throw new LyraResourceLimitError('The Parquet decimal value exceeds precision limits.');
    }
    return formatScaledDecimal(bytesToBigIntSigned(slice), col.scale ?? 0);
  }
  if (col.logicalKind === 'string' || col.convertedType === CONVERTED_UTF8) {
    return utf8Decoder.decode(slice);
  }
  try {
    return utf8FatalDecoder.decode(slice);
  } catch {
    return bytesToHex(slice);
  }
}

function formatInt32Cell(value: number, col: LeafColumn): string {
  if (col.logicalKind === 'date' || col.convertedType === CONVERTED_DATE) {
    const iso = formatTimestampMs(value * DAY_MS);
    return iso ? iso.slice(0, iso.indexOf('T')) : String(value);
  }
  if (col.logicalKind === 'decimal' || col.convertedType === CONVERTED_DECIMAL) {
    return formatScaledDecimal(BigInt(value), col.scale ?? 0);
  }
  return String(col.unsigned ? value >>> 0 : value);
}

/** Rounds down, so that a time before 1970 stays before it. */
function floorDivide(value: bigint, by: bigint): number {
  return Number(value >= 0n ? value / by : (value - by + 1n) / by);
}

function formatInt64Cell(value: bigint, col: LeafColumn): string {
  if (col.logicalKind === 'timestamp') {
    const ms = col.timestampUnit === 'nanos'
      ? floorDivide(value, 1_000_000n)
      : col.timestampUnit === 'micros'
        ? floorDivide(value, 1_000n)
        : Number(value);
    return formatTimestampMs(ms);
  }
  if (col.convertedType === CONVERTED_TIMESTAMP_MILLIS) return formatTimestampMs(Number(value));
  if (col.convertedType === CONVERTED_TIMESTAMP_MICROS) return formatTimestampMs(floorDivide(value, 1_000n));
  if (col.logicalKind === 'decimal' || col.convertedType === CONVERTED_DECIMAL) {
    return formatScaledDecimal(value, col.scale ?? 0);
  }
  return (col.unsigned ? BigInt.asUintN(64, value) : value).toString();
}

function decodePlainValues(
  bytes: Uint8Array,
  start: number,
  end: number,
  count: number,
  col: LeafColumn,
  budget: TextByteBudget,
): string[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const result = new Array<string>(count);
  let offset = start;
  switch (col.type) {
    case TYPE_BOOLEAN: {
      const neededBytes = Math.ceil(count / 8);
      if (offset + neededBytes > end) throw malformed();
      for (let i = 0; i < count; i += 1) {
        const bit = (bytes[offset + (i >>> 3)]! >>> (i & 7)) & 1;
        result[i] = chargeTextBudget(budget, bit ? 'true' : 'false');
      }
      return result;
    }
    case TYPE_INT32: {
      if (offset + count * 4 > end) throw malformed();
      for (let i = 0; i < count; i += 1) {
        result[i] = chargeTextBudget(budget, formatInt32Cell(view.getInt32(offset, true), col));
        offset += 4;
      }
      return result;
    }
    case TYPE_INT64: {
      if (offset + count * 8 > end) throw malformed();
      for (let i = 0; i < count; i += 1) {
        result[i] = chargeTextBudget(budget, formatInt64Cell(view.getBigInt64(offset, true), col));
        offset += 8;
      }
      return result;
    }
    case TYPE_INT96: {
      if (offset + count * 12 > end) throw malformed();
      for (let i = 0; i < count; i += 1) {
        const nanos = view.getBigUint64(offset, true);
        const julianDay = view.getUint32(offset + 8, true);
        const unixDays = julianDay - JULIAN_EPOCH_UNIX_DAYS;
        const ms = unixDays * DAY_MS + Number(nanos / 1_000_000n);
        result[i] = chargeTextBudget(budget, formatTimestampMs(ms));
        offset += 12;
      }
      return result;
    }
    case TYPE_FLOAT: {
      if (offset + count * 4 > end) throw malformed();
      for (let i = 0; i < count; i += 1) {
        const value = view.getFloat32(offset, true);
        result[i] = chargeTextBudget(budget, Number.isFinite(value) ? String(value) : '');
        offset += 4;
      }
      return result;
    }
    case TYPE_DOUBLE: {
      if (offset + count * 8 > end) throw malformed();
      for (let i = 0; i < count; i += 1) {
        const value = view.getFloat64(offset, true);
        result[i] = chargeTextBudget(budget, Number.isFinite(value) ? String(value) : '');
        offset += 8;
      }
      return result;
    }
    case TYPE_BYTE_ARRAY: {
      for (let i = 0; i < count; i += 1) {
        if (offset + 4 > end) throw malformed();
        const len = view.getUint32(offset, true);
        offset += 4;
        if (offset + len > end) throw malformed();
        result[i] = chargeTextBudget(budget, formatBinaryCell(bytes.subarray(offset, offset + len), col));
        offset += len;
      }
      return result;
    }
    case TYPE_FIXED_LEN_BYTE_ARRAY: {
      const len = col.typeLength;
      if (len <= 0 || offset + count * len > end) throw malformed();
      for (let i = 0; i < count; i += 1) {
        result[i] = chargeTextBudget(budget, formatBinaryCell(bytes.subarray(offset, offset + len), col));
        offset += len;
      }
      return result;
    }
    default:
      throw malformed();
  }
}

function parseLogicalType(logical: ThriftObject | undefined): Pick<LeafColumn, 'logicalKind' | 'scale' | 'timestampUnit' | 'unsigned'> {
  if (!logical) return {};
  if (logical[1] !== undefined) return { logicalKind: 'string' };
  if (logical[5] !== undefined) {
    const dec = logical[5] as ThriftObject;
    return { logicalKind: 'decimal', scale: typeof dec[1] === 'number' ? dec[1] : 0 };
  }
  if (logical[6] !== undefined) return { logicalKind: 'date' };
  if (logical[8] !== undefined) {
    const ts = logical[8] as ThriftObject;
    const unit = ts[2] as ThriftObject | undefined;
    const timestampUnit = unit?.[3] !== undefined ? 'nanos' : unit?.[2] !== undefined ? 'micros' : 'millis';
    return { logicalKind: 'timestamp', timestampUnit };
  }
  if (logical[10] !== undefined) return { unsigned: (logical[10] as ThriftObject)[2] === false };
  if (logical[14] !== undefined) return { logicalKind: 'uuid' };
  return {};
}

function extractLeafColumns(schemaElements: unknown[], maxColumns: number): LeafColumn[] {
  if (schemaElements.length === 0) throw malformed();
  const root = schemaElements[0] as ThriftObject;
  const rootChildren = typeof root[5] === 'number' ? root[5] : 0;
  if (rootChildren < 0) throw malformed();
  const columns: LeafColumn[] = [];
  const usedNames = new Set<string>();
  let index = 1;

  interface SchemaFrame {
    remaining: number;
    readonly prefix: string;
    readonly parentDefLevel: number;
    readonly depth: number;
  }

  const stack: SchemaFrame[] = [{ remaining: rootChildren, prefix: '', parentDefLevel: 0, depth: 0 }];
  while (stack.length > 0) {
    const frame = stack[stack.length - 1]!;
    if (frame.remaining <= 0) {
      stack.pop();
      continue;
    }
    frame.remaining -= 1;
    if (index >= schemaElements.length) throw malformed();
    const element = schemaElements[index++] as ThriftObject;
    const rawName = element[4];
    if (!(rawName instanceof Uint8Array)) throw malformed();
    const segment = utf8Decoder.decode(rawName);
    const rep = typeof element[3] === 'number' ? element[3] : 0;
    if (rep === 2) {
      throw new Error('Repeated/nested Parquet list columns are not supported.');
    }
    const defLevel = frame.parentDefLevel + (rep === 1 ? 1 : 0);
    const numChildren = typeof element[5] === 'number' ? element[5] : 0;
    if (numChildren < 0) throw malformed();
    const fullName = frame.prefix ? `${frame.prefix}.${segment}` : segment;
    if (numChildren > 0) {
      const nextDepth = frame.depth + 1;
      if (nextDepth > MAX_SCHEMA_DEPTH) {
        throw new LyraResourceLimitError('The Parquet schema is nested too deeply.');
      }
      stack.push({ remaining: numChildren, prefix: fullName, parentDefLevel: defLevel, depth: nextDepth });
    } else {
      if (columns.length >= maxColumns) {
        throw new LyraResourceLimitError('The table contains too many columns.');
      }
      const type = element[1];
      if (typeof type !== 'number') throw malformed();
      let name = fullName;
      if (usedNames.has(name)) {
        let suffix = 2;
        while (usedNames.has(`${fullName}_${suffix}`)) suffix += 1;
        name = `${fullName}_${suffix}`;
      }
      usedNames.add(name);
      const logical = parseLogicalType(element[10] as ThriftObject | undefined);
      const convertedType = typeof element[6] === 'number' ? element[6] : undefined;
      const scale = logical.scale ?? (typeof element[7] === 'number' ? element[7] : undefined);
      if (scale !== undefined && (logical.logicalKind === 'decimal' || convertedType === CONVERTED_DECIMAL)) {
        if (!Number.isSafeInteger(scale) || scale < 0) throw malformed('Invalid Parquet decimal scale.');
        if (scale > MAX_DECIMAL_SCALE) throw new LyraResourceLimitError('The Parquet decimal scale exceeds limits.');
      }
      columns.push({
        name,
        type,
        typeLength: typeof element[2] === 'number' ? element[2] : 0,
        maxDefLevel: defLevel,
        convertedType,
        scale,
        unsigned: logical.unsigned ?? (convertedType !== undefined && convertedType >= CONVERTED_UINT_8 && convertedType <= CONVERTED_UINT_64),
        logicalKind: logical.logicalKind,
        timestampUnit: logical.timestampUnit,
      });
    }
  }

  return columns;
}

/**
 * Parses an Apache Parquet binary buffer into a bounded flat table without external peers.
 * Supports `UNCOMPRESSED`, `SNAPPY`, and `GZIP` codecs, DataPage V1/V2, `PLAIN`, `RLE`, and
 * dictionary encodings, and enforces row, column, cell, and byte ceilings before materialization.
 */
export async function parseParquetBuffer(
  buffer: ArrayBuffer,
  limits: ParquetReadLimits,
  checkpoint?: () => Promise<void>,
): Promise<ParquetTableResult> {
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < 12 || !hasParquetMagic(bytes) || !hasParquetMagic(bytes.subarray(bytes.byteLength - 4))) {
    throw malformed('The file is not a valid Parquet dataset.');
  }
  const view = new DataView(buffer);
  const footerLength = view.getUint32(bytes.byteLength - 8, true);
  if (footerLength === 0 || footerLength > MAX_PARQUET_FOOTER_BYTES || 4 + footerLength + 8 > bytes.byteLength) {
    throw footerLength > MAX_PARQUET_FOOTER_BYTES
      ? new LyraResourceLimitError('The Parquet metadata footer exceeds size limits.')
      : malformed();
  }
  const footerStart = bytes.byteLength - 8 - footerLength;
  const footer = readThriftStruct(bytes, view, { offset: footerStart, end: bytes.byteLength - 8 });
  const schemaElements = footer[2];
  const declaredRows = footer[3];
  const rowGroups = footer[4];
  if (!Array.isArray(schemaElements) || typeof declaredRows !== 'number' || declaredRows < 0 || !Array.isArray(rowGroups)) {
    throw malformed();
  }
  if (rowGroups.length > MAX_PARQUET_ROW_GROUPS) {
    throw new LyraResourceLimitError('The Parquet file contains too many row groups.');
  }
  const columns = extractLeafColumns(schemaElements, limits.maxColumns);
  const maxCells = limits.maxCells ?? MAX_CELLS_DEFAULT;
  if (declaredRows > limits.maxRows) throw new LyraResourceLimitError('The table contains too many rows.');
  if ((declaredRows + 1) * columns.length > maxCells) {
    throw new LyraResourceLimitError('The table contains too many cells.');
  }

  const textBudget: TextByteBudget = { used: 0, max: limits.maxBytes };
  const fields = columns.map((col) => chargeTextBudget(textBudget, col.name));

  if (declaredRows === 0 || columns.length === 0) {
    return { fields, rows: [] };
  }

  const maxUncompressedTotal = Math.max(100 * 1024 * 1024, limits.maxBytes * 4);
  let totalUncompressedSeen = 0;
  let pagesSinceCheckpoint = 0;
  let bytesSinceCheckpoint = 0;
  const rows: Record<string, string>[] = new Array<Record<string, string>>(declaredRows);
  for (let i = 0; i < declaredRows; i += 1) {
    rows[i] = Object.create(null) as Record<string, string>;
  }

  let rowBase = 0;
  for (let groupIndex = 0; groupIndex < rowGroups.length; groupIndex += 1) {
    if (groupIndex > 0 && checkpoint) {
      pagesSinceCheckpoint = 0;
      bytesSinceCheckpoint = 0;
      await checkpoint();
    }
    const group = rowGroups[groupIndex] as ThriftObject;
    const chunkList = group[1];
    const groupRows = group[3];
    if (!Array.isArray(chunkList) || typeof groupRows !== 'number' || groupRows < 0) throw malformed();
    if (rowBase + groupRows > declaredRows) throw malformed();
    if (groupRows === 0) continue;
    if (chunkList.length !== columns.length) throw malformed();

    for (let colIndex = 0; colIndex < columns.length; colIndex += 1) {
      const col = columns[colIndex]!;
      const chunk = chunkList[colIndex] as ThriftObject;
      const meta = chunk[3] as ThriftObject | undefined;
      if (!meta) throw malformed();
      const codec = typeof meta[4] === 'number' ? meta[4] : CODEC_UNCOMPRESSED;
      const dataOffset = typeof meta[9] === 'number' ? meta[9] : -1;
      const dictOffset = typeof meta[11] === 'number' ? meta[11] : -1;
      const totalCompressed = typeof meta[7] === 'number' ? meta[7] : -1;
      const startOffset = dictOffset >= 4 && dictOffset < dataOffset ? dictOffset : dataOffset;
      if (startOffset < 4 || totalCompressed <= 0 || startOffset + totalCompressed > footerStart) {
        throw malformed();
      }
      const chunkEnd = startOffset + totalCompressed;
      const state: ThriftReaderState = { offset: startOffset, end: chunkEnd };
      let dictionary: string[] | null = null;
      let valuesRead = 0;
      let pageCount = 0;

      while (valuesRead < groupRows && state.offset < chunkEnd) {
        pageCount += 1;
        if (pageCount > MAX_PARQUET_PAGES_PER_COLUMN) {
          throw new LyraResourceLimitError('The Parquet column contains too many pages.');
        }
        if (checkpoint && (pagesSinceCheckpoint >= CHECKPOINT_PAGE_INTERVAL || bytesSinceCheckpoint >= CHECKPOINT_BYTES_INTERVAL)) {
          pagesSinceCheckpoint = 0;
          bytesSinceCheckpoint = 0;
          await checkpoint();
        }
        const pageHeader = readThriftStruct(bytes, view, state);
        const pageType = pageHeader[1];
        const uncompressedSize = pageHeader[2];
        const compressedSize = pageHeader[3];
        if (
          typeof pageType !== 'number'
          || typeof uncompressedSize !== 'number'
          || typeof compressedSize !== 'number'
          || uncompressedSize < 0
          || compressedSize < 0
          || state.offset + compressedSize > chunkEnd
        ) {
          throw malformed();
        }
        const pageSlice = bytes.subarray(state.offset, state.offset + compressedSize);
        state.offset += compressedSize;
        totalUncompressedSeen += uncompressedSize;
        if (totalUncompressedSeen > maxUncompressedTotal) {
          throw new LyraResourceLimitError('The expanded Parquet dataset exceeds size limits.');
        }
        pagesSinceCheckpoint += 1;
        bytesSinceCheckpoint += uncompressedSize;

        if (pageType === PAGE_DICTIONARY) {
          const header = pageHeader[7] as ThriftObject | undefined;
          const dictCount = typeof header?.[1] === 'number' ? header[1] : -1;
          if (dictCount < 0 || dictCount > maxCells) throw malformed();
          const payload = await decompressPage(pageSlice, uncompressedSize, codec);
          const dictBudget: TextByteBudget = { used: 0, max: limits.maxBytes };
          dictionary = decodePlainValues(payload, 0, payload.length, dictCount, col, dictBudget);
          continue;
        }

        if (pageType !== PAGE_DATA_V1 && pageType !== PAGE_DATA_V2) continue;

        let numValues: number;
        let encoding: number;
        let defLevels: number[] | null = null;
        let valueBytes: Uint8Array;
        let valueOffset = 0;

        if (pageType === PAGE_DATA_V1) {
          const header = pageHeader[5] as ThriftObject | undefined;
          numValues = typeof header?.[1] === 'number' ? header[1] : -1;
          encoding = typeof header?.[2] === 'number' ? header[2] : -1;
          if (numValues < 0 || valuesRead + numValues > groupRows) throw malformed();
          valueBytes = await decompressPage(pageSlice, uncompressedSize, codec);
          if (col.maxDefLevel > 0) {
            if (valueOffset + 4 > valueBytes.length) throw malformed();
            const defByteLen = new DataView(valueBytes.buffer, valueBytes.byteOffset, valueBytes.byteLength).getUint32(valueOffset, true);
            valueOffset += 4;
            if (valueOffset + defByteLen > valueBytes.length) throw malformed();
            const bitWidth = 32 - Math.clz32(col.maxDefLevel);
            defLevels = decodeRleHybrid(valueBytes, valueOffset, valueOffset + defByteLen, bitWidth, numValues).values;
            valueOffset += defByteLen;
          }
        } else {
          const header = pageHeader[8] as ThriftObject | undefined;
          numValues = typeof header?.[1] === 'number' ? header[1] : -1;
          encoding = typeof header?.[4] === 'number' ? header[4] : -1;
          const defByteLen = typeof header?.[5] === 'number' ? header[5] : 0;
          const repByteLen = typeof header?.[6] === 'number' ? header[6] : 0;
          const isCompressed = header?.[7] !== false;
          if (numValues < 0 || valuesRead + numValues > groupRows || defByteLen < 0 || repByteLen < 0) throw malformed();
          const levelsLen = repByteLen + defByteLen;
          if (levelsLen > pageSlice.length || levelsLen > uncompressedSize) throw malformed();
          if (col.maxDefLevel > 0) {
            const bitWidth = 32 - Math.clz32(col.maxDefLevel);
            defLevels = decodeRleHybrid(pageSlice, repByteLen, levelsLen, bitWidth, numValues).values;
          }
          const rawValues = pageSlice.subarray(levelsLen);
          const expectedValueBytes = uncompressedSize - levelsLen;
          valueBytes = isCompressed
            ? await decompressPage(rawValues, expectedValueBytes, codec)
            : rawValues;
          if (!isCompressed && rawValues.byteLength !== expectedValueBytes) throw malformed();
        }

        let presentCount = numValues;
        if (defLevels) {
          presentCount = 0;
          for (let i = 0; i < numValues; i += 1) {
            if (defLevels[i] === col.maxDefLevel) presentCount += 1;
          }
        }

        let decodedValues: string[];
        let chargedDuringDecode = false;
        if (presentCount === 0) {
          decodedValues = [];
        } else if (encoding === ENCODING_PLAIN) {
          decodedValues = decodePlainValues(valueBytes, valueOffset, valueBytes.length, presentCount, col, textBudget);
          chargedDuringDecode = true;
        } else if (encoding === ENCODING_PLAIN_DICTIONARY || encoding === ENCODING_RLE_DICTIONARY) {
          if (!dictionary || valueOffset >= valueBytes.length) throw malformed();
          const bitWidth = valueBytes[valueOffset++]!;
          const indices = decodeRleHybrid(valueBytes, valueOffset, valueBytes.length, bitWidth, presentCount).values;
          decodedValues = new Array<string>(presentCount);
          for (let i = 0; i < presentCount; i += 1) {
            const entry = dictionary[indices[i]!];
            if (entry === undefined) throw malformed();
            decodedValues[i] = chargeTextBudget(textBudget, entry);
          }
          chargedDuringDecode = true;
        } else if (encoding === ENCODING_RLE && col.type === TYPE_BOOLEAN) {
          // Both page versions put the run length first; a V2 page from a writer that omits it is still read.
          const prefixed = pageType === PAGE_DATA_V1 || (valueBytes.length >= valueOffset + 4
            && new DataView(valueBytes.buffer, valueBytes.byteOffset, valueBytes.byteLength).getUint32(valueOffset, true)
              === valueBytes.length - valueOffset - 4);
          const rleStart = prefixed ? valueOffset + 4 : valueOffset;
          if (rleStart > valueBytes.length) throw malformed();
          const bits = decodeRleHybrid(valueBytes, rleStart, valueBytes.length, 1, presentCount).values;
          decodedValues = new Array<string>(presentCount);
          for (let i = 0; i < presentCount; i += 1) {
            decodedValues[i] = chargeTextBudget(textBudget, bits[i] ? 'true' : 'false');
          }
          chargedDuringDecode = true;
        } else {
          throw new Error(`Unsupported Parquet encoding (${encoding}).`);
        }

        const fieldName = col.name;
        let presentIndex = 0;
        for (let i = 0; i < numValues; i += 1) {
          const isPresent = !defLevels || defLevels[i] === col.maxDefLevel;
          const text = isPresent ? decodedValues[presentIndex++]! : '';
          if (!chargedDuringDecode) chargeTextBudget(textBudget, text);
          rows[rowBase + valuesRead + i]![fieldName] = text;
        }
        valuesRead += numValues;
      }
      if (valuesRead !== groupRows) throw malformed();
    }
    rowBase += groupRows;
  }
  if (rowBase !== declaredRows) throw malformed();

  return { fields, rows };
}
