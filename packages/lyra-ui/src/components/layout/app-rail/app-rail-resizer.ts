import { html, type TemplateResult } from 'lit';
import type { ReactiveControllerHost } from 'lit';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import type { VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { resolveCssLength } from '../../../internal/css-length.js';
import { isRtl } from '../../../internal/rtl.js';
import { finiteRange } from '../../../internal/numbers.js';
import {
  SeparatorDragController,
  separatorArrowDirection,
  separatorDelta,
} from '../../../internal/separator-drag.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraAppRailMode } from './app-rail-mode.js';

interface AppRailResizeDetail {
  widthPx: number;
}

export interface AppRailResizerHost extends HTMLElement, ReactiveControllerHost {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly resizable: boolean;
  readonly mode: LyraAppRailMode;
  readonly minRailWidth: number | string;
  readonly maxRailWidth: number | string;
  railWidth?: number | string | undefined;
}

export interface AppRailResizerDeps {
  readonly placedAtEnd: () => boolean;
  readonly effectiveDirection: () => 'ltr' | 'rtl';
  readonly effectiveLocale: () => string;
  readonly baseEl: () => HTMLElement | null;
  readonly persistReady: () => boolean;
  readonly widthWriteGuard: VetoWriteGuard;
  readonly localizeResizeNavigation: () => string;
  readonly localizeResizeValuePixels: (value: string) => string;
  readonly emitResizeRequest: (
    detail: AppRailResizeDetail,
    init: { cancelable: true },
  ) => CustomEvent<AppRailResizeDetail>;
  readonly emitResize: (detail: AppRailResizeDetail) => CustomEvent<AppRailResizeDetail>;
  readonly persistState: () => void;
}

/**
 * Owns pointer/keyboard width resizing, bounds sanitization, live resizer handle positioning,
 * and `[part="resizer"]` rendering for `<lr-app-rail>`.
 */
export class AppRailResizerController {
  private readonly host: AppRailResizerHost;
  private readonly deps: AppRailResizerDeps;
  private _dragging = false;
  private resizePointerId?: number;
  private readonly resizeController: SeparatorDragController;
  private resizeStartX = 0;
  private resizeScaleX = 1;
  private resizeRtl = false;
  private resizeAtEnd = false;
  private resizeStartWidth = 0;
  private resizeInitialValue: number | string | undefined;
  /** The width after the last move of a gesture that changed it. An app may write an earlier one back in between. */
  private resizeWrittenWidth?: number | string;
  private readonly positionObserver: OwnedResizeObserver;
  private observedResizer?: HTMLElement;
  private lastDirection?: 'ltr' | 'rtl';
  private measuredWidthPx?: number;

  constructor(host: AppRailResizerHost, deps: AppRailResizerDeps) {
    this.host = host;
    this.deps = deps;
    this.resizeController = new SeparatorDragController(
      host,
      (event) => this.onPointerMove(event),
      (event) => this.onPointerUp(event),
    );
    this.positionObserver = new OwnedResizeObserver(host, () => this.syncPosition());
  }

  get dragging(): boolean {
    return this._dragging;
  }

  get positionObserverActive(): boolean {
    return this.positionObserver.active;
  }

  get lastResizerDirection(): 'ltr' | 'rtl' | undefined {
    return this.lastDirection;
  }

  private setDragging(next: boolean): void {
    this._dragging = next;
    this.host.toggleAttribute('dragging', next);
  }

  pixelsOf(value: number | string | null | undefined): number | undefined {
    if (typeof value === 'number') return value;
    return typeof value === 'string' ? resolveCssLength(value, { host: this.host }) : undefined;
  }

  get railWidthInPixels(): number | undefined {
    const width = this.host.railWidth;
    return typeof width === 'string' ? this.pixelsOf(width) : width;
  }

  get safeMinRailWidthPx(): number {
    return finiteRange(this.pixelsOf(this.host.minRailWidth) ?? Number.NaN, 190, 0);
  }

  get safeMaxRailWidthPx(): number {
    return Math.max(
      this.safeMinRailWidthPx,
      finiteRange(this.pixelsOf(this.host.maxRailWidth) ?? Number.NaN, 440, 0),
    );
  }

  get effectiveRailWidthPx(): number {
    if (this.host.railWidth != null) {
      return finiteRange(
        this.railWidthInPixels ?? Number.NaN,
        this.safeMinRailWidthPx,
        this.safeMinRailWidthPx,
        this.safeMaxRailWidthPx,
      );
    }
    return finiteRange(
      this.deps.baseEl()?.offsetWidth || 240,
      this.safeMinRailWidthPx,
      this.safeMinRailWidthPx,
      this.safeMaxRailWidthPx,
    );
  }

  private valueText(widthPx: number): string {
    return this.deps.localizeResizeValuePixels(
      getPlainNumberFormat(this.deps.effectiveLocale()).format(Math.round(widthPx)),
    );
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      !this.host.resizable ||
      this.host.mode !== 'full' ||
      this.resizePointerId !== undefined
    ) return;
    const resizer = e.currentTarget as HTMLElement;
    if (!this.resizeController.start(e, resizer)) return;
    this.resizePointerId = e.pointerId;
    this.resizeStartX = e.clientX;
    this.resizeRtl = isRtl(this.host);
    this.resizeAtEnd = this.deps.placedAtEnd();
    this.resizeScaleX = layoutScale(this.host).x;
    this.resizeStartWidth = this.effectiveRailWidthPx;
    this.resizeInitialValue = this.host.railWidth;
    this.resizeWrittenWidth = undefined;
    this.setDragging(true);
  };

  /** Ends a gesture whose handle is gone or whose edge moved to the other side. The rail returns to
   *  its width before the gesture unless the app has set another one. */
  reconcileGesture(): void {
    if (
      this.resizePointerId !== undefined &&
      (!this.host.resizable ||
        this.host.mode !== 'full' ||
        isRtl(this.host) !== this.resizeRtl ||
        this.deps.placedAtEnd() !== this.resizeAtEnd)
    ) {
      const written = this.resizeWrittenWidth;
      this.endGesture();
      if (written !== undefined && this.host.railWidth === written) this.host.railWidth = this.resizeInitialValue;
    }
  }

  private onPointerMove(e: PointerEvent): void {
    this.reconcileGesture();
    if (this.resizePointerId === undefined) return;
    const delta =
      separatorDelta(this.resizeStartX, e, 'inline', this.resizeRtl !== this.resizeAtEnd) /
      this.resizeScaleX;
    const next = Math.min(
      this.safeMaxRailWidthPx,
      Math.max(this.safeMinRailWidthPx, this.resizeStartWidth + delta),
    );
    this.requestResize(next, false);
  }

  private onPointerUp(e: PointerEvent): void {
    this.reconcileGesture();
    const commit = e.type === 'pointerup';
    if (commit && this.resizeWrittenWidth !== undefined) this.host.railWidth = this.resizeWrittenWidth;
    this.endGesture(commit);
  }

  endGesture(commit = false): void {
    const pointerId = this.resizePointerId;
    // Reading the width can force a layout, so only a finished resize does.
    const widthPx = commit && this.resizeWrittenWidth !== undefined ? this.effectiveRailWidthPx : undefined;
    this.resizePointerId = undefined;
    this.resizeWrittenWidth = undefined;
    this.setDragging(false);
    if (pointerId !== undefined) this.resizeController.end(pointerId);
    if (widthPx !== undefined) {
      this.deps.emitResize({ widthPx });
      if (this.deps.persistReady()) this.deps.persistState();
    }
  }

  private requestResize(next: number, commit = true): boolean {
    if (!this.host.resizable || this.host.mode !== 'full' || !this.host.isConnected) return false;
    if (next === this.effectiveRailWidthPx) {
      if (!commit && this.resizeWrittenWidth !== undefined) this.resizeWrittenWidth = this.host.railWidth;
      return false;
    }
    let applied = false;
    const mark = this.deps.widthWriteGuard.open();
    requestThenCommit({
      guard: this.deps.widthWriteGuard,
      requestDetail: { widthPx: next },
      emitRequest: (detail, init: { cancelable: true }) =>
        this.deps.emitResizeRequest(detail, init),
      commit: () => {
        if (!this.host.resizable || this.host.mode !== 'full' || !this.host.isConnected) return;
        this.host.railWidth = next;
        applied = true;
        if (commit) this.deps.emitResize({ widthPx: next });
        else this.resizeWrittenWidth = next;
      },
    });
    // A width that a listener set in answer belongs to the app: neither a release nor an interruption undoes it.
    if (!commit && !applied && this.deps.widthWriteGuard.touchedSince(mark)) {
      this.resizeInitialValue = this.host.railWidth;
      if (this.resizeWrittenWidth !== undefined) this.resizeWrittenWidth = this.host.railWidth;
    }
    this.reconcileGesture();
    return applied;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    const rtl = this.deps.effectiveDirection() === 'rtl';
    const direction = separatorArrowDirection(e, 'inline', rtl !== this.deps.placedAtEnd());
    const step = 8;
    const width = this.effectiveRailWidthPx;
    const next =
      direction === 1 ? Math.min(this.safeMaxRailWidthPx, width + step)
      : direction === -1 ? Math.max(this.safeMinRailWidthPx, width - step)
      : e.key === 'Home' ? this.safeMinRailWidthPx
      : e.key === 'End' ? this.safeMaxRailWidthPx
      : width;
    if (next === width) return;
    e.preventDefault();
    this.requestResize(next);
  };

  syncBaseWidth(peeking: boolean): void {
    const baseEl = this.deps.baseEl();
    if (!baseEl) return;
    if (this.host.resizable && this.host.railWidth != null && this.host.mode === 'full') {
      baseEl.style.setProperty('inline-size', `${this.effectiveRailWidthPx}px`);
    } else {
      baseEl.style.removeProperty('inline-size');
    }
    if (peeking && this.host.resizable && this.host.railWidth != null) {
      baseEl.style.setProperty('--_lr-app-rail-peek-width', `${this.effectiveRailWidthPx}px`);
    } else {
      baseEl.style.removeProperty('--_lr-app-rail-peek-width');
    }
  }

  /** Follows the current resizer and returns whether that placed it. */
  observePosition(): boolean {
    const resizer = this.host.renderRoot.querySelector<HTMLElement>('[part="resizer"]');
    const baseEl = this.deps.baseEl();
    if (!this.host.isConnected || !resizer || !baseEl || this.host.mode !== 'full' || !this.host.resizable) {
      this.disconnectPosition();
      return false;
    }
    if (this.observedResizer === resizer) return false;
    this.disconnectPosition();
    for (const target of [this.host, baseEl, resizer]) {
      this.positionObserver.observe(target, { box: 'border-box' });
    }
    if (!this.positionObserver.active) return false;
    this.observedResizer = resizer;
    this.syncPosition();
    return true;
  }

  disconnectPosition(): void {
    this.positionObserver.clear();
    this.observedResizer = undefined;
    this.lastDirection = undefined;
  }

  syncPosition(): void {
    const resizer = this.host.renderRoot.querySelector<HTMLElement>('[part="resizer"]');
    const baseEl = this.deps.baseEl();
    if (!resizer || !baseEl || this.host.mode !== 'full' || !this.host.resizable) return;
    const hostRect = this.host.getBoundingClientRect();
    const baseRect = baseEl.getBoundingClientRect();
    const direction = this.deps.effectiveDirection();
    this.lastDirection = direction;
    const rtl = direction === 'rtl';
    let scale = 1;
    if (this._dragging) {
      scale = this.resizeScaleX;
    } else if (this.host.isConnected && this.host.offsetWidth > 0 && this.host.offsetHeight > 0) {
      const ratio = hostRect.width / this.host.offsetWidth;
      if (Number.isFinite(ratio) && ratio > 0) scale = ratio;
    }
    const width = this.effectiveRailWidthPx;
    if (this.deps.placedAtEnd()) {
      const offset = rtl ? hostRect.right - baseRect.right : baseRect.left - hostRect.left;
      resizer.style.setProperty(
        'inset-inline-start',
        `calc(${offset / scale}px - var(--_lr-app-rail-resizer-hit-area))`,
      );
    } else {
      const offset = rtl ? hostRect.right - baseRect.left : baseRect.right - hostRect.left;
      resizer.style.setProperty('inset-inline-start', `${offset / scale}px`);
    }
    resizer.style.setProperty('inset-inline-end', 'auto');
    this.measuredWidthPx = width;
    resizer.setAttribute('aria-valuenow', String(Math.round(width)));
    resizer.setAttribute('aria-valuetext', this.valueText(width));
  }

  render(): TemplateResult {
    const railWidthPx = this.host.railWidth == null && this.measuredWidthPx !== undefined
      ? this.measuredWidthPx
      : this.effectiveRailWidthPx;
    // hit-area-exempt: a drag separator, not a tap-to-activate icon button. Its pointer band is
    // the WCAG 2.5.8 minimum outside the rail edge, floored at the icon-button size for coarse
    // pointers (see app-rail.styles.ts), so it never covers the rail's scrollbar or items.
    return html`<div
      part="resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label=${this.deps.localizeResizeNavigation()}
      aria-valuenow=${Math.round(railWidthPx)}
      aria-valuetext=${this.valueText(railWidthPx)}
      aria-valuemin=${this.safeMinRailWidthPx}
      aria-valuemax=${this.safeMaxRailWidthPx}
      tabindex="0"
      @pointerdown=${this.onPointerDown}
      @keydown=${this.onKeyDown}
    ><span part="resizer-track"></span></div>`;
  }
}
