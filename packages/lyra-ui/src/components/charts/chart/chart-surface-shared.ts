import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';

/** Arm/disarm pair for the reduced-motion watch shared by the canvas chart surfaces. */
export function createReducedMotionWatch(host: Element, redraw: () => void) {
  let stop: (() => void) | undefined;
  const disarm = (): void => {
    stop?.();
    stop = undefined;
  };
  return {
    arm(): void {
      stop ??= observeReducedMotion(host, () => {
        if (host.isConnected) redraw();
      });
    },
    disarm,
  };
}

export function guardCanvasRenderer(onFailure: () => void) {
  return (operation: () => void, onSuccess?: () => void): void => {
    try { operation(); }
    catch { onFailure(); return; }
    onSuccess?.();
  };
}

export function disposeChart(chart: { destroy(): void } | undefined): void {
  try { chart?.destroy(); }
  catch { /* A peer disposer may throw after releasing its canvas. */ }
}

export function syncChartHeight(host: HTMLElement, value: string): void {
  const height = sanitizeCssLength(value, 'height');
  if (height) host.style.setProperty('--_lr-chart-height', height);
  else host.style.removeProperty('--_lr-chart-height');
}

const noExportPreloadHosts = new WeakSet<Element>();

/** @internal Opts a host's internal `<lr-lite-chart>` out of eager PNG/SVG export preloading. */
export function disableLiteChartExportPreload(host: Element): void {
  noExportPreloadHosts.add(host);
}

/** @internal Whether `plot`'s shadow host opted out of eager PNG/SVG export preloading. */
export function skipsLiteChartExportPreload(plot: Element): boolean {
  const root = plot.getRootNode();
  const host = root.nodeType === 11 ? (root as Partial<ShadowRoot>).host : undefined;
  return host !== undefined && noExportPreloadHosts.has(host);
}

export function createCanvasChart(
  Chart: {
    new (canvas: HTMLCanvasElement, config: unknown): object;
    getChart?(canvas: HTMLCanvasElement): { destroy(): void } | undefined;
  },
  canvas: HTMLCanvasElement,
  config: unknown,
): object {
  const previous = Chart.getChart?.(canvas);
  try {
    return new Chart(canvas, config);
  } catch (error) {
    const partial = Chart.getChart?.(canvas);
    if (partial !== previous) disposeChart(partial);
    throw error;
  }
}

/** The host's window, or `undefined` on the server-render path, whose element shim has no `ownerDocument`. */
export function hostWindow(host: Element): (Window & typeof globalThis) | undefined {
  return (host.ownerDocument?.defaultView as (Window & typeof globalThis) | null | undefined) ?? undefined;
}

/** Grid column or row a chart's DOM legend occupies. */
export type ChartLegendGridPlacement = 'top' | 'bottom' | 'inline-start' | 'inline-end';

/**
 * Resolves a normalized chart legend position to its CSS Grid placement. CSS Grid numbers
 * two-column templates along the inline axis and already mirrors them under RTL, so logical
 * `start`/`end` map directly while physical `left`/`right` are pre-compensated under RTL.
 */
export function resolveLegendGridPlacement(
  position: string | Record<string, number> | undefined,
  auto: 'right' | 'bottom',
  rtl: boolean,
): ChartLegendGridPlacement {
  if (position === 'auto') return auto === 'right' ? 'inline-end' : 'bottom';
  if (position === 'start') return 'inline-start';
  if (position === 'end') return 'inline-end';
  if (position === 'top') return 'top';
  if (position === 'left') return rtl ? 'inline-end' : 'inline-start';
  if (position === 'right') return rtl ? 'inline-start' : 'inline-end';
  return 'bottom';
}
