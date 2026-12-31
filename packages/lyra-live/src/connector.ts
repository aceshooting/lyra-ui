/**
 * The connector contract: the only provider-specific code in lyra-live. A connector turns one
 * provider-neutral model request into a stream of neutral events, and optionally lists the models
 * the key can use. The agent loop, the server handler and the transports depend on this contract
 * alone, so every provider (Anthropic, OpenAI-compatible, native ones) is interchangeable.
 */
import type { JsonObjectSchema, JsonSchema } from './tools.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveMessage, LiveReasoning, LiveUsage } from './types.js';

/** A tool as the model sees it: no `run`, only what is sent to the provider. */
export interface LiveToolSpec {
  name: string;
  description: string;
  inputSchema: JsonSchema | JsonObjectSchema;
}

/**
 * One selectable model. `efforts` lists the reasoning efforts the provider reports for it, when known;
 * `tags` are short lowercase codes (for example `'fast'`, `'recommended'`, `'vision'`) the element
 * localizes next to the model name.
 */
export interface LiveModelInfo {
  id: string;
  label: string;
  efforts?: LiveEffort[];
  tags?: string[];
}

/** One model call: the whole neutral conversation so far plus the frozen system prompt and tools. */
export interface LiveModelRequest {
  model: string;
  system: string;
  messages: LiveMessage[];
  tools: LiveToolSpec[];
  maxTokens: number;
  effort?: LiveEffort;
  /** Reasoning to stream as `reasoning-delta`. A connector whose provider has nothing like it ignores this. */
  reasoning?: Exclude<LiveReasoning, 'off'>;
  /** `false` leaves the connector's provider-run server tools (web search, fetch) out of this call. */
  serverTools?: boolean;
  /** Stable cache routing key (for example the conversation id) for providers that accept `prompt_cache_key`. */
  promptCacheKey?: string;
}

/**
 * Bounded retry settings for transient provider overload and pre-output stream failures.
 * Retries happen only before any visible event (`text-delta`, shown `reasoning-delta`, `tool-call`
 * or non-thinking `provider-block`) has been yielded; completed thinking blocks are buffered until
 * the first visible event or clean stream finish. Once output starts, a stream never retries.
 */
export interface LiveRetryPolicy {
  /** Additional attempts after the initial request (default 0; 2 on the Mistral preset; hard cap 4). */
  maxRetries?: number;
  /** Base backoff in milliseconds before doubling (default 2000; clamped 10 to 5000). */
  baseDelayMs?: number;
  /** Upper bound in milliseconds on any single wait, including `Retry-After` headers (default 10000; hard cap 30000). */
  maxDelayMs?: number;
  /**
   * On the final retry, or after a pre-output `max-tokens` cut, lower `reasoning_effort` to light
   * reasoning (`'none'` on binary-reasoning models, `'low'` otherwise) when the connector sends
   * `reasoning_effort`. Default `false` (`true` on the Mistral preset).
   */
  downgradeEffortOnRetry?: boolean;
}

/**
 * What a connector yields while a model call streams, in arrival order.
 *
 * - `text-delta`: visible reply text.
 * - `reasoning-delta`: reasoning text for the reader, in pieces. The loop drops it unless the turn asked for it.
 * - `tool-call`: one complete call; `input` is the raw string when the model's JSON did not parse.
 * - `provider-block`: an opaque provider block (reasoning, server-tool call or result) to store as a
 *   `provider` part and replay unchanged to the same provider.
 * - `usage`: the call's token counts so far. A later event replaces it, and the last one before `stop`
 *   is final; report the prompt's as soon as it is known, so a stopped call is still counted.
 * - `stop`: the last event of a complete call; a `refusal` may name the provider's policy `category`
 *   (a short code, never the provider's explanation text).
 */
export type LiveStreamEvent =
  | { type: 'text-delta'; text: string }
  | { type: 'reasoning-delta'; text: string }
  | { type: 'tool-call'; id: string; name: string; input: JsonValue | string /* raw if unparseable */ }
  | { type: 'provider-block'; block: JsonValue }
  | { type: 'usage'; usage: Partial<LiveUsage> }
  | { type: 'stop'; reason: 'end' | 'tool-use' | 'max-tokens' | 'pause' | 'refusal' | 'context-full' | 'other'; category?: string };

/**
 * A provider connector. `stream` throws only `LiveProviderError`; a stream that ends without its
 * `stop` event failed (`provider-stream`) and its partial events must be discarded.
 */
export interface LiveConnector {
  readonly provider: string;
  listModels?(signal: AbortSignal): Promise<LiveModelInfo[]>;
  stream(req: LiveModelRequest, signal: AbortSignal): AsyncIterable<LiveStreamEvent>;
}

/**
 * A provider failure reduced to a stable code and, for HTTP failures, the status. The message never
 * carries the provider's response body, request content or credentials.
 */
export class LiveProviderError extends Error {
  constructor(
    readonly code: LiveErrorCode,
    readonly status?: number,
  ) {
    super(status === undefined ? `provider request failed (${code})` : `provider request failed (${code}, ${status})`);
    this.name = 'LiveProviderError';
  }
}
