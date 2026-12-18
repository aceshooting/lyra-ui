/**
 * Provider-neutral conversation, usage and wire-event types shared by every connector, the agent
 * loop, the transports and the `lr-live-chat` element.
 */

/** Any value that survives a JSON round trip. */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [k: string]: JsonValue };

/** Author of a neutral message. Tool results travel in their own `tool` messages. */
export type LiveRole = 'user' | 'assistant' | 'tool';

/**
 * One piece of a neutral message. `provider` carries an opaque provider-specific block (for example
 * a server-tool result) that only the connector that produced it replays.
 */
export type LivePart =
  | { type: 'text'; text: string }
  | { type: 'tool-call'; id: string; name: string; input: JsonValue }
  | { type: 'tool-result'; id: string; name: string; output: JsonValue | string; isError?: boolean }
  | { type: 'provider'; provider: string; block: JsonValue };

/** A provider-neutral conversation message. */
export interface LiveMessage {
  role: LiveRole;
  parts: LivePart[];
}

/** Token and server-tool usage for one or more model calls. `estimated` marks a locally counted total. */
export interface LiveUsage {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
  serverTools?: Record<string, number>;
  estimated?: boolean;
}

/** Requested reasoning effort, mapped by each connector onto its provider's own setting. */
export type LiveEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** Stable failure codes. Hosts map each code to localized text; no provider body is ever surfaced. */
export type LiveErrorCode =
  | 'aborted'
  | 'provider-auth'
  | 'provider-rate-limit'
  | 'provider-rejected'
  | 'provider-unavailable'
  | 'provider-stream'
  | 'too-many-rounds'
  | 'too-long'
  | 'context-full'
  | 'refusal'
  | 'tool-failed'
  | 'unauthorized'
  | 'forbidden'
  | 'rate-limited'
  | 'request'
  | 'too-large'
  | 'timeout'
  | 'network'
  | 'conversation-full'
  | 'search-limit'
  | 'failed';

/** Who counted the usage reported by a `done` event. */
export type LiveUsageSource = 'provider' | 'browser';

/** Events a transport delivers to the element, in order, for one turn. */
export type LiveWireEvent =
  | { type: 'text'; text: string }
  | { type: 'status'; tool: string }
  | { type: 'dashboard'; title: string; view: JsonValue }
  /** First event of a turn. `turnId` is required for client-side dashboard validation and stateful servers. */
  | { type: 'start'; conversationId: string; turnId?: string }
  | { type: 'tool'; id: string; name: string; state: 'running' | 'done' | 'error'; input?: JsonValue; summary?: string; ms?: number; result?: JsonValue }
  | { type: 'dashboard-candidate'; turnId: string; callId: string; title: string; board: JsonValue; revision: number }
  | {
      type: 'done';
      provider: string;
      model: string;
      usage: LiveUsage;
      usageSource: LiveUsageSource;
      stopReason: string;
      /** Stateless servers: the whole appended conversation. Stateful servers send `[]` or omit it. */
      history?: LiveMessage[];
      /** Host-priced cost of the turn, when the host supplies a `price` function. */
      costUsd?: number;
      /** Turns the host still allows, when its rate limiter reports it. */
      turnsLeft?: number;
    }
  | { type: 'error'; code: LiveErrorCode };

/**
 * Add `b` to `a` without mutating either. Optional counters appear only when one side reports them,
 * server-tool counts sum per key, and `estimated` stays true once either side is estimated.
 */
export function addUsage(a: LiveUsage, b: Partial<LiveUsage>): LiveUsage {
  const sum: LiveUsage = { input: a.input + (b.input ?? 0), output: a.output + (b.output ?? 0) };
  if (a.cacheRead !== undefined || b.cacheRead !== undefined) sum.cacheRead = (a.cacheRead ?? 0) + (b.cacheRead ?? 0);
  if (a.cacheWrite !== undefined || b.cacheWrite !== undefined) sum.cacheWrite = (a.cacheWrite ?? 0) + (b.cacheWrite ?? 0);
  if (a.serverTools || b.serverTools) {
    const tools: Record<string, number> = { ...a.serverTools };
    for (const [name, count] of Object.entries(b.serverTools ?? {})) tools[name] = (tools[name] ?? 0) + count;
    sum.serverTools = tools;
  }
  if (a.estimated || b.estimated) sum.estimated = true;
  return sum;
}
