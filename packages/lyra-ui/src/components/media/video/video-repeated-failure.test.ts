import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import type { LyraVideo } from './video.class.js';
import '../../lr-video.js';

const FAILED = 'The media failed to load.';
const failures = (): number => sinkTexts('assertive').filter((text) => text.includes(FAILED)).length;

it('announces a failed source once, however often the media element reports it', async () => {
  const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
  await el.updateComplete;
  const media = el.shadowRoot!.querySelector('video')!;
  let relayed = 0;
  el.addEventListener('error', () => { relayed += 1; });
  media.dispatchEvent(new Event('error'));
  await waitUntil(() => failures() > 0);
  const announced = failures();
  media.dispatchEvent(new Event('error'));
  await el.updateComplete;
  expect(relayed).to.equal(2);
  expect(failures()).to.equal(announced);
  expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(FAILED);
});
