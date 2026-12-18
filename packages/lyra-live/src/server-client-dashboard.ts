/**
 * Client-side dashboard validation (`dashboardValidation: 'client'`): the `render_dashboard` tool
 * emits a `dashboard-candidate` event and waits for the element's verdict on
 * `POST {base}/dashboard-result`, then turns it into the tool result the model sees. The first
 * verdict for a call wins; a repeated, late or unknown one is 404 `request`, and every pending
 * candidate is dropped when its stream ends.
 */
import { describeDashboardInputOutcome, type LyraGenDashboardInputResult } from '@aceshooting/lyra-gen/dashboard-input.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';
import type { LyraGenView } from '@aceshooting/lyra-gen/types.js';
import { renderDashboardTool, type DashboardToolResult } from './dashboard-tools.js';
import { failure, isRecord, noContent, readJsonBody } from './server-http.js';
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
  const shape = renderDashboardTool(settings.options.catalog, { surfaceId: settings.surfaceId, onDashboard: () => undefined, nextRevision: () => 0 });
  const waitMs = Math.max(50, settings.limits.toolTimeoutMs - 100);
  return defineTool({
    ...shape,
    async run(input, ctx) {
      const callId = turn.claim(input);
      if (!callId || !isRecord(input)) throw new LiveToolError('render_dashboard could not be matched to its call; call it again.');
      const board = typeof input['board'] === 'string' ? parseBoard(input['board']) : input['board'];
      if (!isRecord(board)) throw new LiveToolError('board must be an object with id, type "board" and children.');
      const revision = turn.nextRevision();
      const id = key(turn.turnId, callId);
      let timer: ReturnType<typeof setTimeout> | undefined;
      let onAbort: (() => void) | undefined;
      try {
        const verdict = await new Promise<DashboardVerdict | undefined>(resolve => {
          settings.verdicts.set(id, resolve);
          timer = setTimeout(() => resolve(undefined), waitMs);
          onAbort = () => resolve(undefined);
          ctx.signal.addEventListener('abort', onAbort, { once: true });
          turn.emit({ type: 'dashboard-candidate', turnId: turn.turnId, callId, title: String(input['title']), board: board as JsonValue, revision });
        });
        if (!verdict) throw new LiveToolError(TIMED_OUT);
        const outcome = verdictOutcome(verdict);
        if (outcome.isError) throw new LiveToolError(outcome.text);
        if (verdict.ok) turn.accept({ title: String(input['title']).trim(), view: verdict.view ?? null }, revision);
        return outcome.text;
      } finally {
        settings.verdicts.delete(id);
        clearTimeout(timer);
        if (onAbort) ctx.signal.removeEventListener('abort', onAbort);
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
export async function dashboardResultRoute(settings: HandlerSettings, request: Request): Promise<Response> {
  const body = await readJsonBody(settings, request);
  if (!isRecord(body)) return failure(400, 'request');
  const { turnId, callId } = body;
  if (typeof turnId !== 'string' || !ID.test(turnId) || typeof callId !== 'string' || !callId || callId.length > MAX_CALL_ID) return failure(400, 'request');
  const resolve = settings.verdicts.get(key(turnId, callId));
  if (!resolve) return failure(404, 'request');
  const verdict = parseVerdict(settings, body);
  if (!verdict) return failure(400, 'request');
  settings.verdicts.delete(key(turnId, callId));
  resolve(verdict);
  return noContent();
}
