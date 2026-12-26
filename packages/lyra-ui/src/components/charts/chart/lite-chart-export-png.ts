import { paintSvgToCanvas, rasterizeSvgPng, svgRasterBox } from '../../../internal/svg-raster.js';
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
      const out = host.ownerDocument.createElement('canvas');
      out.width = Math.max(1, Math.round(box.width * dpr));
      out.height = Math.max(1, Math.round(box.height * dpr));
      const ctx = out.getContext('2d');
      if (!ctx) return '';
      paintSvgToCanvas(context.svgEl, ctx, out.width, out.height);
      ctx.drawImage(overlay, 0, 0, out.width, out.height);
      return out.toDataURL('image/png');
    }
    return rasterizeSvgPng(context.svgEl, dpr);
  } catch {
    return '';
  }
}
