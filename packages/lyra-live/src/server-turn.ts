/**
 * One streamed chat turn: the NDJSON body that runs the stateless agent loop with the dashboard,
 * docs and host tools, maps its events onto the wire (`start` first, then the loop's events, then
 * exactly one `done` or `error`), saves a stateful conversation before `done`, and stores and
 * reports the finished turn.
 */
import type { LiveConnector } from './connector.js';
import { renderDashboardTool, type DashboardToolResult } from './dashboard-tools.js';
import { validateHistoryRecord, type HistoryRecord, type LiveOwner } from './history.js';
import { runAgentTurn } from './loop.js';
import { encodeNdjson } from './ndjson.js';
import type { ChatRequest } from './server-chat-request.js';
import { candidateTool } from './server-client-dashboard.js';
import type { HandlerSettings, LiveTurnReport } from './server-options.js';
import type { LiveTool } from './tools.js';
import type { JsonValue, LiveErrorCode, LiveUsage, LiveWireEvent } from './types.js';

const MAX_RECORD_PROMPT = 4000;
const MAX_RECORD_REPLY = 65536;
const MAX_RECORD_DASHBOARDS = 8;
const MAX_RECORD_TOOL_CALLS = 32;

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

/** Fit a record into the history bounds: drop tool inputs, then dashboards, before giving up. */
function fitRecord(settings: HandlerSettings, record: HistoryRecord): HistoryRecord | undefined {
  const attempts: HistoryRecord[] = [
    record,
    { ...record, toolCalls: record.toolCalls.map(call => ({ ...call, input: null })) },
    { ...record, toolCalls: record.toolCalls.map(call => ({ ...call, input: null })), dashboards: [] },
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

/** What the route resolved before the turn: host context, limiter grant, owner and per-turn options. */
export interface TurnExtras {
  context?: string;
  /** Turns left as the rate limiter reported them. */
  turnsLeft?: number;
  owner?: LiveOwner;
  serverTools?: boolean;
  /** The limiter's release; called once when the stream ends. */
  release?: () => void;
}

/** Store the turn's record; true when stored. Host failures here never reach the client. */
async function storeTurn(settings: HandlerSettings, chat: ChatRequest, turnId: string, trace: TurnTrace, report: LiveTurnReport): Promise<boolean> {
  const { store } = settings.options;
  if (store) {
    const ok = report.outcome === 'ok';
    const record = fitRecord(settings, {
      id: turnId,
      conversationId: chat.conversationId,
      createdAt: new Date().toISOString(),
      mode: 'hosted',
      provider: chat.provider.id,
      model: chat.model,
      prompt: chat.prompt.slice(0, MAX_RECORD_PROMPT),
      reply: ok ? trace.reply.slice(0, MAX_RECORD_REPLY) : '',
      dashboards: ok ? trace.dashboards.slice(-MAX_RECORD_DASHBOARDS) : [],
      toolCalls: ok ? trace.toolCalls.slice(0, MAX_RECORD_TOOL_CALLS) : [],
      usage: report.usage,
      usageSource: 'provider',
      outcome: report.outcome,
      ...(report.errorCode === undefined ? {} : { errorCode: report.errorCode }),
      ...(report.costUsd === undefined ? {} : { costUsd: report.costUsd }),
    });
    if (!record) return false;
    try {
      await store.append(record, report.owner === undefined ? {} : { owner: report.owner });
      return true;
    } catch {
      // Reported to the client as done.saved false; the cause is the host's to observe.
      return false;
    }
  }
  return false;
}

/** Report the finished turn; errors `onTurn` throws are ignored. */
function reportTurn(settings: HandlerSettings, report: LiveTurnReport): void {
  const { onTurn } = settings.options;
  try {
    onTurn?.call(settings.options, report);
  } catch {
    // Observability must not affect the turn.
  }
}

/** The NDJSON body of one turn: `start`, the loop's events (plus `dashboard`), then `done` or `error`. */
export function turnStream(settings: HandlerSettings, request: Request, chat: ChatRequest, extras: TurnExtras = {}): ReadableStream<Uint8Array> {
  const { context, owner } = extras;
  const abort = new AbortController();
  let timedOut = false;
  let open = true;
  const stop = () => abort.abort();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (event: LiveWireEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encodeNdjson(event));
        } catch {
          open = false;
        }
      };
      if (request.signal.aborted) abort.abort();
      else request.signal.addEventListener('abort', stop, { once: true });
      const timer = setTimeout(() => {
        timedOut = true;
        abort.abort();
      }, settings.limits.timeoutMs);
      const run = async () => {
        const started = Date.now();
        const turnId = crypto.randomUUID();
        const trace: TurnTrace = { reply: '', dashboards: [], toolCalls: [] };
        const model = counted(chat.provider.connector);
        let revision = chat.revision ?? 0;
        let errorCode: LiveErrorCode | undefined;
        const held: { done?: Extract<LiveWireEvent, { type: 'done' }> } = {};
        // render_dashboard calls announced by their `running` event and not yet matched to a run.
        const running: { id: string; input: string }[] = [];
        emit({ type: 'start', conversationId: chat.conversationId, turnId });
        const dashboard = settings.dashboardValidation === 'client'
          ? candidateTool(settings, {
            turnId,
            emit,
            claim: input => {
              const at = running.findIndex(call => call.input === JSON.stringify(input));
              return at === -1 ? undefined : running.splice(at, 1)[0]?.id;
            },
            nextRevision: () => revision + 1,
            accept: (accepted, next) => {
              revision = next;
              trace.dashboards.push(accepted);
            },
          })
          : renderDashboardTool(settings.options.catalog, {
            surfaceId: settings.surfaceId,
            nextRevision: () => revision + 1,
            ...(settings.options.renderWith ? { renderWith: settings.options.renderWith } : {}),
            onDashboard: accepted => {
              revision += 1;
              trace.dashboards.push({ title: accepted.title, view: accepted.view });
              emit({ type: 'dashboard', title: accepted.title, view: accepted.view, ...(accepted.provisional ? { provisional: true } : {}) });
            },
          });
        const tools: LiveTool[] = [dashboard, settings.docsTool, ...settings.tools.values()];
        const price = settings.options.price;
        const result = await runAgentTurn({
          connector: model.connector,
          model: chat.model,
          system: settings.system,
          history: chat.history,
          prompt: chat.prompt,
          tools,
          limits: settings.limits,
          signal: abort.signal,
          ...(extras.serverTools === false ? { serverTools: false } : {}),
          ...(chat.effort === undefined ? {} : { effort: chat.effort }),
          ...(chat.viewContext === undefined ? {} : { viewContext: chat.viewContext }),
          ...(chat.locale === undefined ? {} : { locale: chat.locale }),
          ...(context === undefined ? {} : { context }),
          ...(price ? { price: (_provider: string, id: string, usage: LiveUsage) => price.call(settings.options, chat.provider.id, id, usage) } : {}),
          onEvent: event => {
            if (event.type === 'text') trace.reply += event.text;
            else if (event.type === 'tool' && event.state === 'running') {
              if (event.name === 'render_dashboard') running.push({ id: event.id, input: JSON.stringify(event.input ?? null) });
            } else if (event.type === 'tool') {
              trace.toolCalls.push({ name: event.name, input: (event.input ?? null) as JsonValue, isError: event.state === 'error' });
            } else if (event.type === 'error') {
              errorCode = timedOut && event.code === 'aborted' ? 'timeout' : event.code;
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
        const transcripts = settings.options.transcripts;
        let ok = result.ok && held.done !== undefined;
        if (ok && transcripts) {
          try {
            await transcripts.save(chat.conversationId, { history: result.history, revision });
          } catch {
            ok = false;
            errorCode = 'failed';
            emit({ type: 'error', code: errorCode });
          }
        }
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
        const saved = await storeTurn(settings, chat, turnId, trace, report);
        if (ok && held.done) {
          const used = result.history.filter(message => message.role === 'user').length;
          const conversationLeft = Math.max(0, settings.limits.maxTurns - used);
          const turnsLeft = extras.turnsLeft === undefined ? conversationLeft : Math.min(extras.turnsLeft, conversationLeft);
          emit({ ...held.done, provider: chat.provider.id, ...(transcripts ? { history: [] } : {}), turnsLeft, ...(settings.options.store ? { saved } : {}) });
        }
        reportTurn(settings, report);
      };
      void run()
        .catch(() => emit({ type: 'error', code: 'failed' }))
        .finally(() => {
          clearTimeout(timer);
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
      abort.abort();
    },
  });
}

