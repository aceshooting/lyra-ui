import { captureFocusContinuity, shadowFocusTarget } from './active-element.js';
import { html, nothing, svg, type ReactiveController, type ReactiveControllerHost, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { guard } from 'lit/directives/guard.js';
import { styleMap } from './style-map.js';
import type { ForcedColorEncodingName } from './forced-color-chart.js';
import { bdi } from './bidi.js';
import { chartDataTableVisible } from './chart-data-table.js';
import { ENGINE_CHART_PALETTE } from './engine-style.js';
import { isKeyboardFocusEvent, trackInputModality } from './focus-modality.js';
import { isRovingTargetAvailable, resolveListMove, shouldIgnoreNavigationKey } from './list-navigation.js';
import { activateNonmodalOverlay, type OverlayHandle } from './nonmodal-overlay-manager.js';
import { OwnedResizeObserver } from './owned-observer.js';
import type { AnnouncementSinkController } from './announcer.js';

export function svgChartColor(index: number): string {
  return `var(${ENGINE_CHART_PALETTE[index % ENGINE_CHART_PALETTE.length]})`;
}

export interface SvgChartMark {
  readonly id: string;
  readonly part: string;
  readonly label: string;
  readonly shape: TemplateResult;
  /** Mark identities whose active detail emphasizes this mark. */
  readonly highlightWhen?: readonly string[];
}

export interface SvgChartOptions {
  name: string;
  description: string;
  status?: { part: 'loading' | 'empty' | 'error'; text: string };
  notice?: string;
  viewBox: string;
  marks: readonly SvgChartMark[];
  /** Keyboard entry when SVG paint order puts background ribbons before the first node. */
  initialId?: string;
  plotDefinitions?: TemplateResult;
  legend?: readonly { label: string; color: string; encoding?: ForcedColorEncodingName }[];
  legendLabel: string;
  tableLabel: string;
  headers: readonly string[];
  rows: readonly (readonly string[])[];
  /** Per-item totals (entities, nodes) so the tables together carry everything the plot shows. */
  totals?: SvgChartTable;
  withDataTable: boolean;
  dataTableToggle: boolean;
  rtl: boolean;
  navigate?: (index: number, key: string) => number;
  activate: (index: number) => void;
}

interface SvgChartTable {
  readonly caption: string;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

function dataTable(id: string, visible: boolean, table: SvgChartTable): TemplateResult {
  return html`<table part="data-table" id=${id} class=${visible ? nothing : 'sr-only'}>
    <caption>${bdi(table.caption)}</caption>
    ${guard([table.headers, table.rows], () => html`
      <thead><tr>${table.headers.map(header => html`<th scope="col">${bdi(header)}</th>`)}</tr></thead>
      <tbody>${table.rows.map(row => html`<tr>${row.map((cell, i) => i === 0
        ? html`<th scope="row">${bdi(cell)}</th>` : html`<td>${bdi(cell)}</td>`)}</tr>`)}</tbody>
    `)}
  </table>`;
}

type ChartHost = HTMLElement & ReactiveControllerHost & {
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
};
const interactionUpdate = Symbol('svg-chart-interaction');

/** A plot box in CSS pixels. */
export interface SvgChartPlotSize {
  readonly width: number;
  readonly height: number;
}

export interface SvgChartConfig {
  /**
   * Measures the rendered plot so a chart can lay out in CSS pixels, starting from this size until
   * the first measurement. The chart's styles must give the plot a definite block size.
   */
  readonly measure: SvgChartPlotSize;
  /** Announces a later change into an error state assertively. The initial state stays silent. */
  readonly announcer?: AnnouncementSinkController;
}

/** SVG marks share one keyboard stop. The data table remains readable to assistive technology
 * even when its visual disclosure is collapsed. */
export class SvgChartInteraction implements ReactiveController {
  private focusedId?: string;
  private hoverId?: string;
  private keyboardId?: string;
  /** Set when a rendered chart let go of its options on disconnect; a reconnect renders them again. */
  private released = false;
  private overlay?: OverlayHandle;
  private expanded: boolean | null = null;
  private options?: SvgChartOptions;
  /** The disclosure inputs `expanded` belongs to, kept apart from `options` so it survives a reconnect. */
  private disclosure?: Pick<SvgChartOptions, 'withDataTable' | 'dataTableToggle'>;
  private projection?: SvgChartOptions;
  private indexedMarks?: readonly SvgChartMark[];
  private marksById = new Map<string, SvgChartMark>();
  private restoreMarkFocus?: () => boolean;
  private errorText = '';
  private size: SvgChartPlotSize;
  private observedPlot?: Element;
  private readonly plotObserver: OwnedResizeObserver;

  constructor(private readonly host: ChartHost, private readonly config: SvgChartConfig) {
    host.addController(this);
    this.size = config.measure;
    // Lit records no key for a bare requestUpdate() (a plot resize, a label remeasure, a locale
    // catalog change, or a caller refreshing in-place data), so an update that also carries the
    // interaction marker would otherwise reuse a projection that request asked to recompute.
    const request = host.requestUpdate;
    host.requestUpdate = (...args: unknown[]): void => {
      if (args[0] === undefined) this.projection = undefined;
      Reflect.apply(request, host, args);
    };
    this.plotObserver = new OwnedResizeObserver(host, entries => {
      for (const entry of entries) {
        if (entry.target !== this.observedPlot) continue;
        const { width, height } = entry.contentRect;
        if (!(width > 0 && height > 0)) continue;
        const size = this.size;
        if (Math.abs(width - size.width) < 0.5 && Math.abs(height - size.height) < 0.5) continue;
        this.size = { width, height };
        host.requestUpdate();
      }
    });
  }

  /** The measured plot size, or the configured starting size before the first measurement. */
  get plotSize(): SvgChartPlotSize {
    return this.size;
  }

  get detailId(): string | undefined {
    return this.hoverId ?? this.keyboardId;
  }

  hostConnected(): void {
    trackInputModality(this.host.ownerDocument);
    this.observePlot();
    if (this.released) this.host.requestUpdate();
  }

  /** Follows the rendered plot, which is replaced when a status message takes its place. */
  private observePlot(): void {
    if (!this.host.isConnected) return;
    const plot = this.host.shadowRoot?.querySelector('svg[part~="plot"]') ?? undefined;
    if (plot === this.observedPlot) return;
    this.plotObserver.clear();
    this.observedPlot = plot;
    if (plot) this.plotObserver.observe(plot);
  }

  hostUpdated(): void {
    if (!this.host.isConnected) return;
    this.observePlot();
    this.config.announcer?.transition('chart-status', this.errorText ? 'error' : 'ready', this.errorText);
    const panel = () => this.host.shadowRoot?.querySelector<HTMLElement>('[part="tooltip"]') ?? null;
    if (this.detailId && !this.overlay && panel()) {
      this.overlay = activateNonmodalOverlay({
        host: this.host, panel, restoreFocusTo: null, onEscape: () => this.clearDetails(),
      });
    } else if (!this.detailId && this.overlay) {
      this.overlay.deactivate({ restoreFocus: false });
      this.overlay = undefined;
    }
    const retainsFocus = this.restoreMarkFocus;
    if (retainsFocus) {
      this.restoreMarkFocus = undefined;
      const stop = this.host.shadowRoot?.querySelector<SVGElement>('g[tabindex="0"]');
      // Removing a focused mark commits the new tab stop first. Focus events from the
      // replacement then update its detail outside the host's current render cycle.
      queueMicrotask(() => {
        if (stop?.isConnected && !shadowFocusTarget(this.host) && retainsFocus()) stop.focus();
      });
    }
  }

  hostDisconnected(): void {
    // The options close over the chart's complete layout; a detached chart must not retain it.
    this.released ||= this.options !== undefined;
    this.projection = this.options = this.indexedMarks = undefined;
    this.marksById = new Map();
    this.plotObserver.clear();
    this.observedPlot = undefined;
    this.overlay?.deactivate({ restoreFocus: false });
    this.overlay = undefined;
    this.hoverId = this.keyboardId = undefined;
    this.restoreMarkFocus = undefined;
  }

  /** Keep immutable geometry and formatted data only for controller-owned UI updates. */
  prepareProjection(changed: PropertyValues): void {
    if (changed.size !== 1 || !changed.has(interactionUpdate)) this.projection = undefined;
  }

  renderProjection(project: () => SvgChartOptions): TemplateResult {
    return this.render(this.projection ??= project());
  }

  private requestInteractionUpdate(): void {
    // The marker is never a host property. A distinct old value tells Lit to record the update.
    this.host.requestUpdate(interactionUpdate, null);
  }

  private clearDetails(): void {
    if (!this.detailId) return;
    this.hoverId = this.keyboardId = undefined;
    this.requestInteractionUpdate();
  }

  private focusMark(id: string, event: FocusEvent): void {
    this.focusedId = id;
    this.keyboardId = isKeyboardFocusEvent(event) ? id : undefined;
    this.hoverId = undefined;
    this.requestInteractionUpdate();
  }

  private keyDown(event: KeyboardEvent, index: number): void {
    const options = this.options;
    if (!options || !this.host.isConnected || shouldIgnoreNavigationKey(event)) return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) options.activate(index);
      return;
    }
    const key = options.rtl && event.key === 'ArrowLeft' ? 'ArrowRight'
      : options.rtl && event.key === 'ArrowRight' ? 'ArrowLeft' : event.key;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
    const marks = this.host.shadowRoot?.querySelectorAll<SVGElement>('g[data-index]');
    const available = (i: number) => !!marks?.[i] && isRovingTargetAvailable(marks[i]!);
    const next = options.navigate?.(index, key) ?? resolveListMove(key, {
      count: options.marks.length, current: index, orientation: 'both', wrap: false, clamp: true, isAvailable: available,
    });
    event.preventDefault();
    if (next !== null && available(next)) marks?.[next]?.focus();
  }

  private mark(mark: SvgChartMark, index: number): TemplateResult {
    const detail = this.detailId;
    const highlighted = detail !== undefined && mark.highlightWhen?.includes(detail);
    const muted = detail !== undefined && mark.highlightWhen !== undefined && !highlighted;
    return svg`<g part=${mark.part} role="button" aria-label=${mark.label} data-index=${index}
      tabindex=${mark.id === this.focusedId ? 0 : -1} ?data-muted=${muted} ?data-highlighted=${highlighted}
      @focus=${(event: FocusEvent) => this.focusMark(mark.id, event)}
      @blur=${() => {
        if (this.keyboardId === mark.id) {
          this.keyboardId = undefined;
          this.requestInteractionUpdate();
        }
      }}
      @pointerenter=${(event: PointerEvent) => {
        if (event.pointerType !== 'touch' && this.hoverId !== mark.id) {
          this.hoverId = mark.id;
          this.requestInteractionUpdate();
        }
      }}
      @pointerleave=${() => {
        if (this.hoverId === mark.id) {
          this.hoverId = undefined;
          this.requestInteractionUpdate();
        }
      }}
      @keydown=${(event: KeyboardEvent) => this.keyDown(event, index)}
      @click=${() => {
        // A detached chart's retained marks are not a live control and must not emit activation.
        if (!this.host.isConnected) return;
        this.focusedId = mark.id;
        this.requestInteractionUpdate();
        this.options?.activate(index);
      }}
    >${mark.shape}</g>`;
  }

  render(options: SvgChartOptions): TemplateResult {
    this.released = false;
    const { withDataTable, dataTableToggle } = options;
    if (this.disclosure?.withDataTable !== withDataTable || this.disclosure.dataTableToggle !== dataTableToggle) {
      this.expanded = null;
    }
    this.disclosure = { withDataTable, dataTableToggle };
    this.options = options;
    this.errorText = options.status?.part === 'error' ? options.status.text : '';
    const marks = options.status ? [] : options.marks;
    if (this.indexedMarks !== marks) {
      this.indexedMarks = marks;
      this.marksById = new Map(marks.map(mark => [mark.id, mark]));
    }
    if (!this.focusedId || !this.marksById.has(this.focusedId)) {
      this.restoreMarkFocus = shadowFocusTarget(this.host)?.matches('g[data-index]')
        ? captureFocusContinuity(this.host) : undefined;
      this.focusedId = options.initialId && this.marksById.has(options.initialId)
        ? options.initialId : marks[0]?.id;
    }
    if (this.keyboardId && !this.marksById.has(this.keyboardId)) this.keyboardId = undefined;
    if (this.hoverId && !this.marksById.has(this.hoverId)) this.hoverId = undefined;
    const detail = this.detailId === undefined ? undefined : this.marksById.get(this.detailId);
    const visible = chartDataTableVisible(options.withDataTable, options.dataTableToggle, this.expanded);
    return html`<div part="base" aria-busy=${options.status?.part === 'loading' ? 'true' : 'false'}>
      ${options.description ? html`<p part="description" id="description">${bdi(options.description)}</p>` : nothing}
      ${options.status ? html`<p part=${options.status.part}>${options.status.text}</p>` : html`
        <div class="graphic"><svg part="plot" role="group" aria-label=${options.name}
          aria-describedby=${options.description ? 'description' : nothing} viewBox=${options.viewBox}
        >${options.plotDefinitions ?? nothing}${repeat(marks, mark => mark.id, (mark, index) => this.mark(mark, index))}</svg>
        ${detail ? html`<div part="tooltip" role="tooltip">${bdi(detail.label)}</div>` : nothing}</div>
        ${options.legend?.length ? html`<ul part="legend" aria-label=${options.legendLabel}>
          ${guard([options.legend], () => options.legend?.map(entry => html`<li part="legend-item"><span part="legend-swatch" aria-hidden="true" data-encoding=${entry.encoding ?? nothing}
            style=${styleMap({ '--_lr-svg-chart-swatch-color': entry.color })}></span><span part="legend-label">${bdi(entry.label)}</span></li>`))}
        </ul>` : nothing}
        ${options.dataTableToggle ? html`<button part="data-table-toggle" type="button" aria-controls=${options.totals ? 'chart-data chart-data-totals' : 'chart-data'}
          aria-expanded=${visible ? 'true' : 'false'}
          @click=${() => { this.expanded = !visible; this.requestInteractionUpdate(); }}
        >${options.tableLabel}</button>` : nothing}
        ${dataTable('chart-data', visible, { caption: options.name, headers: options.headers, rows: options.rows })}
        ${options.totals ? dataTable('chart-data-totals', visible, options.totals) : nothing}`}
      ${options.notice ? html`<p part="limit" role="note">${options.notice}</p>` : nothing}
    </div>`;
  }
}
