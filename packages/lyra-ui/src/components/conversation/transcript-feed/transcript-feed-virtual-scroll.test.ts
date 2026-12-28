import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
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

// Below the virtual threshold, above it, and across it.
for (const [max, start] of [[100, 150], [500, 600], [500, 199]] as const) {
  it(`holds the row being read while entries arrive (${start} entries, at most ${max} shown)`, async () => {
    const all = entries(start + 6).map((entry, i) => ({ ...entry, text: `Line ${i} ${'wide '.repeat(i % 3 ? 1 : 30)}` }));
    const el = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed style="display: block; inline-size: 320px; block-size: 300px"
      .follow=${false} .maxRenderedEntries=${max} .entries=${all.slice(0, start)}></lr-transcript-feed>`);
    const settle = async (): Promise<void> => { for (let i = 0; i < 4; i += 1) await nextFrame(); };
    await settle();
    base(el).scrollTop = 1500;
    await settle();
    const edge = base(el).getBoundingClientRect().top;
    const rows = (): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="log"] [part~="entry"]')];
    const label = (row: HTMLElement): string => /Line \d+ /.exec(row.textContent!)![0];
    const reading = rows().find(row => row.getBoundingClientRect().bottom > edge + 1)!;
    const [name, top] = [label(reading), reading.getBoundingClientRect().top];
    for (let count = start + 1; count <= start + 6; count += 1) {
      el.entries = all.slice(0, count);
      await settle();
      const row = rows().find(candidate => label(candidate) === name);
      expect(row === undefined, `${name} is mounted`).to.equal(false);
      expect(row!.getBoundingClientRect().top, `${name} after ${count} entries`).to.be.closeTo(top, 4);
    }
    expect(el.follow).to.equal(false);
  });
}

it('stays in a long last entry when the next one makes the feed virtual', async () => {
  const all = entries(201).map((entry, i) => (i === 199 ? { ...entry, text: `Long ${'wide '.repeat(400)}` } : entry));
  const el = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed style="display: block; inline-size: 320px; block-size: 300px"
    .follow=${false} .entries=${all.slice(0, 200)}></lr-transcript-feed>`);
  const settle = async (): Promise<void> => { for (let i = 0; i < 4; i += 1) await nextFrame(); };
  const long = (): HTMLElement | undefined =>
    [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="log"] [part~="entry"]')].find(row => row.textContent!.includes('Long'));
  await settle();
  expect(long()!.offsetHeight).to.be.greaterThan(700);
  base(el).scrollTop += long()!.getBoundingClientRect().top - base(el).getBoundingClientRect().top + 300;
  await settle();
  const top = long()!.getBoundingClientRect().top;
  el.entries = all;
  await settle();
  expect(long() === undefined, 'the entry is mounted').to.equal(false);
  expect(long()!.getBoundingClientRect().top).to.be.closeTo(top, 4);
});
