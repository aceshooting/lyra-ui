/** Fakes for the `<lr-live-chat>` browser suites: a scripted-free transport, a provider fetch and a history store. */
import { elementUpdated, oneEvent, waitUntil } from '@open-wc/testing';
import type { ConversationStore, HistoryRecord, HistorySummary } from '@aceshooting/lyra-live/history.js';
import type { LiveSendRequest, LiveTransport, LiveTransportConfig } from '@aceshooting/lyra-live/transports.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.class.js';

/** A fake key, never a real one. */
export const FAKE_KEY = 'test-key-not-real';

/** A transport answering each turn from `turns` (one event list per call, the last repeats) and recording requests. */
export function fakeTransport(o: {
  mode?: LiveTransport['mode'];
  config?: LiveTransportConfig | (() => LiveTransportConfig);
  turns: LiveWireEvent[][];
  /** Called before each turn; may wait on the signal to simulate a slow turn. */
  before?(request: LiveSendRequest, signal: AbortSignal): Promise<void> | void;
}): LiveTransport & { requests: LiveSendRequest[] } {
  const requests: LiveSendRequest[] = [];
  const config = o.config;
  return {
    mode: o.mode ?? 'server',
    requests,
    ...(config ? { config: async () => (typeof config === 'function' ? config() : config) } : {}),
    async *send(request, signal) {
      requests.push(request);
      await o.before?.(request, signal);
      if (signal.aborted) {
        yield { type: 'error', code: 'aborted' };
        return;
      }
      const events = o.turns[Math.min(requests.length - 1, o.turns.length - 1)] ?? [];
      for (const event of events) yield event;
    },
  };
}

/** A `done` event for a turn whose whole reply is `text`. */
export function doneEvent(prompt: string, text: string): Extract<LiveWireEvent, { type: 'done' }> {
  return {
    type: 'done',
    provider: 'fake',
    model: 'model-a',
    usage: { input: 12, output: 34 },
    usageSource: 'provider',
    stopReason: 'end',
    history: [
      { role: 'user', parts: [{ type: 'text', text: prompt }] },
      { role: 'assistant', parts: [{ type: 'text', text }] },
    ],
  };
}

/** A server-like config with one provider and the given models. */
export function serverConfig(models: LiveTransportConfig['providers'][number]['models'], history = false): LiveTransportConfig {
  return {
    protocol: 'lyra-live/1',
    stateful: false,
    dashboardValidation: 'server',
    history,
    providers: [{ id: 'fake', label: 'Fake AI', models, dataLeavesHost: true }],
  };
}

/** A promise a test settles by hand, to hold a configuration, a turn or a store open. */
export function gate(): { opened: Promise<void>; open(): void } {
  let open = (): void => undefined;
  const opened = new Promise<void>(resolve => { open = resolve; });
  return { opened, open };
}

/** Let everything already queued run: several rounds of timers and microtasks. */
export async function settle(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) await new Promise(resolve => setTimeout(resolve));
}

/** An in-memory store recording every appended record. */
export function memoryStore(summaries: HistorySummary[] = [], records: HistoryRecord[] = []): ConversationStore & { appended: HistoryRecord[] } {
  const appended: HistoryRecord[] = [];
  return {
    appended,
    async append(record) { appended.push(record); },
    async list() { return summaries; },
    async read() { return records; },
    async export() { return '[]'; },
    async delete() {},
  };
}

/** OpenAI-compatible SSE text for chunks of `{ choices: [{ delta, finish_reason }] }`. */
export function sse(chunks: unknown[]): string {
  return `${chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('')}data: [DONE]\n\n`;
}

/** A provider SSE stream that answers `text` and stops. */
export function textStream(text: string): string {
  return sse([
    { choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] },
    { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
    { choices: [], usage: { prompt_tokens: 5, completion_tokens: 7 } },
  ]);
}

/** A provider SSE stream that calls tool `name` with `args`. */
export function toolStream(name: string, args: Record<string, unknown>): string {
  return sse([
    { choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ id: 'call_1', index: 0, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: null }] },
    { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] },
  ]);
}

/** One request seen by `providerFetch`. */
export interface SeenRequest { url: string; method: string; headers: Record<string, string>; body: string }

/** A fetch for an OpenAI-compatible provider: `/models` lists `model-a`, `/chat/completions` answers from `streams` in order. */
export function providerFetch(streams: string[]): typeof fetch & { seen: SeenRequest[] } {
  const seen: SeenRequest[] = [];
  let call = 0;
  const fn = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input);
    seen.push({ url, method: init.method ?? 'GET', headers: Object.fromEntries(new Headers(init.headers).entries()), body: typeof init.body === 'string' ? init.body : '' });
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'model-a' }] });
    const body = streams[Math.min(call, streams.length - 1)] ?? textStream('');
    call += 1;
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  return Object.assign(fn, { seen });
}

/** Every shadow root's markup under `root`, concatenated, plus the light DOM. */
export function deepMarkup(root: Element | ShadowRoot): string {
  let out = root instanceof Element ? root.outerHTML : root.innerHTML;
  const walk = (node: ParentNode): void => {
    for (const element of node.querySelectorAll('*')) {
      if (element.shadowRoot) {
        out += element.shadowRoot.innerHTML;
        walk(element.shadowRoot);
      }
    }
  };
  if (root instanceof Element && root.shadowRoot) {
    out += root.shadowRoot.innerHTML;
    walk(root.shadowRoot);
  } else walk(root);
  return out;
}

/** The element's composer. */
export function composerOf(element: LyraLiveChatElement): HTMLElement & { value: string; status: string; updateComplete: Promise<unknown>; strings?: Record<string, unknown> } {
  const composer = element.shadowRoot?.querySelector<HTMLElement & { value: string; status: string; updateComplete: Promise<unknown>; strings?: Record<string, unknown> }>('[part~="composer"]');
  if (!composer) throw new Error('composer missing');
  return composer;
}

/** Type `prompt` into the composer and submit it, as Enter would. */
export async function submit(element: LyraLiveChatElement, prompt: string): Promise<void> {
  const composer = composerOf(element);
  await elementUpdated(composer);
  composer.value = prompt;
  composer.dispatchEvent(new CustomEvent('lr-submit', { detail: { value: prompt }, bubbles: true, composed: true }));
}

/** Submit `prompt` and wait for the turn's `lr-live-turn` event. */
export async function sendAndWait(element: LyraLiveChatElement, prompt: string): Promise<CustomEvent> {
  const done = oneEvent(element, 'lr-live-turn');
  await submit(element, prompt);
  const event = await done;
  await elementUpdated(element);
  return event as CustomEvent;
}

/** Wait until the element's shadow root has a match for `selector`. */
export async function waitFor(element: LyraLiveChatElement, selector: string): Promise<void> {
  await waitUntil(() => element.shadowRoot?.querySelector(selector) !== null, `Expected ${selector}`);
}

/** Open the settings dialog from the top row and wait for its pickers and key controls. */
export async function openSettings(element: LyraLiveChatElement): Promise<void> {
  await waitFor(element, '[data-action="settings"]');
  element.shadowRoot?.querySelector<HTMLElement>('[data-action="settings"]')?.click();
  await waitFor(element, '[part~="settings"]');
}

/** The visible texts of the element's transcript messages, in order. */
export function transcript(element: LyraLiveChatElement): string[] {
  return [...(element.shadowRoot?.querySelectorAll('[data-turn] .text') ?? [])].map(node => node.textContent ?? '');
}

/**
 * Load every module `<lr-live-chat>` defers to first use. Suites asserting behavior (not laziness) call
 * it in `before`, so their bounded waits never include the dev server transforming a module on demand
 * while other suites run. live-chat-lazy.test.ts must not call it.
 */
export async function loadDeferredParts(this: Mocha.Context): Promise<void> {
  // The dev server transforms every module on its first load, for several suites at once.
  this.timeout(30_000);
  await Promise.all([
    import('@aceshooting/lyra-gen/gen-view.js'),
    import('@aceshooting/lyra-gen/catalog.js'),
    import('@aceshooting/lyra-gen/model-context.js'),
    import('@aceshooting/lyra-gen/scripted-conversation.js'),
    import('@aceshooting/lyra-gen/dashboard-input.js'),
    import('@aceshooting/lyra-live/browser-transport.js'),
    import('@aceshooting/lyra-live/providers.js'),
    import('@aceshooting/lyra-live/server-transport.js'),
    import('@aceshooting/lyra-live/key-storage.js'),
    import('@aceshooting/lyra-live/history.js'),
    import('@aceshooting/lyra-live/tools.js'),
    // Bare specifiers resolve only as literal strings.
    import('@aceshooting/lyra-ui/components/lr-select.js'),
    import('@aceshooting/lyra-ui/components/lr-option.js'),
    import('@aceshooting/lyra-ui/components/lr-input.js'),
    import('@aceshooting/lyra-ui/components/lr-checkbox.js'),
    import('@aceshooting/lyra-ui/components/lr-split-panel.js'),
    import('@aceshooting/lyra-ui/components/lr-details.js'),
    import('@aceshooting/lyra-ui/components/lr-export-button.js'),
    import('@aceshooting/lyra-ui/components/lr-dialog.js'),
    import('@aceshooting/lyra-ui/components/lr-segmented.js'),
    import('@aceshooting/lyra-ui/components/lr-icon-button.js'),
    import('@aceshooting/lyra-ui/components/lr-tooltip.js'),
    import('@aceshooting/lyra-ui/components/lr-copy-button.js'),
    import('@aceshooting/lyra-ui/components/lr-dropdown.js'),
    import('@aceshooting/lyra-ui/components/lr-dropdown-item.js'),
    import('@aceshooting/lyra-ui/components/lr-button.js'),
    import('@aceshooting/lyra-ui/components/lr-chat-message.js'),
    import('@aceshooting/lyra-ui/components/lr-suggestion-chips.js'),
    import('@aceshooting/lyra-ui/components/lr-typing-indicator.js'),
    import('@aceshooting/lyra-gen/persistence.js'),
    import('@aceshooting/lyra-live/live-chat-export.js'),
    import('@aceshooting/lyra-live/live-chat-save.js'),
    import('@aceshooting/lyra-ui/components/overlays/dialog/confirm.js'),
  ]);
}
