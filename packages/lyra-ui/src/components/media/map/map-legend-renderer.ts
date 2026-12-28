import { html, nothing, type TemplateResult } from 'lit';
import { requestThenCommit } from '../../../internal/request-commit.js';
import type { VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { styleMap } from '../../../internal/style-map.js';
import { chevronIcon } from '../../../internal/icons.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { finiteRatio } from '../../../internal/numbers.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import type { CanonicalChoroplethNoData } from './map-data-layer-model.js';
import type { CanonicalIconPaint } from './map-descriptor-values.js';
import { compactGradientPercent, choroplethLegendGradientImage, type DerivedChoroplethLegend } from './map-choropleth-legend.js';
import { mapLegendRendererStyles } from './map-legend-renderer.styles.js';
import type { LyraMapChoroplethInterpolation, LyraMapLegendEntry } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

type LegendSession = Pick<MapServices, 'connection' | 'model' | 'pointer' | 'view'>;

interface MapLegendPanelState {
  readonly grouped: boolean;
  readonly isLine: boolean;
  readonly derivedLegend: DerivedChoroplethLegend;
  readonly openGuard: VetoWriteGuard;
  readonly categoriesGuard: VetoWriteGuard;
  readonly collapsed: boolean;
  gradientImage?: { stops: readonly (readonly [number, string])[]; interpolation?: LyraMapChoroplethInterpolation; image: string };
  legendLabel(): string;
}

const attachedScrollLayers = new WeakSet<Element>();

function ensureLegendChrome(host: MapHost): void {
  const root = host.shadowRoot;
  if (root) adoptStyles(root, mapLegendRendererStyles.cssText);
  if (!attachedScrollLayers.has(host)) {
    attachedScrollLayers.add(host);
    new GlassScrollLayer(host, '[part="legend"]');
  }
}

function renderLegendIcon(icon: CanonicalIconPaint): TemplateResult {
  const [x, y, width, height] = icon.viewBox;
  const { mode } = icon;
  return html`<svg
    class="legend-icon"
    viewBox=${`${x} ${y} ${width} ${height}`}
    focusable="false"
  ><path
      d=${icon.path}
      fill=${mode === 'stroke' ? 'none' : 'currentColor'}
      stroke=${mode === 'fill' ? 'none' : 'currentColor'}
      stroke-width=${icon.strokeWidth}
      stroke-linecap=${icon.lineCap}
      stroke-linejoin=${icon.lineJoin}
    ></path></svg>`;
}

function togglePanel(panel: MapLegendPanelState, session: LegendSession, host: MapHost): void {
  const { pointer } = session;
  if (!host.legendCollapsible || pointer.blocked()) return;
  const open = !host.legendOpen;
  const connection = session.connection;
  requestThenCommit({
    guard: panel.openGuard, requestDetail: { open },
    emitRequest: (detail, init: { cancelable: true }) => session.view.emit('lr-map-legend-panel-toggle-request', detail, init),
    commit: () => {
      if (host.isConnected && session.connection === connection && host.legendCollapsible && !pointer.blocked()) host.legendOpen = open;
    },
  });
}

function toggleCategory(
  panel: MapLegendPanelState,
  session: LegendSession,
  host: MapHost,
  entry: LyraMapLegendEntry,
  index: number,
): void {
  const value = entry.value;
  const connection = session.connection;
  const current = (): boolean => host.isConnected && session.connection === connection &&
    host.legendInteractive && host.legend[index] === entry && !session.pointer.blocked();
  if (value === undefined || !current()) return;
  const hidden = host.hiddenCategories;
  const wasHidden = hidden.includes(value);
  const next = wasHidden ? hidden.filter((key) => key !== value) : [...hidden, value];
  requestThenCommit({
    guard: panel.categoriesGuard, requestDetail: { value, visible: wasHidden, hiddenCategories: [...next] },
    emitRequest: (detail, init: { cancelable: true }) => session.view.emit('lr-map-legend-toggle-request', detail, init),
    commit: () => {
      if (!current()) return;
      host.hiddenCategories = next;
      const { view } = session;
      view.announcements.announcePolite(
        host.hiddenCategories.includes(value) === wasHidden
          ? view.localize('keyValueInputLimitReached', undefined, { max: view.formatLocaleNumber(hidden.length) })
          : view.localize(wasHidden ? 'legendTypeShown' : 'legendTypeHidden', undefined, { label: entry.label }),
      );
    },
  });
}

function renderRowContent(entry: LyraMapLegendEntry, noData?: CanonicalChoroplethNoData): TemplateResult {
  const paint = sanitizeCssColor(entry.color);
  return html`${entry.icon
                    ? html`<span
                        part="legend-swatch"
                        data-pattern=${entry.pattern}
                        data-icon="true"
                        aria-hidden="true"
                        inert
                        style=${styleMap(paint ? { color: paint } : {})}
                        >${renderLegendIcon(entry.icon as CanonicalIconPaint)}</span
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

function renderRow(
  panel: MapLegendPanelState,
  session: LegendSession,
  host: MapHost,
  entry: LyraMapLegendEntry,
  index: number,
): TemplateResult {
  const key = entry.value;
  const interactive = host.legendInteractive && key !== undefined;
  const visible = key === undefined || !host.hiddenCategories.includes(key);
  const checkbox = host.legendControlRole === 'checkbox';
  return html`<div
                  class="legend-row"
                  role="listitem"
                  aria-posinset=${String(index + 1)}
                  aria-setsize=${String(host.legendProjection.inputCount)}
                >
                  ${interactive
                    ? html`<button
                        part=${visible ? 'legend-toggle' : 'legend-toggle legend-toggle-hidden'}
                        type="button"
                        role=${checkbox ? 'checkbox' : nothing}
                        aria-pressed=${checkbox ? nothing : visible ? 'true' : 'false'}
                        aria-checked=${checkbox ? (visible ? 'true' : 'false') : nothing}
                        ?disabled=${session.view.interactionBlocked}
                        @click=${(): void => toggleCategory(panel, session, host, entry, index)}
                      >${renderRowContent(entry)}</button>`
                    : renderRowContent(entry)}
                </div>`;
}

function renderRows(panel: MapLegendPanelState, session: LegendSession, host: MapHost): unknown {
  if (!panel.grouped) {
    return host.legend.map((entry, index) => renderRow(panel, session, host, entry, index));
  }
  const sections: { group: string | undefined; rows: TemplateResult[] }[] = [];
  host.legend.forEach((entry, index) => {
    const row = renderRow(panel, session, host, entry, index);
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

function renderDisclosure(panel: MapLegendPanelState, session: LegendSession, host: MapHost): TemplateResult | typeof nothing {
  if (!host.legendCollapsible) return nothing;
  return html`<button
    part="legend-disclosure"
    type="button"
    aria-expanded=${host.legendOpen ? 'true' : 'false'}
    aria-controls="map-legend-list"
    ?disabled=${session.view.interactionBlocked}
    @click=${(): void => togglePanel(panel, session, host)}
  ><span part="legend-disclosure-icon" class="legend-disclosure-icon" aria-hidden="true"
    >${chevronIcon()}</span
    ><span>${panel.legendLabel()}</span></button>`;
}

function renderLegendGradient(panel: MapLegendPanelState, session: LegendSession, host: MapHost): TemplateResult | typeof nothing {
  const { view } = session;
  const explicit = host.legendGradient;
  const derived = panel.derivedLegend;
  const stops = explicit.length >= 2 ? explicit : derived.gradient;
  if (stops.length < 2) return nothing;
  const interpolation = explicit.length >= 2
    ? (panel.isLine ? 'linear' : session.model.canonicalChoropleth?.interpolation)
    : derived.interpolation;
  const lo = stops[0]!;
  const hi = stops[stops.length - 1]!;
  if (panel.gradientImage?.stops !== stops || panel.gradientImage.interpolation !== interpolation) {
    panel.gradientImage = { stops, interpolation, image: choroplethLegendGradientImage(stops, interpolation) };
  }
  const image = panel.gradientImage.image;
  const ticks = view._legendGradientTicksAssigned || explicit.length >= 2
    ? host.legendGradientTicks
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
  return html`<div class="legend-gradient" ?hidden=${panel.collapsed}>
    <span part="legend-lo">${host.legendGradientLoLabel ?? format(lo[0])}</span>
    ${marks.length === 0
      ? bar
      : html`<span class="gradient-track">${bar}<span class="gradient-ticks" part="legend-ticks">${marks.map(
          (tick) => html`<span
            part="legend-tick"
            style=${styleMap({ '--_lr-map-tick-position': `${compactGradientPercent(finiteRatio(tick.value, lo[0], hi[0]) * 100)}%` })}
            >${tick.label ?? format(tick.value)}</span
          >`,
        )}</span></span>`}
    <span part="legend-hi">${host.legendGradientHiLabel ?? format(hi[0])}</span>
  </div>`;
}

function renderDerivedRows(panel: MapLegendPanelState, session: LegendSession): TemplateResult | typeof nothing {
  const rows = panel.derivedLegend.rows;
  if (rows.length === 0) return nothing;
  return html`<div class="legend-list" part="legend-derived" role="list" ?hidden=${panel.collapsed}>${rows.map((entry, index) => html`<div
      class="legend-row"
      role="listitem"
      aria-posinset=${String(index + 1)}
      aria-setsize=${String(rows.length)}
    >${renderRowContent(entry, index === rows.length - 1 ? session.model.canonicalChoropleth?.noData : undefined)}</div>`)}</div>`;
}

function limitText(session: LegendSession, host: MapHost): string {
  const { view } = session;
  if (host.legend.length === 0) return view.localize('noData');
  return view.localize('paginationSummary', undefined, {
    start: view.formatLocaleNumber(1),
    end: view.formatLocaleNumber(host.legend.length),
    total: view.formatLocaleNumber(host.legendProjection.inputCount),
    itemLabel: view.localize('items', undefined, { count: host.legendProjection.inputCount }),
  });
}

export function renderLegendRegion(
  panel: MapLegendPanelState,
  session: LegendSession,
  host: MapHost,
  hasLegendCard: boolean,
  hasLegendStack: boolean,
): TemplateResult | typeof nothing {
  if (!hasLegendCard && !hasLegendStack) return nothing;
  ensureLegendChrome(host);
  const { view } = session;
  const legendCard = hasLegendCard
    ? html`<div
        part="legend"
        data-lr-glass-surface="scroll"
        id="map-legend"
        role="group"
        aria-label=${panel.legendLabel()}
        aria-controls=${view.failure || view.loading ? nothing : 'map-container'}
        data-truncated=${String(host.legendProjection.truncated)}
        data-placement=${host.legendPlacement}
        data-clearance=${host.legendClearance}
      ><slot name="legend-start"></slot><div class="glass-scroll-layer" aria-hidden="true"></div>${
        renderDisclosure(panel, session, host)}${
        renderLegendGradient(panel, session, host)}<div
          class="legend-list"
          role=${host.legend.length > 0 && !panel.grouped ? 'list' : nothing}
          id=${host.legendCollapsible ? 'map-legend-list' : nothing}
          ?hidden=${panel.collapsed}
        >${renderRows(panel, session, host)}</div>${
        renderDerivedRows(panel, session)}${
        host.legendProjection.truncated
          ? html`<div id="map-legend-limit" part="legend-limit" ?hidden=${panel.collapsed}>${limitText(session, host)}</div>`
          : nothing}<slot name="legend" ?hidden=${panel.collapsed}></slot></div>`
    : nothing;
  return hasLegendStack
    ? html`<div
        part="legend-stack"
        data-placement=${host.legendPlacement}
        data-clearance=${host.legendClearance}
      ><slot name="legend-before"></slot>${legendCard}<slot name="legend-after"></slot></div>`
    : legendCard;
}
