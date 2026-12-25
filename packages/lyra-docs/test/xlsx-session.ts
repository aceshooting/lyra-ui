import assert from 'node:assert/strict';
import { createXlsxSession, parseXlsxCellName, type XlsxCell, type XlsxCellAddress, type XlsxCellEdit, type XlsxCellValue, type XlsxEditResult, type XlsxSession, type XlsxSessionOptions } from '../src/xlsx/index.js';

/** A session on a workbook that must open. */
export async function openSession(bytes: Uint8Array, options: XlsxSessionOptions = {}): Promise<XlsxSession> {
  const created = createXlsxSession(options);
  assert(created.ok);
  const opened = await created.value.open(bytes);
  assert.deepEqual(opened.ok ? 'opened' : opened.code, 'opened');
  return created.value;
}
export async function openCode(bytes: Uint8Array, options: XlsxSessionOptions = {}): Promise<string> {
  const created = createXlsxSession(options);
  assert(created.ok);
  const opened = await created.value.open(bytes);
  return opened.ok ? 'opened' : opened.code;
}
export function address(name: string, sheet = 0): XlsxCellAddress {
  const place = parseXlsxCellName(name);
  assert(place, `${name} is a cell`);
  return { sheet, ...place };
}
export const edit = (name: string, value: XlsxCellValue, sheet = 0): XlsxCellEdit => ({ ...address(name, sheet), value });
export function setCells(session: XlsxSession, ...edits: XlsxCellEdit[]): XlsxEditResult { return session.setCells(edits); }
export function commit(session: XlsxSession, ...edits: XlsxCellEdit[]): void {
  const result = session.setCells(edits);
  assert.equal(result.ok ? 'done' : result.code, 'done');
}
/** The cell as read, or undefined when the workbook has none there. */
export function cellAt(session: XlsxSession, name: string, sheet = 0): XlsxCell | undefined {
  const { row, column } = address(name, sheet);
  const read = session.readCells({ sheet, startRow: row, startColumn: column, endRow: row, endColumn: column });
  assert(read.ok);
  return read.value.cells[0];
}
export async function savedBytes(session: XlsxSession): Promise<Uint8Array> {
  const saved = await session.exportBytes();
  assert(saved.ok, saved.ok ? '' : saved.code);
  return saved.value;
}
/** Opens, edits and saves in one go. */
export async function editedBytes(bytes: Uint8Array, ...edits: XlsxCellEdit[]): Promise<Uint8Array> {
  const session = await openSession(bytes);
  commit(session, ...edits);
  return savedBytes(session);
}
