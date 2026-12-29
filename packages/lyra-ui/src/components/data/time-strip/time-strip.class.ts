import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { bdi } from '../../../internal/bidi.js';
import { labelWithVisibleText, normalizeLabel } from '../../../internal/accessible-name.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { forcedColorEncoding, type ForcedColorEncodingName } from '../../../internal/forced-color-chart.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { activateNonmodalOverlay, type OverlayHandle } from '../../../internal/nonmodal-overlay-manager.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { OwnedResizeObserver, readInlineSize } from '../../../internal/owned-observer.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { chartTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { styleMap } from '../../../internal/style-map.js';
import { labelDisplayConverter, type LyraLabelDisplay } from '../../../internal/variants.js';
import { clipTimeStripRange, packTimeStripLanes, timeStripFraction } from './time-strip-range.js';
import { styles } from './time-strip.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartTableName, LYRA_DEFAULT_sequenceStripCategoryCount, LYRA_DEFAULT_sequenceStripUnnamedCategory, LYRA_DEFAULT_timeStripEdge, LYRA_DEFAULT_timeStripEnd, LYRA_DEFAULT_timeStripSegment, LYRA_DEFAULT_timeStripStart, LYRA_DEFAULT_timeStripSummary } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chartCategory, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const MIN_AUTO_THIN_TICK_GAP_PX = 56;
const DEFAULT_MIN_AUTO_THIN_TICK_FRACTION = 0.12;
const MIN_AUTO_THIN_ANNOTATION_PX = 36;
const DEFAULT_MIN_AUTO_THIN_ANNOTATION_FRACTION = 0.08;

function entries<T>(value: readonly T[]): readonly T[] {
  return isRuntimeArray(value) ? value : [];
}

function axisLabelStyles(positions: readonly number[], index: number) {
  // Neighbors can meet at the midpoint. Labels at the ends grow inward.
  const fraction = positions[index]!;
  const previous = positions[index - 1];
  const next = positions[index + 1];
  const before = previous === undefined ? fraction : (fraction - previous) / 2;
  const after = next === undefined ? 1 - fraction : (next - fraction) / 2;
  const width = fraction === 0 ? after : fraction === 1 ? before : 2 * Math.min(before, after);
  const anchor = fraction === 0 ? 0 : fraction === 1 ? 1 : 0.5;
  return {
    insetInlineStart: `${fraction * 100}%`, maxInlineSize: `${width * 100}%`,
    '--_lr-time-strip-anchor': `${anchor * 100}%`,
  };
}

export interface LyraTimeStripEdge {
  readonly start: number;
  readonly end: number;
  readonly label?: string;
}

export type {
  /** @deprecated Use `LyraTimeStripEdge`. */
  LyraTimeStripEdge as TimeStripEdge,
};

/** A centered label positioned independently of individual segment boundaries. */
export interface LyraTimeStripAnnotation extends LyraTimeStripEdge {
  readonly label: string;
}

export type {
  /** @deprecated Use `LyraTimeStripAnnotation`. */
  LyraTimeStripAnnotation as TimeStripAnnotation,
};

export type LyraTimeStripLaneMode = 'single' | 'pack';

/** @deprecated Use `LyraTimeStripLaneMode`. */
export type TimeStripLaneMode = LyraTimeStripLaneMode;

export interface LyraTimeStripSegment extends LyraTimeStripEdge {
  readonly kind: string;
  readonly color?: string;
  /** Color of the thin inset edge. Overrides the kind's edge color. */
  readonly edgeColor?: string;
  /** Hatch over the solid fill. Use null to clear a hatch inherited from the kind. */
  readonly hatch?: LyraTimeStripHatch | null;
  /** Compact text drawn inside this segment and included in its inspection details. */
  readonly shortLabel?: string;
}

export type {
  /** @deprecated Use `LyraTimeStripSegment`. */
  LyraTimeStripSegment as TimeStripSegment,
};

export interface LyraTimeStripTick {
  readonly value: number;
  /** Fallback when no position formatter supplies text for this tick. */
  readonly label: string;
}

export type {
  /** @deprecated Use `LyraTimeStripTick`. */
  LyraTimeStripTick as TimeStripTick,
};

export interface LyraTimeStripMark {
  readonly value: number;
  /** Accessible name and optional visible text. Omit to use the formatted position when labels are shown. */
  readonly label?: string;
}

export type {
  /** @deprecated Use `LyraTimeStripMark`. */
  LyraTimeStripMark as TimeStripMark,
};

export type LyraTimeStripPositionRole = 'start' | 'end' | 'tick' | 'mark';

/** @deprecated Use `LyraTimeStripPositionRole`. */
export type TimeStripPositionRole = LyraTimeStripPositionRole;

export type LyraTimeStripPositionFormatter = (value: number, role?: LyraTimeStripPositionRole) => string;

/** @deprecated Use `LyraTimeStripPositionFormatter`. */
export type TimeStripPositionFormatter = LyraTimeStripPositionFormatter;

export type LyraTimeStripTable = 'disclosure' | 'hidden' | 'none';

/** @deprecated Use `LyraTimeStripTable`. */
export type TimeStripTable = LyraTimeStripTable;

export type LyraTimeStripBandPlacement = 'top' | 'bottom';

/** @deprecated Use `LyraTimeStripBandPlacement`. */
export type TimeStripBandPlacement = LyraTimeStripBandPlacement;

export type LyraTimeStripMarkLabelPlacement = 'none' | 'top' | 'bottom';

/** @deprecated Use `LyraTimeStripMarkLabelPlacement`. */
export type TimeStripMarkLabelPlacement = LyraTimeStripMarkLabelPlacement;

export type LyraTimeStripStyle = 'solid' | 'outline' | 'pattern';

/** @deprecated Use `LyraTimeStripStyle`. */
export type TimeStripStyle = LyraTimeStripStyle;

export interface LyraTimeStripHatch {
  /** Caller-localized meaning of the hatch, for example "Overtime". */
  readonly label: string;
  /** Stripe color. Defaults to the theme's text color. */
  readonly color?: string;
}

export type {
  /** @deprecated Use `LyraTimeStripHatch`. */
  LyraTimeStripHatch as TimeStripHatch,
};

export interface LyraTimeStripKind {
  readonly kind: string;
  readonly label?: string;
  readonly color?: string;
  /** Color of the thin inset edge. */
  readonly edgeColor?: string;
  /** Hatch over the solid fill, inherited by segments of this kind. */
  readonly hatch?: LyraTimeStripHatch;
  /** Fraction of the track height, clamped to the interval [0, 1]. */
  readonly height?: number;
  readonly style?: LyraTimeStripStyle;
}

export type {
  /** @deprecated Use `LyraTimeStripKind`. */
  LyraTimeStripKind as TimeStripKind,
};

interface TimeStripPalette {
  color: string;
  encoding: ForcedColorEncodingName;
}

function segmentAppearance(kind: LyraTimeStripKind, palette: TimeStripPalette | undefined, segment?: LyraTimeStripSegment) {
  const style = kind.style ?? 'solid';
  const hatch = segment?.hatch === undefined ? kind.hatch : segment.hatch;
  const hatchLabel = style === 'solid' ? normalizeLabel(hatch?.label) : undefined;
  const fill = sanitizeCssColor(segment?.color) ?? sanitizeCssColor(kind.color) ?? palette?.color;
  const edge = sanitizeCssColor(segment?.edgeColor) ?? sanitizeCssColor(kind.edgeColor);
  const hatchColor = hatchLabel ? sanitizeCssColor(hatch?.color) : undefined;
  return {
    style, hatchLabel, encoding: palette?.encoding,
    swatchKey: JSON.stringify([hatchLabel || edge ? fill : undefined, edge, hatchLabel, hatchColor]),
    colors: {
      '--_lr-time-strip-paint': fill,
      '--_lr-time-strip-edge': edge,
      '--_lr-time-strip-hatch': hatchColor,
    },
  };
}

/**
 * Displays intervals on a continuous numeric axis. Segments are sorted by start, clipped to
 * the visible axis, and drawn from inline start. Overlapping segments share one row by default or occupy separate rows in pack mode.
 * Empty or reversed ranges and nonfinite coordinates are omitted. Arrow keys move between
 * intervals in visual order. Up and Down focus the closest interval center in the adjacent packed row.
 * Home and End focus the chronological extremes.
 * @customElement lr-time-strip
 * @csspart base - The named group containing the strip.
 * @csspart track - The row of proportionally positioned segments.
 * @csspart segment - A single focusable interval.
 * @csspart segment-label - The short text inside an annotated segment.
 * @csspart annotation - A centered interval label spanning its visible range on the primary track.
 * @csspart annotation-text - The rounded text label inside an annotation.
 * @csspart band-lane - The secondary row of interval annotations.
 * @csspart band - A clipped interval in the secondary lane.
 * @csspart mark - A named line across the primary track at an axis position.
 * @csspart mark-label-lane - The row group containing visible mark labels.
 * @csspart mark-label - The text labeling an axis mark.
 * @csspart tooltip - The detail for the mouse- or pen-hovered, or keyboard-focused, interval. Keyboard
 *   focus replaces details left by a stationary pointer; a touch contact opens none.
 * @csspart edge - An annotation below its interval.
 * @csspart tick - A labeled axis position. Long labels use an ellipsis where ticks are crowded.
 * @csspart legend - Counts grouped by kind. Absent while `withoutLegend` is set.
 * @csspart summary - The accessible summary sentence.
 * @csspart table-disclosure - The native disclosure containing the alternative data table in disclosure mode.
 * @csspart table-summary - The interactive summary that opens the disclosure.
 * @csspart table - The alternative data table.
 * @csspart empty - The localized empty state.
 * @csspart limit - Notice that an input limit left out entries of an assigned array.
 * @cssprop [--lr-time-strip-label-justify=start] - Inline alignment of segment short labels. Use center to center them.
 * @cssprop [--lr-time-strip-height=var(--lr-size-1-5rem)] - Height of a full-size segment.
 * @cssprop [--lr-time-strip-track-bg=transparent] - Background fill of the primary track behind segments.
 * @cssprop [--lr-time-strip-track-radius=0] - Corner radius of the primary track.
 * @cssprop [--lr-time-strip-segment-border=transparent] - Default inset border color of segments and legend swatches when neither the segment nor its kind declares `edgeColor`.
 * @cssprop [--lr-time-strip-segment-separator=none] - Border shorthand between two segments that touch, drawn at the end of the first. Outlined segments keep their own border.
 * @cssprop [--lr-time-strip-segment-radius=0] - Corner radius of each segment.
 * @cssprop [--lr-time-strip-segment-min-inline-size=0] - Minimum inline size of each segment.
 * @cssprop [--lr-time-strip-band-color=var(--lr-color-text)] - Color of secondary intervals and their legend swatch.
 * @cssprop [--lr-time-strip-band-height=var(--lr-space-2xs)] - Block size of the secondary band lane.
 * @cssprop [--lr-time-strip-mark-border=var(--lr-border-width-thin) solid var(--lr-color-text)] - Leading border shorthand of vertical axis marks.
 * @cssprop [--lr-time-strip-tick-color=inherit] - Color of axis tick marks and labels.
 * @cssprop [--lr-time-strip-edge-color=inherit] - Color of edge underlines and labels.
 * @status experimental
 * @since 33.10.0
 */
export class LyraTimeStrip extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chartCategory: LYRA_DEFAULT_chartCategory,
    chartData: LYRA_DEFAULT_chartData,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    chartTableName: LYRA_DEFAULT_chartTableName,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    noData: LYRA_DEFAULT_noData,
    sequenceStripCategoryCount: LYRA_DEFAULT_sequenceStripCategoryCount,
    sequenceStripUnnamedCategory: LYRA_DEFAULT_sequenceStripUnnamedCategory,
    timeStripEdge: LYRA_DEFAULT_timeStripEdge,
    timeStripEnd: LYRA_DEFAULT_timeStripEnd,
    timeStripSegment: LYRA_DEFAULT_timeStripSegment,
    timeStripStart: LYRA_DEFAULT_timeStripStart,
    timeStripSummary: LYRA_DEFAULT_timeStripSummary,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['segments', 'kinds', 'edges', 'ticks', 'bands', 'marks', 'annotations']);
  static override styles = [LyraElement.styles, chartTokens, styles, srOnly];

  /** Lower bound, in caller-defined units. */
  @property({ converter: blankNumberConverter(0) }) min = 0;
  /** Upper bound, in the same units as min. */
  @property({ converter: blankNumberConverter(100) }) max = 100;
  /** Intervals in caller-defined units. Each assignment is detached. */
  @property({ attribute: false }) segments: readonly LyraTimeStripSegment[] = [];
  /** Presentation and display names keyed by segment kind. */
  @property({ attribute: false }) kinds: readonly LyraTimeStripKind[] = [];
  /** Places overlaps on one row ('single') or packs them into separate rows ('pack'). Adjacent intervals may share a row. */
  @property({ attribute: 'lane-mode', converter: declaredDefaultConverter('single') }) laneMode: LyraTimeStripLaneMode = 'single';
  /** Independent range labels centered over the primary track and included in its alternative table. */
  @property({ attribute: false }) annotations: readonly LyraTimeStripAnnotation[] = [];
  /** Optional underlines spanning subranges, with caller-owned labels. */
  @property({ attribute: false }) edges: readonly LyraTimeStripEdge[] = [];
  /** Labeled positions on the numeric axis. Labels fit the available space between ticks. */
  @property({ attribute: false }) ticks: readonly LyraTimeStripTick[] = [];
  /**
   * Hides the kind legend. Same name and polarity as `lr-heatmap`'s `withoutLegend`. The list is
   * not built or rendered, so it leaves the layout and the accessible tree; segment colors, names,
   * the summary and the data table are unaffected. Default `false` keeps the legend.
   */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;
  /** Show the track, axis ticks and summary on a valid domain even when it contains no intervals. */
  @property({ type: Boolean, attribute: 'with-empty-axis' }) withEmptyAxis = false;
  /**
   * Formats positions using the role of each value. Interval endpoints (including clips) use
   * `start` or `end`, ticks and summary bounds use `tick`, and point marks use `mark`. Negative
   * zero is passed, and displayed, as `0`.
   */
  @property({ attribute: false }) positionFormatter?: LyraTimeStripPositionFormatter;
  /** Shows the data table in a disclosure, keeps it visually hidden, or omits it for a caller-provided equivalent. */
  @property({ converter: declaredDefaultConverter('disclosure') }) table: LyraTimeStripTable = 'disclosure';
  /** Intervals sharing the secondary lane and its legend entry. */
  @property({ attribute: false }) bands: readonly LyraTimeStripEdge[] = [];
  /** Legend label for the secondary lane. Defaults to the localized marked-range label. */
  @property({ attribute: 'band-label', converter: declaredDefaultConverter('') }) bandLabel = '';
  /** Places the thin band lane above or below the segment track. */
  @property({ attribute: 'band-placement', converter: declaredDefaultConverter('bottom') }) bandPlacement: LyraTimeStripBandPlacement = 'bottom';
  /** Point marks crossing the primary track at individual axis positions. */
  @property({ attribute: false }) marks: readonly LyraTimeStripMark[] = [];
  /** Shows point labels above or below the plot. The default shows only the named mark lines. */
  @property({ attribute: 'mark-label-placement', converter: declaredDefaultConverter('none') }) markLabelPlacement: LyraTimeStripMarkLabelPlacement = 'none';
  /** Accessible name; a host aria-label takes precedence. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Caller-supplied summary replacing the localized axis and count. */
  @property({ converter: declaredDefaultConverter('') }) summary = '';
  /** Whether the summary renders on screen (`'visible'`, default) or is visually hidden while
   *  remaining available to assistive technology (`'hidden'`). Unsupported values, `null` and
   *  attribute removal normalize to `'visible'`. */
  @property({ attribute: 'summary-display', reflect: true, converter: labelDisplayConverter })
  summaryDisplay: LyraLabelDisplay = 'visible';
  /** Thins crowded axis ticks and overlapping/narrow visual annotations to fit the measured track
   *  width; all annotations remain in the accessible data table. Defaults to `false`. */
  @property({ type: Boolean, attribute: 'auto-thin', reflect: true }) autoThin = false;

  @state() private current = 0;
  @state() private hovered: number | null = null;
  @state() private keyboard: number | null = null;
  @state() private measuredTrackWidth = 0;
  private overlay?: OverlayHandle;
  private readonly trackObserver = new OwnedResizeObserver(this, (records) => {
    const width = readInlineSize(records.at(-1)) ?? this.renderRoot.querySelector<HTMLElement>('[part="track"]')?.getBoundingClientRect().width ?? 0;
    const rounded = Math.round(width);
    if (rounded > 0 && rounded !== this.measuredTrackWidth) this.measuredTrackWidth = rounded;
  });

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.observeTrack();
  }

  override disconnectedCallback(): void {
    this.trackObserver.clear();
    this.hideTooltip();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.trackObserver.clear();
    this.hideTooltip();
  }

  private observeTrack(): void {
    if (!this.autoThin) {
      this.trackObserver.clear();
      return;
    }
    const track = this.renderRoot.querySelector<HTMLElement>('[part="track"]');
    if (track) this.trackObserver.observe(track);
  }

  private hideTooltip(): void {
    this.overlay?.deactivate({ restoreFocus: false });
    this.overlay = undefined;
    this.hovered = null;
    this.keyboard = null;
  }

  private restoreSegmentFocus?: () => boolean;
  private projection?: {
    inputs: readonly unknown[];
    value: ReturnType<LyraTimeStrip['project']>;
  };

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    // A keyless update can refresh a position formatter that closes over host state.
    if (changed.size === 0) this.projection = undefined;
    if (changed.has('segments') || changed.has('min') || changed.has('max')) {
      this.hovered = null;
      const segmentFocused = shadowFocusTarget(this)?.getAttribute('part') === 'segment';
      // A removed segment does not reliably report its blur, so keyboard inspection survives a data
      // change only while a segment still holds focus.
      if (!segmentFocused) this.keyboard = null;
      this.restoreSegmentFocus = segmentFocused ? captureFocusContinuity(this) : undefined;
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (this.restoreSegmentFocus && !shadowFocusTarget(this)) {
      const target = this.renderRoot.querySelector<HTMLElement>('[part="segment"][tabindex="0"], [part~="empty"], details > summary')
        ?? this.renderRoot.querySelector<HTMLElement>('[part~="summary"]');
      const retainsFocus = this.restoreSegmentFocus;
      queueMicrotask(() => {
        if (target?.isConnected && !shadowFocusTarget(this) && retainsFocus()) {
          target.focus();
        }
      });
    }
    this.restoreSegmentFocus = undefined;
    this.observeTrack();
    const tip = () => this.renderRoot.querySelector<HTMLElement>('[role="tooltip"]');
    if (tip()) {
      this.overlay ??= activateNonmodalOverlay({ host: this, panel: tip, onEscape: () => this.hideTooltip() });
    } else {
      this.overlay?.deactivate({ restoreFocus: false });
      this.overlay = undefined;
    }
  }

  private move(event: KeyboardEvent, current: number, rows: readonly { lane: number; center: number }[]): void {
    if (shouldIgnoreNavigationKey(event)) return;
    let next = resolveListMove(event, { current, count: rows.length, orientation: 'horizontal', direction: this.effectiveDirection });
    if (this.laneMode === 'pack' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      const row = rows[current]!;
      const adjacent = row.lane + (event.key === 'ArrowDown' ? 1 : -1);
      let nearest = Infinity;
      rows.forEach((candidate, index) => {
        const distance = Math.abs(candidate.center - row.center);
        if (candidate.lane === adjacent && distance < nearest) {
          nearest = distance;
          next = index;
        }
      });
    }
    if (next === null) return;
    event.preventDefault();
    this.renderRoot.querySelectorAll<HTMLElement>('[part="segment"]')[next]?.focus();
  }

  private formatPosition(value: number, role: LyraTimeStripPositionRole, fallback?: string): string {
    // IEEE negative zero is the same axis position as zero; never print or hand out "-0".
    const position = finiteNumber(value, 0) + 0;
    if (typeof this.positionFormatter === 'function') {
      try {
        const label = normalizeLabel(this.positionFormatter(position, role));
        if (label) return label;
      } catch {
        // Keep this position readable if the caller cannot format it.
      }
    }
    return fallback ?? this.formatLocaleNumber(position);
  }

  private renderSwatch(appearance: ReturnType<typeof segmentAppearance>): TemplateResult {
    return html`<span class="swatch" aria-hidden="true" data-style=${appearance.style} data-encoding=${appearance.encoding ?? nothing}
      ?data-hatch=${Boolean(appearance.hatchLabel)} style=${styleMap(appearance.colors)}></span>`;
  }

  private renderLegendVariants(
    base: ReturnType<typeof segmentAppearance>,
    variants?: ReadonlyMap<string, ReturnType<typeof segmentAppearance>>,
  ): TemplateResult[] {
    const swatches = base.hatchLabel ? [html`<span class="legend-variant">${base.hatchLabel}</span>`] : [];
    for (const [key, variant] of variants ?? []) {
      // Only a hatch has a meaning to name; an edge or fill difference alone adds no legend entry.
      if (key !== base.swatchKey && variant.hatchLabel) {
        swatches.push(html`<span class="legend-variant">${this.renderSwatch(variant)} ${variant.hatchLabel}</span>`);
      }
    }
    return swatches;
  }

  private renderTicks(min: number, max: number): TemplateResult[] {
    const allTicks = entries(this.ticks).flatMap((tick) => {
      if (!Number.isFinite(tick?.value) || tick.value < min || tick.value > max) return [];
      return [{ tick, fraction: timeStripFraction(tick.value, min, max) }];
    });
    let ticks = allTicks;
    if (this.autoThin && allTicks.length > 2) {
      const ordered = [...allTicks].sort((a, b) => a.fraction - b.fraction);
      const minGap = this.measuredTrackWidth > 0
        ? Math.min(1, Math.max(0.05, MIN_AUTO_THIN_TICK_GAP_PX / this.measuredTrackWidth))
        : DEFAULT_MIN_AUTO_THIN_TICK_FRACTION;
      const kept: typeof ordered = [];
      for (const candidate of ordered) {
        const prev = kept.at(-1);
        if (!prev) {
          kept.push(candidate);
        } else if (candidate.fraction - prev.fraction >= minGap) {
          kept.push(candidate);
        }
      }
      const last = ordered.at(-1)!;
      if (kept.at(-1) !== last && kept.length >= 2) {
        const beforeLast = kept[kept.length - 2]!;
        if (last.fraction - beforeLast.fraction >= minGap) {
          kept[kept.length - 1] = last;
        }
      }
      ticks = kept;
    }
    const positions = [...new Set(ticks.map(({ fraction }) => fraction))].sort((a, b) => a - b);
    const styles = new Map(positions.map((fraction, index) => [fraction, axisLabelStyles(positions, index)]));
    const shown = new Set<number>();
    return ticks.map(({ tick, fraction }) => {
      const style = styles.get(fraction)!;
      const maxInlineSize = shown.has(fraction) ? '0%' : style.maxInlineSize;
      shown.add(fraction);
      const label = this.formatPosition(tick.value, 'tick', normalizeLabel(tick.label));
      return html`<span part="tick" title=${label} style=${styleMap({ ...style, maxInlineSize })}>${label}</span>`;
    });
  }

  private renderMarkLabels(marks: readonly { label: string; offset: number }[]): TemplateResult {
    const labelsByOffset = new Map<number, string>();
    for (const { offset, label } of marks) {
      if (!labelsByOffset.has(offset)) labelsByOffset.set(offset, label);
    }
    const ordered = [...labelsByOffset.keys()].sort((a, b) => a - b);
    // Stagger adjacent positions so each row has more space for its labels.
    const rows = [ordered.filter((_, index) => index % 2 === 0), ordered.filter((_, index) => index % 2 === 1)];
    return html`<div part="mark-label-lane" aria-hidden="true">
      ${rows.filter(row => row.length).map(row => html`<div class="mark-label-row">${row.map((offset, index) => {
        const label = labelsByOffset.get(offset)!;
        return html`<span part="mark-label" title=${label} style=${styleMap(axisLabelStyles(row, index))}>${label}</span>`;
      })}</div>`)}
    </div>`;
  }

  private project() {
    const min = finiteNumber(this.min, this.max);
    const max = finiteNumber(this.max, min);
    const format = getPlainNumberFormat(this.effectiveLocale);
    const kinds = new Map<string, LyraTimeStripKind>();
    for (const kind of entries(this.kinds)) {
      if (typeof kind?.kind === 'string') kinds.set(kind.kind, kind);
    }
    const rows = entries(this.segments).flatMap(segment => {
      if (typeof segment?.kind !== 'string') return [];
      const range = clipTimeStripRange(segment.start, segment.end, min, max);
      if (!range) return [];
      if (!kinds.has(segment.kind)) kinds.set(segment.kind, { kind: segment.kind });
      return [{ segment, range }];
    }).sort((a, b) => a.range.start - b.range.start);
    const palette = new Map<string, TimeStripPalette>([...kinds.keys()].map((key, index) => [key, {
      color: `var(--lr-color-chart-${index % 8 + 1})`, encoding: forcedColorEncoding(index).name,
    }]));
    const counts = new Map<string, number>();
    const swatches = new Map<string, Map<string, ReturnType<typeof segmentAppearance>>>();
    const summary = normalizeLabel(this.summary) ?? this.localize('timeStripSummary', undefined, {
      count: format.format(rows.length), min: this.formatPosition(min, 'tick'), max: this.formatPosition(max, 'tick'),
    });
    const packed = this.laneMode === 'pack' ? packTimeStripLanes(rows) : undefined;
    const laneCount = packed?.count ?? 1;
    // Two sums that name the same time can differ in their last bits.
    const boundary = (index: number, offset: number) => `${packed?.lanes[index] ?? 0} ${Math.round(offset * 1e9)}`;
    const starts = new Set(rows.map(({ range }, index) => boundary(index, range.offset)));
    const data = rows.map(({ segment, range }, index) => {
      const kind = kinds.get(segment.kind)!;
      const lane = packed?.lanes[index] ?? 0;
      const category = normalizeLabel(kind.label) ?? normalizeLabel(kind.kind) ?? this.localize('sequenceStripUnnamedCategory');
      const name = normalizeLabel(segment.label) ?? category;
      const shortLabel = normalizeLabel(segment.shortLabel);
      const visibleName = shortLabel && shortLabel !== name ? labelWithVisibleText(shortLabel, name) : name;
      const appearance = segmentAppearance(kind, palette.get(kind.kind), segment);
      const label = appearance.hatchLabel
        ? this.localize('chartValueLabel', undefined, { label: visibleName, value: appearance.hatchLabel })
        : visibleName;
      const start = this.formatPosition(range.start, 'start');
      const end = this.formatPosition(range.end, 'end');
      counts.set(kind.kind, (counts.get(kind.kind) ?? 0) + 1);
      let variants = swatches.get(kind.kind);
      if (!variants) swatches.set(kind.kind, variants = new Map());
      variants.set(appearance.swatchKey, appearance);
      const detail = this.localize('timeStripSegment', undefined, { label, start, end });
      return { kind, category, label, shortLabel, start, end, detail, appearance, lane,
        adjacent: range.width > 0 && starts.has(boundary(index, range.offset + range.width)),
        center: range.offset + range.width / 2, offset: range.offset, paint: {
        insetInlineStart: `${range.offset * 100}%`, inlineSize: `${range.width * 100}%`,
        insetBlockEnd: `${(laneCount - lane - 1) * 100 / laneCount}%`,
        blockSize: `${finiteRange(kind.height ?? 1, 1, 0, 1) * 100 / laneCount}%`,
        ...appearance.colors,
      } };
    });
    const annotations = entries(this.annotations).flatMap(annotation => {
      const label = normalizeLabel(annotation?.label);
      const range = annotation && clipTimeStripRange(annotation.start, annotation.end, min, max);
      if (!range || !label) return [];
      const start = this.formatPosition(range.start, 'start');
      const end = this.formatPosition(range.end, 'end');
      return [{ range, label, start, end, category: '',
        detail: this.localize('timeStripSegment', undefined, { label, start, end }) }];
    });
    let visibleAnnotations = annotations;
    if (this.autoThin && annotations.length > 0) {
      const minWidth = this.measuredTrackWidth > 0
        ? Math.min(1, MIN_AUTO_THIN_ANNOTATION_PX / this.measuredTrackWidth)
        : DEFAULT_MIN_AUTO_THIN_ANNOTATION_FRACTION;
      const sorted = [...annotations].sort((a, b) => a.range.offset - b.range.offset || b.range.width - a.range.width);
      const kept: typeof annotations = [];
      let occupiedEnd = -1;
      for (const candidate of sorted) {
        if (candidate.range.width < minWidth) continue;
        if (candidate.range.offset < occupiedEnd) continue;
        kept.push(candidate);
        occupiedEnd = candidate.range.offset + candidate.range.width;
      }
      visibleAnnotations = kept;
    }
    const bandLabel = normalizeLabel(this.bandLabel) ?? this.localize('timeStripEdge');
    const bands = entries(this.bands).flatMap(band => {
      const range = band && clipTimeStripRange(band.start, band.end, min, max);
      if (!range) return [];
      const label = normalizeLabel(band.label) ?? bandLabel;
      const start = this.formatPosition(range.start, 'start');
      const end = this.formatPosition(range.end, 'end');
      return [{ range, label, category: bandLabel, start, end,
        detail: this.localize('timeStripSegment', undefined, { label, start, end }) }];
    });
    const showMarkLabels = this.markLabelPlacement === 'top' || this.markLabelPlacement === 'bottom';
    const marks = entries(this.marks).flatMap(mark => {
      if (!Number.isFinite(mark?.value) || min >= max || mark.value < min || mark.value > max) return [];
      const label = normalizeLabel(mark.label);
      if (!label && !showMarkLabels) return [];
      const start = this.formatPosition(mark.value, 'mark');
      return [{ label: label ?? start, start, category: '', end: '', offset: timeStripFraction(mark.value, min, max),
        detail: label ? this.localize('chartValueLabel', undefined, { label, value: start }) : start }];
    });
    const hasPlot = Boolean(data.length || annotations.length || bands.length || marks.length || (this.withEmptyAxis && min < max));
    const markLabels = showMarkLabels && marks.length ? this.renderMarkLabels(marks) : nothing;
    const edges = hasPlot ? entries(this.edges).map(edge => {
      const range = edge && clipTimeStripRange(edge.start, edge.end, min, max);
      return range ? html`<div part="edge" role="note" aria-label=${this.localize('timeStripSegment', undefined, {
        label: normalizeLabel(edge.label) ?? this.localize('timeStripEdge'),
        start: this.formatPosition(range.start, 'start'), end: this.formatPosition(range.end, 'end'),
      })} style=${styleMap({
        marginInlineStart: `${range.offset * 100}%`, inlineSize: `${range.width * 100}%`,
      })}>${normalizeLabel(edge.label) ?? ''}</div>` : nothing;
    }) : [];
    const ticks = hasPlot ? this.renderTicks(min, max) : [];
    const legend = hasPlot && !this.withoutLegend && (kinds.size > 0 || bands.length > 0) ? html`<ul part="legend">
      ${[...kinds].map(([key, kind]) => {
        const base = segmentAppearance(kind, palette.get(key));
        return html`<li>
          ${this.renderSwatch(base)}
          ${this.localize('sequenceStripCategoryCount', undefined, {
            label: normalizeLabel(kind.label) ?? normalizeLabel(key) ?? this.localize('sequenceStripUnnamedCategory'),
            count: format.format(counts.get(key) ?? 0),
          })}
          ${this.renderLegendVariants(base, swatches.get(key))}</li>`;
      })}
      ${bands.length ? html`<li><span class="band-swatch" aria-hidden="true"></span>
        ${this.localize('sequenceStripCategoryCount', undefined, { label: bandLabel, count: format.format(bands.length) })}
      </li>` : nothing}</ul>` : nothing;

    return { hasPlot, summary, data, annotations, visibleAnnotations, bands, marks, markLabels, laneCount, edges, ticks, legend };
  }

  override render(): TemplateResult {
    const locale = this.renderMessageLocale;
    const inputs = [
      this.min, this.max, this.segments, this.kinds, this.laneMode, this.positionFormatter,
      this.summary, this.annotations, this.bands, this.bandLabel, this.marks, this.markLabelPlacement,
      this.edges, this.ticks, this.withEmptyAxis, this.withoutLegend, this.autoThin,
      this.autoThin ? this.measuredTrackWidth : 0, locale, lyraLocaleCatalogVersion(locale), this.strings,
    ];
    const previous = this.projection;
    const projection = previous && inputs.every((value, index) => Object.is(value, previous.inputs[index]))
      ? previous
      : this.projection = { inputs, value: this.project() };
    const { hasPlot, summary, data, annotations, visibleAnnotations, bands, marks, markLabels, laneCount, edges, ticks, legend } = projection.value;
    const name = hostAriaLabel(this) ?? normalizeLabel(this.label) ?? this.localize('chartData');
    const tip = data[this.hovered ?? this.keyboard ?? -1];
    const active = Math.min(this.current, data.length - 1);
    return html`<div part="base" role="group" aria-label=${name}>
      ${hasPlot ? html`<p part="summary" class=${this.summaryDisplay === 'hidden' ? 'sr-only' : ''} tabindex="-1">${summary}</p>
        ${this.markLabelPlacement === 'top' ? guard([markLabels], () => markLabels) : nothing}
        <div class="plot"><div class="primary">
          <div part="track" style=${styleMap({ '--_lr-time-strip-lanes': String(laneCount) })} role=${data.length ? 'list' : nothing} aria-label=${data.length ? name : nothing}>
          ${guard([data, active], () => data.map((row, i) =>
            // hit-area-exempt: each inspectable mark must preserve its numeric width and intervening gaps.
            html`<div part="segment" role="listitem" tabindex=${i === active ? 0 : -1}
            aria-label=${row.detail} data-style=${row.appearance.style} data-encoding=${row.appearance.encoding ?? nothing} ?data-hatch=${Boolean(row.appearance.hatchLabel)} ?data-adjacent=${row.adjacent} style=${styleMap(row.paint)}
            @pointerleave=${(event: PointerEvent) => {
              if (!event.relatedTarget || event.relatedTarget !== this.renderRoot.querySelector('[role="tooltip"]')) this.hovered = null;
            }}
            @pointerenter=${(event: PointerEvent) => {
              // A touch contact has no hover; its details come from focus like any other activation.
              if (event.pointerType !== 'touch') this.hovered = i;
            }}
            @focus=${(event: FocusEvent) => {
              this.current = i;
              this.keyboard = isKeyboardFocusEvent(event) ? i : null;
              // Keyboard inspection replaces details left by a stationary pointer elsewhere.
              if (this.keyboard !== null) this.hovered = null;
            }}
            @blur=${() => queueMicrotask(() => {
              if (shadowFocusTarget(this)?.getAttribute('part') !== 'segment') this.keyboard = null;
            })}
            @keydown=${(event: KeyboardEvent) => this.move(event, i, data)}>${row.shortLabel
              ? html`<span part="segment-label">${row.shortLabel}</span>` : nothing}</div>`))}
          </div>
          ${guard([visibleAnnotations], () => visibleAnnotations.map(annotation => html`<span part="annotation" role="note" aria-label=${annotation.detail}
            style=${styleMap({ insetInlineStart: `${annotation.range.offset * 100}%`, inlineSize: `${annotation.range.width * 100}%` })}>
            <span part="annotation-text">${annotation.label}</span></span>`))}
          ${guard([marks], () => marks.map(mark => html`<span part="mark" role="img" aria-label=${mark.detail}
            style=${styleMap({ '--_lr-time-strip-mark-offset': `${mark.offset * 100}%` })}></span>`))}
        ${tip ? html`<div part="tooltip" role="tooltip" @pointerleave=${() => { this.hovered = null; }} style=${styleMap({
          insetInlineStart: tip.offset <= 0.5 ? tip.paint.insetInlineStart : undefined,
          insetInlineEnd: tip.offset > 0.5 ? `${100 - tip.offset * 100}%` : undefined,
          maxInlineSize: `${Math.max(tip.offset, 1 - tip.offset) * 100}%`,
        })}>${tip.detail}</div>` : nothing}
        </div>
        ${bands.length ? html`<div part="band-lane" data-placement=${this.bandPlacement}>
          ${guard([bands], () => bands.map(band => html`<span part="band" role="img" aria-label=${band.detail}
            style=${styleMap({ insetInlineStart: `${band.range.offset * 100}%`, inlineSize: `${band.range.width * 100}%` })}></span>`))}
        </div>` : nothing}
        </div>
        ${this.markLabelPlacement === 'bottom' ? guard([markLabels], () => markLabels) : nothing}
        ${guard([projection.value], () => html`${edges}<div class="axis">${ticks}</div>${legend}`)}
        ${guard([projection.value, name, this.table], () => {
          if (this.table === 'none') return nothing;
          const table = html`<table part="table"><caption>${name}</caption><thead><tr>
            ${[this.localize('chartTableName'), this.localize('chartCategory'), this.localize('timeStripStart'),
              this.localize('timeStripEnd')].map(header => html`<th scope="col">${header}</th>`)}
          </tr></thead><tbody>${[...data, ...bands, ...marks, ...annotations].map(row => html`<tr><th scope="row">${bdi(row.label)}</th><td>${bdi(row.category)}</td>
            <td>${bdi(row.start)}</td><td>${bdi(row.end)}</td></tr>`)}</tbody></table>`;
          if (this.table === 'hidden') return html`<div class="sr-only">${table}</div>`;
          return html`<details part="table-disclosure"><summary part="table-summary">${this.localize('chartData')}</summary>
            ${table}</details>`;
        })}` : html`<p part="summary empty" tabindex="-1">${this.localize('noData')}</p>`}
      ${LyraTimeStrip.ownedCollectionProperties.some(name => publicCollectionTruncation(this, name))
        ? html`<p part="limit" role="note">${this.localize('chartInputLimit')}</p>` : nothing}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-time-strip': LyraTimeStrip;
  }
}
