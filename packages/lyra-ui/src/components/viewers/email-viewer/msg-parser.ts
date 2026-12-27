import { parseCfbf, stripTrailingNulls, type CfbfArchive, type CfbfDirectoryEntry } from '../../../internal/cfbf.js';
import type { PostalAddressApi, PostalAttachmentApi, PostalMessageApi } from './email-loader.js';

const MAX_MSG_ATTACHMENTS = 500;
const MAX_MSG_RECIPIENTS = 10_000;
const MAX_MSG_ADDRESS_CHARS = 4_096;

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

/** A name without the quotes around it; `null` when they do not enclose all of it. */
function unquotedName(name: string): string | null {
  const quoted = /^\x22((?:[^\x22\\]|\\[^])*)\x22$/.exec(name);
  if (quoted) return quoted[1]!.replace(/\\([^])/g, '$1').trim();
  return /^'[^]*'$/.test(name) && name.length > 1 ? name.slice(1, -1).trim() : null;
}

/** `<address>` at the end, with quoted words in the part before the `@`. */
const QUOTED_ANGLE_ADDRESS =
  /<((?:\x22(?:[^\x22\\]|\\[^])*\x22|[^<>\s\x22\\@.]+)(?:\.(?:\x22(?:[^\x22\\]|\\[^])*\x22|[^<>\s\x22\\@.]+))*@[^<>\s\x22]+)>$/;
/** The same for any other text that has a sign on both sides of the `@`. */
const ANGLE_ADDRESS = /<([^<>\s@]+@[^<>\s\x22]+)>$/;

function parseDisplayAddress(raw: string): PostalAddressApi | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const bounded = trimmed.length > MAX_MSG_ADDRESS_CHARS
    ? trimmed.slice(0, MAX_MSG_ADDRESS_CHARS).trimEnd()
    : trimmed;
  if (!bounded) return undefined;
  const angle = QUOTED_ANGLE_ADDRESS.exec(bounded) ?? ANGLE_ADDRESS.exec(bounded);
  if (angle) {
    const address = angle[1]!;
    const written = bounded.slice(0, angle.index).trim();
    // A single quote mark at one end is a leftover, not part of the name, but after a digit it is an inch mark.
    const name = unquotedName(written) ?? written.replace(/^\x22([^\x22]*)$|^([^\x22]*[^\x22\d])\x22$/, '$1$2').trim();
    return name ? { name, address } : { address };
  }
  if (bounded.includes('@')) return { address: bounded };
  const name = unquotedName(bounded) ?? bounded;
  return name ? { name } : undefined;
}

/** Splits recipients at `;` and `,` outside quotes. A quote opens only at the start of a word or after a dot, so an
 *  inch mark does not, and one that never closes is an ordinary character. */
function* displayParts(raw: string): Generator<string> {
  const quote = /\x22(?:[^\x22\\]|\\[^])*\x22/y;
  let start = 0;
  let closes = true;
  for (let index = 0; index < raw.length; index += 1) {
    const character = raw[index]!;
    if (character === ';' || character === ',') {
      yield raw.slice(start, index);
      start = index + 1;
    } else if (closes && character === '"' && (index === start || /[\s<(.]/.test(raw[index - 1]!))) {
      quote.lastIndex = index;
      closes = quote.test(raw);
      if (closes) index = quote.lastIndex - 1;
    }
  }
  yield raw.slice(start);
}

function parseDisplayList(raw: string | undefined): PostalAddressApi[] {
  if (!raw) return [];
  const list: PostalAddressApi[] = [];
  for (const part of displayParts(raw)) {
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
  const archive = parseCfbf(buffer, 'Outlook .msg');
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
