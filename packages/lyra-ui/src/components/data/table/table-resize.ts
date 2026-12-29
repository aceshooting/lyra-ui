import { html, nothing } from 'lit';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { isRtl } from '../../../internal/rtl.js';
import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import {
  ColumnResizePointerSession, columnResizeAriaValues, columnResizeKeyboardWidth, columnResizePointerWidth,
  columnResizeWidth
} from '../../../internal/column-resize.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import {
  DEFAULT_RESIZE_MIN_WIDTH_PX, HEADER_CELL_SELECTOR, type TableResizeState, type TableColumn,
  type LyraTableEventMap
} from './table-support.js';
import type { TableSurface, TableView } from './table-view.js';
import { elementWithAttribute } from './table-navigation.js';
import { columnName } from './table-cells.js';

type ResizeRequestDetail = LyraTableEventMap['lr-column-resize-request']['detail'];
type ResizeDetail = LyraTableEventMap['lr-column-resize']['detail'];

/** Keyboard and pointer width transactions, including previews and rollback. */
export class TableResize<T> {
  constructor(
    private readonly host: TableSurface<T> & { readonly layout: 'fixed' | 'auto' },
    private readonly view: Pick<TableView<T>, 'columnsByKey'>,
    private readonly actions: {
      scheduleLayoutSync(): void;
      effectiveLayout(): 'auto' | 'fixed';
      resizeValueText(width: number): string;
      resizeLabel(label: string): string;
      /** Changes with everything that hides the handles or alters what a drag started from. */
      gestureLayout(): string;
      request(detail: ResizeRequestDetail, init: { cancelable: true }): CustomEvent<ResizeRequestDetail>;
      notify(detail: ResizeDetail): void;
    },
  ) {}

  widths = new Map<string, number>();

  /** A request listener can resolve a width itself, even to the same value. A write during
   * the request prevents either commit path from overwriting that decision. */
  readonly #resizeWriteGuard = new VetoWriteGuard();

  #commitWidths(value: Map<string, number>): void {
    const previous = this.widths;
    this.widths = value;
    markVetoGuardWrite(this.#resizeWriteGuard);
    this.host.requestUpdate('resizedColumnWidths', previous);
  }

  resizeState?: TableResizeState;

  /** Accept a single complete pixel length, including uppercase units and exponent notation. */
  #parsePixelLength(value: string | undefined): number | undefined {
    if (typeof value !== 'string') return undefined;
    const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)px$/i.exec(value.trim());
    if (!match) return undefined;
    const parsed = Number(match[1]);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  /** Cache once per update and owner document. Adoption can change the root font size. */
  themedMinimum?: { readonly document: Document; readonly width: number };

  /** Resolve CSS math and relative units in the host theme scope. A percentage without a
   * reference size falls back to the default minimum. */
  private minimumResizeWidth(column: TableColumn<T>): number {
    const explicit = this.#parsePixelLength(column.minWidth);
    if (explicit !== undefined) return Math.max(0, explicit);
    const cached = this.themedMinimum;
    if (cached && cached.document === this.host.ownerDocument) return cached.width;
    const width = this.#resolveThemedResizeMinWidth();
    this.themedMinimum = { document: this.host.ownerDocument, width };
    return width;
  }

  #resolveThemedResizeMinWidth(): number {
    const ownerWindow = this.host.ownerDocument.defaultView;
    const hostStyle = ownerWindow?.getComputedStyle(this.host);
    const themed =
      hostStyle?.getPropertyValue('--lr-table-resize-min-width').trim() ||
      hostStyle?.getPropertyValue('--_lr-table-resize-min-width-default').trim() ||
      '';
    const resolved = resolveCssTokenLength(themed, { host: this.host });
    return resolved === undefined ? DEFAULT_RESIZE_MIN_WIDTH_PX : Math.max(0, resolved);
  }

  #maximumResizeWidth(column: TableColumn<T>, minWidth: number): number {
    const explicit = this.#parsePixelLength(column.maxWidth);
    return explicit === undefined ? Number.POSITIVE_INFINITY : Math.max(minWidth, explicit);
  }

  #headerWidth(handle: HTMLElement, scale = layoutAxisExtent(this.host, 'width').scale): number {
    return (handle.closest(HEADER_CELL_SELECTOR)?.getBoundingClientRect().width ?? 0) / scale;
  }

  /** Clamp the separator value even when an authored width exceeds the column bounds. */
  #currentResizeWidth(column: TableColumn<T>, handle?: HTMLElement): number {
    const minWidth = this.minimumResizeWidth(column);
    const maxWidth = this.#maximumResizeWidth(column, minWidth);
    const resized = this.widths.get(column.key);
    const explicit = resized ?? this.#parsePixelLength(column.width);
    const rendered = explicit ?? (handle && this.#headerWidth(handle));
    const width = rendered !== undefined && rendered > 0 ? rendered : minWidth;
    return Math.min(maxWidth, Math.max(minWidth, width));
  }

  #resizeColumnTo(column: TableColumn<T>, requestedWidth: number): void {
    const minWidth = this.minimumResizeWidth(column);
    const maxWidth = this.#maximumResizeWidth(column, minWidth);
    const width = columnResizeWidth(requestedWidth, minWidth, maxWidth);
    const previousWidth = this.widths.get(column.key);
    if (previousWidth === width) return;
    requestThenCommit({
      requestDetail: Object.freeze({ columnKey: column.key, columnId: column.key, width }),
      emitRequest: this.actions.request,
      guard: this.#resizeWriteGuard,
      commit: () => {
        // A request listener that detached the table or replaced its columns ends the gesture.
        if (!this.host.isConnected || this.view.columnsByKey.get(column.key) !== column) return;
        this.#commitWidths(new Map(this.widths).set(column.key, width));
        this.actions.notify(Object.freeze({ columnKey: column.key, columnId: column.key, width, finished: true }));
        markVetoGuardWrite(this.#resizeWriteGuard);
      },
    });
  }

  renderedColumnWidth(column: TableColumn<T>): string | undefined {
    const resized = this.widths.get(column.key);
    // Resized widths are clamped numbers. Validate caller CSS lengths before passing them to styleMap.
    return resized === undefined ? sanitizeCssLength(column.width, 'height') : `${resized}px`;
  }

  #onResizePointerDown = (event: PointerEvent): void => {
    // Only a primary press drags; a secondary or middle press keeps its native meaning.
    if (event.button !== 0 || !Number.isFinite(event.clientX)) return;
    const handle = event.currentTarget as HTMLElement;
    const key = handle.dataset['colKey'];
    const column = key ? this.view.columnsByKey.get(key) : undefined;
    const header = handle.closest(HEADER_CELL_SELECTOR) as HTMLElement | null;
    if (!key || !column?.resizable || !header || !this.host.ownerDocument.defaultView) return;
    const replacedStartWidth = this.resizeState?.key === key ? this.resizeState.startWidth : undefined;
    this.cancel();
    const minWidth = this.minimumResizeWidth(column);
    const scale = layoutAxisExtent(this.host, 'width').scale;
    this.resizeState = {
      key,
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: replacedStartWidth ?? header.getBoundingClientRect().width / scale,
      scale,
      minWidth,
      maxWidth: this.#maximumResizeWidth(column, minWidth),
      handle,
      rtl: isRtl(this.host),
      column,
      layout: this.actions.gestureLayout(),
      previousWidth: this.widths.get(key),
    };
    // Firefox drops :active on pointer capture. Mark the handle explicitly until the drag ends.
    handle.toggleAttribute('data-resizing', true);
    event.preventDefault();
    event.stopPropagation();
    this.resizePointer.start(event, handle);
  };

  #onResizePointerMove = (event: PointerEvent): void => {
    const state = this.resizeState;
    if (!state || event.pointerId !== state.pointerId) return;
    // The columns can change before the update that removes this separator.
    if (!this.view.columnsByKey.get(state.key)?.resizable) {
      this.cancel();
      return;
    }
    const width = columnResizePointerWidth(
      state.startWidth, state.startX, event.clientX, state.rtl, state.minWidth, state.maxWidth, state.scale,
    );
    if (this.widths.get(state.key) === width) return;
    this.widths = new Map(this.widths).set(state.key, width);
    markVetoGuardWrite(this.#resizeWriteGuard);
    const column = elementWithAttribute(this.host, 'col[data-col-key]', 'data-col-key', state.key);
    column?.style.setProperty('inline-size', `${width}px`);
    const table = this.host.renderRoot.querySelector('table');
    table?.setAttribute('data-layout', 'fixed');
    table?.setAttribute('data-has-column-widths', '');
    state.handle.setAttribute('aria-valuenow', String(Math.round(width)));
    state.handle.setAttribute('aria-valuetext', this.actions.resizeValueText(width));
    this.actions.scheduleLayoutSync();
    this.actions.notify(Object.freeze({ columnKey: state.key, columnId: state.key, width, finished: false }));
  };

  #onResizeKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const handle = event.currentTarget as HTMLElement;
    const key = handle.dataset['colKey'];
    const column = key ? this.view.columnsByKey.get(key) : undefined;
    if (!column?.resizable) return;

    const minWidth = this.minimumResizeWidth(column);
    const maxWidth = this.#maximumResizeWidth(column, minWidth);
    const currentWidth = this.#currentResizeWidth(column, handle);
    const requestedWidth = columnResizeKeyboardWidth(event, currentWidth, minWidth, maxWidth, isRtl(this.host));
    if (requestedWidth === undefined) return;

    event.preventDefault();
    event.stopPropagation();
    this.#resizeColumnTo(column, requestedWidth);
  };

  renderHandle(column: TableColumn<T>) {
    if (!column.resizable) return nothing;
    const minWidth = this.minimumResizeWidth(column);
    const maxWidth = this.#maximumResizeWidth(column, minWidth);
    const width = this.#currentResizeWidth(column);
    const aria = columnResizeAriaValues(width, minWidth, maxWidth);
    return html`<span
      part="resize-handle"
      data-col-key=${column.key}
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      aria-label=${this.actions.resizeLabel(columnName(column))}
      aria-valuemin=${aria.min}
      aria-valuenow=${aria.now}
      aria-valuetext=${this.actions.resizeValueText(width)}
      aria-valuemax=${aria.max}
      @pointerdown=${this.#onResizePointerDown}
      @keydown=${this.#onResizeKeyDown}
    ></span>`;
  }

  syncResizeHandleValues(writes: (() => void)[]): void {
    const measurements: { handle: HTMLElement; width: number }[] = [];
    let scale: number | undefined;
    for (const handle of this.host.renderRoot.querySelectorAll<HTMLElement>('[part="resize-handle"]')) {
      const key = handle.dataset['colKey'];
      if (!key) continue;
      const column = this.view.columnsByKey.get(key);
      if (!column || this.widths.has(key) || this.#parsePixelLength(column.width) !== undefined) {
        continue;
      }
      scale ??= layoutAxisExtent(this.host, 'width').scale;
      const rendered = this.#headerWidth(handle, scale);
      if (rendered > 0) {
        const minWidth = this.minimumResizeWidth(column);
        const width = Math.round(columnResizeWidth(rendered, minWidth, this.#maximumResizeWidth(column, minWidth)));
        measurements.push({ handle, width });
      }
    }
    const apply = () => {
      for (const { handle, width } of measurements) {
        handle.setAttribute('aria-valuenow', String(width));
        handle.setAttribute('aria-valuetext', this.actions.resizeValueText(width));
      }
    };
    writes.push(apply);
  }

  #onResizePointerEnd = (event: PointerEvent): void => {
    const state = this.resizeState;
    if (!state || event.pointerId !== state.pointerId) return;
    state.handle.removeAttribute('data-resizing');
    this.resizeState = undefined;
    this.resizePointer.stop();

    if (event.type !== 'pointerup' || !this.view.columnsByKey.get(state.key)?.resizable) {
      this.#rollbackResizePreview(state);
      return;
    }

    // Only the final drag width is vetoable. Pointer moves publish live previews.
    this.host.requestUpdate('resizedColumnWidths');
    const committedWidth = this.widths.get(state.key);
    if (committedWidth === undefined || committedWidth === state.previousWidth) return;
    const columns = this.host.columns;
    const mark = this.#resizeWriteGuard.open();
    const request = this.actions.request(Object.freeze({ columnKey: state.key, columnId: state.key, width: committedWidth }), { cancelable: true });
    if (this.#resizeWriteGuard.touchedSince(mark)) return;
    // A listener that vetoed, detached the table or replaced its columns leaves nothing to commit.
    if (request.defaultPrevented || !this.host.isConnected || this.host.columns !== columns) {
      this.#rollbackResizePreview(state);
      return;
    }
    this.actions.notify(Object.freeze({ columnKey: state.key, columnId: state.key, width: committedWidth, finished: true }));
  };

  /** Window that owns the active resize gesture's global pointer listeners. */
  private readonly resizePointer = new ColumnResizePointerSession(
    this.#onResizePointerMove,
    this.#onResizePointerEnd,
    this.#onResizePointerEnd,
  );

  #rollbackResizePreview(state: TableResizeState): void {
    const reverted = new Map(this.widths);
    if (state.previousWidth === undefined) reverted.delete(state.key);
    else reverted.set(state.key, state.previousWidth);
    this.#commitWidths(reverted);
    const column = this.view.columnsByKey.get(state.key);
    const col = elementWithAttribute(this.host, 'col[data-col-key]', 'data-col-key', state.key);
    const width = column ? this.renderedColumnWidth(column) : undefined;
    if (width) col?.style.setProperty('inline-size', width);
    else col?.style.removeProperty('inline-size');
    const hasWidths = this.host.columns.some(column => column.width || this.widths.has(column.key));
    const table = this.host.renderRoot.querySelector('table');
    table?.toggleAttribute('data-has-column-widths', hasWidths);
    table?.setAttribute('data-layout', this.actions.effectiveLayout());
    // Restore the separator imperatively because Lit still remembers its pre-drag value and would skip
    // the write.
    const restored = column ? this.#currentResizeWidth(column, state.handle) : state.startWidth;
    state.handle.setAttribute('aria-valuenow', String(Math.round(restored)));
    state.handle.setAttribute('aria-valuetext', this.actions.resizeValueText(restored));
  }

  cancel(): void {
    const state = this.resizeState;
    this.resizeState = undefined;
    this.resizePointer.stop();
    if (!state) return;
    state.handle.removeAttribute('data-resizing');
    this.#rollbackResizePreview(state);
  }

  /** Ends a drag whose column or handle is gone or whose bounds no longer hold. New rows keep it, and
   *  so does a new `width`: an app may write each reported width back, also a while later. */
  checkGesture(): void {
    const state = this.resizeState;
    if (!state) return;
    const dragged = this.view.columnsByKey.get(state.key);
    if (
      !dragged?.resizable ||
      dragged.minWidth !== state.column.minWidth ||
      dragged.maxWidth !== state.column.maxWidth ||
      isRtl(this.host) !== state.rtl ||
      this.actions.gestureLayout() !== state.layout
    ) {
      this.cancel();
    }
  }
}
