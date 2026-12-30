import { html, type ReactiveControllerHost, type TemplateResult } from 'lit';
import type { LyraHierarchyQuery, LyraHierarchySource } from '../data-sources.js';
import type * as HierarchySourceControllerModule from './hierarchy-source-controller.js';
import type * as HierarchySourceSearchModule from './hierarchy-source-search.js';
import type * as HierarchySourceViewModule from './hierarchy-source-view.js';
import type * as HierarchySummarySourceModule from './hierarchy-summary-source.js';
import { requestContextUpdate } from './context-update.js';
import { registerForRoot, scopeOf } from './definition-registry.js';
import { DEV_DIAGNOSTICS, devWarn, diagnosticText } from './dev-warning.js';
import { tag } from './prefix.js';

/** The provider controller, virtualized view, summary adapter and search/copy helpers a source-mode host renders with. */
export interface HierarchySourceRuntime {
  readonly controller: typeof HierarchySourceControllerModule;
  readonly view: typeof HierarchySourceViewModule;
  readonly summary: typeof HierarchySummarySourceModule;
  readonly search: typeof HierarchySourceSearchModule;
}

/** The attempt that also registers the view's elements for the page, and the one of scoped hosts, which have them. */
const shared: { page?: Promise<HierarchySourceRuntime>; scope?: Promise<HierarchySourceRuntime> } = {};

/**
 * Loads the hierarchy source runtime together with the elements its view renders, once per page.
 * Concurrent callers share one attempt; a rejected attempt is forgotten, so the next call retries.
 * `registerElements` registers the virtualized list from the calling component's own graph. A host in
 * a scoped registry passes none: its scope defines the list, and the page must not get it.
 * @internal
 */
export function loadHierarchySourceRuntime(registerElements?: () => Promise<unknown>): Promise<HierarchySourceRuntime> {
  const kind = registerElements ? 'page' : 'scope';
  if (shared[kind]) return shared[kind];
  const attempt = Promise.all([
    import('./hierarchy-source-controller.js'),
    import('./hierarchy-source-view.js'),
    import('./hierarchy-summary-source.js'),
    import('./hierarchy-source-search.js'),
    Promise.resolve().then(registerElements),
  ]).then(([controller, view, summary, search]): HierarchySourceRuntime => Object.freeze({ controller, view, summary, search }));
  shared[kind] = attempt;
  void attempt.catch(() => {
    if (shared[kind] === attempt) delete shared[kind];
  });
  return attempt;
}

/** @internal Forgets the loaded runtime so a test can observe a first load again. */
export function __resetHierarchySourceRuntimeForTesting(): void {
  delete shared.page;
  delete shared.scope;
}

export interface HierarchySourceRuntimeHost {
  readonly isConnected: boolean;
  readonly ownerDocument: Document;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

/** What the host renders into. Its registry decides, not the one of the host: a host from a plain
 *  `CustomElementRegistry` renders global elements. */
function contentRoot(host: HierarchySourceRuntimeHost): Element | ShadowRoot {
  return (host as { renderRoot?: Element | ShadowRoot }).renderRoot ?? (host as Partial<Element> as Element);
}

/** Whether nothing tells yet which registry the content of `host` gets. Its first update asks again. */
function isUndecided(host: HierarchySourceRuntimeHost): boolean {
  return !(host as { renderRoot?: unknown }).renderRoot && scopeOf(host as Partial<Element> as Element) !== undefined;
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
  private loadError?: unknown;
  /** What the host wants the runtime for now; it can change while the runtime loads. */
  private demand?: { readonly bound: () => boolean; readonly failed?: (error: unknown) => void };

  /** The runtime once any request has loaded it. */
  get runtime(): HierarchySourceRuntime | undefined {
    return this.loaded;
  }

  /** Starts one load for a host whose source mode needs the runtime; a settled load clears itself.
   *  The latest request decides at that moment: the host renders when its `bound()` holds, and
   *  `failed` runs when the runtime could not be loaded while it does. */
  request(bound: () => boolean, failed?: (error: unknown) => void): void {
    if (this.loaded || isUndecided(this.host)) return;
    this.demand = { bound, failed };
    if (this.loading) return;
    const load = this.ensure(() => this.demand?.bound() ?? false);
    this.loading = load;
    void load.finally(() => {
      if (this.loading === load) this.loading = undefined;
      const { demand } = this;
      this.demand = undefined;
      if (!this.loaded && this.host.isConnected && demand?.bound()) demand.failed?.(this.loadError);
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
      // The host may render while the code loads, which registers nothing for a scope.
      if (isUndecided(host)) await loadHierarchySourceRuntime();
      if (isUndecided(host)) return undefined;
      const root = contentRoot(host);
      if (scopeOf(root)) await registerForRoot(root, [tag('virtual-list')], this.registerElements);
      runtime = await loadHierarchySourceRuntime(scopeOf(root) ? undefined : this.registerElements);
    } catch (error) {
      this.loadError = error;
      if (DEV_DIAGNOSTICS) devWarn(`Lyra: the source runtime for <${(host as Partial<Element>).localName ?? 'host'}> could not be loaded; the next request retries it. ${diagnosticText(error)}`);
      return undefined;
    }
    this.loaded = runtime;
    if (!bound() || !host.isConnected || host.ownerDocument !== owner) return undefined;
    // Named, so a provider-backed host renders with the runtime without treating it as a refresh.
    requestContextUpdate(host);
    return runtime;
  }
}

export type HierarchySourceHostElement = HTMLElement & ReactiveControllerHost & {
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
};

interface HierarchySourceHostEffectsOptions {
  readonly announce?: (text: string, snapshot: HierarchySummarySourceModule.HierarchySourceEffectSnapshot) => void;
  readonly rowsTransition?: (state: 'error' | 'ready', message: string) => void;
  readonly activeKey?: () => string | null | undefined;
  readonly includeRowErrorInStatus?: boolean;
  readonly onApplied?: (message: string, snapshot: HierarchySummarySourceModule.HierarchySourceEffectSnapshot) => void;
}

interface HierarchySourceHostBindingDeduplication {
  readonly isActiveMode: () => boolean;
  readonly onRebind?: () => void;
}

export interface HierarchySourceHostOptions<TValue, TSource = LyraHierarchySource<TValue, LyraHierarchyQuery>> {
  readonly registerElements: () => Promise<unknown>;
  readonly gate?: HierarchySourceRuntimeGate;
  readonly source: () => TSource | undefined;
  readonly locale: () => string;
  readonly query?: () => LyraHierarchyQuery | undefined;
  readonly wrap?: (runtime: HierarchySourceRuntime, source: TSource) => LyraHierarchySource<TValue, LyraHierarchyQuery>;
  readonly controller: (
    runtime: HierarchySourceRuntime,
    onChange: () => void,
  ) => HierarchySourceControllerModule.HierarchySourceOptions<TValue>;
  readonly paintProperty?: PropertyKey;
  readonly paintOldValue?: 'counter' | null;
  readonly onPaintChange?: () => void;
  readonly localize?: (
    key: 'loading' | 'treeSourceError' | 'treeSourceSummary',
    values?: Record<string, string | number>,
  ) => string;
  readonly effects?: HierarchySourceHostEffectsOptions;
  readonly deduplicateBinding?: HierarchySourceHostBindingDeduplication;
  /** Runs when the runtime could not be loaded for the current source, so the host can announce it;
   *  {@link HierarchySourceHostController.loadNotice} shows it. The host's own updates start no
   *  further attempt: `sync(true)`, a new source or a reconnection does. */
  readonly loadFailed?: (error: unknown) => void;
}

export interface HierarchySourceInvalidationOptions {
  readonly bumpVersion?: boolean;
  readonly clearWrapper?: boolean;
  readonly clearReveal?: boolean;
  readonly clearAnnouncement?: boolean;
  readonly clearBinding?: boolean;
}

/**
 * Host lifecycle coordinator for lazily loaded `treeSource` views. Composes
 * {@link HierarchySourceRuntimeGate} without introducing any eager dependency on the hierarchy
 * controller, view, summary or search chunks, unifying version/binding/wrapper/reveal/summary and
 * effect-announcement plumbing across all tree-source hosts.
 */
export class HierarchySourceHostController<TValue, TSource = LyraHierarchySource<TValue, LyraHierarchyQuery>> {
  readonly gate: HierarchySourceRuntimeGate;
  #version = 0;
  #paintVersion = 0;
  /** The source whose runtime load failed and was reported; an unforced sync does not repeat it. */
  #failedSource?: TSource;
  /** The source whose load failure is shown. A retry keeps it, so the focused button stays. */
  #noticeSource?: TSource;
  #wrapper?: LyraHierarchySource<TValue, LyraHierarchyQuery>;
  #binding?: { readonly source: TSource | undefined; readonly query: string; readonly locale: string };
  #announcement?: string;
  #revealMark?: HierarchySummarySourceModule.HierarchyRevealMark;
  #provider?: HierarchySourceControllerModule.HierarchySourceController<TValue>;

  constructor(
    private readonly host: HierarchySourceHostElement,
    private readonly options: HierarchySourceHostOptions<TValue, TSource>,
  ) {
    this.gate = options.gate ?? new HierarchySourceRuntimeGate(host, options.registerElements);
    host.addController({
      hostConnected: () => {
        if (this.#failedSource === undefined) return;
        this.#failedSource = undefined;
        this.#repaint();
      },
    });
  }

  /** Named, because a plain request reads the provider again. */
  #repaint(): void {
    this.host.requestUpdate(this.options.paintProperty ?? 'sourcePaintVersion', null);
  }

  /** The loaded hierarchy runtime, if already resolved. */
  get runtime(): HierarchySourceRuntime | undefined {
    return this.gate.runtime;
  }

  /** Monotonic binding version bumped whenever the source binding is replaced or explicitly refreshed. */
  get version(): number {
    return this.#version;
  }

  /** Current wrapped source passed to the controller, when a `wrap` adapter is configured. */
  get wrapper(): LyraHierarchySource<TValue, LyraHierarchyQuery> | undefined {
    return this.#wrapper;
  }

  /** Lazily instantiated provider controller once the runtime has loaded. */
  get control(): HierarchySourceControllerModule.HierarchySourceController<TValue> | undefined {
    const runtime = this.gate.runtime;
    if (!runtime) return undefined;
    if (!this.#provider) {
      const paintProperty = this.options.paintProperty ?? 'sourcePaintVersion';
      const paintOldValue = this.options.paintOldValue ?? 'counter';
      const onChange = (): void => {
        this.options.onPaintChange?.();
        if (paintOldValue === null) {
          this.host.requestUpdate(paintProperty, null);
        } else {
          const old = this.#paintVersion++;
          this.host.requestUpdate(paintProperty, old);
        }
      };
      this.#provider = new runtime.controller.HierarchySourceController(
        this.host,
        this.options.controller(runtime, onChange),
      );
    }
    return this.#provider;
  }

  /** Already-instantiated provider controller, without triggering lazy construction. */
  get existingControl(): HierarchySourceControllerModule.HierarchySourceController<TValue> | undefined {
    return this.#provider;
  }

  /** Whether `source` and `version` still name the host's active binding. */
  isCurrentBinding(source: TSource | undefined, version: number): boolean {
    return this.options.source() === source && this.#version === version;
  }

  /** Bumps version and clears the selected lifecycle state slots on source replacement, refresh or disconnect. */
  invalidate(opts: HierarchySourceInvalidationOptions = {}): number {
    this.#failedSource = undefined;
    this.#noticeSource = undefined;
    if (opts.bumpVersion !== false) this.#version += 1;
    if (opts.clearWrapper) this.#wrapper = undefined;
    if (opts.clearReveal) this.#revealMark = undefined;
    if (opts.clearAnnouncement) this.#announcement = undefined;
    if (opts.clearBinding) this.#binding = undefined;
    return this.#version;
  }

  /** Clears only the deduplicated binding snapshot (e.g. on reconnect or adoption). */
  clearBinding(): void {
    this.#binding = undefined;
  }

  /** Clears only the remembered status announcement string (e.g. when leaving source mode). */
  clearAnnouncement(): void {
    this.#announcement = undefined;
  }

  /** Resets binding and announcement state and forwards document adoption to an active controller. */
  adopted(): void {
    this.#binding = undefined;
    this.#announcement = undefined;
    this.#provider?.adopted();
  }

  #requestRuntime(source: TSource, force: boolean): void {
    if (!force && this.#failedSource === source) return;
    this.#failedSource = undefined;
    this.gate.request(() => this.options.source() !== undefined, (error) => {
      this.#failedSource = this.#noticeSource = this.options.source();
      this.options.loadFailed?.(error);
      this.#repaint();
    });
  }

  /** Synchronizes the current source, locale and query with the lazy controller, triggering a lazy
   *  runtime load when a source is assigned before the runtime arrives. */
  sync(force = false): void {
    const source = this.options.source();
    const runtime = this.gate.runtime;
    const dedup = this.options.deduplicateBinding;
    if (dedup) {
      const binding = this.#binding;
      if (source === undefined && !dedup.isActiveMode() && binding?.source === undefined) return;
      const query = this.options.query?.()?.search ?? '';
      const locale = this.options.locale();
      if (source !== undefined && !runtime) {
        this.#requestRuntime(source, force);
        return;
      }
      if (!force && binding && binding.source === source && binding.query === query && binding.locale === locale) return;
      const control = source === undefined ? this.#provider : this.control;
      if (!control) return;
      if (binding) dedup.onRebind?.();
      control.update(
        source as LyraHierarchySource<TValue, LyraHierarchyQuery> | undefined,
        locale,
        force,
        { search: query, hiddenKinds: [] },
      );
      if (source === this.options.source() && query === (this.options.query?.()?.search ?? '') && locale === this.options.locale()) {
        this.#binding = { source, query, locale };
      }
      return;
    }

    if (source !== undefined && !runtime) {
      this.#requestRuntime(source, force);
      return;
    }
    if (source !== undefined && runtime && this.options.wrap) {
      this.#wrapper ??= this.options.wrap(runtime, source);
    }
    const effective = this.options.wrap
      ? (source === undefined ? undefined : this.#wrapper)
      : (source as LyraHierarchySource<TValue, LyraHierarchyQuery> | undefined);
    const control = effective === undefined ? this.#provider : this.control;
    const query = this.options.query?.();
    if (query !== undefined) control?.update(effective, this.options.locale(), force, query);
    else control?.update(effective, this.options.locale(), force);
  }

  /** Reveals and focuses `key` in the active source, lazily loading the runtime and syncing first. */
  reveal(key: string, extraBound?: () => boolean): Promise<boolean> {
    const source = this.options.source();
    return this.gate.reveal(
      key,
      () => source !== undefined && this.options.source() === source && (extraBound ? extraBound() : true),
      () => this.control,
      () => this.sync(),
    );
  }

  /** Awaits the host's update completion while any requested runtime load is in flight. */
  settled(complete: () => Promise<boolean>): Promise<boolean> {
    return this.gate.settled(complete);
  }

  /** Localized visible/total summary text for the current projection, or `''` when absent. */
  summary(): string {
    const runtime = this.gate.runtime;
    const control = this.control;
    const localize = this.options.localize;
    if (!runtime || !control || !localize) return '';
    const counts = runtime.summary.hierarchySourceSummary(control.projection, this.options.locale());
    return counts ? localize('treeSourceSummary', counts) : '';
  }

  /** Captures source authority, announces status changes, reports row transitions and reveals any
   *  active key once per projection epoch. */
  updateEffects(): void {
    const runtime = this.gate.runtime;
    const control = this.control;
    const effects = this.options.effects;
    const localize = this.options.localize;
    if (!runtime || !control || !effects || !localize) return;
    const source = this.options.source();
    const wrapper = this.#wrapper;
    const binding = this.#binding;
    const version = this.#version;
    const isCurrent = this.options.deduplicateBinding
      ? () => this.options.source() === source && this.#binding === binding
      : this.options.wrap
        ? () => this.options.source() === source && this.#wrapper === wrapper && this.#version === version
        : () => this.options.source() === source && this.#version === version;
    const snapshot = runtime.summary.captureHierarchySourceEffects(this.host, control, isCurrent);
    if (!snapshot.current()) return;
    const effectiveSnapshot = effects.includeRowErrorInStatus
      ? { ...snapshot, error: snapshot.error || snapshot.rowError }
      : snapshot;
    const status = runtime.summary.applyHierarchySourceEffects(effectiveSnapshot, {
      errorText: () => localize('treeSourceError'),
      loadingText: () => localize('loading'),
      summary: () => this.summary(),
      announce: (text) => effects.announce?.(text, snapshot),
      ...(effects.rowsTransition ? { rowsTransition: effects.rowsTransition } : {}),
    }, this.#announcement);
    if (status === undefined) return;
    this.#announcement = status;
    if (effects.activeKey) {
      this.#revealMark = runtime.summary.revealActiveHierarchyKey(control, snapshot, effects.activeKey, this.#revealMark);
    }
    effects.onApplied?.(status, snapshot);
  }

  /** What a host shows while its view has no code yet: nothing, or the failure with a retry button. */
  loadNotice(error: string, retry: string): TemplateResult {
    const source = this.options.source();
    if (source === undefined || this.#noticeSource !== source) return html``;
    return html`<div part="source-error">${error}<button part="source-toggle" type="button" @click=${() => { this.sync(true); }}>${retry}</button></div>`;
  }

  /** Renders the shared virtualized hierarchy source view once the runtime and controller are ready. */
  renderView(options: HierarchySourceViewModule.HierarchySourceViewOptions<TValue>): TemplateResult | undefined {
    const runtime = this.gate.runtime;
    const control = this.control;
    return runtime && control ? runtime.view.hierarchySourceView(control, options) : undefined;
  }
}
