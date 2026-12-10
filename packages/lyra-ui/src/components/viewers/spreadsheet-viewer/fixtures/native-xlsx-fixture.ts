import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { SaxesParser } from 'saxes';
import type { XlsxNativeDeps } from '../xlsx-native-reader.js';

/** The real optional peers, wired as the loader wires them. */
export const NATIVE_XLSX_DEPS: XlsxNativeDeps = { unzipSync, SaxesParser } as unknown as XlsxNativeDeps;

export function xmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\x22/g, '&quot;');
}

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CONTENT_TYPES = 'http://schemas.openxmlformats.org/package/2006/content-types';
const PACKAGE_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

export interface WorkbookFixture {
  /** Worksheet `<sheetData>` children (or whole worksheet bodies when `raw` is set), keyed by sheet name. */
  sheets: { name: string; data: string; head?: string; raw?: string }[];
  sharedStrings?: string[] | string;
  styles?: string;
  workbookPr?: string;
  /** Extra or replacement archive parts. */
  parts?: Record<string, string | Uint8Array>;
  /** Archive parts to leave out. */
  omit?: string[];
  level?: 0 | 6;
}

/** Builds a small, valid Office Open XML workbook archive in memory. */
export function buildWorkbook(fixture: WorkbookFixture): Uint8Array {
  const files: Record<string, string | Uint8Array> = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="${CONTENT_TYPES}"/>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${PACKAGE_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  };
  const rels: string[] = [];
  const entries: string[] = [];
  fixture.sheets.forEach((sheet, index) => {
    rels.push(`<Relationship Id="rId${index + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`);
    entries.push(`<sheet name="${xmlText(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`);
    files[`xl/worksheets/sheet${index + 1}.xml`] = sheet.raw
      ?? `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${MAIN}" xmlns:r="${REL}">${sheet.head ?? ''}<sheetData>${sheet.data}</sheetData></worksheet>`;
  });
  if (fixture.sharedStrings !== undefined) {
    rels.push(`<Relationship Id="rIdS" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/>`);
    files['xl/sharedStrings.xml'] = typeof fixture.sharedStrings === 'string'
      ? fixture.sharedStrings
      : `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="${MAIN}">${fixture.sharedStrings.map((text) => `<si><t xml:space="preserve">${xmlText(text)}</t></si>`).join('')}</sst>`;
  }
  if (fixture.styles !== undefined) {
    rels.push(`<Relationship Id="rIdT" Type="${REL}/styles" Target="styles.xml"/>`);
    files['xl/styles.xml'] = `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="${MAIN}">${fixture.styles}</styleSheet>`;
  }
  files['xl/workbook.xml'] = `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${MAIN}" xmlns:r="${REL}">${fixture.workbookPr ?? ''}<sheets>${entries.join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels'] = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${PACKAGE_REL}">${rels.join('')}</Relationships>`;
  Object.assign(files, fixture.parts);
  for (const name of fixture.omit ?? []) delete files[name];
  const zippable: Zippable = {};
  for (const [name, content] of Object.entries(files)) zippable[name] = typeof content === 'string' ? strToU8(content) : content;
  return zipSync(zippable, { level: fixture.level ?? 6 });
}

/** One `<row>` of inline-string, number and boolean cells starting at column A. */
export function inlineRow(row: number, values: readonly (string | number | boolean)[]): string {
  const cells = values.map((value, index) => {
    const ref = `${String.fromCharCode(65 + index)}${row}`;
    if (typeof value === 'string') return `<c r="${ref}" t="inlineStr"><is><t>${xmlText(value)}</t></is></c>`;
    if (typeof value === 'boolean') return `<c r="${ref}" t="b"><v>${value ? 1 : 0}</v></c>`;
    return `<c r="${ref}"><v>${value}</v></c>`;
  });
  return `<row r="${row}">${cells.join('')}</row>`;
}

export function arrayBufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
