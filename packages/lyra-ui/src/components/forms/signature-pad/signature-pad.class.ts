import {
  appearanceConverter,
  labelDisplayConverter,
  labelPlacementConverter,
  type LyraAppearance,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
} from '../../../internal/variants.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { describesUnexposedRequired, formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import { setFormOwner, type FormOwnerValue } from '../../../internal/direct-form-associated.js';
import { projectFrozenRows, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { isBarredFromValidation, isLiveDisabled } from '../../../internal/form-associated.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { FormControlController, reflectFormName } from '../../../internal/form-control-controller.js';
import { syncValidityStates } from '../../../internal/custom-states.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { capturePointer, releasePointer, togglePointerGesture } from '../../../internal/pointer-capture.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { dispatchNativeEvent, relayNativeEvent } from '../../../internal/native-event-relay.js';
import { omittedEmptyStringConverter } from '../../../internal/converters.js';
import { styles } from './signature-pad.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_signaturePad, LYRA_DEFAULT_signaturePadDrawingLimit, LYRA_DEFAULT_signaturePadEmpty, LYRA_DEFAULT_signaturePadInstructions, LYRA_DEFAULT_signaturePadLabel, LYRA_DEFAULT_signaturePadPenDown, LYRA_DEFAULT_signaturePadPenUp, LYRA_DEFAULT_signaturePadSigned } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** The most strokes a signature keeps. */
export const SIGNATURE_PAD_MAX_STROKES = 256;
/** The most points one stroke keeps. */
export const SIGNATURE_PAD_MAX_POINTS = 2048;
installFormControlLabelSupport();

/** One stroke: its `[x, y]` points, each coordinate a fraction (0–1) of the pad's width or height. */
export type SignatureStroke = ReadonlyArray<readonly [number, number]>;

export interface LyraSignaturePadEventMap {
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-change': CustomEvent<null>;
  'lr-clear': CustomEvent<null>;
  'lr-invalid': CustomEvent<null>;
}

type Point = readonly [number, number];

const EMPTY: readonly SignatureStroke[] = Object.freeze([]);
const EXPORT_SIZE = 1024;
const MIN_DISTANCE = 0.002;

/** A frozen point clamped to the pad box at a 1/10 000 resolution. */
const at = (x: number, y: number): Point =>
  Object.freeze([x, y].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4) as [number, number]);

function normalizeStrokes(input: unknown): readonly SignatureStroke[] {
  return projectFrozenRows<SignatureStroke>(input, (raw) => {
    const points = projectFrozenRows<Point>(raw, (point) => {
      if (!Array.isArray(point)) return undefined;
      const x = readOwnDataValue(point, '0');
      const y = readOwnDataValue(point, '1');
      return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)
        ? at(x, y) : undefined;
    }, SIGNATURE_PAD_MAX_POINTS, Object.freeze([]));
    return points.length ? points : undefined;
  }, SIGNATURE_PAD_MAX_STROKES, EMPTY);
}

const strokePathData = new WeakMap<SignatureStroke, string>();

/** A polyline ending on a zero-length segment, so a single point still draws a round dot. */
function pathData(stroke: SignatureStroke): string {
  const cached = strokePathData.get(stroke);
  if (cached !== undefined) return cached;
  const points = stroke.map(([x, y]) => `${x} ${y}`);
  const path = `M${points.join('L')}L${points[points.length - 1]}`;
  strokePathData.set(stroke, path);
  return path;
}

/**
 * `<lr-signature-pad>` — a form control that captures a drawn signature with a pointer, touch or the
 * keyboard, and submits it as a PNG data URL. An empty pad submits no form entry.
 *
 * Strokes are stored as fractions of the pad box and drawn as SVG, so resizing, zoom and theme
 * changes need no redraw, and the surface keeps `--lr-signature-pad-aspect-ratio`, so a resize scales
 * the signature uniformly. The surface is one tab stop: the arrow keys move the pen cursor by 1 % of
 * the box (10 % with Shift), Space or Enter lowers and lifts the pen, and Escape lifts it. Arrow keys
 * keep their physical direction in right-to-left documents, because a signature is never mirrored.
 *
 * A pointer release, cancellation or loss of capture commits the drawn portion once. Host
 * `aria-describedby` references precede the focused surface’s error, hint, instructions and status.
 * An empty host aria-label clears the name. Whitespace alone uses the visible label or localized signature name.
 *
 * @customElement lr-signature-pad
 * @event change - Native event fired when the user finishes a stroke or clears the pad.
 * @event focus - Native focus relayed when focus enters the pad from outside.
 * @event blur - Native blur relayed when focus leaves the pad to outside.
 * @event lr-change - Fired with every `change`. Programmatic changes fire neither.
 * @event lr-clear - Fired after the change pair when the clear button empties the pad.
 * @event lr-invalid - The pad failed a validity check. Cancelable: `preventDefault()` also cancels the
 * native `invalid` event behind it.
 * @slot label - Rich label content, after the `label` text.
 * @slot hint - Rich hint content, after the `hint` text.
 * @slot error - Rich error content, after the `errorText` text.
 * @csspart form-control - Wrapper around the label, pad, error and hint.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of a taller field.
 * @cssprop [--lr-form-control-invalid-border-color] - Shared invalid border color, overridden by a component-specific invalid border.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @csspart form-control-label - The visible label.
 * @csspart base - Wrapper around the surface and the clear button.
 * @csspart surface - The focusable drawing surface.
 * @csspart cursor - The keyboard pen position, shown while the surface has keyboard focus.
 * @csspart clear-button - The clear button.
 * @csspart error - The error text.
 * @csspart hint - The hint text.
 * @cssprop [--lr-signature-pad-fill] - Drawing surface background, defaulting to the field appearance.
 * @cssprop [--lr-signature-pad-border-color] - Resting surface border, defaulting to the field appearance.
 * @cssprop [--lr-signature-pad-radius=var(--lr-form-control-radius)] - Drawing surface corner radius.
 * @cssprop [--lr-signature-pad-hover-border-color=var(--lr-color-text-quiet)] - Surface border on hover.
 * @cssprop [--lr-signature-pad-invalid-border-color] - Invalid surface border, overriding the shared invalid border.
 * @cssprop [--lr-signature-pad-clear-hover-bg] - Clear button background on hover.
 * @cssprop [--lr-signature-pad-clear-active-bg] - Clear button background while pressed.
 * @cssprop [--lr-signature-pad-ink=var(--lr-color-text)] - On-screen stroke colour.
 * @cssprop [--lr-signature-pad-stroke-width=var(--lr-border-width-medium)] - On-screen stroke width.
 * @cssprop [--lr-signature-pad-aspect-ratio=3 / 1] - Width-to-height ratio of the surface.
 * @cssprop [--lr-form-control-required-content=' *'] - The required marker after the label; `''`
 * suppresses it.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required-marker colour.
 * @cssprop [--lr-form-control-required-offset=0] - Space between the label text and the marker.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set.
 * @cssstate optional - Matches while `required` is not set.
 * @cssstate valid - Matches while the pad satisfies its constraints.
 * @cssstate invalid - Matches while it does not.
 * @cssstate user-valid - `valid` once the user has drawn, cleared, left the pad or tried to submit.
 * @cssstate user-invalid - `invalid` after that same interaction.
 * @status stable
 * @since 26.0.0
 */
export class LyraSignaturePad extends LyraFormControlElement<LyraSignaturePadEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    signaturePad: LYRA_DEFAULT_signaturePad,
    signaturePadDrawingLimit: LYRA_DEFAULT_signaturePadDrawingLimit,
    signaturePadEmpty: LYRA_DEFAULT_signaturePadEmpty,
    signaturePadInstructions: LYRA_DEFAULT_signaturePadInstructions,
    signaturePadLabel: LYRA_DEFAULT_signaturePadLabel,
    signaturePadPenDown: LYRA_DEFAULT_signaturePadPenDown,
    signaturePadPenUp: LYRA_DEFAULT_signaturePadPenUp,
    signaturePadSigned: LYRA_DEFAULT_signaturePadSigned,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static formAssociated = true;
  static override styles = [LyraElement.styles, sizes, styles];
  static override properties = {
    name: { reflect: true, noAccessor: true, converter: omittedEmptyStringConverter },
    required: { type: Boolean, reflect: true, noAccessor: true },
    readonly: { type: Boolean, reflect: true, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    strokes: { attribute: false, noAccessor: true },
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
  };

  /** Visible label, before the `label` slot. */
  @property() label = '';
  private _labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   * @default 'visible'
   */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  get labelDisplay(): LyraLabelDisplay { return this._labelDisplay; }
  set labelDisplay(next: LyraLabelDisplay) {
    const normalized = labelDisplayConverter.normalizeReflected(this, 'label-display', next);
    const old = this._labelDisplay;
    if (old === normalized) return;
    this._labelDisplay = normalized;
    this.requestUpdate('labelDisplay', old);
  }
  private _labelPlacement: LyraLabelPlacement = 'top';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   * @default 'top'
   */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  get labelPlacement(): LyraLabelPlacement { return this._labelPlacement; }
  set labelPlacement(next: LyraLabelPlacement) {
    const normalized = labelPlacementConverter.normalizeReflected(this, 'label-placement', next);
    const old = this._labelPlacement;
    if (old === normalized) return;
    this._labelPlacement = normalized;
    this.requestUpdate('labelPlacement', old);
  }
  /** Hint text, before the `hint` slot. */
  @property() hint = '';
  /** Error text, before the `error` slot. */
  @property({ attribute: 'error-text' }) errorText = '';
  private _appearance: LyraAppearance = 'outlined';
  /** Visual treatment of the drawing surface, from the library's shared vocabulary and with the same
   *  meanings as `<lr-input>`'s `appearance`. Each value only swaps the private fill/border pair
   *  behind `--lr-signature-pad-fill`/`--lr-signature-pad-border-color`.
   * @default 'outlined' */
  @property({ reflect: true, converter: appearanceConverter('outlined') })
  get appearance(): LyraAppearance { return this._appearance; }
  set appearance(next: LyraAppearance) {
    const normalized = appearanceConverter('outlined').normalizeReflected(this, 'appearance', next);
    const old = this._appearance;
    if (old === normalized) return;
    this._appearance = normalized;
    this.requestUpdate('appearance', old);
  }

  @state() private penDown = false;
  @state() private cursor: Point = at(0.5, 0.5);

  private readonly formControl = new FormControlController(this, {
    invalid: (init) => this.emit('lr-invalid', null, init),
    interacted: () => this.markInteracted(),
    customError: () => this.formControl.customValidityMessage,
  });
  /**
   * The consumer-supplied validation message, reflected to `custom-error`. Setting it is the same
   * as `setCustomValidity()`; `null` or `''` clears it.
   */
  declare customError: string | null;
  private readonly internals = this.formControl.formInternals;
  private readonly hostDescription = new HostDescriptionController(this, () => this.surface ?? null);
  private readonly slots = new SlotPresenceController(this);
  /** Attributes a setter is writing right now, whose callback would re-enter that setter. Tracked by
   *  name: on upgrade, one attribute's write also runs the queued callbacks of the others. */
  private readonly reflecting = new Set<string>();
  private _name = '';
  private _required = false;
  private _disabled = false;
  private _readonly = false;
  private fieldsetDisabled = false;
  private hasInteracted = false;
  private _strokes = EMPTY;
  private dataUrl?: string;
  private active?: Point[];
  private activePath: SVGPathElement | null = null;
  private activePathData = '';
  private pointerId?: number;
  /** Window following a gesture whose pointer could not be captured, so a release anywhere ends it. */
  private gestureWindow?: Window;
  /** Last measured width-to-height ratio of the surface. */
  private ratio = 3;
  /** The ratio the cached PNG was exported at; `undefined` until an export ran. */
  private exportedRatio?: number;
  private readonly surfaceObserver = new OwnedResizeObserver(this, () => this.refreshMeasuredExport());
  private readonly sink = new AnnouncementSinkController(this);

  /** Declared so the element keeps its public zero-argument constructor; the form wiring runs in
   *  the field initializers above. */
  constructor() {
    super();
  }

  /** Writes a property's attribute now, for same-task form APIs. Callers then request an update
   *  with `reflect: false`, so the render does not write it again. */
  private reflect(name: string, write: () => void): void {
    this.reflecting.add(name);
    try {
      write();
    } finally {
      this.reflecting.delete(name);
    }
  }

  /** Submitted as the name of the form entry. */
  get name(): string {
    return this._name;
  }
  set name(next: string | null) {
    if (this.reflecting.has('name')) return;
    const old = this._name;
    this._name = next ?? '';
    this.reflect('name', () => reflectFormName(this, this._name));
    this.requestUpdate('name', old, { reflect: false });
  }

  /** Makes an empty pad `valueMissing`. */
  get required(): boolean {
    return this._required;
  }
  set required(next: boolean) {
    if (this.reflecting.has('required')) return;
    const old = this._required;
    this._required = Boolean(next);
    this.reflect('required', () => this.toggleAttribute('required', this._required));
    this.updateValidity();
    this.requestUpdate('required', old, { reflect: false });
  }

  /**
   * Blocks user drawing and clearing while retaining focus and form submission.
   * @default false
   */
  get readonly(): boolean {
    return this._readonly;
  }
  set readonly(value: boolean) {
    if (this.reflecting.has('readonly')) return;
    const previous = this._readonly;
    this._readonly = Boolean(value);
    if (this._readonly && this.active) this.cancelStroke();
    this.reflect('readonly', () => this.toggleAttribute('readonly', this._readonly));
    this.updateValidity();
    this.requestUpdate('readonly', previous, { reflect: false });
  }

  /** Blocks drawing and clearing and removes the surface from the tab order. */
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    if (this.reflecting.has('disabled')) return;
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.reflect('disabled', () => this.toggleAttribute('disabled', this._disabled));
    // Neither direction of the fieldset cascade reaches formDisabledCallback() while the pad's own
    // attribute keeps it disabled, so re-read the live cascade once that attribute is gone.
    this.fieldsetDisabled = this.formControl?.fieldsetDisabled(this.fieldsetDisabled) ?? this.fieldsetDisabled;
    this.syncDisabled();
    this.requestUpdate('disabled', old, { reflect: false });
  }

  /**
   * The signature's strokes. Assign saved strokes to restore a signature: the input is copied,
   * non-finite/accessor points are dropped and coordinates are clamped to 0–1. Only the first
   * `SIGNATURE_PAD_MAX_STROKES` stroke positions and `SIGNATURE_PAD_MAX_POINTS` point positions per
   * stroke are inspected through own data descriptors. Assigning the current array is a no-op,
   * and assignments fire no events.
   */
  get strokes(): readonly SignatureStroke[] {
    return this._strokes;
  }
  set strokes(next: readonly SignatureStroke[] | null | undefined) {
    if (next !== this._strokes) this.applyStrokes(normalizeStrokes(next));
  }

  /**
   * Read-only PNG data URL of the signature, `''` while empty: black ink on a transparent background,
   * 1024 px on the long side and the surface's aspect ratio, independent of screen density and theme.
   */
  get value(): string {
    return this._strokes.length ? (this.dataUrl ??= this.exportPng()) : '';
  }

  /** The owning `<form>`, or `null` when there is none. Assign a form element or its `id` to
   *  associate the pad with a form elsewhere in the document (reflected to `form`). */
  get form(): HTMLFormElement | null {
    return this.internals.form;
  }
  set form(owner: FormOwnerValue) {
    setFormOwner(this, owner);
  }

  /** Whether the pad is disabled explicitly or by an ancestor `<fieldset disabled>`. */
  get effectiveDisabled(): boolean {
    return this._disabled || this.fieldsetDisabled;
  }

  /** Removes every stroke without firing events. */
  clear(): void {
    this.applyStrokes(EMPTY);
  }

  checkValidity(): boolean {
    return this.formControl.checkValidity(() => this.updateValidity());
  }

  reportValidity(): boolean {
    return this.formControl.reportValidity(() => {
      this.updateValidity();
      // A report counts as interaction only while the pad takes part in constraint validation.
      if (!this.barred) this.markInteracted();
    });
  }

  /** Sets, or with `''` clears, a consumer-supplied validation error. */
  setCustomValidity(message: string): void {
    this.formControl.setCustomValidity(message);
    this.syncStates();
  }

  formResetCallback(): void {
    this.hasInteracted = false;
    this.applyStrokes(EMPTY);
  }

  formStateRestoreCallback(state: string | File | FormData | null): void {
    let saved: unknown;
    try {
      saved = typeof state === 'string' ? JSON.parse(state) : undefined;
    } catch {
      // A malformed state restores an empty pad.
    }
    this.applyStrokes(normalizeStrokes(saved));
  }

  formDisabledCallback(disabled: boolean): void {
    if (this.formControl.reflectingDisabled) return;
    this.fieldsetDisabled = disabled && !this._disabled;
    this.syncDisabled();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.updateValidity();
    if (this.hasUpdated) this.surfaceObserver.resume();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.activePath = this.renderRoot.querySelector<SVGPathElement>('path.active');
    const surface = this.surface;
    if (surface) this.surfaceObserver.observe(surface);
  }

  protected override update(changed: PropertyValues): void {
    const clear = this.renderRoot?.querySelector<HTMLButtonElement>('[part="clear-button"]');
    const retainsFocus = clear && shadowFocusTarget(this) === clear ? captureFocusContinuity(this) : undefined;
    super.update(changed);
    // Emptying the pad (clear(), reset, restore, a strokes write) or making it readonly disables the
    // focused clear button, which would drop focus to the document; the surface keeps it instead.
    if (retainsFocus && clear!.disabled && retainsFocus()) this.focus();
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (this.inactive) return;
    this.surface?.focus(options);
  }

  override blur(): void {
    const active = shadowFocusTarget(this);
    if (active && typeof (active as HTMLElement).blur === 'function') (active as HTMLElement).blur();
  }

  /** Focuses the drawing surface, the one tab stop a click on the host would land on. */
  override click(): void {
    this.focus();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.surfaceObserver.disconnect();
    this.cancelStroke();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sink.adopted();
    this.hostDescription.adopted();
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.surface ?? null;
  }

  /** Live disablement: also reads the UA's `:disabled` fieldset cascade, which leads
   *  `formDisabledCallback()` within the task that disables an ancestor fieldset. */
  private get inactive(): boolean {
    return isLiveDisabled(this);
  }

  private get barred(): boolean {
    return isBarredFromValidation({ disabled: this.inactive, readonly: this._readonly }, this.internals);
  }

  private get surface(): HTMLElement | null | undefined {
    return this.renderRoot?.querySelector<HTMLElement>('[part="surface"]');
  }

  private syncDisabled(): void {
    if (this.inactive) this.cancelStroke();
    this.updateValidity();
  }

  private updateValidity(): void {
    const missing = this._required && !this._strokes.length && !this.barred;
    this.formControl.setValidity(
      missing ? { valueMissing: true } : {},
      missing ? () => this.localize('fieldRequired') : '',
    );
    this.syncStates();
  }

  private syncStates(): void {
    syncValidityStates(this.internals, {
      required: this._required,
      hasInteracted: this.hasInteracted,
      barred: this.barred,
    });
    this.requestUpdate();
  }

  private readonly markInteracted = (): void => {
    this.hasInteracted = true;
    this.syncStates();
  };

  private applyStrokes(strokes: readonly SignatureStroke[]): void {
    const old = this._strokes;
    this.cancelStroke();
    this._strokes = strokes;
    this.dataUrl = undefined;
    const { value } = this;
    if (value) this.internals.setFormValue(value, JSON.stringify(strokes));
    else this.internals.setFormValue(null);
    this.updateValidity();
    this.requestUpdate('strokes', old);
  }

  /** A signature restored or assigned before the surface had a layout box was exported at the
   *  fallback ratio; once the surface is measured at another ratio the cached PNG and the form
   *  value are rebuilt so the submitted image matches what the user sees. */
  private refreshMeasuredExport(): void {
    if (this.exportedRatio === undefined || !this._strokes.length) return;
    const box = this.surface?.getBoundingClientRect();
    if (!box?.width || !box.height) return;
    if (Math.abs(box.width / box.height - this.exportedRatio) < 1e-3) return;
    this.dataUrl = undefined;
    const { value } = this;
    if (value) this.internals.setFormValue(value, JSON.stringify(this._strokes));
  }

  private exportPng(): string {
    if (typeof this.ownerDocument?.createElement !== 'function') return '';
    const box = this.surface?.getBoundingClientRect();
    if (box?.width && box.height) this.ratio = box.width / box.height;
    this.exportedRatio = this.ratio;
    const canvas = this.ownerDocument.createElement('canvas');
    try {
      // A zero-sized canvas exports the empty 'data:,' URL, so an extreme ratio keeps one pixel.
      const width = (canvas.width = Math.max(1, Math.round(EXPORT_SIZE * Math.min(1, this.ratio))));
      const height = (canvas.height = Math.max(1, Math.round(EXPORT_SIZE / Math.max(1, this.ratio))));
      const context = canvas.getContext('2d');
      if (!context) return '';
      context.lineWidth = EXPORT_SIZE / 256;
      context.lineCap = context.lineJoin = 'round';
      for (const stroke of this._strokes) {
        context.beginPath();
        for (const [x, y] of stroke) {
          context.lineTo(x * width, y * height);
          if (stroke.length === 1) context.arc(x * width, y * height, context.lineWidth / 2, 0, 2 * Math.PI);
        }
        if (stroke.length === 1) context.fill();
        else context.stroke();
      }
      return canvas.toDataURL();
    } finally {
      // The data URL is the only result kept; zeroing frees the bitmap without waiting for GC.
      canvas.width = canvas.height = 0;
    }
  }

  private announceDrawingLimit(): void {
    this.sink.announcePolite(this.localize('signaturePadDrawingLimit'));
  }

  private begin(point: Point): boolean {
    if (this._strokes.length >= SIGNATURE_PAD_MAX_STROKES) {
      this.announceDrawingLimit();
      return false;
    }
    this.pointLimitAnnounced = false;
    this.active = [point];
    this.writeActivePath('M', point);
    return true;
  }

  private pointLimitAnnounced = false;

  private extend(point: Point): void {
    const stroke = this.active;
    const last = stroke?.[stroke.length - 1];
    if (!stroke || !last || Math.hypot(point[0] - last[0], point[1] - last[1]) < MIN_DISTANCE) return;
    if (stroke.length >= SIGNATURE_PAD_MAX_POINTS) {
      if (!this.pointLimitAnnounced) {
        this.pointLimitAnnounced = true;
        this.announceDrawingLimit();
      }
      return;
    }
    stroke.push(point);
    this.writeActivePath('L', point);
  }

  private commit(): void {
    const stroke = this.active;
    if (!stroke) return this.cancelStroke();
    this.applyStrokes(Object.freeze([...this._strokes, Object.freeze(stroke)]));
    this.userChange();
  }

  private cancelStroke(): void {
    this.followUncapturedGesture(undefined);
    const pointerId = this.pointerId;
    this.active = this.pointerId = undefined;
    // Cleared first, so the `lostpointercapture` this release fires finds no stroke to commit.
    const surface = this.surface;
    if (pointerId !== undefined && surface) releasePointer(surface, pointerId);
    this.penDown = false;
    this.activePathData = '';
    this.activePath?.removeAttribute('d');
  }

  private writeActivePath(command: 'M' | 'L', [x, y]: Point): void {
    const point = `${x} ${y}`;
    this.activePathData += `${command}${point}`;
    this.activePath?.setAttribute('d', `${this.activePathData}L${point}`);
  }

  private userChange(): void {
    this.markInteracted();
    dispatchNativeEvent(this, 'change');
    this.emit('lr-change');
  }

  /** Whether drawing is refused right now. Drops a stroke begun before the pad became so: an
   *  ancestor fieldset disables the pad ahead of the callback that cancels its stroke. */
  private blocksDrawing(): boolean {
    if (!this.inactive && !this.readonly) return false;
    if (this.active) this.cancelStroke();
    return true;
  }

  private onPointerDown(event: PointerEvent): void {
    // An uncaptured stroke whose release never reached the page (lifted outside the window or over
    // a frame) settles when a new primary pointer starts.
    if (!event.isPrimary || event.button !== 0) return;
    if (this.blocksDrawing()) return;
    if (this.gestureWindow && this.active) this.commit();
    if (this.active) return;
    const surface = event.currentTarget as HTMLElement;
    const point = this.point(event);
    if (!point || !this.begin(point)) return;
    this.pointerId = event.pointerId;
    // Without capture (a synthetic or already-ended pointer) a release outside the surface never
    // reaches it, so the window follows the gesture until it ends.
    if (!capturePointer(surface, event.pointerId)) this.followUncapturedGesture(this.ownerDocument.defaultView ?? undefined);
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId || this.blocksDrawing()) return;
    // A hover after an uncaptured release can return directly to the surface or elsewhere on the page.
    if (this.gestureWindow && event.buttons === 0) return this.commit();
    const point = this.point(event);
    if (point) this.extend(point);
  };

  private readonly onPointerEnd = (event: PointerEvent): void => {
    if (event.pointerId === this.pointerId && !this.blocksDrawing()) this.commit();
  };

  /** True for an event the surface's own listener already handled on its way to the window. */
  private fromSurface(event: Event): boolean {
    const surface = this.surface;
    return Boolean(surface) && event.composedPath().includes(surface!);
  }

  private readonly onWindowPointerMove = (event: PointerEvent): void => {
    if (!this.fromSurface(event)) this.onPointerMove(event);
  };

  private readonly onWindowPointerEnd = (event: PointerEvent): void => {
    if (!this.fromSurface(event)) this.onPointerEnd(event);
  };

  private followUncapturedGesture(target: Window | undefined): void {
    if (this.gestureWindow === target) return;
    if (this.gestureWindow) togglePointerGesture(this.gestureWindow, false, this.onWindowPointerMove, this.onWindowPointerEnd);
    this.gestureWindow = target;
    if (target) togglePointerGesture(target, true, this.onWindowPointerMove, this.onWindowPointerEnd);
  }

  private onLostPointerCapture(event: PointerEvent): void {
    // Touch may transfer implicit capture from a descendant to the surface at the start of a stroke.
    if (event.target === event.currentTarget) this.onPointerEnd(event);
  }

  /** The pointer as fractions of the surface box, measured live so a page scroll or layout shift
   *  mid-stroke keeps the ink under the pointer; undefined while the surface has no layout box. */
  private point({ clientX, clientY }: PointerEvent): Point | undefined {
    const box = this.surface?.getBoundingClientRect();
    if (!box?.width || !box.height) return undefined;
    return at((clientX - box.left) / box.width, (clientY - box.top) / box.height);
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (this.inactive || this.readonly || shouldIgnoreNavigationKey(event)) return;
    const step = event.shiftKey ? 0.1 : 0.01;
    const [x, y] = this.cursor;
    const moves: Record<string, [number, number] | undefined> = {
      // policy-allow(rtl-arrow-keys): the drawing surface is physical; a signature never mirrors.
      ArrowLeft: [x - step, y],
      ArrowRight: [x + step, y],
      ArrowUp: [x, y - step],
      ArrowDown: [x, y + step],
    };
    const move = moves[event.key];
    if (move) {
      this.cursor = at(...move);
      if (this.penDown) this.extend(this.cursor);
    } else if (event.key === ' ' || event.key === 'Enter' || (event.key === 'Escape' && this.penDown)) {
      // A held key must not flip the pen at the repeat rate (one-point dots, announcement spam).
      if (!event.repeat) this.togglePen();
    } else {
      return;
    }
    event.preventDefault();
  }

  private togglePen(): void {
    if (this.penDown) {
      this.sink.announcePolite(this.localize('signaturePadPenUp'));
      this.commit();
    } else if (!this.active && this.begin(this.cursor)) {
      this.penDown = true;
      this.sink.announcePolite(this.localize('signaturePadPenDown'));
    }
  }

  private isInternalFocusMove(event: FocusEvent): boolean {
    return isElementNode(event.relatedTarget) && composedContains(this, event.relatedTarget);
  }

  private onFocus(event: FocusEvent): void {
    if (this.inactive) {
      event.stopPropagation();
      return;
    }
    // Mounted before the first key press: a live region must exist before its text arrives.
    this.sink.current('polite');
    if (this.isInternalFocusMove(event)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  }

  private onBlur(event: FocusEvent): void {
    if (!this.blocksDrawing() && this.penDown) this.commit();
    if (!this.inactive) this.markInteracted();
    if (this.isInternalFocusMove(event)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  }

  private readonly onClearFocus = (event: FocusEvent): void => {
    if (this.inactive || this.isInternalFocusMove(event)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private readonly onClearBlur = (event: FocusEvent): void => {
    if (this.isInternalFocusMove(event)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onClear(): void {
    if (this.inactive || this.readonly || this._strokes.length === 0) return;
    const retainsFocus = captureFocusContinuity(this);
    this.applyStrokes(EMPTY);
    this.userChange();
    this.emit('lr-clear');
    // focus() re-checks disablement, which a change or clear listener may have just applied.
    if (retainsFocus()) this.focus();
  }

  override render(): TemplateResult {
    const hasLabel = Boolean(normalizeLabel(this.label)) || this.slots.has('label');
    const requiredCue = this.required && this.localize('fieldRequired');
    const requiredTextId = describesUnexposedRequired(requiredCue, this.errorText) ? 'signature-required' : '';
    const supporting = {
      presence: { has: (name: string) => name !== 'help-text' && this.slots.has(name) },
      idPrefix: 'signature',
      hint: this.hint,
      errorText: this.errorText,
      extraDescribedBy: [requiredTextId, 'instructions', 'status'],
    };
    const { hasHint, hasError, describedBy } = formControlSupportingState(supporting);
    const hostLabel = hostAriaLabel(this);
    const count = this._strokes.length;
    const [x, y] = this.cursor;
    return html`
      <div part="form-control">
        <div id="label" part="form-control-label" ?hidden=${!hasLabel}>${this.label}<slot name="label"></slot></div>
        <div part="base">
          <div
            id="surface"
            part="surface"
            role="application"
            tabindex=${this.inactive ? nothing : 0}
            aria-roledescription=${this.localize('signaturePad')}
            aria-label=${hostLabel ?? (hasLabel ? nothing : this.localize('signaturePadLabel'))}
            aria-labelledby=${hostLabel === null && hasLabel ? 'label' : nothing}
            aria-describedby=${describedBy}
            aria-disabled=${this.inactive ? 'true' : 'false'}
            aria-invalid=${hasError || (!this.barred && this.hasInteracted && !this.internals.validity.valid) ? 'true' : 'false'}
            @pointerdown=${this.onPointerDown}
            @pointermove=${this.onPointerMove}
            @pointerup=${this.onPointerEnd}
            @pointercancel=${this.onPointerEnd}
            @lostpointercapture=${this.onLostPointerCapture}
            @keydown=${this.onKeyDown}
            @focus=${this.onFocus}
            @blur=${this.onBlur}
          >
            <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
              ${this._strokes.map((stroke) => svg`<path d=${pathData(stroke)}></path>`)}<path class="active"></path>
            </svg>
            <span
              part="cursor"
              ?data-down=${this.penDown}
              style=${styleMap({ left: `${x * 100}%`, top: `${y * 100}%` })}
            ></span>
          </div>
          <button
            part="clear-button"
            type="button"
            ?disabled=${this.inactive || this.readonly || !count}
            @click=${this.onClear}
            @focus=${this.onClearFocus}
            @blur=${this.onClearBlur}
          >${this.localize('clear')}</button>
        </div>
        ${renderFormControlHintError({ ...supporting, hasHint, hasError })}
        ${requiredTextId ? html`<span id=${requiredTextId} hidden>${requiredCue}</span>` : nothing}
        <span id="instructions" hidden>${this.localize('signaturePadInstructions')}</span>
        <span id="status" hidden>${count
          ? this.localize('signaturePadSigned', undefined, {
              count: getNumberFormat(this.effectiveLocale).format(count),
              pluralCount: count,
            })
          : this.localize('signaturePadEmpty')}</span>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-signature-pad': LyraSignaturePad;
  }
}
