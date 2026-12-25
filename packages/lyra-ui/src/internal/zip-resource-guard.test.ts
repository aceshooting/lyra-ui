import { expect } from '@open-wc/testing';
import JSZip from 'jszip';
import { expectResourceLimit } from '../../test/zip-fixtures.js';
import { assembleZip, zipEntry } from '../components/viewers/archive-viewer/fixtures/zip-builder.js';
import { LyraResourceLimitError } from './resource-loader.js';
import { ZipPartReader } from './zip-part-reader.js';
import {
  assertZipArchiveMetadataWithinLimits,
  assertZipArchiveWithinLimits,
  createXmlComplexityInspectorFactory,
  verifyZipEntries,
  type VerifiedZipEntry,
} from './zip-resource-guard.js';

function encodeUtf16(text: string, bigEndian: boolean, withBom: boolean): Uint8Array {
  const offset = withBom ? 2 : 0;
  const bytes = new Uint8Array(offset + text.length * 2);
  if (withBom) bytes.set(bigEndian ? [0xfe, 0xff] : [0xff, 0xfe], 0);
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    bytes[offset + index * 2] = bigEndian ? code >> 8 : code & 0xff;
    bytes[offset + index * 2 + 1] = bigEndian ? code & 0xff : code >> 8;
  }
  return bytes;
}

function encodeUtf32(text: string, bigEndian: boolean, withBom: boolean): Uint8Array {
  const offset = withBom ? 4 : 0;
  const bytes = new Uint8Array(offset + text.length * 4);
  if (withBom) bytes.set(bigEndian ? [0x00, 0x00, 0xfe, 0xff] : [0xff, 0xfe, 0x00, 0x00], 0);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < text.length; index += 1) {
    view.setUint32(offset + index * 4, text.charCodeAt(index), !bigEndian);
  }
  return bytes;
}

function prefixZip(source: ArrayBuffer, preamble: Uint8Array): ArrayBuffer {
  const original = new Uint8Array(source);
  const combined = new Uint8Array(preamble.byteLength + original.byteLength);
  combined.set(preamble, 0);
  combined.set(original, preamble.byteLength);
  const view = new DataView(combined.buffer);
  let endOffset = -1;
  for (let offset = combined.byteLength - 22; offset >= 0; offset -= 1) {
    if (
      view.getUint32(offset, true) === 0x06054b50 &&
      offset + 22 + view.getUint16(offset + 20, true) === combined.byteLength
    ) {
      endOffset = offset;
      break;
    }
  }
  expect(endOffset).to.be.greaterThan(0);
  const oldDirectoryOffset = view.getUint32(endOffset + 16, true);
  const newDirectoryOffset = oldDirectoryOffset + preamble.byteLength;
  view.setUint32(endOffset + 16, newDirectoryOffset, true);
  const count = view.getUint16(endOffset + 10, true);
  let offset = newDirectoryOffset;
  for (let index = 0; index < count; index += 1) {
    const localOffset = view.getUint32(offset + 42, true);
    view.setUint32(offset + 42, localOffset + preamble.byteLength, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return combined.buffer;
}

describe('zip-resource-guard XML encoding and archive boundary checks', () => {
  it('rejects UTF-16 and UTF-32 XML parts (with or without BOM, even split 1 byte per chunk)', () => {
    const xml = '<p:sld>' + '<a:t/>'.repeat(50) + '</p:sld>';
    const cases: Array<[string, Uint8Array]> = [
      ['UTF-16LE with BOM', encodeUtf16(xml, false, true)],
      ['UTF-16BE with BOM', encodeUtf16(xml, true, true)],
      ['BOM-less UTF-16LE', encodeUtf16(xml, false, false)],
      ['BOM-less UTF-16BE', encodeUtf16(xml, true, false)],
      ['BOM-less UTF-16LE with leading whitespace', encodeUtf16('  \n' + xml, false, false)],
      ['BOM-less UTF-16BE with leading whitespace', encodeUtf16('\t ' + xml, true, false)],
      ['UTF-16LE BOM with leading text', encodeUtf16('text<p/>', false, true)],
      ['UTF-32LE with BOM', encodeUtf32(xml, false, true)],
      ['UTF-32BE with BOM', encodeUtf32(xml, true, true)],
      ['BOM-less UTF-32LE', encodeUtf32(xml, false, false)],
      ['BOM-less UTF-32BE', encodeUtf32(xml, true, false)],
      ['UTF-16LE BOM followed by U+0100 (zero low byte) then tag', encodeUtf16('\u0100' + xml, false, true)],
      ['BOM-less UTF-16LE single leading space before tag', encodeUtf16(' ' + xml, false, false)],
      ['UTF-32LE BOM with leading whitespace before tag', encodeUtf32('  ' + xml, false, true)],
      ['UTF-32BE BOM with leading whitespace before tag', encodeUtf32('  ' + xml, true, true)],
      ['BOM-less UTF-32LE with leading whitespace', encodeUtf32(' \n' + xml, false, false)],
      ['BOM-less UTF-32BE with leading whitespace', encodeUtf32(' \t' + xml, true, false)],
      ['Truncated 2-byte UTF-16LE tag open', new Uint8Array([0x3c, 0x00])],
    ];

    for (const [label, payload] of cases) {
      for (const chunkSize of [payload.length, 1]) {
        const factory = createXmlComplexityInspectorFactory({
          includeEntry: () => true,
          maxNodes: 20,
        });
        const inspector = factory({
          name: 'ppt/slides/slide1.xml',
          compressedBytes: payload.length,
          uncompressedBytes: payload.length,
        })!;
        expect(() => {
          for (let offset = 0; offset < payload.length; offset += chunkSize) {
            inspector.write(payload.subarray(offset, offset + chunkSize));
          }
          inspector.close();
        }, `${label} (chunkSize=${chunkSize})`).to.throw(LyraResourceLimitError);
      }
    }

    // Non-XML payloads with leading whitespace/BOM/NUL patterns settle cleanly to done without throwing.
    const benignCases: Array<[string, Uint8Array]> = [
      ['UTF-16LE BOM + U+0100 plain text', encodeUtf16('\u0100plain', false, true)],
      ['BOM-less UTF-16LE single space + plain text', encodeUtf16(' A', false, false)],
      ['BOM-less UTF-16LE leading spaces + plain text', encodeUtf16('  plain', false, false)],
      ['BOM-less UTF-16BE leading spaces + plain text', encodeUtf16('  plain', true, false)],
      ['BOM-less UTF-32LE leading spaces + plain text', encodeUtf32('  plain', false, false)],
      ['BOM-less UTF-32BE leading spaces + plain text', encodeUtf32('  plain', true, false)],
      ['Two leading NULs followed by non-UTF32 bytes', new Uint8Array([0x00, 0x00, 0x01, 0x02, 0x03])],
    ];
    for (const [label, payload] of benignCases) {
      for (const chunkSize of [payload.length, 1]) {
        const factory = createXmlComplexityInspectorFactory({
          includeEntry: () => true,
          maxNodes: 20,
        });
        const inspector = factory({
          name: 'ppt/slides/slide1.xml',
          compressedBytes: payload.length,
          uncompressedBytes: payload.length,
        })!;
        expect(() => {
          for (let offset = 0; offset < payload.length; offset += chunkSize) {
            inspector.write(payload.subarray(offset, offset + chunkSize));
          }
          inspector.close();
        }, `${label} (chunkSize=${chunkSize})`).to.not.throw();
      }
    }
  });

  it('rejects NUL bytes and UTF-16 BOMs when rejectNonUtf8 is enabled while allowing valid UTF-8 with BOM', () => {
    const valid = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('<root><a/></root>')]);
    const okFactory = createXmlComplexityInspectorFactory({
      includeEntry: () => true,
      maxNodes: 10,
      rejectNonUtf8: true,
    });
    const okInspector = okFactory({ name: 'doc.xml', compressedBytes: valid.length, uncompressedBytes: valid.length })!;
    for (let index = 0; index < valid.length; index += 1) {
      okInspector.write(valid.subarray(index, index + 1));
    }
    okInspector.close();

    for (const bad of [
      new Uint8Array([0xff, 0xfe]),
      new Uint8Array([0xfe, 0xff]),
      new TextEncoder().encode('<root>\0</root>'),
    ]) {
      const factory = createXmlComplexityInspectorFactory({
        includeEntry: () => true,
        maxNodes: 10,
        rejectNonUtf8: true,
      });
      const inspector = factory({ name: 'doc.xml', compressedBytes: bad.length, uncompressedBytes: bad.length })!;
      expect(() => {
        inspector.write(bad);
        inspector.close();
      }).to.throw(LyraResourceLimitError);
    }
  });

  it('accepts prefixed ZIP archives when permissiveLayout is enabled and rejects them in strict mode', async () => {
    const zip = new JSZip();
    zip.file('app.py', 'print("hello")');
    const base = await zip.generateAsync({ type: 'arraybuffer', compression: 'STORE' });
    const preamble = new TextEncoder().encode('#!/usr/bin/env python3\n');
    const prefixed = prefixZip(base, preamble);

    expect(() => assertZipArchiveMetadataWithinLimits(prefixed, {
      description: 'archive',
      maxEntries: 10,
      maxUncompressedBytes: 10_000,
    })).to.throw(LyraResourceLimitError);

    const metadata = assertZipArchiveMetadataWithinLimits(prefixed, {
      description: 'archive',
      maxEntries: 10,
      maxUncompressedBytes: 10_000,
      permissiveLayout: true,
    });
    expect(metadata).to.not.equal(null);
    expect(metadata!.entries.map((entry) => entry.name)).to.deep.equal(['app.py']);

    await assertZipArchiveWithinLimits(prefixed, {
      description: 'archive',
      maxEntries: 10,
      maxUncompressedBytes: 10_000,
      permissiveLayout: true,
    });
  });

  it('enforces maxEntryBytes on verifiedEntries and STORE entries', async () => {
    const zip = new JSZip();
    const payload = 'x'.repeat(100);
    zip.file('entry.txt', payload);
    const source = await zip.generateAsync({ type: 'arraybuffer', compression: 'STORE' });
    const view = new DataView(source);
    const nameLength = view.getUint16(26, true);
    const extraLength = view.getUint16(28, true);
    const crc = view.getUint32(14, true);
    const verifiedEntries: VerifiedZipEntry[] = [{
      name: 'entry.txt',
      compressedBytes: 100,
      uncompressedBytes: 100,
      compression: 0,
      crc,
      localOffset: 0,
      dataOffset: 30 + nameLength + extraLength,
    }];

    await expectResourceLimit(() => assertZipArchiveWithinLimits(source, {
      description: 'DOCX',
      maxEntries: 10,
      maxUncompressedBytes: 10_000,
      maxEntryBytes: 10,
      verifiedEntries,
    }));

    // Also enforce maxEntryBytes against actual STORE bytes even if verifiedEntries forged a smaller uncompressedBytes.
    const forgedEntries: VerifiedZipEntry[] = [{
      ...verifiedEntries[0]!,
      uncompressedBytes: 5,
    }];
    await expectResourceLimit(() => assertZipArchiveWithinLimits(source, {
      description: 'DOCX',
      maxEntries: 10,
      maxUncompressedBytes: 10_000,
      maxEntryBytes: 10,
      verifiedEntries: forgedEntries,
    }));
  });

  it('enforces maxEntryBytes on DEFLATE entries, rejects corrupt DEFLATE payloads, and cleans up when aborted before inflation starts', async () => {
    const zip = new JSZip();
    zip.file('doc.xml', 'a'.repeat(500));
    const deflated = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    const view = new DataView(deflated);
    const nameLen = view.getUint16(26, true);
    const extraLen = view.getUint16(28, true);
    const compBytes = view.getUint32(18, true);
    const crc = view.getUint32(14, true);
    const dataOffset = 30 + nameLen + extraLen;

    // Forged small uncompressedBytes in verifiedEntries still hits maxEntryBytes during inflation.
    const forgedDeflate: VerifiedZipEntry[] = [{
      name: 'doc.xml',
      compressedBytes: compBytes,
      uncompressedBytes: 10,
      compression: 8,
      crc,
      localOffset: 0,
      dataOffset,
    }];
    await expectResourceLimit(() => assertZipArchiveWithinLimits(deflated, {
      description: 'DOCX',
      maxEntries: 10,
      maxUncompressedBytes: 10_000,
      maxEntryBytes: 50,
      verifiedEntries: forgedDeflate,
    }));

    // Corrupt DEFLATE bytes throw LyraResourceLimitError.
    const corrupted = deflated.slice(0);
    new Uint8Array(corrupted, dataOffset, compBytes).fill(0xff);
    await expectResourceLimit(() => assertZipArchiveWithinLimits(corrupted, {
      description: 'DOCX',
      maxEntries: 10,
      maxUncompressedBytes: 10_000,
    }));

    // Aborting inside createInspector right before measureDeflateOutput acquires a reader aborts cleanly.
    const controller = new AbortController();
    let caught: unknown;
    try {
      await assertZipArchiveWithinLimits(deflated, {
        description: 'DOCX',
        maxEntries: 10,
        maxUncompressedBytes: 10_000,
        signal: controller.signal,
        createInspector: () => {
          controller.abort();
          return undefined;
        },
      });
    } catch (error) {
      caught = error;
    }
    expect((caught as DOMException | undefined)?.name).to.equal('AbortError');
  });
});

it('reports an oversized verified entry and too many verified entries before reading them', async () => {
  const entry = { uncompressedBytes: 50 } as VerifiedZipEntry;
  const limits = { description: 'test', maxEntries: 1, maxUncompressedBytes: 60 };
  for (const options of [
    { verifiedEntries: [entry], maxEntryBytes: 10 },
    { verifiedEntries: [entry, entry] },
    { verifiedEntries: [entry, entry], maxEntries: 2 },
  ]) {
    await expectResourceLimit(() => assertZipArchiveWithinLimits(new ArrayBuffer(0), { ...limits, ...options }));
  }
});

describe('duplicate entry rejection and ZipPartReader limits', () => {
  it('rejects exact and normalized duplicate entry names in strict mode while keeping permissive listings open', async () => {
    const first = await zipEntry('ppt/media/a.emf', 'one');
    const exactDup = await zipEntry('ppt/media/a.emf', 'two');
    const dotDup = await zipEntry('ppt/media/./a.emf', 'two');
    const slashDup = await zipEntry('ppt\\media\\a.emf', 'two');

    for (const [label, second] of [['exact', exactDup], ['dot segment', dotDup], ['backslash', slashDup]] as const) {
      const source = assembleZip([first, second]);
      expect(
        () => assertZipArchiveMetadataWithinLimits(source, { description: 'PPTX', maxEntries: 10, maxUncompressedBytes: 10_000 }),
        label,
      ).to.throw(LyraResourceLimitError, /duplicate entry names/);
      await expectResourceLimit(() => assertZipArchiveWithinLimits(source, {
        description: 'PPTX',
        maxEntries: 10,
        maxUncompressedBytes: 10_000,
      }));
    }

    const permissive = assertZipArchiveMetadataWithinLimits(assembleZip([first, exactDup]), {
      description: 'ZIP',
      maxEntries: 10,
      maxUncompressedBytes: 10_000,
      permissiveLayout: true,
    });
    expect(permissive!.entries.length).to.equal(2);
  });

  it('reuses cached verified entries in ZipPartReader and enforces throwOnLimit when configured', async () => {
    const small = await zipEntry('a.xml', '<a/>');
    const big = await zipEntry('b.xml', 'x'.repeat(200));
    const source = assembleZip([small, big]);
    const verified = verifyZipEntries(source, { description: 'test', maxEntries: 10, maxUncompressedBytes: 10_000 });
    expect(verified?.length).to.equal(2);

    const silent = new ZipPartReader(source, {
      description: 'test',
      maxEntries: 10,
      maxUncompressedBytes: 10_000,
      maxPartBytes: 50,
      maxTotalBytes: 100,
      verifiedEntries: verified ?? undefined,
    });
    const silentParts = await silent.read(new Set(['a.xml', 'b.xml']));
    expect([...silentParts.keys()]).to.deep.equal(['a.xml']);

    const strictSingle = new ZipPartReader(source, {
      description: 'test',
      maxEntries: 10,
      maxUncompressedBytes: 10_000,
      maxPartBytes: 50,
      maxTotalBytes: 500,
      throwOnLimit: true,
    });
    await expectResourceLimit(async () => { await strictSingle.read(new Set(['b.xml'])); });

    const strictTotal = new ZipPartReader(source, {
      description: 'test',
      maxEntries: 10,
      maxUncompressedBytes: 10_000,
      maxPartBytes: 250,
      maxTotalBytes: 150,
      throwOnLimit: true,
    });
    expect((await strictTotal.read(new Set(['a.xml']))).has('a.xml')).to.equal(true);
    await expectResourceLimit(async () => { await strictTotal.read(new Set(['b.xml'])); });
  });
});
