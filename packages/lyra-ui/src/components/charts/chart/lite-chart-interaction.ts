import type { LyraEmitArgs } from '../../../internal/lyra-element.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { isRepeatedActivationKey } from '../../../internal/key-guards.js';
import {
  emitPreparedSourceSelection,
  legendVisibilityDetail,
  proposeLegendToggle,
} from './chart-legend-visibility.js';
import type { LiteChartHost, LyraLiteChartEventMap } from './lite-chart-host.js';
import type { InteractiveMark, LiteChartModel } from './lite-chart-model.js';
import type { LiteChartPlot } from './lite-chart-plot.js';
import type { LiteChartTable } from './lite-chart-table.js';
import type { LiteChartZoom } from './lite-chart-zoom.js';

export interface LiteChartInteractionHooks {
  readonly svgEl: () => SVGSVGElement | undefined;
  readonly zoom: () => LiteChartZoom | undefined;
  readonly updateComplete: () => Promise<boolean>;
  readonly effectiveDirection: () => 'ltr' | 'rtl';
  readonly showTimeReading: (time?: number) => void;
  readonly announceLive: (text: string) => void;
  readonly emit: <K extends keyof LyraLiteChartEventMap>(
    name: K,
    ...args: LyraEmitArgs<LyraLiteChartEventMap, K>
  ) => CustomEvent<unknown>;
}

/**
 * Coordinates SVG mark roving focus, focus-ring presentation, keyboard navigation, point/category
 * activation, legend visibility toggles, and post-update focus restoration for `<lr-lite-chart>`.
 */
export class LiteChartInteraction {
  #activeMarkIndex = 0;
  #focusedHitGroup?: Element;
  refocusMarkAfterUpdate = false;
  refocusChartAfterUpdate = false;
  activationGeneration = 0;
  /** Counts data changes; `shownData` is the count that the plot shows. */
  dataGeneration = 0;
  shownData = 0;

  constructor(
    private readonly host: LiteChartHost,
    private readonly model: LiteChartModel,
    private readonly plot: LiteChartPlot,
    private readonly table: LiteChartTable,
    private readonly hooks: LiteChartInteractionHooks,
  ) {}

  get activeMarkIndex(): number {
    return this.#activeMarkIndex;
  }

  set activeMarkIndex(index: number) {
    if (index === this.#activeMarkIndex) return;
    this.host.renderRoot
      ?.querySelector(`[data-mark-index="${this.#activeMarkIndex}"]`)
      ?.setAttribute('tabindex', '-1');
    this.#activeMarkIndex = index;
    this.host.renderRoot
      ?.querySelector(`[data-mark-index="${index}"]`)
      ?.setAttribute('tabindex', '0');
  }

  clearMarkFocusRing(): void {
    if (!this.#focusedHitGroup) return;
    this.#focusedHitGroup.removeAttribute('data-focus-visible');
    this.#focusedHitGroup = undefined;
  }

  syncMarkFocusRing(target: EventTarget | null): void {
    const el =
      target && typeof (target as Node).nodeType === 'number' && (target as Node).nodeType === 1
        ? (target as Element)
        : null;
    const part = el?.getAttribute('part');
    const parent = el?.parentNode;
    const group =
      (part === 'bar' || part === 'point') &&
      el!.matches(':focus-visible') &&
      parent &&
      parent.nodeType === 1 &&
      (parent as Element).classList.contains('mark-hit-group')
        ? (parent as Element)
        : null;
    if (this.#focusedHitGroup && this.#focusedHitGroup !== group) {
      this.#focusedHitGroup.removeAttribute('data-focus-visible');
    }
    this.#focusedHitGroup = group ?? undefined;
    if (group && !group.hasAttribute('data-focus-visible')) {
      group.setAttribute('data-focus-visible', '');
    }
  }

  reconcileFocusWillUpdate(): void {
    const active = shadowFocusTarget(this.host) ?? null;
    const hadFocusedMark = active?.hasAttribute('data-mark-index') ?? false;
    const priorPosition = Number(active?.getAttribute('data-mark-index') ?? this.activeMarkIndex);
    const datasetAttribute = active?.getAttribute('data-dataset-index');
    const indexAttribute = active?.getAttribute('data-index');
    const datasetIndex = datasetAttribute == null ? -1 : Number(datasetAttribute);
    const index = Number(indexAttribute);
    const marks = this.model.navigationMarks();
    const sameIdentity =
      hadFocusedMark && indexAttribute !== null && indexAttribute !== undefined
        ? marks.findIndex(
            (mark) =>
              mark.index === index &&
              (this.model.categoryInteraction ||
                datasetAttribute == null ||
                mark.datasetIndex === datasetIndex),
          )
        : -1;
    this.activeMarkIndex = marks.length
      ? sameIdentity >= 0
        ? sameIdentity
        : Math.min(Math.max(priorPosition, 0), marks.length - 1)
      : 0;
    this.refocusMarkAfterUpdate = hadFocusedMark && marks.length > 0;
    this.refocusChartAfterUpdate = hadFocusedMark && marks.length === 0;
  }

  applyPostUpdateFocus(): void {
    if (this.refocusMarkAfterUpdate) {
      this.refocusMarkAfterUpdate = false;
      this.host.renderRoot
        .querySelector<SVGGraphicsElement>(`[data-mark-index="${this.plot.normalizedMarkIndex()}"]`)
        ?.focus();
    }
    if (this.refocusChartAfterUpdate) {
      this.refocusChartAfterUpdate = false;
      this.hooks.svgEl()?.focus();
    }
    const zoom = this.hooks.zoom();
    const panTarget = zoom?.focusTarget;
    if (panTarget && zoom) {
      zoom.focusTarget = undefined;
      const marks = this.model.navigationMarks();
      let position = -1;
      marks.forEach((mark, i) => {
        if (this.model.categoryInteraction || mark.datasetIndex === panTarget.datasetIndex) {
          const best = marks[position];
          if (!best || Math.abs(mark.index - panTarget.index) < Math.abs(best.index - panTarget.index)) {
            position = i;
          }
        }
      });
      if (position >= 0) this.focusMark(position);
    }
    if (zoom?.refocusAfterReset) {
      zoom.refocusAfterReset = false;
      const mark = this.host.renderRoot.querySelector<SVGGraphicsElement>(
        `[data-mark-index="${this.plot.normalizedMarkIndex()}"]`,
      );
      if (mark) mark.focus();
      else this.hooks.svgEl()?.focus();
    }
  }

  toggleDatasets(indexes: readonly number[]): void {
    if (!indexes.length) return;
    if (indexes.length === 1) {
      this.toggleDataset(indexes[0]!);
      return;
    }
    const generation = this.activationGeneration;
    const currentHidden = new Set(this.model.seriesVisibility().hidden);
    const anyVisible = indexes.some((index) => !currentHidden.has(index));
    const visible = !anyVisible;
    const next = new Set(currentHidden);
    for (const index of indexes) {
      if (visible) next.delete(index);
      else next.add(index);
    }
    const nextHidden = Object.freeze([...next].sort((a, b) => a - b));
    const detail = legendVisibilityDetail(indexes[0]!, visible, nextHidden);
    const proposal = this.hooks.emit('lr-legend-visibility-change-request', detail, {
      cancelable: true,
    });
    if (
      proposal.defaultPrevented ||
      !this.host.isConnected ||
      generation !== this.activationGeneration
    ) {
      return;
    }
    (this.host as { hiddenDatasets?: readonly number[] }).hiddenDatasets = nextHidden;
    this.hooks.emit('lr-legend-visibility-change', detail);
  }

  private toggleDataset(datasetIndex: number): void {
    const generation = this.activationGeneration;
    const toggle = proposeLegendToggle(
      datasetIndex,
      [...this.model.seriesVisibility().hidden],
      (detail) =>
        this.hooks.emit('lr-legend-visibility-change-request', detail, { cancelable: true }),
      () => !this.host.isConnected || generation !== this.activationGeneration,
    );
    if (!toggle) return;
    (this.host as { hiddenDatasets?: readonly number[] }).hiddenDatasets = toggle.nextHidden;
    this.hooks.emit(
      'lr-legend-visibility-change',
      legendVisibilityDetail(datasetIndex, toggle.visible, toggle.nextHidden),
    );
  }

  onMarkFocus(index: number): void {
    const marks = this.model.navigationMarks();
    if (!marks[index]) return;
    this.activeMarkIndex = index;
    this.plot.publishSyncMark(marks[index]!);
    if (this.plot.comparisonBounds) {
      this.hooks.showTimeReading(
        this.model.prepared?.series[marks[index]!.datasetIndex]?.samples[marks[index]!.index]?.x,
      );
    }
    const mark = marks[index]!;
    const announcement =
      this.model.categoryInteraction && mark.value !== null
        ? this.host.renderRoot
            .querySelector(`[data-mark-index="${index}"]`)
            ?.getAttribute('aria-label')
        : this.plot.withBandContext(this.table.markAnnouncement(index, marks), mark.index);
    if (announcement) this.hooks.announceLive(announcement);
  }

  focusMark(index: number): void {
    const marks = this.model.navigationMarks();
    if (!marks[index]) return;
    this.activeMarkIndex = index;
    const mayFocus = captureFocusContinuity(this.host);
    void this.hooks.updateComplete().then(() => {
      if (this.activeMarkIndex !== index || !mayFocus()) return;
      const mark = this.host.renderRoot.querySelector<SVGGraphicsElement>(
        `[data-mark-index="${index}"]`,
      );
      if (!mark) return;
      if (shadowFocusTarget(this.host) === mark) this.onMarkFocus(index);
      else mark.focus();
    });
  }

  emitCategory({ index, label }: InteractiveMark): void {
    if (this.host.isConnected) this.hooks.emit('lr-category-activate', { index, label });
  }

  emitPoint(datasetIndex: number, index: number): void {
    if (!this.host.isConnected) return;
    const generation = this.activationGeneration;
    const model = this.model.prepared;
    if (
      model &&
      !emitPreparedSourceSelection(
        (name, detail) => this.hooks.emit(name, detail as never),
        model,
        datasetIndex,
        index,
      )
    ) {
      return;
    }
    if (!this.host.isConnected || generation !== this.activationGeneration) return;
    const label = this.model.datumLabel(datasetIndex, index);
    const value =
      this.model.type === 'scatter'
        ? (this.model.scatterPointAt(datasetIndex, index)?.y ?? null)
        : (this.model.seriesValueAt(datasetIndex, index) ?? null);
    this.hooks.emit('lr-datum-activate', {
      kind: this.model.polar ? 'slice' : this.model.type === 'bar' ? 'bar' : 'point',
      datasetIndex,
      index,
      label,
      value,
    });
  }

  onPointKeyDown(
    e: KeyboardEvent,
    datasetIndex: number,
    index: number,
    markIndex: number,
    category?: InteractiveMark,
  ): void {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    const zoom = this.hooks.zoom();
    if (zoom?.extendSelection(e, category?.index ?? index)) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      this.onMarkFocus(markIndex);
      if (category) this.emitCategory(category);
      else if (datasetIndex >= 0) this.emitPoint(datasetIndex, index);
      return;
    }
    const marks = this.model.navigationMarks();
    if (!marks.length) return;
    const mirrored =
      (this.hooks.effectiveDirection() === 'rtl' &&
        (this.model.polar || this.model.prepared?.kind === 'series')) ||
      (!this.model.polar &&
        this.model.prepared?.kind !== 'series' &&
        this.model.categoriesReversed);
    const forwardKey = mirrored ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = mirrored ? 'ArrowRight' : 'ArrowLeft';
    let next = markIndex;
    if (e.key === forwardKey || e.key === 'ArrowDown') next = Math.min(marks.length - 1, markIndex + 1);
    else if (e.key === backwardKey || e.key === 'ArrowUp') next = Math.max(0, markIndex - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = marks.length - 1;
    else return;
    if (
      next === markIndex &&
      e.key !== 'ArrowUp' &&
      e.key !== 'ArrowDown' &&
      zoom?.pan(e, marks[markIndex])
    ) {
      return;
    }
    e.preventDefault();
    this.focusMark(next);
  }
}
