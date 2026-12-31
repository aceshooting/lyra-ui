/**
 * Tool results in `<lr-live-chat>`: `runTool()` outside a turn (`POST {endpoint}/tools` in server
 * mode, else the matching host tool), the request-context bound, and where a finished tool step
 * lands on the canvas (the host's `toolResultView`, else a table).
 */
import type { TemplateResult } from 'lit';
import type { LyraGenView } from '@aceshooting/lyra-gen/types.js';
import { isRecord, tableFromResult, type LiveDataTable } from './live-chat-turns.js';
import type { LiveTool, LiveToolResult } from './tools.js';
import { LiveStoppedError, orAborted, withTimeLimit } from './time-limit.js';
import type { JsonValue, LiveMessage, LiveToolApprovalHandler } from './types.js';
import { withoutTrailingSlashes } from './url-path.js';
import { canonicalLocale, readBoundedResponseText, statusErrorCode, utf8Bytes } from './utf8.js';

/** A finished tool step: the `lr-live-tool` detail and the `toolResultView` argument. */
export interface LiveToolStep {
  name: string;
  input: JsonValue | undefined;
  result: JsonValue | undefined;
}

/** Renders a tool result: a view for the canvas, a template for the data area, or undefined for the default table. */
export type LiveToolResultView = (step: LiveToolStep) => LyraGenView | TemplateResult | undefined;

/** A quick-tool chip: runs `name` with `input` through `runTool()`; `label` defaults to `toolLabel(name)`, then the name. */
export interface LiveQuickTool {
  name: string;
  input: JsonValue;
  label?: string;
}

/** What a tool step puts on the canvas. */
export type LiveToolCanvas = { view: LyraGenView } | { data: LiveDataTable | TemplateResult } | undefined;

const DEFAULT_MAX_CONTEXT_BYTES = 4096;
const TOOL_TIMEOUT_MS = 15_000;
const DEFAULT_SERVER_TOOL_WAIT_MS = 60_000;
const MIN_SERVER_TOOL_TIMEOUT_MS = 65_000;
const MAX_SERVER_TOOL_TIMEOUT_MS = 305_000;
const SERVER_TOOL_TIMEOUT_SLACK_MS = 5000;
const MAX_TOOL_RESPONSE_BYTES = 2_097_152 + 1024;
const MAX_FORBIDDEN_ERROR_BYTES = 65_536;
const ERROR_CODE = /^[a-z][a-z0-9-]{0,47}$/u;

/** Whether a value is a Lit template result. */
export const isTemplate = (value: unknown): value is TemplateResult => isRecord(value) && '_$litType$' in value;

/**
 * The canvas content for a finished step; a throwing `view` hook falls back to the table, captioned
 * with `title` (the host's tool label); without one the table has no caption, as the step already names the tool.
 */
export function toolCanvas(step: LiveToolStep, view: LiveToolResultView | undefined, title: string): LiveToolCanvas {
  let own: unknown;
  try {
    own = view?.(step);
  } catch {
    own = undefined;
  }
  if (isTemplate(own)) return { data: own };
  if (isRecord(own) && isRecord(own['root'])) return { view: own as unknown as LyraGenView };
  const table = tableFromResult(step.result, title);
  return table ? { data: title === step.name ? { ...table, caption: '' } : table } : undefined;
}

/** The context to send: `undefined` when unset, `false` or not JSON; the answer `false` means that it exceeds `maxBytes` (default 4096). */
export function boundedContext(value: JsonValue | undefined, maxBytes = DEFAULT_MAX_CONTEXT_BYTES): JsonValue | undefined | false {
  if (value === undefined || value === false) return undefined;
  let text: string | undefined;
  try {
    text = JSON.stringify(value);
  } catch {
    return undefined;
  }
  if (text === undefined) return undefined;
  return utf8Bytes(text) <= maxBytes ? value : false;
}

/** Where `runLiveTool` runs a tool. */
export interface ToolRunOptions {
  /** Server mode: post to `{endpoint}/tools` with `fetch`. */
  endpoint?: string;
  fetch?: typeof fetch;
  /** Server-reported direct tool timeout in milliseconds (from `/config` `limits.directToolTimeoutMs`). */
  directToolTimeoutMs?: number;
  context?: JsonValue;
  /** Optional BCP 47 locale forwarded to `{endpoint}/tools` and local tools. */
  locale?: string;
  tools: readonly LiveTool[];
  conversation: LiveMessage[];
  /** Approves or denies local `requiresApproval` tool runs; unset fails closed with `forbidden`. */
  approveTool?: LiveToolApprovalHandler;
  /** Called with the arguments a local tool is about to run with, as its check admitted them. */
  onAdmitted?(input: JsonValue): void;
  /** Aborts with the conversation the result is for. */
  signal: AbortSignal;
}

/** A copy that later changes of `value` do not reach, or `value` itself when it cannot be copied. */
export function detached(value: JsonValue): JsonValue {
  try {
    return structuredClone(value);
  } catch {
    return value;
  }
}

const failed = (code: string): LiveToolResult => ({ output: code, isError: true });

async function postTool(endpoint: string, name: string, input: JsonValue, o: ToolRunOptions, signal: AbortSignal): Promise<LiveToolResult> {
  const locale = canonicalLocale(o.locale);
  const response = await (o.fetch ?? fetch)(`${withoutTrailingSlashes(endpoint)}/tools`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, input, ...(o.context === undefined ? {} : { context: o.context }), ...(locale ? { locale } : {}) }),
    credentials: 'same-origin',
    signal,
  });
  if (response.status === 401) {
    void response.body?.cancel().catch(() => undefined);
    return failed('unauthorized');
  }
  if (response.status === 403) {
    const read = (response.headers.get('content-type') ?? '').includes('json')
      ? await readBoundedResponseText(response, MAX_FORBIDDEN_ERROR_BYTES)
      : undefined;
    if (!read) void response.body?.cancel().catch(() => undefined);
    if (read?.ok) {
      try {
        const parsed = JSON.parse(read.text) as unknown;
        if (isRecord(parsed) && parsed['error'] === 'forbidden') return failed('forbidden');
      } catch {
        // Fall through to unauthorized for malformed 403 responses.
      }
    }
    return failed('unauthorized');
  }
  const read = await readBoundedResponseText(response, MAX_TOOL_RESPONSE_BYTES);
  if (!read.ok) return failed(read.reason === 'too-large' ? 'too-large' : statusErrorCode(response.status));
  let body: unknown;
  try {
    body = JSON.parse(read.text) as unknown;
  } catch {
    body = undefined;
  }
  if (!response.ok || !isRecord(body) || !Object.hasOwn(body, 'output')) {
    const rawCode = isRecord(body) && typeof body['error'] === 'string' && ERROR_CODE.test(body['error']) ? body['error'] : undefined;
    return failed(rawCode ?? statusErrorCode(response.status));
  }
  // A tool that ran and failed reports its own short message; the element shows only a code.
  return body['isError'] === true ? failed('tool-failed') : { output: body['output'] as JsonValue, isError: false };
}

function serverToolTimeoutMs(directToolTimeoutMs: number | undefined): number {
  const serverMs = typeof directToolTimeoutMs === 'number' && Number.isFinite(directToolTimeoutMs) && directToolTimeoutMs > 0
    ? Math.floor(directToolTimeoutMs)
    : DEFAULT_SERVER_TOOL_WAIT_MS;
  return Math.min(MAX_SERVER_TOOL_TIMEOUT_MS, Math.max(MIN_SERVER_TOOL_TIMEOUT_MS, serverMs + SERVER_TOOL_TIMEOUT_SLACK_MS));
}

/** Run one tool without a model; failures, an abort (`aborted`) and a silent server (`timeout`) resolve with `isError: true` and an error code as `output`. */
export async function runLiveTool(name: string, input: JsonValue, o: ToolRunOptions): Promise<LiveToolResult> {
  const { endpoint } = o;
  try {
    if (endpoint) return await withTimeLimit(signal => postTool(endpoint, name, input, o, signal), o.signal, serverToolTimeoutMs(o.directToolTimeoutMs));
    const tool = o.tools.find(entry => entry.name === name);
    if (!tool) return failed('request');
    const { admitForApproval, admitToolInput, runAdmittedTool, toolRequiresApproval } = await import('./live-chat-local-tools.js');
    if (o.signal.aborted) return failed('aborted');
    const admitted = tool.requiresApproval === undefined ? admitToolInput(tool, input) : admitForApproval(tool, input);
    if ('refused' in admitted) return failed('tool-failed');
    if ('shown' in admitted) {
      const args = admitted.shown as JsonValue;
      if (toolRequiresApproval(tool, args)) {
        if (!o.approveTool) return failed('forbidden');
        let approved = false;
        try {
          const decision = await orAborted(
            Promise.resolve(o.approveTool({ callId: crypto.randomUUID(), name: tool.name, args }, o.signal)),
            o.signal,
          );
          approved = !o.signal.aborted && decision === true;
        } catch {
          approved = false;
        }
        if (o.signal.aborted) return failed('aborted');
        if (!approved) return failed('forbidden');
      }
    }
    // The tool may change its own arguments; the report shows what it was given.
    o.onAdmitted?.(detached(admitted.value));
    const locale = canonicalLocale(o.locale);
    const { result } = await runAdmittedTool(tool, admitted.value, {
      signal: o.signal,
      conversation: o.conversation,
      direct: true,
      ...(o.context === undefined ? {} : { requestContext: detached(o.context) }),
      ...(locale ? { locale } : {}),
    }, TOOL_TIMEOUT_MS);
    if (o.signal.aborted) return failed('aborted');
    return result.isError ? failed('tool-failed') : result;
  } catch (error) {
    return failed(error instanceof LiveStoppedError ? error.code : 'failed');
  }
}
