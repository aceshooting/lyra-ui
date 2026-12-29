import type { PropertyValues } from 'lit';
import {
  ColumnResizePointerSession,
  columnResizeAriaValues,
  columnResizeKeyboardWidth,
  columnResizePointerWidth,
} from '../../../internal/column-resize.js';
import { layoutAxisExtent, layoutScale } from '../../../internal/layout-scale.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import type { DataGridColumn } from './data-grid-types.js';
import type { DataGridProjection, GridColumnState, GridHost, GridServices } from './data-grid-projection.js';
import type { ColumnDragSession, ResizeSession } from './data-grid-support.js';

export interface ColumnGestureTracks<Row> {
  renderedColumnElements(columnId: string, role?: 'columnheader'): HTMLElement[];
  setColumnWidth(columnId: string, width: number, emit: boolean, finished?: boolean): void;
  boundsFor(column: DataGridColumn<Row>): { readonly minimum: number; readonly maximum: number };
  estimatedColumnWidth(column: DataGridColumn<Row>, id: string): number;
  labelFor(column: DataGridColumn<Row>, id: string): string;
  isHeaderControlEvent(event: Event): boolean;
  canMove(id: string): boolean;
  canResize(id: string): boolean;
}

export interface ColumnGestureUtils {
  readonly finiteRange: (value: number, fallback: number, minimum?: number, maximum?: number) => number;
  readonly freezeSnapshot: <Value>(values: Iterable<Value>) => readonly Value[];
  readonly formatInteger: (locale: string, value: number) => string;
  readonly isRepeatedActivationKey: (event: KeyboardEvent) => boolean;
  readonly shouldIgnoreNavigationKey: (event: KeyboardEvent) => boolean;
  readonly dragType: string;
}

export { columnResizeAriaValues };

/**
 * Lazily loaded column resize and drag-reorder gesture controller.
 * Imports only gesture-exclusive internal modules so splitting creates no extra shared chunks.
 */
export class DataGridColumnGestures<Row> {
  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly settings: GridColumnState,
    private readonly model: DataGridProjection<Row>,
    private readonly tracks: ColumnGestureTracks<Row>,
    private readonly utils: ColumnGestureUtils,
  ) {}

  resizeSession?: ResizeSession;
  readonly #resizePointer = new ColumnResizePointerSession(
    (event) => this.onResizeMove(event),
    (event) => this.onResizeEnd(event),
    (event) => this.#onResizeCancel(event),
  );
  dragSession?: ColumnDragSession;
  #dragSequence = 0;

  onDragStart(event: DragEvent, id: string): void {
    if (this.tracks.isHeaderControlEvent(event)) {
      event.preventDefault();
      return;
    }
    const entry = this.model.columnIndex.get(id);
    if (!entry || !this.tracks.canMove(id) || !event.dataTransfer) {
      event.preventDefault();
      return;
    }
    const token = `${++this.#dragSequence}:${id}`;
    this.dragSession = Object.freeze({ sourceId: id, token });
    event.dataTransfer.setData(this.utils.dragType, token);
    event.dataTransfer.setData('text/plain', id);
    event.dataTransfer.effectAllowed = 'move';
    this.settings.dragGhost = this.tracks.labelFor(entry.column, id);
    const { clientX, clientY } = event;
    void this.host.updateComplete.then(() => this.positionDragGhost(clientX, clientY));
  }

  positionDragGhost(clientX: number, clientY: number): void {
    const ghost = this.host.renderRoot.querySelector<HTMLElement>('[part="drag-ghost"]');
    const box = ghost?.parentElement;
    if (!ghost || !box) return;
    const bounds = box.getBoundingClientRect();
    const scale = layoutScale(box, bounds);
    const maxX = Math.max(0, box.clientWidth - ghost.offsetWidth);
    const maxY = Math.max(0, box.clientHeight - ghost.offsetHeight);
    const x = this.utils.finiteRange((clientX - bounds.left) / scale.x - box.clientLeft, 0, 0, maxX);
    const y = this.utils.finiteRange((clientY - bounds.top) / scale.y - box.clientTop, 0, 0, maxY);
    ghost.style.translate = `${x}px ${y}px`;
  }

  onDrop(event: DragEvent, targetId: string): void {
    event.preventDefault();
    const session = this.dragSession;
    const token = event.dataTransfer?.getData(this.utils.dragType);
    const sourceId = session?.sourceId;
    this.dragSession = undefined;
    this.settings.dragGhost = '';
    if (
      !session ||
      token !== session.token ||
      !sourceId ||
      sourceId === targetId ||
      !this.tracks.canMove(sourceId) ||
      !this.tracks.canMove(targetId)
    )
      return;
    const order = this.model.orderedColumns.map((entry) => entry.id);
    const source = order.indexOf(sourceId);
    const target = order.indexOf(targetId);
    if (source < 0 || target < 0) return;
    order.splice(source, 1);
    order.splice(target, 0, sourceId);
    this.host.columnOrder = order;
    this.services.emit(
      'lr-column-move',
      Object.freeze({
        columnOrder: this.utils.freezeSnapshot(order),
        columnId: sourceId,
        finished: true,
      }),
    );
  }

  onResizeStart(event: PointerEvent, id: string): void {
    if (event.button !== 0 || !Number.isFinite(event.clientX)) return;
    const entry = this.model.columnIndex.get(id);
    if (!entry || !this.tracks.canResize(id)) return;
    this.#resizePointer.stop();
    if (this.resizeSession?.moved) this.#restoreResizeSession(this.resizeSession, true);
    const { width, scale } = this.#columnExtent(id, entry.column);
    this.resizeSession = {
      columnId: id,
      startClientX: event.clientX,
      startWidth: width,
      scale,
      initialStateWidth: this.settings.widths.get(id),
      pointerId: event.pointerId,
      moved: false,
      direction: this.services.effectiveDirection,
    };
    this.settings.resizeId = id;
    this.#resizePointer.start(event, event.currentTarget as HTMLElement);
    event.preventDefault();
  }

  onResizeMove(event: PointerEvent): void {
    const session = this.resizeSession;
    if (!session || event.pointerId !== session.pointerId) return;
    if (!this.tracks.canResize(session.columnId)) {
      this.cancelResize(true);
      return;
    }
    const { minimum, maximum } = this.tracks.boundsFor(
      this.model.columnIndex.get(session.columnId)!.column,
    );
    // First, so that a listener of the change that takes the grid out gets the width restored.
    session.moved = true;
    this.tracks.setColumnWidth(
      session.columnId,
      columnResizePointerWidth(
        session.startWidth,
        session.startClientX,
        event.clientX,
        session.direction === 'rtl',
        minimum,
        maximum,
        session.scale,
      ),
      true,
      false,
    );
  }

  #takeResizeSession(event: PointerEvent): ResizeSession | undefined {
    const session = this.resizeSession;
    if (!session || event.pointerId !== session.pointerId) return undefined;
    this.resizeSession = undefined;
    this.settings.resizeId = undefined;
    this.#resizePointer.stop();
    return session;
  }

  #restoreResizeSession(session: ResizeSession, emit: boolean): void {
    const next = new Map(this.settings.widths);
    if (session.initialStateWidth === undefined) next.delete(session.columnId);
    else next.set(session.columnId, session.initialStateWidth);
    this.settings.widths = next;
    if (emit) {
      this.services.emit(
        'lr-column-resize',
        Object.freeze({
          columnId: session.columnId,
          columnKey: session.columnId,
          width: session.startWidth,
          finished: false,
        }),
      );
    }
  }

  onResizeEnd(event: PointerEvent): void {
    const session = this.#takeResizeSession(event);
    if (!session || !session.moved) return;
    if (!this.tracks.canResize(session.columnId)) {
      this.#restoreResizeSession(session, true);
      return;
    }
    const width = this.settings.widths.get(session.columnId) ?? session.startWidth;
    const before = this.settings.widths;
    let committed = false;
    requestThenCommit({
      requestDetail: Object.freeze({ columnId: session.columnId, columnKey: session.columnId, width }),
      emitRequest: (detail, init: { cancelable: true }) =>
        this.services.emit('lr-column-resize-request', detail, init),
      commit: () => {
        if (this.settings.widths !== before || !this.host.isConnected || !this.tracks.canResize(session.columnId)) return;
        committed = true;
        this.services.emit(
          'lr-column-resize',
          Object.freeze({
            columnId: session.columnId,
            columnKey: session.columnId,
            width,
            finished: true,
          }),
        );
      },
    });
    // Widths that a listener set stay, also when it refused the request.
    if (!committed && this.settings.widths === before) this.#restoreResizeSession(session, this.host.isConnected);
  }

  #onResizeCancel(event: PointerEvent): void {
    const session = this.#takeResizeSession(event);
    if (!session || !session.moved) return;
    this.#restoreResizeSession(session, true);
  }

  /** `claimed` marks a key that was held, and its default prevented, until this code arrived. */
  onResizeKey(event: KeyboardEvent, id: string, fromHandle = false, claimed = false): void {
    const entry = this.model.columnIndex.get(id);
    if (!entry || !this.tracks.canResize(id)) return;
    if (!claimed && this.utils.shouldIgnoreNavigationKey(event)) return;
    const arrow = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    const jump =
      fromHandle &&
      (event.key === 'Home' || (event.key === 'End' && entry.column.maxWidth !== undefined));
    if (fromHandle && event.key === 'Enter') {
      event.preventDefault();
      if (!this.utils.isRepeatedActivationKey(event)) this.host.autoSizeColumn(id);
      return;
    }
    if (!arrow && !jump) return;
    event.preventDefault();
    const { minimum, maximum } = this.tracks.boundsFor(entry.column);
    const current = this.settings.widths.get(id) ?? this.#columnExtent(id, entry.column).width;
    const width = columnResizeKeyboardWidth(
      event,
      current,
      minimum,
      maximum,
      this.services.effectiveDirection === 'rtl',
      fromHandle,
    );
    if (width === undefined) return;
    const before = this.settings.widths;
    requestThenCommit({
      requestDetail: Object.freeze({ columnId: id, columnKey: id, width }),
      emitRequest: (detail, init: { cancelable: true }) =>
        this.services.emit('lr-column-resize-request', detail, init),
      commit: () => {
        if (this.settings.widths !== before || !this.host.isConnected || !this.tracks.canResize(id)) return;
        this.tracks.setColumnWidth(id, width, true, true);
      },
    });
  }

  #columnExtent(id: string, column: DataGridColumn<Row>): { width: number; scale: number } {
    // Measure scale on the grid so fractional header widths survive the conversion.
    const { scale } = layoutAxisExtent(this.host, 'width');
    const header = this.tracks.renderedColumnElements(id, 'columnheader')[0];
    const width = header ? header.getBoundingClientRect().width / scale : 0;
    return { width: width > 0 && Number.isFinite(width) ? width : this.tracks.estimatedColumnWidth(column, id), scale };
  }

  syncResizeHandleValues(): void {
    const updates: Array<readonly [HTMLElement, number]> = [];
    for (const handle of this.host.renderRoot.querySelectorAll<HTMLElement>('[part="resize-handle"]')) {
      const header = handle.closest<HTMLElement>('[role="columnheader"][data-column-id]');
      const id = header?.getAttribute('data-column-id');
      if (!header || !id || this.settings.widths.has(id)) continue;
      const entry = this.model.columnIndex.get(id);
      if (!entry || entry.column.width !== undefined) continue;
      const rendered = header.offsetWidth;
      if (rendered > 0) updates.push([handle, rendered]);
    }
    for (const [handle, width] of updates) {
      if (handle.getAttribute('aria-valuenow') === String(width)) continue;
      handle.setAttribute('aria-valuenow', String(width));
      handle.setAttribute(
        'aria-valuetext',
        this.services.localize('resizeValuePixels', undefined, {
          value: this.utils.formatInteger(this.services.effectiveLocale, width),
        }),
      );
    }
  }

  cancelResize(emit = false): void {
    const session = this.resizeSession;
    this.#resizePointer.stop();
    this.resizeSession = undefined;
    this.settings.resizeId = undefined;
    if (session?.moved) this.#restoreResizeSession(session, emit);
  }

  /** Ends a gesture whose header is gone or covered, or whose direction changed. New rows keep it. */
  reconcileGestures(changed: PropertyValues): void {
    const { resizeSession, dragSession } = this;
    if (!resizeSession && !dragSession) return;
    const interrupted =
      (changed.has('loading') && this.host.loading) || (changed.has('error') && this.host.error);
    const shown = (id: string): boolean =>
      !interrupted && this.model.visibleColumns.some((entry) => entry.id === id);
    if (
      resizeSession &&
      (!shown(resizeSession.columnId) ||
        !this.tracks.canResize(resizeSession.columnId) ||
        this.services.effectiveDirection !== resizeSession.direction)
    ) {
      this.cancelResize(true);
    }
    if (dragSession && (!shown(dragSession.sourceId) || !this.tracks.canMove(dragSession.sourceId))) {
      this.dragSession = undefined;
      this.settings.dragGhost = '';
    }
  }
}
