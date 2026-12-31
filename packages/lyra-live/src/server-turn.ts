/**
 * One streamed chat turn: the NDJSON body that runs the stateless agent loop with the dashboard,
 * docs and host tools, maps its events onto the wire (`start` first, then the loop's events, then
 * exactly one `done` or `error`, with empty lines while nothing happens), saves a stateful
 * conversation before `start` when it is new and before `done`, and stores and reports the finished
 * turn.
 */
import { validateView } from '@aceshooting/lyra-gen/runtime.js';
import type { LiveConnector } from './connector.js';
import { claimConversation, type ConversationClaim } from './conversation-claims.js';
import { createServerDashboardPipeline, type DashboardToolResult } from './dashboard-tools.js';
import { validateHistoryRecord, type HistoryRecord, type LiveOwner, type LiveOwnerScope } from './history.js';
import { runAgentTurn, type LiveTurnEndings } from './loop.js';
import { DEFAULT_MAX_LINE_BYTES, encodeNdjson } from './ndjson.js';
import type { LiveRequestExtensions } from './request-extensions.js';
import type { ChatRequest } from './server-chat-request.js';
import { awaitClientApproval, createClientDashboardPipeline } from './server-client-dashboard.js';
import { turnMessages, type HandlerSettings, type LiveTurnReport } from './server-options.js';
import { askStore, invokeSafe } from './time-limit.js';
import type { LiveTool } from './tools.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveMessage, LiveUsage, LiveWireEvent } from './types.js';
import { cutText, utf8Bytes } from './utf8.js';

const MAX_RECORD_PROMPT = 4000;
const MAX_RECORD_REPLY = 65536;
const MAX_RECORD_DASHBOARDS = 8;
const MAX_RECORD_TOOL_CALLS = 32;
/** Silence after which an empty line keeps the connection open; proxies commonly close one after 30 to 60 seconds. */
const IDLE_MS = 15_000;
const EMPTY_LINE = new Uint8Array([0x0a]);

/** Text per line when a longer one is split; even fully escaped (6 bytes for each) it stays under the line limit. */
const TEXT_PIECE = 65_536;

type DoneEvent = Extract<LiveWireEvent, { type: 'done' }>;

const fitsLine = (line: Uint8Array): boolean => line.byteLength - EMPTY_LINE.byteLength <= DEFAULT_MAX_LINE_BYTES;

/**
 * The lines that carry `event`, none longer than clients accept, since they skip a longer one without a word:
 * long text is split and a tool step goes without its input. Empty when the event cannot be sent.
 */
function wireLines(event: LiveWireEvent): Uint8Array[] {
  const whole = encodeNdjson(event);
  if (fitsLine(whole)) return [whole];
  if (event.type === 'text') {
    const lines: Uint8Array[] = [];
    for (let start = 0; start < event.text.length;) {
      const text = cutText(event.text.slice(start, start + TEXT_PIECE + 1), TEXT_PIECE);
      lines.push(encodeNdjson({ type: 'text', text }));
      start += text.length;
    }
    return lines;
  }
  if (event.type === 'tool') {
    if (event.result !== undefined) {
      const withoutResult = { ...event };
      delete withoutResult.result;
      const line = encodeNdjson(withoutResult);
      if (fitsLine(line)) return [line];
    }
    const step = { ...event };
    delete step.result;
    delete step.input;
    const line = encodeNdjson(step);
    if (fitsLine(line)) return [line];
  }
  return [];
}

/** Wrap a connector to count model calls for the turn report. */
function counted(connector: LiveConnector): { connector: LiveConnector; rounds: () => number } {
  let rounds = 0;
  return {
    rounds: () => rounds,
    connector: {
      provider: connector.provider,
      stream(req, signal) {
        rounds += 1;
        return connector.stream(req, signal);
      },
    },
  };
}

/** Fit a record into the history bounds: keep strictly valid dashboards, drop tool inputs, then dashboards, before giving up. What it drops marks the record `truncated`. */
function fitRecord(settings: HandlerSettings, record: HistoryRecord): HistoryRecord | undefined {
  const validDashboards = record.dashboards.filter(entry => validateView(entry.view, settings.options.catalog).ok);
  const filtered = validDashboards.length === record.dashboards.length ? record : { ...record, dashboards: validDashboards, truncated: true };
  const stripped = { ...filtered, toolCalls: filtered.toolCalls.map(call => ({ ...call, input: null })), truncated: true };
  const attempts: HistoryRecord[] = [
    filtered,
    stripped,
    { ...stripped, dashboards: [] },
  ];
  for (const attempt of attempts) {
    const checked = validateHistoryRecord(attempt, settings.options.catalog);
    if (checked.ok) return checked.value;
  }
  return undefined;
}

interface TurnTrace {
  reply: string;
  dashboards: DashboardToolResult[];
  toolCalls: HistoryRecord['toolCalls'];
}

/** What the route resolved before the turn: host context, limiter grant, owner, extensions and per-turn options. */
export interface TurnExtras {
  context?: string;
  /** Turns left as the rate limiter reported them. */
  turnsLeft?: number;
  owner?: LiveOwner;
  /** Trusted server-side request extensions from middleware and/or `authorize`. */
  extensions?: LiveRequestExtensions;
  /** The caller's scope for `transcripts`, with an `identify` hook. */
  scope?: LiveOwnerScope;
  serverTools?: boolean;
  /** The claim on a stateful conversation; given back when the turn is stored. */
  claim?: ConversationClaim;
  /** The limiter's release; called once when the stream ends. */
  release?: () => void;
}

/** Store the turn's record; true when stored. Host failures here never reach the client. */
async function storeTurn(settings: HandlerSettings, chat: ChatRequest, turnId: string, trace: TurnTrace, report: LiveTurnReport, claimed: (work: Promise<void>) => Promise<void>): Promise<boolean> {
  const { store } = settings.options;
  if (store) {
    const ok = report.outcome === 'ok';
    const truncated = chat.prompt.length > MAX_RECORD_PROMPT || (ok
      && (trace.reply.length > MAX_RECORD_REPLY || trace.dashboards.length > MAX_RECORD_DASHBOARDS || trace.toolCalls.length > MAX_RECORD_TOOL_CALLS));
    const record = fitRecord(settings, {
      id: turnId,
      conversationId: chat.conversationId,
      createdAt: new Date().toISOString(),
      mode: 'hosted',
      provider: chat.provider.id,
      model: chat.model,
      prompt: cutText(chat.prompt, MAX_RECORD_PROMPT),
      reply: ok ? cutText(trace.reply, MAX_RECORD_REPLY) : '',
      dashboards: ok ? trace.dashboards.slice(-MAX_RECORD_DASHBOARDS) : [],
      toolCalls: ok ? trace.toolCalls.slice(0, MAX_RECORD_TOOL_CALLS) : [],
      usage: report.usage,
      usageSource: 'provider',
      outcome: report.outcome,
      ...(report.errorCode === undefined ? {} : { errorCode: report.errorCode }),
      ...(report.costUsd === undefined ? {} : { costUsd: report.costUsd }),
      ...(truncated ? { truncated } : {}),
    });
    if (!record) return false;
    try {
      await askStore(() => claimed(store.append(record, report.owner === undefined ? {} : { owner: report.owner })));
      return true;
    } catch {
      // Reported to the client as done.saved false; the cause is the host's to observe.
      return false;
    }
  }
  return false;
}

/**
 * How many more turns this conversation may take: the least of what the limiter reported, `maxTurns`
 * and, for a history the client sends back, the turns that surely fit under `maxMessages`; none when
 * the smallest next question, sent like this one but with that history, is over `maxBodyBytes`.
 */
function remainingTurns(settings: HandlerSettings, chat: ChatRequest, history: readonly LiveMessage[], limiter: number | undefined): number {
  const { limits } = settings;
  if (!settings.options.transcripts) {
    // The envelope already counts the brackets of the history.
    if (chat.envelopeBytes + utf8Bytes(JSON.stringify(history)) - 2 > limits.maxBodyBytes) return 0;
  }
  const used = history.filter(message => message.role === 'user').length;
  const room = limits.maxMessages - history.length;
  // A history of exactly maxMessages is accepted once more; each turn before that may take a full turn's messages.
  const fitting = settings.options.transcripts ? Infinity : room < 0 ? 0 : 1 + Math.floor(room / turnMessages(limits));
  return Math.max(0, Math.min(limiter ?? Infinity, limits.maxTurns - used, fitting));
}

function effectiveLightEffort(
  light: LiveEffort | undefined,
  offeredEfforts: readonly LiveEffort[],
  providerDefaultEffort: LiveEffort | undefined,
): LiveEffort | undefined {
  if (light === undefined) return undefined;
  const allowed = offeredEfforts.length === 0 ? providerDefaultEffort !== undefined : offeredEfforts.includes(light);
  return allowed ? light : undefined;
}

function withAllowedLightEffort<T extends { lightEffort?: LiveEffort }>(
  cfg: T,
  offeredEfforts: readonly LiveEffort[],
  providerDefaultEffort: LiveEffort | undefined,
): T {
  const { lightEffort, ...rest } = cfg;
  const allowed = effectiveLightEffort(lightEffort, offeredEfforts, providerDefaultEffort);
  return (allowed === undefined ? rest : { ...rest, lightEffort: allowed }) as T;
}

function effectiveTurnEndings(
  endings: LiveTurnEndings | undefined,
  offeredEfforts: readonly LiveEffort[],
  providerDefaultEffort: LiveEffort | undefined,
): LiveTurnEndings | undefined {
  if (!endings) return undefined;
  return {
    ...(endings.wrapUp ? { wrapUp: withAllowedLightEffort(endings.wrapUp, offeredEfforts, providerDefaultEffort) } : {}),
    ...(endings.drawReminder ? { drawReminder: withAllowedLightEffort(endings.drawReminder, offeredEfforts, providerDefaultEffort) } : {}),
    ...(endings.preserveAcceptedDashboard === undefined ? {} : { preserveAcceptedDashboard: endings.preserveAcceptedDashboard }),
  };
}

/** Report the finished turn; synchronous throws and rejected promises from `onTurn` are ignored. */
function reportTurn(settings: HandlerSettings, report: LiveTurnReport): void {
  const { onTurn } = settings.options;
  invokeSafe(() => onTurn?.call(settings.options, report));
}

/** The NDJSON body of one turn: `start`, the loop's events (plus `dashboard`), then `done` or `error`. */
export function turnStream(settings: HandlerSettings, request: Request, chat: ChatRequest, extras: TurnExtras = {}): ReadableStream<Uint8Array> {
  const { context, owner, scope } = extras;
  let { claim } = extras;
  const claimed = <T>(work: Promise<T>): Promise<T> => claim?.during(work) ?? work;
  const abort = new AbortController();
  let timedOut = false;
  let open = true;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const stop = () => abort.abort();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (bytes: Uint8Array) => {
        if (!open) return;
        try {
          controller.enqueue(bytes);
        } catch {
          open = false;
        }
      };
      // Clients skip empty lines, so one after each silence only tells proxies that the turn goes on.
      const keepAlive = () => {
        clearTimeout(idle);
        if (!open || timedOut) return;
        idle = setTimeout(() => {
          write(EMPTY_LINE);
          keepAlive();
        }, IDLE_MS);
      };
      /** Send an event; false when it is too large for a line. */
      const emit = (event: LiveWireEvent): boolean => {
        if (!open) return true;
        const lines = wireLines(event);
        for (const line of lines) write(line);
        if (event.type === 'done' || event.type === 'error') clearTimeout(idle);
        else keepAlive();
        return lines.length > 0;
      };
      if (request.signal.aborted) abort.abort();
      else request.signal.addEventListener('abort', stop, { once: true });
      const timer = setTimeout(() => {
        timedOut = true;
        clearTimeout(idle);
        abort.abort();
      }, settings.limits.timeoutMs);
      keepAlive();
      const run = async () => {
        const started = Date.now();
        const turnId = crypto.randomUUID();
        const trace: TurnTrace = { reply: '', dashboards: [], toolCalls: [] };
        const model = counted(chat.provider.connector);
        const { onToolError, transcripts } = settings.options;
        let revision = chat.revision ?? 0;
        let errorCode: LiveErrorCode | undefined;
        const held: { done?: DoneEvent } = {};
        // Tool calls whose approval request was too large to send: nobody can answer it.
        const unasked = new Set<string>();
        // render_dashboard calls announced by their `running` event and not yet matched to a run.
        const running: { id: string; input: string }[] = [];
        if (transcripts && chat.isNew) {
          // The client keeps the id from `start`, so it must load even when this first turn fails or is stopped.
          try {
            await askStore(() => claimed(transcripts.save(chat.conversationId, { history: [], revision: 0 }, scope)));
          } catch {
            // The save at the end of the turn decides whether a failing store ends it. It uses a new id, as
            // this empty save may still arrive and would replace the finished conversation.
            chat.conversationId = crypto.randomUUID();
            claim?.release();
            claim = await claimConversation(settings, chat.conversationId, scope);
          }
        }
        emit({ type: 'start', conversationId: chat.conversationId, turnId });
        const dashboardPipeline = settings.dashboardValidation === 'client'
          ? createClientDashboardPipeline(settings, {
            turnId,
            emit,
            claim: input => {
              const at = running.findIndex(call => call.input === JSON.stringify(input));
              return at === -1 ? undefined : running.splice(at, 1)[0]!.id;
            },
            nextRevision: () => revision + 1,
            accept: (accepted, next) => {
              revision = next;
              trace.dashboards.push(accepted);
            },
          })
          : createServerDashboardPipeline(settings.options.catalog, {
            surfaceId: settings.surfaceId,
            nextRevision: () => revision + 1,
            ...(settings.options.renderWith ? { renderWith: settings.options.renderWith } : {}),
            ...(settings.options.checkDashboard ? { checkDashboard: settings.options.checkDashboard } : {}),
            ...(onToolError ? { onToolError: onToolError.bind(settings.options) } : {}),
            onDashboard: accepted => {
              revision += 1;
              const wireView = accepted.storable!;
              trace.dashboards.push({ title: accepted.title, view: wireView });
              emit({ type: 'dashboard', title: accepted.title, view: wireView, ...(accepted.provisional ? { provisional: true } : {}) });
            },
          });
        const tools: LiveTool[] = [dashboardPipeline.tool, settings.docsTool, ...settings.tools.values()];
        const price = settings.options.price;
        const hasApprovalTools = [...settings.tools.values()].some(tool => tool.requiresApproval !== undefined);
        const approveTool = settings.options.approveTool
          ? settings.options.approveTool.bind(settings.options)
          : hasApprovalTools
            ? (req: { callId: string }, signal: AbortSignal) => unasked.has(req.callId) ? Promise.resolve(false) : awaitClientApproval(settings, turnId, req.callId, owner, signal)
            : undefined;
        const turnEndings = effectiveTurnEndings(settings.options.turnEndings, chat.offeredEfforts, chat.provider.defaultEffort);
        const turnLimits = chat.provider.maxTokens === undefined
          ? settings.limits
          : { ...settings.limits, maxTokens: chat.provider.maxTokens };
        const result = await runAgentTurn({
          connector: model.connector,
          model: chat.model,
          system: settings.system,
          history: chat.history,
          prompt: chat.prompt,
          tools,
          limits: turnLimits,
          ...(turnEndings ? { turnEndings } : {}),
          turnDeadlineMs: started + settings.limits.timeoutMs,
          acceptedDashboards: () => trace.dashboards.length,
          renderDashboardTimeoutMs: Math.max(settings.limits.toolTimeoutMs, settings.limits.dashboardVerdictTimeoutMs + 100),
          promptCacheKey: chat.conversationId,
          signal: abort.signal,
          ...(settings.options.reasoning ? { reasoning: settings.options.reasoning } : {}),
          ...(extras.serverTools === false ? { serverTools: false } : {}),
          ...(chat.effort === undefined ? {} : { effort: chat.effort }),
          ...(chat.viewContext === undefined ? {} : { viewContext: chat.viewContext }),
          ...(chat.locale === undefined ? {} : { locale: chat.locale }),
          ...(chat.context === undefined ? {} : { requestContext: chat.context }),
          ...(context === undefined ? {} : { context }),
          ...(owner === undefined ? {} : { owner }),
          ...(extras.extensions === undefined ? {} : { extensions: extras.extensions }),
          ...(onToolError ? { onToolError: onToolError.bind(settings.options) } : {}),
          onToolDashboard: dashboardPipeline.onToolDashboard,
          ...(approveTool ? { approveTool } : {}),
          ...(price ? { price: (_provider: string, id: string, usage: LiveUsage) => price.call(settings.options, chat.provider.id, id, usage) } : {}),
          onEvent: event => {
            if (event.type === 'text') trace.reply += event.text;
            else if (event.type === 'approval-request') {
              if (!emit({ ...event, turnId })) unasked.add(event.callId);
              return;
            } else if (event.type === 'tool' && event.state === 'running') {
              if (event.name === 'render_dashboard') running.push({ id: event.id, input: JSON.stringify(event.input ?? null) });
            } else if (event.type === 'tool') {
              if (event.name === 'render_dashboard') {
                const at = running.findIndex(call => call.id === event.id);
                if (at !== -1) running.splice(at, 1);
              }
              trace.toolCalls.push({ name: event.name, input: (event.input ?? null) as JsonValue, isError: event.state === 'error' });
            } else if (event.type === 'error') {
              errorCode = timedOut && event.code === 'aborted' ? 'timeout' : event.code as LiveErrorCode;
              emit({ type: 'error', code: errorCode });
              return;
            } else if (event.type === 'done') {
              // Held back until a stateful conversation is saved, so the next turn can find it.
              held.done = event;
              return;
            }
            emit(event);
          },
        });
        const { store } = settings.options;
        // `saved` starts as the longer literal, so the size checked here is the largest the line can have.
        let done: DoneEvent | undefined = result.ok && held.done ? {
          ...held.done,
          provider: chat.provider.id,
          ...(transcripts ? { history: [] } : {}),
          turnsLeft: remainingTurns(settings, chat, result.history, extras.turnsLeft),
          ...(store ? { saved: false } : {}),
        } : undefined;
        const fail = (code: LiveErrorCode) => {
          done = undefined;
          errorCode = code;
          emit({ type: 'error', code });
        };
        if (done && !fitsLine(encodeNdjson(done))) fail('too-large');
        if (done && transcripts) {
          try {
            await askStore(() => claimed(transcripts.save(chat.conversationId, { history: result.history, revision }, scope)));
          } catch {
            fail('failed');
          }
        }
        const ok = done !== undefined;
        const outcome = ok ? 'ok' : errorCode === 'refusal' ? 'refusal' : 'error';
        const report: LiveTurnReport = {
          provider: chat.provider.id,
          model: chat.model,
          conversationId: chat.conversationId,
          usage: result.usage,
          ms: Date.now() - started,
          rounds: model.rounds(),
          outcome,
          ...(errorCode === undefined ? {} : { errorCode }),
          ...(result.costUsd === undefined ? {} : { costUsd: result.costUsd }),
          ...(owner === undefined ? {} : { owner }),
          ...(result.refusalCategory === undefined ? {} : { refusalCategory: result.refusalCategory }),
        };
        // Stored before done, so done.saved is true only for a record the store accepted.
        const saved = await storeTurn(settings, chat, turnId, trace, report, claimed);
        if (done) emit({ ...done, ...(store ? { saved } : {}) });
        reportTurn(settings, report);
      };
      void run()
        .catch(() => emit({ type: 'error', code: 'failed' }))
        .finally(() => {
          clearTimeout(timer);
          clearTimeout(idle);
          claim?.release();
          extras.release?.();
          request.signal.removeEventListener('abort', stop);
          if (open) {
            open = false;
            controller.close();
          }
        });
    },
    cancel() {
      open = false;
      clearTimeout(idle);
      abort.abort();
    },
  });
}

