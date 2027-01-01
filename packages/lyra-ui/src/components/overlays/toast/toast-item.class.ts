import { OwnedFrame } from '../../../internal/owned-timer.js';
import { attributeOf, closestOf } from '../../../internal/safe-dom-read.js';
import { waitForTransitionSettle } from '../../../internal/css-motion-time.js';
import { html, svg, type TemplateResult, type PropertyValues } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';
import {
  composedAccessibilityTextResult,
  labelReferenceRecordsMatter,
  onlyTextChanged,
} from '../../../internal/accessibility-visibility.js';
import { subscribeInheritedAttributes } from '../../../internal/inherited-attribute-hub.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import { ownRegistry } from '../../../internal/definition-registry.js';
import { heldSlideFinished, holdSlideIn } from '../../../internal/registered-animation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { iconFrame } from '../../../internal/icons.js';
import { getSegmenter } from '../../../internal/intl-cache.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { finiteDuration } from '../../../internal/numbers.js';
import {
  activeFocusFromHost,
  composedParentElement,
} from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  applyComposedFocusRepair,
  captureActiveFocusRepair,
  captureComposedFocusRepair,
  focusFirstAvailable,
  isActionableElement,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { tag } from '../../../internal/prefix.js';
import {
  normalizeSize,
  requiredSizeConverter,
  variantConverter,
  type LyraSize,
  type LyraSizeStep,
  type LyraVariant,
} from '../../../internal/variants.js';
import { variants } from '../../../internal/variants.styles.js';
import { styles } from './toast-item.styles.js';
import {
  AutoDismissTimerController,
  TOAST_REGION_ENQUEUE,
  TOAST_REGION_EVICT,
  TOAST_REGION_REJECT,
  TOAST_REGION_SET_ACTIVE,
  toastRegionControllerFor,
  type NotificationDismissReason,
  type ToastRegionController,
} from '../../../internal/toast-region-protocol.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_closeWithContext, LYRA_DEFAULT_closeWithTruncatedContext, LYRA_DEFAULT_toastContentIncomplete } from '../../../internal/default-strings/overlays.generated.js';
import { LYRA_DEFAULT_close } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** The library's one semantic-tone vocabulary. */
export type LyraToastVariant = LyraVariant;
/** The library's one size ladder. */
export type LyraToastSize = LyraSize;

const TOAST_VARIANT = variantConverter('neutral');

const CLOSE_LABEL_GRAPHEME_LIMIT = 40;

function isAssertiveVariant(variant: LyraToastVariant | undefined): boolean {
  return variant === 'danger' || variant === 'warning';
}

function truncateGraphemes(
  value: string,
  limit: number,
  locale: string
): { snippet: string; truncated: boolean } {
  let segmenter: Intl.Segmenter;
  try {
    segmenter = getSegmenter(locale, { granularity: 'grapheme' });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    segmenter = getSegmenter(undefined, { granularity: 'grapheme' });
  }
  // Stop at the first grapheme past the limit instead of materializing the whole message.
  let snippet = '';
  let count = 0;
  for (const { segment } of segmenter.segment(value)) {
    if (count === limit) return { snippet, truncated: true };
    snippet += segment;
    count += 1;
  }
  return { snippet: value, truncated: false };
}

export interface LyraToastItemEventMap {
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-close-request': CustomEvent<{ reason: NotificationDismissReason }>;
  'lr-hide': CustomEvent<{ reason: NotificationDismissReason }>;
  'lr-close': CustomEvent<{ reason: NotificationDismissReason }>;
  'lr-after-hide': CustomEvent<null>;
}
/**
 * `<lr-toast-item>` — a single toast notification. Its normalized message is announced through a
 * shared light-DOM sink, leaving the visible close and action controls outside the live subtree.
 * Contextual close names include rich non-interactive message markup and update with its text.
 * Referenced labels and open shadow roots actually traversed for their text remain observed outside
 * the item. Bounded traversal appends an explicit truncation marker to a prefix, or uses a localized
 * incomplete-content fallback when no prefix fits, instead of presenting partial content as whole.
 * When a focused toast finishes hiding, focus moves to an adjacent toast or back to the pre-toast
 * control. An accepted show or hide interrupted by disconnect resumes to one terminal completion
 * if the same item reconnects. Region-owned items beyond the active window stay hidden, inert, and
 * timer-paused until FIFO promotion, including an already-visible standalone item reparented into
 * a full region.
 * Mirrors the Web Awesome `<wa-toast-item>` API under the `lr-` prefix.
 *
 * @customElement lr-toast-item
 * @slot - The message content. Visible non-interactive text, including through forwarding slots,
 * stays synchronized with the close button's contextual accessible name.
 * @slot icon - Optional icon shown at the start.
 * @event lr-show - The item is about to show. Cancelable — `preventDefault()` suppresses and
 *   releases the toast without starting its auto-dismiss timer.
 * @event lr-after-show - Fired after the show animation completes.
 * @event lr-close-request - Single cancelable dismissal proposal before hiding, including
 *   auto-dismiss expiry. Detail contains `{ reason }`. `preventDefault()` leaves the item visible;
 *   a vetoed auto-dismiss restarts the full current normalized duration, while a vetoed manual
 *   `hide()` leaves any active countdown untouched.
 * @event lr-hide - Non-cancelable notification emitted immediately after dismissal is accepted.
 *   Detail contains `{ reason }`.
 * @event lr-close - Dismissal committed. Non-cancelable. Detail contains `{ reason }`.
 * @event lr-after-hide - Fired after the hide animation completes (item then removes itself).
 * @csspart toast-item - The outer container.
 * @csspart accent - The colored accent bar.
 * @csspart icon - The icon wrapper.
 * @csspart content - The message wrapper.
 * @csspart close-button - The dismiss button.
 * @csspart close-icon - The close glyph wrapper.
 * @csspart close-icon__svg - The close glyph's SVG element.
 * @csspart progress-ring - The auto-dismiss progress ring around the close glyph.
 * @csspart progress-ring__base - The progress ring's SVG element.
 * @csspart progress-ring__progress-ring - Upstream name on the same SVG as `progress-ring__base`.
 * @csspart progress-ring__indicator - The elapsed-time indicator circle.
 * @csspart progress-ring__label - The ring's centered close-glyph container.
 * @csspart progress-ring__track - The progress ring's background circle.
 * @cssprop --accent-width - Mapped alias for `--lr-toast-accent-width`.
 * @cssprop --hide-duration - Mapped alias for `--lr-toast-hide-duration`.
 * @cssprop --padding - Mapped alias for `--lr-toast-padding`.
 * @cssprop --show-duration - Mapped alias for `--lr-toast-show-duration`.
 * @cssprop [--lr-toast-accent-width=var(--lr-size-4px)] - Width of the accent bar, and the extra
 *   inline-start padding reserved for it.
 * @cssprop [--lr-toast-accent-color=var(--lr-color-border)] - Color of the accent bar, the
 *   progress indicator and, unless `--lr-toast-icon-color` is set, the icon. Its private default
 *   follows each non-neutral `variant`'s loud fill from the shared semantic grid; `neutral` keeps
 *   the plain border color, so an informational toast reads as unaccented. An inherited or direct
 *   public value remains authoritative.
 * @cssprop [--lr-toast-icon-color=var(--lr-color-text-quiet)] - Color of the slotted icon only,
 *   ahead of `--lr-toast-accent-color`. Unset, the icon follows a set `--lr-toast-accent-color`;
 *   otherwise each non-neutral `variant` paints it in that variant's loud fill and `neutral` in the
 *   quiet text tone, keeping 3:1 non-text contrast where the neutral accent border would not.
 * @cssprop [--lr-toast-padding=var(--lr-space-m)] - Padding of the item. Its private default follows
 *   `size` across the shared six-step ladder; an inherited or direct public value wins.
 * @cssprop [--lr-toast-font-size=var(--lr-font-size-m)] - Font size of the item. Its private default
 *   follows `size` across the shared six-step ladder; an inherited or direct public value wins.
 * @cssprop [--lr-toast-item-gap=var(--lr-space-s)] - Gap between the item icon, message, and close
 *   button. Unlike `--lr-toast-gap`, this does not affect spacing between stacked items.
 * @cssprop [--lr-toast-item-radius=var(--lr-radius-container)] - Corner radius of the item surface and its
 *   accent bar's inline-start corners.
 * Pointer-state hooks are inline fallbacks, so they inherit from the item or an ancestor without
 * recoloring the item surface or the stack.
 * @cssprop [--lr-toast-close-button-hover-bg=transparent] - Background of the enabled close button
 *   while hovered.
 * @cssprop [--lr-toast-close-button-hover-color=var(--lr-icon-button-color, var(--lr-color-text))] - Foreground of the enabled
 *   close button while hovered.
 * @cssprop [--lr-toast-close-button-active-bg=color-mix(in oklab, var(--lr-toast-close-button-hover-bg, transparent), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Background of the enabled close button
 *   while pressed.
 * @cssprop [--lr-toast-close-button-active-color=var(--lr-toast-close-button-hover-color)] - Foreground of the enabled
 *   close button while pressed.
 * @cssprop [--lr-toast-show-duration=var(--lr-transition-base, 180ms ease-out)] - Opacity/transform
 *   transition used while showing.
 * @cssprop [--lr-toast-hide-duration=var(--lr-transition-base, 180ms ease-out)] - Opacity/transform
 *   transition used while hiding.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill of the item.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge of the item.
 * @cssprop [--lr-overlay-shadow-modal=var(--lr-shadow-l)] - Shared modal elevation of the item; its
 *   default is the lower modal step, below lr-dialog's.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, behind
 *   `--lr-toast-item-radius`.
 * @cssprop --lr-icon-button-bg - Resting background of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the icon-only action buttons.
 * @cssprop --lr-icon-button-border - Resting border of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-border - Pressed border of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-border - Hover border of the icon-only action buttons.
 * @cssprop --lr-icon-button-color - Resting foreground of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the icon-only action buttons.
 * @cssprop --lr-icon-button-radius - Corner radius of the icon-only action buttons.
 * @status stable
 * @since 4.0.0
 */
export class LyraToastItem extends LyraElement<LyraToastItemEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    close: LYRA_DEFAULT_close,
    closeWithContext: LYRA_DEFAULT_closeWithContext,
    closeWithTruncatedContext: LYRA_DEFAULT_closeWithTruncatedContext,
    toastContentIncomplete: LYRA_DEFAULT_toastContentIncomplete,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, variants, styles];

  /** Live visible toast surface, or `null` before the render root is populated. */
  get toastItemElement(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part="toast-item"]') ?? null;
  }

  /** Auto-dismiss delay in ms. Set to `Infinity` (or <= 0) to disable. */
  @property({ converter: blankNumberConverter(5000) }) duration = 5000;

  /** Visual size. Valid upstream `small`/`medium`/`large` values round-trip verbatim while the CSS
   * maps both spellings onto the same rendered ladder. */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraToastSize = 'm';
  private get effectiveSize(): LyraSizeStep {
    return normalizeSize(this.size);
  }

  /** Severity/variant. */
  @property({ reflect: true, converter: TOAST_VARIANT })
  variant: LyraToastVariant = 'neutral';

  /** Show the icon slot. */
  @property({ type: Boolean, attribute: 'with-icon' }) withIcon = false;

  private readonly dismissTimer = new AutoDismissTimerController(this, {
    canRun: () =>
      this.admitted &&
      !this.hiding &&
      this.hasAttribute('data-visible') &&
      !this.hovering &&
      !this.focused,
    getDuration: () => this.safeDuration,
    onTimeout: () => {
      void this.requestHide('timeout');
    },
    onVisibilityVisible: (started) => {
      if (started) this.resyncProgressRing();
    },
  });
  private get elapsedMs(): number {
    return this.dismissTimer.elapsedMs;
  }
  private get timerStarted(): boolean {
    return this.dismissTimer.isStarted;
  }
  private readonly showFrame = new OwnedFrame(this);
  private showScheduled = false;
  private showGeneration = 0;
  private showCompletionGeneration = 0;
  private showCompletionRunning = false;
  private showAccepted = false;
  private afterShowEmitted = false;
  private regionOwner?: ToastRegionController;
  private admitted = false;
  private requestingRegionAdmission = false;
  private cancelShowAnimation?: () => void;
  private cancelHideAnimation?: () => void;
  private hovering = false;
  private focused = false;
  private pendingFocusRepair?: ComposedFocusRepairSnapshot | null;
  private focusReturnTarget?: HTMLElement;
  private messageObserver?: MutationObserver;
  private labelReferenceCleanups: Array<() => void> = [];
  private readonly messageUpgrades = new CustomElementUpgradeObserver(() => {
    if (!this.isConnected) return;
    this.bindMessageObserverTargets();
    this.recomputeMessageText();
  });
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  private lastAnnouncedMessage = '';
  private readonly onMessageSlotChange = (event: Event): void => {
    const target = event.target as Element | null;
    if (target?.nodeType !== 1 || target.localName !== 'slot') return;
    this.bindMessageObserverTargets();
    this.recomputeMessageText();
  };
  private hideCompletionRunning = false;
  private hideGeneration = 0;
  private afterHideEmitted = false;
  private hideRequest?: Promise<void>;
  private hideRequestGeneration = 0;
  @state() private messageText = '';
  @state() private messageTextTruncated = false;
  @state() private hiding = false;
  @state() private progressRun = 0;
  /** Elapsed countdown time the current ring animation started from. It changes only together
   * with `progressRun`: rewriting the delay of a running or paused CSS animation adds it on top of
   * the time that animation has already played, so the ring would jump ahead of the countdown. */
  private progressStartElapsedMs = 0;
  @state() private surfaceMounted = false;
  @state() private interactionReady = false;

  /** `duration` normalized to a finite, non-negative delay -- *or* `Infinity` verbatim.
   *  `Infinity` is this property's own documented "never auto-dismiss" sentinel (see its doc
   *  comment above), so it must not be coerced into a large-but-finite fallback by
   *  `finiteDuration`'s clamp; only a genuinely invalid raw value (`NaN`, `-Infinity`) falls back
   *  to the constructed default. A finite negative value clamps to `0`, which already means
   *  "disable" per this property's own contract (see `resumeTimer()` below), so that's not a
   *  behavior change either. */
  private get safeDuration(): number {
    return this.duration === Infinity
      ? Infinity
      : finiteDuration(this.duration, 5000, 0);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // A variant change can schedule this render before the message observer sees a text
    // change in the same turn. Read the current message before announcing at the new urgency.
    if (changed.has('variant') && this.hasAttribute('data-visible')) this.recomputeMessageText();
    const effectiveSize = this.effectiveSize;
    if (this.getAttribute('data-effective-size') !== effectiveSize)
      this.setAttribute('data-effective-size', effectiveSize);
    // `elapsedMs`/`duration` are re-read fresh every time the timer is
    // (re)scheduled, so a `duration` change while paused (hovering/focused)
    // or before the timer has ever started needs no action here -- the next
    // resumeTimer()/startTimer() call already picks up the new value.
    // Re-evaluate on any duration change once the show sequence has started,
    // not only while a timer is already actively counting down -- this also
    // covers duration flipping from disabled (0/Infinity) back to a positive
    // value.
    //
    // This runs in willUpdate() (before render), not updated(), because a
    // duration shortened below the already-elapsed time makes resumeTimer()
    // call hide(), which sets the `hiding` state property synchronously --
    // doing that from updated() sets a reactive property after Lit considers
    // the update cycle finished, scheduling a redundant extra render pass.
    // willUpdate() runs before that cycle is considered complete, so the same
    // set just folds into the render already in progress.
    if (
      changed.has('duration') &&
      this.timerStarted &&
      this.admitted &&
      this.hasAttribute('data-visible') &&
      !this.hovering &&
      !this.focused
    ) {
      this.pauseTimer();
      this.resumeTimer();
    }
    // A new duration rescales the ring; restart it from the countdown's elapsed time. A running
    // timer was just re-based above, so `elapsedMs` is current in every branch.
    if (changed.has('duration') && this.timerStarted) this.resyncProgressRing();
  }

  private resyncProgressRing(): void {
    this.progressStartElapsedMs = this.elapsedMs;
    this.progressRun += 1;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.hasAttribute('data-visible')) {
      const previousVariant = changed.get('variant') as
        | LyraToastVariant
        | undefined;
      const urgencyChanged =
        changed.has('variant') &&
        isAssertiveVariant(this.variant) !==
          isAssertiveVariant(previousVariant);
      if (urgencyChanged) {
        // Preserve the prior urgency contract when a displayed toast changes
        // severity, but announce only the normalized message rather than the
        // visible controls that share this host.
        this.announceMessage(true);
      } else if (
        changed.has('messageText') ||
        changed.has('messageTextTruncated')
      ) {
        this.announceMessage();
      }
    }
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.requestRegionAdmission();
    if (this.admitted) this.scheduleShow();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const MutationObserverCtor =
      this.ownerDocument.defaultView?.MutationObserver;
    this.messageObserver = MutationObserverCtor
      ? new MutationObserverCtor((records) => {
          if (!onlyTextChanged(records)) this.bindMessageObserverTargets();
          this.recomputeMessageText();
        })
      : undefined;
    this.addEventListener('slotchange', this.onMessageSlotChange);
    this.dismissTimer.attachVisibility();
    this.bindMessageObserverTargets();
    if (this.hasUpdated) this.recomputeMessageText();
    else this.seedFirstRenderState(() => this.recomputeMessageText());
    this.requestRegionAdmission();
    if (!this.hasUpdated) return;
    // Reinsertion restarts the ring's CSS animation; the countdown was paused by the disconnect.
    if (this.timerStarted && this.hasAttribute('data-visible')) this.resyncProgressRing();
    if (this.hiding) {
      void this.completeHide();
      return;
    }
    if (!this.hasAttribute('data-visible') && this.admitted) {
      this.scheduleShow();
    } else if (
      this.admitted &&
      this.timerStarted &&
      !this.hovering &&
      !this.focused
    ) {
      void this.completeShow();
      this.resumeTimer();
    }
  }

  private requestRegionAdmission(): void {
    const controller = toastRegionControllerFor(this);
    if (controller) {
      this.requestingRegionAdmission = true;
      try {
        controller[TOAST_REGION_ENQUEUE](this);
      } finally {
        this.requestingRegionAdmission = false;
      }
      return;
    }
    const parent = this.parentElement;
    if (parent?.localName === tag('toast')) {
      this.regionOwner = undefined;
      this.admitted = false;
      this.setAttribute('data-toast-queued', '');
      this.cancelPendingShow();
      this.pauseTimer();
      this.setSurfaceAvailability(false);
      const releaseUnavailableOwner = (): void => {
        if (this.parentElement === parent && !toastRegionControllerFor(this))
          this.remove();
      };
      const view = this.ownerDocument.defaultView;
      const registry = ownRegistry(this);
      // The registry that defined this item defines its region too.
      if (registry?.get(this.localName) && registry === ownRegistry(parent) && !registry.get(parent.localName))
        void registry.whenDefined(parent.localName).then(releaseUnavailableOwner);
      else if (view) view.queueMicrotask(releaseUnavailableOwner);
      else queueMicrotask(releaseUnavailableOwner);
      return;
    }
    this.regionOwner = undefined;
    this.admitted = true;
    this.removeAttribute('data-toast-queued');
    if (this.hasAttribute('data-visible')) {
      this.setSurfaceAvailability(true);
      if (this.pendingFocusRepair) {
        applyComposedFocusRepair(this.pendingFocusRepair);
        this.pendingFocusRepair = undefined;
      }
    }
  }

  /** @internal */
  [TOAST_REGION_SET_ACTIVE](owner: HTMLElement, active: boolean): void {
    if (this.parentElement !== owner) return;
    this.regionOwner = owner as ToastRegionController;
    this.admitted = active;
    this.toggleAttribute('data-toast-queued', !active);
    if (!active) {
      const candidates = this.focusRepairCandidates();
      const activeElement = activeFocusFromHost(this);
      const repair =
        this.pendingFocusRepair ??
        (activeElement &&
        typeof (activeElement as HTMLElement).focus === 'function'
          ? captureComposedFocusRepair(this, candidates[0] ?? null)
          : null);
      this.cancelPendingShow();
      this.pauseTimer();
      this.setSurfaceAvailability(false);
      if (repair) applyComposedFocusRepair(repair, candidates);
      this.pendingFocusRepair = undefined;
      return;
    }
    if (this.hasAttribute('data-visible') && !this.hiding) {
      // A hidden surface dropped its ring animation; it restarts from the countdown's elapsed time.
      const promoted = !this.surfaceMounted;
      this.setSurfaceAvailability(true);
      if (this.pendingFocusRepair) {
        applyComposedFocusRepair(this.pendingFocusRepair);
        this.pendingFocusRepair = undefined;
      }
      if (
        !this.requestingRegionAdmission &&
        this.timerStarted &&
        !this.hovering &&
        !this.focused
      ) {
        // Re-assertion of an already-running countdown banks its elapsed time first; resuming
        // alone would restart it from the last pause and extend the toast's lifetime.
        this.pauseTimer();
        if (promoted) this.resyncProgressRing();
        this.resumeTimer();
      } else if (promoted && this.timerStarted) {
        this.resyncProgressRing();
      }
      void this.completeShow();
      return;
    }
    if (
      this.isConnected &&
      this.hasUpdated &&
      !this.hiding &&
      !this.hasAttribute('data-visible')
    ) {
      this.scheduleShow();
    }
  }

  /** @internal */
  [TOAST_REGION_EVICT](
    owner: HTMLElement,
    _reason: 'overflow' | 'rejected'
  ): void {
    if (this.regionOwner !== owner) return;
    this.regionOwner = undefined;
    this.admitted = false;
    this.cancelPendingShow();
    this.showAccepted = false;
    this.pauseTimer();
    this.setSurfaceAvailability(false);
    if (this.parentElement === owner) this.remove();
  }

  private clearShowTransitionHold(): void {
    const surface = this.shadowRoot?.querySelector<HTMLElement>(
      '[part="toast-item"]'
    );
    if (!surface) return;
    surface.style.removeProperty('opacity');
    surface.style.removeProperty('transform');
  }

  private setSurfaceAvailability(available: boolean): void {
    this.surfaceMounted = available;
    this.interactionReady = available;
    const surface = this.shadowRoot?.querySelector<HTMLElement>(
      '[part="toast-item"]'
    );
    if (!surface) return;
    if (!available) this.clearShowTransitionHold();
    surface.hidden = !available;
    surface.inert = !available;
  }

  private cancelPendingShow(): void {
    this.showScheduled = false;
    this.showGeneration += 1;
    if (this.showAccepted && !this.afterShowEmitted)
      this.showCompletionGeneration += 1;
    this.showFrame.cancel();
    this.clearShowTransitionHold();
    this.cancelShowAnimation?.();
    this.cancelShowAnimation = undefined;
  }

  private scheduleShow(): void {
    if (
      this.showScheduled ||
      this.showFrame.pending ||
      this.hiding ||
      !this.admitted
    ) {
      return;
    }
    this.showScheduled = true;
    const generation = ++this.showGeneration;
    // Wait for `updateComplete` before arming the entrance animation frame so an async
    // `getUpdateComplete()` extension cannot let `lr-show` fire before callers awaiting
    // `updateComplete` can attach their listeners.
    void this.updateComplete.then(() => {
      if (
        generation !== this.showGeneration ||
        !this.isConnected ||
        !this.admitted ||
        this.hiding
      ) {
        // Nothing else resets it for an item whose first update ran while it was detached.
        if (generation === this.showGeneration) this.showScheduled = false;
        return;
      }
      this.showFrame.schedule(() => {
        this.showScheduled = false;
        void this.prepareShow(generation);
      });
    });
  }

  private async prepareShow(generation: number): Promise<void> {
    await this.updateComplete;
    if (
      generation !== this.showGeneration ||
      !this.isConnected ||
      !this.admitted ||
      this.hiding
    ) {
      return;
    }
    // Keep the surface hidden as well as inert throughout the veto point. Mounting it before event
    // dispatch would expose an opacity-zero box to hit testing, accessibility inspection, and
    // authored layout observers even when the request is rejected.
    if (this.emit('lr-show', null, { cancelable: true }).defaultPrevented) {
      if (generation !== this.showGeneration) return;
      const owner = this.regionOwner;
      if (owner) owner[TOAST_REGION_REJECT](this);
      else this.remove();
      return;
    }
    if (
      generation !== this.showGeneration ||
      !this.isConnected ||
      !this.admitted ||
      this.hiding
    )
      return;
    this.surfaceMounted = true;
    const surface = this.shadowRoot?.querySelector<HTMLElement>(
      '[part="toast-item"]'
    );
    if (surface) {
      // Reactive rendering follows on the next microtask; synchronously release the already-
      // rendered surface after the event so lifecycle listeners observe an atomic commit.
      surface.hidden = false;
      // Hold the initial keyframe via CSSOM until the next animation frame so the browser paints
      // the unhidden start state and transitions into `[data-visible]` without forcing a
      // synchronous layout reflow (`offsetWidth`).
      if (!prefersReducedMotion(this) && this.ownerDocument.defaultView) {
        surface.style.setProperty('opacity', '0');
        surface.style.setProperty('transform', 'translateY(var(--lr-size-neg-8px))');
        this.showFrame.schedule(() => {
          if (generation !== this.showGeneration || !this.isConnected || this.hiding) return;
          this.clearShowTransitionHold();
        });
      }
    }
    this.setAttribute('data-visible', '');
    this.bindMessageObserverTargets();
    this.recomputeMessageText();
    this.interactionReady = true;
    if (surface) surface.inert = false;
    this.announceMessage(true);
    this.showAccepted = true;
    this.afterShowEmitted = false;
    this.showCompletionGeneration += 1;
    void this.completeShow();
    this.startTimer();
  }

  private readonly slideHold = {
    capture: true,
    handleEvent: (event: PointerEvent): void => {
      if (this.hiding || this.afterShowEmitted) return;
      holdSlideIn(event, (animation) => (animation as CSSTransition).transitionProperty === 'transform');
    },
  };

  private async completeShow(): Promise<void> {
    if (
      this.showCompletionRunning ||
      !this.showAccepted ||
      this.afterShowEmitted ||
      this.hiding ||
      !this.admitted ||
      !this.hasAttribute('data-visible')
    )
      return;
    this.showCompletionRunning = true;
    const generation = this.showCompletionGeneration;
    await this.waitForVisualCompletion('show');
    // A press can hold the slide for longer than its own time.
    const held = heldSlideFinished(this.shadowRoot?.querySelector('[part="toast-item"]'));
    if (held) await held;
    this.showCompletionRunning = false;
    if (
      generation !== this.showCompletionGeneration ||
      !this.isConnected ||
      !this.admitted ||
      this.hiding ||
      !this.hasAttribute('data-visible')
    ) {
      if (this.isConnected && this.admitted && !this.hiding)
        void this.completeShow();
      return;
    }
    if (this.afterShowEmitted || !this.showAccepted) return;
    this.afterShowEmitted = true;
    this.showAccepted = false;
    this.emit('lr-after-show');
  }

  override disconnectedCallback(): void {
    if (!this.pendingFocusRepair && !this.hiding && this.hasAttribute('data-visible'))
      this.pendingFocusRepair = captureActiveFocusRepair(this);
    super.disconnectedCallback();
    this.removeEventListener('slotchange', this.onMessageSlotChange);
    this.detachVisibilityListener();
    this.releaseLabelReferenceObservation();
    this.messageObserver?.disconnect();
    this.messageObserver = undefined;
    this.messageUpgrades.disconnect();
    if (this.hiding && !this.afterHideEmitted) this.hideGeneration++;
    this.hideRequestGeneration += 1;
    this.cancelPendingShow();
    this.cancelHideAnimation?.();
    this.cancelHideAnimation = undefined;
    this.pauseTimer();
    this.hovering = false;
    this.focused = false;
    if (!this.hasAttribute('data-visible') && !this.hiding) {
      this.surfaceMounted = false;
      this.interactionReady = false;
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.detachVisibilityListener();
    this.releaseLabelReferenceObservation();
    this.announcements.adopted();
    this.focusReturnTarget = undefined;
    this.pendingFocusRepair = undefined;
  }

  private detachVisibilityListener(): void {
    this.dismissTimer.detachVisibility();
  }

  private releaseLabelReferenceObservation(): void {
    for (const cleanup of this.labelReferenceCleanups.splice(0)) cleanup();
  }

  private startTimer(): void {
    if (this.progressStartElapsedMs !== 0) {
      this.dismissTimer.resetElapsed();
      this.resyncProgressRing();
    }
    this.dismissTimer.start();
  }

  private resumeTimer = (): void => {
    this.dismissTimer.resume();
  };

  private pauseTimer = (): void => {
    this.dismissTimer.pause();
  };

  private clearTimer(): void {
    this.dismissTimer.clear();
  }

  /**
   * Wait for the actual CSS transition/animation on the toast surface. The
   * computed duration is intentionally read at runtime so a consumer's
   * `--lr-toast-show-duration`/`--lr-toast-hide-duration` override keeps
   * lifecycle events and removal in sync with the pixels on screen. A small
   * timeout remains as a safety net for zero-duration transitions, disabled
   * animation, and browsers that do not dispatch an end event.
   */
  private waitForVisualCompletion(kind: 'show' | 'hide'): Promise<void> {
    const previous =
      kind === 'show' ? this.cancelShowAnimation : this.cancelHideAnimation;
    previous?.();
    const surface = this.shadowRoot?.querySelector<HTMLElement>(
      '[part="toast-item"]'
    );
    const watch = waitForTransitionSettle(surface ?? null, this, {
      reducedMotion: prefersReducedMotion(this),
      includeAnimation: true,
    });
    if (!watch.pending) return watch.finished;
    const cancelKey = kind === 'show' ? 'cancelShowAnimation' : 'cancelHideAnimation';
    const cancel = (): void => watch.cancel();
    this[cancelKey] = cancel;
    return watch.finished.then(() => {
      if (this[cancelKey] === cancel) this[cancelKey] = undefined;
    });
  }

  // Hover and focus are tracked as independent pause reasons so that
  // releasing one (e.g. Shift-Tabbing focus away) only resumes the timer
  // once *neither* modality still holds the toast paused -- otherwise a
  // pointer resting on the toast would see it auto-dismiss out from under
  // it the moment focus alone moved away, or vice versa.
  private onPointerEnter = (): void => {
    this.hovering = true;
    this.pauseTimer();
  };

  private onPointerLeave = (): void => {
    this.hovering = false;
    if (!this.focused && !this.hiding) this.resumeTimer();
  };

  private onFocusIn = (event: FocusEvent): void => {
    const previous = event.relatedTarget as HTMLElement | null;
    if (
      previous?.nodeType === 1 &&
      !composedContains(this, previous) &&
      previous.isConnected
    ) {
      // A neighbouring toast can hand off focus just before it removes itself. Carry the
      // original page control through the stack so the last dismissal can still return to it.
      const source = closestOf(previous, tag('toast-item'));
      this.focusReturnTarget = source instanceof LyraToastItem && source.parentNode === this.parentNode
        ? source.focusReturnTarget
        : previous;
    }
    this.pendingFocusRepair = captureActiveFocusRepair(this);
    this.focused = true;
    this.pauseTimer();
  };

  private onFocusOut = (event: FocusEvent): void => {
    // Focus moving between this toast's own controls (a slotted action and the close button) never
    // releases the focus pause: resuming here, before the matching focusin, could expire a duration
    // shortened while focused and dismiss the toast mid-Tab.
    const next = event.relatedTarget as Node | null;
    if (next?.nodeType === 1 && composedContains(this, next as Element)) return;
    if (event.relatedTarget === null && this.hasAttribute('data-visible')) {
      const parent = this.parentElement;
      const clearIfStillOwned = (): void => {
        if (this.isConnected && this.parentElement === parent)
          this.pendingFocusRepair = undefined;
      };
      (this.ownerDocument.defaultView ?? globalThis).queueMicrotask(clearIfStillOwned);
    } else if (next?.nodeType === 1) this.pendingFocusRepair = undefined;
    this.focused = false;
    if (!this.hovering && !this.hiding) this.resumeTimer();
  };

  // A stack of several simultaneously-open toasts otherwise gives every
  // close button the same bare "Close" label, so screen-reader/switch-access
  // users can't tell which toast a given button dismisses without first
  // activating it. Deriving the label from the toast's own message content
  // mirrors combobox's per-item "Remove X" labeling for the same reason.
  //
  // Rich, non-interactive default-slot markup is part of the message. Named-slot content and
  // actionable descendants are excluded so an icon or appended Undo button cannot contaminate
  // the close control's contextual name.
  private observeMessageNode(node: Node): void {
    if (!this.messageObserver) return;
    if (node.nodeType === 3) {
      this.messageObserver.observe(node, { characterData: true });
      return;
    }
    if (node.nodeType !== 1 && node.nodeType !== 11) return;
    this.messageObserver.observe(node, {
      attributes: true,
      attributeFilter: [
        'alt',
        'aria-hidden',
        'aria-label',
        'aria-labelledby',
        'class',
        'contenteditable',
        'hidden',
        'href',
        'inert',
        'id',
        'role',
        'slot',
        'style',
        'tabindex',
      ],
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  private bindMessageObserverTargets(): void {
    this.releaseLabelReferenceObservation();
    if (!this.messageObserver) return;
    this.messageObserver.disconnect();
    this.observeMessageNode(this);
    if (this.hasAttribute('data-visible')) {
      let ancestor = composedParentElement(this);
      while (ancestor) {
        this.messageObserver.observe(ancestor, {
          attributes: true,
          attributeFilter: ['aria-hidden', 'class', 'hidden', 'inert', 'style'],
        });
        ancestor = composedParentElement(ancestor);
      }
    }
    for (const slot of this.querySelectorAll<HTMLSlotElement>('slot')) {
      for (const assigned of slot.assignedNodes({ flatten: true }))
        this.observeMessageNode(assigned);
    }
  }

  private bindLabelReferenceObservation(
    roots: ReadonlySet<Document | ShadowRoot>,
    ids: ReadonlySet<string>,
    referenced: ReadonlySet<Element>,
  ): void {
    this.releaseLabelReferenceObservation();
    if (!this.isConnected || !roots.size || !ids.size) return;
    const Observer = this.ownerDocument.defaultView?.MutationObserver;
    for (const root of roots) {
      const release = subscribeInheritedAttributes(root, Observer, {
        attributes: ['id'],
        childList: true,
        changed: (records) => {
          if (!this.isConnected) return;
          if (labelReferenceRecordsMatter(records, ids, referenced, roots)) {
            this.bindMessageObserverTargets();
            this.recomputeMessageText();
          }
        },
      });
      if (release) this.labelReferenceCleanups.push(release);
    }
  }

  private recomputeMessageText(): void {
    const renderRoot = (this as unknown as { renderRoot?: ParentNode })
      .renderRoot;
    const slot = renderRoot?.querySelector<HTMLSlotElement>('slot:not([name])');
    const lightDomNodes = (
      this as unknown as { childNodes?: NodeListOf<ChildNode> }
    ).childNodes;
    const messageNodes = slot
      ? slot.assignedNodes()
      : Array.from(lightDomNodes ?? []).filter(
          (node) =>
            node.nodeType !== 1 || !attributeOf(node, 'slot')
        );
    const result = composedAccessibilityTextResult(messageNodes, {
      requireRendered: false,
      shouldPrune: (element) => {
        const slotName = attributeOf(element, 'slot');
        if (slotName !== null && slotName !== '') return true;
        if (isActionableElement(element)) return true;
        this.messageUpgrades.observeElement(element);
        return (
          element.hasAttribute('tabindex') &&
          attributeOf(element, 'tabindex') !== '-1'
        );
      },
      ancestorBoundary: slot ?? this,
      skipRootAncestorValidation: true,
    });
    this.messageText = result.text.trim().replace(/\s+/g, ' ');
    this.messageTextTruncated = result.truncated;
    this.bindLabelReferenceObservation(
      result.labelReferenceRoots,
      result.labelReferenceIds,
      result.referencedElements,
    );
    for (const reference of result.referencedElements)
      this.observeMessageNode(reference);
    for (const root of result.traversedShadowRoots)
      this.observeMessageNode(root);
  }

  private announceMessage(force = false): void {
    const message = this.messageText;
    const announcement = this.messageTextTruncated
      ? message
        ? `${message}…`
        : this.localize('toastContentIncomplete')
      : message;
    if (!force && announcement === this.lastAnnouncedMessage) return;
    this.lastAnnouncedMessage = announcement;
    this.announcements.announce(announcement, isAssertiveVariant(this.variant) ? 'assertive' : 'polite');
  }

  private get closeLabel(): string {
    const text = this.messageText;
    if (!text && this.messageTextTruncated) {
      return this.localize('closeWithContext', undefined, {
        snippet: this.localize('toastContentIncomplete'),
      });
    }
    if (!text) return this.localize('close');
    const { snippet, truncated } = text.length <= CLOSE_LABEL_GRAPHEME_LIMIT
      ? { snippet: text, truncated: false }
      : truncateGraphemes(text, CLOSE_LABEL_GRAPHEME_LIMIT, this.effectiveLocale);
    if (this.messageTextTruncated || truncated) {
      return this.localize('closeWithTruncatedContext', undefined, { snippet });
    }
    return this.localize('closeWithContext', undefined, { snippet });
  }

  /** Hide with animation, then remove from the DOM. A vetoed manual request leaves the current
   * countdown untouched; a vetoed auto-dismiss request restarts the full normalized duration. */
  async hide(): Promise<void> {
    await this.requestHide('programmatic');
  }

  private requestHide(reason: NotificationDismissReason): Promise<void> {
    if (this.hideRequest) return this.hideRequest;
    if (this.hiding) return Promise.resolve();
    const generation = ++this.hideRequestGeneration;
    const wasConnected = this.isConnected;
    const startDocument = this.ownerDocument;
    let resolve!: () => void;
    let reject!: (reason?: unknown) => void;
    const completion = new Promise<void>(
      (resolveCompletion, rejectCompletion) => {
        resolve = resolveCompletion;
        reject = rejectCompletion;
      }
    );
    this.hideRequest = completion;
    const abortVeto = (): Promise<void> => {
      if (reason === 'timeout') {
        this.dismissTimer.resetElapsed();
        // Recreate the SVG animation in the same transaction as the timer reset. Merely changing
        // elapsedMs leaves the finished CSS animation attached to its existing DOM node, making
        // the ring look expired for the entire retry interval.
        this.resyncProgressRing();
        if (this.isConnected && !this.hovering && !this.focused)
          this.resumeTimer();
      }
      if (this.hideRequest === completion) this.hideRequest = undefined;
      resolve();
      return completion;
    };
    const abortInterrupted = (): Promise<void> => {
      if (this.hideRequest === completion) this.hideRequest = undefined;
      resolve();
      return completion;
    };
    const interrupted = (): boolean =>
      this.hideRequest !== completion ||
      this.hideRequestGeneration !== generation ||
      this.hiding ||
      (wasConnected && (!this.isConnected || this.ownerDocument !== startDocument));
    // Emitted before any teardown so a veto leaves the item exactly as it was -- still visible,
    // instead of half-dismissed. A timeout has no remaining countdown once its callback runs, so
    // restart it from the full current duration after a veto; repeated vetoes therefore retry at
    // deterministic intervals instead of making the toast immortal.
    if (this.emit('lr-close-request', { reason }, { cancelable: true }).defaultPrevented) {
      return abortVeto();
    }
    if (interrupted()) return abortInterrupted();
    this.hiding = true;
    this.showGeneration += 1;
    this.showFrame.cancel();
    this.clearShowTransitionHold();
    this.showAccepted = false;
    this.showCompletionGeneration += 1;
    // Reflect the disabled state on the DOM node synchronously, not just via the reactive binding
    // in render(). Lit's update lands on the next microtask, which is too late for a screen reader
    // (or a second rapid click) inspecting the control immediately after an accepted dismissal.
    // Keep this after the veto point so a blocked dismissal leaves the close control operable.
    this.shadowRoot
      ?.querySelector<HTMLElement>('[part="close-button"]')
      ?.setAttribute('aria-disabled', 'true');
    this.cancelShowAnimation?.();
    this.cancelShowAnimation = undefined;
    this.clearTimer();
    this.removeAttribute('data-visible');
    this.bindMessageObserverTargets();
    this.setAttribute('data-hiding', '');
    this.emit('lr-hide', { reason });
    this.emit('lr-close', { reason });
    void this.completeHide().then(
      () => {
        if (this.hideRequest === completion) this.hideRequest = undefined;
        resolve();
      },
      (reason: unknown) => {
        if (this.hideRequest === completion) this.hideRequest = undefined;
        reject(reason);
      }
    );
    return completion;
  }

  private async completeHide(): Promise<void> {
    if (this.hideCompletionRunning || this.afterHideEmitted) return;
    this.hideCompletionRunning = true;
    const generation = this.hideGeneration;
    await this.waitForVisualCompletion('hide');
    const interrupted = (): boolean => generation !== this.hideGeneration || !this.isConnected;
    // Returning focus runs page listeners, which can remove or move this toast.
    if (!interrupted() && !this.afterHideEmitted) this.repairFocusBeforeRemoval();
    this.hideCompletionRunning = false;
    // Disconnect cancels the visual wait. A reconnect must start a fresh wait against the newly
    // rendered surface rather than treating that cancellation as successful completion.
    if (interrupted()) {
      if (this.isConnected) await this.completeHide();
      return;
    }
    if (this.afterHideEmitted) return;
    this.afterHideEmitted = true;
    this.emit('lr-after-hide');
    this.remove();
  }

  private repairFocusBeforeRemoval(): void {
    const active = activeFocusFromHost(this);
    if (!composedContains(this, active)) return;

    this.focusAdjacentToastOrReturn();
  }

  /** Ordered focus targets for a toast leaving the stack: the close buttons of the following and
   * then the preceding visible toasts, nearest first, and finally the control focus arrived from.
   * Every eligible candidate is listed so the shared focus helpers can skip one that cannot take
   * focus (an inert or hidden host, say) instead of stranding focus on the body. */
  private focusRepairCandidates(): HTMLElement[] {
    const candidates: HTMLElement[] = [];
    const collect = (
      direction: 'nextElementSibling' | 'previousElementSibling'
    ): void => {
      for (let element = this[direction]; element; element = element[direction]) {
        if (element.localName !== tag('toast-item')) continue;
        const item = element as LyraToastItem;
        const surface = item.shadowRoot?.querySelector<HTMLElement>(
          '[part="toast-item"]'
        );
        if (
          item.hasAttribute('data-hiding') ||
          item.hasAttribute('data-toast-queued') ||
          !item.hasAttribute('data-visible') ||
          !surface ||
          surface.hidden ||
          surface.inert
        )
          continue;
        const close = item.shadowRoot?.querySelector<HTMLButtonElement>(
          '[part="close-button"]'
        );
        if (close) candidates.push(close);
      }
    };
    collect('nextElementSibling');
    collect('previousElementSibling');
    const returnTarget = this.focusReturnTarget;
    if (
      returnTarget?.isConnected &&
      returnTarget.ownerDocument === this.ownerDocument &&
      !composedContains(this, returnTarget)
    )
      candidates.push(returnTarget);
    return candidates;
  }

  private focusAdjacentToastOrReturn(): void {
    focusFirstAvailable(this.focusRepairCandidates());
  }

  private renderCloseControl(): TemplateResult {
    // The glyph's own part is part of the template, so server-rendered markup carries it too.
    const close = html`<span part="close-icon">${iconFrame(svg`
      <line x1="18" y1="6" x2="6" y2="18"></line>
      <line x1="6" y1="6" x2="18" y2="18"></line>
    `, 'close-icon__svg')}</span>`;
    const duration = this.safeDuration;
    if (!Number.isFinite(duration) || duration <= 0) return close;

    return html`
      <span part="progress-ring" aria-hidden="true">
        ${keyed(
          this.progressRun,
          html`
            <svg
              part="progress-ring__base progress-ring__progress-ring"
              viewBox="0 0 20 20"
              focusable="false"
            >
              <circle
                part="progress-ring__track"
                cx="10"
                cy="10"
                r="8"
                pathLength="1"
              ></circle>
              <circle
                part="progress-ring__indicator"
                cx="10"
                cy="10"
                r="8"
                pathLength="1"
                style=${styleMap({
                  'animation-duration': `${duration}ms`,
                  'animation-delay': `-${Math.min(this.progressStartElapsedMs, duration)}ms`,
                })}
              ></circle>
            </svg>
          `
        )}
        <span part="progress-ring__label">${close}</span>
      </span>
    `;
  }

  override render(): TemplateResult {
    return html`
      <div
        part="toast-item"
        data-lr-glass-surface
        ?hidden=${!this.surfaceMounted}
        ?inert=${!this.interactionReady}
        @pointerdown=${this.slideHold}
        @pointerenter=${this.onPointerEnter}
        @pointerleave=${this.onPointerLeave}
        @focusin=${this.onFocusIn}
        @focusout=${this.onFocusOut}
      >
        <span part="accent" aria-hidden="true"></span>
        ${this.withIcon
          ? html`<span part="icon"><slot name="icon"></slot></span>`
          : ''}
        <div part="content">
          <slot @slotchange=${this.onMessageSlotChange}></slot>
        </div>
        <button
          part="close-button"
          type="button"
          aria-label=${this.closeLabel}
          aria-disabled=${this.hiding ? 'true' : 'false'}
          @click=${() => void this.requestHide('close-button')}
        >
          ${this.renderCloseControl()}
        </button>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-toast-item': LyraToastItem;
  }
}
