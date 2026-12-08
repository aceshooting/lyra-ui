import type { TemplateResult } from 'lit';
import { LyraElement } from '../../../internal/lyra-element.js';
import { groupOptionSize, sizes } from '../../../internal/sizes.styles.js';
import { LyraRadio } from './radio.class.js';
import { styles } from './radio-button.styles.js';
/**
 * `<lr-radio-button>` — a single-choice control rendered as a button rather than a circle.
 *
 * The same control as `<lr-radio>`, and deliberately a subclass of it: form association,
 * validity, `form.reset()` restoration and the whole `<lr-radio-group>` ownership/roving-focus
 * contract are inherited rather than reimplemented, so the two can never drift apart. Only the
 * chrome differs. A `<lr-radio-group>` accepts either tag, and the two can be mixed.
 *
 * An owning horizontal group collapses borders only for button radios whose rendered boxes are
 * actually adjacent on the same flex line. The group's ordinary gap, a plain-radio interruption,
 * vertical layout, or wrapping starts a new fully rounded run; live layout and membership changes
 * are reconciled after layout in both directions.
 * A host `aria-label` is forwarded to the internal `role="radio"` by attribute presence, so an
 * explicitly empty value remains authoritative; a whitespace-only one is ignored.
 * Standalone button chrome is bounded by its allocation. Unbroken labels wrap and text-bearing
 * adornments truncate. Graphic-only adornments retain their width up to the available row width.
 * The leading, label, and trailing wrappers are hidden independently while empty, so a
 * missing region never contributes a dead `--lr-radio-button-gap`.
 *
 * Host `aria-describedby` references resolve onto the internal radio and track target changes,
 * reconnect and document adoption. Equal-value `checked` assignments retain the inherited dirty
 * state contract: later defaults cannot replace the live selection until reset.
 *
 * @customElement lr-radio-button
 * @slot - Label text.
 * @slot start - Content placed before the label, typically an icon.
 * @slot prefix - Shoelace-compatible alias for `start`, rendered through the same wrapper.
 * @slot end - Content placed after the label.
 * @slot suffix - Shoelace-compatible alias for `end`, rendered through the same wrapper.
 * @event lr-radio-select-request - A user activation (click or Space) is about to check an unchecked
 *   standalone radio button; `detail: { checked: true, value }`, while `checked` still holds `false`.
 *   Cancelable: calling `preventDefault()` leaves the radio button unchecked, and none of
 *   `input`/`lr-input`/`change`/`lr-change` fire. A listener may instead resolve the request by
 *   writing `checked` itself, which also suppresses the built-in commit. A request that leaves the
 *   radio button unchecked emits no `lr-activate`. A radio button owned by a group emits no request;
 *   the group emits `lr-change-request` instead.
 * @event input - The user selected this radio.
 * @event lr-input - A standalone radio button was selected; alias for `input`.
 * `detail: { checked, value }`. An owning radio group emits its aggregate event instead.
 * @event change - The user selected this radio.
 * @event lr-change - A standalone radio button was selected. `detail: { checked, value }`. An
 * owning radio group emits its aggregate event instead.
 * @event lr-activate - A standalone radio button was activated, including when it was already
 * checked. `detail: { value }`. An owning radio group emits its own `lr-activate` instead.
 * @event focus - The internal control received focus.
 * @event blur - The internal control lost focus.
 * @event lr-invalid - The standalone radio button failed a validity check. Aggregate groups emit
 *   their own alias instead. Cancelable: calling `preventDefault()` also cancels the native
 *   `invalid` event behind it, suppressing the browser's own validation bubble so an app can
 *   present the failure its own way.
 * @cssstate required - Matches while the control is required, either by its own `required`
 * attribute or by an owning `<lr-radio-group required>`. Style with
 * `lr-radio-button:state(required)`.
 * @cssstate optional - Matches while it is neither — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, including any
 * `setCustomValidity()` error.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything.
 * @cssstate user-valid - `valid`, but only after the user has interacted with this control:
 * selecting it, blurring it, `reportValidity()`, or a submission attempt. Not after a silent
 * `checkValidity()` alone.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`: a pristine required control is genuinely invalid, but colouring it red
 * before the user has done anything is hostile.
 * @cssstate checked - Matches while this option is selected.
 * @cssstate disabled - Matches while disabled directly, by a group, or by an ancestor fieldset.
 * @csspart base - The interactive button. Carries `checked` and `disabled` in the part name so a
 * consumer can target either state through `::part()`. Every size tier retains a 24px minimum
 * target in both axes, including an empty-label control.
 * @csspart button - Shoelace name for the interactive button.
 * @csspart button--checked - Shoelace state alias on the selected button.
 * @csspart control - Compatibility alias for the interactive control.
 * @csspart start - The leading-content wrapper; hidden while both leading slots are empty.
 * @csspart prefix - Shoelace-compatible alias for `start`; both names are on the same wrapper.
 * @csspart label - The default slot wrapper; hidden while it has no real content.
 * @csspart end - The trailing-content wrapper; hidden while both trailing slots are empty.
 * @csspart suffix - Shoelace-compatible alias for `end`; both names are on the same wrapper.
 * @cssprop [--lr-radio-button-bg=var(--lr-color-surface-raised)] - Background of an unchecked
 *   `[part='button']` at rest.
 * @cssprop [--lr-radio-button-border-color=var(--lr-color-border)] - Border color of an unchecked
 *   `[part='button']` at rest.
 * @cssprop [--lr-radio-radius=var(--lr-form-control-radius)] - Corner radius of the outer edges of
 * the button row. Its private default follows the shared control radius and changes to
 * `--lr-radius-pill` for `pill`; an inherited or direct public value still wins.
 * @cssprop [--lr-radio-invalid-border-color=var(--lr-color-danger)] - Button border while the control
 * matches `:state(user-invalid)`. Unset, it follows the shared `--lr-form-control-invalid-border-color`.
 * @cssprop [--lr-radio-button-gap=var(--lr-space-xs)] - Gap between the start/prefix wrapper,
 * label, and end/suffix wrapper in both `<lr-radio-button>` and `<lr-radio appearance="button">`.
 * @cssprop [--lr-radio-button-hover-bg=var(--lr-color-brand-quiet)] - Unchecked button background
 * while hovered.
 * @cssprop [--lr-radio-button-hover-border-color=var(--lr-color-brand)] - Unchecked button border
 * while hovered.
 * @cssprop [--lr-radio-button-active-bg=color-mix(...)] - Unchecked button background while
 * pressed.
 * @cssprop [--lr-radio-button-active-border-color=var(--lr-radio-button-hover-border-color)] -
 * Unchecked button border while pressed.
 * @cssprop [--lr-radio-button-checked-bg=var(--lr-color-brand)] - Checked button background.
 * @cssprop [--lr-radio-button-checked-border-color=var(--lr-color-brand)] - Checked button border.
 * @cssprop [--lr-radio-button-checked-color=var(--lr-color-on-brand)] - Checked button text color.
 * @cssprop [--lr-radio-button-checked-hover-bg=color-mix(...)] - Checked button background while
 * hovered.
 * @cssprop [--lr-radio-button-checked-hover-border-color=var(--lr-radio-button-checked-border-color)] -
 * Checked button border while hovered.
 * @cssprop [--lr-radio-button-checked-active-bg=color-mix(...)] - Checked button background while
 * pressed.
 * @cssprop [--lr-radio-button-checked-active-border-color=var(--lr-radio-button-checked-hover-border-color)] -
 * Checked button border while pressed.
 * @status stable
 * @since 8.0.0
 */
export class LyraRadioButton extends LyraRadio {
  static override styles = [LyraElement.styles, sizes, groupOptionSize, styles];

  override render(): TemplateResult {
    return this.renderButtonControl();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-radio-button': LyraRadioButton;
  }
}
