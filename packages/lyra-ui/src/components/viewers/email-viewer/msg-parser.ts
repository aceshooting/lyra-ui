import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import type { PostalAddressApi, PostalAttachmentApi, PostalMessageApi } from './email-loader.js';

const CFBF_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const;
const MAX_REGULAR_SECTOR = 0xfffffffa;
const END_OF_CHAIN = 0xfffffffe;
const FREE_SECTOR = 0xffffffff;
const NO_STREAM = 0xffffffff;

const MAX_MSG_BYTES = 25 * 1024 * 1024;
const MAX_MSG_SECTORS = 65_536;
const MAX_MSG_DIR_ENTRIES = 16_384;
const MAX_MSG_TREE_DEPTH = 128;
const MAX_MSG_EXTRACTED_BYTES = 50 * 1024 * 1024;
const MAX_MSG_ATTACHMENTS = 500;
const MAX_MSG_RECIPIENTS = 10_000;

const ROOT_HEADER_SIZE = 32;
const SUB_HEADER_SIZE = 8;

const PROP_TYPE_LONG = 0x0003;
const PROP_TYPE_SYSTIME = 0x0040;
const PROP_TYPE_STRING8 = '001E';
const PROP_TYPE_UNICODE = '001F';
const PROP_TYPE_BINARY = '0102';

/** Windows FILETIME ticks (100ns) between 1601-01-01 and 1970-01-01. */
const FILETIME_EPOCH_DIFF_MS = 11_644_473_600_000n;
const FILETIME_TICKS_PER_MS = 10_000n;

const utf16Decoder = new TextDecoder('utf-16le');
const utf8Decoder = new TextDecoder('utf-8');
const utf8FatalDecoder = new TextDecoder('utf-8', { fatal: true });
const win1252Decoder = new TextDecoder('windows-1252');

export interface ParsedMsgMessage extends PostalMessageApi {
  to: PostalAddressApi[];
  cc: PostalAddressApi[];
}

interface CfbfDirectoryEntry {
  readonly id: number;
  readonly name: string;
  readonly objectType: number;
  readonly leftSibling: number;
  readonly rightSibling: number;
  readonly childId: number;
  readonly startSector: number;
  readonly size: number;
}

interface CfbfArchive {
  readonly entries: readonly CfbfDirectoryEntry[];
  readStream(entry: CfbfDirectoryEntry): Uint8Array;
  listChildren(storageId: number): CfbfDirectoryEntry[];
}

function malformed(message = 'The Outlook .msg file is malformed.'): Error {
  return new Error(message);
}

/** True when `bytes` opens with the 8-byte OLE2/CFBF compound-file signature. */
export function hasCfbfMagic(bytes: Uint8Array): boolean {
  if (bytes.length < CFBF_SIGNATURE.length) return false;
  for (let i = 0; i < CFBF_SIGNATURE.length; i += 1) {
    if (bytes[i] !== CFBF_SIGNATURE[i]) return false;
  }
  return true;
}

function stripTrailingNulls(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 0) end -= 1;
  return end === value.length ? value : value.slice(0, end);
}

function decodeString8(bytes: Uint8Array, codepage: number): string {
  if (codepage === 65_001) {
    try {
      return stripTrailingNulls(utf8FatalDecoder.decode(bytes));
    } catch {
      return stripTrailingNulls(win1252Decoder.decode(bytes));
    }
  }
  if (codepage === 1252 || codepage === 28_591) {
    return stripTrailingNulls(win1252Decoder.decode(bytes));
  }
  try {
    return stripTrailingNulls(utf8FatalDecoder.decode(bytes));
  } catch {
    return stripTrailingNulls(win1252Decoder.decode(bytes));
  }
}

function decodeHtmlBytes(bytes: Uint8Array, codepage: number): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return stripTrailingNulls(utf16Decoder.decode(bytes.subarray(2)));
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return stripTrailingNulls(utf8Decoder.decode(bytes.subarray(3)));
  }
  return decodeString8(bytes, codepage);
}

function parseCfbf(buffer: ArrayBuffer): CfbfArchive {
  if (buffer.byteLength > MAX_MSG_BYTES) {
    throw new LyraResourceLimitError('The Outlook .msg file exceeds the size limit.');
  }
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < 512 || !hasCfbfMagic(bytes)) {
    throw malformed('The file is not an Outlook .msg compound document.');
  }
  const view = new DataView(buffer);
  const majorVersion = view.getUint16(26, true);
  const byteOrder = view.getUint16(28, true);
  const sectorShift = view.getUint16(30, true);
  const miniSectorShift = view.getUint16(32, true);
  if (byteOrder !== 0xfffe || miniSectorShift !== 6) throw malformed();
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

  const totalFileSectors = Math.floor((bytes.byteLength - sectorSize) / sectorSize);
  if (totalFileSectors > MAX_MSG_SECTORS || numFatSectors === 0 || numFatSectors > totalFileSectors) {
    throw totalFileSectors > MAX_MSG_SECTORS
      ? new LyraResourceLimitError('The Outlook .msg file contains too many sectors.')
      : malformed();
  }

  const sectorOffset = (sector: number): number => {
    if (sector < 0 || sector >= totalFileSectors) throw malformed('CFBF sector index out of range.');
    return (sector + 1) * sectorSize;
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

  const readFatChain = (start: number, maxBytes: number): Uint8Array => {
    const chunks: Uint8Array[] = [];
    const seen = new Set<number>();
    let sector = start;
    let total = 0;
    while (sector !== END_OF_CHAIN) {
      if (sector >= MAX_REGULAR_SECTOR || sector >= fat.length || seen.has(sector)) {
        throw malformed('Invalid or cyclic FAT sector chain.');
      }
      seen.add(sector);
      const base = sectorOffset(sector);
      const take = Math.min(sectorSize, maxBytes - total);
      if (take <= 0) break;
      chunks.push(bytes.subarray(base, base + take));
      total += take;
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

  // Read directory stream.
  const dirBytes = readFatChain(firstDirSector, MAX_MSG_DIR_ENTRIES * 128);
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
    if (sizeHigh !== 0) throw new LyraResourceLimitError('The Outlook .msg stream exceeds size limits.');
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
    const miniFatBytes = readFatChain(firstMiniFatSector, Math.min(numMiniFatSectors * sectorSize, MAX_MSG_BYTES));
    const count = miniFatBytes.byteLength >>> 2;
    miniFat = new Uint32Array(count);
    const mfView = new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset, miniFatBytes.byteLength);
    for (let i = 0; i < count; i += 1) miniFat[i] = mfView.getUint32(i * 4, true);
  }
  const miniStream = root.size > 0 && root.startSector < MAX_REGULAR_SECTOR
    ? readFatChain(root.startSector, Math.min(root.size, MAX_MSG_BYTES))
    : new Uint8Array(0);

  let extractedBytes = 0;
  const readStream = (entry: CfbfDirectoryEntry): Uint8Array => {
    if (entry.objectType !== 2) throw malformed();
    if (entry.size === 0) return new Uint8Array(0);
    if (entry.size > MAX_MSG_BYTES || extractedBytes + entry.size > MAX_MSG_EXTRACTED_BYTES) {
      throw new LyraResourceLimitError('The Outlook .msg extracted payload exceeds size limits.');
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
      if (depth > MAX_MSG_TREE_DEPTH) throw new LyraResourceLimitError('The Outlook .msg directory tree is too deep.');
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

interface FixedProperties {
  readonly longs: Map<number, number>;
  readonly times: Map<number, string>;
}

function parseFixedProperties(bytes: Uint8Array, headerSize: number): FixedProperties {
  const longs = new Map<number, number>();
  const times = new Map<number, string>();
  if (bytes.byteLength < headerSize) return { longs, times };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = headerSize; offset + 16 <= bytes.byteLength; offset += 16) {
    const propTag = view.getUint32(offset, true);
    const propType = propTag & 0xffff;
    const propId = propTag >>> 16;
    if (propType === PROP_TYPE_LONG) {
      longs.set(propId, view.getInt32(offset + 8, true));
    } else if (propType === PROP_TYPE_SYSTIME) {
      const filetime = view.getBigUint64(offset + 8, true);
      if (filetime > 0n) {
        const unixMs = Number((filetime / FILETIME_TICKS_PER_MS) - FILETIME_EPOCH_DIFF_MS);
        const date = new Date(unixMs);
        if (Number.isFinite(date.getTime())) times.set(propId, date.toISOString());
      }
    }
  }
  return { longs, times };
}

interface PropertyMap {
  readonly strings: Map<string, string>;
  readonly binaries: Map<string, Uint8Array>;
}

const SUBSTG_RE = /^__substg1\.0_([0-9A-Fa-f]{4})([0-9A-Fa-f]{4})$/;

function readPropertyStreams(
  archive: CfbfArchive,
  children: readonly CfbfDirectoryEntry[],
  codepage: number,
  includeIds?: ReadonlySet<string>,
): PropertyMap {
  const strings = new Map<string, string>();
  const binaries = new Map<string, Uint8Array>();
  for (const child of children) {
    if (child.objectType !== 2) continue;
    const match = SUBSTG_RE.exec(child.name);
    if (!match) continue;
    const propId = match[1]!.toUpperCase();
    const propType = match[2]!.toUpperCase();
    if (includeIds && !includeIds.has(propId)) continue;
    if (propType === PROP_TYPE_UNICODE) {
      strings.set(propId, stripTrailingNulls(utf16Decoder.decode(archive.readStream(child))));
    } else if (propType === PROP_TYPE_STRING8 && !strings.has(propId)) {
      strings.set(propId, decodeString8(archive.readStream(child), codepage));
    } else if (propType === PROP_TYPE_BINARY) {
      binaries.set(propId, archive.readStream(child));
    }
  }
  return { strings, binaries };
}

function parseTransportHeader(headers: string | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  const target = `${name.toLowerCase()}:`;
  const lines = headers.split(/\r?\n/);
  let collecting = false;
  let value = '';
  for (const line of lines) {
    if (collecting) {
      if (line.startsWith(' ') || line.startsWith('\t')) {
        value += ` ${line.trim()}`;
        continue;
      }
      break;
    }
    if (line.toLowerCase().startsWith(target)) {
      value = line.slice(target.length).trim();
      collecting = true;
    }
  }
  return value || undefined;
}

function parseDisplayAddress(raw: string): PostalAddressApi | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const angleMatch = /^(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(trimmed);
  if (angleMatch) {
    const name = angleMatch[1]!.replace(/^["']|["']$/g, '').trim();
    const address = angleMatch[2]!.trim();
    return name ? { name, address } : { address };
  }
  return trimmed.includes('@') ? { address: trimmed } : { name: trimmed };
}

function parseDisplayList(raw: string | undefined): PostalAddressApi[] {
  if (!raw) return [];
  const list: PostalAddressApi[] = [];
  for (const part of raw.split(/[;,]/)) {
    const parsed = parseDisplayAddress(part);
    if (parsed) list.push(parsed);
    if (list.length >= MAX_MSG_RECIPIENTS) break;
  }
  return list;
}

const ROOT_STREAM_IDS = new Set([
  '0037', '0042', '0065', '007D', '0C1A', '0C1F', '0E03', '0E04', '1000', '1013', '5D01',
]);
const RECIP_STREAM_IDS = new Set(['3001', '3003', '39FE']);
const ATTACH_STREAM_IDS = new Set(['3001', '3701', '3704', '3707', '370E']);

/**
 * Parses an Outlook OLE2/CFBF `.msg` binary message into the viewer's normalized message shape
 * without external dependencies. Enforces hard byte, sector, directory, cycle, and attachment
 * ceilings before decoding headers, plain-text/HTML bodies, and attachments.
 */
export function parseMsgBuffer(buffer: ArrayBuffer): ParsedMsgMessage {
  const archive = parseCfbf(buffer);
  const rootChildren = archive.listChildren(0);

  const rootPropsEntry = rootChildren.find((entry) => entry.objectType === 2 && entry.name === '__properties_version1.0');
  const rootFixed = rootPropsEntry
    ? parseFixedProperties(archive.readStream(rootPropsEntry), ROOT_HEADER_SIZE)
    : { longs: new Map<number, number>(), times: new Map<number, string>() };
  const codepage = rootFixed.longs.get(0x3fde) ?? 65_001;
  const rootStreams = readPropertyStreams(archive, rootChildren, codepage, ROOT_STREAM_IDS);

  const transportHeaders = rootStreams.strings.get('007D');
  const subject = rootStreams.strings.get('0037');

  // Sender resolution: prefer SMTP address (5D01), then email with '@', then transport From header.
  const senderName = rootStreams.strings.get('0C1A') || rootStreams.strings.get('0042');
  const rawSenderCandidates = [
    rootStreams.strings.get('5D01'),
    rootStreams.strings.get('0C1F'),
    rootStreams.strings.get('0065'),
  ];
  const smtpSender = rawSenderCandidates.find((candidate) => candidate && candidate.includes('@'));
  const headerFrom = parseDisplayAddress(parseTransportHeader(transportHeaders, 'From') ?? '');
  const senderEmail = smtpSender ?? headerFrom?.address ?? rawSenderCandidates.find(Boolean);
  const resolvedSenderName = senderName || headerFrom?.name;
  const from: PostalAddressApi | undefined = resolvedSenderName || senderEmail
    ? {
        ...(resolvedSenderName ? { name: resolvedSenderName } : {}),
        ...(senderEmail ? { address: senderEmail } : {}),
      }
    : undefined;

  // Recipients from __recip_version1.0_* child storages.
  const to: PostalAddressApi[] = [];
  const cc: PostalAddressApi[] = [];
  const recipStorages = rootChildren
    .filter((entry) => entry.objectType === 1 && entry.name.startsWith('__recip_version1.0_'))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const recipStorage of recipStorages) {
    if (to.length + cc.length >= MAX_MSG_RECIPIENTS) break;
    const recipChildren = archive.listChildren(recipStorage.id);
    const propsEntry = recipChildren.find((entry) => entry.objectType === 2 && entry.name === '__properties_version1.0');
    const recipFixed = propsEntry ? parseFixedProperties(archive.readStream(propsEntry), SUB_HEADER_SIZE) : null;
    const recipType = recipFixed?.longs.get(0x0c15) ?? 1;
    if (recipType !== 1 && recipType !== 2) continue;
    const streams = readPropertyStreams(archive, recipChildren, codepage, RECIP_STREAM_IDS);
    const name = streams.strings.get('3001');
    const address = streams.strings.get('39FE') || streams.strings.get('3003');
    if (!name && !address) continue;
    const entry: PostalAddressApi = {
      ...(name ? { name } : {}),
      ...(address ? { address } : {}),
    };
    if (recipType === 2) cc.push(entry);
    else to.push(entry);
  }

  if (to.length === 0) to.push(...parseDisplayList(rootStreams.strings.get('0E04')));
  if (cc.length === 0) cc.push(...parseDisplayList(rootStreams.strings.get('0E03')));

  // Date: PR_CLIENT_SUBMIT_TIME (0039) -> PR_MESSAGE_DELIVERY_TIME (0E06) -> transport Date header.
  const date = rootFixed.times.get(0x0039)
    ?? rootFixed.times.get(0x0e06)
    ?? parseTransportHeader(transportHeaders, 'Date');

  // Bodies: plain text (1000) and HTML (1013 binary or string).
  const text = rootStreams.strings.get('1000');
  const htmlBinary = rootStreams.binaries.get('1013');
  const html = htmlBinary
    ? decodeHtmlBytes(htmlBinary, codepage)
    : rootStreams.strings.get('1013');

  // Attachments from __attach_version1.0_* child storages.
  const attachments: PostalAttachmentApi[] = [];
  const attachStorages = rootChildren
    .filter((entry) => entry.objectType === 1 && entry.name.startsWith('__attach_version1.0_'))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const attachStorage of attachStorages) {
    if (attachments.length >= MAX_MSG_ATTACHMENTS) break;
    const attachChildren = archive.listChildren(attachStorage.id);
    const streams = readPropertyStreams(archive, attachChildren, codepage, ATTACH_STREAM_IDS);
    const content = streams.binaries.get('3701');
    if (!content) continue;
    const filename = streams.strings.get('3707') || streams.strings.get('3704') || streams.strings.get('3001') || '';
    const mimeType = streams.strings.get('370E') || 'application/octet-stream';
    attachments.push({ filename, mimeType, content });
  }

  return {
    ...(from ? { from } : {}),
    to,
    cc,
    ...(subject !== undefined ? { subject } : {}),
    ...(date !== undefined ? { date } : {}),
    ...(text !== undefined ? { text } : {}),
    ...(html !== undefined ? { html } : {}),
    attachments,
  };
}
