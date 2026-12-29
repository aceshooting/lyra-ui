export type {} from './app-rail-item.class.js';
import { AppRailFootprint } from './app-rail-footprint.js';
import { attributeOf, hasAttributeOf, localNameOf, matchesOf } from '../../../internal/safe-dom-read.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { VetoWriteGuard, markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import { isModifiedLinkClick } from '../../../internal/key-guards.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { modalHostStyles } from '../../../internal/modal-host.styles.js';
import { isRtl } from '../../../internal/rtl.js';
import { nativeModalCarrierStyles } from '../../../internal/native-modal-carrier.styles.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import {
  html,
  nothing,
  type TemplateResult,
  type PropertyValues,
  type ComplexAttributeConverter,
} from 'lit';
import { property, query } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { styleMap } from '../../../internal/style-map.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { lengthOrNumberConverter, literalSetConverter, optionalLiteralSetConverter, blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  repairComposedFocus,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import type { LyraFrame } from '../../../internal/variants.js';
export type { LyraFrame } from '../../../internal/variants.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { chevronIcon, closeIcon, menuIcon, pinIcon } from '../../../internal/icons.js';
import { tag } from '../../../internal/prefix.js';
import { computeAppRailMode, normalizeAppRailPreferredMode } from './app-rail-mode.js';
import { claimIconOnly, releaseIconOnly } from '../../../internal/icon-only-ownership.js';
import type { LyraAppRailMode, LyraAppRailPreferredMode } from './app-rail-mode.js';
import { definePersistedProperty } from '../../../internal/persisted-restore.js';
import { AppRailResizerController } from './app-rail-resizer.js';
import { AppRailPeekController } from './app-rail-peek.js';
import { AppRailMobileOverlayController } from './app-rail-mobile-overlay.js';
import {
  AppRailHotkeyController,
  bindAppRailMediaQueries,
  loadPersistedAppRailState,
  persistAppRailState,
} from './app-rail-persistence.js';
import { styles } from './app-rail.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_appRailPin, LYRA_DEFAULT_resizeNavigation, LYRA_DEFAULT_toggleNavigation } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_collapse, LYRA_DEFAULT_details, LYRA_DEFAULT_expand, LYRA_DEFAULT_navigation, LYRA_DEFAULT_resizeValuePixels } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraAppRailMode, LyraAppRailModeInput, LyraAppRailPreferredMode } from './app-rail-mode.js';
export type { LyraAppRailPersistField } from './app-rail-persistence.js';

/** The inline edge the rail docks against and its mobile overlay slides in from. */
export type LyraAppRailPlacement = 'start' | 'end';

/** Rail-owned controls inside the nav slot whose clicks do not close the mobile overlay. */
const NON_NAVIGATION_CLICK = '[data-lr-rail-keep-open], [part~="toggle"], [part~="header-actions"], [part~="meta"], [part~="end"]';
/** Content that navigates nowhere unless the click first passed through an enabled activator. */
const INERT_NAVIGATION_CLICK = '[aria-disabled="true" i], [part~="heading"]';
/** Enabled links and buttons: a click through one of these is navigation. */
const NAVIGATION_ACTIVATOR = 'a[href]:not([aria-disabled="true" i]), button:not(:disabled):not([aria-disabled="true" i])';

const APP_RAIL_FRAME = optionalLiteralSetConverter<LyraFrame>(['card', 'plain']);
const APP_RAIL_PLACEMENT = literalSetConverter<LyraAppRailPlacement>(['start', 'end'], 'start');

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
 * Opt in to `auto-hide` for a desktop sidebar that rests as the `'icon-only'` strip, temporarily
 * expands to the full rail as an overlay (the strip's footprint stays in the layout, so the content
 * never reflows) while the pointer or keyboard focus is inside, and docks at full width only once
 * the user pins it with the built-in `[part="pin-button"]`. Pinning writes `preferredMode`, so it
 * persists through `storage-key` with `persist="preferred-mode"` like every other mode preference.
 * The `mode` stays `'icon-only'` while peeking -- peeking is a presentation of the strip, observable
 * through `peeking`, not a mode change.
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
 *   `withoutClose` hides it in that open, in-panel position instead.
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
 *   split). Colors on hover/focus.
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
 * @cssprop [--lr-app-rail-peek-radius=0] - Corner radius of the `auto-hide` rail while peeking;
 *   under `frame="card"` defaults to `--lr-app-rail-frame-radius`.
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
 * @cssprop [--lr-app-rail-shadow=none] - `[part="base"]`'s box shadow (docked presentation).
 *   `frame="card"` keeps `--lr-app-rail-frame-shadow` and `auto-hide` peeking keeps `--lr-app-rail-peek-shadow`.
 * @cssprop [--lr-app-rail-resizer-z-index=auto] - Stacking level (`z-index`) of `[part="resizer"]`.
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
 * @cssprop [--lr-app-rail-footer-max-block-size=none] - Maximum block size of `[part="footer"]`. Set `--lr-app-rail-footer-overflow`
 *   to `auto` beside it, so that a longer footer scrolls.
 * @cssprop [--lr-app-rail-footer-overflow=visible] - `overflow` of `[part="footer"]`.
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
 * @cssprop --lr-app-rail-toggle-active-bg - Toggle pressed background; defaults to the
 *   brand-quiet active mix.
 * @cssprop [--lr-app-rail-toggle-active-color=var(--lr-color-brand)] - Toggle pressed foreground.
 * @cssprop [--lr-app-rail-resizer-hover-bg=var(--lr-color-brand)] - Resizer-track hover background.
 * @cssprop [--lr-app-rail-resizer-hit-area=24px] - Width of the resizer's pointer band outside the
 *   rail edge. Coarse or hover-less pointers use at least `--lr-icon-button-size`.
 * @cssprop --lr-app-rail-resizer-active-bg - Resizer-track pressed background; defaults to the
 *   brand active mix.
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

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    withoutCloseButton: 'withoutClose',
  };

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

  // Write-tracking accessors distinguish explicit assignments from defaults for storage restore.
  // Keep noAccessor, the static initial value, and the manifest JSDoc default. A class-field
  // initializer would invoke the setter during construction and mark the default as explicit.

  /** Whether the mobile floating overlay is shown. Only meaningful while
   *  `mode` is `'mobile'`; leaving mobile mode closes it so a later mobile
   *  transition never restores a stale modal. Set this directly, or use the built-in toggle button
   *  — there is no separate `show()`/`hide()` pair.
   *  @default false */
  @property({ type: Boolean, reflect: true, noAccessor: true }) open!: boolean;

  /** Floating card or edgeless plain inline presentation; unset preserves the flush rail. */
  @property({ reflect: true, converter: APP_RAIL_FRAME }) frame?: LyraFrame;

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
  placement: LyraAppRailPlacement = 'start';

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
  @property({ converter: optionalStringConverter }) label?: string;

  /** Accessible name overriding `label` (and its localized default) for the nav landmark / dialog
   *  role, mapped to the host `aria-label` attribute like every other navigation component.
   *  Unset (the default) uses `label`, then the localized default. An empty string leaves
   *  the landmark unnamed, but a non-empty host `aria-label` attribute still wins over it. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Manually prefers `'full'` or `'icon-only'` for the non-mobile breakpoint axis, while the
   *  `mobile-breakpoint` continues to be tracked automatically regardless — e.g. a user's manual
   *  collapse toggle that should still yield to a genuinely too-narrow-for-any-inline-rail
   *  viewport. Only consulted while `mode` isn't pinned via `forceMode` — that continues to take
   *  full priority. Unset (the default) uses breakpoint-only behavior. Any other value,
   *  including an empty string or `'mobile'`, is treated as unset. */
  @property({ attribute: 'preferred-mode', converter: optionalStringConverter, noAccessor: true })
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
    // Validate before assigning so rejected modes preserve forceMode's readback and auto-tracking.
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
   *  `trigger`/`for`). `false` (the default) renders the built-in toggle. This does NOT remove the button once the overlay is
   *  open: at that point it has been reparented inside the trapped `[part="panel"]` (see the
   *  `toggle` csspart doc) as the panel's only in-panel dismiss control, and hiding it there too
   *  would leave the open panel with no in-panel way to close it at all -- only Escape/backdrop. */
  @property({ type: Boolean, reflect: true, attribute: 'without-toggle' }) withoutToggle = false;

  /** Hides `[part="header"]` unconditionally, including its border and padding, even when
   *  header content is slotted or `collapsible`/`auto-hide` is set.
   *  @default false */
  @property({ type: Boolean, reflect: true, attribute: 'without-header' }) withoutHeader = false;

  /** Hides the built-in close control inside the open mobile overlay -- the reparented
   *  `[part="toggle"]` -- for an application that renders its own close control in the panel,
   *  e.g. in a slotted header. Only that open-state control is hidden: the closed-state toggle
   *  still renders (unless `withoutToggle` is set), and Escape, a backdrop click and focus return
   *  to the opener keep working. The application's own control must then dismiss the overlay,
   *  for example by setting `open = false`; without one, Escape and the backdrop are the only
   *  dismiss paths. Slotted content can style itself for the overlay from the reflected
   *  `mode="mobile"` and `open` attributes. Has no effect outside `'mobile'` mode. This is
   *  `lr-dialog`'s `without-close` spelling. `false` (the default) keeps the close control.
   *  @default false */
  @property({ type: Boolean, reflect: true, attribute: 'without-close' }) withoutClose = false;

  /** Hides the built-in close control inside the open mobile overlay. @deprecated Use `without-close`.
   *  @default false */
  @property({ type: Boolean, attribute: 'without-close-button' }) withoutCloseButton = false;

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
  // numeric-guard-exempt: clamped via finiteDelay() in app-rail-peek.ts before timer scheduling.
  @property({ attribute: 'peek-open-delay', converter: blankNumberConverter(150), useDefault: true }) peekOpenDelay = 150;

  /** Milliseconds the `auto-hide` rail stays open after the pointer has left and keyboard focus is
   *  no longer inside it. A non-finite value uses the default and a negative one is clamped to `0`.
   *  @default 300 */
  // numeric-guard-exempt: clamped via finiteDelay() in app-rail-peek.ts before timer scheduling.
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
  @property({ converter: declaredDefaultConverter('') }) for = '';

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
  @property({ attribute: 'storage-key', converter: optionalStringConverter }) storageKey?: string;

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
  @property({ attribute: 'rail-width', converter: lengthOrNumberConverter(undefined), noAccessor: true })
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
      converter: optionalStringConverter as ComplexAttributeConverter<LyraAppRailPreferredMode | undefined>,
      coerce: (next) => (next === null ? null : normalizeAppRailPreferredMode(next)),
    });
    definePersistedProperty(this.prototype, 'railWidth', {
      initial: undefined,
      attribute: 'rail-width',
      converter: lengthOrNumberConverter(undefined),
    });
  }

  /** Minimum `railWidth` a drag/keyboard resize can reach: a CSS length or a number of pixels,
   *  resolved like `railWidth`.
   *  @default 190 */
  @property({ attribute: 'min-rail-width', converter: lengthOrNumberConverter(190), useDefault: true })
  minRailWidth: number | string = 190;

  /** Maximum `railWidth` a drag/keyboard resize can reach: a CSS length or a number of pixels,
   *  resolved like `railWidth`.
   *  @default 440 */
  @property({ attribute: 'max-rail-width', converter: lengthOrNumberConverter(440), useDefault: true })
  maxRailWidth: number | string = 440;

  /** `true` for the duration of an active pointer-driven resize drag (not a keyboard step). */
  get dragging(): boolean {
    return this.resizer.dragging;
  }

  /** Whether the `auto-hide` rail is currently expanded as a temporary overlay. */
  get peeking(): boolean {
    return this.peek.peeking;
  }

  /** @internal */
  protected get resolvedHotkeyShortcuts(): string | null {
    return this.hotkeyController.resolvedShortcuts;
  }

  /** @internal */
  protected acceptsHotkey(event: KeyboardEvent): boolean {
    return this.hotkeyController.accepts(event);
  }

  private get modePreference(): LyraAppRailPreferredMode | null | undefined {
    return this.autoHide ? (this.preferredMode ?? 'icon-only') : this.preferredMode;
  }

  private readonly slots = new SlotPresenceController(this);
  private persistReady = false;
  private _mode: LyraAppRailMode = 'full';
  private _lastReflectedMode?: LyraAppRailMode;
  private pendingInitialModeAnnouncement?: LyraAppRailMode;
  private deferRailEvents = false;
  private deferredRailEvents: Array<() => void> = [];
  private forced = false;
  private iconOnlyMatches = false;
  private mobileMatches = false;
  private releaseMediaQueries?: () => void;
  private registeredBreakpoints?: string;
  private inlineFocusRepair?: ComposedFocusRepairSnapshot;
  private readonly navId = nextId('app-rail-nav');
  private readonly navRegionId = nextId('app-rail-nav-region');

  @query('[part="base"], [part="panel"]') private baseEl!: HTMLElement | null;
  @query('[part="toggle"]') private toggleEl!: HTMLButtonElement | null;
  private managedItems = new Set<HTMLElement>();
  private itemsPresentation?: string;

  private readonly openWriteGuard = new VetoWriteGuard();
  private readonly widthWriteGuard = new VetoWriteGuard();

  private get resizerDirection(): 'ltr' | 'rtl' {
    // Stay subscribed to inherited direction changes, but measure the rail as CSS lays it out.
    void this.effectiveDirection;
    return isRtl(this) ? 'rtl' : 'ltr';
  }

  // @renderController AppRailResizerController
  private readonly resizer = new AppRailResizerController(this, {
    placedAtEnd: () => this.placedAtEnd,
    effectiveDirection: () => this.resizerDirection,
    effectiveLocale: () => this.effectiveLocale,
    baseEl: () => this.baseEl,
    persistReady: () => this.persistReady,
    widthWriteGuard: this.widthWriteGuard,
    localizeResizeNavigation: () => this.localize('resizeNavigation'),
    localizeResizeValuePixels: (value: string) =>
      this.localize('resizeValuePixels', undefined, { value }),
    emitResizeRequest: (detail, init) => this.emit('lr-rail-resize-request', detail, init),
    emitResize: (detail) => this.emit('lr-rail-resize', detail),
    persistState: () => persistAppRailState(this, this.resizer.railWidthInPixels),
  });

  private readonly peek = new AppRailPeekController(this, {
    baseEl: () => this.baseEl,
    requestPeekingUpdate: (oldValue) => this.requestUpdate('_peeking', oldValue),
    emitPeekChange: (peeking) => this.emit('lr-peek-change', { peeking }),
  });

  private readonly hotkeyController = new AppRailHotkeyController(this, {
    forced: () => this.forced,
    toggleEl: () => this.toggleEl,
  });

  private readonly mobileOverlay = new AppRailMobileOverlayController(this, {
    baseEl: () => this.baseEl,
    toggleEl: () => this.toggleEl,
    resolvedHotkeyShortcuts: () => this.hotkeyController.resolvedShortcuts,
    requestCloseOverlay: () => this.setOpen(false),
  });

  private syncSlottedItems(): void {
    this.itemsPresentation = `${this._mode}:${this.peek.peeking}`;
    const slot = this.shadowRoot!.querySelector<HTMLSlotElement>('[part="nav"] > slot')!;
    const itemTag = tag('app-rail-item');
    const groupTag = tag('app-rail-group');
    const next = new Set(
      slot.assignedElements({ flatten: true }).filter(
        (item): item is HTMLElement =>
          item.localName === itemTag || item.localName === groupTag,
      ),
    );
    for (const item of this.managedItems) {
      if (!next.has(item)) releaseIconOnly(item, this);
    }
    for (const item of next)
      claimIconOnly(item, this, this._mode === 'icon-only' && !this.peek.peeking);
    this.managedItems = next;
  }

  /** The rail's current effective presentation (`'full' | 'icon-only' | 'mobile'`). Read-only. */
  get mode(): LyraAppRailMode {
    return this._mode;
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
    if (!this.hasUpdated) {
      const restored = loadPersistedAppRailState(this);
      if (restored.preferredMode && !this.forced) {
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
      if (restored.open && this.open && this._mode !== 'mobile') this.open = false;
    }
    if (this.releaseMediaQueries && this.registeredBreakpoints !== this.breakpointQueries) {
      this.teardownMediaQueries();
      this.setupMediaQueries();
    }
    if (changed.has('autoHide') && !this.forced && (this.hasUpdated || this.autoHide)) {
      this.applyComputedMode(this.hasUpdated ? undefined : { silent: true });
    }
    if (changed.has('preferredMode') && !this.forced) {
      this.applyComputedMode(this.hasUpdated ? undefined : { silent: true });
    }
    // The mode computed above decides whether the handle still renders.
    this.resizer.reconcileGesture();
    if (changed.has('autoHide') && !this.autoHide) this.peek.reset();
    if (this.peek.consumeAfterUnpin() && changed.has('preferredMode')) {
      this.peek.setPeeking(true);
    }
    if (changed.has('open') || changed.has('mode')) {
      this.mobileOverlay.syncTransition();
    }
    if (this.hasUpdated) this.repairHiddenFocus(changed);
  }

  private repairHiddenFocus(changed: PropertyValues): void {
    const root = this.renderRoot;
    const strip = this._mode === 'icon-only' && !this.peek.peeking;
    if (this.contentOnly && strip && (changed.has('mode') || changed.has('_peeking') || changed.has('contentOnly'))) {
      const nav = root.querySelector('[part="nav"]');
      if (nav) {
        repairComposedFocus(nav, () => [root.querySelector<HTMLElement>('[part="collapse-toggle"]'), this.baseEl]);
      }
    }
    const pin = root.querySelector('[part="pin-button"]');
    const keepsPin = this.autoHide && this._mode !== 'mobile' && (this.peek.peeking || this._mode === 'full');
    if (pin && !keepsPin) repairComposedFocus(pin, () => this.baseEl);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('hotkey')) this.hotkeyController.sync();
    if (changed.has('topLayer')) {
      for (const item of this.querySelectorAll<HTMLElement & { syncRailTopLayer?: () => void }>(
        tag('app-rail-item'),
      )) {
        item.syncRailTopLayer?.();
      }
    }
    if (changed.has('placement')) {
      for (const item of this.querySelectorAll<HTMLElement & { syncRailPlacement?: () => void }>(
        tag('app-rail-item'),
      )) {
        item.syncRailPlacement?.();
      }
    }
    if (this._lastReflectedMode !== this._mode) {
      this._lastReflectedMode = this._mode;
      this.setAttribute('mode', this._mode);
    }
    if (this.pendingInitialModeAnnouncement !== undefined) {
      const mode = this.pendingInitialModeAnnouncement;
      this.pendingInitialModeAnnouncement = undefined;
      this.emit('lr-mode-change', { mode });
    }
    if (this.itemsPresentation !== `${this._mode}:${this.peek.peeking}`) this.syncSlottedItems();
    this.mobileOverlay.syncAfterRender();
    this.hotkeyController.syncBuiltInKeyShortcuts();
    const inlineFocusRepair = this.inlineFocusRepair;
    this.inlineFocusRepair = undefined;
    if (inlineFocusRepair && this.baseEl && !composedContains(this.baseEl, activeFocusFromHost(this))) {
      applyComposedFocusRepair(inlineFocusRepair, this.baseEl);
    }
    if (
      this.persistReady &&
      (changed.has('open') ||
        (changed.has('railWidth') && !this.dragging) ||
        changed.has('preferredMode') ||
        changed.has('persist'))
    ) {
      persistAppRailState(this, this.resizer.railWidthInPixels);
    }
    this.persistReady = true;
    this.resizer.syncBaseWidth(this.peek.peeking);
    this.footprint.sync(this.publishFootprint, this._mode === 'mobile');
    if (this.resizer.observePosition()) return;
    if (!this.resizer.positionObserverActive || changed.has('railWidth') || changed.has('frame') ||
        changed.has('mode') || changed.has('resizable') || changed.has('dir') ||
        changed.has('placement') || this.resizerDirection !== this.resizer.lastResizerDirection) {
      this.resizer.syncPosition();
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.hotkeyController.resetPlatform();
    this.hotkeyController.sync();
    this.setupMediaQueries();
    this.mobileOverlay.onConnected();
    if (this.hasUpdated) {
      queueMicrotask(() => {
        if (!this.isConnected) return;
        this.syncSlottedItems();
        this.footprint.sync(this.publishFootprint, this._mode === 'mobile');
        if (!this.resizer.observePosition()) this.resizer.syncPosition();
        this.mobileOverlay.syncExternalTriggerA11y();
      });
    }
  }

  private releaseTransientState(): void {
    this.deferredRailEvents.length = 0;
    this.inlineFocusRepair = undefined;
    this.footprint.disconnect();
    this.peek.reset({ silent: true });
    this.resizer.disconnectPosition();
    this.hotkeyController.unbind();
  }

  override disconnectedCallback(): void {
    this.releaseTransientState();
    const serial = this.mobileOverlay.beginDisconnect();
    super.disconnectedCallback();
    this.teardownMediaQueries();
    this.resizer.endGesture();
    if (this.mobileOverlay.shouldReplayConnect(serial)) this.connectedCallback();
  }

  override adoptedCallback(): void {
    this.releaseTransientState();
    this.hotkeyController.resetPlatform();
    this.mobileOverlay.onAdopted();
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.teardownMediaQueries();
    this.resizer.endGesture();
  }

  private setupMediaQueries(): void {
    const binding = bindAppRailMediaQueries(
      this,
      this.iconOnlyBreakpoint,
      this.mobileBreakpoint,
      () => this.releaseMediaQueries === binding?.release,
      this.onIconOnlyChange,
      this.onMobileChange,
    );
    if (!binding) return;
    this.registeredBreakpoints = this.breakpointQueries;
    this.releaseMediaQueries = binding.release;
    this.iconOnlyMatches = binding.iconOnlyMatches;
    this.mobileMatches = binding.mobileMatches;
    this.applyComputedMode(this.hasUpdated ? undefined : { silent: true });
  }

  private teardownMediaQueries(): void {
    const release = this.releaseMediaQueries;
    this.releaseMediaQueries = undefined;
    this.registeredBreakpoints = undefined;
    release?.();
  }

  private get breakpointQueries(): string {
    return `${this.iconOnlyBreakpoint}\n${this.mobileBreakpoint}`;
  }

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
      computeAppRailMode(
        this.iconOnlyMatches,
        this.mobileMatches,
        this.forced ? (this._forceMode as LyraAppRailPreferredMode) : this.modePreference,
      ),
      options,
    );
  }

  private setEffectiveMode(next: LyraAppRailMode, options?: { silent?: boolean }): void {
    if (this._mode === next) return;
    const old = this._mode;
    const resizer = this.renderRoot?.querySelector<HTMLElement>('[part="resizer"]');
    const active = activeFocusFromHost(this);
    if (
      (old === 'full' && next === 'icon-only' && resizer && composedContains(resizer, active)) ||
      (old === 'mobile' && next !== 'mobile' && this.open && composedContains(this, active))
    ) {
      this.inlineFocusRepair = captureComposedFocusRepair(this, this.baseEl ?? this) ?? undefined;
    }
    if (next !== 'mobile') this.baseEl?.removeAttribute('data-sliding');
    this._mode = next;
    if (next !== 'icon-only') {
      this.peek.clearOpen();
      this.peek.clearClose();
      this.peek.setPeeking(false);
    }
    if (this.baseEl && !(this.resizable && this.railWidth != null && next === 'full')) {
      this.baseEl.style.removeProperty('inline-size');
    }
    this.requestUpdate('mode', old);
    if (options?.silent) {
      this.pendingInitialModeAnnouncement = next;
    } else {
      // This announcement replaces one still waiting for the first render.
      this.pendingInitialModeAnnouncement = undefined;
      this.emitRailEvent(() => this.emit('lr-mode-change', { mode: next }));
    }
    if (next !== 'mobile' && this.open) this.setOpen(false, { force: true });
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === 'open') markVetoGuardWrite(this.openWriteGuard);
    if (args[0] === 'railWidth') markVetoGuardWrite(this.widthWriteGuard);
    super.requestUpdate(...args);
  }

  private setOpen(next: boolean, options?: { force?: boolean }): void {
    if (this.open === next) return;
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
    if (!this.open) this.mobileOverlay.setExplicitTrigger(e.currentTarget as HTMLElement);
    this.setOpen(!this.open);
    if (!this.open) this.mobileOverlay.setExplicitTrigger(undefined);
  };

  private onBackdropClick = (): void => {
    this.mobileOverlay.dismissBackdrop();
  };

  /**
   * Flips the rail between its `'full'` and `'icon-only'` presentations by writing
   * `preferredMode`. A no-op while `mode` is `'mobile'`.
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

  private onCollapseToggleClick = (): void => {
    this.toggleCollapse();
  };

  private onNavItemClick = (event: Event): void => {
    if (!this.mobileOverlay.active) return;
    const modifiedClick = 'button' in event && isModifiedLinkClick(event as MouseEvent);
    const disabledItem = `${tag('app-rail-item')}[disabled]`;
    let activator = false;
    for (const node of event.composedPath()) {
      if (node === event.currentTarget) break;
      if (isElementNode(node)) {
        if (matchesOf(node, NON_NAVIGATION_CLICK)) return;
        if (modifiedClick && localNameOf(node) === 'a' && hasAttributeOf(node, 'href')) return;
        if (!activator && matchesOf(node, INERT_NAVIGATION_CLICK)) return;
        if (!activator && matchesOf(node, disabledItem)) return;
        if (matchesOf(node, NAVIGATION_ACTIVATOR)) activator = true;
      }
    }
    this.setOpen(false);
  };

  private onNavSlotChange = (): void => {
    this.syncSlottedItems();
  };

  private get hasVisibleHeaderSlot(): boolean {
    if (!this.slots.has('header')) return false;
    const headerChildren = Array.from(this.children).filter(
      (child) => attributeOf(child, 'slot') === 'header',
    );
    return headerChildren.length === 0 || headerChildren.some((child) => !(child as HTMLElement).hidden);
  }

  private navigationName(): string {
    const authored = hostAriaLabel(this);
    return (authored === '' || (authored === null && this.accessibleLabel === ''))
      ? ''
      : resolveAccessibleName(this, this.label, this.contentOnly ? this.localize('details') : this.localize('navigation')) ?? '';
  }

  override render(): TemplateResult {
    const mobile = this._mode === 'mobile';
    const showCollapse = this.collapsible && !mobile && !this.autoHide;
    const pinned = this._mode === 'full';
    const showPin = this.autoHide && !mobile && (this.peek.peeking || pinned);
    const expanded = this._mode !== 'icon-only';
    const peekEvents = this.autoHide;
    const overlayActive = this.mobileOverlay.active;
    const nativeModalRequested = this.mobileOverlay.nativeModalRequested;
    const hideHeader = this.withoutHeader || (!this.hasVisibleHeaderSlot && !showCollapse && !showPin);
    const hideInPanelClose = mobile && this.open && this.withoutClose;
    return this.mobileOverlay.renderModal(html`<button
        part="toggle"
        type="button"
        style=${styleMap(hideInPanelClose ? { display: 'none' } : {})}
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
        ?hidden=${live(mobile && !this.open && this.mobileOverlay.panelHidden)}
        aria-label=${
          nativeModalRequested ? nothing : this.navigationName()
        }
        role=${nativeModalRequested ? nothing : overlayActive ? 'dialog' : this.contentOnly ? 'complementary' : 'navigation'}
        aria-modal=${overlayActive && !nativeModalRequested ? 'true' : nothing}
        tabindex=${overlayActive || !mobile ? '-1' : nothing}
        ?inert=${mobile && !this.open}
        @pointerenter=${peekEvents ? this.peek.onPointerEnter : nothing}
        @pointermove=${peekEvents ? this.peek.onPointerMove : nothing}
        @pointerleave=${peekEvents ? this.peek.onPointerLeave : nothing}
        @focusin=${peekEvents ? this.peek.onFocusIn : nothing}
        @focusout=${peekEvents ? this.peek.onFocusOut : nothing}
        @transitionend=${this.mobileOverlay.onPanelTransition}
        @transitioncancel=${this.mobileOverlay.onPanelTransition}
      ><span class="glass-scroll-layer" aria-hidden="true"></span
        ><div part="header" ?hidden=${hideHeader}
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
                @click=${this.peek.onPinClick}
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
        >${this.mobileOverlay.renderHelperSlot()}</div
      >${this.resizable && this._mode === 'full' ? this.resizer.render() : nothing}`, { label: this.navigationName() });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-app-rail': LyraAppRail;
  }
}
