import type { ReactiveControllerHost, TemplateResult } from 'lit';
import type { LyraPageResult, LyraSourceRecord } from '../../../data-sources.js';
import { SourcePageController, SOURCE_TEXT_UNIT_LIMIT, readOwnSourceField } from '../../../internal/source-page-controller.js';
import { sourcePageStart } from '../../../internal/source-paging.js';
import { normalizeLyraTimestamp, type LyraTimestamp } from '../timestamp.js';
import type { LyraVirtualListGroup, LyraVirtualListIndexedSource } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraChatThread, ThreadListGrouping } from './thread-list-types.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
} from '../../../internal/data-descriptors.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';

export type ThreadListItem =
  | {
      kind: 'group';
      id: string;
      label: string;
      adornment?: TemplateResult;
      collapsed: boolean;
    }
  | { kind: 'thread'; thread: LyraChatThread };

export interface ThreadListModel {
  key: readonly unknown[];
  visible: readonly LyraChatThread[];
  items: ThreadListItem[];
  source?: LyraVirtualListIndexedSource;
  groups?: LyraVirtualListGroup[];
}

const canonicalThreadSnapshots = new WeakMap<
  readonly unknown[],
  readonly LyraChatThread[]
>();
const sourceThreadByProjection = new WeakMap<
  LyraChatThread,
  LyraChatThread
>();

function normalizeProjectedTimestamp(value: unknown): Date | undefined {
  if (
    typeof value !== 'string' &&
    typeof value !== 'number' &&
    (value === null || typeof value !== 'object')
  )
    return undefined;
  return normalizeLyraTimestamp(value as LyraTimestamp);
}

function ownThreadField(value: object, key: keyof LyraChatThread): unknown {
  const field = getOwnDataDescriptor(value, key);
  return field === MISSING_OWN_DATA_DESCRIPTOR || field === UNSAFE_OWN_DATA_DESCRIPTOR
    ? undefined
    : field.value;
}

function ownThreadText(value: object, key: keyof LyraChatThread): string | undefined {
  const field = ownThreadField(value, key);
  return typeof field === 'string' ? field : undefined;
}

/** Projects the closed display schema once; render hooks receive only the original source identity. */
function projectThread(value: unknown): LyraChatThread | undefined {
  if (!isSafeNonArrayObject(value)) return undefined;
  const id = ownThreadText(value, 'id');
  const title = ownThreadText(value, 'title');
  if (!id?.trim() || title === undefined) return undefined;
  const elapsed = ownThreadField(value, 'elapsed');
  const thread: LyraChatThread = Object.freeze({
    id,
    title,
    excerpt: ownThreadText(value, 'excerpt'),
    timestamp: normalizeProjectedTimestamp(ownThreadField(value, 'timestamp')),
    pinned: ownThreadField(value, 'pinned') === true,
    archived: ownThreadField(value, 'archived') === true,
    // The row itself turns an unknown status into `idle`.
    status: ownThreadText(value, 'status') as LyraChatThread['status'],
    statusLabel: ownThreadText(value, 'statusLabel'),
    elapsed: typeof elapsed === 'number' ? elapsed : undefined,
  });
  sourceThreadByProjection.set(thread, value as typeof value & LyraChatThread);
  return thread;
}

const NO_THREADS: readonly LyraChatThread[] = Object.freeze([]);

export function canonicalThreads(values: unknown): readonly LyraChatThread[] {
  // `threads` keeps a caller's non-array assignment (null, a number, a plain object) as is.
  if (!Array.isArray(values)) return NO_THREADS;
  const cached = canonicalThreadSnapshots.get(values);
  if (cached) return cached;
  const projected: LyraChatThread[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const thread = projectThread(value);
    if (!thread || seen.has(thread.id)) continue;
    seen.add(thread.id);
    projected.push(thread);
  }
  const snapshot = Object.freeze(projected);
  canonicalThreadSnapshots.set(values, snapshot);
  return snapshot;
}

export function sourceThread(thread: LyraChatThread): LyraChatThread {
  return sourceThreadByProjection.get(thread) ?? thread;
}

export class ThreadListPageController<Q extends { readonly grouping: ThreadListGrouping }>
  extends SourcePageController<LyraChatThread, Q> {
  private sourceResult?: LyraPageResult<LyraChatThread>;
  sourceRows: readonly LyraChatThread[] = [];
  private sourcePageModel?: ThreadListModel;
  readonly sourceRowIdentities = new WeakSet<LyraChatThread>();
  readonly sourceGroupIdentities = new WeakSet<Extract<ThreadListItem, { kind: 'group' }>>();

  constructor(host: HTMLElement & ReactiveControllerHost, onChange: () => void) {
    super(host, {
      normalizeRecord: (record, isCurrent) => this.projectSourceThread(record, isCurrent),
      validateMetadata: (result, query, pageNumber) => this.validateSourceGroups(result, query, pageNumber),
      onChange,
    });
  }

  clearPage(): void {
    this.sourceResult = undefined;
    this.sourceRows = [];
    this.sourcePageModel = undefined;
  }

  acceptPage(result: LyraPageResult<LyraChatThread>): boolean {
    if (result === this.sourceResult) return false;
    this.sourceResult = result;
    this.sourceRows = result.rows.map(record => record.value);
    this.sourcePageModel = undefined;
    return true;
  }

  private projectSourceThread(record: LyraSourceRecord<unknown>, isCurrent: () => boolean): LyraSourceRecord<LyraChatThread> {
    const raw = record.value;
    if (!isSafeNonArrayObject(raw)) throw new TypeError('Invalid source thread');
    let units = 0;
    const snapshot: Record<string, unknown> = {};
    for (const key of ['id', 'title', 'excerpt', 'timestamp', 'pinned', 'archived', 'status', 'statusLabel', 'elapsed']) {
      const field = readOwnSourceField(raw, key, isCurrent);
      snapshot[key] = field;
      if (typeof field === 'string') {
        units += field.length;
        if (units > SOURCE_TEXT_UNIT_LIMIT) throw new RangeError('Source thread text too large');
      }
    }
    const value = projectThread(snapshot);
    if (!value || value.id !== record.key) throw new TypeError('Invalid source thread identity');
    sourceThreadByProjection.set(value, raw as typeof raw & LyraChatThread);
    this.sourceRowIdentities.add(value);
    return { key: record.key, order: record.order, value };
  }

  private validateSourceGroups(result: LyraPageResult<LyraChatThread>, query: Q, pageNumber: number): void {
    if (query.grouping === 'none') {
      if (result.groups?.length) throw new TypeError('Unexpected source groups');
      return;
    }
    if (!result.groups) throw new TypeError('Missing source groups');
    if (!result.rows.length) return;
    const size = this.state.pageSize;
    const start = sourcePageStart(pageNumber, size);
    const end = start + result.rows.length;
    let covered = start;
    let previousEnd = -1;
    for (const group of result.groups) {
      const groupEnd = group.startIndex + group.itemCount;
      if (group.startIndex < previousEnd || Math.max(start, group.startIndex) !== covered) throw new TypeError('Invalid source group coverage');
      previousEnd = groupEnd;
      covered = Math.min(end, groupEnd);
    }
    if (covered !== end) throw new TypeError('Incomplete source groups');
  }

  model(
    collapsedGroupIds: readonly string[],
    sticky: boolean,
    anchors: (items: ThreadListItem[]) => LyraVirtualListGroup[],
  ): ThreadListModel {
    const key = [this.sourceResult, collapsedGroupIds, sticky];
    if (this.sourcePageModel && key.every((value, index) => value === this.sourcePageModel!.key[index])) return this.sourcePageModel;
    const items: ThreadListItem[] = [];
    const groups = this.sourceResult?.groups ?? [];
    if (!groups.length) items.push(...this.sourceRows.map((thread): ThreadListItem => ({ kind: 'thread', thread })));
    else {
      const collapsed = new Set(collapsedGroupIds);
      const start = sourcePageStart(this.state.pageNumber, this.state.pageSize);
      for (const group of groups) {
        const header: Extract<ThreadListItem, { kind: 'group' }> = { kind: 'group', id: group.key, label: group.label, collapsed: collapsed.has(group.key) };
        this.sourceGroupIdentities.add(header);
        items.push(header);
        if (!header.collapsed) {
          const from = Math.max(0, group.startIndex - start);
          const to = Math.min(this.sourceRows.length, group.startIndex + group.itemCount - start);
          for (let index = from; index < to; index++) items.push({ kind: 'thread', thread: this.sourceRows[index]! });
        }
      }
    }
    this.sourcePageModel = { key, visible: this.sourceRows, items, groups: sticky ? anchors(items) : undefined };
    return this.sourcePageModel;
  }
}
