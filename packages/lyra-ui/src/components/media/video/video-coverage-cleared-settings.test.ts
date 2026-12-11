import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-video.js';
import type { LyraVideo } from '../../lr-video.js';

describe('lr-video cleared numeric settings', () => {
  it('restores full volume and normal speed when a binding clears them to null', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video volume="0.4" playback-rate="1.5"></lr-video>`);
    const media = el.getVideoElement()!;
    expect([media.volume, media.playbackRate]).to.deep.equal([0.4, 1.5]);

    // Frameworks clear an unbound property to null rather than removing an attribute.
    Reflect.set(el, 'volume', null);
    Reflect.set(el, 'playbackRate', null);
    await el.updateComplete;

    expect([el.volume, el.playbackRate]).to.deep.equal([1, 1]);
    expect([media.volume, media.playbackRate]).to.deep.equal([1, 1]);
  });
});
