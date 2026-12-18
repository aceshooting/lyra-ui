/**
 * The canvas side of `<lr-live-chat>`: the generated dashboard (`lr-gen-view`), the data canvas for
 * tool results, the export button, the reader-edit context sent with the next turn, and the `ask`
 * action that fills the composer.
 */
import { html, nothing, type TemplateResult } from 'lit';
import type { DataExportHeadings } from '@aceshooting/lyra-gen/data-export.js';
import type { LyraGenViewStateSource } from '@aceshooting/lyra-gen/runtime.js';
import type { LyraGenAction, LyraGenCatalog, LyraGenNode, LyraGenRecoveryMode, LyraGenView } from '@aceshooting/lyra-gen/types.js';
import { isTemplate } from './live-chat-tools.js';
import type { LiveDataTable, LiveTranslate } from './live-chat-turns.js';

/** Formats the export button offers: tables as CSV or JSON, or the first chart as PNG. */
export type LiveExportFormat = 'csv' | 'json' | 'png';

/** Every `LiveExportFormat`. */
export const EXPORT_FORMATS: readonly LiveExportFormat[] = ['csv', 'json', 'png'];

/** Options passed through to the canvas `lr-gen-view`. */
export interface LiveViewOptions {
  /** Validation recovery; default `'isolate'`, so one broken panel does not hide the others. */
  recovery?: LyraGenRecoveryMode;
  /** Action names the view may emit; unset allows the view's own. */
  enabledActions?: readonly string[];
  /** Bring stored documents up to the current contract. History replay always sets it. */
  legacy?: boolean;
  /** Locale of the view; default the element's own. */
  locale?: string;
  /** Constructed sheets adopted into the view's shadow root, for host board styling. */
  viewStyles?: readonly CSSStyleSheet[];
}

/** The live `lr-gen-view` members the canvas helpers read. */
export type LiveViewElement = HTMLElement & LyraGenViewStateSource & {
  exportSnapshot(): LyraGenView | undefined;
  exportHeadings?(): DataExportHeadings;
  elementForNode(nodeId: string): HTMLElement | undefined;
};

/** What the canvas needs from the element. */
export interface CanvasOptions {
  t: LiveTranslate;
  view: LyraGenView | undefined;
  title: string;
  /** Unset while `lr-gen-view` or the default catalog loads; the view then shows a placeholder. */
  catalog: LyraGenCatalog | undefined;
  viewOptions: LiveViewOptions;
  /** True when the shown view came from stored history. */
  replay: boolean;
  /** True while the shown view awaits the model's revision. */
  provisional: boolean;
  /** The data canvas: a table or a host template. */
  data: LiveDataTable | TemplateResult | undefined;
  formats: readonly LiveExportFormat[];
  /** The localized render-time label of the latest view, when `show-metrics` is set. */
  metrics: string | undefined;
  /** Tools-only: the empty canvas asks for a tool run, not a question. */
  toolsOnly: boolean;
  onAction(event: CustomEvent<LyraGenAction>): void;
  onReady(event: Event): void;
  onExport(event: Event): void;
}

const MAX_QUESTION = 512;
const VIEW_CONTEXT_BYTES = 6144;

function renderTable(table: LiveDataTable): TemplateResult {
  return html`<div part="data" class="data" tabindex="0" role="region" aria-label=${table.title}>
    <table>
      <caption>${table.title}</caption>
      <thead><tr>${table.columns.map(column => html`<th scope="col">${column}</th>`)}</tr></thead>
      <tbody>${table.rows.map(row => html`<tr>${row.map(value => html`<td>${value === null ? '' : String(value)}</td>`)}</tr>`)}</tbody>
    </table>
  </div>`;
}

/** The canvas: heading, export button, generated view, then the data canvas. */
export function renderCanvas(o: CanvasOptions): TemplateResult {
  const empty = !o.view && !o.data;
  return html`<section part="canvas" class="canvas" aria-label=${o.t('liveCanvas')}>
    <div class="canvas-header">
      <h2 class="canvas-title">${o.title || o.t('liveCanvas')}</h2>
      ${o.metrics ? html`<span part="metrics" class="metrics">${o.metrics}</span>` : nothing}
      <lr-export-button size="s" appearance="quiet" label=${o.t('liveExport')} ?disabled=${empty}
        .formats=${o.formats.map(format => (format === 'png' ? { formatId: 'png', label: 'PNG' } : format))} @lr-export-request=${o.onExport}></lr-export-button>
    </div>
    ${o.provisional && o.view ? html`<p part="provisional" class="provisional" data-notice="provisional">${o.t('liveProvisional')}</p>` : nothing}
    ${empty ? html`<div class="canvas-empty"><slot name="empty"><p>${o.t(o.toolsOnly ? 'liveCanvasToolsEmpty' : 'liveCanvasEmpty')}</p></slot></div>` : nothing}
    ${o.view && !o.catalog ? html`<div class="view-pending" data-view-pending><lr-typing-indicator label=${o.t('liveWorking')}></lr-typing-indicator></div>` : nothing}
    ${o.view && o.catalog
      ? html`<lr-gen-view data-live-view .document=${o.view} .catalog=${o.catalog} recovery=${o.viewOptions.recovery ?? 'isolate'}
          ?legacy=${o.replay || o.viewOptions.legacy === true} .enabledActions=${o.viewOptions.enabledActions}
          .locale=${o.viewOptions.locale ?? ''} .viewStyles=${o.viewOptions.viewStyles ?? []} @lr-gen-action=${o.onAction} @lr-gen-ready=${o.onReady}></lr-gen-view>`
      : nothing}
    ${isTemplate(o.data) ? html`<div part="data" class="data">${o.data}</div>` : o.data ? renderTable(o.data) : nothing}
  </section>`;
}

/** The question of an `ask` action for the view on screen, or undefined when it is not one. */
export function askQuestion(action: LyraGenAction, askAction: string, view: LyraGenView | undefined): string | undefined {
  if (!view || action.name !== askAction || action.surfaceId !== view.surfaceId || action.revision !== view.revision) return undefined;
  const payload = action.payload;
  const question = typeof payload === 'string' ? payload : payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as Readonly<Record<string, unknown>>)['question'] : undefined;
  if (typeof question !== 'string') return undefined;
  const trimmed = question.trim();
  return trimmed && trimmed.length <= MAX_QUESTION ? trimmed : undefined;
}

/** Number of nodes in a view, reported with `lr-live-turn`. */
export function countNodes(view: LyraGenView | undefined): number {
  if (!view) return 0;
  let count = 0;
  const stack: LyraGenNode[] = [view.root];
  while (stack.length) {
    const node = stack.pop()!;
    count += 1;
    stack.push(...(node.children ?? []));
  }
  return count;
}

/**
 * The reader's edits as model context (at most 6144 bytes), or undefined when the reader changed
 * nothing: the view itself is already in the conversation, so an unedited view is not resent.
 * lyra-gen's model-context module loads on the first edit.
 */
export async function readerContext(view: LiveViewElement | null, catalog: LyraGenCatalog | undefined): Promise<string | undefined> {
  const state = view?.surfaceState;
  if (!view || !catalog || !state || !state.dirty.length) return undefined;
  const { createModelContext } = await import('@aceshooting/lyra-gen/model-context.js');
  const context = createModelContext(view, { catalog, maxBytes: VIEW_CONTEXT_BYTES });
  return context.ok ? JSON.stringify(context.value) : undefined;
}
