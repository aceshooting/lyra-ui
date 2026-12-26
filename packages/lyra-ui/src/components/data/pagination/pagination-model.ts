/** Pure page-list layout for `<lr-pagination>`, kept free of DOM and Lit so it can be property-tested. */

/** One rendered slot in the page list: a real page, or a run of pages that was skipped. */
export type PaginationItem =
  | { readonly type: 'page'; readonly page: number }
  | { readonly type: 'gap'; readonly target: number };

/** Upper bound on rendered page slots. `totalPages` is derived from consumer-supplied item counts
 *  and can be arbitrarily large (a million items at one per page), so the list length is capped
 *  rather than trusted; `siblingCount`/`boundaryCount` are clamped to keep it reachable. */
const MAX_PAGE_SLOTS = 101;
/** Ceiling of `siblingCount` and `boundaryCount`, which keeps the slot budget under `MAX_PAGE_SLOTS`. */
export const MAX_WINDOW_COUNT = 25;

/** @internal Inclusive integer sequence, empty when the bounds cross. */
export function pageSequence(from: number, to: number): number[] {
  return to < from ? [] : Array.from({ length: to - from + 1 }, (_, offset) => from + offset);
}

/**
 * Lays out the page list: `boundaryCount` pages pinned at each end, a window of `siblingCount`
 * pages either side of the current page, and a gap wherever a run of pages was skipped.
 *
 * The rendered slot count stays the same on every page, so the control keeps its width while the
 * reader pages through instead of jittering as gaps appear and disappear. That is what the last
 * step buys: a side that turns out not to need a gap hands its slot back to the window as one more
 * page number.
 */
export function paginationItems(
  current: number,
  totalPages: number,
  siblingCount: number,
  boundaryCount: number
): PaginationItem[] {
  if (totalPages <= 0) return [];
  const asPage = (page: number): PaginationItem => ({ type: 'page', page });
  // Both boundaries, both sibling runs, the current page, and one slot per potential gap.
  const budget = Math.min(boundaryCount * 2 + siblingCount * 2 + 3, MAX_PAGE_SLOTS);
  if (totalPages <= budget) return pageSequence(1, totalPages).map(asPage);

  const windowFloor = boundaryCount + 1; // first page after the leading boundary
  const windowCeiling = totalPages - boundaryCount; // last page before the trailing boundary
  // Keep the window inside the boundaries, spending one side's overflow on the other rather than
  // shortening it. Offsets from `current` never exceed the page range, so a total near
  // `Number.MAX_SAFE_INTEGER` (the indeterminate mode's) keeps exact integers.
  const below = current - windowFloor;
  const above = windowCeiling - current;
  let from = current - Math.min(below, siblingCount + Math.max(0, siblingCount - above));
  let to = current + Math.min(above, siblingCount + Math.max(0, siblingCount - below));

  let spare = (from > windowFloor ? 0 : 1) + (to < windowCeiling ? 0 : 1);
  while (spare > 0) {
    if (to < windowCeiling) to += 1;
    else if (from > windowFloor) from -= 1;
    else break;
    spare -= 1;
  }
  // A gap standing for one page shows that page instead; the slot count is unchanged.
  if (from === windowFloor + 1) from = windowFloor;
  if (to === windowCeiling - 1) to = windowCeiling;

  return [
    ...pageSequence(1, boundaryCount).map(asPage),
    ...(from > windowFloor
      ? [
          {
            type: 'gap',
            target: Math.max(windowFloor, from - Math.max(1, siblingCount * 2 + 1)),
          } as const,
        ]
      : []),
    ...pageSequence(from, to).map(asPage),
    ...(to < windowCeiling
      ? [
          {
            type: 'gap',
            target: Math.min(windowCeiling, to + Math.max(1, siblingCount * 2 + 1)),
          } as const,
        ]
      : []),
    ...pageSequence(totalPages - boundaryCount + 1, totalPages).map(asPage),
  ];
}
