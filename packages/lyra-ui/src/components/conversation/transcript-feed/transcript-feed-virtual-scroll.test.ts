import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-transcript-feed.js';
import type { LyraTranscriptEntry, LyraTranscriptFeed } from '../../lr-transcript-feed.js';

const entries = (count: number): LyraTranscriptEntry[] => Array.from({ length: count }, (_, i) => ({ id: `e${i}`, speaker: 'A', text: `Line ${i}` }));
const text = (el: LyraTranscriptFeed): string => el.shadowRoot!.querySelector('[part="log"]')!.textContent!;
const mounted = (el: LyraTranscriptFeed): number => el.shadowRoot!.querySelectorAll('[part="log"] [part~="entry"]').length;
const base = (el: LyraTranscriptFeed): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

it('mounts only the captions near the viewport of a long feed and still follows the end', async () => {
  const el = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed
    style="display: block; block-size: 300px" .maxRenderedEntries=${5_000} .entries=${entries(3_000)}></lr-transcript-feed>`);
  base(el).style.blockSize = '300px';
  el.scrollToBottom();
  await waitUntil(() => text(el).includes('Line 2999'), 'a following feed did not mount the newest caption');
  expect(mounted(el)).to.be.lessThan(200);

  base(el).scrollTop = 0;
  await waitUntil(() => text(el).includes('Line 0') && !text(el).includes('Line 2999'), 'scrolling back did not mount the first captions');
  expect(el.follow).to.equal(false);
  expect(mounted(el)).to.be.lessThan(200);
  expect(el.shadowRoot!.querySelectorAll('.virtual-spacer').length).to.equal(1);

  el.scrollToBottom();
  await waitUntil(() => text(el).includes('Line 2999'));
  el.entries = entries(4);
  await el.updateComplete;
  expect(mounted(el)).to.equal(4);
  expect(el.shadowRoot!.querySelectorAll('.virtual-spacer').length).to.equal(0);
});
