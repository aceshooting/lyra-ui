import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-activity-feed.js';
import '../../lr-thinking-panel.js';
import type { LyraActivityFeed } from '../../lr-activity-feed.js';
import { makeEntries, semanticListOwner } from '../../../../test/activity-feed-fixtures.js';

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', ['activityFeedLabel', 'activityFeedCompletedSteps']);

expectLocaleFallback('ru-RU', ['activityFeedLabel']);

it('defaults to entries=[], mode="live", follow=true, expanded=false, and a localized Activity label', async () => {
  const el = (await fixture(html`<lr-activity-feed></lr-activity-feed>`)) as LyraActivityFeed;
  expect(el.entries).to.deep.equal([]);
  expect(el.mode).to.equal('live');
  expect(el.follow).to.be.true;
  expect(el.hasAttribute('follow')).to.be.false;
  el.follow = false;
  await el.updateComplete;
  expect(el.getAttribute('follow')).to.equal('false');
  expect(el.expanded).to.be.false;
  expect(el.label).to.be.undefined;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Activity');
  expect(el.withTimestamps).to.be.false;
  expect(el.virtualizeAt).to.equal(199);
});

it('renders one [part="entry"] row per entry, carrying data-variant', async () => {
  const el = (await fixture(
    html`<lr-activity-feed
      expanded
      .entries=${[
        { id: '1', text: 'Searching the web…', variant: 'brand' },
        { id: '2', text: 'Read src/index.ts' },
      ]}
    ></lr-activity-feed>`,
  )) as LyraActivityFeed;
  const rows = [...el.shadowRoot!.querySelectorAll('[part="entry"]')] as HTMLElement[];
  expect(rows.length).to.equal(2);
  expect(rows[0]!.dataset['variant']).to.equal('brand');
  expect(rows[1]!.dataset['variant']).to.equal('neutral');
  expect(rows[0]!.querySelector('[part="entry-text"]')!.textContent!.trim()).to.equal('Searching the web…');
});

it('clips the cross axis instead of creating a phantom horizontal scrollbar for long content', async () => {
  const el = (await fixture(html`<lr-activity-feed
    expanded
    .entries=${[{ id: 'long', text: 'x'.repeat(2_000) }]}
  ></lr-activity-feed>`)) as LyraActivityFeed;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(getComputedStyle(body).overflowX).to.equal('hidden');
  expect(body.scrollWidth).to.equal(body.clientWidth);
});

it('keeps a long public label contained without collapsing the live summary at 320px', async () => {
  const wrapper = await fixture(html`
    <div style="inline-size:320px">
      <lr-activity-feed
        label=${`activity-${'unbroken'.repeat(40)}`}
        .entries=${[{ id: 'latest', text: 'Latest step remains visible' }]}
      ></lr-activity-feed>
    </div>
  `);
  const el = wrapper.querySelector('lr-activity-feed') as LyraActivityFeed;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  const summary = el.shadowRoot!.querySelector('[part="summary"]') as HTMLElement;
  const headerRect = header.getBoundingClientRect();
  const labelRect = label.getBoundingClientRect();
  const summaryRect = summary.getBoundingClientRect();
  expect(labelRect.right).to.be.at.most(Math.ceil(headerRect.right));
  expect(summaryRect.width).to.be.greaterThan(24);
  expect(summary.textContent!.trim()).to.equal('Latest step remains visible');
});

it('renders a literal icon hint when set, a variant dot otherwise', async () => {
  const el = (await fixture(
    html`<lr-activity-feed
      expanded
      .entries=${[
        { id: '1', text: 'With icon', icon: '🔍' },
        { id: '2', text: 'No icon' },
      ]}
    ></lr-activity-feed>`,
  )) as LyraActivityFeed;
  const rows = [...el.shadowRoot!.querySelectorAll('[part="entry"]')] as HTMLElement[];
  expect(rows[0]!.querySelector('[part="entry-icon"]')!.textContent!.trim()).to.equal('🔍');
  expect(rows[1]!.querySelectorAll('[part="entry-icon"] [part~="variant-dot"]').length).to.equal(1);
});

it('shows the latest entry as a one-line ticker in the header while mode="live"', async () => {
  const el = (await fixture(
    html`<lr-activity-feed mode="live" .entries=${makeEntries(3)}></lr-activity-feed>`,
  )) as LyraActivityFeed;
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()).to.equal('Entry 2');
});

it('lets a live feed retheme only its own status dot', async () => {
  const wrapper = await fixture(html`
    <div data-lr-theme-scope style="--lr-theme-color-brand-fill-loud: rgb(4, 5, 6);">
      <lr-activity-feed mode="live" style="--lr-activity-feed-live-status-color: rgb(1, 2, 3);"></lr-activity-feed>
      <lr-activity-feed mode="live"></lr-activity-feed>
    </div>
  `);
  const [overridden, defaulted] = [...wrapper.querySelectorAll('lr-activity-feed')] as LyraActivityFeed[];
  const overriddenDot = overridden!.shadowRoot!.querySelector('[part="status-dot"]') as HTMLElement;
  const defaultedDot = defaulted!.shadowRoot!.querySelector('[part="status-dot"]') as HTMLElement;

  expect(getComputedStyle(overriddenDot).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(defaultedDot).backgroundColor).to.equal('rgb(4, 5, 6)');
});

it('shows a localized "Completed N steps" summary in the header while mode="post-hoc"', async () => {
  const el = (await fixture(
    html`<lr-activity-feed mode="post-hoc" .entries=${makeEntries(14)}></lr-activity-feed>`,
  )) as LyraActivityFeed;
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()).to.equal('Completed 14 steps');
});

it('refreshes a post-hoc entry only when a new source array is assigned after mutating it', async () => {
  const entries = makeEntries(1);
  const el = await fixture<LyraActivityFeed>(html`
    <lr-activity-feed mode="post-hoc" .entries=${entries}></lr-activity-feed>
  `);
  expect(el.shadowRoot!.querySelector('[part="entry-text"]')?.textContent).to.equal(entries[0]!.text);
  const original = entries[0]!.text;
  entries[0]!.text = 'Updated step';
  el.entries = entries;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="entry-text"]')?.textContent).to.equal(original);
  el.entries = [...entries];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="entry-text"]')?.textContent).to.equal('Updated step');
});

it('formats the completed count for the effective locale while retaining the raw count for plural selection', async () => {
  const count = 12;
  const el = (await fixture(
    html`<lr-activity-feed lang="ar-EG" mode="post-hoc" .entries=${makeEntries(count)}></lr-activity-feed>`,
  )) as LyraActivityFeed;
  const formattedCount = new Intl.NumberFormat('ar-EG').format(count);
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()).to.equal(
    `Completed ${formattedCount} steps`,
  );
});

it('uses the singular form for exactly one completed step', async () => {
  const el = (await fixture(
    html`<lr-activity-feed mode="post-hoc" .entries=${makeEntries(1)}></lr-activity-feed>`,
  )) as LyraActivityFeed;
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()).to.equal('Completed 1 step');
});

it('selects all locale plural categories from one completed-steps message', async () => {
  const cases = [
    { lang: 'ru-RU', count: 1, expected: 'one' },
    { lang: 'ru-RU', count: 2, expected: 'few' },
    { lang: 'ru-RU', count: 5, expected: 'many' },
    { lang: 'ar-EG', count: 0, expected: 'zero' },
    { lang: 'ar-EG', count: 2, expected: 'two' },
    { lang: 'ar-EG', count: 3, expected: 'few' },
    { lang: 'ar-EG', count: 11, expected: 'many' },
  ];
  for (const { lang, count, expected } of cases) {
    const el = await fixture<LyraActivityFeed>(html`
      <lr-activity-feed
        lang=${lang}
        mode="post-hoc"
        .entries=${makeEntries(count)}
        .strings=${{
          activityFeedCompletedSteps: {
            zero: 'zero', one: 'one', two: 'two', few: 'few', many: 'many', other: 'other',
          },
        }}
      ></lr-activity-feed>
    `);
    expect(el.shadowRoot!.querySelector('[part="summary"]')?.textContent?.trim()).to.equal(expected);
  }
});

it('uses string overrides for the header label and completed-steps summary', async () => {
  const el = (await fixture(
    html`<lr-activity-feed mode="post-hoc" .entries=${makeEntries(3)}></lr-activity-feed>`,
  )) as LyraActivityFeed;
  el.strings = {
    activityFeedLabel: 'Activité',
    activityFeedCompletedSteps: '{count} étapes terminées',
  };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Activité');
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()).to.equal('3 étapes terminées');
});

it('distinguishes an omitted label from explicit English and empty overrides', async () => {
  const labels: string[] = [];
  for (const template of [
    html`<lr-activity-feed .strings=${{ activityFeedLabel: 'Activité' }}></lr-activity-feed>`,
    html`<lr-activity-feed label="Activity" .strings=${{ activityFeedLabel: 'Activité' }}></lr-activity-feed>`,
    html`<lr-activity-feed label="" .strings=${{ activityFeedLabel: 'Activité' }}></lr-activity-feed>`,
  ]) {
    const el = (await fixture(template)) as LyraActivityFeed;
    labels.push(el.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim());
  }
  expect(labels).to.deep.equal(['Activité', 'Activity', '']);
});

it('toggles expanded and fires lr-toggle on header click', async () => {
  const el = (await fixture(html`<lr-activity-feed></lr-activity-feed>`)) as LyraActivityFeed;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLButtonElement;
  let firing = oneEvent(el, 'lr-toggle');
  header.click();
  const event = await firing;
  await el.updateComplete;
  expect(el.expanded).to.be.true;
  expect((event as CustomEvent).detail).to.deep.equal({ expanded: true });
});

it('forwards host focus and blur to the disclosure button', async () => {
  const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed></lr-activity-feed>`);
  const header = el.shadowRoot!.querySelector('button[part="header"]');

  await focusByKeyboard(el);
  expect(el.shadowRoot!.activeElement === header).to.equal(true);

  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it('replays connected focus after the first render unless blur cancels it', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  const el = document.createElement('lr-activity-feed');
  wrapper.append(el);

  el.focus({ preventScroll: true });
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('header');
  el.blur();

  const canceled = document.createElement('lr-activity-feed');
  wrapper.append(canceled);
  canceled.focus();
  canceled.blur();
  await canceled.updateComplete;
  expect(canceled.shadowRoot!.activeElement === null).to.equal(true);
});

it('wires the LiveStreamingDemo story before its first Start run bubbling click', async () => {
  const { LiveStreamingDemo } = await import('./activity-feed.stories.js');
  const root = (await fixture(LiveStreamingDemo.render!({}, null as never))) as HTMLElement;
  const feed = root.querySelector<LyraActivityFeed>('lr-activity-feed')!;
  const start = root.querySelector<HTMLButtonElement>('[data-start]')!;

  start.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  await feed.updateComplete;
  expect(feed.expanded).to.be.true;
  expect(feed.mode).to.equal('live');
});

it('ships activity-feed stories for blank semantics and rich virtual entry-text styling', async () => {
  type ActivityFeedStory = {
    render?: (args: Record<string, never>, context: unknown) => ReturnType<typeof html>;
  };
  const stories = (await import('./activity-feed.stories.js')) as unknown as Record<string, ActivityFeedStory>;

  const blankStory = stories['BlankVisibleLabel'];
  expect(blankStory?.render !== undefined).to.equal(true);
  if (!blankStory?.render) return;
  const blank = (await fixture(blankStory.render({}, null))) as LyraActivityFeed;
  const blankHeader = blank.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
  const blankLabel = blank.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  expect(blank.label).to.equal('');
  expect(blankLabel.textContent).to.equal('');
  expect(blankHeader.getAttribute('aria-label')).to.equal('Activity feed');
  expect((await semanticListOwner(blank)).getAttribute('aria-label')).to.equal('Activity feed');

  const richStory = stories['RichEntryTextWithConsumerPartStyling'];
  expect(richStory?.render !== undefined).to.equal(true);
  if (!richStory?.render) return;
  const richRoot = (await fixture(richStory.render({}, null))) as HTMLElement;
  const rich = richRoot.querySelector<LyraActivityFeed>('lr-activity-feed')!;
  const virtualList = rich.shadowRoot!.querySelector('lr-virtual-list')!;
  const text = (await semanticListOwner(rich)).querySelector<HTMLElement>('[part="entry-text"]')!;

  expect(virtualList.getAttribute('exportparts')).to.contain('entry-text:entry-text');
  expect(text.querySelector('strong')?.textContent).to.equal('Searching the web for recent changes');
  expect(getComputedStyle(text).fontStyle).to.equal('italic');
});

it('makes [part="body"] a tab stop only while it overflows, with a visible focus ring', async () => {
  const el = (await fixture(
    html`<lr-activity-feed expanded .entries=${makeEntries(3)}></lr-activity-feed>`,
  )) as LyraActivityFeed;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(body.hasAttribute('tabindex'), 'a list that fits adds no tab stop').to.equal(false);
  el.style.setProperty('--lr-activity-feed-max-height', '1rem');
  await waitUntil(() => body.getAttribute('tabindex') === '0', 'an overflowing list becomes keyboard-scrollable');
  expect(body.getAttribute('role')).to.equal('list');
  expect(getComputedStyle(body).outlineStyle).to.equal('none');
  await focusByKeyboard(body);
  expect(el.shadowRoot!.activeElement === body).to.be.true;
  const focused = getComputedStyle(body);
  expect(focused.outlineStyle).to.equal('solid');
  expect(focused.outlineWidth).to.equal('3px'); // --lr-focus-ring-width
  expect(focused.outlineOffset).to.equal('-3px'); // The complete ring stays inside the clipped panel.
});

it('is accessible collapsed, with no entries', async () => {
  const el = (await fixture(html`<lr-activity-feed></lr-activity-feed>`)) as LyraActivityFeed;
  await expect(el).to.be.accessible();
});

it('is accessible expanded, with entries, icons, variants, and timestamps', async () => {
  const el = (await fixture(
    html`<lr-activity-feed
      expanded
      with-timestamps
      .entries=${[
        {
          id: '1',
          text: 'Searching the web…',
          icon: '🔍',
          variant: 'brand',
          timestamp: new Date(),
        },
        { id: '2', text: 'Read src/index.ts', variant: 'success' },
      ]}
    ></lr-activity-feed>`,
  )) as LyraActivityFeed;
  await expect(el).to.be.accessible();
});

it('normalizes duplicate entry ids first-wins before rendering', async () => {
  const el = await fixture<LyraActivityFeed>(html`
    <lr-activity-feed
      expanded
      .entries=${[
        { id: 'same', text: 'First entry' },
        { id: 'same', text: 'Later duplicate' },
      ]}
    ></lr-activity-feed>
  `);
  const rows = el.shadowRoot!.querySelectorAll('[part~="entry"]');
  expect(rows).to.have.length(1);
  expect(rows[0]!.textContent).to.contain('First entry');
  expect(rows[0]!.textContent).not.to.contain('Later duplicate');
});

for (const [offset, expected] of [['0px', '-3px'], ['5px', '-8px'], ['-5px', '-3px']]) {
  it(`keeps the clipped focus ring inward with authored offset ${offset}`, async () => {
    const el = await fixture<LyraActivityFeed>(html`
      <lr-activity-feed data-lr-theme-scope expanded .entries=${makeEntries(3)} style=${`--lr-focus-ring-width: 3px; --lr-focus-ring-offset: ${offset}; --lr-activity-feed-max-height: 1rem`}></lr-activity-feed>
    `);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => body.getAttribute('tabindex') === '0', 'an overflowing list becomes keyboard-scrollable');
    for (const part of ['header', 'body']) {
      const target = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      await focusByKeyboard(target);
      expect(el.shadowRoot!.activeElement === target).to.equal(true);
      const computed = getComputedStyle(target);
      expect(computed.outlineStyle).to.equal('solid');
      expect(computed.outlineWidth).to.equal('3px');
      expect(computed.outlineOffset).to.equal(expected);
    }
  });
}

it('dispatches a native header click through the cancelable lifecycle when the host is clicked', async () => {
  const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed></lr-activity-feed>`);
  const header = el.shadowRoot!.querySelector('button[part="header"]');
  const fromHeader: boolean[] = [];
  const requests: boolean[] = [];
  const toggles: boolean[] = [];
  el.addEventListener('click', (event) => fromHeader.push(event.composedPath()[0] === header));
  el.addEventListener('lr-toggle-request', (event) => requests.push(event.detail.expanded));
  el.addEventListener('lr-toggle-request', (event) => event.preventDefault(), { once: true });
  el.addEventListener('lr-toggle', (event) => toggles.push(event.detail.expanded));

  el.click();
  expect(el.expanded).to.equal(false);
  expect(toggles).to.deep.equal([]);

  el.click();
  expect(el.expanded).to.equal(true);
  expect(fromHeader).to.deep.equal([true, true]);
  expect(requests).to.deep.equal([true, true]);
  expect(toggles).to.deep.equal([true]);
});

it('dispatches an ordinary host click before the header exists without opening the feed', () => {
  const el = document.createElement('lr-activity-feed');
  let clickedOnHost = false;
  let requests = 0;
  el.addEventListener('click', event => { clickedOnHost = event.composedPath()[0] === el; });
  el.addEventListener('lr-toggle-request', () => { requests++; });
  el.click();
  expect(clickedOnHost).to.equal(true);
  expect(requests).to.equal(0);
  expect(el.expanded).to.equal(false);
});

it('keeps post-hoc scrolling separate from live tail following', async () => {
  const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed expanded mode="post-hoc"
    style="--lr-activity-feed-max-height: 120px" .entries=${makeEntries(20)}></lr-activity-feed>`);
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  el.follow = false;
  await el.updateComplete;
  expect(body.scrollHeight).to.be.greaterThan(body.clientHeight);

  let changes = 0;
  el.addEventListener('lr-follow-change', () => { changes++; });
  const scrolled = oneEvent(body, 'scroll');
  body.scrollTop = body.scrollHeight;
  await scrolled;

  expect(body.scrollTop).to.be.greaterThan(0);
  expect(el.follow).to.equal(false);
  expect(changes).to.equal(0);
});

it('does not add a second scroll region around the virtual list', async () => {
  const el = (await fixture(html`
    <lr-activity-feed expanded virtualize-at="0" .entries=${makeEntries(300)}></lr-activity-feed>
  `)) as LyraActivityFeed;
  await semanticListOwner(el);
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  expect(getComputedStyle(body).overflowY).to.equal('hidden');
  const list = el.shadowRoot!.querySelector<HTMLElement>('lr-virtual-list')!;
  expect(list.getBoundingClientRect().height, `list ${list.offsetHeight} body ${body.clientHeight}/${body.scrollHeight}`).to.be.at.most(body.clientHeight);
});

it('preserves an explicit follow=false assigned in the same update as expanding or entering live mode', async () => {
  const el = await fixture<LyraActivityFeed>(html`
    <lr-activity-feed mode="post-hoc" style="--lr-activity-feed-max-height: 120px" .entries=${makeEntries(20)}></lr-activity-feed>
  `);
  el.expanded = true;
  el.mode = 'live';
  el.follow = false;
  await el.updateComplete;
  expect(el.follow).to.equal(false);
  expect(el.getAttribute('follow')).to.equal('false');
});

it('normalizes invalid or removed reflected size and frame attributes on lr-activity-feed', async () => {
  const el = await fixture<LyraActivityFeed>(html`
    <lr-activity-feed size="bogus" frame="bogus"></lr-activity-feed>
  `);
  expect(el.size).to.equal('m');
  expect(el.getAttribute('size')).to.equal('m');
  expect(el.frame).to.equal('card');
  expect(el.getAttribute('frame')).to.equal('card');

  el.size = 's';
  el.frame = 'plain';
  await el.updateComplete;
  el.removeAttribute('size');
  el.removeAttribute('frame');
  await el.updateComplete;
  expect(el.size).to.equal('m');
  expect(el.frame).to.equal('card');
});

it('keeps its own compact header font size inside a thinking panel', async () => {
  const panel = await fixture<HTMLElement>(html`<lr-thinking-panel
    expanded
    style="font-size: 17px; --lr-thinking-panel-compact-header-font-size: 30px"
    ><lr-activity-feed size="s" .entries=${makeEntries(2)}></lr-activity-feed></lr-thinking-panel>`);
  const feed = panel.querySelector<LyraActivityFeed>('lr-activity-feed')!;
  await feed.updateComplete;
  const header = feed.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
  expect(getComputedStyle(header).fontSize).to.equal(getComputedStyle(feed).fontSize);
});
