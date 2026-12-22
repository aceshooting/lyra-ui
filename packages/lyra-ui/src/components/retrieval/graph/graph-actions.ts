import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { activeElementIn } from '../../../internal/active-element.js';
import type { LyraGraphCommunity } from './graph-model.js';
import { canonicalIdentityList } from '../retrieval-identity.js';
import type { GraphHost, GraphMessages, EdgeDetail, LyraGraphPickKind } from './graph-host.js';
import type { GraphScene, SimNode, SimLink } from './graph-scene.js';
import type { GraphViewport } from './graph-viewport.js';
import type { GraphSourceNavigator } from './graph-source-navigator.js';

const EXPAND_KEY_INTERVAL_MS = 500; // window for a double-Enter/Space to count as a double-activate

interface ActionOptions {
  columnsInvalid(): boolean;
  activeItem(): number;
  activateItem(index: number): void;
  scheduleCanvasDraw(): void;
}

/** One interaction model for activation, controlled selection, hover and roving focus. */
export class GraphActions {
  constructor(
    private readonly host: GraphHost,
    private readonly viewport: GraphViewport,
    private readonly scene: GraphScene,
    private readonly catalog: GraphSourceNavigator,
    private readonly messages: GraphMessages,
    private readonly options: ActionOptions,
  ) {}

  /** Keyed by node id: an index can name a different node after the graph changes between presses. */
  #lastKeyActivateNodeId: string | null = null;
  #lastKeyActivateTime = 0;
  #graphFocusGeneration = 0;
  /** The last activated item and when: the second press of an expand gesture never deselects it. */
  #lastActivation?: { id: string; time: number };
  canvasHover?:
    | { kind: 'node'; id: string }
    | {
        kind: 'link';
        id: string;
        detail: EdgeDetail;
      };
  /** The SVG node under the pointer: a rebuild that removes it still sends its `lr-node-leave`. */
  svgHoverNodeId?: string;

  onCommunityClick(community: LyraGraphCommunity): void {
    this.messages.emit('lr-community-activate', { communityId: community.id });
  }

  /** Computes and emits the selection intent for activating `id`; never assigns
   *  `selectedNodeIds`/`selectedEdgeIds` itself -- see the class doc's controlled-selection note. */
  emitSelectionIntent(
    kind: LyraGraphPickKind,
    id: string,
    toggle: boolean
  ): void {
    if (this.host.selectionMode === 'none') return;
    const selected = this.scene.isSelected(kind, id);
    const time = this.viewport.ownerWindow?.performance.now() ?? 0;
    const repeat =
      this.#lastActivation?.id === id &&
      time - this.#lastActivation.time <= EXPAND_KEY_INTERVAL_MS;
    this.#lastActivation = { id, time };
    if (this.host.selectionMode === 'single' || !toggle) {
      if (this.host.selectionMode === 'single' && selected) {
        if (!repeat)
          this.messages.emit('lr-selection-change', { selectedNodeIds: [], selectedEdgeIds: [] });
        return;
      }
      this.messages.emit(
        'lr-selection-change',
        kind === 'node'
          ? { selectedNodeIds: [id], selectedEdgeIds: [] }
          : { selectedNodeIds: [], selectedEdgeIds: [id] }
      );
      return;
    }
    const selectedNodeIds = canonicalIdentityList(this.host.selectedNodeIds);
    const selectedLinkIds = canonicalIdentityList(this.host.selectedEdgeIds);
    const nodeIds =
      kind === 'node'
        ? selected
          ? selectedNodeIds.filter((x) => x !== id)
          : [...selectedNodeIds, id]
        : selectedNodeIds;
    const linkIds =
      kind === 'link'
        ? selected
          ? selectedLinkIds.filter((x) => x !== id)
          : [...selectedLinkIds, id]
        : selectedLinkIds;
    this.messages.emit('lr-selection-change', { selectedNodeIds: nodeIds, selectedEdgeIds: linkIds });
  }

  clearSelection(): void {
    if (this.host.selectionMode === 'none') return;
    if (
      !canonicalIdentityList(this.host.selectedNodeIds).length &&
      !canonicalIdentityList(this.host.selectedEdgeIds).length
    )
      return;
    this.messages.emit('lr-selection-change', { selectedNodeIds: [], selectedEdgeIds: [] });
  }
  svgCursorItems: (HTMLElement | SVGElement)[] = [];

  /** Whether the user's focus sits on something outside this graph. The document reports only the
   *  outermost shadow host, so a graph composed in another component is judged by its own root. */
  focusIsElsewhere(): boolean {
    if (activeElementIn(this.host.shadowRoot) || activeElementIn(this.host.getRootNode() as Document | ShadowRoot) === this.host) return false;
    const active = activeElementIn(this.host.ownerDocument);
    return active !== null && active !== this.host.ownerDocument.body && active !== this.host.ownerDocument.documentElement;
  }

  selectionActionAuthority(): () => boolean {
    const current = this.catalog.sourceAuthority();
    const selectedNodes = this.host.selectedNodeIds, selectedEdges = this.host.selectedEdgeIds;
    const nodes = this.host.nodes, edges = this.host.edges, columns = this.host.graphColumns;
    const view = this.host.view, renderer = this.host.renderer, mode = this.host.selectionMode;
    const hiddenTypes = this.host.hiddenTypes;
    // Listeners can synchronously replace data or selection before Lit renders. A same-turn
    // reconnect also retires the action.
    return () => current() && selectedNodes === this.host.selectedNodeIds && selectedEdges === this.host.selectedEdgeIds &&
      view === this.host.view && renderer === this.host.renderer && mode === this.host.selectionMode && hiddenTypes === this.host.hiddenTypes &&
      (this.catalog.sourceMode || (columns === this.host.graphColumns && !this.options.columnsInvalid() &&
        (columns !== undefined || (nodes === this.host.nodes && edges === this.host.edges))));
  }

  onNodeClick(node: SimNode, e?: MouseEvent | KeyboardEvent): void {
    if (this.catalog.sourceDiagramBlocked) return;
    const current = this.selectionActionAuthority();
    const detail = { nodeId: node.id, x: node.x ?? 0, y: node.y ?? 0 };
    this.messages.emit('lr-node-activate', { ...detail });
    if (current()) this.emitSelectionIntent('node', node.id, !!(e?.ctrlKey || e?.metaKey));
  }

  onLinkClick(link: SimLink, e?: MouseEvent | KeyboardEvent): void {
    if (this.catalog.sourceDiagramBlocked) return;
    const current = this.selectionActionAuthority();
    this.messages.emit('lr-edge-activate', this.linkHoverDetail(link));
    if (current()) this.emitSelectionIntent(
      'link',
      this.scene.linkKey(link),
      !!(e?.ctrlKey || e?.metaKey)
    );
  }

  onNodeEnter(node: SimNode, e: MouseEvent): void {
    if (this.viewport.isDragging || this.viewport.isPanning || this.viewport.isCameraTweening) return;
    (e.currentTarget as SVGElement).setAttribute('data-hovered', '');
    this.svgHoverNodeId = node.id;
    this.messages.emit('lr-node-enter', { nodeId: node.id });
  }

  onNodeLeave(node: SimNode, e: MouseEvent): void {
    if (this.svgHoverNodeId !== node.id) return;
    (e.currentTarget as SVGElement).removeAttribute('data-hovered');
    this.svgHoverNodeId = undefined;
    this.messages.emit('lr-node-leave', { nodeId: node.id });
  }

  /** Forgets SVG hover silently when its surface leaves the document or the 2D view: no pointer
   *  leave arrives for a detached element, so the next entry starts a fresh hover. */
  retireSvgHover(): void {
    this.svgHoverNodeId = undefined;
    for (const element of this.host.renderRoot.querySelectorAll('[data-hovered]')) element.removeAttribute('data-hovered');
  }

  onNodeDblClick(node: SimNode, e: MouseEvent): void {
    // Suppress d3 double-click zoom only on nodes. Background double-clicks still zoom.
    e.stopPropagation();
    this.messages.emit('lr-node-expand', { nodeId: node.id });
  }

  onLinkEnter(link: SimLink, e: MouseEvent): void {
    if (this.viewport.isDragging || this.viewport.isPanning || this.viewport.isCameraTweening) return;
    (e.currentTarget as SVGElement).setAttribute('data-hovered', '');
    this.emitEdgeHover('enter', this.linkHoverDetail(link));
  }

  linkHoverDetail(
    link: SimLink
  ): EdgeDetail {
    const source =
      typeof link.source === 'object'
        ? (link.source as SimNode).id
        : String(link.source);
    const target =
      typeof link.target === 'object'
        ? (link.target as SimNode).id
        : String(link.target);
    return {
      sourceNodeId: source,
      targetNodeId: target,
      ...(link.id ? { edgeId: link.id } : {}),
    };
  }

  onLinkLeave(link: SimLink, e: MouseEvent): void {
    const element = e.currentTarget as SVGElement;
    if (!element.hasAttribute('data-hovered')) return;
    element.removeAttribute('data-hovered');
    this.emitEdgeHover('leave', this.linkHoverDetail(link));
  }

  /** Emits one canonical hover event with an independent detail object. */
  emitEdgeHover(
    phase: 'enter' | 'leave',
    detail: EdgeDetail
  ): void {
    this.messages.emit(phase === 'enter' ? 'lr-edge-enter' : 'lr-edge-leave', { ...detail });
  }

  onGraphItemFocus(index: number): void {
    if (this.scene.normalizedGraphItem(index) < 0) return;
    this.options.activateItem(index);
  }

  private focusGraphItem(index: number): void {
    const normalized = this.scene.normalizedGraphItem(index);
    if (normalized < 0) return;
    this.options.activateItem(normalized);
    const generation = ++this.#graphFocusGeneration, owner = this.host.ownerDocument;
    void this.host.updateComplete.then(() => {
      // A later move, a disconnect or focus the user already took elsewhere wins over this move.
      if (generation !== this.#graphFocusGeneration || !this.host.isConnected || this.host.ownerDocument !== owner ||
        this.options.activeItem() !== normalized) return;
      if (this.focusIsElsewhere()) return;
      this.focusGraphItemElement(normalized);
    });
  }

  focusGraphItemElement(index: number): void {
    if (this.host.renderer === 'canvas') {
      this.host.renderRoot.querySelector<HTMLElement>('[part="cursor-item"]')?.focus();
      this.options.scheduleCanvasDraw();
      return;
    }
    this.svgCursorItems[index]?.focus();
  }

  /**
   * The forward physical arrow key (`ArrowRight` in LTR, `ArrowLeft` under
   * `dir="rtl"` — see `effectiveDirection`) moves to the next roving-tabindex item, the
   * backward one to the previous, in flat array order (`simNodes`, then
   * `simLinks`, then community hulls) — the same `forwardKey`/`backwardKey` swap this library's
   * other "physical arrow key drives sequential previous/next" components
   * (`<lr-tab-group>`, `<lr-slider>`, `<lr-segmented>`) apply under RTL.
   * `ArrowDown`/`ArrowUp` always mean next/previous regardless of direction.
   */
  onGraphKeyDown(
    e: KeyboardEvent,
    index: number,
    activate: (e: KeyboardEvent) => void
  ): void {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.altKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      if (this.host.selectionMode !== 'multiple' && (e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (e.repeat) return;
      this.onGraphItemFocus(index);
      activate(e);
      const node = index < this.scene.simNodes.length ? this.scene.simNodes[index] : undefined;
      if (node) {
        const now = this.viewport.ownerWindow?.performance.now() ?? 0;
        if (
          this.#lastKeyActivateNodeId === node.id &&
          now - this.#lastKeyActivateTime <= EXPAND_KEY_INTERVAL_MS
        ) {
          this.messages.emit('lr-node-expand', { nodeId: node.id });
          this.#lastKeyActivateNodeId = null;
        } else {
          this.#lastKeyActivateNodeId = node.id;
          this.#lastKeyActivateTime = now;
        }
      }
      return;
    }
    if (shouldIgnoreNavigationKey(e)) return;
    const count = this.scene.graphItemCount();
    if (!count) return;
    const isRtl = this.messages.direction() === 'rtl';
    const forwardKey = isRtl ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = isRtl ? 'ArrowRight' : 'ArrowLeft';
    let next = index;
    if (e.key === forwardKey || e.key === 'ArrowDown')
      next = Math.min(count - 1, index + 1);
    else if (e.key === backwardKey || e.key === 'ArrowUp')
      next = Math.max(0, index - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = count - 1;
    else return;
    e.preventDefault();
    this.focusGraphItem(next);
  }
}
