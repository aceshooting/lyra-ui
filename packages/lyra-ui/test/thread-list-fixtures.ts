import type { LyraThreadList } from '../src/components/lr-thread-list.js';
import type { LyraConversationItem } from '../src/components/conversation/conversation-item/conversation-item.class.js';

export type ChatThreadLike = { id: string };

export type RenderedThreadListItem =
  | { kind: "group"; id: string; label: string }
  | { kind: "thread"; thread: ChatThreadLike };

export function renderedItems(el: LyraThreadList): RenderedThreadListItem[] {
  const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
  return (list as unknown as { items: RenderedThreadListItem[] }).items;
}

export function renderedThreadIds(el: LyraThreadList): string[] {
  return renderedItems(el).flatMap((item) =>
    item.kind === "thread" ? [item.thread.id] : []
  );
}

// In data mode, rendered rows live inside `lr-virtual-list`'s own shadow root (a separate shadow
// tree nested one level below `lr-thread-list`'s), since `renderItem`'s returned content is
// rendered by `lr-virtual-list` into its own render root -- `querySelector(All)` never crosses a
// shadow boundary, so reaching a row requires walking through `lr-virtual-list`'s shadow root
// explicitly rather than querying straight from the host's own `shadowRoot`.
export function dataRows(el: LyraThreadList): LyraConversationItem[] {
  const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
  return [
    ...list.shadowRoot!.querySelectorAll<LyraConversationItem>(
      "lr-conversation-item"
    ),
  ];
}

export function dataRow(el: LyraThreadList, id: string): LyraConversationItem {
  return dataRows(el).find((r) => r.conversationId === id)!;
}

export function deepElementFromPoint(root: Document | ShadowRoot, x: number, y: number): Element[] {
  const path: Element[] = [];
  let current = root.elementFromPoint(x, y);
  while (current && !path.includes(current)) {
    path.push(current);
    const shadowRoot = current.shadowRoot;
    if (!shadowRoot) break;
    const nested = shadowRoot.elementFromPoint(x, y);
    if (!nested || nested === current) break;
    current = nested;
  }
  return path;
}

// Every timestamp below is computed relative to the actual test-run time (never a hardcoded date) --
// bucketFor()'s day-boundary math keys off the local calendar day, so a fixed-date fixture would
// silently drift into the wrong bucket (or fail outright) on any day other than the one it was
// written on.
export const DAY_MS = 86_400_000;

export const now = new Date();

export const threads = [
  {
    id: "p1",
    title: "Pinned thread",
    pinned: true,
    timestamp: new Date(now.getTime() - 40 * DAY_MS),
  },
  { id: "t1", title: "Today thread", timestamp: now, excerpt: "hello there" },
  {
    id: "y1",
    title: "Yesterday thread",
    timestamp: new Date(now.getTime() - DAY_MS),
  },
  {
    id: "a1",
    title: "Archived thread",
    archived: true,
    timestamp: new Date(now.getTime() - 200 * DAY_MS),
  },
];

// 60 rows: comfortably more than any viewport under test can show at once, so the internal
// virtual list always has something to scroll regardless of which container height is applied.
export const manyThreads = Array.from({ length: 60 }, (_, i) => ({
  id: `m${i}`,
  title: `Thread ${i}`,
  timestamp: now,
}));

/** The internal `lr-virtual-list`'s real scroll container -- the box whose height decides how much
 *  of the list is visible at once. */
export function viewportEl(el: LyraThreadList): HTMLElement {
  const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
  return list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
}
