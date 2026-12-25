import { sharedBrowserRegistry } from './browser-registry.js';

/** The stored shape of the registry's public animation record. */
interface StoredAnimation {
  readonly keyframes: readonly Readonly<Keyframe>[];
  readonly rtlKeyframes?: readonly Readonly<Keyframe>[] | undefined;
  readonly options?: Readonly<KeyframeAnimationOptions> | undefined;
}

export const INVALID_ANIMATION = /* @__PURE__ */ Symbol('invalid-animation');

export interface AnimationRegistryEntry {
  animation: StoredAnimation | null | typeof INVALID_ANIMATION;
  previous?: AnimationRegistryEntry;
  next?: AnimationRegistryEntry;
  active: boolean;
}

interface AnimationRegistryState {
  readonly defaultAnimations: Map<string, AnimationRegistryEntry>;
  readonly elementAnimations: WeakMap<Element, Map<string, AnimationRegistryEntry>>;
  /** Set with the first registration, so a page that registers nothing never loads the resolver. */
  resolve?: (
    element: Element,
    animationName: string,
    options: { dir: 'ltr' | 'rtl'; fallback: StoredAnimation },
  ) => { readonly keyframes: readonly Readonly<Keyframe>[]; readonly options: Readonly<KeyframeAnimationOptions> };
}

export const animationRegistry = /* @__PURE__ */ sharedBrowserRegistry<AnimationRegistryState>(
  /* @__PURE__ */ Symbol.for('@aceshooting/lyra-ui.animation-registry.v1'),
  () => ({ defaultAnimations: new Map(), elementAnimations: new WeakMap() }),
);
