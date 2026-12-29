import { declaredDefaultConverter } from '../../../internal/converters.js';
import { nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { ChartLabelHeight } from '../../../internal/chart-label-height.js';
import { formatCallerChartValue } from '../../../internal/chart-number-format.js';
import { FORCED_COLOR_ENCODINGS, forcedColorEncoding, renderForcedColorPattern } from '../../../internal/forced-color-chart.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { SvgChartInteraction, svgChartColor, type SvgChartOptions } from '../../../internal/svg-chart.js';
import { svgChartStyles } from '../../../internal/svg-chart.styles.js';
import { layoutTreemap, type LyraTreemapNode, type TreemapRect } from './treemap-layout.js';
import { styles } from './treemap.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartTableName, LYRA_DEFAULT_chartTableValue, LYRA_DEFAULT_chartValuesTooSmall, LYRA_DEFAULT_treemapTileLabel } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_accessibleLabelSeparator, LYRA_DEFAULT_chart, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraTreemapNode } from './treemap-layout.js';

export interface LyraTreemapEventMap {
  'lr-datum-activate': CustomEvent<{ id: string; label: string; value: number }>;
}

/** Plot size in CSS pixels until the rendered plot is measured. */
const FALLBACK_WIDTH = 320;
const FALLBACK_HEIGHT = 200;
const MAX_RENDERED_TILES = 1000;
/** Tile label height at the default type scale, before a label is measured. */
const LABEL_HEIGHT = 18;
/** Branch header height and minimum labelled tile width, as multiples of the label height. */
const HEADER_SCALE = 22 / LABEL_HEIGHT;
const LABEL_WIDTH_SCALE = 2;

interface Tile extends TreemapRect {
  readonly top: number;
  readonly tileHeight: number;
  readonly contentHeight: number;
  readonly color: string;
  readonly encodingIndex: number;
  /** Index of this tile's entry in the data table. */
  readonly row: number;
}

interface TreemapRow {
  readonly value: number;
  /** Labels from the top-level ancestor to this node. */
  readonly path: readonly string[];
}

interface TreemapView {
  readonly nodes: readonly LyraTreemapNode[];
  readonly width: number;
  readonly height: number;
  readonly labelHeight: number;
  readonly tiles: readonly Tile[];
  readonly rows: readonly TreemapRow[];
  readonly byId: ReadonlyMap<string, number>;
  readonly children: ReadonlyMap<string | null, readonly number[]>;
  readonly truncated: boolean;
  readonly tooSmall: boolean;
  readonly invalid: boolean;
}

/**
 * Keeps at most `limit` rectangles, level by level and largest first within a level, so every
 * top-level category survives a cap before any descendant is considered. A kept rectangle's
 * parent is always kept, and the parent-first order of the input is preserved.
 */
function capFairly(rects: readonly TreemapRect[], limit: number): readonly TreemapRect[] {
  if (rects.length <= limit) return rects;
  const levels: TreemapRect[][] = [];
  for (const rect of rects) (levels[rect.depth] ??= []).push(rect);
  const kept = new Set<string>();
  for (const level of levels) {
    for (const rect of [...level].sort((a, b) => b.value - a.value)) {
      if (kept.size >= limit) break;
      if (rect.parentId === null || kept.has(rect.parentId)) kept.add(rect.id);
    }
  }
  return rects.filter(rect => kept.has(rect.id));
}

/**
 * A peer-free SVG treemap. Squarified rectangles show the relative values of the leaves.
 * A branch's value is the sum of its children and its header remains interactive above them.
 * Each top-level tile and its descendants share a legend color.
 *
 * A node whose label is missing, blank or not a string is named by its `id`.
 * Nodes with invalid values or repeated IDs are omitted with a localized `valueInvalid` notice
 * (an error status when no node remains); a zero-valued leaf is omitted silently. At most 1,000
 * tiles and table rows render, chosen level by level and largest first so every top-level
 * category remains, with a notice when the chart reaches an input or rendering limit. Values
 * too small to draw remain in the data table, with a separate notice.
 *
 * The plot fills the host's inline size, and its coordinate system follows the rendered size, so
 * tile labels keep their token font size at any width. Branch headers and the minimum labelled
 * tile size grow with the measured label height, so an enlarged type scale does not clip labels.
 *
 * @customElement lr-treemap
 * @renderController SvgChartInteraction
 * @event lr-datum-activate - A tile was clicked or activated with Enter or Space. Detail contains
 *   the node's `id`, `label`, and numeric `value` (the sum of the children for a branch). A chart
 *   removed from the document does not emit it.
 * @csspart base - The chart container.
 * @csspart plot - The SVG chart.
 * @csspart description - The accessible chart description.
 * @csspart tile - An interactive leaf tile or branch header.
 * @csspart tile-label - The label inside a tile when it has sufficient room.
 * @csspart tooltip - The hovered or focused tile's formatted details.
 * @csspart legend - The key for the top-level categories. Absent while `withoutLegend` is set.
 * @csspart legend-item - A category in the key.
 * @csspart legend-swatch - A category's color marker.
 * @csspart legend-label - A category's name.
 * @csspart data-table - The chart data table.
 * @csspart data-table-toggle - The data table disclosure button.
 * @csspart empty - Shown when no positive values are available.
 * @csspart loading - Shown while loading is set.
 * @csspart error - Shown when every supplied node is invalid.
 * @csspart limit - Shown when a data or rendering limit is reached.
 * @cssprop [--lr-treemap-height=clamp(var(--lr-size-12rem), 62.5cqi, var(--lr-size-30rem))] - Block size of the plot.
 * @status experimental
 * @since 32.0.0
 */
export class LyraTreemap extends LyraElement<LyraTreemapEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    accessibleLabelSeparator: LYRA_DEFAULT_accessibleLabelSeparator,
    chart: LYRA_DEFAULT_chart,
    chartData: LYRA_DEFAULT_chartData,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    chartLegend: LYRA_DEFAULT_chartLegend,
    chartTableName: LYRA_DEFAULT_chartTableName,
    chartTableValue: LYRA_DEFAULT_chartTableValue,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    chartValuesTooSmall: LYRA_DEFAULT_chartValuesTooSmall,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    treemapTileLabel: LYRA_DEFAULT_treemapTileLabel,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['nodes']);

  static override styles = [LyraElement.styles, svgChartStyles, styles];

  /** Ordered tree data. Positive finite leaves contribute area. Assign a new array to update it. */
  @property({ attribute: false }) nodes: readonly LyraTreemapNode[] = [];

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

  /** Omits the built-in category legend. Tile colors, tooltips, keyboard navigation and the data table stay intact. */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;

  /** Formats numeric values in the table and tile details. Defaults to locale-aware formatting. */
  @property({ attribute: false }) valueFormatter?: (value: number) => string;

  private readonly chart = new SvgChartInteraction(this, {
    measure: { width: FALLBACK_WIDTH, height: FALLBACK_HEIGHT },
    announcer: new AnnouncementSinkController(this, { eager: ['assertive'] }),
  });
  private readonly labelHeight = new ChartLabelHeight(this, '[part="tile-label"]', LABEL_HEIGHT);
  private memo?: TreemapView;
  private readonly textureId = nextId('treemap-pattern');

  override disconnectedCallback(): void {
    this.memo = undefined;
    super.disconnectedCallback();
  }

  private resolveView(): TreemapView {
    const { width, height } = this.chart.plotSize;
    const labelHeight = this.labelHeight.value;
    const memo = this.memo;
    if (memo && memo.nodes === this.nodes && memo.width === width && memo.height === height && memo.labelHeight === labelHeight) return memo;
    const headerHeight = labelHeight * HEADER_SCALE;
    let truncated = Boolean(publicCollectionTruncation(this, 'nodes'));
    let tooSmall = false;
    let invalid = false;
    const rects = layoutTreemap(this.nodes, width, height, reason => {
      if (reason === 'input') truncated = true;
      else if (reason === 'invalid') invalid = true;
      else tooSmall = true;
    });
    const kept = capFairly(rects, MAX_RENDERED_TILES);
    truncated ||= kept.length < rects.length;

    const tiles: Tile[] = [];
    const rows: TreemapRow[] = [];
    const paths = new Map<string, readonly string[]>();
    const byId = new Map<string, number>();
    const children = new Map<string | null, number[]>();
    const rendered: { rect: TreemapRect; row: number }[] = [];
    for (const rect of kept) {
      const parentPath = rect.parentId === null ? undefined : paths.get(rect.parentId);
      const path = parentPath ? [...parentPath, rect.label] : [rect.label];
      paths.set(rect.id, path);
      if (rect.width > 0 && rect.height > 0) rendered.push({ rect, row: rows.length });
      rows.push({ value: rect.value, path });
    }
    const branches = new Set(rendered.map(({ rect }) => rect.parentId));
    for (const { rect, row } of rendered) {
      const parentIndex = rect.parentId === null ? undefined : byId.get(rect.parentId);
      const parent = parentIndex === undefined ? undefined : tiles[parentIndex];
      // Fit the exact partition into the content below its parent's header. Each sibling keeps
      // the same share of the available content, and the headers remain separate pointer targets.
      const top = parent
        ? parent.top + parent.tileHeight + (rect.y - parent.y) / parent.height * parent.contentHeight
        : rect.y;
      const tileBlock = parent ? rect.height / parent.height * parent.contentHeight : rect.height;
      const tileHeight = branches.has(rect.id) ? Math.min(headerHeight, tileBlock * 0.3) : tileBlock;
      const siblings = children.get(rect.parentId) ?? [];
      const color = parent?.color ?? svgChartColor(siblings.length);
      const encodingIndex = parent?.encodingIndex ?? siblings.length % FORCED_COLOR_ENCODINGS.length;
      byId.set(rect.id, tiles.length);
      siblings.push(tiles.length);
      children.set(rect.parentId, siblings);
      tiles.push({ ...rect, top, tileHeight, contentHeight: tileBlock - tileHeight, color, encodingIndex, row });
    }
    this.memo = { nodes: this.nodes, width, height, labelHeight, tiles, rows, byId, children, truncated, tooSmall, invalid };
    return this.memo;
  }

  private navigate(view: TreemapView, index: number, key: string): number {
    const tile = view.tiles[index];
    if (!tile) return index;
    if (key === 'ArrowUp') return tile.parentId === null ? index : view.byId.get(tile.parentId) ?? index;
    if (key === 'ArrowDown') return view.children.get(tile.id)?.[0] ?? index;

    // Every tile is listed under its parent, so it has at least itself as a sibling.
    const siblings = view.children.get(tile.parentId)!;
    if (key === 'Home') return siblings[0]!;
    if (key === 'End') return siblings.at(-1)!;
    const next = siblings.indexOf(index) + (key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0);
    return siblings[next] ?? index;
  }

  private renderTile(tile: Tile, plotWidth: number, labelHeight: number, rtl: boolean): TemplateResult {
    const x = rtl ? plotWidth - tile.x - tile.width : tile.x;
    return svg`
      <rect
        class="tile-shape"
        ?data-branch=${tile.contentHeight > 0}
        x=${x}
        y=${tile.top}
        width=${tile.width}
        height=${tile.tileHeight}
        style=${styleMap({
          '--_lr-treemap-tile-color': tile.color,
          '--_lr-treemap-tile-texture': tile.encodingIndex ? `url(#${this.textureId}-${tile.encodingIndex})` : undefined,
        })}
        aria-hidden="true"
      ></rect>
      ${tile.width >= labelHeight * LABEL_WIDTH_SCALE && tile.tileHeight >= labelHeight && tile.label
        ? svg`<foreignObject
            class="tile-label-box"
            x=${x}
            y=${tile.top}
            width=${tile.width}
            height=${tile.tileHeight}
            aria-hidden="true"
          ><div part="tile-label">${tile.label}</div></foreignObject>`
        : nothing}
    `;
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
    const tiles = view?.tiles ?? [];
    const rows = view?.rows ?? [];
    const rtl = this.effectiveDirection === 'rtl';
    const locale = this.effectiveLocale;
    const values = rows.map(row => formatCallerChartValue(this.valueFormatter, row.value, locale));
    const separator = this.localize('accessibleLabelSeparator');
    const names = rows.map(({ path }) => path.length > 1
      ? this.localize('treemapTileLabel', undefined, {
        label: path.at(-1)!, level: this.formatLocaleNumber(path.length), parent: path.slice(0, -1).join(separator),
      })
      : path[0]!);
    return {
      name: hostAriaLabel(this) ?? normalizeLabel(this.label) ?? this.localize('chart'),
      description: normalizeLabel(this.description) ?? '',
      status: this.loading
        ? { part: 'loading', text: this.localize('loading') }
        : tiles.length === 0 && view?.invalid
        ? { part: 'error', text: this.localize('valueInvalid') }
        : tiles.length === 0
        ? { part: 'empty', text: this.localize('noData') }
        : undefined,
      notice: view?.truncated ? this.localize('chartInputLimit')
        // An all-invalid input already reads as the error status; a partial one keeps its tiles.
        : view?.invalid ? (tiles.length ? this.localize('valueInvalid') : undefined)
        : view?.tooSmall ? this.localize('chartValuesTooSmall') : undefined,
      viewBox: `0 0 ${view?.width ?? FALLBACK_WIDTH} ${view?.height ?? FALLBACK_HEIGHT}`,
      marks: tiles.map(tile => ({
        id: tile.id,
        part: 'tile',
        label: this.localize('chartValueLabel', undefined, { label: names[tile.row]!, value: values[tile.row]! }),
        shape: this.renderTile(tile, view!.width, view!.labelHeight, rtl),
      })),
      // Only drawn tiles reference a texture, so a loading, empty or error state defines none.
      plotDefinitions: tiles.length === 0 ? undefined : svg`<defs>${FORCED_COLOR_ENCODINGS.slice(1, view?.children.get(null)?.length).map((_, index) =>
        renderForcedColorPattern(`${this.textureId}-${index + 1}`, index + 1, 'Canvas', 'CanvasText'))}</defs>`,
      legend: this.withoutLegend
        ? undefined
        : view?.children.get(null)?.map(index => {
            const { label, color, encodingIndex } = tiles[index]!;
            return { label, color, encoding: forcedColorEncoding(encodingIndex).name };
          }),
      legendLabel: this.localize('chartLegend'),
      tableLabel: this.localize('chartData'),
      headers: [this.localize('chartTableName'), this.localize('chartTableValue')],
      rows: rows.map((_, index) => [names[index]!, values[index]!]),
      withDataTable: this.withDataTable,
      dataTableToggle: this.dataTableToggle,
      rtl,
      navigate: view ? (index, key) => this.navigate(view, index, key) : undefined,
      activate: index => {
        const tile = tiles[index];
        if (tile) {
          const { id, label, value } = tile;
          this.emit('lr-datum-activate', { id, label, value });
        }
      },
    };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-treemap': LyraTreemap;
  }
}
