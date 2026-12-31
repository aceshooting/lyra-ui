/**
 * OpenAI-compatible Chat Completions connector over plain `fetch` and SSE. One implementation
 * serves OpenAI, Mistral, DeepSeek, Kimi (Moonshot AI), OVHcloud AI Endpoints, Gemini's
 * compatibility endpoint and self-hosted servers (Ollama, vLLM, llama.cpp and similar): the
 * differences are request options, and the stream reader tolerates the dialects (missing
 * `index`/`id`, whole calls in one chunk, usage in any chunk or none, no `[DONE]` after a finish
 * reason, `delta.reasoning_content` and Mistral structured `thinking` chunks).
 */
import { SentCallIds } from './call-ids.js';
import type { LiveConnector, LiveModelInfo, LiveModelRequest, LiveRetryPolicy, LiveStreamEvent } from './connector.js';
import { LiveProviderError } from './connector.js';
import {
  MAX_ARGUMENT_CHARS,
  MAX_TOOL_CALLS,
  RetryStreamSignal,
  clampRetryPolicy,
  count,
  endedEarly,
  isObject,
  listProviderModels,
  normalizeBaseUrl,
  parseArguments,
  providerStream,
  streamFailure,
  streamObject,
  usageChanges,
  type JsonObject,
  type StreamReadContext,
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
   * `high` are clamped to `high`; models that only toggle reasoning map `low`/`medium` to `none`.
   */
  effortParam?: 'reasoning_effort' | null;
  /**
   * Default reasoning effort used when a request omits `effort`. Setting this enables
   * `reasoning_effort` unless `effortParam` is explicitly `null`.
   */
  defaultReasoningEffort?: LiveEffort | 'none';
  /** Request field for the output-token cap. Default `max_tokens`. */
  maxTokensParam?: 'max_completion_tokens' | 'max_tokens';
  /** Send `prompt_cache_key` when a request carries `promptCacheKey`. Default `false` (`true` on the Mistral preset). */
  promptCacheKey?: boolean;
  /**
   * Send every tool-call id as nine letters and digits, the only form Mistral accepts; ids another
   * provider gave are renamed. Default `true` for the provider `mistral` and for a `mistral.ai`
   * host. Set it for a gateway to Mistral or a self-hosted server that checks ids the same way.
   */
  strictCallIds?: boolean;
  /** Bounded retry settings for transient overload and pre-output stream failures. Default: no retries (2 on the Mistral preset). */
  retryPolicy?: LiveRetryPolicy;
}

type StopReason = Extract<LiveStreamEvent, { type: 'stop' }>['reason'];

const MAX_THINKING_BLOCKS = 256;
const DONE_PLACEHOLDER = '(done)';
const BINARY_REASONING_MODEL = /^(?:mistral-small-(?:2603|4)(?:-|$)|mistral-medium-3-5(?:-|$)|mistral-(?:small|medium)-latest$)/iu;

const FINISH_REASONS: Readonly<Record<string, StopReason>> = Object.freeze(Object.assign(Object.create(null) as Record<string, StopReason>, {
  stop: 'end',
  tool_calls: 'tool-use',
  function_call: 'tool-use',
  length: 'max-tokens',
  content_filter: 'refusal',
  model_length: 'context-full',
}));
const EFFORTS: Readonly<Record<LiveEffort, string>> = { low: 'low', medium: 'medium', high: 'high', xhigh: 'high', max: 'high' };

function lightEffortValue(model: string): string {
  return BINARY_REASONING_MODEL.test(model) ? 'none' : 'low';
}

function effortValue(model: string, effort: LiveEffort | 'none'): string {
  if (effort === 'none') return 'none';
  if (BINARY_REASONING_MODEL.test(model)) return effort === 'low' || effort === 'medium' ? 'none' : 'high';
  return EFFORTS[effort];
}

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

/** Provider block for streamed Chat Completions `reasoning_content` (DeepSeek, Kimi and other thinking models). */
const REASONING_CONTENT = 'reasoning-content';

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
 * Validate a stored `thinking` provider block before replaying it in an assistant `content` array.
 * Only `type: 'thinking'` blocks carrying text sub-items (and optional `closed`/`signature`
 * metadata) are accepted, preventing history smuggling of images, documents, audio or tool blocks.
 */
function replayedThinking(block: JsonValue): JsonObject | undefined {
  if (!isObject(block) || block['type'] !== 'thinking' || !Array.isArray(block['thinking'])) return undefined;
  const cleanItems: JsonObject[] = [];
  for (const item of block['thinking']) {
    if (!isObject(item) || Object.keys(item).length !== 2 || item['type'] !== 'text' || typeof item['text'] !== 'string') return undefined;
    cleanItems.push({ type: 'text', text: item['text'] });
  }
  const clean: JsonObject = { type: 'thinking', thinking: cleanItems };
  for (const [key, value] of Object.entries(block)) {
    if (key === 'type' || key === 'thinking') continue;
    if (key === 'closed' && typeof value === 'boolean') clean['closed'] = value;
    else if (key === 'signature' && typeof value === 'string') clean['signature'] = value;
    else return undefined;
  }
  return clean;
}

/**
 * Validate a stored `reasoning-content` provider block before replaying it as the top-level
 * `reasoning_content` string on an assistant message (required by DeepSeek and Kimi thinking
 * models on multi-turn tool calls). Only `{ type: 'reasoning-content', text: string }` is accepted.
 */
function replayedReasoningContent(block: JsonValue): string | undefined {
  if (!isObject(block) || Object.keys(block).length !== 2) return undefined;
  if (block['type'] !== REASONING_CONTENT || typeof block['text'] !== 'string') return undefined;
  return block['text'];
}

/**
 * Neutral history to Chat Completions messages: text parts join into one `content` string (or an
 * ordered content array when the assistant message carries validated `thinking` blocks from this
 * provider), tool calls become `assistant.tool_calls` (unparseable input sent as `{}`), each tool
 * result its own `role: 'tool'` message, and opaque `provider` parts are dropped except what the
 * endpoint named `provider` attached to its own calls or streamed as `thinking` or
 * `reasoning_content`. Ids it would refuse are renamed.
 */
export function toOpenAiMessages(system: string, messages: readonly LiveMessage[], options: { provider?: string; strictCallIds?: boolean } = {}): JsonObject[] {
  const out: JsonObject[] = system ? [{ role: 'system', content: system }] : [];
  const ids = new SentCallIds(options.strictCallIds ? STRICT_CALL_IDS : CALL_IDS);
  for (const message of messages) {
    const extras = callExtras(message, options.provider);
    const calls: JsonObject[] = [];
    const results: JsonObject[] = [];
    const contentBlocks: JsonObject[] = [];
    let text = '';
    let pendingText = '';
    let hasThinking = false;
    let reasoningContent = '';
    for (const part of message.parts) {
      if (part.type === 'text') {
        text += part.text;
        pendingText += part.text;
      } else if (part.type === 'tool-call') {
        const args = isObject(part.input) ? JSON.stringify(part.input) : '{}';
        const extra = extras.get(part.id);
        calls.push({ id: ids.call(part.id), type: 'function', function: { name: part.name, arguments: args }, ...(extra ? { extra_content: extra } : {}) });
      } else if (part.type === 'tool-result') {
        results.push({
          role: 'tool',
          tool_call_id: ids.result(part.id),
          ...(options.strictCallIds && part.name ? { name: part.name } : {}),
          content: toolContent(part.output, part.isError),
        });
      } else if (part.type === 'provider' && message.role === 'assistant' && options.provider !== undefined && part.provider === options.provider) {
        const thinking = replayedThinking(part.block);
        if (thinking) {
          if (pendingText) {
            contentBlocks.push({ type: 'text', text: pendingText });
            pendingText = '';
          }
          hasThinking = true;
          contentBlocks.push(thinking);
        } else {
          const reasoning = replayedReasoningContent(part.block);
          if (reasoning !== undefined) reasoningContent += reasoning;
        }
      }
    }
    out.push(...results);
    if (message.role === 'assistant') {
      let content: string | JsonObject[] | undefined;
      if (hasThinking) {
        if (pendingText) contentBlocks.push({ type: 'text', text: pendingText });
        content = options.strictCallIds && !calls.length && !text.trim()
          ? [...contentBlocks.filter(item => item['type'] !== 'text'), { type: 'text', text: DONE_PLACEHOLDER }]
          : contentBlocks;
      } else if (text || calls.length || reasoningContent) {
        const resolved = options.strictCallIds && !calls.length && !text.trim() ? DONE_PLACEHOLDER : text;
        if (resolved) content = resolved;
      } else if (options.strictCallIds) {
        content = DONE_PLACEHOLDER;
      }
      if (content !== undefined || calls.length || reasoningContent) {
        out.push({
          role: 'assistant',
          ...(content !== undefined ? { content } : {}),
          ...(reasoningContent ? { reasoning_content: reasoningContent } : {}),
          ...(calls.length ? { tool_calls: calls } : {}),
        });
      }
    } else if (message.role === 'user' && text) {
      out.push({ role: 'user', content: text });
    }
  }
  return out;
}

function requestBody(req: LiveModelRequest, opts: OpenAiCompatibleOptions, lightRetry = false): JsonObject {
  const body: JsonObject = { model: req.model, stream: true, messages: toOpenAiMessages(req.system, req.messages, opts) };
  body[opts.maxTokensParam ?? 'max_tokens'] = req.maxTokens;
  if (req.tools.length) {
    body['tools'] = [...req.tools]
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      .map(tool => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.inputSchema as unknown as JsonValue } }));
  }
  if (opts.includeUsage) body['stream_options'] = { include_usage: true };
  const chosen = req.effort ?? opts.defaultReasoningEffort;
  if (opts.effortParam && chosen) {
    const initial = effortValue(req.model, chosen);
    body[opts.effortParam] = lightRetry && initial !== 'none' ? lightEffortValue(req.model) : initial;
  }
  if (opts.promptCacheKey && req.promptCacheKey) body['prompt_cache_key'] = req.promptCacheKey;
  return body;
}

/** Usage parsed defensively: a missing or malformed count reads 0 and marks the total estimated. */
function toUsage(raw: JsonObject | undefined): Partial<LiveUsage> {
  if (!raw) return { input: 0, output: 0, estimated: true };
  const prompt = count(raw['prompt_tokens']);
  const output = count(raw['completion_tokens']);
  const details = isObject(raw['prompt_tokens_details']) ? raw['prompt_tokens_details'] : undefined;
  const cached = count(details?.['cached_tokens']) ?? count(raw['prompt_cache_hit_tokens']) ?? count(raw['cached_tokens']);
  const cacheWrite = count(details?.['cache_write_tokens']);
  // `prompt_tokens` includes cached reads and writes; the neutral `input` counts only uncached ones.
  const usage: Partial<LiveUsage> = {
    input: Math.max(0, (prompt ?? 0) - (cached ?? 0) - (cacheWrite ?? 0)),
    output: output ?? 0,
  };
  if (cached) usage.cacheRead = cached;
  if (cacheWrite) usage.cacheWrite = cacheWrite;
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
 * last. A reused `index` that brings a different `id` starts a new call, and so does a named fragment
 * with a new `index`, even when its `id` repeats.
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
    const byIndex = typeof fragment['index'] === 'number' ? `i:${fragment['index']}` : undefined;
    const byId = id ? `id:${id}` : undefined;
    const key = byIndex ?? byId;
    let call = key === undefined ? (name ? undefined : this.calls.at(-1)) : this.keys.get(key);
    if (call && id && call.id && call.id !== id) call = undefined;
    if (!call && byId && !name) call = this.keys.get(byId);
    if (!call) {
      if (this.calls.length >= MAX_TOOL_CALLS) throw streamFailure();
      call = { id: id ?? '', name: '', args: '' };
      this.calls.push(call);
    }
    if (byIndex) this.keys.set(byIndex, call);
    if (byId) this.keys.set(byId, call);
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

function streamError(error: JsonValue): LiveProviderError {
  const fields = isObject(error) ? [error['type'], error['code'], error['status']].map(String).join(' ') : '';
  return new LiveProviderError(/rate|429|exhausted|overload/iu.test(fields) ? 'provider-rate-limit' : 'provider-unavailable');
}

async function* readEvents(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  newId: (own?: string) => string,
  context: StreamReadContext,
): AsyncGenerator<LiveStreamEvent, void, undefined> {
  const calls = new CallAccumulator(newId);
  const changed = usageChanges();
  let counted = false;
  let finish: string | undefined;
  let done = false;
  let openThinking: JsonObject | undefined;
  let openReasoning: string | undefined;
  let thinkingBlocks = 0;
  let thinkingChars = 0;
  let emittedContent = false;

  const flushThinking = (): LiveStreamEvent | undefined => {
    if (!openThinking) return undefined;
    const block = openThinking;
    openThinking = undefined;
    return { type: 'provider-block', block };
  };

  const flushPending = (): LiveStreamEvent[] => {
    const out: LiveStreamEvent[] = [];
    const thinking = flushThinking();
    if (thinking) out.push(thinking);
    if (openReasoning !== undefined) {
      const text = openReasoning;
      openReasoning = undefined;
      out.push({ type: 'provider-block', block: { type: REASONING_CONTENT, text } });
    }
    return out;
  };

  const pushReasoningContent = (value: JsonValue | undefined): LiveStreamEvent[] => {
    if (typeof value !== 'string' || !value) return [];
    thinkingChars += value.length;
    if (thinkingChars > MAX_ARGUMENT_CHARS) throw streamFailure();
    if (openReasoning === undefined) {
      if (++thinkingBlocks > MAX_THINKING_BLOCKS) throw streamFailure();
      openReasoning = '';
    }
    openReasoning += value;
    if (context.emitReasoning) {
      emittedContent = true;
      return [{ type: 'reasoning-delta', text: value }];
    }
    return [];
  };

  const pushThinking = (item: JsonObject): LiveStreamEvent[] => {
    const out: LiveStreamEvent[] = [];
    if (openThinking?.['closed'] === true) out.push(flushThinking()!);
    if (!openThinking) {
      if (++thinkingBlocks > MAX_THINKING_BLOCKS) throw streamFailure();
      openThinking = { type: 'thinking', thinking: [] };
    }
    const parts = openThinking['thinking'] as JsonObject[];
    if (Array.isArray(item['thinking'])) {
      for (const piece of item['thinking']) {
        if (!isObject(piece) || piece['type'] !== 'text' || typeof piece['text'] !== 'string') continue;
        const text = piece['text'];
        thinkingChars += text.length;
        if (thinkingChars > MAX_ARGUMENT_CHARS) throw streamFailure();
        if (text && context.emitReasoning) {
          emittedContent = true;
          out.push({ type: 'reasoning-delta', text });
        }
        const last = parts[0];
        if (last) last['text'] = `${last['text'] as string}${text}`;
        else parts.push({ type: 'text', text });
      }
    }
    if (typeof item['closed'] === 'boolean') openThinking['closed'] = item['closed'];
    if (typeof item['signature'] === 'string') {
      thinkingChars += item['signature'].length;
      if (thinkingChars > MAX_ARGUMENT_CHARS) throw streamFailure();
      openThinking['signature'] = item['signature'];
    }
    return out;
  };

  for await (const sse of parseSse(body, { signal })) {
    if (sse.data.trim() === '[DONE]') {
      done = true;
      break;
    }
    const data = streamObject(sse.data);
    if (data['error'] !== undefined && data['error'] !== null) throw streamError(data['error']);
    if (data['object'] === 'error') throw streamError(data);
    if (isObject(data['usage'])) {
      counted = true;
      yield* changed(toUsage(data['usage']));
    }
    const choice = Array.isArray(data['choices']) ? data['choices'][0] : undefined;
    if (!isObject(choice)) continue;
    const delta = isObject(choice['delta']) ? choice['delta'] : {};
    yield* pushReasoningContent(delta['reasoning_content']);
    const content = delta['content'];
    if (typeof content === 'string') {
      if (content) {
        yield* flushPending();
        emittedContent = true;
        yield { type: 'text-delta', text: content };
      }
    } else if (Array.isArray(content)) {
      for (const item of content) {
        if (!isObject(item)) continue;
        if (item['type'] === 'text' && typeof item['text'] === 'string' && item['text']) {
          yield* flushPending();
          emittedContent = true;
          yield { type: 'text-delta', text: item['text'] };
        } else if (item['type'] === 'thinking') {
          yield* pushThinking(item);
        }
      }
    }
    if (Array.isArray(delta['tool_calls'])) for (const fragment of delta['tool_calls']) calls.add(fragment);
    if (typeof choice['finish_reason'] === 'string' && choice['finish_reason']) {
      if (choice['finish_reason'] === 'error') throw new LiveProviderError('provider-unavailable');
      finish = choice['finish_reason'];
    }
  }
  // Without [DONE], only a clean end after a finish reason is complete.
  if (!done && (finish === undefined || signal.aborted)) throw endedEarly(signal);
  const callEvents = calls.events();
  const hasCalls = callEvents.some(event => event.type === 'tool-call');
  const rawReason = finish !== undefined && Object.hasOwn(FINISH_REASONS, finish) ? FINISH_REASONS[finish]! : 'other';
  // Some endpoints report `stop` for a reply that carries calls.
  const reason: StopReason = hasCalls && rawReason === 'end' ? 'tool-use' : rawReason;
  if (!emittedContent && context.canRetry) {
    if (reason === 'max-tokens' && context.canDowngrade) throw new RetryStreamSignal(true, true);
    if (reason === 'tool-use' && !hasCalls) throw new RetryStreamSignal(false, false);
  }
  yield* flushPending();
  yield* callEvents;
  if (!counted) yield* changed(toUsage(undefined));
  yield { type: 'stop', reason };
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
  const effortParam = opts.effortParam === undefined && opts.defaultReasoningEffort !== undefined ? 'reasoning_effort' : opts.effortParam;
  const options: OpenAiCompatibleOptions = { ...opts, effortParam: effortParam ?? null, strictCallIds: opts.strictCallIds ?? mistral };
  const retry = clampRetryPolicy(opts.retryPolicy);
  const canDowngrade = (req: LiveModelRequest): boolean => {
    const chosen = req.effort ?? options.defaultReasoningEffort;
    return Boolean(options.effortParam) && retry.downgradeEffortOnRetry && chosen !== undefined && effortValue(req.model, chosen) !== 'none';
  };
  const headers = (): Record<string, string> => ({
    ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}),
    'content-type': 'application/json',
  });

  return {
    provider: opts.provider,
    async listModels(signal) {
      return listProviderModels(send, `${base}/models`, headers(), signal, modelInfo);
    },
    stream: providerStream(
      send,
      (req, lightRetry) => ({
        url: `${base}/chat/completions`, headers: headers(), body: requestBody(req, options, lightRetry),
      }),
      readEvents,
      undefined,
      retry,
      canDowngrade,
    ),
  };
}
