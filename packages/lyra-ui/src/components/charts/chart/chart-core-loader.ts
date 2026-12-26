import { isObjectLike } from '../../../internal/object-guards.js';
import { isConstructor, warnChartPeer, warnChartPeerImport } from './chart-peer.js';
import {
  createOptionalPeerLoader,
  resolveOptionalPeerCapability,
  unwrapOptionalPeerDefault,
} from '../../../internal/optional-peer-capabilities.js';

interface ChartConstructorCapability {
  new (item: HTMLCanvasElement, configuration: unknown): object;
  register(...items: unknown[]): void;
}

/** The Chart.js module capabilities Lyra uses, kept structural so optional peers do not leak. */
export interface ChartJsModule {
  Chart: ChartConstructorCapability;
  defaults: {
    plugins?: {
      legend?: {
        labels?: {
          generateLabels?: (chart: object) => unknown[];
        };
      };
    };
  };
  LineController: unknown;
  BarController: unknown;
  ScatterController: unknown;
  DoughnutController: unknown;
  PieController: unknown;
  RadarController: unknown;
  PolarAreaController: unknown;
  BubbleController: unknown;
  LineElement: unknown;
  PointElement: unknown;
  BarElement: unknown;
  ArcElement: unknown;
  LinearScale: unknown;
  CategoryScale: unknown;
  RadialLinearScale: unknown;
  LogarithmicScale: unknown;
  Filler: unknown;
  Tooltip: unknown;
  Legend: unknown;
}

const CHART_REGISTERABLE_KEYS = [
  'LineController',
  'BarController',
  'ScatterController',
  'DoughnutController',
  'PieController',
  'RadarController',
  'PolarAreaController',
  'BubbleController',
  'LineElement',
  'PointElement',
  'BarElement',
  'ArcElement',
  'LinearScale',
  'CategoryScale',
  'RadialLinearScale',
  // Registered alongside the other scales rather than behind the feature loader: unlike the zoom
  // and datalabels plugins, LogarithmicScale is not a separate package -- it already ships inside
  // the `chart.js` module namespace this loader imports, so registering it adds no download
  // weight. Chart.js rejects an unregistered scale type at construction, so without this a
  // logarithmic axis is unreachable even through the raw `config` passthrough.
  'LogarithmicScale',
  'Filler',
  'Tooltip',
  'Legend',
] as const satisfies readonly (keyof ChartJsModule)[];

function missingChartCapability(candidate: unknown): string | undefined {
  if (!isObjectLike(candidate)) return 'module namespace';
  const entries = candidate as Record<string, unknown>;
  if (!isConstructor(entries['Chart'])) return 'Chart';
  if (typeof (entries['Chart'] as unknown as { register?: unknown }).register !== 'function') {
    return 'Chart.register';
  }
  if (!isObjectLike(entries['defaults'])) return 'defaults';
  for (const key of CHART_REGISTERABLE_KEYS) {
    if (!isObjectLike(entries[key])) return key;
  }
  return undefined;
}

function isChartJsModule(candidate: unknown): candidate is ChartJsModule {
  return missingChartCapability(candidate) === undefined;
}

/** Validates Chart.js's consumed module capabilities without exposing its peer types. */
function resolveChartJsModule(value: unknown): ChartJsModule {
  const module = resolveOptionalPeerCapability(value, isChartJsModule);
  if (module) return module;
  const candidate = unwrapOptionalPeerDefault(value);
  const missing = missingChartCapability(candidate) ?? 'module namespace';
  throw new Error(
    `Invalid optional peer \`chart.js\`: missing or invalid \`${missing}\` capability.`,
  );
}

const corePeer = /* @__PURE__ */ createOptionalPeerLoader({
  load: () => import('chart.js'),
  isCapability: isChartJsModule,
  cache: 'generation',
  warningKey: 'lr-chart-core-peer',
  warning: '<lr-chart> requires a compatible chart.js installation.',
});
let registered = false;
/**
 * Independently loads and validates Chart.js core for both core-only and feature-enabled charts.
 */
export async function loadChartModule(
  importChart: () => Promise<unknown> = () => import('chart.js'),
): Promise<ChartJsModule | null> {
  let imported: unknown;
  try {
    imported = await importChart();
  } catch (err) {
    warnChartPeerImport('chart.js', err);
    return null;
  }
  try {
    return resolveChartJsModule(imported);
  } catch (err) {
    warnChartPeer('core:incompatible', '<lr-chart> incompatible chart.js module:', err);
    return null;
  }
}

function registerCore(mod: ChartJsModule): void {
  if (registered) return;
  mod.Chart.register(
    mod.LineController,
    mod.BarController,
    mod.ScatterController,
    mod.DoughnutController,
    mod.PieController,
    mod.RadarController,
    mod.PolarAreaController,
    mod.BubbleController,
    mod.LineElement,
    mod.PointElement,
    mod.BarElement,
    mod.ArcElement,
    mod.LinearScale,
    mod.CategoryScale,
    mod.RadialLinearScale,
    mod.LogarithmicScale,
    mod.Filler,
    mod.Tooltip,
    mod.Legend,
  );
  registered = true;
}

/** Loads and registers the validated Chart.js core, failing closed for either phase. The
 * registration dependency is injectable solely so the rejection path can be exercised without
 * perturbing the page-global registration cache.
 * @internal
 */
export async function loadAndRegisterChartModule(
  importChart: () => Promise<unknown> = () => import('chart.js'),
  register: (mod: ChartJsModule) => void = registerCore,
): Promise<ChartJsModule | null> {
  const mod = await loadChartModule(importChart);
  return registerChart(mod, register);
}

function registerChart(mod: ChartJsModule | null, register: (mod: ChartJsModule) => void): ChartJsModule | null {
  if (!mod) return null;
  try {
    register(mod);
    return mod;
  } catch (error: unknown) {
    warnChartPeer('core:register', '<lr-chart> could not register the optional `chart.js` peer:', error);
    return null;
  }
}

/** Lazily loads the optional `chart.js` peer once per page and registers Lyra's core subset. */
export async function loadChartJs(): Promise<ChartJsModule | null> {
  return registerChart(await corePeer.get(), registerCore);
}
