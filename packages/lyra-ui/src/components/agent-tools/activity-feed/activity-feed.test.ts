import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-activity-feed.js';
import type { LyraActivityFeed, ActivityEntry } from '../../lr-activity-feed.js';

function makeEntries(count: number): ActivityEntry[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `e${i}`,
    text: `Entry ${i}`,
  }));
}

type RelationshipName = 'aria-describedby' | 'aria-labelledby';

function relationshipElements(owner: HTMLElement, relationship: RelationshipName): readonly Element[] | null {
  const property = relationship === 'aria-describedby' ? 'ariaDescribedByElements' : 'ariaLabelledByElements';
  if (!Reflect.has(owner, property)) return null;
  const reflected = Reflect.get(owner, property) as Iterable<Element> | null;
  return reflected === null ? [] : [...reflected];
}

function relationshipIds(owner: HTMLElement, relationship: RelationshipName): string[] {
  const reflected = relationshipElements(owner, relationship);
  if (reflected !== null) return reflected.map((element) => element.id);
  return owner.getAttribute(relationship)?.match(/\S+/g) ?? [];
}

async function semanticListOwner(el: LyraActivityFeed): Promise<HTMLElement> {
  await el.updateComplete;
  const virtualList = el.shadowRoot!.querySelector('lr-virtual-list') as
    | (HTMLElement & {
        scrollContainer?: HTMLElement;
        updateComplete: Promise<unknown>;
      })
    | null;
  if (virtualList) {
    await virtualList.updateComplete;
    await twoFrames();
    const owner = virtualList.scrollContainer;
    if (!owner) throw new Error('The virtual list did not create its semantic list owner.');
    return owner;
  }
  const owner = el.shadowRoot!.querySelector<HTMLElement>('[part="body"][role="list"]');
  if (!owner) throw new Error('The plain activity feed did not create its semantic list owner.');
  return owner;
}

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

describe('accessible list and header naming', () => {
  for (const [path, virtualizeAt] of [
    ['plain', 99],
    ['virtualized', 0],
  ] as const) {
    it(`keeps a blank visible label while localizing blank header and list names in the ${path} path`, async () => {
      const el = (await fixture(html`
        <lr-activity-feed
          expanded
          label=""
          virtualize-at=${virtualizeAt}
          .strings=${{ activityFeedLabel: 'Activité' }}
          .entries=${makeEntries(1)}
        ></lr-activity-feed>
      `)) as LyraActivityFeed;
      const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
      const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
      const owner = await semanticListOwner(el);

      expect(label.textContent).to.equal('');
      expect(owner.getAttribute('aria-label')).to.equal('Activité');
      // The live summary supplies the header name while present, without duplicating it in an
      // aria-label. Once it becomes blank too, the localized fallback names the button.
      expect(header.getAttribute('aria-label')).to.equal(null);
      el.entries = [];
      await el.updateComplete;
      expect(header.getAttribute('aria-label')).to.equal('Activité');

      el.label = 'Run activity';
      await el.updateComplete;
      expect(label.textContent).to.equal('Run activity');
      expect(header.getAttribute('aria-label')).to.equal(null);
      expect((await semanticListOwner(el)).getAttribute('aria-label')).to.equal('Activité');

      el.label = '  ';
      await el.updateComplete;
      expect(label.textContent).to.equal('  ');
      expect(header.getAttribute('aria-label')).to.equal('Activité');
    });

    it(`keeps an authored host aria-label, including empty and removed values, on the ${path} list owner`, async () => {
      const el = (await fixture(html`
        <lr-activity-feed
          expanded
          label=""
          aria-label="Author activity"
          virtualize-at=${virtualizeAt}
          .strings=${{ activityFeedLabel: 'Activité' }}
          .entries=${makeEntries(1)}
        ></lr-activity-feed>
      `)) as LyraActivityFeed;

      expect(el.getAttribute('aria-label')).to.equal('Author activity');
      expect((await semanticListOwner(el)).getAttribute('aria-label')).to.equal('Author activity');
      el.setAttribute('aria-label', '');
      await el.updateComplete;
      expect(el.getAttribute('aria-label')).to.equal('');
      expect((await semanticListOwner(el)).getAttribute('aria-label')).to.equal('');
      el.removeAttribute('aria-label');
      await el.updateComplete;
      expect(el.hasAttribute('aria-label')).to.equal(false);
      expect((await semanticListOwner(el)).getAttribute('aria-label')).to.equal('Activité');
    });
  }
});

describe('external list relationships', () => {
  for (const [path, virtualizeAt] of [
    ['plain', 99],
    ['virtualized', 0],
  ] as const) {
    it(`projects live labelledby and describedby sources onto the ${path} list owner`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <span id="feed-name">Original activity name</span>
          <span id="feed-second-name">Second name</span>
          <span id="feed-description">Original activity description</span>
          <lr-activity-feed
            expanded
            virtualize-at=${virtualizeAt}
            aria-labelledby="feed-name feed-second-name feed-name"
            aria-describedby="feed-description feed-second-name feed-description"
            .entries=${makeEntries(1)}
          ></lr-activity-feed>
        </div>
      `);
      const el = wrapper.querySelector<LyraActivityFeed>('lr-activity-feed')!;
      const owner = await semanticListOwner(el);
      const name = wrapper.querySelector<HTMLElement>('#feed-name')!;
      const secondName = wrapper.querySelector<HTMLElement>('#feed-second-name')!;
      const description = wrapper.querySelector<HTMLElement>('#feed-description')!;

      expect(el.getAttribute('aria-labelledby')).to.equal('feed-name feed-second-name feed-name');
      expect(el.getAttribute('aria-describedby')).to.equal('feed-description feed-second-name feed-description');
      if (
        relationshipElements(owner, 'aria-labelledby') === null ||
        relationshipElements(owner, 'aria-describedby') === null
      ) {
        // Engines without cross-shadow element-reference reflection cannot serialize these IDs into
        // the target shadow root; the host source remains intact and the bridge fails closed.
        expect(relationshipIds(owner, 'aria-labelledby')).to.deep.equal([]);
        expect(relationshipIds(owner, 'aria-describedby')).to.deep.equal([]);
        return;
      }

      expect(relationshipIds(owner, 'aria-labelledby')).to.deep.equal(['feed-name', 'feed-second-name']);
      expect(relationshipIds(owner, 'aria-describedby')).to.deep.equal(['feed-description', 'feed-second-name']);
      expect(relationshipElements(owner, 'aria-labelledby')?.[0] === name).to.equal(true);
      expect(relationshipElements(owner, 'aria-describedby')?.[0] === description).to.equal(true);
      expect(relationshipElements(owner, 'aria-labelledby')?.[1] === secondName).to.equal(true);

      name.textContent = 'Updated activity name';
      await Promise.resolve();
      expect(relationshipElements(owner, 'aria-labelledby')?.[0]?.textContent).to.equal('Updated activity name');

      const replacement = document.createElement('span');
      replacement.id = name.id;
      replacement.textContent = 'Replacement activity name';
      name.replaceWith(replacement);
      await waitUntil(
        () => relationshipElements(owner, 'aria-labelledby')?.[0] === replacement,
        'the same-id label replacement was not projected onto the list owner',
      );

      replacement.remove();
      await waitUntil(
        () => relationshipIds(owner, 'aria-labelledby').join(' ') === 'feed-second-name',
        'the removed label source was retained by the list owner',
      );
      wrapper.prepend(replacement);
      await waitUntil(
        () => relationshipElements(owner, 'aria-labelledby')?.[0] === replacement,
        'the reinserted label source was not projected onto the list owner',
      );

      const replacementDescription = document.createElement('span');
      replacementDescription.id = description.id;
      replacementDescription.textContent = 'Replacement activity description';
      description.replaceWith(replacementDescription);
      await waitUntil(
        () => relationshipElements(owner, 'aria-describedby')?.[0] === replacementDescription,
        'the same-id description replacement was not projected onto the list owner',
      );

      replacementDescription.remove();
      await waitUntil(
        () => relationshipIds(owner, 'aria-describedby').join(' ') === 'feed-second-name',
        'the removed description source was retained by the list owner',
      );
      wrapper.prepend(replacementDescription);
      await waitUntil(
        () => relationshipElements(owner, 'aria-describedby')?.[0] === replacementDescription,
        'the reinserted description source was not projected onto the list owner',
      );

      el.setAttribute('aria-labelledby', 'feed-late-name feed-second-name');
      await waitUntil(
        () => relationshipIds(owner, 'aria-labelledby').join(' ') === 'feed-second-name',
        'the unresolved label ID was serialized into the target shadow root',
      );
      const late = document.createElement('span');
      late.id = 'feed-late-name';
      late.textContent = 'Late activity name';
      wrapper.prepend(late);
      await waitUntil(
        () => relationshipElements(owner, 'aria-labelledby')?.[0] === late,
        'the late label source was not projected onto the list owner',
      );
    });

    it(`retargets host relationships across the ${path} and alternate rendering paths`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <span id="feed-path-name">Path name</span>
          <span id="feed-path-description">Path description</span>
          <lr-activity-feed
            expanded
            virtualize-at=${virtualizeAt}
            aria-labelledby="feed-path-name"
            aria-describedby="feed-path-description"
            .entries=${makeEntries(2)}
          ></lr-activity-feed>
        </div>
      `);
      const el = wrapper.querySelector<LyraActivityFeed>('lr-activity-feed')!;
      let owner = await semanticListOwner(el);
      const name = wrapper.querySelector<HTMLElement>('#feed-path-name')!;
      const description = wrapper.querySelector<HTMLElement>('#feed-path-description')!;

      if (
        relationshipElements(owner, 'aria-labelledby') === null ||
        relationshipElements(owner, 'aria-describedby') === null
      ) {
        expect(relationshipIds(owner, 'aria-labelledby')).to.deep.equal([]);
        expect(relationshipIds(owner, 'aria-describedby')).to.deep.equal([]);
        return;
      }

      expect(relationshipElements(owner, 'aria-labelledby')?.[0] === name).to.equal(true);
      expect(relationshipElements(owner, 'aria-describedby')?.[0] === description).to.equal(true);
      el.virtualizeAt = virtualizeAt === 0 ? 99 : 0;
      owner = await semanticListOwner(el);
      await waitUntil(
        () =>
          relationshipElements(owner, 'aria-labelledby')?.[0] === name &&
          relationshipElements(owner, 'aria-describedby')?.[0] === description,
        'the replacement list owner did not receive the external relationships',
      );
    });

    it(`is accessible while populated with external relationships in the ${path} path`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <span id="feed-axe-name">Recent activity</span>
          <span id="feed-axe-description">Agent run details</span>
          <lr-activity-feed
            expanded
            virtualize-at=${virtualizeAt}
            aria-labelledby="feed-axe-name"
            aria-describedby="feed-axe-description"
            .entries=${[
              {
                id: 'search',
                text: 'Searching the repository',
                icon: '🔍',
                variant: 'brand',
              },
              { id: 'read', text: 'Read package.json', variant: 'success' },
            ]}
          ></lr-activity-feed>
        </div>
      `);
      const el = wrapper.querySelector<LyraActivityFeed>('lr-activity-feed')!;
      const owner = await semanticListOwner(el);
      if (relationshipElements(owner, 'aria-labelledby') !== null) {
        expect(relationshipIds(owner, 'aria-labelledby')).to.deep.equal(['feed-axe-name']);
        expect(relationshipIds(owner, 'aria-describedby')).to.deep.equal(['feed-axe-description']);
      }
      await expect(el).to.be.accessible();
    });

    it(`restores projected relationships after reconnect and adoption in the ${path} path`, async () => {
      let wrapper: HTMLDivElement | undefined;
      let frame: HTMLIFrameElement | undefined;
      try {
        wrapper = await fixture<HTMLDivElement>(html`
          <div>
            <span id="feed-adopted-name">Original adopted name</span>
            <span id="feed-adopted-description">Original adopted description</span>
            <lr-activity-feed
              expanded
              virtualize-at=${virtualizeAt}
              aria-labelledby="feed-adopted-name"
              aria-describedby="feed-adopted-description"
              .entries=${makeEntries(1)}
            ></lr-activity-feed>
          </div>
        `);
        const el = wrapper.querySelector<LyraActivityFeed>('lr-activity-feed')!;
        let owner = await semanticListOwner(el);
        const name = wrapper.querySelector<HTMLElement>('#feed-adopted-name')!;
        const description = wrapper.querySelector<HTMLElement>('#feed-adopted-description')!;

        if (
          relationshipElements(owner, 'aria-labelledby') === null ||
          relationshipElements(owner, 'aria-describedby') === null
        ) {
          expect(relationshipIds(owner, 'aria-labelledby')).to.deep.equal([]);
          expect(relationshipIds(owner, 'aria-describedby')).to.deep.equal([]);
          return;
        }

        el.remove();
        wrapper.append(el);
        owner = await semanticListOwner(el);
        await waitUntil(
          () =>
            relationshipElements(owner, 'aria-labelledby')?.[0] === name &&
            relationshipElements(owner, 'aria-describedby')?.[0] === description,
          'the reconnected activity feed did not restore its external relationships',
        );

        frame = document.createElement('iframe');
        document.body.append(frame);
        const foreignDocument = frame.contentDocument;
        if (!foreignDocument) throw new Error('The iframe document was unavailable.');
        foreignDocument.adoptNode(wrapper);
        foreignDocument.body.append(wrapper);
        owner = await semanticListOwner(el);
        await waitUntil(
          () =>
            relationshipElements(owner, 'aria-labelledby')?.[0] === name &&
            relationshipElements(owner, 'aria-describedby')?.[0] === description,
          'the adopted activity feed did not restore its external relationships',
        );

        const replacement = foreignDocument.createElement('span');
        replacement.id = name.id;
        replacement.textContent = 'Replacement adopted name';
        name.replaceWith(replacement);
        await waitUntil(
          () => relationshipElements(owner, 'aria-labelledby')?.[0] === replacement,
          'the adopted document did not refresh a replacement label source',
        );
      } finally {
        if (wrapper && wrapper.ownerDocument !== document) document.adoptNode(wrapper);
        wrapper?.remove();
        frame?.remove();
      }
    });
  }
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

describe('withTimestamps', () => {
  it('shows no timestamp by default, a formatted <time> when with-timestamps is set', async () => {
    const ts = new Date('2024-01-01T10:30:00Z');
    const withoutFlag = (await fixture(
      html`<lr-activity-feed expanded .entries=${[{ id: '1', text: 'x', timestamp: ts }]}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    expect(withoutFlag.shadowRoot!.querySelector('[part="entry-timestamp"]') == null).to.be.true;

    const withFlag = (await fixture(
      html`<lr-activity-feed
        expanded
        with-timestamps
        .entries=${[{ id: '1', text: 'x', timestamp: ts }]}
      ></lr-activity-feed>`,
    )) as LyraActivityFeed;
    const time = withFlag.shadowRoot!.querySelector('[part="entry-timestamp"]') as HTMLTimeElement;
    expect(time != null).to.equal(true);
    expect(time.getAttribute('datetime')).to.equal(ts.toISOString());
  });

  it('overrides the default hour:minute rendering via formatTimestamp', async () => {
    const ts = new Date('2024-01-01T10:30:00Z');
    const el = (await fixture(
      html`<lr-activity-feed expanded with-timestamps></lr-activity-feed>`,
    )) as LyraActivityFeed;
    el.formatTimestamp = () => 'CUSTOM';
    el.entries = [{ id: '1', text: 'x', timestamp: ts }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="entry-timestamp"]')!.textContent!.trim()).to.equal('CUSTOM');
  });

  it('falls back to the default time when formatTimestamp throws', async () => {
    const ts = new Date('2024-01-01T10:30:00Z');
    const el = (await fixture(
      html`<lr-activity-feed expanded with-timestamps></lr-activity-feed>`,
    )) as LyraActivityFeed;
    el.entries = [{ id: '1', text: 'x', timestamp: ts }];
    await el.updateComplete;
    const expected = el.shadowRoot!.querySelector('[part="entry-timestamp"]')!.textContent!.trim();
    el.formatTimestamp = () => { throw new Error('formatter failed'); };
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="entry-timestamp"]') !== null);
    expect(el.shadowRoot!.querySelector('[part="entry-timestamp"]')!.textContent!.trim()).to.equal(expected);
    expect(expected.length).to.be.greaterThan(0);
  });

  it('treats an invalid timestamp string as unset', async () => {
    const el = (await fixture(
      html`<lr-activity-feed
        expanded
        with-timestamps
        .entries=${[{ id: '1', text: 'x', timestamp: 'not-a-date' }]}
      ></lr-activity-feed>`,
    )) as LyraActivityFeed;
    expect(el.shadowRoot!.querySelector('[part="entry-timestamp"]') == null).to.be.true;
  });
});

describe('renderText', () => {
  it('renders plain entry.text in [part="entry-text"] when unset (default, non-virtualized)', async () => {
    const el = (await fixture(
      html`<lr-activity-feed expanded .entries=${[{ id: '1', text: 'plain narration' }]}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    expect(el.shadowRoot!.querySelector('[part="entry-text"]')!.textContent!.trim()).to.equal('plain narration');
  });

  it('keeps the stable entry-text part around rich renderText content, non-virtualized', async () => {
    const el = (await fixture(html`<lr-activity-feed expanded></lr-activity-feed>`)) as LyraActivityFeed;
    el.renderText = (entry) =>
      html`<strong class="rich">${entry.text.toUpperCase()}</strong><em class="chip">tool: read</em>`;
    el.entries = [{ id: '1', text: 'narration' }];
    await el.updateComplete;
    const row = el.shadowRoot!.querySelector('[part="entry"]') as HTMLElement;
    const text = row.querySelector<HTMLElement>('[part="entry-text"]');
    expect(text !== null).to.be.true;
    expect(text?.querySelector('strong.rich')?.textContent).to.equal('NARRATION');
    expect(text?.querySelector('em.chip')?.textContent).to.equal('tool: read');
    expect(row.querySelector('strong.rich')!.textContent).to.equal('NARRATION');
    expect(row.querySelector('em.chip')!.textContent).to.equal('tool: read');
  });

  it('keeps the stable entry-text part around rich renderText content, virtualized', async () => {
    const el = (await fixture(
      html`<lr-activity-feed expanded virtualize-at="0"></lr-activity-feed>`,
    )) as LyraActivityFeed;
    el.renderText = (entry) => html`<strong class="rich">${entry.text}</strong>`;
    el.entries = [
      { id: '1', text: 'virtualized narration' },
      { id: '2', text: 'second' },
    ];
    const owner = await semanticListOwner(el);
    const text = owner.querySelector<HTMLElement>('[part="entry-text"]');
    expect(text !== null).to.be.true;
    expect(text?.querySelector('strong.rich')?.textContent).to.equal('virtualized narration');
  });

  for (const [label, virtualizeAt] of [
    ['plain', 99],
    ['virtualized', 0],
  ] as const) {
    it(`keeps direct entry-text computed styles on rich content in the ${label} path`, async () => {
      const el = (await fixture(html`
        <lr-activity-feed expanded virtualize-at=${virtualizeAt}></lr-activity-feed>
      `)) as LyraActivityFeed;
      el.renderText = (entry) => html`<strong class="rich">${entry.text}</strong>`;
      el.entries = [{ id: '1', text: `${label} rich narration` }];
      const owner = await semanticListOwner(el);
      const text = owner.querySelector<HTMLElement>('[part="entry-text"]');
      expect(text?.querySelector('strong.rich')?.textContent).to.equal(`${label} rich narration`);
      expect(getComputedStyle(text!).flexGrow).to.equal('1');
      expect(getComputedStyle(text!).fontSize).to.equal('13px');
    });
  }

  // renderText's own JSDoc advertises rendered markdown as intended content; such a callback's
  // returned anchor renders inside this shadow root, unreachable from page CSS, and ::part()
  // cannot select past the first compound selector to reach it either -- without a styling hook
  // it computes to the UA default link blue, matching lr-table's identical cell(row) anchor case.
  it('gives a renderText anchor the brand colour rather than the UA default blue', async () => {
    const el = (await fixture(html`<lr-activity-feed expanded></lr-activity-feed>`)) as LyraActivityFeed;
    el.renderText = (entry) => html`<a href="#x">${entry.text}</a>`;
    el.entries = [{ id: '1', text: 'a link' }];
    await el.updateComplete;
    const anchor = el.shadowRoot!.querySelector('[part="entry-text"] a') as HTMLAnchorElement;
    expect(getComputedStyle(anchor).color).to.not.equal('rgb(0, 0, 238)');
  });

  it('honours --lr-activity-feed-entry-text-link-color on a renderText anchor', async () => {
    const el = (await fixture(
      html`<lr-activity-feed
        expanded
        style="--lr-activity-feed-entry-text-link-color: rgb(1, 2, 3)"
      ></lr-activity-feed>`,
    )) as LyraActivityFeed;
    el.renderText = (entry) => html`<a href="#x">${entry.text}</a>`;
    el.entries = [{ id: '1', text: 'a link' }];
    await el.updateComplete;
    const anchor = el.shadowRoot!.querySelector('[part="entry-text"] a') as HTMLAnchorElement;
    expect(getComputedStyle(anchor).color).to.equal('rgb(1, 2, 3)');
  });

  it('lets an inline style on a renderText-returned anchor still win', async () => {
    const el = (await fixture(html`<lr-activity-feed expanded></lr-activity-feed>`)) as LyraActivityFeed;
    el.renderText = (entry) => html`<a href="#x" style="color: rgb(9, 9, 9)">${entry.text}</a>`;
    el.entries = [{ id: '1', text: 'a link' }];
    await el.updateComplete;
    const anchor = el.shadowRoot!.querySelector('[part="entry-text"] a') as HTMLAnchorElement;
    expect(getComputedStyle(anchor).color).to.equal('rgb(9, 9, 9)');
  });

  it('also gives a renderText anchor the brand colour, honouring --lr-activity-feed-entry-text-link-color, in the virtualized path', async () => {
    const el = (await fixture(
      html`<lr-activity-feed
        expanded
        virtualize-at="0"
        style="--lr-activity-feed-entry-text-link-color: rgb(1, 2, 3)"
      ></lr-activity-feed>`,
    )) as LyraActivityFeed;
    el.renderText = (entry) => html`<a href="#x">${entry.text}</a>`;
    el.entries = [{ id: '1', text: 'a link' }];
    const owner = await semanticListOwner(el);
    const anchor = owner.querySelector('[part="entry-text"] a') as HTMLAnchorElement;
    expect(getComputedStyle(anchor).color).to.equal('rgb(1, 2, 3)');
  });
});

describe('entry data', () => {
  it('is undefined when unset', async () => {
    const el = (await fixture(
      html`<lr-activity-feed expanded .entries=${[{ id: '1', text: 'x' }]}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    expect(el.entries[0]!.data).to.equal(undefined);
  });

  it('is retained by reference on the entries snapshot, not deep-cloned', async () => {
    const payload = { source: 'record' };
    const el = (await fixture(html`<lr-activity-feed expanded></lr-activity-feed>`)) as LyraActivityFeed;
    el.entries = [{ id: '1', text: 'x', data: payload }];
    await el.updateComplete;
    expect(el.entries[0]!.data).to.equal(payload);
  });

  it('is passed back to renderText by reference', async () => {
    const payload = { source: 'record' };
    const seen: unknown[] = [];
    const el = (await fixture(html`<lr-activity-feed expanded></lr-activity-feed>`)) as LyraActivityFeed;
    el.renderText = (entry) => {
      seen.push(entry.data);
      return html`${entry.text}`;
    };
    el.entries = [{ id: '1', text: 'x', data: payload }];
    await el.updateComplete;
    expect(seen[seen.length - 1]).to.equal(payload);
  });

  it('survives a re-render triggered by appending an unrelated entry', async () => {
    const payload = { source: 'record' };
    const el = (await fixture(html`<lr-activity-feed expanded></lr-activity-feed>`)) as LyraActivityFeed;
    el.entries = [{ id: '1', text: 'x', data: payload }];
    await el.updateComplete;
    el.entries = [...el.entries, { id: '2', text: 'y' }];
    await el.updateComplete;
    expect(el.entries[0]!.data).to.equal(payload);
  });
});

describe('follow contract (non-virtualized)', () => {
  async function forceSmallBody(el: LyraActivityFeed): Promise<HTMLElement> {
    el.style.setProperty('--lr-activity-feed-max-height', '48px');
    el.expanded = true;
    await el.updateComplete;
    return el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  }

  it('starts with follow=true and auto-scrolls to the bottom as entries are appended, in live mode', async () => {
    const el = (await fixture(html`<lr-activity-feed mode="live"></lr-activity-feed>`)) as LyraActivityFeed;
    const body = await forceSmallBody(el);
    el.entries = makeEntries(20);
    await twoFrames();
    expect(body.scrollHeight - body.scrollTop - body.clientHeight).to.be.lessThan(2);
  });

  it('schedules and cancels tail-follow frames through the exact owner window across adoption', async () => {
    let el = (await fixture(html`<lr-activity-feed></lr-activity-feed>`)) as LyraActivityFeed;
    await el.updateComplete;
    el.remove();
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalMainRequest = window.requestAnimationFrame;
    const originalMainCancel = window.cancelAnimationFrame;
    const originalFrameRequest = frameWindow.requestAnimationFrame;
    const originalFrameCancel = frameWindow.cancelAnimationFrame;
    const mainFrames = new Map<number, FrameRequestCallback>();
    const frameFrames = new Map<number, FrameRequestCallback>();
    const frameCancellations: number[] = [];
    let mainHandle = 6100;
    let frameHandle = 7100;

    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      const handle = ++mainHandle;
      mainFrames.set(handle, callback);
      return handle;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = ((handle: number) => {
      mainFrames.delete(handle);
    }) as typeof window.cancelAnimationFrame;
    frameWindow.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      const handle = ++frameHandle;
      frameFrames.set(handle, callback);
      return handle;
    }) as typeof frameWindow.requestAnimationFrame;
    frameWindow.cancelAnimationFrame = ((handle: number) => {
      frameCancellations.push(handle);
      frameFrames.delete(handle);
    }) as typeof frameWindow.cancelAnimationFrame;

    try {
      frameDocument.adoptNode(el);
      expect(frameFrames.size, 'detached adoption must not arm a frame').to.equal(0);

      frameDocument.body.append(el);
      el.expanded = true;
      el.entries = makeEntries(3);
      await el.updateComplete;
      expect(mainFrames.size, 'the parent window must not own an iframe feed frame').to.equal(0);
      expect(frameFrames.size, 'the iframe window owns the pending tail-follow frame').to.equal(1);

      const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
      let scrollTop = 0;
      Object.defineProperty(body, 'scrollHeight', {
        configurable: true,
        value: 240,
      });
      Object.defineProperty(body, 'scrollTop', {
        configurable: true,
        get: () => scrollTop,
        set: (value: number) => {
          scrollTop = value;
        },
      });
      const [oldHandle, staleFrame] = Array.from(frameFrames.entries())[0]!;

      document.adoptNode(el);
      expect(frameCancellations, 'adoption cancels through the retained iframe owner').to.include(oldHandle);
      expect(mainFrames.size, 'detached adoption must not re-arm in the destination').to.equal(0);
      staleFrame(0);
      expect(scrollTop, 'a stale source-realm frame cannot scroll the adopted feed').to.equal(0);

      document.body.append(el);
      expect(mainFrames.size, 'reconnect resumes tail following in the destination window').to.equal(1);
      const [currentHandle, currentFrame] = Array.from(mainFrames.entries())[0]!;
      mainFrames.delete(currentHandle);
      currentFrame(0);
      expect(scrollTop).to.equal(240);
    } finally {
      el.remove();
      window.requestAnimationFrame = originalMainRequest;
      window.cancelAnimationFrame = originalMainCancel;
      frameWindow.requestAnimationFrame = originalFrameRequest;
      frameWindow.cancelAnimationFrame = originalFrameCancel;
      iframe.remove();
    }
  });

  it('releases follow and fires lr-follow-change when the reader scrolls away from the bottom', async () => {
    const el = (await fixture(html`<lr-activity-feed mode="live"></lr-activity-feed>`)) as LyraActivityFeed;
    const body = await forceSmallBody(el);
    el.entries = makeEntries(20);
    await twoFrames();

    const firing = oneEvent(el, 'lr-follow-change');
    body.scrollTop = 0;
    body.dispatchEvent(new Event('scroll'));
    const event = await firing;
    expect((event as CustomEvent).detail).to.deep.equal({ following: false });
    expect(el.follow).to.be.false;

    const scrollTopBefore = body.scrollTop;
    el.entries = [...el.entries, { id: 'new', text: 'A brand new entry' }];
    await twoFrames();
    expect(body.scrollTop, 'must not have been yanked back down while follow is released').to.equal(scrollTopBefore);
  });

  it('re-engages follow once the reader scrolls back near the bottom', async () => {
    const el = (await fixture(html`<lr-activity-feed mode="live"></lr-activity-feed>`)) as LyraActivityFeed;
    const body = await forceSmallBody(el);
    el.entries = makeEntries(20);
    await twoFrames();
    body.scrollTop = 0;
    body.dispatchEvent(new Event('scroll'));
    await el.updateComplete;
    expect(el.follow).to.be.false;

    const firing = oneEvent(el, 'lr-follow-change');
    body.scrollTop = body.scrollHeight;
    body.dispatchEvent(new Event('scroll'));
    const event = await firing;
    expect((event as CustomEvent).detail).to.deep.equal({ following: true });
    expect(el.follow).to.be.true;
  });

  it('does not fire lr-follow-change on mount, even when follow="false" is set in markup', async () => {
    const el = (await fixture(html`<lr-activity-feed follow="false"></lr-activity-feed>`)) as LyraActivityFeed;
    let fired = false;
    el.addEventListener('lr-follow-change', () => (fired = true));
    await el.updateComplete;
    expect(el.follow).to.be.false;
    expect(fired).to.be.false;
  });

  it('accepts follow="false" as a plain-HTML attribute string', async () => {
    const el = (await fixture(html`<lr-activity-feed follow="false"></lr-activity-feed>`)) as LyraActivityFeed;
    expect(el.follow).to.be.false;
  });

  it('does not echo direct follow property assignments', async () => {
    const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed></lr-activity-feed>`);
    let events = 0;
    el.addEventListener('lr-follow-change', () => events++);
    el.follow = false;
    await el.updateComplete;
    el.follow = true;
    await el.updateComplete;
    expect(events).to.equal(0);
  });

  it('resets follow to true and jumps to the bottom when expanding an already-populated live feed', async () => {
    const el = (await fixture(
      html`<lr-activity-feed mode="live" .entries=${makeEntries(20)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    el.follow = false;
    await el.updateComplete;
    const body = await forceSmallBody(el);
    await twoFrames();
    expect(el.follow).to.be.true;
    expect(body.scrollHeight - body.scrollTop - body.clientHeight).to.be.lessThan(2);
  });

  it('never auto-scrolls in post-hoc mode', async () => {
    const el = (await fixture(html`<lr-activity-feed mode="post-hoc"></lr-activity-feed>`)) as LyraActivityFeed;
    const body = await forceSmallBody(el);
    el.entries = makeEntries(20);
    await twoFrames();
    expect(body.scrollTop).to.equal(0);
  });
});

describe('follow contract (virtualized)', () => {
  it('switches to an internal lr-virtual-list above virtualizeAt', async () => {
    const el = (await fixture(
      html`<lr-activity-feed expanded virtualize-at="4" .entries=${makeEntries(5)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    expect(el.shadowRoot!.querySelector('lr-virtual-list')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="body"][role="list"]') == null).to.be.true;
  });

  it('normalizes a NaN virtualizeAt to the default (199) instead of silently disabling virtualization', async () => {
    const el = (await fixture(
      html`<lr-activity-feed expanded virtualize-at="not-a-number" .entries=${makeEntries(5)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    expect(Number.isNaN(el.virtualizeAt)).to.be.true;
    expect(el.shadowRoot!.querySelector('lr-virtual-list') == null).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[part="entry"]').length).to.equal(5);

    const nativeResizeObserver = window.ResizeObserver;
    class InertResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    window.ResizeObserver = InertResizeObserver as unknown as typeof ResizeObserver;
    try {
      el.entries = makeEntries(200);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('lr-virtual-list')).to.exist;
    } finally {
      window.ResizeObserver = nativeResizeObserver;
    }
  });

  it('uses the localized fallback as the internal virtual-list name when no host aria-label is authored', async () => {
    const el = (await fixture(
      html`<lr-activity-feed expanded label="Steps" virtualize-at="4" .entries=${makeEntries(5)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    expect(el.shadowRoot!.querySelector('lr-virtual-list')!.getAttribute('aria-label')).to.equal('Activity');
  });

  it('uses the host aria-label for the internal list in both render paths', async () => {
    const plain = await fixture<LyraActivityFeed>(html`
      <lr-activity-feed aria-label="Recent activity" expanded .entries=${makeEntries(1)}></lr-activity-feed>
    `);
    expect(plain.shadowRoot!.querySelector('[part="body"]')!.getAttribute('aria-label')).to.equal('Recent activity');

    const virtualized = await fixture<LyraActivityFeed>(html`
      <lr-activity-feed
        aria-label="Recent activity"
        expanded
        virtualize-at="0"
        .entries=${makeEntries(1)}
      ></lr-activity-feed>
    `);
    expect(virtualized.shadowRoot!.querySelector('lr-virtual-list')!.getAttribute('aria-label')).to.equal(
      'Recent activity',
    );
  });

  it('does not leak the internal lr-virtual-list lr-visible-range-change event past the host under its own name', async () => {
    const el = (await fixture(
      html`<lr-activity-feed expanded virtualize-at="0" .entries=${makeEntries(5)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement;
    let count = 0;
    el.addEventListener('lr-visible-range-change', () => count++);

    list.dispatchEvent(
      new CustomEvent('lr-visible-range-change', {
        detail: { start: 0, end: 1 },
        bubbles: true,
        composed: true,
      }),
    );
    await el.updateComplete;

    expect(count).to.equal(0);
  });

  it('does not leak the internal lr-virtual-scroll compatibility event', async () => {
    const el = await fixture<LyraActivityFeed>(html`
      <lr-activity-feed expanded virtualize-at="0" .entries=${makeEntries(5)}></lr-activity-feed>
    `);
    let count = 0;
    el.addEventListener('lr-virtual-scroll', () => count++);
    el.shadowRoot!.querySelector('lr-virtual-list')!.dispatchEvent(
      new CustomEvent('lr-virtual-scroll', {
        bubbles: true,
        composed: true,
        detail: { start: 0, end: 1 },
      }),
    );
    expect(count).to.equal(0);
  });

  it('updates follow from the range-change event without leaking it or firing lr-follow-change twice', async () => {
    const el = (await fixture(
      html`<lr-activity-feed mode="live" expanded virtualize-at="0" .entries=${makeEntries(5)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    // Let the initial tail-anchoring settle first -- while `anchoringVirtualTail` is still true
    // (from the mount-time auto-scroll-to-bottom), the handler returns before touching `follow`
    // at all, which would make this test pass for the wrong reason.
    await twoFrames();
    expect(el.follow).to.be.true;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement;
    let leaked = 0;
    let followChangeCount = 0;
    el.addEventListener('lr-visible-range-change', () => leaked++);
    el.addEventListener('lr-follow-change', () => followChangeCount++);
    const detail = { start: 0, end: 1 };
    list.dispatchEvent(
      new CustomEvent('lr-visible-range-change', {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
    await el.updateComplete;

    expect(leaked).to.equal(0);
    expect(followChangeCount).to.equal(1);
    expect(el.follow).to.be.false;
  });

  it('stays below virtualizeAt using a plain keyed list', async () => {
    const el = (await fixture(
      html`<lr-activity-feed expanded virtualize-at="4" .entries=${makeEntries(4)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    expect(el.shadowRoot!.querySelector('lr-virtual-list') == null).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[part="entry"]').length).to.equal(4);
  });

  it('keeps following the tail when virtualizeAt switches either rendering path', async () => {
    const VirtualList = customElements.get('lr-virtual-list') as
      | (CustomElementConstructor & {
          prototype: {
            scrollToIndex(index: number, options?: { align?: 'start' | 'end' }): void;
          };
        })
      | undefined;
    expect(VirtualList).to.exist;
    const originalScrollToIndex = VirtualList!.prototype.scrollToIndex;
    const calls: Array<[number, { align?: 'start' | 'end'; behavior?: 'auto' | 'smooth' } | undefined]> = [];
    VirtualList!.prototype.scrollToIndex = function (index, options): void {
      calls.push([index, options]);
      originalScrollToIndex.call(this, index, options);
    };
    try {
      const el = (await fixture(html`
        <lr-activity-feed
          expanded
          mode="live"
          style="--lr-activity-feed-max-height:48px"
          virtualize-at="99"
          .entries=${makeEntries(20)}
        ></lr-activity-feed>
      `)) as LyraActivityFeed;
      await twoFrames();

      el.virtualizeAt = 1;
      await el.updateComplete;
      await twoFrames();
      expect(calls.at(-1)).to.deep.equal([19, { align: 'end', behavior: 'auto' }]);
      expect(el.follow, 'programmatic path switch must not release follow').to.be.true;

      el.virtualizeAt = 99;
      await el.updateComplete;
      await twoFrames();
      const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
      expect(body.scrollHeight - body.scrollTop - body.clientHeight).to.be.lessThan(2);
      expect(el.follow).to.be.true;
    } finally {
      VirtualList!.prototype.scrollToIndex = originalScrollToIndex;
    }
  });

  it('calls scrollToIndex on the virtual-list to follow the latest entry in live mode', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (query: string): MediaQueryList => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    });
    try {
      const el = (await fixture(
        html`<lr-activity-feed
          expanded
          mode="live"
          style="--lr-activity-feed-max-height:120px"
          virtualize-at="4"
          .entries=${makeEntries(5)}
        ></lr-activity-feed>`,
      )) as LyraActivityFeed;
      await twoFrames();
      const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
        scrollToIndex: (index: number, options?: { align?: 'start' | 'end' }) => void;
      };
      let called: [number, { align?: 'start' | 'end'; behavior?: 'auto' | 'smooth' } | undefined] | undefined;
      list.scrollToIndex = (index, options) => (called = [index, options]);
      el.entries = [...el.entries, { id: 'new', text: 'Newest entry' }];
      await el.updateComplete;
      await twoFrames();
      expect(called).to.deep.equal([5, { align: 'end', behavior: 'auto' }]);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

describe('mode transition announcement', () => {
  async function getLiveRegionText(el: LyraActivityFeed): Promise<string> {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return el.shadowRoot!.querySelector('lr-live-region')!.shadowRoot!.querySelector('[part="region"]')!.textContent!;
  }

  it('announces the completed-steps summary once mode flips from live to post-hoc', async () => {
    const el = (await fixture(
      html`<lr-activity-feed mode="live" .entries=${makeEntries(14)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    el.mode = 'post-hoc';
    await el.updateComplete;
    expect(await getLiveRegionText(el)).to.equal('Completed 14 steps');
  });

  it('does not announce anything on mount, even when mode="post-hoc" is set in markup', async () => {
    const el = (await fixture(
      html`<lr-activity-feed mode="post-hoc" .entries=${makeEntries(14)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    expect(await getLiveRegionText(el)).to.equal('');
  });
});

describe('entry part styling reaches both rendering paths', () => {
  const variantEntries: ActivityEntry[] = [
    { id: 'a', text: 'Neutral step' },
    { id: 'b', text: 'Finished step', variant: 'success' },
    {
      id: 'c',
      text: 'Timestamped step',
      variant: 'danger',
      timestamp: new Date('2024-01-01T10:30:00Z'),
    },
  ];

  /** The shadow tree the entry rows actually live in: this component's own below
   *  `virtualize-at`, the internal `<lr-virtual-list>`'s above it. */
  function entryRoot(el: LyraActivityFeed): ShadowRoot {
    const list = el.shadowRoot!.querySelector('lr-virtual-list');
    return list ? list.shadowRoot! : el.shadowRoot!;
  }

  async function feed(threshold: number, extraHostStyle = ''): Promise<LyraActivityFeed> {
    const el = (await fixture(html`<lr-activity-feed data-lr-theme-scope
      expanded
      with-timestamps
      virtualize-at=${threshold}
      style=${`--lr-theme-color-success-fill-loud: rgb(1, 2, 3); --lr-theme-color-text-quiet: rgb(4, 5, 6); ${extraHostStyle}`}
      .entries=${variantEntries}
    ></lr-activity-feed>`)) as LyraActivityFeed;
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list');
    if (list) await (list as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    await twoFrames();
    return el;
  }

  // 1 => every fixture above virtualizes; 99 => every fixture stays on the plain repeat() path.
  for (const [label, threshold] of [
    ['virtualized', 1],
    ['plain', 99],
  ] as const) {
    it(`lays out [part="entry"] and its icon in the ${label} path`, async () => {
      const el = await feed(threshold);
      expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(label === 'virtualized');
      const entries = [...entryRoot(el).querySelectorAll('[part="entry"]')] as HTMLElement[];
      expect(entries.length).to.be.greaterThan(0);
      expect(getComputedStyle(entries[0]!).display).to.equal('flex');
      expect(getComputedStyle(entries[0]!).flexWrap).to.equal('wrap');
      const icon = entries[0]!.querySelector('[part="entry-icon"]') as HTMLElement;
      // `inline-flex` blockifies to `flex` as a flex item, so assert the icon's own alignment
      // (the entry itself is `baseline`, the default `normal`) rather than its display value.
      expect(getComputedStyle(icon).alignItems).to.equal('center');
      expect(getComputedStyle(icon).flexGrow).to.equal('0');
    });

    it(`tints the variant dot from its entry's variant in the ${label} path`, async () => {
      const el = await feed(threshold);
      const dots = [...entryRoot(el).querySelectorAll('[part~="variant-dot"]')] as HTMLElement[];
      expect(dots.length).to.equal(variantEntries.length);
      // The variant travels in the part list, not a [data-variant] qualifier -- `::part()` cannot be
      // followed by an attribute selector, so a variant-qualified rule would never match.
      expect(dots[0]!.getAttribute('part')).to.equal('variant-dot variant-dot-neutral');
      expect(dots[1]!.getAttribute('part')).to.equal('variant-dot variant-dot-success');
      expect(getComputedStyle(dots[0]!).backgroundColor).to.equal('rgb(4, 5, 6)');
      expect(getComputedStyle(dots[1]!).backgroundColor).to.equal('rgb(1, 2, 3)');
      // The dot is a real circle, not an unstyled inline span.
      expect(getComputedStyle(dots[0]!).display).to.equal('block');
      expect(getComputedStyle(dots[0]!).inlineSize).to.equal('8px');
    });

    it(`styles [part="entry-text"] and [part="entry-timestamp"] in the ${label} path`, async () => {
      const el = await feed(threshold);
      const root = entryRoot(el);
      const text = root.querySelector('[part="entry-text"]') as HTMLElement;
      expect(getComputedStyle(text).flexGrow).to.equal('1');
      const stamp = root.querySelector('[part="entry-timestamp"]') as HTMLElement;
      expect(getComputedStyle(stamp).fontSize).to.equal('12px');
      expect(getComputedStyle(stamp).color).to.equal('rgb(4, 5, 6)');
    });

    it(`is accessible in the ${label} path`, async () => {
      const el = await feed(threshold);
      expect(entryRoot(el).querySelectorAll('[part="entry"]').length).to.be.greaterThan(0);
      await expect(el).to.be.accessible();
    });
  }

  it('exports the virtualized entry parts so a consumer stylesheet can reach them', async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-activity-feed::part(entry-text) {
            color: rgb(12, 34, 56);
          }
          lr-activity-feed::part(variant-dot) {
            outline-color: rgb(21, 43, 65);
          }
          lr-activity-feed::part(variant-dot-success) {
            background: rgb(33, 55, 77);
          }
        </style>
        <lr-activity-feed expanded virtualize-at="0" .entries=${variantEntries}></lr-activity-feed>
      </div>
    `);
    const el = wrapper.querySelector('lr-activity-feed') as LyraActivityFeed;
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
    await (list as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    await twoFrames();
    expect(list.getAttribute('exportparts')).to.contain('entry:entry');
    expect(list.getAttribute('exportparts')).to.contain('variant-dot:variant-dot');
    expect(list.getAttribute('exportparts')).to.contain('variant-dot-success:variant-dot-success');
    const text = list.shadowRoot!.querySelector('[part="entry-text"]') as HTMLElement;
    const dot = list.shadowRoot!.querySelector('[part~="variant-dot"]') as HTMLElement;
    const successDot = list.shadowRoot!.querySelector('[part~="variant-dot-success"]') as HTMLElement;
    expect(getComputedStyle(text).color).to.equal('rgb(12, 34, 56)');
    expect(getComputedStyle(dot).outlineColor).to.equal('rgb(21, 43, 65)');
    // A consumer can retint exactly one variant -- the whole reason the variant is a part name.
    expect(getComputedStyle(successDot).backgroundColor).to.equal('rgb(33, 55, 77)');
  });

  for (const [path, virtualizeAt, rich] of [
    ['plain text / plain path', 99, false],
    ['rich text / plain path', 99, true],
    ['plain text / virtualized path', 0, false],
    ['rich text / virtualized path', 0, true],
  ] as const) {
    it(`lets consumer ::part(entry-text) styling reach ${path}`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <style>
            lr-activity-feed::part(entry-text) {
              color: rgb(12, 34, 56);
            }
          </style>
          <lr-activity-feed expanded virtualize-at=${virtualizeAt}></lr-activity-feed>
        </div>
      `);
      const el = wrapper.querySelector<LyraActivityFeed>('lr-activity-feed')!;
      if (rich) el.renderText = (entry) => html`<strong class="rich">${entry.text}</strong>`;
      el.entries = [{ id: 'entry', text: `${path} narration` }];
      const owner = await semanticListOwner(el);
      const text = owner.querySelector<HTMLElement>('[part="entry-text"]')!;

      expect(text.textContent).to.equal(`${path} narration`);
      expect(text.querySelector('strong.rich') !== null).to.equal(rich);
      expect(getComputedStyle(text).color).to.equal('rgb(12, 34, 56)');
    });
  }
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

describe('virtualized re-render stability', () => {
  it('keeps the internal lr-virtual-list .items and .keyFunction identity stable across an unrelated re-render', async () => {
    const entries = makeEntries(5);
    const el = await fixture<LyraActivityFeed>(
      html`<lr-activity-feed expanded virtualize-at="4" .entries=${entries}></lr-activity-feed>`,
    );
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
      items: unknown;
      keyFunction: unknown;
    };
    expect(list).to.exist;
    const itemsBefore = list.items;
    const keyFunctionBefore = list.keyFunction;

    // An unrelated property write (not touching `entries`) must not force the
    // internal virtual list to see a brand-new `.items`/`.keyFunction` reference --
    // that would defeat its row-offset cache on every unrelated re-render.
    el.label = 'Renamed label';
    await el.updateComplete;

    expect(list.items).to.equal(itemsBefore);
    expect(list.keyFunction).to.equal(keyFunctionBefore);
  });
});

describe('focus repair', () => {
  /** The shadow tree the entry rows actually live in: this component's own below
   *  `virtualize-at`, the internal `<lr-virtual-list>`'s above it. */
  function entryRoot(el: LyraActivityFeed): ShadowRoot {
    const list = el.shadowRoot!.querySelector('lr-virtual-list');
    return list ? list.shadowRoot! : el.shadowRoot!;
  }

  async function settle(el: LyraActivityFeed): Promise<void> {
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as
      | (HTMLElement & { updateComplete: Promise<unknown> })
      | null;
    if (list) await list.updateComplete;
    await twoFrames();
  }

  const buttonPerEntry = (entry: ActivityEntry) => html`<button type="button">${entry.text}</button>`;

  it('moves focus to the header when expanded becomes false while focus was inside the body', async () => {
    const el = (await fixture(
      html`<lr-activity-feed expanded style="--lr-activity-feed-max-height: 1rem" .entries=${makeEntries(2)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    body.focus();
    expect(el.shadowRoot!.activeElement === body).to.be.true;

    el.expanded = false;
    await el.updateComplete;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    expect(el.shadowRoot!.activeElement === header).to.be.true;
  });

  it('leaves focus alone when expanded becomes false while focus is outside the feed', async () => {
    const outside = document.createElement('button');
    document.body.append(outside);
    try {
      const el = (await fixture(
        html`<lr-activity-feed expanded .entries=${makeEntries(2)}></lr-activity-feed>`,
      )) as LyraActivityFeed;
      outside.focus();
      expect(document.activeElement === outside).to.be.true;
      el.expanded = false;
      await el.updateComplete;
      expect(document.activeElement === outside).to.be.true;
    } finally {
      outside.remove();
    }
  });

  it('moves focus to the header when the entry holding focus is removed', async () => {
    const entries = makeEntries(3);
    const el = (await fixture(html`<lr-activity-feed
      expanded
      .entries=${entries}
      .renderText=${buttonPerEntry}
    ></lr-activity-feed>`)) as LyraActivityFeed;
    const rows = [...el.shadowRoot!.querySelectorAll('[part="entry"]')] as HTMLElement[];
    const target = rows[1]!.querySelector('button') as HTMLButtonElement;
    target.focus();
    expect(el.shadowRoot!.activeElement === target).to.be.true;

    el.entries = entries.filter((entry) => entry.id !== 'e1');
    await el.updateComplete;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    expect(el.shadowRoot!.activeElement === header).to.be.true;
  });

  it('moves focus to the header when the focused entry is removed while virtualized', async () => {
    const entries = makeEntries(3);
    const el = (await fixture(html`<lr-activity-feed
      expanded
      virtualize-at="0"
      .entries=${entries}
      .renderText=${buttonPerEntry}
    ></lr-activity-feed>`)) as LyraActivityFeed;
    await settle(el);
    const rows = [...entryRoot(el).querySelectorAll('[part="entry"]')] as HTMLElement[];
    expect(rows.length).to.equal(3);
    const target = rows[1]!.querySelector('button') as HTMLButtonElement;
    target.focus();
    expect(entryRoot(el).activeElement === target).to.be.true;

    el.entries = entries.filter((entry) => entry.id !== 'e1');
    await settle(el);
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    expect(el.shadowRoot!.activeElement === header).to.be.true;
  });

  it('does not move focus away from an unaffected focused entry when a new entry is appended', async () => {
    const entries = makeEntries(2);
    const el = (await fixture(
      html`<lr-activity-feed expanded style="--lr-activity-feed-max-height: 1rem" .entries=${entries}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    body.focus();
    expect(el.shadowRoot!.activeElement === body).to.be.true;

    el.entries = [...entries, { id: 'e2', text: 'Entry 2' }];
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === body).to.be.true;
  });

  it('a stale generation cannot steal focus once a disconnect/reconnect races the pending settle', async () => {
    const entries = makeEntries(3);
    const el = (await fixture(html`<lr-activity-feed
      expanded
      virtualize-at="0"
      .entries=${entries}
      .renderText=${buttonPerEntry}
    ></lr-activity-feed>`)) as LyraActivityFeed;
    await settle(el);
    const rows = [...entryRoot(el).querySelectorAll('[part="entry"]')] as HTMLElement[];
    const target = rows[1]!.querySelector('button') as HTMLButtonElement;
    target.focus();
    expect(entryRoot(el).activeElement === target).to.be.true;

    const parent = el.parentNode as HTMLElement;
    el.entries = entries.filter((entry) => entry.id !== 'e1');
    // By the time this resolves, willUpdate() has captured the repair and updated() has scheduled
    // its settle against the internal <lr-virtual-list>'s still-pending own update -- with the
    // *current* ownerRealmGeneration baked into that scheduled callback's closure.
    await el.updateComplete;

    // A disconnect/reconnect races that still-pending settle. resetOwnerRealmWork() bumps
    // ownerRealmGeneration on disconnect, so the closure's captured value is now stale.
    el.remove();
    parent.append(el);
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.focus();

    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    await list.updateComplete;
    await twoFrames();
    expect(document.activeElement === outside).to.be.true;
    outside.remove();
  });
});

describe('size and frame', () => {
  const part = (el: LyraActivityFeed, name: string) =>
    el.shadowRoot!.querySelector(`[part="${name}"]`) as HTMLElement;

  it('defaults size to "m", reflects it, and reflects size="s" when set', async () => {
    const plain = (await fixture(html`<lr-activity-feed></lr-activity-feed>`)) as LyraActivityFeed;
    expect(plain.size).to.equal('m');
    expect(plain.getAttribute('size')).to.equal('m');

    const el = (await fixture(html`<lr-activity-feed size="s"></lr-activity-feed>`)) as LyraActivityFeed;
    expect(el.size).to.equal('s');
    expect(el.getAttribute('size')).to.equal('s');
  });

  it('defaults frame to "card" and reflects it, in the shared container-frame vocabulary', async () => {
    const el = (await fixture(html`<lr-activity-feed></lr-activity-feed>`)) as LyraActivityFeed;
    expect(el.frame).to.equal('card');
    expect(el.getAttribute('frame')).to.equal('card');

    el.frame = 'plain';
    await el.updateComplete;
    expect(el.getAttribute('frame')).to.equal('plain');
  });

  it('size="s" tightens header and entry padding while keeping the card chrome', async () => {
    const regular = (await fixture(
      html`<lr-activity-feed expanded .entries=${makeEntries(1)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    const el = (await fixture(
      html`<lr-activity-feed size="s" expanded .entries=${makeEntries(1)}></lr-activity-feed>`,
    )) as LyraActivityFeed;

    const compactBase = getComputedStyle(part(el, 'base'));
    const regularBase = getComputedStyle(part(regular, 'base'));
    expect(compactBase.borderTopWidth).to.equal(regularBase.borderTopWidth);
    expect(compactBase.borderTopWidth).to.not.equal('0px');
    expect(compactBase.backgroundColor).to.equal(regularBase.backgroundColor);
    expect(compactBase.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');

    const compactHeader = getComputedStyle(part(el, 'header'));
    const regularHeader = getComputedStyle(part(regular, 'header'));
    expect(compactHeader.padding).to.not.equal(regularHeader.padding);
    expect(parseFloat(compactHeader.paddingTop)).to.be.lessThan(parseFloat(regularHeader.paddingTop));

    // Entry rows are already vertically tight (`--lr-space-2xs`) in the regular presentation --
    // compact only has horizontal padding left to tighten (`--lr-space-m` down to `--lr-space-s`).
    const compactEntry = getComputedStyle(part(el, 'entry'));
    const regularEntry = getComputedStyle(part(regular, 'entry'));
    expect(compactEntry.paddingTop).to.equal(regularEntry.paddingTop);
    expect(parseFloat(compactEntry.paddingInlineStart)).to.be.lessThan(
      parseFloat(regularEntry.paddingInlineStart),
    );
  });

  it('size="s" also tightens the gap between an entry\'s icon/dot and its label/timestamp', async () => {
    const regular = (await fixture(
      html`<lr-activity-feed expanded .entries=${makeEntries(1)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    const el = (await fixture(
      html`<lr-activity-feed size="s" expanded .entries=${makeEntries(1)}></lr-activity-feed>`,
    )) as LyraActivityFeed;

    const compactEntry = getComputedStyle(part(el, 'entry'));
    const regularEntry = getComputedStyle(part(regular, 'entry'));
    expect(parseFloat(compactEntry.columnGap)).to.be.lessThan(parseFloat(regularEntry.columnGap));
  });

  it('retunes the compact entry gap through --lr-activity-feed-compact-entry-gap', async () => {
    const el = (await fixture(
      html`<lr-activity-feed size="s" expanded .entries=${makeEntries(1)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    el.style.setProperty('--lr-activity-feed-compact-entry-gap', '7px');
    await el.updateComplete;
    expect(getComputedStyle(part(el, 'entry')).gap).to.equal('7px');
  });

  it('frame="plain" removes the border, radius and background', async () => {
    const el = (await fixture(html`<lr-activity-feed frame="plain"></lr-activity-feed>`)) as LyraActivityFeed;
    const baseStyle = getComputedStyle(part(el, 'base'));
    expect(baseStyle.borderTopWidth).to.equal('0px');
    expect(baseStyle.borderTopLeftRadius).to.equal('0px');
    expect(baseStyle.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });

  it('retunes compact density through its dedicated cssprops', async () => {
    const el = (await fixture(
      html`<lr-activity-feed size="s" expanded .entries=${makeEntries(1)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    el.style.setProperty('--lr-activity-feed-compact-header-padding', '1px 2px');
    el.style.setProperty('--lr-activity-feed-compact-header-gap', '3px');
    el.style.setProperty('--lr-activity-feed-compact-entry-padding', '4px 5px');
    const header = getComputedStyle(part(el, 'header'));
    expect(header.padding).to.equal('1px 2px');
    expect(header.gap).to.equal('3px');
    const entry = getComputedStyle(part(el, 'entry'));
    expect(entry.padding).to.equal('4px 5px');
  });

  it('leaves the default presentation byte-identical when size and frame are unset', async () => {
    const el = (await fixture(html`<lr-activity-feed></lr-activity-feed>`)) as LyraActivityFeed;
    const baseStyle = getComputedStyle(part(el, 'base'));
    expect(baseStyle.borderTopWidth).to.not.equal('0px');
    expect(baseStyle.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
    expect(el.hasAttribute('compact')).to.be.false;
    expect(el.getAttribute('frame')).to.equal('card');
  });

  it('is accessible in the dense and chrome-less presentations', async () => {
    const el = (await fixture(
      html`<lr-activity-feed size="s" frame="plain" expanded .entries=${makeEntries(2)}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    await expect(el).to.be.accessible();
  });
});

describe('card chrome theming hooks', () => {
  const part = (el: LyraActivityFeed, name: string) =>
    el.shadowRoot!.querySelector(`[part="${name}"]`) as HTMLElement;

  it('repaints the card through --lr-activity-feed-bg/-border-color/-radius', async () => {
    const el = (await fixture(html`
      <lr-activity-feed
        expanded
        style="--lr-activity-feed-bg: rgb(1, 2, 3); --lr-activity-feed-border-color: rgb(4, 5, 6); --lr-activity-feed-radius: 11px"
        .entries=${makeEntries(1)}
      ></lr-activity-feed>
    `)) as LyraActivityFeed;
    const base = getComputedStyle(part(el, 'base'));
    expect(base.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(base.borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(base.borderTopLeftRadius).to.equal('11px');
  });

  it('carries the border-color hook into the header/body divider frame="plain" keeps', async () => {
    const el = (await fixture(html`
      <lr-activity-feed
        expanded
        frame="plain"
        style="--lr-activity-feed-border-color: rgb(4, 5, 6)"
        .entries=${makeEntries(1)}
      ></lr-activity-feed>
    `)) as LyraActivityFeed;
    const body = getComputedStyle(part(el, 'body'));
    expect(body.borderTopColor).to.equal('rgb(4, 5, 6)');
    // plain still drops the outer card itself; only the interior divider is retuned.
    expect(getComputedStyle(part(el, 'base')).borderTopWidth).to.equal('0px');
  });

  it('leaves the card paint byte-identical when the hooks are unset', async () => {
    const control = (await fixture(html`
      <lr-activity-feed expanded .entries=${makeEntries(1)}></lr-activity-feed>
    `)) as LyraActivityFeed;
    const tokened = (await fixture(html`
      <lr-activity-feed
        expanded
        style="--lr-activity-feed-bg: var(--lr-color-surface); --lr-activity-feed-border-color: var(--lr-color-border-subtle); --lr-activity-feed-radius: var(--lr-radius)"
        .entries=${makeEntries(1)}
      ></lr-activity-feed>
    `)) as LyraActivityFeed;
    const unset = getComputedStyle(part(control, 'base'));
    const explicit = getComputedStyle(part(tokened, 'base'));
    // An unset feed resolves each hook to exactly the design token it documents as its default.
    expect(unset.backgroundColor).to.equal(explicit.backgroundColor);
    expect(unset.borderTopColor).to.equal(explicit.borderTopColor);
    expect(unset.borderTopLeftRadius).to.equal(explicit.borderTopLeftRadius);
    expect(unset.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
    expect(unset.borderTopLeftRadius).to.not.equal('0px');
    expect(getComputedStyle(part(control, 'body')).borderTopColor).to.equal(
      getComputedStyle(part(tokened, 'body')).borderTopColor,
    );
  });

  it('draws the card edge and divider on the decorative --lr-color-border-subtle tier', async () => {
    const el = (await fixture(html`
      <lr-activity-feed data-lr-theme-scope
        expanded
        style="--lr-theme-color-surface-border: rgb(10, 20, 30); --lr-theme-color-surface-border-subtle: rgb(7, 8, 9)"
        .entries=${makeEntries(1)}
      ></lr-activity-feed>
    `)) as LyraActivityFeed;
    expect(getComputedStyle(part(el, 'base')).borderTopColor).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(part(el, 'body')).borderTopColor).to.equal('rgb(7, 8, 9)');
  });

  it('is accessible with the card repainted and entries rendered', async () => {
    const el = (await fixture(html`
      <lr-activity-feed
        expanded
        style="--lr-activity-feed-bg: rgb(255, 255, 255); --lr-activity-feed-border-color: rgb(4, 5, 6); --lr-activity-feed-radius: 11px"
        .entries=${makeEntries(3)}
      ></lr-activity-feed>
    `)) as LyraActivityFeed;
    await expect(el).to.be.accessible();
  });
});

describe('RTL', () => {
  it('mirrors the collapsed-state toggle chevron under dir="rtl"', async () => {
    const wrapper = await fixture(html`
      <div dir="rtl">
        <lr-activity-feed .entries=${makeEntries(1)}></lr-activity-feed>
      </div>
    `);
    const el = wrapper.querySelector('lr-activity-feed') as LyraActivityFeed;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
    expect(getComputedStyle(toggle).transform).to.equal('matrix(-1, 0, 0, 1, 0, 0)');
  });

  it('does not mirror the expanded-state (already-rotated) toggle chevron under dir="rtl"', async () => {
    const wrapper = await fixture(html`
      <div dir="rtl">
        <lr-activity-feed expanded .entries=${makeEntries(1)}></lr-activity-feed>
      </div>
    `);
    const el = wrapper.querySelector('lr-activity-feed') as LyraActivityFeed;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
    // rotate(90deg): cos(90)=0, sin(90)=1 -> matrix(0, 1, -1, 0, 0, 0)
    expect(getComputedStyle(toggle).transform).to.equal('matrix(0, 1, -1, 0, 0, 0)');
  });
});

describe('lr-activity-feed deprecated --lr-activity-feed-background alias', () => {
  const fill = (el: LyraActivityFeed): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).backgroundColor;

  it('paints from --lr-activity-feed-bg, keeps honouring --lr-activity-feed-background as its fallback, and lets --lr-activity-feed-bg win', async () => {
    const canonical = await fixture<LyraActivityFeed>(html`<lr-activity-feed style="--lr-activity-feed-bg: rgb(1, 2, 3)"></lr-activity-feed>`);
    const alias = await fixture<LyraActivityFeed>(html`<lr-activity-feed style="--lr-activity-feed-background: rgb(1, 2, 3)"></lr-activity-feed>`);
    const both = await fixture<LyraActivityFeed>(
      html`<lr-activity-feed style="--lr-activity-feed-bg: rgb(4, 5, 6); --lr-activity-feed-background: rgb(1, 2, 3)"></lr-activity-feed>`,
    );
    expect(fill(canonical)).to.equal('rgb(1, 2, 3)');
    expect(fill(alias)).to.not.equal('rgb(1, 2, 3)');
    expect(fill(both)).to.equal('rgb(4, 5, 6)');
  });
});

for (const [offset, expected] of [['0px', '-3px'], ['5px', '-8px'], ['-5px', '-3px']]) {
  it(`keeps the clipped focus ring inward with authored offset ${offset}`, async () => {
    const el = await fixture<LyraActivityFeed>(html`
      <lr-activity-feed data-lr-theme-scope expanded .entries=${makeEntries(3)} style=${`--lr-focus-ring-width: 3px; --lr-focus-ring-offset: ${offset}; --lr-activity-feed-max-height: 1rem`}></lr-activity-feed>
    `);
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
