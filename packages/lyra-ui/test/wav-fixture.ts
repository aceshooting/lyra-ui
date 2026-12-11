/** A mono 16-bit PCM WAV whose amplitude ramps up, so every engine can both play and decode it. */
export function wav(seconds = 2, rate = 8000, amplitude = (t: number): number => Math.min(1, t / seconds)): Blob {
  const samples = Math.round(seconds * rate);
  const buffer = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string): void => {
    for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index));
  };
  text(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples * 2, true);
  for (let index = 0; index < samples; index += 1) {
    const t = index / rate;
    view.setInt16(44 + index * 2, Math.round(Math.sin(2 * Math.PI * 220 * t) * amplitude(t) * 32000), true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}
