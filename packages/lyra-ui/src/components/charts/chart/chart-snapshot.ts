import { createCanvasChart, disposeChart } from './chart-surface-shared.js';
import type { ChartJsModule } from './chart-core-loader.js';
import type { RuntimeChart } from './chart-types.js';

/** Plot bitmap dimensions in pixels. Omitted dimensions use the corresponding allocated plot dimension. */
export interface LyraChartSnapshotOptions {
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  /** Append the current formatted legend below the plot. Its wrapped rows add to the output height. */
  readonly includeLegend?: boolean | undefined;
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

/** Cancels pending exports when their host disconnects, including an unresolved optional peer load. */
export class ChartSnapshotController {
  private readonly pending = new Set<() => void>();

  disconnect(): void {
    for (const cancel of this.pending) cancel();
    this.pending.clear();
  }

  async capture(host: HTMLElement, options: LyraChartSnapshotOptions, ready: () => Promise<ChartJsModule | undefined>,
    draw: (module: ChartJsModule, canvas: HTMLCanvasElement, encode: () => string) => string): Promise<string> {
    if (!host.isConnected || !host.ownerDocument?.defaultView) throw disconnected();
    const document = host.ownerDocument;
    const { width, height, includeLegend } = options;
    let cancel!: () => void;
    const interrupted = new Promise<never>((_, reject) => { cancel = () => reject(disconnected()); });
    this.pending.add(cancel);
    try {
      const legend = includeLegend ? import('./chart-snapshot-legend.js') : undefined;
      const [module, compositor] = await Promise.race([Promise.all([ready(), legend]), interrupted]);
      if (!this.pending.has(cancel) || !host.isConnected || host.ownerDocument !== document) throw disconnected();
      if (typeof module?.Chart !== 'function') throw new DOMException('A compatible canvas renderer is required.', 'NotSupportedError');
      const plot = host.shadowRoot?.querySelector('[part~="plot"]')?.getBoundingClientRect();
      const pixelWidth = dimension(width, plot?.width);
      const pixelHeight = dimension(height, plot?.height);
      if (pixelWidth > 16384 || pixelHeight > 16384 || pixelWidth * pixelHeight > 16777216) {
        throw new RangeError('A chart snapshot supports up to 16,384 pixels per dimension and 16,777,216 pixels overall.');
      }
      const canvas = document.createElement('canvas');
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      const png = draw(module, canvas, () => {
        const image = compositor?.appendSnapshotLegend(host, canvas) ?? canvas;
        const data = image.toDataURL('image/png');
        if (!data.startsWith('data:image/png;base64,') || data.length <= 'data:image/png;base64,'.length)
          throw new DOMException('The canvas could not encode a PNG.', 'OperationError');
        return data;
      });
      if (!this.pending.has(cancel) || !host.isConnected || host.ownerDocument !== document) throw disconnected();
      return png;
    } finally { this.pending.delete(cancel); }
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
