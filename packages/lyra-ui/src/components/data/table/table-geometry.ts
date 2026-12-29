import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import { TABLE_SCROLL_OVERFLOW_TOLERANCE_PX, HEADER_CELL_SELECTOR, stickyDirection, type TableScrollMode } from './table-support.js';
import type { TableSurface } from './table-view.js';
import type { TableNavigation } from './table-navigation.js';

/** Measured column widths and priority decisions retained between layout passes. */
export class TableGeometry<T> {
  constructor(
    private readonly host: TableSurface<T> & {
      readonly withoutHeaderRow: boolean;
      readonly priorityColumnsVisible: boolean;
      readonly scrollMode: TableScrollMode;
      hasHiddenPriorityColumns: boolean;
    },
    private readonly navigation: Pick<TableNavigation<T>, 'activeColKey' | 'visibleHeaders' | 'rehomeColumn'>,
    private readonly setToggleAvailable: (available: boolean) => void,
  ) {}

  /** Hidden headers report zero width. Cache each visible tier's summed border boxes on overflow
   * and keep them across reconnects until the next trustworthy measurement. */
  readonly #tierWidths = new Map<'low' | 'medium', number>();

  /** A full-width table stretches visible cells into the space hidden tiers leave behind. Only
   * overflow gives an unstretched measurement of the always-visible columns, including structural
   * cells. The first hide always follows such a measurement. */
  #alwaysVisibleWidth: number | undefined;

  /** Under fixed layout the widths are allocation shares and can sum to a false fit immediately
   * after hiding. Require growth beyond the allocation that failed to prevent a microtask loop.
   * The border box stays stable when a scrollbar appears. */
  readonly #hiddenAt = new Map<'low' | 'medium', number>();
  /** If revealing a tier shrinks the allocation (scrollbar or shrink-to-fit ancestor) and it
   * must hide again, remember the larger failed allocation until the container grows. */
  readonly #revealedAt = new Map<'low' | 'medium', number>();

  /** Allow one pixel for CSSOM rounding and clear the overflow marker in self mode. */
  syncAutoScrollMode(writes: (() => void)[]): void {
    const base = this.host.renderRoot.querySelector<HTMLElement>('[part="base"]');
    if (!base) return;
    const overflows =
      (this.host.scrollMode === 'auto' || this.host.scrollMode === 'page') &&
      base.scrollWidth - base.clientWidth > TABLE_SCROLL_OVERFLOW_TOLERANCE_PX;
    const apply = () => base.toggleAttribute('data-scroll-overflow', overflows);
    writes.push(apply);
  }

  /** A priority tier can span multiple columns that hide and reveal together. */
  #priorityTierHeaders(tier: 'low' | 'medium'): HTMLElement[] {
    return this.columnMeasureCells(`[data-priority="${tier}"]`);
  }

  /** The cells that measure each column: the header strip's, or -- while `without-header-row`
   *  omits it -- the first rendered body row's, which share the same column boxes. */
  columnMeasureCells(qualifier = ''): HTMLElement[] {
    if (!this.host.withoutHeaderRow) {
      return [...this.host.renderRoot.querySelectorAll<HTMLElement>(`${HEADER_CELL_SELECTOR}${qualifier}`)];
    }
    const row = this.host.renderRoot.querySelector('tbody > tr:has(> [data-col-key])');
    return [...(row?.querySelectorAll<HTMLElement>(`:scope > [data-col-key]${qualifier}`) ?? [])];
  }

  /** Re-measure new columns from a fully visible grid. */
  prioritiesStale = false;

  #clearMeasurements(): void {
    this.#tierWidths.clear();
    this.#alwaysVisibleWidth = undefined;
    this.#hiddenAt.clear();
    this.#revealedAt.clear();
  }

  resetPriorities(): void {
    this.prioritiesStale = false;
    this.#clearMeasurements();
    const base = this.host.renderRoot.querySelector<HTMLElement>('[part="base"]');
    base?.removeAttribute('data-hide-priority-low');
    base?.removeAttribute('data-hide-priority-medium');
  }

  /** Reconstruct the fully visible width and hide low priority columns first, then medium if
   * needed. Use the same overflow threshold as scrolling and retain the toggle while forced open.
   * Queue attribute writes until all measurements are complete. */
  measurePriorities(writes: (() => void)[], stacked: boolean): void {
    // A stacked card shows every field, so nothing is priority-hidden while stacked.
    const hasLowColumn = !stacked && this.host.columns.some((col) => col.priority === 'low');
    const hasMediumColumn = !stacked && this.host.columns.some((col) => col.priority === 'medium');
    const base = this.host.renderRoot.querySelector<HTMLElement>('[part="base"]');

    if (!hasLowColumn && !hasMediumColumn) {
      this.#clearMeasurements();
      const visible = this.navigation.activeColKey === null ? [] : this.navigation.visibleHeaders();
      const apply = () => {
        if (base?.hasAttribute('data-hide-priority-low')) base.removeAttribute('data-hide-priority-low');
        if (base?.hasAttribute('data-hide-priority-medium')) base.removeAttribute('data-hide-priority-medium');
        this.navigation.rehomeColumn(visible);
      };
      writes.push(apply);
      this.setToggleAvailable(false);
      if (this.host.hasHiddenPriorityColumns) this.host.hasHiddenPriorityColumns = false;
      return;
    }

    // Keep the previous decision while a hidden or unlaid-out table reports zero width.
    if (!base || base.clientWidth <= 0) {
      this.navigation.rehomeColumn();
      return;
    }

    const genuineOverflow = base.scrollWidth - base.clientWidth > TABLE_SCROLL_OVERFLOW_TOLERANCE_PX;
    // Keep fractional column widths until the sum is in the same units as scrollWidth.
    const { size, scale } = genuineOverflow ? layoutAxisExtent(base, 'width') : { size: base.offsetWidth, scale: 1 };
    const layoutWidth = (headers: HTMLElement[]) =>
      headers.reduce((sum, header) => sum + header.getBoundingClientRect().width, 0) / scale;

    const lowHeaders = hasLowColumn ? this.#priorityTierHeaders('low') : [];
    const mediumHeaders = hasMediumColumn ? this.#priorityTierHeaders('medium') : [];
    const refreshNaturalWidth = (tier: 'low' | 'medium', headers: HTMLElement[]): boolean => {
      if (headers.length === 0) return false;
      const currentlyHidden = headers.every((header) => header.offsetParent === null);
      if (!currentlyHidden && genuineOverflow) {
        const width = layoutWidth(headers);
        if (width > 0) this.#tierWidths.set(tier, width);
      }
      return currentlyHidden;
    };
    const lowActuallyHidden = refreshNaturalWidth('low', lowHeaders);
    const mediumActuallyHidden = refreshNaturalWidth('medium', mediumHeaders);

    if (genuineOverflow) {
      // Include structural columns without data-col-key. Omitting their width can cause repeated
      // hide/reveal cycles.
      const alwaysHeaders = [...(this.host.withoutHeaderRow
        ? this.host.renderRoot.querySelector('tbody > tr:has(> [data-col-key])')?.querySelectorAll<HTMLElement>(':scope > *') ?? []
        : this.host.renderRoot.querySelectorAll<HTMLElement>('[part="head"] > tr > th'))].filter(
        (header) => !header.hasAttribute('data-priority')
      );
      const alwaysWidth = layoutWidth(alwaysHeaders);
      if (alwaysWidth > 0) this.#alwaysVisibleWidth = alwaysWidth;
    }

    const lowNaturalWidth = this.#tierWidths.get('low') ?? 0;
    const mediumNaturalWidth = this.#tierWidths.get('medium') ?? 0;
    const anyTierHidden = lowActuallyHidden || mediumActuallyHidden;
    const fullWidth = anyTierHidden
      ? (this.#alwaysVisibleWidth ?? 0) + lowNaturalWidth + mediumNaturalWidth
      : base.scrollWidth;
    const overflowAtFull = fullWidth - base.clientWidth;

    const measuredLow = hasLowColumn && overflowAtFull > TABLE_SCROLL_OVERFLOW_TOLERANCE_PX;
    const overflowAfterLow = measuredLow ? overflowAtFull - lowNaturalWidth : overflowAtFull;
    const measuredMedium = hasMediumColumn && overflowAfterLow > TABLE_SCROLL_OVERFLOW_TOLERANCE_PX;

    // Resolve medium first because holding it hidden must keep low hidden too.
    const allocation = Math.round(size);
    const needsMedium = this.#settlePriorityTier(base, 'medium', measuredMedium, mediumActuallyHidden, allocation, writes);
    const needsLow = this.#settlePriorityTier(
      base,
      'low',
      hasLowColumn && (measuredLow || needsMedium),
      lowActuallyHidden,
      allocation,
      writes
    );
    if (this.navigation.activeColKey !== null) {
      const visible = this.navigation.visibleHeaders().filter(header => this.host.priorityColumnsVisible ||
        !(header.dataset['priority'] === 'low' && needsLow) &&
        !(header.dataset['priority'] === 'medium' && needsMedium));
      const apply = () => this.navigation.rehomeColumn(visible);
      writes.push(apply);
    }

    // data-force-visible suppresses both hide rules while preserving the measured need for a toggle.
    const toggleAvailable = needsLow || needsMedium;
    const anyPriorityHidden = toggleAvailable && !this.host.priorityColumnsVisible;
    this.setToggleAvailable(toggleAvailable);
    if (this.host.hasHiddenPriorityColumns !== anyPriorityHidden) {
      this.host.hasHiddenPriorityColumns = anyPriorityHidden;
    }
  }

  /** Keep a hidden tier hidden until it has more room. A forced-visible tier measures live. */
  #settlePriorityTier(
    base: HTMLElement,
    tier: 'low' | 'medium',
    measured: boolean,
    actuallyHidden: boolean,
    allocation: number,
    writes: (() => void)[]
  ): boolean {
    const attribute = tier === 'low' ? 'data-hide-priority-low' : 'data-hide-priority-medium';
    const wasMarked = base.hasAttribute(attribute);
    const revealedAt = this.#revealedAt.get(tier);
    this.#revealedAt.delete(tier);
    const hiddenAt = this.#hiddenAt.get(tier);
    const held =
      actuallyHidden && hiddenAt !== undefined && allocation <= hiddenAt + TABLE_SCROLL_OVERFLOW_TOLERANCE_PX;
    const hide = measured || held;
    if (hide) {
      if (!wasMarked || hiddenAt === undefined) {
        this.#hiddenAt.set(tier, Math.max(allocation, revealedAt ?? allocation));
      }
    } else {
      this.#hiddenAt.delete(tier);
      if (wasMarked && actuallyHidden) this.#revealedAt.set(tier, allocation);
    }
    const apply = () => {
      if (base.hasAttribute(attribute) !== hide) base.toggleAttribute(attribute, hide);
    };
    writes.push(apply);
    return hide;
  }

  #resizeObserver?: ResizeObserver;
  observedBase?: Element;
  #observedTable?: Element;
  readonly observedHeaders = new Set<Element>();

  connectObserver(onResize: () => void): void {
    const owner = this.host.ownerDocument.defaultView;
    const ResizeObserverCtor = owner?.ResizeObserver;
    let observer: ResizeObserver | undefined;
    if (ResizeObserverCtor) {
      observer = new ResizeObserverCtor(() => {
        if (!this.host.isConnected || this.host.ownerDocument.defaultView !== owner || this.#resizeObserver !== observer) {
          return;
        }
        onResize();
      });
    }
    this.#resizeObserver = observer;
    const base = this.host.renderRoot?.querySelector('[part="base"]');
    if (base) this.syncObservedTargets(true);
  }

  disconnectObserver(): void {
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = undefined;
    this.observedBase = undefined;
    this.#observedTable = undefined;
    this.observedHeaders.clear();
  }

  syncObservedTargets(includeHeaders: boolean): void {
    const base = this.host.renderRoot.querySelector('[part="base"]') ?? undefined;
    if (this.observedBase !== base) {
      if (this.observedBase) this.#resizeObserver?.unobserve(this.observedBase);
      if (base) this.#resizeObserver?.observe(base);
      this.observedBase = base;
    }
    const table = this.host.renderRoot.querySelector('[part="table"]') ?? undefined;
    if (this.#observedTable !== table) {
      if (this.#observedTable) this.#resizeObserver?.unobserve(this.#observedTable);
      if (table) this.#resizeObserver?.observe(table);
      this.#observedTable = table;
    }
    if (!includeHeaders) return;
    const headers = new Set<Element>(
      this.host.columns.some((column) => column.sticky || column.resizable) ? this.columnMeasureCells() : []
    );
    for (const header of this.observedHeaders) {
      if (!headers.has(header)) {
        this.#resizeObserver?.unobserve(header);
        this.observedHeaders.delete(header);
      }
    }
    for (const header of headers) {
      if (!this.observedHeaders.has(header)) {
        this.observedHeaders.add(header);
        this.#resizeObserver?.observe(header);
      }
    }
  }

  applyStickyOffsets(writes: (() => void)[]): void {
    if (!this.host.columns.some((column) => column.sticky)) return;
    const offsets = this.stickyOffsets();
    const cells = this.host.renderRoot.querySelectorAll<HTMLElement>('th[data-col-key], td[data-col-key]');
    const apply = () => cells.forEach((el) => {
      const key = el.dataset['colKey'];
      if (key !== undefined && offsets.has(key)) {
        el.style.setProperty('--lr-table-sticky-offset', `${offsets.get(key)}px`);
      }
    });
    writes.push(apply);
  }

  /** Stack sticky columns from each inline edge using actual rendered widths. */
  stickyOffsets(): Map<string, number> {
    const offsets = new Map<string, number>();
    // Index the first header per key in one query to avoid quadratic lookups.
    const headerWidths = new Map<string, number>();
    for (const el of this.columnMeasureCells()) {
      const key = el.dataset['colKey'];
      if (key !== undefined && !headerWidths.has(key)) headerWidths.set(key, el.offsetWidth);
    }
    const headerWidth = (key: string): number => headerWidths.get(key) ?? 0;
    // Walk inward from opposite edges. Each sticky column belongs to exactly one pass.
    let runningStart = 0;
    for (const col of this.host.columns) {
      if (stickyDirection(col.sticky) !== 'start') continue;
      offsets.set(col.key, runningStart);
      runningStart += headerWidth(col.key);
    }
    let runningEnd = 0;
    for (let i = this.host.columns.length - 1; i >= 0; i--) {
      const col = this.host.columns[i]!;
      if (stickyDirection(col.sticky) !== 'end') continue;
      offsets.set(col.key, runningEnd);
      runningEnd += headerWidth(col.key);
    }
    return offsets;
  }
}
