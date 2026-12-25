import { frameConverter, requiredSizeConverter, type LyraFrame, type LyraSize } from '../../../internal/variants.js';
import { bdi } from '../../../internal/bidi.js';
import { normalizeLabel, resolveAccessibleName } from '../../../internal/accessible-name.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { finiteNumber, finiteRatio } from '../../../internal/numbers.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { formatChartValue, significantFractionDigits } from '../../../internal/chart-number-format.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styles } from './budget-meter.styles.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { blankNumberConverter } from '../../../internal/converters.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { nextId } from '../../../internal/a11y.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_budgetMeterExceeded, LYRA_DEFAULT_budgetMeterLabel, LYRA_DEFAULT_budgetMeterPercent, LYRA_DEFAULT_budgetMeterReached, LYRA_DEFAULT_budgetMeterUnavailable, LYRA_DEFAULT_budgetMeterValue } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_timelineItemVariantWarning } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Locale supplied to a budget quantity display formatter. */
export interface BudgetMeterFormatContext {
  readonly locale: string;
}

/** Synchronous display hook; numeric meter semantics always use the original quantities. */
export type BudgetMeterValueFormatter = (value: number, context: BudgetMeterFormatContext) => string;

type BudgetStatus = 'normal' | 'warning' | 'reached' | 'exceeded' | 'unavailable';

/** Whether two quantities differ by no more than the rounding of summed decimals. Whole numbers
 *  are exact, so one unit over a large limit still counts. */
function sameQuantity(a: number, b: number): boolean {
  if (a === b) return true;
  if (Number.isSafeInteger(a) && Number.isSafeInteger(b)) return false;
  return Math.abs(a - b) <= Math.max(a, b) * 1e-12;
}

/**
 * `<lr-budget-meter>` — a presentation-only view of a host-supplied quantity and limit. Its visual
 * fill clamps at the limit while the localized value and percentage text retain the actual
 * quantities (`125%` over budget). It does
 * not price usage, enforce limits, or take action when the budget is exceeded.
 *
 * @customElement lr-budget-meter
 * @cssprop [--lr-budget-meter-border-color] - Card border color.
 * @cssprop [--lr-budget-meter-radius] - Card and track corner radius.
 * @cssprop [--lr-budget-meter-value-color=var(--lr-color-text-quiet)] - Text color of the used-of-limit value.
 * @cssprop [--lr-budget-meter-track-bg] - Track background.
 * @cssprop [--lr-budget-meter-fill] - Fill within budget.
 * @cssprop [--lr-budget-meter-warning-color=var(--lr-color-warning)] - Fill and status color when usage reaches `warning-at` without exceeding the limit.
 * @cssprop [--lr-budget-meter-reached-color=var(--lr-color-warning)] - Fill and status color when `reached-at-limit` is set and usage is at the limit.
 * @cssprop [--lr-budget-meter-exceeded-fill] - Over-budget fill.
 * @csspart base - The component wrapper and semantic group.
 * @csspart label - The visible meter label.
 * @csspart meter - The budget meter, present for any finite nonnegative limit (including `0`).
 * @csspart track - The meter track.
 * @csspart fill - The clamped visual fill.
 * @csspart percent - The localized percentage of the limit used, unclamped above 100%.
 * @csspart value - The actual localized used and limit quantities.
 * @csspart unavailable - The unavailable state for a missing, negative, or nonfinite limit.
 * @csspart warning - The localized warning state when usage reaches `warning-at` before exceeding the limit.
 * @csspart reached - The localized state when `reached-at-limit` is set and usage is at the limit.
 * @csspart exceeded - The localized over-budget state.
 * @status stable
 * @since 22.0.0
 */
export class LyraBudgetMeter extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    budgetMeterExceeded: LYRA_DEFAULT_budgetMeterExceeded,
    budgetMeterLabel: LYRA_DEFAULT_budgetMeterLabel,
    budgetMeterPercent: LYRA_DEFAULT_budgetMeterPercent,
    budgetMeterReached: LYRA_DEFAULT_budgetMeterReached,
    budgetMeterUnavailable: LYRA_DEFAULT_budgetMeterUnavailable,
    budgetMeterValue: LYRA_DEFAULT_budgetMeterValue,
    timelineItemVariantWarning: LYRA_DEFAULT_timelineItemVariantWarning,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private _frame: LyraFrame = 'card';
  private _size: LyraSize = 'm';

  /** Outer frame. Defaults to `card`.
   *  @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  get frame(): LyraFrame {
    return this._frame;
  }
  set frame(next: LyraFrame) {
    const normalized = frameConverter.normalizeReflected(this, 'frame', next);
    if (this.hasUpdated && !this.hasAttribute('frame')) {
      this.setAttribute('frame', normalized);
    }
    const previous = this._frame;
    if (previous === normalized) return;
    this._frame = normalized;
    this.requestUpdate('frame', previous);
  }

  /** Layout density. Small sizes use compact spacing.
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
    this.requestUpdate('frame', undefined);
    this.requestUpdate('size', undefined);
  }

  static override styles = [LyraElement.styles, styles];

  /** Host-reported usage quantity, normalized to a finite nonnegative value for display. */
  @property({ converter: blankNumberConverter(0) }) used = 0;
  /** Host-reported capacity; any finite nonnegative value (including `0`) renders the meter, while
   *  a negative, missing, or nonfinite value renders the unavailable state. */
  @property({ converter: blankNumberConverter(0) }) limit = 0;
  /** Optional warning threshold ratio strictly between `0` and `1` (e.g. `0.8` for 80%). When
   *  usage reaches this ratio without exceeding `limit`, the meter enters its warning state. */
  @property({ attribute: 'warning-at', converter: blankNumberConverter(undefined) })
  warningAt?: number;
  /** Gives usage at exactly the limit its own reached state, ahead of the warning state. While set,
   *  a difference that is only decimal rounding counts as being at the limit, and `0` of a
   *  zero limit is reached. */
  @property({ type: Boolean, attribute: 'reached-at-limit' }) reachedAtLimit = false;
  /** Leaves out the visible percentage. The meter keeps it as its accessible description. */
  @property({ type: Boolean, attribute: 'without-percent' }) withoutPercent = false;
  /** Leaves out the visible used-of-limit line. The meter keeps it as its accessible value text. */
  @property({ type: Boolean, attribute: 'without-value' }) withoutValue = false;
  /** Leaves out the visible warning, reached and over-budget texts. The fill keeps its state color, the
   *  meter keeps the text in its accessible description, and an unusable limit still shows its text. */
  @property({ type: Boolean, attribute: 'without-status' }) withoutStatus = false;
  /** Optional host-supplied unit label, shown with the actual quantities. */
  @property() unit?: string;
  /** Level of the visible title: `'1'`-`'6'`, or `'none'` for no heading semantics. */
  @property({ attribute: 'heading-level' }) headingLevel: LyraHeadingLevel = '2';
  /** Visible heading and the meter's accessible name; omission uses the localized default. A host
   *  `aria-label` names the group and the meter instead. */
  @property() label?: string;

  /**
   * Optional synchronous, side-effect-free quantity formatter. Receives each normalized quantity
   * and the effective locale. Return nonblank plain text of at most 65,536 UTF-16 code units;
   * invalid results or throws restore numeric formatting for both quantities. The localized
   * value sentence and optional unit still apply. Mutating the meter invalidates the custom pair.
   */
  @property({ attribute: false }) valueFormatter?: BudgetMeterValueFormatter;

  private formatGeneration = 0;
  private formatting = false;
  private suppressFormatter = false;
  private readonly announcements = new AnnouncementSinkController(this);
  private readonly warningId = nextId('budget-meter-warning');
  private readonly reachedId = nextId('budget-meter-reached');
  private readonly exceededId = nextId('budget-meter-exceeded');
  private readonly percentId = nextId('budget-meter-percent');
  private lastStatus?: BudgetStatus;

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    this.formatGeneration = (this.formatGeneration ?? 0) + 1;
    // A callback's own update must not immediately invoke it again. An external refresh retries.
    this.suppressFormatter = this.formatting === true;
    super.requestUpdate(...args);
  }

  private get hasValidLimit(): boolean {
    return typeof this.limit === 'number' && Number.isFinite(this.limit) && this.limit >= 0;
  }

  private get validWarningThreshold(): number | undefined {
    return typeof this.warningAt === 'number' &&
      Number.isFinite(this.warningAt) &&
      this.warningAt > 0 &&
      this.warningAt < 1
      ? this.warningAt
      : undefined;
  }

  private get safeUsed(): number {
    return Math.max(0, finiteNumber(this.used, 0));
  }

  private get safeLimit(): number {
    return this.hasValidLimit ? this.limit : 0;
  }

  private computeStatus(available: boolean, used: number, limit: number): BudgetStatus {
    if (!available) return 'unavailable';
    if (this.reachedAtLimit && sameQuantity(used, limit)) return 'reached';
    if (used > limit) return 'exceeded';
    const threshold = this.validWarningThreshold;
    if (threshold === undefined) return 'normal';
    const usage = limit === 0 ? 1 : used / limit;
    return usage >= threshold ? 'warning' : 'normal';
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const status = this.computeStatus(this.hasValidLimit, this.safeUsed, this.safeLimit);
    this.toggleAttribute('data-warning', status === 'warning');
    this.toggleAttribute('data-reached', status === 'reached');
    this.toggleAttribute('data-exceeded', status === 'exceeded');
    if (this.lastStatus !== undefined && status !== this.lastStatus) {
      if (status === 'warning') {
        this.announcements.announcePolite(this.localize('timelineItemVariantWarning'));
      } else if (status === 'reached') {
        this.announcements.announcePolite(this.localize('budgetMeterReached'));
      } else if (status === 'exceeded') {
        this.announcements.announcePolite(this.localize('budgetMeterExceeded'));
      }
    }
    this.lastStatus = status;
  }

  private valueProjection(): { used: number; limit: number; text: string; content: (string | TemplateResult)[] } {
    const formatter = this.valueFormatter;
    const usedInput = this.used;
    const limitInput = this.limit;
    const unit = this.unit;
    const locale = this.effectiveLocale;
    const document = this.ownerDocument;
    const connected = this.isConnected;
    const generation = this.formatGeneration;
    const used = this.safeUsed;
    const limit = this.safeLimit;
    const current = (): boolean => generation === this.formatGeneration &&
      formatter === this.valueFormatter && Object.is(usedInput, this.used) &&
      Object.is(limitInput, this.limit) && unit === this.unit && locale === this.effectiveLocale &&
      document === this.ownerDocument && connected === this.isConnected;
    const valid = (value: unknown): value is string =>
      typeof value === 'string' && value.length <= 65_536 && value.trim().length > 0;
    let formattedUsed: unknown;
    let formattedLimit: unknown;
    if (typeof formatter === 'function' && !this.suppressFormatter) {
      const context: BudgetMeterFormatContext = Object.freeze({ locale });
      this.formatting = true;
      try {
        formattedUsed = formatter(used, context);
        if (current() && valid(formattedUsed)) formattedLimit = formatter(limit, context);
      } catch {
        // Both quantities retain the built-in formatter when either custom result fails.
      } finally {
        this.formatting = false;
      }
      if (!current()) this.suppressFormatter = true;
    }
    const coherent = current();
    const finalUsed = coherent ? used : this.safeUsed;
    const finalLimit = coherent ? limit : this.safeLimit;
    let usedText: string;
    let limitText: string;
    if (coherent && valid(formattedUsed) && valid(formattedLimit)) {
      usedText = formattedUsed;
      limitText = formattedLimit;
    } else {
      const finalLocale = this.effectiveLocale;
      const numberFormat = getNumberFormat(finalLocale, { maximumFractionDigits: 2 });
      const formatQuantity = (value: number): string => value > 0 && value < 0.01
        ? formatChartValue(value, finalLocale, numberFormat, 2)
        : numberFormat.format(value);
      usedText = formatQuantity(finalUsed);
      limitText = formatQuantity(finalLimit);
    }
    const unitText = typeof this.unit === 'string' ? this.unit : '';
    const values = new Map([['{used}', usedText], ['{limit}', limitText], ['{unit}', unitText]]);
    const template = this.localize('budgetMeterValue');
    const parts = template.split(/(\{used\}|\{limit\}|\{unit\})/).map(token => ({
      text: values.get(token) ?? token,
      isolate: values.has(token),
    }));
    const hasText = parts.map(part => part.text.trim().length > 0);
    const retained = parts.slice(hasText.indexOf(true), hasText.lastIndexOf(true) + 1);
    const content = retained.map((part, index) => {
      if (index === 0) part.text = part.text.trimStart();
      if (index === retained.length - 1) part.text = part.text.trimEnd();
      return part.isolate ? bdi(part.text) : part.text;
    });
    return { used: finalUsed, limit: finalLimit, text: retained.map(part => part.text).join(''), content };
  }

  private renderStatus(status: 'warning' | 'reached' | 'exceeded', id: string, text: string): TemplateResult {
    if (this.withoutStatus) return html`<span id=${id} hidden>${text}</span>`;
    if (status === 'warning') return html`<p part="warning" id=${id}>${text}</p>`;
    return status === 'reached'
      ? html`<p part="reached" id=${id}>${text}</p>`
      : html`<p part="exceeded" id=${id}>${text}</p>`;
  }

  override render(): TemplateResult {
    const { used, limit, text, content } = this.valueProjection();
    const defaultLabel = this.localize('budgetMeterLabel');
    const visibleLabel = this.label === '' ? '' : normalizeLabel(this.label) ?? defaultLabel;
    const hostLabel = resolveAccessibleName(this);
    const available = this.hasValidLimit;
    const status = this.computeStatus(available, used, limit);
    const warning = status === 'warning';
    const reached = status === 'reached';
    const exceeded = status === 'exceeded';
    const ratio = available ? (limit === 0 || reached ? 1 : finiteRatio(used, 0, limit)) : 0;
    // The fill clamps at the limit; the percentage text, like the value text, keeps actual usage.
    // A zero limit represents 100% capacity at 0 usage and +Infinity once exceeded.
    const usage = !available ? 0
      : reached ? 1
        : limit === 0 ? (used > 0 ? Number.POSITIVE_INFINITY : 1) : used / limit;
    const percentage = available ? getNumberFormat(this.effectiveLocale, {
      style: 'percent',
      ...(usage > 0 && usage < 0.01
        ? { maximumSignificantDigits: 3 }
        : {
            // Just under or just over the limit keeps enough precision not to read as exactly 100%.
            maximumFractionDigits: usage > 0.99 && usage < 1.01 && usage !== 1
              ? Math.min(16, Math.max(1, significantFractionDigits(Math.abs(1 - usage) * 100, 2)))
              : 0,
          }),
    }).format(usage) : '';
    const ariaValueNow = reached ? limit : Math.min(used, limit);
    const level = resolveHeadingLevel(this.headingLevel, '2');
    const statusId = warning ? this.warningId : reached ? this.reachedId : exceeded ? this.exceededId : undefined;
    const percentText = this.localize('budgetMeterPercent', undefined, { percent: percentage });
    const describedBy = [this.withoutPercent ? this.percentId : undefined, statusId].filter(Boolean).join(' ') || undefined;
    return html`
      <section part="base" role="group" ?data-warning=${warning} ?data-reached=${reached} ?data-exceeded=${exceeded} aria-label=${ifDefined(hostLabel)}>
        ${visibleLabel === '' ? nothing : html`<div part="label" role=${level ? 'heading' : nothing} aria-level=${level ?? nothing}>${visibleLabel}</div>`}
        ${available
          ? html`
              <div
                part="meter"
                role="meter"
                aria-label=${ifDefined(resolveAccessibleName(this, visibleLabel, defaultLabel))}
                aria-valuemin="0"
                aria-valuemax=${String(limit)}
                aria-valuenow=${String(ariaValueNow)}
                aria-valuetext=${text}
                aria-describedby=${ifDefined(describedBy)}
              >
                <span part="track"><span part="fill" ?data-warning=${warning} ?data-reached=${reached} ?data-exceeded=${exceeded} style=${styleMap({ inlineSize: `${ratio * 100}%` })}></span></span>
              </div>
              ${this.withoutPercent
                ? html`<span id=${this.percentId} hidden>${percentText}</span>`
                : html`<span part="percent">${percentText}</span>`}
            `
          : html`<p part="unavailable">${this.localize('budgetMeterUnavailable')}</p>`}
        ${this.withoutValue ? nothing : html`<p part="value">${content}</p>`}
        ${warning ? this.renderStatus('warning', this.warningId, this.localize('timelineItemVariantWarning')) : nothing}
        ${reached ? this.renderStatus('reached', this.reachedId, this.localize('budgetMeterReached')) : nothing}
        ${exceeded ? this.renderStatus('exceeded', this.exceededId, this.localize('budgetMeterExceeded')) : nothing}
      </section>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-budget-meter': LyraBudgetMeter;
  }
}
