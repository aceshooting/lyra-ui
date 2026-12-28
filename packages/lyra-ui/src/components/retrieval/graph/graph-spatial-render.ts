import { html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import {
  engine3dFallbackNotice,
  type Engine3dFallbackDetail,
} from '../../../internal/engine-3d.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { graphLinkIdentity, ownGraphText } from './graph-model.js';
import { selectedIds } from './graph-spatial-camera.js';
import type { GraphSpatialOptions, SpatialListItem } from './graph-spatial-columns.js';

export const SPATIAL_PAGE_SIZE = 200;
export const SPATIAL_ORBIT_STEP = Math.PI / 18;

export interface GraphSpatialRenderInput {
  readonly view: string;
  readonly preference?: string;
  readonly renderer: 'webgl' | 'builtin' | 'list';
  readonly selectionMode: string;
  readonly selectedNodeIds: readonly string[];
  readonly selectedEdgeIds: readonly string[];
  readonly hasHostAriaLabel: boolean;
  readonly label: string | null;
  readonly accessibleLabel: string | null;
  readonly list: boolean;
  readonly itemCount: number;
  readonly sceneNodeCount: number;
  readonly page: number;
  readonly pageItems: readonly SpatialListItem[];
  readonly communityCounts: ReadonlyMap<string, number>;
  readonly instructionsId: string;
  readonly meshFailed: boolean;
  readonly customUnavailable: boolean;
  readonly glowUnavailable: boolean;
  readonly contextFailed: boolean;
  readonly fallback?: Engine3dFallbackDetail;
  readonly enginePending: boolean;
  readonly limitNotices: TemplateResult;
  readonly options: GraphSpatialOptions;
  readonly onChangeView: (view: '3d' | 'list') => void;
  readonly onFit: () => void;
  readonly onOrbit: (yaw: number, pitch: number) => void;
  readonly onZoom: (factor: number) => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onArmWheel: (event: FocusEvent) => void;
  readonly onDisarmWheel: (event: FocusEvent) => void;
  readonly enginePointerMove: EventListenerObject;
  readonly enginePointerDown: EventListenerObject;
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly onPointerMove: (event: PointerEvent) => void;
  readonly onPointerUp: (event: PointerEvent) => void;
  readonly onPointerCancel: (event: PointerEvent) => void;
  readonly onCanvasPointerLeave: () => void;
  readonly onCanvasDblClick: (event: MouseEvent) => void;
  readonly onListKeyDown: (item: SpatialListItem, event: KeyboardEvent) => void;
  readonly onActivateItem: (item: SpatialListItem, event: MouseEvent | KeyboardEvent) => void;
  readonly onChangePage: (delta: number) => void;
}

function listItemId(item: SpatialListItem): string {
  return item.kind === 'node' ? item.node.id : item.kind === 'link' ? graphLinkIdentity(item.edge) : item.community.id;
}

/** Renders the spatial 3D/list toolbar, notices, WebGL/builtin drawing surfaces, and paginated list. */
export function renderGraphSpatial(input: GraphSpatialRenderInput): TemplateResult {
  const { options, list } = input;
  const messages = options.messages();
  const number = getPlainNumberFormat(options.locale());
  const selectedNodes = selectedIds(input.selectedNodeIds);
  const selectedEdges = selectedIds(input.selectedEdgeIds);
  const button = (action: string, label: string, callback: () => void) =>
    html`<button type="button" part="spatial-control" data-spatial-action=${action} @click=${callback}>${label}</button>`;
  // Match 2D label precedence. With a named host, the surface needs only its purpose.
  const canvasName = input.hasHostAriaLabel
    ? messages['view3d']
    : input.label ?? input.accessibleLabel ?? messages['view3d'];
  const instructions = list
    ? nothing
    : html`<p part="spatial-instructions" id=${input.instructionsId}>${messages['instructions']}</p>`;
  const engineSurface = input.renderer === 'webgl';
  return html`<div part="base" class=${list ? 'spatial-base' : 'spatial-base spatial-scene'}>
    <div part="spatial-toolbar" role="group" aria-label=${messages['controls']}>
      <button type="button" part="spatial-control" data-spatial-action="3d" aria-pressed=${String(!list)} @click=${() => input.onChangeView('3d')}>${messages['view3d']}</button>
      <button type="button" part="spatial-control" data-spatial-action="list" aria-pressed=${String(list)} @click=${() => input.onChangeView('list')}>${messages['viewList']}</button>
      ${!list
        ? html`${button('fit', messages['fit']!, input.onFit)}${button('left', messages['left']!, () => input.onOrbit(-SPATIAL_ORBIT_STEP, 0))}${button('right', messages['right']!, () => input.onOrbit(SPATIAL_ORBIT_STEP, 0))}${button('up', messages['up']!, () => input.onOrbit(0, SPATIAL_ORBIT_STEP))}${button('down', messages['down']!, () => input.onOrbit(0, -SPATIAL_ORBIT_STEP))}${button('zoom-in', messages['zoomIn']!, () => input.onZoom(1.2))}${button('zoom-out', messages['zoomOut']!, () => input.onZoom(1 / 1.2))}`
        : nothing}
    </div>
    <div class="spatial-notes">${input.meshFailed ? html`<p part="custom-node-notice">${messages['customError']}</p>` : input.customUnavailable ? html`<p part="custom-node-notice">${messages['customUnavailable']}</p>` : nothing}
    ${input.glowUnavailable ? html`<p part="glow-notice">${messages['glowUnavailable']}</p>` : nothing}
    ${input.contextFailed ? html`<p part="error">${messages['unavailable']}</p>` : nothing}
    ${input.fallback ? html`<p part="engine-notice">${options.engineMessage?.(engine3dFallbackNotice(input.fallback).reason)} ${options.engineMessage?.(engine3dFallbackNotice(input.fallback).showing)}</p>` : nothing}
    ${input.enginePending ? html`<p part="loading">${options.engineMessage?.('engine3dLoading')}</p>` : nothing}
    ${engineSurface ? nothing : instructions}</div>
    ${input.view === '3d' && input.preference === 'webgl'
      ? html`<div data-webgl-host part="spatial-canvas" class="webgl-surface" ?hidden=${input.renderer !== 'webgl'} tabindex="0" role="application" aria-roledescription=${messages['view3d']}
        aria-label=${canvasName} aria-describedby=${input.instructionsId} @keydown=${input.onKeyDown} @focusin=${input.onArmWheel} @focusout=${input.onDisarmWheel} @pointermove=${input.enginePointerMove}
        @pointerdown=${input.enginePointerDown}><canvas data-graph-labels aria-hidden="true"></canvas></div>`
      : nothing}
    ${list
      ? html`<div part="spatial-list" tabindex="-1" @keydown=${(event: KeyboardEvent) => { if (event.key === 'Escape') options.clearSelection(); }}>
        <ul aria-label=${messages['dataList']}>
          ${repeat(input.pageItems, (item) => `${item.kind}:${listItemId(item)}`, (item, index) => {
            const id = listItemId(item);
            const selected = item.kind === 'node' ? selectedNodes.has(id) : item.kind === 'link' ? selectedEdges.has(id) : false;
            const text =
              item.kind === 'node'
                ? options.nodeText(item.node)
                : item.kind === 'link'
                  ? options.edgeText(item.edge)
                  : options.communityText({
                      label: ownGraphText(item.community, 'label') ?? id,
                      count: number.format(input.communityCounts.get(id) ?? 0),
                    });
            return html`<li aria-posinset=${input.page * SPATIAL_PAGE_SIZE + index + 1} aria-setsize=${input.itemCount}><button type="button" part="spatial-list-item" data-node-id=${item.kind === 'node' ? id : nothing}
              aria-pressed=${item.kind !== 'community' && input.selectionMode !== 'none' ? String(selected) : nothing}
              aria-current=${item.kind !== 'community' && input.selectionMode === 'none' && selected ? 'true' : nothing}
              @keydown=${(event: KeyboardEvent) => input.onListKeyDown(item, event)} @click=${(event: MouseEvent) => input.onActivateItem(item, event)} @dblclick=${() => { if (item.kind === 'node') options.expand(id); }}
            >${text}</button></li>`;
          })}
        </ul>
        ${!input.itemCount ? html`<p part="empty">${messages['noData']}</p>` : nothing}
        <p part="spatial-page-count">${options.pageText({ page: number.format(input.page + 1), pages: number.format(Math.max(1, Math.ceil(input.itemCount / SPATIAL_PAGE_SIZE))), total: number.format(input.itemCount) })}</p>
        <div part="spatial-pagination">
          <button type="button" part="spatial-control" data-spatial-action="previous" ?disabled=${input.page === 0} @click=${() => input.onChangePage(-1)}>${messages['previous']}</button>
          <button type="button" part="spatial-control" data-spatial-action="next" ?disabled=${(input.page + 1) * SPATIAL_PAGE_SIZE >= input.itemCount} @click=${() => input.onChangePage(1)}>${messages['next']}</button>
        </div>
      </div>`
      : html`${!engineSurface
          ? html`<canvas part="spatial-canvas" tabindex="0" role="application" aria-roledescription=${messages['view3d']} aria-label=${canvasName}
            aria-describedby=${input.instructionsId} @pointerdown=${input.onPointerDown} @pointermove=${input.onPointerMove} @pointerup=${input.onPointerUp}
            @pointercancel=${input.onPointerCancel} @lostpointercapture=${input.onPointerCancel} @pointerleave=${input.onCanvasPointerLeave}
            @focusin=${input.onArmWheel} @focusout=${input.onDisarmWheel} @keydown=${input.onKeyDown} @dblclick=${input.onCanvasDblClick}
          ></canvas>`
          : nothing}`}
    <div class="spatial-notes">${engineSurface ? instructions : nothing}
      ${!list && !input.sceneNodeCount ? html`<p part="empty">${messages['noData']}</p>` : nothing}
      ${input.limitNotices}</div>
  </div>`;
}
