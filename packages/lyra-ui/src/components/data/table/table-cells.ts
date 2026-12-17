import { normalizeLabel } from '../../../internal/accessible-name.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import { html, nothing } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import {
  MISSING_CELL_RENDERER_WARNING, RESERVED_CELL_PART_WARNING, reservedCellPartNames, cellContentPartNames,
  type TableColumn
} from './table-support.js';

/** The share `barShare()` formats for an empty or non-positive bar. */
const EMPTY_BAR_SHARE = '0.00%';

/** One row's `cellStyle(row)` result; a throwing callback styles nothing rather than failing the
 *  whole render. */
export function readCellStyle<T>(column: TableColumn<T>, row: T): unknown {
  try {
    return column.cellStyle?.(row);
  } catch {
    return undefined;
  }
}

/** The resting cell content, wrapped in `[part~='cell-content']` when the column defines
 *  `cellPart` -- see that member's doc. Without `cellPart` the output is unchanged. */
export function renderCellContent<T>(col: TableColumn<T>, row: T): unknown {
  const value = renderCellValue(col, row);
  let content = value;
  if (typeof col.cellPart === 'function') {
    const names = cellContentPartNames(col.cellPart(row));
    if (DEV_DIAGNOSTICS && names) warnReservedCellParts(names);
    content = html`<div part="cell-content ${names}">${value}</div>`;
  }
  return renderCellLink(col, row, content);
}

/** Development diagnostic, once per name per page: a `cellPart` name equal to one of the table's
 *  own parts (`TABLE_PART_NAMES`) is matched by every `::part()` rule for that part. */
function warnReservedCellParts(names: string): void {
  for (const name of reservedCellPartNames(names)) {
    devWarnOnce(
      `${RESERVED_CELL_PART_WARNING}:${name}`,
      `<lr-table>: a column's \`cellPart\` returned "${name}", which is one of the table's own part names, so ` +
        `\`::part(${name})\` rules match both. Prefix your part names (for example "cell-${name}-value").`
    );
  }
}

/** Wraps resting content in the guarded `[part='cell-link']` anchor while the column's `href`
 *  resolves to a safe URL for this row; anything else leaves the content as it was. */
function renderCellLink<T>(col: TableColumn<T>, row: T, content: unknown): unknown {
  if (typeof col.href !== 'function') return content;
  let href: string | null = null;
  try {
    href = safeLinkHref(col.href(row));
  } catch {
    // A throwing consumer callback degrades to the plain cell, like a missing URL.
  }
  if (!href) return content;
  const target = typeof col.target === 'string' && col.target ? col.target : undefined;
  const rel = resolveGuardedRel(typeof col.rel === 'string' ? col.rel : undefined, target);
  return html`<a part="cell-link" href=${href} target=${target ?? nothing} rel=${rel ?? nothing}>${content}</a>`;
}

/**
 * Renders one cell, tolerating a column that omits its required `cell` renderer.
 *
 * `TableColumn.cell` is typed and documented required, but columns arrive through a lit
 * `.columns=${[...]}` property binding, and lit-html property bindings are not type-checked by
 * `tsc` -- only by lit-analyzer, which many projects do not run. So required-ness is unenforced
 * where it is actually written. Calling it unguarded would make a malformed column interrupt the
 * table render.
 *
 * Degrade to an empty cell so the rest of the table stays usable, and emit one fixed
 * development-only diagnostic for the page without retaining or reporting caller data.
 */
function renderCellValue<T>(col: TableColumn<T>, row: T): unknown {
  if (typeof col.cell === 'function') return col.cell(row);
  devWarnOnce(
    MISSING_CELL_RENDERER_WARNING,
    '<lr-table>: a column has no required `cell` renderer, so its cells render empty. Supply a `cell` callback for every column.',
  );
  return nothing;
}

/** The column's label, or its key when the label is blank, so a control never reads unnamed. */
export function columnName<T>(col: TableColumn<T>): string {
  return normalizeLabel(col.ariaLabel) ?? normalizeLabel(col.label) ?? col.key;
}

/** A consumer label callback's result as usable text; a throw or a blank result is absent. */
export function callbackLabel(read: () => unknown): string | undefined {
  try {
    return normalizeLabel(read());
  } catch {
    return undefined;
  }
}

export function renderBarCell(body: unknown, share: string | null): unknown {
  if (share === null) return body;
  // Omit data-fill at zero to avoid a two-border stub in forced colors.
  return html`<span part="bar-cell"><span part="bar-value">${body}</span><span part="bar" aria-hidden="true"><span part="bar-fill" ?data-fill=${share !== EMPTY_BAR_SHARE} style=${styleMap({ '--_lr-table-bar-share': share })}></span></span></span>`;
}
