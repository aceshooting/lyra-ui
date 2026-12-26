import { localNameOf } from './safe-dom-read.js';
import { registryForRoot } from './definition-registry.js';

/** Tracks definitions that can introduce a shadow root without a DOM mutation. Pending registry
 * promises hold this collector weakly, and disconnect invalidates callbacks from older mounts. */
export class CustomElementUpgradeObserver {
  private generation = 0;
  private pending = new WeakMap<CustomElementRegistry, Set<string>>();

  // oxlint-disable-next-line no-unused-private-class-members -- called on the WeakRef-held instance once a pending definition lands.
  constructor(private readonly onUpgrade: () => void) {}

  disconnect(): void {
    this.generation++;
    this.pending = new WeakMap();
  }

  /** Registers a visited element when another text consumer owns its extraction options. */
  observeElement(element: Element): void {
    const name = localNameOf(element);
    if (!name.includes('-')) return;
    const registry = registryForRoot(element);
    if (!registry || registry.get(name)) return;
    let names = this.pending.get(registry);
    if (!names) this.pending.set(registry, names = new Set());
    if (names.has(name)) return;
    names.add(name);
    const reference = new WeakRef(this);
    const generation = this.generation;
    void registry.whenDefined(name).then(() => {
      const observer = reference.deref();
      if (!observer || observer.generation !== generation) return;
      const pendingNames = observer.pending.get(registry);
      pendingNames?.delete(name);
      if (pendingNames?.size === 0) observer.pending.delete(registry);
      observer.onUpgrade();
    }, () => undefined);
  }
}
