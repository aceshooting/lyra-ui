import {
  OWNED_PANEL_ATTRIBUTES,
  claimPanel,
  decorateOwnedPanels,
  releasePanelClaim,
  snapshotPanelOwnership,
  panelProjectionChanged,
  restorePanelOwnership,
  type PanelOwnershipSnapshot,
} from './multi-split-panel-ownership.js';
import {
  collapsedPanelIndexes,
  loadPersistedPanelLayout,
  NO_COLLAPSED_PANELS,
  panelIdsFor,
  persistedPanelLayout,
  rebalancePanelSizes,
  reconcileIdentitySizes,
  redistributePanelSizes,
  resolveDefaultPanelSizes,
  targetCollapsedPanelIds,
} from './multi-split-panel-layout.js';
import {
  clampMultiSplitPair,
  computeDividerValueRange,
  hasMinPxConstraint,
  hasPixelConstraint,
  MultiSplitGutterObserver,
  resolveMultiSplitConstraintBounds,
  type ConstraintResolution,
  type LyraMultiSplitConstraintIssueDetail,
  type LyraMultiSplitPanelConstraint,
} from './multi-split-constraints.js';
import {
  MultiSplitFloatingDrawerController,
  type LyraMultiSplitCollapsePaneOptions,
} from './multi-split-floating-drawer.js';
import { KEYBOARD_STEP, MultiSplitResizeController } from './multi-split-resize.js';
import { nativeModalCarrierStyles } from '../../../internal/native-modal-carrier.styles.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type TemplateResult, type PropertyDeclaration, type PropertyValues } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property, query } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteRange } from '../../../internal/numbers.js';
import { OwnedMutationObserver, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import {
  CollapseBreakpointController,
  OrientationBreakpointController,
  type BreakpointBasis,
} from '../../../internal/orientation-breakpoint.js';
import { writePersistedState } from '../../../internal/persisted-state.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import { literalSetConverter, blankNumberConverter, type LiteralSetConverter } from '../../../internal/converters.js';
import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import { styles } from './multi-split.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_resizeDivider, LYRA_DEFAULT_resizeValuePercent } from '../../../internal/default-strings/layout.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraMultiSplitConstraintIssueDetail,
  LyraMultiSplitConstraintIssueReason,
  LyraMultiSplitPanelConstraint,
} from './multi-split-constraints.js';
export type { LyraMultiSplitCollapsePaneOptions } from './multi-split-floating-drawer.js';

const DEFAULT_RAIL_WIDTH = '3.5rem';

/** A collection property's value, or a frozen empty array for anything that is not an array
 *  (`null`, `undefined`, a record, a `Map`/`Set`): every reader indexes and iterates it. */
function arrayOrEmpty<T>(value: unknown): readonly T[] {
  return Array.isArray(value) ? (value as readonly T[]) : Object.freeze([]);
}

/** Which pane (if any) participates in responsive collapse (see `collapse`). */
export type LyraMultiSplitCollapseMode = 'start' | 'end' | 'none';

// Removing an attribute, or an unknown attribute value, restores the declared default.
const ORIENTATION = literalSetConverter<LyraOrientation>(['horizontal', 'vertical'], 'horizontal');
const NARROW_ORIENTATION = literalSetConverter<LyraOrientation>(['horizontal', 'vertical'], 'vertical');
const BREAKPOINT_BASIS = literalSetConverter<BreakpointBasis>(['container', 'viewport'], 'container');
const COLLAPSE_MODE = literalSetConverter<LyraMultiSplitCollapseMode>(['start', 'end', 'none'], 'none');

/** The collapsing pane's current responsive state — `'wide'` is the normal
 *  drag-resizable percent layout (identical to `collapse="none"`); `'rail'`
 *  clamps it to `railWidth`; `'floating'` lifts it out of the flex flow as an
 *  overlay above the other pane. */
export type LyraMultiSplitCollapseState = 'wide' | 'rail' | 'floating';

/** What can be *assigned* to `collapseState` -- `'auto'` is a write-only
 *  sentinel; see the `collapseState` accessor doc. */
export type LyraMultiSplitCollapseStateInput =
  | LyraMultiSplitCollapseState
  | 'auto';

export interface LyraMultiSplitCollapseChangeDetail {
  readonly state: LyraMultiSplitCollapseState;
}

export interface LyraMultiSplitPanelCollapseChangeDetail {
  /** The `panel-id` of the panel that was folded or unfolded. */
  readonly panelId: string;
  /** Whether that panel is now collapsed to its rail. */
  readonly collapsed: boolean;
  /** Every currently collapsed panel's `panel-id`, in DOM order. */
  readonly collapsedPanels: readonly string[];
  /** The settled `sizes` after the freed or reclaimed share was redistributed. */
  readonly sizes: readonly number[];
}

export interface LyraMultiSplitToggleDetail {
  /** Whether the floating drawer is (or, on a cancelable proposal, would be) open. */
  readonly expanded: boolean;
}

export interface LyraMultiSplitResizeDetail {
  readonly sizes: readonly number[];
}

export interface LyraMultiSplitOrientationChangeDetail {
  readonly orientation: LyraOrientation;
}

export interface LyraMultiSplitEventMap {
  'lr-resize-request': CustomEvent<LyraEventDetailSnapshot<LyraMultiSplitResizeDetail>>;
  'lr-resize': CustomEvent<LyraEventDetailSnapshot<LyraMultiSplitResizeDetail>>;
  'lr-resize-change': CustomEvent<LyraEventDetailSnapshot<LyraMultiSplitResizeDetail>>;
  'lr-multi-split-collapse-change': CustomEvent<LyraMultiSplitCollapseChangeDetail>;
  'lr-multi-split-panel-collapse-change': CustomEvent<LyraEventDetailSnapshot<LyraMultiSplitPanelCollapseChangeDetail>>;
  'lr-toggle-request': CustomEvent<LyraMultiSplitToggleDetail>;
  'lr-toggle': CustomEvent<LyraMultiSplitToggleDetail>;
  'lr-multi-split-constraints-invalid': CustomEvent<LyraMultiSplitConstraintIssueDetail>;
  'lr-multi-split-orientation-change': CustomEvent<LyraMultiSplitOrientationChangeDetail>;
}
/**
 * `<lr-multi-split>` — resizable panels for dashboard layouts. Direct light-DOM
 * children are the panels; a divider is auto-inserted between each pair. Give every panel a
 * unique, nonempty, whitespace-stable `panel-id` when using `storageKey`: persistence records `panelId`/size pairs,
 * so reordered or replaced panels recover the size belonging to their business identity instead
 * of whichever panel happens to occupy the old array index. Missing or duplicate identities fail
 * persistence closed while leaving the live, non-persisted split usable.
 * In a fixed block allocation, each direct panel is a scroll container
 * (`min-block-size: 0; overflow: auto`) so long content stays within the
 * split instead of escaping into following content. Set an individual
 * panel's own `overflow` when it needs a different scrolling surface.
 * The floating drawer enters the browser top layer while retaining this split's allocation.
 * An intrinsically sized split reserves its opening block-size footprint until the drawer closes;
 * definite parent allocations, scrolling, and resizing continue to position the same pane tree.
 *
 * Optionally, one pane can opt in to responsive collapse via `collapse`
 * (`"start"`/`"end"`, default `"none"` — no behavior change when unset): as
 * the split's own container narrows past `railBreakpoint` that pane clamps
 * to a fixed `railWidth`, and past the narrower `floatBreakpoint` it instead
 * becomes an absolutely-positioned overlay "floating card" above the other
 * pane. Both breakpoints accept a bare pixel number or a CSS length
 * (`px`/`rem`/`em`), and `collapseBreakpointBasis="viewport"` measures them
 * against the viewport via `matchMedia` instead of this component's own
 * allocation. This component only handles the width-collapse mechanics and
 * signals the current state — via the `collapseState`-derived
 * `data-collapse-state` attribute (set on both the host and the collapsing
 * panel itself) and the `lr-multi-split-collapse-change` event — it renders no
 * icon-only/collapsed UI of its own; slotted content is expected to adapt to
 * its own clamped width (e.g. via its own container query).
 *
 * `collapseState` is a public accessor with force/auto semantics mirroring
 * `<lr-app-rail>`'s `mode`: it's normally derived automatically from the
 * measured container width (via a `ResizeObserver` on `[part="base"]`)
 * whenever it crosses `railBreakpoint`/`floatBreakpoint`, but assigning it a
 * concrete `'wide'`/`'rail'`/`'floating'` value pins it there and stops that
 * automatic tracking — useful for a consumer-driven toggle (e.g. a button
 * that forces `'floating'` regardless of width). Assigning the write-only
 * `'auto'` sentinel releases the pin and immediately re-derives the state
 * from the current measured width, resuming automatic tracking. `'auto'` is
 * never a value this getter returns. `expandPane()`/`collapsePane()`/`togglePane()` drive the
 * same two mechanisms semantically -- each picks the drawer or the pin according to the pane's
 * current band, so a consumer-built trigger no longer has to branch on `collapseState`
 * itself -- and `releasePinOnBreakpoint` opts a pin in to releasing itself when the band or
 * the effective orientation moves on, instead of leaking into the next layout.
 * While `collapse="none"` or fewer than two direct panels exist, the public
 * and reflected effective state is always `'wide'`: a forced rail/floating
 * intent is retained privately for a later eligible pane but cannot emit,
 * render a backdrop, acquire focus/scroll-lock ownership, or project panel
 * markers. Enabling/disabling an eligible pane is itself an effective state
 * transition; disabling closes `open` and releases overlay/focus ownership.
 *
 * The `'floating'` state is a hidden-by-default drawer, gated by `open`
 * (mirrors `<lr-app-rail>`'s mobile overlay): while `collapseState` is
 * `'floating'` and `open` is `false` (the default), the collapsing panel
 * renders nothing — `hidden`, out of the accessibility tree, not just
 * visually hidden — instead of an always-visible overlay card. Setting `open = true` reveals it as a
 * focus-trapped floating panel with a `[part="backdrop"]` scrim; Escape or a
 * backdrop click proposes a cancelable close before changing `open`. Every sibling pane behind the drawer is inert for the
 * same interval, while the floating pane is the shared overlay manager's modal root. `open` is preserved (not reset)
 * while `collapseState` isn't `'floating'`, but no drawer chrome renders
 * until it is again — except that leaving `'floating'` while `open` is
 * `true` (a breakpoint crossing back to `'wide'`/`'rail'`, or a forced
 * reassignment) also closes it, the same way `<lr-app-rail>` closes its
 * mobile overlay when leaving `'mobile'` while open. Whether the drawer is
 * open or closed, the divider beside the floating pane releases its gutter
 * and hairline, so the other pane(s) take the full track.
 *
 * Separately, any panel -- not only an edge pane, and at any container width -- can be folded
 * to a narrow rail strip by a host control through `collapsedPanels` or
 * `collapsePanel()`/`expandPanel()`/`togglePanel()`, keyed by `panel-id`. The folded panel keeps
 * rendering (the host draws its strip content: a rotated label, an expand button) while its share
 * moves to the open panels within their `panelConstraints`, the dividers beside it keep resizing
 * its open neighbours, and the collapsed set persists with the sizes under `storageKey`. The
 * responsive pane above is independent of it: while that pane is `'rail'`/`'floating'` its own
 * state governs it, and a per-panel fold of the same panel resumes once it is `'wide'` again.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-multi-split
 * @event lr-resize-request - A cancelable proposed `sizes` change from a divider drag or keyboard
 *   step. Call `preventDefault()` to keep `sizes` and persistence unchanged. Not fired when a
 *   consumer sets `sizes` directly. `detail: { sizes }` (`LyraMultiSplitResizeDetail`).
 * @event lr-resize - `detail: { sizes }`, fired on every drag movement that changes sizes and every
 *   keyboard step after `sizes` is assigned. Non-cancelable; not fired when a consumer sets
 *   `sizes` directly.
 * @event lr-resize-change - `detail: { sizes }`, fired once after each keyboard step and once on
 *   pointer release after a drag that changed sizes, right after the settled sizes persist. Like the
 *   other resize events it bubbles composed, so a listener on an ancestor split should ignore
 *   events whose `target` is not the split itself.
 * @event lr-multi-split-collapse-change - `detail: { state }` (`LyraMultiSplitCollapseChangeDetail`),
 *   fired whenever the responsive `collapseState` actually transitions between
 *   `'wide'`/`'rail'`/`'floating'` — whether from a breakpoint crossing or an
 *   explicit `collapseState` assignment or collapse feature enable/disable.
 *   Fired AFTER the collapsing panel is decorated for the new state: its
 *   `data-collapse-state` marker, the `hidden` flag of the closed drawer and
 *   its owned inline sizing are all applied first, so a listener can read the
 *   panel synchronously inside its own handler instead of deferring past
 *   `updateComplete`. Focus is also moved out of a pane the new state hides or
 *   clamps before the event fires.
 *   Forced writes while no eligible collapsing pane exists are inert and do
 *   not fire. Not fired for a redundant reassignment to the state already in
 *   effect.
 * @event lr-multi-split-panel-collapse-change - `detail: { panelId, collapsed, collapsedPanels,
 *   sizes }` (`LyraMultiSplitPanelCollapseChangeDetail`), fired when `collapsePanel()`,
 *   `expandPanel()` or `togglePanel()` folds or unfolds a panel, after the redistributed `sizes`
 *   are applied and persisted and the panel's `data-panel-collapsed` marker is set. Not fired when
 *   a consumer assigns `collapsedPanels` (or `sizes`) directly, nor when a stored layout restores.
 * @event lr-toggle-request - Cancelable proposal before an interactive overlay state change.
 *   Detail carries the proposed `expanded` state. Direct property writes and
 *   forced responsive closes do not propose an interactive change.
 * @event lr-toggle - Non-cancelable notification after an accepted or forced overlay change.
 *   Detail carries the resulting `expanded` state.
 * @event lr-multi-split-constraints-invalid - `detail: LyraMultiSplitConstraintIssueDetail`,
 *   fired once per configuration when the configured panel minimums/maximums cannot describe a
 *   layout that fits the track (resizing the container does not repeat it). The splitter rejects that infeasible set for
 *   interaction and falls back to a normalized percent minimum.
 * @event lr-multi-split-orientation-change - `detail: { orientation }`, fired when an enabled
 *   `orientationBreakpoint` changes the effective resize/layout axis.
 * @slot - Panels to arrange side by side (or stacked, when `orientation="vertical"`); each direct child becomes one resizable panel. Set a unique nonempty, whitespace-stable `panel-id` on every panel when using persistence.
 * @csspart base - The flex layout wrapper (`position: relative`, so the `'floating'` collapse state can anchor to it).
 * @csspart divider - Each `role="separator"` between two panels. `aria-valuenow` is the leading
 *   panel's percentage; `aria-valuemin`/`aria-valuemax` are that divider's currently achievable
 *   range, bounded by both adjacent panels' effective constraints and their current combined
 *   share (not whole-track bounds). Home/End move directly to those achievable extremes. Carries
 *   `aria-disabled="true"` and is drag/keyboard-inert
 *   while its adjacent panel is collapsed (`'rail'`/`'floating'`). While that panel is `'floating'`
 *   the divider also takes no track and paints no line, but stays focusable as the collapse-focus
 *   fallback; beside a `'rail'` panel it keeps both. Beside a per-panel collapsed panel (see
 *   `collapsedPanels`) a divider instead resizes the nearest open panel on each side, and
 *   `aria-valuenow` reports that leading open panel; it is disabled only when one side has no
 *   open panel left.
 * @csspart backdrop - The `'floating'` drawer's scrim. Only rendered while `collapseState === 'floating'` and `open`.
 * @cssprop [--lr-multi-split-overlay-color=var(--lr-color-overlay)] - The `'floating'` drawer scrim's color, applied to `[part="backdrop"]`.
 * @cssprop [--lr-multi-split-divider-target-size=max(var(--lr-icon-button-size),var(--lr-size-3px))] -
 *   The real layout gutter reserved for each divider along the resize axis, except beside a
 *   `'floating'` pane. The narrow visual rule is centered inside this owned track, so the target
 *   never overlaps either adjacent panel.
 * @cssprop [--lr-multi-split-divider-thickness=var(--lr-size-3px)] - The painted hairline's own
 *   thickness, independent of `--lr-multi-split-divider-target-size` above -- retuning either one
 *   never changes the other, so the WCAG 2.5.8 pointer target can never be shrunk by a thinner or
 *   thicker visual line.
 * @cssprop [--lr-multi-split-divider-color=var(--lr-color-border)] - The divider hairline's
 *   resting color.
 * @cssprop [--lr-multi-split-divider-hover-color=var(--lr-color-brand)] - The divider hairline's
 *   color on hover.
 * @cssprop [--lr-multi-split-divider-active-color=color-mix(in oklab,var(--lr-color-brand),var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 *   The divider hairline's color while a resize gesture is pressed (pointer capture holds this
 *   through the whole drag).
 * @cssprop [--lr-multi-split-collapsed-panel-size=var(--lr-size-2-5rem)] - The rail a per-panel
 *   collapsed panel (`collapsedPanels`) clamps to along the resize axis: its inline size in a
 *   horizontal split, its block size in a vertical one. Set it on the split or an ancestor.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-highest)] - Shared modal surface
 *   family fill of the open `'floating'` drawer, shared with the other modal drawers.
 * @cssprop [--lr-overlay-shadow-modal=var(--lr-shadow-l)] - Shared modal elevation of the open
 *   `'floating'` drawer.
 * @cssprop [--lr-multi-split-floating-panel-inset=0] - The `'floating'` drawer's distance from
 *   `[part="base"]`'s edges, applied to both block insets and to whichever logical inline edge
 *   `collapse` anchors the drawer to. Unset, the drawer stays flush with the container exactly as
 *   before; set once, it insets on all three anchored edges (the free inline edge stays governed
 *   by the panel's own width).
 * @cssprop --lr-multi-split-floating-panel-inline-size - Overrides the `'floating'` collapse
 *   state's overlay card `inline-size`, which otherwise mirrors its own live `sizes[i]` percent
 *   (i.e. what it renders at in the `'wide'` state). Unset, geometry follows that percent; set, it wins over that percent without needing `!important` against the
 *   live-synced inline style.
 * @status stable
 * @since 9.0.0
 */
export class LyraMultiSplit extends LyraElement<LyraMultiSplitEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    resizeDivider: LYRA_DEFAULT_resizeDivider,
    resizeValuePercent: LYRA_DEFAULT_resizeValuePercent,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['sizes', 'defaultSizes', 'panelConstraints', 'collapsedPanels']);

  static override styles = [LyraElement.styles, nativeModalCarrierStyles, styles];
  // Count writes to catch proposal listeners that change a value and then restore it.
  private toggleProposalDepth = 0;
  private toggleProposalMutationVersion = 0;
  #forcedCloseVersion = 0;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-resize-request',
    'lr-resize',
    'lr-resize-change',
    'lr-multi-split-panel-collapse-change',
  ]);

  // Reflect the effective state while the custom accessor owns pinning and automatic tracking.
  static override properties = {
    collapseState: {
      reflect: true,
      attribute: 'collapse-state',
      noAccessor: true,
    },
  };

  #sizesValue: readonly number[] = [];
  /** Live panel sizes as percentages of the container, one per panel in order. Empty until
   *  initialized. A value that is not an array reads as empty, which re-initializes the layout. */
  @property({ attribute: false })
  get sizes(): readonly number[] {
    return this.#sizesValue;
  }
  set sizes(value: readonly number[]) {
    const old = this.#sizesValue;
    this.#sizesValue = arrayOrEmpty<number>(value);
    this.requestUpdate('sizes', old);
  }
  /** Initialization-only size fallback, below valid persistence and above equal distribution. Later
   *  assignments never overwrite live resize state. Each entry is either a plain number (percent of the container) or a CSS length string (`'200px'`,
   *  `'20%'`, `'3rem'`) resolved against the measured container before percent-space validation --
   *  see `resolveDefaultSizes()`. Initialization runs on the first update (not synchronously on
   *  connection), so same-turn framework property bindings and `storageKey` persistence participate
   *  before the layout becomes live. A pure-number array is validated unchanged (an array that does
   *  not sum to ~100 is still rejected), and an entry that is neither a number nor a string rejects
   *  the whole array. A value that is not an array reads as empty. */
  @property({ attribute: false })
  get defaultSizes(): readonly (number | string)[] {
    return this.#defaultSizesValue;
  }
  set defaultSizes(value: readonly (number | string)[]) {
    const old = this.#defaultSizesValue;
    this.#defaultSizesValue = arrayOrEmpty<number | string>(value);
    this.requestUpdate('defaultSizes', old);
  }
  #defaultSizesValue: readonly (number | string)[] = [];
  /** Minimum size of each panel, in percent of the container; a non-finite value falls back to
   *  `10` and a negative one clamps to `0`. */
  @property({ converter: blankNumberConverter(10) }) min = 10;
  /** Direction the panels are laid out: `horizontal` places them side by side, `vertical` stacks
   *  them. An unsupported attribute value or property write falls back to `horizontal`, and the
   *  reflected attribute is repaired to match. */
  @property({ reflect: true, converter: ORIENTATION })
  get orientation(): LyraOrientation {
    return this.orientationValue;
  }
  set orientation(value: LyraOrientation) {
    this.#setClosedSet('orientation', 'orientation', ORIENTATION, value);
  }
  private orientationValue: LyraOrientation = 'horizontal';
  /** Opt-in inline-size breakpoint for this component's *own* measured allocation. Below it,
   *  `narrowOrientation` becomes effective. Unset by default — the whole responsive-orientation
   *  feature (and its `ResizeObserver`) is off, and `effectiveOrientation` just tracks
   *  `orientation`.
   *
   *  Accepts a bare pixel number (`900`, `orientation-breakpoint="900"` — the original form) or a
   *  CSS length string: `'900px'`, `'56.25rem'`, `'3em'`. Under the default
   *  `orientationBreakpointBasis="container"`, `rem` resolves against the *document root*'s
   *  computed font size — the rule a `@container` query follows, not a `@media` query's — and `em`
   *  against this element's own computed font size. The length is re-resolved on every measurement,
   *  never cached at first render, so a root font-size change moves the crossing width with no
   *  invalidation step. To stay in step with a sibling `@media (max-width: 56.25rem)` rule, use
   *  `orientationBreakpointBasis="viewport"`, which hands the length to the browser instead; see
   *  that property for why the two resolve `rem` differently.
   *
   *  Anything else — `''`, `'auto'`, garbage, a non-finite number, and deliberately `%`/`vw`/`vh`/
   *  `calc()` (which would mix reference boxes against an element-relative measurement) — behaves
   *  exactly as unset. Set `orientationBreakpointBasis="viewport"` for a viewport-relative
   *  breakpoint instead. */
  @property({ attribute: 'orientation-breakpoint' }) orientationBreakpoint?:
    | number
    | string;
  /** Which box `orientationBreakpoint` measures. `'container'` (the default) observes this
   *  component's own `[part="base"]` inline size via `ResizeObserver`, comparing strictly `<`.
   *  `'viewport'` instead evaluates `matchMedia('(max-width: <breakpoint>)')`, which is inclusive
   *  (`<=`) — native `max-width` semantics, deliberately, so the crossing point matches a CSS
   *  `@media` rule authored with the same length exactly.
   *
   *  Use `'viewport'` when two siblings in one row must flip together at a shared breakpoint: a row
   *  that stacks via a pure-CSS `@media` rule makes each sibling's own width non-monotonic across
   *  the transition, so no self-measured threshold can express it. `'viewport'` also lets the
   *  browser resolve a `rem` breakpoint with real `@media` semantics, keeping it in step with such
   *  a rule across browser zoom and user font-size preferences. Any other value behaves as
   *  `'container'`. */
  @property({ reflect: true, attribute: 'orientation-breakpoint-basis', converter: BREAKPOINT_BASIS })
  get orientationBreakpointBasis(): BreakpointBasis {
    return this.orientationBreakpointBasisValue;
  }
  set orientationBreakpointBasis(value: BreakpointBasis) {
    this.#setClosedSet('orientationBreakpointBasis', 'orientation-breakpoint-basis', BREAKPOINT_BASIS, value);
  }
  private orientationBreakpointBasisValue: BreakpointBasis = 'container';
  /** Layout/resize axis used below `orientationBreakpoint`; any other value behaves as `vertical`. */
  @property({ reflect: true, attribute: 'narrow-orientation', converter: NARROW_ORIENTATION })
  get narrowOrientation(): LyraOrientation {
    return this.narrowOrientationValue;
  }
  set narrowOrientation(value: LyraOrientation) {
    this.#setClosedSet('narrowOrientation', 'narrow-orientation', NARROW_ORIENTATION, value);
  }
  private narrowOrientationValue: LyraOrientation = 'vertical';
  /** When set, this instance's panel sizes are persisted to `localStorage`, keyed by this value
   *  plus each panel's identity (`panel-id`), and restored on the next mount. A missing, blank,
   *  whitespace-unstable or duplicate `panel-id` fails persistence closed rather than falling back
   *  to DOM order. Initialization-time precedence, highest first: an already-valid `sizes` binding (an
   *  explicit authored layout for THIS mount always wins and is never silently replaced), then a
   *  valid persisted layout, then `defaultSizes`, then equal distribution. Restoring persisted
   *  state never fires an event -- read `sizes` after the component's first update to observe it. */
  @property({ attribute: 'storage-key' }) storageKey?: string;
  /** Optional px and/or percent min/max per panel, index-aligned with `sizes`. A
   *  `null`/missing entry leaves that panel purely percent-based (the
   *  existing `min`-only behavior). `sizes`, the `lr-resize` payload, and
   *  localStorage persistence stay percent-based regardless — only the
   *  effective clamp bounds change for a constrained panel. Feasible pixel minimums survive flex
   *  shrink after divider gutters. When those floors cannot fit, panels share the remaining space
   *  proportionally instead of overflowing; percentage state remains unchanged. Gutter geometry
   *  follows the actual divider, including live font-unit and token changes. */
  @property({ attribute: false })
  get panelConstraints(): readonly (LyraMultiSplitPanelConstraint | null)[] {
    return this.#panelConstraintsValue;
  }
  set panelConstraints(value: readonly (LyraMultiSplitPanelConstraint | null)[]) {
    const old = this.#panelConstraintsValue;
    this.#panelConstraintsValue = arrayOrEmpty<LyraMultiSplitPanelConstraint | null>(value);
    this.requestUpdate('panelConstraints', old);
  }
  #panelConstraintsValue: readonly (LyraMultiSplitPanelConstraint | null)[] = [];
  /** Opts a pane in to responsive collapse: `'start'` is the first light-DOM
   *  panel (index 0), `'end'` is the last. Both are LOGICAL positions, same
   *  as CSS `inset-inline-start`/`-end` — see the `collapsingIndex` getter
   *  for why that already resolves to the same physical index under RTL for
   *  this component (panels are never re-`order`ed for RTL, only the drag
   *  delta sign mirrors). Default `'none'`: none of the collapse behavior
   *  below applies, and any other value behaves as `'none'`. */
  @property({ reflect: true, converter: COLLAPSE_MODE })
  get collapse(): LyraMultiSplitCollapseMode {
    return this.collapseValue;
  }
  set collapse(value: LyraMultiSplitCollapseMode) {
    this.#setClosedSet('collapse', 'collapse', COLLAPSE_MODE, value);
  }
  private collapseValue: LyraMultiSplitCollapseMode = 'none';
  /** Fixed CSS length the collapsing pane clamps to in the `'rail'` state. Removing the attribute,
   *  or assigning a blank or non-string value, restores the `3.5rem` default. */
  @property({ attribute: 'rail-width' })
  get railWidth(): string {
    return this.#railWidthValue;
  }
  set railWidth(value: string) {
    const old = this.#railWidthValue;
    this.#railWidthValue = typeof value === 'string' && value.trim() !== '' ? value : DEFAULT_RAIL_WIDTH;
    this.requestUpdate('railWidth', old);
  }
  #railWidthValue = DEFAULT_RAIL_WIDTH;
  /** Width below which the collapsing pane switches from its normal percent width to the fixed
   *  `railWidth` (`'rail'` state). Must stay above `floatBreakpoint` — an inverted pair is
   *  sanitized by raising this one to match, which collapses the `'rail'` band away rather than
   *  leaving a wide container reported as collapsed.
   *
   *  Accepts a bare pixel number (`640`, `rail-breakpoint="640"` — the original form) or a CSS
   *  length string: `'640px'`, `'68.75rem'`, `'3em'`. Under the default
   *  `collapseBreakpointBasis="container"` this is compared against this component's own measured
   *  `[part="base"]` inline size, strictly `<`, and `rem` resolves against the *document root*'s
   *  computed font size (a `@container` query's rule, not a `@media` query's) while `em` resolves
   *  against this element's own. The length is re-resolved on every measurement, never cached, so
   *  a root font-size change moves the crossing width with no invalidation step.
   *
   *  Anything the grammar rejects — `''`, `'auto'`, garbage, a non-finite number, and deliberately
   *  `%`/`vw`/`vh`/`calc()`/`var()` — falls back to the `640` default rather than switching the
   *  feature off (unlike `orientationBreakpoint`, this breakpoint has a documented default to fall
   *  back to). A negative length is floored at `0`, i.e. never crossed.
   *
   *  Default: `640`. */
  @property({ attribute: 'rail-breakpoint' }) railBreakpoint:
    | number
    | string = 640;
  /** Width below which the collapsing pane instead becomes an absolutely-positioned overlay above
   *  the other pane (`'floating'` state). Same accepted forms, basis, and sanitization as
   *  `railBreakpoint`; an unparseable value falls back to the `400` default.
   *
   *  Default: `400`. */
  @property({ attribute: 'float-breakpoint' }) floatBreakpoint:
    | number
    | string = 400;
  /** Which box `railBreakpoint`/`floatBreakpoint` measure. `'container'` (the default) observes
   *  this component's own `[part="base"]` inline size via `ResizeObserver`, comparing strictly `<`.
   *  `'viewport'` instead evaluates `matchMedia('(max-width: <breakpoint>)')` for each of the two
   *  thresholds, which is inclusive (`<=`) — native `max-width` semantics, deliberately, so the
   *  crossing point matches a CSS `@media` rule authored with the same length exactly. Switching
   *  basis therefore shifts each crossing point by 1px (the same trade-off
   *  `orientationBreakpointBasis` already makes).
   *
   *  Use `'viewport'` to collapse in step with a page-level responsive layout — e.g. a shell whose
   *  own `@media` rules restack at the same width — rather than with this split's own allocation.
   *  `'viewport'` also lets the browser resolve a `rem` breakpoint with real `@media` semantics
   *  (against the *initial* font size, ignoring an `html { font-size }` override), keeping it in
   *  step with such a rule.
   *
   *  Both bands are classified from both queries together on every change, so a fast resize that
   *  crosses both thresholds at once still lands on one correct state and fires
   *  `lr-multi-split-collapse-change` once. Under `'viewport'` basis the first paint is already correct —
   *  no `ResizeObserver` round-trip — and the initial state is not announced as a transition.
   *
   *  Any other value behaves as `'container'`.
   *
   *  Default: `'container'`. */
  @property({ reflect: true, attribute: 'collapse-breakpoint-basis', converter: BREAKPOINT_BASIS })
  get collapseBreakpointBasis(): BreakpointBasis {
    return this.collapseBreakpointBasisValue;
  }
  set collapseBreakpointBasis(value: BreakpointBasis) {
    this.#setClosedSet('collapseBreakpointBasis', 'collapse-breakpoint-basis', BREAKPOINT_BASIS, value);
  }
  private collapseBreakpointBasisValue: BreakpointBasis = 'container';
  /** Opts a pinned `collapseState` (see that accessor's force/auto contract) in to releasing
   *  itself when the layout it was made for is gone: either the measured collapse band changes to
   *  a different one than the pin was created in, or `effectiveOrientation` crosses
   *  `orientationBreakpoint`. The pin is dropped exactly as if `'auto'` had been assigned, and the
   *  state re-derives from the current measurement, firing `lr-multi-split-collapse-change` if that
   *  is an actual transition.
   *
   *  Default `false`, which is the pre-existing behavior: a pin survives every band and orientation
   *  change until a consumer assigns `'auto'`. Opt in when a pin is meant for one layout only --
   *  e.g. a rail pinned for a wide dashboard that must not leak into the narrow, drawer-based
   *  layout, which otherwise has to be undone by hand from an `lr-multi-split-collapse-change` or
   *  `lr-multi-split-orientation-change` listener. Re-measuring the SAME band never releases a
   *  pin, so an ordinary resize inside one band leaves it alone. */
  @property({ type: Boolean, reflect: true, attribute: 'release-pin-on-breakpoint' })
  releasePinOnBreakpoint = false;
  /** Whether the `'floating'` collapse state's drawer is shown. Only
   *  meaningful while `collapseState` is `'floating'` — the value is
   *  preserved (not reset) while another state is active, but no drawer
   *  chrome renders until `collapseState` is `'floating'` again. Defaults to
   *  `false`: the collapsing pane renders nothing while floating until a
   *  consumer opts in by setting this (or it's forced open programmatically)
   *  — see the class doc. */
  @property({ type: Boolean, reflect: true }) open = false;
  /** External launcher whose aria-expanded and aria-controls describe the collapsing pane.
   *  Takes precedence over `for`. Wire its click to `togglePane()`; this association does not
   *  add click handlers. Expanded means wide, or an open floating drawer; rail is collapsed.
   *  Closing the drawer returns focus to the associated launcher, retrying once after the close
   *  update for a launcher re-shown in response to it. The retry only reclaims focus still lost
   *  to the page, still where the close first returned it, or inside the closed pane; focus moved
   *  elsewhere in the meantime, including into another pane, is kept. Author ARIA and panel IDs
   *  are restored when the association is released, collapse is disabled, or this split
   *  disconnects. */
  @property({ attribute: false }) trigger: HTMLElement | null = null;
  /** Id of an external launcher in this split's document or shadow root; ignored when `trigger`
   *  is set. Resolved on updates and when the drawer opens or closes. The split does not watch its
   *  root for the id to appear: a launcher inserted after the split has rendered is picked up on
   *  its next update, so call `requestUpdate()` after inserting it. */
  @property() for = '';
  /** Overrides the auto-inserted divider's `aria-label` — receives the divider's 0-based index
   *  and the total panel count (`lr-multi-split` supports N panels, so a single fixed string can't
   *  express every divider's label; a function can). Unset (the default) uses the localized `Resize divider between panel {a} and panel {b}` template (see `this.localize()`). */
  @property({ attribute: false }) dividerLabel?: (
    index: number,
    panelCount: number
  ) => string;

  /** The `panel-id`s of the panels folded to a narrow rail strip, independent of container width
   *  and of the responsive `collapse` pane. Empty by default: no panel folds.
   *
   *  A collapsed panel stays rendered and in the accessibility tree; it is clamped along the
   *  resize axis to `--lr-multi-split-collapsed-panel-size` and marked `data-panel-collapsed`, so
   *  the panel's own content can switch to its strip presentation (a rotated label, an expand
   *  control) and should take its full content out of the tab order itself, for example with
   *  `inert` on the hidden region. Its share of the track is redistributed to the open panels in
   *  proportion to their sizes, never past a panel's `panelConstraints` maximum; its `sizes`
   *  entry reads `0` while folded, and expanding restores the share it had when it folded,
   *  reclaimed from the open panels' room above their minimums. A divider beside a collapsed panel
   *  resizes the nearest open panel on each side, and is disabled only when one side has none.
   *
   *  Requires every panel to carry a unique, nonempty, whitespace-stable `panel-id` (the same
   *  identity `storageKey` uses); otherwise the set is ignored. Unknown ids are ignored, and at least
   *  one panel always stays open: a set naming every panel leaves the last one open. Assigning this
   *  property is silent, like assigning `sizes`; `collapsePanel()`/`expandPanel()`/`togglePanel()`
   *  apply a change immediately, persist it under `storageKey`, and announce it. A valid stored
   *  layout restores the collapsed set only while this property was never assigned: any binding,
   *  including an explicit empty array, stays authoritative over the stored set. */
  @property({ attribute: false })
  get collapsedPanels(): readonly string[] {
    return this.#collapsedPanelsValue;
  }
  set collapsedPanels(value: readonly string[]) {
    const previous = this.#collapsedPanelsValue;
    this.#collapsedPanelsAssigned = true;
    this.#collapsedPanelsValue = arrayOrEmpty<string>(value);
    this.requestUpdate('collapsedPanels', previous);
  }
  #collapsedPanelsValue: readonly string[] = [];
  /** An explicit empty binding overrides storage. The untouched default does not. */
  #collapsedPanelsAssigned = false;

  /** Normalize reflected values from markup and script, repairing invalid attributes. */
  #setClosedSet<K extends 'orientation' | 'narrowOrientation' | 'orientationBreakpointBasis' | 'collapse' | 'collapseBreakpointBasis', T extends string>(
    name: K,
    attribute: string,
    converter: LiteralSetConverter<T>,
    value: unknown,
  ): void {
    const next = converter.normalizeReflected(this, attribute, value);
    const field = `${name}Value` as const;
    const store = this as unknown as Record<typeof field, T>;
    const old = store[field];
    if (old === next) return;
    store[field] = next;
    this.requestUpdate(name, old);
  }

  /** Disables pointer and keyboard resizing of all dividers. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Seed property-driven SSR and hydration consistently until assigned children are observable. */
  @property({ converter: blankNumberConverter(0), attribute: 'data-lr-panel-count', reflect: true })
  private panelCount = 0;
  #sizesReconciledForMembership = false;
  /** The `panel-id`s whose fold is currently baked into `sizes` (each such entry is `0`). */
  #appliedCollapsed: readonly string[] = [];
  /** The share each collapsed panel returns to when expanded, keyed by `panel-id`. */
  readonly #expandedSizes = new Map<string, number>();
  private _collapseState: LyraMultiSplitCollapseState = 'wide';
  // A forced `collapseState` suspends automatic tracking.
  #forced = false;
  // A pin survives remeasurement in its original band even with `releasePinOnBreakpoint`.
  #pinnedBand?: LyraMultiSplitCollapseState;
  #preferredCollapseFocusTarget?: HTMLElement | null;
  readonly #floatingDrawer = new MultiSplitFloatingDrawerController(this, {
    panelCount: () => this.panelCount,
    baseEl: () => this.baseEl,
    collapsingIndex: () => this.#collapsingIndex,
    collapseState: () => this.collapseState,
    paneExpanded: () => this.#paneExpanded,
    ownedPanels: () => this.#ownedPanels,
    isDividerDisabled: (index) => this.#isDividerDisabled(index),
    requestClose: () => this.#setOpen(false),
  });
  readonly #resize = new MultiSplitResizeController(this, {
    baseEl: () => this.baseEl,
    sizes: () => this.sizes,
    effectiveOrientation: () => this.effectiveOrientation,
    isDividerDisabled: (index) => this.#isDividerDisabled(index),
    dividerPair: (index) => this.#dividerPair(index),
    clampPair: (sizes, i, j, delta, containerSize) =>
      this.#clampPair(sizes, i, j, delta, containerSize),
    dividerValueRange: (index) => this.#dividerValueRange(index),
    requestResize: (next, commit, index) => this.#requestResize(next, commit, index),
    applyDelta: (index, delta) => this.#applyDelta(index, delta),
    settle: () => this.#settle(),
  });
  #ownedPanels: HTMLElement[] = [];
  readonly #panelOwnership = new Map<HTMLElement, PanelOwnershipSnapshot>();
  readonly #panelOwnershipObserver = new OwnedMutationObserver(this, records => {
    const changed = records.some((record) => {
      const panel = record.target as HTMLElement;
      const snapshot = this.#panelOwnership.get(panel);
      return snapshot !== undefined && panelProjectionChanged(panel, snapshot);
    });
    if (changed) this.requestUpdate();
  });
  #constraintIssueKey = '';
  #constraintConfigVersion = 0;
  #renderConstraintBounds: Array<{ min: number; max: number }> = [];
  #initializedSizes = false;
  #measuredInlineSize = Number.POSITIVE_INFINITY;
  #effectiveOrientation: LyraOrientation = 'horizontal';
  @query('[part="base"]') private baseEl?: HTMLElement;
  readonly #collapseResizeObserver = new OwnedResizeObserver(this, (entries) =>
    this.#onCollapseResize(entries));
  #collapseObservedElement?: HTMLElement;
  #collapseObserverOwnerDocument?: Document;
  readonly #gutterObserver = new MultiSplitGutterObserver(this, {
    baseEl: () => this.baseEl,
    effectiveOrientation: () => this.effectiveOrientation,
    getContainerSize: () => this.getContainerSize(),
  });
  private orientationBreakpoints = new OrientationBreakpointController(
    this,
    () => this.#updateEffectiveOrientation(this.#measuredInlineSize, true)
  );
  #collapseBreakpoints = new CollapseBreakpointController(this, () =>
    this.#updateCollapseState(this.#measuredInlineSize, true)
  );

  constructor() {
    super();
    this.requestUpdate('orientation', undefined);
    this.requestUpdate('orientationBreakpointBasis', undefined);
    this.requestUpdate('narrowOrientation', undefined);
    this.requestUpdate('collapse', undefined);
    this.requestUpdate('collapseBreakpointBasis', undefined);
  }

  #connectionSerial = 0;

  override connectedCallback(): void {
    this.#connectionSerial += 1;
    super.connectedCallback();
    if (this.hasUpdated && this.#responsiveObservationEnabled) this.#seedInlineSize();
    this.seedFirstRenderState(() => this.#syncPanelMembership(false));
    if (this.hasUpdated) this.#syncPanelMembership(false);
    if (this.#initializedSizes) this.#ensureSizes();
    if (this.#responsiveObservationEnabled) this.#armCollapseObserver();
    this.#floatingDrawer.onConnected();
  }

  #seedInlineSize(): void {
    const hostWidth = layoutAxisExtent(this, 'width').size;
    if (hostWidth > 0) this.#measuredInlineSize = hostWidth;
  }

  override disconnectedCallback(): void {
    const serial = this.#connectionSerial;
    this.#floatingDrawer.onDisconnected();
    super.disconnectedCallback();
    this.#endDragGestures();
    this.#resetCollapseObserver();
    this.#gutterObserver.reset();
    this.#releaseOwnedPanels();
    if (this.isConnected && this.#connectionSerial !== serial) this.connectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.#floatingDrawer.onAdopted();
    this.#endDragGestures();
    this.#resetCollapseObserver();
    this.#gutterObserver.reset();
    this.#releaseOwnedPanels();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (this.#responsiveObservationEnabled) this.#armCollapseObserver();
  }

  /** Setting a reactive property from `updated()`/
   *  `firstUpdated()` schedules a *second* update on top of the one that
   *  just finished, which Lit's dev-mode console flags ("scheduled an
   *  update ... after an update completed"). The
   *  `collapse !== 'none'` re-arm path in `syncCollapseObserver()` still
   *  needs a freshly measured container width and stays in `updated()` --
   *  see `armCollapseObserver()`'s own doc comment for why *that* one is the
   *  documented exception instead. */
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!Number.isSafeInteger(this.panelCount) || this.panelCount < 0) {
      this.panelCount = this.#ownedPanels.length;
    }
    if (!this.ownerDocument && this.panelCount === 0) {
      this.panelCount = Math.max(
        this.sizes.length,
        this.defaultSizes.length,
        this.panelConstraints.length
      );
    }
    if (
      changed.has('orientationBreakpoint') ||
      changed.has('orientationBreakpointBasis')
    ) {
      this.orientationBreakpoints.configure(
        this.orientationBreakpoint,
        this.orientationBreakpointBasis
      );
    }
    // Read host width after bindings commit, only when responsive layout needs it.
    if (!this.hasUpdated && this.isConnected && this.#responsiveObservationEnabled)
      this.#seedInlineSize();
    if (
      changed.has('orientation') ||
      changed.has('narrowOrientation') ||
      changed.has('orientationBreakpoint') ||
      changed.has('orientationBreakpointBasis')
    ) {
      // Viewport queries are fresh after `configure()`. Container measurements may be stale, so
      // defer their event to ResizeObserver. Lit lists initial assignments as changes even though
      // the first axis is silent.
      this.#updateEffectiveOrientation(
        this.#measuredInlineSize,
        this.hasUpdated && this.orientationBreakpointBasis === 'viewport'
      );
    }
    // Resolve the axis before measuring the container and validating panel floors.
    if (!this.#initializedSizes) {
      this.#initializeSizes();
      this.#initializedSizes = true;
    } else if (changed.has('sizes')) {
      const previous = changed.get('sizes');
      if (this.#sizesReconciledForMembership) {
        this.#sizesReconciledForMembership = false;
      } else if (!this.#validLiveSizes(this.sizes) && !this.#acceptFoldedSizes(previous)) {
        if (Array.isArray(previous) && this.#validLiveSizes(previous)) {
          this.sizes = [...previous];
        } else {
          this.sizes = [];
          this.#ensureSizes();
        }
      }
    } else if (this.sizes.length === 0) {
      this.#ensureSizes();
    }
    this.#syncCollapsedLayout();
    const collapseInputsChanged =
      changed.has('collapse') ||
      changed.has('railBreakpoint') ||
      changed.has('floatBreakpoint') ||
      changed.has('collapseBreakpointBasis');
    if (collapseInputsChanged) {
      const previousEffective = changed.has('collapse')
        ? this.effectiveCollapseStateFor(
            (changed.get('collapse') as
              | LyraMultiSplitCollapseMode
              | undefined) ?? 'none'
          )
        : this.collapseState;
      // Switching edges can disable a different divider without changing `collapseState`.
      if (changed.has('collapse') && previousEffective !== 'wide') {
        this.#endDragGestures();
      }
      this.#collapseBreakpoints.configure(
        this.railBreakpoint,
        this.floatBreakpoint,
        this.collapseBreakpointBasis
      );
      // Classify before first paint using the live viewport queries or the host width seeded above.
      // As with orientation, the initial state is silent.
      if (this.#collapsingIndex !== -1 && !this.#forced) {
        this._collapseState = this.#collapseBreakpoints.classify(
          this.#measuredInlineSize
        );
      }
      this.#applyEffectiveCollapseTransition(
        previousEffective,
        this.collapseState,
        this.hasUpdated
      );
    }
    if (
      changed.has('open') ||
      changed.has('collapseState') ||
      changed.has('collapse') ||
      changed.has('panelCount')
    ) {
      this.#floatingDrawer.syncOpenTransition();
    }
    const constraintContainerSize = hasPixelConstraint(this.panelConstraints)
      ? this.#sizingContainerSize()
      : this.getContainerSize();
    this.#renderConstraintBounds = this.resolveConstraintBounds(constraintContainerSize).bounds;
  }

  /** @internal */
  protected get overlayOpener(): HTMLElement | null {
    return this.#floatingDrawer.currentOverlayOpener;
  }

  /** @internal */
  protected get overlayReturnTarget(): HTMLElement | null {
    return this.#floatingDrawer.currentOverlayReturnTarget;
  }

  #repairingCollapseStateAttr = false;

  #repairCollapseStateAttribute(): void {
    const effective = this.collapseState;
    if (!this.hasAttribute('collapse-state') || this.getAttribute('collapse-state') === effective) return;
    this.#repairingCollapseStateAttr = true;
    try {
      this.setAttribute('collapse-state', effective);
    } finally {
      this.#repairingCollapseStateAttr = false;
    }
  }

  /**
   * The collapsing pane's effective responsive state. Always one of the three
   * real states — never `'auto'` — and always `'wide'` while collapse is
   * disabled or fewer than two panels exist.
   */
  get collapseState(): LyraMultiSplitCollapseState {
    return this.effectiveCollapseStateFor(this.collapse);
  }
  set collapseState(next: LyraMultiSplitCollapseStateInput) {
    if (this.#repairingCollapseStateAttr) return;
    if (next !== 'wide' && next !== 'rail' && next !== 'floating') {
      // Removal and unknown values release the pin just like `'auto'`.
      this.#releaseCollapsePin();
      this.#updateCollapseState(this.#pinMeasurementWidth());
      if (this.hasUpdated) this.#repairCollapseStateAttribute();
      return;
    }
    this.#forced = true;
    this.#pinnedBand = this.#collapseBreakpoints.classify(this.#pinMeasurementWidth());
    this.#setRequestedCollapseState(next);
    if (this.hasUpdated) this.#repairCollapseStateAttribute();
  }

  /**
   * Expands the collapsing pane through whichever mechanism its current band provides.
   */
  expandPane(): void {
    this.#applyPaneIntent(true);
  }

  /**
   * Collapses the collapsing pane through whichever mechanism its current band provides: inside the
   * floating band that is closing the overlay drawer (`open = false`), above it a pin to `'rail'`.
   * Pass `options` (`{ restoreFocus?: boolean; returnFocusTo?: HTMLElement | null }`) to suppress
   * or redirect focus restoration when closing an open floating drawer.
   */
  collapsePane(options?: LyraMultiSplitCollapsePaneOptions): void {
    const closingOpenDrawer = this.collapseState === 'floating' && this.open;
    if (closingOpenDrawer) this.#floatingDrawer.setPendingCloseOptions(options);
    this.#preferredCollapseFocusTarget = options?.returnFocusTo;
    try {
      this.#applyPaneIntent(false);
    } finally {
      this.#preferredCollapseFocusTarget = undefined;
    }
    if (closingOpenDrawer && this.collapseState === 'floating' && this.open) {
      this.#floatingDrawer.clearPendingCloseOptions();
    }
  }

  /**
   * Flips the collapsing pane between the two above, reading the pane's current presentation:
   * `'wide'` counts as expanded, `'rail'` as collapsed, and `'floating'` as expanded exactly while
   * `open`. So toggling a pane pinned to `'rail'` while the container is inside the floating band
   * opens the drawer -- the band, not the pin, owns the mechanism.
   *
   * Named `togglePane()` (with `expandPane()`/`collapsePane()`) because `collapse` is already this
   * component's pane-selection property, mirroring `<lr-page>`'s `showNavigation()` trio.
   */
  togglePane(): void {
    this.#applyPaneIntent(!this.#paneExpanded);
  }

  /**
   * Folds one panel to its rail strip at any container width (see `collapsedPanels`). `panel` is
   * the panel's `panel-id` or the panel element itself. Applies synchronously: the freed share is
   * redistributed, the layout persists under `storageKey`, the panel is decorated, and then
   * `lr-multi-split-panel-collapse-change` fires. Returns whether anything changed: `false` for an
   * unknown panel, one already collapsed, the last open panel, or a split whose panels lack valid
   * `panel-id`s. Called before the first update, it only records the request, silently.
   *
   * Named `collapsePanel()` (with `expandPanel()`/`togglePanel()`) to stay distinct from
   * `collapsePane()`, which drives the single responsive `collapse` pane.
   */
  collapsePanel(panel: string | HTMLElement): boolean {
    return this.#setPanelCollapsed(panel, true);
  }

  /** Unfolds a collapsed panel back to the share it had when it folded, taken from the open
   *  panels' room above their minimums. Same identity, persistence and event rules as
   *  `collapsePanel()`. */
  expandPanel(panel: string | HTMLElement): boolean {
    return this.#setPanelCollapsed(panel, false);
  }

  /** Collapses an open panel or expands a collapsed one; see `collapsePanel()`. */
  togglePanel(panel: string | HTMLElement): boolean {
    const panelId = this.#panelIdOf(panel);
    if (panelId === null) return false;
    this.#syncCollapsedLayout();
    return this.#setPanelCollapsed(panelId, !this.#appliedCollapsed.includes(panelId));
  }

  #panelIdOf(panel: string | HTMLElement): string | null {
    if (typeof panel === 'string') return panel;
    return this.#ownedPanels.includes(panel) ? panel.getAttribute('panel-id') : null;
  }

  #setPanelCollapsed(panel: string | HTMLElement, collapsed: boolean): boolean {
    const panelId = this.#panelIdOf(panel);
    const ids = panelIdsFor(this.#ownedPanels);
    if (panelId === null || !ids || ids.length < 2 || !ids.includes(panelId)) return false;
    const requested = this.collapsedPanels.filter((id) => typeof id === 'string');
    const next = collapsed
      ? [...requested.filter((id) => id !== panelId), panelId]
      : requested.filter((id) => id !== panelId);
    if (!this.#initializedSizes) {
      if (requested.includes(panelId) === collapsed) return false;
      this.collapsedPanels = next;
      return true;
    }
    this.#syncCollapsedLayout();
    if (this.#appliedCollapsed.includes(panelId) === collapsed) return false;
    if (collapsed && !this.#targetCollapsedIds(ids, next).includes(panelId)) return false;
    this.collapsedPanels = next;
    this.#syncCollapsedLayout();
    this.persist();
    this.#decorateOwnedPanels();
    this.emit('lr-multi-split-panel-collapse-change', {
      panelId,
      collapsed,
      collapsedPanels: [...this.#appliedCollapsed],
      sizes: [...this.sizes],
    });
    return true;
  }

  #targetCollapsedIds(
    ids: readonly string[] | null,
    requested: readonly string[] = this.collapsedPanels,
  ): string[] {
    return targetCollapsedPanelIds(ids, requested);
  }

  /** Indexes of the panels whose fold is baked into the live `sizes`. */
  #collapsedIndexes(): ReadonlySet<number> {
    if (this.#appliedCollapsed.length === 0) return NO_COLLAPSED_PANELS;
    return collapsedPanelIndexes(
      this.#ownedPanels.map((panel) => panel.getAttribute('panel-id') ?? ''),
      this.#appliedCollapsed
    );
  }

  /**
   * Redistribute folded shares, restore remembered ones on expansion and drop departed panels. Skip
   * identity reads when no folds are requested or applied.
   */
  #syncCollapsedLayout(): void {
    if (this.collapsedPanels.length === 0 && this.#appliedCollapsed.length === 0) return;
    const ids = panelIdsFor(this.#ownedPanels);
    if (!ids) {
      // Without panel identities, zero shares can no longer be attributed safely.
      if (this.#appliedCollapsed.length > 0) {
        this.#appliedCollapsed = [];
        this.#expandedSizes.clear();
        this.#endDragGestures();
        this.sizes = [];
        this.#ensureSizes();
      }
      return;
    }
    const present = new Set(ids);
    const applied = this.#appliedCollapsed.filter((id) => present.has(id));
    for (const id of [...this.#expandedSizes.keys()]) {
      if (!present.has(id)) this.#expandedSizes.delete(id);
    }
    const target = this.#targetCollapsedIds(ids);
    const unchanged =
      applied.length === target.length && applied.every((id, index) => id === target[index]);
    if (unchanged && this.#validLiveSizes(this.sizes, collapsedPanelIndexes(ids, applied))) {
      this.#appliedCollapsed = applied;
      return;
    }
    this.#endDragGestures();
    this.sizes = this.#foldSizes(ids, applied, target);
    this.#appliedCollapsed = target;
  }

  /** Moves shares between panels for a change of the collapsed set from `from` to `to`. */
  #foldSizes(
    ids: readonly string[],
    from: readonly string[],
    to: readonly string[]
  ): number[] {
    const next = ids.map((_, index) => this.sizes[index] ?? 0);
    const closed = new Set(collapsedPanelIndexes(ids, from));
    const toIndexes = collapsedPanelIndexes(ids, to);
    const bounds = this.resolveConstraintBounds(this.getContainerSize(), toIndexes).bounds;
    const floor = this.#normalizedDefaultMin();
    redistributePanelSizes(ids, next, closed, toIndexes, this.#expandedSizes, bounds, floor);
    if (this.#validLiveSizes(next, toIndexes)) return next;
    // Fall back to equal open shares when their minimums leave no room to redistribute.
    const openCount = ids.length - toIndexes.size;
    return ids.map((_, index) => (toIndexes.has(index) ? 0 : 100 / openCount));
  }

  /**
   * Nearest open pair across the divider, skipping folded and responsively collapsed panels. Return
   * `null` if either side has none.
   */
  #dividerPair(
    index: number,
    collapsed: ReadonlySet<number> = this.#collapsedIndexes()
  ): [number, number] | null {
    if (collapsed.size === 0) return [index, index + 1];
    const held = this.#collapseActive ? this.#collapsingIndex : -1;
    const closed = (panel: number): boolean => collapsed.has(panel) || panel === held;
    let leading = index;
    while (leading >= 0 && closed(leading)) leading--;
    let trailing = index + 1;
    while (trailing < this.panelCount && closed(trailing)) trailing++;
    return leading >= 0 && trailing < this.panelCount ? [leading, trailing] : null;
  }

  get #paneExpanded(): boolean {
    const state = this.collapseState;
    if (state === 'floating') return this.open;
    return state === 'wide';
  }

  #applyPaneIntent(expanded: boolean): void {
    if (this.#collapsingIndex === -1) return;
    const band = this.#collapseBreakpoints.classify(this.#pinMeasurementWidth());
    if (band === 'floating') {
      // Use the drawer in the floating band. Assigning `collapseState` would pin the state that
      // automatic tracking already supplies.
      if (this.collapseState !== 'floating') {
        this.#releaseCollapsePin();
        this.#setRequestedCollapseState('floating');
      }
      this.open = expanded;
      return;
    }
    const target: LyraMultiSplitCollapseState = expanded ? 'wide' : 'rail';
    if (this.collapseState === target) return;
    if (target === band) {
      // Release the conflicting pin when the band supplies the requested state.
      this.#releaseCollapsePin();
      this.#setRequestedCollapseState(target);
      return;
    }
    this.collapseState = target;
  }

  #releaseCollapsePin(): void {
    this.#forced = false;
    this.#pinnedBand = undefined;
  }

  #pinMeasurementWidth(): number {
    // Before the first render, use the seeded width so a pin starts in the right band.
    const live = this.baseEl?.clientWidth ?? 0;
    return live > 0 ? live : this.#measuredInlineSize;
  }

  /** The live layout and resize axis after applying `orientationBreakpoint` — identical to
   *  `orientation` whenever `orientationBreakpoint` is unset (or set to something that doesn't
   *  resolve to a length). Also reflected as the `data-effective-orientation` host attribute (only
   *  present while `orientationBreakpoint` resolves, mirroring `data-collapse-state`'s
   *  only-present-while-active contract) so CSS can
   *  target the live axis directly instead of every consumer duplicating this fallback. */
  get effectiveOrientation(): LyraOrientation {
    return this.#effectiveOrientation;
  }

  /**
   * Viewport orientation uses `matchMedia` alone. Even viewport collapse keeps measuring the base
   * for `'auto'` release and any container-based orientation breakpoint.
   */
  get #responsiveObservationEnabled(): boolean {
    return (
      this.collapse !== 'none' ||
      this.orientationBreakpoints.containerObservationEnabled
    );
  }

  /**
   * Announce axis transitions only on fresh ResizeObserver or viewport query reads. Reclassifying a
   * cached width in `willUpdate()` is silent. Lit still has a pending update there, so
   * `requestUpdate()` cannot schedule another pass.
   */
  #updateEffectiveOrientation(width: number, shouldEmit: boolean): void {
    const next: LyraOrientation = this.orientationBreakpoints.isBelow(width)
      ? this.narrowOrientation
      : this.orientation;
    if (next === this.#effectiveOrientation) return;
    // A live gesture's start coordinates belong to the previous axis.
    this.#endDragGestures();
    this.#effectiveOrientation = next;
    this.requestUpdate();
    if (shouldEmit) {
      this.emit('lr-multi-split-orientation-change', {
        orientation: next,
      });
    }
    // An axis change can invalidate a pin even within the same band. Announce the resulting
    // collapse after orientation. Only initial render suppresses the release effects. An observer
    // confirming this axis will never repeat the release, so deferring it would lose the focus
    // repair, decoration and collapse event.
    if (this.#forced && this.releasePinOnBreakpoint) {
      this.#releaseCollapsePin();
      this.#updateCollapseState(width, this.hasUpdated);
    }
  }

  /** Remember a forced state while disabled, but reflect `wide` until a pane can collapse. */
  private effectiveCollapseStateFor(
    collapse: LyraMultiSplitCollapseMode
  ): LyraMultiSplitCollapseState {
    return collapse !== 'none' && this.panelCount >= 2
      ? this._collapseState
      : 'wide';
  }

  /** Limit focus, scroll lock, backdrop and event changes to effective transitions. */
  #applyEffectiveCollapseTransition(
    previous: LyraMultiSplitCollapseState,
    next: LyraMultiSplitCollapseState,
    shouldEmit = true
  ): void {
    if (previous === next) return;
    this.#endDragGestures();
    this.requestUpdate('collapseState', previous);
    const forceClose = previous === 'floating' && next !== 'floating' && this.open;
    const forcedCloseVersion = this.#forcedCloseVersion;
    if (shouldEmit) {
      // Move focus before hiding the pane or focus falls to the body and repair skips it. Decorate
      // before emitting so synchronous listeners see the new visibility, state and sizes.
      this.#floatingDrawer.relocateFocusOutOfCollapsingPanel(
        next,
        this.#preferredCollapseFocusTarget,
      );
      this.#decorateOwnedPanels();
      this.emit('lr-multi-split-collapse-change', { state: next });
    }
    if (
      forceClose &&
      this.#forcedCloseVersion === forcedCloseVersion &&
      this.collapseState !== 'floating'
    ) {
      this.#setOpen(false, { force: true });
    }
  }

  #setOpen(next: boolean, options?: { force?: boolean }): void {
    if (options?.force) {
      this.open = next;
      this.#forcedCloseVersion += 1;
      this.emit('lr-toggle', { expanded: next });
      return;
    }
    if (this.open === next) return;
    const collapseState = this.collapseState;
    const open = this.open;
    const mutationVersion = this.toggleProposalMutationVersion;
    this.toggleProposalDepth += 1;
    try {
      const event = this.emit('lr-toggle-request', { expanded: next }, { cancelable: true });
      if (
        event.defaultPrevented ||
        this.toggleProposalMutationVersion !== mutationVersion ||
        this.collapseState !== collapseState ||
        this.open !== open
      ) {
        return;
      }
    } finally {
      this.toggleProposalDepth -= 1;
    }
    this.open = next;
    this.emit('lr-toggle', { expanded: next });
  }

  override requestUpdate(
    name?: PropertyKey,
    oldValue?: unknown,
    options?: PropertyDeclaration,
  ): void {
    if (
      this.toggleProposalDepth > 0 &&
      (
        (name === 'open' && oldValue !== this.open) ||
        (name === 'collapse' && oldValue !== this.collapse) ||
        (name === 'collapseState' && oldValue !== this.collapseState)
      )
    ) {
      this.toggleProposalMutationVersion += 1;
    }
    super.requestUpdate(name, oldValue, options);
  }

  #setRequestedCollapseState(
    next: LyraMultiSplitCollapseState,
    shouldEmit = true
  ): void {
    const previousEffective = this.collapseState;
    if (next === this._collapseState) {
      if (this.getAttribute('collapse-state') !== previousEffective) {
        this.requestUpdate('collapseState', next);
      }
      return;
    }
    this._collapseState = next;
    const nextEffective = this.collapseState;
    this.#applyEffectiveCollapseTransition(
      previousEffective,
      nextEffective,
      shouldEmit
    );
    // When collapse is disabled, restore `collapse-state` to `wide` even without a transition.
    if (previousEffective === nextEffective && next !== nextEffective) {
      this.requestUpdate('collapseState', next);
    }
  }

  get #storageFullKey(): string | undefined {
    return this.storageKey
      ? `lr-multi-split:${this.storageKey}:panels`
      : undefined;
  }

  #reconcileSizesByPanelId(
    previousPanels: readonly HTMLElement[],
    nextPanels: readonly HTMLElement[]
  ): number[] | null {
    if (previousPanels.length !== this.sizes.length || nextPanels.length === 0)
      return null;
    const previousIds = panelIdsFor(previousPanels);
    const nextIds = panelIdsFor(nextPanels);
    if (!previousIds || !nextIds) return null;
    return reconcileIdentitySizes(previousIds, this.sizes, nextIds);
  }

  /** Folded shares live with open panels, so their own entries must be exactly zero. */
  #validInitialSizes(
    value: readonly number[],
    collapsed: ReadonlySet<number> = this.#collapsedIndexes()
  ): boolean {
    return this.#validPanelSizes(value, collapsed, this.#safeMin);
  }

  /** Post-mount assignments use the feasible floor even when the requested minimum is too large. */
  #validLiveSizes(value: readonly number[], collapsed = this.#collapsedIndexes()): boolean {
    return this.#validPanelSizes(value, collapsed, this.#normalizedDefaultMin());
  }

  /**
   * Accept feasible per-panel minima below `floor` so drag and keyboard layouts survive rebinding
   * and storage round-trips.
   */
  #validPanelSizes(value: readonly number[], collapsed: ReadonlySet<number>, floor: number): boolean {
    if (!Array.isArray(value) || value.length !== this.panelCount) return false;
    const resolution = this.panelConstraints.length > 0
      ? this.resolveConstraintBounds(this.#sizingContainerSize(), collapsed)
      : undefined;
    const bounds = resolution?.usePanelConstraints ? resolution.bounds : undefined;
    return value.every((size, index) => collapsed.has(index)
      ? size === 0
      : Number.isFinite(size) && size >= Math.min(floor, bounds?.[index]?.min ?? floor)) &&
      Math.abs(value.reduce((sum, size) => sum + size, 0) - 100) < 0.01;
  }

  /** Before first render the host stands in for the base, which fills it. */
  #sizingContainerSize(): number {
    const live = this.getContainerSize();
    if (live > 0 || this.baseEl || !this.isConnected) return live;
    return layoutAxisExtent(this, this.effectiveOrientation === 'vertical' ? 'height' : 'width').size;
  }

  #resolveDefaultSizes(): number[] | null {
    return resolveDefaultPanelSizes(
      this,
      this.defaultSizes,
      () => this.#sizingContainerSize(),
      (sizes) => this.#validInitialSizes(sizes),
    );
  }

  /**
   * A simultaneous `sizes` binding can already include the new folds. Remember previous shares for
   * expansion without folding twice.
   */
  #acceptFoldedSizes(previous: unknown): boolean {
    const ids = panelIdsFor(this.#ownedPanels);
    const target = this.#targetCollapsedIds(ids);
    if (!ids || target.length === 0 || !this.#validLiveSizes(this.sizes, collapsedPanelIndexes(ids, target)))
      return false;
    ids.forEach((panelId, index) => {
      if (!target.includes(panelId) || this.#appliedCollapsed.includes(panelId)) return;
      const share = Array.isArray(previous) ? (previous as readonly unknown[])[index] : undefined;
      if (typeof share === 'number' && share > 0) this.#expandedSizes.set(panelId, share);
    });
    this.#appliedCollapsed = target;
    return true;
  }

  #initializeSizes(): void {
    // A valid explicit binding takes precedence over storage. See `storageKey`.
    if (this.#validInitialSizes(this.sizes)) return;
    // An explicit binding can already include the requested folds.
    const panelIds = panelIdsFor(this.#ownedPanels);
    const target = this.#targetCollapsedIds(panelIds);
    if (
      panelIds &&
      target.length > 0 &&
      this.#validInitialSizes(this.sizes, collapsedPanelIndexes(panelIds, target))
    ) {
      this.#appliedCollapsed = target;
      return;
    }
    if (this.#loadPersisted()) return;
    const resolved = this.#resolveDefaultSizes();
    if (resolved) {
      this.sizes = resolved;
      return;
    }
    this.sizes = [];
    this.#ensureSizes();
  }

  #loadPersisted(): boolean {
    const loaded = loadPersistedPanelLayout(
      this,
      this.#storageFullKey,
      panelIdsFor(this.#ownedPanels),
      (sizes, collapsed) => this.#validInitialSizes(sizes, collapsed),
    );
    if (!loaded) return false;
    this.sizes = loaded.sizes;
    this.#appliedCollapsed = loaded.collapsed;
    for (const panelId of loaded.collapsed) {
      const expandedSize = loaded.expandedSizes.get(panelId);
      if (expandedSize !== undefined) this.#expandedSizes.set(panelId, expandedSize);
    }
    if (loaded.collapsed.length > 0 && !this.#collapsedPanelsAssigned) {
      this.collapsedPanels = loaded.collapsed;
    }
    return true;
  }

  private persist(): void {
    const panelIds = panelIdsFor(this.#ownedPanels);
    if (!panelIds || panelIds.length !== this.sizes.length) return;
    const layout = persistedPanelLayout(panelIds, this.sizes, this.#appliedCollapsed, this.#expandedSizes);
    writePersistedState(this.#storageFullKey, layout, this);
  }

  #ensureSizes(): void {
    if (this.panelCount === this.sizes.length) return;
    this.sizes = rebalancePanelSizes(this.sizes, this.panelCount);
  }

  #observeOwnedPanels(): void {
    this.#panelOwnershipObserver.clear();
    for (const panel of this.#ownedPanels) {
      this.#panelOwnershipObserver.observe(panel, {
        attributes: true,
        attributeFilter: ['style', 'hidden', ...OWNED_PANEL_ATTRIBUTES],
      });
    }
  }

  #samePanelSequence(next: readonly HTMLElement[]): boolean {
    return (
      next.length === this.#ownedPanels.length &&
      next.every((panel, index) => panel === this.#ownedPanels[index])
    );
  }

  #syncPanelMembership(reconcileSizes = true): void {
    const next = [...this.children].filter(child => child !== this.#floatingDrawer.helperMount) as HTMLElement[];
    // A panel another split claimed and gave back within one turn is listed but no longer owned.
    if (this.#samePanelSequence(next) && next.every((panel) => this.#panelOwnership.has(panel))) return;

    const previousPanels = this.#ownedPanels;
    const identitySizes = reconcileSizes
      ? this.#reconcileSizesByPanelId(previousPanels, next)
      : null;
    const previousEffective = this.collapseState;
    const nextSet = new Set(next);
    for (const panel of this.#ownedPanels) {
      if (nextSet.has(panel)) continue;
      this.#releaseOwnedPanel(panel);
    }
    for (const panel of next) {
      if (!this.#panelOwnership.has(panel)) {
        // The split a moved panel came from may not have seen it leave yet.
        claimPanel(panel, this, () => this.#releaseOwnedPanel(panel));
        this.#panelOwnership.set(panel, snapshotPanelOwnership(panel));
      }
    }

    const countChanged = next.length !== this.panelCount;
    this.#ownedPanels = next;
    this.panelCount = next.length;
    if (this.#collapsingIndex !== -1 && !this.#forced) {
      this._collapseState = this.#collapseBreakpoints.classify(
        this.#pinMeasurementWidth()
      );
    }
    this.#applyEffectiveCollapseTransition(
      previousEffective,
      this.collapseState,
      this.hasUpdated
    );
    if (identitySizes) {
      this.#sizesReconciledForMembership = true;
      this.sizes = identitySizes;
    } else if (countChanged && reconcileSizes) {
      this.#sizesReconciledForMembership = true;
      this.#ensureSizes();
    }
    this.#observeOwnedPanels();
    if (this.hasUpdated) this.requestUpdate();
  }

  #releaseOwnedPanel(panel: HTMLElement): void {
    const snapshot = this.#panelOwnership.get(panel);
    if (!snapshot) return;
    restorePanelOwnership(panel, snapshot);
    this.#panelOwnership.delete(panel);
    releasePanelClaim(panel, this);
  }

  #releaseOwnedPanels(): void {
    this.#panelOwnershipObserver.clear();
    for (const panel of this.#ownedPanels) this.#releaseOwnedPanel(panel);
    this.#ownedPanels = [];
  }

  #onSlotChange = (): void => {
    this.updateBrowserDerivedState(() => this.#syncPanelMembership());
  };

  /** Read the live resize-axis extent in pixels on each call. */
  private getContainerSize(): number {
    if (!this.baseEl) return 0;
    return this.effectiveOrientation === 'vertical'
      ? this.baseEl.clientHeight
      : this.baseEl.clientWidth;
  }

  /**
   * Flex order already places panel 0 at logical start, on the right in RTL. Mirror drag and
   * keyboard deltas only. Return `-1` if collapse is off or fewer than two panels exist.
   */
  get #collapsingIndex(): number {
    if (this.collapse === 'none' || this.panelCount < 2) return -1;
    return this.collapse === 'start' ? 0 : this.panelCount - 1;
  }

  get #collapseActive(): boolean {
    return this.#collapsingIndex !== -1 && this.collapseState !== 'wide';
  }

  /** The divider adjacent to a rail or drawer has no resizable pair. */
  #isDividerDisabled(
    index: number,
    pair?: [number, number] | null
  ): boolean {
    if (this.disabled) return true;
    if (this.#collapseActive) {
      const adjacent = this.#collapsingIndex === 0 ? 0 : this.panelCount - 2;
      if (index === adjacent) return true;
    }
    return (pair === undefined ? this.#dividerPair(index) : pair) === null;
  }

  /**
   * Reclassify on resize or `'auto'` release. Viewport basis reads both media queries instead of
   * the width. Initial classification is silent.
   */
  #updateCollapseState(width: number, shouldEmit = true): void {
    if (this.collapse === 'none') return;
    const classified = this.#collapseBreakpoints.classify(width);
    if (this.#forced) {
      // A pin survives measurements in its original band.
      if (!this.releasePinOnBreakpoint || classified === this.#pinnedBand) return;
      this.#releaseCollapsePin();
    }
    this.#setRequestedCollapseState(classified, shouldEmit);
  }

  /**
   * Share a base observer for collapse and orientation. Read in its callback to avoid reactive
   * writes and redundant updates in `firstUpdated()` or `updated()`.
   */
  #armCollapseObserver(): void {
    const observedElement = this.baseEl;
    if (!this.isConnected || !observedElement) return;
    const ownerDocument = this.ownerDocument;
    if (
      this.#collapseResizeObserver.active &&
      this.#collapseObservedElement === observedElement &&
      this.#collapseObserverOwnerDocument === ownerDocument
    ) {
      return;
    }

    this.#resetCollapseObserver();
    this.#collapseObservedElement = observedElement;
    this.#collapseObserverOwnerDocument = ownerDocument;
    this.#collapseResizeObserver.observe(observedElement);
  }

  #onCollapseResize(entries: readonly ResizeObserverEntry[]): void {
    const observedElement = this.#collapseObservedElement;
    if (!observedElement || this.baseEl !== observedElement) return;
    const box = entries[0]?.contentBoxSize?.[0];
    const width = box
      ? box.inlineSize
      : observedElement.getBoundingClientRect().width;
    this.#measuredInlineSize = width;
    this.#updateCollapseState(width);
    this.#updateEffectiveOrientation(width, true);
  }

  #resetCollapseObserver(): void {
    this.#collapseResizeObserver.clear();
    this.#collapseObservedElement = undefined;
    this.#collapseObserverOwnerDocument = undefined;
  }

  /**
   * Toggle observation on live property changes. `willUpdate()` resets disabled collapse before
   * stale styles can paint.
   */
  #syncCollapseObserver(): void {
    if (!this.#responsiveObservationEnabled) {
      this.#resetCollapseObserver();
      return;
    }
    this.#armCollapseObserver();
  }

  /** Invalid `min` values would corrupt every panel bound and persisted-size check. */
  get #safeMin(): number {
    return finiteRange(this.min, 10, 0);
  }

  /** Reduce an infeasible shared minimum proportionally. */
  #normalizedDefaultMin(): number {
    if (this.panelCount <= 0) return 0;
    const requested = this.#safeMin;
    // Reserve one keyboard step so an equal layout stays resizable.
    const available = Math.max(0, 100 - KEYBOARD_STEP);
    return Math.min(requested, available / this.panelCount);
  }

  private resolveConstraintBounds(
    containerSize: number,
    collapsed: ReadonlySet<number> = this.#collapsedIndexes()
  ): ConstraintResolution {
    return resolveMultiSplitConstraintBounds(
      this.panelCount,
      this.panelConstraints,
      this.#safeMin,
      this.#normalizedDefaultMin(),
      containerSize,
      collapsed,
    );
  }

  #clampPair(
    sizes: readonly number[],
    i: number,
    j: number,
    delta: number,
    containerSize = 0
  ): number[] {
    return clampMultiSplitPair(
      sizes,
      this.resolveConstraintBounds(containerSize).bounds,
      i,
      j,
      delta,
    );
  }

  /**
   * Only user interactions propose changes. A veto precedes persistence and the non-cancelable
   * `lr-resize` notification.
   */
  #requestResize(next: number[], commit: boolean, index: number): boolean {
    if (
      next.length === this.sizes.length &&
      next.every((size, index) => Math.abs(size - this.sizes[index]!) <= 1e-9)
    ) {
      return false;
    }
    const before = this.sizes;
    const constraints = this.panelConstraints;
    const minimum = this.min;
    const collapsed = this.collapsedPanels;
    const containerSize = this.getContainerSize();
    const orientation = this.orientation;
    const axis = this.effectiveOrientation;
    const direction = this.effectiveDirection;
    const request = this.emit(
      'lr-resize-request',
      { sizes: [...next] },
      { cancelable: true }
    );
    if (
      request.defaultPrevented ||
      !this.isConnected ||
      this.sizes !== before ||
      this.panelConstraints !== constraints || this.min !== minimum ||
      this.collapsedPanels !== collapsed || this.#isDividerDisabled(index) ||
      this.getContainerSize() !== containerSize ||
      !this.#samePanelSequence([...this.children].filter(child => child !== this.#floatingDrawer.helperMount) as HTMLElement[]) ||
      this.panelCount !== next.length ||
      this.orientation !== orientation || this.effectiveOrientation !== axis || this.effectiveDirection !== direction
    ) return false;
    this.sizes = next;
    this.emit('lr-resize', { sizes: [...this.sizes] });
    if (commit) this.#settle();
    return true;
  }

  #settle(): void {
    this.persist();
    this.emit('lr-resize-change', { sizes: [...this.sizes] });
  }

  #applyDelta(index: number, delta: number): void {
    const pair = this.#dividerPair(index)!;
    const next = this.#clampPair(
      this.sizes,
      pair[0],
      pair[1],
      delta,
      this.getContainerSize()
    );
    this.#requestResize(next, true, index);
  }

  #endDragGestures(): void {
    this.#resize.endAll();
  }

  #dividerName(
    index: number,
    pair: [number, number] | null = this.#dividerPair(index),
    formatter: Intl.NumberFormat = getNumberFormat(this.effectiveLocale)
  ): string {
    let label: unknown;
    try {
      label = this.dividerLabel?.(index, this.panelCount);
    } catch {
      // A throwing callback falls back to the localized default below.
    }
    if (typeof label === 'string' && label.trim()) return label;
    // Beside a folded panel the divider resizes the nearest open panels, so it names those.
    const [leading, trailing] = pair ?? [index, index + 1];
    return this.localize('resizeDivider', undefined, {
      a: formatter.format(leading + 1),
      b: formatter.format(trailing + 1),
    });
  }

  #dividerValueRange(
    index: number,
    bounds: ConstraintResolution['bounds'] = this.resolveConstraintBounds(
      this.getContainerSize()
    ).bounds,
    pair: [number, number] | null = this.#dividerPair(index)
  ): { min: number; max: number } {
    return computeDividerValueRange(this.sizes, bounds, index, pair);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.#repairCollapseStateAttribute();
    if (changed.has('disabled') && this.disabled) this.#endDragGestures();
    if (
      changed.has('collapse') ||
      changed.has('orientationBreakpoint') ||
      changed.has('orientationBreakpointBasis')
    ) {
      this.#syncCollapseObserver();
    }
    // Gate the CSS marker on `active`. Viewport queries have no resolved container width.
    if (this.orientationBreakpoints.active) {
      this.setAttribute(
        'data-effective-orientation',
        this.#effectiveOrientation
      );
    } else {
      this.removeAttribute('data-effective-orientation');
    }
    if (changed.has('panelConstraints') || changed.has('min')) this.#constraintConfigVersion += 1;
    const constraintResolution = this.resolveConstraintBounds(
      this.getContainerSize()
    );
    const issue = constraintResolution.issue;
    const issueKey = issue
      ? `${issue.reason}:${issue.panelCount}:${this.#constraintConfigVersion}`
      : '';
    if (issueKey !== this.#constraintIssueKey) {
      this.#constraintIssueKey = issueKey;
      if (issue) this.emit('lr-multi-split-constraints-invalid', issue);
    }
    const collapsingIndex = this.#collapseActive ? this.#collapsingIndex : -1;
    const observePixels = collapsingIndex === -1 && hasPixelConstraint(this.panelConstraints);
    const observeMinPx = hasMinPxConstraint(this.panelConstraints);
    this.#gutterObserver.sync(observePixels, observeMinPx);
    this.#decorateOwnedPanels(constraintResolution);
    this.#floatingDrawer.syncAfterRender();
  }

  #decorateOwnedPanels(
    constraintResolution: ConstraintResolution = this.resolveConstraintBounds(
      this.getContainerSize()
    )
  ): void {
    decorateOwnedPanels({
      host: this,
      panels: this.#ownedPanels,
      ownership: this.#panelOwnership,
      sizes: this.sizes,
      panelCount: this.panelCount,
      panelConstraints: this.panelConstraints,
      constraintResolution,
      collapsingIndex: this.#collapseActive ? this.#collapsingIndex : -1,
      collapseState: this.collapseState,
      open: this.open,
      railWidth: this.railWidth,
      collapsed: this.#collapsedIndexes(),
      expandedSizes: this.#expandedSizes,
    });
  }

  override render(): TemplateResult {
    const dividers: TemplateResult[] = [];
    const bounds = this.#renderConstraintBounds;
    const collapsed = this.#collapsedIndexes();
    const formatter = getNumberFormat(this.effectiveLocale);
    for (let i = 0; i < this.panelCount - 1; i++) {
      const pair = this.#dividerPair(i, collapsed);
      // Both panels bound the range. Keep max >= min even for inconsistent initial sizes.
      const { min: valueMin, max: valueMax } = this.#dividerValueRange(
        i,
        bounds,
        pair
      );
      const disabled = this.#isDividerDisabled(i, pair);
      const leading = pair?.[0] ?? i;
      const value = Math.round(this.sizes[leading] ?? 0);
      dividers.push(html`<div
        part="divider"
        role="separator"
        aria-label=${this.#dividerName(i, pair, formatter)}
        aria-orientation=${this.effectiveOrientation === 'vertical'
          ? 'horizontal'
          : 'vertical'}
        aria-valuenow=${value}
        aria-valuetext=${this.localize('resizeValuePercent', undefined, {
          value: formatter.format(value),
        })}
        aria-valuemin=${Math.round(valueMin)}
        aria-valuemax=${Math.round(valueMax)}
        aria-disabled=${disabled ? 'true' : 'false'}
        tabindex=${disabled ? '-1' : '0'}
        style=${styleMap({ order: `${i * 2 + 1}` })}
        @pointerdown=${(e: PointerEvent) => this.#resize.onPointerDown(e, i)}
        @keydown=${(e: KeyboardEvent) => this.#resize.onDividerKeyDown(e, i)}
      ></div>`);
    }
    const showBackdrop = this.collapseState === 'floating' && this.open;
    // Children are bound flush so a `white-space: pre*` host context renders no template text.
    return html`<div class="allocation"><div class="allocation-reservation" aria-hidden="true" inert hidden></div>${
      this.#floatingDrawer.renderModal(html`<div part="base" @click=${this.#floatingDrawer.onModalLayerClick}><slot
        @slotchange=${this.#onSlotChange}></slot>${this.#floatingDrawer.renderHelperSlot()}${dividers}${showBackdrop
        ? html`<div part="backdrop" @click=${this.#floatingDrawer.onBackdropClick}></div>`
        : nothing}</div>`)}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-multi-split': LyraMultiSplit;
  }
}
