import { captureComposedFocusRepair, focusFirstAvailable, isComposedFocusAvailable } from './focus-navigation.js';
import { collectComposedFocusTargets } from './focus-traversal.js';
import { activeFocusFromHost } from './active-element.js';
import { composedContains } from './composed-tree.js';

/**
 * Finishes a focus repair after something that may have removed, hid or disabled the focused
 * control. `hadFocus` is whether focus was inside `host` beforehand (see `preserveFocusAcross`).
 * A no-op when it was not, when the focused control survives, or when focus has since moved to an
 * unrelated element on purpose. Otherwise focus moves to `fallback`, then the first available
 * focus target inside `host`, then `host` itself when it can take focus. Pass `preventScroll` when
 * the reader may have scrolled the focused control out of view, so the repair does not scroll back.
 */
export function restoreComposedFocus(
  host: HTMLElement,
  hadFocus: boolean,
  fallback?: HTMLElement | null,
  options?: FocusOptions,
): void {
  if (!hadFocus) return;
  const doc = host.ownerDocument;
  const active = activeFocusFromHost(host);
  const lost = active === null || active === doc.body || active === doc.documentElement;
  if (!lost) {
    if (!composedContains(host, active)) return;
    if (isComposedFocusAvailable(active)) return;
  }
  if (fallback?.ownerDocument === doc && focusFirstAvailable(fallback, options)) return;
  const inside = collectComposedFocusTargets(host, { includeRoot: false, mode: 'programmatic' }).elements;
  focusFirstAvailable([...inside, host], options);
}

/** Runs `mutate` (disable, hide or remove a control) and, when focus was inside `host` beforehand
 *  and the mutation stranded it, moves focus to `fallback()` or a surviving target. Focus
 *  elsewhere is untouched. For a render that commits later, capture with the same check and call
 *  `restoreComposedFocus` after `updateComplete`.
 * @internal
 */
export function preserveFocusAcross(
  host: HTMLElement,
  mutate: () => void,
  fallback?: () => HTMLElement | null,
): void {
  const hadFocus = captureComposedFocusRepair(host, host) !== null;
  mutate();
  restoreComposedFocus(host, hadFocus, hadFocus ? fallback?.() : null);
}
