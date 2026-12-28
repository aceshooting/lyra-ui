import { shadowFocusTarget } from '../../../internal/active-element.js';
import type { Announcer } from '../../../internal/announcer.js';
import { isElementNode, isHtmlElement, isSvgElement } from '../../../internal/dom-guards.js';
import { DEFAULT_FLOW_INPUTS, DEFAULT_FLOW_OUTPUTS } from '../../../internal/flow-model.js';
import { isActionableElement, repairUnavailableControlFocus } from '../../../internal/focus-navigation.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { isHandledOrComposingKey, isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import { nearestEnabledIndex } from '../../../internal/numbers.js';
import { isRtl } from '../../../internal/rtl.js';
import type { FlowEditingBridge, FlowSourceBridge } from './flow-lazy-bridges.js';
import type { FlowPoint, ResolvedFlowNode } from './flow-geometry.js';
import type { FlowLayoutCoordinator } from './flow-layout-coordinator.js';
import type { FlowModelIndex, RovingItem } from './flow-model-index.js';
import type { FlowEdge, FlowNode } from './flow-types.js';
import { isFromTopLayerSurface, type FlowViewport } from './flow-viewport.js';

/** Whether `event` started on an actionable element inside `boundary`, slotted content included. */
function startedOnAction(event: Event, boundary: EventTarget | null): boolean {
  for (const entry of event.composedPath()) {
    if (entry === boundary) break;
    if (isElementNode(entry) && isActionableElement(entry)) return true;
  }
  return false;
}

const NAVIGATION_KEYS: ReadonlySet<string> = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
]);

function toggledSelection(list: readonly string[], id: string): readonly string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export interface FlowKeyboardHost extends LyraElement {
  readonly nodesDraggable: boolean;
  readonly connectable: boolean;
  readonly droppable: boolean;
  readonly readonly: boolean;
  selectedNodeIds: readonly string[];
  selectedEdgeIds: readonly string[];
}

export interface FlowKeyboardHooks {
  readonly localize: LyraElement['localize'];
  readonly formatLocaleNumber: LyraElement['formatLocaleNumber'];
  readonly emit: LyraElement['emit'];
  readonly hasSource: () => boolean;
  /** The list presentation has no positions to nudge and no handles to connect. */
  readonly listShown: () => boolean;
  readonly modelNodes: () => readonly FlowNode[];
  readonly modelEdges: () => readonly FlowEdge[];
  readonly safeGrid: () => number;
  readonly resolvedNode: (node: FlowNode) => ResolvedFlowNode;
  readonly nodeAccessibleText: (node: FlowNode) => string;
  /** The name of a node's own control, with its predecessors when the canvas describes them. */
  readonly nodeControlText: (node: FlowNode) => string;
  readonly edgeAccessibleText: (edge: FlowEdge) => string;
  readonly emitNodeMove: (nodeId: string, position: FlowPoint, previous: FlowPoint) => void;
  readonly getActiveItemIndex: () => number;
  readonly setActiveItemIndex: (index: number) => void;
  readonly getKeyboardConnectSourceId: () => string | null;
  readonly setKeyboardConnectSourceId: (sourceId: string | null) => void;
  readonly getKeyboardConnectTargetIndex: () => number;
  readonly setKeyboardConnectTargetIndex: (index: number) => void;
}

/** Manages roving keyboard navigation, focus repair, selection, node nudging, and keyboard-connect mode. */
export class FlowKeyboardController {
  #focusRequest = 0;
  #activeControl?: HTMLElement | SVGElement;
  #focusBeforeUpdate?: { element: HTMLElement | SVGElement; navigatorIndex: number };

  constructor(
    private readonly host: FlowKeyboardHost,
    private readonly camera: FlowViewport,
    private readonly model: FlowModelIndex,
    private readonly editing: FlowEditingBridge,
    private readonly source: FlowSourceBridge,
    private readonly layout: FlowLayoutCoordinator,
    private readonly announcer: Announcer,
    private readonly hooks: FlowKeyboardHooks,
  ) {}

  normalizedItemIndex(index = this.hooks.getActiveItemIndex()): number {
    const items = this.model.roving.items;
    return nearestEnabledIndex(index, items.length, (at) => items[at]!.disabled === true);
  }

  spatialItemIndex(kind: 'node' | 'edge', id: string): number {
    const { nodeIndex, edgeIndex } = this.model.roving;
    return (kind === 'node' ? nodeIndex : edgeIndex).get(id) ?? -1;
  }

  itemControl(item: RovingItem): HTMLElement | SVGElement | null | undefined {
    return item.kind === 'node'
      ? this.layout.nodeWrappers.get(item.id)?.querySelector<HTMLElement>('[part="node-control"]')
      : this.layout.edgeWrappers.get(item.id)?.querySelector<SVGElement>('[part="edge"]');
  }

  #navigatorControls(): (HTMLElement | SVGElement)[] {
    return [
      ...this.host.renderRoot.querySelectorAll<HTMLElement>(
        '[part="source-navigator"] :is(button, input, select)',
      ),
    ];
  }

  captureFocusBeforeUpdate(): void {
    const focused = shadowFocusTarget(this.host);
    if (!isHtmlElement(focused) && !isSvgElement(focused)) {
      this.#focusBeforeUpdate = undefined;
      return;
    }
    this.#focusBeforeUpdate = {
      element: focused,
      navigatorIndex: this.#navigatorControls().indexOf(focused),
    };
  }

  syncActiveControlAfterUpdate(): void {
    const item = this.model.roving.items[this.normalizedItemIndex()];
    const next = item && this.itemControl(item);
    if (this.#activeControl !== next) this.#activeControl?.setAttribute('tabindex', '-1');
    next?.setAttribute('tabindex', '0');
    this.#activeControl = next ?? undefined;
    this.#repairFocusAfterUpdate(next ?? null);
  }

  #repairFocusAfterUpdate(rovingControl: HTMLElement | SVGElement | null): void {
    const before = this.#focusBeforeUpdate;
    this.#focusBeforeUpdate = undefined;
    if (!before) return;
    const { element, navigatorIndex } = before;
    if (element.isConnected && !element.matches(':disabled')) return;
    // A record row's own keyboard navigation hands focus to the destination row once its page
    // loads; repairing in between would take that focus away.
    if (element.hasAttribute('data-source-key')) return;
    const fallbacks: (HTMLElement | SVGElement | null | undefined)[] = [];
    if (navigatorIndex >= 0) {
      const controls = this.#navigatorControls();
      const from = Math.min(navigatorIndex, controls.length);
      fallbacks.push(...controls.slice(from), ...controls.slice(0, from).reverse());
    } else {
      fallbacks.push(rovingControl);
    }
    fallbacks.push(this.camera.surface);
    const viewport = this.camera.surface;
    queueMicrotask(() => {
      if (!this.host.isConnected || this.camera.surface !== viewport) return;
      repairUnavailableControlFocus(element as HTMLElement, fallbacks);
    });
  }

  #itemAccessibleText(item: { kind: 'node' | 'edge'; id: string }): string {
    this.model.ensure();
    if (item.kind === 'node') {
      const node = this.model.nodesById.get(item.id);
      return node ? this.hooks.nodeAccessibleText(node) : '';
    }
    const edge = this.model.edgesById.get(item.id);
    return edge ? this.hooks.edgeAccessibleText(edge) : '';
  }

  #nodeTextForId(id: string): string {
    const node = this.model.nodesById.get(id);
    return node ? this.hooks.nodeAccessibleText(node) : id;
  }

  announceItem(index: number): void {
    const item = this.model.roving.items[index];
    if (!item) return;
    const node = item.kind === 'node' ? this.model.nodeOf(item.id) : undefined;
    this.announcer.announce(
      this.hooks.localize('flowItemAnnouncement', undefined, {
        item: node ? this.hooks.nodeControlText(node) : this.#itemAccessibleText(item),
        index: this.hooks.formatLocaleNumber(index + 1),
        total: this.hooks.formatLocaleNumber(this.model.roving.items.length),
      }),
    );
  }

  onItemFocus(index: number): void {
    if (this.normalizedItemIndex(index) < 0) return;
    // Leaving the source cancels keyboard connect before Enter can commit a hidden link.
    const sourceId = this.hooks.getKeyboardConnectSourceId();
    if (sourceId) {
      const item = this.model.roving.items[index];
      if (item?.kind !== 'node' || item.id !== sourceId) this.cancelKeyboardConnect();
    }
    this.hooks.setActiveItemIndex(index);
    this.announceItem(index);
  }

  focusActiveItem(index = this.hooks.getActiveItemIndex()): void {
    const normalized = this.normalizedItemIndex(index);
    if (normalized < 0) return;
    this.hooks.setActiveItemIndex(normalized);
    this.announceItem(normalized);
    // Roving order is spatial. Resolve by id because DOM order follows the input.
    const item = this.model.roving.items[normalized]!;
    this.revealItem(item);
    // Only the newest request focuses, and only while this canvas stays in the same document.
    const request = ++this.#focusRequest;
    const owner = this.host.ownerDocument;
    void this.host.updateComplete.then(() => {
      if (request !== this.#focusRequest || !this.host.isConnected || this.host.ownerDocument !== owner) return;
      this.itemControl(item)?.focus();
    });
  }

  revealItem(item: RovingItem): void {
    const node = item.kind === 'node' ? this.model.nodesById.get(item.id) : undefined;
    const edge = item.kind === 'edge' ? this.model.edgesById.get(item.id) : undefined;
    const source = node ?? (edge ? this.model.nodesById.get(edge.source) : undefined);
    if (!source || !this.camera.surface) return;
    const box = this.hooks.resolvedNode(source);
    const target = edge && this.model.nodesById.get(edge.target);
    const targetBox = target ? this.hooks.resolvedNode(target) : box;
    const x = (box.x + box.width / 2 + targetBox.x + targetBox.width / 2) / 2;
    const y = (box.y + box.height / 2 + targetBox.y + targetBox.height / 2) / 2;
    this.camera.reveal(x, y);
  }

  #activationAuthority(): () => boolean {
    const nodes = this.hooks.modelNodes();
    const edges = this.hooks.modelEdges();
    const current = this.source.authority();
    return () => current() && this.hooks.modelNodes() === nodes && this.hooks.modelEdges() === edges;
  }

  #emitSelectionChange(): void {
    this.hooks.emit(
      'lr-selection-change',
      Object.freeze({
        selectedNodeIds: Object.freeze([...this.host.selectedNodeIds]),
        selectedEdgeIds: Object.freeze([...this.host.selectedEdgeIds]),
      }),
    );
  }

  applySelection(kind: 'node' | 'edge', id: string, additive: boolean): void {
    const current = this.source.authority();
    if (!current()) return;
    // Re-activating the sole selected item changes nothing; its activate event already fired.
    const own = kind === 'node' ? 'selectedNodeIds' : 'selectedEdgeIds';
    const other = kind === 'node' ? 'selectedEdgeIds' : 'selectedNodeIds';
    const ids = this.host[own];
    if (!additive && ids.length === 1 && ids[0] === id && !this.host[other].length) return;
    this.host[own] = additive ? toggledSelection(ids, id) : [id];
    if (!additive) this.host[other] = [];
    this.#emitSelectionChange();
    if (!current()) return;
    const selected = this.host[own].includes(id);
    const label = this.#itemAccessibleText({ kind, id });
    this.announcer.announce(
      this.hooks.localize(selected ? 'flowNodeSelected' : 'flowNodeDeselected', undefined, { label }),
    );
  }

  clearSelection(): void {
    if (this.host.selectedNodeIds.length === 0 && this.host.selectedEdgeIds.length === 0) return;
    this.host.selectedNodeIds = [];
    this.host.selectedEdgeIds = [];
    this.#emitSelectionChange();
    this.announcer.announce(this.hooks.localize('flowSelectionCleared'));
  }

  deleteSelection(): void {
    if (this.hooks.hasSource() || this.hooks.listShown() || this.host.readonly) return;
    if (!this.host.nodesDraggable && !this.host.connectable && !this.host.droppable) return;
    if (this.host.selectedNodeIds.length === 0 && this.host.selectedEdgeIds.length === 0) return;
    this.hooks.emit(
      'lr-selection-delete',
      Object.freeze({
        nodeIds: Object.freeze([...this.host.selectedNodeIds]),
        edgeIds: Object.freeze([...this.host.selectedEdgeIds]),
      }),
    );
  }

  onNodeActivate(node: FlowNode, additive: boolean): void {
    if (node.disabled) return;
    const current = this.#activationAuthority();
    if (!current()) return;
    this.hooks.emit('lr-node-activate', Object.freeze({ nodeId: node.id }));
    if (current()) this.applySelection('node', node.id, additive);
  }

  onNodeClick(event: MouseEvent, node: FlowNode): void {
    // The click a browser synthesizes after a node drag is not an activation.
    if (this.editing.suppressesClick(event)) return;
    if (startedOnAction(event, event.currentTarget)) {
      event.stopPropagation();
      return;
    }
    this.onNodeActivate(node, event.ctrlKey || event.metaKey);
  }

  onEdgeActivate(edge: FlowEdge, additive: boolean): void {
    const current = this.#activationAuthority();
    if (!current()) return;
    this.hooks.emit(
      'lr-edge-activate',
      Object.freeze({
        edgeId: edge.id,
        sourceNodeId: edge.source,
        targetNodeId: edge.target,
      }),
    );
    if (current()) this.applySelection('edge', edge.id, additive);
  }

  onItemKeyDown(e: KeyboardEvent, index: number, activate: (additive: boolean) => void): void {
    if (e.altKey || isHandledOrComposingKey(e)) return;
    if (
      !this.hooks.hasSource() &&
      !this.hooks.listShown() &&
      !this.hooks.getKeyboardConnectSourceId() &&
      this.host.nodesDraggable &&
      !this.host.readonly &&
      (e.ctrlKey || e.metaKey) &&
      e.key.startsWith('Arrow')
    ) {
      const item = this.model.roving.items[index];
      if (item?.kind === 'node') {
        e.preventDefault();
        this.nudgeNode(item.id, e.key);
        return;
      }
    }
    const selectionKey = e.key === 'Enter' || e.key === ' ';
    if (!selectionKey && shouldIgnoreNavigationKey(e)) return;
    if (this.hooks.getKeyboardConnectSourceId()) {
      const rtl = isRtl(this.host);
      const step =
        e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')
          ? 1
          : e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')
            ? -1
            : 0;
      if (!step && !selectionKey && e.key !== 'Escape') return;
      e.preventDefault();
      if (step) this.cycleKeyboardConnectTarget(step);
      else if (!selectionKey) this.cancelKeyboardConnect();
      else if (!isRepeatedActivationKey(e)) this.commitKeyboardConnect();
      return;
    }
    if (
      !this.hooks.hasSource() &&
      !this.hooks.listShown() &&
      this.host.connectable &&
      !this.host.readonly &&
      e.key === 'c' &&
      e.target === e.currentTarget
    ) {
      const item = this.model.roving.items[index];
      if (item?.kind === 'node') {
        e.preventDefault();
        if (isRepeatedActivationKey(e)) return;
        this.startKeyboardConnect(item.id);
        return;
      }
    }
    if (selectionKey) {
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      const normalized = this.normalizedItemIndex(index);
      if (normalized >= 0) this.hooks.setActiveItemIndex(normalized);
      activate(e.ctrlKey || e.metaKey);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      this.clearSelection();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && e.target === e.currentTarget) {
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      this.deleteSelection();
      return;
    }
    if (!NAVIGATION_KEYS.has(e.key)) return;
    const items = this.model.roving.items;
    if (!items.length) return;
    const next = resolveListMove(e, {
      count: items.length,
      current: index,
      orientation: 'both',
      direction: isRtl(this.host) ? 'rtl' : 'ltr',
      wrap: false,
      clamp: true,
      isAvailable: (i) => items[i]!.disabled !== true,
    });
    e.preventDefault();
    if (next !== null) this.focusActiveItem(next);
  }

  onNodeContentKeyDown(e: KeyboardEvent, nodeId: string): void {
    if (e.key !== 'Escape' || isHandledOrComposingKey(e)) return;
    const wrapper = e.currentTarget as HTMLElement;
    const control = wrapper.querySelector<HTMLElement>(':scope > [part="node-control"]');
    const origin = e.composedPath()[0];
    if (!control || origin === control || origin === wrapper) return;
    if (isFromTopLayerSurface(e, wrapper)) return;
    if (this.model.nodeOf(nodeId)?.disabled) return;
    e.preventDefault();
    control.focus();
  }

  nudgeNode(nodeId: string, key: string): void {
    if (this.hooks.hasSource()) return;
    const node = this.model.nodeOf(nodeId);
    if (!node || node.disabled) return;
    const current = this.model.nodePosition(node);
    const step = this.hooks.safeGrid() || 1;
    const rtlFlip = this.camera.rtlFlip();
    let dx = 0;
    let dy = 0;
    if (key === 'ArrowRight') dx = step * rtlFlip;
    else if (key === 'ArrowLeft') dx = -step * rtlFlip;
    else if (key === 'ArrowDown') dy = step;
    else if (key === 'ArrowUp') dy = -step;
    const position = { x: current.x + dx, y: current.y + dy };
    this.hooks.emitNodeMove(nodeId, position, current);
    const moved = this.model.nodeOf(nodeId);
    if (!moved || this.hooks.hasSource()) return;
    const livePosition = moved === node ? position : this.model.nodePosition(moved);
    this.announcer.announce(
      this.hooks.localize('flowNodeMoved', undefined, {
        label: this.hooks.nodeAccessibleText(moved),
        x: this.hooks.formatLocaleNumber(livePosition.x),
        y: this.hooks.formatLocaleNumber(livePosition.y),
      }),
    );
    this.host.requestUpdate();
  }

  startKeyboardConnect(sourceId: string): void {
    if (this.hooks.hasSource()) return;
    const sourceNode = this.model.nodeOf(sourceId);
    if (!sourceNode || sourceNode.disabled) return;
    const targets = this.model.eligibleConnectTargets(sourceId);
    if (targets.length === 0) return;
    this.hooks.setKeyboardConnectSourceId(sourceId);
    this.hooks.setKeyboardConnectTargetIndex(0);
    this.announceKeyboardConnectTarget();
  }

  cycleKeyboardConnectTarget(direction: 1 | -1): void {
    const sourceId = this.hooks.getKeyboardConnectSourceId();
    if (!sourceId) return;
    const targets = this.model.eligibleConnectTargets(sourceId);
    if (targets.length === 0) return;
    const current = this.hooks.getKeyboardConnectTargetIndex();
    this.hooks.setKeyboardConnectTargetIndex((current + direction + targets.length) % targets.length);
    this.announceKeyboardConnectTarget();
  }

  announceKeyboardConnectTarget(): void {
    const sourceId = this.hooks.getKeyboardConnectSourceId();
    if (!sourceId) return;
    const source = this.model.nodeOf(sourceId);
    const targets = this.model.eligibleConnectTargets(sourceId);
    const targetIndex = this.hooks.getKeyboardConnectTargetIndex();
    const target = targets[targetIndex];
    if (!source || !target) return;
    this.announcer.announce(
      this.hooks.localize('flowConnectTarget', undefined, {
        source: this.hooks.nodeAccessibleText(source),
        target: this.hooks.nodeAccessibleText(target),
        index: this.hooks.formatLocaleNumber(targetIndex + 1),
        total: this.hooks.formatLocaleNumber(targets.length),
      }),
    );
  }

  commitKeyboardConnect(): void {
    if (this.hooks.hasSource()) return;
    const sourceId = this.hooks.getKeyboardConnectSourceId();
    if (!sourceId) return;
    const targets = this.model.eligibleConnectTargets(sourceId);
    const target = targets[this.hooks.getKeyboardConnectTargetIndex()];
    this.hooks.setKeyboardConnectSourceId(null);
    if (!target || this.model.isInvalidConnectTarget({ sourceId }, target.id)) return;
    const sourceOutputs = this.model.nodeOf(sourceId)?.outputs ?? DEFAULT_FLOW_OUTPUTS;
    const targetInputs = target.inputs ?? DEFAULT_FLOW_INPUTS;
    if (this.hooks.hasSource() || !this.host.connectable || this.host.readonly) return;
    this.commitConnection(
      sourceId,
      target.id,
      sourceOutputs[0]?.id ?? 'out',
      targetInputs[0]?.id ?? 'in',
    );
  }

  /** Emits `lr-connect` and announces it; names read after the event, as listeners may rename nodes. */
  commitConnection(
    source: string,
    target: string,
    sourceHandle: string,
    targetHandle: string,
  ): void {
    this.hooks.emit('lr-connect', Object.freeze({ source, target, sourceHandle, targetHandle }));
    this.model.ensure();
    this.announcer.announce(
      this.hooks.localize('flowConnectCommitted', undefined, {
        source: this.#nodeTextForId(source),
        target: this.#nodeTextForId(target),
      }),
    );
  }

  cancelKeyboardConnect(): void {
    if (!this.hooks.getKeyboardConnectSourceId()) return;
    this.hooks.setKeyboardConnectSourceId(null);
    this.announcer.announce(this.hooks.localize('flowConnectCancelled'));
  }
}
