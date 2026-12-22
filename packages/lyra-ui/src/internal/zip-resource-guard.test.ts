import { expect } from '@open-wc/testing';
import JSZip from 'jszip';
import { expectResourceLimit } from '../../test/zip-fixtures.js';
import { LyraResourceLimitError } from './resource-loader.js';
import {
  assertZipArchiveMetadataWithinLimits,
  assertZipArchiveWithinLimits,
  createXmlComplexityInspectorFactory,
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
});
