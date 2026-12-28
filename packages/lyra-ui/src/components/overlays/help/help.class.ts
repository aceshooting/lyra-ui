import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import type { Placement } from '@floating-ui/dom';
import { LyraElement } from '../../../internal/lyra-element.js';
import type { FocusReturnTarget } from '../../../internal/deferred-focus-return.js';
import { blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { helpIcon } from '../../../internal/icons.js';
import { isBuiltInIconName } from '../../../internal/builtin-icons.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { getIconLibrary, subscribeIconLibrary } from '../../../internal/icon-library.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraPopover } from '../overlay/popover.class.js';
import { styles } from './help.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_details } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

type HelpRequest =
  | { open: true; options: { returnFocusTo?: FocusReturnTarget | null | undefined } | undefined }
  | { open: false; options: { focusTrigger?: boolean | undefined } | undefined };

export interface LyraHelpEventMap {
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
}

/** Whether a named `icon` can resolve: a default-library glyph, or a registered library. An unknown name keeps the "?". */
function iconResolves(icon: string, library: string | undefined): boolean {
  if (!icon) return false;
  return isBuiltInIconName(icon) || getIconLibrary(library || 'default') !== undefined;
}

/**
 * `<lr-help>` — a compact "?" explanation disclosure: an `<lr-icon-button>` trigger that opens
 * an `<lr-popover>` holding the slotted explanation. Place it beside a heading, a table header,
 * or in the `actions` slot of `<lr-stat>` and the `header-actions` slot of `<lr-card>`.
 *
 * The trigger, and the explanation popup with it, is named by a host `aria-label`, then by `label`,
 * or by the localized `details` message when neither carries text, and never by colour or the
 * glyph alone. A click or Enter/Space opens the explanation and pins it
 * until a second activation, Escape, or a click outside; keyboard focus alone also reveals it
 * without moving focus, following the tooltip pattern, while pointer focus does not. Escape closes
 * it through the shared overlay manager and keeps focus on the trigger.
 *
 * `trigger` forwards the `<lr-popover>` trigger vocabulary (default `click focus`), including
 * `hover-card`. Add `hover`
 * (`trigger="hover focus click"`) to reveal on pointer rest as well: `show-delay` and `hide-delay`
 * pace the reveal and the close, `hover-bridge` keeps the bubble reachable while the pointer
 * crosses the gap onto it, and a click still pins it. `focus` stays keyboard-focus-only in every
 * combination, and one touch tap is one opening: the tap's compatibility hover and its click never
 * toggle each other closed. `group` makes help bubbles sharing a name mutually exclusive, so
 * opening one closes the others.
 *
 * The trigger glyph is a "?" by default. Name another glyph with `icon` (and `library`), or slot
 * any decorative content into `icon`; either replaces the "?" at the same `--lr-help-icon-size`,
 * stays hidden from assistive technology, and leaves the trigger's accessible name to `label` or
 * the localized `details` message. `top-layer` shows the open explanation in the browser top
 * layer, for a help inside a fixed or sticky header or toolbar whose stacking context would
 * otherwise cover it.
 *
 * The composed `<lr-popover>`'s `lr-show`, `lr-after-show`, `lr-hide` and `lr-after-hide` events
 * bubble out of this element unchanged; their target is this element.
 *
 * @customElement lr-help
 * @slot - The explanation shown in the popover.
 * @slot icon - Decorative glyph replacing the built-in "?" (and the `icon` glyph). It is hidden
 *   from assistive technology and inert; name the trigger with `label`.
 * @event lr-show - The explanation popover is about to open. Cancelable — `preventDefault()` keeps it closed.
 * @event lr-after-show - The explanation popover is open and its transition has finished.
 * @event lr-hide - The explanation popover is about to close. Cancelable unless `disabled` — `preventDefault()` keeps it open.
 * @event lr-after-hide - The explanation popover is closed and its transition has finished.
 * @method show - `show(options?: { returnFocusTo?: FocusReturnTarget | null }): Promise<void>` —
 *   programmatically open the explanation popover and resolve after `lr-after-show`.
 * @method hide - `hide(options?: { focusTrigger?: boolean }): Promise<void>` —
 *   programmatically close the explanation popover and resolve after `lr-after-hide`.
 * @method toggle - `toggle(): Promise<void>` — programmatically toggle the explanation popover.
 * @csspart trigger - The `<lr-icon-button>` trigger host.
 * @csspart trigger-control - The trigger's native button, forwarded from `<lr-icon-button>`.
 * @csspart popover - The `<lr-popover>` host.
 * @csspart popup - The positioned popup surface, forwarded from `<lr-popover>`.
 * @csspart content - The popup's content wrapper, forwarded from `<lr-popover>`.
 * @cssprop [--lr-help-icon-size=var(--lr-size-1em)] - Size of the trigger glyph: the "?", a named
 *   `icon`, or slotted `icon` content sized in `em`.
 * @cssprop --lr-help-trigger-size - Minimum size of the `<lr-icon-button>` trigger; falls back to
 *   any host/ancestor `--lr-icon-button-size-scope` when unset.
 * @cssprop [--lr-help-max-inline-size=var(--lr-size-20rem)] - Maximum inline size of the
 *   explanation popup.
 * @status experimental
 * @since 32.0.0
 */
export class LyraHelp extends LyraElement<LyraHelpEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    details: LYRA_DEFAULT_details,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Accessible name of the trigger. Empty (the default) uses the localized `details` message. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Preferred side of the explanation relative to the trigger; flips when space is short and
   *  mirrors under RTL. */
  @property({ reflect: true, converter: declaredDefaultConverter('top') })
  placement: Placement = 'top';

  /** Space-separated interactions that open the explanation, with `<lr-popover>`'s `trigger`
   *  vocabulary (`click`, `hover`, `focus`, `manual`, `hover-card`). `focus` means keyboard focus only. A click
   *  on a hover- or focus-revealed explanation pins it until a second click, Escape or a click
   *  outside. */
  @property({ converter: declaredDefaultConverter('click focus') }) trigger = 'click focus';

  /** Milliseconds a hover or keyboard focus waits before revealing the explanation. A blank or
   *  non-finite value keeps the `0` default. */
  // numeric-guard-exempt: forwarded verbatim to the inner lr-popover, which guards it
  @property({ attribute: 'show-delay', converter: blankNumberConverter(0) }) showDelay = 0;

  /** Milliseconds the explanation stays open after the hover or focus that revealed it ends,
   *  giving a pointer time to reach the bubble. A blank or non-finite value keeps the `0` default. */
  // numeric-guard-exempt: forwarded verbatim to the inner lr-popover, which guards it
  @property({ attribute: 'hide-delay', converter: blankNumberConverter(0) }) hideDelay = 0;

  /** With `hover` in `trigger`, renders an invisible bridge across the gap between the trigger and
   *  the bubble so a pointer travelling onto the explanation keeps it open. */
  @property({ type: Boolean, attribute: 'hover-bridge', reflect: true }) hoverBridge = false;

  /** Named document-wide group: opening one explanation closes any other open popover or help in
   *  the same group. Empty (the default) keeps ordinary peer behaviour. */
  @property({ converter: declaredDefaultConverter('') }) group = '';

  /** Name of a glyph that replaces the built-in "?" in the trigger, resolved through `library`
   *  like `<lr-icon-button>`'s `icon`. Decorative: the trigger keeps its `label` or localized
   *  name. Empty (the default) keeps the "?", and so does a name that no
   *  library resolves (a development build warns). */
  @property({ converter: declaredDefaultConverter('') }) icon = '';

  /** Icon library that resolves `icon`, forwarded to the trigger. Unset uses the default
   *  library. */
  @property({ converter: optionalStringConverter }) library?: string;

  /**
   * Shows the open explanation in the browser top layer wherever the native Popover API exists,
   * so it paints above every page layer whatever the stacking contexts around it. Use it for a
   * help inside a fixed or sticky header, toolbar or rail with its own `z-index` that a sibling
   * surface stacked higher would otherwise cover. Same contract as `<lr-popover>`'s `top-layer`,
   * to which it is forwarded: no DOM node moves, Escape, focus return and light dismiss are
   * unchanged, and without native Popover API support the bubble keeps its ordinary `z-index`
   * stacking. Changes apply live while open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;

  private _disabled = false;
  /** Disables the help trigger and closes an already-open explanation while set.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    const normalized = Boolean(next);
    if (normalized === this._disabled) return;
    const old = this._disabled;
    this._disabled = normalized;
    this.requestUpdate('disabled', old);
    if (normalized && this.queued?.open) this.queued = undefined;
    if (this.popoverEl?.hasUpdated) {
      this.popoverEl.disabled = normalized;
      this.syncOpenFromPopover();
    } else if (normalized && this._open) {
      this._open = false;
      this.requestUpdate('open', true);
    }
  }

  /** The latest request made before the popover rendered. A newer one replaces it with its options. */
  private queued?: HelpRequest;
  private queueRun?: Promise<void>;
  private _open = false;
  /** Whether the explanation popover is open. Assigning it runs the full `lr-show`/`lr-hide` lifecycle.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    const popover = this.popoverEl;
    return popover && this.hasUpdated ? popover.open : this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next) && !this._disabled;
    if (this.queued?.open !== normalized) this.queued = undefined;
    if (normalized === this.open) {
      // A refused attribute write leaves no property change for Lit to reflect.
      if (next && !normalized) this.toggleAttribute('open', false);
      // From a listener of the running `lr-show` or `lr-hide` this asks to keep the state.
      const popover = this.popoverEl;
      if (popover?.hasUpdated) popover.open = normalized;
      return;
    }
    if (!this.hasUpdated) {
      const old = this._open;
      this._open = normalized;
      this.requestUpdate('open', old);
      return;
    }
    if (normalized) void this.show();
    else void this.hide();
  }

  @query('[part~="popover"]') private popoverEl?: LyraPopover;
  private readonly slotPresence = new SlotPresenceController(this);
  private stopLibrarySubscription?: () => void;

  override connectedCallback(): void {
    super.connectedCallback();
    // Whether `icon` resolves depends on the registered libraries, so a library registered or
    // removed after this renders re-renders the trigger glyph.
    this.stopLibrarySubscription ??= subscribeIconLibrary((name) => {
      if (this.icon && name === (this.library || 'default')) this.requestUpdate();
    });
  }

  override disconnectedCallback(): void {
    this.stopLibrarySubscription?.();
    this.stopLibrarySubscription = undefined;
    super.disconnectedCallback();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Initial peer reconciliation on the nested popover may close an initially open peer.
    queueMicrotask(() => {
      if (this.isConnected) this.syncOpenFromPopover();
    });
  }

  /** Programmatically open the explanation popover and resolve after `lr-after-show`. */
  show(options?: { returnFocusTo?: FocusReturnTarget | null | undefined }): Promise<void> {
    if (this._disabled) return Promise.resolve();
    return this.popoverEl?.hasUpdated ? this.runRequest({ open: true, options }) : this.enqueue({ open: true, options });
  }

  /** Programmatically close the explanation popover and resolve after `lr-after-hide`. */
  hide(options?: { focusTrigger?: boolean | undefined }): Promise<void> {
    if (this.popoverEl?.hasUpdated) return this.runRequest({ open: false, options });
    if (!this.popoverEl && !this.isConnected) {
      this.queued = undefined;
      if (this._open) {
        this._open = false;
        this.requestUpdate('open', true);
      }
      return Promise.resolve();
    }
    return this.enqueue({ open: false, options });
  }

  private async runRequest(request: HelpRequest): Promise<void> {
    this.queued = undefined;
    const popover = this.popoverEl!;
    const pending = request.open ? popover.show(request.options) : popover.hide(request.options);
    this.syncOpenFromPopover();
    await pending;
    this.syncOpenFromPopover();
  }

  /** Every request that waits for the first render settles with the latest one. */
  private enqueue(request: HelpRequest): Promise<void> {
    this.queued = request;
    return (this.queueRun ??= this.runQueue());
  }

  private async runQueue(): Promise<void> {
    try {
      if (!this.popoverEl) await this.updateComplete;
      await this.popoverEl?.updateComplete;
    } finally {
      this.queueRun = undefined;
    }
    const request = this.queued;
    this.queued = undefined;
    if (!request || !this.popoverEl || (request.open && (!this.isConnected || this._disabled))) return;
    await this.runRequest(request);
  }

  /** Programmatically toggle the explanation popover open or closed. */
  toggle(): Promise<void> {
    // A request that waits for the first render is the state to turn around.
    return (this.queued?.open ?? this.open) ? this.hide() : this.show();
  }

  private syncOpenFromPopover(): void {
    const popover = this.popoverEl;
    if (!popover) return;
    const next = popover.open;
    if (this._open === next) {
      this.toggleAttribute('open', next);
      return;
    }
    const old = this._open;
    this._open = next;
    this.requestUpdate('open', old);
  }

  private readonly onPopoverLifecycle = (): void => {
    // External listeners on the host may prevent lr-show/lr-hide after this handler runs; sync
    // once dispatch completes so reflected `open` matches the popover's final state.
    queueMicrotask(() => this.syncOpenFromPopover());
  };

  private readonly onPopoverSettled = (): void => {
    this.syncOpenFromPopover();
  };

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.renderRoot?.querySelector<HTMLElement>('[part~="trigger"]')?.focus(options);
  }

  override blur(): void {
    this.renderRoot?.querySelector<HTMLElement>('[part~="trigger"]')?.blur();
  }

  override click(): void {
    if (this._disabled || deferClick(this, this, true)) return;
    this.renderRoot?.querySelector<HTMLElement>('[part~="trigger"]')?.click();
  }

  override render(): TemplateResult {
    // Slotted icon content replaces both the "?" and a named glyph.
    const slottedIcon = this.slotPresence.hasResolved('icon');
    const named = !slottedIcon && iconResolves(this.icon, this.library);
    // Warned once per library and name (devWarnOnce dedupes), so re-renders stay quiet.
    if (this.icon && !named && !slottedIcon) {
      devWarnOnce(`lr-help-icon:${this.library || 'default'}:${this.icon}`, `<lr-help icon="${this.icon}"> names no glyph in the ${this.library || 'default'} icon library; the default "?" is shown instead.`);
    }
    // The popup carries the trigger's name, so it never announces as a generic "Popover".
    const fallbackName = this.localize('details');
    const name = resolveAccessibleName(this, this.label, fallbackName) ?? fallbackName;
    const locale = this.renderMessageLocale;
    return html`<lr-popover
      part="popover"
      exportparts="popup, content"
      .locale=${locale}
      .strings=${this.strings}
      ?disabled=${this.disabled}
      ?open=${this.open}
      .trigger=${this.trigger}
      .showDelay=${this.showDelay}
      .hideDelay=${this.hideDelay}
      .hoverBridge=${this.hoverBridge}
      .group=${this.group}
      .topLayer=${this.topLayer}
      placement=${this.placement}
      aria-label=${name}
      @lr-show=${this.onPopoverLifecycle}
      @lr-after-show=${this.onPopoverSettled}
      @lr-hide=${this.onPopoverLifecycle}
      @lr-after-hide=${this.onPopoverSettled}
      ><lr-icon-button
        slot="trigger"
        part="trigger"
        exportparts="button:trigger-control"
        .locale=${locale}
        .strings=${this.strings}
        ?disabled=${this.disabled}
        aria-label=${name}
        .icon=${named ? this.icon : ''}
        .library=${this.library}
        ><span class="glyph" aria-hidden="true" inert><slot name="icon">${named ? nothing : helpIcon()}</slot></span></lr-icon-button
      ><slot></slot
    ></lr-popover>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-help': LyraHelp;
  }
}
