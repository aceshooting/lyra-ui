import { html, nothing, type TemplateResult } from 'lit';
import { guard } from 'lit/directives/guard.js';
import { live } from 'lit/directives/live.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { callerFormatted } from '../../../internal/caller-format.js';
import { renderDataState } from '../../../internal/data-state-renderer.js';
import { archiveIcon, chevronIcon, closeIcon, pinIcon, trashIcon } from '../../../internal/icons.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import { normalizeSourcePageNumber, normalizeSourcePageSize } from '../../../internal/source-paging.js';
import type { LyraSize } from '../../../internal/variants.js';
import type {
  LyraVirtualListGroup,
  LyraVirtualListIndexedSource,
} from '../../layout/virtual-list/virtual-list.class.js';
import {
  hasRenderedContent,
  threadItemKey,
  type ThreadListGroupItem,
  type ThreadRowAction,
} from './thread-list-model.js';
import { sourceThread, type ThreadListItem } from './thread-list-source.js';
import type { LyraChatThread } from './thread-list-types.js';

export interface ThreadSearchTemplateOptions {
  readonly searchText: string;
  readonly searchLabel: string;
  readonly clearLabel: () => string;
  readonly onInput: (event: Event) => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onFocus: (event: FocusEvent) => void;
  readonly onBlur: (event: FocusEvent) => void;
  readonly onClear: () => void;
}

export function renderThreadListSearch(options: ThreadSearchTemplateOptions): TemplateResult {
  return html`
    <div part="search">
      <input
        part="search-input"
        type="search"
        spellcheck="false"
        autocapitalize="off"
        autocorrect="off"
        autocomplete="off"
        enterkeyhint="search"
        .value=${live(options.searchText)}
        aria-label=${options.searchLabel}
        placeholder=${options.searchLabel}
        @input=${options.onInput}
        @keydown=${options.onKeyDown}
        @focus=${options.onFocus}
        @blur=${options.onBlur}
      />
      ${options.searchText !== ''
        ? html`<button
            type="button"
            part="clear-button"
            aria-label=${options.clearLabel()}
            @click=${options.onClear}
          >
            ${closeIcon()}
          </button>`
        : nothing}
    </div>
  `;
}

export interface ThreadGroupHeaderTemplateOptions {
  readonly withoutGroupIcon: boolean;
  readonly sticky?: boolean;
  readonly onToggle: (item: ThreadListGroupItem, collapsed: boolean) => void;
}

/** The header markup for one group. The `sticky` copy repeats only the visual label/glyph:
 *  `lr-virtual-list` renders it `aria-hidden` and inert, so the real row remains the group's sole
 *  heading and collapse action. */
export function renderThreadListGroupHeader(
  item: ThreadListGroupItem,
  options: ThreadGroupHeaderTemplateOptions,
): TemplateResult {
  const nextCollapsed = !item.collapsed;
  const icon = options.withoutGroupIcon
    ? nothing
    : html`<span
        part=${item.collapsed ? 'group-icon group-icon-collapsed' : 'group-icon'}
        aria-hidden="true"
        >${chevronIcon()}</span
      >`;
  return html`
    <div
      part="group-header"
      data-group-id=${item.id}
      role=${options.sticky ? nothing : 'heading'}
      aria-level=${options.sticky ? nothing : '2'}
    >
      ${options.sticky
        ? html`
            ${icon}
            <span part="group-label">${item.label}</span>
          `
        : html`
            <button
              type="button"
              part="group-toggle"
              aria-expanded=${item.collapsed ? 'false' : 'true'}
              @click=${() => options.onToggle(item, nextCollapsed)}
            >
              ${icon}
              <span part="group-label">${item.label}</span>
            </button>
          `}
      ${!options.sticky && hasRenderedContent(item.adornment)
        ? html`<span part="group-adornment">${item.adornment}</span>`
        : nothing}
    </div>
  `;
}

interface ThreadRowLabels {
  readonly pinned: () => string;
  readonly pinAction: () => string;
  readonly unpinAction: () => string;
  readonly archiveAction: () => string;
  readonly unarchiveAction: () => string;
  readonly deleteAction: () => string;
  readonly formatAction: (action: string, title: string) => string;
}

export interface ThreadRowTemplateOptions {
  readonly activeConversationId: string;
  readonly size: LyraSize;
  readonly strings?: Partial<LyraLocaleStrings>;
  readonly withoutRename: boolean;
  readonly withoutPinIcon: boolean;
  readonly rowsDraggable: boolean;
  readonly rowActions: readonly ThreadRowAction[];
  readonly renderStart?: (thread: LyraChatThread) => TemplateResult;
  readonly renderExcerpt?: (thread: LyraChatThread) => TemplateResult;
  readonly renderRowContent?: (thread: LyraChatThread) => TemplateResult;
  readonly renderMeta?: (
    thread: LyraChatThread,
  ) => TemplateResult | string | typeof nothing | null | undefined;
  readonly renderActions?: (thread: LyraChatThread) => TemplateResult;
  readonly wrapRow?: (thread: LyraChatThread, row: TemplateResult) => TemplateResult;
  readonly labels: ThreadRowLabels;
  readonly onStartDrag: (event: DragEvent, thread: LyraChatThread) => void;
  readonly onFinishDrag: (event: DragEvent) => void;
  readonly onSelect: (event: Event, thread: LyraChatThread) => void;
  readonly onRename: (
    event: CustomEvent<{ conversationId: string; label: string } | null | undefined>,
    thread: LyraChatThread,
  ) => void;
  readonly onPin: (thread: LyraChatThread) => void;
  readonly onArchive: (thread: LyraChatThread) => void;
  readonly onDelete: (thread: LyraChatThread) => void;
}

function rowActionLabel(
  labels: ThreadRowLabels,
  thread: LyraChatThread,
  action: string,
): string {
  return labels.formatAction(action, normalizeLabel(thread.title) ?? thread.id);
}

function renderRowActions(
  thread: LyraChatThread,
  options: ThreadRowTemplateOptions,
): TemplateResult | typeof nothing {
  const source = sourceThread(thread);
  const { rowActions, labels } = options;
  const hasPin = rowActions.includes('pin');
  const hasArchive = rowActions.includes('archive');
  const hasDelete = rowActions.includes('delete');
  const customActions = callerFormatted(options.renderActions, [source], () => nothing);
  const hasCustom = hasRenderedContent(customActions);
  if (!hasPin && !hasArchive && !hasDelete && !hasCustom) return nothing;
  return html`
    <span slot="actions" part="row-actions">
      ${hasPin
        ? html`<button
            type="button"
            part="row-action"
            aria-label=${rowActionLabel(
              labels,
              thread,
              thread.pinned ? labels.unpinAction() : labels.pinAction(),
            )}
            @click=${() => options.onPin(thread)}
          >
            ${pinIcon()}
          </button>`
        : nothing}
      ${hasArchive
        ? html`<button
            type="button"
            part="row-action"
            aria-label=${rowActionLabel(
              labels,
              thread,
              thread.archived ? labels.unarchiveAction() : labels.archiveAction(),
            )}
            @click=${() => options.onArchive(thread)}
          >
            ${archiveIcon()}
          </button>`
        : nothing}
      ${hasDelete
        ? html`<button
            type="button"
            part="row-action"
            aria-label=${rowActionLabel(labels, thread, labels.deleteAction())}
            @click=${() => options.onDelete(thread)}
          >
            ${trashIcon()}
          </button>`
        : nothing}
      ${hasCustom ? customActions : nothing}
    </span>
  `;
}

export const ROW_ITEM_EXPORTPARTS_BASE =
  'base:row-item-base, base-menu-open:row-item-base-menu-open, active-indicator:row-item-active-indicator, select-button:row-item-select-button, start:row-item-start, content:row-item-content, label:row-item-label, label-input:row-item-label-input, rename-button:row-item-rename-button, excerpt:row-item-excerpt, meta:row-item-meta, timestamp:row-item-timestamp, actions:row-item-actions';
export const ROW_ITEM_EXPORTPARTS_CLAMPED = `${ROW_ITEM_EXPORTPARTS_BASE}, excerpt:lr-excerpt-clamped`;

export function renderThreadListRow(
  thread: LyraChatThread,
  options: ThreadRowTemplateOptions,
): TemplateResult {
  const source = sourceThread(thread);
  const startContent = callerFormatted(options.renderStart, [source], () => nothing);
  const excerptContent = callerFormatted(options.renderExcerpt, [source], () => nothing);
  const bodyContent = callerFormatted(options.renderRowContent, [source], () => nothing);
  const metaContent = callerFormatted(options.renderMeta, [source], () => nothing);
  const row = html`
    <lr-conversation-item
      exportparts=${thread.excerpt ? ROW_ITEM_EXPORTPARTS_CLAMPED : ROW_ITEM_EXPORTPARTS_BASE}
      conversation-id=${thread.id}
      label=${thread.title}
      excerpt=${thread.excerpt ?? ''}
      .timestamp=${thread.timestamp}
      ?active=${thread.id === options.activeConversationId}
      size=${options.size}
      .strings=${options.strings}
      .withoutRename=${options.withoutRename}
      draggable=${options.rowsDraggable ? 'true' : nothing}
      @dragstart=${options.rowsDraggable
        ? (event: DragEvent) => options.onStartDrag(event, thread)
        : nothing}
      @dragend=${options.onFinishDrag}
      @lr-select=${(event: Event) => options.onSelect(event, thread)}
      @lr-rename=${(
        event: CustomEvent<{ conversationId: string; label: string } | null | undefined>,
      ) => options.onRename(event, thread)}
    >
      ${hasRenderedContent(startContent)
        ? html`<span slot="start" part="row-start" inert>${startContent}</span>`
        : nothing}
      ${hasRenderedContent(excerptContent)
        ? html`<span slot="excerpt" part="row-excerpt" data-lr-virtual-list-mark>${excerptContent}</span>`
        : nothing}
      ${hasRenderedContent(bodyContent)
        ? html`<span slot="content" part="row-content">${bodyContent}</span>`
        : nothing}
      ${!thread.pinned
        ? nothing
        : options.withoutPinIcon
          ? html`<span slot="meta" class="sr-only">${options.labels.pinned()}</span>`
          : html`<span slot="meta" part="row-meta pin-icon"
              ><span role="img" aria-label=${options.labels.pinned()}>${pinIcon()}</span> </span
            >`}
      ${hasRenderedContent(metaContent)
        ? html`<span slot="meta" part="row-meta">${metaContent}</span>`
        : nothing}
      ${options.rowActions.length > 0 || options.renderActions
        ? renderRowActions(thread, options)
        : nothing}
    </lr-conversation-item>
  `;
  return options.wrapRow
    ? html`<div part="row-wrapper">${callerFormatted(options.wrapRow, [source, row], () => row)}</div>`
    : row;
}

export interface ThreadDataListTemplateOptions {
  readonly host: LyraElement;
  readonly visibleCount: number;
  readonly items: ThreadListItem[];
  readonly source?: LyraVirtualListIndexedSource;
  readonly groups?: LyraVirtualListGroup[];
  readonly hasEmptySlot: boolean;
  readonly provider: boolean;
  readonly failed: boolean;
  readonly pending: boolean;
  readonly hasStackedRowActions: boolean;
  readonly searchText: string;
  readonly errorHeading?: string;
  readonly errorDescription: string;
  readonly stickyGroups: boolean;
  readonly withoutGroupIcon: boolean;
  readonly activeConversationId: string;
  readonly sourcePageNumber: number;
  readonly sourcePageSize: number;
  readonly sourceTotal: number | null;
  readonly sourceBlocked: boolean;
  readonly strings?: Partial<LyraLocaleStrings>;
  readonly renderItemDeps: unknown[];
  readonly loadingLabel: () => string;
  readonly emptyLabel: () => string;
  readonly renderItem: (item: unknown) => unknown;
  readonly renderStickyGroup: (group: LyraVirtualListGroup) => unknown;
  readonly itemKey: (item: unknown) => string;
  readonly onListKeyDown: (event: KeyboardEvent) => void;
  readonly onRetry: () => void;
  readonly emitRetryRequest: (detail: null, init: { cancelable: true }) => CustomEvent<unknown>;
  readonly onEmptySlotChange: () => void;
  readonly onSourcePage: (event: CustomEvent<{ page: number }>) => void;
  readonly stopEvent: (event: Event) => void;
  readonly stopRowFocus: (event: Event) => void;
}

export function renderThreadListDataContent(
  options: ThreadDataListTemplateOptions,
): TemplateResult {
  const showEmpty = options.visibleCount === 0 && !options.hasEmptySlot;
  return html`
    <div
      part="list"
      aria-busy=${options.pending ? 'true' : 'false'}
      @keydown=${options.onListKeyDown}
    >
      ${options.pending
        ? html`<p part="source-status">${options.loadingLabel()}</p>`
        : options.failed
          ? renderDataState(
              options.host,
              {
                loading: false,
                error: true,
                empty: false,
                errorHeading: options.errorHeading,
                errorDescription: options.errorDescription,
                onRetry: options.onRetry,
                emitRetryRequest: options.emitRetryRequest,
              },
              'error',
              'lr-retry-request',
            )
          : showEmpty
            ? html`<div part="empty">${options.emptyLabel()}</div>`
            : html`<lr-virtual-list
                ?data-stacked-actions=${options.hasStackedRowActions}
                exportparts="base:viewport, sticky-group:group-sticky, row:row, row-wrapper:row-wrapper, group-header:group-header, group-toggle:group-toggle, group-label:group-label, group-adornment:group-adornment, group-icon:group-icon, group-icon-collapsed:group-icon-collapsed, row-start:row-start, row-excerpt:row-excerpt, row-content:row-content, row-meta:row-meta, row-actions:row-actions, row-action:row-action, pin-icon:pin-icon, row-item-base:row-item-base, row-item-base-menu-open:row-item-base-menu-open, row-item-active-indicator:row-item-active-indicator, row-item-select-button:row-item-select-button, row-item-start:row-item-start, row-item-content:row-item-content, row-item-label:row-item-label, row-item-label-input:row-item-label-input, row-item-rename-button:row-item-rename-button, row-item-excerpt:row-item-excerpt, row-item-meta:row-item-meta, row-item-timestamp:row-item-timestamp, row-item-actions:row-item-actions"
                row-height="auto"
                .items=${guard([options.items, options.source], () =>
                  options.source ? [] : options.items,
                )}
                .source=${options.source}
                .groups=${guard([options.groups], () => options.groups)}
                .renderStickyGroup=${options.stickyGroups
                  ? guard(
                      [options.withoutGroupIcon],
                      () => (group: LyraVirtualListGroup) => options.renderStickyGroup(group),
                    )
                  : undefined}
                .renderItem=${guard(options.renderItemDeps, () => (item: unknown) =>
                  options.renderItem(item),
                )}
                .keyFunction=${options.source ? undefined : options.itemKey}
                .activeItemId=${options.activeConversationId
                  ? threadItemKey(options.activeConversationId)
                  : ''}
                @focus=${options.stopRowFocus}
                @blur=${options.stopRowFocus}
                @lr-visible-range-change=${options.stopEvent}
                @lr-load-more=${options.stopEvent}
                @lr-virtual-scroll=${options.stopEvent}
              ></lr-virtual-list>`}
      <slot
        name="empty"
        ?hidden=${options.failed || options.pending || !(options.visibleCount === 0 && options.hasEmptySlot)}
        @slotchange=${options.onEmptySlotChange}
      ></slot>
    </div>
    ${options.provider
      ? html`<lr-pagination
          part="source-pagination"
          format="compact"
          .page=${normalizeSourcePageNumber(options.sourcePageNumber, options.sourcePageSize)}
          .pageSize=${normalizeSourcePageSize(options.sourcePageSize)}
          .total=${options.sourceTotal ?? -1}
          .disabled=${options.sourceBlocked || options.sourceTotal === null}
          .strings=${options.strings}
          @lr-page-change=${options.onSourcePage}
          @lr-before-page-change=${options.stopEvent}
          @lr-activate=${options.stopEvent}
          @focus=${options.stopEvent}
          @blur=${options.stopEvent}
        ></lr-pagination>`
      : nothing}
    <lr-live-region></lr-live-region>
  `;
}
