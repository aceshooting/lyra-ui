import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { chartDataTableVisible, renderChartDataTableToggle } from '../../../internal/chart-data-table.js';
import { formatCallerChartValue } from '../../../internal/chart-number-format.js';
import { projectFrozenRows, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { createInputMemo } from '../../../internal/input-memo.js';
import { getDisplayNames } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { svgChartStyles } from '../../../internal/svg-chart.styles.js';
import { nativeSvgTitle } from '../../../internal/svg-title.js';
import { TILE_MAP_LAYOUTS, customPosition, tileMapFraction, tileMapStateName, type LyraTileMapLayout, type LyraTileMapPosition } from './tile-layouts.js';
import { styles } from './tile-map.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartTableName, LYRA_DEFAULT_chartTableValue } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_map, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraTileMapLayout, LyraTileMapPosition };

/** @deprecated Use {@link LyraTileMapLayout}. */
export type TileMapLayout = LyraTileMapLayout;
/** @deprecated Use {@link LyraTileMapPosition}. */
export type TileMapPosition = LyraTileMapPosition;

export interface LyraTileMapRegion {
  readonly code: string;
  readonly value: number;
  /** Overrides the localized country name or the built-in US state name. */
  readonly label?: string;
}

export type {
  /** @deprecated Use {@link LyraTileMapRegion}. */
  LyraTileMapRegion as TileMapRegion,
};

const CODE = /^[A-Z0-9][A-Z0-9-]{0,11}$/u;
const LIMIT = 256;
/** Custom positions span a 64 by 64 grid, so no more squares than that can ever be placed. */
const GRID_CELLS = 64 * 64;

/** Keys of a caller's custom tile record, fail-closed for hostile objects. Enumeration stops after
 * as many keys as the grid has cells, so a huge record or proxy never has every key inspected.
 * Placement then reads only own data positions, so inherited keys place nothing. */
function customTileCodes(tiles: object): readonly string[] {
  const codes: string[] = [];
  let visited = 0;
  try {
    for (const code in tiles) {
      if (++visited > GRID_CELLS) break;
      if (CODE.test(code)) codes.push(code);
    }
  } catch {
    return codes;
  }
  return codes;
}

function regionRow(entry: unknown): LyraTileMapRegion | undefined {
  if (!entry || typeof entry !== 'object') return undefined;
  const raw = readOwnDataValue(entry, 'code');
  const code = typeof raw === 'string' && raw.length <= 12 ? raw.toUpperCase() : '';
  const value = readOwnDataValue(entry, 'value');
  if (!CODE.test(code) || typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const label = readOwnDataValue(entry, 'label');
  return { code, value, ...(typeof label === 'string' && label.trim() ? { label: label.slice(0, 256) } : {}) };
}

function tileColor(value: number, min: number, max: number): string {
  const fraction = tileMapFraction(value, min, max);
  const half = fraction <= 0.5 ? 1 : 2;
  const percent = Math.round((fraction * 2 - (half - 1)) * 100);
  return `color-mix(in srgb, var(--lr-color-chart-sequential-${half}), var(--lr-color-chart-sequential-${half + 1}) ${percent}%)`;
}

function resolveRegionName(code: string, label: string | undefined, states: boolean, locale: string): string {
  if (label) return label;
  if (states) return tileMapStateName(code);
  if (!/^(?:[A-Z]{2}|\d{3})$/u.test(code)) return code;
  // A structurally valid region code is never rejected, and the cached constructor takes a
  // validated locale, so this lookup cannot throw.
  return getDisplayNames(locale, { type: 'region' }).of(code) ?? code;
}

function projectTileMap(
  regions: readonly LyraTileMapRegion[],
  tiles: Readonly<Record<string, LyraTileMapPosition>> | undefined,
  rawLayout: LyraTileMapLayout,
  valueFormatter: ((value: number) => string) | undefined,
  locale: string,
) {
  const rows = projectFrozenRows(regions, regionRow, LIMIT, [], row => row.code);
  const values = new Map(rows.map(row => [row.code, row]));
  const cells = new Map<string, LyraTileMapPosition>();
  const custom = Boolean(tiles && typeof tiles === 'object');
  const layout = rawLayout === 'world' || rawLayout === 'us-states' ? rawLayout : 'europe';
  if (custom) {
    const source = tiles!;
    const occupied = new Set<number>();
    const place = (code: string): void => {
      const pos = customPosition(source, code);
      if (!pos) return;
      const key = pos[1] * 64 + pos[0];
      if (!occupied.has(key)) cells.set(code, pos);
      occupied.add(key);
    };
    // Valued regions claim their squares first; the rest of the caller's grid then fills in as
    // no-data squares, like the built-in layouts.
    for (const { code } of rows) place(code);
    for (const code of customTileCodes(source)) if (!values.has(code)) place(code);
  } else {
    for (const [code, pos] of TILE_MAP_LAYOUTS[layout]) cells.set(code, pos);
  }
  const states = !custom && layout === 'us-states';
  const ranked = [...rows].sort((a, b) => b.value - a.value);
  const plotted = ranked.filter(row => cells.has(row.code));
  const max = plotted[0]?.value ?? 0;
  const min = plotted.at(-1)?.value ?? 0;
  const format = (value: number) => formatCallerChartValue(valueFormatter, value, locale);
  // Each region's name and formatted value feed both the plot and the table; resolve them once.
  const resolved = new Map(rows.map(row => [row.code, {
    name: resolveRegionName(row.code, row.label, states, locale),
    value: format(row.value),
  }]));
  const cellNames = new Map<string, string>();
  for (const code of cells.keys()) {
    cellNames.set(code, resolved.get(code)?.name ?? resolveRegionName(code, undefined, states, locale));
  }
  const width = Math.max(0, ...[...cells.values()].map(pos => pos[0])) + 1;
  const height = Math.max(0, ...[...cells.values()].map(pos => pos[1])) + 1;
  const minText = plotted.length ? format(min) : '';
  const maxText = plotted.length ? format(max) : '';
  return { values, cells, ranked, plotted, min, max, minText, maxText, resolved, cellNames, width, height };
}

/**
 * Peer-free geographic comparison using equal-sized tiles, a sequential legend and a ranked native
 * data table. Region positions are schematic and do not represent boundaries or land area.
 * @customElement lr-tile-map
 * @csspart base - The containing figure.
 * @csspart plot - The geographic SVG grid.
 * @csspart tile - A square for one region.
 * @csspart legend - The scale and its minimum and maximum. Absent while `withoutLegend` is set.
 * @csspart data-table-toggle - The disclosure button rendered when `dataTableToggle` is set.
 * @csspart table - The ranked numeric alternative.
 * @csspart empty - The localized message shown when no region can be plotted.
 * @status experimental
 * @since 35.0.0
 */
export class LyraTileMap extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chartData: LYRA_DEFAULT_chartData,
    chartTableName: LYRA_DEFAULT_chartTableName,
    chartTableValue: LYRA_DEFAULT_chartTableValue,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    map: LYRA_DEFAULT_map,
    noData: LYRA_DEFAULT_noData,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, svgChartStyles, styles];

  /** At most 256 records, identified by case-insensitive region code. The first valid duplicate wins. */
  @property({ attribute: false }) regions: readonly LyraTileMapRegion[] = [];
  /** Built-in schematic arrangement. */
  @property({ converter: declaredDefaultConverter('europe') }) layout: LyraTileMapLayout = 'europe';
  /** Custom positions keyed by uppercase code. Each zero-based coordinate must be an integer from 0 to 63.
   *  At most 4,096 keys are enumerated. Reassign, or call `requestUpdate()` with no arguments
   *  after changing `regions` or `tiles` in place.
   *  Every placed code draws a square, valued or not, and names follow the locale rather than the
   *  built-in US state names. */
  @property({ attribute: false }) tiles?: Readonly<Record<string, LyraTileMapPosition>>;
  /** Accessible map name, also visible as the figure caption. Blank text falls back to the
   *  localized name and hides the caption. An authored empty host `aria-label` marks the plot
   *  decorative while the ranked table keeps a caption. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Heading for the formatted values in the legend and table. Omitted or whitespace-only, the
   *  localized heading is used; an explicit empty string shows no heading. */
  @property({ attribute: 'value-label', converter: optionalStringConverter }) valueLabel?: string;
  /** Display the ranked table visually, or start it expanded when `dataTableToggle` is set. It remains accessible when unset. */
  @property({ type: Boolean, attribute: 'with-data-table', reflect: true }) withDataTable = false;
  /** Renders a disclosure button to show or hide the ranked data table. Forced colors always show the
   *  table and hide the button. */
  @property({ type: Boolean, attribute: 'data-table-toggle', reflect: true }) dataTableToggle = false;
  /** Omits the built-in scale legend. Tile colors, titles and the ranked table stay intact. */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;
  /** Formats the legend endpoints, titles and table values. */
  @property({ attribute: false }) valueFormatter?: (value: number) => string;

  @state() private dataTableExpandedOverride: boolean | null = null;
  private readonly dataTableId = nextId('tile-map-data-table');
  private projection?: ReturnType<typeof createInputMemo<Parameters<typeof projectTileMap>, ReturnType<typeof projectTileMap>>>;

  private get dataTableVisible(): boolean {
    return chartDataTableVisible(this.withDataTable, this.dataTableToggle, this.dataTableExpandedOverride);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('withDataTable') || changed.has('dataTableToggle')) {
      this.dataTableExpandedOverride = null;
    }
  }

  override disconnectedCallback(): void {
    this.projection = undefined;
    this.dataTableExpandedOverride = null;
    super.disconnectedCallback();
  }

  /** A keyless call re-reads `regions` and `tiles` after the caller mutated them in place. */
  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: Parameters<LyraElement['requestUpdate']>[2]): void {
    if (name === undefined) this.projection = undefined;
    super.requestUpdate(name, oldValue, options);
  }

  override render(): TemplateResult {
    this.projection ??= createInputMemo(projectTileMap);
    const { values, cells, ranked, plotted, min, max, minText, maxText, resolved, cellNames, width, height } =
      this.projection(this.regions, this.tiles, this.layout, this.valueFormatter, this.effectiveLocale);
    // Blank text never names anything. An authored empty host aria-label marks the plot
    // decorative; the ranked table, which carries the same values, keeps a real caption.
    const authored = hostAriaLabel(this);
    const caption = normalizeLabel(this.label);
    const name = normalizeLabel(authored) ?? caption ?? this.localize('map');
    const plotName = authored === '' ? undefined : name;
    const noData = this.localize('noData');
    const heading = this.valueLabel === '' ? '' : normalizeLabel(this.valueLabel) ?? this.localize('chartTableValue');
    return html`<figure part="base">
      <figcaption>${caption ?? ''}</figcaption>
      ${plotted.length ? html`<svg part="plot" role=${plotName ? 'img' : nothing} aria-label=${plotName ?? nothing}
        aria-hidden=${plotName ? nothing : 'true'} viewBox=${`0 0 ${width * 24} ${height * 24}`}>
        ${[...cells].map(([code, [col, row]]) => {
          const region = values.get(code);
          const text = resolved.get(code);
          const title = this.localize('chartValueLabel', undefined, {
            label: cellNames.get(code) ?? code, value: text?.value ?? noData,
          });
          // Text sizes are viewBox user units, like the squares, so a code stays inside its square at any text zoom.
          return svg`<g transform=${`translate(${col * 24} ${row * 24})`}>${nativeSvgTitle(title)}
            <rect part="tile" data-code=${code} ?data-valued=${!!region} x="1" y="1" width="22" height="22" rx="2"
              fill=${region ? tileColor(region.value, min, max) : 'var(--lr-color-surface)'}></rect>
            <text x="12" y="12" text-anchor="middle" dominant-baseline="central" font-size="7" stroke-width="1.5">${code.slice(0, 3)}</text></g>`;
        })}
      </svg>${this.withoutLegend
        ? nothing
        : html`<div part="legend">${heading ? html`<span>${heading}</span>` : nothing}<bdi>${minText}</bdi><span class="ramp"></span><bdi>${maxText}</bdi></div>`}` : html`<p part="empty">${noData}</p>`}
      ${ranked.length ? html`${renderChartDataTableToggle(
        this.dataTableToggle,
        this.dataTableVisible,
        this.dataTableId,
        this.dataTableToggle ? this.localize('chartData') : '',
        () => { this.dataTableExpandedOverride = !this.dataTableVisible; },
      )}<div id=${this.dataTableId} class=${this.dataTableVisible ? '' : 'accessible-table'}><table part="table"><caption>${name}</caption>
        <thead><tr><th scope="col">${this.localize('chartTableName')}</th><th scope="col">${heading}</th></tr></thead>
        <tbody>${ranked.map(row => html`<tr><th scope="row"><bdi>${resolved.get(row.code)!.name}</bdi></th><td><bdi>${resolved.get(row.code)!.value}</bdi></td></tr>`)}</tbody>
      </table></div>` : nothing}
    </figure>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-tile-map': LyraTileMap;
  }
}
