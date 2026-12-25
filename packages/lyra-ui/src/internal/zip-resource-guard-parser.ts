export const ZIP_LOCAL_FILE_SIGNATURE = 0x04034b50;
export const ZIP_CENTRAL_FILE_SIGNATURE = 0x02014b50;
export const ZIP_END_SIGNATURE = 0x06054b50;
export const ZIP_DATA_DESCRIPTOR_SIGNATURE = 0x08074b50;
export const ZIP_EOCD_BYTES = 22;
export const ZIP_EOCD_SEARCH_WINDOW = 65_557;
export const ZIP64_U16 = 0xffff;
export const ZIP64_U32 = 0xffffffff;
export const ZIP_COMPRESSION_STORE = 0;
export const ZIP_COMPRESSION_DEFLATE = 8;
export const ZIP_FLAG_ENCRYPTED = 0x0001;
export const ZIP_FLAG_DATA_DESCRIPTOR = 0x0008;
/** General-purpose bit 11: the entry name is UTF-8. */
export const ZIP_FLAG_UTF8 = 0x0800;
const ZIP_EXTRA_ZIP64 = 0x0001;
const ZIP_EXTRA_UNICODE_PATH = 0x7075;
const ZIP_EXTRA_AES = 0x9901;
/** Little-endian halves of the OLE compound file signature `D0 CF 11 E0 A1 B1 1A E1`. */
const COMPOUND_FILE_SIGNATURE = 0xe011cfd0;
const COMPOUND_FILE_SIGNATURE_END = 0xe11ab1a1;
/** Code page 437, bytes 0x80 to 0xff. */
const CP437_UPPER =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export type ZipParseErrorCode =
  | 'aborted'
  | 'malformed'
  | 'zip64'
  | 'zip64-or-malformed'
  | 'multi-disk'
  | 'too-many-entries'
  | 'oversized-entry'
  | 'too-large'
  | 'invalid-name'
  | 'duplicate-entry'
  | 'encrypted'
  | 'inconsistent-sizes';

export class ZipStructureError extends Error {
  constructor(readonly code: ZipParseErrorCode) {
    super(code);
    this.name = 'ZipStructureError';
  }
}

export interface ParsedZipRecord {
  readonly name: string;
  readonly dir: boolean;
  readonly flags: number;
  readonly compression: number;
  readonly crc: number;
  readonly compressedBytes: number;
  readonly uncompressedBytes: number;
  readonly nameOffset: number;
  readonly nameLength: number;
  readonly centralOffset: number;
  readonly centralLength: number;
  readonly localOffset: number;
  dataOffset: number;
  recordEnd: number;
}

export interface ParsedZipStructure {
  readonly view: DataView;
  readonly eocdOffset: number;
  readonly directoryOffset: number;
  readonly directorySize: number;
  readonly entries: ParsedZipRecord[];
}

export interface ZipStructureOptions {
  readonly maxEntries: number;
  readonly maxUncompressedBytes: number;
  readonly maxEntryBytes?: number;
  readonly allowNonZip?: boolean;
  readonly permissiveLayout?: boolean;
  readonly signal?: AbortSignal;
  /** How duplicate central-directory entry names are handled. Defaults to `'strict'` when `!permissiveLayout`, else `'allow'`. */
  readonly duplicateNames?: 'allow' | 'strict' | 'case-insensitive';
  /** Tightens flags, compression method, disk number, UTF-8 bit, extra fields, and directory entry sizes for strict admission. */
  readonly strictAdmission?: boolean;
  /** Optional additional entry-name predicate; returning false throws `'invalid-name'`. */
  readonly validateName?: (name: string) => boolean;
}

function decodeCp437(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += byte < 0x80 ? String.fromCharCode(byte) : CP437_UPPER[byte - 0x80]!;
  return text;
}

function bytesEqual(bytes: Uint8Array, first: number, second: number, length: number): boolean {
  for (let index = 0; index < length; index += 1) {
    if (bytes[first + index] !== bytes[second + index]) return false;
  }
  return true;
}

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ZipStructureError('aborted');
}

/** Entry-name normalisation: drops `.` and inner empty segments, resolves `..`. */
function resolveArchivePath(path: string): string {
  const parts = path.split('/');
  const resolved: string[] = [];
  parts.forEach((part, index) => {
    if (part === '.' || (part === '' && index !== 0 && index !== parts.length - 1)) return;
    if (part === '..') resolved.pop();
    else resolved.push(part);
  });
  return resolved.join('/');
}

/** Names a peer may resolve an entry under: stored, normalised, and with `\` as `/`. */
export function zipEntryLookupNames(name: string): string[] {
  return [...new Set([name, resolveArchivePath(name), resolveArchivePath(name.replace(/\\/g, '/'))])];
}

/** Extra fields may only restate the measured name and sizes (peers rename and resize by them). */
function assertExtraFields(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  length: number,
  entry: {
    nameOffset: number;
    nameLength: number;
    compressedBytes: number;
    uncompressedBytes: number;
    localOffset: number;
  },
  strictAdmission: boolean,
): void {
  const end = start + length;
  let offset = start;
  while (offset < end) {
    if (offset + 4 > end) {
      if (strictAdmission) throw new ZipStructureError('malformed');
      return;
    }
    const id = view.getUint16(offset, true);
    const fieldLength = view.getUint16(offset + 2, true);
    const dataOffset = offset + 4;
    if (dataOffset + fieldLength > end) throw new ZipStructureError('malformed');
    if (id === ZIP_EXTRA_AES) throw new ZipStructureError('encrypted');
    if (id === ZIP_EXTRA_ZIP64) {
      if (strictAdmission) throw new ZipStructureError('zip64-or-malformed');
      const declared = [entry.uncompressedBytes, entry.compressedBytes, entry.localOffset];
      // Only this field's own data holds 8-byte slots (uncompressed size, compressed size,
      // relative header offset); a valid 28-byte field appends a 4-byte disk number, so never
      // read past this field's end.
      const fieldEnd = dataOffset + fieldLength;
      for (let slot = 0; slot < declared.length; slot += 1) {
        const at = dataOffset + slot * 8;
        if (at + 8 > fieldEnd) break;
        const value = view.getUint32(at, true) + view.getUint32(at + 4, true) * 2 ** 32;
        if (value !== 0 && value !== declared[slot]) throw new ZipStructureError('zip64-or-malformed');
      }
    }
    if (id === ZIP_EXTRA_UNICODE_PATH) {
      if (fieldLength < 5) throw new ZipStructureError('malformed');
      const version = view.getUint8(dataOffset);
      if (strictAdmission && version !== 1) throw new ZipStructureError('malformed');
      if (version === 1 && (
        fieldLength - 5 !== entry.nameLength
        || !bytesEqual(bytes, dataOffset + 5, entry.nameOffset, entry.nameLength)
      )) {
        throw new ZipStructureError('malformed');
      }
    }
    offset = dataOffset + fieldLength;
  }
}

/**
 * Single shared classic single-disk ZIP parser for EOCD, central directory, extra fields, and local
 * headers. Enforces bounded EOCD scanning, hidden-EOCD rejection, record bounds, duplicate-name
 * policies, non-overlapping local records, and contiguous strict layout.
 */
export function parseZipStructure(
  bytes: Uint8Array,
  options: ZipStructureOptions,
): ParsedZipStructure | null {
  checkAborted(options.signal);
  const strictAdmission = options.strictAdmission === true;
  const permissive = options.permissiveLayout === true && !strictAdmission;
  const duplicatePolicy = options.duplicateNames ?? (permissive ? 'allow' : 'strict');

  if (bytes.byteLength < 4) {
    if (options.allowNonZip) return null;
    throw new ZipStructureError('malformed');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const firstSignature = view.getUint32(0, true);
  // A valid empty ZIP consists only of its end-of-central-directory record. It has no local-file
  // record to place at byte zero, but still has a strict byte-zero archive signature unless
  // permissiveLayout explicitly admits a preamble before the first entry.
  if (!permissive && firstSignature !== ZIP_LOCAL_FILE_SIGNATURE && firstSignature !== ZIP_END_SIGNATURE) {
    if (options.allowNonZip) {
      // A compound document (.xls) is dispatched on its own signature and never opened as a ZIP, yet
      // Excel stores its theme as a complete embedded package, so the scan below would reject it.
      if (
        firstSignature === COMPOUND_FILE_SIGNATURE
        && bytes.byteLength >= 8
        && view.getUint32(4, true) === COMPOUND_FILE_SIGNATURE_END
      ) {
        return null;
      }
      // Legacy non-ZIP formats may deliberately share this guard, but a ZIP signature appearing
      // after byte zero is not such a format: it is a prefixed/polyglot ZIP and must not bypass the
      // archive ceilings merely because the first four bytes describe something else.
      for (let offset = 1; offset <= bytes.byteLength - 4; offset += 1) {
        const signature = view.getUint32(offset, true);
        if (signature === ZIP_LOCAL_FILE_SIGNATURE || signature === ZIP_END_SIGNATURE) {
          throw new ZipStructureError('malformed');
        }
      }
      return null;
    }
    throw new ZipStructureError('malformed');
  }

  const minimumEndOffset = Math.max(0, bytes.byteLength - ZIP_EOCD_SEARCH_WINDOW);
  let eocdOffset = -1;
  for (let offset = bytes.byteLength - ZIP_EOCD_BYTES; offset >= minimumEndOffset; offset -= 1) {
    if (
      view.getUint32(offset, true) === ZIP_END_SIGNATURE
      && offset + ZIP_EOCD_BYTES + view.getUint16(offset + 20, true) === bytes.byteLength
    ) {
      eocdOffset = offset;
      break;
    }
  }
  if (eocdOffset < 0) throw new ZipStructureError('malformed');
  // Peers open the last end-record signature, so none may follow this one in the archive comment.
  for (let offset = eocdOffset + 1; offset <= bytes.byteLength - 4; offset += 1) {
    if (view.getUint32(offset, true) === ZIP_END_SIGNATURE) throw new ZipStructureError('malformed');
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const entriesOnDisk = view.getUint16(eocdOffset + 8, true);
  const directorySize = view.getUint32(eocdOffset + 12, true);
  const directoryOffset = view.getUint32(eocdOffset + 16, true);
  if (entryCount === ZIP64_U16 || directorySize === ZIP64_U32 || directoryOffset === ZIP64_U32) {
    throw new ZipStructureError('zip64');
  }
  if (
    view.getUint16(eocdOffset + 4, true) !== 0
    || view.getUint16(eocdOffset + 6, true) !== 0
    || entriesOnDisk !== entryCount
  ) {
    throw new ZipStructureError('multi-disk');
  }
  if (entryCount > options.maxEntries) throw new ZipStructureError('too-many-entries');
  if (directoryOffset + directorySize !== eocdOffset) throw new ZipStructureError('malformed');

  const entries: ParsedZipRecord[] = [];
  const seenNames = duplicatePolicy === 'allow' ? null : new Set<string>();
  let offset = directoryOffset;
  let declaredBytes = 0;
  for (let index = 0; index < entryCount; index += 1) {
    checkAborted(options.signal);
    if (offset + 46 > eocdOffset || view.getUint32(offset, true) !== ZIP_CENTRAL_FILE_SIGNATURE) {
      throw new ZipStructureError('malformed');
    }
    const flags = view.getUint16(offset + 8, true);
    const compression = view.getUint16(offset + 10, true);
    const crc = view.getUint32(offset + 16, true);
    const compressedBytes = view.getUint32(offset + 20, true);
    const uncompressedBytes = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const diskStart = view.getUint16(offset + 34, true);
    const externalAttributes = view.getUint32(offset + 38, true);
    const localOffset = view.getUint32(offset + 42, true);
    const centralLength = 46 + nameLength + extraLength + commentLength;
    const nextOffset = offset + centralLength;
    if (
      strictAdmission
      && ((flags & ~0x080e) !== 0
        || (compression !== ZIP_COMPRESSION_STORE && compression !== ZIP_COMPRESSION_DEFLATE)
        || diskStart !== 0)
    ) {
      throw new ZipStructureError('malformed');
    }
    if (
      compressedBytes === ZIP64_U32
      || uncompressedBytes === ZIP64_U32
      || localOffset === ZIP64_U32
      || nextOffset > eocdOffset
    ) {
      throw new ZipStructureError('zip64-or-malformed');
    }
    declaredBytes += uncompressedBytes;
    if (options.maxEntryBytes !== undefined && uncompressedBytes > options.maxEntryBytes) {
      throw new ZipStructureError('oversized-entry');
    }
    if (declaredBytes > options.maxUncompressedBytes) {
      throw new ZipStructureError('too-large');
    }
    const nameOffset = offset + 46;
    const nameBytes = bytes.subarray(nameOffset, nameOffset + nameLength);
    if (strictAdmission && (flags & ZIP_FLAG_UTF8) === 0 && nameBytes.some((byte) => byte > 127)) {
      throw new ZipStructureError('invalid-name');
    }
    let name: string;
    try {
      name = UTF8_DECODER.decode(nameBytes);
    } catch {
      // Without the UTF-8 flag a name is CP437 (APPNOTE 4.4.4); a listing shows it, while a document
      // package stays strict because every peer would have to resolve the same name.
      if (!permissive || (flags & ZIP_FLAG_UTF8) !== 0) throw new ZipStructureError('invalid-name');
      name = decodeCp437(nameBytes);
    }
    if (!name || name.includes('\0') || (options.validateName && !options.validateName(name))) {
      throw new ZipStructureError('invalid-name');
    }
    if (strictAdmission && name.endsWith('/') && uncompressedBytes !== 0) {
      throw new ZipStructureError('malformed');
    }
    if (seenNames) {
      if (duplicatePolicy === 'case-insensitive') {
        const lower = name.toLowerCase();
        if (seenNames.has(lower)) throw new ZipStructureError('duplicate-entry');
        seenNames.add(lower);
      } else {
        const lookups = zipEntryLookupNames(name).filter((lookup) => lookup.length > 0);
        if (lookups.some((lookup) => seenNames.has(lookup))) throw new ZipStructureError('duplicate-entry');
        for (const lookup of lookups) seenNames.add(lookup);
      }
    }
    assertExtraFields(
      bytes,
      view,
      nameOffset + nameLength,
      extraLength,
      { nameOffset, nameLength, compressedBytes, uncompressedBytes, localOffset },
      strictAdmission,
    );
    const unixMode = externalAttributes >>> 16;
    entries.push({
      name,
      dir: name.endsWith('/')
        || (externalAttributes & 0x10) !== 0
        || (unixMode & 0xf000) === 0x4000,
      flags,
      compression,
      crc,
      compressedBytes,
      uncompressedBytes,
      nameOffset,
      nameLength,
      centralOffset: offset,
      centralLength,
      localOffset,
      dataOffset: -1,
      recordEnd: -1,
    });
    offset = nextOffset;
  }
  if (offset !== eocdOffset) throw new ZipStructureError('malformed');

  assertLocalRecords(bytes, view, directoryOffset, entries, permissive, strictAdmission);
  return { view, eocdOffset, directoryOffset, directorySize, entries };
}

/** Local headers must restate their central records (peers read them) and entries may not overlap. */
function assertLocalRecords(
  bytes: Uint8Array,
  view: DataView,
  directoryOffset: number,
  entries: ParsedZipRecord[],
  permissive: boolean,
  strictAdmission: boolean,
): void {
  const strict = !permissive;
  for (const entry of entries) {
    if (
      entry.localOffset + 30 > directoryOffset
      || view.getUint32(entry.localOffset, true) !== ZIP_LOCAL_FILE_SIGNATURE
    ) {
      throw new ZipStructureError('malformed');
    }
    const localFlags = view.getUint16(entry.localOffset + 6, true);
    if (((entry.flags | localFlags) & ZIP_FLAG_ENCRYPTED) !== 0) {
      throw new ZipStructureError('encrypted');
    }
    // A sequential reader takes the local flags, a directory reader the central ones.
    if (strict && localFlags !== entry.flags) throw new ZipStructureError('malformed');
    if (strictAdmission && view.getUint16(entry.localOffset + 8, true) !== entry.compression) {
      throw new ZipStructureError('malformed');
    }
    const localNameLength = view.getUint16(entry.localOffset + 26, true);
    const localExtraLength = view.getUint16(entry.localOffset + 28, true);
    const dataOffset = entry.localOffset + 30 + localNameLength + localExtraLength;
    if (
      dataOffset + entry.compressedBytes > directoryOffset
      || localNameLength !== entry.nameLength
      || !bytesEqual(bytes, entry.localOffset + 30, entry.nameOffset, localNameLength)
    ) {
      throw new ZipStructureError('malformed');
    }
    const descriptor = ((entry.flags | localFlags) & ZIP_FLAG_DATA_DESCRIPTOR) !== 0;
    for (const [field, expected] of [
      [14, entry.crc],
      [18, entry.compressedBytes],
      [22, entry.uncompressedBytes],
    ] as const) {
      const actual = view.getUint32(entry.localOffset + field, true);
      if (actual !== expected && !(descriptor && actual === 0)) throw new ZipStructureError('malformed');
    }
    assertExtraFields(
      bytes,
      view,
      entry.localOffset + 30 + localNameLength,
      localExtraLength,
      entry,
      strictAdmission,
    );
    if (strictAdmission && entry.compression === ZIP_COMPRESSION_STORE && entry.compressedBytes !== entry.uncompressedBytes) {
      throw new ZipStructureError('inconsistent-sizes');
    }
    entry.dataOffset = dataOffset;
    let end = dataOffset + entry.compressedBytes;
    if (strict && descriptor) {
      // A sequential reader takes the sizes from the descriptor, so it must restate the central
      // record. Its signature is optional, and an unsigned descriptor's CRC may equal it: prefer
      // the signed form when it matches.
      const restates = (at: number): boolean => at + 12 <= directoryOffset
        && view.getUint32(at, true) === entry.crc
        && view.getUint32(at + 4, true) === entry.compressedBytes
        && view.getUint32(at + 8, true) === entry.uncompressedBytes;
      if (
        end + 4 <= directoryOffset
        && view.getUint32(end, true) === ZIP_DATA_DESCRIPTOR_SIGNATURE
        && restates(end + 4)
      ) {
        end += 16;
      } else if (restates(end)) {
        end += 12;
      } else {
        throw new ZipStructureError('malformed');
      }
    }
    entry.recordEnd = end;
  }
  const ordered = [...entries].sort((first, second) => first.localOffset - second.localOffset);
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1]!;
    if (previous.dataOffset + previous.compressedBytes > ordered[index]!.localOffset) {
      throw new ZipStructureError('malformed');
    }
  }
  if (!strict) return;
  // No bytes a sequential reader could take for another record: from byte zero, each record is
  // followed directly by the next and the last by the central directory.
  let expected = 0;
  for (const entry of ordered) {
    if (entry.localOffset !== expected) throw new ZipStructureError('malformed');
    expected = entry.recordEnd;
  }
  if (expected !== directoryOffset) throw new ZipStructureError('malformed');
}
