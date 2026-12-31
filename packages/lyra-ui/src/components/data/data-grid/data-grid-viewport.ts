import { MeasuredOffsetIndex } from '../../../internal/measured-offset-index.js';
import type { PropertyValues } from 'lit';
import { AfterRender } from '../../../internal/after-render.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { finiteInteger, finiteRange } from '../../../internal/numbers.js';
import type { DataGridScrollOptions } from './data-grid-types.js';
import {
  displayItemKey,
  VIRTUALIZATION_THRESHOLD,
  VIRTUAL_OVERSCAN,
  arrayHasKey,
  isElementValue,
  type DisplayItem,
  type DataGridViewportAnchor,
  type FastPoolViewportRange,
  type PendingVirtualScroll,
} from './data-grid-support.js';
import type { GridHost, DataGridProjection, GridServices, GridScroll } from './data-grid-projection.js';

/** Visual scrollport height ceiling before coordinate rebasing keeps transform/scroll precision intact. */
const VIRTUAL_MAX_SCROLL_HEIGHT = 8_000_000;

/** How often one jump may move on to a target that a new measurement took out of the window. */
const MAX_PENDING_MOVES = 4;

function defer(element: HTMLElement, callback: VoidFunction): void {
  const owner = element.ownerDocument.defaultView;
  if (owner?.queueMicrotask) owner.queueMicrotask(callback);
  else queueMicrotask(callback);
}

/** Keeps measured row offsets, scroll anchoring and virtual windows in the body’s coordinate space. */
export class DataGridViewport<Row> {
  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly scroll: GridScroll,
    private readonly model: DataGridProjection<Row>,
  ) {
    this.#jump = new AfterRender(host);
  }

  /** Cache block sizes by row/group identity across virtual moves. Unmeasured items use
   * resolvedRowHeight. */
  private readonly measuredItemHeights = new Map<string, number>();
  readonly #measuredOffsets = new MeasuredOffsetIndex();
  #offsetItems?: readonly DisplayItem<Row>[];
  #offsetEstimate = 0;
  private measuredItemOffsetsDirty = true;
  private measurementLocale = '';
  #measuredDisplayVersion?: object;
  private measurementRowHeight: number | undefined;
  #measuredFont = '';
  #editKey: string | null = null;
  #fontRendered = false;
  #lastMetricsChanged = true;
  #heightsInvalidated = false;
  /** Keep the leading item's identity across reordering and remeasurement. */
  private lastMeasurementAnchor?: DataGridViewportAnchor;
  /** Border-box width, as the observer reports it: a scrollbar that appears does not change it. */
  measuredBodyWidth: number | undefined;
  #wholeBodyWidth = false;
  /** Width reserved by a vertical body scrollbar at logical inline end. Header/footer live outside
   * that scrollport, so their inline-end pins need the same inset to share its visible edge. */
  scrollbarGutter = 0;
  private observer?: ResizeObserver;
  #observerOwner?: Window;
  #observedBody?: HTMLElement;
  readonly #observedRows = new Map<HTMLElement, string>();
  readonly #observedSizes = new Map<HTMLElement, number>();
  private measurementUpdateQueued = false;
  #scrollSyncQueued = false;
  #scrollStateQueued = false;
  private frame?: { readonly owner: Window; handle: number };
  /** A component-issued vertical scroll that must not be mistaken for intervening user intent. */
  #expectedBodyScroll?: {
    readonly body: HTMLElement;
    readonly top: number;
  };
  /** Hook invoked on scroll/scrollToIndex for direct fast-pool row sync without a full Lit render. */
  onFastScroll?: () => boolean;
  /** Hook invoked on inline scroll for direct header/footer translation without a full Lit render. */
  onInlineScroll?: () => boolean;
  pendingVirtualScroll?: PendingVirtualScroll;
  readonly #jump: AfterRender;

  computedToken(name: string, privateDefault?: string): string {
    if (!this.host.isConnected) return '';
    const owner = this.host.ownerDocument.defaultView;
    if (!owner || typeof owner.getComputedStyle !== 'function') return '';
    try {
      const style = owner.getComputedStyle(this.host);
      return (
        style.getPropertyValue(name).trim() ||
        (privateDefault ? style.getPropertyValue(privateDefault).trim() : '')
      );
    } catch {
      // Detached/partial DOM implementations can expose the API without supporting this host.
      return '';
    }
  }

  scrollToIndex(index: number, options: DataGridScrollOptions): void {
    this.#jump.run(() => this.#jumpTo(index, options));
  }

  #jumpTo(index: number, options: DataGridScrollOptions): void {
    this.pendingVirtualScroll = undefined;
    // Explicit navigation supersedes a pending measurement anchor.
    this.pendingMeasurementAnchor = undefined;
    let target: number;
    if (this.model.isFlatDisplay) {
      const count = this.model.displayCount;
      if (count === 0) return;
      target = finiteInteger(index, 0, 0, count - 1);
    } else {
      const rows = this.host.getVisibleRows();
      if (rows.length === 0) return;
      const requestedIndex = finiteInteger(index, 0, 0, rows.length - 1);
      const requestedKey = this.model.keyForRow(rows[requestedIndex]!);
      target = this.model.displayIndexes.get(`row:${typeof requestedKey}:${String(requestedKey)}`) ?? -1;
      if (target < 0) return;
    }
    const body = this.scroll.body;
    if (!body) return;
    this.#resetGeometryCycle();
    const rowHeightChanged = this.#recordRowHeight();
    const heightsInvalidated = rowHeightChanged && this.#invalidateHeights();
    if (rowHeightChanged) {
      this.measuredItemOffsetsDirty = true;
      if (heightsInvalidated) this.queueRemeasure();
    }
    const rendered = rowHeightChanged
      ? null
      : this.host.renderRoot?.querySelector<HTMLElement>(
          `[part~="row"][data-visible-index="${target}"]`
        );
    const count = this.model.displayCount;
    const currentTop = finiteRange(body.scrollTop, this.scroll.top, 0);
    const viewportHeight = finiteRange(body.clientHeight, 0, 0);
    const alignment = options.align ?? (rendered ? 'nearest' : 'start');
    const totalHeight = this.displayOffset(count);
    let top = this.#alignedOffset(target, count, alignment, currentTop, viewportHeight);
    if (rendered) {
      const delta = this.renderedRowAlignmentDelta(rendered, body, alignment);
      top = finiteRange(
        currentTop + delta,
        currentTop,
        0,
        Math.max(0, body.scrollHeight - body.clientHeight)
      );
      body.scrollTo({ top });
      if (alignment === 'start') {
        const correction = this.renderedStartPrecisionDelta(rendered, body);
        if (correction !== 0) {
          top = finiteRange(
            body.scrollTop + correction,
            body.scrollTop,
            0,
            Math.max(0, body.scrollHeight - body.clientHeight)
          );
          body.scrollTo({ top });
        }
      }
      top = body.scrollTop;
      const previousTop = this.scroll.top;
      this.#expectedBodyScroll = Object.freeze({ body, top });
      this.scroll.setSilent('bodyScrollTop', top);
      if (!this.onFastScroll?.() && previousTop !== top) this.scroll.notifyScroll('bodyScrollTop', previousTop);
      const logicalTop = this.visualToLogicalScrollTop(top, totalHeight, viewportHeight);
      this.lastMeasurementAnchor = this.measurementAnchorAtOffset(logicalTop, count);
      return;
    }
    this.lastMeasurementAnchor = this.measurementAnchorAtOffset(top, count);
    // The body can only reach the new offset once the rows have their new height, so the next render
    // repeats the move; discarding the old heights had asked it to return to the old position.
    if (rowHeightChanged) this.pendingMeasurementAnchor = this.lastMeasurementAnchor;
    const targetItem = this.model.displayItemAt(target);
    if (targetItem)
      this.pendingVirtualScroll = Object.freeze({
        itemKey: displayItemKey(targetItem),
        align: alignment,
        indexHint: target,
        moves: 0,
      });
    const visualTop = this.logicalToVisualScrollTop(top, totalHeight, viewportHeight);
    const previousTop = this.scroll.top;
    this.scroll.setSilent('bodyScrollTop', visualTop);
    body.scrollTo({ top: visualTop });
    // A body that is still too short stops before the offset.
    this.#expectedBodyScroll = Object.freeze({ body, top: body.scrollTop });
    if (rowHeightChanged) {
      this.scroll.notifyScroll('bodyScrollTop', previousTop);
      this.services.requestRender();
    } else if (this.onFastScroll?.()) {
      // Without a move there is no scroll event that ends the jump.
      if (body.scrollTop === currentTop) this.#finishJump();
    } else if (previousTop !== visualTop) this.scroll.notifyScroll('bodyScrollTop', previousTop);
  }

  /** Ends a jump whose row is in place when no render comes that would do it: the row pool shows rows
   *  without one. A jump left behind would be repeated by the next change of the data. */
  #finishJump(): void {
    if (!this.pendingVirtualScroll || this.measuring || this.host.isUpdatePending) return;
    // In a hidden body every row seems to be in place.
    if (this.scroll.body?.clientHeight) this.alignPendingVirtualScroll();
  }

  /** The logical offset that puts the item at the requested edge, within the current total height. */
  #alignedOffset(
    index: number,
    count: number,
    alignment: PendingVirtualScroll['align'],
    currentTop: number,
    viewportHeight: number
  ): number {
    const rowHeight = this.displayItemHeight(index, count);
    const rowTop = this.displayOffset(index);
    let top = rowTop;
    if (alignment === 'center') top -= (viewportHeight - rowHeight) / 2;
    else if (alignment === 'end') top -= viewportHeight - rowHeight;
    else if (alignment === 'nearest') {
      const rowBottom = rowTop + rowHeight;
      if (rowTop >= currentTop && rowBottom <= currentTop + viewportHeight) top = currentTop;
      else if (rowTop >= currentTop) top = rowBottom - viewportHeight;
    }
    return finiteRange(top, 0, 0, Math.max(0, this.displayOffset(count) - viewportHeight));
  }

  /** Moves on to a jump target that is not rendered: the body was too short for the jump, or the rows
   *  above the target turned out taller than their estimate. */
  #moveToPendingRow(pending: PendingVirtualScroll, index: number, body: HTMLElement): void {
    const viewportHeight = finiteRange(body.clientHeight, 0, 0);
    // A hidden body cannot scroll. The jump goes on when it is shown.
    if (viewportHeight === 0) return;
    // Somebody else has scrolled, and the event that ends the jump is still to come.
    const expected = this.#expectedBodyScroll;
    if (expected?.body === body && Math.abs(body.scrollTop - expected.top) > 1) return;
    if (pending.moves >= MAX_PENDING_MOVES) {
      this.pendingVirtualScroll = undefined;
      return;
    }
    const count = this.model.displayCount;
    const totalHeight = this.displayOffset(count);
    const previousTop = body.scrollTop;
    const currentTop = this.visualToLogicalScrollTop(previousTop, totalHeight, viewportHeight);
    const top = this.#alignedOffset(index, count, pending.align, currentTop, viewportHeight);
    this.pendingVirtualScroll = Object.freeze({ ...pending, indexHint: index, moves: pending.moves + 1 });
    this.lastMeasurementAnchor = this.measurementAnchorAtOffset(top, count);
    body.scrollTo({ top: this.logicalToVisualScrollTop(top, totalHeight, viewportHeight) });
    if (body.scrollTop === previousTop) return;
    this.#expectedBodyScroll = Object.freeze({ body, top: body.scrollTop });
    this.scroll.setSilent('bodyScrollTop', body.scrollTop);
    this.queueRemeasure();
  }

  static readonly #GEOMETRY_PROPERTIES = [
    'columns',
    'columnOrder',
    'columnVisibility',
    'columnWidths',
    'data',
    'filters',
    'query',
    'searchTerm',
    'sort',
    'expandedKeys',
    'groupBy',
    'page',
    'pageSize',
    'paginate',
    'childRows',
    'rowDetail',
    'rowClass',
    'selectable',
    'strings',
    'size',
    'frame',
    'appearance',
  ] as const;

  static readonly #METRIC_TOKEN_PROPERTIES = [
    'columns',
    'size',
    'frame',
    'appearance',
    'strings',
  ] as const;

  static readonly #BODY_LAYOUT_PROPERTIES = [
    'columns',
    'columnOrder',
    'columnVisibility',
    'columnWidths',
    'data',
    'filters',
    'query',
    'searchTerm',
    'expandedKeys',
    'groupBy',
    'page',
    'pageSize',
    'paginate',
    'childRows',
    'rowDetail',
    'selectable',
    'size',
    'frame',
    'appearance',
    'error',
  ] as const;

  #invalidateHeights(): boolean {
    if (this.measuredItemHeights.size === 0) {
      this.measuredItemOffsetsDirty = true;
      return false;
    }
    // Only a reset of real measurements needs an anchor; capturing one re-indexes every offset.
    // A place that the app has just written has no scroll event yet and is newer than the last anchor.
    const body = this.scroll.body;
    const written = body && Math.abs(body.scrollTop - this.scroll.top) > 0.5 && !this.#anchorHolds();
    const anchor = (written ? undefined : this.lastMeasurementAnchor) ?? this.#captureAnchor();
    if (anchor) this.pendingMeasurementAnchor = anchor;
    this.measuredItemHeights.clear();
    this.measuredItemOffsetsDirty = true;
    this.#heightsInvalidated = true;
    return true;
  }

  /** Clears estimates whenever a change can alter a row's physical block size. Pure scrolling is
   * deliberately absent: cache entries are keyed by stable display identity and survive a row
   * leaving/re-entering the virtual window. */
  // Untyped PropertyValues also covers private width and visibility maps that affect wrapping.
  reconcileRowMeasurementCache(
    changed: PropertyValues,
    contentRefresh = changed.size === 0,
    holdEditingHeight = false,
  ): void {
    const version = this.model.displayVersion;
    const count = this.model.displayCount;
    const locale = this.services.effectiveLocale;
    const changedGeometry = DataGridViewport.#GEOMETRY_PROPERTIES.some((property) =>
      changed.has(property),
    );
    const localeChanged =
      this.measurementLocale !== '' && this.measurementLocale !== locale;
    const structureChanged =
      this.#measuredDisplayVersion !== undefined &&
      this.#measuredDisplayVersion !== version;
    const edit = this.host.editingCell;
    const editKey = edit ? `row:${typeof edit.rowKey}:${String(edit.rowKey)}` : null;
    if (this.#editKey !== editKey && !(holdEditingHeight && editKey === null)) {
      const prev = this.#editKey;
      this.#editKey = editKey;
      if (prev !== null) {
        for (const [el, key] of this.#observedRows) if (key === prev) this.#observedSizes.delete(el);
        if (this.measuredItemHeights.delete(prev)) {
          this.measuredItemOffsetsDirty = this.#heightsInvalidated = true;
        }
      }
    }
    const metricsChanged =
      contentRefresh || changedGeometry || localeChanged || structureChanged;
    this.#lastMetricsChanged = metricsChanged;
    const tokensMayHaveChanged =
      contentRefresh ||
      localeChanged ||
      this.measurementRowHeight === undefined ||
      DataGridViewport.#METRIC_TOKEN_PROPERTIES.some((property) => changed.has(property));
    if (tokensMayHaveChanged) this.#resetGeometryCycle();
    // Re-sample CSS row-height and font tokens only when token/font metrics may have changed;
    // sort/filter/search/selection on fixed-height grids skip redundant getComputedStyle reads.
    const rowHeightChanged =
      count > 0 && tokensMayHaveChanged
        ? this.#recordRowHeight()
        : false;
    if (metricsChanged || rowHeightChanged)
      this.#invalidateHeights();
    this.measurementLocale = locale;
    this.#measuredDisplayVersion = version;
  }

  /** Detects CSS-token/font metric changes even when no public reactive property changed. */
  #recordRowHeight(): boolean {
    const height = this.resolvedRowHeight;
    const previous = this.measurementRowHeight;
    const fontSignature = this.currentFont();
    const fontChanged =
      this.#measuredFont !== '' &&
      this.#measuredFont !== fontSignature;
    this.measurementRowHeight = height;
    this.#measuredFont = fontSignature;
    return (previous !== undefined && previous !== height) || fontChanged;
  }

  currentFont(): string {
    if (this.measuring && this.#fontSignature !== undefined) return this.#fontSignature;
    // Check connection first because SSR and partial DOM hosts may lack an owner document.
    if (!this.host.isConnected) return '';
    const owner = this.host.ownerDocument?.defaultView;
    if (!owner || typeof owner.getComputedStyle !== 'function') return '';
    try {
      const style = owner.getComputedStyle(this.host);
      const cell = this.host.renderRoot?.querySelector<HTMLElement>(
        '[part~="cell"], [part~="header-cell"], [part="group-value"]'
      );
      const cellStyle = cell ? owner.getComputedStyle(cell) : undefined;
      const cellPadding = cellStyle
        ? [
            cellStyle.paddingBlockStart,
            cellStyle.paddingBlockEnd,
            cellStyle.paddingInlineStart,
            cellStyle.paddingInlineEnd,
          ].join(',')
        : this.computedToken('--cell-padding', '--_lr-data-grid-cell-padding');
      return this.#fontSignature = [
        style.fontFamily,
        style.fontSize,
        style.fontStretch,
        style.fontStyle,
        style.fontWeight,
        style.letterSpacing,
        style.lineHeight,
        style.wordSpacing,
        cellPadding,
      ].join('\u0000');
    } catch {
      return '';
    }
  }

  /** `whole` marks a width that the browser rounded: within one pixel it equals an exact one. */
  private recordMeasuredBodyWidth(width: unknown, whole = false): boolean {
    if (typeof width !== 'number' || !Number.isFinite(width) || width < 0)
      return false;
    const previous = this.measuredBodyWidth;
    const same = previous === width ||
      ((whole || this.#wholeBodyWidth) && previous !== undefined && Math.abs(previous - width) < 1);
    if (whole && same) return false;
    this.measuredBodyWidth = width;
    this.#wholeBodyWidth = whole;
    if (previous === undefined || same) return false;
    this.#invalidateHeights();
    return true;
  }

  syncMeasuredBodyWidth(): void {
    const body = this.scroll.body;
    if (!body) return;
    // Read width and height before writing the gutter to share one layout.
    const width = body.offsetWidth;
    const height = finiteRange(body.clientHeight, this.scroll.height, 0);
    if (height > 0 && this.scroll.height !== height) {
      this.scroll.setSilent('viewportHeight', height);
    }
    // Another scrollbar width leaves the text another width, though the body keeps its own.
    const gutterChanged = this.#syncGutter(body);
    if (this.recordMeasuredBodyWidth(width, true) || (gutterChanged && this.#invalidateHeights()))
      this.queueRemeasure();
  }

  get #isFixedVirtualized(): boolean {
    return (
      this.isFixedRowHeight &&
      this.measuredItemHeights.size === 0 &&
      this.model.displayCount >= VIRTUALIZATION_THRESHOLD &&
      this.#resolvedMaxHeight() !== 'none'
    );
  }

  /** Seeds measured body width on first mount or body swap and coalesces post-update layout checks
   *  into a single animation frame instead of forcing synchronous layout on scroll/filter renders. */
  syncBodyWidthAfterUpdate(changed: PropertyValues): void {
    const body = this.scroll.body;
    if (!body) return;
    if (this.measuredBodyWidth === undefined || this.#observedBody !== body) {
      this.syncMeasuredBodyWidth();
      return;
    }
    if (
      (this.#isFixedVirtualized || this.#isUnvirtualizedPlain) &&
      !(
        changed.has('columns') ||
        changed.has('columnWidths') ||
        changed.has('size') ||
        changed.has('frame') ||
        changed.has('appearance') ||
        changed.has('error')
      )
    ) {
      return;
    }
    if (DataGridViewport.#BODY_LAYOUT_PROPERTIES.some((property) => changed.has(property))) {
      this.scheduleMeasurementSync();
    }
  }

  /** Mirrors the body's actual vertical-scrollbar reservation onto outer end-pinned tracks without
   * scheduling a nested Lit update from `updated()`. */
  #syncGutter(body: HTMLElement): boolean {
    const scrollbarGutter = finiteRange(
      body.offsetWidth - body.clientWidth,
      0,
      0
    );
    if (this.scrollbarGutter === scrollbarGutter) return false;
    this.scrollbarGutter = scrollbarGutter;
    const value = `${scrollbarGutter}px`;
    this.host.renderRoot
      .querySelectorAll<HTMLElement>('[part="header"], [part="footer-row"]')
      .forEach((element) =>
        element.style.setProperty('--data-grid-body-inline-end-gutter', value)
      );
    return true;
  }

  /** ResizeObserver and `updated()` may both discover a changed height in one render. Coalesce a
   * follow-up pass outside Lit's lifecycle so a measurement cannot recursively schedule updates. */
  queueRemeasure(): void {
    if (this.measurementUpdateQueued) return;
    this.measurementUpdateQueued = true;
    defer(this.host, () => {
      this.measurementUpdateQueued = false;
      // Measurements affect offsets. A keyless refresh would also discard offscreen heights, as
      // required after row edits.
      if (this.host.isConnected) this.services.requestRender();
    });
  }

  #queueMeasuredScrollTop(body: HTMLElement): void {
    if (this.#scrollSyncQueued) return;
    this.#scrollSyncQueued = true;
    defer(body, () => {
      this.#scrollSyncQueued = false;
      if (!this.host.isConnected || this.scroll.body !== body) return;
      const next = finiteRange(body.scrollTop, this.scroll.top, 0);
      if (this.scroll.top !== next) this.scroll.top = next;
      if (!this.#anchorHolds()) this.lastMeasurementAnchor = this.#captureAnchor();
      this.#finishJump();
    });
  }

  /** Reads layout-clamped scroll state after Lit commits without scheduling a nested update. */
  #queueScrollSync(): void {
    if (this.#scrollStateQueued) return;
    this.#scrollStateQueued = true;
    defer(this.host, () => {
      this.#scrollStateQueued = false;
      if (this.host.isConnected) this.#syncBodyScrollState();
    });
  }

  /** Coalesce ancestor resizes into one gutter update and measurement pass per frame. */
  private scheduleMeasurementSync(): void {
    if (this.frame) return;
    const owner = this.host.ownerDocument.defaultView;
    if (!owner) return;
    const frame = { owner, handle: 0 };
    frame.handle = owner.requestAnimationFrame(() => {
      if (this.frame !== frame) return;
      this.frame = undefined;
      if (!this.host.isConnected || this.host.ownerDocument.defaultView !== owner) return;
      const body = this.scroll.body;
      if (body) this.syncMeasuredBodyWidth();
      this.#resetGeometryCycle();
      if (!this.#isUnvirtualizedPlain) this.measureRenderedItems();
    });
    this.frame = frame;
  }

  #cancelMeasurementFrame(): void {
    const frame = this.frame;
    if (!frame) return;
    this.frame = undefined;
    frame.owner.cancelAnimationFrame(frame.handle);
  }

  private resetRowMeasurementObserver(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.#observerOwner = undefined;
    this.#observedBody = undefined;
    this.#observedRows.clear();
    this.#observedSizes.clear();
    this.#cancelMeasurementFrame();
    // A new container or document can change fonts and wrapping at the same width. Keep the anchor and
    // discard measurements.
    const invalidated = this.#invalidateHeights();
    this.lastMeasurementAnchor = undefined;
    if (invalidated && this.host.isConnected) this.queueRemeasure();
  }

  private syncRowMeasurementObserver(): void {
    const body = this.scroll.body;
    const owner = body?.ownerDocument.defaultView;
    if (!body || !owner || !this.host.isConnected || !owner.ResizeObserver) {
      this.resetRowMeasurementObserver();
      return;
    }
    if (
      this.#observerOwner !== owner ||
      this.#observedBody !== body ||
      !this.observer
    ) {
      this.resetRowMeasurementObserver();
      const observer = new owner.ResizeObserver((entries) => {
        if (
          this.observer !== observer ||
          this.#observerOwner !== owner ||
          this.#observedBody !== body ||
          !this.host.isConnected ||
          this.host.ownerDocument.defaultView !== owner
        )
          return;
        const estimate = this.measurementRowHeight;
        let allRowsUnchanged =
          entries.length > 0 &&
          estimate !== undefined &&
          !this.host.rowDetail;
        for (const entry of entries) {
          const target = entry.target as HTMLElement;
          if (target !== body && !this.#observedRows.has(target)) continue;
          const blockSize = entry.borderBoxSize?.[0]?.blockSize;
          if (blockSize !== undefined && Number.isFinite(blockSize) && blockSize > 0) {
            this.#observedSizes.set(target, blockSize);
            if (allRowsUnchanged) {
              const key = this.#observedRows.get(target);
              if (target === body || key === undefined) {
                allRowsUnchanged = false;
              } else {
                const expected = this.measuredItemHeights.get(key) ?? estimate!;
                if (Math.abs(expected - blockSize) > 0.5) allRowsUnchanged = false;
              }
            }
          } else {
            this.#observedSizes.delete(target);
            allRowsUnchanged = false;
          }
        }
        if (allRowsUnchanged) return;
        let bodyResized = false;
        for (const entry of entries) {
          if (entry.target === body) {
            bodyResized = true;
            break;
          }
        }
        if (bodyResized) this.#resetGeometryCycle();
        this.#syncBodyScrollState(body);
        for (const entry of entries) {
          if (entry.target !== body) continue;
          // ResizeObserver already computed borderBoxSize. Defer only the reads that can force layout.
          const width =
            entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
          if (this.recordMeasuredBodyWidth(width)) {
            this.queueRemeasure();
            return;
          }
        }
        this.scheduleMeasurementSync();
      });
      this.observer = observer;
      this.#observerOwner = owner;
      this.#observedBody = body;
      observer.observe(body, { box: 'border-box' });
    }
    const observer = this.observer;
    if (!observer) return;
    const itemCount = this.model.displayCount;
    if (itemCount === 0 && this.#observedRows.size === 0) return;
    if (this.#isUnvirtualizedPlain) {
      for (const element of this.#observedRows.keys()) {
        observer.unobserve(element);
        this.#observedRows.delete(element);
        this.#observedSizes.delete(element);
      }
      return;
    }
    // Fixed-height virtualized rows have explicit CSS block-size and strict containment; observe
    // only the body plus one sentinel row so CSS/token edits are detected without per-row churn.
    if (this.#isFixedVirtualized) {
      let sentinel: HTMLElement | undefined;
      for (const element of this.#observedRows.keys()) {
        if (!sentinel && element.isConnected && element.hasAttribute('data-virtual-item-key')) {
          sentinel = element;
        } else {
          observer.unobserve(element);
          this.#observedRows.delete(element);
          this.#observedSizes.delete(element);
        }
      }
      if (!sentinel) {
        const firstRow = body.querySelector<HTMLElement>('[data-virtual-item-key]');
        const key = firstRow?.dataset['virtualItemKey'];
        if (firstRow && key) {
          this.#observedRows.set(firstRow, key);
          observer.observe(firstRow, { box: 'border-box' });
        }
      } else {
        const key = sentinel.dataset['virtualItemKey'];
        if (key) this.#observedRows.set(sentinel, key);
      }
      return;
    }
    const current = new Map<HTMLElement, string>();
    this.host.renderRoot
      .querySelectorAll<HTMLElement>(
        '[data-virtual-item-key], [data-virtual-item-detail-for]'
      )
      .forEach((element) => {
        const key =
          element.dataset['virtualItemKey'] ??
          element.dataset['virtualItemDetailFor'];
        if (key) current.set(element, key);
      });
    for (const element of this.#observedRows.keys()) {
      if (!current.has(element)) {
        observer.unobserve(element);
        this.#observedRows.delete(element);
        this.#observedSizes.delete(element);
      }
    }
    for (const [element, key] of current) {
      if (this.#observedRows.get(element) === key) continue;
      const alreadyObserved = this.#observedRows.has(element);
      this.#observedRows.set(element, key);
      if (alreadyObserved) {
        if (!element.hasAttribute('data-fixed-height')) this.#observedSizes.delete(element);
        continue;
      }
      observer.observe(element, { box: 'border-box' });
    }
  }

  #uniformEstimate(): number {
    return finiteRange(
      this.measurementRowHeight ?? this.resolvedRowHeight,
      1,
      1,
      Number.MAX_SAFE_INTEGER,
    );
  }

  #syncDisplayOffsets(items: readonly DisplayItem<Row>[]): void {
    // Offsets are only built from measured heights, and measuring records the row height first.
    const estimate = this.measurementRowHeight!;
    if (!this.measuredItemOffsetsDirty && this.#offsetItems === items &&
        this.#offsetEstimate === estimate) return;
    this.#measuredOffsets.reset(items.map(item => this.measuredItemHeights.get(displayItemKey(item)) ?? estimate), estimate, true);
    this.#offsetItems = items;
    this.#offsetEstimate = estimate;
    this.measuredItemOffsetsDirty = false;
  }

  /** A newly measured block changes logarithmically many sums, independent of collection size. */
  private updateOffsetHeight(key: string, height: number): void {
    if (this.measuredItemOffsetsDirty) return;
    if (this.measuredItemHeights.size === 0 || this.#offsetItems !== this.model.displayItems) {
      this.measuredItemOffsetsDirty = true;
      return;
    }
    const index = this.model.displayIndexes.get(key);
    if (index === undefined) {
      this.measuredItemOffsetsDirty = true;
      return;
    }
    this.#measuredOffsets.set(index, height);
  }

  displayOffset(index: number): number {
    if (this.measuredItemHeights.size === 0) {
      const clamped = finiteInteger(index, 0, 0, this.model.displayCount);
      return Math.min(clamped * this.#uniformEstimate(), Number.MAX_SAFE_INTEGER);
    }
    this.#syncDisplayOffsets(this.model.displayItems);
    return this.#measuredOffsets.offsetOf(index);
  }

  private displayItemHeight(index: number, count: number): number {
    if (index < 0 || index >= count) return 0;
    if (this.measuredItemHeights.size === 0) return this.#uniformEstimate();
    this.#syncDisplayOffsets(this.model.displayItems);
    return this.#measuredOffsets.heightAt(index);
  }

  private displayItemIndexAtOffset(offset: number, count: number): number {
    if (count === 0) return -1;
    if (this.measuredItemHeights.size === 0) {
      const target = finiteRange(offset, 0, 0, Number.MAX_SAFE_INTEGER);
      return Math.min(count - 1, Math.floor(target / this.#uniformEstimate()));
    }
    this.#syncDisplayOffsets(this.model.displayItems);
    return this.#measuredOffsets.indexAt(offset);
  }

  logicalToVisualScrollTop(logicalTop: number, totalHeight: number, viewport: number): number {
    if (totalHeight <= VIRTUAL_MAX_SCROLL_HEIGHT) return logicalTop;
    const maxLogical = Math.max(1, totalHeight - viewport);
    const maxVisual = Math.max(0, VIRTUAL_MAX_SCROLL_HEIGHT - viewport);
    return finiteRange((logicalTop / maxLogical) * maxVisual, 0, 0, maxVisual);
  }

  visualToLogicalScrollTop(visualTop: number, totalHeight: number, viewport: number): number {
    if (totalHeight <= VIRTUAL_MAX_SCROLL_HEIGHT) return visualTop;
    const maxVisual = Math.max(1, VIRTUAL_MAX_SCROLL_HEIGHT - viewport);
    const maxLogical = Math.max(0, totalHeight - viewport);
    return finiteRange((visualTop / maxVisual) * maxLogical, 0, 0, maxLogical);
  }

  visualOffsetForIndex(index: number): number {
    const count = this.model.displayCount;
    const logical = this.displayOffset(index);
    const totalHeight = this.displayOffset(count);
    const viewport = Math.max(this.#uniformEstimate(), this.scroll.height || this.#uniformEstimate() * 10);
    return this.logicalToVisualScrollTop(logical, totalHeight, viewport);
  }

  #captureAnchor(knownScrollTop?: number): DataGridViewportAnchor | undefined {
    const body = this.scroll.body;
    const count = this.model.displayCount;
    if (!body || count === 0) return undefined;
    const visualScrollTop = finiteRange(knownScrollTop ?? body.scrollTop, this.scroll.top, 0);
    const totalHeight = this.displayOffset(count);
    const viewport = Math.max(this.#uniformEstimate(), this.scroll.height || body.clientHeight || this.#uniformEstimate() * 10);
    const scrollTop = this.visualToLogicalScrollTop(visualScrollTop, totalHeight, viewport);
    return this.measurementAnchorAtOffset(scrollTop, count);
  }

  private measurementAnchorAtOffset(
    scrollTop: number,
    count: number,
  ): DataGridViewportAnchor | undefined {
    if (count === 0) return undefined;
    const index = this.displayItemIndexAtOffset(scrollTop, count);
    const item = this.model.displayItemAt(index);
    if (!item) return undefined;
    const offset = Math.max(0, scrollTop - this.displayOffset(index));
    const height = this.displayItemHeight(index, count);
    // If the viewport starts on a tall row's final divider pixel, a shorter estimate could place its
    // old offset past the next item. Anchor that next item at zero.
    if (index + 1 < count && height > 1 && offset >= height - 1) {
      const next = this.model.displayItemAt(index + 1)!;
      return Object.freeze({ itemKey: displayItemKey(next), offset: 0, indexHint: index + 1 });
    }
    return Object.freeze({
      itemKey: displayItemKey(item),
      offset,
      indexHint: index,
    });
  }

  #resolveAnchorIndex(anchor: DataGridViewportAnchor, count: number): number {
    const hint = anchor.indexHint;
    if (hint !== undefined && hint >= 0 && hint < count) {
      const candidate = this.model.displayItemAt(hint);
      if (candidate && displayItemKey(candidate) === anchor.itemKey) return hint;
    }
    return this.model.displayIndexes.get(anchor.itemKey) ?? -1;
  }

  private pendingMeasurementAnchor?: DataGridViewportAnchor;

  /** Whether the body is still where the last correction put it. Until every row above the anchor is
   *  measured, that place can lie in another row, which would make a wrong anchor. */
  #anchorHolds(): boolean {
    const expected = this.#expectedBodyScroll;
    const anchor = this.lastMeasurementAnchor;
    return expected !== undefined && anchor !== undefined && expected.body === this.scroll.body &&
      Math.abs(expected.body.scrollTop - expected.top) <= 0.5 &&
      this.#resolveAnchorIndex(anchor, this.model.displayCount) >= 0;
  }

  private correctMeasurementAnchor(): boolean {
    const anchor = this.pendingMeasurementAnchor;
    const body = this.scroll.body;
    if (!anchor || !body) return false;
    const count = this.model.displayCount;
    const index = this.#resolveAnchorIndex(anchor, count);
    this.pendingMeasurementAnchor = undefined;
    if (index < 0) {
      this.lastMeasurementAnchor = undefined;
      return false;
    }
    const logicalNext = Math.max(0, this.displayOffset(index) + anchor.offset);
    const totalHeight = this.displayOffset(count);
    const viewport = Math.max(this.#uniformEstimate(), this.scroll.height || body.clientHeight || this.#uniformEstimate() * 10);
    const next = this.logicalToVisualScrollTop(logicalNext, totalHeight, viewport);
    this.lastMeasurementAnchor = anchor;
    this.#expectedBodyScroll = Object.freeze({ body, top: next });
    if (Math.abs(body.scrollTop - next) <= 0.5) return false;
    body.scrollTop = next;
    this.#queueMeasuredScrollTop(body);
    return true;
  }

  private measureRenderedItems(fromRender = false): void {
    const previous = this.measuring;
    if (!previous) this.#resetGeometryCycle();
    this.measuring = true;
    try { this.measureCurrentItems(fromRender); }
    finally { this.measuring = previous; }
  }

  private measureCurrentItems(fromRender = false): void {
    const sampleMetrics = !fromRender || this.#lastMetricsChanged || this.measurementRowHeight === undefined;
    const rowHeightChanged = sampleMetrics ? this.#recordRowHeight() : false;
    if (rowHeightChanged) this.#invalidateHeights();
    // recordRowHeight() has ensured measurementRowHeight is populated.
    const estimate = this.measurementRowHeight!;
    const grouped = new Map<string, HTMLElement[]>();
    this.host.renderRoot
      .querySelectorAll<HTMLElement>(
        '[data-virtual-item-key], [data-virtual-item-detail-for]'
      )
      .forEach((element) => {
        const key =
          element.dataset['virtualItemKey'] ??
          element.dataset['virtualItemDetailFor'];
        if (!key) return;
        const entries = grouped.get(key) ?? [];
        entries.push(element);
        grouped.set(key, entries);
      });
    if (grouped.size === 0) {
      if (rowHeightChanged) this.queueRemeasure();
      return;
    }
    const anchor = this.#anchorHolds() ? this.lastMeasurementAnchor : this.#captureAnchor();
    const anchorIndex = anchor ? this.#resolveAnchorIndex(anchor, this.model.displayCount) : -1;
    let changed = false;
    let shiftedAboveAnchor = false;
    for (const [key, elements] of grouped) {
      const previous = this.measuredItemHeights.get(key);
      if (fromRender && !this.#lastMetricsChanged && elements.length === 1) {
        const observed = this.#observedSizes.get(elements[0]!);
        if (observed !== undefined) {
          if (previous !== undefined && Math.abs(observed - previous) <= 0.1) continue;
          if (
            previous === undefined &&
            elements[0]!.hasAttribute('data-fixed-height') &&
            Math.abs(observed - estimate) <= 1
          ) continue;
        }
      }
      let height = 0;
      let measurable = true;
      for (const element of elements) {
        let next: number;
        try {
          next = this.#layoutBorderBoxHeight(element);
        } catch {
          measurable = false;
          break;
        }
        if (!Number.isFinite(next) || next <= 0) {
          measurable = false;
          break;
        }
        height += next;
      }
      if (!measurable || !Number.isFinite(height) || height <= 0) continue;
      // Exclude the one-pixel divider so ordinary rows retain their estimate and wrapping or details
      // can still increase it.
      if (Math.abs(estimate - height) <= 1) {
        if (previous !== undefined) {
          this.measuredItemHeights.delete(key);
          this.updateOffsetHeight(key, estimate);
          changed = true;
          if (anchorIndex >= 0 && (this.model.displayIndexes.get(key) ?? anchorIndex) < anchorIndex) {
            shiftedAboveAnchor = true;
          }
        }
        continue;
      }
      if (previous !== undefined && Math.abs(previous - height) <= 0.1)
        continue;
      this.measuredItemHeights.set(key, height);
      this.updateOffsetHeight(key, height);
      changed = true;
      if (anchorIndex >= 0 && (this.model.displayIndexes.get(key) ?? anchorIndex) < anchorIndex) {
        shiftedAboveAnchor = true;
      }
    }
    if (!changed) {
      if (rowHeightChanged) this.queueRemeasure();
      return;
    }
    if (anchor && shiftedAboveAnchor && this.pendingMeasurementAnchor === undefined)
      this.pendingMeasurementAnchor = anchor;
    this.queueRemeasure();
  }

  /** Returns fractional layout pixels, independent of ancestor transforms and CSS zoom. */
  #layoutBorderBoxHeight(element: HTMLElement): number {
    if (!element.isConnected) return Number.NaN;
    const style = element.ownerDocument.defaultView?.getComputedStyle(element);
    if (!style || style.display === 'none') return Number.NaN;
    const roundedHeight = element.offsetHeight;
    if (roundedHeight <= 0) return Number.NaN;
    const observed = this.#observedSizes.get(element);
    // Integer offset height detects stale measurements before the next ResizeObserver delivery.
    // Otherwise keep fractional precision.
    if (observed !== undefined && Math.abs(observed - roundedHeight) <= 0.5)
      return observed;
    const height = Number.parseFloat(style.height);
    if (style.boxSizing === 'border-box') return height;
    return height +
      Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom) +
      Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth);
  }

  /** Returns the measured vertical correction within the body's own viewport. */
  private renderedRowAlignmentDelta(
    target: HTMLElement,
    body: HTMLElement,
    alignment: 'start' | 'center' | 'end' | 'nearest'
  ): number {
    let targetTop: number;
    let targetBottom: number;
    const style = target.ownerDocument.defaultView?.getComputedStyle(target);
    const visuallyTransformed = style && (
      style.position === 'sticky' ||
      style.transform !== 'none' ||
      (style.translate && style.translate !== 'none') ||
      (style.scale && style.scale !== 'none') ||
      (style.rotate && style.rotate !== 'none') ||
      (style.zoom && style.zoom !== '1' && style.zoom !== 'normal')
    );
    if (target.offsetParent === body && !visuallyTransformed) {
      // Direct children of the positioned body keep layout-pixel offsets under ancestor transforms and
      // zoom.
      targetTop = target.offsetTop - body.scrollTop;
      targetBottom = targetTop + target.offsetHeight;
    } else {
      const targetRect = target.getBoundingClientRect();
      const bodyRect = body.getBoundingClientRect();
      const bodyLayoutHeight = this.#layoutBorderBoxHeight(body);
      const scaleY = finiteRange(bodyRect.height / bodyLayoutHeight || 1, 1, Number.EPSILON);
      targetTop = (targetRect.top - bodyRect.top) / scaleY - body.clientTop;
      targetBottom = (targetRect.bottom - bodyRect.top) / scaleY - body.clientTop;
    }
    const viewportBottom = body.clientHeight;
    if (alignment === 'center')
      return (targetTop + targetBottom - viewportBottom) / 2;
    if (alignment === 'end') return targetBottom - viewportBottom;
    if (alignment === 'start') return targetTop;
    const outsideTop = targetTop < 0;
    const outsideBottom = targetBottom > viewportBottom;
    // Native nearest does not move a row already inside, or one spanning both viewport edges.
    if (outsideTop === outsideBottom) return 0;
    const oversized = targetBottom - targetTop > body.clientHeight;
    if (outsideTop)
      return oversized ? targetBottom - viewportBottom : targetTop;
    return oversized ? targetTop : targetBottom - viewportBottom;
  }

  /** Corrects the painted start edge after CSSOM snaps a rendered row's scroll offset. */
  private renderedStartPrecisionDelta(target: HTMLElement, body: HTMLElement): number {
    const bodyRect = body.getBoundingClientRect();
    const layoutHeight = this.#layoutBorderBoxHeight(body);
    const scaleY = bodyRect.height / layoutHeight;
    if (!Number.isFinite(scaleY) || scaleY <= 0) return 0;
    const style = body.ownerDocument.defaultView?.getComputedStyle(body);
    // An unreadable border width propagates NaN, suppressing the correction below.
    const borderTop = Number.parseFloat(style?.borderTopWidth ?? '');
    const visualError = target.getBoundingClientRect().top -
      (bodyRect.top + borderTop * scaleY);
    return Math.abs(visualError) > 1 ? visualError / scaleY : 0;
  }

  /** Replays a virtual scroll command only after its target's measured offsets are stable. */
  private alignPendingVirtualScroll(): void {
    const pending = this.pendingVirtualScroll;
    if (
      !pending ||
      this.measurementUpdateQueued ||
      this.#scrollSyncQueued ||
      this.pendingMeasurementAnchor !== undefined
    )
      return;
    const index = this.#resolveAnchorIndex(
      { itemKey: pending.itemKey, offset: 0, indexHint: pending.indexHint },
      this.model.displayCount,
    );
    if (index < 0) {
      this.pendingVirtualScroll = undefined;
      return;
    }
    const target = [...this.host.renderRoot.querySelectorAll<HTMLElement>(
      '[part~="row"][data-virtual-item-key]'
    )].find((element) => element.dataset['virtualItemKey'] === pending.itemKey);
    const body = this.scroll.body;
    if (!body) return;
    if (!target) {
      this.#moveToPendingRow(pending, index, body);
      return;
    }
    const layoutDelta = this.renderedRowAlignmentDelta(target, body, pending.align);
    const precisionDelta = pending.align === 'start'
      ? this.renderedStartPrecisionDelta(target, body)
      : 0;
    // Engines round fractional scroll offsets differently. Half a layout pixel reaches the nearest
    // integer. A full pixel can exceed visible tolerance under CSS zoom.
    if (Math.abs(layoutDelta) <= 0.5 && precisionDelta === 0) {
      this.pendingVirtualScroll = undefined;
      return;
    }
    const alignmentDelta = Math.abs(layoutDelta) > 0.5 ? layoutDelta : precisionDelta;
    const previousTop = body.scrollTop;
    const nextTop = finiteRange(
      previousTop + alignmentDelta,
      previousTop,
      0,
      Math.max(0, body.scrollHeight - body.clientHeight)
    );
    body.scrollTo({ top: nextTop });
    if (precisionDelta !== 0) {
      const remaining = this.renderedStartPrecisionDelta(target, body);
      if (Math.abs(remaining) >= Math.abs(precisionDelta)) {
        body.scrollTo({ top: previousTop });
        this.pendingVirtualScroll = undefined;
      }
    }
    // Alignment may change the virtual window. Keep the command until commit because swapping overscan
    // rows for estimated spacers shifts the target.
    if (body.scrollTop === previousTop) this.pendingVirtualScroll = undefined;
    else {
      this.#expectedBodyScroll = Object.freeze({ body, top: body.scrollTop });
      this.queueRemeasure();
    }
    this.#queueScrollSync();
  }

  measuring = false;
  #resetGeometryCycle(): void {
    this.#cycleRowHeight = undefined;
    this.#cycleMaxHeight = undefined;
    this.columnEstimate = undefined;
    this.#fontSignature = undefined;
  }
  #cycleRowHeight?: number;
  #cycleMaxHeight?: string;
  columnEstimate?: number;
  #fontSignature?: string;

  private get resolvedRowHeight(): number {
    if (this.measuring && this.#cycleRowHeight !== undefined) return this.#cycleRowHeight;
    const raw = this.computedToken(
      '--row-height',
      '--_lr-data-grid-row-height'
    );
    const targetFloor = resolveCssTokenLength(this.computedToken('--_lr-density-target-min'), { host: this.host }) ?? 0;
    return this.#cycleRowHeight = finiteRange(resolveCssTokenLength(raw, { host: this.host }) ?? 56, 56, Math.max(24, targetFloor));
  }

  #resolvedMaxHeight(): string {
    if (this.#cycleMaxHeight !== undefined) return this.#cycleMaxHeight;
    const value = this.computedToken('--max-height', '--_lr-data-grid-max-height');
    this.#cycleMaxHeight = value;
    return value;
  }

  /** Counts expanded detail rows before each display position, once per projection/expansion. */
  detailRowOffsets(items: readonly DisplayItem<Row>[]): readonly number[] {
    return this.model.memoize('detailRowOffsets', [items, this.host.expandedKeys, this.host.rowDetail], () => {
      const offsets = [0];
      for (const item of items) {
        offsets.push(offsets[offsets.length - 1]! +
          (item.kind === 'row' && arrayHasKey(this.host.expandedKeys, item.key) ? 1 : 0));
      }
      return offsets;
    });
  }

  #hasUniformColumnCells(): boolean {
    return this.model.memoize('isFixedRowHeight', [this.model.visibleColumns], () =>
      !this.model.visibleColumns.some(({ column }) => column.formatter !== undefined)
    );
  }

  /** Whether virtualization is disabled (`--max-height: none`) with plain rows that need no
   *  height cache, row observers, or viewport-height re-renders. */
  get #isUnvirtualizedPlain(): boolean {
    return (
      this.#resolvedMaxHeight() === 'none' &&
      !this.host.rowDetail &&
      this.#hasUniformColumnCells()
    );
  }

  /** Whether every non-editing row shares the uniform fixed row height with no detail panels or cell formatters. */
  get isFixedRowHeight(): boolean {
    const measured = this.measuredItemHeights;
    if (
      this.host.rowDetail ||
      measured.size > 1 ||
      (measured.size === 1 && (this.#editKey === null || !measured.has(this.#editKey)))
    ) {
      return false;
    }
    return this.#hasUniformColumnCells();
  }

  /** Virtual row index bounds without slicing a new array or eagerly allocating display items. */
  virtualRange(): FastPoolViewportRange<Row> {
    const count = this.model.displayCount;
    const displayVersion = this.model.displayVersion;
    const itemAt = (index: number) => this.model.displayItemAt(index);
    const disable =
      count < VIRTUALIZATION_THRESHOLD ||
      this.#resolvedMaxHeight() === 'none';
    if (disable) {
      return {
        displayVersion,
        count,
        itemAt,
        start: 0,
        end: count,
        virtualized: false,
        totalHeight: 0,
        sizerHeight: 0,
        renderOffset: 0,
      };
    }
    const height = this.measurementRowHeight ?? this.resolvedRowHeight;
    const viewport = Math.max(height, this.scroll.height || height * 10);
    const totalHeight = this.displayOffset(count);
    const sizerHeight = Math.min(totalHeight, VIRTUAL_MAX_SCROLL_HEIGHT);
    const visualScrollTop = totalHeight > VIRTUAL_MAX_SCROLL_HEIGHT
      ? finiteRange(this.scroll.top, 0, 0, Math.max(0, sizerHeight - viewport))
      : this.scroll.top;
    const logicalScrollTop = this.visualToLogicalScrollTop(visualScrollTop, totalHeight, viewport);
    const renderOffset = logicalScrollTop - visualScrollTop;
    const firstVisible = this.displayItemIndexAtOffset(logicalScrollTop, count);
    const lastVisible = this.displayItemIndexAtOffset(
      logicalScrollTop + viewport,
      count,
    );
    const start = Math.max(0, firstVisible - VIRTUAL_OVERSCAN);
    const end = Math.min(count, lastVisible + VIRTUAL_OVERSCAN + 1);
    return {
      displayVersion,
      count,
      itemAt,
      start,
      end,
      virtualized: true,
      totalHeight,
      sizerHeight,
      renderOffset,
    };
  }

  /** Reads the authoritative body position after native scrolling or a layout-driven clamp. */
  #syncBodyScrollState(source: unknown = this.scroll.body, allowFastPath = false): void {
    const target = source as
      | (Element & {
          scrollTop?: unknown;
          scrollLeft?: unknown;
          scrollWidth?: unknown;
          clientHeight?: unknown;
          clientWidth?: unknown;
        })
      | null;
    if (
      !isElementValue(target) ||
      typeof target.scrollTop !== 'number' ||
      typeof target.clientHeight !== 'number' ||
      typeof target.scrollLeft !== 'number'
    )
      return;
    const nextTop = finiteRange(target.scrollTop, this.scroll.top, 0);
    const nextHeight = finiteRange(target.clientHeight, this.scroll.height, 0);
    const rawScroll = target.scrollLeft;
    let nextInline = 0;
    if (rawScroll !== 0) {
      const inlineExtent =
        typeof target.scrollWidth === 'number' &&
        typeof target.clientWidth === 'number' &&
        Number.isFinite(target.scrollWidth) &&
        Number.isFinite(target.clientWidth)
          ? Math.max(0, target.scrollWidth - target.clientWidth)
          : Number.MAX_SAFE_INTEGER;
      nextInline = finiteRange(
        this.services.effectiveDirection === 'rtl' ? -rawScroll : rawScroll,
        0,
        0,
        inlineExtent,
      );
    }

    const previousTop = this.scroll.top;
    const previousHeight = this.scroll.height;
    const previousInline = this.scroll.inlineOffset;
    const topChanged = nextTop !== previousTop;
    const heightChanged = nextHeight !== previousHeight;
    const inlineChanged = nextInline !== previousInline;

    if (allowFastPath) {
      if (heightChanged) this.scroll.setSilent('viewportHeight', nextHeight);
      if (topChanged || heightChanged) {
        this.scroll.setSilent('bodyScrollTop', nextTop);
        if (!this.onFastScroll?.()) {
          if (topChanged) this.scroll.notifyScroll('bodyScrollTop', previousTop);
          if (heightChanged) this.scroll.notifyScroll('viewportHeight', previousHeight);
        }
      }
      if (inlineChanged) {
        this.scroll.setSilent('bodyScrollInlineOffset', nextInline);
        if (!this.onInlineScroll?.()) {
          this.scroll.notifyScroll('bodyScrollInlineOffset', previousInline);
        }
      }
      return;
    }

    this.scroll.top = nextTop;
    if (this.#isUnvirtualizedPlain) {
      this.scroll.setSilent('viewportHeight', nextHeight);
    } else {
      this.scroll.height = nextHeight;
    }
    this.scroll.inlineOffset = nextInline;
  }

  readonly onBodyScroll = (event: Event): void => {
    // Layout correction can synchronously dispatch scroll before the target is recorded.
    if (this.measuring) {
      this.#queueScrollSync();
      return;
    }
    const body = event.currentTarget;
    this.#syncBodyScrollState(body, true);
    const expected = this.#expectedBodyScroll;
    const expectedScroll = expected && expected.body === body &&
      Math.abs(this.scroll.top - expected.top) <= 1;
    this.#expectedBodyScroll = undefined;
    if (!expectedScroll) {
      // A native scroll after an estimated jump supersedes pending anchors and deferred targets.
      this.pendingMeasurementAnchor = undefined;
      this.pendingVirtualScroll = undefined;
      this.#jump.cancel();
    }
    this.lastMeasurementAnchor = this.#captureAnchor(this.scroll.top);
    if (expectedScroll) this.#finishJump();
  };

  resume(): void {
    this.#resetGeometryCycle();
    this.syncMeasuredBodyWidth();
    this.#syncBodyScrollState();
    this.syncRowMeasurementObserver();
    this.correctMeasurementAnchor();
    if ((this.model.displayCount > 0 || this.measuredItemHeights.size > 0) && !this.#isUnvirtualizedPlain) {
      this.measureRenderedItems();
    }
  }

  detach(): void {
    this.#expectedBodyScroll = undefined;
    this.#resetGeometryCycle();
    this.measuredBodyWidth = undefined;
    this.#measuredOffsets.reset([]);
    this.#offsetItems = undefined;
    this.#measuredDisplayVersion = undefined;
    this.#editKey = null;
    this.resetRowMeasurementObserver();
  }

  finishRender(): void {
    const itemCount = this.model.displayCount;
    const hasItems = itemCount > 0;
    const fixedVirtualized =
      hasItems &&
      this.#isFixedVirtualized &&
      this.measurementRowHeight !== undefined &&
      !this.host.rowDetail;
    const needsSync =
      (!fixedVirtualized && this.#lastMetricsChanged) ||
      this.pendingVirtualScroll !== undefined ||
      this.pendingMeasurementAnchor !== undefined ||
      (hasItems && this.scroll.height === 0);
    if (needsSync) this.#queueScrollSync();
    const skipMeasure = fixedVirtualized || this.#isUnvirtualizedPlain;
    this.syncRowMeasurementObserver();
    // Discarded heights are measured again first: from estimates the anchor would move the body, and
    // rows that kept their size report no change that could correct it later.
    const measuredBeforeAnchor =
      !skipMeasure && this.#heightsInvalidated && this.pendingMeasurementAnchor !== undefined && hasItems;
    if (measuredBeforeAnchor) this.measureRenderedItems(true);
    const adjustedAnchor = this.correctMeasurementAnchor();
    const hadFontRendered = this.#fontRendered;
    if (!hadFontRendered && hasItems) {
      this.#fontSignature = undefined;
      this.#measuredFont = this.currentFont();
      this.#fontRendered = true;
    }
    const invalidated = this.#heightsInvalidated;
    this.#heightsInvalidated = false;
    if (!skipMeasure && !measuredBeforeAnchor && !adjustedAnchor && (hasItems || this.measuredItemHeights.size > 0)) {
      const pureUniformScroll =
        !this.#lastMetricsChanged &&
        !invalidated &&
        hadFontRendered &&
        this.measuredItemHeights.size === 0 &&
        !this.host.rowDetail &&
        this.pendingVirtualScroll === undefined &&
        this.pendingMeasurementAnchor === undefined &&
        this.observer !== undefined;
      if (!pureUniformScroll) {
        this.measureRenderedItems(true);
      }
    }
    this.alignPendingVirtualScroll();
    this.measuring = false;
  }

  beginRender(resetMetrics = false): void {
    if (resetMetrics || !this.#fontRendered) this.#resetGeometryCycle();
    this.measuring = true;
  }
}
