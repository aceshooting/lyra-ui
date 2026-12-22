/**
 * Tool-call ids across providers. One conversation may hold calls of several of them, so a call that
 * arrives without an id gets one no other call has, and a provider is sent only ids it accepts.
 */
import type { LiveMessage } from './types.js';

/** Ids for the calls of the next reply: the provider's own, unless it sent none or one the conversation already has. */
export function newCallIds(messages: readonly LiveMessage[]): (own?: string) => string {
  const used = new Set<string>();
  for (const message of messages) for (const part of message.parts) if (part.type === 'tool-call') used.add(part.id);
  let next = used.size;
  return own => {
    let id = own;
    while (!id || used.has(id)) id = `call_${next++}`;
    used.add(id);
    return id;
  };
}

/**
 * The ids of one request. A call keeps its own id when `accepted` matches it and no earlier call has
 * it, and gets nine letters and digits otherwise, which every provider takes. Its results follow it.
 */
export class SentCallIds {
  private readonly sent = new Map<string, string>();
  private readonly used = new Set<string>();
  private made = 0;

  constructor(private readonly accepted: RegExp) {}

  call(id: string): string {
    let out = id;
    while (!this.accepted.test(out) || this.used.has(out)) {
      this.made += 1;
      out = `c${this.made.toString(16).padStart(8, '0')}`;
    }
    this.used.add(out);
    this.sent.set(id, out);
    return out;
  }

  result(id: string): string {
    return this.sent.get(id) ?? id;
  }
}
