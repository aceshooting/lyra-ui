import { captureFocusContinuity, deepActiveElementIn } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { optionalSizeConverter, writeOptionalSize, type LyraSize } from '../../../internal/variants.js';
import { bdi } from '../../../internal/bidi.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { readOwnArrayLength } from '../../../internal/data-descriptors.js';
import type { LyraHierarchySource, LyraHierarchyQuery, LyraHierarchyRow } from '../../../data-sources.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { HierarchySourceController } from '../../../internal/hierarchy-source-controller.js';
import { HierarchySourceRuntimeGate } from '../../../internal/lazy-hierarchy-source.js';
import { hierarchySourceStyles } from '../../../internal/hierarchy-source-view.styles.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { type PropertyValues, html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteCount } from '../../../internal/numbers.js';
import { tag } from '../../../internal/prefix.js';
import { styles } from './file-tree.styles.js';
import { GIT_STATUS_KEY, GIT_STATUS_LETTER, GIT_STATUSES, type GitStatus } from '../../../internal/git-status.js';
export { GIT_STATUSES } from '../../../internal/git-status.js';
export type { GitStatus } from '../../../internal/git-status.js';
import type { LyraTree, LyraTreeNodeData, TreeBadge } from '../tree/tree.class.js';
import type { LyraTreeItem } from '../tree/tree-item.class.js';
import { TREE_ATTACHED_ITEM } from '../../../internal/tree-attached-item.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_fileTreeDiffSummary, LYRA_DEFAULT_fileTreeLabel } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_collapse, LYRA_DEFAULT_expand, LYRA_DEFAULT_gitStatusAdded, LYRA_DEFAULT_gitStatusConflicted, LYRA_DEFAULT_gitStatusDeleted, LYRA_DEFAULT_gitStatusIgnored, LYRA_DEFAULT_gitStatusModified, LYRA_DEFAULT_gitStatusRenamed, LYRA_DEFAULT_gitStatusUntracked, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_treeSourceError, LYRA_DEFAULT_treeSourceSummary } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END



export interface FileTreeNode {
  readonly path: string;
  readonly name?: string;
  readonly kind?: 'file' | 'directory';
  readonly mimeType?: string;
  readonly gitStatus?: GitStatus;
  readonly additions?: number;
  readonly deletions?: number;
  readonly children?: readonly FileTreeNode[];
  readonly hasChildren?: boolean;
}

const MAX_FILE_TREE_NODES = 10_000;
const MAX_FILE_TREE_DEPTH = 64;

interface FileTreeDraft {
  readonly fields: Omit<FileTreeNode, 'children'>;
  readonly children: FileTreeDraft[];
  readonly childrenProvided: boolean;
  normalized?: FileTreeNode;
}

function boundedArrayShape(value: unknown): {
  readonly isArray: boolean;
  readonly length: number;
  readonly truncated: boolean;
} {
  try {
    if (!Array.isArray(value)) return { isArray: false, length: 0, truncated: false };
    const length = readOwnArrayLength(value);
    if (length === undefined) return { isArray: false, length: 0, truncated: true };
    return {
      isArray: true,
      length: Math.min(length, MAX_FILE_TREE_NODES),
      truncated: length > MAX_FILE_TREE_NODES,
    };
  } catch {
    return { isArray: false, length: 0, truncated: true };
  }
}

/** Normalizes a node listing and reports whether any supplied entry was omitted (malformed,
 *  duplicate, cyclic, over-depth, or beyond the inspected-position budget). */
function normalizeFileTreeSnapshot(value: unknown): {
  readonly nodes: readonly FileTreeNode[];
  readonly truncated: boolean;
  readonly limitReached: boolean;
} {
  let truncated = false;
  const rootShape = boundedArrayShape(value);
  let limitReached = rootShape.isArray && rootShape.truncated;
  const roots = rootShape.isArray ? (value as readonly unknown[]) : [];
  const drafts: FileTreeDraft[] = [];
  const rootDrafts: FileTreeDraft[] = [];
  const seenObjects = new WeakSet<object>();
  const seenPaths = new Set<string>();
  const stack: Array<{
    input: readonly unknown[];
    output: FileTreeDraft[];
    depth: number;
    index: number;
    length: number;
  }> = [
    { input: roots, output: rootDrafts, depth: 0, index: 0, length: rootShape.length },
  ];
  let inspected = 0;
  if (rootShape.truncated) truncated = true;
  while (stack.length > 0) {
    const frame = stack[stack.length - 1]!;
    if (frame.index >= frame.length) {
      stack.pop();
      continue;
    }
    if (drafts.length >= MAX_FILE_TREE_NODES || inspected >= MAX_FILE_TREE_NODES) {
      truncated = true;
      limitReached = true;
      break;
    }
    const sourceIndex = frame.index++;
    inspected += 1;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(frame.input, String(sourceIndex));
    } catch {
      truncated = true;
      continue;
    }
    if (!descriptor || !('value' in descriptor)) {
      truncated = true;
      continue;
    }
    const candidate = descriptor.value;
    if (typeof candidate !== 'object' || candidate === null || seenObjects.has(candidate)) {
      truncated = true;
      continue;
    }
    try {
      const record = candidate as Record<string, unknown>;
      const path = record['path'];
      if (typeof path !== 'string' || path.trim().length === 0 || seenPaths.has(path)) {
        truncated = true;
        continue;
      }
      const name = record['name'];
      const kind = record['kind'];
      const mimeType = record['mimeType'];
      const gitStatus = record['gitStatus'];
      const additions = record['additions'];
      const deletions = record['deletions'];
      const hasChildren = record['hasChildren'];
      const rawChildren = record['children'];
      const fields: Omit<FileTreeNode, 'children'> = {
        path,
        ...(typeof name === 'string' ? { name } : {}),
        ...(kind === 'file' || kind === 'directory' ? { kind } : {}),
        ...(typeof mimeType === 'string' ? { mimeType } : {}),
        ...(typeof gitStatus === 'string' && GIT_STATUSES.has(gitStatus as GitStatus)
          ? { gitStatus: gitStatus as GitStatus }
          : {}),
        ...(additions === undefined ? {} : { additions: finiteCount(typeof additions === 'number' ? additions : 0) }),
        ...(deletions === undefined ? {} : { deletions: finiteCount(typeof deletions === 'number' ? deletions : 0) }),
        ...(hasChildren === undefined ? {} : { hasChildren: Boolean(hasChildren) }),
      };
      const childShape = boundedArrayShape(rawChildren);
      const childrenProvided = childShape.isArray;
      const draft: FileTreeDraft = { fields, children: [], childrenProvided };
      seenObjects.add(candidate);
      seenPaths.add(path);
      frame.output.push(draft);
      drafts.push(draft);
      if (childShape.truncated) {
        truncated = true;
        limitReached ||= childShape.isArray;
      }
      if (childrenProvided && frame.depth < MAX_FILE_TREE_DEPTH) {
        stack.push({
          input: rawChildren as readonly unknown[],
          output: draft.children,
          depth: frame.depth + 1,
          index: 0,
          length: childShape.length,
        });
      } else if (childShape.length > 0) {
        truncated = true;
      }
    } catch {
      // Retain later valid siblings when a hostile record getter fails.
      truncated = true;
    }
  }
  for (let index = drafts.length - 1; index >= 0; index--) {
    const draft = drafts[index]!;
    draft.normalized = Object.freeze({
      ...draft.fields,
      ...(draft.childrenProvided
        ? { children: Object.freeze(draft.children.map((child) => child.normalized!)) }
        : {}),
    });
  }
  return { nodes: Object.freeze(rootDrafts.map((draft) => draft.normalized!)), truncated, limitReached };
}

const GIT_STATUS_TONE: Record<GitStatus, TreeBadge['tone']> = {
  added: 'success',
  untracked: 'success',
  modified: 'brand',
  renamed: 'brand',
  deleted: 'danger',
  conflicted: 'danger',
  ignored: 'neutral',
};

function baseName(path: string): string {
  const segments = path.split('/').filter(Boolean);
  return segments[segments.length - 1] ?? path;
}

function isDirectory(node: FileTreeNode): boolean {
  return node.kind === 'directory' || node.children !== undefined || node.hasChildren === true;
}

/** True for a directory whose children haven't loaded yet (hasChildren, but no children array). */
function isLazyUnloaded(node: FileTreeNode): boolean {
  return isDirectory(node) && node.hasChildren === true && node.children === undefined;
}

/** Provider-owned immutable preorder used when treeSource is defined. */
export type FileTreeSource = LyraHierarchySource<FileTreeNode, LyraHierarchyQuery>;

export interface LyraFileTreeEventMap {
  'lr-file-select': CustomEvent<Readonly<{ filePath: string; node: FileTreeNode }>>;
  'lr-file-open': CustomEvent<Readonly<{ filePath: string; node: FileTreeNode }>>;
  'lr-load-children': CustomEvent<Readonly<{ filePath: string }>>;
}

/**
 * `<lr-file-tree>` — a file-explorer preset over `<lr-tree>` + `<lr-file-icon>`: path-keyed
 * nodes with git-status/diff-count badges, lazy directory loading, and select/open events.
 *
 * **The composed `<lr-tree>`'s `reorderable`/`lr-reorder` capability is deliberately not
 * forwarded.** The tree it renders is not a model this component owns: `treeItems` is derived
 * from `nodes` on every render and keyed by filesystem path, so sibling order is whatever the
 * host's own listing produced (name, type, git status), not an authored sequence a user can
 * rearrange. `<lr-tree>`'s reorder is also strictly sibling-scoped — it never crosses a subtree
 * boundary, precisely so a reorder can never become a reparent — which is the one file operation
 * ("move this file into that directory") that would change a path and therefore mean something
 * here. Forwarding it would have to invent a second, path-shaped event alongside
 * `lr-file-select`/`lr-file-open`/`lr-load-children`, permanently, for a gesture whose result the
 * host would have to discard. A consumer that genuinely needs orderable rows composes `<lr-tree>`
 * directly, where the capability already lives.
 *
 * A listing of more than 500 nodes is windowed by the composed `<lr-tree>`: only rows near the
 * viewport are mounted. Set `without-windowing` to mount every row.
 *
 * Provider mode uses treeSource's immutable preorder and ignores nested value.children.
 * Legacy DOM selection/lazy events and bulk expand/collapse remain legacy-only; source reordering is unavailable.
 * Source-mode file event records contain displayed metadata without children.
 * @csspart tree - The semantic tree root in provider mode, alongside `base`.
 * @csspart source-list - The bounded source viewport.
 * @csspart source-row - A mounted semantic tree row.
 * @csspart source-toggle - A source branch or retry button.
 * @csspart source-label - Source row display content.
 * @csspart source-status - Source loading/count/empty status.
 * @csspart source-error - Localized provider or row failure.
 * @customElement lr-file-tree
 * @event lr-file-select - `detail: { filePath, node }` — a row was activated.
 * @event lr-file-open - `detail: { filePath, node }` — Enter/click on an already-selected file row
 *   (keyboard-open parity: a second activation of the same file opens it).
 * @event lr-load-children - `detail: { filePath }` — a lazy (hasChildren, unloaded) directory expanded.
 * @csspart base - The root wrapper.
 * @csspart limit - Localized notice when the source listing exceeds its 10,000-item snapshot.
 * @status stable
 * @since 4.0.0
 */
export class LyraFileTree extends LyraElement<LyraFileTreeEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    collapse: LYRA_DEFAULT_collapse,
    expand: LYRA_DEFAULT_expand,
    fileTreeDiffSummary: LYRA_DEFAULT_fileTreeDiffSummary,
    fileTreeLabel: LYRA_DEFAULT_fileTreeLabel,
    gitStatusAdded: LYRA_DEFAULT_gitStatusAdded,
    gitStatusConflicted: LYRA_DEFAULT_gitStatusConflicted,
    gitStatusDeleted: LYRA_DEFAULT_gitStatusDeleted,
    gitStatusIgnored: LYRA_DEFAULT_gitStatusIgnored,
    gitStatusModified: LYRA_DEFAULT_gitStatusModified,
    gitStatusRenamed: LYRA_DEFAULT_gitStatusRenamed,
    gitStatusUntracked: LYRA_DEFAULT_gitStatusUntracked,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    retry: LYRA_DEFAULT_retry,
    treeLimit: LYRA_DEFAULT_treeLimit,
    treeSourceError: LYRA_DEFAULT_treeSourceError,
    treeSourceSummary: LYRA_DEFAULT_treeSourceSummary,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, hierarchySourceStyles];

  private sourceModeEpoch = 0;
  private readonly pendingLegacyReveals = new Set<() => void>();

  private revokeLegacyReveals(): void {
    for (const revoke of this.pendingLegacyReveals) revoke();
    this.pendingLegacyReveals.clear();
  }

  private _treeSource: FileTreeSource | undefined = undefined;
  private sourceMode = false;
  private sourcePaintVersion = 0;
  private sourceAnnouncement?: string;
  private readonly sourceAnnouncer = new AnnouncementSinkController(this);
  private provider?: HierarchySourceController<FileTreeNode>;
  // Source mode loads its provider controller, view and virtualized list on first use.
  /** Paints the provider-backed rows from the lazily loaded hierarchy source view.
   * @renderController HierarchySourceRuntimeGate */
  private readonly sourceRuntime = new HierarchySourceRuntimeGate(this, () => import('../../lr-virtual-list.js'));
  private get hierarchy(): HierarchySourceController<FileTreeNode> | undefined {
    const runtime = this.sourceRuntime.runtime;
    return runtime && (this.provider ??= new runtime.controller.HierarchySourceController(this, {
      normalize: (value, key, childCount) => this.normalizeSourceValue(value, key, childCount),
      onChange: () => { const previous = this.sourcePaintVersion++; this.requestUpdate('sourcePaintVersion', previous); },
      accepted: (action, row, _state, isCurrent) => { if (action.type !== 'select' || !row) return;
        if (this.selectedPath !== action.key) {
          this.sourceSelectedWrite = action.key;
          this.selectedPath = action.key;
        }
        const detail = Object.freeze({ filePath: action.key, node: row.value });
        this.emit('lr-file-select', detail);
        if (isCurrent() && row.selected && row.childCount === 0 && row.value.kind !== 'directory') this.emit('lr-file-open', detail); },
    }));
  }

  /** Immutable provider preorder. Wins over legacy inputs while defined; unset restores them.
   * At most 301 rows mount, with four 100-row pages and one focused row retained.
   * Reassign or call requestUpdate() after changing the provider revision.
   * @default undefined */
  @property({ attribute: false })
  get treeSource(): FileTreeSource | undefined { return this._treeSource; }
  set treeSource(value: FileTreeSource | undefined) {
    const previous = this._treeSource;
    this._treeSource = value; this.sourceModeEpoch++;
    this.bulkToggleGeneration++;
    this.revokeLegacyReveals();
    this.syncSource(true);
    this.requestUpdate('treeSource', previous);
  }

  /** Reveals a provider key and focuses its current visible row; false when absent or obsolete. */
  revealSourceKey(key: string): Promise<boolean> {
    const source = this._treeSource;
    return this.sourceRuntime.reveal(key, () => source !== undefined && this._treeSource === source, () => this.hierarchy, () => this.syncSource());
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return this.sourceRuntime.settled(() => super.getUpdateComplete());
  }

  private syncSource(force = false): void {
    const source = this._treeSource;
    const runtime = this.sourceRuntime.runtime;
    if (source !== undefined && !runtime) {
      this.sourceRuntime.request(() => this._treeSource !== undefined);
      return;
    }
    const control = source === undefined ? this.provider : this.hierarchy;
    control?.update(source, this.effectiveLocale, force);
  }

  private normalizeSourceValue(value: unknown, key: string, childCount: number): FileTreeNode {
    const { hierarchyField, hierarchyKey, hierarchyText } = this.sourceRuntime.runtime!.controller;
    const path = hierarchyKey(hierarchyField(value, 'path'));
    if (path !== key) throw new TypeError('Hierarchy domain key mismatch');
    const kind = hierarchyField(value, 'kind');
    const status = hierarchyField(value, 'gitStatus');
    const additions = hierarchyField(value, 'additions');
    const deletions = hierarchyField(value, 'deletions');
    const name = hierarchyText(hierarchyField(value, 'name'), baseName(path));
    const mimeType = hierarchyText(hierarchyField(value, 'mimeType'));
    if (name.length + mimeType.length > 65_536) throw new RangeError('Hierarchy display value exceeds its row budget');
    return Object.freeze({ path, name,
      kind: kind === 'directory' || childCount > 0 ? 'directory' : 'file', mimeType,
      ...(typeof status === 'string' && Object.hasOwn(GIT_STATUS_KEY, status) ? { gitStatus: status as FileTreeNode['gitStatus'] } : {}),
      ...(typeof additions === 'number' && Number.isSafeInteger(additions) && additions >= 0 ? { additions } : {}),
      ...(typeof deletions === 'number' && Number.isSafeInteger(deletions) && deletions >= 0 ? { deletions } : {}),
    });
  }

  private announceSource(): void {
    const control = this.hierarchy;
    if (!control) return;
    const { captureHierarchySourceEffects, applyHierarchySourceEffects } = this.sourceRuntime.runtime!.summary;
    const source = this.treeSource;
    const snapshot = captureHierarchySourceEffects(this, control, () => this.treeSource === source);
    const status = applyHierarchySourceEffects(snapshot, {
      errorText: () => this.localize('treeSourceError'),
      loadingText: () => this.localize('loading'),
      summary: () => this.sourceSummary(),
      announce: text => this.sourceAnnouncer.announce(text),
      rowsTransition: (state, message) => this.sourceAnnouncer.transition('source-rows', state, message),
    }, this.sourceAnnouncement);
    if (status !== undefined) this.sourceAnnouncement = status;
  }

  private sourceSummary(): string {
    const control = this.hierarchy;
    const summary = control && this.sourceRuntime.runtime!.summary.hierarchySourceSummary(control.projection, this.effectiveLocale);
    return summary ? this.localize('treeSourceSummary', undefined, summary) : '';
  }


  private _nodes: readonly FileTreeNode[] = [];
  private nodesTruncated = false;
  private nodesLimitReached = false;
  private lastNodesSource: unknown = undefined;
  private nodesAssignment = 0;
  /** Clone-owned, cycle-safe readonly node snapshot. Empty/blank paths are omitted and duplicate
   * paths use the first valid node; projection inspects at most 10,000 source positions across 64
   * descendant levels. An unreadable optional field rejects only its node, without reserving the
   * path against a later valid occurrence. The composed `<lr-tree>` holds at most maxNodes rows (default 1000), so
   * a larger listing projects each collapsed directory as a single row whose children load from
   * this snapshot when it expands; `dataTruncated` reports anything still omitted. Reassign after
   * changes. */
  @property({ attribute: false })
  get nodes(): readonly FileTreeNode[] { return this._nodes; }
  set nodes(value: readonly FileTreeNode[]) {
    // A re-render that rebinds the same listing (or this getter's own snapshot) changes nothing.
    if (value === this.lastNodesSource || value === this._nodes) {
      this.nodesAssignment++;
      return;
    }
    const assignment = ++this.nodesAssignment;
    const previous = this._nodes;
    const snapshot = normalizeFileTreeSnapshot(value);
    if (assignment !== this.nodesAssignment) return;
    this.bulkToggleGeneration++;
    this.lastNodesSource = value;
    this._nodes = snapshot.nodes;
    this.revokeLegacyReveals();
    this.nodesTruncated = snapshot.truncated;
    this.nodesLimitReached = snapshot.limitReached;
    this.rebuildNodeIndexes();
    this.requestUpdate('nodes', previous);
  }

  /** Whether any supplied node is not shown: omitted while normalizing `nodes` (malformed,
   *  duplicate, cyclic, over-depth, or over-budget entries) or beyond the composed `<lr-tree>`'s
   *  configured row budget for the directories currently expanded. */
  get dataTruncated(): boolean {
    const tree = this.renderRoot?.querySelector?.(tag('tree')) as LyraTree | null | undefined;
    return this.nodesTruncated || Boolean(tree?.dataTruncated);
  }
  private _selectedPath: string | null = null;
  /** Selected file path, or null when no file is selected.
   * @default null */
  @property({ attribute: 'selected-path' })
  get selectedPath(): string | null { return this._selectedPath; }
  set selectedPath(value: string | null) {
    const previous = this._selectedPath;
    if (previous === value) return;
    this._selectedPath = value;
    if (this.treeSource !== undefined && this.sourceSelectedWrite !== value) this.provider?.cancelPending();
    this.requestUpdate('selectedPath', previous);
  }
  /** Maximum projected rows, from 1 to 10000. Invalid or unset values use 1000.
   * Source admission remains bounded to 10000 positions across 64 descendant levels. */
  @property({ converter: blankNumberConverter(1000), attribute: 'max-nodes' }) maxNodes = 1000;
  private get effectiveMaxNodes(): number {
    return Math.max(1, Math.min(10000, finiteCount(this.maxNodes, 1000)));
  }
  private _size?: LyraSize;

  /** Mounts every row of a large eager listing instead of only those near the viewport; forwarded to
   *  the composed `<lr-tree>`. */
  @property({ type: Boolean, attribute: 'without-windowing', reflect: true }) withoutWindowing = false;

  /** Optional row density, forwarded to the composed `<lr-tree>` (`2xs`, `xs`, `s`, `m`, `l`, `xl`
   *  and the `small`, `medium`, `large` aliases). Omitting it keeps the original row geometry. */
  @property({ reflect: true, converter: optionalSizeConverter })
  get size(): LyraSize | undefined {
    return this._size;
  }
  set size(next: LyraSize | undefined) {
    writeOptionalSize(this, this._size, next, (size) => {
      this._size = size;
    });
  }

  /** Accessible-name override for the internal `<lr-tree>`; falls back to the localized default
   *  when unset. An explicitly empty string renders as an empty label rather than falling back. */
  @property() label?: string;

  private nodesByPath = new Map<string, FileTreeNode>();
  private parentPathByPath = new Map<string, string>();
  /** Directories the inner tree reports expanded. Only consulted when the whole listing exceeds
   *  the inner tree's row budget: then just these directories project their children. */
  private expandedPaths = new Set<string>();
  /** Advanced by each bulk expand/collapse, so a later call supersedes a pending over-budget expand. */
  private bulkToggleGeneration = 0;

  /** Whether every normalized node fits the composed tree's row budget at once. */
  private get projectsAllNodes(): boolean {
    return this.nodesByPath.size <= this.effectiveMaxNodes;
  }

  /** Methods may update several directories before Lit renders; index the current snapshot now. */
  private rebuildNodeIndexes(): void {
    this.nodesByPath = new Map();
    this.parentPathByPath = new Map();
    const stack = [...this.nodes].reverse().map((node) => ({ node, parentPath: undefined as string | undefined }));
    while (stack.length > 0) {
      const { node, parentPath } = stack.pop()!;
      this.nodesByPath.set(node.path, node);
      if (parentPath !== undefined) this.parentPathByPath.set(node.path, parentPath);
      if (node.children) {
        for (let index = node.children.length - 1; index >= 0; index--) {
          stack.push({ node: node.children[index]!, parentPath: node.path });
        }
      }
    }
    // A directory the new listing dropped must not come back expanded-projected if it reappears.
    for (const path of this.expandedPaths) {
      if (!this.nodesByPath.has(path)) this.expandedPaths.delete(path);
    }
  }

  private rowBadges(node: FileTreeNode): TreeBadge[] {
    const badges: TreeBadge[] = [];
    if (node.gitStatus) {
      badges.push({
        text: GIT_STATUS_LETTER[node.gitStatus],
        tone: GIT_STATUS_TONE[node.gitStatus],
        label: this.localize(GIT_STATUS_KEY[node.gitStatus]),
      });
    }
    return badges;
  }

  private rowDescription(node: FileTreeNode): string | undefined {
    return node.additions !== undefined || node.deletions !== undefined
      ? this.localize('fileTreeDiffSummary', undefined, {
          additions: this.formatLocaleNumber(node.additions ?? 0),
          deletions: this.formatLocaleNumber(node.deletions ?? 0),
        })
      : undefined;
  }

  /** Source-row name: the display name followed by the visible diff summary and status labels. */
  private rowName(node: FileTreeNode): string {
    return [node.name || node.path, this.rowDescription(node), ...this.rowBadges(node).map((badge) => badge.label)]
      .filter((text) => text?.trim())
      .join(' ');
  }

  private toTreeItem(node: FileTreeNode): LyraTreeNodeData {
    const badges = this.rowBadges(node);
    const description = this.rowDescription(node);
    let children: LyraTreeNodeData[] | undefined;
    // An unloaded directory uses the inner tree's own lazy lifecycle (busy state, one request per
    // expansion, stale-response rejection). Over the row budget, a collapsed loaded directory is
    // projected the same way and its children load from the snapshot when it expands.
    let lazy = isLazyUnloaded(node);
    if (!lazy && node.children) {
      if (this.projectsAllNodes || this.expandedPaths.has(node.path)) {
        children = node.children.map((c) => this.toTreeItem(c));
      } else {
        lazy = node.children.length > 0;
      }
    }
    return {
      id: node.path,
      label: node.name ?? baseName(node.path),
      selected: this.selectedPath === node.path,
      ...(lazy ? { lazy } : {}),
      children,
      badges: badges.length > 0 ? badges : undefined,
      description,
      icon: isDirectory(node) ? undefined : this.fileIcon(node, node.name ?? baseName(node.path)),
    };
  }

  private fileIcon(node: FileTreeNode, name: string): TemplateResult {
    return html`<lr-file-icon .strings=${this.strings} .mimeType=${node.mimeType ?? ''} .name=${name} decorative></lr-file-icon>`;
  }

  /** Source-row display: the same name, diff summary and status labels `rowName()` announces, as
   *  separate flex items, with each status letter named as an image by its localized label. */
  private sourceRowContent(node: FileTreeNode): TemplateResult {
    const name = node.name || node.path;
    const description = this.rowDescription(node);
    return html`${isDirectory(node) ? nothing : this.fileIcon(node, name)}<span>${bdi(name)}</span>${description ? html` <span>${bdi(description)}</span>` : nothing}${this.rowBadges(node).map(badge => {
      const label = normalizeLabel(badge.label);
      return html` <span role=${label ? 'img' : nothing} aria-label=${label ?? nothing}>${badge.text}</span>`;
    })}`;
  }

  private sourceSelectedWrite: string | null | undefined;
  private sourceControlledPath: string | null = null;
  private sourceControlledEpoch = -1;
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.syncSource();
    if (this.treeSource === undefined) { this.sourceMode = false; this.sourceAnnouncement = undefined; return; }
    const control = this.hierarchy;
    if (!control) return;
    const entering = !this.sourceMode; this.sourceMode = true;
    const reset = this.sourceControlledEpoch !== control.epoch;
    this.sourceControlledEpoch = control.epoch;
    if (changed.has('selectedPath') || entering || reset) {
      const next = this.selectedPath;
      const previous = this.sourceControlledPath;
      this.sourceControlledPath = next;
      if (!reset && next === this.sourceSelectedWrite) { this.sourceSelectedWrite = undefined; return; }
      this.sourceSelectedWrite = undefined;
      const key = next ?? previous;
      if (key !== null) void this.applyControlledSelection(key, next !== null);
    }
  }
  private async applyControlledSelection(key: string, selected: boolean): Promise<void> {
    const runtime = this.sourceRuntime.runtime!;
    const control = this.hierarchy!;
    try { runtime.controller.hierarchyKey(key); } catch { return; }
    const epoch = control.epoch;
    const source = this.treeSource;
    const owner = this.ownerDocument;
    await this.updateComplete;
    await control.whenReady();
    if (!this.isConnected || this.ownerDocument !== owner || control.epoch !== epoch || this.treeSource !== source || source === undefined || this.selectedPath !== (selected ? key : null)) return;
    void control.project({ type: 'select', key, selected, scope: 'item' });
  }
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.treeSource !== undefined) this.announceSource();
  }
  override adoptedCallback(): void { super.adoptedCallback(); this.sourceModeEpoch++; this.bulkToggleGeneration++; this.revokeLegacyReveals(); this.sourceAnnouncement = undefined; this.sourceAnnouncer.adopted(); this.provider?.adopted(); }
  override disconnectedCallback(): void { super.disconnectedCallback(); this.sourceModeEpoch++; this.bulkToggleGeneration++; this.revokeLegacyReveals(); this.sourceAnnouncement = undefined; }

  private projectionKey?: readonly unknown[];
  private projectedItems: LyraTreeNodeData[] = [];
  private projectedSelection: string | null = null;

  override requestUpdate(name?: PropertyKey, oldValue?: unknown): void {
    if (name === undefined) {
      this.projectionKey = undefined;
      if (this._treeSource !== undefined) this.syncSource(true);
    }
    super.requestUpdate(name, oldValue);
  }

  private get treeItems(): LyraTreeNodeData[] {
    // Messages resolve through the message locale (a private-use or unsupported tag keeps its own
    // catalog while Intl falls back), so the memo keys on it and its registered catalog revisions.
    const messageLocale = this.renderMessageLocale;
    const key = [
      this.nodes, this.effectiveLocale, messageLocale, this.strings, this.effectiveMaxNodes,
      lyraLocaleCatalogVersion(messageLocale),
    ];
    if (!this.projectionKey || key.some((value, index) => value !== this.projectionKey![index])) {
      this.projectionKey = key;
      this.projectedItems = this.nodes.map(node => this.toTreeItem(node));
    } else if (this.projectedSelection !== this.selectedPath) {
      const affected = new Set<string>();
      for (const selected of [this.projectedSelection, this.selectedPath]) {
        for (let path = selected ?? undefined; path !== undefined; path = this.parentPathByPath.get(path)) affected.add(path);
      }
      const patch = (items: readonly LyraTreeNodeData[]): LyraTreeNodeData[] => items.map(item => {
        if (!affected.has(item.id)) return item;
        return {...item, selected: item.id === this.selectedPath,
          ...(item.children ? {children: patch(item.children)} : {})};
      });
      this.projectedItems = patch(this.projectedItems);
    }
    this.projectedSelection = this.selectedPath;
    return this.projectedItems;
  }

  private onNodeSelect = (e: Event): void => {
    e.stopPropagation();
    const { nodeId } = (e as CustomEvent<{ nodeId: string }>).detail;
    const node = this.nodesByPath.get(nodeId);
    if (!node) return;
    const wasSelected = this.selectedPath === nodeId;
    this.selectedPath = nodeId;
    this.emit('lr-file-select', Object.freeze({ filePath: nodeId, node }));
    if (
      this.isConnected &&
      !this.sourceMode &&
      this.selectedPath === nodeId &&
      this.nodesByPath.get(nodeId) === node &&
      !isDirectory(node) &&
      wasSelected
    ) {
      this.emit('lr-file-open', Object.freeze({ filePath: nodeId, node }));
    }
  };

  private onNodeToggle = (e: Event): void => {
    e.stopPropagation();
    const { nodeId, expanded } = (e as CustomEvent<{ nodeId: string; expanded: boolean }>).detail;
    if (expanded) {
      this.expandedPaths.add(nodeId);
      return;
    }
    if (!this.expandedPaths.delete(nodeId)) return;
    // Forget expanded descendants too, so a re-expanded directory starts collapsed beneath.
    if (this.expandedPaths.size > 0) {
      const root = this.nodesByPath.get(nodeId);
      if (root?.children?.length) {
        const stack = [...root.children];
        while (stack.length > 0) {
          const current = stack.pop()!;
          this.expandedPaths.delete(current.path);
          if (current.children?.length) {
            for (let index = 0; index < current.children.length; index++) {
              stack.push(current.children[index]!);
            }
          }
        }
      }
    }
    if (!this.projectsAllNodes) this.requestUpdate();
  };

  /** The inner tree's lazy request for a directory: an unloaded one asks the host for children;
   *  a loaded one (projected lazily over the row budget) is answered from the snapshot. */
  private onLazyLoad = (e: Event): void => {
    e.stopPropagation();
    const nodeId = (e as CustomEvent<{ item: LyraTreeItem }>).detail.item.nodeId;
    const node = this.nodesByPath.get(nodeId);
    if (!node) return;
    if (isLazyUnloaded(node)) {
      this.emit('lr-load-children', Object.freeze({ filePath: nodeId }));
      return;
    }
    this.expandedPaths.add(nodeId);
    this.requestUpdate();
  };

  /** Keeps the composed tree's own events, whose details reference its shadow-internal items,
   *  inside this component; `lr-file-select`, `lr-file-open` and `lr-load-children` are the
   *  public contract. */
  private stopInnerEvent = (e: Event): void => {
    e.stopPropagation();
  };

  /** Fulfills a lazy directory's children in place. Expansion state survives because `<lr-tree>`
   *  reconciles top-level items by id and each `<lr-tree-item>` keeps its own `expanded` state.
   *  `children` is normalized with the whole listing, so its omitted entries (malformed, duplicate,
   *  cyclic, over-depth or over-budget) are reported by `dataTruncated`, which keeps reporting
   *  earlier omissions until `nodes` is reassigned. */
  setChildren(path: string, children: readonly FileTreeNode[]): void {
    const target = this.nodesByPath.get(path);
    if (!target) return;
    const { nodesTruncated, nodesLimitReached, nodesAssignment } = this;
    const shape = boundedArrayShape(children);
    // Reading `children` can run caller code that reassigned `nodes`; that newer listing wins.
    if (this.nodesAssignment !== nodesAssignment) return;
    let currentPath = path;
    let replacement: FileTreeNode = { ...target, children: shape.isArray ? children : [] };
    for (;;) {
      const parentPath = this.parentPathByPath.get(currentPath);
      if (parentPath === undefined) break;
      const parent = this.nodesByPath.get(parentPath)!;
      replacement = {
        ...parent,
        children: parent.children?.map((child) => child.path === currentPath ? replacement : child),
      };
      currentPath = parentPath;
    }
    this.nodes = this.nodes.map((node) => node.path === currentPath ? replacement : node);
    if (this.nodesAssignment === nodesAssignment + 1) {
      this.nodesTruncated ||= nodesTruncated || shape.truncated || !shape.isArray;
      this.nodesLimitReached ||= nodesLimitReached;
    }
  }

  private ancestorChain(path: string): string[] {
    if (!this.nodesByPath.has(path)) return [];
    const chain: string[] = [];
    let current: string | undefined = path;
    while (current !== undefined) {
      chain.push(current);
      current = this.parentPathByPath.get(current);
    }
    return chain.reverse();
  }

  /** Expands every ancestor of `path` and focuses its row. Resolves `false` when `path` isn't
   *  present in `nodes` (including a still-unloaded lazy descendant), or when the listing or
   *  source mode changes, the element disconnects, or its document changes before focus commits.
   *  Concurrent reveals remain valid while their shared listing and owner remain current. */
  async revealPath(path: string): Promise<boolean> {
    if (this.treeSource !== undefined) return this.revealSourceKey(path);
    const epoch = this.sourceModeEpoch;
    const owner = this.ownerDocument;
    const nodes = this.nodes;
    const current = () => this.isConnected && this.ownerDocument === owner && this.sourceModeEpoch === epoch && this.treeSource === undefined && this.nodes === nodes;
    if (!current()) return false;
    const keepsFocus = captureFocusContinuity(this);
    const treeEl = this.renderRoot.querySelector(tag('tree')) as LyraTree | null;
    if (!treeEl) return false;
    const chain = this.ancestorChain(path);
    if (chain.length === 0) return false;
    let revoke: () => void = () => {};
    const revoked = new Promise<void>(resolve => { revoke = resolve; });
    this.pendingLegacyReveals.add(revoke);
    const settled = async (update: Promise<unknown>): Promise<boolean> => {
      await Promise.race([update, revoked]);
      return current();
    };
    try {
      // Over the row budget, project each ancestor's children before expanding it.
      if (!this.projectsAllNodes && chain.slice(0, -1).some((id) => !this.expandedPaths.has(id))) {
        for (const id of chain.slice(0, -1)) this.expandedPaths.add(id);
        this.requestUpdate();
        if (!await settled(this.updateComplete)) return false;
        if (!await settled(treeEl.updateComplete)) return false;
      }
      for (const id of chain.slice(0, -1)) {
        const branch = treeEl[TREE_ATTACHED_ITEM](id);
        if (!branch) return false;
        if (!branch.expanded) branch.expand();
        // The owner must bind newly expanded rows before their focus can update its roving tab stop.
        if (!await settled(treeEl.updateComplete)) return false;
      }
      if (!(keepsFocus() || composedContains(this, deepActiveElementIn(owner)))) return false;
      let focused = false;
      const reveal = treeEl.revealNode(chain[chain.length - 1]!).then((result) => { focused = result; });
      return await settled(reveal) && focused;
    } finally {
      this.pendingLegacyReveals.delete(revoke);
    }
  }

  /** Expands every directory; resolves once the expansion has rendered. Does nothing when `treeSource` is set.
   *  A pending over-budget expansion is abandoned when `nodes` or `treeSource` changes, or the element
   *  disconnects or moves to another document. */
  expandAll(): Promise<void> | void {
    if (this.treeSource !== undefined) return;
    const generation = ++this.bulkToggleGeneration;
    const owner = this.ownerDocument;
    const expandTree = (): Promise<void> | undefined =>
      this.renderRoot?.querySelector<LyraTree>(tag('tree'))?.expandAll();
    if (this.projectsAllNodes) return expandTree();
    // Over the row budget, project every loaded directory first; the inner tree then shows as
    // many rows as its budget allows and `dataTruncated` reports the rest.
    for (const [path, node] of this.nodesByPath) {
      if (node.children?.length) this.expandedPaths.add(path);
    }
    this.requestUpdate();
    return this.updateComplete.then(() =>
      generation === this.bulkToggleGeneration &&
      this.isConnected &&
      this.ownerDocument === owner &&
      this.treeSource === undefined
        ? expandTree()
        : undefined
    );
  }

  /** Collapses every directory, including any not yet rendered, and supersedes a pending
   *  `expandAll()`. Does nothing when `treeSource` is set. */
  collapseAll(): void {
    if (this.treeSource !== undefined) return;
    this.bulkToggleGeneration++;
    if (this.expandedPaths.size > 0) {
      this.expandedPaths.clear();
      if (!this.projectsAllNodes) this.requestUpdate();
    }
    void this.renderRoot?.querySelector<LyraTree>(tag('tree'))?.collapseAll();
  }

  private hostTreeLabel(): string | null {
    const raw = this.getAttribute('aria-label');
    return raw === '' ? '' : normalizeLabel(raw) ?? null;
  }

  private treeLabel(): string {
    const host = this.hostTreeLabel();
    if (host !== null) return host;
    const own = this.label;
    return own === '' ? '' : normalizeLabel(own) ?? this.localize('fileTreeLabel');
  }

  override render(): TemplateResult {
    if (this.treeSource !== undefined) {
      const control = this.hierarchy;
      return control ? this.sourceRuntime.runtime!.view.hierarchySourceView(control, {
        label: this.treeLabel(), rtl: () => this.effectiveDirection === 'rtl', multiple: false,
        loading: this.localize('loading'), error: this.localize('treeSourceError'), empty: this.localize('noData'),
        retry: this.localize('retry'), expand: this.localize('expand'), collapse: this.localize('collapse'), summary: this.sourceSummary(),
        name: value => this.rowName(value), content: value => this.sourceRowContent(value),
        select: (row: LyraHierarchyRow<FileTreeNode>) => { void control.project({ type: 'select', key: row.key, selected: true, scope: 'item' }, true, row); },
      }) : html``;
    }

    return html`<div part="base"><lr-tree
      .maxNodes=${this.effectiveMaxNodes}
      .size=${this.size}
      .withoutWindowing=${this.withoutWindowing}
      .data=${this.treeItems}
      .strings=${this.strings}
      label=${this.treeLabel()}
      @lr-node-select=${this.onNodeSelect}
      @lr-node-toggle=${this.onNodeToggle}
      @lr-lazy-load=${this.onLazyLoad}
      @lr-lazy-change=${this.stopInnerEvent}
      @lr-selection-change=${this.stopInnerEvent}
      @lr-bulk-toggle=${this.stopInnerEvent}
      @lr-expand=${this.stopInnerEvent}
      @lr-after-expand=${this.stopInnerEvent}
      @lr-collapse=${this.stopInnerEvent}
      @lr-after-collapse=${this.stopInnerEvent}
    ></lr-tree>${this.nodesLimitReached
      ? html`<div part="limit">${this.localize('treeLimit', undefined, {
          count: this.formatLocaleNumber(MAX_FILE_TREE_NODES),
        })}</div>`
      : nothing}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-file-tree': LyraFileTree;
  }
}
