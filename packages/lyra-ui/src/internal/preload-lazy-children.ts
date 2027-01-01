import { isDefinedForRoot, scopeOf, type LyraDefinitionRoot } from './definition-registry.js';
import { loadLazyChildren, trackLazyChildLoad, type LazyChildLoaders } from './lazy-children.js';
import { tag } from './prefix.js';

type LazyPreloadHost = Element & { readonly renderRoot?: ParentNode | null };

/**
 * Starts lazy child registration for any unprefixed tag in `names` that is not yet defined in
 * `root`, probing through a detached container so the host can keep its popup, dialog, menu, or
 * panel concealed until those definitions resolve. Returns `undefined` when every requested tag is
 * already defined, `names` is empty, `root` belongs to a scoped registry, or `owner` has no loaders
 * registered for the missing tags.
 */
export function preloadLazyChildren(
  host: LazyPreloadHost,
  owner: string | LazyChildLoaders,
  names: readonly string[],
  root: ParentNode | null | undefined = host.renderRoot,
): Promise<boolean> | undefined {
  if (!root || names.length === 0 || scopeOf(root as ParentNode & LyraDefinitionRoot)) return undefined;
  const probe = host.ownerDocument.createElement('div');
  for (const name of names) {
    const localName = tag(name);
    if (!isDefinedForRoot(root as ParentNode & LyraDefinitionRoot, localName)) {
      probe.append(host.ownerDocument.createElement(localName));
    }
  }
  return probe.childElementCount > 0 ? loadLazyChildren(owner, probe) : undefined;
}

/**
 * Coordinates a cancellable lazy-child preload whose `updateComplete`-tracked promise settles
 * immediately on cancellation so closing, disconnecting, or superseding a reveal never stalls
 * `host.updateComplete` behind an abandoned dynamic import.
 */
export class LazyPreloadGate {
  #generation = 0;
  #pending?: Promise<void>;
  #release?: () => void;

  constructor(private readonly host: object) {}

  /** Whether a preload started through this gate is currently pending. */
  get active(): boolean {
    return this.#pending !== undefined;
  }

  /** Resolves when the active preload finishes or is cancelled, or `undefined` when idle. */
  get pending(): Promise<void> | undefined {
    return this.#pending;
  }

  /** Cancels any pending preload and releases its tracked `updateComplete` hold immediately. */
  cancel(): void {
    this.#generation += 1;
    const release = this.#release;
    this.#pending = undefined;
    this.#release = undefined;
    release?.();
  }

  /**
   * Starts a cancellable, `updateComplete`-tracked wait on `work`. Cancels any prior wait first;
   * returns `false` when `work` is `undefined`. Otherwise `onSettled` runs only if this gate was
   * not cancelled or superseded while `work` was in flight, and any promise it returns is awaited
   * before releasing the tracked `updateComplete` hold.
   */
  run<T>(
    work: Promise<T> | undefined,
    onSettled?: (value: T) => void | Promise<unknown>,
  ): boolean {
    this.cancel();
    if (!work) return false;
    const generation = this.#generation;
    let release!: () => void;
    const tracked = new Promise<void>((resolve) => { release = resolve; });
    this.#pending = tracked;
    this.#release = release;
    trackLazyChildLoad(this.host, tracked);
    void work.then(
      async (value) => {
        if (generation !== this.#generation) return;
        this.#pending = undefined;
        this.#release = undefined;
        try {
          await onSettled?.(value);
        } finally {
          release();
        }
      },
      () => {
        if (generation !== this.#generation) return;
        this.#pending = undefined;
        this.#release = undefined;
        release();
      },
    );
    return true;
  }
}
