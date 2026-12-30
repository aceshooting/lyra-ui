/** Receives the mutations at or below one host. */
type ContentListener = (records: MutationRecord[]) => void;

interface WindowContent {
  readonly native: MutationObserver;
  readonly listeners: WeakMap<Node, ContentListener>;
}

const INIT: MutationObserverInit = {
  childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['slot'],
};
const contents = /* @__PURE__ */ new WeakMap<Window, WindowContent>();

function contentOf(view: Window & typeof globalThis): WindowContent {
  let content = contents.get(view);
  if (!content) {
    const listeners: WindowContent['listeners'] = new WeakMap();
    const native = new view.MutationObserver((records) => {
      const heard = new Map<ContentListener, MutationRecord[]>();
      for (const record of records) {
        for (let node: Node | null = record.target; node; node = node.parentNode) {
          const listener = listeners.get(node);
          if (!listener) continue;
          const own = heard.get(listener);
          if (own) own.push(record);
          else heard.set(listener, [record]);
        }
      }
      for (const [listener, own] of heard) listener(own);
    });
    contents.set(view, (content = { native, listeners }));
  }
  return content;
}

/**
 * Follows the children, texts and `slot` attributes of `host` through one observer per window, for
 * controls that exist in large numbers. A host has one listener. Returns the function that ends it.
 */
export function followContent(host: Element, listener: ContentListener): (() => void) | undefined {
  const view = host.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  if (typeof view?.MutationObserver !== 'function') return undefined;
  const { native, listeners } = contentOf(view);
  listeners.set(host, listener);
  native.observe(host, INIT);
  return () => {
    if (listeners.get(host) === listener) listeners.delete(host);
  };
}
