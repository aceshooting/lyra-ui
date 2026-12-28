import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { blankNumberConverter, literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { readDateEpochMs } from '../../../internal/dom-guards.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { getListFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { finiteDuration } from '../../../internal/numbers.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  COUNTER_UNIT_MS,
  COUNTER_UNITS,
  counterTickDelay,
  splitDuration,
  type LyraCounterUnit,
  type LyraCounterValues,
} from './counter-time.js';
import { styles } from './counter.styles.js';

export type { LyraCounterUnit } from './counter-time.js';

/** The label style of a counter's units. */
export type LyraCounterFormat = 'long' | 'short' | 'narrow';
/** The direction a counter runs. */
export type LyraCounterDirection = 'down' | 'up';

export interface LyraCounterEventMap {
  'lr-finish': CustomEvent<null>;
}

const DEFAULT_UNITS: readonly LyraCounterUnit[] = ['days', 'hours', 'minutes', 'seconds'];
const FORMATS: readonly LyraCounterFormat[] = ['long', 'short', 'narrow'];
const COUNTER_DIRECTION = literalSetConverter<LyraCounterDirection>(['down', 'up'], 'down');
const optionalNumber = blankNumberConverter(undefined);
/** Integers that reach every integer plural category a unit label can take (Welsh few/many,
 *  Arabic many/other, ...), so the widest label is measured before a value ever shows it. */
const LABEL_SAMPLES: readonly number[] = [0, 1, 2, 3, 5, 6, 11, 100];
/** Bounded cache for widest unit labels shared across counter instances. */
const MAX_WIDEST_UNIT_LABELS = 256;
const widestUnitLabelCache = new Map<string, string>();
/** The largest magnitude a `Date` can hold; beyond it every calendar computation is NaN. */
const MAX_DATE_MS = 8.64e15;

/** A source for `date`: a `Date`, epoch milliseconds, or a date string (ISO 8601 is the safe form). */
export type LyraCounterDateSource = Date | string | number;

/** Epoch milliseconds for a date source, or NaN. Only numbers, non-blank strings and real `Date`
 *  objects (from any realm) are read, so a boolean never means 1970 and a hostile object or a
 *  revoked proxy cannot throw out of the update. */
function toMilliseconds(source: unknown): number {
  if (typeof source === 'number') return new Date(source).getTime();
  if (typeof source === 'string') return source.trim() === '' ? Number.NaN : new Date(source).getTime();
  return readDateEpochMs(source) ?? Number.NaN;
}

/**
 * `<lr-counter>` — counts down to a date (or for a duration) or up from one, ticking through years,
 * months, days, hours, minutes and seconds with locale-aware unit labels. Use it for launch and sale
 * countdowns and for how long something has been running.
 *
 * The host is not a live region: the counter is a `role="timer"` whose visually hidden phrase is
 * refreshed every tick but never announced, so assistive technology reads the current time on demand
 * instead of once a second. Set `label` (or a host `aria-label`) to name it. It renders zeros during
 * SSR and starts counting once it connects on the client, because the server cannot know the
 * viewer's clock.
 *
 * @customElement lr-counter
 * @slot years - A custom label for years.
 * @slot months - A custom label for months.
 * @slot days - A custom label for days.
 * @slot hours - A custom label for hours.
 * @slot minutes - A custom label for minutes.
 * @slot seconds - A custom label for seconds.
 * @slot finished - Content shown in place of the units when a countdown is at zero, including one whose date already passed.
 * @csspart base - The timer container that holds the units.
 * @csspart unit - The container that wraps one unit's value and label.
 * @csspart value - One unit's value.
 * @csspart label - One unit's label.
 * @csspart delimiter - The text shown between units.
 * @csspart finished - The container around the `finished` slot.
 * @cssprop [--lr-counter-gap=0.5em] - The space between units.
 * @cssstate finished - Applied while a countdown is at zero, including one whose date already passed.
 * @event lr-finish - A running countdown reached zero. Not emitted when the date had already passed.
 * @status experimental
 * @since 32.1.0
 */
export class LyraCounter extends LyraElement<LyraCounterEventMap> {
  static override styles = [LyraElement.styles, styles];

  /**
   * The date to count down to, or up from: a `Date`, epoch milliseconds, or a string. Prefer ISO 8601
   * strings so time zones resolve identically everywhere. When omitted, the counter counts down from
   * `duration`, or up from the moment it starts.
   */
  @property({ converter: optionalStringConverter }) date?: LyraCounterDateSource;

  /**
   * Milliseconds to count down from, starting when the counter connects. Changing it restarts the
   * countdown. Ignored when `date` is set or `direction` is `up`.
   */
  // numeric-guard-exempt: tick() reads a non-finite or out-of-range target as invalid and schedules no timer.
  @property({ converter: optionalNumber }) duration?: number;

  /** Counts `down` to the date (the default) or `up` from it. */
  @property({ reflect: true, converter: COUNTER_DIRECTION })
  direction: LyraCounterDirection = 'down';

  /** An accessible name for the timer. A host `aria-label` takes precedence; a blank label is ignored. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** The largest unit to show; larger time rolls up into it. An invalid pair falls back to days through seconds. */
  @property({ attribute: 'largest-unit', converter: declaredDefaultConverter('days') }) largestUnit: LyraCounterUnit = 'days';

  /** The smallest unit to show; smaller time is dropped. An invalid pair falls back to days through seconds. */
  @property({ attribute: 'smallest-unit', converter: declaredDefaultConverter('seconds') }) smallestUnit: LyraCounterUnit = 'seconds';

  /** The unit label style: `long` (the default), `short` or `narrow`. */
  @property({ converter: declaredDefaultConverter('long') }) format: LyraCounterFormat = 'long';

  /** Hides the unit labels and keeps every unit so the digits hold their place, like a clock. */
  @property({ type: Boolean, attribute: 'without-labels', reflect: true }) withoutLabels = false;

  /** Text shown between units, such as `:`. */
  @property({ converter: declaredDefaultConverter('') }) delimiter = '';

  /** Pauses the counter; clearing it continues from the time shown. */
  @property({ type: Boolean, reflect: true }) paused = false;

  /** Formats each unit's value. Receives the value and its unit; assistive technology still reads the raw value. Property only. */
  @property({ attribute: false }) valueFormatter?: (value: number, unit: LyraCounterUnit) => string;

  @state() private values: LyraCounterValues = {};
  @state() private finished = false;

  private readonly internals = attachInternalsSafely(this);
  private readonly slots = new SlotPresenceController(this);
  /** The widest label of every shown unit, kept until the locale, unit range or label style changes. */
  private widestLabels?: { key: string; labels: readonly string[] };
  private readonly timer = new OwnedTimeout(this);
  private startedAt = 0;
  private pausedAt: number | null = null;
  private shift = 0;
  private counting = false;
  private generation = 0;

  override connectedCallback(): void {
    super.connectedCallback();
    this.startedAt ||= Date.now();
    // Resume after a move or re-attach; the first connection ticks from willUpdate().
    if (this.hasUpdated) this.tick();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.generation++;
    this.stopTimer();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (this.hasUpdated && !changed.has('date') && !changed.has('duration') &&
      !changed.has('direction') && !changed.has('paused') &&
      !changed.has('largestUnit') && !changed.has('smallestUnit')) return;
    // A duration that the date or the direction leaves unused must not disturb the running count.
    const restarts = changed.has('duration') && this.direction !== 'up' && !this.hasDate;
    if (restarts) this.startedAt = Date.now();
    if (changed.has('date') || restarts) {
      this.shift = 0;
      this.pausedAt = null;
      this.counting = false;
      this.generation++;
    }
    if (this.paused) {
      this.pausedAt ??= Date.now();
    } else if (this.pausedAt !== null) {
      // Move the target by the time spent paused so counting resumes from the time shown.
      this.shift += Date.now() - this.pausedAt;
      this.pausedAt = null;
    }
    // The server cannot know the viewer's clock, so the first reading waits for the browser: SSR
    // renders zeros, and a hydrating first render reproduces them before ticking.
    if (this.hasUpdated) this.tick();
    else this.seedFirstRenderState(() => this.tick());
  }

  private stopTimer(): void {
    this.timer.cancel();
  }

  private get hasDate(): boolean {
    return this.date !== undefined && this.date !== null && this.date !== '';
  }

  private get units(): readonly LyraCounterUnit[] {
    const start = COUNTER_UNITS.indexOf(this.largestUnit);
    const end = COUNTER_UNITS.indexOf(this.smallestUnit);
    return start < 0 || end < 0 || start > end ? DEFAULT_UNITS : COUNTER_UNITS.slice(start, end + 1);
  }

  /** Recomputes the shown values from the clock, schedules the next tick and reports a finish once. */
  private tick(): void {
    this.stopTimer();
    const down = this.direction !== 'up';
    const units = this.units;
    const smallest = units[units.length - 1]!;
    const base = this.hasDate
      ? toMilliseconds(this.date)
      : this.startedAt + (down ? (typeof this.duration === 'number' ? this.duration : Number.NaN) : 0);
    const target = base + this.shift;
    const now = this.pausedAt ?? Date.now();
    // A target outside the Date range (a huge duration) has no calendar split, so it reads as invalid.
    const diff = Math.abs(target) <= MAX_DATE_MS ? (down ? target - now : now - target) : Number.NaN;
    // A countdown rounds up to the smallest unit so zero arrives with the finish; a count-up rounds down.
    const step = (down && COUNTER_UNIT_MS[smallest]) || 1000;
    const shown = Number.isFinite(diff)
      ? Math.max(0, (down ? Math.ceil(diff / step) : Math.floor(diff / step)) * step)
      : 0;
    const finished = down && Number.isFinite(diff) && shown === 0;

    let values: LyraCounterValues = {};
    if (Number.isFinite(diff)) {
      const from = down ? target - shown : target;
      values = splitDuration(new Date(from), new Date(from + shown), units[0]!, smallest, down);
    }
    if (COUNTER_UNITS.some(unit => !Object.is(values[unit], this.values[unit]))) this.values = values;
    if (finished !== this.finished) {
      this.finished = finished;
      setCustomState(this.internals, 'finished', finished);
    }

    if (Number.isFinite(diff) && !finished && this.pausedAt === null && this.isConnected) {
      // Wake at the next whole step of the difference so the display changes on time.
      const delay = counterTickDelay(target, now, smallest, values, down);
      if (Number.isFinite(delay)) this.timer.schedule(finiteDuration(delay, 1000, 1), () => this.tick());
    }

    // Only a countdown that reaches zero while running finishes; one that starts at zero does not.
    if (finished && this.counting) {
      const generation = ++this.generation;
      void this.updateComplete.then(() => {
        if (generation === this.generation && this.isConnected && this.finished) this.emit('lr-finish', null);
      });
    }
    this.counting = down && shown > 0;
  }

  private unitLabel(locale: string, value: number, unit: LyraCounterUnit, display: LyraCounterFormat): string {
    return getNumberFormat(locale, { style: 'unit', unit: unit.slice(0, -1), unitDisplay: display })
      .formatToParts(value)
      .filter(part => part.type === 'unit')
      .map(part => part.value)
      .join('');
  }

  private unitValue(digits: Intl.NumberFormat, value: number, unit: LyraCounterUnit): string {
    if (typeof this.valueFormatter === 'function') {
      try {
        return String(this.valueFormatter(value, unit));
      } catch {
        return '';
      }
    }
    return digits.format(value);
  }

  /** The widest label each unit can show, shared across instances via a bounded module cache
   *  keyed by locale, unit and label style so multiple counters reuse measured widths without
   *  repeating ICU unit formatting. */
  private widest(locale: string, units: readonly LyraCounterUnit[], display: LyraCounterFormat): readonly string[] {
    const key = `${locale}\u0000${units.join()}\u0000${display}`;
    if (this.widestLabels?.key === key) return this.widestLabels.labels;
    const labels = units.map(unit => {
      const unitKey = `${locale}\u0000${unit}\u0000${display}`;
      const cached = widestUnitLabelCache.get(unitKey);
      if (cached !== undefined) return cached;
      const formatter = getNumberFormat(locale, { style: 'unit', unit: unit.slice(0, -1), unitDisplay: display });
      let longest = '';
      for (const sample of LABEL_SAMPLES) {
        const label = formatter
          .formatToParts(sample)
          .filter(part => part.type === 'unit')
          .map(part => part.value)
          .join('');
        if (label.length > longest.length) longest = label;
      }
      if (widestUnitLabelCache.size >= MAX_WIDEST_UNIT_LABELS) {
        const oldest = widestUnitLabelCache.keys().next().value;
        if (oldest !== undefined) widestUnitLabelCache.delete(oldest);
      }
      widestUnitLabelCache.set(unitKey, longest);
      return longest;
    });
    this.widestLabels = { key, labels };
    return labels;
  }

  private renderTimer(): TemplateResult {
    const locale = this.effectiveLocale;
    const units = this.units;
    const display = FORMATS.includes(this.format) ? this.format : 'long';
    const firstNonZero = units.findIndex(unit => this.values[unit]);
    // Leading zero units are dropped, but the smallest unit stays when everything is zero.
    const spoken = units.slice(firstNonZero < 0 ? -1 : firstNonZero);
    const spokenParts = spoken.map(unit =>
      getNumberFormat(locale, { style: 'unit', unit: unit.slice(0, -1), unitDisplay: 'long' }).format(
        this.values[unit] ?? 0,
      ),
    );
    const phrase = spokenParts.length > 1
      ? getListFormat(locale, { style: 'long', type: 'unit' }).format(spokenParts)
      : (spokenParts[0] ?? '');
    const hasValues = Object.keys(this.values).length > 0;
    const shown = this.withoutLabels || !hasValues ? units : spoken;
    // Hidden labels need no width reservation.
    const widest = this.withoutLabels ? [] : this.widest(locale, units, display);
    const digits = getNumberFormat(locale, { minimumIntegerDigits: 2 });

    const unitTemplates = shown.map((unit, index) => {
      const value = this.values[unit] ?? 0;
      const delimiter = index > 0 && this.delimiter
        ? html`<span part="delimiter" aria-hidden="true">${this.delimiter}</span>`
        : nothing;
      // No whitespace between the spans so the output is safe inside white-space: pre.
      return html`${delimiter}<span part="unit" aria-hidden="true"><span part="value">${this.unitValue(digits, value, unit)}</span><span part="label"><slot name=${unit}><span class="label-stack"><span>${this.unitLabel(locale, value, unit, display)}</span>${widest.map(label => html`<span class="sizer" aria-hidden="true">${label}</span>`)}</span></slot></span></span>`;
    });

    return html`<span part="base" role="timer" aria-label=${resolveAccessibleName(this, this.label) ?? nothing}><span class="sr-only">${phrase}</span>${unitTemplates}</span>`;
  }

  protected override render(): TemplateResult {
    const showFinished = this.finished && this.slots.hasResolved('finished');
    return html`<span part="finished" ?hidden=${!showFinished}><slot name="finished"></slot></span>${showFinished
      ? nothing
      : this.renderTimer()}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-counter': LyraCounter;
  }
}
