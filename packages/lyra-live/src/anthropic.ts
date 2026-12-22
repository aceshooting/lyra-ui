/**
 * Anthropic Messages API connector over plain `fetch` and SSE. It maps neutral history onto
 * Anthropic content blocks, streams one model call into neutral events, and replays reasoning and
 * server-tool blocks unchanged so their signatures and encrypted content stay valid. Blocks of any
 * other type are not replayed: a history may come from a browser.
 */
import { SentCallIds } from './call-ids.js';
import { LiveProviderError, type LiveConnector, type LiveModelInfo, type LiveModelRequest, type LiveStreamEvent } from './connector.js';
import { parseSse } from './sse.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveMessage, LivePart, LiveUsage } from './types.js';
import { withoutTrailingSlashes } from './url-path.js';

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
  fetch?: typeof fetch;
}

type JsonObject = { [k: string]: JsonValue };
type StopReason = Extract<LiveStreamEvent, { type: 'stop' }>['reason'];

const PROVIDER = 'anthropic';
const PROTECTED_FIELDS: ReadonlySet<string> = new Set(['model', 'messages', 'system', 'tools', 'stream']);
const DEFAULT_BASE_URL = 'https://api.anthropic.com';
const MAX_BLOCK_CHARS = 4_194_304;
const MAX_MODELS_BYTES = 4_194_304;
const CATEGORY = /^[a-z][a-z0-9_-]{0,47}$/u;
/** What a reply holds besides text and tool calls: reasoning, server-tool calls and their results, and compaction and fallback marks. */
const REPLAYED = /^(?:thinking|redacted_thinking|server_tool_use|mcp_tool_use|compaction|fallback|[a-z_]{1,64}_tool_result)$/u;
const EFFORTS: readonly LiveEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const STOP_REASONS: Readonly<Record<string, StopReason>> = {
  end_turn: 'end',
  stop_sequence: 'end',
  tool_use: 'tool-use',
  max_tokens: 'max-tokens',
  pause_turn: 'pause',
  refusal: 'refusal',
  model_context_window_exceeded: 'context-full',
};

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function statusCode(status: number): LiveErrorCode {
  if (status === 401 || status === 403) return 'provider-auth';
  if (status === 429 || status === 529) return 'provider-rate-limit';
  if (status >= 500) return 'provider-unavailable';
  return 'provider-rejected';
}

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
  if (req.effort) {
    body['thinking'] = { type: 'adaptive', display: 'omitted' };
    body['output_config'] = { effort: req.effort };
  }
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

function count(value: JsonValue | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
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

function streamFailure(): LiveProviderError {
  return new LiveProviderError('provider-stream');
}

function closeBlock(block: OpenBlock): LiveStreamEvent | undefined {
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
    return { type: 'tool-call', id: String(start['id']), name: String(start['name']), input };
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

function applyDelta(block: OpenBlock, delta: JsonObject): string | undefined {
  const text = (value: JsonValue | undefined): string => (typeof value === 'string' ? value : '');
  switch (delta['type']) {
    case 'text_delta':
      return block.start['type'] === 'text' ? text(delta['text']) : undefined;
    case 'input_json_delta':
      block.json += text(delta['partial_json']);
      break;
    case 'thinking_delta':
      block.thinking += text(delta['thinking']);
      break;
    case 'signature_delta':
      block.signature = text(delta['signature']);
      break;
    default:
      // Other delta types (for example citations) are not kept.
      break;
  }
  if (block.json.length + block.thinking.length > MAX_BLOCK_CHARS) throw streamFailure();
  return undefined;
}

async function* readEvents(body: ReadableStream<Uint8Array>, signal: AbortSignal): AsyncGenerator<LiveStreamEvent, void, undefined> {
  const blocks = new Map<number, OpenBlock>();
  const usage: JsonObject = {};
  let stop: StopReason = 'other';
  let category: string | undefined;
  for await (const sse of parseSse(body, { signal })) {
    let data: unknown;
    try {
      data = JSON.parse(sse.data);
    } catch {
      throw streamFailure();
    }
    if (!isObject(data)) throw streamFailure();
    const index = typeof data['index'] === 'number' ? data['index'] : -1;
    switch (data['type']) {
      case 'message_start':
        if (isObject(data['message']) && isObject(data['message']['usage'])) {
          Object.assign(usage, data['message']['usage']);
          // The prompt is billed from here on, also when the reply is stopped or breaks off.
          yield { type: 'usage', usage: toUsage(usage) };
        }
        break;
      case 'content_block_start': {
        const start = data['content_block'];
        if (!isObject(start)) throw streamFailure();
        blocks.set(index, { start, json: '', thinking: '', signature: undefined });
        if (start['type'] === 'text' && typeof start['text'] === 'string' && start['text']) yield { type: 'text-delta', text: start['text'] };
        break;
      }
      case 'content_block_delta': {
        const block = blocks.get(index);
        if (!block || !isObject(data['delta'])) throw streamFailure();
        const text = applyDelta(block, data['delta']);
        if (text) yield { type: 'text-delta', text };
        break;
      }
      case 'content_block_stop': {
        const block = blocks.get(index);
        if (!block) throw streamFailure();
        blocks.delete(index);
        const event = closeBlock(block);
        if (event) yield event;
        break;
      }
      case 'message_delta':
        if (isObject(data['usage'])) Object.assign(usage, data['usage']);
        if (isObject(data['delta']) && typeof data['delta']['stop_reason'] === 'string') stop = STOP_REASONS[data['delta']['stop_reason']] ?? 'other';
        if (isObject(data['delta'])) category = refusalCategory(data['delta']['stop_details']) ?? category;
        break;
      case 'message_stop':
        yield { type: 'usage', usage: toUsage(usage) };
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
  throw signal.aborted ? new LiveProviderError('aborted') : streamFailure();
}

async function readBoundedJson(response: Response, maxBytes: number): Promise<unknown> {
  if (!response.body) throw new LiveProviderError('provider-rejected', response.status);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      void reader.cancel().catch(() => undefined);
      throw new LiveProviderError('provider-rejected', response.status);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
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

/**
 * Create an Anthropic connector. Every failure is a `LiveProviderError` whose message names only a
 * code and HTTP status: the key, the request and the provider's response body never reach it.
 *
 * With `effort`, a request asks for adaptive thinking with omitted display plus
 * `output_config.effort`; it never sends a thinking token budget.
 */
export function createAnthropicConnector(opts: AnthropicConnectorOptions): LiveConnector {
  if (typeof opts.apiKey !== 'string' || !opts.apiKey) throw new TypeError('createAnthropicConnector needs an apiKey.');
  if (typeof opts.version !== 'string' || !opts.version) throw new TypeError('createAnthropicConnector needs the anthropic-version value.');
  const base = withoutTrailingSlashes((opts.baseUrl ?? DEFAULT_BASE_URL));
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

  async function call(path: string, init: RequestInit, signal: AbortSignal, betas?: string): Promise<Response> {
    let response: Response;
    try {
      response = await send(`${base}${path}`, { ...init, headers: headers(betas), signal });
    } catch {
      throw new LiveProviderError(signal.aborted ? 'aborted' : 'network');
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new LiveProviderError(statusCode(response.status), response.status);
    }
    return response;
  }

  return {
    provider: PROVIDER,
    async listModels(signal) {
      const response = await call('/v1/models?limit=1000', { method: 'GET' }, signal, Array.isArray(opts.betas) ? betasFor('') : undefined);
      let body: unknown;
      try {
        body = await readBoundedJson(response, MAX_MODELS_BYTES);
      } catch (error) {
        if (error instanceof LiveProviderError) throw error;
        throw new LiveProviderError(signal.aborted ? 'aborted' : 'provider-rejected', response.status);
      }
      const data = isObject(body) && Array.isArray(body['data']) ? body['data'] : [];
      return data.map(modelInfo).filter((info): info is LiveModelInfo => info !== undefined);
    },
    async *stream(req, signal) {
      const response = await call('/v1/messages', { method: 'POST', body: JSON.stringify(requestBody(req, opts)) }, signal, betasFor(req.model));
      if (!response.body) throw streamFailure();
      try {
        yield* readEvents(response.body, signal);
      } catch (error) {
        if (error instanceof LiveProviderError) throw error;
        throw signal.aborted ? new LiveProviderError('aborted') : streamFailure();
      }
    },
  };
}
