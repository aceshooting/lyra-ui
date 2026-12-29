/**
 * The parts of `<lr-live-chat>` loaded on first use, so registering the element costs only its chat
 * chrome: each control registers when first rendered, the transports and key storage load when their
 * mode is first used, `lr-gen-view` and the default catalog with the first question, or with a
 * dashboard shown before it, and the server history store on its first call.
 */
import { tag } from '@aceshooting/lyra-ui/utilities/prefix.js';
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import type { ConversationStore } from './history.js';
import type { LiveKeyStorage } from './key-storage.js';
import type { LiveTool } from './tools.js';
import type { LivePresetId } from './providers.js';
import type { LiveTransport } from './transports.js';
import type { LiveReasoning, LiveToolApprovalHandler } from './types.js';

const button = (): Promise<unknown> => import('@aceshooting/lyra-ui/components/lr-button.js');
const chatMessage = (): Promise<unknown> => import('./live-chat-message-parts.js');
const typingIndicator = (): Promise<unknown> => import('@aceshooting/lyra-ui/components/lr-typing-indicator.js');
const suggestionChips = (): Promise<unknown> => import('@aceshooting/lyra-ui/components/lr-suggestion-chips.js');
const details = (): Promise<unknown> => import('@aceshooting/lyra-ui/components/lr-details.js');
// The select registration includes its option element.
const select = (): Promise<unknown> => import('@aceshooting/lyra-ui/components/lr-select.js');
const layout = (): Promise<unknown> => import('./live-chat-layout-parts.js');

/** The registration of each lazily defined tag. */
const PARTS: Readonly<Record<string, () => Promise<unknown>>> = {
  [tag('button')]: button,
  [tag('chat-message')]: chatMessage,
  [tag('typing-indicator')]: typingIndicator,
  [tag('suggestion-chips')]: suggestionChips,
  [tag('select')]: select,
  [tag('option')]: select,
  [tag('input')]: () => import('@aceshooting/lyra-ui/components/lr-input.js'),
  [tag('checkbox')]: () => import('@aceshooting/lyra-ui/components/lr-checkbox.js'),
  [tag('split-panel')]: layout,
  [tag('details')]: details,
  [tag('export-button')]: () => import('@aceshooting/lyra-ui/components/lr-export-button.js'),
  [tag('dialog')]: () => import('@aceshooting/lyra-ui/components/lr-dialog.js'),
  [tag('segmented')]: () => import('@aceshooting/lyra-ui/components/lr-segmented.js'),
  [tag('icon-button')]: layout,
  [tag('icon')]: layout,
  [tag('thinking-panel')]: () => import('@aceshooting/lyra-ui/components/lr-thinking-panel.js'),
  [tag('tooltip')]: layout,
  [tag('copy-button')]: chatMessage,
  [tag('dropdown')]: () => import('@aceshooting/lyra-ui/components/lr-dropdown.js'),
  [tag('dropdown-item')]: () => import('@aceshooting/lyra-ui/components/lr-dropdown-item.js'),
};

const started = new Map<() => Promise<unknown>, Promise<unknown>>();

/** Run `load` once; a failed load runs again on the next call. */
function once<T>(load: () => Promise<T>): Promise<T> {
  let pending = started.get(load) as Promise<T> | undefined;
  if (!pending) {
    pending = load();
    started.set(load, pending);
    void pending.catch(() => started.delete(load));
  }
  return pending;
}

/** Start a load whose failure shows where the part is needed. */
const load = (part: () => Promise<unknown>): void => void once(part).catch(() => undefined);

/**
 * Register every lazily defined element rendered but still undefined under `root`. Resolves whether
 * all of them loaded, or returns `undefined` when none is missing.
 */
export function defineRendered(root: ParentNode): Promise<boolean> | undefined {
  const parts = new Set<() => Promise<unknown>>();
  for (const element of root.querySelectorAll(':not(:defined)')) {
    const part = PARTS[element.localName];
    if (part) parts.add(part);
  }
  // lr-dialog, lr-copy-button and others define lr-icon-button without the lr-icon that draws its `icon`.
  if (!customElements.get(tag('icon')) && root.querySelector(tag('icon-button'))) parts.add(layout);
  if (parts.size === 0) return undefined;
  return Promise.all(Array.from(parts, once)).then(() => true, () => false);
}

const genView = (): Promise<unknown> => import('@aceshooting/lyra-gen/gen-view.js');
const liveCatalog = async (): Promise<LyraGenCatalog> => (await import('@aceshooting/lyra-gen/live-dashboard-catalog.js')).liveDashboardCatalog;

/** Register `lr-gen-view`. */
export const loadGenView = (): Promise<unknown> => once(genView);

/** lyra-gen's `liveDashboardCatalog`, the element's catalog when the host sets none. */
export const loadDefaultCatalog = (): Promise<LyraGenCatalog> => once(liveCatalog);

const activity = (): Promise<typeof import('./live-chat-activity.js')> => import('./live-chat-activity.js');

/** What shows while a reply is awaited. */
export const loadActivity = (): ReturnType<typeof activity> => once(activity);

/** Start loading what most answers show, while the model still thinks: messages, tool steps and the dashboard view with its catalog. */
export function loadAhead(catalog: () => Promise<LyraGenCatalog>): void {
  load(chatMessage);
  load(details);
  load(genView);
  void catalog().catch(() => undefined);
}

/** An `httpConversationStore` for `endpoint` that loads the history module on its first call. */
export function lazyHttpStore(endpoint: string, fetch: typeof globalThis.fetch | undefined): ConversationStore {
  let pending: Promise<ConversationStore> | undefined;
  const store = (): Promise<ConversationStore> => (pending ??= import('./live-chat-http-store.js')
    .then(({ httpConversationStore }) => httpConversationStore(endpoint, fetch ? { fetch } : {}))
    .catch((error: unknown) => {
      pending = undefined;
      throw error;
    }));
  const forward = (name: keyof ConversationStore) => [name, async (...args: unknown[]) => ((await store())[name] as (...a: unknown[]) => unknown)(...args)];
  return Object.fromEntries((['append', 'list', 'read', 'export', 'delete'] as const).map(forward)) as unknown as ConversationStore;
}

/** The element inputs a built transport reads. */
export interface LiveTransportInputs {
  endpoint: string;
  fetch?: typeof globalThis.fetch | undefined;
  tools: LiveTool[];
  providers: LivePresetId[];
  baseUrls: Partial<Record<LivePresetId, string>>;
  anthropicVersion: string;
  history?: ConversationStore | undefined;
  system?: string | undefined;
  reasoning: LiveReasoning;
  approveTool?: LiveToolApprovalHandler | undefined;
}

/** Browser mode's key storage under `namespace`, loading its module on first use. */
export async function createKeys(namespace: string): Promise<LiveKeyStorage> {
  const { createKeyStorage } = await import('./key-storage.js');
  return createKeyStorage({ namespace });
}

/** The server transport (with an endpoint) or the browser transport (with key storage), loading its module on first use. */
export async function buildTransport(mode: string, o: LiveTransportInputs, keys: LiveKeyStorage | undefined, catalog: () => Promise<LyraGenCatalog>): Promise<LiveTransport | undefined> {
  const fetch = o.fetch ? { fetch: o.fetch } : {};
  const approval = o.approveTool ? { approveTool: o.approveTool } : {};
  if (mode === 'server' && o.endpoint) {
    const { serverTransport } = await import('./server-transport.js');
    return serverTransport({ url: o.endpoint, catalog, ...fetch, ...approval });
  }
  if (mode !== 'browser' || !keys) return undefined;
  const { browserTransport } = await import('./browser-transport.js');
  const tools = Array.isArray(o.tools) ? o.tools : [];
  const providers = Array.isArray(o.providers) ? o.providers : [];
  const baseUrls = typeof o.baseUrls === 'object' && o.baseUrls !== null && !Array.isArray(o.baseUrls) ? o.baseUrls : {};
  return browserTransport({
    keys,
    catalog,
    tools,
    ...(providers.length ? { presets: providers } : {}),
    baseUrls,
    ...(o.anthropicVersion ? { anthropicVersion: o.anthropicVersion } : {}),
    ...(o.history ? { history: o.history } : {}),
    ...fetch,
    ...approval,
    system: o.system,
    reasoning: o.reasoning,
  });
}
