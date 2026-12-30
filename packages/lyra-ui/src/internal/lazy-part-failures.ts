import { html, nothing, type TemplateResult } from 'lit';
import type { AnnouncementSinkController } from './announcer.js';
import { belongsTo, FailedParts, loadLazyChildren, onlyFailedChildren, trackLazyChildLoad, type LazyChildLoaders } from './lazy-children.js';

/** Time a live region is given between mounting and its first text; without it, readers can miss the text. */
const LIVE_REGION_SETTLE_MS = 100;

/** Announces through a region that may only be mounted now: it is mounted first and filled later. */
export function announceAfterMount(
  host: HTMLElement,
  announcements: LazyPartAnnouncements,
  message: () => string,
  isCurrent: () => boolean = () => true,
): void {
  announcements.current('assertive');
  setTimeout(() => {
    if (host.isConnected && isCurrent()) announcements.announceAssertive(message());
  }, LIVE_REGION_SETTLE_MS);
}

type LazyPartAnnouncements = Pick<AnnouncementSinkController, 'current' | 'announceAssertive'>;
type LazyPartHost = HTMLElement & {
  readonly renderRoot?: ParentNode | null;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
};

/**
 * Shows and announces that a lazily loaded part of a component is missing: its code failed to load,
 * and the component needs it now. The loaders themselves forget a failed import, so the next use
 * tries again.
 */
export class LazyPartFailures {
  readonly #failed: FailedParts;

  constructor(
    private readonly host: LazyPartHost,
    private readonly announcements: () => LazyPartAnnouncements,
    readonly message: () => string,
    /** Whether the component needs its parts at all, for example only while a document shows. */
    private readonly needed: () => boolean = () => true,
  ) {
    this.#failed = new FailedParts(host, ({ id }) => { this.#announce(id as string); });
  }

  /**
   * Records the result of one attempt. Only a change of the notice requests an update, so a host that
   * retries whenever it updates does not loop; `requested` announces a repeated failure as well,
   * for an attempt the user asked for. The notice shows while `needed` says so.
   */
  settle(part: string, loaded: boolean, requested = false, needed: () => boolean = () => true): void {
    this.#settle(part, loaded, requested, needed);
  }

  #settle(part: string, loaded: boolean, requested: boolean, needed: () => boolean, children?: { owner: string | LazyChildLoaders; root: ParentNode }): void {
    const known = this.#failed.has(part);
    if (loaded) {
      this.#failed.forget(part);
      return;
    }
    // A part has one state, whichever root asked last.
    if (children) this.#failed.replace(part, children.root);
    this.#failed.record(part, () => this.needed() && needed(), children);
    if (known && requested && this.#failed.has(part)) this.#announce(part);
  }

  #announce(part: string): void {
    announceAfterMount(this.host, this.announcements(), this.message, () => this.#failed.has(part));
  }

  /** Whether a part is missing now. */
  get any(): boolean {
    return this.#failed.any;
  }

  /** Forgets a failure that no longer matters because its part is not wanted any more. */
  forget(part: string): void {
    this.#failed.forget(part);
  }

  /** `loadLazyChildren()` with its result recorded and awaited by the host's `updateComplete`. */
  children(
    owner: string | LazyChildLoaders,
    root: ParentNode | null | undefined = this.host.renderRoot,
    part = 'children',
    requested = false,
    needed: () => boolean = () => true,
  ): Promise<boolean> | undefined {
    // The update that shows the failure must not ask for the same code again.
    if (root && this.#failed.takeRepeat(part, root) && !requested && onlyFailedChildren(owner, root)) return Promise.resolve(false);
    // Asked now: a root that is replaced while the code loads misses nothing, a detached one can.
    const inside = root ? belongsTo(root, this.host) : false;
    const work = loadLazyChildren(owner, root)?.then((loaded) => {
      if (inside && root && !belongsTo(root, this.host)) return loaded;
      this.#settle(part, loaded, requested, needed, root ? { owner, root } : undefined);
      return loaded;
    });
    if (work) trackLazyChildLoad(this.host, work);
    // Nothing is missing any more, for example because another host loaded it.
    else this.forget(part);
    return work;
  }

  /** The notice under one of the part names the hosts document. */
  render(part: 'error' | 'annotation-error' | 'configuration-error' = 'error'): TemplateResult | typeof nothing {
    if (!this.any) return nothing;
    if (part === 'annotation-error') return html`<div part="annotation-error">${this.message()}</div>`;
    if (part === 'configuration-error') return html`<div part="configuration-error">${this.message()}</div>`;
    return html`<div part="error">${this.message()}</div>`;
  }
}

/** The notice of the hosts that document a `load-error` part. */
export function renderLoadError(parts: LazyPartFailures): TemplateResult | typeof nothing {
  return parts.any ? html`<p part="load-error">${parts.message()}</p>` : nothing;
}
