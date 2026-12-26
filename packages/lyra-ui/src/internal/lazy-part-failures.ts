import { html, nothing, type TemplateResult } from 'lit';
import type { AnnouncementSinkController } from './announcer.js';
import { loadLazyChildren, trackLazyChildLoad, type LazyChildLoaders } from './lazy-children.js';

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
 * Shows and announces that a lazily loaded part of a component could not be loaded, until a later
 * attempt succeeds. The loaders themselves forget a failed import, so the next use tries again.
 */
export class LazyPartFailures {
  readonly #failed = new Set<string>();

  constructor(
    private readonly host: LazyPartHost,
    private readonly announcements: () => LazyPartAnnouncements,
    private readonly message: () => string,
  ) {}

  /**
   * Records the result of one attempt. Only the first failure requests an update, so a host that
   * retries whenever it updates does not loop; `requested` announces a repeated failure as well,
   * for an attempt the user asked for.
   */
  settle(part: string, loaded: boolean, requested = false): void {
    if (loaded) {
      if (this.#failed.delete(part)) this.#changed();
      return;
    }
    if (!this.host.isConnected) return;
    const known = this.#failed.has(part);
    this.#failed.add(part);
    if (!known || requested) announceAfterMount(this.host, this.announcements(), this.message, () => this.#failed.has(part));
    if (!known) this.#changed();
  }

  /** Whether a part is missing now. */
  get any(): boolean {
    return this.#failed.size > 0;
  }

  /** Forgets a failure that no longer matters because its part is not wanted any more. */
  forget(part: string): void {
    // Hosts call this from `updated()`, where a direct request would be an update right after an update.
    if (this.#failed.delete(part)) queueMicrotask(() => { this.#changed(); });
  }

  /** `loadLazyChildren()` with its result recorded and awaited by the host's `updateComplete`. */
  children(
    owner: string | LazyChildLoaders,
    root: ParentNode | null | undefined = this.host.renderRoot,
    part = 'children',
    requested = false,
  ): Promise<boolean> | undefined {
    const work = loadLazyChildren(owner, root)?.then((loaded) => {
      this.settle(part, loaded, requested);
      return loaded;
    });
    if (work) trackLazyChildLoad(this.host, work);
    // Nothing is missing any more, for example because another host loaded it.
    else this.forget(part);
    return work;
  }

  /** Named, because a plain request asks some hosts to read their data again. */
  #changed(): void {
    this.host.requestUpdate('lazyPartFailures', null);
  }

  /** The notice under one of the part names the hosts document. */
  render(part: 'error' | 'annotation-error' | 'configuration-error' = 'error'): TemplateResult | typeof nothing {
    if (!this.any) return nothing;
    if (part === 'annotation-error') return html`<div part="annotation-error">${this.message()}</div>`;
    if (part === 'configuration-error') return html`<div part="configuration-error">${this.message()}</div>`;
    return html`<div part="error">${this.message()}</div>`;
  }
}
