import { expect, waitUntil } from '@open-wc/testing';
import type { LyraSpatialChartPoint, LyraSpatialChartSource } from '../../../utilities/data-spatial.js';
import '../../lr-chart.js';
import type { LyraChart } from './chart.class.js';
import { loadChartCanvasRuntime } from './chart-model.js';

interface MutableLoader<T> {
  importer: () => Promise<T>;
  pending: Promise<T> | undefined;
  loaded: T | undefined;
}

const spatialPoint: LyraSpatialChartPoint = {
  id: 'p1',
  seriesId: 's1',
  sourceIndex: 0,
  x: 4,
  y: 6,
  label: 'Point 1',
};

function makeSpatialSource(): LyraSpatialChartSource {
  return {
    kind: 'spatial',
    revision: 1,
    count: 1,
    bounds: { minX: 0, maxX: 10, minY: 0, maxY: 10 },
    series: [{ id: 's1', label: 'Series 1' }],
    query: ({ bounds }) => ({ matchedCount: 1, points: [spatialPoint], bins: [{ bounds, count: 1 }] }),
    getPoint: (id) => (id === spatialPoint.id ? spatialPoint : null),
  };
}

// Alone in its file: the first chart needs a page that has not loaded the spatial code yet.
it('draws spatial data whose code arrives before the canvas code, first and later charts alike', async () => {
  const canvasLoader = loadChartCanvasRuntime as unknown as MutableLoader<typeof import('./chart-canvas-runtime.js')>;
  const { importer } = canvasLoader;
  const charts: LyraChart[] = [];
  try {
    for (const name of ['first', 'later']) {
      canvasLoader.pending = canvasLoader.loaded = undefined;
      let arrive!: () => void;
      canvasLoader.importer = () => new Promise((resolve, reject) => { arrive = () => { importer().then(resolve, reject); }; });
      const el = document.createElement('lr-chart') as LyraChart;
      charts.push(el);
      el.type = 'scatter';
      el.withoutAnimation = true;
      el.preparedData = makeSpatialSource();
      const internal = el as unknown as {
        loadSpatialPlot(): Promise<unknown>; importSpatialTools(): Promise<unknown>;
      };
      await Promise.all([internal.loadSpatialPlot(), internal.importSpatialTools()]);
      document.body.append(el);
      await waitUntil(() => arrive !== undefined && el.shadowRoot!.querySelector('lr-skeleton') !== null, `${name}: loading`);
      // wait-reason: the spatial code settling without the canvas code must leave no visible change
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(el.shadowRoot!.querySelectorAll('[part="error"]').length, name).to.equal(0);
      arrive();
      await waitUntil(() => el.chart !== undefined, `${name}: chart drawn`, { timeout: 5000 });
      expect(el.shadowRoot!.querySelectorAll('[part="error"]').length, name).to.equal(0);
    }
  } finally {
    canvasLoader.importer = importer;
    for (const el of charts) el.remove();
  }
});
