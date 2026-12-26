import type { PropertyValues } from 'lit';
import type { AnnouncementSinkController } from '../../../internal/announcer.js';
import { ensureLazyChildren } from '../../../internal/lazy-children.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import { readPersistedState, writePersistedState } from '../../../internal/persisted-state.js';
import { isPersistedPropertyExplicitlySet } from '../../../internal/persisted-restore.js';
import { trimKeySetToLimit, warnInertPriorityConfig } from './table-collection.js';
import type { TableEditing } from './table-editing.js';
import type { TableGeometry } from './table-geometry.js';
import type { TableNavigation } from './table-navigation.js';
import type { TableResize } from './table-resize.js';
import type {
  LyraTableEventMap,
  OwnedAnimationFrame,
  TableColumn,
  TableExpansionMode,
  TableSelectionMode,
  TableStackMode,
} from './table-support.js';
import type { TableView } from './table-view.js';

/** Host surface coordinated by `TableLifecycle`. */
export interface TableLifecycleHost<T, K extends string | number> extends LyraElement<LyraTableEventMap<T, K>> {
  readonly columns: readonly TableColumn<T>[];
  readonly rows: readonly T[];
  readonly rowsTruncated: boolean;
  readonly stack: TableStackMode;
  readonly selectionMode: TableSelectionMode;
  readonly expansionMode: TableExpansionMode;
  selectedRowKeys: readonly K[];
  expandedRowKeys: readonly K[];
  readonly filterable: boolean;
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly error: boolean;
  readonly errorHeading?: string;
  readonly announce: boolean;
  readonly revealColumnsLabel?: string;
  readonly columnsHideLabel?: string;
  priorityColumnsVisible: boolean;
  readonly storageKey?: string;
}

/** Hooks into `LyraTable` state managed across `willUpdate`, `updated`, and layout frames. */
export interface TableLifecycleHooks<T, K extends string | number> {
  readonly localize: LyraElement<LyraTableEventMap<T, K>>['localize'];
  readonly formatLocaleNumber: (value: number) => string;
  readonly isStacked: () => boolean;
  readonly isAutoStacked: () => boolean;
  readonly setAutoStacked: (value: boolean) => void;
  readonly retainsRowsDuringLoad: () => boolean;
  readonly loadingText: () => string;
  readonly loadingMoreText: () => string;
  readonly errorHeadingText: () => string;
  readonly multipleSelectionLimit: () => number;
  readonly getSelectedKeys: () => Set<string | number>;
  readonly commitSelectedKeys: (next: Set<string | number>) => void;
  readonly getExpandedKeys: () => Set<string | number>;
  readonly asKeyList: (keys: readonly (string | number)[]) => readonly K[];
  readonly seedFirstRenderState: (callback: () => void) => void;
}

/** Coordinates table layout geometry, priority-column persistence, mode clamping, and live announcements. */
export class TableLifecycle<T, K extends string | number> {
  private firstUpdateAnnouncementsReady = false;
  private persistReady = false;
  private layoutFrame: OwnedAnimationFrame | null = null;

  constructor(
    private readonly host: TableLifecycleHost<T, K>,
    readonly announcements: AnnouncementSinkController,
    private readonly view: TableView<T>,
    private readonly navigation: TableNavigation<T>,
    private readonly geometry: TableGeometry<T>,
    private readonly editing: TableEditing<T>,
    private readonly resize: TableResize<T>,
    private readonly hooks: TableLifecycleHooks<T, K>,
  ) {}

  private get storageFullKey(): string | undefined {
    return this.host.storageKey ? `lr-table:${this.host.storageKey}` : undefined;
  }

  readonly restorePriorityColumnsVisible = (): void => {
    const parsed = readPersistedState(
      this.storageFullKey,
      (value): value is { priorityColumnsVisible?: unknown } => typeof value === 'object' && value !== null,
      this.host,
    );
    if (
      parsed &&
      typeof parsed.priorityColumnsVisible === 'boolean' &&
      !isPersistedPropertyExplicitlySet(this.host, 'priorityColumnsVisible') &&
      parsed.priorityColumnsVisible !== this.host.priorityColumnsVisible
    ) {
      this.host.priorityColumnsVisible = parsed.priorityColumnsVisible;
      if (this.host.hasUpdated) this.persistReady = false;
    }
  };

  syncLayoutGeometry(): void {
    if (this.geometry.prioritiesStale) this.geometry.resetPriorities();
    const wasStacked = this.hooks.isStacked();
    this.syncAutoStack();
    const stacked = this.hooks.isStacked();
    const priorityWrites: (() => void)[] = [];
    if (!wasStacked || stacked) this.geometry.measurePriorities(priorityWrites, stacked);
    for (const apply of priorityWrites) apply();
    const writes: (() => void)[] = [];
    this.geometry.syncAutoScrollMode(writes);
    this.geometry.applyStickyOffsets(writes);
    this.resize.syncResizeHandleValues(writes);
    for (const apply of writes) apply();
  }

  syncAutoStack(): void {
    if (this.host.stack !== 'auto') return;
    const base = this.host.renderRoot.querySelector<HTMLElement>('[part="base"]');
    const probe = this.host.renderRoot.querySelector<HTMLElement>('.stack-probe');
    if (!base || !probe || base.clientWidth <= 0) return;
    const stacked = base.clientWidth < probe.offsetWidth;
    if (stacked !== this.hooks.isAutoStacked()) this.hooks.setAutoStacked(stacked);
  }

  readonly scheduleLayoutSync = (): void => {
    if (this.layoutFrame) return;
    const owner = this.host.ownerDocument.defaultView;
    if (!owner) return;
    const frame: OwnedAnimationFrame = { owner, handle: 0 };
    frame.handle = owner.requestAnimationFrame(() => {
      if (this.layoutFrame !== frame) return;
      this.layoutFrame = null;
      if (!this.host.isConnected || this.host.ownerDocument.defaultView !== owner) return;
      this.syncLayoutGeometry();
    });
    this.layoutFrame = frame;
  };

  cancelLayoutFrame(): void {
    const frame = this.layoutFrame;
    if (frame) frame.owner.cancelAnimationFrame(frame.handle);
    this.layoutFrame = null;
  }

  adopted(): void {
    this.announcements.adopted();
  }

  reconcileWillUpdate(changed: PropertyValues): void {
    this.resize.themedMinimum = undefined;
    this.navigation.beforeUpdate(changed);
    const selectedKeys = this.hooks.getSelectedKeys();
    const selectionLimit = this.hooks.multipleSelectionLimit();
    // Programmatic property writes clamp silently without emitting user selection events.
    if ((changed.has('maxSelected') || changed.has('selectionMode')) && selectedKeys.size > selectionLimit) {
      this.hooks.commitSelectedKeys(trimKeySetToLimit(new Set(selectedKeys), selectionLimit));
    }
    const updatedSelected = this.hooks.getSelectedKeys();
    if (
      this.host.selectionMode === 'single' &&
      updatedSelected.size > 1 &&
      (changed.has('selectionMode') || changed.has('selectedRowKeys'))
    ) {
      const first = updatedSelected.values().next().value as string | number | undefined;
      this.host.selectedRowKeys = this.hooks.asKeyList(first === undefined ? [] : [first]);
    }
    const expandedKeys = this.hooks.getExpandedKeys();
    if (
      this.host.expansionMode === 'single' &&
      expandedKeys.size > 1 &&
      (changed.has('expansionMode') || changed.has('expandedRowKeys'))
    ) {
      const first = expandedKeys.values().next().value as string | number | undefined;
      this.host.expandedRowKeys = this.hooks.asKeyList(first === undefined ? [] : [first]);
    }
    this.hooks.seedFirstRenderState(this.restorePriorityColumnsVisible);
    this.resize.checkColumns(changed);
    this.view.refreshRows(changed);
    this.navigation.resolveTarget();
    this.editing.beforeUpdate(changed);
  }

  runUpdatedEffects(changed: PropertyValues): void {
    ensureLazyChildren(this.host, 'table');
    if (this.firstUpdateAnnouncementsReady && (changed.has('query') || changed.has('filterText')) && this.host.filterable) {
      this.announcements.announcePolite(
        this.hooks.localize('viewerSearchMatchCount', undefined, { count: this.view.matchingEntries().length }),
      );
    }
    if (
      this.firstUpdateAnnouncementsReady &&
      this.host.rowsTruncated &&
      (changed.has('rows') || changed.has('maxRows'))
    ) {
      this.announcements.announcePolite(
        this.hooks.localize('tableRowLimit', undefined, {
          count: this.hooks.formatLocaleNumber(this.host.rows.length),
          pluralCount: this.host.rows.length,
        }),
      );
    }
    if (
      this.firstUpdateAnnouncementsReady &&
      changed.has('loading') &&
      this.host.loading &&
      !this.hooks.retainsRowsDuringLoad()
    ) {
      this.announcements.announcePolite(this.hooks.loadingText());
    }
    if (
      this.firstUpdateAnnouncementsReady &&
      changed.has('loadingMore') &&
      this.host.loadingMore &&
      !this.host.loading &&
      this.host.shadowRoot?.querySelector('[part="more-button"]')
    ) {
      this.announcements.announcePolite(this.hooks.loadingMoreText());
    }
    const announcesErrorTransition =
      this.firstUpdateAnnouncementsReady && changed.has('error') && this.host.error;
    const announcesMountedError =
      !this.firstUpdateAnnouncementsReady && this.host.announce && this.host.error;
    if (announcesErrorTransition || announcesMountedError) {
      this.announcements.announceAssertive(this.hooks.errorHeadingText());
    }
    this.firstUpdateAnnouncementsReady = true;
    if (this.persistReady && changed.has('priorityColumnsVisible')) {
      writePersistedState(this.storageFullKey, { priorityColumnsVisible: this.host.priorityColumnsVisible }, this.host);
    }
    this.persistReady = true;
    if (
      changed.has('columns') ||
      changed.has('revealColumnsLabel') ||
      changed.has('columnsHideLabel') ||
      changed.has('priorityColumnsVisible') ||
      changed.has('storageKey')
    ) {
      warnInertPriorityConfig(
        this.host.columns,
        this.host.revealColumnsLabel !== undefined || this.host.columnsHideLabel !== undefined,
        isPersistedPropertyExplicitlySet(this.host, 'priorityColumnsVisible'),
        this.host.storageKey,
      );
    }
    const geometryChanged = changed.size === 0 || [...changed.keys()].some((key) =>
      key !== 'selectedRowKeys' && key !== 'selectionMode' && key !== 'activeRowKey' && key !== 'activeColKey');

    this.geometry.syncObservedTargets(geometryChanged);
    if (changed.has('stack') && this.host.stack === 'auto') this.scheduleLayoutSync();
    this.navigation.restoreFocus();
    this.navigation.relocateMoreButtonFocus();
    this.navigation.focusEmptyState();
    this.editing.afterUpdate(changed);
    if (changed.has('columns')) this.geometry.prioritiesStale = true;
    if (geometryChanged) queueMicrotask(() => { if (this.host.isConnected) this.syncLayoutGeometry(); });
  }
}
