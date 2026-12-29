import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import {
  blankNumberConverter,
  declaredDefaultConverter,
  literalSetConverter,
  repairReflectedAttribute,
} from '../../../internal/converters.js';
import { resolveCssLength } from '../../../internal/css-length.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { finiteRange } from '../../../internal/numbers.js';
import { OwnedResizeObserver, readInlineSize } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { styleMap, type StyleInfo } from '../../../internal/style-map.js';
import {
  DEFAULT_MASONRY_MIN_COLUMN_WIDTH,
  computeMasonryLayout,
  normalizeMasonryColumns,
  resolveMasonryColumnCount,
  resolveMasonryColumnWidth,
  type LyraMasonryColumns,
  type LyraMasonryItemPlacement,
  type LyraMasonryLayoutInput,
  type LyraMasonryLayoutResult,
  type LyraMasonryPacking,
} from './masonry-layout.js';
import { styles } from './masonry.styles.js';

export {
  computeMasonryLayout,
  DEFAULT_MASONRY_MIN_COLUMN_WIDTH,
  MAX_MASONRY_COLUMNS,
  MIN_MASONRY_COLUMNS,
  normalizeMasonryColumns,
  normalizeMasonryPacking,
  resolveMasonryColumnCount,
  resolveMasonryColumnWidth,
} from './masonry-layout.js';

export type {
  LyraMasonryColumns,
  LyraMasonryItemPlacement,
  LyraMasonryLayoutInput,
  LyraMasonryLayoutResult,
  LyraMasonryPacking,
};

/** @deprecated Use `LyraMasonryColumns`. */
export type MasonryColumns = LyraMasonryColumns;
export type {
  /** @deprecated Use `LyraMasonryItemPlacement`. */
  LyraMasonryItemPlacement as MasonryItemPlacement,
  /** @deprecated Use `LyraMasonryLayoutInput`. */
  LyraMasonryLayoutInput as MasonryLayoutInput,
  /** @deprecated Use `LyraMasonryLayoutResult`. */
  LyraMasonryLayoutResult as MasonryLayoutResult,
};
/** @deprecated Use `LyraMasonryPacking`. */
export type MasonryPacking = LyraMasonryPacking;

const DEFAULT_GAP = 'var(--lr-space-m)';
const PACKING = literalSetConverter<LyraMasonryPacking>(['balanced', 'sequential'], 'balanced');
const GAP_CONVERTER = declaredDefaultConverter(DEFAULT_GAP);
const COLUMNS_CONVERTER = Object.freeze({
  fromAttribute: (value: string | null): LyraMasonryColumns => normalizeMasonryColumns(value),
  toAttribute: (value: LyraMasonryColumns): string => String(normalizeMasonryColumns(value)),
});

const MANAGED_ITEM_PROPERTIES = [
  'position',
  'inset-block-start',
  'inset-inline-start',
  'inline-size',
  'box-sizing',
  'transform',
] as const;

type ManagedItemProperty = (typeof MANAGED_ITEM_PROPERTIES)[number];

interface ManagedItemRecord {
  ownership: MasonryItemOwnership;
  positioned: boolean;
  lastWidth: number;
  lastHeight: number;
  lastTransform: string;
}

interface MasonryItemOwnership {
  readonly hadStyleAttribute: boolean;
  readonly saved: ReadonlyArray<readonly [ManagedItemProperty, string, string]>;
  owner: LyraMasonry | null;
}

/** Tracks each item's pre-masonry baseline styles and current owner across reparenting. */
const itemOwnership = new WeakMap<HTMLElement, MasonryItemOwnership>();

const LIVE_LENGTH_UNIT = /\d(?:[sdl]?v(?:[whib]|min|max)|cq(?:[whib]|min|max))\b/i;

/** Payload emitted with `lr-layout` whenever column count, visible item count, or total height changes. */
export interface LyraMasonryLayoutDetail {
  readonly columns: number;
  readonly itemCount: number;
  readonly height: number;
}

export interface LyraMasonryEventMap {
  'lr-layout': CustomEvent<LyraMasonryLayoutDetail>;
}

/** Reads a finite, non-negative border-box block size from a ResizeObserver entry. */
function readBorderBlockSize(entry: ResizeObserverEntry): number | undefined {
  try {
    const size = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect?.height;
    return typeof size === 'number' && Number.isFinite(size) && size >= 0 ? size : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `<lr-masonry>` — a responsive variable-height masonry/waterfall layout container.
 *
 * Slotted children in the default slot are arranged into responsive columns using either
 * shortest-column-first (`packing="balanced"`, default) or round-robin (`packing="sequential"`)
 * placement. Measurements and writes are coalesced into a single animation-frame pass to avoid
 * layout thrashing, column order mirrors automatically under RTL, and SSR/pre-hydration markup
 * renders as a non-overlapping CSS Grid fallback until client measurement completes.
 *
 * @customElement lr-masonry
 * @slot - Variable-height items laid out in masonry columns.
 * @event lr-layout - `detail: { columns: number; itemCount: number; height: number }` — Fired
 *   when the computed column count, visible item count, or total layout height changes.
 * @csspart base - The masonry layout container wrapping the default slot.
 * @cssprop [--lr-masonry-gap=var(--lr-space-m)] - Space between columns and rows; overridden by
 *   `--lr-masonry-column-gap` or `--lr-masonry-row-gap` on the corresponding axis.
 * @cssprop [--lr-masonry-column-gap=var(--lr-masonry-gap, var(--lr-space-m))] - Horizontal gap
 *   between masonry columns.
 * @cssprop [--lr-masonry-row-gap=var(--lr-masonry-gap, var(--lr-space-m))] - Vertical gap between
 *   stacked items within the same column.
 * @cssprop [--lr-masonry-min-column-width=var(--lr-size-15rem)] - Minimum column width when
 *   `columns` is `'auto'` (overrides the `min-column-width` property fallback).
 * @cssprop [--lr-masonry-transition-duration=var(--lr-duration-base)] - Reflow transform
 *   transition duration under `prefers-reduced-motion: no-preference`.
 * @status experimental
 * @since 38.3.0
 */
export class LyraMasonry extends LyraElement<LyraMasonryEventMap> {
  static override styles = [LyraElement.styles, styles];

  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part="base"]') ?? null,
  );

  private _columns: LyraMasonryColumns = 'auto';

  /** Fixed column count (`1` to `12`), or `'auto'` to derive columns from the container's inline
   *  size and `minColumnWidth`. Blank or unsupported values resolve to `'auto'`.
   *  @default 'auto' */
  @property({ reflect: true, converter: COLUMNS_CONVERTER })
  get columns(): LyraMasonryColumns {
    return this._columns;
  }
  set columns(next: LyraMasonryColumns) {
    const normalized = normalizeMasonryColumns(next);
    repairReflectedAttribute(this, 'columns', String(normalized));
    const old = this._columns;
    if (old === normalized) return;
    this._columns = normalized;
    this.requestUpdate('columns', old);
  }

  /** Minimum column width in CSS pixels when `columns` is `'auto'`.
   *  @default 240 */
  @property({ converter: blankNumberConverter(240), attribute: 'min-column-width' })
  minColumnWidth: number = DEFAULT_MASONRY_MIN_COLUMN_WIDTH;

  /** Gap between columns and rows as a CSS length or custom-property expression. Author
   *  `--lr-masonry-gap`, `--lr-masonry-column-gap`, and `--lr-masonry-row-gap` tokens override
   *  this property fallback.
   *  @default 'var(--lr-space-m)' */
  @property({ converter: GAP_CONVERTER }) gap: string = DEFAULT_GAP;

  /** Placement order strategy: `'balanced'` places each item into the shortest column;
   *  `'sequential'` assigns items round-robin across columns in DOM order.
   *  @default 'balanced' */
  @property({ reflect: true, converter: PACKING })
  packing: LyraMasonryPacking = 'balanced';

  /** Optional accessible landmark name for `[part="base"]`. When a non-empty name is provided via
   *  this property or host `aria-label`, `[part="base"]` exposes `role="region"`. A present host
   *  `aria-label` wins, including an explicitly empty value. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Accessible name taking precedence over `label`. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @query('[part="base"]') private baseElement?: HTMLElement;
  @query('slot') private slotElement?: HTMLSlotElement;

  private readonly containerObserver = new OwnedResizeObserver(this, (entries) =>
    this.onContainerResize(entries),
  );
  private readonly itemObserver = new OwnedResizeObserver(this, (entries) =>
    this.onItemResize(entries),
  );
  private readonly layoutFrame = new OwnedFrame(this);
  private readonly animateFrame = new OwnedFrame(this);
  private readonly managedItems = new Map<HTMLElement, ManagedItemRecord>();
  private readonly observedItems = new Set<HTMLElement>();
  private readonly tokenLengthCache = new Map<string, number | undefined>();
  private tokenLengthFontKey = '';

  private ready = false;
  private lastObservedInlineSize?: number;
  private lastDirection?: 'ltr' | 'rtl';
  private lastLayoutDetail?: LyraMasonryLayoutDetail;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.updateBrowserDerivedState(() => {
        this.armContainerObserver();
        this.scheduleLayout();
      });
    }
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.updateBrowserDerivedState(() => {
      this.armContainerObserver();
      this.scheduleLayout();
    });
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const direction = this.effectiveDirection;
    const directionChanged = this.lastDirection !== undefined && direction !== this.lastDirection;
    if (
      changed.has('columns') ||
      changed.has('minColumnWidth') ||
      changed.has('gap') ||
      changed.has('packing') ||
      directionChanged
    ) {
      this.updateBrowserDerivedState(() => this.scheduleLayout());
    }
  }

  override disconnectedCallback(): void {
    this.teardownLayoutState();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.teardownLayoutState();
    if (this.isConnected && this.hasUpdated) {
      this.updateBrowserDerivedState(() => {
        this.armContainerObserver();
        this.scheduleLayout();
      });
    }
  }

  /** Forces immediate layout recomputation after dynamic content or style changes. */
  relayout(): void {
    this.performLayout();
  }

  private teardownLayoutState(): void {
    this.layoutFrame.cancel();
    this.animateFrame.cancel();
    this.containerObserver.clear();
    this.itemObserver.clear();
    this.observedItems.clear();
    this.tokenLengthCache.clear();
    this.tokenLengthFontKey = '';
    this.restoreAllItemStyles();
    this.ready = false;
    this.lastObservedInlineSize = undefined;
    this.lastDirection = undefined;
    this.lastLayoutDetail = undefined;
    const base = this.baseElement;
    if (base) {
      base.removeAttribute('data-ready');
      base.removeAttribute('data-animated');
      base.style.removeProperty('--_lr-masonry-height');
      base.style.removeProperty('--_lr-masonry-intrinsic-inline-size');
    }
  }

  private armContainerObserver(): void {
    const base = this.baseElement;
    if (!base) return;
    this.containerObserver.clear();
    this.containerObserver.observe(base);
  }

  private scheduleLayout(): void {
    if (!this.isConnected || this.layoutFrame.pending) return;
    this.layoutFrame.schedule(() => this.performLayout());
  }

  private onSlotChange = (): void => {
    this.updateBrowserDerivedState(() => this.scheduleLayout());
  };

  private onContainerResize(entries: ResizeObserverEntry[]): void {
    let changed = false;
    for (const entry of entries) {
      const inlineSize = readInlineSize(entry);
      if (inlineSize === undefined) continue;
      if (
        !this.ready ||
        this.lastObservedInlineSize === undefined ||
        Math.abs(inlineSize - this.lastObservedInlineSize) > 0.5
      ) {
        this.lastObservedInlineSize = inlineSize;
        changed = true;
      }
    }
    if (changed) this.scheduleLayout();
  }

  private onItemResize(entries: ResizeObserverEntry[]): void {
    let needsLayout = false;
    for (const entry of entries) {
      const target = entry.target;
      if (!isHtmlElement(target)) continue;
      const measured = readBorderBlockSize(entry);
      const record = this.managedItems.get(target);
      if (!record) {
        if (measured !== undefined && measured > 0) {
          needsLayout = true;
          break;
        }
        continue;
      }
      if (measured === undefined || Math.round(measured) !== record.lastHeight) {
        needsLayout = true;
        break;
      }
    }
    if (needsLayout) this.scheduleLayout();
  }

  private syncItemObserver(slottedSet: ReadonlySet<HTMLElement>): void {
    for (const item of [...this.observedItems]) {
      if (!slottedSet.has(item)) {
        this.itemObserver.unobserve(item);
        this.observedItems.delete(item);
      }
    }
    for (const item of slottedSet) {
      if (!this.observedItems.has(item)) {
        this.itemObserver.observe(item, { box: 'border-box' });
        this.observedItems.add(item);
      }
    }
  }

  private ensureManagedItem(item: HTMLElement): ManagedItemRecord {
    let shared = itemOwnership.get(item);
    if (!shared) {
      const saved = MANAGED_ITEM_PROPERTIES.map(
        (prop) => [prop, item.style.getPropertyValue(prop), item.style.getPropertyPriority(prop)] as const,
      );
      shared = {
        hadStyleAttribute: item.hasAttribute('style'),
        saved,
        owner: this,
      };
      itemOwnership.set(item, shared);
    }
    let record = this.managedItems.get(item);
    // Another owner wrote or restored the inline styles since this record was made.
    const reclaimed = shared.owner !== this || record?.ownership !== shared;
    shared.owner = this;
    if (!record) {
      record = {
        ownership: shared,
        positioned: false,
        lastWidth: -1,
        lastHeight: -1,
        lastTransform: '',
      };
      this.managedItems.set(item, record);
    } else if (reclaimed) {
      record.ownership = shared;
      record.positioned = false;
      record.lastWidth = -1;
      record.lastHeight = -1;
      record.lastTransform = '';
    }
    return record;
  }

  private restoreItemStyles(item: HTMLElement): void {
    this.managedItems.delete(item);
    const shared = itemOwnership.get(item);
    if (!shared || shared.owner !== this) return;
    shared.owner = null;
    itemOwnership.delete(item);
    for (const [prop, value, priority] of shared.saved) {
      if (value) item.style.setProperty(prop, value, priority);
      else item.style.removeProperty(prop);
    }
    if (!shared.hadStyleAttribute && item.style.length === 0) {
      // Flush Blink's lazy inline-style serialization before removing the empty style attribute.
      item.getAttribute('style');
      item.removeAttribute('style');
    }
  }

  private restoreAllItemStyles(): void {
    for (const item of [...this.managedItems.keys()]) {
      this.restoreItemStyles(item);
    }
  }

  private get safeMinColumnWidth(): number {
    return finiteRange(this.minColumnWidth, DEFAULT_MASONRY_MIN_COLUMN_WIDTH, 1);
  }

  private resolveCachedTokenLength(
    raw: string,
    hostFontSize: string,
    rootFontSize: string,
  ): number | undefined {
    if (!raw) return undefined;
    if (LIVE_LENGTH_UNIT.test(raw)) {
      return resolveCssTokenLength(raw, { host: this });
    }
    const fontKey = `${rootFontSize}\u0000${hostFontSize}`;
    if (this.tokenLengthFontKey !== fontKey) {
      this.tokenLengthFontKey = fontKey;
      this.tokenLengthCache.clear();
    }
    const cached = this.tokenLengthCache.has(raw);
    const resolved = cached ? this.tokenLengthCache.get(raw) : resolveCssTokenLength(raw, { host: this });
    // Re-inserting keeps the most recent keys last, so a full cache drops the one unused longest.
    if (cached) this.tokenLengthCache.delete(raw);
    else if (this.tokenLengthCache.size >= 16) this.tokenLengthCache.delete(this.tokenLengthCache.keys().next().value!);
    this.tokenLengthCache.set(raw, resolved);
    return resolved;
  }

  private resolveGapPx(
    computedValue: string,
    containerWidth: number,
    fallbackToken: string,
    hostFontSize: string,
    rootFontSize: string,
  ): number {
    if (computedValue && computedValue !== 'normal') {
      const resolved = resolveCssLength(computedValue, {
        host: this,
        percentBase: containerWidth,
      });
      if (resolved !== undefined) return finiteRange(resolved, 0, 0);
    }
    return finiteRange(
      this.resolveCachedTokenLength(fallbackToken, hostFontSize, rootFontSize) ?? 0,
      0,
      0,
    );
  }

  private resolveMinColumnWidthPx(
    authored: string,
    fallbackPx: number,
    hostFontSize: string,
    rootFontSize: string,
  ): number {
    if (!authored) return fallbackPx;
    const resolved = this.resolveCachedTokenLength(authored, hostFontSize, rootFontSize);
    return resolved !== undefined && resolved > 0 ? finiteRange(resolved, fallbackPx, 1) : fallbackPx;
  }

  private emitLayoutIfChanged(columns: number, itemCount: number, height: number): void {
    const previous = this.lastLayoutDetail;
    if (
      previous &&
      previous.columns === columns &&
      previous.itemCount === itemCount &&
      previous.height === height
    ) {
      return;
    }
    const detail: LyraMasonryLayoutDetail = { columns, itemCount, height };
    this.lastLayoutDetail = detail;
    this.emit('lr-layout', detail);
  }

  private performLayout(): void {
    this.layoutFrame.cancel();
    const base = this.baseElement;
    const slot = this.slotElement;
    const view = this.ownerDocument.defaultView;
    if (!this.isConnected || !base || !slot || !view) return;

    const slotted = slot.assignedElements({ flatten: true }).filter(isHtmlElement);
    const slottedSet = new Set<HTMLElement>(slotted);

    for (const item of [...this.managedItems.keys()]) {
      if (!slottedSet.has(item)) this.restoreItemStyles(item);
    }
    this.syncItemObserver(slottedSet);

    // Phase 1 (Batch Read): read container geometry, computed styles, and item visibility before
    // any cached token probe can touch shadow DOM.
    const containerWidth = base.clientWidth;
    const computedBase = view.getComputedStyle(base);
    const computedHost = view.getComputedStyle(this);
    const rootFontSize = view.getComputedStyle(this.ownerDocument.documentElement).fontSize;
    const hostFontSize = computedHost.fontSize;
    const rawColumnGap = computedBase.columnGap;
    const rawRowGap = computedBase.rowGap;
    const fallbackSpaceM = computedHost.getPropertyValue('--lr-space-m').trim();
    const authoredMinWidth = computedBase.getPropertyValue('--lr-masonry-min-column-width').trim();
    // The items follow the live CSS direction; the inherited one stays observed for changes.
    const rtl = computedBase.direction === 'rtl';
    this.lastDirection = this.effectiveDirection;

    const visibleItems: HTMLElement[] = [];
    const hiddenItems: HTMLElement[] = [];
    for (const item of slotted) {
      if (item.hidden || view.getComputedStyle(item).display === 'none') {
        hiddenItems.push(item);
      } else {
        visibleItems.push(item);
      }
    }

    const columnGap = this.resolveGapPx(
      rawColumnGap,
      containerWidth,
      fallbackSpaceM,
      hostFontSize,
      rootFontSize,
    );
    const rowGap = this.resolveGapPx(
      rawRowGap,
      containerWidth,
      fallbackSpaceM,
      hostFontSize,
      rootFontSize,
    );
    const effectiveMinWidth = this.resolveMinColumnWidthPx(
      authoredMinWidth,
      this.safeMinColumnWidth,
      hostFontSize,
      rootFontSize,
    );

    for (const item of hiddenItems) {
      if (this.managedItems.has(item)) this.restoreItemStyles(item);
    }

    const colCount = resolveMasonryColumnCount(
      containerWidth,
      this.columns,
      effectiveMinWidth,
      columnGap,
    );

    if (visibleItems.length === 0) {
      this.animateFrame.cancel();
      this.ready = false;
      base.removeAttribute('data-ready');
      base.removeAttribute('data-animated');
      base.style.removeProperty('--_lr-masonry-height');
      base.style.removeProperty('--_lr-masonry-intrinsic-inline-size');
      this.emitLayoutIfChanged(colCount, 0, 0);
      return;
    }

    if (containerWidth <= 0) return;

    const targetColumnWidth = resolveMasonryColumnWidth(containerWidth, colCount, columnGap);
    const targetWidthCss = `${targetColumnWidth}px`;
    const wasReady = this.ready;

    // Phase 2 (Batch Write — width & positioning shell only when changed).
    if (!wasReady) {
      const intrinsicInlineSize = Math.max(effectiveMinWidth, containerWidth);
      base.style.setProperty('--_lr-masonry-intrinsic-inline-size', `${intrinsicInlineSize}px`);
      this.ready = true;
      base.setAttribute('data-ready', '');
    }
    for (const item of visibleItems) {
      const record = this.ensureManagedItem(item);
      if (!record.positioned) {
        item.style.setProperty('position', 'absolute');
        item.style.setProperty('inset-block-start', '0');
        item.style.setProperty('inset-inline-start', '0');
        item.style.setProperty('box-sizing', 'border-box');
        record.positioned = true;
      }
      if (record.lastWidth !== targetColumnWidth) {
        item.style.setProperty('inline-size', targetWidthCss);
        record.lastWidth = targetColumnWidth;
      }
    }

    // Phase 3 (Batch Read): read every visible item's offsetHeight at its true column width.
    const heights = new Array<number>(visibleItems.length);
    for (let index = 0; index < visibleItems.length; index += 1) {
      const item = visibleItems[index]!;
      const height = item.offsetHeight;
      heights[index] = height;
      this.managedItems.get(item)!.lastHeight = height;
    }

    // Phase 4 (Pure Computation): zero DOM access, flat typed buffers.
    const layout = computeMasonryLayout({
      containerWidth,
      columns: colCount,
      minColumnWidth: effectiveMinWidth,
      columnGap,
      rowGap,
      packing: this.packing,
      itemHeights: heights,
      rtl,
    });

    // Phase 5 (Batch Write): apply GPU-composited transforms and total block-size.
    const stride = layout.columnWidth + columnGap;
    for (let index = 0; index < layout.items.length; index += 1) {
      const placement = layout.items[index]!;
      const item = visibleItems[placement.index]!;
      const record = this.managedItems.get(item)!;
      const translateX = rtl ? -(placement.column * stride) : placement.column * stride;
      const transform = `translate3d(${translateX}px, ${placement.y}px, 0)`;
      if (record.lastTransform !== transform) {
        item.style.setProperty('transform', transform);
        record.lastTransform = transform;
      }
    }

    const totalHeight = Math.ceil(layout.height);
    base.style.setProperty('--_lr-masonry-height', `${totalHeight}px`);

    if (prefersReducedMotion(this)) {
      this.animateFrame.cancel();
      base.removeAttribute('data-animated');
    } else if (!wasReady) {
      // Enable smooth reflow transitions only after the initial layout frame paints (no fly-in flash).
      this.animateFrame.schedule(() => {
        if (this.ready && !prefersReducedMotion(this)) {
          this.baseElement?.setAttribute('data-animated', '');
        }
      });
    } else if (!base.hasAttribute('data-animated')) {
      base.setAttribute('data-animated', '');
    }

    this.emitLayoutIfChanged(layout.columns, visibleItems.length, totalHeight);
  }

  override render(): TemplateResult {
    const authored = hostAriaLabel(this);
    const explicitBlank = authored === '' || (authored === null && this.accessibleLabel === '');
    const resolvedLabel = explicitBlank ? undefined : resolveAccessibleName(this, this.label);
    const fixedColumns = typeof this.columns === 'number' ? this.columns : undefined;
    const trimmedGap = typeof this.gap === 'string' ? this.gap.trim() : '';
    const safeGap =
      trimmedGap && !trimmedGap.includes('!') ? sanitizeCssLength(trimmedGap, 'height') : undefined;

    const baseStyle: StyleInfo = {
      '--_lr-masonry-min-column-width': `${this.safeMinColumnWidth}px`,
      '--_lr-masonry-gap': safeGap,
      '--_lr-masonry-columns': fixedColumns !== undefined ? String(fixedColumns) : undefined,
    };

    return html`<div
      part="base"
      role=${resolvedLabel ? 'region' : nothing}
      aria-label=${resolvedLabel ?? nothing}
      ?data-fixed-columns=${fixedColumns !== undefined}
      style=${styleMap(baseStyle)}
    ><slot @slotchange=${this.onSlotChange}></slot></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-masonry': LyraMasonry;
  }
}
