import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hasCfbfMagic, parseMsgBuffer } from './msg-parser.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import type { LyraEmailAttachmentOpenDetail, LyraEmailViewer } from '../../lr-email-viewer.js';
import '../../lr-email-viewer.js';

// -- Minimal OLE2 / CFBF writer for synthetic .msg test fixtures ----------------------------------

const END_OF_CHAIN = 0xfffffffe;
const FREE_SECTOR = 0xffffffff;
const FAT_SECTOR = 0xfffffffd;
const NO_STREAM = 0xffffffff;

interface CfbfNodeSpec {
  name: string;
  type: 1 | 2 | 5;
  data?: Uint8Array;
  children?: CfbfNodeSpec[];
}

function encodeUtf16Le(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < text.length; i += 1) view.setUint16(i * 2, text.charCodeAt(i), true);
  return out;
}

function encodePropsStream(headerSize: number, entries: Array<{ tag: number; low: number; high?: number } | { tag: number; filetime: bigint }>): Uint8Array {
  const out = new Uint8Array(headerSize + entries.length * 16);
  const view = new DataView(out.buffer);
  entries.forEach((entry, index) => {
    const base = headerSize + index * 16;
    view.setUint32(base, entry.tag, true);
    if ('filetime' in entry) {
      view.setBigUint64(base + 8, entry.filetime, true);
    } else {
      view.setInt32(base + 8, entry.low, true);
      if (entry.high !== undefined) view.setInt32(base + 12, entry.high, true);
    }
  });
  return out;
}

interface CfbfBuildOptions {
  majorVersion?: 3 | 4;
  balanced?: boolean;
  useDifat?: boolean;
}

function buildCfbf(rootChildren: CfbfNodeSpec[], versionOrOpts: 3 | 4 | CfbfBuildOptions = 3): ArrayBuffer {
  const opts: CfbfBuildOptions = typeof versionOrOpts === 'number' ? { majorVersion: versionOrOpts } : versionOrOpts;
  const majorVersion = opts.majorVersion ?? 3;
  const sectorShift = majorVersion === 4 ? 12 : 9;
  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 64;
  const miniCutoff = 4096;

  interface FlatNode {
    id: number;
    name: string;
    type: 1 | 2 | 5;
    data: Uint8Array;
    left: number;
    right: number;
    child: number;
    startSector: number;
    size: number;
  }

  const nodes: FlatNode[] = [];
  const linkBalanced = (ids: number[]): number => {
    if (ids.length === 0) return NO_STREAM;
    const mid = ids.length >>> 1;
    const rootId = ids[mid]!;
    nodes[rootId]!.left = linkBalanced(ids.slice(0, mid));
    nodes[rootId]!.right = linkBalanced(ids.slice(mid + 1));
    return rootId;
  };
  const addNode = (spec: CfbfNodeSpec): number => {
    const id = nodes.length;
    nodes.push({
      id,
      name: spec.name,
      type: spec.type,
      data: spec.data ?? new Uint8Array(0),
      left: NO_STREAM,
      right: NO_STREAM,
      child: NO_STREAM,
      startSector: END_OF_CHAIN,
      size: spec.data?.byteLength ?? 0,
    });
    const childSpecs = spec.children ?? [];
    if (childSpecs.length > 0) {
      const childIds = childSpecs.map((child) => addNode(child));
      if (opts.balanced) {
        nodes[id]!.child = linkBalanced(childIds);
      } else {
        nodes[id]!.child = childIds[0]!;
        for (let i = 0; i < childIds.length - 1; i += 1) {
          nodes[childIds[i]!]!.right = childIds[i + 1]!;
        }
      }
    }
    return id;
  };

  addNode({ name: 'Root Entry', type: 5, children: rootChildren });

  // Build mini-stream and mini-FAT for streams < miniCutoff.
  const miniChunks: Uint8Array[] = [];
  const miniFat: number[] = [];
  let miniSectorCursor = 0;
  for (const node of nodes) {
    if (node.type !== 2 || node.size === 0 || node.size >= miniCutoff) continue;
    const needed = Math.ceil(node.size / miniSectorSize);
    node.startSector = miniSectorCursor;
    for (let i = 0; i < needed; i += 1) {
      const sector = new Uint8Array(miniSectorSize);
      const start = i * miniSectorSize;
      sector.set(node.data.subarray(start, Math.min(node.size, start + miniSectorSize)));
      miniChunks.push(sector);
      miniFat.push(i === needed - 1 ? END_OF_CHAIN : miniSectorCursor + 1);
      miniSectorCursor += 1;
    }
  }
  const miniStreamBytes = new Uint8Array(miniChunks.length * miniSectorSize);
  miniChunks.forEach((chunk, index) => miniStreamBytes.set(chunk, index * miniSectorSize));

  // Allocate regular sectors: regular streams, mini-stream, mini-FAT, directory, then FAT.
  const sectors: Uint8Array[] = [];
  const fat: number[] = [];
  const allocChain = (data: Uint8Array): number => {
    if (data.byteLength === 0) return END_OF_CHAIN;
    const needed = Math.ceil(data.byteLength / sectorSize);
    const first = sectors.length;
    for (let i = 0; i < needed; i += 1) {
      const sec = new Uint8Array(sectorSize);
      const start = i * sectorSize;
      sec.set(data.subarray(start, Math.min(data.byteLength, start + sectorSize)));
      sectors.push(sec);
      fat.push(i === needed - 1 ? END_OF_CHAIN : first + i + 1);
    }
    return first;
  };

  for (const node of nodes) {
    if (node.type !== 2 || node.size < miniCutoff) continue;
    node.startSector = allocChain(node.data);
  }
  if (miniStreamBytes.byteLength > 0) {
    nodes[0]!.startSector = allocChain(miniStreamBytes);
    nodes[0]!.size = miniStreamBytes.byteLength;
  }

  let firstMiniFat = END_OF_CHAIN;
  let numMiniFatSectors = 0;
  if (miniFat.length > 0) {
    const miniFatBytes = new Uint8Array(Math.ceil((miniFat.length * 4) / sectorSize) * sectorSize);
    const mfView = new DataView(miniFatBytes.buffer);
    for (let i = 0; i < miniFatBytes.byteLength / 4; i += 1) {
      mfView.setUint32(i * 4, i < miniFat.length ? miniFat[i]! : FREE_SECTOR, true);
    }
    firstMiniFat = allocChain(miniFatBytes);
    numMiniFatSectors = miniFatBytes.byteLength / sectorSize;
  }

  // Serialize directory entries (128 bytes each).
  const dirSectors = Math.ceil((nodes.length * 128) / sectorSize);
  const dirBytes = new Uint8Array(dirSectors * sectorSize);
  const dirView = new DataView(dirBytes.buffer);
  nodes.forEach((node, index) => {
    const base = index * 128;
    const nameBytes = encodeUtf16Le(`${node.name}\u0000`);
    dirBytes.set(nameBytes.subarray(0, 64), base);
    dirView.setUint16(base + 64, Math.min(64, nameBytes.byteLength), true);
    dirBytes[base + 66] = node.type;
    dirBytes[base + 67] = 1; // black
    dirView.setUint32(base + 68, node.left, true);
    dirView.setUint32(base + 72, node.right, true);
    dirView.setUint32(base + 76, node.child, true);
    dirView.setUint32(base + 116, node.startSector, true);
    dirView.setUint32(base + 120, node.size, true);
  });
  const firstDirSector = allocChain(dirBytes);

  // Allocate optional DIFAT sector + FAT sectors.
  const entriesPerFatSector = sectorSize / 4;
  let numFatSectors = opts.useDifat ? 2 : 1;
  while (Math.ceil((sectors.length + numFatSectors + (opts.useDifat ? 1 : 0)) / entriesPerFatSector) > numFatSectors) {
    numFatSectors += 1;
  }
  const fatSectorIds: number[] = [];
  for (let i = 0; i < numFatSectors; i += 1) {
    fatSectorIds.push(sectors.length);
    sectors.push(new Uint8Array(sectorSize));
    fat.push(FAT_SECTOR);
  }
  let firstDifatSector = END_OF_CHAIN;
  let numDifatSectors = 0;
  if (opts.useDifat) {
    firstDifatSector = sectors.length;
    numDifatSectors = 1;
    const difatSec = new Uint8Array(sectorSize);
    const dv = new DataView(difatSec.buffer);
    const perDifat = entriesPerFatSector - 1;
    // Leave slot 0 FREE_SECTOR and put remaining FAT sector IDs starting at slot 1.
    dv.setUint32(0, FREE_SECTOR, true);
    for (let i = 1; i < perDifat; i += 1) {
      dv.setUint32(i * 4, i < fatSectorIds.length ? fatSectorIds[i]! : FREE_SECTOR, true);
    }
    dv.setUint32(perDifat * 4, END_OF_CHAIN, true);
    sectors.push(difatSec);
    fat.push(0xfffffffc); // DIFAT sector marker
  }
  for (let i = 0; i < numFatSectors; i += 1) {
    const sec = sectors[fatSectorIds[i]!]!;
    const v = new DataView(sec.buffer);
    for (let j = 0; j < entriesPerFatSector; j += 1) {
      const idx = i * entriesPerFatSector + j;
      v.setUint32(j * 4, idx < fat.length ? fat[idx]! : FREE_SECTOR, true);
    }
  }

  // Write CFBF header.
  const totalBytes = (1 + sectors.length) * sectorSize;
  const out = new Uint8Array(totalBytes);
  const header = new DataView(out.buffer);
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  header.setUint16(24, 0x003e, true);
  header.setUint16(26, majorVersion, true);
  header.setUint16(28, 0xfffe, true);
  header.setUint16(30, sectorShift, true);
  header.setUint16(32, 6, true);
  header.setUint32(40, majorVersion === 4 ? dirSectors : 0, true);
  header.setUint32(44, numFatSectors, true);
  header.setUint32(48, firstDirSector, true);
  header.setUint32(56, miniCutoff, true);
  header.setUint32(60, firstMiniFat, true);
  header.setUint32(64, numMiniFatSectors, true);
  header.setUint32(68, firstDifatSector, true);
  header.setUint32(72, numDifatSectors, true);
  const inlineFatLimit = opts.useDifat ? 1 : fatSectorIds.length;
  for (let i = 0; i < 109; i += 1) {
    header.setUint32(76 + i * 4, i < inlineFatLimit ? fatSectorIds[i]! : FREE_SECTOR, true);
  }
  sectors.forEach((sec, index) => out.set(sec, (index + 1) * sectorSize));
  return out.buffer;
}

function makeRichMsg(options: { majorVersion?: 3 | 4; htmlBody?: string; textBody?: string } = {}): ArrayBuffer {
  // 2024-03-15T12:00:00.000Z in Windows FILETIME ticks
  const submitFiletime = (BigInt(Date.UTC(2024, 2, 15, 12, 0, 0)) + 11_644_473_600_000n) * 10_000n;
  const htmlMarkup = options.htmlBody ?? '<p>Hello <strong>Team</strong><script>window.__xss=1</script><img src="x" onerror="window.__xss=2"></p>';
  const largeAttachBytes = new Uint8Array(5000);
  largeAttachBytes.fill(0x41);
  const children: CfbfNodeSpec[] = [
    {
      name: '__properties_version1.0',
      type: 2,
      data: encodePropsStream(32, [
        { tag: 0x3fde0003, low: 65_001 },
        { tag: 0x00390040, filetime: submitFiletime },
      ]),
    },
    { name: '__substg1.0_0037001F', type: 2, data: encodeUtf16Le('Quarterly Review\u0000') },
    { name: '__substg1.0_0C1A001F', type: 2, data: encodeUtf16Le('Ada Lovelace\u0000') },
    { name: '__substg1.0_5D01001F', type: 2, data: encodeUtf16Le('ada@example.test\u0000') },
    { name: '__substg1.0_10130102', type: 2, data: new TextEncoder().encode(htmlMarkup) },
    ...(options.textBody !== undefined
      ? [{ name: '__substg1.0_1000001F', type: 2 as const, data: encodeUtf16Le(options.textBody) }]
      : []),
    {
      name: '__recip_version1.0_#00000000',
      type: 1,
      children: [
        { name: '__properties_version1.0', type: 2, data: encodePropsStream(8, [{ tag: 0x0c150003, low: 1 }]) },
        { name: '__substg1.0_3001001F', type: 2, data: encodeUtf16Le('Grace Hopper') },
        { name: '__substg1.0_39FE001F', type: 2, data: encodeUtf16Le('grace@example.test') },
      ],
    },
    {
      name: '__recip_version1.0_#00000001',
      type: 1,
      children: [
        { name: '__properties_version1.0', type: 2, data: encodePropsStream(8, [{ tag: 0x0c150003, low: 2 }]) },
        { name: '__substg1.0_3001001F', type: 2, data: encodeUtf16Le('Alan Turing') },
        { name: '__substg1.0_3003001E', type: 2, data: new TextEncoder().encode('alan@example.test') },
      ],
    },
    {
      name: '__attach_version1.0_#00000000',
      type: 1,
      children: [
        { name: '__substg1.0_3707001F', type: 2, data: encodeUtf16Le('report.txt') },
        { name: '__substg1.0_370E001F', type: 2, data: encodeUtf16Le('text/plain') },
        { name: '__substg1.0_37010102', type: 2, data: largeAttachBytes },
      ],
    },
    // Embedded sub-message storage without binary 37010102 is skipped cleanly.
    {
      name: '__attach_version1.0_#00000001',
      type: 1,
      children: [
        { name: '__substg1.0_3707001F', type: 2, data: encodeUtf16Le('nested.msg') },
      ],
    },
  ];
  return buildCfbf(children, options.majorVersion ?? 3);
}

describe('msg-parser unit tests', () => {
  it('parses UTF-16LE and ASCII properties, recipients (To/Cc), FILETIME date, HTML/text bodies, attachments, and CFBF v4', () => {
    const v3 = makeRichMsg({ majorVersion: 3, textBody: 'Plain fallback' });
    expect(hasCfbfMagic(new Uint8Array(v3))).to.equal(true);
    expect(hasCfbfMagic(new Uint8Array([1, 2, 3]))).to.equal(false);

    const parsed = parseMsgBuffer(v3);
    expect(parsed.subject).to.equal('Quarterly Review');
    expect(parsed.from).to.deep.equal({ name: 'Ada Lovelace', address: 'ada@example.test' });
    expect(parsed.to).to.deep.equal([{ name: 'Grace Hopper', address: 'grace@example.test' }]);
    expect(parsed.cc).to.deep.equal([{ name: 'Alan Turing', address: 'alan@example.test' }]);
    expect(parsed.date).to.equal('2024-03-15T12:00:00.000Z');
    expect(parsed.text).to.equal('Plain fallback');
    expect(parsed.html).to.include('<strong>Team</strong>');
    expect(parsed.attachments?.length).to.equal(1);
    expect(parsed.attachments![0]!.filename).to.equal('report.txt');
    expect(parsed.attachments![0]!.mimeType).to.equal('text/plain');
    expect((parsed.attachments![0]!.content as Uint8Array).byteLength).to.equal(5000);

    // CFBF v4 (4096-byte sectors) parses identically.
    const v4 = parseMsgBuffer(makeRichMsg({ majorVersion: 4 }));
    expect(v4.subject).to.equal('Quarterly Review');
    expect(v4.attachments?.length).to.equal(1);
  });

  it('falls back to transport headers, display To/Cc, Windows-1252 codepage, and BOM-prefixed HTML', () => {
    const win1252Bytes = new Uint8Array([0x43, 0x61, 0x66, 0xe9]); // "Café" in cp1252
    const utf16Html = new Uint8Array(2 + 20);
    utf16Html.set([0xff, 0xfe], 0);
    utf16Html.set(encodeUtf16Le('<p>Hi!</p>'), 2);
    const buffer = buildCfbf([
      {
        name: '__properties_version1.0',
        type: 2,
        data: encodePropsStream(32, [{ tag: 0x3fde0003, low: 1252 }]),
      },
      { name: '__substg1.0_0037001E', type: 2, data: win1252Bytes },
      { name: '__substg1.0_007D001E', type: 2, data: new TextEncoder().encode('From: "Sender" <sender@example.test>\r\nDate: Fri, 15 Mar 2024\r\n 12:00:00 +0000\r\n') },
      { name: '__substg1.0_0E04001E', type: 2, data: new TextEncoder().encode('Alice <alice@example.test>; bob@example.test') },
      { name: '__substg1.0_0E03001E', type: 2, data: new TextEncoder().encode('Carol') },
      { name: '__substg1.0_10130102', type: 2, data: utf16Html },
    ]);
    const parsed = parseMsgBuffer(buffer);
    expect(parsed.subject).to.equal('Café');
    expect(parsed.from).to.deep.equal({ name: 'Sender', address: 'sender@example.test' });
    expect(parsed.to).to.deep.equal([{ name: 'Alice', address: 'alice@example.test' }, { address: 'bob@example.test' }]);
    expect(parsed.cc).to.deep.equal([{ name: 'Carol' }]);
    expect(parsed.date).to.equal('Fri, 15 Mar 2024 12:00:00 +0000');
    expect(parsed.html).to.equal('<p>Hi!</p>');
  });

  it('rejects corrupt, truncated, looping FAT/Mini-FAT, and cyclic directory-tree structures', () => {
    // Truncated / non-CFBF
    expect(() => parseMsgBuffer(new Uint8Array([1, 2, 3, 4]).buffer)).to.throw();

    // Corrupt byte order / version
    const badHeader = new Uint8Array(makeRichMsg());
    new DataView(badHeader.buffer).setUint16(26, 99, true);
    expect(() => parseMsgBuffer(badHeader.buffer)).to.throw();

    // Cyclic FAT chain on directory sector
    const cyclicFat = new Uint8Array(makeRichMsg());
    const view = new DataView(cyclicFat.buffer);
    const firstDir = view.getUint32(48, true);
    const firstFatSector = view.getUint32(76, true);
    const fatOffset = (firstFatSector + 1) * 512;
    view.setUint32(fatOffset + firstDir * 4, firstDir, true);
    expect(() => parseMsgBuffer(cyclicFat.buffer)).to.throw(/cyclic|Invalid/i);

    // Cyclic directory sibling pointer
    const cyclicDir = new Uint8Array(makeRichMsg());
    const dView = new DataView(cyclicDir.buffer);
    const dirSec = dView.getUint32(48, true);
    const dirBase = (dirSec + 1) * 512;
    // Entry 1 rightSibling -> Entry 1 (self-loop)
    dView.setUint32(dirBase + 128 + 72, 1, true);
    expect(() => parseMsgBuffer(cyclicDir.buffer)).to.throw(/Cyclic/i);

    // Oversized stream declared in v4 high-size word triggers LyraResourceLimitError
    const v4Big = new Uint8Array(makeRichMsg({ majorVersion: 4 }));
    const v4View = new DataView(v4Big.buffer);
    const v4DirSec = v4View.getUint32(48, true);
    v4View.setUint32((v4DirSec + 1) * 4096 + 128 + 124, 1, true);
    expect(() => parseMsgBuffer(v4Big.buffer)).to.throw(LyraResourceLimitError);
  });

  it('handles codepage fallbacks, UTF-8 BOM and string HTML, DIFAT chains, balanced directory trees, zero-byte/slack streams, and fallback metadata', () => {
    // 8-byte non-CFBF signature exercises the byte-mismatch branch in hasCfbfMagic
    expect(hasCfbfMagic(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0x00, 0x00, 0x00, 0x00]))).to.equal(false);

    // 1. Minimal empty message: no __properties_version1.0, no mini-stream, no root children
    const emptyMsg = parseMsgBuffer(buildCfbf([]));
    expect(emptyMsg).to.deep.equal({ to: [], cc: [], attachments: [] });

    // 2. UTF-8 codepage with invalid UTF-8 string8 fallback to cp1252, UTF-8 BOM HTML, DIFAT chain, balanced tree,
    //    0-byte stream, unrelated stream id, truncated props, delivery date, sender/recipient/attachment fallbacks.
    const cp1252Cafe = new Uint8Array([0x43, 0x61, 0x66, 0xe9]); // invalid UTF-8 -> "Café" via cp1252
    const utf8BomHtml = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('<p>BOM</p>')]);
    const deliveryFiletime = (BigInt(Date.UTC(2025, 0, 2, 3, 4, 5)) + 11_644_473_600_000n) * 10_000n;
    const attachPayload = new Uint8Array(4096).fill(0x42);

    const difatAndFallbacks = buildCfbf([
      {
        name: '__properties_version1.0',
        type: 2,
        // Omit codepage -> defaults to 65_001; use PR_MESSAGE_DELIVERY_TIME (0x0E06)
        data: encodePropsStream(32, [{ tag: 0x0e060040, filetime: deliveryFiletime }]),
      },
      { name: '__substg1.0_0037001E', type: 2, data: cp1252Cafe },
      { name: '__substg1.0_0FFF001F', type: 2, data: encodeUtf16Le('ignored-prop') },
      { name: '__substg1.0_007D001E', type: 2, data: new TextEncoder().encode('From: <bare@example.test>\r\nDate:   \r\n') },
      { name: '__substg1.0_1000001F', type: 2, data: new Uint8Array(0) }, // 0-byte stream
      { name: '__substg1.0_10130102', type: 2, data: utf8BomHtml },
      // Recipients in reverse order + duplicate name + missing props + BCC (3) + empty + name-only + address-only
      {
        name: '__recip_version1.0_#00000002',
        type: 1,
        children: [
          { name: '__substg1.0_3001001F', type: 2, data: encodeUtf16Le('Name Only') },
        ],
      },
      {
        name: '__recip_version1.0_#00000001',
        type: 1,
        children: [
          { name: '__properties_version1.0', type: 2, data: encodePropsStream(8, [{ tag: 0x0c150003, low: 1 }]) },
          { name: '__substg1.0_39FE001F', type: 2, data: encodeUtf16Le('addr-only@example.test') },
        ],
      },
      {
        name: '__recip_version1.0_#00000001',
        type: 1,
        children: [
          { name: '__properties_version1.0', type: 2, data: encodePropsStream(8, [{ tag: 0x0c150003, low: 3 }]) }, // BCC skipped
          { name: '__substg1.0_3001001F', type: 2, data: encodeUtf16Le('Hidden Bcc') },
        ],
      },
      {
        name: '__recip_version1.0_#00000003',
        type: 1,
        children: [], // no name, no address -> skipped
      },
      // Attachments in reverse order + duplicate name covering 3704, 3001, '' filename fallbacks & default mimeType
      {
        name: '__attach_version1.0_#00000002',
        type: 1,
        children: [
          { name: '__substg1.0_3704001F', type: 2, data: encodeUtf16Le('short.bin') },
          { name: '__substg1.0_37010102', type: 2, data: attachPayload },
        ],
      },
      {
        name: '__attach_version1.0_#00000001',
        type: 1,
        children: [
          { name: '__substg1.0_3001001F', type: 2, data: encodeUtf16Le('display.dat') },
          { name: '__substg1.0_37010102', type: 2, data: new Uint8Array([1, 2, 3]) },
        ],
      },
      {
        name: '__attach_version1.0_#00000001',
        type: 1,
        children: [
          { name: '__substg1.0_37010102', type: 2, data: new Uint8Array([4, 5]) },
        ],
      },
    ], { balanced: true, useDifat: true });

    // Append a slack sector onto the 4096-byte regular attachment FAT chain to exercise `take <= 0` break.
    const withSlack = new Uint8Array(difatAndFallbacks.byteLength + 512);
    withSlack.set(new Uint8Array(difatAndFallbacks));
    const sv = new DataView(withSlack.buffer);
    const totalSecBefore = Math.floor((difatAndFallbacks.byteLength - 512) / 512);
    const fatSec0 = sv.getUint32(76, true);
    const fat0Off = (fatSec0 + 1) * 512;
    // Regular attachment starts at sector 0 and occupies 8 sectors (0..7); chain sector 7 -> new slack sector
    sv.setUint32(fat0Off + 7 * 4, totalSecBefore, true);
    sv.setUint32(fat0Off + totalSecBefore * 4, END_OF_CHAIN, true);

    const parsedDifat = parseMsgBuffer(withSlack.buffer);
    expect(parsedDifat.subject).to.equal('Café');
    expect(parsedDifat.from).to.deep.equal({ address: 'bare@example.test' });
    expect(parsedDifat.date).to.equal('2025-01-02T03:04:05.000Z');
    expect(parsedDifat.text).to.equal('');
    expect(parsedDifat.html).to.equal('<p>BOM</p>');
    expect(parsedDifat.to).to.deep.equal([{ address: 'addr-only@example.test' }, { name: 'Name Only' }]);
    expect(parsedDifat.cc).to.deep.equal([]);
    const attachSummary = (parsedDifat.attachments ?? []).map((a) => [a.filename, a.mimeType, (a.content as Uint8Array).byteLength]);
    expect(attachSummary[2]).to.deep.equal(['short.bin', 'application/octet-stream', 4096]);
    expect(attachSummary.slice(0, 2)).to.have.deep.members([
      ['display.dat', 'application/octet-stream', 3],
      ['', 'application/octet-stream', 2],
    ]);

    // 3. ISO-8859-1 (28591), unknown codepage (1250) with valid UTF-8 and invalid UTF-8 fallback,
    //    string HTML (1013001F), truncated __properties_version1.0, name-only sender (0042), and X.500 DN sender (0065).
    const isoMsg = parseMsgBuffer(buildCfbf([
      { name: '__properties_version1.0', type: 2, data: encodePropsStream(32, [{ tag: 0x3fde0003, low: 28_591 }]) },
      { name: '__substg1.0_0037001E', type: 2, data: cp1252Cafe },
      { name: '__substg1.0_0042001F', type: 2, data: encodeUtf16Le('Name Only Sender') },
      { name: '__substg1.0_1013001F', type: 2, data: encodeUtf16Le('<p>Unicode HTML</p>') },
    ]));
    expect(isoMsg.subject).to.equal('Café');
    expect(isoMsg.from).to.deep.equal({ name: 'Name Only Sender' });
    expect(isoMsg.html).to.equal('<p>Unicode HTML</p>');

    const otherCodepageMsg = parseMsgBuffer(buildCfbf([
      { name: '__properties_version1.0', type: 2, data: encodePropsStream(32, [{ tag: 0x3fde0003, low: 1250 }]) },
      { name: '__substg1.0_0037001E', type: 2, data: new TextEncoder().encode('Valid ✓') },
      { name: '__substg1.0_0065001E', type: 2, data: new TextEncoder().encode('/O=ORG/CN=USER') },
      { name: '__substg1.0_1000001E', type: 2, data: cp1252Cafe },
      // Partial UTF-8 BOM bytes (<3 bytes and mismatched 2nd/3rd byte) fall through to decodeString8
      { name: '__substg1.0_10130102', type: 2, data: new Uint8Array([0xef, 0xbb, 0x41]) },
    ]));
    expect(otherCodepageMsg.subject).to.equal('Valid ✓');
    expect(otherCodepageMsg.from).to.deep.equal({ address: '/O=ORG/CN=USER' });
    expect(otherCodepageMsg.text).to.equal('Café');
    expect(otherCodepageMsg.html).to.equal('ï»A');

    // Truncated __properties_version1.0 (< 32 bytes) and empty Date header return undefined date cleanly
    const truncPropsMsg = parseMsgBuffer(buildCfbf([
      { name: '__properties_version1.0', type: 2, data: new Uint8Array(8) },
      { name: '__substg1.0_007D001E', type: 2, data: new TextEncoder().encode('Date: \r\n') },
      { name: '__substg1.0_10130102', type: 2, data: new Uint8Array([0xef, 0x00, 0x00]) },
    ]));
    expect(truncPropsMsg.date).to.equal(undefined);
    expect(truncPropsMsg.html).to.equal('ï');

    // Short (< 3 bytes) HTML binary falls through both BOM checks
    const shortHtmlMsg = parseMsgBuffer(buildCfbf([
      { name: '__substg1.0_10130102', type: 2, data: new Uint8Array([0x3c, 0x70]) },
    ]));
    expect(shortHtmlMsg.html).to.equal('<p');
  });

  it('enforces CFBF size limits, directory depth limits, and recipient/attachment ceilings', () => {
    // 1. File size > MAX_MSG_BYTES (25 MiB + 1)
    expect(() => parseMsgBuffer(new ArrayBuffer(25 * 1024 * 1024 + 1))).to.throw(LyraResourceLimitError);

    // 2. Stream directory entry declaring size > MAX_MSG_BYTES without allocating 25 MiB
    const bigStreamBuf = new Uint8Array(buildCfbf([
      { name: '__substg1.0_0037001F', type: 2, data: encodeUtf16Le('hi') },
    ]));
    const bView = new DataView(bigStreamBuf.buffer);
    const bDirSec = bView.getUint32(48, true);
    bView.setUint32((bDirSec + 1) * 512 + 128 + 120, 25 * 1024 * 1024 + 1, true);
    expect(() => parseMsgBuffer(bigStreamBuf.buffer)).to.throw(LyraResourceLimitError);

    // 3. Degenerate directory sibling chain > MAX_MSG_TREE_DEPTH (128)
    const deepChildren: CfbfNodeSpec[] = Array.from({ length: 132 }, (_, i) => ({
      name: `x${i}`,
      type: 2,
      data: new Uint8Array(0),
    }));
    expect(() => parseMsgBuffer(buildCfbf(deepChildren, { balanced: false }))).to.throw(LyraResourceLimitError);

    // 4. Display recipient list (0E04) capped at MAX_MSG_RECIPIENTS (10_000)
    const manyDisplay = Array.from({ length: 10_005 }, (_, i) => `u${i}@x.co`).join(';');
    const cappedDisplay = parseMsgBuffer(buildCfbf([
      { name: '__substg1.0_0E04001E', type: 2, data: new TextEncoder().encode(manyDisplay) },
    ]));
    expect(cappedDisplay.to?.length).to.equal(10_000);

    // 5. Attachment storages capped at MAX_MSG_ATTACHMENTS (500) using a balanced BST
    const manyAttach: CfbfNodeSpec[] = Array.from({ length: 502 }, (_, i) => ({
      name: `__attach_version1.0_#${String(i).padStart(8, '0')}`,
      type: 1,
      children: [{ name: '__substg1.0_37010102', type: 2, data: new Uint8Array([1]) }],
    }));
    const cappedAttach = parseMsgBuffer(buildCfbf(manyAttach, { balanced: true }));
    expect(cappedAttach.attachments?.length).to.equal(500);

    // 6. Recipient storages capped at MAX_MSG_RECIPIENTS (10_000) via shared child stream in a balanced BST
    const recipCount = 10_002;
    const sharedRecips: CfbfNodeSpec[] = [
      {
        name: '__recip_version1.0_#00000000',
        type: 1,
        children: [{ name: '__substg1.0_39FE001E', type: 2, data: new TextEncoder().encode('r@x.co') }],
      },
      ...Array.from({ length: recipCount - 1 }, (_, i) => ({
        name: `__recip_version1.0_#${String(i + 1).padStart(8, '0')}`,
        type: 1 as const,
      })),
    ];
    const recipBuf = new Uint8Array(buildCfbf(sharedRecips, { balanced: true }));
    const rView = new DataView(recipBuf.buffer);
    const rDirSec = rView.getUint32(48, true);
    // Entry 1 is #00000000, Entry 2 is its __substg1.0_39FE001E stream; point entries 3..recipCount+1 childId -> 2.
    const rDirStart = (rDirSec + 1) * 512;
    const sharedChildId = rView.getUint32(rDirStart + 1 * 128 + 76, true);
    for (let idx = 3; idx <= recipCount + 1; idx += 1) {
      rView.setUint32(rDirStart + idx * 128 + 76, sharedChildId, true);
    }
    const cappedRecips = parseMsgBuffer(recipBuf.buffer);
    expect(cappedRecips.to?.length).to.equal(10_000);
  });

  it('rejects malformed CFBF headers, DIFAT chains, mini-FAT chains, bounds violations, and directory entries', () => {
    const baseMsg = () => new Uint8Array(makeRichMsg());

    // Bad byte order & bad miniSectorShift
    const badByteOrder = baseMsg();
    new DataView(badByteOrder.buffer).setUint16(28, 0xfeff, true);
    expect(() => parseMsgBuffer(badByteOrder.buffer)).to.throw();

    const badMiniShift = baseMsg();
    new DataView(badMiniShift.buffer).setUint16(32, 7, true);
    expect(() => parseMsgBuffer(badMiniShift.buffer)).to.throw();

    // CFBF v4 header (sectorSize = 4096) in a 512-byte buffer -> bytes.byteLength < sectorSize
    const shortV4 = new Uint8Array(512);
    shortV4.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
    const shortV4View = new DataView(shortV4.buffer);
    shortV4View.setUint16(26, 4, true);
    shortV4View.setUint16(28, 0xfffe, true);
    shortV4View.setUint16(30, 12, true);
    shortV4View.setUint16(32, 6, true);
    expect(() => parseMsgBuffer(shortV4.buffer)).to.throw();

    // Bad miniStreamCutoff (!== 4096)
    const badCutoff = baseMsg();
    new DataView(badCutoff.buffer).setUint32(56, 2048, true);
    expect(() => parseMsgBuffer(badCutoff.buffer)).to.throw();

    // numFatSectors === 0 and numFatSectors > totalFileSectors
    const zeroFat = baseMsg();
    new DataView(zeroFat.buffer).setUint32(44, 0, true);
    expect(() => parseMsgBuffer(zeroFat.buffer)).to.throw();

    const tooManyFat = baseMsg();
    new DataView(tooManyFat.buffer).setUint32(44, 99_999, true);
    expect(() => parseMsgBuffer(tooManyFat.buffer)).to.throw();

    // Sector index out of range
    const badSectorIdx = baseMsg();
    new DataView(badSectorIdx.buffer).setUint32(76, 9_999, true);
    expect(() => parseMsgBuffer(badSectorIdx.buffer)).to.throw(/out of range/i);

    // Cyclic DIFAT chain
    const cyclicDifat = new Uint8Array(buildCfbf(
      [{ name: '__substg1.0_0037001F', type: 2, data: encodeUtf16Le('Difat') }],
      { useDifat: true },
    ));
    const cdView = new DataView(cyclicDifat.buffer);
    const difatSecId = cdView.getUint32(68, true);
    cdView.setUint32(72, 2, true); // numDifatSectors = 2
    cdView.setUint32((difatSecId + 1) * 512 + 127 * 4, difatSecId, true); // self-loop
    expect(() => parseMsgBuffer(cyclicDifat.buffer)).to.throw(/Cyclic DIFAT/i);

    // Declared numFatSectors exceeds FAT sector entries found in header/DIFAT
    const missingFatEntry = baseMsg();
    const mfView = new DataView(missingFatEntry.buffer);
    mfView.setUint32(44, 2, true);
    expect(() => parseMsgBuffer(missingFatEntry.buffer)).to.throw();

    // Empty directory stream (firstDirSector = END_OF_CHAIN -> dirEntryCount === 0)
    const emptyDir = baseMsg();
    new DataView(emptyDir.buffer).setUint32(48, END_OF_CHAIN, true);
    expect(() => parseMsgBuffer(emptyDir.buffer)).to.throw();

    // Root directory entry missing root storage objectType (5)
    const badRoot = baseMsg();
    const brView = new DataView(badRoot.buffer);
    const brDirSec = brView.getUint32(48, true);
    badRoot[(brDirSec + 1) * 512 + 66] = 1;
    expect(() => parseMsgBuffer(badRoot.buffer)).to.throw(/root storage/i);

    // Cyclic / invalid mini-FAT chain (100-byte stream needing 2 mini-sectors where miniFat[0] -> 0)
    const cyclicMini = new Uint8Array(buildCfbf([
      { name: '__substg1.0_0037001F', type: 2, data: encodeUtf16Le('A'.repeat(60)) },
    ]));
    const cmView = new DataView(cyclicMini.buffer);
    const firstMiniFat = cmView.getUint32(60, true);
    cmView.setUint32((firstMiniFat + 1) * 512, 0, true);
    expect(() => parseMsgBuffer(cyclicMini.buffer)).to.throw(/mini-FAT/i);

    // Mini-stream bounds exceeded (root mini-stream size shrunk below mini-sector offset)
    const miniBounds = new Uint8Array(buildCfbf([
      { name: '__substg1.0_0037001F', type: 2, data: encodeUtf16Le('A'.repeat(60)) },
    ]));
    const mbView = new DataView(miniBounds.buffer);
    const mbDirSec = mbView.getUint32(48, true);
    mbView.setUint32((mbDirSec + 1) * 512 + 120, 64, true); // root.size = 64 < 120 bytes needed
    expect(() => parseMsgBuffer(miniBounds.buffer)).to.throw(/Mini-stream bounds/i);

    // Truncated regular FAT stream (stream size 5000 >= 4096, FAT chain cut after 1 sector)
    const truncFat = new Uint8Array(buildCfbf([
      { name: '__substg1.0_1000001F', type: 2, data: encodeUtf16Le('B'.repeat(2500)) },
    ]));
    const tfView = new DataView(truncFat.buffer);
    const tfFatSec = tfView.getUint32(76, true);
    tfView.setUint32((tfFatSec + 1) * 512, END_OF_CHAIN, true);
    expect(() => parseMsgBuffer(truncFat.buffer)).to.throw(/Truncated FAT/i);
  });
});

describe('lr-email-viewer .msg integration', () => {
  it('renders a .msg message, sanitizes HTML unconditionally, supports search, and emits immutable attachment Blobs', async () => {
    const msgBuffer = makeRichMsg();
    const original = window.fetch;
    window.fetch = async () => new Response(msgBuffer, { headers: { 'content-type': 'application/vnd.ms-outlook' } });
    try {
      const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer name="Quarterly.msg"></lr-email-viewer>`);
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/quarterly.msg';
      await loaded;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="body-html"]') !== null, 'msg html body');

      expect(el.shadowRoot!.querySelector('[part="subject"]')?.textContent).to.equal('Quarterly Review');
      expect(el.shadowRoot!.querySelector('[part="from"]')?.textContent).to.include('ada@example.test');
      expect(el.shadowRoot!.querySelector('[part="to"]')?.textContent).to.include('grace@example.test');
      expect(el.shadowRoot!.querySelector('[part="to"]')?.textContent).to.include('alan@example.test');

      // Sanitization stripped script and onerror handler.
      const bodyHtml = el.shadowRoot!.querySelector('[part="body-html"]')!;
      expect(bodyHtml.querySelector('script') === null).to.equal(true);
      expect(bodyHtml.innerHTML).not.to.include('onerror');
      expect((window as unknown as { __xss?: unknown }).__xss).to.equal(undefined);
      expect(bodyHtml.textContent).to.include('Hello Team');

      // Search works on rendered .msg content.
      expect(await el.search('Team')).to.equal(1);

      // Attachment opens with immutable Blob snapshot.
      const attachButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="attachment-button"]')!;
      expect(attachButton.textContent).to.include('report.txt');
      const opened = oneEvent(el, 'lr-attachment-open') as Promise<CustomEvent<LyraEmailAttachmentOpenDetail>>;
      attachButton.click();
      const event = await opened;
      expect(event.detail.attachment.filename).to.equal('report.txt');
      expect(event.detail.attachment.mimeType).to.equal('text/plain');
      expect(event.detail.attachment.content?.size).to.equal(5000);
    } finally {
      window.fetch = original;
    }
  });

  it('detects CFBF magic bytes on a generic URL without a .msg extension and fails closed on corrupt .msg input', async () => {
    const msgBuffer = makeRichMsg({ textBody: 'Detected by magic' });
    const original = window.fetch;
    try {
      window.fetch = async () => new Response(msgBuffer, { headers: { 'content-type': 'application/octet-stream' } });
      const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer></lr-email-viewer>`);
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/download/42';
      await loaded;
      expect(el.shadowRoot!.querySelector('[part="subject"]')?.textContent).to.equal('Quarterly Review');

      window.fetch = async () => new Response(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]), {
        headers: { 'content-type': 'application/vnd.ms-outlook' },
      });
      const failed = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/corrupt.msg';
      await failed;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'msg error');
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Failed to load document.');
    } finally {
      window.fetch = original;
    }
  });
});
