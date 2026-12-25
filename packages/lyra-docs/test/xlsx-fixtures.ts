import { strToU8, zipSync } from 'fflate';

/** Hand-written workbooks. No spreadsheet library writes any part, so a test decides every byte. */
export const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
export const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const sheetType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
export const WORKBOOK_TYPES = {
  xlsx: `${sheetType}sheet.main+xml`, xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.main+xml',
  xltx: `${sheetType}template.main+xml`, xltm: 'application/vnd.ms-excel.template.macroEnabled.main+xml',
} as const;

export type Parts = Record<string, string | Uint8Array>;
export const zip = (parts: Parts, stored: readonly string[] = []): Uint8Array =>
  zipSync(Object.fromEntries(Object.entries(parts).map(([name, value]) => [name, [typeof value === 'string' ? strToU8(value) : value, { level: stored.includes(name) ? 0 : 6 }]])));

/** `[id, type, target, external?]`; a type without a colon is an Office relationship. */
export type Relation = readonly [id: string, type: string, target: string, external?: boolean];
export const relations = (...entries: readonly Relation[]): string => `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${entries.map(([id, type, target, external]) =>
  `<Relationship Id="${id}" Type="${type.includes(':') ? type : `${RELATIONSHIPS}/${type}`}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;

export interface SheetInput {
  readonly name?: string;
  /** The content of `sheetData`. */
  readonly rows?: string;
  readonly before?: string;
  readonly after?: string;
  readonly state?: string;
  readonly relations?: readonly Relation[];
  /** The complete part, instead of the pieces above. */
  readonly part?: string;
}
export interface WorkbookInput {
  readonly sheets: readonly (string | SheetInput)[];
  /** The content of `definedNames`. */
  readonly names?: string;
  readonly strings?: readonly string[];
  /** The content of `cellXfs` after its first, general format; `formats` is that of `numFmts`. */
  readonly styles?: readonly string[];
  readonly formats?: string;
  readonly properties?: string;
  readonly calculation?: string;
  readonly kind?: keyof typeof WORKBOOK_TYPES;
  readonly calcChain?: readonly string[];
  /** Extra or replaced parts, applied last. */
  readonly parts?: Parts;
}
export const GENERAL = '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>';
export const stylesPart = (styles: readonly string[] = [], formats = ''): string => `${HEAD}<styleSheet xmlns="${MAIN}">${formats && `<numFmts>${formats}</numFmts>`}` +
  '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills>' +
  '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  `<cellXfs count="${styles.length + 1}">${GENERAL}${styles.join('')}</cellXfs></styleSheet>`;
export const worksheet = (input: SheetInput): string => input.part ??
  `${HEAD}<worksheet xmlns="${MAIN}" xmlns:r="${RELATIONSHIPS}">${input.before ?? ''}<sheetData>${input.rows ?? ''}</sheetData>${input.after ?? ''}</worksheet>`;

export function workbookParts(input: WorkbookInput): Parts {
  const sheets = input.sheets.map(sheet => typeof sheet === 'string' ? { rows: sheet } : sheet), list: Relation[] = [], overrides: [string, string][] = [];
  const parts: Parts = {};
  const add = (id: string, type: string, name: string, content: string, contentType: string) => {
    list.push([id, type, name]); parts[`xl/${name}`] = content; overrides.push([`/xl/${name}`, contentType]);
  };
  sheets.forEach((sheet, index) => {
    add(`s${index + 1}`, 'worksheet', `worksheets/sheet${index + 1}.xml`, worksheet(sheet), `${sheetType}worksheet+xml`);
    if (sheet.relations) parts[`xl/worksheets/_rels/sheet${index + 1}.xml.rels`] = relations(...sheet.relations);
  });
  add('styles', 'styles', 'styles.xml', stylesPart(input.styles, input.formats), `${sheetType}styles+xml`);
  if (input.strings) add('strings', 'sharedStrings', 'sharedStrings.xml', `${HEAD}<sst xmlns="${MAIN}">${input.strings.map(text => `<si>${text.startsWith('<') ? text : `<t>${text}</t>`}</si>`).join('')}</sst>`, `${sheetType}sharedStrings+xml`);
  if (input.calcChain) add('chain', 'calcChain', 'calcChain.xml', `${HEAD}<calcChain xmlns="${MAIN}">${input.calcChain.map(cell => `<c r="${cell}" i="1"/>`).join('')}</calcChain>`, `${sheetType}calcChain+xml`);
  return {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${WORKBOOK_TYPES[input.kind ?? 'xlsx']}"/>` +
      `${overrides.map(([part, type]) => `<Override PartName="${part}" ContentType="${type}"/>`).join('')}</Types>`,
    '_rels/.rels': relations(['rId1', 'officeDocument', 'xl/workbook.xml']),
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONSHIPS}">${input.properties ?? ''}<sheets>${sheets.map((sheet, index) =>
      `<sheet name="${sheet.name ?? `Sheet${index + 1}`}" sheetId="${index + 1}"${sheet.state ? ` state="${sheet.state}"` : ''} r:id="s${index + 1}"/>`).join('')}</sheets>` +
      `${input.names ? `<definedNames>${input.names}</definedNames>` : ''}${input.calculation ?? ''}</workbook>`,
    'xl/_rels/workbook.xml.rels': relations(...list),
    ...parts, ...input.parts,
  };
}
export const workbook = (input: WorkbookInput): Uint8Array => zip(workbookParts(input));

/** `row(1, '<c r="A1"/>')`. */
export const row = (number: number, cells: string, attributes = ''): string => `<row r="${number}"${attributes}>${cells}</row>`;
export const number = (name: string, value: number | string, attributes = ''): string => `<c r="${name}"${attributes}><v>${value}</v></c>`;
export const formula = (name: string, text: string, value: number | string = 0, attributes = ''): string => `<c r="${name}"${attributes}><f>${text}</f><v>${value}</v></c>`;

const other = (type: string) => `application/vnd.openxmlformats-officedocument.${type}+xml`;
/**
 * One workbook with one of everything a cell edit must not disturb: styles, shared and array formulas, validation, conditional
 * formats with extensions, a table, a pivot table, notes and threaded comments, a chart, a picture, a shape, sparklines, printer
 * settings, properties, custom XML, a part of an unknown kind and, on request, macros.
 */
export function everything(macros = false, sheetProtection = ''): Parts {
  const x14 = 'xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main" xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main"';
  const threads = 'http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments', chart = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
  const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/main', anchors = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
  const base = workbookParts({
    kind: macros ? 'xlsm' : 'xlsx', calcChain: ['C2', 'C3', 'C4', 'C5', 'C6', 'E5', 'B7', 'C7', 'E7'],
    properties: '<workbookPr defaultThemeVersion="166925"/><workbookProtection lockStructure="1"/><bookViews><workbookView activeTab="0"/></bookViews>',
    calculation: '<calcPr calcId="191029" iterate="1"/><pivotCaches><pivotCache cacheId="5" r:id="pivots"/></pivotCaches>' +
      '<extLst><ext uri="{140A7094-0E35-4892-8432-C4D2E57EDEB5}" xmlns:x15="http://schemas.microsoft.com/office/spreadsheetml/2010/11/main"><x15:workbookPr chartTrackingRefBase="1"/></ext></extLst>',
    names: '<definedName name="_xlnm.Print_Titles" localSheetId="0">Data!$1:$1</definedName><definedName name="Rate" comment="tax">Data!$D$1</definedName><definedName name="Total">SUM(Data!$B$2:$B$6)</definedName>',
    strings: ['Item', 'Amount', '<r><t xml:space="preserve">Rich </t></r><r><rPr><b/><color rgb="FFFF0000"/></rPr><t>bold</t></r>', '<t xml:space="preserve">  spaces  </t>',
      'line1\nline2', '<t>漢字</t><rPh sb="0" eb="2"><t>カンジ</t></rPh>', 'merged title'],
    formats: '<numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;EUR&quot;"/><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd"/>',
    styles: ['<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1" applyProtection="1"><alignment horizontal="center" wrapText="1"/><protection locked="0" hidden="1"/></xf>',
      '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>', '<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0"/>',
      '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" quotePrefix="1"/>', '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0"/>', '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyBorder="1"/>'],
    sheets: [{
      name: 'Data',
      relations: [['rId1', 'hyperlink', 'https://example.com/a?b=1&amp;c=2', true], ['rId2', 'printerSettings', '../printerSettings/printerSettings1.bin'], ['rId3', 'drawing', '../drawings/drawing1.xml'],
        ['rId4', 'vmlDrawing', '../drawings/vmlDrawing1.vml'], ['rId5', 'table', '../tables/table1.xml'], ['rId6', 'comments', '../comments1.xml'],
        ['rId7', 'http://schemas.microsoft.com/office/2017/10/relationships/threadedComment', '../threadedComments/threadedComment1.xml']],
      before: '<sheetPr><tabColor rgb="FFFFC000"/><outlinePr summaryBelow="0"/></sheetPr><dimension ref="A1:G12"/><sheetViews><sheetView showGridLines="0" tabSelected="1" workbookViewId="0">' +
        '<pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>' +
        '<cols><col min="1" max="1" width="24.7109375" customWidth="1"/><col min="2" max="2" width="13.5" style="5" customWidth="1"/><col min="6" max="6" width="0" hidden="1" customWidth="1"/></cols>',
      rows: '<row r="1" spans="1:7" ht="30" customHeight="1"><c r="A1" s="1" t="s"><v>0</v></c><c r="B1" s="1" t="s"><v>1</v></c><c r="D1" s="3"><v>0.2</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" s="5"><v>10</v></c><c r="C2" s="5"><f t="shared" ref="C2:C6" si="0">B2*Rate</f><v>2</v></c><c r="D2" s="2"><v>45292</v></c><c r="E2" t="b"><v>1</v></c></row>' +
        '<row r="3"><c r="A3" t="s"><v>3</v></c><c r="B3" s="5"><v>20</v></c><c r="C3" s="5"><f t="shared" si="0"/><v>4</v></c><c r="E3" t="e"><v>#N/A</v></c></row>' +
        '<row r="4" hidden="1" outlineLevel="1"><c r="A4" t="s"><v>4</v></c><c r="B4" s="5"><v>30</v></c><c r="C4" s="5"><f t="shared" si="0"/><v>6</v></c><c r="E4" t="inlineStr"><is><t>inline</t></is></c></row>' +
        '<row r="5"><c r="A5" t="s"><v>5</v></c><c r="B5" s="5"><v>40</v></c><c r="C5" s="5"><f t="shared" si="0"/><v>8</v></c><c r="E5" s="4" t="str"><f>"x"&amp;A5</f><v>x漢字</v></c></row>' +
        '<row r="6"><c r="A6" s="6"/><c r="B6" s="5"><v>50</v></c><c r="C6" s="5"><f t="shared" si="0"/><v>10</v></c></row>' +
        '<row r="7"><c r="B7" s="5"><f>SUM(B2:B6)</f><v>150</v></c><c r="C7"><f t="array" ref="C7:D7">TRANSPOSE(B2:B3)</f><v>10</v></c><c r="D7"><v>20</v></c><c r="E7"><f>TODAY()</f><v>45292</v></c></row>' +
        '<row r="9"><c r="A9" s="1" t="s"><v>6</v></c><c r="B9" s="1"/><c r="C9" s="1"/></row>',
      after: `${sheetProtection}<autoFilter ref="A1:C6"/><mergeCells count="1"><mergeCell ref="A9:C10"/></mergeCells><conditionalFormatting sqref="B2:B6"><cfRule type="cellIs" priority="1" operator="greaterThan"><formula>25</formula></cfRule>` +
        '<cfRule type="dataBar" priority="3"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF638EC6"/></dataBar></cfRule></conditionalFormatting>' +
        '<dataValidations count="1"><dataValidation type="whole" allowBlank="1" error="1..100" sqref="B2:B6"><formula1>1</formula1><formula2>100</formula2></dataValidation></dataValidations>' +
        '<hyperlinks><hyperlink ref="A2" r:id="rId1" tooltip="site"/></hyperlinks><pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="9" r:id="rId2"/>' +
        '<headerFooter><oddHeader>&amp;CTitle</oddHeader></headerFooter><drawing r:id="rId3"/><legacyDrawing r:id="rId4"/><tableParts count="1"><tablePart r:id="rId5"/></tableParts>' +
        `<extLst><ext uri="{05C60535-1F16-4fd2-B633-F4F36F0B64E0}" ${x14}><x14:sparklineGroups><x14:sparklineGroup type="column"><x14:sparklines><x14:sparkline><xm:f>Data!B2:B6</xm:f><xm:sqref>G2</xm:sqref></x14:sparkline></x14:sparklines></x14:sparklineGroup></x14:sparklineGroups></ext></extLst>`,
    }, {
      name: 'Summary &amp; more', rows: '<row r="1"><c r="A1"><f>Data!B7*2</f><v>300</v></c><c r="B1"><f>Total</f><v>150</v></c></row>', relations: [['rId1', 'pivotTable', '../pivotTables/pivotTable1.xml']],
    }],
  });
  const types: Record<string, string> = {
    'xl/tables/table1.xml': other('spreadsheetml.table'), 'xl/comments1.xml': other('spreadsheetml.comments'), 'xl/threadedComments/threadedComment1.xml': 'application/vnd.ms-excel.threadedcomments+xml',
    'xl/drawings/drawing1.xml': other('drawing'), 'xl/charts/chart1.xml': other('drawingml.chart'), 'xl/pivotTables/pivotTable1.xml': other('spreadsheetml.pivotTable'),
    'xl/pivotCache/pivotCacheDefinition1.xml': other('spreadsheetml.pivotCacheDefinition'), 'docProps/custom.xml': other('custom-properties'), 'xl/vendor/state1.xml': 'application/vnd.example.state+xml',
    ...(macros ? { 'xl/vbaProject.bin': 'application/vnd.ms-office.vbaProject' } : {}),
  };
  const more: Relation[] = [['pivots', 'pivotCacheDefinition', 'pivotCache/pivotCacheDefinition1.xml'], ['custom', 'customXml', '../customXml/item1.xml'], ['vendor', 'http://example.com/relationships/state', 'vendor/state1.xml'],
    ...(macros ? [['macros', 'http://schemas.microsoft.com/office/2006/relationships/vbaProject', 'vbaProject.bin'] as const] : [])];
  const extra = (part: string, close: string, xml: string) => (base[part] as string).replace(close, xml + close);
  const listed = (entries: readonly Relation[]) => relations(...entries).replace(/^[^]*?<Relationships[^>]*>|<\/Relationships>$/g, '');
  return {
    ...base,
    '[Content_Types].xml': extra('[Content_Types].xml', '</Types>', `<Default Extension="png" ContentType="image/png"/><Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/>` +
      `<Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.printerSettings"/>${Object.entries(types).map(([part, type]) => `<Override PartName="/${part}" ContentType="${type}"/>`).join('')}`),
    '_rels/.rels': relations(['rId1', 'officeDocument', 'xl/workbook.xml'], ['rId4', 'custom-properties', 'docProps/custom.xml']),
    'xl/_rels/workbook.xml.rels': extra('xl/_rels/workbook.xml.rels', '</Relationships>', listed(more)),
    'docProps/custom.xml': '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="2" name="Project"><vt:lpwstr>Alpha</vt:lpwstr></property></Properties>',
    'xl/pivotTables/pivotTable1.xml': `<pivotTableDefinition xmlns="${MAIN}" name="Pivot1" cacheId="5" dataCaption="Values"><location ref="A5:B8" firstHeaderRow="1" firstDataRow="1" firstDataCol="1"/></pivotTableDefinition>`,
    'xl/pivotTables/_rels/pivotTable1.xml.rels': relations(['rId1', 'pivotCacheDefinition', '../pivotCache/pivotCacheDefinition1.xml']),
    'xl/pivotCache/pivotCacheDefinition1.xml': `<pivotCacheDefinition xmlns="${MAIN}" recordCount="0"><cacheSource type="worksheet"><worksheetSource ref="A1:B6" sheet="Data"/></cacheSource></pivotCacheDefinition>`,
    'xl/tables/table1.xml': `<table xmlns="${MAIN}" id="1" name="Items" displayName="Items" ref="A1:C6" totalsRowShown="0"><autoFilter ref="A1:C6"/><tableColumns count="3"><tableColumn id="1" name="Item"/><tableColumn id="2" name="Amount"/><tableColumn id="3" name="Column1"/></tableColumns></table>`,
    'xl/comments1.xml': `<comments xmlns="${MAIN}"><authors><author>Author One</author></authors><commentList><comment ref="A2" authorId="0"><text><t>A note</t></text></comment></commentList></comments>`,
    'xl/threadedComments/threadedComment1.xml': `<ThreadedComments xmlns="${threads}"><threadedComment ref="B2" dT="2026-01-01T00:00:00.00" personId="{AAAAAAAA-0000-0000-0000-000000000001}" id="{99999999-0000-0000-0000-000000000001}"><text>Is this right?</text></threadedComment></ThreadedComments>`,
    'xl/drawings/vmlDrawing1.vml': '<xml xmlns:v="urn:schemas-microsoft-com:vml"><v:shape id="s1" type="#t202" fillcolor="#ffffe1"/></xml>',
    'xl/drawings/drawing1.xml': `<xdr:wsDr xmlns:xdr="${anchors}" xmlns:a="${drawing}"><xdr:oneCellAnchor><xdr:from><xdr:col>8</xdr:col></xdr:from><xdr:pic><xdr:blipFill><a:blip xmlns:r="${RELATIONSHIPS}" r:embed="rId2"/></xdr:blipFill></xdr:pic></xdr:oneCellAnchor></xdr:wsDr>`,
    'xl/drawings/_rels/drawing1.xml.rels': relations(['rId1', 'chart', '../charts/chart1.xml'], ['rId2', 'image', '../media/image1.png']),
    'xl/charts/chart1.xml': `<c:chartSpace xmlns:c="${chart}"><c:chart><c:plotArea><c:barChart><c:ser><c:val><c:numRef><c:f>Data!$B$2:$B$6</c:f></c:numRef></c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>`,
    'xl/media/image1.png': Uint8Array.from({ length: 96 }, (_, index) => index < 8 ? [137, 80, 78, 71, 13, 10, 26, 10][index]! : (index * 7) & 255),
    'xl/printerSettings/printerSettings1.bin': Uint8Array.from({ length: 220 }, (_, index) => (index * 7) & 255),
    'customXml/item1.xml': '<b:data xmlns:b="urn:example:data"><b:id>42</b:id></b:data>',
    'xl/vendor/state1.xml': '<state xmlns="http://example.com/state"><k>keep me</k></state>',
    ...(macros ? { 'xl/vbaProject.bin': Uint8Array.from({ length: 4096 }, (_, index) => (index * 31) & 255) } : {}),
  };
}
