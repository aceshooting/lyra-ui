import { nothing } from 'lit';
import { readCanvasRgba } from '../../../internal/canvas-color.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { finiteRange } from '../../../internal/numbers.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import { graphChunks } from './graph-chunks.js';
import {
  categoricalPaletteColor,
  graphLinkIdentity,
  ownGraphText,
  sanitizeNodeColor,
  type LyraGraphCommunity,
  type LyraGraphEdge,
  type LyraGraphNode,
  type NormalizedGraphModel,
} from './graph-model.js';
import { canonicalIdentityList } from '../retrieval-identity.js';
import { createLazySurfaceProxy } from './graph-lazy-proxy.js';
import type { GraphHost, GraphMessages, GraphSceneCore, LyraGraphNodeLabelsMode, LyraGraphPickKind, SimLink, SimNode } from './graph-host.js';
import type { GraphSourceNavigator } from './graph-source-navigator.js';
import type { GraphViewport } from './graph-viewport.js';
import type { Graph2dScene, Scene2dOptions } from './graph-2d-scene.js';

export type { SimLink, SimNode };

const DEFAULT_EDGE_LABEL_FONT_PX = 10;
export const FOCUS_HALO_PADDING = 6;
export const HULL_PADDING = 24;
export const NODE_LABEL_MIN_ZOOM = 0.5;
const MIN_RADIUS = 6;
const MAX_RADIUS = 24;

const identitySets = new WeakMap<readonly string[], ReadonlySet<string>>();

/** A controlled id list as a Set, built once per list: every drawn item asks for membership. */
export function identitySet(values: readonly string[]): ReadonlySet<string> {
  const ids = canonicalIdentityList(values);
  let set = identitySets.get(ids);
  if (!set) identitySets.set(ids, (set = new Set(ids)));
  return set;
}

interface SceneOptions extends Scene2dOptions {
  seed(): number | undefined;
  chargeStrength(): number;
  linkDistance(): number;
  edgeLabelMinZoom(): number;
}

const SCENE_OWN_KEYS: ReadonlySet<PropertyKey> = new Set([
  'safeSeed',
  'safeChargeStrength',
  'safeLinkDistance',
  'safeEdgeLabelMinZoom',
  'simNodes',
  'simLinks',
  'catalogModel',
  'simNodeById',
  'danglingLinks',
  'lastPositionById',
  'lastPositionRefs',
  'layoutRevision',
  'pendingPresetFit',
  'boundNodeEls',
  'edgeLabelWidthCache',
  'edgeLabelMeasureCanvas',
  'edgeLabelMeasureCtx',
  'linkPaintVisibilityCache',
  'resolvedCssColorCache',
  'navigableLinksCache',
  'visibleCommunitiesCache',
  'nodeRadius',
  'safeLinkWidth',
  'isInteractiveLink',
  'resolvedNodeLabelsMode',
  'nodeShape',
  'nodeFill',
  'visibleNodes',
  'resolveCssColorWithProbe',
  'createCanvasColorProbe',
  'withCanvasColorResolver',
  'isSelected',
  'paintedCurrent',
  'isDimmed',
  'linkKey',
  'nodeAccessibleText',
  'nodeTooltipText',
  'linkAccessibleText',
  'linkTooltipText',
  'edgeLabelFontPx',
  'ensure2dLoaded',
  'releaseDetachedState',
]);
const SCENE_FALLBACK_METHODS: ReadonlySet<PropertyKey> = new Set([
  'rebuildSimulation',
  'syncDanglingStubTargets',
  'syncLastPositions',
  'stopLargeForceLoop',
  'pauseLargeForceForHover',
  'resumeLargeForceLoop',
  'settleSimulation',
  'reheatSimulation',
]);

// oxlint-disable-next-line typescript/no-unsafe-declaration-merging -- createLazySurfaceProxy() supplies the merged members from the lazy runtime.
export interface GraphScene extends Omit<Graph2dScene, 'releaseDetachedState'> {}

/** Shared graph model, paint resolution and accessible naming, with lazy 2D simulation/layout delegation. */
// oxlint-disable-next-line typescript/no-unsafe-declaration-merging -- createLazySurfaceProxy() supplies the merged members from the lazy runtime.
export class GraphScene implements GraphSceneCore {
  #scene2d?: Graph2dScene;
  #scene2dLoad?: Promise<void>;
  #applyOverrides!: (runtime: Graph2dScene) => void;

  simNodeById = new Map<string, SimNode>();
  danglingLinks: SimLink[] = [];
  lastPositionById = new Map<string, { x: number; y: number }>();
  lastPositionRefs: { x: number; y: number }[] = [];
  layoutRevision = 0;
  pendingPresetFit = false;
  boundNodeEls = new WeakSet<Element>();
  edgeLabelWidthCache = new Map<string, number>();
  edgeLabelMeasureCanvas?: HTMLCanvasElement;
  edgeLabelMeasureCtx?: CanvasRenderingContext2D | null;
  readonly linkPaintVisibilityCache = new Map<string, boolean>();
  readonly resolvedCssColorCache = new Map<string, string>();
  navigableLinksCache?: SimLink[];
  visibleCommunitiesCache?: { community: LyraGraphCommunity; members: SimNode[] }[];
  #nodeTypeIndex?: [readonly LyraNodeTypeStyle[], Map<string, [LyraNodeTypeStyle, number]>];

  constructor(
    private readonly host: GraphHost,
    private readonly viewport: GraphViewport,
    private readonly catalog: Pick<GraphSourceNavigator, 'graphModel'>,
    private readonly messages: GraphMessages,
    private readonly options: SceneOptions,
  ) {
    const { proxy, applyPendingOverrides } = createLazySurfaceProxy<GraphScene, Graph2dScene>(
      this,
      () => this.#scene2d,
      SCENE_OWN_KEYS,
      SCENE_FALLBACK_METHODS,
    );
    this.#applyOverrides = applyPendingOverrides;
    return proxy;
  }

  ensure2dLoaded(): Promise<void> {
    if (this.#scene2d) return Promise.resolve();
    if (this.#scene2dLoad) return this.#scene2dLoad;
    const pending = graphChunks.scene().then(({ Graph2dScene }) => {
      const runtime = new Graph2dScene(this.host, this.viewport, this, this.messages, this.options);
      this.#applyOverrides(runtime);
      this.#scene2d = runtime;
    }).finally(() => {
      if (this.#scene2dLoad === pending) this.#scene2dLoad = undefined;
    });
    this.#scene2dLoad = pending;
    return pending;
  }

  releaseDetachedState(): void {
    this.#nodeTypeIndex = undefined;
    if (this.#scene2d) {
      this.#scene2d.releaseDetachedState();
      return;
    }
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

  // Safe pre-load defaults for queries that can run before 2D settles.
  graphItemCount(): number { return 0; }
  normalizedGraphItem(_index?: number): number { return -1; }
  graphItemAnnouncement(_index: number): string { return ''; }

  get safeSeed(): number | undefined { return this.options.seed(); }
  get safeChargeStrength(): number { return this.options.chargeStrength(); }
  get safeLinkDistance(): number { return this.options.linkDistance(); }
  get safeEdgeLabelMinZoom(): number { return this.options.edgeLabelMinZoom(); }
  get simNodes(): SimNode[] { return this.options.nodes(); }
  get simLinks(): SimLink[] { return this.options.links(); }
  get catalogModel(): NormalizedGraphModel { return this.catalog.graphModel; }

  nodeRadius(n: LyraGraphNode): number {
    const r = n.radius ?? (MIN_RADIUS + MAX_RADIUS) / 2;
    return Number.isFinite(r)
      ? Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, r))
      : (MIN_RADIUS + MAX_RADIUS) / 2;
  }

  safeLinkWidth(link: Pick<LyraGraphEdge, 'width'>): number {
    return finiteRange(link.width ?? 1.5, 1.5, 0);
  }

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
    const visible = readCanvasRgba(this.host.ownerDocument, color)?.[3] !== 0;
    this.linkPaintVisibilityCache.set(color, visible);
    return visible;
  }

  get resolvedNodeLabelsMode(): LyraGraphNodeLabelsMode {
    return this.host.nodeLabels ?? (this.host.renderer === 'canvas' ? 'zoom' : 'always');
  }

  #nodeTypeEntry(node: LyraGraphNode): [LyraNodeTypeStyle, number] | undefined {
    const types = this.catalog.graphModel.nodeTypes;
    if (this.#nodeTypeIndex?.[0] !== types) {
      // The palette counts labeled types; the others keep the slot of their position. One entry object
      // listed twice keeps its first slot.
      const slots = new Map<unknown, number>();
      let labeled = 0;
      for (const type of types) {
        if (typeof type?.label !== 'string' || type.label.trim().length === 0) continue;
        if (!slots.has(type)) slots.set(type, labeled);
        labeled++;
      }
      this.#nodeTypeIndex = [
        types,
        new Map(types.map((type, index): [string, [LyraNodeTypeStyle, number]] => [type.id, [type, slots.get(type) ?? index]])),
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

  nodeFill(node: LyraGraphNode): string | undefined {
    const ownColor = sanitizeNodeColor(node.color);
    if (ownColor) return ownColor;
    const entry = this.#nodeTypeEntry(node);
    if (!entry) return undefined;
    return sanitizeNodeColor(entry[0].color) || categoricalPaletteColor(entry[1]);
  }

  visibleNodes(): readonly LyraGraphNode[] {
    const hiddenTypes = canonicalIdentityList(this.host.hiddenTypes);
    if (!hiddenTypes.length) return this.catalog.graphModel.nodes;
    const hidden = new Set(hiddenTypes);
    return this.catalog.graphModel.nodes.filter(
      (n) => n.type == null || !hidden.has(n.type)
    );
  }

  resolveCssColorWithProbe(value: string, probe: HTMLElement): string {
    const cached = this.resolvedCssColorCache.get(value);
    if (cached !== undefined) return cached;
    probe.style.color = '';
    probe.style.color = value;
    const resolved = this.viewport.ownerWindow?.getComputedStyle(probe).color.trim();
    const result = resolved || this.viewport.computedStyle().color || 'transparent';
    this.resolvedCssColorCache.set(value, result);
    return result;
  }

  createCanvasColorProbe(): HTMLElement {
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

  withCanvasColorResolver<T>(callback: (resolve: (value: string) => string) => T): T {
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

  edgeLabelFontPx(): number {
    const raw = this.viewport.computedStyle()
      .getPropertyValue('--lr-font-size-2xs')
      .trim();
    return resolveCssTokenLength(raw, { host: this.host }) ?? DEFAULT_EDGE_LABEL_FONT_PX;
  }
}
