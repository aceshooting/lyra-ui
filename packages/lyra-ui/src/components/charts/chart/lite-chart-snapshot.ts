import { finiteNumber } from '../../../internal/numbers.js';
import {
  PngSnapshotController,
  type LyraChartSnapshotOptions,
  type SnapshotLegendCompositor,
} from '../../../internal/png-snapshot.js';
import { paintSvgToCanvas, svgRasterBox, svgRasterSupported } from '../../../internal/svg-raster.js';
import type { LiteChartHost } from './lite-chart-host.js';
import type { LiteChartModel } from './lite-chart-model.js';

export function createLiteChartSnapshotController(): PngSnapshotController {
  return new PngSnapshotController();
}

export function captureLiteChartPngSnapshot(
  host: LiteChartHost & { readonly loading: boolean },
  model: LiteChartModel,
  snapshots: PngSnapshotController,
  options: LyraChartSnapshotOptions,
  context: {
    svgEl(): SVGSVGElement | undefined;
    canvasEl?(): HTMLCanvasElement | undefined;
    awaitingFitMeasurement(): boolean;
    preparedInvalid(): boolean;
    setPlotSize(width: number, height: number): void;
  },
): Promise<string> {
  return snapshots.capture(host, options, {
    ready: async () => {
      await host.updateComplete;
      const svgEl = context.svgEl();
      if (svgEl && context.awaitingFitMeasurement() && svgRasterBox(svgEl)) {
        const style = host.ownerDocument.defaultView!.getComputedStyle(svgEl);
        context.setPlotSize(
          finiteNumber(Number.parseFloat(style.inlineSize), 0),
          finiteNumber(Number.parseFloat(style.blockSize), 0),
        );
        await host.updateComplete;
      }
      const liveSvg = context.svgEl();
      if (host.loading || context.preparedInvalid() || model.pending || model.failed || !liveSvg) {
        throw new DOMException('Chart data is unavailable for the snapshot.', 'InvalidStateError');
      }
      if (context.awaitingFitMeasurement() || !svgRasterBox(liveSvg)) {
        throw new DOMException('The chart has no rendered plot to rasterize.', 'InvalidStateError');
      }
      return svgRasterSupported(liveSvg) ? liveSvg : undefined;
    },
    allocation: () => {
      const svgEl = context.svgEl();
      return svgEl && svgRasterBox(svgEl);
    },
    draw: (svg, canvas, encode) => {
      const context2d = canvas.getContext('2d');
      if (!context2d) throw new DOMException('The snapshot canvas could not acquire a 2D context.', 'OperationError');
      paintSvgToCanvas(svg, context2d, canvas.width, canvas.height);
      const overlay = context.canvasEl?.();
      if (overlay && overlay.width > 0 && overlay.height > 0) {
        context2d.drawImage(overlay, 0, 0, canvas.width, canvas.height);
      }
      return encode();
    },
    legend: async (): Promise<SnapshotLegendCompositor> => (await import('./chart-snapshot-legend.js')).appendSnapshotLegend,
  });
}
