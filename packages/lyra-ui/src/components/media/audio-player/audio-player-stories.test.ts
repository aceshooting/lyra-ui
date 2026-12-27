import { expect, fixture } from '@open-wc/testing';
import { render as draw } from 'lit';
import type { LyraAudioPlayer } from '../../lr-audio-player.js';
import * as audioStories from './audio-player.stories.js';

type Render = (args: object, context: never) => unknown;
type RenderedStory = { render?: Render };

async function mountPlayer(story: unknown): Promise<LyraAudioPlayer | null> {
  const { render } = story as RenderedStory;
  if (!render) return null;
  const root = await fixture<HTMLElement>(`<div></div>`);
  draw(render({}, null as never), root);
  return root.querySelector<LyraAudioPlayer>('lr-audio-player');
}

/** Decoded length in seconds and loudest sample of an audio URL. */
async function decode(src: string): Promise<{ seconds: number; peak: number }> {
  const bytes = await (await fetch(src)).arrayBuffer();
  const audio = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(bytes);
  const peak = audio.getChannelData(0).reduce((loudest, sample) => Math.max(loudest, Math.abs(sample)), 0);
  return { seconds: audio.duration, peak };
}

describe('sample audio of the lr-audio-player stories', () => {
  it('plays a sound as long as the story says', async () => {
    let checked = 0;
    for (const [name, story] of Object.entries(audioStories)) {
      // The same playlist in a locale that is not registered here.
      if (name === 'RightToLeft') continue;
      const el = await mountPlayer(story);
      if (!el) continue;
      const tracks = el.items.length > 0 ? el.items : [{ src: el.src!, title: name, duration: undefined }];
      for (const { src, title, duration } of tracks) {
        const { seconds, peak } = await decode(src);
        expect(peak, `${name}: ${title}`).to.be.greaterThan(0.1);
        if (duration !== undefined) expect(seconds, `${name}: ${title}`).to.be.closeTo(duration, 0.05);
        checked += 1;
      }
    }
    expect(checked).to.be.greaterThan(4);
  });
});
