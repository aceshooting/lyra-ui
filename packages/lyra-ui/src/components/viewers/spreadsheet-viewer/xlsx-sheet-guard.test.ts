import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import * as XLSX from 'xlsx';
import '../../lr-spreadsheet-viewer.js';
import type { LyraSpreadsheetViewer } from '../../lr-spreadsheet-viewer.js';
import { buildCfbf } from '../../../../test/cfbf-fixture.js';
import { assertXlsxArchiveWithinLimits, readableSpreadsheetSource } from './xlsx-resource-guard.js';
import { assertSheetPartsWithinLimits, type SpreadsheetOverview } from './xlsx-sheet-guard.js';

const LOADED = 'Widget';
const FAILED = 'Failed to load document.';
const TOO_LARGE = 'This document is too large to preview.';

function workbook(bookType: XLSX.BookType, sheets = 2): ArrayBuffer {
  const book = XLSX.utils.book_new();
  for (let index = 1; index <= sheets; index++) {
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Item', 'Amount'], ['Widget', index]]), `Sheet ${index}`);
  }
  return XLSX.write(book, { type: 'array', bookType }) as ArrayBuffer;
}

/** The archive with its text parts changed by `edit`, which also gives each part its name. */
function rewrite(source: ArrayBuffer, edit: (name: string, text: string) => [name: string, text: string]): ArrayBuffer {
  return zipSync(Object.fromEntries(Object.entries(unzipSync(new Uint8Array(source))).map(([name, bytes]) => {
    const [renamed, text] = edit(name, strFromU8(bytes));
    return [renamed, strToU8(text)];
  }))).slice().buffer;
}
const relationships = (edit: (text: string) => string): ArrayBuffer => rewrite(workbook('xlsx'), (name, text) =>
  [name, name === 'xl/_rels/workbook.xml.rels' ? edit(text) : text]);

/** What the viewer shows for a file: a cell of the first table, or its message. */
async function shown(source: ArrayBuffer): Promise<string> {
  const original = window.fetch;
  window.fetch = () => Promise.resolve(new Response(source));
  try {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
    const settled = Promise.race([oneEvent(el, 'lr-load'), oneEvent(el, 'lr-render-error')]);
    el.src = 'https://example.test/book';
    await settled;
    const text = (): string => [
      el.shadowRoot!.querySelector('[part="error"]')?.textContent ?? '',
      ...[...el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="cell"]') ?? []].map(cell => cell.textContent),
    ].join(' ').trim();
    await waitUntil(() => text() !== '', 'shown');
    return text().includes(LOADED) ? LOADED : text();
  } finally {
    window.fetch = original;
  }
}

describe('sheets and files that a spreadsheet lists', () => {
  for (const bookType of ['xls', 'biff5', 'xlsx', 'xlsm', 'xlsb', 'ods'] as const) {
    it(`opens an ordinary ${bookType} workbook`, async () => {
      expect(await shown(workbook(bookType))).to.equal(LOADED);
    });
  }

  it('checks a legacy workbook with the bounded reader before the peer sees it', async () => {
    const records = readableSpreadsheetSource(workbook('xls'), 1_000_000);
    expect(XLSX.read(records, { type: 'array' }).SheetNames).to.deep.equal(['Sheet 1', 'Sheet 2']);

    const version = new Uint8Array(workbook('xls'));
    version.set([0, 0, 0, 0], 24);
    const chain = new Uint8Array(workbook('xls'));
    const fat = (new DataView(chain.buffer).getUint32(76, true) + 1) * 512;
    const workbookStart = [...Array(128).keys()].find(sector => new DataView(chain.buffer).getUint32(fat + sector * 4, true) === sector + 1)!;
    // The refused archive stays small even for a reader that ignores the version.
    const archive = new Uint8Array(512 + workbook('xlsx').byteLength);
    archive.set(version.subarray(0, 512));
    archive.set(new Uint8Array(workbook('xlsx')), 512);
    for (const [name, source] of [
      ['another version', version.buffer], ['an archive behind the header', archive.buffer],
      ['no workbook', buildCfbf([{ name: 'Other', type: 2, data: strToU8('text') }])],
      ['another format inside', buildCfbf([{ name: 'Workbook', type: 2, data: new Uint8Array(workbook('xlsx')) }])],
    ] as const) expect(await shown(source), name).to.equal(FAILED);
    // Only the bounded reader gets this one: the peer has no end for it.
    new DataView(chain.buffer).setUint32(fat + (workbookStart + 1) * 4, workbookStart, true);
    expect(() => readableSpreadsheetSource(chain.buffer, 1_000_000)).to.throw('FAT sector chain');
    expect(() => readableSpreadsheetSource(workbook('xls'), 1_000)).to.throw('size limit');
  });

  it('refuses a part stored under the prefix that the peer removes', async () => {
    for (const prefix of ['Root Entry/', '/Root Entry/', 'root entry\\']) {
      const source = rewrite(workbook('ods'), (name, text) => [name === 'mimetype' ? name : `${prefix}${name}`, text]);
      const error = await assertXlsxArchiveWithinLimits(source).then(() => undefined, (reason: unknown) => reason);
      expect(error, prefix).to.be.instanceOf(Error);
    }
    const mixed = rewrite(workbook('ods'), (name, text) => [name === 'styles.xml' ? '[Content_Types].xml' : name, text]);
    expect(await shown(mixed)).to.equal(FAILED);
  });

  it('refuses a worksheet that is listed twice, whatever its address looks like', async () => {
    for (const address of ['worksheets/sheet1.xml', '/xl/worksheets/sheet1.xml', 'xl/worksheets/sheet1.xml', 'worksheets\\sheet1.xml', 'WORKSHEETS/sheet1.xml', 'worksheets/sheet&#49;.xml']) {
      expect(await shown(relationships(text => text.replace('worksheets/sheet2.xml', address))), address).to.equal(FAILED);
    }
    const second = 'Target="worksheets/sheet2.xml"';
    for (const [name, edit] of [
      ['a name with a suffix', text => text.replace(second, 'Target_2="worksheets/sheet1.xml"')],
      ['a name with a prefix', text => text.replace(second, 'x:Target="worksheets/sheet1.xml"')],
      ['a repeated name', text => text.replace(second, `${second} Target_2="worksheets/sheet1.xml"`)],
      ['marked text', text => text.replace('worksheets/sheet2.xml', 'worksheets/<![CDATA[sheet1]]>.xml')],
      ['a suffix on the id', text => text.replace(`Id="rId2"`, 'Id_2="rId2"').replace(second, 'Target="worksheets/sheet1.xml"')],
    ] satisfies [string, (text: string) => string][]) expect(await shown(relationships(edit)), name).to.equal(FAILED);

    const withoutIds = rewrite(workbook('xlsx'), (name, text) => [name, name === 'xl/workbook.xml' ? text.replace(/ r:id="[^"]*"/g, '')
      : name === 'xl/_rels/workbook.xml.rels' ? text.replace('Id="rId1"', '') : text]);
    expect(await shown(withoutIds), 'no ids').to.equal(FAILED);
    const list = 'xl/_rels/workbook.xml.rels';
    const parts = unzipSync(new Uint8Array(workbook('xlsx')));
    const text = strFromU8(parts[list]!).replace('worksheets/sheet2.xml', 'worksheets/sheet1.xml');
    const spaced = Uint8Array.from(text.replace(' Target', '\u00a0Target'), character => character.charCodeAt(0));
    expect(await shown(zipSync({ ...parts, [list]: spaced }).slice().buffer), 'a wide space').to.equal(FAILED);
    // The peer takes the first place where it finds a part, under one kind of separator.
    const decoy = relationships(text => text.replace('worksheets/sheet2.xml', 'xl\\worksheets/sheet1.xml'));
    expect(await shown(decoy), 'mixed separators').to.equal(FAILED);

    const noAddress = rewrite(workbook('xlsx'), (name, text) => [name === 'xl/worksheets/sheet1.xml' ? 'xl/undefined' : name, name !== list ? text
      : text.replace('worksheets/sheet1.xml', 'undefined').replace('Target="worksheets/sheet2.xml"', 'TargetMode="External"')]);
    expect(XLSX.read(noAddress, { type: 'array' }).Sheets['Sheet 2'], 'SheetJS reads it twice').to.have.property('A2');
    expect(await shown(noAddress), 'no address').to.equal(FAILED);

    const sameId = rewrite(workbook('xlsx'), (name, text) => [name, name === 'xl/workbook.xml' ? text.replace('r:id="rId2"', 'r:id="rId1"') : text]);
    expect(await shown(sameId), 'same id').to.equal(FAILED);
  });

  it('opens a workbook whose sheets are addressed in another ordinary way', async () => {
    for (const [name, edit] of [
      ['absolute', text => text.replace(/"worksheets/g, '"/xl/worksheets')],
      ['another quote and order', text => text.replace(/Target="(worksheets[^"]*)"/g, "Target = '$1'")],
      ['an unused address', text => text.replace('</Relationships>', '<Relationship Id="rId90" Type="other" Target="theme/theme1.xml"/><Relationship Id="rId91" Type="other" Target="theme/theme1.xml"/></Relationships>')],
      ['no address for one sheet', text => text.replace('Id="rId2"', 'Id="other"')],
    ] satisfies [string, (text: string) => string][]) expect(await shown(relationships(edit)), name).to.equal(LOADED);
  });

  it('applies the sheet limit before the worksheets are read', async () => {
    expect(await shown(workbook('xlsx', 257))).to.equal(TOO_LARGE);
    const read = (bookType: XLSX.BookType, max: number): void => assertSheetPartsWithinLimits(
      XLSX.read(workbook(bookType, 3), { type: 'array', sheets: [], bookFiles: true }) as SpreadsheetOverview, { sheets: max, nodes: 1_000, bytes: 100_000 });
    for (const bookType of ['xlsx', 'xlsb'] as const) {
      expect(() => read(bookType, 3), bookType).not.to.throw();
      expect(() => read(bookType, 2), bookType).to.throw('too many sheets');
    }
  });

  describe('parts that belong to sheets', () => {
    const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const related = (...entries: [id: string, kind: string, target: string][]): string => `<Relationships>${entries.map(([id, kind, target]) =>
      `<Relationship Id="${id}" Type="${RELATIONS}/${kind}" Target="${target}"/>`).join('')}</Relationships>`;
    const rows = [...Array(20).keys()];
    const comments = `<comments><authors><author>A</author></authors><commentList>${rows.map(row => `<comment ref="D${row + 1}" authorId="0"><text><t>Note</t></text></comment>`).join('')}</commentList></comments>`;
    const drawing = `<xml>${rows.map(row => `<v:shape><x:ClientData ObjectType="Note"><x:Row>${row}</x:Row><x:Column>3</x:Column></x:ClientData></v:shape>`).join('')}</xml>`;
    const chart = `<c:chartSpace><c:numCache>${rows.map(row => `<c:pt idx="${row}"><c:v>1</c:v></c:pt>`).join('\n')}</c:numCache></c:chartSpace>`;
    /** A workbook of four sheets, each with the parts that `add` gives for its number. */
    const book = (add: (sheet: number, parts: Record<string, string>) => void): ArrayBuffer => {
      const parts = Object.fromEntries(Object.entries(unzipSync(new Uint8Array(workbook('xlsx', 4)))).map(([name, bytes]) => [name, strFromU8(bytes)]));
      for (let sheet = 1; sheet <= 4; sheet++) add(sheet, parts);
      return zipSync(Object.fromEntries(Object.entries(parts).map(([name, text]) => [name, strToU8(text)]))).slice().buffer;
    };
    const withComments = (part: (sheet: number) => string, target = (sheet: number): string => `../${part(sheet)}`): ArrayBuffer => book((sheet, parts) => {
      parts[`xl/${part(sheet)}`] = comments;
      parts[`xl/worksheets/_rels/sheet${sheet}.xml.rels`] = related(['c', 'comments', target(sheet)]);
    });
    const withDrawings = (part: (sheet: number) => string): ArrayBuffer => book((sheet, parts) => {
      parts[`xl/${part(sheet)}`] = drawing;
      parts[`xl/worksheets/sheet${sheet}.xml`] = parts[`xl/worksheets/sheet${sheet}.xml`]!.replace('</worksheet>', '<legacyDrawing r:id="v"/></worksheet>');
      parts[`xl/worksheets/_rels/sheet${sheet}.xml.rels`] = related(['v', 'other', `../${part(sheet)}`]);
    });
    const withCharts = (part: (sheet: number) => string): ArrayBuffer => book((sheet, parts) => {
      const list = 'xl/_rels/workbook.xml.rels';
      parts[list] = parts[list]!.replace(new RegExp(`Type="[^"]*" Target="worksheets/sheet${sheet}.xml"`), `Type="${RELATIONS}/chartsheet" Target="worksheets/sheet${sheet}.xml"`);
      parts[`xl/${part(sheet)}`] = chart;
      parts[`xl/worksheets/sheet${sheet}.xml`] = '<chartsheet><drawing r:id="d"/></chartsheet>';
      parts[`xl/worksheets/_rels/sheet${sheet}.xml.rels`] = related(['d', 'other', `../drawings/drawing${sheet}.xml`]);
      parts[`xl/drawings/drawing${sheet}.xml`] = '<xdr:wsDr><c:chart r:id="c"/></xdr:wsDr>';
      parts[`xl/drawings/_rels/drawing${sheet}.xml.rels`] = related(['c', 'other', `../${part(sheet)}`]);
    });
    /** Whether the archive passes with room for each comments, drawing and chart part once, and for `share` of its bytes. */
    const passes = (source: ArrayBuffer, share = 1): boolean => {
      const files = Object.entries(unzipSync(new Uint8Array(source)));
      const nodes = files.filter(([name]) => /comments|drawings|charts/.test(name)).reduce((sum, [, bytes]) => sum + strFromU8(bytes).match(/<[a-z]/gi)!.length, 0);
      const bytes = files.reduce((sum, [, part]) => sum + part.length, 0) * share;
      const overview = XLSX.read(source, { type: 'array', sheets: [], bookFiles: true }) as SpreadsheetOverview;
      try {
        assertSheetPartsWithinLimits(overview, { sheets: 4, nodes, bytes });
        return true;
      } catch (error) {
        expect((error as Error).name).to.equal('LyraResourceLimitError');
        return false;
      }
    };
    /** How many cells SheetJS makes of a file. */
    const cells = (source: ArrayBuffer): number =>
      Object.values(XLSX.read(source, { type: 'array' }).Sheets).reduce((sum, sheet) => sum + Object.keys(sheet).filter(key => !key.startsWith('!')).length, 0);

    for (const [name, make, folder] of [
      ['comments', withComments, 'comments'], ['drawings with comment boxes', withDrawings, 'drawings/vml'], ['charts of chart sheets', withCharts, 'charts/chart'],
    ] as const) {
      it(`counts ${name} once for each sheet that refers to them`, async () => {
        const own = make(sheet => `${folder}${sheet}.xml`);
        const shared = make(() => `${folder}1.xml`);
        expect(cells(shared), 'SheetJS reads the part again').to.equal(cells(own));
        expect(passes(own), 'one part for each sheet').to.equal(true);
        expect(passes(shared), 'nodes').to.equal(false);
        expect(passes(own, 0.1), 'bytes').to.equal(false);
      });
    }

    it('counts the list of a chart for each sheet that shows the chart', () => {
      const list = related(...Array.from({ length: 500 }, (_, id): [string, string, string] => [`r${id}`, 'other', 'none.xml']));
      const check = (chartOf: (sheet: number) => number): void => {
        const files = unzipSync(new Uint8Array(withCharts(sheet => `charts/chart${chartOf(sheet)}.xml`)));
        const source = zipSync({ ...files, 'xl/charts/_rels/chart1.xml.rels': strToU8(list) });
        assertSheetPartsWithinLimits(XLSX.read(source, { type: 'array', sheets: [], bookFiles: true }) as SpreadsheetOverview, { sheets: 4, nodes: 1_200, bytes: 1_000_000 });
      };
      expect(() => check(sheet => sheet), 'one chart has the list').not.to.throw();
      expect(() => check(() => 1), 'all sheets show this chart').to.throw('too many document nodes');
    });

    it('counts a background picture of many sheets once, unless SheetJS reads it as a drawing', () => {
      const withPicture = (tag: string, id = 'p'): boolean => {
        const source = book((sheet, parts) => {
          parts['xl/media/drawings.png'] = drawing;
          parts[`xl/worksheets/sheet${sheet}.xml`] = parts[`xl/worksheets/sheet${sheet}.xml`]!.replace('</worksheet>', `${tag}</worksheet>`);
          parts[`xl/worksheets/_rels/sheet${sheet}.xml.rels`] = related([id, 'image', '../media/drawings.png']).replace(' Id=""', '');
        });
        const read = cells(source) > 16;
        expect(passes(source), `${id} ${tag}`).to.equal(!read);
        return read;
      };
      expect(withPicture('<picture r:id="p"/>')).to.equal(false);
      expect(withPicture('<picture r:id="p"/><legacyDrawing r:id="v"/>')).to.equal(false);
      expect(withPicture('<legacyDrawing r:id="p"/>')).to.equal(true);
      expect(withPicture('<legacyDrawing r:id="p&amp;"/>', 'p&amp;')).to.equal(true);
      for (const id of ['rId-bg', 'rId.bg', 'r\u00e9']) {
        expect(withPicture(`<picture r:id="${id}"/>`, id)).to.equal(false);
        expect(withPicture(`<legacyDrawing r:id="${id}"/>`, id)).to.equal(true);
      }
      // Without a drawing, SheetJS looks for the relationship `undefined`.
      for (const id of ['undefined', '']) expect(withPicture('<picture r:id="p"/>', id)).to.equal(true);
    });

    it('counts shared images once when one sheet is missing and counts an untyped relationship separately', () => {
      const withSharedImage = (omitType: boolean): ArrayBuffer => book((sheet, parts) => {
        const target = '../media/drawings.png';
        parts['xl/media/drawings.png'] = drawing;
        const worksheet = `xl/worksheets/sheet${sheet}.xml`;
        if (sheet === 4) delete parts[worksheet];
        else parts[worksheet] = parts[worksheet]!.replace('</worksheet>', '<picture r:id="p"/></worksheet>');
        const relationships = related(['p', 'image', target], ['q', 'image', target]);
        parts[`xl/worksheets/_rels/sheet${sheet}.xml.rels`] = sheet === 4 && omitType
          ? relationships.replace(`Id="q" Type="${RELATIONS}/image"`, 'Id="q"')
          : relationships;
      });

      expect(passes(withSharedImage(false)), 'both relationships identify the same background image').to.equal(true);
      expect(passes(withSharedImage(true)), 'the untyped relationship is counted separately').to.equal(false);
    });

    it('finds a shared part however the relationship names it', () => {
      const part = (): string => 'comments1.xml';
      for (const target of ['/xl/comments1.xml', '.././Comments1.xml', '..\\comments1.xml', '../x/../comments1.xml', '..&#x2f;comments1.xml', '../<![CDATA[comments1]]>.xml', '../comments_x0031_.xml']) {
        const source = withComments(part, () => target);
        const read = cells(source) > 16;
        expect(passes(source), target).to.equal(!read);
        expect(read, `${target} is read`).to.equal(target !== '..\\comments1.xml');
      }
      const unlisted = rewrite(withComments(part), (name, text) => [name, name === 'xl/_rels/workbook.xml.rels' ? text.replace(/Id="rId[1-4]"/g, 'Id="other"') : text]);
      expect(cells(unlisted) > 16, 'read without a list').to.equal(true);
      expect(passes(unlisted), 'without a list').to.equal(false);
    });

    it('opens a workbook with comments on each sheet, and one with a linked workbook', async () => {
      expect(await shown(withComments(sheet => `comments${sheet}.xml`))).to.equal(LOADED);
      expect(await shown(withDrawings(sheet => `drawings/vml${sheet}.xml`))).to.equal(LOADED);
      const linked = (times: number): ArrayBuffer => rewrite(book((_sheet, parts) => { parts['xl/externalLinks/externalLink1.xml'] = '<externalLink/>'; }), (name, text) => [name, name === '[Content_Types].xml'
        ? text.replace('</Types>', `${'<Override PartName="/xl/externalLinks/externalLink1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml"/>'.repeat(times)}</Types>`) : text]);
      expect(await shown(linked(1))).to.equal(LOADED);
      expect(await shown(linked(2))).to.equal(TOO_LARGE);
    });

    describe('comments of one cell', () => {
      const THREADED = 'http://schemas.microsoft.com/office/2017/10/relationships/threadedComment';
      const note = (attributes: string): string => `<comment ${attributes}><text><t>Note</t></text></comment>`;
      const notes = (content: string): string => `<comments><commentList>${content}</commentList></comments>`;
      const reply = (attributes: string, close = '</threadedComment>'): string => `<threadedComment ${attributes}><text>Reply</text>${close}`;
      const replies = (content: string): string => `<ThreadedComments>${content}</ThreadedComments>`;
      /** A workbook whose first sheet has these parts. */
      const withParts = (...parts: [type: string, content: string][]): ArrayBuffer => book((sheet, files) => {
        if (sheet > 1) return;
        parts.forEach(([, content], index) => { files[`xl/notes/part${index}.xml`] = content; });
        files['xl/worksheets/_rels/sheet1.xml.rels'] = `<Relationships>${parts.map(([type], index) =>
          `<Relationship Id="r${index}" Type="${type}" Target="../notes/part${index}.xml"/>`).join('')}</Relationships>`;
      });
      const NOTES = `${RELATIONS}/comments`;
      /** The most comments that SheetJS gives to one cell. */
      const most = (source: ArrayBuffer): number => Math.max(0, ...Object.values(XLSX.read(source, { type: 'array' }).Sheets)
        .flatMap(sheet => Object.values(sheet).map(cell => (cell as { c?: unknown[] }).c?.length ?? 0)));

      for (const [bookType, threaded] of [['xlsx', false], ['xlsx', true], ['xlsm', false], ['xlsb', false], ['xlsb', true]] as const) {
        it(`limits the ${threaded ? 'replies' : 'notes'} of a written .${bookType} file`, async () => {
          const written = (count: number): ArrayBuffer => {
            const sheet = XLSX.utils.aoa_to_sheet([['Item', 'Amount'], ['Widget', 1]]);
            sheet['B1'].c = Array.from({ length: count }, () => ({ a: 'A', t: 'Text', T: threaded }));
            const file = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(file, sheet, 'Sheet1');
            return XLSX.write(file, { type: 'array', bookType }) as ArrayBuffer;
          };
          expect(most(written(1_001))).to.equal(1_001);
          expect(await shown(written(1_001))).to.equal(TOO_LARGE);
          expect(await shown(written(400))).to.equal(LOADED);
        });
      }

      it('counts the comments of a cell however the parts write them', async () => {
        const cases: [name: string, source: ArrayBuffer][] = [
          ['two parts', withParts([NOTES, notes(note('ref="B1"').repeat(501))], [NOTES, notes(note('ref="B1"').repeat(501))])],
          ['prefix', withParts([NOTES, notes(`<x:comment ref="B1"></x:comment>`.repeat(1_001))])],
          ['upper case', withParts([NOTES, notes(note('REF="B1"').repeat(1_001))])],
          ['repeated attribute', withParts([NOTES, notes(Array.from({ length: 1_001 }, (_, row) => note(`ref="C${row + 1}" REF="B1"`)).join(''))])],
          ['bracket in a value', withParts([NOTES, notes(note('ref="B1" x=">" ref="C1"').repeat(1_001))])],
          ['one opening tag', withParts([THREADED, replies(reply('ref="B1"', '</threadedComment>'.repeat(1_001)))])],
          ['opening tag without attributes', withParts([THREADED, replies(reply('ref="B1"') + '<threadedComment></threadedComment>'.repeat(1_000))])],
          ['bracket in a value of a reply', withParts([THREADED, replies(reply('x=">" ref="B1"').repeat(1_001))])],
        ];
        for (const [name, source] of cases) {
          expect(most(source), `${name} in SheetJS`).to.be.greaterThan(1_000);
          expect(await shown(source), name).to.equal(TOO_LARGE);
        }
      });

      it('counts notes in a binary and in a text part of one sheet together', async () => {
        const sheet = XLSX.utils.aoa_to_sheet([['Item', 'Amount'], ['Widget', 1]]);
        sheet['B1'].c = Array.from({ length: 600 }, () => ({ a: 'A', t: 'Text' }));
        const file = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(file, sheet, 'Sheet1');
        const files = unzipSync(new Uint8Array(XLSX.write(file, { type: 'array', bookType: 'xlsb' }) as ArrayBuffer));
        const list = 'xl/worksheets/_rels/sheet1.bin.rels';
        const source = (type: string, content: string): ArrayBuffer => zipSync({
          ...files, 'xl/more.xml': strToU8(content),
          [list]: strToU8(strFromU8(files[list]!).replace('</Relationships>', `<Relationship Id="more" Type="${type}" Target="../more.xml"/></Relationships>`)),
        }).slice().buffer;
        for (const [type, content] of [[NOTES, (count: number) => notes(note('ref="B1"').repeat(count))], [THREADED, (count: number) => replies(reply('ref="B1"').repeat(count))]] as const) {
          expect(await shown(source(type, content(600))), type).to.equal(TOO_LARGE);
          expect(await shown(source(type, content(300))), type).to.equal(LOADED);
        }
      });

      it('takes all spellings of a reference as one cell', async () => {
        const references = Array.from({ length: 1_001 }, (_, index) => `ref="${['B1', '$B$1', 'B01', '1B', 'B1x', ' B1 '][index % 6]}"`);
        for (const [type, content] of [[NOTES, notes(references.map(note).join(''))], [THREADED, replies(references.map(reference => reply(reference)).join(''))]] as const) {
          expect(await shown(withParts([type, content])), type).to.equal(TOO_LARGE);
        }
      });

      it('refuses comments and persons in UTF-16, and leaves a data model alone', async () => {
        const wide = (text: string, littleEndian: boolean): Uint8Array => {
          const view = new DataView(new ArrayBuffer(2 + text.length * 2));
          view.setUint16(0, 0xfeff, littleEndian);
          [...text].forEach((character, index) => view.setUint16(2 + index * 2, character.charCodeAt(0), littleEndian));
          return new Uint8Array(view.buffer);
        };
        const source = (type: string, content: string, littleEndian = true, before: number[] = []): ArrayBuffer => {
          const files = unzipSync(new Uint8Array(book((sheet, parts) => {
            if (sheet > 1) return;
            parts['xl/worksheets/_rels/sheet1.xml.rels'] = `<Relationships><Relationship Id="r" Type="${type}" Target="../model/part.xml"/></Relationships>`;
            parts['[Content_Types].xml'] = parts['[Content_Types].xml']!.replace('</Types>', type === 'person'
              ? '<Override PartName="/xl/model/part.xml" ContentType="application/vnd.ms-excel.person+xml"/></Types>' : '</Types>');
          })));
          return zipSync({ ...files, 'xl/model/part.xml': Uint8Array.from([...before, ...wide(content, littleEndian)]) }).slice().buffer;
        };
        for (const [type, content] of [[NOTES, notes(note('ref="B1"'))], [THREADED, replies(reply('ref="B1"'))], ['person', '<personList><person id="1"/></personList>']] as const) {
          for (const littleEndian of [true, false]) expect(await shown(source(type, content, littleEndian)), type).to.equal(FAILED);
          expect(await shown(source(type, content, false, [0])), `${type}, one byte later`).to.equal(FAILED);
        }
        expect(await shown(source('other', '<Model/>'))).to.equal(LOADED);
      });

      it('has no limit for the comments of a whole sheet', async () => {
        const each = (write: (attributes: string) => string): string => Array.from({ length: 5_000 }, (_, row) => write(`ref="B${row + 1}"`)).join('');
        expect(await shown(withParts([NOTES, notes(each(note))], [THREADED, replies(each(reply))]))).to.equal(LOADED);
      });

      it('limits how often the author of a reply is looked up', async () => {
        const people = (count: number): ArrayBuffer => rewrite(withParts(
          [THREADED, replies(Array.from({ length: 3_000 }, (_, row) => reply(`ref="B${row + 1}" personId="last"`)).join(''))],
          ['other', `<personList>${Array.from({ length: count }, (_, id) => `<person id="${id}" displayName="P"/>`).join('')}</personList>`],
        ), (name, text) => [name, name === '[Content_Types].xml'
          ? text.replace('</Types>', '<Override PartName="/xl/notes/part1.xml" ContentType="application/vnd.ms-excel.person+xml"/></Types>') : text]);
        expect(await shown(people(1_000))).to.equal(LOADED);
        expect(await shown(people(4_000))).to.equal(TOO_LARGE);
      });
    });
  });
});
