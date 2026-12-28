import { html, type PropertyDeclaration, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { bdi } from '../../../internal/bidi.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { decimalPlaces as exactDecimalPlaces, finiteDuration, finiteInteger, finiteNumber } from '../../../internal/numbers.js';
import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import { ownerObserverConstructor } from '../../../internal/slotted-observer.js';
import { styles } from './number-ticker.styles.js';

/** The number style a ticker formats with. */
export type LyraNumberTickerType = 'decimal' | 'currency' | 'percent';
/** How a ticker displays its currency. */
export type LyraNumberTickerCurrencyDisplay = 'symbol' | 'narrowSymbol' | 'code' | 'name';

export interface LyraNumberTickerEventMap {
  'lr-finish': CustomEvent<null>;
}

const DEFAULT_EASING = 'cubic-bezier(0.16, 1, 0.3, 1)';
const TYPES: readonly LyraNumberTickerType[] = ['decimal', 'currency', 'percent'];
const CURRENCY_DISPLAYS: readonly LyraNumberTickerCurrencyDisplay[] = ['symbol', 'narrowSymbol', 'code', 'name'];
const optionalDigits = blankNumberConverter(undefined);

interface NumberFormatCacheEntry {
  readonly locale: string;
  readonly type: LyraNumberTickerType;
  readonly withoutGrouping: boolean;
  readonly currency: string;
  readonly currencyDisplay: LyraNumberTickerCurrencyDisplay;
  readonly minimumIntegerDigits: number | undefined;
  readonly minimumFractionDigits: number | undefined;
  readonly maximumFractionDigits: number | undefined;
  readonly minimumSignificantDigits: number | undefined;
  readonly maximumSignificantDigits: number | undefined;
  readonly startValue: number;
  readonly value: number;
  readonly formatter: Intl.NumberFormat | null;
  readonly negativeZero: string;
  readonly positiveZero: string;
}

interface TickFormatCache {
  readonly shownValue: number;
  readonly shownText: string;
  readonly finalValue: number;
  readonly finalText: string;
  readonly locale: string;
  readonly valueFormatter: ((value: number) => string) | undefined;
  readonly formatterEntry: NumberFormatCacheEntry | undefined;
}

/** Decimal places of a number, ignoring float noise such as 0.1 + 0.2. */
function decimalPlaces(n: number): number {
  return Math.min(20, exactDecimalPlaces(Number(finiteNumber(Number(n), 0).toPrecision(15))));
}

/** Orders an inverted min/max digit pair so Intl never rejects the options. */
function orderedMax(min: number | undefined, max: number | undefined): number | undefined {
  return min !== undefined && max !== undefined ? Math.max(min, max) : max;
}

/**
 * `<lr-number-ticker>` — counts to `value` when it scrolls into view, formatting every frame with
 * `Intl.NumberFormat` in the effective locale. Use it for dashboard figures and landing-page metrics.
 *
 * Under `prefers-reduced-motion: reduce` (or when `duration` is 0) it jumps straight to the final
 * value; reduced motion turning on mid-count settles the run at once.
 *
 * A count settles early: on the first frame whose formatted text equals the formatted final value
 * it shows that value, leaves `:state(counting)` and emits `lr-finish`, instead of repainting the
 * same text until `duration` ends. With the default ease-out curve the last stretch of a count
 * never changes the rounded text, so `lr-finish` arrives when the number visibly stops. An
 * overshooting easing settles the first time its text reaches the final value. A `value` change
 * during a count is not a settle: the count continues from the number shown to the new value. Assistive technology never hears the animation: the counting text is `aria-hidden` and the
 * final value is present in visually hidden text from the start. The first count to the initial
 * value is silent; every `value` change after it is announced once, politely, through the shared
 * light-DOM live region, also when the ticker started on its value and had nothing to count. It renders its start value during SSR and counts after hydration, once it is on screen.
 *
 * @customElement lr-number-ticker
 * @csspart base - The container around the displayed number.
 * @csspart value - The displayed (counting) number.
 * @cssstate counting - Applied while the number is counting.
 * @event lr-finish - The ticker settled on its value: when the shown text first equals the final text
 *   (early settle), and on the instant reduced-motion and zero-duration paths.
 * @status experimental
 * @since 32.1.0
 */
export class LyraNumberTicker extends LyraElement<LyraNumberTickerEventMap> {
  static override styles = [LyraElement.styles, styles];

  /** The number to count to. Changing it after the first run counts on from the number shown. */
  @property({ converter: blankNumberConverter(0) }) value = 0;

  /** The number to count from on the first run and after `restart()`. */
  @property({ attribute: 'start-value', converter: blankNumberConverter(0) }) startValue = 0;

  /** The longest a count takes, in milliseconds. `0` skips the animation. */
  @property({ converter: blankNumberConverter(2000) }) duration = 2000;

  /** Milliseconds to wait before the first run and after `restart()`. Later value changes are not delayed. */
  @property({ converter: blankNumberConverter(0) }) delay = 0;

  /** Any CSS easing function (`linear`, `ease-in-out`, `cubic-bezier()`, `steps()`, `linear()`); an invalid one falls back to the default. */
  @property({ converter: declaredDefaultConverter(DEFAULT_EASING) }) easing = DEFAULT_EASING;

  /** Starts counting right away instead of waiting until the ticker is half visible. Without an IntersectionObserver, counting always starts immediately. */
  @property({ type: Boolean }) eager = false;

  /** The number style: `decimal` (the default), `currency` or `percent`. */
  @property({ converter: declaredDefaultConverter('decimal') }) type: LyraNumberTickerType = 'decimal';

  /** Turns grouping separators off. */
  @property({ type: Boolean, attribute: 'without-grouping' }) withoutGrouping = false;

  /** The ISO 4217 currency code used when `type` is `currency`. */
  @property({ converter: declaredDefaultConverter('USD') }) currency = 'USD';

  /** How a currency is shown: `symbol` (the default), `narrowSymbol`, `code` or `name`. */
  @property({ attribute: 'currency-display', converter: declaredDefaultConverter('symbol') }) currencyDisplay: LyraNumberTickerCurrencyDisplay = 'symbol';

  /** Minimum integer digits, 1-21. */
  // numeric-guard-exempt: resolveNumberFormatter() drops a non-finite count and clamps the rest to 1-21.
  @property({ attribute: 'minimum-integer-digits', converter: optionalDigits }) minimumIntegerDigits?: number;

  /** Minimum fraction digits, 0-100. When only one fraction option is set it is used for both. */
  @property({ attribute: 'minimum-fraction-digits', converter: optionalDigits }) minimumFractionDigits?: number;

  /** Maximum fraction digits, 0-100. When only one fraction option is set it is used for both. */
  @property({ attribute: 'maximum-fraction-digits', converter: optionalDigits }) maximumFractionDigits?: number;

  /** Minimum significant digits, 1-21. */
  @property({ attribute: 'minimum-significant-digits', converter: optionalDigits }) minimumSignificantDigits?: number;

  /** Maximum significant digits, 1-21. */
  @property({ attribute: 'maximum-significant-digits', converter: optionalDigits }) maximumSignificantDigits?: number;

  /** Formats the number instead of `Intl.NumberFormat`; the formatting properties are then ignored. Property only. */
  @property({ attribute: false }) valueFormatter?: (value: number) => string;

  @state() private displayValue: number | null = null;

  private readonly internals = attachInternalsSafely(this);
  // Pre-mounted so the first announcement does not land in a region created in the same task.
  private readonly announcer = new AnnouncementSinkController(this, { eager: ['polite'] });
  private observer?: IntersectionObserver;
  private stopMotionWatch?: () => void;
  private intersecting = false;
  private pending = true;
  private animation?: Animation;
  private readonly frame = new OwnedFrame(this);
  private readonly delayTimer = new OwnedTimeout(this);
  /** When the delay of the current run ends; a value change during the delay keeps it. */
  private delayEnd = 0;
  /** The value of the last settled run; a run that settles on another one is announced. */
  private settledValue?: number;
  private run = 0;
  private numberFormatCache?: NumberFormatCacheEntry;
  private tickFormatCache?: TickFormatCache;

  override requestUpdate(
    name?: PropertyKey,
    oldValue?: unknown,
    options?: PropertyDeclaration,
  ): void {
    if (name === undefined) this.tickFormatCache = undefined;
    super.requestUpdate(name, oldValue, options);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const IntersectionObserverCtor = ownerObserverConstructor(this.ownerDocument, 'IntersectionObserver');
    if (typeof IntersectionObserverCtor === 'function') {
      try {
        // Half the ticker must be visible so a person scrolling to it sees the count.
        const observer: IntersectionObserver = new IntersectionObserverCtor(
          entries => {
            if (!this.isConnected || observer !== this.observer) return;
            const entry = entries[entries.length - 1];
            if (!entry) return;
            this.intersecting = entry.intersectionRatio >= 0.5;
            // Before the first update, firstUpdated() starts the run so hydration sees the start value.
            if (this.intersecting && this.pending && this.hasUpdated) this.start();
          },
          { threshold: 0.5 },
        );
        this.observer = observer;
        observer.observe(this);
      } catch {
        // An unusable observer behaves like a missing one: the ticker starts without waiting.
        this.observer?.disconnect();
        this.observer = undefined;
      }
    }
    this.stopMotionWatch = observeReducedMotion(this, reduced => {
      if (reduced && this.animation) void this.finish();
    });
    // An eager ticker that was interrupted resumes without waiting to be seen.
    if (this.canStart && this.pending && this.hasUpdated) this.start();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.observer?.disconnect();
    this.observer = undefined;
    this.stopMotionWatch?.();
    this.stopMotionWatch = undefined;
    this.intersecting = false;
    this.run++;
    // An interrupted run resumes on reconnect; a finished ticker stays finished.
    if (this.animation || this.finishing) this.pending = true;
    this.stop();
  }

  protected override firstUpdated(changed: PropertyValues<this>): void {
    super.firstUpdated(changed);
    if (this.canStart) this.startSoon();
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (changed.has('eager') && changed.get('eager') !== undefined && this.pending && this.canStart) this.startSoon();
    if (!changed.has('value') || changed.get('value') === undefined) return;
    this.pending = true;
    // A run in progress picks up the new value even off screen.
    if (this.canStart || this.animation) this.startSoon(true);
  }

  private get canStart(): boolean {
    return this.isConnected && (this.eager || this.intersecting || !this.observer);
  }

  /** Starts after the current update: a run writes `displayValue`, which must not re-enter `updated()`. */
  private startSoon(allowRunning = false): void {
    const run = this.run;
    void Promise.resolve().then(() => {
      if (run === this.run && this.pending && (this.canStart || (allowRunning && Boolean(this.animation)))) this.start();
    });
  }

  /** Plays the count again from `startValue` to `value`. */
  restart(): void {
    this.run++;
    this.stop();
    this.tickFormatCache = undefined;
    this.displayValue = null;
    this.pending = true;
    if (this.canStart) this.start();
  }

  private start(): void {
    const from = finiteNumber(this.displayValue ?? this.startValue, 0);
    const to = finiteNumber(this.value, 0);
    // The delay applies only when counting from the start value, and once per run.
    let delay = 0;
    if (this.displayValue === null) {
      const now = performance.now();
      delay = this.animation ? Math.max(0, this.delayEnd - now) : finiteDuration(this.delay, 0, 0);
      this.delayEnd = now + delay;
    }
    const duration = finiteDuration(this.duration, 2000, 0);

    this.stop();
    this.pending = false;
    if (prefersReducedMotion(this) || !(duration > 0) || from === to || typeof this.animate !== 'function') {
      void this.finish();
      return;
    }

    const options = { duration, delay, fill: 'both' } as const;
    let animation: Animation;
    try {
      animation = this.animate(null, { ...options, easing: this.easing });
    } catch {
      try {
        animation = this.animate(null, { ...options, easing: DEFAULT_EASING });
      } catch {
        void this.finish();
        return;
      }
    }
    this.animation = animation;
    let finalText = this.format(to);
    let finalLocale = this.effectiveLocale;
    let finalValueFormatter = this.valueFormatter;
    let finalFormatEntry = typeof this.valueFormatter === 'function' ? undefined : this.numberFormatCache;
    let shownText: string | undefined;
    void animation.finished.then(
      () => {
        if (this.animation === animation) void this.finish();
      },
      () => undefined,
    );
    const tick = (): void => {
      const time = Number(animation.currentTime);
      if (animation.playState === 'finished' || animation.playState === 'idle' || time >= delay + duration) {
        void this.finish();
        return;
      }
      // displayValue stays null through the delay so an interrupted run keeps its delay; the
      // delay itself waits on one timeout rather than a frame loop.
      if (!(time >= delay)) {
        const wait = finiteDuration(delay - finiteNumber(time, 0), delay, 0);
        this.delayTimer.schedule(wait, () => this.frame.schedule(tick));
        return;
      }
      const progress = finiteNumber(Number(animation.effect?.getComputedTiming().progress ?? 0), 0);
      const span = to - from;
      // Opposite-sign endpoints near the number limits overflow the span; interpolate by weights,
      // and saturate overshooting easings that exceed finite number bounds.
      const raw = Number.isFinite(span) ? from + span * progress : from * (1 - progress) + to * progress;
      const shown = Number.isFinite(raw) ? raw : raw > 0 ? Number.MAX_VALUE : -Number.MAX_VALUE;
      const locale = this.effectiveLocale;
      if (
        finalLocale !== locale ||
        finalValueFormatter !== this.valueFormatter ||
        (typeof this.valueFormatter !== 'function' &&
          (!finalFormatEntry || !this.matchesFormatEntry(finalFormatEntry, locale)))
      ) {
        finalText = this.format(to);
        finalLocale = locale;
        finalValueFormatter = this.valueFormatter;
        finalFormatEntry = typeof this.valueFormatter === 'function' ? undefined : this.numberFormatCache;
        shownText = undefined;
      }
      const text = this.format(shown);
      // Early settle: once the formatted text equals the final text, the remaining frames would
      // repaint the same string, so the run ends now instead of at the full duration.
      if (text === finalText) {
        this.tickFormatCache = {
          shownValue: to,
          shownText: finalText,
          finalValue: to,
          finalText,
          locale,
          valueFormatter: finalValueFormatter,
          formatterEntry: finalFormatEntry,
        };
        void this.finish();
        return;
      }
      setCustomState(this.internals, 'counting', true);
      // Only a frame that changes the visible text needs a render.
      if (text !== shownText) {
        shownText = text;
        this.tickFormatCache = {
          shownValue: shown,
          shownText: text,
          finalValue: to,
          finalText,
          locale,
          valueFormatter: finalValueFormatter,
          formatterEntry: finalFormatEntry,
        };
        this.displayValue = shown;
      }
      this.frame.schedule(tick);
    };
    tick();
  }

  /** The final value is rendering; the end of the run is not reported yet. */
  private finishing = false;

  private async finish(): Promise<void> {
    this.stop();
    const run = ++this.run;
    this.finishing = true;
    this.displayValue = finiteNumber(this.value, 0);
    await this.updateComplete;
    // A newer run started while rendering, or the element left the page.
    if (run !== this.run || !this.isConnected || this.animation || this.pending) return;
    this.finishing = false;
    // Announce before the event so a listener that changes the value cannot change what is spoken.
    const settled = this.displayValue ?? 0;
    if (this.settledValue !== undefined && settled !== this.settledValue) this.announcer.announcePolite(this.format(settled));
    this.settledValue = settled;
    this.emit('lr-finish', null);
  }

  private stop(): void {
    this.finishing = false;
    this.frame.cancel();
    this.delayTimer.cancel();
    setCustomState(this.internals, 'counting', false);
    const animation = this.animation;
    this.animation = undefined;
    animation?.cancel();
  }

  private matchesFormatEntry(entry: NumberFormatCacheEntry, locale: string): boolean {
    return (
      entry.locale === locale &&
      entry.type === this.type &&
      entry.withoutGrouping === Boolean(this.withoutGrouping) &&
      entry.currency === this.currency &&
      entry.currencyDisplay === this.currencyDisplay &&
      Object.is(entry.minimumIntegerDigits, this.minimumIntegerDigits) &&
      Object.is(entry.minimumFractionDigits, this.minimumFractionDigits) &&
      Object.is(entry.maximumFractionDigits, this.maximumFractionDigits) &&
      Object.is(entry.minimumSignificantDigits, this.minimumSignificantDigits) &&
      Object.is(entry.maximumSignificantDigits, this.maximumSignificantDigits) &&
      Object.is(entry.startValue, this.startValue) &&
      Object.is(entry.value, this.value)
    );
  }

  private resolveNumberFormatter(): NumberFormatCacheEntry {
    const locale = this.effectiveLocale;
    if (this.numberFormatCache && this.matchesFormatEntry(this.numberFormatCache, locale)) {
      return this.numberFormatCache;
    }
    const type = TYPES.includes(this.type) ? this.type : 'decimal';
    const digit = (value: number | undefined, min: number, max: number): number | undefined =>
      value === undefined || !Number.isFinite(value) ? undefined : finiteInteger(value, min, min, max);
    const minFraction = digit(this.minimumFractionDigits, 0, 100);
    const maxFraction = orderedMax(minFraction, digit(this.maximumFractionDigits, 0, 100));
    const minSignificant = digit(this.minimumSignificantDigits, 1, 21);
    const maxSignificant = orderedMax(minSignificant, digit(this.maximumSignificantDigits, 1, 21));
    // Plain decimals keep a steady number of places while counting so the width does not jitter.
    const steady =
      type === 'decimal' &&
      minFraction === undefined &&
      maxFraction === undefined &&
      minSignificant === undefined &&
      maxSignificant === undefined
        ? Math.max(decimalPlaces(this.startValue), decimalPlaces(this.value))
        : undefined;
    const options: Intl.NumberFormatOptions = {
      style: type,
      useGrouping: this.withoutGrouping ? false : undefined,
      minimumIntegerDigits: digit(this.minimumIntegerDigits, 1, 21),
      minimumFractionDigits: steady ?? minFraction ?? maxFraction,
      maximumFractionDigits: steady ?? maxFraction ?? minFraction,
      minimumSignificantDigits: minSignificant,
      maximumSignificantDigits: maxSignificant,
    };
    if (type === 'currency') {
      options.currency = (typeof this.currency === 'string' && this.currency.trim()) || 'USD';
      options.currencyDisplay = CURRENCY_DISPLAYS.includes(this.currencyDisplay) ? this.currencyDisplay : 'symbol';
    }
    let formatter: Intl.NumberFormat | null = null;
    let negativeZero = '';
    let positiveZero = '';
    try {
      formatter = getNumberFormat(locale, options);
      negativeZero = formatter.format(-0);
      positiveZero = formatter.format(0);
    } catch {
      formatter = null;
    }
    const entry: NumberFormatCacheEntry = {
      locale,
      type: this.type,
      withoutGrouping: Boolean(this.withoutGrouping),
      currency: this.currency,
      currencyDisplay: this.currencyDisplay,
      minimumIntegerDigits: this.minimumIntegerDigits,
      minimumFractionDigits: this.minimumFractionDigits,
      maximumFractionDigits: this.maximumFractionDigits,
      minimumSignificantDigits: this.minimumSignificantDigits,
      maximumSignificantDigits: this.maximumSignificantDigits,
      startValue: this.startValue,
      value: this.value,
      formatter,
      negativeZero,
      positiveZero,
    };
    this.numberFormatCache = entry;
    return entry;
  }

  private matchesTickFormatCache(): boolean {
    const cache = this.tickFormatCache;
    if (!cache) return false;
    const locale = this.effectiveLocale;
    if (cache.locale !== locale || cache.valueFormatter !== this.valueFormatter) return false;
    if (typeof this.valueFormatter === 'function') return true;
    return cache.formatterEntry !== undefined && this.matchesFormatEntry(cache.formatterEntry, locale);
  }

  private format(n: number): string {
    if (!Number.isFinite(n)) return '';
    try {
      if (typeof this.valueFormatter === 'function') return String(this.valueFormatter(n));
      const resolved = this.resolveNumberFormatter();
      if (!resolved.formatter) return '';
      const text = resolved.formatter.format(n);
      // Negative zero, or a small negative number that rounds to zero, would print "-0"; show plain zero.
      return (n < 0 || Object.is(n, -0)) && text === resolved.negativeZero ? resolved.positiveZero : text;
    } catch {
      // Invalid options or a throwing formatter render nothing instead of throwing every frame.
      return '';
    }
  }

  protected override render(): TemplateResult {
    const shownValue = finiteNumber(this.displayValue ?? this.startValue, 0);
    const finalValue = finiteNumber(this.value, 0);
    const cached = this.matchesTickFormatCache() ? this.tickFormatCache : undefined;
    const final = cached && Object.is(cached.finalValue, finalValue) ? cached.finalText : this.format(finalValue);
    const shown = Object.is(shownValue, finalValue)
      ? final
      : cached && Object.is(cached.shownValue, shownValue)
        ? cached.shownText
        : this.format(shownValue);
    // Settled: the number is rendered once so selecting and copying never duplicates it.
    if (shown === final) return html`<span part="base"><span part="value">${bdi(final)}</span></span>`;
    // No whitespace between the spans so the output is safe inside white-space: pre.
    return html`<span part="base"><span part="value" aria-hidden="true">${bdi(shown)}</span><span class="sr-only">${final}</span></span>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-number-ticker': LyraNumberTicker;
  }
}
