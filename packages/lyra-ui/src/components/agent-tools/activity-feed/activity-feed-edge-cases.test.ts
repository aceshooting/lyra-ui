import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import type { ActivityEntry, LyraActivityFeed } from './activity-feed.class.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import '../../lr-activity-feed.js';

const entryTexts = (feed: LyraActivityFeed): string[] =>
  [...feed.shadowRoot!.querySelectorAll<HTMLElement>('[part="entry-text"]')].map((node) => node.textContent!.trim());

describe('lr-activity-feed edge cases', () => {
  it('filters blank and non-string entry ids while keeping padded non-blank ids', async () => {
    const feed = await fixture<LyraActivityFeed>(html`<lr-activity-feed expanded></lr-activity-feed>`);
    feed.entries = [
      { id: '', text: 'Empty id' },
      { id: '   \t ', text: 'Whitespace only id' },
      { id: 42 as unknown as string, text: 'Numeric id' },
      { id: null as unknown as string, text: 'Null id' },
      { id: ' padded ', text: 'Padded valid' },
      { id: 'plain', text: 'Plain valid' },
    ];
    await feed.updateComplete;

    expect(entryTexts(feed)).to.deep.equal(['Padded valid', 'Plain valid']);
  });

  it('falls back cleanly when an appended entries array alters a prefix item, revokes a proxy, or appends invalid entries', async () => {
    const feed = await fixture<LyraActivityFeed>(html`<lr-activity-feed expanded></lr-activity-feed>`);
    const first: ActivityEntry = { id: 'a', text: 'First' };
    const { proxy: revocableMiddle, revoke } = Proxy.revocable<ActivityEntry>({ id: 'b', text: 'Middle' }, {});
    const third: ActivityEntry = { id: 'c', text: 'Third' };

    feed.entries = [first, revocableMiddle, third];
    await feed.updateComplete;
    expect(entryTexts(feed)).to.deep.equal(['First', 'Middle', 'Third']);

    // Replace middle entry while keeping first and previous-last identical -> fast-path detects prefix mismatch.
    const replacedMiddle: ActivityEntry = { id: 'b2', text: 'Replaced middle' };
    const fourth: ActivityEntry = { id: 'd', text: 'Fourth' };
    feed.entries = [first, replacedMiddle, third, fourth];
    await feed.updateComplete;
    expect(entryTexts(feed)).to.deep.equal(['First', 'Replaced middle', 'Third', 'Fourth']);

    // Re-establish clean prefix with revocable proxy, then revoke it before an append.
    const { proxy: doomed, revoke: revokeDoomed } = Proxy.revocable<ActivityEntry>({ id: 'm', text: 'Doomed' }, {});
    feed.entries = [first, doomed, third];
    await feed.updateComplete;
    expect(entryTexts(feed)).to.deep.equal(['First', 'Doomed', 'Third']);

    revokeDoomed();
    feed.entries = [first, doomed, third, fourth];
    await feed.updateComplete;
    expect(entryTexts(feed)).to.deep.equal(['First', 'Third', 'Fourth']);

    // Clean prefix followed by appended duplicate id, blank id, and throwing id getter.
    const throwingEntry = Object.defineProperty({ text: 'Boom' }, 'id', {
      enumerable: true,
      get() {
        throw new Error('denied');
      },
    }) as unknown as ActivityEntry;
    const fifth: ActivityEntry = { id: 'e', text: 'Fifth' };
    feed.entries = [first, third, fourth];
    await feed.updateComplete;
    feed.entries = [first, third, fourth, { id: 'a', text: 'Dup' }, { id: '  ', text: 'Blank' }, throwingEntry, fifth];
    await feed.updateComplete;
    expect(entryTexts(feed)).to.deep.equal(['First', 'Third', 'Fourth', 'Fifth']);

    // Avoid unused revoke reference lint warnings by calling it cleanly.
    revoke();
  });

  it('ignores stale virtualized focus repair after disconnect or a superseding entries update', async () => {
    const entries: ActivityEntry[] = Array.from({ length: 12 }, (_, index) => ({
      id: `row-${index}`,
      text: `Row ${index}`,
    }));
    const feed = await fixture<LyraActivityFeed>(html`<lr-activity-feed expanded virtualize-at="2"></lr-activity-feed>`);
    feed.style.setProperty('--lr-activity-feed-max-height', '160px');
    feed.renderText = (entry) => html`<button type="button" data-row=${entry.id}>${entry.text}</button>`;
    feed.entries = entries;
    await feed.updateComplete;
    await twoFrames();

    const list = () => feed.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
    await waitUntil(() => list().shadowRoot!.querySelector('button[data-row="row-0"]') !== null, 'first virtual row rendered');

    // Focus row-0 button, remove row-0 to queue async virtual focus repair, then supersede with another update.
    const button0 = list().shadowRoot!.querySelector<HTMLButtonElement>('button[data-row="row-0"]')!;
    button0.focus();
    expect(list().shadowRoot!.activeElement === button0).to.equal(true);

    feed.entries = entries.slice(1);
    await feed.updateComplete;
    // Immediately supersede while the first virtual-list settle promise is pending.
    feed.entries = entries.slice(2);
    await feed.updateComplete;
    await twoFrames();

    const header = feed.shadowRoot!.querySelector<HTMLButtonElement>('[part="header"]')!;
    expect(feed.shadowRoot!.activeElement === header).to.equal(true);

    // Now focus row-2, remove it, and disconnect before virtual-list settles so focus is never stolen.
    await waitUntil(() => list().shadowRoot!.querySelector('button[data-row="row-2"]') !== null, 'row-2 rendered');
    const button2 = list().shadowRoot!.querySelector<HTMLButtonElement>('button[data-row="row-2"]')!;
    button2.focus();
    const external = document.createElement('button');
    external.textContent = 'Outside';
    document.body.append(external);
    try {
      feed.entries = entries.slice(3);
      await feed.updateComplete;
      feed.remove();
      external.focus();
      await twoFrames();
      expect(document.activeElement === external).to.equal(true);
    } finally {
      external.remove();
    }
  });

  it('aborts pending virtual-list ARIA relationship sync when unvirtualized or disconnected before ready', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <span id="af-ext-label">Agent log</span>
        <span id="af-ext-desc">Live actions</span>
        <lr-activity-feed expanded virtualize-at="2" aria-labelledby="af-ext-label" aria-describedby="af-ext-desc"></lr-activity-feed>
      </div>
    `);
    const feed = wrapper.querySelector<LyraActivityFeed>('lr-activity-feed')!;
    const many: ActivityEntry[] = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, text: `Item ${i}` }));

    // Transition to virtualized (queues async scheduleListRelationshipSync) and immediately shrink below threshold.
    feed.entries = many;
    await feed.updateComplete;
    feed.entries = [{ id: 'only', text: 'Only item' }];
    await feed.updateComplete;
    await twoFrames();

    const body = feed.shadowRoot!.querySelector<HTMLElement>('[part="body"][role="list"]')!;
    expect(body !== null).to.equal(true);
    expect(body.hasAttribute('aria-labelledby')).to.equal(true);

    // Transition to virtualized again and immediately disconnect before virtual-list finishes syncing.
    feed.entries = many;
    await feed.updateComplete;
    feed.remove();
    await twoFrames();
    expect(feed.isConnected).to.equal(false);
  });
});

it('leaves out entries whose id is only Unicode white space', async () => {
  const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed .entries=${['\u00a0', '\u2003', 'a'].map((id) => ({ id, text: `Entry ${id.trim()}` }))}></lr-activity-feed>`);
  expect(el.shadowRoot!.querySelectorAll('[part="entry"]').length).to.equal(1);
});
