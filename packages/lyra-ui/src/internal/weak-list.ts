/**
 * A list that keeps nothing alive. Removing an iframe disconnects none of its elements, so a plain
 * list of waiting elements would keep them, and their document, in memory.
 */
export class WeakList<T extends object> {
  readonly #listed = new Set<WeakRef<T>>();
  readonly #refs = new WeakMap<T, WeakRef<T>>();

  add(item: T): void {
    let ref = this.#refs.get(item);
    if (!ref) this.#refs.set(item, (ref = new WeakRef(item)));
    // Forgets collected items each time the list has doubled.
    const { size } = this.#listed;
    if (!(size & (size - 1))) for (const other of this.#listed) if (!other.deref()) this.#listed.delete(other);
    this.#listed.add(ref);
  }

  delete(item: T): void {
    this.#listed.delete(this.#refs.get(item)!);
  }

  items(): T[] {
    return [...this.#listed].flatMap((ref) => ref.deref() ?? []);
  }
}
