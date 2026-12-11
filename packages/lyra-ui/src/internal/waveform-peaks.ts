import { finiteNumber, finiteRange } from './numbers.js';

/** Largest whole-recording peak array a waveform admits; a longer array is rejected unread. */
export const MAX_WAVEFORM_PEAKS = 65_536;

export interface AdmittedWaveformPeaks {
  /** Frozen `0..1` amplitudes, one per caller position. */
  readonly peaks: readonly number[];
  /** True when the caller supplied an array that could not be admitted (too long or unreadable). */
  readonly invalid: boolean;
}

const EMPTY: readonly number[] = Object.freeze([]);

/** Snapshots caller peaks. Every position survives: a non-finite or non-number entry becomes `0`
 *  rather than shifting later samples earlier in time, and a hostile getter only zeroes its own
 *  entry. A non-array is "no peaks"; an over-long or unreadable array is invalid. */
export function admitWaveformPeaks(value: unknown): AdmittedWaveformPeaks {
  let length: number;
  try {
    if (!Array.isArray(value)) return { peaks: EMPTY, invalid: false };
    length = value.length;
  } catch {
    return { peaks: EMPTY, invalid: true };
  }
  if (!Number.isSafeInteger(length) || length < 0 || length > MAX_WAVEFORM_PEAKS) return { peaks: EMPTY, invalid: true };
  const peaks = new Array<number>(length);
  for (let index = 0; index < length; index += 1) {
    let entry: unknown;
    try {
      entry = (value as unknown[])[index];
    } catch {
      entry = 0;
    }
    peaks[index] = typeof entry === 'number' && Number.isFinite(entry) ? finiteRange(entry, 0, 0, 1) : 0;
  }
  return { peaks: Object.freeze(peaks), invalid: false };
}

/** Builds only the bars a canvas can physically display without changing the source array.
 *  Each pre-endpoint group keeps its maximum so a narrow spike remains visible; the endpoint gets
 *  its own final column so it remains an exact sample rather than an accidental group maximum. */
export function reduceWaveformPeaks(peaks: readonly number[], maxBars: number): readonly number[] {
  const barCount = Math.max(1, Math.floor(finiteNumber(maxBars, 1)));
  if (peaks.length <= barCount) return peaks;

  const finalIndex = peaks.length - 1;
  if (barCount === 1) return [finiteRange(peaks[finalIndex]!, 0, 0, 1)];

  const result = new Array<number>(barCount);
  const preEndpointBars = barCount - 1;
  for (let barIndex = 0; barIndex < preEndpointBars; barIndex += 1) {
    const start = Math.floor((barIndex * finalIndex) / preEndpointBars);
    const end = Math.floor(((barIndex + 1) * finalIndex) / preEndpointBars);
    let peak = 0;
    for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
      peak = Math.max(peak, finiteRange(peaks[sampleIndex]!, 0, 0, 1));
    }
    result[barIndex] = peak;
  }
  result[preEndpointBars] = finiteRange(peaks[finalIndex]!, 0, 0, 1);
  return result;
}

/** Paints one vertically centred bar per peak across `width` CSS pixels, leaving a one physical
 *  pixel gap between bars where there is room and never drawing a bar shorter than one pixel. The
 *  caller has already set the fill and the CSS-to-device transform (`scaleX` device px per CSS px). */
export function paintWaveformBars(
  ctx: CanvasRenderingContext2D,
  peaks: readonly number[],
  width: number,
  height: number,
  scaleX: number,
): void {
  if (peaks.length === 0) return;
  const barWidth = width / peaks.length;
  const physicalPixel = Math.min(barWidth, finiteNumber(1 / scaleX, barWidth));
  const paintedBarWidth = Math.max(physicalPixel, barWidth - physicalPixel);
  peaks.forEach((peak, index) => {
    const barHeight = Math.max(1, finiteRange(peak, 0, 0, 1) * height);
    ctx.fillRect(index * barWidth, (height - barHeight) / 2, paintedBarWidth, barHeight);
  });
}
