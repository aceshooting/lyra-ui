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
 * unless `historyAppend: 'authorized'`, nor on `/tools` with `toolsAccess: 'public'`) → `identify` (401 on a throw) → `rateLimit` (429) → content
 * type (415) → bounded body read (413) → validation (400) → work. On `/chat` the rate limit runs
 * after validation instead, so a malformed request never consumes a turn. Keys never appear in any
 * response.
 */
import type { LiveModelInfo } from './connector.js';
import { encodeNdjson, readNdjson, type ReadNdjsonOptions } from './ndjson.js';
import { dashboardResultRoute } from './server-client-dashboard.js';
import { appendRoute, deleteRoute, exportRoute, listRoute, readRoute } from './server-history.js';
import { checkAuthorized, checkOrigin, failure, json, Refusal } from './server-http.js';
import { LIVE_PROTOCOL, modelEfforts, modelTags, providerModels, resolveSettings, type HandlerSettings, type LiveHandlerOptions } from './server-options.js';
import { chatRoute, toolsRoute } from './server-routes.js';

export { encodeNdjson, readNdjson, LIVE_PROTOCOL };
export { livePeerAddress, toNodeListener } from './server-node.js';
export type { NodeListenerOptions, NodeRequestLike, NodeResponseLike } from './server-node.js';
export type { ReadNdjsonOptions };
export type {
  LiveChatRequestBody,
  LiveHandlerLimits,
  LiveHandlerOptions,
  LiveRateLimitKind,
  LiveRateLimitResult,
  LiveServerProvider,
  LiveTranscript,
  LiveTranscriptStore,
  LiveTurnOptions,
  LiveTurnReport,
} from './server-options.js';
export type { DashboardRenderWith } from './dashboard-tools.js';

const ID = /^[A-Za-z0-9_-]{8,64}$/u;
const DEFAULT_LIMITS = { maxPromptChars: 4000, maxMessages: 40, maxBodyBytes: 262_144, maxTurns: 10, maxContextBytes: 4096 } as const;

interface Route {
  methods: readonly string[];
  /** Whether `authorize` gates this route and method. */
  authorized(method: string): boolean;
  run(request: Request): Promise<Response>;
}

/**
 * `GET {base}/config`: protocol, capabilities, providers (with their default model and effort and
 * model tags) and the non-default limits. Never a key. A tools-only server lists no provider; a
 * configured provider whose models cannot be listed is left out, and 502 answers when none is left.
 */
async function configRoute(settings: HandlerSettings): Promise<Response> {
  const providers = [];
  for (const provider of settings.providers.values()) {
    let models: LiveModelInfo[];
    try {
      models = await providerModels(provider);
    } catch {
      continue;
    }
    if (!models.length) continue;
    providers.push({
      id: provider.id,
      label: provider.label,
      models: models.map(model => {
        const efforts = modelEfforts(provider, model);
        const tags = modelTags(model.tags);
        return { id: model.id, label: model.label || model.id, ...(efforts.length ? { efforts } : {}), ...(tags.length ? { tags } : {}) };
      }),
      ...(provider.efforts.length ? { efforts: provider.efforts } : {}),
      ...(provider.defaultModel !== undefined && models.some(model => model.id === provider.defaultModel) ? { defaultModel: provider.defaultModel } : {}),
      ...(provider.defaultEffort === undefined ? {} : { defaultEffort: provider.defaultEffort }),
      dataLeavesHost: provider.dataLeavesHost,
    });
  }
  if (!providers.length && settings.providers.size) return failure(502, 'provider-unavailable');
  const limits = Object.fromEntries(Object.entries(DEFAULT_LIMITS).flatMap(([key, fallback]) => {
    const value = settings.limits[key as keyof typeof DEFAULT_LIMITS];
    return value === fallback ? [] : [[key, value]];
  }));
  const defaultProvider = providers.some(p => p.id === settings.defaultProvider) ? settings.defaultProvider : providers[0]?.id;
  return json({
    protocol: LIVE_PROTOCOL,
    stateful: settings.options.transcripts !== undefined,
    dashboardValidation: settings.dashboardValidation,
    history: settings.options.store !== undefined,
    ...(defaultProvider === undefined ? {} : { defaultProvider }),
    providers,
    ...(Object.keys(limits).length ? { limits } : {}),
  });
}

function historyRoutes(settings: HandlerSettings, segments: string[]): Route | undefined {
  const store = settings.options.store;
  if (!store) return undefined;
  const always = () => true;
  if (segments.length === 1) {
    return {
      methods: ['GET', 'POST'],
      authorized: method => method === 'GET' || settings.options.historyAppend === 'authorized',
      run: request => (request.method === 'GET' ? listRoute(store, request) : appendRoute(settings, store, request)),
    };
  }
  let id: string;
  try {
    id = decodeURIComponent(segments[1] ?? '');
  } catch {
    id = '';
  }
  const invalid = !ID.test(id);
  const reject = () => Promise.resolve(failure(400, 'request'));
  if (segments.length === 2) {
    return { methods: ['GET', 'DELETE'], authorized: always, run: request => (invalid ? reject() : request.method === 'GET' ? readRoute(store, id) : deleteRoute(store, id)) };
  }
  if (segments.length === 3 && segments[2] === 'export') return { methods: ['GET'], authorized: always, run: () => (invalid ? reject() : exportRoute(store, id)) };
  return undefined;
}

function route(settings: HandlerSettings, path: string): Route | undefined {
  const always = () => true;
  switch (path) {
    case '/config':
      return { methods: ['GET'], authorized: always, run: () => configRoute(settings) };
    case '/chat':
      return { methods: ['POST'], authorized: always, run: request => chatRoute(settings, request) };
    case '/tools':
      return { methods: ['POST'], authorized: () => settings.options.toolsAccess !== 'public', run: request => toolsRoute(settings, request) };
    case '/dashboard-result':
      return settings.dashboardValidation === 'client' ? { methods: ['POST'], authorized: always, run: request => dashboardResultRoute(settings, request) } : undefined;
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
 * `TypeError` for an unusable configuration (neither a provider nor a tool, an unknown
 * `defaultProvider`, a provider without models, an unknown `defaultModel` or `defaultEffort`, a
 * repeated or reserved tool name). `toNodeListener` adapts the handler to `node:http`.
 */
export function createLiveChatHandler(options: LiveHandlerOptions): (request: Request) => Promise<Response> {
  const settings = resolveSettings(options);
  return async request => {
    const pathname = new URL(request.url).pathname;
    const base = settings.basePath;
    if (base && pathname !== base && !pathname.startsWith(`${base}/`)) return failure(404, 'request');
    const target = route(settings, pathname.slice(base.length) || '/');
    if (!target) return failure(404, 'request');
    if (!target.methods.includes(request.method)) return failure(405, 'request', { allow: target.methods.join(', ') });
    try {
      checkOrigin(settings, request);
      if (request.method === 'DELETE' && request.headers.get('x-lyra-live') !== '1') return failure(403, 'forbidden');
      if (target.authorized(request.method)) await checkAuthorized(settings, request);
      return await target.run(request);
    } catch (error) {
      if (error instanceof Refusal) return error.response;
      return failure(500, 'failed');
    }
  };
}
