import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isRtl } from '../../../internal/rtl.js';
import { nextId } from '../../../internal/a11y.js';
import { chevronIcon } from '../../../internal/icons.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { flattenedParentElement } from '../../../internal/composed-tree.js';
import { styles } from './dock-panel.styles.js';
import { layoutAxisExtent, layoutScale } from '../../../internal/layout-scale.js';
import { resolveCssLength } from '../../../internal/css-length.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { SeparatorDragController, separatorArrowDirection, separatorCoordinate } from '../../../internal/separator-drag.js';
import { ModalOpenRequest } from '../../../internal/modal-open-request.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { focusFirstAvailable } from '../../../internal/focus-navigation.js';
import { collectFocusableElements } from '../../../internal/focus-traversal.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { leaseTabIndex } from '../../../internal/tab-index-lease.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_appRailItemToggle, LYRA_DEFAULT_dockPanelResize, LYRA_DEFAULT_panelToggle } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_resizeValuePixels } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Which edge of the panel's own container it's docked to. `'start'`/`'end'`
 *  are logical-inline (mirror left/right depending on writing direction);
 *  `'top'`/`'bottom'` are block-direction and unaffected by RTL. */
export type LyraDockPanelEdge = 'start' | 'end' | 'top' | 'bottom';

const DOCK_PANEL_PLACEMENT = literalSetConverter<LyraDockPanelEdge>(['start', 'end', 'top', 'bottom'], 'end');

export interface LyraDockPanelResizeDetail {
  /** The panel's new extent along its resize axis, always as a `px` CSS length string. */
  readonly extent: string;
}
export interface LyraDockPanelCollapseChangeDetail {
  /** Whether the panel's content is (or, on the request, would be) shown. */
  readonly expanded: boolean;
}

export interface LyraDockPanelEventMap {
  'lr-resize-request': CustomEvent<LyraDockPanelResizeDetail>;
  'lr-resize': CustomEvent<LyraDockPanelResizeDetail>;
  'lr-resize-change': CustomEvent<LyraDockPanelResizeDetail>;
  'lr-toggle-request': CustomEvent<LyraDockPanelCollapseChangeDetail>;
  'lr-toggle': CustomEvent<LyraDockPanelCollapseChangeDetail>;
}

/** Arrow-key step, in px, per keydown on the resize handle. */
const KEYBOARD_STEP_PX = 16;

interface DragState {
  readonly pointerId: number;
  readonly startPos: number;
  readonly startSizePx: number;
  readonly axis: 'inline' | 'block';
  readonly scale: number;
  readonly growSign: 1 | -1;
  readonly placement: LyraDockPanelEdge;
  readonly minExtent: string;
  readonly maxExtent: string;
  readonly containerPx: number;
  readonly bounds: { minPx: number; maxPx: number };
  currentSizePx: number;
  expectedExtent: string;
  finalExtent: string;
  acceptedResize: boolean;
}

/**
 * `<lr-dock-panel>` — a single panel docked to one edge of whatever
 * contains it, resizable by dragging its inner edge. Unlike `<lr-multi-split>`
 * (which owns and lays out N sibling panels, and requires restructuring a
 * layout so every panel becomes its direct child), this is one self-
 * contained element you drop next to your existing content -- typically as
 * an absolutely-positioned child of a `position: relative` parent, or as a
 * flex item alongside a main-content sibling. It deliberately imposes no
 * `position`/`inset` of its own (see the styles module): it only manages its
 * own size along the resize axis (`inline-size` for `start`/`end`,
 * `block-size` for `top`/`bottom`) and fills 100% of the cross axis, leaving
 * where it sits in the page entirely up to the consumer's own layout. Live
 * container changes and direct property writes are reconciled without resize
 * interaction events so the rendered extent and separator range remain
 * bounded atomically.
 *
 * `lr-multi-split` stays the right primitive for the multi-sibling-panel case;
 * this is the primitive for the single-edge-docked case, kept as a separate
 * component rather than a second mode bolted onto `lr-multi-split`'s API.
 *
 * Pointer-drag-resize mirrors `lr-multi-split`'s pointer-capture technique
 * (an admitted primary-button pointerdown captures the pointer on the handle,
 * pointermove computes a new size, and pointerup/pointercancel/
 * lostpointercapture all release it) but
 * for a single draggable edge instead of N-1 dividers between N panels, and
 * reasons in raw pixels throughout rather than percent -- `extent` is a CSS
 * length, and pointer movement is naturally pixels, so there's no percent
 * domain to convert through here. Every resize (drag step, drag release, or
 * keyboard step) always commits `extent` as a `px` string regardless of what
 * unit `extent`/`min-extent`/`max-extent` were originally expressed in -- a drag
 * inherently produces a pixel-precise result, so re-expressing it in the
 * caller's original unit (e.g. back into `rem`) would just be lossy
 * re-derivation for no benefit.
 *
 * Collapsing hides the slotted content but keeps the panel itself at a
 * small persistent "rail" width/height (`--lr-dock-panel-collapsed-size`,
 * default `var(--lr-icon-button-size)`) rather than collapsing to zero --
 * a zero-size collapsed panel would have nowhere left to host the toggle
 * button that re-expands it. `extent` itself is left untouched while
 * collapsed, so re-expanding restores what it was unless the live container
 * bounds now require a smaller or larger valid extent.
 *
 * Elements in the `rail` slot show in that rail only while collapsed -- typically one icon button
 * per section the panel holds -- stacked after the toggle (in a column on `start`/`end`, in a row
 * on `top`/`bottom`), and the rail grows past `--lr-dock-panel-collapsed-size` to fit them. A rail
 * item usually calls `expand()`; `expand()`, `collapse()` and `toggle()` drive the fold from any
 * consumer-owned control through the same cancelable `lr-toggle-request`/`lr-toggle` pair as the
 * built-in toggle, so a panel without `collapsible` can place its own control in its content.
 * Collapsing while focus is inside moves it to the built-in toggle, else to the first focusable rail
 * item (or the first focusable control inside a rail wrapper), else to the host; expanding while
 * focus is on a rail item, or turning `collapsible` off while the toggle has focus, moves it the same
 * way. Focus lands after the update renders, so properties changed together resolve against the parts
 * that actually render. Without rail items the collapsed toggle centers in the rail, unclipped.
 *
 * The collapse toggle keeps one name in both states (`Toggle {label}` with the host's accessible
 * name, else `Toggle panel`) while `aria-expanded` reports the state.
 *
 * @customElement lr-dock-panel
 * @slot - The panel's own content.
 * @slot rail - Shown in the collapsed rail only while `collapsed`, after the collapse toggle.
 * @slot collapse-icon - Decorative glyph for the expanded panel's collapse toggle, replacing the
 *   chevron. The toggle keeps its localized accessible name and the glyph is not rotated.
 * @slot expand-icon - Decorative glyph for the collapsed panel's expand toggle, replacing the
 *   chevron. The toggle keeps its localized accessible name and the glyph is not rotated.
 * @event lr-resize-request - Cancelable proposed `detail: { extent }` before each pointer or
 *   keyboard resize step. Preventing it leaves the current extent unchanged.
 * @event lr-resize - Frozen `detail: { extent }` (a `px` CSS length string), fired for every accepted
 *   genuine pointer or keyboard value transition. Fully clamped/no-op attempts emit nothing.
 * @event lr-resize-change - Frozen `detail: { extent }`, fired once on genuine pointerup after at
 *   least one accepted value transition, and after each accepted keyboard step. Pointer
 *   cancellation, lost capture, policy/geometry mutation, no-op attempts, and a prevented
 *   `lr-resize-request` all emit nothing.
 * @event lr-toggle-request - Cancelable proposed `detail: { expanded }` before the built-in toggle,
 *   `expand()`, `collapse()` or `toggle()` commits. Call `preventDefault()` to keep `collapsed`
 *   unchanged. Not fired when a consumer sets `collapsed` directly.
 * @event lr-toggle - Accepted disclosure change from the built-in toggle or one of those methods, with
 *   `detail: { expanded }`. Not fired when a consumer sets `collapsed` directly.
 * @csspart base - The panel root.
 * @csspart content - The wrapper around the default slot; hidden while `collapsed`. While expanded
 *   content overflows it, it takes a tab stop with `role="region"`, named by the host's accessible
 *   name.
 * @csspart handle - The draggable resize handle on the panel's inner edge. Its numeric ARIA range
 *   remains in CSS pixels while `aria-valuetext` reports the current extent through the effective
 *   locale. Only rendered when not `without-resize` and not `collapsed`.
 * @csspart collapse-toggle - The collapse/expand toggle button. Only rendered when `collapsible`.
 * @csspart rail - The wrapper around the `rail` slot; hidden unless `collapsed`.
 * @cssprop [--lr-dock-panel-collapsed-size=var(--lr-icon-button-size)] - The extent the panel
 *   keeps along its resize axis while `collapsed` -- enough to still host the toggle button that
 *   re-expands it.
 * @cssprop [--lr-dock-panel-collapse-toggle-hover-bg=var(--lr-color-brand-quiet)] - Background of
 *   `collapse-toggle` on hover; also feeds its pressed background via `color-mix()`.
 * @cssprop [--lr-dock-panel-collapse-toggle-hover-color=var(--lr-color-brand)] - Text/icon color
 *   of `collapse-toggle` on hover, reused verbatim for its pressed color too.
 * @cssprop [--lr-dock-panel-handle-hover-color=var(--lr-color-brand)] - Background of `handle` on
 *   hover and keyboard focus -- scoped separately from `collapse-toggle`'s own hover tokens above
 *   even though both default to the same brand token, since the two serve unrelated purposes
 *   (drag affordance vs. button feedback).
 * @cssprop [--lr-dock-panel-handle-active-color=color-mix(in oklab, var(--lr-dock-panel-handle-hover-color, var(--lr-color-brand)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 *   Background of `handle` while actively dragged/pressed.
 * @cssprop [--lr-dock-panel-handle-color=var(--lr-color-border)] - Resting resize line color.
 * @cssprop [--lr-dock-panel-handle-size=var(--lr-size-3px)] - Visible resize line thickness.
 * @cssprop [--lr-dock-panel-handle-hit-area=var(--lr-space-m)] - Resize target width along the
 *   panel's inner edge, inside its clipped box and over its content. Precise pointers get exactly
 *   this width, so content beside the edge stays clickable (set it to the visible line, e.g. `3px`,
 *   to give the content every pixel); coarse or hover-less pointers get at least
 *   `--lr-icon-button-size`.
 * @cssprop [--lr-dock-panel-bg=var(--lr-color-surface)] - Background of `base`.
 * @cssprop [--lr-dock-panel-border=var(--lr-border-width-thin) solid var(--lr-color-border-subtle)] -
 *   Border of `base`; `0` gives a frameless panel.
 * @cssprop [--lr-dock-panel-content-overflow=auto] - Overflow of `content`, which always fills the
 *   panel. Set `hidden` to let a slotted child with `block-size: 100%` own scrolling, such as a
 *   sticky toolbar above a virtualized list.
 * @status stable
 * @since 4.0.0
 */
export class LyraDockPanel extends LyraElement<LyraDockPanelEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    appRailItemToggle: LYRA_DEFAULT_appRailItemToggle,
    dockPanelResize: LYRA_DEFAULT_dockPanelResize,
    panelToggle: LYRA_DEFAULT_panelToggle,
    resizeValuePixels: LYRA_DEFAULT_resizeValuePixels,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Which edge of its own container the panel is docked to. `'start'`/`'end'` are logical-inline
   *  (they mirror under RTL); `'top'`/`'bottom'` are block-direction. An unknown, empty or removed
   *  value resolves to `'end'`, and a present attribute is rewritten to that resolved edge. */
  @property({ reflect: true, converter: DOCK_PANEL_PLACEMENT }) placement: LyraDockPanelEdge = 'end';

  private _extent = '280px';
  /** The current docked extent along the resize axis, as a CSS length (e.g. `"320px"`).
   *
   *  Spelled `extent`, not `size`: everywhere else in the library `size` names a tier on the
   *  shared six-step ladder (`internal/variants.ts`'s `LyraSize`), and this is an arbitrary CSS
   *  length instead. */
  @property({ converter: declaredDefaultConverter('280px') })
  get extent(): string { return this._extent; }
  set extent(value: string) {
    const old = this._extent;
    this._extent = value;
    markVetoGuardWrite(this.resizeWriteGuard);
    this.requestUpdate('extent', old);
  }
  /** Minimum resize bound, as a CSS length. */
  @property({ attribute: 'min-extent', converter: declaredDefaultConverter('160px') }) minExtent = '160px';
  /** Maximum resize bound, as a CSS length. Empty means "no explicit cap" -- the live extent of
   *  the containing element is used instead, so the panel still can't be dragged wider/taller than
   *  its container. */
  @property({ attribute: 'max-extent', converter: declaredDefaultConverter('') }) maxExtent = '';
  /** Renders the built-in collapse/expand toggle button in the panel. */
  @property({ type: Boolean, reflect: true }) collapsible = false;
  private readonly toggleWriteGuard = new VetoWriteGuard();
  private readonly toggleRequest = new ModalOpenRequest();
  private _collapsed = false;
  /** Whether the panel is collapsed to its rail size, hiding the content. Setting it directly does not fire the collapse events. */
  @property({ type: Boolean, reflect: true })
  get collapsed(): boolean { return this._collapsed; }
  set collapsed(next: boolean) {
    const old = this._collapsed;
    this._collapsed = next;
    markVetoGuardWrite(this.toggleWriteGuard);
    this.toggleRequest.coalesce(next);
    this.requestUpdate('collapsed', old);
  }
  /** When set, no drag handle renders at all and the panel is a fixed size. */
  @property({ type: Boolean, reflect: true, attribute: 'without-resize' }) withoutResize = false;
  /** Disables resizing while leaving the collapse toggle available. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  private get resizeDisabled(): boolean {
    return this.disabled || this.withoutResize;
  }

  private drag: DragState | null = null;
  private readonly resizeWriteGuard = new VetoWriteGuard();
  private resizeRequestSequence = 0;
  private renderBounds?: { minPx: number; maxPx: number };
  private renderSizePx?: number;
  private readonly dragController = new SeparatorDragController(
    this,
    (event) => this.onPointerMove(event),
    (event) => event.type === 'pointerup' ? this.onPointerUp() : this.onPointerCancel(),
  );
  private readonly contentId = nextId('dock-panel-content');
  /** Rail presence, seeded before the first render so a declaratively collapsed rail lays out as a
   *  stack from its first frame. */
  private readonly slots = new SlotPresenceController(this);
  /** The rail presence the host size was last applied with. */
  private appliedRail = false;
  /** Set by `willUpdate()` when the update is about to hide, remove or disable the focused part;
   *  `updated()` then lands focus against the freshly rendered tree. */
  private pendingFocusRelocation = false;
  /** The temporary `tabindex="-1"` that lets the host itself hold relocated focus. */
  private readonly hostTabIndex = leaseTabIndex();
  // Keeps aria-valuemax/aria-valuenow (and the %/max-extent fallback they're
  // derived from) live against a *passive* container resize -- window
  // resize, a sibling collapsing, a media query -- none of which touch any
  // reactive property here, so without this they'd otherwise only refresh
  // on the next unrelated Lit re-render.
  private containerResizeObserver?: ResizeObserver;

  override connectedCallback(): void {
    super.connectedCallback();
    this.renderBounds = undefined;
    this.renderSizePx = undefined;
    if (this.hasUpdated) this.applyHostSize();
    this.armContainerResizeObserver();
  }

  constructor() {
    super();
    // Reflect the default edge on first render.
    this.requestUpdate('placement', undefined);
    // Prose in the content scrollport has no tab stop of its own; it takes one while it overflows.
    trackScrollRegions(this, () => {
      if (this.collapsed) return [];
      const el = this.renderRoot.querySelector<HTMLElement>('[part="content"]');
      return [el && { el, name: resolveAccessibleName(this) }];
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.pendingFocusRelocation = false;
    this.endDrag();
    this.releaseHostTabIndex();
    this.containerResizeObserver?.disconnect();
    this.containerResizeObserver = undefined;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.pendingFocusRelocation = false;
    this.renderBounds = undefined;
    this.renderSizePx = undefined;
    this.endDrag();
    this.releaseHostTabIndex();
    this.containerResizeObserver?.disconnect();
    this.containerResizeObserver = undefined;
  }

  /** Creates (idempotently) and observes both the containing element and this
   *  host. The parent catches allocation changes; the host catches flex
   *  reallocation whose parent box itself did not resize. */
  private armContainerResizeObserver(): void {
    const ResizeObserverCtor = this.ownerDocument.defaultView?.ResizeObserver;
    const container = this.container;
    if (!container || !ResizeObserverCtor) return;
    this.containerResizeObserver ??= new ResizeObserverCtor(() => {
      if (!this.isConnected) return;
      if (this.drag && !this.dragSnapshotIsCurrent(this.drag)) this.endDrag();
      this.reconcileLiveExtent();
      this.requestUpdate();
    });
    this.containerResizeObserver.observe(container);
    this.containerResizeObserver.observe(this);
  }

  /** The element this panel docks to: its flat-tree parent, looking through slots. */
  private get container(): Element | null {
    let parent = flattenedParentElement(this);
    while (parent?.localName === 'slot') parent = flattenedParentElement(parent);
    return parent;
  }

  /** Read only after the first render, which created the unconditional `rail` slot. */
  private railElements(): Element[] {
    return this.renderRoot.querySelector<HTMLSlotElement>('slot[name="rail"]')!.assignedElements({ flatten: true });
  }

  /** Whether the `rail` slot holds content, so the collapsed rail lays out as a stack. */
  private get hasRail(): boolean {
    return this.slots.has('rail');
  }

  /** Focuses the first rail item, or the first focusable control inside a rail wrapper, that
   *  accepts focus; returns whether one did. */
  private focusRail(): boolean {
    for (const item of this.railElements()) {
      // The item itself first: a delegating custom element forwards focus to its own control.
      if (focusFirstAvailable([item as HTMLElement, ...collectFocusableElements(item)])) return true;
    }
    return false;
  }

  /** Focus lands on the rendered collapse toggle, else (while collapsed) on the first focusable
   *  rail item, else on the host itself. Runs after render, so it never targets a part the same
   *  update removed or misses one it added. Focus a listener already moved elsewhere is left alone. */
  private relocateFocus(): void {
    const doc = this.ownerDocument;
    const active = activeFocusFromHost(this);
    if (active && active !== doc.body && active !== doc.documentElement && !composedContains(this, active)) return;
    const toggle = this.renderRoot.querySelector<HTMLElement>('[part="collapse-toggle"]');
    if (toggle) {
      toggle.focus();
      return;
    }
    if (this.collapsed && this.focusRail()) return;
    this.focusHost();
  }

  private releaseHostTabIndex(): void {
    this.removeEventListener('blur', this.onHostBlur);
    this.hostTabIndex.release();
  }

  private onHostBlur = (event: FocusEvent): void => {
    if (event.composedPath()[0] === this) this.releaseHostTabIndex();
  };

  private focusHost(): void {
    const leased = !this.hasAttribute('tabindex');
    if (leased) this.hostTabIndex.set(this, -1);
    this.focus();
    if (!leased) return;
    // An ignored focus (an inert or hidden host) never blurs, so the lease ends right away. Read
    // from the host's own tree: a closed ancestor shadow root hides it from the document.
    if (activeFocusFromHost(this) === this) this.addEventListener('blur', this.onHostBlur);
    else this.hostTabIndex.release();
  }

  // Applied in willUpdate (before render), not updated (after render): the
  // handle's aria-valuenow is computed during render from the host's own
  // live getBoundingClientRect(), so the new inline-size/block-size has to
  // already be on the host *before* render runs, or aria-valuenow would
  // read back the size from one update cycle ago.
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const railChanged = this.hasRail !== this.appliedRail;
    this.appliedRail = this.hasRail;
    if (this.hasUpdated) {
      const focused = shadowFocusTarget(this);
      if (
        (changed.has('collapsed') && this.collapsed && this.matches(':focus-within')) ||
        ((changed.has('withoutResize') || changed.has('disabled')) && this.resizeDisabled && focused?.matches('[part="handle"]')) ||
        (changed.has('collapsible') && !this.collapsible && focused?.matches('[part="collapse-toggle"]')) ||
        (changed.has('collapsed') && !this.collapsed && this.railElements().some(item => item.matches(':focus-within')))
      ) this.pendingFocusRelocation = true;
    }
    if (
      changed.has('extent') ||
      changed.has('minExtent') ||
      changed.has('maxExtent') ||
      changed.has('collapsed') ||
      changed.has('placement')
    ) {
      if (this.drag && !this.dragSnapshotIsCurrent(this.drag)) this.endDrag();
      this.reconcileLiveExtent();
    } else {
      if (this.drag && this.resizeDisabled) this.endDrag();
      if (railChanged) this.applyHostSize();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.pendingFocusRelocation) return;
    this.pendingFocusRelocation = false;
    this.relocateFocus();
  }

  /** `'inline'` for the `start`/`end` edges (resizing changes `inline-size`), `'block'` for
   *  `top`/`bottom` (resizing changes `block-size`). */
  private get axis(): 'inline' | 'block' {
    return this.placement === 'start' || this.placement === 'end' ? 'inline' : 'block';
  }

  /** +1 or -1: which physical pointer-movement/keyboard direction *grows* the panel, folding in
   *  both which edge is pinned (the opposite edge is what's dragged) and, for the inline axis
   *  only, the current RTL-ness. */
  private get growSign(): 1 | -1 {
    if (this.placement === 'top') return 1;
    if (this.placement === 'bottom') return -1;
    const rtl = isRtl(this);
    if (this.placement === 'start') return rtl ? -1 : 1;
    return rtl ? 1 : -1; // placement === 'end'
  }

  private applyHostSize(bounds = this.resolveBoundsPx()): void {
    const value = this.collapsed
      ? 'var(--lr-dock-panel-collapsed-size, var(--_lr-dock-panel-collapsed-size))'
      : this.extent;
    if (this.axis === 'inline') {
      this.style.inlineSize = value;
      this.style.blockSize = '';
      this.style.minBlockSize = '';
      this.style.maxBlockSize = '';
      this.style.minInlineSize = this.collapsed ? this.collapsedFloor() : `${bounds.minPx}px`;
      this.style.maxInlineSize = this.collapsed ? '' : `${bounds.maxPx}px`;
    } else {
      this.style.blockSize = value;
      this.style.inlineSize = '';
      this.style.minInlineSize = '';
      this.style.maxInlineSize = '';
      this.style.minBlockSize = this.collapsed ? this.collapsedFloor() : `${bounds.minPx}px`;
      this.style.maxBlockSize = this.collapsed ? '' : `${bounds.maxPx}px`;
    }
  }

  /** A collapsed rail holding items grows to their stack; otherwise the stylesheet's rail floor applies. */
  private collapsedFloor(): string {
    return this.hasRail ? 'max-content' : '';
  }

  /** Live pixel size of the containing block along the resize axis, used both to resolve a `%`
   *  `min-extent`/`max-extent` and as the `max-extent` fallback when unset. Falls back to the viewport
   *  when there's no container (e.g. not yet connected). */
  private containerPx(): number {
    const ownerWindow = this.ownerDocument.defaultView;
    if (this.container) {
      return layoutAxisExtent(this.container, this.axis === 'inline' ? 'width' : 'height').size;
    }
    return this.axis === 'inline'
      ? ownerWindow?.innerWidth ?? 0
      : ownerWindow?.innerHeight ?? 0;
  }

  private resolveBoundsPx(containerSize = this.containerPx()): { minPx: number; maxPx: number } {
    const containerPx = Math.max(0, containerSize);
    const lengthContext = {
      host: this,
      percentBase: containerPx,
      viewportBasis: this.ownerDocument.defaultView ?? undefined,
    } as const;
    const authoredMax = Math.max(
      0,
      resolveCssLength(this.maxExtent, lengthContext) ?? containerPx
    );
    const maxPx = Math.min(containerPx, authoredMax);
    const authoredMin = Math.max(
      0,
      resolveCssLength(this.minExtent, lengthContext) ?? 0
    );
    const minPx = Math.min(authoredMin, maxPx);
    return { minPx, maxPx };
  }

  /** The panel's own current rendered size (px) along the resize axis, read straight off the
   *  live box -- this is what lets `extent` be expressed in any CSS unit and still drag/step
   *  correctly from wherever it actually rendered, with no separate unit-conversion path for the
   *  "current" value. */
  private currentSizePx(): number {
    return layoutAxisExtent(this, this.axis === 'inline' ? 'width' : 'height').size;
  }

  private resizeValueText(sizePx: number): string {
    return this.localize('resizeValuePixels', undefined, {
      value: getPlainNumberFormat(this.effectiveLocale).format(Math.round(sizePx)),
    });
  }

  private reconcileLiveExtent(): void {
    // An unrendered panel (a hidden ancestor, an inactive tab, a closed disclosure) measures a
    // zero-size container. Clamping against it would overwrite the authored extent for good, so
    // reconciliation waits for the resize observer to report the panel rendered again.
    if (this.getClientRects().length === 0) return;
    const containerPx = this.containerPx();
    const bounds = this.resolveBoundsPx(containerPx);
    this.applyHostSize(bounds);
    this.renderBounds = bounds;
    if (this.collapsed) return;

    const authoredPx = resolveCssLength(this.extent, {
      host: this,
      percentBase: containerPx,
      viewportBasis: this.ownerDocument.defaultView ?? undefined,
    });
    const renderedPx = this.currentSizePx();
    this.renderSizePx = renderedPx;
    const candidate = authoredPx ?? renderedPx;
    if (!Number.isFinite(candidate)) return;
    const clamped = Math.min(Math.max(candidate, bounds.minPx), bounds.maxPx);
    const renderedOutsideBounds =
      Number.isFinite(renderedPx) &&
      (renderedPx < bounds.minPx - 0.5 || renderedPx > bounds.maxPx + 0.5);
    if (Math.abs(candidate - clamped) <= 0.5 && !renderedOutsideBounds) return;

    const nextExtent = `${Math.round(clamped)}px`;
    if (this.extent !== nextExtent) this.extent = nextExtent;
    this.applyHostSize(bounds);
    this.renderSizePx = Math.round(clamped);
  }

  /** Computes the clamped extent a raw pixel size would resolve to, without applying it --
   *  `undefined` when it's a no-op against the current live size. Split from `applyProposal()` so
   *  a pointer or keyboard step can offer the proposed extent
   *  through the cancelable `lr-resize-request` veto before mutating anything. */
  private resolveProposal(
    px: number,
    bounds = this.resolveBoundsPx(),
    currentSizePx = this.currentSizePx(),
  ): { bounds: { minPx: number; maxPx: number }; nextExtent: string } | undefined {
    const clamped = Math.min(Math.max(px, bounds.minPx), bounds.maxPx);
    const nextExtent = `${Math.round(clamped)}px`;
    const currentExtent = `${Math.round(currentSizePx)}px`;
    if (nextExtent === currentExtent) return undefined;
    return { bounds, nextExtent };
  }

  private applyProposal(bounds: { minPx: number; maxPx: number }, nextExtent: string): void {
    this.extent = nextExtent;
    // Apply the new host size synchronously instead of waiting for Lit's
    // (microtask-batched) update cycle to reach willUpdate: currentSizePx()
    // measures the *live* box, so back-to-back steps (rapid keyboard repeat,
    // or another pointermove before a paint) must each see the size the
    // previous step just committed, not a stale pre-update box.
    this.applyHostSize(bounds);
  }

  /** Proposes `extent` through the cancelable `lr-resize-request` veto point (mirroring
   *  `lr-toggle-request`'s propose-then-commit shape) and applies it only when not
   *  `defaultPrevented`. Returns the committed extent, or `undefined` when it was not applied. */
  private requestResize(bounds: { minPx: number; maxPx: number }, extent: string): string | undefined {
    const requestSequence = ++this.resizeRequestSequence;
    const snapshot = {
      drag: this.drag,
      extent: this.extent,
      placement: this.placement,
      collapsed: this.collapsed,
      withoutResize: this.resizeDisabled,
      minExtent: this.minExtent,
      maxExtent: this.maxExtent,
      growSign: this.growSign,
      containerPx: this.drag?.containerPx ?? this.containerPx(),
    };
    let committed: string | undefined;
    requestThenCommit({
      requestDetail: Object.freeze({ extent }),
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-resize-request', detail, init),
      guard: this.resizeWriteGuard,
      commit: () => {
        const currentBounds = this.resolveBoundsPx(snapshot.containerPx);
        if (
          !this.isConnected || this.drag !== snapshot.drag || this.collapsed || this.collapsed !== snapshot.collapsed ||
          this.resizeRequestSequence !== requestSequence ||
          this.resizeDisabled || this.resizeDisabled !== snapshot.withoutResize ||
          this.extent !== snapshot.extent || this.placement !== snapshot.placement ||
          this.minExtent !== snapshot.minExtent || this.maxExtent !== snapshot.maxExtent ||
          this.growSign !== snapshot.growSign ||
          Math.abs(this.containerPx() - snapshot.containerPx) > 0.5 ||
          Math.abs(currentBounds.minPx - bounds.minPx) > 0.5 ||
          Math.abs(currentBounds.maxPx - bounds.maxPx) > 0.5
        ) {
          if (snapshot.drag && this.drag === snapshot.drag) this.endDrag();
          return;
        }
        this.applyProposal(bounds, extent);
        committed = this.extent;
      },
    });
    return committed;
  }

  private emitResize(
    type: 'lr-resize' | 'lr-resize-change',
    extent: string
  ): void {
    this.emit(type, Object.freeze({ extent }));
  }

  private dragSnapshotIsCurrent(drag: DragState): boolean {
    return (
      !this.resizeDisabled &&
      !this.collapsed &&
      this.placement === drag.placement &&
      this.axis === drag.axis &&
      this.growSign === drag.growSign &&
      this.extent === drag.expectedExtent &&
      this.minExtent === drag.minExtent &&
      this.maxExtent === drag.maxExtent &&
      Math.abs(this.containerPx() - drag.containerPx) <= 0.5
    );
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      this.resizeDisabled ||
      this.collapsed ||
      this.drag
    ) {
      return;
    }
    const handle = e.currentTarget as HTMLElement;
    if (!this.dragController.start(e, handle)) return;
    const axis = this.axis;
    const growSign = this.growSign;
    const scaleVec = layoutScale(this);
    const scale = axis === 'inline' ? scaleVec.x : scaleVec.y;
    const containerPx = this.containerPx();
    const startSizePx = this.currentSizePx();
    this.drag = {
      pointerId: e.pointerId,
      startPos: separatorCoordinate(e, axis),
      startSizePx,
      axis,
      scale,
      growSign,
      placement: this.placement,
      minExtent: this.minExtent,
      maxExtent: this.maxExtent,
      containerPx,
      bounds: this.resolveBoundsPx(containerPx),
      currentSizePx: startSizePx,
      expectedExtent: this.extent,
      finalExtent: this.extent,
      acceptedResize: false,
    };
  };

  private onPointerMove = (e: PointerEvent): void => {
    // The controller only reports the one pointer it started, whose drag is still set.
    const drag = this.drag!;
    if (
      this.resizeDisabled || this.collapsed || this.placement !== drag.placement ||
      this.axis !== drag.axis || this.growSign !== drag.growSign ||
      this.extent !== drag.expectedExtent || this.minExtent !== drag.minExtent ||
      this.maxExtent !== drag.maxExtent
    ) {
      this.endDrag();
      return;
    }
    const pos = separatorCoordinate(e, drag.axis);
    const delta = (drag.growSign * (pos - drag.startPos)) / drag.scale;
    const proposal = this.resolveProposal(drag.startSizePx + delta, drag.bounds, drag.currentSizePx);
    if (!proposal) return;
    const extent = this.requestResize(proposal.bounds, proposal.nextExtent);
    if (!extent || this.drag !== drag) return;
    drag.expectedExtent = extent;
    drag.finalExtent = extent;
    drag.currentSizePx = parseFloat(extent);
    drag.acceptedResize = true;
    this.emitResize('lr-resize', extent);
  };

  private onPointerUp = (): void => {
    const drag = this.drag!;
    const shouldCommit =
      drag.acceptedResize && this.dragSnapshotIsCurrent(drag);
    const finalExtent = drag.finalExtent;
    this.endDrag();
    if (!shouldCommit) return;
    this.emitResize('lr-resize-change', finalExtent);
  };

  private onPointerCancel = (): void => {
    this.endDrag();
  };

  private endDrag(): void {
    const pointerId = this.drag?.pointerId;
    this.drag = null;
    if (pointerId != null) this.dragController.end(pointerId);
  }

  private onHandleKeyDown = (e: KeyboardEvent): void => {
    if (this.resizeDisabled || this.collapsed || e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    // The physical "positive direction" key is always Right/Down; growSign
    // already encodes whether that direction grows or shrinks the panel for
    // the current edge + RTL-ness, exactly mirroring how onPointerMove folds
    // it into the drag delta above.
    const arrowDirection = separatorArrowDirection(e, this.axis, false);
    let proposal: { bounds: { minPx: number; maxPx: number }; nextExtent: string } | undefined;
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const { minPx, maxPx } = this.resolveBoundsPx();
      proposal = this.resolveProposal(e.key === 'Home' ? minPx : maxPx);
    } else if (arrowDirection === 1) {
      e.preventDefault();
      proposal = this.resolveProposal(
        this.currentSizePx() + this.growSign * KEYBOARD_STEP_PX
      );
    } else if (arrowDirection === -1) {
      e.preventDefault();
      proposal = this.resolveProposal(
        this.currentSizePx() - this.growSign * KEYBOARD_STEP_PX
      );
    }
    if (!proposal) return;
    const extent = this.requestResize(proposal.bounds, proposal.nextExtent);
    if (!extent) return;
    this.emitResize('lr-resize', extent);
    if (this.extent !== extent || this.collapsed || this.resizeDisabled) return;
    this.emitResize('lr-resize-change', extent);
  };

  /** Expands the panel through the cancelable `lr-toggle-request`/`lr-toggle` pair, exactly as the
   *  built-in toggle does. Returns whether the panel is expanded afterwards. */
  expand(): boolean {
    this.requestCollapsed(false);
    return !this.collapsed;
  }

  /** Collapses the panel through the cancelable `lr-toggle-request`/`lr-toggle` pair, exactly as the
   *  built-in toggle does. Returns whether the panel is collapsed afterwards. */
  collapse(): boolean {
    this.requestCollapsed(true);
    return this.collapsed;
  }

  /** Flips the fold through the cancelable `lr-toggle-request`/`lr-toggle` pair, exactly as the
   *  built-in toggle does. Returns whether the panel is expanded afterwards. */
  toggle(): boolean {
    this.requestCollapsed(!this.collapsed);
    return !this.collapsed;
  }

  /** A call from an `lr-toggle-request` listener answers that request instead of starting another. */
  private requestCollapsed(next: boolean): void {
    if (!this.toggleRequest.coalesce(next) && this.collapsed !== next) this.toggleCollapsed();
  }

  private toggleCollapsed = (): void => {
    if (this.toggleRequest.active) return;
    const previous = this.collapsed;
    const detail = () => Object.freeze({ expanded: previous });
    const commit = (): void => {
      if (this.collapsed !== previous) return;
      this.collapsed = !previous;
      this.emit('lr-toggle', detail());
    };
    let accepted = false;
    let superseded: boolean;
    let kept: boolean;
    let request: Event;
    this.toggleRequest.begin(!previous);
    try {
      request = requestThenCommit({
        requestDetail: detail(),
        emitRequest: (proposal, init: { cancelable: true }) =>
          this.emit('lr-toggle-request', proposal, init),
        guard: this.toggleWriteGuard,
        commit: () => { accepted = true; },
      });
      superseded = this.toggleRequest.superseded(!previous);
      kept = this.toggleRequest.superseded(previous);
    } finally {
      this.toggleRequest.finish();
    }
    // A listener's write commits at once and its method calls do not; the last of them decides.
    if (superseded) {
      if (this.collapsed !== previous) this.collapsed = previous;
    } else if (accepted || (kept && !request.defaultPrevented)) commit();
  };

  /** Rotation (deg) for the collapse-toggle's chevron on the `top`/`bottom` edges: it points
   *  toward the panel's pinned edge when expanded (the direction clicking it will shrink toward)
   *  and away from it when collapsed (the direction clicking it will grow toward). Direction-independent (the
   *  block axis is unaffected by `dir`), so it stays a plain JS-computed inline rotation.
   *  `start`/`end` mirroring, which DOES depend on `dir`, is a live `:dir(rtl)` CSS rule on
   *  `[part="collapse-toggle"] .chevron` instead (dock-panel.styles.ts) so an ancestor `dir` flip
   *  repaints it with no re-render needed -- returns `undefined` for those two edges so the
   *  template leaves no competing inline `transform` behind. */
  private get topBottomChevronDeg(): number | undefined {
    if (this.placement === 'top') return this.collapsed ? 90 : -90;
    if (this.placement === 'bottom') return this.collapsed ? -90 : 90;
    return undefined;
  }

  private handleTemplate(): TemplateResult | typeof nothing {
    if (this.resizeDisabled || this.collapsed) return nothing;
    const { minPx, maxPx } = this.renderBounds ?? this.resolveBoundsPx();
    const nowPx = Math.min(Math.max(this.renderSizePx ?? this.currentSizePx(), minPx), maxPx);
    // hit-area-exempt: a drag-handle separator (role="separator",
    // mouse-drag/arrow-key resize), not a tap-to-activate icon button: the
    // visible bar stays a slim 3px while [part='handle']::before (see
    // dock-panel.styles.ts) widens the real pointer-capture hit-slop, which
    // the base's overflow clip limits to the panel's own edge (coarse-floored).
    return html`<div
      part="handle"
      role="separator"
      aria-label=${resolveAccessibleName(this, this.localize('dockPanelResize'))}
      aria-orientation=${this.axis === 'inline' ? 'vertical' : 'horizontal'}
      aria-valuenow=${Math.round(nowPx)}
      aria-valuetext=${this.resizeValueText(nowPx)}
      aria-valuemin=${Math.round(minPx)}
      aria-valuemax=${Math.round(maxPx)}
      tabindex="0"
      @pointerdown=${this.onPointerDown}
      @keydown=${this.onHandleKeyDown}
    ></div>`;
  }

  /** One constant name for both states (`aria-expanded` carries the state), qualified by the
   *  host's own accessible name when it has one so several docked panels stay distinguishable. */
  private collapseToggleName(): string {
    const label = resolveAccessibleName(this);
    return label === undefined
      ? this.localize('panelToggle')
      : this.localize('appRailItemToggle', undefined, { label });
  }

  private collapseToggleTemplate(): TemplateResult | typeof nothing {
    if (!this.collapsible) return nothing;
    return html`<button
      part="collapse-toggle"
      type="button"
      aria-expanded=${this.collapsed ? 'false' : 'true'}
      aria-controls=${this.contentId}
      aria-label=${this.collapseToggleName()}
      @click=${this.toggleCollapsed}
    >${renderInertPresentation(html`<slot name=${this.collapsed ? 'expand-icon' : 'collapse-icon'}
        ><span
          class="chevron"
          style=${styleMap(this.topBottomChevronDeg === undefined ? { display: 'inline-flex' } : {
                display: 'inline-flex',
                transform: `rotate(${this.topBottomChevronDeg}deg)`,
              })}
          >${chevronIcon()}</span
        ></slot
      >`)}</button>`;
  }

  override render(): TemplateResult {
    // Bound flush: an inherited preserving white-space would render indentation as line boxes.
    return html`<div part="base" ?data-rail=${this.collapsed && this.hasRail}
      ><div part="content" id=${this.contentId} ?hidden=${this.collapsed}><slot></slot></div
      >${this.handleTemplate()}${this.collapseToggleTemplate()}<div part="rail" ?hidden=${!this.collapsed}
        ><slot name="rail"></slot></div
    ></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-dock-panel': LyraDockPanel;
  }
}
