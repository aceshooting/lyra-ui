/**
 * Dashboard tools for a live agent: `render_dashboard` admits a generated board through lyra-gen's
 * network-free validation, and `read_element_docs` answers catalog reference lookups. Both wrap
 * lyra-gen helpers; no validation logic lives here.
 */
import { buildDashboardAgentPrompt } from '@aceshooting/lyra-gen/dashboard-prompt.js';
import { describeDashboardInputOutcome, lookupCatalogDocs, validateDashboardInput, DASHBOARD_INPUT_MAX_LENGTH, DASHBOARD_TITLE_MAX_LENGTH } from '@aceshooting/lyra-gen/dashboard-input.js';
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import type { LiveOwner } from './history.js';
import type { LiveRequestExtensions } from './request-extensions.js';
import { askHook, invokeSafe } from './time-limit.js';
import { DashboardAbortError, defineTool, LiveToolError, type LiveTool, type LiveToolContext, type LiveToolDashboard } from './tools.js';
import { LIVE_ERROR_CODES, type JsonValue, type LiveErrorCode, type LiveMessage } from './types.js';
import { cutText } from './utf8.js';

/** Where a candidate dashboard came from during a turn. */
export type LiveDashboardSource =
  | { readonly kind: 'render-tool' }
  | { readonly kind: 'host-tool'; readonly tool: string };

/** Read-only context passed to `checkDashboard` before a candidate board is validated or emitted. */
export interface LiveDashboardCheckContext {
  /** Trimmed candidate title (1 to 120 UTF-16 code units). */
  readonly title: string;
  /** Cloned candidate board JSON object. */
  readonly board: JsonValue;
  /** Whether `render_dashboard` or a host tool produced the candidate. */
  readonly source: LiveDashboardSource;
  readonly owner?: LiveOwner;
  readonly locale?: string;
  readonly requestContext?: JsonValue;
  readonly extensions?: LiveRequestExtensions;
  readonly conversation: readonly LiveMessage[];
}

/** Decision returned by `checkDashboard`. Any malformed value fails closed as terminal `'failed'`. */
export type LiveDashboardCheckResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly repair: string; readonly abort?: false }
  | { readonly ok: false; readonly abort: true; readonly code?: LiveErrorCode };

/** Host check / validator hook invoked before any candidate board is validated or emitted. */
export type LiveDashboardChecker = (
  ctx: LiveDashboardCheckContext,
  signal: AbortSignal,
) => Promise<LiveDashboardCheckResult> | LiveDashboardCheckResult;

/** Result of {@link runDashboardCheck}. */
type CheckedDashboardDecision =
  | { readonly status: 'accept' }
  | { readonly status: 'reject'; readonly repair: string }
  | { readonly status: 'abort'; readonly code: LiveErrorCode };

/** @internal Host-tool dashboard callback used by the agent loop. */
export type HostToolDashboardHandler = (params: {
  callId: string;
  tool: string;
  dashboard: LiveToolDashboard;
  ctx: LiveToolContext;
}) => Promise<{ accepted: true; revision: number; title: string } | { accepted: false }>;

/**
 * An accepted dashboard: the trimmed title and the validated view, ready for a renderer.
 * `provisional` marks a board shown under `renderWith` while the model was asked for a fix.
 */
export interface DashboardToolResult {
  title: string;
  view: JsonValue;
  /** Replayable view preserving defective nodes so another process with `recovery: 'isolate'` reproduces markers. */
  storable?: JsonValue;
  provisional?: boolean;
}

/**
 * Boards that are shown although the model is asked for one more render: `isolated` shows a board
 * whose broken components are replaced by lyra-gen isolation markers, `warnings` one whose only
 * findings are blocking layout warnings. Default: neither is shown.
 */
export interface DashboardRenderWith {
  warnings?: boolean;
  isolated?: boolean;
}

/** Host hooks for `renderDashboardTool`. */
export interface DashboardToolOptions {
  /** Surface the rendered views belong to. */
  surfaceId: string;
  /** Called once per shown dashboard; advance the revision here. */
  onDashboard(dashboard: DashboardToolResult): void;
  /** The revision the next shown board gets; also called for admitted boards that are not shown, so it must not advance it. */
  nextRevision(): number;
  /** Show provisional boards while asking for a fix; see `DashboardRenderWith`. */
  renderWith?: DashboardRenderWith;
  /** Optional host check invoked before validating or emitting any candidate board. Fail-closed on throw, timeout or malformed return. */
  checkDashboard?: LiveDashboardChecker;
}

/** Options for `buildLiveSystemPrompt`. */
export interface LiveSystemPromptOptions {
  /** Opening text saying who the assistant is; replaces the default opening sentence. */
  preamble?: string;
}

const DOCS_TOOL = 'read_element_docs';
const MAX_REPAIR_LENGTH = 8000;
const DEFAULT_REJECT_MESSAGE = 'The dashboard did not pass validation.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** @internal Parses and validates `{ title, board }` (trimming title 1..120 and parsing stringified JSON board objects). */
export function parseDashboardEnvelope(title: unknown, board: unknown): { title: string; board: JsonValue } | undefined {
  if (typeof title !== 'string') return undefined;
  const trimmed = title.trim();
  if (!trimmed || trimmed.length > DASHBOARD_TITLE_MAX_LENGTH) return undefined;
  let parsed: unknown = board;
  if (typeof board === 'string') {
    try {
      parsed = JSON.parse(board) as unknown;
    } catch {
      return undefined;
    }
  }
  return isRecord(parsed) ? { title: trimmed, board: parsed as JsonValue } : undefined;
}

/** @internal Builds the model acceptance note appended to a host tool's model output after an auto-board is accepted. */
export function formatAutoDashboardNote(revision: number, title: string, modelNote?: string): string {
  const trimmed = typeof modelNote === 'string' ? modelNote.trim() : '';
  const extra = trimmed ? ` ${trimmed}` : '';
  return `\n\n[Dashboard revision ${revision} (${title}) was rendered automatically from these results.${extra} Do not redraw the same summary; call render_dashboard only if the user asked for a different view.]`;
}

/** @internal Serializes concurrent dashboard submissions within one turn so revisions increase strictly monotonically. */
export function createDashboardGate() {
  let tail: Promise<void> = Promise.resolve();
  return async function serialized<T>(
    ended: Promise<'ended'>,
    work: () => Promise<T> | T,
  ): Promise<{ ran: true; value: T } | { ran: false }> {
    const previous = tail;
    let release!: (next: void | Promise<void>) => void;
    tail = new Promise<void>(resolve => { release = resolve; });
    let ran = false;
    try {
      if (await Promise.race([ended, previous]) === 'ended') return { ran: false };
      ran = true;
      return { ran: true, value: await work() };
    } finally {
      release(ran ? undefined : previous);
    }
  };
}

/** @internal Creates a promise that settles to `'ended'` when `signal` aborts. */
function abortedEnd(signal: AbortSignal): { ended: Promise<'ended'>; cleanup: () => void } {
  let resolveEnd!: (value: 'ended') => void;
  const ended = new Promise<'ended'>(resolve => { resolveEnd = resolve; });
  const onAbort = (): void => resolveEnd('ended');
  if (signal.aborted) onAbort();
  else signal.addEventListener('abort', onAbort, { once: true });
  return {
    ended,
    cleanup: () => signal.removeEventListener('abort', onAbort),
  };
}

function cloneJsonValue(value: JsonValue): JsonValue | undefined {
  try {
    return structuredClone(value);
  } catch {
    return undefined;
  }
}

/** @internal Runs `checkDashboard` fail-closed under `askHook`, cloning `board` and `requestContext` before calling. */
export async function runDashboardCheck(
  checker: LiveDashboardChecker | undefined,
  params: { title: string; board: JsonValue; source: LiveDashboardSource; ctx: LiveToolContext },
  signal: AbortSignal,
): Promise<CheckedDashboardDecision> {
  if (!checker) return { status: 'accept' };
  const board = cloneJsonValue(params.board);
  if (board === undefined) return { status: 'abort', code: 'failed' };
  const requestContext = params.ctx.requestContext === undefined ? undefined : cloneJsonValue(params.ctx.requestContext);
  const checkCtx: LiveDashboardCheckContext = {
    title: params.title,
    board,
    source: params.source,
    ...(params.ctx.owner === undefined ? {} : { owner: params.ctx.owner }),
    ...(params.ctx.locale === undefined ? {} : { locale: params.ctx.locale }),
    ...(requestContext === undefined ? {} : { requestContext }),
    ...(params.ctx.extensions === undefined ? {} : { extensions: params.ctx.extensions }),
    conversation: params.ctx.conversation,
  };
  let raw: unknown;
  try {
    raw = await askHook(hookSignal => checker(checkCtx, hookSignal), signal);
  } catch {
    return { status: 'abort', code: signal.aborted ? 'aborted' : 'failed' };
  }
  if (!isRecord(raw)) return { status: 'abort', code: 'failed' };
  if (raw['ok'] === true && Object.keys(raw).every(key => key === 'ok')) return { status: 'accept' };
  if (raw['ok'] === false) {
    if (raw['abort'] === true && Object.keys(raw).every(key => key === 'ok' || key === 'abort' || key === 'code')) {
      const code = typeof raw['code'] === 'string' && LIVE_ERROR_CODES.has(raw['code']) ? (raw['code'] as LiveErrorCode) : 'failed';
      return { status: 'abort', code };
    }
    if ((raw['abort'] === false || raw['abort'] === undefined) && typeof raw['repair'] === 'string'
      && Object.keys(raw).every(key => key === 'ok' || key === 'repair' || key === 'abort')) {
      const repair = cutText(raw['repair'].trim(), MAX_REPAIR_LENGTH) || DEFAULT_REJECT_MESSAGE;
      return { status: 'reject', repair };
    }
  }
  return { status: 'abort', code: 'failed' };
}

/** Shared `render_dashboard` tool metadata and envelope validator used by server and client validation. */
export const RENDER_DASHBOARD_SPEC: Pick<LiveTool, 'name' | 'description' | 'inputSchema' | 'validate'> = {
  name: 'render_dashboard',
  description: `Render the complete dashboard. Input: title and the whole board as an object. Use ${DOCS_TOOL} for roles you are unsure about.`,
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', minLength: 1, maxLength: DASHBOARD_TITLE_MAX_LENGTH },
      board: { type: 'object', description: 'The complete board: an object with id, type "board" and children.' },
    },
    required: ['title', 'board'],
    additionalProperties: false,
  },
  // The board is an open node tree that lyra-gen's schema subset cannot describe, so this checks only the envelope; validateDashboardInput does the rest.
  validate: input => {
    if (!isRecord(input)) return { ok: false, message: 'Input must be an object with title and board.' };
    const { title, board } = input;
    if (typeof title !== 'string' || typeof board !== 'string' && !isRecord(board)) return { ok: false, message: 'Input must be { title: string, board: object }.' };
    return { ok: true, value: input as JsonValue };
  },
};

/**
 * @internal Shared server-validation pipeline for one turn: both `render_dashboard` and host-tool
 * emitted dashboards share the same revision gate and `checkDashboard` hook.
 */
export function createServerDashboardPipeline(
  catalog: LyraGenCatalog,
  opts: DashboardToolOptions & { onToolError?(error: unknown, tool: string): void },
): { tool: LiveTool; onToolDashboard: HostToolDashboardHandler } {
  const gate = createDashboardGate();

  const validateAndShow = (input: unknown) => {
    const revision = opts.nextRevision();
    const result = validateDashboardInput(catalog, input, {
      surfaceId: opts.surfaceId,
      revision: () => revision,
      maxLength: DASHBOARD_INPUT_MAX_LENGTH,
    });
    const outcome = describeDashboardInputOutcome(result, { ...(opts.renderWith ? { show: opts.renderWith } : {}), docsTool: DOCS_TOOL });
    if (outcome.shown && result.ok) {
      opts.onDashboard({
        title: result.title,
        view: result.view as unknown as JsonValue,
        storable: result.storable as unknown as JsonValue,
        ...(outcome.provisional ? { provisional: true } : {}),
      });
    }
    return { result, outcome, revision };
  };

  const tool = defineTool({
    ...RENDER_DASHBOARD_SPEC,
    async run(input, ctx) {
      const record = input as Record<string, unknown>;
      const envelope = parseDashboardEnvelope(record['title'], record['board']);
      if (envelope && opts.checkDashboard) {
        const decision = await runDashboardCheck(
          opts.checkDashboard,
          { title: envelope.title, board: envelope.board, source: { kind: 'render-tool' }, ctx },
          ctx.signal,
        );
        if (decision.status === 'reject') throw new LiveToolError(decision.repair);
        if (decision.status === 'abort') throw new DashboardAbortError(decision.code);
      }
      const { ended, cleanup } = abortedEnd(ctx.signal);
      try {
        const slot = await gate(ended, () => validateAndShow(input));
        if (!slot.ran) throw new LiveToolError('tool aborted');
        if (slot.value.outcome.isError) throw new LiveToolError(slot.value.outcome.text);
        return slot.value.outcome.text;
      } finally {
        cleanup();
      }
    },
  });

  const onToolDashboard: HostToolDashboardHandler = async ({ tool: toolName, dashboard, ctx }) => {
    const envelope = parseDashboardEnvelope(dashboard.title, dashboard.board);
    if (!envelope) return { accepted: false };
    const decision = await runDashboardCheck(
      opts.checkDashboard,
      { title: envelope.title, board: envelope.board, source: { kind: 'host-tool', tool: toolName }, ctx },
      ctx.signal,
    );
    if (decision.status === 'abort') throw new DashboardAbortError(decision.code);
    if (decision.status === 'reject') {
      invokeSafe(() => opts.onToolError?.(new Error(decision.repair), toolName));
      return { accepted: false };
    }
    const { ended, cleanup } = abortedEnd(ctx.signal);
    try {
      const slot = await gate(ended, () => validateAndShow({ title: envelope.title, board: envelope.board }));
      if (!slot.ran || !slot.value.outcome.shown || !slot.value.result.ok) return { accepted: false };
      return { accepted: true, revision: slot.value.revision, title: slot.value.result.title };
    } finally {
      cleanup();
    }
  };

  return { tool, onToolDashboard };
}

/**
 * The `render_dashboard` tool, input `{ title, board }` (the board is an object; JSON text is also
 * accepted), answered with lyra-gen's `describeDashboardInputOutcome()`: a rejected board is an error
 * result; isolated components and blocking layout advice ask for one more render, and with
 * `renderWith` such a board is also shown (`provisional: true`). Only a shown board calls `onDashboard`.
 */
export function renderDashboardTool(catalog: LyraGenCatalog, opts: DashboardToolOptions): LiveTool {
  return createServerDashboardPipeline(catalog, opts).tool;
}

/**
 * The `read_element_docs` tool, input `{ element, query? }`: `element: 'overview'` lists the
 * catalog roles (ranked by `query` when given), any other value answers one role's reference. An
 * unknown role is an error result.
 */
export function readElementDocsTool(catalog: LyraGenCatalog): LiveTool {
  return defineTool({
    name: DOCS_TOOL,
    description: 'Read the reference of one dashboard role, or element "overview" for the list of roles (add query to search).',
    inputSchema: {
      type: 'object',
      required: ['element'],
      properties: {
        element: { type: 'string', minLength: 1, maxLength: 64 },
        query: { type: 'string', maxLength: 80 },
      },
    },
    async run(input) {
      const answer = lookupCatalogDocs(catalog, input);
      if (!answer.ok) throw new LiveToolError(answer.content);
      return answer.content;
    },
  });
}

/**
 * The system prompt for a dashboard agent: the working, layout and untrusted-content rules of
 * lyra-gen's `buildDashboardAgentPrompt()` followed by the catalog prompt, with `preamble` replacing
 * the opening sentence.
 */
export function buildLiveSystemPrompt(catalog: LyraGenCatalog, opts: LiveSystemPromptOptions = {}): string {
  return buildDashboardAgentPrompt(catalog, { ...(opts.preamble === undefined ? {} : { preamble: opts.preamble }) });
}
