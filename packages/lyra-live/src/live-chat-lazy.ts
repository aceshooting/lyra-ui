/**
 * The parts of `<lr-live-chat>` loaded on first use, so registering the element costs only its chat
 * chrome: the mode switch, icon actions, tooltips, pickers, layout and dialogs register when first rendered, the transports
 * and key storage when their mode is first used, `lr-gen-view` and
 * the default catalog when a dashboard is first shown, and the server history store on its first call.
 */
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import type { ConversationStore } from './history.js';
import type { LiveKeyStorage } from './key-storage.js';
import type { LiveTool } from './tools.js';
import type { LivePresetId } from './providers.js';
import type { LiveTransport } from './transports.js';

const pickers = (): Promise<unknown> => Promise.all([
  import('@aceshooting/lyra-ui/components/lr-select.js'),
  import('@aceshooting/lyra-ui/components/lr-option.js'),
  import('@aceshooting/lyra-ui/components/lr-input.js'),
  import('@aceshooting/lyra-ui/components/lr-checkbox.js'),
]);
const layout = (): Promise<unknown> => Promise.all([
  import('@aceshooting/lyra-ui/components/lr-split-panel.js'),
  import('@aceshooting/lyra-ui/components/lr-details.js'),
  import('@aceshooting/lyra-ui/components/lr-export-button.js'),
]);
const dialog = (): Promise<unknown> => import('@aceshooting/lyra-ui/components/lr-dialog.js');
const modes = (): Promise<unknown> => import('@aceshooting/lyra-ui/components/lr-segmented.js');
const actions = (): Promise<unknown> => import('@aceshooting/lyra-ui/components/lr-icon-button.js');
const tooltips = (): Promise<unknown> => import('@aceshooting/lyra-ui/components/lr-tooltip.js');
const copy = (): Promise<unknown> => import('@aceshooting/lyra-ui/components/lr-copy-button.js');
const menus = (): Promise<unknown> => Promise.all([
  import('@aceshooting/lyra-ui/components/lr-dropdown.js'),
  import('@aceshooting/lyra-ui/components/lr-dropdown-item.js'),
]);

/** The registration of each lazily defined tag; tags sharing a loader load together. */
const PARTS: Readonly<Record<string, () => Promise<unknown>>> = {
  'lr-select': pickers,
  'lr-option': pickers,
  'lr-input': pickers,
  'lr-checkbox': pickers,
  'lr-split-panel': layout,
  'lr-details': layout,
  'lr-export-button': layout,
  'lr-dialog': dialog,
  'lr-segmented': modes,
  'lr-icon-button': actions,
  'lr-tooltip': tooltips,
  'lr-copy-button': copy,
  'lr-dropdown': menus,
  'lr-dropdown-item': menus,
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

/** Register every lazily defined element rendered but still undefined under `root`. */
export function defineRendered(root: ParentNode): void {
  const load = (part: () => Promise<unknown>): void => void once(part).catch(() => undefined);
  for (const element of root.querySelectorAll(':not(:defined)')) {
    const part = PARTS[element.localName];
    if (part) load(part);
  }
  // lr-dialog, lr-copy-button and others define lr-icon-button without the lr-icon that draws its `icon`.
  if (!customElements.get('lr-icon') && root.querySelector('lr-icon-button')) load(actions);
}

const genView = (): Promise<unknown> => import('@aceshooting/lyra-gen/gen-view.js');
const liveCatalog = async (): Promise<LyraGenCatalog> => (await import('@aceshooting/lyra-gen/catalog.js')).liveDashboardCatalog;

/** Register `lr-gen-view`. */
export const loadGenView = (): Promise<unknown> => once(genView);

/** lyra-gen's `liveDashboardCatalog`, the element's catalog when the host sets none. */
export const loadDefaultCatalog = (): Promise<LyraGenCatalog> => once(liveCatalog);

/** An `httpConversationStore` for `endpoint` that loads the history module on its first call. */
export function lazyHttpStore(endpoint: string, fetch: typeof globalThis.fetch | undefined): ConversationStore {
  const store = async (): Promise<ConversationStore> => (await import('./history.js')).httpConversationStore(endpoint, fetch ? { fetch } : {});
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
}

/** Browser mode's key storage under `namespace`, loading its module on first use. */
export async function createKeys(namespace: string): Promise<LiveKeyStorage> {
  const { createKeyStorage } = await import('./key-storage.js');
  return createKeyStorage({ namespace });
}

/** The server transport (with an endpoint) or the browser transport (with key storage), loading its module on first use. */
export async function buildTransport(mode: string, o: LiveTransportInputs, keys: LiveKeyStorage | undefined, catalog: () => Promise<LyraGenCatalog>): Promise<LiveTransport | undefined> {
  const fetch = o.fetch ? { fetch: o.fetch } : {};
  if (mode === 'server' && o.endpoint) {
    const { serverTransport } = await import('./server-transport.js');
    return serverTransport({ url: o.endpoint, catalog: await catalog(), ...fetch });
  }
  if (mode !== 'browser' || !keys) return undefined;
  const { browserTransport } = await import('./browser-transport.js');
  return browserTransport({
    keys,
    catalog: await catalog(),
    tools: o.tools,
    ...(o.providers.length ? { presets: o.providers } : {}),
    baseUrls: o.baseUrls,
    ...(o.anthropicVersion ? { anthropicVersion: o.anthropicVersion } : {}),
    ...(o.history ? { history: o.history } : {}),
    ...fetch,
    system: o.system,
  });
}
