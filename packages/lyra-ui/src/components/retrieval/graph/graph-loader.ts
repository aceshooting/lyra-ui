import {
  createOptionalPeerLoader,
  hasPeerMethods,
  isPeerObject,
  resolveOptionalPeerCapability,
} from '../../../internal/optional-peer-capabilities.js';

export interface D3SimulationNodeDatum {
  index?: number;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
}

export interface D3SimulationLinkDatum<Node extends D3SimulationNodeDatum> {
  source: Node | string | number;
  target: Node | string | number;
  index?: number;
}

export interface D3ForceManyBody<Node extends D3SimulationNodeDatum> {
  strength(value: number | ((node: Node) => number)): this;
  theta?(value: number): this;
  distanceMax?(value: number): this;
}

export interface D3ForceLink<
  Node extends D3SimulationNodeDatum,
  Link extends D3SimulationLinkDatum<Node>,
> {
  distance(value: number | ((link: Link) => number)): this;
}

export interface D3ForceCollide<Node extends D3SimulationNodeDatum> {
  radius(value: number | ((node: Node) => number)): this;
}

export interface D3ForceCenter {
  initialize?(nodes: D3SimulationNodeDatum[]): void;
}

export interface D3Simulation<
  Node extends D3SimulationNodeDatum,
  Link extends D3SimulationLinkDatum<Node>,
> {
  force(
    name: string,
    force:
      | D3ForceLink<Node, Link>
      | D3ForceManyBody<Node>
      | D3ForceCollide<Node>
      | D3ForceCenter,
  ): this;
  on(type: 'tick', listener: (() => void) | null): this;
  alphaTarget(value: number): this;
  alphaDecay?(value: number): this;
  velocityDecay?(value: number): this;
  restart(): this;
  stop(): this;
  alpha(): number;
  alpha(value: number): this;
  alphaMin(): number;
  tick(iterations?: number): this;
}

export interface D3ZoomTransform {
  readonly k: number;
  readonly x: number;
  readonly y: number;
  translate(x: number, y: number): D3ZoomTransform;
  scale(k: number): D3ZoomTransform;
  toString(): string;
}

export interface D3Selection<ElementType extends Element, Datum> {
  call(behavior: unknown): this;
  on?(type: string, listener: null): this;
  node?(): ElementType | null;
  datum?(): Datum;
}

export interface D3ZoomBehavior<ElementType extends Element, Datum> {
  scaleExtent(extent: [number, number]): this;
  /** d3-zoom's gesture admission predicate (default: no Ctrl except wheel, primary button only). */
  filter?(predicate: (event: { readonly type: string; readonly button?: number; readonly ctrlKey?: boolean }) => boolean): this;
  on(type: 'start' | 'end', listener: () => void): this;
  on(type: 'zoom', listener: (event: { transform: D3ZoomTransform }) => void): this;
  transform(selection: D3Selection<ElementType, Datum>, transform: D3ZoomTransform): void;
}

export interface D3DragBehavior<ElementType extends Element, Datum> {
  on(type: 'start' | 'drag' | 'end', listener: (event: {
    active: number;
    x: number;
    y: number;
    sourceEvent?: unknown;
    subject?: Datum;
    container?: ElementType;
  }) => void): this;
}

export interface D3Modules {
  forceSimulation<
    Node extends D3SimulationNodeDatum,
    Link extends D3SimulationLinkDatum<Node>,
  >(nodes: Node[]): D3Simulation<Node, Link>;
  forceLink<
    Node extends D3SimulationNodeDatum,
    Link extends D3SimulationLinkDatum<Node>,
  >(links: Link[]): D3ForceLink<Node, Link>;
  forceManyBody<Node extends D3SimulationNodeDatum>(): D3ForceManyBody<Node>;
  forceCenter(x?: number, y?: number): D3ForceCenter;
  forceCollide<Node extends D3SimulationNodeDatum>(): D3ForceCollide<Node>;
  drag<ElementType extends Element, Datum>(): D3DragBehavior<ElementType, Datum>;
  zoom<ElementType extends Element, Datum>(): D3ZoomBehavior<ElementType, Datum>;
  /** The identity transform (`k=1, x=0, y=0`) — the starting point for constructing an absolute
   *  camera transform via `.translate(x, y).scale(k)`, used by `focusNode()`/`fit()`. */
  zoomIdentity: D3ZoomTransform;
  /** Reads the transform currently bound to a DOM node via d3-zoom (its internal `__zoom`
   *  datum) — used to read the current scale/position before tweening to a new one. */
  zoomTransform(node: Element): D3ZoomTransform;
  select<ElementType extends Element, Datum>(node: ElementType): D3Selection<ElementType, Datum>;
}

/** Zoom and selection subset used by `layout="preset"` without importing `d3-force` or `d3-drag`. */
export type D3PresetModules = Pick<
  D3Modules,
  'zoom' | 'zoomIdentity' | 'zoomTransform' | 'select'
>;

export type D3AnyModules = D3Modules | D3PresetModules;

export function hasD3Force(modules: D3AnyModules | undefined): modules is D3Modules {
  return Boolean(
    modules &&
      typeof (modules as Partial<D3Modules>).forceSimulation === 'function' &&
      typeof (modules as Partial<D3Modules>).forceLink === 'function' &&
      typeof (modules as Partial<D3Modules>).forceManyBody === 'function',
  );
}

function optionalPeerRecord(value: unknown): Record<string, unknown> {
  return isPeerObject(value) ? value as Record<string, unknown> : {};
}

type CallableApi<Name extends string> = Record<Name, (...args: never[]) => unknown>;

const forceApiNames = [
  'forceSimulation',
  'forceLink',
  'forceManyBody',
  'forceCenter',
  'forceCollide',
] as const;

function hasRequiredCallables<Name extends string>(
  value: unknown,
  names: readonly Name[],
): value is CallableApi<Name> {
  return hasPeerMethods(value, ...names);
}

function isD3ForceApi(value: unknown): value is CallableApi<(typeof forceApiNames)[number]> {
  return hasRequiredCallables(value, forceApiNames);
}

function isD3DragApi(value: unknown): value is CallableApi<'drag'> {
  return hasRequiredCallables(value, ['drag']);
}

type D3ZoomApi = CallableApi<'zoom' | 'zoomTransform'> & {
  zoomIdentity: {
    translate: (...args: never[]) => unknown;
    scale: (...args: never[]) => unknown;
  };
};

function isD3ZoomApi(value: unknown): value is D3ZoomApi {
  if (!hasRequiredCallables(value, ['zoom', 'zoomTransform'])) return false;
  const identity = optionalPeerRecord(optionalPeerRecord(value)['zoomIdentity']);
  return typeof identity['translate'] === 'function' && typeof identity['scale'] === 'function';
}

function isD3SelectionApi(value: unknown): value is CallableApi<'select'> {
  return hasRequiredCallables(value, ['select']);
}

/**
 * Resolves the optional peer dependencies `d3-force`/`d3-drag`/`d3-zoom`/
 * `d3-selection` via the given importers (real dynamic imports by default).
 * Uncached and dependency-injectable so both the success path and the
 * caught-error warning path are directly testable without needing to
 * actually uninstall any of the four packages.
 */
export async function loadD3Modules(
  importForce: () => Promise<unknown> = () => import('d3-force'),
  importDrag: () => Promise<unknown> = () => import('d3-drag'),
  importZoom: () => Promise<unknown> = () => import('d3-zoom'),
  importSelection: () => Promise<unknown> = () => import('d3-selection'),
): Promise<D3Modules | null> {
  try {
    const [force, dragMod, zoomMod, selectionMod] = await Promise.all([
      importForce(),
      importDrag(),
      importZoom(),
      importSelection(),
    ]);
    const forceApi = optionalPeerRecord(
      resolveOptionalPeerCapability(force, isD3ForceApi),
    );
    const dragApi = optionalPeerRecord(resolveOptionalPeerCapability(dragMod, isD3DragApi));
    const zoomApi = optionalPeerRecord(resolveOptionalPeerCapability(zoomMod, isD3ZoomApi));
    const selectionApi = optionalPeerRecord(
      resolveOptionalPeerCapability(selectionMod, isD3SelectionApi),
    );
    const modules = {
      forceSimulation: forceApi['forceSimulation'],
      forceLink: forceApi['forceLink'],
      forceManyBody: forceApi['forceManyBody'],
      forceCenter: forceApi['forceCenter'],
      forceCollide: forceApi['forceCollide'],
      drag: dragApi['drag'],
      zoom: zoomApi['zoom'],
      zoomIdentity: zoomApi['zoomIdentity'],
      zoomTransform: zoomApi['zoomTransform'],
      select: selectionApi['select'],
    };
    const callableNames = [
      'forceSimulation',
      'forceLink',
      'forceManyBody',
      'forceCenter',
      'forceCollide',
      'drag',
      'zoom',
      'zoomTransform',
      'select',
    ] as const;
    const missing = callableNames.some((name) => typeof modules[name] !== 'function');
    const identity = modules.zoomIdentity as { translate?: unknown; scale?: unknown } | undefined;
    return missing ||
      typeof identity?.translate !== 'function' ||
      typeof identity.scale !== 'function'
      ? null
      : (modules as unknown as D3Modules);
  } catch {
    return null;
  }
}

const d3 = /* @__PURE__ */ createOptionalPeerLoader<D3Modules>({
  load: () => loadD3Modules(),
  isCapability: (candidate): candidate is D3Modules => candidate !== null,
  warningKey: 'lyra-graph-d3-unavailable',
  warning:
    '<lr-graph> needs the optional peers d3-force, d3-drag, d3-zoom and d3-selection ' +
    '(pnpm add d3-force d3-drag d3-zoom d3-selection).',
});

/** Loads the d3 peers once for every graph; a failed load resolves `null` and the next call retries. */
export function loadD3(): Promise<D3Modules | null> {
  return d3.get();
}

/**
 * Resolves only `d3-zoom` and `d3-selection` for `layout="preset"`, skipping `d3-force` and
 * `d3-drag` entirely. Dependency-injectable for unit testing.
 */
export async function loadD3PresetModules(
  importZoom: () => Promise<unknown> = () => import('d3-zoom'),
  importSelection: () => Promise<unknown> = () => import('d3-selection'),
): Promise<D3PresetModules | null> {
  try {
    const [zoomMod, selectionMod] = await Promise.all([importZoom(), importSelection()]);
    const zoomApi = optionalPeerRecord(resolveOptionalPeerCapability(zoomMod, isD3ZoomApi));
    const selectionApi = optionalPeerRecord(
      resolveOptionalPeerCapability(selectionMod, isD3SelectionApi),
    );
    const modules = {
      zoom: zoomApi['zoom'],
      zoomIdentity: zoomApi['zoomIdentity'],
      zoomTransform: zoomApi['zoomTransform'],
      select: selectionApi['select'],
    };
    const identity = modules.zoomIdentity as { translate?: unknown; scale?: unknown } | undefined;
    if (
      typeof modules.zoom !== 'function' ||
      typeof modules.zoomTransform !== 'function' ||
      typeof modules.select !== 'function' ||
      typeof identity?.translate !== 'function' ||
      typeof identity.scale !== 'function'
    ) {
      return null;
    }
    return modules as unknown as D3PresetModules;
  } catch {
    return null;
  }
}

const d3Preset = /* @__PURE__ */ createOptionalPeerLoader<D3PresetModules>({
  load: () => loadD3PresetModules(),
  isCapability: (candidate): candidate is D3PresetModules => candidate !== null,
  warningKey: 'lyra-graph-d3-preset-unavailable',
  warning:
    '<lr-graph layout="preset"> needs the optional peers d3-zoom and d3-selection ' +
    '(pnpm add d3-zoom d3-selection).',
});

/** Loads only `d3-zoom` and `d3-selection` once for `layout="preset"`, skipping `d3-force`. */
export function loadD3Preset(): Promise<D3PresetModules | null> {
  return d3Preset.get();
}
