import type { Node as PMNode, NodeType, ResolvedPos, Schema } from 'prosemirror-model';
import type { Command, EditorState, Plugin, Transaction } from 'prosemirror-state';
import type { EditorView, NodeView } from 'prosemirror-view';
import type { HtmlSanitizer } from '../../../internal/optional-peer-capabilities.js';
import type { ProseMirrorKit } from './prosemirror-loader.js';
import {
  RICH_TEXT_MAX_HTML_LENGTH,
  richTextLinkSchemes,
  safeRichTextImageSrc,
  sanitizeRichTextHtml,
  type RichTextImagePolicy,
  type RichTextSanitizeOptions,
  type RichTextSanitizeResult,
} from './rich-text-sanitize.js';
import { safeLinkHrefWithin } from '../../../internal/safe-url.js';
import { finiteCount } from '../../../internal/numbers.js';
import type {
  RichTextAction,
  RichTextFormatOptions,
} from './rich-text-toolbar.js';

export type {
  RichTextAction,
  RichTextFormatOptions,
};

/** Extended sanitization options enabling opt-in task lists and tables. */
export interface RichTextExtendedSanitizeOptions extends RichTextSanitizeOptions {
  readonly taskList?: boolean;
  readonly table?: boolean;
}

const MAX_TABLE_ROWS = 20;
const MAX_TABLE_COLUMNS = 12;
const MAX_TABLE_SPAN = 20;

const BASE_BLOCK_TAGS = [
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'pre', 'hr', 'br',
];
const BASE_MARK_TAGS = ['strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'code', 'a'];
const TABLE_TAGS = ['table', 'thead', 'tbody', 'tr', 'th', 'td'];
const BASE_ALLOWED_ATTR = ['href', 'start', 'src', 'alt'];
const FORBID_ATTR = ['style', 'srcset', 'srcdoc', 'formaction', 'action', 'xlink:href'];
const FORBID_TAGS = [
  'style', 'script', 'form', 'input', 'button', 'select', 'textarea', 'option',
  'iframe', 'object', 'embed', 'svg', 'math', 'template', 'link', 'base', 'meta',
];

const UNREPORTED_ELEMENTS = new Set([
  'body', 'html', 'head', 'meta', 'div', 'span', 'font', 'section', 'article', 'header', 'footer',
  'main', 'aside', 'nav', 'figure', 'figcaption', 'small', 'big', 'sub', 'sup', 'mark', 'abbr', 'cite',
  'q', 'dfn', 'time', 'label', 'center', 'o:p', '#comment',
]);
const UNREPORTED_ATTRIBUTE = /^(?:style|class|id|dir|lang|title|width|height|align|color|face|size|data-.*|aria-.*|role|start|type|target|rel|name)$/i;

/** Parses a positive integer span (`colspan`/`rowspan`) within `[1, 20]`, defaulting to `1`. */
export function parseTableSpan(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 1 && raw <= MAX_TABLE_SPAN ? raw : 1;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const value = Number(trimmed);
      if (Number.isSafeInteger(value) && value >= 1 && value <= MAX_TABLE_SPAN) return value;
    }
  }
  return 1;
}

function clampDimension(raw: unknown, fallback: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  const count = finiteCount(raw);
  return Math.max(1, Math.min(max, count));
}

function countReportedRemovals(purify: HtmlSanitizer): number {
  const removed = (purify as { removed?: unknown }).removed;
  if (!Array.isArray(removed)) return 0;
  let count = 0;
  for (const entry of removed as unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue;
    const record = entry as { element?: Node; attribute?: Attr | null };
    if (record.attribute) {
      if (!UNREPORTED_ATTRIBUTE.test(record.attribute.name)) count++;
    } else if (record.element) {
      const name = record.element.nodeName.toLowerCase();
      if (record.element.nodeType === 1 && !UNREPORTED_ELEMENTS.has(name)) count++;
    }
  }
  return count;
}

function extendedSanitizerConfig(
  images: RichTextImagePolicy,
  taskList: boolean,
  table: boolean,
): Record<string, unknown> {
  return {
    ALLOWED_TAGS: [
      ...BASE_BLOCK_TAGS,
      ...BASE_MARK_TAGS,
      ...(images === 'remote' ? ['img'] : []),
      ...(table ? TABLE_TAGS : []),
    ],
    ALLOWED_ATTR: [
      ...BASE_ALLOWED_ATTR,
      ...(taskList ? ['data-type', 'data-checked'] : []),
      ...(table ? ['colspan', 'rowspan'] : []),
    ],
    FORBID_ATTR,
    FORBID_TAGS,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    KEEP_CONTENT: true,
    WHOLE_DOCUMENT: false,
  };
}

/**
 * Sanitizes rich-text HTML, delegating directly to the base policy when neither `taskList` nor
 * `table` is enabled, and admitting only validated task-list and table semantics when opted in.
 */
export function sanitizeRichTextHtmlExtended(
  purify: HtmlSanitizer,
  input: string,
  options: RichTextExtendedSanitizeOptions,
): RichTextSanitizeResult {
  const taskList = Boolean(options.taskList);
  const table = Boolean(options.table);
  if (!taskList && !table) return sanitizeRichTextHtml(purify, input, options);

  const source = typeof input === 'string' ? input : '';
  if (source.length > RICH_TEXT_MAX_HTML_LENGTH) {
    return sanitizeRichTextHtml(purify, source, options);
  }
  const sanitized = purify.sanitize(source, extendedSanitizerConfig(options.images, taskList, table));
  if (typeof sanitized !== 'string') {
    throw new TypeError('The HTML sanitizer returned an unexpected result.');
  }
  let removed = countReportedRemovals(purify);
  const template = options.document.createElement('template');
  template.innerHTML = sanitized;
  const schemes = richTextLinkSchemes(options.linkSchemes);

  for (const anchor of [...template.content.querySelectorAll('a')]) {
    const href = anchor.getAttribute('href');
    if (href === null) continue;
    const safe = safeLinkHrefWithin(href, schemes);
    if (safe === null) {
      anchor.removeAttribute('href');
      removed++;
    } else if (safe !== href) {
      anchor.setAttribute('href', safe);
    }
  }
  for (const image of [...template.content.querySelectorAll('img')]) {
    const safe = options.images === 'remote' ? safeRichTextImageSrc(image.getAttribute('src')) : null;
    if (safe === null) {
      image.remove();
      removed++;
    } else {
      image.setAttribute('src', safe);
    }
  }
  if (taskList) {
    for (const el of [...template.content.querySelectorAll('[data-type]')]) {
      if (el.localName !== 'ul' || el.getAttribute('data-type') !== 'task-list') {
        el.removeAttribute('data-type');
      }
    }
    for (const el of [...template.content.querySelectorAll('[data-checked]')]) {
      const value = el.getAttribute('data-checked');
      if (el.localName !== 'li' || (value !== 'true' && value !== 'false')) {
        el.removeAttribute('data-checked');
      }
    }
  }
  if (table) {
    for (const el of [...template.content.querySelectorAll('[colspan], [rowspan]')]) {
      if (el.localName !== 'th' && el.localName !== 'td') {
        el.removeAttribute('colspan');
        el.removeAttribute('rowspan');
        continue;
      }
      for (const attr of ['colspan', 'rowspan'] as const) {
        if (!el.hasAttribute(attr)) continue;
        const parsed = parseTableSpan(el.getAttribute(attr));
        if (parsed === 1) el.removeAttribute(attr);
        else el.setAttribute(attr, String(parsed));
      }
    }
  }
  return { content: template.content, removed, degraded: false };
}

/** Finds the closest ancestor matching any type in `types`. */
function findAncestor(
  $pos: ResolvedPos,
  types: readonly NodeType[],
): { readonly node: PMNode; readonly depth: number; readonly pos: number } | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth);
    if (types.includes(node.type)) return { node, depth, pos: $pos.before(depth) };
  }
  return null;
}

/** The active table and the place of the cell enclosing the selection (`cellIndex` counts the cells of
 *  its row, which is not its column once cells are merged). */
interface TableCellContext {
  readonly table: PMNode;
  readonly tablePos: number;
  readonly rowIndex: number;
  readonly cellPos: number;
  readonly cellIndex: number;
}

function getTableContext(state: EditorState, nodes: Record<string, NodeType>): TableCellContext | null {
  const cellTypes = [nodes['table_cell']!, nodes['table_header']!];
  const { $from } = state.selection;
  const cellFound = findAncestor($from, cellTypes);
  const rowFound = findAncestor($from, [nodes['table_row']!]);
  const tableFound = findAncestor($from, [nodes['table']!]);
  if (!cellFound || !rowFound || !tableFound) return null;
  return {
    table: tableFound.node,
    tablePos: tableFound.pos,
    rowIndex: $from.index(tableFound.depth),
    cellPos: cellFound.pos,
    cellIndex: $from.index(rowFound.depth),
  };
}

/** Index into `GridCell.at` and `GridCell.span`. */
const ROW = 0;
const COLUMN = 1;

/** A cell with the row and column it starts at and the number of rows and columns it covers. */
interface GridCell {
  readonly node: PMNode;
  readonly at: [row: number, column: number];
  readonly span: [rows: number, columns: number];
}

/** Places every cell as a browser does: in the first column that no cell from a row above covers. */
function tableGrid(table: PMNode): GridCell[] {
  const cells: GridCell[] = [];
  const coveredUntil: number[] = [];
  table.forEach((row, _offset, rowIndex) => {
    let column = 0;
    row.forEach((node) => {
      while ((coveredUntil[column] ?? 0) > rowIndex) column++;
      const rows = Math.min(parseTableSpan(node.attrs['rowspan']), table.childCount - rowIndex);
      const columns = parseTableSpan(node.attrs['colspan']);
      cells.push({ node, at: [rowIndex, column], span: [rows, columns] });
      for (const end = column + columns; column < end; column++) {
        coveredUntil[column] = Math.max(coveredUntil[column] ?? 0, rowIndex + rows);
      }
    });
  });
  return cells;
}

/** Inserts a row or column before `line`. A merged cell across it grows; the other `count` places get
 *  a new cell. */
function insertGridLine(
  cells: GridCell[],
  axis: typeof ROW | typeof COLUMN,
  line: number,
  count: number,
  create: (index: number) => PMNode,
): void {
  const other = axis === ROW ? COLUMN : ROW;
  const covered = new Set<number>();
  for (const { at, span } of cells) {
    if (at[axis] >= line) at[axis]++;
    else if (at[axis] + span[axis] > line) {
      span[axis]++;
      for (let i = 0; i < span[other]; i++) covered.add(at[other] + i);
    }
  }
  for (let index = 0; index < count; index++) {
    if (covered.has(index)) continue;
    cells.push({ node: create(index), at: axis === ROW ? [line, index] : [index, line], span: [1, 1] });
  }
}

/** Removes a row or column. A merged cell that also covers another one shrinks and keeps its content. */
function removeGridLine(cells: GridCell[], axis: typeof ROW | typeof COLUMN, line: number): GridCell[] {
  return cells.filter(({ at, span }) => {
    if (at[axis] > line) at[axis]--;
    else if (at[axis] + span[axis] > line) return --span[axis] > 0;
    return true;
  });
}

/** Whether the selection is currently inside a `task_list`. */
export function isInTaskList(state: EditorState, nodes: Record<string, NodeType>): boolean {
  return findAncestor(state.selection.$from, [nodes['task_list']!]) !== null;
}

/** Whether the selection is currently inside a `table`. */
export function isInTable(state: EditorState, nodes: Record<string, NodeType>): boolean {
  return findAncestor(state.selection.$from, [nodes['table']!]) !== null;
}

/** Creates a ProseMirror `NodeView` for `task_item` with a non-focusable checkbox marker.
 *  Checkbox clicks are delegated at the editor root so large checklists attach zero per-item listeners. */
export function createTaskItemNodeView(
  node: PMNode,
  view: EditorView,
  _getPos: () => number | undefined,
  _editable: () => boolean,
  _apiMetaKey: string,
): NodeView {
  const doc = view.dom.ownerDocument;
  const dom = doc.createElement('li');
  dom.setAttribute('dir', 'auto');
  dom.setAttribute('data-checked', node.attrs['checked'] ? 'true' : 'false');

  const marker = doc.createElement('span');
  marker.className = 'lr-task-checkbox';
  marker.setAttribute('contenteditable', 'false');
  marker.setAttribute('aria-hidden', 'true');

  const contentDOM = doc.createElement('div');
  contentDOM.className = 'lr-task-content';

  dom.append(marker, contentDOM);

  let current = node;

  return {
    dom,
    contentDOM,
    update(updated: PMNode): boolean {
      if (updated.type !== current.type) return false;
      current = updated;
      dom.setAttribute('data-checked', updated.attrs['checked'] ? 'true' : 'false');
      return true;
    },
  };
}

/** Delegated `mousedown` handler for `.lr-task-checkbox` markers inside the editor surface. */
export function handleTaskCheckboxMouseDown(
  view: EditorView,
  event: MouseEvent,
  nodes: Record<string, NodeType>,
  editable: () => boolean,
  apiMetaKey: string,
): boolean {
  if (event.button !== 0) return false;
  const target = event.target;
  if (!target || typeof target !== 'object' || (target as Node).nodeType !== 1) return false;
  const element = target as Element;
  const marker = element.classList.contains('lr-task-checkbox')
    ? element
    : element.closest('.lr-task-checkbox');
  if (!marker || !view.dom.contains(marker)) return false;
  event.preventDefault();
  event.stopPropagation();
  if (!editable()) return true;
  const li = marker.parentElement;
  if (!li) return true;
  let domPos: number;
  try {
    domPos = view.posAtDOM(li, 0);
  } catch {
    return true;
  }
  const $pos = view.state.doc.resolve(domPos);
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth);
    if (node.type === nodes['task_item']) {
      const pos = $pos.before(depth);
      view.dispatch(
        view.state.tr
          .setNodeMarkup(pos, undefined, { ...node.attrs, checked: !node.attrs['checked'] })
          .setMeta(apiMetaKey, true),
      );
      return true;
    }
  }
  return true;
}

/** Toggles the `checked` state of the task item enclosing the selection (`Mod+Enter`). */
export function toggleCurrentTaskItem(nodes: Record<string, NodeType>): Command {
  return (state, dispatch) => {
    const found = findAncestor(state.selection.$from, [nodes['task_item']!]);
    if (!found) return false;
    dispatch?.(
      state.tr.setNodeMarkup(found.pos, undefined, {
        ...found.node.attrs,
        checked: !found.node.attrs['checked'],
      }),
    );
    return true;
  };
}

/** Toggles wrapping the selection in a `task_list`, converting from standard lists when inside one. */
export function createTaskListCommand(kit: ProseMirrorKit, nodes: Record<string, NodeType>): Command {
  const { wrapInList, liftListItem } = kit.schemaList;
  const listTypes = [nodes['bullet_list']!, nodes['ordered_list']!, nodes['task_list']!];
  return (state, dispatch, view) => {
    const found = findAncestor(state.selection.$from, listTypes);
    if (found && found.node.type === nodes['task_list']) {
      return liftListItem(nodes['task_item']!)(state, dispatch, view);
    }
    if (found) {
      if (dispatch) {
        const items: PMNode[] = [];
        found.node.forEach((child) => {
          items.push(nodes['task_item']!.create({ checked: false }, child.content));
        });
        const replacement = nodes['task_list']!.create(null, items);
        const tr = state.tr.replaceWith(found.pos, found.pos + found.node.nodeSize, replacement);
        const relOffset = Math.max(1, Math.min(state.selection.from - found.pos, replacement.nodeSize - 1));
        tr.setSelection(kit.state.TextSelection.near(tr.doc.resolve(found.pos + relOffset), 1));
        dispatch(tr);
      }
      return true;
    }
    return wrapInList(nodes['task_list']!)(state, dispatch, view);
  };
}

/** Splits a task item on Enter, resetting the newly created item to unchecked (`checked: false`). */
export function createSplitTaskItemCommand(kit: ProseMirrorKit, nodes: Record<string, NodeType>): Command {
  const split = kit.schemaList.splitListItem(nodes['task_item']!, { checked: false });
  return (state, dispatch, view) => split(state, dispatch, view);
}

/** Input rule matching `[ ] ` or `[x] ` at the start of a paragraph and setting `checked`. */
export function createCheckedTaskInputRules(kit: ProseMirrorKit, nodes: Record<string, NodeType>): Plugin {
  const { inputRules, wrappingInputRule, InputRule } = kit.inputrules;
  if (typeof InputRule !== 'function') {
    return inputRules({
      rules: [wrappingInputRule(/^\s*\[([ xX])\]\s$/, nodes['task_list']!)],
    });
  }
  const rule = new InputRule(/^\s*\[([ xX])\]\s$/, (state, match, _start, end) => {
    const { $from } = state.selection;
    if ($from.parent.type !== nodes['paragraph']) return null;
    if (findAncestor($from, [nodes['task_list']!, nodes['bullet_list']!, nodes['ordered_list']!])) {
      return null;
    }
    const checked = match[1]?.toLowerCase() === 'x';
    const blockStart = $from.before();
    const blockEnd = $from.after();
    const restText = state.doc.textBetween(end, $from.end());
    const paragraph = restText
      ? nodes['paragraph']!.create(null, state.schema.text(restText))
      : nodes['paragraph']!.create();
    const item = nodes['task_item']!.create({ checked }, paragraph);
    const list = nodes['task_list']!.create(null, item);
    const tr = state.tr.replaceWith(blockStart, blockEnd, list);
    // Place caret at the start of the task item's paragraph (blockStart + 3: ul -> li -> p).
    const caretPos = Math.min(blockStart + 3, tr.doc.content.size);
    return tr.setSelection(kit.state.TextSelection.create(tr.doc, caretPos));
  });
  return inputRules({ rules: [rule] });
}

function emptyCell(_schema: Schema, nodes: Record<string, NodeType>, header: boolean): PMNode {
  const cellType = header ? nodes['table_header']! : nodes['table_cell']!;
  return cellType.create(null, nodes['paragraph']!.create());
}

function createRow(schema: Schema, nodes: Record<string, NodeType>, cols: number, header: boolean): PMNode {
  const cells: PMNode[] = [];
  for (let col = 0; col < cols; col++) cells.push(emptyCell(schema, nodes, header));
  return nodes['table_row']!.create(null, cells);
}

function selectTableCell(
  kit: ProseMirrorKit,
  tr: Transaction,
  tablePos: number,
  rowIndex: number,
  colIndex: number,
): Transaction {
  const table = tr.doc.nodeAt(tablePos)!;
  const clampedRow = Math.max(0, Math.min(rowIndex, table.childCount - 1));
  let pos = tablePos + 1;
  for (let i = 0; i < clampedRow; i++) pos += table.child(i).nodeSize;
  const row = table.child(clampedRow);
  const clampedCol = Math.max(0, Math.min(colIndex, row.childCount - 1));
  pos += 1;
  for (let i = 0; i < clampedCol; i++) pos += row.child(i).nodeSize;
  return tr.setSelection(kit.state.TextSelection.near(tr.doc.resolve(pos + 1), 1));
}

/** Inserts a semantic table at the selection (refusing to nest inside an existing table). */
function createInsertTableCommand(
  kit: ProseMirrorKit,
  schema: Schema,
  nodes: Record<string, NodeType>,
  options: RichTextFormatOptions = {},
): Command {
  return (state, dispatch) => {
    if (isInTable(state, nodes)) return false;
    const rowCount = clampDimension(options.rows, 2, MAX_TABLE_ROWS);
    const colCount = clampDimension(options.columns, 2, MAX_TABLE_COLUMNS);
    const headerRow = options.headerRow !== false;
    const rows: PMNode[] = [];
    for (let r = 0; r < rowCount; r++) {
      rows.push(createRow(schema, nodes, colCount, headerRow && r === 0));
    }
    const tableNode = nodes['table']!.create(null, rows);
    // The document itself holds any block, so a table always fits.
    if (dispatch) {
      const tr = state.tr.replaceSelectionWith(tableNode);
      let searchFrom = tr.doc.content.size;
      let searchTo = 0;
      for (let i = 0; i < tr.mapping.maps.length; i++) {
        const rest = tr.mapping.slice(i + 1);
        tr.mapping.maps[i]!.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
          searchFrom = Math.min(searchFrom, rest.map(newStart, -1));
          searchTo = Math.max(searchTo, rest.map(newEnd, 1));
        });
      }
      let firstCellPos = -1;
      tr.doc.nodesBetween(Math.max(0, searchFrom), Math.min(tr.doc.content.size, searchTo), (node, pos) => {
        if (firstCellPos >= 0) return false;
        if (node.type === nodes['table_header'] || node.type === nodes['table_cell']) {
          firstCellPos = pos + 2;
          return false;
        }
        return true;
      });
      if (firstCellPos >= 0 && firstCellPos <= tr.doc.content.size) {
        tr.setSelection(kit.state.TextSelection.create(tr.doc, firstCellPos));
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

/** Replaces the active table with `cells` and puts the caret in the cell at `row` and `column`, or
 *  deletes the table when no cell is left. */
function replaceTable(
  kit: ProseMirrorKit,
  nodes: Record<string, NodeType>,
  state: EditorState,
  { table, tablePos }: TableCellContext,
  cells: GridCell[],
  row: number,
  column: number,
): Transaction {
  const tableEnd = tablePos + table.nodeSize;
  // ProseMirror fills an emptied document with a paragraph (its content is `block+`).
  if (cells.length === 0) return state.tr.delete(tablePos, tableEnd).scrollIntoView();
  // A row in which no cell starts cannot exist, so the cells reaching into it lose that row.
  const started = new Set(cells.map(({ at }) => at[ROW]));
  for (let index = table.childCount; index >= 0; index--) {
    if (started.has(index)) continue;
    cells = removeGridLine(cells, ROW, index);
    if (index < row) row--;
  }
  const rows: GridCell[][] = [];
  for (const cell of cells) (rows[cell.at[ROW]] ??= []).push(cell);
  for (const entries of rows) entries.sort((a, b) => a.at[COLUMN] - b.at[COLUMN]);
  const replacement = nodes['table']!.create(null, rows.map((entries) =>
    nodes['table_row']!.create(null, entries.map(({ node, span: [rowspan, colspan] }) =>
      node.type.create({ ...node.attrs, rowspan, colspan }, node.content)))));
  const caretRow = Math.min(row, rows.length - 1);
  const caretCell = rows[caretRow]!.filter(({ at }) => at[COLUMN] <= column).length - 1;
  const tr = state.tr.replaceWith(tablePos, tableEnd, replacement);
  return selectTableCell(kit, tr, tablePos, caretRow, caretCell).scrollIntoView();
}

/** Applies a structural table operation (`add-row-*`, `delete-row`, `add-column-*`, `delete-column`,
 *  `toggle-header-row`, `delete-table`, or `insert`). */
export function createTableCommand(
  kit: ProseMirrorKit,
  schema: Schema,
  nodes: Record<string, NodeType>,
  options: RichTextFormatOptions = {},
): Command {
  const operation = options.operation ?? 'insert';
  if (operation === 'insert') {
    return createInsertTableCommand(kit, schema, nodes, options);
  }
  return (state, dispatch) => {
    const ctx = getTableContext(state, nodes);
    if (!ctx) return false;

    if (operation === 'delete-table') {
      dispatch?.(replaceTable(kit, nodes, state, ctx, [], 0, 0));
      return true;
    }

    if (operation === 'toggle-header-row') {
      const firstRow = ctx.table.firstChild!;
      if (dispatch) {
        const allHeaders = Array.from({ length: firstRow.childCount }, (_, idx) => firstRow.child(idx))
          .every((cell) => cell.type === nodes['table_header']);
        const targetType = allHeaders ? nodes['table_cell']! : nodes['table_header']!;
        const cells: PMNode[] = [];
        firstRow.forEach((cell) => {
          cells.push(targetType.create(cell.attrs, cell.content));
        });
        const newRow = nodes['table_row']!.create(null, cells);
        const firstRowPos = ctx.tablePos + 1;
        const tr = state.tr.replaceWith(firstRowPos, firstRowPos + firstRow.nodeSize, newRow);
        dispatch(selectTableCell(kit, tr, ctx.tablePos, ctx.rowIndex, ctx.cellIndex).scrollIntoView());
      }
      return true;
    }

    const cells = tableGrid(ctx.table);
    const { at: [row, column], span: [rowspan, colspan] } =
      cells.filter(({ at }) => at[ROW] === ctx.rowIndex)[ctx.cellIndex]!;
    const rowCount = ctx.table.childCount;
    const columnCount = cells.reduce((most, { at, span }) => Math.max(most, at[COLUMN] + span[COLUMN]), 0);

    if (operation === 'add-row-before' || operation === 'add-row-after') {
      if (rowCount >= MAX_TABLE_ROWS) return false;
      if (dispatch) {
        const line = operation === 'add-row-before' ? row : row + rowspan;
        insertGridLine(cells, ROW, line, columnCount, () => emptyCell(schema, nodes, false));
        dispatch(replaceTable(kit, nodes, state, ctx, cells, line, 0));
      }
      return true;
    }

    if (operation === 'add-column-before' || operation === 'add-column-after') {
      if (columnCount >= MAX_TABLE_COLUMNS) return false;
      if (dispatch) {
        const line = operation === 'add-column-before' ? column : column + colspan;
        insertGridLine(cells, COLUMN, line, rowCount, (index) =>
          emptyCell(schema, nodes, ctx.table.child(index).firstChild!.type === nodes['table_header']));
        dispatch(replaceTable(kit, nodes, state, ctx, cells, row, line));
      }
      return true;
    }

    if (operation === 'delete-row' || operation === 'delete-column') {
      const kept = operation === 'delete-row'
        ? removeGridLine(cells, ROW, row)
        : removeGridLine(cells, COLUMN, column);
      dispatch?.(replaceTable(kit, nodes, state, ctx, kept, row, column));
      return true;
    }

    return false;
  };
}

/** Moves focus to the next (`1`) or previous (`-1`) cell inside a table, appending a row when
 *  advancing past the last cell. */
export function createTableCellNavigationCommand(
  kit: ProseMirrorKit,
  schema: Schema,
  nodes: Record<string, NodeType>,
  direction: 1 | -1,
): Command {
  return (state, dispatch, view) => {
    const ctx = getTableContext(state, nodes);
    if (!ctx) return false;
    const cellPositions: number[] = [];
    ctx.table.descendants((node, offset) => {
      if (node.type === nodes['table_cell'] || node.type === nodes['table_header']) {
        cellPositions.push(ctx.tablePos + 1 + offset);
        return false;
      }
      return true;
    });
    const currentIndex = cellPositions.indexOf(ctx.cellPos);
    if (currentIndex < 0) return false;
    const nextIndex = currentIndex + direction;
    if (nextIndex >= 0 && nextIndex < cellPositions.length) {
      if (dispatch) {
        const targetCellPos = cellPositions[nextIndex]!;
        const targetPos = Math.min(targetCellPos + 2, state.doc.content.size);
        dispatch(state.tr.setSelection(kit.state.TextSelection.create(state.doc, targetPos)).scrollIntoView());
      }
      return true;
    }
    if (direction === 1) {
      return createTableCommand(kit, schema, nodes, { operation: 'add-row-after' })(state, dispatch, view);
    }
    return false;
  };
}
