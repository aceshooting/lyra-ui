import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraAudioWaveform } from '../../src/components/lr-audio-waveform.js';

import { wav } from '../wav-fixture.js';

it('serves a named waveform and enables seeking and trimming after native metadata loads', async () => {
  const clip = URL.createObjectURL(wav(0.5));
  try {
    const template = html`<lr-audio-waveform label="Recording" preload="none" src=${clip}
      trim trim-start="0.05" trim-end="0.1" .peaks=${[0.4, 1, 0.6]}></lr-audio-waveform>`;
    const page = await ssrStaticDocument(template);
    const served = page.querySelector('lr-audio-waveform')!.shadowRoot!;
    expect(served.querySelector('[role="group"]')?.getAttribute('aria-label')).to.equal('Recording');
    expect(served.querySelector('[part="waveform"]')?.localName).to.equal('canvas');
    expect(served.querySelector('[part="seek"]')?.getAttribute('aria-disabled')).to.equal('true');
    expect(served.querySelector('[part="trim-end"]') === null).to.equal(true);
    expect(served.querySelector('audio')?.hasAttribute('muted')).to.equal(false);
    expect(served.querySelector('audio')?.hasAttribute('loop')).to.equal(false);

    const player = await ssrFixture<LyraAudioWaveform>(template, {
      skipClientRenderComparison: 'ResizeObserver can size the two canvas backing stores on different frames.',
    });
    await waitUntil(() => player.shadowRoot!.querySelector('canvas')!.hasAttribute('width'));
    const audio = player.shadowRoot!.querySelector('audio')!;
    expect(audio.muted).to.equal(false);
    audio.preload = 'metadata';
    audio.load();
    await waitUntil(() => player.duration > 0, 'metadata reached the hydrated player', { timeout: 5000 });
    await player.updateComplete;
    expect(player.shadowRoot!.querySelector('[part="seek"]')?.getAttribute('aria-disabled')).to.equal('false');
    expect(player.shadowRoot!.querySelector('[part="trim-end"]')?.getAttribute('aria-valuenow')).to.equal('0.1');
    expect(player.trimRange).to.deep.equal({ start: 0.05, end: 0.1 });
  } finally {
    URL.revokeObjectURL(clip);
  }
});
