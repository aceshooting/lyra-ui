import { tag } from './prefix.js';
import { attributeOf, hasDefaultSlotElementChild } from './safe-dom-read.js';
import { isSlotElement } from './slot-content.js';

/**
 * Whether `element` paints nothing while staying in the accessibility tree (or is hidden
 * outright), so it must not count as visible label content.
 *
 * Three shapes, in cost order. `<lr-visually-hidden>` is recognised by tag, since its own `:host`
 * rules are `!important` and cannot be overridden into visibility. `hidden`/`display: none`/
 * `visibility: hidden` are hidden outright. The third is the standard clip-path algorithm every
 * `.sr-only` copy in this library (and `styles/utilities.css`) uses: an absolutely positioned
 * hairline box clipped with `inset(50%)`. Computed style is read rather than class names, so a
 * consumer's own utility class -- whatever it is called -- is recognised too.
 *
 * Returns `false` with no window (SSR): nothing is painted there, so the client's first update is
 * the authority and guessing would make the server and client disagree.
 */
function isVisuallyHidden(element: Element, readStyles: boolean): boolean {
  if (element.localName === tag('visually-hidden') || element.hasAttribute?.('hidden')) return true;
  if (!readStyles) return false;
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  const style = view.getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') return true;
  return style.position === 'absolute' && style.clipPath.startsWith('inset(50%');
}

/**
 * Whether the host's default slot carries exactly one visible element and no text, i.e. an
 * icon-only label. Visually hidden siblings (an `.sr-only` name) do not count as content. A slot that
 * a wrapper forwards counts as what it shows, its fallback included.
 * Reads light DOM defensively so server-only adapters without `children` answer `false`.
 * Pass `readStyles = false` when sampling before the shadow `<slot>` exists so unslotted
 * light-DOM children do not force empty computed-style reads.
 */
export function hasIconOnlyDefaultContent(host: Element, readStyles = true): boolean {
  const { childNodes, children } = host as unknown as { childNodes?: ArrayLike<Node>; children?: ArrayLike<Node> };
  const raw = childNodes ?? children;
  if (!raw || raw.length === 0) return false;
  const candidates: Element[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const node = raw[index]!;
    if (node.nodeType === 3) {
      if ((node.textContent ?? '').trim() !== '') return false;
      continue;
    }
    if (node.nodeType !== 1 || attributeOf(node, 'slot')) continue;
    if (isSlotElement(node)) {
      const assigned = node.assignedNodes({ flatten: true });
      for (let slotIndex = 0; slotIndex < assigned.length; slotIndex += 1) {
        const entry = assigned[slotIndex]!;
        if (entry.nodeType === 3) {
          if ((entry.textContent ?? '').trim() !== '') return false;
        } else if (entry.nodeType === 1) {
          candidates.push(entry as Element);
        }
      }
      continue;
    }
    candidates.push(node as Element);
  }
  if (candidates.length === 0) return false;
  if (candidates.length === 1) {
    const only = candidates[0]!;
    if ((only.textContent ?? '').trim() !== '') return false;
    return !isVisuallyHidden(only, readStyles);
  }
  // A visually hidden label names the action for assistive technology and paints nothing, so
  // counting it as content made an icon+`.sr-only` control render as a wide labelled one with a
  // blank second column. It is invisible content; the icon-only treatment applies.
  let visible: Element | undefined;
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index]!;
    if (isVisuallyHidden(candidate, readStyles)) continue;
    if (visible !== undefined) return false;
    visible = candidate;
  }
  return visible !== undefined && (visible.textContent ?? '').trim() === '';
}

interface SharedResizePool {
  readonly observer: ResizeObserver;
  readonly callbacks: WeakMap<Element, Set<() => void>>;
}

/** One shared ResizeObserver per ResizeObserver constructor (one per Window in production, while
 *  honoring per-test window.ResizeObserver stubs). */
const sharedResizePools = new WeakMap<typeof ResizeObserver, SharedResizePool>();

function acquireSharedResizePool(Ctor: typeof ResizeObserver): SharedResizePool {
  let pool = sharedResizePools.get(Ctor);
  if (!pool) {
    const callbacks = new WeakMap<Element, Set<() => void>>();
    const observer = new Ctor((entries) => {
      const fired = new Set<() => void>();
      for (let index = 0; index < entries.length; index += 1) {
        const listeners = callbacks.get(entries[index]!.target);
        if (!listeners) continue;
        for (const listener of listeners) fired.add(listener);
      }
      for (const listener of fired) listener();
    });
    pool = { observer, callbacks };
    sharedResizePools.set(Ctor, pool);
  }
  return pool;
}

/**
 * Watches a host's default-slot label wrapper so a CSS-only rule (a container/media query hiding
 * or revealing a slotted label, with no DOM mutation and therefore no `slotchange`) still
 * re-evaluates the icon-only state. A resize of the wrapper is the mechanism-agnostic signal a
 * vanishing/returning label produces.
 *
 * Watch the label wrapper, never the host or the control base: once icon-only, the base (and the
 * content-sized host) gets a definite size that no longer depends on the label, so watching those
 * would report the resize on the way in and never again on the way out. The wrapper's own box is
 * never touched by the icon-only treatment, so it tracks the label in both directions.
 *
 * The recompute is deferred to an animation frame, past the observer delivery: a microtask still
 * resolves inside the same delivery, so committing there trips Chromium's "ResizeObserver loop
 * completed with undelivered notifications" once the flip changes the control's own geometry.
 * `onChange` receives the freshly computed value and is called only when it differs from
 * `current()`.
 *
 * `arm()` is idempotent and follows a replaced label (call from every `updated()` and from a
 * reconnect); it skips ResizeObserver registration while the host has zero default-slot element
 * children (re-arming automatically on `slotchange`) and shares one ResizeObserver per Window.
 * `disarm()` on disconnect.
 */
export class IconOnlyLabelObserver {
  private pool?: SharedResizePool;
  private watched?: Element;
  private watchedCallback?: () => void;
  private slotTarget?: Element;
  private raf?: number;
  private rafOwner?: Window;

  private readonly onSlotChange = (): void => {
    if (this.host.isConnected && hasDefaultSlotElementChild(this.host)) this.arm();
  };

  constructor(
    private readonly host: HTMLElement,
    private readonly label: () => Element | null | undefined,
    private readonly current: () => boolean,
    private readonly onChange: (next: boolean) => void
  ) {}

  arm(): void {
    if (!this.host.isConnected) return;
    const label = this.label();
    if (!label) return;
    if (!hasDefaultSlotElementChild(this.host)) {
      this.unobserveWatched();
      if (this.slotTarget !== label) {
        this.slotTarget?.removeEventListener('slotchange', this.onSlotChange);
        this.slotTarget = label;
        label.addEventListener('slotchange', this.onSlotChange);
      }
      return;
    }
    if (this.slotTarget) {
      this.slotTarget.removeEventListener('slotchange', this.onSlotChange);
      this.slotTarget = undefined;
    }
    const view = this.host.ownerDocument.defaultView;
    const Ctor = view?.ResizeObserver;
    if (!view || !Ctor) return;
    const pool = acquireSharedResizePool(Ctor);
    if (this.watched === label && this.pool === pool) return;
    this.unobserveWatched();
    const onResize = (): void => {
      if (!this.host.isConnected || this.host.ownerDocument.defaultView !== view) return;
      this.cancelFrame();
      this.rafOwner = view;
      this.raf = view.requestAnimationFrame(() => {
        this.raf = undefined;
        this.rafOwner = undefined;
        if (!this.host.isConnected || this.host.ownerDocument.defaultView !== view) return;
        const next = hasIconOnlyDefaultContent(this.host);
        if (next !== this.current()) this.onChange(next);
      });
    };
    let listeners = pool.callbacks.get(label);
    if (!listeners) {
      listeners = new Set();
      pool.callbacks.set(label, listeners);
    }
    const needsObserve = listeners.size === 0;
    listeners.add(onResize);
    this.pool = pool;
    this.watched = label;
    this.watchedCallback = onResize;
    if (needsObserve) pool.observer.observe(label);
  }

  disarm(): void {
    this.unobserveWatched();
    if (this.slotTarget) {
      this.slotTarget.removeEventListener('slotchange', this.onSlotChange);
      this.slotTarget = undefined;
    }
    this.cancelFrame();
  }

  private unobserveWatched(): void {
    if (!this.pool || !this.watched || !this.watchedCallback) return;
    const listeners = this.pool.callbacks.get(this.watched);
    if (listeners) {
      listeners.delete(this.watchedCallback);
      if (listeners.size === 0) {
        this.pool.callbacks.delete(this.watched);
        this.pool.observer.unobserve(this.watched);
      }
    }
    this.pool = undefined;
    this.watched = undefined;
    this.watchedCallback = undefined;
  }

  private cancelFrame(): void {
    if (this.raf !== undefined) this.rafOwner?.cancelAnimationFrame(this.raf);
    this.raf = undefined;
    this.rafOwner = undefined;
  }
}
