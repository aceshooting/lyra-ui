import { resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { encodeSnapshotPng, PNG_SNAPSHOT_MAX_DIMENSION, PNG_SNAPSHOT_MAX_PIXELS, releaseCanvas } from '../../../internal/png-encode.js';
import { paintSvgToCanvas, rasterizeSvgPng, svgRasterBox } from './svg-raster.js';
import type { LiteChartHost } from './lite-chart-host.js';
import type { LiteChartModel } from './lite-chart-model.js';

/** Rasterizes `<lr-lite-chart>`'s live SVG and optional Canvas 2D overlay into a PNG data URL. */
export function exportLiteChartPng(
  host: LiteChartHost & {
    readonly isUpdatePending: boolean;
    readonly loading: boolean;
  },
  model: LiteChartModel,
  context: {
    readonly svgEl: SVGSVGElement | undefined;
    readonly canvasEl?: HTMLCanvasElement | undefined;
    readonly awaitingFitMeasurement: boolean;
  },
): string {
  if (host.isUpdatePending || context.awaitingFitMeasurement || !context.svgEl || host.loading || model.pending || model.failed) return '';
  try {
    const dpr = host.ownerDocument.defaultView?.devicePixelRatio || 1;
    const overlay = context.canvasEl;
    if (overlay && overlay.width > 0 && overlay.height > 0) {
      const box = svgRasterBox(context.svgEl);
      if (!box) return '';
      const size = resolveBoundedCanvasAllocation({
        cssWidth: box.width, cssHeight: box.height, desiredScale: dpr,
        maxDimension: PNG_SNAPSHOT_MAX_DIMENSION, maxPixels: PNG_SNAPSHOT_MAX_PIXELS,
      });
      const out = host.ownerDocument.createElement('canvas');
      try {
        out.width = size.pixelWidth;
        out.height = size.pixelHeight;
        const ctx = out.getContext('2d');
        if (!ctx) return '';
        paintSvgToCanvas(context.svgEl, ctx, out.width, out.height);
        ctx.drawImage(overlay, 0, 0, out.width, out.height);
        return encodeSnapshotPng(out);
      } finally {
        releaseCanvas(out);
      }
    }
    return rasterizeSvgPng(context.svgEl, dpr);
  } catch {
    return '';
  }
}
