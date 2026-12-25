import { updateCrc32 } from './crc32.js';
import { isAbortError, LyraResourceLimitError } from './resource-loader.js';
import {
  parseZipStructure,
  ZIP_COMPRESSION_DEFLATE,
  ZIP_COMPRESSION_STORE,
  zipEntryLookupNames,
  ZipStructureError,
  type ParsedZipRecord,
  type ParsedZipStructure,
} from './zip-resource-guard-parser.js';

export { zipEntryLookupNames };

// Bounded input views cap what one decoder step can expand.
const INFLATE_INPUT_SLICE_BYTES = 16 * 1024;
const STORED_YIELD_BYTES = 4 * 1024 * 1024;
const STORED_YIELD_ENTRIES = 250;
const XML_TAG_OPEN = 0x3c;

function yieldStoreSlice(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

export interface ZipEntryInfo {
  name: string;
  compressedBytes: number;
  uncompressedBytes: number;
}

/** Pre-validated ZIP entry metadata used to avoid re-parsing central and local headers. */
export interface VerifiedZipEntry extends ZipEntryInfo {
  compression: number;
  crc: number;
  localOffset: number;
  dataOffset: number;
}

export interface ZipEntryInspector {
  write(chunk: Uint8Array): void;
  close(): void;
}

export interface ZipArchiveGuardOptions {
  description: string;
  maxEntries: number;
  maxUncompressedBytes: number;
  maxEntryBytes?: number;
  verifyCrc?: boolean;
  allowNonZip?: boolean;
  signal?: AbortSignal;
  /**
   * Accept bytes before the first entry, between entries and before the central directory, and
   * local flags that differ from the central record. Only for a listing that hands no entry to a
   * peer (such a gap is where a signed Android or Java archive keeps its signing block). Document
   * formats keep the default strict layout, which every peer, sequential or directory-based, reads
   * alike: the first entry at byte zero, each entry and its data descriptor followed directly by the
   * next, and the last one by the central directory.
   */
  permissiveLayout?: boolean;
  /** Skip inflating entries without an inspector on follow-up passes after pass 1 verified the archive. */
  inspectOnlySelected?: boolean;
  /** Pre-validated entry table that skips re-parsing central and local ZIP headers. */
  verifiedEntries?: readonly VerifiedZipEntry[];
  createInspector?: (entry: ZipEntryInfo) => ZipEntryInspector | undefined;
}

/** Immutable central-directory entry metadata safe to expose without an archive peer. */
interface ZipArchiveEntryMetadata extends ZipEntryInfo {
  readonly dir: boolean;
}

/** Immutable, bounded archive listing produced by the owned ZIP parser. */
export interface ZipArchiveMetadata {
  readonly entries: readonly ZipArchiveEntryMetadata[];
  readonly totalUncompressedBytes: number;
}

export interface XmlComplexityLimits {
  includeEntry: (name: string) => boolean;
  maxNodes: number;
  maxRows?: number;
  maxCells?: number;
  /** Reject any UTF-16/UTF-32 BOM or NUL byte unconditionally on inspected entries. */
  rejectNonUtf8?: boolean;
  /**
   * Entries that normally hold binary data, where UTF-16 text or a NUL is no sign of hidden markup.
   * Each `<` byte counts toward `maxNodes` instead, an upper bound for the elements a peer could
   * parse there in any encoding.
   */
  isBinaryEntry?: (name: string) => boolean;
}

function abortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError');
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

function isElementNameStart(byte: number): boolean {
  return (byte >= 0x61 && byte <= 0x7a)
    || (byte >= 0x41 && byte <= 0x5a)
    || byte === 0x5f
    || byte === 0x3a
    || byte >= 0x80;
}

function isElementNameByte(byte: number): boolean {
  return isElementNameStart(byte) || (byte >= 0x30 && byte <= 0x39) || byte === 0x2d || byte === 0x2e;
}

/** Scanner position: in text, just after `<`, or inside an element name. */
type TagScanState = 'text' | 'open' | 'name';

type XmlEncodingMode =
  | 'pending'
  | 'bom-utf16le'
  | 'bom-utf16be'
  | 'bom-utf32le'
  | 'bom-utf32be'
  | 'bomless-utf16le'
  | 'bomless-utf16be'
  | 'bomless-utf32le'
  | 'bomless-utf32be'
  | 'done';

function isXmlWhitespaceByte(byte: number): boolean {
  return byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d;
}

/** Rejects UTF-16/UTF-32 XML encodings (and, under strict mode, any NUL byte or UTF-16 BOM)
 *  across arbitrary chunk boundaries before the byte-oriented tag scanner can under-count them. */
function createXmlEncodingGuard(rejectNonUtf8: boolean): ZipEntryInspector {
  const failEncoding = (): never => {
    throw new LyraResourceLimitError('UTF-16, UTF-32, and NUL-bearing XML parts are not supported.');
  };
  if (rejectNonUtf8) {
    const prefix: number[] = [];
    return {
      write(chunk) {
        for (let index = 0; prefix.length < 2 && index < chunk.length; index++) {
          prefix.push(chunk[index]!);
          if (prefix.length === 2 && (
            (prefix[0] === 0xff && prefix[1] === 0xfe)
            || (prefix[0] === 0xfe && prefix[1] === 0xff)
          )) {
            failEncoding();
          }
        }
        if (chunk.includes(0)) failEncoding();
      },
      close() {},
    };
  }
  let mode: XmlEncodingMode = 'pending';
  let buffer: number[] = [];
  const feedByte = (byte: number): void => {
    if (mode === 'pending') {
      buffer.push(byte);
      if (buffer.length === 2) {
        const b0 = buffer[0]!;
        const b1 = buffer[1]!;
        if (b0 === 0xfe && b1 === 0xff) { mode = 'bom-utf16be'; buffer.length = 0; return; }
        if ((b0 === 0xff && b1 === 0xfe) || (b0 === 0x00 && b1 === 0x00)) return;
        if ((isXmlWhitespaceByte(b0) || b0 === XML_TAG_OPEN) && b1 === 0x00) return;
        if (b0 === 0x00 && b1 === XML_TAG_OPEN) failEncoding();
        if (b0 === 0x00 && isXmlWhitespaceByte(b1)) { mode = 'bomless-utf16be'; buffer.length = 0; return; }
        mode = 'done';
        buffer.length = 0;
        return;
      }
      if (buffer.length === 3 && buffer[0] === 0xff && buffer[1] === 0xfe && buffer[2] !== 0x00) {
        mode = 'bom-utf16le';
        buffer = [buffer[2]!];
        return;
      }
      if (buffer.length === 4) {
        const [b0, b1, b2, b3] = buffer as [number, number, number, number];
        buffer.length = 0;
        if (b0 === 0xff && b1 === 0xfe) {
          if (b2 === 0x00 && b3 === 0x00) { mode = 'bom-utf32le'; return; }
          mode = 'bom-utf16le';
          if (b2 === XML_TAG_OPEN && b3 === 0x00) failEncoding();
          return;
        }
        if (b0 === 0x00 && b1 === 0x00) {
          if (b2 === 0xfe && b3 === 0xff) { mode = 'bom-utf32be'; return; }
          if (b2 === 0x00 && b3 === XML_TAG_OPEN) failEncoding();
          mode = b2 === 0x00 && isXmlWhitespaceByte(b3) ? 'bomless-utf32be' : 'done';
          return;
        }
        if (b2 === 0x00 && b3 === 0x00) {
          if (b0 === XML_TAG_OPEN) failEncoding();
          mode = 'bomless-utf32le';
          return;
        }
        if (b0 === XML_TAG_OPEN) failEncoding();
        if (b2 === XML_TAG_OPEN && b3 === 0x00) failEncoding();
        mode = isXmlWhitespaceByte(b2) && b3 === 0x00 ? 'bomless-utf16le' : 'done';
      }
      return;
    }
    buffer.push(byte);
    if (mode === 'bom-utf16le' || mode === 'bom-utf16be') {
      if (buffer.length < 2) return;
      const isOpen = mode === 'bom-utf16le'
        ? buffer[0] === XML_TAG_OPEN && buffer[1] === 0x00
        : buffer[0] === 0x00 && buffer[1] === XML_TAG_OPEN;
      buffer.length = 0;
      if (isOpen) failEncoding();
      return;
    }
    if (mode === 'bom-utf32le' || mode === 'bom-utf32be') {
      if (buffer.length < 4) return;
      const isOpen = mode === 'bom-utf32le'
        ? buffer[0] === XML_TAG_OPEN && buffer[1] === 0x00 && buffer[2] === 0x00 && buffer[3] === 0x00
        : buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x00 && buffer[3] === XML_TAG_OPEN;
      buffer.length = 0;
      if (isOpen) failEncoding();
      return;
    }
    if (mode === 'bomless-utf16le' || mode === 'bomless-utf16be') {
      if (buffer.length < 2) return;
      const charByte = mode === 'bomless-utf16le' ? buffer[0]! : buffer[1]!;
      const zeroByte = mode === 'bomless-utf16le' ? buffer[1]! : buffer[0]!;
      buffer.length = 0;
      if (zeroByte === 0x00 && charByte === XML_TAG_OPEN) failEncoding();
      if (!(zeroByte === 0x00 && isXmlWhitespaceByte(charByte))) mode = 'done';
      return;
    }
    if (mode === 'bomless-utf32le' || mode === 'bomless-utf32be') {
      if (buffer.length < 4) return;
      const isZeroPad = mode === 'bomless-utf32le'
        ? buffer[1] === 0x00 && buffer[2] === 0x00 && buffer[3] === 0x00
        : buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x00;
      const charByte = mode === 'bomless-utf32le' ? buffer[0]! : buffer[3]!;
      buffer.length = 0;
      if (isZeroPad && charByte === XML_TAG_OPEN) failEncoding();
      if (!(isZeroPad && isXmlWhitespaceByte(charByte))) mode = 'done';
    }
  };
  const isDone = (): boolean => mode === 'done';
  return {
    write(chunk) {
      if (isDone()) return;
      for (let index = 0; index < chunk.length; index++) {
        feedByte(chunk[index]!);
        if (isDone()) return;
      }
    },
    close() {
      if (mode === 'pending' && buffer.length === 2 && buffer[0] === XML_TAG_OPEN && buffer[1] === 0x00) {
        failEncoding();
      }
    },
  };
}

/**
 * Creates per-entry streaming XML inspectors backed by one archive-wide complexity budget.
 * Every `<` + name-start byte counts as an element: an upper bound for every peer's parser.
 */
export function createXmlComplexityInspectorFactory(
  limits: XmlComplexityLimits,
): (entry: ZipEntryInfo) => ZipEntryInspector | undefined {
  let nodes = 0;
  let rows = 0;
  let cells = 0;

  const fail = (): never => {
    throw new LyraResourceLimitError('The expanded archive contains too many document nodes.');
  };

  return (entry) => {
    if (!zipEntryLookupNames(entry.name).some((name) => limits.includeEntry(name))) return undefined;
    const binary = limits.isBinaryEntry !== undefined
      && zipEntryLookupNames(entry.name).every((name) => limits.isBinaryEntry!(name));
    const encodingGuard = binary ? undefined : createXmlEncodingGuard(limits.rejectNonUtf8 === true);
    let state: TagScanState = 'text';
    // Local-name length and last three lower-cased bytes, to spot `row` and `c`.
    let localLength = 0;
    let localTail = 0;

    const startElement = (byte: number): void => {
      nodes++;
      if (nodes > limits.maxNodes) fail();
      state = 'name';
      localLength = 0;
      localTail = 0;
      continueName(byte);
    };

    const continueName = (byte: number): void => {
      if (byte === 0x3a) {
        localLength = 0;
        localTail = 0;
        return;
      }
      localLength++;
      localTail = ((localTail << 8) | (byte >= 0x41 && byte <= 0x5a ? byte | 0x20 : byte)) & 0xffffff;
    };

    const finishName = (): void => {
      state = 'text';
      if (localLength === 3 && localTail === 0x726f77) rows++;
      else if (localLength === 1 && localTail === 0x63) cells++;
      else return;
      if (
        (limits.maxRows !== undefined && rows > limits.maxRows)
        || (limits.maxCells !== undefined && cells > limits.maxCells)
      ) {
        fail();
      }
    };

    const consume = (chunk: Uint8Array): void => {
      let index = 0;
      while (index < chunk.length) {
        if (state === 'name') {
          const byte = chunk[index]!;
          if (!isElementNameByte(byte)) {
            finishName();
            continue;
          }
          continueName(byte);
          index++;
          continue;
        }
        if (state === 'open') {
          const byte = chunk[index]!;
          if (isElementNameStart(byte)) {
            startElement(byte);
            index++;
          } else {
            // Reconsider this byte as text: it may itself open the next tag.
            state = 'text';
          }
          continue;
        }
        const tagOpen = chunk.indexOf(XML_TAG_OPEN, index);
        if (tagOpen < 0) return;
        state = 'open';
        index = tagOpen + 1;
      }
    };

    return {
      write(chunk) {
        encodingGuard?.write(chunk);
        if (binary) {
          for (let index = chunk.indexOf(XML_TAG_OPEN); index >= 0; index = chunk.indexOf(XML_TAG_OPEN, index + 1)) {
            if (++nodes > limits.maxNodes) fail();
          }
        }
        consume(chunk);
      },
      close() {
        encodingGuard?.close();
        if (state === 'name') finishName();
        state = 'text';
      },
    };
  };
}

function mapZipStructureError(error: unknown, description: string): never {
  if (error instanceof ZipStructureError) {
    switch (error.code) {
      case 'aborted': throw abortError();
      case 'zip64': throw new LyraResourceLimitError(`ZIP64 ${description} archives are not supported.`);
      case 'zip64-or-malformed': throw new LyraResourceLimitError(`The ${description} archive is malformed or uses ZIP64.`);
      case 'multi-disk': throw new LyraResourceLimitError(`Multi-disk ${description} archives are not supported.`);
      case 'too-many-entries': throw new LyraResourceLimitError(`The ${description} archive contains too many entries.`);
      case 'oversized-entry': throw new LyraResourceLimitError(`The ${description} archive contains an oversized entry.`);
      case 'too-large': throw new LyraResourceLimitError(`The expanded ${description} archive is too large.`);
      case 'invalid-name': throw new LyraResourceLimitError(`The ${description} archive has an invalid entry name.`);
      case 'duplicate-entry': throw new LyraResourceLimitError(`The ${description} archive is malformed: duplicate entry names.`);
      case 'encrypted': throw new LyraResourceLimitError(`Encrypted ${description} entries are not supported.`);
      case 'inconsistent-sizes': throw new LyraResourceLimitError(`The ${description} archive has inconsistent entry sizes.`);
      case 'malformed': throw new LyraResourceLimitError(`The ${description} archive is malformed.`);
    }
  }
  throw error;
}

function parseZipArchiveMetadata(
  source: ArrayBuffer,
  options: ZipArchiveGuardOptions,
): ParsedZipStructure | null {
  try {
    return parseZipStructure(new Uint8Array(source), {
      maxEntries: options.maxEntries,
      maxUncompressedBytes: options.maxUncompressedBytes,
      ...(options.maxEntryBytes !== undefined ? { maxEntryBytes: options.maxEntryBytes } : {}),
      ...(options.allowNonZip !== undefined ? { allowNonZip: options.allowNonZip } : {}),
      ...(options.permissiveLayout !== undefined ? { permissiveLayout: options.permissiveLayout } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    mapZipStructureError(error, options.description);
  }
}

function toVerifiedZipEntry(entry: ParsedZipRecord): VerifiedZipEntry {
  return Object.freeze({
    name: entry.name,
    compressedBytes: entry.compressedBytes,
    uncompressedBytes: entry.uncompressedBytes,
    compression: entry.compression,
    crc: entry.crc,
    localOffset: entry.localOffset,
    dataOffset: entry.dataOffset,
  });
}

/**
 * Validates classic single-disk ZIP central and local headers once and returns reusable
 * pre-validated entries so follow-up passes do not re-parse the archive structure.
 */
export function verifyZipEntries(
  source: ArrayBuffer,
  options: ZipArchiveGuardOptions,
): readonly VerifiedZipEntry[] | null {
  const metadata = parseZipArchiveMetadata(source, options);
  if (!metadata) return null;
  return Object.freeze(metadata.entries.map(toVerifiedZipEntry));
}

/**
 * Validates classic single-disk ZIP metadata and enforces declared entry and expansion ceilings
 * without inflating an entry or passing the archive to an optional parser.
 */
export function assertZipArchiveMetadataWithinLimits(
  source: ArrayBuffer,
  options: ZipArchiveGuardOptions,
): ZipArchiveMetadata | null {
  const metadata = parseZipArchiveMetadata(source, options);
  if (!metadata) return null;
  const { view, entries } = metadata;
  for (const entry of entries) {
    const localCompression = view.getUint16(entry.localOffset + 8, true);
    if (
      localCompression !== entry.compression
      || (entry.compression !== ZIP_COMPRESSION_STORE && entry.compression !== ZIP_COMPRESSION_DEFLATE)
    ) {
      throw new LyraResourceLimitError(`The ${options.description} archive uses an unsupported or inconsistent compression method.`);
    }
    // A stored entry's data is its content, so a declared expanded size that differs is forged.
    if (entry.compression === ZIP_COMPRESSION_STORE && entry.compressedBytes !== entry.uncompressedBytes) {
      throw new LyraResourceLimitError(`The ${options.description} archive has inconsistent entry sizes.`);
    }
  }
  return Object.freeze({
    entries: Object.freeze(entries.map((entry) => Object.freeze({
      name: entry.name,
      dir: entry.dir,
      compressedBytes: entry.compressedBytes,
      uncompressedBytes: entry.uncompressedBytes,
    }))),
    totalUncompressedBytes: entries.reduce((total, entry) => total + entry.uncompressedBytes, 0),
  });
}

/**
 * Validates and measures a classic single-disk ZIP before an optional document peer expands it.
 * Stored entries are inspected through zero-copy ArrayBuffer views; DEFLATE entries are inspected
 * chunk-by-chunk, with an abort/generation boundary immediately after every stream await.
 */
export async function assertZipArchiveWithinLimits(
  source: ArrayBuffer,
  options: ZipArchiveGuardOptions,
): Promise<void> {
  let view: DataView;
  let entries: readonly VerifiedZipEntry[];
  if (options.verifiedEntries) {
    throwIfAborted(options.signal);
    if (options.verifiedEntries.length > options.maxEntries) {
      throw new LyraResourceLimitError(`The ${options.description} archive contains too many entries.`);
    }
    let declaredBytes = 0;
    for (const entry of options.verifiedEntries) {
      if (options.maxEntryBytes !== undefined && entry.uncompressedBytes > options.maxEntryBytes) {
        throw new LyraResourceLimitError(`The ${options.description} archive contains an oversized entry.`);
      }
      declaredBytes += entry.uncompressedBytes;
      if (declaredBytes > options.maxUncompressedBytes) {
        throw new LyraResourceLimitError(`The expanded ${options.description} archive is too large.`);
      }
    }
    view = new DataView(source);
    entries = options.verifiedEntries;
  } else {
    const metadata = parseZipArchiveMetadata(source, options);
    if (!metadata) return;
    ({ view, entries } = metadata);
  }

  let measuredBytes = 0;
  let storedSyncBytes = 0;
  let storedSyncEntries = 0;
  for (const entry of entries) {
    throwIfAborted(options.signal);
    const inspector = options.createInspector?.(entry);
    if (options.inspectOnlySelected && !inspector) continue;
    if (view.getUint16(entry.localOffset + 8, true) !== entry.compression) {
      throw new LyraResourceLimitError(`The ${options.description} archive is malformed.`);
    }
    const { dataOffset } = entry;
    const dataEnd = dataOffset + entry.compressedBytes;
    const crc = { value: 0xffffffff };
    let actualBytes: number;
    if (entry.compression === ZIP_COMPRESSION_STORE) {
      if (options.maxEntryBytes !== undefined && entry.compressedBytes > options.maxEntryBytes) {
        throw new LyraResourceLimitError(`The ${options.description} archive contains an oversized entry.`);
      }
      const chunk = new Uint8Array(source, dataOffset, entry.compressedBytes);
      if (options.verifyCrc) crc.value = updateCrc32(crc.value, chunk);
      inspector?.write(chunk);
      inspector?.close();
      actualBytes = entry.compressedBytes;
      storedSyncBytes += chunk.byteLength;
      storedSyncEntries += 1;
      if (storedSyncBytes >= STORED_YIELD_BYTES || storedSyncEntries >= STORED_YIELD_ENTRIES) {
        storedSyncBytes = 0;
        storedSyncEntries = 0;
        await yieldStoreSlice();
        throwIfAborted(options.signal);
      }
    } else if (entry.compression === ZIP_COMPRESSION_DEFLATE) {
      actualBytes = await measureDeflateOutput(
        source,
        dataOffset,
        dataEnd,
        Math.min(options.maxUncompressedBytes - measuredBytes, options.maxEntryBytes ?? Number.POSITIVE_INFINITY),
        options.description,
        options.signal,
        inspector,
        options.verifyCrc ? crc : undefined,
      );
      throwIfAborted(options.signal);
    } else {
      throw new LyraResourceLimitError(`The ${options.description} archive uses an unsupported compression method.`);
    }
    if (options.maxEntryBytes !== undefined && actualBytes > options.maxEntryBytes) {
      throw new LyraResourceLimitError(`The ${options.description} archive contains an oversized entry.`);
    }
    measuredBytes += actualBytes;
    if (measuredBytes > options.maxUncompressedBytes) {
      throw new LyraResourceLimitError(`The expanded ${options.description} archive is too large.`);
    }
    if (actualBytes !== entry.uncompressedBytes) {
      throw new LyraResourceLimitError(`The ${options.description} archive has inconsistent entry sizes.`);
    }
    if (options.verifyCrc && ((crc.value ^ 0xffffffff) >>> 0) !== entry.crc) {
      throw new LyraResourceLimitError(`The ${options.description} archive has an invalid entry checksum.`);
    }
  }
}

async function measureDeflateOutput(
  source: ArrayBuffer,
  start: number,
  end: number,
  remainingBytes: number,
  description: string,
  signal: AbortSignal | undefined,
  inspector: ZipEntryInspector | undefined,
  crc?: { value: number },
): Promise<number> {
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    throwIfAborted(signal);
    const inflater = new DecompressionStream('deflate-raw' as CompressionFormat);
    const writer = inflater.writable.getWriter();
    // Backpressure: a slice is decoded only after the previous output was measured.
    void (async () => {
      for (let offset = start; offset < end; offset += INFLATE_INPUT_SLICE_BYTES) {
        await writer.write(new Uint8Array(source, offset, Math.min(INFLATE_INPUT_SLICE_BYTES, end - offset)));
      }
      await writer.close();
    })().catch(() => undefined);
    reader = inflater.readable.getReader();
    let total = 0;
    while (true) {
      const result = await reader.read();
      throwIfAborted(signal);
      if (result.done) {
        inspector?.close();
        return total;
      }
      total += result.value.byteLength;
      if (total > remainingBytes) {
        await reader.cancel();
        throwIfAborted(signal);
        throw new LyraResourceLimitError(`The expanded ${description} archive is too large.`);
      }
      inspector?.write(result.value);
      if (crc) crc.value = updateCrc32(crc.value, result.value);
    }
  } catch (error) {
    if (error instanceof LyraResourceLimitError || isAbortError(error)) throw error;
    throw new LyraResourceLimitError(`The ${description} archive contains invalid compressed data.`);
  } finally {
    await reader?.cancel().catch(() => undefined);
    reader?.releaseLock();
  }
}
