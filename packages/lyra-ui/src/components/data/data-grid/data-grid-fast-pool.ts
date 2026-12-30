import { shadowFocusTarget } from '../../../internal/active-element.js';
import { callerFormatted, callerFormattedOptionalText } from '../../../internal/caller-format.js';
import { stopChildEvent } from '../../../internal/child-event-containment.js';
import type { DataGridColumns } from './data-grid-columns.js';
import { makeColumnReader } from './data-grid-processing.js';
import type { DataGridProjection, GridFocus, GridHost, GridScroll, GridServices } from './data-grid-projection.js';
import type { DataGridSelectionAccess } from './data-grid-io.js';
import {
  arrayHasKey,
  checkableControl,
  displayItemKey,
  ROW_CONTROL,
  isCellAlignment,
  normalizePinSide,
  safeText,
  type DataDisplayRow,
  type FastPoolViewportRange,
} from './data-grid-support.js';
import type { DataGridColumn, DataGridSelectable } from './data-grid-types.js';
import type { DataGridViewport } from './data-grid-viewport.js';

interface PoolCol<Row> {
  readonly id: string;
  readonly col: DataGridColumn<Row>;
  readonly pos: number;
  readonly field: string | null;
  readonly read: (row: Row) => unknown;
  readonly align: string;
  readonly pin: 'left' | 'right' | false;
  readonly pinOff: string;
  readonly w: string;
  readonly x: number;
  readonly widthPx: number;
  readonly hasT: boolean;
  readonly hasA: boolean;
  readonly isLast: boolean;
  readonly ro: boolean;
  readonly roFn: boolean;
}

interface PoolCell {
  readonly el: HTMLDivElement;
  readonly tn: Text;
  pos: number;
  id: string;
  align: string;
  w: string;
  tx: string;
  tt: string;
  widthPx: number;
  xSigned: number;
  isLast: boolean;
  pin: false | 'left' | 'right';
  pinOff: string;
  ro: boolean;
}

interface PoolSlot<Row> {
  readonly el: HTMLDivElement;
  readonly byPos: Map<number, PoolCell>;
  cells: PoolCell[];
  readonly spareCells: PoolCell[];
  cb: HTMLInputElement | null;
  readonly rlId: string;
  it: DataDisplayRow<Row> | undefined;
  rp: number;
  ik: string;
  vy: number;
  st: boolean;
  se: boolean;
  cd: boolean;
  /** The cell that has the row's tab stop. */
  stop: PoolCell | undefined;
  colGen: number;
}

const MAX_SPARE = 8;
const HWIN_MIN_COLS = 12;
const HWIN_OVERSCAN = 1;

function setAttrs(el: Element, attrs: readonly (readonly [string, string])[]): void {
  for (let i = 0; i < attrs.length; i += 1) el.setAttribute(attrs[i]![0], attrs[i]![1]);
}

function setCellReadonly(cell: PoolCell, ro: boolean): void {
  if (cell.ro === ro) return;
  cell.ro = ro;
  if (ro) cell.el.setAttribute('aria-readonly', 'true');
  else cell.el.removeAttribute('aria-readonly');
}

function fastCellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return safeText(value);
}

function readPoolValue<Row>(col: PoolCol<Row>, row: Row): unknown {
  if (col.field !== null) {
    return typeof row === 'object' && row !== null ? (row as Record<string, unknown>)[col.field] : undefined;
  }
  return col.read(row);
}

function sameInts(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Imperative DOM pool for virtualized flat, fixed-height grids.
 *
 * Mounts one `<div>` and one `Text` node per cell with no template comment markers or whitespace
 * nodes, positions explicit-width unpinned cells via absolute `translate(x)` to bypass CSS
 * Grid track resolution per scroll frame, recycles exiting column cells in place across horizontal
 * scroll without tearing down rows, and patches cells and selection state directly without a Lit
 * re-render.
 */
export class DataGridFastPool<Row> {
  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly scroll: GridScroll,
    private readonly cursor: GridFocus<Row>,
    private readonly model: DataGridProjection<Row>,
    private readonly viewport: DataGridViewport<Row>,
    private readonly tracks: DataGridColumns<Row>,
    private readonly selection: DataGridSelectionAccess<Row>,
  ) {}

  #el?: HTMLElement;
  #allCols: readonly PoolCol<Row>[] = [];
  #pos: readonly number[] = [];
  #posSet = new Set<number>();
  #idToPos = new Map<string, number>();
  #abs = false;
  #rtl = false;
  #offs?: readonly number[];
  #sCols?: readonly unknown[];
  #sSel?: Exclude<DataGridSelectable, ''>;
  #sEd = false;
  #roFn = false;
  #sStyle?: unknown;
  #ver?: object;
  #epoch = -1;
  #start = -1;
  #end = -1;
  #off = Number.NaN;
  #fRow = -2;
  #fCol = -1;
  #selKeys?: readonly unknown[];
  #seq = 0;
  #colGen = 0;

  readonly #active: PoolSlot<Row>[] = [];
  readonly #byRow = new Map<number, PoolSlot<Row>>();
  readonly #spare: PoolSlot<Row>[] = [];

  get active(): boolean {
    return this.#el !== undefined && this.#el.isConnected;
  }

  detach(): void {
    if (this.#el) this.#el.textContent = '';
    this.#el = undefined;
    this.#active.length = 0;
    this.#byRow.clear();
    this.#spare.length = 0;
    this.#allCols = [];
    this.#pos = [];
    this.#posSet.clear();
    this.#idToPos.clear();
    this.#abs = false;
    this.#rtl = false;
    this.#offs = undefined;
    this.#sCols = this.#sSel = this.#sStyle = this.#ver = this.#selKeys = undefined;
    this.#sEd = false;
    this.#roFn = false;
    this.#epoch = this.#start = this.#end = this.#fCol = -1;
    this.#fRow = -2;
    this.#off = Number.NaN;
    this.#seq = 0;
    this.#colGen = 0;
  }

  /** Patches one mounted plain-text cell in O(1) directly on its pooled `Text` node. */
  patchCellText(rowPosition: number, columnId: string, text: string, title?: string, align?: string): boolean {
    if (!this.active) return false;
    const slot = this.#byRow.get(rowPosition);
    if (!slot || !slot.el.isConnected) return false;
    if (this.#roFn && slot.it) {
      const { cells, it } = slot;
      for (let i = 0; i < cells.length; i += 1) {
        const cell = cells[i]!;
        const col = this.#allCols[cell.pos]!;
        if (col.roFn) setCellReadonly(cell, !this.cursor.editor?.cellEditable(it.row, it.key, col.col));
      }
    }
    const pos = this.#idToPos.get(columnId);
    if (pos === undefined) return false;
    const cell = slot.byPos.get(pos);
    if (!cell) return false;
    if (cell.tx !== text) {
      cell.tn.data = text;
      cell.tx = text;
    }
    if (title !== undefined && cell.tt !== title) {
      if (title) cell.el.setAttribute('title', title);
      else cell.el.removeAttribute('title');
      cell.tt = title;
    }
    if (align !== undefined && cell.align !== align) {
      cell.el.setAttribute('data-align', align);
      cell.align = align;
    }
    return true;
  }

  /** Patches mounted row selection attributes and controls in O(k) without `querySelectorAll`. */
  patchSelectionInPlace(): boolean {
    if (!this.active || !this.model.selectionEnabled) return false;
    const keys = this.host.selectedKeys;
    for (let i = 0; i < this.#active.length; i += 1) {
      const slot = this.#active[i]!;
      if (!slot.it) continue;
      const checked = arrayHasKey(keys, slot.it.key);
      if (slot.se !== checked) {
        slot.se = checked;
        slot.el.setAttribute('aria-selected', checked ? 'true' : 'false');
      }
      if (slot.cb) {
        slot.cb.checked = checked;
        slot.cb.indeterminate = false;
      }
    }
    this.#selKeys = keys;
    return true;
  }

  #colPositions(
    visible: ReadonlyArray<{ column: DataGridColumn<Row>; id: string; naturalIndex: number }>,
    offs: readonly number[] | undefined,
  ): readonly number[] {
    const n = visible.length;
    const bw = this.viewport.measuredBodyWidth ?? 0;
    if (n >= HWIN_MIN_COLS && bw > 0 && offs && offs[n]! > bw + 240) {
      const inline = this.scroll.inlineOffset;
      const at = (x: number): number => {
        let lo = 0;
        let hi = n - 1;
        while (lo < hi) {
          const m = (lo + hi) >>> 1;
          if (offs[m + 1]! <= x) lo = m + 1;
          else hi = m;
        }
        return lo;
      };
      let s = at(inline) - HWIN_OVERSCAN;
      let e = at(inline + bw) + HWIN_OVERSCAN + 1;
      if (s < 0) {
        e = Math.min(n, e - s);
        s = 0;
      }
      if (e > n) {
        s = Math.max(0, s - (e - n));
        e = n;
      }
      const picked = new Set<number>();
      for (let i = 0; i < n; i += 1) {
        if (normalizePinSide(this.host.getColumnPin(visible[i]!.id)) !== false) picked.add(i);
      }
      if (this.cursor.column >= 0 && this.cursor.column < n) picked.add(this.cursor.column);
      if (this.model.selectionEnabled) picked.add(0);
      for (let i = s; i < e; i += 1) picked.add(i);
      if (picked.size < n) return [...picked].sort((a, b) => a - b);
    }
    const all = new Array<number>(n);
    for (let i = 0; i < n; i += 1) all[i] = i;
    return all;
  }

  /** Synchronizes the pooled DOM rows for `range`, touching only newly entering or changed rows. */
  sync(
    layer: HTMLElement,
    range: FastPoolViewportRange<Row>,
    rowOffset: (index: number) => number,
    scrollOnly = false,
    focusRow = -1,
  ): void {
    const visible = this.model.visibleColumns;
    const selMode = this.host.selectionMode;
    const editOn = Boolean(this.cursor.editor && this.host.editable);
    const styleCache = this.tracks.columnStyleCache;
    const offs = this.tracks.explicitColumnOffsets();
    const rtl = this.services.effectiveDirection === 'rtl';
    const abs = offs !== undefined && !visible.some(({ id }) => normalizePinSide(this.host.getColumnPin(id)) !== false);
    const pos = this.#colPositions(visible, offs);

    const rebuilt =
      this.#el !== layer ||
      this.#sCols !== visible ||
      this.#sSel !== selMode ||
      this.#sEd !== editOn ||
      this.#sStyle !== styleCache ||
      this.#offs !== offs ||
      this.#abs !== abs ||
      this.#rtl !== rtl;

    const doc = layer.ownerDocument;
    let shifted = false;
    if (rebuilt) {
      if (this.#el !== layer || this.#sSel !== selMode) this.#clear(layer);
      this.#compile(visible, selMode, editOn, styleCache, offs, abs, rtl);
      this.#updateCols(pos, selMode !== 'none', doc);
    } else if (!sameInts(this.#pos, pos)) {
      this.#shiftCols(pos, selMode !== 'none', doc);
      shifted = true;
    }

    const ver = range.displayVersion;
    const epoch = this.model.epoch;
    const dataChanged = this.#ver !== ver || this.#epoch !== epoch;
    const focusChanged = this.#fRow !== this.cursor.row || this.#fCol !== this.cursor.column;
    const selChanged = this.#selKeys !== this.host.selectedKeys;

    if (
      scrollOnly &&
      !rebuilt &&
      !dataChanged &&
      !focusChanged &&
      !selChanged &&
      range.start === this.#start &&
      range.end === this.#end &&
      range.renderOffset === this.#off
    ) {
      return;
    }

    const pinned = this.#pinnedFocusSlot(layer, range);
    const even: PoolSlot<Row>[] = [];
    const odd: PoolSlot<Row>[] = [];
    for (let i = this.#active.length - 1; i >= 0; i -= 1) {
      const slot = this.#active[i]!;
      if (slot === pinned) continue;
      if (slot.rp < range.start || slot.rp >= range.end) {
        this.#byRow.delete(slot.rp);
        this.#active.splice(i, 1);
        (slot.st ? odd : even).push(slot);
      }
    }

    const selOn = selMode !== 'none';
    const keys = this.host.selectedKeys;
    const canSel = this.host.selectableRows;

    if (pinned && (pinned.rp < range.start || pinned.rp >= range.end)) {
      const it = range.itemAt(pinned.rp) as DataDisplayRow<Row>;
      const vy = rowOffset(pinned.rp) - range.renderOffset;
      if (dataChanged) this.#bind(pinned, it, pinned.rp, vy, selOn, keys, canSel);
      else this.#patch(pinned, it, vy, selOn, keys, canSel, focusChanged || shifted, selChanged);
    }

    const extra = (focusRow < range.start || focusRow >= range.end) && !this.#byRow.has(focusRow) &&
      range.itemAt(focusRow)?.kind === 'row' ? 1 : 0;
    for (let i = range.start; i < range.end + extra; i += 1) {
      const rp = i < range.end ? i : focusRow;
      const it = range.itemAt(rp) as DataDisplayRow<Row>;
      const vy = rowOffset(rp) - range.renderOffset;
      const cur = this.#byRow.get(rp);
      if (cur) {
        if (dataChanged || cur.it !== it) this.#bind(cur, it, rp, vy, selOn, keys, canSel);
        else this.#patch(cur, it, vy, selOn, keys, canSel, focusChanged || shifted, selChanged);
        continue;
      }
      let slot = (rp & 1) === 1 ? (odd.pop() ?? even.pop()) : (even.pop() ?? odd.pop());
      if (!slot) {
        slot = this.#spare.pop();
        if (slot) {
          if (slot.colGen !== this.#colGen) this.#reconcileSlot(slot, selOn, doc);
        } else {
          slot = this.#makeSlot(doc, selMode);
        }
        layer.append(slot.el);
      }
      this.#bind(slot, it, rp, vy, selOn, keys, canSel);
      this.#active.push(slot);
      this.#byRow.set(rp, slot);
    }

    this.#retire(even);
    this.#retire(odd);

    this.#ver = ver;
    this.#epoch = epoch;
    this.#start = range.start;
    this.#end = range.end;
    this.#off = range.renderOffset;
    this.#fRow = this.cursor.row;
    this.#fCol = this.cursor.column;
    this.#selKeys = keys;
  }

  #retire(list: PoolSlot<Row>[]): void {
    for (let i = 0; i < list.length; i += 1) {
      const slot = list[i]!;
      slot.el.remove();
      slot.it = undefined;
      slot.rp = -1;
      if (this.#spare.length < MAX_SPARE) this.#spare.push(slot);
    }
  }

  #pinnedFocusSlot(layer: HTMLElement, range: FastPoolViewportRange<Row>): PoolSlot<Row> | undefined {
    const active = shadowFocusTarget(this.host);
    if (!active || !layer.contains(active)) return undefined;
    const rowEl = active.closest<HTMLElement>('[data-virtual-slot]');
    const slot = rowEl ? this.#byRow.get(Number(rowEl.dataset['visibleIndex'])) : undefined;
    if (!slot || slot.el !== rowEl) return undefined;
    const item = range.itemAt(slot.rp);
    return item && item.kind === 'row' && (this.cursor.row === slot.rp || active.matches(ROW_CONTROL)) && displayItemKey(item) === slot.ik
      ? slot
      : undefined;
  }

  #clear(layer: HTMLElement): void {
    if (this.#el && this.#el !== layer) this.#el.textContent = '';
    layer.textContent = '';
    this.#el = layer;
    this.#active.length = 0;
    this.#byRow.clear();
    this.#seq = 0;
  }

  #compile(
    visible: ReadonlyArray<{ column: DataGridColumn<Row>; id: string; naturalIndex: number }>,
    selMode: Exclude<DataGridSelectable, ''>,
    editOn: boolean,
    styleCache: unknown,
    offs: readonly number[] | undefined,
    abs: boolean,
    rtl: boolean,
  ): void {
    this.#sCols = visible;
    this.#sSel = selMode;
    this.#sEd = editOn;
    this.#sStyle = styleCache;
    this.#offs = offs;
    this.#abs = abs;
    this.#rtl = rtl;
    this.#ver = undefined;
    this.#epoch = this.#start = this.#end = -1;

    const n = visible.length;
    const compiled = new Array<PoolCol<Row>>(n);
    this.#idToPos.clear();
    let anyRoFn = false;
    for (let p = 0; p < n; p += 1) {
      const { column, id } = visible[p]!;
      const style = this.tracks.columnStyle(column, id);
      const x = offs ? offs[p]! : 0;
      const widthPx = offs ? offs[p + 1]! - x : 0;
      const hasWriter = Boolean(column.field || typeof column.valueSetter === 'function');
      const roFn = editOn && hasWriter && typeof column.editable === 'function';
      const ro = editOn && (!hasWriter || column.editable === false);
      if (roFn) anyRoFn = true;
      compiled[p] = {
        id,
        col: column,
        pos: p,
        field: !column.value && column.field && !column.field.includes('.') ? column.field : null,
        read: makeColumnReader(column),
        align: column.align ?? 'start',
        pin: normalizePinSide(this.host.getColumnPin(id)),
        pinOff: style['--pin-offset'] ?? '',
        w: style['--column-authored-width'] ?? '',
        x,
        widthPx,
        hasT: column.cellTitle !== undefined,
        hasA: column.cellAlign !== undefined,
        isLast: p === n - 1,
        ro,
        roFn,
      };
      this.#idToPos.set(id, p);
    }
    this.#roFn = anyRoFn;
    this.#allCols = compiled;
  }

  /** Changed columns update the mounted cells by position, so focus and a text selection stay. */
  #updateCols(pos: readonly number[], selOn: boolean, doc: Document): void {
    this.#pos = pos;
    this.#posSet = new Set(pos);
    this.#colGen += 1;
    this.#spare.length = 0;
    for (const slot of this.#active) {
      slot.el.toggleAttribute('data-pool-abs', this.#abs);
      slot.el.toggleAttribute('data-has-selection', this.#abs && selOn);
      slot.spareCells.length = 0;
      this.#reconcileSlot(slot, selOn, doc);
      for (const cell of slot.cells) this.#rebindCellCol(cell, this.#allCols[cell.pos]!, selOn ? 1 : 0);
    }
  }

  /** Recycles exiting column cell DOM nodes in place into entering column positions across horizontal scroll. */
  #shiftCols(nextPos: readonly number[], selOn: boolean, doc: Document): void {
    const prevPos = this.#pos;
    const prevSet = this.#posSet;
    const nextSet = new Set(nextPos);
    const exiting: number[] = [];
    for (let i = 0; i < prevPos.length; i += 1) {
      const p = prevPos[i]!;
      if (!nextSet.has(p)) exiting.push(p);
    }
    const entering: number[] = [];
    for (let i = 0; i < nextPos.length; i += 1) {
      const p = nextPos[i]!;
      if (!prevSet.has(p)) entering.push(p);
    }
    this.#pos = nextPos;
    this.#posSet = nextSet;
    this.#colGen += 1;

    for (let i = 0; i < this.#active.length; i += 1) {
      this.#applyColumnDelta(this.#active[i]!, exiting, entering, selOn, doc, true);
    }
  }

  #reconcileSlot(slot: PoolSlot<Row>, selOn: boolean, doc: Document): void {
    const exiting: number[] = [];
    for (const p of slot.byPos.keys()) {
      if (!this.#posSet.has(p)) exiting.push(p);
    }
    const entering: number[] = [];
    for (let i = 0; i < this.#pos.length; i += 1) {
      const p = this.#pos[i]!;
      if (!slot.byPos.has(p)) entering.push(p);
    }
    this.#applyColumnDelta(slot, exiting, entering, selOn, doc, false);
  }

  #applyColumnDelta(
    slot: PoolSlot<Row>,
    exiting: readonly number[],
    entering: readonly number[],
    selOn: boolean,
    doc: Document,
    bindData: boolean,
  ): void {
    const selOff = selOn ? 1 : 0;
    const allCols = this.#allCols;
    const recycled: PoolCell[] = [];
    for (let i = 0; i < exiting.length; i += 1) {
      const oldP = exiting[i]!;
      const cell = slot.byPos.get(oldP);
      if (!cell) continue;
      slot.byPos.delete(oldP);
      recycled.push(cell);
    }

    const item = bindData ? slot.it : undefined;
    const ps = slot.rp >= 0 ? String(slot.rp) : '';
    let structuralChange = exiting.length !== entering.length;

    for (let i = 0; i < entering.length; i += 1) {
      const newP = entering[i]!;
      const col = allCols[newP]!;
      let cell = recycled.pop();
      if (cell) {
        this.#rebindCellCol(cell, col, selOff);
      } else {
        cell = slot.spareCells.pop();
        if (cell) {
          this.#rebindCellCol(cell, col, selOff);
        } else {
          cell = this.#makeCell(doc, col, selOn, slot);
        }
        if (ps) cell.el.setAttribute('data-row-position', ps);
        slot.el.append(cell.el);
        structuralChange = true;
      }
      if (item !== undefined) this.#bindCellData(cell, col, item);
      slot.byPos.set(newP, cell);
    }

    while (recycled.length > 0) {
      const extra = recycled.pop()!;
      extra.el.remove();
      slot.spareCells.push(extra);
      structuralChange = true;
    }

    if (structuralChange) {
      slot.cells = [...slot.byPos.values()];
    }
    slot.colGen = this.#colGen;
    this.#syncFocus(slot, slot.rp);
  }

  #rebindCellCol(cell: PoolCell, col: PoolCol<Row>, selOff: number): void {
    const track = String(col.pos + 1 + selOff);
    const el = cell.el;
    if (cell.pos !== col.pos) {
      el.setAttribute('aria-colindex', track);
      el.setAttribute('data-column-position', String(col.pos));
      cell.pos = col.pos;
    }
    if (cell.id !== col.id) {
      el.setAttribute('data-column-id', col.id);
      cell.id = col.id;
    }
    if (cell.align !== col.align) {
      el.setAttribute('data-align', col.align);
      cell.align = col.align;
    }
    if (cell.w !== col.w) {
      if (col.w) el.style.setProperty('--column-authored-width', col.w);
      else el.style.removeProperty('--column-authored-width');
      cell.w = col.w;
    }
    if (cell.isLast !== col.isLast) {
      if (col.isLast) el.setAttribute('data-last-col', '');
      else el.removeAttribute('data-last-col');
      cell.isLast = col.isLast;
    }
    if (cell.pin !== col.pin) {
      cell.pin = col.pin;
      if (col.pin) el.setAttribute('data-pin', col.pin);
      else el.removeAttribute('data-pin');
      el.querySelector('[part="pin-indicator"]')?.remove();
      if (col.pin) el.append(this.#makePinIndicator(el.ownerDocument));
    }
    if (cell.pinOff !== col.pinOff) {
      if (col.pinOff) el.style.setProperty('--pin-offset', col.pinOff);
      else el.style.removeProperty('--pin-offset');
      cell.pinOff = col.pinOff;
    }
    if (!col.hasT && cell.tt !== '') {
      el.removeAttribute('title');
      cell.tt = '';
    }
    if (!col.roFn) setCellReadonly(cell, col.ro);
    if (this.#abs) {
      const xSigned = this.#rtl ? -col.x : col.x;
      if (cell.widthPx !== col.widthPx) {
        el.style.inlineSize = `${col.widthPx}px`;
        cell.widthPx = col.widthPx;
      }
      if (cell.xSigned !== xSigned) {
        el.style.transform = `translate(${xSigned}px)`;
        cell.xSigned = xSigned;
      }
    } else {
      if (cell.widthPx) {
        el.style.inlineSize = el.style.transform = '';
        cell.widthPx = 0;
        cell.xSigned = Number.NaN;
      }
      el.style.gridColumn = track;
    }
  }

  #makePinIndicator(doc: Document): HTMLElement {
    const indicator = doc.createElement('span');
    setAttrs(indicator, [['part', 'pin-indicator'], ['aria-hidden', 'true']]);
    return indicator;
  }

  #makeCell(doc: Document, col: PoolCol<Row>, selOn: boolean, slot: PoolSlot<Row>): PoolCell {
    const selOff = selOn ? 1 : 0;
    const track = String(col.pos + 1 + selOff);
    const el = doc.createElement('div');
    setAttrs(el, [
      ['part', 'cell'],
      ['role', 'gridcell'],
      ['aria-colindex', track],
      ['tabindex', '-1'],
      ['data-focus-cell', ''],
      ['data-column-position', String(col.pos)],
      ['data-column-id', col.id],
      ['data-align', col.align],
    ]);
    if (col.isLast) el.setAttribute('data-last-col', '');
    if (col.ro) el.setAttribute('aria-readonly', 'true');
    let xSigned = Number.NaN;
    let widthPx = 0;
    if (this.#abs) {
      xSigned = this.#rtl ? -col.x : col.x;
      widthPx = col.widthPx;
      el.style.inlineSize = `${widthPx}px`;
      el.style.transform = `translate(${xSigned}px)`;
    } else {
      el.style.gridColumn = track;
    }
    if (col.pin) {
      el.setAttribute('data-pin', col.pin);
      if (col.pinOff) el.style.setProperty('--pin-offset', col.pinOff);
    }
    if (col.w) el.style.setProperty('--column-authored-width', col.w);
    const tn = doc.createTextNode('');
    if (col.pos === 0 && selOn) {
      const rl = doc.createElement('span');
      rl.className = 'row-label';
      rl.id = slot.rlId;
      rl.append(tn);
      el.append(rl);
    } else {
      el.append(tn);
    }
    if (col.pin) el.append(this.#makePinIndicator(doc));
    return {
      el,
      tn,
      pos: col.pos,
      id: col.id,
      align: col.align,
      w: col.w,
      tx: '',
      tt: '',
      widthPx,
      xSigned,
      pin: col.pin,
      pinOff: col.pinOff,
      isLast: col.isLast,
      ro: col.ro,
    };
  }

  #makeSlot(doc: Document, selMode: Exclude<DataGridSelectable, ''>): PoolSlot<Row> {
    const el = doc.createElement('div');
    const selOn = selMode !== 'none';
    const slotSeq = this.#seq++;
    const rlId = `row-p${slotSeq}`;
    setAttrs(el, [
      ['part', 'row'],
      ['role', 'row'],
      ['data-virtual-pooled', ''],
      ['data-pool-fast', ''],
      ['data-fixed-height', ''],
      ['data-virtual-slot', String(slotSeq)],
    ]);
    if (this.#abs) {
      el.setAttribute('data-pool-abs', '');
      if (selOn) el.setAttribute('data-has-selection', '');
    }

    const pos = this.#pos;
    const allCols = this.#allCols;
    const slot: PoolSlot<Row> = {
      el,
      byPos: new Map<number, PoolCell>(),
      cells: new Array<PoolCell>(pos.length),
      spareCells: [],
      cb: null,
      rlId,
      it: undefined,
      rp: -1,
      ik: '',
      vy: Number.NaN,
      st: false,
      se: false,
      cd: false,
      stop: undefined,
      colGen: this.#colGen,
    };

    if (selOn) {
      el.setAttribute('aria-selected', 'false');
      const selCell = doc.createElement('div');
      setAttrs(selCell, [
        ['role', 'gridcell'],
        ['aria-colindex', '1'],
        ['part', 'cell'],
        ['data-selection-cell', ''],
      ]);
      const cb = doc.createElement('input');
      cb.type = selMode === 'single' ? 'radio' : 'checkbox';
      cb.setAttribute('aria-labelledby', `select-row-label ${rlId}`);
      cb.tabIndex = -1;
      cb.addEventListener('input', stopChildEvent);
      cb.addEventListener('click', (event: MouseEvent) => {
        const control = checkableControl(event.currentTarget);
        if (control && slot.it) this.selection.setRowSelected(slot.it, control.checked, event);
      });
      selCell.append(cb);
      el.append(selCell);
      slot.cb = cb;
    }

    for (let c = 0; c < pos.length; c += 1) {
      const col = allCols[pos[c]!]!;
      const cell = this.#makeCell(doc, col, selOn, slot);
      el.append(cell.el);
      slot.cells[c] = cell;
      slot.byPos.set(col.pos, cell);
    }
    return slot;
  }

  #setY(slot: PoolSlot<Row>, vy: number): void {
    if (slot.vy !== vy) {
      slot.vy = vy;
      slot.el.style.transform = `translate3d(0, ${vy}px, 0)`;
    }
  }

  #patch(
    slot: PoolSlot<Row>,
    item: DataDisplayRow<Row>,
    vy: number,
    selOn: boolean,
    keys: readonly unknown[],
    canSel: GridHost<Row>['selectableRows'],
    focusChanged: boolean,
    selChanged: boolean,
  ): void {
    this.#setY(slot, vy);
    if (focusChanged) this.#syncFocus(slot, slot.rp);
    // A click whose selection was not applied leaves the native control ahead of unchanged keys.
    if (selOn && (selChanged || canSel !== null || (slot.cb && slot.cb.checked !== slot.se))) this.#syncSel(slot, item, keys, canSel);
  }

  #bindCellData(cell: PoolCell, col: PoolCol<Row>, item: DataDisplayRow<Row>): void {
    const row = item.row;
    const text = fastCellText(readPoolValue(col, row));
    if (cell.tx !== text) {
      cell.tn.data = text;
      cell.tx = text;
    }
    if (col.roFn) {
      setCellReadonly(cell, !this.cursor.editor?.cellEditable(row, item.key, col.col));
    }
    if (col.hasT) {
      const title = callerFormattedOptionalText(col.col.cellTitle, [row], () => undefined) ?? '';
      if (cell.tt !== title) {
        if (title) cell.el.setAttribute('title', title);
        else cell.el.removeAttribute('title');
        cell.tt = title;
      }
    }
    if (col.hasA) {
      const own = callerFormatted(col.col.cellAlign, [row], () => undefined);
      const align = isCellAlignment(own) ? own : col.align;
      if (cell.align !== align) {
        cell.el.setAttribute('data-align', align);
        cell.align = align;
      }
    }
  }

  #bind(
    slot: PoolSlot<Row>,
    item: DataDisplayRow<Row>,
    rp: number,
    vy: number,
    selOn: boolean,
    keys: readonly unknown[],
    canSel: GridHost<Row>['selectableRows'],
  ): void {
    const el = slot.el;
    const moved = slot.rp !== rp;
    const ik = displayItemKey(item);

    this.#setY(slot, vy);
    if (moved) {
      slot.rp = rp;
      const ps = String(rp);
      el.setAttribute('aria-rowindex', String(rp + 2));
      el.setAttribute('data-visible-index', ps);
      const striped = (rp & 1) === 1;
      if (slot.st !== striped) {
        slot.st = striped;
        if (striped) el.setAttribute('data-stripe', '');
        else el.removeAttribute('data-stripe');
      }
    }
    if (slot.ik !== ik) {
      slot.ik = ik;
      el.setAttribute('data-virtual-item-key', ik);
    }
    slot.it = item;

    if (selOn) this.#syncSel(slot, item, keys, canSel);
    this.#syncFocus(slot, rp);

    const cells = slot.cells;
    const allCols = this.#allCols;
    const ps = moved ? String(rp) : '';
    for (let c = 0; c < cells.length; c += 1) {
      const cell = cells[c]!;
      const col = allCols[cell.pos]!;
      if (moved) cell.el.setAttribute('data-row-position', ps);
      this.#bindCellData(cell, col, item);
    }
  }

  #syncFocus(slot: PoolSlot<Row>, rp: number): void {
    const next = rp >= 0 && this.cursor.row === rp ? slot.byPos.get(this.cursor.column) : undefined;
    if (slot.stop === next) return;
    slot.stop?.el.setAttribute('tabindex', '-1');
    next?.el.setAttribute('tabindex', '0');
    slot.stop = next;
  }

  #syncSel(
    slot: PoolSlot<Row>,
    item: DataDisplayRow<Row>,
    keys: readonly unknown[],
    canSel: GridHost<Row>['selectableRows'],
  ): void {
    const checked = arrayHasKey(keys as readonly (string | number)[], item.key);
    if (slot.se !== checked) {
      slot.se = checked;
      slot.el.setAttribute('aria-selected', checked ? 'true' : 'false');
    }
    const cb = slot.cb;
    if (cb) {
      if (cb.checked !== checked) cb.checked = checked;
      if (cb.indeterminate) cb.indeterminate = false;
      const disabled = canSel ? !this.selection.canSelect(item.row) : false;
      if (slot.cd !== disabled) {
        slot.cd = disabled;
        cb.disabled = disabled;
      }
    }
  }
}
