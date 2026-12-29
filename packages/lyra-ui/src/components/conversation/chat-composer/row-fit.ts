/** Extra room a row needs before it shows more again, so a size near the limit does not flicker. */
export const GROW_SLACK = 8;

/** How a toolbar fits on its row: whether its controls are compact, and how many of those that may leave the row did, from the end. */
export interface ToolbarFit {
  readonly compact: boolean;
  readonly folded: number;
}

/** Inline size of `widths` side by side. An item without a size is not displayed and takes no gap. */
export function rowWidth(widths: readonly number[], gap: number): number {
  const shown = widths.filter(width => width > 0);
  return shown.reduce((sum, width) => sum + width, gap * Math.max(0, shown.length - 1));
}

/** The controls left on the row once `folded` of them have gone, from the end. A pinned one always stays. */
export function shownControls<T extends { readonly pinned: boolean }>(controls: readonly T[], folded: number): T[] {
  let free = controls.filter(control => !control.pinned).length - folded;
  return controls.filter(control => control.pinned || free-- > 0);
}

/** The first fit that has room: full controls, compact controls, then ever fewer beside the `more` button.
 *  When not even that has room, everything that may leave the row is folded. */
export function fitToolbar(
  controls: readonly { readonly full: number; readonly small: number; readonly pinned: boolean }[],
  row: { readonly available: number; readonly gap: number; readonly more: number },
  current: ToolbarFit,
): ToolbarFit {
  const rank = (fit: ToolbarFit): number => fit.compact ? 1 + fit.folded : 0;
  const fits = (fit: ToolbarFit): boolean => {
    const widths = shownControls(controls, fit.folded).map(control => fit.compact ? control.small : control.full);
    if (fit.folded > 0) widths.push(row.more);
    return rowWidth(widths, row.gap) + (rank(fit) < rank(current) ? GROW_SLACK : 0) <= row.available;
  };
  const whole = { compact: false, folded: 0 };
  if (fits(whole)) return whole;
  const foldable = controls.filter(control => !control.pinned).length;
  let fit = { compact: true, folded: 0 };
  while (fit.folded < foldable && !fits(fit)) fit = { compact: true, folded: fit.folded + 1 };
  return fit;
}
