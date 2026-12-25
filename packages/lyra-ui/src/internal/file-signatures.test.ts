import { expect } from '@open-wc/testing';
import { buildCfbf } from '../../test/cfbf-fixture.js';
import { buildEmf, buildWmf } from '../../test/legacy-office-fixtures.js';
import { hasCfbfMagic, hasFormatHint, hasZipMagic, metafileKind } from './file-signatures.js';

it('recognises formats by their leading bytes', () => {
  expect(hasCfbfMagic(new Uint8Array(buildCfbf([])))).to.equal(true);
  expect(hasCfbfMagic(Uint8Array.of(0xd0, 0xcf))).to.equal(false);
  expect(hasZipMagic(Uint8Array.of(0x50, 0x4b, 3, 4))).to.equal(true);
  expect(hasZipMagic(Uint8Array.of(0x50, 0x4b, 5, 6))).to.equal(false);
  expect(metafileKind(buildEmf([]))).to.equal('emf');
  expect(metafileKind(buildWmf([]))).to.equal('wmf');
  expect(metafileKind(buildWmf([], { placeable: false }))).to.equal('wmf');
  expect(metafileKind(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).to.equal(null);
  expect(metafileKind(Uint8Array.of(1, 0, 0, 0))).to.equal(null);
});

it('takes hints from the type, the name and the URL path only', () => {
  const hinted = (type: string, src: string, name: string): boolean =>
    hasFormatHint(new Response('', { headers: { 'content-type': type } }), src, name, ['.ppt'], ['application/vnd.ms-powerpoint']);
  expect(hinted('Application/vnd.ms-powerpoint; charset=x', '', '')).to.equal(true);
  expect(hinted('text/plain', '/files/A.PPT?download=1#x', '')).to.equal(true);
  expect(hinted('text/plain', '', ' deck.ppt ')).to.equal(true);
  expect(hinted('text/plain', '/files/a.pptx?name=b.ppt', 'deck.pptx')).to.equal(false);
  expect(hinted('text/plain', 'data:text/plain,a.ppt', '')).to.equal(false);
  expect(hasFormatHint({} as Response, 'a.ppt', '', ['.ppt'], [])).to.equal(true);
});
