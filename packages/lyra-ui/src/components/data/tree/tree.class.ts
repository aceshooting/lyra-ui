export type {} from './tree-item.class.js';
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';
import { OwnedMutationObserver, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import type { LyraHierarchySource, LyraHierarchyQuery } from '../../../data-sources.js';
import type { HierarchySourceController } from '../../../internal/hierarchy-source-controller.js';
import { HierarchySourceHostController, type HierarchySourceRuntimeGate } from '../../../internal/lazy-hierarchy-source.js';
import { hierarchySourceStyles } from '../../../internal/hierarchy-source-view.styles.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { finiteCount } from '../../../internal/numbers.js';
import type { PropertyValues, TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import {
  LyraElement,
  type LyraEventDetailSnapshot,
} from '../../../internal/lyra-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { isAriaTrue } from '../../../internal/aria-values.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import {
  writeOptionalSize,
  optionalSizeConverter,
  type LyraSize,
} from '../../../internal/variants.js';
import { tag } from '../../../internal/prefix.js';
import { TREE_ATTACHED_ITEM } from '../../../internal/tree-attached-item.js';
import { TreePointerReorder } from './tree-pointer-reorder.js';
import { styles } from './tree.styles.js';
import { TreeDataExpansion } from './tree-data-expansion.js';
import { cascadeUpdateComplete } from './update-cascade.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import type { LyraTreeItem } from './tree-item.class.js';

// Keep the public exports here. Shared types live in tree-types to avoid a cycle with tree-item.
import type { TreeBadge, LyraTreeNodeData, LyraTreePointerReorderDetail, TreeSelection } from './tree-types.js';
import { activeFocusFromHost, composedParentElement, isFocusLost } from '../../../internal/active-element.js';
import { rendersAsFocusTarget } from '../../../internal/focus-candidates.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import {
  EMPTY_TREE_DATA,
  normalizeTreeData,
} from './tree-data-normalize.js';
import type { TreeRowHost } from './tree-owner-controller.js';
import { TreeWindow, TreeWindowRow } from './tree-window.js';
import { lazyItemDetail, treeCollectionSupport } from './tree-window-bulk.js';
import {
  collectAllTreeNodes,
  collectVisibleTreeNodes,
  emittingTreeItem,
  findRenderedTreeSiblings,
  findTreeDataItem,
  firstEnabledTreeId,
  isEnabledReachableTreeId,
  isExcludedWithin,
  normalizeTreeSourceValue,
  subtreeContainsTreeId,
  type PendingPointerTreeReorder,
  type PendingTreeReorder,
  type TreeSiblings,
} from './tree-operations.js';
import {
  applyUserTreeSelection,
  normalizeTreeSelection,
  reportTreeRefreshSelectionChange,
  type TreeNode,
  type TreeSelectionHost,
} from './tree-selection.js';
import {
  confirmKeyboardTreeReorder,
  confirmPointerTreeReorder,
  handleTreeKeyDown,
  pointerTreeSiblingIds,
  type TreeKeyboardReorderHost,
} from './tree-keyboard-reorder.js';
import {
  collapseAllTreeNodes,
  emitTreeWindowRowEvent,
  expandAllTreeNodes,
  revealTreeDataNode,
  type ActiveTreeCollapse,
  type TreeBulkHost,
} from './tree-bulk-operations.js';
import {
  applyTreeContextPass,
  configureTreeRootItem,
  repairTreeExcludedActiveNode,
  resolveTreeActiveFromDom,
  restoreTreePendingFocus,
  syncTreeDataNodes,
  syncTreeWindowMode,
  type TreeSyncHost,
} from './tree-sync.js';
import { renderTreeTemplate } from './tree-render.js';
import { attributeOf, childrenOf, hasAttributeOf, localNameOf, nodeTypeOf, parentElementOf } from '../../../internal/safe-dom-read.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_treeDefaultLabel } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_collapse, LYRA_DEFAULT_expand, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_treeNodeMoved, LYRA_DEFAULT_treeSourceError, LYRA_DEFAULT_treeSourceSummary } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { TreeBadge, LyraTreeNodeData, LyraTreePointerReorderDetail, TreeSelection };

/** Provider-owned immutable preorder used when treeSource is defined. */
export type TreeSource = LyraHierarchySource<LyraTreeNodeData, LyraHierarchyQuery>;

export interface LyraTreeEventMap {
  'lr-pointer-reorder': CustomEvent<LyraTreePointerReorderDetail>;
  'lr-source-selection-change': CustomEvent<Readonly<{ key: string; selected: boolean; scope: 'item' | 'subtree'; state: string }>>;
  'lr-node-toggle': CustomEvent<{ nodeId: string; expanded: boolean }>;
  'lr-bulk-toggle': CustomEvent<Readonly<{ expanded: boolean; nodeIds: readonly string[] }>>;
  'lr-node-select': CustomEvent<{ nodeId: string }>;
  'lr-reorder': CustomEvent<{ nodeId: string; parentNodeId: string | null; fromIndex: number; toIndex: number }>;
  'lr-selection-change': CustomEvent<
    LyraEventDetailSnapshot<{ readonly selection: readonly LyraTreeItem[] }>
  >;
  'lr-expand': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-after-expand': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-collapse': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-after-collapse': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-lazy-change': CustomEvent<
    LyraEventDetailSnapshot<{ readonly item: LyraTreeItem; readonly loading: boolean }>
  >;
  'lr-lazy-load': CustomEvent<
    LyraEventDetailSnapshot<{ readonly item: LyraTreeItem; readonly generation: number }>
  >;
}

const TREE_SELECTIONS = new Set<TreeSelection>(['single', 'multiple', 'leaf', 'leaf-multiple']);

/** Attributes that remove an item (and its subtree) from navigation; see `isExcludedWithin()`. */
const EXCLUSION_ATTRIBUTES: ReadonlySet<string> = new Set(['inert', 'hidden', 'aria-hidden', 'disabled']);

/**
 * `<lr-tree>` — an expand/collapse hierarchy for graph/document navigation.
 *
 * **Two child models are accepted.** Nested `<lr-tree-item>` elements written as light-DOM children
 * mirror `wa-tree`/`sl-tree`, so that markup renames mechanically; each item carries its own
 * `label`/`expanded`/`disabled`/`selected` (see `<lr-tree-item>`). Assigning `data` — a `LyraTreeNodeData[]`
 * of plain objects, which additionally supports per-row icons, descriptions and badges — is this
 * library's own original shape and remains fully supported. A tree containing any author-written
 * `<lr-tree-item>` child is read purely as the declarative model and `data` is ignored, so the two
 * never interleave ambiguously; the empty state renders only when neither model has any items.
 * Data-model `LyraTreeNodeData.id` values are nonblank global identities and must be unique across
 * the reachable hierarchy. Malformed rows and later duplicate ids are omitted before rendering,
 * focus, selection, expansion, or reorder requests; the first valid depth-first occurrence wins.
 * An `icon` that cannot be inspected without running caller code is omitted the same way.
 *
 * Implements the WAI-ARIA treeitem keyboard pattern: a single roving
 * `tabindex` (tracked here as `activeId`, pushed down to every
 * `<lr-tree-item>` — including nested ones, recursively) and
 * ArrowUp/Down/Right/Left/Home/End/Enter/Space handled by one delegated
 * `keydown` listener. Native `KeyboardEvent`s are `composed: true` and
 * bubble across shadow-DOM boundaries, so a press inside a deeply-nested
 * `<lr-tree-item>`'s own shadow root still reaches this listener.
 *
 * **`inert`, `hidden` and `aria-hidden="true"` exclude an item and its whole subtree from that
 * navigation exactly as `disabled` does** — the roving `tabindex` and `role="treeitem"` live on the
 * `<lr-tree-item>` host itself, so an inert or hidden item refuses `focus()` outright, and an
 * aria-hidden one would take focus assistive technology cannot follow. Excluding the focused item
 * therefore moves the roving target, and real focus with it, instead of stranding focus on
 * `<body>`. Only exclusion *inside* the tree counts (across data rows' shadow roots too): a tree
 * the page behind an open modal has inerted keeps its selection, its roving target, and its
 * `activeId` untouched. Selection is deliberately unaffected either way — exclusion means "not
 * interactive right now", never "deselected". A `<lr-tree>` nested in a row's label owns every key
 * pressed inside it, and focus tracking matches rows by element, never by a shared id, so sibling
 * trees rendering the same ids never move focus between each other. A host `aria-describedby`
 * reaches the internal `role="tree"` element, joined by the `limit` notice while it shows.
 *
 * **Large data trees are windowed.** When `data` holds more than 500 nodes, only the rows near the
 * viewport are mounted, in the virtual list that `treeSource` uses. Mounted rows are still
 * `<lr-tree-item>` children of the tree with the same parts, attributes and events, but every row is
 * a direct child: a branch no longer contains its child rows. The tree grows with its rows and the
 * nearest scrolling ancestor, or the page, scrolls them. `selectedItems` and event details return
 * the item of an unmounted row too; it is not in the document until its row comes near the
 * viewport. Use `revealNode()` to open, scroll to and focus a row by id. Expanding and collapsing is
 * not animated. Set `without-windowing` to mount every row. Author-written items are never windowed.
 *
 * Set `reorderable` to opt into keyboard reordering: Ctrl/Cmd+ArrowUp/ArrowDown on the focused
 * node emits `lr-reorder` — a *request*, exactly like every other event here. `data` is
 * host-owned and never mutated by this component, so nothing moves until the host reassigns a
 * reordered `data`; focus then follows the moved node. The keybinding matches
 * `<lr-dashboard-grid>`'s `cells-draggable` precedent (Alt+Arrow is browser back/forward on
 * Windows/Linux). `<lr-file-tree>` deliberately **opts out**: its `LyraTreeNodeData[]` is derived from
 * `nodes` on every render and keyed by filesystem path, an order it does not own.
 * The reorder live region announces success only after a rendered sibling-order change confirms
 * the host accepted the exact requested swap. Ignored, delayed, or rejected requests never claim
 * that a move already happened; unrelated updates keep an asynchronous request pending.
 *
 * Provider mode uses treeSource's immutable preorder and ignores nested value.children.
 * Legacy DOM selection/lazy events and bulk expand/collapse remain legacy-only; source reordering is unavailable.
 * Escape cancels a pointer drag only once it has crossed the drag threshold, and the click a
 * finished drag produces is suppressed within that task only.
 * @event lr-pointer-reorder - A controlled pointer move request. Detail carries nodeId, fromParentNodeId, fromIndex, toParentNodeId, toIndex, targetNodeId and position (before or after). Root parent IDs are null and toIndex is the sibling index after removal.
 * @csspart drop-indicator - The insertion line at the permitted pointer target.
 * @cssprop [--lr-tree-drop-indicator-color=var(--lr-color-brand)] - Color of the insertion line.
 * @csspart source-list - The bounded source viewport.
 * @csspart source-row - A mounted semantic tree row.
 * @csspart source-toggle - A source branch or retry button.
 * @csspart source-label - Source row display content.
 * @csspart source-status - Source loading/count/empty status.
 * @csspart source-error - Localized provider or row failure.
 * @event lr-source-selection-change - Accepted provider selection intent: readonly { key, selected, scope, state } without DOM item enumeration.
 * @customElement lr-tree
 * @event lr-bulk-toggle - Emitted after a bulk operation changes branch expansion. Immutable `detail: { expanded, nodeIds }` includes changes to unmounted data branches.
 * @event lr-node-toggle - `detail: { nodeId, expanded }`, dispatched by a descendant `<lr-tree-item>` and observed here (bubbling, composed) to keep the roving-tabindex `activeId` in sync.
 * @event lr-node-select - `detail: { nodeId }`, dispatched by a descendant `<lr-tree-item>` and observed here (bubbling, composed) to keep the roving-tabindex `activeId` in sync.
 * @event lr-reorder - `detail: { nodeId, parentNodeId, fromIndex, toIndex }` — Ctrl/Cmd+ArrowUp/ArrowDown requests moving the focused node within its **own parent's** child list (`parentNodeId` is `null` for a top-level item; the indices are sibling-scoped, not flattened-visible-list positions). Only fired while `reorderable`. Never fires at a subtree boundary, so a reorder can never become a reparent. Success is announced only after the rendered sibling order confirms the request.
 * @event lr-selection-change - Selection changed, by the user or by a `data` refresh that removed or re-seeded selected rows. `detail: { selection }`, where `selection` is the current `selectedItems` array.
 * @event lr-expand - Bubbles from the item whose expansion began. `detail: { item }`.
 * @event lr-after-expand - Bubbles after an item's expansion motion completes. `detail: { item }`.
 * @event lr-collapse - Bubbles from the item whose collapse began. `detail: { item }`.
 * @event lr-after-collapse - Bubbles after an item's collapse motion completes. `detail: { item }`.
 * @event lr-lazy-change - Bubbles when an item's pending lazy-loading state changes. `detail: { item, loading }`.
 * @event lr-lazy-load - Bubbles when a lazy item requests children. `detail: { item, generation }`.
 * @csspart base - Compatibility name for the root wrapper; `tree` is the component-specific alias.
 * @csspart tree - The tree's root wrapper (`role="tree"`). It is the same node as `base`.
 * @csspart empty - The empty-state message shown when neither child model has any items.
 * @csspart limit - Localized notice when the object model exceeds its configured node projection.
 * @slot - Top-level `<lr-tree-item>` elements, each nesting its own children — the declarative child model. Leave it empty and assign `data` instead for the object model.
 * @slot expand-icon - Default icon shown by expanded items; an item-level slot takes precedence.
 * @slot collapse-icon - Default icon shown by collapsed items; an item-level slot takes precedence.
 * @cssprop --lr-tree-row-height - Minimum block size of data and declarative rows. Inherits through nested items.
 * @cssprop --lr-tree-toggle-size - Size of data and declarative disclosure buttons, leaf placeholders and selection checkboxes. Inherits through nested items.
 * @cssprop [--indent-size=var(--lr-space-l)] - Indentation step for nested items.
 * @cssprop [--indent-guide-color=var(--lr-color-border-subtle)] - Indentation guide color.
 * @cssprop [--indent-guide-offset=0] - Block-axis inset for indentation guides.
 * @cssprop [--indent-guide-style=solid] - Indentation guide border style.
 * @cssprop [--indent-guide-width=0] - Indentation guide width.
 * @status stable
 * @since 4.0.0
 */
export class LyraTree extends LyraElement<LyraTreeEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    collapse: LYRA_DEFAULT_collapse,
    expand: LYRA_DEFAULT_expand,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    retry: LYRA_DEFAULT_retry,
    treeDefaultLabel: LYRA_DEFAULT_treeDefaultLabel,
    treeLimit: LYRA_DEFAULT_treeLimit,
    treeNodeMoved: LYRA_DEFAULT_treeNodeMoved,
    treeSourceError: LYRA_DEFAULT_treeSourceError,
    treeSourceSummary: LYRA_DEFAULT_treeSourceSummary,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = treeCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-selection-change',
    'lr-expand',
    'lr-after-expand',
    'lr-collapse',
    'lr-after-collapse',
    'lr-lazy-change',
    'lr-lazy-load',
  ]);
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-expand': Object.freeze(['item']),
    'lr-after-expand': Object.freeze(['item']),
    'lr-collapse': Object.freeze(['item']),
    'lr-after-collapse': Object.freeze(['item']),
    'lr-lazy-change': Object.freeze(['item']),
    'lr-lazy-load': Object.freeze(['item']),
    'lr-selection-change': Object.freeze(['selection']),
  });

  static override styles = [LyraElement.styles, styles, hierarchySourceStyles];

  private _size?: LyraSize;

  /** Optional row density for data and declarative trees. Accepts `2xs`, `xs`, `s`, `m`, `l`,
   * `xl` and the `small`, `medium`, `large` aliases. Omitting size keeps the original row
   * geometry. Provider rows use their own measured layout. */
  @property({ reflect: true, converter: optionalSizeConverter })
  get size(): LyraSize | undefined {
    return this._size;
  }
  set size(next: LyraSize | undefined) {
    writeOptionalSize(this, this._size, next, (size) => {
      this._size = size;
    });
  }

  /** Carries a host `aria-describedby` / `ariaDescribedByElements` onto the inner `role="tree"`
   *  owner in both models, and adds the node-limit notice to its description while it shows. */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[role="tree"]'),
    () => {
      const limit = this.treeSource === undefined ? this.renderRoot.querySelector('[part="limit"]') : null;
      return limit ? [limit] : [];
    },
  );

  private _treeSource: TreeSource | undefined = undefined;
  private sourceMode = false;
  private readonly sourceAnnouncer = new AnnouncementSinkController(this);
  // Source mode loads its provider controller, view and virtualized list on first use.
  /** Paints the provider-backed rows from the lazily loaded hierarchy source view.
   * @renderController HierarchySourceHostController */
  private readonly sourceHost = new HierarchySourceHostController<LyraTreeNodeData>(this, {
    registerElements: () => import('../../lr-virtual-list.js'),
    loadFailed: () => { this.sourceAnnouncer.announceAssertive(this.localize('treeSourceError')); },
    source: () => this._treeSource,
    locale: () => this.effectiveLocale,
    controller: (_runtime, onChange) => ({
      normalize: (value, key) => this.normalizeSourceValue(value, key),
      onChange,
      accepted: (action, _row, state) => { if (action.type === 'select') this.emit('lr-source-selection-change', Object.freeze({
          key: action.key, selected: action.selected, scope: action.scope, state,
        })); },
    }),
    localize: (key, values) => this.localize(key, undefined, values),
    effects: {
      announce: text => this.sourceAnnouncer.announce(text),
      rowsTransition: (state, message) => this.sourceAnnouncer.transition('source-rows', state, message),
    },
  });
  private get sourceRuntime(): HierarchySourceRuntimeGate {
    return this.sourceHost.gate;
  }
  private get hierarchy(): HierarchySourceController<LyraTreeNodeData> | undefined {
    return this.sourceHost.control;
  }

  /** Immutable provider preorder. Wins over legacy inputs while defined; unset restores them.
   * At most 301 rows mount, with four 100-row pages and one focused row retained.
   * Row names include label, description and badge text unless accessibleLabel overrides them;
   * otherwise unnamed rows use their stable id.
   * Reassign or call requestUpdate() after changing the provider revision.
   * @default undefined */
  @property({ attribute: false })
  get treeSource(): TreeSource | undefined { return this._treeSource; }
  set treeSource(value: TreeSource | undefined) {
    const previous = this._treeSource;
    this._treeSource = value;
    if (value !== undefined) {
      this.bulkExpansionGeneration++;
      this.bulkCollapseGeneration++;
      this.activeCollapse = undefined;
    }
    this.sourceHost.invalidate();
    this.sourceHost.sync(true);
    this.requestUpdate('treeSource', previous);
  }

  /** Reveals a provider key and focuses its current visible row; false when absent or obsolete. */
  revealSourceKey(key: string): Promise<boolean> {
    return this.sourceHost.reveal(key);
  }

  private normalizeSourceValue(value: unknown, key: string): LyraTreeNodeData {
    return normalizeTreeSourceValue(this.sourceHost.runtime!.controller, value, key);
  }


  private _data: readonly LyraTreeNodeData[] = EMPTY_TREE_DATA;
  private readonly dataExpansion = new TreeDataExpansion(() => this.treeSource === undefined);
  private lastDataInput: unknown = undefined;
  private lastDataLimit = 0;
  /** Bumped by every `data` write, so one made while another is being read is not overwritten. */
  private dataWrite = 0;
  private selectionBeforeRefresh?: readonly string[];
  private declaredChildrenAtPath: ReadonlyMap<string, number> = new Map();
  private readonly readDeclaredChildCount = (path: string): number | undefined => this.declaredChildrenAtPath.get(path);
  private declaredRootCount = 0;
  private _dataTruncated = false;
  private _limitReached = false;

  /** Clone-owned/frozen object child model. Normalization retains at most maxNodes nodes (default 1000) over 64
   * descendant levels and inspects at most 10,000 root/child array positions in depth-first order.
   * A reassignment is diffed by id: a node whose fields and children are unchanged keeps its
   * previous object, so its row neither re-renders nor re-seeds element state.
   * Branch disclosure follows the id across moves and unmounts. A changed explicit `expanded`
   * boolean replaces the current value. Removing the field preserves it. Removed ids are forgotten.
   * An otherwise unnamed projected row uses its stable data ID as its semantic name, without
   * changing its visible label or the installed data.
   * @default [] */
  @property({ attribute: false })
  get data(): readonly LyraTreeNodeData[] {
    return this._data;
  }
  set data(value: readonly LyraTreeNodeData[]) {
    const write = ++this.dataWrite;
    // An unchanged limit lets a parent rebind the same
    // array or snapshot without resetting the tree.
    const limit = this.effectiveMaxNodes;
    if ((value === this._data || value === this.lastDataInput) && this.lastDataLimit === limit) return;
    // Record the input only after normalization succeeds, so a failed assignment can be retried.
    const previous = this._data;
    const normalized = normalizeTreeData(value, previous, limit);
    // A reflection trap may have assigned newer data meanwhile; that write already published.
    if (write !== this.dataWrite) return;
    this.lastDataInput = value;
    this.lastDataLimit = limit;
    // Capture the selection before a refresh removes rows or changes selected flags.
    if (this.hasUpdated && this.selectionBeforeRefresh === undefined) {
      this.selectionBeforeRefresh = this.selectedNodes().map((node) => node.nodeId);
    }
    this._data = normalized.data;
    this.dataExpansion.replace(normalized.data);
    this.declaredChildrenAtPath = normalized.declaredChildrenAtPath;
    this.declaredRootCount = normalized.declaredRootCount;
    this._dataTruncated = normalized.truncated;
    this._limitReached = normalized.limitReached;
    this.requestUpdate('data', previous);
  }

  /** Whether normalization omitted malformed, over-depth, or over-budget data. */
  get dataTruncated(): boolean {
    return this._dataTruncated;
  }
  /**
   * Accessible-name fallback for the internal `role="tree"` element. A host `aria-label` wins by
   * attribute presence, including when explicitly empty; `label` is used only when that attribute
   * is absent or whitespace. A whitespace-only name falls back to the localized tree name. External `aria-labelledby` idrefs are not forwarded across the shadow boundary.
   */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Maximum object-model nodes, from 1 to 10000; invalid or unset values use 1000.
   * Set before assigning data. Reassign excluded data after raising the limit to restore it.
   * Declarative light-DOM items have no node-count cap; both models retain the depth limit. */
  @property({ converter: blankNumberConverter(1000), attribute: 'max-nodes' }) maxNodes = 1000;

  private get effectiveMaxNodes(): number {
    return Math.max(1, Math.min(10000, finiteCount(this.maxNodes, 1000)));
  }
  /**
   * Opts into Ctrl/Cmd+ArrowUp/ArrowDown keyboard reordering (see the class doc). Defaults to
   * `false`: unset, no `lr-reorder` is ever emitted, Ctrl/Cmd+Arrow keeps behaving exactly like
   * a plain Arrow press, and the internal live region is not rendered at all.
   */
  @property({ type: Boolean, reflect: true }) reorderable = false;

  /** Mounts every row of a large data tree instead of only those near the viewport. */
  @property({ type: Boolean, attribute: 'without-windowing', reflect: true }) withoutWindowing = false;

  /** Enables pointer reorder requests on object and declarative rows. Touch drags begin on the grip. */
  @property({ type: Boolean, attribute: 'pointer-reorderable', reflect: true }) pointerReorderable = false;

  /** Allows pointer moves before or after rows belonging to another parent. */
  @property({ type: Boolean, attribute: 'allow-cross-parent-reorder', reflect: true }) allowCrossParentReorder = false;

  /** Optional synchronous policy for pointer reordering. Only true accepts a candidate. */
  @property({ attribute: false }) canDrop?: (request: LyraTreePointerReorderDetail) => boolean;

  private _selection: TreeSelection = 'single';
  /** Selection behavior. Multiple modes cascade through enabled descendants and expose checkboxes.
   * @default 'single' */
  @property()
  get selection(): TreeSelection {
    return this._selection;
  }
  set selection(value: TreeSelection) {
    const old = this._selection;
    const normalized = TREE_SELECTIONS.has(value) ? value : 'single';
    if (old === normalized) return;
    this._selection = normalized;
    this.selectionSyncPending = true;
    this.requestUpdate('selection', old);
  }

  private _activeId: string | null = null;
  private activeNode?: LyraTreeItem;
  private readonly readActiveId = (): string | null => this._activeId;
  private get activeId(): string | null { return this._activeId; }
  private set activeId(value: string | null) {
    if (value === this._activeId) return;
    if (this.activeNode) this.activeNode.tabIndex = -1;
    this.activeNode = undefined;
    this._activeId = value;
  }

  /** Focus events and navigation already know the destination; only patch those two rows. */
  private setActiveNode(node: LyraTreeItem | undefined): void {
    this.activeId = node?.nodeId ?? null;
    if (this.activeNode !== node && this.activeNode) this.activeNode.tabIndex = -1;
    this.activeNode = node;
    if (node) node.tabIndex = this.isNavigable(node) ? 0 : -1;
  }

  private get nodeWalkLimit(): number {
    return this.hasAuthoredItems ? Number.POSITIVE_INFINITY : this.effectiveMaxNodes;
  }
  /** Whether the tree is being driven by author-written `<lr-tree-item>` children rather than by
   *  `data` (see the class doc's child-model note). Recomputed from the light DOM, never guessed. */
  @state() private hasAuthoredItems = false;
  /** Set by `willUpdate()` when a `data` reassignment displaces the node that currently holds real DOM focus -- either by removing it (refocus the newly-designated `activeId`) or by merely re-indexing it (refocus that same node); consumed by `restorePendingFocus()` once the target is actually focusable again. */
  private pendingFocusId: string | null = null;
  /** The `<lr-tree-item>` elements `syncNodes()` created from `data`. Everything else among this
   *  element's children was written by the author, which is what puts the tree in the declarative
   *  child model -- an identity set is the only reliable way to tell the two apart, since a
   *  generated node and an authored one are the same tag. */
  private readonly generatedNodes = new WeakSet<LyraTreeItem>();
  private selectionSyncPending = true;
  private dataSyncPending = false;
  /** Set when the child observer reports an `inert`, `hidden` or `aria-hidden` mutation, consumed by
   *  `resolveActiveFromDom()`'s focus repair below. */
  private exclusionMutationPending = false;
  /** Where the active row was before it was removed or excluded, to go on beside that place. */
  private vacated?: { readonly next: Node | null; readonly scope: Node };
  /** Set on reconnection: the roving target is re-derived from the DOM without any focus repair. */
  private rovingResolvePending = false;
  /** Root-level `<lr-tree-item>` ancestors whose subtree had a `selected`/`disabled`/`inert`/
   *  `lazy` attribute mutate since the last reconfigure pass, populated only when a
   *  `MutationObserver` delivery contains attribute records exclusively (a mixed batch that also
   *  touches structure clears it instead, falling back to the always-correct full walk below).
   *  `updated()` consumes this set to
   *  re-configure only the affected root ancestors instead of walking every root-level sibling,
   *  falling back to the full walk whenever any other tracked property changed too. */
  private dirtyConfigureRoots = new Set<LyraTreeItem>();
  /** The last item this tree saw take real focus. Read only as corroboration that a focus loss the
   *  platform caused (see `resolveActiveFromDom()`) actually happened *here*. */
  private lastFocusedNodeId: string | null = null;

  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  private pendingReorder?: PendingTreeReorder<TreeNode>;
  /** The windowed form of a large data tree, while it is in use. */
  private window?: TreeWindow;
  private windowVersion = 0;
  private requestWindowUpdate(): void {
    const previous = this.windowVersion++;
    this.requestUpdate('windowVersion', previous);
  }
  /** The virtual list could not be loaded, so every row is mounted. */
  private windowUnavailable = false;
  /** Selection handed over when a tree changes between the nested and the windowed form. */
  private carriedSelection?: ReadonlyMap<string, { item: LyraTreeNodeData; selected: boolean }>;
  private pendingPointerReorder?: PendingPointerTreeReorder;
  private readonly pointerOrder = new TreePointerReorder(this, node => this.findRenderedSiblings(node),
    ids => {
      if (!this.hasAuthoredItems) return true;
      const seen = new Set<string>();
      for (const node of this.allNodeElements()) {
        if (!ids.has(node.nodeId)) continue;
        if (seen.has(node.nodeId)) return false;
        seen.add(node.nodeId);
      }
      return seen.size === ids.size;
    },
    detail => {
      const nodes = this.visibleNodes();
      const sourceOrder = this.pointerSiblingIds(detail.fromParentNodeId, nodes);
      const targetOrder = detail.fromParentNodeId === detail.toParentNodeId ? sourceOrder
        : this.pointerSiblingIds(detail.toParentNodeId, nodes);
      this.pendingPointerReorder = { detail, sourceOrder, targetOrder };
      this.emit('lr-pointer-reorder', detail);
    },
    () => this.window);

  /** Top-level items only. Deliberately `:scope >`: in the declarative child model nested items are
   *  light-DOM descendants of *this* element too, and a plain descendant query would flatten the
   *  whole hierarchy into the top-level set (wrong `aria-setsize`/`aria-posinset`, wrong roving
   *  order). In the data model the two queries are equivalent, since nested items are rendered into
   *  their own parent's shadow root. */
  private get itemElements(): LyraTreeItem[] {
    const itemTag = tag('tree-item');
    const result: LyraTreeItem[] = [];
    for (const child of childrenOf(this)) {
      if (child.localName === itemTag) result.push(child as LyraTreeItem);
    }
    return result;
  }

  /** The top-level items that take part in the tree. One whose class a scoped registry lacks has no
   *  rows, state or children yet. */
  private get nodeElements(): LyraTreeItem[] {
    const itemTag = tag('tree-item');
    const result: LyraTreeItem[] = [];
    for (const child of childrenOf(this)) {
      if (child.localName === itemTag && 'childItems' in child) result.push(child as LyraTreeItem);
    }
    return result;
  }

  private childrenOf(node: LyraTreeItem): LyraTreeItem[] {
    return node.childItems();
  }

  /** Whether `node` can hold the roving `tabindex` and receive arrow-key focus. `inert`, `hidden`
   *  and `aria-hidden="true"` count alongside `isDisabled` — see `isExcludedWithin()`. Deliberately *not* consulted by the selection
   *  engine: an inert subtree is temporarily non-interactive, not deselected, and a modal inerting
   *  the page must never silently wipe a tree's selection. */
  private isNavigable(node: LyraTreeItem): boolean {
    return !node.isDisabled && !isExcludedWithin(node, this);
  }

  /** Every item in document order, including descendants of collapsed branches. */
  private allNodeElements(): LyraTreeItem[] {
    return collectAllTreeNodes(this.nodeElements, this.nodeWalkLimit);
  }

  /** Top-level rows, every disclosed row and every navigable row, in the form in use. */
  private rootNodes(): readonly TreeNode[] { return this.window?.roots ?? this.nodeElements; }
  private allNodes(roots = this.window ? [] : this.nodeElements): readonly TreeNode[] {
    return this.window?.disclosedRows ?? collectAllTreeNodes(roots, this.nodeWalkLimit);
  }
  private visibleNodes(): readonly TreeNode[] { return this.window?.navigable ?? this.visibleNodeElements(); }
  private selectedNodes(): TreeNode[] { return this.allNodes().filter((node) => node.selected); }
  /** The row the tree computes with, for an element of it. */
  private nodeOf(item: LyraTreeItem): TreeNode | undefined { return this.window ? this.window.rowOf(item) : item; }
  private itemOf(node: TreeNode): LyraTreeItem { return node instanceof TreeWindowRow ? this.window!.elementFor(node) : node; }

  /** The current selected item elements in document order. In a windowed tree this includes the
   *  items of unmounted rows, which are not in the document. */
  get selectedItems(): readonly LyraTreeItem[] {
    if (this.treeSource !== undefined) return Object.freeze([]);
    return Object.freeze(this.selectedNodes().map((node) => this.itemOf(node)));
  }

  /** @internal */
  [TREE_ATTACHED_ITEM](id: string): LyraTreeItem | undefined {
    if (this.window) {
      const row = this.window.get(id);
      return row && this.window.isDisclosed(row) ? this.window.itemFor(row) : undefined;
    }
    const node = this.allNodes().find((candidate) => candidate.nodeId === id);
    return node && this.actionItem(node);
  }

  /** Opens the ancestors of the data node `id`, scrolls its row into view and focuses it. Resolves
   *  `false` when the node is absent, disabled or below a disabled one, or when focus moved
   *  elsewhere meanwhile. New `data` during the call does not stop it. With `treeSource` it is `revealSourceKey()`. */
  revealNode(id: string): Promise<boolean> {
    return revealTreeDataNode(this.bulkHost(), id);
  }

  private iconSource(name: 'expand-icon' | 'collapse-icon'): Element | null {
    return this.querySelector(`:scope > [slot="${name}"]`);
  }

  private iconMarkup?: string;

  /** Rows show a copy of the tree's icons, so all of them render again when one changed in place. */
  private refreshInheritedIcons(...icons: (Element | null)[]): void {
    const markup = icons.map((icon) => icon?.outerHTML ?? '').join('\n');
    const changed = this.iconMarkup !== undefined && this.iconMarkup !== markup;
    this.iconMarkup = markup;
    if (!changed) return;
    if (this.window) this.window.refreshMounted();
    else for (const item of this.allNodeElements()) item.requestUpdate?.();
  }

  private isOwnIcon(node: Node): boolean {
    return (['expand-icon', 'collapse-icon'] as const).some((name) => this.iconSource(name)?.contains(node));
  }

  /** The live views that the tree's helpers work on. Rows ask for them one by one, so each tree has one. */
  private selectionHostView?: TreeSelectionHost;
  private selectionHost(): TreeSelectionHost {
    return (this.selectionHostView ??= this.createSelectionHost());
  }

  private createSelectionHost(): TreeSelectionHost {
    const host = this;
    return {
      get selection() { return host.selection; },
      get nodeWalkLimit() { return host.nodeWalkLimit; },
      get window() { return host.window; },
      get isUpdatePending() { return host.isUpdatePending; },
      get carriedSelection() { return host.carriedSelection; },
      set carriedSelection(value) { host.carriedSelection = value; },
      get selectionBeforeRefresh() { return host.selectionBeforeRefresh; },
      set selectionBeforeRefresh(value) { host.selectionBeforeRefresh = value; },
      rootNodes: () => host.rootNodes(),
      allNodes: (roots) => host.allNodes(roots as LyraTreeItem[] | undefined),
      allNodeElements: () => host.allNodeElements(),
      selectedNodes: () => host.selectedNodes(),
      get selectedItems() { return host.selectedItems; },
      emitSelectionChange: (selection) => { host.emit('lr-selection-change', Object.freeze({ selection })); },
    };
  }

  private normalizeSelection(): void {
    normalizeTreeSelection(this.selectionHost());
  }

  /** Applies a user selection and reports whether any node's final state differs from before. */
  private updateSelectionFrom(node: TreeNode): boolean {
    return applyUserTreeSelection(this.selectionHost(), node);
  }

  private refreshAuthoredItems(): void {
    const nodes = this.itemElements;
    for (const node of nodes) {
      if (!('childItems' in node)) this.awaitItemClass(node);
      if (node.hasAttribute('slot') && !this.window?.rowOf(node)) node.removeAttribute('slot');
    }
    const authored = nodes.some((node) => !this.generatedNodes.has(node));
    if (authored) {
      for (const node of nodes) {
        if (this.generatedNodes.has(node)) node.remove();
      }
    }
    this.hasAuthoredItems = authored;
  }

  /** Watches for the definition of a row that is in the tree before its class; made only for one. */
  private itemUpgrades?: CustomElementUpgradeObserver;

  private awaitItemClass(node: Element): void {
    if (!this.isConnected) return;
    this.itemUpgrades ??= new CustomElementUpgradeObserver(() => this.onChildrenChanged());
    this.itemUpgrades.observeElement(node);
  }

  private visibleNodeElements(): LyraTreeItem[] {
    return collectVisibleTreeNodes(this.nodeElements, this.nodeWalkLimit, (node) => this.isNavigable(node));
  }

  private findItem(items: readonly LyraTreeNodeData[], id: string): LyraTreeNodeData | undefined {
    return findTreeDataItem(items, id);
  }

  private firstEnabledId(items: readonly LyraTreeNodeData[]): string | null {
    return firstEnabledTreeId(items);
  }

  private isEnabledReachableId(items: readonly LyraTreeNodeData[], id: string): boolean {
    return isEnabledReachableTreeId(items, id, this.dataExpansion);
  }

  private findRenderedSiblings(node: LyraTreeItem): TreeSiblings<LyraTreeItem> | undefined {
    if (!this.window) return findRenderedTreeSiblings(node, () => this.nodeElements);
    const row = this.window.rowOf(node);
    // Pointer reordering compares the parent and the index; the sibling order comes from the rows.
    return row && { parent: row.parent && this.window.elementFor(row.parent), siblings: [], index: row.position };
  }

  private siblingsOf(node: TreeNode): TreeSiblings<TreeNode> | undefined {
    if (!(node instanceof TreeWindowRow)) return this.window ? undefined : this.findRenderedSiblings(node);
    return this.window?.get(node.nodeId) === node ? this.window.siblings(node) : undefined;
  }

  /**
   * The `<lr-tree-item>` that genuinely holds real DOM focus, or `null`.
   *
   * `document.activeElement` collapses to the outermost light-DOM node even
   * when the real focus target is a nested descendant several shadow roots
   * down, so it can't distinguish "the top-level node is focused" from "one of
   * its nested descendants is". Walking the `shadowRoot.activeElement` chain
   * resolves the actual node, which is what lets a `data` reassignment restore
   * focus to a *nested* node rather than yanking it up to that node's
   * top-level ancestor.
   */
  private deepFocusedNode(): LyraTreeItem | null {
    const active = activeFocusFromHost(this);
    if (!active || active.localName !== tag('tree-item')) return null;
    const node = active as LyraTreeItem;
    if (this.window) return this.window.rowOf(node)?.navigable ? node : null;
    // Use identity because sibling trees can share row IDs.
    return this.visibleNodeElements().includes(node) ? node : null;
  }

  private syncHostView?: TreeSyncHost;
  private syncHost(): TreeSyncHost {
    return (this.syncHostView ??= this.createSyncHost());
  }

  private createSyncHost(): TreeSyncHost {
    const host = this;
    return {
      element: host,
      get data() { return host.data; },
      get dataExpansion() { return host.dataExpansion; },
      get selection() { return host.selection; },
      get hasAuthoredItems() { return host.hasAuthoredItems; },
      get withoutWindowing() { return host.withoutWindowing; },
      get pointerReorderable() { return host.pointerReorderable; },
      get declaredRootCount() { return host.declaredRootCount; },
      get nodeWalkLimit() { return host.nodeWalkLimit; },
      get generatedNodes() { return host.generatedNodes; },
      get readActiveId() { return host.readActiveId; },
      get readDeclaredChildCount() { return host.readDeclaredChildCount; },
      get requestContextSync() { return host.requestContextSync; },
      get onItemFocus() { return host.onItemFocus; },
      get onWindowExclusion() { return host.onWindowExclusion; },
      get rowHost() { return host.rowHost; },
      get window() { return host.window; },
      set window(value) { host.window = value; },
      get windowUnavailable() { return host.windowUnavailable; },
      set windowUnavailable(value) { host.windowUnavailable = value; },
      get activeId() { return host.activeId; },
      get activeNode() { return host.activeNode; },
      set activeNode(value) { host.activeNode = value; },
      get lastFocusedNodeId() { return host.lastFocusedNodeId; },
      get vacated() { return host.vacated; },
      set vacated(value) { host.vacated = value; },
      get pendingFocusId() { return host.pendingFocusId; },
      set pendingFocusId(value) { host.pendingFocusId = value; },
      get exclusionMutationPending() { return host.exclusionMutationPending; },
      set exclusionMutationPending(value) { host.exclusionMutationPending = value; },
      get rovingResolvePending() { return host.rovingResolvePending; },
      set rovingResolvePending(value) { host.rovingResolvePending = value; },
      setDataSyncPending: (value) => { host.dataSyncPending = value; },
      setSelectionSyncPending: (value) => { host.selectionSyncPending = value; },
      setCarriedSelection: (value) => { host.carriedSelection = value; },
      setOwedMotions: (value) => { host.owedMotions = value; },
      itemElements: () => host.itemElements,
      allNodeElements: () => host.allNodeElements(),
      visibleNodes: () => host.visibleNodes(),
      visibleNodeElements: () => host.visibleNodeElements(),
      isNavigable: (node) => host.isNavigable(node),
      iconSource: (name) => host.iconSource(name),
      setActive: (node) => host.setActive(node),
      setActiveNode: (node) => host.setActiveNode(node),
      requestSourceRuntime: (shouldApply, onFailed) => {
        host.sourceRuntime.request(shouldApply, () => {
          onFailed();
          host.requestUpdate('windowUnavailable', false);
        });
      },
      cancelReordersForModeSwitch: () => {
        host.pendingReorder = undefined;
        host.pendingPointerReorder = undefined;
        host.pointerOrder.cancel();
      },
      emitWindowRow: (name, item) => emitTreeWindowRowEvent(host.bulkHost(), name, item),
    };
  }

  /** Stands in for the rows of the window that are not in the document. */
  private readonly rowHost: TreeRowHost = {
    element: this,
    current: (item) => this.window?.isCurrent(item) ?? false,
    emit: (item, name, detail) => this.rowHost.emitRow(this.window!.rowOf(item)!.nodeId, name, detail),
    rowDetail: (nodeId) => {
      const window = this.window;
      const row = window?.get(nodeId);
      return window && row ? lazyItemDetail(
        this.ownerDocument.defaultView,
        // A later read can come after the tree went to other rows for its data. The item then in use is
        // that of this row only if the id stayed in the data all the time.
        () => row.element ?? (this.window === window || this.dataExpansion.stayOf(nodeId) !== row.stay
          ? undefined : this[TREE_ATTACHED_ITEM](nodeId)) ?? window.elementFor(row),
      ) : undefined;
    },
    emitAfter: (name, detail) => {
      if (this.isConnected && this.treeSource === undefined) this.emit(name, detail as never);
    },
    emitRow: (nodeId, name, detail) => {
      const window = this.window;
      const row = window?.get(nodeId);
      if (!window || !row) return undefined;
      if (name === 'lr-node-select') {
        // Below a closed branch there is no row to select, as in a tree that mounts every row.
        if (!window.isDisclosed(row)) return undefined;
        if (row.navigable) this.setActive(row);
        this.selectNode(row);
      } else if (name === 'lr-node-toggle' && !row.expanded && window.contains(row, this.activeId) && window.getNavigable(row.nodeId)) {
        this.setActive(row);
      }
      return this.emit(name as keyof LyraTreeEventMap, (detail ?? this.rowHost.rowDetail(nodeId)) as never);
    },
    focus: (item) => {
      const row = this.window?.getNavigable((item as LyraTreeItem).nodeId);
      if (row?.element === item) void this.focusNode(row);
    },
  };

  private readonly onWindowExclusion = (): void => {
    this.exclusionMutationPending = true;
    this.requestUpdate();
  };

  private resolveActiveFromDom(): void {
    resolveTreeActiveFromDom(this.syncHost());
  }

  /** Whether this is the nearest `<lr-tree>` on the event's composed path. */
  private ownsEvent(e: Event): boolean {
    const treeTag = tag('tree');
    const owner = e.composedPath().find((target) => (target as Partial<Element>).localName === treeTag);
    return !owner || owner === this;
  }

  private onTreeFocusIn = (e: FocusEvent): void => {
    // Whatever takes the focus meanwhile keeps it, also a row of a tree inside this one.
    this.pendingFocusId = null;
    if (!this.ownsEvent(e)) return;
    const path = e.composedPath();
    if (this.window && path[0] === e.currentTarget) {
      // The tree is the tab stop while its active row is outside the window.
      const row = this.window.get(this.activeId);
      if (row && (e.currentTarget as Element).matches(':focus-visible')) void this.window.focus(row);
      return;
    }
    const item = path.find(
      (target): target is LyraTreeItem =>
        (target as Partial<Node>).nodeType === 1 &&
        (target as Partial<Element>).localName === tag('tree-item'),
    );
    if (!item) return;
    this.onItemFocus(item);
  };

  /** Remembers which item last held real focus -- see `resolveActiveFromDom()`'s focus repair --
   *  and makes it the roving target, so focus moved by script (`revealPath()`, a host's own
   *  `.focus()`) and the tab stop and arrow-key origin never disagree. */
  private onItemFocus = (element: HTMLElement): void => {
    const item = element as LyraTreeItem;
    if (!this.isNavigable(item)) return;
    this.lastFocusedNodeId = item.nodeId;
    this.setActiveNode(item);
  };

  override requestUpdate(name?: PropertyKey, oldValue?: unknown): void {
    if (name === undefined && this._treeSource !== undefined) this.sourceHost.sync(true);
    super.requestUpdate(name, oldValue);
  }

  private performing = false;

  protected override performUpdate(): void {
    this.performing = true;
    try { super.performUpdate(); } finally { this.performing = false; }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.pointerReorderable || this.treeSource !== undefined) {
      this.pointerOrder.cancel();
      this.pointerOrder.clearClick();
      this.pendingPointerReorder = undefined;
    }
    this.sourceHost.sync();
    if (this.treeSource !== undefined) {
      if (!this.sourceMode) {
        this.sourceMode = true; this.childObserver.clear();
        this.pendingFocusId = null; this.pendingReorder = undefined; this.selectionBeforeRefresh = undefined;
        this.syncRequested = false; this.syncGeneration++; this.syncRunning = false; this.syncTask = undefined;
        this.window?.clear(false); this.window = undefined;
        for (const node of this.itemElements) if (this.generatedNodes.has(node)) node.remove();
      }
      return;
    }
    if (this.sourceMode) {
      this.sourceMode = false; this.sourceHost.clearAnnouncement();
      this.dataSyncPending = true; this.selectionSyncPending = true; this.armChildObserver();
    }
    if (changed.has('maxNodes') && this.hasUpdated && !changed.has('data')) {
      this.data = this.data;
    }
    // Authored items own the hierarchy until the last one is removed.
    this.refreshAuthoredItems();
    // Read before a change of form replaces nested rows.
    const focused = this.deepFocusedNode();
    this.syncWindowMode();
    if (changed.has('data') || changed.has('selection')) this.selectionSyncPending = true;
    if (this.hasAuthoredItems) {
      this.resolveActiveFromDom();
      return;
    }
    if (changed.has('data') || this.dataSyncPending) {
      this.dataSyncPending = false;
      // The last authored row took its focus with it before the data came back.
      const focusedId = focused?.nodeId ?? (this.exclusionMutationPending && this.activeId === this.lastFocusedNodeId &&
        isFocusLost(activeFocusFromHost(this), this.ownerDocument) ? this.activeId : null);
      if (this.window) this.syncWindow(this.window);
      else this.syncNodes();
      const activeItem = this.activeId ? this.findItem(this.data, this.activeId) : undefined;
      if (
        !this.activeId ||
        !activeItem ||
        activeItem.disabled ||
        !this.isEnabledReachableId(this.data, this.activeId)
      ) {
        this.activeId = this.firstEnabledId(this.data);
      }
      // Both removal and reordering drop DOM focus, including moves by nested repeat() calls.
      // Restore the original row if it survived, otherwise use the new active row.
      this.pendingFocusId =
        focusedId == null || this.findItem(this.data, focusedId)
          ? focusedId
          : this.activeId ?? focusedId;
      // Follow automatic focus repair only if the refresh displaced the reveal's own starting row.
      const reveal = this.bulkHostView?.latestReveal;
      if (reveal?.originId === focusedId) reveal.originId = this.pendingFocusId;
    }
    // Even generated rows can become inert through the DOM. Resolve against live elements and
    // consume the pending mutation in this update.
    if (this.exclusionMutationPending || this.rovingResolvePending) this.resolveActiveFromDom();
    if (this.window && !this.sourceRuntime.runtime) this.window.mountFirstRows();
  }

  /** Chooses the windowed or the nested form for the current data. */
  private syncWindowMode(): void {
    syncTreeWindowMode(this.syncHost());
  }

  private owedMotions?: () => void;

  private syncWindow(window: TreeWindow): void {
    const nested = this.nodeElements.filter((node) => !window.rowOf(node));
    if (nested.length === 0) { window.sync(this.data, this.declaredRootCount); return; }
    const all = this.allNodeElements();
    const carried = new Map(all.map((node) => [node.nodeId, { item: node.item, selected: node.selected }]));
    const loading = all.filter((node) => node.loading && node.parentNode !== this);
    window.sync(this.data, this.declaredRootCount, carried, [...nested, ...loading]);
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (this.treeAccessibleName() === undefined) {
      devWarnOnce(
        'lyra-tree-missing-accessible-name',
        '<lr-tree> has no accessible name: set `label` or a host `aria-label`.'
      );
    }
  }

  private configureRootItem(
    node: LyraTreeItem,
    index: number,
    setSize: number,
    expandIcon: Element | null,
    collapseIcon: Element | null,
  ): void {
    configureTreeRootItem(this.syncHost(), node, index, setSize, expandIcon, collapseIcon, false);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.treeSource !== undefined) { this.sourceHost.updateEffects(); return; }
    if (this.owedMotions) void this.updateComplete.then(this.owedMotions);
    this.owedMotions = undefined;
    // A batch of descendant attribute changes only affects the touched roots. Changes to the tree
    // itself can alter every root's selection, identity or position.
    const targeted = changed.size === 0 && this.hasAuthoredItems && this.dirtyConfigureRoots.size > 0;
    const expandIcon = this.iconSource('expand-icon');
    const collapseIcon = this.iconSource('collapse-icon');
    this.refreshInheritedIcons(expandIcon, collapseIcon);
    if (targeted) {
      const nodes = this.nodeElements;
      const count = nodes.length;
      const positions = this.dirtyConfigureRoots.size > 1
        ? new Map(nodes.map((node, index) => [node, index]))
        : undefined;
      for (const node of this.dirtyConfigureRoots) {
        const i = positions ? positions.get(node) ?? -1 : nodes.indexOf(node);
        if (i < 0) continue;
        this.configureRootItem(node, i, count, expandIcon, collapseIcon);
      }
    } else if (this.hasAuthoredItems) {
      // Rows made from `data` got their place when this update put them in order.
      const nodes = this.nodeElements;
      nodes.forEach((node, i) => {
        this.configureRootItem(node, i, nodes.length, expandIcon, collapseIcon);
      });
    }
    if (!targeted) this.contextSyncPending = true;
    this.dirtyConfigureRoots.clear();
    this.scheduleTreeSync();
    if (this.isLargeTree) this.toggleFrame.schedule(() => this.measureToggle());
  }

  private readonly toggleFrame = new OwnedFrame(this);
  private readonly toggleSize = new OwnedResizeObserver(this, () => this.toggleFrame.schedule(() => this.measureToggle()));
  private watchedToggle?: HTMLElement | undefined;

  /** The browser skips the rows out of view, and no rule tells their height when `::part(toggle)` has its own
   *  size. They take the height of the first toggle that is drawn, also when it changes later. */
  private measureToggle(): void {
    const base = this.renderRoot.querySelector<HTMLElement>('[part~="base"][data-large]');
    if (!base) return;
    let toggle: HTMLElement | undefined;
    // A tree that is not drawn has no such toggle; it is measured once it gets a size.
    if (this.offsetHeight) {
      for (const item of this.getElementsByTagName(tag('tree-item'))) {
        const candidate = item.shadowRoot?.querySelector<HTMLElement>('[part="toggle"]');
        if (!candidate?.offsetHeight) continue;
        toggle = candidate;
        break;
      }
    }
    const watched = toggle ?? this;
    if (watched !== this.watchedToggle) {
      this.toggleSize.clear();
      this.watchedToggle = watched;
      this.toggleSize.observe(watched);
    }
    if (!toggle) return;
    const height = `${toggle.offsetHeight}px`;
    if (base.style.getPropertyValue('--_lr-tree-drawn-toggle') === height) return;
    base.style.removeProperty('--_lr-tree-drawn-toggle');
    const expected = /([\d.]+)px/u.exec(getComputedStyle(toggle.closest('[part="row"]')!).containIntrinsicBlockSize)?.[1];
    if (expected && Math.abs(Number(expected) - toggle.offsetHeight) > 1) base.style.setProperty('--_lr-tree-drawn-toggle', height);
  }

  /** Whether the next tree sync must re-push hierarchy context to every rendered item. Only the
   *  targeted attribute-batch path in `updated()` leaves it unset, since those mutations change no
   *  item's depth, set position, roving target or selection mode. */
  private contextSyncPending = true;
  private hasDataRows = true;
  private bulkExpansions = 0;
  private bulkExpansionGeneration = 0;
  private bulkCollapseGeneration = 0;
  private connectionGeneration = 0;
  private activeCollapse?: ActiveTreeCollapse;
  private syncGeneration = 0;
  private syncRequested = false;
  private syncRunning = false;
  private syncTask?: Promise<void>;

  /** Handed to every configured item as `syncOwner`: an item that renders or reveals child rows
   *  (an expansion, including a direct `expanded` write, or a refreshed `item`) asks for a sync. */
  private requestContextSync = (closedBy?: HTMLElement, slotOnly = false): void => {
    // Passive data changes do not emit a row toggle, but can hide its active descendant.
    if (closedBy) {
      const node = closedBy as LyraTreeItem;
      if (this.activeId !== node.nodeId && this.isNavigable(node) && this.subtreeHasId(node, this.activeId)) {
        this.retreatTo(node);
      }
    }
    // Authored children already have positions and selection even in a closed branch.
    // The light DOM observer sees their edits, but cannot see a data branch's shadow rows.
    if (slotOnly && this.hasAuthoredItems && !this.hasDataRows && !this.window && this.pendingFocusId === null &&
      !this.pendingReorder && !this.pendingPointerReorder) return;
    if (this.window) {
      this.window.invalidate();
      this.requestWindowUpdate();
    }
    this.selectionSyncPending = true;
    this.contextSyncPending = true;
    this.scheduleTreeSync();
  };

  private scheduleTreeSync(): void {
    if (this.treeSource !== undefined) return;
    this.syncRequested = true;
    // `expandAll()` runs one sync when it finishes instead of one per expanded branch.
    if (this.syncRunning || this.bulkExpansions > 0) return;
    this.syncRunning = true;
    this.syncTask = this.runTreeSync();
  }

  private async runTreeSync(): Promise<void> {
    const generation = this.syncGeneration;
    try {
      while (this.syncRequested) {
        this.syncRequested = false;
        await super.getUpdateComplete();
        await this.window?.settle();
        if (this.treeSource !== undefined || generation !== this.syncGeneration) break;
        await cascadeUpdateComplete(this.nodeElements);
        if (this.treeSource !== undefined || generation !== this.syncGeneration) break;
        // Nothing up to the next wait adds, moves or removes a row.
        const nodes = this.nodeElements;
        const contextsApplied = this.contextSyncPending;
        if (contextsApplied) {
          this.contextSyncPending = false;
          this.hasDataRows = applyTreeContextPass(this.syncHost(), nodes);
        }
        if (this.selectionSyncPending) {
          this.selectionSyncPending = false;
          this.normalizeSelection();
        }
        await cascadeUpdateComplete(nodes);
        if (this.treeSource !== undefined || generation !== this.syncGeneration) break;
        reportTreeRefreshSelectionChange(this.selectionHost());
        if (this.pendingReorder) confirmKeyboardTreeReorder(this.keyboardReorderHost());
        if (this.pendingPointerReorder) confirmPointerTreeReorder(this.keyboardReorderHost());
        if (contextsApplied) repairTreeExcludedActiveNode(this.syncHost());
        restoreTreePendingFocus(this.syncHost());
      }
    } finally {
      if (generation === this.syncGeneration) this.syncRunning = false;
    }
  }

  private get isLargeTree(): boolean {
    return (this.hasAuthoredItems ? this.getElementsByTagName(tag('tree-item')).length : this.dataExpansion.size) > 100;
  }

  /** Children changed: re-derive which child model is in play, and (via the requested update)
   *  re-resolve the roving tabindex. Covers author-written items arriving from the HTML parser or
   *  a framework re-render *after* this element first updated -- the case `willUpdate()`'s
   *  synchronous read cannot see -- and the active node being removed, which changes nothing
   *  about `hasAuthoredItems` and so would otherwise schedule no update at all. */
  private onChildrenChanged = (): void => {
    if (this.treeSource !== undefined) return;
    const wasAuthored = this.hasAuthoredItems;
    this.refreshAuthoredItems();
    if (wasAuthored && !this.hasAuthoredItems) this.dataSyncPending = true;
    this.selectionSyncPending = true;
    this.requestUpdate();
  };

  /** `slotchange` sees an assignment change but not a child that never becomes assigned -- a node
   *  moved here still carrying its old parent item's `slot="children"` is exactly that, and
   *  `refreshAuthoredItems()` is what un-strands it. Subtree observation also catches nested
   *  `selected`/`disabled`/`lazy` changes because those affect the tree-owned selection engine;
   *  each item still owns its own child-slot reconciliation. */
  private readonly childObserver = new OwnedMutationObserver(this, records => this.onChildMutations(records));

  /** Climbs from a (possibly deeply nested) `<lr-tree-item>` to whichever `<lr-tree-item>` is a
   *  direct child of this tree -- the same membership `nodeElements`' `:scope >` query recognizes
   *  -- or `null` if `node` is not inside this tree's declarative child model at all. */
  private rootTreeItemAncestor(node: Element): LyraTreeItem | null {
    const itemTag = tag('tree-item');
    let current = node;
    let parent = parentElementOf(current);
    while (parent && parent !== this) parent = parentElementOf((current = parent));
    return parent === this && localNameOf(current) === itemTag
      ? (current as LyraTreeItem)
      : null;
  }

  /** The observer's own entry point: it additionally records whether an exclusion toggle was among
   *  the records, which `resolveActiveFromDom()` needs to tell a platform-caused focus loss apart
   *  from any other reason the active item stopped being navigable. A batch made up entirely of
   *  attribute records (no structural `childList` change riding along) also records which root
   *  ancestors it touched, so `updated()` can target just those instead of every root-level
   *  sibling; a mixed batch clears that set and falls back to the full walk, since a structural
   *  change can shift every root's `setSize`/`posInSet`. */
  private onChildMutations = (allRecords: MutationRecord[]): void => {
    // Ignore reflected writes that preserve state to avoid a selection normalization loop. Only
    // aria-hidden depends on the attribute value.
    const records = allRecords.filter((record) => {
      if (record.type !== 'attributes') return true;
      // An attributes record always names its attribute.
      const name = record.attributeName!;
      const target = record.target as Element;
      return name === 'aria-hidden'
        ? isAriaTrue(record.oldValue) !== isAriaTrue(attributeOf(target, name))
        : (record.oldValue !== null) !== hasAttributeOf(target, name);
    })
      .filter((record) => !this.window || this.window.relevant(record) || this.isOwnIcon(record.target));
    if (records.length === 0) return;
    for (const record of records) {
      const excluded = EXCLUSION_ATTRIBUTES.has(record.attributeName!);
      const gone = excluded ? [record.target] : [...record.removedNodes];
      const taken = this.activeNode && gone.some((node) => node.contains(this.activeNode!));
      const place = this.vacated;
      if (excluded) {
        if (taken) this.vacated = { next: record.target, scope: this };
      } else if (taken || (place && gone.some((node) => node.contains(place.next) || node.contains(place.scope)))) {
        // The rows beside the active one can go with it.
        this.vacated = { next: record.nextSibling, scope: record.target };
      }
      if (excluded || taken) this.exclusionMutationPending = true;
    }
    if (records.every((record) => record.type === 'attributes')) {
      const itemTag = tag('tree-item');
      for (const record of records) {
        const target = record.target;
        // nodeType also works across realms after adoption.
        if (nodeTypeOf(target) !== 1 || localNameOf(target) !== itemTag) continue;
        const root = this.rootTreeItemAncestor(target as Element);
        if (root) this.dirtyConfigureRoots.add(root);
      }
    } else {
      this.dirtyConfigureRoots.clear();
    }
    this.onChildrenChanged();
  };

  override connectedCallback(): void {
    super.connectedCallback();
    this.armChildObserver();
    // The observer missed any changes while detached. Recompute the tab stop without moving focus.
    if (this.hasUpdated && this.treeSource === undefined) {
      this.window?.invalidate();
      this.rovingResolvePending = true;
      this.requestUpdate();
    }
  }

  private armChildObserver(): void {
    if (!this.isConnected || this.treeSource !== undefined || this.childObserver.active) return;
    this.childObserver.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['selected', 'disabled', 'inert', 'hidden', 'aria-hidden', 'lazy'],
    });
  }

  override disconnectedCallback(): void {
    this.pointerOrder.cancel();
    this.pointerOrder.clearClick();
    this.pendingPointerReorder = undefined;
    super.disconnectedCallback();
    this.toggleSize.clear();
    this.watchedToggle = undefined;
    this.sourceHost.clearAnnouncement();
    this.connectionGeneration++;
    this.syncGeneration += 1;
    this.syncRequested = false;
    this.syncRunning = false;
    this.syncTask = undefined;
    this.pendingFocusId = null;
    this.selectionBeforeRefresh = undefined;
    this.dirtyConfigureRoots.clear();
    this.pendingReorder = undefined;
    this.activeNode = undefined;
    this.window?.disconnect();
    this.window?.cancelRequests();
    this.childObserver.clear();
    this.itemUpgrades?.disconnect();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.pointerOrder.cancel();
    this.pointerOrder.clearClick();
    this.sourceHost.adopted();
    this.childObserver.clear();
  }

  private syncNodes(): void {
    syncTreeDataNodes(this.syncHost());
  }

  private setActive(node: TreeNode | undefined): void {
    if (!(node instanceof TreeWindowRow)) { this.setActiveNode(node); return; }
    if (this.window!.isMounted(node)) this.setActiveNode(this.window!.elementFor(node));
    else {
      this.setActiveNode(undefined);
      this.activeId = node.nodeId;
    }
    this.window!.syncTabStop();
  }

  private focusNode(node: TreeNode): boolean | Promise<boolean> {
    // nodeId is the data ID or, for authored rows, a generated ID.
    this.setActive(node);
    if (node instanceof TreeWindowRow) return this.window!.focus(node);
    node.focus();
    return true;
  }

  private onNodeActivate = (e: Event): void => {
    const node = this.eventNode(e);
    if (!node || node.isDisabled) return;
    this.selectionSyncPending = true;
    this.window?.invalidate();
    if (this.bulkExpansions > 0) {
      this.syncRequested = true;
      return;
    }
    this.requestUpdate();
    // Follow focus on user toggles. A programmatic collapse moves the tab stop only if it hides the
    // active row. Excluded rows can toggle but stay out of the tab order.
    const expanded = (e as CustomEvent<{ expanded?: boolean }>).detail?.expanded === true;
    if (
      this.isNavigable(node) &&
      (this.focusIsWithin(node) ||
        (!expanded && this.activeId !== node.nodeId && this.subtreeHasId(node, this.activeId)))
    ) {
      if (expanded) this.setActiveNode(node);
      else this.retreatTo(node);
    }
  };

  /** Makes a row that closed over the active one the tab stop, and hands it the focus it hid. */
  private retreatTo(node: LyraTreeItem): void {
    const active = activeFocusFromHost(this);
    // The browser drops the focus of a hidden row only with its next frame.
    const focused = active?.closest(tag('tree-item'));
    if (focused ? focused !== node && this.focusIsWithin(node)
      : this.activeId !== node.nodeId && this.lastFocusedNodeId === this.activeId && isFocusLost(active, this.ownerDocument)) {
      this.pendingFocusId = node.nodeId;
      this.requestUpdate();
    }
    this.setActiveNode(node);
  }

  /** A row still shown that lost its focus gave it away, so a later change must not take it back. */
  private onTreeFocusOut = (event: FocusEvent): void => {
    const node = this.eventNode(event);
    // A removal or a closing branch is only complete after this event.
    if (node) queueMicrotask(() => {
      if (this.lastFocusedNodeId === node.nodeId && this.isConnected && node.isConnected && this.isNavigable(node) &&
        rendersAsFocusTarget(node, undefined, false) && !this.focusIsWithin(node)) this.lastFocusedNodeId = null;
    });
  };

  /** Whether an item below `root` carries `id` -- the walk is bounded by that subtree. */
  private subtreeHasId(root: LyraTreeItem, id: string | null): boolean {
    const row = this.window?.rowOf(root);
    if (row) return this.window!.contains(row, id);
    // A closed row of a data tree no longer has the rows below it.
    if (root.item) return id !== null && findTreeDataItem(root.item.children ?? [], id) !== undefined;
    return subtreeContainsTreeId(root, id, this.nodeWalkLimit);
  }

  /** Whether real focus is on `node` or inside it (a focusable element in its label). */
  private focusIsWithin(node: LyraTreeItem): boolean {
    for (let current = activeFocusFromHost(this); current; current = composedParentElement(current)) {
      if (current === node) return true;
      if (current === this) return false;
    }
    return false;
  }

  /** The item that emitted a node event, or for a synthetic one the item its `nodeId` names. */
  private eventNode(e: Event): LyraTreeItem | undefined {
    const item = emittingTreeItem(e, this);
    if (item !== null) return item;
    const id = (e as CustomEvent<{ nodeId?: string }>).detail?.nodeId;
    if (this.window) {
      const row = id !== undefined ? this.window.get(id) : undefined;
      return row && this.window.isDisclosed(row) ? this.window.elementFor(row) : undefined;
    }
    const node = this.allNodes().find((candidate) => candidate.nodeId === id);
    return node && this.itemOf(node);
  }

  private onNodeSelect = (event: Event): void => {
    const node = this.eventNode(event);
    if (!node || node.isDisabled) return;
    if (this.isNavigable(node)) this.setActiveNode(node);
    const selected = this.nodeOf(node);
    if (selected) this.selectNode(selected);
  };

  private selectNode(node: TreeNode): void {
    if (!this.updateSelectionFrom(node)) return;
    this.emit('lr-selection-change', Object.freeze({ selection: this.selectedItems }));
  }

  /**
   * Waits for this tree's own update, any hierarchy sync it scheduled (see `runTreeSync()`), and
   * the item cascade, so `await tree.updateComplete` still means every reachable item has its
   * context, selection state, and restored focus. It performs no work itself.
   */
  protected override async getUpdateComplete(): Promise<boolean> {
    let result = await this.sourceRuntime.settled(() => super.getUpdateComplete());
    if (this.treeSource !== undefined) return result;
    let ranSync = false;
    while (this.syncRunning || this.isUpdatePending || this.window?.pendingFocus) {
      if (!this.syncRunning) await this.window?.pendingFocus;
      if (this.syncRunning) {
        ranSync = true;
        await this.syncTask;
      }
      result = await this.sourceRuntime.settled(() => super.getUpdateComplete());
    }
    if (this.treeSource === undefined && !ranSync) await this.window?.settle();
    if (this.treeSource === undefined && !ranSync) await cascadeUpdateComplete(this.nodeElements);
    return result;
  }

  private pointerSiblingIds(parentId: string | null, nodes: readonly TreeNode[]): string[] {
    return pointerTreeSiblingIds({ rootNodes: () => this.rootNodes(), window: this.window }, parentId, nodes);
  }

  private keyboardReorderHost(): TreeKeyboardReorderHost {
    const host = this;
    return {
      reorderable: host.reorderable,
      effectiveDirection: host.effectiveDirection,
      activeId: host.activeId,
      window: host.window,
      liveRegion: host.liveRegion,
      get pendingReorder() { return host.pendingReorder; },
      set pendingReorder(value) { host.pendingReorder = value; },
      get pendingPointerReorder() { return host.pendingPointerReorder; },
      set pendingPointerReorder(value) { host.pendingPointerReorder = value; },
      ownsEvent: (event) => host.ownsEvent(event),
      rootNodes: () => host.rootNodes(),
      visibleNodes: () => host.visibleNodes(),
      siblingsOf: (node) => host.siblingsOf(node),
      actionItem: (node) => host.actionItem(node),
      focusNode: (node) => host.focusNode(node),
      emitReorder: (detail) => { host.emit('lr-reorder', detail); },
      formatMovedMessage: (label, index, total) =>
        host.localize('treeNodeMoved', undefined, {
          label,
          index: host.formatLocaleNumber(index),
          total: host.formatLocaleNumber(total),
        }),
    };
  }

  private bulkHostView?: TreeBulkHost;
  private bulkHost(): TreeBulkHost {
    return (this.bulkHostView ??= this.createBulkHost());
  }

  private createBulkHost(): TreeBulkHost {
    const host = this;
    return {
      element: host,
      get treeSource() { return host.treeSource; },
      get data() { return host.data; },
      get dataExpansion() { return host.dataExpansion; },
      get hasAuthoredItems() { return host.hasAuthoredItems; },
      get nodeWalkLimit() { return host.nodeWalkLimit; },
      get isUpdatePending() { return host.isUpdatePending; },
      get dataSyncPending() { return host.dataSyncPending; },
      get window() { return host.window; },
      get hydrating() { return host.nodeElements.some((node) => node.hydratingServerShadow === true && !node.hasUpdated); },
      flush: () => {
        if (!host.isUpdatePending || host.performing || host.hasAttribute('defer-hydration')) return;
        if (host.hasUpdated || host.isConnected) host.performUpdate();
      },
      get updateComplete() { return host.updateComplete; },
      get bulkExpansions() { return host.bulkExpansions; },
      set bulkExpansions(value) { host.bulkExpansions = value; },
      get bulkExpansionGeneration() { return host.bulkExpansionGeneration; },
      set bulkExpansionGeneration(value) { host.bulkExpansionGeneration = value; },
      get bulkCollapseGeneration() { return host.bulkCollapseGeneration; },
      set bulkCollapseGeneration(value) { host.bulkCollapseGeneration = value; },
      get connectionGeneration() { return host.connectionGeneration; },
      get activeCollapse() { return host.activeCollapse; },
      set activeCollapse(value) { host.activeCollapse = value; },
      get syncRequested() { return host.syncRequested; },
      set syncRequested(value) { host.syncRequested = value; },
      get activeId() { return host.activeId; },
      set activeId(value) { host.activeId = value; },
      setSelectionSyncPending: (value) => { host.selectionSyncPending = value; },
      setPendingFocusId: (value) => { host.pendingFocusId = value; },
      [TREE_ATTACHED_ITEM]: (id) => host[TREE_ATTACHED_ITEM](id),
      nodeElements: () => host.nodeElements,
      allNodeElements: () => host.allNodeElements(),
      visibleNodes: () => host.visibleNodes(),
      childrenOf: (node) => host.childrenOf(node),
      isNavigable: (node) => host.isNavigable(node),
      deepFocusedNode: () => host.deepFocusedNode(),
      setActive: (node) => host.setActive(node),
      setActiveNode: (node) => host.setActiveNode(node),
      focusNode: (node) => host.focusNode(node),
      scheduleTreeSync: () => host.scheduleTreeSync(),
      requestWindowUpdate: () => host.requestWindowUpdate(),
      revealSourceKey: (key) => host.revealSourceKey(key),
      emitTreeEvent: (name, detail) => {
        host.emit(name as keyof LyraTreeEventMap, detail as never);
      },
    };
  }

  /** The host's own name (an explicit empty one is the documented opt-out), else the trimmed
   *  `label`. A supplied but whitespace-only host `aria-label` or `label` uses the localized name. */
  private treeAccessibleName(): string | undefined {
    const authored = hostAriaLabel(this);
    if (authored === '') return '';
    const name = resolveAccessibleName(this, this.label);
    if (name || !(authored || this.label || this.hasAttribute('aria-label'))) return name;
    return this.localize('treeDefaultLabel');
  }

  /** The row's item, ready for an action of its own even when it is not mounted. */
  private actionItem(node: TreeNode): LyraTreeItem {
    return node instanceof TreeWindowRow ? this.window!.itemFor(node) : node;
  }

  private onTreeKeyDown = (e: KeyboardEvent): void => {
    handleTreeKeyDown(this.keyboardReorderHost(), e);
  };

  /**
   * Expand every node in the tree, recursively. Resolves once every
   * descendant has actually finished expanding (not just had `expanded` set)
   * -- callers that immediately read `visibleNodeElements()`-derived state
   * (or call `collapseAll()` right after) should `await` this instead of
   * firing it and moving on.
   *
   * Guarded on `n.hasChildren`, matching `expand()`'s own invariant -- a leaf
   * node's `expanded` must never be set to `true`, since `collapse()` (and
   * this method's own counterpart, `collapseAll()`) refuse to act on a node
   * that's `!hasChildren`, which would otherwise leave the leaf permanently
   * stuck with a reflected `expanded` attribute nothing can clear.
   *
   * Goes through each node's own `expand()` (rather than assigning `expanded`
   * directly) so a not-yet-loaded `lazy` node is routed through
   * `beginLazyLoad()` exactly as a click would -- `expand()` is the only code
   * path that emits `lr-lazy-load` and waits for children, so assigning
   * `expanded` directly here left a lazy node visually expanded with its
   * content never actually requested. It also keeps `expandAll()`'s
   * `lr-expand`/`lr-node-toggle` emits consistent with `collapseAll()`'s own
   * `collapse()` calls below. A lazy node whose children have not arrived yet
   * has none to recurse into, so `childrenOf(n)` naturally stops the walk
   * there without this method ever waiting on the external response.
   *
   * In a windowed tree, a loaded row without an item changes its state and sends the same events
   * without creating one, until a listener reads `detail.item`. `collapseAll()` does the same.
   */
  expandAll(): Promise<void> {
    return expandAllTreeNodes(this.bulkHost());
  }

  /**
   * Collapse every node in the tree, recursively. Goes through each node's
   * own `collapse()` (rather than assigning `expanded` directly) so its
   * `lr-node-toggle` emit reaches `onNodeActivate` -- that keeps `activeId`
   * re-synced to a node that's still visible after collapsing, even when the
   * roving-tabindex target was a nested descendant whose ancestor's
   * `role="group"` is about to disappear.
   */
  collapseAll(): Promise<void> {
    return collapseAllTreeNodes(this.bulkHost());
  }

  override render(): TemplateResult {
    return renderTreeTemplate({
      treeSourceDefined: this.treeSource !== undefined,
      hierarchy: this.hierarchy,
      sourceRuntime: this.sourceRuntime,
      selection: this.selection,
      accessibleName: this.treeAccessibleName(),
      rtl: () => this.effectiveDirection === 'rtl',
      isLargeTree: this.isLargeTree,
      window: this.window,
      empty: this.data.length === 0 && !this.hasAuthoredItems,
      pointerReorderable: this.pointerReorderable,
      reorderable: this.reorderable,
      limitReached: this._limitReached,
      limitText: () =>
        this.localize('treeLimit', undefined, {
          count: this.formatLocaleNumber(this.effectiveMaxNodes),
        }),
      emptyHeading: () => this.localize('noData'),
      sourceSummary: () => this.sourceHost.summary(),
      sourceLoadNotice: () => this.sourceHost.loadNotice(this.localize('treeSourceError'), this.localize('retry')),
      localize: (key) => this.localize(key),
      onPointerDown: this.pointerOrder.start,
      onFocusIn: this.onTreeFocusIn,
      onFocusOut: this.onTreeFocusOut,
      onKeyDown: this.onTreeKeyDown,
      onNodeToggle: this.onNodeActivate,
      onNodeSelect: this.onNodeSelect,
      onChildrenChanged: this.onChildrenChanged,
    });
  }
}


declare global {
  interface HTMLElementTagNameMap {
    'lr-tree': LyraTree;
  }

}
