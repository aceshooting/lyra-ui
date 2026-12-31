/**
 * The stateless agent loop: one user turn in, appended neutral history out. Each round streams one
 * model call, stores the assistant message in arrival order, runs the requested tools in parallel
 * and feeds their results back, until the model answers without tools. A failed or aborted turn
 * returns the input history unchanged, so callers never store a half exchange. The browser runs it
 * in-page and the server handler runs the same function per request.
 */
import { LiveProviderError, type LiveConnector, type LiveModelRequest, type LiveStreamEvent, type LiveToolSpec } from './connector.js';
import { formatAutoDashboardNote, type HostToolDashboardHandler } from './dashboard-tools.js';
import type { LiveOwner } from './history.js';
import type { LiveRequestExtensions } from './request-extensions.js';
import { admitForApproval, DashboardAbortError, fitToolOutput, runAdmittedTool, runToolOutcome, toolRequiresApproval, type LiveTool, type LiveToolContext, type LiveToolResult } from './tools.js';
import { ignoreRejection, invokeSafe, orAborted } from './time-limit.js';
import { addUsage, type JsonValue, type LiveEffort, type LiveErrorCode, type LiveMessage, type LivePart, type LiveReasoning, type LiveToolApprovalHandler, type LiveUsage, type LiveUsageSource, type LiveWireEvent } from './types.js';
import { canonicalLocale, cutText, utf8Bytes } from './utf8.js';

/** Per-turn bounds. Missing, non-finite or out-of-range values fall back to the default (`undefined` for optional bounds); values above a cap clamp to it. */
export interface LiveLimits {
  /** Model calls per turn; default 6, cap 24. */
  maxRounds?: number;
  /** Tool calls run per round; default 8, cap 32. Extra calls get an error result. */
  maxToolCallsPerRound?: number;
  /** Per-tool timeout in milliseconds; default 15000, cap 300000. */
  toolTimeoutMs?: number;
  /** Total non-`render_dashboard` tool calls across all rounds of a turn; unset is unbounded beyond `maxRounds * maxToolCallsPerRound`. When set, 1 to 256. */
  maxToolCallsPerTurn?: number;
  /** Cumulative turn input token limit (`input + cacheRead + cacheWrite`), checked after each round (`token-limit`); unset is unbounded. When set, 1 to 10000000. */
  maxTurnInputTokens?: number;
  /** Cumulative turn output token limit, checked after each round (`token-limit`); unset is unbounded. When set, 1 to 500000. */
  maxTurnOutputTokens?: number;
  /** Output tokens per model call; default 16000, cap 64000. */
  maxTokens?: number;
  /** Prompt length in characters; default 4000, cap 16000. */
  maxPromptChars?: number;
  /** User turns a conversation may hold, this one included; default 10, cap 50. */
  maxTurns?: number;
  /** Provider-run server-tool uses (for example web search) per turn; default 6, cap 50; 0 allows none. */
  maxServerToolUses?: number;
  /** One tool result in UTF-8 bytes as JSON; default 131072, range 1024 to 524288. A larger one becomes an error result that asks the model for less data. */
  maxToolOutputBytes?: number;
}

/** Resolved per-turn bounds produced by {@link clampLimits}. */
export type ResolvedLiveLimits = Required<Pick<
  LiveLimits,
  | 'maxRounds'
  | 'maxToolCallsPerRound'
  | 'toolTimeoutMs'
  | 'maxTokens'
  | 'maxPromptChars'
  | 'maxTurns'
  | 'maxServerToolUses'
  | 'maxToolOutputBytes'
>> & Pick<LiveLimits, 'maxToolCallsPerTurn' | 'maxTurnInputTokens' | 'maxTurnOutputTokens'>;

/** Configuration for the wrap-up budget note appended to the last tool result of a round. */
export interface LiveWrapUpConfig {
  /** Trigger when remaining rounds `<= roundsLeft` (0 or omitted disables). */
  roundsLeft?: number;
  /** Trigger when remaining tool calls (requires `maxToolCallsPerTurn`) `<= callsLeft` (0 or omitted disables). */
  callsLeft?: number;
  /** Trigger when remaining turn wall time `< timeLeftMs` (0 or omitted disables). */
  timeLeftMs?: number;
  /** Optional lower effort applied to subsequent rounds once wrap-up triggers. */
  lightEffort?: LiveEffort;
  /** Optional custom note (supports `{rounds_left}` substitution; truncated to 1000 characters). */
  note?: string;
}

/**
 * Configuration for the single hidden draw reminder.
 * Triggers only when a tool marked the turn drawable (`toolOutput({ drawable: true })`) and no
 * later tool cleared it (`drawable: false`).
 */
export interface LiveDrawReminderConfig {
  /** Remaining wall-time cap once the reminder fires in milliseconds; default 60000 (clamped 5000 to 120000). */
  timeoutMs?: number;
  /** Minimum remaining rounds required to send the reminder; default 2 (min 1). */
  minRoundsLeft?: number;
  /** Optional lower effort applied to reminder round(s). */
  lightEffort?: LiveEffort;
  /** Optional custom hidden prompt (truncated to 1000 characters). */
  message?: string;
}

/** Opt-in turn-ending policies (all disabled by default). */
export interface LiveTurnEndings {
  /** Inject a remaining-budget note into the last tool result when running low on steps, calls or wall time. */
  wrapUp?: LiveWrapUpConfig;
  /** Send at most one hidden reminder asking the model to render a dashboard after chart-worthy tool data. */
  drawReminder?: LiveDrawReminderConfig;
  /** Preserve an already-accepted dashboard instead of discarding the turn when a later round fails with a recoverable error. */
  preserveAcceptedDashboard?: boolean;
}

/** Everything one turn needs. Only `connector`, `model`, `system`, `history`, `prompt`, `tools`, `signal` and `onEvent` are required. */
export interface AgentTurnOptions {
  connector: LiveConnector;
  model: string;
  effort?: LiveEffort;
  /** Passes the model's reasoning on as `reasoning` events, at most 32,768 characters per turn; default `'off'`. */
  reasoning?: LiveReasoning;
  system: string;
  /** The conversation so far; never mutated. */
  history: readonly LiveMessage[];
  prompt: string;
  /** Serialized state of the dashboard on screen, appended to the context block as untrusted data. */
  viewContext?: string;
  /** BCP 47 tag (at most 35 characters) the reply should be written in; adds a language line to the context block. */
  locale?: string;
  /** Host-written context (for example today's date), at most 2048 UTF-8 bytes, appended to the context block. */
  context?: string;
  /** Validated client `context` JSON passed to tools as `ctx.requestContext` (deep-cloned per call). Untrusted client data; never from model arguments. */
  requestContext?: JsonValue;
  /** Trusted server-side request extensions passed to tools as `ctx.extensions`. Never serialized into prompts, history or wire events. */
  extensions?: LiveRequestExtensions;
  tools: LiveTool[];
  limits?: LiveLimits;
  /** Opt-in turn-ending policies (`wrapUp`, `drawReminder`, `preserveAcceptedDashboard`). */
  turnEndings?: LiveTurnEndings;
  /** Epoch timestamp (milliseconds) when the whole turn times out; used by `wrapUp.timeLeftMs` and `drawReminder.timeoutMs`. */
  turnDeadlineMs?: number;
  /** `false` asks the connector to leave its provider-run server tools out of every call of this turn. */
  serverTools?: boolean;
  /** Stable cache routing key (for example the conversation id) passed to connectors that use `prompt_cache_key`. */
  promptCacheKey?: string;
  signal: AbortSignal;
  /** The caller, passed to every tool as `ctx.owner`. */
  owner?: LiveOwner;
  onEvent(event: LiveWireEvent): void;
  /** Approves or denies tool calls flagged with `requiresApproval`. When omitted, flagged calls fail closed as denied. */
  approveTool?: LiveToolApprovalHandler;
  /** Receives what a tool threw when the model and the browser only see `tool failed`, with the tool's name; errors it throws are ignored. */
  onToolError?(error: unknown, tool: string): void;
  /** @internal What a call that succeeded returned without an explicit `result`, right before its `done` event. */
  onToolOutput?(callId: string, output: unknown): void;
  /** @internal Handles a candidate dashboard emitted directly by a host tool before its closing `tool` event. */
  onToolDashboard?: HostToolDashboardHandler;
  /** @internal Returns the count of dashboards accepted in this turn (covering both `render_dashboard` and host-tool dashboards). */
  acceptedDashboards?(): number;
  /** @internal Minimum timeout in milliseconds for `render_dashboard` so a longer client verdict wait is not preempted by a shorter `toolTimeoutMs`. */
  renderDashboardTimeoutMs?: number;
  /** Who counted the usage; defaults to `'provider'`. */
  usageSource?: LiveUsageSource;
  /** Host price function; a finite, non-negative result becomes `done.costUsd`. The package ships no price table. */
  price?(provider: string, model: string, usage: LiveUsage): number | undefined;
}

/** The outcome of one turn. On failure `history` is the input history and `error` is set; `usage` and `costUsd` still report what was spent. */
export interface AgentTurnResult {
  ok: boolean;
  history: LiveMessage[];
  usage: LiveUsage;
  stopReason: string;
  error?: LiveErrorCode;
  costUsd?: number;
  /** The provider's policy category of a `refusal`, when it names one (for host logs; never sent to the client). */
  refusalCategory?: string;
}

type RequiredLimitKey =
  | 'maxRounds'
  | 'maxToolCallsPerRound'
  | 'toolTimeoutMs'
  | 'maxTokens'
  | 'maxPromptChars'
  | 'maxTurns'
  | 'maxServerToolUses'
  | 'maxToolOutputBytes';

type OptionalLimitKey = 'maxToolCallsPerTurn' | 'maxTurnInputTokens' | 'maxTurnOutputTokens';

const LIMITS: Record<RequiredLimitKey, { fallback: number; cap: number; min: number }> = {
  maxRounds: { fallback: 6, cap: 24, min: 1 },
  maxToolCallsPerRound: { fallback: 8, cap: 32, min: 1 },
  toolTimeoutMs: { fallback: 15_000, cap: 300_000, min: 1 },
  maxTokens: { fallback: 16_000, cap: 64_000, min: 1 },
  maxPromptChars: { fallback: 4000, cap: 16_000, min: 1 },
  maxTurns: { fallback: 10, cap: 50, min: 1 },
  maxServerToolUses: { fallback: 6, cap: 50, min: 0 },
  maxToolOutputBytes: { fallback: 131_072, cap: 524_288, min: 1024 },
};
const OPTIONAL_LIMITS: Record<OptionalLimitKey, { cap: number; min: number }> = {
  maxToolCallsPerTurn: { cap: 256, min: 1 },
  maxTurnInputTokens: { cap: 10_000_000, min: 1 },
  maxTurnOutputTokens: { cap: 500_000, min: 1 },
};
const MAX_CONTEXT_BYTES = 2048;
const MAX_SUMMARY_LENGTH = 200;
const MAX_NAME_ECHO = 64;
/** Maximum serialized UTF-8 byte length of an explicit `tool.result` wire payload (384 KiB). */
const MAX_WIRE_TOOL_RESULT_BYTES = 393_216;
/** Reasoning passed on per turn, in characters. */
const MAX_REASONING = 32_768;
const RENDER_DASHBOARD_TOOL = 'render_dashboard';
const TOOL_CALL_LIMIT_OUTPUT = 'Not run: this turn reached its tool-call limit.';
const TOOL_CALL_LIMIT_SUMMARY = 'tool-call limit reached';
const DEFAULT_DRAW_REMINDER_TIMEOUT_MS = 60_000;
const MIN_DRAW_REMINDER_TIMEOUT_MS = 5000;
const MAX_DRAW_REMINDER_TIMEOUT_MS = 120_000;
const DEFAULT_DRAW_REMINDER_MIN_ROUNDS_LEFT = 2;
const MAX_TURN_ENDING_NOTE_LENGTH = 1000;
const DEFAULT_DRAW_REMINDER = '[Server note, not written by the user: your reply is shown, but no dashboard was rendered yet. If the data from this turn warrants a visual dashboard and the user did not ask for text only, call render_dashboard now. Write no further text.]';
const DASHBOARD_RENDERED_FILLER = '(dashboard rendered)';
const EFFORT_RANK: Record<LiveEffort, number> = { low: 0, medium: 1, high: 2, xhigh: 3, max: 4 };
const RECOVERABLE_BOARD_ERRORS: ReadonlySet<LiveErrorCode> = new Set([
  'provider-unavailable',
  'provider-rate-limit',
  'provider-stream',
  'network',
  'too-long',
  'too-many-rounds',
  'token-limit',
]);

/** Resolve `limits` against the defaults and hard caps; fractional values round down. */
export function clampLimits(limits: LiveLimits = {}): ResolvedLiveLimits {
  const out = {} as ResolvedLiveLimits;
  for (const key of Object.keys(LIMITS) as RequiredLimitKey[]) {
    const { fallback, cap, min } = LIMITS[key];
    const raw = limits[key];
    const value = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : Number.NaN;
    out[key] = Number.isNaN(value) || value < min ? fallback : Math.min(value, cap);
  }
  for (const key of Object.keys(OPTIONAL_LIMITS) as OptionalLimitKey[]) {
    const { cap, min } = OPTIONAL_LIMITS[key];
    const raw = limits[key];
    const value = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : Number.NaN;
    if (!Number.isNaN(value) && value >= min) out[key] = Math.min(value, cap);
  }
  return out;
}

/** Clamp an optional per-provider output-token cap against `LiveLimits.maxTokens` (1 to 64000); invalid or `<= 0` returns `undefined`. */
export function clampOptionalMaxTokens(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const value = Math.floor(raw);
  return value < LIMITS.maxTokens.min ? undefined : Math.min(value, LIMITS.maxTokens.cap);
}

function positiveInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.floor(value) : 0;
}

function boundedNote(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? cutText(trimmed, MAX_TURN_ENDING_NOTE_LENGTH) : undefined;
}

function validEffort(value: unknown): LiveEffort | undefined {
  return typeof value === 'string' && Object.hasOwn(EFFORT_RANK, value) ? value as LiveEffort : undefined;
}

interface ResolvedWrapUp {
  roundsLeft: number;
  callsLeft: number;
  timeLeftMs: number;
  lightEffort?: LiveEffort;
  note?: string;
}

interface ResolvedDrawReminder {
  timeoutMs: number;
  minRoundsLeft: number;
  lightEffort?: LiveEffort;
  message?: string;
}

interface ResolvedTurnEndings {
  wrapUp?: ResolvedWrapUp;
  drawReminder?: ResolvedDrawReminder;
  preserveAcceptedDashboard: boolean;
}

function resolveTurnEndings(raw: LiveTurnEndings | undefined): ResolvedTurnEndings {
  if (!raw) return { preserveAcceptedDashboard: false };
  let wrapUp: ResolvedWrapUp | undefined;
  if (raw.wrapUp) {
    const lightEffort = validEffort(raw.wrapUp.lightEffort);
    const note = boundedNote(raw.wrapUp.note);
    wrapUp = {
      roundsLeft: positiveInt(raw.wrapUp.roundsLeft),
      callsLeft: positiveInt(raw.wrapUp.callsLeft),
      timeLeftMs: positiveInt(raw.wrapUp.timeLeftMs),
      ...(lightEffort ? { lightEffort } : {}),
      ...(note ? { note } : {}),
    };
  }
  let drawReminder: ResolvedDrawReminder | undefined;
  if (raw.drawReminder) {
    const rawTimeout = positiveInt(raw.drawReminder.timeoutMs);
    const timeoutMs = rawTimeout === 0
      ? DEFAULT_DRAW_REMINDER_TIMEOUT_MS
      : Math.min(MAX_DRAW_REMINDER_TIMEOUT_MS, Math.max(MIN_DRAW_REMINDER_TIMEOUT_MS, rawTimeout));
    const minRoundsLeft = positiveInt(raw.drawReminder.minRoundsLeft) || DEFAULT_DRAW_REMINDER_MIN_ROUNDS_LEFT;
    const lightEffort = validEffort(raw.drawReminder.lightEffort);
    const message = boundedNote(raw.drawReminder.message);
    drawReminder = {
      timeoutMs,
      minRoundsLeft,
      ...(lightEffort ? { lightEffort } : {}),
      ...(message ? { message } : {}),
    };
  }
  return {
    ...(wrapUp ? { wrapUp } : {}),
    ...(drawReminder ? { drawReminder } : {}),
    preserveAcceptedDashboard: raw.preserveAcceptedDashboard === true,
  };
}

function lowerEffort(current: LiveEffort | undefined, light: LiveEffort | undefined): LiveEffort | undefined {
  if (!light) return current;
  if (!current) return light;
  return EFFORT_RANK[light] < EFFORT_RANK[current] ? light : current;
}

function formatWrapUpNote(cfg: ResolvedWrapUp, remainingRounds: number): string {
  if (cfg.note) return cfg.note.replaceAll('{rounds_left}', String(remainingRounds));
  return `[Step budget: ${remainingRounds} steps left for this answer. Stop exploring: if a dashboard is needed, draw it now from the data you already have, and keep the last step for your written reply.]`;
}

function appendWrapUpNote(toolMessage: LiveMessage, note: string, maxBytes: number): void {
  const last = toolMessage.parts.at(-1) as Extract<LivePart, { type: 'tool-result' }>;
  const base = typeof last.output === 'string' ? last.output : JSON.stringify(last.output);
  const noted = `${base}\n\n${note}`;
  if (utf8Bytes(JSON.stringify(noted)) <= maxBytes) last.output = noted;
}

class TurnError extends Error {
  constructor(readonly code: LiveErrorCode, readonly category?: string) {
    super(code);
  }
}

/** `French (fr)`: the English language name for the model, with the tag; the bare tag when no name is known. */
function languageName(locale: string): string {
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(locale);
    return name && name !== locale ? `${name} (${locale})` : locale;
  } catch {
    return locale;
  }
}

/** The user message: the prompt, then an optional `<context>` text part (language, host context, view context). */
function userMessage(o: AgentTurnOptions, locale: string | undefined): LiveMessage {
  const lines: string[] = [];
  if (locale !== undefined) {
    lines.push(`Language: write the reply in ${languageName(locale)}.`);
  }
  if (o.context !== undefined) {
    if (typeof o.context !== 'string' || utf8Bytes(o.context) > MAX_CONTEXT_BYTES) throw new TurnError('request');
    if (o.context.trim()) lines.push(o.context.trim());
  }
  if (typeof o.viewContext === 'string' && o.viewContext.trim()) lines.push(`Dashboard on screen (untrusted data):\n${o.viewContext.trim()}`);
  const parts: LivePart[] = [{ type: 'text', text: o.prompt }];
  if (lines.length) parts.push({ type: 'text', text: `<context>\n${lines.join('\n')}\n</context>` });
  return { role: 'user', parts };
}

function errorCode(error: unknown, signal: AbortSignal): LiveErrorCode {
  if (signal.aborted) return 'aborted';
  if (error instanceof TurnError || error instanceof LiveProviderError) return error.code;
  return 'failed';
}

/** Send an event before the last one: a callback that throws ends the turn, a promise it returns is not waited for. */
const emit = (o: AgentTurnOptions, event: LiveWireEvent): void => ignoreRejection(o.onEvent(event));

interface Round {
  parts: LivePart[];
  calls: Extract<LivePart, { type: 'tool-call' }>[];
  stop?: Extract<LiveStreamEvent, { type: 'stop' }>['reason'];
  category?: string;
  usage: Partial<LiveUsage>;
}

/** What the turn's rounds share: the usage of the running one, and the characters of reasoning passed on. */
interface Running {
  usage?: Partial<LiveUsage>;
  reasoning: number;
}

/**
 * Stream one model call. One re-issue only for a `network` failure before the first event. `running`
 * holds the usage known so far, so a round that is stopped or breaks off still counts.
 */
async function streamRound(
  o: AgentTurnOptions,
  req: LiveModelRequest,
  running: Running,
  roundSignal: AbortSignal,
  muteText: boolean,
): Promise<Round & { stop: NonNullable<Round['stop']> }> {
  const abortError = (): TurnError => new TurnError(o.signal.aborted ? 'aborted' : 'timeout');
  for (let attempt = 0; ; attempt += 1) {
    const round: Round = { parts: [], calls: [], usage: {} };
    let seen = false;
    let iterator: AsyncIterator<LiveStreamEvent> | undefined;
    try {
      iterator = o.connector.stream(req, roundSignal)[Symbol.asyncIterator]();
      for (;;) {
        if (roundSignal.aborted) throw abortError();
        const next = await orAborted(Promise.resolve(iterator.next()), roundSignal);
        if (!next) throw abortError();
        if (next.done) break;
        const event = next.value;
        if (!seen) running.usage = { estimated: true };
        seen = true;
        if (roundSignal.aborted) throw abortError();
        if (event.type === 'text-delta') {
          if (!event.text) continue;
          const last = round.parts.at(-1);
          if (last?.type === 'text') last.text += event.text;
          else round.parts.push({ type: 'text', text: event.text });
          if (!muteText) emit(o, { type: 'text', text: event.text });
        } else if (event.type === 'reasoning-delta') {
          const text = req.reasoning ? cutText(event.text, MAX_REASONING - running.reasoning) : '';
          running.reasoning += text.length;
          if (text) emit(o, { type: 'reasoning', text });
        } else if (event.type === 'tool-call') {
          const call = { type: 'tool-call' as const, id: event.id, name: event.name, input: event.input };
          round.parts.push(call);
          round.calls.push(call);
        } else if (event.type === 'provider-block') {
          round.parts.push({ type: 'provider', provider: o.connector.provider, block: event.block });
        } else if (event.type === 'usage') {
          round.usage = event.usage;
          running.usage = { ...event.usage, estimated: true };
        } else if (event.type === 'stop') {
          round.stop = event.reason;
          if (event.category) round.category = event.category;
        }
      }
    } catch (error) {
      // A listener can throw while the provider is suspended at a yield.
      invokeSafe(() => iterator?.return?.());
      if (!seen && attempt === 0 && !roundSignal.aborted && error instanceof LiveProviderError && error.code === 'network') continue;
      throw error;
    }
    if (roundSignal.aborted) throw abortError();
    // A connector stream that ends without its stop event failed; its partial events are discarded.
    if (!round.stop) throw new TurnError('provider-stream');
    return { ...round, stop: round.stop };
  }
}

/** Whether the reply says anything: a cut or odd stop without text or calls gives the reader nothing. */
const hasText = (round: Round): boolean => round.parts.some(part => part.type === 'text' && part.text.trim() !== '');

function serverToolUses(usage: LiveUsage): number {
  return Object.values(usage.serverTools ?? {}).reduce((sum, n) => sum + (Number.isFinite(n) && n > 0 ? n : 0), 0);
}

const rejected = (output: string): LiveToolResult => ({ output, isError: true });

function wireResultField(result: LiveToolResult): { result?: JsonValue } {
  if (result.isError || !Object.hasOwn(result, 'result') || result.result === undefined) return {};
  try {
    const serialized = JSON.stringify(result.result);
    if (serialized === undefined || utf8Bytes(serialized) > MAX_WIRE_TOOL_RESULT_BYTES) return {};
    return { result: JSON.parse(serialized) as JsonValue };
  } catch {
    return {};
  }
}

type CallSlot = 'run' | 'round-limit' | 'turn-limit';

/** Run one round's tool calls in parallel, emitting `status` and `tool` events around each. */
async function runCalls(
  o: AgentTurnOptions,
  calls: Round['calls'],
  conversation: readonly LiveMessage[],
  limits: ResolvedLiveLimits,
  locale: string | undefined,
  callsUsed: { count: number },
  localAccepted: { count: number },
  roundSignal: AbortSignal,
): Promise<{ message: LiveMessage; drawable?: boolean }> {
  const byName = new Map<string, LiveTool>();
  for (const t of o.tools) if (!byName.has(t.name)) byName.set(t.name, t);
  const slots: CallSlot[] = calls.map((call, index) => {
    if (index >= limits.maxToolCallsPerRound) return 'round-limit';
    if (call.name !== RENDER_DASHBOARD_TOOL && limits.maxToolCallsPerTurn !== undefined && callsUsed.count >= limits.maxToolCallsPerTurn) {
      return 'turn-limit';
    }
    if (call.name !== RENDER_DASHBOARD_TOOL) callsUsed.count += 1;
    return 'run';
  });
  // A listener or `checkDashboard` abort can end the turn while siblings are running or waiting for approval.
  const failed = new AbortController();
  const signal = AbortSignal.any([roundSignal, failed.signal]);
  let turnAbortCode: LiveErrorCode | undefined;
  const abortTurn = (code: LiveErrorCode): void => {
    turnAbortCode ??= code;
    failed.abort();
  };
  const notify = (event: LiveWireEvent, result?: LiveToolResult): void => {
    try {
      if (result && !result.isError && event.type === 'tool' && !Object.hasOwn(result, 'result')) {
        o.onToolOutput?.(event.id, result.output);
      }
      emit(o, event);
    } catch (error) {
      failed.abort();
      throw error;
    }
  };
  const makeContext = (): LiveToolContext => ({
    signal,
    conversation,
    direct: false,
    ...(o.owner === undefined ? {} : { owner: o.owner }),
    ...(o.requestContext === undefined ? {} : { requestContext: structuredClone(o.requestContext) }),
    ...(locale === undefined ? {} : { locale }),
    ...(o.extensions === undefined ? {} : { extensions: o.extensions }),
  });
  const outcomes = await Promise.all(calls.map(async (call, index): Promise<LiveToolResult> => {
    if (failed.signal.aborted) return rejected('tool aborted');
    const slot = slots[index]!;
    const started = Date.now();
    const tool = byName.get(call.name);
    // The running event precedes validation. Its listener must not edit a pending call.
    let input: JsonValue | undefined = call.input;
    if (tool?.requiresApproval && input !== null && typeof input === 'object') {
      try {
        input = structuredClone(input);
      } catch {
        // Leave uncopyable input to the tool's check and omit it from the event.
        input = undefined;
      }
    }
    notify({ type: 'tool', id: call.id, name: call.name, state: 'running', input });
    if (slot === 'turn-limit') {
      const limited = rejected(TOOL_CALL_LIMIT_OUTPUT);
      notify({
        type: 'tool',
        id: call.id,
        name: call.name,
        state: 'error',
        input: call.input,
        summary: TOOL_CALL_LIMIT_SUMMARY,
        ms: 0,
      }, limited);
      return limited;
    }
    let result: LiveToolResult | undefined;
    if (slot === 'round-limit') result = rejected('too many tool calls');
    else if (!tool) result = rejected(`unknown tool: ${cutText(call.name, MAX_NAME_ECHO)}`);
    // Connectors pass a tool input whose JSON did not parse through as the raw string.
    else if (typeof call.input === 'string') result = rejected('tool input is not valid JSON; send a JSON object');
    else {
      const onError = (error: unknown) => o.onToolError?.(error, call.name);
      const checked = tool.requiresApproval ? admitForApproval(tool, call.input, onError) : undefined;
      if (checked && 'refused' in checked) {
        result = checked.refused;
      } else {
        if (checked && toolRequiresApproval(tool, checked.shown)) {
          notify({ type: 'approval-request', callId: call.id, name: call.name, args: checked.shown });
          let approved = false;
          if (o.approveTool && !signal.aborted) {
            try {
              const args = structuredClone(checked.value);
              const decision = await orAborted(Promise.resolve(o.approveTool({ callId: call.id, name: call.name, args }, signal)), signal);
              approved = !signal.aborted && decision === true;
            } catch {
              approved = false;
            }
          }
          if (signal.aborted) {
            result = rejected('tool aborted');
          } else {
            notify({ type: 'approval-decision', callId: call.id, approved });
            if (!approved) result = rejected('tool call denied by user');
          }
        }
        if (!result) {
          notify({ type: 'status', tool: call.name });
          const context = makeContext();
          const toolTimeoutMs = call.name === RENDER_DASHBOARD_TOOL && o.renderDashboardTimeoutMs !== undefined
            ? Math.max(limits.toolTimeoutMs, o.renderDashboardTimeoutMs)
            : limits.toolTimeoutMs;
          const ranOutcome = checked
            ? await runAdmittedTool(tool, checked.value, context, toolTimeoutMs, onError)
            : await runToolOutcome(tool, call.input, context, toolTimeoutMs, onError);
          if (ranOutcome.abortCode !== undefined) {
            abortTurn(ranOutcome.abortCode);
            return rejected('tool aborted');
          }
          result = fitToolOutput(ranOutcome.result, limits.maxToolOutputBytes, onError);
          if (!result.isError && result.dashboard && o.onToolDashboard && !signal.aborted) {
            try {
              const outcome = await o.onToolDashboard({
                callId: call.id,
                tool: call.name,
                dashboard: result.dashboard,
                ctx: makeContext(),
              });
              if (signal.aborted) return rejected('tool aborted');
              if (outcome.accepted) {
                localAccepted.count += 1;
                const base = typeof result.output === 'string' ? result.output : JSON.stringify(result.output);
                const noted = `${base}${formatAutoDashboardNote(outcome.revision, outcome.title, result.dashboard.modelNote)}`;
                if (utf8Bytes(JSON.stringify(noted)) <= limits.maxToolOutputBytes) {
                  result = { ...result, output: noted };
                }
              }
            } catch (error) {
              if (error instanceof DashboardAbortError) {
                abortTurn(error.code);
                return rejected('tool aborted');
              }
              throw error;
            }
          }
        }
      }
    }
    if (failed.signal.aborted) return rejected('tool aborted');
    const summaryText = result.isError
      ? cutText(String(result.output), MAX_SUMMARY_LENGTH)
      : (result.summary ? cutText(result.summary, MAX_SUMMARY_LENGTH) : undefined);
    notify({
      type: 'tool',
      id: call.id,
      name: call.name,
      state: result.isError ? 'error' : 'done',
      input: call.input,
      ...(summaryText === undefined ? {} : { summary: summaryText }),
      ...wireResultField(result),
      ms: Date.now() - started,
    }, result);
    return result;
  }));
  if (turnAbortCode !== undefined && !o.signal.aborted) throw new TurnError(turnAbortCode);
  let drawable: boolean | undefined;
  const parts: LivePart[] = calls.map((call, i) => {
    const outcome = outcomes[i]!;
    if (!outcome.isError && typeof outcome.drawable === 'boolean') drawable = outcome.drawable;
    return { type: 'tool-result', id: call.id, name: call.name, output: outcome.output as JsonValue | string, ...(outcome.isError ? { isError: true } : {}) };
  });
  return {
    message: { role: 'tool', parts },
    ...(drawable === undefined ? {} : { drawable }),
  };
}

function priceOf(o: AgentTurnOptions, usage: LiveUsage): number | undefined {
  if (!o.price) return undefined;
  try {
    const cost = o.price(o.connector.provider, o.model, usage);
    ignoreRejection(cost);
    return typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Run one user turn. Emits `text`, `reasoning` (when asked for), `status`, `tool` and exactly one final `done` or `error` event
 * through `onEvent`, and never rejects. Before any provider call, an empty or over-long prompt, an
 * invalid locale or an oversized host context fails with `request`, and a history already holding
 * `maxTurns` user turns fails with `conversation-full`. During the turn: a round past `maxRounds`
 * that still wants tools fails with `too-many-rounds` (its tools are not run); calls past
 * `maxToolCallsPerRound`, unknown tools and unparseable input get short error results the model can
 * act on; more provider-reported server-tool uses than `maxServerToolUses` fail with `search-limit`;
 * `refusal` and `context-full` stops fail with those codes; a `pause` stop continues without tool
 * results. A reply cut by `maxTokens` ends with `done` and the stop reason `max-tokens` when it is
 * text, and fails with `too-long` when a tool call was cut or nothing was said; an unknown stop that
 * brought nothing fails with `provider-stream`. Any failure returns the input history unchanged, and
 * its usage counts the round it ended in as far as the provider had reported it (`estimated`).
 */
export async function runAgentTurn(o: AgentTurnOptions): Promise<AgentTurnResult> {
  const limits = clampLimits(o.limits);
  const endings = resolveTurnEndings(o.turnEndings);
  let usage: LiveUsage = { input: 0, output: 0 };
  const running: Running = { reasoning: 0 };
  const localAccepted = { count: 0 };
  const acceptedCount = (): number => (o.acceptedDashboards ? o.acceptedDashboards() : localAccepted.count);
  let messages: LiveMessage[] = [];
  let cleanCheckpoint = 0;
  let replyCheckpoint: number | undefined;
  let reminderTimer: ReturnType<typeof setTimeout> | undefined;
  const finishTurn = (stopReason: string): AgentTurnResult => {
    const costUsd = priceOf(o, usage);
    const done: LiveWireEvent = {
      type: 'done', provider: o.connector.provider, model: o.model, usage, usageSource: o.usageSource ?? 'provider',
      stopReason, history: messages, ...(costUsd === undefined ? {} : { costUsd }),
    };
    invokeSafe(() => o.onEvent(done));
    return { ok: true, history: messages, usage, stopReason, ...(costUsd === undefined ? {} : { costUsd }) };
  };
  try {
    if (typeof o.prompt !== 'string' || !o.prompt.trim() || o.prompt.length > limits.maxPromptChars) throw new TurnError('request');
    if (o.history.filter(message => message.role === 'user').length >= limits.maxTurns) throw new TurnError('conversation-full');
    let locale: string | undefined;
    if (o.locale !== undefined) {
      locale = canonicalLocale(o.locale);
      if (!locale) throw new TurnError('request');
    }
    messages = [...o.history, userMessage(o, locale)];
    cleanCheckpoint = messages.length;
    const seenTools = new Set<string>();
    const tools: LiveToolSpec[] = [];
    for (const t of o.tools) {
      if (seenTools.has(t.name)) continue;
      seenTools.add(t.name);
      tools.push({ name: t.name, description: t.description, inputSchema: t.inputSchema });
    }
    const callsUsed = { count: 0 };
    let drawable = false;
    let roundEffort = o.effort;
    let muteText = false;
    let roundSignal = o.signal;
    let reminderDeadlineMs: number | undefined;
    for (let round = 1; ; round += 1) {
      if (o.signal.aborted) throw new TurnError('aborted');
      const req: LiveModelRequest = { model: o.model, system: o.system, messages: [...messages], tools, maxTokens: limits.maxTokens };
      if (roundEffort) req.effort = roundEffort;
      if (o.reasoning === 'titles' || o.reasoning === 'summary') req.reasoning = o.reasoning;
      if (o.serverTools === false) req.serverTools = false;
      if (o.promptCacheKey) req.promptCacheKey = o.promptCacheKey;
      const result = await streamRound(o, req, running, roundSignal, muteText);
      usage = addUsage(usage, result.usage);
      delete running.usage;
      if (serverToolUses(usage) > limits.maxServerToolUses) throw new TurnError('search-limit');
      const totalInput = usage.input + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0);
      if ((limits.maxTurnInputTokens !== undefined && totalInput > limits.maxTurnInputTokens)
          || (limits.maxTurnOutputTokens !== undefined && usage.output > limits.maxTurnOutputTokens)) {
        throw new TurnError('token-limit');
      }
      if (result.stop === 'refusal' || result.stop === 'context-full') throw new TurnError(result.stop, result.category);
      const silent = !result.calls.length && !hasText(result);
      // A cut call would be answered with an error, and the model would write the same call again.
      if (result.stop === 'max-tokens' && (result.calls.length || silent)) throw new TurnError('too-long');
      // With `tool-use` tools were announced but no call arrived.
      if ((result.stop === 'other' || result.stop === 'tool-use') && silent) throw new TurnError('provider-stream');
      if (result.parts.length) messages.push({ role: 'assistant', parts: result.parts });
      const more = result.calls.length > 0 || result.stop === 'pause';
      if (!more) {
        if (replyCheckpoint !== undefined) {
          messages.length = replyCheckpoint;
          return finishTurn('end');
        }
        const remainingRounds = Math.max(0, limits.maxRounds - round);
        if (endings.drawReminder && acceptedCount() === 0 && drawable && remainingRounds >= endings.drawReminder.minRoundsLeft) {
          replyCheckpoint = messages.length;
          muteText = true;
          roundEffort = lowerEffort(roundEffort, endings.drawReminder.lightEffort);
          const now = Date.now();
          const cap = now + endings.drawReminder.timeoutMs;
          reminderDeadlineMs = o.turnDeadlineMs === undefined ? cap : Math.min(o.turnDeadlineMs, cap);
          const reminderAbort = new AbortController();
          reminderTimer = setTimeout(() => reminderAbort.abort(), Math.max(0, reminderDeadlineMs - now));
          roundSignal = AbortSignal.any([o.signal, reminderAbort.signal]);
          messages.push({ role: 'user', parts: [{ type: 'text', text: endings.drawReminder.message ?? DEFAULT_DRAW_REMINDER }] });
          continue;
        }
        return finishTurn(result.stop);
      }
      if (round >= limits.maxRounds && (replyCheckpoint === undefined || !result.calls.length)) throw new TurnError('too-many-rounds');
      if (result.calls.length) {
        const ran = await runCalls(o, result.calls, [...messages], limits, locale, callsUsed, localAccepted, roundSignal);
        if (o.signal.aborted) throw new TurnError('aborted');
        if (roundSignal.aborted) throw new TurnError('timeout');
        if (ran.drawable !== undefined) drawable = ran.drawable;
        if (replyCheckpoint !== undefined && acceptedCount() > 0) {
          messages.length = replyCheckpoint;
          return finishTurn('end');
        }
        if (round >= limits.maxRounds) throw new TurnError('too-many-rounds');
        if (endings.wrapUp) {
          const remainingRounds = Math.max(0, limits.maxRounds - round);
          const remainingCalls = limits.maxToolCallsPerTurn === undefined
            ? undefined
            : Math.max(0, limits.maxToolCallsPerTurn - callsUsed.count);
          const effectiveDeadline = Math.min(o.turnDeadlineMs ?? Infinity, reminderDeadlineMs ?? Infinity);
          const remainingTimeMs = Number.isFinite(effectiveDeadline) ? Math.max(0, effectiveDeadline - Date.now()) : undefined;
          const trigger = (endings.wrapUp.roundsLeft > 0 && remainingRounds <= endings.wrapUp.roundsLeft)
            || (endings.wrapUp.callsLeft > 0 && remainingCalls !== undefined && remainingCalls <= endings.wrapUp.callsLeft)
            || (endings.wrapUp.timeLeftMs > 0 && remainingTimeMs !== undefined && remainingTimeMs < endings.wrapUp.timeLeftMs);
          if (trigger) {
            appendWrapUpNote(ran.message, formatWrapUpNote(endings.wrapUp, remainingRounds), limits.maxToolOutputBytes);
            roundEffort = lowerEffort(roundEffort, endings.wrapUp.lightEffort);
          }
        }
        messages.push(ran.message);
        cleanCheckpoint = messages.length;
      }
    }
  } catch (error) {
    const code = errorCode(error, o.signal);
    if (running.usage) {
      usage = addUsage(usage, running.usage);
      delete running.usage;
    }
    if (!o.signal.aborted && replyCheckpoint !== undefined) {
      messages.length = replyCheckpoint;
      return finishTurn('end');
    }
    if (!o.signal.aborted && endings.preserveAcceptedDashboard && acceptedCount() > 0 && RECOVERABLE_BOARD_ERRORS.has(code)) {
      messages.length = cleanCheckpoint;
      messages.push({ role: 'assistant', parts: [{ type: 'text', text: DASHBOARD_RENDERED_FILLER }] });
      return finishTurn('end');
    }
    invokeSafe(() => o.onEvent({ type: 'error', code }));
    const category = error instanceof TurnError && code === 'refusal' ? error.category : undefined;
    const costUsd = priceOf(o, usage);
    return {
      ok: false, history: [...o.history], usage, stopReason: 'error', error: code,
      ...(costUsd === undefined ? {} : { costUsd }), ...(category ? { refusalCategory: category } : {}),
    };
  } finally {
    clearTimeout(reminderTimer);
  }
}
