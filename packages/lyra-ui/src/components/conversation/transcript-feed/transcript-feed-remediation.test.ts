import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-transcript-feed.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import type { LyraTranscriptFeed } from '../../lr-transcript-feed.js';

describe('jump action focus destination', () => {
  for (const moveOutside of [false, true]) {
    it(moveOutside ? 'preserves focus moved outside by a follow listener' : 'moves the removed focused jump action to the scroll base', async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div>
        <lr-transcript-feed .follow=${false} .entries=${[{ id: 'one', text: 'Latest words' }]}></lr-transcript-feed>
        <button id="outside">Other work</button>
      </div>`);
      const feed = wrapper.querySelector<LyraTranscriptFeed>('lr-transcript-feed')!;
      const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
      const base = feed.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const jump = feed.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-button"]')!;
      let follows = 0;
      feed.addEventListener('lr-follow-change', () => {
        follows++;
        if (moveOutside) outside.focus();
      });
      jump.focus();
      jump.click();
      await feed.updateComplete;
      await Promise.resolve();
      expect(feed.follow).to.be.true;
      expect(follows).to.equal(1);
      expect(feed.shadowRoot!.querySelector('[part="jump-button"]') === null).to.be.true;
      expect(moveOutside ? document.activeElement === outside : feed.shadowRoot!.activeElement === base).to.be.true;
    });
  }
});

it('keeps the newest entries past the collection limit', () => {
  expectDevWarning(collectionTruncationWarningKey('lr-transcript-feed', 'entries'));
  const feed = document.createElement('lr-transcript-feed') as LyraTranscriptFeed;
  feed.entries = Array.from({ length: 10_005 }, (_, i) => ({ id: String(i), text: `line ${i}` }));
  expect(feed.entries.at(-1)?.id).to.equal('10004');
});

it('renders only string speakers', async () => {
  const branded = { _$litType$: 1, strings: ['x'], values: [] } as unknown as string;
  const feed = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed
    .entries=${[{ id: 'a', text: 'Hi', speaker: branded }, { id: 'b', text: 'Hello', speaker: 'Ada' }]}
  ></lr-transcript-feed>`);
  expect([...feed.shadowRoot!.querySelectorAll('[part="speaker"]')].map((node) => node.textContent)).to.deep.equal(['Ada']);
});

it('does not format timestamps it does not show', async () => {
  let calls = 0;
  const feed = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed
    .formatTimestamp=${() => String(++calls)}
    .entries=${[{ id: 'a', text: 'Hi', timestamp: 0 }]}
  ></lr-transcript-feed>`);
  feed.entries = [{ id: 'a', text: 'Hi again', timestamp: 0 }];
  await feed.updateComplete;
  expect(calls).to.equal(0);
});

it('renders Date timestamps held in its readonly entry snapshot', async () => {
  const at = new Date(Date.UTC(2026, 0, 1, 12, 34));
  const feed = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed with-timestamps
    .formatTimestamp=${(date: Date) => `t=${date.getTime()}`}
    .entries=${[{ id: 'a', text: 'Hi', timestamp: at }]}
  ></lr-transcript-feed>`);
  expect(feed.shadowRoot!.querySelector('[part="timestamp"]')?.textContent).to.equal(`t=${at.getTime()}`);
});

it('renders the empty state for a non-array entries assignment and recovers on the next array', async () => {
  const feed = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed .entries=${[{ id: 'a', text: 'Hi' }]}></lr-transcript-feed>`);
  for (const value of [null, undefined, 42, {}]) {
    feed.entries = value as unknown as LyraTranscriptFeed['entries'];
    await feed.updateComplete;
    expect([feed.shadowRoot!.querySelectorAll('[part~="entry"]').length, feed.shadowRoot!.querySelectorAll('[part="empty"]').length], String(value)).to.deep.equal([0, 1]);
    feed.entries = [{ id: 'a', text: 'Hi' }];
    await feed.updateComplete;
    expect(feed.shadowRoot!.querySelectorAll('[part~="entry"]').length, String(value)).to.equal(1);
  }
});

it('falls back to the built-in time format when formatTimestamp throws or is not a function', async () => {
  const at = Date.UTC(2026, 0, 1, 12, 34);
  const expected = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(at));
  const formatters: unknown[] = [() => { throw new Error('format failed'); }, 'not a function', () => null];
  for (const formatter of formatters) {
    const feed = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed with-timestamps locale="en"
      .formatTimestamp=${formatter}
      .entries=${[{ id: 'a', text: 'Hi', timestamp: at }]}
    ></lr-transcript-feed>`);
    expect(feed.shadowRoot!.querySelector('[part="timestamp"]')?.textContent).to.equal(expected);
  }
});

it('lays out the render-window notice like the input-limit notice', async () => {
  const feed = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed max-rendered-entries="1"
    .entries=${[{ id: 'a', text: 'One' }, { id: 'b', text: 'Two' }]}
  ></lr-transcript-feed>`);
  const notice = getComputedStyle(feed.shadowRoot!.querySelector('[part="window-notice"]')!);
  expect([notice.marginBlockStart, notice.marginBlockEnd, notice.overflowWrap]).to.deep.equal(['0px', '0px', 'anywhere']);
});

it('handles middle-entry replacement, non-string ids, invalid appended entries, and appended interims', async () => {
  const feed = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed
    .entries=${[{ id: 'a', text: 'First' }, { id: 'b', text: 'Second' }, { id: 'c', text: 'Third' }]}
  ></lr-transcript-feed>`);
  // Same first and last owned snapshot references with a replaced middle entry breaks prefix reuse.
  const [first, , third] = feed.entries;
  feed.entries = [first!, { id: 'b', text: 'Second updated' }, third!];
  await feed.updateComplete;
  expect([...feed.shadowRoot!.querySelectorAll('[part="text"]')].map(n => n.textContent)).to.deep.equal([
    'First', 'Second updated', 'Third',
  ]);

  // Append fast path skips null, non-object, non-string id, blank id, non-string text, and duplicate id,
  // while keeping valid finals and interims.
  const current = feed.entries;
  feed.entries = [
    ...current,
    null as unknown as LyraTranscriptFeed['entries'][number],
    { id: 123 as unknown as string, text: 'numeric id' },
    { id: '   ', text: 'blank id' },
    { id: 'bad-text', text: 42 as unknown as string },
    { id: 'a', text: 'duplicate id' },
    { id: 'interim-1', text: 'listening...', interim: true },
    { id: 'd', text: 'Fourth' },
  ];
  await feed.updateComplete;
  expect([...feed.shadowRoot!.querySelectorAll('[part="log"] [part="text"]')].map(n => n.textContent)).to.deep.equal([
    'First', 'Second updated', 'Third', 'Fourth',
  ]);
  expect([...feed.shadowRoot!.querySelectorAll('[part="interim-area"] [part="text"]')].map(n => n.textContent)).to.deep.equal([
    'listening...',
  ]);
});

it('reuses cached measurements on virtual append, handles zero-gap, zero-height, scaleY(0), and re-pins tail', async () => {
  const all = Array.from({ length: 215 }, (_, i) => ({ id: `row-${i}`, speaker: 'Host', text: `Caption ${i}` }));
  const feed = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed
    style="display:block;height:200px;--lr-space-xs:0px"
    max-rendered-entries="0"
    .entries=${all}
  ></lr-transcript-feed>`);
  await feed.updateComplete;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await feed.updateComplete;

  // Truncate to >200 finals and re-append a previously measured tail entry to hit the append cache path.
  const tail = feed.entries[214]!;
  const trimmed = feed.entries.slice(0, 210);
  feed.entries = trimmed;
  await feed.updateComplete;
  feed.entries = [...feed.entries, tail];
  await feed.updateComplete;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  // Re-pin tail when settled (!changed && !resized) with follow=true and scrollTop pulled away from tail.
  const base = feed.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  base.scrollTop = 0;
  feed.label = 'Updated label';
  await feed.updateComplete;
  await Promise.resolve();
  expect(base.scrollTop > 0).to.equal(true);

  // Zero-height viewport returns early in measureMountedRows.
  feed.style.display = 'none';
  feed.label = 'Zero height';
  await feed.updateComplete;
  await Promise.resolve();
  expect(base.clientHeight).to.equal(0);

  // scaleY(0) keeps clientHeight/offsetHeight > 0 while collapsing getBoundingClientRect heights to 0.
  feed.style.display = 'block';
  feed.style.height = '200px';
  feed.style.transform = 'scaleY(0)';
  feed.label = 'Collapsed scale';
  await feed.updateComplete;
  await Promise.resolve();
  expect(base.clientHeight).to.be.greaterThan(0);
});

it('handles detached entry updates and a stale jump-button click safely', async () => {
  const feed = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed
    .follow=${false}
    .entries=${[{ id: 'a', text: 'One' }]}
  ></lr-transcript-feed>`);
  const jump = feed.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-button"]')!;
  feed.follow = true;
  await feed.updateComplete;
  // Clicking the removed button reference executes onJumpClick with no live jump button in renderRoot.
  jump.dispatchEvent(new MouseEvent('click'));
  expect(feed.follow).to.equal(true);

  // Updating entries while disconnected skips polite announcements cleanly when no sink is active.
  feed.remove();
  feed.entries = [...feed.entries, { id: 'b', text: 'Detached caption' }];
  await feed.updateComplete;
  expect(feed.entries).to.have.length(2);
});

it('leaves out entries whose id is only Unicode white space, initially and when appended', async () => {
  const kept = { id: 'a', text: 'Kept' };
  const feed = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed .entries=${[{ id: '\u00a0', text: 'No-break' }, kept]}></lr-transcript-feed>`);
  const texts = () => [...feed.shadowRoot!.querySelectorAll('[part="text"]')].map((node) => node.textContent);
  expect(texts()).to.deep.equal(['Kept']);
  feed.entries = [...feed.entries, { id: '\u2003', text: 'Em space' }];
  await feed.updateComplete;
  expect(texts()).to.deep.equal(['Kept']);
});

it('evicts a previously finalized caption after it turns interim and then leaves the feed', async () => {
  const finals = Array.from({ length: 10_000 }, (_, i) => ({ id: String(i), text: 'Line' }));
  const feed = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed max-rendered-entries="2"
    .entries=${finals}></lr-transcript-feed>`);
  const history = (feed as unknown as { announcedFinalIds: Set<string> }).announcedFinalIds;
  const retained = [...finals.slice(2), { id: 'new', text: 'New' }];
  feed.entries = [{ ...finals[0]!, interim: true }, ...retained];
  await feed.updateComplete;
  expect(history.has('0')).to.equal(true);
  expect(history.has('1')).to.equal(false);
  feed.entries = [...retained, { id: 'last', text: 'Last' }];
  await feed.updateComplete;
  expect(history.size).to.equal(10_000);
  expect(history.has('0')).to.equal(false);
});
