import type { LyraMode } from './style-options.js';

const COLOR_SCHEME_QUERY = '(prefers-color-scheme: dark)';

/** The mode to show, or `null` when none is set. */
export function styleResolvedMode(mode: LyraMode, view?: Window | null): 'light' | 'dark' | null {
  if (mode === 'unset') return null;
  if (mode !== 'system') return mode;
  return view?.matchMedia?.(COLOR_SCHEME_QUERY).matches ? 'dark' : 'light';
}

interface StyleModeSubscription {
  readonly element: WeakRef<Element>;
  readonly callback: (element: Element) => void;
}
interface StyleModeGroup {
  readonly query: MediaQueryList;
  readonly subscriptions: Set<StyleModeSubscription>;
  readonly detach: () => void;
}
const styleModeGroups = new WeakMap<Window, StyleModeGroup>();

/** Calls back when the system changes between light and dark. Returns the end of it. */
export function attachStyleMode(element: Element, callback: (element: Element) => void): () => void {
  const view = element.ownerDocument.defaultView;
  if (!view?.matchMedia) return () => {};
  let group = styleModeGroups.get(view);
  if (!group) {
    const query = view.matchMedia(COLOR_SCHEME_QUERY);
    const subscriptions = new Set<StyleModeSubscription>();
    const detach = (): void => query.removeEventListener?.('change', listener);
    const listener = (): void => {
      for (const subscription of subscriptions) {
        const node = subscription.element.deref();
        if (node?.ownerDocument.defaultView === view) subscription.callback(node);
        else subscriptions.delete(subscription);
      }
      if (!subscriptions.size) {
        detach();
        styleModeGroups.delete(view);
      }
    };
    group = { query, subscriptions, detach };
    styleModeGroups.set(view, group);
    query.addEventListener?.('change', listener);
  }
  const subscription = { element: new WeakRef(element), callback };
  group.subscriptions.add(subscription);
  const active = group;
  return () => {
    // A media change can already have pruned the subscription and retired this group.
    if (!active.subscriptions.delete(subscription)) return;
    if (!active.subscriptions.size) {
      active.detach();
      styleModeGroups.delete(view);
    }
  };
}
