import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { chartPaletteColor, chartValueFractionDigits } from '../../../internal/chart-number-format.js';
import { callerFormatterString } from '../../../internal/caller-format.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { getPlainListFormat } from '../../../internal/intl-cache.js';
import { chartTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { LYRA_VARIANT_VALUES } from '../../../internal/variant-values.js';
import type { LyraVariant } from '../../../internal/variants.js';
import { styles } from './category-bar.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_categoryBarMarker, LYRA_DEFAULT_categoryBarRange } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chart, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** Context in which a value is formatted. */
export type LyraCategoryBarValueRole = 'start' | 'end' | 'tick' | 'marker';

/** Caller-owned display text for range endpoints, scale labels or the marker value. */
export type LyraCategoryBarValueFormatter = (value: number, role?: LyraCategoryBarValueRole) => string;

/** A labelled comparison point on the absolute scale. */
export interface LyraCategoryBarMarker {
  readonly value: number;
  readonly label: string;
  readonly variant?: LyraVariant;
}

function categoryColor(variant: unknown, index: number): string {
  return (LYRA_VARIANT_VALUES as readonly unknown[]).includes(variant)
    ? `var(--lr-color-${variant as LyraVariant}-fill-loud)`
    : chartPaletteColor(index);
}

/** Accepts only finite numbers or trimmed non-empty numeric strings, normalizing `-0` to `0`. */
function parseMarkerValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value + 0 : null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed + 0 : null;
  }
  return null;
}

interface ResolvedRange {
  readonly index: number;
  readonly offset: number;
  readonly start: number;
  readonly end: number;
  readonly width: number;
  readonly color: string;
}

/**
 * `<lr-category-bar>` — one horizontal bar split into consecutive threshold ranges, with an
 * optional marker pointing at a value on the same scale.
 *
 * `values` lists the width of each range, in order from the inline start: `[40, 30, 30]` draws
 * ranges 0 to 40, 40 to 70 and 70 to 100. Non-finite and negative widths count as zero and draw
 * nothing. Each range takes its color from the matching entry of `variants`, otherwise from the
 * categorical chart palette by position. The scale runs from `min` to `min` plus the sum of `values`; a `marker`
 * outside it is pinned to the nearer end while its text keeps the real value.
 *
 * The host's content is a labeled group whose text is read by assistive technology: with a
 * `marker` it names the value and the range it falls in ("Marker at 62, in range 40 to 70"),
 * otherwise it lists every range. The drawing, the marker and the optional boundary labels
 * (`withLabels`) are decorative (`aria-hidden`). Numbers are formatted for the effective locale
 * unless a host-only `valueFormatter` is supplied. Its second argument is `start` or `end`
 * for range endpoints, `tick` for visible scale labels, and `marker` for the marker value.
 * A formatter that throws or returns a non-string falls back to the locale format for that value.
 *
 * `markers` adds named comparison points beside the single `marker`. A legend displays their
 * names and values. Each one contributes its named range to the accessible description.
 * With `withLabels`, the scale's end value keeps its own space at the inline end: a narrow
 * trailing range's start value is truncated before it rather than painted underneath.
 * `values`, `variants` and `markers` are owned collections: each assignment is detached into a frozen
 * snapshot of at most the first 10,000 entries, so later caller mutation has no effect until a new
 * array is assigned. When values or markers were left out by the limit, the scale is partial:
 * `[part="limit"]` says so, and a later change of it is announced.
 *
 * @customElement lr-category-bar
 * @csspart base - The labeled group.
 * @csspart bar - The track holding every range.
 * @csspart range - One threshold range.
 * @csspart marker - A finite single or labelled comparison marker.
 * @csspart marker-legend - Visible names and values for the labelled markers.
 * @csspart labels - The row of boundary values shown with `with-labels`.
 * @csspart range-label - One boundary value, at the start of its range or at the scale's end.
 * @csspart description - The visually hidden text that names the marker's range or lists every range.
 * @csspart empty - The localized no-data text shown when no range has a positive width.
 * @csspart limit - Notice that values or markers were left out because the input limit was reached.
 * @cssprop [--lr-category-bar-size=var(--lr-size-0-5rem)] - Block size of the bar.
 * @cssprop [--lr-category-bar-marker-color=var(--lr-color-text)] - Color of the marker.
 * @status experimental
 * @since 33.2.0
 */
export class LyraCategoryBar extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    categoryBarMarker: LYRA_DEFAULT_categoryBarMarker,
    categoryBarRange: LYRA_DEFAULT_categoryBarRange,
    chart: LYRA_DEFAULT_chart,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    noData: LYRA_DEFAULT_noData,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['values', 'variants', 'markers']);

  static override styles = [LyraElement.styles, chartTokens, styles, srOnly];

  /** Width of each consecutive range, from the inline start. Assigned arrays are detached. */
  @property({ attribute: false }) values: readonly number[] = [];

  /** Semantic color of each range, matched by position. Missing or unknown entries use the
   *  categorical chart palette. Assigned arrays are detached. */
  @property({ attribute: false }) variants?: readonly LyraVariant[];

  /** Absolute scale origin. Blank or non-finite input starts the scale at zero. */
  @property({ converter: blankNumberConverter(0) }) min = 0;

  /** Labelled comparison markers in addition to the single marker. Each needs a nonblank label
   *  and finite absolute value. Unknown variants use the categorical palette. */
  @property({ attribute: false }) markers: readonly LyraCategoryBarMarker[] = [];

  /** A value on the bar's scale to point at. Unset or non-finite draws no marker; a programmatic
   *  blank string, boolean or other non-numeric write draws none either. A numeric string is drawn
   *  and formatted as its number and `-0` as `0`; the property itself keeps what was written. */
  // numeric-guard-exempt: parseMarkerValue() maps every non-finite or non-numeric value to no marker.
  @property({ converter: blankNumberConverter(undefined) }) marker?: number;

  /** Accessible name for the group. A host `aria-label` wins over it; blank falls back to a
   *  localized generic chart name. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Shows each range's start value, and the scale's end, under the bar. */
  @property({ type: Boolean, reflect: true, attribute: 'with-labels' }) withLabels = false;

  /** Omits the visible comparison-marker legend (`[part="marker-legend"]`). Marker ticks and the accessible description stay intact. */
  @property({ type: Boolean, reflect: true, attribute: 'without-legend' }) withoutLegend = false;

  /** Optional display formatter for scale labels, the marker value and the accessible
   *  description. Host-only (no attribute); unset uses the locale's number format. */
  @property({ attribute: false }) valueFormatter?: LyraCategoryBarValueFormatter;

  private resolveRanges(min: number): ResolvedRange[] {
    const values: unknown = this.values;
    if (!Array.isArray(values)) return [];
    const variants: unknown = this.variants;
    const variantList = Array.isArray(variants) ? (variants as readonly unknown[]) : [];
    const ranges: ResolvedRange[] = [];
    let offset = 0;
    (values as readonly unknown[]).forEach((value, index) => {
      const width = typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
      const variant = variantList[index];
      ranges.push({
        index,
        offset,
        start: min + offset,
        end: min + (offset + width),
        width,
        color: categoryColor(variant, index),
      });
      offset += width;
    });
    return ranges;
  }

  private formatValue(value: number, role: LyraCategoryBarValueRole): string {
    return callerFormatterString(this.valueFormatter, value, role) ??
      this.formatLocaleNumber(value, { maximumFractionDigits: chartValueFractionDigits(value) });
  }

  private rangeText(range: ResolvedRange): string {
    return this.localize('categoryBarRange', undefined, {
      start: this.formatValue(range.start, 'start'),
      end: this.formatValue(range.end, 'end'),
    });
  }

  /** The drawn range containing `value`; a value off the scale belongs to the nearer end range. */
  private markerDescription(drawn: readonly ResolvedRange[], value: number, text: string): string {
    let low = 0;
    let high = drawn.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (value < drawn[middle]!.end) high = middle;
      else low = middle + 1;
    }
    const range = drawn[low]!;
    return this.localize('categoryBarMarker', undefined, {
      value: text, start: this.formatValue(range.start, 'start'), end: this.formatValue(range.end, 'end'),
    });
  }

  private comparisonMarkers(drawn: readonly ResolvedRange[]) {
    const points: { value: number; color: string; caption: string; description: string }[] = [];
    if (!isRuntimeArray(this.markers)) return points;
    for (const [index, item] of this.markers.entries()) {
      if (!isSafeNonArrayObject(item)) continue;
      const value = readOwnDataValue(item, 'value');
      const label = normalizeLabel(readOwnDataValue(item, 'label'));
      if (typeof value !== 'number' || !Number.isFinite(value) || !label) continue;
      const text = this.formatValue(value, 'marker');
      points.push({
        value, color: categoryColor(readOwnDataValue(item, 'variant'), index),
        caption: this.localize('chartValueLabel', undefined, { label, value: text }),
        description: this.localize('chartValueLabel', undefined, { label, value: this.markerDescription(drawn, value, text) }),
      });
    }
    return points;
  }

  private readonly announcements = new AnnouncementSinkController(this);

  private inputLimitMessage(): string {
    return publicCollectionTruncation(this, 'values') || publicCollectionTruncation(this, 'markers')
      ? this.localize('chartInputLimit') : '';
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const notice = this.inputLimitMessage();
    this.announcements.transition('input-limit', notice ? 'limited' : 'ready', notice, 'polite');
  }

  private percent(value: number, total: number): string {
    return `${Math.min(1, Math.max(0, value / total)) * 100}%`;
  }

  /** The boundary values. The last range shares its width with the end value. The first value and
   *  the end value stay whole on a range narrower than their text; the label next to the narrower one
   *  gives up the missing width, so the other boundary values keep their places. */
  private renderLabels(drawn: readonly ResolvedRange[], min: number, total: number): TemplateResult {
    const last = drawn.length - 1;
    const yielding = drawn[0]!.width <= drawn[last]!.width ? 1 : last - 1;
    const size = (index: number) => ({
      '--_lr-category-bar-label-inline-size': this.percent(drawn[index]!.width, total),
      '--_lr-category-bar-label-shrink': index === yielding ? '1000' : '1',
    });
    const text = (index: number) => this.formatValue(drawn[index]!.start, 'tick');
    const first = html`<span class="value">${text(0)}</span>`;
    return html`<div part="labels" aria-hidden="true">${drawn.slice(0, -1).map((_, index) => html`<span
      part="range-label" ?data-start=${index === 0} style=${styleMap(size(index))}>${index === 0 ? first : text(index)}</span>`)}<span
      class="last-range" style=${styleMap(size(last))}><span part="range-label" ?data-start=${last === 0}
      >${last === 0 ? first : text(last)}</span><span part="range-label" data-end
      ><span class="value">${this.formatValue(min + total, 'tick')}</span></span></span></div>`;
  }

  override render(): TemplateResult {
    const min = finiteNumber(this.min, 0);
    const ranges = this.resolveRanges(min);
    const last = ranges[ranges.length - 1];
    const total = last ? last.offset + last.width : 0;
    const name = hostAriaLabel(this) ?? normalizeLabel(this.label) ?? this.localize('chart');
    const message = this.inputLimitMessage();
    const notice = message ? html`<p part="limit">${message}</p>` : nothing;
    if (!(total > 0) || !Number.isFinite(total) || !Number.isFinite(min + total)) {
      return html`<div part="base" role="group" aria-label=${name}><p part="empty">${this.localize('noData')}</p>${notice}</div>`;
    }
    const drawn = ranges.filter((range) => range.width > 0);
    // Unset stays unset; only finite numbers and trimmed non-empty numeric strings draw a marker.
    const marker = parseMarkerValue(this.marker);
    const comparisons = this.comparisonMarkers(drawn);
    const descriptions = comparisons.map(point => point.description);
    if (marker !== null) descriptions.unshift(this.markerDescription(drawn, marker, this.formatValue(marker, 'marker')));
    const description = getPlainListFormat(this.effectiveLocale, { style: 'long', type: 'unit' }).format(
      descriptions.length ? descriptions : drawn.map(range => this.rangeText(range)),
    );
    return html`<div part="base" role="group" aria-label=${name}>
      <span part="description" class="sr-only">${description}</span>
      <div class="graphic" aria-hidden="true">
        <div part="bar">
          ${drawn.map(
            (range) => html`<span
              part="range"
              data-index=${range.index}
              style=${styleMap({
                insetInlineStart: this.percent(range.offset, total),
                insetInlineEnd: this.percent(total - (range.offset + range.width), total),
                '--_lr-category-bar-color': range.color,
              })}
            ></span>`,
          )}
        </div>
        ${marker === null
          ? nothing
          : html`<span part="marker" style=${styleMap({ insetInlineStart: this.percent(marker - min, total) })}></span>`}
        ${comparisons.map(point => html`<span part="marker" title=${point.caption} style=${styleMap({
          insetInlineStart: this.percent(point.value - min, total), '--_lr-category-marker-color': point.color,
        })}></span>`)}
      </div>
      ${this.withLabels
        ? this.renderLabels(drawn, min, total)
        : nothing}
      ${!this.withoutLegend && comparisons.length ? html`<div part="marker-legend" aria-hidden="true">
        ${comparisons.map(point => html`<span class="legend-item"><i aria-hidden="true" style=${styleMap({
          '--_lr-category-marker-color': point.color,
        })}></i><bdi>${point.caption}</bdi></span>`)}
      </div>` : nothing}
      ${notice}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-category-bar': LyraCategoryBar;
  }
}
