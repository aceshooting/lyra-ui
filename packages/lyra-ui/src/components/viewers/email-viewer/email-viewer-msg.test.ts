import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { parseMsgBuffer } from './msg-parser.js';
import { hasCfbfMagic } from '../../../internal/file-signatures.js';
import { buildCfbf, encodeUtf16Le, END_OF_CHAIN, type CfbfNodeSpec } from '../../../../test/cfbf-fixture.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import type { LyraEmailAttachmentOpenDetail, LyraEmailViewer } from '../../lr-email-viewer.js';
import '../../lr-email-viewer.js';
import { clearEmailDepsCache, postalMime } from './email-loader.js';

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

  it('keeps a quoted name with a separator in one display recipient', () => {
    const display = (text: string) => parseMsgBuffer(buildCfbf([
      { name: '__substg1.0_0E04001E', type: 2, data: new TextEncoder().encode(text) },
    ])).to;
    expect(display('"Smith, Bob" <bob@example.test>; "Doe; Jane" <jane@example.test>, Carol')).to.deep.equal([
      { name: 'Smith, Bob', address: 'bob@example.test' }, { name: 'Doe; Jane', address: 'jane@example.test' }, { name: 'Carol' },
    ]);
    expect(display('"Open; Bob <bob@example.test>'), 'a quote that never closes').to.deep.equal([
      { name: '"Open' }, { name: 'Bob', address: 'bob@example.test' },
    ]);
    expect(display('Bob "The, Boss" Smith <b@x.test>; Jane Doe <j@x.test>'), 'quotes inside a name').to.deep.equal([
      { name: 'Bob "The, Boss" Smith', address: 'b@x.test' }, { name: 'Jane Doe', address: 'j@x.test' },
    ]);
    expect(display('"Smith, Bob" <"a,b"@x.test>; "Smith, \\"Bob\\"" <b@x.test>, "Doe; Jane"'), 'a quoted address and escaped quotes').to.deep.equal([
      { name: 'Smith, Bob', address: '"a,b"@x.test' }, { name: 'Smith, "Bob"', address: 'b@x.test' }, { name: 'Doe; Jane' },
    ]);
    expect(display('Pipe 5" <p@x.test>; Pipe 6" <q@x.test>; Bob" <b@x.test>'), 'inch marks, and a leftover quote').to.deep.equal([
      { name: 'Pipe 5"', address: 'p@x.test' }, { name: 'Pipe 6"', address: 'q@x.test' }, { name: 'Bob', address: 'b@x.test' },
    ]);
    expect(display('"Smith, Jane" <"a<b"@x.test>; "Doe <VIP>" <"a> b"@x.test>; Al <x."c<d,e"@x.test>'), 'angle brackets in quotes').to.deep.equal([
      { name: 'Smith, Jane', address: '"a<b"@x.test' }, { name: 'Doe <VIP>', address: '"a> b"@x.test' }, { name: 'Al', address: 'x."c<d,e"@x.test' },
    ]);
    expect(display('foo."bar,baz"@x.test; bob@x.test'), 'a quoted word after a dot').to.deep.equal([
      { address: 'foo."bar,baz"@x.test' }, { address: 'bob@x.test' },
    ]);
    expect(display('"Smith, Jane" <"a@b">; Al <@x.test>; Bo <b..c@x.test>'), 'no domain, no local part, two dots').to.deep.equal([
      { address: '"Smith, Jane" <"a@b">' }, { address: 'Al <@x.test>' }, { name: 'Bo', address: 'b..c@x.test' },
    ]);
    expect(display(`"${'\\"'.repeat(100_000)}; Bob <b@x.test>`).at(-1), 'many quotes that never close').to.deep.equal({ name: 'Bob', address: 'b@x.test' });
  });

  it('reads long hostile addresses in linear time', () => {
    const parse = (part: string, length: number): number => {
      // Each recipient is read on its own and holds at most 4,096 characters.
      const list = Array.from({ length: 100 }, () => part.repeat(Math.ceil(length / part.length)).slice(0, length - 3) + '@x>').join('; ');
      const file = buildCfbf([{ name: '__substg1.0_0E04001E', type: 2, data: new TextEncoder().encode(list) }]);
      let best = Infinity;
      for (let run = 0; run < 3; run += 1) {
        const started = performance.now();
        parseMsgBuffer(file);
        best = Math.min(best, performance.now() - started);
      }
      return best;
    };
    for (const part of ['<"', '<"a', '<"\\"', '<\\"', '<"\\"<"', '<', '"', '<a.', 'a.', '<a@', '<"a".', '<a."b".', '<"a"@', '\\']) {
      // Quadratic work takes 256 times as long for text 16 times as long, linear work 16 times.
      const short = parse(part, 256);
      expect(parse(part, 4_096), part).to.be.lessThan(Math.max(short, 2) * 80);
    }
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

  it('parses long whitespace-padded headers and display recipient streams in linear time with bounded address length', () => {
    const padding = ' '.repeat(200_000);
    const longName = 'A'.repeat(6_000);
    const buf = buildCfbf([
      {
        name: '__substg1.0_007D001E',
        type: 2,
        data: new TextEncoder().encode(`From: ${longName}${padding}<not-closed\r\n`),
      },
      {
        name: '__substg1.0_0E04001E',
        type: 2,
        data: new TextEncoder().encode(`${padding}<bad-addr>; "Ada" <ada@example.test>`),
      },
    ]);
    const started = performance.now();
    const parsed = parseMsgBuffer(buf);
    const elapsed = performance.now() - started;
    expect(elapsed).to.be.below(500);
    expect((parsed.from?.name ?? '').length).to.be.at.most(4_096);
    expect(parsed.to).to.deep.include({ name: 'Ada', address: 'ada@example.test' });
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
      // The built-in Outlook parser must not depend on the peer that reads other messages.
      clearEmailDepsCache();
      postalMime.override(() => Promise.reject(new Error('not installed')));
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
      postalMime.override(undefined);
      window.fetch = original;
    }
  });
});
