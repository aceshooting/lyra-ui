import { hasCfbfMagic } from './file-signatures.js';
import { LyraResourceLimitError } from './resource-loader.js';

const MAX_REGULAR_SECTOR = 0xfffffffa;
const END_OF_CHAIN = 0xfffffffe;
const FREE_SECTOR = 0xffffffff;
const NO_STREAM = 0xffffffff;

const MAX_CFBF_BYTES = 25 * 1024 * 1024;
const MAX_CFBF_SECTORS = 65_536;
const MAX_CFBF_DIR_ENTRIES = 16_384;
const MAX_CFBF_TREE_DEPTH = 128;
const MAX_CFBF_EXTRACTED_BYTES = 50 * 1024 * 1024;

const utf16Decoder = new TextDecoder('utf-16le');

export interface CfbfDirectoryEntry {
  readonly id: number;
  readonly name: string;
  readonly objectType: number;
  readonly leftSibling: number;
  readonly rightSibling: number;
  readonly childId: number;
  readonly startSector: number;
  readonly size: number;
}

export interface CfbfArchive {
  readonly entries: readonly CfbfDirectoryEntry[];
  readStream(entry: CfbfDirectoryEntry): Uint8Array;
  listChildren(storageId: number): CfbfDirectoryEntry[];
}

export function stripTrailingNulls(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 0) end -= 1;
  return end === value.length ? value : value.slice(0, end);
}

/**
 * Opens an OLE2/CFBF compound file. `format` names the document kind in error messages. Bytes,
 * sectors, directory entries, tree depth and total extracted bytes are bounded, and every sector
 * chain and sibling tree is checked for cycles.
 */
export function parseCfbf(buffer: ArrayBuffer, format: string, maxBytes = MAX_CFBF_BYTES): CfbfArchive {
  const malformed = (message = `The ${format} file is malformed.`): Error => new Error(message);
  if (buffer.byteLength > maxBytes) {
    throw new LyraResourceLimitError(`The ${format} file exceeds the size limit.`);
  }
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < 512 || !hasCfbfMagic(bytes)) {
    throw malformed(`The file is not a compound document of the ${format} format.`);
  }
  const view = new DataView(buffer);
  const majorVersion = view.getUint16(26, true);
  const byteOrder = view.getUint16(28, true);
  const sectorShift = view.getUint16(30, true);
  const miniSectorShift = view.getUint16(32, true);
  // Some writers leave the byte order mark at 0xffff.
  if ((byteOrder !== 0xfffe && byteOrder !== 0xffff) || miniSectorShift !== 6) throw malformed();
  if ((majorVersion === 3 && sectorShift !== 9) || (majorVersion === 4 && sectorShift !== 12) || (majorVersion !== 3 && majorVersion !== 4)) {
    throw malformed();
  }
  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 1 << miniSectorShift;
  if (bytes.byteLength < sectorSize) throw malformed();

  const numFatSectors = view.getUint32(44, true);
  const firstDirSector = view.getUint32(48, true);
  const miniStreamCutoff = view.getUint32(56, true);
  const firstMiniFatSector = view.getUint32(60, true);
  const numMiniFatSectors = view.getUint32(64, true);
  const firstDifatSector = view.getUint32(68, true);
  const numDifatSectors = view.getUint32(72, true);
  if (miniStreamCutoff !== 4096) throw malformed();

  // Some writers leave the last sector short; only reads past its end fail.
  const totalFileSectors = Math.ceil((bytes.byteLength - sectorSize) / sectorSize);
  const maxSectors = Math.max(MAX_CFBF_SECTORS, Math.ceil(maxBytes / 512));
  if (totalFileSectors > maxSectors || numFatSectors === 0 || numFatSectors > totalFileSectors) {
    throw totalFileSectors > maxSectors
      ? new LyraResourceLimitError(`The ${format} file contains too many sectors.`)
      : malformed();
  }

  const sectorOffset = (sector: number, length = sectorSize): number => {
    const offset = (sector + 1) * sectorSize;
    if (sector < 0 || sector >= totalFileSectors || offset + length > bytes.byteLength) {
      throw malformed('CFBF sector index out of range.');
    }
    return offset;
  };

  // Assemble DIFAT -> FAT sector list with cycle detection.
  const fatSectors: number[] = [];
  for (let i = 0; i < 109 && fatSectors.length < numFatSectors; i += 1) {
    const sector = view.getUint32(76 + i * 4, true);
    if (sector < MAX_REGULAR_SECTOR) fatSectors.push(sector);
  }
  let difatSector = firstDifatSector;
  const seenDifat = new Set<number>();
  const difatEntriesPerSector = (sectorSize >>> 2) - 1;
  for (let step = 0; step < numDifatSectors && difatSector < MAX_REGULAR_SECTOR; step += 1) {
    if (seenDifat.has(difatSector)) throw malformed('Cyclic DIFAT chain.');
    seenDifat.add(difatSector);
    const base = sectorOffset(difatSector);
    for (let i = 0; i < difatEntriesPerSector && fatSectors.length < numFatSectors; i += 1) {
      const sector = view.getUint32(base + i * 4, true);
      if (sector < MAX_REGULAR_SECTOR) fatSectors.push(sector);
    }
    difatSector = view.getUint32(base + difatEntriesPerSector * 4, true);
  }
  if (fatSectors.length !== numFatSectors) throw malformed();

  const entriesPerSector = sectorSize >>> 2;
  const fat = new Uint32Array(fatSectors.length * entriesPerSector);
  for (let i = 0; i < fatSectors.length; i += 1) {
    const base = sectorOffset(fatSectors[i]!);
    const dst = i * entriesPerSector;
    for (let j = 0; j < entriesPerSector; j += 1) {
      fat[dst + j] = view.getUint32(base + j * 4, true);
    }
  }

  /** `mayEndShort` keeps what the file has of a short last sector instead of failing. */
  const readFatChain = (start: number, maxBytes: number, mayEndShort = false): Uint8Array => {
    const chunks: Uint8Array[] = [];
    const seen = new Set<number>();
    let sector = start;
    let total = 0;
    while (sector !== END_OF_CHAIN) {
      if (sector >= MAX_REGULAR_SECTOR || sector >= fat.length || seen.has(sector)) {
        throw malformed('Invalid or cyclic FAT sector chain.');
      }
      seen.add(sector);
      const take = Math.min(sectorSize, maxBytes - total);
      if (take <= 0) break;
      const base = sectorOffset(sector, mayEndShort ? 1 : take);
      chunks.push(bytes.subarray(base, base + take));
      total += Math.min(take, bytes.byteLength - base);
      sector = fat[sector]!;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  };

  // Read directory stream. A reference to an entry that was cut off fails when it is followed.
  const dirBytes = readFatChain(firstDirSector, MAX_CFBF_DIR_ENTRIES * 128, true);
  const dirEntryCount = Math.floor(dirBytes.byteLength / 128);
  if (dirEntryCount === 0) throw malformed();
  const dirView = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);
  const entries: CfbfDirectoryEntry[] = [];
  for (let id = 0; id < dirEntryCount; id += 1) {
    const base = id * 128;
    const nameLen = dirView.getUint16(base + 64, true);
    const objectType = dirBytes[base + 66]!;
    const leftSibling = dirView.getUint32(base + 68, true);
    const rightSibling = dirView.getUint32(base + 72, true);
    const childId = dirView.getUint32(base + 76, true);
    const startSector = dirView.getUint32(base + 116, true);
    const sizeLow = dirView.getUint32(base + 120, true);
    const sizeHigh = majorVersion === 4 ? dirView.getUint32(base + 124, true) : 0;
    if (sizeHigh !== 0) throw new LyraResourceLimitError(`The ${format} stream exceeds size limits.`);
    const safeNameLen = nameLen >= 2 && nameLen <= 64 ? nameLen - 2 : 0;
    const name = safeNameLen > 0
      ? stripTrailingNulls(utf16Decoder.decode(dirBytes.subarray(base, base + safeNameLen)))
      : '';
    entries.push({ id, name, objectType, leftSibling, rightSibling, childId, startSector, size: sizeLow });
  }

  const root = entries[0]!;
  if (root.objectType !== 5) throw malformed('Missing CFBF root storage entry.');

  // Read Mini-FAT and Mini-Stream if present.
  let miniFat = new Uint32Array(0);
  if (numMiniFatSectors > 0 && firstMiniFatSector < MAX_REGULAR_SECTOR) {
    const miniFatBytes = readFatChain(firstMiniFatSector, Math.min(numMiniFatSectors * sectorSize, maxBytes));
    const count = miniFatBytes.byteLength >>> 2;
    miniFat = new Uint32Array(count);
    const mfView = new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset, miniFatBytes.byteLength);
    for (let i = 0; i < count; i += 1) miniFat[i] = mfView.getUint32(i * 4, true);
  }
  const miniStream = root.size > 0 && root.startSector < MAX_REGULAR_SECTOR
    ? readFatChain(root.startSector, Math.min(root.size, maxBytes))
    : new Uint8Array(0);

  let extractedBytes = 0;
  const readStream = (entry: CfbfDirectoryEntry): Uint8Array => {
    if (entry.objectType !== 2) throw malformed();
    if (entry.size === 0) return new Uint8Array(0);
    if (entry.size > maxBytes || extractedBytes + entry.size > Math.max(MAX_CFBF_EXTRACTED_BYTES, maxBytes)) {
      throw new LyraResourceLimitError(`The ${format} extracted payload exceeds size limits.`);
    }
    extractedBytes += entry.size;
    if (entry.size < miniStreamCutoff) {
      const out = new Uint8Array(entry.size);
      const seen = new Set<number>();
      let sector = entry.startSector;
      let offset = 0;
      while (offset < entry.size) {
        if (sector === END_OF_CHAIN || sector === FREE_SECTOR || sector >= miniFat.length || seen.has(sector)) {
          throw malformed('Invalid or cyclic mini-FAT sector chain.');
        }
        seen.add(sector);
        const start = sector * miniSectorSize;
        const take = Math.min(miniSectorSize, entry.size - offset);
        if (start + take > miniStream.byteLength) throw malformed('Mini-stream bounds exceeded.');
        out.set(miniStream.subarray(start, start + take), offset);
        offset += take;
        sector = miniFat[sector]!;
      }
      return out;
    }
    const data = readFatChain(entry.startSector, entry.size);
    if (data.byteLength < entry.size) throw malformed('Truncated FAT stream.');
    return data;
  };

  const listChildren = (storageId: number): CfbfDirectoryEntry[] => {
    const parent = entries[storageId];
    if (!parent || parent.childId === NO_STREAM) return [];
    const children: CfbfDirectoryEntry[] = [];
    const visited = new Set<number>();
    const stack: { id: number; depth: number }[] = [{ id: parent.childId, depth: 0 }];
    while (stack.length > 0) {
      const { id, depth } = stack.pop()!;
      if (id === NO_STREAM) continue;
      if (depth > MAX_CFBF_TREE_DEPTH) throw new LyraResourceLimitError(`The ${format} directory tree is too deep.`);
      if (id >= entries.length || visited.has(id)) throw malformed('Cyclic CFBF directory tree.');
      visited.add(id);
      const node = entries[id]!;
      if (node.objectType !== 0) children.push(node);
      if (node.rightSibling !== NO_STREAM) stack.push({ id: node.rightSibling, depth: depth + 1 });
      if (node.leftSibling !== NO_STREAM) stack.push({ id: node.leftSibling, depth: depth + 1 });
    }
    return children;
  };

  return { entries, readStream, listChildren };
}

/** Reads a named stream directly under a storage, by default the root, or `null` when it has none. */
export function readRootStream(archive: CfbfArchive, name: string, storageId = 0): Uint8Array | null {
  // Names in one storage differ by more than their case.
  const wanted = name.toUpperCase();
  const entry = archive.listChildren(storageId).find((child) => child.objectType === 2 && child.name.toUpperCase() === wanted);
  return entry ? archive.readStream(entry) : null;
}
