import type { ReactiveController } from 'lit';
import { isElementNode } from '../../../internal/dom-guards.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import type { GraphSource, LyraGraph, LyraGraphCamera, LyraGraphRenderer, LyraGraphView } from '../graph/graph.class.js';
import { isNonBlankIdentity } from '../retrieval-identity.js';

export interface KnowledgeGraphDetailHost extends HTMLElement {
  readonly graphSource: GraphSource | undefined;
  readonly selectedNodeId: string | null;
  readonly renderer: LyraGraphRenderer;
  readonly view: LyraGraphView;
  readonly camera?: LyraGraphCamera;
  readonly renderRoot: HTMLElement | DocumentFragment;
  addController(controller: ReactiveController): void;
}

export interface KnowledgeGraphDetailHooks {
  readonly graphEl: () => LyraGraph | undefined;
  readonly popoverEl: () => LyraPopover | undefined;
  readonly ensurePopover: () => Promise<boolean> | undefined;
  readonly ensureDetailChildren: () => Promise<unknown> | undefined;
  /** The user activates `id`, which may be the selected node already. */
  readonly startAttempt: (id: string) => void;
  readonly isVisibleNode: (id: string) => boolean;
  readonly canActivateNode: (id: string) => boolean;
  readonly entityLabel: (id: string) => string;
  readonly setInternalSelectedNodeId: (value: string | null, request?: boolean) => boolean;
  readonly activateSourceEntity: (id: string) => Promise<void>;
  readonly closeSourceDetails: (closePopover?: boolean) => void;
  readonly clearSourceDetailsOpen: () => void;
  readonly clearSourceInspect: () => void;
  readonly activateEntity: (id: string) => Promise<void>;
  readonly activatePresetWhenGraphReady: (id: string, graph: LyraGraph, generation: number) => Promise<void>;
}

/** Owns detail-popover anchoring across SVG, canvas, 3D, and keyboard modes, skeleton waiting, and viewport tracking. */
export class KnowledgeGraphDetailController implements ReactiveController {
  pendingNodeId?: string;
  activationGeneration = 0;
  internalSelectionAssignment?: { value: string | null };
  trackedNodeEl?: Element;
  #sourceClosing = false;
  #canvasPointerUp?: { readonly x: number; readonly y: number };
  #captureRoot?: HTMLElement | DocumentFragment;
  readonly #activationFrame: OwnedFrame;
  #activationFrameOwner?: Window;
  #activationFrameResolve?: (ready: boolean) => void;
  #activationFramePageHide?: () => void;

  constructor(
    private readonly host: KnowledgeGraphDetailHost,
    private readonly hooks: KnowledgeGraphDetailHooks,
  ) {
    this.#activationFrame = new OwnedFrame(host);
    host.addController(this);
  }

  hostConnected(): void {
    this.#attachCaptureListener();
  }

  hostUpdated(): void {
    this.#attachCaptureListener();
  }

  hostDisconnected(): void {
    this.#detachCaptureListener();
  }

  #attachCaptureListener(): void {
    const root = this.host.renderRoot;
    if (!root || this.#captureRoot === root) return;
    this.#detachCaptureListener();
    root.addEventListener('pointerup', this.#onCapturePointerUp as EventListener, true);
    root.addEventListener('keydown', this.#clearPointerUpCapture, true);
    this.#captureRoot = root;
  }

  #detachCaptureListener(): void {
    if (this.#captureRoot) {
      this.#captureRoot.removeEventListener('pointerup', this.#onCapturePointerUp as EventListener, true);
      this.#captureRoot.removeEventListener('keydown', this.#clearPointerUpCapture, true);
      this.#captureRoot = undefined;
    }
    this.#canvasPointerUp = undefined;
  }

  #clearPointerUpCapture = (): void => {
    this.#canvasPointerUp = undefined;
  };

  #onCapturePointerUp = (event: PointerEvent): void => {
    if (this.host.renderer !== 'canvas' || this.host.view !== '2d') {
      this.#canvasPointerUp = undefined;
      return;
    }
    const graph = this.hooks.graphEl();
    if (!graph || !event.composedPath().includes(graph)) return;
    this.#canvasPointerUp = { x: event.clientX, y: event.clientY };
  };

  closePopoverSilently(): void {
    const popover = this.hooks.popoverEl();
    if (!popover?.open) return;
    this.#sourceClosing = true;
    try {
      popover.open = false;
    } finally {
      this.#sourceClosing = false;
    }
  }

  invalidateActivation(): number {
    this.activationGeneration += 1;
    this.#cancelActivationFrame();
    return this.activationGeneration;
  }

  async reanchorAfterCameraUpdate(graph: LyraGraph, camera: LyraGraphCamera | undefined): Promise<void> {
    await graph.updateComplete;
    if (this.host.isConnected && this.hooks.graphEl() === graph && this.host.camera === camera && this.host.view === '3d') {
      this.onGraphViewportChange();
    }
  }

  async activatePresetWhenGraphReady(id: string, graph: LyraGraph, generation: number): Promise<void> {
    await graph.updateComplete;
    while (
      generation === this.activationGeneration
      && this.host.isConnected
      && graph.isConnected
      && this.host.selectedNodeId === id
      && graph.shadowRoot?.querySelector(tag('skeleton'))
    ) {
      if (!(await this.waitForActivationFrame(generation))) return;
    }
    if (
      generation === this.activationGeneration
      && this.host.isConnected
      && this.host.selectedNodeId === id
      && this.hooks.isVisibleNode(id)
    ) {
      await this.hooks.activateEntity(id);
    }
  }

  resumePresetActivation(): void {
    if (this.host.graphSource !== undefined) {
      this.hooks.clearSourceInspect();
      return;
    }
    const id = this.host.selectedNodeId;
    const graph = this.hooks.graphEl();
    if (!id || !graph || !this.hooks.isVisibleNode(id)) return;
    const generation = this.invalidateActivation();
    void this.hooks.activatePresetWhenGraphReady(id, graph, generation);
  }

  handleSelectionUpdated(): void {
    const internallyAssigned = this.internalSelectionAssignment !== undefined
      && Object.is(this.internalSelectionAssignment.value, this.host.selectedNodeId);
    this.internalSelectionAssignment = undefined;
    if (internallyAssigned) return;
    const generation = this.invalidateActivation();
    const id = this.host.selectedNodeId;
    if (!isNonBlankIdentity(id)) {
      const popover = this.hooks.popoverEl();
      if (popover) popover.open = false;
      return;
    }
    const graph = this.hooks.graphEl();
    if (graph && this.hooks.isVisibleNode(id)) {
      void this.hooks.activatePresetWhenGraphReady(id, graph, generation);
    }
  }

  async activateEntity(id: string): Promise<void> {
    if (this.host.graphSource !== undefined) return this.hooks.activateSourceEntity(id);
    if (!this.hooks.canActivateNode(id)) return;
    const generation = this.invalidateActivation();
    if (!this.hooks.setInternalSelectedNodeId(id, true)) return;
    this.trackedNodeEl = undefined;
    const graph = this.hooks.graphEl();
    const focused = graph ? await graph.focusNode(id) : false;
    if (
      generation !== this.activationGeneration
      || !this.host.isConnected
      || this.host.selectedNodeId !== id
      || !this.hooks.isVisibleNode(id)
      || !focused
    ) {
      return;
    }
    if (!graph) return;
    const place = (): { x: number; y: number; width: number; height: number } | undefined => {
      if (this.host.selectedNodeId !== id || !this.hooks.isVisibleNode(id)) return undefined;
      const rect = graph.getBoundingClientRect();
      const projected = graph.view === '3d' ? graph.getNodeScreenPosition(id) : undefined;
      return {
        x: rect.left + (projected?.x ?? rect.width / 2),
        y: rect.top + (projected?.y ?? rect.height / 2),
        width: 0,
        height: 0,
      };
    };
    const rect = place();
    if (rect) this.openDetailAt(id, rect, undefined, place);
  }

  openDetailAt(
    id: string,
    rect: { x: number; y: number; width?: number; height?: number },
    onOpened?: () => void,
    /** Reads the place again once the popover code has arrived; nothing when the record is gone from it. */
    place?: () => { x: number; y: number; width?: number; height?: number } | undefined,
  ): void {
    const popover = this.hooks.popoverEl();
    if (!popover) return;
    const needPopover = typeof popover.showAt !== 'function';
    const popoverLoad = needPopover ? this.hooks.ensurePopover() : undefined;
    if (needPopover && !popoverLoad) return;
    const detailsLoad = this.hooks.ensureDetailChildren();
    if (!popoverLoad && !detailsLoad) {
      popover.accessibleLabel = this.hooks.entityLabel(id);
      popover.showAt(rect);
      onOpened?.();
      return;
    }
    const generation = this.activationGeneration;
    void Promise.all([popoverLoad, detailsLoad]).then(() => {
      if (generation !== this.activationGeneration || !this.host.isConnected) return;
      const current = this.hooks.popoverEl();
      if (!current || typeof current.showAt !== 'function') return;
      const position = place ? place() : rect;
      if (!position) return;
      current.accessibleLabel = this.hooks.entityLabel(id);
      current.showAt(position);
      onOpened?.();
    });
  }

  resolveDirectClickAnchor(event: MouseEvent): { x: number; y: number; width: number; height: number } {
    if (this.host.view === '3d') {
      this.trackedNodeEl = undefined;
      const graph = this.hooks.graphEl();
      const position = this.host.selectedNodeId ? graph?.getNodeScreenPosition(this.host.selectedNodeId) : undefined;
      const rect = graph?.getBoundingClientRect();
      if (position && rect) return { x: rect.left + position.x, y: rect.top + position.y, width: 0, height: 0 };
    }
    if (this.host.renderer === 'canvas') {
      this.trackedNodeEl = undefined;
      return { x: event.clientX, y: event.clientY, width: 0, height: 0 };
    }
    const nodeEl = event
      .composedPath()
      .find((el): el is Element => isElementNode(el) && el.matches('[part="node"]'));
    if (!nodeEl) {
      this.trackedNodeEl = undefined;
      return { x: event.clientX, y: event.clientY, width: 0, height: 0 };
    }
    this.trackedNodeEl = nodeEl;
    const rect = nodeEl.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top, width: rect.width, height: rect.height };
  }

  readonly onGraphNodeClick = (event: CustomEvent<{ nodeId: string; x: number; y: number }>): void => {
    const id = event.detail.nodeId;
    if (this.host.graphSource !== undefined) {
      void this.hooks.activateSourceEntity(id);
      return;
    }
    if (!this.hooks.canActivateNode(id)) return;
    this.hooks.startAttempt(id);
    const generation = this.invalidateActivation();
    if (!this.hooks.setInternalSelectedNodeId(id, true)) return;
    if (this.host.view === '3d') {
      const graph = this.hooks.graphEl();
      const point = graph?.getNodeScreenPosition(id);
      const bounds = graph?.getBoundingClientRect();
      if (point && bounds) {
        this.trackedNodeEl = undefined;
        this.openDetailAt(id, { x: bounds.left + point.x, y: bounds.top + point.y, width: 0, height: 0 });
        return;
      }
    }
    if (this.host.renderer === 'canvas' && this.host.view === '2d' && this.#canvasPointerUp) {
      const point = this.#canvasPointerUp;
      this.#canvasPointerUp = undefined;
      this.trackedNodeEl = undefined;
      this.openDetailAt(id, { x: point.x, y: point.y, width: 0, height: 0 });
      return;
    }
    this.pendingNodeId = id;
    const ownerDocument = this.host.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    if (!ownerWindow) return;
    ownerWindow.queueMicrotask(() => {
      if (
        generation === this.activationGeneration
        && this.host.isConnected
        && this.host.ownerDocument === ownerDocument
        && this.pendingNodeId === id
      ) {
        this.pendingNodeId = undefined;
        if (this.host.selectedNodeId === id && this.hooks.isVisibleNode(id)) {
          void this.hooks.activateEntity(id);
        }
      }
    });
  };

  /** Clears any pending canvas pointerup capture and handles synthetic non-captured pointerup. */
  readonly onGraphNativePointerUp = (event: PointerEvent): void => {
    this.#canvasPointerUp = undefined;
    if (this.host.renderer !== 'canvas' || this.host.view !== '2d') return;
    const id = this.pendingNodeId;
    if (!id) return;
    this.pendingNodeId = undefined;
    this.openDetailAt(id, this.resolveDirectClickAnchor(event));
  };

  readonly onGraphNativeClick = (event: MouseEvent): void => {
    const id = this.pendingNodeId;
    if (!id) return;
    this.pendingNodeId = undefined;
    this.openDetailAt(id, this.resolveDirectClickAnchor(event));
  };

  readonly onGraphViewportChange = (): void => {
    const graph = this.hooks.graphEl();
    const popover = this.hooks.popoverEl();
    if (graph?.view === '3d' && this.host.selectedNodeId && popover?.open && typeof popover.showAt === 'function') {
      const point = graph.getNodeScreenPosition(this.host.selectedNodeId);
      if (point) {
        const rect = graph.getBoundingClientRect();
        popover.showAt({ x: rect.left + point.x, y: rect.top + point.y, width: 0, height: 0 });
      }
      return;
    }
    const el = this.trackedNodeEl;
    if (!el?.isConnected || !popover?.open || typeof popover.showAt !== 'function') return;
    const rect = el.getBoundingClientRect();
    popover.showAt({ x: rect.left + rect.width / 2, y: rect.top, width: rect.width, height: rect.height });
  };

  readonly onPopoverHide = (event: Event): void => {
    if (event.composedPath()[0] !== event.currentTarget) return;
    event.stopPropagation();
    if (this.host.graphSource !== undefined) this.hooks.closeSourceDetails(false);
    else this.hooks.clearSourceDetailsOpen();
    if (this.#sourceClosing) {
      this.#sourceClosing = false;
      return;
    }
    this.invalidateActivation();
    this.trackedNodeEl = undefined;
    this.hooks.setInternalSelectedNodeId(null);
  };

  disconnect(): void {
    this.internalSelectionAssignment = undefined;
    this.invalidateActivation();
    this.pendingNodeId = undefined;
    this.#canvasPointerUp = undefined;
    this.trackedNodeEl = undefined;
    this.closePopoverSilently();
  }

  adopted(): void {
    this.invalidateActivation();
    this.pendingNodeId = undefined;
    this.#canvasPointerUp = undefined;
    this.trackedNodeEl = undefined;
    this.closePopoverSilently();
  }

  waitForActivationFrame(generation: number): Promise<boolean> {
    this.#cancelActivationFrame();
    const ownerWindow = this.host.ownerDocument.defaultView;
    if (!ownerWindow || !this.host.isConnected || generation !== this.activationGeneration) {
      return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      const onPageHide = () => this.#cancelActivationFrame();
      try {
        this.#activationFrame.schedule(() => {
          this.#clearActivationFrameRecord();
          resolve(generation === this.activationGeneration);
        });
      } catch {
        resolve(false);
        return;
      }
      this.#activationFrameOwner = ownerWindow;
      this.#activationFrameResolve = resolve;
      this.#activationFramePageHide = onPageHide;
      ownerWindow.addEventListener('pagehide', onPageHide, { once: true });
    });
  }

  #clearActivationFrameRecord(): void {
    if (this.#activationFramePageHide) {
      this.#activationFrameOwner?.removeEventListener('pagehide', this.#activationFramePageHide);
    }
    this.#activationFrameOwner = undefined;
    this.#activationFrameResolve = undefined;
    this.#activationFramePageHide = undefined;
  }

  #cancelActivationFrame(): void {
    const settle = this.#activationFrameResolve;
    this.#clearActivationFrameRecord();
    try {
      this.#activationFrame.cancel();
    } finally {
      settle?.(false);
    }
  }
}
