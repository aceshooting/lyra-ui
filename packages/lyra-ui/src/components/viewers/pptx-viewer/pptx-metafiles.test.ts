import { expect } from '@open-wc/testing';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { buildEmf, emfRecord, longs, TINY_PNG } from '../../../../test/legacy-office-fixtures.js';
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
