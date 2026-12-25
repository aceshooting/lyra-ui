import { twoFrames } from '../../../../test/frames.js';
import { holdLayoutPass, layoutPassDone } from '../../../../test/layout-pass.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-activity-feed.js';
import type { LyraActivityFeed } from '../../lr-activity-feed.js';
import { makeEntries, semanticListOwner } from '../../../../test/activity-feed-fixtures.js';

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

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', ['activityFeedLabel', 'activityFeedCompletedSteps']);

expectLocaleFallback('ru-RU', ['activityFeedLabel']);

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
    // Scroll regions share one measuring frame per document; only the component's own frames count here.
    await layoutPassDone();
    const releasePasses = [document, frameDocument].map(holdLayoutPass);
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
      for (const release of releasePasses) release();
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
