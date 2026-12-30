import { DEV_DIAGNOSTICS, devWarnOnce } from './dev-warning.js';
import { createOptionalPeerLoader, hasPeerMethods, type OptionalPeerLoader } from './optional-peer-capabilities.js';
import { isObjectLike as isPeerObject } from './object-guards.js';

/**
 * The WebGL engines a component can load from the optional `@aceshooting/lyra-3d` companion, one
 * package entry point each.
 * @internal
 */
export type Engine3dEntryPoint = 'graph' | 'graph-gl2' | 'points' | 'panorama' | 'model';

/** @internal The engine contract version this library speaks. */
export const ENGINE_3D_CONTRACT = 1;

/** @internal Keyboard modifiers and click count the engine reports with an activation. */
export interface Engine3dPickModifiers {
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly double: boolean;
}

/**
 * Callbacks a component hands to its engine. Owned structurally here so the optional companion's
 * declarations never enter this library's public type graph.
 */
export interface Engine3dHost {
  hover(item: number | null): void;
  pick(item: number | null, modifiers: Engine3dPickModifiers): void;
  camera(camera: unknown): void;
  progress?(loaded: number, total: number): void;
  lost(reason: 'context-lost' | 'error', detail?: string): void;
  rendering?(info: { readonly software: boolean }): void;
  restored?(): void;
}

/** Platform-independent states of an optional immersive presentation. */
type Engine3dXrState = 'ready' | 'requesting' | 'presenting' | 'ending' | 'disposed';

/** Structural options owned here without importing the optional companion's declarations. */
interface Engine3dXrOptions {
  readonly onStateChange?: (state: Engine3dXrState) => void;
}

/** A prepared presentation owns its native lifetime independently of the loader. */
interface Engine3dXrPresentation {
  readonly state: Engine3dXrState;
  enter(): Promise<void>;
  exit(): Promise<void>;
  dispose(): void;
}

/** The engine surface a component calls; data, camera and style stay opaque to the loader. */
export interface Engine3dInstance {
  readonly contract: typeof ENGINE_3D_CONTRACT;
  mount(container: HTMLElement, host: Engine3dHost): Promise<void>;
  setData(data: unknown, revision: number): void;
  setStyle(style: unknown): void;
  setState?(state: {
    readonly selected: ReadonlySet<number>;
    readonly dimmed: ReadonlySet<number>;
    readonly hover: number;
    readonly focus: number;
  }): void;
  setCamera(camera: unknown): void;
  fit?(padding?: number): unknown;
  focus?(item: number, zoom?: number): unknown;
  pick?(x: number, y: number): number | null;
  project?(item: number): { readonly x: number; readonly y: number } | null;
  positionOf?(item: number): { readonly x: number; readonly y: number; readonly z: number } | null;
  resize(width: number, height: number): void;
  prepareXrPresentation?(options?: Engine3dXrOptions): Promise<Engine3dXrPresentation>;
  dispose(): void;
}

/** @internal What every engine entry point exports. */
export interface Engine3dModule {
  createEngine(): unknown;
}

const REQUIRED_METHODS = ['mount', 'setData', 'setStyle', 'setCamera', 'resize', 'dispose'] as const;
const OPTIONAL_METHODS = ['setState', 'fit', 'focus', 'pick', 'project', 'positionOf', 'prepareXrPresentation'] as const;

/** @internal Whether a loaded entry point exposes a callable `createEngine`. */
export function isEngine3dModule(candidate: unknown): candidate is Engine3dModule {
  return hasPeerMethods(candidate, 'createEngine');
}

/**
 * The first contract violation of a created engine, or `undefined` when it speaks this library's
 * contract version and every required method (and every present optional one) is callable.
 * @internal
 */
export function engine3dContractViolation(candidate: unknown): string | undefined {
  if (!isPeerObject(candidate)) return 'engine object';
  const engine = candidate as Record<PropertyKey, unknown>;
  if (engine['contract'] !== ENGINE_3D_CONTRACT) return 'contract';
  for (const method of REQUIRED_METHODS) {
    if (typeof engine[method] !== 'function') return method;
  }
  for (const method of OPTIONAL_METHODS) {
    if (engine[method] !== undefined && typeof engine[method] !== 'function') return method;
  }
  return undefined;
}

export interface Engine3dLoaderOptions {
  readonly entry: Engine3dEntryPoint;
  /** The requesting tag, or all possible tags for a loader shared by several components. */
  readonly tag: string | readonly string[];
  /**
   * Imports the entry point. Each component writes its own literal
   * `() => import('@aceshooting/lyra-3d/<entry>')` so bundlers split it into a lazy chunk and an
   * application that never opts in never downloads it.
   */
  readonly load: () => Promise<unknown>;
}

export interface Engine3dLoader extends OptionalPeerLoader<Engine3dModule> {
  readonly entry: Engine3dEntryPoint;
  /**
   * Loads the entry point (sharing one in-flight or successful load, retrying after a failure)
   * and creates a validated engine. Resolves `null` when the companion is missing, the entry
   * point lacks `createEngine`, creation throws, or the engine speaks another contract version.
   */
  create(hostTag?: string): Promise<Engine3dInstance | null>;
}

/**
 * The shared loader for one `@aceshooting/lyra-3d` entry point. A failed import or an unusable
 * module is never cached, so installing the companion or a transient network failure clears on the
 * next attempt. Development builds warn once per entry point and failure kind; importer errors are
 * never included because they can carry local paths.
 */
export function createEngine3dLoader(options: Engine3dLoaderOptions): Engine3dLoader {
  const specifier = `@aceshooting/lyra-3d/${options.entry}`;
  const { tag } = options;
  const multipleHosts = typeof tag !== 'string';
  const fallback = multipleHosts ? tag.join('> / <') : tag;
  const warningKey = `lyra-3d-${options.entry}-unavailable`;
  const unavailable = (host = fallback) =>
    `<${host}> could not load its optional \`${specifier}\` engine — install it with ` +
    `\`pnpm add @aceshooting/lyra-3d${options.entry === 'graph-gl2' ? '' : ' three'}\`.`;
  const peer = createOptionalPeerLoader<Engine3dModule>({
    load: options.load,
    isCapability: isEngine3dModule,
    warningKey,
    warning: unavailable(),
    sharedDiagnostics: !multipleHosts,
  });
  // Shared imports report the tag of the requesting component, once it is known.
  const get = multipleHosts ? async () => {
    const module = await peer.get();
    if (DEV_DIAGNOSTICS && !module) devWarnOnce(warningKey, unavailable());
    return module;
  } : peer.get;
  const incompatible = (host = fallback) =>
    devWarnOnce(
      `lyra-3d-${options.entry}-incompatible`,
      `<${host}> cannot use the installed \`${specifier}\` engine: it does not implement ` +
        `engine contract ${ENGINE_3D_CONTRACT}. Install a matching @aceshooting/lyra-3d version.`,
    );
  let generation = 0;
  const clear = () => {
    generation += 1;
    peer.clear();
  };
  return {
    loadWith: peer.loadWith,
    get,
    load: get,
    clear,
    reset: clear,
    override(importer) {
      generation += 1;
      peer.override(importer);
    },
    entry: options.entry,
    async create(hostTag) {
      const owner = generation;
      const module = await peer.get();
      if (!module) {
        if (DEV_DIAGNOSTICS && multipleHosts) devWarnOnce(warningKey, unavailable(hostTag));
        return null;
      }
      try {
        const engine = module.createEngine();
        if (engine3dContractViolation(engine) === undefined) return engine as Engine3dInstance;
      } catch {
        // A factory or a contract member getter can fail before an engine is usable.
      }
      if (owner === generation) clear();
      incompatible(hostTag);
      return null;
    },
  };
}
