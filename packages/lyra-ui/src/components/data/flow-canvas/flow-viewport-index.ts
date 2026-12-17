/** Axis-aligned world bounds used to query only visible diagram primitives. */
export interface FlowViewportBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
interface Entry<T> extends FlowViewportBounds {
  value: T;
  order: number;
  parent?: Branch<T>;
}
interface Branch<T> extends FlowViewportBounds {
  parent?: Branch<T> | undefined;
  entries?: Entry<T>[];
  children?: [Branch<T>, Branch<T>];
}

function enclose(bounds: FlowViewportBounds, children: readonly FlowViewportBounds[]): void {
  bounds.left = bounds.top = Infinity;
  bounds.right = bounds.bottom = -Infinity;
  for (const child of children) {
    bounds.left = Math.min(bounds.left, child.left);
    bounds.top = Math.min(bounds.top, child.top);
    bounds.right = Math.max(bounds.right, child.right);
    bounds.bottom = Math.max(bounds.bottom, child.bottom);
  }
}

/** Geometry index rebuilt for model changes, with local bounds updates for measured card sizes. */
export class FlowViewportIndex<T> {
  readonly #root?: Branch<T>;
  readonly #entries = new Map<T, Entry<T>>();

  constructor(entries: readonly { value: T; bounds: FlowViewportBounds }[]) {
    if (entries.length) this.#root = this.#build(entries.map(({ value, bounds }, order) => ({ value, order, ...bounds })));
  }

  #build(entries: Entry<T>[], parent?: Branch<T>): Branch<T> {
    const branch: Branch<T> = { parent, left: 0, top: 0, right: 0, bottom: 0 };
    enclose(branch, entries);
    if (entries.length <= 8) {
      branch.entries = entries;
      for (const entry of entries) {
        entry.parent = branch;
        this.#entries.set(entry.value, entry);
      }
    } else {
      const horizontal = branch.right - branch.left >= branch.bottom - branch.top;
      entries.sort((a, b) => horizontal
        ? (a.left + a.right) / 2 - (b.left + b.right) / 2
        : (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2);
      const middle = entries.length >>> 1;
      branch.children = [this.#build(entries.slice(0, middle), branch), this.#build(entries.slice(middle), branch)];
    }
    return branch;
  }

  update(value: T, bounds: FlowViewportBounds): void {
    const entry = this.#entries.get(value);
    if (!entry) return;
    Object.assign(entry, bounds);
    for (let branch = entry.parent; branch; branch = branch.parent) {
      enclose(branch, branch.entries ?? branch.children!);
    }
  }

  private intersects(a: FlowViewportBounds, b: FlowViewportBounds): boolean {
    return a.right >= b.left && a.left <= b.right && a.bottom >= b.top && a.top <= b.bottom;
  }

  query(viewport: FlowViewportBounds): T[] {
    const found: Entry<T>[] = [];
    const visit = (branch: Branch<T>): void => {
      if (!this.intersects(branch, viewport)) return;
      if (branch.entries) {
        for (const entry of branch.entries) if (this.intersects(entry, viewport)) found.push(entry);
      } else {
        visit(branch.children![0]);
        visit(branch.children![1]);
      }
    };
    if (this.#root) visit(this.#root);
    found.sort((a, b) => a.order - b.order);
    return found.map(entry => entry.value);
  }
}
