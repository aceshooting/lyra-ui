import JSZip from 'jszip';
import { expectResourceLimit } from '../../test/zip-fixtures.js';
import { assertOoxmlPartsWithinLimits, OFFICE_RELATIONSHIP } from './ooxml-part-guard.js';

function encodeUtf16LeWithBom(text: string): Uint8Array {
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xff;
  bytes[1] = 0xfe;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    bytes[2 + index * 2] = code & 0xff;
    bytes[3 + index * 2] = code >> 8;
  }
  return bytes;
}

describe('ooxml-part-guard UTF-16 and invalid UTF-8 refusal', () => {
  const guardOptions = {
    description: 'PPTX',
    maxEntries: 10,
    maxUncompressedBytes: 100_000,
  };
  const slideType = `${OFFICE_RELATIONSHIP}slide`;

  it('rejects UTF-16LE XML slide parts that would otherwise count 0 nodes', async () => {
    const zip = new JSZip();
    zip.file('ppt/presentation.xml', '<p:presentation/>');
    zip.file(
      'ppt/slides/slide1.xml',
      encodeUtf16LeWithBom('<p:sld>' + '<a:t/>'.repeat(50) + '</p:sld>'),
    );
    const source = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });

    await expectResourceLimit(() => assertOoxmlPartsWithinLimits(source, {
      guardOptions,
      partName: /\.(?:xml|rels)$/i,
      isPartType: (type) => type === slideType,
      maxNodes: 20,
    }));
  });

  it('rejects UTF-16LE relationship parts attempting to hide non-.xml XML parts', async () => {
    const rels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + `<Relationship Id="rId1" Type="${slideType}" Target="slides/slide1.dat"/></Relationships>`;
    const zip = new JSZip();
    zip.file('ppt/presentation.xml', '<p:presentation/>');
    zip.file('ppt/_rels/presentation.xml.rels', encodeUtf16LeWithBom(rels));
    zip.file('ppt/slides/slide1.dat', '<p:sld>' + '<a:t/>'.repeat(50) + '</p:sld>');
    const source = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });

    await expectResourceLimit(() => assertOoxmlPartsWithinLimits(source, {
      guardOptions,
      partName: /\.(?:xml|rels)$/i,
      isPartType: (type) => type === slideType,
      maxNodes: 20,
    }));
  });

  it('rejects invalid UTF-8 bytes in relationship parts', async () => {
    const zip = new JSZip();
    zip.file('ppt/_rels/presentation.xml.rels', new Uint8Array([0x3c, 0x52, 0xff, 0xfe, 0x2f, 0x3e]));
    const source = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });

    await expectResourceLimit(() => assertOoxmlPartsWithinLimits(source, {
      guardOptions,
      partName: /\.(?:xml|rels)$/i,
      isPartType: (type) => type === slideType,
      maxNodes: 20,
    }));
  });

  it('node-counts non-.xml targets resolved via query, fragment, percent-encoding, and backslashes', async () => {
    const payload = '<PageContents>' + '<Shape/>'.repeat(40) + '</PageContents>';
    const targets = [
      'page1.bin?v=1',
      'page1.bin#part',
      'page%31.bin',
      '\\visio\\pages\\page1.bin',
      '..\\pages\\page%31.bin?x=1#y',
    ] as const;

    for (const target of targets) {
      const rels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + `<Relationship Id="rId1" Type="${slideType}" Target="${target}"/></Relationships>`;
      const zip = new JSZip();
      zip.file('visio/pages/pages.xml', '<Pages/>');
      zip.file('visio/pages/_rels/pages.xml.rels', rels);
      zip.file('visio/pages/page1.bin', payload);
      const source = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
      await expectResourceLimit(() => assertOoxmlPartsWithinLimits(source, {
        guardOptions,
        partName: /\.(?:xml|rels)$/i,
        isPartType: (type) => type === slideType,
        maxNodes: 20,
      }));
    }
  });
});
