/**
 * The canvas side of `<lr-live-chat>`: the generated dashboard (`lr-gen-view`), the data canvas for
 * tabular tool results, CSV export through lyra-gen's `exportViewData`/`toCsv`, the reader-edit
 * context sent with the next turn, and the `ask` action that fills the composer.
 */
import { html, nothing, type TemplateResult } from 'lit';
import { exportViewData, toCsv, type DataExportHeadings, type DataExportTable } from '@aceshooting/lyra-gen/data-export.js';
import { createModelContext } from '@aceshooting/lyra-gen/model-context.js';
import type { LyraGenViewStateSource } from '@aceshooting/lyra-gen/runtime.js';
import type { LyraGenAction, LyraGenCatalog, LyraGenNode, LyraGenRecoveryMode, LyraGenView } from '@aceshooting/lyra-gen/types.js';
import type { LiveDataTable, LiveTranslate } from './live-chat-turns.js';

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
  catalog: LyraGenCatalog;
  viewOptions: LiveViewOptions;
  /** True when the shown view came from stored history. */
  replay: boolean;
  table: LiveDataTable | undefined;
  /** The localized render-time label of the latest view, when `show-metrics` is set. */
  metrics: string | undefined;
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
  const empty = !o.view && !o.table;
  return html`<section part="canvas" class="canvas" aria-label=${o.t('liveCanvas')}>
    <div class="canvas-header">
      <h2 class="canvas-title">${o.title || o.t('liveCanvas')}</h2>
      ${o.metrics ? html`<span part="metrics" class="metrics">${o.metrics}</span>` : nothing}
      <lr-export-button size="s" appearance="quiet" label=${o.t('liveExport')} ?disabled=${empty} @lr-export-request=${o.onExport}></lr-export-button>
    </div>
    ${empty ? html`<div class="canvas-empty"><slot name="empty"><p>${o.t('liveCanvasEmpty')}</p></slot></div>` : nothing}
    ${o.view
      ? html`<lr-gen-view data-live-view .document=${o.view} .catalog=${o.catalog} recovery=${o.viewOptions.recovery ?? 'isolate'}
          ?legacy=${o.replay || o.viewOptions.legacy === true} .enabledActions=${o.viewOptions.enabledActions}
          .locale=${o.viewOptions.locale ?? ''} @lr-gen-action=${o.onAction} @lr-gen-ready=${o.onReady}></lr-gen-view>`
      : nothing}
    ${o.table ? renderTable(o.table) : nothing}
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
 */
export function readerContext(view: LiveViewElement | null, catalog: LyraGenCatalog): string | undefined {
  const state = view?.surfaceState;
  if (!view || !state || !state.dirty.length) return undefined;
  const context = createModelContext(view, { catalog, maxBytes: VIEW_CONTEXT_BYTES });
  return context.ok ? JSON.stringify(context.value) : undefined;
}

/** All exportable tables of the view (what the reader sees) plus the data canvas, as one CSV text. */
export function canvasCsv(view: LiveViewElement | null, table: LiveDataTable | undefined, locale: string): string | undefined {
  const tables: Pick<DataExportTable, 'title' | 'columns' | 'rows'>[] = [];
  if (view?.acceptedView) {
    const exported = exportViewData(view);
    if (exported.ok) tables.push(...exported.value);
  }
  if (table) tables.push(table);
  const parts: string[] = [];
  for (const entry of tables) {
    const csv = toCsv(entry, { locale });
    if (!csv.ok) continue;
    const title = toCsv({ columns: [entry.title], rows: [] }, { locale });
    parts.push(tables.length > 1 && title.ok ? `${title.value}${csv.value}` : csv.value);
  }
  return parts.length ? parts.join('\r\n') : undefined;
}
