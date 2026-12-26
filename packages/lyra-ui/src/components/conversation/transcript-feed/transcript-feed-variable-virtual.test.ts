import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-transcript-feed.js';
import type { LyraTranscriptEntry, LyraTranscriptFeed } from './transcript-feed.class.js';

function variableTurns(count: number): LyraTranscriptEntry[] {
  const longText =
    'This is a long multi-line transcript turn designed to wrap across several visual lines inside a narrow container so fixed-height virtualization would drift badly when scrolling to the end.';
  return Array.from({ length: count }, (_, index) => ({
    id: `turn-${index}`,
    speaker: index % 7 === 0 ? `Speaker ${(index / 7) % 4}` : `Speaker ${Math.floor(index / 7) % 4}`,
    text: index % 3 === 0 ? `Turn ${index}: ${longText}` : `Turn ${index}: short line`,
    timestamp: 1_700_000_000_000 + index * 1000,
  }));
}

const baseEl = (el: LyraTranscriptFeed): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
const logEl = (el: LyraTranscriptFeed): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>('[part="log"]')!;
const mountedCount = (el: LyraTranscriptFeed): number =>
  el.shadowRoot!.querySelectorAll('[part="log"] [part~="entry"]').length;

describe('lr-transcript-feed variable-height measured virtualization', () => {
  it('virtualizes past 200 turns and keeps the final turn visible across 5,000 variable-height turns, resizes, and timestamp toggles', async function () {
    this.timeout(20000);
    const turns = variableTurns(5_000);
    const el = await fixture<LyraTranscriptFeed>(html`
      <lr-transcript-feed
        style="display: block; inline-size: 360px; block-size: 300px"
        max-rendered-entries="0"
        .entries=${turns}
      ></lr-transcript-feed>
    `);

    await waitUntil(
      () => logEl(el).textContent?.includes('Turn 4999:') === true,
      'latest turn was not mounted at bottom of 5,000-turn variable-height feed',
      { timeout: 5000 },
    );
    expect(mountedCount(el)).to.be.lessThan(150);

    // Narrow the container so multi-line turns wrap taller; ResizeObserver must re-measure and keep tail visible.
    el.style.inlineSize = '180px';
    await nextFrame();
    await nextFrame();
    await waitUntil(
      () => {
        const last = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="log"] [part~="entry"]')).at(-1);
        if (!last || !last.textContent?.includes('Turn 4999:')) return false;
        const baseRect = baseEl(el).getBoundingClientRect();
        const lastRect = last.getBoundingClientRect();
        return lastRect.bottom <= baseRect.bottom + 4 && lastRect.top >= baseRect.top - 4;
      },
      'final turn drifted out of viewport after container resize',
      { timeout: 5000 },
    );

    // Toggle timestamps (changes row heights) and verify scrollToBottom still lands cleanly on the final turn.
    el.withTimestamps = true;
    await el.updateComplete;
    el.scrollToBottom();
    await waitUntil(
      () => logEl(el).textContent?.includes('Turn 4999:') === true,
      'final turn was not visible after enabling timestamps',
      { timeout: 5000 },
    );

    // Scroll to the top and verify turn 0 renders with bounded mounted rows.
    baseEl(el).scrollTop = 0;
    await waitUntil(
      () => logEl(el).textContent?.includes('Turn 0:') === true && !logEl(el).textContent?.includes('Turn 4999:'),
      'scrolling to top did not mount the first turn',
      { timeout: 5000 },
    );
    expect(el.follow).to.equal(false);
    expect(mountedCount(el)).to.be.lessThan(150);
  });

  it('appends incrementally without losing announcement deduplication or FIFO history bounds', async () => {
    const initial = variableTurns(250);
    const el = await fixture<LyraTranscriptFeed>(html`
      <lr-transcript-feed
        style="display: block; inline-size: 320px; block-size: 240px"
        max-rendered-entries="0"
        .entries=${initial}
      ></lr-transcript-feed>
    `);
    expect(mountedCount(el)).to.be.lessThan(200);

    // Append incrementally via spread of the owned snapshot.
    for (let i = 250; i < 260; i += 1) {
      el.entries = [...el.entries, { id: `turn-${i}`, speaker: 'Speaker 0', text: `Appended ${i}` }];
      await el.updateComplete;
    }
    await waitUntil(() => logEl(el).textContent?.includes('Appended 259') === true);
    const announced = (el as unknown as { announcedFinalIds: Set<string> }).announcedFinalIds;
    expect(announced.has('turn-0')).to.equal(true);
    expect(announced.has('turn-259')).to.equal(true);
    expect(announced.size).to.equal(260);
  });

  it('preserves scroll anchor while scrolled up on resize and prunes stale measured row heights', async () => {
    const turns = variableTurns(300);
    const el = await fixture<LyraTranscriptFeed>(html`
      <lr-transcript-feed
        style="display: block; inline-size: 360px; block-size: 260px"
        max-rendered-entries="0"
        .follow=${false}
        .entries=${turns}
      ></lr-transcript-feed>
    `);
    await waitUntil(() => mountedCount(el) > 0);
    baseEl(el).scrollTop = 1200;
    baseEl(el).dispatchEvent(new Event('scroll'));
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    const firstVisible = (): string | undefined => {
      const top = baseEl(el).getBoundingClientRect().top;
      return [...logEl(el).querySelectorAll<HTMLElement>('[part~="entry"]')]
        .find((row) => row.getBoundingClientRect().bottom > top + 1)
        ?.textContent?.match(/Turn \d+:/)?.[0];
    };
    const reading = firstVisible();
    expect(reading === undefined).to.equal(false);
    const beforeHeight = baseEl(el).scrollHeight;

    // Narrow while scrolled up (follow=false): anchor preservation adjusts scrollTop instead of jumping to tail.
    el.style.inlineSize = '190px';
    await waitUntil(() => baseEl(el).scrollHeight !== beforeHeight, 'the narrower rows were not measured', { timeout: 3000 });
    await waitUntil(() => firstVisible() === reading, `the first visible row is no longer ${reading}`, { timeout: 3000 });
    for (let frame = 0; frame < 4; frame += 1) await nextFrame();
    expect(firstVisible()).to.equal(reading);
    expect(el.follow).to.equal(false);

    // Re-append a previously measured entry to exercise cached-height hit on incremental append.
    const measured = (el as unknown as { measuredById: Map<string, unknown> }).measuredById;
    const measuredId = Array.from(measured.keys())[0]!;
    const measuredEntry = turns.find((entry) => entry.id === measuredId)!;
    const withoutMeasured = el.entries.filter((entry) => entry.id !== measuredId);
    el.entries = withoutMeasured;
    await el.updateComplete;
    el.entries = [...el.entries, measuredEntry];
    await el.updateComplete;

    // Exercise stale measured-height pruning across rotated virtualized batches.
    for (let batch = 0; batch < 2500; batch += 1) {
      measured.set(`stale-${batch}`, { text: '', speaker: undefined, showSpeaker: false, height: 28 });
    }
    el.entries = variableTurns(250).map((entry, idx) => ({ ...entry, id: `fresh-${idx}` }));
    await el.updateComplete;
    expect(measured.has('stale-0')).to.equal(false);
    expect(measured.size).to.be.lessThan(2100);
  });

  it('lets the reader leave the tail of a short session that follows a long one after a resize', async () => {
    const el = await fixture<LyraTranscriptFeed>(html`
      <lr-transcript-feed
        style="display: block; inline-size: 320px; block-size: 240px"
        max-rendered-entries="0"
        .entries=${variableTurns(250)}
      ></lr-transcript-feed>
    `);
    await waitUntil(() => logEl(el).textContent?.includes('Turn 249:') === true);
    for (let frame = 0; frame < 3; frame += 1) await nextFrame();
    el.entries = variableTurns(60);
    await el.updateComplete;
    el.style.blockSize = '200px';
    for (let frame = 0; frame < 3; frame += 1) await nextFrame();
    const changes: boolean[] = [];
    el.addEventListener('lr-follow-change', (event) => changes.push(event.detail.following));
    baseEl(el).scrollTop = 0;
    await waitUntil(() => !el.follow, 'scrolling up did not release the tail');
    expect(changes).to.deep.equal([false]);
  });

  it('keeps the reader in a tall interim entry when the feed is resized', async () => {
    const interim = { id: 'live', text: 'Still being transcribed. '.repeat(200), interim: true };
    const el = await fixture<LyraTranscriptFeed>(html`
      <lr-transcript-feed
        style="display: block; inline-size: 320px; block-size: 240px"
        max-rendered-entries="0"
        .follow=${false}
        .entries=${[...variableTurns(250), interim]}
      ></lr-transcript-feed>
    `);
    const base = baseEl(el);
    const into = (): number =>
      base.getBoundingClientRect().top - el.shadowRoot!.querySelector('[part~="interim"]')!.getBoundingClientRect().top;
    // Rows are measured on the way down, which moves the interim entry.
    for (let pass = 0; pass < 8; pass += 1) {
      base.scrollTop += 300 - into();
      for (let frame = 0; frame < 3; frame += 1) await nextFrame();
    }
    expect(into()).to.be.closeTo(300, 2);
    el.style.blockSize = '200px';
    for (let frame = 0; frame < 6; frame += 1) await nextFrame();
    expect(into()).to.be.closeTo(300, 2);
    expect(el.follow).to.equal(false);
  });
});
