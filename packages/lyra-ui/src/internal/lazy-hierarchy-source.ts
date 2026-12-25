import type * as HierarchySourceControllerModule from './hierarchy-source-controller.js';
import type * as HierarchySourceSearchModule from './hierarchy-source-search.js';
import type * as HierarchySourceViewModule from './hierarchy-source-view.js';
import type * as HierarchySummarySourceModule from './hierarchy-summary-source.js';
import { requestContextUpdate } from './context-update.js';
import { DEV_DIAGNOSTICS, devWarn } from './dev-warning.js';

/** The provider controller, virtualized view, summary adapter and search/copy helpers a source-mode host renders with. */
export interface HierarchySourceRuntime {
  readonly controller: typeof HierarchySourceControllerModule;
  readonly view: typeof HierarchySourceViewModule;
  readonly summary: typeof HierarchySummarySourceModule;
  readonly search: typeof HierarchySourceSearchModule;
}

let shared: Promise<HierarchySourceRuntime> | undefined;

/**
 * Loads the hierarchy source runtime together with the elements its view renders, once per page.
 * Concurrent callers share one attempt; a rejected attempt is forgotten, so the next call retries.
 * `registerElements` registers the virtualized list from the calling component's own graph.
 */
export function loadHierarchySourceRuntime(registerElements: () => Promise<unknown>): Promise<HierarchySourceRuntime> {
  if (shared) return shared;
  const attempt = Promise.all([
    import('./hierarchy-source-controller.js'),
    import('./hierarchy-source-view.js'),
    import('./hierarchy-summary-source.js'),
    import('./hierarchy-source-search.js'),
    Promise.resolve().then(registerElements),
  ]).then(([controller, view, summary, search]): HierarchySourceRuntime => Object.freeze({ controller, view, summary, search }));
  shared = attempt;
  void attempt.catch(() => {
    if (shared === attempt) shared = undefined;
  });
  return attempt;
}

/** @internal Forgets the loaded runtime so a test can observe a first load again. */
export function __resetHierarchySourceRuntimeForTesting(): void {
  shared = undefined;
}

export interface HierarchySourceRuntimeHost {
  readonly isConnected: boolean;
  readonly ownerDocument: Document;
  requestUpdate(): void;
}

/**
 * One host's access to the shared runtime: synchronous through {@link runtime} once loaded, and a
 * guarded load before that. A load that settles after its binding was invalidated, the host
 * disconnected or moved to another document resolves `undefined`, as does a failed load (the next
 * request retries); a live request schedules the context render that can now use the runtime.
 */
export class HierarchySourceRuntimeGate {
  private loaded?: HierarchySourceRuntime;

  constructor(
    private readonly host: HierarchySourceRuntimeHost,
    private readonly registerElements: () => Promise<unknown>,
  ) {}

  private loading?: Promise<unknown>;

  /** The runtime once any request has loaded it. */
  get runtime(): HierarchySourceRuntime | undefined {
    return this.loaded;
  }

  /** Starts one load for a host whose source mode needs the runtime; a settled load clears itself.
   *  `failed` runs when the runtime could not be loaded while `bound()` still holds. */
  request(bound: () => boolean, failed?: () => void): void {
    if (this.loaded || this.loading) return;
    const load = this.ensure(bound);
    this.loading = load;
    void load.finally(() => {
      if (this.loading === load) this.loading = undefined;
      if (!this.loaded && this.host.isConnected && bound()) failed?.();
    });
  }

  /** `complete` (the host's own update completion), repeated until no requested load is pending. */
  async settled(complete: () => Promise<boolean>): Promise<boolean> {
    let done = await complete();
    while (this.loading) {
      await this.loading;
      done = await complete();
    }
    return done;
  }

  /** Reveals `key` through `control()`, lazily loading the runtime first while `bound()` holds.
   *  `bind` hands the host's source to the control: its first render, which would otherwise do so,
   *  may still be held when the runtime arrives. */
  reveal(
    key: string,
    bound: () => boolean,
    control: () => { reveal(key: string): Promise<boolean> } | undefined,
    bind: () => void = () => {},
  ): Promise<boolean> {
    if (!bound()) return Promise.resolve(false);
    const reveal = (): Promise<boolean> | undefined => {
      if (this.loaded) bind();
      return bound() ? control()?.reveal(key) : undefined;
    };
    return reveal() ?? this.ensure(bound).then((runtime) => (runtime && bound() ? reveal() : undefined) ?? false);
  }

  /** Resolves the runtime while `bound()` holds, e.g. before a pending reveal or the first source render. */
  async ensure(bound: () => boolean): Promise<HierarchySourceRuntime | undefined> {
    const { host } = this;
    if (this.loaded) return bound() && host.isConnected ? this.loaded : undefined;
    const owner = host.ownerDocument;
    let runtime: HierarchySourceRuntime;
    try {
      runtime = await loadHierarchySourceRuntime(this.registerElements);
    } catch (error) {
      if (DEV_DIAGNOSTICS) devWarn(`Lyra: the source runtime for <${(host as Partial<Element>).localName ?? 'host'}> could not be loaded; the next request retries it. ${String(error)}`);
      return undefined;
    }
    this.loaded = runtime;
    if (!bound() || !host.isConnected || host.ownerDocument !== owner) return undefined;
    // Named, so a provider-backed host renders with the runtime without treating it as a refresh.
    requestContextUpdate(host);
    return runtime;
  }
}
