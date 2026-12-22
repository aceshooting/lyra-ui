import { requestThenCommit } from '../../../internal/request-commit.js';
import { VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { html, nothing, type TemplateResult } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { litDevWarnings } from '../../../internal/dev-warning.js';
import { chevronIcon } from '../../../internal/icons.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { finiteRatio } from '../../../internal/numbers.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import type { CanonicalChoroplethNoData, CanonicalMapChoropleth } from './map-data-layer-runtime.js';
import { DEFAULT_ICON_STROKE_WIDTH, DEFAULT_ICON_VIEW_BOX } from './map-descriptor-values.js';
import { EMPTY_LEGEND_GRADIENT_TICKS } from './map-legend-model.js';
import { compactGradientPercent, choroplethLegendGradientImage, type DerivedChoroplethLegend } from './map-choropleth-legend.js';
import { resolvedLayerColor } from './map-paint-color.js';
import type { LyraMapLegendEntry, LyraMapChoroplethInterpolation, LyraMapPointIcon } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

/** The visible label names the row. The decorative glyph follows the swatch color, including forced-
 * color overrides. */
function renderLegendIcon(
  icon: LyraMapPointIcon | Omit<LyraMapPointIcon, 'value'>,
): TemplateResult {
  const [x, y, width, height] = icon.viewBox ?? DEFAULT_ICON_VIEW_BOX;
  const mode = icon.mode ?? 'fill';
  return html`<svg
    class="legend-icon"
    viewBox=${`${x} ${y} ${width} ${height}`}
    focusable="false"
  ><path
      d=${icon.path}
      fill=${mode === 'stroke' ? 'none' : 'currentColor'}
      stroke=${mode === 'fill' ? 'none' : 'currentColor'}
      stroke-width=${icon.strokeWidth ?? DEFAULT_ICON_STROKE_WIDTH}
      stroke-linecap=${icon.lineCap ?? 'round'}
      stroke-linejoin=${icon.lineJoin ?? 'round'}
    ></path></svg>`;
}

export const EMPTY_DERIVED_LEGEND: DerivedChoroplethLegend = Object.freeze({
  rows: Object.freeze([]) as readonly LyraMapLegendEntry[],
  gradient: Object.freeze([]) as readonly (readonly [number, string])[],
  interpolation: 'linear',
  ticks: EMPTY_LEGEND_GRADIENT_TICKS,
});

declare module './map-session-context.js' {
  interface MapServices { readonly legend: MapLegendPanel; }
}

type Session = Pick<MapServices, 'connection' | 'model' | 'pointer' | 'view'>;

export class MapLegendPanel {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  grouped = false;
  isLine = false;

  /** Dev-mode-only: catches a gradient key whose value/color stops disagree with the layer it
   * claims to describe. Warning preserves explicit override behavior while making drift visible. */
  warnOnLegendChoroplethMismatch(): void {
    if (!DEV_DIAGNOSTICS || !litDevWarnings() || this.isLine) return;
    const layer = this.session.model.canonicalChoropleth;
    const legend = this.host.legendGradient;
    if (!layer || legend.length === 0 || layer.stops.length === 0) {
      return;
    }
    const sameLength = legend.length === layer.stops.length;
    const sameStops =
      sameLength &&
      legend.every(([legendValue, legendColor], index) => {
        const layerStop = layer.stops[index];
        return (
          layerStop !== undefined &&
          layerStop[0] === legendValue &&
          resolvedLayerColor(this.host, layerStop[1], undefined) ===
            resolvedLayerColor(this.host, legendColor, undefined)
        );
      });
    if (sameStops) return;
    if (DEV_DIAGNOSTICS) devWarnOnce(
      'lyra-map-legend-choropleth-mismatch',
      `<${this.host.localName}>: legendGradient does not match choropleth.stops, so the visible key ` +
        'may misdescribe the map. Assign the same stops array to both, or derive both from one ' +
        'source.',
    );
  }

  describesLine(): boolean {
    const stops = this.host.legendGradient;
    if (stops.length < 2) return false;
    return this.session.model.canonicalDataLayers.some((layer) => layer.kind === 'auto' && !layer.cluster && layer.line?.field &&
      !layer.line.colors.length && layer.line.stops.length === stops.length && layer.line.stops.every(([value, color], index) =>
        value === stops[index]![0] && resolvedLayerColor(this.host, color, layer.tone) ===
        resolvedLayerColor(this.host, stops[index]![1], layer.tone)));
  }

  derivedLegend: DerivedChoroplethLegend = EMPTY_DERIVED_LEGEND;
  readonly openGuard = new VetoWriteGuard();
  readonly categoriesGuard = new VetoWriteGuard();

  /** True only when a collapsible panel is actually collapsed. `legendOpen` alone never hides
   *  anything, so an author who sets `legend-open="false"` without `legendCollapsible` -- and
   *  therefore renders no control to restore it -- still gets a readable key. */
  get collapsed(): boolean {
    return this.host.legendCollapsible && !this.host.legendOpen;
  }

  /**
   * Flips the whole panel's disclosure from the `legendCollapsible` button.
   *
   * The veto is the absence of a write, not a write that is undone afterwards: a listener that
   * owns the open state can assign its own `legendOpen` without this handler clobbering it.
   */
  #togglePanel(): void {
    const host = this.host;
    const { pointer } = this.session;
    if (!host.legendCollapsible || pointer.blocked()) return;
    const open = !host.legendOpen;
    const connection = this.session.connection;
    requestThenCommit({
      guard: this.openGuard, requestDetail: { open },
      emitRequest: (detail, init: { cancelable: true }) => this.session.view.emit('lr-map-legend-panel-toggle-request', detail, init),
      commit: () => {
        if (host.isConnected && this.session.connection === connection && host.legendCollapsible && !pointer.blocked()) host.legendOpen = open;
      },
    });
  }

  /** Caller-supplied collapsible title, or the localized default when unset or blank. */
  legendLabel(): string {
    const raw = this.host.legendTitle;
    const custom = typeof raw === 'string' ? normalizeLabel(raw.slice(0, 256)) : undefined;
    return custom ?? this.session.view.localize('mapLegend');
  }

  /** The panel disclosure, or nothing at all when the panel cannot collapse. The chevron is
   *  decorative: the button's own visible text carries its name, and `aria-expanded`
   *  carries the state. */
  renderDisclosure(): TemplateResult | typeof nothing {
    const { view } = this.session;
    if (!this.host.legendCollapsible) return nothing;
    return html`<button
      part="legend-disclosure"
      type="button"
      aria-expanded=${this.host.legendOpen ? 'true' : 'false'}
      aria-controls="map-legend-list"
      ?disabled=${view.interactionBlocked}
      @click=${(): void => this.#togglePanel()}
    ><span part="legend-disclosure-icon" class="legend-disclosure-icon" aria-hidden="true"
      >${chevronIcon()}</span
      ><span>${this.legendLabel()}</span></button>`;
  }

  source?: CanonicalMapChoropleth;
  locale?: string;
  noData?: string;
  private gradientImage?: { stops: readonly (readonly [number, string])[]; interpolation?: LyraMapChoroplethInterpolation; image: string };

  limitText(): string {
    const { view } = this.session;
    if (this.host.legend.length === 0) return view.localize('noData');
    return view.localize('paginationSummary', undefined, {
      start: view.formatLocaleNumber(1),
      end: view.formatLocaleNumber(this.host.legend.length),
      total: view.formatLocaleNumber(this.host.legendProjection.inputCount),
      itemLabel: view.localize('items', undefined, { count: this.host.legendProjection.inputCount }),
    });
  }

  /**
   * The swatch-plus-label pair every legend row renders: directly inside the row when the row is
   * inert, and inside the row's toggle button when `legendInteractive` has made it operable. One
   * source of truth, so the two branches can never drift, and an unset map renders the plain
   * inert row markup.
   */
  #renderRowContent(entry: LyraMapLegendEntry, noData?: CanonicalChoroplethNoData): TemplateResult {
    const paint = sanitizeCssColor(entry.color);
    return html`${entry.icon
                      ? html`<span
                          part="legend-swatch"
                          data-pattern=${entry.pattern}
                          data-icon="true"
                          aria-hidden="true"
                          inert
                          style=${styleMap(paint ? { color: paint } : {})}
                          >${renderLegendIcon(entry.icon)}</span
                        >`
                      : html`<span
                          part="legend-swatch"
                          data-pattern=${entry.pattern}
                          aria-hidden="true"
                          inert
                          style=${styleMap({ backgroundColor: paint, border: noData?.strokeWidth && noData.strokeColor ? `${noData.strokeWidth}px solid ${noData.strokeColor}` : undefined })}
                        ></span>`}
                    <span>${entry.label}</span>`;
  }

  /**
   * Flips one category's visibility from a legend toggle activation.
   *
   * `hiddenCategories` is a key set, so every row carrying the activated key flips together --
   * self-consistent by construction rather than by a per-row visibility flag that two rows
   * describing one category could disagree about.
   */
  #toggleCategory(entry: LyraMapLegendEntry, index: number): void {
    const host = this.host;
    const value = entry.value;
    const connection = this.session.connection;
    const current = (): boolean => host.isConnected && this.session.connection === connection &&
      host.legendInteractive && host.legend[index] === entry && !this.session.pointer.blocked();
    if (value === undefined || !current()) return;
    const hidden = host.hiddenCategories;
    const wasHidden = hidden.includes(value);
    const next = wasHidden ? hidden.filter((key) => key !== value) : [...hidden, value];
    requestThenCommit({
      guard: this.categoriesGuard, requestDetail: { value, visible: wasHidden, hiddenCategories: [...next] },
      emitRequest: (detail, init: { cancelable: true }) => this.session.view.emit('lr-map-legend-toggle-request', detail, init),
      commit: () => {
        if (!current()) return;
        host.hiddenCategories = next;
        this.#announceVisibility(entry, wasHidden);
      },
    });
  }

  /**
   * The state change belongs in a live region because the thing that changed -- the map, and the
   * legend row's own styling -- is not the focused element, and `aria-pressed` alone only reports
   * the button's new state once focus is already on it.
   */
  #announceVisibility(entry: LyraMapLegendEntry, nowVisible: boolean): void {
    const { view } = this.session;
    view.announcements.announcePolite(
      view.localize(nowVisible ? 'legendTypeShown' : 'legendTypeHidden', undefined, {
        label: entry.label,
      }),
    );
  }

  /** Keep positions and sizes relative to the whole input, even in a section. Entries beyond the
   * rendering limit have no known group. */
  #renderRow(entry: LyraMapLegendEntry, index: number): TemplateResult {
    const key = entry.value;
    const interactive = this.host.legendInteractive && key !== undefined;
    const visible = key === undefined || !this.host.hiddenCategories.includes(key);
    const checkbox = this.host.legendControlRole === 'checkbox';
    return html`<div
                    class="legend-row"
                    role="listitem"
                    aria-posinset=${String(index + 1)}
                    aria-setsize=${String(this.host.legendProjection.inputCount)}
                  >
                    ${interactive
                      ? html`<button
                          part=${visible ? 'legend-toggle' : 'legend-toggle legend-toggle-hidden'}
                          type="button"
                          role=${checkbox ? 'checkbox' : nothing}
                          aria-pressed=${checkbox ? nothing : visible ? 'true' : 'false'}
                          aria-checked=${checkbox ? (visible ? 'true' : 'false') : nothing}
                          ?disabled=${this.session.view.interactionBlocked}
                          @click=${(): void => this.#toggleCategory(entry, index)}
                        >${this.#renderRowContent(entry)}</button>`
                      : this.#renderRowContent(entry)}
                  </div>`;
  }

  /** Preserve declaration order, grouping only consecutive runs. Group names are caller text. A group
   * cannot be a listitem, so each run (even an unnamed one) owns a list. A flat legend keeps a single
   * outer list. */
  renderRows(): unknown {
    if (!this.grouped) {
      return this.host.legend.map((entry, index) => this.#renderRow(entry, index));
    }
    const sections: { group: string | undefined; rows: TemplateResult[] }[] = [];
    this.host.legend.forEach((entry, index) => {
      const row = this.#renderRow(entry, index);
      const open = sections[sections.length - 1];
      if (open && open.group === entry.group) open.rows.push(row);
      else sections.push({ group: entry.group, rows: [row] });
    });
    return sections.map((section, sectionIndex) => {
      const rows = html`<div class="legend-section-list" role="list">${section.rows}</div>`;
      if (section.group === undefined) return rows;
      const headingId = `map-legend-group-${sectionIndex}`;
      return html`<div
                    class="legend-group"
                    part="legend-group"
                    role="group"
                    aria-labelledby=${headingId}
                  >
                    <div
                      class="legend-group-heading"
                      part="legend-group-heading"
                      id=${headingId}
                    >${section.group}</div>
                    ${rows}
                  </div>`;
    });
  }

  /** Whether `choroplethLegend` currently derives anything to show. */
  hasDerivedLegend(): boolean {
    const derived = this.derivedLegend;
    return derived.rows.length > 0 || derived.gradient.length >= 2;
  }

  /**
   * The continuous gradient bar plus its two endpoint captions, or nothing when neither
   * `legendGradient` nor the derived choropleth legend holds two usable stops. Part names mirror `lr-heatmap`'s
   * `legend-lo`/`legend-hi` so a consumer styling both components learns one vocabulary.
   */
  renderLegendGradient(): TemplateResult | typeof nothing {
    const { view } = this.session;
    const explicit = this.host.legendGradient;
    const derived = this.derivedLegend;
    // An authored gradient replaces the derived one outright; only the ticks may mix, and an
    // assigned list (even an empty one) always wins over the derived interior stops.
    const stops = explicit.length >= 2 ? explicit : derived.gradient;
    if (stops.length < 2) return nothing;
    const interpolation = explicit.length >= 2
      ? (this.isLine ? 'linear' : this.session.model.canonicalChoropleth?.interpolation)
      : derived.interpolation;
    const lo = stops[0]!;
    const hi = stops[stops.length - 1]!;
    if (this.gradientImage?.stops !== stops || this.gradientImage.interpolation !== interpolation) {
      this.gradientImage = { stops, interpolation, image: choroplethLegendGradientImage(stops, interpolation) };
    }
    const image = this.gradientImage.image;
    const ticks = view._legendGradientTicksAssigned || explicit.length >= 2
      ? this.host.legendGradientTicks
      : derived.ticks;
    const marks = hi[0] > lo[0] ? ticks.filter((tick) => tick.value >= lo[0] && tick.value <= hi[0]) : [];
    const locale = view.effectiveLocale;
    const format = (value: number): string => formatChartValue(value, locale);
    const bar = html`<span
        part="legend-gradient"
        class="gradient-bar"
        aria-hidden="true"
        inert
        style=${styleMap({ backgroundImage: image })}
      ></span>`;
    return html`<div class="legend-gradient" ?hidden=${this.collapsed}>
      <span part="legend-lo">${this.host.legendGradientLoLabel ?? format(lo[0])}</span>
      ${marks.length === 0
        ? bar
        : html`<span class="gradient-track">${bar}<span class="gradient-ticks" part="legend-ticks">${marks.map(
            (tick) => html`<span
              part="legend-tick"
              style=${styleMap({ '--_lr-map-tick-position': `${compactGradientPercent(finiteRatio(tick.value, lo[0], hi[0]) * 100)}%` })}
              >${tick.label ?? format(tick.value)}</span
            >`,
          )}</span></span>`}
      <span part="legend-hi">${this.host.legendGradientHiLabel ?? format(hi[0])}</span>
    </div>`;
  }

  /** Swatch rows derived from the choropleth (step bands, no data), in their own labelled list. */
  renderDerivedRows(): TemplateResult | typeof nothing {
    const rows = this.derivedLegend.rows;
    if (rows.length === 0) return nothing;
    return html`<div class="legend-list" part="legend-derived" role="list" ?hidden=${this.collapsed}>${rows.map((entry, index) => html`<div
        class="legend-row"
        role="listitem"
        aria-posinset=${String(index + 1)}
        aria-setsize=${String(rows.length)}
      >${this.#renderRowContent(entry, index === rows.length - 1 ? this.session.model.canonicalChoropleth?.noData : undefined)}</div>`)}</div>`;
  }
}
