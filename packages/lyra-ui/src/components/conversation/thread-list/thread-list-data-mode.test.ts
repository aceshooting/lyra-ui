import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-thread-list.js';
import '../../lr-chip.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-dropdown.js';
import type { LyraThreadList } from '../../lr-thread-list.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraDropdown } from '../../overlays/overlay/dropdown.class.js';
import { renderedItems, renderedThreadIds, dataRows, dataRow, deepElementFromPoint, now, threads, viewportEl } from '../../../../test/thread-list-fixtures.js';

function renderedGroupLabels(el: LyraThreadList): string[] {
  return renderedItems(el).flatMap((item) =>
    item.kind === "group" ? [item.label] : []
  );
}

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('tr-u-nu-arab', [
  'threadListLabel',
  'searchThreads',
  'rename',
  'clear',
]);

describe("data mode", () => {
  it("renders one lr-conversation-item per non-archived thread by default, grouped by date", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(renderedThreadIds(el).length).to.equal(3); // archived excluded by default
    expect(renderedGroupLabels(el)).to.deep.equal([
      "Pinned",
      "Today",
      "Yesterday",
    ]);
  });

  it("falls back safely for an invalid timestamp and formats an older month without a callback", async () => {
    const older = new Date(now.getFullYear(), now.getMonth() - 3, 12);
    const el = (await fixture(html`
      <lr-thread-list
        .threads=${[
          { id: "invalid-date", title: "Invalid date", timestamp: new Date(Number.NaN) },
          { id: "older", title: "Older thread", timestamp: older },
        ]}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;

    const effectiveLocale = (el as unknown as { effectiveLocale: string }).effectiveLocale;
    const expectedMonth = new Intl.DateTimeFormat(effectiveLocale, {
      month: "long",
      year: "numeric",
    }).format(new Date(older.getFullYear(), older.getMonth(), 1));
    expect(renderedGroupLabels(el)).to.deep.equal([
      "Previous 30 days",
      expectedMonth,
    ]);
    expect(renderedThreadIds(el)).to.deep.equal(["invalid-date", "older"]);
  });

  it("treats a timestamp that is neither text, a number, nor an object as absent", async () => {
    const el = (await fixture(html`
      <lr-thread-list
        .threads=${[
          { id: "boolean-date", title: "Boolean date", timestamp: true },
          { id: "symbol-date", title: "Symbol date", timestamp: Symbol("when") },
          { id: "null-date", title: "Null date", timestamp: null },
        ] as unknown as LyraThreadList['threads']}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;

    expect(renderedGroupLabels(el)).to.deep.equal(["Previous 30 days"]);
    expect(renderedThreadIds(el)).to.deep.equal(["boolean-date", "symbol-date", "null-date"]);
  });

  it("falls back safely when a timestamp-like object's getTime throws", async () => {
    const el = (await fixture(html`
      <lr-thread-list
        .threads=${[
          {
            id: "throwing-date",
            title: "Throwing date",
            timestamp: {
              getTime: () => {
                throw new Error("unreadable date");
              },
            } as unknown as Date,
          },
        ]}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;

    expect(renderedGroupLabels(el)).to.deep.equal(["Previous 30 days"]);
    expect(renderedThreadIds(el)).to.deep.equal(["throwing-date"]);
  });

  it("contains long data rows inside an exact 320px RTL flex allocation", async () => {
    const long = "ConversationIdentifierWithoutNaturalBreaks".repeat(12);
    const container = (await fixture(html`
      <div dir="rtl" style="display:flex;inline-size:320px;block-size:260px">
        <lr-thread-list
          searchable
          with-archived
          active-conversation-id="rtl-active"
          .threads=${[
            {
              id: "rtl-active",
              title: long,
              excerpt: long,
              pinned: true,
              timestamp: now,
            },
            {
              id: "rtl-archived",
              title: long,
              excerpt: long,
              archived: true,
              timestamp: now,
            },
          ]}
          .rowActions=${["pin", "archive", "delete"]}
        ></lr-thread-list>
      </div>
    `)) as HTMLDivElement;
    const el = container.querySelector("lr-thread-list") as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();
    await waitUntil(
      () => dataRows(el).length > 0,
      "the constrained RTL virtual rows were not mounted",
      {
        timeout: 3000,
      }
    );

    expect(Math.round(container.getBoundingClientRect().width)).to.equal(320);
    expect(container.scrollWidth).to.be.at.most(container.clientWidth + 1);
    for (const row of dataRows(el)) {
      const wrapper = row.parentElement as HTMLElement;
      expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth + 1);
    }
  });

  it("includes archived threads in a trailing Archived group when withArchived is set", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        with-archived
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    expect(renderedGroupLabels(el)).to.deep.equal([
      "Pinned",
      "Today",
      "Yesterday",
      "Archived",
    ]);
  });

  it("uses the same controlled collapse model for built-in date groups", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    el.collapsedGroupIds = ["today"];
    await el.updateComplete;
    await nextFrame();

    expect(renderedGroupLabels(el)).to.include("Today");
    expect(renderedThreadIds(el)).to.not.include("t1");
    const todayToggle = [
      ...el
        .shadowRoot!.querySelector("lr-virtual-list")!
        .shadowRoot!.querySelectorAll<HTMLElement>('[part~="group-toggle"]'),
    ].find((button) => button.textContent?.includes("Today"))!;
    expect(todayToggle.getAttribute("aria-expanded")).to.equal("false");
  });

  it("renders the group-toggle hover treatment matching its focus-visible affordance", async () => {
    const el = await fixture<LyraThreadList>(html`
      <lr-thread-list style="block-size:400px" .threads=${threads}></lr-thread-list>
    `);
    await el.updateComplete;
    await nextFrame();
    const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
    list.setAttribute('data-lr-theme-scope', '');
    list.style.setProperty('--lr-color-surface-raised', 'rgb(1, 2, 3)');
    await waitUntil(() => list.shadowRoot!.querySelector('[part~="group-toggle"]') != null);
    const toggle = list.shadowRoot!.querySelector<HTMLElement>('[part~="group-toggle"]')!;
    toggle.scrollIntoView({ block: "center" });
    const rect = toggle.getBoundingClientRect();
    try {
      await sendMouse({
        type: "move",
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor === "rgb(1, 2, 3)",
        "the group-toggle hover background never appeared",
      );
    } finally {
      await resetMouse();
    }
  });

  it('grouping="none" renders every visible thread in host order with no group headers', async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        grouping="none"
        with-archived
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    expect(renderedGroupLabels(el)).to.deep.equal([]);
    expect(renderedThreadIds(el)).to.deep.equal(["p1", "t1", "y1", "a1"]);
  });

  it('requires non-empty, nonblank unique identities and keeps the first duplicate thread', async () => {
    const el = (await fixture(html`
      <lr-thread-list
        grouping="none"
        .threads=${[
          null,
          7,
          { id: 'same', title: 'First' },
          { id: 'same', title: 'Second' },
          { id: '', title: 'Missing identity' },
          { id: '   ', title: 'Blank identity' },
        ] as unknown as Array<{ id: string; title: string }>}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    expect(renderedThreadIds(el)).to.deep.equal(['same']);
    expect(dataRow(el, 'same').label).to.equal('First');
  });

  it('omits custom groups with malformed or blank identities before rendering and events', async () => {
    const groupedThreads = [
      { id: 'missing', title: 'Missing group', group: '' },
      { id: 'blank', title: 'Blank group', group: '   ' },
      { id: 'valid', title: 'Valid group', group: 'project' },
    ];
    const el = (await fixture(html`<lr-thread-list style="block-size:400px"></lr-thread-list>`)) as LyraThreadList;
    el.threads = groupedThreads;
    el.grouping = 'custom';
    el.groupBy = (thread) => groupedThreads.find((candidate) => candidate.id === thread.id)!.group;
    await el.updateComplete;
    await nextFrame();

    expect(renderedGroupLabels(el)).to.deep.equal(['project']);
    expect(renderedThreadIds(el)).to.deep.equal(['valid']);
    const toggle = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!.querySelector<HTMLButtonElement>(
      'button[part~="group-toggle"]',
    )!;
    const pending = oneEvent(el, 'lr-group-toggle');
    toggle.click();
    expect((await pending).detail).to.deep.equal({ groupId: 'project', expanded: false });
  });

  it('falls back to first-seen custom group order when a groupOrder comparator throws', async () => {
    const projectThreads = [
      { id: 'a1', title: 'Alpha one', project: 'alpha' },
      { id: 'b1', title: 'Beta one', project: 'beta' },
    ];
    const el = (await fixture(html`<lr-thread-list style="block-size:400px"></lr-thread-list>`)) as LyraThreadList;
    el.threads = projectThreads;
    el.grouping = 'custom';
    el.groupBy = (thread) => (thread as (typeof projectThreads)[number]).project;
    el.groupOrder = () => {
      throw new Error('boom');
    };
    await el.updateComplete;
    await nextFrame();

    expect(renderedGroupLabels(el)).to.deep.equal(['alpha', 'beta']);
    expect(renderedThreadIds(el)).to.deep.equal(['a1', 'b1']);
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal(['a1', 'b1']);
  });

  it("uses one string group-label contract and renders rich adornments outside the toggle", async () => {
    const projectThreads = [
      { id: "a1", title: "Alpha one", project: "alpha" },
      { id: "b1", title: "Beta one", project: "beta" },
      { id: "a2", title: "Alpha two", project: "alpha" },
    ];
    const el = (await fixture(
      html`<lr-thread-list style="block-size:400px"></lr-thread-list>`
    )) as LyraThreadList;
    el.threads = projectThreads;
    el.grouping = "custom";
    el.groupBy = (thread) =>
      (thread as (typeof projectThreads)[number]).project;
    el.groupOrder = ["beta", "alpha"];
    el.getGroupLabel = ({ id, threads: groupedThreads }) =>
      `${id}:${groupedThreads.length}`;
    el.renderGroupAdornment = ({ id }) => html`<a href="#${id}">Open ${id}</a>`;
    await el.updateComplete;
    await nextFrame();

    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const groupLabels = [
      ...list.shadowRoot!.querySelectorAll('span[part~="group-label"]'),
    ].map((group) => group.textContent?.trim());
    expect(groupLabels).to.deep.equal(["beta:1", "alpha:2"]);
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal([
      "b1",
      "a1",
      "a2",
    ]);
    const toggles = [
      ...list.shadowRoot!.querySelectorAll<HTMLButtonElement>(
        'button[part~="group-toggle"]'
      ),
    ];
    // Named by the visible group label alone; aria-expanded carries the state.
    expect(
      toggles.map((toggle) => toggle.getAttribute("aria-label"))
    ).to.deep.equal([null, null]);
    expect(
      toggles.map((toggle) =>
        toggle.querySelector('[part~="group-label"]')?.textContent?.trim()
      )
    ).to.deep.equal(["beta:1", "alpha:2"]);
    const adornments = [
      ...list.shadowRoot!.querySelectorAll<HTMLElement>(
        '[part~="group-adornment"]'
      ),
    ];
    expect(
      adornments.map((adornment) => adornment.textContent?.trim())
    ).to.deep.equal(["Open beta", "Open alpha"]);
    expect(toggles.every((toggle) => toggle.querySelector("a") === null)).to.be
      .true;
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });

  it("self-manages group collapse via the lr-group-toggle-request/lr-group-toggle pair by default, removing collapsed rows from virtual-list measurement", async () => {
    const projectThreads = [
      { id: "a1", title: "Alpha one", project: "alpha" },
      { id: "b1", title: "Beta one", project: "beta" },
    ];
    const el = (await fixture(
      html`<lr-thread-list style="block-size:400px"></lr-thread-list>`
    )) as LyraThreadList;
    el.threads = projectThreads;
    el.grouping = "custom";
    el.groupBy = (thread) =>
      (thread as (typeof projectThreads)[number]).project;
    el.collapsedGroupIds = ["alpha"];
    await el.updateComplete;
    await nextFrame();

    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const alphaToggle = () =>
      [
        ...list.shadowRoot!.querySelectorAll<HTMLButtonElement>(
          '[part~="group-toggle"]'
        ),
      ].find((button) => button.textContent?.includes("alpha"))!;
    expect(alphaToggle().getAttribute("aria-expanded")).to.equal("false");
    expect(alphaToggle().hasAttribute("aria-label")).to.equal(false);
    expect(alphaToggle().tabIndex).to.equal(0);
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal(["b1"]);
    const measuredItems = (list as unknown as { items: unknown[] }).items;
    expect(measuredItems.length).to.equal(3); // two group headers plus the one expanded row

    const requestPromise = oneEvent(el, "lr-group-toggle-request");
    const togglePromise = oneEvent(el, "lr-group-toggle");
    alphaToggle().click();
    expect((await requestPromise).detail).to.deep.equal({
      groupId: "alpha",
      expanded: true,
    });
    expect((await togglePromise).detail).to.deep.equal({
      groupId: "alpha",
      expanded: true,
    });
    // Self-managed: nothing prevented the request, so this component wrote collapsedGroupIds
    // itself -- no host listener required, unlike this property's fully-controlled-only past.
    expect(el.collapsedGroupIds).to.deep.equal([]);
    await el.updateComplete;
    await nextFrame();
    expect(alphaToggle().getAttribute("aria-expanded")).to.equal("true");
    expect(alphaToggle().hasAttribute("aria-label")).to.equal(false);
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal([
      "a1",
      "b1",
    ]);

    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
      'The conversation title labels the action; preview text and timestamp describe the conversation.',
    ));
  });

  it("lets a consumer veto the built-in write via a cancelable lr-group-toggle-request and stay fully controlled", async () => {
    const projectThreads = [
      { id: "a1", title: "Alpha one", project: "alpha" },
      { id: "b1", title: "Beta one", project: "beta" },
    ];
    const el = (await fixture(
      html`<lr-thread-list style="block-size:400px"></lr-thread-list>`
    )) as LyraThreadList;
    el.threads = projectThreads;
    el.grouping = "custom";
    el.groupBy = (thread) =>
      (thread as (typeof projectThreads)[number]).project;
    el.collapsedGroupIds = ["alpha"];
    el.addEventListener("lr-group-toggle-request", (event) => {
      event.preventDefault();
    });
    const commitEvents: CustomEvent[] = [];
    el.addEventListener("lr-group-toggle", (event) =>
      commitEvents.push(event as CustomEvent)
    );
    await el.updateComplete;
    await nextFrame();

    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const alphaToggle = () =>
      [
        ...list.shadowRoot!.querySelectorAll<HTMLButtonElement>(
          '[part~="group-toggle"]'
        ),
      ].find((button) => button.textContent?.includes("alpha"))!;

    const requestPromise = oneEvent(el, "lr-group-toggle-request");
    alphaToggle().click();
    expect((await requestPromise).detail).to.deep.equal({
      groupId: "alpha",
      expanded: true,
    });
    await el.updateComplete;
    expect(
      commitEvents,
      "a vetoed request must not also emit the committed lr-group-toggle"
    ).to.have.length(0);
    expect(el.collapsedGroupIds).to.deep.equal(["alpha"]);
    expect(alphaToggle().getAttribute("aria-expanded")).to.equal("false");
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal([
      "b1",
    ]);

    // The host remains free to update collapsedGroupIds itself -- exactly how this property
    // worked before self-management existed.
    el.collapsedGroupIds = [];
    await el.updateComplete;
    await nextFrame();
    expect(dataRows(el).map((row) => row.conversationId)).to.deep.equal([
      "a1",
      "b1",
    ]);
  });

  it("marks the row matching activeConversationId as active", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        active-conversation-id="t1"
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const activeRow = dataRow(el, "t1");
    expect(activeRow.active).to.be.true;
    expect(
      activeRow.shadowRoot!.querySelectorAll('[part="active-indicator"]').length
    ).to.equal(1);
  });

  it("keeps an off-window thread active when its id collides with a group key", async () => {
    const collidingThreads = Array.from({ length: 30 }, (_, index) => ({
      id: index === 29 ? "group:today" : `ordinary-${index}`,
      title: `Thread ${index}`,
      group: "today",
    }));
    const el = (await fixture(html`
      <lr-thread-list
        style="block-size:200px"
        grouping="custom"
        .threads=${collidingThreads}
        .groupBy=${(thread: { group: string }) => thread.group}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    await nextFrame();

    el.activeConversationId = "group:today";
    await el.updateComplete;
    await nextFrame();
    await nextFrame();

    const list = el.shadowRoot!.querySelector(
      "lr-virtual-list"
    ) as LyraVirtualList;
    expect(list.activeItemId).to.equal('thread:group:today');
    const targetIndex = (
      list.items as Array<{ kind: string; thread?: { id: string } }>
    ).findIndex(
      (item) => item.kind === "thread" && item.thread?.id === "group:today"
    );
    expect(targetIndex).to.be.greaterThan(0);
    expect(list.keyFunction?.(list.items[targetIndex], targetIndex)).to.equal(
      "thread:group:today"
    );
    await waitUntil(
      () => dataRows(el).some((row) => row.conversationId === "group:today"),
      "the namespaced active thread was not mounted",
      { timeout: 3000 }
    );
    const target = dataRows(el).find(
      (row) => row.conversationId === "group:today"
    );
    expect(
      target !== undefined,
      "the active thread is mounted instead of the colliding header"
    ).to.equal(true);
    expect(target?.active).to.equal(true);
    expect(
      viewportEl(el).scrollTop,
      "the off-window thread was scrolled into view"
    ).to.be.greaterThan(0);
  });

  it("re-emits correlated lr-select/lr-thread-rename events without leaking child events", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const row = dataRow(el, "t1");

    const selectEvents: CustomEvent[] = [];
    el.addEventListener("lr-select", (e) =>
      selectEvents.push(e as CustomEvent)
    );
    row.dispatchEvent(
      new CustomEvent("lr-select", { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(
      selectEvents.length,
      "exactly one lr-select must reach the list, not the re-emit plus a leaked original"
    ).to.equal(1);
    expect(selectEvents[0]!.detail).to.deep.equal({ conversationId: "t1" });

    const rawRenames: CustomEvent[] = [];
    el.addEventListener("lr-rename", (event) =>
      rawRenames.push(event as CustomEvent)
    );
    const renamePromise = oneEvent(el, "lr-thread-rename");
    row.dispatchEvent(
      new CustomEvent("lr-rename", {
        detail: { conversationId: "t1", label: "New label" },
        bubbles: true,
        composed: true,
      })
    );
    expect((await renamePromise).detail).to.deep.equal({
      conversationId: "t1",
      label: "New label",
    });
    expect(rawRenames).to.have.length(0);
  });

  describe("empty slot", () => {
    it("never renders slotted empty content while threads are populated (zero footprint, not merely styled away)", async () => {
      const el = (await fixture(
        html`<lr-thread-list style="block-size:400px" .threads=${threads}>
          <div slot="empty" id="custom-empty">No conversations.</div>
        </lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const custom = el.querySelector("#custom-empty")!;
      const box = custom.getBoundingClientRect();
      expect(box.width).to.equal(0);
      expect(box.height).to.equal(0);
      expect(dataRows(el).length).to.be.greaterThan(0);
    });

    it("renders slotted empty content (not the built-in state) once threads is empty", async () => {
      const el = (await fixture(
        html`<lr-thread-list>
          <div slot="empty" id="custom-empty">No conversations.</div>
        </lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const custom = el.querySelector("#custom-empty")!;
      expect(custom.getBoundingClientRect().height).to.be.greaterThan(0);
      expect(el.shadowRoot!.querySelector('[part="empty"]') == null).to.be.true;
    });

    it("still renders the built-in empty state when nothing is slotted", async () => {
      const el = (await fixture(
        html`<lr-thread-list></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
    });

    it("keeps hasEmptySlot accurate for content slotted after connect even while threads stay populated", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const custom = document.createElement("div");
      custom.setAttribute("slot", "empty");
      custom.id = "late-empty";
      custom.textContent = "No conversations.";
      el.append(custom);
      await el.updateComplete;
      // Still populated -- must stay invisible, but the slot must have registered the addition.
      expect(custom.getBoundingClientRect().height).to.equal(0);
      el.threads = [];
      await el.updateComplete;
      // Now empty -- the late-added slotted content must be picked up, not the built-in state.
      expect(custom.getBoundingClientRect().height).to.be.greaterThan(0);
      expect(el.shadowRoot!.querySelector('[part="empty"]') == null).to.be.true;
    });
  });

  it("forwards without-rename onto every data-mode row, live", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    let row = dataRow(el, "t1");
    expect(row.withoutRename).to.be.false;

    el.withoutRename = true;
    await el.updateComplete;
    await nextFrame();
    row = dataRow(el, "t1");
    expect(row.withoutRename).to.be.true;
  });

  it("renders row actions with controlled pin/archive/delete events carrying the requested state", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        .rowActions=${["pin", "archive", "delete"]}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const row = dataRow(el, "t1");
    const actionsSlot = row.querySelector('[slot="actions"]')!;
    const buttons = [...actionsSlot.querySelectorAll("button")];
    expect(buttons.length).to.equal(3);

    const pinPromise = oneEvent(el, "lr-thread-pin");
      buttons[0]!.click();
    expect((await pinPromise).detail).to.deep.equal({
      conversationId: "t1",
      pinned: true,
    });

    const archivePromise = oneEvent(el, "lr-thread-archive");
      buttons[1]!.click();
    expect((await archivePromise).detail).to.deep.equal({
      conversationId: "t1",
      archived: true,
    });

    const deletePromise = oneEvent(el, "lr-thread-delete");
      buttons[2]!.click();
    expect((await deletePromise).detail).to.deep.equal({
      conversationId: "t1",
    });
  });

  it("gives every row-action button the shared minimum hit area", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        .rowActions=${["pin", "archive", "delete"]}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const row = dataRow(el, "t1");
    const actionsSlot = row.querySelector('[slot="actions"]')!;
    const buttons = [...actionsSlot.querySelectorAll("button")];
    expect(buttons.length).to.equal(3);
    for (const button of buttons) {
      expect(getComputedStyle(button).minInlineSize).to.equal("36px");
      expect(getComputedStyle(button).minBlockSize).to.equal("36px");
    }
  });

  it('keeps group-toggle and row-action hover and active color hooks independent', async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="
          block-size:400px;
          --lr-thread-list-group-toggle-hover-bg: rgb(1, 2, 3);
          --lr-thread-list-group-toggle-hover-color: rgb(4, 5, 6);
          --lr-thread-list-group-toggle-active-bg: rgb(7, 8, 9);
          --lr-thread-list-group-toggle-active-color: rgb(10, 11, 12);
          --lr-thread-list-row-action-hover-bg: rgb(13, 14, 15);
          --lr-thread-list-row-action-hover-color: rgb(16, 17, 18);
          --lr-thread-list-row-action-active-bg: rgb(19, 20, 21);
          --lr-thread-list-row-action-active-color: rgb(22, 23, 24);
        "
        .threads=${threads}
        .rowActions=${['pin']}
      ></lr-thread-list>`,
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
    const groupToggle = list.shadowRoot!.querySelector<HTMLElement>('[part~="group-toggle"]')!;
    const rowAction = dataRow(el, 't1').querySelector<HTMLElement>('[part~="row-action"]')!;
    const targets: Array<{
      target: HTMLElement;
      hoverBackground: string;
      hoverColor: string;
      activeBackground: string;
      activeColor: string;
    }> = [
      {
        target: groupToggle,
        hoverBackground: 'rgb(1, 2, 3)',
        hoverColor: 'rgb(4, 5, 6)',
        activeBackground: 'rgb(7, 8, 9)',
        activeColor: 'rgb(10, 11, 12)',
      },
      {
        target: rowAction,
        hoverBackground: 'rgb(13, 14, 15)',
        hoverColor: 'rgb(16, 17, 18)',
        activeBackground: 'rgb(19, 20, 21)',
        activeColor: 'rgb(22, 23, 24)',
      },
    ];

    for (const target of targets) {
      try {
        await hoverUntilMatched(
          target.target,
          `${target.target.getAttribute('part')} did not receive its hover pointer`,
        );
        await waitUntil(
          () => {
            const computed = getComputedStyle(target.target);
            return computed.backgroundColor === target.hoverBackground && computed.color === target.hoverColor;
          },
          `${target.target.getAttribute('part')} did not apply its hover hooks`,
        );
        await sendMouse({ type: 'down' });
        await waitUntil(
          () => {
            const computed = getComputedStyle(target.target);
            return computed.backgroundColor === target.activeBackground && computed.color === target.activeColor;
          },
          `${target.target.getAttribute('part')} did not apply its active hooks`,
        );
      } finally {
        await sendMouse({ type: 'up' });
        await resetMouse();
      }
    }
  });

  it('inherits the row-action font from its live row while its action glyph stays one em', async () => {
    const el = (await fixture(
      html`<lr-thread-list data-lr-theme-scope
        style="block-size:400px;--lr-theme-font-size-md-sm:20px"
        .threads=${threads}
        .rowActions=${['pin']}
      ></lr-thread-list>`,
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const rowAction = dataRow(el, 't1').querySelector<HTMLElement>('[part~="row-action"]')!;
    const glyph = rowAction.querySelector<HTMLElement>('svg')!;

    expect(getComputedStyle(rowAction).fontSize).to.equal('20px');
    expect(glyph.getAttribute('width')).to.equal('1em');
    expect(glyph.getAttribute('height')).to.equal('1em');
    expect(getComputedStyle(glyph).fontSize).to.equal('20px');
  });

  it("shows a small pin glyph in the meta slot for a pinned row", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const row = dataRow(el, "p1");
    expect(row.querySelector('[slot="meta"]')).to.exist;
    const unpinnedRow = dataRow(el, "t1");
    expect(unpinnedRow.querySelector('[slot="meta"]') == null).to.be.true;
  });

  describe("renderActions", () => {
    it("leaves rowActions output byte-for-byte unchanged when unset (regression guard)", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
          .rowActions=${["pin", "archive", "delete"]}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const row = dataRow(el, "t1");
      const actionsSlot = row.querySelector('[slot="actions"]')!;
      // Exactly the three built-in buttons and nothing else -- no extra wrapper/callback content
      // leaks in merely because the `renderActions` machinery now exists in the render path.
      expect(actionsSlot.children.length).to.equal(3);
      expect([...actionsSlot.children].every((c) => c.tagName === "BUTTON")).to
        .be.true;
    });

    it("renders the callback's content in each row's actions slot, appended after rowActions, and its events reach the host", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
          .rowActions=${["pin"]}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.renderActions = (thread) =>
        html`<button
          type="button"
          class="custom-action"
          data-thread-id=${thread.id}
          @click=${() =>
            el.dispatchEvent(
              new CustomEvent("custom-rename", { detail: { id: thread.id } })
            )}
        >
          Rename
        </button>`;
      await el.updateComplete;
      await nextFrame();
      const row = dataRow(el, "t1");
      const actionsSlot = row.querySelector('[slot="actions"]')!;
      const children = [...actionsSlot.children];
      // Built-in pin button first, custom content appended after it -- the documented precedence.
      expect(children.length).to.equal(2);
      expect(children[0]!.getAttribute('aria-label')).to.equal('Pin conversation: Today thread');
        expect(children[1]!.classList.contains("custom-action")).to.be.true;

      const customPromise = oneEvent(el, "custom-rename");
        (children[1]! as HTMLButtonElement).click();
      expect((await customPromise).detail).to.deep.equal({ id: "t1" });
    });

    it("does not fire lr-select when a custom action is activated", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.renderActions = (thread) =>
        html`<button
          type="button"
          class="custom-action"
          data-thread-id=${thread.id}
        >
          Rename
        </button>`;
      await el.updateComplete;
      await nextFrame();
      const row = dataRow(el, "t1");
      const customButton = row.querySelector(
        ".custom-action"
      ) as HTMLButtonElement;

      let selectFired = false;
      el.addEventListener("lr-select", () => {
        selectFired = true;
      });
      customButton.click();
      await nextFrame();
      expect(selectFired).to.be.false;
    });

    it("isolates a renderActions lr-dropdown/lr-menu's own lr-select from row selection on a real menu-item choice", async () => {
      const menuSelections: string[] = [];
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.renderActions = (thread) => html`
        <lr-dropdown id="menu-${thread.id}" placement="bottom-end">
          <button slot="trigger" type="button" aria-label="Conversation actions">
            ⋮
          </button>
          <lr-menu
            label="Conversation actions"
            @lr-select=${(e: CustomEvent<{ item: { value?: string } }>) => {
              // The consumer's own action handling for the menu choice -- attached directly to
              // the <lr-menu> this callback renders, exactly like a real integration would.
              menuSelections.push(e.detail.item.value ?? "");
            }}
          >
            <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
          </lr-menu>
        </lr-dropdown>
      `;
      await el.updateComplete;
      await nextFrame();

      const row = dataRow(el, "t1");
      const dropdown = row.querySelector("lr-dropdown") as LyraDropdown;
      await dropdown.show();
      await dropdown.updateComplete;
      await nextFrame();
      const deleteItem = dropdown.querySelector(
        'lr-menu-item[value="delete"]'
      ) as HTMLElement;

      let selectFired = false;
      el.addEventListener("lr-select", () => {
        selectFired = true;
      });

      // A real interaction -- not a synthetic `lr-select` dispatch -- runs the menu item's own
      // click handling, which is what actually fires <lr-menu>'s own `lr-select` in real usage.
      deleteItem.click();
      await nextFrame();

      expect(
        selectFired,
        "choosing a renderActions menu action must not also select/open the conversation"
      ).to.equal(false);
      expect(
        menuSelections,
        "the consumer's own lr-select handling on the rendered <lr-menu> must still run"
      ).to.deep.equal(["delete"]);
    });

    it("still fires lr-select with the correct detail from a real click on the row itself (unaffected by the renderActions isolation above)", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const row = dataRow(el, "t1");

      const selectPromise = oneEvent(el, "lr-select");
      row.click();
      expect((await selectPromise).detail).to.deep.equal({
        conversationId: "t1",
      });
    });

    it("paints a real open menu in an earlier virtual row above the later rows it overlaps", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          grouping="none"
          style="block-size:240px"
          .threads=${threads.filter((thread) => !thread.archived)}
          .renderActions=${(thread: { id: string }) => html`
            <lr-dropdown
              id="menu-${thread.id}"
              placement="bottom-end"
            >
              <button
                slot="trigger"
                type="button"
                aria-label="Conversation actions"
              >
                ⋮
              </button>
              <lr-menu label="Conversation actions">
                <lr-menu-item id="item-${thread.id}" value="rename"
                  >Rename</lr-menu-item
                >
                <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
              </lr-menu>
            </lr-dropdown>
          `}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();

      const list = el.shadowRoot!.querySelector(
        "lr-virtual-list"
      ) as LyraVirtualList;
      const rowBoxes = [
        ...list.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]'),
      ];
        const firstMenu = dataRows(el)[0]!.querySelector<LyraDropdown>("lr-dropdown")!;
      const firstRowBox = rowBoxes.find((row) =>
        row.querySelector("#menu-p1")
      )!;
      expect(getComputedStyle(firstRowBox).zIndex).to.equal("auto");

      await firstMenu.show();
      await firstMenu.updateComplete;
      await nextFrame();
      expect(firstMenu.open).to.equal(true);
      expect(getComputedStyle(firstRowBox).zIndex).to.equal("1");

      const popupRect = firstMenu
        .shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!
        .getBoundingClientRect();
      const overlappingLaterRow = rowBoxes
        .filter((row) => row !== firstRowBox)
        .find((row) => {
          const rect = row.getBoundingClientRect();
          return (
            Math.min(popupRect.right, rect.right) >
              Math.max(popupRect.left, rect.left) &&
            Math.min(popupRect.bottom, rect.bottom) >
              Math.max(popupRect.top, rect.top)
          );
        });
      expect(overlappingLaterRow !== undefined).to.equal(true);

      const laterRect = overlappingLaterRow!.getBoundingClientRect();
      const x =
        (Math.max(popupRect.left, laterRect.left) +
          Math.min(popupRect.right, laterRect.right)) /
        2;
      const y =
        (Math.max(popupRect.top, laterRect.top) +
          Math.min(popupRect.bottom, laterRect.bottom)) /
        2;
      const topmost = list.shadowRoot!.elementFromPoint(x, y);
      expect(
        topmost === firstMenu ||
          (topmost !== null && firstMenu.contains(topmost))
      ).to.equal(true);
    });

    it('keeps both renderActions menu items visible beyond a short virtual viewport', async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div style="block-size:112px; inline-size:280px; display:flex; flex-direction:column; --lr-positioning-strategy:fixed">
          <nav style="block-size:80px; flex:none">Navigation above the thread list</nav>
          <lr-thread-list
            grouping="none"
            style="flex:1; min-block-size:0"
            .threads=${threads.filter((thread) => !thread.archived)}
            .renderActions=${(thread: { id: string }) => html`
              <lr-dropdown placement="bottom-end" style="--lr-transition-fast:0ms">
                <button slot="trigger" type="button" aria-label="Actions for ${thread.id}">⋮</button>
                <lr-menu label="Conversation actions">
                  <lr-menu-item value="rename">Rename</lr-menu-item>
                  <lr-menu-item value="delete">Delete</lr-menu-item>
                </lr-menu>
              </lr-dropdown>
            `}
          ></lr-thread-list>
        </div>
      `);
      const el = wrapper.querySelector('lr-thread-list') as LyraThreadList;
      await el.updateComplete;
      await nextFrame();

      const viewport = viewportEl(el);
      const viewportRect = viewport.getBoundingClientRect();
      expect(viewportRect.height).to.be.closeTo(32, 2);
      const row = dataRow(el, 'p1');
      const dropdown = row.querySelector('lr-dropdown') as LyraDropdown;
      const popup = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
      const items = [...dropdown.querySelectorAll('lr-menu-item')];
      const trigger = dropdown.querySelector<HTMLElement>('[slot="trigger"]')!;
      expect(items).to.have.length(2);
      const triggerRect = trigger.getBoundingClientRect();
      expect(Math.min(triggerRect.bottom, viewportRect.bottom)).to.be.greaterThan(
        Math.max(triggerRect.top, viewportRect.top),
        'the partially clipped row action trigger still intersects the short viewport',
      );

      await dropdown.show();
      await waitUntil(() => popup.style.left !== '' && popup.getBoundingClientRect().height > 0);
      expect(popup.matches(':popover-open'), 'the inherited fixed strategy enters the top layer').to.be.true;
      expect(popup.getBoundingClientRect().height).to.be.greaterThan(48);

      const deleteRect = items[1]!.getBoundingClientRect();
      const hitX = deleteRect.left + deleteRect.width / 2;
      const hitY = deleteRect.top + deleteRect.height / 2;
      expect(hitY).to.be.greaterThan(viewportRect.bottom, 'Delete is painted below the short virtual viewport');
      expect(hitY).to.be.lessThan(window.innerHeight);
      const hitPath = deepElementFromPoint(document, hitX, hitY);
      expect(hitPath).to.include(items[1], 'Delete remains hit-testable outside the clipped list viewport');
      await dropdown.hide({ focusTrigger: false });
    });

    it("is re-invoked per row with the current thread on every render (not memoized)", async () => {
      const received: string[] = [];
      const localThreads = [
        { id: "t1", title: "Today thread", timestamp: now },
      ];
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${localThreads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.renderActions = (thread) => {
        received.push(thread.title);
        return html`<span class="custom-action">x</span>`;
      };
      await el.updateComplete;
      await nextFrame();
      // Virtual-list's own render passes (e.g. a measurement pass) can invoke `renderItem` more
      // than once even with no prop change -- the point under test isn't the exact call count, it's
      // that every invocation received the *current* thread, and that a later `threads` replacement
      // is reflected on the very next invocation rather than a stale/memoized value.
      expect(received.every((title) => title === "Today thread")).to.be.true;

      el.threads = [{ id: "t1", title: "Renamed thread", timestamp: now }];
      await el.updateComplete;
      await nextFrame();
      expect(received[received.length - 1]).to.equal("Renamed thread");
    });

    it("composes with wrapRow -- the custom actions still render inside the wrapped row", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.renderActions = (thread) =>
        html`<button
          type="button"
          class="custom-action"
          data-thread-id=${thread.id}
        >
          Rename
        </button>`;
      el.wrapRow = (thread, row) =>
        html`<div class="row-wrapper" data-thread-id=${thread.id}>${row}</div>`;
      await el.updateComplete;
      await nextFrame();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const wrapper = list.shadowRoot!.querySelector(
        '.row-wrapper[data-thread-id="t1"]'
      )!;
      expect(wrapper.querySelector(".custom-action")).to.exist;
    });
  });
});
