import { html, nothing, type TemplateResult } from 'lit';
import type { LyraHierarchyRow } from '../../../data-sources.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { HierarchySourceController } from '../../../internal/hierarchy-source-controller.js';
import type { HierarchySourceRuntimeGate } from '../../../internal/lazy-hierarchy-source.js';
import type { LyraTreeNodeData, TreeSelection } from './tree-types.js';
import type { TreeWindow } from './tree-window.js';

export interface TreeRenderState {
  readonly treeSourceDefined: boolean;
  readonly hierarchy?: HierarchySourceController<LyraTreeNodeData>;
  readonly sourceRuntime: HierarchySourceRuntimeGate;
  readonly selection: TreeSelection;
  readonly accessibleName: string | undefined;
  readonly rtl: () => boolean;
  readonly isLargeTree: boolean;
  readonly window?: TreeWindow;
  readonly empty: boolean;
  readonly pointerReorderable: boolean;
  readonly reorderable: boolean;
  readonly limitReached: boolean;
  readonly limitText: () => string;
  readonly emptyHeading: () => string;
  readonly sourceSummary: () => string;
  /** Shown until the code of the provider-backed view has loaded. */
  readonly sourceLoadNotice: () => TemplateResult;
  readonly localize: (key: 'loading' | 'treeSourceError' | 'noData' | 'retry' | 'expand' | 'collapse') => string;
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly onFocusIn: (event: FocusEvent) => void;
  readonly onFocusOut: (event: FocusEvent) => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onNodeToggle: (event: Event) => void;
  readonly onNodeSelect: (event: Event) => void;
  readonly onChildrenChanged: () => void;
}

/** Renders either the provider-backed hierarchy view or the local/windowed `role="tree"` shell. */
export function renderTreeTemplate(state: TreeRenderState): TemplateResult {
  if (state.treeSourceDefined) {
    const control = state.hierarchy;
    return control
      ? state.sourceRuntime.runtime!.view.hierarchySourceView(control, {
          label: state.accessibleName ?? '',
          rtl: state.rtl,
          multiple: state.selection === 'multiple' || state.selection === 'leaf-multiple',
          loading: state.localize('loading'),
          error: state.localize('treeSourceError'),
          empty: state.localize('noData'),
          retry: state.localize('retry'),
          expand: state.localize('expand'),
          collapse: state.localize('collapse'),
          summary: state.sourceSummary(),
          name: (value) =>
            normalizeLabel(value.accessibleLabel) ??
            ([
              value.label,
              value.description,
              ...(value.badges ?? []).map((badge) => (badge.label?.trim() ? badge.label : badge.text)),
            ]
              .filter((text) => text?.trim())
              .join(' ') || value.id),
          content: (value) =>
            html`${value.icon ?? nothing}${value.label}${value.description ? html` <span>${value.description}</span>` : nothing}${value.badges?.map(
              (badge) =>
                html` <span
                  role=${badge.label?.trim() ? 'img' : nothing}
                  aria-label=${badge.label?.trim() ? badge.label : nothing}
                >${badge.text}</span>`,
            )}`,
          select: (row: LyraHierarchyRow<LyraTreeNodeData>) => {
            if ((state.selection === 'leaf' || state.selection === 'leaf-multiple') && row.childCount > 0) return;
            const multiple = state.selection === 'multiple' || state.selection === 'leaf-multiple';
            void control.project(
              {
                type: 'select',
                key: row.key,
                selected: multiple ? !row.selected : true,
                scope: multiple && row.childCount > 0 ? 'subtree' : 'item',
              },
              true,
              row,
            );
          },
        })
      : state.sourceLoadNotice();
  }

  return html`
    <div
      part="base tree"
      role="tree"
      ?data-large=${state.isLargeTree && !state.window}
      aria-label=${state.accessibleName ?? nothing}
      aria-multiselectable=${String(state.selection === 'multiple' || state.selection === 'leaf-multiple')}
      @pointerdown=${state.onPointerDown}
      @focusin=${state.onFocusIn}
      @focusout=${state.onFocusOut}
      @keydown=${state.onKeyDown}
      @lr-node-toggle=${state.onNodeToggle}
      @lr-node-select=${state.onNodeSelect}
    >
      ${state.empty
        ? html`<lr-empty part="empty" heading=${state.emptyHeading()}></lr-empty>`
        : nothing}
      ${state.window && state.sourceRuntime.runtime ? state.window.render() : nothing}
      <slot @slotchange=${state.onChildrenChanged}></slot>
      ${state.pointerReorderable ? html`<span part="drop-indicator" aria-hidden="true" hidden></span>` : nothing}
      <slot name="expand-icon" hidden @slotchange=${state.onChildrenChanged}></slot>
      <slot name="collapse-icon" hidden @slotchange=${state.onChildrenChanged}></slot>
    </div>
    ${state.limitReached
      ? html`<div part="limit">${state.limitText()}</div>`
      : nothing}
    ${state.reorderable || state.pointerReorderable ? html`<lr-live-region></lr-live-region>` : nothing}
  `;
}
