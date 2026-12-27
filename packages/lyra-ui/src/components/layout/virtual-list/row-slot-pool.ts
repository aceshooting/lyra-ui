/** Recycled shadow-mode row slots: surviving rows keep their slot and DOM element, departing rows
 *  return their slot for immediate reuse by entering rows, so scrolling never churns DOM nodes. */
export class RowSlotPool {
  private readonly slots = new Map<string, number>();
  private readonly free: number[] = [];
  /** Slots withheld from the last assignment because their row owned focus. */
  private readonly retired: number[] = [];
  private next = 0;
  private readonly refs: Array<(element: Element | undefined) => void> = [];
  private readonly elements: Array<HTMLElement | undefined> = [];

  clear(): void {
    this.slots.clear();
    this.free.length = 0;
    this.retired.length = 0;
    this.next = 0;
    this.elements.length = 0;
  }

  element(slotId: number): HTMLElement | undefined {
    return this.elements[slotId];
  }

  /** The stable `ref()` callback that records the element rendered for a slot. */
  ref(slotId: number): (element: Element | undefined) => void {
    return (this.refs[slotId] ??= (element) => {
      this.elements[slotId] = element as HTMLElement | undefined;
    });
  }

  /** Gives each row its slot. A departed row that still owns focus must unmount cleanly instead of
   *  keeping its button connected under an unrelated row, so its slot waits one assignment: the
   *  render between the two has removed its element. */
  assign(rows: ReadonlyArray<{ readonly identity: string; slotId: number }>, focusedRow: Element | null | undefined): void {
    const live = new Set<string>();
    for (const { identity } of rows) live.add(identity);
    const { free, retired, slots } = this;
    free.push(...retired);
    retired.length = 0;
    for (const [identity, slotId] of slots) {
      if (live.has(identity)) continue;
      slots.delete(identity);
      (focusedRow && this.elements[slotId] === focusedRow ? retired : free).push(slotId);
    }
    // First freed, first used: a jump keeps every slot in its DOM position with no `insertBefore`.
    let used = 0;
    for (const row of rows) {
      let slotId = slots.get(row.identity);
      if (slotId === undefined) {
        slotId = used < free.length ? free[used++]! : this.next++;
        slots.set(row.identity, slotId);
      }
      row.slotId = slotId;
    }
    free.splice(0, used);
  }
}
