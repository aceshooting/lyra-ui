import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { readServerTime, type ServerTime } from './server-time.js';
import { html, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { bdi } from '../../../internal/bidi.js';
import { getDateTimeFormat } from '../../../internal/intl-cache.js';
import { resolveActiveOrExplicitLocale } from '../../../internal/localization-runtime-core.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styles } from './format.styles.js';
import {
  dateTimeFormatOptions,
  dateSourceConverter,
  formatWithFallbacks,
  resolveDateSource,
  type LyraFormatDateHour,
  type LyraFormatDateMonth,
  type LyraFormatDateNumeric,
  type LyraFormatDateStyle,
  type LyraFormatDateText,
  type LyraFormatDateTimeZoneName,
} from './format-options.js';

export type {
  LyraFormatDateHour,
  LyraFormatDateMonth,
  LyraFormatDateNumeric,
  LyraFormatDateStyle,
  LyraFormatDateText,
  LyraFormatDateTimeZoneName,
} from './format-options.js';

/**
 * `<lr-format-date>` — locale-aware `Intl.DateTimeFormat` output. Numeric `date` attributes are
 * epoch milliseconds, matching numeric property assignment; nonnumeric attributes remain date
 * strings.
 * `timeZone` is forwarded to both granular and style-based formatting. An invalid zone falls back
 * to the browser's local time zone instead of making the component fail to render.
 *
 * @customElement lr-format-date
 * @slot - Fallback content for an invalid date.
 * @status stable
 * @since 4.0.0
 */
export class LyraFormatDate extends LyraElement {
  static override styles = [LyraElement.styles, styles];
  /** Construction-time instant by default. Removing the date attribute restores that instant. */
  @property({ converter: dateSourceConverter, useDefault: true }) date: string | number | Date = new Date();
  /** Weekday style: `'narrow'`, `'short'` or `'long'`. Ignored when `date-style` or `time-style` is set. */
  @property({ converter: optionalStringConverter }) weekday?: LyraFormatDateText;
  /** Era style: `'narrow'`, `'short'` or `'long'`. Ignored when `date-style` or `time-style` is set. */
  @property({ converter: optionalStringConverter }) era?: LyraFormatDateText;
  /** Year style: `'numeric'` or `'2-digit'`. Ignored when `date-style` or `time-style` is set. */
  @property({ converter: optionalStringConverter }) year?: LyraFormatDateNumeric;
  /** Month style: `'numeric'`, `'2-digit'`, `'narrow'`, `'short'` or `'long'`. Ignored when `date-style` or `time-style` is set. */
  @property({ converter: optionalStringConverter }) month?: LyraFormatDateMonth;
  /** Day style: `'numeric'` or `'2-digit'`. Ignored when `date-style` or `time-style` is set. */
  @property({ converter: optionalStringConverter }) day?: LyraFormatDateNumeric;
  /** Hour style: `'numeric'` or `'2-digit'`. Ignored when `date-style` or `time-style` is set. */
  @property({ converter: optionalStringConverter }) hour?: LyraFormatDateNumeric;
  /** Minute style: `'numeric'` or `'2-digit'`. Ignored when `date-style` or `time-style` is set. */
  @property({ converter: optionalStringConverter }) minute?: LyraFormatDateNumeric;
  /** Second style: `'numeric'` or `'2-digit'`. Ignored when `date-style` or `time-style` is set. */
  @property({ converter: optionalStringConverter }) second?: LyraFormatDateNumeric;
  /** Time-zone name style (attribute `time-zone-name`): `'short'` or `'long'`. Ignored when `date-style` or `time-style` is set. */
  @property({ attribute: 'time-zone-name', converter: optionalStringConverter })
  timeZoneName?: LyraFormatDateTimeZoneName;
  /** Preset date style (attribute `date-style`): `'full'`, `'long'`, `'medium'` or `'short'`. When set, it replaces the granular field options. */
  @property({ attribute: 'date-style', converter: optionalStringConverter }) dateStyle?: LyraFormatDateStyle;
  /** Preset time style (attribute `time-style`): `'full'`, `'long'`, `'medium'` or `'short'`. When set, it replaces the granular field options. */
  @property({ attribute: 'time-style', converter: optionalStringConverter }) timeStyle?: LyraFormatDateStyle;
  /** IANA time-zone name forwarded to `Intl.DateTimeFormat` (attribute `time-zone`). */
  @property({ attribute: 'time-zone', converter: optionalStringConverter })
  timeZone?: Intl.DateTimeFormatOptions['timeZone'];
  /** Hour cycle (attribute `hour-format`): `'auto'` (default) follows the locale, `'12'` forces a 12-hour clock, `'24'` a 24-hour clock. */
  @property({ attribute: 'hour-format', converter: declaredDefaultConverter('auto') }) hourFormat: LyraFormatDateHour = 'auto';

  /** What a server rendered from its own clock and time zone, shown by the hydrating render only. */
  private serverTime?: ServerTime;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.hasUpdated) return;
    let settled = false;
    this.seedFirstRenderState(() => {
      settled = true;
      if (!this.serverTime) return;
      this.serverTime = undefined;
      this.requestUpdate();
    });
    if (!settled) this.serverTime = readServerTime(this.shadowRoot);
  }

  override render(): TemplateResult {
    const value = resolveDateSource(this.date);
    if (!value) return html`<slot></slot>`;
    const options = dateTimeFormatOptions(this);
    const attempts: [Intl.DateTimeFormatOptions, ...Intl.DateTimeFormatOptions[]] = [options];
    if (options.timeZone !== undefined) {
      // A rejected zone falls back to local time before any other option is discarded.
      const local = { ...options };
      delete local.timeZone;
      attempts.push(local);
    }
    // Rejected options must not silently erase an otherwise-valid locale.
    attempts.push({});
    const text = formatWithFallbacks(this.effectiveLocale, attempts, (locale, attempt) =>
      getDateTimeFormat(resolveActiveOrExplicitLocale(locale), attempt).format(value),
    );
    return text ? html`<time datetime=${this.serverTime?.datetime ?? value.toISOString()}>${bdi(this.serverTime?.text ?? text)}</time>` : html`<slot></slot>`;
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-format-date': LyraFormatDate;
  }
}
