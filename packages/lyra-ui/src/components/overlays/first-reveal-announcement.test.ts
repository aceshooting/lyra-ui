import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../test/announcements.js';
import '../lr-callout.js';
import '../lr-empty.js';
import type { LyraCallout } from '../lr-callout.js';
import type { LyraEmpty } from '../lr-empty.js';

const settle = async (): Promise<void> => {
  for (let frame = 0; frame < 4; frame += 1) await nextFrame();
};

for (const [name, render] of [
  ['lr-callout', (heading: string, hidden: boolean) => html`<lr-callout heading=${heading} ?hidden=${hidden}></lr-callout>`],
  ['lr-empty', (heading: string, hidden: boolean) => html`<lr-empty heading=${heading} ?hidden=${hidden}></lr-empty>`],
] as const) {
  describe(`${name} first reveal`, () => {
    const said = (text: string): number => sinkTexts('polite').filter((entry) => entry.includes(text)).length;

    it('announces content that was mounted hidden once it is shown', async () => {
      const heading = `${name} saved`;
      const el = await fixture<LyraCallout | LyraEmpty>(render(heading, true));
      await settle();
      expect(said(heading), 'silent while hidden').to.equal(0);
      el.hidden = false;
      await waitUntil(() => said(heading) === 1, 'announced on reveal');
      await settle();
      expect(said(heading)).to.equal(1);
    });

    it('stays silent for content that was visible from the start', async () => {
      const heading = `${name} at rest`;
      await fixture<LyraCallout | LyraEmpty>(render(heading, false));
      await settle();
      expect(said(heading)).to.equal(0);
    });
  });
}
