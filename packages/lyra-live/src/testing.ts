/**
 * Test doubles for apps that embed lyra-live: recorded-shape provider SSE bodies, a routing fake
 * `fetch` and an NDJSON body for server-transport tests. Pure and network-free; no keys involved.
 *
 * Playwright, with no dependency on it from this package:
 *
 *     await page.route('**\/v1/chat/completions', route => route.fulfill({
 *       status: 200,
 *       headers: { 'content-type': 'text/event-stream' },
 *       body: openAiTextStream('Hello'),
 *     }));
 */
import type { LiveWireEvent } from './types.js';

const encoder = new TextEncoder();

type Frame = readonly [event: string | undefined, data: unknown];

function sse(frames: Frame[]): string {
  return frames.map(([event, data]) => `${event ? `event: ${event}\n` : ''}data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`).join('');
}

function openAi(delta: unknown, finish: string | null = null): Frame {
  return [undefined, { id: 'chatcmpl-1', object: 'chat.completion.chunk', created: 1, model: 'model-a', choices: [{ index: 0, delta, finish_reason: finish }], usage: null }];
}

const OPENAI_USAGE: Frame = [undefined, { id: 'chatcmpl-1', object: 'chat.completion.chunk', created: 1, model: 'model-a', choices: [], usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 } }];

/** An OpenAI-compatible chat-completions stream that says `text` and ends. */
export function openAiTextStream(text: string): string {
  return sse([openAi({ role: 'assistant', content: '' }), openAi({ content: text }), openAi({}, 'stop'), OPENAI_USAGE, [undefined, '[DONE]']]);
}

/** An OpenAI-compatible stream that calls tool `name` with `args` (arguments arrive split in two). */
export function openAiToolStream(name: string, args: unknown): string {
  const json = JSON.stringify(args);
  const cut = Math.ceil(json.length / 2);
  const call = (fn: object, id?: object) => openAi({ tool_calls: [{ index: 0, ...id, function: fn }] });
  return sse([
    call({ name, arguments: json.slice(0, cut) }, { id: 'call_1', type: 'function' }),
    call({ arguments: json.slice(cut) }),
    openAi({}, 'tool_calls'),
    OPENAI_USAGE,
    [undefined, '[DONE]'],
  ]);
}

function responses(added: object, delta: Frame, item: object): string {
  const usage = { input_tokens: 5, output_tokens: 7, total_tokens: 12 };
  return sse([
    ['response.output_item.added', { type: 'response.output_item.added', output_index: 0, item: added }],
    delta,
    ['response.output_item.done', { type: 'response.output_item.done', output_index: 0, item }],
    ['response.completed', { type: 'response.completed', response: { status: 'completed', output: [item], usage } }],
  ]);
}

/** An OpenAI Responses stream that says `text` and ends. */
export function openAiResponsesTextStream(text: string): string {
  const message = { type: 'message', id: 'msg_1', role: 'assistant', phase: 'final_answer' };
  const type = 'response.output_text.delta';
  return responses({ ...message, status: 'in_progress', content: [] }, [type, { type, output_index: 0, content_index: 0, delta: text }],
    { ...message, status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] });
}

/** An OpenAI Responses stream that calls `name` with `args`. */
export function openAiResponsesToolStream(name: string, args: unknown): string {
  const call = { type: 'function_call', id: 'fc_1', call_id: 'call_1', name };
  const type = 'response.function_call_arguments.delta';
  const delta = JSON.stringify(args);
  return responses({ ...call, status: 'in_progress', arguments: '' }, [type, { type, output_index: 0, delta }],
    { ...call, status: 'completed', arguments: delta });
}

function anthropic(block: object, delta: object, stop: string): string {
  const start = { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'model-a', content: [], stop_reason: null, usage: { input_tokens: 12, output_tokens: 1 } } };
  return sse([
    ['message_start', start],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: block }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 9 } }],
    ['message_stop', { type: 'message_stop' }],
  ]);
}

/** An Anthropic Messages stream that says `text` and ends. */
export function anthropicTextStream(text: string): string {
  return anthropic({ type: 'text', text: '' }, { type: 'text_delta', text }, 'end_turn');
}

/** An Anthropic Messages stream that calls tool `name` with `input`. */
export function anthropicToolStream(name: string, input: unknown): string {
  return anthropic({ type: 'tool_use', id: 'toolu_1', name, input: {} }, { type: 'input_json_delta', partial_json: JSON.stringify(input) }, 'tool_use');
}

function gemini(parts: unknown[]): string {
  const usageMetadata = { promptTokenCount: 12, candidatesTokenCount: 5, totalTokenCount: 17 };
  return sse([[undefined, { candidates: [{ content: { parts, role: 'model' }, finishReason: 'STOP', index: 0 }], usageMetadata, modelVersion: 'model-a' }]]);
}

/** A native Gemini `streamGenerateContent?alt=sse` stream that says `text` and ends. */
export function geminiTextStream(text: string): string {
  return gemini([{ text }]);
}

/** A native Gemini stream that calls function `name` with `args`. */
export function geminiToolStream(name: string, args: unknown): string {
  return gemini([{ functionCall: { name, args } }]);
}

/** A `lyra-live/1` NDJSON chat body: one wire event per line, as a server writes it. */
export function ndjsonBody(events: readonly LiveWireEvent[]): string {
  return events.map(event => `${JSON.stringify(event)}\n`).join('');
}

/** `body` as an SSE `Response` served in 37-byte chunks, so events split across reads. */
export function sseResponse(body: string, status = 200): Response {
  const bytes = encoder.encode(body);
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) controller.close();
      else {
        controller.enqueue(bytes.slice(offset, offset + 37));
        offset += 37;
      }
    },
  });
  return new Response(stream, { status, headers: { 'content-type': 'text/event-stream' } });
}

/** One request seen by `fakeProviderFetch`. */
export interface RecordedRequest {
  url: string;
  init: RequestInit;
}

/** A body per URL prefix: an SSE string, or a function of the request returning one. */
export type ProviderRoutes = Readonly<Record<string, string | ((request: RecordedRequest) => string)>>;

/**
 * A `fetch` that answers each request with the SSE body of the longest matching URL prefix (404 when
 * none matches) and appends it to `requests`. Pass it as a connector's `fetch` option.
 */
export function fakeProviderFetch(routes: ProviderRoutes, requests: RecordedRequest[] = []): typeof fetch & { requests: RecordedRequest[] } {
  const prefixes = Object.keys(routes).sort((a, b) => b.length - a.length);
  const fake = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = { url: String(url), init: init ?? {} };
    requests.push(request);
    const prefix = prefixes.find(candidate => request.url.startsWith(candidate));
    const route = prefix === undefined ? undefined : routes[prefix];
    return route === undefined ? new Response('', { status: 404 }) : sseResponse(typeof route === 'function' ? route(request) : route);
  };
  return Object.assign(fake as typeof fetch, { requests });
}
