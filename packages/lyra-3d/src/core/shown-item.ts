/** A click stays within five client pixels of its press, including the final release. */
export function withinClickSlop(event: PointerEvent, press: { startX: number; startY: number }): boolean {
  return Math.hypot(event.clientX - press.startX, event.clientY - press.startY) <= 5;
}

/** What lies under a place. A graph counts its nodes first and then its edges, so the same number can
 *  mean another kind of item, and the same edge has another number, once the graph has more nodes. */
export interface PlaceHit {
  readonly item: number | null;
  readonly edge: boolean;
  readonly row: number | null;
}

export function placeHit(item: number | null, nodeCount = Infinity): PlaceHit {
  const edge = item !== null && item >= nodeCount;
  return { item, edge, row: edge ? item - nodeCount : item };
}

/** Tells whether a click means what the canvas shows. New content waits for its frame, and data may
 *  change on every frame, so a click then counts only on the item that was drawn under the pointer. */
export interface ShownItem {
  /** Whether the canvas still shows the content before the present one. */
  readonly pending: boolean;
  /** Call when new content waits for its frame. */
  replaced(): void;
  /** Resizing or restoring the canvas erased even the previous picture. */
  blank(): void;
  /** Call once that content is drawn. */
  drawn(): void;
  /** Keeps what lies at a place in the drawn content, until the next `drawn()`. */
  record(hit: PlaceHit, x: number, y: number): void;
  /** What lies at a place in the drawn content: the kept hit, or the one `readShown` finds and leaves here. */
  at(x: number, y: number, readShown?: () => PlaceHit | undefined): PlaceHit | undefined;
  /** Reads what a click means. While new content waits, that is `undefined` unless the drawn content
   *  has the same item at that place. */
  clicked(x: number, y: number, read: (before?: PlaceHit) => PlaceHit, readShown?: () => PlaceHit | undefined): PlaceHit | undefined;
}

export function createShownItem(): ShownItem {
  let pending = false;
  let shown: { readonly hit: PlaceHit; readonly x: number; readonly y: number } | undefined;
  const at: ShownItem['at'] = (x, y, readShown) => {
    if (shown && x === shown.x && y === shown.y) return shown.hit;
    const hit = readShown?.();
    if (hit) shown = { hit, x, y };
    return hit;
  };
  return {
    get pending() { return pending; },
    replaced() { pending = true; },
    blank() { pending = true; shown = undefined; },
    drawn() { pending = false; shown = undefined; },
    record(hit, x, y) { if (!pending) shown = { hit, x, y }; },
    at,
    clicked(x, y, read, readShown) {
      if (!pending) return read();
      const before = at(x, y, readShown);
      if (!before) return undefined;
      const hit = read(before);
      return hit.edge === before.edge && hit.row === before.row ? hit : undefined;
    },
  };
}
