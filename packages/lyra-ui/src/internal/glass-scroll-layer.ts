import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { subscribeInheritedAttributes } from './inherited-attribute-hub.js';
import { flattenedParentElement } from './composed-tree.js';
import { requestLayoutPass } from './layout-pass.js';
import { loadWhileNeeded } from './lyra-element-chunk-fallback.js';
import { getRootNodeOf } from './safe-dom-read.js';

// Only a visible surface without glass follows its style scopes, so the first load leaves this out.
let subscribe: typeof subscribeInheritedAttributes | undefined;
const waiting = /* @__PURE__ */ new Set<() => void>();
const loadSubscribe = /* @__PURE__ */ loadWhileNeeded(
  () => import('./inherited-attribute-hub.js'),
  () => waiting.size > 0,
  (hub) => {
    subscribe = hub.subscribeInheritedAttributes;
    // Each on its own: one that throws, in a closed window for example, must not stop the others.
    for (const start of waiting) queueMicrotask(start);
  },
);

/** Keeps a decorative sticky layer aligned with its public scrollport without measuring on scroll. */
export class GlassScrollLayer implements ReactiveController {
  #observer?: ResizeObserver;
  #surface?: HTMLElement;
  #layer?: HTMLElement;
  #scrollAttached = false;
  /** Stops following the style changes that can turn a surface without glass into one with it. */
  #releaseSolid?: () => void;
  /** What the last measurement read, in the terms a resize delivery can be compared with. */
  #measured?: readonly number[];

  readonly #handleScroll = (): void => {
    if (!this.#surface || !this.#layer) return;
    // Native vertical stickiness is stable across directions. Compensating only the horizontal
    // offset also keeps the layer stationary in engines whose RTL sticky inline constraint drifts.
    const offset = `${this.#surface.scrollLeft}px`;
    if (this.#layer.style.getPropertyValue('--_lr-glass-scroll-offset') !== offset) {
      this.#layer.style.setProperty('--_lr-glass-scroll-offset', offset);
    }
  };

  readonly #handleStyleChange = (): void => { this.#scheduleMeasure(); };

  readonly #host: ReactiveControllerHost & HTMLElement;
  readonly #selector: string;
  readonly #isVisible: () => boolean;

  constructor(
    host: ReactiveControllerHost & HTMLElement,
    selector: string,
    isVisible: () => boolean = () => true,
  ) {
    this.#host = host;
    this.#selector = selector;
    this.#isVisible = isVisible;
    host.addController(this);
  }

  hostUpdated(): void {
    const surface = this.#host.shadowRoot?.querySelector<HTMLElement>(this.#selector) ?? undefined;
    if (surface === this.#surface) {
      if (!this.#isVisible() || surface?.hidden) {
        this.#detachActiveTracking();
        return;
      }
      // A solid surface already watches `lr-style-change` and ancestor `data-lr-surface` scopes,
      // so repeated host updates need not schedule another layout pass while it stays solid.
      if (this.#releaseSolid) return;
      this.#scheduleMeasure();
      return;
    }
    this.#detachActiveTracking();
    this.#surface = surface;
    this.#layer = undefined;
    if (!surface || surface.hidden || !this.#isVisible()) return;
    this.#scheduleMeasure();
  }

  hostDisconnected(): void {
    this.#detachActiveTracking();
    this.#surface = undefined;
    this.#layer = undefined;
  }

  hostConnected(): void {
    // Reconnection need not schedule another Lit update.
    if (this.#host.shadowRoot) this.hostUpdated();
  }

  #detachActiveTracking(): void {
    this.#releaseSolid?.();
    this.#observer?.disconnect();
    this.#observer = undefined;
    if (this.#scrollAttached && this.#surface) {
      this.#surface.removeEventListener('scroll', this.#handleScroll);
      this.#scrollAttached = false;
    }
  }

  /** Switching to glass neither renders the host nor resizes the surface. The page style announces it
   *  with an event, a style scope around the host only by its attribute. */
  #followSolid(view: Window & typeof globalThis): void {
    if (this.#releaseSolid) return;
    this.#detachActiveTracking();
    // Capture ancestor/surface attributes before registering listeners so any mutation triggered
    // during listener setup or module loading still forces a follow-up measurement.
    const snapshot = subscribe ? undefined : this.#surfaceScopeState();
    view.addEventListener('lr-style-change', this.#handleStyleChange);
    const releases = [() => view.removeEventListener('lr-style-change', this.#handleStyleChange)];
    const followScopes = (): void => {
      // Styles inherit through a slot, so the tree of each slot around the host counts too.
      const roots = new Set<Node>();
      for (let node: Element | null = this.#host; node; node = flattenedParentElement(node)) {
        roots.add(getRootNodeOf(node));
      }
      for (const root of roots) {
        const release = subscribe!(root, view.MutationObserver, {
          attributes: ['data-lr-surface'],
          changed: () => { this.#scheduleMeasure(); return false; },
        });
        if (release) releases.push(release);
      }
    };
    if (subscribe) followScopes();
    else {
      const start = (): void => {
        if (!waiting.delete(start)) return;
        // Re-measure only if the ancestor chain or its surface/style/class attributes changed while
        // the observer module loaded (`lr-style-change` is already subscribed above).
        const current = this.#surfaceScopeState();
        if (
          !snapshot ||
          current.attrs !== snapshot.attrs ||
          current.nodes.length !== snapshot.nodes.length ||
          current.nodes.some((node, index) => node !== snapshot.nodes[index])
        ) {
          this.#scheduleMeasure();
        }
        followScopes();
      };
      waiting.add(start);
      releases.push(() => waiting.delete(start));
      loadSubscribe();
    }
    this.#releaseSolid = () => {
      this.#releaseSolid = undefined;
      for (const release of releases) release();
    };
  }

  #surfaceScopeState(): { readonly nodes: Element[]; readonly attrs: string } {
    const nodes: Element[] = [];
    let attrs = '';
    const record = (node: Element): void => {
      nodes.push(node);
      attrs += `${node.getAttribute('data-lr-surface') ?? ''}\0${node.getAttribute('style') ?? ''}\0${node.getAttribute('class') ?? ''}\n`;
    };
    if (this.#surface) record(this.#surface);
    for (let node: Element | null = this.#host; node; node = flattenedParentElement(node)) record(node);
    return { nodes, attrs };
  }

  #observe(surface: HTMLElement, view: Window & typeof globalThis): void {
    if (this.#observer || !view.ResizeObserver) return;
    let first = true;
    this.#observer = new view.ResizeObserver((entries) => {
      // A new observer always delivers once, usually for the layout just measured.
      const initial = first;
      first = false;
      if (initial && this.#sameAsMeasured(surface, entries[0])) return;
      this.#measure()?.();
    });
    this.#observer.observe(surface);
  }

  #scheduleMeasure(): void {
    if (!this.#surface || this.#surface.hidden || !this.#isVisible()) return;
    // Lit calls controllers before updated(); defer the first layout read until reflected state
    // and component-owned layout work have settled, avoiding an unintended initial transition.
    requestLayoutPass(this.#surface.ownerDocument, this, () =>
      this.#host.isConnected ? this.#measure() : undefined);
  }

  #sameAsMeasured(surface: HTMLElement, entry: ResizeObserverEntry | undefined): boolean {
    if (!entry) return false;
    const { clientWidth, offsetWidth, clientHeight, offsetHeight } = surface;
    // The content rect's origin is the padding.
    const current = [clientWidth, offsetWidth, clientHeight, offsetHeight, entry.contentRect.left, entry.contentRect.top];
    return current.every((value, index) => Math.abs(value - (this.#measured?.[index] ?? NaN)) < 0.05);
  }

  /** Reads the scrollport and returns the write that aligns the layer with it. */
  #measure(): (() => void) | undefined {
    const surface = this.#surface;
    const view = surface?.ownerDocument.defaultView;
    if (!surface || !view || surface.hidden || !this.#isVisible()) return undefined;
    const layer = surface.querySelector<HTMLElement>(':scope > .glass-scroll-layer');
    if (!layer) return undefined;
    const styles = view.getComputedStyle(surface);
    if (styles.display === 'none') {
      // Nothing to measure yet. The observer reports the surface once it is displayed.
      this.#observe(surface, view);
      return undefined;
    }
    // Solid surfaces paint no glass backdrop layer, so skip layout-box reads and ResizeObserver
    // allocation altogether.
    if (
      styles.getPropertyValue('--_lr-surface-enabled').trim() === '0' ||
      styles.getPropertyValue('--_lr-surface-content').trim() === 'none'
    ) {
      this.#followSolid(view);
      return undefined;
    }
    this.#releaseSolid?.();
    if (!this.#scrollAttached) {
      surface.addEventListener('scroll', this.#handleScroll, { passive: true });
      this.#scrollAttached = true;
    }
    this.#observe(surface, view);
    this.#layer = layer;
    const scrollOffset = `${surface.scrollLeft}px`;
    const widthUsed = styles.width;
    const heightUsed = styles.height;
    const borderBox = styles.boxSizing === 'border-box';
    const paddingInlineStart = styles.paddingInlineStart;
    const paddingTop = styles.paddingTop;
    const clientWidth = surface.clientWidth;
    const offsetWidth = surface.offsetWidth;
    const clientHeight = surface.clientHeight;
    const offsetHeight = surface.offsetHeight;
    this.#measured = [clientWidth, offsetWidth, clientHeight, offsetHeight, parseFloat(styles.paddingLeft), parseFloat(paddingTop)];
    // client dimensions round fractional CSS pixels up in some layouts. A decorative layer
    // must not extend past the actual viewport and turn a short surface into a scroll region.
    const viewportSize = (used: string, client: number, offset: number): number => {
      const length = parseFloat(used);
      return borderBox && Number.isFinite(length)
        ? Math.max(0, Math.min(client, length - (offset - client)))
        : client;
    };
    const values: ReadonlyArray<readonly [string, string]> = [
      ['--_lr-glass-scroll-offset', scrollOffset],
      ['--_lr-glass-viewport-width', `${viewportSize(widthUsed, clientWidth, offsetWidth)}px`],
      ['--_lr-glass-viewport-height', `${viewportSize(heightUsed, clientHeight, offsetHeight)}px`],
      ['--_lr-glass-padding-inline-start', paddingInlineStart],
      ['--_lr-glass-padding-top', paddingTop],
    ];
    return () => {
      for (const [name, value] of values) {
        if (layer.style.getPropertyValue(name) !== value) layer.style.setProperty(name, value);
      }
    };
  }
}
