/**
 * Client-side dashboard validation (`dashboardValidation: 'client'`): the `render_dashboard` tool
 * emits a `dashboard-candidate` event and waits for the element's verdict on
 * `POST {base}/dashboard-result`, then turns it into the tool result the model sees. The first
 * verdict for a call wins; a repeated, late or unknown one is 404 `request`, and every pending
 * candidate is dropped when its stream ends.
 */
import { DASHBOARD_TITLE_MAX_LENGTH, describeDashboardInputOutcome, type LyraGenDashboardInputResult } from '@aceshooting/lyra-gen/dashboard-input.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';
import type { LyraGenView } from '@aceshooting/lyra-gen/types.js';
import { RENDER_DASHBOARD_SPEC, type DashboardToolResult } from './dashboard-tools.js';
import type { LiveOwner } from './history.js';
import { DEFAULT_MAX_LINE_BYTES, encodeNdjson } from './ndjson.js';
import { failure, isRecord, noContent, readJsonBody, sameOwner } from './server-http.js';
import type { DashboardVerdict, HandlerSettings } from './server-options.js';
import { defineTool, LiveToolError, type LiveTool } from './tools.js';
import type { JsonValue, LiveWireEvent } from './types.js';

const ID = /^[A-Za-z0-9_-]{8,64}$/u;
const MAX_CALL_ID = 200;
const MAX_REPAIR = 8000;
const MAX_ENTRIES = 64;
const MAX_ENTRY_TEXT = 1000;
const TIMED_OUT = 'dashboard validation timed out';

const key = (turnId: string, callId: string): string => `${turnId}\u0000${callId}`;

/** Hooks one turn gives the candidate tool. */
export interface CandidateTurn {
  turnId: string;
  emit(event: LiveWireEvent): void;
  /** The call id of the running `render_dashboard` call with this input (claimed once). */
  claim(input: JsonValue): string | undefined;
  /** The revision an accepted board gets. */
  nextRevision(): number;
  /** Record an accepted board; its revision becomes the current one. */
  accept(dashboard: DashboardToolResult, revision: number): void;
}

/**
 * The tool result for a verdict, worded by lyra-gen as for a server-validated board: an accepted
 * verdict shows its board (blocking warnings ask for one more render), a rejected one does not.
 */
function verdictOutcome(verdict: DashboardVerdict): { text: string; isError: boolean } {
  const warnings = (verdict.warnings ?? []).map(w => ({ code: w.code, message: w.message, path: '', severity: 'warning' as const, blocking: w.blocking === true }));
  const isolated = verdict.ok ? [] : verdict.isolated ?? [];
  const view = (verdict.view ?? {}) as unknown as LyraGenView;
  const rejected = verdict.repairMessage !== undefined || (!verdict.ok && !isolated.length && !warnings.some(w => w.blocking));
  const result: LyraGenDashboardInputResult = rejected
    ? { ok: false, repairMessage: verdict.repairMessage ?? 'The client did not render the board.', diagnostics: [] }
    : { ok: true, title: '', view, storable: view, isolated, warnings };
  return describeDashboardInputOutcome(result, { show: { warnings: verdict.ok } });
}

function parseBoard(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * The client-validated `render_dashboard` tool for one turn: same name, description and input
 * check as `renderDashboardTool`, but the board goes to the element as a `dashboard-candidate`. The
 * wait ends shortly before the tool timeout with the error result `dashboard validation timed out`.
 */
export function candidateTool(settings: HandlerSettings, turn: CandidateTurn): LiveTool {
  const waitMs = Math.max(50, settings.limits.toolTimeoutMs - 100);
  // The boards of one reply are sent one after another: the revision of the next depends on the verdict before it.
  let last: Promise<void> = Promise.resolve();
  return defineTool({
    ...RENDER_DASHBOARD_SPEC,
    async run(input, ctx) {
      const callId = turn.claim(input);
      if (!callId || !isRecord(input)) throw new LiveToolError('render_dashboard could not be matched to its call; call it again.');
      const title = typeof input['title'] === 'string' ? input['title'].trim() : '';
      if (!title || title.length > DASHBOARD_TITLE_MAX_LENGTH) {
        throw new LiveToolError(`title must be a non-empty string of at most ${DASHBOARD_TITLE_MAX_LENGTH} characters.`);
      }
      const board = typeof input['board'] === 'string' ? parseBoard(input['board']) : input['board'];
      if (!isRecord(board)) throw new LiveToolError('board must be an object with id, type "board" and children.');
      const id = key(turn.turnId, callId);
      const previous = last;
      let release!: (value: void | Promise<void>) => void;
      last = new Promise<void>(resolve => { release = resolve; });
      let timer: ReturnType<typeof setTimeout> | undefined;
      let onAbort: (() => void) | undefined;
      const ended = new Promise<'ended'>(resolve => {
        timer = setTimeout(() => resolve('ended'), waitMs);
        onAbort = () => resolve('ended');
        if (ctx.signal.aborted) onAbort();
        else ctx.signal.addEventListener('abort', onAbort, { once: true });
      });
      try {
        if (await Promise.race([previous, ended]) === 'ended') throw new LiveToolError(TIMED_OUT);
        const revision = turn.nextRevision();
        const candidateEvent: LiveWireEvent = { type: 'dashboard-candidate', turnId: turn.turnId, callId, title, board: board as JsonValue, revision };
        if (encodeNdjson(candidateEvent).byteLength - 1 > DEFAULT_MAX_LINE_BYTES) {
          throw new LiveToolError('dashboard is too large to send');
        }
        const verdict = await new Promise<DashboardVerdict | undefined>(resolve => {
          settings.verdicts.set(id, { resolve, owner: ctx.owner });
          void ended.then(() => resolve(undefined));
          turn.emit(candidateEvent);
        });
        if (!verdict) throw new LiveToolError(TIMED_OUT);
        const outcome = verdictOutcome(verdict);
        if (outcome.isError) throw new LiveToolError(outcome.text);
        if (verdict.ok) turn.accept({ title, view: verdict.view ?? null }, revision);
        return outcome.text;
      } finally {
        settings.verdicts.delete(id);
        clearTimeout(timer);
        if (onAbort) ctx.signal.removeEventListener('abort', onAbort);
        // One that gave up in the queue leaves the boards before it to finish.
        release(previous);
      }
    },
  });
}

function entries<T>(value: unknown, pick: (entry: Record<string, unknown>) => T | undefined): T[] | undefined | null {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_ENTRIES) return null;
  const out: T[] = [];
  for (const entry of value) {
    const picked = isRecord(entry) ? pick(entry) : undefined;
    if (picked === undefined) return null;
    out.push(picked);
  }
  return out;
}

const shortText = (value: unknown): value is string => typeof value === 'string' && value.length <= MAX_ENTRY_TEXT;

/**
 * Parse a posted verdict; `undefined` when malformed. An accepted verdict must carry a view that
 * validates against the catalog and may carry the layout warnings of the board it rendered.
 */
function parseVerdict(settings: HandlerSettings, body: Record<string, unknown>): DashboardVerdict | undefined {
  const { ok, view, repairMessage } = body;
  if (typeof ok !== 'boolean') return undefined;
  const warnings = entries(body['warnings'], e => (shortText(e['code']) && shortText(e['message']) && (e['blocking'] === undefined || typeof e['blocking'] === 'boolean')
    ? { code: e['code'], message: e['message'], ...(e['blocking'] === true ? { blocking: true } : {}) }
    : undefined));
  if (warnings === null) return undefined;
  if (ok) {
    if (!isRecord(view) || !validateView(view, settings.options.catalog).ok) return undefined;
    return { ok, view: view as JsonValue, ...(warnings ? { warnings } : {}) };
  }
  if (repairMessage !== undefined && (typeof repairMessage !== 'string' || repairMessage.length > MAX_REPAIR)) return undefined;
  const isolated = entries(body['isolated'], e => (shortText(e['nodeId']) && shortText(e['repair']) ? { nodeId: e['nodeId'], repair: e['repair'] } : undefined));
  if (isolated === null) return undefined;
  return {
    ok,
    ...(repairMessage ? { repairMessage } : {}),
    ...(isolated ? { isolated } : {}),
    ...(warnings ? { warnings } : {}),
  };
}

/** `POST {base}/dashboard-result`: 204 for the first verdict of a pending call, 404 for any other, 400 when malformed. */
export async function dashboardResultRoute(settings: HandlerSettings, request: Request, owner: LiveOwner | undefined): Promise<Response> {
  const body = await readJsonBody(settings, request);
  if (!isRecord(body)) return failure(400, 'request');
  const { turnId, callId } = body;
  if (typeof turnId !== 'string' || !ID.test(turnId) || typeof callId !== 'string' || !callId || callId.length > MAX_CALL_ID) return failure(400, 'request');
  const id = key(turnId, callId);
  const pending = settings.verdicts.get(id);
  if (!pending) return failure(404, 'request');
  if (settings.options.identify && !sameOwner(pending.owner, owner)) return failure(404, 'request');
  const verdict = parseVerdict(settings, body);
  if (!verdict) return failure(400, 'request');
  settings.verdicts.delete(id);
  pending.resolve(verdict);
  return noContent();
}

/** Register and await a client approval decision for one flagged tool call, bounded by the tool timeout. */
export async function awaitClientApproval(
  settings: HandlerSettings,
  turnId: string,
  callId: string,
  owner: LiveOwner | undefined,
  signal: AbortSignal,
): Promise<boolean> {
  if (signal.aborted) return false;
  const id = key(turnId, callId);
  const waitMs = Math.max(50, settings.limits.toolTimeoutMs - 100);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    return await new Promise<boolean>(resolve => {
      settings.approvals.set(id, { resolve, owner });
      timer = setTimeout(() => resolve(false), waitMs);
      onAbort = () => resolve(false);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  } finally {
    settings.approvals.delete(id);
    clearTimeout(timer);
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

/** `POST {base}/approval-decision`: 204 for the first decision of a pending approval, 404 for unknown/other owner, 400 when malformed. */
export async function approvalDecisionRoute(settings: HandlerSettings, request: Request, owner: LiveOwner | undefined): Promise<Response> {
  const body = await readJsonBody(settings, request);
  if (!isRecord(body)) return failure(400, 'request');
  const { turnId, callId, approved } = body;
  if (typeof turnId !== 'string' || !ID.test(turnId) || typeof callId !== 'string' || !callId || callId.length > MAX_CALL_ID || typeof approved !== 'boolean') {
    return failure(400, 'request');
  }
  const id = key(turnId, callId);
  const pending = settings.approvals.get(id);
  if (!pending) return failure(404, 'request');
  if (settings.options.identify && !sameOwner(pending.owner, owner)) return failure(404, 'request');
  settings.approvals.delete(id);
  pending.resolve(approved);
  return noContent();
}
