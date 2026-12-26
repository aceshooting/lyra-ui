import { expect } from '@open-wc/testing';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { buildEmf, emfRecord, longs, TINY_PNG } from '../../../../test/legacy-office-fixtures.js';
import { assembleZip, zipEntry } from '../archive-viewer/fixtures/zip-builder.js';
import { assertZipArchiveMetadataWithinLimits } from '../../../internal/zip-resource-guard.js';
import { drawPptxMetafiles } from './pptx-metafiles.js';
import { pptxMetafileEntries } from './pptx-resource-guard.js';

const LIMITS = {
  maxEntries: 4_000, maxEntryUncompressedBytes: 1_000_000, maxTotalUncompressedBytes: 2_000_000, maxMediaBytes: 1_000_000, maxConcurrency: 8,
};
const EMF = buildEmf([emfRecord(43, longs(0, 0, 50, 25))]);
const RELATIONSHIPS = 'ppt/slides/_rels/slide1.xml.rels';
const targets = (xml: Uint8Array): (string | null)[] =>
  [...new DOMParser().parseFromString(strFromU8(xml), 'application/xml').querySelectorAll('Relationship')].map((element) => element.getAttribute('Target'));

function build(media: Record<string, Uint8Array>): ArrayBuffer {
  const links = [...Object.keys(media).map((name) => `<Relationship Id="r${name}" Target="../media/${name.replace(' ', '%20')}"/>`),
    '<Relationship Id="x" Target="https://example.test/ppt/media/a.emf" TargetMode="External"/>'];
  return zipSync({
    'ppt/slides/slide1.xml': strToU8('<p:sld xmlns:p="p"/>'),
    [RELATIONSHIPS]: strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${links.join('')}</Relationships>`),
    ...Object.fromEntries(Object.entries(media).map(([name, bytes]) => [`ppt/media/${name}`, bytes])),
  }).slice().buffer;
}
const draw = (source: ArrayBuffer, limits = LIMITS): Promise<ArrayBuffer> =>
  drawPptxMetafiles(source, pptxMetafileEntries(source)!, document, limits, () => false);

it('exchanges metafiles for drawings and keeps every other part', async () => {
  const source = build({ 'a.emf': EMF, 'b c.EMF': EMF, 'broken.wmf': new Uint8Array(30), 'd.png': TINY_PNG });
  const before = unzipSync(new Uint8Array(source));
  const after = unzipSync(new Uint8Array(await draw(source)));
  expect(Object.keys(after).sort()).to.deep.equal([
    'ppt/media/a.emf.svg', 'ppt/media/b c.EMF.svg', 'ppt/media/broken.wmf', 'ppt/media/d.png', RELATIONSHIPS, 'ppt/slides/slide1.xml',
  ]);
  expect(targets(after[RELATIONSHIPS]!)).to.deep.equal([
    '../media/a.emf.svg', '../media/b%20c.EMF.svg', '../media/broken.wmf', '../media/d.png', 'https://example.test/ppt/media/a.emf',
  ]);
  expect(strFromU8(after['ppt/media/a.emf.svg']!)).to.match(/^<svg [^>]*viewBox="0 0 100 50"/);
  expect([...after['ppt/media/d.png']!]).to.deep.equal([...before['ppt/media/d.png']!]);
});

it('leaves a presentation alone that needs no change or would pass a limit', async () => {
  expect(pptxMetafileEntries(build({ 'd.png': TINY_PNG }))).to.equal(null);
  const broken = build({ 'a.emf': new Uint8Array(200) });
  expect(await draw(broken)).to.equal(broken);
  const source = build({ 'a.emf': EMF });
  expect(await draw(source, { ...LIMITS, maxMediaBytes: EMF.length })).to.equal(source);
  expect(await draw(source, { ...LIMITS, maxEntryUncompressedBytes: 10 })).to.equal(source);
});

it('keeps an archive comment and links without a target, and stops when nobody waits', async () => {
  const bytes = new Uint8Array(build({ 'a.emf': EMF }));
  const commented = new Uint8Array(bytes.length + 40);
  commented.set(bytes);
  commented[bytes.length - 2] = 40;
  expect(targets(unzipSync(new Uint8Array(await draw(commented.buffer)))[RELATIONSHIPS]!)[0]).to.equal('../media/a.emf.svg');
  const parts = unzipSync(bytes);
  const [bare, broken] = ['ppt/_rels/presentation.xml.rels', 'ppt/slides/_rels/slide2.xml.rels'] as const;
  const odd = zipSync({ ...parts, [bare]: strToU8('<Relationships><Relationship/></Relationships>'), [broken]: strToU8('<Relationships>') }).slice().buffer;
  const after = unzipSync(new Uint8Array(await draw(odd)));
  expect([strFromU8(after[bare]!), strFromU8(after[broken]!)]).to.deep.equal(['<Relationships><Relationship/></Relationships>', '<Relationships>']);
  const source = bytes.slice().buffer;
  expect(await drawPptxMetafiles(source, pptxMetafileEntries(source)!, document, LIMITS, () => true)).to.equal(source);
});

it('rejects duplicate entries, avoids .svg name collisions, enforces rewritten rels ceiling, and honours late stale checks', async () => {
  const relXml = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="../media/a.emf"/></Relationships>`;
  const duplicateSource = assembleZip([
    await zipEntry('ppt/slides/slide1.xml', '<p:sld xmlns:p="p"/>'),
    await zipEntry(RELATIONSHIPS, relXml),
    await zipEntry('ppt/media/a.emf', EMF),
    await zipEntry('ppt/media/a.emf', EMF),
  ]);
  const permissiveArchive = assertZipArchiveMetadataWithinLimits(duplicateSource, {
    description: 'PPTX',
    maxEntries: 100,
    maxUncompressedBytes: 1_000_000,
    permissiveLayout: true,
  })!;
  expect(await drawPptxMetafiles(duplicateSource, permissiveArchive, document, LIMITS, () => false)).to.equal(duplicateSource);

  const colliding = zipSync({
    'ppt/slides/slide1.xml': strToU8('<p:sld xmlns:p="p"/>'),
    [RELATIONSHIPS]: strToU8(relXml),
    'ppt/media/a.emf': EMF,
    'ppt/media/a.emf.svg': strToU8('<svg id="existing"/>'),
  }).slice().buffer;
  expect(await draw(colliding)).to.equal(colliding);

  const longRels = build({ 'a.emf': EMF });
  const drawnOnce = unzipSync(new Uint8Array(await draw(longRels)));
  const svgLen = drawnOnce['ppt/media/a.emf.svg']!.length;
  const relsLen = drawnOnce[RELATIONSHIPS]!.length;
  // Cap entry size between the SVG size and a padded rewritten .rels length to exercise the rels cap.
  const paddedRels = zipSync({
    'ppt/slides/slide1.xml': strToU8('<p:sld xmlns:p="p"/>'),
    [RELATIONSHIPS]: strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="../media/a.emf"/><!--${'x'.repeat(svgLen + 200)}--></Relationships>`),
    'ppt/media/a.emf': EMF,
  }).slice().buffer;
  expect(await draw(paddedRels, { ...LIMITS, maxEntryUncompressedBytes: Math.max(svgLen, relsLen) + 50 })).to.equal(paddedRels);

  let staleChecks = 0;
  const lateStale = await drawPptxMetafiles(longRels, pptxMetafileEntries(longRels)!, document, LIMITS, () => {
    staleChecks += 1;
    return staleChecks >= 2;
  });
  expect(lateStale).to.equal(longRels);
});

it('uses the document realm DOMParser and XMLSerializer when rewriting cross-realm archives', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const foreignDoc = frame.contentDocument!;
    const foreignWin = frame.contentWindow as unknown as {
      DOMParser: typeof DOMParser;
      XMLSerializer: typeof XMLSerializer;
    };
    const NativeParser = foreignWin.DOMParser;
    const NativeSerializer = foreignWin.XMLSerializer;
    let parserConstructed = 0;
    let serializerConstructed = 0;
    foreignWin.DOMParser = class extends NativeParser {
      constructor() { super(); parserConstructed += 1; }
    };
    foreignWin.XMLSerializer = class extends NativeSerializer {
      constructor() { super(); serializerConstructed += 1; }
    };

    const source = build({ 'a.emf': EMF });
    const rewritten = await drawPptxMetafiles(source, pptxMetafileEntries(source)!, foreignDoc, LIMITS, () => false);
    const after = unzipSync(new Uint8Array(rewritten));
    expect(parserConstructed).to.equal(1);
    expect(serializerConstructed).to.be.greaterThanOrEqual(2);
    expect(targets(after[RELATIONSHIPS]!)?.[0]).to.equal('../media/a.emf.svg');
  } finally {
    frame.remove();
  }
});
