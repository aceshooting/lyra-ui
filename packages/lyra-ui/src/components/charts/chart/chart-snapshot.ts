import { createCanvasChart, disposeChart } from './chart-surface-shared.js';
import type { ChartJsModule } from './chart-core-loader.js';
import type { RuntimeChart } from './chart-types.js';
import { PngSnapshotController, type LyraChartSnapshotOptions, type SnapshotLegendCompositor } from '../../../internal/png-snapshot.js';

export type { LyraChartSnapshotOptions } from '../../../internal/png-snapshot.js';

/** Cancels pending Chart.js exports when their host disconnects, including an unresolved optional peer load. */
export class ChartSnapshotController {
  private readonly snapshots = new PngSnapshotController();

  disconnect(): void {
    this.snapshots.disconnect();
  }

  capture(host: HTMLElement, options: LyraChartSnapshotOptions, ready: () => Promise<ChartJsModule | undefined>,
    draw: (module: ChartJsModule, canvas: HTMLCanvasElement, encode: () => string) => string): Promise<string> {
    return this.snapshots.capture(host, options, {
      ready: async () => {
        const module = await ready();
        return typeof module?.Chart === 'function' ? module : undefined;
      },
      allocation: () => host.shadowRoot?.querySelector('[part~="plot"]')?.getBoundingClientRect(),
      draw,
      legend: async (): Promise<SnapshotLegendCompositor> => (await import('./chart-snapshot-legend.js')).appendSnapshotLegend,
    });
  }
}

/** Draws onto a detached canvas at one device pixel per requested pixel, then releases the peer. */
export function renderChartPng(module: ChartJsModule, canvas: HTMLCanvasElement, config: { options: Record<string, unknown> },
  encode: () => string, reconcile: (chart: RuntimeChart) => void): string {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new DOMException('The snapshot canvas could not acquire a 2D context.', 'OperationError');
  const plugins = config.options['plugins'];
  const options = { ...config.options, responsive: false, maintainAspectRatio: false, animation: false,
    devicePixelRatio: 1, events: [], onResize: undefined,
    ...(plugins !== null && typeof plugins === 'object' && { plugins: { ...plugins, zoom: false } }),
  };
  const chart = createCanvasChart(module.Chart, canvas, { ...config, options }) as RuntimeChart & {
    canvas: HTMLCanvasElement | null; ctx: CanvasRenderingContext2D | null;
  };
  try {
    if (chart.canvas !== canvas || chart.ctx !== ctx || typeof chart.update !== 'function' || typeof chart.destroy !== 'function') {
      throw new DOMException('The snapshot renderer did not initialize its canvas.', 'OperationError');
    }
    reconcile(chart);
    chart.update('none');
    return encode();
  } finally { disposeChart(chart); }
}
