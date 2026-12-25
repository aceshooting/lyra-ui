import type { ReactiveControllerHost } from 'lit';
import { isRtl } from '../../../internal/rtl.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import {
  SeparatorDragController,
  separatorArrowDirection,
  separatorCoordinate,
  separatorDelta,
} from '../../../internal/separator-drag.js';
import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';

export const KEYBOARD_STEP = 2;

interface DragState {
  index: number;
  startPos: number;
  base: HTMLElement;
  rtl: boolean;
  scale: number;
  appliedDelta: number;
  acceptedResize: boolean;
}

export interface MultiSplitResizeDeps {
  readonly baseEl: () => HTMLElement | undefined;
  readonly sizes: () => readonly number[];
  readonly effectiveOrientation: () => LyraOrientation;
  readonly isDividerDisabled: (index: number) => boolean;
  readonly dividerPair: (index: number) => [number, number] | null;
  readonly clampPair: (
    sizes: readonly number[],
    i: number,
    j: number,
    delta: number,
    containerSize: number,
  ) => number[];
  readonly dividerValueRange: (index: number) => { min: number; max: number };
  readonly requestResize: (next: number[], commit: boolean, index: number) => boolean;
  readonly applyDelta: (index: number, delta: number) => void;
  readonly settle: () => void;
}

/**
 * Owns pointer-driven and keyboard divider resize interactions for `<lr-multi-split>`.
 */
export class MultiSplitResizeController {
  private readonly host: HTMLElement & ReactiveControllerHost;
  private readonly deps: MultiSplitResizeDeps;
  private readonly drags = new Map<number, DragState>();
  private readonly dragController: SeparatorDragController;

  constructor(host: HTMLElement & ReactiveControllerHost, deps: MultiSplitResizeDeps) {
    this.host = host;
    this.deps = deps;
    this.dragController = new SeparatorDragController(
      host,
      (event) => this.onPointerMove(event),
      (event) => this.onPointerUp(event),
    );
  }

  endAll(): void {
    this.drags.clear();
    this.dragController.cancelAll();
  }

  readonly onPointerDown = (e: PointerEvent, index: number): void => {
    // CSS cannot block a synthetic pointerdown on a disabled divider.
    if (e.button !== 0 || this.deps.isDividerDisabled(index)) return;
    const divider = e.currentTarget as HTMLElement;
    if (!this.dragController.start(e, divider)) return;
    const base = this.deps.baseEl()!;
    const vertical = this.deps.effectiveOrientation() === 'vertical';
    this.drags.set(e.pointerId, {
      index,
      startPos: separatorCoordinate(e, vertical ? 'block' : 'inline'),
      base,
      rtl: !vertical && isRtl(this.host),
      scale: layoutAxisExtent(base, vertical ? 'height' : 'width').scale,
      appliedDelta: 0,
      acceptedResize: false,
    });
  };

  readonly onDividerKeyDown = (e: KeyboardEvent, index: number): void => {
    if (this.deps.isDividerDisabled(index) || e.defaultPrevented || shouldIgnoreNavigationKey(e)) {
      return;
    }
    const vertical = this.deps.effectiveOrientation() === 'vertical';
    const direction = separatorArrowDirection(
      e,
      vertical ? 'block' : 'inline',
      !vertical && isRtl(this.host),
    );
    // Own handled keys even at a limit to prevent page scrolling.
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const { min, max } = this.deps.dividerValueRange(index);
      const current = this.deps.sizes()[this.deps.dividerPair(index)?.[0] ?? index];
      if (current !== undefined) {
        const target = e.key === 'Home' ? min : max;
        this.deps.applyDelta(index, target - current);
      }
    } else if (direction === 1 || direction === -1) {
      e.preventDefault();
      this.deps.applyDelta(index, direction * KEYBOARD_STEP);
    }
  };

  private onPointerMove(e: PointerEvent): void {
    // The controller only reports pointers whose drag is still recorded.
    const drag = this.drags.get(e.pointerId)!;
    // A forced or responsive collapse can disable the divider mid-drag.
    if (this.deps.isDividerDisabled(drag.index)) {
      this.endAll();
      return;
    }
    const vertical = this.deps.effectiveOrientation() === 'vertical';
    if (!vertical && isRtl(this.host) !== drag.rtl) {
      this.endAll();
      return;
    }
    const total = vertical ? drag.base.clientHeight : drag.base.clientWidth;
    if (!Number.isFinite(total) || total <= 0) {
      this.endAll();
      return;
    }
    const cumulativeDelta =
      (separatorDelta(drag.startPos, e, vertical ? 'block' : 'inline', drag.rtl) /
        drag.scale /
        total) *
      100;
    // Concurrent drags on adjacent dividers share a panel. Clamp each incremental delta against
    // live sizes so both pointers see the other's change and the total stays at 100%.
    const incremental = cumulativeDelta - drag.appliedDelta;
    const pair = this.deps.dividerPair(drag.index);
    if (!pair) return;
    const [leading, trailing] = pair;
    const sizes = this.deps.sizes();
    const priorValue = sizes[leading];
    if (priorValue === undefined) return;
    const paired = this.deps.clampPair(sizes, leading, trailing, incremental, total);
    const pairedA = paired[leading];
    const pairedB = paired[trailing];
    if (pairedA === undefined || pairedB === undefined) return;
    const next = [...sizes];
    next[leading] = pairedA;
    next[trailing] = pairedB;
    if (!this.deps.requestResize(next, false, drag.index)) return;
    drag.appliedDelta += pairedA - priorValue;
    drag.acceptedResize = true;
  }

  private onPointerUp(e: PointerEvent): void {
    const drag = this.drags.get(e.pointerId)!;
    this.drags.delete(e.pointerId);
    if (
      e.type === 'pointerup' &&
      drag.acceptedResize &&
      this.host.isConnected &&
      !this.deps.isDividerDisabled(drag.index) &&
      !(this.deps.effectiveOrientation() === 'horizontal' && isRtl(this.host) !== drag.rtl)
    ) {
      this.deps.settle();
    }
    this.dragController.end(e.pointerId);
  }
}
