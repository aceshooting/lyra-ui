import { nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { ChartLabelHeight } from '../../../internal/chart-label-height.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { formatCallerChartValue } from '../../../internal/chart-number-format.js';
import { projectChoroplethNoData } from '../../../internal/choropleth-no-data.js';
import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { SvgChartInteraction, svgChartColor, type SvgChartOptions } from '../../../internal/svg-chart.js';
import { svgChartStyles } from '../../../internal/svg-chart.styles.js';
import { decodeChoroplethGeometry, type ChoroplethRegion } from './choropleth-geometry.js';
import {
  colorChoropleth,
  fitChoroplethGeometry,
  projectChoropleth,
  type ChoroplethGeometryFit,
  type ChoroplethLayoutResult,
  type ChoroplethMark,
  type ChoroplethProjection,
  type LyraChoroplethPalette,
  type LyraChoroplethProjection,
} from './choropleth-layout.js';
import { styles } from './choropleth.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartTableName, LYRA_DEFAULT_chartTableValue, LYRA_DEFAULT_chartValuesTooSmall, LYRA_DEFAULT_choroplethInvalidGeometry } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_loading, LYRA_DEFAULT_map, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraChoroplethPalette, LyraChoroplethProjection } from './choropleth-layout.js';

/** The paint and caption for a region without a finite numeric value. */
export interface LyraChoroplethNoData {
  readonly color?: string;
  readonly strokeColor?: string;
  readonly label?: string;
}

/** The activated region. A missing numeric value is reported as null. */
export interface LyraChoroplethDatum {
  id: string;
  label: string;
  value: number | null;
}

export interface LyraChoroplethEventMap {
  'lr-datum-activate': CustomEvent<LyraChoroplethDatum>;
}

/** Plot size in CSS pixels until the rendered plot is measured. */
const FALLBACK_SIZE = { width: 320, height: 200 } as const;
/** Label box height at the default type scale; a taller rendered label line replaces it. */
const LABEL_HEIGHT = 18;
/** Narrower interior spans would show only padding or an ellipsis, while still blocking labels nearby. */
const MIN_LABEL_WIDTH = 28;
const MISSING_COLOR = 'var(--lr-color-no-data)';
type LabelBox = [left: number, top: number, width: number];

function regionColor(position: number, palette: LyraChoroplethPalette): string {
  if (palette === 'diverging') {
    const endpoint = svgChartColor(position < 0.5 ? 0 : 1);
    return `color-mix(in oklab, ${endpoint} ${Math.abs(position - 0.5) * 200}%, var(--lr-color-surface-raised))`;
  }
  return `color-mix(in oklab, ${svgChartColor(0)} ${18 + position * 82}%, var(--lr-color-surface))`;
}

/**
 * A peer-free SVG choropleth for caller-supplied GeoJSON or TopoJSON. Regions take a sequential
 * or diverging color from their numeric properties. Keyboard navigation follows source order.
 * Malformed or over-limit geography displays a localized notice. Coordinates must be longitude
 * and latitude, so projected TopoJSON (for example, meters) is rejected as invalid geometry, as is
 * geometry with no drawable area. A region whose polygons have no drawable area while others do
 * stays in the data table, with a notice. Features with null, point, or line geometry, and
 * features whose ID exceeds 1,024 UTF-16 code units, are skipped but still count toward the
 * feature limit. Longer labels are truncated. A later change into an error state is announced.
 *
 * The plot fills the host's inline size, and its coordinate system follows the rendered size, so
 * region labels keep their token font size at any width. Label boxes grow with the rendered label
 * line, such as under an enlarged root font size, and a region whose interior is too narrow for any
 * text has no label.
 *
 * @customElement lr-choropleth
 * @renderController SvgChartInteraction
 * @event lr-datum-activate - A region was clicked or activated with Enter or Space.
 *   Detail contains its `id`, `label`, and `value` (null for missing data).
 * @csspart base - The map container.
 * @csspart plot - The SVG map.
 * @csspart description - The accessible map description.
 * @csspart region - An interactive region.
 * @csspart region-label - A region label where the map has sufficient room.
 * @csspart tooltip - The hovered or focused region’s formatted details.
 * @csspart legend - The scale key and missing-data swatch. Absent while `withoutLegend` is set.
 * @csspart legend-item - An entry in the key.
 * @csspart legend-swatch - An entry’s color marker.
 * @csspart legend-label - An entry’s value or caption.
 * @csspart data-table - The region data table.
 * @csspart data-table-toggle - The data table disclosure button.
 * @csspart empty - Shown when the map has no regions.
 * @csspart loading - Shown while loading is set.
 * @csspart error - Shown for malformed or over-limit geography.
 * @csspart limit - Shown when a region has no drawable area.
 * @cssprop [--lr-choropleth-label-max-size=100%] - Maximum inline size of a plot label within its available space.
 * @cssprop [--lr-choropleth-height=clamp(var(--lr-size-12rem), 62.5cqi, var(--lr-size-30rem))] - Block size of the plot.
 * @status experimental
 * @since 32.0.0
 */
export class LyraChoropleth extends LyraElement<LyraChoroplethEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chartData: LYRA_DEFAULT_chartData,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    chartLegend: LYRA_DEFAULT_chartLegend,
    chartTableName: LYRA_DEFAULT_chartTableName,
    chartTableValue: LYRA_DEFAULT_chartTableValue,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    chartValuesTooSmall: LYRA_DEFAULT_chartValuesTooSmall,
    choroplethInvalidGeometry: LYRA_DEFAULT_choroplethInvalidGeometry,
    loading: LYRA_DEFAULT_loading,
    map: LYRA_DEFAULT_map,
    noData: LYRA_DEFAULT_noData,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, svgChartStyles, styles];

  /** Parsed geography object. Assign a new object to publish geometry changes. */
  @property({ attribute: false }) geography: unknown;

  /** Feature property containing the numeric value. Changing it reads the current geography again.
   *  Removing the attribute restores `value`. */
  @property({ converter: declaredDefaultConverter('value') }) field = 'value';

  /** Feature property containing the region label. Changing it reads the current geography again.
   *  Removing the attribute restores `name`. */
  @property({ attribute: 'label-field', converter: declaredDefaultConverter('name') }) labelField = 'name';

  /**
   * Name of the one TopoJSON object to draw, such as `'countries'` when a topology also holds an
   * overlapping `'land'` object. The default empty string draws every object. An unknown name
   * shows the empty state. GeoJSON input ignores it.
   */
  @property({ converter: declaredDefaultConverter('') }) object = '';

  /** Projection used to fit the geography into the plot. An unsupported or removed attribute reads as `equirectangular`. */
  @property({ converter: literalSetConverter(['equirectangular', 'mercator'], 'equirectangular') })
  projection: LyraChoroplethProjection = 'equirectangular';

  /** Numeric color scale. Use a diverging palette to center the scale on zero. An unsupported or
   *  removed attribute reads as `sequential`. */
  @property({ converter: literalSetConverter(['sequential', 'diverging'], 'sequential') })
  palette: LyraChoroplethPalette = 'sequential';

  /** Optional paint and caption overrides for regions whose value is missing. */
  @property({ attribute: false }) noData?: LyraChoroplethNoData;

  /** Accessible map name. A host `aria-label` takes precedence. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Accessible map description. */
  @property({ converter: declaredDefaultConverter('') }) description = '';

  /** Shows the localized loading state. */
  @property({ type: Boolean, reflect: true }) loading = false;

  /** Displays the data table, or starts it expanded when the toggle is enabled. */
  @property({ type: Boolean, attribute: 'with-data-table', reflect: true }) withDataTable = false;

  /** Shows a button for expanding and collapsing the data table. */
  @property({ type: Boolean, attribute: 'data-table-toggle', reflect: true }) dataTableToggle = false;

  /** Omits the built-in scale legend and missing-data swatch. Region colors, tooltips, keyboard navigation and the data table stay intact. */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;

  /** Formats numeric values in the details, table, and scale key. Defaults to locale-aware formatting. */
  @property({ attribute: false }) valueFormatter?: (value: number) => string;

  private readonly chart = new SvgChartInteraction(this, {
    measure: FALLBACK_SIZE,
    announcer: new AnnouncementSinkController(this, { eager: ['assertive'] }),
  });
  private readonly labelHeight = new ChartLabelHeight(this, '[part="region-label"]', LABEL_HEIGHT);
  private decoded?: {
    input: unknown;
    field: string;
    labelField: string;
    object: string;
    value: ReturnType<typeof decodeChoroplethGeometry>;
  };
  private projected?: {
    regions: readonly ChoroplethRegion[];
    projection: LyraChoroplethProjection;
    value: ChoroplethProjection;
  };
  private fittedGeometry?: {
    projected: ChoroplethProjection;
    width: number;
    height: number;
    value: ChoroplethGeometryFit;
    labels?: { height: number; boxes: (LabelBox | undefined)[] };
  };
  private colored?: {
    fitted: ChoroplethGeometryFit;
    palette: LyraChoroplethPalette;
    value: ChoroplethLayoutResult;
  };
  private missing?: { input: unknown; value?: LyraChoroplethNoData };

  private decode(): ReturnType<typeof decodeChoroplethGeometry> {
    const { geography, field, labelField, object } = this;
    const memo = this.decoded;
    if (memo && memo.input === geography && memo.field === field && memo.labelField === labelField &&
      memo.object === object) return memo.value;
    const value = decodeChoroplethGeometry(geography, field, labelField, object);
    this.decoded = { input: geography, field, labelField, object, value };
    return value;
  }

  /** Projects once per geography and projection; a resize refits paths, while a palette change reuses fitted geometry. */
  private project(regions: readonly ChoroplethRegion[], palette: LyraChoroplethPalette): ChoroplethLayoutResult {
    const projection = this.projection === 'mercator' ? 'mercator' : 'equirectangular';
    if (this.projected?.regions !== regions || this.projected.projection !== projection) {
      this.projected = { regions, projection, value: projectChoropleth(regions, projection) };
    }
    const projected = this.projected.value;
    const { width, height } = this.chart.plotSize;
    let fitted = this.fittedGeometry;
    if (!fitted || fitted.projected !== projected || fitted.width !== width || fitted.height !== height) {
      fitted = { projected, width, height, value: fitChoroplethGeometry(projected, width, height) };
      this.fittedGeometry = fitted;
    }
    const colored = this.colored;
    if (colored && colored.fitted === fitted.value && colored.palette === palette) return colored.value;
    const value = colorChoropleth(fitted.value, palette);
    this.colored = { fitted: fitted.value, palette, value };
    return value;
  }

  private missingStyle(): LyraChoroplethNoData | undefined {
    const input = this.noData;
    if (this.missing?.input === input) return this.missing?.value;
    const value = projectChoroplethNoData(input);
    this.missing = { input, value };
    return value;
  }

  /** Recoloring keeps the fitted regions in order. Only a new fit or line height changes collisions. */
  private labelBoxes(height: number): readonly (LabelBox | undefined)[] {
    const fit = this.fittedGeometry;
    if (!fit) return [];
    if (fit.labels?.height === height) return fit.labels.boxes;
    const placed: LabelBox[] = [];
    const boxes = fit.value.regions.map(({ label, labelX, labelY, labelWidth }) => {
      if (!label || labelWidth < MIN_LABEL_WIDTH || labelX === null || labelY === null) return undefined;
      const x = Math.max(0, Math.min(fit.width - labelWidth, labelX - labelWidth / 2));
      const y = Math.max(0, Math.min(fit.height - height, labelY - height / 2));
      if (placed.some(([left, top, width]) => left < x + labelWidth && x < left + width && Math.abs(top - y) < height)) return undefined;
      const box: LabelBox = [x, y, labelWidth];
      placed.push(box);
      return box;
    });
    fit.labels = { height, boxes };
    return boxes;
  }

  private regionShape(region: ChoroplethMark, fill: string, stroke: string | undefined, box: LabelBox | undefined): TemplateResult {
    const { path, label } = region;
    return svg`<path class="region-shape" d=${path} fill-rule="nonzero" aria-hidden="true"
      ?data-missing=${region.value === null}
      style=${styleMap({
        '--_lr-choropleth-fill': fill,
        '--_lr-choropleth-stroke': stroke ?? 'var(--lr-color-border)',
      })}
    ></path>${box
      ? svg`<foreignObject class="region-label-box" x=${box[0]} y=${box[1]} width=${box[2]}
          height=${this.labelHeight.value} aria-hidden="true"><div part="region-label">${label}</div></foreignObject>`
      : nothing}`;
  }

  private chartStatus(
    decoded: ReturnType<typeof decodeChoroplethGeometry> | undefined,
    layout: ChoroplethLayoutResult | undefined,
  ): SvgChartOptions['status'] {
    if (this.loading || !decoded) return { part: 'loading', text: this.localize('loading') };
    if (decoded.status === 'invalid' || layout?.invalid) return { part: 'error', text: this.localize('choroplethInvalidGeometry') };
    if (decoded.status === 'limit') return { part: 'error', text: this.localize('chartInputLimit') };
    if (!layout?.regions.length) return { part: 'empty', text: this.localize('noData') };
    return undefined;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.chart.prepareProjection(changed);
  }

  override render(): TemplateResult {
    return this.chart.renderProjection(() => this.projectChart());
  }

  private projectChart(): SvgChartOptions {
    // A loading map shows only its status, so its geography is decoded once loading ends.
    const decoded = this.loading ? undefined : this.decode();
    const palette = this.palette === 'diverging' ? 'diverging' : 'sequential';
    const layout = decoded?.status === 'ready' ? this.project(decoded.regions, palette) : undefined;
    const regions = layout?.regions ?? [];
    const missing = this.missingStyle();
    const missingText = missing?.label ?? this.localize('noData');
    const missingColor = missing?.color ?? MISSING_COLOR;
    const locale = this.effectiveLocale;
    const format = (value: number) => formatCallerChartValue(this.valueFormatter, value, locale);
    const labels = layout ? this.labelBoxes(this.labelHeight.value) : [];
    const plotted = regions.map((region, index) => {
      const formatted = region.value === null ? missingText : format(region.value);
      const fill = region.position === null ? missingColor : regionColor(region.position, palette);
      return {
        mark: {
          id: region.id,
          part: 'region',
          label: this.localize('chartValueLabel', undefined, { label: region.label, value: formatted }),
          shape: this.regionShape(region, fill, region.value === null ? missing?.strokeColor : undefined, labels[index]),
        },
        row: [region.label, formatted],
      };
    });
    const legend = this.withoutLegend
      ? undefined
      : layout?.stops.map(({ offset, value }) => ({ label: format(value), color: regionColor(offset, palette) })) ?? [];
    if (legend && regions.some(region => region.value === null)) legend.push({ label: missingText, color: missingColor });
    const status = this.chartStatus(decoded, layout);
    // Regions without drawable area keep their source-order row in the table.
    const omitted = new Set(layout?.omitted);
    const rows: string[][] = [];
    if (!status && layout && decoded) {
      let next = 0;
      for (const region of decoded.regions) {
        if (!omitted.has(region)) {
          const entry = plotted[next++];
          if (entry) rows.push(entry.row);
        } else {
          const value = region.value !== null && Number.isFinite(region.value) ? format(region.value) : missingText;
          rows.push([region.label, value]);
        }
      }
    }
    return {
      name: hostAriaLabel(this) ?? normalizeLabel(this.label) ?? this.localize('map'),
      description: normalizeLabel(this.description) ?? '',
      status,
      notice: omitted.size && !status ? this.localize('chartValuesTooSmall') : undefined,
      viewBox: `0 0 ${this.chart.plotSize.width} ${this.chart.plotSize.height}`,
      marks: plotted.map(region => region.mark),
      legend,
      legendLabel: this.localize('chartLegend'),
      tableLabel: this.localize('chartData'),
      headers: [this.localize('chartTableName'), this.localize('chartTableValue')],
      rows,
      withDataTable: this.withDataTable,
      dataTableToggle: this.dataTableToggle,
      rtl: this.effectiveDirection === 'rtl',
      activate: index => {
        const region = regions[index];
        if (region) {
          const { id, label, value } = region;
          this.emit('lr-datum-activate', { id, label, value });
        }
      },
    };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-choropleth': LyraChoropleth;
  }
}
