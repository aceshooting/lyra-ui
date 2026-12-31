/**
 * `@aceshooting/lyra-live/server.js`: the Fetch-API reference implementation of the `lyra-live/1`
 * protocol (`docs/protocol.md`). One function turns server-held provider keys, host tools and an
 * optional conversation store into a `(Request) => Promise<Response>` handler for Node 22+ or any
 * Fetch runtime. By default it is stateless (the client sends the history every turn) and validates
 * dashboards itself; `transcripts` makes it stateful and `dashboardValidation: 'client'` hands
 * board validation to the element through `POST {base}/dashboard-result`.
 *
 * Gate order on every route: route match (404) → method (405) → `allowedOrigins` (403) → the
 * `x-lyra-live: 1` guard on DELETE (403) → `authorize` (401; not on browser-mode history appends
 * with `historyAppend: 'public'`, nor on `/tools` with `toolsAccess: 'public'`) → `identify` (401 on
 * a throw; not on a public `/tools`) → `rateLimit` (429) → content type (415) → bounded body read
 * (413) → validation (400) → work. On `/chat` the rate limit runs after validation instead, so a
 * malformed request never consumes a turn. Keys never appear in any response.
 */
import type { LiveModelInfo } from './connector.js';
import type { LiveOwner } from './history.js';
import { encodeNdjson, readNdjson, type ReadNdjsonOptions } from './ndjson.js';
import {
  attachRequestExtensions,
  createRequestExtensions,
  isRequestExtensions,
  LiveRequestExtensions,
  liveRequestExtensions,
  type LiveExtensionKey,
  type LiveRequestExtensionsInput,
} from './request-extensions.js';
import { approvalDecisionRoute, dashboardResultRoute } from './server-client-dashboard.js';
import { appendRoute, deleteRoute, exportRoute, listRoute, readRoute } from './server-history.js';
import { checkAuthorized, checkOrigin, failure, identifyCaller, json, ownerScope, Refusal } from './server-http.js';
import {
  isUsableId,
  LIVE_PROTOCOL,
  modelEfforts,
  modelTags,
  providerModels,
  resolveSettings,
  type HandlerSettings,
  type LiveHandlerOptions,
  type LiveRequestContext,
  type ResolvedProvider,
} from './server-options.js';
import { chatRoute, toolsRoute } from './server-routes.js';
import { cutText, MAX_CONFIG_BYTES, utf8Bytes } from './utf8.js';

export { createRequestExtensions, encodeNdjson, isRequestExtensions, LIVE_PROTOCOL, LiveRequestExtensions, liveRequestExtensions, readNdjson };
export { livePeerAddress, liveRequestHost, toNodeListener } from './server-node.js';
export type { NodeListenerOptions, NodeRequestLike, NodeResponseLike } from './server-node.js';
export type { LiveExtensionKey, LiveRequestExtensionsInput, ReadNdjsonOptions };
export type {
  LiveAuthorizeResult,
  LiveChatRequestBody,
  LiveHandlerLimits,
  LiveHandlerOptions,
  LiveRateLimitKind,
  LiveRateLimitResult,
  LiveRequestContext,
  LiveServerProvider,
  LiveTranscript,
  LiveTranscriptStore,
  LiveTurnOptions,
  LiveTurnReport,
} from './server-options.js';
export type {
  DashboardRenderWith,
  LiveDashboardCheckContext,
  LiveDashboardChecker,
  LiveDashboardCheckResult,
  LiveDashboardSource,
} from './dashboard-tools.js';
export { isToolOutput, toolOutput } from './tools.js';
export type { LiveToolDashboard, LiveToolOutput, LiveToolOutputInit } from './tools.js';
export type { LiveDrawReminderConfig, LiveTurnEndings, LiveWrapUpConfig } from './loop.js';

const ID = /^[A-Za-z0-9_-]{8,64}$/u;
const MAX_CONFIG_PROVIDERS = 200;
const MAX_CONFIG_MODELS = 200;
const MAX_LABEL_LENGTH = 200;
const DEFAULT_LIMITS = { maxPromptChars: 4000, maxMessages: 120, maxBodyBytes: 262_144, maxTurns: 10, maxContextBytes: 4096 } as const;

interface Route {
  methods: readonly string[];
  /** The hooks before `run`: `authorize` then `identify`, `identify` alone (a public history append), or neither (a public `/tools`). */
  gate(method: string): 'authorize' | 'identify' | 'none';
  run(request: Request, owner: LiveOwner | undefined, extensions: LiveRequestExtensions | undefined): Promise<Response>;
}

/** Cap a `/config` list to its protocol ceiling, keeping the default entry when present. */
function boundedConfig<T extends { id: string }>(entries: readonly T[], max: number, defaultId: string | undefined): T[] {
  if (entries.length <= max) return [...entries];
  const capped = entries.slice(0, max);
  if (defaultId !== undefined && !capped.some(entry => entry.id === defaultId)) {
    const match = entries.find(entry => entry.id === defaultId);
    if (match) capped[max - 1] = match;
  }
  return capped;
}

/** A provider `/config` can offer, with its usable models. */
interface OfferedProvider {
  id: string;
  provider: ResolvedProvider;
  models: LiveModelInfo[];
}

/** The provider with its models; none when they cannot be listed or no chat request could name it or one of them. */
async function offeredProvider(provider: ResolvedProvider): Promise<OfferedProvider[]> {
  if (!isUsableId(provider.id)) return [];
  let models: LiveModelInfo[];
  try {
    models = (await providerModels(provider)).filter(model => isUsableId(model.id));
  } catch {
    return [];
  }
  return models.length ? [{ id: provider.id, provider, models }] : [];
}

/** One `/config` provider entry with at most `maxModels` models. */
function configProvider({ provider, models }: OfferedProvider, maxModels: number) {
  const listed = boundedConfig(models, maxModels, provider.defaultModel);
  const showDefaultEffort = provider.defaultEffort !== undefined
    && listed.some(model => modelEfforts(provider, model).includes(provider.defaultEffort!));
  return {
    id: provider.id,
    label: cutText(provider.label || provider.id, MAX_LABEL_LENGTH),
    models: listed.map(model => {
      const efforts = modelEfforts(provider, model);
      const tags = modelTags(model.tags);
      return { id: model.id, label: cutText(model.label || model.id, MAX_LABEL_LENGTH), ...(efforts.length ? { efforts } : {}), ...(tags.length ? { tags } : {}) };
    }),
    ...(listed.length < models.length ? { modelsTruncated: true } : {}),
    ...(provider.efforts.length ? { efforts: provider.efforts } : {}),
    ...(provider.defaultModel !== undefined && listed.some(model => model.id === provider.defaultModel) ? { defaultModel: provider.defaultModel } : {}),
    ...(showDefaultEffort ? { defaultEffort: provider.defaultEffort } : {}),
    dataLeavesHost: provider.dataLeavesHost,
  };
}

/**
 * `GET {base}/config`: protocol, capabilities, providers (with their default model and effort and
 * model tags) and the non-default limits. Never a key. A tools-only server lists no provider; a
 * configured provider whose models cannot be listed is left out, and 502 answers when none is left.
 * The model lists are fetched side by side, so one slow provider delays the answer only once. An
 * answer over `MAX_CONFIG_BYTES` gets shorter model lists, then fewer providers, until it fits.
 */
async function configRoute(settings: HandlerSettings): Promise<Response> {
  const offered = (await Promise.all([...settings.providers.values()].map(offeredProvider))).flat();
  if (!offered.length && settings.providers.size) return failure(502, 'provider-unavailable');
  const limits: Record<string, number> = Object.fromEntries(Object.entries(DEFAULT_LIMITS).flatMap(([key, fallback]) => {
    const value = settings.limits[key as keyof typeof DEFAULT_LIMITS];
    return value === fallback ? [] : [[key, value]];
  }));
  if (settings.limits.directToolTimeoutMs !== undefined || settings.limits.toolTimeoutMs > 60_000) {
    limits['directToolTimeoutMs'] = settings.limits.directToolTimeoutMs ?? settings.limits.toolTimeoutMs;
  }
  let maxProviders = Math.min(offered.length, MAX_CONFIG_PROVIDERS);
  let maxModels = MAX_CONFIG_MODELS;
  for (;;) {
    const providers = boundedConfig(offered, maxProviders, settings.defaultProvider).map(entry => configProvider(entry, maxModels));
    const defaultProvider = providers.some(p => p.id === settings.defaultProvider) ? settings.defaultProvider : providers[0]?.id;
    const body = {
      protocol: LIVE_PROTOCOL,
      stateful: settings.options.transcripts !== undefined,
      dashboardValidation: settings.dashboardValidation,
      history: settings.options.store !== undefined,
      ...(defaultProvider === undefined ? {} : { defaultProvider }),
      providers,
      ...(Object.keys(limits).length ? { limits } : {}),
    };
    const bytes = utf8Bytes(JSON.stringify(body));
    if (bytes <= MAX_CONFIG_BYTES || maxProviders <= 1 && maxModels === 1) return json(body);
    const share = (count: number): number => Math.max(1, Math.floor(count * MAX_CONFIG_BYTES / bytes));
    if (maxModels > 1) maxModels = share(maxModels);
    else maxProviders = share(maxProviders);
  }
}

const authorize = () => 'authorize' as const;

function historyRoutes(settings: HandlerSettings, segments: string[]): Route | undefined {
  const store = settings.options.store;
  if (!store) return undefined;
  if (segments.length === 1) {
    return {
      methods: ['GET', 'POST'],
      gate: method => (method === 'GET' || settings.historyAppend === 'authorized' ? 'authorize' : 'identify'),
      run: (request, owner) => (request.method === 'GET' ? listRoute(store, request, ownerScope(settings, owner)) : appendRoute(settings, store, request, owner)),
    };
  }
  let id: string;
  try {
    id = decodeURIComponent(segments[1]!);
  } catch {
    id = '';
  }
  const invalid = !ID.test(id);
  const reject = () => Promise.resolve(failure(400, 'request'));
  if (segments.length === 2) {
    return {
      methods: ['GET', 'DELETE'],
      gate: authorize,
      run: (request, owner) => (invalid ? reject() : request.method === 'GET' ? readRoute(store, id, ownerScope(settings, owner)) : deleteRoute(settings, store, id, ownerScope(settings, owner))),
    };
  }
  if (segments.length === 3 && segments[2] === 'export') {
    return { methods: ['GET'], gate: authorize, run: (_request, owner) => (invalid ? reject() : exportRoute(store, id, ownerScope(settings, owner))) };
  }
  return undefined;
}

function route(settings: HandlerSettings, path: string): Route | undefined {
  switch (path) {
    case '/config':
      return { methods: ['GET'], gate: authorize, run: () => configRoute(settings) };
    case '/chat':
      return { methods: ['POST'], gate: authorize, run: (request, owner, extensions) => chatRoute(settings, request, owner, extensions) };
    case '/tools':
      return { methods: ['POST'], gate: () => (settings.options.toolsAccess === 'public' ? 'none' : 'authorize'), run: (request, owner, extensions) => toolsRoute(settings, request, owner, extensions) };
    case '/dashboard-result':
      return settings.dashboardValidation === 'client' ? { methods: ['POST'], gate: authorize, run: (request, owner) => dashboardResultRoute(settings, request, owner) } : undefined;
    case '/approval-decision':
      return { methods: ['POST'], gate: authorize, run: (request, owner) => approvalDecisionRoute(settings, request, owner) };
    default: {
      const segments = path.split('/').slice(1);
      return segments[0] === 'history' ? historyRoutes(settings, segments) : undefined;
    }
  }
}

/**
 * Create the `lyra-live/1` handler. Routes, relative to `basePath`: `GET /config`, `POST /chat`
 * (NDJSON stream), `POST /tools`, `POST /dashboard-result` (client validation only), and with a
 * `store`: `GET|POST /history`, `GET|DELETE /history/:id`, `GET /history/:id/export`. Every
 * response is `cache-control: no-store`; every failure is a JSON `{ error: code }` body with no
 * message. A chat stream starts with `start`, ends with exactly one
 * `done` or `error`, and stops when the request is aborted, the client cancels the body or
 * `limits.timeoutMs` passes (`timeout`). With a store, every hosted turn is appended as a
 * `hosted` record, failed turns included (`outcome` and `errorCode`, prompt only). Throws a
 * `TypeError` for an unusable configuration (neither a provider nor a tool, a `store` or
 * `transcripts` with neither `identify` nor `sharedHistory: true`, an unknown
 * `defaultProvider`, a provider without models, an unknown `defaultModel` or `defaultEffort`, a
 * repeated or reserved tool name). `toNodeListener` adapts the handler to `node:http`.
 */
export function createLiveChatHandler(options: LiveHandlerOptions): (request: Request, context?: LiveRequestContext) => Promise<Response> {
  const settings = resolveSettings(options);
  return async (request, context) => {
    const pathname = new URL(request.url).pathname;
    const base = settings.basePath;
    if (base && pathname !== base && !pathname.startsWith(`${base}/`)) return failure(404, 'request');
    const target = route(settings, pathname.slice(base.length) || '/');
    if (!target) return failure(404, 'request');
    if (!target.methods.includes(request.method)) return failure(405, 'request', { allow: target.methods.join(', ') });
    try {
      checkOrigin(settings, request);
      if (request.method === 'DELETE' && request.headers.get('x-lyra-live') !== '1') return failure(403, 'forbidden');
      // Fetch runtimes (Deno, Bun, Workers, routers) pass their own 2nd argument; ignore anything
      // unless its `extensions` property is a real LiveRequestExtensions instance.
      const candidate = typeof context === 'object' && context !== null
        ? (context as { extensions?: unknown }).extensions
        : undefined;
      let extensions: LiveRequestExtensions | undefined = isRequestExtensions(candidate) ? candidate : undefined;
      attachRequestExtensions(request, extensions);
      const gate = target.gate(request.method);
      if (gate === 'authorize') {
        const authExtensions = await checkAuthorized(settings, request);
        if (authExtensions) {
          extensions = extensions ? extensions.merge(authExtensions) : authExtensions;
          attachRequestExtensions(request, extensions);
        }
      }
      return await target.run(request, gate === 'none' ? undefined : await identifyCaller(settings, request), extensions);
    } catch (error) {
      if (error instanceof Refusal) return error.response;
      return failure(500, 'failed');
    }
  };
}
