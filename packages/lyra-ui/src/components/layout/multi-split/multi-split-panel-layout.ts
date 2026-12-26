// Identity-based panel layouts use the same ordering for live membership changes and storage.
import { resolveCssLength } from '../../../internal/css-length.js';
import { readPersistedState } from '../../../internal/persisted-state.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';

/** Which pane (if any) participates in responsive collapse (see `collapse`). */
export type LyraMultiSplitCollapseMode = 'start' | 'end' | 'none';

/** The collapsing pane's current responsive state — `'wide'` is the normal
 *  drag-resizable percent layout (identical to `collapse="none"`); `'rail'`
 *  clamps it to `railWidth`; `'floating'` lifts it out of the flex flow as an
 *  overlay above the other pane. */
export type LyraMultiSplitCollapseState = 'wide' | 'rail' | 'floating';

/** What can be *assigned* to `collapseState` -- `'auto'` is a write-only
 *  sentinel; see the `collapseState` accessor doc. */
export type LyraMultiSplitCollapseStateInput = LyraMultiSplitCollapseState | 'auto';

export interface LyraMultiSplitCollapseChangeDetail {
  readonly state: LyraMultiSplitCollapseState;
}

export interface LyraMultiSplitPanelCollapseChangeDetail {
  /** The `panel-id` of the panel that was folded or unfolded. */
  readonly panelId: string;
  /** Whether that panel is now collapsed to its rail. */
  readonly collapsed: boolean;
  /** Every currently collapsed panel's `panel-id`, in DOM order. */
  readonly collapsedPanels: readonly string[];
  /** The settled `sizes` after the freed or reclaimed share was redistributed. */
  readonly sizes: readonly number[];
}

export interface LyraMultiSplitToggleDetail {
  /** Whether the floating drawer is (or, on a cancelable proposal, would be) open. */
  readonly expanded: boolean;
}

export interface LyraMultiSplitResizeDetail {
  readonly sizes: readonly number[];
}

export interface LyraMultiSplitOrientationChangeDetail {
  readonly orientation: LyraOrientation;
}

interface PersistedPanelSize {
  readonly panelId: string;
  /** The live share: `0` for a collapsed panel (version 2 only). */
  readonly size: number;
  /** Version 2 only: the panel is folded to its rail. */
  readonly collapsed?: boolean;
  /** Version 2 only: the share a collapsed panel returns to when expanded. */
  readonly expandedSize?: number;
}

/** Version 1 is written whenever no panel is collapsed, so a layout without folded panels stays
 *  readable by every release; version 2 adds the per-panel collapsed fields. Both are read. */
interface PersistedPanelLayout {
  readonly version: 1 | 2;
  readonly panels: readonly PersistedPanelSize[];
}

function isPersistedPanelLayout(value: unknown): value is PersistedPanelLayout {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<PersistedPanelLayout>;
  if ((candidate.version !== 1 && candidate.version !== 2) || !Array.isArray(candidate.panels)) return false;
  const version = candidate.version;
  return candidate.panels.every((panel) => {
    if (typeof panel !== 'object' || panel === null) return false;
    const record = panel as Partial<PersistedPanelSize>;
    if (
      version === 2 &&
      ((record.collapsed !== undefined && typeof record.collapsed !== 'boolean') ||
        (record.expandedSize !== undefined &&
          !(typeof record.expandedSize === 'number' && Number.isFinite(record.expandedSize) && record.expandedSize > 0)))
    ) {
      return false;
    }
    return (
      typeof record.panelId === 'string' &&
      record.panelId !== '' &&
      record.panelId.trim() === record.panelId &&
      typeof record.size === 'number' &&
      Number.isFinite(record.size) &&
      record.size >= 0
    );
  });
}

export function persistedPanelLayout(
  panelIds: readonly string[],
  sizes: readonly number[],
  appliedCollapsed: readonly string[],
  expandedSizes: ReadonlyMap<string, number>,
): PersistedPanelLayout {
  const collapsed = new Set(appliedCollapsed);
  return {
    version: collapsed.size > 0 ? 2 : 1,
    panels: panelIds.map((panelId, index) => {
      const size = sizes[index]!;
      if (!collapsed.has(panelId)) return { panelId, size };
      const expandedSize = expandedSizes.get(panelId);
      return expandedSize === undefined
        ? { panelId, size, collapsed: true }
        : { panelId, size, collapsed: true, expandedSize };
    }),
  };
}

export const NO_COLLAPSED_PANELS: ReadonlySet<number> = new Set();

export function collapsedPanelIndexes(ids: readonly string[], collapsed: readonly string[]): ReadonlySet<number> {
  if (collapsed.length === 0) return NO_COLLAPSED_PANELS;
  const names = new Set(collapsed);
  const indexes = new Set<number>();
  ids.forEach((id, index) => {
    if (names.has(id)) indexes.add(index);
  });
  return indexes;
}

/** Reads the domain identities for a complete panel sequence. A single missing, blank,
 *  whitespace-unstable, or duplicate value invalidates the whole identity model so persistence
 *  can never silently fall back to positional ownership. Retained identities are never rewritten. */
export function panelIdsFor(panels: readonly HTMLElement[]): string[] | null {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const panel of panels) {
    const panelId = panel.getAttribute('panel-id') ?? '';
    if (!panelId || panelId.trim() !== panelId || seen.has(panelId)) return null;
    seen.add(panelId);
    ids.push(panelId);
  }
  return ids;
}

/** Maps the live percentages from the previous ordered panel sequence onto the next sequence by
 *  `panelId`. Existing panels retain their relative proportions, new identities receive one
 *  equal-share slot, and removed identities release their share proportionally. */
export function reconcileIdentitySizes(
  previousIds: readonly string[],
  previousValues: readonly number[],
  nextIds: readonly string[]
): number[] | null {
  if (previousIds.length !== previousValues.length || nextIds.length === 0)
    return null;
  const previousSizes = new Map<string, number>();
  previousIds.forEach((panelId, index) => {
    previousSizes.set(panelId, previousValues[index]!);
  });
  const retainedTotal = nextIds.reduce(
    (total, panelId) => total + (previousSizes.get(panelId) ?? 0),
    0
  );
  const missingCount = nextIds.filter(
    (panelId) => !previousSizes.has(panelId)
  ).length;
  if (!(retainedTotal > 0)) {
    const equal = 100 / nextIds.length;
    return nextIds.map(() => equal);
  }

  const newShare = 100 / nextIds.length;
  const retainedTarget = 100 - newShare * missingCount;
  const retainedScale = retainedTarget / retainedTotal;
  return nextIds.map((panelId) => {
    const previous = previousSizes.get(panelId);
    return previous === undefined ? newShare : previous * retainedScale;
  });
}

type PanelBounds = ReadonlyArray<{ min: number; max: number }>;

/** Update the working shares and remembered sizes for a change of folded panels.
 *  Close newly folded panels first so their shares are available to panels reopening. */
export function redistributePanelSizes(
  ids: readonly string[],
  next: number[],
  closed: Set<number>,
  toIndexes: ReadonlySet<number>,
  expandedSizes: Map<string, number>,
  bounds: PanelBounds,
  floor: number,
): void {
  const openIndexes = (): number[] => ids.map((_, index) => index).filter((index) => !closed.has(index));
  for (const index of toIndexes) {
    if (closed.has(index)) continue;
    const freed = next[index]!;
    expandedSizes.set(ids[index]!, freed);
    next[index] = 0;
    closed.add(index);
    distributeShare(next, freed, openIndexes(), bounds);
  }
  for (const index of [...closed]) {
    if (toIndexes.has(index)) continue;
    closed.delete(index);
    const id = ids[index]!;
    const bound = bounds[index] ?? { min: floor, max: Infinity };
    const remembered = expandedSizes.get(id) ?? 100 / ids.length;
    expandedSizes.delete(id);
    // Each panel's resolved minimum: the shared floor, or a panel's own lower constraint.
    const wanted = Math.min(Math.max(remembered, bound.min), bound.max);
    const donors = openIndexes().filter((open) => open !== index);
    const slack = donors.map((donor) =>
      Math.max(0, next[donor]! - (bounds[donor]?.min ?? floor))
    );
    const slackTotal = slack.reduce((total, value) => total + value, 0);
    const taken = Math.min(wanted, slackTotal);
    donors.forEach((donor, position) => {
      next[donor] = next[donor]! - (slackTotal > 0 ? (taken * slack[position]!) / slackTotal : 0);
    });
    next[index] = next[index]! + taken;
  }
}

/** Water-fills `amount` into `indexes` in proportion to their current share, never past a
 *  panel's maximum; whatever every capped panel refuses is spread proportionally anyway so the
 *  layout still sums to 100 (the rendered clamp then honors the maximum). */
function distributeShare(
  sizes: number[],
  amount: number,
  indexes: readonly number[],
  bounds: PanelBounds
): void {
  const epsilon = 1e-9;
  let remaining = amount;
  let pool = indexes.filter((index) => sizes[index]! < (bounds[index]?.max ?? Infinity) - epsilon);
  while (remaining > epsilon && pool.length > 0) {
    const weightTotal = pool.reduce((total, index) => total + sizes[index]!, 0);
    const capped = new Set<number>();
    let given = 0;
    for (const index of pool) {
      const share = weightTotal > 0 ? (remaining * sizes[index]!) / weightTotal : remaining / pool.length;
      const room = (bounds[index]?.max ?? Infinity) - sizes[index]!;
      const portion = Math.min(share, room);
      sizes[index] = sizes[index]! + portion;
      given += portion;
      if (portion >= room - epsilon) capped.add(index);
    }
    remaining -= given;
    pool = pool.filter((index) => !capped.has(index));
  }
  if (remaining <= epsilon || indexes.length === 0) return;
  const total = indexes.reduce((sum, index) => sum + sizes[index]!, 0);
  for (const index of indexes) {
    sizes[index] = sizes[index]! + (total > 0 ? (remaining * sizes[index]!) / total : remaining / indexes.length);
  }
}

/** Known folded ids in DOM order. Leaves the last panel open if all are requested. */
export function targetCollapsedPanelIds(
  ids: readonly string[] | null,
  requested: readonly string[],
): string[] {
  if (requested.length === 0 || !ids || ids.length < 2) return [];
  const names = new Set(requested);
  const target = ids.filter((id) => names.has(id));
  if (target.length === ids.length) target.pop();
  return target;
}

/** Resolves `defaultSizes` (pure percentages or CSS lengths) against the container extent. */
export function resolveDefaultPanelSizes(
  host: HTMLElement,
  defaultSizes: readonly (number | string)[],
  getContainerSize: () => number,
  isValid: (sizes: readonly number[]) => boolean,
): number[] | null {
  if (defaultSizes.length === 0) return null;
  const hasLengthString = defaultSizes.some((entry) => typeof entry === 'string');
  if (!hasLengthString) {
    const numbers = defaultSizes as number[];
    return isValid(numbers) ? [...numbers] : null;
  }
  const containerSize = getContainerSize();
  if (!(containerSize > 0)) return null;
  const resolvedPx: number[] = [];
  for (const entry of defaultSizes) {
    if (typeof entry === 'number') {
      if (!Number.isFinite(entry)) return null;
      resolvedPx.push((entry / 100) * containerSize);
      continue;
    }
    if (typeof entry !== 'string') return null;
    const px = resolveCssLength(entry, {
      host,
      percentBase: containerSize,
      viewportBasis: host.ownerDocument.defaultView ?? undefined,
    });
    if (px == null || !(px >= 0)) return null;
    resolvedPx.push(px);
  }
  const sum = resolvedPx.reduce((total, size) => total + size, 0);
  if (!(sum > 0)) return null;
  const normalized = resolvedPx.map((size) => (size / sum) * 100);
  return isValid(normalized) ? normalized : null;
}

export interface LoadedPersistedPanelLayout {
  readonly sizes: number[];
  readonly collapsed: string[];
  readonly expandedSizes: ReadonlyMap<string, number | undefined>;
}

/** Reads and reconciles persisted panel shares & folded states against current panel identities. */
export function loadPersistedPanelLayout(
  host: HTMLElement,
  storageFullKey: string | undefined,
  panelIds: readonly string[] | null,
  isValid: (sizes: readonly number[], collapsed: ReadonlySet<number>) => boolean,
): LoadedPersistedPanelLayout | null {
  if (!panelIds) return null;
  const parsed = readPersistedState(storageFullKey, isPersistedPanelLayout, host);
  if (!parsed || parsed.panels.length === 0) return null;
  const persistedIds: string[] = [];
  const persistedSizes: number[] = [];
  const persistedCollapsed = new Map<string, number | undefined>();
  const seen = new Set<string>();
  for (const panel of parsed.panels) {
    if (seen.has(panel.panelId)) return null;
    seen.add(panel.panelId);
    persistedIds.push(panel.panelId);
    persistedSizes.push(panel.size);
    if (parsed.version === 2 && panel.collapsed === true) {
      persistedCollapsed.set(panel.panelId, panel.expandedSize);
    }
  }
  if (Math.abs(persistedSizes.reduce((sum, size) => sum + size, 0) - 100) >= 0.01) return null;
  const normalized = reconcileIdentitySizes(persistedIds, persistedSizes, panelIds);
  if (!normalized) return null;
  const restoredCollapsed = panelIds.filter((panelId) => persistedCollapsed.has(panelId));
  if (!isValid(normalized, collapsedPanelIndexes(panelIds, restoredCollapsed))) return null;
  return { sizes: normalized, collapsed: restoredCollapsed, expandedSizes: persistedCollapsed };
}

/** Rebalances `sizes` proportionally when `panelCount` grows or shrinks. */
export function rebalancePanelSizes(
  sizes: readonly number[],
  panelCount: number,
): number[] {
  if (panelCount <= 0) return [];
  if (sizes.length === 0) {
    const equal = 100 / panelCount;
    return Array.from({ length: panelCount }, () => equal);
  }
  const diff = panelCount - sizes.length;
  if (diff > 0) {
    const newShare = 100 / panelCount;
    const scale = (100 - newShare * diff) / 100;
    return [
      ...sizes.map((s) => s * scale),
      ...Array.from({ length: diff }, () => newShare),
    ];
  }
  const kept = sizes.slice(0, panelCount);
  const removedTotal = sizes.slice(panelCount).reduce((sum, s) => sum + s, 0);
  const keptTotal = kept.reduce((sum, s) => sum + s, 0) || 1;
  return kept.map((s) => s + (s / keptTotal) * removedTotal);
}
