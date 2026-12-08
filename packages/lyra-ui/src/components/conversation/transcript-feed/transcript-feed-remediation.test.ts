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
