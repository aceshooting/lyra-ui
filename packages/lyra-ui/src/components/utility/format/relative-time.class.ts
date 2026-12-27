import { declaredDefaultConverter } from '../../../internal/converters.js';
import { readServerTime, type ServerTime } from './server-time.js';
import { html, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { bdi } from '../../../internal/bidi.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styles } from './format.styles.js';
import { getRelativeTimeFormat } from '../../../internal/intl-cache.js';
import { resolveActiveOrExplicitLocale } from '../../../internal/localization-runtime-core.js';
import { finiteDuration } from '../../../internal/numbers.js';
import {
  relativeTimeFormatOptions,
  dateSourceConverter,
  formatWithFallbacks,
  resolveDateSource,
  relativeTimeDivisor,
  resolveRelativeTimeState,
  RELATIVE_TIME_UNITS,
  type LyraFormatDisplay,
  type LyraRelativeTimeNumeric,
  type LyraRelativeTimeUnit,
} from './format-options.js';

export type {
  LyraFormatDisplay as RelativeTimeFormat,
  LyraRelativeTimeNumeric,
  LyraRelativeTimeUnit,
} from './format-options.js';

/**
 * `<lr-relative-time>` — locale-aware relative time that can refresh automatically. Numeric
 * `date` attributes are epoch milliseconds, matching numeric property assignment; nonnumeric
 * attributes remain date strings.
 *
 * @customElement lr-relative-time
 * @status stable
 * @since 4.0.0
 */
export class LyraRelativeTime extends LyraElement {
  static override styles = [LyraElement.styles, styles];
  /** Construction-time instant by default. Removing the date attribute restores that instant. */
  @property({ converter: dateSourceConverter, useDefault: true }) date: string | number | Date = new Date();
  /** Unit of the relative phrase (`'second'` through `'year'`); `'auto'` (default) picks the largest fitting unit. */
  @property({ converter: declaredDefaultConverter('auto') }) unit: LyraRelativeTimeUnit | 'auto' = 'auto';
  /** Phrase style passed to `Intl.RelativeTimeFormat` as `style`: `'long'` (default), `'short'` or `'narrow'`. */
  @property({ converter: declaredDefaultConverter('long') }) format: LyraFormatDisplay = 'long';
  /** Whether to always use numbers (`'always'`) or allow phrases such as "yesterday" (`'auto'`, the default). */
  @property({ converter: declaredDefaultConverter('auto') }) numeric: LyraRelativeTimeNumeric = 'auto';
  /** When set, the text refreshes itself at the moment the displayed phrase would change. Off by default. */
  @property({ type: Boolean, attribute: 'sync' }) sync = false;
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

  private timer?: number;
  private timerOwner?: Window;
  private timerDocument?: Document;
  private timerGeneration = 0;
  override connectedCallback(): void {
    super.connectedCallback();
    // The first update schedules the initial refresh; a reconnect has no update of its own, and the
    // phrase can have changed while the element was away.
    if (!this.hasUpdated) return;
    if (this.sync) this.requestUpdate();
    this.schedule();
  }
  override disconnectedCallback(): void {
    this.clearTimer();
    super.disconnectedCallback();
  }
  override adoptedCallback(): void {
    super.adoptedCallback();
    this.clearTimer();
  }
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (
      changed.has('sync') ||
      changed.has('date') ||
      changed.has('locale') ||
      changed.has('unit') ||
      changed.has('format') ||
      changed.has('numeric')
    )
      this.schedule();
  }

  private schedule(): void {
    this.clearTimer();
    if (!this.sync || !this.isConnected) return;
    const ownerDocument = this.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    if (!ownerWindow) return;
    const state = this.relativeState();
    if (!state) return;

    // `Math.round()` changes when the decreasing target delta crosses `(value - .5) * unit`.
    // Wake at that exact boundary, then also account for an
    // auto-selected unit changing (e.g. 1 day -> 23 hours) before the rounded day value would.
    const divisor = relativeTimeDivisor(state.selected);
    const roundedBoundary = state.seconds - (state.value - 0.5) * divisor;
    const candidates = [roundedBoundary];
    // A positive zero still reads as future ("in 0 days" under numeric="always") and turns into a
    // negative zero ("0 days ago") when the target instant passes, long before the next rounding step.
    if (Object.is(state.value, 0)) candidates.push(state.seconds);
    if (state.requestedUnit === 'auto') {
      const index = RELATIVE_TIME_UNITS.indexOf(state.selected);
      const magnitude = Math.abs(state.seconds);
      if (state.seconds >= 0 && state.selected !== 'second') {
        candidates.push(magnitude - divisor);
      } else if (state.seconds < 0 && index > 0) {
        candidates.push(relativeTimeDivisor(RELATIVE_TIME_UNITS[index - 1]!) - magnitude);
      }
    }
    // At a future unit threshold the larger unit still wins at equality. Keep zero so
    // the minimum delay wakes just after that threshold rather than at the next rounding step.
    const secondsUntilChange = Math.min(...candidates.filter((candidate) => candidate >= 0));
    const delay = finiteDuration(secondsUntilChange * 1000, 1000, 20);
    const generation = this.timerGeneration;
    const handle = ownerWindow.setTimeout(() => {
      if (
        this.timer !== handle ||
        this.timerOwner !== ownerWindow ||
        this.timerDocument !== ownerDocument ||
        this.timerGeneration !== generation ||
        !this.isConnected ||
        this.ownerDocument !== ownerDocument
      ) {
        return;
      }
      this.timer = undefined;
      this.timerOwner = undefined;
      this.timerDocument = undefined;
      this.requestUpdate();
      this.schedule();
    }, delay);
    this.timer = handle;
    this.timerOwner = ownerWindow;
    this.timerDocument = ownerDocument;
  }

  private clearTimer(): void {
    this.timerGeneration += 1;
    if (this.timer !== undefined) this.timerOwner?.clearTimeout(this.timer);
    this.timer = undefined;
    this.timerOwner = undefined;
    this.timerDocument = undefined;
  }

  private relativeState():
    | {
        target: number;
        seconds: number;
        requestedUnit: LyraRelativeTimeUnit | 'auto';
        selected: LyraRelativeTimeUnit;
        value: number;
      }
    | undefined {
    const target = resolveDateSource(this.date)?.getTime();
    if (target === undefined) return undefined;
    const seconds = (target - Date.now()) / 1000;
    return { target, ...resolveRelativeTimeState(seconds, this.unit) };
  }

  private relative(): { text: string; target: number } | undefined {
    const state = this.relativeState();
    if (!state) return undefined;
    const options = relativeTimeFormatOptions(this.format, this.numeric);
    const safest: Intl.RelativeTimeFormatOptions = { numeric: 'auto', style: 'long' };
    const text = formatWithFallbacks(this.effectiveLocale, [options, safest], (locale, attempt) =>
      getRelativeTimeFormat(resolveActiveOrExplicitLocale(locale), attempt).format(state.value, state.selected),
    );
    return text === undefined ? undefined : { text, target: state.target };
  }

  override render(): TemplateResult {
    const relative = this.relative();
    return relative
      ? html`<time datetime=${this.serverTime?.datetime ?? new Date(relative.target).toISOString()}>${bdi(this.serverTime?.text ?? relative.text)}</time>`
      : html``;
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'lr-relative-time': LyraRelativeTime;
  }
}
