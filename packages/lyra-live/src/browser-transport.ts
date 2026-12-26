/**
 * The bring-your-own-key transport: the agent loop runs in the page against the provider the user
 * picked, with the key read from a `LiveKeyStorage` for each turn. The key goes only into that
 * turn's connector, so it reaches the provider's own endpoint and nothing else: tool calls,
 * history appends and events never carry it. The provider connectors load on first use.
 */
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import { buildLiveSystemPrompt, readElementDocsTool, renderDashboardTool } from './dashboard-tools.js';
import type { LiveConnector, LiveModelInfo } from './connector.js';
import { createHistoryRecord, LiveHistoryConflictError, type ConversationStore, type HistoryRecord } from './history.js';
import type { LiveKeyStorage } from './key-storage.js';
import { runAgentTurn, type LiveLimits } from './loop.js';
import { resolvePreset, type LivePresetId, type LiveProviderPreset } from './presets.js';
import { askStore, PAGE_STORE_TIMEOUT_MS, withTimeLimit } from './time-limit.js';
import type { LiveTool } from './tools.js';
import type { LiveCatalogSource, LiveProviderConfig, LiveSendRequest, LiveTransport, LiveTransportConfig } from './transport-types.js';
import type { JsonValue, LiveErrorCode, LiveToolApprovalHandler, LiveUsage, LiveWireEvent } from './types.js';
import { utf8Bytes } from './utf8.js';

/** Options for `browserTransport`. */
export interface BrowserTransportOptions {
  /** Providers offered, first is the default; default `['anthropic', 'openai', 'mistral', 'gemini']`. */
  presets?: LivePresetId[];
  /** Base URL per preset (required for `custom`; overrides a local server's default port). */
  baseUrls?: Partial<Record<LivePresetId, string>>;
  /** The `anthropic-version` header value; required when `anthropic` is offered. */
  anthropicVersion?: string;
  keys: LiveKeyStorage;
  /** Host tools offered besides the dashboard tools, for example `remoteTool`s calling the host. */
  tools?: LiveTool[];
  catalog: LiveCatalogSource;
  /** System prompt; defaults to `buildLiveSystemPrompt(catalog)`. */
  system?: string;
  /** Where finished turns are appended as `byok` records; an append that fails or takes longer than 30 seconds never fails the turn. */
  history?: ConversationStore;
  limits?: LiveLimits;
  /** Host price function; a finite, non-negative result becomes `done.costUsd` and the record's `costUsd`. */
  price?(provider: string, model: string, usage: LiveUsage): number | undefined;
  /**
   * Receives whatever a host tool threw other than a `LiveToolError`, for your console or logs: the
   * model and the reader only see `tool failed`. `tool` is the tool's name; errors it throws are ignored.
   */
  onToolError?(error: unknown, tool: string): void;
  /** Approves or denies host tool calls flagged with `requiresApproval`. */
  approveTool?: LiveToolApprovalHandler;
  /** Surface id of generated views; default `'lyra-live'`. */
  surfaceId?: string;
  /** Fetch used by the provider connectors only. */
  fetch?: typeof fetch;
}

const DEFAULT_PRESETS: LivePresetId[] = ['anthropic', 'openai', 'mistral', 'gemini'];
const RESERVED_TOOLS = new Set(['render_dashboard', 'read_element_docs']);
/** The largest `context` the agent loop accepts; a larger one ends the turn before any request. */
const MAX_CONTEXT_BYTES = 2048;
/** How long a provider may take to list its models. */
const LIST_TIMEOUT_MS = 10_000;
/** The largest tool result, as JSON, that a finished step reports. */
const MAX_RESULT_BYTES = 65_536;

/** An async queue fed by the loop's `onEvent` callback and drained by the transport's iterator. */
function eventQueue<T>() {
  const items: T[] = [];
  let wake: (() => void) | undefined;
  let closed = false;
  const notify = (): void => {
    wake?.();
    wake = undefined;
  };
  return {
    push(item: T): void {
      items.push(item);
      notify();
    },
    close(): void {
      closed = true;
      notify();
    },
    async *drain(): AsyncGenerator<T> {
      for (;;) {
        const item = items.shift();
        if (item !== undefined) yield item;
        else if (closed) return;
        else await new Promise<void>(resolve => { wake = resolve; });
      }
    },
  };
}

function contextText(context: JsonValue | undefined): string | undefined {
  if (context === undefined || context === null) return undefined;
  return typeof context === 'string' ? context : JSON.stringify(context);
}

/** The code of a connector's failure. */
const codeOf = (error: unknown): LiveErrorCode => {
  const code = (error as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? (code as LiveErrorCode) : 'failed';
};

/** A tool result as JSON, or undefined when it is too large to report or not JSON. */
function resultText(output: unknown): string | undefined {
  try {
    const text = JSON.stringify(output ?? null);
    return utf8Bytes(text) <= MAX_RESULT_BYTES ? text : undefined;
  } catch {
    return undefined;
  }
}

type ToolEvent = Extract<LiveWireEvent, { type: 'tool' }>;

/** A call of a host tool between its `running` event and its last one. */
interface RunningCall {
  id: string;
  name: string;
  input: string;
  started?: boolean;
  result?: string | undefined;
}

/**
 * Wraps the host's tools for one turn, so a step that finished well also reports what its tool
 * returned. The loop announces a call and then runs the tool; a run belongs to the announced call
 * with the same input, or to the only one waiting when `validate` rewrote the input.
 */
function reportResults(tools: readonly LiveTool[]): { tools: LiveTool[]; complete(event: ToolEvent): ToolEvent } {
  const calls: RunningCall[] = [];
  const start = (name: string, input: JsonValue): RunningCall | undefined => {
    const waiting = calls.filter(call => call.name === name && !call.started);
    const text = JSON.stringify(input);
    const call = waiting.find(entry => entry.input === text) ?? (waiting.length === 1 ? waiting[0] : undefined);
    if (call) call.started = true;
    return call;
  };
  return {
    tools: tools.map((tool): LiveTool => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      ...(tool.validate ? { validate: input => tool.validate!(input) } : {}),
      ...(tool.requiresApproval !== undefined ? { requiresApproval: tool.requiresApproval } : {}),
      run: async (input, ctx) => {
        const call = start(tool.name, input);
        const output = await tool.run(input, ctx);
        if (call) call.result = resultText(output);
        return output;
      },
    })),
    complete(event) {
      if (event.state === 'running') {
        calls.push({ id: event.id, name: event.name, input: JSON.stringify(event.input ?? null) });
        return event;
      }
      const at = calls.findIndex(call => call.id === event.id);
      const result = at < 0 ? undefined : calls.splice(at, 1)[0]?.result;
      // A copy: the page may change what it is shown, while the model still reads the original.
      return event.state === 'done' && result !== undefined ? { ...event, result: JSON.parse(result) as JsonValue } : event;
    },
  };
}

/**
 * Create a browser transport. Each turn: an unknown provider or a missing model is `request`; a
 * hosted provider without a stored key is `provider-auth` (self-hosted presets run without one, and
 * `config` lists their models only when selected, the first preset by default). A provider that does
 * not list its models within 10 seconds, or refuses to, gets its code as `modelsError`; a turn without
 * a model then ends with that code. A `context` above 2 KiB, the `maxContextBytes` of `config`, is
 * `context-too-large`. Otherwise `runAgentTurn` runs with `usageSource: 'browser'`, the host tools
 * plus `render_dashboard` and `read_element_docs`, and every accepted board is yielded as a
 * `dashboard` event. A host tool's `done` event carries its `result` up to 64 KiB of JSON. With a
 * `history` store, each finished turn except an aborted one is appended as a `byok` record (a
 * failed turn keeps only its prompt); an append that fails, or takes longer than 30 seconds, yields a
 * trailing `{ type: 'status', tool: 'history-failed' }` after the final event (`'history-conflict'`
 * when the store threw `LiveHistoryConflictError`). Appends run one at a time, but the next one does
 * not wait for one that took too long, which may then still be running.
 */
export function browserTransport(o: BrowserTransportOptions): LiveTransport {
  const seenTools = new Set<string>();
  for (const tool of o.tools ?? []) {
    if (RESERVED_TOOLS.has(tool.name) || seenTools.has(tool.name)) {
      throw new TypeError(`Tool name ${tool.name} is reserved or repeated.`);
    }
    seenTools.add(tool.name);
  }
  const presets = (o.presets?.length ? o.presets : DEFAULT_PRESETS).filter((id, i, all) => all.indexOf(id) === i);
  const surfaceId = o.surfaceId ?? 'lyra-live';
  let loaded: { catalog: LyraGenCatalog; system: string } | undefined;
  let revision = 0;
  /** Why a provider's models could not be listed the last time. */
  const listErrors = new Map<string, LiveErrorCode>();
  /** The latest append; the next one waits for it, since the reader may ask again before it ends. */
  let appending: Promise<unknown> = Promise.resolve();

  const target = (id: string): LiveProviderPreset | undefined => {
    if (!presets.includes(id as LivePresetId)) return undefined;
    try {
      return resolvePreset(id as LivePresetId, o.baseUrls?.[id as LivePresetId]);
    } catch {
      return undefined;
    }
  };

  /** The catalog and the prompt written from it, for the first turn that needs them. */
  const dashboards = async (): Promise<NonNullable<typeof loaded>> => {
    if (loaded) return loaded;
    const catalog = typeof o.catalog === 'function' ? await o.catalog() : o.catalog;
    return (loaded ??= { catalog, system: o.system ?? buildLiveSystemPrompt(catalog) });
  };

  const connect = async (preset: LiveProviderPreset): Promise<LiveConnector | LiveErrorCode> => {
    const apiKey = o.keys.get(preset.id);
    if (!apiKey && !preset.selfHosted) return 'provider-auth';
    const { createConnector } = await import('./providers.js');
    try {
      return createConnector(preset, {
        ...(apiKey ? { apiKey } : {}),
        ...(o.anthropicVersion ? { anthropicVersion: o.anthropicVersion } : {}),
        browser: true,
        ...(o.fetch ? { fetch: o.fetch } : {}),
      });
    } catch {
      // A missing base URL or anthropic-version: host configuration, not something the user can fix.
      return 'request';
    }
  };

  // A self-hosted preset is probed only once selected: an idle local endpoint would otherwise log a
  // refused connection whenever the element opens.
  const describe = async (id: LivePresetId, signal: AbortSignal, selected: string | undefined): Promise<LiveProviderConfig | undefined> => {
    const preset = target(id);
    if (!preset) return undefined;
    let models: LiveModelInfo[] = [];
    let modelsError: LiveErrorCode | undefined;
    if (o.keys.get(preset.id) !== null || (preset.selfHosted && selected === preset.id)) {
      const connector = await connect(preset).catch(() => 'failed' as const);
      if (typeof connector === 'string') modelsError = connector;
      else if (connector.listModels) {
        try {
          models = await withTimeLimit(limited => connector.listModels!(limited), signal, LIST_TIMEOUT_MS);
        } catch (error) {
          modelsError = codeOf(error);
        }
      }
    }
    // A read that a later one replaced says nothing about the provider.
    if (!signal.aborted) {
      if (modelsError) listErrors.set(preset.id, modelsError);
      else listErrors.delete(preset.id);
    }
    return {
      id: preset.id,
      label: preset.label,
      models,
      ...(modelsError ? { modelsError } : {}),
      dataLeavesHost: preset.dataLeavesHost,
      keyRequired: !preset.selfHosted,
      ...(preset.keyUrl ? { keyUrl: preset.keyUrl } : {}),
    };
  };

  return {
    mode: 'browser',
    async config(signal: AbortSignal, provider?: string): Promise<LiveTransportConfig> {
      const selected = provider ?? presets[0];
      const providers = (await Promise.all(presets.map(id => describe(id, signal, selected)))).filter((p): p is LiveProviderConfig => p !== undefined);
      return { protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'client', history: o.history !== undefined, ...(providers[0] ? { defaultProvider: providers[0].id } : {}), providers, limits: { maxContextBytes: MAX_CONTEXT_BYTES } };
    },
    async *send(r: LiveSendRequest, signal: AbortSignal): AsyncIterable<LiveWireEvent> {
      const preset = target(r.provider ?? presets[0] ?? '');
      if (!preset || typeof r.model !== 'string' || !r.model.trim()) {
        yield { type: 'error', code: (preset && listErrors.get(preset.id)) ?? 'request' };
        return;
      }
      const context = contextText(r.context);
      if (context !== undefined && utf8Bytes(context) > MAX_CONTEXT_BYTES) {
        yield { type: 'error', code: 'context-too-large' };
        return;
      }
      const connector = await connect(preset).catch(() => 'failed' as const);
      const ready = typeof connector === 'string' ? connector : await dashboards().catch(() => 'failed' as const);
      if (typeof connector === 'string' || typeof ready === 'string') {
        yield { type: 'error', code: typeof connector === 'string' ? connector : 'failed' };
        return;
      }
      const { catalog, system } = ready;
      // The caller's signal stops the turn; so does a consumer that stops iterating early.
      const controller = new AbortController();
      const stop = (): void => controller.abort();
      signal.addEventListener('abort', stop, { once: true });
      if (signal.aborted) stop();
      const queue = eventQueue<LiveWireEvent>();
      const boards: HistoryRecord['dashboards'] = [];
      const toolCalls: HistoryRecord['toolCalls'] = [];
      let reply = '';
      const host = reportResults(o.tools ?? []);
      const tools: LiveTool[] = [
        renderDashboardTool(catalog, { surfaceId, nextRevision: () => revision + 1, onDashboard: d => { revision += 1; boards.push(d); queue.push({ type: 'dashboard', title: d.title, view: d.view }); } }),
        readElementDocsTool(catalog),
        ...host.tools,
      ];
      const turn = runAgentTurn({
        connector,
        model: r.model,
        ...(r.effort ? { effort: r.effort } : {}),
        system,
        history: r.history,
        prompt: r.prompt,
        ...(r.viewContext ? { viewContext: r.viewContext } : {}),
        ...(r.locale ? { locale: r.locale } : {}),
        ...(context === undefined ? {} : { context }),
        tools,
        ...(o.limits ? { limits: o.limits } : {}),
        signal: controller.signal,
        usageSource: 'browser',
        ...(o.price ? { price: o.price } : {}),
        ...(o.onToolError ? { onToolError: o.onToolError.bind(o) } : {}),
        ...(o.approveTool ? { approveTool: o.approveTool } : {}),
        onEvent: event => {
          if (event.type === 'text') reply += event.text;
          if (event.type === 'tool' && event.state !== 'running') toolCalls.push({ name: event.name, input: event.input ?? null, isError: event.state === 'error' });
          queue.push(event.type === 'tool' ? host.complete(event) : event);
        },
      }).finally(() => queue.close());
      try {
        yield* queue.drain();
        const result = await turn;
        if (!o.history || result.error === 'aborted') return;
        const ok = result.ok;
        const outcome: 'ok' | 'error' | 'refusal' = ok ? 'ok' : result.error === 'refusal' ? 'refusal' : 'error';
        // A plain object (not a literal argument), so the record fields compile whether or not the
        // installed HistoryRecord already declares outcome, errorCode and costUsd.
        const fields = {
          conversationId: r.conversationId ?? crypto.randomUUID(),
          mode: 'byok' as const,
          provider: preset.id,
          model: r.model,
          prompt: r.prompt,
          reply: ok ? reply : '',
          dashboards: ok ? boards : [],
          toolCalls: ok ? toolCalls : [],
          usage: result.usage,
          usageSource: 'browser' as const,
          outcome,
          ...(ok ? {} : { errorCode: result.error ?? 'failed' }),
          ...(result.costUsd === undefined ? {} : { costUsd: result.costUsd }),
        };
        const record = createHistoryRecord(fields);
        const store = o.history;
        const append = appending.then(() => askStore(() => store.append(record), PAGE_STORE_TIMEOUT_MS));
        appending = append.catch(() => undefined);
        try {
          await append;
        } catch (error) {
          yield { type: 'status', tool: error instanceof LiveHistoryConflictError ? 'history-conflict' : 'history-failed' };
        }
      } finally {
        signal.removeEventListener('abort', stop);
        controller.abort();
      }
    },
  };
}
