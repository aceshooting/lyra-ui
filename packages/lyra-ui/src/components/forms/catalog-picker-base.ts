import { MAX_RENDERED_OPTION_ROWS } from '../../internal/option-selection.js';
import { guard } from 'lit/directives/guard.js';
import { noChange, nothing, type PropertyValues, type ReactiveController, type TemplateResult } from 'lit';
import { html, unsafeStatic } from 'lit/static-html.js';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../internal/lyra-element.js';
import { FormAssociated, isBarredFromValidation, type FormSubmissionValue, isLiveDisabled } from '../../internal/form-associated.js';
import { resolveValidityAnchor, SET_ANCHORED_VALIDITY, VALIDITY_ANCHOR } from '../../internal/anchored-validity.js';
import { acquireResolvedAriaRelationship, type ResolvedAriaRelationshipLease } from '../../internal/aria-controls.js';
import { hostAriaLabel } from '../../internal/a11y.js';
import { normalizeLabel } from '../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../internal/announcer.js';
import { collectionSupport } from '../../internal/collection-snapshot.js';
import { autocorrectConverter, normalizeAutocorrect, spellcheckConverter } from '../../internal/converters.js';
import { relayNativeEvent } from '../../internal/native-event-relay.js';
import { emitValueEvents } from '../../internal/value-events.js';
import { requestThenCommit } from '../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../internal/veto-write-guard.js';
import { deepActiveElementIn, shadowFocusTarget } from '../../internal/active-element.js';
import { submitOnEnter } from '../../internal/submit-on-enter.js';
import { SlotPresenceController } from '../../internal/slot-presence-controller.js';
import { tag } from '../../internal/prefix.js';
import { positioningStrategyConverter, resolveEffectivePositioningStrategy } from '../../internal/positioning-strategy.js';
import { hasCustomState } from '../../internal/custom-states.js';
import { getListFormat } from '../../internal/intl-cache.js';
import { normalizeSelectionValue, selectionCatalogTruncation, type SelectionCatalogEntry, type SelectionCatalogRow } from '../../internal/selection-catalog.js';
import type { PlaceStrategy } from '../../internal/positioner.js';
import {
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraLabelDisplay,
  type LyraSize,
  type LyraLabelPlacement,
} from '../../internal/variants.js';
import type { LyraSelect, LyraSelectEventMap } from './select/select.class.js';
import type { LyraCombobox } from './combobox/combobox.class.js';
import { styles } from './catalog-picker-base.styles.js';

export interface LyraCatalogPickerChangeDetail {
  readonly value: string;
  readonly previousValue: string;
}

export interface LyraCatalogPickerEventMap extends Pick<
  LyraSelectEventMap<false>,
  'lr-show' | 'lr-after-show' | 'lr-hide' | 'lr-after-hide' | 'lr-activate' | 'lr-clear'
> {
  'lr-input': CustomEvent<LyraCatalogPickerChangeDetail>;
  'lr-change': CustomEvent<LyraCatalogPickerChangeDetail>;
  /** Cancelable proposal before a user selection or clear commits. */
  'lr-change-request': CustomEvent<LyraCatalogPickerChangeDetail>;
  'lr-invalid': CustomEvent<null>;
  'lr-load-error': CustomEvent<{ error: unknown }>;
  input: Event;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
}

type PickerControl = LyraSelect<false> | LyraCombobox<false>;
class CatalogPickerElement extends LyraElement<LyraCatalogPickerEventMap> {}
const pickerSpellcheckConverter = {
  ...spellcheckConverter,
  fromAttribute: (value: string | null): boolean => value === null ? false : spellcheckConverter.fromAttribute!(value, Boolean),
};

/**
 * Shared implementation for catalog selectors; not a registered custom element.
 *
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set. Style with the picker's `:state(required)`.
 * @cssstate optional - Matches while `required` is not set — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, including any
 * `setCustomValidity()` error. Never matches while disabled or readonly.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything. Never matches while disabled or readonly.
 * @cssstate user-valid - `valid`, but only after the user has interacted: an edit, a blur,
 * `reportValidity()`, or a submission attempt.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`, so a pristine required field is not painted red before the user acts.
 */
export abstract class LyraCatalogPickerBase extends FormAssociated(CatalogPickerElement) {
  static override styles = [LyraElement.styles, styles];
  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze(['lr-input', 'lr-change', 'lr-change-request']);
  /** Visible field label; the label slot takes precedence. */
  @property() label = '';
  private _labelDisplay: LyraLabelDisplay = 'visible';
  /** Whether the `label` renders on screen; `hidden` keeps it as the accessible name.
   * @attr label-display
   * @default 'visible' */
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
  /** Field guidance; the hint slot takes precedence. */
  @property() hint = '';
  /** Validation guidance; the error slot takes precedence. */
  @property({ attribute: 'error-text' }) errorText = '';
  /** Empty display text; omission localizes Select, while an explicit empty string stays empty. */
  @property() placeholder?: string;
  /** Host naming override, taking precedence over labels and external aria-labelledby. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  private _size: LyraSize = 'm';
  /** Shared form-control size.
   * @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize { return this._size; }
  set size(next: LyraSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    const old = this._size;
    if (old === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', old);
  }
  /** Show the supported clear action for a committed value. */
  @property({ type: Boolean }) clearable = false;
  /** Enable an editable filter. If loading fails, the compact control stays usable and offers a retry. */
  @property({ type: Boolean, reflect: true }) searchable = false;
  /**
   * Shows the open listbox in the browser top layer wherever the native Popover API exists, so it
   * paints above every page layer whatever the stacking contexts around it, including inside a
   * native modal dialog. Use it inside a fixed or sticky header, toolbar or rail with its own
   * `z-index` that a sibling surface stacked higher would otherwise cover. While set, the listbox
   * is placed with the `fixed` strategy whatever `positioning-strategy` resolves to; no DOM node
   * moves, so anchoring, RTL placement, focus and Escape are unchanged. It leaves the top layer
   * once the listbox settles closed. Stacking contexts are deliberately not detected
   * automatically. Without native Popover API support the listbox keeps its ordinary
   * `var(--lr-overlay-stack-index, var(--lr-layer-dropdown))` stacking. Same contract as
   * `<lr-select>`'s `top-layer`. Changes apply live while open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Explicit popup strategy; omission inherits --lr-positioning-strategy. An unsupported attribute
   * value reads back as unset. */
  @property({ attribute: 'positioning-strategy', converter: positioningStrategyConverter }) positioningStrategy?: PlaceStrategy;
  /** Native autocomplete guidance for the optional filter input. */
  @property({ useDefault: true }) autocomplete = 'off';
  /** Native input keyboard hint for the optional filter. */
  @property({ attribute: 'inputmode' }) override inputMode = '';
  /** Native enter-key hint for the optional filter. */
  @property({ attribute: 'enterkeyhint' }) override enterKeyHint = '';
  /** Native spellchecking for the optional filter. */
  @property({ converter: pickerSpellcheckConverter, useDefault: true }) override spellcheck = false;
  /** Native capitalization guidance for the optional filter. */
  @property() override autocapitalize = '';
  private autocorrectValue = true;
  /** Native autocorrection guidance for the optional filter; HTML accepts on/off. Reads are
   * boolean. Writes accept Web Awesome's boolean IDL and Shoelace's string vocabulary:
   * `'off'`/`'false'` (ASCII case-insensitive) normalize to false, every other string and `null`
   * to true.
   * @default true */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean { return this.autocorrectValue; }
  override set autocorrect(next: boolean | string) {
    const previous = this.autocorrectValue;
    this.autocorrectValue = normalizeAutocorrect(next);
    this.requestUpdate('autocorrect', previous);
    // Attribute presence decides whether the filter carries an authored hint, so removing an `on`
    // attribute (which parses back to the same `true`) must still re-render.
    if (previous === this.autocorrectValue) this.requestUpdate();
  }

  protected abstract get entries(): readonly SelectionCatalogEntry[];
  protected abstract get pickerLabel(): string;
  protected abstract resolveRows(): readonly SelectionCatalogRow[];
  /** Whether a committed value absent from `entries` is valid and retained without a catalog error. */
  protected get allowsUnknownValue(): boolean { return false; }
  /** Cache key for resolved catalog rows; subclasses override when presentation props reshape labels. */
  protected get rowCacheKey(): string { return this.effectiveLocale; }
  protected abstract resolveSingleRow(entry: SelectionCatalogEntry): SelectionCatalogRow | undefined;
  protected normalizeValue(value: unknown): string { return normalizeSelectionValue(value); }
  protected renderAdornment(_row: SelectionCatalogRow): TemplateResult | typeof nothing { return nothing; }
  /** The option's visible label and secondary line. */
  protected optionDisplay(row: SelectionCatalogRow): { label: string; sub: string } {
    const parts = [row.code, row.symbol].filter((text): text is string => Boolean(text) && text !== row.label);
    // A single part needs no list pattern; most catalogs only ever have the code.
    return {
      label: row.label,
      sub: parts.length <= 1 ? parts[0] ?? '' : getListFormat(this.effectiveLocale, { type: 'unit', style: 'short' }).format(parts),
    };
  }
  private renderStart(row: SelectionCatalogRow): TemplateResult | typeof nothing {
    const content = this.renderAdornment(row);
    return content === nothing ? nothing : html`<span slot="start">${content}</span>`;
  }

  /** Committed catalog identifier. Programmatic writes are silent. */
  override get value(): string { return super.value; }
  override set value(next: string) {
    super.value = this.normalizeValue(next);
    markVetoGuardWrite(this.changeGuard);
  }
  /** Normalized reset default; null removes the value attribute without restoring stale content. */
  override get defaultValue(): string { return super.defaultValue; }
  override set defaultValue(next: string | null) { super.defaultValue = next === null ? null : this.normalizeValue(next); }
  /** Native filter input, or null in compact mode. Dispatch native input after direct value edits to refilter. */
  get input(): HTMLInputElement | null { return this.searchable ? this.combobox?.input ?? null : null; }

  private static readonly emptyRows: readonly SelectionCatalogRow[] = Object.freeze([]);
  private static readonly nonPresentationProps = new Set([
    'value', 'defaultValue', 'label', 'hint', 'errorText', 'placeholder',
    'accessibleLabel', 'required', 'disabled', 'size', 'clearable', 'topLayer', 'name', 'labelDisplay',
    'labelPlacement', 'positioningStrategy', 'autocomplete', 'inputMode', 'enterKeyHint', 'spellcheck',
    'autocapitalize', 'autocorrect', 'customError', 'searchable', 'optionsMounted',
    'projectedAnchor', 'compactValidation', 'form', 'controlDefinition', 'changeVeto', 'comboboxState', 'connected', 'adopted',
  ]);
  private readonly resolvedRows = new WeakMap<readonly SelectionCatalogEntry[], Map<string, readonly SelectionCatalogRow[]>>();
  private readonly resolvedSingleRows = new WeakMap<readonly SelectionCatalogEntry[], Map<string, readonly [SelectionCatalogRow]>>();
  private optionsMounted = false;
  private readonly announcements = new AnnouncementSinkController(this);
  private get inputLimitMessage(): string {
    return selectionCatalogTruncation(this.entries) ? this.localize('catalogPickerInputLimit') : '';
  }
  private rowPresentationEpoch = 0;
  /** Set while an inherited form-state change requests an argument-less update, which is not the
   *  consumer's catalog refresh and must keep the resolved rows. */
  private formStateUpdate = false;
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    const name = args[0];
    const refresh = name === undefined && !this.formStateUpdate;
    if (refresh && this.hasUpdated) {
      this.resolvedRows.delete(this.entries);
      this.resolvedSingleRows.delete(this.entries);
    }
    if (refresh || (name !== undefined && !LyraCatalogPickerBase.nonPresentationProps.has(String(name)))) {
      this.rowPresentationEpoch = (this.rowPresentationEpoch ?? 0) + 1;
    }
    super.requestUpdate(...args);
  }
  private withFormStateUpdate(change: () => void): void {
    const previous = this.formStateUpdate;
    this.formStateUpdate = true;
    try { change(); } finally { this.formStateUpdate = previous; }
  }
  override formDisabledCallback(disabled: boolean): void {
    this.withFormStateUpdate(() => super.formDisabledCallback(disabled));
  }
  protected override interactionChanged(): void {
    this.withFormStateUpdate(() => super.interactionChanged());
  }
  private requestInternalUpdate(reason: string): void {
    // Pass a sentinel oldValue distinct from `undefined` so Lit schedules an update while keeping
    // the property name non-undefined (avoiding a full catalog-resolution cache flush).
    this.requestUpdate(reason, null);
  }
  private readonly mountOptions = (): void => {
    if (this.optionsMounted) return;
    this.optionsMounted = true;
    this.requestUpdate('optionsMounted', false);
  };
  private readonly onControlShow = (event: Event): void => {
    const child = this.control;
    if (!child || event.target !== child) return;
    this.mountOptions();
    if (this.positioningStrategy === undefined && this.ownerDocument) {
      const resolved = resolveEffectivePositioningStrategy(this, undefined, 'absolute');
      if (child.positioningStrategy !== resolved || (this.inheritedStrategy !== undefined && this.inheritedStrategy !== resolved)) {
        this.inheritedStrategy = resolved;
        this.strategyForwarded = true;
        if (child.positioningStrategy !== resolved) child.positioningStrategy = resolved;
      }
    }
  };
  protected readonly slots = new SlotPresenceController(this, { observeLightDom: true });
  private labelLease?: ResolvedAriaRelationshipLease;
  private descriptionLease?: ResolvedAriaRelationshipLease;
  private validationChild?: PickerControl;
  private validationDocument?: Document;
  private projectedAnchor?: HTMLElement;
  private projectionToken = 0;
  private restoreFocus = false;
  private replacingControl?: PickerControl;
  private focusReplacement?: PickerControl;
  private readonly validationController: ReactiveController = { hostUpdated: () => this.projectValidation() };

  private get customElementsRegistry(): CustomElementRegistry | undefined {
    const doc = this.ownerDocument;
    if (doc) return doc.defaultView?.customElements;
    return globalThis.customElements;
  }

  /** The rendered control once it has upgraded. A lean registration can render it before its
   *  definition loads; that element has none of the control API, so it counts as absent until
   *  `awaitControlDefinition()` sees it upgrade. */
  protected get control(): PickerControl | undefined {
    const control = this.renderRoot?.querySelector<PickerControl>(`${tag('select')},${tag('combobox')}`);
    return control?.matches(':defined') ? control : undefined;
  }
  private pendingControlDefinition?: { doc: Document; name: string };
  private awaitControlDefinition(): void {
    const doc = this.ownerDocument;
    const registry = this.customElementsRegistry;
    const name = this.renderRoot?.querySelector(`${tag('select')},${tag('combobox')}`)?.localName;
    if (!this.isConnected || !doc || !name || !registry) return;
    if (this.pendingControlDefinition?.doc === doc && this.pendingControlDefinition.name === name) return;
    if (registry.get(name) !== undefined) return;
    const pending = { doc, name };
    this.pendingControlDefinition = pending;
    void registry.whenDefined(name).then(() => {
      if (this.pendingControlDefinition === pending) this.pendingControlDefinition = undefined;
      if (this.ownerDocument !== doc || !this.isConnected) return;
      if (this.customElementsRegistry?.get(name) === undefined) return;
      const current = this.renderRoot?.querySelector(`${tag('select')},${tag('combobox')}`);
      if (!current || current.localName !== name || !current.matches(':defined')) return;
      this.requestInternalUpdate('controlDefinition');
    });
  }
  private get combobox(): LyraCombobox<false> | undefined {
    return this.renderRoot?.querySelector<LyraCombobox<false>>(tag('combobox')) ?? undefined;
  }
  private get rows(): readonly SelectionCatalogRow[] {
    const entries = this.entries;
    const key = this.rowCacheKey;
    let byKey = this.resolvedRows.get(entries);
    if (!byKey) this.resolvedRows.set(entries, (byKey = new Map()));
    let rows = byKey.get(key);
    if (!rows) byKey.set(key, (rows = this.resolveRows()));
    return rows;
  }
  private resolveCurrentOptionRows(code: string): readonly SelectionCatalogRow[] {
    const entries = this.entries;
    const key = this.rowCacheKey;
    const cacheKey = `${key}\u0000${code}`;
    let byKey = this.resolvedSingleRows.get(entries);
    const cached = byKey?.get(cacheKey);
    if (cached) return cached;
    const full = this.resolvedRows.get(entries)?.get(key);
    let row: SelectionCatalogRow | undefined;
    if (full) {
      row = full.find((candidate) => candidate.code === code);
    } else {
      const entry = entries.find((candidate) => candidate.code === code);
      if (entry) row = this.resolveSingleRow(entry);
    }
    if (!row) return LyraCatalogPickerBase.emptyRows;
    if (!byKey) this.resolvedSingleRows.set(entries, (byKey = new Map()));
    const single = Object.freeze([row]) as readonly [SelectionCatalogRow];
    byKey.set(cacheKey, single);
    return single;
  }

  constructor() {
    super();
    this.addEventListener('invalid', () => this.projectValidation());
  }

  protected override updateValidity(): void {
    if (!this.internals) return;
    if (isBarredFromValidation(this, this.internals)) this[SET_ANCHORED_VALIDITY]({});
    else {
      const match = this.value ? this.entries.find((row) => row.code === this.value) : undefined;
      if (this.value && (match ? match.disabled : !this.allowsUnknownValue)) {
        this[SET_ANCHORED_VALIDITY]({ customError: true }, () => this.localize('notInCatalog'));
      } else if (this.required && !this.value) {
        this[SET_ANCHORED_VALIDITY]({ valueMissing: true }, () => this.localize('fieldRequired'));
      } else {
        this[SET_ANCHORED_VALIDITY]({});
      }
    }
  }
  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null { return resolveValidityAnchor(this.control) ?? null; }
  /** Focus the visible trigger or optional filter when enabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.control?.focus(options);
  }
  /** Blur the visible control. */
  override blur(): void { this.control?.blur(); }
  /** Activate the visible trigger or optional filter when enabled. */
  override click(): void { if (!isLiveDisabled(this)) this.control?.click(); }

  // A listener that answers `lr-change-request` by writing `value` finishes before the visible
  // control commits; the guard records that it wrote at all.
  private readonly changeGuard = new VetoWriteGuard();
  /** Re-issues the visible control's selection proposal as this picker's own request. */
  private readonly onControlRequest = (event: Event): void => {
    const child = this.control;
    if (!child || event.target !== child) return;
    event.stopPropagation();
    const raw = (event as CustomEvent<{ value: unknown }>).detail.value;
    const next = raw === null ? '' : raw;
    // An unavailable proposal is not offered to listeners; the control treats it as a veto, so it
    // never commits, closes or announces anything.
    if (!this.acceptsProposal(next)) {
      event.preventDefault();
      return;
    }
    if (next === this.value) return;
    let accepted = false;
    requestThenCommit({
      requestDetail: { value: next, previousValue: this.value },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-change-request', detail, init),
      guard: this.changeGuard,
      // The visible control applies the write and its `lr-change` then commits it here. A listener
      // that disabled this picker or withdrew the entry withdrew the proposal; the control itself
      // refuses one whose listener detached or adopted it.
      commit: () => { accepted = this.acceptsProposal(next); },
    });
    if (accepted) return;
    event.preventDefault();
    this.requestInternalUpdate('changeVeto');
  };
  private readonly onControlEvent = (event: Event): void => {
    const child = this.control;
    if (!child || event.target !== child) return;
    event.stopPropagation();
    if (event.type !== 'lr-change') return;
    const raw = (event as CustomEvent<{ value: string | null }>).detail.value;
    const next = raw === null ? '' : raw;
    // The control can close before its `lr-change`; an `lr-hide` listener may withdraw the choice too.
    if (!this.acceptsProposal(next) || !this.isConnected) {
      this.rejectedControlCommit = true;
      queueMicrotask(() => { this.rejectedControlCommit = false; });
      this.syncChildValue(child);
      return;
    }
    if (next === this.value) return;
    const previousValue = this.value;
    this.value = next;
    const detail = { value: this.value, previousValue };
    emitValueEvents(this, 'input', detail, captured => this.emit('lr-input', captured));
    emitValueEvents(this, 'change', detail, captured => this.emit('lr-change', captured));
  };
  private readonly onControlFocus = (event: FocusEvent): void => {
    if (event.target !== this.control) return;
    if (event.type === 'focus') this.mountOptions();
    event.stopPropagation();
    if (!this.replacingControl) relayNativeEvent(this, event);
  };
  private readonly onControlFocusOut = (event: FocusEvent): void => {
    if (event.target === this.replacingControl) event.stopPropagation();
  };
  private readonly onControlKeyDown = (event: KeyboardEvent): void => {
    if (!isLiveDisabled(this) && this.searchable && event.target === this.control &&
        event.composedPath()[0] === this.input) submitOnEnter(this, event);
  };
  /** Set while the visible control finishes a commit this picker rejected (one microtask). */
  private rejectedControlCommit = false;
  /** The visible control announces `lr-activate`/`lr-clear` after its own commit; a commit this
   *  picker rejected and restored announces nothing. */
  private readonly onControlOutcome = (event: Event): void => {
    if (this.rejectedControlCommit && event.target === this.control) event.stopPropagation();
  };
  /** Whether this picker can take `next` right now: enabled, and either a clear or an available entry. */
  private acceptsProposal(next: unknown): next is string {
    return !isLiveDisabled(this) && typeof next === 'string' &&
      (!next || this.entries.some((row) => row.code === next && !row.disabled));
  }
  private syncChildValue(child: PickerControl): void {
    child.value = 'inputValue' in child ? this.value || null : this.value;
  }
  private clearTransientState(): void {
    const child = this.control;
    if (!child) return;
    child.open = false;
    child.formResetCallback();
    this.syncChildValue(child);
  }
  private projectValidation(): void {
    const child = this.validationChild;
    if (!child || !this.isConnected || child !== this.control || this.validationDocument !== this.ownerDocument) return;
    const invalid = this.errorText || this.slots.has('error') || hasCustomState(this.internals, 'user-invalid');
    resolveValidityAnchor(child)?.setAttribute('aria-invalid', invalid ? 'true' : 'false');
  }
  private syncRelationships(): void {
    const anchor = this[VALIDITY_ANCHOR]();
    if (this.descriptionLease) this.descriptionLease.update(anchor);
    else this.descriptionLease = acquireResolvedAriaRelationship(this, anchor, 'aria-describedby');
    if (hostAriaLabel(this) !== null) { this.labelLease?.release(); this.labelLease = undefined; }
    else if (this.labelLease) this.labelLease.update(anchor);
    else this.labelLease = acquireResolvedAriaRelationship(this, anchor, 'aria-labelledby');
    // Named: an argument-less request is the consumer's catalog refresh, which re-resolves every row.
    if (anchor && this.projectedAnchor !== anchor) { this.projectedAnchor = anchor; this.requestUpdate('projectedAnchor'); }
  }
  /** Whether a strategy has been forwarded to the control, so a cleared explicit one is replaced. */
  private strategyForwarded = false;
  /** Inherited strategy resolved when an explicit strategy is cleared or an unset combobox opens. */
  private inheritedStrategy?: PlaceStrategy;
  /** The filter control loads on first use, so a plain picker never ships the combobox. */
  private get comboboxDefined(): boolean { return this.customElementsRegistry?.get(tag('combobox')) !== undefined; }
  private comboboxLoad?: Promise<void>;
  private comboboxFailed = false;
  private usingCombobox = false;
  private loadCombobox = (): Promise<unknown> => import('./combobox/combobox-catalog.js');

  private readonly retrySearch = (): void => {
    if (isLiveDisabled(this)) return;
    this.focus();
    this.comboboxFailed = false;
    this.requestInternalUpdate('comboboxState');
  };
  /** `updateComplete` also waits for the lazily loaded filter control to take over. */
  protected override async getUpdateComplete(): Promise<boolean> {
    await super.getUpdateComplete();
    const load = this.comboboxLoad;
    if (!load) return super.getUpdateComplete();
    await load;
    return this.getUpdateComplete();
  }
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('positioningStrategy')) {
      if (this.positioningStrategy !== undefined) {
        this.strategyForwarded = true;
        this.inheritedStrategy = undefined;
      } else if (this.strategyForwarded) {
        this.inheritedStrategy = this.ownerDocument
          ? resolveEffectivePositioningStrategy(this, undefined, 'absolute')
          : 'absolute';
      }
    }
    if (!this.searchable) this.comboboxFailed = false;
    if (this.isConnected && this.searchable && !this.comboboxDefined && !this.comboboxLoad && !this.comboboxFailed) {
      // A load that settles without defining the filter control fails closed exactly like a
      // rejected one; retrying it on the next update would loop without end.
      const settle = (caughtError?: unknown): void => {
        this.comboboxLoad = undefined;
        if (!this.isConnected || !this.searchable) return;
        this.comboboxFailed = !this.comboboxDefined;
        this.requestInternalUpdate('comboboxState');
        if (!this.comboboxFailed) return;
        this.announcements.announcePolite(this.localize('catalogPickerSearchLoadFailed'));
        const error = caughtError !== undefined
          ? caughtError
          : new Error('Filter control did not register');
        this.emit('lr-load-error', { error });
      };
      this.comboboxLoad = this.loadCombobox().then(() => settle(), (error: unknown) => settle(error));
    }
    const child = this.control;
    const combobox = this.searchable && this.comboboxDefined;
    if (combobox !== this.usingCombobox) {
      if (child) {
        this.replacingControl = child;
        this.restoreFocus = shadowFocusTarget(this) === child || this.focusReplacement === child;
        this.focusReplacement = undefined;
        this.clearTransientState();
      }
      if (this.positioningStrategy === undefined) {
        this.strategyForwarded = false;
        this.inheritedStrategy = undefined;
      }
    }
    this.usingCombobox = combobox;
  }
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const loss = selectionCatalogTruncation(this.entries);
    this.announcements.transition('input-limit', loss ? `${loss.source}:${loss.retained}:${loss.omitted}` : '', this.inputLimitMessage, 'polite');
    const child = this.control;
    if (this.restoreFocus) this.focusReplacement = child;
    this.restoreFocus = false;
    this.replacingControl = undefined;
    if (this.validationChild !== child || this.validationDocument !== this.ownerDocument) {
      this.validationChild?.removeController(this.validationController);
      this.validationChild = child;
      this.validationDocument = this.ownerDocument;
      child?.addController(this.validationController);
    }
    this.projectValidation();
    const token = ++this.projectionToken;
    const document = this.ownerDocument;
    if (!child) {
      this.awaitControlDefinition();
      return;
    }
    this.pendingControlDefinition = undefined;
    void child.updateComplete.then(() => {
      if (token !== this.projectionToken || !this.isConnected || this.ownerDocument !== document || child !== this.control) return;
      this.syncRelationships();
      if (this.focusReplacement === child) {
        this.focusReplacement = undefined;
        const active = deepActiveElementIn(document);
        if (!isLiveDisabled(this) && (!active || active === document.body || active === this || active === child)) {
          child.focus({ preventScroll: true });
          void child.hide();
        }
      }
    });
  }
  override connectedCallback(): void { super.connectedCallback(); this.requestInternalUpdate('connected'); }
  override adoptedCallback(): void {
    super.adoptedCallback();
    this.pendingControlDefinition = undefined;
    this.announcements.adopted();
    this.requestInternalUpdate('adopted');
  }
  override formResetCallback(): void { super.formResetCallback(); this.clearTransientState(); this.projectValidation(); }
  override formStateRestoreCallback(state: FormSubmissionValue, reason: 'autocomplete' | 'restore'): void {
    super.formStateRestoreCallback(state, reason);
    this.clearTransientState();
    this.projectValidation();
  }
  override disconnectedCallback(): void {
    ++this.projectionToken;
    this.pendingControlDefinition = undefined;
    this.clearTransientState();
    this.restoreFocus = false;
    this.focusReplacement = undefined;
    this.replacingControl = undefined;
    this.validationChild?.removeController(this.validationController);
    this.validationChild = undefined;
    this.validationDocument = undefined;
    this.projectedAnchor = undefined;
    this.labelLease?.release(); this.labelLease = undefined;
    this.descriptionLease?.release(); this.descriptionLease = undefined;
    super.disconnectedCallback();
  }
  override render(): TemplateResult {
    const controlTag = unsafeStatic(tag(this.usingCombobox ? 'combobox' : 'select'));
    const optionTag = unsafeStatic(tag('option'));
    const normalizedLabel = normalizeLabel(this.label);
    const hasLabel = Boolean(normalizedLabel) || this.slots.has('label');
    // Unmounted pickers resolve at most the single selected entry instead of the entire catalog.
    let optionRows = this.optionsMounted
      ? this.rows
      : this.value
        ? this.resolveCurrentOptionRows(this.value)
        : LyraCatalogPickerBase.emptyRows;
    let current = this.optionsMounted
      ? (this.value ? optionRows.find((row) => row.code === this.value) : undefined)
      : optionRows[0];
    if (this.allowsUnknownValue && this.value && !current) {
      const synthetic = this.resolveSingleRow(Object.freeze({ code: this.value }));
      if (synthetic) {
        current = synthetic;
        optionRows = Object.freeze([...optionRows, synthetic]);
      }
    }
    const exportParts = [
      'form-control,form-control-label',
      this.usingCombobox ? 'combobox:select-trigger,combobox-input:select-display-input' : 'trigger:select-trigger,display-input:select-display-input',
      'listbox:select-listbox,option:select-option,option-overflow:select-option-overflow,option-sub:select-option-sub,group-label:select-group-label,clear-button:select-clear-button,flag,hint,error',
    ].join(',');
    const effectiveStrategy = this.positioningStrategy ?? this.inheritedStrategy;
    // The select keeps its end adornments out of the accessibility tree, so the compact trigger
    // names the unavailable note as a description; the filter input already exposes it.
    const unavailable = Boolean(current?.disabled);
    return html`<${controlTag}
      exportparts=${exportParts}
      .positioningStrategy=${effectiveStrategy ?? noChange}
      .locale=${this.renderMessageLocale}
      .strings=${this.strings} .customError=${this.validity.valid ? null : this.validationMessage}
      .value=${this.usingCombobox ? this.value || null : this.value}
      .label=${this.slots.has('label') ? '' : normalizedLabel ?? ''} .labelDisplay=${this.labelDisplay} .labelPlacement=${this.labelPlacement}
      .hint=${this.slots.has('hint') ? '' : this.hint} .errorText=${this.slots.has('error') ? '' : this.errorText}
      .placeholder=${this.placeholder ?? this.localize('select')}
      aria-label=${hostAriaLabel(this) ?? (hasLabel ? nothing : this.pickerLabel)}
      aria-describedby=${unavailable && !this.usingCombobox ? 'unavailable' : nothing}
      .required=${this.required} .disabled=${this.effectiveDisabled} .size=${this.size}
      .clearable=${this.clearable} .topLayer=${this.topLayer}
      .maxRender=${Math.min((this.optionsMounted ? optionRows.length : this.entries.length) || 1, MAX_RENDERED_OPTION_ROWS)}
      .autocomplete=${this.usingCombobox ? this.autocomplete : noChange}
      .inputMode=${this.usingCombobox ? this.inputMode : noChange} .enterKeyHint=${this.usingCombobox ? this.enterKeyHint : noChange}
      .spellcheck=${this.usingCombobox ? this.spellcheck : noChange}
      .autocapitalize=${this.usingCombobox ? this.autocapitalize : noChange} .autocorrect=${this.usingCombobox ? this.autocorrect : noChange}
      autocorrect=${this.usingCombobox && this.hasAttribute('autocorrect') ? (this.autocorrect ? 'on' : 'off') : nothing}
      @input=${this.onControlEvent} @lr-input=${this.onControlEvent} @lr-filter=${this.onControlEvent}
      @change=${this.onControlEvent} @lr-change=${this.onControlEvent} @lr-change-request=${this.onControlRequest}
      @focus=${this.onControlFocus} @blur=${this.onControlFocus} @focusout=${this.onControlFocusOut}
      @keydown=${this.onControlKeyDown} @lr-show=${this.onControlShow}
      @lr-activate=${this.onControlOutcome} @lr-clear=${this.onControlOutcome}
    >${guard([optionRows, this.rowCacheKey, this.rowPresentationEpoch], () => optionRows.map((row) => {
      const { label, sub } = this.optionDisplay(row);
      return html`<${optionTag} .value=${row.code} .label=${label} .sub=${sub}
        .searchText=${row.searchText} .group=${row.group ?? ''} .disabled=${Boolean(row.disabled)}>
        ${this.renderStart(row)}${label}</${optionTag}>`;
    }))}
      ${this.slots.has('start') ? html`<slot name="start" slot="start"></slot>` : nothing}
      ${this.slots.has('end') ? html`<slot name="end" slot="end"></slot>` : nothing}
      ${current ? this.renderStart(current) : nothing}
      ${unavailable ? html`<span id="unavailable" slot="end">${this.localize('notInCatalog')}</span>` : nothing}
      ${this.slots.has('label') ? html`<slot name="label" slot="label"></slot>` : nothing}
      ${this.slots.has('hint') ? html`<slot name="hint" slot="hint"></slot>` : nothing}
      ${this.slots.has('error') ? html`<slot name="error" slot="error"></slot>` : nothing}
    </${controlTag}>
    ${this.searchable && this.comboboxFailed && !this.usingCombobox
      ? html`<div class="search-failure">
          <p part="search-error">${this.localize('catalogPickerSearchLoadFailed')}</p>
          <button part="search-retry" type="button" ?disabled=${this.effectiveDisabled} @click=${this.retrySearch}>
            ${this.localize('retry')}
          </button>
        </div>`
      : nothing}
    ${this.inputLimitMessage ? html`<p part="limit">${this.inputLimitMessage}</p>` : nothing}`;
  }
}
