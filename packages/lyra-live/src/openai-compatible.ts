/**
 * OpenAI-compatible Chat Completions connector over plain `fetch` and SSE. One implementation
 * serves OpenAI, Mistral, OVHcloud AI Endpoints, Gemini's compatibility endpoint and self-hosted
 * servers (Ollama, vLLM, llama.cpp and similar): the differences are request options, and the
 * stream reader tolerates the dialects (missing `index`/`id`, whole calls in one chunk, usage in
 * any chunk or none, no `[DONE]` after a finish reason).
 */
import { newCallIds, SentCallIds } from './call-ids.js';
import type { LiveConnector, LiveModelInfo, LiveModelRequest, LiveStreamEvent } from './connector.js';
import { LiveProviderError } from './connector.js';
import {
  MAX_ARGUMENT_CHARS,
  MAX_TOOL_CALLS,
  count,
  endedEarly,
  guardedFetch,
  isObject,
  normalizeBaseUrl,
  parseArguments,
  readModelsJson,
  streamFailure,
  usageChanges,
  type JsonObject,
} from './provider-http.js';
import { parseSse } from './sse.js';
import type { JsonValue, LiveEffort, LiveMessage, LiveUsage } from './types.js';

/** Options for `createOpenAiCompatibleConnector`. */
export interface OpenAiCompatibleOptions {
  /** The connector's `provider` name, for example a preset id. */
  provider: string;
  /**
   * Sent as `Authorization: Bearer <apiKey>` to `baseUrl` only. An empty key omits the header,
   * for self-hosted servers that run without one (vLLM without `--api-key`, Ollama).
   */
  apiKey: string;
  /** The API root that `/chat/completions` and `/models` hang off, for example `https://api.openai.com/v1`. */
  baseUrl: string;
  fetch?: typeof fetch;
  /** Ask for a final usage chunk with `stream_options.include_usage`. Default `false`. */
  includeUsage?: boolean;
  /**
   * Request field for the reasoning effort, or `null` (default) to never send one. Efforts above
   * `high` are clamped to `high`, the strongest value every compatible endpoint accepts.
   */
  effortParam?: 'reasoning_effort' | null;
  /** Request field for the output-token cap. Default `max_tokens`. */
  maxTokensParam?: 'max_completion_tokens' | 'max_tokens';
  /**
   * Send every tool-call id as nine letters and digits, the only form Mistral accepts; ids another
   * provider gave are renamed. Default `true` for the provider `mistral` and for a `mistral.ai`
   * host. Set it for a gateway to Mistral or a self-hosted server that checks ids the same way.
   */
  strictCallIds?: boolean;
}

type StopReason = Extract<LiveStreamEvent, { type: 'stop' }>['reason'];

const FINISH_REASONS: Readonly<Record<string, StopReason>> = Object.freeze(Object.assign(Object.create(null) as Record<string, StopReason>, {
  stop: 'end',
  tool_calls: 'tool-use',
  function_call: 'tool-use',
  length: 'max-tokens',
  content_filter: 'refusal',
  model_length: 'context-full',
}));
const EFFORTS: Readonly<Record<LiveEffort, string>> = { low: 'low', medium: 'medium', high: 'high', xhigh: 'high', max: 'high' };

function toolContent(output: JsonValue | string, isError: boolean | undefined): string {
  const text = typeof output === 'string' ? output : JSON.stringify(output);
  // Chat Completions has no error flag on tool messages, so the model reads it from the content.
  return isError ? `Error: ${text}` : text;
}

/** Ids every other endpoint accepts: OpenAI's limit is 40 characters. */
const CALL_IDS = /^[!-~]{1,40}$/u;
const STRICT_CALL_IDS = /^[A-Za-z0-9]{9}$/u;

/** Provider block for what an endpoint attaches to a call and wants back with it, such as Gemini's thought signature. */
const CALL_EXTRA = 'tool-call-extra';

/** What `provider` attached to the calls of one reply, by call id. */
function callExtras(message: LiveMessage, provider: string | undefined): Map<string, JsonObject> {
  const extras = new Map<string, JsonObject>();
  if (provider === undefined || message.role !== 'assistant') return extras;
  for (const part of message.parts) {
    if (part.type !== 'provider' || part.provider !== provider || !isObject(part.block)) continue;
    const { type, callId, extraContent } = part.block;
    if (type === CALL_EXTRA && typeof callId === 'string' && isObject(extraContent)) extras.set(callId, extraContent);
  }
  return extras;
}

/**
 * Neutral history to Chat Completions messages: text parts join into one `content` string,
 * tool calls become `assistant.tool_calls` (unparseable input sent as `{}`), each tool result its
 * own `role: 'tool'` message, and opaque `provider` parts are dropped, except what the endpoint named
 * `provider` attached to its own calls. Ids it would refuse are renamed.
 */
export function toOpenAiMessages(system: string, messages: readonly LiveMessage[], options: { provider?: string; strictCallIds?: boolean } = {}): JsonObject[] {
  const out: JsonObject[] = system ? [{ role: 'system', content: system }] : [];
  const ids = new SentCallIds(options.strictCallIds ? STRICT_CALL_IDS : CALL_IDS);
  for (const message of messages) {
    const text = message.parts.map(part => (part.type === 'text' ? part.text : '')).join('');
    const extras = callExtras(message, options.provider);
    const calls: JsonObject[] = [];
    const results: JsonObject[] = [];
    for (const part of message.parts) {
      if (part.type === 'tool-call') {
        const args = isObject(part.input) ? JSON.stringify(part.input) : '{}';
        const extra = extras.get(part.id);
        calls.push({ id: ids.call(part.id), type: 'function', function: { name: part.name, arguments: args }, ...(extra ? { extra_content: extra } : {}) });
      } else if (part.type === 'tool-result') {
        results.push({ role: 'tool', tool_call_id: ids.result(part.id), content: toolContent(part.output, part.isError) });
      }
    }
    out.push(...results);
    if (message.role === 'assistant') {
      if (!text && !calls.length) continue;
      out.push({ role: 'assistant', ...(text ? { content: text } : {}), ...(calls.length ? { tool_calls: calls } : {}) });
    } else if (message.role === 'user' && text) {
      out.push({ role: 'user', content: text });
    }
  }
  return out;
}

function requestBody(req: LiveModelRequest, opts: OpenAiCompatibleOptions): JsonObject {
  const body: JsonObject = { model: req.model, stream: true, messages: toOpenAiMessages(req.system, req.messages, opts) };
  body[opts.maxTokensParam ?? 'max_tokens'] = req.maxTokens;
  if (req.tools.length) {
    body['tools'] = [...req.tools]
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      .map(tool => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.inputSchema as unknown as JsonValue } }));
  }
  if (opts.includeUsage) body['stream_options'] = { include_usage: true };
  if (opts.effortParam && req.effort) body[opts.effortParam] = EFFORTS[req.effort];
  return body;
}

/** Usage parsed defensively: a missing or malformed count reads 0 and marks the total estimated. */
function toUsage(raw: JsonObject | undefined): Partial<LiveUsage> {
  if (!raw) return { input: 0, output: 0, estimated: true };
  const prompt = count(raw['prompt_tokens']);
  const output = count(raw['completion_tokens']);
  const details = raw['prompt_tokens_details'];
  const cached = isObject(details) ? count(details['cached_tokens']) : undefined;
  // `prompt_tokens` includes cached tokens; the neutral `input` counts only uncached ones.
  const usage: Partial<LiveUsage> = { input: Math.max(0, (prompt ?? 0) - (cached ?? 0)), output: output ?? 0 };
  if (cached) usage.cacheRead = cached;
  if (prompt === undefined || output === undefined) usage.estimated = true;
  return usage;
}

interface PendingCall {
  id: string;
  name: string;
  args: string;
  extra?: JsonObject;
}

/**
 * Accumulates streamed tool-call fragments. A fragment joins the call with the same `index`, else
 * the same `id`; a keyless fragment with a name starts a new call and one without continues the
 * last. A reused `index` that brings a different `id` starts a new call.
 */
class CallAccumulator {
  readonly calls: PendingCall[] = [];
  private readonly keys = new Map<string, PendingCall>();
  private chars = 0;

  constructor(private readonly newId: (own?: string) => string) {}

  add(fragment: JsonValue): void {
    if (!isObject(fragment)) throw streamFailure();
    const fn = isObject(fragment['function']) ? fragment['function'] : {};
    const id = typeof fragment['id'] === 'string' && fragment['id'] ? fragment['id'] : undefined;
    const name = typeof fn['name'] === 'string' ? fn['name'] : '';
    const args = typeof fn['arguments'] === 'string' ? fn['arguments'] : '';
    const key = typeof fragment['index'] === 'number' ? `i:${fragment['index']}` : id ? `id:${id}` : undefined;
    let call = key === undefined ? (name ? undefined : this.calls.at(-1)) : this.keys.get(key);
    if (call && id && call.id && call.id !== id) call = undefined;
    if (!call) {
      if (this.calls.length >= MAX_TOOL_CALLS) throw streamFailure();
      call = { id: id ?? '', name: '', args: '' };
      this.calls.push(call);
    }
    if (key !== undefined) this.keys.set(key, call);
    if (id && !call.id) call.id = id;
    if (name && !call.name) call.name = name;
    call.args += args;
    this.chars += args.length;
    if (isObject(fragment['extra_content'])) {
      call.extra = fragment['extra_content'];
      this.chars += JSON.stringify(call.extra).length;
    }
    if (this.chars > MAX_ARGUMENT_CHARS) throw streamFailure();
  }

  events(): LiveStreamEvent[] {
    return this.calls.flatMap((call): LiveStreamEvent[] => {
      if (!call.name) throw streamFailure();
      const id = this.newId(call.id);
      return [
        ...(call.extra ? [{ type: 'provider-block' as const, block: { type: CALL_EXTRA, callId: id, extraContent: call.extra } }] : []),
        { type: 'tool-call', id, name: call.name, input: parseArguments(call.args) },
      ];
    });
  }
}

/** Visible text of a delta: a string, or the `text` items of a content array (thinking items skipped). */
function deltaText(content: JsonValue | undefined): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map(item => (isObject(item) && item['type'] === 'text' && typeof item['text'] === 'string' ? item['text'] : '')).join('');
}

function streamError(error: JsonValue): LiveProviderError {
  const fields = isObject(error) ? [error['type'], error['code'], error['status']].map(String).join(' ') : '';
  return new LiveProviderError(/rate|429|exhausted|overload/iu.test(fields) ? 'provider-rate-limit' : 'provider-unavailable');
}

async function* readEvents(body: ReadableStream<Uint8Array>, signal: AbortSignal, newId: (own?: string) => string): AsyncGenerator<LiveStreamEvent, void, undefined> {
  const calls = new CallAccumulator(newId);
  const changed = usageChanges();
  let counted = false;
  let finish: string | undefined;
  let done = false;
  for await (const sse of parseSse(body, { signal })) {
    if (sse.data.trim() === '[DONE]') {
      done = true;
      break;
    }
    let data: unknown;
    try {
      data = JSON.parse(sse.data);
    } catch {
      throw streamFailure();
    }
    if (!isObject(data)) throw streamFailure();
    if (data['error'] !== undefined && data['error'] !== null) throw streamError(data['error']);
    if (isObject(data['usage'])) {
      counted = true;
      yield* changed(toUsage(data['usage']));
    }
    const choice = Array.isArray(data['choices']) ? data['choices'][0] : undefined;
    if (!isObject(choice)) continue;
    const delta = isObject(choice['delta']) ? choice['delta'] : {};
    const text = deltaText(delta['content']);
    if (text) yield { type: 'text-delta', text };
    if (Array.isArray(delta['tool_calls'])) for (const fragment of delta['tool_calls']) calls.add(fragment);
    if (typeof choice['finish_reason'] === 'string' && choice['finish_reason']) {
      if (choice['finish_reason'] === 'error') throw new LiveProviderError('provider-unavailable');
      finish = choice['finish_reason'];
    }
  }
  // Without [DONE], only a clean end after a finish reason is complete.
  if (!done && (finish === undefined || signal.aborted)) throw endedEarly(signal);
  const events = calls.events();
  yield* events;
  if (!counted) yield* changed(toUsage(undefined));
  const reason = finish !== undefined && Object.hasOwn(FINISH_REASONS, finish) ? FINISH_REASONS[finish]! : 'other';
  // Some endpoints report `stop` for a reply that carries calls.
  yield { type: 'stop', reason: events.length && reason === 'end' ? 'tool-use' : reason };
}

function modelInfo(entry: unknown): LiveModelInfo | undefined {
  if (!isObject(entry) || typeof entry['id'] !== 'string' || !entry['id']) return undefined;
  const capabilities = entry['capabilities'];
  if (isObject(capabilities) && (capabilities['completion_chat'] === false || capabilities['function_calling'] === false)) return undefined;
  const label = [entry['display_name'], entry['name']].find((value): value is string => typeof value === 'string' && value !== '');
  return { id: entry['id'], label: label ?? entry['id'] };
}

/**
 * Create a Chat Completions connector for any OpenAI-compatible endpoint. Requests carry only
 * `Authorization` (when a key is given) and `Content-Type`, the minimal set every probed provider's
 * CORS policy allows. Every failure is a `LiveProviderError` naming only a code and HTTP status;
 * a self-hosted server that rejects a tools request (tool calling not enabled) is
 * `provider-rejected`.
 *
 * Self-hosted servers: vLLM needs `--enable-auto-tool-choice --tool-call-parser <parser>` for tool
 * calls and `--allowed-origins` for browser use; Ollama needs `OLLAMA_ORIGINS` to accept pages not
 * served from localhost.
 */
export function createOpenAiCompatibleConnector(opts: OpenAiCompatibleOptions): LiveConnector {
  if (typeof opts.provider !== 'string' || !opts.provider) throw new TypeError('createOpenAiCompatibleConnector needs a provider name.');
  if (typeof opts.apiKey !== 'string') throw new TypeError('createOpenAiCompatibleConnector needs an apiKey string.');
  const base = normalizeBaseUrl(opts.baseUrl, 'createOpenAiCompatibleConnector');
  const send = opts.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const mistral = opts.provider === 'mistral' || /(?:^|\.)mistral\.ai$/u.test(new URL(base).hostname);
  const options = { ...opts, strictCallIds: opts.strictCallIds ?? mistral };
  const headers = (): Record<string, string> => ({
    ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}),
    'content-type': 'application/json',
  });

  return {
    provider: opts.provider,
    async listModels(signal) {
      const response = await guardedFetch(send, `${base}/models`, { method: 'GET', headers: headers() }, signal);
      const body = await readModelsJson(response, signal);
      const data = isObject(body) && Array.isArray(body['data']) ? body['data'] : [];
      return data.map(modelInfo).filter((info): info is LiveModelInfo => info !== undefined);
    },
    async *stream(req, signal) {
      const init = { method: 'POST', headers: headers(), body: JSON.stringify(requestBody(req, options)) };
      const response = await guardedFetch(send, `${base}/chat/completions`, init, signal);
      if (!response.body) throw streamFailure();
      try {
        yield* readEvents(response.body, signal, newCallIds(req.messages));
      } catch (error) {
        if (error instanceof LiveProviderError) throw error;
        throw endedEarly(signal);
      }
    },
  };
}
