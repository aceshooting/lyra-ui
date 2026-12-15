import { isHtmlElement } from '../../../internal/dom-guards.js';
import { toLayoutRect } from '../../../internal/layout-scale.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { leaseInlineStyleProperty, type InlineStylePropertyLease } from '../../../internal/style-property-lease.js';

const property = '--lr-app-rail-inline-footprint';

interface Scope {
  widths: Map<HTMLElement, string>;
  lease: InlineStylePropertyLease;
  value: string;
}

const scopes = new WeakMap<HTMLElement, Scope>();

function showLatest(scope: Scope): void {
  const value = [...scope.widths.values()].at(-1);
  if (value !== undefined && value !== scope.value) {
    scope.lease.set(value);
    scope.value = value;
  }
}

/** Publishes one scoped declaration even while an outgoing and incoming rail overlap. */
export class AppRailFootprint {
  private parent?: HTMLElement;
  private mobile = false;
  private readonly observer: OwnedResizeObserver;

  constructor(private readonly host: HTMLElement) {
    this.observer = new OwnedResizeObserver(host, (entries) => {
      for (let i = entries.length - 1; i >= 0; i -= 1) {
        const entry = entries[i];
        if (entry?.target === host) {
          this.publish(entry.borderBoxSize?.[0]?.inlineSize ?? this.measure());
          return;
        }
      }
    });
  }

  sync(enabled: boolean, mobile: boolean): void {
    const parent = enabled && this.host.isConnected
      ? this.host.parentElement ?? (this.host.parentNode as ShadowRoot | null)?.host : undefined;
    const modeChanged = this.mobile !== mobile;
    this.mobile = mobile;
    if (parent === this.parent) {
      if (parent && modeChanged) this.publish(this.measure());
      return;
    }
    this.disconnect();
    if (!isHtmlElement(parent)) return;
    this.parent = parent;
    const value = this.value(this.measure());
    let scope = scopes.get(parent);
    if (!scope) {
      scope = { widths: new Map(), lease: leaseInlineStyleProperty(parent, property, value), value };
      scopes.set(parent, scope);
    }
    scope.widths.set(this.host, value);
    showLatest(scope);
    this.observer.observe(this.host, { box: 'border-box' });
  }

  disconnect(): void {
    const parent = this.parent;
    if (!parent) return;
    this.parent = undefined;
    this.observer.clear();
    const scope = scopes.get(parent);
    if (!scope) return;
    scope.widths.delete(this.host);
    if (scope.widths.size) showLatest(scope);
    else {
      scope.lease.release();
      scopes.delete(parent);
    }
  }

  private value(size: number): string {
    return this.mobile ? '0px' : `${size}px`;
  }

  private publish(size: number): void {
    const scope = this.parent && scopes.get(this.parent);
    if (!scope) return;
    scope.widths.set(this.host, this.value(size));
    showLatest(scope);
  }

  private measure(): number {
    if (this.mobile) return 0;
    // Layout pixels, like the observer's border-box size: an ancestor transform or zoom scales the
    // visual rect but not the footprint the layout parent allocates.
    const rect = toLayoutRect(this.host, this.host.getBoundingClientRect());
    const writingMode = this.host.ownerDocument.defaultView?.getComputedStyle(this.host).writingMode;
    return writingMode && !writingMode.startsWith('horizontal') ? rect.height : rect.width;
  }
}
