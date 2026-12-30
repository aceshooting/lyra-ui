import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { nextId } from '../../../internal/a11y.js';
import { normalizeLabel, resolveAccessibleName } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { SettledAnnouncements } from '../../../internal/settled-announcement.js';
import { bdi, isolateText } from '../../../internal/bidi.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { collectionSupport, observeOwnedCollectionWrites } from '../../../internal/collection-snapshot.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { getListFormat } from '../../../internal/intl-cache.js';
import { formatAdaptiveShare } from '../../../internal/locale-number.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { AllocationObserverController, watchDevicePixelRatio, watchFontLoads } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import {
  FLAME_ROW_PITCH,
  buildFlameTree,
  buildFlameZoomView,
  buildSummaryTableRows,
  flameGraphModeConverter,
  hitTestFlameFrame,
  navigateFlameTree,
  toFrameDetail,
  type FlameFrame,
  type FlameParseResult,
  type FlameSummaryRow,
  type FlameTree,
  type FlameZoomView,
  type LyraFlameFrameDetail,
  type LyraFlameGraphEventMap,
  type LyraFlameGraphMode,
  type LyraFlameNode,
} from './flame-graph-model.js';
import {
  paintFlameGraph,
  resolveFlamePalette,
  type FlameScene,
  type LyraFlamePaintStats,
  type ResolvedFlamePalette,
} from './flame-graph-painter.js';
import { styles } from './flame-graph.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartTableName, LYRA_DEFAULT_chartTableValue, LYRA_DEFAULT_flameGraphBreadcrumb, LYRA_DEFAULT_flameGraphColumnDepth, LYRA_DEFAULT_flameGraphColumnDiff, LYRA_DEFAULT_flameGraphColumnSelf, LYRA_DEFAULT_flameGraphColumnShare, LYRA_DEFAULT_flameGraphFrameAnnouncement, LYRA_DEFAULT_flameGraphFrameDiffAnnouncement, LYRA_DEFAULT_flameGraphHideTable, LYRA_DEFAULT_flameGraphKeyboardHelp, LYRA_DEFAULT_flameGraphLabel, LYRA_DEFAULT_flameGraphMatchedSummary, LYRA_DEFAULT_flameGraphShowTable, LYRA_DEFAULT_flameGraphTableLimit, LYRA_DEFAULT_flameGraphZoomResetAnnouncement, LYRA_DEFAULT_flameGraphZoomedAnnouncement } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_accessibleLabelSeparator, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_resetZoom, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraFlameFrameDetail,
  LyraFlameGraphEventMap,
  LyraFlameGraphMode,
  LyraFlameHoverDetail,
  LyraFlameNode,
  LyraFlameZoomDetail,
} from './flame-graph-model.js';
export type { LyraFlamePaintStats } from './flame-graph-painter.js';

const unitAttributeConverter = {
  fromAttribute: (value: string | null): string => value ?? 'ms',
};

const METRIC_VALUE_TOKEN = '\uE000';

/**
 * `<lr-flame-graph>` — a peer-free Canvas 2D and accessible overlay flame graph for CPU/latency
 * profiling and recursive AI agent token, cost, or latency breakdowns.
 *
 * Supports bottom-up `'flame'` and top-down `'icicle'` modes, `'differential'` regression coloring
 * against `baselineValue`, case-insensitive `query` highlighting with non-overlapping matched
 * percentage readout, click/Enter zoom-in with breadcrumb trail and Reset zoom control, subtree
 * pixel-width culling (`< 0.75px`) for 10,000+ frames at 60fps, O(log N) binary-search hit testing
 * per depth row, full RTL-aware keyboard tree navigation, `AnnouncementSinkController` live
 * announcements, forced-colors textures and system colors, and an interactive accessible summary
 * table (`withDataTable`).
 *
 * @customElement lr-flame-graph
 * @summary Interactive peer-free Canvas 2D flame and icicle graph with zoom, search, differential coloring, and accessible summary table.
 * @event lr-frame-select - Fired when a frame is clicked, activated via Enter/Space, or selected from the summary table. Detail is a frozen `LyraFlameFrameDetail`.
 * @event lr-frame-zoom - Fired when zoom focus changes via click, breadcrumb, keyboard Enter/Escape, table row, or Reset zoom. Detail is a frozen `LyraFlameZoomDetail`.
 * @event lr-frame-hover - Fired when pointer hover moves to a different frame or leaves the canvas. Detail is a frozen `LyraFlameHoverDetail`.
 * @slot empty - Custom empty-state content shown when `data` is unset or has no positive frames.
 * @csspart base - The outer flame-graph container.
 * @csspart toolbar - Top bar containing the zoom breadcrumb trail and controls.
 * @csspart breadcrumb - Navigation landmark for the active zoom path.
 * @csspart breadcrumb-item - Clickable ancestor button in the zoom breadcrumb trail.
 * @csspart breadcrumb-item-current - Applied alongside `breadcrumb-item` on the active zoom root button.
 * @csspart controls - Container for the search match readout, Reset zoom button, and table toggle.
 * @csspart match-summary - Readout showing the non-overlapping matched percentage and frame count when `query` is active.
 * @csspart reset-button - Button that resets zoom back to the root frame.
 * @csspart table-toggle - Disclosure button toggling the accessible summary table.
 * @csspart limit - Notice shown when an input frame or depth limit was reached.
 * @csspart notice - Notice shown when malformed input nodes were omitted.
 * @csspart stage - Relative container holding the canvas and floating hover tooltip.
 * @csspart canvas - Focusable DPR-aware 2D canvas drawing the flame graph frames.
 * @csspart tooltip - Floating hover summary positioned over the canvas stage.
 * @csspart details - Status strip displaying the hovered or focused frame's metrics.
 * @csspart table-wrap - Scrollable wrapper around the accessible summary table.
 * @csspart table - Accessible summary table of top visible frames.
 * @csspart table-row-button - Interactive frame button in the summary table that selects and zooms into that frame.
 * @csspart table-limit - Caption shown when the summary table caps rows for large datasets.
 * @csspart empty - Empty-state surface shown when no drawable frames exist.
 * @cssprop [--lr-flame-graph-bg=var(--lr-color-surface)] - Canvas and container background color.
 * @cssprop [--lr-flame-graph-padding=var(--lr-space-s)] - Inner padding of the `base` container.
 * @cssprop [--lr-flame-graph-frame-border=var(--lr-color-surface)] - Separator stroke between adjacent frames.
 * @cssprop [--lr-flame-graph-focus-ring-color=var(--lr-focus-ring-color)] - Focus ring color drawn on the keyboard-active frame and canvas focus state.
 * @cssprop [--lr-flame-graph-hover-ring-color=var(--lr-color-text)] - Hover outline color drawn on the pointer-hovered frame.
 * @cssprop [--lr-flame-graph-match-color=var(--lr-color-warning)] - Highlight fill color for frames matching `query`.
 * @cssprop [--lr-flame-graph-regression-color=var(--lr-color-danger)] - Differential fill target for regressed frames (`value > baselineValue`).
 * @cssprop [--lr-flame-graph-improvement-color=var(--lr-color-chart-diverging-3)] - Differential fill target for improved frames (`value < baselineValue`).
 * @cssprop [--lr-flame-graph-neutral-color=var(--lr-color-chart-diverging-2)] - Differential fill for unchanged frames or frames without `baselineValue`.
 * @cssprop [--lr-flame-graph-tooltip-bg=var(--lr-color-surface-overlay)] - Floating tooltip background color.
 * @cssprop [--lr-flame-graph-tooltip-color=var(--lr-color-text)] - Floating tooltip text color.
 * @status experimental
 * @since 38.3.0
 */
export class LyraFlameGraph extends LyraElement<LyraFlameGraphEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    accessibleLabelSeparator: LYRA_DEFAULT_accessibleLabelSeparator,
    chartData: LYRA_DEFAULT_chartData,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    chartTableName: LYRA_DEFAULT_chartTableName,
    chartTableValue: LYRA_DEFAULT_chartTableValue,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    flameGraphBreadcrumb: LYRA_DEFAULT_flameGraphBreadcrumb,
    flameGraphColumnDepth: LYRA_DEFAULT_flameGraphColumnDepth,
    flameGraphColumnDiff: LYRA_DEFAULT_flameGraphColumnDiff,
    flameGraphColumnSelf: LYRA_DEFAULT_flameGraphColumnSelf,
    flameGraphColumnShare: LYRA_DEFAULT_flameGraphColumnShare,
    flameGraphFrameAnnouncement: LYRA_DEFAULT_flameGraphFrameAnnouncement,
    flameGraphFrameDiffAnnouncement: LYRA_DEFAULT_flameGraphFrameDiffAnnouncement,
    flameGraphHideTable: LYRA_DEFAULT_flameGraphHideTable,
    flameGraphKeyboardHelp: LYRA_DEFAULT_flameGraphKeyboardHelp,
    flameGraphLabel: LYRA_DEFAULT_flameGraphLabel,
    flameGraphMatchedSummary: LYRA_DEFAULT_flameGraphMatchedSummary,
    flameGraphShowTable: LYRA_DEFAULT_flameGraphShowTable,
    flameGraphTableLimit: LYRA_DEFAULT_flameGraphTableLimit,
    flameGraphZoomResetAnnouncement: LYRA_DEFAULT_flameGraphZoomResetAnnouncement,
    flameGraphZoomedAnnouncement: LYRA_DEFAULT_flameGraphZoomedAnnouncement,
    noData: LYRA_DEFAULT_noData,
    noMatches: LYRA_DEFAULT_noMatches,
    resetZoom: LYRA_DEFAULT_resetZoom,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['data']);

  protected static override readonly identityCollectionObjectProperties = Object.freeze(['data']);

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-frame-select',
    'lr-frame-zoom',
    'lr-frame-hover',
  ]);

  static override styles = [LyraElement.styles, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    showTable: 'withDataTable',
    search: 'query',
  };

  /** Hierarchical root frame node. Reassign `data` to update the graph. */
  @property({ attribute: false }) data?: LyraFlameNode;

  /** Display orientation: `'flame'` (root at bottom) or `'icicle'` (root at top). */
  @property({ reflect: true, converter: flameGraphModeConverter })
  mode: LyraFlameGraphMode = 'flame';

  /** Unit label appended to frame values (for example `'ms'`, `'tokens'`, or `'samples'`). */
  @property({ converter: unitAttributeConverter }) unit = 'ms';

  /** Case-insensitive search query highlighting matching frames and displaying their matched percentage. */
  @property({ converter: declaredDefaultConverter('') }) query = '';

  /** Former name of `query`. @deprecated Use `query`. */
  @property({ converter: declaredDefaultConverter('') }) search = '';

  /** Colors frames by regression or improvement relative to each frame's `baselineValue`. */
  @property({ type: Boolean, reflect: true }) differential = false;

  /** Identifier of the zoomed root frame. Unset displays the full root tree. */
  @property({ attribute: 'focused-id', converter: optionalStringConverter }) focusedId?: string;

  /** Displays the accessible summary table of top visible frames. */
  @property({ type: Boolean, attribute: 'with-data-table', reflect: true }) withDataTable = false;

  /** Shows the data table. @deprecated Use `with-data-table` (`withDataTable`). */
  @property({ type: Boolean, attribute: 'show-table' }) showTable = false;

  /** Accessible name for the flame graph. A host `aria-label` takes precedence. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  @query('[part="canvas"]') private canvasEl?: HTMLCanvasElement;
  @query('[part="stage"]') private stageEl?: HTMLElement;
  @query('[part="tooltip"]') private tooltipEl?: HTMLElement;

  @state() private activeIndex: number | null = null;
  @state() private hoverIndex: number | null = null;

  private canvasFocused = false;
  private lastPointerCoords?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  private pendingHoverLeave = false;
  private readonly zoomWrites = new VetoWriteGuard();

  private readonly announcer = new AnnouncementSinkController(this);
  private readonly settled = new SettledAnnouncements((message) => this.announcer.announcePolite(message));
  private readonly paintFrame = new OwnedFrame(this);
  private stopDprWatch?: () => void;
  private stopFontWatch?: () => void;
  private stageWidth = 0;
  private readonly helpId = nextId('flame-graph-help');
  private readonly tableId = nextId('flame-graph-table');

  private parsedDataRef: unknown = Symbol('uninitialized');
  private parsedResult: FlameParseResult = Object.freeze({ tree: null, truncated: false, invalid: false });
  private zoomView: FlameZoomView | null = null;
  private zoomViewMemo?: {
    readonly tree: FlameTree;
    readonly focusedId: string | undefined;
    readonly search: string;
    readonly view: FlameZoomView;
  };
  private summaryRowsMemo?: {
    readonly tree: FlameTree;
    readonly view: FlameZoomView;
    readonly result: { readonly rows: readonly FlameSummaryRow[]; readonly totalVisible: number };
  };
  private cachedPalette?: ResolvedFlamePalette;
  private paletteVersion = 0;
  private lastPaintSignature?: {
    readonly canvas: HTMLCanvasElement;
    readonly tree: FlameTree;
    readonly view: FlameZoomView;
    readonly mode: LyraFlameGraphMode;
    readonly differential: boolean;
    readonly rtl: boolean;
    readonly cssWidth: number;
    readonly activeIndex: number | null;
    readonly hoverIndex: number | null;
    readonly canvasFocused: boolean;
    readonly paletteVersion: number;
    readonly scene: FlameScene;
  };
  private lastStats: LyraFlamePaintStats | null = null;

  private readonly requestRedraw = (): void => {
    this.scheduleDraw();
  };

  private readonly onThemeChange = (): void => {
    this.cachedPalette = undefined;
    this.paletteVersion += 1;
    this.scheduleDraw();
  };

  constructor() {
    super();
    observeOwnedCollectionWrites(this, 'data', () => markVetoGuardWrite(this.zoomWrites));
    new ThemeWatcher(this, this.onThemeChange);
    new AllocationObserverController(this, {
      onInlineSize: (px) => {
        const nextWidth = Math.floor(px);
        if (nextWidth > 0 && nextWidth !== this.stageWidth) {
          this.stageWidth = nextWidth;
          this.scheduleDraw();
        }
      },
      extra: () => this.stageEl ?? null,
    });
    repairControlFocusOnUpdate(
      this,
      (control) => {
        const part = control.getAttribute('part') ?? '';
        const fallbacks = [
          this.canvasEl,
          this.renderRoot.querySelector<HTMLElement>('[part~="breadcrumb-item-current"]'),
          this.renderRoot.querySelector<HTMLElement>('[part="table-toggle"]'),
        ];
        if (part === 'table-row-button') {
          return [this.renderRoot.querySelector<HTMLElement>('[part="table-row-button"]'), ...fallbacks];
        }
        return fallbacks;
      },
      { siblings: false },
    );
  }

  /** Returns the latest canvas paint statistics (`null` before the first painted frame). */
  get paintStats(): LyraFlamePaintStats | null {
    return this.lastStats;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.cachedPalette = undefined;
    this.paletteVersion += 1;
    this.stopDprWatch?.();
    this.stopDprWatch = watchDevicePixelRatio(this.ownerDocument.defaultView, this.requestRedraw);
    this.stopFontWatch?.();
    this.stopFontWatch = watchFontLoads(this.ownerDocument, this.requestRedraw);
    // At an unchanged width nothing else repaints the pixels of the previous theme and focus state.
    if (this.hasUpdated) this.scheduleDraw();
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    // Lit calls this on every assignment, even when a listener restores the same focus.
    if (args[0] === 'focusedId' && args.length >= 2) markVetoGuardWrite(this.zoomWrites);
    super.requestUpdate(...args);
  }

  override disconnectedCallback(): void {
    markVetoGuardWrite(this.zoomWrites);
    this.paintFrame.cancel();
    this.stopDprWatch?.();
    this.stopDprWatch = undefined;
    this.stopFontWatch?.();
    this.stopFontWatch = undefined;
    this.cachedPalette = undefined;
    this.lastPaintSignature = undefined;
    this.hoverIndex = null;
    this.lastPointerCoords = undefined;
    this.pendingHoverLeave = false;
    this.canvasFocused = false;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.cachedPalette = undefined;
    this.paletteVersion += 1;
    this.lastPaintSignature = undefined;
  }

  /** Resets zoom back to the root frame and emits `'lr-frame-zoom'` if currently zoomed in. */
  resetZoom(): void {
    const tree = this.parsedResult.tree;
    const wasZoomed = Boolean(this.zoomView?.isZoomed) || normalizeLabel(this.focusedId) !== undefined;
    this.focusedId = undefined;
    if (!tree) return;
    this.activeIndex = tree.rootIndex;
    if (wasZoomed) {
      this.reportZoom(tree, null, null);
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const dataChanged = changed.has('data') || !Object.is(this.parsedDataRef, this.data);
    if (dataChanged) {
      this.parsedDataRef = this.data;
      this.parsedResult = buildFlameTree(this.data);
    }
    if ((dataChanged || changed.has('focusedId')) && this.hoverIndex !== null) {
      this.hoverIndex = null;
      this.lastPointerCoords = undefined;
      this.pendingHoverLeave = true;
    }

    const tree = this.parsedResult.tree;
    if (!tree) {
      this.zoomView = null;
      this.zoomViewMemo = undefined;
      this.summaryRowsMemo = undefined;
      this.activeIndex = null;
      return;
    }

    const normalizedFocus = normalizeLabel(this.focusedId);
    const normalizedSearch = typeof this.query === 'string' ? this.query : '';
    const memo = this.zoomViewMemo;
    const view =
      memo &&
      memo.tree === tree &&
      memo.focusedId === normalizedFocus &&
      memo.search === normalizedSearch
        ? memo.view
        : buildFlameZoomView(tree, normalizedFocus, normalizedSearch);
    if (view !== memo?.view) {
      this.zoomViewMemo = { tree, focusedId: normalizedFocus, search: normalizedSearch, view };
    }
    this.zoomView = view;

    if (
      this.activeIndex === null ||
      this.activeIndex < 0 ||
      this.activeIndex >= tree.frames.length ||
      (!view.ancestorSet.has(this.activeIndex) &&
        (tree.frames[this.activeIndex]!.depth < tree.frames[view.focusIndex]!.depth ||
          tree.frames[this.activeIndex]!.end <= view.focusStart ||
          tree.frames[this.activeIndex]!.start >= view.focusEnd))
    ) {
      this.activeIndex = view.focusIndex;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.pendingHoverLeave) {
      this.pendingHoverLeave = false;
      if (this.isConnected && this.hoverIndex === null) {
        this.emit('lr-frame-hover', { frame: null });
      }
    }
    if (changed.has('hoverIndex') && this.hoverIndex !== null && this.lastPointerCoords) {
      this.positionTooltip(this.lastPointerCoords);
    }
    this.drawNow(false);
  }

  private scheduleDraw(): void {
    this.paintFrame.schedule(() => this.drawNow(true));
  }

  private measureCanvasWidth(): number {
    const measured = this.stageEl?.clientWidth || this.stageWidth || this.clientWidth;
    return measured > 0 ? measured : 320;
  }

  private drawNow(force = false): void {
    const tree = this.parsedResult.tree;
    const view = this.zoomView;
    const canvas = this.canvasEl;
    if (!tree || !view || !canvas) {
      this.lastStats = null;
      this.lastPaintSignature = undefined;
      return;
    }
    const cssWidth = this.measureCanvasWidth();
    const rtl = this.effectiveDirection === 'rtl';
    const prev = this.lastPaintSignature;
    const sameFrames =
      !force &&
      prev &&
      prev.canvas === canvas &&
      prev.tree === tree &&
      prev.view === view &&
      prev.mode === this.mode &&
      prev.differential === this.differential &&
      prev.rtl === rtl &&
      prev.cssWidth === cssWidth &&
      prev.paletteVersion === this.paletteVersion;
    if (
      sameFrames &&
      prev.activeIndex === this.activeIndex &&
      prev.hoverIndex === this.hoverIndex &&
      prev.canvasFocused === this.canvasFocused
    ) {
      return;
    }
    const scene: FlameScene = sameFrames ? prev.scene : { backdrops: [] };
    const palette = (this.cachedPalette ??= resolveFlamePalette(this));
    this.lastPaintSignature = {
      canvas,
      tree,
      view,
      mode: this.mode,
      differential: this.differential,
      rtl,
      cssWidth,
      activeIndex: this.activeIndex,
      hoverIndex: this.hoverIndex,
      canvasFocused: this.canvasFocused,
      paletteVersion: this.paletteVersion,
      scene,
    };
    this.lastStats = paintFlameGraph({
      host: this,
      canvas,
      tree,
      view,
      mode: this.mode,
      differential: this.differential,
      rtl,
      cssWidth,
      activeIndex: this.activeIndex,
      hoverIndex: this.hoverIndex,
      canvasFocused: this.canvasFocused,
      palette,
      scene,
    });
  }

  private get effectiveUnit(): string {
    return typeof this.unit === 'string' ? this.unit.trim() : 'ms';
  }

  private get effectiveSearch(): string {
    return typeof this.query === 'string' ? this.query.trim() : '';
  }

  private formatValue(value: number): string {
    const formatted = formatChartValue(value, this.effectiveLocale);
    const unit = this.effectiveUnit;
    return unit.length > 0 ? `${formatted} ${unit}` : formatted;
  }

  private formatShare(fraction: number): string {
    return formatAdaptiveShare(this.effectiveLocale, fraction);
  }

  private formatDelta(delta: number): string {
    const sign = delta > 0 ? '+' : '';
    return `${sign}${formatAdaptiveShare(this.effectiveLocale, delta)}`;
  }

  private announceFrame(tree: FlameTree, frame: FlameFrame): void {
    const share = frame.value / tree.totalValue;
    const message = this.differential && frame.delta !== undefined
      ? this.localize('flameGraphFrameDiffAnnouncement', undefined, {
          name: frame.name,
          value: this.formatValue(frame.value),
          share: this.formatShare(share),
          self: this.formatValue(frame.selfValue),
          diff: this.formatDelta(frame.delta),
          depth: this.formatLocaleNumber(frame.depth),
        })
      : this.localize('flameGraphFrameAnnouncement', undefined, {
          name: frame.name,
          value: this.formatValue(frame.value),
          share: this.formatShare(share),
          self: this.formatValue(frame.selfValue),
          depth: this.formatLocaleNumber(frame.depth),
        });
    this.announcer.announcePolite(message);
  }

  /** Emits a zoom, then speaks the frame that the graph is zoomed to when every listener is done. */
  private reportZoom(tree: FlameTree, id: string | null, detail: LyraFlameFrameDetail | null): void {
    this.settled.after('zoom', () => this.emit('lr-frame-zoom', { id, frame: detail }), () => {
      if (this.parsedDataRef !== this.data) return undefined;
      const focusIndex = tree.byId.get(normalizeLabel(this.focusedId) ?? '') ?? tree.rootIndex;
      const frame = tree.frames[focusIndex]!;
      if (focusIndex === tree.rootIndex)
        return this.localize('flameGraphZoomResetAnnouncement', undefined, { name: frame.name });
      return this.localize('flameGraphZoomedAnnouncement', undefined, {
        name: frame.name,
        value: this.formatValue(frame.value),
        share: this.formatShare(toFrameDetail(frame, tree.totalValue).share),
      });
    });
  }

  private selectAndZoomFrame(tree: FlameTree, frame: FlameFrame): void {
    this.activeIndex = frame.index;
    const detail = toFrameDetail(frame, tree.totalValue);
    const mark = this.zoomWrites.open();
    this.emit('lr-frame-select', detail);
    if (!this.isConnected || this.zoomWrites.touchedSince(mark) || this.parsedDataRef !== this.data) return;

    const currentFocusIndex = this.zoomView!.focusIndex;
    if (frame.index === tree.rootIndex) {
      if (currentFocusIndex !== tree.rootIndex || normalizeLabel(this.focusedId) !== undefined) {
        this.focusedId = undefined;
        this.reportZoom(tree, null, null);
      }
      return;
    }

    if (currentFocusIndex !== frame.index) {
      this.focusedId = frame.id;
      this.reportZoom(tree, frame.id, detail);
    }
  }

  private zoomToBreadcrumb(tree: FlameTree, frame: FlameFrame): void {
    this.activeIndex = frame.index;
    if (frame.index === tree.rootIndex) {
      this.resetZoom();
      return;
    }
    if (this.zoomView?.focusIndex === frame.index) return;
    const detail = toFrameDetail(frame, tree.totalValue);
    this.focusedId = frame.id;
    this.reportZoom(tree, frame.id, detail);
  }

  private pointerCoords(
    event: MouseEvent,
  ): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
    const canvas = event.currentTarget as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const width = canvas.clientWidth || rect.width || this.measureCanvasWidth();
    const height = canvas.clientHeight || rect.height || this.lastStats?.cssHeight || FLAME_ROW_PITCH;
    const scaleX = rect.width > 0 && width > 0 ? rect.width / width : 1;
    const scaleY = rect.height > 0 && height > 0 ? rect.height / height : 1;
    return {
      x: (event.clientX - rect.left) / scaleX,
      y: (event.clientY - rect.top) / scaleY,
      width,
      height,
    };
  }

  private effectiveRowPitch(tree: FlameTree, canvasHeight: number): number {
    const rowCount = tree.maxDepth + 1;
    const height = this.lastStats?.cssHeight || canvasHeight;
    return Math.max(FLAME_ROW_PITCH, height / rowCount);
  }

  private positionTooltip(coords: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }): void {
    const stage = this.stageEl;
    if (!stage) return;
    const rtl = this.effectiveDirection === 'rtl';
    const margin = 4;
    const stageWidth = stage.clientWidth || coords.width;
    const stageHeight = stage.clientHeight || coords.height;
    const tooltipWidth = this.tooltipEl?.offsetWidth || Math.min(220, Math.max(0, stageWidth - margin * 2));
    const tooltipHeight = this.tooltipEl?.offsetHeight || 32;

    const pointerInline = rtl ? stageWidth - coords.x : coords.x;
    const maxX = Math.max(0, stageWidth - tooltipWidth - margin);
    const after = pointerInline + 12;
    const before = pointerInline - tooltipWidth - 12;
    let tooltipX: number;
    if (after + tooltipWidth <= stageWidth - margin) {
      tooltipX = Math.max(margin, after);
    } else if (before >= margin) {
      tooltipX = Math.min(maxX, before);
    } else {
      tooltipX = Math.max(0, Math.min(maxX, pointerInline >= stageWidth / 2 ? before : after));
    }

    const maxY = Math.max(0, stageHeight - tooltipHeight - margin);
    const below = coords.y + 16;
    const above = coords.y - tooltipHeight - 8;
    let tooltipY: number;
    if (below + tooltipHeight <= stageHeight - margin) {
      tooltipY = Math.max(margin, below);
    } else if (above >= margin) {
      tooltipY = Math.min(maxY, above);
    } else {
      tooltipY = Math.max(0, Math.min(maxY, coords.y >= stageHeight / 2 ? above : below));
    }

    stage.style.setProperty('--_lr-flame-tooltip-x', `${Math.round(tooltipX)}px`);
    stage.style.setProperty('--_lr-flame-tooltip-y', `${Math.round(tooltipY)}px`);
  }

  private readonly onCanvasPointerMove = (event: PointerEvent): void => {
    const tree = this.parsedResult.tree!;
    const view = this.zoomView!;
    const coords = this.pointerCoords(event);
    const rtl = this.effectiveDirection === 'rtl';
    const rowPitch = this.effectiveRowPitch(tree, coords.height);
    const hit = hitTestFlameFrame(tree, view, coords.x, coords.y, coords.width, this.mode, rtl, rowPitch);
    this.lastPointerCoords = hit !== null ? coords : undefined;
    if (hit !== null) {
      this.positionTooltip(coords);
    }
    if (hit !== this.hoverIndex) {
      this.pendingHoverLeave = false;
      this.hoverIndex = hit;
      const frame = hit !== null ? tree.frames[hit]! : undefined;
      this.emit('lr-frame-hover', { frame: frame ? toFrameDetail(frame, tree.totalValue) : null });
    }
  };

  private readonly onCanvasPointerLeave = (): void => {
    this.lastPointerCoords = undefined;
    if (this.hoverIndex === null) return;
    this.pendingHoverLeave = false;
    this.hoverIndex = null;
    this.emit('lr-frame-hover', { frame: null });
  };

  private readonly onCanvasClick = (event: MouseEvent): void => {
    const tree = this.parsedResult.tree!;
    const view = this.zoomView!;
    const coords = this.pointerCoords(event);
    const rtl = this.effectiveDirection === 'rtl';
    const rowPitch = this.effectiveRowPitch(tree, coords.height);
    const hit = hitTestFlameFrame(tree, view, coords.x, coords.y, coords.width, this.mode, rtl, rowPitch);
    if (hit === null) return;
    this.selectAndZoomFrame(tree, tree.frames[hit]!);
  };

  private readonly onCanvasFocus = (): void => {
    this.canvasFocused = true;
    this.scheduleDraw();
    const tree = this.parsedResult.tree!;
    this.announceFrame(tree, tree.frames[this.activeIndex!]!);
  };

  private readonly onCanvasBlur = (): void => {
    this.canvasFocused = false;
    this.scheduleDraw();
  };

  private readonly onCanvasKeyDown = (event: KeyboardEvent): void => {
    const tree = this.parsedResult.tree!;
    const view = this.zoomView!;
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    if (event.key === 'Escape') {
      if (view.isZoomed) {
        event.preventDefault();
        this.resetZoom();
      }
      return;
    }

    const activeIndex = this.activeIndex!;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectAndZoomFrame(tree, tree.frames[activeIndex]!);
      return;
    }

    const rtl = this.effectiveDirection === 'rtl';
    const nextIndex = navigateFlameTree(tree, view, activeIndex, event.key, this.mode, rtl);
    if (nextIndex === null) return;
    event.preventDefault();
    if (nextIndex !== this.activeIndex) {
      this.activeIndex = nextIndex;
      this.announceFrame(tree, tree.frames[nextIndex]!);
    }
  };

  private readonly onToggleTable = (): void => {
    this.withDataTable = !this.withDataTable;
  };

  private renderLabeledMetric(label: string, value: string): TemplateResult {
    const pattern = this.localize('chartValueLabel', undefined, { label, value: METRIC_VALUE_TOKEN });
    const index = pattern.indexOf(METRIC_VALUE_TOKEN);
    if (index === -1) return html`${pattern}`;
    return html`${pattern.slice(0, index)}${isolateText(value, 'ltr')}${pattern.slice(index + METRIC_VALUE_TOKEN.length)}`;
  }

  private renderMetrics(frame: FlameFrame, totalValue: number): TemplateResult {
    const share = frame.value / totalValue;
    const items: TemplateResult[] = [
      isolateText(this.formatValue(frame.value), 'ltr'),
      isolateText(this.formatShare(share), 'ltr'),
      this.renderLabeledMetric(this.localize('flameGraphColumnSelf'), this.formatValue(frame.selfValue)),
    ];
    if (this.differential && frame.delta !== undefined) {
      items.push(this.renderLabeledMetric(this.localize('flameGraphColumnDiff'), this.formatDelta(frame.delta)));
    }
    if (frame.detail) items.push(bdi(frame.detail));
    const parts = getListFormat(this.effectiveLocale, { style: 'short', type: 'unit' })
      .formatToParts(items.map((_, index) => String(index)));
    let itemIndex = 0;
    return html`${parts.map((part) => (part.type === 'element' ? items[itemIndex++] : part.value))}`;
  }

  private renderToolbar(tree: FlameTree, view: FlameZoomView): TemplateResult {
    const hasSearch = this.effectiveSearch.length > 0;
    const matchedText = view.matchCount > 0
      ? this.localize('flameGraphMatchedSummary', undefined, {
          percent: this.formatShare(view.matchedFraction),
          count: this.formatLocaleNumber(view.matchCount),
          pluralCount: view.matchCount,
        })
      : this.localize('noMatches');

    return html`
      <div part="toolbar">
        <nav part="breadcrumb" aria-label=${this.localize('flameGraphBreadcrumb')}>
          <ol class="breadcrumb-list">
            ${view.ancestors.map((idx, pos) => {
              const frame = tree.frames[idx]!;
              const isCurrent = pos === view.ancestors.length - 1;
              return html`
                <li class="breadcrumb-entry">
                  ${pos > 0 ? html`<span class="breadcrumb-separator" aria-hidden="true">/</span>` : nothing}
                  <button
                    part=${isCurrent ? 'breadcrumb-item breadcrumb-item-current' : 'breadcrumb-item'}
                    type="button"
                    aria-current=${isCurrent ? 'location' : nothing}
                    @click=${() => this.zoomToBreadcrumb(tree, frame)}
                  >
                    ${frame.name}
                  </button>
                </li>
              `;
            })}
          </ol>
        </nav>
        <div part="controls">
          ${hasSearch ? html`<span part="match-summary">${matchedText}</span>` : nothing}
          ${view.isZoomed
            ? html`
                <button part="reset-button" type="button" @click=${() => this.resetZoom()}>
                  ${this.localize('resetZoom')}
                </button>
              `
            : nothing}
          <button
            part="table-toggle"
            type="button"
            aria-expanded=${this.withDataTable ? 'true' : 'false'}
            aria-controls=${this.tableId}
            @click=${this.onToggleTable}
          >
            ${this.withDataTable ? this.localize('flameGraphHideTable') : this.localize('flameGraphShowTable')}
          </button>
        </div>
      </div>
    `;
  }

  private renderSummaryTable(tree: FlameTree, view: FlameZoomView): TemplateResult {
    if (!this.withDataTable) {
      return html`<div part="table-wrap" id=${this.tableId} hidden></div>`;
    }
    const memo = this.summaryRowsMemo;
    const result =
      memo && memo.tree === tree && memo.view === view
        ? memo.result
        : buildSummaryTableRows(tree, view);
    if (result !== memo?.result) {
      this.summaryRowsMemo = { tree, view, result };
    }
    const { rows, totalVisible } = result;
    return html`
      <div part="table-wrap" id=${this.tableId}>
        <table part="table" aria-label=${this.localize('chartData')}>
          <thead>
            <tr>
              <th scope="col">${this.localize('chartTableName')}</th>
              <th scope="col">${this.localize('flameGraphColumnDepth')}</th>
              <th scope="col">${this.localize('chartTableValue')}</th>
              <th scope="col">${this.localize('flameGraphColumnSelf')}</th>
              <th scope="col">${this.localize('flameGraphColumnShare')}</th>
              ${this.differential ? html`<th scope="col">${this.localize('flameGraphColumnDiff')}</th>` : nothing}
            </tr>
          </thead>
          <tbody>
            ${rows.map((row) => {
              const frame = tree.frames[row.index]!;
              return html`
                <tr data-matched=${row.matched ? 'true' : nothing}>
                  <td>
                    <button
                      part="table-row-button"
                      type="button"
                      @click=${() => this.selectAndZoomFrame(tree, frame)}
                    >
                      ${row.name}
                    </button>
                  </td>
                  <td>${isolateText(this.formatLocaleNumber(row.depth), 'ltr')}</td>
                  <td>${isolateText(this.formatValue(row.value), 'ltr')}</td>
                  <td>${isolateText(this.formatValue(row.selfValue), 'ltr')}</td>
                  <td>${isolateText(this.formatShare(row.share), 'ltr')}</td>
                  ${this.differential
                    ? html`<td>${row.delta !== undefined ? isolateText(this.formatDelta(row.delta), 'ltr') : '—'}</td>`
                    : nothing}
                </tr>
              `;
            })}
          </tbody>
        </table>
        ${rows.length < totalVisible
          ? html`
              <p part="table-limit">
                ${this.localize('flameGraphTableLimit', undefined, {
                  shown: this.formatLocaleNumber(rows.length),
                  total: this.formatLocaleNumber(totalVisible),
                  pluralCount: totalVisible,
                })}
              </p>
            `
          : nothing}
      </div>
    `;
  }

  override render(): TemplateResult {
    const tree = this.parsedResult.tree;
    const view = this.zoomView;
    const accessibleLabel = resolveAccessibleName(this, this.label, this.localize('flameGraphLabel'))!;

    if (!tree || !view) {
      const emptyMessage = this.parsedResult.invalid ? this.localize('valueInvalid') : this.localize('noData');
      return html`
        <div part="base">
          <div part="empty">
            <slot name="empty">${emptyMessage}</slot>
          </div>
        </div>
      `;
    }

    const hoveredFrame = this.hoverIndex !== null ? tree.frames[this.hoverIndex] : undefined;
    const activeFrame = tree.frames[this.activeIndex!]!;
    const detailsFrame = hoveredFrame ?? activeFrame;

    return html`
      <div part="base">
        ${this.renderToolbar(tree, view)}
        ${tree.truncated ? html`<p part="limit">${this.localize('chartInputLimit')}</p>` : nothing}
        ${tree.invalid ? html`<p part="notice">${this.localize('valueInvalid')}</p>` : nothing}
        <p id=${this.helpId} class="sr-only">${this.localize('flameGraphKeyboardHelp')}</p>
        <div part="stage">
          <canvas
            part="canvas"
            tabindex="0"
            role="application"
            aria-label=${accessibleLabel}
            aria-describedby=${this.helpId}
            @pointermove=${this.onCanvasPointerMove}
            @pointerleave=${this.onCanvasPointerLeave}
            @click=${this.onCanvasClick}
            @keydown=${this.onCanvasKeyDown}
            @focus=${this.onCanvasFocus}
            @blur=${this.onCanvasBlur}
            @contextrestored=${this.requestRedraw}
          ></canvas>
          ${hoveredFrame
            ? html`
                <div part="tooltip" aria-hidden="true">
                  <strong>${hoveredFrame.name}</strong>
                  <span>${this.localize('accessibleLabelSeparator')}${this.renderMetrics(hoveredFrame, tree.totalValue)}</span>
                </div>
              `
            : nothing}
        </div>
        <div part="details">
          <span class="details-name">${detailsFrame.name}</span>
          <span class="details-metrics">${this.renderMetrics(detailsFrame, tree.totalValue)}</span>
        </div>
        ${this.renderSummaryTable(tree, view)}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-flame-graph': LyraFlameGraph;
  }
}
