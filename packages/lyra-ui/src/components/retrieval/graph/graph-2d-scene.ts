import { html, nothing, type TemplateResult } from 'lit';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { getOwnDataDescriptor, MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { clampIndex, extent } from '../../../internal/numbers.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import type { layeredLayout } from '../../../internal/layered-layout.js';
import { convexHull, type HullPoint } from './graph-hull.js';
import { hasD3Force, type D3ForceLink, type D3ForceManyBody, type D3Simulation } from './graph-loader.js';
import { copyGraphLinkIdentity, ownGraphText, type LyraGraphCommunity, type LyraGraphNode } from './graph-model.js';
import type { GraphHost, GraphMessages, GraphSceneCore, GraphViewportCore, SimLink, SimNode } from './graph-host.js';

type GraphItemIdentity =
  | { kind: 'node'; id: string }
  | { kind: 'link'; id: string }
  | { kind: 'community'; id: string };

const STUB_OFFSET_PX = 14;
const EDGE_LABEL_OFFSET_PX = 4;
const EDGE_LABEL_LENGTH_GATE_RATIO = 0.85;
const EDGE_LABEL_WIDTH_CACHE_MAX = 512;
const LARGE_FORCE_NODE_THRESHOLD = 1500;
const LARGE_FORCE_FRAME_BUDGET_MS = 8;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashNodeSeed(seed: number, id: string): number {
  let h = seed >>> 0;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 2654435761);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

export interface Scene2dOptions {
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

/** Lazily loaded 2D simulation, preset/layered layouts, hulls, data list, edge-label metrics, and roving cursor indices. */
export class Graph2dScene {
  constructor(
    private readonly host: GraphHost,
    private readonly viewport: GraphViewportCore,
    private readonly core: GraphSceneCore,
    private readonly messages: GraphMessages,
    private readonly options: Scene2dOptions,
  ) {}

  private readonly forceTickFrame = new OwnedFrame(this.host);
  #hoverPauseUntil = 0;
  #forceResumeTimer?: ReturnType<typeof globalThis.setTimeout>;
  #lastHiddenNodeCount = 0;
  simulation?: D3Simulation<SimNode, SimLink>;
  chargeForce?: D3ForceManyBody<SimNode>;
  linkForce?: D3ForceLink<SimNode, SimLink>;

  renderDataList(): TemplateResult {
    const nodes = this.options.nodes();
    const links = this.options.links();
    const dataCount =
      nodes.length + links.length + this.visibleCommunities().length;
    const shownCount = Math.min(dataCount, 200);
    const dataItems = Array.from({ length: shownCount }, (_, i) => {
      if (i < nodes.length)
        return this.messages.localize('graphNode', undefined, {
          label: this.core.nodeTooltipText(nodes[i]!),
        });
      if (i < nodes.length + links.length)
        return this.core.linkTooltipText(links[i - nodes.length]!);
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
        shown: getPlainNumberFormat(this.messages.locale()).format(shownCount),
        total: getPlainNumberFormat(this.messages.locale()).format(dataCount),
      })}</p>` : nothing}`;
  }

  navigableLinks(): SimLink[] {
    if (!this.core.navigableLinksCache) {
      this.core.navigableLinksCache = this.options.links().length
        ? this.core.withCanvasColorResolver((resolveColor) => {
            const computed = this.viewport.computedStyle();
            const defaultPaint =
              computed.getPropertyValue('--lr-graph-edge-color').trim() ||
              computed.getPropertyValue('--lr-color-border').trim();
            return this.options.links().filter((link) =>
              this.core.isInteractiveLink(link, resolveColor, defaultPaint)
            );
          })
        : [];
    }
    return this.core.navigableLinksCache;
  }

  private resolveLinksAgainst(byId: Map<string, SimNode>): {
    resolved: SimLink[];
    dangling: SimLink[];
  } {
    const nodeExists = new Set(this.core.catalogModel.nodes.map((n) => n.id));
    const resolved: SimLink[] = [];
    const dangling: SimLink[] = [];
    for (const l of this.core.catalogModel.links) {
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

  visibleCommunities(): {
    community: LyraGraphCommunity;
    members: SimNode[];
  }[] {
    if (!this.core.visibleCommunitiesCache) {
      const byCommunity = new Map<string, SimNode[]>();
      const positions = new Map<string, number>();
      this.options.nodes().forEach((node, index) => {
        positions.set(node.id, index);
        if (node.communityId != null) {
          const members = byCommunity.get(node.communityId);
          if (members) members.push(node); else byCommunity.set(node.communityId, [node]);
        }
      });
      this.core.visibleCommunitiesCache = this.core.catalogModel.communities.flatMap((community) => {
        const members = new Map<string, SimNode>();
        for (const node of byCommunity.get(community.id) ?? []) members.set(node.id, node);
        for (const id of community.memberIds ?? []) {
          const node = this.core.simNodeById.get(id);
          if (node) members.set(id, node);
        }
        const ordered = [...members.values()].sort((a, b) => positions.get(a.id)! - positions.get(b.id)!);
        return ordered.length ? [{ community, members: ordered }] : [];
      });
    }
    return this.core.visibleCommunitiesCache;
  }

  communityHull(members: SimNode[]): HullPoint[] {
    return convexHull(members.map((n) => ({ x: n.x ?? 0, y: n.y ?? 0 })));
  }

  syncDanglingStubTargets(): void {
    for (const l of this.core.danglingLinks) {
      const source = l.source as SimNode;
      const target = l.target as SimNode;
      target.x = (source.x ?? 0) + STUB_OFFSET_PX;
      target.y = (source.y ?? 0) + STUB_OFFSET_PX;
    }
  }

  syncLastPositions(): void {
    const nodes = this.options.nodes();
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      if (n.x == null || n.y == null) continue;
      let ref = this.core.lastPositionRefs[i];
      if (!ref) {
        ref = this.core.lastPositionById.get(n.id) ?? { x: n.x, y: n.y };
        this.core.lastPositionById.set(n.id, ref);
        this.core.lastPositionRefs[i] = ref;
      }
      ref.x = n.x;
      ref.y = n.y;
    }
    this.core.layoutRevision += 1;
  }

  stopLargeForceLoop(): void {
    this.forceTickFrame.cancel();
    if (this.#forceResumeTimer !== undefined) {
      globalThis.clearTimeout(this.#forceResumeTimer);
      this.#forceResumeTimer = undefined;
    }
  }

  pauseLargeForceForHover(): void {
    if (!this.simulation || this.options.nodes().length < LARGE_FORCE_NODE_THRESHOLD) return;
    this.#hoverPauseUntil = performance.now() + 160;
  }

  #isLargeForceInteractionPaused(): boolean {
    if (this.viewport.isPanning || this.viewport.isCameraTweening) return true;
    if (this.#hoverPauseUntil <= 0) return false;
    return performance.now() < this.#hoverPauseUntil;
  }

  resumeLargeForceLoop(): void {
    const sim = this.simulation;
    if (
      !sim ||
      this.options.nodes().length < LARGE_FORCE_NODE_THRESHOLD ||
      !this.host.isConnected ||
      !this.viewport.visible ||
      this.host.view !== '2d' ||
      prefersReducedMotion(this.host) ||
      this.core.safeSeed != null ||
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
      const start = performance.now();
      let ticks = 0;
      while (sim.alpha() > sim.alphaMin() && ticks < 4) {
        sim.tick();
        ticks += 1;
        if (performance.now() - start >= LARGE_FORCE_FRAME_BUDGET_MS) break;
      }
      if (ticks > 0) this.options.onTick();
      if (sim.alpha() > sim.alphaMin() && this.viewport.visible && this.host.isConnected) {
        this.resumeLargeForceLoop();
      }
    });
  }

  startForceDrag(): void {
    const sim = this.simulation;
    if (!sim) return;
    if (this.options.nodes().length < LARGE_FORCE_NODE_THRESHOLD) {
      sim.alphaTarget(0.3).restart();
      return;
    }
    if (this.#settlesAtOnce()) return;
    // Manual ticks need heat to start again after the layout has cooled.
    if (sim.alpha() <= sim.alphaMin()) sim.alpha(0.3);
    sim.alphaTarget(0.3);
    this.resumeLargeForceLoop();
  }

  moveForceDrag(node: SimNode, x: number, y: number): void {
    node.fx = x;
    node.fy = y;
    // Settled large layouts have neither a D3 tick listener nor a running frame loop.
    if (this.options.nodes().length >= LARGE_FORCE_NODE_THRESHOLD && this.#settlesAtOnce()) {
      this.flushForceDrag(node);
    }
  }

  /** A release can arrive before the next simulation tick applies the pinned position. */
  flushForceDrag(node: SimNode): void {
    if (!this.host.isConnected || node.fx == null || node.fy == null) return;
    if (node.x === node.fx && node.y === node.fy) return;
    node.x = node.fx;
    node.y = node.fy;
    node.vx = node.vy = 0;
    this.options.onTick();
  }

  /** Seeded and reduced-motion layouts settle at once instead of animating. */
  #settlesAtOnce(): boolean {
    return this.core.safeSeed != null || prefersReducedMotion(this.host);
  }

  #settle(simulation: D3Simulation<SimNode, SimLink>): void {
    simulation.stop();
    // A node drag holds the heat up, and then the simulation would never cool.
    simulation.alphaTarget(0);
    while (simulation.alpha() > simulation.alphaMin()) simulation.tick();
  }

  /** Finishes a layout that stopped halfway, so nothing waits for ticks that never come. */
  settleSimulation(): void {
    this.stopLargeForceLoop();
    if (!this.simulation) return;
    const unsettled = this.simulation.alpha() > this.simulation.alphaMin();
    this.#settle(this.simulation);
    if (unsettled) this.options.onTick();
  }

  /** Lays the graph out again from its current positions after a force changed. */
  reheatSimulation(alpha: number): void {
    if (!this.simulation) return;
    this.simulation.alpha(alpha);
    if (this.#settlesAtOnce()) this.settleSimulation();
    else if (this.options.nodes().length >= LARGE_FORCE_NODE_THRESHOLD) this.resumeLargeForceLoop();
    else this.simulation.restart();
  }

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
    this.core.simNodeById.clear();
    this.core.lastPositionById.clear();
    this.core.lastPositionRefs = [];
    this.core.danglingLinks = [];
    this.core.edgeLabelWidthCache.clear();
    this.core.linkPaintVisibilityCache.clear();
    this.core.resolvedCssColorCache.clear();
    this.core.visibleCommunitiesCache = undefined;
    this.core.navigableLinksCache = undefined;
    this.core.boundNodeEls = new WeakSet();
    this.core.edgeLabelMeasureCanvas = undefined;
    this.core.edgeLabelMeasureCtx = undefined;
  }

  rebuildSimulation(): void {
    if (this.host.view !== '2d' || !this.viewport.d3) return;
    this.forceTickFrame.cancel();
    this.simulation?.stop();
    this.core.boundNodeEls = new WeakSet();

    const liveIds = new Set(this.core.catalogModel.nodes.map((n) => n.id));
    for (const id of this.core.lastPositionById.keys()) {
      if (!liveIds.has(id)) this.core.lastPositionById.delete(id);
    }

    const visible = this.core.visibleNodes();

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
      // Only the layout state carries over; a field the new record leaves out is gone.
      if (prev) return { x: prev.x, y: prev.y, vx: prev.vx, vy: prev.vy, fx: prev.fx, fy: prev.fy, ...n };
      const remembered = this.core.lastPositionById.get(n.id);
      return remembered ? { ...n, x: remembered.x, y: remembered.y } : { ...n };
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const { resolved: resolvedLinks, dangling: danglingLinks } =
      this.resolveLinksAgainst(byId);
    const links = resolvedLinks;
    this.core.danglingLinks = danglingLinks;

    const seedForSpawn = this.core.safeSeed;
    const linkDistance = this.core.safeLinkDistance;
    const jitterRadius = linkDistance / 2;
    const { safeWidth, safeHeight } = this.viewport;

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
      n.x = neighbor.x! + Math.cos(angle) * jitterRadius;
      n.y = (neighbor.y ?? 0) + Math.sin(angle) * jitterRadius;
    }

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
      .strength(this.core.safeChargeStrength);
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
          .radius((n: SimNode) => this.core.nodeRadius(n) + 10)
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

    if (this.#settlesAtOnce()) {
      const pinnedForSettle = new Set<string>();
      for (const n of nodes) {
        const hadKnownPosition =
          prevById.has(n.id) || this.core.lastPositionById.has(n.id);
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
      this.#settle(simulation);
      for (const n of nodes) {
        if (pinnedForSettle.has(n.id)) {
          n.fx = null;
          n.fy = null;
        }
      }
    } else if (isLargeForce && this.viewport.visible) {
      simulation.tick();
    }

    this.syncDanglingStubTargets();
    this.options.setNodes(nodes);
    this.core.simNodeById = byId;
    this.options.setLinks(links);

    this.core.lastPositionRefs = new Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      if (n.x != null && n.y != null) {
        const ref = this.core.lastPositionById.get(n.id) ?? { x: n.x, y: n.y };
        ref.x = n.x;
        ref.y = n.y;
        this.core.lastPositionById.set(n.id, ref);
        this.core.lastPositionRefs[i] = ref;
      }
    }
    this.core.layoutRevision += 1;

    if (isLargeForce && this.viewport.visible && !prefersReducedMotion(this.host) && this.core.safeSeed == null) {
      this.resumeLargeForceLoop();
    }

    this.announceHiddenNodeCount(nodes.length);
  }

  private announceHiddenNodeCount(visibleNodeCount: number): void {
    const totalNodeCount = this.core.catalogModel.nodes.length;
    const hiddenNodeCount = totalNodeCount - visibleNodeCount;
    if (
      totalNodeCount > 0 &&
      (hiddenNodeCount > 0 || this.#lastHiddenNodeCount > 0)
    ) {
      this.options.announce(this.messages.localize('graphNodesHidden', undefined, {
        hidden: getPlainNumberFormat(this.messages.locale()).format(hiddenNodeCount),
        total: getPlainNumberFormat(this.messages.locale()).format(totalNodeCount),
      }));
    }
    this.#lastHiddenNodeCount = hiddenNodeCount;
  }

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
    this.core.danglingLinks = dangling;
    this.syncDanglingStubTargets();
    this.simulation = undefined;
    this.chargeForce = undefined;
    this.linkForce = undefined;
    this.options.setNodes(nodes);
    this.core.simNodeById = byId;
    this.options.setLinks(resolved);
    this.core.lastPositionRefs = new Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      const ref = this.core.lastPositionById.get(n.id) ?? { x: n.x!, y: n.y! };
      ref.x = n.x!;
      ref.y = n.y!;
      this.core.lastPositionById.set(n.id, ref);
      this.core.lastPositionRefs[i] = ref;
    }
    this.core.layoutRevision += 1;
    this.announceHiddenNodeCount(nodes.length);
  }

  #rebuildLayeredLayout(visible: readonly LyraGraphNode[]): void {
    const boxes = visible.map((n) => {
      const r = this.core.nodeRadius(n);
      return { id: n.id, width: r * 2, height: r * 2 };
    });
    const visibleIds = new Set(visible.map((n) => n.id));
    const edges = this.core.catalogModel.links
      .filter((l) => visibleIds.has(l.source) && visibleIds.has(l.target))
      .map((l) => ({ source: l.source, target: l.target }));
    const { positions: raw } = this.options.layeredEngine()!({
      nodes: boxes,
      edges,
      options: { gapX: 12, gapY: this.core.safeLinkDistance },
    });

    const bounds = extent(raw.values(), (point) => point.x, (point) => point.y);
    const offsetX = raw.size
      ? this.viewport.safeWidth / 2 - (bounds!.minX + (bounds!.maxX - bounds!.minX) / 2)
      : this.viewport.safeWidth / 2;
    const offsetY = raw.size
      ? this.viewport.safeHeight / 2 - (bounds!.minY + (bounds!.maxY - bounds!.minY) / 2)
      : this.viewport.safeHeight / 2;

    const nodes: SimNode[] = visible.map((n) => {
      const p = raw.get(n.id)!;
      return { ...n, x: p.x + offsetX, y: p.y + offsetY };
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const { resolved, dangling } = this.resolveLinksAgainst(byId);
    this.core.danglingLinks = dangling;
    this.syncDanglingStubTargets();
    this.simulation = undefined;
    this.options.setNodes(nodes);
    this.core.simNodeById = byId;
    this.options.setLinks(resolved);
    this.core.lastPositionRefs = new Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      if (n.x != null && n.y != null) {
        const ref = this.core.lastPositionById.get(n.id) ?? { x: n.x, y: n.y };
        ref.x = n.x;
        ref.y = n.y;
        this.core.lastPositionById.set(n.id, ref);
        this.core.lastPositionRefs[i] = ref;
      }
    }
    this.core.layoutRevision += 1;
    this.announceHiddenNodeCount(nodes.length);
  }

  linkCoordinates(link: SimLink): { x1: number; y1: number; x2: number; y2: number } {
    const out = { x1: 0, y1: 0, x2: 0, y2: 0 };
    this.writeLinkCoordinates(link, out);
    return out;
  }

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
    const inset = Math.min(this.core.nodeRadius(target), distance);
    out.x2 = targetX - (dx / distance) * inset;
    out.y2 = targetY - (dy / distance) * inset;
  }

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

  #edgeLabelContext(): CanvasRenderingContext2D | null {
    if (this.core.edgeLabelMeasureCanvas?.ownerDocument !== this.host.ownerDocument) {
      this.core.edgeLabelMeasureCanvas = this.host.ownerDocument.createElement('canvas');
      this.core.edgeLabelMeasureCtx = this.core.edgeLabelMeasureCanvas.getContext('2d');
    }
    return this.core.edgeLabelMeasureCtx ?? null;
  }

  edgeLabelTooLong(link: SimLink, label: string): boolean {
    const { x1, y1, x2, y2 } = this.linkCoordinates(link);
    return this.edgeLabelWidth(label) > Math.hypot(x2 - x1, y2 - y1) * EDGE_LABEL_LENGTH_GATE_RATIO;
  }

  edgeLabelWidth(text: string): number {
    const cached = this.core.edgeLabelWidthCache.get(text);
    if (cached != null) return cached;
    const ctx = this.#edgeLabelContext();
    let width: number;
    if (ctx) {
      const fontFamily =
        this.viewport.computedStyle().getPropertyValue('--lr-font').trim() ||
        'sans-serif';
      ctx.font = `${this.core.edgeLabelFontPx()}px ${fontFamily}`;
      width = ctx.measureText(text).width;
    } else {
      width = text.length * this.core.edgeLabelFontPx() * 0.6;
    }
    if (this.core.edgeLabelWidthCache.size >= EDGE_LABEL_WIDTH_CACHE_MAX) {
      const oldest = this.core.edgeLabelWidthCache.keys().next().value;
      if (oldest !== undefined) this.core.edgeLabelWidthCache.delete(oldest);
    }
    this.core.edgeLabelWidthCache.set(text, width);
    return width;
  }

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
      return link ? { kind: 'link', id: this.core.linkKey(link) } : undefined;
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
        (link) => this.core.linkKey(link) === identity.id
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
            label: this.core.nodeTooltipText(node),
          })
        : '';
    }
    if (index < this.communityIndexBase()) {
      const link = this.navigableLinks()[index - this.linkIndexBase()];
      return link ? this.core.linkTooltipText(link) : '';
    }
    const entry = this.visibleCommunities()[index - this.communityIndexBase()];
    return entry
      ? this.messages.localize('graphCommunity', undefined, {
          label: this.communityText(entry.community),
          count: getPlainNumberFormat(this.messages.locale()).format(
            entry.members.length
          ),
        })
      : '';
  }

  graphItemAnnouncement(index: number): string {
    return this.messages.localize('graphItemAnnouncement', undefined, {
      item: this.graphItemText(index),
      index: getPlainNumberFormat(this.messages.locale()).format(index + 1),
      total: getPlainNumberFormat(this.messages.locale()).format(
        this.graphItemCount()
      ),
    });
  }
}
