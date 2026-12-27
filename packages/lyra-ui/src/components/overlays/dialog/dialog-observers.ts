import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { attributeOf, getRootNodeOf, matchesOf } from '../../../internal/safe-dom-read.js';
import { labelledByReferences } from '../../../internal/visible-text.js';
import { idReferenceRecordsMatter } from '../../../internal/id-reference-records.js';

export const DIALOG_HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
const HEADING_ATTRIBUTES = ['aria-label', 'aria-labelledby', 'aria-hidden', 'hidden', 'inert', 'class', 'style', 'slot'];

/**
 * Watches a dialog's direct light-DOM children, first unslotted heading subtree, and any
 * `aria-labelledby` / `ariaLabelledByElements` references. Retains its lightweight child-slot
 * observer across one macrotask turn on close so rapid open/close churn avoids reallocating a
 * `MutationObserver` while idle closed dialogs keep zero active observers.
 */
export class DialogHeadingObserver {
  private readonly observer: OwnedMutationObserver;
  private references?: OwnedMutationObserver;
  private hadHeading = false;
  private observedChildren?: Element[];
  private idleCancel?: () => void;

  constructor(
    private readonly host: HTMLElement,
    private readonly isOpen: () => boolean,
    private readonly onChanged: () => void,
  ) {
    this.observer = new OwnedMutationObserver(host, () => this.handleMutation());
  }

  private handleMutation(): void {
    this.onChanged();
    if (!this.isOpen() && this.observer.active && !this.observedChildren) return;
    this.reset();
    this.arm();
  }

  private sameObservedChildren(): boolean {
    const previous = this.observedChildren;
    if (!previous) return false;
    const current = this.host.children;
    if (previous.length !== current.length) return false;
    for (let index = 0; index < previous.length; index += 1) {
      if (previous[index] !== current[index]) return false;
    }
    return true;
  }

  private cancelIdle(): void {
    const cancel = this.idleCancel;
    this.idleCancel = undefined;
    cancel?.();
  }

  arm(): void {
    if (!this.host.isConnected) return;
    this.cancelIdle();
    const open = this.isOpen();
    if (!open) {
      if (!this.observer.active) return;
      if (this.hadHeading) {
        this.reset();
        return;
      }
      const timerHost = this.host.ownerDocument.defaultView ?? globalThis;
      const id = timerHost.setTimeout(() => {
        this.idleCancel = undefined;
        if (!this.isOpen()) this.reset();
      }, 0);
      this.idleCancel = () => timerHost.clearTimeout(id);
      return;
    }
    if (this.observer.active && this.sameObservedChildren()) {
      return;
    }
    this.reset();
    const observer = this.observer;
    observer.observe(this.host, { childList: true });
    let heading: HTMLElement | undefined;
    const children: Element[] = [];
    for (const child of this.host.children) {
      children.push(child);
      observer.observe(child, { attributes: true, attributeFilter: ['slot'] });
      if (!heading && attributeOf(child, 'slot') === null && matchesOf(child, DIALOG_HEADING_SELECTOR)) {
        heading = child as HTMLElement;
      }
    }
    this.observedChildren = children;
    this.hadHeading = heading !== undefined;
    if (!heading) return;
    observer.observe(heading, {
      attributes: true,
      attributeFilter: HEADING_ATTRIBUTES,
      characterData: true,
      childList: true,
      subtree: true,
    });
    const { ids, elements } = labelledByReferences(heading);
    if (ids.size > 0 || elements.length > 0) {
      const roots = new Set<Node>([getRootNodeOf(heading)]);
      for (const element of elements) roots.add(getRootNodeOf(element));
      this.references = new OwnedMutationObserver(this.host, (records) => {
        if (idReferenceRecordsMatter(records, ids, new Set(elements), roots)) this.handleMutation();
      });
      for (const root of roots) {
        this.references.observe(root, {
          ...(ids.size ? { attributes: true, attributeFilter: ['id'] } : {}),
          childList: true,
          subtree: true,
        });
      }
      for (const element of elements) {
        observer.observe(element, {
          attributes: true,
          attributeFilter: HEADING_ATTRIBUTES,
          characterData: true,
          childList: true,
          subtree: true,
        });
      }
    }
  }

  reset(): void {
    this.cancelIdle();
    this.references?.clear();
    this.references = undefined;
    this.observer.clear();
    this.hadHeading = false;
    this.observedChildren = undefined;
  }
}

/**
 * Reusable owner-realm `ResizeObserver` for a dialog's `[part="body"]` and default-slotted
 * children. Disconnects targets on close while keeping the native observer instance for reuse
 * across open/close toggles, and disposes completely on disconnect or document adoption.
 */
export class DialogBodyOverflowObserver {
  private observer?: ResizeObserver;
  private observerCtor?: typeof ResizeObserver;
  private observerDoc?: Document;
  private observedBody?: HTMLElement;
  private observedSlots: Element[] = [];
  private observedNodes: Node[] = [];

  constructor(
    private readonly host: HTMLElement,
    private readonly isOpen: () => boolean,
    private readonly onResize: () => void,
    private readonly onUnavailable: () => void,
  ) {}

  private ensure(): ResizeObserver | undefined {
    const doc = this.host.ownerDocument;
    const Ctor = doc.defaultView?.ResizeObserver;
    if (typeof Ctor !== 'function') {
      this.dispose();
      return undefined;
    }
    if (this.observer && this.observerDoc === doc && this.observerCtor === Ctor) {
      return this.observer;
    }
    this.dispose();
    const ro = new Ctor(() => {
      if (this.isOpen() && this.host.isConnected && this.host.ownerDocument === doc && this.observer === ro) {
        this.onResize();
      }
    });
    this.observer = ro;
    this.observerCtor = Ctor;
    this.observerDoc = doc;
    return ro;
  }

  arm(body: HTMLElement | null, slots: Element[], nodes: Node[] = slots): 'rearmed' | 'nodes-changed' | 'unchanged' {
    if (!this.isOpen() || !this.host.isConnected) {
      this.reset();
      return 'unchanged';
    }
    if (!body) return 'unchanged';
    if (
      this.observedBody === body &&
      slots.length === this.observedSlots.length &&
      slots.every((el, index) => el === this.observedSlots[index])
    ) {
      const sameNodes =
        nodes.length === this.observedNodes.length &&
        nodes.every((node, index) => node === this.observedNodes[index]);
      this.observedNodes = nodes;
      return sameNodes ? 'unchanged' : 'nodes-changed';
    }
    this.reset();
    const observer = this.ensure();
    if (!observer) {
      this.observedNodes = nodes;
      this.onUnavailable();
      return 'rearmed';
    }
    this.observedBody = body;
    this.observedSlots = slots;
    this.observedNodes = nodes;
    observer.observe(body);
    for (const element of slots) observer.observe(element);
    return 'rearmed';
  }

  reset(): void {
    if (this.observedBody) this.observer?.disconnect();
    this.observedBody = undefined;
    this.observedSlots = [];
    this.observedNodes = [];
  }

  dispose(): void {
    const ro = this.observer;
    this.observer = undefined;
    this.observerCtor = undefined;
    this.observerDoc = undefined;
    this.observedBody = undefined;
    this.observedSlots = [];
    this.observedNodes = [];
    ro?.disconnect();
  }
}
