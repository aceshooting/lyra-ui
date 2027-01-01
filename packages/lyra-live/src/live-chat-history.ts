/**
 * The history panel of `<lr-live-chat>`: a dialog listing stored conversations (filterable by
 * mode), opening one back into the transcript and canvas, and deleting one after confirmation.
 * Escape and focus return come from `lr-dialog`, which (like the confirmation) loads on first use.
 */
import { html, nothing, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { html as staticHtml } from 'lit/static-html.js';
import { formatDate, formatNumber } from '@aceshooting/lyra-ui/utilities/format.js';
import type { LyraGenView } from '@aceshooting/lyra-gen/types.js';
import type { ConversationStore, HistoryRecord, HistorySummary } from './history.js';
import { ownString, valueOf, withFallbackStrings } from './live-chat-controls.js';
import { buttonTag, dialogTag, optionTag, selectTag, typingIndicatorTag } from './live-chat-tags.js';
import type { LiveStrings, LiveTranslate, LiveTurnView } from './live-chat-turns.js';
import type { LiveMessage } from './types.js';

const HISTORY_DIALOG_STRINGS = new WeakMap<object, { key: string; value: LiveStrings }>();
let confirmScopeSeq = 0;
/** How many conversations the panel lists. */
const MAX_ITEMS = 50;

const historyErrorCode = (error: unknown): string =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'forbidden' ? 'forbidden' : 'failed';

/** The history panel's mode filter; `''` lists every conversation. */
type LiveHistoryFilter = '' | 'byok' | 'hosted';

/** What the panel needs from the element. */
interface HistoryPanelOptions {
  t: LiveTranslate;
  strings: LiveStrings;
  open: boolean;
  loading: boolean;
  items: readonly HistorySummary[];
  /** Shown under the list when the store has more conversations. */
  limit: string | undefined;
  filter: LiveHistoryFilter;
  formatDate(iso: string): string;
  onClose(): void;
  onFilter(filter: LiveHistoryFilter): void;
  onOpen(conversationId: string): void;
  onDelete(conversationId: string): void;
}

function renderItem(item: HistorySummary, index: number, o: HistoryPanelOptions): TemplateResult {
  const promptId = `live-history-prompt-${index}`;
  return staticHtml`<li class="history-item">
    <button type="button" part="history-open" class="history-open" data-conversation=${item.conversationId} @click=${() => o.onOpen(item.conversationId)}>
      <span id=${promptId} class="history-prompt" dir="auto">${item.firstPrompt}</span>
      <span class="history-meta">${o.formatDate(item.updatedAt)} · ${item.provider}</span>
    </button>
    <${buttonTag} class="live-button" size="s" appearance="plain" data-delete=${item.conversationId} aria-describedby=${promptId} .strings=${o.strings} @click=${() => o.onDelete(item.conversationId)}>${o.t('liveHistoryDelete')}</${buttonTag}>
  </li>`;
}

/** The history dialog; rendered only while a store is available. */
function renderHistoryPanel(o: HistoryPanelOptions): TemplateResult {
  const onClose = (event: Event): void => {
    // Only the dialog's own close counts, not one bubbling out of the nested select.
    if (event.target === event.currentTarget) o.onClose();
  };
  const dialogStrings = withFallbackStrings(HISTORY_DIALOG_STRINGS, o.strings, {
    close: o.t('liveHistoryClose'),
  });
  return staticHtml`<${dialogTag} part="history" class="live-dialog history" label=${o.t('liveHistory')} .open=${o.open} .strings=${dialogStrings} @lr-hide=${onClose}>
    <${selectTag} class="live-select" size="s" data-control="history-filter" label=${o.t('liveHistoryFilter')} .value=${o.filter || 'all'} .strings=${o.strings}
      @lr-change=${(e: Event) => { const v = valueOf(e); o.onFilter(v === 'byok' || v === 'hosted' ? v : ''); }}>
      <${optionTag} value="all">${o.t('liveHistoryAll')}</${optionTag}>
      <${optionTag} value="byok">${o.t('liveModeBrowser')}</${optionTag}>
      <${optionTag} value="hosted">${o.t('liveModeServer')}</${optionTag}>
    </${selectTag}>
    ${o.loading
      ? staticHtml`<${typingIndicatorTag} class="working" label=${o.t('liveWorking')} .strings=${o.strings}></${typingIndicatorTag}>`
      : o.items.length
        ? html`<ul class="history-list">${repeat(o.items, item => item.conversationId, (item, i) => renderItem(item, i, o))}</ul>
          ${o.limit === undefined ? nothing : html`<p class="history-empty" data-notice="limit">${o.limit}</p>`}`
        : html`<p class="history-empty">${o.t('liveHistoryEmpty')}</p>`}
  </${dialogTag}>`;
}

/** A stored conversation rebuilt as transcript turns, neutral history and its latest dashboard. */
export interface RestoredConversation {
  turns: LiveTurnView[];
  messages: LiveMessage[];
  view: LyraGenView | undefined;
  title: string;
  /** The turn that drew `view`. */
  boardTurn: number | undefined;
}

/** Rebuild a conversation from its records; failed turns (no reply) keep only their prompt in the transcript. */
export function restoreConversation(records: readonly HistoryRecord[], firstId: number): RestoredConversation {
  const turns: LiveTurnView[] = [];
  const messages: LiveMessage[] = [];
  let view: LyraGenView | undefined;
  let title = '';
  let boardTurn: number | undefined;
  records.forEach((record, i) => {
    turns.push({ id: firstId + i, prompt: record.prompt, reply: record.reply, steps: [], status: 'done', usage: record.usage, usageSource: record.usageSource, ...(record.truncated ? { truncated: true } : {}) });
    if (record.outcome && record.outcome !== 'ok') return;
    messages.push({ role: 'user', parts: [{ type: 'text', text: record.prompt }] });
    if (record.reply) messages.push({ role: 'assistant', parts: [{ type: 'text', text: record.reply }] });
    const last = record.dashboards[record.dashboards.length - 1];
    if (last && typeof last.view === 'object' && last.view !== null && !Array.isArray(last.view)) {
      view = last.view as unknown as LyraGenView;
      title = last.title;
      boardTurn = firstId + i;
    }
  });
  return { turns, messages, view, title, boardTurn };
}

/** Hooks the element gives the history controller. */
export interface LiveHistoryOptions {
  t: LiveTranslate;
  strings(): LiveStrings;
  locale(): string;
  direction(): 'ltr' | 'rtl';
  store(): ConversationStore | undefined;
  /** True while a turn runs; opening a conversation then does nothing. */
  busy(): boolean;
  /** Names the conversation on screen and how far it got. */
  conversation(): string;
  onError(code: string): void;
  /** Show the stored conversation `conversationId`. */
  onRestore(records: HistoryRecord[], conversationId: string): void;
}

/** The history dialog's state and actions: list, filter, open and delete stored conversations. */
export class LiveHistoryController implements ReactiveController {
  private open = false;
  /** The dialog renders from the first `show()` on, so it loads only once wanted. */
  private shown = false;
  private loading = false;
  private items: HistorySummary[] = [];
  private more = false;
  private filter: LiveHistoryFilter = '';
  /** Track the latest list and read requests so earlier answers are ignored. */
  private lists = 0;
  private reading: { conversationId: string } | undefined;
  /** Ends with the store on screen, and with it a deletion that still waits for its confirmation. */
  private session = new AbortController();
  /** The store the list came from. */
  private listed: ConversationStore | undefined;

  constructor(private readonly host: ReactiveControllerHost & HTMLElement, private readonly o: LiveHistoryOptions) {
    host.addController(this);
  }

  /** Another store: nothing of the earlier one stays on screen, and its answers come too late. */
  hostUpdate(): void {
    const store = this.o.store();
    if (store === this.listed) return;
    this.listed = store;
    this.endSession();
    this.items = [];
    this.loading = false;
    // The host renders in this same update, so the new list is asked for right after it.
    if (this.open && store) {
      this.loading = true;
      void this.host.updateComplete.then(() => {
        if (this.open && this.listed === store) return this.load();
        return undefined;
      });
    }
  }

  hostDisconnected(): void {
    this.endSession();
    this.open = false;
    this.loading = false;
  }

  private endSession(): void {
    this.lists += 1;
    this.reading = undefined;
    this.session.abort();
    this.session = new AbortController();
  }

  /** Open the dialog and list the store. */
  show(): void {
    this.shown = true;
    this.set({ open: true });
    void this.load();
  }

  private set(patch: { open?: boolean; loading?: boolean }): void {
    Object.assign(this, patch);
    this.host.requestUpdate();
  }

  /** List the store; `quiet` keeps the current list on screen meanwhile. */
  private async load(quiet = false): Promise<void> {
    const store = this.o.store();
    if (!this.open || !store) return;
    const request = ++this.lists;
    if (!quiet) this.set({ loading: true });
    let items: HistorySummary[] | undefined;
    let failure: string | undefined;
    try {
      items = await store.list({ limit: MAX_ITEMS + 1, offset: 0, ...(this.filter ? { mode: this.filter } : {}) });
    } catch (error) {
      items = undefined;
      failure = historyErrorCode(error);
    }
    if (!this.open || request !== this.lists || this.o.store() !== store) return;
    this.more = (items?.length ?? 0) > MAX_ITEMS;
    this.items = items?.slice(0, MAX_ITEMS) ?? [];
    if (!items) this.o.onError(failure ?? 'failed');
    this.set({ loading: false });
  }

  /** Open an entry of `store`; an entry still on screen after the store changed does nothing. */
  private async openConversation(conversationId: string, store: ConversationStore): Promise<void> {
    if (this.o.store() !== store || this.o.busy()) return;
    const request = { conversationId };
    this.reading = request;
    const before = this.o.conversation();
    // Another entry was picked, the dialog was closed, or the conversation on screen went on: this one comes too late.
    const isCurrent = (): boolean => request === this.reading && this.o.store() === store && before === this.o.conversation() && !this.o.busy();
    try {
      const records = await store.read(conversationId);
      if (!isCurrent()) return;
      if (!records.length) {
        // Deleted meanwhile, for example in another tab: keep the conversation on screen, and list what is left.
        this.o.onError('failed');
        void this.load(true);
        return;
      }
      this.o.onRestore(records, conversationId);
      this.set({ open: false });
    } catch (error) {
      if (isCurrent()) this.o.onError(historyErrorCode(error));
    }
  }

  /** Delete an entry of `store`, never the one with the same id in a store that replaced it. */
  private async remove(conversationId: string, store: ConversationStore): Promise<void> {
    const { signal } = this.session;
    const ended = (): boolean => signal.aborted || !this.host.isConnected || this.o.store() !== store;
    if (this.o.store() !== store) return;
    const t = this.o.t;
    const cancelLabel = ownString(this.o.strings(), 'cancel') ?? t('liveSignInCancel');
    const doc = this.host.ownerDocument;
    const dir = this.o.direction();
    const locale = this.o.locale();
    const scopeClass = `lr-live-confirm-${++confirmScopeSeq}`;
    const Observer = doc.defaultView?.MutationObserver;
    let observer: MutationObserver | undefined;
    let confirmed = false;
    const dismiss = (): void => { doc.querySelector<HTMLElement & { close?(reason: string): unknown }>(`.${scopeClass}`)?.close?.('cancel'); };
    try {
      const { confirm } = await import('@aceshooting/lyra-ui/components/overlays/dialog/confirm.js');
      if (ended()) return;
      signal.addEventListener('abort', dismiss, { once: true });
      if (doc.body && Observer) {
        observer = new Observer(records => {
          for (const record of records) {
            for (const node of record.addedNodes) {
              if (node.nodeType !== 1) continue;
              const element = node as HTMLElement & { locale?: string };
              if (element.classList.contains(scopeClass)) {
                element.setAttribute('dir', dir);
                if (locale) {
                  element.setAttribute('lang', locale);
                  element.locale = locale;
                }
                observer?.disconnect();
                // It ended while the dialog was loading.
                if (ended()) dismiss();
                return;
              }
            }
          }
        });
        observer.observe(doc.body, { childList: true });
      }
      confirmed = await confirm({
        title: t('liveHistoryDeleteConfirm'),
        confirmLabel: t('liveHistoryDelete'),
        cancelLabel,
        variant: 'danger',
        className: scopeClass,
        ownerDocument: doc,
      });
    } catch {
      if (!ended()) this.o.onError('failed');
      return;
    } finally {
      signal.removeEventListener('abort', dismiss);
      observer?.disconnect();
    }
    if (!confirmed || ended()) return;
    // Discard a pending read of this entry, including one started while deletion was in flight.
    if (this.reading?.conversationId === conversationId) this.reading = undefined;
    try {
      await store.delete(conversationId);
      if (!ended() && this.reading?.conversationId === conversationId) this.reading = undefined;
    } catch (error) {
      if (!ended()) this.o.onError(historyErrorCode(error));
    }
    if (!ended()) await this.load(true);
  }

  private formatDate(iso: string): string {
    return formatDate(iso, this.o.locale(), { dateStyle: 'medium', timeStyle: 'short' }) ?? '';
  }

  /** Whether a store is available, so the panel can be opened. */
  get available(): boolean {
    return this.o.store() !== undefined;
  }

  /** The dialog once opened, or nothing without a store. */
  render(): TemplateResult | undefined {
    const store = this.o.store();
    if (!this.shown || !store) return undefined;
    return renderHistoryPanel({
      t: this.o.t,
      strings: this.o.strings(),
      open: this.open,
      loading: this.loading,
      items: this.items,
      limit: this.more ? this.o.t('treeLimit', { count: formatNumber(this.items.length, this.o.locale()) }) : undefined,
      filter: this.filter,
      formatDate: iso => this.formatDate(iso),
      onClose: () => {
        // The dialog reports its own close too, also the one the host's render asked for.
        if (!this.open) return;
        this.reading = undefined;
        this.set({ open: false });
      },
      onFilter: filter => {
        this.filter = filter;
        void this.load();
      },
      onOpen: id => void this.openConversation(id, store),
      onDelete: id => void this.remove(id, store),
    });
  }
}
