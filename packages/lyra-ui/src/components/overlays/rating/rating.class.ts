import { emitValueEvents } from '../../../internal/value-events.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import {
  html,
  nothing,
  svg,
  type PropertyValues,
  type SVGTemplateResult,
  type TemplateResult,
} from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement, noteWrite, writeDefault } from '../../../internal/lyra-element.js';
import { isRtl } from '../../../internal/rtl.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import {
  finiteCount,
  finiteNumber,
  finiteRange,
} from '../../../internal/numbers.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { clampSteppedValue } from '../../../internal/step-value.js';
import {
  FormAssociated,
  isLiveDisabled,
  type FormSubmissionValue,
  type FormValueAdapter,
} from '../../../internal/form-associated.js';
import { reflectAttribute } from '../../../internal/form-control-controller-core.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import {
  labelDisplayConverter,
  labelPlacementConverter,
  normalizeSize,
  requiredSizeConverter,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
  type LyraSize,
  type LyraSizeStep,
} from '../../../internal/variants.js';
import { styles } from './rating.styles.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import {
  EXTERNAL_LABEL_HOST_SEMANTICS,
  type ExternalLabelHostSemanticOperation,
} from '../../../internal/form-control-labels.js';
import { describesUnexposedRequired } from '../../../internal/form-control-template.js';
import { hostDescriptionReferences } from '../../../internal/aria-reflection.js';
import {
  currentValidityValidator,
  type LyraFormValidator,
} from '../../forms/form-validator.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_rating } from '../../../internal/default-strings/overlays.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const DEFAULT_MAX = 5;
/** No real-world star rating needs more stars than this; caps an untrusted `max` so it can't turn
 *  `render()`'s `Array.from({ length: count })` below into an unbounded allocation. */
const MAX_STARS = 100;
const DEFAULT_PRECISION = 1;
const MANAGED_ARIA_LABEL_ATTRIBUTE = 'data-lr-rating-managed-label';
const MANAGED_ARIA_DESCRIPTION_ATTRIBUTE = 'data-lr-rating-managed-description';
/** A `<= 0` precision would divide-by-zero when `setValue` snaps `next / precision`; keep it
 *  comfortably positive and no coarser than the star count itself. */
const MIN_PRECISION = 0.01;
/** PageUp/PageDown move by this many precision units. */
const PAGE_STEPS = 10;

const FILL_EMPTY_STYLE = Object.freeze({ 'inline-size': '0%' });
const FILL_FULL_STYLE = Object.freeze({ 'inline-size': '100%' });
const NON_HOST_SEMANTIC_PROPERTIES: ReadonlySet<PropertyKey> = new Set([
  'hoverValue',
  'hovering',
  'withLabel',
  'labelDisplay',
  'labelPlacement',
  'clearable',
  'precision',
  'defaultValue',
  'getSymbol',
  'name',
]);

/** Visual density of the rendered symbols, on the library's one size ladder. */
export type LyraRatingSize = LyraSize;

/** Which point of a hover gesture an `lr-hover` event describes. */
export type LyraRatingHoverPhase = 'start' | 'move' | 'end';

/**
 * Renders one symbol. Called twice per position — once for the empty backdrop (`selected` false)
 * and once for the overlay clipped to that position's filled fraction (`selected` true) — so a
 * fractional `precision` still renders a partial fill. Output is decorative presentation: it is
 * inert and pointer-transparent, so pointer and keyboard selection stay on the rating control.
 * Return any Lit-renderable value; a plain string renders as text, never as markup.
 */
export type LyraRatingSymbolRenderer = (
  value: number,
  selected: boolean
) => unknown;

/** Detail of `lr-change-request`. */
export interface LyraRatingChangeRequestDetail {
  /** The rating the gesture proposes, already clamped and stepped. */
  readonly value: number;
  /** The rating the control holds while the request dispatches. */
  readonly previousValue: number;
}

export interface LyraRatingEventMap {
  'lr-change-request': CustomEvent<LyraRatingChangeRequestDetail>;
  input: Event;
  change: Event;
  'lr-input': CustomEvent<{ value: number }>;
  'lr-change': CustomEvent<{ value: number }>;
  'lr-activate': CustomEvent<{ value: number }>;
  'lr-hover': CustomEvent<{ phase: LyraRatingHoverPhase; value: number }>;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-invalid': CustomEvent<null>;
}

// A five-point star, sharing internal/icons.ts's 24x24 viewBox / 1em sizing
// contract so it reads as part of the same visual language, without adding a
// rating-only shape to that shared module. Rendered as two stacked copies per
// star -- a `currentColor`-stroked outline (the empty backdrop) and a
// `currentColor`-filled solid clipped to the filled fraction -- so a
// fractional `precision` (e.g. `0.5`) can render a partial fill instead of
// only ever snapping to the nearest whole star.
// Static template results with the points inlined: every position reuses the same two templates,
// with no per-star binding to update.
const STAR_OUTLINE: SVGTemplateResult = svg`<svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" aria-hidden="true" focusable="false"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
const STAR_SOLID: SVGTemplateResult = svg`<svg width="1em" height="1em" viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true" focusable="false"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;

class LyraRatingBase extends LyraFormControlElement<LyraRatingEventMap> {}

const ratingFormValueAdapter: FormValueAdapter<number> = {
  empty: 0,
  toFormValue: (value) => String(value),
};

/**
 * `<lr-rating>` — a keyboard-accessible star rating control. Pointer position within a symbol is
 * mirrored under RTL and snapped to `precision`, matching keyboard/value fractional selection.
 *
 * Form-associated through the shared `FormAssociated` mixin with a numeric value adapter: as with
 * native range-like controls and both mirrored rating elements, the `value` content attribute and
 * IDL property control the live score, while `defaultValue` / `default-value` independently own
 * the form reset target, so changing `value` never silently rewrites what `form.reset()` restores.
 * The submitted entry is the clamped value stringified (`"0"` while unrated), and `required`
 * reports `valueMissing` until a rating above zero is set.
 *
 * It is deliberately a bare form primitive with no `hint`/`errorText` chrome (no `hint`/`error`
 * slots or `form-control`/`hint`/`error` parts): like the mirrored rating elements, it is a single
 * row of symbols whose optional `label` is its only text. Describe it with external content, and
 * reference that content through the host's ARIA attributes when it should be announced.
 *
 * The host is the single focusable `role="slider"` owner and carries its value/name/state ARIA,
 * including explicit `aria-invalid="true"|"false"`: intrinsic/custom invalidity is exposed once the
 * user has interacted (rated, blurred, `reportValidity()` or a submission attempt).
 * The shadow symbol row is presentational chrome, so host ARIA customization cannot create a
 * second competing slider.
 *
 * Set `with-label` to display the supplied `label` above the symbols, or beside them with
 * `label-placement="start"`. With `clearable`, clicking
 * the selected value again or pressing Delete or Backspace proposes zero through the usual change request.
 *
 * Readonly transitions synchronize validity and aria-invalid in the same completed update. Form reset restores the independent default-value rather than the live value attribute.
 *
 * @customElement lr-rating
 * @event input - Bubbling, composed native `Event` emitted when a user edits the value,
 * immediately before `lr-input`. Programmatic writes and no-op gestures are silent.
 * @event lr-input - Typed value edit notification; detail includes `value`.
 * @event change - Bubbling, composed native `Event` emitted when a user commits a new value,
 * immediately before `lr-change`. Programmatic writes and no-op gestures are silent.
 * @event lr-change - The rating changed. `detail: { value }`.
 * @event lr-change-request - A pointer or keyboard gesture is about to change or clear the rating; `detail: { value, previousValue }` carries the proposed
 *   rating while `value` still holds the current one. Cancelable: calling `preventDefault()` keeps
 *   the current rating, and none of `input`/`lr-input`/`change`/`lr-change` fire. A listener may
 *   instead resolve the request by assigning `value` itself, which also suppresses the built-in
 *   commit. A refused or redirected request emits no `lr-activate`. A gesture that would not move
 *   the value requests nothing.
 * @event lr-activate - Fired on every interactive commit of a rating -- a click on a symbol, an
 *   Arrow/Page/Home/End key, or with `clearable` a Delete or Backspace key -- whether or not the
 *   value actually moved, unless
 *   `lr-change-request` refused or redirected it. `detail: { value }` carries the
 *   committed rating. Bubbling and composed, so a host outside the shadow tree receives it.
 *   Not cancelable: it is a notification that the user committed a rating, not a veto point, and
 *   nothing in this component branches on it. Re-committing the current rating is the case
 *   `lr-change` deliberately stays silent for, and from the keyboard it is otherwise unobservable:
 *   End on an already-maximum rating, Home on an already-zero one, or an arrow key at either bound
 *   commits a rating and produces no click at all. When the commit does move the value, `change`
 *   and `lr-change` are emitted first, so a listener reading `value` from any of them sees the
 *   settled rating. A non-interactive (`readonly`/`disabled`) rating fires none of them.
 * @event lr-hover - The pointer entered, moved across, or left the symbols while the rating is
 * settable. `detail: { phase, value }` reports the symbol value under the pointer, including fractional precision.
 * @event focus - The native focus event from the host-owned slider.
 * @event blur - The native blur event from the host-owned slider.
 * @event lr-invalid - The rating failed a validity check. Cancelable: calling
 * `preventDefault()` also cancels the native `invalid` event behind it, suppressing the
 * browser's own validation bubble so an app can present the failure its own way.
 * @method focus - Focuses the host-owned slider.
 * @method blur - Blurs the host-owned slider.
 * @method click - Activates the host unless disabled.
 * @method checkValidity - Returns whether the control currently satisfies its constraints.
 * @method reportValidity - Same as `checkValidity`, additionally showing the browser's validation UI.
 * @method setCustomValidity - Sets (or, with `''`, clears) a consumer-supplied validation error.
 * Survives intrinsic revalidation and a form reset; clearing it restores the computed validity
 * rather than forcing the control valid.
 * @csspart base - Compatibility name for the presentational symbol row; use `rating`.
 * @csspart label - The visible label when `with-label` and label text are supplied.
 * @csspart rating - The presentational symbol row. It is the same node as `base`.
 * @csspart star - Each visual symbol.
 * @csspart star-fill - The filled overlay inside each symbol, clipped to that
 * symbol's filled fraction (0%, a partial percentage under a fractional
 * `precision`, or 100%).
 * @cssprop [--lr-rating-fill=var(--lr-color-warning)] - Filled-symbol color.
 * @cssprop [--lr-rating-empty-color=var(--lr-color-border)] - Unfilled-symbol color, retained during
 * hover preview.
 * @cssprop [--lr-rating-size=var(--lr-font-size-xl)] - Symbol size. Its private default follows each
 * `size` step; an inherited or direct public value wins. The `m` default uses the base symbol size.
 * @cssprop [--lr-rating-gap=var(--symbol-spacing,var(--lr-space-xs))] - Gap between symbols. It
 * takes precedence over the `--symbol-spacing` compatibility hook. With neither set, the gap is the
 * larger of `--lr-space-xs` and whatever keeps adjacent symbol centres 1.5rem apart (WCAG 2.5.8);
 * set either property to go tighter.
 * @cssprop [--lr-rating-active-color=color-mix(in oklab, var(--lr-rating-empty-color, var(--symbol-color, var(--lr-color-border-strong))), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed-symbol color. Set it independently of
 *   `--lr-rating-empty-color` to recolor the pressed state without changing resting or hover
 *   symbols.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap=var(--lr-space-m)] - Column gap between the label and the
 *   symbols while `label-placement="start"`.
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the symbols.
 * @cssprop [--symbol-color=var(--lr-rating-empty-color,var(--lr-color-border))] - Compatibility
 * alias for the inactive symbol color. `--lr-rating-empty-color` wins when both are set.
 * @cssprop [--symbol-color-active=var(--lr-rating-fill,var(--lr-color-warning))] - Compatibility
 * alias for the active symbol color. `--lr-rating-fill` wins when both are set.
 * @cssprop --symbol-size - Shoelace-compatible symbol size. It feeds the current `size` step when
 * `--lr-rating-size` is unset; the Lyra-prefixed property wins when both are set.
 * @cssprop [--symbol-spacing=var(--lr-space-xs)] - Compatibility spacing around symbols.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - A rating above zero is required. Style with `lr-rating:state(required)`.
 * @cssstate optional - No rating is required.
 * @cssstate valid - The control currently satisfies its constraints.
 * @cssstate invalid - The control currently fails its constraints — true for a pristine
 * `required` rating that has never been set, which is why validation styling should key off
 * `user-invalid` instead.
 * @cssstate user-valid - Valid, and the user has interacted: rated it, blurred it,
 * `reportValidity()`, or a submission attempt. Not after a silent `checkValidity()` alone.
 * @cssstate user-invalid - Invalid, and the user has interacted. This is the state to paint red;
 * a form reset returns the control to pristine and drops it again.
 * @status stable
 * @since 4.0.0
 */
export class LyraRating extends FormAssociated(LyraRatingBase, ratingFormValueAdapter) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    rating: LYRA_DEFAULT_rating,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraRating>[] {
    return [
      currentValidityValidator(
        'required',
        'disabled',
        'readonly',
        'value',
        'max'
      ),
    ];
  }

  static override styles = [LyraElement.styles, styles];

  static override get observedAttributes(): string[] {
    return [...new Set([...super.observedAttributes, 'role', 'aria-description', 'aria-describedby'])];
  }

  // Hand-written accessors keep `value` as the live content attribute while `defaultValue`
  // independently reflects `default-value`.
  static override properties = {
    value: { attribute: 'value', converter: blankNumberConverter(0), noAccessor: true },
    defaultValue: {
      attribute: false,
      noAccessor: true,
    },
    max: { converter: blankNumberConverter(DEFAULT_MAX), noAccessor: true },
  };

  /** Step between selectable values, such as `0.5` for half stars. Non-positive values fall back to `1`. */
  @property({ converter: blankNumberConverter(1) }) precision = 1;
  @property({ type: Boolean, reflect: true }) readonly = false;
  /** Accessible-name property override. A host `aria-label` attribute has higher priority, and an
   * explicitly empty host attribute is preserved instead of restoring a fallback name. */
  @property({ attribute: false }) accessibleLabel = '';
  /** Accessible name for the control, also shown above the symbols with `with-label`. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Display the supplied label above the symbols. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  /**
   * Whether the label that `with-label` displays is on screen. `hidden` removes it visually and keeps
   * it as the accessible name. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   * @default 'visible'
   */
  @property({ attribute: 'label-display', reflect: true, useDefault: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label that `with-label` displays sits: `top` (default) above the symbols, or `start` in
   * an inline-start column of `--lr-form-control-label-inline-size`. The rating then fills the inline
   * size of its container, like a form field. Below `--lr-form-control-label-collapse-inline-size` the
   * label returns above the symbols. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   * @default 'top'
   */
  @property({ attribute: 'label-placement', reflect: true, useDefault: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';
  /** Clear the value by clicking the selected value again or pressing Delete or Backspace. */
  @property({ type: Boolean }) clearable = false;
  /** Visual density; changes the private fallback behind `--lr-rating-size`. An inherited or
   * direct public value wins. Valid upstream long-form sizes remain observable verbatim rather
   * than being reflected back as a different token; unsupported values normalize to `'m'`.
   * @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter }) size: LyraRatingSize = 'm';
  private get effectiveSize(): LyraSizeStep {
    return normalizeSize(this.size);
  }
  /** Renders a consumer-supplied decorative symbol per position instead of the built-in star.
   * Its output cannot become a second focus or pointer target; interact with the rating control
   * itself to select a value. */
  @property({ attribute: false }) getSymbol?: LyraRatingSymbolRenderer;
  /** Internal reactive adapter for the public `default-value` compatibility attribute. The
   * supported JS property remains `defaultValue`; this accessor is not public API.
   * @internal
   * @default 0 */
  @property({ attribute: 'default-value', converter: blankNumberConverter(null) })
  get defaultValueAlias(): number {
    return this.defaultValue;
  }
  set defaultValueAlias(next: number | null) {
    // A removed (or blank) attribute clears the default instead of writing `default-value="0"` back.
    this.defaultValue = next == null ? null : finiteNumber(next, 0);
  }

  /** The rating the current pointer position would commit; only meaningful while `hovering`. */
  @state() private hoverValue = 0;
  @state() private hovering = false;

  // A listener that answers `lr-change-request` by writing `value` finishes before the
  // built-in commit runs; the guard records that it wrote at all.
  private readonly changeGuard = new VetoWriteGuard();
  private _ratingValue = 0;
  private _max = DEFAULT_MAX;
  private _ratingDefaultValue = 0;
  private _ratingValueDirty = false;
  private settingRatingDefaultValue = false;
  private reflectingRatingDefaultValue = false;
  private authorAriaLabel: string | null = null;
  private authorAriaDescription: string | null = null;
  private syncingHostSemantics = false;
  private externalLabelNameActive = false;

  /** Live presentational symbol row, or `null` before the render root is populated. */
  get rating(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part~="rating"]') ?? null;
  }

  constructor() {
    super();
    this.commitFormValue(0);
    // Retain `focusout` as an interaction signal for delegated/synthetic integration flows. The
    // host's own native `blur` listener below marks real focus transitions directly. Registered
    // once, in the constructor, so a disconnect/reconnect cycle cannot stack duplicates.
    this.addEventListener('focusout', this.markBlurInteracted);
    this.addEventListener('keydown', this.onHostKeyDown as EventListener);
    this.addEventListener('blur', this.onBlur);
    this.syncValidityStates();
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null
  ): void {
    if (
      this.syncingHostSemantics &&
      (name === 'aria-label' || name === 'aria-description' || name === 'role')
    )
      return;
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'aria-label') {
      const managed = this.getAttribute(MANAGED_ARIA_LABEL_ATTRIBUTE);
      const rehydratedManagedName =
        oldValue === null && managed !== null && managed === value;
      this.authorAriaLabel = rehydratedManagedName ? null : value;
      if (!rehydratedManagedName) {
        this.syncingHostSemantics = true;
        try {
          this.removeAttribute(MANAGED_ARIA_LABEL_ATTRIBUTE);
        } finally {
          this.syncingHostSemantics = false;
        }
      }
    }
    if (name === 'aria-description') {
      const managed = this.getAttribute(MANAGED_ARIA_DESCRIPTION_ATTRIBUTE);
      const rehydratedManagedDescription =
        oldValue === null && managed !== null && managed === value;
      this.authorAriaDescription = rehydratedManagedDescription ? null : value;
      if (!rehydratedManagedDescription) {
        this.syncingHostSemantics = true;
        try {
          this.removeAttribute(MANAGED_ARIA_DESCRIPTION_ATTRIBUTE);
        } finally {
          this.syncingHostSemantics = false;
        }
      }
      if (value === null && this.hasUpdated) this.syncHostSemantics();
    }
    if (name === 'aria-describedby' && this.hasUpdated) {
      this.syncHostSemantics();
    }
    if (name === 'role' && value !== 'slider') {
      this.syncingHostSemantics = true;
      try {
        this.setAttribute('role', 'slider');
      } finally {
        this.syncingHostSemantics = false;
      }
    }
  }

  /** @internal Guarded label-name transactions for the host-owned role/focus surface. */
  [EXTERNAL_LABEL_HOST_SEMANTICS](
    operation: ExternalLabelHostSemanticOperation
  ): boolean | void {
    if (operation.type === 'has-authored-name')
      return this.authorAriaLabel !== null;
    if (operation.type === 'apply') {
      this.externalLabelNameActive = true;
      this.syncingHostSemantics = true;
      try {
        this.setAttribute(MANAGED_ARIA_LABEL_ATTRIBUTE, operation.name);
        if (this.getAttribute('aria-label') !== operation.name) {
          this.setAttribute('aria-label', operation.name);
        }
      } finally {
        this.syncingHostSemantics = false;
      }
      return;
    }

    this.externalLabelNameActive = false;
    if (this.authorAriaLabel !== null) return;
    this.syncingHostSemantics = true;
    try {
      if (this.getAttribute('aria-label') === operation.appliedName) {
        if (operation.hadPrevious) {
          const previous = operation.previous ?? '';
          this.setAttribute(MANAGED_ARIA_LABEL_ATTRIBUTE, previous);
          this.setAttribute('aria-label', previous);
        } else {
          this.removeAttribute(MANAGED_ARIA_LABEL_ATTRIBUTE);
          this.removeAttribute('aria-label');
        }
      }
    } finally {
      this.syncingHostSemantics = false;
    }
    this.syncHostSemantics();
  }

  /** The current rating. Clamped to `[0, max]` wherever it is read; the raw assignment is kept so
   *  a value set before `max` arrives from markup isn't silently truncated. */
  override get value(): number {
    return this._ratingValue;
  }
  override set value(next: number | null) {
    // Unconditional, including the value already held: the guard records that a write happened.
    markVetoGuardWrite(this.changeGuard);
    const old = this._ratingValue;
    if (!this.settingRatingDefaultValue) this._ratingValueDirty = true;
    this._ratingValue = next == null ? 0 : typeof next === 'number' ? next : Number(next);
    this.syncFormValue();
    this.requestUpdate('value', old);
  }
  /** Current reset default; changing it never overwrites a dirty live rating. The independently
   * reflected `default-value` compatibility attribute reaches this same property.
   * @default 0 */
  override get defaultValue(): number {
    return this._ratingDefaultValue;
  }
  override set defaultValue(next: number | null) {
    if (this.reflectingRatingDefaultValue) return;
    const old = this._ratingDefaultValue;
    this._ratingDefaultValue =
      next == null ? 0 : finiteNumber(typeof next === 'number' ? next : Number(next), 0);
    this.reflectingRatingDefaultValue = true;
    try {
      reflectAttribute(this, 'default-value', next == null ? null : String(this._ratingDefaultValue));
    } finally {
      this.reflectingRatingDefaultValue = false;
    }
    if (!this._ratingValueDirty) this.restoreRatingLiveValueFromDefault();
    this.requestUpdate('defaultValue', old);
  }

  /** The highest rating to show, i.e. the number of symbols rendered. */
  get max(): number {
    return this._max;
  }
  set max(next: number) {
    const old = this._max;
    this._max = typeof next === 'number' ? next : Number(next);
    // `safeValue` is clamped to `max`, so the submitted entry changes with it.
    this.syncFormValue();
    this.requestUpdate('max', old);
  }

  override get disabled(): boolean {
    return super.disabled;
  }
  override set disabled(next: boolean) {
    super.disabled = next;
    if (this.disabled) this.resetHover();
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.renderRoot?.querySelector('[part~="base"]') ?? null;
  }

  /**
   * Sets or clears a consumer-supplied validation error — the standard channel for a rejection no
   * client-side constraint can express ("you have already rated this item"). A non-empty `message`
   * raises `customError` and becomes `validationMessage`, so the control fails `checkValidity()`,
   * blocks submission, and matches `:state(invalid)`; `''` clears it.
   *
   * Clearing restores the control's own computed validity rather than forcing it valid: a
   * `required` control that is still unrated stays `valueMissing`. The custom error also survives
   * every intrinsic recomputation in between (each rating/`max`/`required` change re-runs
   * `updateValidity()`) and a `form.reset()` — matching a native control, where only another
   * `setCustomValidity('')` clears it.
   *
   * The message is caller-supplied content, so it is used verbatim and never localized here.
   */
  override setCustomValidity(message: string): void {
    super.setCustomValidity(message);
    this.syncHostSemantics();
  }

  override formResetCallback(): void {
    this.resetHover();
    this.restoreRatingLiveValueFromDefault();
    noteWrite(this, 'value', () => this.restoreRatingLiveValueFromDefault());
    // A reset form is pristine again: drop the interaction flag so the `user-*` states stop
    // matching, even though a required-and-unrated control is still `invalid`.
    this.setInteracted(false);
    this.syncValidityStates();
    this.syncHostSemantics();
  }

  override formStateRestoreCallback(
    state: FormSubmissionValue,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    this.value = typeof state === 'string' ? finiteNumber(Number(state), 0) : 0;
  }

  private restoreRatingLiveValueFromDefault(): void {
    this.settingRatingDefaultValue = true;
    try {
      writeDefault(this, () => { this.value = this._ratingDefaultValue; });
    } finally {
      this.settingRatingDefaultValue = false;
    }
    this._ratingValueDirty = false;
  }

  override formDisabledCallback(fieldsetDisabled: boolean): void {
    const wasDisabled = this.effectiveDisabled;
    super.formDisabledCallback(fieldsetDisabled);
    if (wasDisabled === this.effectiveDisabled) return;
    if (fieldsetDisabled) this.resetHover();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.syncHostSemantics();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // A disconnect/reconnect cycle (drag-drop reparenting, list virtualization) never delivers the
    // pointerleave that would otherwise end the gesture, so the preview would resume frozen.
    this.resetHover();
  }

  /** `max`, normalized to a finite non-negative integer count and capped at `MAX_STARS` so an
   *  untrusted attribute can't blow up the star count rendered below. */
  private get safeMax(): number {
    return finiteCount(this.max, DEFAULT_MAX, MAX_STARS);
  }

  /** `value`, normalized to a finite number clamped to `[0, safeMax]`. */
  private get safeValue(): number {
    return finiteRange(this.value, 0, 0, this.safeMax);
  }

  /** `precision`, normalized to a finite positive number kept within `[MIN_PRECISION, safeMax]` —
   *  a non-positive request falls back to whole steps, as documented, before the clamp; a `<= 0`
   *  precision would otherwise divide-by-zero in `setValue`'s `next / precision` step. */
  private get safePrecision(): number {
    const requested = finiteNumber(this.precision, DEFAULT_PRECISION);
    return finiteRange(
      requested > 0 ? requested : DEFAULT_PRECISION,
      DEFAULT_PRECISION,
      MIN_PRECISION,
      this.safeMax
    );
  }

  /** Whether pointer/keyboard input can currently change the value. */
  private get interactive(): boolean {
    return !isLiveDisabled(this) && !this.readonly;
  }

  protected override commitFormValue(_value: number): void {
    const safe = this._max !== undefined ? this.safeValue : 0;
    super.commitFormValue(safe);
  }

  private syncFormValue(): void {
    // Runs from property setters, which can fire before the constructor body under a DOM shim.
    if (!this.internals) return;
    this.commitFormValue(this.safeValue);
    this.updateValidity();
  }

  protected override isMissingValue(): boolean {
    return (this._max !== undefined ? this.safeValue : 0) <= 0;
  }

  protected override countsAsInteraction(): boolean {
    return false;
  }

  protected override interactionChanged(): void {
    this.syncHostSemantics();
  }

  /** Idempotent, and an arrow so it can be handed straight to `addEventListener`. */
  private markInteracted = (): void => {
    this.setInteracted(true);
  };

  /** `:disabled` leads `effectiveDisabled` while a fieldset's forced blur is being delivered. */
  private markBlurInteracted = (): void => {
    if (isLiveDisabled(this)) return;
    this.markInteracted();
  };

  private setValue(next: number): void {
    if (!this.interactive) return;
    // Reached only from the click and keydown handlers, so any call here is a user gesture —
    // marked before the no-op guard below, since clicking the star already selected is still
    // interaction even though it changes nothing.
    this.markInteracted();
    const clamped = clampSteppedValue(next, 0, this.safeMax, this.safePrecision);
    // Compared with the rating the control shows: an out-of-range or non-finite raw `value` is
    // already displayed and submitted at its clamped bound, so re-committing that bound is a no-op.
    const current = this.safeValue;
    if (clamped !== current) {
      let committed = false;
      requestThenCommit({
        requestDetail: { value: clamped, previousValue: current },
        emitRequest: (request, init: { cancelable: true }) =>
          this.emit('lr-change-request', request, init),
        guard: this.changeGuard,
        commit: () => {
          // A listener that narrows `max` or changes `precision` can make the proposal impossible.
          if (!this.interactive || clampSteppedValue(next, 0, this.safeMax, this.safePrecision) !== clamped) return;
          committed = true;
          this.value = clamped;
          const detail = { value: this.value };
          emitValueEvents(this, 'input', detail, detail => this.emit('lr-input', detail));
          emitValueEvents(this, 'change', detail, detail => this.emit('lr-change', detail));
        },
      });
      // Refused, or resolved by the listener itself: nothing was committed here.
      if (!committed) return;
    }
    // Every interactive commit reports, including the re-commit of the current rating that
    // `lr-change` is defined to stay silent for. See the class doc's `lr-activate` entry.
    this.emit('lr-activate', { value: clamped });
  }

  /**
   * The rating the pointer is currently over, snapped up to `precision`, or `null` when the
   * pointer is between symbols (the gap) rather than on one. Resolved from the symbol's own box
   * rather than the control's, since the symbols are centred inside a hit-area floor that is
   * usually wider than they are.
   */
  private pointerValue(event: MouseEvent, hitTest = false): number | null {
    let target = (event.target as HTMLElement | null)?.closest?.(
      '[data-value]'
    ) as HTMLElement | null;
    if (!target && hitTest) {
      // `pointerenter` does not bubble, so the row's listener only ever sees the row as its
      // target; ask the render root which symbol is actually under the pointer.
      const root = this.renderRoot as ShadowRoot | undefined;
      const hit = typeof root?.elementFromPoint === 'function'
        ? root.elementFromPoint(event.clientX, event.clientY)
        : null;
      target = (hit?.closest?.('[data-value]') as HTMLElement | null | undefined) ?? null;
    }
    if (!target) return null;
    const star = Number(target.dataset['value']);
    if (!Number.isFinite(star)) return null;
    const rect = target.getBoundingClientRect();
    const precision = this.safePrecision;
    if (rect.width <= 0) return Math.max(0, Math.min(this.safeMax, star));
    const physicalFraction = Math.max(
      0,
      Math.min(1, (event.clientX - rect.left) / rect.width)
    );
    const logicalFraction =
      isRtl(this.rating ?? this)
        ? 1 - physicalFraction
        : physicalFraction;
    const effectiveFraction =
      logicalFraction > 0 ? logicalFraction : Math.min(1, precision / 2);
    const rawValue = star - 1 + effectiveFraction;
    return Math.max(
      precision,
      clampSteppedValue(Math.ceil(rawValue / precision) * precision, 0, this.safeMax, precision)
    );
  }

  private onClick = (event: MouseEvent): void => {
    const next = this.pointerValue(event);
    if (next === null) return;
    this.setValue(this.clearable && next === this.safeValue ? 0 : next);
  };

  private onPointerEnter = (event: PointerEvent): void => {
    if (!this.interactive) return;
    this.hovering = true;
    // Over the gap around the symbols the preview starts from the committed rating, never from
    // whatever an earlier gesture left behind.
    this.hoverValue = this.pointerValue(event, true) ?? this.safeValue;
    this.emit('lr-hover', { phase: 'start', value: this.hoverValue });
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.interactive) return;
    const next = this.pointerValue(event);
    if (next === null) return;
    if (!this.hovering) {
      // A pointer can reach the symbols without a pointerenter the component saw (it re-rendered
      // under a stationary pointer, or the gesture began on a neighbouring element).
      this.hovering = true;
      this.hoverValue = next;
      this.emit('lr-hover', { phase: 'start', value: next });
      return;
    }
    if (next === this.hoverValue) return;
    this.hoverValue = next;
    this.emit('lr-hover', { phase: 'move', value: next });
  };

  /** Ends the gesture on pointerleave and on pointercancel alike — a touch drag taken over by
   *  scrolling, or palm rejection, ends with `pointercancel` and no `pointerleave` at all. */
  private onPointerEnd = (): void => {
    if (!this.hovering) return;
    const value = this.hoverValue;
    this.resetHover();
    this.emit('lr-hover', { phase: 'end', value });
  };

  /** Drops the preview without announcing an end phase, for teardown paths the user didn't drive. */
  private resetHover(): void {
    this.hovering = false;
    this.hoverValue = 0;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || !this.interactive || shouldIgnoreNavigationKey(event)) return;
    const rtl = isRtl(this.rating ?? this);
    const forwardKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = rtl ? 'ArrowRight' : 'ArrowLeft';
    if (event.key === forwardKey || event.key === 'ArrowUp') {
      event.preventDefault();
      this.setValue(this.safeValue + this.safePrecision);
    }
    if (event.key === backwardKey || event.key === 'ArrowDown') {
      event.preventDefault();
      this.setValue(this.safeValue - this.safePrecision);
    }
    if (event.key === 'PageUp') {
      event.preventDefault();
      this.setValue(this.safeValue + this.safePrecision * PAGE_STEPS);
    }
    if (event.key === 'PageDown') {
      event.preventDefault();
      this.setValue(this.safeValue - this.safePrecision * PAGE_STEPS);
    }
    if (event.key === 'Home' || (this.clearable && (event.key === 'Delete' || event.key === 'Backspace'))) {
      event.preventDefault();
      this.setValue(0);
    }
    if (event.key === 'End') {
      event.preventDefault();
      this.setValue(this.safeMax);
    }
  };

  /** Real keyboard input targets the host semantic owner. Keeping the same handler on the
   * presentational base supports synthetic integration events without handling a composed native
   * event twice as it crosses the shadow boundary. */
  private onHostKeyDown = (event: KeyboardEvent): void => {
    if (event.composedPath()[0] === this) this.onKeyDown(event);
  };

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) super.focus(options);
  }

  /** Removes focus from the rating. Declared here so the mirrored public method surface lists it. */
  override blur(): void {
    super.blur();
  }

  override click(): void {
    if (!isLiveDisabled(this)) super.click();
  }

  private onBlur = (event: FocusEvent): void => {
    if (event.target === this) this.markBlurInteracted();
  };

  /**
   * Captures a serialized author name before the managed fallback can replace it. Lit's browser
   * upgrade invokes `attributeChangedCallback()` for an authored `aria-label`, but its server
   * element renderer seeds template attributes on its host facade without that callback. The
   * private marker is therefore the durable provenance signal shared by both paths: matching
   * marker/text is our managed fallback, while unmarked (or mismatched) text belongs to the
   * author, including an explicitly empty string.
   */
  private captureHostNameProvenance(): void {
    if (!this.externalLabelNameActive && this.authorAriaLabel === null) {
      const current = this.getAttribute('aria-label');
      if (current !== null) {
        const managed = this.getAttribute(MANAGED_ARIA_LABEL_ATTRIBUTE);
        if (managed !== current) {
          this.authorAriaLabel = current;
          if (managed !== null) {
            this.syncingHostSemantics = true;
            try {
              this.removeAttribute(MANAGED_ARIA_LABEL_ATTRIBUTE);
            } finally {
              this.syncingHostSemantics = false;
            }
          }
        }
      }
    }
    if (this.authorAriaDescription === null) {
      const currentDesc = this.getAttribute('aria-description');
      if (currentDesc !== null) {
        const managedDesc = this.getAttribute(MANAGED_ARIA_DESCRIPTION_ATTRIBUTE);
        if (managedDesc !== currentDesc) {
          this.authorAriaDescription = currentDesc;
          if (managedDesc !== null) {
            this.syncingHostSemantics = true;
            try {
              this.removeAttribute(MANAGED_ARIA_DESCRIPTION_ATTRIBUTE);
            } finally {
              this.syncingHostSemantics = false;
            }
          }
        }
      }
    }
  }

  private syncHostSemantics(): void {
    this.captureHostNameProvenance();
    const safeMax = this.safeMax;
    const safeValue = this.safeValue;
    // Only a changed value is written so an unchanged host attribute costs a read, not a DOM mutation.
    const write = (name: string, value: string): void => {
      if (this.getAttribute(name) !== value) this.setAttribute(name, value);
    };
    this.syncingHostSemantics = true;
    try {
      write('role', 'slider');
      write('tabindex', this.effectiveDisabled ? '-1' : '0');
      write('aria-valuemin', '0');
      write('aria-valuemax', String(safeMax));
      write('aria-valuenow', String(safeValue));
      write('aria-valuetext', getPlainNumberFormat(this.effectiveLocale).format(safeValue));
      write('aria-disabled', this.effectiveDisabled ? 'true' : 'false');
      write('aria-readonly', this.readonly ? 'true' : 'false');
      write('aria-invalid', this.hasInteracted && !this.internals.validity.valid && !this.validationBarred ? 'true' : 'false');
      write('data-effective-size', this.effectiveSize);
      if (this.authorAriaDescription === null) {
        const requiredCue = this.required && this.localize('fieldRequired');
        const describedText = requiredCue && typeof Node !== 'undefined'
          ? hostDescriptionReferences(this)
              .map((node) => node.textContent?.trim() ?? '')
              .filter(Boolean)
              .join(' ')
          : '';
        if (describesUnexposedRequired(requiredCue, describedText)) {
          const sentence = requiredCue as string;
          if (this.getAttribute('aria-description') !== sentence) {
            this.setAttribute(MANAGED_ARIA_DESCRIPTION_ATTRIBUTE, sentence);
            this.setAttribute('aria-description', sentence);
          } else {
            write(MANAGED_ARIA_DESCRIPTION_ATTRIBUTE, sentence);
          }
        } else if (this.hasAttribute(MANAGED_ARIA_DESCRIPTION_ATTRIBUTE)) {
          const managed = this.getAttribute(MANAGED_ARIA_DESCRIPTION_ATTRIBUTE);
          this.removeAttribute(MANAGED_ARIA_DESCRIPTION_ATTRIBUTE);
          if (this.getAttribute('aria-description') === managed) {
            this.removeAttribute('aria-description');
          }
        }
      }
      if (!this.externalLabelNameActive && this.authorAriaLabel === null) {
        const label =
          typeof this.label === 'string' && this.label.trim() === ''
            ? ''
            : this.label;
        const generatedLabel =
          this.accessibleLabel || label || this.localize('rating');
        if (this.getAttribute('aria-label') !== generatedLabel) {
          this.setAttribute(MANAGED_ARIA_LABEL_ATTRIBUTE, generatedLabel);
          this.setAttribute('aria-label', generatedLabel);
        } else {
          write(MANAGED_ARIA_LABEL_ATTRIBUTE, generatedLabel);
        }
      }
    } finally {
      this.syncingHostSemantics = false;
    }
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    // `disabled` can only change through its own setter; the fieldset path goes through
    // `formDisabledCallback`, and `readonly` is a plain reactive property — so a rating that
    // becomes non-settable mid-hover drops its preview here.
    if (changed.has('readonly') && !this.interactive) this.resetHover();
    const skipHostSemantics =
      this.hasUpdated &&
      changed.size > 0 &&
      [...changed.keys()].every((key) => NON_HOST_SEMANTIC_PROPERTIES.has(key));
    if (!skipHostSemantics) this.syncHostSemantics();
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    // `super.updated()` already recomputes validity after `readonly` reflection; refresh host
    // `aria-invalid` in the same completed update.
    if (changed.has('readonly')) {
      this.syncHostSemantics();
    }
  }

  /** One symbol: the consumer's `getSymbol` when set, otherwise the built-in star. */
  private symbol(star: number, selected: boolean): unknown {
    if (this.getSymbol) return this.getSymbol(star, selected);
    return selected ? STAR_SOLID : STAR_OUTLINE;
  }

  /** Wraps renderer output so a consumer-supplied control cannot compete with the one slider
   * interaction surface. The star remains the event target carrying `data-value`. */
  private renderSymbol(star: number, selected: boolean): TemplateResult {
    return html`<span class="symbol" aria-hidden="true" inert
      >${this.symbol(star, selected)}</span
    >`;
  }

  override render(): TemplateResult {
    const safeMax = this.safeMax;
    const safeValue = this.safeValue;
    // The hover preview is never applied to a rating that can't be changed, and is clamped in case
    // `max` shrank below the hovered position while the pointer was still down.
    const displayValue =
      this.hovering && this.interactive
        ? Math.min(this.hoverValue, safeMax)
        : safeValue;
    const count = Math.round(safeMax);
    return html`${this.withLabel && this.label?.trim()
      ? html`<span part="label" aria-hidden="true">${this.label}</span>`
      : nothing}<div
      part="base rating"
      aria-hidden="true"
      @click=${this.onClick}
      @keydown=${this.onKeyDown}
      @pointerenter=${this.onPointerEnter}
      @pointermove=${this.onPointerMove}
      @pointerleave=${this.onPointerEnd}
      @pointercancel=${this.onPointerEnd}
    >
      ${Array.from({ length: count }, (_, index) => {
        const star = index + 1;
        const fraction = Math.max(0, Math.min(1, displayValue - index));
        const fillStyle =
          fraction <= 0
            ? FILL_EMPTY_STYLE
            : fraction >= 1
              ? FILL_FULL_STYLE
              : { 'inline-size': `${fraction * 100}%`, '--_fill-fraction': String(fraction) };
        return html`<span
          part="star"
          data-value=${star}
          ?data-filled=${fraction >= 1}
          aria-hidden="true"
        >
          ${this.renderSymbol(star, false)}
          <span part="star-fill" style=${styleMap(fillStyle)}
            >${this.renderSymbol(star, true)}</span
          >
        </span>`;
      })}
    </div>`;
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-rating': LyraRating;
  }
}
