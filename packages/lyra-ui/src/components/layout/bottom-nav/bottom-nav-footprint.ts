import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { leaseInlineStyleProperty, type InlineStylePropertyLease } from '../../../internal/style-property-lease.js';

const property = '--lr-bottom-nav-block-footprint';

interface Scope {
  sizes: Map<HTMLElement, number>;
  lease: InlineStylePropertyLease;
}

const scopes = new WeakMap<HTMLElement, Scope>();

const tallest = (scope: Scope): string => `${Math.max(...scope.sizes.values())}px`;

/**
 * Publishes the height that the fixed bars of one document cover, on its root element, so content,
 * toasts and sticky actions anywhere in the page can read it. Bars share the viewport's bottom
 * edge, so overlapping ones count once: the tallest wins. A bar hidden by CSS measures zero.
 */
export class BottomNavFootprint {
  private root?: HTMLElement | undefined;
  private readonly observer: OwnedResizeObserver;
  private readonly publishFrame: OwnedFrame;

  constructor(private readonly host: HTMLElement) {
    this.publishFrame = new OwnedFrame(host);
    this.observer = new OwnedResizeObserver(host, (entries) => {
      const entry = entries.at(-1);
      if (!entry) return;
      const size = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
      // The property resizes elements that are observed too, which this delivery could no longer report.
      this.publishFrame.schedule(() => this.publish(size));
    });
  }

  sync(enabled: boolean): void {
    const root = enabled && this.host.isConnected ? this.host.ownerDocument.documentElement : undefined;
    if (root === this.root) return;
    this.disconnect();
    if (!root) return;
    this.root = root;
    this.observer.observe(this.host, { box: 'border-box' });
  }

  disconnect(): void {
    const root = this.root;
    if (!root) return;
    this.root = undefined;
    this.publishFrame.cancel();
    this.observer.clear();
    const scope = scopes.get(root);
    if (!scope?.sizes.delete(this.host)) return;
    if (scope.sizes.size) scope.lease.set(tallest(scope));
    else {
      scope.lease.release();
      scopes.delete(root);
    }
  }

  private publish(size: number): void {
    const root = this.root;
    if (!root) return;
    const scope = scopes.get(root);
    if (scope) {
      scope.sizes.set(this.host, size);
      scope.lease.set(tallest(scope));
    } else {
      scopes.set(root, {
        sizes: new Map([[this.host, size]]),
        lease: leaseInlineStyleProperty(root, property, `${size}px`),
      });
    }
  }
}
