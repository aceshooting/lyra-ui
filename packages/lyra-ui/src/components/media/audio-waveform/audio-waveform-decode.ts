import { LyraResourceLimitError, yieldViewerTask } from '../../../internal/resource-loader.js';

/** Bars a decoded clip is summarized into: one per canvas column at the largest backing store. */
const DECODED_PEAK_COUNT = 4096;
/** Longest clip decoded in the browser. Compressed bytes do not bound decoded memory, so a known
 *  duration above this is refused before decoding and a decoded result above it is discarded. */
export const MAX_DECODE_SECONDS = 900;
/** Decoding resamples to this rate: an amplitude envelope needs no audible bandwidth, and a low
 *  rate keeps a 15-minute stereo clip near 60 MB of transient PCM. */
const DECODE_SAMPLE_RATE = 8000;
/** A conservative rate engines have always accepted, for an engine that refuses the low one. */
const FALLBACK_SAMPLE_RATE = 22050;
/** Samples scanned between yields, so a long clip never blocks input for a whole channel. */
const SCAN_CHUNK = 262_144;

/** Running interval maxima over one or more channels of equal length. */
class PeakAccumulator {
  readonly bars: number;
  private readonly maxima: Float64Array;

  constructor(private readonly length: number, bars: number) {
    this.bars = Math.max(0, Math.min(Math.floor(bars), length));
    this.maxima = new Float64Array(this.bars);
  }

  /** Folds `channel[from, to)` into the interval maxima. */
  add(channel: ArrayLike<number>, from: number, to: number): void {
    const { bars, length, maxima } = this;
    if (bars === 0) return;
    let bar = Math.floor((from * bars) / length);
    let barEnd = Math.floor(((bar + 1) * length) / bars);
    for (let index = from; index < to; index += 1) {
      while (index >= barEnd) {
        bar += 1;
        barEnd = Math.floor(((bar + 1) * length) / bars);
      }
      const sample = Math.abs(channel[index]!);
      if (sample > maxima[bar]! && Number.isFinite(sample)) maxima[bar] = sample;
    }
  }

  /** The maxima scaled so the loudest bar is 1; silence stays 0. */
  result(): number[] {
    let loudest = 0;
    for (const value of this.maxima) loudest = Math.max(loudest, value);
    return Array.from(this.maxima, value => (loudest > 0 ? Math.min(1, value / loudest) : 0));
  }
}

/** Synchronous summary of decoded channels: the loudest absolute sample of each of at most `bars`
 *  equal intervals across every channel, normalized so the loudest bar is 1.
 * @internal
 */
export function channelPeaks(channels: readonly ArrayLike<number>[], bars: number): number[] {
  const length = channels.reduce((shortest, channel) => Math.min(shortest, channel.length), channels.length ? Infinity : 0);
  const accumulator = new PeakAccumulator(length, bars);
  for (const channel of channels) accumulator.add(channel, 0, length);
  return accumulator.result();
}

export interface DecodedAudioPeaks {
  readonly peaks: readonly number[];
  readonly duration: number;
}

type OfflineContextConstructor = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext;

function offlineContext(view: Window & typeof globalThis): OfflineAudioContext {
  const Ctor = (view.OfflineAudioContext ??
    (view as unknown as { webkitOfflineAudioContext?: OfflineContextConstructor }).webkitOfflineAudioContext) as
    OfflineContextConstructor | undefined;
  if (typeof Ctor !== 'function') throw new Error('Audio decoding is not supported.');
  try {
    return new Ctor(1, 1, DECODE_SAMPLE_RATE);
  } catch {
    return new Ctor(1, 1, FALLBACK_SAMPLE_RATE);
  }
}

/**
 * Decodes encoded audio bytes in the owner realm without starting audio output, and summarizes the
 * result into normalized peaks. `isCurrent` is consulted after every await (and between scan
 * chunks); a superseded decode rejects with an `AbortError` and retains nothing.
 */
export async function decodeAudioPeaks(
  view: Window & typeof globalThis,
  bytes: ArrayBuffer,
  isCurrent: () => boolean,
  bars = DECODED_PEAK_COUNT,
): Promise<DecodedAudioPeaks> {
  const context = offlineContext(view);
  const buffer = await context.decodeAudioData(bytes);
  if (!isCurrent()) throw new DOMException('The audio source changed.', 'AbortError');
  const duration = buffer.duration;
  if (!Number.isFinite(duration) || duration > MAX_DECODE_SECONDS) {
    throw new LyraResourceLimitError('The audio is too long to decode.');
  }
  const accumulator = new PeakAccumulator(buffer.length, bars);
  for (let channelIndex = 0; channelIndex < buffer.numberOfChannels; channelIndex += 1) {
    const channel = buffer.getChannelData(channelIndex);
    for (let from = 0; from < channel.length; from += SCAN_CHUNK) {
      accumulator.add(channel, from, Math.min(channel.length, from + SCAN_CHUNK));
      await yieldViewerTask(view, isCurrent);
    }
  }
  return { peaks: Object.freeze(accumulator.result()), duration };
}
