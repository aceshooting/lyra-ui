import {
  animateRegistered,
  animateRegisteredTogether,
  type RegisteredAnimationRequest,
  type RegisteredAnimationSpec,
} from '../../../internal/registered-animation.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import { isElement } from '../../../internal/rendered-tree-traversal.js';
import type { LyraLightboxItem } from './lightbox-item.class.js';
import { setItemViewerState } from './lightbox-items.js';

const SWIPE_DISTANCE = 50;
const SWIPE_SLOP = 10;
/** Share of the drag distance the slide follows when there is no item in that direction. */
const SWIPE_EDGE_RESISTANCE = 0.3;
/** Pointer targets that own their own drag or tap, so a swipe never starts on them. */
const SWIPE_EXEMPT =
  'slot[name="stage-overlay"], video, button, a[href], input, select, textarea, [contenteditable]:not([contenteditable="false"])';
const SHOW_DURATION_PROPERTY = '--show-duration';
const HIDE_DURATION_PROPERTY = '--hide-duration';

export interface LightboxMotionHost extends HTMLElement {
  readonly hasUpdated: boolean;
  readonly renderRoot: HTMLElement | DocumentFragment;
}

export interface LightboxMotionCallbacks {
  readonly getDirection: () => 'ltr' | 'rtl';
  readonly getImageCount: () => number;
  readonly getZoomLevel: () => number;
  readonly hasNeighbor: (forward: boolean) => boolean;
  readonly navigate: (forward: boolean) => boolean;
}

/**
 * Owns touch/pen swipe gestures, slide transitions, open/close surface animations, and item
 * morphing state for `<lr-lightbox>`.
 */
export class LightboxMotionController {
  private swipe?: { id: number; x: number; y: number; dx: number; dragging: boolean };
  private swipeRelease = 0;
  private transitionAnimations: Animation[] = [];
  private morphGeneration = 0;
  private morphingItem?: LyraLightboxItem;

  constructor(
    private readonly host: LightboxMotionHost,
    private readonly callbacks: LightboxMotionCallbacks,
  ) {}

  get isSwiping(): boolean {
    return this.swipe !== undefined;
  }

  clearReleaseOffset(): void {
    this.swipeRelease = 0;
  }

  readonly onSwipeStart = (event: PointerEvent): void => {
    if (
      event.defaultPrevented ||
      event.pointerType === 'mouse' ||
      !event.isPrimary ||
      this.callbacks.getImageCount() < 2
    ) {
      return;
    }
    if (this.callbacks.getZoomLevel() > 1) return;
    if ((event.composedPath() as Node[]).some((node) => isElement(node) && node.matches(SWIPE_EXEMPT))) return;
    this.releaseDrag(false);
    this.swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dragging: false };
  };

  /** Moves the slide with the pointer once the gesture is clearly horizontal. Under reduced motion
   *  the slide stays put and only the release decides. */
  readonly onSwipeMove = (event: PointerEvent): void => {
    const swipe = this.swipe;
    if (!swipe || swipe.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    swipe.dx = dx;
    if (!swipe.dragging) {
      if (Math.abs(dx) < SWIPE_SLOP || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      swipe.dragging = true;
      capturePointer(event.currentTarget as Element, event.pointerId);
    }
    if (prefersReducedMotion(this.host)) return;
    const slide = this.slideElement();
    if (!slide) return;
    for (const animation of slide.getAnimations()) animation.cancel();
    const offset = this.callbacks.hasNeighbor(this.swipeIsForward(dx)) ? dx : dx * SWIPE_EDGE_RESISTANCE;
    slide.style.transform = `translateX(${offset}px)`;
    slide.toggleAttribute('data-dragging', true);
  };

  readonly onSwipeEnd = (event: PointerEvent): void => {
    const swipe = this.swipe;
    if (!swipe || swipe.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    const forward = this.swipeIsForward(dx);
    const navigates =
      Math.abs(dx) >= SWIPE_DISTANCE && Math.abs(dx) >= Math.abs(dy) * 1.2 && this.callbacks.hasNeighbor(forward);
    if (!navigates) {
      this.releaseDrag(true);
      return;
    }
    this.swipeRelease = swipe.dragging && !prefersReducedMotion(this.host) ? dx : 0;
    this.releaseDrag(false);
    if (!this.callbacks.navigate(forward)) this.swipeRelease = 0;
  };

  readonly onSwipeCancel = (event: PointerEvent): void => {
    if (this.swipe?.id === event.pointerId) this.releaseDrag(true);
  };

  readonly onSwipeLostCapture = (event: PointerEvent): void => {
    if (event.target === event.currentTarget) this.onSwipeCancel(event);
  };

  /** Ends the current gesture; `settle` animates a dragged slide back into place. */
  releaseDrag(settle: boolean): void {
    const swipe = this.swipe;
    this.swipe = undefined;
    const stage = swipe && this.host.hasUpdated ? this.host.renderRoot.querySelector('[part~="stage"]') : null;
    if (stage && swipe) releasePointer(stage, swipe.id);
    const slide = this.slideElement();
    if (!slide || !slide.hasAttribute('data-dragging')) return;
    const from = slide.style.transform;
    slide.style.removeProperty('transform');
    slide.removeAttribute('data-dragging');
    if (!settle || !swipe?.dragging || !from) return;
    const animation = animateRegistered(this.host, slide, 'lightbox.slide.return', this.callbacks.getDirection(), {
      keyframes: [{ transform: from }, { transform: 'translateX(0)' }],
      durationProperties: ['--lr-lightbox-panel-duration', '--lr-duration-base'],
      easingProperties: ['--lr-easing-standard'],
    });
    if (animation) void animation.finished.catch(() => undefined);
  }

  cancelTransitionAnimations(): void {
    for (const animation of this.transitionAnimations) animation.cancel();
    this.transitionAnimations = [];
  }

  async settleAnimations(): Promise<void> {
    const running = this.transitionAnimations;
    await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)));
    if (this.transitionAnimations === running) this.transitionAnimations = [];
  }

  startEnter(item: LyraLightboxItem | undefined): void {
    this.cancelTransitionAnimations();
    this.transitionAnimations = this.startSurfaceAnimations(true);
    this.markMorphing(item, this.transitionAnimations);
  }

  async playExit(item: LyraLightboxItem | undefined): Promise<void> {
    this.cancelTransitionAnimations();
    this.transitionAnimations = this.startSurfaceAnimations(false);
    this.markMorphing(item, this.transitionAnimations);
    await this.settleAnimations();
  }

  animateSlide(forward: boolean): void {
    const slide = this.host.renderRoot.querySelector<HTMLElement>('[part="slide"]');
    if (!slide) return;
    const gap = 'var(--slide-gap, var(--lr-lightbox-slide-gap, var(--lr-space-l)))';
    const from = (sign: number): string => `translateX(calc(${sign} * (100% + ${gap})))`;
    const spec = (sign: number): RegisteredAnimationSpec => ({
      keyframes: [{ opacity: 0, transform: from(sign) }, { opacity: 1, transform: 'translateX(0)' }],
      rtlKeyframes: [{ opacity: 0, transform: from(-sign) }, { opacity: 1, transform: 'translateX(0)' }],
      durationProperties: ['--lr-lightbox-panel-duration', '--lr-duration-base'],
      easingProperties: ['--lr-easing-standard'],
    });
    const sign = forward ? 1 : -1;
    const release = this.swipeRelease;
    this.swipeRelease = 0;
    let motion = spec(sign);
    if (release) {
      const physical = this.callbacks.getDirection() === 'rtl' ? -sign : sign;
      const keyframes: Keyframe[] = [
        { opacity: 0, transform: `translateX(calc(${physical} * (100% + ${gap}) + ${release}px))` },
        { opacity: 1, transform: 'translateX(0)' },
      ];
      motion = { ...motion, keyframes, rtlKeyframes: keyframes };
    }
    const animation = animateRegistered(
      this.host,
      slide,
      forward ? 'lightbox.slide.next' : 'lightbox.slide.previous',
      this.callbacks.getDirection(),
      motion,
    );
    if (animation) void animation.finished.catch(() => undefined);
  }

  private swipeIsForward(dx: number): boolean {
    return this.callbacks.getDirection() === 'rtl' ? dx > 0 : dx < 0;
  }

  private slideElement(): HTMLElement | null {
    return this.host.hasUpdated ? this.host.renderRoot.querySelector<HTMLElement>('[part="slide"]') : null;
  }

  private surfaceSpec(showing: boolean, panel: boolean): RegisteredAnimationSpec {
    const offset = 'translateY(calc(-1 * var(--lr-size-0-5rem)))';
    const keyframes: Keyframe[] = panel
      ? showing
        ? [{ opacity: 0, transform: offset }, { opacity: 1, transform: 'translateY(0)' }]
        : [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: offset }]
      : showing
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 1 }, { opacity: 0 }];
    return {
      keyframes,
      holdWhilePressed: panel && showing,
      durationProperties: [showing ? SHOW_DURATION_PROPERTY : HIDE_DURATION_PROPERTY, '--lr-lightbox-panel-duration', '--lr-duration-base'],
      easingProperties: ['--lr-easing-standard'],
    };
  }

  private startSurfaceAnimations(showing: boolean): Animation[] {
    const panel = this.host.renderRoot.querySelector<HTMLElement>('[part~="panel"]');
    const backdrop = this.host.renderRoot.querySelector<HTMLElement>('[part="backdrop"]');
    const direction = this.callbacks.getDirection();
    const requests: RegisteredAnimationRequest[] = [];
    if (panel) requests.push({ target: panel, animationName: showing ? 'lightbox.show' : 'lightbox.hide', spec: this.surfaceSpec(showing, true) });
    if (backdrop) requests.push({ target: backdrop, animationName: showing ? 'lightbox.overlay.show' : 'lightbox.overlay.hide', spec: this.surfaceSpec(showing, false) });
    return animateRegisteredTogether(this.host, direction, requests);
  }

  private markMorphing(item: LyraLightboxItem | undefined, animations: readonly Animation[]): void {
    const generation = ++this.morphGeneration;
    if (this.morphingItem) setItemViewerState(this.morphingItem, 'morphing', false);
    this.morphingItem = undefined;
    if (!item || animations.length === 0) return;
    this.morphingItem = item;
    setItemViewerState(item, 'morphing', true);
    void Promise.all(animations.map((animation) => animation.finished.catch(() => undefined))).then(() => {
      if (generation !== this.morphGeneration) return;
      setItemViewerState(item, 'morphing', false);
      this.morphingItem = undefined;
    });
  }
}
