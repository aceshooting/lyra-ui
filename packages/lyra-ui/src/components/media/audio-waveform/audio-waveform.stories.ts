import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import type { LyraAudioWaveform } from '../../lr-audio-waveform.js';
import '../../lr-audio-waveform.js';

/** A short generated clip, so every story plays without a network request: a 220 Hz tone whose
 *  loudness swells and fades twice over six seconds. */
function toneClip(seconds = 6, rate = 8000): Blob {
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
    const envelope = Math.abs(Math.sin((Math.PI * 2 * t) / seconds)) * 0.8;
    view.setInt16(44 + index * 2, Math.round(Math.sin(2 * Math.PI * 220 * t) * envelope * 32000), true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

const CLIP = toneClip();
const PEAKS = Array.from({ length: 240 }, (_value, index) => Math.abs(Math.sin((Math.PI * 2 * index) / 240)) * 0.85 + 0.05);

const meta: Meta = {
  title: 'Media & Files/Audio Waveform',
  component: 'lr-audio-waveform',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A compact clip player: waveform, play/pause, seeking and an optional trim selection whose range the host reads. Peaks come from `peaks` or an opt-in in-browser `decode`. The time axis stays left-to-right in every direction.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`<lr-audio-waveform label="Interview take 3" .data=${CLIP} .peaks=${PEAKS}></lr-audio-waveform>`,
};

export const Trim: Story = {
  render: () => html`<lr-audio-waveform
    trim
    trim-start="1.5"
    trim-end="4.2"
    .data=${CLIP}
    .peaks=${PEAKS}
    @lr-trim-change=${(event: CustomEvent<{ start: number; end: number }>) => {
      const output = (event.currentTarget as HTMLElement).nextElementSibling;
      if (output) output.textContent = `Saved range: ${event.detail.start.toFixed(1)} s to ${event.detail.end.toFixed(1)} s`;
    }}
  ></lr-audio-waveform>
  <output>Move a handle to save a range.</output>`,
};

export const DecodedPeaks: Story = {
  parameters: {
    docs: { description: { story: 'No `peaks`: `decode` derives them from the clip once its metadata loads and the player is visible.' } },
  },
  render: () => html`<lr-audio-waveform decode .data=${CLIP}></lr-audio-waveform>`,
};

export const LoopedSelection: Story = {
  render: () => html`<lr-audio-waveform trim loop trim-start="2" trim-end="3" .data=${CLIP} .peaks=${PEAKS}></lr-audio-waveform>`,
};

export const RightToLeft: Story = {
  parameters: {
    docs: { description: { story: 'The controls follow the text direction; the time axis stays left-to-right.' } },
  },
  render: () => html`<div dir="rtl" lang="ar"><lr-audio-waveform trim .data=${CLIP} .peaks=${PEAKS}></lr-audio-waveform></div>`,
};

export const Narrow: Story = {
  render: () => html`<div style="inline-size: min(100%, 320px)"><lr-audio-waveform trim trim-start="0.5" .data=${CLIP} .peaks=${PEAKS}></lr-audio-waveform></div>`,
};

export const Disabled: Story = {
  render: () => html`<lr-audio-waveform disabled trim .data=${CLIP} .peaks=${PEAKS}></lr-audio-waveform>`,
};

export const Empty: Story = {
  render: () => html`<lr-audio-waveform></lr-audio-waveform>`,
};

export const SourceError: Story = {
  render: () => html`<lr-audio-waveform src="javascript:void(0)"></lr-audio-waveform>`,
};

export const WaveformUnavailable: Story = {
  render: () => html`<lr-audio-waveform .data=${CLIP} .peaks=${new Array(70_000).fill(0.5)}></lr-audio-waveform>`,
};

let externalClipUrl: string | undefined;

export const ExternalMedia: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Binds to an external host-owned `<audio>` element via `media` while hiding built-in controls with `without-controls`. The host keeps ownership of playback settings and lifecycle.',
      },
    },
  },
  render: () => {
    let audioEl: HTMLAudioElement | undefined;
    let waveformEl: LyraAudioWaveform | undefined;
    const sync = (): void => {
      if (waveformEl) waveformEl.media = audioEl ?? null;
    };
    externalClipUrl ??= URL.createObjectURL(CLIP);
    return html`<div style="display: grid; gap: 0.75rem">
      <lr-audio-waveform
        label="Chapter waveform"
        without-controls
        .peaks=${PEAKS}
        ${ref((el) => {
          waveformEl = el as LyraAudioWaveform | undefined;
          sync();
        })}
      ></lr-audio-waveform>
      <audio
        controls
        src=${externalClipUrl}
        ${ref((el) => {
          audioEl = el as HTMLAudioElement | undefined;
          sync();
        })}
      ></audio>
    </div>`;
  },
};

export const Controlled: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Presentational/controlled mode without an `<audio>` element: supply `duration`, `current-time`, and `peaks`, and intercept cancelable `lr-seek-request` to drive your own audio engine.',
      },
    },
  },
  render: () => html`<div style="display: grid; gap: 0.5rem">
    <lr-audio-waveform
      label="Controlled timeline"
      without-controls
      duration="120"
      current-time="36"
      .peaks=${PEAKS}
      @lr-seek-request=${(event: CustomEvent<{ currentTime: number }>) => {
        event.preventDefault();
        const waveform = event.currentTarget as LyraAudioWaveform;
        waveform.currentTime = event.detail.currentTime;
        const output = waveform.nextElementSibling;
        if (output) output.textContent = `Controlled position: ${event.detail.currentTime.toFixed(1)} s / 120.0 s`;
      }}
    ></lr-audio-waveform>
    <output>Controlled position: 36.0 s / 120.0 s</output>
  </div>`,
};
