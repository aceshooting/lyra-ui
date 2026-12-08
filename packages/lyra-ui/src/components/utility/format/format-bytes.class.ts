import { bdi } from '../../../internal/bidi.js';
import { html, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { styles } from './format.styles.js';
import { byteFormat, formatByteAmount, type LyraFormatBytesPer, type LyraFormatBytesUnit, type LyraFormatBytesUnitNames, type LyraFormatDisplay } from './format-options.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_formatIecUnit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraFormatBytesPer, LyraFormatBytesUnit, LyraFormatBytesUnitNames, LyraFormatDisplay } from './format-options.js';

const DEFAULT_UNIT_STEP = 1000;
const DEFAULT_DECIMALS = 1;

/**
 * `<lr-format-bytes>` — locale-aware byte-size formatting.
 *
 * The short base rung uses the locale's narrow symbol when the short kilo rung abbreviates to it
 * (`20 B` beside `1.5 kB`, `20 B/s` beside `1.5 kB/s`), rather than Intl's short `20 byte`.
 *
 * @customElement lr-format-bytes
 * @slot - Fallback content when the value is not finite.
 * @status stable
 * @since 4.0.0
 */
export class LyraFormatBytes extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    formatIecUnit: LYRA_DEFAULT_formatIecUnit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];
  /** Size to format, in `unit`s (bytes by default). A non-finite value renders the default slot instead. */
  @property({ converter: blankNumberConverter(0) }) value = 0;
  /** Unit family of `value`: `'byte'` (default) or `'bit'`. */
  @property() unit: LyraFormatBytesUnit = 'byte';
  /** Use IEC symbols with binary steps, or SI names with the configured unitStep. */
  @property({ attribute: 'unit-names' }) unitNames: LyraFormatBytesUnitNames = 'si';
  /** Time unit when formatting a rate. Omit for a plain quantity. */
  @property() per?: LyraFormatBytesPer;
  /** Unit label style passed to `Intl.NumberFormat` as `unitDisplay`: `'short'` (default), `'long'` or `'narrow'`. */
  @property() display: LyraFormatDisplay = 'short';
  /** Size of each step in the unit ladder (attribute `unit-step`): `1000` (default) for decimal units, `1024` for binary steps. */
  @property({ converter: blankNumberConverter(DEFAULT_UNIT_STEP), attribute: 'unit-step' }) unitStep = DEFAULT_UNIT_STEP;
  /** Maximum number of fraction digits shown, clamped to 0-10. Defaults to `1`. */
  @property({ converter: blankNumberConverter(DEFAULT_DECIMALS) }) decimals = DEFAULT_DECIMALS;

  override render(): TemplateResult {
    // NaN/Infinity (a malformed attribute or an invalid programmatic value) render the fallback.
    let text = '';
    if (Number.isFinite(this.value)) {
      // Guaranteed finite by the check above; routed through the shared helper anyway so this
      // arithmetic can never see a non-finite value even if the guard above it changes shape.
      const value = finiteNumber(this.value, 0);
      const result = byteFormat(
        value,
        this.unit,
        this.display,
        this.unitStep,
        this.decimals,
        this.per,
        this.unitNames,
      );
      const format = (locale: string | undefined): string =>
        formatByteAmount(locale, result.amount, result, values => this.localize('formatIecUnit', undefined, values));
      try {
        text = format(this.effectiveLocale || undefined);
      } catch {
        // An engine without data for the requested locale keeps the value useful in the runtime
        // locale; one that cannot format the unit at all renders the fallback slot instead of
        // throwing out of render().
        try {
          text = format(undefined);
        } catch {
          text = '';
        }
      }
    }
    return text ? bdi(text) : html`<slot></slot>`;
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-format-bytes': LyraFormatBytes; } }
