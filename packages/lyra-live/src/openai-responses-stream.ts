/** Streaming Responses output, including the complete items repeated at the end of a response. */
import { LiveProviderError, type LiveStreamEvent } from './connector.js';
import { messagePhase, reasoningItem } from './openai-responses-items.js';
import {
  count, endedEarly, isObject, MAX_ARGUMENT_CHARS, MAX_TOOL_CALLS, parseArguments,
  streamFailure, streamObject, usageChanges, type JsonObject,
} from './provider-http.js';
import { parseSse } from './sse.js';
import type { JsonValue, LiveUsage } from './types.js';
import { utf8Bytes } from './utf8.js';

type StopReason = Extract<LiveStreamEvent, { type: 'stop' }>['reason'];

function usage(value: JsonValue | undefined): Partial<LiveUsage> {
  const reported = isObject(value) ? value : {};
  const details = reported['input_tokens_details'];
  const read = isObject(details) ? count(details['cached_tokens']) : undefined;
  const write = isObject(details) ? count(details['cache_write_tokens']) : undefined;
  const total = count(reported['input_tokens']);
  const output = count(reported['output_tokens']);
  const result: Partial<LiveUsage> = { input: Math.max(0, (total ?? 0) - (read ?? 0) - (write ?? 0)), output: output ?? 0 };
  if (read) result.cacheRead = read;
  if (write) result.cacheWrite = write;
  if (total === undefined || output === undefined) result.estimated = true;
  return result;
}

function failure(code: JsonValue | undefined): LiveProviderError {
  switch (code) {
    case 'rate_limit_exceeded':
    case 'insufficient_quota': return new LiveProviderError('provider-rate-limit');
    case 'server_error':
    case 'server_overloaded': return new LiveProviderError('provider-unavailable');
    case 'invalid_api_key':
    case 'authentication_error': return new LiveProviderError('provider-auth');
    case 'invalid_request_error': return new LiveProviderError('provider-rejected');
    case 'context_length_exceeded': return new LiveProviderError('context-full');
    default: return streamFailure();
  }
}

function string(value: JsonValue | undefined): string {
  if (typeof value !== 'string') throw streamFailure();
  return value;
}

function index(value: JsonValue | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw streamFailure();
  return value;
}

interface Output {
  index: number;
  type: string;
  itemId?: string;
  finished: boolean;
  replayable?: boolean;
  call?: { id?: string; name?: string; args?: string; bytes: number };
  phase: boolean;
  text: Map<number, string>;
}

const MAX_RESPONSE_BYTES = 4_194_304;

/**
 * Each item may arrive as deltas, an output_item.done, and again in the final output array.
 * A complete text part may extend the streamed prefix. Argument fragments can never turn
 * into a runnable call until the provider supplies a complete function_call item.
 */
class ResponseOutput {
  private readonly items = new Map<number, Output>();
  private readonly itemIds = new Map<string, number>();
  private readonly callIds = new Set<string>();
  private next = 0;
  private bytes = 0;
  private argumentBytes = 0;
  private parts = 0;
  private pending = 0;
  private calls = 0;
  private visible = false;
  private refused = false;

  constructor(private readonly newId: (own?: string) => string) {}

  /** Without an index a gateway must identify an item or leave just one possible open slot. */
  private at(value: JsonValue | undefined, type: string, id: JsonValue | undefined): Output {
    const itemId = id == null ? '' : string(id);
    if (utf8Bytes(itemId) > 256 || utf8Bytes(type) > 256) throw streamFailure();
    const known = itemId ? this.itemIds.get(itemId) : undefined;
    let key = value === undefined ? known : index(value, 0);
    if (key === undefined) {
      for (const slot of this.items.values()) {
        if (slot.finished || slot.type !== type || (itemId && slot.itemId)) continue;
        if (key !== undefined) throw streamFailure();
        key = slot.index;
      }
      key ??= this.next;
    }
    if (key >= 1024 || (known !== undefined && key !== known)) throw streamFailure();
    let output = this.items.get(key);
    if (!output) {
      output = { index: key, type, finished: false, phase: false, text: new Map() };
      if (type === 'function_call') {
        if (++this.pending + this.calls > MAX_TOOL_CALLS) throw streamFailure();
        output.call = { bytes: 0 };
      }
      this.items.set(key, output);
      this.next = Math.max(this.next, key + 1);
    }
    if (output.type !== type) throw streamFailure();
    if (itemId) {
      if (output.itemId && output.itemId !== itemId) throw streamFailure();
      output.itemId = itemId;
      this.itemIds.set(itemId, key);
    }
    return output;
  }

  private phase(output: Output, item: JsonObject): LiveStreamEvent[] {
    const phase = messagePhase(item['phase']);
    if (!phase || output.phase) return [];
    output.phase = true;
    return [{ type: 'provider-block', block: { type: 'message-phase', phase, ...(output.text.size ? { position: 'after' } : {}) } }];
  }

  private text(output: Output, part: number, value: JsonValue | undefined, delta: boolean): LiveStreamEvent[] {
    const raw = string(value);
    const previous = output.text.get(part) ?? '';
    if (!delta && !raw.startsWith(previous)) throw streamFailure();
    const text = delta ? raw : raw.slice(previous.length);
    if (!text) return [];
    if (!previous && ++this.parts > 4096) throw streamFailure();
    this.charge(utf8Bytes(text));
    output.text.set(part, previous + text);
    output.replayable = true;
    if (text.trim()) this.visible = true;
    return [{ type: 'text-delta', text }];
  }

  private charge(bytes: number): void {
    this.bytes += bytes;
    if (this.bytes > MAX_RESPONSE_BYTES) throw streamFailure();
  }

  /** Charge the streamed argument fragments and only the extra bytes of their final snapshot. */
  private argumentsFor(call: NonNullable<Output['call']>, value: JsonValue | undefined, delta: boolean): void {
    const text = string(value);
    if (!delta) {
      if (call.args !== undefined && call.args !== text) throw streamFailure();
      call.args = text;
    }
    const bytes = Math.max(0, utf8Bytes(text) - (delta ? 0 : call.bytes));
    call.bytes += bytes;
    this.argumentBytes += bytes;
    if (this.argumentBytes > MAX_ARGUMENT_CHARS) throw streamFailure();
    this.charge(bytes);
  }

  private *item(at: JsonValue | undefined, item: JsonValue | undefined, done: boolean): Generator<LiveStreamEvent> {
    if (!isObject(item) || !item['type']) throw streamFailure();
    const type = string(item['type']);
    const output = this.at(at, type, item['id']);
    const call = output.call;
    if (call) {
      if (item['call_id'] != null) {
        const id = string(item['call_id']);
        if (!id || utf8Bytes(id) > 256 || (call.id ? call.id !== id : this.callIds.has(id))) throw streamFailure();
        call.id = id;
        this.callIds.add(id);
      }
      if (item['name'] != null) {
        const name = string(item['name']);
        if (!name || utf8Bytes(name) > 64 || (call.name && call.name !== name)) throw streamFailure();
        call.name = name;
      }
      if (!done) return;
      if (output.finished && !output.replayable) throw streamFailure();
      output.finished = true;
      if (item['status'] != null && item['status'] !== 'completed') {
        if (output.replayable) throw streamFailure();
        return;
      }
      if (!item['call_id'] || !item['name']) throw streamFailure();
      this.argumentsFor(call, item['arguments'], false);
      if (output.replayable) return;
      output.replayable = true;
      this.pending--;
      this.calls++;
      yield { type: 'tool-call', id: this.newId(call.id!), name: call.name!, input: parseArguments(call.args!) };
      return;
    }
    if (output.finished && (type !== 'reasoning' || output.replayable)) return;
    if (done) output.finished = true;
    if (type === 'message') {
      const late = output.text.size > 0;
      if (!late) yield* this.phase(output, item);
      if (done && Array.isArray(item['content'])) {
        for (const [part, content] of item['content'].entries()) {
          if (!isObject(content)) continue;
          if (content['type'] === 'output_text') yield* this.text(output, part, content['text'], false);
          if (content['type'] === 'refusal') this.refused = true;
        }
      }
      if (late) yield* this.phase(output, item);
    } else if (type === 'reasoning' && done) {
      const block = reasoningItem(item);
      if (block) {
        // A late envelope can precede text already emitted. Count only items that
        // contribute to the transcript, excluding searches and empty thoughts.
        let before = 0;
        let late = false;
        for (const slot of this.items.values()) {
          if (!slot.replayable) continue;
          if (slot.index < output.index) before++;
          else late = true;
        }
        if (late) block['output_index'] = before;
        output.replayable = true;
        yield { type: 'provider-block', block };
      }
    }
  }

  *accept(type: string, data: JsonObject): Generator<LiveStreamEvent> {
    const at = data['output_index'];
    switch (type) {
      case 'response.output_item.added':
      case 'response.output_item.done':
        yield* this.item(at, data['item'], type === 'response.output_item.done');
        break;
      case 'response.output_text.delta':
      case 'response.output_text.done': {
        const output = this.at(at, 'message', data['item_id']);
        const delta = type === 'response.output_text.delta';
        if (!output.finished) yield* this.text(output, index(data['content_index'], 0), data[delta ? 'delta' : 'text'], delta);
        break;
      }
      case 'response.refusal.delta':
      case 'response.refusal.done':
        this.refused = true;
        break;
      case 'response.reasoning_summary_text.delta':
        yield { type: 'reasoning-delta', text: string(data['delta']) };
        break;
      case 'response.function_call_arguments.delta':
      case 'response.function_call_arguments.done': {
        const output = this.at(at, 'function_call', data['item_id']);
        const delta = type === 'response.function_call_arguments.delta';
        if (delta || data['arguments'] !== undefined) this.argumentsFor(output.call!, data[delta ? 'delta' : 'arguments'], delta);
        break;
      }
    }
  }

  *finish(type: string, response: JsonObject): Generator<LiveStreamEvent, StopReason> {
    const { status, error, output } = response;
    if (type === 'response.failed') {
      const code = isObject(error) ? error['code'] : undefined;
      if (code === 'context_length_exceeded') return 'context-full';
      throw failure(code);
    }
    const items = Array.isArray(output) ? output : undefined;
    const incomplete = type === 'response.incomplete';
    if (incomplete) {
      const details = response['incomplete_details'];
      const reason = isObject(details) ? details['reason'] : undefined;
      const limited = reason === 'max_output_tokens';
      if (this.calls || this.pending || items?.some(item => isObject(item) && item['type'] === 'function_call')) {
        throw limited ? new LiveProviderError('too-long') : streamFailure();
      }
      if (reason === 'content_filter') return 'refusal';
      if (reason === 'context_length_exceeded') return 'context-full';
      if (!limited) return 'other';
    } else if ((status != null && status !== 'completed') || error != null || (output !== undefined && !items)) {
      throw streamFailure();
    }
    // A gateway can put the last text, or the whole cut reply, in the final snapshot.
    if (items) {
      for (const [i, item] of items.entries()) {
        if (!incomplete || (isObject(item) && item['type'] === 'message')) yield* this.item(i, item, true);
      }
    }
    if (incomplete) return 'max-tokens';
    if (this.pending) throw streamFailure();
    if (this.refused) return 'refusal';
    if (this.calls) return 'tool-use';
    if (!this.visible) throw streamFailure();
    return 'end';
  }
}

export async function* readResponses(
  body: ReadableStream<Uint8Array>, signal: AbortSignal, newId: (own?: string) => string,
): AsyncGenerator<LiveStreamEvent> {
  const output = new ResponseOutput(newId);
  const changed = usageChanges();
  let counted = false;
  for await (const event of parseSse(body, { signal, maxEventBytes: MAX_RESPONSE_BYTES })) {
    const data = streamObject(event.data);
    const type = string(data['type'] ?? event.event);
    if (!type || type === 'message') throw streamFailure();
    if (type === 'error') {
      const error = data['error'];
      throw failure(data['code'] ?? (isObject(error) ? error['code'] : undefined));
    }
    const response = data['response'];
    const completed = type === 'response.completed';
    const incomplete = type === 'response.incomplete';
    if (completed || incomplete || type === 'response.failed') {
      if (!isObject(response)) throw streamFailure();
      const reported = response['usage'];
      const hasUsage = isObject(reported);
      if (!completed && (hasUsage || (incomplete && !counted))) yield* changed(usage(reported));
      const reason = yield* output.finish(type, response);
      if (!counted || hasUsage) yield* changed(usage(reported));
      yield { type: 'stop', reason };
      return;
    }
    if (isObject(response) && isObject(response['usage'])) {
      counted = true;
      yield* changed(usage(response['usage']));
    }
    yield* output.accept(type, data);
  }
  throw endedEarly(signal);
}
