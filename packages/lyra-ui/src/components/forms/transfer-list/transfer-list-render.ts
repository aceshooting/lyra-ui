import { html, nothing, svg, type SVGTemplateResult, type TemplateResult } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
import { bdi } from '../../../internal/bidi.js';
import { checkIcon, chevronIcon, closeIcon, iconFrame, searchIcon } from '../../../internal/icons.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { styleMap } from '../../../internal/style-map.js';
import type {
  NormalizedTransferItem,
  SelectAllState,
  TransferPaneId,
  TransferWindowRange,
} from './transfer-list-model.js';

/** Geometrically centered double right chevron (ink center (12, 12) in 24x24 viewBox). */
function doubleChevronIcon(): SVGTemplateResult {
  return iconFrame(
    svg`<polyline points="6 6 12 12 6 18"></polyline><polyline points="12 6 18 12 12 18"></polyline>`,
  );
}

function panePartName(pane: TransferPaneId): string {
  return pane === 'available' ? 'pane available-pane' : 'pane selected-pane';
}

function listPartName(pane: TransferPaneId): string {
  return pane === 'available' ? 'list available-list' : 'list selected-list';
}

function itemCheckboxPartName(checked: boolean): string {
  return checked ? 'item-checkbox item-checkbox-checked item-checkbox--checked' : 'item-checkbox';
}

/** Props passed to {@linkcode renderTransferPane}. */
export interface TransferPaneRenderProps {
  readonly pane: TransferPaneId;
  readonly listId: string;
  readonly headingId: string;
  readonly rowIdPrefix: string;
  readonly heading: string;
  readonly countText: string;
  readonly withoutCounts: boolean;
  readonly searchable: boolean;
  readonly searchQuery: string;
  readonly searchPlaceholder: string;
  readonly searchAriaLabel: string;
  readonly clearLabel: string;
  readonly selectAllAriaLabel: string;
  readonly selectAll: SelectAllState;
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly items: readonly NormalizedTransferItem[];
  readonly checkedValues: ReadonlySet<string>;
  readonly activeIndex: number;
  readonly windowRange: TransferWindowRange;
  readonly emptyText: string;
  readonly describedBy: string | undefined;
  readonly reorderable: boolean;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
  readonly reorderGroupLabel: string;
  readonly moveUpLabel: string;
  readonly moveDownLabel: string;
  readonly onSelectAllChange: (event: Event) => void;
  readonly onSearchInput: (event: Event) => void;
  readonly onSearchClear: (event: Event) => void;
  readonly onListScroll: (event: Event) => void;
  readonly onListKeyDown: (event: KeyboardEvent) => void;
  readonly onListFocus: (event: FocusEvent) => void;
  readonly onListBlur: (event: FocusEvent) => void;
  readonly onListClick: (event: MouseEvent) => void;
  readonly onListDoubleClick: (event: MouseEvent) => void;
  readonly onMoveUp?: () => void;
  readonly onMoveDown?: () => void;
}

/** Props passed to {@linkcode renderTransferActions}. */
export interface TransferActionsRenderProps {
  readonly groupLabel: string;
  readonly moveSelectedRightLabel: string;
  readonly moveAllRightLabel: string;
  readonly moveSelectedLeftLabel: string;
  readonly moveAllLeftLabel: string;
  readonly canMoveSelectedRight: boolean;
  readonly canMoveAllRight: boolean;
  readonly canMoveSelectedLeft: boolean;
  readonly canMoveAllLeft: boolean;
  readonly onMoveSelectedRight: () => void;
  readonly onMoveAllRight: () => void;
  readonly onMoveSelectedLeft: () => void;
  readonly onMoveAllLeft: () => void;
  readonly onFocus: (event: FocusEvent) => void;
  readonly onBlur: (event: FocusEvent) => void;
}

function renderItemRow(
  item: NormalizedTransferItem,
  index: number,
  props: TransferPaneRenderProps,
): TemplateResult {
  const isChecked = props.checkedValues.has(item.value);
  const isActive = index === props.activeIndex;
  const rowId = `${props.rowIdPrefix}-${index}`;
  const isDisabled = props.disabled || item.disabled;

  return html`<div
    id=${rowId}
    part="item"
    role="option"
    data-index=${index}
    data-value=${item.value}
    aria-selected=${isChecked ? 'true' : 'false'}
    aria-disabled=${isDisabled ? 'true' : nothing}
    aria-posinset=${index + 1}
    aria-setsize=${props.items.length}
    ?data-active=${isActive}
    ?data-virtualized=${props.windowRange.virtualized}
  >
    <span part=${itemCheckboxPartName(isChecked)} aria-hidden="true">
      ${isChecked ? html`<span part="item-checkbox-icon">${checkIcon()}</span>` : nothing}
    </span>
    <span part="item-content">
      <span part="item-label">${bdi(item.label)}</span>
      ${!props.windowRange.virtualized && item.description.length > 0
        ? html`<span part="item-description">${bdi(item.description)}</span>`
        : nothing}
    </span>
    ${props.windowRange.virtualized && item.group.length > 0
      ? html`<span part="item-group">${bdi(item.group)}</span>`
      : nothing}
  </div>`;
}

function renderPaneRows(props: TransferPaneRenderProps): TemplateResult[] {
  const { items, windowRange } = props;
  if (windowRange.virtualized) {
    const out: TemplateResult[] = [];
    for (let idx = windowRange.startIndex; idx < windowRange.endIndex; idx += 1) {
      out.push(renderItemRow(items[idx]!, idx, props));
    }
    return out;
  }

  const out: TemplateResult[] = [];
  let currentGroup = '';
  let groupRows: TemplateResult[] = [];
  let groupIndex = 0;

  const flushGroup = (): void => {
    if (groupRows.length === 0) return;
    if (currentGroup.length > 0) {
      const labelId = `${props.listId}-group-${groupIndex}`;
      groupIndex += 1;
      out.push(html`<div part="group" role="group" aria-labelledby=${labelId}>
        <div id=${labelId} part="group-label">${bdi(currentGroup)}</div>
        ${groupRows}
      </div>`);
    } else {
      out.push(...groupRows);
    }
    groupRows = [];
  };

  for (let idx = 0; idx < items.length; idx += 1) {
    const item = items[idx]!;
    if (item.group !== currentGroup) {
      flushGroup();
      currentGroup = item.group;
    }
    groupRows.push(renderItemRow(item, idx, props));
  }
  flushGroup();
  return out;
}

/** Renders one transfer pane (header with select-all + count, optional search, windowed listbox). */
export function renderTransferPane(props: TransferPaneRenderProps): TemplateResult {
  const hasItems = props.items.length > 0;
  // A virtualized list scrolled away from its active row does not render that row.
  const activeRowId =
    hasItems && props.activeIndex >= 0 && props.activeIndex < props.items.length &&
    (!props.windowRange.virtualized ||
      (props.activeIndex >= props.windowRange.startIndex && props.activeIndex < props.windowRange.endIndex))
      ? `${props.rowIdPrefix}-${props.activeIndex}`
      : undefined;
  const selectAllDisabled = props.disabled || props.readonly || props.selectAll.enabledCount === 0;
  const listStyle = props.windowRange.virtualized
    ? {
        paddingBlockStart: `${props.windowRange.topSpacerPx}px`,
        paddingBlockEnd: `${props.windowRange.bottomSpacerPx}px`,
      }
    : {};

  return html`<section part=${panePartName(props.pane)} aria-labelledby=${props.headingId}>
    <div part="pane-header">
      <label part="select-all">
        <input
          part="select-all-checkbox"
          type="checkbox"
          .checked=${liveBooleanProperty(props.selectAll.checked)}
          .indeterminate=${props.selectAll.indeterminate}
          ?disabled=${selectAllDisabled}
          aria-label=${props.selectAllAriaLabel}
          @change=${props.onSelectAllChange}
          @focus=${props.onListFocus}
          @blur=${props.onListBlur}
        />
        <span id=${props.headingId} part="pane-title">${bdi(props.heading)}</span>
      </label>
      ${props.withoutCounts ? nothing : html`<span part="pane-count">${props.countText}</span>`}
      ${props.pane === 'selected' && props.reorderable
        ? html`<div part="reorder-actions" role="group" aria-label=${props.reorderGroupLabel}>
            <button
              part="move-up reorder-button"
              type="button"
              aria-label=${props.moveUpLabel}
              ?disabled=${!props.canMoveUp}
              @click=${() => props.onMoveUp?.()}
              @focus=${props.onListFocus}
              @blur=${props.onListBlur}
            ><span part="reorder-icon" class="reorder-icon reorder-icon--up" aria-hidden="true">${chevronIcon()}</span></button>
            <button
              part="move-down reorder-button"
              type="button"
              aria-label=${props.moveDownLabel}
              ?disabled=${!props.canMoveDown}
              @click=${() => props.onMoveDown?.()}
              @focus=${props.onListFocus}
              @blur=${props.onListBlur}
            ><span part="reorder-icon" class="reorder-icon reorder-icon--down" aria-hidden="true">${chevronIcon()}</span></button>
          </div>`
        : nothing}
    </div>
    ${props.searchable
      ? html`<div part="search">
          <span part="search-icon" aria-hidden="true">${searchIcon()}</span>
          <input
            part="search-input"
            type="search"
            .value=${live(props.searchQuery)}
            placeholder=${props.searchPlaceholder}
            aria-label=${props.searchAriaLabel}
            aria-controls=${props.listId}
            autocomplete="off"
            spellcheck="false"
            ?disabled=${props.disabled}
            @input=${props.onSearchInput}
            @change=${(event: Event) => event.stopPropagation()}
            @focus=${props.onListFocus}
            @blur=${props.onListBlur}
          />
          ${props.searchQuery.length > 0 && !props.disabled
            ? html`<button
                part="search-clear"
                data-pane=${props.pane}
                type="button"
                aria-label=${props.clearLabel}
                @click=${props.onSearchClear}
                @focus=${props.onListFocus}
                @blur=${props.onListBlur}
              >${closeIcon()}</button>`
            : nothing}
        </div>`
      : nothing}
    <div
      part="list-viewport"
      ?hidden=${!hasItems}
      @scroll=${props.onListScroll}
    >
      <div
        id=${props.listId}
        part=${listPartName(props.pane)}
        role="listbox"
        aria-multiselectable="true"
        aria-labelledby=${props.headingId}
        aria-describedby=${ifDefined(props.describedBy)}
        aria-activedescendant=${ifDefined(activeRowId)}
        aria-required=${props.required ? 'true' : 'false'}
        aria-invalid=${props.invalid ? 'true' : 'false'}
        aria-disabled=${props.disabled ? 'true' : nothing}
        aria-readonly=${props.readonly ? 'true' : nothing}
        tabindex=${props.disabled ? '-1' : '0'}
        ?data-virtualized=${props.windowRange.virtualized}
        style=${styleMap(listStyle)}
        @click=${props.onListClick}
        @dblclick=${props.onListDoubleClick}
        @keydown=${props.onListKeyDown}
        @focus=${props.onListFocus}
        @blur=${props.onListBlur}
      >
        ${hasItems ? renderPaneRows(props) : nothing}
      </div>
    </div>
    ${!hasItems ? html`<div part="empty">${props.emptyText}</div>` : nothing}
  </section>`;
}

/** Renders the 4 shuttle action buttons between the available and selected panes. */
export function renderTransferActions(props: TransferActionsRenderProps): TemplateResult {
  return html`<div part="actions" role="group" aria-label=${props.groupLabel}>
    <button
      part="move-selected-right action-button"
      type="button"
      aria-label=${props.moveSelectedRightLabel}
      ?disabled=${!props.canMoveSelectedRight}
      @click=${props.onMoveSelectedRight}
      @focus=${props.onFocus}
      @blur=${props.onBlur}
    ><span part="action-icon" class="action-icon action-icon--right" aria-hidden="true">${chevronIcon()}</span></button>
    <button
      part="move-all-right action-button"
      type="button"
      aria-label=${props.moveAllRightLabel}
      ?disabled=${!props.canMoveAllRight}
      @click=${props.onMoveAllRight}
      @focus=${props.onFocus}
      @blur=${props.onBlur}
    ><span part="action-icon" class="action-icon action-icon--right" aria-hidden="true">${doubleChevronIcon()}</span></button>
    <button
      part="move-selected-left action-button"
      type="button"
      aria-label=${props.moveSelectedLeftLabel}
      ?disabled=${!props.canMoveSelectedLeft}
      @click=${props.onMoveSelectedLeft}
      @focus=${props.onFocus}
      @blur=${props.onBlur}
    ><span part="action-icon" class="action-icon action-icon--left" aria-hidden="true">${chevronIcon()}</span></button>
    <button
      part="move-all-left action-button"
      type="button"
      aria-label=${props.moveAllLeftLabel}
      ?disabled=${!props.canMoveAllLeft}
      @click=${props.onMoveAllLeft}
      @focus=${props.onFocus}
      @blur=${props.onBlur}
    ><span part="action-icon" class="action-icon action-icon--left" aria-hidden="true">${doubleChevronIcon()}</span></button>
  </div>`;
}
