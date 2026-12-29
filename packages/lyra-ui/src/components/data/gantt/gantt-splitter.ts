import type { ReactiveControllerHost } from 'lit';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { separatorArrowDirection, separatorDelta, SeparatorDragController } from '../../../internal/separator-drag.js';
import { computeGanttTableBounds, resolveGanttSplitterKey } from './gantt-interaction.js';
import { visualScaleOf } from './gantt-layout.js';

interface GanttSplitterHost extends HTMLElement, ReactiveControllerHost {
  tableInlineSize: string;
}

interface GanttSplitterDeps {
  readonly isRtl: () => boolean;
  /** Whether the chart shows a table with a splitter beside it. */
  readonly shown: () => boolean;
  /** Rendered table width. */
  readonly tablePx: () => number;
  readonly inlineSize: () => number;
  readonly rootFontSize: () => number;
  readonly body: () => HTMLElement | null;
  readonly emitResize: () => void;
}

/** Pointer and keyboard resizing of the task table. */
export class GanttSplitter {
  private readonly pointer: SeparatorDragController;
  private drag?: {
    readonly x: number;
    readonly width: number;
    readonly rtl: boolean;
    readonly initial: string;
    /** The width of the last move. An app may write an earlier one back in between. */
    written?: string;
  };

  constructor(private readonly host: GanttSplitterHost, private readonly deps: GanttSplitterDeps) {
    this.pointer = new SeparatorDragController(host, event => this.onMove(event), event => this.onEnd(event));
  }

  bounds(): { readonly min: number; readonly max: number } {
    return computeGanttTableBounds(this.deps.rootFontSize(), this.deps.inlineSize());
  }

  readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || !this.pointer.start(event, event.currentTarget as HTMLElement)) return;
    event.preventDefault();
    this.drag = {
      x: event.clientX, width: this.deps.tablePx(), rtl: this.deps.isRtl(), initial: this.host.tableInlineSize,
    };
  };

  private onMove(event: PointerEvent): void {
    this.reconcile();
    const { drag } = this;
    if (!drag) return;
    const { x: scaleX } = visualScaleOf(this.deps.body() ?? this.host);
    this.resizeTo(drag.width + separatorDelta(drag.x, event, 'inline', drag.rtl) / scaleX);
    drag.written = this.host.tableInlineSize;
  }

  private onEnd(event: PointerEvent): void {
    if (event.type === 'pointerup') this.reconcile();
    else this.cancel();
    const { drag } = this;
    this.drag = undefined;
    if (drag?.written === undefined) return;
    this.host.tableInlineSize = drag.written;
    if (drag.written !== drag.initial) this.deps.emitResize();
  }

  /** Ends a drag whose splitter is gone or whose direction changed. */
  reconcile(): void {
    const { drag } = this;
    if (drag && (!this.deps.shown() || this.deps.isRtl() !== drag.rtl)) this.cancel();
  }

  /** Ends a drag without an event. The table returns to its width before the drag, unless the app set another one. */
  cancel(): void {
    const { drag } = this;
    if (!drag) return;
    this.drag = undefined;
    this.pointer.cancelAll();
    if (this.host.tableInlineSize === drag.written) this.host.tableInlineSize = drag.initial;
  }

  private resizeTo(px: number): boolean {
    const { min, max } = this.bounds();
    const next = `${Math.round(Math.min(max, Math.max(min, px)))}px`;
    if (next === this.host.tableInlineSize) return false;
    this.host.tableInlineSize = next;
    return true;
  }

  readonly onKeyDown = (event: KeyboardEvent): void => {
    const direction = separatorArrowDirection(event, 'inline', this.deps.isRtl());
    const next = resolveGanttSplitterKey(
      event.key, direction, shouldIgnoreNavigationKey(event), this.deps.tablePx(), this.deps.rootFontSize(), this.bounds(),
    );
    if (next === undefined) return;
    event.preventDefault();
    if (this.resizeTo(next)) this.deps.emitResize();
  };
}
