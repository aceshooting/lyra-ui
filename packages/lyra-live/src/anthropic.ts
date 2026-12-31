/**
 * Anthropic Messages API connector over plain `fetch` and SSE. It maps neutral history onto
 * Anthropic content blocks, streams one model call into neutral events, and replays reasoning and
 * server-tool blocks unchanged so their signatures and encrypted content stay valid. Blocks of any
 * other type are not replayed: a history may come from a browser.
 */
import { SentCallIds } from './call-ids.js';
import { LiveProviderError, type LiveConnector, type LiveModelInfo, type LiveModelRequest, type LiveRetryPolicy, type LiveStreamEvent } from './connector.js';
import {
  MAX_ARGUMENT_CHARS,
  MAX_TOOL_CALLS,
  clampRetryPolicy,
  count,
  endedEarly,
  isObject,
  listProviderModels,
  normalizeBaseUrl,
  providerStream,
  streamFailure,
  streamObject,
  usageChanges,
  type JsonObject,
} from './provider-http.js';
import { parseSse } from './sse.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveMessage, LivePart, LiveUsage } from './types.js';

/**
 * One Anthropic server tool. `type` is the provider's versioned tool type, chosen by the host.
 * `options` adds further tool fields (for example `max_content_tokens` or `citations` for web fetch);
 * they never replace `type`, `name`, `max_uses` or `allowed_callers`.
 */
export interface AnthropicServerTool {
  type: string;
  maxUses?: number;
  options?: Record<string, JsonValue>;
}

/** Options for `createAnthropicConnector`. */
export interface AnthropicConnectorOptions {
  /** The API key, sent only as `x-api-key` to `baseUrl`. */
  apiKey: string;
  /** The `anthropic-version` header value. Required: the package never picks one silently. */
  version: string;
  /** Defaults to `https://api.anthropic.com`. */
  baseUrl?: string;
  /** Calling from a page: adds `anthropic-dangerous-direct-browser-access: true`. */
  browser?: boolean;
  /** Provider-run web search and fetch, appended after the caller's tools and callable directly only. */
  serverTools?: { webSearch?: AnthropicServerTool; webFetch?: AnthropicServerTool };
  /**
   * Beta flags, sent comma-joined as `anthropic-beta` only when non-empty (a browser call needs the
   * header allowed by the provider's CORS policy). A function chooses them per model.
   */
  betas?: string[] | ((model: string) => string[]);
  /**
   * Extra request fields per model (for example a server-side fallback setting). They are merged
   * into the body but never replace `model`, `messages`, `system`, `tools` or `stream`.
   */
  extraBody?: (model: string) => Record<string, JsonValue> | undefined;
  /** Bounded retry settings for transient overload and pre-output stream failures. Default: no retries. */
  retryPolicy?: LiveRetryPolicy;
  fetch?: typeof fetch;
}

type StopReason = Extract<LiveStreamEvent, { type: 'stop' }>['reason'];

const PROVIDER = 'anthropic';
const PROTECTED_FIELDS: ReadonlySet<string> = new Set(['model', 'messages', 'system', 'tools', 'stream']);
const DEFAULT_BASE_URL = 'https://api.anthropic.com';
const MAX_BLOCKS = 256;
const TITLES_BETA = 'thinking-display-titles-2026-12-01';
/** How many models a connector remembers as refusing titles. */
const MAX_REFUSED_MODELS = 64;
const CATEGORY = /^[a-z][a-z0-9_-]{0,47}$/u;
/** What a reply holds besides text and tool calls: reasoning, server-tool calls and their results, and compaction and fallback marks. */
const REPLAYED = /^(?:thinking|redacted_thinking|server_tool_use|mcp_tool_use|compaction|fallback|[a-z_]{1,64}_tool_result)$/u;
const EFFORTS: readonly LiveEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const STOP_REASONS: Readonly<Record<string, StopReason>> = Object.freeze(Object.assign(Object.create(null) as Record<string, StopReason>, {
  end_turn: 'end',
  stop_sequence: 'end',
  tool_use: 'tool-use',
  max_tokens: 'max-tokens',
  pause_turn: 'pause',
  refusal: 'refusal',
  model_context_window_exceeded: 'context-full',
}));

/** An `error` event's type; overload and rate limits match their HTTP counterparts. */
function streamErrorCode(data: JsonObject): LiveErrorCode {
  const type = isObject(data['error']) ? data['error']['type'] : undefined;
  return type === 'overloaded_error' || type === 'rate_limit_error' ? 'provider-rate-limit' : 'provider-unavailable';
}

function toolResultContent(output: JsonValue | string): string {
  return typeof output === 'string' ? output : JSON.stringify(output);
}

/** A provider block of an earlier reply, unless its type is one only a request can carry (a document or image to load, for example). */
function replayed(part: Extract<LivePart, { type: 'provider' }>): JsonObject | undefined {
  if (part.provider !== PROVIDER || !isObject(part.block)) return undefined;
  const { type } = part.block;
  return typeof type === 'string' && REPLAYED.test(type) ? part.block : undefined;
}

/** The ids the API accepts for a call. */
const CALL_IDS = /^[\w-]{1,64}$/u;

function partToBlock(part: LivePart, role: LiveMessage['role'], ids: SentCallIds): JsonObject | undefined {
  switch (part.type) {
    case 'text':
      // The API rejects empty text blocks.
      return part.text ? { type: 'text', text: part.text } : undefined;
    case 'tool-call':
      // Unparseable input is kept as a string in history; the API accepts only an object.
      return { type: 'tool_use', id: ids.call(part.id), name: part.name, input: isObject(part.input) ? part.input : {} };
    case 'tool-result':
      return { type: 'tool_result', tool_use_id: ids.result(part.id), content: toolResultContent(part.output), ...(part.isError ? { is_error: true } : {}) };
    case 'provider':
      return role === 'assistant' ? replayed(part) : undefined;
  }
}

/**
 * Neutral history to Anthropic messages: `tool` messages become `user` turns, consecutive turns of
 * one role merge, tool results lead their turn as the API requires, and opaque blocks are dropped
 * unless this provider wrote them in a reply. Tool-call ids the API would refuse are renamed.
 */
export function toAnthropicMessages(messages: readonly LiveMessage[]): JsonObject[] {
  const out: { role: 'user' | 'assistant'; content: JsonObject[] }[] = [];
  const ids = new SentCallIds(CALL_IDS);
  for (const message of messages) {
    const content = message.parts.map(part => partToBlock(part, message.role, ids)).filter((block): block is JsonObject => block !== undefined);
    if (!content.length) continue;
    const role = message.role === 'assistant' ? 'assistant' : 'user';
    const last = out.at(-1);
    if (last?.role === role) last.content.push(...content);
    else out.push({ role, content });
  }
  return out.map(({ role, content }) => ({
    role,
    content: role === 'user' ? [...content.filter(b => b['type'] === 'tool_result'), ...content.filter(b => b['type'] !== 'tool_result')] : content,
  }));
}

function serverTool(name: string, tool: AnthropicServerTool): JsonObject {
  const options = isObject(tool.options) ? tool.options : {};
  return { ...options, type: tool.type, name, ...(tool.maxUses === undefined ? {} : { max_uses: tool.maxUses }), allowed_callers: ['direct'] };
}

function requestBody(req: LiveModelRequest, opts: AnthropicConnectorOptions): JsonObject {
  const tools: JsonObject[] = [...req.tools]
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map(tool => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema as unknown as JsonValue }));
  const server = req.serverTools === false ? undefined : opts.serverTools;
  if (server?.webSearch) tools.push(serverTool('web_search', server.webSearch));
  if (server?.webFetch) tools.push(serverTool('web_fetch', server.webFetch));
  const body: JsonObject = { model: req.model, max_tokens: req.maxTokens, stream: true };
  // One 1-hour breakpoint after the frozen tools + system prefix; automatic caching follows the history.
  if (req.system) body['system'] = [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral', ttl: '1h' } }];
  if (tools.length) body['tools'] = tools;
  body['messages'] = toAnthropicMessages(req.messages);
  body['cache_control'] = { type: 'ephemeral' };
  if (req.effort || req.reasoning) {
    body['thinking'] = { type: 'adaptive', display: req.reasoning === 'summary' ? 'summarized' : req.reasoning ?? 'omitted' };
  }
  if (req.effort) body['output_config'] = { effort: req.effort };
  const extra = opts.extraBody?.(req.model);
  if (extra) {
    for (const [key, value] of Object.entries(extra)) if (!PROTECTED_FIELDS.has(key)) body[key] = value;
  }
  return body;
}

/** A refusal's policy category: a short code only; the explanation text is never kept. */
function refusalCategory(details: JsonValue | undefined): string | undefined {
  const category = isObject(details) ? details['category'] : undefined;
  return typeof category === 'string' && CATEGORY.test(category) ? category : undefined;
}

/** `message_delta` usage is cumulative, so the merged raw object holds the final numbers once. */
function toUsage(raw: JsonObject): Partial<LiveUsage> {
  const usage: Partial<LiveUsage> = { input: count(raw['input_tokens']) ?? 0, output: count(raw['output_tokens']) ?? 0 };
  const cacheRead = count(raw['cache_read_input_tokens']);
  const cacheWrite = count(raw['cache_creation_input_tokens']);
  if (cacheRead !== undefined) usage.cacheRead = cacheRead;
  if (cacheWrite !== undefined) usage.cacheWrite = cacheWrite;
  const hour = isObject(raw['cache_creation']) ? count(raw['cache_creation']['ephemeral_1h_input_tokens']) : undefined;
  if (hour !== undefined) usage.cacheWrite1h = hour;
  const server = raw['server_tool_use'];
  if (isObject(server)) {
    const tools: Record<string, number> = {};
    for (const [key, value] of Object.entries(server)) {
      const n = count(value);
      if (n && key.endsWith('_requests')) tools[key.slice(0, -'_requests'.length)] = n;
    }
    if (Object.keys(tools).length) usage.serverTools = tools;
  }
  return usage;
}

interface OpenBlock {
  start: JsonObject;
  json: string;
  thinking: string;
  signature: string | undefined;
}

function closeBlock(block: OpenBlock, newId: (own?: string) => string): LiveStreamEvent | undefined {
  const { start } = block;
  const type = start['type'];
  if (type === 'text') return undefined;
  if (type === 'tool_use') {
    let input: JsonValue | string = isObject(start['input']) ? start['input'] : {};
    if (block.json.trim()) {
      try {
        input = JSON.parse(block.json) as JsonValue;
      } catch {
        input = block.json;
      }
    }
    const ownId = typeof start['id'] === 'string' && start['id'] ? start['id'] : undefined;
    return { type: 'tool-call', id: newId(ownId), name: start['name'] as string, input };
  }
  const out: JsonObject = { ...start };
  if (block.json.trim()) {
    try {
      out['input'] = JSON.parse(block.json) as JsonValue;
    } catch {
      // A server-tool call that cannot be replayed verbatim would poison the history.
      throw streamFailure();
    }
  }
  if (type === 'thinking') out['thinking'] = String(start['thinking'] ?? '') + block.thinking;
  if (block.signature !== undefined) out['signature'] = block.signature;
  return { type: 'provider-block', block: out };
}

/** Add a delta to its block; returns the text to show at once, of a reply or of reasoning. */
function applyDelta(block: OpenBlock, delta: JsonObject, budget: { chars: number }): string | undefined {
  const text = (value: JsonValue | undefined): string => (typeof value === 'string' ? value : '');
  switch (delta['type']) {
    case 'text_delta':
      return block.start['type'] === 'text' ? text(delta['text']) : undefined;
    case 'input_json_delta': {
      const part = text(delta['partial_json']);
      block.json += part;
      budget.chars += part.length;
      break;
    }
    case 'thinking_delta': {
      const part = text(delta['thinking']);
      block.thinking += part;
      budget.chars += part.length;
      if (block.start['type'] === 'thinking' && budget.chars <= MAX_ARGUMENT_CHARS) return part;
      break;
    }
    case 'signature_delta': {
      const part = text(delta['signature']);
      block.signature = (block.signature ?? '') + part;
      budget.chars += part.length;
      break;
    }
    default:
      // Other delta types (for example citations) are not kept.
      break;
  }
  if (budget.chars > MAX_ARGUMENT_CHARS) throw streamFailure();
  return undefined;
}

/** The usage members that hold counts of their own. */
const COUNT_GROUPS: ReadonlySet<string> = new Set(['cache_creation', 'server_tool_use']);

/** Add newer counts. A later event may send `null` for a count it does not repeat; the earlier one then stays, also inside a group of counts. */
function mergeUsage(usage: JsonObject, newer: JsonObject): void {
  for (const [key, value] of Object.entries(newer)) {
    if (value === null) continue;
    const earlier = usage[key];
    usage[key] = COUNT_GROUPS.has(key) && isObject(value) && isObject(earlier)
      ? Object.fromEntries([...Object.entries(earlier), ...Object.entries(value).filter(([, count]) => count !== null)])
      : value;
  }
}

async function* readEvents(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  newId: (own?: string) => string,
): AsyncGenerator<LiveStreamEvent, void, undefined> {
  const blocks = new Map<number, OpenBlock>();
  const usage: JsonObject = {};
  const changed = usageChanges();
  const budget = { chars: 0 };
  let totalBlocks = 0;
  let toolCalls = 0;
  let stop: StopReason = 'other';
  let category: string | undefined;
  for await (const sse of parseSse(body, { signal })) {
    const data = streamObject(sse.data);
    const index = typeof data['index'] === 'number' ? data['index'] : -1;
    switch (data['type']) {
      case 'message_start':
        if (isObject(data['message']) && isObject(data['message']['usage'])) {
          mergeUsage(usage, data['message']['usage']);
          // The prompt is billed from here on, also when the reply is stopped or breaks off.
          yield* changed(toUsage(usage));
        }
        break;
      case 'content_block_start': {
        const start = data['content_block'];
        if (!isObject(start)) throw streamFailure();
        if (++totalBlocks > MAX_BLOCKS) throw streamFailure();
        if (start['type'] === 'tool_use') {
          if (typeof start['name'] !== 'string' || !start['name'] || ++toolCalls > MAX_TOOL_CALLS) throw streamFailure();
        }
        if (typeof start['thinking'] === 'string') budget.chars += start['thinking'].length;
        if (typeof start['signature'] === 'string') budget.chars += start['signature'].length;
        if (budget.chars > MAX_ARGUMENT_CHARS) throw streamFailure();
        blocks.set(index, { start, json: '', thinking: '', signature: undefined });
        if (start['type'] === 'text' && typeof start['text'] === 'string' && start['text']) yield { type: 'text-delta', text: start['text'] };
        if (start['type'] === 'thinking' && typeof start['thinking'] === 'string' && start['thinking']) yield { type: 'reasoning-delta', text: start['thinking'] };
        break;
      }
      case 'content_block_delta': {
        const block = blocks.get(index);
        if (!block || !isObject(data['delta'])) throw streamFailure();
        const text = applyDelta(block, data['delta'], budget);
        if (text) yield { type: block.start['type'] === 'thinking' ? 'reasoning-delta' : 'text-delta', text };
        break;
      }
      case 'content_block_stop': {
        const block = blocks.get(index);
        if (!block) throw streamFailure();
        blocks.delete(index);
        const event = closeBlock(block, newId);
        // The next block starts on a line of its own.
        if (block.start['type'] === 'thinking' && /[^\n]$/u.test(block.thinking || String(block.start['thinking'] ?? ''))) yield { type: 'reasoning-delta', text: '\n' };
        if (event) yield event;
        break;
      }
      case 'message_delta':
        if (isObject(data['usage'])) {
          mergeUsage(usage, data['usage']);
          yield* changed(toUsage(usage));
        }
        if (isObject(data['delta']) && typeof data['delta']['stop_reason'] === 'string') {
          const wire = data['delta']['stop_reason'];
          stop = Object.hasOwn(STOP_REASONS, wire) ? STOP_REASONS[wire]! : 'other';
        }
        if (isObject(data['delta'])) category = refusalCategory(data['delta']['stop_details']) ?? category;
        break;
      case 'message_stop':
        // Open text has been passed on already; any other open block, or a tool stop without a tool, lost its content.
        if ([...blocks.values()].some(block => block.start['type'] !== 'text') || (stop === 'tool-use' && !toolCalls)) throw streamFailure();
        yield* changed(toUsage(usage));
        yield { type: 'stop', reason: stop, ...(stop === 'refusal' && category ? { category } : {}) };
        return;
      case 'error':
        throw new LiveProviderError(streamErrorCode(data));
      default:
        // ping and future event types carry nothing the loop needs.
        break;
    }
  }
  // Ended (or aborted) before message_stop: whatever arrived is incomplete.
  throw endedEarly(signal);
}

function modelInfo(entry: unknown): LiveModelInfo | undefined {
  if (!isObject(entry) || typeof entry['id'] !== 'string' || !entry['id']) return undefined;
  const info: LiveModelInfo = { id: entry['id'], label: typeof entry['display_name'] === 'string' && entry['display_name'] ? entry['display_name'] : entry['id'] };
  const capabilities = entry['capabilities'];
  const effort = isObject(capabilities) ? capabilities['effort'] : undefined;
  if (isObject(effort) && effort['supported'] === true) {
    const efforts = EFFORTS.filter(level => {
      const support = effort[level];
      return isObject(support) && support['supported'] === true;
    });
    if (efforts.length) info.efforts = efforts;
  }
  return info;
}

function hasRefusedTitles(refused: Set<string>, model: string): boolean {
  if (!refused.has(model)) return false;
  refused.delete(model);
  refused.add(model);
  return true;
}

function rememberRefusedTitles(refused: Set<string>, model: string): void {
  // The latest refusal goes last, also one that a parallel turn has noted already.
  refused.delete(model);
  refused.add(model);
  for (const oldest of refused) {
    if (refused.size <= MAX_REFUSED_MODELS) break;
    refused.delete(oldest);
  }
}

/** @internal Shared with `browserTransport` so refused-title memory survives across turns without keeping the key. */
export function createAnthropicConnectorWithRefusedTitles(
  opts: AnthropicConnectorOptions,
  refusedTitles: Set<string>,
): LiveConnector {
  if (typeof opts.apiKey !== 'string' || !opts.apiKey) throw new TypeError('createAnthropicConnector needs an apiKey.');
  if (typeof opts.version !== 'string' || !opts.version) throw new TypeError('createAnthropicConnector needs the anthropic-version value.');
  const base = normalizeBaseUrl(opts.baseUrl ?? DEFAULT_BASE_URL, 'createAnthropicConnector');
  const send = opts.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const betasFor = (model: string): string => {
    const list = typeof opts.betas === 'function' ? opts.betas(model) : opts.betas;
    return (Array.isArray(list) ? list : []).filter(beta => typeof beta === 'string' && beta).join(',');
  };
  const headers = (betas = ''): Record<string, string> => ({
    'x-api-key': opts.apiKey,
    'anthropic-version': opts.version,
    'content-type': 'application/json',
    ...(opts.browser ? { 'anthropic-dangerous-direct-browser-access': 'true' } : {}),
    ...(betas ? { 'anthropic-beta': betas } : {}),
  });

  const retry = clampRetryPolicy(opts.retryPolicy);
  const call = providerStream(send, req => ({
    url: `${base}/v1/messages`,
    headers: headers([betasFor(req.model), req.reasoning === 'titles' ? TITLES_BETA : ''].filter(Boolean).join(',')),
    body: requestBody(req, opts),
  }), readEvents, undefined, retry);

  return {
    provider: PROVIDER,
    async listModels(signal) {
      const modelHeaders = headers(Array.isArray(opts.betas) ? betasFor('') : undefined);
      return listProviderModels(send, `${base}/v1/models?limit=1000`, modelHeaders, signal, modelInfo);
    },
    async *stream(req, signal) {
      let fallbackFrom400 = false;
      if (req.reasoning !== 'titles' || !hasRefusedTitles(refusedTitles, req.model)) {
        try {
          return yield* call(req, signal);
        } catch (error) {
          // Only an HTTP failure has a status, so nothing has been streamed yet.
          if (req.reasoning !== 'titles' || !(error instanceof LiveProviderError) || error.status !== 400) throw error;
          fallbackFrom400 = true;
        }
      }
      const plain = { ...req };
      delete plain.reasoning;
      let committed = false;
      try {
        for await (const event of call(plain, signal)) {
          if (fallbackFrom400 && !committed) {
            committed = true;
            rememberRefusedTitles(refusedTitles, req.model);
          }
          yield event;
        }
      } catch (error) {
        // Remember on transport failure (no HTTP status) so the turn's retry skips titles;
        // an HTTP refusal without titles means titles were not the reason, so leave the cache untouched.
        if (fallbackFrom400 && !committed && (!(error instanceof LiveProviderError) || error.status === undefined)) {
          rememberRefusedTitles(refusedTitles, req.model);
        }
        throw error;
      }
    },
  };
}

/**
 * Create an Anthropic connector. Every failure is a `LiveProviderError` whose message names only a
 * code and HTTP status: the key, the request and the provider's response body never reach it.
 *
 * With `effort`, a request asks for adaptive thinking with omitted display plus
 * `output_config.effort`; it never sends a thinking token budget. With `reasoning`, it asks for
 * adaptive thinking with that display, also without an effort. A model that answers a request for
 * titles with 400 is asked once more without them, and never again unless that is refused too.
 */
export function createAnthropicConnector(opts: AnthropicConnectorOptions): LiveConnector {
  return createAnthropicConnectorWithRefusedTitles(opts, new Set<string>());
}
