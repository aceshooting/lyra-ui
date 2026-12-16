export type {} from './app-rail-item.class.js';
import { AppRailFootprint } from './app-rail-footprint.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { VetoWriteGuard, markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { isModifiedLinkClick, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { NativeModalCarrier } from '../../../internal/native-modal-carrier.js';
import { ModalSurfaceController } from '../../../internal/modal-surface-controller.js';
import { modalHostStyles } from '../../../internal/modal-host.styles.js';
import { nativeModalCarrierStyles } from '../../../internal/native-modal-carrier.styles.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import {
  html,
  nothing,
  type TemplateResult,
  type PropertyValues,
} from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { activateOverlay, collectFocusableElements, composedContains, deepActiveElement, type OverlayHandle } from '../../../internal/overlay-manager.js';
import { lengthOrNumberConverter, literalSetConverter, optionalLiteralSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { cancelDeferredFocusReturn, type DeferredFocusReturnPass } from '../../../internal/deferred-focus-return.js';
import { resolveCssLength } from '../../../internal/css-length.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  focusFirstAvailable,
  repairComposedFocus,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import type { LyraFrame } from '../../../internal/variants.js';
export type { LyraFrame } from '../../../internal/variants.js';
import { detectPlatform } from '../../../internal/platform.js';
import { parseHotkey, hasNonShiftModifier, matchesHotkey, hotkeyAriaKeyShortcuts, isEditableKeyEventTarget, registerHotkeyOwner, unregisterHotkeyOwner } from '../../../internal/hotkey.js';
import { hostAriaLabel, nextId, isAccessibilityVisible } from '../../../internal/a11y.js';
import { acquireAriaOwnership, type AriaOwnershipLease } from '../../../internal/aria-ownership.js';
import { chevronIcon, closeIcon, menuIcon, pinIcon } from '../../../internal/icons.js';
import { tag } from '../../../internal/prefix.js';
import { isRtl } from '../../../internal/rtl.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { finiteDuration, finiteRange } from '../../../internal/numbers.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { SeparatorDragController, separatorArrowDirection, separatorDelta } from '../../../internal/separator-drag.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { computeAppRailMode, normalizeAppRailPreferredMode } from './app-rail-mode.js';
import { claimIconOnly, releaseIconOnly } from '../../../internal/icon-only-ownership.js';
import type { LyraAppRailMode, LyraAppRailPreferredMode } from './app-rail-mode.js';
import { readPersistedState, writePersistedState } from '../../../internal/persisted-state.js';
import {
  definePersistedProperty,
  isPersistedPropertyExplicitlySet,
} from '../../../internal/persisted-restore.js';
import { styles } from './app-rail.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_appRailPin, LYRA_DEFAULT_resizeNavigation, LYRA_DEFAULT_toggleNavigation } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_collapse, LYRA_DEFAULT_details, LYRA_DEFAULT_expand, LYRA_DEFAULT_navigation, LYRA_DEFAULT_resizeValuePixels } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraAppRailMode, LyraAppRailModeInput, LyraAppRailPreferredMode } from './app-rail-mode.js';

/** The inline edge the rail docks against and its mobile overlay slides in from. */
export type LyraAppRailPlacement = 'start' | 'end';

/** Whitespace-separated tokens accepted by the `persist` attribute. */
export type LyraAppRailPersistField = 'open' | 'width' | 'preferred-mode';

/** Rail-owned controls inside the nav slot whose clicks do not close the mobile overlay. */
const NON_NAVIGATION_CLICK = '[data-lr-rail-keep-open], [part~="toggle"], [part~="header-actions"], [part~="meta"], [part~="end"]';
/** Content that navigates nowhere unless the click first passed through an enabled activator. */
const INERT_NAVIGATION_CLICK = '[aria-disabled="true" i], [part~="heading"]';
/** Enabled links and buttons: a click through one of these is navigation. */
const NAVIGATION_ACTIVATOR = 'a[href]:not([aria-disabled="true" i]), button:not(:disabled):not([aria-disabled="true" i])';

const APP_RAIL_FRAME = optionalLiteralSetConverter<LyraFrame>(['card', 'plain']);
const APP_RAIL_PLACEMENT = literalSetConverter<LyraAppRailPlacement>(['start', 'end'], 'start');

const APP_RAIL_PERSIST_FIELDS = new Set<LyraAppRailPersistField>([
  'open',
  'width',
  'preferred-mode',
]);

/** Which fields one `loadPersisted()` pass actually wrote -- not which ones storage happened to
 *  hold, and not which ones `persist` selects. `willUpdate()` post-processes exactly those two:
 *  a restored `preferredMode` is folded into the first render's effective mode, and a restored
 *  `open` is dropped again when the settled mode cannot support it. Internal (not exported): it
 *  describes a private return value, not any part of the element's public surface. */
interface LyraAppRailRestoredFields {
  /** A stored `open` was applied -- so it is this component's own write, not a consumer binding
   *  or declared attribute, that willUpdate()'s mobile-only invariant check may undo. */
  open: boolean;
  /** A stored `preferredMode` was applied and the effective mode needs recomputing for it. */
  preferredMode: boolean;
}

export interface LyraAppRailModeChangeDetail {
  mode: LyraAppRailMode;
}

export interface LyraAppRailToggleDetail {
  /** Whether the mobile overlay is (or, on a cancelable proposal, would be) open. */
  expanded: boolean;
}

export interface LyraAppRailPeekChangeDetail {
  /** Whether the auto-hide rail is now expanded as a temporary overlay. */
  peeking: boolean;
}

export interface LyraAppRailResizeDetail {
  widthPx: number;
}

/**
 * Pure breakpoint-to-mode resolver, kept separate from the `matchMedia`
 * wiring below so it's directly unit-testable without resizing a real
 * browser window. `mobileMatches` wins over everything else when true (the
 * viewport is narrower than both breakpoints at once); otherwise
 * `preferredMode` (when set) wins over `iconOnlyMatches` — a manual
 * preference for the full/icon-only axis specifically, while the mobile
 * breakpoint continues to be tracked automatically regardless.
 */
export { computeAppRailMode } from './app-rail-mode.js';

export interface LyraAppRailEventMap {
  'lr-mode-change': CustomEvent<LyraAppRailModeChangeDetail>;
  'lr-toggle-request': CustomEvent<LyraAppRailToggleDetail>;
  'lr-toggle': CustomEvent<LyraAppRailToggleDetail>;
  'lr-rail-resize-request': CustomEvent<LyraAppRailResizeDetail>;
  'lr-rail-resize': CustomEvent<LyraAppRailResizeDetail>;
  'lr-peek-change': CustomEvent<LyraAppRailPeekChangeDetail>;
}
/**
 * `<lr-app-rail>` — the library's application sidebar, a responsive navigation rail across three
 * presentations as the *viewport* narrows (not this element's own inline
 * size — see the `mode` getter doc for why): `'full'` (nav items show
 * icon + label, inline), `'icon-only'` (a narrower inline rail, icons only),
 * and `'mobile'` (hidden behind a toggle button; opening it shows a
 * focus-trapped floating overlay over the page).
 *
 * Breakpoints are viewport-width `matchMedia()` queries against
 * `icon-only-breakpoint`/`mobile-breakpoint`, not a `ResizeObserver` on this
 * element — a nav rail's presentation should track the actual device/window
 * width the way a native OS shell's navigation does, not however much
 * horizontal space a particular layout happens to give it.
 *
 * The `'mobile'` state participates in the library's shared overlay stack,
 * which supplies focus trapping, Escape/backdrop dismissal, inerting, and
 * focus restoration without nesting a `<lr-dialog>` in this component's
 * shadow template. `[part="base"]` (the inline
 * `'full'`/`'icon-only'` presentation) and `[part="panel"]` (the mobile
 * overlay) are the *same* element promoted in place across modes (mirrors
 * `<lr-widget>`'s fullscreen mode) — never both at once, and never two
 * separate copies of the slotted content, which slot projection can't
 * produce anyway (a light-DOM node is only ever assigned to one `<slot>`).
 * It's a plain `<div>` with an explicit `role="navigation"` rather than a
 * literal `<nav>` tag: a `<nav>`'s implicit role can't be overridden to
 * `role="dialog"` while the overlay is modal without an `aria-allowed-role`
 * violation (verified against axe), whereas an explicit `role="navigation"`
 * on a generic element can be swapped for `role="dialog"` freely.
 *
 * @cssprop [--lr-app-rail-toggle-color] - Toggle color override.
 * @cssprop [--lr-app-rail-toggle-bg] - Toggle background override.
 * @cssprop [--lr-app-rail-toggle-border] - Toggle border override.
 * @cssprop [--lr-app-rail-toggle-position=static] - Positioning of the collapsed mobile toggle. Set
 *   `fixed` to float it over content, placed by the two inset hooks below.
 * @cssprop --lr-app-rail-toggle-inset-block-start - Block-start offset of a positioned collapsed
 *   toggle. The device safe-area inset on that edge is added to it.
 * @cssprop --lr-app-rail-toggle-inset-inline-start - Inline-start offset of a positioned collapsed
 *   toggle, mirrored under RTL. The device safe-area inset on that logical edge is added to it.
 * @cssprop [--lr-app-rail-toggle-size=auto] - Square size of the mobile toggle. It never shrinks
 *   below `--lr-icon-button-size`.
 * @cssprop [--lr-app-rail-toggle-radius=var(--lr-radius)] - Corner radius of the mobile toggle.
 * @cssprop [--lr-app-rail-pin-color] - Pin color override.
 * @cssprop [--lr-app-rail-pin-pressed-bg] - Pin pressed background override.
 * @cssprop [--lr-app-rail-frame-gap=var(--lr-space-s)] - Margin around a card frame.
 * @cssprop [--lr-app-rail-frame-radius=var(--lr-radius)] - Card-frame corner radius.
 * @cssprop [--lr-app-rail-frame-border=var(--lr-border-width-thin) solid var(--lr-color-border-subtle)] -
 *   Card-frame border shorthand on every side; `--lr-app-rail-edge-border` still wins on the
 *   inline-end edge.
 * @cssprop [--lr-app-rail-frame-shadow=var(--lr-shadow-s)] - Card-frame elevation.
 * @customElement lr-app-rail
 * Opt in to `auto-hide` for a desktop sidebar that rests as the `'icon-only'` strip, temporarily
 * expands to the full rail as an overlay (the strip's footprint stays in the layout, so the content
 * never reflows) while the pointer or keyboard focus is inside, and docks at full width only once
 * the user pins it with the built-in `[part="pin-button"]`. Pinning writes `preferredMode`, so it
 * persists through `storage-key` with `persist="preferred-mode"` like every other mode preference.
 * The `mode` stays `'icon-only'` while peeking -- peeking is a presentation of the strip, observable
 * through `peeking`, not a mode change.
 *
 * @slot - Inspector or filter controls with `content-only`, which hides this slot in the resting
 *   strip and keeps its mobile dialog open on body clicks. Otherwise, navigation items. Use `<lr-app-rail-item>` for the explicit icon/label
 *   contract that automatically hides labels in `'icon-only'` mode, and
 *   `<lr-app-rail-group>` to title and optionally collapse a section of them --
 *   a slotted group is marked `icon-only` exactly like a slotted item, and
 *   forwards that state to the items it owns. Generic
 *   links and buttons remain supported, but their compact presentation is the
 *   consumer's responsibility. While the mobile overlay is open, clicking inside this slot closes
 *   it, except on a group's or item's disclosure toggle, a group's `header-actions` and an item's
 *   `meta`/`end` content, and slotted subtrees marked `data-lr-rail-keep-open`.
 * @slot header - Logo/brand content, shown above the nav items in every mode. In desktop icon-only
 *   mode with the built-in collapse control, the brand stacks above the control.
 * @slot collapse-icon - Decorative glyph for the desktop collapse control. The default chevron
 *   tracks the rail state and direction. Slotted glyphs keep their own orientation.
 * @slot pin-icon - Decorative glyph for the auto-hide pin control. Defaults to a pushpin.
 * @slot toggle-icon - Decorative glyph for the closed mobile `[part="toggle"]`, e.g. an assistant
 *   icon for a `content-only` side panel. Defaults to a menu glyph. The open panel's toggle always
 *   shows the built-in close glyph; the toggle keeps its localized accessible name either way.
 * @slot footer - A trailing user/settings trigger, shown below the nav items.
 * @event lr-mode-change - The effective mode changed. A LIVE breakpoint crossing (after mount) or
 *   an explicit `forceMode` assignment fires immediately, synchronously with the change. The mode
 *   this component settles on for its very FIRST mount -- whether that is simply the initial
 *   breakpoint match, or a persisted `preferred-mode` restored from storage (`storage-key` +
 *   `persist="preferred-mode"`) overriding it -- instead fires once, from that same mount's first
 *   `updated()`, so a listener always observes the single, settled mode once the initial render
 *   and attribute reflection have both already landed, never an intermediate pre-restore value the
 *   restore was always going to overwrite. Not fired for a redundant reassignment to the mode
 *   already in effect, nor when the first mount's settled mode never left the constructor default
 *   (the ordinary default-mode mount stays silent).
 *   `detail: LyraAppRailModeChangeDetail`.
 * @event lr-toggle-request - Cancelable proposal before an interactive overlay state change.
 *   Detail carries the proposed `expanded` state. Direct property writes and
 *   forced responsive closes do not propose an interactive change.
 * A listener handling only this disclosure can filter on `event.target === event.currentTarget`.
 * @event lr-toggle - Non-cancelable notification after an accepted or forced overlay change.
 *   Detail carries the resulting `expanded` state.
 * @event lr-rail-resize-request - A cancelable request to change the `resizable` rail's width via
 *   drag or keyboard stepping. Call `preventDefault()` to keep `railWidth` unchanged. Not fired
 *   when a consumer sets `railWidth` directly. `detail: LyraAppRailResizeDetail`.
 * @event lr-rail-resize - The `resizable` rail's width was committed: immediately after a genuine
 *   keyboard step, or once on pointerup after a genuine drag. Non-cancelable; no event is emitted
 *   for clamped no-ops, canceled/lost gestures, or direct `railWidth` writes.
 *   `detail: LyraAppRailResizeDetail`.
 * @event lr-peek-change - The `auto-hide` rail started or stopped peeking (expanding as a temporary
 *   overlay). Non-cancelable. Not fired for the reset a disconnect performs.
 *   `detail: LyraAppRailPeekChangeDetail`.
 * @csspart base - The rail root while inline (`'full'`/`'icon-only'` modes).
 * @csspart pin-button - The `auto-hide` pin control, rendered inside `[part="header"]` while the rail
 *   is peeking or pinned (docked at full width), never in the resting strip. Renders `aria-pressed`
 *   as `"true"` while pinned and `"false"` otherwise, with one constant localized name
 *   (`appRailPin`); it takes
 *   the shared `--lr-icon-button-size` hit area. Replaces `[part="collapse-toggle"]` while
 *   `auto-hide` is set.
 * @csspart pin-icon - The wrapper around `[part="pin-button"]`'s glyph.
 * @csspart header - The wrapper around the `header` slot.
 * @csspart nav - The wrapper around the default (nav items) slot.
 * @csspart footer - The wrapper around the `footer` slot.
 * @csspart toggle - The mobile hamburger/close toggle button, named by the constant
 *   `toggleNavigation` string while `aria-expanded` carries the state; with `content-only` it is
 *   named `expand` while closed and `collapse` while open. Hidden via
 *   CSS outside `'mobile'` mode, or -- while it is not also serving as the panel's only in-panel
 *   dismiss control (see below) -- entirely via `withoutToggle`; it inherits the rail's typography
 *   and its glyph scales at 1em. Reparented to be the first child of `[part="panel"]` for exactly
 *   as long as the mobile overlay is open, so the shared focus trap (scoped to the panel alone)
 *   can reach it and Tab cycles through it like `<lr-dialog>`'s in-panel close button; moved back
 *   to its resting position, a sibling ahead of `[part="panel"]`, once closed. Reparenting reuses
 *   the same element throughout (never destroyed/recreated), so a reference captured before
 *   opening remains valid after closing. Rendered as its own reserved row ahead of the `header`
 *   slot while inside the panel, never absolutely overlaid on top of it, so a wide/slotted header
 *   is never obscured. `withoutToggle` only suppresses it in its OUTSIDE/closed position (the
 *   "open" trigger, redundant once a consumer wires an external `trigger`/`for`); it stays visible
 *   once reparented inside the open panel, since it is then the only in-panel dismiss control.
 *   `withoutCloseButton` hides it in that open, in-panel position instead.
 * @csspart toggle-icon - The decorative wrapper around `[part="toggle"]`'s glyph.
 * @csspart backdrop - The mobile overlay's scrim. Visible while open.
 * @csspart collapse-toggle - The opt-in desktop collapse control, rendered inside
 *   `[part="header"]` only while `collapsible` is set and `mode` is not `'mobile'`. Carries the
 *   constant localized name `toggleNavigation` (with `content-only`, `collapse` while expanded and
 *   `expand` while collapsed) and renders `aria-expanded` in both states, so a
 *   screen reader announces the rail's current presentation rather than only its label.
 *   `aria-expanded` is deliberate even though collapsing removes nothing from the accessibility
 *   tree: `'icon-only'` only clips each item's `[part="label"]`/`[part="meta"]` visually, so a
 *   screen-reader user reads the same nav either way, and the attribute is what tells a magnifier
 *   or braille user which of the two presentations they are currently in. Its `aria-controls`
 *   names `[part="nav"]` — the item list whose presentation actually changes — never the
 *   `[part="base"]`/`[part="panel"]` element, which CONTAINS this button and would make the
 *   control claim to expand its own ancestor.
 * @csspart collapse-icon - The decorative wrapper around `[part="collapse-toggle"]`'s glyph.
 *   Its transform points the default chevron toward the edge the rail is about to move to
 *   in each direction. A slotted glyph keeps its own orientation.
 * @csspart panel - The mobile overlay's floating panel — see the class doc
 *   for why it's the same element as `base`, never both at once. Casts its elevation
 *   (`--lr-app-rail-panel-shadow`, default `--lr-overlay-shadow-modal`, then `--lr-shadow-l`) only while the overlay is open; closed,
 *   it is parked just off-canvas without a shadow, so nothing paints along the viewport edge.
 *   Retune that elevation through `--lr-app-rail-panel-shadow`. A `::part(panel)` `box-shadow`
 *   override must be scoped to the open state, `lr-app-rail[mode="mobile"][open]::part(panel)`: an
 *   unqualified one also applies while closed and paints that edge band again.
 * @csspart resizer - The `resizable` opt-in's drag handle -- its interactive hit target. It lies
 *   wholly outside the rail's inline-end edge, so it never covers the rail's scrollbar or the
 *   trailing edge of its items, and is `--lr-app-rail-resizer-hit-area` wide (24px; floored at
 *   `--lr-icon-button-size` for coarse or hover-less pointers), independent of the slimmer
 *   visible line rendered by its `resizer-track` child. Its numeric ARIA range remains in CSS
 *   pixels while `aria-valuetext` reports the current width through the effective locale. Only
 *   rendered while `resizable` and `mode` is `'full'`.
 * @csspart resizer-track - The resizer's slim visible drag line, flush with the rail edge at the
 *   inline start of `[part="resizer"]`'s larger hit target (mirrors `<lr-swatch-picker>`'s `[part="swatch"]`/`[part="swatch-fill"]`
 *   split). Colors on hover/focus the same way the whole handle previously did.
 * @cssprop [--lr-app-rail-width=var(--lr-size-15rem)] - The inline rail's width in `'full'` mode.
 *   Overridden by an inline width while a `resizable` rail has an explicit `railWidth`.
 * @cssprop [--lr-app-rail-icon-width=var(--lr-size-4rem)] - The inline rail's width in
 *   `'icon-only'` mode, and the maximum width of each slotted `<lr-app-rail-item>` in that mode.
 * @cssprop [--lr-app-rail-mobile-width=var(--lr-size-18rem)] - The mobile overlay panel's width,
 *   capped at `--lr-app-rail-mobile-max-inline-size`.
 * @cssprop [--lr-app-rail-mobile-max-inline-size=85vw] - The cap on the mobile overlay panel's
 *   width. Set it and `--lr-app-rail-mobile-width` to `100%` for a full-screen overlay.
 * @cssprop [--lr-app-rail-overlay-color=var(--lr-color-overlay)] - The mobile overlay scrim's
 *   background.
 * @cssprop [--lr-app-rail-peek-shadow=var(--lr-shadow-l)] - Elevation of the `auto-hide` rail while it
 *   peeks as an overlay over the content.
 * @cssprop [--lr-app-rail-peek-bg=var(--lr-color-surface-overlay)] - Background of the `auto-hide`
 *   rail while peeking, kept opaque-leaning like the mobile panel because it overlays content.
 * @cssprop [--lr-app-rail-pin-hover-bg=var(--lr-color-brand-quiet)] - Pin-control hover background.
 * @cssprop [--lr-app-rail-pin-pressed-color] - Pinned foreground, defaulting to the glass-qualified brand text colour.
 * @cssprop [--lr-app-rail-pin-hover-color=var(--lr-color-brand)] - Pin-control hover foreground.
 * @cssprop [--lr-app-rail-panel-inset-block-start=0] - Block-start (top) inset shared by
 *   `[part="panel"]` and `[part="backdrop"]` -- raise it to leave room for a fixed app bar/status
 *   area above the drawer instead of the panel/scrim starting flush with the viewport top.
 * @cssprop [--lr-app-rail-panel-radius=0] - Uniform corner radius of `[part="panel"]`. `0` (the default) renders a flush-edged drawer; pairs naturally with a nonzero
 *   `--lr-app-rail-panel-inset-block-start`, which exposes the panel's top corners. Each per-corner
 *   token below defaults to this one, so setting only this token still rounds all four corners uniformly.
 *   The per-corner notes below describe the default `placement`; with `placement="end"` the drawer
 *   is flush against its inline-end edge instead, so round the `-start-start`/`-end-start` corners.
 * @cssprop [--lr-app-rail-panel-radius-start-start=var(--lr-app-rail-panel-radius)] - Logical
 *   `border-start-start-radius` of `[part="panel"]` -- the corner at the drawer's own flush
 *   inline-start edge, block-start side.
 * @cssprop [--lr-app-rail-panel-radius-start-end=var(--lr-app-rail-panel-radius)] - Logical
 *   `border-start-end-radius` of `[part="panel"]` -- the corner away from the flush inline-start
 *   edge, block-start side. One of the two corners a flush-against-one-edge drawer typically
 *   rounds.
 * @cssprop [--lr-app-rail-panel-radius-end-start=var(--lr-app-rail-panel-radius)] - Logical
 *   `border-end-start-radius` of `[part="panel"]` -- the corner at the drawer's own flush
 *   inline-start edge, block-end side.
 * @cssprop [--lr-app-rail-panel-radius-end-end=var(--lr-app-rail-panel-radius)] - Logical
 *   `border-end-end-radius` of `[part="panel"]` -- the corner away from the flush inline-start
 *   edge, block-end side. The other corner a flush-against-one-edge drawer typically rounds. All
 *   four per-corner tokens are logical, so which physical corner each one paints swaps under
 *   `dir="rtl"` with no second consumer rule -- the panel's own flush edge stays its logical
 *   inline-start regardless of direction.
 * @cssprop [--lr-app-rail-panel-overflow-block=auto] - `[part="panel"]`'s logical
 *   `overflow-block`, paired with `--lr-app-rail-panel-overflow-inline` below.
 * @cssprop [--lr-app-rail-panel-overflow-inline=clip] - `[part="panel"]`'s logical
 *   `overflow-inline`. `clip` (the default) prevents a spurious horizontal scrollbar from wide
 *   slotted header/footer content, but also clips a `position: fixed` popup opened by a
 *   slotted/nav-item control (e.g. a slotted `<lr-select>`/`<lr-menu>`) whenever that popup's
 *   rendered box extends past the panel's own inline bounds -- a `position: fixed` box is clipped
 *   by an ancestor's non-`visible` overflow regardless of its own containing block. Setting only
 *   this one to `visible` is not enough to escape that: per the CSS overflow spec, a lone
 *   `visible` axis paired with a non-`visible` other axis computes as `auto` instead, which still
 *   clips -- set `--lr-app-rail-panel-overflow-block` to `visible` too to actually stop the
 *   clipping, accepting that wide header/footer content can then scroll/bleed both ways instead.
 * @cssprop [--lr-app-rail-bg=var(--lr-color-surface)] - `[part="base"]`'s background (the docked,
 *   non-overlay presentation); the unset fallback is transparent under frame="plain".
 * @cssprop [--lr-app-rail-panel-bg=var(--lr-overlay-surface, var(--lr-color-surface-container-highest))] - `[part="panel"]`'s
 *   background (the mobile overlay presentation) -- kept separate from
 *   `--lr-app-rail-bg`/`--lr-app-rail-overlay-color` (the backdrop scrim) since the panel is
 *   deliberately themed as a modal surface, not the docked rail chrome.
 * @cssprop [--lr-app-rail-panel-shadow=var(--lr-overlay-shadow-modal, var(--lr-shadow-l))] - `[part="panel"]`'s elevation while the
 *   mobile overlay is open. Read only in the open state: the closed, off-canvas panel never casts a
 *   shadow, whatever this is set to. Set `none` to remove the open elevation.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-highest)] - Shared modal surface
 *   fill behind the mobile panel hook, so one declaration retints it with lr-dialog.
 * @cssprop [--lr-overlay-shadow-modal=var(--lr-shadow-l)] - Shared modal elevation behind the mobile panel hook.
 * @cssprop [--lr-app-rail-header-padding=var(--lr-space-m)] - `[part="header"]`'s padding.
 * @cssprop --lr-app-rail-header-border - Header block-end border shorthand.
 *   Defaults to a thin subtle border.
 * @cssprop --lr-app-rail-footer-border - Footer block-start border shorthand.
 *   Defaults to a thin subtle border.
 * @cssprop --lr-app-rail-edge-border - Docked rail inline-end border shorthand. Defaults to a thin
 *   subtle border, with a stronger boundary when the resizer is present and no border for the
 *   plain frame. The plain frame keeps its system-colored boundary in forced colors.
 * @cssprop [--lr-app-rail-footer-padding=var(--lr-space-m)] - `[part="footer"]`'s padding.
 * @cssprop [--lr-app-rail-nav-padding=var(--lr-space-s)] - `[part="nav"]`'s padding.
 * @cssprop [--lr-app-rail-nav-gap=var(--lr-space-xs)] - Gap between slotted items inside
 *   `[part="nav"]`.
 * @cssprop [--lr-app-rail-header-min-block-size=auto] - `[part="header"]`'s minimum block size.
 *   `auto` (the default) is the property's own initial value, so unset leaves the height natural; set it to reserve room for header content that mounts or resizes asynchronously.
 * @cssprop [--lr-app-rail-collapse-toggle-size=var(--lr-icon-button-size)] - Collapse-control square
 *   size. Clamped to at least 24 CSS px, with the shared icon-button floor on touch-capable or
 *   non-hovering devices.
 * @cssprop [--lr-app-rail-collapse-toggle-color=var(--lr-color-text)] - Resting collapse glyph color.
 * @cssprop [--lr-app-rail-collapse-toggle-hover-bg=var(--lr-color-brand-quiet)] - Collapse-control
 *   hover background.
 * @cssprop [--lr-app-rail-collapse-toggle-hover-color=var(--lr-color-brand)] - Collapse-control
 *   hover foreground.
 * @cssprop --lr-app-rail-collapse-toggle-active-bg - Collapse-control pressed background; defaults
 *   to the same brand-quiet active mix `[part="toggle"]` uses.
 * @cssprop [--lr-app-rail-collapse-toggle-active-color=var(--lr-color-brand)] - Collapse-control
 *   pressed foreground.
 * @cssprop [--lr-app-rail-toggle-hover-bg=var(--lr-color-brand-quiet)] - Toggle hover background.
 * @cssprop [--lr-app-rail-toggle-hover-color=var(--lr-color-brand)] - Toggle hover foreground.
 * @cssprop --lr-app-rail-toggle-active-bg - Toggle pressed background; defaults to the former
 *   brand-quiet active mix.
 * @cssprop [--lr-app-rail-toggle-active-color=var(--lr-color-brand)] - Toggle pressed foreground.
 * @cssprop [--lr-app-rail-resizer-hover-bg=var(--lr-color-brand)] - Resizer-track hover background.
 * @cssprop [--lr-app-rail-resizer-hit-area=24px] - Width of the resizer's pointer band outside the
 *   rail edge. Coarse or hover-less pointers use at least `--lr-icon-button-size`.
 * @cssprop --lr-app-rail-resizer-active-bg - Resizer-track pressed background; defaults to the
 *   former brand active mix.
 *
 * @example
 * Use the item contract so the visible label collapses while its accessible
 * name remains available:
 * ```html
 * <lr-app-rail>
 *   <lr-app-rail-item href="/inbox" aria-label="Inbox">
 *     <svg slot="start" aria-hidden="true">...</svg>Inbox
 *   </lr-app-rail-item>
 * </lr-app-rail>
 * ```
 * @example
 * An auto-hide sidebar: the icon-only strip peeks open over the content on hover or keyboard
 * focus, and a pin docks it, remembered across reloads:
 * ```html
 * <lr-app-rail auto-hide label="Workspace" storage-key="app" persist="preferred-mode"
 *   peek-open-delay="150" peek-close-delay="300">
 *   <lr-app-rail-item href="/inbox" current>
 *     <svg slot="start" aria-hidden="true">...</svg>Inbox
 *   </lr-app-rail-item>
 * </lr-app-rail>
 * ```
 * @example
 * An assistant column docked after the content that becomes a full-screen overlay on phones,
 * opened by an assistant glyph:
 * ```html
 * <lr-app-rail content-only collapsible placement="end" label="Assistant"
 *   style="--lr-app-rail-mobile-width: 100%; --lr-app-rail-mobile-max-inline-size: 100%">
 *   <svg slot="toggle-icon" aria-hidden="true">...</svg>
 *   <form>...</form>
 * </lr-app-rail>
 * ```
 * @example
 * A standalone app sidebar: a card-framed rail collapsed to icons by an external trigger or
 * the Mod+B chord, remembering the reader's choice. Below `mobile-breakpoint` it becomes the
 * off-canvas overlay and the same trigger opens it:
 * ```html
 * <style>
 *   .shell { display: flex; block-size: 100dvh; }
 *   lr-app-rail lr-divider { align-self: stretch; }
 * </style>
 * <div class="shell">
 *   <lr-app-rail id="nav" label="Workspace" frame="card" without-toggle trigger-collapses
 *     for="sidebar-trigger" hotkey="mod+b" storage-key="app" persist="preferred-mode">
 *     <lr-app-rail-group heading="Platform">
 *       <lr-app-rail-item href="/inbox" current tooltip>
 *         <svg slot="start" aria-hidden="true">...</svg>Inbox
 *       </lr-app-rail-item>
 *     </lr-app-rail-group>
 *     <lr-divider></lr-divider>
 *   </lr-app-rail>
 *   <main>
 *     <button id="sidebar-trigger" type="button" aria-label="Toggle sidebar">...</button>
 *   </main>
 * </div>
 * <script type="module">
 *   const nav = document.getElementById('nav');
 *   document.getElementById('sidebar-trigger').addEventListener('click', () => nav.toggle());
 * </script>
 * ```
 * @status stable
 * @since 4.0.0
 */
export class LyraAppRail extends LyraElement<LyraAppRailEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    appRailPin: LYRA_DEFAULT_appRailPin,
    collapse: LYRA_DEFAULT_collapse,
    details: LYRA_DEFAULT_details,
    expand: LYRA_DEFAULT_expand,
    navigation: LYRA_DEFAULT_navigation,
    resizeNavigation: LYRA_DEFAULT_resizeNavigation,
    resizeValuePixels: LYRA_DEFAULT_resizeValuePixels,
    toggleNavigation: LYRA_DEFAULT_toggleNavigation,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  constructor() {
    super();
    new GlassScrollLayer(this, '[part="base"], [part="panel"]');
  }
  /** All are host state this component writes itself -- `mode` is the derived effective mode
   *  (authors set `preferred-mode`), `dragging` tracks a live resize gesture, `peeking` the open
   *  state of an `auto-hide` peek. None is settable from markup, so none is observed; declaring
   *  them keeps the rail from reporting its own output as an unknown attribute. */
  protected static readonly knownUnobservedAttributes: readonly string[] = ['mode', 'dragging', 'peeking'];

  static override styles = [LyraElement.styles, nativeModalCarrierStyles, modalHostStyles, styles];
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[data-native-modal-carrier], [part="base"], [part="panel"]'),
  );

  /** Below this viewport width, the rail switches from `'full'` to
   *  `'icon-only'`. Any valid CSS length, used directly in a `max-width`
   *  media query. */
  @property({ attribute: 'icon-only-breakpoint', useDefault: true }) iconOnlyBreakpoint = '960px';

  /** Below this viewport width, the rail switches from `'icon-only'` to
   *  `'mobile'`. Should be smaller than `iconOnlyBreakpoint` to produce all
   *  three states as the viewport narrows. */
  @property({ attribute: 'mobile-breakpoint', useDefault: true }) mobileBreakpoint = '600px';

  // The three `storage-key`-restorable properties below are installed by
  // `definePersistedProperty()` (see the static block under them) rather than carrying a class
  // field, so `loadPersisted()` can tell "the consumer set this" from "this is still the declared
  // default". Their `@property()` decorators keep the public attribute/type/reflection contract in
  // one readable place -- and are the shape the manifest generator reads -- while `noAccessor: true`
  // stops Lit replacing the write-tracking accessor with its own. The declared default lives in the
  // static block's `initial`, and in the `@default` JSDoc tag for the manifest; adding a class-field
  // initializer back would assign through the setter during construction and re-create the exact
  // ambiguity this shape removes.

  /** Whether the mobile floating overlay is shown. Only meaningful while
   *  `mode` is `'mobile'`; leaving mobile mode closes it so a later mobile
   *  transition never restores a stale modal. Set this directly, or use the built-in toggle button
   *  — there is no separate `show()`/`hide()` pair.
   *  @default false */
  @property({ type: Boolean, reflect: true, noAccessor: true }) open!: boolean;

  /** Floating card or edgeless plain inline presentation; unset preserves the flush rail. */
  @property({ reflect: true, converter: APP_RAIL_FRAME })
  get frame(): LyraFrame | undefined { return this._frame; }
  set frame(next: LyraFrame | undefined) {
    const value = APP_RAIL_FRAME.normalizeReflected(this, 'frame', next);
    const old = this._frame;
    if (value === old) return;
    this._frame = value;
    this.requestUpdate('frame', old);
  }
  private _frame?: LyraFrame;

  /** Extends trigger/for association to desktop presentations with managed aria-expanded,
   * aria-controls and aria-keyshortcuts. Wire the trigger's click to toggle(). Independent of
   * collapsible, which alone decides whether the built-in collapse toggle renders. */
  @property({ type: Boolean, reflect: true, attribute: 'trigger-collapses' }) triggerCollapses = false;

  /** Optional keyboard chord. Requires ctrl, meta, mod or alt; editable targets and pinned or
   * inaccessible rails are ignored. The last eligible palette or rail owns a shared chord. */
  @property({ useDefault: true }) hotkey = '';

  /** Publish the docked host's border-box inline size in CSS pixels to the immediate layout
   * parent as `--lr-app-rail-inline-footprint`. Mobile mode publishes zero. */
  @property({ attribute: 'publish-footprint', type: Boolean }) publishFootprint = false;
  private readonly footprint = new AppRailFootprint(this);

  /** The inline edge this rail belongs to: `'start'` (the default) or `'end'`, mirrored under RTL.
   * `'end'` suits an inspector or assistant column docked after the content: the mobile overlay
   * anchors at the inline-end edge and slides in from it, the docked edge border and `resizable`
   * handle move to the content-facing inline-start side (dragging or arrowing toward the content
   * widens the rail), an `auto-hide` peek expands toward the content, and the default collapse
   * chevron points the opposite way. Placing the host itself in the layout stays the consumer's
   * job. An unrecognized value, or removing the attribute, normalizes to `'start'`.
   * @default 'start' */
  @property({ reflect: true, useDefault: true, converter: APP_RAIL_PLACEMENT })
  get placement(): LyraAppRailPlacement { return this._placement; }
  set placement(next: LyraAppRailPlacement) {
    const value = APP_RAIL_PLACEMENT.normalizeReflected(this, 'placement', next);
    const old = this._placement;
    if (value === old) return;
    this._placement = value;
    this.requestUpdate('placement', old);
  }
  private _placement: LyraAppRailPlacement = 'start';

  private get placedAtEnd(): boolean {
    return this.placement === 'end';
  }

  /** Use the default slot for inspector or filter controls. The docked rail becomes a
   * complementary landmark, hides its body in the collapsed strip, and keeps the mobile
   * dialog open when users interact with its contents. */
  @property({ attribute: 'content-only', type: Boolean, reflect: true }) contentOnly = false;

  /** Optional accessible name for the rail's navigation landmark and mobile dialog. A
   *  blank or whitespace-only string is treated as unset and uses the localized fallback. A host-level `aria-label` attribute takes precedence, including an explicit empty
   *  value. */
  @property() label?: string;

  /** Accessible name overriding `label` (and its localized default) for the nav landmark / dialog
   *  role, mapped to the host `aria-label` attribute like every other navigation component.
   *  Unset (the default, `null`) uses `label`, then the localized default. An empty string leaves
   *  the landmark unnamed, but a non-empty host `aria-label` attribute still wins over it. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Manually prefers `'full'` or `'icon-only'` for the non-mobile breakpoint axis, while the
   *  `mobile-breakpoint` continues to be tracked automatically regardless — e.g. a user's manual
   *  collapse toggle that should still yield to a genuinely too-narrow-for-any-inline-rail
   *  viewport. Only consulted while `mode` isn't pinned via `forceMode` — that continues to take
   *  full priority. Unset (the default, `null`) uses breakpoint-only behavior. Any other value,
   *  including an empty string or `'mobile'`, is treated as unset. */
  @property({ attribute: 'preferred-mode', noAccessor: true })
  preferredMode?: LyraAppRailPreferredMode | null;

  /** Pins the rail's non-mobile `mode` to `'full'` or `'icon-only'`, bypassing the live
   *  `icon-only-breakpoint` match. The pin covers only the full/icon-only axis: while the
   *  `mobile-breakpoint` matches, `mode` still reports `'mobile'`, and leaving that breakpoint
   *  restores the pinned mode. The sentinel `'auto'` (and the
   *  unset default, `undefined`) release the pin and resume automatic breakpoint tracking --
   *  whether the rail is currently pinned or auto-tracking is itself observable this way:
   *  `forceMode === 'auto'` (or unset) means auto-tracking, any other value means pinned.
   *  `'mobile'` cannot be pinned here -- the mobile breakpoint is always tracked automatically
   *  regardless, mirroring `preferredMode`'s own scope. An unrecognized value is ignored, leaving
   *  the current pinned/auto-tracking state unchanged. Applies synchronously -- mirrors the
   *  pre-9.0 `mode` setter this replaced, including for code (a resize gesture's own pointermove
   *  handler, e.g.) that reads `mode`-derived state immediately after assigning this property,
   *  with no intervening render. `mode` itself is a read-only resolved accessor; assign
   *  `forceMode` to change what it reports. */
  @property({ attribute: 'force-mode' })
  get forceMode(): LyraAppRailPreferredMode | 'auto' | undefined {
    return this._forceMode;
  }
  set forceMode(next: LyraAppRailPreferredMode | 'auto' | null | undefined) {
    // Validated BEFORE writing `_forceMode` -- an unrecognized value must leave the current
    // pinned/auto-tracking state (and its own readback) untouched, per the doc above. Writing the
    // raw value first would corrupt `forceMode`'s readback with the rejected string while `mode`
    // stayed unaffected, silently breaking the `forceMode === 'auto'`-means-auto-tracking
    // invariant this accessor exists to guarantee.
    if (next != null && next !== 'auto' && next !== 'full' && next !== 'icon-only') return;
    const old = this._forceMode;
    this._forceMode = next ?? undefined;
    this.requestUpdate('forceMode', old);
    if (next == null || next === 'auto') {
      if (!this.forced) return;
      this.forced = false;
      this.applyComputedMode();
      return;
    }
    this.forced = true;
    this.applyComputedMode();
  }
  private _forceMode?: LyraAppRailPreferredMode | 'auto';

  /** Suppresses the built-in mobile `[part='toggle']` hamburger/OPEN button -- for a consumer that
   *  already owns an external mobile-menu trigger wired to this rail's own `open` property (see
   *  `trigger`/`for`). `false` (the default) renders the built-in toggle; note `open` still
   *  has no built-in external trigger of its own once this is set, since `lr-toggle` only fires
   *  from the toggle button being removed. This does NOT remove the button once the overlay is
   *  open: at that point it has been reparented inside the trapped `[part="panel"]` (see the
   *  `toggle` csspart doc) as the panel's only in-panel dismiss control, and hiding it there too
   *  would leave the open panel with no in-panel way to close it at all -- only Escape/backdrop. */
  @property({ type: Boolean, reflect: true, attribute: 'without-toggle' }) withoutToggle = false;

  /** Hides the built-in close control inside the open mobile overlay -- the reparented
   *  `[part="toggle"]` -- for an application that renders its own close control in the panel,
   *  e.g. in a slotted header. Only that open-state control is hidden: the closed-state toggle
   *  still renders (unless `withoutToggle` is set), and Escape, a backdrop click and focus return
   *  to the opener keep working. The application's own control must then dismiss the overlay,
   *  for example by setting `open = false`; without one, Escape and the backdrop are the only
   *  dismiss paths. Slotted content can style itself for the overlay from the reflected
   *  `mode="mobile"` and `open` attributes. Has no effect outside `'mobile'` mode. This is
   *  `lr-dialog`'s `without-close-button` spelling. `false` (the default) keeps the close control.
   *  @default false */
  @property({ type: Boolean, reflect: true, attribute: 'without-close-button' }) withoutCloseButton = false;

  /** Opts the desktop rail into auto-hide ("peek") mode: it rests as the `'icon-only'` strip and,
   *  while the pointer moves inside it or keyboard focus enters it, expands to the full rail as an
   *  overlay -- the strip's footprint stays in the layout, so nothing reflows -- and collapses back
   *  after `peekCloseDelay`. Escape closes the peek. Touch pointers and boundary events with no
   *  movement never open it. The rail docks at full width only while pinned: the built-in
   *  `[part="pin-button"]` writes `preferredMode`, so the pin persists through `storage-key` with
   *  `persist="preferred-mode"`. `preferredMode` and `forceMode` keep their meaning; an unset
   *  `preferredMode` rests as `'icon-only'` instead of following `icon-only-breakpoint`. The mobile
   *  presentation is unchanged, and `[part="collapse-toggle"]` is not rendered while this is set
   *  (the pin control replaces it). `false` (the default) leaves auto-hide off.
   *  @default false */
  @property({ type: Boolean, reflect: true, attribute: 'auto-hide' }) autoHide = false;

  /** Milliseconds a moving pointer must stay inside the `auto-hide` strip before it peeks open.
   *  Keyboard focus opens it at once. A non-finite value uses the default and a negative one is
   *  clamped to `0`.
   *  @default 150 */
  @property({ attribute: 'peek-open-delay', converter: blankNumberConverter(150), useDefault: true }) peekOpenDelay = 150;

  /** Milliseconds the `auto-hide` rail stays open after the pointer has left and keyboard focus is
   *  no longer inside it. A non-finite value uses the default and a negative one is clamped to `0`.
   *  @default 300 */
  @property({ attribute: 'peek-close-delay', converter: blankNumberConverter(300), useDefault: true }) peekCloseDelay = 300;

  /** Opts in the desktop collapse control: a `[part="collapse-toggle"]` button rendered inside
   *  `[part="header"]` that flips the rail between its `'full'` and `'icon-only'` presentations,
   *  the same flip `toggleCollapse()` performs. It writes `preferredMode`, so the collapse survives
   *  a reload whenever `storage-key` is set and `persist` includes `preferred-mode`, and it still
   *  yields to a viewport too narrow for any inline rail (see `preferredMode`'s own doc).
   *
   *  Not rendered at all while `mode` is `'mobile'` -- there is no inline rail to collapse there,
   *  and rendering it would add a second, meaningless control to the focus-trapped overlay next to
   *  the `[part="toggle"]` dismiss button. `false` (the default) renders no extra element, and `[part="header"]`'s own block layout is unchanged. */
  @property({ type: Boolean, reflect: true }) collapsible = false;

  /**
   * Shows every descendant `<lr-app-rail-item>`'s open icon-only label flyout in the browser top
   * layer, so one attribute on the rail covers all items instead of `top-layer` on each. An item's
   * own `top-layer` still works and is never overwritten; the flyout is promoted when either is
   * set. Same contract as `<lr-popover>`'s `top-layer`: placed `fixed`, no DOM node moves, and
   * without native Popover API support the ordinary `z-index` stacking remains.
   * @default false
   */
  @property({ type: Boolean, reflect: true, attribute: 'top-layer' }) topLayer = false;

  /** Direct reference to an external element that opens this rail's mobile overlay -- e.g. a
   *  hamburger button living in application chrome rather than this component's own built-in
   *  `[part="toggle"]` (typically paired with `withoutToggle`). When set (or resolved through
   *  `for`), closing the overlay by ANY path -- Escape, backdrop click, a nav-item click, or the
   *  built-in toggle itself -- returns focus to it, the same guarantee the built-in toggle's own
   *  click already gets. The return is attempted as the overlay closes and, when that attempt
   *  could not land (a host commonly keeps its own menu button `visibility: hidden` while the
   *  overlay is open and re-shows it from its own render in response to `lr-toggle`), again once the
   *  close's update has completed and one animation frame has passed. That second pass only acts
   *  while focus is still inside the rail or has fallen to `<body>` -- focus moved elsewhere in the
   *  meantime is never taken back -- and focuses the first candidate that can hold focus: this
   *  trigger, then the element that held focus when the overlay opened (none when focus was on
   *  `<body>`), then the built-in `[part="toggle"]` (unavailable under `withoutToggle`), then this
   *  rail's host, then `focusFallback` when set; when none of them can take focus (the host hidden,
   *  or inert -- under an inert ancestor or behind a stacked modal), focus is left where it is. The
   *  host receives a temporary `tabindex="-1"` only when it has no
   *  authored tabindex; that attribute is removed once focus moves off the host (a blur caused only
   *  by the window or tab losing system focus leaves it in place) or the rail disconnects, and an
   *  authored tabindex is never changed. An external trigger needs this explicit association
   *  instead of relying on whatever last held focus: a consumer's own JS-driven `open = true`
   *  (rather than a real click) never focuses anything, and even a real click does not reliably
   *  focus its target in every browser. Resolved when the overlay opens and again when it closes,
   *  so reassigning it (or `for`) while the overlay is open changes where focus returns; when the
   *  association no longer resolves at close, the target resolved at open still applies. Read
   *  alongside `for`; this direct reference wins when both resolve to different elements. Unset
   *  (the default, `null`), no external element is a return candidate: a close still returns focus
   *  to the built-in toggle when its own click opened the overlay, otherwise to the element that
   *  held focus at open, and the second pass above still runs over its remaining candidates,
   *  ending at this rail's host and `focusFallback` -- only the trigger candidate depends on this
   *  association. With
   *  trigger-collapses, the same association manages desktop disclosure state and shortcuts; wire
   *  the trigger to toggle(). */
  @property({ attribute: false }) trigger: HTMLElement | null = null;

  /** Id of an external element that opens this rail's mobile overlay, the label/`htmlFor`-style
   *  alternative to assigning `trigger` directly -- mirrors `<lr-page-rail>`'s `for`. Resolved
   *  against this element's own root (shadow root or document) when the overlay opens and again
   *  when it closes. Ignored once `trigger` is itself set. */
  @property() for = '';

  /** Opt-in last-resort focus target for closing the mobile overlay, used only when every built-in
   *  return target is unavailable: the external `trigger`/`for` association, the element that held
   *  focus when the overlay opened, the built-in `[part="toggle"]`, and this rail's host itself
   *  (hidden, or inert -- under an inert ancestor or behind a stacked modal). Typically the
   *  application's main region, for a host that takes the navigation, or the region around it, out
   *  of the layout as the overlay closes.
   *
   *  Accepts an element reference or an id, the same element-or-id shape as
   *  `<lr-intersection-observer>`'s `root`. An id -- the `focus-fallback` attribute always holds one,
   *  never a selector -- is resolved like `for`, against this element's own root (shadow root or
   *  document); an empty string means unset. It is resolved only when the return needs it, so
   *  reassigning it after the overlay opened, or re-creating the element under the same id before
   *  the return runs, is honored. Property and attribute writes set the same value and the last
   *  write wins: a later attribute write or removal replaces an element assigned to the property.
   *
   *  Tried only by the second, deferred pass described under `trigger`, after this rail's host and
   *  under that pass's own conditions (focus still inside the rail or fallen to `<body>`; focus
   *  moved elsewhere is never taken back). It never outranks a target that can take focus, so it
   *  changes no close that already lands. It is not used by the synchronous attempt, by a close
   *  caused by leaving `'mobile'` (a breakpoint or `forceMode` change), or by the full/icon-only
   *  presentations.
   *
   *  A target that is missing, disconnected, in another document, hidden, inert or under an inert
   *  ancestor, `aria-hidden`, disabled, or not focusable leaves focus where it is, and so does
   *  anything inside this rail (unavailable whenever the rail host is). Give a landmark
   *  `tabindex="-1"`: unlike the host, it never receives a temporary tabindex. Unset (the default,
   *  `null`) reproduces the existing behavior exactly. */
  @property({ attribute: 'focus-fallback' }) focusFallback: HTMLElement | string | null = null;

  /** Opts a continuously draggable width in for the `'full'` state — exposes a `[part="resizer"]`
   *  handle (pointer-drag and `ArrowLeft`/`ArrowRight` keyboard stepping, RTL-aware) clamped to
   *  `[minRailWidth, maxRailWidth]`. Set `storageKey` to persist the fields selected by
   *  `persist`; otherwise listen for `lr-rail-resize` and persist its committed `widthPx` yourself.
   *  Call `preventDefault()` on `lr-rail-resize-request` to keep the current width. A request
   *  listener that disables resizing, leaves full mode, or disconnects the rail also cancels the
   *  pending proposal without overwriting listener state. `false` (the
   *  default) renders no resizer and leaves the fixed-width `--lr-app-rail-width` CSS token in effect. */
  @property({ type: Boolean, reflect: true }) resizable = false;

  /** When set, persists the fields selected by `persist` to `localStorage` under
   *  `lr-app-rail:${storageKey}`, restoring them on the next mount — mirrors `lr-multi-split`'s
   *  `storage-key`. Effective `mode` is breakpoint-derived and is never persisted, and a stored
   *  `open` is restored only onto a mount whose breakpoint-derived mode is already `'mobile'` —
   *  `open` means nothing at a wider breakpoint (see its own doc), so a stored one is dropped
   *  there rather than left primed to throw the overlay open the moment the viewport narrows.
   *  Unset (the default) means no persistence. */
  @property({ attribute: 'storage-key' }) storageKey?: string;

  /**
   * Whitespace-separated persistence allowlist. `open width` is the backward-compatible default;
   * use `width preferred-mode` to retain layout preference without restoring the transient mobile
   * overlay. Valid tokens are `open`, `width`, and `preferred-mode`.
   */
  @property({ useDefault: true }) persist = 'open width';

  /** The rail's current width while `resizable` — settable/gettable. A CSS length (`px`, `rem`,
   *  `em`, `vw`, `vh`; a bare number is pixels) resolved live against the document root (`rem`) or
   *  this element (`em`); a drag or keyboard resize writes a number of pixels. Unset defers to the
   *  `--lr-app-rail-width` CSS token's own resolved width. */
  @property({ attribute: 'rail-width', converter: lengthOrNumberConverter, noAccessor: true })
  railWidth?: number | string;

  static {
    definePersistedProperty(this.prototype, 'open', {
      initial: false,
      attribute: true,
      type: Boolean,
      reflect: true,
    });
    definePersistedProperty(this.prototype, 'preferredMode', {
      initial: undefined,
      attribute: 'preferred-mode',
      coerce: (next) => (next === null ? null : normalizeAppRailPreferredMode(next)),
    });
    definePersistedProperty(this.prototype, 'railWidth', {
      initial: undefined,
      attribute: 'rail-width',
      converter: lengthOrNumberConverter,
    });
  }

  /** Minimum `railWidth` a drag/keyboard resize can reach: a CSS length or a number of pixels,
   *  resolved like `railWidth`.
   *  @default 190 */
  @property({ attribute: 'min-rail-width', converter: lengthOrNumberConverter, useDefault: true })
  minRailWidth: number | string = 190;

  /** Maximum `railWidth` a drag/keyboard resize can reach: a CSS length or a number of pixels,
   *  resolved like `railWidth`.
   *  @default 440 */
  @property({ attribute: 'max-rail-width', converter: lengthOrNumberConverter, useDefault: true })
  maxRailWidth: number | string = 440;

  /** A width input in pixels: a number as given, a CSS length resolved live against this element,
   *  `undefined` for anything unset or unresolvable. */
  private pixelsOf(value: number | string | null | undefined): number | undefined {
    if (typeof value === 'number') return value;
    return typeof value === 'string' ? resolveCssLength(value, { host: this }) : undefined;
  }

  /** `railWidth` in pixels, passing `null`/`undefined` through unchanged. */
  private get railWidthInPixels(): number | undefined {
    const width = this.railWidth;
    return typeof width === 'string' ? this.pixelsOf(width) : width;
  }

  /** `true` for the duration of an active pointer-driven resize drag (not a keyboard step) --
   *  reflected so a consumer (or this component's own styles) can suppress `[part='base']`'s
   *  `transition: inline-size` during the drag, which otherwise visibly "chases" the pointer
   *  instead of tracking it 1:1. Read-only -- this component owns the transitions entirely; there
   *  is no public setter. */
  get dragging(): boolean {
    return this._dragging;
  }
  private _dragging = false;

  /** Sets `_dragging` and its reflected `[dragging]` attribute together. `dragging` has no
   *  template binding of its own (only the CSS selectors in `app-rail.styles.ts` key off the
   *  attribute), so this bypasses Lit's reactive-property machinery entirely rather than routing
   *  through `requestUpdate()` -- see the `dragging` getter doc for why there is no public
   *  setter. */
  private setDragging(next: boolean): void {
    this._dragging = next;
    this.toggleAttribute('dragging', next);
  }

  /** Whether the `auto-hide` rail is currently expanded as a temporary overlay. Read-only: the
   *  pointer, keyboard focus, Escape and the pin control own it. Reflected to the `peeking`
   *  attribute for styling, and announced through `lr-peek-change`. `mode` stays `'icon-only'`
   *  while this is `true` -- peeking presents the strip expanded, it does not change the mode.
   *  Always `false` while `auto-hide` is unset or the rail is `'full'` (pinned) or `'mobile'`. */
  get peeking(): boolean {
    return this._peeking;
  }
  @state() private _peeking = false;
  private readonly peekOpenTimer = new OwnedTimeout(this);
  private readonly peekCloseTimer = new OwnedTimeout(this);
  private peekPointerInside = false;
  /** Keyboard-originated focus is inside the rail: pointer-originated focus (a click) must not
   *  hold the peek open after the pointer has left. */
  private peekKeyboardFocusInside = false;
  private peekPointerSeen?: { x: number; y: number };
  /** Escape closed the peek; it stays closed until the pointer and keyboard focus have both left. */
  private peekDismissed = false;
  /** The pin control unpinned the rail while the pointer or focus was still inside it. */
  private peekAfterUnpin = false;
  private peekHandle?: OverlayHandle;

  private get peekEligible(): boolean {
    return this.autoHide && this._mode === 'icon-only' && this.isConnected;
  }

  /** The preference the breakpoint resolver sees: an `auto-hide` rail rests as the strip until it
   *  is pinned, so an unset `preferredMode` reads as `'icon-only'` instead of the viewport match. */
  private get modePreference(): LyraAppRailPreferredMode | null | undefined {
    return this.autoHide ? (this.preferredMode ?? 'icon-only') : this.preferredMode;
  }

  private clearPeekOpen(): void {
    this.peekOpenTimer.cancel();
  }

  private clearPeekClose(): void {
    this.peekCloseTimer.cancel();
  }

  private setPeeking(next: boolean, options?: { silent?: boolean }): void {
    if (this._peeking === next || (next && !this.peekEligible)) return;
    this._peeking = next;
    this.toggleAttribute('peeking', next);
    if (next) {
      // A non-modal stack entry: it only routes Escape to this rail (never inerts the page, traps
      // focus or restores it), and it orders the peek among other overlays.
      this.peekHandle = activateOverlay({
        host: this,
        panel: () => this.baseEl,
        modal: false,
        trapFocus: false,
        onEscape: () => this.dismissPeek(),
      });
    } else {
      this.peekHandle?.deactivate({ restoreFocus: false });
      this.peekHandle = undefined;
    }
    if (!options?.silent) this.emit('lr-peek-change', { peeking: next });
  }

  /** Cancels every timer and returns to the resting strip, forgetting where the pointer and focus
   *  were. Silent for a disconnect, where no listener can still observe the rail. */
  private resetPeek(options?: { silent?: boolean }): void {
    this.clearPeekOpen();
    this.clearPeekClose();
    this.peekPointerInside = false;
    this.peekKeyboardFocusInside = false;
    this.peekPointerSeen = undefined;
    this.peekDismissed = false;
    this.peekAfterUnpin = false;
    this.setPeeking(false, options);
  }

  private dismissPeek(): void {
    this.peekDismissed = true;
    this.clearPeekOpen();
    this.clearPeekClose();
    this.setPeeking(false);
  }

  private startPeekOpen(immediate = false): void {
    this.clearPeekClose();
    if (this._peeking || this.peekOpenTimer.pending || this.peekDismissed || !this.peekEligible) return;
    const delay = immediate ? 0 : finiteDuration(this.peekOpenDelay, 150);
    const open = (): void => {
      if (this.peekPointerInside || this.peekKeyboardFocusInside) this.setPeeking(true);
    };
    if (delay === 0) {
      open();
      return;
    }
    this.peekOpenTimer.schedule(delay, open);
  }

  private startPeekClose(): void {
    this.clearPeekOpen();
    if (!this._peeking || this.peekCloseTimer.pending) return;
    if (this.peekPointerInside || this.peekKeyboardFocusInside) return;
    this.peekCloseTimer.schedule(finiteDuration(this.peekCloseDelay, 300), () => {
      if (!this.peekPointerInside && !this.peekKeyboardFocusInside) this.setPeeking(false);
    });
  }

  private onPeekPointerEnter = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    this.peekPointerInside = true;
    // Entering never opens by itself: a cursor resting where the page loaded fires the same
    // boundary events with no movement. The first real movement inside does.
    this.peekPointerSeen = { x: event.clientX, y: event.clientY };
    this.clearPeekClose();
  };

  private onPeekPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    const seen = this.peekPointerSeen;
    const moved =
      (event.movementX || 0) !== 0 ||
      (event.movementY || 0) !== 0 ||
      (seen !== undefined && (seen.x !== event.clientX || seen.y !== event.clientY));
    this.peekPointerSeen = { x: event.clientX, y: event.clientY };
    this.peekPointerInside = true;
    this.clearPeekClose();
    if (moved) this.startPeekOpen();
  };

  private onPeekPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    this.peekPointerInside = false;
    this.peekPointerSeen = undefined;
    this.clearPeekOpen();
    if (!this.peekKeyboardFocusInside) this.peekDismissed = false;
    this.startPeekClose();
  };

  private onPeekFocusIn = (event: FocusEvent): void => {
    const keyboard = isKeyboardFocusEvent(event);
    this.peekKeyboardFocusInside = keyboard;
    if (!keyboard) return;
    this.clearPeekClose();
    this.startPeekOpen(true);
  };

  private onPeekFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget;
    // Any element, not only HTML: focus moving to a focusable SVG inside the rail stays inside.
    if (isElementNode(next) && composedContains(this, next)) return;
    this.peekKeyboardFocusInside = false;
    if (!this.peekPointerInside) this.peekDismissed = false;
    this.startPeekClose();
  };

  private onPinClick = (): void => {
    this.peekAfterUnpin = this._mode === 'full' && (this.peekPointerInside || this.peekKeyboardFocusInside);
    this.toggleCollapse();
  };

  /** `header`/`footer`/`collapse-icon` presence, seeded from the light DOM before the first render
   *  (and on reconnect), so neither wrapper nor the custom collapse glyph flashes through its empty
   *  state; whitespace forwarded into a slot is not content. */
  private readonly slots = new SlotPresenceController(this);

  /** False until after the first `updated()`, so persistence never fires on the load pass. */
  private persistReady = false;

  private _mode: LyraAppRailMode = 'full';
  // The `mode` value last written to the reflected attribute -- lets `updated()` gate the
  // manual `setAttribute('mode', ...)` call on an actual change instead of firing it
  // unconditionally on every update pass (see `updated()`'s own comment for why unconditional
  // was wrong: it rewrote the same value once per unrelated reactive-property update, including
  // once per pointermove tick throughout an entire resize drag). `undefined` until the first
  // `updated()` runs, which always differs from a real `LyraAppRailMode` and so always reflects
  // the constructor-default `_mode` on that first pass.
  private _lastReflectedMode?: LyraAppRailMode;
  // Queues a single deferred `lr-mode-change` announcement for the very first mount, from either
  // source able to move `_mode` away from its constructor default before the first render:
  // `setupMediaQueries()`'s breakpoint-derived computation, called synchronously from
  // `connectedCallback()` (see its own `{ silent: true }` call for why), and/or a persisted
  // `preferredMode` willUpdate()'s first-update branch restores from storage. Both write here
  // instead of emitting immediately because `connectedCallback()` always runs -- and so always
  // computes its breakpoint-derived mode -- before that same mount's `willUpdate()` has had a
  // chance to load a persisted `preferredMode` override. Emitting the breakpoint-derived mode
  // synchronously from `connectedCallback()` would let a listener observe it as a real
  // `lr-mode-change`, then a second, correct one once the restore lands moments later -- an event
  // announcing a mode the restore was always going to immediately overwrite. Queuing instead lets
  // `willUpdate()` overwrite this field with the correct final mode before anything is ever
  // emitted, and `updated()` flushes exactly one event, once the first render (and its attribute
  // reflection) have both already landed. `undefined` means "no change to announce" -- true on an
  // ordinary mount where the settled mode never left the constructor default, and once the queued
  // event has been emitted.
  private pendingInitialModeAnnouncement?: LyraAppRailMode;
  // Set while willUpdate() runs: a mode change it applies (an `auto-hide` or `preferredMode`
  // write, a breakpoint attribute change) announces itself only after the render, so a listener
  // reads the settled `[mode]`/`[open]` DOM and may assign properties without re-entering it.
  private deferRailEvents = false;
  private deferredRailEvents: Array<() => void> = [];
  // Whether the full/icon-only axis is pinned via `forceMode`: the icon-only breakpoint and
  // `preferredMode` are ignored while set, the mobile breakpoint never is -- see `forceMode`.
  private forced = false;
  private hotkeyWindow?: Window;
  private iconOnlyMatches = false;
  private mobileMatches = false;
  private releaseMediaQueries?: () => void;
  // Derived from mode === 'mobile' && open -- tracked as its own field
  // (rather than recomputed inline everywhere) so willUpdate can detect the
  // specific false->true/true->false transition regardless of which of the
  // two source properties changed.
  private overlayActive = false;
  private justOpened = false;
  private overlayHandle?: OverlayHandle;
  private readonly nativeModal = new NativeModalCarrier(this, {
    onCancel: () => { if (this.overlayHandle?.isTopmost()) this.setOpen(false); },
    onUnexpectedClose: () => {
      if (this.overlayHandle?.isTopmost()) this.setOpen(false);
      if (this.overlayActive) this.modalSurface.show();
    },
  });
  private readonly modalSurface = new ModalSurfaceController(this, this.nativeModal);
  private explicitTrigger?: HTMLElement;
  /** The focus-return target the open overlay was activated with, and whatever held focus outside
   *  this rail at that moment -- the first two candidates of the deferred focus return. */
  private overlayReturnTarget: HTMLElement | null = null;
  private overlayOpener: HTMLElement | null = null;
  /** Whether `overlayReturnTarget` came from the built-in toggle's own click, which outranks the
   *  external `trigger`/`for` association and is therefore not re-resolved at close. */
  private overlayReturnIsExplicit = false;
  /** Cancelled by every open and close, so a deferred focus return that a later transition (or a
   *  disconnect) overtook never runs. */
  private restoreFallbackTabIndex?: () => void;
  private triggerAria?: AriaOwnershipLease;
  // Repairs focus after a responsive mobile close or removal of a focused inline resizer.
  private inlineFocusRepair?: ComposedFocusRepairSnapshot;
  private readonly navId = nextId('app-rail-nav');
  /** `[part="nav"]`'s own id, distinct from `navId`. `[part="collapse-toggle"]` lives inside the
   *  element carrying `navId`, so pointing its `aria-controls` there claimed the button expands its
   *  own ancestor; the item list it actually re-presents is `[part="nav"]`. */
  private readonly navRegionId = nextId('app-rail-nav-region');

  @query('[part="base"], [part="panel"]') private baseEl!: HTMLElement | null;
  @query('[part="toggle"]') private toggleEl!: HTMLButtonElement | null;
  private resizePointerId?: number;
  private readonly resizeController = new SeparatorDragController(
    this,
    (event) => this.onResizerPointerMove(event),
    (event) => this.onResizerPointerUp(event),
  );
  private resizeStartX = 0;
  /** The ancestor scale captured when a drag starts, so each move divides by it without a reflow. */
  private resizeScaleX = 1;
  private resizeRtl = false;
  private resizeStartWidth = 0;
  private resizeGestureChanged = false;
  private managedItems = new Set<HTMLElement>();
  /** The presentation `syncSlottedItems()` last applied; `updated()` re-syncs only when it changes. */
  private itemsPresentation?: string;

  private syncSlottedItems(): void {
    this.itemsPresentation = `${this._mode}:${this._peeking}`;
    // Every caller runs after the first render (an update, a slotchange or a reconnect), so the
    // unconditional nav slot exists.
    const slot = this.shadowRoot!.querySelector<HTMLSlotElement>('[part="nav"] > slot')!;
    const itemTag = tag('app-rail-item');
    const groupTag = tag('app-rail-group');
    // Groups are marked exactly like items and forward the state to the items THEY own. The rail
    // deliberately does not reach through a group: `assignedElements({ flatten: true })` expands
    // nested `<slot>` elements, not element children, so a group's items are never in this list --
    // and having two owners write the same attribute on the same node is how the ownership bugs in
    // this file started. Referenced by tag name only, so no import edge (and no cycle) is created.
    const next = new Set(
      slot.assignedElements({ flatten: true }).filter(
        (item): item is HTMLElement =>
          item.localName === itemTag || item.localName === groupTag,
      ),
    );
    // A departed node keeps whatever its new owner (another rail, a group, an item's `children`)
    // has already written; it loses the attribute only while this rail still owns it.
    for (const item of this.managedItems) {
      if (!next.has(item)) releaseIconOnly(item, this);
    }
    for (const item of next)
      claimIconOnly(item, this, this._mode === 'icon-only' && !this._peeking);
    this.managedItems = next;
  }

  /**
   * The rail's current effective presentation. Always one of the three real
   * modes — never `'auto'` — reflecting either the live breakpoint match or,
   * once pinned via `forceMode`, the pinned mode (or `'mobile'` while the
   * mobile breakpoint matches).
   *
   * Read-only: this getter never accepts an assignment. Set `forceMode` to
   * pin `'full'`/`'icon-only'`, or to `'auto'`/unset to release the pin and
   * resume automatic breakpoint tracking -- unlike the pre-9.0 `mode`
   * setter this replaced, whether the rail is currently pinned is itself
   * observable via `forceMode === 'auto'` (or unset).
   *
   * Reflected to the `mode` attribute for `:host([mode="..."])` styling --
   * manually, via `updated()`, since this property has no Lit-managed
   * accessor to reflect through (see `setEffectiveMode()`).
   */
  get mode(): LyraAppRailMode {
    return this._mode;
  }

  /** `minRailWidth` normalized to a finite, non-negative px floor -- an invalid attribute value
   *  would otherwise poison every `Math.min(maxRailWidth, Math.max(minRailWidth, ...))` clamp
   *  below (both the drag and keyboard-step handlers) and the resizer's own `aria-valuemin`. */
  private get safeMinRailWidthPx(): number {
    return finiteRange(this.pixelsOf(this.minRailWidth) ?? Number.NaN, 190, 0);
  }

  /** `maxRailWidth` normalized the same way, then cross-referenced against the already-sanitized
   *  minimum so an inverted/invalid pair (e.g. `maxRailWidth` left below a since-raised
   *  `minRailWidth`) can never produce a negative-width clamp range. */
  private get safeMaxRailWidthPx(): number {
    return Math.max(
      this.safeMinRailWidthPx,
      finiteRange(this.pixelsOf(this.maxRailWidth) ?? Number.NaN, 440, 0),
    );
  }

  /** The rail's current effective width in px, whether or not `railWidth` has ever been
   *  explicitly set — falls back to the live measured width of `[part=base]` so the resizer's
   *  `aria-valuenow` and the first drag/keyboard step's start-width reflect the real rendered
   *  width even before a consumer ever sets `railWidth`. A set `railWidth` is clamped into
   *  `[safeMinRailWidthPx, safeMaxRailWidthPx]` here -- a NaN/negative/out-of-bounds/unresolvable
   *  direct assignment would otherwise reach `updated()`'s inline-size write and this resizer's
   *  own `aria-valuenow` exactly as given. */
  private get effectiveRailWidthPx(): number {
    if (this.railWidth != null) {
      return finiteRange(
        this.railWidthInPixels ?? Number.NaN,
        this.safeMinRailWidthPx,
        this.safeMinRailWidthPx,
        this.safeMaxRailWidthPx,
      );
    }
    // An unlaid-out rail (a hidden ancestor) measures 0; the resizer's value stays within its range.
    return finiteRange(
      this.baseEl?.offsetWidth || 240,
      this.safeMinRailWidthPx,
      this.safeMinRailWidthPx,
      this.safeMaxRailWidthPx,
    );
  }

  private resizeValueText(widthPx: number): string {
    return this.localize('resizeValuePixels', undefined, {
      value: getNumberFormat(this.effectiveLocale).format(Math.round(widthPx)),
    });
  }

  private get storageFullKey(): string | undefined {
    return this.storageKey ? `lr-app-rail:${this.storageKey}` : undefined;
  }

  private get persistFields(): Set<LyraAppRailPersistField> {
    const persist = typeof this.persist === 'string' ? this.persist : '';
    return new Set(
      persist
        .split(/\s+/)
        .filter((field): field is LyraAppRailPersistField =>
          APP_RAIL_PERSIST_FIELDS.has(field as LyraAppRailPersistField),
        ),
    );
  }

  /** Restore the selected persisted fields. Runs once, before the first render, and never
   *  overwrites a field the consumer already assigned before this point -- a controlled
   *  `.open=${false}`/`.railWidth=${240}` binding stays authoritative over stale `localStorage`
   *  state instead of being silently clobbered by it, with no `lr-toggle` (or equivalent) firing
   *  for a change the consumer never asked for. Effective `mode` remains breakpoint-derived; only
   *  the optional non-mobile `preferredMode` input is restorable.
   *
   *  The per-field guard is `isPersistedPropertyExplicitlySet()`, which reports whether the
   *  property's setter ever ran. The `changed.has(...)` check it replaces could not answer that
   *  for `open`: Lit enters a property carrying a declared default into the very first
   *  `changedProperties` batch on its own, so the guard was true on every mount and the restore
   *  never ran at all.
   *
   *  Reports which fields this pass actually wrote (never which ones storage merely held), so
   *  `willUpdate()` can post-process exactly those: fold a restored `preferredMode` into the
   *  first render's effective mode, and drop a restored `open` the settled mode cannot support. */
  private loadPersisted(): LyraAppRailRestoredFields {
    const restored: LyraAppRailRestoredFields = { open: false, preferredMode: false };
    const parsed = readPersistedState(
      this.storageFullKey,
      (v): v is { open?: unknown; railWidthPx?: unknown; preferredMode?: unknown;
      } =>
        typeof v === 'object' && v !== null,
      this,
    );
    if (!parsed) return restored;
    const fields = this.persistFields;
    if (
      fields.has('open') &&
      !isPersistedPropertyExplicitlySet(this, 'open') &&
      typeof parsed.open === 'boolean'
    ) {
      this.open = parsed.open;
      restored.open = true;
    }
    if (
      fields.has('width') &&
      !isPersistedPropertyExplicitlySet(this, 'railWidth') &&
      typeof parsed.railWidthPx === 'number' &&
      Number.isFinite(parsed.railWidthPx)
    ) {
      // The stored field keeps its pixel name, so state written by earlier releases restores.
      this.railWidth = parsed.railWidthPx;
    }
    if (
      fields.has('preferred-mode') &&
      !isPersistedPropertyExplicitlySet(this, 'preferredMode') &&
      (parsed.preferredMode === 'full' || parsed.preferredMode === 'icon-only')
    ) {
      this.preferredMode = parsed.preferredMode;
      restored.preferredMode = true;
    }
    return restored;
  }

  private persistState(): void {
    const fields = this.persistFields;
    if (fields.size === 0) return;
    const state: {
      open?: boolean;
      railWidthPx?: number;
      preferredMode?: LyraAppRailPreferredMode | null;
    } = {};
    if (fields.has('open')) state.open = this.open;
    if (fields.has('width')) state.railWidthPx = this.railWidthInPixels;
    if (fields.has('preferred-mode')) state.preferredMode = this.preferredMode ?? null;
    writePersistedState(this.storageFullKey, state, this);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.deferRailEvents = true;
    try {
      this.reconcileBeforeRender(changed);
    } finally {
      this.deferRailEvents = false;
    }
  }

  /** Emits now, or queues the event until after the render when willUpdate() is running. */
  private emitRailEvent(emit: () => void): void {
    if (!this.deferRailEvents) {
      emit();
      return;
    }
    this.deferredRailEvents.push(emit);
    this.scheduleAfterUpdate(() => {
      const due = this.deferredRailEvents;
      this.deferredRailEvents = [];
      for (const run of due) run();
    }, 'rail-deferred-events');
  }

  private reconcileBeforeRender(changed: PropertyValues): void {
    if (
      (changed.has('resizable') || changed.has('mode')) &&
      (!this.resizable || this._mode !== 'full')
    ) {
      this.endResizerGesture();
    }
    if (!this.hasUpdated) {
      const restored = this.loadPersisted();
      if (restored.preferredMode && !this.forced) {
        // Fold the restored preference into the first render directly (bypassing
        // setEffectiveMode()) rather than emitting lr-mode-change from inside willUpdate(): the
        // event fires synchronously, before this same update's render/attribute-reflection has
        // run, so a listener would observe a "mode changed to X" notification while `[mode]` and
        // the rendered [part="base"/"panel"] still show the pre-restore default. The restoration
        // is still observable -- a consumer syncing app chrome to the rail's mode does need to
        // learn about it -- so a single settled event is queued here and emitted from updated(),
        // once the first render (and its attribute reflection) has actually landed. This
        // overwrites -- with the correct final mode -- any announcement `connectedCallback()`'s own
        // pre-restore breakpoint computation already queued (see `pendingInitialModeAnnouncement`'s
        // doc), so a listener never observes that discarded pre-restore value. No event is queued
        // at all when the restored mode happens to equal whatever `_mode` already settled to
        // (whether that is the constructor default or the pre-restore breakpoint match): nothing
        // observable changed either way.
        const restoredMode = computeAppRailMode(
          this.iconOnlyMatches,
          this.mobileMatches,
          this.modePreference,
        );
        if (restoredMode !== this._mode) {
          this._mode = restoredMode;
          this.pendingInitialModeAnnouncement = restoredMode;
        }
      }
      // `open` is meaningful only while the effective mode is 'mobile' -- the same invariant
      // `setEffectiveMode()` enforces for every later mode change, which cannot cover this one.
      // `connectedCallback()` -> `setupMediaQueries()` settles the breakpoint-derived mode BEFORE
      // this restore runs, and `setEffectiveMode()` early-returns on an unchanged mode, so it
      // never re-fires to fix up a value written after it: a desktop mount that stays desktop
      // would keep a stored `open: true`, reflect `[open]`, and then spring a focus-trapping,
      // scroll-locking modal on the user with no user action at all the first time the viewport
      // narrowed past `mobile-breakpoint` (where the mode-change path skips its own force-close,
      // because the mode it is entering IS 'mobile'). Dropped silently, and only for a value this
      // restore itself wrote: no `lr-toggle` announced the restore, so none announces undoing it,
      // and a consumer's own declared `open` -- an explicit initial state for the overlay rather
      // than stale cross-session storage -- stays authoritative exactly as before.
      if (restored.open && this.open && this._mode !== 'mobile') this.open = false;
    }
    // Compared against the queries actually registered, so a breakpoint written after connect but
    // before the first render (connectedCallback registered the previous one) is not dropped.
    if (this.releaseMediaQueries && this.registeredBreakpoints !== this.breakpointQueries) {
      this.teardownMediaQueries();
      this.setupMediaQueries();
    }
    if (changed.has('autoHide') && !this.forced && (this.hasUpdated || this.autoHide)) {
      // Silent before the first render, like the breakpoint-derived mount mode: the first
      // `updated()` announces whatever the restore below settles on.
      this.applyComputedMode(this.hasUpdated ? undefined : { silent: true });
    }
    if (changed.has('preferredMode') && !this.forced) {
      // Silent before the first render, which announces the settled mode once.
      this.applyComputedMode(this.hasUpdated ? undefined : { silent: true });
    }
    if (changed.has('autoHide') && !this.autoHide) this.resetPeek();
    if (this.peekAfterUnpin) {
      this.peekAfterUnpin = false;
      if (changed.has('preferredMode')) this.setPeeking(true);
    }
    if (changed.has('open') || changed.has('mode')) {
      const next = this._mode === 'mobile' && this.open;
      if (next !== this.overlayActive) {
        if (this.hasUpdated && this._mode === 'mobile' && !prefersReducedMotion(this)) {
          this.baseEl?.toggleAttribute('data-sliding', true);
        }
        this.overlayActive = next;
        // Before activate/deactivate -- see placeToggle()'s own doc for why this ordering is load
        // bearing on close (it must land before this same pass's render marks the toggle's old
        // panel parent inert).
        this.placeToggle(next);
        if (next) {
          this.justOpened = true;
          this.activateMobileOverlay();
        } else {
          this.deactivateMobileOverlay(this._mode === 'mobile');
        }
      }
    }
    if (this.hasUpdated) this.repairHiddenFocus(changed);
  }

  /** Moves focus out of a part this render is about to hide or remove: the content-only body,
   *  hidden in the resting strip, and the pin control, removed once a peek ends. Done before the
   *  render, so focus never falls to the document and its focusout does not read as leaving the
   *  rail (which would forget an Escape dismissal and let the next focus reopen the peek). */
  private repairHiddenFocus(changed: PropertyValues): void {
    const root = this.renderRoot;
    const strip = this._mode === 'icon-only' && !this._peeking;
    if (this.contentOnly && strip && (changed.has('mode') || changed.has('_peeking') || changed.has('contentOnly'))) {
      const nav = root.querySelector('[part="nav"]');
      if (nav) {
        repairComposedFocus(nav, () => [root.querySelector<HTMLElement>('[part="collapse-toggle"]'), this.baseEl]);
      }
    }
    const pin = root.querySelector('[part="pin-button"]');
    const keepsPin = this.autoHide && this._mode !== 'mobile' && (this._peeking || this._mode === 'full');
    if (pin && !keepsPin) repairComposedFocus(pin, () => this.baseEl);
  }

  // Runs after render (not willUpdate) so [part="panel"] and its slotted
  // content have already landed in the DOM before the focus call below can
  // rely on them -- mirrors lr-dialog's/lr-widget's identical ordering
  // rationale.
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('hotkey')) this.syncHotkey();
    if (this.overlayActive) {
      this.overlayHandle?.resume();
      this.modalSurface.show();
    }
    if (changed.has('topLayer')) {
      for (const item of this.querySelectorAll<HTMLElement & { syncRailTopLayer?: () => void }>(
        tag('app-rail-item'),
      )) {
        item.syncRailTopLayer?.();
      }
    }
    // `mode` has no Lit-managed accessor (see its getter doc), so its attribute reflection is
    // manual -- gated on `_lastReflectedMode` (not `changed.has('mode')`, since `mode` is never a
    // real reactive property `changed` could name) so a same-value update pass doesn't rewrite an
    // unchanged attribute. `_lastReflectedMode` starts `undefined`, which never equals a real
    // `LyraAppRailMode`, so the very first update still reflects `_mode`'s constructor-default
    // value even though `setEffectiveMode()` never "changes" from that default.
    if (this._lastReflectedMode !== this._mode) {
      this._lastReflectedMode = this._mode;
      this.setAttribute('mode', this._mode);
    }
    // Flushes whatever `pendingInitialModeAnnouncement` queued for this mount -- the
    // breakpoint-derived mode `connectedCallback()` computed silently, a persisted `preferredMode`
    // that overwrote it in willUpdate() above, or nothing at all -- now that this update's render
    // and attribute reflection have both landed, so the announced mode is settled and matches what
    // a listener can already observe in the DOM. Cleared unconditionally so it can only ever fire
    // once, on the very first update.
    if (this.pendingInitialModeAnnouncement !== undefined) {
      const mode = this.pendingInitialModeAnnouncement;
      this.pendingInitialModeAnnouncement = undefined;
      this.emit('lr-mode-change', { mode });
    }
    // Slot changes and reconnects sync on their own; an update re-syncs only when the
    // presentation the items mirror changed.
    if (this.itemsPresentation !== `${this._mode}:${this._peeking}`) this.syncSlottedItems();
    // Idempotent catch-up: the proactive willUpdate() call above no-ops before this component's
    // very first render (its @query refs aren't resolvable yet), which matters for a rail that
    // mounts directly into an already-open mobile overlay (an initial `open` attribute plus an
    // already-matching mobile breakpoint) -- this is what actually reparents the toggle in that
    // case.
    this.placeToggle(this.overlayActive);
    // After the render that owns [part="panel"]'s identity, so the lease projects the element the
    // trigger really controls rather than the previous pass's [part="base"].
    this.syncExternalTriggerA11y();
    this.syncBuiltInKeyShortcuts();
    if (this.baseEl?.hasAttribute('data-sliding') && (this._mode !== 'mobile' || !this.baseEl.getAnimations().some(animation =>
      'transitionProperty' in animation && animation.transitionProperty === 'transform'))) {
      this.baseEl.removeAttribute('data-sliding');
    }
    const inlineFocusRepair = this.inlineFocusRepair;
    this.inlineFocusRepair = undefined;
    if (inlineFocusRepair && this.baseEl && !composedContains(this.baseEl, deepActiveElement(this.ownerDocument))) {
      applyComposedFocusRepair(inlineFocusRepair, this.baseEl);
    }
    if (this.justOpened) {
      this.justOpened = false;
      this.overlayHandle?.focusInitial();
    }
    // Persist whenever the persistable state changes, but never on the initial update -- that pass
    // is where loadPersisted() set these values, and Lit has already flipped `hasUpdated` to true
    // by the time `updated` runs, so a dedicated flag is needed to skip it.
    if (
      this.persistReady &&
      (changed.has('open') ||
        (changed.has('railWidth') && !this.dragging) ||
        changed.has('preferredMode') ||
        changed.has('persist'))
    ) {
      this.persistState();
    }
    this.persistReady = true;
    if (this.baseEl) {
      if (this.resizable && this.railWidth != null && this._mode === 'full') {
        this.baseEl.style.setProperty('inline-size', `${this.effectiveRailWidthPx}px`);
      } else {
        this.baseEl.style.removeProperty('inline-size');
      }
      // A peeking rail expands to the same explicit width a docked one would take, so its overlay
      // and the footprint-preserving margin (see the stylesheet) agree on it.
      if (this._peeking && this.resizable && this.railWidth != null) {
        this.baseEl.style.setProperty('--_lr-app-rail-peek-width', `${this.effectiveRailWidthPx}px`);
      } else {
        this.baseEl.style.removeProperty('--_lr-app-rail-peek-width');
      }
    }
    this.footprint.sync(this.publishFootprint, this._mode === 'mobile');
    this.observeResizerPosition();
    const resizerDirection = this.effectiveDirection;
    if (!this.resizerPositionObserver.active || changed.has('railWidth') || changed.has('frame') ||
        changed.has('mode') || changed.has('resizable') || changed.has('dir') ||
        changed.has('placement') || resizerDirection !== this.lastResizerDirection) this.syncResizerPosition();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.hotkeyPlatform = undefined;
    this.syncHotkey();
    // `forceMode`'s own setter applies synchronously (see its doc) -- including for an initial
    // `force-mode` attribute, whose attributeChangedCallback reaction runs during upgrade, before
    // connectedCallback -- so `forced`/`_mode` are already correct by the time setupMediaQueries()
    // below decides whether `forced` should suppress its breakpoint read. No explicit sync needed
    // here, unlike the mode-getter's other, purely-computed state.
    this.setupMediaQueries();
    // A reconnect (e.g. a drag-and-drop reparent keeping this same element
    // instance) fires disconnectedCallback then connectedCallback
    // synchronously with no update in between, so willUpdate never reruns to
    // notice the overlay is still active -- restore its shared registration
    // and scroll lock.
    // The shared reconnect re-resolves the native modal carrier for the new position, renders it,
    // and presents the surface once that update lands; a superseded reconnect never presents.
    this.modalSurface.reconnect({
      isOpen: () => this._mode === 'mobile' && this.open,
      overlay: () => this.overlayHandle,
      activate: () => this.activateMobileOverlay(),
    });
    if (this.hasUpdated) {
      queueMicrotask(() => {
        if (!this.isConnected) return;
        this.syncSlottedItems();
        this.footprint.sync(this.publishFootprint, this._mode === 'mobile');
        this.observeResizerPosition();
        this.syncResizerPosition();
        // disconnectedCallback() hands the trigger lease back (see releaseExternalTriggerA11y),
        // and only `updated()` ever re-acquires it -- but a reconnect that lands on the SAME mode
        // schedules no update at all (`setEffectiveMode()` early-returns on an unchanged mode),
        // so without this the consumer's own hamburger button would permanently lose
        // `aria-expanded`/`aria-controls` after a reparent.
        this.syncExternalTriggerA11y();
      });
    }
  }

  override disconnectedCallback(): void {
    // A vetoed built-in toggle click already cleared this; a click whose update never ran has not.
    this.explicitTrigger = undefined;
    this.deferredRailEvents.length = 0;
    this.inlineFocusRepair = undefined;
    this.overlayReturnTarget = null;
    this.overlayOpener = null;
    this.footprint.disconnect();
    this.resetPeek({ silent: true });
    this.disconnectResizerPosition();
    this.modalSurface.disconnect();
    this.unbindHotkey();
    this.baseEl?.removeAttribute('data-sliding');
    cancelDeferredFocusReturn(this);
    super.disconnectedCallback();
    this.restoreFallbackTabIndex?.();
    this.teardownMediaQueries();
    this.overlayHandle?.suspend();
    this.endResizerGesture();
    // The lease writes onto a consumer-owned element outside this shadow root, so it has to be
    // handed back here: a disconnected rail that left `aria-expanded` behind would announce a
    // disclosure nothing can open, and Lit's own teardown never reaches an element it does not own.
    this.releaseExternalTriggerA11y();
  }

  override adoptedCallback(): void {
    this.explicitTrigger = undefined;
    this.deferredRailEvents.length = 0;
    this.inlineFocusRepair = undefined;
    this.overlayReturnTarget = null;
    this.overlayOpener = null;
    this.footprint.disconnect();
    this.resetPeek({ silent: true });
    this.disconnectResizerPosition();
    this.modalSurface.disconnect();
    this.unbindHotkey();
    this.hotkeyPlatform = undefined;
    this.baseEl?.removeAttribute('data-sliding');
    cancelDeferredFocusReturn(this);
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.restoreFallbackTabIndex?.();
    this.teardownMediaQueries();
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = undefined;
    this.endResizerGesture();
    this.releaseExternalTriggerA11y();
  }

  /** Resolves the settable external open trigger -- a direct `trigger` reference, or the element
   *  `for` idrefs, in that order. `null` when neither is set or `for` doesn't resolve to a real
   *  element, in which case `activateMobileOverlay()`'s own fallback (whatever held focus when
   *  the overlay opened -- e.g. the built-in toggle after its own click) continues to apply. */
  private resolveExternalTrigger(): HTMLElement | null {
    if (this.trigger) return this.trigger;
    if (!this.for) return null;
    const root = this.getRootNode() as Document | ShadowRoot;
    const found = root.getElementById?.(this.for);
    return isHtmlElement(found) ? found : null;
  }

  /** Resolves `focusFallback` when the deferred return reaches it: the element itself, or the one
   *  its id names in this element's own root. `null` when unset or when it does not name an
   *  element of this rail's own document. */
  private resolveFocusFallback(): HTMLElement | null {
    const value = this.focusFallback;
    if (!value) return null;
    const target =
      typeof value === 'string'
        ? ((this.getRootNode() as Document | ShadowRoot).getElementById?.(value) ?? null)
        : value;
    return isHtmlElement(target) && target.ownerDocument === this.ownerDocument ? target : null;
  }

  private activateMobileOverlay(): void {
    this.modalSurface.prepare();
    const explicitTrigger = this.explicitTrigger;
    this.explicitTrigger = undefined;
    // A plain `undefined` (both `explicitTrigger` and the external `trigger`/`for` association
    // unset) is passed through as-is, not wrapped in a resolver -- `activateOverlayStack()` reads
    // an `undefined` `restoreFocusTo` as "capture whatever holds focus right now" (see
    // internal/overlay-stack.ts), the fallback this component relied on before either property
    // existed. The external association is resolved again at close (see deactivateMobileOverlay()),
    // so reassigning `trigger`/`for` while the overlay is open retargets the return, as documented.
    const restoreFocusTo = explicitTrigger ?? this.resolveExternalTrigger() ?? undefined;
    this.overlayReturnIsExplicit = explicitTrigger !== undefined;
    const active = deepActiveElement(this.ownerDocument);
    this.overlayOpener =
      active && typeof (active as HTMLElement).focus === 'function' && !composedContains(this, active)
        ? (active as HTMLElement)
        : null;
    this.overlayReturnTarget = restoreFocusTo ?? this.overlayOpener;
    this.overlayHandle = activateOverlay({
      host: this,
      panel: () => this.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null,
      onEscape: () => this.setOpen(false),
      onBackdrop: () => this.setOpen(false),
      restoreFocusTo,
      // Mirrors <lr-dialog>'s own preferredInitialFocus: the toggle now lives inside the panel
      // (see placeToggle()) as its first, and so first-focusable, child -- without this, opening
      // would move focus to the close control instead of the rail's actual nav content. Falls
      // through to the panel itself, never the toggle, when nothing else is focusable, matching
      // this component's behavior from before the toggle was ever reparented.
      preferredInitialFocus: () => {
        const panel = this.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null;
        if (!panel) return null;
        const toggle = this.toggleEl;
        const stops = collectFocusableElements(panel).filter((stop) => stop !== toggle);
        return stops[0] ?? panel;
      },
      lockScroll: true,
      suspendWhenUnrendered: true,
      deferredReturn: this.deferredReturnPass,
    });
  }

  private deactivateMobileOverlay(restoreFocus = true): void {
    this.modalSurface.hide();
    this.nativeModal.prepare(false);
    const handle = this.overlayHandle;
    this.overlayHandle = undefined;
    if (handle && restoreFocus && !this.overlayReturnIsExplicit) {
      // `trigger`/`for` may have been reassigned while the overlay was open; the association as it
      // stands now wins. When it no longer resolves, the target resolved at open still applies.
      const external = this.resolveExternalTrigger();
      if (external && external !== this.overlayReturnTarget) {
        this.overlayReturnTarget = external;
        handle.updateRestoreFocusTo(external);
      }
    }
    // The synchronous attempt keeps the established timing whenever the return target can already
    // take focus; the deferred pass below covers a target the host only re-shows afterward.
    handle?.deactivate({ restoreFocus });
  }

  /** Finishes the close's focus return once the close has been published and the host has had a
   *  chance to react to it. A host commonly hides its own menu button while the overlay is open and
   *  re-shows it from its own render in response to `lr-toggle`; the synchronous return inside this
   *  update runs before that render, while the button is still `visibility: hidden`, so `focus()`
   *  silently no-ops and focus falls to `<body>`. This pass waits for this update to complete and
   *  then one animation frame, so a host render scheduled from the `lr-toggle` listener -- whether a
   *  microtask, a task or a frame callback registered during that event -- has already landed.
   *
   *  It only acts while focus is still inside this rail (its now-hidden panel) or has fallen to
   *  `<body>`: focus the user or host deliberately moved elsewhere in the meantime is never taken
   *  back. It then focuses the first candidate that can actually hold focus -- the return target
   *  (built-in toggle click, external `trigger`/`for`, or the element focused when the overlay
   *  opened), then the element focused when the overlay opened (none when focus was on `<body>`),
   *  then the built-in `[part="toggle"]` (unavailable under `withoutToggle`), then the rail host,
   *  then `focusFallback` when set; when none of them can take focus (the host hidden, or inert --
   *  under an inert ancestor or behind a stacked modal), focus is left where it is. The pass runs
   *  whether or not `trigger`/`for` is set -- only the trigger candidate
   *  depends on that association. A reopen, another close, or a disconnect before the frame
   *  arrives abandons the pass. */
  private readonly deferredReturnPass = (): DeferredFocusReturnPass => {
    const candidates = [this.overlayReturnTarget, this.overlayOpener];
    return {
      candidates: () => [...candidates, this.toggleEl],
      isCurrent: () => !this.overlayActive,
      fallback: () => {
        if (!this.focusHostFallback()) focusFirstAvailable([this.resolveFocusFallback()]);
      },
    };
  };

  /** Focuses this rail's host as the deferred return's last built-in target, giving it a temporary
   *  `tabindex="-1"` when it has no authored one. Returns whether focus landed on the host; when it
   *  did not, that temporary tabindex is handed back immediately. */
  private focusHostFallback(): boolean {
    if (!this.hasAttribute('tabindex')) {
      this.setAttribute('tabindex', '-1');
      // A window or tab losing system focus also fires blur at the focused element, yet the host
      // stays the document's focused element. Removing the attribute then would make the engine
      // blur the no-longer-focusable host, so focus would come back to `<body>`. Only focus that
      // really moved off the host hands the attribute back; disconnect always does. The window
      // regaining focus re-checks too, because engines fire no blur at the old element for a
      // focus move made while the window lacks system focus.
      const view = this.ownerDocument.defaultView;
      const onFocusChange = (): void => {
        if (deepActiveElement(this.ownerDocument) === this) return;
        restore();
      };
      const restore = (): void => {
        this.removeEventListener('blur', onFocusChange);
        view?.removeEventListener('focus', onFocusChange);
        if (this.getAttribute('tabindex') === '-1') this.removeAttribute('tabindex');
        this.restoreFallbackTabIndex = undefined;
      };
      this.restoreFallbackTabIndex = restore;
      this.addEventListener('blur', onFocusChange);
      view?.addEventListener('focus', onFocusChange);
    }
    if (focusFirstAvailable(this)) return true;
    this.restoreFallbackTabIndex?.();
    return false;
  }

  /** Reparents the (never destroyed/recreated) toggle button between its two valid DOM positions:
   *  the first child of `[part="panel"]` while the mobile overlay is open, so the shared focus
   *  trap and `aria-modal` subtree (both scoped to the panel alone) actually reach it, or a
   *  sibling immediately ahead of `[part="base"]`/`[part="panel"]` -- its resting position --
   *  otherwise. Called BEFORE `activateMobileOverlay()`/`deactivateMobileOverlay()` from
   *  `willUpdate()` so the move (in either direction) always lands before that same pass's render
   *  applies `[part="panel"]`'s `inert` attribute: moving the focused toggle out first, ahead of
   *  `inert` landing on its old parent, is what lets `deactivateMobileOverlay()`'s focus-return
   *  land and stick instead of the browser force-blurring it a moment later for having become a
   *  descendant of a newly-inert ancestor. Also called from `updated()` as an idempotent
   *  post-render catch-up, since this component's own `@query` refs are not yet resolvable before
   *  the very first render -- needed for a rail that mounts directly into an already-open mobile
   *  overlay. Each branch checks the toggle's current position and skips the DOM write entirely
   *  when it is already where it belongs -- NOT merely as an optimization: `Node.insertBefore()`
   *  unconditionally removes the node from its current parent before re-inserting it, even when
   *  the requested position is exactly where the node already is, and removing the currently
   *  *focused* element -- even for a single synchronous remove-then-reinsert with no yield to the
   *  browser -- silently drops focus. `updated()`'s post-render catch-up call runs immediately
   *  after `deactivateMobileOverlay()`'s own focus-return inside the same `willUpdate()`/render
   *  pass, so an unconditional `insertBefore()` there would re-blur the toggle right after focus
   *  had just been restored to it. Observed for real: before this guard, "returns focus to the
   *  toggle button after closing" failed only once `placeToggle()`'s close-direction move itself
   *  started working (see the `parentNode`/`parentElement` note above) -- while that move was
   *  silently a no-op, this redundant call was too, which is why the loss went unnoticed. */
  private placeToggle(insidePanel: boolean): void {
    const toggle = this.toggleEl;
    const panel = this.baseEl;
    if (!toggle || !panel) return;
    if (insidePanel) {
      if (panel.firstChild !== toggle) panel.insertBefore(toggle, panel.firstChild);
      return;
    }
    // `parentNode`, not `parentElement`: [part="base"]/[part="panel"] is a direct child of this
    // component's shadow root in the render template below, and `Node.parentElement` returns
    // `null` (not the root) whenever a node's parent isn't itself an Element -- a ShadowRoot is a
    // DocumentFragment, not an Element, so `panel.parentElement` was always `null` here and the
    // `?.` silently skipped this insertBefore on every close, leaving the toggle stranded inside
    // the panel. `parentNode` resolves to the ShadowRoot itself, which implements `insertBefore`
    // the same as any other `Node`.
    if (toggle.nextSibling !== panel) panel.parentNode?.insertBefore(toggle, panel);
  }

  private setupMediaQueries(): void {
    if (!this.isConnected) return;
    const view = this.ownerDocument.defaultView;
    if (!view?.matchMedia) return;
    const iconOnlyQuery = view.matchMedia(`(max-width: ${this.iconOnlyBreakpoint})`);
    const mobileQuery = view.matchMedia(`(max-width: ${this.mobileBreakpoint})`);
    this.registeredBreakpoints = this.breakpointQueries;
    const guard = (handle: (event: MediaQueryListEvent) => void) => (event: MediaQueryListEvent) => {
      if (this.releaseMediaQueries === release && this.isConnected && this.ownerDocument.defaultView === view) handle(event);
    };
    const iconOnlyListener = guard(this.onIconOnlyChange);
    const mobileListener = guard(this.onMobileChange);
    const release = () => {
      iconOnlyQuery.removeEventListener('change', iconOnlyListener);
      mobileQuery.removeEventListener('change', mobileListener);
    };
    this.releaseMediaQueries = release;
    iconOnlyQuery.addEventListener('change', iconOnlyListener);
    mobileQuery.addEventListener('change', mobileListener);
    this.iconOnlyMatches = iconOnlyQuery.matches;
    this.mobileMatches = mobileQuery.matches;
    // The very first call here runs synchronously from connectedCallback(), before this same
    // mount's willUpdate() has had a chance to restore a persisted `preferredMode` (see
    // `pendingInitialModeAnnouncement`'s doc) -- compute the mode silently and let that first
    // update cycle reconcile and announce whatever the settled result turns out to be. A
    // reconnect and a live breakpoint-attribute change both always run with `hasUpdated` already
    // true, so they keep today's immediate, synchronous announcement unchanged.
    this.applyComputedMode(this.hasUpdated ? undefined : { silent: true });
  }

  private teardownMediaQueries(): void {
    const release = this.releaseMediaQueries;
    this.releaseMediaQueries = undefined;
    this.registeredBreakpoints = undefined;
    release?.();
  }

  /** The breakpoint pair the live `matchMedia` listeners were registered for. */
  private registeredBreakpoints?: string;

  private get breakpointQueries(): string {
    return `${this.iconOnlyBreakpoint}\n${this.mobileBreakpoint}`;
  }

  // Split into two single-query listeners (rather than one shared handler
  // reading both live MediaQueryLists) specifically so a test can invoke
  // either directly with a fabricated { matches } event -- exercising the
  // full breakpoint-response wiring without needing to actually resize the
  // browser window a test runs in.
  private onIconOnlyChange = (e: MediaQueryListEvent): void => {
    this.iconOnlyMatches = e.matches;
    this.applyComputedMode();
  };
  private onMobileChange = (e: MediaQueryListEvent): void => {
    this.mobileMatches = e.matches;
    this.applyComputedMode();
  };

  private applyComputedMode(options?: { silent?: boolean }): void {
    this.setEffectiveMode(
      computeAppRailMode(this.iconOnlyMatches, this.mobileMatches,
        this.forced ? (this._forceMode as LyraAppRailPreferredMode) : this.modePreference),
      options,
    );
  }

  private setEffectiveMode(next: LyraAppRailMode, options?: { silent?: boolean }): void {
    if (this._mode === next) return;
    const old = this._mode;
    const resizer = this.renderRoot?.querySelector<HTMLElement>('[part="resizer"]');
    const active = deepActiveElement(this.ownerDocument);
    if (
      (old === 'full' && next === 'icon-only' && resizer && composedContains(resizer, active)) ||
      (old === 'mobile' && next !== 'mobile' && this.open && composedContains(this, active))
    ) {
      this.inlineFocusRepair = captureComposedFocusRepair(this, this.baseEl ?? this) ?? undefined;
    }
    if (next !== 'mobile') this.baseEl?.removeAttribute('data-sliding');
    this._mode = next;
    if (next !== 'icon-only') {
      // Only the strip peeks: a docked (pinned) or mobile rail has nothing to expand.
      this.clearPeekOpen();
      this.clearPeekClose();
      this.setPeeking(false);
    }
    if (this.baseEl) {
      if (!(this.resizable && this.railWidth != null && next === 'full')) {
        this.baseEl.style.removeProperty('inline-size');
      }
    }
    this.requestUpdate('mode', old);
    // `silent` is set only by setupMediaQueries()'s very first, pre-render call (see
    // `pendingInitialModeAnnouncement`'s doc) -- queue instead of emitting immediately so a
    // same-mount persisted-`preferredMode` restore in willUpdate() gets the chance to overwrite
    // this with the correct final mode before a listener ever observes either value.
    if (options?.silent) {
      this.pendingInitialModeAnnouncement = next;
    } else {
      this.emitRailEvent(() => this.emit('lr-mode-change', { mode: next }));
    }
    // 'open' is only meaningful in 'mobile' mode -- leaving it while open
    // closes the overlay as a side effect (through setOpen, so it still
    // emits lr-toggle and releases the scroll lock/focus trap normally)
    // rather than leaving a now-invisible overlay primed to reappear the
    // next time mode returns to 'mobile'. Forced: this is a consistency
    // fix-up, not a user dismissal, so a host can't veto it via lr-toggle.
    if (next !== 'mobile' && this.open) this.setOpen(false, { force: true });
  }

  private readonly openWriteGuard = new VetoWriteGuard();
  private readonly widthWriteGuard = new VetoWriteGuard();

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    // Persisted setters request an update on every assignment, including a write of the held value.
    if (args[0] === 'open') markVetoGuardWrite(this.openWriteGuard);
    if (args[0] === 'railWidth') markVetoGuardWrite(this.widthWriteGuard);
    super.requestUpdate(...args);
  }

  private setOpen(next: boolean, options?: { force?: boolean }): void {
    if (this.open === next) return;
    // A breakpoint/forced mode change leaving 'mobile' while open is a consistency fix-up, not a
    // user dismissal -- it must apply unconditionally, or `open` could get stuck `true` while
    // `mode` is no longer `'mobile'` (where `open` is documented as meaningless).
    if (options?.force) {
      this.open = next;
      this.emitRailEvent(() => this.emit('lr-toggle', { expanded: next }));
      return;
    }
    const mode = this._mode;
    requestThenCommit({
      guard: this.openWriteGuard,
      requestDetail: { expanded: next },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-toggle-request', detail, init),
      commit: () => {
        if (!this.isConnected || this._mode !== mode) return;
        this.open = next;
        this.emit('lr-toggle', { expanded: next });
      },
    });
  }

  private onToggleClick = (e: MouseEvent): void => {
    if (!this.open) this.explicitTrigger = e.currentTarget as HTMLElement;
    this.setOpen(!this.open);
    // A vetoed or listener-resolved open leaves no overlay to consume the click's return target;
    // a later open from an external trigger must not return focus here.
    if (!this.open) this.explicitTrigger = undefined;
  };

  private onBackdropClick = (): void => {
    this.overlayHandle?.dismissBackdrop();
  };
  /**
   * Flips the rail between its `'full'` and `'icon-only'` presentations by writing
   * `preferredMode` -- the same action `[part="collapse-toggle"]` performs, exposed for a consumer
   * that renders its own collapse control (in app chrome, a command palette, a keyboard shortcut)
   * instead of, or alongside, opting into `collapsible`.
   *
   * Writes `preferredMode`, never `forceMode`: the collapse is a *preference* on the
   * full/icon-only axis, so the `mobile-breakpoint` keeps being tracked automatically and a
   * genuinely too-narrow viewport still wins. It therefore persists exactly like any other
   * `preferredMode` write -- whenever `storage-key` is set and `persist` includes
   * `preferred-mode` -- and announces itself through the existing `lr-mode-change` event.
   *
   * A no-op while `mode` is `'mobile'`: there is no inline rail to collapse, and flipping the
   * preference from there would silently arm a presentation the user never chose for whenever the
   * viewport widened again. While `forceMode` pins the mode the preference is still recorded, and
   * alternates from the recorded preference and takes effect once the pin is released.
   */
  toggleCollapse(): void {
    if (this._mode === 'mobile') return;
    this.preferredMode = (this.preferredMode ?? this._mode) === 'icon-only' ? 'full' : 'icon-only';
  }

  /** Opens/closes the mobile overlay or toggles the inline full/icon-only preference.
   * Does nothing while disconnected. A pinned mode records the preference for later use. */
  toggle(): void {
    if (!this.isConnected) return;
    if (this._mode === 'mobile') this.setOpen(!this.open);
    else this.toggleCollapse();
  }

  private unbindHotkey(): void {
    if (this.hotkeyWindow) {
      unregisterHotkeyOwner(this.hotkeyWindow, this);
      this.hotkeyWindow = undefined;
    }
  }

  private syncHotkey(): void {
    const view = this.isConnected && this.parsedHotkey && hasNonShiftModifier(this.parsedHotkey)
      ? this.ownerDocument.defaultView : null;
    if (this.hotkeyWindow === view) return;
    this.unbindHotkey();
    if (view) {
      this.hotkeyWindow = view;
      registerHotkeyOwner(view, this, this.acceptsHotkey, () => this.toggle());
    }
  }

  private hotkeyMemo?: { value: unknown; parsed: ReturnType<typeof parseHotkey> };
  private hotkeyPlatform?: { view: Window | null; mac: boolean };

  private get parsedHotkey(): ReturnType<typeof parseHotkey> {
    const value = this.hotkey;
    if (this.hotkeyMemo && this.hotkeyMemo.value === value) return this.hotkeyMemo.parsed;
    const parsed = parseHotkey(value);
    this.hotkeyMemo = { value, parsed };
    return parsed;
  }

  private get hotkeyIsMac(): boolean {
    const view = this.ownerDocument.defaultView;
    if (this.hotkeyPlatform && this.hotkeyPlatform.view === view) return this.hotkeyPlatform.mac;
    const mac = detectPlatform(view?.navigator) === 'mac';
    this.hotkeyPlatform = { view, mac };
    return mac;
  }

  private acceptsHotkey = (event: KeyboardEvent): boolean => {
    const parsed = this.parsedHotkey;
    return this.isConnected && !this.forced && parsed !== null && hasNonShiftModifier(parsed) &&
      matchesHotkey(parsed, event, this.hotkeyIsMac) &&
      !isEditableKeyEventTarget(event) && isAccessibilityVisible(this);
  };


  private get resolvedHotkeyShortcuts(): string | null {
    // A pinned rail ignores the chord (see acceptsHotkey), so it advertises none either.
    if (this.forced) return null;
    const parsed = this.parsedHotkey;
    return hotkeyAriaKeyShortcuts(parsed && hasNonShiftModifier(parsed) ? parsed : null,
      this.hotkeyIsMac);
  }

  private syncBuiltInKeyShortcuts(): void {
    const value = this.resolvedHotkeyShortcuts;
    for (const control of [
      this.toggleEl,
      this.renderRoot.querySelector('[part="collapse-toggle"]'),
      this.renderRoot.querySelector('[part="pin-button"]'),
    ]) {
      if (!control || control.getAttribute('aria-keyshortcuts') === value) continue;
      if (value === null) control.removeAttribute('aria-keyshortcuts');
      else control.setAttribute('aria-keyshortcuts', value);
    }
  }

  private onPanelTransition = (event: TransitionEvent): void => {
    if (event.target === event.currentTarget && event.propertyName === 'transform') this.baseEl?.removeAttribute('data-sliding');
  };

  private onCollapseToggleClick = (): void => {
    this.toggleCollapse();
  };

  /** Projects the disclosure state of the mobile overlay onto whatever external element
   *  `trigger`/`for` resolves to, through the shared ARIA-ownership lease `<lr-popover>` uses for
   *  the same job. An external trigger lives in the consumer's light DOM while `[part="panel"]`
   *  lives in this shadow root, so a plain `aria-controls` idref cannot connect them -- the lease
   *  falls back to the `ariaControlsElements` element-reference form, which crosses the boundary,
   *  and restores whatever the consumer had written itself once released.
   *
   *  Applied in mobile mode, or on desktop when triggerCollapses explicitly opts in. Without
   *  that option an inline rail publishes no external disclosure. Unlike focus return (resolved
   *  once, when the overlay opens), this tracks live: reassigning `trigger` moves the state to the
   *  new element and clears it from the old one on the next update. */
  private syncExternalTriggerA11y(): void {
    if (!this.isConnected) {
      this.releaseExternalTriggerA11y();
      return;
    }
    const mobile = this._mode === 'mobile';
    const trigger = mobile || this.triggerCollapses ? this.resolveExternalTrigger() : null;
    if (!trigger) {
      this.releaseExternalTriggerA11y();
      return;
    }
    const panel = this.baseEl;
    const contribution = {
      attributes: {
        'aria-expanded': (mobile ? this.open : this._mode === 'full') ? 'true' : 'false',
        'aria-keyshortcuts': this.resolvedHotkeyShortcuts,
      },
      controls: panel ? [panel] : [],
    };
    if (this.triggerAria) this.triggerAria.update(trigger, contribution);
    else this.triggerAria = acquireAriaOwnership(trigger, contribution);
  }

  private releaseExternalTriggerA11y(): void {
    this.triggerAria?.release();
    this.triggerAria = undefined;
  }

  // Closes the mobile overlay on a nav click, except on controls that are not navigation. A click
  // that lands on inert surrounding content -- a group heading's text, an `aria-disabled` control,
  // a disabled item's row -- before reaching any enabled link or button navigates nowhere either.
  private onNavItemClick = (event: Event): void => {
    if (!this.overlayActive) return;
    const modifiedClick = 'button' in event && isModifiedLinkClick(event as MouseEvent);
    const disabledItem = `${tag('app-rail-item')}[disabled]`;
    let activator = false;
    for (const node of event.composedPath()) {
      if (node === event.currentTarget) break;
      if (isElementNode(node)) {
        if (node.matches(NON_NAVIGATION_CLICK)) return;
        if (modifiedClick && node.localName === 'a' && node.hasAttribute('href')) return;
        if (!activator && node.matches(INERT_NAVIGATION_CLICK)) return;
        if (!activator && node.matches(disabledItem)) return;
        if (node.matches(NAVIGATION_ACTIVATOR)) activator = true;
      }
    }
    this.setOpen(false);
  };

  private onNavSlotChange = (): void => {
    this.syncSlottedItems();
  };

  private onResizerPointerDown = (e: PointerEvent): void => {
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      !this.resizable ||
      this._mode !== 'full' ||
      this.resizePointerId !== undefined
    ) return;
    const resizer = e.currentTarget as HTMLElement;
    if (!this.resizeController.start(e, resizer)) return;
    this.resizePointerId = e.pointerId;
    this.resizeStartX = e.clientX;
    this.resizeRtl = isRtl(this);
    this.resizeScaleX = layoutScale(this).x;
    this.resizeStartWidth = this.effectiveRailWidthPx;
    this.resizeGestureChanged = false;
    this.setDragging(true);
  };

  private onResizerPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.resizePointerId) return;
    if (!this.resizable || this._mode !== 'full' || isRtl(this) !== this.resizeRtl) {
      this.endResizerGesture();
      return;
    }
    // An end-placed rail's handle sits on its inline-start edge, so moving toward inline-start widens it.
    const delta = separatorDelta(this.resizeStartX, e, 'inline', this.resizeRtl !== this.placedAtEnd) / this.resizeScaleX;
    const next = Math.min(this.safeMaxRailWidthPx, Math.max(this.safeMinRailWidthPx, this.resizeStartWidth + delta));
    this.requestRailResize(next, false);
  };

  private onResizerPointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.resizePointerId) return;
    this.endResizerGesture(e.type === 'pointerup');
  };

  private endResizerGesture(commit = false): void {
    const pointerId = this.resizePointerId;
    const changed = this.resizeGestureChanged;
    const widthPx = this.effectiveRailWidthPx;
    this.resizePointerId = undefined;
    this.resizeGestureChanged = false;
    this.setDragging(false);
    if (pointerId !== undefined) this.resizeController.end(pointerId);
    if (commit && changed) {
      this.emit('lr-rail-resize', { widthPx });
      if (this.persistReady) this.persistState();
    }
  }

  /** Emits the cancelable proposal before committing, so a vetoed gesture never mutates width or
   *  triggers the existing post-commit resize notification. */
  private requestRailResize(next: number, commit = true): boolean {
    if (!this.resizable || this._mode !== 'full' || !this.isConnected) return false;
    if (next === this.effectiveRailWidthPx) return false;
    let applied = false;
    requestThenCommit({
      guard: this.widthWriteGuard,
      requestDetail: { widthPx: next },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-rail-resize-request', detail, init),
      commit: () => {
        if (!this.resizable || this._mode !== 'full' || !this.isConnected) return;
        this.railWidth = next;
        applied = true;
        if (commit) this.emit('lr-rail-resize', { widthPx: next });
        else this.resizeGestureChanged = true;
      },
    });
    if (!this.resizable || this._mode !== 'full' || !this.isConnected) this.endResizerGesture();
    return applied;
  }

  private onResizerKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    const rtl = this.effectiveDirection === 'rtl';
    const direction = separatorArrowDirection(e, 'inline', rtl !== this.placedAtEnd);
    const step = 8;
    const width = this.effectiveRailWidthPx;
    const next =
      direction === 1 ? Math.min(this.safeMaxRailWidthPx, width + step)
      : direction === -1 ? Math.max(this.safeMinRailWidthPx, width - step)
      : e.key === 'Home' ? this.safeMinRailWidthPx
      : e.key === 'End' ? this.safeMaxRailWidthPx
      : width;
    if (next === width) return;
    e.preventDefault();
    this.requestRailResize(next);
  };

  private readonly resizerPositionObserver = new OwnedResizeObserver(this, () => this.syncResizerPosition());
  private observedResizer?: HTMLElement;
  private lastResizerDirection?: 'ltr' | 'rtl';

  private observeResizerPosition(): void {
    const resizer = this.renderRoot.querySelector<HTMLElement>('[part="resizer"]');
    if (!this.isConnected || !resizer || !this.baseEl || this._mode !== 'full' || !this.resizable) {
      this.disconnectResizerPosition();
      return;
    }
    if (this.observedResizer === resizer) return;
    this.disconnectResizerPosition();
    // Width transitions can continue after a render, including on the separator hit target.
    for (const target of [this, this.baseEl, resizer]) {
      this.resizerPositionObserver.observe(target, { box: 'border-box' });
    }
    if (!this.resizerPositionObserver.active) return;
    this.observedResizer = resizer;
    this.syncResizerPosition();
  }

  private disconnectResizerPosition(): void {
    this.resizerPositionObserver.clear();
    this.observedResizer = undefined;
    this.lastResizerDirection = undefined;
  }

  private syncResizerPosition(): void {
    const resizer = this.renderRoot.querySelector<HTMLElement>('[part="resizer"]');
    if (!resizer || !this.baseEl || this._mode !== 'full' || !this.resizable) return;
    const hostRect = this.getBoundingClientRect();
    const baseRect = this.baseEl.getBoundingClientRect();
    const direction = this.effectiveDirection;
    this.lastResizerDirection = direction;
    const rtl = direction === 'rtl';
    let scale = 1;
    if (this._dragging) {
      scale = this.resizeScaleX;
    } else if (this.isConnected && this.offsetWidth > 0 && this.offsetHeight > 0) {
      const ratio = hostRect.width / this.offsetWidth;
      if (Number.isFinite(ratio) && ratio > 0) scale = ratio;
    }
    const width = this.effectiveRailWidthPx;
    if (this.placedAtEnd) {
      // The hit target ends at the rail's inline-start edge and extends outward, into the content.
      const offset = rtl ? hostRect.right - baseRect.right : baseRect.left - hostRect.left;
      resizer.style.setProperty(
        'inset-inline-start',
        `calc(${offset / scale}px - var(--_lr-app-rail-resizer-hit-area))`,
      );
    } else {
      const offset = rtl ? hostRect.right - baseRect.left : baseRect.right - hostRect.left;
      // The hit target starts at the rail edge and extends outward (see the styles).
      resizer.style.setProperty('inset-inline-start', `${offset / scale}px`);
    }
    resizer.style.setProperty('inset-inline-end', 'auto');
    this.resizerWidthPx = width;
    resizer.setAttribute('aria-valuenow', String(Math.round(width)));
    resizer.setAttribute('aria-valuetext', this.resizeValueText(width));
  }

  /** The width `syncResizerPosition()` last measured. A render reuses it rather than forcing a
   *  layout to measure an unset width; that sync corrects the values right after the render. */
  private resizerWidthPx?: number;

  private renderResizer(): TemplateResult {
    const railWidthPx = this.railWidth == null && this.resizerWidthPx !== undefined
      ? this.resizerWidthPx
      : this.effectiveRailWidthPx;
    // hit-area-exempt: a drag separator, not a tap-to-activate icon button. Its pointer band is
    // the WCAG 2.5.8 minimum outside the rail edge, floored at the icon-button size for coarse
    // pointers (see app-rail.styles.ts), so it never covers the rail's scrollbar or items.
    return html`<div
      part="resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label=${this.localize('resizeNavigation')}
      aria-valuenow=${Math.round(railWidthPx)}
      aria-valuetext=${this.resizeValueText(railWidthPx)}
      aria-valuemin=${this.safeMinRailWidthPx}
      aria-valuemax=${this.safeMaxRailWidthPx}
      tabindex="0"
      @pointerdown=${this.onResizerPointerDown}
      @keydown=${this.onResizerKeyDown}
    ><span part="resizer-track"></span></div>`;
  }

  /** Landmark/dialog name: an explicitly empty host `aria-label` opts out; blank or whitespace
   *  values never become the name. */
  private navigationName(): string {
    // A non-empty host attribute outranks an empty property, matching the other labelled groups.
    const authored = hostAriaLabel(this);
    return (authored === '' || (authored === null && this.accessibleLabel === ''))
      ? ''
      : resolveAccessibleName(this, this.label, this.contentOnly ? this.localize('details') : this.localize('navigation')) ?? '';
  }

  override render(): TemplateResult {
    const mobile = this._mode === 'mobile';
    // `auto-hide` replaces the collapse control with the pin control, which flips the same preference.
    const showCollapse = this.collapsible && !mobile && !this.autoHide;
    const pinned = this._mode === 'full';
    const showPin = this.autoHide && !mobile && (this._peeking || pinned);
    const expanded = this._mode !== 'icon-only';
    const peekEvents = this.autoHide;
    // Bound flush throughout: an inherited preserving `white-space` would otherwise render the
    // template's own line breaks and indentation as blank lines inside these block containers.
    return this.nativeModal.render(html`<button
        part="toggle"
        type="button"
        aria-expanded=${this.open ? 'true' : 'false'}
        aria-controls=${this.navId}
        aria-label=${this.contentOnly ? (this.open ? this.localize('collapse') : this.localize('expand')) : this.localize('toggleNavigation')}
        @click=${this.onToggleClick}
      ><span part="toggle-icon" aria-hidden="true">${this.open
          ? closeIcon()
          : html`<slot name="toggle-icon">${menuIcon()}</slot>`}</span></button
      >${mobile ? html`<div part="backdrop" aria-hidden="true" ?data-open=${this.open} @click=${this.onBackdropClick}></div>` : nothing}<!--
        ends the backdrop binding: placeToggle() inserts the toggle directly before the panel,
        which must stay outside the range the binding clears when it re-renders
      --><div
        id=${this.navId}
        part=${mobile ? 'panel' : 'base'}
        aria-label=${
          this.nativeModal.requested ? nothing : this.navigationName()
        }
        role=${this.nativeModal.requested ? nothing : this.overlayActive ? 'dialog' : this.contentOnly ? 'complementary' : 'navigation'}
        aria-modal=${this.overlayActive && !this.nativeModal.requested ? 'true' : nothing}
        tabindex=${this.overlayActive || !mobile ? '-1' : nothing}
        ?inert=${mobile && !this.open}
        @pointerenter=${peekEvents ? this.onPeekPointerEnter : nothing}
        @pointermove=${peekEvents ? this.onPeekPointerMove : nothing}
        @pointerleave=${peekEvents ? this.onPeekPointerLeave : nothing}
        @focusin=${peekEvents ? this.onPeekFocusIn : nothing}
        @focusout=${peekEvents ? this.onPeekFocusOut : nothing}
        @transitionend=${this.onPanelTransition}
        @transitioncancel=${this.onPanelTransition}
      ><span class="glass-scroll-layer" aria-hidden="true"></span
        ><div part="header" ?hidden=${!this.slots.has('header') && !showCollapse && !showPin}
          ><slot name="header"></slot
          >${showCollapse
            ? html`<button
                part="collapse-toggle"
                type="button"
                aria-expanded=${expanded ? 'true' : 'false'}
                aria-controls=${this.navRegionId}
                aria-label=${this.contentOnly ? (expanded ? this.localize('collapse') : this.localize('expand')) : this.localize('toggleNavigation')}
                @click=${this.onCollapseToggleClick}
              ><span part="collapse-icon" aria-hidden="true" ?data-custom-glyph=${this.slots.hasResolved('collapse-icon')}
                ><slot name="collapse-icon">${chevronIcon()}</slot></span
              ></button>`
            : nothing}${showPin
            ? html`<button
                part="pin-button"
                type="button"
                aria-pressed=${pinned ? 'true' : 'false'}
                aria-label=${this.localize('appRailPin')}
                @click=${this.onPinClick}
              ><span part="pin-icon" aria-hidden="true"
                ><slot name="pin-icon">${pinIcon()}</slot></span
              ></button>`
            : nothing}</div
        ><div part="nav" id=${this.navRegionId}
          ><slot @slotchange=${this.onNavSlotChange} @click=${this.contentOnly ? nothing : this.onNavItemClick}></slot
        ></div
        ><div part="footer" ?hidden=${!this.slots.has('footer')}
          ><slot name="footer"></slot
        ></div
        >${this.nativeModal.renderHelperSlot()}</div
      >${this.resizable && this._mode === 'full' ? this.renderResizer() : nothing}`, { label: this.navigationName() });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-app-rail': LyraAppRail;
  }
}
