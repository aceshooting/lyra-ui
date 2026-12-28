import type {
  LyraOrgChartOrientation,
  OrgChartEntry,
  OrgChartModel,
} from './org-chart-model.js';

/** Fixed logical geometry parameters for the tidy org-chart layout engine. */
export interface OrgChartLayoutMetrics {
  readonly cardWidth: number;
  readonly cardHeight: number;
  readonly siblingGap: number;
  readonly levelGap: number;
  readonly assistantGap: number;
  readonly forestGap: number;
  readonly padding: number;
}

export const DEFAULT_LAYOUT_METRICS: OrgChartLayoutMetrics = Object.freeze({
  cardWidth: 224,
  cardHeight: 112,
  siblingGap: 24,
  levelGap: 48,
  assistantGap: 28,
  forestGap: 40,
  padding: 32,
});

/** Placed card geometry in logical layout coordinates (inline-start x, block-start y). */
export interface OrgChartPositionedNode {
  readonly entry: OrgChartEntry;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Orthogonal SVG connector joining two placed nodes. */
interface OrgChartConnector {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly kind: 'hierarchy' | 'assistant' | 'dotted';
  readonly path: string;
  readonly label?: string;
  /** Midpoint of the path's crossing segment, where the label is centered. */
  readonly labelAt?: { readonly x: number; readonly y: number };
}

/** Complete positioned scene for a given org-chart model, collapsed set, and orientation. */
export interface OrgChartLayout {
  readonly nodes: readonly OrgChartPositionedNode[];
  readonly byId: ReadonlyMap<string, OrgChartPositionedNode>;
  readonly connectors: readonly OrgChartConnector[];
  readonly width: number;
  readonly height: number;
}

interface DepthSlice {
  dStart: number;
  dEnd: number;
  minB: number;
  maxB: number;
}

interface LocalPlacement {
  readonly entry: OrgChartEntry;
  b: number;
  d: number;
}

interface SubtreeBox {
  rootB: number;
  minB: number;
  maxB: number;
  maxD: number;
  placements: LocalPlacement[];
  slices: DepthSlice[];
}

const EMPTY_ORG_CHART_LAYOUT: OrgChartLayout = Object.freeze({
  nodes: Object.freeze([]),
  byId: new Map<string, OrgChartPositionedNode>(),
  connectors: Object.freeze([]),
  width: 0,
  height: 0,
});

function mergeSlices(slices: readonly DepthSlice[]): DepthSlice[] {
  const byBand = new Map<string, DepthSlice>();
  for (const slice of slices) {
    const key = `${Math.round(slice.dStart)}:${Math.round(slice.dEnd)}`;
    const existing = byBand.get(key);
    if (!existing) {
      byBand.set(key, {
        dStart: slice.dStart,
        dEnd: slice.dEnd,
        minB: slice.minB,
        maxB: slice.maxB,
      });
    } else {
      existing.minB = Math.min(existing.minB, slice.minB);
      existing.maxB = Math.max(existing.maxB, slice.maxB);
    }
  }
  return [...byBand.values()];
}

function requiredSeparationShift(
  leftSlices: readonly DepthSlice[],
  rightSlices: readonly DepthSlice[],
  gap: number,
): number {
  let shift = 0;
  for (const left of leftSlices) {
    for (const right of rightSlices) {
      if (left.dStart < right.dEnd && right.dStart < left.dEnd) {
        shift = Math.max(shift, left.maxB + gap - right.minB);
      }
    }
  }
  return shift;
}

function shiftBox(box: SubtreeBox, deltaB: number, deltaD: number): void {
  box.rootB += deltaB;
  box.minB += deltaB;
  box.maxB += deltaB;
  box.maxD += deltaD;
  for (const placement of box.placements) {
    placement.b += deltaB;
    placement.d += deltaD;
  }
  for (const slice of box.slices) {
    slice.minB += deltaB;
    slice.maxB += deltaB;
    slice.dStart += deltaD;
    slice.dEnd += deltaD;
  }
}

function normalizeBox(box: SubtreeBox): SubtreeBox {
  let minB = Number.POSITIVE_INFINITY;
  let maxB = Number.NEGATIVE_INFINITY;
  let maxD = 0;
  for (const slice of box.slices) {
    minB = Math.min(minB, slice.minB);
    maxB = Math.max(maxB, slice.maxB);
    maxD = Math.max(maxD, slice.dEnd);
  }
  box.minB = minB;
  box.maxB = maxB;
  box.maxD = maxD;
  box.slices = mergeSlices(box.slices);
  return box;
}

function fmt(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function buildDottedPath(
  from: OrgChartPositionedNode,
  to: OrgChartPositionedNode,
  orientation: LyraOrgChartOrientation,
  levelGap: number,
): { readonly path: string; readonly labelAt: { readonly x: number; readonly y: number } } {
  if (orientation === 'vertical') {
    const sx = from.x + from.width * 0.78;
    const sy = from.y + from.height;
    const tx = to.x + to.width * 0.22;
    const ty = to.y;
    if (ty > sy + 12) {
      const midY = sy + (ty - sy) * 0.5;
      return {
        path: `M ${fmt(sx)} ${fmt(sy)} V ${fmt(midY)} H ${fmt(tx)} V ${fmt(ty)}`,
        labelAt: { x: (sx + tx) / 2, y: midY },
      };
    }
    const stub = Math.max(12, levelGap * 0.35);
    const channelX = from.x <= to.x ? Math.max(from.x + from.width, to.x) + stub : Math.min(from.x, to.x + to.width) - stub;
    return {
        path: `M ${fmt(sx)} ${fmt(sy)} V ${fmt(sy + stub)} H ${fmt(channelX)} V ${fmt(ty - stub)} H ${fmt(tx)} V ${fmt(ty)}`,
        labelAt: { x: channelX, y: (sy + ty) / 2 },
      };
  }

  const sx = from.x + from.width;
  const sy = from.y + from.height * 0.78;
  const tx = to.x;
  const ty = to.y + to.height * 0.22;
  if (tx > sx + 12) {
    const midX = sx + (tx - sx) * 0.5;
    return {
        path: `M ${fmt(sx)} ${fmt(sy)} H ${fmt(midX)} V ${fmt(ty)} H ${fmt(tx)}`,
        labelAt: { x: midX, y: (sy + ty) / 2 },
      };
  }
  const stub = Math.max(12, levelGap * 0.35);
  const channelY = from.y <= to.y ? Math.max(from.y + from.height, to.y) + stub : Math.min(from.y, to.y + to.height) - stub;
  return {
        path: `M ${fmt(sx)} ${fmt(sy)} H ${fmt(sx + stub)} V ${fmt(channelY)} H ${fmt(tx - stub)} V ${fmt(ty)} H ${fmt(tx)}`,
        labelAt: { x: (sx + tx) / 2, y: channelY },
      };
}

/**
 * Computes a peer-free tidy contour tree layout for single-root or multi-root org charts in
 * vertical (top-down) or horizontal (inline-start-to-end) orientation, placing assistant nodes
 * on a branch shoulder off their manager's stem and routing orthogonal solid and dotted links.
 */
export function computeOrgChartLayout(
  model: OrgChartModel,
  collapsed: ReadonlySet<string>,
  orientation: LyraOrgChartOrientation,
  metrics: OrgChartLayoutMetrics = DEFAULT_LAYOUT_METRICS,
  /** Measured heights of the cards that are taller than `metrics.cardHeight`. */
  heights?: ReadonlyMap<string, number>,
): OrgChartLayout {
  if (model.roots.length === 0) return EMPTY_ORG_CHART_LAYOUT;

  const isVertical = orientation === 'vertical';
  const heightOf = (entry: OrgChartEntry): number => heights?.get(entry.id) ?? metrics.cardHeight;

  const layoutSubtree = (entry: OrgChartEntry): SubtreeBox => {
    const cardB = isVertical ? metrics.cardWidth : heightOf(entry);
    const cardD = isVertical ? heightOf(entry) : metrics.cardWidth;
    const expanded = !collapsed.has(entry.id);
    const assistants = expanded ? entry.assistants : [];
    const reports = expanded ? entry.reports : [];

    if (assistants.length === 0 && reports.length === 0) {
      return {
        rootB: 0,
        minB: 0,
        maxB: cardB,
        maxD: cardD,
        placements: [{ entry, b: 0, d: 0 }],
        slices: [{ dStart: 0, dEnd: cardD, minB: 0, maxB: cardB }],
      };
    }

    // 1. Lay out regular reports side-by-side using contour separation.
    const reportPlacements: LocalPlacement[] = [];
    let reportSlices: DepthSlice[] = [];
    let firstReportCenterB = 0;
    let lastReportCenterB = 0;

    for (let i = 0; i < reports.length; i += 1) {
      const sub = layoutSubtree(reports[i]!);
      if (i > 0) {
        const shift = requiredSeparationShift(reportSlices, sub.slices, metrics.siblingGap);
        shiftBox(sub, shift, 0);
      }
      lastReportCenterB = sub.rootB + (isVertical ? metrics.cardWidth : heightOf(reports[i]!)) / 2;
      if (i === 0) firstReportCenterB = lastReportCenterB;
      reportPlacements.push(...sub.placements);
      reportSlices = mergeSlices([...reportSlices, ...sub.slices]);
    }

    const rootCenterB = reports.length > 0 ? (firstReportCenterB + lastReportCenterB) / 2 : cardB / 2;
    const rootB = rootCenterB - cardB / 2;

    // 2. Lay out assistants on the inline-end (vertical) / block-end (horizontal) branch shoulder.
    const assistantPlacements: LocalPlacement[] = [];
    const assistantSlices: DepthSlice[] = [];
    let cursorD = cardD + metrics.levelGap * 0.5;

    for (const assistant of assistants) {
      const subA = layoutSubtree(assistant);
      // The whole branch stays beside the stem, also where its reports reach further out than its root.
      const targetB = rootCenterB + metrics.assistantGap - subA.minB;
      shiftBox(subA, targetB, cursorD);
      assistantPlacements.push(...subA.placements);
      assistantSlices.push(...subA.slices);
      cursorD = subA.maxD + metrics.siblingGap;
    }

    const reportsStartD =
      assistants.length > 0
        ? cursorD - metrics.siblingGap + metrics.levelGap * 0.75
        : cardD + metrics.levelGap;

    // 3. Shift regular reports below the assistant shoulder band and combine contours.
    for (const placement of reportPlacements) placement.d += reportsStartD;
    for (const slice of reportSlices) {
      slice.dStart += reportsStartD;
      slice.dEnd += reportsStartD;
    }

    const box = normalizeBox({
      rootB,
      minB: 0,
      maxB: 0,
      maxD: 0,
      placements: [{ entry, b: rootB, d: 0 }, ...assistantPlacements, ...reportPlacements],
      slices: [
        { dStart: 0, dEnd: cardD, minB: rootB, maxB: rootB + cardB },
        ...assistantSlices,
        ...reportSlices,
      ],
    });
    // A card can reach further than all of its reports.
    if (box.minB < 0) shiftBox(box, -box.minB, 0);
    return box;
  };

  // Place multi-root forests side-by-side with `forestGap`.
  const allPlacements: LocalPlacement[] = [];
  let forestCursorB = 0;
  let totalMaxB = 0;
  let totalMaxD = 0;

  for (let i = 0; i < model.roots.length; i += 1) {
    const rootBox = layoutSubtree(model.roots[i]!);
    if (i > 0) shiftBox(rootBox, forestCursorB, 0);
    allPlacements.push(...rootBox.placements);
    if (rootBox.maxB > totalMaxB) totalMaxB = rootBox.maxB;
    if (rootBox.maxD > totalMaxD) totalMaxD = rootBox.maxD;
    forestCursorB = rootBox.maxB + metrics.forestGap;
  }

  const nodes: OrgChartPositionedNode[] = [];
  const byId = new Map<string, OrgChartPositionedNode>();

  for (const placement of allPlacements) {
    const x = (isVertical ? placement.b : placement.d) + metrics.padding;
    const y = (isVertical ? placement.d : placement.b) + metrics.padding;
    const placed: OrgChartPositionedNode = Object.freeze({
      entry: placement.entry,
      x,
      y,
      width: metrics.cardWidth,
      height: heightOf(placement.entry),
    });
    nodes.push(placed);
    byId.set(placement.entry.id, placed);
  }

  const width = (isVertical ? totalMaxB : totalMaxD) + metrics.padding * 2;
  const height = (isVertical ? totalMaxD : totalMaxB) + metrics.padding * 2;

  // Build orthogonal SVG connectors for hierarchy branches, assistant shoulders, and dotted links.
  const connectors: OrgChartConnector[] = [];

  for (const parent of nodes) {
    if (collapsed.has(parent.entry.id)) continue;

    for (const assistant of parent.entry.assistants) {
      const target = byId.get(assistant.id)!;
      const path = isVertical
        ? `M ${fmt(parent.x + parent.width / 2)} ${fmt(parent.y + parent.height)} V ${fmt(target.y + target.height / 2)} H ${fmt(target.x)}`
        : `M ${fmt(parent.x + parent.width)} ${fmt(parent.y + parent.height / 2)} H ${fmt(target.x + target.width / 2)} V ${fmt(target.y)}`;
      connectors.push(
        Object.freeze({
          id: `assistant:${parent.entry.id}->${assistant.id}`,
          from: parent.entry.id,
          to: assistant.id,
          kind: 'assistant',
          path,
        }),
      );
    }

    const visibleReports = parent.entry.reports.map((child) => byId.get(child.id)!);
    if (visibleReports.length > 0) {
      const busCoord = isVertical
        ? Math.min(...visibleReports.map((child) => child.y)) - metrics.levelGap * 0.45
        : Math.min(...visibleReports.map((child) => child.x)) - metrics.levelGap * 0.45;
      for (const child of visibleReports) {
        const path = isVertical
          ? `M ${fmt(parent.x + parent.width / 2)} ${fmt(parent.y + parent.height)} V ${fmt(busCoord)} H ${fmt(child.x + child.width / 2)} V ${fmt(child.y)}`
          : `M ${fmt(parent.x + parent.width)} ${fmt(parent.y + parent.height / 2)} H ${fmt(busCoord)} V ${fmt(child.y + child.height / 2)} H ${fmt(child.x)}`;
        connectors.push(
          Object.freeze({
            id: `hierarchy:${parent.entry.id}->${child.entry.id}`,
            from: parent.entry.id,
            to: child.entry.id,
            kind: 'hierarchy',
            path,
          }),
        );
      }
    }
  }

  for (const edge of model.dottedEdges) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) continue;
    const route = buildDottedPath(from, to, orientation, metrics.levelGap);
    connectors.push(
      Object.freeze({
        id: `dotted:${edge.id}`,
        from: edge.from,
        to: edge.to,
        kind: 'dotted',
        path: route.path,
        ...(edge.label ? { label: edge.label, labelAt: route.labelAt } : {}),
      }),
    );
  }

  return Object.freeze({
    nodes: Object.freeze(nodes),
    byId,
    connectors: Object.freeze(connectors),
    width,
    height,
  });
}
