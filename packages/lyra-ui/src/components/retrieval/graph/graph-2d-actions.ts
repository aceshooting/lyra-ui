import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { activeElementIn, mayRestoreHostFocus } from '../../../internal/active-element.js';
import type { EdgeDetail, GraphHost, GraphMessages, GraphSceneCore, GraphViewportCore, SimLink, SimNode } from './graph-host.js';

const EXPAND_KEY_INTERVAL_MS = 500;

export type GraphHover =
  | { kind: 'node'; id: string }
  | { kind: 'link'; id: string; detail: EdgeDetail };

export interface Graph2dActionsOptions {
  activeItem(): number;
  activateItem(index: number): void;
  scheduleCanvasDraw(): void;
  linkHoverDetail(link: SimLink): EdgeDetail;
  emitEdgeHover(phase: 'enter' | 'leave', detail: EdgeDetail): void;
}

/** The painted element of an SVG item; its hit area is the element right before it. */
function paintedPart(e: MouseEvent): Element {
  const element = e.currentTarget as Element;
  return element.hasAttribute('data-hit-area') ? element.nextElementSibling ?? element : element;
}

/** Whether the pointer only crosses between the painted element and its own hit area. */
function staysOnItem(painted: Element, e: MouseEvent): boolean {
  return e.relatedTarget !== null &&
    (e.relatedTarget === painted || e.relatedTarget === painted.previousElementSibling);
}

/** Lazily loaded 2D hover state and roving keyboard navigation. */
export class Graph2dActions {
  readonly #host: GraphHost;
  readonly #viewport: GraphViewportCore;
  readonly #scene: GraphSceneCore;
  readonly #messages: GraphMessages;
  readonly #options: Graph2dActionsOptions;

  constructor(
    host: GraphHost,
    viewport: GraphViewportCore,
    scene: GraphSceneCore,
    messages: GraphMessages,
    options: Graph2dActionsOptions,
  ) {
    this.#host = host;
    this.#viewport = viewport;
    this.#scene = scene;
    this.#messages = messages;
    this.#options = options;
  }

  #lastKeyActivateNodeId: string | null = null;
  #lastKeyActivateTime = 0;
  #graphFocusGeneration = 0;
  canvasHover?: GraphHover;
  svgHover?: GraphHover;
  svgCursorItems: (HTMLElement | SVGElement)[] = [];

  focusIsElsewhere(): boolean {
    return !mayRestoreHostFocus(this.#host);
  }

  onNodeEnter(node: SimNode, e: MouseEvent): void {
    if (this.#viewport.isDragging || this.#viewport.isPanning || this.#viewport.isCameraTweening) return;
    const painted = paintedPart(e);
    painted.setAttribute('data-hovered', '');
    if (this.svgHover?.kind === 'node' && this.svgHover.id === node.id) return;
    this.svgHover = { kind: 'node', id: node.id };
    this.#messages.emit('lr-node-enter', { nodeId: node.id });
  }

  onNodeLeave(node: SimNode, e: MouseEvent): void {
    const painted = paintedPart(e);
    if (this.svgHover?.kind !== 'node' || this.svgHover.id !== node.id || staysOnItem(painted, e)) return;
    painted.removeAttribute('data-hovered');
    this.svgHover = undefined;
    this.#messages.emit('lr-node-leave', { nodeId: node.id });
  }

  retireSvgHover(): void {
    this.svgHover = undefined;
    for (const element of this.#host.renderRoot.querySelectorAll('[data-hovered]')) element.removeAttribute('data-hovered');
  }

  onNodeDblClick(node: SimNode, e: MouseEvent): void {
    e.stopPropagation();
    this.#messages.emit('lr-node-expand', { nodeId: node.id });
  }

  onLinkEnter(link: SimLink, e: MouseEvent): void {
    if (this.#viewport.isDragging || this.#viewport.isPanning || this.#viewport.isCameraTweening) return;
    const painted = paintedPart(e);
    const id = this.#scene.linkKey(link);
    painted.setAttribute('data-hovered', '');
    if (this.svgHover?.kind === 'link' && this.svgHover.id === id) return;
    const detail = this.#options.linkHoverDetail(link);
    this.svgHover = { kind: 'link', id, detail };
    this.#options.emitEdgeHover('enter', detail);
  }

  onLinkLeave(link: SimLink, e: MouseEvent): void {
    const painted = paintedPart(e);
    const hover = this.svgHover;
    if (hover?.kind !== 'link' || hover.id !== this.#scene.linkKey(link) || staysOnItem(painted, e)) return;
    painted.removeAttribute('data-hovered');
    this.svgHover = undefined;
    this.#options.emitEdgeHover('leave', hover.detail);
  }

  onGraphItemFocus(index: number): void {
    if (this.#scene.normalizedGraphItem(index) < 0) return;
    this.#options.activateItem(index);
  }

  focusGraphItem(index: number): void {
    const normalized = this.#scene.normalizedGraphItem(index);
    if (normalized < 0) return;
    this.#options.activateItem(normalized);
    const generation = ++this.#graphFocusGeneration, owner = this.#host.ownerDocument;
    const origin = activeElementIn(this.#host.shadowRoot);
    void this.#host.updateComplete.then(() => {
      if (generation !== this.#graphFocusGeneration || !this.#host.isConnected || this.#host.ownerDocument !== owner ||
        this.#options.activeItem() !== normalized) return;
      // Focus may also have moved to another control of the graph itself, such as the source search.
      const active = activeElementIn(this.#host.shadowRoot);
      if ((active && active !== origin) || this.focusIsElsewhere()) return;
      this.focusGraphItemElement(normalized);
    });
  }

  focusGraphItemElement(index: number): void {
    if (this.#host.renderer === 'canvas') {
      this.#host.renderRoot.querySelector<HTMLElement>('[part="cursor-item"]')?.focus();
      this.#options.scheduleCanvasDraw();
      return;
    }
    this.svgCursorItems[index]?.focus();
  }

  onGraphKeyDown(
    e: KeyboardEvent,
    index: number,
    activate: (e: KeyboardEvent) => void
  ): void {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.altKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      if (this.#host.selectionMode !== 'multiple' && (e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (e.repeat) return;
      this.onGraphItemFocus(index);
      activate(e);
      const node = index < this.#scene.simNodes.length ? this.#scene.simNodes[index] : undefined;
      if (node) {
        const now = this.#viewport.ownerWindow?.performance.now() ?? 0;
        if (
          this.#lastKeyActivateNodeId === node.id &&
          now - this.#lastKeyActivateTime <= EXPAND_KEY_INTERVAL_MS
        ) {
          this.#messages.emit('lr-node-expand', { nodeId: node.id });
          this.#lastKeyActivateNodeId = null;
        } else {
          this.#lastKeyActivateNodeId = node.id;
          this.#lastKeyActivateTime = now;
        }
      }
      return;
    }
    if (shouldIgnoreNavigationKey(e)) return;
    const count = this.#scene.graphItemCount();
    if (!count) return;
    const isRtl = this.#messages.direction() === 'rtl';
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
