import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-sequence-playback.js';
import type { LyraSequencePlayback } from '../../lr-sequence-playback.js';

it('plays at the default pace when the interval is cleared', async () => {
  const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="3"></lr-sequence-playback>`);
  (el as { intervalMs: unknown }).intervalMs = null;
  el.play();
  try {
    expect(el.playing).to.equal(true);
    await waitUntil(() => el.currentIndex === 1, 'the first step never happened', { timeout: 4000 });
  } finally {
    el.pause();
  }
});
