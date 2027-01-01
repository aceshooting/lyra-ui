import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { AnnouncementSinkController } from '@aceshooting/lyra-ui/utilities/announcer.js';
import type { LyraGenReady } from '@aceshooting/lyra-gen/gen-view.class.js';
import type { LyraGenAction, LyraGenCatalog, LyraGenView } from '@aceshooting/lyra-gen/types.js';
import type { LiveModelInfo } from './connector.js';
import type { ConversationStore } from './history.js';
import type { LiveKeyStorage } from './key-storage.js';
import type { LiveActivityController } from './live-chat-activity.js';
import { ACTIVITY_AFTER, ACTIVITY_MODES, ACTIVITY_ROWS, countUpToTen, isWaiting, oneOf, REASONING_LINES, type LiveActivityAfter, type LiveActivityMode } from './live-chat-activity-settings.js';
import { askQuestion, countNodes, EXPORT_FORMATS, readerContext, renderCanvas, type LiveExportFormat, type LiveViewElement, type LiveViewOptions } from './live-chat-canvas.js';
import { containTypedText, MODE_KEYS, pickSelection, renderComposer, renderNotices, renderSettings, type ControlsOptions, type LiveChatMode } from './live-chat-controls.js';
import { LiveAuthController } from './live-chat-auth.js';
import { LiveFocusKeeper } from './live-chat-focus.js';
import { LiveSettingsController } from './live-chat-settings.js';
import { buildTransport, createKeys, defineRendered, lazyHttpStore, loadActivity, loadAhead, loadDefaultCatalog, loadGenView } from './live-chat-lazy.js';
import type { LiveHistoryController, RestoredConversation } from './live-chat-history.js';
import { choiceTarget, isEmptyStep, isScripted, isShownNavigation, navigationView, renderChips, scriptedMessages, scriptedNav, ScriptedFocusLink } from './live-chat-scripted.js';
import { HeaderSize, renderHeader } from './live-chat-header.js';
import { BarFit, ICON_STEP, KeyboardInset, NARROW_LAYOUTS, renderDashboardCard, renderPaneSwitch, type LiveNarrowLayout, type LivePane } from './live-chat-narrow.js';
import { listKeeper, readTurn } from './live-chat-stream.js';
import { buttonTag, chatViewportTag, splitPanelTag } from './live-chat-tags.js';
import { boundedContext, detached, isTemplate, runLiveTool, toolCanvas, type LiveQuickTool, type LiveToolResultView, type LiveToolStep } from './live-chat-tools.js';
import { applyTurnEvent, LIVE_SHARED_STRINGS, isConversationId, isRecord, newConversationId, renderTranscript, spokenReply, stepSummary, type LiveDataTable, type LiveTranslate, type LiveTurnView, type TranscriptOptions } from './live-chat-turns.js';
import { styles } from './live-chat.styles.js';
import { LIVE_ERROR_KEYS, LYRA_LIVE_STRINGS, type LyraLiveStringKey } from './localization.js';
import type { LivePresetId } from './providers.js';
import { orAborted } from './time-limit.js';
import type { LiveTool, LiveToolResult } from './tools.js';
import type { LiveCatalogSource, LiveProviderConfig, LiveSendRequest, LiveTransport, LiveTransportConfig } from './transports.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveMessage, LiveReasoning, LiveToolApprovalHandler, LiveToolApprovalRequest, LiveUsage, LiveUsageSource, LiveWireEvent } from './types.js';
import { cutText } from './utf8.js';

export type { LiveActivityAfter, LiveActivityMode } from './live-chat-activity-settings.js';
export type { LiveNarrowLayout } from './live-chat-narrow.js';
export type { LiveChatMode } from './live-chat-controls.js';
export type { LiveExportFormat, LiveViewElement, LiveViewOptions } from './live-chat-canvas.js';
export type { LiveQuickTool, LiveToolResultView, LiveToolStep } from './live-chat-tools.js';
export type { LiveCatalogSource } from './transports.js';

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

/** The error on screen; one from a tool, an export or the configuration goes away once that works again. */
interface ShownError {
  code: string;
  /** What failed, when it matters: `reply` tells a cut reply's `too-long` from an over-long question's. */
  source?: 'tool' | 'config' | 'reply' | 'parts' | 'history' | 'export';
}

/** A question that did not go through. */
interface PendingPrompt {
  prompt: string;
  source: LivePromptSource;
  /** The scripted choice it came from. */
  choiceId: string | undefined;
  /** It went back into the composer, where the reader may edit it; a draft already there stays instead. */
  restored: boolean;
}

/** What a question needs besides its text, once the configuration is known. */
interface PreparedTurn {
  transport: LiveTransport;
  context: JsonValue | undefined;
  viewContext: string | undefined;
}

const MODES: readonly LiveChatMode[] = ['scripted', 'browser', 'server'];
const normalizeMode = (value: unknown): LiveChatMode =>
  typeof value === 'string' && MODES.includes(value as LiveChatMode) ? (value as LiveChatMode) : 'scripted';
const choice = <T extends string>(values: readonly T[]) => ({ fromAttribute: (value: string | null): T => oneOf(values, value), toAttribute: (value: T): string => value });
const count = (fallback: number) => (value: string | null): number => (value?.trim() && Number.isFinite(Number(value)) ? Number(value) : fallback);
const REASONING: readonly LiveReasoning[] = ['off', 'titles', 'summary'];
const MAX_PROMPT = 4000;
const MAX_ERROR_TEXT = 500;
/** The conversation has no room left; only a new one helps. */
const FULL_CODES: ReadonlySet<string> = new Set<LiveErrorCode>(['conversation-full', 'context-full', 'too-large']);
/** Sending the same question again cannot succeed. */
const FINAL_CODES: ReadonlySet<string> = new Set<LiveErrorCode>(['aborted', 'too-long', 'context-too-large']);
const TRANSPORT_INPUTS = ['mode', 'transport', 'endpoint', 'providers', 'baseUrls', 'anthropicVersion', 'catalog', 'tools', 'history', 'storageNamespace', 'fetch', 'system', 'reasoning'] as const;

/**
 * `<lr-live-chat>` — a chat beside a live dashboard canvas, in three modes: `scripted` (a host
 * `scriptedTransport` answers from a choice tree), `browser` (bring your own key; the agent loop runs
 * in the page and loads on first use) and `server` (a `lyra-live/1` server at `endpoint` holds the
 * keys). The top bar holds the mode switch and icon actions; the composer holds the pickers.
 * Scripted choices end the transcript. Sign-in is a modal dialog around the `auth` slot. Keys live
 * only in session (after "remember", local) storage and the connector, never in DOM, events or history.
 * What the reader types, pastes or copies in the key field and the composer does not bubble out of the
 * element. Errors show localized text for their code only. A failed or stopped turn puts its prompt
 * back; `retry()` sends it as the reader edited it (re-reading the configuration after a 401). A
 * conversation belongs to one mode and transport: changing where turns go starts a new one.
 *
 * @summary Chat that builds Lyra UI dashboards with a scripted, bring-your-own-key or hosted model.
 * @event {CustomEvent<LiveTurnDetail>} lr-live-turn - Turn finished with usage, model, duration, and dashboard size.
 * @event {CustomEvent<{ title: string; view: LyraGenView; provisional: boolean }>} lr-live-dashboard - Dashboard shown by a turn, a tool, a scripted step or an opened conversation; `provisional` while revising.
 * @event {CustomEvent<LiveToolStep>} lr-live-tool - Tool step finished (`{ name, input, result, summary? }`; server-side tools carry `result` and `summary` when emitted via `toolOutput()` / `ToolOutput`).
 * @event {CustomEvent<{ format: LiveExportFormat }>} lr-live-export - Export requested; cancel to handle directly.
 * @event {CustomEvent<{ title: string; view: LyraGenView }>} lr-live-save - Save requested, with the complete view to store; cancel to store directly instead of downloading JSON.
 * @event {CustomEvent<{ code: string }>} lr-live-error - Turn, config, or model list failed (`LiveErrorCode` or host code).
 * @event {CustomEvent<undefined>} lr-live-unauthorized - Server answered 401 (or 403 without `{"error":"forbidden"}`); sign in then call `retry()`.
 * @event {CustomEvent<{ mode: LiveChatMode }>} lr-live-mode-change - User selected another mode.
 * @event {CustomEvent<{ source: LivePromptSource }>} lr-live-prompt - Prompt submitted from composer, chip, or `ask` action.
 * @slot auth - Login content, shown in the sign-in dialog while the server requires sign-in.
 * @slot empty - Replaces the empty-canvas message.
 * @slot header-start - A title or logo at the start of the top bar.
 * @slot header-end - Extra controls at the end of the top bar.
 * @slot notice - Extra notices under the provider notices.
 * @csspart header - Top bar.
 * @csspart modes - Mode switch when two or more modes are offered.
 * @csspart settings-dialog - Settings dialog.
 * @csspart settings - Settings key controls.
 * @csspart key - API key controls inside settings.
 * @csspart notices - Notices above the composer.
 * @csspart panes - Switch between conversation and dashboard in a narrow chat.
 * @csspart dashboard-card - Below the answer that drew the dashboard, in a narrow chat: its title and the button that opens it.
 * @csspart conversation - Chips, transcript, notices and composer column.
 * @csspart activity - What happens while a reply is awaited: headline, reasoning and steps.
 * @csspart activity-label - Headline of the activity: the running tool, or that the model thinks.
 * @csspart activity-time - Time since the question was sent.
 * @csspart activity-steps - Scrolling window of tool steps in the activity.
 * @csspart activity-step - One line of that window.
 * @csspart activity-mark - Mark of a line.
 * @csspart activity-mark-running - Mark of a running tool (also carries `activity-mark`).
 * @csspart activity-mark-asking - Mark of a tool that waits for approval (also carries `activity-mark`).
 * @csspart activity-mark-done - Mark of a finished tool (also carries `activity-mark`).
 * @csspart activity-mark-error - Mark of a failed tool (also carries `activity-mark`).
 * @csspart reasoning - The `lr-thinking-panel` with the reasoning a provider offers for display.
 * @csspart steps - Collapsible tool-step list in a reply.
 * @csspart usage - Token-usage line under a reply.
 * @csspart canvas - Dashboard canvas.
 * @csspart data - Tool result table or host template area.
 * @csspart metrics - Render-time metrics when `with-metrics` is set.
 * @csspart composer - Message composer.
 * @csspart pickers - Provider, model and effort pickers.
 * @csspart data-note - Provider line under the composer.
 * @csspart history - History dialog.
 * @csspart history-open - History entry open button.
 * @csspart scripted-nav - Scripted Back and Start over controls.
 * @csspart auth-dialog - Modal sign-in dialog.
 * @csspart auth - Sign-in prompt and `auth` slot.
 * @csspart auth-prompt - Reopen sign-in notice after cancel.
 * @csspart save - Save dashboard button.
 * @csspart more - Narrow top-bar overflow menu.
 * @csspart approval - Inline tool-approval bar.
 * @csspart error - Error alert and retry button.
 * @csspart provisional - Hint over a provisional dashboard.
 * @cssprop [--lr-live-chat-block-size=var(--lr-size-36rem)] - Block size of the element.
 * @cssprop [--lr-live-chat-intrinsic-inline-size=var(--lr-size-20rem)] - Intrinsic inline size.
 * @cssprop [--lr-live-chat-message-gap=var(--lr-space-m)] - Space between messages in the conversation.
 * @cssprop [--lr-live-chat-divider-gap=var(--lr-space-m)] - Space between each pane and divider.
 * @cssprop [--lr-live-chat-radius=max(var(--lr-radius-container),var(--lr-size-0-75rem))] - Tool step and table corners.
 * @cssprop [--lr-live-chat-bubble-radius=max(var(--lr-radius-container),var(--lr-size-1-25rem))] - Corners of message bubbles.
 * @cssprop [--lr-live-chat-assistant-bubble-bg=var(--lr-color-neutral-fill-quiet)] - Reply bubble fill; `transparent` unboxes replies.
 * @cssprop [--lr-live-chat-activity-row-size=calc(1lh + var(--lr-space-2xs))] - Height of one line of the activity's steps.
 * @cssprop [--lr-live-chat-activity-shimmer=45%] - Opacity of the band that moves over the activity headline; `100%` turns it off.
 * @cssprop [--lr-live-chat-composer-radius=max(var(--lr-radius-container),var(--lr-size-1-5rem))] - Corners of the composer.
 */
export class LyraLiveChatElement extends LyraElement<LyraLiveChatEventMap> {
  static override styles = [LyraElement.styles, styles];
  /** @internal Scoped English defaults for this companion. */
  protected static readonly defaultStrings = { ...LYRA_LIVE_STRINGS, ...LIVE_SHARED_STRINGS };

  private modeValue: LiveChatMode = 'scripted';

  /** Where turns go: `scripted`, `browser` (bring your own key) or `server`. Other values act as `scripted`. A change starts a new conversation. */
  @property({
    reflect: true,
    converter: {
      fromAttribute: (value: string | null): LiveChatMode => normalizeMode(value),
      toAttribute: (value: LiveChatMode): string => normalizeMode(value),
    },
  })
  get mode(): LiveChatMode {
    return this.modeValue;
  }
  set mode(value: LiveChatMode) {
    const previous = this.modeValue;
    const normalized = normalizeMode(value);
    this.modeValue = normalized;
    if (this.hasAttribute('mode') && this.getAttribute('mode') !== normalized) {
      this.setAttribute('mode', normalized);
    }
    this.requestUpdate('mode', previous);
  }
  /** Modes the user may switch between; a mode picker appears when two or more are listed. */
  @property({ attribute: false }) modes: LiveChatMode[] = [];
  /** A transport for the mode it declares (required for `scripted`); `browser` and `server` build one otherwise. Keep one object: another one in use starts a new conversation. */
  @property({ attribute: false }) transport?: LiveTransport;
  /** Server mode: the `lyra-live/1` base URL, for example `/api/assistant`. A change starts a new conversation. */
  @property() endpoint = '';
  /** Browser mode: the provider presets offered, first is the default. Empty offers the transport's defaults. */
  @property({ attribute: false }) providers: LivePresetId[] = [];
  /** Browser mode: base URL per preset (required for `custom`; moves a local server off its default port). */
  @property({ attribute: false }) baseUrls: Partial<Record<LivePresetId, string>> = {};
  /** Browser mode: the `anthropic-version` header value, required when `anthropic` is offered. */
  @property({ attribute: 'anthropic-version' }) anthropicVersion = '';
  /** Catalog for generated dashboards, or a loader function called on first need; unset loads lyra-gen's `liveDashboardCatalog` with the first question. */
  @property({ attribute: false }) catalog?: LiveCatalogSource;
  /** Browser mode: host tools the model may call; also what `runTool()` runs outside server mode. */
  @property({ attribute: false }) tools: LiveTool[] = [];
  /** Conversation store. Browser mode appends turns (with a notice); any mode lists it in the history panel. */
  @property({ attribute: false }) history?: ConversationStore;
  /** Hide the history panel, for a store the reader may append to but not list. */
  @property({ type: Boolean, attribute: 'without-history' }) withoutHistory = false;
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
  /** Host data sent with every turn as `context`, such as a period: at most 4 KiB as JSON, 2 KiB in browser mode. `undefined` and `false` send none. */
  @property({ attribute: false }) requestContext?: JsonValue;
  /** Localize host error codes; undefined falls back to the built-in text. */
  @property({ attribute: false }) errorText?: (code: string) => string | undefined;
  /** Show the last dashboard's render time. */
  @property({ type: Boolean, attribute: 'with-metrics', reflect: true }) withMetrics = false;
  /** Hide token usage. */
  @property({ type: Boolean, attribute: 'without-usage', reflect: true }) withoutUsage = false;
  /** Browser mode: asks the provider for the model's reasoning, as short `titles` or a `summary`; `off` asks for none. From the next question on. A server and a `transport` of the page have their own option. */
  @property({ reflect: true, converter: choice(REASONING) }) reasoning: LiveReasoning = 'off';
  /** Below 45rem: `switch` shows the conversation or the dashboard, with the composer always at the bottom; `stacked` puts the dashboard below the composer. */
  @property({ attribute: 'narrow-layout', reflect: true, converter: choice(NARROW_LAYOUTS) }) narrowLayout: LiveNarrowLayout = 'switch';
  /** What shows until the first words of a reply: `steps` (headline and tool steps), `line` (headline only), `dots` (typing indicator, closed steps and a status line) or `none`. */
  @property({ reflect: true, converter: choice(ACTIVITY_MODES) }) activity: LiveActivityMode = 'steps';
  /** Visible lines of the activity's steps, 1 to 10; older steps scroll. */
  @property({ attribute: 'activity-rows', converter: count(ACTIVITY_ROWS) }) activityRows = ACTIVITY_ROWS;
  /** Visible lines of the reasoning a provider offers, 0 to 10; 0 hides it. */
  @property({ attribute: 'activity-reasoning-lines', converter: count(REASONING_LINES) }) activityReasoningLines = REASONING_LINES;
  /** What stays of steps and reasoning once the reply begins: `collapse` (a closed list), `open` or `hide`. */
  @property({ attribute: 'activity-after', reflect: true, converter: choice(ACTIVITY_AFTER) }) activityAfter: LiveActivityAfter = 'collapse';
  /** Leave out the seconds and the time each tool took. */
  @property({ type: Boolean, attribute: 'without-activity-time', reflect: true }) withoutActivityTime = false;
  /** Display name of a tool in steps, status and captions; undefined keeps its name, null keeps the tool out of the activity and the steps. */
  @property({ attribute: false }) toolLabel?: (name: string) => string | null | undefined;
  /** Renders a finished tool step on the canvas: a view, a template, or undefined for the default table. Receives `{ name, input, result, summary? }`, including `result` and `summary` emitted by server-side tools via `toolOutput()` / `ToolOutput`. */
  @property({ attribute: false }) toolResultView?: LiveToolResultView;
  /** Tools offered as chips that call `runTool()`; with a tools-only server they replace the composer. */
  @property({ attribute: false }) quickTools: LiveQuickTool[] = [];
  /** Formats the export button offers: `csv`, `json` (the tables) and `png` (the first chart). */
  @property({ attribute: false }) exportFormats: LiveExportFormat[] = ['csv'];
  /** The fetch used by the built transports, the server history store and `runTool()`. */
  @property({ attribute: false }) fetch?: typeof fetch;
  /** Optional custom handler for `requiresApproval` tool calls; unset shows the element's inline approval bar. */
  @property({ attribute: false }) approveTool?: LiveToolApprovalHandler;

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
  /** The pane a narrow chat shows once there is a dashboard. */
  @state() private pane: LivePane = 'chat';
  /** The canvas changed while the reader looked at the conversation. */
  private unseen = false;
  private wasNarrow = false;
  /** The turn that drew `view`. */
  private boardTurn: number | undefined;
  @state() private notSaved?: LyraLiveStringKey;
  @state() private busy = false;
  @state() private error?: ShownError;
  /** Render time of the latest dashboard in milliseconds, when `with-metrics` is set. */
  @state() private renderMs?: number;
  /** `liveDashboardCatalog`, once loaded for a host that set no `catalog`. */
  @state() private defaultCatalog?: LyraGenCatalog;
  /** Resolved catalog for a lazy `catalog` loader function. */
  @state() private loadedCatalog?: LyraGenCatalog;
  /** Whether `lr-gen-view` is registered. */
  @state() private viewLoaded = false;
  /** Pending tool approval prompts awaiting a user decision. */
  @state() private approvalQueue: Array<{ request: LiveToolApprovalRequest; resolve: (approved: boolean) => void }> = [];

  private readonly announcer = new AnnouncementSinkController(this);
  private messages: LiveMessage[] = [];
  /** Unset until the first turn; a stateful server supplies it in `start`. */
  private conversationId?: string;
  private pending?: PendingPrompt;
  private promptSource: LivePromptSource = 'composer';
  private turnController?: AbortController;
  /** Ends the tool runs of this conversation. */
  private toolController = new AbortController();
  /** Quick tools still running, by name and input. */
  private readonly runningTools = new Set<string>();
  /** Quick tools with non-JSON-serializable input still running, keyed by object identity. */
  private readonly runningToolRefs = new WeakSet<object>();
  private configController?: AbortController;
  /** The configuration read in progress. */
  private configLoad?: Promise<void>;
  /** Counts changes of the transport inputs: a transport built from older ones is discarded. */
  private inputs = 0;
  private built?: LiveTransport;
  /** Where the conversation's turns go: the host's transport, or the mode and its endpoint. */
  private destination?: LiveTransport | string;
  /** The tool runs that the latest change of `destination` ended. */
  private movedFrom?: AbortSignal;
  private keys?: LiveKeyStorage;
  /** Memoized lazy HTTP history store, keyed by `(endpoint, fetch)` so object identity survives async confirmation. */
  private serverStore?: { endpoint: string; fetch: typeof fetch | undefined; store: ConversationStore };
  private configStale = true;
  private generation = 0;
  private retryGeneration = 0;
  private nextTurnId = 1;
  /** The highest revision shown per surface in this conversation. */
  private readonly revisions = new Map<string, number>();
  private renderStarted?: number;
  private loadedCatalogSource?: LiveCatalogSource;
  private catalogLoad?: Promise<LyraGenCatalog>;
  private viewLoading = false;
  /** The conversation (`generation`) whose view parts failed to load; retried after a reset. */
  private viewFailed?: number;
  private readonly focusLink = new ScriptedFocusLink();
  private readonly keepList = listKeeper();

  private readonly t: LiveTranslate = (key, values) => this.localize(key, undefined, values);
  private activityView?: LiveActivityController;
  /** The activity could not load: the typing indicator, the closed steps and the status line show instead. */
  private activityFailed = false;
  private activityLoading = false;
  private readonly headerSize = new HeaderSize(this);
  private readonly barFit = new BarFit(this, { holds: () => this.barHolds, first: () => (this.headerSize.compact ? 1 : 0) });
  private historyPanel?: LiveHistoryController;
  private historyRequest = 0;
  private readonly settings = new LiveSettingsController(this, {
    t: this.t,
    strings: () => this.strings,
    keys: () => this.keys,
    provider: () => ({ id: this.providerId, keyRequired: this.activeMode === 'browser' && this.provider?.keyRequired === true }),
    offerRemember: () => this.rememberKey,
    reload: () => void this.loadConfig(),
  });
  private readonly auth = new LiveAuthController(this, {
    t: this.t,
    strings: () => this.strings,
    required: () => this.phase === 'unauthorized',
    fallBack: () => {
      if (!this.offeredModes.includes('scripted') || this.activeMode === 'scripted') return false;
      this.phase = 'idle';
      this.onMode('scripted');
      return true;
    },
    find: selector => this.renderRoot.querySelector<HTMLElement>(selector),
  });

  constructor() {
    super();
    this.addController(this.barFit);
    this.addController(new KeyboardInset(this, () => this.shownPane !== undefined));
    this.addController(new LiveFocusKeeper(this, () => isScripted(this.currentTransport()), () => this.touch));
  }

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
    this.retryGeneration += 1;
    this.clearApprovals();
    this.turnController?.abort();
    this.turnController = undefined;
    this.endToolRuns();
    this.revisions.clear();
    this.busy = false;
    this.turns = [];
    this.messages = [];
    this.view = undefined;
    this.pane = 'chat';
    this.unseen = false;
    this.boardTurn = undefined;
    this.viewTitle = '';
    this.replay = false;
    this.data = undefined;
    this.provisional = false;
    this.notSaved = undefined;
    this.renderMs = undefined;
    this.renderStarted = undefined;
    this.error = undefined;
    this.pending = undefined;
    this.conversationId = undefined;
  }

  /** Show `view` on the canvas as a live (not replayed) dashboard, and return it as numbered; undefined empties the canvas. */
  private showView(view: LyraGenView | undefined, title: string, provisional = false): LyraGenView | undefined {
    this.clearError('export');
    const shown = this.view = view && this.numbered(view);
    this.boardTurn = undefined;
    this.viewTitle = title;
    this.replay = false;
    this.provisional = provisional;
    this.renderStarted = view && performance.now();
    if (shown) this.emit('lr-live-dashboard', { title, view: shown, provisional });
    else this.renderMs = undefined;
    return shown;
  }

  /**
   * `view` with a revision above every one its surface already showed. `lr-gen-view` refuses to go
   * back, but a stateless server, a rebuilt transport and a `toolResultView` hook start again at the same number.
   */
  private numbered(view: LyraGenView): LyraGenView {
    const last = this.revisions.get(view.surfaceId);
    const next = last !== undefined && view.revision <= last ? { ...view, revision: last + 1 } : view;
    this.revisions.set(next.surfaceId, next.revision);
    return next;
  }

  /** End the tool runs of the conversation on screen; their results are dropped. */
  private endToolRuns(): void {
    this.toolController.abort();
    this.toolController = new AbortController();
  }

  /**
   * Scripted mode: undo the latest choice (`back`) or return to the first step (`restart`) and show
   * that step. Back drops the undone exchange from the transcript; Start over clears it.
   */
  private async navigateScripted(kind: 'back' | 'restart'): Promise<void> {
    const transport = this.currentTransport();
    const navigate = isScripted(transport) ? (kind === 'back' ? transport.back : transport.restart) : undefined;
    if (!isScripted(transport) || !navigate || this.busy) return;
    const undone = kind === 'back' ? transport.conversation?.snapshot.path.at(-1) : undefined;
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
    this.error = undefined;
    this.pending = undefined;
    this.data = undefined;
    const view = navigationView(outcome.view);
    this.showView(view || undefined, outcome.title);
    this.boardTurn = this.turns.at(-1)?.id;
    if (view) return;
    await this.focusChips(false, undone);
  }

  /**
   * An empty scripted step reports no render for the focus link; the choice `undone` by Back, else the first
   * one, or Back without any, takes the focus. With `lost`, only a focus that was lost or was on the choices moves: the reader may be typing elsewhere.
   */
  private async focusChips(lost = false, undone?: string): Promise<void> {
    const { generation, ownerDocument } = this;
    await this.updateComplete;
    const chips = this.renderRoot.querySelector<HTMLElement & { readonly updateComplete?: Promise<boolean> }>('.chips');
    // The choices are disabled until their own update.
    await chips?.updateComplete;
    if (generation !== this.generation) return;
    const { activeElement } = ownerDocument;
    if (lost && activeElement && activeElement !== ownerDocument.body && !(chips && this.shadowRoot?.activeElement === chips)) return;
    // Not the choice that had the tab stop in the step before, which the chips would focus.
    const transport = this.currentTransport();
    const choices = isScripted(transport) ? transport.choices() : [];
    choiceTarget(this.renderRoot, (choices.find(choice => choice.id === undone) ?? choices[0])?.id)?.focus();
  }

  /**
   * Re-read the configuration after a failure or sign-in, or to list missing models, then send the
   * question that did not go through, as the reader edited it in the composer. If the reader
   * cleared the restored question, forget it, dismiss the error and focus the composer without sending.
   */
  retry(): void {
    const attempt = ++this.retryGeneration;
    void (async () => {
      if (this.phase !== 'idle' || !this.config || !this.provider?.models.length) await this.loadConfig();
      if (attempt !== this.retryGeneration || !this.isConnected) return;
      const pending = this.pending;
      if (this.phase !== 'idle' || this.provider?.modelsError || !pending) return;
      const composer = pending.restored ? this.composer : null;
      const edited = composer?.value.trim();
      if (composer && !edited) {
        this.pending = undefined;
        this.error = undefined;
        composer.focus();
      } else if (edited && edited !== pending.prompt.trim()) await this.runTurn(edited, 'composer');
      else await this.runTurn(pending.prompt, pending.source, pending.choiceId);
    })();
  }

  /**
   * Run one host tool without a model and show its result in the live dashboard (see `toolResultView`).
   * Server mode posts `{ name, input, context }` to `{endpoint}/tools`; other modes run the matching
   * entry of `tools`. Failures resolve with `isError: true` and an error code as `output`: `aborted`,
   * without showing anything, when a new conversation, a mode switch or removal ended the run.
   * The run uses `input` as it is at the call; `lr-live-tool` reports what the tool's check made of it.
   */
  async runTool(name: string, input: JsonValue): Promise<LiveToolResult> {
    let used = detached(input);
    // Properties set just before the call decide where the tool runs, and may start a new conversation.
    if (this.hasUpdated && this.isUpdatePending) {
      const { signal: before } = this.toolController, destination = this.currentDestination();
      await this.updateComplete;
      if ((before.aborted && before !== this.movedFrom) || destination !== this.currentDestination()) return { output: 'aborted', isError: true };
    }
    const { signal } = this.toolController;
    const endpoint = this.activeMode === 'server' ? this.endpoint : '';
    const context = boundedContext(this.requestContext, this.config?.limits?.maxContextBytes);
    const tools = Array.isArray(this.tools) ? this.tools : [];
    const result = endpoint && context === false
      ? { output: 'context-too-large', isError: true }
      : await runLiveTool(name, used, {
          endpoint,
          ...(this.fetch ? { fetch: this.fetch } : {}),
          ...(this.config?.limits?.directToolTimeoutMs === undefined ? {} : { directToolTimeoutMs: this.config.limits.directToolTimeoutMs }),
          ...(context === false || context === undefined ? {} : { context }),
          locale: this.effectiveLocale,
          tools,
          conversation: this.messages,
          approveTool: this.handleApproval,
          onAdmitted: admitted => { used = admitted; },
          signal,
        });
    if (signal.aborted) return { output: 'aborted', isError: true };
    const code = typeof result.output === 'string' ? result.output : 'failed';
    if (!result.isError) {
      this.clearError('tool');
      const summary = stepSummary(result.summary);
      this.toolDone({ name, input: used, result: result.output, ...(summary === undefined ? {} : { summary }) });
    } else if (code === 'unauthorized') this.unauthorized();
    else this.showError(code, 'tool');
    return result;
  }

  /** Run a quick tool, unless the same one still runs from an earlier press. */
  private async runQuickTool(tool: LiveQuickTool): Promise<void> {
    let key: string | undefined;
    try {
      key = JSON.stringify([tool.name, tool.input]);
    } catch {
      key = undefined;
    }
    if (key !== undefined) {
      if (this.runningTools.has(key)) return;
      this.runningTools.add(key);
    } else {
      if (this.runningToolRefs.has(tool)) return;
      this.runningToolRefs.add(tool);
    }
    try {
      await this.runTool(tool.name, tool.input);
    } finally {
      if (key !== undefined) this.runningTools.delete(key);
      else this.runningToolRefs.delete(tool);
    }
  }

  /** Report a finished tool step and put its result on the canvas. */
  private toolDone(step: LiveToolStep): void {
    const { generation } = this;
    this.emit('lr-live-tool', step);
    if (generation !== this.generation || !this.isConnected) return;
    const title = this.label(step.name);
    const shown = toolCanvas(step, this.toolResultView, title);
    if (shown && 'view' in shown) this.showView(shown.view, title);
    else if (shown) {
      this.clearError('export');
      this.data = shown.data;
    }
  }

  private hostLabel(name: string): string | null | undefined {
    try {
      return this.toolLabel?.(name);
    } catch {
      return undefined;
    }
  }

  private label(name: string): string {
    const own = this.hostLabel(name);
    return typeof own === 'string' && own.trim() ? own : name;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.configStale = true;
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.historyRequest += 1;
    this.generation += 1;
    this.retryGeneration += 1;
    this.clearApprovals();
    this.configController?.abort();
    this.turnController?.abort();
    this.releaseTurn();
    const running = this.turns.at(-1);
    if (running?.status === 'running') this.dropTurn(running.id, running.prompt);
    if (this.phase === 'loading') this.phase = 'idle';
    this.endToolRuns();
    if (this.catalogLoad) {
      this.catalogLoad = undefined;
      this.loadedCatalogSource = undefined;
    }
    this.focusLink.disconnect();
  }

  protected override firstUpdated(changed: PropertyValues<this>): void {
    super.firstUpdated(changed);
    containTypedText(this.renderRoot);
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (TRANSPORT_INPUTS.some(key => changed.has(key))) {
      this.inputs += 1;
      this.built = undefined;
      if (changed.has('catalog')) {
        this.loadedCatalog = undefined;
        this.loadedCatalogSource = undefined;
        this.catalogLoad = undefined;
        this.viewFailed = undefined;
      }
      if (changed.has('storageNamespace') || changed.has('mode')) this.keys = undefined;
      if (changed.has('mode') || changed.has('endpoint') || changed.has('fetch')) this.serverStore = undefined;
      this.configStale = true;
      this.followDestination(changed.has('transport'));
    }
    this.trackPane(changed);
    if (this.view && (!this.viewLoaded || !this.viewCatalog)) this.loadView();
    this.settings.promptForKey(this.settings.keyState());
  }

  /** A narrow chat under a finger: focus in the composer opens a keyboard over the answer, so only a tap leads there. */
  private get touch(): boolean {
    return this.headerSize.narrow && (this.ownerDocument.defaultView?.matchMedia('(pointer: coarse)').matches ?? false);
  }

  /** The pane a narrow chat shows; undefined while both have room or `narrow-layout` stacks them. */
  private get shownPane(): LivePane | undefined {
    if (!this.headerSize.narrow || oneOf(NARROW_LAYOUTS, this.narrowLayout) !== 'switch') return undefined;
    return this.view || this.data ? this.pane : 'chat';
  }

  /** What stands beside the pane switch in the top bar; undefined without that switch. */
  private get barHolds(): string | undefined {
    if (!this.shownPane || (!this.view && !this.data)) return undefined;
    const nav = scriptedNav(this.currentTransport());
    const labels = (['liveConversation', 'liveCanvas', 'liveApiKey', ...this.offeredModes.map(mode => MODE_KEYS[mode])] as const).map(key => this.t(key));
    return [...labels, !!nav, nav?.canRestart, !!this.view, !!this.settings.keyState(), !!this.historyStore].join('\n');
  }

  /** Marks a dashboard the reader has not seen, and keeps the pane with the focus when the chat turns narrow. */
  private trackPane(changed: PropertyValues<this>): void {
    if (!this.view && !this.data) this.pane = 'chat';
    const narrow = this.shownPane !== undefined;
    if (narrow && !this.wasNarrow && this.shadowRoot?.activeElement?.closest('.canvas-pane')) this.pane = 'dashboard';
    this.wasNarrow = narrow;
    const updated = changed as ReadonlyMap<PropertyKey, unknown>;
    if (this.shownPane !== 'chat' || (!this.view && !this.data)) this.unseen = false;
    else if (updated.has('view') || updated.has('data')) this.unseen = true;
  }

  private async openDashboard(): Promise<void> {
    this.pane = 'dashboard';
    await this.updateComplete;
    // The card is no longer reachable; the heading names what shows now.
    this.shadowRoot?.querySelector<HTMLElement>('.canvas-title')?.focus();
  }

  private currentDestination(): LiveTransport | string {
    const mode = this.activeMode;
    return this.transport?.mode === mode ? this.transport : `${mode}:${mode === 'server' ? this.endpoint : ''}`;
  }

  /** Start a new conversation once turns go somewhere else, so none continues with another provider or server. */
  private followDestination(supplied: boolean): void {
    const destination = this.currentDestination();
    const moved = this.hasUpdated && destination !== this.destination;
    this.destination = destination;
    if (!moved) return;
    this.configController?.abort();
    this.config = undefined;
    this.phase = 'idle';
    this.providerId = '';
    this.modelId = '';
    this.effort = '';
    this.movedFrom = this.toolController.signal;
    this.clearConversation();
    // A choice tree left in the middle of a branch starts over with the transcript; one just supplied stays where the host put it.
    const transport = this.currentTransport();
    if (!supplied && isScripted(transport) && transport.restart && transport.canGoBack?.()) void transport.restart().catch(() => undefined);
  }

  /** The host's catalog (once resolved if lazy), else the default once loaded. */
  private get viewCatalog(): LyraGenCatalog | undefined {
    if (typeof this.catalog === 'function') {
      return this.loadedCatalogSource === this.catalog ? this.loadedCatalog : undefined;
    }
    return this.catalog ?? this.defaultCatalog;
  }

  /** The host's catalog (invoking a lazy loader on first need), else the default catalog. */
  private async resolveCatalog(): Promise<LyraGenCatalog> {
    const source = this.catalog;
    if (typeof source === 'function') {
      if (this.loadedCatalogSource === source && this.loadedCatalog) return this.loadedCatalog;
      if (this.loadedCatalogSource === source && this.catalogLoad) return this.catalogLoad;
      this.loadedCatalogSource = source;
      this.loadedCatalog = undefined;
      const pending = Promise.resolve().then(() => source()).then(resolved => {
        if (!resolved || typeof resolved !== 'object') {
          throw new TypeError('Catalog loader did not return a catalog.');
        }
        if (this.catalogLoad === pending && this.isConnected && this.catalog === source && this.loadedCatalogSource === source) {
          this.loadedCatalog = resolved;
          this.catalogLoad = undefined;
        }
        return resolved;
      }, (error: unknown) => {
        if (this.catalogLoad === pending) {
          this.catalogLoad = undefined;
          this.loadedCatalogSource = undefined;
        }
        throw error;
      });
      this.catalogLoad = pending;
      return pending;
    }
    if (source) return source;
    this.defaultCatalog ??= await loadDefaultCatalog();
    return this.defaultCatalog;
  }

  /** Load what a shown dashboard needs (a placeholder until then); a stale conversation's failure stays silent. */
  private loadView(): void {
    const generation = this.generation;
    const source = this.catalog;
    if (this.viewLoading || this.viewFailed === generation) return;
    this.viewLoading = true;
    void Promise.all([loadGenView(), this.resolveCatalog()]).then(
      () => {
        if (!this.isConnected || generation !== this.generation || this.catalog !== source) return;
        this.viewLoaded = true;
      },
      () => {
        if (!this.isConnected || generation !== this.generation || this.catalog !== source) return;
        this.viewFailed = generation;
        this.showError('failed');
      },
    ).finally(() => {
      this.viewLoading = false;
      if (this.isConnected && this.view && (!this.viewLoaded || !this.viewCatalog) && this.viewFailed !== this.generation) {
        this.loadView();
      }
    });
  }

  protected override updated(): void {
    void this.prepareActivity();
    void defineRendered(this.renderRoot)?.then(loaded => { this.partsSettled(loaded); });
    if (this.configStale && this.isConnected) void this.loadConfig();
    const transport = this.currentTransport();
    const conversation = isScripted(transport) ? transport.conversation : undefined;
    if (this.isConnected) this.focusLink.sync(conversation, this.liveView, this, choiceId => choiceTarget(this.renderRoot, choiceId));
  }

  private get transcriptOptions(): TranscriptOptions {
    const title = this.viewTitle || this.t('liveCanvas');
    return {
      turns: this.turns,
      t: this.t,
      strings: this.strings,
      formatNumber: n => this.formatLocaleNumber(n),
      showUsage: this.activeMode !== 'scripted' && !this.withoutUsage,
      label: name => this.label(name),
      hides: name => this.hostLabel(name) === null,
      toolLabel: this.toolLabel,
      locale: this.effectiveLocale,
      activity: {
        mode: this.activityFailed && this.activity !== 'none' ? 'dots' : oneOf(ACTIVITY_MODES, this.activity),
        after: oneOf(ACTIVITY_AFTER, this.activityAfter),
        rows: countUpToTen(this.activityRows, 1, ACTIVITY_ROWS),
        reasoningLines: countUpToTen(this.activityReasoningLines, 0, REASONING_LINES),
        time: !this.withoutActivityTime,
      },
      view: this.activityView,
      board: this.shownPane && this.view && this.boardTurn !== undefined
        ? { turn: this.boardTurn, title, card: renderDashboardCard(title, this.t, this.strings, () => void this.openDashboard()) }
        : undefined,
    };
  }

  private loadActivity(): ReturnType<typeof loadActivity> {
    return loadActivity();
  }

  /** Loads the display once there is something for it to show: a wait with a headline, or reasoning. */
  private async prepareActivity(): Promise<void> {
    if (this.activityView || this.activityLoading || this.activityFailed || !this.isConnected) return;
    const mode = oneOf(ACTIVITY_MODES, this.activity);
    const headline = mode === 'steps' || mode === 'line';
    if (!this.turns.some(turn => turn.reasoning !== undefined || (headline && isWaiting(turn)))) return;
    this.activityLoading = true;
    try {
      const { LiveActivityController } = await this.loadActivity();
      // An element that comes back asks again.
      if (this.isConnected) this.activityView = new LiveActivityController(this, {
        turn: () => this.turns.at(-1),
        options: () => this.transcriptOptions,
        say: text => void this.announcer.announce(text),
      });
    } catch {
      this.activityFailed = true;
    }
    this.activityLoading = false;
    this.requestUpdate();
  }

  private get activeMode(): LiveChatMode {
    return normalizeMode(this.mode);
  }

  private get offeredModes(): LiveChatMode[] {
    return Array.isArray(this.modes) ? this.modes.filter(m => MODES.includes(m)) : [];
  }

  private get groupLabel(): string {
    const own = this.getAttribute('aria-label');
    if (own === '') return '';
    if (own !== null && own.trim()) return own;
    return this.t('liveChatLabel');
  }

  private currentTransport(): LiveTransport | undefined {
    if (this.transport?.mode === this.activeMode) return this.transport;
    return this.built?.mode === this.activeMode ? this.built : undefined;
  }

  /** The transport for the current mode, building the browser or server one on first use; starts over when an input changes meanwhile. */
  private async resolveTransport(): Promise<LiveTransport | undefined> {
    for (;;) {
      const mode = this.activeMode;
      const { inputs } = this;
      const current = (): boolean => inputs === this.inputs && mode === this.activeMode;
      if (mode === 'browser' && !this.keys) {
        const keys = await createKeys(this.storageNamespace);
        if (!current()) continue;
        this.keys ??= keys;
      }
      const own = this.currentTransport();
      if (own) return own;
      const built = await buildTransport(
        mode,
        {
          endpoint: this.endpoint,
          fetch: this.fetch,
          tools: this.tools,
          providers: this.providers,
          baseUrls: this.baseUrls,
          anthropicVersion: this.anthropicVersion,
          history: this.history,
          system: this.system,
          reasoning: oneOf(REASONING, this.reasoning),
          approveTool: this.handleApproval,
        },
        this.keys,
        () => this.resolveCatalog(),
      );
      if (!current()) continue;
      // A build that ran beside this one may have finished first; both callers use that one.
      return this.currentTransport() ?? (this.built = built);
    }
  }

  private loadConfig(): Promise<void> {
    const load = this.readConfig().finally(() => {
      if (this.configLoad === load) this.configLoad = undefined;
    });
    this.configLoad = load;
    return load;
  }

  /** Wait out a configuration read, also one the pending render is about to start, so a turn sees the current limits. */
  private async configSettled(): Promise<void> {
    await this.updateComplete;
    while (this.configLoad) await this.configLoad;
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
      this.reportModels();
      return;
    }
    this.phase = 'loading';
    try {
      const config = await transport.config(controller.signal, this.providerId || undefined);
      if (controller.signal.aborted) return;
      this.config = config;
      this.phase = 'idle';
      this.syncSelection();
      this.reportModels();
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = isRecord(error) && typeof error['code'] === 'string' ? error['code'] : 'failed';
      if (code === 'unauthorized') this.unauthorized();
      else {
        this.phase = 'error';
        this.showError(code, 'config');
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

  private pickProvider(id: string): void {
    this.providerId = id;
    this.modelId = '';
    this.syncSelection();
    // A provider without keys lists its models only once selected.
    if (this.provider?.keyRequired === false && !this.provider.models.length) void this.loadConfig();
    else this.reportModels();
  }

  /** Say why the selected provider lists no models; a read that worked clears the last configuration error. */
  private reportModels(): void {
    const code = this.provider?.modelsError;
    if (code) this.showError(code, 'config');
    else this.clearError('config');
  }

  private unauthorized(): void {
    this.phase = 'unauthorized';
    this.auth.request();
    this.emit('lr-live-unauthorized');
    // A listener may have switched the mode or removed the element.
    if (this.phase !== 'unauthorized' || !this.isConnected) return;
    this.announcer.announce(this.t('liveUnauthorized'), 'assertive');
  }

  private errorMessage({ code, source }: ShownError): string {
    let own: string | undefined;
    try {
      own = this.errorText?.(code);
    } catch {
      own = undefined;
    }
    if (typeof own === 'string' && own.trim()) return cutText(own, MAX_ERROR_TEXT);
    if (code === 'too-long' && source === 'reply') return this.t('liveReplyCut');
    const key: LyraLiveStringKey = Object.hasOwn(LIVE_ERROR_KEYS, code)
      ? (LIVE_ERROR_KEYS as Record<string, LyraLiveStringKey>)[code]!
      : 'liveErrorFailed';
    return this.t(key);
  }

  private showError(code: string, source?: ShownError['source']): void {
    const shown: ShownError = { code, ...(source ? { source } : {}) };
    this.error = shown;
    this.emit('lr-live-error', { code });
    // A listener may have started a new conversation, removed the element, or caused a later error that spoke for itself.
    if (this.error !== shown || !this.isConnected) return;
    this.announcer.announce(this.errorMessage(shown), code === 'aborted' ? 'polite' : 'assertive');
  }

  /** Remove the error on screen if it came from `source`. */
  private clearError(source: 'tool' | 'config' | 'parts' | 'history' | 'export'): void {
    if (this.error?.source === source) this.error = undefined;
  }

  private partsMissing = false;

  /** Say once that a control could not be loaded; every later update tries again and takes it back. */
  private partsSettled(loaded: boolean): void {
    if (!this.isConnected || loaded !== this.partsMissing) return;
    this.partsMissing = !loaded;
    if (loaded) this.clearError('parts');
    else if (!this.error) this.showError('failed', 'parts');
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

  /** Why the current limits refuse a question, if they do. */
  private refusal(text: string): LiveErrorCode | undefined {
    const limits = this.config?.limits;
    if (boundedContext(this.requestContext, limits?.maxContextBytes) === false) return 'context-too-large';
    return text.length > (limits?.maxPromptChars ?? MAX_PROMPT) ? 'too-long' : undefined;
  }

  /**
   * Ask one question. The turn runs from this moment, also while the configuration still loads, so a
   * second press sends nothing and Stop, a new conversation, a mode switch and removal end it.
   */
  private async runTurn(prompt: string, source: LivePromptSource, choiceId?: string): Promise<void> {
    const text = prompt.trim();
    if (this.busy || !text || this.toolsOnly) return;
    const refused = this.configLoad || this.configStale ? undefined : this.refusal(text);
    if (refused) {
      this.showError(refused);
      return;
    }
    const { generation } = this;
    const controller = new AbortController();
    const { signal } = controller;
    const id = this.nextTurnId++;
    this.turnController = controller;
    this.busy = true;
    this.error = undefined;
    this.notSaved = undefined;
    this.pending = undefined;
    this.turns = [...this.turns, { id, prompt: text, reply: '', steps: [], status: 'running', startedAt: performance.now() }];
    const composer = this.composer;
    // The answer appears in the conversation.
    this.pane = 'chat';
    // The question leaves the composer; a draft beside an example or scripted chip stays.
    if (composer?.value.trim() === text) composer.value = '';
    loadAhead(() => this.resolveCatalog());
    this.activityFailed = false;
    if (this.activity === 'none') this.announcer.announce(this.t('liveWorking'));

    const prepared = await orAborted(this.prepareTurn(text), signal).catch((): LiveErrorCode => 'failed');
    if (generation !== this.generation) return;
    const ready = signal.aborted ? 'aborted' : prepared;
    if (!ready || typeof ready === 'string') {
      this.releaseTurn();
      if (ready) this.failTurn(id, { prompt, source, choiceId }, ready);
      else this.dropTurn(id);
      return;
    }
    this.emit('lr-live-prompt', { source });
    if (generation !== this.generation || signal.aborted || !this.isConnected) {
      if (generation === this.generation && this.isConnected) {
        this.releaseTurn();
        this.failTurn(id, { prompt, source, choiceId }, 'aborted');
      }
      return;
    }
    if (!this.conversationId && !this.config?.stateful) this.conversationId = newConversationId();
    const request: LiveSendRequest = {
      prompt: text,
      history: this.messages,
      ...(this.conversationId ? { conversationId: this.conversationId } : {}),
      locale: this.effectiveLocale,
      ...(this.providerId ? { provider: this.providerId } : {}),
      ...(this.modelId ? { model: this.modelId } : {}),
      ...(this.effort ? { effort: this.effort } : {}),
      ...(ready.viewContext ? { viewContext: ready.viewContext } : {}),
      ...(ready.context === undefined ? {} : { context: ready.context }),
      ...(choiceId === undefined ? {} : { choiceId }),
    };
    const { data } = this;

    const started = performance.now();
    let conversationId = '';
    let components = 0;
    let boards = 0;
    await readTurn(() => ready.transport.send(request, signal), {
      signal,
      view: this.ownerDocument.defaultView ?? window,
      onEvent: event => {
        if (generation !== this.generation || !this.isConnected) return;
        if (event.type === 'start') conversationId = event.conversationId;
        else {
          if (event.type === 'dashboard') boards += 1;
          components = this.applyEvent(id, event) ?? components;
        }
      },
      onEnd: event => {
        if (generation !== this.generation) return;
        this.releaseTurn();
        if (event?.type !== 'done') {
          this.failTurn(id, { prompt, source, choiceId }, signal.aborted ? 'aborted' : event?.code ?? 'network', 'reply');
          return;
        }
        // Only now: a server keeps no conversation for a first turn that failed or was stopped.
        if (isConversationId(conversationId)) this.conversationId = conversationId;
        const emptied = !boards && isEmptyStep(ready.transport);
        if (emptied) {
          this.showView(undefined, '');
          // The table of an earlier step goes too, one from this turn stays.
          if (this.data === data) this.data = undefined;
        }
        this.finishTurn(id, text, event, performance.now() - started, components);
        if (emptied) void this.focusChips(true);
      },
      onLate: event => {
        // The next question may already be running; only the latest answer gets the notice.
        if (event.type !== 'status' || generation !== this.generation || this.turns.at(-1)?.id !== id) return;
        if (event.tool === 'history-conflict') this.notSaved = 'liveErrorConflict';
        else if (event.tool === 'history-failed') this.notSaved = 'liveNotSaved';
      },
    });
  }

  /** What a question needs once the configuration is known, or why it cannot be sent; nothing from a server that only runs tools. */
  private async prepareTurn(text: string): Promise<PreparedTurn | LiveErrorCode | undefined> {
    await this.configSettled();
    if (this.toolsOnly) return undefined;
    const refused = this.refusal(text);
    if (refused) return refused;
    const context = boundedContext(this.requestContext, this.config?.limits?.maxContextBytes);
    const transport = await this.resolveTransport().catch(() => undefined);
    if (!transport) return 'request';
    const viewContext = await readerContext(this.liveView, this.viewCatalog).catch(() => undefined);
    return { transport, context: context === false ? undefined : context, viewContext };
  }

  private releaseTurn(): void {
    this.turnController = undefined;
    this.busy = false;
    this.provisional = false;
  }

  /** Restore a stopped or failed question only when there is no newer draft. */
  private dropTurn(id: number, prompt?: string): boolean {
    this.turns = this.turns.filter(turn => turn.id !== id);
    const composer = this.composer;
    if (!prompt || !composer || composer.value) return false;
    composer.value = prompt;
    return true;
  }

  /** Apply one in-turn event; returns the node count when it delivered a dashboard. */
  private applyEvent(id: number, event: LiveWireEvent): number | undefined {
    const { generation } = this;
    if (event.type === 'dashboard') {
      if (!isRecord(event.view) || !isRecord(event.view['root'])) return undefined;
      const view = this.showView(event.view as unknown as LyraGenView, event.title, event.provisional === true)!;
      this.boardTurn = id;
      return countNodes(view);
    }
    if (event.type === 'tool' && event.state === 'done') {
      const { view } = this;
      const summary = stepSummary(event.summary);
      this.toolDone({ name: event.name, input: event.input, result: event.result, ...(summary === undefined ? {} : { summary }) });
      if (view !== this.view) this.boardTurn = id;
      if (generation !== this.generation || !this.isConnected) return undefined;
    }
    this.turns = this.turns.map(turn => (turn.id === id ? applyTurnEvent(turn, event) : turn));
    return undefined;
  }

  private finishTurn(id: number, prompt: string, done: Extract<LiveWireEvent, { type: 'done' }>, ms: number, components: number): void {
    let reply = '';
    const cut = done.stopReason === 'max-tokens';
    this.turns = this.turns.map(turn => {
      if (turn.id !== id) return turn;
      reply = turn.reply;
      return { ...turn, status: 'done', tool: undefined, usage: done.usage, usageSource: done.usageSource, ...(cut ? { cut } : {}), ...(typeof done.turnsLeft === 'number' ? { turnsLeft: done.turnsLeft } : {}) };
    });
    if (done.history?.length) this.messages = done.history;
    else {
      this.messages = [...this.messages, { role: 'user', parts: [{ type: 'text', text: prompt }] }];
      if (reply) this.messages.push({ role: 'assistant', parts: [{ type: 'text', text: reply }] });
    }
    // A server reports here that it did not store the answer; a browser-mode store does so later.
    if (done.saved === false) this.notSaved = 'liveNotSaved';
    // The canvas announces a dashboard itself.
    const spoken = spokenReply(reply) || (components ? '' : this.t('liveReplyComplete'));
    if (spoken) {
      this.announcer.announce(cut ? this.t('liveReplyWithNotice', { reply: spoken, notice: this.t('liveReplyCut') }) : spoken);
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

  /** Drop the failed exchange, put the prompt back unless a draft is there, and remember it for `retry()`. */
  private failTurn(id: number, question: Omit<PendingPrompt, 'restored'>, code: string, failed?: 'reply'): void {
    const restored = this.dropTurn(id, question.prompt);
    this.pending = { ...question, restored };
    if (code === 'unauthorized') this.unauthorized();
    else this.showError(code, failed);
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
    if (!this.touch) composer.focus();
  }

  private onReady(event: Event): void {
    const detail = (event as CustomEvent<LyraGenReady>).detail;
    const { view } = this;
    // The canvas was emptied or got its next revision or another surface, and the element only has to render it.
    if (!view || (detail && (detail.surfaceId !== view.surfaceId || detail.revision < view.revision))) return;
    this.focusLink.noteReady(detail, this.liveView);
    if (this.withMetrics && this.renderStarted !== undefined) {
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
    const { generation } = this;
    if (!format || this.emit('lr-live-export', { format }, { cancelable: true }).defaultPrevented) return;
    const isCurrent = (): boolean => generation === this.generation && this.isConnected;
    if (!isCurrent()) return;
    const table = this.data && !isTemplate(this.data) ? this.data : undefined;
    void import('./live-chat-export.js')
      .then(({ exportCanvas }) => {
        if (!isCurrent()) return true;
        return exportCanvas(format, this.liveView, table, this.effectiveLocale, this.ownerDocument, isCurrent);
      })
      .catch(() => false)
      .then(exported => {
        if (!isCurrent()) return;
        if (exported) this.clearError('export');
        else this.showError('failed', 'export');
      });
  }

  /** `lr-live-save`, then by default download the dashboard as lyra-gen's saved-dashboard JSON. */
  private onSave(): void {
    // The complete view: what the canvas displays has lost its bindings, actions and isolated components.
    const { view, viewCatalog: catalog } = this;
    const legacy = this.replay || (this.viewOptions as LiveViewOptions | null)?.legacy === true;
    const { generation } = this;
    if (!view || !catalog || this.emit('lr-live-save', { title: this.viewTitle, view }, { cancelable: true }).defaultPrevented) return;
    if (generation !== this.generation || !this.isConnected) return;
    const title = this.viewTitle;
    void import('./live-chat-save.js')
      .then(({ saveDashboard }) => {
        if (generation !== this.generation || !this.isConnected) return;
        saveDashboard(view, title, catalog, this.ownerDocument, legacy);
      })
      .catch(() => {
        if (generation === this.generation && this.isConnected) this.showError('failed');
      });
  }

  private onMode(mode: LiveChatMode): void {
    if (!MODES.includes(mode) || mode === this.activeMode) return;
    this.mode = mode;
    this.reset();
    this.emit('lr-live-mode-change', { mode });
  }

  private get historyStore(): ConversationStore | undefined {
    if (this.withoutHistory) return undefined;
    if (this.history) return this.history;
    if (this.activeMode !== 'server' || !this.endpoint || !this.config?.history) return undefined;
    if (!this.serverStore || this.serverStore.endpoint !== this.endpoint || this.serverStore.fetch !== this.fetch) {
      this.serverStore = { endpoint: this.endpoint, fetch: this.fetch, store: lazyHttpStore(this.endpoint, this.fetch) };
    }
    return this.serverStore.store;
  }

  private loadHistory(): Promise<typeof import('./live-chat-history.js')> {
    return import('./live-chat-history.js');
  }

  /** Load the list, date formatter and replay logic only when the reader opens history. */
  private async showHistory(): Promise<void> {
    const store = this.historyStore;
    if (!store || !this.isConnected) return;
    if (!this.historyPanel) {
      const request = ++this.historyRequest;
      const current = (): boolean => request === this.historyRequest && this.isConnected && store === this.historyStore;
      let panel: typeof import('./live-chat-history.js');
      try {
        panel = await this.loadHistory();
      } catch {
        if (current()) this.showError('failed', 'history');
        return;
      }
      if (!current()) return;
      this.clearError('history');
      this.historyPanel = new panel.LiveHistoryController(this, {
        t: this.t,
        strings: () => this.strings,
        locale: () => this.effectiveLocale,
        direction: () => this.effectiveDirection,
        store: () => this.historyStore,
        busy: () => this.busy,
        conversation: () => `${this.generation}:${this.nextTurnId}`,
        onError: code => this.showError(code),
        onRestore: (records, id) => {
          // A store keeps browser and hosted turns apart: turns of the other mode go on as a new conversation.
          const other = this.activeMode === 'server' ? 'byok' : 'hosted';
          const foreign = this.activeMode !== 'scripted' && records.some(record => record.mode === other);
          this.restore(panel.restoreConversation(records, this.nextTurnId), foreign ? '' : id);
        },
      });
      // The controller joined after the host's update. Seed its store before starting the first list.
      this.historyPanel.hostUpdate();
    }
    this.historyPanel.show();
  }

  private restore(restored: RestoredConversation, conversationId: string): void {
    this.reset();
    this.nextTurnId += restored.turns.length;
    this.turns = restored.turns;
    this.messages = restored.messages;
    const view = this.view = restored.view && this.numbered(restored.view);
    this.viewTitle = restored.title;
    this.boardTurn = restored.boardTurn;
    this.replay = true;
    if (isConversationId(conversationId)) this.conversationId = conversationId;
    if (view) this.emit('lr-live-dashboard', { title: restored.title, view, provisional: false });
  }

  private clearApprovals(): void {
    if (!this.approvalQueue.length) return;
    const pending = this.approvalQueue;
    this.approvalQueue = [];
    for (const item of pending) item.resolve(false);
  }

  /** Answer the request on screen. The second click of a double click would hit a request the reader has not read. */
  private answerApproval(shown: { resolve(approved: boolean): void }, approved: boolean) {
    return (event: MouseEvent): void => {
      if (event.detail < 2) {
        this.approvalQueue = this.approvalQueue.filter(item => item !== shown);
        shown.resolve(approved);
      }
    };
  }

  private readonly handleApproval: LiveToolApprovalHandler = async (request, signal) => {
    if (this.approveTool) return await this.approveTool(request, signal);
    if (signal.aborted || !this.isConnected) return false;
    return await new Promise<boolean>(resolve => {
      const done = (approved: boolean): void => {
        signal.removeEventListener('abort', onAbort);
        resolve(approved);
      };
      const entry = { request, resolve: done };
      const onAbort = (): void => {
        this.approvalQueue = this.approvalQueue.filter(item => item !== entry);
        done(false);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      this.approvalQueue = [...this.approvalQueue, entry];
      this.announcer.announce(this.t('liveApprovalPrompt', { tool: this.label(request.name) }), 'polite');
    });
  };

  private renderApproval(): TemplateResult | typeof nothing {
    const active = this.approvalQueue[0];
    if (!active) return nothing;
    let preview = '';
    const { args } = active.request;
    // A tool without arguments has nothing to show; every other value is shown, `null` too.
    if (!isRecord(args) || Object.keys(args).length > 0) {
      try {
        const serialized = JSON.stringify(args);
        preview = serialized.length > 240 ? `${cutText(serialized, 239)}…` : serialized;
      } catch {
        preview = '';
      }
    }
    return staticHtml`<div part="approval" class="approval" role="region" aria-label=${this.t('liveApprovalTitle')} data-tool=${active.request.name}>
      <div class="approval-body">
        <p>${this.t('liveApprovalPrompt', { tool: this.label(active.request.name) })}</p>
        ${preview ? html`<p class="approval-args" dir="ltr">${preview}</p>` : nothing}
      </div>
      <div class="approval-actions">
        <${buttonTag} class="live-button" size="s" variant="brand" appearance="accent" data-action="approve-tool" .strings=${this.strings} @click=${this.answerApproval(active, true)}>${this.t('liveApprove')}</${buttonTag}>
        <${buttonTag} class="live-button" size="s" appearance="outlined" data-action="deny-tool" .strings=${this.strings} @click=${this.answerApproval(active, false)}>${this.t('liveDeny')}</${buttonTag}>
      </div>
    </div>`;
  }

  private renderAlert(): TemplateResult | typeof nothing {
    if (this.phase === 'unauthorized') return this.auth.renderPrompt();
    if (!this.error) return nothing;
    const { code, source } = this.error;
    // Listing models again cannot help with a refused key; sending the question once it was replaced can.
    const final = FINAL_CODES.has(code) && !(code === 'too-long' && source === 'reply');
    const retry = !final && (this.pending !== undefined || this.phase === 'error' || (source === 'config' && code !== 'provider-auth'));
    let action: TemplateResult | typeof nothing = nothing;
    if (FULL_CODES.has(code)) action = staticHtml`<${buttonTag} class="live-button" size="s" data-action="error-reset" .strings=${this.strings} @click=${() => this.reset()}>${this.t('liveReset')}</${buttonTag}>`;
    else if (retry) action = staticHtml`<${buttonTag} class="live-button" size="s" data-action="retry" .strings=${this.strings} @click=${() => this.retry()}>${this.t('liveRetry')}</${buttonTag}>`;
    return html`<div part="error" class="error" data-code=${code}>
      <p>${this.errorMessage(this.error)}</p>
      ${action}
    </div>`;
  }

  protected override render(): TemplateResult {
    const transport = this.currentTransport();
    const mode = this.activeMode;
    const key = this.settings.keyState();
    const controls: ControlsOptions = {
      t: this.t,
      strings: this.strings,
      mode,
      config: this.config,
      provider: this.provider,
      model: this.model,
      effort: this.effort,
      disabled: this.busy,
      key,
      stored: mode === 'browser' && this.history !== undefined,
      notSaved: this.notSaved,
      onProvider: id => this.pickProvider(id),
      onModel: id => { this.modelId = id; this.syncSelection(); },
      onEffort: effort => { this.effort = effort; },
      onKey: (value, remember) => this.settings.setKey(value, remember),
      onRemember: remember => this.settings.remember(remember),
      onForget: () => this.settings.setKey(null),
    };
    const keyMissing = key !== undefined && !key.stored;
    const formats = Array.isArray(this.exportFormats) ? this.exportFormats.filter(format => EXPORT_FORMATS.includes(format)) : [];
    const viewOptions = isRecord(this.viewOptions) ? (this.viewOptions as LiveViewOptions) : {};
    const chips = renderChips({
      t: this.t,
      strings: this.strings,
      transport,
      examples: this.turns.length || this.toolsOnly || !Array.isArray(this.examples) ? [] : this.examples,
      quickTools: Array.isArray(this.quickTools) ? this.quickTools : [],
      label: name => this.label(name),
      disabled: this.busy,
      keep: this.keepList,
      onPrompt: (text, choiceId) => void this.runTurn(text, 'example', choiceId),
      onTool: tool => void this.runQuickTool(tool),
    });
    const pane = this.shownPane;
    const board = !!this.view || !!this.data;
    return staticHtml`<div class="base" data-pane=${pane ?? nothing} ?data-empty=${!board} role="group" aria-label=${this.groupLabel}>
      ${renderHeader({
        t: this.t,
        strings: this.strings,
        mode,
        modes: this.offeredModes,
        disabled: this.busy,
        keep: this.keepList,
        onMode: m => this.onMode(m),
        step: this.barFit.step,
        panes: pane && board ? renderPaneSwitch({ t: this.t, strings: this.strings, keep: this.keepList, pane, unseen: this.unseen ? this.viewTitle || this.t('liveCanvas') : undefined, icons: this.barFit.step === ICON_STEP, onPane: next => { this.pane = next; } }) : undefined,
        nav: scriptedNav(transport),
        hasView: !!this.view,
        hasData: !!this.view || !!this.data,
        formats,
        settings: mode !== 'scripted' && key ? { attention: keyMissing } : undefined,
        history: !!this.historyStore,
        onNavigate: kind => void this.navigateScripted(kind),
        onReset: () => this.reset(),
        onSave: () => this.onSave(),
        onExport: e => this.onExport(e),
        onSettings: () => this.settings.show(),
        onHistory: () => void this.showHistory(),
      })}
      <${splitPanelTag} class="split" position="40" stack-breakpoint="45rem" .strings=${this.strings}>
        <section slot="start" part="conversation" class="conversation" aria-label=${this.t('liveConversation')}>
          <${chatViewportTag} class="viewport" ?inert=${pane === 'dashboard'} label=${this.t('liveConversation')} .strings=${this.strings}>${renderTranscript(this.transcriptOptions)}${chips}</${chatViewportTag}>
          <div class="foot">${this.renderApproval()}
          ${this.renderAlert()}
          ${renderNotices(controls)}
          ${this.toolsOnly ? nothing : renderComposer(controls, keyMissing || this.phase === 'unauthorized', this.onSubmit, () => this.stop(), () => { this.promptSource = 'composer'; })}</div>
        </section>
        <div slot="end" class="canvas-pane" ?inert=${pane === 'chat'}>${renderCanvas({
          t: this.t,
          strings: this.strings,
          conversation: this.generation,
          view: this.view,
          title: this.viewTitle,
          catalog: this.viewLoaded ? this.viewCatalog : undefined,
          viewOptions,
          replay: this.replay,
          provisional: this.provisional,
          data: this.data,
          toolsOnly: this.toolsOnly,
          metrics: this.withMetrics && this.renderMs !== undefined ? this.t('liveMetrics', { ms: this.formatLocaleNumber(this.renderMs) }) : undefined,
          onAction: e => this.onAction(e),
          onReady: e => this.onReady(e),
          // Data cells preserve signed zero, which the ordinary count formatter normalizes.
          formatNumber: (n, options) => Object.is(n, -0) ? n.toLocaleString(this.effectiveLocale, options) : this.formatLocaleNumber(n, options),
          locale: this.effectiveLocale,
        })}</div>
      </${splitPanelTag}>
      ${this.historyPanel?.render() ?? nothing}
      ${this.settings.renderDialog(renderSettings(controls))}
      ${this.auth.renderDialog()}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap { 'lr-live-chat': LyraLiveChatElement }
}
