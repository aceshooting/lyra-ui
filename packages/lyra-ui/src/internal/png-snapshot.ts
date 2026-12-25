import { resolveCanvasColor } from './canvas-color.js';
import { readCanvasRgba, toRgbaString } from './canvas-rgba.js';
import { encodeSnapshotPng, PNG_SNAPSHOT_MAX_DIMENSION, PNG_SNAPSHOT_MAX_PIXELS, releaseCanvas } from './png-encode.js';

export { encodeSnapshotPng, PNG_SNAPSHOT_MAX_DIMENSION, PNG_SNAPSHOT_MAX_PIXELS, releaseCanvas } from './png-encode.js';

/** Plot bitmap dimensions in pixels. Omitted dimensions use the corresponding allocated plot dimension. */
export interface LyraChartSnapshotOptions {
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  /** Append the current formatted legend below the plot. Its wrapped rows add to the output height. */
  readonly includeLegend?: boolean | undefined;
  /** CSS color painted under the whole image, resolved in the chart's theme scope (`var()` and
   *  `color-mix()` included). Omitted, the PNG keeps a transparent background. */
  readonly background?: string | undefined;
}

const disconnected = () => new DOMException('The chart must remain connected to take a snapshot.', 'InvalidStateError');

function dimension(supplied: number | undefined, allocation: number | undefined): number {
  if (supplied !== undefined) {
    if (!Number.isSafeInteger(supplied) || supplied <= 0) throw new RangeError('Snapshot dimensions must be positive integers.');
    return supplied;
  }
  const pixels = Math.round(allocation ?? 0);
  if (!Number.isFinite(pixels) || pixels <= 0) throw new DOMException('Supply dimensions for a chart without an allocated plot.', 'InvalidStateError');
  return pixels;
}

/** Resolves an optional snapshot background to a concrete canvas color in the host's live theme. */
function resolveSnapshotBackground(host: Element, background: unknown): string | undefined {
  if (background === undefined) return undefined;
  const css = typeof background === 'string' ? background.trim() : '';
  const computed = css ? resolveCanvasColor(host, css, '') : '';
  const rgba = computed ? readCanvasRgba(host.ownerDocument, computed) : undefined;
  if (!rgba) throw new RangeError('The snapshot background must be a CSS color.');
  return toRgbaString(rgba);
}

/** Appends a rendered legend under the plot bitmap; loaded only when a snapshot asks for it. */
export type SnapshotLegendCompositor = (host: HTMLElement, plot: HTMLCanvasElement) => HTMLCanvasElement;

export interface PngSnapshotRequest<T> {
  /** Settles the host and resolves its renderer, or `undefined` when no renderer is available. */
  readonly ready: () => Promise<T | undefined>;
  /** The allocated plot box measured after `ready`. */
  readonly allocation: () => { readonly width: number; readonly height: number } | undefined;
  /** Draws onto the detached canvas and returns `encode()`'s result. */
  readonly draw: (renderer: T, canvas: HTMLCanvasElement, encode: () => string) => string;
  readonly legend?: () => Promise<SnapshotLegendCompositor>;
}

/** Cancels pending exports when their host disconnects, including an unresolved optional peer load. */
export class PngSnapshotController {
  private readonly pending = new Set<() => void>();

  disconnect(): void {
    for (const cancel of this.pending) cancel();
    this.pending.clear();
  }

  async capture<T>(host: HTMLElement, options: LyraChartSnapshotOptions, request: PngSnapshotRequest<T>): Promise<string> {
    if (!host.isConnected || !host.ownerDocument?.defaultView) throw disconnected();
    const document = host.ownerDocument;
    const { width, height, includeLegend, background } = options;
    let cancel!: () => void;
    const interrupted = new Promise<never>((_, reject) => { cancel = () => reject(disconnected()); });
    this.pending.add(cancel);
    try {
      const legend = includeLegend ? request.legend?.() : undefined;
      const [renderer, compositor] = await Promise.race([Promise.all([request.ready(), legend]), interrupted]);
      if (!this.pending.has(cancel) || !host.isConnected || host.ownerDocument !== document) throw disconnected();
      if (renderer === undefined) throw new DOMException('A compatible canvas renderer is required.', 'NotSupportedError');
      const fill = resolveSnapshotBackground(host, background);
      const plot = request.allocation();
      const pixelWidth = dimension(width, plot?.width);
      const pixelHeight = dimension(height, plot?.height);
      if (pixelWidth > PNG_SNAPSHOT_MAX_DIMENSION || pixelHeight > PNG_SNAPSHOT_MAX_DIMENSION || pixelWidth * pixelHeight > PNG_SNAPSHOT_MAX_PIXELS) {
        throw new RangeError('A chart snapshot supports up to 16,384 pixels per dimension and 16,777,216 pixels overall.');
      }
      const canvas = document.createElement('canvas');
      try {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        const png = request.draw(renderer, canvas, () => {
          const composited = compositor?.(host, canvas) ?? canvas;
          try {
            return encodeSnapshotPng(composited, fill);
          } finally {
            if (composited !== canvas) releaseCanvas(composited);
          }
        });
        if (!this.pending.has(cancel) || !host.isConnected || host.ownerDocument !== document) throw disconnected();
        return png;
      } finally {
        releaseCanvas(canvas);
      }
    } finally { this.pending.delete(cancel); }
  }
}
