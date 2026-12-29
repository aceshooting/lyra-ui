import { expect, fixture, html } from '@open-wc/testing';
import type { LyraVideo } from '../../lr-video.js';
import '../../lr-video.js';
import { VIDEO_SRC } from '../../../../test/video-fixtures.js';

for (const method of ['play', 'togglePlay'] as const) {
  it(`${method}() before the first render waits for the style sheets that hold it`, async () => {
    const parent = await fixture<HTMLElement>(html`<div></div>`);
    const original = HTMLMediaElement.prototype.play;
    let plays = 0;
    HTMLMediaElement.prototype.play = async () => { plays += 1; };
    try {
      const el = document.createElement('lr-video') as LyraVideo;
      const held = el as unknown as { scheduleUpdate(): void | Promise<unknown> };
      const update = held.scheduleUpdate;
      let release!: () => void;
      const styles = new Promise<void>((resolve) => { release = resolve; });
      held.scheduleUpdate = () => styles.then(() => {
        if (el.isUpdatePending) return update.call(el);
      });
      Object.assign(el, { src: VIDEO_SRC, preload: 'none' });
      parent.append(el);
      const done = el[method]();
      expect([el.hasUpdated, plays]).to.deep.equal([false, 0]);
      release();
      await done;
      await el.updateComplete;
      expect([el.hasUpdated, plays]).to.deep.equal([true, 1]);
    } finally {
      HTMLMediaElement.prototype.play = original;
    }
  });
}
