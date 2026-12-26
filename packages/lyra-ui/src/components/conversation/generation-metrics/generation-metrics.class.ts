import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { bdi } from '../../../internal/bidi.js';
import { stopIcon } from '../../../internal/icons.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteCount, finiteRange } from '../../../internal/numbers.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { normalizeAgentTerminalStatus } from '../../../internal/shared-unions.js';
import { styles } from './generation-metrics.styles.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { OwnedInterval } from '../../../internal/owned-timer.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_elapsedMinutesSecondsTemplate, LYRA_DEFAULT_generationStatusElapsedSeconds, LYRA_DEFAULT_generationStatusThroughput, LYRA_DEFAULT_generationStatusTokens, LYRA_DEFAULT_stopGenerating } from '../../../internal/default-strings/conversation.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

type FormattedElapsed =
  | { kind: 'seconds'; values: { seconds: string } }
  | { kind: 'minutes'; values: { minutes: string; seconds: string } };

/** `4200` produces a localized seconds message; `65000` produces a localized
 *  minutes-and-seconds message. Sub-minute durations get one
 *  decimal place of seconds (the common case: most single generations finish
 *  in single-digit seconds, where whole-second precision would look static
 *  between ticks); once a full minute is reached, `"Xm Ys"` reads better than
 *  a fractional-minute or a 3-4 digit seconds count. The `59.95` cutoff (not
 *  a plain `60`) exists so a value that *rounds* to `"60.0s"` at one-decimal
 *  precision is displayed as `"1m 0s"` instead -- without it, the two
 *  branches could each independently round the same instant to a different
 *  minute. Returning a tagged payload lets `render()` branch onto literal
 *  message keys while keeping all library-owned words and punctuation inside
 *  the localized template. */
function formatElapsed(ms: number, locale: string): FormattedElapsed {
  const totalSeconds = Math.max(0, ms) / 1000;
  if (totalSeconds < 59.95) {
    const seconds = getNumberFormat(locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(Math.round(totalSeconds * 10) / 10);
    return { kind: 'seconds', values: { seconds } };
  }
  const wholeSeconds = Math.round(totalSeconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const seconds = wholeSeconds % 60;
  const numberFormat = getNumberFormat(locale, { maximumFractionDigits: 0 });
  return {
    kind: 'minutes',
    values: { minutes: numberFormat.format(minutes), seconds: numberFormat.format(seconds) },
  };
}

function normalizeStartedAt(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  // Clamped to non-negative -- any finite epoch-ms instant is otherwise accepted as-is (no
  // upper bound: a slightly future, clock-skewed timestamp is still a real instant); only a
  // negative value (nonsensical for "when generation began") is floored to 0.
  return finiteRange(value, value, 0);
}

/** Locale-formats a token count after applying the component's documented
 *  non-negative integer normalization. */
function formatTokenCount(count: number, locale: string): { rounded: number; formatted: string } {
  const rounded = Math.max(0, Math.round(count));
  return { rounded, formatted: getNumberFormat(locale).format(rounded) };
}

/** `27.4` -> `"27"`; `3.2` -> `"3.2"`. Same shape as this file's
 *  `formatElapsed`/`<lr-tool-call-chip>`'s `formatDuration`: the low end of
 *  the range (where a whole-number rounding would flatten every early
 *  reading to the same "0" or "1") gets one decimal place, while anything at
 *  or above 10 tok/s rounds to a whole number, which is plenty precise for a
 *  live-updating throughput figure. The caller interpolates the result into
 *  the complete localized throughput message. */
function formatThroughput(value: number, locale: string): string {
  const clamped = Math.max(0, value);
  const rounded = clamped < 10 ? Math.round(clamped * 10) / 10 : Math.round(clamped);
  return getNumberFormat(locale, { maximumFractionDigits: clamped < 10 ? 1 : 0 }).format(rounded);
}

export interface LyraGenerationMetricsEventMap {
  'lr-stop': CustomEvent<null>;
}

export type GenerationMetricsStatus = 'idle' | 'running' | 'complete';
export type GenerationMetricsStatusInput = GenerationMetricsStatus | 'success' | 'done' | 'completed';

const BASE_GENERATION_METRICS_STATUS = literalSetConverter<GenerationMetricsStatus>(
  ['idle', 'running', 'complete'],
  'idle',
);
const normalizeGenerationMetricsStatus = (value: unknown): GenerationMetricsStatus =>
  normalizeAgentTerminalStatus(value) === 'success' ? 'complete' : BASE_GENERATION_METRICS_STATUS.normalize(value);
const GENERATION_METRICS_STATUS = Object.freeze({
  fromAttribute: normalizeGenerationMetricsStatus,
  toAttribute: normalizeGenerationMetricsStatus,
  normalize: normalizeGenerationMetricsStatus,
  normalizeReflected(host: Element, attribute: string, value: unknown): GenerationMetricsStatus {
    const normalized = normalizeGenerationMetricsStatus(value);
    if (host.hasAttribute(attribute) && host.getAttribute(attribute) !== normalized) {
      host.setAttribute(attribute, normalized);
    }
    return normalized;
  },
});
/**
 * `<lr-generation-metrics>` — a compact, ticking status readout shown
 * alongside an in-progress AI response: elapsed time, token count, and
 * token-throughput, plus a built-in Stop button. Renders as e.g.
 * `12.3s · 340 tokens · 27 tok/s [Stop]`.
 *
 * This is deliberately a *different* concern than the already-landed
 * `<lr-stream-status>`: that component is about transport/connection
 * health (idle/connecting/streaming/stalled, heartbeat-aware stall
 * detection), while this one is a user-facing metrics readout for a
 * generation that both components' hosts typically already know is
 * healthily in progress. Neither imports or depends on the other, and a
 * consumer building a full generation UI is expected to compose both side by
 * side rather than pick one.
 *
 * `status="running"` drives an internal ~1s `setInterval` ticker that recomputes the
 * elapsed-time display (a plain interval is sufficient here -- unlike
 * `<lr-stream-status>`'s stall timer, this never needs to be armed with a
 * precise deadline, only to refresh a display roughly once a second). The
 * elapsed clock's start instant is `started-at` when set (an epoch-ms
 * timestamp -- lets a host that already knows exactly when generation began,
 * e.g. from its own request-dispatch timestamp, feed that in directly and
 * survive this component being created slightly later than that instant);
 * when `started-at` is unset, this component captures `Date.now()` when
 * `status` enters `running`. Entering `complete` clears the ticker and freezes
 * the elapsed summary; entering `idle` clears it and resets the readout to
 * zero. This keeps never-started and completed generations distinct.
 *
 * `tokens-per-second`, when the host supplies a finite value directly (e.g. from its own
 * smoothed/windowed rate calculation), is clamped to zero or above and used. Non-finite values
 * are treated as omitted. When omitted,
 * this component derives a live figure itself from `token-count` divided by
 * elapsed seconds -- but only once at least one full second of elapsed time
 * has accumulated, since dividing by a sub-second elapsed window can produce
 * wildly-swinging, misleading early readings (e.g. 3 tokens in 40ms reading
 * as "75 tok/s"). A host that wants a stable figure from the very first tick
 * should supply `tokens-per-second` itself. The tokens segment and the
 * throughput segment are independently optional: either, both, or neither
 * may render depending on what's available, per each property's own doc.
 *
 * Accessibility: this readout ticks roughly once per second while running,
 * which is exactly the kind of high-frequency update
 * `<lr-live-region>`/`Announcer` (`../../internal/announcer.js`) exists to
 * *prevent* from being read aloud verbatim -- routing a per-second numeric
 * tick through even a throttled announcer would still narrate a new number
 * to a screen-reader user roughly once every throttle window for as long as
 * generation runs, which is noise, not information. This component
 * therefore carries no `role="status"`/`aria-live` of its own and never
 * announces anything; a host that wants generation-start/-end announced
 * should pair this with something that announces state *transitions* (e.g.
 * `<lr-typing-indicator>`'s mount-time announcement), not this ticking
 * readout. The one genuinely actionable, infrequent control here -- the Stop
 * button -- gets a normal, always-present `aria-label`, no different from
 * any other icon-only button in this library.
 *
 * @customElement lr-generation-metrics
 * @event lr-stop - The built-in Stop button was activated while enabled and running. No detail payload.
 * @csspart base - The root inline layout container; takes focus from a focused Stop button that unmounts.
 * @csspart elapsed - The elapsed-time segment, e.g. `"12.3s"`. Always rendered (reads `"0.0s"` while idle).
 * @csspart tokens - The token-count segment, e.g. `"340 tokens"`. Only rendered when `token-count` is set.
 * @csspart throughput - The throughput segment, e.g. `"27 tok/s"`. Only rendered when a value is available (host-supplied or derived; see the class doc).
 * @csspart stop-button - The built-in Stop button. Only rendered while `status="running"` and `without-stop` is unset.
 * @cssprop --lr-icon-button-bg - Resting background of the Stop button.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the Stop button.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the Stop button.
 * @cssprop --lr-icon-button-border - Resting border of the Stop button.
 * @cssprop --lr-icon-button-active-border - Pressed border of the Stop button.
 * @cssprop --lr-icon-button-hover-border - Hover border of the Stop button.
 * @cssprop --lr-icon-button-color - Resting foreground of the Stop button.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the Stop button.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the Stop button.
 * @cssprop --lr-icon-button-radius - Corner radius of the Stop button.
 * @status stable
 * @since 9.0.0
 */
export class LyraGenerationMetrics extends LyraElement<LyraGenerationMetricsEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    elapsedMinutesSecondsTemplate: LYRA_DEFAULT_elapsedMinutesSecondsTemplate,
    generationStatusElapsedSeconds: LYRA_DEFAULT_generationStatusElapsedSeconds,
    generationStatusThroughput: LYRA_DEFAULT_generationStatusThroughput,
    generationStatusTokens: LYRA_DEFAULT_generationStatusTokens,
    stopGenerating: LYRA_DEFAULT_stopGenerating,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  private _status: GenerationMetricsStatus = 'idle';

  /** Generation lifecycle. `idle` is never-started/reset, `running` ticks and permits Stop, and
   *  `complete` freezes the final metrics. `success`, `done` and `completed` normalize to
   *  `complete`; invalid attribute or JavaScript writes fail closed to
   *  `idle`. */
  @property({ reflect: true, converter: GENERATION_METRICS_STATUS })
  get status(): GenerationMetricsStatus {
    return this._status;
  }
  set status(next: GenerationMetricsStatusInput) {
    const normalized = GENERATION_METRICS_STATUS.normalizeReflected(this, 'status', next);
    const old = this._status;
    if (old === normalized) return;
    this._status = normalized;
    this.requestUpdate('status', old);
  }

  /** Epoch-ms timestamp of when generation began. Optional -- when unset (or
   *  when set to a value that fails to parse as a finite number, e.g. an
   *  ISO-8601 date string) while `status` is `running`, this component captures
   *  the current time itself the moment `status` becomes `running` and counts
   *  from there instead (see the class doc). */
  // numeric-guard-exempt: normalizeStartedAt() drops non-finite values and clamps negatives before use.
  @property({ converter: blankNumberConverter(undefined), attribute: 'started-at' }) startedAt?: number | undefined;

  /** Running token count so far. Finite values are rounded to a non-negative integer; unset or
   *  non-finite values omit the `tokens` segment entirely. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'token-count' }) tokenCount?: number | undefined;

  /** Host-computed tokens/sec figure. Finite values are clamped to zero or above; unset and
   *  non-finite values fall back to a derived `token-count / elapsed-seconds` rate once at least
   *  one second has elapsed. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'tokens-per-second' }) tokensPerSecond?: number;

  /** Hides the built-in Stop button. */
  @property({ type: Boolean, attribute: 'without-stop' }) withoutStop = false;

  // Recomputed on activation and on every ~1s tick; frozen (not reset) once
  // `status` becomes complete -- see the class doc's "ticker" paragraph.
  @state() private elapsedMs = 0;

  private stopFocused = false;
  private readonly tickTimer = new OwnedInterval(this);

  // Only ever set/read while `startedAt` is unset -- see the class doc.
  private fallbackStartMs?: number;

  constructor() {
    super();
    // The accessor's private backing field does not pass through Lit's field initializer, so seed
    // the default reflected `status="idle"` value explicitly.
    this.requestUpdate('status', undefined);
  }

  // A re-parenting host (e.g. a virtualized/reordering list) disconnects and
  // reconnects this element without ever changing `status` -- `willUpdate`/
  // `updated` only react to *changes* of `status`, so with no override here
  // a still-running element would come back with `disconnectedCallback`'s
  // cleared ticker never restarted, freezing the readout even though
  // `status` (still `running`) says generation is ongoing. Restarting from
  // `computeElapsedMs()` (rather than resuming a stale in-flight interval)
  // matches how `startTicker()` already re-baselines on every fresh start.
  override connectedCallback(): void {
    super.connectedCallback();
    if (this.status === 'running') {
      this.elapsedMs = this.computeElapsedMs();
      this.startTicker();
    }
  }

  override disconnectedCallback(): void {
    this.stopTicker();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.stopTicker();
    if (this.isConnected && this.status === 'running') this.startTicker();
  }

  // Recomputing `elapsedMs` here (rather than in `updated()`) matters: Lit
  // runs `willUpdate()` *before* render, as part of the same update pass, so
  // a property set here is picked up by this same render with no extra
  // cycle. Setting a reactive property from inside `updated()` instead would
  // schedule a *second* update after the first has already completed (Lit
  // warns about exactly this in dev mode) -- meaning a caller doing
  // `el.status = 'running'; await el.updateComplete;` would still observe the
  // stale pre-activation `elapsedMs` once that first promise resolves.
  //
  // `changed.has('status')` fires on the very first update too when the
  // element mounts already `running` (the parsed-attribute/property value
  // differs from the `idle` field-initializer default that was seen first)
  // -- same mechanism `<lr-stream-status>`'s `onPhaseChanged` relies on to
  // arm its stall timer on a `phase="streaming"` mount, so mounting this
  // component already running correctly seeds `elapsedMs` with no separate
  // first-update special case needed.
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.stopFocused = shadowFocusTarget(this)?.getAttribute('part') === 'stop-button';
    this.seedFirstRenderState(() => {
      this.clockReady = true;
      // Reached after hydration: the browser's own clock takes over from the server's zero reading.
      if (this.hasUpdated && this.status === 'running') this.elapsedMs = this.computeElapsedMs();
    });
    if (changed.has('status')) {
      if (this.status === 'running') {
        this.fallbackStartMs = this.validStartedAt == null ? Date.now() : undefined;
        this.elapsedMs = this.computeElapsedMs();
      } else if (this.status === 'complete' && changed.get('status') === 'running') {
        // Freeze the final reading at the instant the run completes, not at the last 1s tick.
        // If `startedAt` was cleared in the same update as `status = 'complete'`, resolve from the
        // previous valid `startedAt` before keeping the last recorded reading.
        const start =
          this.validStartedAt ??
          this.fallbackStartMs ??
          normalizeStartedAt(changed.get('startedAt'));
        if (start != null) this.elapsedMs = Math.max(0, Date.now() - start);
        this.fallbackStartMs = undefined;
      } else if (this.status === 'idle') {
        this.fallbackStartMs = undefined;
        this.elapsedMs = 0;
      }
    } else if (this.status === 'running' && changed.has('startedAt')) {
      // A `started-at` that arrives (or changes) mid-generation should
      // immediately re-baseline the displayed elapsed time rather than wait
      // up to ~1s for the next tick.
      if (this.validStartedAt == null) {
        // Preserve the elapsed duration accumulated against the prior valid clock while switching
        // to the fallback clock, instead of resetting to zero and leaving no fallback to tick.
        this.fallbackStartMs = Date.now() - this.elapsedMs;
      } else {
        this.fallbackStartMs = undefined;
      }
      this.elapsedMs = this.computeElapsedMs();
    }
  }

  // Starting/stopping the interval is a genuine side effect (not a reactive-
  // property write), so it belongs in `updated()`, unlike the `elapsedMs`
  // computation above.
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('status')) {
      if (this.status === 'running') this.startTicker();
      else this.stopTicker();
    }
    if (this.stopFocused && !this.renderRoot.querySelector('[part="stop-button"]')) {
      this.renderRoot.querySelector<HTMLElement>('[part="base"]')?.focus();
    }
  }

  private startTicker(): void {
    this.stopTicker();
    if (!this.isConnected || this.status !== 'running') return;
    // Setting `elapsedMs` here (unlike inside `updated()`, see that method's
    // doc) is fine: an interval callback is a wholly separate future task,
    // not a continuation of an in-progress Lit update, so this starts a
    // normal, self-contained update cycle rather than a same-tick "second
    // update" scheduled mid-render.
    this.tickTimer.schedule(1000, () => {
      if (this.status !== 'running') return;
      this.elapsedMs = this.computeElapsedMs();
    });
  }

  private stopTicker(): void {
    this.tickTimer.cancel();
  }

  // `startedAt` is host-supplied and, unlike `tokenCount`/`tokensPerSecond`
  // (both already guarded at their read sites), had no `Number.isFinite`
  // check of its own -- a non-numeric `started-at` attribute (e.g. an
  // ISO-8601 date string that failed the `type: Number` conversion, landing
  // as `NaN`) would flow straight into `Date.now() - start`, permanently
  // rendering the literal text "NaNm NaNs" with no fallback or recovery.
  // Treating an invalid value the same as "unset" here restores this
  // property's own documented fallback-clock behavior instead.
  private get validStartedAt(): number | undefined {
    return normalizeStartedAt(this.startedAt);
  }

  /** False on a server and while its markup hydrates: a running clock reads zero until a browser
   *  can time it, because server and browser would otherwise render different readings. */
  private clockReady = false;

  private computeElapsedMs(): number {
    if (!this.clockReady) return 0;
    const start = this.validStartedAt ?? this.fallbackStartMs;
    return start == null ? 0 : Math.max(0, Date.now() - start);
  }

  /** `tokenCount` normalized to a finite, non-negative integer -- `undefined` while unset or
   *  non-finite (the `tokens` segment is omitted entirely; see the class doc). */
  private get validTokenCount(): number | undefined {
    if (this.tokenCount == null || !Number.isFinite(this.tokenCount)) return undefined;
    return finiteCount(Math.round(this.tokenCount));
  }

  /** `tokens-per-second` when set; otherwise a derived figure once enough
   *  elapsed time has accumulated for it to be meaningful; otherwise
   *  `undefined` (the throughput segment doesn't render at all). */
  private get effectiveTokensPerSecond(): number | undefined {
    if (this.tokensPerSecond != null && Number.isFinite(this.tokensPerSecond)) {
      // Clamped to non-negative -- a host-supplied negative rate is never a meaningful reading.
      return finiteRange(this.tokensPerSecond, this.tokensPerSecond, 0);
    }
    const tokenCount = this.validTokenCount;
    if (tokenCount !== undefined) {
      const elapsedSeconds = (this.status === 'running' ? this.computeElapsedMs() : this.elapsedMs) / 1000;
      if (elapsedSeconds >= 1) return tokenCount / elapsedSeconds;
    }
    return undefined;
  }

  private onStopClick = (): void => {
    if (!this.isConnected || this.withoutStop || this.status !== 'running') return;
    this.emit('lr-stop', null);
  };

  override render(): TemplateResult {
    const validTokenCount = this.validTokenCount;
    const hasTokens = validTokenCount !== undefined;
    const throughput = this.effectiveTokensPerSecond;
    const hasThroughput = throughput !== undefined;
    const locale = this.effectiveLocale;
    const elapsed = formatElapsed(this.elapsedMs, locale);
    const elapsedText =
      elapsed.kind === 'seconds'
        ? this.localize('generationStatusElapsedSeconds', undefined, elapsed.values)
        : this.localize('elapsedMinutesSecondsTemplate', undefined, elapsed.values);
    const tokenCount = hasTokens ? formatTokenCount(validTokenCount!, locale) : undefined;
    return html`
      <div part="base" tabindex="-1">
        <span part="elapsed">${bdi(elapsedText)}</span>
        ${hasTokens
          ? html`<span part="tokens"
              >${this.localize('generationStatusTokens', undefined, {
                count: tokenCount!.formatted,
                pluralCount: tokenCount!.rounded,
              })}</span
            >`
          : nothing}
        ${hasThroughput
          ? html`<span part="throughput"
              >${bdi(
                this.localize('generationStatusThroughput', undefined, {
                  rate: formatThroughput(throughput!, locale),
                }),
              )}</span
            >`
          : nothing}
        ${!this.withoutStop && this.status === 'running'
          ? html`
              <button
                part="stop-button"
                type="button"
                aria-label=${this.localize('stopGenerating')}
                @click=${this.onStopClick}
              >
                ${stopIcon()}
              </button>
            `
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-generation-metrics': LyraGenerationMetrics;
  }
}
