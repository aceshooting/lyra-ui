/** The small set of Responses items that can cross a turn boundary. */
import { SentCallIds } from './call-ids.js';
import { isObject, type JsonObject } from './provider-http.js';
import type { LiveMessage } from './types.js';

/** Rebuild the replay envelope. Neither a provider nor saved history may supply arbitrary input items. */
export function reasoningItem(item: JsonObject): JsonObject | undefined {
  const { type, id, encrypted_content: encrypted, summary } = item;
  if (type !== 'reasoning' || typeof id !== 'string' || !id || typeof encrypted !== 'string' || !encrypted || !Array.isArray(summary)) return;
  const parts: JsonObject[] = [];
  for (const part of summary) {
    if (!isObject(part) || part['type'] !== 'summary_text' || typeof part['text'] !== 'string') return;
    parts.push({ type: 'summary_text', text: part['text'] });
  }
  return { type, id, summary: parts, encrypted_content: encrypted };
}

export function messagePhase(value: unknown): 'commentary' | 'final_answer' | undefined {
  return value === 'commentary' || value === 'final_answer' ? value : undefined;
}

/**
 * Project a neutral transcript to stateless Responses input. A phase describes the next assistant
 * message only. Calls and their results share the same translated id, even after a provider switch.
 */
export function toOpenAiResponsesInput(system: string, messages: readonly LiveMessage[], withBreakpoint = false): JsonObject[] {
  const input: JsonObject[] = [];
  if (system) {
    const prompt: JsonObject = { type: 'input_text', text: system };
    if (withBreakpoint) prompt['prompt_cache_breakpoint'] = { mode: 'explicit' };
    input.push({ role: 'developer', content: [prompt] });
  }
  const ids = new SentCallIds(/^[A-Za-z0-9_-]{1,64}$/u);
  for (const { role, parts } of messages) {
    const start = input.length;
    let text = '';
    let phase: ReturnType<typeof messagePhase>;
    const late = new Set<JsonObject>();
    const flush = () => {
      if (text) input.push({ role, content: text, ...(phase ? { phase } : {}) });
      text = '';
      phase = undefined;
    };
    for (const part of parts) {
      if (part.type === 'text' && role !== 'tool') {
        text += part.text;
      } else if (part.type === 'provider' && role === 'assistant' && part.provider === 'openai' && isObject(part.block)) {
        const block = part.block;
        if (block['type'] === 'message-phase') {
          const value = messagePhase(block['phase']);
          if (!value) continue;
          if (block['position'] === 'after') {
            phase = value;
            flush();
          } else {
            flush();
            phase = value;
          }
        } else {
          const item = reasoningItem(block);
          if (item) {
            // A late envelope carries its position among replayable items. Insert it
            // before pending text without consuming a phase that may still follow.
            const at = block['output_index'];
            if (at !== undefined) late.add(item);
            if (typeof at === 'number' && Number.isSafeInteger(at) && at >= 0 && at <= input.length - start) {
              input.splice(start + at, 0, item);
            } else {
              flush();
              input.push(item);
            }
          }
        }
      } else if (part.type === 'tool-call' && role === 'assistant') {
        flush();
        input.push({
          type: 'function_call', call_id: ids.call(part.id), name: part.name,
          arguments: JSON.stringify(isObject(part.input) ? part.input : {}),
        });
      } else if (part.type === 'tool-result' && role === 'tool') {
        const output = typeof part.output === 'string' ? part.output : JSON.stringify(part.output);
        input.push({ type: 'function_call_output', call_id: ids.result(part.id), output: (part.isError ? 'Error: ' : '') + output });
      }
    }
    flush();
    // An interrupted turn may have no assistant message or call following its reasoning. A late
    // envelope always had one: its text was joined with the text before it, so it goes before both.
    const kept: JsonObject[] = [];
    while (input.at(-1)?.['type'] === 'reasoning') {
      const item = input.pop()!;
      if (late.has(item)) kept.unshift(item);
    }
    if (input.length > start && input.at(-1)?.['role'] === 'assistant') input.splice(-1, 0, ...kept);
  }
  return input;
}
