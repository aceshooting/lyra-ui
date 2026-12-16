export type {} from '../live-region/live-region.class.js';
import { tag } from '../../../internal/prefix.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { pauseIcon, playIcon, refreshIcon } from '../../../internal/icons.js';
import { finiteDuration } from '../../../internal/numbers.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { formatMediaTime } from '../../../internal/media-time.js';
import type { LyraLiveRegion } from '../live-region/live-region.class.js';
import { styles } from './poll-status.styles.js';
import { trueDefaultBooleanConverter, blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_pollInactive, LYRA_DEFAULT_pollPause, LYRA_DEFAULT_pollPaused, LYRA_DEFAULT_pollPausedAnnounce, LYRA_DEFAULT_pollRefresh, LYRA_DEFAULT_pollRefreshing, LYRA_DEFAULT_pollRefreshingAnnounce, LYRA_DEFAULT_pollResume, LYRA_DEFAULT_pollResumedAnnounce } from '../../../internal/default-strings/utility.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraPollStatusEventMap {
  'lr-poll-due': CustomEvent<{ readonly manual: true } | null>;
  'lr-pause-change': CustomEvent<{ readonly paused: boolean }>;
}

/**
 * `<lr-poll-status>` — a "next scheduled refresh" countdown with a built-in pause control: a
 * ticking `M:SS` display counting down to the next scheduled action, a "Refreshing…" state at
 * zero, a localized inactive state while `active` is false, a "Paused" state
 * while `paused` (instead of freezing on a stale value), and a pause/resume
 * toggle. First-party invention (no Web Awesome equivalent); the
 * closest existing component, `lr-stream-status`, is scoped to transport/connection-health
 * phases, a different concern from a scheduled-interval countdown -- this mirrors its internal
 * `<lr-live-region>` composition for accessible phase-transition announcements.
 *
 * Long translated labels wrap within the allocated inline size while the pause/resume
 * action retains its minimum target size.
 *
 * @customElement lr-poll-status
 * @event lr-poll-due - Automatic countdowns fire once at zero with `detail: null` (suppressed while
 *   `paused`); activating the opt-in refresh button fires immediately with `detail: { manual: true }`
 *   after restarting the countdown.
 * @event lr-pause-change - Fired when `paused` changes via the built-in button.
 *   `detail: { paused: boolean }`.
 * @attr pause-when-hidden - Suspends the countdown and automatic polls while the document is
 *   hidden; an overdue deadline polls immediately on return. `[part='base']` carries
 *   `data-visibility-paused` meanwhile.
 * @csspart base - The root wrapper.
 * @csspart indicator - The pulsing status dot.
 * @csspart countdown - The localized `M:SS` text, or the refreshing, paused, or inactive state.
 * @csspart pause-button - The built-in pause/resume toggle.
 * @csspart refresh-button - The opt-in built-in manual refresh action.
 * @cssprop [--lr-poll-status-due-bg=var(--lr-color-success)] - Background of `indicator` while
 *   `data-due` is set, without repainting every other component that reuses the shared success
 *   token.
 * @cssprop [--lr-poll-status-pause-hover-bg=var(--lr-color-brand-quiet)] - `pause-button` hover
 *   background.
 * @cssprop [--lr-poll-status-pause-hover-color=var(--lr-color-brand)] - `pause-button` hover
 *   foreground.
 * @cssprop --lr-poll-status-pause-active-bg - `pause-button` pressed background; defaults to the
 *   former brand-quiet active mix.
 * @cssprop [--lr-poll-status-pause-active-color=var(--lr-color-brand)] - `pause-button` pressed
 *   foreground.
 * @cssprop [--lr-poll-status-refresh-hover-bg=var(--lr-color-brand-quiet)] - `refresh-button` hover
 *   background.
 * @cssprop [--lr-poll-status-refresh-hover-color=var(--lr-color-brand)] - `refresh-button` hover
 *   foreground.
 * @cssprop --lr-poll-status-refresh-active-bg - `refresh-button` pressed background; defaults to
 *   the brand-quiet active mix.
 * @cssprop [--lr-poll-status-refresh-active-color=var(--lr-color-brand)] - `refresh-button` pressed
 *   foreground.
 * @cssprop --lr-icon-button-bg - Resting background of the icon-only action buttons.
 * @cssprop --lr-icon-button-border - Resting border of the icon-only action buttons.
 * @cssprop --lr-icon-button-color - Resting foreground of the icon-only action buttons.
 * @cssprop --lr-icon-button-radius - Corner radius of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-border - Hover border of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-border - Pressed border of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the icon-only action buttons.
 * @status stable
 * @since 4.0.0
 */
export class LyraPollStatus extends LyraElement<LyraPollStatusEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    pollInactive: LYRA_DEFAULT_pollInactive,
    pollPause: LYRA_DEFAULT_pollPause,
    pollPaused: LYRA_DEFAULT_pollPaused,
    pollPausedAnnounce: LYRA_DEFAULT_pollPausedAnnounce,
    pollRefresh: LYRA_DEFAULT_pollRefresh,
    pollRefreshing: LYRA_DEFAULT_pollRefreshing,
    pollRefreshingAnnounce: LYRA_DEFAULT_pollRefreshingAnnounce,
    pollResume: LYRA_DEFAULT_pollResume,
    pollResumedAnnounce: LYRA_DEFAULT_pollResumedAnnounce,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Milliseconds until the next scheduled action, as of whenever this was last set -- setting it
   *  (re)starts the countdown from "now." Unset (the default) shows no countdown. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'next-in-ms' }) nextInMs?: number | undefined;

  /** Whether the poll cycle is running at all. While false, the component
   *  clears due/countdown semantics and disables its pause and refresh actions. */
  @property({
    type: Boolean,
    reflect: true,
    converter: trueDefaultBooleanConverter,
  })
  active = true;

  /** User-toggled pause -- while `true`, the countdown display freezes and automatic
   *  `lr-poll-due` events are suppressed. `false` (the default). */
  @property({ type: Boolean, reflect: true }) paused = false;

  /** Whether to show a built-in manual refresh action. `false` (the default). */
  @property({ type: Boolean, reflect: true, attribute: 'with-refresh' }) withRefresh = false;

  /** Suspends the countdown and every automatic `lr-poll-due` while `document.visibilityState` is
   *  `hidden`, so a background tab stops hitting the API. The deadline keeps its wall-clock
   *  schedule: on return an overdue deadline fires `lr-poll-due` immediately, otherwise the
   *  countdown resumes toward it. While suspended the countdown shows the localized "Paused" text
   *  and `[part='base']` carries `data-visibility-paused`; the user-toggled `paused` is untouched.
   *  `false` (the default). */
  @property({ type: Boolean, reflect: true, attribute: 'pause-when-hidden' }) pauseWhenHidden = false;

  @state() private hiddenSuspended = false;
  @state() private remainingMs = 0;
  @state() private due = false;
  private readonly tickTimer = new OwnedTimeout(this);
  private targetAt = 0;
  private deadlineConsumed = false;
  private pausedRemainingMs?: number;

  /** True only until the component's first completed update -- gates the pause/resume
   *  announcement below so mounting with `paused`'s default `false` value never announces
   *  "Resumed." as though a user actually toggled it (mirrors `<lr-chat-message>`'s and
   *  `<lr-branch-picker>`'s identical `isMounting` gate for their own first-update announcements:
   *  Lit's ReactiveElement records every declared reactive property as changed during
   *  construction, so `changed.has('paused')` is true on the very first `updated()` call too). */
  private isMounting = true;

  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;

  private readonly onVisibilityChange = (): void => this.syncVisibility();
  private visibilityDocument?: Document;

  /** Binds `visibilitychange` on the owner document only while `pauseWhenHidden` is set and the host is connected. */
  private bindVisibility(): void {
    const wanted = this.isConnected && this.pauseWhenHidden ? this.ownerDocument : undefined;
    if (wanted !== this.visibilityDocument) {
      this.visibilityDocument?.removeEventListener('visibilitychange', this.onVisibilityChange);
      this.visibilityDocument = wanted;
      wanted?.addEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.syncVisibility();
  }

  private syncVisibility(): void {
    const hide = this.isConnected && this.pauseWhenHidden && this.ownerDocument.visibilityState === 'hidden';
    if (hide === this.hiddenSuspended) return;
    // Read first: the state write below requests an update of its own.
    const updatePending = this.isUpdatePending;
    this.hiddenSuspended = hide;
    if (hide) this.disarmTicker();
    else this.resumeTicker(updatePending);
  }

  /**
   * Arms the ticker after a mount, move or return to a visible tab. With no scheduled deadline yet
   * (nextInMs never set, so targetAt is still its 0 default) it must not start: the first tick
   * would see an overdue target and fire a spurious lr-poll-due for a countdown that never ran.
   * While an update is pending (always before the first one, which hydration can hold back)
   * willUpdate() may still compute the deadline, so arming waits for updated().
   */
  private resumeTicker(updatePending: boolean): void {
    if (updatePending) this.armAfterUpdate = true;
    else this.armTicker();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.bindVisibility();
    this.resumeTicker(this.isUpdatePending);
  }

  private armAfterUpdate = false;

  override disconnectedCallback(): void {
    this.disarmTicker();
    this.bindVisibility();
    this.hiddenSuspended = false;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.disarmTicker();
    const updatePending = this.isUpdatePending;
    this.bindVisibility();
    if (this.isConnected) this.resumeTicker(updatePending);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('nextInMs')) {
      if (this.nextInMs != null) {
        // A NaN/negative nextInMs (a bad attribute, or a stray programmatic assignment) must not
        // reach `Date.now() + nextInMs` unsanitized -- that would poison `targetAt` with NaN,
        // which every subsequent tick's `Math.max(0, targetAt - Date.now())` also evaluates to
        // NaN (Math.max never recovers from a NaN operand), permanently bricking the countdown:
        // `remainingMs === 0` never becomes true, so the ticker runs forever and `lr-poll-due`
        // never fires. Clamping to a non-negative, finite value up front (0 means "due
        // immediately," consistent with a countdown that's already reached zero) keeps the
        // ticker's own `Math.max(0, ...)` clamp meaningful instead of masking a NaN that already
        // got in.
        const nextInMs = finiteDuration(this.nextInMs, 0, 0);
        this.targetAt = Date.now() + nextInMs;
        this.deadlineConsumed = false;
        this.due = false;
        this.remainingMs = nextInMs;
        this.freezeRemainder(nextInMs);
      } else {
        this.deadlineConsumed = false;
        this.due = false;
        this.remainingMs = 0;
        this.pausedRemainingMs = undefined;
        this.inactiveRemainingMs = undefined;
      }
    }
    if (changed.has('paused')) {
      if (this.paused && this.nextInMs != null && !this.deadlineConsumed) {
        // An inactive countdown is already frozen; the pause takes over that remainder.
        this.pausedRemainingMs = this.inactiveRemainingMs ?? Math.max(0, this.targetAt - Date.now());
        this.inactiveRemainingMs = undefined;
        this.remainingMs = this.pausedRemainingMs;
      } else if (!this.paused && changed.get('paused') === true && this.pausedRemainingMs !== undefined) {
        this.targetAt = Date.now() + this.pausedRemainingMs;
        this.remainingMs = this.pausedRemainingMs;
        // Resuming while inactive keeps the countdown frozen until reactivation.
        if (!this.active) this.inactiveRemainingMs = this.pausedRemainingMs;
        this.pausedRemainingMs = undefined;
      }
    }
    if (changed.has('active')) {
      if (!this.active) {
        // The countdown does not run while inactive; reactivation resumes what was left.
        if (this.nextInMs != null && !this.deadlineConsumed && !this.paused) {
          this.inactiveRemainingMs ??= Math.max(0, this.targetAt - Date.now());
        }
        this.due = false;
        this.remainingMs = 0;
      } else if (changed.get('active') === false && this.inactiveRemainingMs !== undefined && !changed.has('nextInMs')) {
        this.targetAt = Date.now() + this.inactiveRemainingMs;
        this.remainingMs = this.inactiveRemainingMs;
      }
    }
    if (this.active) this.inactiveRemainingMs = undefined;
  }

  /** Freezes a freshly configured delay for whichever of pause or inactivity holds it. */
  private freezeRemainder(nextInMs: number): void {
    this.pausedRemainingMs = this.paused ? nextInMs : undefined;
    this.inactiveRemainingMs = !this.active && !this.paused ? nextInMs : undefined;
  }

  private inactiveRemainingMs?: number;

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const wasMounting = this.isMounting;
    this.isMounting = false;
    if (changed.has('pauseWhenHidden')) this.bindVisibility();
    if (changed.has('nextInMs')) {
      if (this.nextInMs != null && this.active && !this.paused && !this.deadlineConsumed) {
        this.armTicker();
      } else {
        // Clearing next-in-ms (e.g. between poll cycles) must stop the
        // ticker armed for the previous deadline -- otherwise it keeps
        // running against a now-stale targetAt and eventually fires a
        // lr-poll-due for a countdown the host no longer considers active,
        // while [part='countdown'] already renders nothing.
        this.disarmTicker();
      }
    }
    if (changed.has('paused')) {
      if (this.paused) {
        this.disarmTicker();
        // Never announce a "pause" that was only ever the component's own initial/mount-time
        // state, or a programmatic toggle while inactive -- only an active post-mount transition
        // into paused counts as something to tell a screen-reader user about.
        if (!wasMounting && this.active) this.announce(this.localize('pollPausedAnnounce'));
      } else {
        if (this.active && this.nextInMs != null && !this.deadlineConsumed) this.armTicker();
        if (!wasMounting && this.active) this.announce(this.localize('pollResumedAnnounce'));
      }
    }
    if (changed.has('active')) {
      if (this.active && !this.paused && this.nextInMs != null && !this.deadlineConsumed) {
        this.armTicker();
      } else {
        this.disarmTicker();
      }
    }
    if (this.armAfterUpdate) {
      this.armAfterUpdate = false;
      if (!this.tickTimer.pending && this.active && !this.paused && this.nextInMs != null && !this.deadlineConsumed) {
        this.armTicker();
      }
    }
  }

  /**
   * Restarts the configured `nextInMs` delay from now, including after its previous deadline was
   * consumed. Reassigning the same `nextInMs` value is intentionally a no-op under Lit's normal
   * change detection; use this method when the delay value stays the same but the cycle is new.
   */
  restart(): void {
    this.disarmTicker();
    if (this.nextInMs == null) {
      this.deadlineConsumed = false;
      this.due = false;
      this.remainingMs = 0;
      this.pausedRemainingMs = undefined;
      this.inactiveRemainingMs = undefined;
      return;
    }
    const nextInMs = finiteDuration(this.nextInMs, 0, 0);
    this.targetAt = Date.now() + nextInMs;
    this.deadlineConsumed = false;
    this.due = false;
    this.remainingMs = nextInMs;
    this.freezeRemainder(nextInMs);
    if (this.isConnected && this.active && !this.paused) {
      if (this.isUpdatePending && !this.hasUpdated) this.armAfterUpdate = true;
      else this.armTicker();
    }
  }

  private armTicker(): void {
    this.disarmTicker();
    if (!this.isConnected || !this.active || this.paused || this.hiddenSuspended || this.nextInMs == null || this.deadlineConsumed) {
      return;
    }
    this.scheduleTick(Math.max(0, this.targetAt - Date.now()));
  }

  private scheduleTick(remaining: number): void {
    this.remainingMs = remaining;
    const seconds = Math.ceil(remaining / 1000);
    const untilDisplayBoundary = remaining === 0 ? 0 : remaining - Math.max(0, seconds - 1) * 1000;
    const delay = remaining === 0 ? 0 : Math.max(1, Math.min(remaining, untilDisplayBoundary));
    this.tickTimer.schedule(delay, () => {
      if (!this.active || this.paused || this.hiddenSuspended || this.nextInMs == null || this.deadlineConsumed) return;
      const remaining = Math.max(0, this.targetAt - Date.now());
      if (remaining === 0 && !this.due) {
        this.remainingMs = 0;
        this.deadlineConsumed = true;
        this.due = true;
        this.pausedRemainingMs = undefined;
        this.disarmTicker();
        this.emit('lr-poll-due');
        this.announce(this.localize('pollRefreshingAnnounce'));
      } else {
        this.scheduleTick(remaining);
      }
    });
  }

  private disarmTicker(): void {
    this.tickTimer.cancel();
  }

  /** Runs from updated() or a tick timer, once a render has drawn an upgraded live region. */
  private announce(text: string): void {
    const region = this.liveRegion;
    if (!region || typeof region.announce !== 'function') return;
    region.mode = 'polite';
    region.announce(text, { force: true });
  }

  private togglePause = (): void => {
    if (!this.active) return;
    this.paused = !this.paused;
    this.emit('lr-pause-change', Object.freeze({ paused: this.paused }));
  };

  private requestRefresh = (): void => {
    if (!this.active) return;
    this.restart();
    this.emit('lr-poll-due', Object.freeze({ manual: true }));
  };

  private formatCountdown(): string {
    if (!this.active) return this.localize('pollInactive');
    if (this.paused || this.hiddenSuspended) return this.localize('pollPaused');
    if (this.due) return this.localize('pollRefreshing');
    const totalSeconds = Math.ceil(this.remainingMs / 1000);
    return formatMediaTime(totalSeconds, this.effectiveLocale);
  }

  override render(): TemplateResult {
    return html`
      <div part="base" ?data-visibility-paused=${this.hiddenSuspended}>
        <span part="indicator" aria-hidden="true" ?data-due=${this.due} ?data-inactive=${!this.active}></span>
        <span part="countdown">${!this.active || this.nextInMs != null ? this.formatCountdown() : nothing}</span>
        ${this.withRefresh ? html`
          <button
            part="refresh-button"
            type="button"
            aria-label=${this.localize('pollRefresh')}
            ?disabled=${!this.active}
            @click=${this.requestRefresh}
          >
            ${refreshIcon()}
          </button>
        ` : nothing}
        <button
          part="pause-button"
          type="button"
          aria-label=${this.localize(this.paused ? 'pollResume' : 'pollPause')}
          ?disabled=${!this.active}
          @click=${this.togglePause}
        >
          ${this.paused ? playIcon() : pauseIcon()}
        </button>
        <lr-live-region></lr-live-region>
      </div>
    `;
  }
}

// scheduleTick() synchronously writes remainingMs (and, on the due tick, deadlineConsumed/due) from
// inside updated()'s own call chain (armTicker() -> scheduleTick()) -- Lit's own documented
// exception to this warning ("unless the next update can only be scheduled as a side effect of the
// previous update"), not an unguarded loop; disableWarning is Lit's sanctioned per-class opt-out
// for it (same pattern as LyraTabGroup's identical use below tab-group.class.ts). Optional
// chaining: absent in production (non-DEV_MODE) builds.
LyraPollStatus.disableWarning?.('change-in-update');

declare global {
  interface HTMLElementTagNameMap {
    'lr-poll-status': LyraPollStatus;
  }
}
