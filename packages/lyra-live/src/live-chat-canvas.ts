/**
 * The canvas side of `<lr-live-chat>`: the generated dashboard (`lr-gen-view`), the data canvas for
 * tool results, the export and save buttons, the reader-edit context sent with the next turn, and the `ask`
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
  onSave(): void;
  /** The element's effective locale, for the table's numbers. */
  locale: string;
}

const MAX_QUESTION = 512;
const VIEW_CONTEXT_BYTES = 6144;

/** Integer columns whose name reads as an identifier, a year or a code keep their digits ungrouped. */
const UNGROUPED = /(^|[^a-z])(id|year|code|zip)s?$|^(id|year|code)([^a-z]|$)/i;

/** Fraction digits a finite number shows, capped at 2. */
function fractionDigits(value: number): number {
  if (!Number.isFinite(value) || Number.isInteger(value)) return 0;
  return Math.min(2, (String(value).split('.')[1] ?? '').length || 2);
}

/**
 * Format the numbers of a column for `locale`, every cell with the column's own fraction digits (at
 * most 2) so the decimals line up; a column is numeric when every filled cell is a number.
 */
function columnFormat(table: LiveDataTable, index: number, locale: string): Intl.NumberFormat | undefined {
  const values = table.rows.map(row => row[index]).filter(value => value !== null && value !== '');
  if (!values.length || !values.every(value => typeof value === 'number')) return undefined;
  const digits = Math.max(...values.map(value => fractionDigits(value as number)));
  const ungrouped = UNGROUPED.test(table.columns[index] ?? '') && digits === 0;
  return new Intl.NumberFormat(locale || undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: !ungrouped });
}

function renderTable(table: LiveDataTable, locale: string, t: LiveTranslate): TemplateResult {
  const formats = table.columns.map((_, i) => columnFormat(table, i, locale));
  const caption = table.caption ?? table.title;
  return html`<div part="data" class="data" tabindex="0" role="region" aria-label=${caption || t('liveCanvas')}>
    <table>
      ${caption ? html`<caption>${caption}</caption>` : nothing}
      <thead><tr>${table.columns.map((column, i) => html`<th scope="col" ?data-numeric=${formats[i] !== undefined}>${column}</th>`)}</tr></thead>
      <tbody>${table.rows.map(row => html`<tr>${row.map((value, i) => {
        const format = formats[i];
        return format && typeof value === 'number'
          ? html`<td data-numeric>${format.format(value)}</td>`
          : html`<td>${value === null ? '' : String(value)}</td>`;
      })}</tr>`)}</tbody>
    </table>
  </div>`;
}

/** The canvas: heading, save and export buttons, generated view, then the data canvas. */
export function renderCanvas(o: CanvasOptions): TemplateResult {
  const empty = !o.view && !o.data;
  return html`<section part="canvas" class="canvas" aria-label=${o.t('liveCanvas')}>
    <div class="canvas-header">
      <h2 class="canvas-title">${o.title || o.t('liveCanvas')}</h2>
      ${o.metrics ? html`<span part="metrics" class="metrics">${o.metrics}</span>` : nothing}
      <div class="canvas-actions">
        ${o.view ? html`<lr-button size="s" appearance="outlined" part="save" data-action="save" @click=${() => o.onSave()}>${o.t('liveSaveDashboard')}</lr-button>` : nothing}
        <lr-export-button size="s" appearance="outlined" label=${o.t('liveExport')} ?disabled=${empty}
          .formats=${o.formats.map(format => (format === 'png' ? { formatId: 'png', label: 'PNG' } : format))} @lr-export-request=${o.onExport}></lr-export-button>
      </div>
    </div>
    ${o.provisional && o.view ? html`<p part="provisional" class="provisional" data-notice="provisional">${o.t('liveProvisional')}</p>` : nothing}
    ${empty ? html`<div class="canvas-empty"><slot name="empty"><p>${o.t(o.toolsOnly ? 'liveCanvasToolsEmpty' : 'liveCanvasEmpty')}</p></slot></div>` : nothing}
    ${o.view && !o.catalog ? html`<div class="view-pending" data-view-pending><lr-typing-indicator label=${o.t('liveWorking')}></lr-typing-indicator></div>` : nothing}
    ${o.view && o.catalog
      ? html`<lr-gen-view data-live-view .document=${o.view} .catalog=${o.catalog} recovery=${o.viewOptions.recovery ?? 'isolate'}
          ?legacy=${o.replay || o.viewOptions.legacy === true} .enabledActions=${o.viewOptions.enabledActions}
          .locale=${o.viewOptions.locale ?? ''} .viewStyles=${o.viewOptions.viewStyles ?? []} @lr-gen-action=${o.onAction} @lr-gen-ready=${o.onReady}></lr-gen-view>`
      : nothing}
    ${isTemplate(o.data) ? html`<div part="data" class="data">${o.data}</div>` : o.data ? renderTable(o.data, o.locale, o.t) : nothing}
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
