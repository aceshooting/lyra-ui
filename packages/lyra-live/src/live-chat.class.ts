import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { AnnouncementSinkController } from '@aceshooting/lyra-ui/utilities/announcer.js';
import { downloadBlob } from '@aceshooting/lyra-ui/utilities/download.js';
import { confirm } from '@aceshooting/lyra-ui/components/overlays/dialog/confirm.js';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LyraGenReady } from '@aceshooting/lyra-gen/gen-view.class.js';
import type { LyraGenAction, LyraGenCatalog, LyraGenView } from '@aceshooting/lyra-gen/types.js';
import type { LiveModelInfo } from './connector.js';
import { httpConversationStore, type ConversationStore, type HistorySummary } from './history.js';
import type { LiveKeyStorage } from './key-storage.js';
import { askQuestion, canvasCsv, countNodes, readerContext, renderCanvas, type LiveViewElement, type LiveViewOptions } from './live-chat-canvas.js';
import { renderControls, offeredEfforts, type LiveChatMode, type LiveKeyState } from './live-chat-controls.js';
import { renderHistoryPanel, restoreConversation, type LiveHistoryFilter } from './live-chat-history.js';
import { isScripted, isShownNavigation, navigationView, renderScriptedNav, scriptedMessages, ScriptedFocusLink } from './live-chat-scripted.js';
import { applyTurnEvent, renderTranscript, tableFromResult, type LiveDataTable, type LiveTranslate, type LiveTurnView } from './live-chat-turns.js';
import { styles } from './live-chat.styles.js';
import { LIVE_ERROR_KEYS, LYRA_LIVE_STRINGS, type LyraLiveStringKey } from './localization.js';
import type { LivePresetId } from './providers.js';
import type { LiveTool, LiveToolResult } from './tools.js';
import type { LiveProviderConfig, LiveSendRequest, LiveTransport, LiveTransportConfig } from './transports.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveMessage, LiveUsage, LiveUsageSource, LiveWireEvent } from './types.js';

export type { LiveChatMode } from './live-chat-controls.js';
export type { LiveViewOptions } from './live-chat-canvas.js';

/** Where a sent prompt came from: typed, an example or scripted chip, or an `ask` action of the view. */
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
  'lr-live-dashboard': CustomEvent<{ title: string }>;
  'lr-live-error': CustomEvent<{ code: LiveErrorCode | (string & {}) }>;
  'lr-live-unauthorized': CustomEvent<undefined>;
  'lr-live-mode-change': CustomEvent<{ mode: LiveChatMode }>;
  'lr-live-prompt': CustomEvent<{ source: LivePromptSource }>;
}

type Phase = 'idle' | 'loading' | 'unauthorized' | 'error';
type Composer = HTMLElement & { value: string };

const MODES: readonly LiveChatMode[] = ['scripted', 'browser', 'server'];
const MAX_PROMPT = 4000;
const MAX_CONTEXT_BYTES = 4096;
const MAX_ERROR_TEXT = 500;
const TOOL_TIMEOUT_MS = 15_000;
const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
const CONVERSATION_ID = /^[A-Za-z0-9_-]{8,64}$/u;
const TRANSPORT_INPUTS = ['mode', 'transport', 'endpoint', 'providers', 'baseUrls', 'anthropicVersion', 'catalog', 'tools', 'history', 'storageNamespace'] as const;

const newConversationId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => ID_ALPHABET[byte & 63]).join('');
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * `<lr-live-chat>` — a chat beside a live dashboard canvas. One element covers three modes:
 * `scripted` (a host `scriptedTransport` answers from a choice tree; no model, no key), `browser`
 * (bring your own key: the agent loop runs in the page against the provider the user picks) and
 * `server` (a `lyra-live/1` server at `endpoint` holds the keys). Provider, model and effort
 * pickers fill from the transport's configuration; the effort picker appears only for models that
 * report efforts. Browser-mode code is loaded on first use, so scripted pages do not pay for it.
 * In scripted mode, Back undoes the latest choice and Start over returns to the first step; once a
 * step has rendered, focus moves to the undone choice (or the new step's first choice).
 *
 * Keys live only in session storage (local storage after "remember on this device") and in the
 * provider connector; they never reach the DOM, events or history records. Errors show localized
 * text for their code, never a server or provider message. A failed or stopped turn puts its
 * prompt back in the composer, and `retry()` sends it again (after re-reading the configuration
 * when the server answered 401).
 *
 * @summary Chat that builds Lyra UI dashboards with a scripted, bring-your-own-key or hosted model.
 * @event {CustomEvent<LiveTurnDetail>} lr-live-turn - A turn finished, with usage, provider, model, duration and dashboard size.
 * @event {CustomEvent<{ title: string }>} lr-live-dashboard - A turn delivered a dashboard.
 * @event {CustomEvent<{ code: string }>} lr-live-error - A turn or the configuration failed; `code` is a `LiveErrorCode` or a host code.
 * @event {CustomEvent<undefined>} lr-live-unauthorized - The server answered 401/403; show a login, then call `retry()`.
 * @event {CustomEvent<{ mode: LiveChatMode }>} lr-live-mode-change - The user picked another mode.
 * @event {CustomEvent<{ source: LivePromptSource }>} lr-live-prompt - A prompt was sent, from the composer, an example chip or an `ask` action.
 * @slot auth - Login content shown while the server requires sign-in.
 * @slot empty - Replaces the empty-canvas message.
 * @slot header-end - Extra controls at the end of the header.
 * @slot notice - Extra notices under the provider notices.
 * @csspart conversation - The transcript, composer and settings column.
 * @csspart canvas - The dashboard canvas.
 * @csspart composer - The message composer.
 * @csspart history - The history dialog.
 * @csspart scripted-nav - Scripted mode: the Back and Start over buttons above the choices.
 * @csspart auth - The sign-in prompt shown while the server requires sign-in.
 * @csspart error - The error alert and its retry button.
 * @cssprop [--lr-live-chat-block-size=var(--lr-size-36rem)] - Block size of the element.
 * @cssprop [--lr-live-chat-intrinsic-inline-size=var(--lr-size-20rem)] - Intrinsic inline size for container sizing.
 */
export class LyraLiveChatElement extends LyraElement<LyraLiveChatEventMap> {
  static override styles = [LyraElement.styles, styles];
  /** @internal Scoped English defaults for this companion. */
  protected static readonly defaultStrings = LYRA_LIVE_STRINGS;

  /** Where turns go: `scripted`, `browser` (bring your own key) or `server`. Other values act as `scripted`. */
  @property({ reflect: true }) mode: LiveChatMode = 'scripted';
  /** Modes the user may switch between; a mode picker appears when two or more are listed. */
  @property({ attribute: false }) modes: LiveChatMode[] = [];
  /** A transport for the mode it declares (required for `scripted`). Without one, `browser` and `server` build their own. */
  @property({ attribute: false }) transport?: LiveTransport;
  /** Server mode: the `lyra-live/1` base URL, for example `/api/assistant`. */
  @property() endpoint = '';
  /** Browser mode: the provider presets offered, first is the default. Empty offers the transport's defaults. */
  @property({ attribute: false }) providers: LivePresetId[] = [];
  /** Browser mode: base URL per preset (required for `custom`; moves a local server off its default port). */
  @property({ attribute: false }) baseUrls: Partial<Record<LivePresetId, string>> = {};
  /** Browser mode: the `anthropic-version` header value, required when `anthropic` is offered. */
  @property({ attribute: 'anthropic-version' }) anthropicVersion = '';
  /** Catalog for generated dashboards; default the live dashboard catalog. */
  @property({ attribute: false }) catalog: LyraGenCatalog = liveDashboardCatalog;
  /** Browser mode: host tools the model may call (for example `remoteTool`s); also what `runTool()` runs outside server mode. */
  @property({ attribute: false }) tools: LiveTool[] = [];
  /** Conversation store. In browser mode turns are appended to it (with a visible notice); any mode lists it in the history panel. */
  @property({ attribute: false }) history?: ConversationStore;
  /** Example prompts shown as chips before the first turn. */
  @property({ attribute: false }) examples: string[] = [];
  /** Prefix of the key storage entries. */
  @property({ attribute: 'storage-namespace' }) storageNamespace = 'lyra-live';
  /** Offer "remember on this device" for keys (local storage); off keeps keys for the tab only. */
  @property({ type: Boolean, attribute: 'remember-key', reflect: true }) rememberKey = false;
  /** Options for the canvas `lr-gen-view`: `recovery` (default `isolate`), `enabledActions`, `legacy`, `locale`. */
  @property({ attribute: false }) viewOptions: LiveViewOptions = {};
  /** Name of the view action whose `question` (at most 512 characters) fills the composer; never sent automatically. */
  @property({ attribute: 'ask-action' }) askAction = 'ask';
  /** Host data sent with every turn as `context` (at most 4 KiB as JSON), for example a period or a scenario. */
  @property({ attribute: false }) requestContext?: JsonValue;
  /** Localize host error codes; return undefined to fall back to the built-in text for the code. */
  @property({ attribute: false }) errorText?: (code: string) => string | undefined;
  /** Show how long the latest dashboard took to render. */
  @property({ type: Boolean, attribute: 'show-metrics', reflect: true }) showMetrics = false;

  @state() private config?: LiveTransportConfig;
  @state() private phase: Phase = 'idle';
  @state() private providerId = '';
  @state() private modelId = '';
  @state() private effort: LiveEffort | '' = '';
  @state() private turns: LiveTurnView[] = [];
  @state() private view?: LyraGenView;
  @state() private viewTitle = '';
  @state() private replay = false;
  @state() private table?: LiveDataTable;
  @state() private busy = false;
  @state() private errorCode?: string;
  @state() private historyOpen = false;
  @state() private historyLoading = false;
  @state() private historyItems: HistorySummary[] = [];
  @state() private historyFilter: LiveHistoryFilter = '';
  @state() private rememberChoice = false;
  /** Render time of the latest dashboard in milliseconds, when `show-metrics` is set. */
  @state() private renderMs?: number;

  private readonly announcer = new AnnouncementSinkController(this);
  private messages: LiveMessage[] = [];
  private conversationId = newConversationId();
  private pending?: { prompt: string; source: LivePromptSource };
  private promptSource: LivePromptSource = 'composer';
  private turnController?: AbortController;
  private configController?: AbortController;
  private built?: LiveTransport;
  private keys?: LiveKeyStorage;
  private configStale = true;
  private generation = 0;
  private nextTurnId = 1;
  private renderStarted?: number;
  private readonly focusLink = new ScriptedFocusLink();

  private readonly t: LiveTranslate = (key, values) => this.localize(key, undefined, values);

  /** Stop the running turn; its prompt goes back to the composer. */
  stop(): void {
    this.turnController?.abort();
  }

  /** Start a new conversation: stop any turn and clear the transcript, the canvas and the pending prompt. */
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
    this.table = undefined;
    this.renderMs = undefined;
    this.errorCode = undefined;
    this.pending = undefined;
    this.conversationId = newConversationId();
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
    this.view = navigationView(outcome.view);
    this.viewTitle = outcome.title;
    this.replay = false;
    this.table = undefined;
    this.renderStarted = performance.now();
  }

  /** The chip of scripted choice `choiceId`, or the Back button when the step has no choices. */
  private focusTarget(choiceId: string | undefined): HTMLElement | null | undefined {
    const chips = this.renderRoot.querySelector('.chips');
    const chip = choiceId === undefined ? undefined : [...(chips?.shadowRoot?.querySelectorAll<HTMLElement>('[data-suggestion-id]') ?? [])].find(node => node.dataset['suggestionId'] === choiceId);
    return chip ?? this.renderRoot.querySelector<HTMLElement>('[data-action="back"]');
  }

  /** Re-read the configuration when it failed or the server asked for sign-in, then resend the prompt that did not go through. */
  retry(): void {
    void (async () => {
      if (this.phase !== 'idle' || !this.config) await this.loadConfig();
      if (this.phase === 'unauthorized') return;
      const pending = this.pending;
      if (pending && !this.busy) await this.runTurn(pending.prompt, pending.source);
    })();
  }

  /**
   * Run one host tool without a model and show a tabular result in the data canvas. Server mode
   * posts to `{endpoint}/tools`; other modes run the matching entry of `tools`. Failures resolve
   * with `isError: true` and an error code as `output`.
   */
  async runTool(name: string, input: JsonValue): Promise<LiveToolResult> {
    let result: LiveToolResult;
    try {
      result = this.activeMode === 'server' && this.endpoint ? await this.postTool(name, input) : await this.localTool(name, input);
    } catch {
      result = { output: 'failed', isError: true };
    }
    if (result.isError) this.showError(typeof result.output === 'string' ? result.output : 'failed');
    else {
      const table = tableFromResult(typeof result.output === 'string' ? undefined : result.output, name);
      if (table) this.table = table;
    }
    return result;
  }

  private async postTool(name: string, input: JsonValue): Promise<LiveToolResult> {
    const response = await fetch(`${this.endpoint.replace(/\/+$/u, '')}/tools`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, input }),
      credentials: 'same-origin',
    });
    if (response.status === 401 || response.status === 403) {
      this.unauthorized();
      return { output: 'unauthorized', isError: true };
    }
    const body: unknown = await response.json().catch(() => undefined);
    if (!response.ok || !isRecord(body) || !('output' in body)) {
      const code = isRecord(body) && typeof body['error'] === 'string' ? body['error'] : 'failed';
      return { output: code, isError: true };
    }
    // A tool that ran and failed reports its own short message; the element shows only a code.
    return body['isError'] === true ? { output: 'tool-failed', isError: true } : { output: body['output'] as JsonValue, isError: false };
  }

  private async localTool(name: string, input: JsonValue): Promise<LiveToolResult> {
    const tool = this.tools.find(entry => entry.name === name);
    if (!tool) return { output: 'request', isError: true };
    const { runTool } = await import('./tools.js');
    const result = await runTool(tool, input, { signal: new AbortController().signal, conversation: this.messages }, TOOL_TIMEOUT_MS);
    return result.isError ? { output: 'tool-failed', isError: true } : result;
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
    this.historyOpen = false;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (TRANSPORT_INPUTS.some(key => changed.has(key))) {
      this.built = undefined;
      if (changed.has('storageNamespace') || changed.has('mode')) this.keys = undefined;
      this.configStale = true;
    }
  }

  protected override updated(): void {
    if (this.configStale && this.isConnected) void this.loadConfig();
    const transport = this.currentTransport();
    const conversation = isScripted(transport) ? transport.conversation : undefined;
    if (this.isConnected) this.focusLink.sync(conversation, this.liveView, this, choiceId => this.focusTarget(choiceId));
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
    if (mode === 'browser' && !this.keys) {
      const { createKeyStorage } = await import('./key-storage.js');
      this.keys = createKeyStorage({ namespace: this.storageNamespace });
    }
    const own = this.currentTransport();
    if (own) return own;
    if (mode === 'server' && this.endpoint) {
      const { serverTransport } = await import('./server-transport.js');
      this.built = serverTransport({ url: this.endpoint, catalog: this.catalog });
    } else if (mode === 'browser' && this.keys) {
      const { browserTransport } = await import('./browser-transport.js');
      this.built = browserTransport({
        keys: this.keys,
        catalog: this.catalog,
        tools: this.tools,
        ...(this.providers.length ? { presets: this.providers } : {}),
        baseUrls: this.baseUrls,
        ...(this.anthropicVersion ? { anthropicVersion: this.anthropicVersion } : {}),
        ...(this.history ? { history: this.history } : {}),
      });
    }
    return this.built;
  }

  private async loadConfig(): Promise<void> {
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
      const config = await transport.config(controller.signal);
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

  /** Keep the picked provider, model and effort when the configuration still offers them. */
  private syncSelection(): void {
    const providers = this.config?.providers ?? [];
    const provider = providers.find(p => p.id === this.providerId) ?? providers.find(p => p.id === this.config?.defaultProvider) ?? providers[0];
    this.providerId = provider?.id ?? '';
    const model = provider?.models.find(m => m.id === this.modelId) ?? provider?.models[0];
    this.modelId = model?.id ?? '';
    if (this.effort && !offeredEfforts(model).includes(this.effort)) this.effort = '';
  }

  private unauthorized(): void {
    this.phase = 'unauthorized';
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

  private get liveView(): LiveViewElement | null {
    return this.renderRoot.querySelector<LiveViewElement>('[data-live-view]');
  }

  private contextValue(): JsonValue | undefined {
    if (this.requestContext === undefined) return undefined;
    try {
      const text = JSON.stringify(this.requestContext);
      return text !== undefined && new TextEncoder().encode(text).length <= MAX_CONTEXT_BYTES ? this.requestContext : undefined;
    } catch {
      return undefined;
    }
  }

  private async runTurn(prompt: string, source: LivePromptSource): Promise<void> {
    const text = prompt.trim();
    if (this.busy || !text) return;
    const generation = this.generation;
    if (text.length > (this.config?.limits?.maxPromptChars ?? MAX_PROMPT)) {
      this.showError('too-long');
      return;
    }
    const transport = await this.resolveTransport().catch(() => undefined);
    if (generation !== this.generation) return;
    if (!transport) {
      this.showError('request');
      return;
    }
    this.emit('lr-live-prompt', { source });
    this.errorCode = undefined;
    this.pending = undefined;
    const controller = new AbortController();
    this.turnController = controller;
    const id = this.nextTurnId++;
    this.turns = [...this.turns, { id, prompt: text, reply: '', steps: [], status: 'running' }];
    this.busy = true;
    const composer = this.composer;
    if (composer) composer.value = '';
    const started = performance.now();
    const viewContext = readerContext(this.liveView, this.catalog);
    const context = this.contextValue();
    const request: LiveSendRequest = {
      prompt: text,
      history: this.messages,
      conversationId: this.conversationId,
      locale: this.effectiveLocale,
      ...(this.providerId ? { provider: this.providerId } : {}),
      ...(this.modelId ? { model: this.modelId } : {}),
      ...(this.effort ? { effort: this.effort } : {}),
      ...(viewContext ? { viewContext } : {}),
      ...(context === undefined ? {} : { context }),
    };
    let outcome: Extract<LiveWireEvent, { type: 'done' | 'error' }> | undefined;
    let components = 0;
    try {
      for await (const event of transport.send(request, controller.signal)) {
        if (controller.signal.aborted || generation !== this.generation) break;
        if (event.type === 'done' || event.type === 'error') outcome ??= event;
        else if (!outcome) components = this.applyEvent(id, event) ?? components;
      }
    } catch {
      outcome ??= { type: 'error', code: 'failed' };
    }
    if (generation !== this.generation) return;
    if (this.turnController === controller) this.turnController = undefined;
    this.busy = false;
    if (controller.signal.aborted) outcome = { type: 'error', code: 'aborted' };
    if (outcome?.type === 'done') this.finishTurn(id, text, outcome, performance.now() - started, components);
    else this.failTurn(id, prompt, source, outcome?.code ?? 'network');
  }

  /** Apply one in-turn event; returns the node count when it delivered a dashboard. */
  private applyEvent(id: number, event: LiveWireEvent): number | undefined {
    if (event.type === 'start') {
      if (CONVERSATION_ID.test(event.conversationId)) this.conversationId = event.conversationId;
      return undefined;
    }
    if (event.type === 'dashboard') {
      if (!isRecord(event.view)) return undefined;
      this.view = event.view as unknown as LyraGenView;
      this.viewTitle = event.title;
      this.replay = false;
      this.renderStarted = performance.now();
      this.emit('lr-live-dashboard', { title: event.title });
      return countNodes(this.view);
    }
    if (event.type === 'tool' && event.state === 'done') {
      const table = tableFromResult(event.result, event.summary || event.name);
      if (table) this.table = table;
    }
    this.turns = this.turns.map(turn => (turn.id === id ? applyTurnEvent(turn, event) : turn));
    return undefined;
  }

  private finishTurn(id: number, prompt: string, done: Extract<LiveWireEvent, { type: 'done' }>, ms: number, components: number): void {
    let reply = '';
    this.turns = this.turns.map(turn => {
      if (turn.id !== id) return turn;
      reply = turn.reply;
      return { ...turn, status: 'done', tool: undefined, usage: done.usage, usageSource: done.usageSource };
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

  private onChip(event: CustomEvent<{ suggestionId: string; label: string }>): void {
    void this.runTurn(event.detail.label, 'example');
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
    const csv = canvasCsv(this.liveView, this.table, this.effectiveLocale);
    if (csv) downloadBlob(`\uFEFF${csv}`, 'dashboard.csv', 'text/csv;charset=utf-8', this.ownerDocument);
  }

  private onMode(mode: LiveChatMode): void {
    if (!MODES.includes(mode) || mode === this.activeMode) return;
    this.mode = mode;
    this.reset();
    this.emit('lr-live-mode-change', { mode });
  }

  private keyState(): LiveKeyState | undefined {
    const provider = this.provider;
    if (this.activeMode !== 'browser' || !this.keys || !provider?.keyRequired) return undefined;
    const stored = this.keys.get(provider.id) !== null;
    return { stored, remembered: stored ? this.keys.remembered(provider.id) : this.rememberChoice, offerRemember: this.rememberKey };
  }

  private onKey(value: string, remember: boolean): void {
    if (!this.keys || !this.providerId) return;
    this.keys.set(this.providerId, value, remember && this.rememberKey);
    this.requestUpdate();
    void this.loadConfig();
  }

  private onRemember(remember: boolean): void {
    this.rememberChoice = remember;
    const key = this.keys && this.providerId ? this.keys.get(this.providerId) : null;
    if (key !== null && this.keys) this.keys.set(this.providerId, key, remember && this.rememberKey);
    this.requestUpdate();
  }

  private onForget(): void {
    if (!this.keys || !this.providerId) return;
    this.keys.forget(this.providerId);
    this.rememberChoice = false;
    this.requestUpdate();
    void this.loadConfig();
  }

  private get store(): ConversationStore | undefined {
    if (this.history) return this.history;
    return this.activeMode === 'server' && this.endpoint && this.config?.history ? httpConversationStore(this.endpoint) : undefined;
  }

  private async loadHistory(): Promise<void> {
    const store = this.store;
    if (!store) return;
    this.historyLoading = true;
    try {
      this.historyItems = await store.list({ limit: 50, offset: 0, ...(this.historyFilter ? { mode: this.historyFilter } : {}) });
    } catch {
      this.historyItems = [];
      this.showError('failed');
    } finally {
      this.historyLoading = false;
    }
  }

  private openHistory(): void {
    this.historyOpen = true;
    void this.loadHistory();
  }

  private async openConversation(conversationId: string): Promise<void> {
    const store = this.store;
    if (!store || this.busy) return;
    try {
      const restored = restoreConversation(await store.read(conversationId), this.nextTurnId);
      this.reset();
      this.nextTurnId += restored.turns.length;
      this.turns = restored.turns;
      this.messages = restored.messages;
      this.view = restored.view;
      this.viewTitle = restored.title;
      this.replay = true;
      if (CONVERSATION_ID.test(conversationId)) this.conversationId = conversationId;
      this.historyOpen = false;
    } catch {
      this.showError('failed');
    }
  }

  private async deleteConversation(conversationId: string): Promise<void> {
    const store = this.store;
    if (!store) return;
    const ok = await confirm({ title: this.t('liveHistoryDeleteConfirm'), confirmLabel: this.t('liveHistoryDelete'), variant: 'danger', ownerDocument: this.ownerDocument });
    if (!ok) return;
    try {
      await store.delete(conversationId);
    } catch {
      this.showError('failed');
    }
    await this.loadHistory();
  }

  private formatDate(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(this.effectiveLocale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  private renderChips(transport: LiveTransport | undefined): TemplateResult | typeof nothing {
    const scripted = isScripted(transport);
    const suggestions = scripted
      ? transport.choices().map(choice => ({ suggestionId: choice.id, label: choice.label }))
      : (this.turns.length ? [] : this.examples.filter(e => typeof e === 'string' && e.trim())).map((label, i) => ({ suggestionId: `example-${i}`, label }));
    const nav = scripted && transport.back
      ? renderScriptedNav({
          t: this.t,
          canGoBack: transport.canGoBack?.() === true,
          canRestart: transport.restart !== undefined,
          disabled: this.busy,
          onBack: () => void this.navigateScripted('back'),
          onRestart: () => void this.navigateScripted('restart'),
        })
      : nothing;
    const chips = suggestions.length
      ? html`<lr-suggestion-chips class="chips" wrap label=${scripted ? this.t('liveChooseFollowUp') : this.t('liveExamples')}
          .suggestions=${suggestions} ?disabled=${this.busy} @lr-suggestion-select=${this.onChip}></lr-suggestion-chips>`
      : nothing;
    return html`${nav}${chips}`;
  }

  private renderAlert(): TemplateResult | typeof nothing {
    if (this.phase === 'unauthorized') {
      return html`<div part="auth" class="auth"><p>${this.t('liveUnauthorized')}</p><slot name="auth"></slot></div>`;
    }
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
    const store = this.store;
    const key = this.keyState();
    return html`<div class="base" role="group" aria-label=${this.t('liveChatLabel')}>
      <div class="header">
        <span class="header-start"></span>
        ${store ? html`<lr-button size="s" appearance="plain" data-action="history" @click=${() => this.openHistory()}>${this.t('liveHistory')}</lr-button>` : nothing}
        <lr-button size="s" appearance="plain" data-action="reset" @click=${() => this.reset()}>${this.t('liveReset')}</lr-button>
        <slot name="header-end"></slot>
      </div>
      <lr-split-panel class="split" position="40" stack-breakpoint="45rem">
        <section slot="start" part="conversation" class="conversation" aria-label=${this.t('liveConversation')}>
          <lr-chat-viewport class="viewport" label=${this.t('liveConversation')}>${renderTranscript({ turns: this.turns, t: this.t, formatNumber: n => this.formatLocaleNumber(n), showUsage: mode !== 'scripted' })}</lr-chat-viewport>
          ${this.renderAlert()}
          ${this.renderChips(transport)}
          ${renderControls({
            t: this.t,
            mode,
            modes: this.modes.filter(m => MODES.includes(m)),
            config: this.config,
            provider: this.provider,
            model: this.model,
            effort: this.effort,
            disabled: this.busy,
            key,
            stored: mode === 'browser' && this.history !== undefined,
            onMode: m => this.onMode(m),
            onProvider: id => { this.providerId = id; this.modelId = ''; this.syncSelection(); },
            onModel: id => { this.modelId = id; this.syncSelection(); },
            onEffort: effort => { this.effort = effort; },
            onKey: (value, remember) => this.onKey(value, remember),
            onRemember: remember => this.onRemember(remember),
            onForget: () => this.onForget(),
          })}
          <lr-chat-composer part="composer" placeholder=${this.t('liveComposerPlaceholder')} status=${this.busy ? 'streaming' : 'idle'}
            ?submit-disabled=${key !== undefined && !key.stored} @lr-submit=${this.onSubmit} @lr-stop=${() => this.stop()}
            @lr-input=${() => { this.promptSource = 'composer'; }}></lr-chat-composer>
        </section>
        <div slot="end" class="canvas-pane">${renderCanvas({
          t: this.t,
          view: this.view,
          title: this.viewTitle,
          catalog: this.catalog,
          viewOptions: this.viewOptions,
          replay: this.replay,
          table: this.table,
          metrics: this.showMetrics && this.renderMs !== undefined ? this.t('liveMetrics', { ms: this.formatLocaleNumber(this.renderMs) }) : undefined,
          onAction: e => this.onAction(e),
          onReady: e => this.onReady(e),
          onExport: e => this.onExport(e),
        })}</div>
      </lr-split-panel>
      ${store
        ? renderHistoryPanel({
            t: this.t,
            open: this.historyOpen,
            loading: this.historyLoading,
            items: this.historyItems,
            filter: this.historyFilter,
            formatDate: iso => this.formatDate(iso),
            onClose: () => { this.historyOpen = false; },
            onFilter: filter => { this.historyFilter = filter; void this.loadHistory(); },
            onOpen: id => void this.openConversation(id),
            onDelete: id => void this.deleteConversation(id),
          })
        : nothing}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap { 'lr-live-chat': LyraLiveChatElement }
}
