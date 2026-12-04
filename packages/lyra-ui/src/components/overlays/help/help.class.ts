import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import type { Placement } from '@floating-ui/dom';
import { LyraElement } from '../../../internal/lyra-element.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { helpIcon } from '../../../internal/icons.js';
import { isBuiltInIconName } from '../../../internal/builtin-icons.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { getIconLibrary } from '../../../internal/icon-library.js';
import { styles } from './help.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_details } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/**
 * `<lr-help>` — a compact "?" explanation disclosure: an `<lr-icon-button>` trigger that opens
 * an `<lr-popover>` holding the slotted explanation. Place it beside a heading, a table header,
 * or in the `actions` slot of `<lr-stat>` and the `header-actions` slot of `<lr-card>`.
 *
 * The trigger is named by `label`, or by the localized `details` message when `label` is empty,
 * and never by colour or the glyph alone. A click or Enter/Space opens the explanation and pins it
 * until a second activation, Escape, or a click outside; keyboard focus alone also reveals it
 * without moving focus, following the tooltip pattern, while pointer focus does not. Escape closes
 * it through the shared overlay manager and keeps focus on the trigger.
 *
 * `trigger` forwards the `<lr-popover>` trigger vocabulary (default `click focus`). Add `hover`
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
 * @customElement lr-help
 * @slot - The explanation shown in the popover.
 * @slot icon - Decorative glyph replacing the built-in "?" (and the `icon` glyph). It is hidden
 *   from assistive technology; name the trigger with `label`.
 * @csspart trigger - The `<lr-icon-button>` trigger host.
 * @csspart trigger-control - The trigger's native button, forwarded from `<lr-icon-button>`.
 * @csspart popover - The `<lr-popover>` host.
 * @csspart popup - The positioned popup surface, forwarded from `<lr-popover>`.
 * @csspart content - The popup's content wrapper, forwarded from `<lr-popover>`.
 * @cssprop [--lr-help-icon-size=var(--lr-size-1em)] - Size of the trigger glyph: the "?", a named
 *   `icon`, or slotted `icon` content sized in `em`.
 * @cssprop [--lr-help-max-inline-size=var(--lr-size-20rem)] - Maximum inline size of the
 *   explanation popup.
 * @status experimental
 * @since 32.0.0
 */
export class LyraHelp extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    details: LYRA_DEFAULT_details,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Accessible name of the trigger. Empty (the default) uses the localized `details` message. */
  @property() label = '';

  /** Preferred side of the explanation relative to the trigger; flips when space is short and
   *  mirrors under RTL. */
  @property({ reflect: true, converter: declaredDefaultConverter('top') })
  placement: Placement = 'top';

  /** Space-separated interactions that open the explanation, with `<lr-popover>`'s `trigger`
   *  vocabulary (`click`, `hover`, `focus`, `manual`). `focus` means keyboard focus only. A click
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
  @property() group = '';

  /** Name of a glyph that replaces the built-in "?" in the trigger, resolved through `library`
   *  like `<lr-icon-button>`'s `icon`. Decorative: the trigger keeps its `label` or localized
   *  name. Empty (the default) keeps the "?", and so does a name that no
   *  library resolves (a development build warns). */
  @property() icon = '';

  /** Icon library that resolves `icon`, forwarded to the trigger. Unset uses the default
   *  library. */
  @property() library?: string;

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

  /** Whether the named `icon` can resolve: a default-library glyph, or a registered library. An unknown name keeps the "?". */
  private get iconResolves(): boolean {
    if (!this.icon) return false;
    const library = this.library || 'default';
    return isBuiltInIconName(this.icon) || getIconLibrary(library) !== undefined;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (this.icon && !this.iconResolves && (changed.has('icon') || changed.has('library'))) {
      devWarnOnce(`lr-help-icon:${this.library || 'default'}:${this.icon}`, `<lr-help icon="${this.icon}"> names no glyph in the ${this.library || 'default'} icon library; the default "?" is shown instead.`);
    }
  }

  override render(): TemplateResult {
    const named = this.iconResolves;
    // The popup carries the trigger's name, so it never announces as a generic "Popover".
    const name = this.label || this.localize('details');
    return html`<lr-popover
      part="popover"
      exportparts="popup, content"
      .trigger=${this.trigger}
      .showDelay=${this.showDelay}
      .hideDelay=${this.hideDelay}
      .hoverBridge=${this.hoverBridge}
      .group=${this.group}
      .topLayer=${this.topLayer}
      placement=${this.placement}
      .accessibleLabel=${name}
      ><lr-icon-button
        slot="trigger"
        part="trigger"
        exportparts="button:trigger-control"
        aria-label=${name}
        .icon=${named ? this.icon : ''}
        .library=${this.library}
        ><span class="glyph" aria-hidden="true"><slot name="icon">${named ? nothing : helpIcon()}</slot></span></lr-icon-button
      ><slot></slot
    ></lr-popover>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-help': LyraHelp;
  }
}
