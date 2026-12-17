// Identity-based panel layouts use the same ordering for live membership changes and storage.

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

export function isPersistedPanelLayout(value: unknown): value is PersistedPanelLayout {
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
