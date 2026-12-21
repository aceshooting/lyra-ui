import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { AnnouncementSinkController } from '@aceshooting/lyra-ui/utilities/announcer.js';
import type { LyraGenReady } from '@aceshooting/lyra-gen/gen-view.class.js';
import type { LyraGenAction, LyraGenCatalog, LyraGenView } from '@aceshooting/lyra-gen/types.js';
import type { LiveModelInfo } from './connector.js';
import type { ConversationStore, HistoryRecord } from './history.js';
import type { LiveKeyStorage } from './key-storage.js';
import { askQuestion, countNodes, EXPORT_FORMATS, readerContext, renderCanvas, type LiveExportFormat, type LiveViewElement, type LiveViewOptions } from './live-chat-canvas.js';
import { pickSelection, renderComposer, renderNotices, renderSettings, type ControlsOptions, type LiveChatMode } from './live-chat-controls.js';
import { LiveAuthController } from './live-chat-auth.js';
import { LiveSettingsController } from './live-chat-settings.js';
import { buildTransport, createKeys, defineRendered, lazyHttpStore, loadDefaultCatalog, loadGenView } from './live-chat-lazy.js';
import { LiveHistoryController, restoreConversation } from './live-chat-history.js';
import { choiceTarget, isScripted, isShownNavigation, navigationView, renderChips, scriptedMessages, scriptedNav, ScriptedFocusLink } from './live-chat-scripted.js';
import { HeaderSize, renderHeader } from './live-chat-header.js';
import { boundedContext, isTemplate, runLiveTool, toolCanvas, type LiveQuickTool, type LiveToolResultView, type LiveToolStep } from './live-chat-tools.js';
import { applyTurnEvent, isConversationId, isRecord, newConversationId, renderTranscript, type LiveDataTable, type LiveTranslate, type LiveTurnView } from './live-chat-turns.js';
import { styles } from './live-chat.styles.js';
import { LIVE_ERROR_KEYS, LYRA_LIVE_STRINGS, type LyraLiveStringKey } from './localization.js';
import type { LivePresetId } from './providers.js';
import type { LiveTool, LiveToolResult } from './tools.js';
import type { LiveProviderConfig, LiveSendRequest, LiveTransport, LiveTransportConfig } from './transports.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveMessage, LiveUsage, LiveUsageSource, LiveWireEvent } from './types.js';

export type { LiveChatMode } from './live-chat-controls.js';
export type { LiveExportFormat, LiveViewElement, LiveViewOptions } from './live-chat-canvas.js';
export type { LiveQuickTool, LiveToolResultView, LiveToolStep } from './live-chat-tools.js';

/** Where a sent prompt came from: typed, an example or scripted chip, or an `ask` action. */
export type LivePromptSource = 'composer' | 'example' | 'ask';

/** `lr-live-turn` detail: one finished turn. Never carries prompt text or a key. */
export interface LiveTurnDetail {
  usage: LiveUsage;
  usageSource: LiveUsageSource;
  provider: string;
  model: string;
  /** Wall time of the turn in milliseconds. */
  ms: number;
  /** Nodes in the turn's latest dashboard; 0 when the turn drew none. */
  components: number;
  costUsd?: number;
  turnsLeft?: number;
}

export interface LyraLiveChatEventMap {
  'lr-live-turn': CustomEvent<LiveTurnDetail>;
  'lr-live-dashboard': CustomEvent<{ title: string; view: LyraGenView; provisional: boolean }>;
  'lr-live-tool': CustomEvent<LiveToolStep>;
  'lr-live-export': CustomEvent<{ format: LiveExportFormat }>;
  'lr-live-save': CustomEvent<{ title: string; view: LyraGenView }>;
  'lr-live-error': CustomEvent<{ code: LiveErrorCode | (string & {}) }>;
  'lr-live-unauthorized': CustomEvent<undefined>;
  'lr-live-mode-change': CustomEvent<{ mode: LiveChatMode }>;
  'lr-live-prompt': CustomEvent<{ source: LivePromptSource }>;
}

type Phase = 'idle' | 'loading' | 'unauthorized' | 'error';
type Composer = HTMLElement & { value: string };

const MODES: readonly LiveChatMode[] = ['scripted', 'browser', 'server'];
const MAX_PROMPT = 4000;
const MAX_ERROR_TEXT = 500;
const TRANSPORT_INPUTS = ['mode', 'transport', 'endpoint', 'providers', 'baseUrls', 'anthropicVersion', 'catalog', 'tools', 'history', 'storageNamespace', 'fetch', 'system'] as const;

/**
 * `<lr-live-chat>` — a chat beside a live dashboard canvas, in three modes: `scripted` (a host
 * `scriptedTransport` answers from a choice tree), `browser` (bring your own key; the agent loop runs
 * in the page and loads on first use) and `server` (a `lyra-live/1` server at `endpoint` holds the
 * keys). The top bar holds the mode switch and icon actions; the composer holds the pickers.
 * Scripted choices end the transcript. Sign-in is a modal dialog around the `auth` slot. Keys live
 * only in session (after "remember", local) storage and the connector, never in DOM, events or history. Errors show localized text for their code only. A
 * failed or stopped turn puts its prompt back; `retry()` resends it (re-reading the configuration
 * after a 401).
 *
 * @summary Chat that builds Lyra UI dashboards with a scripted, bring-your-own-key or hosted model.
 * @event {CustomEvent<LiveTurnDetail>} lr-live-turn - A turn finished: usage, provider, model, duration, dashboard size.
 * @event {CustomEvent<{ title: string; view: LyraGenView; provisional: boolean }>} lr-live-dashboard - A dashboard is shown; `provisional` while the model revises it.
 * @event {CustomEvent<LiveToolStep>} lr-live-tool - A tool step finished, in a turn or through `runTool()`: `{ name, input, result }`.
 * @event {CustomEvent<{ format: LiveExportFormat }>} lr-live-export - The reader asked for an export; cancel it to export yourself.
 * @event {CustomEvent<{ title: string; view: LyraGenView }>} lr-live-save - Save dashboard was pressed; cancel it to store the view yourself instead of the JSON download.
 * @event {CustomEvent<{ code: string }>} lr-live-error - A turn or the configuration failed; `code` is a `LiveErrorCode` or a host code.
 * @event {CustomEvent<undefined>} lr-live-unauthorized - The server answered 401/403; show a login, then call `retry()`.
 * @event {CustomEvent<{ mode: LiveChatMode }>} lr-live-mode-change - The user picked another mode.
 * @event {CustomEvent<{ source: LivePromptSource }>} lr-live-prompt - A prompt was sent: composer, example chip or `ask` action.
 * @slot auth - Login content, shown in the sign-in dialog while the server requires sign-in.
 * @slot empty - Replaces the empty-canvas message.
 * @slot header-start - A title or logo at the start of the top bar.
 * @slot header-end - Extra controls at the end of the top bar.
 * @slot notice - Extra notices under the provider notices.
 * @csspart header - The top bar.
 * @csspart modes - The mode switch, when two or more modes are offered.
 * @csspart settings-dialog - The settings dialog.
 * @csspart settings - The settings dialog's key controls.
 * @csspart notices - The notices above the composer.
 * @csspart conversation - The chips, transcript, notices and composer column.
 * @csspart canvas - The dashboard canvas.
 * @csspart composer - The message composer.
 * @csspart pickers - The provider, model and effort pickers.
 * @csspart data-note - The line under the composer naming the provider.
 * @csspart history - The history dialog.
 * @csspart history-open - A history entry's open button.
 * @csspart scripted-nav - Scripted mode: Back and Start over in the top bar.
 * @csspart auth-dialog - The modal sign-in dialog.
 * @csspart auth - The sign-in prompt and `auth` slot inside the sign-in dialog.
 * @csspart auth-prompt - After Cancel without scripted mode: the notice and the button that reopens sign-in.
 * @csspart save - The Save dashboard icon button, shown with a dashboard.
 * @csspart more - Narrow top bar: the More menu (Save, Export, History).
 * @csspart error - The error alert and its retry button.
 * @csspart provisional - The "being revised" hint over a provisional dashboard.
 * @cssprop [--lr-live-chat-block-size=var(--lr-size-36rem)] - Block size of the element.
 * @cssprop [--lr-live-chat-intrinsic-inline-size=var(--lr-size-20rem)] - Intrinsic inline size.
 * @cssprop [--lr-live-chat-message-gap=var(--lr-space-m)] - Space between messages in the conversation.
 * @cssprop [--lr-live-chat-divider-gap=var(--lr-space-m)] - Space between each pane and divider.
 * @cssprop [--lr-live-chat-radius=max(var(--lr-radius-container),var(--lr-size-0-75rem))] - Tool step and table corners.
 * @cssprop [--lr-live-chat-bubble-radius=max(var(--lr-radius-container),var(--lr-size-1-25rem))] - Corners of message bubbles.
 * @cssprop [--lr-live-chat-assistant-bubble-bg=var(--lr-color-neutral-fill-quiet)] - Reply bubble fill; `transparent` unboxes replies.
 * @cssprop [--lr-live-chat-composer-radius=max(var(--lr-radius-container),var(--lr-size-1-5rem))] - Corners of the composer.
 */
export class LyraLiveChatElement extends LyraElement<LyraLiveChatEventMap> {
  static override styles = [LyraElement.styles, styles];
  /** @internal Scoped English defaults for this companion. */
  protected static readonly defaultStrings = LYRA_LIVE_STRINGS;

  /** Where turns go: `scripted`, `browser` (bring your own key) or `server`. Other values act as `scripted`. */
  @property({ reflect: true }) mode: LiveChatMode = 'scripted';
  /** Modes the user may switch between; a mode picker appears when two or more are listed. */
  @property({ attribute: false }) modes: LiveChatMode[] = [];
  /** A transport for the mode it declares (required for `scripted`); `browser` and `server` build one otherwise. */
  @property({ attribute: false }) transport?: LiveTransport;
  /** Server mode: the `lyra-live/1` base URL, for example `/api/assistant`. */
  @property() endpoint = '';
  /** Browser mode: the provider presets offered, first is the default. Empty offers the transport's defaults. */
  @property({ attribute: false }) providers: LivePresetId[] = [];
  /** Browser mode: base URL per preset (required for `custom`; moves a local server off its default port). */
  @property({ attribute: false }) baseUrls: Partial<Record<LivePresetId, string>> = {};
  /** Browser mode: the `anthropic-version` header value, required when `anthropic` is offered. */
  @property({ attribute: 'anthropic-version' }) anthropicVersion = '';
  /** Catalog for generated dashboards; unset loads lyra-gen's `liveDashboardCatalog` on first use. */
  @property({ attribute: false }) catalog?: LyraGenCatalog;
  /** Browser mode: host tools the model may call; also what `runTool()` runs outside server mode. */
  @property({ attribute: false }) tools: LiveTool[] = [];
  /** Conversation store. Browser mode appends turns (with a notice); any mode lists it in the history panel. */
  @property({ attribute: false }) history?: ConversationStore;
  /** Hide the history panel, for a store the reader may append to but not list. */
  @property({ type: Boolean, attribute: 'hide-history' }) hideHistory = false;
  /** Browser mode: the system prompt; default `buildLiveSystemPrompt(catalog)`. */
  @property({ attribute: false }) system?: string;
  /** Example prompts shown as chips before the first turn. */
  @property({ attribute: false }) examples: string[] = [];
  /** Prefix of the key storage entries. */
  @property({ attribute: 'storage-namespace' }) storageNamespace = 'lyra-live';
  /** Offer "remember on this device" for keys (local storage); off keeps keys for the tab only. */
  @property({ type: Boolean, attribute: 'remember-key', reflect: true }) rememberKey = false;
  /** Options for the canvas `lr-gen-view` (`recovery` defaults to `isolate`). */
  @property({ attribute: false }) viewOptions: LiveViewOptions = {};
  /** View action whose `question` (at most 512 characters) fills the composer; never sent automatically. */
  @property({ attribute: 'ask-action' }) askAction = 'ask';
  /** Host data sent with every turn as `context` (at most 4 KiB as JSON), such as a period. */
  @property({ attribute: false }) requestContext?: JsonValue;
  /** Localize host error codes; undefined falls back to the built-in text. */
  @property({ attribute: false }) errorText?: (code: string) => string | undefined;
  /** Show the last dashboard's render time. */
  @property({ type: Boolean, attribute: 'show-metrics', reflect: true }) showMetrics = false;
  /** Hide token usage. */
  @property({ type: Boolean, attribute: 'hide-usage', reflect: true }) hideUsage = false;
  /** Display name of a tool in steps, status and captions; undefined keeps its name. */
  @property({ attribute: false }) toolLabel?: (name: string) => string | undefined;
  /** Renders a finished tool step on the canvas: a view, a template, or undefined for the default table. */
  @property({ attribute: false }) toolResultView?: LiveToolResultView;
  /** Tools offered as chips that call `runTool()`; with a tools-only server they replace the composer. */
  @property({ attribute: false }) quickTools: LiveQuickTool[] = [];
  /** Formats the export button offers: `csv`, `json` (the tables) and `png` (the first chart). */
  @property({ attribute: false }) exportFormats: LiveExportFormat[] = ['csv'];
  /** The fetch used by the built transports, the server history store and `runTool()`. */
  @property({ attribute: false }) fetch?: typeof fetch;

  @state() private config?: LiveTransportConfig;
  @state() private phase: Phase = 'idle';
  @state() private providerId = '';
  @state() private modelId = '';
  @state() private effort: LiveEffort | '' = '';
  @state() private turns: LiveTurnView[] = [];
  @state() private view?: LyraGenView;
  @state() private viewTitle = '';
  @state() private replay = false;
  @state() private data?: LiveDataTable | TemplateResult;
  @state() private provisional = false;
  @state() private notSaved?: LyraLiveStringKey;
  @state() private busy = false;
  @state() private errorCode?: string;
  /** Render time of the latest dashboard in milliseconds, when `show-metrics` is set. */
  @state() private renderMs?: number;
  /** `liveDashboardCatalog`, once loaded for a host that set no `catalog`. */
  @state() private defaultCatalog?: LyraGenCatalog;
  /** Whether `lr-gen-view` is registered. */
  @state() private viewLoaded = false;

  private readonly announcer = new AnnouncementSinkController(this);
  private messages: LiveMessage[] = [];
  /** Unset until the first turn; a stateful server supplies it in `start`. */
  private conversationId?: string;
  private pending?: { prompt: string; source: LivePromptSource };
  private promptSource: LivePromptSource = 'composer';
  private turnController?: AbortController;
  private configController?: AbortController;
  private configLoad?: Promise<void>;
  private built?: LiveTransport;
  private keys?: LiveKeyStorage;
  private configStale = true;
  private generation = 0;
  private nextTurnId = 1;
  private renderStarted?: number;
  private viewLoading = false;
  /** The conversation (`generation`) whose view parts failed to load; retried after a reset. */
  private viewFailed?: number;
  private readonly focusLink = new ScriptedFocusLink();

  private readonly t: LiveTranslate = (key, values) => this.localize(key, undefined, values);
  private readonly headerSize = new HeaderSize(this);
  private readonly historyPanel = new LiveHistoryController(this, {
    t: this.t,
    locale: () => this.effectiveLocale,
    store: () => (this.hideHistory ? undefined : this.store),
    busy: () => this.busy,
    onError: code => this.showError(code),
    onRestore: (records, id) => this.restore(records, id),
  });
  private readonly settings = new LiveSettingsController(this, {
    t: this.t,
    keys: () => this.keys,
    provider: () => ({ id: this.providerId, keyRequired: this.activeMode === 'browser' && this.provider?.keyRequired === true }),
    offerRemember: () => this.rememberKey,
    reload: () => void this.loadConfig(),
  });
  private readonly auth = new LiveAuthController(this, {
    t: this.t,
    required: () => this.phase === 'unauthorized',
    fallBack: () => {
      if (!this.modes.includes('scripted') || this.activeMode === 'scripted') return false;
      this.phase = 'idle';
      this.onMode('scripted');
      return true;
    },
  });

  /** Stop the running turn; its prompt returns to the composer. */
  stop(): void {
    this.turnController?.abort();
  }

  /** Start a new conversation: stop any turn, clear the transcript, canvas and pending prompt. */
  reset(): void {
    this.clearConversation();
    const transport = this.currentTransport();
    if (isScripted(transport) && transport.restart) void transport.restart().catch(() => undefined);
  }

  private clearConversation(): void {
    this.generation += 1;
    this.turnController?.abort();
    this.turnController = undefined;
    this.busy = false;
    this.turns = [];
    this.messages = [];
    this.view = undefined;
    this.viewTitle = '';
    this.replay = false;
    this.data = undefined;
    this.provisional = false;
    this.notSaved = undefined;
    this.renderMs = undefined;
    this.errorCode = undefined;
    this.pending = undefined;
    this.conversationId = undefined;
  }

  /** Show `view` on the canvas as a live (not replayed) dashboard; undefined empties the canvas. */
  private showView(view: LyraGenView | undefined, title: string, provisional = false): void {
    this.view = view;
    this.viewTitle = title;
    this.replay = false;
    this.provisional = provisional;
    this.renderStarted = performance.now();
  }

  /**
   * Scripted mode: undo the latest choice (`back`) or return to the first step (`restart`) and show
   * that step. Back drops the undone exchange from the transcript; Start over clears it.
   */
  private async navigateScripted(kind: 'back' | 'restart'): Promise<void> {
    const transport = this.currentTransport();
    const navigate = isScripted(transport) ? (kind === 'back' ? transport.back : transport.restart) : undefined;
    if (!isScripted(transport) || !navigate || this.busy) return;
    if (kind === 'restart') this.clearConversation();
    const generation = this.generation;
    const controller = new AbortController();
    this.turnController = controller;
    this.busy = true;
    const outcome: unknown = await navigate.call(transport, controller.signal).catch(() => ({ ok: false, code: 'failed' }));
    if (generation !== this.generation) return;
    if (this.turnController === controller) this.turnController = undefined;
    this.busy = false;
    if (!isShownNavigation(outcome)) {
      const code = (outcome as { code?: unknown } | undefined)?.code;
      if (code !== 'aborted') this.showError(typeof code === 'string' ? code : 'failed');
      return;
    }
    if (kind === 'back') this.turns = this.turns.slice(0, -1);
    this.messages = scriptedMessages(this.turns);
    this.errorCode = undefined;
    this.pending = undefined;
    this.data = undefined;
    const view = navigationView(outcome.view);
    this.showView(view || undefined, outcome.title);
    if (view) return;
    // An empty step reports no render for the focus link; its first choice takes the focus.
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLElement>('.chips')?.focus();
  }

  /** Re-read the configuration after a failure or sign-in, then resend the prompt that did not go through. */
  retry(): void {
    void (async () => {
      if (this.phase !== 'idle' || !this.config) await this.loadConfig();
      if (this.phase === 'unauthorized') return;
      const pending = this.pending;
      if (pending && !this.busy) await this.runTurn(pending.prompt, pending.source);
    })();
  }

  /**
   * Run one host tool without a model and show its result in the data canvas (see `toolResultView`).
   * Server mode posts `{ name, input, context }` to `{endpoint}/tools`; other modes run the matching
   * entry of `tools`. Failures resolve with `isError: true` and an error code as `output`.
   */
  async runTool(name: string, input: JsonValue): Promise<LiveToolResult> {
    const endpoint = this.activeMode === 'server' ? this.endpoint : '';
    const context = boundedContext(this.requestContext, this.config?.limits?.maxContextBytes);
    const result = endpoint && context === false
      ? { output: 'context-too-large', isError: true }
      : await runLiveTool(name, input, { endpoint, ...(this.fetch ? { fetch: this.fetch } : {}), ...(context === false || context === undefined ? {} : { context }), tools: this.tools, conversation: this.messages });
    const code = typeof result.output === 'string' ? result.output : 'failed';
    if (!result.isError) this.toolDone({ name, input, result: result.output });
    else if (code === 'unauthorized') this.unauthorized();
    else this.showError(code);
    return result;
  }

  /** Report a finished tool step and put its result on the canvas. */
  private toolDone(step: LiveToolStep): void {
    this.emit('lr-live-tool', step);
    const title = this.label(step.name);
    const shown = toolCanvas(step, this.toolResultView, title);
    if (shown && 'view' in shown) this.showView(shown.view, title);
    else if (shown) this.data = shown.data;
  }

  private label(name: string): string {
    const own = this.toolLabel?.(name);
    return typeof own === 'string' && own.trim() ? own : name;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.configStale = true;
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.configController?.abort();
    this.turnController?.abort();
    this.focusLink.disconnect();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (TRANSPORT_INPUTS.some(key => changed.has(key))) {
      this.built = undefined;
      if (changed.has('storageNamespace') || changed.has('mode')) this.keys = undefined;
      this.configStale = true;
    }
    if (this.view && (!this.viewLoaded || !this.viewCatalog)) this.loadView();
    this.settings.promptForKey(this.settings.keyState());
  }

  /** The host's catalog, else the default once loaded. */
  private get viewCatalog(): LyraGenCatalog | undefined {
    return this.catalog ?? this.defaultCatalog;
  }

  /** The host's catalog, else the default catalog, loaded on first use. */
  private async resolveCatalog(): Promise<LyraGenCatalog> {
    if (this.catalog) return this.catalog;
    this.defaultCatalog ??= await loadDefaultCatalog();
    return this.defaultCatalog;
  }

  /** Load what a shown dashboard needs (a placeholder until then); a stale conversation's failure stays silent. */
  private loadView(): void {
    const generation = this.generation;
    if (this.viewLoading || this.viewFailed === generation) return;
    this.viewLoading = true;
    void Promise.all([loadGenView(), this.resolveCatalog()]).then(
      () => { this.viewLoaded = true; },
      () => {
        this.viewFailed = generation;
        if (generation === this.generation) this.showError('failed');
      },
    ).finally(() => { this.viewLoading = false; });
  }

  protected override updated(): void {
    defineRendered(this.renderRoot);
    if (this.configStale && this.isConnected) void this.loadConfig();
    const transport = this.currentTransport();
    const conversation = isScripted(transport) ? transport.conversation : undefined;
    if (this.isConnected) this.focusLink.sync(conversation, this.liveView, this, choiceId => choiceTarget(this.renderRoot, choiceId));
  }

  private get activeMode(): LiveChatMode {
    return MODES.includes(this.mode) ? this.mode : 'scripted';
  }

  private currentTransport(): LiveTransport | undefined {
    if (this.transport?.mode === this.activeMode) return this.transport;
    return this.built;
  }

  /** The transport for the current mode, building the browser or server one on first use. */
  private async resolveTransport(): Promise<LiveTransport | undefined> {
    const mode = this.activeMode;
    if (mode === 'browser') this.keys ??= await createKeys(this.storageNamespace);
    const own = this.currentTransport();
    if (own) return own;
    this.built = await buildTransport(mode, this, this.keys, () => this.resolveCatalog());
    return this.built;
  }

  private loadConfig(): Promise<void> {
    this.configLoad = this.readConfig();
    return this.configLoad;
  }

  /** Wait out an in-flight configuration read, so a turn sees the server limits. */
  private async configSettled(): Promise<void> {
    for (let load: Promise<void> | undefined; load !== this.configLoad;) {
      load = this.configLoad;
      await load;
    }
  }

  private async readConfig(): Promise<void> {
    this.configStale = false;
    this.configController?.abort();
    const controller = new AbortController();
    this.configController = controller;
    const transport = await this.resolveTransport().catch(() => undefined);
    if (controller.signal.aborted) return;
    if (!transport?.config) {
      this.config = undefined;
      this.phase = 'idle';
      this.syncSelection();
      return;
    }
    this.phase = 'loading';
    try {
      const config = await transport.config(controller.signal, this.providerId || undefined);
      if (controller.signal.aborted) return;
      this.config = config;
      this.phase = 'idle';
      this.syncSelection();
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = isRecord(error) && typeof error['code'] === 'string' ? error['code'] : 'failed';
      if (code === 'unauthorized') this.unauthorized();
      else {
        this.phase = 'error';
        this.showError(code);
      }
    }
  }

  private get provider(): LiveProviderConfig | undefined {
    return this.config?.providers.find(entry => entry.id === this.providerId);
  }

  private get model(): LiveModelInfo | undefined {
    return this.provider?.models.find(entry => entry.id === this.modelId);
  }

  private syncSelection(): void {
    Object.assign(this, pickSelection(this.config, this.providerId, this.modelId, this.effort));
  }

  private unauthorized(): void {
    this.phase = 'unauthorized';
    this.auth.request();
    this.emit('lr-live-unauthorized');
    this.announcer.announce(this.t('liveUnauthorized'), 'assertive');
  }

  private errorMessage(code: string): string {
    const own = this.errorText?.(code);
    if (typeof own === 'string' && own.trim()) return own.slice(0, MAX_ERROR_TEXT);
    const key: LyraLiveStringKey = (LIVE_ERROR_KEYS as Record<string, LyraLiveStringKey>)[code] ?? 'liveErrorFailed';
    return this.t(key);
  }

  private showError(code: string): void {
    this.errorCode = code;
    this.emit('lr-live-error', { code });
    this.announcer.announce(this.errorMessage(code), code === 'aborted' ? 'polite' : 'assertive');
  }

  private get composer(): Composer | null {
    return this.renderRoot.querySelector<Composer>('[part~="composer"]');
  }

  /** The canvas `lr-gen-view` showing the current dashboard, or null; read-only. */
  get liveView(): LiveViewElement | null {
    return this.renderRoot.querySelector<LiveViewElement>('[data-live-view]');
  }

  /** A server without providers: it answers `runTool()` but no chat turn. */
  private get toolsOnly(): boolean {
    return this.config?.providers.length === 0;
  }

  private async runTurn(prompt: string, source: LivePromptSource): Promise<void> {
    const text = prompt.trim();
    await this.configSettled();
    if (this.busy || !text || this.toolsOnly) return;
    const generation = this.generation;
    const context = boundedContext(this.requestContext, this.config?.limits?.maxContextBytes);
    if (text.length > (this.config?.limits?.maxPromptChars ?? MAX_PROMPT) || context === false) {
      this.showError(context === false ? 'context-too-large' : 'too-long');
      return;
    }
    const transport = await this.resolveTransport().catch(() => undefined);
    const viewContext = await readerContext(this.liveView, this.viewCatalog).catch(() => undefined);
    if (generation !== this.generation) return;
    if (!transport) {
      this.showError('request');
      return;
    }
    this.emit('lr-live-prompt', { source });
    this.errorCode = undefined;
    this.notSaved = undefined;
    this.pending = undefined;
    const controller = new AbortController();
    this.turnController = controller;
    if (!this.conversationId && !this.config?.stateful) this.conversationId = newConversationId();
    const id = this.nextTurnId++;
    this.turns = [...this.turns, { id, prompt: text, reply: '', steps: [], status: 'running' }];
    this.busy = true;
    const composer = this.composer;
    if (composer) composer.value = '';
    const started = performance.now();
    const request: LiveSendRequest = {
      prompt: text,
      history: this.messages,
      ...(this.conversationId ? { conversationId: this.conversationId } : {}),
      locale: this.effectiveLocale,
      ...(this.providerId ? { provider: this.providerId } : {}),
      ...(this.modelId ? { model: this.modelId } : {}),
      ...(this.effort ? { effort: this.effort } : {}),
      ...(viewContext ? { viewContext } : {}),
      ...(context === undefined ? {} : { context }),
    };
    let outcome: Extract<LiveWireEvent, { type: 'done' | 'error' }> | undefined;
    let components = 0;
    let stored: string | undefined;
    try {
      for await (const event of transport.send(request, controller.signal)) {
        if (controller.signal.aborted || generation !== this.generation) break;
        if (event.type === 'done' || event.type === 'error') outcome ??= event;
        else if (!outcome) components = this.applyEvent(id, event) ?? components;
        else if (event.type === 'status') stored = event.tool;
      }
    } catch {
      outcome ??= { type: 'error', code: 'failed' };
    }
    if (generation !== this.generation) return;
    if (this.turnController === controller) this.turnController = undefined;
    this.busy = false;
    if (controller.signal.aborted) outcome = { type: 'error', code: 'aborted' };
    this.provisional = false;
    if (outcome?.type === 'done') {
      this.finishTurn(id, text, outcome, performance.now() - started, components);
      // A browser-mode store reports after `done`; a server reports in it.
      if (stored === 'history-conflict') this.notSaved = 'liveErrorConflict';
      else if (stored === 'history-failed' || outcome.saved === false) this.notSaved = 'liveNotSaved';
    } else this.failTurn(id, prompt, source, outcome?.code ?? 'network');
  }

  /** Apply one in-turn event; returns the node count when it delivered a dashboard. */
  private applyEvent(id: number, event: LiveWireEvent): number | undefined {
    if (event.type === 'start') {
      if (isConversationId(event.conversationId)) this.conversationId = event.conversationId;
      return undefined;
    }
    if (event.type === 'dashboard') {
      if (!isRecord(event.view)) return undefined;
      const view = event.view as unknown as LyraGenView;
      this.showView(view, event.title, event.provisional === true);
      this.emit('lr-live-dashboard', { title: event.title, view, provisional: this.provisional });
      return countNodes(view);
    }
    if (event.type === 'tool' && event.state === 'done') this.toolDone({ name: event.name, input: event.input, result: event.result });
    this.turns = this.turns.map(turn => (turn.id === id ? applyTurnEvent(turn, event) : turn));
    return undefined;
  }

  private finishTurn(id: number, prompt: string, done: Extract<LiveWireEvent, { type: 'done' }>, ms: number, components: number): void {
    let reply = '';
    this.turns = this.turns.map(turn => {
      if (turn.id !== id) return turn;
      reply = turn.reply;
      return { ...turn, status: 'done', tool: undefined, usage: done.usage, usageSource: done.usageSource, ...(typeof done.turnsLeft === 'number' ? { turnsLeft: done.turnsLeft } : {}) };
    });
    if (done.history?.length) this.messages = done.history;
    else {
      this.messages = [...this.messages, { role: 'user', parts: [{ type: 'text', text: prompt }] }];
      if (reply) this.messages.push({ role: 'assistant', parts: [{ type: 'text', text: reply }] });
    }
    this.emit('lr-live-turn', {
      usage: done.usage,
      usageSource: done.usageSource,
      provider: done.provider,
      model: done.model,
      ms: Math.round(ms),
      components,
      ...(typeof done.costUsd === 'number' ? { costUsd: done.costUsd } : {}),
      ...(typeof done.turnsLeft === 'number' ? { turnsLeft: done.turnsLeft } : {}),
    });
  }

  /** Drop the failed exchange, put the prompt back and remember it for `retry()`. */
  private failTurn(id: number, prompt: string, source: LivePromptSource, code: string): void {
    this.turns = this.turns.filter(turn => turn.id !== id);
    this.pending = { prompt, source };
    const composer = this.composer;
    if (composer && !composer.value) composer.value = prompt;
    if (code === 'unauthorized') this.unauthorized();
    else this.showError(code);
  }

  private onSubmit(event: CustomEvent<{ value: string }>): void {
    const source = this.promptSource;
    this.promptSource = 'composer';
    void this.runTurn(event.detail.value, source);
  }

  private onAction(event: CustomEvent<LyraGenAction>): void {
    const question = askQuestion(event.detail, this.askAction, this.view);
    const composer = this.composer;
    if (!question || !composer) return;
    composer.value = question;
    this.promptSource = 'ask';
    composer.focus();
  }

  private onReady(event: Event): void {
    const detail = (event as CustomEvent<LyraGenReady>).detail;
    if (this.showMetrics && this.renderStarted !== undefined) {
      const ms = Math.max(0, performance.now() - this.renderStarted);
      this.renderMs = Math.round(ms);
    }
    this.renderStarted = undefined;
    const changes = detail?.changes;
    if (!changes) {
      this.announcer.announce(this.t('liveDashboardReady', { title: this.viewTitle }));
      return;
    }
    const first = changes.changed[0] ?? changes.added[0];
    if (!first) return;
    this.liveView?.elementForNode(first)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.announcer.announce(this.t('livePanelsUpdated'));
  }

  private onExport(event: Event): void {
    event.preventDefault();
    const requested: unknown = (event as CustomEvent<{ format?: unknown }>).detail?.format;
    const format = EXPORT_FORMATS.find(f => f === requested);
    if (!format || this.emit('lr-live-export', { format }, { cancelable: true }).defaultPrevented) return;
    const table = this.data && !isTemplate(this.data) ? this.data : undefined;
    void import('./live-chat-export.js')
      .then(({ exportCanvas }) => exportCanvas(format, this.liveView, table, this.effectiveLocale, this.ownerDocument))
      .catch(() => this.showError('failed'));
  }

  /** `lr-live-save`, then by default download the dashboard as lyra-gen's saved-dashboard JSON. */
  private onSave(): void {
    const view = this.liveView?.exportSnapshot() ?? this.view;
    const catalog = this.viewCatalog;
    if (!view || !catalog || this.emit('lr-live-save', { title: this.viewTitle, view }, { cancelable: true }).defaultPrevented) return;
    void import('./live-chat-save.js')
      .then(({ saveDashboard }) => saveDashboard(view, this.viewTitle, catalog, this.ownerDocument))
      .catch(() => this.showError('failed'));
  }

  private onMode(mode: LiveChatMode): void {
    if (!MODES.includes(mode) || mode === this.activeMode) return;
    this.mode = mode;
    this.reset();
    this.emit('lr-live-mode-change', { mode });
  }

  private get store(): ConversationStore | undefined {
    if (this.history) return this.history;
    return this.activeMode === 'server' && this.endpoint && this.config?.history ? lazyHttpStore(this.endpoint, this.fetch) : undefined;
  }

  private restore(records: HistoryRecord[], conversationId: string): void {
    const restored = restoreConversation(records, this.nextTurnId);
    this.reset();
    this.nextTurnId += restored.turns.length;
    this.turns = restored.turns;
    this.messages = restored.messages;
    this.view = restored.view;
    this.viewTitle = restored.title;
    this.replay = true;
    if (isConversationId(conversationId)) this.conversationId = conversationId;
  }

  private renderAlert(): TemplateResult | typeof nothing {
    if (this.phase === 'unauthorized') return this.auth.renderPrompt();
    const code = this.errorCode;
    if (!code) return nothing;
    const retry = code !== 'aborted' && code !== 'too-long' && (this.pending !== undefined || this.phase === 'error');
    return html`<div part="error" class="error" data-code=${code}>
      <p>${this.errorMessage(code)}</p>
      ${retry ? html`<lr-button size="s" data-action="retry" @click=${() => this.retry()}>${this.t('liveRetry')}</lr-button>` : nothing}
    </div>`;
  }

  protected override render(): TemplateResult {
    const transport = this.currentTransport();
    const mode = this.activeMode;
    const key = this.settings.keyState();
    const controls: ControlsOptions = {
      t: this.t,
      mode,
      config: this.config,
      provider: this.provider,
      model: this.model,
      effort: this.effort,
      disabled: this.busy,
      key,
      stored: mode === 'browser' && this.history !== undefined,
      notSaved: this.notSaved,
      onProvider: id => { this.providerId = id; this.modelId = ''; this.syncSelection(); if (this.provider?.keyRequired === false && !this.provider.models.length) void this.loadConfig(); },
      onModel: id => { this.modelId = id; this.syncSelection(); },
      onEffort: effort => { this.effort = effort; },
      onKey: (value, remember) => this.settings.setKey(value, remember),
      onRemember: remember => this.settings.remember(remember),
      onForget: () => this.settings.setKey(null),
    };
    const keyMissing = key !== undefined && !key.stored;
    const chips = renderChips({
      t: this.t,
      transport,
      examples: this.turns.length || this.toolsOnly ? [] : this.examples,
      quickTools: this.quickTools,
      label: name => this.label(name),
      disabled: this.busy,
      onPrompt: text => void this.runTurn(text, 'example'),
      onTool: tool => void this.runTool(tool.name, tool.input),
    });
    return html`<div class="base" role="group" aria-label=${this.t('liveChatLabel')}>
      ${renderHeader({
        t: this.t,
        mode,
        modes: this.modes.filter(m => MODES.includes(m)),
        disabled: this.busy,
        onMode: m => this.onMode(m),
        compact: this.headerSize.compact,
        nav: scriptedNav(transport),
        hasView: !!this.view,
        hasData: !!this.view || !!this.data,
        formats: this.exportFormats.filter(format => EXPORT_FORMATS.includes(format)),
        settings: mode !== 'scripted' && key ? { attention: keyMissing } : undefined,
        history: this.historyPanel.available,
        onNavigate: kind => void this.navigateScripted(kind),
        onReset: () => this.reset(),
        onSave: () => this.onSave(),
        onExport: e => this.onExport(e),
        onSettings: () => this.settings.show(),
        onHistory: () => this.historyPanel.show(),
      })}
      <lr-split-panel class="split" position="40" stack-breakpoint="45rem">
        <section slot="start" part="conversation" class="conversation" aria-label=${this.t('liveConversation')}>
          <lr-chat-viewport class="viewport" label=${this.t('liveConversation')}>${renderTranscript({ turns: this.turns, t: this.t, formatNumber: n => this.formatLocaleNumber(n), showUsage: mode !== 'scripted' && !this.hideUsage, label: name => this.label(name) })}${chips}</lr-chat-viewport>
          ${this.renderAlert()}
          ${renderNotices(controls)}
          ${this.toolsOnly ? nothing : renderComposer(controls, keyMissing || this.phase === 'unauthorized', this.onSubmit, () => this.stop(), () => { this.promptSource = 'composer'; })}
        </section>
        <div slot="end" class="canvas-pane">${renderCanvas({
          t: this.t,
          view: this.view,
          title: this.viewTitle,
          catalog: this.viewLoaded ? this.viewCatalog : undefined,
          viewOptions: this.viewOptions,
          replay: this.replay,
          provisional: this.provisional,
          data: this.data,
          toolsOnly: this.toolsOnly,
          metrics: this.showMetrics && this.renderMs !== undefined ? this.t('liveMetrics', { ms: this.formatLocaleNumber(this.renderMs) }) : undefined,
          onAction: e => this.onAction(e),
          onReady: e => this.onReady(e),
          locale: this.effectiveLocale,
        })}</div>
      </lr-split-panel>
      ${this.historyPanel.render() ?? nothing}
      ${this.settings.renderDialog(renderSettings(controls))}
      ${this.auth.renderDialog()}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap { 'lr-live-chat': LyraLiveChatElement }
}
