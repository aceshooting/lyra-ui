/**
 * Configuration of `createLiveChatHandler`: the public option types, their resolution into the
 * frozen settings every route reads, and the per-provider model lists (static, or listed from the
 * provider and cached).
 */
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import { LiveProviderError, type LiveConnector, type LiveModelInfo } from './connector.js';
import { buildLiveSystemPrompt, readElementDocsTool, type DashboardRenderWith, type LiveDashboardChecker } from './dashboard-tools.js';
import type { ConversationStore, LiveOwner, LiveOwnerScope } from './history.js';
import { clampLimits, clampOptionalMaxTokens, type LiveLimits, type LiveTurnEndings, type ResolvedLiveLimits } from './loop.js';
import { isLoopbackUrl, resolvePreset, type LivePresetId } from './providers.js';
import type { LiveRequestExtensions, LiveRequestExtensionsInput } from './request-extensions.js';
import { orAborted } from './time-limit.js';
import type { LiveTool } from './tools.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveMessage, LiveReasoning, LiveToolApprovalHandler, LiveUsage } from './types.js';
import { withoutTrailingSlashes } from './url-path.js';

/** The `/config` protocol identifier this handler speaks. */
export const LIVE_PROTOCOL = 'lyra-live/1';

/** One server-held provider. Adding a key is a config change: one more entry in `providers`. */
export interface LiveServerProvider {
  /** The connector, already holding its key; the handler never reads or reports the key. */
  connector: LiveConnector;
  /** Picker label; defaults to the preset's label, else the provider id. */
  label?: string;
  /** Allowed models (ids, or entries with a label and efforts), or `'list'` to allow what `connector.listModels()` reports (cached 10 minutes). */
  models: (string | LiveModelInfo)[] | 'list';
  /** Efforts allowed for models that do not list their own; none when absent. */
  efforts?: LiveEffort[];
  /** The preset the connector was built from; with `baseUrl` it decides `dataLeavesHost`. */
  preset?: LivePresetId;
  /** The base URL the connector was built with. Pass the same value given to `createConnector`. */
  baseUrl?: string;
  /** Overrides the computed disclosure flag. Without it, only a self-hosted preset or base URL on a loopback host reports false. */
  dataLeavesHost?: boolean;
  /** The model the picker preselects (`/config` `defaultModel`). Must be one of static `models`; a listed provider reports it only while the list holds it. */
  defaultModel?: string;
  /** The effort preselected in `/config` (when efforts are advertised) and used server-side when `POST /chat` omits `effort`. May be set even when `efforts` is empty to hide the effort picker while still sending a server-side default effort. */
  defaultEffort?: LiveEffort;
  /** Optional output-token cap per model call for this provider, overriding `limits.maxTokens` (1 to 64000; non-finite or `<= 0` falls back to `limits.maxTokens`). */
  readonly maxTokens?: number;
}

/** One server-held conversation: the neutral history and the revision of its last accepted dashboard. */
export interface LiveTranscript {
  history: LiveMessage[];
  revision: number;
}

/**
 * Server-side conversation state; passing one makes the handler stateful (`/config` reports
 * `stateful: true`). The client then sends only `conversationId`; an unknown id is 404 `request`.
 * A new conversation is saved empty before its `start` event, so a first turn that fails or is
 * stopped can be sent again under the same id; after that only successful turns are saved, before
 * their `done` event. With an `identify` hook, keep the owner on `save` and answer `undefined` for a
 * conversation outside `scope`.
 *
 * Each call has 10 seconds; if it takes longer, that counts as a failure. When `load` fails, the
 * request answers 500 `failed`; when the save before `done` fails, the turn ends with the error
 * `failed`. When the empty first save fails, the turn goes on under a new conversation id, so the save
 * before `done` is the first one with that id, and a late empty save replaces nothing. A call that took
 * too long is not cancelled, so give your database calls a shorter limit: a late save of an earlier
 * turn could overwrite a newer one.
 */
export interface LiveTranscriptStore {
  load(conversationId: string, scope?: LiveOwnerScope): Promise<LiveTranscript | undefined>;
  save(conversationId: string, transcript: LiveTranscript, scope?: LiveOwnerScope): Promise<void>;
}

/**
 * What `rateLimit` answers: a verdict, optionally with a retry delay (sent as `retry-after`), the
 * turns left (folded into `done.turnsLeft`) and `release`, which the handler calls exactly once when
 * the admitted work ends (a chat turn when its stream closes, failed or not; a tool run or history
 * append when its response is ready). `release` lets a limiter keep one turn per session busy.
 */
export type LiveRateLimitResult = boolean | { ok: boolean; retryAfterMs?: number; remaining?: number; release?: () => void };

/** Per-turn choices from the host's `turnOptions` hook. */
export interface LiveTurnOptions {
  /** `false` leaves the connector's provider-run server tools (web search, fetch) out of this turn. */
  serverTools?: boolean;
}

/** The rate-limited actions. */
export type LiveRateLimitKind = 'chat' | 'tool' | 'history-append';

/** Per-turn metrics for host logs. Never carries prompt text, replies, tool data or keys. */
export interface LiveTurnReport {
  provider: string;
  model: string;
  conversationId: string;
  usage: LiveUsage;
  /** Wall time of the turn in milliseconds. */
  ms: number;
  /** Model calls made, retries included; a request refused for titles and repeated counts once. */
  rounds: number;
  outcome: 'ok' | 'error' | 'refusal';
  errorCode?: LiveErrorCode;
  costUsd?: number;
  /** The caller, as named by `identify`. */
  owner?: LiveOwner;
  /** The provider's policy category of a refusal, when it names one (for example `'cyber'`). Never sent to the client. */
  refusalCategory?: string;
}

/** A validated `/chat` request body, as passed to the `context` hook. */
export interface LiveChatRequestBody {
  provider: string;
  model: string;
  effort?: LiveEffort;
  prompt: string;
  conversationId: string;
  locale?: string;
  /** The element's `requestContext`: untrusted page data, never an authorization input. */
  context?: JsonValue;
}

/** Handler bounds: the agent-loop limits plus the request and direct-tool bounds. */
export interface LiveHandlerLimits extends LiveLimits {
  /** Request body ceiling in bytes, history included; default 262144, range 1024 to 4194304. */
  maxBodyBytes?: number;
  /** History messages per request; default `min(maxTurns * 2 * maxRounds, 1200)` (120 with defaults), cap 1200. Over it: 400 `conversation-full`. */
  maxMessages?: number;
  /** Whole-turn timeout in milliseconds; default 120000, range 1000 to 600000. */
  timeoutMs?: number;
  /** Serialized `context` (the element's `requestContext`) in UTF-8 bytes; default 4096, range 256 to `maxBodyBytes`. Over it: 413 `context-too-large`. */
  maxContextBytes?: number;
  /** Timeout for direct `POST {base}/tools` runs in milliseconds; unset inherits `toolTimeoutMs`. When set, 1 to 300000. */
  directToolTimeoutMs?: number;
  /** Client verdict wait for `render_dashboard` and host-tool candidate boards in milliseconds; unset inherits `max(50, min(toolTimeoutMs, 60000) - 100)`. When set, 50 to 60000. */
  dashboardVerdictTimeoutMs?: number;
  /** Serialized output ceiling for direct `POST {base}/tools` only in UTF-8 bytes; unset inherits `maxToolOutputBytes`. When set, 1024 to 2097152 (2 MiB). */
  maxDirectToolOutputBytes?: number;
}

/** Result of `authorize(request, signal)`. Any other value fails closed as 401 `unauthorized`. */
export type LiveAuthorizeResult =
  | boolean
  | { readonly ok: true; readonly extensions?: LiveRequestExtensionsInput }
  | { readonly ok: false; readonly status?: 401 | 403 };

/**
 * Optional trusted server-side context passed into the Fetch handler by outer middleware.
 * Only a real {@link LiveRequestExtensions} instance (from `createRequestExtensions()`) is read;
 * any other 2nd argument passed by a Fetch runtime (Deno, Bun, Workers, routers) is ignored.
 */
export interface LiveRequestContext {
  readonly extensions?: LiveRequestExtensions;
}

/** Options for `createLiveChatHandler`. `providers`, `catalog` and `authorize` are required; with a `store` or `transcripts` also `identify` or `sharedHistory`. */
export interface LiveHandlerOptions {
  /** Server-held providers by id. Requests name one of these ids. Empty (with `tools`) makes a tools-only server: `/config` lists no provider and `/chat` answers 400. */
  providers: Record<string, LiveServerProvider>;
  /** Provider used when a request names none. Defaults to the first usable provider with a valid static model or a model listing. */
  defaultProvider?: string;
  /** Host tools offered to the model and served by `POST {base}/tools`. The dashboard tools are added for the model only. */
  tools?: LiveTool[];
  /** Catalog for the dashboard tools, the system prompt and history validation. */
  catalog: LyraGenCatalog;
  /** System prompt; defaults to `buildLiveSystemPrompt(catalog)`. */
  system?: string;
  /** Surface id of generated views; default `'live'`. A view context for this surface continues its revision. */
  surfaceId?: string;
  /** Runs before any body read; `true` or `{ ok: true, extensions? }` admits, `{ ok: false, status: 403 }` answers 403 `forbidden`, and any other value answers 401 `unauthorized`. */
  authorize(request: Request, signal: AbortSignal): Promise<LiveAuthorizeResult> | LiveAuthorizeResult;
  /**
   * Names the caller: a user or session id (1 to 200 characters) or a JSON object (at most 2048
   * characters serialized); anything else counts as unnamed. Runs after `authorize` on every route it
   * gates and on public history appends; a throw answers 401 `unauthorized`. The owner scopes every
   * `store` and `transcripts` call (`LiveOwnerScope`) and reaches tools as `ctx.owner` and the turn
   * report. A handler with a `store` or `transcripts` needs this hook or `sharedHistory: true`. A public append never passed
   * `authorize`, so verify the session here instead of trusting a header it would have checked.
   */
  identify?(request: Request): Promise<LiveOwner | undefined> | LiveOwner | undefined;
  /**
   * The rate limiter. `tool` and `history-append` calls run after `authorize`, before the body is
   * read; `chat` runs after the body validated, so a malformed request never consumes a turn. A
   * refusal (or a throw) answers 429 `rate-limited`; see `LiveRateLimitResult` for `release`.
   */
  rateLimit?(request: Request, kind: LiveRateLimitKind, signal: AbortSignal): Promise<LiveRateLimitResult> | LiveRateLimitResult;
  /** Per-turn choices after validation (for example `{ serverTools: false }` for a user without web search); a throw answers 500 `failed`. */
  turnOptions?(request: Request, body: LiveChatRequestBody): Promise<LiveTurnOptions | undefined> | LiveTurnOptions | undefined;
  /** Host context for a turn (for example today's date), at most 2048 UTF-8 bytes, appended to the turn's context block. */
  context?(request: Request, body: LiveChatRequestBody): Promise<string | undefined> | string | undefined;
  /** Prices a turn's usage in US dollars; the result becomes `done.costUsd` and the record's `costUsd`. */
  price?(provider: string, model: string, usage: LiveUsage): number | undefined;
  /** Called once per chat turn with metrics only; errors it throws are ignored. */
  onTurn?(report: LiveTurnReport): void;
  /**
   * Receives whatever a host tool threw other than a `LiveToolError`, for your logs: the model and
   * the browser only see `tool failed`. `tool` is the tool's name; errors this hook throws are ignored.
   */
  onToolError?(error: unknown, tool: string): void;
  /**
   * Optional server-side approval hook for host tools flagged with `requiresApproval`. When
   * omitted, flagged tools emit `approval-request` over the turn stream and wait for the client's
   * decision on `POST {base}/approval-decision`.
   */
  approveTool?: LiveToolApprovalHandler;
  /**
   * Who validates `render_dashboard` boards: `'server'` (default) runs lyra-gen here and emits
   * `dashboard`; `'client'` emits `dashboard-candidate` and waits for the element's verdict on
   * `POST {base}/dashboard-result` (served only in this mode, authorize-gated).
   */
  dashboardValidation?: 'server' | 'client';
  /** Server validation only: show boards with isolated components or layout advice while asking the model for a fix (`dashboard.provisional`). */
  renderWith?: DashboardRenderWith;
  /** Optional host check invoked before validating or emitting any candidate board (both `render_dashboard` and host-tool emitted dashboards). Fail-closed on throw, timeout or malformed return. */
  checkDashboard?: LiveDashboardChecker;
  /** Keeps conversations on the server (stateful mode); see `LiveTranscriptStore`. */
  transcripts?: LiveTranscriptStore;
  /** Stores hosted turns and serves the history routes; without it those routes answer 404. */
  store?: ConversationStore;
  /**
   * States that every caller `authorize` admits may list, read, export, delete and continue every
   * stored conversation. Required (exactly `true`) with a `store` or `transcripts` when there is no
   * `identify` hook; without either the handler is refused at start. No effect with `identify`.
   */
  sharedHistory?: boolean;
  /**
   * Streams the model's reasoning to the page as `reasoning` events; default `'off'`. Anthropic has
   * titles and summaries, native Gemini summaries; other providers ignore it. No
   * history record holds it; Anthropic's own signed block, kept unchanged in `done.history` or
   * `transcripts`, may contain it.
   */
  reasoning?: LiveReasoning;
  /** Whether `POST {base}/history` (browser-mode appends) needs `authorize`; default `'authorized'`. `'public'` lets anyone store turns, so set a `rateLimit` with it. */
  historyAppend?: 'public' | 'authorized';
  /** Whether `POST {base}/tools` needs `authorize`; default `'authorized'`. `'public'` leaves it rate-limited (`tool`) only, for browser-mode `remoteTool`s. */
  toolsAccess?: 'public' | 'authorized';
  /** Origins allowed to call; a request whose `Origin` header is not listed gets 403. Unset: no origin check. */
  allowedOrigins?: string[];
  /** Path prefix of every route, for example `'/api/live'`; default `''`. */
  basePath?: string;
  limits?: LiveHandlerLimits;
  /** Opt-in turn-ending policies (`wrapUp`, `drawReminder`, `preserveAcceptedDashboard`). */
  turnEndings?: LiveTurnEndings;
}

/** A verdict as posted by the element. */
export interface DashboardVerdict {
  ok: boolean;
  view?: JsonValue;
  repairMessage?: string;
  isolated?: { nodeId: string; repair: string }[];
  /** `blocking`: the model should fix it before the board is final (lyra-gen's `warning.blocking`). */
  warnings?: { code: string; message: string; blocking?: boolean }[];
}

/** Pending candidates of one handler, keyed by turn and call id, bound to the turn's caller. */
type PendingVerdicts = Map<string, { resolve: (verdict: DashboardVerdict) => void; owner: LiveOwner | undefined }>;

/** Pending tool approval decisions of one handler, keyed by turn and call id, bound to the turn's caller. */
type PendingApprovals = Map<string, { resolve: (approved: boolean) => void; owner: LiveOwner | undefined }>;

/** A provider as resolved at construction. */
export interface ResolvedProvider {
  id: string;
  label: string;
  connector: LiveConnector;
  dataLeavesHost: boolean;
  efforts: LiveEffort[];
  /** Static models, or undefined when listed. */
  models: LiveModelInfo[] | undefined;
  defaultModel?: string;
  defaultEffort?: LiveEffort;
  maxTokens?: number;
  /** The running or last listing, and the last list that arrived; asked again once `expires` has passed. */
  cache?: { expires: number; models: Promise<LiveModelInfo[]>; last?: LiveModelInfo[] };
}

/** Everything the routes read; built once per handler. */
export interface HandlerSettings {
  options: LiveHandlerOptions;
  providers: Map<string, ResolvedProvider>;
  /** Undefined when no provider can be named, including a tools-only server. */
  defaultProvider: string | undefined;
  tools: Map<string, LiveTool>;
  docsTool: LiveTool;
  system: string;
  surfaceId: string;
  dashboardValidation: 'server' | 'client';
  historyAppend: 'public' | 'authorized';
  /** Candidates awaiting a client verdict. */
  verdicts: PendingVerdicts;
  /** Flagged tool calls awaiting a client approval decision. */
  approvals: PendingApprovals;
  /** Stored conversations with a running turn or deletion; each promise resolves when its claim ends. */
  claims: Map<string, Promise<void>>;
  basePath: string;
  limits: ResolvedLiveLimits & {
    maxBodyBytes: number;
    maxMessages: number;
    timeoutMs: number;
    maxContextBytes: number;
    directToolTimeoutMs?: number;
    dashboardVerdictTimeoutMs: number;
    maxDirectToolOutputBytes: number;
  };
}

const LIST_TTL_MS = 600_000;
const LIST_RETRY_MS = 60_000;
/** A provider that never answered is asked again soon, but not by every page that opens meanwhile. */
const LIST_FAILED_MS = 10_000;
const LIST_TIMEOUT_MS = 10_000;
const RESERVED_TOOLS = new Set(['render_dashboard', 'read_element_docs']);
const EFFORTS: readonly LiveEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const TAG = /^[a-z][a-z0-9-]{0,31}$/u;
const MAX_TAGS = 8;
const MAX_ID = 200;

/** A model's tags reduced to the protocol shape: at most 8 distinct lowercase codes. */
export function modelTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  return [...new Set(tags.filter((tag): tag is string => typeof tag === 'string' && TAG.test(tag)))].slice(0, MAX_TAGS);
}

function bounded(raw: unknown, fallback: number, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min) return fallback;
  return Math.min(Math.floor(raw), max);
}

function boundedOptional(raw: unknown, min: number, max: number): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min) return undefined;
  return Math.min(Math.floor(raw), max);
}

function efforts(list: readonly unknown[] | undefined): LiveEffort[] {
  return [...new Set((list ?? []).filter((e): e is LiveEffort => EFFORTS.includes(e as LiveEffort)))];
}

function disclosure(entry: LiveServerProvider): boolean {
  if (typeof entry.dataLeavesHost === 'boolean') return entry.dataLeavesHost;
  if (entry.preset) return resolvePreset(entry.preset, entry.baseUrl).dataLeavesHost;
  // A bare base URL says nothing about self-hosting; only a loopback host keeps data local.
  return entry.baseUrl === undefined || !isLoopbackUrl(entry.baseUrl);
}

/** The protocol refuses a chat request that names any other provider or model. */
export function isUsableId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= MAX_ID;
}

function resolveProvider(id: string, entry: LiveServerProvider): ResolvedProvider {
  if (!entry || typeof entry.connector?.stream !== 'function') throw new TypeError(`Provider ${id} needs a connector.`);
  const label = entry.label ?? (entry.preset ? resolvePreset(entry.preset, entry.baseUrl).label : id);
  const providerEfforts = efforts(entry.efforts);
  let models: LiveModelInfo[] | undefined;
  if (entry.models === 'list') {
    if (typeof entry.connector.listModels !== 'function') throw new TypeError(`Provider ${id} lists models but its connector has no listModels.`);
  } else if (Array.isArray(entry.models) && entry.models.length > 0) {
    models = entry.models.map(model => (typeof model === 'string' ? { id: model, label: model } : { ...model }));
  } else {
    throw new TypeError(`Provider ${id} needs at least one model.`);
  }
  const { defaultModel, defaultEffort } = entry;
  if (defaultModel !== undefined && (typeof defaultModel !== 'string' || (models && !models.some(model => model.id === defaultModel)))) throw new TypeError(`Provider ${id} has an unknown defaultModel.`);
  if (defaultEffort !== undefined) {
    if (!EFFORTS.includes(defaultEffort)) throw new TypeError(`Provider ${id} has an invalid defaultEffort.`);
    const offered = models ? [...providerEfforts, ...models.flatMap(model => efforts(model.efforts))] : [];
    if (offered.length > 0 && !offered.includes(defaultEffort)) throw new TypeError(`Provider ${id} has a defaultEffort no model offers.`);
  }
  const maxTokens = clampOptionalMaxTokens(entry.maxTokens);
  return {
    id, label, connector: entry.connector, dataLeavesHost: disclosure(entry), efforts: providerEfforts, models,
    ...(defaultModel === undefined ? {} : { defaultModel }),
    ...(defaultEffort === undefined ? {} : { defaultEffort }),
    ...(maxTokens === undefined ? {} : { maxTokens }),
  };
}

/** The most messages one turn adds to the history: the prompt, then a reply per round and a tool message between rounds. */
export function turnMessages(limits: { maxRounds: number }): number {
  return 2 * limits.maxRounds;
}

/** Validate and freeze the handler options. Throws a `TypeError` for a configuration that could never serve a request. */
export function resolveSettings(options: LiveHandlerOptions): HandlerSettings {
  const providers = new Map<string, ResolvedProvider>();
  for (const [id, entry] of Object.entries(options.providers ?? {})) providers.set(id, resolveProvider(id, entry));
  // Without providers the handler only serves tools (and history), so it needs at least one tool.
  if (!providers.size && !(options.tools ?? []).length) throw new TypeError('createLiveChatHandler needs at least one provider or tool.');
  // Skip only permanent configuration errors. A temporary listing failure must never redirect prompts to another provider.
  const defaultProvider = options.defaultProvider ?? [...providers.values()].find(({ id, models }) =>
    isUsableId(id) && (!models || models.some(model => isUsableId(model.id))),
  )?.id;
  if (defaultProvider !== undefined && !providers.has(defaultProvider)) throw new TypeError('defaultProvider is not a configured provider.');
  if (typeof options.authorize !== 'function') throw new TypeError('createLiveChatHandler needs an authorize function.');
  if ((options.store || options.transcripts) && typeof options.identify !== 'function' && options.sharedHistory !== true) {
    throw new TypeError('createLiveChatHandler stores conversations but does not know whose they are: pass identify to keep them per caller, or sharedHistory: true to let every admitted caller read, continue and delete all of them.');
  }
  const tools = new Map<string, LiveTool>();
  for (const tool of options.tools ?? []) {
    if (RESERVED_TOOLS.has(tool.name) || tools.has(tool.name)) throw new TypeError(`Tool name ${tool.name} is reserved or repeated.`);
    tools.set(tool.name, tool);
  }
  const raw = options.limits ?? {};
  const turn = clampLimits(raw);
  const maxBodyBytes = bounded(raw.maxBodyBytes, 262_144, 1024, 4_194_304);
  const directToolTimeoutMs = boundedOptional(raw.directToolTimeoutMs, 1, 300_000);
  const defaultVerdictTimeoutMs = Math.max(50, Math.min(turn.toolTimeoutMs, 60_000) - 100);
  const dashboardVerdictTimeoutMs = bounded(raw.dashboardVerdictTimeoutMs, defaultVerdictTimeoutMs, 50, 60_000);
  const maxDirectToolOutputBytes = bounded(raw.maxDirectToolOutputBytes, turn.maxToolOutputBytes, 1024, 2_097_152);
  return {
    options,
    providers,
    defaultProvider,
    tools,
    docsTool: readElementDocsTool(options.catalog),
    system: options.system ?? buildLiveSystemPrompt(options.catalog),
    surfaceId: options.surfaceId ?? 'live',
    dashboardValidation: options.dashboardValidation === 'client' ? 'client' : 'server',
    // Only the exact opt-in opens the route; no other option does.
    historyAppend: options.historyAppend === 'public' ? 'public' : 'authorized',
    verdicts: new Map(),
    claims: new Map(),
    approvals: new Map(),
    basePath: withoutTrailingSlashes((options.basePath ?? '')),
    limits: {
      ...turn,
      maxBodyBytes,
      maxMessages: bounded(raw.maxMessages, Math.min(turn.maxTurns * turnMessages(turn), 1200), 1, 1200),
      timeoutMs: bounded(raw.timeoutMs, 120_000, 1000, 600_000),
      maxContextBytes: Math.min(bounded(raw.maxContextBytes, 4096, 256, 4_194_304), maxBodyBytes),
      ...(directToolTimeoutMs === undefined ? {} : { directToolTimeoutMs }),
      dashboardVerdictTimeoutMs,
      maxDirectToolOutputBytes,
    },
  };
}

async function listModels(connector: LiveConnector, signal: AbortSignal): Promise<LiveModelInfo[]> {
  const list = await orAborted(connector.listModels!(signal), signal);
  if (!list) throw new LiveProviderError('provider-unavailable');
  return list.filter(m => isUsableId(m?.id));
}

/**
 * The models a provider allows. Listed models are fetched once per 10 minutes under their own
 * 10-second timeout (so one caller's abort cannot fail the others sharing the request). A failed
 * refresh keeps the last list for another minute; a first listing that fails rejects with the
 * connector's error, for 10 seconds without asking again.
 */
export function providerModels(provider: ResolvedProvider, now = Date.now()): Promise<LiveModelInfo[]> {
  if (provider.models) return Promise.resolve(provider.models);
  const { cache } = provider;
  if (cache && now < cache.expires) return cache.models;
  if (!provider.connector.listModels) return Promise.resolve([]);
  const started = Date.now();
  const last = cache?.last;
  const entry: NonNullable<ResolvedProvider['cache']> = {
    expires: now + LIST_TTL_MS,
    models: listModels(provider.connector, AbortSignal.timeout(LIST_TIMEOUT_MS)).then(models => {
      entry.last = models;
      return models;
    }, (error: unknown) => {
      entry.expires = now + Date.now() - started + (last ? LIST_RETRY_MS : LIST_FAILED_MS);
      if (!last) throw error;
      entry.last = last;
      return last;
    }),
  };
  provider.cache = entry;
  return entry.models;
}

/** The efforts a model accepts: its own list when it reports one, else the provider's. */
export function modelEfforts(provider: ResolvedProvider, model: LiveModelInfo): LiveEffort[] {
  return model.efforts ? efforts(model.efforts) : provider.efforts;
}
