import assert from 'node:assert/strict';
import { test } from 'node:test';
import { docxFixture } from '../../test/admission-fixtures.js';
import { chartFixture, representativeFixture } from '../../test/corpus.js';
import { packageHasContent } from './document-content.js';
const store = await import('@docx-editor.dev/core/store');

const read = (bytes: Uint8Array) => { const result = store.readOoxmlPackage(bytes); assert(result.ok); return result.package; };
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const body = (xml: string) => read(docxFixture({ 'word/document.xml': `<w:document ${W}><w:body>${xml}<w:sectPr/></w:body></w:document>` }));

test('only text, pictures, tables and other visible parts count as content', () => {
  for (const [xml, expected] of [
    ['<w:p/>', false],
    ['<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:bookmarkStart w:id="0" w:name="a"/><w:bookmarkEnd w:id="0"/><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">  </w:t><w:tab/><w:br/></w:r></w:p>', false],
    ['<w:p><w:pPr><w:pBdr><w:top w:val="single"/></w:pBdr><w:shd w:fill="FF0000"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>', false],
    ['<w:sdt><w:sdtPr><w:alias w:val="Name"/></w:sdtPr><w:sdtEndPr/><w:sdtContent><w:p/></w:sdtContent></w:sdt>', false],
    ['<w:sdt><w:sdtContent><w:p><w:r><w:t>a</w:t></w:r></w:p></w:sdtContent></w:sdt>', true],
    ['<w:p><w:hyperlink w:anchor="a"><w:r><w:t/></w:r></w:hyperlink></w:p>', false],
    ['<w:p><w:hyperlink w:anchor="a"><w:r><w:t>a</w:t></w:r></w:hyperlink></w:p>', true],
    ['<w:p><w:ins w:id="1" w:author="A"><w:r><w:t/></w:r></w:ins><w:del w:id="2" w:author="A"><w:r><w:delText/></w:r></w:del></w:p>', false],
    ['<w:p><w:ins w:id="1" w:author="A"><w:r><w:t>a</w:t></w:r></w:ins></w:p>', true],
    ['<w:p><w:permStart w:id="1" w:edGrp="everyone"/><w:permEnd w:id="1"/><w:commentRangeStart w:id="0"/><w:commentRangeEnd w:id="0"/></w:p>', false],
    ['<w:p><w:r><w:t>a</w:t></w:r></w:p>', true],
    ['<w:p/><w:p><w:del w:id="1" w:author="A"><w:r><w:delText>gone</w:delText></w:r></w:del></w:p>', true],
    ['<w:p><w:r><w:sym w:font="Symbol" w:char="F0B7"/></w:r></w:p>', true],
    ['<w:tbl><w:tblPr/><w:tblGrid><w:gridCol/></w:tblGrid><w:tr><w:tc><w:p/></w:tc></w:tr></w:tbl><w:p/>', true],
    ['<w:p><m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"/></w:p>', true],
  ] as const) assert.equal(packageHasContent(body(xml)), expected, xml);
  assert.equal(packageHasContent(read(representativeFixture())), true);
  assert.equal(packageHasContent(read(chartFixture())), true);
});

test('text of a header or footer counts, whatever its content type; text of other parts does not', () => {
  const empty = body('<w:p/>'), other = (name: string, text: string) => {
    const xml = `<w:document ${W}><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`;
    const source = read(docxFixture({ 'word/document.xml': xml })), main = source.parts.get(source.mainDocumentPart)!;
    const part = { ...main, name: '/word/other.xml', contentType: 'application/xml', root: { ...main.root, localName: name, children: main.root.children } };
    return { ...empty, parts: new Map([...empty.parts, [part.name, part]]) } as typeof empty;
  };
  for (const [name, text, expected] of [['hdr', 'Letterhead', true], ['ftr', 'Page', true], ['hdr', ' ', false], ['styles', 'Normal', false]] as const)
    assert.equal(packageHasContent(other(name, text)), expected, `${name} ${text}`);
});
