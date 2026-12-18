/**
 * The parts of `<lr-live-chat>` loaded on first use, so registering the element costs only its chat
 * chrome: the pickers, layout and history dialog register when first rendered, `lr-gen-view` and
 * the default catalog when a dashboard is first shown, and the server history store on its first call.
 */
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import type { ConversationStore } from './history.js';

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
  for (const element of root.querySelectorAll(':not(:defined)')) {
    const load = PARTS[element.localName];
    if (load) void once(load).catch(() => undefined);
  }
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
  return {
    append: async (record, options) => (await store()).append(record, options),
    list: async query => (await store()).list(query),
    read: async id => (await store()).read(id),
    export: async id => (await store()).export(id),
    delete: async id => (await store()).delete(id),
  };
}
