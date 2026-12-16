import type { mountTabOverflowMenu } from './tab-group-overflow-menu.js';
import { loadLazyChildren } from '../../../internal/lazy-children.js';
import { resolveCssLength } from '../../../internal/css-length.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';
import { OwnerAnimationFrameWaiter } from '../../../internal/owner-animation-frame.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { resolveIdReferencesIn } from '../../../internal/aria-reflection.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { html as staticHtml, literal, unsafeStatic } from 'lit/static-html.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import { property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import { isModifiedLinkClick, resolveListMove, isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { asciiWhitespaceTokens } from '../../../internal/ascii-whitespace.js';
import { subscribeInheritedAttributes, type InheritedAttributeRelease } from '../../../internal/inherited-attribute-hub.js';
import { composedAccessibilityText, isHostLayoutRendered, labelReferenceRecordsMatter } from '../../../internal/accessibility-visibility.js';
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { chevronIcon, closeIcon, menuIcon } from '../../../internal/icons.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { tag } from '../../../internal/prefix.js';
import { observeScrollOverflow, scrollEdgePosition } from '../../../internal/scroll-overflow.js';
import { scrollOverflowFadeStyles } from '../../../internal/scroll-overflow.styles.js';
import { styles } from './tab-group.styles.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { applyComposedFocusRepair, captureComposedFocusRepair, type ComposedFocusRepairSnapshot } from '../../../internal/focus-navigation.js';
import type { LyraTab } from './tab.class.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_scrollNext, LYRA_DEFAULT_scrollPrevious, LYRA_DEFAULT_tabCloseAction, LYRA_DEFAULT_tabGroupMore } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_navigation } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** One canonical tab descriptor derived from a direct `<lr-tab>` child. */
interface TabDef {
  slotName: string;
  /** The `slot` this tab's panel is projected into. An unpaired panel's name alone can change it. */
  panelSlot: string;
  panel: string;
  /** Never empty: the visible label, else the slot name (an authored panel or a synthetic key). */
  label: string;
  href: string | null;
  disabled: boolean;
  hidden: boolean;
  /** The source child's own `inert` state — see `isInertChild()`. */
  inert: boolean;
  /** An upgraded descriptor's `closable` state, which adds the Delete shortcut and close action. */
  closable: boolean;
  /** Canonical upstream descriptor whose rich content is projected into the real tab button. */
  element: LyraTab;
}

interface ProjectedSourceSnapshot {
  inert: string | null;
  appliedInert: string | null;
  /** True only while the current `inert` attribute was added by this group. */
  libraryOwnsInert: boolean;
}

interface ProjectedSlotSnapshot {
  /** Latest author-owned slot value, restored when this group releases the descriptor/panel. */
  slot: string | null;
  /** Last value observed or assigned by this group, used to distinguish a later author write. */
  appliedSlot: string | null;
  libraryOwnsSlot: boolean;
}

/**
 * `inert` sits alongside `disabled` in every navigability predicate here, matching `<lr-menu>`'s
 * own item predicate: an inert element *refuses* focus, so a roving `tabindex` that steps onto one
 * leaves `focus()` a silent no-op and strands the user's arrow key with focus back on `<body>`.
 * The tab button this group renders for an inert source child is itself marked `inert`, so the two
 * states cannot disagree — which is exactly why the button must never be an arrow-key target.
 *
 * Deliberately the child's **own** inert state, never an ancestor's: a tab group sitting in a
 * subtree an open modal has inerted is inert *as a whole*, and treating every tab as non-navigable
 * there would reset `active` to `''` and blank every panel for as long as the dialog is open.
 */
function isInertChild(child: Element): boolean {
  return isHtmlElement(child) && child.inert;
}

/** The subtree-pruning portion of accessible visibility, excluding `inert` so a group-owned
 * source fence can be handled without overlooking author-owned hidden/ARIA/CSS state. */
function isTabLabelSubtreeExcludedWithoutInert(element: Element): boolean {
  if (
    element.hasAttribute('hidden') ||
    element.getAttribute('aria-hidden')?.trim().toLowerCase() === 'true'
  ) {
    return true;
  }
  const rendered = element.ownerDocument.defaultView?.getComputedStyle(element);
  return (
    rendered?.display === 'none' || rendered?.contentVisibility === 'hidden'
  );
}

/** Which edge the tab strip sits on. `start`/`end` are logical, so they mirror under RTL. */
export type LyraTabGroupPlacement = 'top' | 'bottom' | 'start' | 'end';

/** Horizontal overflow treatment for the tab strip. */
export type LyraTabGroupOverflow = 'scroll' | 'menu' | 'drawer';

const drawerTag = unsafeStatic(tag('drawer'));

/** Lifecycle events of the internal overflow drawer. They describe the group's own chrome, so they
 *  stop at its shadow root rather than reaching listeners on the group as if it had emitted them
 *  (a `lr-close` listener meant for closable tabs would otherwise see the group as its target). A
 *  light-DOM `<lr-tab>`'s own `lr-close` keeps bubbling: its target is not in the shadow root. */
const OVERFLOW_DRAWER_EVENTS = Object.freeze([
  'lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-request-close', 'lr-close-request',
  'lr-close', 'lr-initial-focus',
]);

/**
 * `auto` moves selection with focus (the APG's automatic activation). `manual` moves focus only,
 * and the user commits with Enter or Space — required by the APG whenever revealing a panel is
 * expensive, since automatic activation would load every panel the user arrows past.
 */
export type LyraTabGroupActivation = 'auto' | 'manual';

/** Unsupported attribute values, and a removed attribute, resolve to the declared default. */
const PLACEMENT = literalSetConverter<LyraTabGroupPlacement>(['top', 'bottom', 'start', 'end'], 'top');
const OVERFLOW = literalSetConverter<LyraTabGroupOverflow>(['scroll', 'menu', 'drawer'], 'scroll');
const ACTIVATION = literalSetConverter<LyraTabGroupActivation>(['auto', 'manual'], 'auto');

/** Fallback panel-name stem for a labeled `<lr-tab>` with no `panel` attribute. Allocation is keyed
 *  by position, stable across re-syncs, and checked against every authored tab/panel name. */
const SYNTHETIC_PANEL_PREFIX = 'lr-tab-';

/** How much of the visible tab row one press of a scroll control travels. Short of a full viewport
 *  on purpose: a whole-width jump leaves nothing on screen that was there before it, so there is no
 *  landmark to tell you which way you moved. The leftover fifth is that landmark, and it matches
 *  `lr-scroller`'s own control step. */
const SCROLL_STEP_RATIO = 0.8;

/** Detail of `lr-tab-group-select-request`. */
export interface LyraTabGroupSelectRequestDetail {
  /** Panel name of the tab the user is switching to. */
  readonly value: string;
  /** Panel name `active` holds while the request dispatches. */
  readonly previousValue: string;
}

export interface LyraTabGroupEventMap {
  'lr-tab-group-select-request': CustomEvent<LyraTabGroupSelectRequestDetail>;
  'lr-tab-show': CustomEvent<{ name: string }>;
  'lr-tab-hide': CustomEvent<{ name: string }>;
  'lr-activate': CustomEvent<{ value: string }>;
}
/**
 * `<lr-tab-group>` — a tab strip composed from direct `<lr-tab panel="x">` and
 * `<lr-tab-panel name="x">` children. This is the one canonical child model shared with both
 * mapped upstreams; the group assigns private projection slots itself so consumer markup remains
 * a mechanical tag rename.
 *
 * Implements the WAI-ARIA APG tabs pattern. With the default `activation="auto"`, Left/Right
 * (swapped under RTL, or Up/Down when `placement` is `start`/`end`) move focus *and* selection
 * together; with `activation="manual"` they move focus only and Enter/Space commits, which the APG
 * requires whenever revealing a panel is expensive. Removing a focused unselected tab silently
 * rehomes focus to a survivor while retaining a valid selection and preserving outside focus.
 * Home/End jump to the first/last enabled tab,
 * and a roving `tabindex` follows the focused tab. Keys with Alt, Ctrl or Meta are left to the browser. An enabled closable `<lr-tab>` adds
 * `aria-keyshortcuts="Delete"` to that same real tab button; Delete routes the close request through
 * the descriptor so `lr-close` still targets `<lr-tab>` (see `<lr-tab>`'s own `lr-close` docs and
 * `<lr-dialog>`'s, since the name is not dialog-scoped in this library). The visual close affordance stays
 * non-focusable and accessibility-hidden. A separate, named button after the tablist lets screen readers
 * close each enabled closable tab. The descriptor’s `aria-labelledby`, `aria-label` and projected
 * default-slot text name the real tab button in that order. Author
 * `aria-hidden`, hidden, inert, and CSS-hidden branches never leak into that name, and visibility
 * or text changes refresh it.
 * A direct tab with native `hidden` has no strip or close control. Its explicit panel stays
 * selectable through `show()` or `active` while enabled and non-inert.
 * A labeled direct tab without `panel` receives a stable synthetic panel key that cannot collide
 * with an authored tab or panel name. An unpaneled descriptor with no accessibility-exposed label
 * is omitted instead of speaking that internal key; an explicitly paneled empty descriptor retains
 * its authored panel name as the accessible fallback.
 *
 * **`inert` on a source child excludes its tab exactly as `disabled` does** — it never takes
 * selection, never holds the roving `tabindex`, and arrow keys step past it — and the rendered tab
 * button is itself marked `inert`, so a pointer cannot reach it either. Only the child's *own*
 * `inert` counts: a whole group inerted by an open modal keeps its selection and panels intact.
 *
 * `defaultSlot` exposes the real unnamed shadow slot expected by mapped integrations. Lyra keeps
 * it hidden because every accepted child is assigned to a deterministic named projection slot.
 *
 * With `no-panels`, the strip becomes a navigation landmark. Enabled links participate in native
 * Tab order, Enter follows a link, and arrow keys move focus without changing the route.
 *
 * With `overflow="drawer"`, a horizontal group at or below its mobile breakpoint moves the
 * same tablist into a logical-start drawer. The selected panel stays in the page. The drawer's own
 * lifecycle events (`lr-show`, `lr-hide`, `lr-close` and the rest) stay inside the group, so a
 * group-level `lr-close` listener only sees closable `<lr-tab>` descriptors. Until the drawer module
 * loads, the strip stays in the page and keeps keyboard focus.
 *
 * With `overflow="menu"`, a horizontal strip places the trailing tabs that cannot fit in a
 * localized More menu. More participates in the strip's roving focus and carries the selected
 * indicator when the active tab is in the menu. Selecting a menu item uses the same cancelable
 * request as selecting its tab. Vertical placements retain their normal navigation. Choosing an
 * item returns focus to More unless a selection listener already moved it elsewhere.
 *
 * **Overflow.** The strip scrolls just enough to show the active tab in full, at once, when it first
 * renders and whenever it changes by keyboard, click or a write to `active`, also when tabs are added
 * later or the scroll controls appear; the page itself does not scroll.
 * A horizontal tab row that does not fit stays natively scrollable and gains two
 * scroll controls flanking the tablist inside `[part="nav"]`, mirroring both upstreams. They are
 * rendered only for a horizontal `placement` (a vertical strip scrolls in the block direction,
 * which these controls do not address — the same restriction both upstreams apply) and are laid out
 * only while the tablist genuinely overflows, gated on the measurement the edge fade already uses,
 * so a row that fits is never flanked by two dead buttons. `without-scroll-controls` (or Shoelace's
 * `no-scroll-controls`) opts out, leaving the pre-8.0.0 behavior: native scrolling plus the fade.
 * The fade is deliberately kept alongside the controls — it says "the row continues past this
 * edge", which the controls themselves cannot show, and both appear on exactly the same condition.
 * By default an inactive edge control is hidden once that direction has nothing left to scroll to.
 * Shoelace's `fixed-scroll-controls` keeps both controls present throughout an overflowing range;
 * in that mode an exhausted control stays visible but remains a no-op. Edge state is measured in
 * logical coordinates, so controls and the one-sided fade remain truthful under RTL too.
 * A vertical `start`/`end` nav stays shrinkable and is capped at
 * `--lr-tab-group-vertical-nav-max-inline-size` (default `var(--lr-size-12rem)`), so long labels
 * ellipsize rather than consuming the panel's allocation.
 *
 * **The scroll controls are `aria-hidden="true"` and `tabindex="-1"`** — a pointer affordance only,
 * matching upstream. The tablist is already fully keyboard-scrollable without them: the roving
 * `tabindex` puts every tab one arrow key away, and focusing a tab scrolls it into view. Adding two
 * tab stops in the middle of the strip would therefore buy no capability and cost every keyboard
 * user two extra stops between the tabs and the panel. They still carry a localized `aria-label`,
 * so the name is there for automation and for a consumer that chooses to expose them.
 *
 * @customElement lr-tab-group
 * @slot - Canonical `<lr-tab>`/`<lr-tab-panel>` pairs.
 * @slot nav - Upstream-compatible slot used by `<lr-tab>` descriptors.
 * @slot nav-start - Content before the tab strip outside the tablist.
 * @slot nav-end - Content after the tab strip outside the tablist.
 * @event lr-tab-group-select-request - A user activation (click, an Arrow/Home/End key under
 *   `activation="auto"`, or Enter/Space under `activation="manual"`) is about to switch to a tab
 *   that is not active; `detail: { value, previousValue }` carries the proposed panel name while
 *   `active` still holds the current one. Cancelable: calling `preventDefault()` keeps the current
 *   tab, and none of `lr-tab-hide`/`lr-tab-show`/`lr-activate` fire. A listener may instead resolve
 *   the request by assigning `active` itself, which also suppresses the built-in switch. Re-picking
 *   the active tab and the programmatic `show()` method never ask.
 * @event lr-tab-show - `detail: { name }`, fired when a tab becomes active via click or keyboard, or when the active tab is removed, disabled or made inert and selection moves to the following (else preceding) tab.
 * @event lr-tab-hide - `detail: { name }`, fired for the outgoing tab immediately before `lr-tab-show`; also the only event when no tab remains to select.
 * @event lr-activate - Fired on every user activation of a navigable tab -- a click, or an
 *   Arrow/Home/End key under `activation="auto"`, or Enter/Space under `activation="manual"` --
 *   whether or not the active tab actually moved. `detail: { value }` carries the activated tab's
 *   panel name, the same identity `lr-tab-show` reports. Bubbling and composed, so a host outside
 *   the shadow tree receives it. Not cancelable: it is a notification that the user picked a tab,
 *   not a veto point, and nothing in this component branches on it. Re-picking the active tab is
 *   the case `lr-tab-show` deliberately stays silent for -- "reload that panel" is a real intent --
 *   and from the keyboard it is otherwise unobservable, because Home on an already-first active tab
 *   (or End on an already-last one) activates a tab and produces no click at all. When an
 *   activation does move the tab, `lr-tab-hide` and `lr-tab-show` are emitted first. The
 *   programmatic `show()` method is not a user activation and never fires it.
 * @csspart base - Compatibility name for the root wrapper; use `tab-group`.
 * @csspart tab-group - The root wrapper around the tablist and panels. It is the same node as
 *   `base`.
 * @csspart nav - The row wrapping the tablist together with the two overflow scroll controls; mirrors the upstream part of the same name.
 * @csspart nav-start - The wrapper for the leading navigation content.
 * @csspart nav-end - The wrapper for the trailing navigation content.
 * @csspart tabs - Upstream name on the same scroll container as `tablist`.
 * @csspart body - Wrapper around all tab panels.
 * @csspart tablist - The `role="tablist"` row of tab buttons.
 * @csspart overflow-trigger - More control or compact navigation drawer trigger.
 * @csspart overflow-drawer - Modal drawer containing the tablist below the mobile breakpoint.
 * @csspart overflow-menu - The popup listing tabs that do not fit in the strip.
 * @csspart overflow-item - A tab choice inside the overflow menu.
 * @csspart scroll-button - Shared part on both overflow scroll controls.
 * @csspart scroll-button__base - Export-compatible base name on both scroll controls.
 * @csspart scroll-button__button - Upstream name for the inner native button of a scroll control; on the same node as `scroll-button`.
 * @csspart scroll-button-start - The control that scrolls the tabs toward their inline start ("previous" — the right-hand control under RTL).
 * @csspart scroll-button-end - The control that scrolls the tabs toward their inline end ("next" — the left-hand control under RTL).
 * @csspart scroll-button--start - Upstream modifier alias on `scroll-button-start`.
 * @csspart scroll-button--end - Upstream modifier alias on `scroll-button-end`.
 * @csspart scroll-button-glyph - The chevron wrapper inside a scroll control. This is the element that mirrors under RTL; the icon itself never rotates.
 * @csspart tab - A single tab button.
 * @csspart panel - A single `role="tabpanel"` wrapper (one per tab, hidden unless active).
 * @csspart active-tab-indicator - Indicator inside the active tab.
 * @cssprop [--lr-tab-group-tablist-justify=normal] - Inline alignment of fitting horizontal tabs. Accepts start, center or end. Overflow stays aligned to the logical start.
 * @cssprop --indicator-color - Upstream alias for the active indicator color.
 * @cssprop --track-color - Upstream track color.
 * @cssprop --track-width - Upstream track width. Wins over `--lr-tab-group-track-width`.
 * @cssprop [--lr-tab-group-nav-bg=transparent] - Background of the navigation track surface.
 * @cssprop [--lr-tab-group-nav-border=none] - Border of the navigation track surface.
 * @cssprop [--lr-tab-group-nav-radius=0] - Corner radius of the navigation track surface.
 * @cssprop [--lr-tab-group-nav-padding=0] - Inset space of the navigation track surface.
 * @cssprop [--lr-tab-group-nav-shadow=none] - Shadow around the navigation track surface.
 * @cssprop --lr-tab-group-tab-radius - Tab radius. Defaults to zero, with the shared radius on keyboard focus.
 * @cssprop [--lr-tab-group-tab-hover-bg=transparent] - Background of a hovered, unselected tab.
 * @cssprop [--lr-tab-group-tab-selected-bg=transparent] - Background of the selected tab.
 * @cssprop [--lr-tab-group-nav-slot-gap=var(--lr-space-m)] - Gap between navigation slot items and the tab strip.
 * @cssprop [--lr-tab-group-track-width=var(--lr-border-width-thin)] - Width of the track rule along
 *   the tab strip, on whichever edge `placement` puts it. The selected underline overlaps it
 *   exactly.
 * @cssprop [--lr-tab-group-tab-padding=var(--lr-space-s) var(--lr-space-xs)] - Padding of each tab
 *   button.
 * @cssprop [--lr-tab-group-tab-font-size=inherit] - Font size of each tab button.
 * @cssprop [--lr-tab-group-tab-min-block-size=auto] - Minimum block size of each tab button, for a
 *   taller touch-friendly strip.
 * @cssprop [--lr-scroll-fade-size=2rem] - Width of the fade at each horizontal scroll edge. The
 *   fade is applied only while the tablist actually overflows, so a row that fits is never dimmed.
 * @cssprop [--lr-tab-group-selected-color=var(--lr-color-brand)] - Text color of the selected tab.
 *   Scoped to `[aria-selected='true']` only, so it never repaints a hovered unselected tab (which
 *   is what hijacking `--lr-color-brand` library-wide used to do).
 * @cssprop [--lr-tab-group-indicator-color=var(--lr-color-brand)] - Color of the selected tab's
 *   underline, themeable independently of its text color.
 * @cssprop [--lr-tab-group-hover-color=var(--lr-color-text)] - Text color of a hovered, non-disabled tab.
 *   Independent of the selected-state props above.
 * Pressed-tab and scroll-control hooks use inline `var()` fallbacks rather than a `:host`
 * declaration, so they inherit from the group or any ancestor without retheming the other states.
 * @cssprop --lr-tab-group-active-bg - Background of a pressed, non-disabled tab. Defaults to a
 * mix of the resting tab background and the theme's pressed mix partner.
 * @cssprop [--lr-tab-group-active-color=var(--lr-tab-group-hover-color, var(--lr-color-text))] - Text
 *   color of a pressed, non-disabled tab.
 * @cssprop [--lr-tab-group-scroll-button-hover-color=var(--lr-color-text)] - Text color of a
 *   hovered overflow scroll control.
 * @cssprop [--lr-tab-group-scroll-button-active-bg=color-mix(in oklab, transparent, var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Background of a pressed overflow scroll control.
 * @cssprop [--lr-tab-group-scroll-button-active-color=var(--lr-color-text)] - Text color of a
 *   pressed overflow scroll control.
 * @cssprop [--lr-tab-group-vertical-nav-max-inline-size=var(--lr-size-12rem)] - Maximum logical
 *   inline size of a vertical `start`/`end` nav. Long labels ellipsize inside that bound so the
 *   panel remains usable at narrow allocations.
 * @cssprop [--lr-tab-group-body-overflow=auto] - `overflow` of the body part. Set `visible` or `clip` where content that rounds one device pixel taller than the body (some zoom levels and pixel ratios) would otherwise show a scrollbar. `fill-body` keeps its own `clip`.
 * @cssprop [--lr-tab-group-panel-padding-block-start=var(--lr-space-xs)] - Block-start padding of the panel wrapper.
 * @cssprop [--lr-tab-group-panel-hover-outline-width=var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))] - Outline width
 *   of the mouse-hover preview on `[part="panel"]`.
 * @cssprop [--lr-tab-group-panel-hover-outline-style=solid] - Outline style of the mouse-hover
 *   preview on `[part="panel"]`.
 * @cssprop [--lr-tab-group-panel-hover-outline-color=var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))] - Outline color of
 *   the mouse-hover preview on `[part="panel"]`. Set to `transparent` to opt out of the hover
 *   treatment entirely.
 * @cssprop [--lr-tab-group-panel-hover-outline-offset=var(--lr-focus-ring-offset)] - Offset of
 *   the mouse-hover preview on `[part="panel"]`.
 * @status stable
 * @since 8.0.0
 */
export class LyraTabGroup extends LyraElement<LyraTabGroupEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    navigation: LYRA_DEFAULT_navigation,
    scrollNext: LYRA_DEFAULT_scrollNext,
    scrollPrevious: LYRA_DEFAULT_scrollPrevious,
    tabCloseAction: LYRA_DEFAULT_tabCloseAction,
    tabGroupMore: LYRA_DEFAULT_tabGroupMore,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, scrollOverflowFadeStyles, styles];
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part~="tablist"]'),
  );

  // A listener that answers `lr-tab-group-select-request` by assigning `active` finishes before the
  // built-in switch runs; the guard records that it wrote at all, even the value already held.
  private readonly selectGuard = new VetoWriteGuard();
  private _active = '';

  /** The active tab's panel name. Falls back to the first enabled tab whenever the current value doesn't resolve to one.
   * A name assigned while the group has no tabs yet is kept and selected once its tab arrives.
   * Removing the attribute restores the empty default.
   * @default '' */
  @property({ reflect: true, converter: declaredDefaultConverter('') })
  get active(): string { return this._active; }
  set active(value: string) {
    markVetoGuardWrite(this.selectGuard);
    this._active = value;
  }

  /** Accessible name for the `role="tablist"` strip. Attribute-reflects from a host-level
   *  `aria-label` so a plain-markup consumer gets ARIA-name forwarding without setting a JS
   *  property. `null` omits the attribute; an explicit empty string is forwarded (the role has no
   *  localized default name). */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Accessible name when no aria-label is supplied. */
  @property() label?: string;

  /** Which edge the tab strip sits on. `start`/`end` are logical and mirror under RTL; both make
   *  the tablist vertical, which swaps the navigation keys to Up/Down per the APG. An unsupported
   *  value, from markup or script, resolves to `'top'`.
   *  @default 'top' */
  @property({ reflect: true, converter: PLACEMENT })
  get placement(): LyraTabGroupPlacement {
    return this._placement;
  }
  set placement(next: LyraTabGroupPlacement) {
    const normalized = PLACEMENT.normalizeReflected(this, 'placement', next);
    const old = this._placement;
    if (old === normalized) return;
    this._placement = normalized;
    this.requestUpdate('placement', old);
  }
  private _placement: LyraTabGroupPlacement = 'top';

  /** Fills the body with the active panel in a fixed block allocation. The panel content
   * manages its own scrolling. Reflects as `fill-body`, matching `lr-card` and `lr-dialog`. */
  @property({ type: Boolean, attribute: 'fill-body', reflect: true }) fillBody = false;

  /** `auto` (the default) moves selection with focus. `manual` moves focus only and waits for
   *  Enter or Space — the APG requirement for panels that are expensive to reveal. An
   *  unsupported value, from markup or script, resolves to `'auto'`.
   *  @default 'auto' */
  @property({ reflect: true, converter: ACTIVATION })
  get activation(): LyraTabGroupActivation {
    return this._activation;
  }
  set activation(next: LyraTabGroupActivation) {
    const normalized = ACTIVATION.normalizeReflected(this, 'activation', next);
    const old = this._activation;
    if (old === normalized) return;
    this._activation = normalized;
    this.requestUpdate('activation', old);
  }
  private _activation: LyraTabGroupActivation = 'auto';

  /** Horizontal strips scroll by default. In menu mode the trailing tabs that do not fit are
   *  available through More. An unsupported value, from markup or script, resolves to `'scroll'`.
   *  @default 'scroll' */
  @property({ reflect: true, converter: OVERFLOW })
  get overflow(): LyraTabGroupOverflow {
    return this._overflow;
  }
  set overflow(next: LyraTabGroupOverflow) {
    const normalized = OVERFLOW.normalizeReflected(this, 'overflow', next);
    const old = this._overflow;
    if (old === normalized) return;
    this._overflow = normalized;
    this.requestUpdate('overflow', old);
  }
  private _overflow: LyraTabGroupOverflow = 'scroll';

  /** Render a navigation landmark with native links and actions, omitting the panel region. */
  @property({ attribute: 'no-panels', type: Boolean, reflect: true }) noPanels = false;

  /** Maximum allocated inline size for drawer overflow on horizontal strips. */
  @property({ attribute: 'mobile-breakpoint', converter: declaredDefaultConverter('48rem') }) mobileBreakpoint = '48rem';

  /** Suppresses the overflow scroll controls, leaving an overflowing tab row natively scrollable
   *  with the edge fade as its only affordance. Web Awesome's spelling of the flag. */
  @property({
    type: Boolean,
    attribute: 'without-scroll-controls',
    reflect: true,
  })
  withoutScrollControls = false;

  /** Shoelace's spelling of `withoutScrollControls`, read alongside it so a consumer arriving from
   *  either upstream finds their own attribute working. Neither is deprecated. */
  @property({ type: Boolean, attribute: 'no-scroll-controls', reflect: true })
  noScrollControls = false;

  /** Keeps both overflow controls visible while the row overflows, even when one logical edge is
   * exhausted. Without it, each inactive edge control is hidden, matching Shoelace. */
  @property({
    type: Boolean,
    attribute: 'fixed-scroll-controls',
    reflect: true,
  })
  fixedScrollControls = false;

  /** The group's real unnamed slot. It is kept hidden because Lyra assigns each tab and panel to
   * its own deterministic named slot, but remains exposed for mapped slot observation. Stays a
   * writable `@query` field rather than a readonly `get`: `wa-tab-group` declares it writable, and
   * check-pinned-upstream-manifests treats a readonly-vs-writable difference on a mirrored member
   * as an `unsupported` surface drift -- a release blocker. */
  @query('slot:not([name])') defaultSlot!: HTMLSlotElement;

  @state() private tabs: TabDef[] = [];
  /** Where keyboard focus currently sits under `activation="manual"`, which is allowed to differ
   *  from `active`. Under `auto` the two are always the same, so this simply follows selection. */
  @state() private focusedTab = '';
  private tabFocusRevision = 0;

  private baseId = nextId('tab-group');
  private nextOpaqueId = 0;
  private readonly idsBySlot = new Map<
    string,
    { tab: string; panel: string }
  >();
  private readonly mutationObserver = new OwnedMutationObserver(this, records => {
    if (this.overflow === 'drawer' && records.some(record => record.target === this &&
      (record.attributeName === 'style' || record.attributeName === 'class'))) this.measureDrawerMode();
    const isDirectChild = (node: Node) => node.parentNode === this;
    const isElementTabContent = (node: Node): boolean => {
      let current: Element | null =
        node.nodeType === 1 ? (node as Element) : node.parentElement;
      while (current && current !== this) {
        if (current.localName === tag('tab') && current.parentNode === this)
          return true;
        current = current.parentElement;
      }
      return false;
    };
    const relevant = records.some((record) => {
      if (record.type === 'childList') {
        return record.target === this || isElementTabContent(record.target);
      }
      if (record.type === 'characterData')
        return isElementTabContent(record.target);
      if (
        record.attributeName === 'inert' &&
        this.projectedSourceSnapshots.has(record.target as Element)
      ) {
        return false;
      }
      if (record.attributeName === 'inert' && this.restoredSourceInertWrites.has(record.target as Element) &&
        (record.target as Element).getAttribute('inert') === this.restoredSourceInertWrites.get(record.target as Element))
        return false;
      if (record.attributeName === 'slot') {
        if (this.restoredSlotWrites.has(record.target as Element) &&
          (record.target as Element).getAttribute('slot') === this.restoredSlotWrites.get(record.target as Element))
          return false;
        const snapshot = this.projectedSlotSnapshots.get(record.target as Element);
        if (snapshot && (record.target as Element).getAttribute('slot') === snapshot.appliedSlot)
          return false;
      }
      return (
        isDirectChild(record.target) || isElementTabContent(record.target)
      );
    });
    this.restoredSourceInertWrites.clear();
    this.restoredSlotWrites.clear();
    if (relevant) {
      this.excludedUnnamedDescriptors.clear();
      this.syncTabs();
    }
  });
  private projectionGeneration = 0;
  private readonly projectionTimer = new OwnedTimeout(this);
  private projectionPending = false;
  private projectionSettlement?: Promise<void>;
  private resolveProjectionSettlement?: () => void;
  @state() private stagingSlotName = 'tab-group-sources';
  private pendingDescriptorUpdates = new WeakSet<LyraTab>();
  /** Final rendered rejection stays settled until consumer content or visibility changes. */
  private readonly excludedUnnamedDescriptors = new Set<Element>();
  private readonly descriptorUpgrades = new CustomElementUpgradeObserver(() => {
    this.excludedUnnamedDescriptors.clear();
    this.queueProjectionReconciliation();
  });
  private readonly restoredSourceInertWrites = new Map<Element, string | null>();
  private readonly restoredSlotWrites = new Map<Element, string | null>();
  private readonly projectedSourceSnapshots = new Map<
    Element,
    ProjectedSourceSnapshot
  >();
  private readonly projectedSlotSnapshots = new Map<
    Element,
    ProjectedSlotSnapshot
  >();
  private readonly projectedSourceObserver = new OwnedMutationObserver(this, () => this.syncTabs());
  /** The sources `projectedSourceObserver` currently watches, so an unchanged set is not re-armed. */
  private observedProjectedSources: ReadonlySet<Element> = new Set();
  private readonly labelIds = new Set<string>();
  private readonly labelTargets = new Set<Element>();
  private stopLabelObservation?: InheritedAttributeRelease;
  private rehomeTabFocus = false;
  /** Focus held inside the shown panel when a selection change is about to hide it. */
  private panelFocusRepair: ComposedFocusRepairSnapshot | null = null;
  @state() private collapsedTabs: ReadonlySet<string> = new Set();
  private drawerFocusRepair: ComposedFocusRepairSnapshot | null = null;
  private drawerRegistration?: Promise<boolean>;
  @state() private drawerMode = false;
  @state() private drawerExpanded = false;
  @state() private menuOpen = false;
  @state() private moreFocused = false;
  private overflowMeasureFrame?: OwnerAnimationFrameWaiter;
  private overflowMeasurePending = false;
  private menuSession?: ReturnType<typeof mountTabOverflowMenu>;
  private menuRuntime?: Promise<typeof import('./tab-group-overflow-menu.js')>;
  private pendingMenu?: DocumentPointerListener;
  /** A tab still to scroll into view once it has rendered and the scroll controls have settled. */
  private pendingReveal: string | null = null;
  /** Reveal passes spent on the current pending reveal; bounds a layout that never settles. */
  private revealPasses = 0;
  @state() private scrollStartAvailable = false;
  @state() private scrollEndAvailable = false;
  /** Shares its single `ResizeObserver` instance with the tab-scroll-edge bookkeeping below via
   *  `onResize`/`observeExtra` -- a separate second observer on the very same `[part~="tablist"]`
   *  element would double the observer count anything stubbing `ResizeObserver` globally sees, and
   *  need its own independent owner-realm rebind on adoption instead of reusing this one's. */
  private scrollOverflow = observeScrollOverflow(
    this,
    () => this.renderRoot.querySelector('[part~="tablist"]'),
    () => this.measureTabScrollEdges(true),
    (measure) => this.queueOverflowMeasurement(measure),
  );

  constructor() {
    super();
    // An accessor has no field initializer, so the documented defaults are reflected from here.
    this.requestUpdate('placement', undefined);
    this.requestUpdate('activation', undefined);
    this.requestUpdate('overflow', undefined);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Idempotent: re-adding the same listener on a reconnect is a no-op.
    containShadowChildEvents(this.renderRoot, OVERFLOW_DRAWER_EVENTS);
    // Lit's server custom-element model cannot expose light-DOM children. During hydration keep
    // the deterministic native-slot fallback for the first pass, then enhance it into tabs once
    // real assignment is observable; an ordinary browser-only mount still syncs immediately.
    if (this.hasUpdated) this.syncTabs();
    else this.seedFirstRenderState(this.syncTabs);
    this.mutationObserver.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
      attributeFilter: [
        'alt',
        'aria-hidden',
        'aria-label',
        'aria-labelledby',
        'class',
        'closable',
        'disabled',
        'hidden',
        'href',
        'inert',
        'id',
        'label',
        'name',
        'open',
        'panel',
        'slot',
        'style',
      ],
    });
  }

  override disconnectedCallback(): void {
    this.overflowMeasureFrame?.cancel();
    this.closeOverflow(false);
    this.drawerExpanded = false;
    this.moreFocused = false;
    this.stopLabelObservation?.();
    this.stopLabelObservation = undefined;
    this.labelTargets.clear();
    this.resetProjectionReconciliation();
    this.mutationObserver.clear();
    this.releaseProjectedSourceObserver();
    this.drawerRegistration = undefined;
    this.restoreProjectedSources();
    this.restoreProjectedSlots();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.overflowMeasureFrame?.cancel();
    this.closeOverflow(false);
    this.stopLabelObservation?.();
    this.stopLabelObservation = undefined;
    this.labelTargets.clear();
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.mutationObserver.clear();
    this.releaseProjectedSourceObserver();
    this.resetProjectionReconciliation();
  }

  private releaseProjectedSourceObserver(): void {
    this.projectedSourceObserver.clear();
    this.observedProjectedSources = new Set();
  }

  private resetProjectionReconciliation(): void {
    this.projectionGeneration += 1;
    this.projectionTimer.cancel();
    this.projectionPending = false;
    this.pendingDescriptorUpdates = new WeakSet();
    this.descriptorUpgrades.disconnect();
    this.restoredSourceInertWrites.clear();
    this.restoredSlotWrites.clear();
    this.excludedUnnamedDescriptors.clear();
    this.settleProjection();
  }

  private beginProjectionSettlement(): void {
    if (this.projectionSettlement) return;
    this.projectionSettlement = new Promise(resolve => {
      this.resolveProjectionSettlement = resolve;
    });
  }

  private settleProjection(): void {
    const resolve = this.resolveProjectionSettlement;
    this.resolveProjectionSettlement = undefined;
    this.projectionSettlement = undefined;
    resolve?.();
  }

  /** @internal Browser completion includes the actual descriptor assignment and final rendered names. */
  protected override async getUpdateComplete(): Promise<boolean> {
    const generation = this.projectionGeneration;
    const ownerDocument = this.ownerDocument;
    let complete = await super.getUpdateComplete();
    // The base hydration seed observes this first promise before it can start browser projection.
    if (this.renderSlotPresence(false) || !ownerDocument.defaultView) return complete;
    const current = (): boolean => this.isConnected &&
      generation === this.projectionGeneration && this.ownerDocument === ownerDocument;
    while (current()) {
      const settlement = this.projectionSettlement;
      if (settlement) {
        await settlement;
        if (!current()) return complete;
        complete = await super.getUpdateComplete();
      } else if (this.isUpdatePending) {
        complete = await super.getUpdateComplete();
      } else {
        await this.drawerRegistration;
        return complete;
      }
    }
    return complete;
  }

  /** One assignment batch can signal many slots; settle it once after all signals land. */
  private queueProjectionReconciliation = (): void => {
    if (!this.isConnected || this.projectionTimer.pending || !this.ownerDocument.defaultView) return;
    const generation = this.projectionGeneration;
    this.beginProjectionSettlement();
    this.projectionTimer.schedule(0, () => {
      if (generation === this.projectionGeneration) this.updateBrowserDerivedState(this.syncTabs);
    });
  };

  private waitForDescriptorUpdate(tab: LyraTab): boolean {
    if (tab.hasUpdated === true) return false;
    // An un-upgraded <lr-tab> has no `updateComplete` yet, whatever its declared type says.
    const updateComplete: Promise<boolean> | undefined = tab.updateComplete;
    if (updateComplete == null) {
      this.descriptorUpgrades.observeElement(tab);
      return false;
    }
    if (!this.pendingDescriptorUpdates.has(tab)) {
      this.pendingDescriptorUpdates.add(tab);
      const generation = this.projectionGeneration;
      const ownerDocument = this.ownerDocument;
      void updateComplete.then(() => {
        if (generation === this.projectionGeneration && this.ownerDocument === ownerDocument) {
          this.pendingDescriptorUpdates.delete(tab);
          if (tab.parentNode === this) this.queueProjectionReconciliation();
        }
      });
    }
    return true;
  }


  /** Rebuilds the canonical `<lr-tab>`/`<lr-tab-panel>` model. First panel name wins so every
   * selection, focus, key, slot, and event identity remains unambiguous. */
  private syncTabs = (): void => {
    const children = Array.from(this.children);
    this.adoptProjectedSourceInertStates();
    this.adoptProjectedSlotStates();
    const projectedSlots = new Set<Element>();
    const wasPending = this.projectionPending;
    this.labelIds.clear();
    this.labelTargets.clear();
    const next = this.readElementModel(children, projectedSlots);
    this.observeLabelReferences();
    this.syncProjectedSlots(projectedSlots);
    this.syncProjectedSources(next.filter(tab => tab.element.parentNode === this));
    const liveSlots = new Set(next.map((tab) => tab.slotName));
    for (const slotName of this.idsBySlot.keys()) {
      if (!liveSlots.has(slotName)) this.idsBySlot.delete(slotName);
    }
    if (
      next.length !== this.tabs.length ||
      (wasPending && !this.projectionPending) ||
      next.some((tab, index) => {
        const previous = this.tabs[index]!;
        return tab.element !== previous.element || tab.slotName !== previous.slotName || tab.panelSlot !== previous.panelSlot || tab.panel !== previous.panel ||
          tab.href !== previous.href || tab.label !== previous.label || tab.disabled !== previous.disabled || tab.inert !== previous.inert || tab.hidden !== previous.hidden ||
          tab.closable !== previous.closable;
      })
    ) this.tabs = next;
    if (this.projectionPending || this.projectionTimer.pending)
      this.beginProjectionSettlement();
    else this.settleProjection();
  };

  /**
   * Reads `<lr-tab>`/`<lr-tab-panel>` pairs and assigns each one the `slot` that lands it in the
   * right place: a tab projects into its own button, a panel into its own tabpanel wrapper. Writing
   * `slot` here rather than asking consumers to is what keeps the upstream markup a pure rename --
   * and it is idempotent, so the mutation observer that sees the write does not re-enter.
   *
   * A labeled tab with no `panel` still gets a stable, collision-free synthetic name from its
   * position, so it renders a button with an empty panel. An unpaneled descriptor with no
   * accessibility-exposed label has neither a usable name nor a panel relationship and is omitted
   * rather than exposing that internal key as its accessible name. An empty tab with an explicit
   * panel keeps that authored name as its stable fallback.
   */
  private readElementModel(
    children: Element[],
    projectedSlots: Set<Element>
  ): TabDef[] {
    this.projectionPending = false;
    const seen = new Set<string>();
    const next: TabDef[] = [];
    const panelsByName = new Map<string, Element>();
    for (const child of children) {
      if (child.localName !== tag('tab-panel')) continue;
      const name = child.getAttribute('name');
      if (name !== null && !panelsByName.has(name)) panelsByName.set(name, child);
    }
    const authoredNames = new Set(
      children.flatMap((child) => {
        if (child.localName === tag('tab')) {
          const name = child.getAttribute('panel');
          return name ? [name] : [];
        }
        if (child.localName === tag('tab-panel')) {
          const name = child.getAttribute('name');
          return name ? [name] : [];
        }
        return [];
      })
    );
    // No authored name may start with the staging name, so every slot derived from it (the staging
    // slot, renamed nav-start/nav-end and disambiguated panels) is collision-free.
    let stagingName = 'tab-group-sources';
    const prefixed = (stem: string): boolean => {
      for (const name of authoredNames) if (name.startsWith(stem)) return true;
      return false;
    };
    while (prefixed(stagingName)) stagingName += '-sources';
    this.stagingSlotName = stagingName;
    this.authoredNames = authoredNames;
    let index = 0;
    for (const child of children) {
      if (child.localName !== tag('tab')) continue;
      const authoredPanel = child.getAttribute('panel') || undefined;
      let slotName = authoredPanel ?? `${SYNTHETIC_PANEL_PREFIX}${index}`;
      if (!authoredPanel) {
        let collision = 0;
        while (authoredNames.has(slotName) || seen.has(slotName)) {
          collision += 1;
          slotName = `${SYNTHETIC_PANEL_PREFIX}${index}-${collision}`;
        }
      }
      index += 1;
      if (seen.has(slotName)) continue;
      seen.add(slotName);
      const tabSlot = this.tabSlotName(slotName);
      const assignedSlot = child.assignedSlot;
      const assignedHere = assignedSlot?.getRootNode() === this.renderRoot &&
        (assignedSlot.name === tabSlot || assignedSlot.name === this.stagingSlotName);
      // A real staging assignment lets CSS-hidden branches be assessed before an unnamed tab
      // has earned its semantic button. Omitted descriptors stay assigned for later label edits.
      if (!assignedHere || (!authoredPanel && this.excludedUnnamedDescriptors.has(child))) {
        this.projectSlot(child, this.stagingSlotName, projectedSlots);
        if (!assignedHere) this.projectionPending = true;
        continue;
      }
      if (this.waitForDescriptorUpdate(child as LyraTab)) {
        this.projectionPending = true;
        this.projectSlot(child, this.stagingSlotName, projectedSlots);
        continue;
      }
      const visibleLabel = this.readElementLabel(child as LyraTab);
      const hidden = child.hasAttribute('hidden');
      if (!authoredPanel && (hidden || !visibleLabel)) {
        this.excludedUnnamedDescriptors.add(child);
        this.projectSlot(child, this.stagingSlotName, projectedSlots);
        continue;
      }
      projectedSlots.add(child);
      // A named empty descriptor gets its author-provided panel key as a last-resort accessible
      // name; only an unpaneled descriptor is omitted for having no accessibility-exposed label.
      const label = visibleLabel || slotName;
      const panel = panelsByName.get(slotName);
      const panelSlot = this.panelSlotName(slotName);
      if (panel) this.projectSlot(panel, panelSlot, projectedSlots);
      next.push({
        slotName,
        panelSlot,
        panel: authoredPanel ?? '',
        label,
        hidden,
        href: safeLinkHref(child.getAttribute('href')),
        disabled: child.hasAttribute('disabled'),
        inert: isInertChild(child),
        // An unregistered descriptor has no close request yet; its upgrade resyncs this.
        closable: child.hasAttribute('closable') && typeof (child as LyraTab).requestCloseFromOwner === 'function',
        element: child as LyraTab,
      });
      if (!this.active && child.hasAttribute('active')) this.active = slotName;
    }
    // Keep the complete existing semantic batch while assignment or child upgrade is unresolved;
    // a temporary restaging must not move active selection or erase an unread SSR active hint.
    if (this.projectionPending) {
      for (const child of children) {
        if (this.projectedSlotSnapshots.has(child)) projectedSlots.add(child);
      }
      return this.tabs;
    }
    for (const tab of next)
      this.projectSlot(tab.element, tab.hidden ? this.stagingSlotName : this.tabSlotName(tab.slotName), projectedSlots);
    return next;
  }

  /** Rich tab descriptors are visual-only projections. Their direct default-slot elements are
   * made inert by this group, but the outer real tab still needs the author-visible, accessible
   * label text. Read that text through the same flattened slot shape while preserving every
   * author-owned accessibility exclusion. */
  private readElementLabel(
    tab: LyraTab
  ): string {
    const labelledBy = tab.getAttribute('aria-labelledby');
    if (labelledBy) for (const id of asciiWhitespaceTokens(labelledBy)) this.labelIds.add(id);
    const references = resolveIdReferencesIn(tab.getRootNode(), labelledBy);
    for (const reference of references) this.labelTargets.add(reference);
    const referenced = composedAccessibilityText(references, { referencedRoots: true }).trim();
    const explicit = tab.getAttribute('aria-label')?.trim();
    if (referenced) return referenced;
    if (explicit) return explicit;
    const labelNodes = Array.from(tab.childNodes).filter(
      (node) =>
        node.nodeType !== Node.ELEMENT_NODE ||
        (node as Element).getAttribute('slot') === null ||
        (node as Element).getAttribute('slot') === ''
    );
    return composedAccessibilityText(labelNodes, {
      ancestorBoundary: tab,
      isSubtreeExcluded: (element) => {
        // A hidden descriptor still names its programmatically selected panel.
        if (element === tab && tab.hasAttribute('hidden')) {
          return tab.hasAttribute('inert') || tab.getAttribute('aria-hidden')?.trim().toLowerCase() === 'true';
        }
        return this.isTabLabelSubtreeExcluded(element);
      },
      // A tab's name comes from its own label text, not from whether the group is currently
      // displayed; without this a hidden group falls back to the bare panel id.
      ignoreInheritedVisibility: true,
      // The native rendered-layout check fails for every element under a `display: none`
      // ancestor of the group, so a group mounted hidden named a rich label by its panel key and
      // kept that name once shown. Apply it only while the group itself renders; author exclusion
      // (`hidden`, `aria-hidden`, `inert`, own `display: none`/`content-visibility: hidden`) is
      // pruned by the subtree predicate either way.
      requireRendered: !this.drawerMode && !tab.hasAttribute('hidden') && isHostLayoutRendered(this),
    })
      .replace(/\s+/g, ' ')
      .trim();
  }

  private libraryOwnsSourceInert(element: Element): boolean {
    return (
      this.projectedSourceSnapshots.get(element)?.libraryOwnsInert === true
    );
  }

  private isTabLabelSubtreeExcluded(element: Element): boolean {
    return (
      isTabLabelSubtreeExcludedWithoutInert(element) ||
      (element.hasAttribute('inert') && !this.libraryOwnsSourceInert(element))
    );
  }

  private snapshotProjectedSource(source: Element): ProjectedSourceSnapshot {
    const inert = source.getAttribute('inert');
    return { inert, appliedInert: inert, libraryOwnsInert: false };
  }

  private adoptProjectedSourceInert(
    source: Element,
    snapshot: ProjectedSourceSnapshot
  ): void {
    const current = source.getAttribute('inert');
    if (current !== snapshot.appliedInert) {
      snapshot.inert = current;
      snapshot.libraryOwnsInert = false;
    }
  }

  private makeProjectedSourceInert(
    source: Element,
    snapshot: ProjectedSourceSnapshot
  ): void {
    if (!source.hasAttribute('inert')) {
      source.setAttribute('inert', '');
      snapshot.libraryOwnsInert = true;
    }
    snapshot.appliedInert = source.getAttribute('inert');
  }

  private restoreProjectedSource(
    source: Element,
    snapshot: ProjectedSourceSnapshot
  ): void {
    this.adoptProjectedSourceInert(source, snapshot);
    const before = source.getAttribute('inert');
    if (snapshot.inert === null) source.removeAttribute('inert');
    else source.setAttribute('inert', snapshot.inert);
    if (this.mutationObserver.active && this.contains(source) && source.getAttribute('inert') !== before)
      this.restoredSourceInertWrites.set(source, source.getAttribute('inert'));
  }

  private restoreProjectedSources(): void {
    for (const [source, snapshot] of this.projectedSourceSnapshots) {
      this.restoreProjectedSource(source, snapshot);
    }
    this.projectedSourceSnapshots.clear();
  }

  private observeLabelReferences(): void {
    if (!this.labelIds.size) {
      this.stopLabelObservation?.();
      this.stopLabelObservation = undefined;
    } else if (!this.stopLabelObservation) {
      this.stopLabelObservation = subscribeInheritedAttributes(this.getRootNode(), this.ownerDocument.defaultView?.MutationObserver, {
        // Everything that can change the text a referenced label contributes, including an image's
        // alt, an inert or closed branch and a nested label reference.
        attributes: ['id', 'alt', 'aria-label', 'aria-labelledby', 'aria-hidden', 'hidden', 'inert', 'open', 'class', 'style'],
        characterData: true,
        childList: true,
        changed: records => {
          const textChanged = records.some(record => {
            for (const target of this.labelTargets) if (target.contains(record.target)) return true;
            return false;
          });
          if (textChanged || labelReferenceRecordsMatter(records, this.labelIds, this.labelTargets, this.getRootNode())) this.syncTabs();
        },
      });
    }
  }

  private projectedSources(tabs: readonly TabDef[]): Set<Element> {
    const sources = new Set<Element>();
    for (const tab of tabs) {
      for (const child of Array.from(tab.element.children)) {
        if ((child.getAttribute('slot') ?? '') === '') sources.add(child);
      }
    }
    return sources;
  }

  private syncProjectedSources(tabs: readonly TabDef[]): void {
    const sources = this.projectedSources(tabs);
    for (const [source, snapshot] of this.projectedSourceSnapshots) {
      this.adoptProjectedSourceInert(source, snapshot);
      if (!sources.has(source)) {
        this.restoreProjectedSource(source, snapshot);
        this.projectedSourceSnapshots.delete(source);
      }
    }
    for (const source of sources) {
      const snapshot =
        this.projectedSourceSnapshots.get(source) ??
        this.snapshotProjectedSource(source);
      this.projectedSourceSnapshots.set(source, snapshot);
      this.adoptProjectedSourceInert(source, snapshot);
      this.makeProjectedSourceInert(source, snapshot);
    }
    const observed = this.observedProjectedSources;
    if (this.projectedSourceObserver.active && observed.size === sources.size &&
      [...sources].every(source => observed.has(source))) return;
    // A native MutationObserver cannot drop one target, so a changed set re-arms all of them.
    this.projectedSourceObserver.clear();
    for (const source of sources) this.projectedSourceObserver.observe(source, { attributeFilter: ['inert'] });
    this.observedProjectedSources = sources;
  }

  private adoptProjectedSourceInertStates(): void {
    for (const [source, snapshot] of this.projectedSourceSnapshots) {
      this.adoptProjectedSourceInert(source, snapshot);
    }
  }

  private snapshotProjectedSlot(source: Element): ProjectedSlotSnapshot {
    const slot = source.getAttribute('slot');
    return { slot, appliedSlot: slot, libraryOwnsSlot: false };
  }

  private adoptProjectedSlot(
    source: Element,
    snapshot: ProjectedSlotSnapshot
  ): void {
    const current = source.getAttribute('slot');
    if (current !== snapshot.appliedSlot) {
      snapshot.slot = current;
      snapshot.libraryOwnsSlot = false;
    }
  }

  private projectSlot(
    source: Element,
    slot: string,
    projectedSlots: Set<Element>
  ): void {
    const snapshot =
      this.projectedSlotSnapshots.get(source) ??
      this.snapshotProjectedSlot(source);
    this.projectedSlotSnapshots.set(source, snapshot);
    this.adoptProjectedSlot(source, snapshot);
    if (source.getAttribute('slot') !== slot) {
      source.setAttribute('slot', slot);
      snapshot.libraryOwnsSlot = true;
    }
    snapshot.appliedSlot = source.getAttribute('slot');
    projectedSlots.add(source);
  }

  private restoreProjectedSlot(
    source: Element,
    snapshot: ProjectedSlotSnapshot
  ): void {
    this.adoptProjectedSlot(source, snapshot);
    const before = source.getAttribute('slot');
    if (snapshot.slot === null) source.removeAttribute('slot');
    else source.setAttribute('slot', snapshot.slot);
    if (this.mutationObserver.active && this.contains(source) && source.getAttribute('slot') !== before)
      this.restoredSlotWrites.set(source, source.getAttribute('slot'));
  }

  private syncProjectedSlots(projectedSlots: ReadonlySet<Element>): void {
    for (const [source, snapshot] of this.projectedSlotSnapshots) {
      if (projectedSlots.has(source)) continue;
      this.restoreProjectedSlot(source, snapshot);
      this.projectedSlotSnapshots.delete(source);
    }
  }

  private restoreProjectedSlots(): void {
    for (const [source, snapshot] of this.projectedSlotSnapshots) {
      this.restoreProjectedSlot(source, snapshot);
    }
    this.projectedSlotSnapshots.clear();
  }

  private adoptProjectedSlotStates(): void {
    for (const [source, snapshot] of this.projectedSlotSnapshots) {
      this.adoptProjectedSlot(source, snapshot);
    }
  }

  /** Disabled and inert descriptors cannot select their panels, including through show(). */
  private canSelect(tab: TabDef): boolean {
    return !tab.disabled && !tab.inert && !tab.element.hasAttribute('disabled') && !isInertChild(tab.element);
  }

  /** Only descriptors with a visible strip button can participate in user navigation. */
  private isNavigable(tab: TabDef): boolean {
    return !tab.hidden && !tab.element.hasAttribute('hidden') && this.canSelect(tab);
  }

  /** Keeps `active` resolved to a real, navigable tab -- covers the initial default, a tab disappearing/becoming disabled or inert underneath the current selection, and a consumer assigning `.active` directly. Only a rendered selection displaced by its tab leaving reports `lr-tab-hide`/`lr-tab-show`, moving to the following tab (else the preceding one); the initial default and a direct `.active` write stay silent. Reading the focused element *before* the render that marks the outgoing button `inert` is what lets `updated()` rehome real focus rather than leaving it stranded on `<body>`. */
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Assignment must settle before the initial active value or source SSR hints are repaired.
    // A server render and its hydrating first update cannot see the tabs yet, so neither repairs.
    if (this.projectionPending || this.renderSlotPresence(false)) return;
    if (this.hasUpdated && !this.menuMode && (changed.has('overflow') || changed.has('placement'))) {
      const focus = shadowFocusTarget(this);
      this.rehomeTabFocus ||= !!focus && (focus === this.moreButton() || !!this.menuPanel()?.contains(focus));
      this.moreFocused = false;
      this.closeOverflow(false);
    }
    if (changed.has('active') && !this.isCollapsed(this.active)) this.moreFocused = false;
    if (!changed.has('tabs') && !changed.has('active') && !changed.has('noPanels')) return;
    // A programmatic selection (a "Next" button inside the panel calling `show()`) hides the panel
    // that holds focus; capture it so `updated()` can hand focus to the newly selected tab.
    if (this.hasUpdated) {
      const shown = this.renderRoot.querySelector<HTMLElement>('[part="panel"]:not([hidden])');
      this.panelFocusRepair = shown ? captureComposedFocusRepair(shown, shown) : null;
    }
    // Manual activation can focus an unselected occurrence: its removal needs focus repair even
    // while the selected tab remains valid. Inspect the old button before keyed rendering removes it.
    const focused = shadowFocusTarget(this);
    if (this.menuOpen && focused?.getAttribute('part') === 'overflow-item') {
      const name = focused.getAttribute('data-slot');
      if (!this.tabs.some(tab => tab.slotName === name && this.isNavigable(tab))) {
        this.scheduleAfterUpdate(() => {
          // The removed item may have been the last collapsed tab, which closes the menu itself.
          const panel = this.menuOpen ? this.menuPanel() : null;
          if (panel) (panel.querySelector<HTMLElement>('[part="overflow-item"][aria-disabled="false"]') ?? panel).focus();
          else this.focusTabButton(this.rovingTab);
        }, 'tab-overflow-item-focus');
      }
    }
    const focusedSlot = focused?.getAttribute('part') === 'tab'
      ? focused.getAttribute('data-slot')
      : null;
    const focusedTab = this.tabs.find(tab => tab.slotName === focusedSlot);
    if (focusedTab && this.isNavigable(focusedTab) && Boolean(focusedTab.href) !== (focused?.localName === 'a')) {
      this.scheduleAfterUpdate(() => this.focusTabButton(focusedTab.slotName), 'tab-link-focus');
    }
    if (focusedSlot !== null && (!focusedTab || !this.isNavigable(focusedTab))) {
      this.rehomeTabFocus = true;
      this.focusedTab = this.active;
    }
    // A focused close action whose tab left or stopped being closable is removed by this render.
    if (focused?.hasAttribute('data-close-tab')) {
      const closing = this.tabs.find(tab => tab.slotName === focused.getAttribute('data-close-tab'));
      if (!closing || !closing.closable || !this.isNavigable(closing)) this.rehomeTabFocus = true;
    }
    const current = this.tabs.find((t) => t.slotName === this.active);
    // A hidden descriptor remains a valid programmatic selection. When an existing strip tab
    // becomes hidden, repair the selection just as if its button had been removed.
    const before = (changed.get('tabs') as TabDef[] | undefined) ?? this.tabs;
    const justHidden = current?.hidden && !changed.has('active') &&
      before.some(tab => tab.element === current.element && !tab.hidden);
    if (current && this.canSelect(current) && !justHidden) return;
    // With no tabs at all there is nothing to repair to: a name assigned while the tabs are still
    // loading is kept for them. Only the last tab leaving an existing selection still clears it.
    if (this.tabs.length === 0 && (before.length === 0 || changed.has('active'))) return;
    const outgoing = this.active;
    const at = this.hasUpdated && changed.has('tabs') && !changed.has('active')
      ? before.findIndex((t) => t.slotName === outgoing)
      : -1;
    const renamed = at < 0 ? undefined : this.tabs.find((t) => t.element === before[at]!.element && this.isNavigable(t));
    let candidates: (TabDef | undefined)[] = this.tabs;
    if (at >= 0) {
      const liveByName = new Map<string, TabDef>();
      for (const tab of this.tabs) {
        if (!liveByName.has(tab.slotName)) liveByName.set(tab.slotName, tab);
      }
      candidates = [...before.slice(at + 1), ...before.slice(0, at).reverse()]
        .map((tab) => liveByName.get(tab.slotName));
    }
    // When no neighbour of the outgoing tab survives (every tab replaced at once), any navigable
    // tab still beats blanking every panel.
    this.active = (renamed ?? candidates.find((t) => t && this.isNavigable(t)) ??
      this.tabs.find((t) => this.isNavigable(t)))?.slotName ?? '';
    // Manual and no-panels focus may rest on another surviving tab; only a lost one follows.
    const remembered = this.tabs.find(tab => tab.slotName === this.focusedTab);
    if (this.rehomeTabFocus || !remembered || !this.isNavigable(remembered)) this.focusedTab = this.active;
    if (at >= 0 && !renamed) {
      const incoming = this.tabs.find(tab => tab.slotName === this.active);
      this.scheduleAfterUpdate(() => {
        this.emit('lr-tab-hide', { name: outgoing });
        if (incoming && this.isCurrentTab(incoming)) this.emit('lr-tab-show', { name: incoming.slotName });
      }, 'tab-self-correction');
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('tabs')) this.queueProjectionReconciliation();
    if (!this.projectionPending && (changed.has('active') || changed.has('tabs')))
      this.syncElementActiveState();
    if ((changed.has('active') || changed.has('tabs')) && this.active) this.requestReveal(this.active);
    // Observe visible and measurement-only buttons with the tablist's existing observer.
    // Their border boxes also catch padding changes when the label and tablist stay the same size.
    this.scrollOverflow.observeExtra(
      this.renderRoot.querySelectorAll('[part="tab"], [part="overflow-trigger"]'),
      'border-box',
    );
    if (this.overflow === 'drawer') this.scrollOverflow.observeExtra([this]);
    // A load abandoned by leaving drawer mode no longer gates updateComplete.
    this.drawerRegistration = this.drawerMode ? loadLazyChildren('tab-group', this.renderRoot) : undefined;
    if (changed.has('drawerMode') && this.drawerFocusRepair) {
      const repair = this.drawerFocusRepair;
      this.drawerFocusRepair = null;
      // The drawer trigger stays hidden until the drawer module defines it; the strip it leaves in
      // the page then still holds the roving tab.
      applyComposedFocusRepair(repair, () => [this.drawerMode ? this.moreButton() : null, this.tabButton(this.rovingTab)]);
    }
    // The scroll controls this render laid out, before the measurement below can change them.
    const renderedControls = [this.scrollStartAvailable, this.scrollEndAvailable] as const;
    this.measureTabScrollEdges();
    this.flushPendingReveal(renderedControls);
    if (this.menuOpen && (!this.menuMode || !this.collapsedTabs.size)) this.closeOverflow(false);
    const panelFocus = this.panelFocusRepair;
    this.panelFocusRepair = null;
    if (panelFocus && (!panelFocus.owner.isConnected || panelFocus.owner.hasAttribute('hidden'))) {
      applyComposedFocusRepair(panelFocus, () => [
        this.drawerMode && !this.drawerExpanded ? this.moreButton() : null,
        this.isCollapsed(this.rovingTab) ? this.moreButton() : this.tabButton(this.rovingTab),
        this.renderRoot.querySelector<HTMLElement>('[part="panel"]:not([hidden])'),
      ]);
    }
    // A presentation change this pass requested (drawer mode, say) replaces the controls once more,
    // so the repair waits for the update that renders the final ones.
    if (!this.rehomeTabFocus || this.isUpdatePending) return;
    this.rehomeTabFocus = false;
    this.focusTabButton(this.rovingTab);
  }

  /** Whether `tab` still holds the selection a just-committed switch gave it. An unregistered
   *  descriptor has no `panel`/`disabled` properties yet, so its attributes stand in for them. */
  private isCurrentTab(tab: TabDef): boolean {
    const element: Element & Partial<Pick<LyraTab, 'panel' | 'disabled'>> = tab.element;
    const panel = typeof element.panel === 'string' ? element.panel : element.getAttribute('panel') ?? '';
    return this.isConnected && this.active === tab.slotName && element.parentNode === this &&
      panel === tab.panel && element.disabled !== true && !element.hasAttribute('disabled') && !isInertChild(element);
  }

  /** Activates `tab` (no-op for a disabled tab or one that's already active), emitting
   *  `lr-tab-hide` for the outgoing tab before `lr-tab-show` for the incoming one, so a listener
   *  that tears down the old panel always runs before the one that builds the new one. */
  private selectTab(tab: TabDef): void {
    if (!this.canSelect(tab) || tab.slotName === this.active) return;
    const previous = this.active;
    this.active = tab.slotName;
    if (this.isNavigable(tab)) this.focusedTab = tab.slotName;
    if (previous) this.emit('lr-tab-hide', { name: previous });
    if (!this.isCurrentTab(tab)) return;
    this.emit('lr-tab-show', { name: tab.slotName });
  }

  /** The user-driven wrapper around `selectTab`: it additionally reports the activation itself,
   *  including the re-pick of the already-active tab that `lr-tab-show` is defined to stay silent
   *  for. See the class doc's `lr-activate` entry. Kept separate from `selectTab` so the public
   *  `show()` method stays a programmatic move rather than a synthesized user gesture. */
  private activateTab(tab: TabDef): boolean {
    if (!this.isNavigable(tab)) return false;
    if (tab.slotName !== this.active) {
      const request = requestThenCommit({
        requestDetail: { value: tab.slotName, previousValue: this.active },
        emitRequest: (detail, init: { cancelable: true }) =>
          this.emit('lr-tab-group-select-request', detail, init),
        guard: this.selectGuard,
        commit: () => { if (this.isNavigable(tab)) this.selectTab(tab); },
      });
      if (request.defaultPrevented || this.active !== tab.slotName) return false;
    }
    if (!this.isNavigable(tab)) return false;
    if (this.isCurrentTab(tab)) this.emit('lr-activate', { value: tab.slotName });
    return true;
  }

  /** Show the panel named by an enabled, non-inert `<lr-tab panel>`, including a hidden tab. */
  show(panel: string): void {
    const tab = this.tabs.find((candidate) => candidate.slotName === panel);
    if (tab) this.selectTab(tab);
  }

  /** Mirrors selection onto public `active` hints for SSR-compatible tab/panel children. */
  private syncElementActiveState(): void {
    const definitions = new Map<Element, TabDef>();
    for (const tab of this.tabs) {
      if (!definitions.has(tab.element)) definitions.set(tab.element, tab);
    }
    for (const child of Array.from(this.children)) {
      if (child.localName === tag('tab')) {
        const definition = definitions.get(child);
        child.toggleAttribute(
          'active',
          definition?.slotName === this.active
        );
      } else if (child.localName === tag('tab-panel')) {
        child.toggleAttribute(
          'active',
          child.getAttribute('name') === this.active
        );
      }
    }
  }

  /** Moves the roving focus without selecting -- the `activation="manual"` path. */
  private focusOnly(tab: TabDef): void {
    this.focusedTab = tab.slotName;
    this.focusTabButton(tab.slotName);
  }

  /** Whichever tab currently owns `tabindex="0"`. Under `auto` that is always the selected tab;
   *  under `manual` focus may sit elsewhere, and it must fall back to the selection whenever the
   *  remembered tab has gone away or become disabled. */
  private get rovingTab(): string {
    const selected = this.tabs.find(tab => tab.slotName === this.active && this.isNavigable(tab));
    if (!this.noPanels && this.activation !== 'manual' && selected) return selected.slotName;
    const remembered = this.tabs.find(tab => tab.slotName === this.focusedTab && this.isNavigable(tab));
    return (remembered ?? selected ?? this.tabs.find(tab => this.isNavigable(tab)))?.slotName ?? '';
  }

  /** The event-target tab is authoritative even when a controlled `active` write or manual-mode
   * memory points elsewhere. Fall back to real shadow focus, then to the current roving state only
   * when keyboard input did not originate from an owned tab button. */
  private keyboardOriginTab(
    event: KeyboardEvent,
    navigable: TabDef[]
  ): TabDef | undefined {
    const eventButton = event
      .composedPath()
      .find(
        (candidate): candidate is HTMLElement =>
          (candidate as Partial<Node>).nodeType === 1 &&
          (candidate as Partial<Element>).getAttribute?.('part') === 'tab' &&
          (candidate as Element).getRootNode() === this.renderRoot
      );
    const focused = shadowFocusTarget(this);
    const button =
      eventButton ??
      (focused?.getAttribute('part') === 'tab'
        ? (focused as HTMLElement)
        : undefined);
    const owned = button?.dataset['slot'];
    return (
      navigable.find((tab) => tab.slotName === owned) ??
      navigable.find((tab) => tab.slotName === this.rovingTab)
    );
  }

  /** Moves real DOM focus to tab `slotName`'s button. Safe to call immediately (no `updateComplete` wait): every tab button already exists in the DOM regardless of its current `tabindex`, and `tabindex="-1"` elements are still focusable via script. */
  private focusTabButton(slotName: string, options?: FocusOptions): boolean {
    const tabButton = this.tabButton(slotName);
    const primary = (this.drawerMode && !this.drawerExpanded) || this.isCollapsed(slotName)
      ? this.moreButton() : tabButton;
    // The drawer trigger cannot take focus before the drawer module defines it; the strip, still in
    // the page meanwhile, can.
    for (const button of primary === tabButton ? [tabButton] : [primary, tabButton]) {
      if (!button) continue;
      button.focus(options);
      if (shadowFocusTarget(this) === button) return true;
    }
    return false;
  }

  private requestReveal(slotName: string): void {
    this.pendingReveal = slotName;
    this.revealPasses = 0;
  }

  /** Reveals the pending tab once its button exists. A scroll control that the measurement or the
   *  reveal shows or hides changes the strip's width on the next render, so the reveal stays
   *  pending until the controls match the ones `renderedControls` laid out, for at most four
   *  passes. */
  private flushPendingReveal(renderedControls: readonly [boolean, boolean]): void {
    const slotName = this.pendingReveal;
    if (!slotName || this.projectionPending || !this.tabButton(slotName)) return;
    if (slotName !== this.active) {
      this.pendingReveal = null;
      return;
    }
    this.revealTab(slotName);
    this.measureScrollEdgeAvailability(this.renderRoot.querySelector<HTMLElement>('[part~="tablist"]'));
    this.revealPasses += 1;
    const settled = renderedControls[0] === this.scrollStartAvailable && renderedControls[1] === this.scrollEndAvailable;
    if (settled || this.revealPasses >= 4) this.pendingReveal = null;
  }

  /** Scrolls the tab strip, and only the strip, so the tab for `slotName` is fully in view. A tab
   *  folded into the overflow menu, or a strip that does not scroll, is left alone. The scroll is
   *  instant: a page-level smooth `scroll-behavior` must not leave the new tab half hidden. */
  private revealTab(slotName: string): void {
    if (this.isCollapsed(slotName)) return;
    const list = this.renderRoot.querySelector<HTMLElement>('[part~="tablist"]');
    const button = this.tabButton(slotName);
    if (!list || !button) return;
    const horizontal = list.scrollWidth > list.clientWidth;
    const vertical = list.scrollHeight > list.clientHeight;
    if (!horizontal && !vertical) return;
    const outer = list.getBoundingClientRect();
    const inner = button.getBoundingClientRect();
    const delta = (start: number, end: number, from: number, to: number): number =>
      from < start ? from - start : to > end ? Math.min(to - end, from - start) : 0;
    // Bounding-box deltas are physical, and so is scrollLeft's direction under RTL in every engine.
    // A tab wider than the strip shows its start, which is the right edge under RTL: mirror the axis.
    const left = !horizontal
      ? 0
      : this.effectiveDirection === 'rtl'
        ? -delta(-outer.right, -outer.left, -inner.right, -inner.left)
        : delta(outer.left, outer.right, inner.left, inner.right);
    const top = vertical ? delta(outer.top, outer.bottom, inner.top, inner.bottom) : 0;
    if (left === 0 && top === 0) return;
    if (typeof list.scrollBy === 'function') list.scrollBy({ left, top, behavior: 'instant' });
    else {
      list.scrollLeft += left;
      list.scrollTop += top;
    }
  }

  private tabButton(slotName: string): HTMLElement | undefined {
    const buttons = this.renderRoot.querySelectorAll<HTMLElement>('[part="tab"]');
    return Array.from(buttons).find((button) => button.dataset['slot'] === slotName);
  }

  /** Moves keyboard focus to the real tab button of the enabled, non-inert tab whose `panel` is
   *  `panel` (or the More trigger for a collapsed tab), and moves the roving tab stop with it.
   *  Under `activation="auto"` focus and selection
   *  move together, so focusing an unselected tab also selects it exactly as `show()` does
   *  (`lr-tab-hide`/`lr-tab-show`, never `lr-activate`); under `manual` only focus moves. A missing,
   *  hidden, disabled or inert tab leaves focus and selection unchanged, and so does a tab added since the
   *  group last read its children (await `updateComplete` first). Returns `true` when the target
   *  receives or already holds focus. If the browser cannot focus the target, returns `false`
   *  without updating selection or the roving tab stop. */
  focusTab(panel: string, options?: FocusOptions): boolean {
    const tab = this.tabs.find((candidate) => candidate.slotName === panel);
    return tab ? this.focusTabDefinition(tab, options) : false;
  }

  /** @internal `<lr-tab>.focus()` seam: focuses the real button projecting `element`. */
  focusTabElement(element: Element, options?: FocusOptions): boolean {
    const tab = this.tabs.find((candidate) => candidate.element === element);
    return tab ? this.focusTabDefinition(tab, options) : false;
  }

  /** @internal `<lr-tab>.blur()` seam: blurs the real button projecting `element` if it has focus. */
  blurTabElement(element: Element): void {
    const tab = this.tabs.find((candidate) => candidate.element === element);
    const focused = shadowFocusTarget(this) as HTMLElement | null;
    if (!tab || !focused) return;
    // A collapsed tab is focused through More or its menu item; the drawer trigger stands for every
    // tab while the drawer is closed.
    const owns = focused === this.tabButton(tab.slotName) ||
      (focused.getAttribute('part') === 'overflow-item' && focused.getAttribute('data-slot') === tab.slotName) ||
      (focused === this.moreButton() && (this.isCollapsed(tab.slotName) || (this.drawerMode && !this.drawerExpanded)));
    if (owns) focused.blur();
  }

  private focusTabDefinition(tab: TabDef, options?: FocusOptions): boolean {
    if (!this.isNavigable(tab)) return false;
    const revision = this.tabFocusRevision;
    // Focus handlers can redirect focus before focus() returns. Commit only after native focus succeeds.
    if (!this.focusTabButton(tab.slotName, options) || !this.isNavigable(tab)) return false;
    // Two collapsed tabs can share the same More button. A nested successful request owns the state.
    if (revision !== this.tabFocusRevision) return true;
    this.tabFocusRevision += 1;
    if (this.noPanels || this.activation === 'manual') this.focusedTab = tab.slotName;
    else this.selectTab(tab);
    return true;
  }

  /** Whether the strip runs down the side rather than across the top -- which decides both the
   *  navigation keys and `aria-orientation`. */
  private get isVertical(): boolean {
    return this.placement === 'start' || this.placement === 'end';
  }

  private onTabListKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    const navigable = this.tabs.filter((t) => this.isNavigable(t) && !this.isCollapsed(t.slotName));
    const hasMore = this.menuMode && this.collapsedTabs.size > 0;
    const onMore = hasMore && e.composedPath().includes(this.moreButton()!);
    if (onMore && this.pendingMenu && (e.key === 'Tab' || e.key === 'Escape')) {
      if (e.key === 'Escape') e.preventDefault();
      this.closeOverflow(false);
      return;
    }
    if (onMore && ['ArrowDown', 'ArrowUp', 'Enter', ' ', 'Spacebar'].includes(e.key)) {
      e.preventDefault();
      if (!isRepeatedActivationKey(e)) void this.openOverflow(e.key === 'ArrowUp');
      return;
    }
    if (onMore && e.key === 'Delete') return;
    if (!hasMore && navigable.length === 0) return;
    const origin = this.keyboardOriginTab(e, navigable);
    const currentIndex = origin ? navigable.indexOf(origin) : -1;

    if (e.key === 'Delete') {
      if (!origin?.closable) return;
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      origin.element.requestCloseFromOwner();
      return;
    }

    // A vertical strip navigates with Up/Down per the APG; a horizontal one with Left/Right, which
    // swap under RTL the same way lr-multi-split/lr-tree handle physical directions. Up/Down are never
    // direction-dependent -- block flow does not reverse under RTL.
    // Manual activation commits the focused tab; the APG requires this precisely because automatic
    // activation would reveal every panel arrowed past.
    if (origin?.href && e.key === 'Enter' && e.shiftKey) return;
    if (
      !this.noPanels && (this.activation === 'manual' || (origin?.href && e.key !== 'Enter')) &&
      (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar')
    ) {
      if (!origin) return;
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      if (origin.href) this.tabButton(origin.slotName)?.click();
      else if (this.activateTab(origin)) this.dismissDrawer();
      return;
    }

    const targetIndex = resolveListMove(e, {
      count: navigable.length + Number(hasMore),
      current: onMore ? navigable.length : currentIndex,
      orientation: this.isVertical || this.drawerMode ? 'vertical' : 'horizontal',
      direction: this.effectiveDirection,
    });
    if (targetIndex === null) return;
    e.preventDefault();
    if (hasMore && targetIndex === navigable.length) {
      this.moreButton()?.focus();
      return;
    }
    const target = navigable[targetIndex]!; // safe: navigable non-empty (checked) and targetIndex in [0, length)
    if (this.noPanels || this.activation === 'manual') {
      this.focusOnly(target);
      return;
    }
    if (this.activateTab(target)) this.focusTabButton(target.slotName);
  };

  private tabId(slotName: string): string {
    return this.idsFor(slotName).tab;
  }
  private panelId(slotName: string): string {
    return this.idsFor(slotName).panel;
  }
  private idsFor(slotName: string): { tab: string; panel: string } {
    const existing = this.idsBySlot.get(slotName);
    if (existing) return existing;
    const token = `${this.baseId}-${this.nextOpaqueId++}`;
    const ids = { tab: `${token}-tab`, panel: `${token}-panel` };
    this.idsBySlot.set(slotName, ids);
    return ids;
  }
  /** Derives the `slot` an `<lr-tab>` is projected into -- its own button. */
  private tabSlotName(slotName: string): string {
    return `${slotName}-tab`;
  }

  /** Every authored tab `panel` and panel `name`, read with the last child model. */
  private authoredNames: ReadonlySet<string> = new Set();

  /** Keeps a panel's public name separate from author-accessible navigation slots and from every
   *  tab's own projection slot: a panel named `x-tab` beside a tab for `x` would otherwise land in
   *  that tab's button. */
  private panelSlotName(slotName: string): string {
    if (slotName === 'nav-start' || slotName === 'nav-end') return `${this.stagingSlotName}-${slotName}`;
    const stem = slotName.endsWith('-tab') ? slotName.slice(0, -'-tab'.length) : undefined;
    return stem !== undefined && (this.authoredNames.has(stem) || stem.startsWith(SYNTHETIC_PANEL_PREFIX))
      ? `${this.stagingSlotName}-panel-${slotName}`
      : slotName;
  }

  private get menuMode(): boolean {
    return this.overflow === 'menu' && !this.isVertical;
  }

  private isCollapsed(name: string): boolean {
    return this.menuMode && this.collapsedTabs.has(name);
  }

  private onMenuStripFocus = (event: FocusEvent): void => {
    this.moreFocused = event.composedPath().includes(this.moreButton()!);
  };

  /** Leaving the strip hands its tab stop back to the roving tab; opening More's menu does not. */
  private onMenuStripFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget as Node | null;
    if (next && ((event.currentTarget as Node).contains(next) || this.menuPanel()?.contains(next))) return;
    this.moreFocused = false;
  };

  private moreButton(): HTMLButtonElement | null {
    return this.renderRoot.querySelector('[part="overflow-trigger"]');
  }

  private menuPanel(): HTMLElement | null {
    return this.renderRoot.querySelector('[part="overflow-menu"]');
  }

  private queueOverflowMeasurement(measure: () => void): void {
    if (this.overflowMeasurePending) return;
    this.overflowMeasurePending = true;
    this.overflowMeasureFrame ??= new OwnerAnimationFrameWaiter(this);
    void this.overflowMeasureFrame.wait().then(current => {
      this.overflowMeasurePending = false;
      if (current) measure();
    });
  }

  private measureMenuTabs(list: HTMLElement): void {
    const trigger = this.moreButton();
    const win = this.ownerDocument.defaultView;
    if (!trigger || !win || !list.clientWidth) return;
    const css = win.getComputedStyle(list);
    const gap = Number.parseFloat(css.columnGap) || 0;
    const available = list.clientWidth - (Number.parseFloat(css.paddingInlineStart) || 0)
      - (Number.parseFloat(css.paddingInlineEnd) || 0);
    // All original buttons stay measurable, including rich slotted labels. Read layout once
    // before changing the partition. Fractional widths matter across a long row of tabs.
    const buttons = Array.from(list.querySelectorAll<HTMLElement>('[part="tab"]'));
    const widths = buttons.map(button => button.getBoundingClientRect().width);
    const fullWidth = widths.reduce((sum, width, index) => sum + width + (index ? gap : 0), 0);
    const next = new Set<string>();
    if (fullWidth > available) {
      let used = trigger.getBoundingClientRect().width;
      for (let i = 0; i < buttons.length; i++) {
        used += widths[i]! + gap;
        if (used > available) next.add(buttons[i]!.dataset['slot']!);
      }
    }
    this.setCollapsedTabs(next);
  }

  private setCollapsedTabs(next: Set<string>): void {
    const before = this.collapsedTabs;
    if (before.size === next.size && [...next].every(name => before.has(name))) return;
    const focused = shadowFocusTarget(this);
    const onMore = focused === this.moreButton() && focused !== null;
    const focusedName = focused?.getAttribute('data-slot');
    const inMenu = !!focused && this.menuPanel()?.contains(focused);
    this.collapsedTabs = next;
    if ((inMenu && focusedName && !next.has(focusedName)) || !next.size) this.closeOverflow(false);
    if (!next.size) this.moreFocused = false;
    if ((focusedName && before.has(focusedName) !== next.has(focusedName)) || ((onMore || inMenu) && !next.size)) {
      const name = focusedName ?? this.rovingTab;
      this.scheduleAfterUpdate(() => this.focusTabButton(name), 'tab-overflow-focus');
    }
  }

  private renderMore(rovingTab: string): TemplateResult {
    const shown = this.collapsedTabs.size > 0;
    const selected = this.isCollapsed(this.active);
    return html`<button type="button" part="overflow-trigger"
      role=${shown ? this.noPanels ? nothing : 'tab' : 'presentation'}
      ?hidden=${!shown}
      aria-hidden=${shown ? nothing : 'true'}
      aria-haspopup="menu" aria-expanded=${String(this.menuOpen)}
      aria-selected=${this.noPanels ? nothing : String(selected)}
      ?data-current-overflow=${this.noPanels && selected}
      aria-controls=${this.menuOpen ? this.baseId + '-overflow' : selected && !this.noPanels ? this.panelId(this.active) : nothing}
      tabindex=${shown && (this.noPanels || this.moreFocused || this.isCollapsed(rovingTab)) ? 0 : -1}
      @click=${() => { if (this.menuOpen || this.pendingMenu) this.closeOverflow(true); else void this.openOverflow(); }}
    >${this.localize('tabGroupMore')}${selected ? html`<span part="active-tab-indicator" aria-hidden="true"></span>` : nothing}</button>`;
  }

  private onControlClick(event: MouseEvent, tab: TabDef, inMenu = false): void {
    if (event.defaultPrevented) return;
    if (!this.isNavigable(tab)) {
      event.preventDefault();
      return;
    }
    if (tab.href && isModifiedLinkClick(event)) return;
    if (!this.activateTab(tab)) event.preventDefault();
    // Focus returns to More only from the menu itself: a selection listener may have moved it on.
    else if (inMenu) this.closeOverflow(!!this.menuPanel()?.contains(shadowFocusTarget(this)));
    else {
      this.dismissDrawer();
      // A click on the already active, partly hidden tab changes nothing that would reveal it, and
      // the scroll it causes can show a scroll control: reveal it the same way as a new tab.
      this.requestReveal(tab.slotName);
      this.flushPendingReveal([this.scrollStartAvailable, this.scrollEndAvailable]);
    }
  }

  private renderOverflowMenu(): TemplateResult {
    // Bound flush here and in the other block wrappers below: under an inherited white-space: pre*
    // the template's own line breaks would render as blank lines.
    return html`<div part="overflow-menu" role="menu" id=${this.baseId + '-overflow'}
      aria-label=${this.localize('tabGroupMore')} tabindex="-1" @keydown=${this.onMenuKeyDown}
      >${repeat(this.tabs.filter(tab => !tab.hidden && this.isCollapsed(tab.slotName)), tab => tab.slotName,
        tab => {
          const href = this.isNavigable(tab) && tab.href;
          const control = href ? literal`a` : literal`button`;
          return staticHtml`<${control} type=${href ? nothing : 'button'} href=${href || nothing} part="overflow-item" role=${this.noPanels ? 'menuitem' : 'menuitemradio'} tabindex="-1"
          data-slot=${tab.slotName} aria-checked=${this.noPanels ? nothing : String(tab.slotName === this.active)}
          aria-current=${this.noPanels && tab.slotName === this.active ? 'page' : nothing}
          aria-keyshortcuts=${this.isNavigable(tab) && tab.closable ? 'Delete' : nothing}
          aria-disabled=${String(!this.isNavigable(tab))} ?disabled=${!this.isNavigable(tab)}
          @click=${(event: MouseEvent) => this.onControlClick(event, tab, true)}
        >${tab.label}</${control}>`;
        })}</div>`;
  }

  private async openOverflow(last = false): Promise<void> {
    if (this.menuOpen || this.pendingMenu || !this.menuMode || !this.collapsedTabs.size) return;
    const previousFocus = activeFocusFromHost(this);
    const previousShadowFocus = shadowFocusTarget(this);
    const focusMoved = () => previousFocus !== activeFocusFromHost(this) || previousShadowFocus !== shadowFocusTarget(this);
    // A first open can wait on the lazy menu chunk. Light-dismiss and invalidate that request
    // while it is pending, just as the registered overlay will once it owns the popup.
    const pending = this.pendingMenu = new DocumentPointerListener(this, event => {
      if (!event.composedPath().includes(this.moreButton()!)) this.closeOverflow(false);
    });
    pending.bind();
    const runtime = this.menuRuntime ??= import('./tab-group-overflow-menu.js');
    let mountMenu: typeof mountTabOverflowMenu;
    try {
      ({ mountTabOverflowMenu: mountMenu } = await runtime);
    } catch {
      if (this.menuRuntime === runtime) this.menuRuntime = undefined;
      if (this.pendingMenu === pending) this.closeOverflow(false);
      return;
    }
    if (this.pendingMenu !== pending) return;
    if (focusMoved() || !this.isConnected || !this.menuMode || !this.collapsedTabs.size) {
      this.closeOverflow(false);
      return;
    }
    this.menuOpen = true;
    await this.updateComplete;
    const trigger = this.moreButton();
    const panel = this.menuPanel();
    if (this.pendingMenu !== pending) return;
    pending.unbind();
    this.pendingMenu = undefined;
    if (!this.menuOpen || !this.isConnected || !panel || !trigger) {
      if (this.menuOpen) this.closeOverflow(false);
      return;
    }
    const session = this.menuSession = mountMenu(this, trigger, panel, this.placement === 'bottom',
      restoreFocus => this.closeOverflow(restoreFocus));
    const placed = await session.ready;
    if (this.menuSession !== session) return;
    if (!placed || focusMoved()) {
      this.closeOverflow(!focusMoved());
      return;
    }
    const items = panel.querySelectorAll<HTMLElement>('[part="overflow-item"][aria-disabled="false"]');
    const target = last ? items[items.length - 1] : panel.querySelector<HTMLElement>('[part="overflow-item"][aria-disabled="false"]:is([aria-checked="true"], [aria-current="page"])') ?? items[0];
    (target ?? panel).focus();
  }

  private closeOverflow(restoreFocus: boolean): void {
    this.pendingMenu?.unbind();
    this.pendingMenu = undefined;
    this.menuOpen = false;
    this.menuSession?.close(restoreFocus);
    this.menuSession = undefined;
  }

  private onMenuKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    if (event.key === 'Tab') {
      // Put native sequential navigation back at the trigger before the browser handles Tab.
      this.closeOverflow(true);
      return;
    }
    // Bound on the overflow menu itself.
    const items = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[part="overflow-item"][aria-disabled="false"]'));
    const current = items.findIndex(item => event.composedPath().includes(item));
    if ((event.key === ' ' || event.key === 'Spacebar') && items[current]?.localName === 'a') {
      event.preventDefault();
      if (!isRepeatedActivationKey(event)) items[current]?.click();
      return;
    }
    if (event.key === 'Delete') {
      const name = items[current]?.dataset['slot'];
      const tab = this.tabs.find(candidate => candidate.slotName === name);
      if (!tab?.closable || !this.isNavigable(tab)) return;
      event.preventDefault();
      if (!isRepeatedActivationKey(event)) tab.element.requestCloseFromOwner();
      return;
    }
    const index = resolveListMove(event, { current, count: items.length, orientation: 'vertical' });
    if (index !== null) {
      event.preventDefault();
      items[index]?.focus();
    }
  };

  /** Whether either upstream's opt-out attribute is set. Both are read; neither wins. */
  private get scrollControlsSuppressed(): boolean {
    return this.withoutScrollControls || this.noScrollControls;
  }

  private dismissDrawer(): void {
    const drawer = this.renderRoot.querySelector<HTMLElementTagNameMap['lr-drawer']>('[part="overflow-drawer"]');
    if (drawer?.open) void drawer.hide();
  }

  private measureDrawerMode(): void {
    let compact = false;
    if (this.overflow === 'drawer' && !this.isVertical && this.tabs.some(tab => !tab.hidden)) {
      const threshold = resolveCssLength(this.mobileBreakpoint, { host: this });
      const style = this.ownerDocument.defaultView?.getComputedStyle(this);
      if (threshold !== undefined && style) {
        // A group under a display:none ancestor reports its specified size (often auto) and a
        // collapsed allocation reports zero; neither says which side of the breakpoint it is on,
        // so the current presentation stays until a real allocation arrives.
        const inlineSize = Number.parseFloat(style.inlineSize);
        if (!isHostLayoutRendered(this) || !(inlineSize > 0)) return;
        const edges = style.boxSizing === 'border-box'
          ? [style.paddingInlineStart, style.paddingInlineEnd, style.borderInlineStartWidth, style.borderInlineEndWidth]
              .reduce((sum, length) => sum + (Number.parseFloat(length) || 0), 0)
          : 0;
        compact = inlineSize - edges <= threshold;
      }
    }
    if (compact === this.drawerMode) return;
    const focused = shadowFocusTarget(this);
    const repair = focused?.closest<HTMLElement>('[part="tab"], [part="overflow-trigger"], [part="overflow-drawer"]');
    this.drawerMode = compact;
    this.drawerExpanded = false;
    this.drawerFocusRepair = repair ? captureComposedFocusRepair(repair, repair) : null;
  }

  private measureTabScrollEdges(fromScrollOverflow = false): void {
    this.measureDrawerMode();
    const tablist =
      this.renderRoot.querySelector<HTMLElement>('[part~="tablist"]');
    if (tablist && this.menuMode) this.measureMenuTabs(tablist);
    else if (this.collapsedTabs.size) this.setCollapsedTabs(new Set());
    this.measureScrollEdgeAvailability(tablist, fromScrollOverflow);
  }

  /** Logical edge availability for the scroll controls; a scroll cannot change the allocation, so
   *  the scroll listener runs only this part of the measurement. */
  private measureScrollEdgeAvailability(
    tablist: HTMLElement | null,
    reuseControllerEdges = false
  ): void {
    if (!tablist || this.isVertical || this.menuMode || this.drawerMode) {
      this.setTabScrollEdges(false, false, tablist);
      return;
    }
    if (reuseControllerEdges) {
      this.setTabScrollEdges(
        tablist.hasAttribute('data-scroll-start'),
        tablist.hasAttribute('data-scroll-end'),
        tablist
      );
      return;
    }
    const { atStart, atEnd } = scrollEdgePosition(tablist, true, this.effectiveDirection === 'rtl');
    this.setTabScrollEdges(!atStart, !atEnd, tablist);
  }

  private setTabScrollEdges(
    start: boolean,
    end: boolean,
    tablist?: HTMLElement | null
  ): void {
    if (tablist) {
      if (tablist.hasAttribute('data-scroll-start') !== start) {
        tablist.toggleAttribute('data-scroll-start', start);
      }
      if (tablist.hasAttribute('data-scroll-end') !== end) {
        tablist.toggleAttribute('data-scroll-end', end);
      }
    }
    if (
      start === this.scrollStartAvailable &&
      end === this.scrollEndAvailable
    ) {
      return;
    }
    this.scrollStartAvailable = start;
    this.scrollEndAvailable = end;
  }

  private onTabListScroll = (event: Event): void => {
    this.measureScrollEdgeAvailability(event.currentTarget as HTMLElement);
  };

  /**
   * Scrolls the tab row one step toward `edge`, unconditionally -- native scrolling does the work;
   * the lightweight scroll listener only refreshes logical edge availability for controls and
   * fades. This method itself does not consult `scrollStartAvailable`/`scrollEndAvailable`; the one
   * rendered caller (`renderScrollControl()`'s `@click`) checks that first so a user clicking a
   * boundary-adjacent control never issues a no-op native `scrollBy()`, but a direct/programmatic
   * caller always gets a real attempt -- e.g. a track with no tabs yet still needs its reduced-motion
   * resolution exercised the moment a caller does invoke this.
   *
   * `edge` is logical, so it is `effectiveDirection` that turns it into a physical delta: per the
   * CSSOM View spec (what every browser this library targets implements) `scrollLeft` under RTL
   * runs 0 at the inline start down to -max at the inline end, so "toward the end" is a *negative*
   * left delta there -- the mirror image of the LTR case, and the reason this cannot be a constant.
   *
   * `instant` rather than `auto` for the reduced-motion branch: `auto` defers to the stylesheet, so
   * a consumer's own `scroll-behavior: smooth` on the tablist would animate the very scroll the
   * preference asks not to animate.
   */
  private scrollTabs(edge: 'start' | 'end'): void {
    const tablist = this.renderRoot.querySelector('[part~="tablist"]');
    if (
      !tablist ||
      !isHtmlElement(tablist) ||
      typeof tablist.scrollBy !== 'function'
    )
      return;
    const step = Math.max(1, tablist.clientWidth * SCROLL_STEP_RATIO);
    const towardEnd = edge === 'end' ? 1 : -1;
    const physical = this.effectiveDirection === 'rtl' ? -towardEnd : towardEnd;
    tablist.scrollBy({
      left: step * physical,
      behavior: motionScrollBehavior(this),
    });
  }

  /** One overflow scroll control, or nothing at all when this group cannot have them (see the class
   *  doc: vertical placement, or either upstream's opt-out attribute). Whether a *rendered* control
   *  is laid out is a separate, purely visual question the stylesheet answers from the tablist's own
   *  overflow measurement. */
  private renderScrollControl(
    edge: 'start' | 'end'
  ): TemplateResult | typeof nothing {
    // A drawer-enabled strip cannot determine its presentation before descriptor projection.
    // Wait for the first measured layout before creating either set of interactive controls.
    if (this.overflow === 'drawer' && (!this.tabs.length || this.drawerMode)) return nothing;
    if (this.menuMode || this.isVertical || this.scrollControlsSuppressed) return nothing;
    const available =
      edge === 'start' ? this.scrollStartAvailable : this.scrollEndAvailable;
    const part =
      edge === 'start'
        ? 'scroll-button scroll-button__base scroll-button__button scroll-button-start scroll-button--start'
        : 'scroll-button scroll-button__base scroll-button__button scroll-button-end scroll-button--end';
    return html`<button
      type="button"
      part=${part}
      tabindex="-1"
      aria-hidden="true"
      ?hidden=${!this.fixedScrollControls && !available}
      data-inactive=${available ? nothing : ''}
      aria-label=${edge === 'start'
        ? this.localize('scrollPrevious')
        : this.localize('scrollNext')}
      @pointerdown=${this.onScrollControlPointerDown}
      @pointerup=${this.onScrollControlPointerEnd}
      @pointercancel=${this.onScrollControlPointerEnd}
      @lostpointercapture=${this.onScrollControlPointerEnd}
      @mousedown=${this.onScrollControlMouseDown}
      @click=${() => {
        if (available) this.scrollTabs(edge);
      }}
    >
      <span part="scroll-button-glyph" aria-hidden="true"
        >${chevronIcon()}</span
      >
    </button>`;
  }

  /** Pressing a control must not pull focus off the tab the user was on: Chromium focuses a button
   *  on mousedown, and focus landing on an `aria-hidden` element leaves assistive technology with
   *  no focus context at all. Suppressing the default keeps the roving tabindex where it was; the
   *  click still fires. */
  private onScrollControlMouseDown = (event: MouseEvent): void => {
    event.preventDefault();
  };

  /** Firefox suppresses the native `:active` pseudo-class when the mouse-down default is
   * prevented to retain the tab's roving focus. Mirror that short-lived state on the control so
   * its pressed affordance remains visible in every supported engine. */
  private onScrollControlPointerDown = (event: PointerEvent): void => {
    const control = event.currentTarget as HTMLButtonElement;
    // An exhausted fixed control is a no-op, so there is no press to show or pointer to hold.
    if (control.hasAttribute('data-inactive')) return;
    control.setAttribute('data-pressed', '');
    capturePointer(control, event.pointerId);
  };

  private onScrollControlPointerEnd = (event: PointerEvent): void => {
    const control = event.currentTarget as HTMLButtonElement;
    control.removeAttribute('data-pressed');
    releasePointer(control, event.pointerId);
  };

  /** The projected `<slot>` below carries the rich, author-visible content across the shadow
   *  boundary for *rendering*, but a `<slot>`'s assigned nodes are never part of its own DOM
   *  subtree, so `Node.textContent` read on this button (or any ancestor of the slot) cannot see
   *  through it -- unlike `aria-label` above, which the accessibility tree resolves independently.
   *  The hidden span mirrors the same already-computed `tab.label` as a genuine light/shadow-tree
   *  text node purely so `textContent` has something real to read; `hidden` (a real UA-default
   *  `display: none`) keeps it invisible and out of the accessibility tree, so it never doubles the
   *  visible label or the `aria-label` name. */
  private renderTab(tab: TabDef, rovingTab: string): TemplateResult {
    const selected = tab.slotName === this.active;
    const collapsed = this.isCollapsed(tab.slotName);
    const closable = this.isNavigable(tab) && tab.closable;
    const href = !collapsed && this.isNavigable(tab) && tab.href;
    const control = href ? literal`a` : literal`button`;
    return staticHtml`<${control}
      type=${href ? nothing : 'button'}
      href=${href || nothing}
      part="tab"
      id=${this.tabId(tab.slotName)}
      data-slot=${tab.slotName}
      role=${collapsed ? 'presentation' : this.noPanels ? nothing : 'tab'}
      ?data-measure-only=${collapsed}
      aria-hidden=${collapsed ? 'true' : nothing}
      ?inert=${tab.inert || collapsed}
      aria-selected=${this.noPanels ? nothing : String(selected)}
      aria-current=${this.noPanels && selected && !collapsed ? 'page' : nothing}
      ?disabled=${this.noPanels && !href && tab.disabled}
      aria-disabled=${tab.disabled ? 'true' : 'false'}
      aria-label=${tab.label}
      aria-controls=${this.noPanels ? nothing : this.panelId(tab.slotName)}
      aria-keyshortcuts=${closable ? 'Delete' : nothing}
      tabindex=${!collapsed && (this.noPanels ? this.isNavigable(tab) : !this.moreFocused && tab.slotName === rovingTab) ? '0' : '-1'}
      @click=${(event: MouseEvent) => this.onControlClick(event, tab)}
    >
      <span data-tab-label><slot name=${this.tabSlotName(tab.slotName)} @slotchange=${this.queueProjectionReconciliation}></slot></span><span hidden aria-hidden="true">${tab.label}</span>${selected && !collapsed
        ? html`<span part="active-tab-indicator" aria-hidden="true"></span>`
        : nothing}
    </${control}>`;
  }

  private renderPanel(tab: TabDef): TemplateResult {
    const selected = tab.slotName === this.active;
    return html`<div
      part="panel"
      id=${this.panelId(tab.slotName)}
      role="tabpanel"
      aria-labelledby=${this.drawerMode || tab.hidden || this.isCollapsed(tab.slotName) ? nothing : this.tabId(tab.slotName)}
      aria-label=${this.drawerMode || tab.hidden || this.isCollapsed(tab.slotName) ? tab.label : nothing}
      tabindex="0"
      ?hidden=${!selected}
    ><slot name=${tab.panelSlot}></slot></div>`;
  }

  private openDrawer = async (): Promise<void> => {
    const drawer = this.renderRoot.querySelector<HTMLElementTagNameMap['lr-drawer']>('[part="overflow-drawer"]');
    if (!drawer) return;
    if (typeof drawer.show !== 'function') {
      if (!await loadLazyChildren('tab-group', this.renderRoot) || typeof drawer.show !== 'function') return;
    }
    if (!this.isConnected || !this.drawerMode || !this.renderRoot.contains(drawer)) return;
    void drawer.show({ returnFocusTo: () => this.moreButton() ?? this.tabButton(this.rovingTab) });
    this.drawerExpanded = drawer.open;
  };

  private renderDrawer(strip: TemplateResult): TemplateResult {
    const name = resolveAccessibleName(this, this.label) || this.localize('navigation');
    const drawerId = this.baseId + '-drawer';
    return staticHtml`<button type="button" part="overflow-trigger" data-drawer-trigger
      aria-label=${name} aria-haspopup="dialog" aria-controls=${drawerId} aria-expanded=${String(this.drawerExpanded)}
      @click=${() => { void this.openDrawer(); }}
    >${menuIcon()}</button>
    <${drawerTag} part="overflow-drawer" id=${drawerId} placement="start" label=${name}
      @lr-close=${(event: Event) => { if (event.target === event.currentTarget) this.drawerExpanded = false; }}
    >${strip}</${drawerTag}>`;
  }

  override render(): TemplateResult {
    // Keyed by `slotName`, not a plain `.map()`: a plain array binding reuses
    // each rendered DOM node by *position*, so removing e.g. the first tab
    // would silently relabel the still-focused second button's DOM node into
    // the (unfocused) third tab's button, leaving real keyboard focus stuck
    // on a tabindex="-1"/aria-selected="false" button instead of following
    // the tab it used to represent. Keying by identity keeps each tab's own
    // DOM node (and any focus on it) attached to that same tab across
    // additions/removals anywhere in the list.
    const stripTabs = this.tabs.filter(tab => !tab.hidden);
    const rovingTab = this.rovingTab;
    const strip = html`<div
            part="tablist tabs"
            ?hidden=${this.tabs.length > 0 && !stripTabs.length}
            ?data-menu-mode=${this.menuMode}
            role=${this.noPanels ? 'navigation' : 'tablist'}
            aria-label=${hostAriaLabel(this) === '' || (hostAriaLabel(this) === null && this.accessibleLabel === '') ? '' : resolveAccessibleName(this, this.label) ?? nothing}
            aria-orientation=${this.noPanels ? nothing : this.isVertical || this.drawerMode ? 'vertical' : 'horizontal'}
            ?data-horizontal=${!this.isVertical && !this.drawerMode}
            @focusin=${this.menuMode ? this.onMenuStripFocus : nothing}
            @focusout=${this.menuMode ? this.onMenuStripFocusOut : nothing}
            @keydown=${this.onTabListKeyDown}
            @scroll=${this.onTabListScroll}
          >
            ${repeat(
              stripTabs,
              (tab) => tab.slotName,
              (tab) => this.renderTab(tab, rovingTab)
            )}
            ${this.menuMode ? this.renderMore(rovingTab) : nothing}
          </div>`;
    return html`<slot ?hidden=${this.tabs.length > 0}></slot
      ><div part="base tab-group">
        <div part="nav">
          <div data-descriptor-staging inert aria-hidden="true"><slot name=${this.stagingSlotName} @slotchange=${this.queueProjectionReconciliation}></slot></div>
          <div part="nav-start"><slot name="nav-start"></slot></div>
          ${this.renderScrollControl('start')}
          ${this.drawerMode ? this.renderDrawer(strip) : strip}
          ${this.renderScrollControl('end')}
          <div part="nav-end"><slot name="nav-end"></slot></div>
          ${this.menuOpen ? this.renderOverflowMenu() : nothing}
        </div>
        ${repeat(
          // Keyed, so a focused close action is never reused for another tab's.
          this.tabs.filter(tab => tab.closable && this.isNavigable(tab)),
          (tab) => tab.slotName,
          (tab) => html`<button data-close-tab=${tab.slotName} type="button" tabindex="-1"
            aria-label=${this.localize('tabCloseAction', undefined, { label: tab.label })}
            @click=${() => tab.element.requestCloseFromOwner()}
          >${closeIcon()}</button>`)}
        ${this.noPanels ? nothing : html`<div part="body">${repeat(
            this.tabs,
            (tab) => tab.slotName,
            (tab) => this.renderPanel(tab)
          )}</div>`}</div>`;
  }
}

// `updated()` measures the rendered `[part~="tablist"]`'s actual scrollWidth/clientWidth --
// unknowable until after that render commits -- and only writes `scrollStartAvailable`/
// `scrollEndAvailable` (via `setTabScrollEdges()`) when the measured value actually changed. That
// single guarded correction is exactly Lit's own documented exception to this warning ("unless the
// next update can only be scheduled as a side effect of the previous update"), not an unguarded
// loop; `disableWarning` is Lit's sanctioned per-class opt-out for it. Optional chaining: absent in
// production (non-DEV_MODE) builds.
LyraTabGroup.disableWarning?.('change-in-update');

declare global {
  interface HTMLElementTagNameMap {
    'lr-tab-group': LyraTabGroup;
  }
}
