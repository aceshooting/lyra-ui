import { html, nothing, type TemplateResult } from 'lit';
import { ref } from 'lit/directives/ref.js';
import { styleMap } from './style-map.js';
import { nextId } from './a11y.js';
import type { LyraHierarchyRow } from '../data-sources.js';
import type { LyraVirtualList } from '../components/layout/virtual-list/virtual-list.class.js';
import type { HierarchySourceController } from './hierarchy-source-controller.js';
import { setVirtualListCompositionProfile, type VirtualListRenderDemand } from './virtual-list-composition.js';

/** A row reporting a selection state is checkable: every such row states it, `mixed` included. */
const CHECKED_STATE = { all: 'true', none: 'false', partial: 'mixed' } as const;

export interface HierarchySourceViewOptions<T> {
  readonly label: string;
  readonly rtl: boolean | (() => boolean);
  readonly multiple: boolean;
  readonly loading: string;
  readonly error: string;
  readonly empty: string;
  readonly retry: string;
  readonly expand: string;
  readonly collapse: string;
  readonly summary: string;
  readonly content: (value: T) => unknown;
  /** Row accessible name. Omit it to name each row by its rendered `source-label` content
   *  (status, label, detail and slotted nodes) through `aria-labelledby`, which leaves the
   *  expand/collapse toggle out of the name. */
  readonly name?: ((value: T) => string) | undefined;
  readonly select: (row: LyraHierarchyRow<T>) => void;
  readonly currentKey?: string | null | undefined;
}

// A row owns every keydown that starts inside it, so the tree-level handler skips those events
// instead of the row stopping their propagation; unhandled keys (Escape, application shortcuts)
// still reach overlays and document listeners.
const rowKeyEvents = new WeakSet<Event>();

/** The composed list's window and scroll events are this view's internals, not the host's events. */
const stopListEvent = (event: Event): void => { event.stopPropagation(); };

const demandCallbacks = new WeakMap<object, (demand: Readonly<VirtualListRenderDemand>) => void>();
function demandCallback<T>(control: HierarchySourceController<T>): (demand: Readonly<VirtualListRenderDemand>) => void {
  let callback = demandCallbacks.get(control);
  if (!callback) {
    callback = demand => control.requestRange(demand.start, demand.endExclusive);
    demandCallbacks.set(control, callback);
  }
  return callback;
}

interface HierarchyViewState<T> {
  options: HierarchySourceViewOptions<T>;
  readonly labelIdPrefix: string;
  tree?: Element;
  owner?: Document;
  readonly treeRef: (element?: Element) => void;
  readonly listRef: (element?: Element) => void;
  readonly listProfile: { readonly maxRows: number; readonly beforeRender: (demand: Readonly<VirtualListRenderDemand>) => void };
}

const viewStates = new WeakMap<object, HierarchyViewState<unknown>>();

function resolveRtl(rtl: boolean | (() => boolean)): boolean {
  return typeof rtl === 'function' ? rtl() : rtl;
}

/** Flat semantic tree; virtual-list remains the sole owner of window and scroll geometry. */
export function hierarchySourceView<T>(control: HierarchySourceController<T>, options: HierarchySourceViewOptions<T>): TemplateResult {
  const epoch = control.epoch;
  const projection = control.projection;
  let state = viewStates.get(control) as HierarchyViewState<T> | undefined;
  if (!state) {
    const listProfile = { maxRows: 301, beforeRender: demandCallback(control) };
    const created: HierarchyViewState<T> = {
      options,
      labelIdPrefix: nextId('hierarchy-row-label'),
      treeRef: (element?: Element) => {
        created.tree = element;
        created.owner = element?.ownerDocument;
      },
      listRef: (element?: Element) => {
        control.list = element as LyraVirtualList | undefined;
        if (element) setVirtualListCompositionProfile(element, created.listProfile);
      },
      listProfile,
    };
    state = created;
    viewStates.set(control, state as HierarchyViewState<unknown>);
  } else {
    state.options = options;
  }
  const current = (event: Event): boolean => {
    const target = event.currentTarget as Element | null;
    return Boolean(state.tree?.isConnected && state.tree.ownerDocument === state.owner && target?.isConnected && state.tree.contains(target) &&
      target.getRootNode() === state.tree.getRootNode() && epoch === control.epoch && projection === control.projection && !control.loading);
  };
  const renderItem = (_input: unknown, index: number): TemplateResult => {
    const slot = control.slot(index);
    if (slot.state !== 'ready') return html`<div part=${slot.state === 'error' ? 'source-error' : 'source-status'}>
      ${slot.state === 'error' ? options.error : options.loading}
      ${slot.state === 'error' ? html`<button type="button" part="source-toggle" @click=${(event: Event) => { if (current(event) && control.slot(index).state === 'error') void control.window.ensure(index); }}>${options.retry}</button>` : nothing}
    </div>`;
    const row = slot.value;
    const currentRow = (event: Event): boolean => {
      if (!current(event) || row.disabled || control.error) return false;
      const latest = control.slot(index);
      return latest.state === 'ready' && latest.value === row && epoch === control.epoch && projection === control.projection;
    };
    const currentKey = options.currentKey;
    const isCurrent = currentKey !== undefined && row.key === currentKey;
    const labelId = options.name ? undefined : `${state.labelIdPrefix}-${index}`;
    return html`<div part="source-row" role="treeitem" data-source-key=${row.key}
      ?data-active=${isCurrent}
      style=${styleMap({ '--source-depth': `${Math.min(32, row.level - 1)}` })}
      aria-label=${options.name ? options.name(row.value) : nothing} aria-labelledby=${labelId ?? nothing} aria-level=${row.level} aria-posinset=${row.position} aria-setsize=${row.setSize}
      aria-expanded=${row.childCount ? String(row.expanded) : nothing} aria-selected=${String(row.selected)}
      aria-current=${currentKey !== undefined ? (isCurrent ? 'true' : 'false') : nothing}
      aria-checked=${row.selectionState === undefined ? nothing : CHECKED_STATE[row.selectionState]} aria-disabled=${String(Boolean(row.disabled || control.error))}
      tabindex=${!row.disabled && !control.error && control.activeKey === row.key ? '0' : '-1'}
      @focusin=${(event: Event) => { if (currentRow(event)) control.focusRow(index, row); }}
      @click=${(event: Event) => { if (currentRow(event)) { control.focusRow(index, row); if (currentRow(event)) options.select(row); } }}
      @keydown=${(event: KeyboardEvent) => { rowKeyEvents.add(event); if (currentRow(event)) control.keydown(event, row, index, resolveRtl(options.rtl), options.select); }}>
      ${row.childCount ? html`<button part="source-toggle" type="button" tabindex="-1"
        aria-label=${row.expanded ? options.collapse : options.expand} ?disabled=${row.disabled || control.loading || control.error}
        @click=${(event: Event) => { event.stopPropagation(); if (currentRow(event)) void control.project({ type: 'toggle', key: row.key, expanded: !row.expanded }, true, row); }}
      ><span aria-hidden="true">${row.expanded ? '−' : '+'}</span></button>` : html`<span class="source-toggle-space" aria-hidden="true"></span>`}
      <span part="source-label" id=${labelId ?? nothing}>${options.content(row.value)}</span>
    </div>`;
  };
  return html`<div ${ref(state.treeRef)} part="base tree" class="source-tree" role="tree" aria-label=${options.label}
    aria-multiselectable=${String(options.multiple)} aria-busy=${String(control.loading)}
    tabindex=${control.mountedActive ? '-1' : '0'}
    @keydown=${(event: KeyboardEvent) => { if (!rowKeyEvents.has(event) && current(event)) control.keydown(event, undefined, control.firstMountedIndex - 1, resolveRtl(state.options.rtl), state.options.select); }}>
    ${control.error ? html`<div part="source-error">${options.error}<button part="source-toggle" type="button" @click=${(event: Event) => { if (current(event) && control.error) control.retry(); }}>${options.retry}</button></div>` : nothing}
    ${control.loading ? html`<div part="source-status">${options.loading}</div>` : nothing}
    ${control.projection ? html`<div part="source-status">${options.summary}</div>` : nothing}
    ${control.projection && control.projection.rows.count === 0 ? html`<div part="source-status">${options.empty}</div>` : control.projection ? html`
        <lr-virtual-list part="source-list" row-projection="light" row-height="auto"
          .source=${control.adapter} .renderItem=${renderItem} .overscan=${5}
          @lr-visible-range-change=${stopListEvent} @lr-virtual-scroll=${stopListEvent} @lr-load-more=${stopListEvent}
          ${ref(state.listRef)}></lr-virtual-list>` : nothing}
  </div>`;
}
