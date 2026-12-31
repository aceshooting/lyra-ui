/**
 * The tool contract shared by the agent loop, the server handler and the transports: a tool is a
 * name, a description, an input schema and an async `run`. `runTool` validates input, bounds the
 * run with a timeout and the caller's abort signal, and turns every failure into an error result the
 * model can read, so one failing tool never ends a turn.
 */
import { validateSchema } from '@aceshooting/lyra-gen/schema.js';
import type { LyraGenSchema } from '@aceshooting/lyra-gen/types.js';
import type { LiveOwner } from './history.js';
import type { LiveRequestExtensions } from './request-extensions.js';
import { invokeSafe } from './time-limit.js';
import type { JsonValue, LiveErrorCode, LiveMessage } from './types.js';
import { cutText, readBoundedResponseText, utf8Bytes } from './utf8.js';

const TOOL_OUTPUT_BRAND: unique symbol = Symbol('lyra-live.tool-output');

/** A candidate dashboard emitted directly by a host tool during a `/chat` turn. */
export interface LiveToolDashboard {
  /** Canvas heading (1 to 120 UTF-16 code units after trimming). */
  readonly title: string;
  /** Complete board JSON object (`{ id, type: 'board', children: [...] }`). */
  readonly board: JsonValue;
  /** Optional extra sentence folded into the automatic acceptance note appended to the tool's model output. */
  readonly modelNote?: string;
  /** Optional override for the client verdict wait in milliseconds (clamped to the turn's verdict wait). */
  readonly verdictTimeoutMs?: number;
}

/** Input shape accepted by {@link toolOutput}. */
export interface LiveToolOutputInit {
  /** Payload returned to the model in `tool-result` (and as `output` on direct `POST {base}/tools`). */
  readonly output: JsonValue | string;
  /** Optional browser-facing payload emitted as `tool.result` on `state: 'done'` (up to 384 KiB). Never sent to the model. */
  readonly result?: JsonValue;
  /** Optional short success summary emitted as `tool.summary` on `state: 'done'` (truncated to 200 UTF-16 code units). */
  readonly summary?: string;
  /** Optional candidate dashboard produced directly by the tool during `/chat`. */
  readonly dashboard?: LiveToolDashboard;
  /** Optional hint marking whether the turn has chart-worthy data. */
  readonly drawable?: boolean;
}

/** Symbol-branded structured tool output created by {@link toolOutput}. */
export interface LiveToolOutput extends LiveToolOutputInit {
  readonly [TOOL_OUTPUT_BRAND]: true;
}

/**
 * Construct a structured tool output carrying separate model `output`, optional browser-facing
 * `result`, `summary`, candidate `dashboard`, and `drawable` hint without colliding with plain
 * JSON objects that happen to share those keys.
 */
export function toolOutput(init: LiveToolOutputInit): LiveToolOutput {
  if (!isRecord(init) || !Object.hasOwn(init, 'output')) {
    throw new TypeError('toolOutput() requires an object with an output field.');
  }
  return Object.freeze({
    output: init.output === undefined ? null : init.output,
    ...(init.result === undefined ? {} : { result: init.result }),
    ...(typeof init.summary === 'string' ? { summary: init.summary } : {}),
    ...(init.dashboard === undefined ? {} : { dashboard: init.dashboard }),
    ...(typeof init.drawable === 'boolean' ? { drawable: init.drawable } : {}),
    [TOOL_OUTPUT_BRAND]: true as const,
  });
}

/** Whether `value` is a structured {@link LiveToolOutput} created by {@link toolOutput}. */
export function isToolOutput(value: unknown): value is LiveToolOutput {
  return typeof value === 'object' && value !== null && (value as { [TOOL_OUTPUT_BRAND]?: unknown })[TOOL_OUTPUT_BRAND] === true;
}

/** @internal Signals a terminal turn abort triggered by `checkDashboard`. */
export class DashboardAbortError extends Error {
  constructor(readonly code: LiveErrorCode) {
    super(code);
    this.name = 'DashboardAbortError';
  }
}

/**
 * A tool input schema: lyra-gen's bounded JSON-schema subset (`type`, `properties`, `required`,
 * `additionalProperties: false`, `items`, primitive `enum`, length, item and numeric bounds,
 * `anyOf`). Unsupported keywords such as `format` make the schema invalid; check those in `run`.
 */
export type JsonSchema = LyraGenSchema;

/**
 * A plain JSON object describing a JSON Schema beyond the lyra-gen subset (for example an open
 * `{ type: 'object' }` property). It is advertised to providers verbatim; the tool's `validate`
 * hook owns input checking.
 */
export type JsonObjectSchema = { readonly [key: string]: JsonValue };

/** The result of a tool's own input check: the admitted value, or a message the model can act on. */
export type LiveToolValidation = { ok: true; value: JsonValue } | { ok: false; message: string };

/**
 * An error whose message is written for the model and the user (for example a repair list, or which
 * input to correct). It is the only thrown error they see, up to 8000 characters; any other one
 * becomes `tool failed` and goes to the host's `onToolError`.
 */
export class LiveToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LiveToolError';
  }
}

/** What a running tool may observe: an abort signal, the conversation so far (read-only), the caller, validated request context/locale and trusted server-side extensions. */
export interface LiveToolContext {
  signal: AbortSignal;
  conversation: readonly LiveMessage[];
  /** The caller as named by the handler's `identify` hook; absent without one, for an unnamed caller and on a public `/tools` route. */
  owner?: LiveOwner;
  /** Validated `context` JSON from the HTTP request (or element `requestContext`). Untrusted client page data; never populated from model tool arguments. */
  readonly requestContext?: JsonValue;
  /** Canonicalized BCP 47 `locale` from the HTTP request (or element locale). */
  readonly locale?: string;
  /** Trusted server-side request extensions from middleware and/or `authorize`. */
  readonly extensions?: LiveRequestExtensions;
  /** `true` for direct `POST {base}/tools` or `runLiveTool()` invocations; `false` during a `/chat` turn. */
  readonly direct?: boolean;
}

/**
 * A model-callable tool. `run` receives input already validated: by `validate` when present (then
 * `inputSchema` is any JSON-schema object with a top-level `type: 'object'`, sent to providers
 * as is), otherwise against the lyra-gen subset `inputSchema`.
 */
export interface LiveTool<I = JsonValue> {
  name: string;
  description: string;
  inputSchema: JsonSchema | JsonObjectSchema;
  /** Replaces the `inputSchema` check; failure messages reach the model up to 2000 characters. A throw is a failed call, like one from `run`. */
  validate?(input: unknown): LiveToolValidation;
  /**
   * When `true`, or when a predicate returns `true` for the call's arguments, the agent loop pauses
   * and asks `approveTool` before invoking `run`. Denied calls return an error result without
   * running the tool. The predicate, approval event, approver and `run` each receive their own
   * copy of the validated arguments. Arguments that `structuredClone()`
   * cannot copy (only a `validate` of your own can admit them) fail the call. The arguments are an
   * object unless `validate` admits another value; a predicate that throws asks.
   */
  requiresApproval?: boolean | ((args: JsonValue) => boolean);
  run(input: I, ctx: LiveToolContext): Promise<JsonValue | string | LiveToolOutput>;
}

/** The outcome of one tool call, ready to travel back to the model (plus optional structured metadata). */
export interface LiveToolResult {
  output: JsonValue | string;
  isError: boolean;
  /** Optional browser-facing payload from `toolOutput({ result })`; absent on error. */
  result?: JsonValue;
  /** Optional short success summary from `toolOutput({ summary })`; absent on error. */
  summary?: string;
  /** Optional candidate dashboard from `toolOutput({ dashboard })`; absent on error. */
  dashboard?: LiveToolDashboard;
  /** Optional drawable hint from `toolOutput({ drawable })`; absent on error. */
  drawable?: boolean;
}

/** Options for a tool that runs on the host behind `POST {url}`. */
export interface RemoteToolOptions {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  url: string;
  fetch?: typeof fetch;
  /** Response byte ceiling; defaults to 262144 (256 KiB). */
  maxResponseBytes?: number;
}

const TOOL_NAME = /^[A-Za-z0-9_-]{1,64}$/u;
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_TIMEOUT_MS = 300_000;
const DEFAULT_MAX_RESPONSE_BYTES = 262_144;
const TOOL_FAILED = 'tool failed';
const MAX_GUIDED_ERROR_LENGTH = 8000;
const MAX_VALIDATION_LENGTH = 2000;

function assertToolName(name: unknown): void {
  if (typeof name !== 'string' || !TOOL_NAME.test(name)) {
    throw new TypeError('Tool names must be 1 to 64 ASCII letters, digits, underscores or hyphens.');
  }
}

function errorResult(message: string, limit = MAX_VALIDATION_LENGTH): LiveToolResult {
  return { output: cutText(message, limit), isError: true };
}

/** The result of a tool that threw: only a `LiveToolError` keeps its message, anything else goes to `onError`. */
function failedResult(error: unknown, onError?: (error: unknown) => void): LiveToolResult {
  if (error instanceof LiveToolError && error.message) return errorResult(error.message, MAX_GUIDED_ERROR_LENGTH);
  invokeSafe(() => onError?.(error));
  return errorResult(TOOL_FAILED);
}

/** Whether `tool` requires explicit approval for `args`; a throwing predicate fails closed as `true`. */
export function toolRequiresApproval(tool: LiveTool, args: JsonValue): boolean {
  if (tool.requiresApproval === true) return true;
  if (typeof tool.requiresApproval === 'function') {
    try {
      return tool.requiresApproval(structuredClone(args)) === true;
    } catch {
      return true;
    }
  }
  return false;
}

/** Input that does not reach the tool: `failed` when its check broke, else the check refused it. */
interface RefusedInput {
  refused: LiveToolResult;
  failed?: true;
}

/** Validate `input` against `tool.validate` or `tool.inputSchema` without running the tool. */
export function admitToolInput(tool: LiveTool, input: unknown, onError?: (error: unknown) => void): { value: JsonValue } | RefusedInput {
  try {
    return admit(tool, input);
  } catch (error) {
    return { refused: failedResult(error, onError), failed: true };
  }
}

/**
 * {@link admitToolInput} for a tool that may ask for approval: `value` is what runs and `shown` what
 * the person sees. Both are copies, so neither the caller nor the approval hook can change `value`
 * while the question is open. Arguments that cannot be copied are refused.
 */
export function admitForApproval(tool: LiveTool, input: unknown, onError?: (error: unknown) => void): { value: JsonValue; shown: JsonValue } | RefusedInput {
  const admitted = admitToolInput(tool, input, onError);
  if ('refused' in admitted) return admitted;
  try {
    const value = structuredClone(admitted.value);
    return { value, shown: structuredClone(value) };
  } catch (error) {
    return { refused: failedResult(error, onError), failed: true };
  }
}

function admit(tool: LiveTool, input: unknown): { value: JsonValue } | RefusedInput {
  if (tool.validate) {
    const own = tool.validate(input);
    return own.ok ? { value: own.value } : { refused: errorResult(own.message || 'invalid input') };
  }
  const checked = validateSchema(input, tool.inputSchema as JsonSchema);
  // lyra-gen returns a frozen snapshot typed readonly; the tool receives that copy, not the caller's value.
  if (checked.ok) return { value: checked.value as JsonValue };
  const first = checked.diagnostics[0];
  if (!first) return { refused: errorResult('invalid input') };
  return { refused: errorResult(first.path ? `invalid input at ${first.path}: ${first.message}` : `invalid input: ${first.message}`) };
}

function assertObjectSchema(schema: unknown): void {
  if (typeof schema !== 'object' || schema === null || Array.isArray(schema) || (schema as { type?: unknown }).type !== 'object') {
    throw new TypeError('Tool input schemas must be objects with a top-level type of object.');
  }
}

function assertToolSchema(schema: JsonSchema): void {
  // Probing with null surfaces a malformed schema now instead of on every model call.
  const probe = validateSchema(null, schema);
  if (!probe.ok && probe.diagnostics.some(item => item.code === 'schema.invalid')) {
    throw new TypeError('Tool input schemas must use the supported JSON-schema subset.');
  }
}

/**
 * Check a tool's name against the character set every supported provider accepts and its input
 * schema against the supported subset, then return it.
 */
export function defineTool<I = JsonValue>(tool: LiveTool<I>): LiveTool<I> {
  assertToolName(tool.name);
  if (tool.validate) assertObjectSchema(tool.inputSchema);
  else assertToolSchema(tool.inputSchema as JsonSchema);
  return tool;
}

/** Outcome of one tool run, distinguishing timeout and dashboard aborts from ordinary tool errors. */
export interface LiveToolOutcome {
  result: LiveToolResult;
  timedOut: boolean;
  /** @internal Set when `checkDashboard` triggered a terminal turn abort. */
  abortCode?: LiveErrorCode;
}

function toToolResult(raw: JsonValue | string | LiveToolOutput | undefined): LiveToolResult {
  if (isToolOutput(raw)) {
    return {
      output: raw.output,
      isError: false,
      ...(raw.result === undefined ? {} : { result: raw.result }),
      ...(raw.summary === undefined ? {} : { summary: raw.summary }),
      ...(raw.dashboard === undefined ? {} : { dashboard: raw.dashboard }),
      ...(raw.drawable === undefined ? {} : { drawable: raw.drawable }),
    };
  }
  return { output: raw === undefined ? null : raw, isError: false };
}

/**
 * Bound a tool result's serialized JSON size to `maxBytes` UTF-8 bytes; non-JSON outputs (circular
 * objects, BigInt, throwing `toJSON`) report to `onError` and return a safe `tool failed` error
 * result instead of throwing out of the turn or direct tool route.
 */
export function fitToolOutput(result: LiveToolResult, maxBytes: number, onError?: (error: unknown) => void): LiveToolResult {
  let serialized: string;
  try {
    serialized = JSON.stringify(result.output) ?? 'null';
  } catch (error) {
    invokeSafe(() => onError?.(error));
    return errorResult(TOOL_FAILED);
  }
  return utf8Bytes(serialized) > maxBytes ? errorResult(`tool output is over ${maxBytes} bytes; ask for less data`) : result;
}

/** Internal variant of {@link runTool} that also reports whether the run expired its timeout. */
export async function runToolOutcome(tool: LiveTool, input: unknown, ctx: LiveToolContext, timeoutMs: number, onError?: (error: unknown) => void): Promise<LiveToolOutcome> {
  if (ctx.signal.aborted) return { result: errorResult('tool aborted'), timedOut: false };
  const admitted = admitToolInput(tool, input, onError);
  if ('refused' in admitted) return { result: admitted.refused, timedOut: false };
  return runAdmittedTool(tool, admitted.value, ctx, timeoutMs, onError);
}

/** {@link runToolOutcome} for a `value` that already passed the tool's check, which is not repeated. */
export async function runAdmittedTool(tool: LiveTool, value: JsonValue, ctx: LiveToolContext, timeoutMs: number, onError?: (error: unknown) => void): Promise<LiveToolOutcome> {
  if (ctx.signal.aborted) return { result: errorResult('tool aborted'), timedOut: false };
  const controller = new AbortController();
  const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.min(timeoutMs, MAX_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const interrupted = new Promise<LiveToolOutcome>(resolve => {
    timer = setTimeout(() => resolve({ result: errorResult('tool timed out'), timedOut: true }), limit);
    onAbort = () => resolve({ result: errorResult('tool aborted'), timedOut: false });
    ctx.signal.addEventListener('abort', onAbort, { once: true });
  });
  const completed = Promise.resolve()
    .then(() => ctx.signal.aborted ? undefined : tool.run(value, { ...ctx, signal: controller.signal }))
    .then(
      (output): LiveToolOutcome => ({ result: toToolResult(output), timedOut: false }),
      // After a timeout or abort the tool only reports that it was stopped.
      (error: unknown): LiveToolOutcome => (
        error instanceof DashboardAbortError
          ? { result: errorResult(TOOL_FAILED), timedOut: false, abortCode: error.code }
          : { result: controller.signal.aborted ? errorResult(TOOL_FAILED) : failedResult(error, onError), timedOut: false }
      ),
    );
  let finished = false;
  try {
    return await Promise.race([
      completed.then(outcome => {
        finished = true;
        return outcome;
      }),
      interrupted,
    ]);
  } finally {
    clearTimeout(timer);
    if (onAbort) ctx.signal.removeEventListener('abort', onAbort);
    if (!finished) controller.abort();
  }
}

/**
 * Validate `input` (with `tool.validate` when present), then run `tool` under `ctx.signal` and a timeout (`timeoutMs`, clamped to
 * 300000; non-positive or non-finite values use 15000). Never rejects: schema failures, thrown
 * errors, timeouts and aborts become `isError` results, and a timeout or abort also aborts the
 * signal the tool received. Only a `LiveToolError` keeps its message; anything else `run` or
 * `validate` throws becomes `tool failed` and is handed to `onError`, whose own errors are ignored.
 */
export async function runTool(tool: LiveTool, input: unknown, ctx: LiveToolContext, timeoutMs: number, onError?: (error: unknown) => void): Promise<LiveToolResult> {
  return (await runToolOutcome(tool, input, ctx, timeoutMs, onError)).result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const result = await readBoundedResponseText(response, maxBytes);
  if (result.ok) return result.text;
  if (result.reason === 'no-body') return '';
  throw new LiveToolError(result.reason === 'too-large' ? 'remote tool response too large' : 'remote tool response invalid');
}

/**
 * A tool that runs on the host: `run` POSTs exactly `{"name","input"}` as JSON to `url` with only a
 * `content-type` header and same-origin credentials (never a provider key or provider header). The
 * host answers `{ output, isError? }`, the shape `runTool` produces; a non-2xx status becomes the
 * error `remote tool failed (<status>)` without the response body, and bodies over
 * `maxResponseBytes` or of any other shape are refused.
 */
export function remoteTool(opts: RemoteToolOptions): LiveTool {
  assertToolName(opts.name);
  assertToolSchema(opts.inputSchema);
  const maxBytes = typeof opts.maxResponseBytes === 'number' && Number.isFinite(opts.maxResponseBytes) && opts.maxResponseBytes > 0
    ? Math.floor(opts.maxResponseBytes)
    : DEFAULT_MAX_RESPONSE_BYTES;
  return {
    name: opts.name,
    description: opts.description,
    inputSchema: opts.inputSchema,
    async run(input, ctx) {
      // Read into a local so a host-supplied window.fetch is never invoked with `opts` as `this`.
      const send = opts.fetch ?? globalThis.fetch;
      const response = await send(opts.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: opts.name, input }),
        credentials: 'same-origin',
        signal: ctx.signal,
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => undefined);
        throw new LiveToolError(`remote tool failed (${response.status})`);
      }
      const text = await readBoundedText(response, maxBytes);
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new LiveToolError('remote tool response invalid');
      }
      if (!isRecord(parsed) || !Object.hasOwn(parsed, 'output')) throw new LiveToolError('remote tool response invalid');
      const output = parsed['output'] as JsonValue;
      if (parsed['isError'] === true) throw new LiveToolError(typeof output === 'string' && output ? output : 'remote tool failed');
      return output;
    },
  };
}
