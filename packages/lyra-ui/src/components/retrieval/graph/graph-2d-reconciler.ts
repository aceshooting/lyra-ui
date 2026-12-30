import type { PropertyValues } from 'lit';
import { activeElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { devWarnOnce } from '../../../internal/dev-warning.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { canonicalIdentityList } from '../retrieval-identity.js';
import { hasD3Force } from './graph-loader.js';
import { Graph2dActions, type GraphHover } from './graph-2d-actions.js';
import { Graph2dCamera } from './graph-2d-camera.js';
import type { GraphActions } from './graph-actions.js';
import type { GraphCanvasSurface } from './graph-canvas-surface.js';
import type { GraphHost, GraphMessages, SimNode } from './graph-host.js';
import { HULL_PADDING, type GraphScene } from './graph-scene.js';
import type { GraphSourceNavigator } from './graph-source-navigator.js';
import type { GraphSvgSurface } from './graph-svg-surface.js';
import type { GraphViewport } from './graph-viewport.js';

function sameIds(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined,
): boolean {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((id, index) => id === b[index]);
}

export interface Graph2dReconcilerHooks {
  readonly setActiveGraphItem: (index: number) => void;
  readonly setGraphLiveText: (text: string) => void;
  readonly lastAppliedFocusNodeId: () => string | null;
  readonly setLastAppliedFocusNodeId: (id: string | null) => void;
  readonly focusNode: (id: string) => void;
}

/** Instantiates and wires the lazily loaded 2D camera, roving actions, and reconciler in one chunk. */
export function createGraph2dReconciler(
  host: GraphHost,
  viewport: GraphViewport,
  scene: GraphScene,
  actions: GraphActions,
  catalog: GraphSourceNavigator,
  canvasSurface: GraphCanvasSurface,
  svgSurface: GraphSvgSurface,
  messages: GraphMessages,
  hooks: Graph2dReconcilerHooks,
): Graph2dReconciler {
  viewport.attach2d(new Graph2dCamera(host, viewport, messages, viewport.camera2dOptions()));
  actions.attach2d(new Graph2dActions(host, viewport, scene, messages, actions.actions2dOptions()));
  return new Graph2dReconciler(
    host,
    viewport,
    scene,
    actions,
    catalog,
    canvasSurface,
    svgSurface,
    messages,
    hooks,
  );
}

/** Handles 2D graph `willUpdate`/`updated` structural diffing, hover eviction, roving cursor repair, and force retuning. */
export class Graph2dReconciler {
  #presetFitted = false;
  #svgCursorElement?: HTMLElement | SVGElement;
  #pendingGraphItemFocus: number | 'base' | undefined;
  #repairGraphItemFocus?: number;

  constructor(
    private readonly host: GraphHost,
    private readonly viewport: GraphViewport,
    private readonly scene: GraphScene,
    private readonly actions: GraphActions,
    private readonly catalog: GraphSourceNavigator,
    private readonly canvasSurface: GraphCanvasSurface,
    private readonly svgSurface: GraphSvgSurface,
    private readonly messages: GraphMessages,
    private readonly hooks: Graph2dReconcilerHooks,
  ) {}

  clearPendingFocus(): void {
    this.#pendingGraphItemFocus = undefined;
  }

  reconcileWillUpdate(changed: PropertyValues, sourceSceneChanged: boolean, wasMounting: boolean): void {
    const hiddenTypesChanged = changed.has('hiddenTypes') && !sameIds(
      canonicalIdentityList((changed.get('hiddenTypes') as string[] | undefined) ?? []),
      canonicalIdentityList(this.host.hiddenTypes),
    );
    const structureChanged = this.viewport.d3 && (
      sourceSceneChanged
      || changed.has('sourceModelVersion')
      || (!this.catalog.sourceMode && (changed.has('nodes') || changed.has('edges')))
      || hiddenTypesChanged
      || changed.has('layout')
      || (this.host.layout === 'layered' && changed.has('edgeDistance'))
    );
    const graphItemsChanged = Boolean(
      structureChanged || changed.has('simNodes') || changed.has('communities'),
    );
    const activePart = shadowFocusTarget(this.host)?.getAttribute('part') ?? '';
    const focusedGraphItem = ['node', 'link', 'hull', 'cursor-item'].includes(activePart);
    const hadGraphItemFocus = graphItemsChanged && focusedGraphItem;
    if (
      !graphItemsChanged && focusedGraphItem && !wasMounting
      && (changed.has('nodeTypes') || changed.has('renderer') || changed.has('withEdgeLabels') || changed.has('nodeLabels'))
    ) {
      this.#repairGraphItemFocus = this.scene.normalizedGraphItem();
    }
    const previousIndex = this.scene.normalizedGraphItem();
    const previousIdentity = graphItemsChanged ? this.scene.graphItemIdentity(previousIndex) : undefined;

    if (structureChanged && this.host.isConnected) {
      if (this.canvasSurface.canvasDragInvalid) this.canvasSurface.cancelGestures();
      this.scene.rebuildSimulation();
      if (this.host.renderer === 'svg' && this.scene.simNodes.length + this.scene.simLinks.length > 1_000) {
        devWarnOnce(
          'lr-graph-svg-scale',
          '<lr-graph>: renderer="svg" draws every node and link as DOM; use renderer="canvas" above about 1,000 of them.',
        );
      }
      this.scene.navigableLinksCache = undefined;
      const removed = (hover: GraphHover) => hover.kind === 'node'
        ? !this.scene.simNodeById.has(hover.id)
        : !this.scene.navigableLinks().some((link) => this.scene.linkKey(link) === hover.id);
      const hovered = this.actions.svgHover;
      if (hovered && removed(hovered)) {
        this.actions.retireSvgHover();
        if (hovered.kind === 'node') this.messages.emit('lr-node-leave', { nodeId: hovered.id });
        else this.actions.emitEdgeHover('leave', hovered.detail);
      }
      if (this.actions.canvasHover && removed(this.actions.canvasHover)) {
        this.canvasSurface.updateCanvasTooltip(undefined, 0, 0);
        this.canvasSurface.updateCanvasHover(undefined);
      }
    }

    if (graphItemsChanged) {
      this.scene.visibleCommunitiesCache = undefined;
      const retainedIndex = previousIdentity ? this.scene.graphItemIndex(previousIdentity) : -1;
      const nextIndex = retainedIndex >= 0 ? retainedIndex : this.scene.normalizedGraphItem(previousIndex);
      this.hooks.setActiveGraphItem(nextIndex >= 0 ? nextIndex : 0);
      if (hadGraphItemFocus) {
        this.#pendingGraphItemFocus = nextIndex >= 0 ? nextIndex : 'base';
        if (nextIndex >= 0) this.hooks.setGraphLiveText(this.scene.graphItemAnnouncement(nextIndex));
      }
    }

    const selectedNodeIdsChanged = changed.has('selectedNodeIds') && !sameIds(
      canonicalIdentityList((changed.get('selectedNodeIds') as string[] | undefined) ?? []),
      canonicalIdentityList(this.host.selectedNodeIds),
    );
    const selectedLinkIdsChanged = changed.has('selectedEdgeIds') && !sameIds(
      canonicalIdentityList((changed.get('selectedEdgeIds') as string[] | undefined) ?? []),
      canonicalIdentityList(this.host.selectedEdgeIds),
    );
    if ((selectedNodeIdsChanged || selectedLinkIdsChanged) && !wasMounting) {
      this.hooks.setGraphLiveText(this.messages.localize('graphSelectionCount', undefined, {
        count: getPlainNumberFormat(this.messages.locale()).format(
          canonicalIdentityList(this.host.selectedNodeIds).length
          + canonicalIdentityList(this.host.selectedEdgeIds).length,
        ),
      }));
    }
  }

  reconcileUpdated(changed: PropertyValues, reuseDrawing: boolean, paintUpdate: boolean): void {
    if (!this.viewport.d3) return;
    if (!changed.has('nodes') && !changed.has('edges') && !changed.has('hiddenTypes')) {
      if (
        hasD3Force(this.viewport.d3) &&
        this.scene.simulation &&
        (changed.has('width') || changed.has('height') || changed.has('containerSize') || changed.has('fitTo'))
      ) {
        this.scene.simulation.force(
          'center',
          this.viewport.d3.forceCenter(this.viewport.safeWidth / 2, this.viewport.safeHeight / 2),
        );
        this.scene.reheatSimulation(0.1);
      }
      if (this.scene.simulation && (changed.has('chargeStrength') || changed.has('edgeDistance'))) {
        if (changed.has('chargeStrength')) this.scene.chargeForce?.strength(this.scene.safeChargeStrength);
        if (changed.has('edgeDistance')) this.scene.linkForce?.distance(this.scene.safeLinkDistance);
        this.scene.reheatSimulation(0.3);
      }
    }
    const previousSurface = this.viewport.zoomedEl;
    this.svgSurface.applyInteractions(changed, reuseDrawing);
    if (this.host.renderer === 'svg') {
      if (!reuseDrawing) {
        this.actions.svgCursorItems = [
          ...this.host.renderRoot.querySelectorAll<SVGElement>('[part="node"]'),
          ...this.host.renderRoot.querySelectorAll<SVGElement>('[part="link"][tabindex]'),
          ...this.host.renderRoot.querySelectorAll<SVGElement>('[part="hull"]'),
        ];
      }
      const next = this.actions.svgCursorItems[this.scene.normalizedGraphItem()];
      if (this.#svgCursorElement !== next && this.#svgCursorElement?.hasAttribute('tabindex')) this.#svgCursorElement.setAttribute('tabindex', '-1');
      next?.setAttribute('tabindex', '0');
      this.#svgCursorElement = next;
    }
    if (this.host.renderer === 'canvas' && reuseDrawing) this.canvasSurface.scheduleCanvasDraw();
    else this.canvasSurface.applyCanvasInteractions(changed, paintUpdate);
    if (this.host.layout !== 'preset' || previousSurface !== this.viewport.zoomedEl) this.#presetFitted = false;
    if (this.host.layout === 'preset' && !this.#presetFitted && this.scene.simNodes.length) {
      this.#presetFitted = this.viewport.fitImmediate2d({
        simNodes: this.scene.simNodes,
        nodeRadius: (node) => this.scene.nodeRadius(node as SimNode),
        visibleCommunityHulls: () => this.scene.visibleCommunities().map((entry) => this.scene.communityHull(entry.members)),
        hullPadding: HULL_PADDING,
      });
    }
    this.viewport.resumeMeasuredCamera();
    if (this.host.focusNodeId == null) {
      this.hooks.setLastAppliedFocusNodeId(null);
    } else if (
      !this.catalog.sourceMode
      && this.host.focusNodeId !== this.hooks.lastAppliedFocusNodeId()
      && this.scene.simNodeById.has(this.host.focusNodeId)
    ) {
      this.hooks.setLastAppliedFocusNodeId(this.host.focusNodeId);
      this.hooks.focusNode(this.host.focusNodeId);
    }
    if (!this.viewport.visible) this.scene.simulation?.stop();
    this.svgSurface.updateFocusHalo();
    const pendingFocus = this.#pendingGraphItemFocus;
    if (pendingFocus !== undefined) {
      this.#pendingGraphItemFocus = undefined;
      if (pendingFocus === 'base') {
        (
          this.host.renderRoot.querySelector('[part="canvas"], [part="svg"], [part="base"][tabindex]') as
            | HTMLElement
            | SVGElement
            | null
        )?.focus();
      } else {
        this.actions.focusGraphItemElement(pendingFocus);
      }
    }
    const repair = this.#repairGraphItemFocus;
    this.#repairGraphItemFocus = undefined;
    if (repair !== undefined && repair >= 0 && !activeElementIn(this.host.shadowRoot)) {
      if (!this.actions.focusIsElsewhere()) this.actions.focusGraphItemElement(repair);
    }
  }
}
