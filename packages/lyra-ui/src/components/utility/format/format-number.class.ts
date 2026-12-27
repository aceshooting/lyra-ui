import { bdi } from '../../../internal/bidi.js';
import { html, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { numberFormatAttribute, numberFormatInput } from '../../../internal/number-format-input.js';
import { styles } from './format.styles.js';
import { formatNumber, formatScaledUnit, type LyraSiPrefix } from '../../../utilities/format.js';
import {
  formatWithFallbacks,
  numberFormatOptions,
  type LyraFormatCurrencyDisplay,
  type LyraFormatNumberNotation,
  type LyraFormatNumberType,
} from './format-options.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';

export type { LyraFormatCurrencyDisplay, LyraFormatNumberNotation, LyraFormatNumberType } from './format-options.js';

export type LyraFormatNumberScale = 'none' | 'si';

const INTEGER_DIGIT_BOUNDS = { minimum: 1, maximum: 21 } as const;
const FRACTION_DIGIT_BOUNDS = { minimum: 0, maximum: 100 } as const;
const SIGNIFICANT_DIGIT_BOUNDS = { minimum: 1, maximum: 21 } as const;
const optionalPrecision = blankNumberConverter(undefined);

/**
 * `<lr-format-number>` — locale-aware `Intl.NumberFormat` output.
 *
 * @customElement lr-format-number
 * @slot - Fallback content when the value cannot be formatted: a non-finite or malformed value,
 *   invalid `minorUnits` or a fractional value with positive `minorUnits`, or, with `scale="si"`,
 *   a missing `unit` or an invalid prefix interval.
 * @status stable
 * @since 4.0.0
 */
export class LyraFormatNumber extends LyraElement {
  static override styles = [LyraElement.styles, styles];
  /** Number, bigint, or exact decimal string to format. Blank markup restores zero. */
  @property({ converter: { fromAttribute: numberFormatAttribute } }) value: number | bigint | string = 0;
  /** Divide an integer amount by ten to this nonnegative integer power before formatting. */
  // numeric-guard-exempt: numberFormatInput rejects negative and non-safe-integer scales.
  @property({ attribute: 'minor-units', reflect: true, useDefault: true, converter: blankNumberConverter(0) }) minorUnits = 0;
  /** Apply decimal SI prefixes to a caller-supplied unit symbol. */
  @property({ converter: declaredDefaultConverter('none') }) scale: LyraFormatNumberScale = 'none';
  /** Base unit symbol for SI scaling, such as Wh or W. */
  @property({ converter: declaredDefaultConverter('') }) unit = '';
  /** Smallest allowed SI prefix. The empty string denotes the base unit. */
  @property({ attribute: 'min-prefix', converter: declaredDefaultConverter('') }) minPrefix: LyraSiPrefix = '';
  /** Largest allowed SI prefix. */
  @property({ attribute: 'max-prefix', converter: declaredDefaultConverter('T') }) maxPrefix: LyraSiPrefix = 'T';
  /** Separator between amount and prefixed symbol, initially a narrow no-break space. */
  @property({ attribute: 'unit-separator', converter: declaredDefaultConverter('\u202f') }) unitSeparator = '\u202f';
  /** Formatting style: `'decimal'` (default), `'currency'` or `'percent'`. */
  @property({ converter: declaredDefaultConverter('decimal') }) type: LyraFormatNumberType = 'decimal';
  /** ISO currency code. Removed or blank attributes format with the existing USD fallback. */
  @property({ converter: declaredDefaultConverter('USD') }) currency = 'USD';
  /** How the currency is shown when `type="currency"` (attribute `currency-display`): `'symbol'` (default), `'narrowSymbol'`, `'code'` or `'name'`. */
  @property({ attribute: 'currency-display', converter: declaredDefaultConverter('symbol') }) currencyDisplay: LyraFormatCurrencyDisplay = 'symbol';
  /** Web Awesome grouping alias. When both grouping aliases are false, `Intl` keeps the locale's
   * default grouping policy rather than being forced on. */
  @property({ type: Boolean, attribute: 'without-grouping' }) withoutGrouping = false;
  /** Shoelace grouping alias; equivalent to `withoutGrouping`. */
  @property({ type: Boolean, attribute: 'no-grouping' }) noGrouping = false;
  /** Number notation: `'standard'` (default), `'scientific'`, `'engineering'` or `'compact'`. */
  @property({ converter: declaredDefaultConverter('standard') }) notation: LyraFormatNumberNotation = 'standard';
  /** Minimum integer digits (attribute `minimum-integer-digits`), clamped to 1-21; unset leaves the `Intl` default. */
  @property({ attribute: 'minimum-integer-digits', type: Number, converter: optionalPrecision }) minimumIntegerDigits?: number;
  /** Minimum fraction digits (attribute `minimum-fraction-digits`), clamped to 0-100; unset leaves the `Intl` default. Swapped with the maximum when larger. */
  @property({ attribute: 'minimum-fraction-digits', type: Number, converter: optionalPrecision }) minimumFractionDigits?: number;
  /** Maximum fraction digits (attribute `maximum-fraction-digits`), clamped to 0-100; unset leaves the `Intl` default. Swapped with the minimum when smaller. */
  @property({ attribute: 'maximum-fraction-digits', type: Number, converter: optionalPrecision }) maximumFractionDigits?: number;
  /** Minimum significant digits (attribute `minimum-significant-digits`), clamped to 1-21; unset leaves the `Intl` default. Swapped with the maximum when larger. */
  @property({ attribute: 'minimum-significant-digits', type: Number, converter: optionalPrecision }) minimumSignificantDigits?: number;
  /** Maximum significant digits (attribute `maximum-significant-digits`), clamped to 1-21; unset leaves the `Intl` default. Swapped with the minimum when smaller. */
  @property({ attribute: 'maximum-significant-digits', type: Number, converter: optionalPrecision }) maximumSignificantDigits?: number;

  override render(): TemplateResult {
    const minimumIntegerDigits =
      this.minimumIntegerDigits === undefined
        ? undefined
        : finiteInteger(
            this.minimumIntegerDigits,
            INTEGER_DIGIT_BOUNDS.minimum,
            INTEGER_DIGIT_BOUNDS.minimum,
            INTEGER_DIGIT_BOUNDS.maximum,
          );
    let minimumFractionDigits =
      this.minimumFractionDigits === undefined
        ? undefined
        : finiteInteger(
            this.minimumFractionDigits,
            FRACTION_DIGIT_BOUNDS.minimum,
            FRACTION_DIGIT_BOUNDS.minimum,
            FRACTION_DIGIT_BOUNDS.maximum,
          );
    let maximumFractionDigits =
      this.maximumFractionDigits === undefined
        ? undefined
        : finiteInteger(
            this.maximumFractionDigits,
            FRACTION_DIGIT_BOUNDS.maximum,
            FRACTION_DIGIT_BOUNDS.minimum,
            FRACTION_DIGIT_BOUNDS.maximum,
          );
    let minimumSignificantDigits =
      this.minimumSignificantDigits === undefined
        ? undefined
        : finiteInteger(
            this.minimumSignificantDigits,
            SIGNIFICANT_DIGIT_BOUNDS.minimum,
            SIGNIFICANT_DIGIT_BOUNDS.minimum,
            SIGNIFICANT_DIGIT_BOUNDS.maximum,
          );
    let maximumSignificantDigits =
      this.maximumSignificantDigits === undefined
        ? undefined
        : finiteInteger(
            this.maximumSignificantDigits,
            SIGNIFICANT_DIGIT_BOUNDS.maximum,
            SIGNIFICANT_DIGIT_BOUNDS.minimum,
            SIGNIFICANT_DIGIT_BOUNDS.maximum,
          );
    if (
      minimumFractionDigits !== undefined &&
      maximumFractionDigits !== undefined &&
      minimumFractionDigits > maximumFractionDigits
    ) {
      [minimumFractionDigits, maximumFractionDigits] = [maximumFractionDigits, minimumFractionDigits];
    }
    if (
      minimumSignificantDigits !== undefined &&
      maximumSignificantDigits !== undefined &&
      minimumSignificantDigits > maximumSignificantDigits
    ) {
      [minimumSignificantDigits, maximumSignificantDigits] = [maximumSignificantDigits, minimumSignificantDigits];
    }
    const options = numberFormatOptions({
      type: this.scale === 'si' ? 'decimal' : this.type,
      notation: this.notation,
      currency: this.currency,
      currencyDisplay: this.currencyDisplay,
      withoutGrouping: this.withoutGrouping,
      noGrouping: this.noGrouping,
      minimumIntegerDigits,
      minimumFractionDigits,
      maximumFractionDigits,
      minimumSignificantDigits,
      maximumSignificantDigits,
    });
    const value = numberFormatInput(this.value, this.minorUnits);
    if (value === undefined) return html`<slot></slot>`;
    if (this.scale === 'si') {
      const scale = {
        unit: this.unit,
        minPrefix: this.minPrefix ?? '',
        maxPrefix: this.maxPrefix ?? 'T',
        unitSeparator: typeof this.unitSeparator === 'string' ? this.unitSeparator : '\u202f',
      };
      // Digit options the engine rejects fall back to its default precision for the same scale.
      const scaled = formatWithFallbacks(this.effectiveLocale, [{ ...options, ...scale }, scale], (locale, attempt) =>
        formatScaledUnit(value, { ...attempt, locale }),
      );
      return scaled === undefined ? html`<slot></slot>` : bdi(scaled);
    }
    const text = formatWithFallbacks(this.effectiveLocale, [options, { style: 'decimal' } as Intl.NumberFormatOptions], (locale, attempt) =>
      formatNumber(value, locale, attempt),
    );
    return text ? bdi(text) : html`<slot></slot>`;
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-format-number': LyraFormatNumber; } }
