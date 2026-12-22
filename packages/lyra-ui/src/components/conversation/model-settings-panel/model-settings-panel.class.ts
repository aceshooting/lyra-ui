export type {} from '../model-select/model-select.class.js';
export type {} from '../../forms/slider/slider.class.js';
import { requiredSizeConverter, type LyraSize } from '../../../internal/variants.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { syncInputLimit } from '../../../internal/input-limit-announcement.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { normalizeCatalog } from '../../../internal/catalog-picker.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { clampSteppedValue } from '../../../internal/step-value.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { styles } from './model-settings-panel.styles.js';
import type { LyraCatalog, LyraModelCatalogEntry } from '../model-select/model-select.class.js';
import { CATALOG_PICKER_CHILD_EVENTS, containShadowChildEvents } from '../../../internal/child-event-containment.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_selectModel, LYRA_DEFAULT_temperature } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_catalogPickerInputLimit, LYRA_DEFAULT_model, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type ModelSettingsPanelLayout = 'vertical' | 'compact';

const MODEL_SETTINGS_PANEL_LAYOUT = literalSetConverter<ModelSettingsPanelLayout>(
  ['vertical', 'compact'],
  'vertical',
);

/** The full current settings shape, re-emitted on every `lr-change`
 *  regardless of which child control actually triggered it. */
export interface ModelSettingsChangeDetail {
  model: string;
  inCatalog: boolean;
  temperature: number;
}

export interface LyraModelSettingsPanelEventMap {
  'lr-change': CustomEvent<ModelSettingsChangeDetail>;
}

const DEFAULT_TEMPERATURE_MIN = 0;
const DEFAULT_TEMPERATURE_MAX = 2;
const DEFAULT_TEMPERATURE_STEP = 0.1;
// Midpoint of the default [0, 2] range -- a reasonable provider-agnostic
// starting point. Reassign `temperature` yourself if your provider's own
// default differs (OpenAI and Anthropic both default to 1, which this matches).
const DEFAULT_TEMPERATURE = 1;

/**
 * `<lr-model-settings-panel>` — a fixed composition of `<lr-model-select>`
 * and `<lr-slider>` into one agent-configuration card: pick a provider's
 * model, then tune its sampling temperature. Not a generic layout shell (no
 * slots) — it exists so a consumer doesn't have to re-wire the same two
 * child `lr-change` events into one combined settings object by hand every
 * time this pairing comes up.
 *
 * Every prop here is a plain pass-through to (or mirror of) the matching
 * child control's own prop of the same/similar name; see the child
 * components themselves for the exact semantics of `catalog`/`allowCustom`
 * and `temperatureMin`/`temperatureMax`/`temperatureStep`.
 * The panel owns the localized field labels and placeholder. Use the standalone controls for custom field labels or validation text.
 * Array-valued catalogs are clone-owned, bounded readonly snapshots. Create and reassign a new
 * catalog array after changing its rows.
 *
 * The panel's own `temperature` readout mirrors the slider's *live* value —
 * updated on every `lr-input` (drag/key-repeat), not just the committed
 * `lr-change` — and is re-clamped into `[temperatureMin, temperatureMax]`
 * (snapped to `temperatureStep`) whenever those three properties change, so
 * it can never drift from what the nested `lr-slider` itself shows.
 * The visible temperature readout uses the effective locale and switches to bounded scientific
 * notation when a full decimal expansion would disturb the layout. The slider retains the exact
 * finite value through `aria-valuenow`.
 * Native `focus` and `blur` relayed by the nested model selector or slider remain local to that
 * child; this panel exposes only its declared consolidated `lr-change` event.
 *
 * @customElement lr-model-settings-panel
 * @event lr-change - Either child control changed. `detail: { model: string; inCatalog: boolean; temperature: number }` — always the full current settings, not just whatever changed.
 * @cssprop [--lr-model-settings-panel-radius=var(--lr-radius)] - Corner radius of the base surface.
 * @cssprop [--lr-model-settings-panel-bg=var(--lr-color-surface)] - Background color of the base surface.
 * @cssprop [--lr-model-settings-panel-border-color=var(--lr-color-border-subtle)] - Border color of the base surface.
 * @cssprop [--lr-model-settings-panel-padding=var(--lr-space-l)] - Inner padding of the base surface (`var(--lr-space-m)` in `layout="compact"`).
 * @csspart base - The outermost wrapping container.
 * @csspart limit - Catalog loss at this wrapper's input boundary.
 * @csspart model-row - The row wrapping the internal `lr-model-select`.
 * @csspart model-select - The internal model selector.
 * @csspart model-label - The model selector's visible label.
 * @csspart temperature-row - The row wrapping the temperature label/slider/value.
 * @csspart temperature-label - The visible "Temperature" caption.
 * @csspart temperature-value - The visible current temperature readout.
 * @cssprop [--lr-model-settings-panel-max-inline-size=var(--lr-size-28rem)] - The card's own width
 *   ceiling. Set a length to retune it or `none` for a full-width card. `layout="compact"` uncaps
 *   the card by default, and reads the same name, so a length still narrows a compact card.
 * @status stable
 * @since 4.0.0
 */
export class LyraModelSettingsPanel extends LyraElement<LyraModelSettingsPanelEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    catalogPickerInputLimit: LYRA_DEFAULT_catalogPickerInputLimit,
    model: LYRA_DEFAULT_model,
    selectModel: LYRA_DEFAULT_selectModel,
    temperature: LYRA_DEFAULT_temperature,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['catalog']);

  static override styles = [LyraElement.styles, styles];

  /** The embedded model picker's value request and popup lifecycle stay inside this panel, which
   *  reports the combined settings through its own `lr-change`. */
  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, CATALOG_PICKER_CHILD_EVENTS);
    return root;
  }

  /** Locks the model and temperature controls while leaving their values readable. */
  @property({ type: Boolean, reflect: true }) readonly = false;
  private _size: LyraSize = 'm';

  /** Shared size of the model picker and temperature slider.
   *  @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize {
    return this._size;
  }
  set size(next: LyraSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    const previous = this._size;
    if (previous === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', previous);
  }

  constructor() {
    super();
    this.requestUpdate('size', undefined);
  }

  /** Informational provider badge, passed straight through to the internal `lr-model-select`. */
  @property() provider = '';
  /** The clone-owned model list, normalized to unique nonempty first-wins ids by the internal
   *  `lr-model-select` and by this panel's `inCatalog` event computation. Reassign a new array
   *  after changes. */
  @property({ attribute: false }) catalog?: LyraCatalog<LyraModelCatalogEntry>;
  /** The current model id. */
  @property() model = '';
  /** Let the model control accept a value outside `catalog`; passed straight through. */
  @property({ type: Boolean, attribute: 'allow-custom' }) allowCustom = false;
  /** The current sampling temperature. */
  @property({ converter: blankNumberConverter(DEFAULT_TEMPERATURE), useDefault: true }) temperature = DEFAULT_TEMPERATURE;
  /** Lowest selectable temperature on the slider (default `0`). */
  @property({ attribute: 'temperature-min', converter: blankNumberConverter(DEFAULT_TEMPERATURE_MIN), useDefault: true }) temperatureMin = DEFAULT_TEMPERATURE_MIN;
  /** Highest selectable temperature on the slider (default `2`); an empty attribute uses the default. */
  @property({ attribute: 'temperature-max', converter: blankNumberConverter(DEFAULT_TEMPERATURE_MAX), useDefault: true }) temperatureMax = DEFAULT_TEMPERATURE_MAX;
  /** Slider increment for the temperature (default `0.1`). */
  @property({ attribute: 'temperature-step', converter: blankNumberConverter(DEFAULT_TEMPERATURE_STEP), useDefault: true }) temperatureStep = DEFAULT_TEMPERATURE_STEP;
  private _layout: ModelSettingsPanelLayout = 'vertical';

  /** `vertical` stacks full-width rows with visible labels; `compact` runs
   *  the same two rows side by side with a smaller temperature caption, for
   *  toolbars/sidebars where the vertical layout's height doesn't fit. */
  @property({ reflect: true, converter: MODEL_SETTINGS_PANEL_LAYOUT })
  get layout(): ModelSettingsPanelLayout {
    return this._layout;
  }
  set layout(next: ModelSettingsPanelLayout) {
    const normalized = MODEL_SETTINGS_PANEL_LAYOUT.normalizeReflected(this, 'layout', next);
    const old = this._layout;
    if (old === normalized) return;
    this._layout = normalized;
    this.requestUpdate('layout', old);
  }
  /** Disables the panel as a unit by forwarding to both the internal
   *  `lr-model-select` and `lr-slider` — a wrapping `<fieldset disabled>`
   *  alone would not reach either, since a form-associated control's own
   *  `disabled` IDL property/attribute is never mutated by fieldset cascading. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Whether `model` is present in `catalog` — recomputed fresh from
   *  scratch (like `lr-model-select`'s own `effectiveEntries`) rather than
   *  cached from the last child event, so it's still correct when
   *  `model` was assigned directly instead of via the child's own
   *  `lr-change`. */
  private get inCatalog(): boolean {
    return normalizeCatalog<LyraModelCatalogEntry>(this.catalog).some((entry) => entry.id === this.model);
  }

  private get temperatureDomain(): { min: number; max: number; lo: number; hi: number; step: number } {
    const min = finiteNumber(this.temperatureMin, DEFAULT_TEMPERATURE_MIN);
    const max = finiteNumber(this.temperatureMax, DEFAULT_TEMPERATURE_MAX);
    return {
      min,
      max,
      lo: Math.min(min, max),
      hi: Math.max(min, max),
      step: finiteRange(this.temperatureStep, 0, 0),
    };
  }

  /** Clamps `raw` into `[temperatureMin, temperatureMax]`, snapped to
   *  `temperatureStep`'s grid anchored at the low end, matching the nested
   *  slider's shared numeric semantics. */
  private clampTemperature(raw: number): number {
    const { lo, hi, step } = this.temperatureDomain;
    const temperature = finiteNumber(raw, lo);
    return clampSteppedValue(temperature, lo, hi, step);
  }

  private readonly formatTemperature = (value: number): string => {
    const normalized = value === 0 ? 0 : value;
    const expanded = getNumberFormat(this.effectiveLocale, { maximumFractionDigits: 20 }).format(normalized);
    if (expanded.length <= 24) return expanded;
    return getNumberFormat(this.effectiveLocale, {
      notation: 'scientific',
      maximumSignificantDigits: 6,
    }).format(normalized);
  };

  private emitChange(): void {
    this.emit('lr-change', {
      model: this.model,
      inCatalog: this.inCatalog,
      temperature: this.temperature,
    });
  }

  private onModelChange = (e: CustomEvent<{ value: string; inCatalog: boolean }>): void => {
    e.stopPropagation();
    if (this.disabled || this.readonly) return;
    this.model = e.detail.value;
    this.emitChange();
  };

  private onTemperatureChange = (e: CustomEvent<{ value: number }>): void => {
    e.stopPropagation();
    if (this.disabled || this.readonly) return;
    this.temperature = this.clampTemperature(e.detail.value);
    this.emitChange();
  };

  /** Mirrors the slider's *live* (uncommitted) value into the panel's own
   *  `temperature` readout -- display only, no `emitChange()` -- mirroring
   *  native `input` (continuous) vs. `change` (committed) semantics so the
   *  readout tracks an in-progress drag/key-repeat instead of only updating
   *  once the interaction commits. */
  private onTemperatureInput = (e: CustomEvent<{ value: number }>): void => {
    e.stopPropagation();
    if (this.disabled || this.readonly) return;
    this.temperature = this.clampTemperature(e.detail.value);
  };

  private containNativeEvent = (event: Event): void => {
    event.stopPropagation();
  };

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (
      changed.has('temperature') ||
      changed.has('temperatureMin') ||
      changed.has('temperatureMax') ||
      changed.has('temperatureStep')
    ) {
      const clamped = this.clampTemperature(this.temperature);
      if (!Object.is(clamped, this.temperature)) {
        const numericChange = clamped !== this.temperature;
        this.temperature = clamped;
        if (numericChange && this.hasUpdated) {
          this.scheduleAfterUpdate(() => this.emitChange(), 'temperature-clamp');
        }
      }
    }
  }

  private readonly inputLimitAnnouncements = new AnnouncementSinkController(this);
  private get inputLimitMessage(): string {
    return publicCollectionTruncation(this, 'catalog') ? this.localize('catalogPickerInputLimit') : '';
  }
  private syncInputLimitAnnouncement(): void {
    const loss = publicCollectionTruncation(this, 'catalog');
    syncInputLimit(this.inputLimitAnnouncements, loss, this.inputLimitMessage);
  }
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncInputLimitAnnouncement();
  }
  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncInputLimitAnnouncement();
  }
  override adoptedCallback(): void {
    super.adoptedCallback();
    this.inputLimitAnnouncements.adopted();
  }

  override render(): TemplateResult {
    const domain = this.temperatureDomain;
    const modelLabel = this.localize('model');
    const temperatureLabel = this.localize('temperature');
    return html`
      <div part="base" @input=${this.containNativeEvent} @change=${this.containNativeEvent}>
        ${this.inputLimitMessage ? html`<p part="limit">${this.inputLimitMessage}</p>` : nothing}
        <div part="model-row">
          <lr-model-select .strings=${this.strings}
            part="model-select"
            exportparts="form-control-label:model-label"
            .provider=${this.provider}
            .catalog=${this.catalog}
            .value=${live(this.model)}
            .label=${modelLabel}
            .allowCustom=${this.allowCustom}
            .disabled=${this.disabled}
            .readonly=${this.readonly}
            .size=${this.size}
            placeholder=${this.localize('selectModel')}
            @focus=${this.containNativeEvent}
            @blur=${this.containNativeEvent}
            @lr-input=${this.containNativeEvent}
            @lr-change=${this.onModelChange}
          ></lr-model-select>
        </div>
        <div part="temperature-row">
          <span part="temperature-label">${temperatureLabel}</span>
          <lr-slider .strings=${this.strings}
            aria-label=${temperatureLabel}
            .min=${domain.min}
            .max=${domain.max}
            .step=${domain.step}
            .valueAsNumber=${live(this.temperature)}
            .valueFormatter=${this.formatTemperature}
            .withValue=${false}
            .disabled=${this.disabled}
            .readonly=${this.readonly}
            .size=${this.size}
            @focus=${this.containNativeEvent}
            @blur=${this.containNativeEvent}
            @lr-input=${this.onTemperatureInput}
            @lr-change=${this.onTemperatureChange}
          ></lr-slider>
          <span part="temperature-value" aria-hidden="true">${this.formatTemperature(this.temperature)}</span>
        </div>
      </div>
    `;
  }
}


declare global {
  interface HTMLElementTagNameMap {
    'lr-model-settings-panel': LyraModelSettingsPanel;
  }
}
