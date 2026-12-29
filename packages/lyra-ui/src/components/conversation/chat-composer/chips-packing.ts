import { layoutScale } from '../../../internal/layout-scale.js';
import { GROW_SLACK, rowWidth } from './row-fit.js';

/** Room the draft keeps beside the chips, in its own font size. */
const DRAFT_EMS = 10;

/** Keeps the chips beside the draft while all of them fit there, and moves them together above it otherwise. */
export function packChips(field: Element, tray: Element, chips: Iterable<Element>): void {
  const view = field.ownerDocument.defaultView;
  const row = field.parentElement;
  if (!view || !row || !field.clientWidth) return;
  const fieldStyle = view.getComputedStyle(field);
  const scale = layoutScale(field).x;
  const widths = Array.from(chips, chip => chip.getBoundingClientRect().width / scale);
  const beside = rowWidth(widths, Number.parseFloat(view.getComputedStyle(tray).columnGap) || 0);
  const need = rowWidth(
    [beside, DRAFT_EMS * Number.parseFloat(fieldStyle.fontSize)],
    Number.parseFloat(fieldStyle.columnGap) || 0,
  );
  const above = row.hasAttribute('data-chips-above');
  row.toggleAttribute('data-chips-above', beside > 0 && need + (above ? GROW_SLACK : 0) > field.clientWidth);
}
