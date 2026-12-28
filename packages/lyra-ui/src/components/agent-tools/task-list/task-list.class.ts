import { tag } from '../../../internal/prefix.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import type { LyraHierarchySource, LyraHierarchyQuery, LyraHierarchyRow, LyraTaskSourceSummary } from '../../../data-sources.js';
import { normalizeAgentTerminalStatus } from '../../../internal/shared-unions.js';
import { repairComposedFocus } from '../../../internal/focus-navigation.js';
import type { HierarchySourceController } from '../../../internal/hierarchy-source-controller.js';
import { HierarchySourceHostController, type HierarchySourceRuntime } from '../../../internal/lazy-hierarchy-source.js';
import { hierarchySourceStyles } from '../../../internal/hierarchy-source-view.styles.js';
import { sourceLoadError } from '../source-load-error.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import { finiteCount } from '../../../internal/numbers.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import {
  html,
  nothing,
  type TemplateResult,
  type SVGTemplateResult,
  type PropertyValues,
} from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property, query, state } from 'lit/decorators.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { frameConverter, requiredSizeConverter, type LyraFrame, type LyraSize } from '../../../internal/variants.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { composedParentElement, shadowFocusTarget } from '../../../internal/active-element.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { headingLevelConverter, resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';

const TASK_LIST_HEADING_LEVEL = headingLevelConverter('none');
import {
  chevronIcon,
  statusErrorIcon,
  statusIncompleteIcon,
  statusPendingIcon,
  statusRunningIcon,
  statusSuccessIcon,
} from '../../../internal/icons.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { announceVia } from '../../../internal/live-region-announcement.js';
import { styles } from './task-list.styles.js';
import { blankNumberConverter, optionalStringConverter } from '../../../internal/converters.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_taskListCompletedOfTotal, LYRA_DEFAULT_taskListLimit, LYRA_DEFAULT_taskListStepCompletedAnnounce, LYRA_DEFAULT_taskListStepFailedAnnounce, LYRA_DEFAULT_taskListStepIncompleteAnnounce, LYRA_DEFAULT_taskListStepStartedAnnounce } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_collapse, LYRA_DEFAULT_expand, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusIncomplete, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess, LYRA_DEFAULT_taskListLabel, LYRA_DEFAULT_treeNodeMoved, LYRA_DEFAULT_treeSourceError, LYRA_DEFAULT_treeSourceSummary } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** A plan step's lifecycle state — not permission-gated, so there is no `denied` state here
 *  (unlike `<lr-tool-call-chip>`'s status vocabulary, which does need one). `incomplete` is a step
 *  that stopped without finishing (a cancelled run): neither a success nor a failure. */
export type TaskStatus = 'pending' | 'running' | 'success' | 'error' | 'incomplete';

function normalizeTaskStatus(value: unknown): TaskStatus {
  if (value === 'running' || value === 'success' || value === 'error' || value === 'incomplete') return value;
  const terminal = normalizeAgentTerminalStatus(value);
  return terminal === 'cancelled' ? 'incomplete' : terminal ?? 'pending';
}

const DEEP_NESTING_WARNING_KEY = 'lyra-task-list-nesting-depth';
const DEEP_NESTING_WARNING = '<lr-task-list>: task nesting deeper than one level is ignored.';

/** Default ceiling on tasks, including direct children, actually mounted into the DOM; see the class doc. */
const MAX_RENDERED_TASKS = 500;

/** One entry of a windowed list: a task row or the space of the rows that are not mounted. */
interface VirtualEntry {
  readonly key: string | symbol;
  readonly content: TemplateResult;
}
const SPACER_START = Symbol('start');
const SPACER_BEFORE = Symbol('before');
const SPACER_AFTER = Symbol('after');
const SPACER_END = Symbol('end');

const canonicalTaskArrays = new WeakSet<object>();

function validTaskItems(value: unknown): TaskItem[] {
  // Every `children` array that reaches rendering was produced by the task model copy or by the
  // render-limit slice of it, so a missing or foreign value never carries rows.
  return value && typeof value === 'object' && canonicalTaskArrays.has(value) ? value as TaskItem[] : [];
}

interface TaskEntryLocation {
  readonly item: TaskItem;
  readonly parentId: string | null;
}

interface TaskProjection {
  source: readonly TaskItem[];
  items: TaskItem[];
  flat: TaskItem[];
  parentById: ReadonlyMap<string, TaskItem>;
  entryById: ReadonlyMap<string, TaskEntryLocation>;
  valid: boolean;
  unique: boolean;
  completed: number;
  deep: boolean;
  truncated: boolean;
}

function taskArrayLength(values: object): number {
  const value = readOwnDataValue(values, 'length');
  return finiteCount(typeof value === 'number' ? value : 0, 0);
}

/** Copy only the display schema; opaque source metadata never spends the display budget. */
function projectTaskItems(source: readonly TaskItem[]): TaskProjection {
  let childBudget = 10_000;
  let valid = true;
  let deep = false;
  let truncated = false;
  let completed = 0;
  let unique = true;
  const flat: TaskItem[] = [];
  const parentById = new Map<string, TaskItem>();
  const entryById = new Map<string, TaskEntryLocation>();

  const copyChildren = (values: unknown, parentId: string): TaskItem[] => {
    const result: TaskItem[] = [];
    const length = taskArrayLength(values as object);
    const count = Math.min(length, childBudget);
    if (count < length) { truncated = true; valid = false; }
    childBudget -= count;
    for (let index = 0; index < count; index += 1) {
      const value = readOwnDataValue(values as object, String(index));
      if (!isSafeNonArrayObject(value)) { valid = false; continue; }
      const id = readOwnDataValue(value, 'id');
      if (typeof id !== 'string' || !id.trim()) { valid = false; continue; }
      const label = readOwnDataValue(value, 'label');
      const detail = readOwnDataValue(value, 'detail');
      const grandChildren = readOwnDataValue(value, 'children');
      if (isRuntimeArray(grandChildren) && taskArrayLength(grandChildren) > 0) deep = true;
      const item: TaskItem = {
        id,
        label: typeof label === 'string' ? label : '',
        status: normalizeTaskStatus(readOwnDataValue(value, 'status')),
      };
      if (typeof detail === 'string') item.detail = detail;
      Object.freeze(item);
      result.push(item);
      flat.push(item);
      if (entryById.has(id)) unique = false;
      else {
        entryById.set(id, { item, parentId });
      }
    }
    canonicalTaskArrays.add(result);
    Object.freeze(result);
    return result;
  };

  const items: TaskItem[] = [];
  if (isRuntimeArray(source)) {
    const length = taskArrayLength(source);
    const count = Math.min(length, 10_000);
    if (count < length) { truncated = true; valid = false; }
    for (let index = 0; index < count; index += 1) {
      const value = readOwnDataValue(source, String(index));
      if (!isSafeNonArrayObject(value)) { valid = false; continue; }
      const id = readOwnDataValue(value, 'id');
      if (typeof id !== 'string' || !id.trim()) { valid = false; continue; }
      const label = readOwnDataValue(value, 'label');
      const detail = readOwnDataValue(value, 'detail');
      const rawChildren = readOwnDataValue(value, 'children');
      const status = normalizeTaskStatus(readOwnDataValue(value, 'status'));
      const item: TaskItem = {
        id,
        label: typeof label === 'string' ? label : '',
        status,
      };
      if (typeof detail === 'string') item.detail = detail;
      if (status === 'success') completed += 1;
      flat.push(item);
      if (entryById.has(id)) unique = false;
      else {
        parentById.set(id, item);
        entryById.set(id, { item, parentId: null });
      }
      if (isRuntimeArray(rawChildren)) {
        item.children = copyChildren(rawChildren, id);
      }
      Object.freeze(item);
      items.push(item);
    }
  }
  canonicalTaskArrays.add(items);
  Object.freeze(items);
  return { source, items, flat, parentById, entryById, valid, unique, completed, deep, truncated };
}

/** Visual chrome for `<lr-task-list>`'s root — the library's shared container-frame vocabulary. */
export type TaskListAppearance = LyraFrame;

export interface TaskItem {
  /** Unique among every top-level task and direct child while `reorderable`; duplicated data stays
   *  visible but fails closed for reorder requests. */
  id: string;
  label: string;
  status: TaskStatus;
  /** Optional secondary plain-text line, e.g. an error message or a short progress note. */
  detail?: string;
  /** One level of sub-steps. Deeper nesting (a child's own `children`) is ignored. */
  children?: readonly TaskItem[];
}

/** Complete two-level provider preorder with a global top-level task summary. */
export type TaskListSource = LyraHierarchySource<TaskItem, LyraHierarchyQuery, LyraTaskSourceSummary>;
const SOURCE_QUERY: LyraHierarchyQuery = Object.freeze({ search: '', hiddenKinds: Object.freeze([]) });

export interface TaskListToggleDetail {
  expanded: boolean;
}

export interface LyraTaskListEventMap {
  'lr-toggle-request': CustomEvent<TaskListToggleDetail>;
  'lr-toggle': CustomEvent<TaskListToggleDetail>;
  'lr-reorder': CustomEvent<{
    taskId: string;
    parentTaskId: string | null;
    fromIndex: number;
    toIndex: number;
  }>;
}

interface PendingTaskReorder {
  id: string;
  parentId: string | null;
  originalSiblingIds: string[];
  targetSiblingId: string;
  fromIndex: number;
  toIndex: number;
}

const STATUS_ICON: Record<TaskStatus, () => SVGTemplateResult> = {
  pending: statusPendingIcon,
  running: statusRunningIcon,
  success: statusSuccessIcon,
  error: statusErrorIcon,
  incomplete: statusIncompleteIcon,
};

const STATUS_LABEL_KEY: Record<TaskStatus, string> = {
  pending: 'statusPending',
  running: 'statusRunning',
  success: 'statusSuccess',
  error: 'statusError',
  incomplete: 'statusIncomplete',
};

/**
 * `<lr-task-list>` — a live, collapsible tracker for an agent's plan: ordered steps with
 * per-step lifecycle status and one level of nested sub-steps, embedded in the transcript.
 * `items` is controlled and never mutated by this component, mirroring `<lr-stepper>`'s `steps`
 * contract. Unlike stepper's single-`current` navigation control, task-list has no selection and
 * several steps may be `running` at once. Set `reorderable` to request sibling-scoped keyboard
 * moves; the host applies the reordered `items` array. Non-record rows and rows without a nonempty
 * string id are omitted. Reordering additionally requires globally unique ids among every retained
 * top-level task and direct child; duplicate data stays visible but fails closed.
 * The visible header is not a document heading by default (`heading-level="none"`); set
 * `heading-level` from `1`–`6` to expose it at that level in the surrounding document outline.
 * Status changes and confirmed moves are announced through an internal `<lr-live-region>`.
 *
 * The outer items array is an identity-kept readonly snapshot of at most 10,000 entries.
 * Display fields are copied without invoking accessors; direct child input positions share a
 * 10,000-entry projection budget, independent of opaque provider metadata. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * By default, only the first 500 tasks, including direct children, are mounted into the DOM (matching the render ceiling this
 * family's other bounded lists use); the header's "N of M completed" summary still counts every
 * item in `items`, and reorder index math still reads full sibling order from `items` regardless
 * of what is actually rendered.
 *
 * Defined treeSource uses complete provider preorder, limited to top-level tasks and direct
 * children. Its required summary counts top-level tasks independently of visible rows. Source
 * mode supports navigation and expansion, not selection or legacy full-model reorder.
 * @csspart source-list - Bounded provider viewport.
 * @csspart source-row - Provider task tree item and focus owner.
 * @csspart source-label - Task presentation.
 * @csspart source-toggle - Provider expansion/retry control.
 * @csspart source-status - Localized provider state.
 * @csspart source-error - Localized provider failure.
 * @customElement lr-task-list
 * @slot detail-<id> - Dynamic, one per item id (e.g. `slot="detail-step-3"`). Rich detail under
 *   that item's label, after its `detail` text -- typically a `<lr-tool-call-chip>` or file
 *   `<lr-chip>`. Plain-HTML friendly, no render props.
 * @event lr-toggle-request - Cancelable proposal before a header activation changes the panel.
 *   `detail: { expanded }` is the requested state.
 * @event lr-toggle - The header was activated, expanding or collapsing the panel. `detail: {
 *   expanded }`.
 * @event lr-reorder - `detail: { taskId, parentTaskId, fromIndex, toIndex }` —
 *   Ctrl/Cmd+ArrowUp/ArrowDown requests moving the focused task within its own sibling list
 *   (`parentTaskId` is `null` for a
 *   top-level task; indices are sibling-scoped). Only fired while `reorderable` with unique ids;
 *   a boundary key never reparents. A move is announced only after the rendered order confirms it.
 * @csspart base - The outer container.
 * @csspart header - The visible header content (a `<button>` unless `without-collapse` is set, a
 *   plain wrapper otherwise), inside the configurable semantic heading.
 * @csspart label - The `heading` text.
 * @csspart summary - The visible "N of M completed" summary, counting only top-level items.
 * @csspart toggle - The chevron indicator inside the header. Not rendered while `without-collapse`.
 * @csspart body - The list of items, `hidden` while collapsed.
 * @csspart item - One item row (`role="listitem"`); carries `data-status`, `data-id`,
 *   `data-depth` (`"0"` for a top-level item, `"1"` for a child), and is keyboard-focusable only
 *   for valid `reorderable` data.
 * @csspart status-icon - The per-item status glyph.
 * @csspart item-label - The item's `label` text.
 * @csspart item-detail - The item's optional `detail` text.
 * @csspart item-children - The nested `role="list"` wrapper around a top-level item's children.
 * @csspart limit - Visible notice when the plan exceeds the shared render cap.
 * @cssprop [--lr-task-list-spin=var(--lr-duration-ambient) linear] - Running-status icon spin
 *   animation duration/timing.
 * @cssprop [--lr-task-list-compact-header-padding=var(--lr-space-2xs) var(--lr-space-s)] -
 *   `[part="header"]` padding while `size` is `s` or smaller.
 * @cssprop [--lr-task-list-compact-header-gap=var(--lr-space-2xs)] - Gap between `[part="header"]`'s
 *   toggle/label/summary while `size` is `s` or smaller.
 * @cssprop [--lr-task-list-compact-header-font-size=var(--lr-font-size-sm)] - `[part="header"]`
 *   font size while `size` is `s` or smaller.
 * @cssprop [--lr-task-list-compact-gap=var(--lr-space-2xs)] - Gap between `[part="body"]`'s item
 *   rows while `size` is `s` or smaller.
 * @cssprop [--lr-task-list-compact-body-padding=var(--lr-space-2xs) var(--lr-space-s) var(--lr-space-s)] -
 *   `[part="body"]` padding while `size` is `s` or smaller.
 * @cssprop [--lr-task-list-pending-color=var(--lr-color-text-quiet)] - Pending status icon color.
 * @cssprop [--lr-task-list-running-color=var(--lr-color-brand)] - Running status icon color.
 * @cssprop [--lr-task-list-success-color=var(--lr-color-success)] - Success status icon color.
 * @cssprop [--lr-task-list-error-color=var(--lr-color-danger)] - Error status icon color.
 * @cssprop [--lr-task-list-incomplete-color=var(--lr-color-text-quiet)] - Incomplete status icon color.
 * @cssprop [--lr-task-list-bg=var(--lr-color-surface)] - Fill of the outer card
 *   (`[part="base"]`) while `frame="card"`. `frame="plain"` still removes the fill entirely.
 * @cssprop [--lr-task-list-border-color=var(--lr-color-border)] - Colour of the outer card's
 *   border and of the header/body divider, which `frame="plain"` keeps.
 * @cssprop [--lr-task-list-radius=var(--lr-radius)] - Corner radius of the outer card.
 *   `frame="plain"` still squares the corners.
 * @cssprop [--lr-task-list-header-hover-bg=var(--lr-color-brand-quiet)] - Hover background of the collapsible `[part="header"]`.
 * @cssprop --lr-task-list-header-active-bg - Pressed background of the header. Defaults to the hover background mixed by the press step.
 * @cssprop [--lr-task-list-item-hover-bg=var(--lr-color-brand-quiet)] - Hover background of a focusable `[part="item"]`.
 * @cssprop --lr-task-list-item-active-bg - Pressed background of a focusable item. Defaults to the hover background mixed by the press step.
 * @status stable
 * @since 4.0.0
 */
export class LyraTaskList extends LyraElement<LyraTaskListEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    collapse: LYRA_DEFAULT_collapse,
    expand: LYRA_DEFAULT_expand,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    retry: LYRA_DEFAULT_retry,
    statusError: LYRA_DEFAULT_statusError,
    statusIncomplete: LYRA_DEFAULT_statusIncomplete,
    statusPending: LYRA_DEFAULT_statusPending,
    statusRunning: LYRA_DEFAULT_statusRunning,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
    taskListCompletedOfTotal: LYRA_DEFAULT_taskListCompletedOfTotal,
    taskListLabel: LYRA_DEFAULT_taskListLabel,
    taskListLimit: LYRA_DEFAULT_taskListLimit,
    taskListStepCompletedAnnounce: LYRA_DEFAULT_taskListStepCompletedAnnounce,
    taskListStepFailedAnnounce: LYRA_DEFAULT_taskListStepFailedAnnounce,
    taskListStepIncompleteAnnounce: LYRA_DEFAULT_taskListStepIncompleteAnnounce,
    taskListStepStartedAnnounce: LYRA_DEFAULT_taskListStepStartedAnnounce,
    treeNodeMoved: LYRA_DEFAULT_treeNodeMoved,
    treeSourceError: LYRA_DEFAULT_treeSourceError,
    treeSourceSummary: LYRA_DEFAULT_treeSourceSummary,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['items']);
  protected static override readonly identityCollectionProperties = Object.freeze(['items']);

  static override styles = [LyraElement.styles, srOnly, hierarchySourceStyles, styles];

  private _treeSource: TaskListSource | undefined = undefined;
  private readonly sourceSummaries = new WeakMap<object, Readonly<LyraTaskSourceSummary> & { readonly current: () => boolean }>();
  // Source mode loads its provider controller, view and virtualized list on first use.
  /** Paints the provider-backed rows from the lazily loaded hierarchy source view.
   * @renderController HierarchySourceHostController */
  @state() private sourceFailed = false;
  private readonly retrySource = (): void => { this.sourceHost.sync(true); };
  private readonly sourceHost = new HierarchySourceHostController<TaskItem, TaskListSource>(this, {
    registerElements: () => import('../../lr-virtual-list.js'),
    loadFailed: () => {
      this.sourceFailed = true;
      this.limitAnnouncements.announceAssertive(this.localize('treeSourceError'));
    },
    source: () => this._treeSource,
    locale: () => this.effectiveLocale,
    query: () => SOURCE_QUERY,
    wrap: (runtime, source) => this.wrapSource(runtime, source),
    controller: (_runtime, onChange) => ({
      normalize: (value, key) => this.normalizeSourceTask(value, key),
      payload: { maxUnits: 2_000_000, maxRowUnits: 65_536,
        unitsOf: item => item.id.length + item.label.length + (item.detail?.length ?? 0) },
      onChange,
      accepted: () => {},
    }),
    localize: (key, values) => this.localize(key, undefined, values),
    effects: {
      announce: text => this.limitAnnouncements.announcePolite(text),
      rowsTransition: (state, message) => this.limitAnnouncements.transition('source-rows', state, message),
    },
  });
  private get sourceControl(): HierarchySourceController<TaskItem> | undefined {
    return this.sourceHost.control;
  }
  /** Immutable provider preorder; defined sources win over items, even when invalid.
   * Four 100-row pages and one focused row are retained; at most 301 rows mount.
   * Provider metadata owns topology and selection, and summary counts all top-level tasks. Source mode disables legacy reorder.
   * Reassign or requestUpdate() after changing revision. Unset restores legacy items.
   * @default undefined */
  @property({ attribute: false })
  get treeSource(): TaskListSource | undefined { return this._treeSource; }
  set treeSource(value: TaskListSource | undefined) {
    const previous = this._treeSource;
    this._treeSource = value;
    this.sourceFailed = false;
    this.sourceHost.invalidate({ clearWrapper: true });
    this.clearPendingReorder();
    this.previousStatusById.clear();
    this.sourceHost.sync(true);
    this.requestUpdate('treeSource', previous);
  }

  /** Reveal and focus a full-source key; false when absent, disabled or superseded. */
  revealSourceKey(key: string): Promise<boolean> {
    return this.sourceHost.reveal(key);
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return this.sourceHost.settled(() => super.getUpdateComplete());
  }

  private wrapSource(runtime: HierarchySourceRuntime, source: TaskListSource): LyraHierarchySource<TaskItem, LyraHierarchyQuery> {
    const { hierarchyField } = runtime.controller;
    return runtime.summary.createHierarchySummarySource(this, source, {
      captureBinding: () => {
        const version = this.sourceHost.version;
        return () => this.sourceHost.isCurrentBinding(source, version);
      },
      summary: (value, check) => {
        const total = hierarchyField(value, 'total');
        check();
        const completed = hierarchyField(value, 'completed');
        check();
        if (typeof total !== 'number' || typeof completed !== 'number' || !Number.isSafeInteger(total) ||
          !Number.isSafeInteger(completed) || total < 0 || completed < 0 || completed > total)
          throw new TypeError('Invalid task summary');
        return { total, completed };
      },
      row: (value, check) => {
        const copy: Record<string, unknown> = {};
        for (const name of ['key', 'parentKey', 'level', 'position', 'setSize', 'childCount', 'expanded', 'selected', 'disabled', 'selectionState', 'value']) {
          check(); copy[name] = hierarchyField(value, name); check();
        }
        const { level, parentKey, childCount } = copy;
        if (!((level === 1 && parentKey === null) || (level === 2 && typeof parentKey === 'string' && parentKey.length > 0 && childCount === 0)))
          throw new TypeError('Invalid task depth');
        return Object.freeze(copy) as unknown as LyraHierarchyRow<TaskItem>;
      },
      range: (value, range, active, validateRow) => {
        const length = hierarchyField(value, 'length'); active();
        if (!Array.isArray(value) || typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0 || length > range.limit)
          throw new TypeError('Invalid task range');
        const rows: LyraHierarchyRow<TaskItem>[] = [];
        for (let index = 0; index < length; index++) {
          active(); const row = hierarchyField(value, String(index)); active(); rows.push(validateRow(row));
        }
        active(); return rows;
      },
      total: (summary, total) => {
        if (typeof total !== 'number' || summary.total > total) throw new TypeError('Invalid task summary total');
      },
      accepted: (rows, summary, current) => this.sourceSummaries.set(rows, Object.freeze({ ...summary, current })),
      changedMessage: 'Task source changed',
      rangeChangedMessage: 'Task range changed',
      navigationChangedMessage: 'Task navigation changed',
    });
  }

  private normalizeSourceTask(value: unknown, key: string): TaskItem {
    const source = this.treeSource;
    const version = this.sourceHost.version;
    const control = this.sourceControl!;
    const { controller: { hierarchyKey, hierarchyText }, summary: { hierarchySourceFieldReader, captureHierarchyRowAuthority } } = this.sourceHost.runtime!;
    const projection = control.projection;
    const accepted = projection ? this.sourceSummaries.get(projection.rows) : undefined;
    const field = hierarchySourceFieldReader(value, captureHierarchyRowAuthority(this, control,
      () => this.sourceHost.isCurrentBinding(source, version) && this.sourceControl === control,
      accepted?.current), 'Task source changed');
    const id = hierarchyKey(field('id'));
    if (id !== key) throw new TypeError('Task key mismatch');
    const label = hierarchyText(field('label'));
    const status = normalizeTaskStatus(field('status'));
    const detail = field('detail');
    return Object.freeze({ id, label, status, ...(detail === undefined ? {} : { detail: hierarchyText(detail) }) });
  }

  /** The plan. Controlled and never mutated by this component -- pass a new array to update it.
   *  Runtime non-record rows and rows without a nonempty string id are omitted before rendering,
   *  summaries, announcements, and reorder validation. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) items: readonly TaskItem[] = [];

  /** Maximum rendered tasks including direct children; bounded to 1–5,000, default 500. */
  @property({ converter: blankNumberConverter(500), attribute: 'max-nodes' }) maxNodes = 500;

  private taskProjection?: TaskProjection;
  private renderedProjection?: {
    model: TaskProjection;
    limit: number;
    items: TaskItem[];
    totalNodes: number;
    visibleIds: ReadonlySet<string>;
    truncated: boolean;
  };
  private get effectiveMaxNodes(): number { return Math.max(1, Math.min(5_000, finiteCount(this.maxNodes, MAX_RENDERED_TASKS))); }
  private taskModel(): TaskProjection {
    if (!this.taskProjection || this.taskProjection.source !== this.items) this.taskProjection = projectTaskItems(this.items);
    return this.taskProjection;
  }
  private visibleTaskItems(): TaskItem[] {
    const model = this.taskModel();
    const limit = this.effectiveMaxNodes;
    if (this.renderedProjection?.model !== model || this.renderedProjection.limit !== limit) {
      const items = this.renderedTaskItems(model.items);
      let totalNodes = 0;
      const visibleIds = new Set<string>();
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index]!;
        visibleIds.add(item.id);
        totalNodes += 1;
        const children = validTaskItems(item.children);
        totalNodes += children.length;
        for (let childIndex = 0; childIndex < children.length; childIndex += 1) {
          visibleIds.add(children[childIndex]!.id);
        }
      }
      this.renderedProjection = { model, limit, items, totalNodes, visibleIds, truncated: this.renderedTasksTruncated };
    }
    this.renderedTasksTruncated = this.renderedProjection.truncated || model.truncated || !!publicCollectionTruncation(this, 'items');
    return this.renderedProjection.items;
  }
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === 'collapsed') markVetoGuardWrite(this.collapsedWrites);
    if (this._treeSource !== undefined && args[0] === undefined) { this.sourceHost.invalidate(); this.sourceHost.sync(true); }
    if (this._treeSource === undefined && args[0] === 'items' && this.taskProjection?.source !== this.items) {
      this.taskProjection = undefined;
      this.taskModel();
    }
    super.requestUpdate(...args);
  }

  /** Opts into Ctrl/Cmd+ArrowUp/ArrowDown reorder requests. `items` remains host-owned: the
   *  component never moves a task until the host reassigns a confirmed sibling order. All ids
   *  across top-level tasks and direct children must be unique; otherwise the feature fails closed
   *  with no row tab stops or `lr-reorder` requests. */
  @property({ type: Boolean, reflect: true }) reorderable = false;

  /** Optional visible section title. Omission localizes `taskListLabel`; any supplied string,
   *  including `'Tasks'` or `''`, is rendered verbatim. */
  @property({ converter: optionalStringConverter }) heading?: string;

  /** Semantic level of the visible header. Use `none` to keep the visual header without exposing
   *  it to heading navigation. Invalid untyped values resolve to that default `none`.
   *  @default 'none' */
  @property({ attribute: 'heading-level', reflect: true, converter: TASK_LIST_HEADING_LEVEL })
  headingLevel: LyraHeadingLevel = 'none';

  private readonly collapsedWrites = new VetoWriteGuard();
  /** Hides the body (item list). The list starts shown -- this is a progress surface, not a
   *  details disclosure a reader opts into. */
  @property({ type: Boolean, reflect: true }) collapsed = false;

  /** Renders the header as a static heading (no button, no toggle affordance); `collapsed` can
   *  still be set programmatically by the host, just not toggled via the UI. */
  @property({ type: Boolean, attribute: 'without-collapse' }) withoutCollapse = false;

  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the header/body
   * padding and item gap for dense contexts (a plan tracker nested in an already-padded transcript
   * row) -- same convention as `lr-agent-run`'s `size`. `m` (the default) and larger keep the full
   * padding. Purely a density knob: the border and background stay, so use `frame="plain"` instead
   * to drop the chrome entirely.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Visual chrome, in the library's shared container-frame vocabulary. `'card'` (the default)
   *  keeps the bordered, filled box. `'plain'` removes `[part="base"]`'s border, background, and
   *  corner radius, so a list embedded in the transcript inside a container that already draws a
   *  border (an agent-run panel, a message bubble) doesn't double it.
   *  @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  frame: LyraFrame = 'card';

  @query(`${tag('live-region')}[mode="polite"]`) private politeLiveRegion?: LyraLiveRegion;
  @query(`${tag('live-region')}[mode="assertive"]`) private assertiveLiveRegion?: LyraLiveRegion;

  private readonly headerId = nextId('task-list-header');
  private readonly bodyId = nextId('task-list-body');

  /** `true` until the first completed update -- gates the status-change announcements below so a
   *  freshly-mounted list never announces whatever statuses its very first `items` happens to
   *  carry (mirrors `<lr-chat-message>`'s identical `isMounting` gate for its own status-change
   *  announcement). */
  private isMounting = true;
  private readonly limitAnnouncements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private previouslyTruncated = false;
  private renderedTasksTruncated = false;

  /** Last-seen status per item id, one level deep (top-level items plus their direct children) --
   *  diffed against the incoming `items` on every update to decide what to announce. */
  private previousStatusById = new Map<string, TaskStatus>();
  private pendingReorder?: PendingTaskReorder;
  private pendingFocusId: string | null = null;
  @state() private virtualWindowStart = 0;
  private virtualItemHeight = 0;
  private virtualViewportHeight = 600;
  private virtualScrollTarget: HTMLElement | Window | null = null;
  private virtualScrollFrame = 0;

  /** Focuses the disclosure button, waiting for the first render if connected.
   *  With `withoutCollapse`, uses native host focus. */
  override focus(options?: FocusOptions): void {
    if (!this.withoutCollapse && this.deferFocusUntilRendered(options)) return;
    const header = this.headerButton;
    if (header) header.focus(options);
    else super.focus(options);
  }

  /** Removes focus from the disclosure button, or from the host with `withoutCollapse`. */
  override blur(): void {
    const header = this.headerButton;
    if (header) header.blur();
    else super.blur();
  }

  /** Activates the rendered disclosure button through the cancelable toggle lifecycle.
   *  With `withoutCollapse`, uses native host click behavior. */
  override click(): void {
    if (deferClick(this)) return;
    const header = this.headerButton;
    if (header) header.click();
    else super.click();
  }

  private get headerButton(): HTMLButtonElement | null {
    if (this.withoutCollapse) return null;
    return this.renderRoot?.querySelector<HTMLButtonElement>('button[part="header"]') ?? null;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.get('collapsed') === false && this.collapsed) {
      const body = this.renderRoot.querySelector('[part="body"]');
      if (body) repairComposedFocus(body, () => this.headerButton);
    }
    if (this.treeSource !== undefined) {
      this.sourceHost.sync();
      this.clearPendingReorder();
      return;
    }
    if (this.reorderable && (changed.has('items') || changed.has('maxNodes') || changed.has('reorderable') || changed.has('treeSource'))) {
      const items = this.visibleTaskItems();
      if (this.rovingItemId === undefined || !this.renderedProjection!.visibleIds.has(this.rovingItemId)) {
        this.rovingItemId = items[0]?.id;
      }
    }
    if (changed.has('reorderable') && !this.reorderable) this.clearPendingReorder();
    if (changed.has('items')) {
      if (this.taskModel().deep) devWarnOnce(DEEP_NESTING_WARNING_KEY, DEEP_NESTING_WARNING);
      this.capturePendingReorderFocus();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const wasMounting = this.isMounting || !this.isConnected;
    this.isMounting = !this.isConnected;
    if (this.treeSource !== undefined) {
      this.detachVirtualScroll();
      this.sourceHost.updateEffects();
      return;
    }
    const virtualized = this.isVirtualized();
    if (virtualized) {
      this.attachVirtualScroll();
      if (this.virtualItemHeight <= 0) {
        const first = this.renderRoot.querySelector<HTMLElement>('[part="item"][data-depth="0"]');
        if (first && first.offsetHeight > 0) {
          this.virtualItemHeight = first.offsetHeight;
          // The spacers were sized with an estimate; correct the scroll range at once.
          void this.updateComplete.then(() => { this.requestUpdate(); });
        }
      }
    } else if (this.virtualScrollTarget) {
      this.detachVirtualScroll();
    }
    if (changed.has('items') || changed.has('treeSource')) {
      this.diffAndAnnounce(wasMounting || changed.has('treeSource'));
    }
    if (changed.has('items')) {
      this.confirmPendingReorder();
    }
    if (!wasMounting && this.renderedTasksTruncated && !this.previouslyTruncated) {
      this.limitAnnouncements.announcePolite(this.localize('taskListLimit', undefined, {
        count: getPlainNumberFormat(this.effectiveLocale).format(this.effectiveMaxNodes),
      }));
    }
    this.previouslyTruncated = this.renderedTasksTruncated;
  }

  override disconnectedCallback(): void {
    this.renderRoot.removeEventListener('focus', this.onRenderRootFocus, true);
    this.detachVirtualScroll();
    this.virtualItemHeight = 0;
    this.sourceHost.invalidate({ clearAnnouncement: true });
    super.disconnectedCallback();
    this.isMounting = true;
    this.previousStatusById.clear();
    this.clearPendingReorder();
  }

  override connectedCallback(): void {
    const reconnecting = this.hasUpdated;
    this.isMounting = true;
    this.previousStatusById.clear();
    super.connectedCallback();
    this.renderRoot.addEventListener('focus', this.onRenderRootFocus, true);
    if (reconnecting) this.requestUpdate('items');
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.limitAnnouncements.adopted();
    this.virtualItemHeight = 0;
    this.sourceHost.invalidate({ clearAnnouncement: true });
    this.sourceHost.adopted();
    this.sourceHost.sync(true);
  }

  private renderedTaskItems(items: readonly TaskItem[]): TaskItem[] {
    const rendered: TaskItem[] = [];
    let remaining = this.effectiveMaxNodes;
    let truncated = false;
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index]!;
      if (remaining === 0) { truncated = true; break; }
      remaining -= 1;
      const children = validTaskItems(item.children);
      if (children.length === 0) {
        rendered.push(item);
        continue;
      }
      if (children.length <= remaining) {
        remaining -= children.length;
        rendered.push(item);
        continue;
      }
      const visibleChildren = children.slice(0, remaining);
      canonicalTaskArrays.add(visibleChildren);
      remaining = 0;
      truncated = true;
      rendered.push({ ...item, children: visibleChildren });
    }
    this.renderedTasksTruncated = truncated;
    return rendered;
  }

  private diffAndAnnounce(firstSight: boolean): void {
    const politeRegion = this.politeLiveRegion;
    const assertiveRegion = this.assertiveLiveRegion;
    const nextMap = new Map<string, TaskStatus>();
    let lastPolite: { readonly status: 'running' | 'success' | 'incomplete'; readonly label: string } | undefined;
    let lastAssertiveLabel: string | undefined;
    const flat = this.taskModel().flat;
    for (let index = 0; index < flat.length; index += 1) {
      const item = flat[index]!;
      const status = item.status;
      nextMap.set(item.id, status);
      if (!firstSight) {
        const previous = this.previousStatusById.get(item.id);
        if (previous !== undefined && previous !== status) {
          if (status === 'error') {
            lastAssertiveLabel = item.label;
          } else if (status === 'running' || status === 'success' || status === 'incomplete') {
            lastPolite = { status, label: item.label };
          }
        }
      }
    }
    this.previousStatusById = nextMap;
    // Emit at most one polite and one assertive announcement per synchronous batch so bulk updates
    // stay responsive while retaining both channels and hearing the latest transition immediately.
    if (lastPolite) {
      let politeText: string;
      if (lastPolite.status === 'running') {
        politeText = this.localize('taskListStepStartedAnnounce', undefined, { label: lastPolite.label });
      } else if (lastPolite.status === 'success') {
        politeText = this.localize('taskListStepCompletedAnnounce', undefined, { label: lastPolite.label });
      } else {
        politeText = this.localize('taskListStepIncompleteAnnounce', undefined, {
          label: lastPolite.label,
          status: this.localize('statusIncomplete'),
        });
      }
      announceVia(politeRegion, this.limitAnnouncements, politeText);
    }
    if (lastAssertiveLabel !== undefined) {
      announceVia(assertiveRegion, this.limitAnnouncements,
        this.localize('taskListStepFailedAnnounce', undefined, { label: lastAssertiveLabel }), 'assertive');
    }
  }

  private toggle = (): void => {
    if (this.withoutCollapse) return;
    const expanded = this.collapsed;
    const version = this.sourceHost.version;
    const owner = this.ownerDocument;
    const mark = this.collapsedWrites.open();
    if (this.emit('lr-toggle-request', { expanded }, { cancelable: true }).defaultPrevented) return;
    // A listener that wrote `collapsed`, also with its current value, has answered the request.
    if (this.collapsedWrites.touchedSince(mark)) return;
    if (!this.isConnected || this.ownerDocument !== owner || this.sourceHost.version !== version || this.withoutCollapse || this.collapsed !== expanded) return;
    this.collapsed = !expanded;
    this.emit('lr-toggle', { expanded });
  };

  private idsAreUnique(): boolean { return this.taskModel().unique; }

  private canReorderItems(): boolean {
    if (this.treeSource !== undefined) return false;
    const model = this.taskModel();
    return this.reorderable && model.valid && model.unique;
  }

  private siblingItems(parentId: string | null): readonly TaskItem[] | undefined {
    const model = this.taskModel();
    return parentId === null ? model.items : model.parentById.get(parentId)?.children;
  }

  private requestReorder(item: TaskItem, parentId: string | null, delta: 1 | -1): void {
    // The caller found the task under this parent, so its sibling list exists.
    const siblings = this.siblingItems(parentId)!;
    const fromIndex = siblings.findIndex((candidate) => candidate.id === item.id);
    const toIndex = fromIndex + delta;
    if (fromIndex < 0 || toIndex < 0 || toIndex >= siblings.length) return;
    this.pendingReorder = {
      id: item.id,
      parentId,
      originalSiblingIds: siblings.map((candidate) => candidate.id),
      targetSiblingId: siblings[toIndex]!.id,
      fromIndex,
      toIndex,
    };
    this.pendingFocusId = null;
    this.emit('lr-reorder', {
      taskId: item.id,
      parentTaskId: parentId,
      fromIndex,
      toIndex,
    });
  }

  private findTaskEntryById(id: string): TaskEntryLocation | undefined {
    this.visibleTaskItems();
    return this.renderedProjection!.visibleIds.has(id) ? this.taskModel().entryById.get(id) : undefined;
  }

  /** Only direct row key presses can request a move. This leaves Ctrl/Cmd+Arrow on slotted detail
   * controls (and a nested row bubbling through its parent row) to the focused control itself. */
  private readonly onBodyKeyDown = (event: KeyboardEvent): void => {
    if (this.treeSource !== undefined || !this.canReorderItems() || event.defaultPrevented || event.shiftKey) return;
    const target = event.composedPath()[0];
    if (!isHtmlElement(target) || !target.isConnected || target.getAttribute('part') !== 'item') return;
    const id = target.dataset['id'];
    if (id === undefined) return;
    this.visibleTaskItems();
    // Every task counts, not only the mounted window of a long list.
    const ids = [...this.renderedProjection!.visibleIds];
    const next = resolveListMove(event, { current: ids.indexOf(id),
      count: ids.length, orientation: 'vertical', wrap: false, clamp: true });
    if (next !== null) {
      event.preventDefault();
      this.moveFocusTo(ids[next]!);
      return;
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing || event.keyCode === 229) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    const entry = this.findTaskEntryById(id);
    if (!entry) return;
    // ArrowUp/ArrowDown describe sibling order and do not swap under RTL.
    event.preventDefault();
    this.requestReorder(entry.item, entry.parentId, event.key === 'ArrowDown' ? 1 : -1);
  };

  private capturePendingReorderFocus(): void {
    const pending = this.pendingReorder;
    if (!pending) return;
    const active = shadowFocusTarget(this);
    this.pendingFocusId =
      isHtmlElement(active) && active.getAttribute('part') === 'item' && active.dataset['id'] === pending.id
        ? pending.id
        : null;
  }

  /** Announce only after the host's controlled refresh proves the exact sibling swap. Unrelated
   * updates retain a request, while a missing or divergent sibling list rejects it. */
  private confirmPendingReorder(): void {
    const pending = this.pendingReorder;
    if (!pending) return;
    const siblings = this.siblingItems(pending.parentId);
    if (!siblings || !this.idsAreUnique()) {
      this.clearPendingReorder();
      return;
    }
    const siblingIds = siblings.map((item) => item.id);
    const orderChanged =
      siblingIds.length !== pending.originalSiblingIds.length ||
      siblingIds.some((id, index) => id !== pending.originalSiblingIds[index]);
    if (!orderChanged) return;

    this.pendingReorder = undefined;
    const restoreFocus = this.pendingFocusId === pending.id;
    this.pendingFocusId = null;
    if (
      siblingIds[pending.toIndex] !== pending.id ||
      siblingIds[pending.fromIndex] !== pending.targetSiblingId
    ) {
      return;
    }
    const moved = siblings[pending.toIndex]!;
    announceVia(
      this.politeLiveRegion,
      this.limitAnnouncements,
      this.localize('treeNodeMoved', undefined, {
        label: moved.label,
        index: getPlainNumberFormat(this.effectiveLocale).format(pending.toIndex + 1),
        total: getPlainNumberFormat(this.effectiveLocale).format(siblings.length),
      }),
    );
    if (restoreFocus) this.focusItem(pending.id);
  }

  /** Focuses a task, first moving the mounted window to it when it lies outside. */
  private moveFocusTo(id: string): void {
    const projection = this.renderedProjection!;
    if (this.isVirtualized()) {
      const index = this.topItemIndex(id);
      const { start, end } = this.virtualRange(projection.items, projection.totalNodes);
      if (index < start || index >= end) {
        this.rovingItemId = id;
        this.virtualWindowStart = Math.max(0, index - 4);
        void this.updateComplete.then(() => { if (this.rovingItemId === id) this.focusItem(id); });
        return;
      }
    }
    this.focusItem(id);
  }

  /** The position of the top-level task that is, or contains, `id`; -1 without one. */
  private topItemIndex(id: string | undefined): number {
    if (id === undefined) return -1;
    const topId = this.taskModel().entryById.get(id)?.parentId ?? id;
    return this.renderedProjection!.items.findIndex((item) => item.id === topId);
  }

  private virtualRange(items: readonly TaskItem[], totalNodes: number): { start: number; end: number; itemHeight: number } {
    const itemHeight = this.estimatedTopItemHeight(items, totalNodes);
    const visibleCount = Math.max(1, Math.ceil(this.virtualViewportHeight / itemHeight));
    const start = Math.max(0, Math.min(items.length - 1, this.virtualWindowStart));
    return { start, end: Math.min(items.length, start + visibleCount + 8), itemHeight };
  }

  private focusItem(id: string): void {
    const ownerCss = this.ownerDocument.defaultView?.CSS;
    const row = typeof ownerCss?.escape === 'function'
      ? this.renderRoot.querySelector<HTMLElement>(`[part="item"][data-id="${ownerCss.escape(id)}"]`)
      : [...this.renderRoot.querySelectorAll<HTMLElement>('[part="item"]')].find(
          (candidate) => candidate.dataset['id'] === id,
        );
    row?.focus();
  }

  private clearPendingReorder(): void {
    this.pendingReorder = undefined;
    this.pendingFocusId = null;
  }

  @state() private rovingItemId?: string;

  private readonly onRenderRootFocus = (event: Event): void => {
    if (!this.isConnected || this.treeSource !== undefined) return;
    const target = event.target;
    if (!isHtmlElement(target) || target.getAttribute('part') !== 'item') return;
    this.rovingItemId = target.dataset['id'];
  };

  private isVirtualized(): boolean {
    if (this.treeSource !== undefined || this.collapsed) return false;
    const projection = this.renderedProjection;
    return Boolean(projection && projection.totalNodes > 1_000 && projection.items.length > 1);
  }

  private estimatedTopItemHeight(items: readonly TaskItem[], totalNodes: number): number {
    if (this.virtualItemHeight > 0) return this.virtualItemHeight;
    const avgNodes = totalNodes / items.length;
    return Math.max(36, Math.round(avgNodes * 36));
  }

  private resolveVirtualScrollTarget(): HTMLElement | Window | null {
    const ownerWindow = this.ownerDocument.defaultView;
    if (!ownerWindow) return null;
    for (let node: Element | null = this; node !== null; node = composedParentElement(node)) {
      if (!isHtmlElement(node)) continue;
      const overflowY = ownerWindow.getComputedStyle(node).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll') return node;
    }
    return ownerWindow;
  }

  private syncVirtualScrollPosition(): void {
    const target = this.virtualScrollTarget;
    const projection = this.renderedProjection;
    if (!target || !projection || !this.isVirtualized()) return;
    const ownerWindow = this.ownerDocument.defaultView;
    if (!ownerWindow) return;
    let scrollTop = 0;
    let viewportHeight = 600;
    if (target === this) {
      scrollTop = this.scrollTop;
      viewportHeight = this.clientHeight || 600;
    } else if (isHtmlElement(target)) {
      const hostRect = this.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      scrollTop = Math.max(0, targetRect.top - hostRect.top);
      viewportHeight = target.clientHeight || 600;
    } else {
      const hostRect = this.getBoundingClientRect();
      scrollTop = Math.max(0, -hostRect.top);
      viewportHeight = ownerWindow.innerHeight || 600;
    }
    this.virtualViewportHeight = viewportHeight;
    const itemHeight = this.estimatedTopItemHeight(projection.items, projection.totalNodes);
    const nextStart = Math.max(0, Math.min(projection.items.length - 1, Math.floor(scrollTop / itemHeight) - 4));
    if (nextStart !== this.virtualWindowStart) {
      this.virtualWindowStart = nextStart;
    }
  }

  private readonly onVirtualScroll = (): void => {
    if (this.virtualScrollFrame !== 0) return;
    const ownerWindow = this.ownerDocument.defaultView;
    if (!ownerWindow?.requestAnimationFrame) return;
    this.virtualScrollFrame = ownerWindow.requestAnimationFrame(() => {
      this.virtualScrollFrame = 0;
      if (!this.isConnected || this.treeSource !== undefined) return;
      this.syncVirtualScrollPosition();
    });
  };

  private attachVirtualScroll(): void {
    const target = this.resolveVirtualScrollTarget();
    if (target === this.virtualScrollTarget) return;
    this.detachVirtualScroll();
    if (!target) return;
    this.virtualScrollTarget = target;
    target.addEventListener('scroll', this.onVirtualScroll, { passive: true });
  }

  private detachVirtualScroll(): void {
    if (this.virtualScrollFrame !== 0) {
      this.ownerDocument.defaultView?.cancelAnimationFrame(this.virtualScrollFrame);
      this.virtualScrollFrame = 0;
    }
    if (this.virtualScrollTarget) {
      this.virtualScrollTarget.removeEventListener('scroll', this.onVirtualScroll);
      this.virtualScrollTarget = null;
    }
  }

  private renderItem(
    item: TaskItem,
    depth: 0 | 1,
    canReorder: boolean,
    statusLabels: Partial<Record<TaskStatus, string>>,
  ): TemplateResult {
    const status = item.status;
    const statusLabel = (statusLabels[status] ??= this.localize(STATUS_LABEL_KEY[status]));
    const children = depth === 0 ? validTaskItems(item.children) : [];
    const hasChildren = children.length > 0;
    return html`
      <div
        part="item"
        role="listitem"
        data-status=${status}
        data-id=${item.id}
        data-depth=${depth}
        tabindex=${canReorder ? (item.id === this.rovingItemId ? '0' : '-1') : nothing}
      >
        <span part="status-icon" aria-hidden="true">${STATUS_ICON[status]()}</span>
        <span class="sr-only">${statusLabel}</span>
        <span part="item-label">${item.label}</span>
        ${item.detail ? html`<span part="item-detail">${item.detail}</span>` : nothing}
        <slot name=${`detail-${item.id}`}></slot>
        ${hasChildren
          ? html`<div part="item-children" role="list">
              ${canReorder
                ? repeat(
                    children,
                    (child) => child.id,
                    (child) => this.renderItem(child, 1, canReorder, statusLabels),
                  )
                : children.map((child) => this.renderItem(child, 1, canReorder, statusLabels))}
            </div>`
          : nothing}
      </div>
    `;
  }

  private renderLegacyItems(
    renderedItems: readonly TaskItem[],
    canReorder: boolean,
    statusLabels: Partial<Record<TaskStatus, string>>,
  ): TemplateResult {
    const projection = this.renderedProjection;
    if (!projection || projection.totalNodes <= 1_000 || renderedItems.length <= 1) {
      return canReorder
        ? html`${repeat(renderedItems, (item) => item.id, (item) => this.renderItem(item, 0, canReorder, statusLabels))}`
        : html`${renderedItems.map((item) => this.renderItem(item, 0, canReorder, statusLabels))}`;
    }
    const { start, end, itemHeight } = this.virtualRange(renderedItems, projection.totalNodes);
    // The row that owns the tab stop stays mounted, at its own place, while it is scrolled away.
    const pinned = canReorder ? this.topItemIndex(this.rovingItemId) : -1;
    const row = (index: number): VirtualEntry => ({
      key: renderedItems[index]!.id,
      content: this.renderItem(renderedItems[index]!, 0, canReorder, statusLabels),
    });
    const spacer = (key: symbol, from: number, to: number): VirtualEntry[] => to > from ? [{
      key,
      content: html`<div class="virtual-spacer" aria-hidden="true" role="presentation" style=${styleMap({ 'block-size': `${(to - from) * itemHeight}px` })}></div>`,
    }] : [];
    const before = pinned >= 0 && pinned < start;
    const after = pinned >= end;
    const entries = [
      ...spacer(SPACER_START, 0, before ? pinned : start),
      ...(before ? [row(pinned), ...spacer(SPACER_BEFORE, pinned + 1, start)] : []),
      ...renderedItems.slice(start, end).map((_item, offset) => row(start + offset)),
      ...(after ? [...spacer(SPACER_AFTER, end, pinned), row(pinned)] : []),
      ...spacer(SPACER_END, after ? pinned + 1 : end, renderedItems.length),
    ];
    // One keyed list in task order: a row that becomes pinned keeps its element and its focus.
    return html`${repeat(entries, (entry) => entry.key, (entry) => entry.content)}`;
  }

  override render(): TemplateResult {
    const label = this.heading == null ? this.localize('taskListLabel') : this.heading;
    const ariaLabel = hostAriaLabel(this) ?? label;
    const sourceMode = this.treeSource !== undefined;
    const model = sourceMode ? undefined : this.taskModel();
    const projection = this.sourceHost.existingControl?.projection;
    const sourceSummary = sourceMode && projection ? this.sourceSummaries.get(projection.rows) : undefined;
    const total = sourceMode ? sourceSummary?.total : model!.items.length;
    const completed = sourceMode ? sourceSummary?.completed : model!.completed;
    const renderedItems = sourceMode ? [] : this.visibleTaskItems();
    const canReorder = this.canReorderItems();
    const number = getPlainNumberFormat(this.effectiveLocale);
    const statusLabels: Partial<Record<TaskStatus, string>> = {};
    const summary = total === undefined || completed === undefined ? '' : this.localize('taskListCompletedOfTotal', undefined, {
      completed: number.format(completed),
      total: number.format(total),
    });
    const headingLevel = resolveHeadingLevel(this.headingLevel, 'none');
    const header = !this.withoutCollapse
      ? html`
          <button
            part="header"
            type="button"
            id=${this.headerId}
            aria-expanded=${this.collapsed ? 'false' : 'true'}
            aria-controls=${this.bodyId}
            @click=${this.toggle}
          >
            <span part="toggle" aria-hidden="true">${chevronIcon()}</span>
            <span part="label">${label}</span>
            <span part="summary">${summary}</span>
          </button>
        `
      : html`
          <div part="header" id=${this.headerId}>
            <span part="label">${label}</span>
            <span part="summary">${summary}</span>
          </div>
        `;

    return html`
      <div part="base">
        <div role=${headingLevel ? 'heading' : nothing} aria-level=${headingLevel ?? nothing}>
          ${header}
        </div>
        <div
          part="body"
          id=${this.bodyId}
          role=${sourceMode ? nothing : 'list'}
          aria-label=${sourceMode ? nothing : ariaLabel}
          ?hidden=${this.collapsed}
          @keydown=${this.onBodyKeyDown}
        >
          ${sourceMode ? this.renderSource(ariaLabel) : this.renderLegacyItems(renderedItems, canReorder, statusLabels)}
        </div>
        ${!sourceMode && this.renderedTasksTruncated
          ? html`<p part="limit" role="note">${this.localize('taskListLimit', undefined, {
              count: number.format(this.effectiveMaxNodes),
            })}</p>`
          : nothing}
        <lr-live-region mode="polite"></lr-live-region>
        <lr-live-region mode="assertive"></lr-live-region>
      </div>
    `;
  }

  private renderSource(ariaLabel: string): TemplateResult | typeof nothing {
    return this.sourceHost.renderView({
        label: ariaLabel, rtl: () => this.effectiveDirection === 'rtl', multiple: false,
        loading: this.localize('loading'), error: this.localize('treeSourceError'), empty: this.localize('noData'),
        retry: this.localize('retry'), expand: this.localize('expand'), collapse: this.localize('collapse'),
        // Rows are named by their rendered label content, so slotted detail stays in the name.
        summary: this.sourceHost.summary(), select: () => {},
        content: item => html`<span class="source-task" data-status=${item.status}>
          <span part="status-icon" aria-hidden="true">${STATUS_ICON[item.status]()}</span>
          <span class="sr-only">${this.localize(STATUS_LABEL_KEY[item.status])}</span>
          <span part="item-label">${item.label}</span>
          ${item.label.trim() ? nothing : html`<span class="sr-only">${item.id}</span>`}
          ${item.detail ? html`<span part="item-detail">${item.detail}</span>` : nothing}
          <slot name=${`detail-${item.id}`}></slot>
        </span>`,
      }) ?? (this.sourceFailed ? sourceLoadError(this.localize('treeSourceError'), this.localize('retry'), this.retrySource) : nothing);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-task-list': LyraTaskList;
  }
}
