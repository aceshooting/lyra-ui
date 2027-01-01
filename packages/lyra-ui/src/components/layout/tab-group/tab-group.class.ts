import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { declaredDefaultConverter, literalSetConverter, optionalStringConverter } from '../../../internal/converters.js';
import { containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { html as staticHtml, literal } from 'lit/static-html.js';
import { property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isRtl } from '../../../internal/rtl.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import {
  isModifiedLinkClick,
  isRepeatedActivationKey,
  shouldIgnoreNavigationKey,
} from '../../../internal/key-guards.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { tag } from '../../../internal/prefix.js';
import { closeIcon } from '../../../internal/icons.js';
import { scrollOverflowFadeStyles } from '../../../internal/scroll-overflow.styles.js';
import { styles } from './tab-group.styles.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  applyComposedFocusRepair,
  captureActiveFocusRepair,
  captureComposedFocusRepair,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { collectFocusableElements } from '../../../internal/focus-traversal.js';
import type { LyraTab } from './tab.class.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import {
  isDisabledTab,
  isInertChild,
  TabGroupProjectionController,
  type TabDef,
} from './tab-group-projection.js';
import { TabGroupOverflowController } from './tab-group-overflow-controller.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_scrollNext, LYRA_DEFAULT_scrollPrevious, LYRA_DEFAULT_tabCloseAction } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_navigation, LYRA_DEFAULT_tabGroupMore } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Which edge the tab strip sits on. `start`/`end` are logical, so they mirror under RTL. */
export type LyraTabGroupPlacement = 'top' | 'bottom' | 'start' | 'end';

/** Horizontal overflow treatment for the tab strip. */
export type LyraTabGroupOverflow = 'scroll' | 'menu' | 'drawer' | 'wrap';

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
const OVERFLOW = literalSetConverter<LyraTabGroupOverflow>(['scroll', 'menu', 'drawer', 'wrap'], 'scroll');
const ACTIVATION = literalSetConverter<LyraTabGroupActivation>(['auto', 'manual'], 'auto');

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
 * close each enabled closable tab. The descriptor's `aria-labelledby`, `aria-label` and projected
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
 * With `without-panels`, the strip becomes a navigation landmark. Enabled links participate in native
 * Tab order, Enter follows a link, and arrow keys move focus without changing the route.
 *
 * With `overflow="drawer"`, a horizontal group at or below its mobile breakpoint moves the
 * same tablist into a logical-start drawer. The selected panel stays in the page. The drawer's own
 * lifecycle events (`lr-show`, `lr-hide`, `lr-close` and the rest) stay inside the group, so a
 * group-level `lr-close` listener sees closable `<lr-tab>` descriptors and what panel content emits,
 * never the drawer. Until the drawer module
 * loads, the strip stays in the page and keeps keyboard focus.
 *
 * With `overflow="menu"`, a horizontal strip places the trailing tabs that cannot fit in a
 * localized More menu. More participates in the strip's roving focus and carries the selected
 * indicator when the active tab is in the menu. Selecting a menu item uses the same cancelable
 * request as selecting its tab. Vertical placements retain their normal navigation. Choosing an
 * item returns focus to More unless a selection listener already moved it elsewhere.
 *
 * With `overflow="wrap"`, a horizontal strip wraps overflowing tabs across multiple rows without
 * scroll controls or edge fades.
 *
 * **Server rendering.** A server render shows the panel of the `active` key, of an `active` tab, or
 * of the first enabled tab. The other panels stay hidden until hydration. For a page that must also work
 * without JavaScript, set `static-fallback`.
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
 * `no-scroll-controls`) opts out, leaving native scrolling plus the fade.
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
 * @cssprop [--lr-tab-group-tablist-wrap=nowrap] - `flex-wrap` of `[part~="tablist"]` (defaults to `wrap` under `overflow="wrap"`). Set `wrap` inside a media or container query for CSS-only multi-row wrapping.
 * @cssprop [--lr-tab-group-tablist-gap=var(--lr-space-m) (horizontal) | var(--lr-space-2xs) (vertical)] - Gap between the tabs.
 * @cssprop [--lr-tab-group-gap=var(--lr-space-s)] - Gap between the tab strip and the panel.
 * @cssprop --indicator-color - Upstream alias for the active indicator color.
 * @cssprop --track-color - Upstream track color.
 * @cssprop --track-width - Upstream track width. Wins over `--lr-tab-group-track-width`.
 * @cssprop [--lr-tab-group-nav-bg=transparent] - Background of the navigation track surface.
 * @cssprop [--lr-tab-group-nav-border=none] - Border of the navigation track surface.
 * @cssprop [--lr-tab-group-nav-border-block-end=var(--lr-tab-group-nav-border, none)] - Block-end border of the navigation track surface.
 * @cssprop [--lr-tab-group-nav-justify=normal] - Flex `justify-content` alignment of `[part="nav"]`.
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
 * @cssprop [--lr-tab-group-tab-flex=0 0 auto] - `flex` shorthand of each `[part="tab"]`. Set
 *   `1 1 0%` for equal-width tabs.
 * @cssprop [--lr-tab-group-tab-justify=normal] - `justify-content` alignment inside each
 *   `[part="tab"]` (for example `center` with equal-width tabs).
 * @cssprop [--lr-tab-group-tab-white-space=nowrap] - `white-space` of each `[part="tab"]`. Set
 *   `normal` to let tab labels wrap onto multiple lines.
 * @cssprop [--lr-tab-group-tab-max-inline-size=none] - Maximum inline size of each horizontal tab. A
 *   longer single-line label ends in an ellipsis and stays the tab's full accessible name.
 * @cssprop [--lr-scroll-fade-size=2rem] - Width of the fade at each horizontal scroll edge. The
 *   fade is applied only while the tablist actually overflows, so a row that fits is never dimmed.
 * @cssprop [--lr-tab-group-selected-color=var(--lr-color-brand)] - Text color of the selected tab.
 *   Scoped to `[aria-selected='true']` only, so it never repaints a hovered unselected tab.
 * @cssprop [--lr-tab-group-indicator-color=var(--lr-color-brand)] - Color of the selected tab's
 *   underline, themeable independently of its text color.
 * @cssprop [--lr-tab-group-hover-color=var(--lr-color-text)] - Text color of a hovered, non-disabled tab.
 *   Independent of the selected-state props above.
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
 * @cssprop [--lr-tab-group-block-size=100%] - Block size and maximum block size of the group inside its host. Set `auto`, with `--lr-tab-group-body-overflow: visible`, for a group that keeps its natural height while an outer container scrolls.
 * @cssprop [--lr-tab-group-panel-padding=var(--lr-tab-group-panel-padding-block-start, var(--lr-space-xs)) 0 0 0] - Shorthand padding of the panel wrapper.
 * @cssprop [--lr-tab-group-panel-padding-block-start=var(--lr-space-xs)] - Block-start padding of the panel wrapper when `--lr-tab-group-panel-padding` is unset.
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
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    navigation: LYRA_DEFAULT_navigation,
    scrollNext: LYRA_DEFAULT_scrollNext,
    scrollPrevious: LYRA_DEFAULT_scrollPrevious,
    tabCloseAction: LYRA_DEFAULT_tabCloseAction,
    tabGroupMore: LYRA_DEFAULT_tabGroupMore,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    noPanels: 'withoutPanels',
  };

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
  @property({ converter: optionalStringConverter }) label?: string;

  /** Which edge the tab strip sits on. `start`/`end` are logical and mirror under RTL; both make
   *  the tablist vertical, which swaps the navigation keys to Up/Down per the APG. An unsupported
   *  value, from markup or script, resolves to `'top'`.
   *  @default 'top' */
  @property({ reflect: true, converter: PLACEMENT })
  placement: LyraTabGroupPlacement = 'top';

  /** Fills the body with the active panel in a fixed block allocation. The panel content
   * manages its own scrolling. Reflects as `fill-body`, matching `lr-card` and `lr-dialog`. */
  @property({ type: Boolean, attribute: 'fill-body', reflect: true }) fillBody = false;

  /** `auto` (the default) moves selection with focus. `manual` moves focus only and waits for
   *  Enter or Space — the APG requirement for panels that are expensive to reveal. An
   *  unsupported value, from markup or script, resolves to `'auto'`.
   *  @default 'auto' */
  @property({ reflect: true, converter: ACTIVATION })
  activation: LyraTabGroupActivation = 'auto';

  /** Horizontal strips scroll by default. In menu mode trailing tabs move into More, in drawer mode
   *  the strip moves into a drawer below `mobile-breakpoint`, and in wrap mode tabs wrap onto
   *  multiple rows. An unsupported value, from markup or script, resolves to `'scroll'`.
   *  @default 'scroll' */
  @property({ reflect: true, converter: OVERFLOW })
  overflow: LyraTabGroupOverflow = 'scroll';

  /** Render a navigation landmark with native links and actions, omitting the panel region. */
  @property({ attribute: 'without-panels', type: Boolean, reflect: true }) withoutPanels = false;

  /**
   * Render a navigation landmark with native links and actions, omitting the panel region.
   * @deprecated Use `without-panels` (`withoutPanels`) instead.
   */
  @property({ attribute: 'no-panels', type: Boolean }) noPanels = false;

  /**
   * Makes server output usable without JavaScript. Until hydration the strip is a navigation
   * landmark in which each enabled `<lr-tab href>` is a real link, and a panel whose `id` is the URL
   * fragment shows in addition to the active one. Where scripting is off, all panels show one under
   * the other. When the group starts, a panel that the fragment names becomes the active one.
   */
  @property({ attribute: 'static-fallback', type: Boolean, reflect: true }) staticFallback = false;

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
   *  exhausted. Without it, each inactive edge control is hidden, matching Shoelace. */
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
  @state() private stagingSlotName = 'tab-group-sources';
  private tabFocusRevision = 0;

  private baseId = nextId('tab-group');
  private nextOpaqueId = 0;
  private readonly idsBySlot = new Map<string, { tab: string; panel: string }>();
  private rehomeTabFocus = false;
  /** Moving a keyed tab button in the strip can drop focus even when the button survives. */
  private movedTabFocus: ComposedFocusRepairSnapshot | null = null;
  /** Whether the first complete read of the children took over from the server's links. */
  @state() private started = false;
  /** The descriptor whose served link holds the focus until its real tab takes it over. */
  private focusedLink: Element | null = null;
  /** Focus held inside the shown panel when a selection change is about to hide it. */
  private panelFocusRepair: ComposedFocusRepairSnapshot | null = null;
  /** The same for a selection made while the tabs load, until the update that lists them. */
  private pendingPanelFocus: ComposedFocusRepairSnapshot | null = null;

  // @renderController TabGroupOverflowController
  private readonly overflowController = new TabGroupOverflowController(this, {
    baseId: this.baseId,
    tabs: () => this.tabs,
    isVertical: () => this.isVertical,
    effectiveDirection: () => isRtl(this) ? 'rtl' : 'ltr',
    projectionPending: () => this.projection.projectionPending,
    rovingTab: () => this.rovingTab,
    isNavigable: (tab) => this.projection.isNavigable(tab),
    tabButton: (slotName) => this.tabButton(slotName),
    panelId: (slotName) => this.panelId(slotName),
    focusTabButton: (slotName, options) => this.focusTabButton(slotName, options),
    onControlClick: (event, tab, inMenu) => this.onControlClick(event, tab, inMenu),
    scheduleAfterUpdate: (fn, key) => this.scheduleAfterUpdate(fn, key),
    localize: (key) => this.localize(key),
  });

  private readonly projection = new TabGroupProjectionController(this, {
    tabs: () => this.tabs,
    setTabs: (next) => { this.tabs = next; },
    stagingSlotName: () => this.stagingSlotName,
    setStagingSlotName: (name) => { this.stagingSlotName = name; },
    drawerMode: () => this.overflowController.drawerMode,
    overflow: () => this.overflow,
    idsBySlot: () => this.idsBySlot,
    onMeasureDrawerMode: () => this.overflowController.measureDrawerMode(),
    // Children read before the hydrating update ends would never get a default selection.
    onSyncTabs: () => this.updateBrowserDerivedState(this.syncTabs),
    renderSlotPresence: (presence) => this.renderSlotPresence(presence),
    drawerRegistration: () => this.overflowController.drawerRegistration,
  });

  /** @internal */
  protected syncTabs = (): void => {
    const starting = this.staticFallback && !this.started;
    // Read before the projection: a link that leaves its slot can lose the focus.
    const link = starting ? this.querySelector(`:scope > ${tag('tab')}:focus-within`) : null;
    this.projection.syncTabs();
    if (!starting || this.projection.projectionPending) return;
    this.started = true;
    this.focusedLink = link;
    const panel = this.querySelector(`:scope > ${tag('tab-panel')}:is(:target, :has(:target))`);
    const follows = this.activation === 'auto' && !this.withoutPanels;
    const tab = (follows && this.tabs.find(({ element }) => element === link)) ||
      this.tabs.find(({ slotName }) => slotName === panel?.getAttribute('name'));
    if (tab && this.projection.canSelect(tab)) this.active = tab.slotName;
  };

  /** Whether the server's links and panels are still what the visitor sees. */
  private get staticStrip(): boolean {
    return this.staticFallback && !this.started &&
      (this.renderSlotPresence(false) || !!this.renderRoot.querySelector('slot[name="nav"]'));
  }

  /** @internal */
  protected queueProjectionReconciliation = (): void => {
    this.projection.queueProjectionReconciliation();
  };

  /** @internal */
  protected syncElementActiveState(): void {
    this.projection.syncElementActiveState();
  }

  /** @internal */
  protected get restoredSlotWrites(): Map<Element, string | null> {
    return this.projection.restoredSlotWrites;
  }

  /** @internal */
  protected get restoredSourceInertWrites(): Map<Element, string | null> {
    return this.projection.restoredSourceInertWrites;
  }

  /** @internal */
  protected get menuRuntime(): Promise<typeof import('../../../internal/nonmodal-popup.js')> | undefined {
    return this.overflowController.menuRuntime;
  }
  protected set menuRuntime(value: Promise<typeof import('../../../internal/nonmodal-popup.js')> | undefined) {
    this.overflowController.menuRuntime = value;
  }

  /** @internal */
  protected scrollTabs(edge: 'start' | 'end'): void {
    this.overflowController.scrollTabs(edge);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Idempotent: re-adding the same listener on a reconnect is a no-op.
    containShadowChildEvents(this.renderRoot, OVERFLOW_DRAWER_EVENTS);
    // Hydration preserves the native-slot fallback until real light-DOM
    // assignment becomes visible. Browser-only mounts sync immediately.
    if (this.hasUpdated) {
      this.syncTabs();
      this.overflowController.onConnected();
    } else this.seedFirstRenderState(this.syncTabs);
    this.projection.observeHost();
    this.followTabKeys();
  }

  override disconnectedCallback(): void {
    this.followTabKeys();
    this.overflowController.onDisconnected();
    this.projection.onDisconnected();
    this.pendingPanelFocus = null;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.overflowController.onAdopted();
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.projection.onAdopted();
  }

  /** @internal Browser completion includes the actual descriptor assignment and final rendered names. */
  protected override async getUpdateComplete(): Promise<boolean> {
    return this.projection.getUpdateComplete(() => super.getUpdateComplete());
  }

  /** Keeps `active` resolved to a real, navigable tab -- covers the initial default, a tab disappearing/becoming disabled or inert underneath the current selection, and a consumer assigning `.active` directly. Only a rendered selection displaced by its tab leaving reports `lr-tab-hide`/`lr-tab-show`, moving to the following tab (else the preceding one); the initial default and a direct `.active` write stay silent. Reading the focused element *before* the render that marks the outgoing button `inert` is what lets `updated()` rehome real focus rather than leaving it stranded on `<body>`. */
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Assignment must settle before the initial active value or source SSR hints are repaired.
    // A server render and its hydrating first update cannot see the tabs yet, so neither repairs.
    if (this.projection.projectionPending || this.renderSlotPresence(false)) {
      if (this.hasUpdated && changed.has('active')) this.pendingPanelFocus ??= this.capturePanelFocus();
      return;
    }
    // Neither a vertical strip nor a different overflow mode needs a size reading to
    // leave the drawer. Replace it in this render while its focus owner is still known.
    if (this.overflowController.drawerMode && (this.isVertical || this.overflow !== 'drawer')) {
      this.overflowController.measureDrawerMode();
    }
    if (
      this.hasUpdated &&
      !this.overflowController.menuMode &&
      (changed.has('overflow') || changed.has('placement'))
    ) {
      const focus = shadowFocusTarget(this);
      this.rehomeTabFocus ||=
        !!focus &&
        (focus === this.overflowController.moreButton() ||
          !!this.overflowController.menuPanel()?.contains(focus));
      this.overflowController.moreFocused = false;
      this.overflowController.closeOverflow(false);
    }
    if (changed.has('active') && !this.overflowController.isCollapsed(this.active)) {
      this.overflowController.moreFocused = false;
    }
    if (!changed.has('tabs') && !changed.has('active') && !changed.has('withoutPanels')) return;
    // A programmatic selection (a "Next" button inside the panel calling `show()`) hides the panel
    // that holds focus; capture it so `updated()` can hand focus to the newly selected tab.
    if (this.hasUpdated) {
      this.panelFocusRepair = this.pendingPanelFocus ?? this.capturePanelFocus();
      this.pendingPanelFocus = null;
    }
    // Manual activation can focus an unselected occurrence: its removal needs focus repair even
    // while the selected tab remains valid. Inspect the old button before keyed rendering removes it.
    const focused = shadowFocusTarget(this);
    if (this.overflowController.menuOpen && focused?.getAttribute('part') === 'overflow-item') {
      const name = focused.getAttribute('data-slot');
      if (!this.tabs.some((tab) => tab.slotName === name && this.projection.isNavigable(tab))) {
        this.scheduleAfterUpdate(() => {
          // The removed item may have been the last collapsed tab, which closes the menu itself.
          const panel = this.overflowController.menuOpen
            ? this.overflowController.menuPanel()
            : null;
          if (panel) {
            (
              panel.querySelector<HTMLElement>('[part="overflow-item"][aria-disabled="false"]') ??
              panel
            ).focus();
          } else {
            this.focusTabButton(this.rovingTab);
          }
        }, 'tab-overflow-item-focus');
      }
    }
    const focusedSlot =
      focused?.getAttribute('part') === 'tab' ? focused.getAttribute('data-slot') : null;
    const focusedTab = this.tabs.find((tab) => tab.slotName === focusedSlot);
    if (focused && focusedTab && changed.has('tabs') && this.projection.isNavigable(focusedTab)) {
      this.movedTabFocus = captureActiveFocusRepair(focused);
    }
    if (
      focusedTab &&
      this.projection.isNavigable(focusedTab) &&
      Boolean(focusedTab.href) !== (focused?.localName === 'a')
    ) {
      this.scheduleAfterUpdate(() => this.focusTabButton(focusedTab.slotName), 'tab-link-focus');
    }
    if (focusedSlot !== null && (!focusedTab || !this.projection.isNavigable(focusedTab))) {
      this.rehomeTabFocus = true;
      this.focusedTab = this.active;
    }
    // A focused close action whose tab left or stopped being closable is removed by this render.
    if (focused?.hasAttribute('data-close-tab')) {
      const closing = this.tabs.find(
        (tab) => tab.slotName === focused.getAttribute('data-close-tab'),
      );
      if (!closing || !closing.closable || !this.projection.isNavigable(closing)) {
        this.rehomeTabFocus = true;
      }
    }
    const current = this.tabs.find((t) => t.slotName === this.active);
    // A hidden descriptor remains a valid programmatic selection. When an existing strip tab
    // becomes hidden, repair the selection just as if its button had been removed.
    const before = (changed.get('tabs') as TabDef[] | undefined) ?? this.tabs;
    const justHidden =
      current?.hidden &&
      !changed.has('active') &&
      before.some((tab) => tab.element === current.element && !tab.hidden);
    if (current && this.projection.canSelect(current) && !justHidden) return;
    // Keep a requested name while tabs load. Losing the last existing tab clears selection.
    if (this.tabs.length === 0 && (before.length === 0 || changed.has('active'))) return;
    const outgoing = this.active;
    const at =
      this.hasUpdated && changed.has('tabs') && !changed.has('active')
        ? before.findIndex((t) => t.slotName === outgoing)
        : -1;
    const renamed =
      at < 0
        ? undefined
        : this.tabs.find(
            (t) => t.element === before[at]!.element && this.projection.isNavigable(t),
          );
    let candidates: (TabDef | undefined)[] = this.tabs;
    if (at >= 0) {
      const liveByName = new Map<string, TabDef>();
      for (const tab of this.tabs) {
        if (!liveByName.has(tab.slotName)) liveByName.set(tab.slotName, tab);
      }
      candidates = [...before.slice(at + 1), ...before.slice(0, at).reverse()].map((tab) =>
        liveByName.get(tab.slotName),
      );
    }
    // When no neighbour of the outgoing tab survives (every tab replaced at once), any navigable
    // tab still beats blanking every panel.
    this.active =
      (
        renamed ??
        candidates.find((t) => t && this.projection.isNavigable(t)) ??
        this.tabs.find((t) => this.projection.isNavigable(t))
      )?.slotName ?? '';
    // Manual and without-panels focus may rest on another surviving tab; only a lost one follows.
    const remembered = this.tabs.find((tab) => tab.slotName === this.focusedTab);
    if (this.rehomeTabFocus || !remembered || !this.projection.isNavigable(remembered)) {
      this.focusedTab = this.active;
    }
    if (at >= 0 && !renamed) {
      const incoming = this.tabs.find((tab) => tab.slotName === this.active);
      this.scheduleAfterUpdate(() => {
        this.emit('lr-tab-hide', { name: outgoing });
        if (incoming && this.isCurrentTab(incoming)) {
          this.emit('lr-tab-show', { name: incoming.slotName });
        }
      }, 'tab-self-correction');
    }
  }

  private capturePanelFocus(): ComposedFocusRepairSnapshot | null {
    const shown = this.renderRoot.querySelector<HTMLElement>('[part="panel"]:not([hidden])');
    return shown ? captureComposedFocusRepair(shown, shown) : null;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('tabs')) this.projection.queueProjectionReconciliation();
    // The served `active` attributes stay until the group has read its children.
    if (!this.projection.projectionPending && !this.renderSlotPresence(false) && (changed.has('active') || changed.has('tabs'))) {
      this.projection.syncElementActiveState();
    }
    if ((changed.has('active') || changed.has('tabs')) && this.active) {
      this.overflowController.requestReveal(this.active);
    }
    if (this.started && changed.has('started')) {
      if (this.focusedLink) this.focusTabElement(this.focusedLink);
      this.focusedLink = null;
      for (const child of Array.from(this.children) as Partial<LyraTab>[]) {
        if (child.localName !== tag('tab')) continue;
        if (child.releaseStaticLink) {
          child.releaseStaticLink();
          continue;
        }
        // Its definition is still to come: a link may not stay inside the real one meanwhile.
        const link = child.shadowRoot?.querySelector('a');
        for (const name of ['href', 'role', 'aria-disabled', 'aria-current']) link?.removeAttribute(name);
      }
    }
    this.overflowController.onUpdated(changed);
    this.followTabKeys();
    const moved = this.movedTabFocus;
    this.movedTabFocus = null;
    if (moved && !shadowFocusTarget(this)) applyComposedFocusRepair(moved);
    const panelFocus = this.panelFocusRepair;
    this.panelFocusRepair = null;
    if (panelFocus && (!panelFocus.owner.isConnected || panelFocus.owner.hasAttribute('hidden'))) {
      applyComposedFocusRepair(panelFocus, () => [
        this.overflowController.drawerMode && !this.overflowController.drawerExpanded
          ? this.overflowController.moreButton()
          : null,
        this.overflowController.isCollapsed(this.rovingTab)
          ? this.overflowController.moreButton()
          : this.tabButton(this.rovingTab),
        this.renderRoot.querySelector<HTMLElement>('[part="panel"]:not([hidden])'),
      ]);
    }
    // Defer focus repair until a pending presentation change renders its final controls.
    if (!this.rehomeTabFocus || this.isUpdatePending) return;
    this.rehomeTabFocus = false;
    this.focusTabButton(this.rovingTab);
  }

  /** Whether `tab` still describes an available child of this group. An unregistered descriptor has
   *  no `panel`/`disabled` properties yet, so its attributes stand in for them. */
  private isLiveTab(tab: TabDef): boolean {
    const { element } = tab;
    return this.isConnected && element.parentNode === this && this.panelOf(element) === tab.panel && !this.isUnavailableTab(element);
  }

  private panelOf(element: Element & { panel?: unknown }): string {
    return typeof element.panel === 'string' ? element.panel : (element.getAttribute('panel') ?? '');
  }

  private isUnavailableTab(element: Element & { disabled?: unknown }): boolean {
    return isDisabledTab(element) || isInertChild(element);
  }

  /** Whether `tab` still holds the selection a just-committed switch gave it. */
  private isCurrentTab(tab: TabDef): boolean {
    return this.active === tab.slotName && this.isLiveTab(tab);
  }

  /** Whether `tab` is still the selected tab a user can reach, after listeners have run. */
  private isActivatable(tab: TabDef): boolean {
    return this.projection.isNavigable(tab) && this.isCurrentTab(tab);
  }

  /** Activates `tab` (no-op for a disabled or inert tab or one that's already active), emitting
   *  `lr-tab-hide` for the outgoing tab before `lr-tab-show` for the incoming one, so a listener
   *  that tears down the old panel always runs before the one that builds the new one. */
  private selectTab(tab: TabDef): void {
    if (!this.projection.canSelect(tab) || tab.slotName === this.active) return;
    const previous = this.active;
    this.active = tab.slotName;
    if (this.projection.isNavigable(tab)) this.focusedTab = tab.slotName;
    if (previous) this.emit('lr-tab-hide', { name: previous });
    if (!this.isCurrentTab(tab)) return;
    this.emit('lr-tab-show', { name: tab.slotName });
  }

  /** The user-driven wrapper around `selectTab`: it additionally reports the activation itself,
   *  including the re-pick of the already-active tab that `lr-tab-show` is defined to stay silent
   *  for. See the class doc's `lr-activate` entry. Kept separate from `selectTab` so the public
   *  `show()` method stays a programmatic move rather than a synthesized user gesture. */
  private activateTab(tab: TabDef): boolean {
    if (!this.projection.isNavigable(tab)) return false;
    if (tab.slotName !== this.active) {
      const request = requestThenCommit({
        requestDetail: { value: tab.slotName, previousValue: this.active },
        emitRequest: (detail, init: { cancelable: true }) =>
          this.emit('lr-tab-group-select-request', detail, init),
        guard: this.selectGuard,
        commit: () => {
          // A listener may have removed or renamed the tab: the current panel then stays.
          if (this.projection.isNavigable(tab) && this.isLiveTab(tab)) this.selectTab(tab);
        },
      });
      if (request.defaultPrevented || this.active !== tab.slotName) return false;
    }
    // A listener may have removed the tab since: its click must not follow its link either.
    if (!this.isActivatable(tab)) return false;
    this.emit('lr-activate', { value: tab.slotName });
    return true;
  }

  /** A tab whose element is there but not listed yet. Selection waits while the group reads it. */
  private addedTab(panel: string): TabDef | undefined {
    const element = panel && [...this.children].find((child) => child.localName === tag('tab') && this.panelOf(child) === panel);
    if (!element || this.isUnavailableTab(element)) return undefined;
    if (this.isConnected) this.updateBrowserDerivedState(this.syncTabs);
    return {
      slotName: panel, panelSlot: panel, panel, label: panel, href: null,
      disabled: false, hidden: Boolean((element as LyraTab).hidden), inert: false, closable: false, element: element as LyraTab,
    };
  }

  /** Show the panel named by an enabled, non-inert `<lr-tab panel>`, including a hidden tab. */
  show(panel: string): void {
    const tab = this.tabs.find((candidate) =>
      candidate.slotName === panel && this.isLiveTab(candidate) && this.projection.canSelect(candidate)
    ) ?? this.addedTab(panel);
    if (tab) this.selectTab(tab);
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
    const selected = this.tabs.find(
      (tab) => tab.slotName === this.active && this.projection.isNavigable(tab),
    );
    if (!this.withoutPanels && this.activation !== 'manual' && selected) return selected.slotName;
    const remembered = this.tabs.find(
      (tab) => tab.slotName === this.focusedTab && this.projection.isNavigable(tab),
    );
    return (remembered ?? selected ?? this.tabs.find((tab) => this.projection.isNavigable(tab)))?.slotName ?? '';
  }

  /** The event-target tab is authoritative even when a controlled `active` write or manual-mode
   * memory points elsewhere. Fall back to real shadow focus, then to the current roving state only
   * when keyboard input did not originate from an owned tab button. */
  private keyboardOriginTab(event: KeyboardEvent, navigable: TabDef[]): TabDef | undefined {
    const eventButton = event
      .composedPath()
      .find(
        (candidate): candidate is HTMLElement =>
          (candidate as Partial<Node>).nodeType === 1 &&
          (candidate as Partial<Element>).getAttribute?.('part') === 'tab' &&
          (candidate as Element).getRootNode() === this.renderRoot,
      );
    const focused = shadowFocusTarget(this);
    const button =
      eventButton ??
      (focused?.getAttribute('part') === 'tab' ? (focused as HTMLElement) : undefined);
    const owned = button?.dataset['slot'];
    return (
      navigable.find((tab) => tab.slotName === owned) ??
      navigable.find((tab) => tab.slotName === this.rovingTab)
    );
  }

  /** Moves real DOM focus to tab `slotName`'s button. Safe to call immediately (no `updateComplete` wait): every tab button already exists in the DOM regardless of its current `tabindex`, and `tabindex="-1"` elements are still focusable via script. */
  private focusTabButton(slotName: string, options?: FocusOptions): boolean {
    const tabButton = this.tabButton(slotName);
    const primary =
      (this.overflowController.drawerMode && !this.overflowController.drawerExpanded) ||
      this.overflowController.isCollapsed(slotName)
        ? this.overflowController.moreButton()
        : tabButton;
    // The drawer trigger cannot take focus before the drawer module defines it; the strip, still in
    // the page meanwhile, can.
    for (const button of primary === tabButton ? [tabButton] : [primary, tabButton]) {
      if (!button) continue;
      button.focus(options);
      if (shadowFocusTarget(this) === button) return true;
    }
    return false;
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
    const owns =
      focused === this.tabButton(tab.slotName) ||
      (focused.getAttribute('part') === 'overflow-item' &&
        focused.getAttribute('data-slot') === tab.slotName) ||
      (focused === this.overflowController.moreButton() &&
        (this.overflowController.isCollapsed(tab.slotName) ||
          (this.overflowController.drawerMode && !this.overflowController.drawerExpanded)));
    if (owns) focused.blur();
  }

  private focusTabDefinition(tab: TabDef, options?: FocusOptions): boolean {
    if (!this.projection.isNavigable(tab)) return false;
    const revision = this.tabFocusRevision;
    // Focus handlers can redirect focus before focus() returns. Commit only after native focus succeeds.
    if (!this.focusTabButton(tab.slotName, options) || !this.projection.isNavigable(tab)) {
      return false;
    }
    // Two collapsed tabs can share the same More button. A nested successful request owns the state.
    if (revision !== this.tabFocusRevision) return true;
    this.tabFocusRevision += 1;
    if (this.withoutPanels || this.activation === 'manual') this.focusedTab = tab.slotName;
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
    const navigable = this.tabs.filter(
      (t) => this.projection.isNavigable(t) && !this.overflowController.isCollapsed(t.slotName),
    );
    const hasMore =
      this.overflowController.menuMode && this.overflowController.collapsedTabs.size > 0;
    const onMore = hasMore && e.composedPath().includes(this.overflowController.moreButton()!);
    if (onMore && this.overflowController.pendingMenu && (e.key === 'Tab' || e.key === 'Escape')) {
      if (e.key === 'Escape') e.preventDefault();
      this.overflowController.closeOverflow(false);
      return;
    }
    if (onMore && ['ArrowDown', 'ArrowUp', 'Enter', ' ', 'Spacebar'].includes(e.key)) {
      e.preventDefault();
      if (!isRepeatedActivationKey(e)) void this.overflowController.openOverflow(e.key === 'ArrowUp');
      return;
    }
    if (onMore && e.key === 'Delete') return;
    if (!hasMore && navigable.length === 0) return;
    const origin = this.keyboardOriginTab(e, navigable);
    const currentIndex = navigable.indexOf(origin!);

    if (e.key === 'Delete') {
      if (!origin?.closable) return;
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      origin.element.requestCloseFromOwner();
      return;
    }

    // APG vertical navigation uses Up/Down in either direction. Horizontal Left/Right mirror in
    // RTL. Manual activation commits the focused tab on demand.
    if (origin?.href && e.key === 'Enter' && e.shiftKey) return;
    if (
      !this.withoutPanels &&
      (this.activation === 'manual' || (origin?.href && e.key !== 'Enter')) &&
      (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar')
    ) {
      if (!origin) return;
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      if (origin.href) this.tabButton(origin.slotName)?.click();
      else if (this.activateTab(origin)) this.overflowController.dismissDrawer();
      return;
    }

    const targetIndex = resolveListMove(e, {
      count: navigable.length + Number(hasMore),
      current: onMore ? navigable.length : currentIndex,
      orientation: this.isVertical || this.overflowController.drawerMode ? 'vertical' : 'horizontal',
      direction: isRtl(this) ? 'rtl' : 'ltr',
    });
    if (targetIndex === null) return;
    e.preventDefault();
    if (hasMore && targetIndex === navigable.length) {
      this.overflowController.moreButton()?.focus();
      return;
    }
    const target = navigable[targetIndex]!;
    if (this.withoutPanels || this.activation === 'manual') {
      this.focusOnly(target);
      return;
    }
    if (this.activateTab(target) && this.isActivatable(target)) this.focusTabButton(target.slotName);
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

  private onControlClick(event: MouseEvent, tab: TabDef, inMenu = false): void {
    if (event.defaultPrevented) return;
    if (!this.projection.isNavigable(tab)) {
      event.preventDefault();
      return;
    }
    if (tab.href && isModifiedLinkClick(event)) return;
    const activated = this.activateTab(tab);
    // An `lr-activate` listener can still remove, disable or deselect the tab. The menu or drawer
    // closes all the same, but the link is not followed.
    if (!activated || !this.isActivatable(tab)) event.preventDefault();
    if (!activated) return;
    // Focus returns to More only from the menu itself: a selection listener may have moved it on.
    if (inMenu) {
      this.overflowController.closeOverflow(
        !!this.overflowController.menuPanel()?.contains(shadowFocusTarget(this)),
      );
    } else {
      this.overflowController.dismissDrawer();
      // A click on the already active, partly hidden tab changes nothing that would reveal it, and
      // the scroll it causes can show a scroll control: reveal it the same way as a new tab.
      this.overflowController.requestReveal(tab.slotName);
      this.overflowController.flushPendingReveal([
        this.overflowController.scrollStartAvailable,
        this.overflowController.scrollEndAvailable,
      ]);
    }
  }

  private renderTab(tab: TabDef, rovingTab: string): TemplateResult {
    const selected = tab.slotName === this.active;
    const collapsed = this.overflowController.isCollapsed(tab.slotName);
    const closable = tab.closable && this.projection.isNavigable(tab);
    const href = !collapsed && this.projection.isNavigable(tab) && tab.href;
    const control = href ? literal`a` : literal`button`;
    return staticHtml`<${control}
      type=${href ? nothing : 'button'}
      href=${href || nothing}
      part="tab"
      id=${this.tabId(tab.slotName)}
      data-slot=${tab.slotName}
      role=${collapsed ? 'presentation' : this.withoutPanels ? nothing : 'tab'}
      ?data-measure-only=${collapsed}
      aria-hidden=${collapsed ? 'true' : nothing}
      ?inert=${tab.inert || collapsed}
      aria-selected=${this.withoutPanels ? nothing : String(selected)}
      aria-current=${this.withoutPanels && selected && !collapsed ? 'page' : nothing}
      ?disabled=${this.withoutPanels && !href && tab.disabled}
      aria-disabled=${tab.disabled ? 'true' : 'false'}
      aria-label=${tab.label}
      aria-controls=${this.withoutPanels ? nothing : this.panelId(tab.slotName)}
      aria-keyshortcuts=${closable ? 'Delete' : nothing}
      tabindex=${!collapsed && (this.withoutPanels ? this.projection.isNavigable(tab) : !this.overflowController.moreFocused && tab.slotName === rovingTab) ? '0' : '-1'}
      @click=${(event: MouseEvent) => this.onControlClick(event, tab)}
    >
      <span data-tab-label><slot name=${this.projection.tabSlotName(tab.slotName)} @slotchange=${this.queueProjectionReconciliation}></slot></span><span hidden aria-hidden="true">${tab.label}</span>${selected && !collapsed
        ? html`<span part="active-tab-indicator" aria-hidden="true"></span>`
        : nothing}
    </${control}>`;
  }

  /** A panel is a tab stop only while nothing in it is one. Tab is the one key that can tell, so nothing is
   *  read before. */
  private readonly onTabKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab') return;
    const panel = this.renderRoot.querySelector<HTMLElement>('[part="panel"][role]:not([hidden])');
    if (!panel || event.composedPath()[0] === panel) return;
    const content = panel.querySelector('slot')!.assignedElements();
    panel.tabIndex = event.composedPath().includes(panel) ||
      content.some((element) => collectFocusableElements(element).length > 0) ? -1 : 0;
  };

  /** Without a tab to reach, the focus enters the panel straight from the page, whose keys then count too. */
  private tabKeyDocument?: Document | undefined;
  private followTabKeys(): void {
    const next = this.isConnected && !this.withoutPanels && this.tabs.length > 0 && !this.rovingTab ? this.ownerDocument : undefined;
    if (next === this.tabKeyDocument) return;
    this.tabKeyDocument?.removeEventListener('keydown', this.onTabKey, true);
    next?.addEventListener('keydown', this.onTabKey, true);
    this.tabKeyDocument = next;
  }

  /** Its content can change while the focus is elsewhere. */
  private readonly onGroupFocusOut = (event: FocusEvent): void => {
    if (composedContains(this, event.relatedTarget as Element | null)) return;
    for (const panel of this.renderRoot.querySelectorAll<HTMLElement>('[part="panel"][role]')) panel.tabIndex = 0;
  };

  private renderPanel(tab: TabDef): TemplateResult {
    const selected = tab.slotName === this.active;
    const needsLabel =
      this.overflowController.drawerMode ||
      tab.hidden ||
      this.overflowController.isCollapsed(tab.slotName);
    return html`<div
      part="panel"
      id=${this.panelId(tab.slotName)}
      role="tabpanel"
      aria-labelledby=${needsLabel ? nothing : this.tabId(tab.slotName)}
      aria-label=${needsLabel ? tab.label : nothing}
      tabindex="0"
      ?hidden=${!selected}
    ><slot name=${tab.panelSlot}></slot></div>`;
  }

  override render(): TemplateResult {
    // Key by slotName to preserve button identity and keyboard focus when tabs are removed.
    const stripTabs = this.tabs.filter((tab) => !tab.hidden);
    const rovingTab = this.rovingTab;
    const staticStrip = this.staticStrip;
    const menuMode = this.overflowController.menuMode && !staticStrip;
    const drawerMode = this.overflowController.drawerMode;
    const strip = html`<div
            part="tablist tabs"
            ?hidden=${this.tabs.length > 0 && !stripTabs.length}
            ?data-menu-mode=${menuMode}
            role=${this.withoutPanels || staticStrip ? 'navigation' : 'tablist'}
            aria-label=${hostAriaLabel(this) === '' || (hostAriaLabel(this) === null && this.accessibleLabel === '') ? '' : (resolveAccessibleName(this, this.label) ?? nothing)}
            aria-orientation=${this.withoutPanels || staticStrip ? nothing : this.isVertical || drawerMode ? 'vertical' : 'horizontal'}
            ?data-horizontal=${!this.isVertical && !drawerMode}
            @focusin=${menuMode ? this.overflowController.onMenuStripFocus : nothing}
            @focusout=${menuMode ? this.overflowController.onMenuStripFocusOut : nothing}
            @keydown=${this.onTabListKeyDown}
            @scroll=${this.overflowController.onTabListScroll}
            >${repeat(
              stripTabs,
              (tab) => tab.slotName,
              (tab) => this.renderTab(tab, rovingTab),
            )
            }${staticStrip ? html`<slot name="nav"></slot>` : nothing}${menuMode ? this.overflowController.renderMore(rovingTab) : nothing
          }</div>`;
    return html`${staticStrip ? nothing : html`<slot ?hidden=${this.tabs.length > 0 || this.withoutPanels}></slot>`}<div part="base tab-group" @keydown=${this.onTabKey} @focusout=${this.onGroupFocusOut}
        ><div part="nav"
          ><div data-descriptor-staging inert aria-hidden="true"><slot name=${this.stagingSlotName} @slotchange=${this.queueProjectionReconciliation}></slot></div
          ><div part="nav-start"><slot name="nav-start"></slot></div
          >${this.overflowController.renderScrollControl('start')
          }${drawerMode ? this.overflowController.renderDrawer(strip) : strip
          }${this.overflowController.renderScrollControl('end')
          }<div part="nav-end"><slot name="nav-end"></slot></div
          >${this.overflowController.menuOpen ? this.overflowController.renderOverflowMenu() : nothing
        }</div
        >${repeat(
          // Keyed, so a focused close action is never reused for another tab's.
          this.tabs.filter((tab) => tab.closable && this.projection.isNavigable(tab)),
          (tab) => tab.slotName,
          (tab) => html`<button data-close-tab=${tab.slotName} type="button" tabindex="-1"
            aria-label=${this.localize('tabCloseAction', undefined, { label: tab.label })}
            @click=${() => tab.element.requestCloseFromOwner()}
          >${closeIcon()}</button>`,
        )
        }${this.withoutPanels
          ? nothing
          : html`<div part="body">${repeat(
              this.tabs,
              (tab) => tab.slotName,
              (tab) => this.renderPanel(tab),
            )}${staticStrip ? html`<div part="panel" data-static><slot></slot></div>` : nothing}</div>`}</div>`;
  }
}

// The scroll-edge correction depends on rendered measurements and schedules another update only
// when they change. Lit permits this guarded post-render update. disableWarning is DEV_MODE-only.
LyraTabGroup.disableWarning?.('change-in-update');

declare global {
  interface HTMLElementTagNameMap {
    'lr-tab-group': LyraTabGroup;
  }
}
