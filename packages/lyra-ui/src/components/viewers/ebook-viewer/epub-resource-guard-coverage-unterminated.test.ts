import { expect } from '@open-wc/testing';
import JSZip from 'jszip';
import { expectResourceLimit } from '../../../../test/zip-fixtures.js';
import { assertEpubArchiveWithinLimits } from './epub-resource-guard.js';

async function archive(container: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file('META-INF/container.xml', container);
  zip.file('chapter.xhtml', '<html><body><p/></body></html>');
  return zip.generateAsync({ type: 'arraybuffer' });
}

describe('EPUB resource guard unterminated metadata markup', () => {
  for (const [label, container] of [
    ['comment', '<container><!-- never closed <!DOCTYPE container>'],
    ['CDATA section', '<container><![CDATA[ never closed <!DOCTYPE container>'],
    ['processing instruction', '<container><?pi never closed <!DOCTYPE container>'],
    ['tag', '<container><rootfile full-path="book.opf" <!DOCTYPE container'],
  ] as const) {
    it(`leaves an unterminated ${label} to the XML parser instead of reading a doctype inside it`, async () => {
      let error: unknown;
      try {
        await assertEpubArchiveWithinLimits(await archive(container), 10, 10_000, { maxXmlNodes: 20 });
      } catch (caught) {
        error = caught;
      }
      expect(error).to.equal(undefined);
    });
  }

  it('still rejects a doctype that follows terminated markup', async () => {
    await expectResourceLimit(async () => assertEpubArchiveWithinLimits(
      await archive('<?xml version="1.0"?><!-- note --><![CDATA[x]]><!DOCTYPE container><container/>'), 10, 10_000));
  });
});
