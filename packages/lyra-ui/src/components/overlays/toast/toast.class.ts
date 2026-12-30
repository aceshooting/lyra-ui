import { html, nothing, render, type PropertyValues, type TemplateResult } from 'lit';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import { HostChildrenObserver, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { property, state } from 'lit/decorators.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { createElementFor, ownRegistry } from '../../../internal/definition-registry.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraSize } from '../../../internal/variants.js';
import { styles } from './toast.styles.js';
import type { LyraToastItem, LyraToastVariant } from './toast-item.class.js';
import {
  isToastRegionEntry,
  TOAST_PLACEMENT,
  TOAST_REGION_ENQUEUE,
  TOAST_REGION_EVICT,
  TOAST_REGION_REJECT,
  TOAST_REGION_SET_ACTIVE,
  type LyraToastPlacement,
  type ToastRegionController,
  type ToastRegionEntry,
} from '../../../internal/toast-region-protocol.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_toastOverflow, LYRA_DEFAULT_toastRegion } from '../../../internal/default-strings/overlays.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const MAX_VISIBLE_TOASTS = 3;
const MAX_QUEUED_TOASTS = 20;

function entryBlockSize(
  entry: ResizeObserverEntry,
  box: 'borderBoxSize' | 'contentBoxSize',
): number {
  const sizes = entry[box];
  const first = Array.isArray(sizes)
    ? sizes[0]
    : (sizes as unknown as ResizeObserverSize | undefined);
  if (first && Number.isFinite(first.blockSize)) return first.blockSize;
  return entry.contentRect.height;
}

export type { LyraToastPlacement };

export type LyraToastIconContent = string | Node | TemplateResult;
export type LyraToastIcon =
  | LyraToastIconContent
  | ((ownerDocument: Document) => LyraToastIconContent);

/** Canonical options shared by the imperative helper and a toast region's object-form `create()`. */
export interface LyraToastOptions {
  message: string;
  placement?: LyraToastPlacement | undefined;
  ownerDocument?: Document | undefined;
  variant?: LyraToastVariant | undefined;
  duration?: number | undefined;
  /** Item size. Long upstream spellings remain observable on the created item. */
  size?: LyraSize | undefined;
  withIcon?: boolean | undefined;
  /** Safe icon content. Strings are text, nodes are appended/imported, and factories may return a
   * Lit template for the target document; no branch interprets a string as HTML. */
  icon?: LyraToastIcon | undefined;
  /** Optional action button rendered after the message. */
  action?: { label: string; onClick: (item: LyraToastItem) => void } | undefined;
}

/** Options accepted beside the legacy string-form `create(message, options)`. */
export type LyraToastCreateOptions = Omit<
  LyraToastOptions,
  'message' | 'placement'
>;

export interface LyraToastOverflowDetail {
  /** Number of queued notifications discarded in the coalesced admission burst. */
  count: number;
}

export interface LyraToastEventMap {
  'lr-toast-overflow': CustomEvent<LyraToastOverflowDetail>;
}

/**
 * `<lr-toast>` — one placement-specific stacking toast region. The `toast()` helper maintains one
 * region per owner document, active native-modal context and placement. Each keeps at most three items active and twenty more
 * in a hidden, inert FIFO queue. Further admissions discard the
 * oldest queued work and report the coalesced loss through an event and polite announcement.
 * Membership is reconciled before every admission and reasserted after reconnect/reparent; a
 * lasting region disconnect discards managed work instead of retaining nodes that could resurrect.
 * Mirrors the Web Awesome `<wa-toast>` API under the `lr-` prefix.
 *
 * While it holds at least one toast item, the stack is a `role="region"` landmark named by the
 * localized `toastRegion` message (`Notifications`), so visible toasts and their controls sit inside
 * a landmark. A host `aria-label` overrides that name. The landmark is never a live region:
 * messages are still announced through the shared light-DOM announcement sink. An empty stack
 * exposes no landmark.
 *
 * @customElement lr-toast
 * @slot - `<lr-toast-item>` elements.
 * @event lr-toast-overflow - Noncancelable notification that queued items were discarded to keep
 *   the stack bounded. Synchronous losses are coalesced into `detail: { count }`.
 * @csspart stack - The flex-column container holding the items.
 * @cssprop --gap - Mapped alias for `--lr-toast-gap`.
 * @cssprop --width - Mapped alias for `--lr-toast-width`.
 * @cssprop [--lr-toast-inset-block=var(--lr-space-l)] - Distance between the region and the
 *   viewport's top and bottom edges. Each placement is its own region element, so
 *   `lr-toast[placement^='bottom']` scopes it to one region. The device safe-area insets still win
 *   wherever they are larger.
 * @cssprop [--lr-bottom-nav-block-footprint=0px] - Height covered by a fixed `<lr-bottom-nav>`, which
 *   publishes it on the document's root element. Added to the distance from the bottom edge.
 * @cssprop [--lr-toast-inset-inline=var(--lr-space-l)] - Distance between the region and the
 *   viewport's inline-start and inline-end edges, scoped per region the same way.
 * @cssprop [--lr-toast-gap=var(--lr-space-s)] - Gap between stacked items.
 * @cssprop [--lr-toast-width=var(--lr-size-28rem)] - Inline size of the stack, capped by the
 *   usable logical safe-area rectangle.
 * @cssprop [--lr-toast-accent-width=var(--lr-size-4px)] - Width of a slotted item's accent bar.
 *   Read by `<lr-toast-item>`'s own stylesheet, so set it on the item.
 * @cssprop [--lr-toast-accent-color=var(--lr-color-border)] - Accent bar / icon color of a slotted
 *   item. Its private default follows `variant`; an inherited or direct public value wins.
 * @cssprop [--lr-toast-icon-color=var(--lr-color-text-quiet)] - Icon-only color of a slotted
 *   item, ahead of `--lr-toast-accent-color`. Its private default follows `variant` (quiet text
 *   for `neutral`, the loud fill otherwise); an inherited or direct public value wins.
 * @cssprop [--lr-toast-padding=var(--lr-space-m)] - Padding of a slotted item. Its private default
 *   follows `size`; an inherited or direct public value wins.
 * @cssprop [--lr-toast-font-size=var(--lr-font-size-m)] - Font size of a slotted item. Its private
 *   default follows `size`; an inherited or direct public value wins.
 * @cssprop [--lr-toast-show-duration=var(--lr-transition-base, 180ms ease-out)] - Show transition
 *   of a slotted item. Read by `<lr-toast-item>`, so set it on the item.
 * @cssprop [--lr-toast-hide-duration=var(--lr-transition-base, 180ms ease-out)] - Hide transition
 *   of a slotted item. Read by `<lr-toast-item>`, so set it on the item.
 * @cssstate visible - Present while the region contains at least one toast item.
 * @status stable
 * @since 4.0.0
 */
export class LyraToast extends LyraElement<LyraToastEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    toastOverflow: LYRA_DEFAULT_toastOverflow,
    toastRegion: LYRA_DEFAULT_toastRegion,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Where the stack anchors on screen. An unrecognized value anchors like `top-end`. */
  @property({ reflect: true, converter: TOAST_PLACEMENT })
  placement: LyraToastPlacement = 'top-end';

  private readonly toastInternals = attachInternalsSafely(this);
  private readonly managedEntries = new Set<ToastRegionEntry>();
  private readonly activeEntries: ToastRegionEntry[] = [];
  private readonly queuedEntries: ToastRegionEntry[] = [];
  private readonly admissionsInProgress = new Set<ToastRegionEntry>();
  private connectionGeneration = 0;
  private readonly overflowSink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private pendingOverflowCount = 0;
  private overflowNotificationScheduled = false;
  private readonly overflowFrame = new OwnedFrame(this);
  private readonly overflowTimeout = new OwnedTimeout(this);
  private hostBlockSize = -1;
  private stackBlockSize = -1;
  // A scroll container clips even a single item's shadow. Keep overflow visible until the stack
  // reaches the region's block limit, reading sizes directly from ResizeObserver entries so
  // fitting mounts avoid synchronous layout reads and attribute writes.
  private readonly stackSize = new OwnedResizeObserver(this, (entries) => {
    const stack = this.stack;
    if (!stack) return;
    for (const entry of entries) {
      if (entry.target === this) {
        this.hostBlockSize = entryBlockSize(entry, 'contentBoxSize');
      } else if (entry.target === stack) {
        this.stackBlockSize = entryBlockSize(entry, 'borderBoxSize');
      }
    }
    if (this.hostBlockSize < 0 || this.stackBlockSize < 0) return;
    const overflows = Math.round(this.stackBlockSize) >= Math.round(this.hostBlockSize);
    if (stack.hasAttribute('data-overflows') !== overflows) {
      stack.toggleAttribute('data-overflows', overflows);
    }
  });
  /** Whether the stack holds toast items, so it exposes its labelled region landmark. */
  @state() private holdsToasts = false;

  /** Live stack element, or `null` before the render root is populated. */
  get stack(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part="stack"]') ?? null;
  }

  private syncVisibleState = (): void => {
    const hasToast =
      this.isConnected &&
      Array.from(this.children).some((child) => isToastRegionEntry(child));
    setCustomState(this.toastInternals, 'visible', hasToast);
    this.holdsToasts = hasToast;
  };

  constructor() {
    super();
    new HostChildrenObserver(this, {
      onChange: () => this.reconcileEntries(),
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.stackSize.resume();
    this.connectionGeneration += 1;
    this.reconcileEntries();
    this.syncVisibleState();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.stackSize.observe(this, { box: 'content-box' });
    if (this.stack) this.stackSize.observe(this.stack, { box: 'border-box' });
  }

  override disconnectedCallback(): void {
    const connectionGeneration = ++this.connectionGeneration;
    this.stackSize.disconnect();
    this.hostBlockSize = -1;
    this.stackBlockSize = -1;
    this.stack?.removeAttribute('data-overflows');
    this.overflowFrame.cancel();
    this.overflowTimeout.cancel();
    this.pendingOverflowCount = 0;
    this.overflowNotificationScheduled = false;
    setCustomState(this.toastInternals, 'visible', false);
    this.holdsToasts = false;
    const releaseAfterLastingDisconnect = (): void => {
      if (
        connectionGeneration !== this.connectionGeneration ||
        this.isConnected
      )
        return;
      for (const entry of [...this.managedEntries]) {
        this.forgetEntry(entry);
        entry[TOAST_REGION_EVICT](this.regionController, 'rejected');
        // An entry can already have relinquished stale protocol ownership while still physically
        // parented here. A disconnected region must never retain and later resurrect that work.
        if (entry.parentElement === this) entry.remove();
      }
      this.activeEntries.length = 0;
      this.queuedEntries.length = 0;
      this.managedEntries.clear();
      this.admissionsInProgress.clear();
    };
    const view = this.ownerDocument.defaultView;
    if (view) view.queueMicrotask(releaseAfterLastingDisconnect);
    else queueMicrotask(releaseAfterLastingDisconnect);
    super.disconnectedCallback();
  }

  private get regionController(): ToastRegionController {
    // The symbol protocol is deliberately structural and runtime-only. Keeping the cast here
    // prevents its private coordination types from becoming accidental root-package API.
    return this as unknown as ToastRegionController;
  }

  /** @internal */
  [TOAST_REGION_ENQUEUE](entry: HTMLElement): void {
    if (!isToastRegionEntry(entry)) return;
    this.pruneAbsentEntries();
    this.promoteQueuedEntries();
    if (entry.parentElement !== this) {
      this.admissionsInProgress.add(entry);
      try {
        this.appendChild(entry);
      } finally {
        this.admissionsInProgress.delete(entry);
      }
    } else if (this.admissionsInProgress.has(entry)) {
      // appendChild() synchronously invokes the entry's connectedCallback. Let the outer admission
      // finish after that callback returns instead of recursively admitting the same node twice.
      return;
    }
    if (entry.parentElement !== this) return;
    if (!this.managedEntries.has(entry)) this.admitEntry(entry);
    else this.reassertEntry(entry);
    this.syncVisibleState();
  }

  /** @internal */
  [TOAST_REGION_REJECT](entry: HTMLElement): void {
    if (!isToastRegionEntry(entry)) return;
    if (!this.managedEntries.has(entry)) return;
    this.forgetEntry(entry);
    entry[TOAST_REGION_EVICT](this.regionController, 'rejected');
    this.promoteQueuedEntries();
    this.syncVisibleState();
  }

  private admitEntry(entry: ToastRegionEntry): void {
    if (entry.parentElement !== this) return;
    this.managedEntries.add(entry);
    if (this.activeEntries.length < MAX_VISIBLE_TOASTS) {
      this.activeEntries.push(entry);
      entry[TOAST_REGION_SET_ACTIVE](this.regionController, true);
      return;
    }

    if (this.queuedEntries.length >= MAX_QUEUED_TOASTS) {
      const evicted = this.queuedEntries.shift();
      if (evicted) {
        this.managedEntries.delete(evicted);
        evicted[TOAST_REGION_EVICT](this.regionController, 'overflow');
        this.recordOverflow();
      }
    }
    this.queuedEntries.push(entry);
    entry[TOAST_REGION_SET_ACTIVE](this.regionController, false);
  }

  private reassertEntry(entry: ToastRegionEntry): void {
    if (entry.parentElement !== this) return;
    if (this.activeEntries.includes(entry)) {
      entry[TOAST_REGION_SET_ACTIVE](this.regionController, true);
      return;
    }
    if (this.queuedEntries.includes(entry)) {
      entry[TOAST_REGION_SET_ACTIVE](this.regionController, false);
      return;
    }
    // Repair an internally inconsistent membership atomically instead of keeping a managed entry
    // that occupies neither capacity bucket.
    this.managedEntries.delete(entry);
    this.admitEntry(entry);
  }

  private pruneAbsentEntries(): void {
    for (const entry of [...this.managedEntries]) {
      if (entry.parentElement !== this) this.forgetEntry(entry);
    }
  }

  private forgetEntry(entry: ToastRegionEntry): void {
    this.managedEntries.delete(entry);
    const activeIndex = this.activeEntries.indexOf(entry);
    if (activeIndex >= 0) this.activeEntries.splice(activeIndex, 1);
    const queuedIndex = this.queuedEntries.indexOf(entry);
    if (queuedIndex >= 0) this.queuedEntries.splice(queuedIndex, 1);
  }

  private promoteQueuedEntries(): void {
    while (
      this.activeEntries.length < MAX_VISIBLE_TOASTS &&
      this.queuedEntries.length > 0
    ) {
      const entry = this.queuedEntries.shift();
      if (
        !entry ||
        !this.managedEntries.has(entry) ||
        entry.parentElement !== this
      )
        continue;
      this.activeEntries.push(entry);
      entry[TOAST_REGION_SET_ACTIVE](this.regionController, true);
    }
  }

  private reconcileEntries = (): void => {
    const children = Array.from(this.children);
    this.pruneAbsentEntries();
    this.promoteQueuedEntries();
    for (const child of children) {
      if (!isToastRegionEntry(child)) {
        // An item not yet upgraded admits itself once its tag is defined.
        if (child.localName === tag('toast-item') && ownRegistry(child)?.get(child.localName))
          child.remove();
        continue;
      }
      if (!this.managedEntries.has(child)) this.admitEntry(child);
      else this.reassertEntry(child);
    }
    this.promoteQueuedEntries();
    this.syncVisibleState();
  };

  private recordOverflow(): void {
    this.pendingOverflowCount += 1;
    if (this.overflowNotificationScheduled) return;
    this.overflowNotificationScheduled = true;
    const notify = (): void => {
      this.overflowNotificationScheduled = false;
      const count = this.pendingOverflowCount;
      this.pendingOverflowCount = 0;
      if (count <= 0) return;
      this.emit('lr-toast-overflow', { count });
      if (this.isConnected) {
        this.overflowSink.announcePolite(
          this.localize('toastOverflow', undefined, { count: this.formatLocaleNumber(count) })
        );
      }
    };
    // admitEntry() only ever calls this synchronously, so a same-task burst evicting several
    // queued entries reaches here before the browser's next rendering update. announce()'s
    // isAccessibilityVisible() check ends in a native checkVisibility() call, and at least one
    // engine answers that from the last-painted frame rather than forcing a fresh paint the way
    // getComputedStyle()/offsetWidth force a fresh layout -- so queued on a bare microtask (which
    // runs before that update), it can read this task's just-appended toast items as not yet
    // rendered and silently, permanently drop the coalesced announcement (nothing here retries a
    // skipped announce).
    //
    // A single requestAnimationFrame is not enough to guarantee that: per the HTML spec's "update
    // the rendering" steps, queued rAF callbacks run BEFORE that same opportunity's style/layout/
    // paint pass, not after it -- so a bare single rAF can still observe pre-paint state on an
    // engine whose checkVisibility() doesn't force its own synchronous flush. Nesting a second
    // rAF inside the first is the standard "wait for an actual paint" idiom: the outer callback runs at
    // the next opportunity, and by the time ITS rendering update has completed and the following
    // opportunity's rAF queue is serviced, this task's DOM mutations have gone through one real
    // paint.
    //
    // Both frames and the timeout belong to this connection: a disconnect cancels them, so a flush
    // scheduled before a reconnect can never consume a later burst's count ahead of its own paint.
    const view = this.ownerDocument.defaultView;
    if (view && !this.ownerDocument.hidden && typeof view.requestAnimationFrame === 'function') {
      this.overflowFrame.schedule(() => this.overflowFrame.schedule(notify));
    } else if (view) {
      this.overflowTimeout.schedule(0, notify);
    } else {
      const generation = this.connectionGeneration;
      queueMicrotask(() => {
        if (generation === this.connectionGeneration) notify();
      });
    }
  }

  /** Create and append a toast item programmatically. The object form shares the canonical
   * `LyraToastOptions` contract with `toast()`; a message string plus options is also accepted. A
   * detached region rejects immediately rather than returning an update promise that cannot run. */
  create(options: LyraToastOptions): Promise<LyraToastItem>;
  /** Creates and appends a toast item from a message string and optional per-toast options. */
  create(message: string, options?: LyraToastCreateOptions): Promise<LyraToastItem>;
  /** Creates and appends a toast item, accepting an options object or a message string with options. Rejects when the region is not connected. */
  async create(
    messageOrOptions: string | LyraToastOptions,
    legacyOptions: LyraToastCreateOptions = {}
  ): Promise<LyraToastItem> {
    if (!this.isConnected)
      throw new TypeError('A toast region must be connected before create().');
    const options: LyraToastOptions =
      typeof messageOrOptions === 'string'
        ? { ...legacyOptions, message: messageOrOptions }
        : messageOrOptions;
    if (options.ownerDocument && options.ownerDocument !== this.ownerDocument) {
      throw new TypeError(
        'Toast ownerDocument must match the region owner document.'
      );
    }
    if (
      options.placement &&
      TOAST_PLACEMENT.normalize(options.placement) !== TOAST_PLACEMENT.normalize(this.placement)
    ) {
      throw new TypeError('Toast placement must match the region placement.');
    }
    const itemTag = tag('toast-item');
    if (!ownRegistry(this)?.get(itemTag)) {
      throw new TypeError(
        `${itemTag} is not registered in the toast owner document.`
      );
    }
    const item = createElementFor(this, itemTag) as LyraToastItem;
    if (typeof item.hide !== 'function' || !('updateComplete' in item)) {
      throw new TypeError(
        `${itemTag} does not expose the Lyra toast-item contract.`
      );
    }
    // Only assign what the caller actually specified -- a freshly-created
    // <lr-toast-item> already carries its own property defaults, so
    // falling back to a literal here (e.g. `?? 5000`) would duplicate those
    // defaults in a second place that has no way of staying in sync if the
    // property declaration in toast-item.class.ts ever changes.
    if (options.variant !== undefined) item.variant = options.variant;
    if (options.duration !== undefined) item.duration = options.duration;
    if (options.size !== undefined) item.size = options.size;
    if (options.withIcon !== undefined) item.withIcon = options.withIcon;
    item.textContent = options.message;
    if (options.icon !== undefined) {
      item.withIcon = true;
      const iconHost = this.ownerDocument.createElement('span');
      iconHost.slot = 'icon';
      iconHost.setAttribute('aria-hidden', 'true');
      const content =
        typeof options.icon === 'function'
          ? options.icon(this.ownerDocument)
          : options.icon;
      if (typeof content === 'string') {
        iconHost.textContent = content;
      } else if (
        content &&
        typeof content === 'object' &&
        'nodeType' in content
      ) {
        const node = content as Node;
        iconHost.append(
          node.ownerDocument === this.ownerDocument
            ? node
            : this.ownerDocument.importNode(node, true)
        );
      } else {
        render(content, iconHost);
      }
      item.append(iconHost);
    }
    if (options.action) {
      // Read once: the listener retains only the callback, not the whole options bag, and a later
      // caller mutation of `options.action` cannot retarget an already-shown toast.
      const { label, onClick } = options.action;
      const action = this.ownerDocument.createElement('button');
      action.type = 'button';
      action.textContent = label;
      action.addEventListener('click', () => onClick(item));
      item.append(action);
    }
    if (!isToastRegionEntry(item)) {
      throw new TypeError(
        `${itemTag} does not expose the bounded toast-region protocol.`
      );
    }
    // The icon factory is caller code: it can have removed the region.
    if (!this.isConnected)
      throw new TypeError('A toast region must be connected before create().');
    this[TOAST_REGION_ENQUEUE](item);
    this.syncVisibleState();
    await item.updateComplete;
    return item;
  }

  override render(): TemplateResult {
    // Toast items announce their normalized messages through the shared
    // light-DOM sinks. Keeping a live role on this visible stack would pull
    // its controls back into an atomic announcement subtree. A plain labelled
    // region (never live) still gives visible toasts a landmark to live in.
    const label = this.holdsToasts
      ? hostAriaLabel(this) ?? this.localize('toastRegion')
      : null;
    return html`<div
      part="stack"
      role=${label === null ? nothing : 'region'}
      aria-label=${label === null ? nothing : label}
    >
      <slot @slotchange=${this.syncVisibleState}></slot>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-toast': LyraToast;
  }
}
