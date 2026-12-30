import type { LyraElementAnimation, LyraResolvedElementAnimation } from '../utilities/animation-registry.js';
import { animationRegistry } from './animation-registry-state.js';
import { parseCssTimeToken } from './css-motion-time.js';
import { prefersReducedMotion } from './motion.js';

export interface RegisteredAnimationSpec {
  keyframes: Keyframe[];
  rtlKeyframes?: Keyframe[] | undefined;
  /** Custom properties checked in order. Values may be a plain time or a compound `time easing`. */
  durationProperties: readonly string[];
  /** Custom properties checked in order for a standalone easing value. */
  easingProperties?: readonly string[] | undefined;
  fallbackDuration?: number | undefined;
  fallbackEasing?: string | undefined;
  options?: KeyframeAnimationOptions | undefined;
  /** Hold the animation while a pointer is pressed on the target, so that the control under the
   *  pointer does not move away before the release and lose its click. */
  holdWhilePressed?: boolean | undefined;
}

interface ParsedDuration {
  duration: number;
  easing?: string;
}

function parseDuration(value: string): ParsedDuration | undefined {
  const token = parseCssTimeToken(value);
  return token && { duration: Math.max(0, token.ms), easing: token.rest || undefined };
}

function supportsEasing(value: string): boolean {
  return typeof CSS === 'undefined' || typeof CSS.supports !== 'function'
    ? value.length > 0
    : CSS.supports('animation-timing-function', value);
}

function fallbackAnimation(target: HTMLElement, spec: RegisteredAnimationSpec): LyraElementAnimation {
  const style = target.ownerDocument.defaultView?.getComputedStyle(target);
  let parsed: ParsedDuration | undefined;
  for (const property of spec.durationProperties) {
    const candidate = style?.getPropertyValue(property).trim() ?? '';
    parsed = parseDuration(candidate);
    if (parsed) break;
  }

  let easing: string | undefined;
  for (const property of spec.easingProperties ?? []) {
    const candidate = style?.getPropertyValue(property).trim() ?? '';
    if (candidate && supportsEasing(candidate)) {
      easing = candidate;
      break;
    }
  }
  if (!easing && parsed?.easing && supportsEasing(parsed.easing)) easing = parsed.easing;
  easing ??= spec.fallbackEasing ?? 'linear';

  return {
    keyframes: spec.keyframes,
    rtlKeyframes: spec.rtlKeyframes,
    options: {
      duration: parsed?.duration ?? spec.fallbackDuration ?? 0,
      easing,
      fill: 'both',
      ...spec.options,
    },
  };
}

/**
 * Flattens timing under `prefers-reduced-motion: reduce`. Applied here, at the single call site
 * that reaches `Element.animate()`, so no per-component fallback, no public `--show-duration`/
 * `--hide-duration` value and no registry override carrying an explicit `options.duration` can
 * defeat the preference — a CSS media query cannot reach a Web Animations timing object at all.
 * Keyframes are preserved so the animation still lands on its end state and its `finished` promise
 * still resolves, keeping every caller's show/hide lifecycle intact.
 */
function clampReducedMotion(
  target: HTMLElement,
  options: KeyframeAnimationOptions,
): KeyframeAnimationOptions {
  if (!prefersReducedMotion(target)) return options;
  return { ...options, duration: 0, delay: 0, endDelay: 0, iterations: 1 };
}

/** One surface of a transition started by {@linkcode animateRegisteredTogether}. */
export interface RegisteredAnimationRequest {
  target: HTMLElement;
  animationName: string;
  spec: RegisteredAnimationSpec;
}

/** Whether a consumer registered an override for `animationName` on `host` or globally. */
function hasRegisteredAnimation(host: Element, animationName: string): boolean {
  const { defaultAnimations, elementAnimations, resolve } = animationRegistry;
  return Boolean(
    resolve && (elementAnimations.get(host)?.has(animationName) || defaultAnimations.has(animationName)),
  );
}

/** The registered override for `animationName`, or the component's own `fallback` when there is none. */
function resolveAnimation(
  host: Element,
  animationName: string,
  dir: 'ltr' | 'rtl',
  fallback: LyraElementAnimation,
): LyraResolvedElementAnimation {
  const { resolve } = animationRegistry;
  if (resolve && hasRegisteredAnimation(host, animationName)) {
    return resolve(host, animationName, { dir, fallback });
  }
  return {
    keyframes: (dir === 'rtl' && fallback.rtlKeyframes) || fallback.keyframes,
    options: fallback.options ?? {},
  };
}

/** The longest that a press holds an animation, for a release that nothing below reports. */
const PRESS_HOLD_LIMIT_MS = 2000;
/** What ends a press, seen from the window. A native drag, a pointer that goes into a frame or out of
 *  the window, and a page that loses the focus or is hidden can end it without a `pointerup`. */
const PRESS_ENDS = [
  'pointerup', 'pointercancel', 'dragstart', 'pointermove', 'pointerover', 'blur', 'visibilitychange',
] as const;
const FRAMES = ['iframe', 'frame', 'object', 'embed'];

/** `press` is a press that is under way already. */
function holdWhilePressed(target: HTMLElement, animation: Animation, press?: PointerEvent): Animation {
  const view = target.ownerDocument.defaultView;
  if (!view) return animation;
  /** Set for as long as the animation is held. */
  let timer: ReturnType<typeof setTimeout> | undefined;
  const release = (): void => {
    clearTimeout(timer);
    timer = undefined;
    for (const type of PRESS_ENDS) view.removeEventListener(type, end, true);
    target.removeEventListener('pointerleave', end);
  };
  const play = (): void => {
    release();
    // A cancelled animation is idle and stays so.
    if (animation.playState === 'paused') animation.play();
  };
  const end = (event: Event): void => {
    const { isTrusted, isPrimary, buttons, type } = event as PointerEvent;
    if (!isTrusted || isPrimary === false) return;
    // Some releases show only in the next move, which has no primary button down.
    if (type === 'pointermove' && buttons & 1) return;
    // The path also names a frame inside an open shadow root.
    if (type === 'pointerover' && !FRAMES.includes((event.composedPath()[0] as Element).localName)) return;
    // The blur of a control passes here too.
    if (type === 'blur' && event.target !== view) return;
    // The click of this release comes first.
    clearTimeout(timer);
    timer = setTimeout(play);
  };
  const hold = (event: PointerEvent): void => {
    if (!event.isTrusted || !event.isPrimary || event.button !== 0) return;
    if (animation.playState === 'running') {
      // pause() alone takes effect with the next frame, which still moves the target.
      const { currentTime } = animation;
      animation.pause();
      if (currentTime !== null) animation.currentTime = currentTime;
    } else if (timer === undefined || animation.playState !== 'paused') return;
    clearTimeout(timer);
    timer = setTimeout(play, PRESS_HOLD_LIMIT_MS);
    for (const type of PRESS_ENDS) view.addEventListener(type, end, true);
    target.addEventListener('pointerleave', end);
  };
  const stop = (): void => {
    target.removeEventListener('pointerdown', hold, true);
    release();
  };
  target.addEventListener('pointerdown', hold, true);
  animation.finished.then(stop, stop);
  if (press) hold(press);
  return animation;
}

const held = new WeakSet<Animation>();

/** `holdWhilePressed` for a surface that a stylesheet slides in, called by its capturing `pointerdown`
 *  listener. It costs nothing before a press. */
export function holdSlideIn(event: PointerEvent, isSlide: (animation: Animation) => boolean): void {
  const target = event.currentTarget as HTMLElement;
  for (const animation of target.getAnimations()) {
    if (animation.playState !== 'running' || held.has(animation) || !isSlide(animation)) continue;
    held.add(animation);
    holdWhilePressed(target, animation, event);
  }
}

/** The end of a slide of `target` that a press held and that is still on its way. */
export function heldSlideFinished(target: Element | null | undefined): Promise<unknown> | undefined {
  return target?.getAnimations?.().find((animation) => held.has(animation))?.finished.catch(() => undefined);
}

/** Reads everything one animation needs and returns the step that starts it. */
function prepareRegistered(
  registryHost: Element,
  { target, animationName, spec }: RegisteredAnimationRequest,
  direction: 'ltr' | 'rtl' | (() => 'ltr' | 'rtl'),
): () => Animation | undefined {
  const custom = hasRegisteredAnimation(registryHost, animationName);
  const resolvedDirection =
    typeof direction === 'function'
      ? custom || spec.rtlKeyframes
        ? direction()
        : 'ltr'
      : direction;
  // Without a registered override, reduced motion clamps timing to 0ms unconditionally, so reading
  // duration/easing custom properties via getComputedStyle() would only force a style recalc.
  const fallback: LyraElementAnimation =
    !custom && prefersReducedMotion(target)
      ? {
          keyframes: spec.keyframes,
          rtlKeyframes: spec.rtlKeyframes,
          options: {
            duration: 0,
            easing: spec.fallbackEasing ?? 'linear',
            fill: 'both',
            ...spec.options,
          },
        }
      : fallbackAnimation(target, spec);
  const resolved = resolveAnimation(registryHost, animationName, resolvedDirection, fallback);
  if (resolved.keyframes.length === 0) return () => undefined;
  const resolvedKeyframes = resolved.keyframes.map((keyframe) => ({ ...keyframe }));
  const options = clampReducedMotion(target, {
    ...resolved.options,
    id: resolved.options.id ?? animationName,
  });
  const start = (): Animation | undefined => {
    try {
      return target.animate(resolvedKeyframes, options);
    } catch {
      const keyframes = resolvedDirection === 'rtl' && fallback.rtlKeyframes
        ? fallback.rtlKeyframes
        : fallback.keyframes;
      try {
        return target.animate(
          keyframes.map((keyframe) => ({ ...keyframe })),
          clampReducedMotion(target, fallback.options ?? {}),
        );
      } catch {
        return undefined;
      }
    }
  };
  if (!spec.holdWhilePressed) return start;
  return () => {
    const animation = start();
    return animation && holdWhilePressed(target, animation);
  };
}

/**
 * Starts one registry-resolved animation with a component-owned, token-derived fallback.
 * A `null` override returns no native `Animation`, so callers can complete their normal lifecycle
 * immediately. Malformed public overrides fail closed to the sanitized fallback instead of
 * throwing out of a component update.
 */
export function animateRegistered(
  registryHost: Element,
  target: HTMLElement,
  animationName: string,
  direction: 'ltr' | 'rtl' | (() => 'ltr' | 'rtl'),
  spec: RegisteredAnimationSpec,
): Animation | undefined {
  return prepareRegistered(registryHost, { target, animationName, spec }, direction)();
}

/**
 * Starts the animations of several surfaces that move together, such as a panel and its backdrop.
 * All timing is read before the first one starts: an animation changes its target's style, so
 * reading the next surface's tokens after it would force another style recalculation.
 */
export function animateRegisteredTogether(
  registryHost: Element,
  direction: 'ltr' | 'rtl' | (() => 'ltr' | 'rtl'),
  requests: readonly RegisteredAnimationRequest[],
): Animation[] {
  return requests
    .map((request) => prepareRegistered(registryHost, request, direction))
    .flatMap((start) => start() ?? []);
}
