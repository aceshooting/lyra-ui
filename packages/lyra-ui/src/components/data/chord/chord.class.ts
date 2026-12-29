import { declaredDefaultConverter } from '../../../internal/converters.js';
import { nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { ChartLabelHeight } from '../../../internal/chart-label-height.js';
import { formatCallerChartValue } from '../../../internal/chart-number-format.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { type SvgChartOptions, SvgChartInteraction, svgChartColor, type SvgChartPlotSize } from '../../../internal/svg-chart.js';
import { svgChartStyles } from '../../../internal/svg-chart.styles.js';
import { layoutChord, type ChordArc, type ChordLayoutResult, type ChordRibbon, type LyraChordEntity } from './chord-layout.js';
import { styles } from './chord.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartTableName, LYRA_DEFAULT_chartTableSource, LYRA_DEFAULT_chartTableTarget, LYRA_DEFAULT_chartTableValue, LYRA_DEFAULT_chartTotalsCaption, LYRA_DEFAULT_chartValuesTooSmall, LYRA_DEFAULT_chordPairLabel } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chart, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartTotal, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraChordEntity } from './chord-layout.js';

/** The plotted entity or undirected pair activated by pointer or keyboard. */
export type LyraChordDatum =
  | { kind: 'entity'; id: string; label: string; value: number }
  | { kind: 'ribbon'; source: string; target: string; value: number };

export interface LyraChordEventMap {
  'lr-datum-activate': CustomEvent<LyraChordDatum>;
}

/** Plot size in CSS pixels until the rendered plot is measured. */
const FALLBACK_SIZE = { width: 328, height: 328 } as const;
const ARC_BAND = 13;
const LABEL_GAP = 7;
const EDGE_GAP = 4;
const MIN_LABELLED_RADIUS = 48;
/** Label box height at the default type scale; a taller rendered label line replaces it. */
const LABEL_HEIGHT = 18;
const LABEL_WIDTH = 52;

interface ChordRadii {
  readonly inner: number;
  readonly outer: number;
  /** Where entity labels are placed, or null when the plot is too small for them. */
  readonly label: number | null;
}

/** Fits the circle into the measured plot, keeping room for entity labels while they fit. */
function chordRadii({ width, height }: SvgChartPlotSize): ChordRadii {
  const half = Math.min(width, height) / 2;
  const labelled = half - ARC_BAND - LABEL_GAP - LABEL_WIDTH - EDGE_GAP;
  if (labelled >= MIN_LABELLED_RADIUS) {
    return { inner: labelled, outer: labelled + ARC_BAND, label: labelled + ARC_BAND + LABEL_GAP };
  }
  const inner = Math.max(1, half - ARC_BAND - EDGE_GAP);
  return { inner, outer: inner + ARC_BAND, label: null };
}

interface LabelBox {
  width: number;
  x: number;
  y: number;
}

function point(angle: number, radius: number, rtl: boolean): readonly [number, number] {
  return [(rtl ? -1 : 1) * radius * Math.sin(angle), -radius * Math.cos(angle)];
}

function pointText(angle: number, radius: number, rtl: boolean): string {
  return point(angle, radius, rtl).join(' ');
}

function arcTo(start: number, end: number, radius: number, rtl: boolean): string {
  const large = Math.abs(end - start) > Math.PI ? 1 : 0;
  const sweep = (end > start) !== rtl ? 1 : 0;
  return `A ${radius} ${radius} 0 ${large} ${sweep} ${pointText(end, radius, rtl)}`;
}

function arcMarkId(id: string): string {
  return `entity:${id}`;
}

function ribbonMarkId(source: string, target: string): string {
  return `ribbon:${JSON.stringify(source < target ? [source, target] : [target, source])}`;
}

/**
 * A peer-free SVG chord chart for symmetric co-occurrence data. The arc of an entity represents
 * its total weight. Each positive unordered pair contributes one ribbon, including self-pairs.
 * Hovering or focusing an entity emphasizes its ribbons; hovering or focusing a ribbon emphasizes that
 * ribbon. Either way, the other ribbons are muted. Mirrored weights may differ by a relative
 * tolerance of 1e-9 to absorb floating-point rounding. A later change into an error state is
 * announced.
 *
 * The plot fills the host's inline size, and its coordinate system follows the rendered size, so
 * entity labels keep their token font size at any width. Label boxes grow with the rendered label
 * line, such as under an enlarged root font size. Labels are omitted when the circle would
 * otherwise become too small; the legend and data table still name every entity.
 *
 * @customElement lr-chord
 * @renderController SvgChartInteraction
 * @event lr-datum-activate - An entity or ribbon was clicked or activated with Enter or Space.
 *   Entity details contain `kind: 'entity'`, `id`, `label`, and `value`. Ribbon details contain
 *   `kind: 'ribbon'`, `source`, `target`, and `value`.
 * @csspart base - The chart container.
 * @csspart plot - The SVG chart.
 * @csspart description - The accessible chart description.
 * @csspart entity - An interactive arc around the ribbon plot.
 * @csspart entity-label - The adjacent entity label when space permits.
 * @csspart ribbon - An interactive pair ribbon.
 * @csspart tooltip - The hovered or focused item’s formatted details.
 * @csspart legend - The key for the entities in the plot.
 * @csspart legend-item - An entry in the key.
 * @csspart legend-swatch - An entry’s color marker.
 * @csspart legend-label - An entry’s name.
 * @csspart data-table - The chart data table.
 * @csspart data-table-toggle - The data table disclosure button.
 * @csspart empty - Shown when no positive weights are available.
 * @csspart loading - Shown while loading is set.
 * @csspart error - Shown for malformed or over-limit input.
 * @csspart limit - Shown when a positive pair cannot be represented in the plot.
 * @cssprop [--lr-chord-label-max-size=100%] - Maximum inline size of a plot label within its available space.
 * @cssprop [--lr-chord-height=clamp(var(--lr-size-16rem), 100cqi, var(--lr-size-30rem))] - Block size of the plot.
 * @status experimental
 * @since 32.0.0
 */
export class LyraChord extends LyraElement<LyraChordEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chart: LYRA_DEFAULT_chart,
    chartData: LYRA_DEFAULT_chartData,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    chartLegend: LYRA_DEFAULT_chartLegend,
    chartTableName: LYRA_DEFAULT_chartTableName,
    chartTableSource: LYRA_DEFAULT_chartTableSource,
    chartTableTarget: LYRA_DEFAULT_chartTableTarget,
    chartTableValue: LYRA_DEFAULT_chartTableValue,
    chartTotal: LYRA_DEFAULT_chartTotal,
    chartTotalsCaption: LYRA_DEFAULT_chartTotalsCaption,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    chartValuesTooSmall: LYRA_DEFAULT_chartValuesTooSmall,
    chordPairLabel: LYRA_DEFAULT_chordPairLabel,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['entities', 'matrix']);

  static override styles = [LyraElement.styles, svgChartStyles, styles];

  /** Entities in matrix order, up to 32, with unique IDs. Assign a new array to update them. */
  @property({ attribute: false }) entities: readonly LyraChordEntity[] = [];

  /**
   * Square symmetric matrix of nonnegative finite weights. Mirrored cells may differ by a relative
   * tolerance of 1e-9; the cell above the diagonal is used. Assign a new array to update it.
   */
  @property({ attribute: false }) matrix: readonly (readonly number[])[] = [];

  /** Accessible chart name. A host `aria-label` takes precedence. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Accessible chart description. */
  @property({ converter: declaredDefaultConverter('') }) description = '';

  /** Shows the localized loading state. */
  @property({ type: Boolean, reflect: true }) loading = false;

  /** Displays the data table, or starts it expanded when the toggle is enabled. */
  @property({ type: Boolean, attribute: 'with-data-table', reflect: true }) withDataTable = false;

  /** Shows a button for expanding and collapsing the data table. */
  @property({ type: Boolean, attribute: 'data-table-toggle', reflect: true }) dataTableToggle = false;

  /** Omits the built-in entity legend. Arc colors, tooltips, keyboard navigation and data tables stay intact. */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;

  /** Formats numeric values in the table and details. Defaults to locale-aware formatting. */
  @property({ attribute: false }) valueFormatter?: (value: number) => string;

  private readonly chart = new SvgChartInteraction(this, {
    measure: FALLBACK_SIZE,
    announcer: new AnnouncementSinkController(this, { eager: ['assertive'] }),
  });
  private readonly labelHeight = new ChartLabelHeight(this, '[part="entity-label"]', LABEL_HEIGHT);
  private ribbonOwnerId?: string;
  private memo?: {
    entities: readonly LyraChordEntity[];
    matrix: readonly (readonly number[])[];
    layout: ChordLayoutResult;
    byId: ReadonlyMap<string, number>;
    incident: ReadonlyMap<string, readonly number[]>;
  };

  private resolveView() {
    if (this.memo && this.memo.entities === this.entities && this.memo.matrix === this.matrix) return this.memo;
    const layout = layoutChord(this.entities, this.matrix);
    const byId = new Map(layout.arcs.map((arc, index) => [arc.id, index] as const));
    const incident = new Map<string, number[]>();
    layout.ribbons.forEach(({ source, target }, index) => {
      for (const id of source === target ? [source] : [source, target]) {
        const indices = incident.get(id) ?? [];
        indices.push(index);
        incident.set(id, indices);
      }
    });
    this.memo = { entities: this.entities, matrix: this.matrix, layout, byId, incident };
    return this.memo;
  }

  private navigate(view: NonNullable<LyraChord['memo']>, index: number, key: string): number {
    const { layout: { arcs, ribbons }, byId, incident } = view;
    const ribbon = ribbons[index];
    if (ribbon) {
      const previousOwner = this.ribbonOwnerId;
      const owner = previousOwner && (ribbon.source === previousOwner || ribbon.target === previousOwner)
        ? previousOwner : ribbon.source;
      if (key === 'ArrowUp') return ribbons.length + byId.get(owner)!;
      const siblings = incident.get(owner)!;
      const next = resolveListMove(key, {
        count: siblings.length, current: siblings.indexOf(index), orientation: 'horizontal', wrap: false, clamp: true,
      });
      return next === null ? index : siblings[next]!;
    }
    const arcIndex = index - ribbons.length;
    const arc = arcs[arcIndex];
    if (key === 'ArrowDown' && arc) {
      this.ribbonOwnerId = arc.id;
      return incident.get(arc.id)?.[0] ?? index;
    }
    const next = resolveListMove(key, {
      count: arcs.length, current: arcIndex, orientation: 'horizontal', wrap: false, clamp: true,
    });
    return next === null ? index : ribbons.length + next;
  }

  private arcShape(arc: ChordArc, radii: ChordRadii, rtl: boolean, labels: LabelBox[]): TemplateResult {
    const { startAngle, endAngle, label, index } = arc;
    const { inner, outer } = radii;
    const path = `M ${pointText(startAngle, outer, rtl)}
      ${arcTo(startAngle, endAngle, outer, rtl)} L ${pointText(endAngle, inner, rtl)}
      ${arcTo(endAngle, startAngle, inner, rtl)} Z`;
    const [x, y] = point((startAngle + endAngle) / 2, radii.label ?? outer, rtl);
    const side = x > 22 ? 'after' : x < -22 ? 'before' : 'center';
    const halfWidth = this.chart.plotSize.width / 2 - EDGE_GAP;
    const width = side === 'center' ? 2 * (halfWidth - Math.abs(x)) : halfWidth - Math.abs(x);
    const left = x - (side === 'before' ? width : side === 'center' ? width / 2 : 0);
    const height = this.labelHeight.value;
    const top = y - height / 2;
    const fits = label && radii.label !== null && endAngle - startAngle >= 0.15 && !labels.some(box =>
      box.x < left + width && left < box.x + box.width && Math.abs(box.y - top) < height
    );
    if (fits) labels.push({ x: left, y: top, width });
    const align = side === 'center' ? 'center' : (side === 'after') !== rtl ? 'start' : 'end';
    return svg`<path class="arc-shape" d=${path} aria-hidden="true"
      style=${styleMap({ '--_lr-chord-mark-color': svgChartColor(index) })}></path>${fits
      ? svg`<foreignObject class="entity-label-box" x=${left} y=${top} width=${width}
          height=${height} aria-hidden="true"><div part="entity-label" data-align=${align}>${label}</div></foreignObject>`
      : nothing}`;
  }

  private ribbonShape(ribbon: ChordRibbon, radius: number, rtl: boolean): TemplateResult {
    const { sourceStartAngle, sourceEndAngle, targetStartAngle, targetEndAngle } = ribbon;
    const path = `M ${pointText(sourceStartAngle, radius, rtl)} ${arcTo(sourceStartAngle, sourceEndAngle, radius, rtl)}
      Q 0 0 ${pointText(targetStartAngle, radius, rtl)} ${arcTo(targetStartAngle, targetEndAngle, radius, rtl)}
      Q 0 0 ${pointText(sourceStartAngle, radius, rtl)} Z`;
    return svg`<path class="ribbon-shape" d=${path} aria-hidden="true"
      style=${styleMap({ '--_lr-chord-mark-color': svgChartColor(ribbon.sourceIndex) })}></path>`;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.chart.prepareProjection(changed);
  }

  override render(): TemplateResult {
    return this.chart.renderProjection(() => this.projectChart());
  }

  private projectChart(): SvgChartOptions {
    const view = this.loading ? undefined : this.resolveView();
    const arcs = view?.layout.arcs ?? [];
    const ribbons = view?.layout.ribbons ?? [];
    const rtl = this.effectiveDirection === 'rtl';
    const locale = this.effectiveLocale;
    const format = (value: number) => formatCallerChartValue(this.valueFormatter, value, locale);
    const size = this.chart.plotSize;
    const radii = chordRadii(size);
    const labelValue = (label: string, value: string) => this.localize('chartValueLabel', undefined, { label, value });
    const labelBoxes: LabelBox[] = [];
    const pairs = ribbons.map(ribbon => {
      const { source, target, value } = ribbon;
      const sourceLabel = arcs[view!.byId.get(source)!]!.label;
      const targetLabel = arcs[view!.byId.get(target)!]!.label;
      const valueText = format(value);
      const id = ribbonMarkId(source, target);
      return {
        mark: {
          id,
          part: 'ribbon',
          label: labelValue(this.localize('chordPairLabel', undefined, { source: sourceLabel, target: targetLabel }), valueText),
          highlightWhen: [id, arcMarkId(source), arcMarkId(target)],
          shape: this.ribbonShape(ribbon, radii.inner, rtl),
        },
        row: [sourceLabel, targetLabel, valueText],
      };
    });
    const entities = arcs.map(arc => ({
      id: arcMarkId(arc.id),
      part: 'entity',
      label: labelValue(arc.label, format(arc.value)),
      shape: this.arcShape(arc, radii, rtl, labelBoxes),
    }));
    const status = view?.layout.status;
    const collectionTruncated = publicCollectionTruncation(this, 'entities') || publicCollectionTruncation(this, 'matrix');
    const name = hostAriaLabel(this) ?? normalizeLabel(this.label) ?? this.localize('chart');
    return {
      name,
      description: normalizeLabel(this.description) ?? '',
      status: this.loading
        ? { part: 'loading', text: this.localize('loading') }
        : status === 'limit' || collectionTruncated
        ? { part: 'error', text: this.localize('chartInputLimit') }
        : status === 'invalid'
        ? { part: 'error', text: this.localize('valueInvalid') }
        : arcs.length === 0
        ? { part: 'empty', text: this.localize('noData') }
        : undefined,
      notice: view?.layout.truncated && status === 'ready' && !collectionTruncated
        ? this.localize('chartValuesTooSmall')
        : undefined,
      viewBox: `${-size.width / 2} ${-size.height / 2} ${size.width} ${size.height}`,
      initialId: entities[0]?.id,
      marks: [...pairs.map(pair => pair.mark), ...entities],
      legend: this.withoutLegend
        ? undefined
        : arcs.map(({ label, index }) => ({ label, color: svgChartColor(index) })),
      legendLabel: this.localize('chartLegend'),
      tableLabel: this.localize('chartData'),
      headers: [this.localize('chartTableSource'), this.localize('chartTableTarget'), this.localize('chartTableValue')],
      rows: pairs.map(pair => pair.row),
      totals: {
        caption: this.localize('chartTotalsCaption', undefined, { name }),
        headers: [this.localize('chartTableName'), this.localize('chartTotal')],
        rows: (view?.layout.totals ?? []).map(entity => [entity.label, format(entity.value)]),
      },
      withDataTable: this.withDataTable,
      dataTableToggle: this.dataTableToggle,
      rtl,
      navigate: view ? (index, key) => this.navigate(view, index, key) : undefined,
      activate: index => {
        const ribbon = ribbons[index];
        const arc = arcs[index - ribbons.length];
        if (ribbon) {
          const { source, target, value } = ribbon;
          this.emit('lr-datum-activate', { kind: 'ribbon', source, target, value });
        } else if (arc) {
          const { id, label, value } = arc;
          this.emit('lr-datum-activate', { kind: 'entity', id, label, value });
        }
      },
    };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-chord': LyraChord;
  }
}
