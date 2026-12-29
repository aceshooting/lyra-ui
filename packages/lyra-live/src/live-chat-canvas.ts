/**
 * The canvas side of `<lr-live-chat>`: the generated dashboard (`lr-gen-view`), the live dashboard
 * data area for tool results (save and export live in the top bar), the reader-edit context sent
 * with the next turn, and the `ask` action that fills the composer.
 */
import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { guard } from 'lit/directives/guard.js';
import { keyed } from 'lit/directives/keyed.js';
import type { DataExportHeadings } from '@aceshooting/lyra-gen/data-export.js';
import type { LyraGenViewStateSource } from '@aceshooting/lyra-gen/runtime.js';
import type { LyraGenAction, LyraGenCatalog, LyraGenNode, LyraGenRecoveryMode, LyraGenView } from '@aceshooting/lyra-gen/types.js';
import { genViewTag, typingIndicatorTag } from './live-chat-tags.js';
import { isTemplate } from './live-chat-tools.js';
import { isRecord, type LiveDataTable, type LiveStrings, type LiveTranslate } from './live-chat-turns.js';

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
  exportDisplayedView(): LyraGenView | undefined;
  exportHeadings?(): DataExportHeadings;
  elementForNode(nodeId: string): HTMLElement | undefined;
};

/** What the canvas needs from the element. */
export interface CanvasOptions {
  t: LiveTranslate;
  strings: LiveStrings;
  /** Changes with the conversation, which gets a view of its own: one keeps the highest revision it showed. */
  conversation: number;
  view: LyraGenView | undefined;
  title: string;
  /** Unset while `lr-gen-view` or the default catalog loads; the view then shows a placeholder. */
  catalog: LyraGenCatalog | undefined;
  viewOptions: LiveViewOptions;
  /** True when the shown view came from stored history. */
  replay: boolean;
  /** True while the shown view awaits the model's revision. */
  provisional: boolean;
  /** The live dashboard data area: a table or a host template. */
  data: LiveDataTable | TemplateResult | undefined;
  /** The localized render-time label of the latest view, when `with-metrics` is set. */
  metrics: string | undefined;
  /** Tools-only: the empty canvas asks for a tool run, not a question. */
  toolsOnly: boolean;
  onAction(event: CustomEvent<LyraGenAction>): void;
  onReady(event: Event): void;
  /** The host's cached number formatter. */
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string;
  /** The element's effective locale, for the table's numbers. */
  locale: string;
}

const MAX_QUESTION = 512;
/** One list for every render: the view renders its document again for a new one. */
const NO_STYLES: readonly CSSStyleSheet[] = [];
const VIEW_CONTEXT_BYTES = 6144;

/** Integer columns whose name reads as an identifier, a year or a code keep their digits ungrouped. */
const UNGROUPED = /(^|[^a-z])(id|year|code|zip)s?$|^(id|year|code)([^a-z]|$)/i;

/** Fraction digits a finite number shows, capped at 2. */
function fractionDigits(value: number): number {
  if (!Number.isFinite(value) || Number.isInteger(value)) return 0;
  return Math.min(2, (String(value).split('.')[1] ?? '').length || 2);
}

/**
 * Options for formatting a numeric column, every cell with the column's own fraction digits (at
 * most 2) so the decimals line up; a column is numeric when every filled cell is a number.
 */
function columnFormat(table: LiveDataTable, column: string, index: number): Intl.NumberFormatOptions | undefined {
  const values = table.rows.map(row => row[index]).filter(value => value !== null && value !== '');
  if (!values.length || !values.every(value => typeof value === 'number')) return undefined;
  const digits = Math.max(...values.map(value => fractionDigits(value as number)));
  const ungrouped = UNGROUPED.test(column) && digits === 0;
  return { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: !ungrouped };
}

/** What the table leaves out of a large result. */
function limitNotes(table: LiveDataTable, { formatNumber, t }: CanvasOptions): string[] {
  const note = (key: 'liveTableRowLimit' | 'liveTableColumnLimit', shown: number, total = shown): string[] =>
    total > shown ? [t(key, { shown: formatNumber(shown), total: formatNumber(total) })] : [];
  return [...note('liveTableRowLimit', table.rows.length, table.limited?.rows), ...note('liveTableColumnLimit', table.columns.length, table.limited?.columns)];
}

function renderTable(table: LiveDataTable, options: CanvasOptions): TemplateResult {
  const { t, formatNumber } = options;
  const formats = table.columns.map((column, i) => columnFormat(table, column, i));
  const caption = table.caption ?? table.title;
  return html`<div part="data" class="data" tabindex="0" role="region" aria-label=${caption || t('liveCanvas')}>
    <table>
      ${caption ? html`<caption>${caption}</caption>` : nothing}
      <thead><tr>${table.columns.map((column, i) => html`<th scope="col" ?data-numeric=${formats[i] !== undefined}>${column}</th>`)}</tr></thead>
      <tbody>${table.rows.map(row => html`<tr>${row.map((value, i) => {
        const format = formats[i];
        return format && typeof value === 'number'
          ? html`<td data-numeric>${formatNumber(value, format)}</td>`
          : html`<td>${value === null ? '' : String(value)}</td>`;
      })}</tr>`)}</tbody>
    </table>
    ${limitNotes(table, options).map(note => html`<p class="status" data-notice="limit">${note}</p>`)}
  </div>`;
}

/** The canvas: heading, generated view, then the live dashboard data area. */
export function renderCanvas(o: CanvasOptions): TemplateResult {
  const { data, viewOptions } = o;
  const empty = !o.view && !data;
  return html`<section part="canvas" class="canvas" aria-label=${o.t('liveCanvas')}>
    <div class="canvas-header">
      <h2 class="canvas-title" tabindex="-1">${o.title || o.t('liveCanvas')}</h2>
      ${o.metrics ? html`<span part="metrics" class="metrics">${o.metrics}</span>` : nothing}
    </div>
    ${o.provisional && o.view ? html`<p part="provisional" class="provisional" data-notice="provisional">${o.t('liveProvisional')}</p>` : nothing}
    ${empty ? html`<div class="canvas-empty"><slot name="empty"><p>${o.t(o.toolsOnly ? 'liveCanvasToolsEmpty' : 'liveCanvasEmpty')}</p></slot></div>` : nothing}
    ${o.view && !o.catalog ? staticHtml`<div class="view-pending" data-view-pending><${typingIndicatorTag} class="working" label=${o.t('liveWorking')} .strings=${o.strings}></${typingIndicatorTag}></div>` : nothing}
    ${o.view && o.catalog
      ? keyed(o.conversation, staticHtml`<${genViewTag} data-live-view .document=${o.view} .catalog=${o.catalog} recovery=${viewOptions.recovery ?? 'isolate'}
          ?legacy=${o.replay || viewOptions.legacy === true} .enabledActions=${viewOptions.enabledActions}
          .locale=${viewOptions.locale ?? ''} .strings=${o.strings} .viewStyles=${viewOptions.viewStyles ?? NO_STYLES} @lr-gen-action=${o.onAction} @lr-gen-ready=${o.onReady}></${genViewTag}>`)
      : nothing}
    ${isTemplate(data) ? html`<div part="data" class="data">${data}</div>` : data ? guard([data, o.locale, o.t('liveCanvas'), o.t('liveTableRowLimit'), o.t('liveTableColumnLimit')], () => renderTable(data, o)) : nothing}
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

const MAX_COUNTED_NODES = 50_000;

/** Number of nodes in a view, reported with `lr-live-turn`. */
export function countNodes(view: LyraGenView | undefined): number {
  if (!isRecord(view) || !isRecord(view['root'])) return 0;
  let count = 0;
  const stack: LyraGenNode[] = [view['root'] as unknown as LyraGenNode];
  for (let node = stack.pop(); node && count < MAX_COUNTED_NODES; node = stack.pop()) {
    count += 1;
    const children = (node as unknown as Record<string, unknown>)['children'];
    if (Array.isArray(children)) {
      for (let i = 0; i < children.length && stack.length + count < MAX_COUNTED_NODES; i += 1) {
        const child = children[i];
        if (isRecord(child)) stack.push(child as unknown as LyraGenNode);
      }
    }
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
  const { createModelContext } = await import('./live-chat-reader-context.js');
  const context = createModelContext(view, { catalog, maxBytes: VIEW_CONTEXT_BYTES });
  return context.ok ? JSON.stringify(context.value) : undefined;
}
