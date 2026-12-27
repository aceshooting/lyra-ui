import { html, nothing, type TemplateResult } from 'lit';
import type { CollectionTruncation } from '../../../internal/collection-snapshot.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { styleMap } from '../../../internal/style-map.js';
import type { GraphCanvasSurface } from './graph-canvas-surface.js';
import type { GraphMessages } from './graph-host.js';
import type { LyraGraphView } from './graph-model.js';
import type { GraphSourceNavigator } from './graph-source-navigator.js';
import type { GraphSpatialBridge } from './graph-spatial-bridge.js';
import type { GraphSvgSurface } from './graph-svg-surface.js';
import type { GraphViewport } from './graph-viewport.js';

/** Only an absent d3 peer names the package to install; code of the graph itself names the view. */
export function graphLoadFailureMessageKey(d3LoadFailed: boolean): 'graphMissingLibrary' | 'graphSourceSceneError' {
  return d3LoadFailed ? 'graphMissingLibrary' : 'graphSourceSceneError';
}

export interface GraphRenderInput {
  readonly view: LyraGraphView;
  readonly renderer: 'svg' | 'canvas';
  readonly loading: boolean;
  readonly loadFailed: boolean;
  readonly graphColumnsBlocked: boolean;
  readonly hasGraphColumns: boolean;
  readonly hasNodeRenderer: boolean;
  readonly glow: boolean;
  readonly nodeLimit?: CollectionTruncation;
  readonly edgeLimit?: CollectionTruncation;
  readonly strings?: Partial<LyraLocaleStrings>;
  readonly hostOwnsGraphSemantics: boolean;
  readonly graphLiveText: string;
  readonly loadFailureKey: 'graphMissingLibrary' | 'graphSourceSceneError';
  readonly messages: GraphMessages;
  readonly viewport: GraphViewport;
  readonly catalog: GraphSourceNavigator;
  readonly bridge: GraphSpatialBridge;
  readonly canvasSurface: GraphCanvasSurface;
  readonly svgSurface: GraphSvgSurface;
}

/** Renders the graph body for 2D SVG/canvas, spatial 3D/list, loading, error, and empty states. */
export function renderGraphTemplate(input: GraphRenderInput): TemplateResult {
  const { messages } = input;
  if (input.graphColumnsBlocked) {
    return html`<div part="base"><p part="error">${messages.localize('largeDataInvalid', undefined, { column: 'graphColumns' })}</p></div>`;
  }
  const nodeLimit = input.catalog.sourceMode || input.hasGraphColumns ? undefined : input.nodeLimit;
  const edgeLimit = input.catalog.sourceMode || input.hasGraphColumns ? undefined : input.edgeLimit;
  const limitNotices = html`${input.view === '2d' && input.hasNodeRenderer
    ? html`<p part="custom-node-notice">${messages.localize('graphCustomNodesUnavailable')}</p>`
    : nothing}${input.view === '2d' && input.glow
    ? html`<p part="glow-notice">${messages.localize('graphGlowUnavailable')}</p>`
    : nothing}${nodeLimit
    ? html`<p part="limit" role="note">${messages.localize('graphNodeLimit', undefined, {
        shown: getPlainNumberFormat(messages.locale()).format(nodeLimit.retained),
        total: getPlainNumberFormat(messages.locale()).format(nodeLimit.source),
      })}</p>`
    : nothing}${edgeLimit
    ? html`<p part="limit" role="note">${messages.localize('graphEdgeLimit', undefined, {
        shown: getPlainNumberFormat(messages.locale()).format(edgeLimit.retained),
        total: getPlainNumberFormat(messages.locale()).format(edgeLimit.source),
      })}</p>`
    : nothing}`;
  if (input.view !== '2d') {
    const rendered = input.bridge.renderSpatial(limitNotices);
    if (rendered) return rendered;
    return html`<div part="base"><span part=${input.loadFailed ? 'error' : 'loading'}>${messages.localize(input.loadFailed ? 'graphSpatialUnavailable' : 'loading')}</span>${limitNotices}</div>`;
  }
  if (input.loading) {
    return html`<div part="base"
        ><lr-skeleton
          shape="rect"
          .announce=${false}
          .strings=${input.strings}
          style=${styleMap({ '--lr-skeleton-w': `min(100%, ${input.viewport.safeWidth}px)`, '--lr-skeleton-h': `${input.viewport.safeHeight}px` })}
        ></lr-skeleton
        ><span class="sr-only loading-label">${messages.localize('loading')}</span
        >${limitNotices}</div>`;
  }
  if (input.loadFailed) {
    return html`<div part="base"><div part="error">${messages.localize(
      input.loadFailureKey === 'graphMissingLibrary'
        ? 'graphMissingLibrary'
        : 'graphSourceSceneError',
    )}</div>${limitNotices}</div>`;
  }
  if (!input.catalog.graphModel.nodes.length) {
    // Programmatically focusable only, so focus that was on a removed last item stays in the graph.
    return html`<div part="base" tabindex="-1"><div part="empty">${messages.localize('noData')}</div>${limitNotices}</div>`;
  }
  if (input.renderer === 'canvas') {
    return input.canvasSurface.render(limitNotices, input.hostOwnsGraphSemantics, input.graphLiveText);
  }
  return input.svgSurface.render(limitNotices, input.hostOwnsGraphSemantics);
}
