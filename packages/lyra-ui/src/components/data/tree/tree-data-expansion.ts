import { TREE_MAX_RENDER_DEPTH, type LyraTreeNodeData } from './tree-types.js';

type Expansion = 'closed' | 'open' | 'awaiting-children';

interface ExpansionEntry {
  readonly item: LyraTreeNodeData;
  readonly depth: number;
  readonly branch: boolean;
  /** The same number for as long as the id stays in the data. */
  readonly stay: number;
  state: Expansion;
}

/** Stores disclosure for normalized data rows, including rows with no current element. @internal */
export class TreeDataExpansion {
  private entries = new Map<string, ExpansionEntry>();
  private order: ExpansionEntry[] = [];
  private stays = 0;
  private _revision = 0;
  /** The stay each data object belonged to, so that a refresh does not disown the item that shows it. */
  private readonly stayOfItem = new WeakMap<LyraTreeNodeData, number>();

  constructor(private readonly isActive: () => boolean) {}

  /** Total normalized data entries tracked for the active tree. */
  get size(): number {
    return this.entries.size;
  }

  /** Bumped only when a data replacement alters hierarchy structure, order, branch status, stays,
   *  or effective disclosure state — not when a listener merely echoes current state. */
  get revision(): number {
    return this._revision;
  }

  replace(roots: readonly LyraTreeNodeData[]): void {
    const next = new Map<string, ExpansionEntry>();
    const nextOrder: ExpansionEntry[] = [];
    const previousOrder = this.order;
    let index = 0;
    let changed = false;
    const stack = roots.map((item) => ({ item, depth: 0 })).reverse();
    while (stack.length > 0) {
      const { item, depth } = stack.pop()!;
      const previous = this.entries.get(item.id);
      const children = item.children ?? [];
      const loaded = children.length > 0;
      const branch = !item.disabled && depth < TREE_MAX_RENDER_DEPTH && (item.lazy === true || loaded);
      let state: Expansion = 'closed';
      if (branch) {
        const reseeds = !previous || (item.expanded !== undefined && item.expanded !== previous.item.expanded);
        if (reseeds) {
          if (item.expanded) state = loaded ? 'open' : 'awaiting-children';
        } else if (previous.state === 'awaiting-children') {
          state = loaded ? 'open' : 'awaiting-children';
        } else if (loaded) {
          state = previous.state;
        }
      }
      const stay = previous?.stay ?? ++this.stays;
      this.stayOfItem.set(item, stay);
      if (!changed) {
        const prior = previousOrder[index++];
        if (!prior || prior.depth !== depth || prior.stay !== stay || prior.branch !== branch || prior.state !== state) {
          changed = true;
        }
      }
      const entry: ExpansionEntry = { item, depth, branch, stay, state };
      next.set(item.id, entry);
      nextOrder.push(entry);
      for (let child = children.length - 1; child >= 0; child--) {
        stack.push({ item: children[child]!, depth: depth + 1 });
      }
    }
    if (changed || index !== previousOrder.length) this._revision++;
    this.entries = next;
    this.order = nextOrder;
  }

  /** Tells whether an id left the data since an earlier call: a new number then stands for it. */
  stayOf(id: string): number | undefined {
    return this.entries.get(id)?.stay;
  }

  /** The number of the presence that `item`, current or replaced since, belonged to. Data set on an
   *  item directly counts as a refresh of the row with its id. */
  stayOfData(item: LyraTreeNodeData | undefined): number | undefined {
    return item && (this.stayOfItem.get(item) ?? this.stayOf(item.id));
  }

  /** The data that stands for the row of `item` now. */
  current(item: LyraTreeNodeData): LyraTreeNodeData | undefined {
    return this.entry(item)?.item;
  }

  /** The entry of `item`, or of the data that refreshed it before the tree rendered again. */
  private entry(item: LyraTreeNodeData): ExpansionEntry | undefined {
    if (!this.isActive()) return undefined;
    const entry = this.entries.get(item.id);
    return entry && this.stayOfItem.get(item) === entry.stay ? entry : undefined;
  }

  read(item: LyraTreeNodeData): Expansion | undefined {
    return this.entry(item)?.state;
  }

  write(item: LyraTreeNodeData, expanded: boolean): void {
    const entry = this.entry(item);
    if (!entry?.branch) return;
    if (!expanded) entry.state = 'closed';
    else if (entry.item.children?.length) entry.state = 'open';
  }

  /** Carries on the pending request of `previous`, whose element is gone: open if its children are
   *  here by now, otherwise to be requested by the next element. */
  resume(id: string, previous: LyraTreeNodeData): void {
    const entry = this.entries.get(id);
    if (!entry?.branch || (entry.item.expanded === false && previous.expanded !== false)) return;
    entry.state = entry.item.children?.length ? 'open' : 'awaiting-children';
  }

  /** Closes dormant rows and drops pending intent. Requests do not count as opened branches. Leaves
   *  out the rows in `known`, which an earlier pass closed, and adds closed rows to it. */
  closeAll(changed: Set<string>, mounted: ReadonlySet<LyraTreeNodeData>, known: Set<unknown>): void {
    for (const [id, entry] of this.entries) {
      if (known.has(entry.stay) || entry.state === 'closed') continue;
      known.add(entry.stay);
      if (entry.state === 'open' && !mounted.has(entry.item)) changed.add(id);
      entry.state = 'closed';
    }
  }
}
