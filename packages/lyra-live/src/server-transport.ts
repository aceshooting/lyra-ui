/**
 * The hosted transport: a `lyra-live/1` server (the `createLiveChatHandler` reference or any other
 * backend speaking the protocol) holds the provider keys and runs the turn. This side reads
 * `GET {base}/config`, posts each turn to `POST {base}/chat` and reads the NDJSON event stream.
 * For a server declaring `dashboardValidation: 'client'` it validates each `dashboard-candidate`
 * with lyra-gen (whose validator starts to load with the first turn) and posts the verdict to
 * `POST {base}/dashboard-result`.
 */
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import type { LiveModelInfo } from './connector.js';
import { readNdjson } from './ndjson.js';
import { orAborted } from './time-limit.js';
import type { LiveCatalogSource, LiveProviderConfig, LiveSendRequest, LiveTransport, LiveTransportConfig } from './transport-types.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveToolApprovalHandler, LiveWireEvent } from './types.js';
import { withoutTrailingSlashes } from './url-path.js';
import { cutText, MAX_CONFIG_BYTES, readBoundedResponseText, statusErrorCode, utf8Bytes } from './utf8.js';

/** Options for `serverTransport`. */
export interface ServerTransportOptions {
  /** The protocol base URL, for example `/api/assistant`; routes hang off it. */
  url: string;
  fetch?: typeof fetch;
  /** Credentials mode for every request; default `'same-origin'` (session cookies). */
  credentials?: RequestCredentials;
  /** Catalog for client-side dashboard validation; required when the server declares `dashboardValidation: 'client'`. */
  catalog?: LiveCatalogSource;
  /** Surface id of validated views; default `'lyra-live'`. */
  surfaceId?: string;
  /** Longest NDJSON line in bytes; longer lines are skipped. Default 524288 (512 KiB). */
  maxLineBytes?: number;
  /** Approves or denies server tool calls that emit `approval-request` events. */
  approveTool?: LiveToolApprovalHandler;
}

/** A transport failure outside a turn, such as `config()` before login (`code: 'unauthorized'`). */
export class LiveTransportError extends Error {
  constructor(readonly code: LiveErrorCode, readonly status?: number) {
    super(status === undefined ? `transport request failed (${code})` : `transport request failed (${code}, ${status})`);
    this.name = 'LiveTransportError';
  }
}

const CODE = /^[a-z][a-z0-9-]{0,47}$/u;
const EFFORTS: readonly LiveEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const EVENT_TYPES = new Set(['text', 'reasoning', 'status', 'dashboard', 'start', 'tool', 'approval-request', 'approval-decision', 'dashboard-candidate', 'done', 'error']);
const TOOL_STATES: ReadonlySet<unknown> = new Set(['running', 'done', 'error']);
const MAX_LIST = 16;
const TAG = /^[a-z][a-z0-9-]{0,31}$/u;
const DEFAULT_MAX_CONTEXT_BYTES = 4096;
const MAX_ERROR_BYTES = 65_536;

type Validator = typeof import('@aceshooting/lyra-gen/dashboard-input.js');

/** What this side found about one `dashboard-candidate`: the verdict for the server and the event to show, if accepted. */
interface CheckedBoard {
  verdict: Record<string, JsonValue>;
  shown?: LiveWireEvent;
}

/** A `dashboard-candidate` of the running turn. It is shown once the server took the verdict, or closed the call as `done`. */
interface Candidate {
  callId: string;
  checked: Promise<CheckedBoard | undefined>;
  state: 'open' | 'settled';
  shown?: LiveWireEvent | undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

/** Codes match the protocol's `errorCode` shape; hosts may add their own, shown as the generic error unless the element's `errorText` knows them. */
const errorCode = (value: unknown): string | undefined => (typeof value === 'string' && CODE.test(value) ? value : undefined);

const isCount = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Whether a `done` line has what every turn report needs: who answered, why it stopped, and usable token counts. */
function isComplete(done: Record<string, unknown>): boolean {
  const { provider, model, stopReason, usage, usageSource } = done;
  return isString(provider) && isString(model) && isString(stopReason) && (usageSource === 'provider' || usageSource === 'browser')
    && isRecord(usage) && isCount(usage['input']) && isCount(usage['output'])
    && ['cacheRead', 'cacheWrite', 'cacheWrite1h'].every(key => usage[key] === undefined || isCount(usage[key]));
}

/** The body as a stream an abort ends: cancelling the source settles a pending read even when the server stalls. */
function abortable(body: ReadableStream<Uint8Array>, signal: AbortSignal): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  const stop = (): void => void reader.cancel().catch(() => undefined);
  return new ReadableStream<Uint8Array>({
    start() {
      if (signal.aborted) stop();
      else signal.addEventListener('abort', stop, { once: true });
    },
    async pull(controller) {
      if (signal.aborted) {
        signal.removeEventListener('abort', stop);
        void reader.cancel().catch(() => undefined);
        controller.close();
        return;
      }
      try {
        const { done, value } = await reader.read();
        if (done) {
          signal.removeEventListener('abort', stop);
          controller.close();
        } else controller.enqueue(value);
      } catch (error) {
        signal.removeEventListener('abort', stop);
        throw error;
      }
    },
    async cancel() {
      signal.removeEventListener('abort', stop);
      await reader.cancel().catch(() => undefined);
    },
  });
}

function models(value: unknown): LiveModelInfo[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): LiveModelInfo[] => {
    if (isString(entry)) return [{ id: entry, label: entry }];
    if (!isRecord(entry) || !isString(entry['id'])) return [];
    const efforts = Array.isArray(entry['efforts']) ? entry['efforts'].filter((e): e is LiveEffort => EFFORTS.includes(e as LiveEffort)) : undefined;
    const tags = Array.isArray(entry['tags']) ? entry['tags'].filter((tag): tag is string => typeof tag === 'string' && TAG.test(tag)).slice(0, 8) : [];
    return [{ id: entry['id'], label: isString(entry['label']) ? entry['label'] : entry['id'], ...(efforts ? { efforts } : {}), ...(tags.length ? { tags } : {}) }];
  });
}

/** Admit a `/config` body, dropping malformed providers; never copies unknown fields. */
function parseConfig(body: unknown): LiveTransportConfig {
  if (!isRecord(body) || body['protocol'] !== 'lyra-live/1') throw new LiveTransportError('failed');
  const providers = (Array.isArray(body['providers']) ? body['providers'] : []).flatMap((entry): LiveProviderConfig[] => {
    if (!isRecord(entry) || !isString(entry['id'])) return [];
    const efforts = Array.isArray(entry['efforts']) ? entry['efforts'].filter((e): e is LiveEffort => EFFORTS.includes(e as LiveEffort)) : undefined;
    const list = models(entry['models']);
    const defaultModel = isString(entry['defaultModel']) && list.some(model => model.id === entry['defaultModel']) ? entry['defaultModel'] : undefined;
    const defaultEffort = EFFORTS.includes(entry['defaultEffort'] as LiveEffort) ? entry['defaultEffort'] as LiveEffort : undefined;
    return [{
      id: entry['id'],
      label: isString(entry['label']) ? entry['label'] : entry['id'],
      models: list,
      ...(entry['modelsTruncated'] === true ? { modelsTruncated: true } : {}),
      ...(efforts ? { efforts } : {}),
      ...(defaultModel ? { defaultModel } : {}),
      ...(defaultEffort ? { defaultEffort } : {}),
      // Unknown means external: the notice is shown rather than wrongly withheld.
      dataLeavesHost: entry['dataLeavesHost'] !== false,
    }];
  });
  const limits = isRecord(body['limits']) ? body['limits'] : undefined;
  const bound = (key: string): Record<string, number> => {
    const value = limits?.[key];
    return typeof value === 'number' && Number.isInteger(value) && value > 0 ? { [key]: value } : {};
  };
  return {
    protocol: 'lyra-live/1',
    stateful: body['stateful'] === true,
    dashboardValidation: body['dashboardValidation'] === 'client' ? 'client' : 'server',
    ...(typeof body['history'] === 'boolean' ? { history: body['history'] } : {}),
    ...(isString(body['defaultProvider']) ? { defaultProvider: body['defaultProvider'] } : {}),
    providers,
    ...(limits ? { limits: { ...bound('maxPromptChars'), ...bound('maxMessages'), ...bound('maxBodyBytes'), ...bound('maxTurns'), ...bound('maxContextBytes'), ...bound('directToolTimeoutMs') } } : {}),
  };
}

/** Admit one stream line as a wire event, or undefined to skip it. */
function admitEvent(value: unknown): LiveWireEvent | undefined {
  if (!isRecord(value) || typeof value['type'] !== 'string' || !EVENT_TYPES.has(value['type'])) return undefined;
  if (value['type'] === 'error') {
    const code = errorCode(value['code']);
    return code ? { type: 'error', code } : undefined;
  }
  if (value['type'] === 'done') {
    if (!isComplete(value)) return undefined;
    // A stateful server omits history; a malformed one is dropped rather than replacing the client's.
    if (value['history'] !== undefined && !Array.isArray(value['history'])) {
      const rest: Record<string, unknown> = { ...value };
      delete rest['history'];
      return rest as unknown as LiveWireEvent;
    }
    return value as unknown as LiveWireEvent;
  }
  if ((value['type'] === 'text' || value['type'] === 'reasoning') && typeof value['text'] !== 'string') return undefined;
  if (value['type'] === 'tool' && (!isString(value['id']) || !isString(value['name']) || !TOOL_STATES.has(value['state']))) return undefined;
  if (value['type'] === 'dashboard' && !isRecord(value['view'])) return undefined;
  if (value['type'] === 'approval-request' && (!isString(value['callId']) || !isString(value['name']))) return undefined;
  if (value['type'] === 'approval-decision' && (!isString(value['callId']) || typeof value['approved'] !== 'boolean')) return undefined;
  return value as LiveWireEvent;
}

/**
 * Create a server transport. `config()` rejects with a `LiveTransportError` (`unauthorized` on
 * HTTP 401/403). `send()` fetches the configuration once if `config()` was never called, then sends
 * `{ provider, model, effort, prompt, history, conversationId, viewContext, locale, context }`;
 * a stateful server receives no `history`. HTTP 401/403 yields `unauthorized`, another failure
 * the server's `{ error }` code or one derived from the status, never the response text; a stream
 * that ends without `done` or `error` yields `network`.
 */
export function serverTransport(o: ServerTransportOptions): LiveTransport {
  const base = withoutTrailingSlashes(o.url);
  const send = o.fetch ?? ((input, init) => fetch(input, init));
  const credentials = o.credentials ?? 'same-origin';
  const surfaceId = o.surfaceId ?? 'lyra-live';
  let cached: LiveTransportConfig | undefined;
  let validation: Promise<[Validator, LyraGenCatalog | undefined]> | undefined;
  /** What a `dashboard-candidate` needs, kept once loaded. */
  const loadValidation = (): NonNullable<typeof validation> => (validation ??= Promise.all([
    import('@aceshooting/lyra-gen/dashboard-input.js'),
    typeof o.catalog === 'function' ? o.catalog() : o.catalog,
  ]).catch((error: unknown) => {
    validation = undefined;
    throw error;
  }));

  const loadConfig = async (signal: AbortSignal): Promise<LiveTransportConfig> => {
    const response = await send(`${base}/config`, { method: 'GET', headers: { accept: 'application/json' }, credentials, signal });
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new LiveTransportError(statusErrorCode(response.status), response.status);
    }
    const read = await readBoundedResponseText(response, MAX_CONFIG_BYTES);
    let body: unknown;
    if (read.ok) {
      try {
        body = JSON.parse(read.text) as unknown;
      } catch {
        body = undefined;
      }
    }
    cached = parseConfig(body);
    return cached;
  };

  /** Validate a candidate. */
  const check = async (event: Extract<LiveWireEvent, { type: 'dashboard-candidate' }>, signal: AbortSignal): Promise<CheckedBoard | undefined> => {
    const [{ describeDashboardInputOutcome, validateDashboardInput }, catalog] = await loadValidation();
    if (signal.aborted) return undefined;
    const result = catalog
      ? validateDashboardInput(catalog, { title: event.title, board: event.board }, { surfaceId, revision: Number.isSafeInteger(event.revision) && event.revision >= 0 ? event.revision : 0 })
      : { ok: false as const, repairMessage: 'The client has no catalog to validate dashboards against.', diagnostics: [] };
    // Boards with blocking layout warnings are shown; the server still asks the model for the change.
    const outcome = describeDashboardInputOutcome(result, { show: { warnings: true } });
    const accepted = outcome.shown;
    const verdict: Record<string, JsonValue> = { turnId: event.turnId, callId: event.callId, ok: accepted };
    if (result.ok) {
      if (accepted) verdict['view'] = result.storable as unknown as JsonValue;
      if (result.isolated.length) verdict['isolated'] = result.isolated.slice(0, MAX_LIST).map(entry => ({ nodeId: cutText(entry.nodeId, 200), repair: cutText(entry.repair, 1000) }));
      if (result.warnings.length) verdict['warnings'] = result.warnings.slice(0, MAX_LIST).map(w => ({ code: cutText(w.code, 64), message: cutText(w.message, 1000), blocking: w.blocking }));
    } else verdict['repairMessage'] = cutText(result.repairMessage, 4000) || 'Not rendered.';
    return accepted && result.ok
      ? { verdict, shown: { type: 'dashboard', title: result.title, view: result.view as unknown as JsonValue, ...(outcome.provisional ? { provisional: true } : {}) } }
      : { verdict };
  };

  /** Report a verdict; whether the server took it. It refuses one that comes too late. */
  const report = async (verdict: CheckedBoard['verdict'], signal: AbortSignal): Promise<boolean> => {
    const response = await send(`${base}/dashboard-result`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(verdict), credentials, signal });
    void response.body?.cancel().catch(() => undefined);
    return response.ok;
  };

  const respondApproval = async (event: Extract<LiveWireEvent, { type: 'approval-request' }> & { turnId: string }, signal: AbortSignal): Promise<void> => {
    let approved = false;
    if (o.approveTool) {
      try {
        const decision = await orAborted(Promise.resolve(o.approveTool({ turnId: event.turnId, callId: event.callId, name: event.name, args: event.args }, signal)), signal);
        approved = !signal.aborted && decision === true;
      } catch {
        approved = false;
      }
    }
    if (signal.aborted) return;
    try {
      const response = await send(`${base}/approval-decision`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ turnId: event.turnId, callId: event.callId, approved }),
        credentials,
        signal,
      });
      void response.body?.cancel().catch(() => undefined);
    } catch {
      // The server times out the approval wait and reports the outcome on the stream.
    }
  };

  return {
    mode: 'server',
    config: loadConfig,
    async *send(r: LiveSendRequest, signal: AbortSignal): AsyncIterable<LiveWireEvent> {
      let response: Response;
      try {
        const config = cached ?? await loadConfig(signal).catch((error: unknown) => {
          // Without a status, the server answered but does not speak this protocol: ask it nothing else.
          if (error instanceof LiveTransportError && (error.code === 'unauthorized' || error.status === undefined)) throw error;
          return undefined;
        });
        // An oversized context would be refused by the server; fail visibly before sending anything.
        if (r.context !== undefined && utf8Bytes(JSON.stringify(r.context)) > (config?.limits?.maxContextBytes ?? DEFAULT_MAX_CONTEXT_BYTES)) {
          yield { type: 'error', code: 'context-too-large' };
          return;
        }
        // The model needs longer for a board than this takes to load.
        if (config?.dashboardValidation === 'client') void loadValidation().catch(() => undefined);
        const body: Record<string, unknown> = { model: r.model, prompt: r.prompt };
        if (r.conversationId) body['conversationId'] = r.conversationId;
        if (r.provider) body['provider'] = r.provider;
        if (r.effort) body['effort'] = r.effort;
        if (!config?.stateful) body['history'] = r.history;
        if (r.viewContext) body['viewContext'] = r.viewContext;
        if (r.locale) body['locale'] = r.locale;
        if (r.context !== undefined) body['context'] = r.context;
        response = await send(`${base}/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/x-ndjson' },
          body: JSON.stringify(body),
          credentials,
          signal,
        });
      } catch (error) {
        yield { type: 'error', code: signal.aborted ? 'aborted' : error instanceof LiveTransportError ? error.code : 'network' };
        return;
      }
      if (!response.ok || !response.body) {
        let code: string = statusErrorCode(response.status);
        if (code !== 'unauthorized' && (response.headers.get('content-type') ?? '').includes('json')) {
          const read = await readBoundedResponseText(response, MAX_ERROR_BYTES);
          let parsed: unknown;
          if (read.ok) {
            try {
              parsed = JSON.parse(read.text) as unknown;
            } catch {
              parsed = undefined;
            }
          }
          code = (isRecord(parsed) ? errorCode(parsed['error']) : undefined) ?? code;
        } else void response.body?.cancel().catch(() => undefined);
        yield { type: 'error', code };
        return;
      }
      let turnId = '';
      const pendingApprovals = new Map<string, AbortController>();
      const abortApproval = (callId: string): void => {
        const controller = pendingApprovals.get(callId);
        if (!controller) return;
        pendingApprovals.delete(callId);
        controller.abort();
      };
      const abortAllApprovals = (): void => {
        for (const controller of pendingApprovals.values()) controller.abort();
        pendingApprovals.clear();
      };
      // Ends the body and everything still running for this turn, however the turn ends.
      const turn = new AbortController();
      const stopTurn = (): void => turn.abort();
      if (signal.aborted) stopTurn();
      else signal.addEventListener('abort', stopTurn, { once: true });
      const lines = readNdjson(abortable(response.body, turn.signal), { maxLineBytes: o.maxLineBytes })[Symbol.asyncIterator]();
      // Candidates are checked while the stream is read on: the server may give up on one and finish the turn.
      const candidates: Candidate[] = [];
      let wake = (): void => undefined;
      const settle = (entry: Candidate, shown?: LiveWireEvent): void => {
        if (entry.state === 'settled') return;
        entry.state = 'settled';
        entry.shown = shown;
        wake();
      };
      const open = (event: Extract<LiveWireEvent, { type: 'dashboard-candidate' }>): void => {
        const entry: Candidate = { callId: event.callId, checked: check(event, turn.signal), state: 'open' };
        candidates.push(entry);
        void entry.checked
          .then(async board => {
            const taken = board && await report(board.verdict, turn.signal);
            settle(entry, taken ? board.shown : undefined);
          })
          // A lost verdict leaves the outcome to the stream, as does a check that failed.
          .catch(() => undefined);
      };
      /** The boards to show, in the order the server sent them. */
      const boards = function* (): Generator<LiveWireEvent> {
        while (candidates[0]?.state === 'settled') {
          const { shown } = candidates.shift()!;
          if (shown && !signal.aborted) yield shown;
        }
      };
      try {
        let next: Promise<IteratorResult<unknown>> | undefined;
        for (;;) {
          const settled = new Promise<undefined>(resolve => { wake = () => resolve(undefined); });
          yield* boards();
          if (!next) {
            next = lines.next();
            // The reader of this turn may be busy when the connection breaks; the race below reports it.
            void next.catch(() => undefined);
          }
          const step = await Promise.race([next, settled]);
          if (!step) continue;
          next = undefined;
          if (step.done || signal.aborted) break;
          const event = admitEvent(step.value);
          if (!event) continue;
          if (event.type === 'dashboard-candidate') {
            open(event);
            continue;
          }
          if (event.type === 'tool' && event.state !== 'running') {
            const closed = candidates.find(entry => entry.callId === event.id && entry.state === 'open');
            // For `render_dashboard`, `done` proves the server took the verdict even when its HTTP answer is still on the way.
            // For any other host tool, `done` can also follow a soft-failed verdict timeout, so only `error` settles it here.
            if (closed && (event.state === 'error' || event.name === 'render_dashboard')) {
              settle(closed, event.state === 'done' ? (await orAborted(closed.checked, signal).catch(() => undefined))?.shown : undefined);
            }
          }
          if (event.type === 'done' || event.type === 'error') for (const entry of candidates) settle(entry);
          yield* boards();
          if (event.type === 'start' && isString(event.turnId)) turnId = event.turnId;
          if (event.type === 'approval-decision') abortApproval(event.callId);
          // Keep the server's request intact for the approval hook and the decision POST.
          yield event.type === 'approval-request' ? structuredClone(event) : event;
          // The request may leave out the turn that `start` named.
          const askedBy = event.type === 'approval-request' ? event.turnId || turnId : '';
          if (event.type === 'approval-request' && askedBy && !signal.aborted) {
            abortApproval(event.callId);
            const callController = new AbortController();
            const onTurnAbort = (): void => callController.abort();
            signal.addEventListener('abort', onTurnAbort, { once: true });
            pendingApprovals.set(event.callId, callController);
            void respondApproval({ ...event, turnId: askedBy }, callController.signal)
              .catch(() => undefined)
              .finally(() => {
                signal.removeEventListener('abort', onTurnAbort);
                if (pendingApprovals.get(event.callId) === callController) pendingApprovals.delete(event.callId);
              });
            continue;
          }
          if (event.type === 'done' || event.type === 'error') return;
        }
      } catch {
        // A dropped connection; reported below.
      } finally {
        signal.removeEventListener('abort', stopTurn);
        turn.abort();
        void lines.return?.()?.catch(() => undefined);
        abortAllApprovals();
      }
      yield { type: 'error', code: signal.aborted ? 'aborted' : 'network' };
    },
  };
}
