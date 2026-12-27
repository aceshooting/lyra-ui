import { html, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { bdi } from '../../../internal/bidi.js';
import type { LyraFormatDisplay } from '../../../internal/bytes.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { formatDuration, type LyraDurationUnit } from '../../../internal/elapsed-duration.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styles } from './format.styles.js';
import { formatWithFallbacks } from './format-options.js';

export type { LyraDurationUnit } from '../../../internal/elapsed-duration.js';

/**
 * Displays an elapsed duration in the effective locale.
 * @customElement lr-format-duration
 * @slot - Fallback content when the value is not finite.
 * @status experimental
 * @since 35.0.0
 */
export class LyraFormatDuration extends LyraElement {
  static override styles = [LyraElement.styles, styles];

  /** Elapsed seconds. Fractional seconds are truncated toward zero. */
  // numeric-guard-exempt: formatDuration() rejects non-finite seconds before decomposing the duration.
  @property({ converter: blankNumberConverter(0) }) value = 0;
  /** Width of localized unit names. */
  @property({ converter: declaredDefaultConverter('short') }) display: LyraFormatDisplay = 'short';
  /** Largest unit to display. Larger units roll into this unit. */
  @property({ attribute: 'largest-unit', converter: declaredDefaultConverter('day') }) largestUnit: LyraDurationUnit = 'day';
  /** Smallest unit to display. Smaller units truncate toward zero. */
  @property({ attribute: 'smallest-unit', converter: declaredDefaultConverter('second') }) smallestUnit: LyraDurationUnit = 'second';
  /** Maximum nonzero units to display, from largest to smallest. */
  // numeric-guard-exempt: formatDuration() clamps and truncates maxUnits before selecting units.
  @property({ attribute: 'max-units', converter: blankNumberConverter(4) }) maxUnits = 4;

  override render(): TemplateResult {
    const options = {
      style: this.display,
      largestUnit: this.largestUnit,
      smallestUnit: this.smallestUnit,
      maxUnits: this.maxUnits,
    };
    // formatDuration() normalizes every option, so only a locale the engine rejects can throw.
    const text = formatWithFallbacks(this.effectiveLocale, [options], (locale, attempt) =>
      formatDuration(this.value, locale, attempt),
    );
    return text === undefined ? html`<slot></slot>` : bdi(text);
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-format-duration': LyraFormatDuration; } }
