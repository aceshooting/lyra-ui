import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { requestLayoutPass } from './layout-pass.js';

/** Keeps a decorative sticky layer aligned with its public scrollport without measuring on scroll. */
export class GlassScrollLayer implements ReactiveController {
  #observer?: ResizeObserver;
  #surface?: HTMLElement;
  #layer?: HTMLElement;
  #scrollAttached = false;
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
    this.#observer?.disconnect();
    this.#observer = undefined;
    if (this.#scrollAttached && this.#surface) {
      this.#surface.removeEventListener('scroll', this.#handleScroll);
      this.#scrollAttached = false;
    }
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
    // Solid surfaces (or hidden panels) paint no glass backdrop layer, so skip layout-box reads
    // and ResizeObserver allocation altogether.
    if (
      styles.display === 'none' ||
      styles.getPropertyValue('--_lr-surface-enabled').trim() === '0' ||
      styles.getPropertyValue('--_lr-surface-content').trim() === 'none'
    ) {
      this.#detachActiveTracking();
      return undefined;
    }
    if (!this.#scrollAttached) {
      surface.addEventListener('scroll', this.#handleScroll, { passive: true });
      this.#scrollAttached = true;
    }
    if (!this.#observer && view.ResizeObserver) {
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
