import { html, nothing, svg, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { formatCallerChartValue } from '../../../internal/chart-number-format.js';
import { projectFrozenRows, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { getDisplayNames } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { TILE_MAP_LAYOUTS, customPosition, tileMapFraction, tileMapStateName, type TileMapLayout, type TileMapPosition } from './tile-layouts.js';
import { styles } from './tile-map.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartTableName, LYRA_DEFAULT_chartTableValue } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_map, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { TileMapLayout, TileMapPosition } from './tile-layouts.js';

export interface TileMapRegion {
  readonly code: string;
  readonly value: number;
  /** Overrides the localized country name or the built-in US state name. */
  readonly label?: string;
}

const CODE = /^[A-Z0-9][A-Z0-9-]{0,11}$/u;
const LIMIT = 256;

function regionRow(entry: unknown): TileMapRegion | undefined {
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

/**
 * Peer-free geographic comparison using equal-sized tiles, a sequential legend and a ranked native
 * data table. Region positions are schematic and do not represent boundaries or land area.
 * @customElement lr-tile-map
 * @csspart base - The containing figure.
 * @csspart plot - The geographic SVG grid.
 * @csspart tile - A square for one region.
 * @csspart legend - The scale and its minimum and maximum.
 * @csspart table - The ranked numeric alternative.
 * @status experimental
 * @since unreleased
 */
export class LyraTileMap extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chartTableName: LYRA_DEFAULT_chartTableName,
    chartTableValue: LYRA_DEFAULT_chartTableValue,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    map: LYRA_DEFAULT_map,
    noData: LYRA_DEFAULT_noData,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** At most 256 records, identified by case-insensitive region code. The first valid duplicate wins. */
  @property({ attribute: false }) regions: readonly TileMapRegion[] = [];
  /** Built-in schematic arrangement. */
  @property() layout: TileMapLayout = 'europe';
  /** Custom positions keyed by uppercase code. Each zero-based coordinate must be an integer from 0 to 63. */
  @property({ attribute: false }) tiles?: Readonly<Record<string, TileMapPosition>>;
  /** Accessible map name, also visible as the figure caption. */
  @property() label = '';
  /** Heading for the formatted values in the legend and table. */
  @property({ attribute: 'value-label' }) valueLabel = '';
  /** Display the ranked table visually. It remains accessible when unset. */
  @property({ type: Boolean, attribute: 'with-data-table' }) withDataTable = false;
  /** Formats the legend endpoints, titles and table values. */
  @property({ attribute: false }) valueFormatter?: (value: number) => string;

  private regionName(code: string, label?: string): string {
    if (label) return label;
    if (this.layout === 'us-states') return tileMapStateName(code);
    if (!/^(?:[A-Z]{2}|\d{3})$/u.test(code)) return code;
    try { return getDisplayNames(this.effectiveLocale, { type: 'region' }).of(code) ?? code; }
    catch { return code; }
  }

  override render(): TemplateResult {
    const rows = projectFrozenRows(this.regions, regionRow, LIMIT, [], row => row.code);
    const values = new Map(rows.map(row => [row.code, row]));
    const cells = new Map<string, TileMapPosition>();
    if (this.tiles && typeof this.tiles === 'object') {
      const occupied = new Set<number>();
      for (const { code } of rows) {
        const pos = customPosition(this.tiles, code);
        if (!pos) continue;
        const key = pos[1] * 64 + pos[0];
        if (!occupied.has(key)) cells.set(code, pos);
        occupied.add(key);
      }
    } else {
      const layout = this.layout === 'world' || this.layout === 'us-states' ? this.layout : 'europe';
      for (const [code, pos] of TILE_MAP_LAYOUTS[layout]) cells.set(code, pos);
    }
    const ranked = [...rows].sort((a, b) => b.value - a.value);
    const plotted = ranked.filter(row => cells.has(row.code));
    const max = plotted[0]?.value ?? 0;
    const min = plotted.at(-1)?.value ?? 0;
    const name = hostAriaLabel(this) ?? (this.label || this.localize('map'));
    const heading = this.valueLabel || this.localize('chartTableValue');
    const format = (value: number) => formatCallerChartValue(this.valueFormatter, value, this.effectiveLocale);
    const width = Math.max(0, ...[...cells.values()].map(pos => pos[0])) + 1;
    const height = Math.max(0, ...[...cells.values()].map(pos => pos[1])) + 1;
    return html`<figure part="base">
      <figcaption>${this.label}</figcaption>
      ${plotted.length ? html`<svg part="plot" role="img" aria-label=${name} viewBox=${`0 0 ${width * 24} ${height * 24}`}>
        ${[...cells].map(([code, [col, row]]) => {
          const region = values.get(code);
          const title = this.localize('chartValueLabel', undefined, { label: this.regionName(code, region?.label), value: region ? format(region.value) : this.localize('noData') });
          return svg`<g transform=${`translate(${col * 24} ${row * 24})`} aria-label=${title}><title .textContent=${title}></title>
            <rect part="tile" data-code=${code} ?data-valued=${!!region} x="1" y="1" width="22" height="22" rx="2"
              fill=${region ? tileColor(region.value, min, max) : 'var(--lr-color-surface)'}></rect>
            <text x="12" y="12" text-anchor="middle" dominant-baseline="central">${code.slice(0, 3)}</text></g>`;
        })}
      </svg><div part="legend"><span>${heading}</span><bdi>${format(min)}</bdi><span class="ramp"></span><bdi>${format(max)}</bdi></div>` : html`<p>${this.localize('noData')}</p>`}
      ${ranked.length ? html`<div class=${this.withDataTable ? '' : 'accessible-table'}><table part="table"><caption>${name}</caption>
        <thead><tr><th scope="col">${this.localize('chartTableName')}</th><th scope="col">${heading}</th></tr></thead>
        <tbody>${ranked.map(row => html`<tr><th scope="row"><bdi>${this.regionName(row.code, row.label)}</bdi></th><td><bdi>${format(row.value)}</bdi></td></tr>`)}</tbody>
      </table></div>` : nothing}
    </figure>`;
  }
}
