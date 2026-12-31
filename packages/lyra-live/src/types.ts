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
  /** The part of `cacheWrite` written with a one-hour lifetime, when the provider reports it. */
  cacheWrite1h?: number;
  serverTools?: Record<string, number>;
  estimated?: boolean;
}

/** Requested reasoning effort, mapped by each connector onto its provider's own setting. */
export type LiveEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** What the reader sees of the model's reasoning: nothing, short titles while it thinks, or the provider's summary. */
export type LiveReasoning = 'off' | 'titles' | 'summary';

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
  | 'token-limit'
  | 'context-too-large'
  | 'conflict'
  | 'failed';

/** All built-in {@link LiveErrorCode} values. */
export const LIVE_ERROR_CODES: ReadonlySet<string> = new Set<LiveErrorCode>([
  'aborted',
  'provider-auth',
  'provider-rate-limit',
  'provider-rejected',
  'provider-unavailable',
  'provider-stream',
  'too-many-rounds',
  'too-long',
  'context-full',
  'refusal',
  'tool-failed',
  'unauthorized',
  'forbidden',
  'rate-limited',
  'request',
  'too-large',
  'timeout',
  'network',
  'conversation-full',
  'search-limit',
  'token-limit',
  'context-too-large',
  'conflict',
  'failed',
]);

/** Who counted the usage reported by a `done` event. */
export type LiveUsageSource = 'provider' | 'browser';

/** Request for human approval before running a tool flagged with `requiresApproval`. */
export interface LiveToolApprovalRequest {
  callId: string;
  name: string;
  /** What the tool runs with: usually an object, but a tool's own `validate` may admit any JSON value. */
  args: JsonValue;
  turnId?: string;
}

/** Callback deciding whether a flagged tool call may execute; return `true` to approve or `false` to deny. */
export type LiveToolApprovalHandler = (
  request: LiveToolApprovalRequest,
  signal: AbortSignal,
) => Promise<boolean> | boolean;

/** Events a transport delivers to the element, in order, for one turn. */
export type LiveWireEvent =
  | { type: 'text'; text: string }
  /** A further piece of the model's reasoning, never empty: untrusted text to show during the turn. No record holds it and `done` has no member for it, but the provider's own signed block in the history may contain it and goes back unchanged. */
  | { type: 'reasoning'; text: string }
  | { type: 'status'; tool: string }
  /** `provisional`: shown while the model was asked for a corrected board (isolated nodes or layout advice); a later `dashboard` replaces it. */
  | { type: 'dashboard'; title: string; view: JsonValue; provisional?: boolean }
  /** First event of a turn. `turnId` is required for client-side dashboard validation and stateful servers. */
  | { type: 'start'; conversationId: string; turnId?: string }
  | { type: 'tool'; id: string; name: string; state: 'running' | 'done' | 'error'; input?: JsonValue; summary?: string; ms?: number; result?: JsonValue }
  | { type: 'approval-request'; turnId?: string; callId: string; name: string; args: JsonValue }
  | { type: 'approval-decision'; callId: string; approved: boolean }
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
      /** Turns left: the smaller of the conversation's remaining turns and what the host's rate limiter reports. */
      turnsLeft?: number;
      /** Servers with a conversation store: whether this turn's record was stored. Absent without a store. */
      saved?: boolean;
    }
  /** A server may send codes of its own, so look a code up with a fallback. */
  | { type: 'error'; code: LiveErrorCode | (string & {}) };

/**
 * Add `b` to `a` without mutating either. Optional counters appear only when one side reports them,
 * server-tool counts sum per key, and `estimated` stays true once either side is estimated.
 */
export function addUsage(a: LiveUsage, b: Partial<LiveUsage>): LiveUsage {
  const sum: LiveUsage = { input: a.input + (b.input ?? 0), output: a.output + (b.output ?? 0) };
  if (a.cacheRead !== undefined || b.cacheRead !== undefined) sum.cacheRead = (a.cacheRead ?? 0) + (b.cacheRead ?? 0);
  if (a.cacheWrite !== undefined || b.cacheWrite !== undefined) sum.cacheWrite = (a.cacheWrite ?? 0) + (b.cacheWrite ?? 0);
  if (a.cacheWrite1h !== undefined || b.cacheWrite1h !== undefined) sum.cacheWrite1h = (a.cacheWrite1h ?? 0) + (b.cacheWrite1h ?? 0);
  if (a.serverTools || b.serverTools) {
    const tools: Record<string, number> = {};
    const addTool = (name: string, count: number): void => {
      const prev = Object.hasOwn(tools, name) ? tools[name]! : 0;
      Object.defineProperty(tools, name, { value: prev + count, enumerable: true, writable: true, configurable: true });
    };
    for (const [name, count] of Object.entries(a.serverTools ?? {})) addTool(name, count);
    for (const [name, count] of Object.entries(b.serverTools ?? {})) addTool(name, count);
    sum.serverTools = tools;
  }
  if (a.estimated || b.estimated) sum.estimated = true;
  return sum;
}
