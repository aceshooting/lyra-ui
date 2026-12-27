import { isRuntimeArray } from '../../../internal/object-guards.js';
import { getOwnDataDescriptor, MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { HIGHLIGHT_TONES } from '../../../internal/highlight-collection.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraHighlightTone, HighlightActivateDetail } from '../../../internal/document-anchors.js';
import { styles } from './highlight-layer.styles.js';
import { maxPairedAnimationEndMs } from './highlight-layer-timing.js';
import { sanitizePercentRect, type SafePercentRect } from '../../../internal/safe-css.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { isInertInComposedTree, resolveListMove } from '../../../internal/list-navigation.js';
import {
  shouldIgnoreActivationKey,
  shouldIgnoreNavigationKey,
} from '../../../internal/key-guards.js';
import { regionHighlightLabel } from '../region-highlight-layer.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { highlightHitAreasOverlap } from '../../../internal/region-hit-targets.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_highlightOfTotal, LYRA_DEFAULT_highlightWithLabel } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_highlightLayerLabel } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export interface HighlightLayerItem {
  readonly id: string;
  /** Each rect uses percentages of the overlay box. The origin is the physical top-left;
   * x/width use its width and y/height use its height. For example, x: 25 starts a quarter
   * of the way from the left. One item may span multiple rects. Only the first 1,000
   * positions are read, and invalid coordinates and negative sizes are omitted. */
  readonly rects: readonly Readonly<{
    x: number;
    y: number;
    width: number;
    height: number;
  }>[];
  readonly label?: string;
  readonly tone?: LyraHighlightTone;
}

const MAX_ITEMS = 10_000;
/** Rectangle positions read per item. */
const MAX_ITEM_RECTS = 1_000;
/** Minimum time the reduced-motion flash cue stays visible when there is no animation to follow. */
const FLASH_HOLD_MS = 600;
const VIEWPORT_LENGTH_UNIT = /\d(?:[sdl]?v[whib]|[sdl]?v(?:min|max)|cq(?:[whib]|min|max))\b/i;

function readOwnItemField(candidate: object, key: 'label' | 'tone'): unknown {
  const descriptor = getOwnDataDescriptor(candidate, key);
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value;
}

/** Projects the owned-collection snapshot of `items`: frozen arrays and records of own data
 * properties only, so no read below can run caller code or throw. */
function snapshotItems(value: unknown, onLimit: () => void): readonly HighlightLayerItem[] {
  if (!isRuntimeArray(value)) return Object.freeze([]);
  const output: HighlightLayerItem[] = [];
  const seenIds = new Set<string>();
  const length = Math.min(value.length, MAX_ITEMS);
  if (value.length > length) onLimit();
  for (let index = 0; index < length; index += 1) {
    const candidate: unknown = value[index];
    if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    const rawId = (candidate as { id?: unknown }).id;
    if (typeof rawId !== 'string') continue;
    const id = rawId.trim();
    if (id.length === 0 || seenIds.has(id)) continue;
    const rawRects = (candidate as { rects?: unknown }).rects;
    if (!Array.isArray(rawRects)) continue;
    seenIds.add(id);
    const rects: SafePercentRect[] = [];
    const rectCount = Math.min(rawRects.length, MAX_ITEM_RECTS);
    if (rawRects.length > rectCount) onLimit();
    for (let rectIndex = 0; rectIndex < rectCount; rectIndex += 1) {
      const rect = sanitizePercentRect(rawRects[rectIndex]);
      if (rect === undefined) continue;
      rects.push(Object.freeze(rect));
    }
    // Only the documented fields survive: caller extras and invalid tones/labels never reach the
    // published snapshot or the rendered state attributes.
    const label = readOwnItemField(candidate, 'label');
    const tone = readOwnItemField(candidate, 'tone');
    output.push(Object.freeze({
      id,
      rects: Object.freeze(rects),
      ...(typeof tone === 'string' && (HIGHLIGHT_TONES as readonly string[]).includes(tone) ? { tone: tone as LyraHighlightTone } : {}),
      ...(typeof label === 'string' ? { label } : {}),
    }));
  }
  return Object.freeze(output);
}

export interface LyraHighlightLayerEventMap {
  'lr-highlight-activate': CustomEvent<HighlightActivateDetail>;
}

/**
 * `<lr-highlight-layer>` — a presentational overlay that paints highlight rectangles
 * (percent-of-box coordinates) over positioned content and owns their activation, active/flash
 * styling, and keyboard access. `items` order is the caller's own reading order; the layer does not
 * re-sort geometrically. Fills its nearest positioned ancestor. With `without-interaction`, the
 * overlay remains pure paint (`aria-hidden`, no group owner or controls). If no item has a valid
 * rectangle, the component renders no subtree at all.
 *
 * @customElement lr-highlight-layer
 * @event lr-highlight-activate - A rect was activated (click, or Enter/Space while focused).
 *   `detail: { highlightId }`.
 * @csspart base - The absolutely-positioned overlay (inset 0).
 * @csspart rect - One highlight rectangle (`data-tone`/`data-active`/`data-flash` state attributes;
 *   `data-flash="reduced"` marks the static flash shown under reduced motion, including
 *   `data-lr-motion="reduce"`).
 * @csspart rect-target - Transparent activation geometry around a rectangle, with a minimum
 *   pointer/focus area independent of the caller-supplied visual coordinates.
 * @csspart highlight-actions - Non-overlapping actions used instead of in-place targets when the
 *   minimum hit areas of different highlights would overlap; at most half the box tall, scrolling.
 * @csspart highlight-action - One action in the non-overlapping highlight action list.
 * @cssprop --lr-highlight-layer-accent-bg - Accent highlight background. Defaults to a translucent tone tint.
 * @cssprop --lr-highlight-layer-accent-outline - Accent highlight outline.
 * @cssprop --lr-highlight-layer-success-bg - Success highlight background. Defaults to a translucent tone tint.
 * @cssprop --lr-highlight-layer-success-outline - Success highlight outline.
 * @cssprop --lr-highlight-layer-warning-bg - Warning highlight background. Defaults to a translucent tone tint.
 * @cssprop --lr-highlight-layer-warning-outline - Warning highlight outline.
 * @cssprop --lr-highlight-layer-danger-bg - Danger highlight background. Defaults to a translucent tone tint.
 * @cssprop --lr-highlight-layer-danger-outline - Danger highlight outline.
 * @cssprop --lr-highlight-layer-neutral-bg - Neutral highlight background. Defaults to a translucent tone tint.
 * @cssprop --lr-highlight-layer-neutral-outline - Neutral highlight outline.
 * @cssprop --lr-highlight-layer-flash-bg - Flash-state background. Defaults to a translucent brand tint.
 * @cssprop [--lr-highlight-layer-outline-width=var(--lr-border-width-thin)] - Outline width for
 *   inactive highlights. Hover and press use the medium border width when this is unset.
 * @cssprop [--lr-highlight-layer-active-outline-width=var(--lr-border-width-thick)] - Outline width
 *   for the active highlight and flashes shown with an emphasized outline.
 * @cssprop [--lr-highlight-layer-action-bg=var(--lr-color-surface)] - Resting background of
 *   the highlight action buttons.
 * @cssprop [--lr-highlight-layer-action-hover-bg=var(--lr-color-surface-raised)] - Hover background
 *   of the highlight action buttons.
 * @cssprop --lr-highlight-layer-action-active-bg - Pressed background of the highlight action buttons. Defaults to
 *   the hover background mixed by the press step.
 * @status stable
 * @since 4.0.0
 */
export class LyraHighlightLayer extends LyraElement<LyraHighlightLayerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    highlightLayerLabel: LYRA_DEFAULT_highlightLayerLabel,
    highlightOfTotal: LYRA_DEFAULT_highlightOfTotal,
    highlightWithLabel: LYRA_DEFAULT_highlightWithLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'items',
  ]);

  static override styles = [LyraElement.styles, styles];


  private _items: readonly HighlightLayerItem[] = Object.freeze([]);
  private limitReached = false;
  /** Highlight records in caller reading order. IDs are trimmed and must be nonempty; the first
   * record for an ID is retained and blank or later duplicate records are ignored. */
  @property({ attribute: false })
  get items(): readonly HighlightLayerItem[] { return this._items; }
  set items(value: readonly HighlightLayerItem[]) {
    const previous = this._items;
    this.limitReached = false;
    this._items = snapshotItems(value, () => { this.limitReached = true; });
    this.requestUpdate('items', previous);
  }
  /** Read-only: whether the latest `items` assignment lost highlights or rectangles to a limit: more
   *  than 10,000 items, more than 1,000 `rects` positions in one item, or more than 50,000 values in
   *  total. Also true when an item could not be copied. Records dropped for an invalid ID or
   *  coordinates do not set it by themselves, but the limits count positions before invalid records
   *  are dropped: an invalid rectangle after 1,000 valid ones still sets it. */
  get itemsTruncated(): boolean {
    return this.limitReached || publicCollectionTruncation(this, 'items') !== undefined;
  }
  /** Domain identity of the currently active highlight. */
  @property({ attribute: 'active-highlight-id' }) activeHighlightId: string | null = null;
  /** Pure paint: `pointer-events: none`, no tab stop, no role. By default the rectangles are
   *  interactive, matching markdown's `sanitize` stance. */
  @property({ type: Boolean, attribute: 'without-interaction', reflect: true })
  withoutInteraction = false;
  // Ids, not item objects: every assignment is re-snapshotted, so object identity never survives.
  @state() private focusedId: string | null = null;
  @state() private flashingId: string | null = null;
  @state() private actionList = false;
  /** The latest observed box; a resize re-measures the overlap of minimum hit areas. */
  private boxSize?: DOMRectReadOnly;
  private tokenLengthCache?: {
    readonly raw: string;
    readonly rootFontSize: string;
    readonly hostFontSize: string;
    readonly px: number;
  };
  private readonly resizeFrame = new OwnedFrame(this);
  private readonly sizeObserver = new OwnedResizeObserver(this, (entries) => {
    const nextRect = entries.at(-1)?.contentRect;
    if (!nextRect) return;
    this.boxSize = nextRect;
    // Only an interactive layer with two or more items can switch to the action list, so
    // only then is a resize worth measuring; the box is kept current either way.
    if (this.withoutInteraction || this.items.length < 2) return;
    this.resizeFrame.schedule(() => {
      if (!this.isConnected || this.withoutInteraction || this.items.length < 2) return;
      const nextActionList = this.hitAreasOverlap();
      if (nextActionList !== this.actionList) {
        if (this.hasFocusedAction()) this.pendingFocusId = this.focusedId;
        this.actionList = nextActionList;
      }
    });
  });
  private flashTimer?: number;
  private flashTimerWindow?: Window;
  private flashGeneration = 0;
  private pendingFocusId: string | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    this.sizeObserver.observe(this);
    // A new container may crowd or free the targets; measure it now, not at the first observation.
    if (this.hasUpdated && !this.withoutInteraction && this.items.length >= 2) {
      const nextActionList = this.hitAreasOverlap();
      if (nextActionList !== this.actionList) {
        if (this.hasFocusedAction()) this.pendingFocusId = this.focusedId;
        this.actionList = nextActionList;
      }
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const refocus = this.hasFocusedAction();
    if (changed.has('items')) {
      const positionOf = (items: readonly HighlightLayerItem[] | undefined, id: string | null): number =>
        items?.findIndex((item) => item.id === id) ?? -1;
      const previousItems = changed.get('items') as readonly HighlightLayerItem[] | undefined;
      const focusedIndex = positionOf(this.items, this.focusedId);
      // An item kept without a valid rectangle renders no target, so its focus rehomes too.
      if (this.focusedId !== null && (focusedIndex < 0 || this.items[focusedIndex]!.rects.length === 0)) {
        const previousIndex = positionOf(previousItems, this.focusedId);
        const renderedIndexes = this.itemIndexesWithRects(this.items);
        const nextIndex = renderedIndexes.reduce<number | null>((nearest, index) => {
          if (nearest === null) return index;
          return Math.abs(index - previousIndex) < Math.abs(nearest - previousIndex) ? index : nearest;
        }, null);
        this.focusedId = nextIndex === null ? null : this.items[nextIndex]!.id;
        const previousTargetIndex = positionOf(previousItems, this.focusedId);
        if (refocus && previousTargetIndex >= 0) this.primaryTarget(previousTargetIndex)?.focus();
      }
      if (changed.get('items') !== undefined) this.clearFlash();
    }
    if (changed.has('items') || changed.has('withoutInteraction')) {
      // Layout is browser-only: a hydrating first render reproduces the server's in-place
      // targets, and the measurement corrects it on the next update.
      const measure = (): void => { this.actionList = !this.withoutInteraction && this.hitAreasOverlap(); };
      if (this.hasUpdated) measure();
      else this.seedFirstRenderState(measure);
      // Targets are reused by position or swapped for actions, so focus follows the focused id.
      if (refocus) this.pendingFocusId = this.focusedId;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const pending = this.pendingFocusId;
    this.pendingFocusId = null;
    if (pending === null) return;
    const index = this.items.findIndex((item) => item.id === pending);
    if (index >= 0) this.focusRect(index);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resizeFrame.cancel();
    this.sizeObserver.disconnect();
    this.boxSize = undefined;
    this.tokenLengthCache = undefined;
    this.focusedId = null;
    this.pendingFocusId = null;
    this.clearFlash();
  }

  private hasFocusedAction(): boolean {
    return (shadowFocusTarget(this) as HTMLElement | null)?.matches('[data-item-action]') ?? false;
  }

  private resolveIconButtonSizePx(view: Window): number {
    const computedHost = view.getComputedStyle(this);
    const raw = computedHost.getPropertyValue('--lr-icon-button-size').trim();
    if (!raw) return 0;
    if (VIEWPORT_LENGTH_UNIT.test(raw)) {
      return resolveCssTokenLength(raw, { host: this }) ?? 0;
    }
    const rootFontSize = view.getComputedStyle(this.ownerDocument.documentElement).fontSize;
    const hostFontSize = computedHost.fontSize;
    const cached = this.tokenLengthCache;
    if (
      cached &&
      cached.raw === raw &&
      cached.rootFontSize === rootFontSize &&
      cached.hostFontSize === hostFontSize
    ) {
      return cached.px;
    }
    const px = resolveCssTokenLength(raw, { host: this }) ?? 0;
    this.tokenLengthCache = { raw, rootFontSize, hostFontSize, px };
    return px;
  }

  /** Whether the minimum-size hit areas (as `[part="rect-target"]` sizes them) of different
   *  highlights intersect. */
  private hitAreasOverlap(): boolean {
    if (this.items.length < 2) return false;
    const view = this.ownerDocument?.defaultView;
    if (!view) return false;
    const { width, height } = this.boxSize ?? this.getBoundingClientRect();
    const min = this.resolveIconButtonSizePx(view);
    return highlightHitAreasOverlap(this.items.map((item) => item.rects), { width, height }, min);
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.resizeFrame.cancel();
    this.sizeObserver.disconnect();
    this.boxSize = undefined;
    this.tokenLengthCache = undefined;
    this.clearFlash();
  }

  /** Applies a one-shot emphasis flash to the first item matching `id`. Its lifetime follows the
   *  rendered animation duration, including theme and reduced-motion overrides. */
  flash(id: string): void {
    this.clearFlash();
    if (!this.isConnected) return;
    if (!this.items.some((candidate) => candidate.id === id)) return;
    this.flashingId = id;
    const generation = this.flashGeneration;
    void this.updateComplete.then(() => {
      if (generation !== this.flashGeneration || this.flashingId !== id || !this.isConnected) return;
      const rect = this.primaryVisualRect(this.items.findIndex((candidate) => candidate.id === id));
      if (!rect) {
        this.flashingId = null;
        return;
      }
      const ownerWindow = rect.ownerDocument.defaultView;
      if (!ownerWindow) {
        this.flashingId = null;
        return;
      }
      const computed = ownerWindow.getComputedStyle(rect);
      const durationMs = maxPairedAnimationEndMs(
        computed.animationName,
        computed.animationDuration,
        computed.animationDelay,
      );
      this.flashTimerWindow = ownerWindow;
      const holdMs = durationMs > 0 && !prefersReducedMotion(this) ? durationMs : FLASH_HOLD_MS;
      this.flashTimer = ownerWindow.setTimeout(() => {
        if (generation !== this.flashGeneration || this.flashTimerWindow !== ownerWindow) return;
        this.flashTimer = undefined;
        this.flashTimerWindow = undefined;
        this.flashingId = null;
      }, holdMs);
    });
  }

  private clearFlash(): void {
    if (this.flashTimer !== undefined) this.flashTimerWindow?.clearTimeout(this.flashTimer);
    this.flashTimer = undefined;
    this.flashTimerWindow = undefined;
    this.flashGeneration += 1;
    this.flashingId = null;
  }

  private itemIndexesWithRects(items: readonly HighlightLayerItem[]): number[] {
    const indexes: number[] = [];
    for (let index = 0; index < items.length; index++) {
      if (items[index]!.rects.length > 0) indexes.push(index);
    }
    return indexes;
  }

  private tabStopIndex(renderedIndexes: readonly number[]): number {
    if (this.focusedId !== null) {
      const focusedIndex = this.items.findIndex((item) => item.id === this.focusedId);
      if (renderedIndexes.includes(focusedIndex)) return focusedIndex;
    }
    if (this.activeHighlightId) {
      const activeIndex = this.items.findIndex(
        (item) => item.id === this.activeHighlightId && item.rects.length > 0,
      );
      if (activeIndex >= 0) return activeIndex;
    }
    return renderedIndexes[0]!;
  }

  private onRectClick(id: string): void {
    this.emit('lr-highlight-activate', { highlightId: id });
  }

  private onRectFocus(item: HighlightLayerItem): void {
    this.focusedId = item.id;
  }

  private primaryTarget(itemIndex: number): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>(`[data-item-action][data-item-index="${itemIndex}"]`);
  }

  private primaryVisualRect(itemIndex: number): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>(`[part="rect"][data-primary][data-item-index="${itemIndex}"]`);
  }

  private focusRect(itemIndex: number): void {
    this.primaryTarget(itemIndex)?.focus();
  }

  private onRectKeyDown(e: KeyboardEvent, itemIndex: number): void {
    if (isInertInComposedTree(this)) return;
    if (e.key === 'Enter' || e.key === ' ') {
      if (shouldIgnoreActivationKey(e)) return;
      e.preventDefault();
      this.onRectClick(this.items[itemIndex]!.id);
      return;
    }
    if (shouldIgnoreNavigationKey(e) || e.shiftKey) return;
    const renderedIndexes = this.itemIndexesWithRects(this.items);
    const nextPosition = resolveListMove(e, {
      count: renderedIndexes.length,
      current: renderedIndexes.indexOf(itemIndex),
      orientation: 'both',
      direction: this.effectiveDirection === 'rtl' ? 'rtl' : 'ltr',
      wrap: false,
    });
    const nextIndex = nextPosition === null ? undefined : renderedIndexes[nextPosition];
    if (nextIndex === undefined || nextIndex === itemIndex) return;
    e.preventDefault();
    const id = this.items[nextIndex]!.id;
    const retainsFocus = captureFocusContinuity(this);
    this.focusedId = id;
    this.scheduleAfterUpdate(() => {
      if (!retainsFocus() || this.focusedId !== id) return;
      const index = this.items.findIndex(item => item.id === id);
      if (index >= 0) this.focusRect(index);
    });
  }

  private rectLabel(item: HighlightLayerItem, index: number, total: number): string {
    return regionHighlightLabel(item, index, total, this.effectiveLocale,
      (key, values) => this.localize(key, undefined, values));
  }

  override render(): TemplateResult | typeof nothing {
    const renderedIndexes = this.itemIndexesWithRects(this.items);
    if (renderedIndexes.length === 0) {
      viewerSemanticRole(this, null);
      return nothing;
    }
    const tabStop = this.tabStopIndex(renderedIndexes);
    const activeIndex = this.activeHighlightId
      ? this.items.findIndex(
          (item) => item.id === this.activeHighlightId && item.rects.length > 0,
        )
      : -1;
    const renderedPosition = new Map(renderedIndexes.map((itemIndex, position) => [itemIndex, position]));
    const interactive = !this.withoutInteraction;
    const useActionList = interactive && this.actionList;
    // A non-empty host label makes the host the named group (one owner, never a copy).
    const role = viewerSemanticRole(this, interactive ? 'group' : null);
    const ariaLabel = interactive
      ? viewerSemanticLabel(this, this.localize('highlightLayerLabel'))
      : null;
    return html`
      <div
        part="base"
        role=${role ?? nothing}
        aria-label=${ariaLabel ?? nothing}
        aria-hidden=${!interactive ? 'true' : nothing}
      >
        ${this.items.map((item, index) => {
          const isActive = activeIndex === index;
          const isFlash = this.flashingId === item.id;
          // Rect coordinates are physical percent-of-box over content that never mirrors (a
          // rendered image/page), so position with physical left/top -- logical
          // inset-inline-start would flip the overlay under RTL while the content stays put.
          return item.rects.map((rect, rectIndex) => {
            const isPrimary = rectIndex === 0;
            return html`
              ${interactive
                ? !useActionList
                  ? html`
                    <span
                      part="rect-target"
                      data-id=${item.id}
                      data-item-index=${index}
                      ?data-primary=${isPrimary}
                      ?data-item-action=${isPrimary}
                      aria-current=${isPrimary ? String(isActive) : nothing}
                      aria-hidden=${!isPrimary ? 'true' : nothing}
                      role=${isPrimary ? 'button' : nothing}
                      tabindex=${isPrimary ? (tabStop === index ? '0' : '-1') : nothing}
                      aria-label=${isPrimary
                        ? this.rectLabel(item, renderedPosition.get(index)!, renderedIndexes.length)
                        : nothing}
                      style=${styleMap({
                        left: `calc(${rect.x}% + ${rect.width / 2}%)`,
                        top: `calc(${rect.y}% + ${rect.height / 2}%)`,
                        width: `max(${rect.width}%, var(--lr-icon-button-size))`,
                        height: `max(${rect.height}%, var(--lr-icon-button-size))`,
                      })}
                      @click=${() => this.onRectClick(item.id)}
                      @focus=${isPrimary ? () => this.onRectFocus(item) : nothing}
                      @keydown=${isPrimary ? (e: KeyboardEvent) => this.onRectKeyDown(e, index) : nothing}
                    ></span>
                  `
                  : nothing
                : nothing}
              <span
                part="rect"
                data-id=${item.id}
                data-item-index=${index}
                ?data-primary=${isPrimary}
                data-tone=${item.tone ?? 'accent'}
                ?data-active=${isActive}
                data-flash=${isFlash ? (prefersReducedMotion(this) ? 'reduced' : '') : nothing}
                aria-hidden="true"
                style=${styleMap({
                  left: `${rect.x}%`,
                  top: `${rect.y}%`,
                  width: `${rect.width}%`,
                  height: `${rect.height}%`,
                })}
              ></span>
            `;
          });
        })}
        ${useActionList
          ? html`
              <div part="highlight-actions">
                ${renderedIndexes.map((index) => {
                  const item = this.items[index]!;
                  const label = this.rectLabel(item, renderedPosition.get(index)!, renderedIndexes.length);
                  return html`
                    <button
                      part="highlight-action"
                      type="button"
                      data-id=${item.id}
                      data-item-index=${index}
                      data-item-action
                      aria-current=${String(activeIndex === index)}
                      tabindex=${tabStop === index ? '0' : '-1'}
                      aria-label=${label}
                      @click=${() => this.onRectClick(item.id)}
                      @focus=${() => this.onRectFocus(item)}
                      @keydown=${(e: KeyboardEvent) => this.onRectKeyDown(e, index)}
                    >
                      ${label}
                    </button>
                  `;
                })}
              </div>
            `
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-highlight-layer': LyraHighlightLayer;
  }
}
