import { guard } from 'lit/directives/guard.js';
import type { LyraChartCategoryRange } from './chart-category-zoom.js';
import { html, svg, nothing, type TemplateResult } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { isEditableKeyEventTarget } from '../../../internal/hotkey.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { domainFraction } from './lite-chart-scale.js';
import type { LiteChartHost, LyraLiteChartZoomDetail } from './lite-chart-host.js';
import type { LiteChartModel, ZoomSpan, InteractiveMark } from './lite-chart-model.js';

/** Horizontal pointer travel, in CSS pixels, before a press on the plot becomes a zoom selection. */
const ZOOM_DRAG_THRESHOLD = 4;
/** Sparkline buckets drawn in the overview strip; longer series keep each bucket's extremes. */
const OVERVIEW_BUCKETS = 256;
type OverviewControl = 'start' | 'end' | 'window';

type Selection = { anchor: number; focus: number } | null;

/** Owns pointer and keyboard gestures and maps their screen coordinates to source rows. */
export class LiteChartZoom {
  constructor(
    private readonly host: LiteChartHost,
    private readonly model: LiteChartModel,
    private readonly controls: {
      svg(): SVGSVGElement | undefined;
      selection(): Selection;
      select(selection: Selection): void;
      refocus(): void;
      announce(text: string): void;
      propose(detail: LyraLiteChartZoomDetail): Event;
    },
  ) {}

  get selection(): Selection { return this.controls.selection(); }
  set selection(value: Selection) { this.controls.select(value); }

  pointerSvgPosition(event: PointerEvent | MouseEvent): DOMPoint | undefined {
    const matrix = this.controls.svg()?.getScreenCTM();
    if (!matrix) return undefined;
    let inverse: DOMMatrix;
    try {
      inverse = matrix.inverse();
    } catch {
      return undefined;
    }
    const position = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
    return Number.isFinite(position.x) && Number.isFinite(position.y) ? position : undefined;
  }
  drag?: {
    pointerId: number; clientX: number; anchor: number; active: boolean;
    /** Set for a Shift+drag pan: the window it started from and the client pixels per category. */
    pan?: { start: number; end: number; pitch: number; moved: boolean };
  };
  /** Rendered category centres, in source order, for mapping a pointer to a category. */
  hitRows: readonly (readonly [index: number, x: number])[] = [];
  bounds = { x: 0, y: 0, width: 0, height: 0 };
  #suppressClick = false;
  #cancelClickGuard?: () => void;
  refocusAfterReset = false;

  clearClickGuard(): void {
    this.#cancelClickGuard?.();
    this.#cancelClickGuard = undefined;
    this.#suppressClick = false;
  }
  /** The category a keyboard pan revealed, focused once the panned window renders. */
  focusTarget?: { datasetIndex: number; index: number };
  /** The record count the window last saw, so appended categories can slide a following window. */
  recordCount = -1;
  overviewDrag?: { pointerId: number; control: OverviewControl; clientX: number; start: number; end: number; rect: DOMRect };

  private label(index: number): string {
    const label = this.model.labels[index];
    return typeof label === 'string' && label.trim() ? label : formatChartValue(index + 1, this.model.view.locale());
  }

  rangeText(start: number, end: number): string {
    return this.model.view.localize('liteChartZoomRange', undefined, { start: this.label(start), end: this.label(end) });
  }

  // A null or full range clears zoom. Listeners can veto the change.
  private request(range: LyraChartCategoryRange | null, options: { reset?: boolean; announce?: boolean } = {}): boolean {
    this.selection = null;
    const count = this.model.recordCount();
    const full = !range || (range.startIndex <= 0 && range.endIndex >= count - 1);
    const detail: LyraLiteChartZoomDetail = full
      ? { zoomed: false }
      : { zoomed: true, range: { startIndex: range.startIndex, endIndex: range.endIndex } };
    const event = this.controls.propose(detail);
    if (event.defaultPrevented) return false;
    // With a narrower resting window, the full range has to be stated explicitly.
    this.host.xRange = options.reset ? null
      : full ? (this.model.defaultZoomWindow(count) ? Object.freeze({ startIndex: 0, endIndex: count - 1 }) : null)
      : Object.freeze({ startIndex: range.startIndex, endIndex: range.endIndex });
    if (options.announce !== false) {
      this.controls.announce(full
        ? this.model.view.localize('liteChartZoomReset')
        : this.rangeText(range.startIndex, range.endIndex));
    }
    return true;
  }

  /** Proposes the window `[start, end]` unless it is the one already shown. */
  #proposeWindow(start: number, end: number, announce: boolean): boolean {
    const count = this.model.recordCount();
    const current = this.model.zoomWindow() ?? { start: 0, end: count - 1 };
    if (current.start === start && current.end === end) return false;
    return this.request({ startIndex: start, endIndex: end }, { announce });
  }

  #applySelection(): boolean {
    const pending = this.selection;
    this.selection = null;
    if (!pending || pending.anchor === pending.focus) return false;
    const start = Math.min(pending.anchor, pending.focus);
    const end = Math.max(pending.anchor, pending.focus);
    const count = this.model.recordCount();
    if (start === 0 && end === count - 1 && !this.model.zoomWindow()) return false;
    return this.request({ startIndex: start, endIndex: end });
  }

  reset(): boolean {
    this.selection = null;
    if (!this.model.zoomResettable) return false;
    // Move focus before the reset control unmounts.
    const fromResetButton = (this.host.renderRoot as ShadowRoot | undefined)?.activeElement?.getAttribute('part') === 'reset-zoom-button';
    const resting = this.model.defaultZoomWindow();
    const accepted = this.request(resting ? { startIndex: resting.start, endIndex: resting.end } : null, { reset: true });
    if (accepted && fromResetButton) this.refocusAfterReset = true;
    return accepted;
  }

  /** Widens (`-1`) or narrows (`1`) the window by a factor of two around `centre`. */
  #step(direction: 1 | -1, centre?: number): void {
    const count = this.model.recordCount();
    const current = this.model.zoomWindow() ?? { start: 0, end: count - 1 };
    const width = current.end - current.start + 1;
    const next = direction < 0 ? Math.min(count, width * 2) : Math.min(width, Math.max(2, Math.ceil(width / 2)));
    if (next === width) return;
    const middle = centre ?? (current.start + current.end) / 2;
    const start = Math.min(count - next, Math.max(0, Math.round(middle - (next - 1) / 2)));
    this.#proposeWindow(start, start + next - 1, true);
  }

  /** Follows appended categories: a following window that ended on the newest category keeps its
   *  width at the new end, and a window losing `dropped` leading categories moves with them. */
  followData(priorCount: number, count: number, dropped: number): void {
    const { host } = this;
    const shown = host.xRange && typeof host.xRange === 'object' ? this.model.clampZoomRange(host.xRange, priorCount) : null;
    if (!shown || count < 1) return;
    let next: ZoomSpan | null;
    if (host.followLatest && shown.end === priorCount - 1 && count !== priorCount) {
      const width = shown.end - shown.start;
      next = shown.start === 0 ? { start: 0, end: count - 1 } : { start: Math.max(0, count - 1 - width), end: count - 1 };
    } else if (dropped > 0 && !(host.followLatest && shown.end === priorCount - 1)) {
      next = shown.end < dropped ? null : { start: Math.max(0, shown.start - dropped), end: shown.end - dropped };
    } else {
      return;
    }
    host.xRange = next ? Object.freeze({ startIndex: next.start, endIndex: next.end }) : null;
  }

  #setSelection(anchor: number, focus: number): void {
    if (this.selection?.anchor === anchor && this.selection.focus === focus) return;
    this.selection = { anchor, focus };
  }

  /** The nearest rendered category to a pointer, or undefined outside the plot when `inside`. */
  #indexAt(event: PointerEvent | MouseEvent, inside: boolean): number | undefined {
    if (!this.hitRows.length) return undefined;
    const position = this.pointerSvgPosition(event);
    if (!position) return undefined;
    const plot = this.bounds;
    if (inside && (position.x < plot.x || position.x > plot.x + plot.width ||
      position.y < plot.y || position.y > plot.y + plot.height)) return undefined;
    let best = this.hitRows[0]!;
    for (const row of this.hitRows) {
      if (Math.abs(row[1] - position.x) < Math.abs(best[1] - position.x)) best = row;
    }
    return best[0];
  }

  /** Client pixels between adjacent categories of the rendered window, or 0 when unknown. */
  #pitch(): number {
    const rows = this.hitRows;
    const first = rows[0];
    const last = rows[rows.length - 1];
    const scale = this.controls.svg()?.getScreenCTM()?.a ?? 0;
    if (!first || !last || last[0] === first[0]) return 0;
    return Math.abs((last[1] - first[1]) / (last[0] - first[0]) * scale);
  }

  readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.host.zoomable || !this.model.zoomSupported || event.button !== 0 || !event.isPrimary) return;
    const anchor = this.#indexAt(event, true);
    if (anchor === undefined) return;
    const shown = event.shiftKey ? this.model.zoomWindow() : null;
    const pitch = shown ? this.#pitch() : 0;
    this.drag = { pointerId: event.pointerId, clientX: event.clientX, anchor, active: false,
      ...(shown && pitch > 0 ? { pan: { start: shown.start, end: shown.end, pitch, moved: false } } : {}) };
  };

  readonly onPointerMove = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      if (Math.abs(event.clientX - drag.clientX) < ZOOM_DRAG_THRESHOLD) return;
      drag.active = true;
      try { this.controls.svg()?.setPointerCapture(event.pointerId); } catch { /* the pointer already ended */ }
    }
    event.preventDefault();
    const pan = drag.pan;
    if (pan) {
      const count = this.model.recordCount();
      if (count < 2) return;
      // Dragging the content right reveals earlier categories (or later when categories are reversed).
      const width = Math.min(count - 1, Math.max(0, pan.end - pan.start));
      const direction = this.model.categoriesReversed ? -1 : 1;
      const shift = Math.round(((drag.clientX - event.clientX) * direction) / pan.pitch);
      const start = Math.max(0, Math.min(count - 1 - width, pan.start + shift));
      if (this.#proposeWindow(start, start + width, false)) pan.moved = true;
      return;
    }
    const focus = this.#indexAt(event, false);
    if (focus !== undefined) this.#setSelection(drag.anchor, focus);
  };

  readonly onPointerUp = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    this.drag = undefined;
    if (!drag.active) return;
    // The release over a mark would otherwise activate it as a click.
    this.clearClickGuard();
    const view = this.host.ownerDocument?.defaultView;
    if (view) {
      this.#suppressClick = true;
      const handle = view.setTimeout(() => {
        this.#cancelClickGuard = undefined;
        this.#suppressClick = false;
      }, 0);
      this.#cancelClickGuard = () => view.clearTimeout(handle);
    }
    if (drag.pan) {
      const shown = this.model.zoomWindow();
      if (drag.pan.moved && shown) this.controls.announce(this.rangeText(shown.start, shown.end));
      return;
    }
    this.#applySelection();
  };

  readonly onPointerCancel = (event: PointerEvent): void => {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    this.drag = undefined;
    this.selection = null;
  };

  readonly onDoubleClick = (event: MouseEvent): void => {
    if (!this.host.zoomable || !this.model.zoomResettable) return;
    event.preventDefault();
    this.host.resetZoom();
  };

  readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || !(this.host.zoomable || this.host.withOverview)) return;
    if (event.key === 'Escape') {
      if (this.selection) {
        event.preventDefault();
        this.selection = null;
      } else if (this.model.zoomResettable && !isEditableKeyEventTarget(event)) {
        event.preventDefault();
        const hadFocusedMark = shadowFocusTarget(this.host)?.hasAttribute('data-mark-index') ?? false;
        if (this.reset() && hadFocusedMark) this.controls.refocus();
      }
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || !this.model.zoomSupported || isEditableKeyEventTarget(event)) return;
    if (event.key !== '-' && event.key !== '+' && event.key !== '=') return;
    event.preventDefault();
    const focused = Number(shadowFocusTarget(this.host)?.getAttribute('data-index') ?? Number.NaN);
    this.#step(event.key === '-' ? -1 : 1, event.key !== '-' && Number.isInteger(focused) ? focused : undefined);
  };

  /** Shift+arrows extend a selection from the focused category; Enter applies it. */
  extendSelection(event: KeyboardEvent, index: number): boolean {
    if (!this.host.zoomable || !this.model.zoomSupported || event.altKey || event.ctrlKey || event.metaKey) return false;
    if (!event.shiftKey) {
      if (event.key === 'Enter' && this.selection) {
        event.preventDefault();
        if (this.#applySelection()) this.controls.refocus();
        return true;
      }
      if (this.selection && event.key !== 'Escape') this.selection = null;
      return false;
    }
    const rows = this.model.recordSample().rowIndexes;
    if (!rows.length) return false;
    const pending = this.selection ?? { anchor: index, focus: index };
    const position = Math.max(0, rows.indexOf(pending.focus));
    // policy-allow(rtl-arrow-keys): category plots keep physical left-to-right order unless
    // reverseCategories opts into right-to-left category progression.
    const forwardKey = this.model.categoriesReversed ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = this.model.categoriesReversed ? 'ArrowRight' : 'ArrowLeft';
    let next: number;
    if (event.key === forwardKey) next = rows[Math.min(rows.length - 1, position + 1)]!;
    else if (event.key === backwardKey) next = rows[Math.max(0, position - 1)]!;
    else if (event.key === 'Home') next = rows[0]!;
    else if (event.key === 'End') next = rows[rows.length - 1]!;
    else return false;
    event.preventDefault();
    this.#setSelection(pending.anchor, next);
    const start = Math.min(pending.anchor, next);
    const end = Math.max(pending.anchor, next);
    this.controls.announce(this.model.view.localize('liteChartZoomSelection', undefined,
      { start: this.label(start), end: this.label(end) }));
    return true;
  }

  /** At the first or last rendered mark, ArrowLeft/ArrowRight pan the zoomed window one category and
   *  Home/End pan it to the start or end of the data; the revealed category takes focus. */
  pan(event: KeyboardEvent, mark: InteractiveMark | undefined): boolean {
    if (!this.host.zoomable || !mark || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return false;
    const shown = this.model.zoomWindow();
    if (!shown) return false;
    const count = this.model.recordCount();
    const width = shown.end - shown.start;
    const forwardKey = this.model.categoriesReversed ? 'ArrowLeft' : 'ArrowRight';
    const forward = event.key === forwardKey || event.key === 'End';
    const wanted = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 - width : shown.start + (forward ? 1 : -1);
    const start = Math.min(count - 1 - width, Math.max(0, wanted));
    if (start === shown.start) return false;
    event.preventDefault();
    if (this.#proposeWindow(start, start + width, true)) {
      this.focusTarget = { datasetIndex: mark.datasetIndex, index: forward ? start + width : start };
    }
    return true;
  }

  #overviewKeyDown(event: KeyboardEvent, control: OverviewControl): void {
    if (shouldIgnoreNavigationKey(event)) return;
    const count = this.model.recordCount();
    if (count < 2) return;
    const shown = this.model.zoomWindow() ?? { start: 0, end: count - 1 };
    const width = shown.end - shown.start;
    const page = Math.max(1, Math.round(count / 10));
    // The strip paints left-to-right like the category plot above it, so the arrows stay visual.
    const steps: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: page, PageDown: -page };
    const step = steps[event.key];
    let { start, end } = shown;
    if (control === 'start') {
      const maxStart = Math.max(shown.start, end - 1);
      start = event.key === 'Home' ? 0 : event.key === 'End' ? maxStart : step === undefined ? Number.NaN : start + step;
      start = Math.max(0, Math.min(maxStart, start));
    } else if (control === 'end') {
      const minEnd = Math.min(shown.end, start + 1);
      end = event.key === 'Home' ? minEnd : event.key === 'End' ? count - 1 : step === undefined ? Number.NaN : end + step;
      end = Math.min(count - 1, Math.max(minEnd, end));
    } else {
      const maxStart = Math.max(0, count - 1 - width);
      start = event.key === 'Home' ? 0 : event.key === 'End' ? maxStart : step === undefined ? Number.NaN : start + step;
      start = Math.max(0, Math.min(maxStart, start));
      end = start + width;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end)) return;
    event.preventDefault();
    this.#proposeWindow(start, end, false);
  }

  readonly #onOverviewPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || !event.isPrimary) return;
    const strip = event.currentTarget as HTMLElement;
    const rect = strip.getBoundingClientRect();
    const count = this.model.recordCount();
    if (!rect.width || count < 2) return;
    const part = (event.target as Element | null)?.closest?.('[part]')?.getAttribute('part') ?? '';
    let control: OverviewControl = part.includes('overview-handle-start') ? 'start'
      : part.includes('overview-handle-end') ? 'end' : 'window';
    let shown = this.model.zoomWindow() ?? { start: 0, end: count - 1 };
    if (!part.includes('overview-window') && control === 'window') {
      // A press on the track outside the window centres the window there, then drags it.
      const width = shown.end - shown.start;
      const index = Math.floor((event.clientX - rect.left) / rect.width * count);
      const start = Math.min(count - 1 - width, Math.max(0, index - Math.floor(width / 2)));
      this.#proposeWindow(start, start + width, false);
      shown = this.model.zoomWindow() ?? { start: 0, end: count - 1 };
      control = 'window';
    }
    event.preventDefault();
    try { strip.setPointerCapture(event.pointerId); } catch { /* the pointer already ended */ }
    this.overviewDrag = { pointerId: event.pointerId, control, clientX: event.clientX, start: shown.start, end: shown.end, rect };
  };

  readonly #onOverviewPointerMove = (event: PointerEvent): void => {
    const drag = this.overviewDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    const count = this.model.recordCount();
    if (count < 2 || !drag.rect.width) return;
    // Measure from the press so separated handles do not jump.
    const shift = Math.round((event.clientX - drag.clientX) / drag.rect.width * count);
    const dragEnd = Math.max(0, Math.min(count - 1, drag.end));
    const dragStart = Math.max(0, Math.min(dragEnd, drag.start));
    if (drag.control === 'start') {
      const maxStart = Math.max(dragStart, dragEnd - 1);
      this.#proposeWindow(Math.max(0, Math.min(maxStart, dragStart + shift)), dragEnd, false);
    } else if (drag.control === 'end') {
      const minEnd = Math.min(dragEnd, dragStart + 1);
      this.#proposeWindow(dragStart, Math.min(count - 1, Math.max(minEnd, dragEnd + shift)), false);
    } else {
      const width = Math.min(count - 1, Math.max(0, dragEnd - dragStart));
      const start = Math.max(0, Math.min(count - 1 - width, dragStart + shift));
      this.#proposeWindow(start, start + width, false);
    }
  };

  readonly #onOverviewPointerEnd = (event: PointerEvent): void => {
    if (this.overviewDrag?.pointerId === event.pointerId) this.overviewDrag = undefined;
  };

  private overviewPathsMemo?: {
    datasets: readonly unknown[];
    seriesIndexes: readonly number[];
    count: number;
    paths: readonly string[];
  };
  /** Consumes a post-drag suppressed click even for non-cancelable synthetic clicks. */
  consumeSuppressedClick(event: MouseEvent): boolean {
    if (!this.#suppressClick) return false;
    this.clearClickGuard();
    event.stopPropagation();
    event.preventDefault();
    return true;
  }

  readonly clickCapture = {
    handleEvent: (event: MouseEvent) => {
      this.consumeSuppressedClick(event);
    },
    capture: true,
  };

  /** The overview strip: a whole-range sparkline, the shown window and its three sliders. */
  renderOverview(count: number, plotX: number, plotW: number): TemplateResult | typeof nothing {
    const { model } = this;
    if (!this.host.withOverview || !model.zoomSupported) return nothing;
    const shown = model.zoomWindow() ?? { start: 0, end: count - 1 };
    const width = shown.end - shown.start;
    const percent = (value: number) => `${(value / count) * 100}%`;
    // Offset handles visually while retaining exact slider and keyboard values.
    const middle = percent((shown.start + shown.end + 1) / 2);
    const startLeft = `clamp(0%, min(${percent(shown.start)}, ${middle} - var(--lr-icon-button-size) * 0.75), 100% - var(--lr-icon-button-size) * 1.5)`;
    const endLeft = `clamp(var(--lr-icon-button-size) * 1.5, max(${percent(shown.end + 1)}, ${middle} + var(--lr-icon-button-size) * 0.75), 100%)`;
    const sample = model.recordSample();
    const displayDatasets = model.datasets;
    const seriesIndexes = sample.seriesIndexes;
    let paths: readonly string[];
    const memo = this.overviewPathsMemo;
    if (
      memo &&
      memo.datasets === displayDatasets &&
      memo.count === count &&
      memo.seriesIndexes.length === seriesIndexes.length &&
      memo.seriesIndexes.every((index, i) => index === seriesIndexes[i])
    ) {
      paths = memo.paths;
    } else {
      const bucket = Math.max(1, Math.ceil(count / OVERVIEW_BUCKETS));
      const series = seriesIndexes.map(index => displayDatasets[index]!.data);
      let lo = Number.POSITIVE_INFINITY;
      let hi = Number.NEGATIVE_INFINITY;
      for (const data of series) {
        for (const value of data) {
          if (typeof value === 'number' && Number.isFinite(value)) { lo = Math.min(lo, value); hi = Math.max(hi, value); }
        }
      }
      // A 10% inset keeps the extremes' strokes inside the strip.
      const y = (value: number) => hi > lo ? Number((90 - domainFraction(value, lo, hi) * 80).toFixed(2)) : 50;
      paths = Number.isFinite(lo) ? series.map(data => {
        let d = '';
        let pen = false;
        for (let first = 0; first < count; first += bucket) {
          let min: number | undefined;
          let max: number | undefined;
          for (let i = first; i < Math.min(count, first + bucket); i++) {
            const value = data[i];
            if (typeof value !== 'number' || !Number.isFinite(value)) continue;
            min = min === undefined ? value : Math.min(min, value);
            max = max === undefined ? value : Math.max(max, value);
          }
          if (min === undefined || max === undefined) { pen = false; continue; }
          const x = first + Math.min(bucket, count - first) / 2;
          d += `${pen ? 'L' : 'M'}${x} ${y(min)}`;
          if (max !== min) d += `L${x} ${y(max)}`;
          pen = true;
        }
        return d;
      }).filter(Boolean) : [];
      this.overviewPathsMemo = { datasets: displayDatasets, seriesIndexes, count, paths };
    }
    return html`<div
      part="overview"
      ?data-forced-colors=${model.forcedColors()}
      style=${styleMap({ 'margin-left': `${plotX}px`, 'inline-size': `${Math.max(0, plotW)}px` })}
      @pointerdown=${this.#onOverviewPointerDown}
      @pointermove=${this.#onOverviewPointerMove}
      @pointerup=${this.#onOverviewPointerEnd}
      @pointercancel=${this.#onOverviewPointerEnd}
    >
      <svg part="overview-track" aria-hidden="true" viewBox="0 0 ${count} 100" preserveAspectRatio="none">
        ${guard([paths], () => paths.map(d => svg`<path part="overview-line" d=${d}></path>`))}
      </svg>
      <div
        part="overview-handle overview-handle-start"
        role="slider"
        tabindex="0"
        aria-label=${model.view.localize('liteChartOverviewStart')}
        aria-valuemin="0"
        aria-valuemax=${Math.max(shown.start, shown.end - 1)}
        aria-valuenow=${shown.start}
        aria-valuetext=${this.label(shown.start)}
        style=${styleMap({ left: startLeft })}
        @keydown=${(event: KeyboardEvent) => this.#overviewKeyDown(event, 'start')}
      ></div>
      <!-- hit-area-exempt: the window's painted width is the data window it represents; the two
        handles beside it keep the --lr-icon-button-size floor and drive the same range. -->
      <div
        part="overview-window"
        role="slider"
        tabindex="0"
        aria-label=${model.view.localize('liteChartOverviewWindow')}
        aria-valuemin="0"
        aria-valuemax=${Math.max(0, count - 1 - width)}
        aria-valuenow=${shown.start}
        aria-valuetext=${this.rangeText(shown.start, shown.end)}
        style=${styleMap({ left: percent(shown.start), width: percent(width + 1) })}
        @keydown=${(event: KeyboardEvent) => this.#overviewKeyDown(event, 'window')}
      ></div>
      <div
        part="overview-handle overview-handle-end"
        role="slider"
        tabindex="0"
        aria-label=${model.view.localize('liteChartOverviewEnd')}
        aria-valuemin=${Math.min(shown.end, shown.start + 1)}
        aria-valuemax=${count - 1}
        aria-valuenow=${shown.end}
        aria-valuetext=${this.label(shown.end)}
        style=${styleMap({ left: endLeft })}
        @keydown=${(event: KeyboardEvent) => this.#overviewKeyDown(event, 'end')}
      ></div>
    </div>`;
  }
}
