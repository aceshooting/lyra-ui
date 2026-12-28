import { declaredDefaultConverter } from '../../../internal/converters.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { shouldIgnoreActivationKey } from '../../../internal/key-guards.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { ExternalLabelPresenceController } from '../../../internal/external-label-presence.js';
import { html, noChange, svg, nothing, type PropertyValues, type TemplateResult, type SVGTemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { serverSlotOwner } from '../../../internal/server-ancestor.js';
import { iconFrame } from '../../../internal/icons.js';
import { CheckedControlLabelController } from '../../../internal/checked-control-label.js';
import { tag } from '../../../internal/prefix.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { HostDescription } from '../../../internal/host-description.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { requiredSizeConverter, type LyraSize } from '../../../internal/variants.js';
import { styles } from './checkbox.styles.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { requestFromComposite, requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { isActionableElement } from '../../../internal/focus-navigation.js';
import { CheckedFormAssociated, isLiveDisabled } from '../../../internal/form-associated.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_checkboxRequired } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

installFormControlLabelSupport();

function checkmarkGlyph(): SVGTemplateResult {
  return iconFrame(svg`<polyline points="5 12.5 10 17.5 19 6.5"></polyline>`, 'checkmark checked-icon');
}

/** The indeterminate/mixed-state dash — takes priority over the checkmark. */
function indeterminateGlyph(): SVGTemplateResult {
  return iconFrame(svg`<line x1="5" y1="12" x2="19" y2="12"></line>`, 'checkmark indeterminate-icon');
}

export interface LyraCheckboxEventMap {
  input: Event;
  change: Event;
  'lr-input': CustomEvent<{ checked: boolean; value: string }>;
  'lr-change': CustomEvent<{ checked: boolean; value: string }>;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-invalid': CustomEvent<null>;
  // The proposal, not the outcome: `checked` still holds the old value while this dispatches, so
  // `detail.checked` is what the control would become. Same request/commit shape `<lr-details>`
  // uses, with the direction in the detail rather than in two direction-named events.
  'lr-change-request': CustomEvent<{ checked: boolean; value: string }>;
}
class LyraCheckboxBase extends LyraElement<LyraCheckboxEventMap> {}

/**
 * `<lr-checkbox>` — a boolean form control. Structurally the same idea as
 * `<lr-switch>` (form-associated via `ElementInternals`, click and
 * Space both toggle) but with checkbox semantics: `role="checkbox"` +
 * an `aria-checked` that can also be `"mixed"`, and a visual box/checkmark
 * instead of a track/thumb.
 *
 * Form association, dirty/default `checked` tracking, reset, state restore and the validity
 * states come from the shared `CheckedFormAssociated` mixin, the same one `<lr-switch>` and
 * `<lr-radio>` use; this class adds the mixed state, the group hooks and its own rendering.
 *
 * Deliberately no `readonly`: the native checkbox has no read-only state either, so this control
 * offers `disabled` alone (which also leaves form submission). A read-only form view renders the
 * committed value as text, with a hidden input when it must still submit.
 *
 * Supporting text is optional through either Web Awesome's `hint` spelling or Shoelace's
 * `help-text` spelling. `errorText` and the `error` slot provide the matching owned error surface;
 * all rendered messages share an additive described-by relationship with external host ids.
 * Deliberately no separate top-of-field label property/slot/part: the default slot already is the
 * visible, clickable checkbox label, matching `lr-switch`'s form-control shape.
 * Default-slot presence follows flattened rendered assignment and updates when forwarded content
 * changes. Visual elements, including decorative `aria-hidden` icons, keep the label wrapper;
 * accessible naming remains the browser's slot semantics unless a host `aria-label` is present.
 * The public label and supporting/error text wrap at word boundaries in constrained rows, breaking
 * inside a word only when it is wider than the row; the fixed checkbox square and shared
 * interactive target never shrink to make that fit.
 * The internal checkbox role exposes explicit stateful `aria-invalid`: visible error chrome wins
 * immediately, while intrinsic/custom invalidity is exposed only after user interaction.
 *
 * Removing `error-text` omits the message and restores the empty default. Later supplied text renders normally.
 *
 * A host `aria-describedby` attribute is resolved onto the internal `role="checkbox"` through
 * `ariaDescribedByElements` so externally-owned descriptions remain valid across the shadow
 * boundary.
 *
 * @customElement lr-checkbox
 * @slot - Label text, rendered next to the box. Clicking it toggles the
 * checkbox, the same as clicking a native checkbox's associated `<label>`.
 * If left empty, set `aria-label` on the host so the control still has an accessible name. Host
 * `aria-label` is forwarded by presence, including an explicitly empty value; a whitespace-only one is ignored. Interactive label
 * content remains a separate focus stop outside the checkbox role; activating that content does
 * not also toggle the checkbox.
 * @slot hint - Web Awesome-compatible supporting text.
 * @slot help-text - Shoelace-compatible supporting text; the same surface as `hint`.
 * @slot error - Custom error content on the owned error surface.
 * @event input - The user toggled the checkbox; bubbling and composed like a native form event.
 * @event lr-input - Prefixed compatibility alias for `input`; `detail: { checked, value }`.
 * @event change - Fired immediately after `input` for the same user toggle.
 * @event lr-change - Compatibility alias fired after `input` and `change` (click or Space).
 * `detail: { checked, value }`. Not fired for a programmatic `.checked` assignment, nor for a user
 * toggle a listener refused through `lr-change-request`.
 * @event lr-change-request - A user toggle (click or Space) is about to change `checked`;
 * `detail: { checked, value }` carries the state the control *would* take (`value` is the current
 * `.value`, unaffected by the toggle), and `checked` itself still holds the old value while this
 * dispatches. Cancelable: calling `preventDefault()` keeps the current state, so the control never
 * flips at all rather than flipping and snapping back, and none of
 * `input`/`lr-input`/`change`/`lr-change` fire. A listener may instead resolve the request
 * by assigning `checked` itself during the dispatch, which suppresses the built-in write the same
 * way. A listener that disables, detaches or adopts the checkbox into another document cancels
 * the toggle too. Not fired for a programmatic `.checked` assignment, nor while the control is disabled. A
 * checkbox owned by an `<lr-checkbox-group>` does not dispatch it: the group dispatches its own
 * `lr-change-request` instead, so one user toggle raises one request.
 * @event focus - Re-dispatched from the internal control as a bubbling, composed event.
 * @event blur - Re-dispatched from the internal control as a bubbling, composed event.
 * @event lr-invalid - The checkbox failed a validity check. Cancelable: calling
 * `preventDefault()` also cancels the native `invalid` event behind it, suppressing the
 * browser's own validation bubble so an app can present the failure its own way.
 * @cssstate required - Matches while `required` is set. Style with `lr-checkbox:state(required)`.
 * @cssstate optional - Matches while `required` is not set — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, including any
 * `setCustomValidity()` error.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything.
 * @cssstate user-valid - `valid`, but only after the user has interacted: a toggle the host
 * allowed, a blur, `reportValidity()`, or a submission attempt. Not after a silent
 * `checkValidity()` alone. A toggle refused through `lr-change-request` is deliberately
 * not one of them -- nothing changed, so nothing is revealed until the user interacts again.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`: a pristine required checkbox is genuinely invalid, but colouring it red
 * before the user has done anything is hostile.
 * @cssstate checked - Matches while the live checked state is true.
 * @cssstate disabled - Matches while disabled directly or by an ancestor fieldset.
 * @cssstate indeterminate - Matches while the visual mixed state is true.
 * @csspart form-control - The outer wrapper around the checkbox, error, and hint.
 * @csspart row - The row wrapping the checkbox owner and the label as siblings. This is the node
 *  to size or align when laying out a column of checkboxes; `base`/`checkbox` is only the control
 *  box inside it, so its inline size tracks the box, not the row.
 * @csspart base - Compatibility name for the interactive control; use `checkbox`.
 * @csspart checkbox - The interactive `role="checkbox"` owner around the box. It is the same node
 *   as `base`, retains the shared `--lr-icon-button-size` minimum target at every size tier, and
 *   keeps the rich default label as a sibling so nested actions remain valid focus stops.
 * @csspart box - The small square that shows the checkmark/indeterminate dash and keyboard focus ring.
 *   Also carries `checked` and `indeterminate` in the part name while those states hold.
 * @csspart control - WA/Shoelace name for `box`.
 * @csspart control--checked - Shoelace state alias on the control while checked.
 * @csspart control--indeterminate - Shoelace state alias on the control while indeterminate.
 * @csspart checkmark - Lyra name for the visible glyph inside the box.
 * @csspart checked-icon - WA/Shoelace name for the checked glyph.
 * @csspart indeterminate-icon - WA/Shoelace name for the indeterminate glyph.
 * @csspart label - The wrapper around the default slot.
 * @csspart hint - Web Awesome name for the supporting-text wrapper.
 * @csspart form-control-help-text - Shoelace name for the same supporting-text wrapper.
 * @csspart error - The error message.
 * @cssprop [--lr-checkbox-label-font-size=var(--lr-font-size-md-sm)] - Font size of `[part='label']`.
 * @cssprop [--lr-checkbox-label-color=var(--lr-color-text)] - Text color of `[part='label']`.
 * @cssprop [--lr-checkbox-row-min-block-size=0] - Minimum block size of `[part='row']` (the row
 *   wrapping the checkbox owner and label).
 * @cssprop [--lr-checkbox-label-indent=calc(var(--lr-checkbox-box-size) + var(--lr-space-s))] -
 * The inline distance from the control's start edge to the start of the label text, i.e. the box's
 * own floor plus the gap next to it — so it tracks `size` along with the box. Published so a
 * consumer composing per-option hint text under the label can align it without re-deriving that
 * formula from the shadow styles, and used as the source of the real gap so the two cannot drift.
 * Setting it on the element (or on `lr-checkbox` in your own stylesheet) moves the label; because
 * custom properties inherit down and not sideways, it is *not* readable from a sibling node in your
 * tree — align a sibling by computing the same formula from `--lr-theme-icon-button-size`,
 * `--lr-theme-form-control-height-*` and `--lr-theme-space-s`, which you control.
 * @cssprop [--lr-checkbox-bg=var(--lr-color-surface)] - Background of an unchecked `[part='box']`.
 * @cssprop [--lr-checkbox-border-color=var(--lr-color-border)] - Border color of an unchecked
 *   `[part='box']` at rest.
 * @cssprop [--lr-checkbox-checked-bg=var(--lr-color-brand)] - Background of `[part='box']` while
 * `checked` or `indeterminate`. Retint just this control's checked fill without touching the shared
 * `--lr-color-brand` token every other component also reads.
 * @cssprop [--lr-checkbox-checked-border-color=var(--lr-color-brand)] - Border color of `[part='box']`
 * while `checked` or `indeterminate`.
 * @cssprop [--lr-checkbox-hover-border-color=var(--lr-color-brand)] - Box border while the enabled
 * interactive control is hovered. While checked or indeterminate, unset falls back to
 * `--lr-checkbox-checked-border-color`.
 * @cssprop [--lr-checkbox-active-border-color=var(--lr-color-brand)] - Box border while pressed. While
 * checked or indeterminate, unset falls back to `--lr-checkbox-checked-border-color`.
 * @cssprop [--lr-checkbox-active-ring-color=var(--lr-color-brand-quiet)] - Outer box ring while pressed.
 * @cssprop [--lr-checkbox-invalid-border-color=var(--lr-color-danger)] - Box border while invalid chrome
 * is visible.
 * @cssprop [--lr-checkbox-box-radius=calc(var(--lr-form-control-radius) * 0.6)] - Corner radius of
 * `[part='box']`. Retune it without a `::part(box)` rule.
 * @cssprop [--checked-icon-color=currentColor] - WA-compatible color of the checked or
 * indeterminate glyph.
 * @cssprop [--checked-icon-scale=1] - WA-compatible scale of the checked or indeterminate glyph.
 * @cssprop [--lr-checkbox-box-size=min(var(--lr-icon-button-size), calc(var(--lr-form-control-height) * 0.7))] -
 * Edge length of `[part='box']`. Derived from the `size` tier's shared control height, so the box
 * lines up with an `<lr-input>`/`<lr-select>`/`<lr-button>` of the same `size`; set it to pin the box
 * independently of the tier.
 * @status stable
 * @since 4.0.0
 */
export class LyraCheckbox extends CheckedFormAssociated(LyraCheckboxBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    checkboxRequired: LYRA_DEFAULT_checkboxRequired,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraCheckbox>[] {
    return [currentValidityValidator('required', 'disabled', 'checked')];
  }
  static override styles = [LyraElement.styles, sizes, styles];
  static override properties = {
    indeterminate: { type: Boolean, reflect: true, noAccessor: true },
    size: { reflect: true, converter: requiredSizeConverter },
  };

  /**
   * Control size, on the library's shared ladder. Accepts both spellings of every tier —
   * `2xs`/`xs`/`s`/`m`/`l`/`xl` and Web Awesome's `small`/`medium`/`large` — so migrating either way
   * is a tag rename. Scales the box and its checkmark off the same `--lr-form-control-*` values
   * `<lr-input>`/`<lr-select>`/`<lr-button>` use, so controls of one `size` line up in a row. The
   * slotted label keeps the library's standard control-label type size at every tier; restyle it
   * through `::part(label)` if you want it to track the control.
   */
  size: LyraSize = 'm';

  /** Web Awesome supporting text. It wins when both mapped spellings are supplied. */
  @property({ converter: declaredDefaultConverter('') }) hint = '';
  /** Shoelace alias for {@link hint}. */
  @property({ attribute: 'help-text', converter: declaredDefaultConverter('') }) helpText = '';
  /** WA SSR slot-presence hint used before light-DOM assignment can be inspected. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  /** Error text associated with the inner checkbox; custom markup can use the `error` slot. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';
  @state() private hasLabelSlot = false;
  @state() private hasExternalLabel = false;
  private readonly slotPresence = new SlotPresenceController(this);
  private readonly labelController = new CheckedControlLabelController(this, {
    changed: present => { this.hasLabelSlot = present; },
  });
  private readonly hostDescription = new HostDescription(this, () => this[VALIDITY_ANCHOR]());
  private readonly externalLabel = new ExternalLabelPresenceController(this, {
    changed: present => { this.hasExternalLabel = present; },
    seed: read => this.seedFirstRenderState(read),
  });
  // Tracked separately from `_fieldsetDisabled` -- driven by an owning
  // `<lr-checkbox-group>` propagating its own effective (explicit-or-
  // inherited) disabled state, rather than by this checkbox's own direct
  // `formDisabledCallback()`. Kept as its own private channel (never the
  // public `disabled` property/attribute) for the same reason `_fieldsetDisabled`
  // is: so a checkbox's own explicitly-set `disabled` survives the group
  // re-enabling instead of being permanently overwritten.
  private _groupDisabled = false;
  private _indeterminate = false;
  // Shared with every other veto point in this library: `emit()` is synchronous, so a listener
  // that answers `lr-change-request` by writing `checked` itself finishes before the
  // built-in commit runs, and a before/after value compare reads "unchanged" whenever it wrote
  // back the value the control already held. The guard records that a write happened.
  private toggleGuard = new VetoWriteGuard();

  /** Group-driven disablement, on top of the control's own and its fieldset's. */
  protected override isDisabledByOwner(): boolean {
    return this._groupDisabled;
  }

  /** Unconditional, including a write of the value already held: the guard tracks that a write
   *  happened, not that a value differs. See {@link toggleGuard}. */
  protected override checkedWritten(previous: boolean): void {
    void previous;
    markVetoGuardWrite(this.toggleGuard);
    // A new default, for example from the attribute of an arriving option, is not a choice.
    const isDefault = (this as unknown as { settingDefaultChecked?: boolean }).settingDefaultChecked;
    this.notifyOwningGroup(!isDefault);
  }

  protected override valueWritten(previous: string): void {
    void previous;
    this.notifyOwningGroup();
  }

  protected override requiredMessage(): string {
    return this.localize('checkboxRequired');
  }

  // A native checkbox submits its `value` content attribute (default "on") only while checked, and
  // contributes nothing at all -- not even an empty string -- while unchecked. The restorable
  // state also carries the mixed flag.
  protected override commitFormValue(value: string): void {
    const state = `${this.checked ? 'checked' : 'unchecked'}${this.indeterminate ? '/indeterminate' : ''}`;
    this.internals.setFormValue(this.checked ? value : null, state);
  }

  // Keeps `data-invalid` (styling hook) in lockstep with `aria-invalid` (rendered from the same
  // expression in `render()`) any time validity could have changed, rather than waiting on Lit's
  // async `updated()`.
  protected override publishCustomStates(): void {
    super.publishCustomStates();
    const barred = this.isBarredFromValidation();
    this.toggleAttribute('data-invalid', !barred && this.hasInteracted && !this.internals.validity.valid);
    setCustomState(this.internals, 'indeterminate', Boolean(this.indeterminate));
  }

  override formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    this.checked = state === 'checked' || state === 'checked/indeterminate';
    this.indeterminate = state === 'checked/indeterminate' || state === 'unchecked/indeterminate';
  }

  /** Reads both component state and the UA's synchronous fieldset cascade before public actions. */
  private get liveDisabled(): boolean {
    return isLiveDisabled(this);
  }

  /** Whether the checkbox shows the mixed state; reflects to `indeterminate` and is independent of `checked`. */
  get indeterminate(): boolean {
    return this._indeterminate;
  }
  set indeterminate(next: boolean) {
    const old = this._indeterminate;
    this._indeterminate = Boolean(next);
    this.commitFormValue(this.value);
    this.updateValidity();
    this.notifyOwningGroup();
    this.requestUpdate('indeterminate', old);
  }

  override formDisabledCallback(disabled: boolean): void {
    super.formDisabledCallback(disabled);
    if (this.checked) this.notifyOwningGroup();
  }

  /** Keeps an owning aggregate's value/FormData/validity coherent in the same task as a direct
   * child property write. User events remain the group's separate public notification boundary. */
  private notifyOwningGroup(checkedWrite = false): void {
    const group = this.closest?.(tag('checkbox-group')) as (HTMLElement & {
      notifyCheckboxStateChange?: (checkbox: LyraCheckbox, checkedWrite: boolean) => void;
    }) | null;
    group?.notifyCheckboxStateChange?.(this, checkedWrite);
  }

  /** Lets an owning group raise the one request for this toggle. `undefined` means no group owns it. */
  private requestFromOwningGroup(proposed: boolean): boolean | undefined {
    return this.owningGroup?.requestCheckboxToggle?.(this, proposed);
  }

  private get owningGroup(): (HTMLElement & {
    requestCheckboxToggle?: (checkbox: LyraCheckbox, proposed: boolean) => boolean | undefined;
    commitCheckboxToggle?: (checkbox: LyraCheckbox) => void;
  }) | null {
    return this.closest?.(tag('checkbox-group')) ?? null;
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.renderRoot?.querySelector('.checkbox-owner') ?? null;
  }

  /** A host description is part of the control, so an update waits for the code that forwards it. */
  protected override scheduleUpdate(): void | Promise<unknown> {
    const pending = this.hostDescription.pending();
    if (pending) return pending.then(() => super.scheduleUpdate());
    return super.scheduleUpdate();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (typeof Node === 'undefined') {
      const group = serverSlotOwner(this, tag('checkbox-group')) as (Element & { disabled?: boolean }) | null;
      this._groupDisabled = Boolean(group?.disabled);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.hostDescription.sync();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.hostDescription.sync();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.labelController.adopted();
    this.hostDescription.adopted();
    this.externalLabel.adopted();
  }

  /** @internal Lets `<lr-checkbox-group>` restore all child defaults before one aggregate sync.
   *  Mirrors this control's own form reset: the box is pristine again (no `user-*` states, no
   *  `aria-invalid`), and a `setCustomValidity()` error survives. Needed when the group's form
   *  resets a box that belongs to another form, or the group is reset directly. */
  resetFromGroup(): void {
    this.setInteracted(false);
    this.restoreCheckedFromDefault();
  }
  /** @internal Driven by an owning `<lr-checkbox-group>`; released when the checkbox leaves the group's control. */
  setGroupDisabled(value: boolean): void {
    if (this._groupDisabled === value) return;
    this._groupDisabled = value;
    this.updateValidity();
    this.requestUpdate();
  }
  /** Activates the internal checkbox control (toggling it), mirroring `<lr-button>`'s host
   *  `click()` forwarding -- `HTMLElement.prototype.click()` is otherwise a no-op on a custom
   *  element with no native click semantics of its own. */
  override click(): void {
    if (!this.liveDisabled && !deferClick(this)) this[VALIDITY_ANCHOR]()?.click();
  }

  /** Moves focus to the internal checkbox control. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!this.liveDisabled) this[VALIDITY_ANCHOR]()?.focus(options);
  }

  /** Removes focus from the internal checkbox control. */
  override blur(): void {
    this[VALIDITY_ANCHOR]()?.blur();
  }

  private toggle(): void {
    if (this.liveDisabled) return;
    const proposed = !this.checked;
    const requestedValue = this.value;
    const initialDocument = this.ownerDocument;
    const wasConnected = this.isConnected;
    // The veto point sits BEFORE the write, not after it: a host that refuses this toggle (the
    // canonical case is an `<lr-checkbox-group>` owner refusing to let the last checked option be
    // cleared) leaves the control exactly as the user found it, instead of letting it flip and
    // snapping it back a frame later. `requestThenCommit()` also suppresses the commit when a
    // listener resolved the request by writing `checked` itself.
    const commit = (grouped = false): void => {
      // A listener that disabled, detached or adopted the box withdrew the toggle it was asked
      // about; one that changed its value withdrew the option it was asked about.
      if (
        this.liveDisabled ||
        this.value !== requestedValue ||
        this.isConnected !== wasConnected ||
        this.ownerDocument !== initialDocument
      ) return;
      // Set inside the commit, not before the veto: a REFUSED first toggle must not start
      // matching `:state(user-invalid)` for a change that never happened. A listener that resolves
      // the request by writing `checked` itself suppresses the commit, so that write counts as
      // programmatic, exactly like any other `.checked =`.
      this.setInteracted(true);
      this.checked = proposed;
      this.indeterminate = false;
      // The group reports the change: own events would give a capturing listener outside it two.
      if (grouped) {
        this.owningGroup?.commitCheckboxToggle?.(this);
        return;
      }
      const detail = { checked: this.checked, value: this.value };
      emitValueEvents(this, 'input', detail, captured => this.emit('lr-input', captured));
      emitValueEvents(this, 'change', detail, captured => this.emit('lr-change', captured));
    };
    // An owning group raises the request itself: dispatching here too would give a capture-phase
    // listener outside the group two requests with one name for one toggle.
    const mark = this.toggleGuard.open();
    const groupAnswer = this.requestFromOwningGroup(proposed);
    if (groupAnswer !== undefined) {
      if (groupAnswer && !this.toggleGuard.touchedSince(mark)) commit(true);
      return;
    }
    requestThenCommit({
      requestDetail: { checked: proposed, value: this.value },
      emitRequest: (detail, init: { cancelable: true }) =>
        requestFromComposite(this, detail.checked) ?? this.emit('lr-change-request', detail, init),
      guard: this.toggleGuard,
      commit,
    });
  }

  private onClick = (event: MouseEvent): void => {
    const owner = this[VALIDITY_ANCHOR]();
    for (const target of event.composedPath()) {
      if (target === event.currentTarget) break;
      if (
        target &&
        typeof target === 'object' &&
        (target as Node).nodeType === 1 &&
        target !== owner &&
        isActionableElement(target as Element)
      ) return;
    }
    this.toggle();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.liveDisabled || e.defaultPrevented || shouldIgnoreActivationKey(e)) return;
    // Native checkboxes toggle with Space. Enter remains available to the
    // surrounding form's own keyboard behavior.
    if (e.key === ' ' || e.key === 'Spacebar') {
      // Space would otherwise scroll the page, same as a native checkbox.
      e.preventDefault();
      this.toggle();
    }
  };

  private onBlur = (event: FocusEvent): void => {
    // Disabling a focused control can force blur before its next render.
    if (!this.liveDisabled) {
      this.setInteracted(true);
    }
    relayNativeEvent(this, event);
  };

  private onFocus = (event: FocusEvent): void => {
    if (this.liveDisabled) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  override render(): TemplateResult {
    const served = this.hydratingRender ? this.renderRoot.querySelector('[role="checkbox"]') : null;
    const state = <T>(value: T): T | typeof noChange => (served ? noChange : value);
    const disabled = served ? served.getAttribute('aria-disabled') === 'true' : this.effectiveDisabled;
    if (served && disabled !== this.effectiveDisabled) {
      this.updateBrowserDerivedState(() => this.requestUpdate());
    }
    const mixed = this.indeterminate;
    const supporting = formControlSupportingState({
      presence: this.slotPresence, idPrefix: 'checkbox', hint: this.hint,
      errorText: this.errorText, withHint: this.withHint, helpText: this.helpText,
    });
    const controlParts = [
      'box',
      'control',
      this.checked ? 'checked control--checked' : '',
      mixed ? 'indeterminate control--indeterminate' : '',
    ].filter(Boolean).join(' ');
    const describedBy = supporting.describedBy;
    const hostName = hostAriaLabel(this);
    // Barred exactly like publishCustomStates(): a disabled checkbox keeps a retained custom error
    // in its validity, but neither styling hook nor aria-invalid reports it.
    const invalid = supporting.hasError ||
      (!this.isBarredFromValidation() && this.hasInteracted && !this.internals.validity.valid);
    const hasLabel = this.renderSlotPresence(this.hasLabelSlot);
    return html`
      <div part="form-control">
        <span
          class="checkbox-layout"
          part="row"
          data-lr-control-row
          ?data-disabled=${state(disabled)}
          @click=${this.onClick}
        >
          <span
            class="checkbox-owner"
            part="base checkbox"
            role="checkbox"
            tabindex=${state(disabled ? '-1' : '0')}
            aria-checked=${mixed ? 'mixed' : this.checked ? 'true' : 'false'}
            aria-required=${this.required ? 'true' : 'false'}
            aria-invalid=${state(invalid ? 'true' : 'false')}
            aria-disabled=${state(disabled ? 'true' : 'false')}
            aria-label=${hostName ?? nothing}
            aria-labelledby=${hostName !== null || this.hasExternalLabel ? nothing : 'checkbox-label'}
            aria-describedby=${describedBy || nothing}
            @keydown=${this.onKeyDown}
            @focus=${this.onFocus}
            @blur=${this.onBlur}
          >
            <span part=${controlParts}>
              ${mixed ? indeterminateGlyph() : this.checked ? checkmarkGlyph() : nothing}
            </span>
          </span>
          <span id="checkbox-label" part="label" ?hidden=${!hasLabel}>
            <slot @slotchange=${this.labelController.onSlotChange}></slot>
          </span>
        </span>
        ${renderFormControlHintError({
          ...supporting, idPrefix: 'checkbox', hint: this.hint || this.helpText,
          errorText: this.errorText, helpTextSlot: true,
        })}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-checkbox': LyraCheckbox;
  }
}
