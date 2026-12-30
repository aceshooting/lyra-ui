import { expect } from '@open-wc/testing';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { buildEmf, emfRecord, longs } from '../../../../test/legacy-office-fixtures.js';
import { preparePptxPackage } from './pptx-package.js';

const OFFICE = 'http://schemas.openxmlformats.org';
const RELATIONS = `${OFFICE}/officeDocument/2006/relationships`;
const CHART = `${OFFICE}/drawingml/2006/chart`;
const ZIP_END_SIGNATURE = 0x06054b50;
const LIMITS = {
  maxEntries: 4_000,
  maxEntryUncompressedBytes: 1_000_000,
  maxTotalUncompressedBytes: 2_000_000,
  maxMediaBytes: 1_000_000,
  maxConcurrency: 8,
};
const EMF = buildEmf([emfRecord(43, longs(0, 0, 50, 25))]);

const relations = (...entries: [id: string, kind: string, target: string][]): string =>
  `<Relationships xmlns="${OFFICE}/package/2006/relationships">${entries
    .map(([id, kind, target]) => `<Relationship Id="${id}" Type="${RELATIONS}/${kind}" Target="${target}"/>`)
    .join('')}</Relationships>`;

function buildDeck(options: { chartName?: string; withMetafile?: boolean } = {}): ArrayBuffer {
  const slideRels: [string, string, string][] = [];
  if (options.chartName) slideRels.push(['c1', 'chart', '../charts/chart1.xml']);
  if (options.withMetafile) slideRels.push(['m1', 'image', '../media/a.emf']);
  const parts: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<Types xmlns="${OFFICE}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>`,
    ),
    '_rels/.rels': strToU8(relations(['r1', 'officeDocument', 'ppt/presentation.xml'])),
    'ppt/presentation.xml': strToU8(
      `<p:presentation xmlns:p="${OFFICE}/presentationml/2006/main" xmlns:r="${RELATIONS}"><p:sldIdLst><p:sldId id="256" r:id="s1"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/></p:presentation>`,
    ),
    'ppt/_rels/presentation.xml.rels': strToU8(relations(['s1', 'slide', 'slides/slide1.xml'])),
    'ppt/slides/slide1.xml': strToU8(
      `<p:sld xmlns:p="${OFFICE}/presentationml/2006/main" xmlns:a="${OFFICE}/drawingml/2006/main" xmlns:r="${RELATIONS}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld></p:sld>`,
    ),
    'ppt/slides/_rels/slide1.xml.rels': strToU8(relations(...slideRels)),
  };
  if (options.chartName) {
    parts['ppt/charts/chart1.xml'] = strToU8(
      `<c:chartSpace xmlns:c="${CHART}" xmlns:a="${OFFICE}/drawingml/2006/main"><c:chart><c:plotArea><c:barChart><c:ser><c:tx><c:strRef><c:strCache><c:pt idx="0"><c:v>${options.chartName}</c:v></c:pt></c:strCache></c:strRef></c:tx></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>`,
    );
  }
  if (options.withMetafile) {
    parts['ppt/media/a.emf'] = EMF;
  }
  return zipSync(parts).slice().buffer;
}

async function countZipParses<T>(work: () => Promise<T>): Promise<{ result: T; parses: number }> {
  const origGetUint32 = DataView.prototype.getUint32;
  let parses = 0;
  DataView.prototype.getUint32 = function (this: DataView, byteOffset: number, littleEndian?: boolean): number {
    const value = origGetUint32.call(this, byteOffset, littleEndian);
    if (littleEndian === true && value === ZIP_END_SIGNATURE) parses += 1;
    return value;
  };
  try {
    const result = await work();
    return { result, parses };
  } finally {
    DataView.prototype.getUint32 = origGetUint32;
  }
}

describe('preparePptxPackage ZIP parse reuse', () => {
  it('parses the ZIP central directory once for an unchanged presentation', async () => {
    const source = buildDeck();
    const { result, parses } = await countZipParses(() =>
      preparePptxPackage(source, document, LIMITS, () => false),
    );
    expect(result).to.equal(source);
    expect(parses).to.equal(1);
  });

  it('reuses the verified entries when drawing metafiles from an unchanged presentation', async () => {
    const source = buildDeck({ withMetafile: true });
    const { result, parses } = await countZipParses(() =>
      preparePptxPackage(source, document, LIMITS, () => false),
    );
    expect(result).to.not.equal(null);
    expect(result).to.not.equal(source);
    // One ZIP structure parse for guard/content/metafile discovery+reading, plus one inside replaceParts().
    expect(parses).to.equal(2);
    const parts = unzipSync(new Uint8Array(result!));
    expect(Object.keys(parts)).to.include('ppt/media/a.emf.svg');
    expect(strFromU8(parts['ppt/media/a.emf.svg']!)).to.match(/^<svg /);
  });

  it('re-inspects the rewritten archive when content preparation changes the package before metafile drawing', async () => {
    const source = buildDeck({ chartName: 'Plan &lt;b&gt;bold&lt;/b&gt;', withMetafile: true });
    const { result, parses } = await countZipParses(() =>
      preparePptxPackage(source, document, LIMITS, () => false),
    );
    expect(result).to.not.equal(null);
    expect(result).to.not.equal(source);
    expect(parses).to.be.at.most(5);
    const parts = unzipSync(new Uint8Array(result!));
    expect(strFromU8(parts['ppt/charts/chart1.xml']!)).to.include('\u2060');
    expect(Object.keys(parts)).to.include('ppt/media/a.emf.svg');
  });
});
