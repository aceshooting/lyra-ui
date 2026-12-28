import { loadChartJs } from './chart-core-loader.js';
import {
  loadChartJsWithAnnotationResult,
  loadChartJsWithDataLabelsResult,
  loadChartJsWithZoomResult,
} from './chart-feature-loader.js';

export interface LyraChartPreloadOptions {
  readonly zoom?: boolean | undefined;
  readonly dataLabels?: boolean | undefined;
  readonly annotations?: boolean | undefined;
  readonly boxPlot?: boolean | undefined;
}

export interface LyraChartPreloadResult {
  readonly core: boolean;
  readonly zoom?: boolean;
  readonly dataLabels?: boolean;
  readonly annotations?: boolean;
  readonly boxPlot?: boolean;
}

async function preloadBoxPlot(): Promise<boolean> {
  try {
    const { loadBoxPlotPlugin } = await import('./box-plot-loader.js');
    return (await loadBoxPlotPlugin()) !== null;
  } catch {
    return false;
  }
}

/**
 * Preloads the chart peer capabilities a route is about to use. Core Chart.js is always loaded;
 * optional feature peers are requested only when their corresponding flag is true. Every loader
 * remains page-memoized, so calling this before multiple charts does not duplicate imports.
 */
export async function preloadCharts(
  options: LyraChartPreloadOptions = {},
): Promise<LyraChartPreloadResult> {
  // The caller may reuse its object while the peers load.
  const { zoom: wantsZoom, dataLabels: wantsDataLabels, annotations: wantsAnnotations, boxPlot: wantsBoxPlot } = options;
  const [core, zoom, dataLabels, annotations, boxPlot] = await Promise.all([
    loadChartJs(),
    wantsZoom ? loadChartJsWithZoomResult() : undefined,
    wantsDataLabels ? loadChartJsWithDataLabelsResult() : undefined,
    wantsAnnotations ? loadChartJsWithAnnotationResult() : undefined,
    wantsBoxPlot
      ? preloadBoxPlot()
      : undefined,
  ]);
  return {
    core: core !== null,
    ...(wantsZoom ? { zoom: zoom?.kind === 'available' } : {}),
    ...(wantsDataLabels ? { dataLabels: dataLabels?.kind === 'available' } : {}),
    ...(wantsAnnotations ? { annotations: annotations?.kind === 'available' } : {}),
    ...(wantsBoxPlot ? { boxPlot } : {}),
  };
}
