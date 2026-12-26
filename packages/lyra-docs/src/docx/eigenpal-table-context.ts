import type { DocxEditorInstance } from '@docx-editor.dev/core';
import type { DocxCommandAvailability, DocxTableAction, DocxTableContext } from './types.js';

export type TableReaders = Pick<typeof import('@docx-editor.dev/core/store'), 'findNode' | 'parentNodeOf'>;

/** Copy rendered context only after input settlement: the core layout getter can flush text. */
export function tableContext(editor: DocxEditorInstance): Readonly<DocxTableContext> | null {
  const table = typeof editor.getSelectedTable === 'function' ? editor.getSelectedTable() : null;
  if (!table || !Number.isSafeInteger(table.rowCount) || table.rowCount < 1 ||
    !Number.isSafeInteger(table.columnCount) || table.columnCount < 1) return null;
  const coordinate = (value: number | undefined, size: number) =>
    value !== undefined && Number.isSafeInteger(value) && value >= 0 && value < size ? value : null;
  return Object.freeze({ rows: table.rowCount, columns: table.columnCount,
    rowIndex: coordinate(table.cell?.row, table.rowCount), columnIndex: coordinate(table.cell?.column, table.columnCount) });
}

export function tableAvailability(editor: DocxEditorInstance, action: DocxTableAction, table: Readonly<DocxTableContext> | null): DocxCommandAvailability {
  const surface = editor.surface;
  if (!surface) return { enabled: false, reason: 'no-selection' };
  const state = surface.state();
  if (surface.storyScope().kind !== 'body' || state.cellSelection ||
    state.selection.anchor.paragraphId !== state.selection.head.paragraphId ||
    state.selection.anchor.offset !== state.selection.head.offset) return { enabled: false, reason: 'unsupported' };
  // Absence of rendered context is not proof of an outside-table caret. Execution resolves ancestry.
  if (action.type === 'insert-table') return { enabled: !table, ... (table ? { reason: 'unsupported' as const } : {}) };
  return table ? { enabled: true } : { enabled: false, reason: 'unsupported' };
}
