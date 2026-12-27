import { html, nothing, type TemplateResult } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
import { bdi } from '../../../internal/bidi.js';
import {
  checkIcon,
  chevronIcon,
  closeIcon,
  errorCircleIcon,
  minusIcon,
  retryIcon,
  searchIcon,
  spinnerIcon,
} from '../../../internal/icons.js';
import { styleMap } from '../../../internal/style-map.js';
import type {
  TreeSelectCheckState,
  VisibleTreeSelectRow,
} from './tree-select-model.js';

export interface TreeSelectTagEntry {
  readonly value: string;
  readonly label: string;
}

export interface TreeSelectTriggerProps {
  readonly triggerId: string;
  readonly popupId: string;
  readonly treeId: string;
  readonly activeRowId: string | undefined;
  readonly open: boolean;
  readonly multiple: boolean;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly hasSelection: boolean;
  readonly hasStart: boolean;
  readonly hasEnd: boolean;
  readonly ariaLabel: string | undefined;
  readonly ariaLabelledBy: string | undefined;
  readonly describedBy: string | undefined;
  readonly displayText: string;
  readonly joinedSelectedLabels: string;
  readonly onClick: () => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onFocus: (event: FocusEvent) => void;
  readonly onBlur: (event: FocusEvent) => void;
}

export interface TreeSelectTagsProps {
  readonly visibleTags: readonly TreeSelectTagEntry[];
  readonly overflowCount: number;
  readonly overflowText: string;
  readonly interactive: boolean;
  readonly removeLabel: (label: string) => string;
  readonly onRemove: (value: string, event: Event) => void;
  readonly onFocus: (event: FocusEvent) => void;
  readonly onBlur: (event: FocusEvent) => void;
}

export interface TreeSelectPopupProps {
  readonly disabled: boolean;
  readonly popupId: string;
  readonly treeId: string;
  readonly rowIdPrefix: string;
  readonly open: boolean;
  readonly activeRowId: string | undefined;
  readonly hidden: boolean;
  readonly positioned: boolean;
  readonly searchable: boolean;
  readonly searchQuery: string;
  readonly searchPlaceholder: string;
  readonly searchAriaLabel: string;
  readonly clearLabel: string;
  readonly multiple: boolean;
  readonly treeAriaLabel: string;
  readonly rows: readonly VisibleTreeSelectRow[];
  readonly activeIndex: number;
  readonly checkStates: ReadonlyMap<string, TreeSelectCheckState>;
  readonly emptyText: string;
  readonly loadingLabel: string;
  readonly loadErrorNodeId: string | null;
  readonly loadErrorText: string;
  readonly retryLabel: string;
  readonly onSearchInput: (event: Event) => void;
  readonly onSearchKeyDown: (event: KeyboardEvent) => void;
  readonly onSearchClear: (event: Event) => void;
  readonly onTreeKeyDown: (event: KeyboardEvent) => void;
  readonly onRowClick: (row: VisibleTreeSelectRow, event: Event) => void;
  readonly onToggleClick: (row: VisibleTreeSelectRow, event: Event) => void;
  readonly onRetryLoad: (nodeId: string, event: Event) => void;
  readonly onFocus: (event: FocusEvent) => void;
  readonly onBlur: (event: FocusEvent) => void;
}

/** Renders the combobox trigger button, its decorative start/end slots, value display, and chevron. */
export function renderTreeSelectTrigger(props: TreeSelectTriggerProps): TemplateResult {
  const showTagsOverlay = props.multiple && props.hasSelection;
  return html`<button
    id=${props.triggerId}
    part="trigger"
    type="button"
    role="combobox"
    aria-haspopup="tree"
    aria-expanded=${props.open ? 'true' : 'false'}
    aria-controls=${props.treeId}
    aria-activedescendant=${ifDefined(props.open ? props.activeRowId : undefined)}
    aria-label=${ifDefined(props.ariaLabel)}
    aria-labelledby=${ifDefined(props.ariaLabelledBy)}
    aria-describedby=${ifDefined(props.describedBy)}
    aria-required=${props.required ? 'true' : 'false'}
    aria-invalid=${props.invalid ? 'true' : 'false'}
    aria-readonly=${props.readonly ? 'true' : nothing}
    ?disabled=${props.disabled}
    @click=${props.onClick}
    @keydown=${props.onKeyDown}
    @focus=${props.onFocus}
    @blur=${props.onBlur}
  >
    <span part="start" aria-hidden="true" inert ?hidden=${!props.hasStart}>
      <slot name="start"></slot>
    </span>
    <span
      part="display-input"
      class=${showTagsOverlay ? 'trigger-label sr-only' : 'trigger-label'}
      ?data-placeholder=${!props.hasSelection}
      >${showTagsOverlay ? props.joinedSelectedLabels : bdi(props.displayText)}</span
    >
    <span part="end" aria-hidden="true" inert ?hidden=${!props.hasEnd}>
      <slot name="end"></slot>
    </span>
    <span part="expand-icon" aria-hidden="true">${chevronIcon()}</span>
  </button>`;
}

/** Renders overlaid multi-select chips as siblings of the trigger button (no nested interactive controls). */
export function renderTreeSelectTags(props: TreeSelectTagsProps): TemplateResult {
  return html`<div part="tags">
    ${props.visibleTags.map(
      (entry) => html`<span part="tag tag__base">
        <span part="tag-label"
          ><span part="tag__content" aria-hidden="true">${bdi(entry.label)}</span></span
        >
        ${props.interactive
          ? html`<button
              part="tag-remove tag__remove-button"
              type="button"
              aria-label=${props.removeLabel(entry.label)}
              @click=${(event: Event) => props.onRemove(entry.value, event)}
              @focus=${props.onFocus}
              @blur=${props.onBlur}
            >${closeIcon()}</button>`
          : nothing}
      </span>`,
    )}
    ${props.overflowCount > 0
      ? html`<span part="tag tag-overflow" aria-hidden="true">${props.overflowText}</span>`
      : nothing}
  </div>`;
}

/** Renders the clear button positioned in the trigger's reserved inline-end band. */
export function renderTreeSelectClearButton(
  label: string,
  disabled: boolean,
  onClick: (event: Event) => void,
  onFocus: (event: FocusEvent) => void,
  onBlur: (event: FocusEvent) => void,
): TemplateResult {
  return html`<button
    part="clear-button"
    type="button"
    ?disabled=${disabled}
    aria-label=${label}
    @click=${onClick}
    @focus=${onFocus}
    @blur=${onBlur}
  >${closeIcon()}</button>`;
}

function renderRowCheckbox(checkState: TreeSelectCheckState): TemplateResult {
  const boxParts = [
    'checkbox',
    checkState === 'true' ? 'checkbox--checked' : '',
    checkState === 'mixed' ? 'checkbox--indeterminate' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return html`<span part=${boxParts} aria-hidden="true">
    ${checkState === 'true'
      ? html`<span part="checkbox-icon">${checkIcon()}</span>`
      : checkState === 'mixed'
      ? html`<span part="checkbox-icon">${minusIcon()}</span>`
      : nothing}
  </span>`;
}

function renderTreeRow(
  row: VisibleTreeSelectRow,
  index: number,
  props: TreeSelectPopupProps,
): TemplateResult {
  const rowId = `${props.rowIdPrefix}-${index}`;
  const isActive = index === props.activeIndex;
  const checkState = props.checkStates.get(row.node.id) ?? 'false';
  const isSelected = checkState === 'true';
  const parts = [
    'node',
    isSelected ? 'node--selected' : '',
    isActive ? 'node--active' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return html`<div
    id=${rowId}
    part=${parts}
    role="treeitem"
    data-node-id=${row.node.id}
    data-index=${index}
    aria-level=${row.level}
    aria-setsize=${row.setSize}
    aria-posinset=${row.posInSet}
    aria-expanded=${row.canExpand ? (row.expanded ? 'true' : 'false') : nothing}
    aria-selected=${isSelected ? 'true' : 'false'}
    aria-checked=${props.multiple ? checkState : nothing}
    aria-disabled=${row.node.disabled ? 'true' : nothing}
    aria-busy=${row.loading ? 'true' : nothing}
    ?data-active=${isActive}
    ?data-matched=${row.matched}
    ?data-load-error=${row.loadError}
    tabindex=${isActive ? '0' : '-1'}
    style=${styleMap({ '--_lr-tree-select-depth': String(row.level - 1) })}
    @click=${(event: Event) => props.onRowClick(row, event)}
    @focus=${props.onFocus}
    @blur=${props.onBlur}
  >
    <span part="indentation" aria-hidden="true"></span>
    ${row.canExpand
      ? html`<span
          part="toggle"
          aria-hidden="true"
          ?data-loading=${row.loading}
          @click=${(event: Event) => props.onToggleClick(row, event)}
        >
          ${row.loading
            ? html`<span part="spinner" title=${props.loadingLabel}>${spinnerIcon()}</span>`
            : html`<span part="toggle-icon">${chevronIcon()}</span>`}
        </span>`
      : html`<span part="toggle-placeholder" aria-hidden="true"></span>`}
    ${props.multiple ? renderRowCheckbox(checkState) : nothing}
    <span part="node-content">
      <span part="node-label">${bdi(row.node.label)}</span>
      ${row.node.description
        ? html`<span part="node-description">${bdi(row.node.description)}</span>`
        : nothing}
    </span>
    ${!props.multiple && isSelected
      ? html`<span part="check-icon" aria-hidden="true">${checkIcon()}</span>`
      : nothing}
  </div>`;
}

/** Renders the positioned popup containing optional search box, load-error banner, and ARIA tree. */
export function renderTreeSelectPopup(props: TreeSelectPopupProps): TemplateResult {
  return html`<div
    id=${props.popupId}
    part="popup"
    ?hidden=${props.hidden}
    ?data-positioned=${live(props.positioned)}
  >
    ${props.searchable
      ? html`<div part="search">
          <span part="search-icon" aria-hidden="true">${searchIcon()}</span>
          <input
            part="search-input"
            type="search"
            role="combobox"
            aria-haspopup="tree"
            aria-autocomplete="list"
            aria-expanded=${props.open ? 'true' : 'false'}
            aria-controls=${props.treeId}
            aria-activedescendant=${ifDefined(props.open ? props.activeRowId : undefined)}
            .value=${live(props.searchQuery)}
            placeholder=${props.searchPlaceholder}
            aria-label=${props.searchAriaLabel}
            autocomplete="off"
            spellcheck="false"
            ?disabled=${props.disabled}
            @input=${props.onSearchInput}
            @change=${(event: Event) => event.stopPropagation()}
            @keydown=${props.onSearchKeyDown}
            @focus=${props.onFocus}
            @blur=${props.onBlur}
          />
          ${props.searchQuery.length > 0
            ? html`<button
                part="search-clear"
                type="button"
                aria-label=${props.clearLabel}
                ?disabled=${props.disabled}
                @click=${props.onSearchClear}
                @focus=${props.onFocus}
                @blur=${props.onBlur}
              >${closeIcon()}</button>`
            : nothing}
        </div>`
      : nothing}
    ${props.loadErrorNodeId !== null
      ? html`<div part="load-error">
          <span part="load-error-icon" aria-hidden="true">${errorCircleIcon()}</span>
          <span part="load-error-text">${props.loadErrorText}</span>
          <button
            part="retry-button"
            type="button"
            ?disabled=${props.disabled}
            @click=${(event: Event) => props.onRetryLoad(props.loadErrorNodeId!, event)}
            @focus=${props.onFocus}
            @blur=${props.onBlur}
          >
            <span aria-hidden="true">${retryIcon()}</span>
            <span>${props.retryLabel}</span>
          </button>
        </div>`
      : nothing}
    <div
      id=${props.treeId}
      part="tree"
      role="tree"
      aria-multiselectable=${props.multiple ? 'true' : 'false'}
      aria-label=${props.treeAriaLabel}
      tabindex="-1"
      ?hidden=${props.rows.length === 0}
      @keydown=${props.onTreeKeyDown}
    >
      ${props.rows.map((row, index) => renderTreeRow(row, index, props))}
    </div>
    ${props.rows.length === 0 && !props.hidden ? html`<div part="empty">${props.emptyText}</div>` : nothing}
  </div>`;
}
