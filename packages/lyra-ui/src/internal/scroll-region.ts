import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { normalizeLabel } from './accessible-name.js';
import { flattenedParentElement } from './composed-tree.js';
import { isHtmlElement, isShadowRoot } from './dom-guards.js';
import { OwnedFrame } from './owned-timer.js';

const OVERFLOW_TOLERANCE_PX = 1;

const isScrollableOverflow = (value?: string): boolean => value === 'auto' || value === 'scroll';

interface ScrollRegionInternalControls {
  updateMetadata: (name: string | undefined, role: boolean) => void;
}

/** Internal handle hooks for in-place metadata updates. */
const regionControls = new WeakMap<ScrollRegionHandle, ScrollRegionInternalControls>();

function overflowStyleSignature(el: HTMLElement): string {
  const root = el.getRootNode();
  let hostKey = '';
  if (isShadowRoot(root)) {
    const attrs = root.host.attributes;
    for (let index = 0; index < attrs.length; index += 1) {
      const attr = attrs[index]!;
      hostKey += `\u001f${attr.name}=${attr.value}`;
    }
  }
  return `${el.getAttribute('style') ?? ''}\u001e${el.getAttribute('class') ?? ''}${hostKey}`;
}

/** Disposer returned by `makeScrollRegionFocusable()`; `refresh()` re-reads the content to observe
 *  and re-measures, for a host whose render replaced the body's children. */
export type ScrollRegionHandle = (() => void) & { refresh(): void };

/**
 * Makes a capped-height scroll body keyboard-scrollable only while it actually overflows: it gets
 * `tabindex="0"`, `role="region"` and an `aria-label` (when `name` is non-blank) while content
 * overflows, and none of them otherwise, so a short body adds no tab stop. Re-measures on resize
 * of the element, its children and the elements assigned to any child `<slot>` (re-read on
 * `slotchange`), so slotted content that grows inside a fixed-size body is seen too. Returns a
 * disposer that disconnects the observer and removes what was added. A pre-existing author
 * `tabindex`/`role`/`aria-label` is never overwritten. When the body stops overflowing while it
 * holds focus, its tab stop drops to `tabindex="-1"` so focus is not lost, and is removed once
 * focus leaves it (unless it overflows again). `role: false` keeps the element's own role (a landmark
 * such as `<aside>`). Call it only while `el`
 * is connected: Lit also runs `updated()` on a detached host, so a host syncing from there checks
 * `isConnected` and re-syncs on reconnect (`ScrollRegionController` does both).
 */
export function makeScrollRegionFocusable(
  el: HTMLElement,
  name: string | undefined,
  options: { role?: boolean } = {},
): ScrollRegionHandle {
  let withRole = options.role !== false;
  let label = normalizeLabel(name);
  let active = false;
  let cachedDoc: Document | undefined;
  let cachedSignature: string | undefined;
  let cachedScrollableX = false;
  let cachedScrollableY = false;
  // The value last written per attribute. An attribute whose value no longer matches was
  // rewritten by its author since, so it is theirs: never overwritten or removed again.
  const added = new Map<string, string>();
  const owns = (attribute: string): boolean => {
    const written = added.get(attribute);
    if (written === undefined) return false;
    if (el.getAttribute(attribute) === written) return true;
    added.delete(attribute);
    return false;
  };
  const write = (attribute: string, value: string): void => {
    el.setAttribute(attribute, value);
    added.set(attribute, value);
  };
  const add = (attribute: string, value: string): void => {
    if (!owns(attribute) && el.hasAttribute(attribute)) return;
    write(attribute, value);
  };
  const removeOwned = (attribute: string): void => {
    if (!owns(attribute)) return;
    el.removeAttribute(attribute);
    added.delete(attribute);
  };
  const overflows = (): boolean => {
    const overflowY = el.scrollHeight - el.clientHeight > OVERFLOW_TOLERANCE_PX;
    const overflowX = el.scrollWidth - el.clientWidth > OVERFLOW_TOLERANCE_PX;
    if (!overflowY && !overflowX) return false;
    const doc = el.ownerDocument;
    const signature = overflowStyleSignature(el);
    if (cachedDoc !== doc || cachedSignature !== signature) {
      const style = doc.defaultView?.getComputedStyle(el);
      if (!style) return false;
      cachedDoc = doc;
      cachedSignature = signature;
      cachedScrollableY = isScrollableOverflow(style.overflowY);
      cachedScrollableX = isScrollableOverflow(style.overflowX);
    }
    return (overflowY && cachedScrollableY) || (overflowX && cachedScrollableX);
  };
  let disposed = false;
  // A stop kept only for the focused body is re-checked once focus leaves it.
  const onFocusOut = (): void => {
    queueMicrotask(() => {
      if (!disposed) sync();
    });
  };
  const clear = (keepFocus: boolean): void => {
    active = false;
    for (const attribute of [...added.keys()]) {
      if (!owns(attribute)) continue;
      if (keepFocus && attribute === 'tabindex' && el.matches(':focus')) {
        write(attribute, '-1');
        el.addEventListener('focusout', onFocusOut, { once: true });
      } else {
        el.removeAttribute(attribute);
        added.delete(attribute);
      }
    }
  };
  const sync = (): void => {
    if (overflows()) {
      active = true;
      add('tabindex', '0');
      if (withRole) add('role', 'region');
      if (label) add('aria-label', label);
    } else clear(true);
  };
  const updateMetadata = (nextName: string | undefined, nextRole: boolean): void => {
    withRole = nextRole;
    label = normalizeLabel(nextName);
    if (!active) return;
    if (withRole) add('role', 'region');
    else removeOwned('role');
    if (label) add('aria-label', label);
    else removeOwned('aria-label');
  };
  const Observer = el.ownerDocument.defaultView?.ResizeObserver;
  let observer: ResizeObserver | undefined;
  let observed = new Set<Element>();
  let lastChildren: Element[] = [];
  let hasSlotChild = false;
  const childrenUnchanged = (): boolean => {
    const children = el.children;
    if (children.length !== lastChildren.length) return false;
    for (let index = 0; index < children.length; index += 1) {
      if (children[index] !== lastChildren[index]) return false;
    }
    return true;
  };
  const observeContent = (forceSlots = false): void => {
    if (!observer) return;
    const children = el.children;
    const count = children.length;
    if (!forceSlots && !hasSlotChild && observed.size > 0 && childrenUnchanged()) return;
    const next = new Set<Element>([el]);
    const nextChildren = new Array<Element>(count);
    let foundSlot = false;
    for (let index = 0; index < count; index += 1) {
      const child = children[index]!;
      nextChildren[index] = child;
      next.add(child);
      // Structural, not `instanceof`: a body adopted into an iframe holds that realm's slots.
      if (child.localName === 'slot' && isHtmlElement(child)) {
        foundSlot = true;
        for (const a of (child as HTMLSlotElement).assignedElements({ flatten: true })) next.add(a);
      }
    }
    lastChildren = nextChildren;
    hasSlotChild = foundSlot;
    for (const target of observed) if (!next.has(target)) observer.unobserve(target);
    for (const target of next) if (!observed.has(target)) observer.observe(target);
    observed = next;
  };
  const refresh = (): void => {
    observeContent();
    sync();
  };
  const onSlotChange = (): void => {
    observeContent(true);
    sync();
  };
  if (Observer) {
    const own = new Observer(() => {
      if (observer === own) sync();
    });
    observer = own;
  }
  el.addEventListener('slotchange', onSlotChange);
  refresh();
  const handle: ScrollRegionHandle = Object.assign(() => {
    disposed = true;
    el.removeEventListener('focusout', onFocusOut);
    el.removeEventListener('slotchange', onSlotChange);
    observer?.disconnect();
    observer = undefined;
    observed.clear();
    lastChildren = [];
    clear(false);
  }, { refresh });
  regionControls.set(handle, { updateMetadata });
  return handle;
}

/** One body a `ScrollRegionController` keeps keyboard-scrollable; `name` becomes its region label. */
export interface ScrollRegionTarget {
  el: HTMLElement;
  name?: string | undefined;
  /** `false` keeps the element's own role instead of adding `role="region"`. */
  role?: boolean;
}

/**
 * Lit wiring for `makeScrollRegionFocusable()`: re-resolves the bodies after every host update
 * (re-creating a region whose element or name changed and refreshing the rest), releases them all
 * on disconnect and re-attaches on reconnect. Nothing is attached while the host is detached.
 */
export class ScrollRegionController implements ReactiveController {
  private readonly regions = new Map<HTMLElement, { name: string | undefined; role: boolean; handle: ScrollRegionHandle }>();
  private readonly syncFrame: OwnedFrame;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement & { readonly hasUpdated: boolean },
    private readonly resolve: () => readonly (ScrollRegionTarget | null | undefined)[],
  ) {
    this.syncFrame = new OwnedFrame(host);
    host.addController(this);
  }

  hostConnected(): void {
    if (this.host.hasUpdated) this.sync();
  }

  hostUpdated(): void {
    if (!this.host.isConnected) {
      this.release();
      return;
    }
    // Apply name/role updates and drop removed regions without layout reads; only schedule an
    // animation frame when at least one live target needs geometry measurement.
    if (this.syncMetadataWithoutLayout()) this.scheduleSync();
    else this.syncFrame.cancel();
  }

  hostDisconnected(): void {
    this.release();
  }

  private scheduleSync(): void {
    if (this.syncFrame.pending) return;
    const view = this.host.ownerDocument.defaultView;
    if (!view || typeof view.requestAnimationFrame !== 'function') {
      this.sync();
      return;
    }
    this.syncFrame.schedule(() => this.sync());
  }

  private syncMetadataWithoutLayout(): boolean {
    const targets = this.resolve();
    if (this.regions.size === 0) {
      for (const target of targets) {
        if (target) return true;
      }
      return false;
    }
    const live = new Set<HTMLElement>();
    for (const target of targets) {
      if (!target) continue;
      const { el, name } = target;
      const role = target.role !== false;
      live.add(el);
      const existing = this.regions.get(el);
      if (!existing) continue;
      const controls = regionControls.get(existing.handle);
      if (existing.name !== name || existing.role !== role) {
        existing.name = name;
        existing.role = role;
        controls?.updateMetadata(name, role);
      }
    }
    for (const [el, region] of this.regions) {
      if (live.has(el)) continue;
      region.handle();
      this.regions.delete(el);
    }
    return live.size > 0;
  }

  /** Re-resolves and re-measures now; for a body whose content changed outside a host update. */
  sync(): void {
    this.syncFrame.cancel();
    if (!this.host.isConnected) {
      this.release();
      return;
    }
    const live = new Set<HTMLElement>();
    for (const target of this.resolve()) {
      if (!target) continue;
      const { el, name } = target;
      const role = target.role !== false;
      live.add(el);
      const existing = this.regions.get(el);
      if (existing) {
        if (existing.name !== name || existing.role !== role) {
          existing.name = name;
          existing.role = role;
          regionControls.get(existing.handle)?.updateMetadata(name, role);
        }
        existing.handle.refresh();
        continue;
      }
      this.regions.set(el, { name, role, handle: makeScrollRegionFocusable(el, name, { role }) });
    }
    for (const [el, region] of this.regions) {
      if (live.has(el)) continue;
      region.handle();
      this.regions.delete(el);
    }
  }

  /** The bodies currently tracked (as of the last sync), in resolve order. */
  elements(): HTMLElement[] {
    if (this.syncFrame.pending) this.sync();
    return [...this.regions.keys()];
  }

  private release(): void {
    this.syncFrame.cancel();
    for (const region of this.regions.values()) region.handle();
    this.regions.clear();
  }
}

/** Registers a `ScrollRegionController` on `host`; call it from the constructor. */
export function trackScrollRegions(
  host: ConstructorParameters<typeof ScrollRegionController>[0],
  resolve: () => readonly (ScrollRegionTarget | null | undefined)[],
): ScrollRegionController {
  return new ScrollRegionController(host, resolve);
}

function scrollParent(el: Element): HTMLElement | null {
  const view = el.ownerDocument.defaultView;
  // The flattened tree: slotted content scrolls inside the shadow container wrapping its slot.
  let node: Element | null = flattenedParentElement(el);
  while (node) {
    if (node === el.ownerDocument.documentElement || node === el.ownerDocument.body) return null;
    const style = view?.getComputedStyle(node);
    if (isHtmlElement(node) && style &&
        ((isScrollableOverflow(style.overflowY) && node.scrollHeight - node.clientHeight > OVERFLOW_TOLERANCE_PX) ||
         (isScrollableOverflow(style.overflowX) && node.scrollWidth - node.clientWidth > OVERFLOW_TOLERANCE_PX))) return node;
    node = flattenedParentElement(node);
  }
  return null;
}

/**
 * Scrolls `el` into view inside its nearest scrolling ancestor only (composed, so it crosses
 * shadow roots), never the page or outer scrollers. A no-op when no ancestor scrolls.
 */
export function revealWithinScrollParent(
  el: Element,
  opts: { block?: 'nearest' | 'center'; inline?: 'nearest' } = {},
): void {
  const parent = scrollParent(el);
  if (!parent) return;
  const box = el.getBoundingClientRect();
  const outer = parent.getBoundingClientRect();
  // The scrollport: inside the borders and clear of the scrollbars (on either side under RTL).
  const port = {
    top: outer.top + parent.clientTop,
    left: outer.left + parent.clientLeft,
    bottom: outer.top + parent.clientTop + parent.clientHeight,
    right: outer.left + parent.clientLeft + parent.clientWidth,
  };
  const block = opts.block ?? 'nearest';
  if (block === 'center') {
    parent.scrollTop += box.top - port.top - (parent.clientHeight - box.height) / 2;
  } else if (box.top < port.top) parent.scrollTop -= port.top - box.top;
  else if (box.bottom > port.bottom) parent.scrollTop += box.bottom - port.bottom;
  if (box.left < port.left) parent.scrollLeft -= port.left - box.left;
  else if (box.right > port.right) parent.scrollLeft += box.right - port.right;
}
