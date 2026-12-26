/**
 * Native Gemini API connector (`models/{model}:streamGenerateContent?alt=sse`) over plain `fetch`
 * and SSE. The key travels only in the `x-goog-api-key` header, never as a `?key=` query
 * parameter, so it stays out of URLs, logs and referrers.
 *
 * Thought signatures, which Gemini requires back on the function-call parts of the current turn,
 * are kept as opaque `provider` blocks and spliced back onto the matching parts on replay.
 */
import { newCallIds } from './call-ids.js';
import type { LiveConnector, LiveModelInfo, LiveModelRequest, LiveStreamEvent } from './connector.js';
import { LiveProviderError } from './connector.js';
import {
  MAX_TOOL_CALLS,
  count,
  endedEarly,
  guardedFetch,
  isObject,
  normalizeBaseUrl,
  readBoundedText,
  readModelsJson,
  streamFailure,
  type JsonObject,
} from './provider-http.js';
import { parseSse } from './sse.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveMessage, LiveUsage } from './types.js';

/** Options for `createGeminiConnector`. */
export interface GeminiConnectorOptions {
  /** The API key, sent only as the `x-goog-api-key` header to `baseUrl`. */
  apiKey: string;
  /** Defaults to `https://generativelanguage.googleapis.com/v1beta`. */
  baseUrl?: string;
  fetch?: typeof fetch;
}

type StopReason = Extract<LiveStreamEvent, { type: 'stop' }>['reason'];

const PROVIDER = 'gemini';
const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_ERROR_PEEK_BYTES = 16_384;
const MAX_MODEL_PAGES = 10;
const REFUSALS = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'IMAGE_SAFETY', 'LANGUAGE']);
/** Thinking levels every thinking model accepts; finer efforts round up to `high`. */
const THINKING_LEVELS: Readonly<Record<LiveEffort, string>> = { low: 'low', medium: 'high', high: 'high', xhigh: 'high', max: 'high' };

/**
 * Provider blocks this connector emits: `{ type: 'text-signature', thoughtSignature }` for reply
 * text, and this one for a function call: its thought signature and whether the id came from the
 * provider (only those are sent back).
 */
interface CallBlock {
  type: 'function-call';
  callId: string;
  thoughtSignature?: string;
  providerId?: true;
}

function stripModelPrefix(model: string): string {
  return model.startsWith('models/') ? model.slice('models/'.length) : model;
}

function responseBody(output: JsonValue | string, isError: boolean | undefined): JsonObject {
  return isError ? { error: output } : { output };
}

/** Collect this connector's blocks from one message: call blocks by id plus the text signature. */
function messageBlocks(message: LiveMessage): { calls: Map<string, CallBlock>; text: string | undefined } {
  const calls = new Map<string, CallBlock>();
  let text: string | undefined;
  for (const part of message.parts) {
    if (part.type !== 'provider' || part.provider !== PROVIDER || !isObject(part.block)) continue;
    const block = part.block;
    if (block['type'] === 'function-call' && typeof block['callId'] === 'string') calls.set(block['callId'], block as unknown as CallBlock);
    else if (block['type'] === 'text-signature' && typeof block['thoughtSignature'] === 'string') text = block['thoughtSignature'];
  }
  return { calls, text };
}

/**
 * Neutral history to Gemini `contents`: assistant turns become `model` turns with their
 * signatures restored, tool results become `functionResponse` parts leading the next `user` turn,
 * consecutive turns of one role merge, and other providers' blocks are dropped.
 */
export function toGeminiContents(messages: readonly LiveMessage[]): JsonObject[] {
  const out: { role: 'user' | 'model'; parts: JsonObject[] }[] = [];
  // Ids the provider issued, so responses echo them; synthesized ids are never sent.
  const sentIds = new Set<string>();
  for (const message of messages) {
    const role = message.role === 'assistant' ? 'model' : 'user';
    const { calls, text: textSignature } = role === 'model' ? messageBlocks(message) : { calls: new Map<string, CallBlock>(), text: undefined };
    const parts: JsonObject[] = [];
    const responses: JsonObject[] = [];
    for (const part of message.parts) {
      if (part.type === 'text' && part.text) parts.push({ text: part.text });
      else if (part.type === 'tool-call' && role === 'model') {
        const block = calls.get(part.id);
        const call: JsonObject = { name: part.name, args: isObject(part.input) ? part.input : {} };
        if (block?.providerId) {
          call['id'] = part.id;
          sentIds.add(part.id);
        }
        parts.push({ functionCall: call, ...(block?.thoughtSignature ? { thoughtSignature: block.thoughtSignature } : {}) });
      } else if (part.type === 'tool-result') {
        const response: JsonObject = { name: part.name, response: responseBody(part.output, part.isError) };
        responses.push({ functionResponse: sentIds.has(part.id) ? { id: part.id, ...response } : response });
      }
    }
    if (textSignature) {
      for (let i = parts.length - 1; i >= 0; i--) {
        const part = parts[i];
        if (part && typeof part['text'] === 'string') {
          part['thoughtSignature'] = textSignature;
          break;
        }
      }
    }
    const all = [...responses, ...parts];
    if (!all.length) continue;
    const previous = out.at(-1);
    if (previous?.role === role) {
      const merged = [...previous.parts, ...all];
      previous.parts = [...merged.filter(p => 'functionResponse' in p), ...merged.filter(p => !('functionResponse' in p))];
    } else out.push({ role, parts: all });
  }
  return out;
}

function requestBody(req: LiveModelRequest): JsonObject {
  const body: JsonObject = { contents: toGeminiContents(req.messages) };
  if (req.system) body['systemInstruction'] = { parts: [{ text: req.system }] };
  if (req.tools.length) {
    // `parametersJsonSchema` takes full JSON Schema (additionalProperties included); `parameters` does not.
    const declarations = [...req.tools]
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      .map(tool => ({ name: tool.name, description: tool.description, parametersJsonSchema: tool.inputSchema as unknown as JsonValue }));
    body['tools'] = [{ functionDeclarations: declarations }];
  }
  body['generationConfig'] = { maxOutputTokens: req.maxTokens, ...(req.effort ? { thinkingConfig: { thinkingLevel: THINKING_LEVELS[req.effort] } } : {}) };
  return body;
}

/** `usageMetadata` is cumulative: the last one holds the final numbers. Thinking bills as output. */
function toUsage(raw: JsonObject | undefined): Partial<LiveUsage> {
  if (!raw) return { input: 0, output: 0, estimated: true };
  const prompt = count(raw['promptTokenCount']);
  const cached = count(raw['cachedContentTokenCount']);
  const output = (count(raw['candidatesTokenCount']) ?? 0) + (count(raw['thoughtsTokenCount']) ?? 0);
  const usage: Partial<LiveUsage> = { input: Math.max(0, (prompt ?? 0) - (cached ?? 0)), output };
  if (cached) usage.cacheRead = cached;
  if (prompt === undefined) usage.estimated = true;
  return usage;
}

function finishReason(reason: string, calls: number): StopReason {
  if (reason === 'STOP') return calls ? 'tool-use' : 'end';
  if (reason === 'MAX_TOKENS') return 'max-tokens';
  return REFUSALS.has(reason) ? 'refusal' : 'other';
}

function streamError(error: JsonValue): LiveProviderError {
  const limited = isObject(error) && (error['code'] === 429 || error['status'] === 'RESOURCE_EXHAUSTED');
  return new LiveProviderError(limited ? 'provider-rate-limit' : 'provider-unavailable');
}

function sameUsage(a: Partial<LiveUsage> | undefined, b: Partial<LiveUsage>): boolean {
  return !!a && a.input === b.input && a.output === b.output && a.cacheRead === b.cacheRead && a.estimated === b.estimated;
}

async function* readEvents(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  newId: (own?: string) => string,
): AsyncGenerator<LiveStreamEvent, void, undefined> {
  let emittedUsage: Partial<LiveUsage> | undefined;
  let finish: string | undefined;
  let textSignature: string | undefined;
  let calls = 0;
  for await (const sse of parseSse(body, { signal })) {
    let data: unknown;
    try {
      data = JSON.parse(sse.data);
    } catch {
      throw streamFailure();
    }
    if (!isObject(data)) throw streamFailure();
    if (data['error'] !== undefined && data['error'] !== null) throw streamError(data['error']);
    const feedback = data['promptFeedback'];
    if (isObject(feedback) && typeof feedback['blockReason'] === 'string') finish = 'SAFETY';
    const candidate = Array.isArray(data['candidates']) ? data['candidates'][0] : undefined;
    if (isObject(candidate)) {
      const content = candidate['content'];
      const parts = isObject(content) && Array.isArray(content['parts']) ? content['parts'] : [];
      for (const part of parts) {
        if (!isObject(part)) continue;
        const signature = typeof part['thoughtSignature'] === 'string' && part['thoughtSignature'] ? part['thoughtSignature'] : undefined;
        const call = part['functionCall'];
        if (isObject(call)) {
          if (typeof call['name'] !== 'string' || !call['name'] || ++calls > MAX_TOOL_CALLS) throw streamFailure();
          const providerId = typeof call['id'] === 'string' && call['id'] ? call['id'] : undefined;
          const id = newId(providerId);
          const echoedProviderId = providerId !== undefined && id === providerId;
          if (signature || echoedProviderId) {
            const block: JsonObject = { type: 'function-call', callId: id };
            if (signature) block['thoughtSignature'] = signature;
            if (echoedProviderId) block['providerId'] = true;
            yield { type: 'provider-block', block };
          }
          yield { type: 'tool-call', id, name: call['name'], input: call['args'] === undefined ? {} : call['args'] };
        } else if (typeof part['text'] === 'string') {
          if (signature) textSignature = signature;
          // Thought summaries are the model's reasoning, never reply text.
          if (part['text'] && part['thought'] !== true) yield { type: 'text-delta', text: part['text'] };
        }
      }
      if (typeof candidate['finishReason'] === 'string' && candidate['finishReason']) finish = candidate['finishReason'];
    }
    if (isObject(data['usageMetadata'])) {
      const nextUsage = toUsage(data['usageMetadata']);
      if (!sameUsage(emittedUsage, nextUsage)) {
        emittedUsage = nextUsage;
        yield { type: 'usage', usage: nextUsage };
      }
    }
  }
  // Gemini ends the stream after the chunk carrying the finish reason; anything else was cut.
  if (finish === undefined || signal.aborted) throw endedEarly(signal);
  if (textSignature) yield { type: 'provider-block', block: { type: 'text-signature', thoughtSignature: textSignature } };
  if (!emittedUsage) yield { type: 'usage', usage: toUsage(undefined) };
  yield { type: 'stop', reason: finishReason(finish, calls) };
}

/** Gemini answers a bad key with 400; a bounded peek at the body tells it apart from a bad request. */
async function refineStatus(response: Response, code: LiveErrorCode): Promise<LiveErrorCode> {
  if (response.status !== 400) return code;
  const text = await readBoundedText(response, MAX_ERROR_PEEK_BYTES);
  const body: unknown = text === undefined ? undefined : JSON.parse(text);
  const error = isObject(body) ? body['error'] : undefined;
  if (!isObject(error)) return code;
  const details = Array.isArray(error['details']) ? error['details'] : [];
  const badKey = error['status'] === 'UNAUTHENTICATED' || details.some(detail => isObject(detail) && detail['reason'] === 'API_KEY_INVALID');
  return badKey ? 'provider-auth' : code;
}

function modelInfo(entry: unknown): LiveModelInfo | undefined {
  if (!isObject(entry) || typeof entry['name'] !== 'string' || !entry['name']) return undefined;
  const methods = entry['supportedGenerationMethods'];
  if (!Array.isArray(methods) || !methods.includes('generateContent')) return undefined;
  const id = stripModelPrefix(entry['name']);
  const info: LiveModelInfo = { id, label: typeof entry['displayName'] === 'string' && entry['displayName'] ? entry['displayName'] : id };
  if (entry['thinking'] === true) info.efforts = ['low', 'high'];
  return info;
}

/**
 * Create a native Gemini connector. Tools are sent as `functionDeclarations` with
 * `parametersJsonSchema`; `effort` becomes `thinkingConfig.thinkingLevel` (`low` stays `low`,
 * anything stronger is `high`). `listModels` follows the `models` endpoint's pages and keeps models
 * that support `generateContent`, with `low`/`high` efforts for thinking models. Every failure is a
 * `LiveProviderError` naming only a code and HTTP status; a 400 for an invalid key is
 * `provider-auth`.
 */
export function createGeminiConnector(opts: GeminiConnectorOptions): LiveConnector {
  if (typeof opts.apiKey !== 'string' || !opts.apiKey) throw new TypeError('createGeminiConnector needs an apiKey.');
  const base = normalizeBaseUrl(opts.baseUrl ?? DEFAULT_BASE_URL, 'createGeminiConnector');
  const send = opts.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const headers = (): Record<string, string> => ({ 'x-goog-api-key': opts.apiKey, 'content-type': 'application/json' });

  return {
    provider: PROVIDER,
    async listModels(signal) {
      const models: LiveModelInfo[] = [];
      let token: string | undefined;
      for (let page = 0; page < MAX_MODEL_PAGES; page++) {
        const query = `pageSize=1000${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
        const response = await guardedFetch(send, `${base}/models?${query}`, { method: 'GET', headers: headers() }, signal, refineStatus);
        const body = await readModelsJson(response, signal);
        const list = isObject(body) && Array.isArray(body['models']) ? body['models'] : [];
        models.push(...list.map(modelInfo).filter((info): info is LiveModelInfo => info !== undefined));
        token = isObject(body) && typeof body['nextPageToken'] === 'string' && body['nextPageToken'] ? body['nextPageToken'] : undefined;
        if (!token) break;
      }
      return models;
    },
    async *stream(req, signal) {
      const url = `${base}/models/${encodeURIComponent(stripModelPrefix(req.model))}:streamGenerateContent?alt=sse`;
      const init = { method: 'POST', headers: headers(), body: JSON.stringify(requestBody(req)) };
      const response = await guardedFetch(send, url, init, signal, refineStatus);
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
