import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property } from 'lit/decorators.js';
import { closeIcon } from '../../../internal/icons.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  nearestExternalFocusTarget,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { tag } from '../../../internal/prefix.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { OwnerAnimationFrameWaiter } from '../../../internal/owner-animation-frame.js';
import { finiteDuration } from '../../../internal/numbers.js';
import { deepActiveElementIn as deepActiveElement } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  optionalLiteralSetConverter,
  blankNumberConverter,
} from '../../../internal/converters.js';
import {
  writeOptionalSize,
  optionalSizeConverter,
  type LyraAppearance,
  type LyraSize,
} from '../../../internal/variants.js';
import { contextualSizes } from '../../../internal/contextual-vocabulary.styles.js';
import { semanticVariantConverter, type SemanticVariant } from '../../../internal/semantic-variant.js';
import { variants } from '../../../internal/variants.styles.js';
import { getToastRegion } from '../toast/toast-region.js';
import {
  TOAST_REGION_ENQUEUE,
  TOAST_REGION_EVICT,
  TOAST_REGION_REJECT,
  TOAST_REGION_SET_ACTIVE,
  toastRegionControllerFor,
  type NotificationDismissReason,
  type ToastRegionController,
} from '../toast/toast-region-protocol.js';
import { styles } from './alert.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_close } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** Shoelace's physical countdown direction. */
export type AlertCountdown = 'rtl' | 'ltr' | undefined;
/** Alert tones; `primary` and `brand` resolve through Lyra's shared brand row. */
export type AlertVariant = SemanticVariant;

const ALERT_VARIANT = semanticVariantConverter('primary');
// Same opt-in shape as `size` below -- an unsupported value is absent, not a fallback member -- so
// both read from the one shared helper instead of a second hand-rolled copy in this file.
const ALERT_COUNTDOWN = optionalLiteralSetConverter<Exclude<AlertCountdown, undefined>>([
  'rtl',
  'ltr',
]);

export interface LyraAlertEventMap {
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-close-request': CustomEvent<{ reason: NotificationDismissReason }>;
  'lr-close': CustomEvent<{ reason: NotificationDismissReason }>;
  'lr-after-hide': CustomEvent<null>;
}

/** The light-DOM host role the alert restores whenever an author clears it. */
const DEFAULT_ALERT_ROLE = 'alert';

interface AlertTransitionRequest {
  cancelled: boolean;
  readonly completion: Promise<void>;
  readonly target: boolean;
  resolve: () => void;
  settled: boolean;
}

interface AlertAutoHideTimer {
  readonly owner: Window;
  readonly deadline: number;
  id?: number;
}

/**
 * `<lr-alert>` — a closed-by-default inline alert that can also move into the shared toast stack.
 * It mirrors the public `<sl-alert>` contract under the `lr-` prefix. `lr-show`/`lr-hide` are
 * cancelable veto points, matching every other Lyra component that emits them; the settled
 * `lr-after-*` notifications are not. Initial `open` markup establishes state without emitting a
 * transition event, so it is never vetoable. The light-DOM host owns `role="alert"`; its slotted
 * message is therefore the one assertive semantic surface for both static and later-open alerts,
 * without a duplicate shadow or shared live region. The optional icon wrapper remains visible as
 * decorative chrome while its flattened subtree is inert and hidden from the accessibility tree.
 * Accepted transitions resume after reconnect and emit at most one matching terminal event;
 * method promises still settle if a disconnect proves lasting.
 *
 * @customElement lr-alert
 * @slot - The alert's main content.
 * @slot icon - Optional decorative leading icon. Its flattened subtree remains visible but is
 *   inert and hidden from assistive technology.
 * @slot actions - Optional actions (for example a Retry or Clear `<lr-button>`), laid out at the
 *   inline end of the message when the alert is wide and wrapping below it when narrow, with no
 *   container query: the message keeps `--lr-alert-actions-message-min-size` before they wrap.
 *   A one-line message and the icon centre on the actions, with or without a close control.
 *   They sit inside the host's `role="alert"`, so keep their labels short.
 * @event lr-show - The alert is about to open. Cancelable — `preventDefault()` leaves it
 *   closed and the reflected attribute untouched.
 * @event lr-after-show - Emitted after the alert's show motion completes. Noncancelable.
 * @event lr-hide - The alert is about to close, including an auto-hide expiry. Cancelable on
 *   the same terms as `lr-show`.
 * @event lr-close-request - Cancelable dismissal request after lr-hide. Detail contains the dismissal reason.
 * @event lr-close - Dismissal committed. Detail contains the same reason.
 * @event lr-after-hide - Emitted after the alert's hide motion completes. Noncancelable.
 * @csspart base - The component's base wrapper.
 * @csspart close-button - The close button.
 * @csspart close-button__base - Compatibility alias for the close button's base part; it is on
 *   the same native button as `close-button`.
 * @csspart icon - The optional inert, aria-hidden icon wrapper.
 * @csspart message - The alert's main-content wrapper.
 * @csspart body - The flex-wrap row holding the message and the actions.
 * @csspart actions - The actions wrapper (hidden while the `actions` slot is empty).
 * @cssprop [--lr-alert-close-hover-bg=color-mix(in oklab,transparent,var(--lr-color-mix-partner) var(--lr-color-mix-hover))] -
 *   The close button's hover background, scoped so a consumer can retint just this control
 *   without touching the shared `--lr-color-mix-partner`/`--lr-color-mix-hover` tokens every
 *   other interactive surface in the library also reads.
 * @cssprop [--lr-alert-close-active-bg=color-mix(in oklab,var(--lr-alert-close-hover-bg,transparent),var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 *   The close button's pressed background; unset, it mixes from `--lr-alert-close-hover-bg`.
 * @cssprop [--lr-alert-actions-gap=var(--lr-space-s)] - Space between the actions, and between the
 *   message and the actions when they wrap below it.
 * @cssprop [--lr-alert-actions-message-min-size=14rem] - Width the message keeps beside the
 *   actions before they wrap below it.
 * @cssprop --lr-alert-bg - Panel background.
 * @cssprop --lr-alert-border-color - Panel border color.
 * @cssprop --lr-alert-color - Panel text color.
 * @cssprop --lr-alert-radius - Panel corner radius.
 * @cssprop --lr-alert-shadow - Panel shadow.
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
 * @since 8.0.0
 */
export class LyraAlert extends LyraElement<LyraAlertEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    close: LYRA_DEFAULT_close,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, variants, contextualSizes, styles];

  /** Light-DOM semantic role for the projected message. Reflected so server renderers can
   * serialize the default before browser connection; an authored role continues to win. */
  @property({ reflect: true }) override role: string | null = 'alert';

  private _open = false;

  /**
   * Whether the alert is visible. The attribute reflects method and property changes.
   * @default false
   */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    this.requestOpenState(Boolean(next));
  }

  private requestOpenState(normalized: boolean, reason: NotificationDismissReason = 'programmatic'): boolean {
    if (normalized === this._open) return true;
    if (this.openRequest) return this.openRequest.target === normalized;
    const repair = normalized
      ? null
      : captureComposedFocusRepair(this, () => nearestExternalFocusTarget(this));
    // The veto point sits ahead of the state change because every path -- `show()`, `hide()`,
    // `toast()`, the close button, the auto-hide timer, and reflected-attribute writes -- funnels
    // through this request. Initial declarative `open` markup is state, not a transition, so it
    // emits no lifecycle event and is not vetoable.
    let request: AlertTransitionRequest | undefined;
    if (this.hasUpdated) {
      let resolve!: () => void;
      const completion = new Promise<void>((resolveCompletion) => {
        resolve = resolveCompletion;
      });
      request = { target: normalized, completion, resolve, settled: false, cancelled: false };
      // Publish the request before dispatch. A listener that calls show()/hide() again therefore
      // observes and awaits this exact request instead of starting a second veto point.
      this.openRequest = request;
      this.transitionPromise = completion;
      if (this.emit(normalized ? 'lr-show' : 'lr-hide', null, { cancelable: true }).defaultPrevented ||
          (!normalized && this.emit('lr-close-request', { reason }, { cancelable: true }).defaultPrevented)) {
        // A veto that arrived through the reflected attribute would otherwise leave the attribute
        // disagreeing with the property.
        this.toggleAttribute('open', this._open);
        if (this.openRequest === request) this.openRequest = undefined;
        this.cancelTransition(request);
        // The vetoed request never became the transition; a show() or hide() awaiting afterwards
        // must still wait for the one that is running.
        this.transitionPromise = this.transitionRequest?.completion ?? Promise.resolve();
        return false;
      }
    }
    if (this.transitionRequest) this.cancelTransition(this.transitionRequest);
    const previous = this._open;
    if (repair) applyComposedFocusRepair(repair);
    this._open = normalized;
    this.requestUpdate('open', previous);
    if (request) {
      if (this.openRequest === request) this.openRequest = undefined;
      this.transitionRequest = request;
      void this.runTransition(request);
      if (!normalized) this.emit('lr-close', { reason });
    }
    return true;
  }

  /** Enables the localized close action. */
  @property({ type: Boolean, reflect: true }) closable = false;

  /** Panel fill treatment. The untiered panel uses its variant's quiet fill and border. */
  @property({ reflect: true, useDefault: true }) appearance: LyraAppearance = 'filled-outlined';

  private _size?: LyraSize;

  /** Density tier on the library's one size ladder, in either spelling — `2xs`/`xs`/`s`/`m`/`l`/
   *  `xl`, or Web Awesome's and Shoelace's `small`/`medium`/`large`. A Lyra addition on top of the
   *  pinned Shoelace surface, and opt-in for that reason: with no size the panel keeps the exact
   *  padding and inherited text size it shipped with, so migrated markup renders unchanged. A tier
   *  scales the panel's padding and text together and takes `<lr-callout>`'s tier values for both,
   *  keeping the same constant gap, so a tiered alert and a tiered callout of the same size line
   *  up in one column. Their UNSET states are NOT interchangeable, deliberately: with no tier this
   *  panel keeps a fixed gutter and inherits the ambient text size — its exact pre-ladder
   *  rendering — while an untiered `<lr-callout>` reads the ambient form-control slots and falls
   *  back to `--lr-space-m` / `--lr-font-size-m`. Pinning a default tier here would resize every
   *  alert that shipped before the ladder reached this component. Unsupported values normalize to
   *  the omitted state and remove the attribute. */
  @property({ reflect: true, converter: optionalSizeConverter })
  get size(): LyraSize | undefined {
    return this._size;
  }
  set size(next: LyraSize | undefined) {
    writeOptionalSize(this, this._size, next, value => { this._size = value; });
  }

  private _countdown: AlertCountdown;

  /** Physical direction in which the optional visual countdown empties. Unsupported values
   *  normalize to the omitted default. */
  @property({ reflect: true, converter: ALERT_COUNTDOWN })
  get countdown(): AlertCountdown {
    return this._countdown;
  }
  set countdown(next: AlertCountdown) {
    const normalized = ALERT_COUNTDOWN.normalizeReflected(this, 'countdown', next);
    const old = this._countdown;
    if (old === normalized) return;
    this._countdown = normalized;
    this.requestUpdate('countdown', old);
  }

  /** Milliseconds before automatic dismissal; `Infinity` disables automatic dismissal.
   * Removing the attribute restores persistence. A hidden document pauses the countdown. */
  @property({ converter: blankNumberConverter(Infinity), useDefault: true }) duration: number = Infinity;

  private _variant: AlertVariant = 'primary';

  /** Semantic alert tone. Unsupported values normalize to `primary`. */
  @property({ reflect: true, converter: ALERT_VARIANT })
  get variant(): AlertVariant {
    return this._variant;
  }
  set variant(next: AlertVariant) {
    const normalized = ALERT_VARIANT.normalizeReflected(this, 'variant', next);
    const old = this._variant;
    if (old === normalized) return;
    this._variant = normalized;
    this.requestUpdate('variant', old);
  }

  // Seeded from real light DOM before the first render, so an initially-slotted icon never waits
  // for `slotchange` and fallback-only/empty content never reserves an icon column.
  private readonly slotPresence = new SlotPresenceController(this);

  private transitionToken = 0;
  private readonly frameWaiter = new OwnerAnimationFrameWaiter(this);
  private transitionPromise: Promise<void> = Promise.resolve();
  private openRequest?: AlertTransitionRequest;
  private transitionRequest?: AlertTransitionRequest;
  private autoHideTimer?: AlertAutoHideTimer;
  private autoHideRemaining?: number;
  private visibilityDocument?: Document;
  private countdownAnimation?: Animation;
  private hovering = false;
  private focused = false;
  private focusReturnTarget?: HTMLElement;
  private pendingFocusRepair?: ComposedFocusRepairSnapshot;
  private toastPromise?: Promise<void>;
  private toastResolve?: () => void;
  private toastAfterHide?: (event: Event) => void;
  private toastConnectionGeneration = 0;
  private toastLifecycleGeneration = 0;
  private toastRegionOwner?: ToastRegionController;
  private toastRegionActive = false;
  private toastActivationStarted = false;

  constructor() {
    super();
    // Own interaction at the host boundary so hovering slotted content or focusing any composed
    // descendant restarts the same timer instead of depending on which shadow child was hit.
    this.addEventListener('pointerenter', this.onPointerEnter);
    this.addEventListener('pointerleave', this.onPointerLeave);
    this.addEventListener('focusin', (event) => this.onFocusIn(event as FocusEvent));
    this.addEventListener('focusout', (event) => this.onFocusOut(event as FocusEvent));
  }

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'role' && value === null) {
      // Restore the default on both sides. While Lit reflects `role = null` it ignores attribute
      // writes, so the attribute alone would leave the property null.
      this.role = DEFAULT_ALERT_ROLE;
      this.setAttribute('role', DEFAULT_ALERT_ROLE);
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.visibilityDocument = this.ownerDocument;
    this.visibilityDocument.addEventListener('visibilitychange', this.onVisibilityChange);
    this.toastConnectionGeneration += 1;
    if (!this.hasAttribute('role')) this.setAttribute('role', 'alert');
    if (this.toastPromise) {
      const currentController = toastRegionControllerFor(this);
      if (currentController && currentController !== this.toastRegionOwner) {
        currentController[TOAST_REGION_ENQUEUE](this);
      }
      const completion = this.toastPromise;
      const generation = this.toastLifecycleGeneration;
      const owner = this.toastRegionOwner;
      if (owner && this.parentElement !== owner) {
        const settleLostOwnership = (): void => {
          if (
            this.toastPromise === completion &&
            this.toastLifecycleGeneration === generation &&
            this.parentElement !== owner
          ) {
            this.finishToast();
          }
        };
        const view = this.ownerDocument.defaultView;
        if (view) view.queueMicrotask(settleLostOwnership);
        else queueMicrotask(settleLostOwnership);
      }
      if (!this.toastRegionActive) return;
      this.beginToastActivation();
    }
    if (this.transitionRequest) {
      void this.runTransition(this.transitionRequest);
      return;
    }
    if (!this.hasUpdated || !this.open) return;
    this.removeAttribute('data-alert-showing');
    this.removeAttribute('data-alert-hiding');
    const ownerDocument = this.ownerDocument;
    ownerDocument.defaultView?.queueMicrotask(() => {
      if (this.isConnected && this.ownerDocument === ownerDocument && this.open) {
        this.restartAutoHide();
      }
    });
  }

  override disconnectedCallback(): void {
    this.visibilityDocument?.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.visibilityDocument = undefined;
    const activeElement = deepActiveElement(this.ownerDocument);
    if (
      !this.pendingFocusRepair &&
      activeElement &&
      typeof (activeElement as HTMLElement).focus === 'function'
    ) {
      this.pendingFocusRepair = captureComposedFocusRepair(this, activeElement as HTMLElement) ?? undefined;
    }
    const toastConnectionGeneration = ++this.toastConnectionGeneration;
    const transitionBelongedToToast = Boolean(this.toastPromise);
    this.transitionToken++;
    this.frameWaiter.cancel();
    this.clearAutoHide();
    this.removeAttribute('data-alert-showing');
    this.removeAttribute('data-alert-hiding');
    this.hovering = false;
    this.focused = false;
    const settleLastingToastDisconnect = (): void => {
      if (
        toastConnectionGeneration === this.toastConnectionGeneration &&
        !this.isConnected &&
        this.toastPromise
      ) {
        this.finishToast();
      }
      if (
        toastConnectionGeneration === this.toastConnectionGeneration &&
        !this.isConnected &&
        this.transitionRequest
      ) {
        if (transitionBelongedToToast) this.cancelTransition(this.transitionRequest);
        else this.settleTransitionCompletion(this.transitionRequest);
      }
      if (toastConnectionGeneration === this.toastConnectionGeneration && !this.isConnected) {
        // A lasting removal ends every focus relationship with the former position.
        this.pendingFocusRepair = undefined;
        this.focusReturnTarget = undefined;
      }
    };
    const view = this.ownerDocument.defaultView;
    if (view) view.queueMicrotask(settleLastingToastDisconnect);
    else queueMicrotask(settleLastingToastDisconnect);
    super.disconnectedCallback();
  }

  override firstUpdated(changed: PropertyValues<this>): void {
    super.firstUpdated(changed);
    if (this.open) this.restartAutoHide();
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (
      this.open &&
      !changed.has('open') &&
      (changed.has('duration') || changed.has('countdown'))
    ) {
      this.restartAutoHide();
    }
  }

  /** Show the alert and resolve after show motion and `lr-after-show` complete. */
  async show(): Promise<void> {
    // A method call is an operation, even during the element's first update. Defer until that
    // baseline render exists so it runs the lifecycle instead of being mistaken for silent
    // initial declarative state.
    if (!this.hasUpdated) await this.updateComplete;
    if (!this.open && !this.requestOpenState(true)) return;
    await this.transitionPromise;
  }

  /** Hide the alert and resolve after hide motion and `lr-after-hide` complete. */
  async hide(): Promise<void> {
    if (!this.hasUpdated) await this.updateComplete;
    if (this.open && !this.requestOpenState(false)) return;
    await this.transitionPromise;
  }

  /**
   * Move this alert into Lyra's singleton logical top-end toast region, first loading the toast
   * elements if the page has not registered them. The returned promise
   * resolves after the alert hides and is removed, or after a lasting external disconnect; the
   * same instance can be toasted again later. An already-open alert queued behind the active
   * window becomes hidden and inert without replaying its show lifecycle when promoted; focus in
   * that surface is repaired through the shared composed-focus contract before it becomes
   * unavailable. If its owner document cannot provide an upgraded bounded region controller, the
   * unavailable request is removed and settled without fallback.
   */
  toast(): Promise<void> {
    if (this.toastPromise) return this.toastPromise;

    let resolveCompletion!: () => void;
    const completion = new Promise<void>((resolve) => {
      resolveCompletion = resolve;
    });
    this.toastPromise = completion;
    this.toastResolve = resolveCompletion;
    this.toastLifecycleGeneration += 1;
    this.toastActivationStarted = false;

    const onAfterHide = (event: Event): void => {
      if (event.target !== this) return;
      if (this.toastRegionOwner && this.parentElement === this.toastRegionOwner) this.remove();
      this.finishToast();
    };
    this.toastAfterHide = onAfterHide;
    this.addEventListener('lr-after-hide', onAfterHide);
    const enqueue = (): void => {
      if (this.toastPromise !== completion) return;
      const region = getToastRegion(undefined, this.ownerDocument);
      const controller = region as Partial<ToastRegionController>;
      if (typeof controller[TOAST_REGION_ENQUEUE] === 'function') {
        controller[TOAST_REGION_ENQUEUE](this);
      } else {
        // An adopted, already-upgraded alert can outlive the registry that defined it. Do not fall
        // back to an unbounded unknown `<lr-toast>` in that owner document: discard the unavailable
        // operation and settle the public promise deterministically.
        if (region.childElementCount === 0) region.remove();
        this.remove();
        this.finishToast();
      }
    };
    // Dynamic so an alert that is never toasted does not ship the toast stack.
    if (this.ownerDocument.defaultView?.customElements.get(tag('toast'))) enqueue();
    else void import('../../lr-toast.js').then(enqueue, enqueue);

    return completion;
  }

  /** @internal */
  [TOAST_REGION_SET_ACTIVE](owner: ToastRegionController, active: boolean): void {
    if (this.parentElement !== owner) return;
    let resolvedFocusTarget: HTMLElement | null | undefined;
    const focusTarget = (): HTMLElement | null => {
      if (resolvedFocusTarget !== undefined) return resolvedFocusTarget;
      resolvedFocusTarget = this.focusReturnTarget?.isConnected && !composedContains(this, this.focusReturnTarget)
        ? this.focusReturnTarget
        : nearestExternalFocusTarget(this);
      return resolvedFocusTarget;
    };
    const focusRepair = active
      ? this.pendingFocusRepair
      : this.pendingFocusRepair ?? captureComposedFocusRepair(this, focusTarget);
    const returnFocusTarget = !active && focusRepair ? focusTarget() : null;
    this.toastRegionOwner = owner;
    this.toastRegionActive = active;
    this.toggleAttribute('data-toast-queued', !active);
    // A previously rendered/open alert can be moved into a full region. Reflect queue ownership on
    // its existing surface synchronously, then schedule the same state into Lit's next render so
    // promotion cannot reveal stale hidden/inert attributes.
    const base = this.base;
    if (base) {
      base.hidden = !active;
      base.inert = !active;
    }
    this.requestUpdate();
    if (active) {
      if (focusRepair) applyComposedFocusRepair(focusRepair);
      this.pendingFocusRepair = undefined;
      if (this.transitionRequest) void this.runTransition(this.transitionRequest);
      this.beginToastActivation();
    } else {
      this.transitionToken += 1;
      if (focusRepair) applyComposedFocusRepair(focusRepair, returnFocusTarget);
      this.pendingFocusRepair = undefined;
      this.clearAutoHide();
    }
  }

  /** @internal */
  [TOAST_REGION_EVICT](owner: ToastRegionController, _reason: 'overflow' | 'rejected'): void {
    if (this.toastRegionOwner !== owner) return;
    this.toastRegionOwner = undefined;
    this.toastRegionActive = false;
    this.removeAttribute('data-toast-queued');
    if (this.parentElement === owner) this.remove();
    this.finishToast();
  }

  private beginToastActivation(): void {
    const completion = this.toastPromise;
    const owner = this.toastRegionOwner;
    if (!completion || !owner || !this.toastRegionActive || this.toastActivationStarted) return;
    this.toastActivationStarted = true;
    const generation = this.toastLifecycleGeneration;
    void this.updateComplete.then(() => {
      if (
        this.toastPromise !== completion ||
        this.toastLifecycleGeneration !== generation ||
        this.toastRegionOwner !== owner ||
        !this.toastRegionActive ||
        !this.isConnected ||
        this.parentElement !== owner
      ) {
        return;
      }
      if (this.open) {
        this.restartAutoHide();
        return;
      }
      const accepted = this.requestOpenState(true);
      if (accepted) return;
      if (
        this.toastPromise === completion &&
        this.toastLifecycleGeneration === generation &&
        this.toastRegionOwner === owner &&
        this.parentElement === owner
      ) {
        const controller = owner as Partial<ToastRegionController>;
        if (typeof controller[TOAST_REGION_REJECT] === 'function') {
          controller[TOAST_REGION_REJECT](this);
        } else {
          if (this.parentElement === owner) this.remove();
          this.finishToast();
        }
      } else if (this.toastPromise === completion) {
        this.finishToast();
      }
    });
  }

  private finishToast(): void {
    if (this.toastAfterHide) {
      this.removeEventListener('lr-after-hide', this.toastAfterHide);
    }
    const resolve = this.toastResolve;
    this.toastAfterHide = undefined;
    this.toastResolve = undefined;
    this.toastPromise = undefined;
    this.toastRegionOwner = undefined;
    this.toastRegionActive = false;
    this.toastActivationStarted = false;
    this.toastLifecycleGeneration += 1;
    this.removeAttribute('data-toast-queued');
    this.requestUpdate();
    if (this.isConnected) {
      const base = this.base;
      if (base) {
        base.hidden = false;
        base.inert = false;
      }
      if (this.pendingFocusRepair) {
        applyComposedFocusRepair(this.pendingFocusRepair);
        this.pendingFocusRepair = undefined;
      }
    }
    resolve?.();
  }

  private settleTransitionCompletion(request: AlertTransitionRequest): void {
    if (request.settled) return;
    request.settled = true;
    request.resolve();
  }

  private cancelTransition(request: AlertTransitionRequest): void {
    request.cancelled = true;
    if (this.transitionRequest === request) this.transitionRequest = undefined;
    if (this.openRequest === request) this.openRequest = undefined;
    this.settleTransitionCompletion(request);
  }

  private finishTransition(request: AlertTransitionRequest): void {
    if (request.cancelled) return;
    if (this.transitionRequest === request) this.transitionRequest = undefined;
    if (this.openRequest === request) this.openRequest = undefined;
    this.settleTransitionCompletion(request);
  }

  private async runTransition(request: AlertTransitionRequest): Promise<void> {
    if (
      request.cancelled ||
      this.transitionRequest !== request ||
      (this.toastPromise && !this.toastRegionActive)
    ) return;
    const opening = request.target;
    const token = ++this.transitionToken;
    this.clearAutoHide();

    // `lr-show`/`lr-hide` already fired from the `open` setter, before the state changed, so a
    // listener still has a real veto; only the motion bookkeeping remains here.
    if (opening) {
      this.removeAttribute('data-alert-hiding');
      this.setAttribute('data-alert-showing', '');
    } else {
      const base = this.base;
      if (base) void base.offsetWidth;
      this.removeAttribute('data-alert-showing');
      this.setAttribute('data-alert-hiding', '');
    }

    await this.updateComplete;
    if (!this.isConnected || token !== this.transitionToken || this.transitionRequest !== request) return;

    const base = this.base;
    if (opening) {
      if (base) void base.offsetWidth;
      await this.nextFrame();
      if (!this.isConnected || token !== this.transitionToken || this.transitionRequest !== request) return;
      this.removeAttribute('data-alert-showing');
    }

    await this.waitForMotion(base);
    if (!this.isConnected || token !== this.transitionToken || this.transitionRequest !== request) return;

    if (opening) {
      this.emit('lr-after-show');
      this.restartAutoHide();
    } else {
      this.removeAttribute('data-alert-hiding');
      this.emit('lr-after-hide');
    }
    this.finishTransition(request);
  }

  private get base(): HTMLElement | null {
    return this.shadowRoot?.querySelector<HTMLElement>('[part="base"]') ?? null;
  }

  private async nextFrame(): Promise<void> {
    if (prefersReducedMotion(this)) return;
    await this.frameWaiter.wait();
  }

  private async waitForMotion(base: HTMLElement | null): Promise<void> {
    const view = this.ownerDocument.defaultView;
    if (!base || !view || prefersReducedMotion(this)) return;
    void view.getComputedStyle(base).opacity;
    // A looping decoration (for example a spinning icon styled through a part) never finishes, so
    // only finite animations can hold the show or hide transition open.
    const animations = base.getAnimations({ subtree: true }).filter((animation) => {
      const end = animation.effect?.getComputedTiming().endTime;
      return typeof end === 'number' && Number.isFinite(end);
    });
    await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
  }

  private get safeDuration(): number {
    return this.duration === Infinity ? Infinity : finiteDuration(this.duration, 0, 0);
  }

  private cancelAutoHideTimer(): void {
    const timer = this.autoHideTimer;
    if (timer?.id !== undefined) timer.owner.clearTimeout(timer.id);
    this.autoHideTimer = undefined;
  }

  private clearAutoHide(): void {
    this.cancelAutoHideTimer();
    this.autoHideRemaining = undefined;
    this.countdownAnimation?.cancel();
    this.countdownAnimation = undefined;
  }

  private restartAutoHide(): void {
    this.clearAutoHide();
    if (this.toastPromise && !this.toastRegionActive) return;
    if (!this.open || this.hovering || this.focused) return;

    const duration = this.safeDuration;
    if (duration === Infinity) return;
    this.autoHideRemaining = duration;
    this.resumeAutoHide();
  }

  private resumeAutoHide(): void {
    const duration = this.autoHideRemaining;
    const ownerDocument = this.ownerDocument;
    const owner = ownerDocument.defaultView;
    if (
      duration === undefined ||
      this.autoHideTimer ||
      !owner ||
      !this.isConnected ||
      !this.open ||
      this.hovering ||
      this.focused ||
      ownerDocument.hidden
    ) return;

    const timer: AlertAutoHideTimer = {
      owner,
      deadline: owner.performance.now() + duration,
    };
    this.autoHideTimer = timer;
    const finish = (): void => {
      if (this.autoHideTimer !== timer) return;
      if (ownerDocument.hidden) {
        this.onVisibilityChange();
        return;
      }
      this.autoHideTimer = undefined;
      this.autoHideRemaining = undefined;
      this.requestOpenState(false, 'timeout');
    };
    if (duration === 0) {
      owner.queueMicrotask(finish);
    } else {
      timer.id = owner.setTimeout(finish, duration);
      if (this.countdownAnimation) this.countdownAnimation.play();
      else this.startCountdown(duration);
    }
  }

  private onVisibilityChange = (): void => {
    if (!this.ownerDocument.hidden) {
      this.resumeAutoHide();
      return;
    }
    const timer = this.autoHideTimer;
    if (!timer) return;
    this.autoHideRemaining = Math.max(0, timer.deadline - timer.owner.performance.now());
    this.cancelAutoHideTimer();
    this.countdownAnimation?.pause();
  };

  private startCountdown(duration: number): void {
    if (
      prefersReducedMotion(this) ||
      (this.countdown !== 'ltr' && this.countdown !== 'rtl')
    ) {
      return;
    }
    const indicator = this.shadowRoot?.querySelector<HTMLElement>('.countdown');
    if (!indicator) return;
    this.countdownAnimation = indicator.animate(
      [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }],
      { duration, easing: 'linear', fill: 'forwards' },
    );
  }

  private onPointerEnter = (): void => {
    this.hovering = true;
    this.clearAutoHide();
  };

  private onPointerLeave = (): void => {
    this.hovering = false;
    if (!this.focused) this.restartAutoHide();
  };

  private onFocusIn = (event: FocusEvent): void => {
    const previous = event.relatedTarget as HTMLElement | null;
    if (
      previous?.nodeType === 1 &&
      !composedContains(this, previous) &&
      previous.isConnected
    ) {
      this.focusReturnTarget = previous;
    }
    const activeElement = deepActiveElement(this.ownerDocument);
    this.pendingFocusRepair =
      activeElement && typeof (activeElement as HTMLElement).focus === 'function'
        ? captureComposedFocusRepair(this, activeElement as HTMLElement) ?? undefined
        : undefined;
    this.focused = true;
    this.clearAutoHide();
  };

  private onFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget;
    if (
      next !== null &&
      (next as Node).nodeType === 1 &&
      composedContains(this, next as Element)
    ) {
      return;
    }
    if (next === null) {
      const parent = this.parentElement;
      const clearIfStillOwned = (): void => {
        if (this.isConnected && this.parentElement === parent) this.pendingFocusRepair = undefined;
      };
      const view = this.ownerDocument.defaultView;
      if (view) view.queueMicrotask(clearIfStillOwned);
      else queueMicrotask(clearIfStillOwned);
    } else {
      const external = next as HTMLElement;
      if (external.isConnected) this.focusReturnTarget = external;
      this.pendingFocusRepair = undefined;
    }
    this.focused = false;
    if (!this.hovering) this.restartAutoHide();
  };

  private close = (): void => {
    this.requestOpenState(false, 'close-button');
  };

  override render(): TemplateResult {
    const hasCountdown = this.countdown === 'ltr' || this.countdown === 'rtl';
    const countdownOrigin = this.countdown === 'rtl' ? 'right center' : 'left center';
    return html`
      <div
        part="base"
        ?hidden=${Boolean(this.toastPromise && !this.toastRegionActive)}
        ?inert=${Boolean(this.toastPromise && !this.toastRegionActive)}
      >
        ${renderInertPresentation(html`<slot name="icon"></slot>`, {
          part: 'icon',
          hidden: !this.slotPresence.has('icon'),
        })}
        <div part="body">
          <div part="message"><slot></slot></div>
          <div part="actions" ?hidden=${!this.slotPresence.has('actions')}><slot name="actions"></slot></div>
        </div>
        ${this.closable
          ? html`
              <button
                part="close-button close-button__base"
                type="button"
                aria-label=${this.localize('close')}
                @click=${this.close}
              >
                ${closeIcon()}
              </button>
            `
          : nothing}
        ${hasCountdown
          ? html`<span
              class="countdown"
              aria-hidden="true"
              style=${styleMap({ 'transform-origin': countdownOrigin })}
            ></span>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-alert': LyraAlert;
  }
}
