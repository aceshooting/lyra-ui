import { listenUntilPointerEnd } from '../../../internal/document-pointer.js';
import { isRtl } from '../../../internal/rtl.js';
import { isPlainRecord } from '../../../internal/object-guards.js';
import { moveFlowEdges, type DragEdgeRef } from './flow-drag-edges.js';
import { nextId } from '../../../internal/a11y.js';
import { armClickSuppression, consumeSuppressedClick, isCaptureHandover, isDragDistance, isReleasedMouse, releasePointer } from '../../../internal/pointer-capture.js';
import { containsNestedInteractive } from '../../../internal/nested-interactive.js';
import { attributeOf, getRootNodeOf, safeNodeType, shadowRootHostOf } from '../../../internal/safe-dom-read.js';
import { isHtmlElement, isElementNode } from '../../../internal/dom-guards.js';
import { isHandledOrComposingKey } from '../../../internal/key-guards.js';
import { composedParentElement } from '../../../internal/active-element.js';
import { isActionableElement } from '../../../internal/focus-navigation.js';
import { finiteNumber } from '../../../internal/numbers.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import { FLOW_PALETTE_MIME_TYPE, type FlowNode } from './flow-types.js';
import { flowEdgePath, flowHandlePoint, type FlowPoint, type ResolvedFlowNode } from './flow-geometry.js';
import { isFromTopLayerSurface, isPrimaryPress, type FlowViewport, type ViewportMeasure } from './flow-viewport.js';
import type { FlowModelIndex } from './flow-model-index.js';

/** Realm-neutral, because an adopted canvas receives another document's nodes as `relatedTarget`. */
function isNode(value: EventTarget | null): value is Node {
  return safeNodeType(value) !== undefined;
}

export interface FlowEditingHost extends HTMLElement {
  readonly graphSource?: unknown;
  readonly renderRoot: ParentNode;
  readonly orientation: LyraOrientation;
  readonly connectable: boolean;
  readonly droppable: boolean;
  readonly readonly: boolean;
  readonly nodesDraggable: boolean;
  readonly updateComplete: Promise<boolean>;
  requestUpdate(name?: string, oldValue?: unknown): void;
  toContentPoint(clientX: number, clientY: number): FlowPoint;
}

export interface FlowEditingOptions {
  grid(): number;
  dragEdges(id: string): DragEdgeRef[];
  resolve(node: FlowNode): ResolvedFlowNode;
  nodeWrappers: ReadonlyMap<string, HTMLElement>;
  move(id: string, position: FlowPoint, previous: FlowPoint): void;
  add(type: string, position: FlowPoint): void;
  connecting(active: boolean): void;
  started(node: FlowNode): void;
  cancelled(): void;
  connect(source: string, target: string, sourceHandle: string, targetHandle: string): void;
}

/** Pointer editing owns capture, transient SVG paint and drag click suppression. */
export class FlowEditing {
  constructor(
    private readonly host: FlowEditingHost,
    private readonly camera: FlowViewport,
    private readonly model: FlowModelIndex,
    private readonly options: FlowEditingOptions,
  ) {}

  get #hasSource(): boolean { return this.host.graphSource !== undefined; }

  get #connectable(): boolean { return !this.#hasSource && this.host.connectable && !this.host.readonly; }
  get #droppable(): boolean { return !this.#hasSource && this.host.droppable && !this.host.readonly; }
  get #nodesDraggable(): boolean { return !this.#hasSource && this.host.nodesDraggable && !this.host.readonly; }
  #drag?: {
    pointerId: number;
    stopListening?: (() => void) | undefined;
    nodeId: string;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    currentX?: number;
    currentY?: number;
    wrapper: HTMLElement;
    /** The pointer moved far enough for a drag, which then holds the capture. */
    moving?: boolean;
    rtlFlip: number;
    scaleX: number;
    scaleY: number;
  };
  /** Resolve incident records and SVG elements once at drag start. */
  #dragEdgeRefs?: DragEdgeRef[];
  /** Per-instance key for the post-drag click suppression, and its disposer. */
  readonly #dragClickKey = nextId('flow-canvas-node-drag');
  #disarmDragClick?: () => void;

  #connection?: {
    pointerId: number;
    sourceId: string;
    sourceHandle: string;
    startPt: { x: number; y: number };
    rect: ViewportMeasure | null;
    rtl: boolean;
  };
  #stopConnect?: () => void;
  private connectionLineEl?: SVGPathElement;
  #invalidTarget: string | null = null;

  bindDropTarget(surface: HTMLElement): void {
    surface.addEventListener('dragover', this.#onDragOver);
    surface.addEventListener('dragleave', this.#onDragLeave);
    surface.addEventListener('drop', this.#onDrop);
  }

  reserveNodes(ids: Set<string>): void {
    if (this.#drag) ids.add(this.#drag.nodeId);
    if (this.#connection) ids.add(this.#connection.sourceId);
  }

  clearClickSuppression(): void {
    this.#disarmDragClick?.();
    this.#disarmDragClick = undefined;
  }

  suppressesClick(event: MouseEvent): boolean {
    return consumeSuppressedClick(event, this.#dragClickKey);
  }

  /** Whether `event` started on an actionable element inside `boundary`, slotted content included. */
  startedOnAction(event: Event, boundary: EventTarget | null): boolean {
    for (const entry of event.composedPath()) {
      if (entry === boundary) break;
      if (isElementNode(entry) && isActionableElement(entry)) return true;
    }
    return containsNestedInteractive(event, boundary);
  }

  #containsComposed(root: Element, node: Node): boolean {
    for (let current: Node | null = node; current; current = isElementNode(current) ? composedParentElement(current) : current.parentNode) {
      if (current === root) return true;
    }
    return false;
  }

  /** Snaps to the grid; always finite, and `+ 0` turns a rounded `-0` into `0` so emitted and
   *  serialized positions never carry a negative zero. */
  #snap(value: number): number {
    const grid = this.options.grid();
    const finite = finiteNumber(value, 0);
    return (grid > 0 ? Math.round(finite / grid) * grid : finite) + 0;
  }

  // Droppable (palette drop handshake)

  #onDragOver = (e: DragEvent): void => {
    if (!this.#droppable) return;
    if (!e.dataTransfer?.types.includes(FLOW_PALETTE_MIME_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    this.camera.surface?.setAttribute('data-drop-active', '');
  };

  /** A dragleave fires on every crossing into a descendant (a node card, an edge); only leaving
   *  the viewport itself clears the drop highlight. */
  #onDragLeave = (e: DragEvent): void => {
    const viewport = this.camera.surface;
    const next = e.relatedTarget;
    if (viewport && isNode(next) && this.#containsComposed(viewport, next)) return;
    viewport?.removeAttribute('data-drop-active');
  };

  #onDrop = (e: DragEvent): void => {
    this.camera.surface?.removeAttribute('data-drop-active');
    if (!this.#droppable) return;
    const raw = e.dataTransfer?.getData(FLOW_PALETTE_MIME_TYPE);
    if (!raw) return;
    e.preventDefault();
    // Reject before synchronous parsing. The fast code-unit check avoids encoding an obviously
    // oversized string; the byte check then catches multibyte input within that first ceiling.
    const maxPayloadBytes = 4096;
    if (raw.length > maxPayloadBytes) return;
    const TextEncoderCtor = this.host.ownerDocument.defaultView?.TextEncoder ?? globalThis.TextEncoder;
    if (TextEncoderCtor && new TextEncoderCtor().encode(raw).byteLength > maxPayloadBytes) return;
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return;
    }
    if (!isPlainRecord(payload)) return;
    const rawType = payload['type'];
    if (typeof rawType !== 'string') return;
    const type = rawType.trim();
    if (!type || type.length > 128) return;
    const contentPoint = this.host.toContentPoint(e.clientX, e.clientY);
    this.options.add(type, Object.freeze({
      x: this.#snap(contentPoint.x),
      y: this.#snap(contentPoint.y),
    }));
  };

  private updateIncidentEdges(nodeId: string, x: number, y: number, rtlFlip = this.#drag?.rtlFlip ?? 1): void {
    if (this.#dragEdgeRefs) {
      moveFlowEdges(this.#dragEdgeRefs, nodeId, x, y, this.host.orientation, this.host.orientation === 'horizontal' && rtlFlip < 0);
    }
  }

  onNodePointerDown(e: PointerEvent, node: FlowNode): void {
    if (!this.#nodesDraggable || node.disabled || !isPrimaryPress(e)) return;
    const wrapper = e.currentTarget as HTMLElement;
    if (isFromTopLayerSurface(e, wrapper) || this.startedOnAction(e, wrapper)) return;
    // An output press belongs to the world's connect handler.
    if (this.host.connectable && this.#handleIn(e.composedPath(), 'output')) return;
    e.stopPropagation();
    this.endNodeDrag(false);
    const start = this.model.nodePosition(node);
    this.#drag = {
      pointerId: e.pointerId,
      nodeId: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: start.x,
      startY: start.y,
      wrapper,
      rtlFlip: this.camera.rtlFlip(),
      ...this.camera.dragScale(),
    };
    this.#dragEdgeRefs = this.options.dragEdges(node.id);
    this.#drag.stopListening = this.camera.listenForDrag(wrapper, e.pointerId, this.#onNodePointerMove, this.#onNodePointerUp, false);
  }

  #onNodePointerMove = (event: Event): void => {
    const e = event as PointerEvent;
    const drag = this.#drag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!this.#nodesDraggable || isReleasedMouse(e)) {
      this.endNodeDrag(false);
      return;
    }
    if (!drag.moving) {
      if (!isDragDistance(e.clientX - drag.startClientX, e.clientY - drag.startClientY)) return;
      drag.moving = true;
      // Captured only now: capture on pointerdown would take the click from the card's own content.
      drag.stopListening?.();
      drag.stopListening = this.camera.listenForDrag(drag.wrapper, drag.pointerId, this.#onNodePointerMove, this.#onNodePointerUp);
    }
    const dx = ((e.clientX - drag.startClientX) * drag.rtlFlip) / (this.camera.zoom * drag.scaleX);
    const dy = (e.clientY - drag.startClientY) / (this.camera.zoom * drag.scaleY);
    const x = this.#snap(drag.startX + dx);
    const y = this.#snap(drag.startY + dy);
    drag.wrapper.style.transform = `translate(${x}px, ${y}px)`;
    this.updateIncidentEdges(drag.nodeId, x, y);
    drag.currentX = x;
    drag.currentY = y;
  };

  #onNodePointerUp = (e: PointerEvent): void => {
    const drag = this.#drag;
    if (!drag || e.pointerId !== drag.pointerId || isCaptureHandover(e, drag.wrapper)) return;
    this.endNodeDrag(!this.#hasSource && !this.host.readonly && e.type === 'pointerup');
  };

  endNodeDrag(commit: boolean): void {
    const drag = this.#drag;
    if (!drag) return;
    this.#drag = undefined;
    drag.stopListening?.();
    releasePointer(drag.wrapper, drag.pointerId);
    const previous = { x: drag.startX, y: drag.startY };
    const position = { x: drag.currentX ?? drag.startX, y: drag.currentY ?? drag.startY };
    if (
      commit &&
      !this.#hasSource && this.host.nodesDraggable &&
      this.model.nodeOf(drag.nodeId) !== undefined &&
      (position.x !== previous.x || position.y !== previous.y)
    ) {
      if (this.camera.view) {
        this.#disarmDragClick?.();
        this.#disarmDragClick = armClickSuppression(this.camera.view, this.#dragClickKey);
      }
      this.options.move(drag.nodeId, position, previous);
    }
    // Lit skips an unchanged binding, so restore the imperative transform directly.
    const resetNode = this.model.nodeOf(drag.nodeId);
    const resetPos = resetNode ? this.model.nodePosition(resetNode) : previous;
    drag.wrapper.style.transform = `translate(${resetPos.x}px, ${resetPos.y}px)`;
    this.updateIncidentEdges(drag.nodeId, resetPos.x, resetPos.y, drag.rtlFlip);
    this.#dragEdgeRefs = undefined;
    if (this.#hasSource) this.host.requestUpdate('gesture', false); else this.host.requestUpdate();
  }

  #nodeIdIn(path: EventTarget[]): string | null {
    for (const el of path) {
      if (!isHtmlElement(el) || attributeOf(el, 'part') !== 'node') continue;
      const id = attributeOf(el, 'data-node-id');
      return id && this.options.nodeWrappers.get(id) === el ? id : null;
    }
    return null;
  }

  #handleIn(path: readonly EventTarget[], kind: 'input' | 'output'): HTMLElement | undefined {
    for (const el of path) if (isHtmlElement(el) && attributeOf(el, 'data-handle-kind') === kind) return el;
    return undefined;
  }

  onWorldPointerDown = (e: PointerEvent): void => {
    if (!this.#connectable || this.#connection || !isPrimaryPress(e)) return;
    if (isFromTopLayerSurface(e, this.camera.surface)) return;
    const path = e.composedPath();
    const handleEl = this.#handleIn(path, 'output');
    if (!handleEl) return;
    const nodeId = this.#nodeIdIn(path);
    const handleId = attributeOf(handleEl, 'data-handle-id');
    if (!nodeId || !handleId) return;
    e.stopPropagation();
    this.startConnectGesture(nodeId, handleId, e);
  };

  private startConnectGesture(nodeId: string, handleId: string, press: PointerEvent): void {
    if (this.#hasSource) return;
    const sourceNode = this.model.nodeOf(nodeId);
    if (!sourceNode || sourceNode.disabled) return;
    const { pointerId, clientX, clientY } = press;
    // Touch implicitly captures the pressed descendant, hiding the actual drop target.
    if (press.pointerType === 'touch' || press.pointerType === 'pen') {
      const pressed = press.composedPath()[0];
      if (isElementNode(pressed)) releasePointer(pressed, pointerId);
    }
    const startPt = flowHandlePoint(this.options.resolve(sourceNode), 'output', handleId, this.host.orientation);
    const state = {
      pointerId,
      sourceId: nodeId,
      sourceHandle: handleId,
      startPt,
      rect: this.camera.measure() ?? null,
      rtl: isRtl(this.host),
    };
    this.#connection = state;
    this.options.connecting(true);
    this.options.started(sourceNode);
    void this.host.updateComplete.then(() => {
      if (this.#connection !== state || !this.host.isConnected) return;
      this.connectionLineEl = (this.host.renderRoot.querySelector('[part="connection-line"]') as SVGPathElement) ?? undefined;
      this.connectionLineEl?.setAttribute('d', flowEdgePath(startPt, this.connectContentPoint(clientX, clientY), this.host.orientation));
    });
    if (this.camera.view) {
      const view = this.camera.view;
      // Captured, so Escape ends the gesture before the focused item clears its selection or an
      // enclosing overlay closes.
      const onKeyDown = (event: KeyboardEvent): void => {
        if (event.key !== 'Escape' || isHandledOrComposingKey(event)) return;
        event.preventDefault();
        this.cancelConnect();
      };
      view.addEventListener('keydown', onKeyDown, true);
      // Window capture sees only the outer closed host. Let the innermost matching root
      // resolve a release, falling back to host bubble for a release on the host itself.
      const roots: ShadowRoot[] = [];
      for (let node: Element | null = this.host; node; ) {
        const root = getRootNodeOf(node);
        node = shadowRootHostOf(root);
        if (node && (root as ShadowRoot).mode === 'closed') roots.push(root as ShadowRoot);
      }
      let deferredCancel: number | undefined;
      const onEnd = (event: Event): void => {
        const pointer = event as PointerEvent;
        if (pointer.pointerId !== pointerId) return;
        if (event.type !== 'pointerup' || (event.currentTarget === view && deferredCancel !== undefined)) {
          this.cancelConnect();
          return;
        }
        for (const root of roots) {
          if (event.currentTarget === root || event.currentTarget === root.host) break;
          if (!event.composedPath().includes(root.host)) continue;
          // If propagation stops before root capture, retire the gesture after dispatch.
          // A microtask can run between listeners of a native pointer event.
          deferredCancel ??= view.setTimeout(() => {
            if (this.#connection === state) this.cancelConnect();
          }, 0);
          return;
        }
        this.onConnectPointerUp(pointer);
      };
      for (const root of roots) {
        root.addEventListener('pointerup', onEnd, true);
        root.host.addEventListener('pointerup', onEnd);
      }
      // A move bubbles past the local root before window hides its path.
      let localMove: Event | undefined;
      const moveInside = (event: Event): void => {
        localMove = event;
        this.#moveConnect(event);
      };
      roots[0]?.addEventListener('pointermove', moveInside);
      const stopListening = listenUntilPointerEnd(view, onEnd, {
        capture: 'end',
        lostCapture: true,
        extra: {
          pointermove: event => { if (event !== localMove) this.#moveConnect(event); },
          // An uncaptured gesture never sees its pointerup once the window loses focus (or the
          // user abandons it with Escape), so either one ends it instead of leaving a stuck line.
          blur: (event) => { if (event.target === this.camera.view) this.cancelConnect(); },
        },
      });
      this.#stopConnect = () => {
        view.removeEventListener('keydown', onKeyDown, true);
        if (deferredCancel !== undefined) view.clearTimeout(deferredCancel);
        roots[0]?.removeEventListener('pointermove', moveInside);
        for (const root of roots) {
          root.removeEventListener('pointerup', onEnd, true);
          root.host.removeEventListener('pointerup', onEnd);
        }
        stopListening();
      };
    }
  }

  /** Reuse the gesture's geometry and direction to avoid layout on each pointermove. */
  private connectContentPoint(clientX: number, clientY: number): { x: number; y: number } {
    const state = this.#connection;
    return state?.rect ? this.camera.contentPoint(clientX, clientY, state.rect, state.rtl) : { x: 0, y: 0 };
  }

  #moveConnect = (event: Event): void => {
    const e = event as PointerEvent;
    if (!this.#connection || this.#connection.pointerId !== e.pointerId) return;
    if (!this.#connectable || isReleasedMouse(e)) {
      this.cancelConnect();
      return;
    }
    const targetPt = this.connectContentPoint(e.clientX, e.clientY);
    this.connectionLineEl?.setAttribute('d', flowEdgePath(this.#connection.startPt, targetPt, this.host.orientation));
    const hoveredId = this.#nodeIdIn(e.composedPath());
    const invalid = hoveredId != null && this.model.isInvalidConnectTarget(this.#connection, hoveredId);
    if (this.#invalidTarget && this.#invalidTarget !== (invalid ? hoveredId : null)) {
      this.options.nodeWrappers.get(this.#invalidTarget)?.removeAttribute('data-connect-invalid');
    }
    this.#invalidTarget = invalid ? (hoveredId as string) : null;
    if (invalid) {
      this.options.nodeWrappers.get(hoveredId as string)?.setAttribute('data-connect-invalid', '');
    }
  };

  private onConnectPointerUp = (e: PointerEvent): void => {
    if (!this.#connection) return;
    if (!this.#connectable) {
      this.cancelConnect();
      return;
    }
    const state = this.#connection;
    const path = e.composedPath();
    const targetNodeId = this.#nodeIdIn(path);
    this.endConnect();
    if (!targetNodeId || this.model.isInvalidConnectTarget(state, targetNodeId)) {
      this.options.cancelled();
      return;
    }
    const handleEl = this.#handleIn(path, 'input');
    const targetHandle = (handleEl && attributeOf(handleEl, 'data-handle-id')) ??
      this.model.nodeOf(targetNodeId)?.inputs?.[0]?.id ?? 'in';
    this.options.connect(state.sourceId, targetNodeId, state.sourceHandle, targetHandle);
  };

  /** Ends the gesture without committing -- pointercancel/lostpointercapture mean the pointer
   *  stream is gone, so there is no release target to connect to. */
  cancelConnect = (): void => {
    if (!this.#connection) return;
    this.endConnect();
    this.options.cancelled();
  };

  endConnect(): void {
    if (this.#invalidTarget) {
      this.options.nodeWrappers.get(this.#invalidTarget)?.removeAttribute('data-connect-invalid');
      this.#invalidTarget = null;
    }
    this.#connection = undefined;
    this.connectionLineEl = undefined;
    this.options.connecting(false);
    this.#stopConnect?.();
    this.#stopConnect = undefined;
  }
}
