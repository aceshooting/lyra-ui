import { shadowFocusTarget } from '../../../internal/active-element.js';
import { nextId } from '../../../internal/a11y.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import { armClickSuppression, consumeSuppressedClick } from '../../../internal/pointer-capture.js';
import { PointerDragSession } from '../../../internal/pointer-drag-session.js';
import { rebindSubject } from '../../../internal/time-proposal.js';
import {
  computeGanttDragPlacement,
  resourceIdAtOffset,
  stepGanttGrabbedPlacement,
  type GanttGesture,
  type GanttProposal,
} from './gantt-interaction.js';
import { inlineScrollOf, minimumSpan, readUntransformedInlineSize, visualScaleOf } from './gantt-layout.js';
import { displayPlacement, type GanttNode, type GanttResourceRow, type Placement } from './gantt-model.js';
import type { GanttLocalizeFn, LyraGanttScale, LyraGanttView } from './gantt-render.js';
import { progressPercent, rebasePlacement } from './gantt-timeline.js';

export interface GanttEditingHost extends HTMLElement {
  readonly editable: boolean;
  readonly view: LyraGanttView;
  readonly scale: LyraGanttScale;
  readonly rangeStart: string;
  readonly rangeEnd: string;
  readonly renderRoot: ParentNode;
}

/** The chart's private members that editing uses. The proposal stays with the chart, which draws it
 *  and emits its request. */
export interface GanttEditingAccess {
  readonly preview: () => GanttProposal | undefined;
  readonly setPreview: (proposal: GanttProposal | undefined) => void;
  readonly pending: () => ReadonlyMap<string, Placement>;
  readonly request: (proposal: GanttProposal) => void;
  readonly nodes: () => ReadonlyMap<string, GanttNode>;
  readonly placementOf: (node: GanttNode) => Placement;
  readonly isRowShown: (id: string) => boolean;
  readonly resourceRows: () => readonly GanttResourceRow[];
  readonly hasResource: (id: string) => boolean;
  /** Moves the cursor, and the focus with it, to a bar that changed its row. */
  readonly followBar: (row: number, id: string) => void;
  readonly body: () => HTMLElement | null;
  readonly unitPx: () => number;
  readonly rowPx: () => number;
  readonly tablePx: () => number;
  readonly rootFontSize: () => number;
  readonly firstDay: () => number;
  readonly isRtl: () => boolean;
  readonly locale: () => string;
  readonly localize: GanttLocalizeFn;
  readonly taskLabel: (node: GanttNode, placement: Placement) => string;
  readonly announce: (message: string) => void;
}

/** Moves, resizes and reassigns bars, by pointer drag and by keyboard pick-up. */
export class GanttEditing {
  private readonly autoscrollFrame: OwnedFrame;
  private readonly focusCheck: OwnedTimeout;
  private readonly drag = new PointerDragSession<GanttGesture>((gesture, event) => {
    gesture.lastX = event.clientX;
    gesture.lastY = event.clientY;
    this.updateDrag();
  });
  private readonly dragClickKey = nextId('gantt-drag');
  private disarmDragClick?: () => void;
  /** The click that ends a drag selects nothing, here or in a listener above the chart. */
  readonly dragClick = {
    capture: true,
    handleEvent: (event: Event): void => { consumeSuppressedClick(event, this.dragClickKey); },
  };

  constructor(private readonly host: GanttEditingHost, private readonly access: GanttEditingAccess) {
    this.autoscrollFrame = new OwnedFrame(host);
    this.focusCheck = new OwnedTimeout(host);
  }

  private get preview(): GanttProposal | undefined { return this.access.preview(); }
  private set preview(value: GanttProposal | undefined) { this.access.setPreview(value); }

  /** Whether a bar is pressed, dragged or picked up. A press that is no drag yet has no preview. */
  get active(): boolean { return Boolean(this.preview || this.drag.press); }

  /** The task that is pressed, dragged or picked up. */
  get nodeId(): string | undefined { return this.drag.press?.node.id ?? this.preview?.node.id; }

  disconnect(): void {
    this.endGesture();
    this.preview = undefined;
    this.focusCheck.cancel();
    this.disarmDragClick?.();
    this.disarmDragClick = undefined;
  }

  cancelPreview(announce: boolean): void {
    this.preview = undefined;
    this.endGesture();
    if (announce) this.access.announce(this.access.localize('ganttCancelled'));
  }

  /** New data during a drag or pick-up: follow the task, or abandon the gesture when it is gone. */
  rebindProposal(from?: Placement): void {
    const { preview } = this;
    const current = preview?.node ?? this.drag.press?.node;
    if (!current) return;
    const fresh = rebindSubject([...this.access.nodes().values()], current);
    if (!fresh || fresh.start === undefined) { this.cancelPreview(true); return; }
    const handle = this.drag.press?.handle;
    // An edge or progress drag needs its handle, and progress is measured against the bar's length.
    if (
      handle && handle !== 'move' &&
      (fresh.milestone || fresh.children.length || (handle === 'progress' && fresh.end! - fresh.start !== current.end! - current.start!))
    ) {
      this.cancelPreview(false);
      return;
    }
    if (preview && from) {
      const placement = rebasePlacement(preview.placement, from, displayPlacement(fresh, this.access.pending()), minimumSpan(this.host.scale, fresh.allDay));
      this.preview = { ...preview, node: fresh, placement };
    }
    if (this.drag.press) this.drag.press = { ...this.drag.press, node: fresh };
  }

  /** What the start values of a pointer drag depend on. New tasks alone leave it as it is. */
  private gestureLayout(): string {
    return [this.host.scale, this.host.rangeStart, this.host.rangeEnd, this.access.firstDay(), this.access.isRtl(), this.access.unitPx(), this.access.tablePx()].join();
  }

  /** Ends a drag whose layout changed, and any proposal whose bar or target resource is no longer shown. */
  reconcileProposal(): void {
    const { drag: { press: gesture }, preview } = this;
    const node = gesture?.node ?? preview?.node;
    if (!node) return;
    const target = preview?.placement.resourceId;
    if (
      (gesture && gesture.layout !== this.gestureLayout()) ||
      (target !== undefined && target !== displayPlacement(node, this.access.pending()).resourceId && !this.access.hasResource(target)) ||
      !(this.host.view === 'resources'
        ? this.access.resourceRows().some(row => row.tasks.some(task => task.node.id === node.id))
        : this.access.isRowShown(node.id))
    ) this.cancelPreview(Boolean(preview?.grabbed));
  }

  pickUp(node: GanttNode): void {
    if (node.start === undefined) return;
    this.preview = { kind: 'move', node, placement: this.access.placementOf(node), grabbed: true };
    this.access.announce(this.access.localize('ganttPickedUp', { title: node.title }));
  }

  onGrabbedKeyDown(event: KeyboardEvent): void {
    const preview = this.preview!;
    const node = preview.node;
    const { placement } = preview;
    const base = displayPlacement(node, this.access.pending());
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      this.cancelPreview(true);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (isRepeatedActivationKey(event)) return;
      const movedOrReassigned = placement.start !== base.start || placement.resourceId !== base.resourceId;
      const resizedEnd = !movedOrReassigned && placement.end !== base.end;
      const spatialKind: 'move' | 'resize' | undefined = movedOrReassigned ? 'move' : resizedEnd ? 'resize' : undefined;
      const progressChanged = placement.progress !== base.progress;
      if (!spatialKind && !progressChanged) { this.cancelPreview(false); return; }
      if (spatialKind) this.access.request({ ...preview, kind: spatialKind, edge: 'end' });
      // A listener of the first request may have removed the chart.
      if (progressChanged && this.host.isConnected) this.access.request({ ...preview, kind: 'progress' });
      return;
    }
    const stepResult = stepGanttGrabbedPlacement({
      key: event.key,
      shiftKey: event.shiftKey,
      isRtl: this.access.isRtl(),
      scale: this.host.scale,
      firstDay: this.access.firstDay(),
      view: this.host.view,
      node,
      placement,
      resourceRows: this.access.resourceRows(),
    });
    if (!stepResult.handled) return;
    event.preventDefault();
    const { placement: next, reassignedRow } = stepResult;
    if (next === placement) return;
    this.preview = { ...preview, placement: next };
    if (reassignedRow !== undefined) this.access.followBar(reassignedRow, node.id);
    const message = stepResult.announce === 'task'
      ? this.access.taskLabel(node, next)
      : stepResult.announce === 'progress'
        ? this.access.localize('ganttProgress', { percent: progressPercent(this.access.locale(), next.progress) })
        : stepResult.resourceName!;
    this.access.announce(message);
  }

  readonly onGridFocusOut = (): void => {
    if (!this.preview?.grabbed) return;
    this.focusCheck.schedule(0, () => {
      if (!this.preview?.grabbed) return;
      const active = shadowFocusTarget(this.host);
      if (!isHtmlElement(active) || active.dataset['bar'] !== this.preview.node.id) this.cancelPreview(true);
    });
  };

  readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.drag.press || this.preview?.grabbed) return;
    const path = event.composedPath();
    let element: HTMLElement | undefined;
    let handle: GanttGesture['handle'] = 'move';
    for (const node of path) {
      if (node === event.currentTarget) break;
      if (!isHtmlElement(node)) continue;
      if (node.dataset['handle'] && handle === 'move') handle = node.dataset['handle'] as GanttGesture['handle'];
      if (node.dataset['bar'] !== undefined) { element = node; break; }
    }
    if (!element || !this.host.editable || event.pointerType === 'touch') return;
    const task = this.access.nodes().get(element.dataset['bar']!);
    if (!task || task.start === undefined) return;
    const grid = event.currentTarget as HTMLElement;
    if ((task.children.length || task.milestone) && handle !== 'move') handle = 'move';
    const body = this.access.body()!;
    const { x: scaleX } = visualScaleOf(body);
    this.drag.press = {
      pointerId: event.pointerId, node: task, handle, element: grid,
      x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY,
      scrollLeft: inlineScrollOf(body), unitPx: this.access.unitPx(), layout: this.gestureLayout(),
      barPx: readUntransformedInlineSize(element) || element.getBoundingClientRect().width / scaleX, moved: false,
    };
  };

  readonly onPointerLeave = (event: PointerEvent): void => {
    this.drag.leave(event);
  };

  readonly onPointerMove = (event: PointerEvent): void => {
    if (this.drag.move(event)) this.autoscroll();
  };

  /** Recomputes the preview from the gesture's last pointer position and the current scroll. */
  private updateDrag(): void {
    const gesture = this.drag.press!;
    const body = this.access.body()!;
    const node = gesture.node;
    const rtl = this.access.isRtl();
    const { x: scaleX } = visualScaleOf(body);
    const dx = ((gesture.lastX - gesture.x) / scaleX) * (rtl ? -1 : 1) + inlineScrollOf(body) - gesture.scrollLeft;
    const { kind, edge, placement } = computeGanttDragPlacement({
      handle: gesture.handle,
      dx,
      unitPx: gesture.unitPx,
      barPx: gesture.barPx,
      scale: this.host.scale,
      firstDay: this.access.firstDay(),
      view: this.host.view,
      node,
      base: displayPlacement(node, this.access.pending()),
      targetResourceId: this.host.view === 'resources' && gesture.handle === 'move' ? this.resourceAt(gesture.lastY) : undefined,
    });
    const current = this.preview?.placement;
    if (!current || current.start !== placement.start || current.end !== placement.end || current.progress !== placement.progress || current.resourceId !== placement.resourceId) {
      this.preview = { kind, edge, node, placement };
    }
  }

  /** The resource id of the row under a client y; unassigned rows keep the current assignment. */
  private resourceAt(clientY: number): string | undefined {
    const rowsElement = this.host.renderRoot.querySelector<HTMLElement>('[part="rows"]')!;
    const { y: scaleY } = visualScaleOf(rowsElement);
    return resourceIdAtOffset(this.access.resourceRows(), (clientY - rowsElement.getBoundingClientRect().top) / scaleY, this.access.rowPx());
  }

  /** Scrolls while a drag is within 2rem of the body's edge, proportionally to the depth. */
  private autoscroll(): void {
    const gesture = this.drag.press!;
    const body = this.access.body()!;
    const rect = body.getBoundingClientRect();
    const { x: scaleX, y: scaleY } = visualScaleOf(body);
    const edge = 2 * this.access.rootFontSize();
    const localX = (gesture.lastX - rect.left) / scaleX;
    const localY = (gesture.lastY - rect.top) / scaleY;
    const start = this.access.isRtl() ? 0 : this.access.tablePx();
    const end = body.clientWidth - (this.access.isRtl() ? this.access.tablePx() : 0);
    const dx = localX < start + edge ? -(start + edge - localX) : localX > end - edge ? localX - (end - edge) : 0;
    const dy = localY < edge ? -(edge - localY) : localY > body.clientHeight - edge ? localY - (body.clientHeight - edge) : 0;
    if (!dx && !dy) return;
    this.autoscrollFrame.schedule(() => {
      if (this.drag.press !== gesture) return;
      const beforeLeft = body.scrollLeft;
      const beforeTop = body.scrollTop;
      body.scrollBy({ left: Math.round(Math.min(Math.max(dx, -edge), edge) / 2), top: Math.round(Math.min(Math.max(dy, -edge), edge) / 2) });
      if (body.scrollLeft === beforeLeft && body.scrollTop === beforeTop) return;
      this.updateDrag();
      this.autoscroll();
    });
  }

  readonly onPointerUp = (event: PointerEvent): void => {
    const gesture = this.drag.release(event);
    if (!gesture) return;
    this.autoscrollFrame.cancel();
    const preview = this.preview;
    if (!gesture.moved || !preview) { this.preview = undefined; return; }
    const view = this.host.ownerDocument.defaultView;
    if (view) this.disarmDragClick = armClickSuppression(view, this.dragClickKey);
    const node = gesture.node;
    const base = displayPlacement(node, this.access.pending());
    const { placement } = preview;
    if (placement.start === base.start && placement.end === base.end && placement.progress === base.progress && placement.resourceId === base.resourceId) {
      this.preview = undefined;
      return;
    }
    this.access.request(preview);
  };

  readonly onPointerCancel = (event: PointerEvent): void => {
    if (this.drag.owns(event)) this.cancelPreview(false);
  };

  private endGesture(): void {
    this.drag.end();
    this.autoscrollFrame.cancel();
  }

  readonly onHostKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.drag.press && !shouldIgnoreNavigationKey(event)) {
      event.preventDefault();
      this.cancelPreview(true);
    }
  };
}
