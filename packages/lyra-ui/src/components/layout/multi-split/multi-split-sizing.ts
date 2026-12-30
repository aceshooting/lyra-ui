import type { PropertyValues } from 'lit';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import { finiteRange } from '../../../internal/numbers.js';
import { writePersistedState } from '../../../internal/persisted-state.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import {
  clampMultiSplitPair,
  computeDividerValueRange,
  hasPixelConstraint,
  resolveMultiSplitConstraintBounds,
  type ConstraintResolution,
  type LyraMultiSplitConstraintIssueDetail,
  type LyraMultiSplitPanelConstraint,
} from './multi-split-constraints.js';
import {
  collapsedPanelIndexes,
  loadPersistedPanelLayout,
  NO_COLLAPSED_PANELS,
  panelIdsFor,
  persistedPanelLayout,
  rebalancePanelSizes,
  reconcileIdentitySizes,
  redistributePanelSizes,
  resolveDefaultPanelSizes,
  targetCollapsedPanelIds,
  type LyraMultiSplitPanelCollapseChangeDetail,
} from './multi-split-panel-layout.js';
import { KEYBOARD_STEP, samePanelSizes } from './multi-split-resize.js';

export interface MultiSplitSizingElement extends HTMLElement {
  readonly orientation: LyraOrientation;
  readonly min: number;
  readonly disabled: boolean;
  readonly storageKey?: string;
  readonly defaultSizes: readonly (number | string)[];
  readonly panelConstraints: readonly (LyraMultiSplitPanelConstraint | null)[];
  readonly dividerLabel?: (index: number, panelCount: number) => string;
  sizes: readonly number[];
  collapsedPanels: readonly string[];
}

export interface MultiSplitSizingHooks {
  readonly connectionSerial: () => number;
  readonly baseEl: () => HTMLElement | undefined;
  readonly getContainerSize: () => number;
  readonly persist: () => void;
  readonly panelCount: () => number;
  readonly ownedPanels: () => readonly HTMLElement[];
  readonly currentLightPanels: () => HTMLElement[];
  readonly samePanelSequence: (next: readonly HTMLElement[]) => boolean;
  readonly effectiveOrientation: () => LyraOrientation;
  readonly effectiveDirection: () => 'ltr' | 'rtl';
  readonly effectiveLocale: () => string;
  readonly localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string;
  readonly collapsingIndex: () => number;
  readonly collapseActive: () => boolean;
  readonly collapsedPanelsAssigned: () => boolean;
  readonly endDragGestures: () => void;
  readonly decorateOwnedPanels: () => void;
  readonly emitResizeRequest: (sizes: number[]) => CustomEvent<{ readonly sizes: readonly number[] }>;
  readonly emitResize: (sizes: number[]) => void;
  readonly emitResizeChange: (sizes: number[]) => void;
  readonly emitPanelCollapseChange: (detail: LyraMultiSplitPanelCollapseChangeDetail) => void;
  readonly emitConstraintIssue: (issue: LyraMultiSplitConstraintIssueDetail) => void;
}

/**
 * Owns panel size initialization, storage persistence, per-panel fold redistribution, constraint
 * validation, divider pair resolution, and vetoed resize commits for `<lr-multi-split>`.
 */
export class MultiSplitSizingEngine {
  initializedSizes = false;
  sizesReconciledForMembership = false;
  appliedCollapsed: readonly string[] = [];
  readonly expandedSizes = new Map<string, number>();
  renderConstraintBounds: Array<{ min: number; max: number }> = [];
  #constraintIssueKey = '';
  #constraintConfigVersion = 0;

  constructor(
    private readonly host: MultiSplitSizingElement,
    private readonly hooks: MultiSplitSizingHooks,
  ) {}

  get #storageFullKey(): string | undefined {
    return this.host.storageKey
      ? `lr-multi-split:${this.host.storageKey}:panels`
      : undefined;
  }

  /** Invalid `min` values would corrupt every panel bound and persisted-size check. */
  get safeMin(): number {
    return finiteRange(this.host.min, 10, 0);
  }

  /** Reduce an infeasible shared minimum proportionally. */
  normalizedDefaultMin(): number {
    const count = this.hooks.panelCount();
    if (count <= 0) return 0;
    const requested = this.safeMin;
    // Reserve one keyboard step so an equal layout stays resizable.
    const available = Math.max(0, 100 - KEYBOARD_STEP);
    return Math.min(requested, available / count);
  }

  /** Read the live resize-axis extent in pixels on each call. */
  readContainerSize(): number {
    const base = this.hooks.baseEl();
    if (!base) return 0;
    return this.hooks.effectiveOrientation() === 'vertical'
      ? base.clientHeight
      : base.clientWidth;
  }

  /** Before first render the host stands in for the base, which fills it. */
  sizingContainerSize(): number {
    const live = this.hooks.getContainerSize();
    if (live > 0 || this.hooks.baseEl() || !this.host.isConnected) return live;
    return layoutAxisExtent(
      this.host,
      this.hooks.effectiveOrientation() === 'vertical' ? 'height' : 'width',
    ).size;
  }

  resolveConstraintBounds(
    containerSize: number,
    collapsed: ReadonlySet<number> = this.collapsedIndexes(),
  ): ConstraintResolution {
    return resolveMultiSplitConstraintBounds(
      this.hooks.panelCount(),
      this.host.panelConstraints,
      this.safeMin,
      this.normalizedDefaultMin(),
      containerSize,
      collapsed,
    );
  }

  /** Indexes of the panels whose fold is baked into the live `sizes`. */
  collapsedIndexes(): ReadonlySet<number> {
    if (this.appliedCollapsed.length === 0) return NO_COLLAPSED_PANELS;
    return collapsedPanelIndexes(
      this.hooks.ownedPanels().map((panel) => panel.getAttribute('panel-id') ?? ''),
      this.appliedCollapsed,
    );
  }

  #panelIdOf(panel: string | HTMLElement): string | null {
    if (typeof panel === 'string') return panel;
    return this.hooks.ownedPanels().includes(panel) ? panel.getAttribute('panel-id') : null;
  }

  togglePanel(panel: string | HTMLElement): boolean {
    const panelId = this.#panelIdOf(panel);
    if (panelId === null) return false;
    this.syncCollapsedLayout();
    return this.setPanelCollapsed(panelId, !this.appliedCollapsed.includes(panelId));
  }

  setPanelCollapsed(panel: string | HTMLElement, collapsed: boolean): boolean {
    const panelId = this.#panelIdOf(panel);
    const ids = panelIdsFor(this.hooks.ownedPanels());
    if (panelId === null || !ids || ids.length < 2 || !ids.includes(panelId)) return false;
    const requested = this.host.collapsedPanels.filter((id) => typeof id === 'string');
    const next = collapsed
      ? [...requested.filter((id) => id !== panelId), panelId]
      : requested.filter((id) => id !== panelId);
    if (!this.initializedSizes) {
      if (requested.includes(panelId) === collapsed) return false;
      this.host.collapsedPanels = next;
      return true;
    }
    this.syncCollapsedLayout();
    if (this.appliedCollapsed.includes(panelId) === collapsed) return false;
    if (collapsed && !targetCollapsedPanelIds(ids, next).includes(panelId)) return false;
    this.host.collapsedPanels = next;
    this.syncCollapsedLayout();
    this.hooks.persist();
    this.hooks.decorateOwnedPanels();
    this.hooks.emitPanelCollapseChange({
      panelId,
      collapsed,
      collapsedPanels: [...this.appliedCollapsed],
      sizes: [...this.host.sizes],
    });
    return true;
  }

  /**
   * Redistribute folded shares, restore remembered ones on expansion and drop departed panels. Skip
   * identity reads when no folds are requested or applied.
   */
  syncCollapsedLayout(): void {
    if (this.host.collapsedPanels.length === 0 && this.appliedCollapsed.length === 0) return;
    const ids = panelIdsFor(this.hooks.ownedPanels());
    if (!ids) {
      // Without panel identities, zero shares can no longer be attributed safely.
      if (this.appliedCollapsed.length > 0) {
        this.appliedCollapsed = [];
        this.expandedSizes.clear();
        this.hooks.endDragGestures();
        this.host.sizes = [];
        this.ensureSizes();
      }
      return;
    }
    const present = new Set(ids);
    const applied = this.appliedCollapsed.filter((id) => present.has(id));
    for (const id of [...this.expandedSizes.keys()]) {
      if (!present.has(id)) this.expandedSizes.delete(id);
    }
    const target = targetCollapsedPanelIds(ids, this.host.collapsedPanels);
    const unchanged =
      applied.length === target.length && applied.every((id, index) => id === target[index]);
    if (unchanged && this.validLiveSizes(this.host.sizes, collapsedPanelIndexes(ids, applied))) {
      this.appliedCollapsed = applied;
      return;
    }
    this.hooks.endDragGestures();
    this.host.sizes = this.#foldSizes(ids, applied, target);
    this.appliedCollapsed = target;
  }

  /** Moves shares between panels for a change of the collapsed set from `from` to `to`. */
  #foldSizes(
    ids: readonly string[],
    from: readonly string[],
    to: readonly string[],
  ): number[] {
    const next = ids.map((_, index) => this.host.sizes[index] ?? 0);
    const closed = new Set(collapsedPanelIndexes(ids, from));
    const toIndexes = collapsedPanelIndexes(ids, to);
    const bounds = this.resolveConstraintBounds(this.hooks.getContainerSize(), toIndexes).bounds;
    const floor = this.normalizedDefaultMin();
    redistributePanelSizes(ids, next, closed, toIndexes, this.expandedSizes, bounds, floor);
    if (this.validLiveSizes(next, toIndexes)) return next;
    // Fall back to equal open shares when their minimums leave no room to redistribute.
    const openCount = ids.length - toIndexes.size;
    return ids.map((_, index) => (toIndexes.has(index) ? 0 : 100 / openCount));
  }

  /**
   * Nearest open pair across the divider, skipping folded and responsively collapsed panels. Return
   * `null` if either side has none.
   */
  dividerPair(
    index: number,
    collapsed: ReadonlySet<number> = this.collapsedIndexes(),
  ): [number, number] | null {
    if (collapsed.size === 0) return [index, index + 1];
    const count = this.hooks.panelCount();
    const held = this.hooks.collapseActive() ? this.hooks.collapsingIndex() : -1;
    const closed = (panel: number): boolean => collapsed.has(panel) || panel === held;
    let leading = index;
    while (leading >= 0 && closed(leading)) leading--;
    let trailing = index + 1;
    while (trailing < count && closed(trailing)) trailing++;
    return leading >= 0 && trailing < count ? [leading, trailing] : null;
  }

  /** Whether this divider separates the pane that is now a rail or a drawer from its neighbor. */
  isBesideCollapsedPane(index: number): boolean {
    return this.hooks.collapseActive() &&
      index === (this.hooks.collapsingIndex() === 0 ? 0 : this.hooks.panelCount() - 2);
  }

  /** The divider adjacent to a rail or drawer has no resizable pair. */
  isDividerDisabled(index: number, pair?: [number, number] | null): boolean {
    if (this.host.disabled || this.isBesideCollapsedPane(index)) return true;
    return (pair === undefined ? this.dividerPair(index) : pair) === null;
  }

  reconcileSizesByPanelId(
    previousPanels: readonly HTMLElement[],
    nextPanels: readonly HTMLElement[],
  ): number[] | null {
    if (previousPanels.length !== this.host.sizes.length || nextPanels.length === 0) return null;
    const previousIds = panelIdsFor(previousPanels);
    const nextIds = panelIdsFor(nextPanels);
    if (!previousIds || !nextIds) return null;
    return reconcileIdentitySizes(previousIds, this.host.sizes, nextIds);
  }

  validInitialSizes(
    value: readonly number[],
    collapsed: ReadonlySet<number> = this.collapsedIndexes(),
  ): boolean {
    return this.#validPanelSizes(value, collapsed, this.safeMin);
  }

  validLiveSizes(
    value: readonly number[],
    collapsed: ReadonlySet<number> = this.collapsedIndexes(),
  ): boolean {
    return this.#validPanelSizes(value, collapsed, this.normalizedDefaultMin());
  }

  #validPanelSizes(
    value: readonly number[],
    collapsed: ReadonlySet<number>,
    floor: number,
  ): boolean {
    if (!Array.isArray(value) || value.length !== this.hooks.panelCount()) return false;
    const resolution =
      this.host.panelConstraints.length > 0
        ? this.resolveConstraintBounds(this.sizingContainerSize(), collapsed)
        : undefined;
    const bounds = resolution?.usePanelConstraints ? resolution.bounds : undefined;
    return (
      value.every((size, index) =>
        collapsed.has(index)
          ? size === 0
          : Number.isFinite(size) && size >= Math.min(floor, bounds?.[index]?.min ?? floor),
      ) && Math.abs(value.reduce((sum, size) => sum + size, 0) - 100) < 0.01
    );
  }

  acceptFoldedSizes(previous: unknown): boolean {
    const ids = panelIdsFor(this.hooks.ownedPanels());
    const target = targetCollapsedPanelIds(ids, this.host.collapsedPanels);
    if (
      !ids ||
      target.length === 0 ||
      !this.validLiveSizes(this.host.sizes, collapsedPanelIndexes(ids, target))
    ) {
      return false;
    }
    ids.forEach((panelId, index) => {
      if (!target.includes(panelId) || this.appliedCollapsed.includes(panelId)) return;
      const share = Array.isArray(previous) ? (previous as readonly unknown[])[index] : undefined;
      if (typeof share === 'number' && share > 0) this.expandedSizes.set(panelId, share);
    });
    this.appliedCollapsed = target;
    return true;
  }

  willUpdateSizes(changed: PropertyValues): void {
    if (!this.initializedSizes) {
      this.#initializeSizes();
      this.initializedSizes = true;
    } else if (changed.has('sizes')) {
      const previous = changed.get('sizes');
      if (this.sizesReconciledForMembership) {
        this.sizesReconciledForMembership = false;
      } else if (!this.validLiveSizes(this.host.sizes) && !this.acceptFoldedSizes(previous)) {
        if (Array.isArray(previous) && this.validLiveSizes(previous)) {
          this.host.sizes = [...previous];
        } else {
          this.host.sizes = [];
          this.ensureSizes();
        }
      }
    } else if (this.host.sizes.length === 0) {
      this.ensureSizes();
    }
    this.syncCollapsedLayout();
  }

  prepareRenderBounds(): void {
    const containerSize = hasPixelConstraint(this.host.panelConstraints)
      ? this.sizingContainerSize()
      : this.hooks.getContainerSize();
    this.renderConstraintBounds = this.resolveConstraintBounds(containerSize).bounds;
  }

  #initializeSizes(): void {
    // A valid explicit binding takes precedence over storage. See `storageKey`.
    if (this.validInitialSizes(this.host.sizes)) return;
    // An explicit binding can already include the requested folds.
    const panelIds = panelIdsFor(this.hooks.ownedPanels());
    const target = targetCollapsedPanelIds(panelIds, this.host.collapsedPanels);
    if (
      panelIds &&
      target.length > 0 &&
      this.validInitialSizes(this.host.sizes, collapsedPanelIndexes(panelIds, target))
    ) {
      this.appliedCollapsed = target;
      return;
    }
    if (this.#loadPersisted()) return;
    const resolved = resolveDefaultPanelSizes(
      this.host,
      this.host.defaultSizes,
      () => this.sizingContainerSize(),
      (sizes) => this.validInitialSizes(sizes),
    );
    if (resolved) {
      this.host.sizes = resolved;
      return;
    }
    this.host.sizes = [];
    this.ensureSizes();
  }

  #loadPersisted(): boolean {
    const loaded = loadPersistedPanelLayout(
      this.host,
      this.#storageFullKey,
      panelIdsFor(this.hooks.ownedPanels()),
      (sizes, collapsed) => this.validInitialSizes(sizes, collapsed),
    );
    if (!loaded) return false;
    this.host.sizes = loaded.sizes;
    this.appliedCollapsed = loaded.collapsed;
    for (const panelId of loaded.collapsed) {
      const expandedSize = loaded.expandedSizes.get(panelId);
      if (expandedSize !== undefined) this.expandedSizes.set(panelId, expandedSize);
    }
    if (loaded.collapsed.length > 0 && !this.hooks.collapsedPanelsAssigned()) {
      this.host.collapsedPanels = loaded.collapsed;
    }
    return true;
  }

  persist(): void {
    const panelIds = panelIdsFor(this.hooks.ownedPanels());
    if (!panelIds || panelIds.length !== this.host.sizes.length) return;
    const layout = persistedPanelLayout(
      panelIds,
      this.host.sizes,
      this.appliedCollapsed,
      this.expandedSizes,
    );
    writePersistedState(this.#storageFullKey, layout, this.host);
  }

  ensureSizes(): void {
    const count = this.hooks.panelCount();
    if (count === this.host.sizes.length) return;
    this.host.sizes = rebalancePanelSizes(this.host.sizes, count);
  }

  clampPair(
    sizes: readonly number[],
    i: number,
    j: number,
    delta: number,
    containerSize = 0,
  ): number[] {
    return clampMultiSplitPair(
      sizes,
      this.resolveConstraintBounds(containerSize).bounds,
      i,
      j,
      delta,
    );
  }

  #sameView(connection: number, storageKey?: string): boolean {
    if (this.host.storageKey !== storageKey) {
      this.hooks.endDragGestures();
      return false;
    }
    return this.host.isConnected && this.hooks.connectionSerial() === connection;
  }

  requestResize(next: number[], commit: boolean, index: number): boolean {
    const before = this.host.sizes;
    if (samePanelSizes(next, before)) return false;
    const connection = this.hooks.connectionSerial();
    const storageKey = this.host.storageKey;
    const constraints = this.host.panelConstraints;
    const minimum = this.host.min;
    const collapsed = this.host.collapsedPanels;
    const containerSize = this.hooks.getContainerSize();
    const orientation = this.host.orientation;
    const axis = this.hooks.effectiveOrientation();
    const direction = this.hooks.effectiveDirection();
    const request = this.hooks.emitResizeRequest([...next]);
    if (
      !this.#sameView(connection, storageKey) ||
      request.defaultPrevented ||
      this.host.sizes !== before ||
      this.host.panelConstraints !== constraints ||
      this.host.min !== minimum ||
      this.host.collapsedPanels !== collapsed ||
      this.isDividerDisabled(index) ||
      this.hooks.getContainerSize() !== containerSize ||
      !this.hooks.samePanelSequence(this.hooks.currentLightPanels()) ||
      this.hooks.panelCount() !== next.length ||
      this.host.orientation !== orientation ||
      this.hooks.effectiveOrientation() !== axis ||
      this.hooks.effectiveDirection() !== direction
    ) {
      return false;
    }
    this.host.sizes = next;
    const accepted = this.host.sizes;
    this.hooks.emitResize([...accepted]);
    if (!this.#sameView(connection, storageKey) || !samePanelSizes(accepted, this.host.sizes)) return false;
    if (commit) this.settle();
    return true;
  }

  settle(): void {
    this.hooks.persist();
    this.hooks.emitResizeChange([...this.host.sizes]);
  }

  applyDelta(index: number, delta: number): void {
    const pair = this.dividerPair(index)!;
    const next = this.clampPair(
      this.host.sizes,
      pair[0],
      pair[1],
      delta,
      this.hooks.getContainerSize(),
    );
    this.requestResize(next, true, index);
  }

  dividerName(
    index: number,
    pair: [number, number] | null = this.dividerPair(index),
    formatter: Intl.NumberFormat = getPlainNumberFormat(this.hooks.effectiveLocale()),
  ): string {
    let label: unknown;
    try {
      label = this.host.dividerLabel?.(index, this.hooks.panelCount());
    } catch {
      // A throwing callback falls back to the localized default below.
    }
    if (typeof label === 'string' && label.trim()) return label;
    // Beside a folded panel the divider resizes the nearest open panels, so it names those.
    const [leading, trailing] = pair ?? [index, index + 1];
    return this.hooks.localize('resizeDivider', undefined, {
      a: formatter.format(leading + 1),
      b: formatter.format(trailing + 1),
    });
  }

  dividerValueRange(
    index: number,
    bounds: ConstraintResolution['bounds'] = this.resolveConstraintBounds(
      this.hooks.getContainerSize(),
    ).bounds,
    pair: [number, number] | null = this.dividerPair(index),
  ): { min: number; max: number } {
    return computeDividerValueRange(this.host.sizes, bounds, index, pair);
  }

  reportConstraintIssues(changed: PropertyValues): ConstraintResolution {
    if (changed.has('panelConstraints') || changed.has('min')) {
      this.#constraintConfigVersion += 1;
    }
    const resolution = this.resolveConstraintBounds(this.hooks.getContainerSize());
    const issue = resolution.issue;
    const issueKey = issue
      ? `${issue.reason}:${issue.panelCount}:${this.#constraintConfigVersion}`
      : '';
    if (issueKey !== this.#constraintIssueKey) {
      this.#constraintIssueKey = issueKey;
      if (issue) this.hooks.emitConstraintIssue(issue);
    }
    return resolution;
  }
}
