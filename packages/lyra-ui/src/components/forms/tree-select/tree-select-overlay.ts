import { readAdornmentInsets, type AdornmentInsetConfig } from '../../../internal/adornment-insets.js';
import {
  createStringArrayFormDataState,
  readStringArrayFormDataState,
  type FormSubmissionValue,
} from '../../../internal/form-associated.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { revealRow } from '../../../internal/reveal-row.js';
import {
  EMPTY_TREE_SELECT_VALUES,
  findFirstChildRowIndex,
  findNextRowIndex,
  findParentRowIndex,
  normalizeTreeSelectNodes,
  normalizeTreeSelectValues,
  type LyraTreeSelectChildLoader,
  type LyraTreeSelectNode,
  type NormalizedTreeSelectNode,
  type TreeSelectIndex,
  type VisibleTreeSelectRow,
} from './tree-select-model.js';

/** Commits single or multi-entry FormData + session state onto `ElementInternals`. */
export function commitTreeSelectFormValue(
  internals: ElementInternals,
  multiple: boolean,
  name: string,
  values: readonly string[],
): void {
  if (!multiple) {
    const value = values[0] ?? '';
    internals.setFormValue(value, value || null);
    return;
  }
  const state = createStringArrayFormDataState(name, values);
  if (!name || values.length === 0) {
    internals.setFormValue(null, state);
    return;
  }
  const data = new FormData();
  for (const entry of values) data.append(name, entry);
  internals.setFormValue(data, state);
}

/** Parses restored multi-value session state from `FormData` or JSON string, failing closed to `[]`. */
export function restoreTreeSelectMultipleState(state: FormSubmissionValue): readonly string[] {
  const fromFormData = readStringArrayFormDataState(state);
  if (fromFormData.length > 0) return fromFormData;
  if (typeof state === 'string') {
    try {
      const parsed: unknown = JSON.parse(state);
      return normalizeTreeSelectValues(parsed);
    } catch {
      return EMPTY_TREE_SELECT_VALUES;
    }
  }
  return EMPTY_TREE_SELECT_VALUES;
}

/** Manages lazy `loadChildren()` requests with per-node and tree-wide generation guards. */
export class TreeSelectLazyLoader {
  readonly loadingIds = new Set<string>();
  readonly errorIds = new Set<string>();
  private readonly tokens = new Map<string, number>();
  private generation = 0;

  /** Invalidates all pending requests and clears catalog-specific errors. */
  resetAll(): void {
    this.generation += 1;
    this.loadingIds.clear();
    this.errorIds.clear();
    this.tokens.clear();
  }

  /** Invalidates in-flight loads without discarding already-resolved children. */
  cancelInFlight(): void {
    this.generation += 1;
    this.loadingIds.clear();
    this.tokens.clear();
  }

  /** Loads children for `node`, discarding stale resolutions/rejections via generation tokens. */
  async load(
    node: NormalizedTreeSelectNode,
    loader: LyraTreeSelectChildLoader,
    hooks: {
      readonly isConnected: () => boolean;
      readonly onStart: () => void;
      readonly roots: () => readonly LyraTreeSelectNode[];
      readonly onSuccess: (index: TreeSelectIndex) => void;
      readonly onError: () => void;
    },
  ): Promise<void> {
    if (this.loadingIds.has(node.id)) return;
    const generation = this.generation;
    const token = (this.tokens.get(node.id) ?? 0) + 1;
    this.tokens.set(node.id, token);
    this.loadingIds.add(node.id);
    this.errorIds.delete(node.id);
    hooks.onStart();

    const isCurrent = (): boolean =>
      hooks.isConnected() && generation === this.generation && this.tokens.get(node.id) === token;

    try {
      const result = await loader(node.snapshot);
      if (!isCurrent()) return;
      if (!Array.isArray(result)) {
        throw new TypeError('loadChildren must resolve to an array of nodes');
      }
      // Discard malformed entries first. An empty result must clear the branch's lazy marker.
      // A slice that reaches the node or depth limit still exceeds it once its parent is included.
      const children = normalizeTreeSelectNodes(result).publicRoots;
      if (!isCurrent()) return;
      // Validate against the latest detached tree, including sibling loads that finished first.
      const index = normalizeTreeSelectNodes(hooks.roots(), new Map([[node.id, children]]));
      if (!isCurrent()) return;
      if (index.truncated) throw new RangeError('Invalid or oversized branch');
      this.loadingIds.delete(node.id);
      hooks.onSuccess(index);
    } catch {
      if (!isCurrent()) return;
      this.loadingIds.delete(node.id);
      this.errorIds.add(node.id);
      hooks.onError();
    }
  }
}

/** Inset token config for `<lr-tree-select>`'s overlaid `multiple` tag-row adornment offsets. */
export const TREE_SELECT_ADORNMENT_INSET_CONFIG: AdornmentInsetConfig = Object.freeze({
  propertyPrefix: '--_lr-tree-select',
  gapValue: 'var(--lr-tree-select-gap, var(--_lr-tree-select-gap))',
});

/** @internal Measures start/end trigger adornment widths into private CSS insets (all reads before writes). */
export function measureTreeSelectAdornmentInsets(renderRoot: ParentNode): void {
  readAdornmentInsets(renderRoot, TREE_SELECT_ADORNMENT_INSET_CONFIG)?.();
}

/** Scrolls only the internal tree container so the active row remains in view. */
export function revealTreeSelectActiveRow(tree: HTMLElement | null | undefined, activeIndex: number): void {
  if (!tree || activeIndex < 0) return;
  const row = tree.querySelector<HTMLElement>(`[part~="node"][data-index="${activeIndex}"]`);
  if (row) revealRow(tree, row);
}

/** Callbacks and live state required to dispatch keyboard navigation on `<lr-tree-select>`. */
export interface TreeSelectKeyDownContext {
  readonly source: 'trigger' | 'search' | 'tree';
  readonly open: boolean;
  readonly multiple: boolean;
  readonly isRtl: boolean;
  readonly searchQuery: string;
  readonly hasSelection: boolean;
  readonly activeIndex: number;
  readonly rows: readonly VisibleTreeSelectRow[];
  readonly show: () => void;
  readonly hide: () => void;
  readonly setActiveIndex: (next: number, focusRow: boolean) => void;
  readonly expandBranch: (node: NormalizedTreeSelectNode) => void;
  readonly collapseBranch: (node: NormalizedTreeSelectNode) => void;
  readonly activateNode: (row: VisibleTreeSelectRow) => void;
  readonly removeLastSelection: () => void;
}

/**
 * Handles combobox, searchbox, and tree keyboard navigation for `<lr-tree-select>`,
 * mirroring `ArrowLeft`/`ArrowRight` expand/collapse semantics under RTL (`ctx.isRtl`).
 */
export function handleTreeSelectKeyDown(
  event: KeyboardEvent,
  ctx: TreeSelectKeyDownContext,
): void {
  if (shouldIgnoreNavigationKey(event)) return;

  const expandKey = ctx.isRtl ? 'ArrowLeft' : 'ArrowRight';
  const collapseKey = ctx.isRtl ? 'ArrowRight' : 'ArrowLeft';

  if (!ctx.open) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      ctx.show();
      return;
    }
    if ((event.key === 'Backspace' || event.key === 'Delete') && ctx.multiple && ctx.hasSelection) {
      event.preventDefault();
      ctx.removeLastSelection();
    }
    return;
  }

  const focusRow = ctx.source === 'tree';

  if (event.key === 'Escape') {
    event.preventDefault();
    ctx.hide();
    return;
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault();
    ctx.setActiveIndex(findNextRowIndex(ctx.rows, ctx.activeIndex, 1), focusRow);
    return;
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault();
    ctx.setActiveIndex(findNextRowIndex(ctx.rows, ctx.activeIndex, -1), focusRow);
    return;
  }

  if (event.key === 'Home') {
    if (ctx.source === 'search' && ctx.searchQuery.length > 0) return;
    event.preventDefault();
    ctx.setActiveIndex(ctx.rows.length > 0 ? 0 : -1, focusRow);
    return;
  }

  if (event.key === 'End') {
    if (ctx.source === 'search' && ctx.searchQuery.length > 0) return;
    event.preventDefault();
    ctx.setActiveIndex(ctx.rows.length > 0 ? ctx.rows.length - 1 : -1, focusRow);
    return;
  }

  if (event.key === expandKey) {
    if (ctx.source === 'search' && ctx.searchQuery.length > 0) return;
    const active = ctx.rows[ctx.activeIndex];
    if (!active) return;
    event.preventDefault();
    if (active.canExpand && !active.expanded) {
      ctx.expandBranch(active.node);
    } else {
      const firstChildIdx = findFirstChildRowIndex(ctx.rows, ctx.activeIndex);
      if (firstChildIdx >= 0) ctx.setActiveIndex(firstChildIdx, focusRow);
    }
    return;
  }

  if (event.key === collapseKey) {
    if (ctx.source === 'search' && ctx.searchQuery.length > 0) return;
    const active = ctx.rows[ctx.activeIndex];
    if (!active) return;
    event.preventDefault();
    if (active.canExpand && active.expanded) {
      ctx.collapseBranch(active.node);
    } else {
      const parentIdx = findParentRowIndex(ctx.rows, ctx.activeIndex);
      if (parentIdx >= 0) ctx.setActiveIndex(parentIdx, focusRow);
    }
    return;
  }

  if (event.key === 'Enter' || (event.key === ' ' && ctx.source !== 'search')) {
    const active = ctx.rows[ctx.activeIndex];
    if (!active) return;
    event.preventDefault();
    ctx.activateNode(active);
  }
}
