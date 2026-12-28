import type { ReactiveController } from 'lit';
import { isDefinedForRoot, missingInScope, registerForRoot, type LyraDefinitionRoot } from './definition-registry.js';
import type { PageWindow } from './page-window.js';
import { tag } from './prefix.js';
import {
  detectBoundedViewport,
  hasExternalHostBlockSize,
  type BoundedViewport,
} from './reveal-row.js';

/** Structural surface of `<lr-virtual-list>` used by legacy viewer virtualization without creating
 *  an eager `internal -> components` static dependency. */
export interface LegacyVirtualListElement extends HTMLElement {
  scrollElement?: Element | Window | null;
  readonly updateComplete?: Promise<boolean>;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
  scrollToIndex(index: number, options?: { align?: 'start' | 'end' | 'auto'; behavior?: ScrollBehavior }): void;
}

export interface LegacyVirtualListHostElement extends HTMLElement {
  readonly hasUpdated: boolean;
  readonly isUpdatePending?: boolean;
  addController?(controller: ReactiveController): void;
  readonly renderRoot?: LyraDefinitionRoot;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

export interface LegacyVirtualListHostOptions {
  /** Lazy registration callback supplied by the owning component (e.g. `() => import('../../lr-virtual-list.js')`). */
  readonly registerElement: () => Promise<unknown>;
  /** Whether the host is still rendering its legacy (non-`treeSource`) view. */
  readonly isLegacyMode: () => boolean;
  /** Runs on a microtask after visible-range changes while connected in legacy mode. */
  readonly onVisibleRangeChange: () => void;
  /** Runs after the virtual list settles inside `getUpdateComplete()` while in legacy mode. */
  readonly onSettled?: () => void;
}

const UNBOUNDED_VIEWPORT: BoundedViewport = Object.freeze({
  bounded: false,
  hostHeightBounded: false,
  hostMaxBounded: false,
  scroller: undefined,
});

/**
 * Shared lazy `<lr-virtual-list>` lifecycle and bounded-viewport scroller glue for legacy viewer
 * modes (`<lr-json-viewer>`, `<lr-xml-viewer>`) and `<lr-diff-view>`. Keeps `<lr-virtual-list>`
 * unregistered until a height-bounded document actually crosses the virtualization threshold, keeps `scrollElement`
 * synchronized across base/list ref mounts and `maxHeight` changes, and awaits lazy registration
 * plus list updates inside `getUpdateComplete()`. With windowing, the list also follows the page.
 */
export class LegacyVirtualListHost implements ReactiveController {
  #base: HTMLElement | null = null;
  #list: LegacyVirtualListElement | null = null;
  #load?: Promise<void>;
  /** The content for which the list element could not be loaded. */
  #failed?: { readonly content: unknown };
  #scroller: Element | undefined;
  #hostHadExternalBlockSize = false;
  /** Something outside the host scrolls the rows. */
  #page = false;
  /** Loaded once such rows exist. */
  #window?: PageWindow;
  /** One request for its module; a failed one is repeated after a reconnect or a new `with-windowing`. */
  #windowModule?: Promise<typeof import('./page-window.js')>;
  /** Rises when a reconnect allows a failed load again, for a host that caches its rendered rows. */
  retries = 0;
  /** The load of the list element ended while the host was away. */
  #owesUpdate = false;
  #following?: Promise<void>;

  constructor(
    private readonly host: LegacyVirtualListHostElement,
    private readonly options: LegacyVirtualListHostOptions,
  ) {
    host.addController?.(this);
  }

  hostConnected(): void {
    if (!this.#window) this.#windowModule = undefined;
    if (!this.#page && !this.#owesUpdate && !this.#failed) return;
    // A list element that failed to load is asked for once more.
    if (this.#failed) this.retries++;
    this.#failed = undefined;
    this.#owesUpdate = false;
    this.host.requestUpdate();
  }

  hostDisconnected(): void {
    this.#window?.disconnect();
  }

  async #follow(list: LegacyVirtualListElement): Promise<void> {
    list.scrollElement ??= this.host.ownerDocument.defaultView;
    const { PageWindow } = await (this.#windowModule ??= import('./page-window.js'));
    if (this.#list !== list || !this.#page || !this.host.isConnected) return;
    this.#window ??= new PageWindow(this.host);
    this.#window.follow(list);
  }

  /** Bound `[part="base"]` scroll container element, if mounted. */
  get base(): HTMLElement | null {
    return this.#base;
  }

  /** Bound legacy `<lr-virtual-list>` element, if currently virtualized. */
  get list(): LegacyVirtualListElement | null {
    return this.#list;
  }

  get #defined(): boolean {
    return isDefinedForRoot(this.host.renderRoot, tag('virtual-list'));
  }

  /** Whether the list element failed to load for this content, so the host renders all of it
   *  without a list. Other content, a reconnect, or a list that another component loaded, is virtualized again. */
  unavailableFor(content: unknown): boolean {
    if (missingInScope(this.host.renderRoot, [tag('virtual-list')]).length > 0) return true;
    return this.#failed !== undefined && Object.is(this.#failed.content, content) && !this.#defined;
  }

  /** Registers `<lr-virtual-list>` lazily once; a rejected load renders the host without it. */
  ensure(content?: unknown): void {
    if (this.#defined || this.#load) return;
    let registration: Promise<unknown>;
    try {
      registration = registerForRoot(this.host.renderRoot, [tag('virtual-list')], () => Promise.resolve(this.options.registerElement()));
    } catch (error) {
      registration = Promise.reject(error);
    }
    const load = registration.then(() => {
      if (this.#load === load) this.#load = undefined;
      this.#refresh();
    }, () => {
      if (this.#load === load) this.#load = undefined;
      this.#failed = { content };
      this.#refresh();
    });
    this.#load = load;
  }

  #refresh(): void {
    if (this.host.isConnected) this.host.requestUpdate();
    else this.#owesUpdate = true;
  }

  /** Active vertical scrollport for the legacy virtual list. */
  resolveScroller(): Element | Window | undefined {
    return this.#scroller ?? this.#base ?? this.host.ownerDocument.defaultView ?? undefined;
  }

  /** Re-applies the resolved scroller to a mounted `<lr-virtual-list>`. */
  syncScroller(): void {
    const list = this.#list;
    if (list && this.#page) {
      // Without the module the list keeps following the window.
      this.#following = this.#follow(list).catch(() => {});
      return;
    }
    this.#window?.disconnect();
    if (list) list.scrollElement = this.resolveScroller();
  }

  /** Ref callback for `[part="base"]`. */
  readonly bindBase = (element: Element | undefined): void => {
    this.#base = (element as HTMLElement | undefined) ?? null;
    this.syncScroller();
  };

  /** Ref callback for the legacy `<lr-virtual-list>`. */
  readonly bindList = (element: Element | undefined): void => {
    this.#list = (element as LegacyVirtualListElement | undefined) ?? null;
    this.syncScroller();
  };

  /** Contains internal `<lr-virtual-list>` scroll/load-more events inside the viewer. */
  readonly stopInternalEvent = (event: Event): void => {
    event.stopPropagation();
  };

  /** Contains `lr-visible-range-change` and schedules the viewer's focus/cursor resync. */
  readonly onRangeChange = (event: Event): void => {
    event.stopPropagation();
    queueMicrotask(() => {
      if (!this.host.isConnected || !this.options.isLegacyMode()) return;
      this.options.onVisibleRangeChange();
    });
  };

  /** Probes whether the host is height-bounded, updates the active scroller, and returns the result.
   *  With `windowing`, rows that something outside the host scrolls count as bounded too. */
  detectViewport(active: boolean, hasMaxHeight: boolean, maxHeightCssVar: string, windowing = false): BoundedViewport {
    if (!this.host.hasUpdated && !hasMaxHeight) {
      this.#hostHadExternalBlockSize = hasExternalHostBlockSize(this.host);
    }
    let viewport = active
      ? detectBoundedViewport(
          this.host,
          this.#base,
          hasMaxHeight,
          maxHeightCssVar,
          this.#hostHadExternalBlockSize,
        )
      : UNBOUNDED_VIEWPORT;
    const { bounded, scroller } = viewport;
    const page = active && windowing && (!bounded || (scroller !== undefined && scroller !== this.#base && scroller !== this.host));
    if (page) viewport = { ...UNBOUNDED_VIEWPORT, bounded: !this.#window?.printing };
    this.#page = page;
    if (!page && !this.#window) this.#windowModule = undefined;
    // Turned off and on again, virtualization asks for a list element that failed to load once more.
    if (!viewport.bounded) this.#failed = undefined;
    this.#scroller = viewport.scroller;
    this.syncScroller();
    return viewport;
  }

  /** Class token applied to `[part="base"]` when host height/max-height bounds virtualization. */
  baseClass(virtualized: boolean, viewport: BoundedViewport): 'host-height-bounded' | 'host-max-bounded' | undefined {
    if (!virtualized) return undefined;
    if (viewport.hostHeightBounded) return 'host-height-bounded';
    if (viewport.hostMaxBounded) return 'host-max-bounded';
    return undefined;
  }

  /** Triggers a visible-row repaint on the mounted virtual list without replacing its `.source`. */
  refreshRows(): void {
    if (typeof this.#list?.requestUpdate === 'function') {
      this.#list.requestUpdate('renderItem', null);
    }
  }

  /** Awaits any pending `<lr-virtual-list>` chunk registration and mounted list render. */
  async settled(complete: () => Promise<boolean>): Promise<boolean> {
    // The host can switch from a provider to inline rows before this same update renders.
    const result = await complete();
    // The list is wanted only once the height is measured, and one that fails asks for a render without it.
    while (this.options.isLegacyMode() && (this.#load || this.host.isUpdatePending)) {
      await this.#load;
      await complete();
    }
    if (!this.options.isLegacyMode()) return result;
    await this.#following;
    if (this.#list?.updateComplete) {
      await this.#list.updateComplete;
      if (this.options.isLegacyMode()) this.options.onSettled?.();
    }
    return result;
  }
}
