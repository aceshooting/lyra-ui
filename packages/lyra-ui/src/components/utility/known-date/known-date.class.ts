import { calendarDayInstant, calendarDayOf } from '../../../internal/zoned-calendar-day.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { installInteractionOnInvalid } from '../../../internal/invalid-event-alias.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { literalSetConverter, declaredDefaultConverter, optionalStringConverter, viewAccessors } from '../../../internal/converters.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import {
  FormAssociated,
  isBarredFromValidation,
} from '../../../internal/form-associated.js';
import {
  SET_ANCHORED_VALIDITY,
  VALIDITY_ANCHOR,
  type IntrinsicValidityMessage,
} from '../../../internal/anchored-validity.js';
import { isAccessibilityVisible } from '../../../internal/accessibility-exposure.js';
import {
  acquireResolvedAriaRelationship,
  type ResolvedAriaRelationshipLease,
} from '../../../internal/aria-controls.js';
import { sizes } from '../../../internal/sizes.styles.js';
import {
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraAppearance,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
  type LyraSize,
} from '../../../internal/variants.js';
import { styles } from './known-date.styles.js';
import { localeDateOrder, localeDigitMap, normalizeLocaleDigits } from '../../../internal/locale-date.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import {
  isImplicitSubmission,
  submitOnEnter,
} from '../../../internal/submit-on-enter.js';
import { setCustomState } from '../../../internal/custom-states.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import { formatISO, parseISO } from '../../../internal/calendar-core.js';
import { getDateTimeFormat } from '../../../internal/intl-cache.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { isEditEcho, isLiveDisabled } from '../../../internal/form-associated.js';
import {
  currentValidityValidator,
  type LyraFormValidator,
} from '../../forms/form-validator.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_dateInputInvalid, LYRA_DEFAULT_dateInputMaxMessage, LYRA_DEFAULT_dateInputMinMessage, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_knownDateMonth, LYRA_DEFAULT_knownDateYear, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_knownDateDay } from '../../../internal/default-strings/utility.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** An explicit empty label is a caller opt-out; a whitespace-only one falls back to the default. */
function fieldLabelText(label: string | undefined): string | undefined {
  return label === '' ? '' : normalizeLabel(label);
}

export type LyraKnownDateField = 'day' | 'month' | 'year';
export type LyraKnownDateAppearance = Extract<
  LyraAppearance,
  'filled' | 'outlined' | 'filled-outlined'
>;

const KNOWN_DATE_APPEARANCE = literalSetConverter<LyraKnownDateAppearance>(
  ['filled', 'outlined', 'filled-outlined'],
  'outlined',
);

/** The three raw field strings exposed by `<lr-known-date>`. */
export interface LyraKnownDateParts {
  day: string;
  month: string;
  year: string;
}

const EMPTY_PARTS: Readonly<LyraKnownDateParts> = Object.freeze({
  day: '',
  month: '',
  year: '',
});

export interface LyraKnownDateEventDetail {
  /** Canonical ISO 8601 date (`YYYY-MM-DD`), or `''` while incomplete/invalid. Mirrors `value`. */
  value: string;
  /** Per-field raw text as currently typed, always present even while incomplete. */
  day: string;
  month: string;
  year: string;
  /** Which field the user was last editing when this event fired. */
  field: LyraKnownDateField;
}

export interface LyraKnownDateEventMap {
  'lr-invalid': CustomEvent<null>;
  'lr-input': CustomEvent<LyraKnownDateEventDetail>;
  'lr-change': CustomEvent<LyraKnownDateEventDetail>;
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
}

class LyraKnownDateBase extends LyraElement<LyraKnownDateEventMap> {}

/**
 * `<lr-known-date>` — a date a user already knows (a birthdate, a passport
 * issue/expiry date) collected as three plain, labeled day/month/year number
 * fields in the locale's natural field order, rather than a calendar popup.
 * Form-associated; the submitted form value is always canonical ISO 8601
 * (`YYYY-MM-DD`), or `''` while any field is blank or the combination isn't a
 * real calendar date. Mirrors Web Awesome's `wa-known-date` API surface under
 * `lr-`. `appearance` and `pill` mirror its field treatments, while `size` uses this library's
 * shared `2xs`–`xl` ladder and also accepts the upstream `small`/`medium`/`large` spellings — the
 * same ladder every other Lyra form control sits on. The shared `FormAssociated` surface supplies
 * the upstream `form` owner contract.
 *
 * A field's own `<input>` shows exactly what was typed (never reformatted or
 * reverted) -- only the composite `value` is zero-padded. Auto-advance
 * (typing a field's last digit moves focus to the next field) and
 * backspace-to-previous-field-when-empty are this library's own additions on
 * top of Web Awesome's bare typing model, which documents no auto-advance;
 * don't remove them to "restore" WA parity. Arrow-key field-to-field
 * navigation at a field's text boundary is RTL-aware: the *physical* key that
 * means "toward the next field" flips under an inherited `dir="rtl"`, while
 * the field order itself (locale-derived) does not. Locale digits such as
 * Arabic-Indic and Persian numerals are accepted and normalized to the
 * canonical ASCII digits used by the ISO form value.
 *
 * Pressing Enter in any of the three fields performs the implicit form submission a native
 * `<input>` would (see `internal/submit-on-enter.ts` — the fields live in a shadow root and have no
 * form owner, so the platform can never do it here), flushing any pending `change` first.
 *
 * No resizable text-editing surface exists (three fixed-width digit fields),
 * so resize forwarding doesn't apply, and `spellcheck`/`autocapitalize`/
 * `autocorrect`/`wrap` don't meaningfully apply to 2–4-digit numeric fields
 * either -- the same carve-out `lr-input[type="number"]` already documents.
 * Visible validation-message changes are appended to a pre-mounted light-DOM assertive live
 * region. Hidden, inert, CSS-hidden, and `aria-hidden` slotted error content is excluded from the
 * announcement text, and no error is announced while the control or a composed ancestor is
 * hidden. Initial and reconnected validation state remains silent.
 *
 * Host `aria-describedby` resolves external guidance onto the aggregate date fieldset;
 * each native field retains its local hint/error guidance. Removed label/hint attributes
 * render as absent. Disabled native fields retain their resting border on hover or press.
 *
 * @customElement lr-known-date
 * @event lr-input - Typed value edit notification; `detail` carries `{ value, day, month, year, field }`.
 * @event lr-change - Typed value commit notification; `detail` carries `{ value, day, month, year, field }`.
 * @event {InputEvent} input - A bubbling, composed native `InputEvent` fired on every keystroke in
 *   any field, retaining the originating edit's `inputType`. Listen for `lr-input` to get the parts
 *   of the date.
 * @event {Event} change - A bubbling, composed native `Event` fired when a field loses focus
 *   (including a Tab/auto-advance move away from it) and the composite value has newly transitioned
 *   to a different complete date, or from complete back to incomplete/blank. Programmatic
 *   `value`/`valueAsDate` assignment stays silent. Listen for `lr-change` to get the parts of the date.
 * @event {FocusEvent} focus - Re-dispatched, bubbling and composed, when any of the three internal fields
 *   receives focus. Internal field-to-field moves use a null `relatedTarget`; external targets
 *   are preserved.
 * @event {FocusEvent} blur - Re-dispatched, bubbling and composed, once when focus leaves all three internal
 *   fields for something outside the control -- not once per internal field-to-field Tab.
 * @event lr-invalid - The composite date failed a validity check; cancelable. Calling
 *   `preventDefault()` also cancels the native `invalid` event it aliases, suppressing the
 *   browser's own validation bubble and `reportValidity()`'s focus/scroll.
 * @slot label - Custom label/legend content; replaces the `label` attribute's text when slotted.
 * @slot hint - Custom hint content.
 * @slot error - Custom error content.
 * @csspart base - Compatibility name for the outer wrapper; use `known-date`.
 * @csspart known-date - The outer wrapper around legend, fieldset, hint, and error. It is the same
 *   node as `base` and `form-control`.
 * @csspart form-control - The outer wrapper. It is the same node as `base` and `known-date`.
 * @csspart fieldset - The `<fieldset>` grouping the three fields.
 * @csspart legend - The `<legend>` element (or label box in `label-placement="start"`).
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of the date fields.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the fields: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the fields, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the fields.
 * @cssprop [--lr-form-control-font-size] - Size-tier font size for the date fields.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=var(--lr-color-text)] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @csspart form-control-label - The visible label wrapper inside the legend.
 * @csspart fields - The row wrapping the three field blocks.
 * @csspart form-control-input - Alias on the fields row matching other form controls.
 * @csspart field - Each field block (label + input), repeated three times; distinguished by
 *   `data-field="day"|"month"|"year"`.
 * @csspart field-day - Added to the day field block.
 * @csspart field-month - Added to the month field block.
 * @csspart field-year - Added to the year field block.
 * @csspart field-input - The native per-field `<input type="text" inputmode="numeric">`, repeated
 *   three times; distinguished by `data-field="day"|"month"|"year"`.
 * @csspart field-label - The small visible per-field text label ("Day"/"Month"/"Year").
 * @csspart hint - The hint message.
 * @csspart error - The validation message.
 * @cssprop [--lr-known-date-field-padding-block=var(--lr-form-control-padding-block)] - Block
 *   padding of each `field-input`; its private default follows `size` through the shared ladder.
 * @cssprop [--lr-known-date-field-padding-inline=var(--lr-form-control-padding-inline)] - Inline
 *   padding of each `field-input`; its private default follows `size` through the shared ladder.
 * @cssprop [--lr-known-date-field-font-size=var(--lr-form-control-font-size)] - Font size of each
 *   `field-input`; its private default follows `size` through the shared ladder.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Font-size floor of each `field-input`
 *   under a coarse or hover-less pointer, which stops mobile Safari zooming on focus. `0px`
 *   disables it.
 * @cssprop [--lr-known-date-field-min-height=max(var(--lr-form-control-height),var(--lr-size-24px))]
 *   - Minimum block size of each `field-input`; its private default follows `size`
 *   (`2xs`/`xs`→`24px`,
 *   `s`→`2rem`, `m`→`2.25rem`, `l`→`2.5rem`, `xl`→`3.5rem`) -- the same shared control-height
 *   ladder `lr-input`/`lr-date-input` sit on, so a birthdate field in a form row beside those
 *   controls renders at the same height. The `max()` floors the two smallest tiers at WCAG 2.2
 *   SC 2.5.8's 24px pointer-target minimum. At the small tiers the floor exceeds the field's own
 *   content height and actively pins the rendered box; at `l`/`xl` the content height already clears
 *   it, so those two tiers are unaffected. An inherited or direct public value wins in every tier.
 * @cssprop --lr-known-date-field-height - Exact block size of each `field-input`. Undeclared by
 *   default, so the field grows to fit its content, floored by `--lr-known-date-field-min-height`.
 *   Set it to pin a fixed height.
 * @cssprop [--lr-known-date-field-gap=var(--lr-space-s)] - Gap between the three field blocks.
 * @cssprop [--lr-known-date-day-field-width=var(--lr-size-3-5em)] - Inline size of the day field.
 * @cssprop [--lr-known-date-month-field-width=var(--lr-size-3-5em)] - Inline size of the month
 *   field.
 * @cssprop [--lr-known-date-year-field-width=var(--lr-size-5em)] - Inline size of the year field.
 * @cssprop [--lr-known-date-invalid-border-color=var(--lr-color-danger)] - Border color of each
 *   `field-input` while `:host([data-invalid])` is set.
 * @cssprop [--lr-form-control-required-content=' *'] - The required-field marker, rendered after
 * the `legend` box. Set it to `''` to suppress the marker, or to any other quoted
 * string (`' (required)'`, a localized word) to replace it. Caller-supplied content, so it is never
 * localized here.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Color of that marker,
 * retunable without touching any other danger-coloured surface.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * marker.
 * @cssstate blank - The composite value is empty or incomplete.
 * @cssstate disabled - The control is disabled directly or through an ancestor fieldset.
 * @cssstate required - Matches while `required` is set. Style with `lr-known-date:state(required)`.
 * @cssstate optional - Matches while `required` is not set — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, including any
 * `setCustomValidity()` error. Never matches while disabled or readonly.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything. Never matches while disabled or readonly.
 * @cssstate user-valid - `valid`, but only after the user has interacted: an edit, a blur,
 * `reportValidity()`, or a submission attempt.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`, so a pristine required field is not painted red before the user acts.
 * @status stable
 * @since 4.0.0
 */
export class LyraKnownDate extends FormAssociated(LyraKnownDateBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    dateInputInvalid: LYRA_DEFAULT_dateInputInvalid,
    dateInputMaxMessage: LYRA_DEFAULT_dateInputMaxMessage,
    dateInputMinMessage: LYRA_DEFAULT_dateInputMinMessage,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    knownDateDay: LYRA_DEFAULT_knownDateDay,
    knownDateMonth: LYRA_DEFAULT_knownDateMonth,
    knownDateYear: LYRA_DEFAULT_knownDateYear,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraKnownDate>[] {
    return [
      currentValidityValidator(
        'required',
        'disabled',
        'readonly',
        'value',
        'min',
        'max'
      ),
    ];
  }

  // The shared ladder sits before this component's own sheet so the per-tier `--lr-form-control-*`
  // knobs are already declared by the time the `--lr-known-date-field-*` surface reads them.
  static override styles = [LyraElement.styles, sizes, styles];

  static override properties = {
    min: {
      reflect: true,
      noAccessor: true,
      converter: {
        fromAttribute: (value: string | null) => value ?? '',
        toAttribute: (value: string) => value || null,
      },
    },
    max: {
      reflect: true,
      noAccessor: true,
      converter: {
        fromAttribute: (value: string | null) => value ?? '',
        toAttribute: (value: string) => value || null,
      },
    },
    readonly: { type: Boolean, reflect: true, noAccessor: true },
    parts: { attribute: false, noAccessor: true },
    ...viewAccessors('valueAsDate', 'validationTarget'),
  };

  /** Control density, on the library's shared six-step ladder — `'m'` by default. Scales each
   *  field's height floor, padding, font size and corner radius together, so a birthdate field
   *  lines up with the `lr-input`/`lr-date-input` beside it at the same declared size.
   *  `'small'`/`'medium'`/`'large'` are accepted as synonyms of `'s'`/`'m'`/`'l'`. Every tier
   *  resolves to at least the 24px pointer-target floor, so even `'2xs'` stays usable. */
  @property({ reflect: true, converter: requiredSizeConverter }) size: LyraSize = 'm';

  /** The field fill treatment. */
  @property({ reflect: true, converter: KNOWN_DATE_APPEARANCE }) appearance: LyraKnownDateAppearance = 'outlined';
  /** Draws each field with fully rounded corners. */
  @property({ type: Boolean, reflect: true }) pill = false;
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually; hint, error and required semantics are unaffected. Reflected so styles
   * and `[label-display]` selectors match.
   * @attr label-display
   * @default 'visible'
   */
  @property({ attribute: 'label-display', reflect: true, useDefault: true, converter: labelDisplayConverter }) labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the fields, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the fields. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the fields. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   * @default 'top'
   */
  @property({ attribute: 'label-placement', reflect: true, useDefault: true, converter: labelPlacementConverter }) labelPlacement: LyraLabelPlacement = 'top';
  @property({ converter: declaredDefaultConverter('') }) hint = '';
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';
  /** BCP-47 override for field order and field-label localization sampling. Empty string falls
   *  back to `this.effectiveLocale` (inherited `lang`/ancestor), exactly like `lr-date-input`'s
   *  `locale`. Redeclared (non-reflecting) over `LyraElement`'s own reflecting `locale` for the
   *  same reason `lr-date-input` does. */
  @property({ converter: declaredDefaultConverter('') }) override locale = '';
  /** Browser autofill family. `'bday'` expands into the three field-specific birthday tokens;
   *  `'on'`/`'off'` apply to every field, and any other non-empty token is forwarded only to the
   *  year field, matching the mirrored control. */
  @property({ converter: declaredDefaultConverter('') }) autocomplete = '';
  /** SSR slot-presence hint for a slotted label. Runtime slot detection remains automatic. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  /** SSR slot-presence hint for slotted hint content. Runtime slot detection remains automatic. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  /** Overrides the fieldset's computed accessible name (normally the `<legend>`'s content). Applied
   *  as `aria-label` on the `part="fieldset"` element, which owns the role -- not just the host. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Visible + accessible day label. Omission or attribute removal localizes the default; supplied empty text stays empty. */
  @property({ attribute: 'day-label', converter: optionalStringConverter }) dayLabel?: string;
  /** Visible + accessible month label. Omission or attribute removal localizes the default; supplied empty text stays empty. */
  @property({ attribute: 'month-label', converter: optionalStringConverter }) monthLabel?: string;
  /** Visible + accessible year label. Omission or attribute removal localizes the default; supplied empty text stays empty. */
  @property({ attribute: 'year-label', converter: optionalStringConverter }) yearLabel?: string;

  private _parts: Readonly<LyraKnownDateParts> = EMPTY_PARTS;
  private partsSource?: LyraKnownDateParts;
  private reflectingReadonly = false;
  private resetting = false;
  // Set on the first blur that leaves the whole control (not a field-to-field
  // Tab); gates the touched-only invalid presentation, same as every other
  // lyra form control.
  @state() private touched = false;
  private readonly slotPresence = new SlotPresenceController(this);
  private get hasLabelSlot(): boolean { return this.slotPresence.has('label'); }

  private _min = '';
  private _max = '';
  private _readonly = false;
  /** The last value a `change` event was fired for (or the constructed initial value) -- lets
   *  `commitChangeIfNeeded()` fire `change` only on a real transition, matching `lr-date-input`'s
   *  own "input fires more often than change" contract. */
  private lastCommittedValue = '';
  private lastEditedField: LyraKnownDateField = 'day';
  private readonly errorAnnouncementSink = new AnnouncementSinkController(this, { eager: ['assertive'] });
  private readonly errorTextObserver = new AccessibleTextController(
    this, ['error'], () => this.announceVisibleError(), ['slot'], false,
  );
  private externalDescriptionLease?: ResolvedAriaRelationshipLease;
  private errorAnnouncementsArmed = false;
  private hasPendingHiddenError = false;
  private lastVisibleError = '';
  private connectionGeneration = 0;
  private readonly onForwardedSlotChange = (event: Event): void => {
    const target = event.target as Element | null;
    if (target?.nodeType !== 1 || target.localName !== 'slot') return;
    this.syncErrorTextObserver();
    this.errorTextObserver.bind();
    this.announceVisibleError();
  };

  private readonly supportingId = 'known-date';
  private readonly labelId = 'known-date-label';

  private readonly dayId = 'known-date-day';
  private readonly monthId = 'known-date-month';
  private readonly yearId = 'known-date-year';

  /** Hidden native date mirror used by integrations that inspect native constraints directly.
   *  Stays a writable `@query` field rather than a readonly `get`: `wa-known-date` declares it
   *  writable, and check-pinned-upstream-manifests treats a readonly-vs-writable difference on a
   *  mirrored member as an `unsupported` surface drift -- a release blocker. */
  @query('input[data-value-input]') valueInput!: HTMLInputElement;
  private validationTargetOverride?: HTMLElement;

  constructor() {
    super();
    installInteractionOnInvalid(this, () => { this.touched = true; });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncExternalDescription();
    this.addEventListener('slotchange', this.onForwardedSlotChange);
    this.errorAnnouncementsArmed = false;
    this.hasPendingHiddenError = false;
    this.syncErrorTextObserver();
    const generation = ++this.connectionGeneration;
    const finishArming = (): void => {
      if (!this.isConnected || generation !== this.connectionGeneration) return;
      this.syncErrorTextObserver();
      this.lastVisibleError = this.visibleErrorText();
      this.errorAnnouncementsArmed = true;
    };
    void this.updateComplete.then(() => {
      if (!this.isConnected || generation !== this.connectionGeneration) return;
      // Only a slotted error (or forwarding slot) needs a post-paint slot distribution settle.
      if (!this.slotPresence.has('error') && !this.querySelector('slot')) {
        finishArming();
        return;
      }
      const view = this.ownerDocument.defaultView;
      const settleFrame = view && !this.ownerDocument.hidden && typeof view.requestAnimationFrame === 'function'
        ? new Promise<void>((resolve) => view.requestAnimationFrame(() => resolve()))
        : view
          ? new Promise<void>((resolve) => view.setTimeout(() => resolve(), 0))
          : Promise.resolve();
      void settleFrame.then(() => this.updateComplete).then(finishArming);
    });
  }

  override disconnectedCallback(): void {
    this.releaseExternalDescription();
    this.connectionGeneration += 1;
    this.errorAnnouncementsArmed = false;
    this.hasPendingHiddenError = false;
    this.errorTextObserver.setEnabled(false);
    this.lastVisibleError = '';
    this.removeEventListener('slotchange', this.onForwardedSlotChange);
    super.disconnectedCallback();
  }

  private syncErrorTextObserver(): void {
    this.errorTextObserver.setEnabled(this.slotPresence.has('error') || this.hasPendingHiddenError);
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.errorAnnouncementSink.adopted();
    this.errorTextObserver.adopted();
    this.releaseExternalDescription();
    if (this.isConnected && this.hasUpdated) this.syncExternalDescription();
  }

  private syncExternalDescription(): void {
    if (!this.isConnected) return;
    const owner = this.renderRoot.querySelector<HTMLElement>('[part="fieldset"]');
    if (!owner) return;
    if (this.externalDescriptionLease) this.externalDescriptionLease.update(owner);
    else this.externalDescriptionLease = acquireResolvedAriaRelationship(this, owner, 'aria-describedby');
  }

  private releaseExternalDescription(): void {
    this.externalDescriptionLease?.release();
    this.externalDescriptionLease = undefined;
  }

  /** Earliest accepted date as an ISO `YYYY-MM-DD` string (reflects to `min`); an earlier value fails validation with `rangeUnderflow`. Empty means no lower bound. */
  get min(): string {
    return this._min;
  }

  set min(next: string) {
    const old = this._min;
    this._min = next ?? '';
    this.updateValidity();
    this.requestUpdate('min', old);
  }

  /** Latest accepted date as an ISO `YYYY-MM-DD` string; a later value fails validation with `rangeOverflow`. Empty means no upper bound. */
  get max(): string {
    return this._max;
  }

  set max(next: string) {
    const old = this._max;
    this._max = next ?? '';
    this.updateValidity();
    this.requestUpdate('max', old);
  }

  get readonly(): boolean {
    return this._readonly;
  }

  set readonly(next: boolean) {
    if (this.reflectingReadonly) return;
    const old = this._readonly;
    this._readonly = Boolean(next);
    this.reflectingReadonly = true;
    try {
      this.toggleAttribute('readonly', this._readonly);
    } finally {
      this.reflectingReadonly = false;
    }
    // From the first render on, requestUpdate() does this.
    if (!this.renderRoot) this.updateValidity();
    this.requestUpdate('readonly', old);
  }

  /** The three raw day/month/year field strings, returned as a frozen snapshot. Assigning a
   *  complete valid set updates `value`. Assigning the same object, or one with the current field
   *  text, is ignored. */
  get parts(): LyraKnownDateParts {
    return this._parts;
  }

  set parts(next: LyraKnownDateParts) {
    if (next === this.partsSource) return;
    let fields: LyraKnownDateParts;
    try {
      fields = {
        day: String(next?.day ?? ''),
        month: String(next?.month ?? ''),
        year: String(next?.year ?? ''),
      };
    } catch {
      // A hostile or revoked object or throwing field coercion leaves the current fields untouched.
      return;
    }
    this.setParts(fields, true);
    this.partsSource = next;
  }

  private setParts(
    next: Partial<LyraKnownDateParts> | null | undefined,
    programmatic: boolean
  ): void {
    const old = this._parts;
    const parts: Readonly<LyraKnownDateParts> = Object.freeze({
      day: String(next?.day ?? ''),
      month: String(next?.month ?? ''),
      year: String(next?.year ?? ''),
    });
    if (
      programmatic &&
      parts.day === old.day &&
      parts.month === old.month &&
      parts.year === old.year
    )
      return;
    this._parts = parts;
    if (programmatic) {
      this.commitFromFields();
      this.lastCommittedValue = this.value;
    }
    this.requestUpdate('parts', old);
  }

  override get value(): string {
    return super.value;
  }

  /** Normalizes an assignment to the canonical ISO date or `''`, and repopulates the three raw
   *  field texts to match -- a declarative `value="2007-3-27"` (non-padded) or a calendar-invalid
   *  literal (`"2007-02-30"`) sanitizes to `''`, same strict-ISO gate as `lr-date-input`'s
   *  `parseStrictISO()`. Programmatic assignment stays silent (no `input`/`change`), matching every
   *  `FormAssociated` sibling's documented contract. Assigning the date already held keeps the
   *  typed field text, and so does assigning `''` to an unfinished date while focus is inside. */
  override set value(next: string) {
    const parsed = this.parseStrictISO(next ?? '');
    if (parsed ? !this.resetting && formatISO(parsed) === super.value : isEditEcho(this, next ?? '')) {
      super.value = parsed ? formatISO(parsed) : '';
      return;
    }
    this.partsSource = undefined;
    if (parsed) {
      this.setParts(
        {
          day: String(parsed.getDate()),
          month: String(parsed.getMonth() + 1),
          year: String(parsed.getFullYear()),
        },
        false
      );
      super.value = formatISO(parsed);
    } else {
      this.setParts({ day: '', month: '', year: '' }, false);
      super.value = '';
    }
    this.lastCommittedValue = super.value;
  }

  /** IANA zone for converting the complete calendar date to or from an instant. Empty uses browser-local midnight. */
  @property({ attribute: 'time-zone', converter: declaredDefaultConverter('') }) timeZone = '';

  /** The first instant of the selected day, or null while incomplete or unresolvable. */
  get valueAsDate(): Date | null {
    return this.value ? calendarDayInstant(this.value, this.timeZone) : null;
  }

  set valueAsDate(next: Date | null) {
    this.value = calendarDayOf(next, this.timeZone);
  }

  private parseStrictISO(value: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    return parseISO(value);
  }

  private fieldOrderCache?: { locale: string; order: LyraKnownDateField[] };

  private get fieldOrder(): LyraKnownDateField[] {
    const locale = this.effectiveLocale;
    if (this.fieldOrderCache?.locale !== locale)
      this.fieldOrderCache = { locale, order: localeDateOrder(locale) };
    return this.fieldOrderCache.order;
  }

  private textFor(field: LyraKnownDateField): string {
    return this._parts[field];
  }

  private setFieldText(field: LyraKnownDateField, text: string): void {
    this.setParts({ ...this._parts, [field]: text }, false);
  }

  private idFor(field: LyraKnownDateField): string {
    if (field === 'day') return this.dayId;
    if (field === 'month') return this.monthId;
    return this.yearId;
  }

  private get effectiveDayLabel(): string {
    return fieldLabelText(this.dayLabel) ?? this.localize('knownDateDay');
  }

  private get effectiveMonthLabel(): string {
    return fieldLabelText(this.monthLabel) ?? this.localize('knownDateMonth');
  }

  private get effectiveYearLabel(): string {
    return fieldLabelText(this.yearLabel) ?? this.localize('knownDateYear');
  }

  private labelFor(field: LyraKnownDateField): string {
    if (field === 'day') return this.effectiveDayLabel;
    if (field === 'month') return this.effectiveMonthLabel;
    return this.effectiveYearLabel;
  }

  /** Resolves the public autocomplete family for one internal field. */
  private autocompleteFor(field: LyraKnownDateField): string {
    if (!this.autocomplete) return '';
    if (this.autocomplete === 'bday') return `bday-${field}`;
    if (this.autocomplete === 'on' || this.autocomplete === 'off')
      return this.autocomplete;
    return field === 'year' ? this.autocomplete : '';
  }

  /** Computes the canonical zero-padded ISO date from the three raw typed field texts, or `''`
   *  when any field is empty or the combination isn't a real calendar date. */
  private computeCanonicalValue(): string {
    if (!this._parts.day || !this._parts.month || !this._parts.year) return '';
    const iso = `${this._parts.year.padStart(
      4,
      '0'
    )}-${this._parts.month.padStart(2, '0')}-${this._parts.day.padStart(
      2,
      '0'
    )}`;
    // Strict: a part such as ' 2026' keeps its text and is bad input, never part of the value.
    return this.parseStrictISO(iso) ? iso : '';
  }

  /** Recomputes the composite value from the three field texts and pushes it through the base
   *  `FormAssociated` setter directly (bypassing this class's own `value` setter above, which
   *  would otherwise re-derive and clobber the raw per-field text this method is reading from). */
  private commitFromFields(): void {
    super.value = this.computeCanonicalValue();
  }

  private get eventDetail(): Omit<LyraKnownDateEventDetail, 'field'> {
    return { value: this.value, ...this._parts };
  }

  private detailFor(field: LyraKnownDateField): LyraKnownDateEventDetail {
    return { ...this.eventDetail, field };
  }

  /** Fires `change` only on a real transition of the composite value -- called on every field
   *  blur (whether that blur stays inside the control or leaves it), which also covers an
   *  auto-advance move since focusing another field synchronously blurs the current one first. */
  private commitChangeIfNeeded(): void {
    if (this.value === this.lastCommittedValue) return;
    this.lastCommittedValue = this.value;
    const EventConstructor = this.ownerDocument.defaultView?.Event ?? Event;
    const detail = this.detailFor(this.lastEditedField);
    this.dispatchEvent(new EventConstructor('change', { bubbles: true, composed: true }));
    this.emit('lr-change', detail);
  }

  private fieldInputElement(
    field: LyraKnownDateField
  ): HTMLInputElement | null {
    return (
      this.renderRoot?.querySelector<HTMLInputElement>(
        `input[data-field="${field}"]`
      ) ?? null
    );
  }

  private isRenderedFieldTarget(target: EventTarget | null): boolean {
    if (!target || typeof target !== 'object') return false;
    const field = (target as EventTarget & { dataset?: { field?: string } })
      .dataset?.field;
    if (field !== 'day' && field !== 'month' && field !== 'year') return false;
    return this.fieldInputElement(field) === target;
  }

  /** Moves focus to the field `delta` steps away from `field` in locale field order; a no-op past
   *  either end (e.g. Backspace-empty on the first field, or auto-advance past the last field). */
  private focusAdjacentField(field: LyraKnownDateField, delta: number): void {
    const order = this.fieldOrder;
    const targetIndex = order.indexOf(field) + delta;
    if (targetIndex < 0 || targetIndex >= order.length) return;
    this.fieldInputElement(order[targetIndex]!)?.focus();
  }

  // Date constraints read the host directly. Keep min, max and readonly in one update.
  protected override get validityFollowsRender(): boolean {
    return false;
  }

  protected override updateValidity(): void {
    // Every barring condition, not just `readonly`: an own/fieldset-cascaded `disabled` (and any
    // platform condition `willValidate` folds in) bars constraint validation exactly as `readonly`
    // does.
    if (isBarredFromValidation(this, this.internals)) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    const flags: ValidityStateFlags = {};
    let message: IntrinsicValidityMessage = '';
    const blank =
      this._parts.day === '' &&
      this._parts.month === '' &&
      this._parts.year === '';

    if (this.value === '') {
      // A blank composite is `valueMissing` only when *all three* fields are
      // blank (native `<input required>`'s own "empty string" semantics
      // applied here) -- a partially filled required date is `badInput`
      // instead, since an incomplete date is bad input, not a missing one.
      if (this.required && blank) {
        flags.valueMissing = true;
        message = () => this.localize('fieldRequired');
      } else if (!blank) {
        flags.badInput = true;
        message = () => this.localize('dateInputInvalid');
      }
    } else {
      const date = parseISO(this.value)!;
      const min = this.parseStrictISO(this.min);
      const max = this.parseStrictISO(this.max);
      if (min && date < min) {
        flags.rangeUnderflow = true;
        message = () => this.localize('dateInputMinMessage', undefined, {
          min: this.displayDate(min),
        });
      }
      if (max && date > max) {
        flags.rangeOverflow = true;
        message ||= () => this.localize('dateInputMaxMessage', undefined, {
          max: this.displayDate(max),
        });
      }
    }
    this[SET_ANCHORED_VALIDITY](flags, message);
  }

  private displayDate(date: Date): string {
    return getDateTimeFormat(this.effectiveLocale, {
      calendar: 'gregory', year: 'numeric', month: 'numeric', day: 'numeric',
    }).format(date);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncExternalDescription();
    // Unconditional (not gated on `changed.has('value')`) -- `value` uses
    // `noAccessor` and its base setter is never invoked for a freshly
    // constructed, attribute-less instance (the constructor seeds the form
    // value directly via `internals.setFormValue('')`), so a `changed`-gated
    // check would leave `:state(blank)` never set at all for that common
    // case.
    setCustomState(this.internals, 'blank', this.value === '');
    setCustomState(this.internals, 'disabled', this.effectiveDisabled);
    // Unconditional for the same reason: disablement, custom validity and partial field edits
    // change validity without changing any one tracked property.
    this.syncInvalidAttribute();
    this.syncErrorTextObserver();
    this.announceVisibleError();
  }

  protected override publishCustomStates(): void {
    super.publishCustomStates();
    this.syncInvalidAttribute();
  }

  /** Also after every validity change, so a form reset drops the invalid look in the same task. */
  private syncInvalidAttribute(): void {
    // The base constructor publishes before this class's fields exist, and a new element must not have attributes.
    const invalid = Boolean(this.touched) && !this.internals.validity.valid && !isBarredFromValidation(this, this.internals);
    if (this.hasAttribute('data-invalid') !== invalid) this.toggleAttribute('data-invalid', invalid);
  }

  override formResetCallback(): void {
    this.partsSource = undefined;
    this.touched = false;
    this.resetting = true;
    try {
      super.formResetCallback();
    } finally {
      this.resetting = false;
    }
  }

  override formStateRestoreCallback(
    state: string | File | FormData | null
  ): void {
    this.value = typeof state === 'string' ? state : '';
  }

  /** Sets consumer validity and schedules the validation message surface to refresh. */
  override setCustomValidity(message: string): void {
    super.setCustomValidity(message);
    this.requestUpdate();
  }

  /** The browser validation bubble's focus anchor -- the first visible day/month/year field in
   *  locale order by default, never the hidden native `type="date"` mirror (`valueInput`), which
   *  sits first in DOM order but must never receive focus or a validation popup. */
  get validationTarget(): HTMLElement | undefined {
    return (
      this.validationTargetOverride ??
      this.fieldInputElement(this.fieldOrder[0]!) ??
      undefined
    );
  }

  set validationTarget(next: HTMLElement | undefined) {
    const old = this.validationTarget;
    this.validationTargetOverride = next ?? undefined;
    this.requestUpdate('validationTarget', old);
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | undefined {
    return this.validationTarget;
  }

  /** Clears consumer-supplied validity and republishes the intrinsic date constraints. */
  override resetValidity(): void {
    this.setCustomValidity('');
    this.updateValidity();
  }

  private visibleErrorText(): string {
    const barred = isBarredFromValidation(this, this.internals);
    const propText = (
      this.errorText || (!barred && this.touched && !this.slotPresence.hasResolved('error') ? this.validationMessage : '')
    ).trim();
    const slotText = this.slotPresence.has('error')
      ? this.errorTextObserver.text().replace(/\s+/g, ' ').trim()
      : '';
    return [propText, slotText].filter(Boolean).join(' ').trim();
  }

  private announceVisibleError(): void {
    if (!this.errorAnnouncementsArmed) return;
    const message = this.visibleErrorText();
    if (message === this.lastVisibleError) {
      if (this.hasPendingHiddenError) {
        this.hasPendingHiddenError = false;
        this.syncErrorTextObserver();
      }
      return;
    }
    // The visibility check reads computed style, so only a changed message pays for it.
    if (!isAccessibilityVisible(this)) {
      if (!this.hasPendingHiddenError) {
        this.hasPendingHiddenError = true;
        this.syncErrorTextObserver();
      }
      return;
    }
    if (this.hasPendingHiddenError) {
      this.hasPendingHiddenError = false;
      this.syncErrorTextObserver();
    }
    this.lastVisibleError = message;
    if (message) this.errorAnnouncementSink.announceAssertive(message);
  }

  private digitMapCache?: { locale: string; map: ReadonlyMap<string, string> };

  private normalizeFieldDigits(value: string): string {
    const locale = this.effectiveLocale;
    if (this.digitMapCache?.locale !== locale)
      this.digitMapCache = { locale, map: localeDigitMap(locale) };
    return normalizeLocaleDigits(value, locale, this.digitMapCache.map).replace(/\D/g, '');
  }

  // The field whose composition just committed; the trailing native input for the same text is
  // the second half of that one edit.
  private composedCommit?: { field: LyraKnownDateField; text: string };

  private onFieldInput = (field: LyraKnownDateField, e: Event): void => {
    e.stopPropagation();
    if ((e as Partial<InputEvent>).isComposing) return;
    const input = e.currentTarget as HTMLInputElement;
    if (isLiveDisabled(this) || this.readonly) return;
    const maxLength = field === 'year' ? 4 : 2;
    const digits = this.normalizeFieldDigits(input.value).slice(0, maxLength);
    const committed = this.composedCommit;
    this.composedCommit = undefined;
    if (e.type === 'compositionend') this.composedCommit = { field, text: digits };
    if (input.value !== digits) input.value = digits;
    if (e.type !== 'compositionend' && committed?.field === field && committed.text === digits &&
        this.textFor(field) === digits) return;
    this.setFieldText(field, digits);
    this.lastEditedField = field;
    this.commitFromFields();
    const InputEventConstructor =
      this.ownerDocument.defaultView?.InputEvent ?? InputEvent;
    const detail = this.detailFor(field);
    const event = new InputEventConstructor('input', {
      bubbles: true,
      composed: true,
      inputType: (e as Partial<InputEvent>).inputType || 'insertText',
    });
    const hadFocus = shadowFocusTarget(this) === input;
    this.dispatchEvent(event);
    this.emit('lr-input', detail);
    // Auto-advance is purely digit-count-based (length reaches the field's
    // own cap), not value-based.
    // The input/lr-input listeners above run first: advance only when they left the component
    // connected and enabled, this field holding the typed digits, and focus where it was.
    if (field !== 'year' && digits.length === maxLength && this.isConnected && !isLiveDisabled(this) &&
        !this.readonly && input.value === digits && this.textFor(field) === digits && (!hadFocus || shadowFocusTarget(this) === input))
      this.focusAdjacentField(field, 1);
  };

  private onFieldKeydown = (
    field: LyraKnownDateField,
    e: KeyboardEvent
  ): void => {
    const input = e.currentTarget as HTMLInputElement;
    if (isImplicitSubmission(e)) {
      if (isLiveDisabled(this) || this.readonly) return;
      // The composite value is already current (every keystroke re-runs `commitFromFields()`), but
      // `change` is normally deferred to a field blur -- and an Enter that submits the form is a
      // commit, so it is flushed here rather than left to fire after the submission, or not at all.
      submitOnEnter(this, e, {
        beforeSubmit: () => this.commitChangeIfNeeded(),
      });
      return;
    }
    if (e.shiftKey || shouldIgnoreNavigationKey(e)) return;
    if (e.key === 'Backspace' && this.textFor(field) === '') {
      e.preventDefault();
      this.focusAdjacentField(field, -1);
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
    const atEnd =
      input.selectionStart === input.value.length &&
      input.selectionEnd === input.value.length;
    const rtl = this.effectiveDirection === 'rtl';
    // The physical key that means "toward the next field" flips under an
    // inherited RTL direction; the field order itself does not.
    if (e.key === 'ArrowLeft' && atStart) {
      e.preventDefault();
      this.focusAdjacentField(field, rtl ? 1 : -1);
    } else if (e.key === 'ArrowRight' && atEnd) {
      e.preventDefault();
      this.focusAdjacentField(field, rtl ? -1 : 1);
    }
  };

  private onFieldFocus = (e: FocusEvent): void => {
    // Trusted composed focus can be retargeted to the host even though it does not bubble.
    // Suppress that private event before emitting the one documented public bridge.
    e.stopPropagation();
    // An internal relatedTarget retargets to this same host and suppresses native dispatch.
    // Publish the documented per-field focus without exposing a private shadow field.
    relayNativeEvent(this, e, {
      relatedTarget: this.isRenderedFieldTarget(e.relatedTarget) ? null : e.relatedTarget,
    });
  };

  private onFieldBlur = (e: FocusEvent): void => {
    // Native blur can be observed at the shadow host in some engines even though it does not
    // bubble. Suppress that private field event so the public bridge below emits exactly one host
    // event when focus leaves the composite control.
    e.stopPropagation();
    this.commitChangeIfNeeded();
    const related = e.relatedTarget;
    const active = shadowFocusTarget(this);
    const staysInsideControl =
      e.isTrusted &&
      (this.isRenderedFieldTarget(related) ||
        (active !== e.target && this.isRenderedFieldTarget(active)));
    if (staysInsideControl) return;
    // A field's own `?disabled=${this.effectiveDisabled}` binding turning true force-blurs it if
    // it was focused -- a platform reaction to disablement, not a user interaction, so it must not
    // mark the control touched. Using `isLiveDisabled(this)` also catches a synchronous ancestor
    // `<fieldset disabled>` cascade whose `:disabled` state leads `formDisabledCallback()`.
    if (!isLiveDisabled(this)) this.touched = true;
    relayNativeEvent(this, e);
  };

  /** Focuses the first empty field in locale order, or the first field when all are filled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options) || isLiveDisabled(this)) return;
    const target =
      this.fieldOrder.find((field) => this.textFor(field) === '') ??
      this.fieldOrder[0]!;
    this.fieldInputElement(target)?.focus(options);
  }

  /** Blurs whichever internal field currently has focus, if any. */
  override blur(): void {
    (
      this.renderRoot?.querySelector('input:focus') as HTMLInputElement | null
    )?.blur();
  }

  /** Activates the first native field in locale order. */
  override click(): void {
    if (isLiveDisabled(this) || deferClick(this)) return;
    this.fieldInputElement(this.fieldOrder[0]!)?.click();
  }

  private renderField(
    field: LyraKnownDateField,
    describedBy: string | undefined,
    invalid: boolean
  ): TemplateResult {
    const id = this.idFor(field);
    const maxLength = field === 'year' ? 4 : 2;
    const fieldPart =
      field === 'day'
        ? 'field field-day'
        : field === 'month'
        ? 'field field-month'
        : 'field field-year';
    return html`
      <div part=${fieldPart} data-field=${field}>
        <label part="field-label" for=${id}>${this.labelFor(field)}</label>
        <input
          id=${id}
          part="field-input"
          data-field=${field}
          type="text"
          inputmode="numeric"
          maxlength=${maxLength}
          autocomplete=${this.autocompleteFor(field) || nothing}
          aria-describedby=${describedBy || nothing}
          aria-invalid=${invalid ? 'true' : 'false'}
          aria-required=${this.required ? 'true' : 'false'}
          aria-readonly=${this.readonly ? 'true' : 'false'}
          .value=${live(this.textFor(field))}
          ?required=${this.required}
          ?disabled=${this.effectiveDisabled}
          ?readonly=${this.readonly}
          @input=${(e: Event) => this.onFieldInput(field, e)}
          @compositionend=${(e: Event) => this.onFieldInput(field, e)}
          @change=${(e: Event) => e.stopPropagation()}
          @keydown=${(e: KeyboardEvent) => this.onFieldKeydown(field, e)}
          @focus=${this.onFieldFocus}
          @blur=${this.onFieldBlur}
        />
      </div>
    `;
  }

  override render(): TemplateResult {
    const hasLabel =
      this.withLabel || this.hasLabelSlot || normalizeLabel(this.label) !== undefined;
    const start = this.labelPlacement === 'start';
    const explicitLabel = this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel) ?? null;
    const barred = isBarredFromValidation(this, this.internals);
    // Slotted error text replaces the browser's own message, as it does for the other date fields.
    const validationError = !barred && this.touched && !this.slotPresence.hasResolved('error') ? this.validationMessage : '';
    const renderedError = this.errorText || validationError;
    const { hasError, hasResolvedError, hasHint, describedBy } = formControlSupportingState({
      presence: this.slotPresence, helpTextSlot: false,
      idPrefix: this.supportingId, withHint: this.withHint, hint: this.hint, errorText: renderedError,
    });
    const invalid = hasResolvedError || (!barred && this.touched && !this.internals.validity.valid);

    return html`
      <div part="form-control base known-date">
        <input
          data-value-input
          type="date"
          hidden
          aria-hidden="true"
          tabindex="-1"
          .value=${live(this.value)}
          min=${this.min || nothing}
          max=${this.max || nothing}
          ?required=${this.required}
          ?disabled=${this.effectiveDisabled}
          ?readonly=${this.readonly}
        />
        ${start
          ? html`<div id=${this.labelId} part="legend form-control-label" ?hidden=${!hasLabel}><slot name="label">${this.label}</slot></div>`
          : nothing}
        <fieldset
          part="fieldset"
          aria-label=${explicitLabel ?? nothing}
          aria-labelledby=${start && hasLabel && explicitLabel === null ? this.labelId : nothing}
        >
          ${start
            ? nothing
            : html`<legend part="legend" ?hidden=${!hasLabel}>
                <span part="form-control-label">
                  <slot name="label"
                    >${this.label}</slot
                  >
                </span>
              </legend>`}
          <div part="fields form-control-input">
            ${this.fieldOrder.map((field) =>
              this.renderField(field, describedBy, invalid)
            )}
          </div>
        </fieldset>
        ${renderFormControlHintError({
          idPrefix: this.supportingId,
          hint: this.hint,
          errorText: renderedError,
          hasHint,
          hasError,
          helpTextSlot: false,
        })}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-known-date': LyraKnownDate;
  }
}
