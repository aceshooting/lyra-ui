/**
 * Configuration of `createLiveChatHandler`: the public option types, their resolution into the
 * frozen settings every route reads, and the per-provider model lists (static, or listed from the
 * provider and cached).
 */
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import type { LiveConnector, LiveModelInfo } from './connector.js';
import { buildLiveSystemPrompt, readElementDocsTool } from './dashboard-tools.js';
import type { ConversationStore } from './history.js';
import { clampLimits, type LiveLimits } from './loop.js';
import { isLoopbackUrl, resolvePreset, type LivePresetId } from './providers.js';
import type { LiveTool } from './tools.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveMessage, LiveUsage } from './types.js';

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
}

/** One server-held conversation: the neutral history and the revision of its last accepted dashboard. */
export interface LiveTranscript {
  history: LiveMessage[];
  revision: number;
}

/**
 * Server-side conversation state; passing one makes the handler stateful (`/config` reports
 * `stateful: true`). The client then sends only `conversationId`; an unknown id is 404 `request`.
 * Only successful turns are saved, before their `done` event is sent.
 */
export interface LiveTranscriptStore {
  load(conversationId: string): Promise<LiveTranscript | undefined>;
  save(conversationId: string, transcript: LiveTranscript): Promise<void>;
}

/** What `rateLimit` answers: a verdict, optionally with a retry delay (sent as `retry-after`) and the turns left (sent as `done.turnsLeft`). */
export type LiveRateLimitResult = boolean | { ok: boolean; retryAfterMs?: number; remaining?: number };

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
  /** Model calls made, retries included. */
  rounds: number;
  outcome: 'ok' | 'error' | 'refusal';
  errorCode?: LiveErrorCode;
  costUsd?: number;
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

/** Handler bounds: the agent-loop limits plus the request bounds. */
export interface LiveHandlerLimits extends LiveLimits {
  /** Request body ceiling in bytes, history included; default 262144, range 1024 to 4194304. */
  maxBodyBytes?: number;
  /** History messages per request; default 40, cap 200. */
  maxMessages?: number;
  /** Whole-turn timeout in milliseconds; default 120000, range 1000 to 600000. */
  timeoutMs?: number;
}

/** Options for `createLiveChatHandler`. Only `providers`, `catalog` and `authorize` are required. */
export interface LiveHandlerOptions {
  /** Server-held providers by id. Requests name one of these ids. */
  providers: Record<string, LiveServerProvider>;
  /** Provider used when a request names none; defaults to the first entry. */
  defaultProvider?: string;
  /** Host tools offered to the model and served by `POST {base}/tools`. The dashboard tools are added for the model only. */
  tools?: LiveTool[];
  /** Catalog for the dashboard tools, the system prompt and history validation. */
  catalog: LyraGenCatalog;
  /** System prompt; defaults to `buildLiveSystemPrompt(catalog)`. */
  system?: string;
  /** Surface id of generated views; default `'live'`. A view context for this surface continues its revision. */
  surfaceId?: string;
  /** Runs before any body read; only the exact value `true` admits the request. */
  authorize(request: Request, signal: AbortSignal): Promise<boolean>;
  /** Runs after `authorize`; a refusal (or a throw) answers 429 `rate-limited`. */
  rateLimit?(request: Request, kind: LiveRateLimitKind, signal: AbortSignal): Promise<LiveRateLimitResult> | LiveRateLimitResult;
  /** Host context for a turn (for example today's date), at most 2048 UTF-8 bytes, appended to the turn's context block. */
  context?(request: Request, body: LiveChatRequestBody): Promise<string | undefined> | string | undefined;
  /** Prices a turn's usage in US dollars; the result becomes `done.costUsd` and the record's `costUsd`. */
  price?(provider: string, model: string, usage: LiveUsage): number | undefined;
  /** Called once per chat turn with metrics only; errors it throws are ignored. */
  onTurn?(report: LiveTurnReport): void;
  /**
   * Who validates `render_dashboard` boards: `'server'` (default) runs lyra-gen here and emits
   * `dashboard`; `'client'` emits `dashboard-candidate` and waits for the element's verdict on
   * `POST {base}/dashboard-result` (served only in this mode, authorize-gated).
   */
  dashboardValidation?: 'server' | 'client';
  /** Keeps conversations on the server (stateful mode); see `LiveTranscriptStore`. */
  transcripts?: LiveTranscriptStore;
  /** Stores hosted turns and serves the history routes; without it those routes answer 404. */
  store?: ConversationStore;
  /** Whether `POST {base}/history` (browser-mode appends) needs `authorize`; default `'public'` (rate-limited only). */
  historyAppend?: 'public' | 'authorized';
  /** Origins allowed to call; a request whose `Origin` header is not listed gets 403. Unset: no origin check. */
  allowedOrigins?: string[];
  /** Path prefix of every route, for example `'/api/live'`; default `''`. */
  basePath?: string;
  limits?: LiveHandlerLimits;
}

/** A verdict as posted by the element. */
export interface DashboardVerdict {
  ok: boolean;
  view?: JsonValue;
  repairMessage?: string;
  isolated?: { nodeId: string; repair: string }[];
  warnings?: { code: string; message: string }[];
}

/** Pending candidates of one handler, keyed by turn and call id. */
export type PendingVerdicts = Map<string, (verdict: DashboardVerdict) => void>;

/** A provider as resolved at construction. */
export interface ResolvedProvider {
  id: string;
  label: string;
  connector: LiveConnector;
  dataLeavesHost: boolean;
  efforts: LiveEffort[];
  /** Static models, or undefined when listed. */
  models: LiveModelInfo[] | undefined;
  cache?: { at: number; models: Promise<LiveModelInfo[]> };
}

/** Everything the routes read; built once per handler. */
export interface HandlerSettings {
  options: LiveHandlerOptions;
  providers: Map<string, ResolvedProvider>;
  defaultProvider: string;
  tools: Map<string, LiveTool>;
  docsTool: LiveTool;
  system: string;
  surfaceId: string;
  dashboardValidation: 'server' | 'client';
  /** Candidates awaiting a client verdict. */
  verdicts: PendingVerdicts;
  basePath: string;
  limits: Required<LiveLimits> & { maxBodyBytes: number; maxMessages: number; timeoutMs: number };
}

const LIST_TTL_MS = 600_000;
const LIST_TIMEOUT_MS = 30_000;
const RESERVED_TOOLS = new Set(['render_dashboard', 'read_element_docs']);
const EFFORTS: readonly LiveEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

function bounded(raw: unknown, fallback: number, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min) return fallback;
  return Math.min(Math.floor(raw), max);
}

function efforts(list: readonly unknown[] | undefined): LiveEffort[] {
  return (list ?? []).filter((e): e is LiveEffort => EFFORTS.includes(e as LiveEffort));
}

function disclosure(entry: LiveServerProvider): boolean {
  if (typeof entry.dataLeavesHost === 'boolean') return entry.dataLeavesHost;
  if (entry.preset) return resolvePreset(entry.preset, entry.baseUrl).dataLeavesHost;
  // A bare base URL says nothing about self-hosting; only a loopback host keeps data local.
  return entry.baseUrl === undefined || !isLoopbackUrl(entry.baseUrl);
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
  return { id, label, connector: entry.connector, dataLeavesHost: disclosure(entry), efforts: providerEfforts, models };
}

/** Validate and freeze the handler options. Throws a `TypeError` for a configuration that could never serve a request. */
export function resolveSettings(options: LiveHandlerOptions): HandlerSettings {
  const providers = new Map<string, ResolvedProvider>();
  for (const [id, entry] of Object.entries(options.providers ?? {})) providers.set(id, resolveProvider(id, entry));
  const first = providers.keys().next();
  if (first.done) throw new TypeError('createLiveChatHandler needs at least one provider.');
  const defaultProvider = options.defaultProvider ?? first.value;
  if (!providers.has(defaultProvider)) throw new TypeError('defaultProvider is not a configured provider.');
  if (typeof options.authorize !== 'function') throw new TypeError('createLiveChatHandler needs an authorize function.');
  const tools = new Map<string, LiveTool>();
  for (const tool of options.tools ?? []) {
    if (RESERVED_TOOLS.has(tool.name) || tools.has(tool.name)) throw new TypeError(`Tool name ${tool.name} is reserved or repeated.`);
    tools.set(tool.name, tool);
  }
  const raw = options.limits ?? {};
  return {
    options,
    providers,
    defaultProvider,
    tools,
    docsTool: readElementDocsTool(options.catalog),
    system: options.system ?? buildLiveSystemPrompt(options.catalog),
    surfaceId: options.surfaceId ?? 'live',
    dashboardValidation: options.dashboardValidation === 'client' ? 'client' : 'server',
    verdicts: new Map(),
    basePath: (options.basePath ?? '').replace(/\/+$/u, ''),
    limits: {
      ...clampLimits(raw),
      maxBodyBytes: bounded(raw.maxBodyBytes, 262_144, 1024, 4_194_304),
      maxMessages: bounded(raw.maxMessages, 40, 1, 200),
      timeoutMs: bounded(raw.timeoutMs, 120_000, 1000, 600_000),
    },
  };
}

/**
 * The models a provider allows. Listed models are fetched once per 10 minutes under their own
 * 30-second timeout (so one caller's abort cannot fail the others sharing the request); a failed
 * listing is not cached and rejects with the connector's error.
 */
export function providerModels(provider: ResolvedProvider, now = Date.now()): Promise<LiveModelInfo[]> {
  if (provider.models) return Promise.resolve(provider.models);
  const cached = provider.cache;
  if (cached && now - cached.at < LIST_TTL_MS) return cached.models;
  const listModels = provider.connector.listModels;
  if (!listModels) return Promise.resolve([]);
  const models = listModels.call(provider.connector, AbortSignal.timeout(LIST_TIMEOUT_MS)).then(list => list.filter(m => typeof m?.id === 'string' && m.id.length > 0 && m.id.length <= 200));
  const entry = { at: now, models };
  provider.cache = entry;
  models.catch(() => {
    if (provider.cache === entry) delete provider.cache;
  });
  return models;
}

/** The efforts a model accepts: its own list when it reports one, else the provider's. */
export function modelEfforts(provider: ResolvedProvider, model: LiveModelInfo): LiveEffort[] {
  return model.efforts ? efforts(model.efforts) : provider.efforts;
}
