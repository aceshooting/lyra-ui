import { OwnedMutationObserver } from './owned-observer.js';
import { ownRegistry } from './definition-registry.js';
import { tag } from './prefix.js';

type RootWithIds = Document | ShadowRoot;

/** Shared lifecycle-safe resolver of the element that `for` names, a flow canvas unless `targetName` says otherwise. */
export class FlowCanvasCompanionController<T extends HTMLElement> {
  private observer?: OwnedMutationObserver;
  private generation = 0;
  private _target: T | null = null;
  /** The definition that is awaited, so that not every change in the root waits for it again. */
  private awaited?: { registry: CustomElementRegistry; generation: number };
  /** The `for` value the last connect/retarget resolved against; null while disconnected. */
  private resolvedFor: string | null = null;

  constructor(
    private readonly host: HTMLElement & { for: string },
    private readonly isCapable: (element: HTMLElement) => element is T,
    private readonly onTargetChange: (next: T | null, previous: T | null) => void,
    private readonly targetName = 'flow-canvas',
  ) {}

  get target(): T | null {
    return this._target;
  }

  /** Only the attached target that still matches the live DOM, even before observer delivery. */
  get currentTarget(): T | null {
    return this._target && this._target === this.candidate() ? this._target : null;
  }

  connect(): void {
    this.generation += 1;
    this.resolvedFor = this.host.for;
    this.watchRoot();
    this.reconcile();
  }

  disconnect(): void {
    this.generation += 1;
    this.observer?.disconnect();
    this.observer = undefined;
    this.resolvedFor = null;
    this.setTarget(null);
  }

  adopt(): void {
    if (!this.host.isConnected) {
      this.disconnect();
      return;
    }
    this.connect();
  }

  targetIdChanged(): void {
    if (!this.host.isConnected) return;
    this.resolvedFor = this.host.for;
    this.watchRoot();
    this.reconcile();
  }

  /** Re-resolves only when `for` differs from the value the controller last resolved. Call it
   *  from every `willUpdate()`, including the first: a `for` written after connection but before
   *  the first update (or before upgrade) is a real change even though `hasUpdated` is false. */
  syncTargetId(): void {
    if (this.host.isConnected && this.host.for !== this.resolvedFor) this.targetIdChanged();
  }

  private root(): RootWithIds {
    return this.host.getRootNode() as RootWithIds;
  }

  /** Resolve the current DOM before queued property and mutation observers catch up. */
  candidate(): HTMLElement | null {
    if (this.host.for) {
      const byId = this.root().getElementById?.(this.host.for);
      return byId?.nodeType === 1 && byId.localName === tag(this.targetName)
        ? (byId as HTMLElement)
        : null;
    }
    return this.host.closest<HTMLElement>(tag(this.targetName));
  }

  private setTarget(next: T | null): void {
    if (next === this._target) return;
    const previous = this._target;
    this._target = next;
    this.onTargetChange(next, previous);
  }

  private reconcile(): void {
    const candidate = this.candidate();
    if (candidate && this.isCapable(candidate)) {
      this.setTarget(candidate);
      return;
    }
    this.setTarget(null);
    if (!candidate) return;

    // A companion can register before the granular canvas entry. The element identity is already
    // present, so child/id observation alone cannot notice its later upgrade; retry explicitly
    // after the owner realm defines the tag and discard stale adoption/disconnect continuations.
    const ownerDocument = this.host.ownerDocument;
    // The canvas can belong to a scoped registry, which upgrades it on its own.
    const registry = ownRegistry(candidate);
    if (!registry || registry.get(tag(this.targetName)) !== undefined) return;
    const generation = this.generation;
    if (this.awaited?.registry === registry && this.awaited.generation === generation) return;
    this.awaited = { registry, generation };
    const root = this.root();
    void registry.whenDefined(tag(this.targetName)).then(() => {
      if (
        generation !== this.generation ||
        !this.host.isConnected ||
        this.host.ownerDocument !== ownerDocument ||
        this.root() !== root
      ) {
        return;
      }
      this.reconcile();
    });
  }

  private watchRoot(): void {
    this.observer?.clear();
    this.observer = undefined;
    if (!this.host.isConnected || !this.host.for) return;
    const root = this.root();
    const observer = new OwnedMutationObserver(this.host, () => {
      if (this.root() === root) this.reconcile();
    });
    this.observer = observer;
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['id'],
    });
  }
}
