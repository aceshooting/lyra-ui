import { RowSlotPool } from './row-slot-pool.js';
import type { RenderedWindowEntry, VirtualListProjectionController } from './virtual-list-projection.js';

/** The rows of the last render and their elements. */
export class DrawnRows<T> {
  window: readonly RenderedWindowEntry<T>[] = [];
  readonly elements = new Map<string, HTMLElement>();
  readonly slots = new RowSlotPool();

  constructor(private readonly projection: VirtualListProjectionController<T>) {}

  /** The `ref()` callback of a row. A projected row records its element itself. */
  ref({ identity, slotId }: RenderedWindowEntry<T>, projected: boolean): (element: Element | undefined) => void {
    if (!projected) return this.slots.ref(slotId);
    return (element) => {
      if (element) this.#record(identity, element as HTMLElement);
      else this.elements.delete(identity);
    };
  }

  /** Takes in what an update has drawn. */
  sync(): void {
    this.projection.syncRowProjection(this.window);
    if (this.projection.active) return;
    this.elements.clear();
    for (const { identity, slotId } of this.window) {
      const element = this.slots.element(slotId);
      if (element) this.#record(identity, element);
    }
  }

  #record(identity: string, element: HTMLElement): void {
    this.elements.set(identity, element);
    this.projection.recordRowIdentity(element, identity);
  }
}
