import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import {
  DIALOG_HEADING_SELECTOR,
  DialogBodyOverflowObserver,
  DialogHeadingObserver,
} from './dialog-observers.js';
import { attributeOf, matchesOf } from '../../../internal/safe-dom-read.js';
import { ModalOpenRequest } from '../../../internal/modal-open-request.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { NativeModalCarrier } from '../../../internal/native-modal-carrier.js';
import { ModalSurfaceController } from '../../../internal/modal-surface-controller.js';
import { nativeModalCarrierStyles } from '../../../internal/native-modal-carrier.styles.js';
import { html, isServer, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { requiredSizeConverter, type LyraSize } from '../../../internal/variants.js';
import { headingLevelConverter, resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { slotHoldsHeading } from '../../../internal/heading-semantics.js';
import { focusFirstAvailable, isComposedFocusAvailable } from '../../../internal/focus-navigation.js';
import { collectComposedFocusTargets } from '../../../internal/focus-traversal.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { animationRegistry } from '../../../internal/animation-registry-state.js';
import {
  activateOverlay,
  trackOpeningModal,
  type OverlayDeactivateOptions,
  type OverlayRestoreFocusTarget,
  type OverlayHandle,
} from '../../../internal/overlay-manager.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  cancelDeferredFocusReturn,
  captureFocusReturnOpener,
  closedOverlayTargetsFor,
  resolveFocusReturnTarget,
  scheduleDeferredFocusReturn,
  targetNearRemoved,
  type FocusReturnTarget,
} from '../../../internal/deferred-focus-return.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { HostDescription } from '../../../internal/host-description.js';
import { hasRealContent, hostAriaLabel as authoredHostLabel, nextId } from '../../../internal/a11y.js';
import { isSlotElement } from '../../../internal/slot-content.js';
import { headingText, isTextExcluded } from '../../../internal/visible-text.js';
import { requestLayoutPass } from '../../../internal/layout-pass.js';
import { scrollbarWidthOf } from '../../../internal/scroll-lock.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { closeIcon } from '../../../internal/icons.js';
import { registerDeclarativeOverlay } from '../../../internal/declarative-overlay-action.js';
import {
  animateRegisteredTogether,
  type RegisteredAnimationRequest,
  type RegisteredAnimationSpec,
} from '../../../internal/registered-animation.js';
import { styles } from './dialog.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_close } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const DIALOG_HEADING_LEVEL = headingLevelConverter('3');

/**
 * Reason a dialog was dismissed, forwarded as the `lr-close` event
 * detail. `'escape'` and `'backdrop'` are emitted by the dialog's own built-in
 * dismiss triggers; `'close-button'` by the built-in header close button
 * (rendered unless `without-close` is set); `'close-action'` by an activated descendant
 * carrying the declarative close attribute (`data-dialog="close"`, or `data-drawer="close"` inside
 * `<lr-drawer>`); `'unmount'` is emitted when the dialog is
 * removed from the DOM while still open by something other than its own
 * `close()` (e.g. a consumer's own cleanup code, or a parent re-render that
 * drops it); any other string is whatever a caller passes to `close()` (e.g. a
 * consumer's own footer close button, or confirm.ts's `'confirm'`/`'cancel'`).
 * `'api'` covers `close()` with no argument, `hide()`, and `open = false`.
 */
export type DialogCloseReason =
  | 'escape'
  | 'backdrop'
  | 'close-button'
  | 'close-action'
  | 'api'
  | 'unmount'
  | (string & Record<never, never>);

/** Accepted dismissal reason carried by `lr-hide`. */
export interface LyraDialogHideDetail {
  reason: DialogCloseReason;
}

/** Compatibility controller used while a third-party modal temporarily owns focus. */
export interface LyraDialogModalController {
  activateExternal(): void;
  deactivateExternal(): void;
}

/** The accepted dismissal reason. */
export interface LyraDialogCloseDetail {
  reason: DialogCloseReason;
}

export interface LyraDialogEventMap {
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<LyraDialogHideDetail>;
  'lr-after-hide': CustomEvent<null>;
  'lr-initial-focus': CustomEvent<null>;
  'lr-close-request': CustomEvent<LyraDialogCloseDetail>;
  'lr-close': CustomEvent<LyraDialogCloseDetail>;
}

/** The viewport breakpoint `fullscreen-narrow` switches at. */
const FULLSCREEN_NARROW_QUERY = '(max-width: 40rem)';

/**
 * `<lr-dialog>` — a general-purpose modal/overlay. `role="dialog"`,
 * focus-trapped while open, dismissible via Escape or (opt-in) a backdrop click, and
 * scroll-locks the document for as long as it's open. While open it is promoted into the
 * browser top layer, so no consumer stacking context can render on top of it. If an existing native
 * modal dialog would make this host inert, a native modal carrier inside the shadow root keeps the
 * content interactive without moving the host or its slotted children. The mapped
 * `label` property renders as a visible title and the close affordance is present by default;
 * `without-close` plus either header-suppression spelling support custom chrome. `no-header` is
 * Shoelace's name for it and `without-header` is Web Awesome's; both are current upstream
 * spellings, neither is deprecated, and both are read.
 *
 * Lifecycle: `show()` emits `lr-show` (cancelable) and then, once the enter animation has
 * finished, `lr-after-show`. `hide()`/`close()` and built-in dismiss affordances emit one
 * cancelable proposal (`lr-close-request`, carrying `{ reason }`), then — after acceptance —
 * commit `open = false`, emit non-cancelable `lr-hide` and `lr-close` (both carrying `{ reason }`),
 * and emit `lr-after-hide` once the exit animation has finished. Assigning `open` runs the same lifecycle, so the property, the
 * reflected attribute, and the two method calls can never disagree. Markup that renders open
 * from the start emits nothing, matching `<lr-menu>`.
 *
 * Closing returns focus to the element that held it when the dialog opened, or to an explicit
 * `returnFocusTo` (the `show()` option, then the property) whenever that one can take focus. The return is
 * attempted as the close begins and, when that attempt could not land (a host commonly hides its
 * own opener while the dialog is open and re-shows it from its own render in response to
 * `lr-hide`, `lr-close` or `lr-after-hide`), again once the exit animation has finished and one
 * animation frame has passed. That second pass only acts while focus is still inside the dialog or
 * has fallen to `<body>` -- focus moved elsewhere in the meantime is never taken back -- and when
 * the opener still cannot take focus, focus is left where it is. An opener that was removed hands
 * the return to the control nearest to where it was. An opener inside a popup that has
 * closed since, such as a dropdown's menu row, hands the return to that popup's own target (the
 * dropdown trigger). A reopen, or a disconnect, abandons the second pass.
 * The panel resolves `dialog.show`/`dialog.hide` through the public animation registry; the
 * backdrop resolves `dialog.overlay.show`/`dialog.overlay.hide`. A per-element registration wins
 * over a page default, while keyframes-only overrides retain the dialog's token-derived timing.
 *
 * Accessible naming and visible-title precedence are independent. A host `aria-label` wins by
 * attribute presence, including an explicitly empty value (a whitespace-only one counts as
 * absent), followed by a direct light-DOM heading's own non-blank `aria-label` or its text.
 * Otherwise the visible title wrapper names the panel.
 * Within that wrapper the rich `label` slot wins over the `label` property, which wins over the
 * legacy `heading` property. Explicit accessible-only naming never suppresses that visible title.
 *
 * The slotted-heading case deliberately uses `aria-label` (a copied string)
 * rather than `aria-labelledby` pointing at the heading's `id`: the heading is
 * *light-DOM* content while `[part="panel"]` lives in this element's
 * *shadow* tree, and an ID-reference attribute can't resolve across that
 * boundary (verified against axe's `aria-dialog-name` rule) — unlike the
 * mapped-title cases above, where the target element is rendered
 * inside the same shadow root it labels, so `aria-labelledby` there is safe.
 * The `label` *slot* is safe for the same reason: `aria-labelledby` targets the shadow-owned
 * `part="heading"` wrapper, and the accessible-name computation flattens the slot inside it.
 * That generated visible title is a level-three heading by default; set `heading-level` from
 * `1`–`6` to fit the surrounding outline, or `none` for visual-only title text. A direct
 * light-DOM heading retains its own level instead.
 *
 * A close (X) button renders in the header row by default (creating one, with no heading text, if
 * neither `heading` nor the `label` slot is set) and closes the dialog via the same `close()` path
 * as Escape/backdrop-dismiss, with reason `'close-button'`; `without-close` removes it.
 *
 * Declarative actions open and close the dialog from markup alone. Activating any element with
 * `data-dialog="open <id>"` (a click, so keyboard activation of a button counts) opens the
 * `<lr-dialog>` with that `id`, looked up in the trigger's own shadow root or document first and
 * then in its document; an `id` that matches nothing, or matches something other than a dialog,
 * is ignored. Activating a descendant with `data-dialog="close"` -- including one inside a
 * descendant's open shadow root -- closes the nearest owning dialog with reason `'close-action'`
 * in `lr-close-request`, `lr-hide` and `lr-close`; a nested dialog consumes its own close action.
 * Both run the ordinary `show()`/close lifecycle, so `lr-show` can veto opening and
 * `lr-close-request` can veto closing. A disabled, `aria-disabled="true"` or inert action does nothing, as does a click whose
 * default was already prevented. One delegated document listener serves every dialog and drawer
 * and is removed once the last of them disconnects.
 *
 * The `body` part is the element that scrolls, so it carries `tabindex="0"` only while it
 * actually overflows; a short body keeps `tabindex="-1"`. A dialog holding only prose, a table,
 * or a rendered document would otherwise have no keyboard stop at all and its content would be
 * readable by mouse alone. It joins the Tab order only while it actually overflows, sorts behind
 * any control inside it for initial focus, and shows the standard focus ring on `::part(body)` when
 * it takes focus.
 *
 * Stacking: opening one `<lr-dialog>` while another is already open (e.g. a
 * `confirm()` launched from within an already-open dialog) is supported --
 * Escape and the Tab focus trap only ever act on the topmost open dialog, so
 * dialogs beneath it stay open and untouched until the one on top closes.
 *
 * Removing label safely omits its fallback title. Open dialog and drawer names follow supported name and exclusion attribute changes on direct unslotted headings, while host naming retains precedence; nested and slot-empty headings remain outside automatic discovery.
 *
 * A wrapper's forwarding `<slot>` child fills `label`, `header-actions` or `footer` only with what
 * it actually renders -- its assigned content or its own fallback -- so forwarding an empty slot
 * adds no empty title, actions or footer row.
 *
 * @customElement lr-dialog
 * @slot - The dialog body.
 * @slot label - Rich header content, rendered in the header row and used as the panel's
 *   accessible name. Wins over the plain-string `label` and legacy `heading` properties. A heading
 *   element slotted here (`h1`–`h6` or `role="heading"`) keeps its own level: the title wrapper
 *   then drops its role and `aria-level`, re-checked whenever the slot's content changes.
 * @slot header-actions - Extra controls rendered in the header row, before the built-in close
 *   button.
 * @slot footer - Action buttons, rendered in a bottom row.
 * @event lr-show - The dialog is about to open. Cancelable — `preventDefault()` keeps it closed.
 *   Descendants emit the same name; handle it as this dialog's event only when
 *   `event.target === event.currentTarget`.
 * @event lr-after-show - The dialog is open and its enter animation has finished. Descendants
 *   emit the same name; handle it as this dialog's event only when
 *   `event.target === event.currentTarget`.
 * @event lr-after-hide - The dialog is closed and its exit animation has finished. Descendants
 *   emit the same name; handle it as this dialog's event only when
 *   `event.target === event.currentTarget`.
 * @event lr-initial-focus - Emitted immediately before the first automatic focus movement for an
 *   open activation. Cancelable; vetoing it leaves focus where the caller put it. CSS-hidden
 *   dialogs defer it until rendered, and reconnecting the same open dialog does not repeat it.
 * @event lr-close-request - Single cancelable proposal before closing; detail is `{ reason: DialogCloseReason }`.
 *   Covers built-in controls (`'escape'`, `'backdrop'`, `'close-button'`, `'close-action'`),
 *   `hide()`, `open = false`, and `close()`.
 * @event lr-hide - Non-cancelable notification emitted immediately after a close is accepted
 *   (or when an open dialog unmounts); detail is `{ reason: DialogCloseReason }`.
 * @event lr-close - Non-cancelable notification after the close is accepted; detail is
 *   `{ reason: DialogCloseReason }`. Removing an open dialog reports `{ reason: 'unmount' }`.
 *   Events from descendants bubble too: check `event.target === event.currentTarget` when
 *   handling only this dialog's dismissal. Use `lr-close-request` to veto dismissal.
 * @csspart base - Shoelace wrapper alias.
 * @csspart backdrop - The full-viewport scrim behind the panel; also carries `overlay`.
 * @csspart overlay - Shoelace alias on the backdrop.
 * @csspart panel - The dialog panel itself (`role="dialog"` while open); also carries `dialog`.
 *   Shrink-wraps to its
 *   content by default, capped at `--lr-dialog-max-width` (default `32rem` at the `size="m"` tier —
 *   see the `size` property); set
 *   `--lr-dialog-width` for an assertive width instead of only a cap. `--lr-dialog-height` is the
 *   same idea on the block axis: left unset the panel stays content-sized (capped at the
 *   viewport), and set it gives `body` a definite size to fill and scroll within while `header`/
 *   `footer` keep their natural size.
 * @csspart dialog - Web Awesome alias on the panel.
 * @csspart header - The header row, rendered when the `label` slot is filled, `label`/`heading`
 *   is set (and no heading is slotted into the default slot), `header-actions` is filled, and/or
 *   the close button is rendered (`without-close` is not set) — and never when `noHeader` or
 *   `withoutHeader` is set.
 * @csspart heading - The visible title inside `header` (a block wrapper); also carries `title` and
 *   `label`, and owns the configured heading semantics unless opted out or the `label` slot holds
 *   its own heading element.
 * @csspart title - Mapped alias on the visible title.
 * @csspart header-actions - The wrapper around the `header-actions` slot.
 * @csspart close-button - The built-in close button, rendered inside `header`
 *   unless `without-close` is set.
 * @csspart close-button__base - Mapped alias on the close button, on the same node.
 * @csspart close-button__button - Web Awesome-named alias on the close button, on the same node.
 * @csspart close-button-control - Alias on the close button, on the same node. Its background,
 *   radius, hover/press mixes, focus ring and hit-area floor follow the shared `--lr-icon-button-*`
 *   tokens. To resize it, set `--lr-icon-button-size-scope` (or the application-wide
 *   `--lr-theme-icon-button-size`) on this element or an ancestor, not `--lr-icon-button-size`,
 *   which every Lyra element declares again on its own host.
 * @csspart label - Mapped alias on the visible title.
 * @csspart body - The wrapper around the default slot.
 * @csspart footer - The wrapper around the `footer` slot.
 * @cssprop [--lr-dialog-overlay-color=var(--lr-color-overlay)] - Backdrop scrim color.
 * @cssprop [--backdrop-color=var(--lr-color-overlay)] - Mapped alias of `--lr-dialog-overlay-color`; the
 *   `--lr-*` name wins when both are set.
 * @cssprop [--lr-dialog-backdrop-filter=none] - `backdrop-filter` applied to the scrim, for a
 *   frosted-glass treatment over the page behind it.
 * @cssprop [--backdrop-filter=var(--lr-dialog-backdrop-filter,none)] - Mapped backdrop-filter
 *   alias.
 * @cssprop [--width=var(--lr-dialog-width,auto)] - Mapped panel width alias.
 * @cssprop [--spacing=var(--lr-dialog-spacing,var(--lr-space-l))] - Mapped shared region spacing.
 * @cssprop [--header-spacing] - Mapped header padding override.
 * @cssprop [--body-spacing] - Shoelace body padding override.
 * @cssprop [--footer-spacing] - Shoelace footer padding override.
 * @cssprop [--show-duration] - Mapped opening animation duration.
 * @cssprop [--hide-duration] - Mapped closing animation duration.
 * @cssprop [--lr-dialog-width=auto] - Assertive inline size for the panel. Left at `auto` the panel
 *   shrink-wraps to its content.
 * @cssprop [--lr-dialog-max-width=var(--lr-dialog-width, var(--_lr-dialog-max-width))] - Cap on the
 *   panel's inline size. Falls back to `--lr-dialog-width` when that is set, so an assertive width
 *   is not clipped by the tier default; the viewport (`100%`) is always a hard limit on top. The
 *   innermost fallback steps with `size` across the shared six-step ladder (`20rem` at `2xs` up to
 *   `48rem` at `xl`, `32rem` unchanged at the `m` default) -- an inherited or direct value here
 *   still wins outright over every tier.
 * @cssprop [--lr-dialog-height=auto] - Assertive block size for the panel, mirroring
 *   `--lr-dialog-width` on the other axis. Left at `auto` the panel shrink-wraps to its content;
 *   always capped at `100%` (the viewport) like
 *   every other panel dimension. With it set, `body`'s own `flex: 1 1 auto` is what actually gives
 *   slotted content a definite, fillable block size -- `header` and `footer` keep their natural
 *   size and only `body` grows or shrinks into the remaining space. Add `fill-body` to make `body` a
 *   column flex container whose slotted children fill that space.
 * @cssprop [--lr-dialog-max-height=100%] - Cap on the panel's block size, the block-axis twin of
 *   `--lr-dialog-max-width`. The viewport (`100%`) stays a hard limit on top, so a value larger
 *   than the viewport is a no-op.
 * @cssprop [--lr-dialog-viewport-inset=var(--lr-space-l)] - Gap between the viewport edges and the
 *   panel, on all four sides. The device safe-area insets still win wherever they are larger.
 * @cssprop [--lr-dialog-panel-bg=var(--lr-overlay-surface)] - Fill of this panel only. Unlike
 *   `--lr-overlay-surface`, it does not reach the popups, menus and listboxes opened inside the
 *   dialog. The glass surface treatment applies to it in the same way.
 * @cssprop [--lr-dialog-radius=var(--lr-overlay-radius, var(--lr-radius-container))] - Corner radius of this
 *   panel only. Unlike `--lr-overlay-radius`, it does not reach the popups opened inside the dialog.
 * @cssprop [--lr-dialog-color=var(--lr-overlay-color, inherit)] - Text color of the dialog panel.
 * @cssprop [--lr-dialog-divider-color=var(--lr-overlay-border)] - Colour of the header's and footer's
 *   dividing rules. Left unset they follow the panel edge colour.
 * @cssprop [--lr-dialog-header-bg=transparent] - Background of the dialog header row.
 * @cssprop [--lr-dialog-close-color=var(--lr-color-text-quiet)] - Resting foreground colour of the
 *   built-in close button without cascading `--lr-icon-button-color` into slotted body controls.
 * @cssprop [--lr-dialog-close-hover-color=var(--lr-icon-button-color, var(--lr-color-brand))] - Hover and press foreground
 *   colour of the built-in close button.
 * @cssprop [--lr-dialog-close-hover-bg=var(--lr-color-brand-quiet)] - Hover background of the
 *   built-in close button (and base for its press fill).
 * @cssprop [--lr-dialog-close-size=var(--lr-icon-button-size)] - Minimum inline and block size of the
 *   built-in close button, never below 1.5rem, without resizing icon buttons in the body.
 * @cssprop [--lr-dialog-close-radius=var(--lr-overlay-radius, var(--lr-radius-container))] - Corner radius of
 *   the built-in close button. `--lr-icon-button-radius` wins over it.
 * @cssprop [--lr-dialog-header-wrap=wrap] - Flex wrapping (`flex-wrap`) of the dialog header row.
 * @cssprop [--lr-dialog-heading-font-family=var(--lr-font-heading)] - Font family of the visible
 *   header title.
 * @cssprop [--lr-dialog-heading-color=inherit] - Text color of the visible header title.
 * @cssprop [--lr-dialog-heading-font-size=inherit] - Font size of the visible header title.
 * @cssprop [--lr-dialog-heading-font-weight=var(--lr-font-weight-semibold)] - Font weight of the
 *   visible header title.
 * @cssprop [--lr-dialog-heading-letter-spacing=normal] - Letter spacing of the visible header title.
 * @cssprop [--lr-dialog-heading-line-height=inherit] - Line height of the visible header title.
 * @cssprop [--lr-dialog-header-border=var(--lr-border-width-thin) solid var(--lr-dialog-divider-color)] -
 *   Border shorthand of the header's bottom rule; `none` removes it. The footer rule keeps
 *   `--lr-dialog-divider-color`.
 * @cssprop [--lr-dialog-body-overflow=auto] - `overflow` of the body region, for example `hidden`
 *   when slotted content manages its own scrolling.
 * @cssprop [--lr-dialog-spacing=var(--lr-space-l)] - Padding inside the body, and the inline
 *   padding of the header and footer rows.
 * @cssprop [--lr-dialog-spacing-block=var(--lr-space-m)] - Block padding of the header and footer
 *   rows, which are tighter than the body by default.
 * @cssprop [--lr-dialog-panel-duration=var(--lr-duration-base)] - Duration of the panel's
 *   enter/exit animation.
 * @cssprop [--lr-dialog-backdrop-duration=var(--lr-duration-fast)] - Duration of the backdrop's
 *   fade.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-highest)] - Shared floating-surface fill,
 *   on the panel. The same family every anchored popup now reads, so one declaration retints the
 *   dialog and the popups opened from it together; `--lr-dialog-panel-bg` retints the panel alone.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge
 *   colour, on the panel and, unless `--lr-dialog-divider-color` is set, on the header's and
 *   footer's dividing rules.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, on the
 *   panel and on the close button.
 * @cssprop [--lr-overlay-shadow-modal=var(--lr-shadow-xl)] - Elevation of a modal panel. A separate
 *   tier from `--lr-overlay-shadow-anchored`, so raising popups never raises dialogs.
 * @cssprop [--lr-icon-button-radius=var(--lr-overlay-radius, var(--lr-radius-container))] - Corner radius of the close button.
 * @cssprop [--lr-icon-button-bg=transparent] - Background fill of the close button.
 * @cssprop [--lr-icon-button-hover-bg=var(--lr-dialog-close-hover-bg, var(--lr-color-brand-quiet))] - Background
 *   fill of the close button on hover.
 * @cssprop [--lr-icon-button-active-bg] - Background fill of the close button while pressed. Unset, it
 *   is a stronger mix of the hover fill.
 * @cssprop [--lr-icon-button-color=var(--lr-dialog-close-color, var(--lr-color-text-quiet))] - Icon color of the close button.
 * @cssprop [--lr-icon-button-hover-color=var(--lr-dialog-close-hover-color, var(--lr-icon-button-color, var(--lr-color-brand)))] - Icon
 *   color of the close button on hover.
 * @cssprop [--lr-icon-button-active-color] - Icon color of the close button while pressed. Unset, it is
 *   the hover color.
 * @cssprop [--lr-icon-button-border=0] - Complete border shorthand of the close button.
 * @cssprop [--lr-icon-button-hover-border] - Border shorthand of the close button on hover. Unset, the resting border stays.
 * @cssprop [--lr-icon-button-active-border] - Border shorthand of the close button while pressed. Unset, the hover border stays.
 * @status stable
 * @since 4.0.0
 */
export class LyraDialog extends LyraElement<LyraDialogEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    close: LYRA_DEFAULT_close,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    withoutCloseButton: 'withoutClose',
  };

  constructor() {
    super();
    new GlassScrollLayer(this, '[part~="panel"]', () => this.open);
    this.addEventListener('slotchange', this.onLightDomSlotChange);
  }

  static override styles = [LyraElement.styles, styles, nativeModalCarrierStyles];

  private _open = false;

  /**
   * Whether the dialog is open. Assigning it runs the full `lr-show`/`lr-hide` lifecycle, so it
   * stays in sync with `show()`/`hide()`/`close()` and can be vetoed the same way. Markup that
   * renders open from the start emits nothing.
   * @default false
   */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next);
    if (this.openRequest.coalesce(normalized)) return;
    if (normalized === this._open) return;
    // Initial state is silent until a show or close starts a transition that this write must supersede.
    if (!this.hasUpdated && !this.transitionCompletion) {
      this.applyOpenState(normalized);
      return;
    }
    if (normalized) void this.show();
    else void this.close('api');
  }

  /** Visible mapped title. The richer `label` slot wins when both are supplied. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) label = '';

  /** Semantic level of the generated visible title. Use `none` for visual-only text. A direct
   *  light-DOM heading retains its own native/ARIA level; invalid untyped values use level 3. */
  @property({ attribute: 'heading-level', reflect: true, useDefault: true, converter: DIALOG_HEADING_LEVEL })
  headingLevel: LyraHeadingLevel = '3';

  /** Legacy visible title fallback. The richer `label` slot and mapped `label` property win. Has
   *  no effect when a direct light-DOM heading already supplies custom title chrome. */
  @property({ converter: optionalStringConverter }) heading?: string;

  /** Removes the built-in close (X) button from the header row. Without it the button renders
   *  (creating the header row, with no heading text, if `label` and `heading` are unset), wired to
   *  the same `close()` path Escape/backdrop-dismiss already use, with reason `'close-button'`. */
  @property({ type: Boolean, attribute: 'without-close', reflect: true })
  withoutClose = false;

  /** Removes the built-in close (X) button from the header row. @deprecated Use `without-close`. */
  @property({ type: Boolean, attribute: 'without-close-button' })
  withoutCloseButton = false;

  /** Suppresses the header row entirely, whatever `heading`, the close button, the `label` slot or the
   *  `header-actions` slot would otherwise render. For a dialog that owns its own chrome. This is
   *  Web Awesome's spelling (`wa-dialog`'s `without-header`); `noHeader` below is Shoelace's. Both
   *  are current upstream names, both are read, and neither is deprecated. */
  @property({ type: Boolean, attribute: 'without-header', reflect: true }) withoutHeader = false;

  /** Shoelace's spelling (`sl-dialog`'s `no-header`) for suppressing the header row, read alongside
   *  Web Awesome's `withoutHeader` above so a consumer arriving from either upstream finds their
   *  own attribute working. Neither is deprecated. */
  @property({ type: Boolean, attribute: 'no-header', reflect: true }) noHeader = false;

  /** Makes the `body` part a column flex container whose slotted children grow into the remaining
   *  block space, so a chart, preview or editor fills a dialog sized with `--lr-dialog-height` (or
   *  an `lr-drawer` panel) without `::part(body)` overrides. Every default-slot element shares that
   *  space; wrap several in one element, or set `flex: none` on the ones that should keep their
   *  natural size. */
  @property({ type: Boolean, attribute: 'fill-body', reflect: true }) fillBody = false;

  /** Opt-in full-screen layout for narrow viewports. While the viewport is at most `40rem` wide
   *  the panel drops its viewport inset, corner radius and size caps and fills the viewport,
   *  carrying the device safe-area insets as its own padding; at wider viewports it renders exactly
   *  as without the attribute. The breakpoint is evaluated with `matchMedia()` and followed live
   *  while the dialog is connected. */
  @property({ type: Boolean, attribute: 'fullscreen-narrow', reflect: true }) fullscreenNarrow = false;

  /** SSR hint that keeps the footer wrapper rendered before slot assignment is observable. */
  @property({ type: Boolean, attribute: 'with-footer', reflect: true }) withFooter = false;

  /** Visual width tier for the panel, on the library's shared six-step size ladder. `'m'` (the
   *  default) is this component's pre-existing behaviour, unchanged: an unset panel still caps at
   *  `--lr-dialog-max-width`'s literal `32rem` default. Every other tier scales that same cap, from
   *  a compact `20rem` at `2xs` up to a roomy `48rem` at `xl`; an explicit `--lr-dialog-width` or
   *  `--lr-dialog-max-width` override still wins over any tier. */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Host-level `aria-label` override for the panel's accessible name — wins by attribute
   *  presence, including an explicitly empty value (a whitespace-only one counts as absent), over
   *  every other naming source (a slotted heading, the `label` slot, `heading`, the `label`
   *  property) without suppressing visible heading chrome. See the class doc for
   *  the full precedence order. Set as a plain `aria-label` attribute on `<lr-dialog>` itself, not
   *  a public JS property. */
  @property({ attribute: 'aria-label' }) private hostAriaLabel: string | null = null;

  /** Dismisses the dialog on a backdrop click. Opt-in and `false` by default, matching
   *  `wa-dialog`. */
  @property({ type: Boolean, attribute: 'light-dismiss' }) lightDismiss = false;

  /**
   * Persistent focus-return target for every close (Escape, backdrop, the close button, `close()`,
   * `hide()`, `open = false`), for a dialog opened from an element that will not be able to take
   * focus back -- a menu item hidden once its menu closes, a row removed by the action the dialog
   * confirms. It replaces the element that held focus when the dialog opened as the target and
   * writes no ARIA on the element. A per-call `show({ returnFocusTo })` wins over it for that
   * opening. Pass a callback to look up a replacement during focus return. It is called when
   * returning focus, including when a deferred retry is needed. A missing result or a target
   * that is disconnected, disabled, inert or otherwise unfocusable at close
   * falls back to the element that held focus at opening. Persists across close and reconnect;
   * `null` (the default) keeps the opener as the only target.
   * @default null
   */
  @property({ attribute: false }) returnFocusTo: FocusReturnTarget | null = null;

  /** Releases the `fullscreen-narrow` breakpoint listener; set only while one is attached. */
  private releaseFullscreenQuery?: () => void;

  /** Server-rendering hint: set it when a `label` slot child is provided so the server markup
   * already carries the titled header before hydration. In the browser only the real label
   * content decides, so a `with-label` dialog with no label renders no empty heading. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;

  @state() private hasFooterSlot = false;
  @state() private hasLabelSlot = false;
  @state() private hasHeaderActionsSlot = false;
  @state() private headingText?: string;
  private hasDirectHeading = false;

  private overlay?: OverlayHandle;
  /** Whatever held focus outside this dialog when it opened -- the deferred focus return's target. */
  private focusReturnOpener: HTMLElement | null = null;
  /** The per-call `show({ returnFocusTo })` of the current opening. Wins over the `returnFocusTo`
   *  property and is cleared whenever the dialog closes -- see `restoreFocusTarget()`. */
  private callReturnFocusTo?: FocusReturnTarget;
  /** The pending close's `lr-after-hide` settle, awaited by the deferred focus return. */
  private hideSettled?: Promise<void>;
  private readonly nativeModal = new NativeModalCarrier(this, {
    onCancel: (event) => this.onNativeCancel(event),
    onUnexpectedClose: () => {
      if (!this.open || !this.modalSurface) return;
      void this.close('api');
      if (this.open) this.enterTopLayer();
    },
  });
  private readonly modalPresentation = new ModalSurfaceController(this, this.nativeModal);
  /** Set by `deactivateOverlay()` when a close defers releasing the scroll lock. Flushed once the
   *  exit animation actually finishes (`settleTransition()`'s `'lr-after-hide'` branch), or right
   *  away on disconnect/reopen, since nothing is left to visually protect in either case. */
  private pendingScrollLockRelease?: () => void;
  /** Read in `willUpdate()` for the lock the same update takes. */
  private scrollbarWidth?: number;
  private readonly hostDescription = new HostDescription(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[role="dialog"]'),
  );
  private _panelEl?: HTMLElement;
  private _bodyEl?: HTMLElement;
  private bodyFocusable = false;
  private q<T extends Element>(s: string): T | null {
    return this.renderRoot?.querySelector<T>(s) ?? null;
  }
  private get panelEl(): HTMLElement | null {
    const cached = this._panelEl;
    if (cached && this.renderRoot?.contains(cached)) return cached;
    return (this._panelEl = this.q<HTMLElement>('[part~="panel"]') ?? undefined) ?? null;
  }
  private get bodyEl(): HTMLElement | null {
    const cached = this._bodyEl;
    if (cached && this.renderRoot?.contains(cached)) return cached;
    return (this._bodyEl = this.q<HTMLElement>('[part="body"]') ?? undefined) ?? null;
  }
  private get backdropEl(): HTMLElement | null {
    return this.q<HTMLElement>('[part~="backdrop"]');
  }
  private readonly headingObserver = new DialogHeadingObserver(
    this,
    () => this.open,
    () => {
      this.detectLightDomChrome();
      this.onLabelSlotChange();
      if (this.open) this.requestBodyTabIndex();
      else if (this.bodyFocusable) this.syncBodyTabIndex();
    },
  );
  private readonly bodyOverflowObserver = new DialogBodyOverflowObserver(
    this,
    () => this.open,
    () => this.syncBodyTabIndex(),
    () => this.requestBodyTabIndex(),
  );
  private readonly bodyPassKey = {};
  /** Defer mounting the dialog's shadow tree while closed until first open (unless SSR hints
   *  request initial header/footer markup); once opened, keep the lightweight shell across toggles
   *  so repeated open/close cycles never churn DOM nodes. */
  private hasOpened = false;
  /** Invalidates any in-flight `lr-after-show`/`lr-after-hide` wait, so a lifecycle interrupted by
   *  the opposite transition (or by a disconnect) never announces a completion that never
   *  happened. */
  private transitionToken = 0;
  /** Bumped on every connect and disconnect, so a queued removal check acts only for the latest. */
  private connectionGeneration = 0;
  private transitionCompletion?: { opening: boolean; promise: Promise<void> };
  private readonly openRequest = new ModalOpenRequest();
  /** Counts openings, so that a listener of a close cannot make it report on a later opening. */
  private openings = 0;
  private transitionAnimations: Animation[] = [];
  private initialFocusDecision?: boolean;
  private readonly headingId = nextId('dialog-heading');
  private externalModalDepth = 0;

  /** Shoelace-compatible modal controller. External activation suspends this dialog's focus/Escape
   * ownership without changing its logical `open` state; deactivation restores it. */
  modal: LyraDialogModalController = {
    activateExternal: () => {
      this.externalModalDepth++;
      if (this.externalModalDepth === 1) this.overlay?.suspend();
    },
    deactivateExternal: () => {
      if (this.externalModalDepth === 0) return;
      this.externalModalDepth--;
      if (this.externalModalDepth === 0 && this.open && this.modalSurface) {
        this.overlay?.resume();
        queueMicrotask(() => this.focusInitial());
      }
    },
  };

  /** Drawer overrides this for its nonmodal `contained` mode. */
  protected get modalSurface(): boolean {
    return true;
  }

  /** The `data-*` attribute that addresses this overlay declaratively; drawer answers `'drawer'`. */
  protected get declarativeKind(): 'dialog' | 'drawer' {
    return 'dialog';
  }

  private releaseDeclarativeActions?: () => void;

  /** Follows the `fullscreen-narrow` breakpoint while connected, mirroring the match onto the
   *  internal `data-fullscreen` host attribute the stylesheet keys off. */
  private syncFullscreenQuery(): void {
    this.releaseFullscreenQuery?.();
    this.releaseFullscreenQuery = undefined;
    // Server rendering has no owner document or viewport; the breakpoint is evaluated on the client.
    const view = this.ownerDocument?.defaultView;
    if (!this.fullscreenNarrow || !this.isConnected || typeof view?.matchMedia !== 'function') {
      if (this.hasAttribute('data-fullscreen')) this.removeAttribute('data-fullscreen');
      return;
    }
    const query = view.matchMedia(FULLSCREEN_NARROW_QUERY);
    const apply = (): void => {
      this.toggleAttribute('data-fullscreen', query.matches);
    };
    query.addEventListener('change', apply);
    this.releaseFullscreenQuery = () => query.removeEventListener('change', apply);
    apply();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.open) this.hasOpened = true;
    if (changed.has('fullscreenNarrow')) this.syncFullscreenQuery();
    if (!this.hasUpdated) {
      // A hydrating first render must reproduce the server markup, which never saw the light DOM;
      // the seed then re-reads the children right after it, so an empty footer hides after hydration.
      this.seedFirstRenderState(() => {
        if (this.open || this.withLabel || this.withFooter) this.detectLightDomChrome();
        this.requestUpdate();
      });
    } else if (changed.has('open') && this.open) {
      this.detectLightDomChrome();
    }
    if (this.open && (changed.has('open') || changed.has('contained'))) {
      this.nativeModal.prepare(this.modalSurface);
    }
    // A nonmodal surface promoted to modal while open starts trapping focus now: whatever held
    // focus outside it at this moment is what the eventual close returns to.
    if (this.open && !changed.has('open') && changed.has('contained') && this.modalSurface && this.hasUpdated) {
      this.focusReturnOpener = captureFocusReturnOpener(this) ?? this.focusReturnOpener;
    }
    // A close in this same update consumes the return target during deactivation below.
    if (changed.has('returnFocusTo') && this.overlay?.isActive()) {
      this.overlay.updateRestoreFocusTo(this.restoreFocusTarget() ?? this.focusReturnOpener);
    }
    if (changed.has('open')) {
      this.flushPendingScrollLockRelease();
      if (this.open) {
        // Read while the page is still laid out: after the render below it would force one layout.
        if (this.modalSurface && this.isConnected) this.scrollbarWidth = scrollbarWidthOf(this.ownerDocument);
        cancelDeferredFocusReturn(this);
        // Reopened by a listener of its own close, the dialog holds the focus and keeps its opener.
        this.focusReturnOpener = captureFocusReturnOpener(this) ?? this.focusReturnOpener;
      } else {
        const doc = this.ownerDocument;
        const active = activeFocusFromHost(this);
        const explicit = this.explicitReturnFocusTarget();
        const focusInside = active !== null && composedContains(this, active);
        // Focus already moved to a connected control outside the closing surface (for example by a
        // synchronous close listener, or while using a nonmodal contained drawer) must stay there.
        // Only an explicit return target still redirects focus sitting on the original opener.
        // Style is read last, and not at all for focus inside: that is returned either way.
        const preserveExternalFocus =
          !focusInside &&
          active !== null &&
          active !== doc.body &&
          active !== doc.documentElement &&
          active.isConnected &&
          !(explicit !== undefined && active === this.focusReturnOpener) &&
          isComposedFocusAvailable(active);
        const keepPresentation = this.hasAttribute('data-closing');
        const releaseAfterDeactivate = !keepPresentation && !this.nativeModal.requested;
        if (keepPresentation) this.modalPresentation.beginClose();
        else if (!releaseAfterDeactivate) this.leaveTopLayer();
        const hadOverlay = this.overlay !== undefined;
        // A nonmodal surface has no overlay stack entry, so focus inside it is returned below.
        const returnsFocus = !preserveExternalFocus && (hadOverlay || focusInside);
        // Defer scroll-lock release past focus return so clearing `:root` overflow does not force
        // a full-document style recalculation inside `checkVisibility()` before focus restores.
        this.pendingScrollLockRelease = this.deactivateOverlay({
          deferScrollLockRelease: true,
          ...(preserveExternalFocus ? { restoreFocus: false } : {}),
        });
        if (releaseAfterDeactivate) this.leaveTopLayer();
        if (!keepPresentation) this.flushPendingScrollLockRelease();
        const opener = this.focusReturnOpener;
        this.focusReturnOpener = null;
        this.callReturnFocusTo = undefined;
        if (!hadOverlay && returnsFocus) {
          const explicitEl = this.usableExplicitTarget(explicit);
          const removedTarget =
            (isHtmlElement(explicit) && !explicit.isConnected ? explicit : null) ??
            (opener && !opener.isConnected ? opener : null);
          if (!focusFirstAvailable([explicitEl, opener, ...closedOverlayTargetsFor(opener)])) {
            if (removedTarget) focusFirstAvailable(targetNearRemoved(removedTarget, this));
          }
        }
        // Keep the synchronous timing for an available target and look again after the close has
        // settled: a host reacting to the close can still disable, remove or blur the target,
        // dropping focus after it landed. Survives transient host removal once settled closed.
        if (returnsFocus && (opener || explicit) && this.isConnected) {
          const landed = activeFocusFromHost(this);
          scheduleDeferredFocusReturn({
            host: this,
            candidates: () => [
              this.usableExplicitTarget(explicit) ??
                (isHtmlElement(explicit) && !explicit.isConnected ? explicit : null),
              opener,
            ],
            settled: this.hideSettled,
            isCurrent: () => !this.open,
            landedIsFallback: landed !== active,
            surviveDisconnect: true,
          });
        }
      }
      this.hideSettled = undefined;
    }
  }

  /** Releases a scroll lock held past its close so a component's own exit animation can finish
   *  first. Safe to call unconditionally -- a no-op once already flushed or when nothing is
   *  pending. */
  private flushPendingScrollLockRelease(): void {
    const release = this.pendingScrollLockRelease;
    this.pendingScrollLockRelease = undefined;
    release?.();
  }

  /** A host description is part of the dialog, so an update waits for the code that forwards it. */
  protected override scheduleUpdate(): void | Promise<unknown> {
    const pending = this.hostDescription.pending();
    if (pending) return pending.then(() => super.scheduleUpdate());
    return super.scheduleUpdate();
  }

  // Runs after render so the manager can resolve the panel and its composed
  // focus targets, including controls projected through either slot.
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('open')) this.armHeadingObserver();
    this.hostDescription.sync();
    const opening = changed.has('open') && this.open && this.isConnected;
    const native = opening && this.modalSurface && this.nativeModal.requested;
    const presents = opening && this.modalSurface;
    // Avoid synchronous forced layout on open: body scrollability is observed via ResizeObserver
    // (or the shared layout pass fallback when unavailable), promoting panel fallback focus onto
    // the scrollable body if it overflows. Closing only clears `tabIndex` with zero layout reads.
    if (!this.open) {
      if (this.bodyFocusable) this.syncBodyTabIndex();
    } else if (!opening) {
      this.requestBodyTabIndex();
    }
    if (presents) {
      const fresh = !this.overlay?.isActive();
      if (fresh) this.activateOverlay();
      else if (this.externalModalDepth === 0) this.overlay?.resume();
      this.modalPresentation.show();
      if (native && fresh && this.externalModalDepth === 0) this.overlay?.resume();
    }
    this.releaseOpening?.();
    this.releaseOpening = undefined;
    this.scrollbarWidth = undefined;
    this.armBodyOverflowObserver();
    if (opening) {
      if (this.modalSurface) this.focusInitial();
      if (this.hasDirectHeading) {
        queueMicrotask(() => {
          if (this.open && this.isConnected) this.detectLightDomChrome();
        });
      }
    }
  }

  private releaseOpening: (() => void) | undefined;

  private bindDeclarativeActions(): void {
    this.releaseDeclarativeActions?.();
    this.releaseDeclarativeActions = registerDeclarativeOverlay(this, {
      kind: () => this.declarativeKind,
      open: () => void this.show(),
      close: () => void this.close('close-action'),
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const generation = ++this.connectionGeneration;
    this.bindDeclarativeActions();
    this.releaseOpening?.();
    this.releaseOpening = this.hasUpdated ? undefined : trackOpeningModal(this, () => this.open && this.modalSurface);
    this.syncFullscreenQuery();
    if (this.open) this.armHeadingObserver();
    if (this.hasUpdated) this.hostDescription.sync();
    if (!this.open && this.bodyFocusable) this.syncBodyTabIndex();
    if (this.open) this.armBodyOverflowObserver();
    // A reconnect (e.g. a drag-and-drop reparent keeping this same element
    // instance) fires disconnectedCallback then connectedCallback
    // synchronously with no update in between, so willUpdate never reruns to
    // notice `open` is still true -- restore the scroll lock/trap it dropped.
    // Top-layer membership is dropped by the browser itself on removal, so it is re-established
    // here too.
    if (this.hasUpdated && this.open) {
      let deferPresentation = false;
      if (this.modalSurface) {
        const wasRequested = this.nativeModal.requested;
        this.nativeModal.prepare(true);
        deferPresentation = this.nativeModal.requested !== wasRequested;
        if (this.overlay?.isActive()) {
          if (this.externalModalDepth === 0) this.overlay.resume();
        } else {
          this.activateOverlay();
        }
        if (deferPresentation) this.requestUpdate();
        else this.enterTopLayer();
      }
      if (deferPresentation) {
        void this.updateComplete.then(() => {
          if (generation !== this.connectionGeneration || !this.open || !this.isConnected) return;
          this.detectLightDomChrome();
          if (this.modalSurface) {
            this.enterTopLayer();
            this.syncBodyTabIndex();
            this.focusInitial();
          }
        });
      } else {
        queueMicrotask(() => {
          if (generation !== this.connectionGeneration || !this.open || !this.isConnected) return;
          this.detectLightDomChrome();
          if (this.modalSurface) this.focusInitial();
        });
      }
    }
  }

  override disconnectedCallback(): void {
    this.releaseOpening?.();
    this.releaseOpening = undefined;
    this.releaseDeclarativeActions?.();
    this.releaseDeclarativeActions = undefined;
    this.releaseFullscreenQuery?.();
    this.releaseFullscreenQuery = undefined;
    if (this.hasAttribute('data-fullscreen')) this.removeAttribute('data-fullscreen');
    this.resetHeadingObserver();
    this.disposeBodyOverflowObserver();
    super.disconnectedCallback();
    const preserveSurviving = !this.open;
    this.modalPresentation.disconnect({ preserveSurviving });
    this.overlay?.suspend();
    cancelDeferredFocusReturn(this, { preserveSurviving });
    // Transient exit-animation state never survives a detach: a reattached dialog re-runs its
    // own lifecycle from scratch, and a pending after-event must not fire for a transition the
    // element is no longer part of. A scroll lock held past `willUpdate` to survive that
    // now-abandoned animation has nothing left to visually protect either -- release it here
    // rather than leaving it stranded forever (settleTransition()'s own release never runs, since
    // the bumped token makes it return before reaching its `'lr-after-hide'` branch).
    this.transitionToken++;
    this.flushPendingScrollLockRelease();
    this.cancelTransitionAnimations();
    if (this.hasAttribute('data-closing')) this.removeAttribute('data-closing');
    // A same-turn move can run the queued connectedCallback *inside* this teardown: the overlay
    // suspend above restores the host's inline stack style, and that [CEReactions] write flushes
    // the host's pending reactions. The reconnect has then already restored the open surface and
    // armed its own generation-guarded presentation, which a removal check here would cancel.
    if (this.open && !this.isConnected) {
      // A reparent (drag-and-drop moving this same element instance to a new
      // parent) fires disconnectedCallback immediately followed by a
      // synchronous connectedCallback, with no turn of the event loop in
      // between -- deferring this check a microtask lets that case
      // short-circuit here once isConnected is true again, so only a genuine
      // removal (the element still disconnected once microtasks flush) ever
      // reaches the assignment below. Without this, removing an open dialog
      // any way other than its own close() (a consumer's own DOM cleanup, a
      // parent re-render that drops it, etc.) never fires
      // `lr-close`, so e.g. confirm()'s returned promise hangs forever.
      // Only the latest disconnect decides: removing, re-adding and removing again in one turn
      // queues one check per removal, and the earlier ones must not announce a second hide.
      const generation = ++this.connectionGeneration;
      queueMicrotask(() => {
        if (generation !== this.connectionGeneration) return;
        if (!this.isConnected && this.open) {
          // A detached surface owns nothing in the document meanwhile: release its stack entry and
          // rendered-state tracking before settling the non-cancelable unmount lifecycle.
          this.deactivateOverlay({ restoreFocus: false });
          this.applyOpenState(false);
          const openings = this.openings;
          this.emit('lr-hide', { reason: 'unmount' });
          if (openings === this.openings) this.emit('lr-close', { reason: 'unmount' });
          if (openings === this.openings) this.emit('lr-after-hide');
        }
      });
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    cancelDeferredFocusReturn(this);
    this.hostDescription.adopted();
    this.releaseDeclarativeActions?.();
    this.releaseDeclarativeActions = undefined;
    this.syncFullscreenQuery();
    this.resetHeadingObserver();
    this.disposeBodyOverflowObserver();
    if (this.isConnected) {
      this.bindDeclarativeActions();
      if (this.open) {
        this.armHeadingObserver();
        this.armBodyOverflowObserver();
        this.syncBodyTabIndex();
      } else if (this.bodyFocusable) {
        this.syncBodyTabIndex();
      }
    }
  }

  private armHeadingObserver(): void {
    this.headingObserver.arm();
  }

  private resetHeadingObserver(): void {
    this.headingObserver.reset();
  }

  /** Keep the scroll surface in native sequential focus order only while it has scrollable content. */
  private syncBodyTabIndex(): void {
    if (!this.open) {
      if (!this.bodyFocusable) return;
      this.bodyFocusable = false;
      const body = this.bodyEl;
      if (body && body.tabIndex !== -1) body.tabIndex = -1;
      return;
    }
    const body = this.bodyEl;
    if (body) this.applyBodyTabIndex(body, this.bodyOverflows(body));
  }

  /** {@link syncBodyTabIndex} before the next paint, with one layout for every element that asks. */
  private requestBodyTabIndex(): void {
    const doc = this.ownerDocument;
    requestLayoutPass(doc, this.bodyPassKey, () => {
      const body = this.bodyEl;
      const current = (): boolean =>
        this.open && this.isConnected && this.ownerDocument === doc && this.bodyEl === body;
      if (!body || !current()) return undefined;
      const overflowing = this.bodyOverflows(body);
      return () => { if (current()) this.applyBodyTabIndex(body, overflowing); };
    });
  }

  private bodyOverflows(body: HTMLElement): boolean {
    const vOverflow = body.scrollHeight > body.clientHeight + 1 && body.scrollHeight > 0;
    const hOverflow = body.scrollWidth > body.clientWidth + 1 && body.scrollWidth > 0;
    if (!vOverflow && !hOverflow) return false;
    const style = this.ownerDocument?.defaultView?.getComputedStyle(body);
    const scrolls = (v: string | undefined): boolean => v === 'auto' || v === 'scroll';
    return (vOverflow && scrolls(style?.overflowY)) || (hOverflow && scrolls(style?.overflowX));
  }

  private applyBodyTabIndex(body: HTMLElement, overflowing: boolean): void {
    const wasFocusable = this.bodyFocusable;
    this.bodyFocusable = overflowing;
    const next = overflowing ? 0 : -1;
    if (body.tabIndex !== next) body.tabIndex = next;
    // Initial focus landed on the panel fallback before the async ResizeObserver pass revealed
    // that the body overflows; promote focus to the scrollable body unless the user moved it or
    // vetoed automatic initial focus.
    if (
      overflowing &&
      !wasFocusable &&
      this.open &&
      this.isConnected &&
      this.modalSurface &&
      this.initialFocusDecision !== false &&
      activeFocusFromHost(this) === this.panelEl
    ) {
      body.focus();
    }
  }

  private armBodyOverflowObserver(): void {
    this.bodyOverflowObserver.arm(this.bodyEl, this.defaultSlotElements(), this.defaultSlotNodes());
  }

  private disposeBodyOverflowObserver(): void {
    this.bodyOverflowObserver.dispose();
  }

  private defaultSlotElements(): Element[] {
    return this.q<HTMLSlotElement>('[part="body"] slot:not([name])')?.assignedElements({ flatten: true }) ?? [];
  }

  private defaultSlotNodes(): Node[] {
    return this.q<HTMLSlotElement>('[part="body"] slot:not([name])')?.assignedNodes({ flatten: true }) ?? [];
  }

  private onDefaultSlotChange = (): void => {
    this.detectLightDomChrome();
    if (this.open) {
      if (this.bodyOverflowObserver.arm(this.bodyEl, this.defaultSlotElements(), this.defaultSlotNodes()) === 'nodes-changed') {
        this.requestBodyTabIndex();
      }
    } else if (this.bodyFocusable) {
      this.syncBodyTabIndex();
    }
  };

  /** Whether the last render saw a heading element in the `label` slot. */
  private slottedLabelHeading = false;

  private onLabelSlotChange = (): void => {
    if (slotHoldsHeading(this, 'label') !== this.slottedLabelHeading) this.requestUpdate();
    if (this.open) this.armHeadingObserver();
  };

  // Reads the light-DOM `slot` attribute directly rather than the live `assignedElements()`
  // snapshot: WebKit has been observed reporting the latter transiently empty for an unrelated
  // forwarding-slot chain nested inside the assigned element, even though the assigned child's own `slot` attribute never changed.
  private onFooterSlotChange = (): void => {
    this.hasFooterSlot = this.hasNamedSlotContent('footer');
  };

  // Only direct children are scanned -- a heading nested several layers deep
  // (or inside a slotted custom element's own shadow root) is left to the
  // consumer to label explicitly via `label` instead. Same depth limit
  // lr-widget applies to its own actions-slot presence check. Slot assignment
  // changes and light-DOM character mutations both feed this method so the
  // copied shadow-owner name never becomes stale. The named-slot children are read here
  // rather than from a slotchange handler because the slots they target only exist once the
  // header row is rendered, and the header row's existence depends on this very answer.
  private slotHasContent(el: Element): boolean {
    return !isSlotElement(el) || hasRealContent(el.assignedNodes({ flatten: true }));
  }

  private detectLightDomChrome(): void {
    let heading: HTMLElement | undefined;
    let hasLabelSlot = false;
    let hasHeaderActionsSlot = false;
    let hasFooterSlot = false;
    for (const el of this.children) {
      const slot = attributeOf(el, 'slot');
      if (slot === null) {
        if (!heading && matchesOf(el, DIALOG_HEADING_SELECTOR)) heading = el as HTMLElement;
      } else if (slot === 'label') {
        if (!hasLabelSlot && this.slotHasContent(el)) hasLabelSlot = true;
      } else if (slot === 'header-actions') {
        if (!hasHeaderActionsSlot && this.slotHasContent(el)) hasHeaderActionsSlot = true;
      } else if (slot === 'footer') {
        if (!hasFooterSlot && this.slotHasContent(el)) hasFooterSlot = true;
      }
    }
    this.hasDirectHeading = heading !== undefined;
    const headingLabel = heading ? (attributeOf(heading, 'aria-label') ?? '') : '';
    if (!heading || isTextExcluded(heading)) this.headingText = undefined;
    else this.headingText = headingLabel.trim() ? headingLabel : headingText(heading) || undefined;
    this.hasLabelSlot = hasLabelSlot;
    this.hasHeaderActionsSlot = hasHeaderActionsSlot;
    this.hasFooterSlot = hasFooterSlot;
  }

  /** Whether a direct child fills the named slot. */
  private hasNamedSlotContent(name: string): boolean {
    for (const el of this.children) {
      if (attributeOf(el, 'slot') === name && this.slotHasContent(el)) return true;
    }
    return false;
  }

  /** Content forwarded through a wrapper's `<slot>` child changes without touching this element's
   *  own children, and the title and actions slots it may fill are not rendered until it does. The
   *  forwarding slot's `slotchange` bubbles to this host from the light tree either way. */
  private onLightDomSlotChange = (event: Event): void => {
    if ((event.target as Node | null)?.parentNode !== this) return;
    this.updateBrowserDerivedState(() => {
      this.detectLightDomChrome();
    });
  };

  /**
   * Open the dialog. Emits `lr-show` first — a listener calling `preventDefault()` leaves the
   * dialog closed and the `open` attribute untouched — then `lr-after-show` once the enter
   * animation has finished.
   *
   * `options.returnFocusTo` names where every close returns focus for this opening only -- for a
   * dialog opened from an element that will not be focusable when it closes, such as a menu item.
   * Use a callback to find a replacement at close. This option wins over the `returnFocusTo`
   * property for this opening and writes no ARIA on the target. Passed while already open, it
   * re-targets the pending close, and an explicit `null` clears it back to the property or the
   * opener. A later bare `show()` uses the property or the opener.
   */
  show(options?: { returnFocusTo?: FocusReturnTarget | null | undefined }): Promise<void> {
    const returnFocusTo = options?.returnFocusTo ?? undefined;
    if (this.openRequest.coalesce(true)) return this.transitionCompletion?.promise ?? Promise.resolve();
    if (this._open) {
      // An explicit `returnFocusTo` re-targets this opening, and an explicit `null` clears it back
      // to the property or the opener; an omitted option leaves the current target alone.
      if (options && 'returnFocusTo' in options) {
        this.callReturnFocusTo = returnFocusTo;
        this.overlay?.updateRestoreFocusTo(this.restoreFocusTarget() ?? this.focusReturnOpener);
      }
      return this.transitionCompletion?.opening ? this.transitionCompletion.promise : Promise.resolve();
    }
    const wasConnected = this.isConnected;
    const startDocument = this.ownerDocument;
    const finish = this.beginPreflight(true);
    const prevented = this.emit('lr-show', null, { cancelable: true }).defaultPrevented;
    // A listener that removed the dialog, or moved it to another document, ends this opening.
    const interrupted =
      this.openRequest.superseded(true) ||
      (wasConnected && (!this.isConnected || this.ownerDocument !== startDocument));
    this.openRequest.finish();
    if (prevented || interrupted) {
      this.syncOpenAttribute();
      return finish();
    }
    this.callReturnFocusTo = returnFocusTo;
    this.cancelTransitionAnimations();
    if (this.hasAttribute('data-closing')) this.removeAttribute('data-closing');
    this.applyOpenState(true);
    return finish(this.settleTransition('lr-after-show'));
  }

  /**
   * Close the dialog with reason `'api'`. Identical to `close()`; it exists so every Lyra overlay
   * exposes the same `show()`/`hide()`/`open` surface.
   */
  hide(): Promise<void> {
    return this.close('api');
  }

  /**
   * Close the dialog and return focus to whatever had it before the dialog
   * opened. `reason` is forwarded as `lr-close-request`, `lr-hide`, and `lr-close`
   * detail.reason -- built-in triggers pass `'escape'`/`'backdrop'`/`'close-button'`/
   * `'close-action'`; a consumer's own close affordance (e.g. a footer Cancel button) should
   * call this directly with its own reason string, so every dismissal path
   * funnels through the same event instead of the consumer having to also
   * toggle `open` itself. `lr-close-request` is the single cancelable veto; vetoing it stops
   * `lr-hide`, `lr-close`, and `lr-after-hide` from being emitted at all.
   */
  close(reason: DialogCloseReason = 'api'): Promise<void> {
    if (this.openRequest.coalesce(false)) return this.transitionCompletion?.promise ?? Promise.resolve();
    if (!this._open) return this.transitionCompletion?.opening === false ? this.transitionCompletion.promise : Promise.resolve();
    const finish = this.beginPreflight(false);
    if (
      this.emit('lr-close-request', { reason }, { cancelable: true }).defaultPrevented ||
      this.openRequest.superseded(false)
    ) {
      this.openRequest.finish();
      this.syncOpenAttribute();
      return finish();
    }
    this.openRequest.finish();
    this.cancelTransitionAnimations();
    if (this.isConnected && !prefersReducedMotion(this)) this.setAttribute('data-closing', '');
    this.applyOpenState(false);
    const settled = this.settleTransition('lr-after-hide');
    this.hideSettled = settled;
    const openings = this.openings;
    this.emit('lr-hide', { reason });
    // A listener that reopened the dialog owns the state now: reporting a close would be wrong.
    if (openings === this.openings) this.emit('lr-close', { reason });
    return finish(settled);
  }

  private beginPreflight(open: boolean): (transition?: Promise<void>) => Promise<void> {
    let settle!: (transition?: Promise<void>) => void;
    const completion = new Promise<void>(resolve => { settle = resolve; });
    const previous = this.transitionCompletion;
    this.transitionCompletion = { opening: open, promise: completion };
    this.openRequest.begin(open);
    return transition => {
      if (!transition && this.transitionCompletion?.promise === completion) this.transitionCompletion = previous;
      settle(transition);
      return completion;
    };
  }

  private applyOpenState(next: boolean): void {
    const old = this._open;
    this._open = next;
    if (next) {
      this.initialFocusDecision = undefined;
      this.openings += 1;
    }
    this.requestUpdate('open', old);
  }

  /** A vetoed transition must leave the reflected attribute agreeing with the property. Lit only
   *  reflects properties it saw change, and an attribute a consumer wrote by hand (or a Lit
   *  `?open=` binding wrote) is already on the element by the time the veto is known. */
  private syncOpenAttribute(): void {
    this.toggleAttribute('open', this._open);
  }

  protected panelAnimationName(showing: boolean): string {
    return showing ? 'dialog.show' : 'dialog.hide';
  }

  protected overlayAnimationName(showing: boolean): string {
    return showing ? 'dialog.overlay.show' : 'dialog.overlay.hide';
  }

  protected panelAnimationSpec(showing: boolean): RegisteredAnimationSpec {
    const frames = [
      { opacity: 0, transform: 'translateY(calc(-1 * var(--lr-size-0-5rem)))' },
      { opacity: 1, transform: 'translateY(0)' },
    ];
    return {
      keyframes: showing ? frames : frames.reverse(),
      holdWhilePressed: showing,
      durationProperties: [
        showing ? '--show-duration' : '--hide-duration',
        '--lr-dialog-panel-duration',
        '--lr-duration-base',
      ],
      easingProperties: ['--lr-easing-standard'],
    };
  }

  protected overlayAnimationSpec(showing: boolean): RegisteredAnimationSpec {
    const frames = [{ opacity: 0 }, { opacity: 1 }];
    return {
      keyframes: showing ? frames : frames.reverse(),
      durationProperties: [
        showing ? '--show-duration' : '--hide-duration',
        '--lr-dialog-backdrop-duration',
        '--lr-duration-fast',
      ],
      easingProperties: ['--lr-easing-standard'],
    };
  }

  private cancelTransitionAnimations(): void {
    for (const animation of this.transitionAnimations) animation.cancel();
    this.transitionAnimations = [];
  }

  /** Resolves once the registry-backed panel/backdrop animation has finished, then emits the
   * matching `lr-after-*` event. A `null` registration intentionally skips native motion but
   * retains the same event and promise lifecycle. */
  private async settleTransition(event: 'lr-after-show' | 'lr-after-hide'): Promise<void> {
    const token = ++this.transitionToken;
    await this.updateComplete;
    if (this.transitionToken !== token) return;
    if (this.isConnected && !prefersReducedMotion(this)) {
      const panel = this.panelEl;
      const backdrop = this.backdropEl;
      const showing = event === 'lr-after-show';
      const requests: RegisteredAnimationRequest[] = [];
      if (panel) requests.push({ target: panel, animationName: this.panelAnimationName(showing), spec: this.panelAnimationSpec(showing) });
      if (backdrop && this.modalSurface) {
        requests.push({ target: backdrop, animationName: this.overlayAnimationName(showing), spec: this.overlayAnimationSpec(showing) });
      }
      const needsDirection = requests.some(
        ({ animationName, spec }) =>
          (spec.rtlKeyframes !== undefined && spec.rtlKeyframes !== spec.keyframes) ||
          animationRegistry.elementAnimations.get(this)?.has(animationName) ||
          animationRegistry.defaultAnimations.has(animationName),
      );
      const direction = needsDirection ? this.effectiveDirection : 'ltr';
      const animations = animateRegisteredTogether(this, direction, requests);
      this.transitionAnimations = animations;
      await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
      if (this.transitionToken !== token) return;
      this.cancelTransitionAnimations();
    }
    if (event === 'lr-after-hide') {
      if (this.hasAttribute('data-closing')) {
        this.removeAttribute('data-closing');
        this.leaveTopLayer();
      }
      this.flushPendingScrollLockRelease();
    }
    this.emit(event);
  }

  /**
   * Promotes the host into the browser top layer for as long as it is open, so a consumer's
   * stacking context (a `transform`ed ancestor, an `isolation: isolate` wrapper, a
   * `z-index: 2147483647` header) cannot render on top of a modal dialog — which no `z-index`
   * value can prevent on its own. `manual` rather than `auto`: light dismiss and Escape are this
   * component's own contract, routed through the shared overlay manager so only the topmost
   * dialog reacts, and an `auto` popover would close on the user agent's terms instead. The
   * `z-index` in the stylesheet remains as the fallback for a user agent without popover support.
   */
  protected enterTopLayer(): void {
    if (this.externalModalDepth === 0) this.overlay?.resume();
    this.modalPresentation.show();
  }

  protected leaveTopLayer(): void {
    this.modalPresentation.hide();
  }

  private onNativeCancel = (event: Event): void => {
    event.preventDefault();
    if (!this.open || !this.overlay?.isTopmost()) return;
    void this.close('escape');
  };

  private onBackdropClick = (): void => {
    if (!this.lightDismiss) return;
    this.overlay?.dismissBackdrop();
  };

  private onCloseButtonClick = (): void => {
    void this.close('close-button');
  };

  protected focusInitial(): void {
    this.overlay?.focusInitial();
  }

  /** The explicit focus-return target: the per-call `show()` option, then the property. */
  private explicitReturnFocusTarget(): FocusReturnTarget | undefined {
    return this.callReturnFocusTo ?? this.returnFocusTo ?? undefined;
  }

  /** `target` when it is connected in this document and can take focus right now, else `null`. */
  private usableExplicitTarget(source: FocusReturnTarget | undefined): HTMLElement | null {
    const target = resolveFocusReturnTarget(source, this.ownerDocument);
    return target && isComposedFocusAvailable(target) ? target : null;
  }

  /**
   * The focus-return target handed to the overlay manager. With no explicit target this is
   * `undefined`, so the manager keeps capturing the opener exactly as before. Otherwise a resolver
   * evaluated at close: the explicit target when it can take focus, else the captured opener.
   */
  private restoreFocusTarget(): OverlayRestoreFocusTarget | undefined {
    const explicit = this.explicitReturnFocusTarget();
    if (!explicit) return undefined;
    const opener = this.focusReturnOpener;
    return () =>
      this.usableExplicitTarget(explicit) ??
      opener ??
      (isHtmlElement(explicit) && !explicit.isConnected ? explicit : null);
  }

  protected activateOverlay(): void {
    if (!this.isConnected || this.overlay?.isActive()) return;
    const explicitRestore = this.explicitReturnFocusTarget() ? this.restoreFocusTarget() : undefined;
    const restoreFocusTo = explicitRestore ?? (this.focusReturnOpener ?? undefined);
    this.overlay = activateOverlay({
      ...(restoreFocusTo ? { restoreFocusTo } : {}),
      host: this,
      panel: () => this.panelEl,
      onEscape: () => void this.close('escape'),
      onBackdrop: () => void this.close('backdrop'),
      availableInitialFocus: () => {
        const body = this.bodyEl;
        if (!body || this.defaultSlotElements().length === 0) return null;
        return collectComposedFocusTargets(body, { includeRoot: false }).elements[0] ?? null;
      },
      preferredInitialFocus: () => {
        const body = this.bodyEl;
        return body && body.tabIndex >= 0 ? body : this.panelEl;
      },
      beforeInitialFocus: () => {
        if (this.initialFocusDecision === undefined) {
          this.initialFocusDecision = !this.emit('lr-initial-focus', null, { cancelable: true }).defaultPrevented;
        }
        return this.initialFocusDecision;
      },
      lockScroll: true,
      scrollbarWidth: this.scrollbarWidth,
      suspendWhenUnrendered: true,
    });
    if (this.externalModalDepth > 0) this.overlay.suspend();
  }

  protected deactivateOverlay(options?: OverlayDeactivateOptions): (() => void) | undefined {
    const overlay = this.overlay;
    this.overlay = undefined;
    return overlay?.deactivate(options);
  }

  override render(): TemplateResult {
    // Defer mounting the dialog chrome while closed until first open (unless SSR hints ask for the
    // initial header/footer structure); keep a single default slot so light-DOM children stay
    // slotted (preserving inherited CSS computation for wrapper components such as document-viewer).
    if (!this.open && !this.hasOpened && !this.withLabel && !this.withFooter) {
      return html`<slot></slot>`;
    }
    // Naming precedence (see class doc): host aria-label, a direct light-DOM heading, then the
    // shadow-owned visible title. Only the final case uses aria-labelledby.
    const suppressHeader = this.withoutHeader || this.noHeader;
    // `with-label` stands in for the label slot only while its content cannot be read: on the server
    // and in the hydrating first render, which must reproduce the server's titled header.
    const renderHeading =
      !suppressHeader && !this.headingText &&
      (this.hasLabelSlot || (this.withLabel && (isServer || this.renderSlotPresence(false))) || normalizeLabel(this.label) !== undefined || !!this.heading);
    // The reactive attribute mirror reports presence; the shared reading treats a whitespace-only
    // value as absent while keeping an explicitly empty one.
    const hostName = this.hostAriaLabel === null ? null : authoredHostLabel(this);
    const hasHostName = hostName !== null;
    const explicitName = hasHostName ? hostName : this.headingText;
    const hasExplicitName = hasHostName || Boolean(explicitName);
    const useHeadingForName = !hasExplicitName && renderHeading;
    // On the server and during hydration the actions slot may be the only header content.
    const renderActions = this.renderSlotPresence(this.hasHeaderActionsSlot);
    const showHeader = !suppressHeader && (renderHeading || renderActions || !this.withoutClose);
    this.slottedLabelHeading = renderHeading && this.hasLabelSlot && slotHoldsHeading(this, 'label');
    // A heading element slotted into `label` owns the semantics; a second heading would nest them.
    const headingLevel = this.slottedLabelHeading ? undefined : resolveHeadingLevel(this.headingLevel);
    return this.nativeModal.render(html`<div part="backdrop overlay" @click=${this.onBackdropClick}></div><div
          part="panel dialog"
          role=${this.open && !this.nativeModal.requested ? 'dialog' : nothing}
          aria-modal=${this.open && this.modalSurface && !this.nativeModal.requested ? 'true' : nothing}
          aria-label=${!this.nativeModal.requested && hasExplicitName ? explicitName : nothing}
          aria-labelledby=${!this.nativeModal.requested && useHeadingForName ? this.headingId : nothing}
          tabindex="-1"
        ><span class="glass-scroll-layer" aria-hidden="true"></span>${showHeader
            ? html`<div part="header">${renderHeading
                    ? html`<div
                        id=${this.headingId}
                        part="heading title label"
                        role=${headingLevel ? 'heading' : nothing}
                        aria-level=${headingLevel ?? nothing}
                        ><slot name="label" @slotchange=${this.onLabelSlotChange}>${normalizeLabel(this.label) === undefined ? this.heading : this.label}</slot></div>`
                    : nothing}${renderActions
                    ? html`<span part="header-actions"><slot name="header-actions"></slot></span>`
                    : nothing}${!this.withoutClose
                    ? html`<button
                          part="close-button close-button__base close-button-control close-button__button"
                          type="button"
                          aria-label=${this.localize('close')}
                          @click=${this.onCloseButtonClick}
                          >${closeIcon()}</button>`
                    : nothing}</div>`
            : nothing}<div part="body" tabindex="-1"><slot @slotchange=${this.onDefaultSlotChange}></slot></div><div part="footer" ?hidden=${!this.renderSlotPresence(this.hasFooterSlot || this.withFooter)}><slot name="footer" @slotchange=${this.onFooterSlotChange}></slot></div>${this.nativeModal.renderHelperSlot()}</div>`, {
      part: 'base',
      label: hasExplicitName ? explicitName : undefined,
      labelledBy: useHeadingForName ? this.headingId : undefined,
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-dialog': LyraDialog;
  }
}
