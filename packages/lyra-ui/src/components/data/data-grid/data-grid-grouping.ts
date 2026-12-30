import type { html as htmlFn, nothing as nothingVal, TemplateResult } from 'lit';
import type { live as liveFn } from 'lit/directives/live.js';
import type { liveBooleanProperty as liveBooleanPropertyFn } from '../../../internal/native-boolean-property.js';
import type { styleMap as styleMapFn } from '../../../internal/style-map.js';
import type { callerFormatted as callerFormattedFn } from '../../../internal/caller-format.js';
import type { DataGridCells } from './data-grid-cells.js';
import type { DataGridProjection, GridFocus, GridHost, GridServices } from './data-grid-projection.js';
import type { DataGridSelectionAccess } from './data-grid-io.js';
import type { DataDisplayGroup, DisplayItem } from './data-grid-support.js';
import type { DataGridAggregation, DataGridColumn, DataGridKey } from './data-grid-types.js';

export interface GroupRowPoolPosition {
  readonly slotIndex: number;
  readonly visualY: number;
}

/** Static helpers shared from `DataGridBody` so this lazy chunk has zero static runtime imports. */
export interface GroupRowUtils {
  readonly html: typeof htmlFn;
  readonly nothing: typeof nothingVal;
  readonly live: typeof liveFn;
  readonly liveBooleanProperty: typeof liveBooleanPropertyFn;
  readonly stopChildEvent: (event: Event) => void;
  readonly callerFormatted: typeof callerFormattedFn;
  readonly chevronIcon: () => TemplateResult;
  readonly getNumberFormat: (locale: string, options?: Intl.NumberFormatOptions) => Intl.NumberFormat;
  readonly styleMap: typeof styleMapFn;
  readonly columnValue: <R>(column: DataGridColumn<R>, row: R) => unknown;
  readonly arrayHasKey: (keys: readonly DataGridKey[], key: DataGridKey) => boolean;
  readonly checkableControl: (value: EventTarget | null | undefined) => HTMLInputElement | null;
  readonly displayItemKey: <R>(item: DisplayItem<R>) => string;
  readonly safeText: (value: unknown) => string;
}

export interface GroupRowRenderContext<Row> {
  readonly host: GridHost<Row>;
  readonly services: GridServices<Row>;
  readonly cursor: GridFocus<Row>;
  readonly model: DataGridProjection<Row>;
  readonly selection: DataGridSelectionAccess<Row>;
  readonly cells: DataGridCells<Row>;
  readonly utils: GroupRowUtils;
}

function finiteAggregateValue(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '') {
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
  }
  return undefined;
}

/** Adds with a running correction, so rounding errors do not add up; not finite when a partial sum overflows. */
function preciseSum(values: readonly number[]): number {
  let total = 0;
  let lost = 0;
  for (const value of values) {
    const next = total + value;
    lost += Math.abs(total) >= Math.abs(value) ? (total - next) + value : (value - next) + total;
    total = next;
  }
  return total + lost;
}

/** @internal Computes a column group aggregation over a bucket's rows and extracted column values. */
export function aggregateValues<Row>(
  aggregation: DataGridAggregation<Row>,
  rows: readonly Row[],
  values: readonly unknown[],
): unknown {
  if (typeof aggregation === 'function') return aggregation(rows, values);
  if (aggregation === 'count') return rows.length;
  const defined = values.filter((value) => value !== null && value !== undefined);
  if (aggregation === 'unique') return [...new Set(defined)];
  if (aggregation === 'uniqueCount') return new Set(defined).size;
  const numeric = defined.map(finiteAggregateValue).filter((value): value is number => value !== undefined);
  if (numeric.length === 0) return aggregation === 'extent' ? [] : undefined;
  if (aggregation === 'sum' || aggregation === 'mean') {
    const count = aggregation === 'sum' ? 1 : numeric.length;
    let result = preciseSum(numeric) / count;
    if (!Number.isFinite(result)) {
      // Only the partial sums may be too large: add shares of the largest value instead.
      let scale = 0;
      for (const value of numeric) scale = Math.max(scale, Math.abs(value));
      result = (preciseSum(numeric.map((value) => value / scale)) / count) * scale;
    }
    return Number.isFinite(result) ? result : undefined;
  }
  if (aggregation === 'median') {
    const sorted = [...numeric].sort((left, right) => left - right);
    const middle = Math.floor(sorted.length / 2);
    if (sorted.length % 2 !== 0) return sorted[middle];
    // An even, non-empty list has both middle entries.
    const left = sorted[middle - 1]!;
    const right = sorted[middle]!;
    const median = Math.sign(left) === Math.sign(right)
      ? left + (right - left) / 2
      : left / 2 + right / 2;
    return Number.isFinite(median) ? median : undefined;
  }
  let minimum = numeric[0]!;
  let maximum = minimum;
  for (const value of numeric) {
    // Stable sorting previously kept the first minimum and last maximum, including -0/0 ties.
    if (value < minimum) minimum = value;
    if (value >= maximum) maximum = value;
  }
  if (aggregation === 'min') return minimum;
  if (aggregation === 'max') return maximum;
  return [minimum, maximum];
}

/** Renders one grouped row with group selection, disclosure toggle, count, and column aggregates. */
export function renderGroupRow<Row>(
  context: GroupRowRenderContext<Row>,
  item: DataDisplayGroup<Row>,
  rowPosition: number,
  ariaRowIndex: number,
  pooled?: GroupRowPoolPosition,
): TemplateResult {
  const { host, services, cursor, model, selection, cells, utils } = context;
  const {
    html,
    nothing,
    live,
    liveBooleanProperty,
    stopChildEvent,
    callerFormatted,
    chevronIcon,
    getNumberFormat,
    styleMap,
    columnValue,
    arrayHasKey,
    checkableControl,
    displayItemKey,
    safeText,
  } = utils;
  const expanded = arrayHasKey(host.expandedKeys, item.key);
  const eligible = model.memoize(
    `eligible:${item.key}`,
    [item.rows, host.selectable, host.selectableRows],
    () => item.rows.filter((row) => selection.canSelect(row)),
  );
  const selected = model.memoize(
    `groupSelected:${item.key}`,
    [eligible, host.selectedKeys],
    () => eligible.filter((row) => arrayHasKey(host.selectedKeys, model.keyForRow(row))).length,
  );
  const rowStyle = pooled ? { transform: `translate3d(0, ${pooled.visualY}px, 0)` } : {};
  return html`
    <div
      part="group-row"
      role="row"
      aria-rowindex=${ariaRowIndex}
      aria-level=${item.depth + 1}
      aria-expanded=${expanded ? 'true' : 'false'}
      data-visible-index=${rowPosition}
      data-virtual-item-key=${displayItemKey(item)}
      ?data-virtual-pooled=${pooled !== undefined}
      data-virtual-slot=${pooled ? pooled.slotIndex : nothing}
      style=${styleMap(rowStyle)}
    >
      <div
        part="group-value"
        role="gridcell"
        aria-colspan=${model.ariaColumnCount}
        tabindex=${cursor.row === rowPosition ? '0' : '-1'}
        data-focus-cell
        data-row-position=${rowPosition}
        data-column-position="0"
        @focusin=${() => {
          cursor.row = rowPosition;
          cursor.column = 0;
        }}
        @keydown=${(event: KeyboardEvent) => {
          const position = cells.displayPositionOf(event.currentTarget as HTMLElement);
          if (position >= 0) cells.onGridKeyDown(event, position, 0);
        }}
      >
        ${host.selectionMode === 'multiple'
          // live-binding-exempt: liveBooleanProperty() provides live() semantics with SSR-safe bare-attribute serialization
          ? html`
              <input
                type="checkbox"
                aria-labelledby=${`select-row-label group-${rowPosition}-label`}
                tabindex="-1"
                .checked=${liveBooleanProperty(eligible.length > 0 &&
                selected === eligible.length)}
                .indeterminate=${live(selected > 0 && selected < eligible.length)}
                ?disabled=${eligible.length === 0}
                @input=${stopChildEvent}
                @change=${(event: Event) => {
                  const control = checkableControl(event.currentTarget);
                  if (control) selection.setGroupSelected(item, control.checked);
                }}
              />
            `
          : nothing}
        <button
          part="expand-button"
          type="button"
          style=${styleMap({ '--depth': String(item.depth) })}
          aria-label=${services.localize('dataGridToggleRow', undefined, { row: safeText(item.value) })}
          tabindex="-1"
          @click=${() => selection.toggleGroupExpanded(item)}
        >
          <span data-expanded=${expanded ? 'true' : 'false'}
            >${chevronIcon()}</span
          >
        </button>
        <span id=${`group-${rowPosition}-label`}>${safeText(item.value)}</span>
        <span part="group-count"
          >${getNumberFormat(services.effectiveLocale).format(
            item.rows.length
          )}</span
        >
        ${model.visibleColumns.map(({ column, id }) => {
          if (!column.aggregation) return nothing;
          const aggregate = model.memoize(
            `aggregate:${item.key}:${id}`,
            [item.rows, column, model.epoch],
            () => aggregateValues(
              column.aggregation!,
              item.rows,
              item.rows.map((row) => columnValue(column, row)),
            ),
          );
          return html`<span
            >${callerFormatted(column.aggregatedFormatter, [aggregate, item.rows], () => safeText(aggregate))}</span
          >`;
        })}
      </div>
    </div>
  `;
}
