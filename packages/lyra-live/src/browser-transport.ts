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
import type { LiveTool } from './tools.js';
import type { LiveProviderConfig, LiveSendRequest, LiveTransport, LiveTransportConfig } from './transports.js';
import type { JsonValue, LiveErrorCode, LiveUsage, LiveWireEvent } from './types.js';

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
  catalog: LyraGenCatalog;
  /** System prompt; defaults to `buildLiveSystemPrompt(catalog)`. */
  system?: string;
  /** Where finished turns are appended as `byok` records; a failed append never fails the turn. */
  history?: ConversationStore;
  limits?: LiveLimits;
  /** Host price function; a finite, non-negative result becomes `done.costUsd` and the record's `costUsd`. */
  price?(provider: string, model: string, usage: LiveUsage): number | undefined;
  /** Surface id of generated views; default `'lyra-live'`. */
  surfaceId?: string;
  /** Fetch used by the provider connectors only. */
  fetch?: typeof fetch;
}

const DEFAULT_PRESETS: LivePresetId[] = ['anthropic', 'openai', 'mistral', 'gemini'];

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

/**
 * Create a browser transport. Each turn: an unknown provider or a missing model is `request`; a
 * hosted provider without a stored key is `provider-auth` (self-hosted presets run without one, and
 * `config` lists their models only when selected, the first preset by default);
 * then `runAgentTurn` runs with `usageSource: 'browser'`, the host tools plus `render_dashboard`
 * and `read_element_docs`, and every accepted board is yielded as a `dashboard` event. With a
 * `history` store, each finished turn except an aborted one is appended as a `byok` record (a
 * failed turn keeps only its prompt); an append failure yields a trailing
 * `{ type: 'status', tool: 'history-failed' }` after the final event (`'history-conflict'` when the
 * store threw `LiveHistoryConflictError`).
 */
export function browserTransport(o: BrowserTransportOptions): LiveTransport {
  const presets = (o.presets?.length ? o.presets : DEFAULT_PRESETS).filter((id, i, all) => all.indexOf(id) === i);
  const system = o.system ?? buildLiveSystemPrompt(o.catalog);
  const surfaceId = o.surfaceId ?? 'lyra-live';
  let revision = 0;

  const target = (id: string): LiveProviderPreset | undefined => {
    if (!presets.includes(id as LivePresetId)) return undefined;
    try {
      return resolvePreset(id as LivePresetId, o.baseUrls?.[id as LivePresetId]);
    } catch {
      return undefined;
    }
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
    const hasKey = o.keys.get(preset.id) !== null;
    const connector = hasKey || (preset.selfHosted && selected === preset.id) ? await connect(preset).catch(() => 'failed' as const) : 'provider-auth';
    if (typeof connector !== 'string' && connector.listModels) {
      try {
        models = await connector.listModels(signal);
      } catch {
        models = [];
      }
    }
    return {
      id: preset.id,
      label: preset.label,
      models,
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
      return { protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'client', history: o.history !== undefined, ...(providers[0] ? { defaultProvider: providers[0].id } : {}), providers };
    },
    async *send(r: LiveSendRequest, signal: AbortSignal): AsyncIterable<LiveWireEvent> {
      const preset = target(r.provider ?? presets[0] ?? '');
      if (!preset || typeof r.model !== 'string' || !r.model.trim()) {
        yield { type: 'error', code: 'request' };
        return;
      }
      const connector = await connect(preset).catch(() => 'failed' as const);
      if (typeof connector === 'string') {
        yield { type: 'error', code: connector };
        return;
      }
      // The caller's signal stops the turn; so does a consumer that stops iterating early.
      const controller = new AbortController();
      const stop = (): void => controller.abort();
      signal.addEventListener('abort', stop, { once: true });
      if (signal.aborted) stop();
      const queue = eventQueue<LiveWireEvent>();
      const dashboards: HistoryRecord['dashboards'] = [];
      const toolCalls: HistoryRecord['toolCalls'] = [];
      let reply = '';
      const tools: LiveTool[] = [
        renderDashboardTool(o.catalog, { surfaceId, nextRevision: () => revision + 1, onDashboard: d => { revision += 1; dashboards.push(d); queue.push({ type: 'dashboard', title: d.title, view: d.view }); } }),
        readElementDocsTool(o.catalog),
        ...(o.tools ?? []),
      ];
      const context = contextText(r.context);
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
        onEvent: event => {
          if (event.type === 'text') reply += event.text;
          if (event.type === 'tool' && event.state !== 'running') toolCalls.push({ name: event.name, input: event.input ?? null, isError: event.state === 'error' });
          queue.push(event);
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
          dashboards: ok ? dashboards : [],
          toolCalls: ok ? toolCalls : [],
          usage: result.usage,
          usageSource: 'browser' as const,
          outcome,
          ...(ok ? {} : { errorCode: result.error ?? 'failed' }),
          ...(result.costUsd === undefined ? {} : { costUsd: result.costUsd }),
        };
        const record = createHistoryRecord(fields);
        try {
          await o.history.append(record);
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
