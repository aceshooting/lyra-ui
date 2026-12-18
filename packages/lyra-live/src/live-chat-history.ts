/**
 * The history panel of `<lr-live-chat>`: a dialog listing stored conversations (filterable by
 * mode), opening one back into the transcript and canvas, and deleting one after confirmation.
 * Escape and focus return come from `lr-dialog`.
 */
import { html, type TemplateResult } from 'lit';
import type { LyraGenView } from '@aceshooting/lyra-gen/types.js';
import type { HistoryRecord, HistorySummary } from './history.js';
import type { LiveTranslate, LiveTurnView } from './live-chat-turns.js';
import type { LiveMessage } from './types.js';

/** The history panel's mode filter; `''` lists every conversation. */
export type LiveHistoryFilter = '' | 'byok' | 'hosted';

/** What the panel needs from the element. */
export interface HistoryPanelOptions {
  t: LiveTranslate;
  open: boolean;
  loading: boolean;
  items: readonly HistorySummary[];
  filter: LiveHistoryFilter;
  formatDate(iso: string): string;
  onClose(): void;
  onFilter(filter: LiveHistoryFilter): void;
  onOpen(conversationId: string): void;
  onDelete(conversationId: string): void;
}

const valueOf = (event: Event): string => String((event.currentTarget as { value?: unknown }).value ?? '');

function renderItem(item: HistorySummary, o: HistoryPanelOptions): TemplateResult {
  return html`<li class="history-item">
    <button type="button" class="history-open" data-conversation=${item.conversationId} @click=${() => o.onOpen(item.conversationId)}>
      <span class="history-prompt">${item.firstPrompt}</span>
      <span class="history-meta">${o.formatDate(item.updatedAt)} · ${item.provider}</span>
    </button>
    <lr-button size="s" appearance="plain" data-delete=${item.conversationId} @click=${() => o.onDelete(item.conversationId)}>${o.t('liveHistoryDelete')}</lr-button>
  </li>`;
}

/** The history dialog; rendered only while a store is available. */
export function renderHistoryPanel(o: HistoryPanelOptions): TemplateResult {
  const onClose = (event: Event): void => {
    // Only the dialog's own close counts, not one bubbling out of the nested select.
    if (event.target === event.currentTarget) o.onClose();
  };
  return html`<lr-dialog part="history" class="history" label=${o.t('liveHistory')} .open=${o.open} @lr-after-hide=${onClose}>
    <lr-select size="s" data-control="history-filter" label=${o.t('liveHistoryFilter')} .value=${o.filter || 'all'}
      @lr-change=${(e: Event) => { const v = valueOf(e); o.onFilter(v === 'byok' || v === 'hosted' ? v : ''); }}>
      <lr-option value="all">${o.t('liveHistoryAll')}</lr-option>
      <lr-option value="byok">${o.t('liveModeBrowser')}</lr-option>
      <lr-option value="hosted">${o.t('liveModeServer')}</lr-option>
    </lr-select>
    ${o.loading
      ? html`<lr-typing-indicator label=${o.t('liveWorking')}></lr-typing-indicator>`
      : o.items.length
        ? html`<ul class="history-list">${o.items.map(item => renderItem(item, o))}</ul>`
        : html`<p class="history-empty">${o.t('liveHistoryEmpty')}</p>`}
  </lr-dialog>`;
}

/** A stored conversation rebuilt as transcript turns, neutral history and its latest dashboard. */
export interface RestoredConversation {
  turns: LiveTurnView[];
  messages: LiveMessage[];
  view: LyraGenView | undefined;
  title: string;
}

/** Rebuild a conversation from its records; failed turns (no reply) keep only their prompt in the transcript. */
export function restoreConversation(records: readonly HistoryRecord[], firstId: number): RestoredConversation {
  const turns: LiveTurnView[] = [];
  const messages: LiveMessage[] = [];
  let view: LyraGenView | undefined;
  let title = '';
  records.forEach((record, i) => {
    turns.push({ id: firstId + i, prompt: record.prompt, reply: record.reply, steps: [], status: 'done', usage: record.usage, usageSource: record.usageSource });
    if (record.outcome && record.outcome !== 'ok') return;
    messages.push({ role: 'user', parts: [{ type: 'text', text: record.prompt }] });
    if (record.reply) messages.push({ role: 'assistant', parts: [{ type: 'text', text: record.reply }] });
    const last = record.dashboards[record.dashboards.length - 1];
    if (last && typeof last.view === 'object' && last.view !== null && !Array.isArray(last.view)) {
      view = last.view as unknown as LyraGenView;
      title = last.title;
    }
  });
  return { turns, messages, view, title };
}
