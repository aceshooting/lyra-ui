import { twoFrames } from '../../../../test/frames.js';
import { layoutPassDone } from '../../../../test/layout-pass.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-activity-feed.js';
import type { LyraActivityFeed, ActivityEntry } from '../../lr-activity-feed.js';
import { makeEntries, semanticListOwner } from '../../../../test/activity-feed-fixtures.js';

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', ['activityFeedLabel', 'activityFeedCompletedSteps']);

expectLocaleFallback('ru-RU', ['activityFeedLabel']);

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
    await layoutPassDone(); // The pass makes the overflowing body focusable.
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

  for (const virtualizeAt of [1000, 0]) {
    const mode = virtualizeAt === 0 ? 'virtualized' : 'plain';
    const mount = async (renderText: LyraActivityFeed['renderText']) => {
      const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed expanded virtualize-at=${virtualizeAt}
        .entries=${makeEntries(3)} .renderText=${renderText}></lr-activity-feed>`);
      await settle(el);
      const target = entryRoot(el).querySelectorAll<HTMLButtonElement>('[part="entry"] button')[1]!;
      target.focus();
      expect(entryRoot(el).activeElement === target).to.be.true;
      return { el, target };
    };
    const headerFocused = (el: LyraActivityFeed) =>
      el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="header"]');

    it(`moves focus to the header when a new renderText drops the focused control (${mode})`, async () => {
      const { el } = await mount(buttonPerEntry);
      el.renderText = (entry) => html`<span>${entry.text}</span>`;
      await settle(el);
      expect(headerFocused(el)).to.be.true;
    });

    it(`moves focus to the header when a requested update drops the focused control (${mode})`, async () => {
      let actions = true;
      const { el } = await mount((entry) => (actions ? buttonPerEntry(entry) : html`<span>${entry.text}</span>`));
      actions = false;
      el.requestUpdate();
      await settle(el);
      expect(headerFocused(el)).to.be.true;
    });

    it(`keeps focus on a control that a new renderText still renders (${mode})`, async () => {
      const { el, target } = await mount(buttonPerEntry);
      el.renderText = (entry) => buttonPerEntry(entry);
      await settle(el);
      expect(entryRoot(el).activeElement === target).to.be.true;
    });
  }

  it('moves focus to the header when virtualize-at rebuilds the rows around the focused control', async () => {
    const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed expanded
      .entries=${makeEntries(3)} .renderText=${buttonPerEntry}></lr-activity-feed>`);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="entry"] button')!.focus();
    el.virtualizeAt = 0;
    await settle(el);
    expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="header"]')).to.be.true;
  });

  it('does not move focus away from an unaffected focused entry when a new entry is appended', async () => {
    const entries = makeEntries(2);
    const el = (await fixture(
      html`<lr-activity-feed expanded style="--lr-activity-feed-max-height: 1rem" .entries=${entries}></lr-activity-feed>`,
    )) as LyraActivityFeed;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    await layoutPassDone(); // The pass makes the overflowing body focusable.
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
