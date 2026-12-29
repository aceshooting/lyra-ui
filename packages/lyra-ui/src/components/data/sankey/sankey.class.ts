import { declaredDefaultConverter } from '../../../internal/converters.js';
import { nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { ChartLabelHeight } from '../../../internal/chart-label-height.js';
import { formatCallerChartValue } from '../../../internal/chart-number-format.js';
import { getListFormat } from '../../../internal/intl-cache.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { type SvgChartOptions, SvgChartInteraction, svgChartColor } from '../../../internal/svg-chart.js';
import { svgChartStyles } from '../../../internal/svg-chart.styles.js';
import {
  layoutSankey,
  type LyraSankeyLink,
  type LyraSankeyNode,
  type SankeyLayoutResult,
  type SankeyNodeRect,
  type SankeyRibbon,
} from './sankey-layout.js';
import { styles } from './sankey.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartTableName, LYRA_DEFAULT_chartTableSource, LYRA_DEFAULT_chartTableTarget, LYRA_DEFAULT_chartTableValue, LYRA_DEFAULT_chartTotalsCaption, LYRA_DEFAULT_flowEdge, LYRA_DEFAULT_flowEdgeWithLabel, LYRA_DEFAULT_sankeyCycle } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chart, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartTotal, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraSankeyLink, LyraSankeyNode } from './sankey-layout.js';

/** The plotted item activated by pointer or keyboard. */
export type LyraSankeyDatum =
  | { kind: 'node'; id: string; label: string; value: number }
  | { kind: 'link'; id: string; label: string; value: number; source: string; target: string };

export interface LyraSankeyEventMap {
  'lr-datum-activate': CustomEvent<LyraSankeyDatum>;
}

/** Plot size in CSS pixels until the rendered plot is measured. */
const FALLBACK_SIZE = { width: 320, height: 200 } as const;
/** Label box height at the default type scale; the rendered line box replaces it when taller. */
const LABEL_HEIGHT = 18;
const LABEL_GAP = 3;
const MIN_LABEL_WIDTH = 28;
const MAX_CYCLE_NAMES = 5;

function plotX(x: number, width: number, plotWidth: number, rtl: boolean): number {
  return rtl ? plotWidth - x - width : x;
}

/**
 * A peer-free SVG Sankey chart for weighted flows across stages. Arrow keys move through the nodes
 * and then the links. A node's value is the larger of its incoming and outgoing totals.
 * Invalid or dangling links are omitted, and cycles render a localized notice naming up to five
 * nodes of one cycle. Node order within a stage reduces flow crossings heuristically: the layout
 * keeps whichever relaxation pass, starting from the input order, crosses the fewest flows.
 * A later change into the cycle state is announced.
 *
 * The plot fills the host's inline size, and its coordinate system follows the rendered size, so
 * labels keep their token font size at any width. Label boxes grow to the rendered line height (an
 * enlarged root font size, for example), and a node or ribbon too thin for that line shows no label.
 *
 * @customElement lr-sankey
 * @renderController SvgChartInteraction
 * @event lr-datum-activate - A node or link was clicked or activated with Enter or Space. Detail
 *   contains its `kind`, `id`, `label`, and `value`. Link details include `source` and `target`.
 * @csspart base - The chart container.
 * @csspart plot - The SVG chart.
 * @csspart description - The accessible chart description.
 * @csspart node - An interactive stage node.
 * @csspart node-label - The visible node label when it has sufficient room.
 * @csspart link - An interactive flow ribbon.
 * @csspart link-label - The authored link label when it has sufficient room.
 * @csspart tooltip - The hovered or focused item’s formatted details.
 * @csspart legend - The key for nodes with outgoing flows.
 * @csspart legend-item - An entry in the key.
 * @csspart legend-swatch - An entry’s color marker.
 * @csspart legend-label - An entry’s name.
 * @csspart data-table - The chart data table.
 * @csspart data-table-toggle - The data table disclosure button.
 * @csspart empty - Shown when there are no nodes to plot.
 * @csspart loading - Shown while loading is set.
 * @csspart error - Shown when the flows contain a cycle.
 * @csspart limit - Shown when an input limit is reached.
 * @cssprop [--lr-sankey-label-max-size=100%] - Maximum inline size of a plot label within its available space.
 * @cssprop [--lr-sankey-height=clamp(var(--lr-size-12rem), 62.5cqi, var(--lr-size-30rem))] - Block size of the plot.
 * @status experimental
 * @since 32.0.0
 */
export class LyraSankey extends LyraElement<LyraSankeyEventMap> {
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
    flowEdge: LYRA_DEFAULT_flowEdge,
    flowEdgeWithLabel: LYRA_DEFAULT_flowEdgeWithLabel,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    sankeyCycle: LYRA_DEFAULT_sankeyCycle,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['nodes', 'links']);

  static override styles = [LyraElement.styles, svgChartStyles, styles];

  /** Nodes referenced by the link endpoints. Assign a new array to update them. */
  @property({ attribute: false }) nodes: readonly LyraSankeyNode[] = [];

  /** Weighted connections between nodes. Assign a new array to update them. */
  @property({ attribute: false }) links: readonly LyraSankeyLink[] = [];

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

  /** Omits the built-in legend for source nodes. Flow colors, tooltips, keyboard navigation and data tables stay intact. */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;

  /** Formats numeric values in the table and details. Defaults to locale-aware formatting. */
  @property({ attribute: false }) valueFormatter?: (value: number) => string;

  private readonly chart = new SvgChartInteraction(this, {
    measure: FALLBACK_SIZE,
    announcer: new AnnouncementSinkController(this, { eager: ['assertive'] }),
  });
  private readonly labelHeight = new ChartLabelHeight(this, '[part="node-label"], [part="link-label"]', LABEL_HEIGHT);
  private memo?: {
    nodes: readonly LyraSankeyNode[];
    links: readonly LyraSankeyLink[];
    width: number;
    height: number;
    layout: SankeyLayoutResult;
  };

  private resolveLayout(): SankeyLayoutResult {
    const { width, height } = this.chart.plotSize;
    const memo = this.memo;
    if (memo && memo.nodes === this.nodes && memo.links === this.links && memo.width === width && memo.height === height) {
      return memo.layout;
    }
    const layout = layoutSankey(this.nodes, this.links, width, height);
    layout.nodes.sort((left, right) => left.stage - right.stage || left.y - right.y);
    this.memo = { nodes: this.nodes, links: this.links, width, height, layout };
    return layout;
  }

  private nodeShape(node: SankeyNodeRect, color: string, stageCount: number, gutter: number, rtl: boolean): TemplateResult {
    const { x, y, width, height, label } = node;
    const plot = this.chart.plotSize;
    const end = stageCount > 1 && node.stage === stageCount - 1;
    const stageGap = (plot.width - 2 * gutter - width) / Math.max(1, stageCount - 1) - width;
    const outside = gutter > 0 && (node.stage === 0 || end);
    const before = outside ? node.stage === 0 : end;
    const shared = gutter === 0 && stageCount > 1 && (end || node.stage === stageCount - 2);
    const labelWidth = outside ? gutter - LABEL_GAP : stageCount === 1 ? plot.width - x - width - LABEL_GAP
      : stageGap / (shared ? 2 : 1) - LABEL_GAP;
    const labelX = before ? x - labelWidth - LABEL_GAP : x + width + LABEL_GAP;
    const align = before ? 'end' : 'start';
    const labelHeight = this.labelHeight.value;
    const labelY = Math.max(0, Math.min(plot.height - labelHeight, y + (height - labelHeight) / 2));
    return svg`<rect
      class="node-shape" x=${plotX(x, width, plot.width, rtl)} y=${y} width=${width} height=${height}
      style=${styleMap({ '--_lr-sankey-mark-color': color })} aria-hidden="true"
    ></rect>${label && labelWidth >= MIN_LABEL_WIDTH && height >= labelHeight
      ? svg`<foreignObject
          class="mark-label-box" x=${plotX(labelX, labelWidth, plot.width, rtl)} y=${labelY}
          width=${labelWidth} height=${labelHeight} aria-hidden="true"
        ><div part="node-label" data-align=${align}><bdi>${label}</bdi></div></foreignObject>`
      : nothing}`;
  }

  private linkShape(link: SankeyRibbon, color: string, rtl: boolean): TemplateResult {
    const { x1, y1, x2, y2, thickness } = link;
    const plotWidth = this.chart.plotSize.width;
    const fromX = plotX(x1, 0, plotWidth, rtl);
    const toX = plotX(x2, 0, plotWidth, rtl);
    const midX = (fromX + toX) / 2;
    const half = thickness / 2;
    const path = `M ${fromX} ${y1 - half} C ${midX} ${y1 - half} ${midX} ${y2 - half} ${toX} ${y2 - half}
      L ${toX} ${y2 + half} C ${midX} ${y2 + half} ${midX} ${y1 + half} ${fromX} ${y1 + half} Z`;
    const labelWidth = Math.abs(toX - fromX) - LABEL_GAP * 2;
    const labelHeight = this.labelHeight.value;
    return svg`<path
      class="link-shape" d=${path}
      style=${styleMap({ '--_lr-sankey-mark-color': color })} aria-hidden="true"
    ></path>${link.label && labelWidth >= MIN_LABEL_WIDTH && thickness >= labelHeight
      ? svg`<foreignObject
          class="mark-label-box" x=${midX - labelWidth / 2} y=${(y1 + y2 - labelHeight) / 2}
          width=${labelWidth} height=${labelHeight} aria-hidden="true"
        ><div part="link-label">${link.label}</div></foreignObject>`
      : nothing}`;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.chart.prepareProjection(changed);
  }

  override render(): TemplateResult {
    return this.chart.renderProjection(() => this.projectChart());
  }

  private projectChart(): SvgChartOptions {
    const layout = this.loading ? undefined : this.resolveLayout();
    const nodes = layout?.nodes ?? [];
    const links = layout?.links ?? [];
    const rtl = this.effectiveDirection === 'rtl';
    const locale = this.effectiveLocale;
    const format = (value: number) => formatCallerChartValue(this.valueFormatter, value, locale);
    const labelValue = (label: string, value: string) => this.localize('chartValueLabel', undefined, { label, value });
    const sourceIds = new Set(links.map(link => link.source));
    const stageCount = nodes.reduce((count, node) => Math.max(count, node.stage + 1), 0);
    const width = this.chart.plotSize.width;
    // Dense flows leave no gap for the two end labels. Give them space outside the ribbons.
    const gutter = stageCount > 2 && width / stageCount < 2 * MIN_LABEL_WIDTH ? width / 5 : 0;
    const scale = width > 0 ? (width - 2 * gutter) / width : 1;
    const staged = nodes.map((node, index) => ({
      ...node, x: gutter + scale * node.x, width: scale * node.width, color: svgChartColor(index),
      formattedValue: format(node.value),
    }));
    const byId = new Map(staged.map(node => [node.id, node] as const));
    const flows = links.map(link => {
      const source = byId.get(link.source)!;
      const target = byId.get(link.target)!;
      const route = { source: source.label, target: target.label };
      const routeLabel = link.label
        ? this.localize('flowEdgeWithLabel', undefined, { ...route, label: link.label })
        : this.localize('flowEdge', undefined, route);
      const value = format(link.value);
      return {
        mark: {
          id: `link:${link.id}`, part: 'link', label: labelValue(routeLabel, value),
          shape: this.linkShape({ ...link, x1: source.x + source.width, x2: target.x }, source.color, rtl),
        },
        row: [source.label, target.label, link.label, value],
        detail: {
          kind: 'link' as const, id: link.id, label: link.label || routeLabel, value: link.value,
          source: link.source, target: link.target,
        },
      };
    });
    const nodeMarks = staged.map(node => ({
      id: `node:${node.id}`,
      part: 'node',
      label: labelValue(node.label, node.formattedValue),
      shape: this.nodeShape(node, node.color, stageCount, gutter, rtl),
    }));
    // Paint ribbons behind node targets while exposing keyboard order from the first node.
    const marks = [...flows.map(flow => flow.mark), ...nodeMarks];
    const name = hostAriaLabel(this) ?? normalizeLabel(this.label) ?? this.localize('chart');
    return {
      name,
      description: normalizeLabel(this.description) ?? '',
      status: this.loading
        ? { part: 'loading', text: this.localize('loading') }
        : layout?.status === 'cycle'
        ? { part: 'error', text: this.localize('sankeyCycle', undefined, {
          nodes: getListFormat(locale, { type: 'conjunction' })
            .format(layout.cycle.slice(0, MAX_CYCLE_NAMES).map(node => node.label || node.id)),
        }) }
        : nodes.length === 0
        ? { part: 'empty', text: this.localize('noData') }
        : undefined,
      notice: layout?.truncated || publicCollectionTruncation(this, 'nodes') || publicCollectionTruncation(this, 'links')
        ? this.localize('chartInputLimit')
        : undefined,
      viewBox: `0 0 ${this.chart.plotSize.width} ${this.chart.plotSize.height}`,
      initialId: nodeMarks[0]?.id,
      marks,
      legend: this.withoutLegend
        ? undefined
        : staged.filter(node => sourceIds.has(node.id)).map(({ label, color }) => ({ label, color })),
      legendLabel: this.localize('chartLegend'),
      tableLabel: this.localize('chartData'),
      headers: [
        this.localize('chartTableSource'), this.localize('chartTableTarget'),
        this.localize('chartTableName'), this.localize('chartTableValue'),
      ],
      rows: flows.map(flow => flow.row),
      totals: {
        caption: this.localize('chartTotalsCaption', undefined, { name }),
        headers: [this.localize('chartTableName'), this.localize('chartTotal')],
        rows: staged.map(node => [node.label, node.formattedValue]),
      },
      withDataTable: this.withDataTable,
      dataTableToggle: this.dataTableToggle,
      rtl,
      navigate: (index, key) => {
        const logical = index < links.length ? nodes.length + index : index - links.length;
        const next = resolveListMove(key, {
          count: marks.length, current: logical, orientation: 'both', wrap: false, clamp: true,
        });
        if (next === null) return index;
        return next < nodes.length ? next + links.length : next - nodes.length;
      },
      activate: index => {
        const flow = flows[index];
        const node = nodes[index - links.length];
        if (flow) this.emit('lr-datum-activate', { ...flow.detail });
        else if (node) this.emit('lr-datum-activate', { kind: 'node', id: node.id, label: node.label, value: node.value });
      },
    };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-sankey': LyraSankey;
  }
}
