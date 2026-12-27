/** Samples per second of the generated sound. */
const SAMPLE_RATE = 8_000;
const HEADER_BYTES = 44;
const sources = new Map<string, string>();

/**
 * URL of a generated WAV of exactly `seconds`: a quiet test signal of one short `pitch` Hz pulse per
 * second. Built on first use and reused after that, so no story loads a media file.
 */
export function pulseAudio(seconds: number, pitch = 440): string {
  const key = `${seconds}/${pitch}`;
  let source = sources.get(key);
  if (!source) {
    const samples = Math.round(seconds * SAMPLE_RATE);
    const view = new DataView(new ArrayBuffer(HEADER_BYTES + samples));
    const text = (offset: number, value: string): void => {
      for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
    };
    text(0, 'RIFF');
    view.setUint32(4, HEADER_BYTES - 8 + samples, true);
    text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE, true); // bytes per second
    view.setUint16(32, 1, true); // bytes per frame
    view.setUint16(34, 8, true); // bits per sample
    text(36, 'data');
    view.setUint32(40, samples, true);
    for (let i = 0; i < samples; i += 1) {
      const time = i / SAMPLE_RATE;
      // A 0.2 s pulse with a smooth start and end, so it does not click.
      const phase = (time % 1) / 0.2;
      const level = phase < 1 ? Math.sin(Math.PI * phase) * 0.3 : 0;
      view.setUint8(HEADER_BYTES + i, 128 + Math.round(127 * level * Math.sin(2 * Math.PI * pitch * time)));
    }
    source = URL.createObjectURL(new Blob([view], { type: 'audio/wav' }));
    sources.set(key, source);
  }
  return source;
}
