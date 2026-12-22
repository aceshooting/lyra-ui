import { nothing, type TemplateResult } from 'lit';
import { isCompiledTemplateResult, isTemplateResult } from 'lit/directive-helpers.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { callerFormattedText } from '../../../internal/caller-format.js';
import { getDateTimeFormat } from '../../../internal/intl-cache.js';
import { createHaystackMemo, foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
import type {
  LyraVirtualListGroup,
  LyraVirtualListIndexedSource,
} from '../../layout/virtual-list/virtual-list.class.js';
import { bucketFor, dateForBucket } from './thread-list-buckets.js';
import { sourceThread, type ThreadListItem, type ThreadListModel } from './thread-list-source.js';
import type { LyraChatThread, ThreadBucketKey, ThreadListGrouping } from './thread-list-types.js';

export type ThreadRowAction = 'pin' | 'archive' | 'delete';
export type ThreadListGroupItem = Extract<ThreadListItem, { kind: 'group' }>;

export interface ThreadGroupContext {
  id: string;
  threads: readonly LyraChatThread[];
  bucket?: ThreadBucketKey;
  date?: Date;
}

interface ThreadGroupLabels {
  readonly pinned: string;
  readonly today: string;
  readonly yesterday: string;
  readonly previous7: string;
  readonly previous30: string;
  readonly archived: string;
}

export interface ThreadListModelInputs {
  readonly normalizedThreads: readonly LyraChatThread[];
  readonly searchText: string;
  readonly searchQuery: string;
  readonly filter?: (thread: LyraChatThread, query: string) => boolean;
  readonly withArchived: boolean;
  readonly grouping: ThreadListGrouping;
  readonly groupBy?: (thread: LyraChatThread) => string;
  readonly groupOrder?: readonly string[] | ((a: string, b: string) => number);
  readonly collapsedGroupIds: readonly string[];
  readonly getGroupLabel?: (context: ThreadGroupContext) => string;
  readonly renderGroupAdornment?: (context: ThreadGroupContext) => TemplateResult;
  readonly formatDate?: (date: Date) => string;
  readonly stickyGroups: boolean;
  readonly effectiveLocale: string;
  readonly strings?: unknown;
  readonly today: number | null;
  readonly messageCatalogInputs: readonly [string, string];
  readonly groupLabels: ThreadGroupLabels;
}

/** Internal namespaces keep unrestricted public thread ids distinct from group-header keys. */
function groupItemKey(id: string): string {
  return `group:${id}`;
}

export function threadItemKey(id: string): string {
  return `thread:${id}`;
}

export function threadListItemKey(item: unknown): string {
  const listItem = item as ThreadListItem;
  return listItem.kind === 'group'
    ? groupItemKey(listItem.id)
    : threadItemKey(listItem.thread.id);
}

export function hasRenderedContent(value: unknown): boolean {
  if (value == null || value === nothing) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  // An empty mapped list (a tagless row's `${tags.map(...)}`) renders nothing either.
  if (Array.isArray(value)) return value.some(hasRenderedContent);
  if (isTemplateResult(value) && !isCompiledTemplateResult(value)) {
    return (
      value.strings.some((text) => text.trim().length > 0) ||
      value.values.some(hasRenderedContent)
    );
  }
  return true;
}

function sourceThreads(threads: readonly LyraChatThread[]): readonly LyraChatThread[] {
  return Object.freeze(threads.map(sourceThread));
}

function matchesCustomFilter(
  filter: ((thread: LyraChatThread, query: string) => boolean) | undefined,
  thread: LyraChatThread,
  query: string,
): boolean {
  try {
    return Boolean(filter?.(sourceThread(thread), query));
  } catch {
    return false;
  }
}

function bucketLabel(
  key: ThreadBucketKey,
  effectiveLocale: string,
  formatDate: ((date: Date) => string) | undefined,
  groupLabels: ThreadGroupLabels,
): string {
  const groupDate = key.startsWith('month:') ? dateForBucket(key) : undefined;
  switch (key) {
    case 'pinned':
      return groupLabels.pinned;
    case 'today':
      return groupLabels.today;
    case 'yesterday':
      return groupLabels.yesterday;
    case 'previous7':
      return groupLabels.previous7;
    case 'previous30':
      return groupLabels.previous30;
    case 'archived':
      return groupLabels.archived;
    default:
      return callerFormattedText(formatDate, [groupDate!], () =>
        getDateTimeFormat(effectiveLocale, {
          month: 'long',
          year: 'numeric',
        }).format(groupDate!),
      );
  }
}

function orderedCustomGroupIds(
  grouped: Map<string, LyraChatThread[]>,
  groupOrder: readonly string[] | ((a: string, b: string) => number) | undefined,
): string[] {
  const firstSeen = [...grouped.keys()];
  if (typeof groupOrder === 'function') {
    // Sorts a copy, not `firstSeen` itself: `Array.prototype.sort` reorders in place before a
    // throwing comparator surfaces its exception, so sorting `firstSeen` directly would leave the
    // fallback below with a partially-shuffled array instead of the documented first-seen order.
    try {
      return [...firstSeen].sort(groupOrder);
    } catch {
      return firstSeen;
    }
  }
  if (!Array.isArray(groupOrder)) return firstSeen;
  const ordered = [...new Set(groupOrder as readonly string[])].filter((id) =>
    grouped.has(id),
  );
  const listed = new Set(ordered);
  return [...ordered, ...firstSeen.filter((id) => !listed.has(id))];
}

function buildGroupedItems(
  grouped: Map<string, LyraChatThread[]>,
  order: string[],
  collapsedGroupIds: readonly string[],
  getGroupLabel: ((context: ThreadGroupContext) => string) | undefined,
  renderGroupAdornment: ((context: ThreadGroupContext) => TemplateResult) | undefined,
  contextFor: (id: string, threads: LyraChatThread[]) => ThreadGroupContext,
  defaultLabel: (context: ThreadGroupContext) => string,
): ThreadListItem[] {
  const collapsedIds = new Set(collapsedGroupIds);
  const items: ThreadListItem[] = [];
  for (const id of order) {
    const groupedThreads = grouped.get(id);
    if (!groupedThreads || groupedThreads.length === 0) continue;
    const context = contextFor(id, groupedThreads);
    let label: string | undefined;
    let adornment: TemplateResult | undefined;
    try {
      label = normalizeLabel(getGroupLabel?.(context));
    } catch {
      // Use the group's default name.
    }
    try {
      adornment = renderGroupAdornment?.(context);
    } catch {
      // Keep the group's name and rows available without its optional content.
    }
    items.push({
      kind: 'group',
      id,
      label: label ?? defaultLabel(context),
      adornment,
      collapsed: collapsedIds.has(id),
    });
    if (!collapsedIds.has(id)) {
      items.push(
        ...groupedThreads.map((thread): ThreadListItem => ({ kind: 'thread', thread })),
      );
    }
  }
  return items;
}

function buildThreadListItems(
  visible: LyraChatThread[],
  inputs: ThreadListModelInputs,
): ThreadListItem[] {
  if (inputs.grouping === 'none' || (inputs.grouping !== 'custom' && inputs.today === null)) {
    return visible.map((thread) => ({ kind: 'thread', thread }));
  }

  if (inputs.grouping === 'custom') {
    if (!inputs.groupBy) return visible.map((thread) => ({ kind: 'thread', thread }));
    const grouped = new Map<string, LyraChatThread[]>();
    for (const thread of visible) {
      let id: unknown;
      try {
        id = inputs.groupBy(sourceThread(thread));
      } catch {
        continue;
      }
      if (typeof id !== 'string' || id.trim().length === 0) continue;
      const existing = grouped.get(id);
      if (existing) existing.push(thread);
      else grouped.set(id, [thread]);
    }
    return buildGroupedItems(
      grouped,
      orderedCustomGroupIds(grouped, inputs.groupOrder),
      inputs.collapsedGroupIds,
      inputs.getGroupLabel,
      inputs.renderGroupAdornment,
      (id, groupedThreads) => ({
        id,
        threads: sourceThreads(groupedThreads),
      }),
      (context) => context.id,
    );
  }

  const grouped = new Map<string, LyraChatThread[]>();
  const monthKeys = new Map<ThreadBucketKey, number>();
  for (const thread of visible) {
    const id = bucketFor(thread, inputs.today!);
    const existing = grouped.get(id);
    if (existing) existing.push(thread);
    else grouped.set(id, [thread]);
    if (id.startsWith('month:') && !monthKeys.has(id)) {
      monthKeys.set(id, dateForBucket(id)!.getTime());
    }
  }
  const order: ThreadBucketKey[] = [
    'pinned',
    'today',
    'yesterday',
    'previous7',
    'previous30',
    ...[...monthKeys.keys()].sort((a, b) => monthKeys.get(b)! - monthKeys.get(a)!),
    'archived',
  ];
  return buildGroupedItems(
    grouped,
    order,
    inputs.collapsedGroupIds,
    inputs.getGroupLabel,
    inputs.renderGroupAdornment,
    (id, groupedThreads) => {
      const bucket = id as ThreadBucketKey;
      return {
        id,
        threads: sourceThreads(groupedThreads),
        bucket,
        date: bucket.startsWith('month:') ? dateForBucket(bucket) : undefined,
      };
    },
    (context) =>
      bucketLabel(context.bucket!, inputs.effectiveLocale, inputs.formatDate, inputs.groupLabels),
  );
}

/** Memoized array-mode filtering, grouping, indexed-source building, and sticky-anchor lookup. */
export class ThreadListModelCache {
  private readonly titleHaystacks = createHaystackMemo<LyraChatThread>((thread, locale) =>
    foldSearchText(thread.title, locale),
  );
  private readonly excerptHaystacks = createHaystackMemo<LyraChatThread>((thread, locale) =>
    foldSearchText(thread.excerpt ?? '', locale),
  );
  private readonly stickyGroupItemsByAnchors = new WeakMap<
    readonly LyraVirtualListGroup[],
    ReadonlyMap<string, ThreadListGroupItem>
  >();
  private dataModel?: ThreadListModel;

  invalidate(): void {
    this.dataModel = undefined;
  }

  /** Position anchors for `lr-virtual-list`'s sticky layer: one entry per group header row, keyed by
   *  group id. Every label is empty on purpose -- the header is already rendered as a real row, so a
   *  `[part="group"]` marker would be a second, duplicate header stacked on top of it. */
  stickyAnchors(items: ThreadListItem[]): LyraVirtualListGroup[] {
    const anchors: LyraVirtualListGroup[] = [];
    const groupItems = new Map<string, ThreadListGroupItem>();
    items.forEach((item, index) => {
      if (item.kind !== 'group') return;
      groupItems.set(item.id, item);
      anchors.push({ key: item.id, label: '', startIndex: index });
    });
    this.stickyGroupItemsByAnchors.set(anchors, groupItems);
    return anchors;
  }

  stickyItemsFor(
    groups: readonly LyraVirtualListGroup[] | undefined,
  ): ReadonlyMap<string, ThreadListGroupItem> | undefined {
    return groups ? this.stickyGroupItemsByAnchors.get(groups) : undefined;
  }

  private visibleThreads(inputs: ThreadListModelInputs): LyraChatThread[] {
    const q = inputs.searchQuery;
    const needle = q && !inputs.filter ? prepareNeedle(inputs.searchText, inputs.effectiveLocale) : '';
    const threads = inputs.normalizedThreads;
    const titles = q && !inputs.filter ? this.titleHaystacks(threads, inputs.effectiveLocale) : [];
    const excerpts = q && !inputs.filter ? this.excerptHaystacks(threads, inputs.effectiveLocale) : [];
    return threads.filter(
      (thread, index) =>
        (inputs.withArchived || !thread.archived) &&
        (!q ||
          (inputs.filter
            ? matchesCustomFilter(inputs.filter, thread, q)
            : titles[index]!.includes(needle) || excerpts[index]!.includes(needle))),
    );
  }

  build(inputs: ThreadListModelInputs): ThreadListModel {
    const key = [
      inputs.normalizedThreads,
      inputs.searchText,
      inputs.filter,
      inputs.withArchived,
      inputs.grouping,
      inputs.groupBy,
      inputs.groupOrder,
      inputs.collapsedGroupIds,
      inputs.getGroupLabel,
      inputs.renderGroupAdornment,
      inputs.formatDate,
      inputs.stickyGroups,
      inputs.effectiveLocale,
      inputs.strings,
      inputs.today,
      ...inputs.messageCatalogInputs,
    ];
    const previous = this.dataModel;
    if (previous && key.every((value, index) => Object.is(value, previous.key[index]))) {
      return previous;
    }
    const visible = this.visibleThreads(inputs);
    const items = buildThreadListItems(visible, inputs);
    // The public thread admission already bounded these records. Structural headings must not
    // consume a second array admission budget in the child list.
    let source: LyraVirtualListIndexedSource | undefined;
    if (items.length > 10000) {
      const keys = items.map((item) => threadListItemKey(item));
      const indices = new Map<string | number, number>();
      keys.forEach((itemKey, index) => {
        if (!indices.has(itemKey)) indices.set(itemKey, index);
      });
      source = Object.freeze({
        count: items.length,
        itemAt: (index: number) => items[index],
        keyAt: (index: number) => keys[index]!,
        indexOfKey: (itemKey: string | number) => indices.get(itemKey) ?? -1,
      });
    }
    this.dataModel = {
      key,
      visible,
      items,
      source,
      groups: inputs.stickyGroups ? this.stickyAnchors(items) : undefined,
    };
    return this.dataModel;
  }
}
