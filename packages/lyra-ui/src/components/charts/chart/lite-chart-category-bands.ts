import { svg, nothing } from 'lit';
import { sanitizeCssColor } from '../../../internal/safe-css.js';

/** A labelled, inclusive range of categories. Numeric endpoints are zero-based indices;
 * string endpoints match the first exact label (or category ID for prepared category data). */
export interface LyraLiteChartCategoryBand {
  readonly start: number | string;
  readonly end: number | string;
  readonly label: string;
  readonly accessibleLabel?: string;
  readonly placement?: 'behind' | 'strip';
  readonly fill?: string;
  readonly pattern?: 'solid' | 'diagonal';
}

interface BandRange {
  readonly band: LyraLiteChartCategoryBand;
  readonly start: number;
  readonly end: number;
}

// The chart's sorted sample can pack source rows into adjacent slots in a scrolling plot.
function samplePosition(sample: readonly number[], value: number): number {
  let lo = 0;
  let hi = sample.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (sample[mid]! < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function resolveCategoryBands(
  bands: readonly LyraLiteChartCategoryBand[], keys: readonly string[], count: number,
  sample?: readonly number[],
): BandRange[] {
  if (!Array.isArray(bands) || !bands.length || !count) return [];
  const indexes = new Map<string, number>();
  keys.forEach((key, index) => { if (!indexes.has(key)) indexes.set(key, index); });
  const indexOf = (value: number | string) => typeof value === 'string' ? indexes.get(value) ?? -1 : value;
  const ranges: BandRange[] = [];
  for (const band of bands) {
    if (!band || typeof band.label !== 'string' || !band.label.trim()) continue;
    const start = indexOf(band.start);
    const end = indexOf(band.end);
    if (Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start <= end && end < count) {
      const first = sample ? sample[samplePosition(sample, start)] : start;
      const last = sample ? sample[samplePosition(sample, end + 1) - 1] : end;
      if (first !== undefined && last !== undefined && first <= last) ranges.push({ band, start: first, end: last });
    }
  }
  return ranges;
}

export function renderCategoryBands(
  ranges: readonly BandRange[],
  bounds: (start: number, end: number) => readonly [number, number] | undefined,
  idPrefix: string, plotY: number, plotHeight: number, stripHeight: number, fontSize: number,
) {
  return ranges.map(({ band, start, end }, index) => {
    const edges = bounds(start, end);
    if (!edges) return nothing;
    const [left, right] = edges;
    const width = right - left;
    const strip = band.placement === 'strip';
    const y = strip ? plotY - stripHeight : plotY;
    const height = strip ? stripHeight : plotHeight;
    if (width <= 0 || height <= 0) return nothing;
    const id = `${idPrefix}-band-${index}`;
    const color = sanitizeCssColor(band.fill) ?? 'var(--lr-chart-category-band-fill, var(--lr-color-brand-quiet))';
    const diagonal = band.pattern === 'diagonal';
    return svg`<g part="category-band" role="img" aria-label=${(typeof band.accessibleLabel === 'string' && band.accessibleLabel.trim()) || band.label}>
      <defs>
        <clipPath id=${id}><rect x=${left} y=${y} width=${width} height=${height}></rect></clipPath>
        ${diagonal ? svg`<pattern id=${`${id}-pattern`} patternUnits="userSpaceOnUse" width="8" height="8">
          <path d="M-2 2L2 -2M0 8L8 0M6 10L10 6" fill="none" stroke=${color}></path>
        </pattern>` : nothing}
      </defs>
      <rect part="category-band-fill" x=${left} y=${y} width=${width} height=${height}
        fill=${diagonal ? `url(#${id}-pattern)` : color}></rect>
      <text part="category-band-label" x=${left + width / 2} y=${y + Math.min(height / 2, fontSize)}
        dominant-baseline="central" text-anchor="middle" clip-path=${`url(#${id})`}>${band.label}</text>
    </g>`;
  });
}
