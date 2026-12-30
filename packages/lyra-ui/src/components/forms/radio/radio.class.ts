import { emitValueEvents } from '../../../internal/value-events.js';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { shouldIgnoreActivationKey } from '../../../internal/key-guards.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { hostDescriptionReferences } from '../../../internal/aria-reflection.js';
import { describesUnexposedRequired } from '../../../internal/form-control-template.js';
import { html, noChange, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { noteWrite } from '../../../internal/early-property-writes.js';
import { observeLyraHostAttribute } from '../../../internal/host-attribute-observer.js';
import { CheckedControlLabelController } from '../../../internal/checked-control-label.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { tag } from '../../../internal/prefix.js';
import { groupOptionSize, sizes } from '../../../internal/sizes.styles.js';
import type { LyraSize } from '../../../internal/variants.js';
import { styles } from './radio.styles.js';
import { appearanceStyles } from './radio-button.styles.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { CheckedFormAssociated, isLiveDisabled } from '../../../internal/form-associated.js';
import { SET_ANCHORED_VALIDITY } from '../../../internal/anchored-validity.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { LYRA_SIZE_VALUES } from '../../../internal/variant-values.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { serverSlotOwner } from '../../../internal/server-ancestor.js';
import { slotContentKindOf, type SlotContentKind } from '../../../internal/slot-content.js';
import { hasNestedAction } from '../../../internal/actionable-element.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_radioRequired } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

installFormControlLabelSupport();

export interface LyraRadioEventMap {
  'lr-invalid': CustomEvent<null>;
  input: Event;
  change: Event;
  'lr-change-request': CustomEvent<{ checked: boolean; value: string }>;
  'lr-input': CustomEvent<{ checked: boolean; value: string }>;
  'lr-change': CustomEvent<{ checked: boolean; value: string }>;
  'lr-activate': CustomEvent<{ value: string }>;
  focus: FocusEvent;
  blur: FocusEvent;
}

interface RadioGroupController {
  disabled: boolean;
  readonly name?: string;
  readonly size?: LyraSize;
  readonly customError?: string | null;
  setCustomValidity?: (message: string) => void;
  ownsRadio?: (radio: LyraRadio) => boolean;
  radioCheckedChanged?: (radio: LyraRadio, changed?: boolean) => void;
  reconcileRadio?: (radio: LyraRadio) => boolean;
  radioDisabledChanged?: () => void;
  releaseRadio?: (radio: LyraRadio) => void;
  selectRadio?: (radio: LyraRadio) => boolean;
}

export type RadioAppearance = 'default' | 'button';

// Closed sets: an unsupported attribute or property write resolves to the declared default, so no
// unknown tier or appearance reaches the reflected attribute or the rendered chrome.
const RADIO_APPEARANCE = literalSetConverter<RadioAppearance>(['default', 'button'], 'default');
const RADIO_SIZE = literalSetConverter<LyraSize>(LYRA_SIZE_VALUES, 'm');
// Spelled locally rather than aliased to the internal adjacent-runs type: the protected
// `buttonRunPosition` getter is part of this class's public signature, and an alias would make that
// internal type publicly reachable. The two unions are identical, so group projections still assign.
type RadioButtonRunPosition = 'standalone' | 'start' | 'middle' | 'end';

class LyraRadioBase extends LyraElement<LyraRadioEventMap> {}

/** Set while one standalone set unchecks its peers: that pass already recomputes the whole set,
 *  so each unchecked peer skips re-scanning it again. */
let uncheckingStandalonePeers = false;

/**
 * `<lr-radio>` — a form-associated single-choice control. Radios can be used
 * alone or inside `<lr-radio-group>`.
 *
 * Deliberately no hint/error chrome of its own -- the default slot already carries real, visible
 * label text (see `@slot` below), so a labeled-field frame built around `label`/`hint`/`errorText`
 * props has nothing to add here. A consumer needing shared hint/error messaging for a set of
 * options composes it once on the owning `<lr-radio-group>` (which does carry `hint`/`errorText`),
 * the same way a native radio `<fieldset>`/`<legend>` pairs with one externally-owned error node
 * shared across all its `<input type="radio">` children rather than one per option.
 * Flattened forwarding-slot changes keep the visual label wrapper synchronized; element-only and
 * decorative `aria-hidden` visuals still count as visual content. A host `aria-label` retains
 * accessible-name precedence by presence, including an explicitly empty value; whitespace-only is ignored.
 * A standalone radio is bounded by its allocation: an unbroken default label wraps within the
 * available inline size in both LTR and RTL while the circular indicator remains fixed.
 * In `appearance="button"`, the same `start`/`prefix` and `end`/`suffix` adornment aliases as
 * `<lr-radio-button>` render around the label. Empty leading, label, and trailing wrappers stay
 * hidden so only present content contributes the button's flex gaps.
 *
 * Host `aria-describedby` references resolve onto the internal radio, including button appearance,
 * and track live target changes, reconnect and document adoption. Explicit `checked` assignments
 * mark live state dirty even when unchanged; later default changes affect live state only after reset.
 *
 * Server rendering: `render-and-hydrate`. Inside a server-rendered `<lr-radio-group>` the radio takes
 * its checked, disabled, required and size state from the group; elsewhere from its own attributes.
 *
 * @customElement lr-radio
 * @slot - Label content, including forwarded or element-only visuals.
 * @slot start - Leading content in `appearance="button"`, typically an icon.
 * @slot prefix - Shoelace-compatible alias for `start` in `appearance="button"`.
 * @slot end - Trailing content in `appearance="button"`.
 * @slot suffix - Shoelace-compatible alias for `end` in `appearance="button"`.
 * @event lr-change-request - A user activation (click or Space) is about to check an unchecked
 *   standalone radio; `detail: { checked: true, value }`, while `checked` still holds `false`.
 *   Cancelable: calling `preventDefault()` leaves the radio unchecked, and none of
 *   `input`/`lr-input`/`change`/`lr-change` fire. A listener may instead resolve the request by
 *   writing `checked` itself, which also suppresses the built-in commit. A request that leaves the
 *   radio unchecked emits no `lr-activate`. A radio owned by a group emits no request; the group
 *   emits `lr-change-request` instead.
 * @event input - A standalone radio was selected; native-style and composed.
 * @event lr-input - Standalone prefixed compatibility alias for `input`.
 *   `detail: { checked, value }`.
 * @event change - A standalone radio was selected; native-style and composed.
 * @event lr-change - Standalone prefixed compatibility alias for `change`.
 *   `detail: { checked, value }`. An owning radio group emits its aggregate value-event sequence
 *   instead of any child value events.
 * @event lr-activate - A standalone radio was activated, including when it was already checked,
 *   but not when `lr-change-request` left it unchecked.
 *   `detail: { value }`. An owning radio group emits its own `lr-activate` instead.
 * @event focus - The internal radio received focus.
 * @event blur - The internal radio lost focus.
 * @event lr-invalid - The standalone radio failed a validity check. Aggregate groups emit their
 *   own alias instead. Cancelable: calling `preventDefault()` also cancels the native `invalid`
 *   event behind it, suppressing the browser's own validation bubble so an app can present the
 *   failure its own way.
 * @cssstate required - Matches while the radio is required, either by its own `required` attribute
 * or by an owning `<lr-radio-group required>`. Style with `lr-radio:state(required)`.
 * @cssstate optional - Matches while it is neither — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, including any
 * `setCustomValidity()` error.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything.
 * @cssstate user-valid - `valid`, but only after the user has interacted with this radio:
 * selecting it, blurring it, `reportValidity()`, or a submission attempt. Not after a silent
 * `checkValidity()` alone.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`: a pristine required radio is genuinely invalid, but colouring it red
 * before the user has done anything is hostile.
 * @cssstate checked - Matches while this option is selected.
 * @cssstate disabled - Matches while disabled directly, by a group, or by an ancestor fieldset.
 * @csspart base - The interactive radio control. Carries `disabled` (and, in `appearance="button"`,
 * `checked`) in the part name while that state holds.
 * @csspart circle - The circular radio indicator; also carries `checked` while selected.
 * @csspart control - WA/Shoelace name for the indicator, or the interactive button in
 * `appearance="button"`.
 * @csspart control--checked - Shoelace state alias on the selected indicator.
 * @csspart dot - The selected indicator, drawn against the circle's surface background.
 * @csspart checked-icon - WA/Shoelace name for the same selected indicator.
 * @csspart button - Shoelace button-chrome alias in `appearance="button"` mode.
 * @csspart button--checked - Shoelace selected-button state alias.
 * @csspart start - The `appearance="button"` leading-content wrapper; hidden while empty.
 * @csspart prefix - Shoelace-compatible alias on the same leading-content wrapper.
 * @csspart label - The default slot wrapper; hidden while it has no real content.
 * @csspart end - The `appearance="button"` trailing-content wrapper; hidden while empty.
 * @csspart suffix - Shoelace-compatible alias on the same trailing-content wrapper.
 * @cssprop [--lr-radio-label-font-size=var(--lr-font-size-md-sm)] - Font size of `[part='label']`.
 * @cssprop [--lr-radio-label-color=var(--lr-color-text)] - Text color of `[part='label']`.
 * @cssprop [--lr-radio-label-indent=calc(var(--lr-radio-circle-size) + var(--lr-space-s))] -
 * The inline distance from the control's start edge to the start of the label text, i.e. the
 * circle's own floor plus the gap next to it — so it tracks `size` along with the circle. Published
 * so a consumer composing per-option hint text under the label can align it without re-deriving that
 * formula from the shadow styles, and used as the source of the real gap so the two cannot drift.
 * Setting it on the element (or on `lr-radio` in your own stylesheet) moves the label; because
 * custom properties inherit down and not sideways, it is *not* readable from a sibling node in your
 * tree — align a sibling by computing the same formula from `--lr-theme-icon-button-size`,
 * `--lr-theme-form-control-height-*` and `--lr-theme-space-s`, which you control.
 * @cssprop [--lr-radio-bg=var(--lr-color-surface)] - Background of `[part='circle']`.
 * @cssprop [--lr-radio-border-color=var(--lr-color-border)] - Border color of an unchecked
 *   `[part='circle']` at rest.
 * @cssprop [--lr-radio-checked-border-color=var(--lr-color-brand)] - Border color of `[part='circle']`
 * while `checked`. Retint just this control's checked ring without touching the shared
 * `--lr-color-brand` token every other component also reads.
 * @cssprop [--lr-radio-checked-dot-color=var(--lr-color-brand)] - Background of `[part='dot']`
 * while `checked`.
 * @cssprop [--lr-radio-hover-border-color=var(--lr-color-brand)] - Indicator border while the
 * interactive row is hovered. While checked, unset falls back to `--lr-radio-checked-border-color`.
 * @cssprop [--lr-radio-active-border-color=var(--lr-radio-hover-border-color)] - Indicator border
 * while the interactive row is pressed. While checked, unset falls back to
 * `--lr-radio-checked-border-color`.
 * @cssprop [--lr-radio-active-ring-color=var(--lr-color-brand-quiet)] - Indicator ring while the
 * interactive row is pressed.
 * @cssprop [--lr-radio-invalid-border-color=var(--lr-color-danger)] - Indicator border while the
 * radio matches `:state(user-invalid)`; also the border of `<lr-radio-button>` and
 * `appearance="button"`. Unset, it follows the shared `--lr-form-control-invalid-border-color`.
 * @cssprop [--checked-icon-color=var(--lr-radio-checked-dot-color)] - WA-compatible selected-glyph
 * color alias.
 * @cssprop [--checked-icon-scale=1] - WA-compatible selected-glyph scale alias.
 * @cssprop [--lr-radio-circle-size=min(var(--lr-icon-button-size), calc(var(--lr-form-control-height) * 0.7))] -
 * Edge length of `[part='circle']`. Derived from the `size` tier's shared control height so a radio
 * lines up with an `<lr-input>`/`<lr-select>`/`<lr-button>` of the same `size`.
 * @cssprop [--lr-radio-dot-size=min(calc(var(--lr-radio-circle-size) * 0.5), calc(var(--lr-form-control-height) * 0.3))] -
 * Edge length of `[part='dot']`, capped at half the circle so it can never outgrow its ring.
 * @cssprop [--lr-radio-radius=var(--lr-radius-pill)] - Corner radius of the control's own chrome.
 * A circular indicator is fully round at every setting; `<lr-radio-button>` re-points this knob at
 * the shared control radius and swaps it for a pill when `pill` is set.
 * @cssprop [--lr-radio-button-gap=var(--lr-space-xs)] - Gap between the present start/prefix,
 * label, and end/suffix wrappers in `appearance="button"`.
 * @cssprop [--lr-radio-button-bg=var(--lr-color-surface-raised)] - `appearance="button"`: unchecked
 * button background at rest.
 * @cssprop [--lr-radio-button-border-color=var(--lr-color-border)] - `appearance="button"`: unchecked
 * button border at rest.
 * @cssprop [--lr-radio-button-hover-bg=var(--lr-color-brand-quiet)] - `appearance="button"`:
 * unchecked button background while hovered.
 * @cssprop [--lr-radio-button-hover-border-color=var(--lr-color-brand)] - `appearance="button"`:
 * unchecked button border while hovered.
 * @cssprop [--lr-radio-button-active-bg=color-mix(...)] - `appearance="button"`: unchecked button
 * background while pressed.
 * @cssprop [--lr-radio-button-active-border-color=var(--lr-radio-button-hover-border-color)] -
 * `appearance="button"`: unchecked button border while pressed.
 * @cssprop [--lr-radio-button-checked-bg=var(--lr-color-brand)] - `appearance="button"`: checked
 * button background.
 * @cssprop [--lr-radio-button-checked-border-color=var(--lr-color-brand)] - `appearance="button"`:
 * checked button border.
 * @cssprop [--lr-radio-button-checked-color=var(--lr-color-on-brand)] - `appearance="button"`:
 * checked button text color.
 * @cssprop [--lr-radio-button-checked-hover-bg=color-mix(...)] - `appearance="button"`: checked
 * button background while hovered.
 * @cssprop [--lr-radio-button-checked-hover-border-color=var(--lr-radio-button-checked-border-color)] -
 * `appearance="button"`: checked button border while hovered.
 * @cssprop [--lr-radio-button-checked-active-bg=color-mix(...)] - `appearance="button"`: checked
 * button background while pressed.
 * @cssprop [--lr-radio-button-checked-active-border-color=var(--lr-radio-button-checked-hover-border-color)] -
 * `appearance="button"`: checked button border while pressed.
 * @status stable
 * @since 4.0.0
 */
export class LyraRadio extends CheckedFormAssociated(LyraRadioBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    radioRequired: LYRA_DEFAULT_radioRequired,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Public WA-compatible intrinsic validator catalog, inherited by radio-button. */
  static get validators(): LyraFormValidator<LyraRadio>[] {
    return [currentValidityValidator('required', 'disabled', 'checked', 'value')];
  }
  static override styles = [LyraElement.styles, sizes, groupOptionSize, styles, appearanceStyles];
  static override properties = {
    pill: { type: Boolean, reflect: true },
  };

  /**
   * Control size, on the library's shared ladder. Accepts both spellings of every tier —
   * `2xs`/`xs`/`s`/`m`/`l`/`xl` and Web Awesome's `small`/`medium`/`large` — so migrating either way
   * is a tag rename. Scales the indicator off the same `--lr-form-control-*` values
   * `<lr-input>`/`<lr-select>`/`<lr-button>` use, so controls of one `size` line up in a row. The
   * slotted label keeps the library's standard control-label type size at every tier; restyle it
   * through `::part(label)` if you want it to track the control. In `appearance="button"` the label
   * follows the tier like `<lr-radio-button>`'s, unless `--lr-radio-label-font-size` is set. An
   * owning group exposes its projected tier through `effectiveSize` without overwriting this
   * authored property; likewise, `effectiveName` reports aggregate name authority without rewriting
   * `name`. An unsupported value resolves to `m`.
   * @default 'm'
   */
  @property({ reflect: true, converter: RADIO_SIZE })
  size: LyraSize = 'm';

  /** WA-compatible visual mode. `button` keeps the same radio semantics and group ownership. An
   *  unsupported value resolves to `default`.
   * @default 'default' */
  @property({ reflect: true, converter: RADIO_APPEARANCE })
  appearance: RadioAppearance = 'default';

  /**
   * Rounds the control's own chrome into a pill instead of the shared control radius. A plain
   * `<lr-radio>`'s indicator is a circle at every setting, so this is visible on
   * `<lr-radio-button>`, which inherits this class and renders rectangular chrome; it is declared
   * here so both tags carry one property with one meaning.
   */
  pill = false;

  @state() private hasLabel = false;
  @state() private startAdornment: SlotContentKind = 0;
  @state() private endAdornment: SlotContentKind = 0;
  private readonly labelController = new CheckedControlLabelController(this, {
    everySlot: true,
    changed: present => {
      this.hasLabel = present;
      this.recomputeButtonAdornments();
    },
  });
  // Radio keeps its own `name` storage: unlike the other checked controls it skips a write that
  // changes nothing. `value` is the shared checked-control accessor (`CheckedFormAssociated`), so
  // `null`, a removed attribute and an explicit `'on'` reflect exactly like a native radio's.
  private committingCustomError = false;
  private resettingCustomError = false;
  private _radioName = '';
  private _groupDisabled = false;
  private _groupRequired = false;
  private _groupSize: LyraSize | null = null;
  private _tabbable = true;
  private _buttonRunPosition: RadioButtonRunPosition = 'standalone';
  private groupOwner: RadioGroupController | null = null;
  /** The group this radio is rendered inside on the server, where no light-DOM query exists. */
  private serverGroup: (HTMLElement & RadioGroupController & { serverSelection?: string | null; required: boolean }) | null = null;
  private standaloneRoot?: Document | ShadowRoot;
  private standaloneForm: HTMLFormElement | null = null;
  private standaloneName = '';
  private standaloneMissing = false;
  // On upgrade a checked radio's name may still change when Lit restores an earlier assignment.
  // Keep the candidate until then, including a checked peer that joined the same set later.
  private initialSelection: LyraRadio | undefined =
    typeof Node !== 'undefined' && this.hasAttribute('checked') && this.hasAttribute('name') ? this : undefined;

  override get required(): boolean { return super.required; }
  override set required(value: boolean) {
    const old = super.required;
    super.required = value;
    if (old !== value) this.syncStandaloneRadios();
  }

  override get name(): string { return this._radioName; }
  override set name(value: string | null) {
    const old = this._radioName;
    const next = value ?? '';
    if (old === next) {
      if (!next && this.hasAttribute('name')) this.removeAttribute('name');
      noteWrite(this, 'name');
      return;
    }
    this._radioName = next;
    if (next) {
      if (this.getAttribute('name') !== next) this.setAttribute('name', next);
    } else if (this.hasAttribute('name')) {
      this.removeAttribute('name');
    }
    this.syncStandaloneRadios();
    this.requestUpdate('name', old);
  }
  /** A checked radio's new value re-resolves the owning group's value. */
  protected override valueWritten(previous: string): void {
    if (previous !== this.value && this.checked) this.currentGroup()?.reconcileRadio?.(this);
  }
  /** The consumer error: the owning group's while grouped, otherwise this radio's own. */
  private radioCustomMessage(): string {
    return this.currentGroup()?.customError ?? this.validityController.customValidityMessage;
  }

  override get customError(): string | null {
    return this.radioCustomMessage() || null;
  }

  override set customError(next: string | null) {
    this.setCustomValidity(next ?? '');
  }

  // A listener that answers `lr-change-request` by writing `checked` finishes before the
  // built-in commit runs; the guard records that it wrote at all.
  private readonly selectGuard = new VetoWriteGuard();

  private readingAttribute = false;
  /** @internal Whether the last write to `checked` came from the attribute. */
  checkedByAttribute = false;

  static override get observedAttributes(): string[] {
    // In a set, as the manifest would list a plain array entry as an attribute of this component's own.
    return [...new Set([...super.observedAttributes, 'slot'])];
  }

  override attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    this.readingAttribute = name === 'checked';
    try {
      super.attributeChangedCallback(name, old, value);
    } finally {
      this.readingAttribute = false;
    }
    // Moved into or out of the options of its group, which hears of it only after this task.
    if (name === 'slot' && this.renderRoot && this.isConnected) {
      this.group();
      this.syncStandaloneRadios();
    }
  }

  /** A same-value write can resolve a group request without changing the selection. */
  protected override acceptsCheckedWrite(previous: boolean, next: boolean): boolean {
    // Unconditional, including the value already held: the guard records that a write happened.
    markVetoGuardWrite(this.selectGuard);
    this.checkedByAttribute = this.readingAttribute;
    if (previous === next && !this.serverGroup) this.currentGroup()?.radioCheckedChanged?.(this, false);
    return previous !== next;
  }

  protected override checkedWritten(previous: boolean): void {
    if (!this.isConnected) return;
    const group = this.group();
    if (group) {
      // Unchanged when the group kept its own selection over this radio.
      if (this.checked !== previous) group.radioCheckedChanged?.(this);
    }
    else if (!uncheckingStandalonePeers) this.syncStandaloneRadios();
  }

  protected override isDisabledByOwner(): boolean {
    // The flag first: it is almost always unset, and every validity pass asks several times.
    return this._groupDisabled && Boolean(this.currentGroup());
  }

  protected override reportsRequired(): boolean {
    return this.effectiveRequired;
  }

  protected override requiredMessage(): string {
    return this.localize('radioRequired');
  }

  /** A grouped radio contributes nothing itself: the group is the form-associated owner. */
  protected override commitFormValue(value: string): void {
    if (this.currentGroup()) this.internals.setFormValue(null);
    else this.internals.setFormValue(this.checked ? value : null, this.checked ? 'checked' : 'unchecked');
  }

  protected override updateValidity(): void {
    const owned = Boolean(this.currentGroup());
    const violates =
      !this.isBarredFromValidation() && !owned && (this.standaloneRoot ? this.standaloneMissing : this.required && !this.checked);
    this[SET_ANCHORED_VALIDITY](violates ? { valueMissing: true } : {}, () => this.requiredMessage());
  }

  override formResetCallback(): void {
    if (this.currentGroup()) return;
    super.formResetCallback();
  }

  override formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    if (this.currentGroup()) return;
    this.checked = state === 'checked';
  }

  /** Whether the radio counts as required: its own `required`, or the `required` state projected by its owning group. */
  get effectiveRequired(): boolean {
    return this.required || (this._groupRequired && Boolean(this.currentGroup()));
  }
  /** Name used by the owning aggregate group without rewriting this option's authored `name`. */
  get effectiveName(): string {
    return this.currentGroup()?.name || this.name;
  }
  /** Size projected by the owning group without rewriting this option's authored `size`. */
  get effectiveSize(): LyraSize {
    const group = this.currentGroup();
    return group ? RADIO_SIZE.normalize(group.size) : this._groupSize ?? this.size;
  }

  private syncFormState(): void {
    this.commitFormValue(this.value);
    this.updateValidity();
  }
  /** @internal Matches on a part *token*, not the whole attribute: `<lr-radio-button>` encodes
   *  `checked`/`disabled` into the same part name (state after `::part()` never matches, so it has
   *  to live there), and an exact `[part="base"]` would silently stop finding the anchor the moment
   *  a second token appeared -- taking `click()`, `focus()` and validity anchoring with it. */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.renderRoot?.querySelector('[part~="base"]') ?? null;
  }

  private stopDescribedByObserve?: () => void;

  private readonly description = new HostDescriptionController(
    this,
    () => this[VALIDITY_ANCHOR](),
    () => {
      const node = this.renderRoot?.querySelector<HTMLElement>('#radio-required');
      return node ? [node] : [];
    },
  );

  private externalDescriptionText(): string {
    if (typeof Node === 'undefined') return '';
    return hostDescriptionReferences(this)
      .map((node) => node.textContent?.trim() ?? '')
      .filter(Boolean)
      .join(' ');
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.stopDescribedByObserve?.();
    this.stopDescribedByObserve = observeLyraHostAttribute(this, 'aria-describedby', () => {
      this.requestUpdate();
    });
    this.addEventListener('slotchange', this.onAdornmentSlotChange);
    this.group();
    this.syncStandaloneRadios();
  }

  override formDisabledCallback(disabled: boolean): void {
    super.formDisabledCallback(disabled);
    const group = this.currentGroup();
    if (this.checked) group?.reconcileRadio?.(this);
    group?.radioDisabledChanged?.();
  }

  /** @internal Reconcile standalone sets when the platform changes this control's form owner. */
  formAssociatedCallback(): void {
    this.syncStandaloneRadios();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.labelController.adopted();
    this.description.adopted();
  }

  override disconnectedCallback(): void {
    this.stopDescribedByObserve?.();
    this.stopDescribedByObserve = undefined;
    this.removeEventListener('slotchange', this.onAdornmentSlotChange);
    this.syncStandaloneRadios();
    super.disconnectedCallback();
  }

  /** @internal Aggregate groups restore every owned option in one synchronous normalization pass. */
  resetFromGroup(): void {
    this.setInteracted(false);
    this.restoreCheckedFromDefault();
  }
  /** @internal Driven by an owning `<lr-radio-group>`; released when the radio leaves the group's control. */
  setGroupDisabled(value: boolean): void {
    if (this._groupDisabled === value) return;
    this._groupDisabled = value;
    // Group disablement bars constraint validation exactly like the radio's own `disabled`.
    this.updateValidity();
    this.requestUpdate();
  }
  /** @internal Driven by an owning `<lr-radio-group>`; released when the radio leaves the group's control. */
  setGroupRequired(value: boolean): void {
    if (this._groupRequired === value) return;
    this._groupRequired = value;
    this.updateValidity();
    this.requestUpdate();
  }
  /** @internal Projects aggregate size while preserving the authored public property/attribute. */
  setGroupSize(value: LyraSize | null): void {
    if (this._groupSize === value) return;
    this._groupSize = value;
    this.toggleAttribute('data-lr-group-size', value !== null);
    this.requestUpdate();
  }
  /** @internal Whether this radio is its group's tab stop. */
  get groupTabbable(): boolean { return this._tabbable; }
  /** @internal Roving-tabindex state driven by an owning `<lr-radio-group>`. */
  setGroupTabbable(value: boolean): void {
    if (this._tabbable === value) return;
    this._tabbable = value;
    this.requestUpdate();
  }
  /** @internal Actual visual-run position projected by an owning group after layout. */
  setButtonRunPosition(value: RadioButtonRunPosition): void {
    if (this._buttonRunPosition === value) return;
    this._buttonRunPosition = value;
    this.requestUpdate();
  }
  /** @internal Claims this radio for one owning `<lr-radio-group>`. */
  setGroupOwner(owner: RadioGroupController): void {
    if (this.groupOwner === owner) return;
    this.groupOwner?.releaseRadio?.(this);
    const standaloneCustomError = this.validityController.customValidityMessage;
    this.groupOwner = owner;
    this.syncStandaloneRadios();
    if (standaloneCustomError && owner.setCustomValidity) {
      owner.setCustomValidity(standaloneCustomError);
      this.validityController.setCustomValidity('');
      // The error moved to the group, which reflects it; this radio's attribute is only its own.
      this.committingCustomError = true;
      try {
        this.reflectCustomError('');
      } finally {
        this.committingCustomError = false;
      }
    }
    this.commitFormValue(this.value);
    // A radio that is valid already stays so: the group now holds the requirement.
    if (standaloneCustomError || !this.internals.validity.valid) this.updateValidity();
  }
  /** @internal Releases state imposed by the specified owning `<lr-radio-group>`. */
  releaseGroupOwner(owner: RadioGroupController): void {
    if (this.groupOwner !== owner) return;
    this.groupOwner = null;
    this.syncStandaloneRadios();
    this.setGroupRequired(false);
    this.setGroupDisabled(false);
    this.setGroupSize(null);
    this.setGroupTabbable(true);
    this.setButtonRunPosition('standalone');
    this.syncFormState();
  }

  /**
   * Sets or clears a consumer-supplied validation error — the standard channel for a server-side
   * rejection ("that plan is no longer available") that no client-side constraint can express. A
   * non-empty `message` raises `customError` and becomes `validationMessage`, so the control fails
   * `checkValidity()`, blocks form submission, and matches `:state(invalid)`; `''` clears it.
   *
   * Clearing restores the control's own computed validity rather than forcing it valid: a
   * required-and-unselected radio whose custom error is cleared stays `valueMissing`. The custom
   * error also survives every intrinsic recomputation in between (each selection, and every
   * group-driven `required` change, re-runs `updateValidity()`) and a form reset, exactly like a
   * native control — only another `setCustomValidity('')` clears it.
   *
   * A standalone radio owns this validity. Inside `<lr-radio-group>`, the group is the aggregate
   * form-associated owner, so this method delegates the consumer error to the group.
   *
   * The message is caller-supplied content, so it is used verbatim and never localized here.
   */
  override setCustomValidity(message: string): void {
    if (this.committingCustomError) {
      if (this.resettingCustomError) this.applyCustomValidity(message ?? '');
      return;
    }
    const old = this.radioCustomMessage() || null;
    this.committingCustomError = true;
    try {
      this.applyCustomValidity(message ?? '');
      this.reflectCustomError(this.ownCustomMessage());
    } finally {
      this.committingCustomError = false;
    }
    this.requestUpdate('customError', old, { reflect: false });
  }

  private applyCustomValidity(message: string): void {
    const group = this.currentGroup();
    if (group?.setCustomValidity) {
      group.setCustomValidity(message);
      return;
    }
    this.validityController.setCustomValidity(message);
    this.syncValidityStates();
    this.requestUpdate();
  }

  /** The message this radio's own `custom-error` attribute carries: none while a group owns the
   *  error, so clearing it on the group leaves no stale attribute to resurrect on release. */
  private ownCustomMessage(): string {
    return this.currentGroup() ? '' : this.radioCustomMessage();
  }

  /** Mirrors a message to the `custom-error` attribute. Re-entrant writes made by that
   *  mirroring (or by a group republishing the message) are ignored while a commit is running. */
  private reflectCustomError(message: string): void {
    if (message) {
      if (this.getAttribute('custom-error') !== message) this.setAttribute('custom-error', message);
    } else if (this.hasAttribute('custom-error')) {
      this.removeAttribute('custom-error');
    }
  }

  /** Clears consumer-supplied validity on the standalone radio or its owning group. */
  override resetValidity(): void {
    if (this.committingCustomError) return;
    const old = this.radioCustomMessage() || null;
    this.committingCustomError = true;
    this.resettingCustomError = true;
    try {
      this.applyCustomValidity('');
      this.reflectCustomError(this.ownCustomMessage());
    } finally {
      this.resettingCustomError = false;
      this.committingCustomError = false;
    }
    this.requestUpdate('customError', old, { reflect: false });
  }

  // `isLiveDisabled()`: an ancestor fieldset's `:disabled` leads `formDisabledCallback()`.
  override click(): void {
    if (!isLiveDisabled(this) && !deferClick(this)) this[VALIDITY_ANCHOR]()?.click();
  }
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this[VALIDITY_ANCHOR]()?.focus(options);
  }
  override blur(): void {
    this[VALIDITY_ANCHOR]()?.blur();
  }
  /** The server has no slot changes or group sync, so a radio reads its group's state itself. The
   *  group's selection decides, an empty string or `null` too; without one, the radio's own `checked` attribute stands. */
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.adornmentsUnread && this.appearance === 'button') this.labelController.refresh();
    if (this.initialSelection) {
      const selected = this.initialSelection;
      this.initialSelection = undefined;
      if (this.checked && this.standaloneRoot) {
        this.refreshStandaloneSet(this.standaloneRoot, this.standaloneForm, this.standaloneName, selected);
      }
    }
    if (typeof Node !== 'undefined') return;
    const group = serverSlotOwner(this, tag('radio-group')) as typeof this.serverGroup;
    if (!group) return;
    this.serverGroup = group;
    const selection = group.serverSelection;
    if (selection !== undefined) this.checked = selection === this.value;
    this.setGroupDisabled(group.disabled);
    this.setGroupRequired(group.required && !group.disabled);
    this.setGroupSize(group.size ?? null);
    this.setGroupTabbable(this.checked || selection == null);
  }

  private currentGroup(): RadioGroupController | null {
    if (this.serverGroup) return this.serverGroup;
    // Construction and nested Lit SSR happen before usable light-DOM ancestry exists. Defer
    // ownership discovery until connection, and tolerate partial DOM shims with no `closest()`.
    if (!this.isConnected) return null;
    // The usual case, asked several times in every update: a direct child of the group that claimed it.
    if (this.groupOwner && this.parentElement === (this.groupOwner as unknown) && !this.getAttribute('slot')) {
      return this.groupOwner;
    }
    const closest = (this as unknown as { closest?: (selector: string) => Element | null }).closest;
    if (typeof closest !== 'function') return null;
    const group = closest.call(this, tag('radio-group')) as
      | (HTMLElement & RadioGroupController) | null;
    return group?.isConnected && group.ownsRadio?.(this) ? group : null;
  }
  private group(): RadioGroupController | null {
    const group = this.currentGroup();
    if (!group) {
      this.groupOwner?.releaseRadio?.(this);
      return null;
    }
    this.setGroupOwner(group);
    group.reconcileRadio?.(this);
    return group;
  }
  /** @internal Group-driven activation (arrow keys). Shares the click/Space path so every
   *  modality emits the same native/prefixed value-event sequence from the owning group. Returns
   *  whether the activation stood (`false` when refused or redirected). */
  activateFromGroup(): boolean {
    return this.select();
  }

  private select(): boolean {
    const group = this.group();
    if (isLiveDisabled(this)) return false;
    if (group) {
      const wasChecked = this.checked;
      const selected = group.selectRadio?.(this) ?? false;
      if (!wasChecked && this.checked) this.setInteracted(true);
      return selected;
    }
    if (!this.checked) {
      const { isConnected, ownerDocument, value } = this;
      requestThenCommit({
        requestDetail: { checked: true, value },
        emitRequest: (detail, init: { cancelable: true }) =>
          this.emit('lr-change-request', detail, init),
        guard: this.selectGuard,
        commit: () => {
          // A listener that detached the radio, moved it to another document or handed it to a
          // group took it out of the set the request was made in, and one that changed its value
          // changed the proposal itself, so nothing commits.
          if (isLiveDisabled(this) || this.checked || this.value !== value || this.isConnected !== isConnected ||
              this.ownerDocument !== ownerDocument || this.currentGroup()) return;
          this.setInteracted(true);
          this.checked = true;
          const detail = { checked: true, value: this.value };
          emitValueEvents(this, 'input', detail, captured => this.emit('lr-input', captured));
          emitValueEvents(this, 'change', detail, captured => this.emit('lr-change', captured));
        },
      });
      if (!this.checked) return false;
    }
    this.emit('lr-activate', { value: this.value });
    return true;
  }
  /** Follow native tree, form and name boundaries, including externally associated controls.
   * Refresh only on selection, requiredness and membership changes. */
  private syncStandaloneRadios(): void {
    const root = this.isConnected && this.name && !this.currentGroup()
      ? this.getRootNode() as Document | ShadowRoot : undefined;
    const form = root ? this.form : null;
    const oldRoot = this.standaloneRoot;
    const oldForm = this.standaloneForm;
    const oldName = this.standaloneName;
    this.standaloneRoot = root;
    this.standaloneForm = form;
    this.standaloneName = this.name;
    if (oldRoot && (oldRoot !== root || oldForm !== form || oldName !== this.name)) {
      this.refreshStandaloneSet(oldRoot, oldForm, oldName);
    }
    if (root) this.refreshStandaloneSet(root, form, this.name);
    else if (oldRoot) this.updateValidity();
  }

  private refreshStandaloneSet(
    root: Document | ShadowRoot, form: HTMLFormElement | null, name: string, initial?: LyraRadio,
  ): void {
    const candidates = 'getElementsByName' in root ? root.getElementsByName(name)
      : root.querySelectorAll(`${tag('radio')},${tag('radio-button')}`);
    const peers: LyraRadio[] = [];
    for (const element of candidates) {
      const peer = element as LyraRadio;
      if (peer.standaloneRoot === root && peer.standaloneForm === form && peer.standaloneName === name) peers.push(peer);
    }
    if (!this.initialSelection && this.checked && peers.includes(this)) {
      const selected = initial?.checked && peers.includes(initial) ? initial : this;
      const nested = uncheckingStandalonePeers;
      uncheckingStandalonePeers = true;
      try {
        for (const peer of peers) {
          if (peer === selected || !peer.checked) continue;
          if (!peer.initialSelection) peer.setCheckedPreservingDirty(false);
          else if (!initial) peer.initialSelection = this;
        }
      } finally {
        uncheckingStandalonePeers = nested;
      }
    }
    const missing = peers.some(peer => peer.required) && !peers.some(peer => peer.checked);
    for (const peer of peers) {
      if (peer.standaloneMissing !== missing || peer === this) {
        peer.standaloneMissing = missing;
        peer.updateValidity();
      }
    }
  }
  /** Actual contiguous button-run position. Standalone and non-adjacent controls stay rounded. */
  protected get buttonRunPosition(): RadioButtonRunPosition { return this._buttonRunPosition; }

  // Protected rather than private so `<lr-radio-button>` can render different chrome around the
  // identical activation contract instead of reimplementing (and drifting from) it.
  protected onClick: () => void = (event?: MouseEvent): void => {
    if (event && hasNestedAction(event)) {
      event.stopPropagation();
      return;
    }
    if (!event?.defaultPrevented) this.select();
  };
  protected onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreActivationKey(event)) return;
    if (hasNestedAction(event)) {
      event.stopPropagation();
      return;
    }
    if (isLiveDisabled(this)) return;
    if (event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      this.select();
    }
  };
  protected onFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };
  protected onBlur = (event: FocusEvent): void => {
    // `:disabled` leads `effectiveDisabled` while a fieldset's forced blur is being delivered.
    if (!isLiveDisabled(this)) {
      this.setInteracted(true);
    }
    relayNativeEvent(this, event);
  };
  private assignedAdornmentNodes(names: readonly string[]): Node[] {
    const slots = names
      .map((name) => this.renderRoot.querySelector<HTMLSlotElement>(`slot[name="${name}"]`))
      .filter((slot): slot is HTMLSlotElement => Boolean(slot));
    if (slots.length > 0) {
      return slots.flatMap((slot) => slot.assignedNodes({ flatten: true }));
    }
    const children = (this as unknown as { children?: HTMLCollection }).children;
    return (children ? Array.from(children) : [])
      .filter((element) => names.includes(attributeOf(element, 'slot') ?? ''))
      .flatMap((element) => {
        if (element.localName !== 'slot') return [element];
        const forwardingSlot = element as HTMLSlotElement;
        return forwardingSlot.assignedNodes().length > 0
          ? forwardingSlot.assignedNodes({ flatten: true })
          : Array.from(forwardingSlot.childNodes);
      });
  }

  /** A round radio shows no adornments; they are read once it takes the button look. */
  private adornmentsUnread = false;

  private recomputeButtonAdornments(): void {
    this.adornmentsUnread = this.appearance !== 'button' && this.localName === tag('radio');
    if (this.adornmentsUnread) return;
    this.startAdornment = slotContentKindOf(this.assignedAdornmentNodes(['start', 'prefix']));
    this.endAdornment = slotContentKindOf(this.assignedAdornmentNodes(['end', 'suffix']));
  }

  private onAdornmentSlotChange = (): void => this.labelController.refresh();

  /** @internal Shared button-slot projection for `<lr-radio>` and `<lr-radio-button>`. */
  protected renderButtonContent(): TemplateResult {
    return html`
      <span part="start prefix" ?hidden=${!this.renderSlotPresence(this.startAdornment > 0)}
        ?data-textless=${this.startAdornment === 2}>
        <slot name="start" @slotchange=${this.onAdornmentSlotChange}></slot>
        <slot name="prefix" @slotchange=${this.onAdornmentSlotChange}></slot>
      </span>
      <span part="label" ?hidden=${!this.renderSlotPresence(this.hasLabel)}
        ><slot @slotchange=${this.labelController.onSlotChange}></slot
      ></span>
      <span part="end suffix" ?hidden=${!this.renderSlotPresence(this.endAdornment > 0)}
        ?data-textless=${this.endAdornment === 2}>
        <slot name="end" @slotchange=${this.onAdornmentSlotChange}></slot>
        <slot name="suffix" @slotchange=${this.onAdornmentSlotChange}></slot>
      </span>
    `;
  }

  /** @internal The button chrome `<lr-radio appearance="button">` and `<lr-radio-button>` share. */
  protected renderButtonControl(): TemplateResult {
    return this.renderControl(true);
  }

  private get invalid(): boolean {
    return !this.isBarredFromValidation() && this.hasInteracted && !this.internals.validity.valid;
  }

  override render(): TemplateResult {
    return this.renderControl(this.appearance === 'button');
  }

  /** One interactive node for both appearances: an `appearance` change patches it in place, so a
   *  focused radio keeps focus and emits no `blur`. Only its parts and children differ. */
  private renderControl(button: boolean): TemplateResult {
    // The group's state reaches the browser's radio before or after this first render, depending on
    // which definition loads first. A hydrating render therefore leaves the server's attributes
    // alone and reads its parts from them; the label sample always queues the next render, which
    // writes the current ones.
    const served = this.hydratingRender ? this.renderRoot.querySelector('[role="radio"]') : null;
    const state = <T>(value: T): T | typeof noChange => (served ? noChange : value);
    const disabled = served ? served.getAttribute('aria-disabled') === 'true' : this.effectiveDisabled;
    const checked = served ? served.getAttribute('aria-checked') === 'true' : this.checked;
    const parts = (button
      ? ['base', 'button', 'control', checked ? 'checked button--checked' : '', disabled ? 'disabled' : '']
      : ['base', disabled ? 'disabled' : '']
    ).filter(Boolean).join(' ');
    const standaloneRequired = !this.currentGroup() && this.effectiveRequired;
    const requiredCue = standaloneRequired && this.localize('radioRequired');
    const showRequiredDescription = describesUnexposedRequired(
      requiredCue,
      requiredCue ? this.externalDescriptionText() : '',
    );
    return html`
      <span part=${parts} data-run=${button ? this.buttonRunPosition : nothing} role="radio"
        tabindex=${state(disabled || !this._tabbable ? '-1' : '0')}
        aria-checked=${state(checked ? 'true' : 'false')}
        aria-disabled=${state(disabled ? 'true' : 'false')}
        aria-invalid=${state(this.invalid ? 'true' : 'false')}
        aria-label=${hostAriaLabel(this) ?? nothing}
        @click=${this.onClick} @keydown=${this.onKeyDown} @focus=${this.onFocus} @blur=${this.onBlur}>
        ${button ? this.renderButtonContent() : this.renderIndicatorContent(checked)}
      </span>${showRequiredDescription ? html`<span id="radio-required" hidden>${requiredCue}</span>` : nothing}
    `;
  }

  private renderIndicatorContent(checked: boolean): TemplateResult {
    const controlParts = ['circle', 'control', checked ? 'checked control--checked' : '']
      .filter(Boolean).join(' ');
    return html`
      <span part=${controlParts}>${checked ? html`<span part="dot checked-icon"></span>` : nothing}</span>
      <span part="label" ?hidden=${!this.renderSlotPresence(this.hasLabel)}><slot @slotchange=${this.labelController.onSlotChange}></slot></span>
    `;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-radio': LyraRadio; } }
