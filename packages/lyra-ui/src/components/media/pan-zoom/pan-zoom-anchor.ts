import { finiteRange } from '../../../internal/numbers.js';
import { boundingRectOf } from '../../../internal/safe-dom-read.js';

/** Physical CSS pixels from the viewport's inner top-left corner, including in RTL. */
export interface LyraPanZoomPoint {
  readonly x: number;
  readonly y: number;
}

export interface ViewAnchor {
  readonly point?: LyraPanZoomPoint;
  readonly u: number;
  readonly v: number;
}

function paintedBox(viewport: HTMLElement) {
  const content = viewport.querySelector<HTMLElement>('[part="content"]')!;
  const image = content.querySelector('img');
  const assigned = content.querySelector('slot')?.assignedElements({ flatten: true });
  const target = image ?? (assigned?.length === 1 ? assigned[0]! : content);
  const box = boundingRectOf(target);
  if (!image || viewport.dataset['fit'] !== 'contain' || !image.naturalWidth || !image.naturalHeight) return box;
  // object-fit: contain paints the image inside its element's potentially letterboxed rectangle.
  const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height };
}

/** Client pixels per layout pixel along one axis, `1` for a degenerate (zero or nonfinite) scale. */
function axisScale(painted: number, layout: number): number {
  const scale = painted / layout;
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

/** The viewport's inner top-left corner in client pixels, and its scale along each axis. */
export function viewportGeometry(viewport: HTMLElement) {
  const rect = viewport.getBoundingClientRect();
  const sx = axisScale(rect.width, viewport.offsetWidth);
  const sy = axisScale(rect.height, viewport.offsetHeight);
  return { left: rect.left + viewport.clientLeft * sx, top: rect.top + viewport.clientTop * sy, sx, sy };
}

/** Reads a caller point once; an unreadable point (throwing getter, revoked proxy) is absent. */
function readPoint(position: LyraPanZoomPoint | undefined): { x: number | undefined; y: number | undefined } | undefined {
  if (position === undefined || position === null) return undefined;
  try {
    const { x, y }: { x: unknown; y: unknown } = position;
    // A non-numeric coordinate falls back to the viewport centre, like a non-finite one.
    return { x: typeof x === 'number' ? x : undefined, y: typeof y === 'number' ? y : undefined };
  } catch {
    return undefined;
  }
}

export function pointerInViewport(viewport: HTMLElement, event: MouseEvent): LyraPanZoomPoint {
  const { left, top, sx, sy } = viewportGeometry(viewport);
  return { x: (event.clientX - left) / sx, y: (event.clientY - top) / sy };
}

export function captureViewAnchor(viewport: HTMLElement, requested?: LyraPanZoomPoint): ViewAnchor | undefined {
  const position = readPoint(requested);
  const box = paintedBox(viewport);
  if (!box.width || !box.height) return undefined;
  const { left, top, sx, sy } = viewportGeometry(viewport);
  const x = finiteRange(position?.x ?? viewport.clientWidth / 2, viewport.clientWidth / 2, 0, viewport.clientWidth);
  const y = finiteRange(position?.y ?? viewport.clientHeight / 2, viewport.clientHeight / 2, 0, viewport.clientHeight);
  return {
    point: position ? { x, y } : undefined,
    u: Math.max(0, Math.min(1, (left + x * sx - box.left) / box.width)),
    v: Math.max(0, Math.min(1, (top + y * sy - box.top) / box.height)),
  };
}

export function restoreViewAnchor(viewport: HTMLElement, anchor: ViewAnchor): void {
  const box = paintedBox(viewport);
  const { left, top, sx, sy } = viewportGeometry(viewport);
  if (!box.width || !box.height) return;
  viewport.scrollBy({
    left: (box.left + anchor.u * box.width - left) / sx - (anchor.point?.x ?? viewport.clientWidth / 2),
    top: (box.top + anchor.v * box.height - top) / sy - (anchor.point?.y ?? viewport.clientHeight / 2),
    behavior: 'instant',
  });
}
