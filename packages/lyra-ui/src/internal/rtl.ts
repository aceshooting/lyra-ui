import type { Placement } from '@floating-ui/dom';
import { resolveLyraDirection } from './localization-runtime.js';

/**
 * Whether `el` resolves to RTL text direction. Logical CSS properties
 * (`inset-inline-start`, etc.) already flip visual layout for free, but
 * pointer/keyboard math that reasons about physical left/right (drag ratios,
 * arrow-key direction) has to consult this explicitly to match.
 */
export function isRtl(el: Element): boolean {
  // A connected element reads its live computed direction: pointer and keyboard handlers run
  // between renders, so a per-render memo could be stale here.
  try {
    const view = el.ownerDocument?.defaultView;
    if (view && el.isConnected) {
      const direction = view.getComputedStyle(el).direction;
      if (direction === 'rtl' || direction === 'ltr') return direction === 'rtl';
    }
  } catch {
    // A discarded or hostile realm falls through to the shared attribute walk.
  }
  // Detached (computed style is empty there) or unresolved: the shared `dir` resolution.
  return resolveLyraDirection(el) === 'rtl';
}

/**
 * Swaps the `left`/`right` component of a Floating UI `Placement` under RTL
 * (`'right-start'` <-> `'left-start'`, etc.) -- `'top'`/`'bottom'`-based
 * placements are already direction-agnostic and pass through unchanged.
 * Floating UI's own `computePosition()` has no built-in RTL awareness (it
 * positions purely by the physical `left`/`right`/`top`/`bottom` it's given),
 * so a popover that means "anchor to my trailing edge" must resolve that
 * intent to a physical placement itself before calling `place()` from
 * `positioner.ts` -- this is the resolution step.
 */
export function rtlAwarePlacement(
  placement: Placement,
  el: Element,
  direction?: 'ltr' | 'rtl',
): Placement {
  // `'top'`/`'bottom'` placements have no left/right side to swap, so avoid forcing
  // `getComputedStyle(el)` when the placement is already direction-agnostic.
  if (!placement.startsWith('left') && !placement.startsWith('right')) return placement;
  const rtl = direction !== undefined ? direction === 'rtl' : isRtl(el);
  if (!rtl) return placement;
  return placement.replace(/^(left|right)/, (side) => (side === 'left' ? 'right' : 'left')) as Placement;
}
