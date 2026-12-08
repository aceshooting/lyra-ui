/** A synthetic anchor accepted by the Floating UI-backed positioning runtime. */
export interface VirtualAnchor {
  getBoundingClientRect(): DOMRect;
  /** A real element that supplies scale, direction, and scroll-ancestor context. */
  contextElement?: Element;
}

export class PositionerGeometryError extends RangeError {}

export function finiteGeometry(value: number, label: string, nonnegative = false): number {
  if (!Number.isFinite(value) || (nonnegative && value < 0)) {
    throw new PositionerGeometryError(
      `${label} must be a finite${nonnegative ? ' nonnegative' : ''} number`,
    );
  }
  return value;
}

export function validatedClientRect(rect: DOMRect, label: string): DOMRect {
  for (const field of ['x', 'y', 'width', 'height', 'top', 'right', 'bottom', 'left'] as const) {
    finiteGeometry(rect[field], `${label}.${field}`, field === 'width' || field === 'height');
  }
  return rect;
}

/** A frozen `DOMRect`-shaped value for environments without `DOMRect` (server rendering). */
function staticRect(x: number, y: number, width: number, height: number): DOMRect {
  const rect = { x, y, width, height, top: y, left: x, right: x + width, bottom: y + height };
  return Object.freeze({ ...rect, toJSON: () => ({ ...rect }) });
}

/**
 * Builds a virtual anchor without loading the positioning engine. Coordinates must be finite and
 * dimensions must be finite and nonnegative; omitted dimensions describe a point.
 */
export function virtualAnchorFromRect(rect: {
  x: number;
  y: number;
  width?: number | undefined;
  height?: number | undefined;
  contextElement?: Element | undefined;
}): VirtualAnchor {
  const x = finiteGeometry(rect.x, 'virtualAnchorFromRect() x');
  const y = finiteGeometry(rect.y, 'virtualAnchorFromRect() y');
  const width = finiteGeometry(rect.width ?? 0, 'virtualAnchorFromRect() width', true);
  const height = finiteGeometry(rect.height ?? 0, 'virtualAnchorFromRect() height', true);
  const domRect = typeof DOMRect === 'function' ? new DOMRect(x, y, width, height) : staticRect(x, y, width, height);
  const anchor: VirtualAnchor = { getBoundingClientRect: () => domRect };
  const contextElement = rect.contextElement;
  if (contextElement !== undefined) anchor.contextElement = contextElement;
  return anchor;
}
