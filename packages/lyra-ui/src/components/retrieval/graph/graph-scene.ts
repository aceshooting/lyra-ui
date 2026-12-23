import { readCanvasRgba } from '../../../internal/canvas-color.js';
import { html, nothing, type TemplateResult } from 'lit';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { getOwnDataDescriptor, MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { hasD3Force, type D3ForceLink, type D3ForceManyBody, type D3Simulation, type D3SimulationLinkDatum, type D3SimulationNodeDatum } from './graph-loader.js';
import { convexHull, type HullPoint } from './graph-hull.js';
import type { layeredLayout } from '../../../internal/layered-layout.js';
import { clampIndex, finiteRange, extent } from '../../../internal/numbers.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import { copyGraphLinkIdentity, graphLinkIdentity, ownGraphText, type LyraGraphCommunity, type LyraGraphEdge, type LyraGraphNode } from './graph-model.js';
import { canonicalIdentityList } from '../retrieval-identity.js';
import type { GraphHost, GraphMessages, LyraGraphNodeLabelsMode, LyraGraphPickKind } from './graph-host.js';
import type { GraphSourceNavigator } from './graph-source-navigator.js';
import type { GraphViewport } from './graph-viewport.js';

export interface SimNode extends Omit<LyraGraphNode, 'x' | 'y'>, D3SimulationNodeDatum {}
export type SimLink = Omit<LyraGraphEdge, 'source' | 'target'> &
  D3SimulationLinkDatum<SimNode> & {
    /** A missing target becomes a non-simulated dead-end stub that follows its source each
     * tick. */
    dangling?: boolean;
  };

type GraphItemIdentity =
  | { kind: 'node'; id: string }
  | { kind: 'link'; id: string }
  | { kind: 'community'; id: string };

const STUB_OFFSET_PX = 14; // matches the length of a typical broken-link stub in comparable UIs
const EDGE_LABEL_OFFSET_PX = 4; // perpendicular offset from the segment midpoint, in world px
const DEFAULT_EDGE_LABEL_FONT_PX = 10; // used when --lr-font-size-2xs carries no resolvable length
const EDGE_LABEL_LENGTH_GATE_RATIO = 0.85; // label hides when its measured width exceeds this * edge length
const EDGE_LABEL_WIDTH_CACHE_MAX = 512; // distinct measured label texts kept before the oldest entry is evicted
const LARGE_FORCE_NODE_THRESHOLD = 1500; // above this node count, bound d3-force ticks per frame and tune Barnes-Hut
const LARGE_FORCE_FRAME_BUDGET_MS = 8; // max main-thread tick budget per animation frame for large force graphs
export const FOCUS_HALO_PADDING = 6; // world px added to the node's own radius for the halo ring
export const HULL_PADDING = 24; // world px; CSS mirrors this via stroke-width: 2 * --lr-size-24px
export const NODE_LABEL_MIN_ZOOM = 0.5; // nodeLabels === 'zoom' declutter (both renderers) -- node labels draw only at/above this scale

/**
 * Tiny deterministic PRNG (mulberry32, public-domain) used only when `seed`
 * is set, so a node's initial x/y is reproducible instead of whatever
 * forceSimulation() would otherwise randomize it to. This is the whole
 * algorithm — not worth a dependency for.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Derives a per-node mulberry32 seed from the component's `seed` and the
 * node's **id** — hashing by id (a simple FNV-1a-style mix), not by the
 * node's index in `nodes`, is what keeps a seeded layout reproducible no
 * matter how a caller orders/reorders the `nodes` array between renders.
 */
function hashNodeSeed(seed: number, id: string): number {
  let h = seed >>> 0;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 2654435761);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

const MIN_RADIUS = 6;
const MAX_RADIUS = 24;

export function sanitizeNodeColor(color: string | undefined): string | undefined {
  return sanitizeCssColor(color);
}

/** Assigns a typed node with no explicit color a slot from the ordered categorical fallback
 *  palette, cycling every 8 entries (`--lr-graph-cat-1`…`--lr-graph-cat-8`). `index` is the
 *  type's position among label-bearing `nodeTypes` entries, not the node's own index in `nodes`. */
export function categoricalPaletteColor(index: number): string {
  return `var(--lr-graph-cat-${(index % 8) + 1})`;
}

const identitySets = new WeakMap<readonly string[], ReadonlySet<string>>();

/** A controlled id list as a Set, built once per list: every drawn item asks for membership. */
export function identitySet(values: readonly string[]): ReadonlySet<string> {
  const ids = canonicalIdentityList(values);
  let set = identitySets.get(ids);
  if (!set) identitySets.set(ids, (set = new Set(ids)));
  return set;
}

interface SceneOptions {
  seed(): number | undefined;
  chargeStrength(): number;
  linkDistance(): number;
  edgeLabelMinZoom(): number;

  nodes(): SimNode[];
  links(): SimLink[];
  setNodes(nodes: SimNode[]): void;
  setLinks(links: SimLink[]): void;
  activeItem(): number;
  announce(text: string): void;
  ensureLayered(): Promise<void>;
  layeredEngine(): typeof layeredLayout | undefined;
  onTick(): void;
}

/** The live simulation and its indexed, paintable graph. Lit owns the reactive array references. */
export class GraphScene {
  constructor(
    private readonly host: GraphHost,
    private readonly viewport: GraphViewport,
    private readonly catalog: Pick<GraphSourceNavigator, 'graphModel'>,
    private readonly messages: GraphMessages,
    private readonly options: SceneOptions,
  ) {}

  get safeSeed(): number | undefined { return this.options.seed(); }
  get safeChargeStrength(): number { return this.options.chargeStrength(); }
  get safeLinkDistance(): number { return this.options.linkDistance(); }
  get safeEdgeLabelMinZoom(): number { return this.options.edgeLabelMinZoom(); }
  get simNodes(): SimNode[] { return this.options.nodes(); }
  get simLinks(): SimLink[] { return this.options.links(); }

  renderDataList(): TemplateResult {
    const { simNodes: nodes, simLinks: links } = this;
    const dataCount =
      nodes.length + links.length + this.visibleCommunities().length;
    const shownCount = Math.min(dataCount, 200);
    const dataItems = Array.from({ length: shownCount }, (_, i) => {
      if (i < nodes.length)
        return this.messages.localize('graphNode', undefined, {
          label: this.nodeTooltipText(nodes[i]!),
        });
      if (i < nodes.length + links.length)
        return this.linkTooltipText(links[i - nodes.length]!);
      return this.graphItemText(
        this.communityIndexBase() + i - nodes.length - links.length
      );
    });
    return html`<ul
        part="data-list"
        class="sr-only"
        aria-label=${this.messages.localize('graphDataList')}
        >${dataItems.map((text) => html`<li>${text}</li>`)}</ul
      >${dataCount > shownCount ? html`<p class="sr-only" role="note">${this.messages.localize('graphDataListLimit', undefined, {
        shown: getNumberFormat(this.messages.locale()).format(shownCount),
        total: getNumberFormat(this.messages.locale()).format(dataCount),
      })}</p>` : nothing}`;
  }

  /** `simNodes` by id: a rebuild replaces node objects, so gestures resolve the live one here. */
  simNodeById = new Map<string, SimNode>();
  danglingLinks: SimLink[] = [];
  /** Preserve last positions even across visibility changes. Prune only nodes absent from the
   * model. */
  lastPositionById = new Map<string, { x: number; y: number }>();
  /** Index-aligned mirror of `lastPositionById` entries for zero-Map-lookup tick updates. */
  lastPositionRefs: { x: number; y: number }[] = [];
  /** Monotonic counter bumped whenever node coordinates change; gates `LabelGrid` rebuilds. */
  layoutRevision = 0;
  /** Set by `layout="preset"` rebuilds so the first zoom binding frames the preset bounds. */
  pendingPresetFit = false;
  /** Frame-budgeted tick driver used when `simNodes.length >= LARGE_FORCE_NODE_THRESHOLD`. */
  private readonly forceTickFrame = new OwnedFrame(this.host);
  #hoverPauseUntil = 0;
  #forceResumeTimer?: ReturnType<typeof globalThis.setTimeout>;
  /** Announce a return to zero hidden nodes but stay silent if none have ever been hidden. */
  #lastHiddenNodeCount = 0;

  simulation?: D3Simulation<SimNode, SimLink>;
  /** The live charge/link force objects, kept so chargeStrength/edgeDistance
   *  changes can retune them in place (see updated()) instead of requiring a
   *  full rebuildSimulation(). */
  chargeForce?: D3ForceManyBody<SimNode>;
  linkForce?: D3ForceLink<SimNode, SimLink>;
  /** Node `<circle>`s already wired up with d3-drag; cleared on every simulation rebuild
   *  so DOM elements Lit reuses across a rebuild get rebound to their fresh datum. */
  boundNodeEls = new WeakSet<Element>();
  edgeLabelWidthCache = new Map<string, number>();
  edgeLabelMeasureCanvas?: HTMLCanvasElement;
  edgeLabelMeasureCtx?: CanvasRenderingContext2D | null;
  readonly linkPaintVisibilityCache = new Map<string, boolean>();
  readonly resolvedCssColorCache = new Map<string, string>();

  /** A zero or negative radius would leave an invisible focusable control. */
  nodeRadius(n: LyraGraphNode): number {
    const r = n.radius ?? (MIN_RADIUS + MAX_RADIUS) / 2;
    return Number.isFinite(r)
      ? Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, r))
      : (MIN_RADIUS + MAX_RADIUS) / 2;
  }

  /** Link stroke width reaches SVG paint, canvas stroke/arrowhead math, and the picking surface.
   *  Keep those three representations synchronized on one finite, non-negative value. */
  safeLinkWidth(link: Pick<LyraGraphEdge, 'width'>): number {
    return finiteRange(link.width ?? 1.5, 1.5, 0);
  }

  /** Invisible edge paint never creates a pointer/keyboard control. The edge remains in
   * `simLinks` and the offscreen topology summary, but is excluded from navigation and picking. */
  isInteractiveLink(
    link: SimLink,
    resolveColor: (value: string) => string,
    defaultPaint: string
  ): boolean {
    if (this.safeLinkWidth(link) <= 0) return false;
    const effectivePaint = sanitizeNodeColor(link.color) ?? defaultPaint;
    const color = effectivePaint
      ? resolveColor(effectivePaint).trim().toLowerCase()
      : undefined;
    if (!color) return true;
    if (
      color === 'transparent' ||
      (/^#[\da-f]{4}$/.test(color) && color.endsWith('0'))
    )
      return false;
    if (/^#[\da-f]{8}$/.test(color) && color.endsWith('00')) return false;
    if (/\/\s*0(?:\.0+)?%?\s*\)$/.test(color)) return false;
    if (/^(?:rgba|hsla)\(/.test(color) && /,\s*0(?:\.0+)?\s*\)$/.test(color))
      return false;
    const cached = this.linkPaintVisibilityCache.get(color);
    if (cached !== undefined) return cached;
    // Use the browser’s canvas color parser for modern color functions and system colors. Keep
    // unfamiliar paints operable when readback fails.
    const visible = readCanvasRgba(this.host.ownerDocument, color)?.[3] !== 0;
    this.linkPaintVisibilityCache.set(color, visible);
    return visible;
  }

  /** Invalidate for paint changes and rebuilt links. Cursor repair can read the cache before a rebuild. */
  navigableLinksCache?: SimLink[];

  navigableLinks(): SimLink[] {
    if (!this.navigableLinksCache) {
      this.navigableLinksCache = this.options.links().length
        ? this.withCanvasColorResolver((resolveColor) => {
            const computed = this.viewport.computedStyle();
            const defaultPaint =
              computed.getPropertyValue('--lr-graph-edge-color').trim() ||
              computed.getPropertyValue('--lr-color-border').trim();
            return this.options.links().filter((link) =>
              this.isInteractiveLink(link, resolveColor, defaultPaint)
            );
          })
        : [];
    }
    return this.navigableLinksCache;
  }

  /** An explicit `nodeLabels` always wins; unset preserves each renderer's own pre-existing
   *  default instead of picking a single shared literal default that would change one of them --
   *  see `nodeLabels`'s own doc. */
  get resolvedNodeLabelsMode(): LyraGraphNodeLabelsMode {
    return this.host.nodeLabels ?? (this.host.renderer === 'canvas' ? 'zoom' : 'always');
  }

  #nodeTypeIndex?: [
    readonly LyraNodeTypeStyle[],
    Map<string, [LyraNodeTypeStyle, number]>,
  ];

  /** A node's type and palette slot, indexed once per `nodeTypes` model. */
  #nodeTypeEntry(
    node: LyraGraphNode
  ): [LyraNodeTypeStyle, number] | undefined {
    const types = this.catalog.graphModel.nodeTypes;
    if (this.#nodeTypeIndex?.[0] !== types) {
      const labeled = this.#labeledNodeTypes();
      this.#nodeTypeIndex = [
        types,
        new Map(
          types.map((type, index): [string, [LyraNodeTypeStyle, number]] => {
            const slot = labeled.indexOf(type);
            return [type.id, [type, slot < 0 ? index : slot]];
          })
        ),
      ];
    }
    return node.type == null ? undefined : this.#nodeTypeIndex[1].get(node.type);
  }

  #resolveNodeType(node: LyraGraphNode): LyraNodeTypeStyle | undefined {
    return this.#nodeTypeEntry(node)?.[0];
  }

  nodeShape(node: LyraGraphNode): 'circle' | 'square' | 'diamond' {
    return this.#resolveNodeType(node)?.shape ?? 'circle';
  }

  /** Use the same labeled-type order as the legend so palette slots match its swatches. */
  #labeledNodeTypes(): readonly LyraNodeTypeStyle[] {
    return this.catalog.graphModel.nodeTypes.filter(
      (candidate) =>
        typeof candidate?.label === 'string' && candidate.label.trim().length > 0
    );
  }

  /** Prefer sanitized node color, then sanitized type color, then the legend palette.
   * Blank-label types have no swatch and use their raw index. Untyped nodes use the theme
   * token. */
  nodeFill(node: LyraGraphNode): string | undefined {
    const ownColor = sanitizeNodeColor(node.color);
    if (ownColor) return ownColor;
    const entry = this.#nodeTypeEntry(node);
    if (!entry) return undefined;
    return sanitizeNodeColor(entry[0].color) || categoricalPaletteColor(entry[1]);
  }

  /** `this.host.nodes` filtered down to the ids `hiddenTypes` doesn't hide -- an untyped node (`type ==
   *  null`) is never hidden, regardless of `hiddenTypes`' contents. */
  visibleNodes(): readonly LyraGraphNode[] {
    const hiddenTypes = canonicalIdentityList(this.host.hiddenTypes);
    if (!hiddenTypes.length) return this.catalog.graphModel.nodes;
    const hidden = new Set(hiddenTypes);
    return this.catalog.graphModel.nodes.filter(
      (n) => n.type == null || !hidden.has(n.type)
    );
  }

  /** Drop links from absent sources or to hidden targets. Only a genuinely missing target
   * creates a stub. Force and layered layouts share this rule. */
  private resolveLinksAgainst(byId: Map<string, SimNode>): {
    resolved: SimLink[];
    dangling: SimLink[];
  } {
    const nodeExists = new Set(this.catalog.graphModel.nodes.map((n) => n.id));
    const resolved: SimLink[] = [];
    const dangling: SimLink[] = [];
    for (const l of this.catalog.graphModel.links) {
      const source = byId.get(l.source);
      if (!source) continue;
      const target = byId.get(l.target);
      if (target) {
        resolved.push(copyGraphLinkIdentity(l, { ...l, source, target }));
      } else if (!nodeExists.has(l.target)) {
        dangling.push(
          copyGraphLinkIdentity(l, {
            ...l,
            source,
            target: { id: l.target, x: source.x, y: source.y } as SimNode,
            dangling: true,
          })
        );
      }
    }
    return { resolved, dangling };
  }

  /** Share one ordered membership join per structural update across rendering and keyboard
   * navigation. The host invalidates this on node or community changes. */
  visibleCommunitiesCache?: {
    community: LyraGraphCommunity;
    members: SimNode[];
  }[];

  /** `communities` narrowed to entries with at least one currently-visible member -- a community
   *  whose members are all hidden by `hiddenTypes` (or that starts out empty) draws no hull and
   *  doesn't occupy a roving-ring slot. */
  visibleCommunities(): {
    community: LyraGraphCommunity;
    members: SimNode[];
  }[] {
    if (!this.visibleCommunitiesCache) {
      const byCommunity = new Map<string, SimNode[]>();
      const positions = new Map<string, number>();
      this.options.nodes().forEach((node, index) => {
        positions.set(node.id, index);
        if (node.communityId != null) {
          const members = byCommunity.get(node.communityId);
          if (members) members.push(node); else byCommunity.set(node.communityId, [node]);
        }
      });
      this.visibleCommunitiesCache = this.catalog.graphModel.communities.flatMap(community => {
        const members = new Map<string, SimNode>();
        for (const node of byCommunity.get(community.id) ?? []) members.set(node.id, node);
        for (const id of community.memberIds ?? []) {
          const node = this.simNodeById.get(id);
          if (node) members.set(id, node);
        }
        const ordered = [...members.values()].sort((a, b) => positions.get(a.id)! - positions.get(b.id)!);
        return ordered.length ? [{ community, members: ordered }] : [];
      });
    }
    return this.visibleCommunitiesCache;
  }

  communityHull(members: SimNode[]): HullPoint[] {
    return convexHull(members.map((n) => ({ x: n.x ?? 0, y: n.y ?? 0 })));
  }

  /** Resolve scoped CSS colors on a shadow child inheriting graph tokens and text color. */
  private resolveCssColorWithProbe(value: string, probe: HTMLElement): string {
    const cached = this.resolvedCssColorCache.get(value);
    if (cached !== undefined) return cached;
    probe.style.color = '';
    probe.style.color = value;
    const resolved = this.viewport.ownerWindow?.getComputedStyle(probe).color.trim();
    const result = resolved || this.viewport.computedStyle().color || 'transparent';
    this.resolvedCssColorCache.set(value, result);
    return result;
  }

  private createCanvasColorProbe(): HTMLElement {
    const probe = this.host.ownerDocument.createElement('span');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.position = 'absolute';
    probe.style.inlineSize = '0';
    probe.style.blockSize = '0';
    probe.style.overflow = 'hidden';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    this.host.renderRoot.append(probe);
    return probe;
  }

  /** Adds the probe only on a cache miss, so a per-tick scene rebuild mutates no DOM. */
  withCanvasColorResolver<T>(
    callback: (resolve: (value: string) => string) => T
  ): T {
    let probe: HTMLElement | undefined;
    try {
      return callback((value) => {
        const cached = this.resolvedCssColorCache.get(value);
        if (cached !== undefined) return cached;
        probe ??= this.createCanvasColorProbe();
        return this.resolveCssColorWithProbe(value, probe);
      });
    } finally {
      probe?.remove();
    }
  }

  isSelected(kind: LyraGraphPickKind, id: string): boolean {
    return identitySet(
      kind === 'node' ? this.host.selectedNodeIds : this.host.selectedEdgeIds
    ).has(id);
  }

  /** With selection off, a painted (controlled) selection is still announced, as the current item. */
  paintedCurrent(kind: LyraGraphPickKind, id: string): 'true' | typeof nothing {
    return this.host.selectionMode === 'none' && this.isSelected(kind, id) ? 'true' : nothing;
  }

  isDimmed(kind: LyraGraphPickKind, id: string): boolean {
    return identitySet(
      kind === 'node' ? this.host.dimmedNodeIds : this.host.dimmedEdgeIds
    ).has(id);
  }

  linkKey(link: SimLink): string {
    return graphLinkIdentity(link);
  }

  /** Update synthetic targets after each tick and both synchronous layouts, which emit no tick. */
  syncDanglingStubTargets(): void {
    for (const l of this.danglingLinks) {
      const source = l.source as SimNode;
      const target = l.target as SimNode;
      target.x = (source.x ?? 0) + STUB_OFFSET_PX;
      target.y = (source.y ?? 0) + STUB_OFFSET_PX;
    }
  }

  /** Updates `lastPositionById` without per-tick Map lookups using the index-aligned ref table. */
  syncLastPositions(): void {
    const nodes = this.options.nodes();
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      if (n.x == null || n.y == null) continue;
      let ref = this.lastPositionRefs[i];
      if (!ref) {
        ref = this.lastPositionById.get(n.id) ?? { x: n.x, y: n.y };
        this.lastPositionById.set(n.id, ref);
        this.lastPositionRefs[i] = ref;
      }
      ref.x = n.x;
      ref.y = n.y;
    }
    this.layoutRevision += 1;
  }

  stopLargeForceLoop(): void {
    this.forceTickFrame.cancel();
    if (this.#forceResumeTimer !== undefined) {
      globalThis.clearTimeout(this.#forceResumeTimer);
      this.#forceResumeTimer = undefined;
    }
  }

  /** Briefly pauses large (`N >= 1500`) force ticks during active pointer hover streams. */
  pauseLargeForceForHover(): void {
    if (!this.simulation || this.options.nodes().length < LARGE_FORCE_NODE_THRESHOLD) return;
    const perf = this.viewport.ownerWindow?.performance ?? globalThis.performance;
    this.#hoverPauseUntil = (perf ? perf.now() : Date.now()) + 160;
  }

  #isLargeForceInteractionPaused(): boolean {
    if (this.viewport.isPanning || this.viewport.isCameraTweening) return true;
    if (this.#hoverPauseUntil <= 0) return false;
    const perf = this.viewport.ownerWindow?.performance ?? globalThis.performance;
    return (perf ? perf.now() : Date.now()) < this.#hoverPauseUntil;
  }

  /** Drives large (`N >= 1500`) force simulations within an 8 ms per-frame main-thread budget,
   *  pausing ticks while the user pans, zooms, or hovers so camera interaction stays smooth. */
  resumeLargeForceLoop(): void {
    const sim = this.simulation;
    if (
      !sim ||
      this.options.nodes().length < LARGE_FORCE_NODE_THRESHOLD ||
      !this.host.isConnected ||
      !this.viewport.visible ||
      this.host.view !== '2d' ||
      prefersReducedMotion(this.host) ||
      this.safeSeed != null ||
      sim.alpha() <= sim.alphaMin()
    ) {
      return;
    }
    if (this.forceTickFrame.pending || this.#forceResumeTimer !== undefined) return;
    this.forceTickFrame.schedule(() => {
      if (
        this.simulation !== sim ||
        !this.host.isConnected ||
        !this.viewport.visible ||
        this.host.view !== '2d' ||
        prefersReducedMotion(this.host)
      ) {
        return;
      }
      if (this.#isLargeForceInteractionPaused()) {
        this.#forceResumeTimer = globalThis.setTimeout(() => {
          this.#forceResumeTimer = undefined;
          this.resumeLargeForceLoop();
        }, 120);
        return;
      }
      const perf = this.viewport.ownerWindow?.performance ?? globalThis.performance;
      const start = perf ? perf.now() : 0;
      let ticks = 0;
      while (sim.alpha() > sim.alphaMin() && ticks < 4) {
        sim.tick();
        ticks += 1;
        if (perf && perf.now() - start >= LARGE_FORCE_FRAME_BUDGET_MS) break;
      }
      if (ticks > 0) this.options.onTick();
      if (sim.alpha() > sim.alphaMin() && this.viewport.visible && this.host.isConnected) {
        this.resumeLargeForceLoop();
      }
    });
  }

  /** Releases simulation, caches, and position tables when truly disconnected (prevents GC leaks). */
  releaseDetachedState(): void {
    this.stopLargeForceLoop();
    this.#hoverPauseUntil = 0;
    if (this.simulation) {
      (this.simulation as { on(type: 'tick', listener: (() => void) | null): unknown }).on('tick', null);
      this.simulation.stop();
      this.simulation = undefined;
    }
    this.chargeForce = undefined;
    this.linkForce = undefined;
    this.#nodeTypeIndex = undefined;
    this.simNodeById.clear();
    this.lastPositionById.clear();
    this.lastPositionRefs = [];
    this.danglingLinks = [];
    this.edgeLabelWidthCache.clear();
    this.linkPaintVisibilityCache.clear();
    this.resolvedCssColorCache.clear();
    this.visibleCommunitiesCache = undefined;
    this.navigableLinksCache = undefined;
    this.boundNodeEls = new WeakSet();
    this.edgeLabelMeasureCanvas = undefined;
    this.edgeLabelMeasureCtx = undefined;
    this.pendingPresetFit = false;
  }

  rebuildSimulation(): void {
    if (this.host.view !== '2d' || !this.viewport.d3) return;
    this.forceTickFrame.cancel();
    this.simulation?.stop();
    this.boundNodeEls = new WeakSet();
    this.pendingPresetFit = false;

    // Keep hidden nodes’ positions but prune removed ids to bound the cache under data churn.
    const liveIds = new Set(this.catalog.graphModel.nodes.map((n) => n.id));
    for (const id of this.lastPositionById.keys()) {
      if (!liveIds.has(id)) this.lastPositionById.delete(id);
    }

    // Carry positions, velocity and active drag pins by id so appending a neighborhood never
    // restarts the entire layout.
    const visible = this.visibleNodes();

    if (this.host.layout === 'preset') {
      this.#rebuildPresetLayout(visible);
      return;
    }

    if (this.host.layout === 'layered') {
      if (!this.options.layeredEngine()) { void this.options.ensureLayered(); return; }
      this.#rebuildLayeredLayout(visible);
      return;
    }

    if (!hasD3Force(this.viewport.d3)) return;

    const prevById = new Map(this.options.nodes().map((n) => [n.id, n]));
    const nodes: SimNode[] = visible.map((n) => {
      const prev = prevById.get(n.id);
      if (prev) return { ...prev, ...n };
      // Restore a previously hidden node before assigning neighbor jitter or random positions.
      const remembered = this.lastPositionById.get(n.id);
      return remembered ? { ...n, x: remembered.x, y: remembered.y } : { ...n };
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const { resolved: resolvedLinks, dangling: danglingLinks } =
      this.resolveLinksAgainst(byId);
    const links = resolvedLinks; // stubs never enter d3-force's own simulation input
    this.danglingLinks = danglingLinks;

    const seedForSpawn = this.safeSeed;
    const linkDistance = this.safeLinkDistance;
    const jitterRadius = linkDistance / 2;
    const { safeWidth, safeHeight } = this.viewport;

    // Spawn new nodes beside their first positioned neighbor in link order. Build the incident
    // index only when at least one node has a position.
    const incidentLinks = new Map<string, SimLink[]>();
    if (nodes.some((n) => n.x != null))
      for (const l of resolvedLinks)
        for (const id of new Set([(l.source as SimNode).id, (l.target as SimNode).id])) {
          const incident = incidentLinks.get(id);
          if (incident) incident.push(l);
          else incidentLinks.set(id, [l]);
        }
    for (const n of nodes) {
      if (n.x != null && n.y != null) continue;
      const neighborLink = incidentLinks.get(n.id)?.find((l) => {
        const source = l.source as SimNode;
        const target = l.target as SimNode;
        return (
          (source.id === n.id && target.x != null) ||
          (target.id === n.id && source.x != null)
        );
      });
      if (!neighborLink) continue;
      const source = neighborLink.source as SimNode;
      const target = neighborLink.target as SimNode;
      const neighbor = source.id === n.id ? target : source;
      const angle =
        seedForSpawn != null
          ? (hashNodeSeed(seedForSpawn, n.id) / 4294967296) * Math.PI * 2
          : Math.random() * Math.PI * 2;
      // The neighbor was chosen above for having a non-null x.
      n.x = neighbor.x! + Math.cos(angle) * jitterRadius;
      n.y = (neighbor.y ?? 0) + Math.sin(angle) * jitterRadius;
    }

    // Seed remaining nodes by id before d3 can randomize them, preserving every carried
    // position.
    if (seedForSpawn != null) {
      for (const n of nodes) {
        if (n.x != null && n.y != null) continue;
        const rng = mulberry32(hashNodeSeed(seedForSpawn, n.id));
        n.x = rng() * safeWidth;
        n.y = rng() * safeHeight;
      }
    }

    const isLargeForce = nodes.length >= LARGE_FORCE_NODE_THRESHOLD;
    this.linkForce = this.viewport.d3
      .forceLink<SimNode, SimLink>(links)
      .distance(linkDistance);
    this.chargeForce = this.viewport.d3
      .forceManyBody<SimNode>()
      .strength(this.safeChargeStrength);
    if (isLargeForce) {
      const veryLarge = nodes.length >= 5000;
      const chargeTuning = this.chargeForce as {
        theta?(value: number): unknown;
        distanceMax?(value: number): unknown;
      };
      chargeTuning.theta?.(veryLarge ? 1.4 : 0.9);
      chargeTuning.distanceMax?.(
        veryLarge ? Math.max(linkDistance * 2.5, 220) : Math.max(linkDistance * 4, 360)
      );
    }

    const simulation = this.viewport.d3
      .forceSimulation<SimNode, SimLink>(nodes)
      .force('link', this.linkForce)
      .force('charge', this.chargeForce)
      .force('center', this.viewport.d3.forceCenter(safeWidth / 2, safeHeight / 2));
    if (!isLargeForce) {
      simulation.force(
        'collide',
        this.viewport.d3
          .forceCollide<SimNode>()
          .radius((n: SimNode) => this.nodeRadius(n) + 10)
      );
    } else {
      const simTuning = simulation as {
        alphaDecay?(value: number): unknown;
        velocityDecay?(value: number): unknown;
      };
      simTuning.alphaDecay?.(nodes.length >= 5000 ? 0.14 : 0.08);
      simTuning.velocityDecay?.(0.45);
    }
    if (!isLargeForce) simulation.on('tick', this.options.onTick);
    this.simulation = simulation;
    if (!this.viewport.visible || isLargeForce) simulation.stop();

    if (prefersReducedMotion(this.host) || this.safeSeed != null) {
      // Pin known positions while synchronously settling new nodes. Never take ownership of an
      // active drag pin.
      const pinnedForSettle = new Set<string>();
      for (const n of nodes) {
        const hadKnownPosition =
          prevById.has(n.id) || this.lastPositionById.has(n.id);
        if (
          hadKnownPosition &&
          n.x != null &&
          n.y != null &&
          n.fx == null &&
          n.fy == null
        ) {
          n.fx = n.x;
          n.fy = n.y;
          pinnedForSettle.add(n.id);
        }
      }
      // Run to alphaMin for reproducible seeds and reduced motion. Later drags can still
      // reheat the simulation.
      simulation.stop();
      while (simulation.alpha() > simulation.alphaMin()) simulation.tick();
      for (const n of nodes) {
        if (pinnedForSettle.has(n.id)) {
          n.fx = null;
          n.fy = null;
        }
      }
    } else if (isLargeForce && this.viewport.visible) {
      // Run one bounded initial tick for immediate spread without blocking the main thread, then
      // advance within an 8 ms per-frame rAF budget.
      simulation.tick();
    }

    // Publish the exact arrays d3 initialized. Its synchronous coordinate writes feed the
    // first render.
    this.syncDanglingStubTargets();
    this.options.setNodes(nodes);
    this.simNodeById = byId;
    this.options.setLinks(links);

    this.lastPositionRefs = new Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      if (n.x != null && n.y != null) {
        const ref = this.lastPositionById.get(n.id) ?? { x: n.x, y: n.y };
        ref.x = n.x;
        ref.y = n.y;
        this.lastPositionById.set(n.id, ref);
        this.lastPositionRefs[i] = ref;
      }
    }
    this.layoutRevision += 1;

    if (isLargeForce && this.viewport.visible && !prefersReducedMotion(this.host) && this.safeSeed == null) {
      this.resumeLargeForceLoop();
    }

    this.announceHiddenNodeCount(nodes.length);
  }

  /** Announce from both layouts, including the first rebuild after lazy d3 resolution. That
   * rebuild runs outside the host’s changed-property pass. */
  private announceHiddenNodeCount(visibleNodeCount: number): void {
    const totalNodeCount = this.catalog.graphModel.nodes.length;
    const hiddenNodeCount = totalNodeCount - visibleNodeCount;
    if (
      totalNodeCount > 0 &&
      (hiddenNodeCount > 0 || this.#lastHiddenNodeCount > 0)
    ) {
      this.options.announce(this.messages.localize('graphNodesHidden', undefined, {
        hidden: getNumberFormat(this.messages.locale()).format(hiddenNodeCount),
        total: getNumberFormat(this.messages.locale()).format(totalNodeCount),
      }));
    }
    this.#lastHiddenNodeCount = hiddenNodeCount;
  }

  /** Preset placement consumes finite authored `node.x`/`node.y` (or `position.x`/`position.y`)
   *  directly with deterministic ring fallback for missing coords, O(V+E) link resolution, and
   *  zero `d3-force` usage. */
  #rebuildPresetLayout(visible: readonly LyraGraphNode[]): void {
    const ownFinite = (record: unknown, key: string): number | undefined => {
      if (record === null || typeof record !== 'object') return undefined;
      const descriptor = getOwnDataDescriptor(record, key);
      if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
      return typeof descriptor.value === 'number' && Number.isFinite(descriptor.value)
        ? descriptor.value
        : undefined;
    };
    const { safeWidth, safeHeight } = this.viewport;
    const centerX = safeWidth / 2;
    const centerY = safeHeight / 2;
    const ringRadius = Math.max(80, Math.min(safeWidth, safeHeight) * 0.35);

    const resolvedCoords: ({ x: number; y: number } | null)[] = new Array(visible.length);
    let missingCount = 0;
    for (let i = 0; i < visible.length; i++) {
      const n = visible[i]!;
      let x = ownFinite(n, 'x');
      let y = ownFinite(n, 'y');
      if (x === undefined || y === undefined) {
        const pos = getOwnDataDescriptor(n, 'position');
        if (pos !== MISSING_OWN_DATA_DESCRIPTOR && pos !== UNSAFE_OWN_DATA_DESCRIPTOR) {
          x ??= ownFinite(pos.value, 'x');
          y ??= ownFinite(pos.value, 'y');
        }
      }
      if (x !== undefined && y !== undefined) {
        resolvedCoords[i] = { x, y };
      } else {
        resolvedCoords[i] = null;
        missingCount += 1;
      }
    }

    const nodes: SimNode[] = new Array(visible.length);
    const byId = new Map<string, SimNode>();
    let missingIndex = 0;
    for (let i = 0; i < visible.length; i++) {
      const n = visible[i]!;
      const preset = resolvedCoords[i];
      let x: number;
      let y: number;
      if (preset) {
        x = preset.x;
        y = preset.y;
      } else {
        const angle = (2 * Math.PI * missingIndex) / Math.max(1, missingCount);
        missingIndex += 1;
        x = centerX + Math.cos(angle) * ringRadius;
        y = centerY + Math.sin(angle) * ringRadius;
      }
      const simNode: SimNode = { ...n, x, y };
      nodes[i] = simNode;
      byId.set(simNode.id, simNode);
    }

    const { resolved, dangling } = this.resolveLinksAgainst(byId);
    this.danglingLinks = dangling;
    this.syncDanglingStubTargets();
    this.simulation = undefined;
    this.chargeForce = undefined;
    this.linkForce = undefined;
    this.options.setNodes(nodes);
    this.simNodeById = byId;
    this.options.setLinks(resolved);
    this.lastPositionRefs = new Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      const ref = this.lastPositionById.get(n.id) ?? { x: n.x!, y: n.y! };
      ref.x = n.x!;
      ref.y = n.y!;
      this.lastPositionById.set(n.id, ref);
      this.lastPositionRefs[i] = ref;
    }
    this.layoutRevision += 1;
    this.pendingPresetFit = nodes.length > 0;
    this.announceHiddenNodeCount(nodes.length);
  }

  /** Layered placement uses diameter-sized boxes and centers the result. It needs no force
   * ticks, fixed positions or carry-over from the prior layout. */
  #rebuildLayeredLayout(visible: readonly LyraGraphNode[]): void {
    const boxes = visible.map((n) => {
      const r = this.nodeRadius(n);
      return { id: n.id, width: r * 2, height: r * 2 };
    });
    const visibleIds = new Set(visible.map((n) => n.id));
    const edges = this.catalog.graphModel.links
      .filter((l) => visibleIds.has(l.source) && visibleIds.has(l.target))
      .map((l) => ({ source: l.source, target: l.target }));
    const { positions: raw } = this.options.layeredEngine()!({
      nodes: boxes,
      edges,
      options: { gapX: 12, gapY: this.safeLinkDistance },
    });

    const bounds = extent(raw.values(), (point) => point.x, (point) => point.y);
    const offsetX = raw.size
      ? this.viewport.safeWidth / 2 - (bounds!.minX + (bounds!.maxX - bounds!.minX) / 2)
      : this.viewport.safeWidth / 2;
    const offsetY = raw.size
      ? this.viewport.safeHeight / 2 - (bounds!.minY + (bounds!.maxY - bounds!.minY) / 2)
      : this.viewport.safeHeight / 2;

    const nodes: SimNode[] = visible.map((n) => {
      // Layout returns a position for each visible node because the same nodes supplied its
      // boxes.
      const p = raw.get(n.id)!;
      return { ...n, x: p.x + offsetX, y: p.y + offsetY };
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const { resolved, dangling } = this.resolveLinksAgainst(byId);
    this.danglingLinks = dangling;
    this.syncDanglingStubTargets();
    this.simulation = undefined;
    this.options.setNodes(nodes);
    this.simNodeById = byId;
    this.options.setLinks(resolved);
    this.lastPositionRefs = new Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      if (n.x != null && n.y != null) {
        const ref = this.lastPositionById.get(n.id) ?? { x: n.x, y: n.y };
        ref.x = n.x;
        ref.y = n.y;
        this.lastPositionById.set(n.id, ref);
        this.lastPositionRefs[i] = ref;
      }
    }
    this.layoutRevision += 1;
    this.announceHiddenNodeCount(nodes.length);
  }

  nodeAccessibleText(node: LyraGraphNode): string {
    let text =
      ownGraphText(node, 'accessibleLabel') ||
      ownGraphText(node, 'label') ||
      node.id;
    const type = this.#resolveNodeType(node);
    const typeLabel = type ? ownGraphText(type, 'label') : undefined;
    if (typeLabel !== undefined)
      text = this.messages.localize('graphTypedNode', undefined, {
        label: text,
        type: typeLabel,
      });
    if (node.expandable)
      text = this.messages.localize('graphExpandableItem', undefined, { item: text });
    return text;
  }

  /** One bounded tooltip/content-summary model shared by SVG, canvas and live announcements. */
  #boundedGraphText(value: unknown): string {
    if (typeof value !== 'string') return '';
    const normalized = value.replace(/\s+/g, ' ').trim();
    return normalized.length > 512
      ? `${normalized.slice(0, 512)}…`
      : normalized;
  }

  nodeTooltipText(node: LyraGraphNode): string {
    return this.#boundedGraphText(
      ownGraphText(node, 'description') ||
        ownGraphText(node, 'label') ||
        ownGraphText(node, 'accessibleLabel') ||
        node.id
    );
  }

  linkAccessibleText(link: SimLink): string {
    const accessibleLabel = ownGraphText(link, 'accessibleLabel');
    if (accessibleLabel) return accessibleLabel;
    // Rendered links always carry projected endpoints: a resolved node, or the string/number id
    // of an endpoint that the simulation has not resolved yet.
    const endpointText = (endpoint: SimLink['source']): string =>
      typeof endpoint === 'object'
        ? this.nodeAccessibleText(endpoint)
        : String(endpoint);
    const source = endpointText(link.source);
    const target = endpointText(link.target);
    return (
      ownGraphText(link, 'label') ||
      this.messages.localize('graphLink', undefined, { source, target })
    );
  }

  linkTooltipText(link: SimLink): string {
    return this.#boundedGraphText(
      ownGraphText(link, 'description') ||
        ownGraphText(link, 'label') ||
        ownGraphText(link, 'accessibleLabel') ||
        this.linkAccessibleText(link)
    );
  }

  linkCoordinates(link: SimLink): {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } {
    const out = { x1: 0, y1: 0, x2: 0, y2: 0 };
    this.writeLinkCoordinates(link, out);
    return out;
  }

  /** Zero-allocation coordinate write used on simulation ticks and canvas geometry refreshes. */
  writeLinkCoordinates(
    link: SimLink,
    out: { x1: number; y1: number; x2: number; y2: number },
  ): void {
    const source = link.source as SimNode;
    const target = link.target as SimNode;
    const x1 = source.x ?? 0;
    const y1 = source.y ?? 0;
    const targetX = target.x ?? 0;
    const targetY = target.y ?? 0;
    out.x1 = x1;
    out.y1 = y1;
    if (!link.directed || link.dangling) {
      out.x2 = targetX;
      out.y2 = targetY;
      return;
    }
    const dx = targetX - x1;
    const dy = targetY - y1;
    const distance = Math.hypot(dx, dy);
    if (distance === 0) {
      out.x2 = targetX;
      out.y2 = targetY;
      return;
    }
    const inset = Math.min(this.nodeRadius(target), distance);
    out.x2 = targetX - (dx / distance) * inset;
    out.y2 = targetY - (dy / distance) * inset;
  }

  /** World-space midpoint of a link, offset EDGE_LABEL_OFFSET_PX perpendicular to the segment
   *  (horizontal, unrotated text — rotated edge-label text is a readability and RTL hazard). */
  edgeLabelPosition(link: SimLink): { x: number; y: number } {
    const { x1, y1, x2, y2 } = this.linkCoordinates(link);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    if (len === 0) return { x: mx, y: my };
    return {
      x: mx + (-dy / len) * EDGE_LABEL_OFFSET_PX,
      y: my + (dx / len) * EDGE_LABEL_OFFSET_PX,
    };
  }

  /** Resolve CSS math, rem and em in the host’s theme so canvas metrics match SVG. Unusable
   * token values fall back to the default pixel size. */
  edgeLabelFontPx(): number {
    const raw = this.viewport.computedStyle()
      .getPropertyValue('--lr-font-size-2xs')
      .trim();
    return resolveCssTokenLength(raw, { host: this.host }) ?? DEFAULT_EDGE_LABEL_FONT_PX;
  }

  #edgeLabelContext(): CanvasRenderingContext2D | null {
    if (this.edgeLabelMeasureCanvas?.ownerDocument !== this.host.ownerDocument) {
      this.edgeLabelMeasureCanvas = this.host.ownerDocument.createElement('canvas');
      this.edgeLabelMeasureCtx = this.edgeLabelMeasureCanvas.getContext('2d');
    }
    return this.edgeLabelMeasureCtx ?? null;
  }

  /** Whether a label is too wide to read along its edge at the edge's current length. */
  edgeLabelTooLong(link: SimLink, label: string): boolean {
    const { x1, y1, x2, y2 } = this.linkCoordinates(link);
    return this.edgeLabelWidth(label) > Math.hypot(x2 - x1, y2 - y1) * EDGE_LABEL_LENGTH_GATE_RATIO;
  }

  private edgeLabelWidth(text: string): number {
    const cached = this.edgeLabelWidthCache.get(text);
    if (cached != null) return cached;
    const ctx = this.#edgeLabelContext();
    let width: number;
    if (ctx) {
      const fontFamily =
        this.viewport.computedStyle().getPropertyValue('--lr-font').trim() ||
        'sans-serif';
      ctx.font = `${this.edgeLabelFontPx()}px ${fontFamily}`;
      width = ctx.measureText(text).width;
    } else {
      width = text.length * this.edgeLabelFontPx() * 0.6;
    }
    // Bound streaming label churn. Map iteration evicts the oldest measurement first.
    if (this.edgeLabelWidthCache.size >= EDGE_LABEL_WIDTH_CACHE_MAX) {
      const oldest = this.edgeLabelWidthCache.keys().next().value;
      if (oldest !== undefined) this.edgeLabelWidthCache.delete(oldest);
    }
    this.edgeLabelWidthCache.set(text, width);
    return width;
  }

  /** Roving focus, identity, item text and both renderers share the same order of nodes,
   * navigable links and community hulls. */
  linkIndexBase(): number {
    return this.options.nodes().length;
  }

  communityIndexBase(): number {
    return this.linkIndexBase() + this.navigableLinks().length;
  }

  graphItemCount(): number {
    return this.communityIndexBase() + this.visibleCommunities().length;
  }

  normalizedGraphItem(index = this.options.activeItem()): number {
    const count = this.graphItemCount();
    return clampIndex(index, count);
  }

  graphItemIdentity(index: number): GraphItemIdentity | undefined {
    if (index < 0) return undefined;
    if (index < this.linkIndexBase()) {
      const node = this.options.nodes()[index];
      return node ? { kind: 'node', id: node.id } : undefined;
    }
    if (index < this.communityIndexBase()) {
      const link = this.navigableLinks()[index - this.linkIndexBase()];
      return link ? { kind: 'link', id: this.linkKey(link) } : undefined;
    }
    const community =
      this.visibleCommunities()[index - this.communityIndexBase()]?.community;
    return community ? { kind: 'community', id: community.id } : undefined;
  }

  graphItemIndex(identity: GraphItemIdentity): number {
    if (identity.kind === 'node')
      return this.options.nodes().findIndex((node) => node.id === identity.id);
    if (identity.kind === 'link') {
      const index = this.navigableLinks().findIndex(
        (link) => this.linkKey(link) === identity.id
      );
      return index < 0 ? -1 : this.linkIndexBase() + index;
    }
    const index = this.visibleCommunities().findIndex(
      (entry) => entry.community.id === identity.id
    );
    return index < 0 ? -1 : this.communityIndexBase() + index;
  }

  communityText(community: LyraGraphCommunity): string {
    return ownGraphText(community, 'label') ?? community.id;
  }

  graphItemText(index: number): string {
    if (index < this.linkIndexBase()) {
      const node = this.options.nodes()[index];
      return node
        ? this.messages.localize('graphNode', undefined, {
            label: this.nodeTooltipText(node),
          })
        : '';
    }
    if (index < this.communityIndexBase()) {
      const link = this.navigableLinks()[index - this.linkIndexBase()];
      return link ? this.linkTooltipText(link) : '';
    }
    const entry = this.visibleCommunities()[index - this.communityIndexBase()];
    return entry
      ? this.messages.localize('graphCommunity', undefined, {
          label: this.communityText(entry.community),
          count: getNumberFormat(this.messages.locale()).format(
            entry.members.length
          ),
        })
      : '';
  }

  graphItemAnnouncement(index: number): string {
    return this.messages.localize('graphItemAnnouncement', undefined, {
      item: this.graphItemText(index),
      index: getNumberFormat(this.messages.locale()).format(index + 1),
      total: getNumberFormat(this.messages.locale()).format(
        this.graphItemCount()
      ),
    });
  }
}
