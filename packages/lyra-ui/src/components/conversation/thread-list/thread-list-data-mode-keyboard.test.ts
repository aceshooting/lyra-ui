import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-thread-list.js';
import '../../lr-chip.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-dropdown.js';
import type { LyraThreadList } from '../../lr-thread-list.js';
import type { LyraConversationItem } from '../conversation-item/conversation-item.class.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraDropdown } from '../../overlays/overlay/dropdown.class.js';
import { renderedThreadIds, dataRows, dataRow, now, threads, manyThreads, viewportEl } from '../../../../test/thread-list-fixtures.js';

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('tr-u-nu-arab', [
  'threadListLabel',
  'searchThreads',
  'rename',
  'clear',
]);

describe('data mode: arrow, row', () => {
  // A renderActions menu opens into the browser top layer. Chromium and WebKit then stop matching
  // `:hover` and `:focus-within` on the row while the pointer or focus is inside that popup, so a
  // row that reveals its menu trigger on hover/focus used to hide the trigger of the menu the user
  // was in -- and a `display`-based reveal also hid the menu itself, because a positioned popup is
  // concealed once its trigger stops being measurable. `row-item-base-menu-open` is the row state
  // that stays set for as long as the menu is open, however it was opened.
  describe("row menu-open state", () => {
    const menuThreads = [
      { id: "m1", title: "First thread", timestamp: now },
      { id: "m2", title: "Second thread", timestamp: now },
      { id: "m3", title: "Third thread", timestamp: now },
    ];

    async function menuRowFixture(reveal: "opacity" | "display") {
      const wrapper = await fixture<HTMLElement>(html`
        <div
          class="menu-open-${reveal}"
          style="block-size:400px; inline-size:320px; display:flex; flex-direction:column"
        >
          <style>
            /* The row's hover tint transitions; read it settled. */
            .menu-open-opacity lr-thread-list::part(row-item-base),
            .menu-open-display lr-thread-list::part(row-item-base) {
              transition: none;
            }
            .menu-open-opacity lr-thread-list::part(row-item-base):hover,
            .menu-open-opacity lr-thread-list::part(row-item-base):focus-within,
            .menu-open-opacity lr-thread-list::part(row-item-base-menu-open) {
              --test-row-actions-opacity: 1;
            }
            .menu-open-opacity lr-thread-list::part(row-actions) {
              opacity: var(--test-row-actions-opacity, 0);
            }
            .menu-open-display lr-thread-list::part(row-item-base):hover,
            .menu-open-display lr-thread-list::part(row-item-base):focus-within,
            .menu-open-display lr-thread-list::part(row-item-base-menu-open) {
              --test-row-actions-display: inline-flex;
            }
            .menu-open-display lr-thread-list::part(row-actions) {
              display: var(--test-row-actions-display, none);
            }
          </style>
          <lr-thread-list
            grouping="none"
            style="flex:1; min-block-size:0"
            .threads=${menuThreads}
            .renderActions=${(thread: { id: string }) => html`
              <lr-dropdown placement="bottom-end" style="--lr-transition-fast:0ms">
                <button slot="trigger" type="button" aria-label="Actions for ${thread.id}">⋮</button>
                <lr-menu label="Conversation actions">
                  <lr-menu-item value="rename">Rename</lr-menu-item>
                  <lr-menu-item value="archive">Archive</lr-menu-item>
                  <lr-menu-item value="delete">Delete</lr-menu-item>
                </lr-menu>
              </lr-dropdown>
            `}
          ></lr-thread-list>
        </div>
      `);
      const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const item = dataRow(el, "m1");
      const base = item.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const actions = item.querySelector<HTMLElement>('[part~="row-actions"]')!;
      const dropdown = item.querySelector("lr-dropdown") as LyraDropdown;
      const trigger = dropdown.querySelector<HTMLElement>('[slot="trigger"]')!;
      const popup = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
      const menuItems = [...dropdown.querySelectorAll<HTMLElement>("lr-menu-item")];
      return { el, list, item, base, actions, dropdown, trigger, popup, menuItems };
    }

    const hasMenuOpenPart = (base: HTMLElement): boolean =>
      base.part.contains("base-menu-open");

    /** Moves the real pointer onto `target` and waits until the browser reports it hovered,
     *  without the reset-to-origin `hoverUntilMatched()` performs between attempts. */
    async function movePointerOnto(target: Element, message: string): Promise<void> {
      for (let attempt = 0; attempt < 4 && !target.matches(":hover"); attempt += 1) {
        const rect = target.getBoundingClientRect();
        await sendMouse({
          type: "move",
          position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
        });
        await waitUntil(() => target.matches(":hover"), message, { timeout: 1000 }).catch(
          () => undefined
        );
      }
      expect(target.matches(":hover"), message).to.equal(true);
    }

    afterEach(async () => {
      await resetMouse();
    });

    it("keeps a hover-revealed trigger visible and the row hover-tinted while the pointer is inside its open top-layer menu", async () => {
      const { item, base, actions, dropdown, trigger, popup, menuItems } =
        await menuRowFixture("opacity");
      const restingBackground = getComputedStyle(base).backgroundColor;
      expect(getComputedStyle(actions).opacity).to.equal("0");
      expect(hasMenuOpenPart(base)).to.equal(false);

      await hoverUntilMatched(trigger, "the pointer reached the row's menu trigger");
      await waitUntil(
        () => getComputedStyle(actions).opacity === "1",
        "hovering the row reveals its menu trigger"
      );
      await waitUntil(
        () => getComputedStyle(base).backgroundColor !== restingBackground,
        "hovering the row paints its hover tint"
      );
      const hoverBackground = getComputedStyle(base).backgroundColor;

      const triggerRect = trigger.getBoundingClientRect();
      await sendMouse({
        type: "click",
        position: [
          Math.round(triggerRect.left + triggerRect.width / 2),
          Math.round(triggerRect.top + triggerRect.height / 2),
        ],
      });
      await waitUntil(
        () => dropdown.open && popup.style.left !== "" && popup.getBoundingClientRect().height > 0,
        "the row menu opened"
      );

      const deleteItem = menuItems[2]!;
      const rowRect = item.getBoundingClientRect();
      const deleteRect = deleteItem.getBoundingClientRect();
      expect(deleteRect.top, "Delete sits below the row's own hover box").to.be.greaterThan(
        rowRect.bottom
      );
      await movePointerOnto(deleteItem, "the pointer reached the open menu's Delete item");

      await waitUntil(
        () => getComputedStyle(actions).opacity === "1",
        "the trigger of the open menu stays revealed while the pointer is inside the menu"
      );
      await waitUntil(
        () => getComputedStyle(base).backgroundColor === hoverBackground,
        "the row keeps its hover tint while the pointer is inside its menu"
      );
      expect(
        hasMenuOpenPart(base),
        "the row carries base-menu-open (row-item-base-menu-open) while its menu is open"
      ).to.equal(true);
      expect(dropdown.open, "moving into the menu does not close it").to.equal(true);

      await dropdown.hide({ focusTrigger: false });
      await waitUntil(() => !hasMenuOpenPart(base), "closing the menu clears the row state");
      await waitUntil(
        () => getComputedStyle(base).backgroundColor === restingBackground,
        "the hover tint goes once the menu closes with the pointer outside the row"
      );
      // Once the state clears, the reveal follows the row's own pseudo-classes again. Where focus
      // lands after a pointer-driven close is engine-specific (WebKit keeps it in the row).
      expect(getComputedStyle(actions).opacity).to.equal(
        base.matches(":hover, :focus-within") ? "1" : "0"
      );
    });

    it("keeps a display-revealed trigger laid out so its open menu stays visible once the pointer leaves the row", async () => {
      const { item, base, actions, dropdown, trigger, popup, menuItems } =
        await menuRowFixture("display");
      expect(getComputedStyle(actions).display).to.equal("none");

      await hoverUntilMatched(item, "the pointer reached the row");
      await waitUntil(
        () => getComputedStyle(actions).display !== "none",
        "hovering the row lays out its menu trigger"
      );
      const triggerRect = trigger.getBoundingClientRect();
      await sendMouse({
        type: "click",
        position: [
          Math.round(triggerRect.left + triggerRect.width / 2),
          Math.round(triggerRect.top + triggerRect.height / 2),
        ],
      });
      await waitUntil(
        () => dropdown.open && popup.style.left !== "" && popup.getBoundingClientRect().height > 0,
        "the row menu opened"
      );

      const deleteItem = menuItems[2]!;
      expect(deleteItem.getBoundingClientRect().top).to.be.greaterThan(
        item.getBoundingClientRect().bottom
      );
      await movePointerOnto(
        deleteItem,
        "the open menu stays visible and hit-testable once the pointer leaves the row for it"
      );
      expect(getComputedStyle(popup).visibility).to.equal("visible");
      expect(getComputedStyle(actions).display).to.not.equal("none");
      expect(hasMenuOpenPart(base)).to.equal(true);
      expect(dropdown.open).to.equal(true);
      await dropdown.hide({ focusTrigger: false });
    });

    it("keeps a focus-revealed trigger visible while keyboard focus is inside the open menu, and arrow keys stay in that menu", async () => {
      const { list, base, actions, dropdown, trigger, menuItems } =
        await menuRowFixture("opacity");
      const focused = (target: Element): boolean => list.shadowRoot!.activeElement === target;

      await focusByKeyboard(trigger);
      await waitUntil(
        () => getComputedStyle(actions).opacity === "1",
        "keyboard focus on the trigger reveals it"
      );
      await sendKeys({ press: "Enter" });
      await waitUntil(
        () => dropdown.open && focused(menuItems[0]!),
        "Enter opens the row menu and focuses its first item"
      );
      await waitUntil(
        () => getComputedStyle(actions).opacity === "1",
        "the trigger stays revealed while focus is inside its open menu"
      );
      expect(
        hasMenuOpenPart(base),
        "the row carries base-menu-open while keyboard focus is inside its menu"
      ).to.equal(true);

      await sendKeys({ press: "ArrowDown" });
      await waitUntil(
        () => focused(menuItems[1]!),
        "ArrowDown moves to the next menu item instead of the next conversation row"
      );
      expect(dropdown.open).to.equal(true);
      expect(hasMenuOpenPart(base)).to.equal(true);

      await sendKeys({ press: "Escape" });
      await waitUntil(() => !dropdown.open, "Escape closes the menu");
      await waitUntil(() => focused(trigger), "Escape returns focus to the trigger");
      await waitUntil(() => !hasMenuOpenPart(base), "closing the menu clears the row state");
      expect(getComputedStyle(actions).opacity).to.equal("1");
    });
  });

  describe("wrapRow", () => {
    it("renders the built-in row unwrapped when unset (default)", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      // Boolean comparison, not a direct DOM-element assertion -- see this repo's own documented
      // chai/loupe DOM-node-serialization hang pitfall in AGENTS.md's testing conventions.
      expect(list.shadowRoot!.querySelector(".row-wrapper") === null).to.be
        .true;
      expect(dataRow(el, "t1").label).to.equal("Today thread");
    });

    it("lets wrapRow wrap the built-in row with host-supplied content that has no home in its own slots (e.g. a leading purpose icon)", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.wrapRow = (thread, row) =>
        html`<div class="row-wrapper" data-thread-id=${thread.id}>
          <span class="purpose-icon">*</span>${row}
        </div>`;
      await el.updateComplete;
      await nextFrame();
      const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
      const wrapper = list.shadowRoot!.querySelector(
        '.row-wrapper[data-thread-id="t1"]'
      );
      expect(wrapper !== null).to.be.true;
      expect(wrapper!.querySelector(".purpose-icon")!.textContent).to.equal(
        "*"
      );
      // The wrapped lr-conversation-item is still the real, functional row -- not a static copy.
      const wrappedRow = wrapper!.querySelector(
        "lr-conversation-item"
      ) as LyraConversationItem;
      expect(wrappedRow.label).to.equal("Today thread");
    });

    it("still fires lr-select from a wrapped row", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      el.wrapRow = (_thread, row) =>
        html`<div class="row-wrapper">${row}</div>`;
      await el.updateComplete;
      await nextFrame();
      const row = dataRow(el, "t1");
      const selectPromise = oneEvent(el, "lr-select");
      row.dispatchEvent(
        new CustomEvent("lr-select", { bubbles: true, composed: true })
      );
      expect((await selectPromise).detail).to.deep.equal({
        conversationId: "t1",
      });
    });
  });

  describe("search", () => {
    it("filters synchronously and fires lr-filter-change with the match count", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;

      const eventPromise = oneEvent(el, "lr-filter-change");
      input.value = "today";
      input.dispatchEvent(new Event("input"));
      const ev = await eventPromise;
      expect(ev.detail).to.deep.equal({ query: "today", text: "today", matchCount: 1 });
    });

    it("drops records without a string title before filtering", async () => {
      const el = (await fixture(html`
        <lr-thread-list
          style="block-size:400px"
          searchable
          grouping="none"
          .threads=${[
            { id: "missing" },
            { id: "null", title: null },
            { id: "valid", title: "Valid match" },
          ] as unknown as Array<{ id: string; title: string }>}
        ></lr-thread-list>
      `)) as LyraThreadList;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.value = "valid";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;

      expect(renderedThreadIds(el)).to.deep.equal(["valid"]);
    });

    it("matches against excerpt too, case-insensitively", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.value = "HELLO";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;
      expect(renderedThreadIds(el)).to.deep.equal(["t1"]);
    });

    it("case-folds search with the effective locale and locale-formats announced match counts", async () => {
      const el = (await fixture(html`
        <lr-thread-list
          lang="tr-u-nu-arab"
          style="block-size:400px"
          searchable
          grouping="none"
          .threads=${[
            { id: "one", title: "ISPARTA" },
            { id: "two", title: "IĞDIR" },
          ]}
          .strings=${{ threadListMatchAnnounce: "MATCHES {count}", noMatches: 'Empty results' }}
        ></lr-thread-list>
      `)) as LyraThreadList;
      const liveRegion = el.shadowRoot!.querySelector("lr-live-region")!;
      liveRegion.throttleMs = 0;
      await liveRegion.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.value = "ı";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(renderedThreadIds(el)).to.deep.equal(["one", "two"]);
      const region = liveRegion.shadowRoot!.querySelector('[part="region"]')!;
      expect(region.textContent).to.equal(
        `MATCHES ${new Intl.NumberFormat("tr-u-nu-arab").format(2)}`
      );
      el.addEventListener('lr-filter-change', () => { el.threads = []; }, { once: true });
      input.value = 'i';
      input.dispatchEvent(new Event('input'));
      await waitUntil(() => region.textContent === `MATCHES ${new Intl.NumberFormat("tr-u-nu-arab").format(0)}`,
        'announced the replacement data count');
    });

    it("does not announce a match count when the search field is cleared back to empty", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const liveRegion = el.shadowRoot!.querySelector(
        "lr-live-region"
      ) as HTMLElement & { announce: (message: string) => void };
      const calls: string[] = [];
      const originalAnnounce = liveRegion.announce.bind(liveRegion);
      liveRegion.announce = (message: string) => {
        calls.push(message);
        originalAnnounce(message);
      };
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;

      input.value = "today";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;
      expect(calls).to.have.lengthOf(1);

      input.value = "";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;
      expect(calls, "clearing the query back to empty must not announce").to
        .have.lengthOf(1);
    });

    it("supports a custom filter override", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
          .filter=${(t: { id: string }, q: string) => t.id.includes(q)}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.value = "p1";
      input.dispatchEvent(new Event("input"));
      await el.updateComplete;
      expect(renderedThreadIds(el)).to.deep.equal(["p1"]);
    });

    it("shows threadListEmpty with no query and noMatches once a query has zero results", async () => {
      const el = (await fixture(
        html`<lr-thread-list searchable .threads=${[]}></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="empty"]')!.textContent?.trim()
      ).to.equal("No conversations yet");

      const withThreads = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await withThreads.updateComplete;
      const input = withThreads.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.value = "zzz-no-match";
      input.dispatchEvent(new Event("input"));
      await withThreads.updateComplete;
      expect(
        withThreads
          .shadowRoot!.querySelector('[part="empty"]')!
          .textContent?.trim()
      ).to.equal("No matches");
    });

    it("ArrowDown from the search field moves focus into the first row", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          composed: true,
        })
      );
      await el.updateComplete;
        const firstRow = dataRows(el)[0]!;
      expect(firstRow.shadowRoot!.activeElement != null).to.equal(true);
    });

    it("ignores a modified or composing ArrowDown in the search field", async () => {
      const el = (await fixture(
        html`<lr-thread-list style="block-size:400px" searchable .threads=${threads}></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      await nextFrame();
      const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
      for (const init of [{ altKey: true }, { ctrlKey: true }, { isComposing: true }]) {
        const event = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, composed: true, cancelable: true, ...init });
        input.dispatchEvent(event);
        expect(event.defaultPrevented).to.equal(false);
      }
      expect(el.shadowRoot!.activeElement === input || el.shadowRoot!.activeElement == null).to.equal(true);
    });

    it("scrolls back to and focuses the first row when ArrowDown starts from a virtualized search result window", async () => {
      const wrapper = await fixture(html`
        <div>
          <style>
            lr-thread-list::part(row) {
              block-size: 48px;
              overflow: hidden;
            }
          </style>
          <lr-thread-list
            style="block-size:200px"
            grouping="none"
            searchable
            .threads=${manyThreads.slice(0, 20)}
          ></lr-thread-list>
        </div>
      `);
      const el = wrapper.querySelector("lr-thread-list") as LyraThreadList;
      await el.updateComplete;
      await nextFrame();

      const list = el.shadowRoot!.querySelector("lr-virtual-list") as LyraVirtualList;
      list.scrollToIndex(10, { align: "start", behavior: "auto" });
      await nextFrame();
      await list.updateComplete;
      expect(dataRows(el).some((row) => row.conversationId === "m0")).to.equal(false);
      expect(viewportEl(el).scrollTop).to.be.greaterThan(0);

      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      await focusByKeyboard(input);
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          composed: true,
        })
      );

      await waitUntil(
        () =>
          dataRows(el).some(
            (row) =>
              row.conversationId === "m0" &&
              row.shadowRoot!.activeElement?.getAttribute("part") ===
                "select-button"
          ),
        "ArrowDown from search did not scroll to and focus the first thread",
        { timeout: 3000 }
      );
      expect(viewportEl(el).scrollTop).to.equal(0);
    });

    it("colors the search-input's placeholder text instead of leaving the UA default", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;
      const placeholderStyle = getComputedStyle(input, "::placeholder");

      // Resolve the --lr-color-text-quiet token the same way the stylesheet does, via a probe
      // element in the same shadow tree, rather than hardcoding an expected color string.
      const probe = document.createElement("span");
      probe.setAttribute("style", "color: var(--lr-color-text-quiet)");
      el.shadowRoot!.appendChild(probe);
      const expectedColor = getComputedStyle(probe).color;
      probe.remove();

      expect(placeholderStyle.color).to.equal(expectedColor);
    });

    it("bridges native focus/blur on the search input to the host, since neither crosses the shadow boundary on its own", async () => {
      const el = (await fixture(
        html`<lr-thread-list
          style="block-size:400px"
          searchable
          .threads=${threads}
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      const input = el.shadowRoot!.querySelector(
        '[part="search-input"]'
      ) as HTMLInputElement;

      const focusPromise = oneEvent(el, "focus");
      input.dispatchEvent(new FocusEvent("focus"));
      await focusPromise;

      const blurPromise = oneEvent(el, "blur");
      input.dispatchEvent(new FocusEvent("blur"));
      await blurPromise;
    });

    describe("clear button", () => {
      it("does not render while the search field is empty", async () => {
        const el = (await fixture(
          html`<lr-thread-list
            style="block-size:400px"
            searchable
            .threads=${threads}
          ></lr-thread-list>`
        )) as LyraThreadList;
        await el.updateComplete;
        expect(
          el.shadowRoot!.querySelector('[part="clear-button"]') === null
        ).to.be.true;
      });

      it("renders a keyboard-reachable button with a localized accessible name once the field has a value", async () => {
        const el = (await fixture(
          html`<lr-thread-list
            style="block-size:400px"
            searchable
            .threads=${threads}
          ></lr-thread-list>`
        )) as LyraThreadList;
        await el.updateComplete;
        const input = el.shadowRoot!.querySelector(
          '[part="search-input"]'
        ) as HTMLInputElement;
        input.value = "today";
        input.dispatchEvent(new Event("input"));
        await el.updateComplete;

        const clearButton = el.shadowRoot!.querySelector<HTMLButtonElement>(
          '[part="clear-button"]'
        );
        expect(clearButton).to.not.equal(null);
        expect(clearButton!.tagName).to.equal("BUTTON");
        expect(clearButton!.getAttribute("aria-label")).to.equal("Clear");
        expect(clearButton!.tabIndex).to.equal(0);
        await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
        await expectLabelInName(el, reviewComponentLabels(
          el, 'lr-conversation-item', '[part="select-button"][role="button"]:has([part="label"])', '[part="label"]',
          'The conversation title labels the action; preview text and timestamp describe the conversation.',
        ));
      });

      it("respects a .strings override for its accessible name, proving it is not a hardcoded fallback", async () => {
        const el = (await fixture(
          html`<lr-thread-list
            style="block-size:400px"
            searchable
            .threads=${threads}
            .strings=${{ clear: "Effacer" }}
          ></lr-thread-list>`
        )) as LyraThreadList;
        await el.updateComplete;
        const input = el.shadowRoot!.querySelector(
          '[part="search-input"]'
        ) as HTMLInputElement;
        input.value = "today";
        input.dispatchEvent(new Event("input"));
        await el.updateComplete;
        expect(
          el.shadowRoot!
            .querySelector('[part="clear-button"]')!
            .getAttribute("aria-label")
        ).to.equal("Effacer");
      });

      it("clears the field, fires lr-filter-change with the full match count, hides itself again, and keeps focus on the input", async () => {
        const el = (await fixture(
          html`<lr-thread-list
            style="block-size:400px"
            searchable
            .threads=${threads}
          ></lr-thread-list>`
        )) as LyraThreadList;
        await el.updateComplete;
        const input = el.shadowRoot!.querySelector(
          '[part="search-input"]'
        ) as HTMLInputElement;
        input.value = "today";
        input.dispatchEvent(new Event("input"));
        await el.updateComplete;

        const filterPromise = oneEvent(el, "lr-filter-change");
        const clearButton = el.shadowRoot!.querySelector<HTMLButtonElement>(
          '[part="clear-button"]'
        )!;
        clearButton.click();
        expect((await filterPromise).detail).to.deep.equal({
          query: "",
          text: "",
          matchCount: 3, // the three non-archived fixture threads; withArchived defaults to false
        });
        await el.updateComplete;

        expect(input.value).to.equal("");
        expect(
          el.shadowRoot!.querySelector('[part="clear-button"]') === null
        ).to.be.true;
        expect(
          el.shadowRoot!.activeElement === input,
          "focus should remain on the input"
        ).to.be.true;
      });

      it("emits lr-query-change instead, in slotted mode", async () => {
        const el = (await fixture(
          html`<lr-thread-list searchable>
            <lr-conversation-item
              label="Slotted"
              conversation-id="slotted"
            ></lr-conversation-item>
          </lr-thread-list>`
        )) as LyraThreadList;
        await el.updateComplete;
        const input = el.shadowRoot!.querySelector(
          '[part="search-input"]'
        ) as HTMLInputElement;
        input.value = "hello";
        input.dispatchEvent(new Event("input"));
        await el.updateComplete;

        const queryPromise = oneEvent(el, "lr-query-change");
        el.shadowRoot!
          .querySelector<HTMLButtonElement>('[part="clear-button"]')!
          .click();
        expect((await queryPromise).detail).to.deep.equal({ query: "", text: "" });
      });
    });
  });

  it("ArrowDown/ArrowUp rove focus across rendered rows", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        grouping="none"
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const rows = dataRows(el);
      const firstOption = rows[0]!.shadowRoot!.querySelector(
      '[part="select-button"]'
    ) as HTMLElement;
    firstOption.focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();
      const secondOption = rows[1]!.shadowRoot!.querySelector(
      '[part="select-button"]'
    );
    expect(document.activeElement != null).to.equal(true); // focus moved somewhere inside the shadow tree
      expect(rows[1]!.shadowRoot!.activeElement === secondOption).to.equal(true);
  });

  it("ArrowUp roves focus to the previous rendered row", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        grouping="none"
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const rows = dataRows(el);
      const secondOption = rows[1]!.shadowRoot!.querySelector(
      '[part="select-button"]'
    ) as HTMLElement;
    secondOption.focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowUp",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();
      const firstOption = rows[0]!.shadowRoot!.querySelector(
      '[part="select-button"]'
    );
      expect(rows[0]!.shadowRoot!.activeElement === firstOption).to.equal(true);
  });

  it("ArrowUp with no row focused jumps to the last rendered row", async () => {
    const el = (await fixture(
      html`<lr-thread-list
        style="block-size:400px"
        .threads=${threads}
        grouping="none"
      ></lr-thread-list>`
    )) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    const rows = dataRows(el);

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowUp",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();
      const lastRow = rows[rows.length - 1]!;
    const lastOption = lastRow.shadowRoot!.querySelector(
      '[part="select-button"]'
    );
    expect(lastRow.shadowRoot!.activeElement === lastOption).to.equal(true);
  });

  it("skips a row whose wrapRow ancestor is inert instead of stranding arrow focus", async () => {
    const el = (await fixture(html`
      <lr-thread-list
        style="block-size:400px"
        grouping="none"
        .threads=${[
          { id: "first", title: "First" },
          { id: "inert-middle", title: "Unavailable" },
          { id: "third", title: "Third" },
        ]}
        .wrapRow=${(thread: { id: string }, row: unknown) =>
          thread.id === "inert-middle" ? html`<div inert>${row}</div>` : row}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await el.updateComplete;
    await nextFrame();
    dataRow(el, "first")
      .shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!
      .focus();

    el.shadowRoot!.querySelector('[part="list"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    await nextFrame();

    const focusedId =
      dataRows(el).find(
        (row) =>
          row.shadowRoot!.activeElement?.getAttribute("part") ===
          "select-button"
      )?.conversationId ?? "none";
    expect(focusedId).to.equal("third");
  });

  it("does not reinterpret row-navigation keys originating on a group toggle", async () => {
    const el = (await fixture(html`
      <lr-thread-list
        style="block-size:400px"
        grouping="custom"
        .threads=${[
          { id: "a", title: "Alpha", group: "first" },
          { id: "b", title: "Beta", group: "second" },
        ]}
        .groupBy=${(thread: { group: string }) => thread.group}
      ></lr-thread-list>
    `)) as LyraThreadList;
    await nextFrame();
    const list = el.shadowRoot!.querySelector("lr-virtual-list")!;
    const toggles = [
      ...list.shadowRoot!.querySelectorAll<HTMLButtonElement>(
        '[part~="group-toggle"]'
      ),
    ];
    toggles[1]!.focus();
    toggles[1]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      })
    );
    expect(list.shadowRoot!.activeElement?.textContent?.trim()).to.contain(
      "second"
    );
  });

  it("prefers threads (data mode) when both threads and slotted content are supplied", async () => {
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const previousWarnings = runtime.litIssuedWarnings;
    const originalWarn = console.warn;
    const calls: unknown[][] = [];
    delete runtime.litIssuedWarnings;
    console.warn = (...args: unknown[]) => calls.push(args);
    try {
      const el = (await fixture(
        html`<lr-thread-list style="block-size:400px" .threads=${threads}
          ><lr-conversation-item label="ignored"></lr-conversation-item
        ></lr-thread-list>`
      )) as LyraThreadList;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null).to.equal(true);
      expect(calls).to.deep.equal([]);
    } finally {
      if (previousWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = previousWarnings;
      console.warn = originalWarn;
    }
  });
});
