import type { LyraSeriesSample } from '../../../utilities/data-preparation.js';

type TimeSamples = { readonly samples: readonly (LyraSeriesSample | null)[] };

export interface LyraLiteChartTimeComparison {
  /**
   * Styling and maximum sample distance in milliseconds, keyed by prepared series id. `boundOnly`
   * makes a series a pure band edge: it still bounds every band naming it, and its values stay in
   * the accessible data list, but it draws no stroke or points and has no legend entry, readout row
   * or keyboard stop.
   */
  readonly series?: Readonly<Record<string, {
    readonly dash?: boolean | readonly number[];
    readonly tolerance?: number;
    readonly boundOnly?: boolean;
    readonly legend?: boolean;
    readonly legendGroup?: string;
  }>>;
  /** Fill between the two curves wherever their continuous segments overlap. Set `legend: true` to
   *  render a non-interactive band swatch entry for this band inside `with-legend`. */
  readonly bands?:
    | readonly {
        readonly lower: string;
        readonly upper: string;
        readonly label: string;
        readonly opacity?: number;
      }[]
    | readonly {
        readonly lower: string;
        readonly upper: string;
        readonly label: string;
        readonly opacity?: number;
        readonly legend?: boolean;
      }[];
  /** A plain-text readout for pointer position and keyboard-focused observations. */
  readonly format?: (time: number, rows: readonly LyraLiteChartTimeReading[]) => string;
}
export interface LyraLiteChartTimeReading {
  readonly id: string;
  readonly label: string;
  readonly sampleTime: number | null;
  readonly value: number | null;
}

/** The sample nearest `time` within `tolerance`. A time strictly inside a null gap (between the
 *  last sample before the gap and the first after it) has no nearest sample, even when one of
 *  those neighbours lies within tolerance. */
export function nearestTimeSample(series: TimeSamples, time: number, tolerance: number): LyraSeriesSample | undefined {
  let nearest: LyraSeriesSample | undefined;
  let previous: LyraSeriesSample | undefined;
  for (const point of series.samples) {
    if (!point) continue;
    if (point.breakBefore && previous && previous.x < time && time < point.x) return undefined;
    if (!nearest || Math.abs(point.x - time) < Math.abs(nearest.x - time)) nearest = point;
    previous = point;
  }
  return nearest && Math.abs(nearest.x - time) <= tolerance ? nearest : undefined;
}

function segments(series: TimeSamples) {
  const segments: [LyraSeriesSample, LyraSeriesSample][] = [];
  let previous: LyraSeriesSample | null = null;
  for (const point of series.samples) {
    if (previous && point && !point.breakBefore && point.x > previous.x && point.y !== null && previous.y !== null) segments.push([previous, point]);
    previous = point;
  }
  return segments;
}

export function timeBandPath(lower: TimeSamples, upper: TimeSamples,
  x: (time: number) => number, y: (value: number) => number): string {
  const low = segments(lower), high = segments(upper);
  const position = ([a, b]: [LyraSeriesSample, LyraSeriesSample], time: number) => {
    const fraction = (time - a.x) / (b.x - a.x);
    return `${x(time)},${y((1 - fraction) * a.y! + fraction * b.y!)}`;
  };
  let path = '', i = 0, j = 0;
  while (i < low.length && j < high.length) {
    const a = low[i]!, b = high[j]!;
    const start = Math.max(a[0].x, b[0].x), end = Math.min(a[1].x, b[1].x);
    if (start < end) path += `M${position(a, start)}L${position(a, end)}L${position(b, end)}L${position(b, start)}Z`;
    if (a[1].x <= b[1].x) i++;
    if (b[1].x <= a[1].x) j++;
  }
  return path;
}
