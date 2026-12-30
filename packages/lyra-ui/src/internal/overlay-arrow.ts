import type { Placement } from '@floating-ui/dom';

/**
 * Where the arrow sits along the popup's edge.
 *
 * - `anchor` — tracks the anchor's centre, the position Floating UI's `arrow` middleware computes.
 * - `start` / `end` — pinned `arrow-padding` from one logical end of that edge. On a top/bottom
 *   placement the two ends are the inline ones, so they swap under RTL; on a left/right placement
 *   they are the block ends, which do not.
 * - `center` — pinned to the middle of the edge regardless of where the anchor is.
 */
export type LyraArrowPlacement = 'anchor' | 'start' | 'end' | 'center';

export type OverlayArrowSide = 'top' | 'bottom' | 'left' | 'right';

const OPPOSITE_SIDE: Record<OverlayArrowSide, OverlayArrowSide> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

/** A Floating UI placement always starts with one of the four sides. */
function sideOf(placement: Placement): OverlayArrowSide {
  return placement.split('-')[0] as OverlayArrowSide;
}

export interface OverlayArrowOptions {
  /** The placement Floating UI actually used, which `flip()` may have changed. */
  placement: Placement;
  /** The `arrow` middleware's offsets within the popup, present only for `arrowPlacement: 'anchor'`. */
  coords: { x?: number; y?: number } | undefined;
  /** Whether an arrow is being rendered at all. */
  enabled: boolean;
  arrowPlacement: LyraArrowPlacement;
  arrowPadding: number;
  /** Whether the popup's own resolved direction is RTL, which mirrors `start`/`end` on an
   *  inline-axis edge. */
  rtl: boolean;
  /** The component-scoped custom property holding half the arrow's width. */
  sizeProperty: string;
  /** Legacy component-scoped property retained behind the mapped public property. */
  fallbackSizeProperty: string;
}

/**
 * Positions a popup's arrow element for the placement that was actually used, and returns the
 * resolved side so the caller can put it in the arrow's part name. Physical inset properties are
 * written here on purpose: the arrow's own offsets are computed in physical pixels by Floating UI,
 * and mixing them with logical properties would leave two competing insets active on the same axis
 * under RTL. The logical intent of `start`/`end` is resolved to a physical side by `rtl` instead.
 */
export function applyOverlayArrow(
  arrowElement: HTMLElement | null,
  options: OverlayArrowOptions,
): OverlayArrowSide {
  const side = sideOf(options.placement);
  if (!options.enabled || !arrowElement) return side;

  const style = arrowElement.style;
  const half = `var(${options.sizeProperty}, var(${options.fallbackSizeProperty}, var(--lr-size-0-375rem)))`;
  const padding = `${options.arrowPadding}px`;
  const onInlineEdge = side === 'top' || side === 'bottom';
  const next: Record<OverlayArrowSide, string> = { left: '', top: '', right: '', bottom: '' };

  // A removed attribute (`null`) or an unknown value keeps the documented `anchor` default rather
  // than falling through to one pinned end.
  const arrowPlacement: unknown = options.arrowPlacement;
  if (arrowPlacement === 'center') {
    if (onInlineEdge) next.left = `calc(50% - ${half})`;
    else next.top = `calc(50% - ${half})`;
  } else if (arrowPlacement === 'start' || arrowPlacement === 'end') {
    const atStart = arrowPlacement === 'start';
    if (onInlineEdge) next[atStart !== options.rtl ? 'left' : 'right'] = padding;
    else next[atStart ? 'top' : 'bottom'] = padding;
  } else {
    if (options.coords?.x !== undefined) next.left = `${options.coords.x}px`;
    if (options.coords?.y !== undefined) next.top = `${options.coords.y}px`;
  }

  // The arrow protrudes from the edge facing the anchor, which is the side opposite the popup's
  // resolved placement.
  next[OPPOSITE_SIDE[side]] = `calc(-1 * ${half})`;
  for (const edge of ['left', 'top', 'right', 'bottom'] as const) {
    const desired = next[edge];
    if (style.getPropertyValue(edge) !== desired || style.getPropertyPriority(edge) !== '') {
      if (desired) style.setProperty(edge, desired);
      else style.removeProperty(edge);
    }
  }
  return side;
}
