import { sendKeys } from '@web/test-runner-commands';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-chat-viewport.js';
import '../../lr-chat-message.js';
import '../../lr-virtual-list.js';
import type { LyraChatViewport } from '../../lr-chat-viewport.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { row } from '../../../../test/chat-viewport-fixtures.js';

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', ['chatViewportLabel', 'newMessages']);

describe("virtual mode", () => {
  function virtualFixtureMarkup(itemCount: number) {
    return html`
      <lr-chat-viewport style="block-size:120px">
        <lr-virtual-list
          style="--lr-virtual-list-height:120px"
          row-height="40"
          .items=${Array.from({ length: itemCount }, (_, i) => i)}
          .renderItem=${(item: unknown) => html`row ${item}`}
          .keyFunction=${(item: unknown) => item as number}
        ></lr-virtual-list>
      </lr-chat-viewport>
    `;
  }

  it('clears settled virtual keyboard intent before later programmatic scrolling with and without reduced motion', async () => {
    const original = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduce' : 'no-preference';
    try {
      for (const preference of ['no-preference', 'reduce'] as const) {
        await setReducedMotion(preference);
        const el = await fixture<LyraChatViewport>(virtualFixtureMarkup(60));
        el.bottomThreshold = 200;
        const list = el.querySelector('lr-virtual-list') as LyraVirtualList;
        await list.updateComplete;
        const scroll = list.scrollContainer!;
        await waitUntil(() => scroll.scrollTop > 2000);
        await focusByKeyboard(scroll);
        await nextFrame();
        const initial = scroll.scrollTop;
        const settled = oneEvent(scroll, 'scrollend');
        await sendKeys({ press: 'ArrowUp' });
        await settled;
        await nextFrame();
        await nextFrame();
        expect(scroll.scrollTop).to.be.lessThan(initial);
        expect(el.follow).to.equal(true);
        scroll.scrollTop = 0;
        await nextFrame();
        await nextFrame();
        expect(el.follow).to.equal(true);
      }
    } finally { await setReducedMotion(original); }
  });

  // No `--lr-virtual-list-height` override anywhere: this is the consumer-CSS-free shape the
  // sizing fix is about. Every other fixture in this describe block deliberately keeps its own
  // inline override, which must keep winning (a document-tree inline style beats a ::slotted()
  // declaration from this component's shadow tree).
  function unsizedVirtualFixtureMarkup(itemCount: number, hostStyle: string) {
    return html`
      <div style=${hostStyle}>
        <lr-chat-viewport>
          <lr-virtual-list
            row-height="40"
            .items=${Array.from({ length: itemCount }, (_, i) => i)}
            .renderItem=${(item: unknown) => html`row ${item}`}
            .keyFunction=${(item: unknown) => item as number}
          ></lr-virtual-list>
        </lr-chat-viewport>
      </div>
    `;
  }

  // Regression guard for a latent styling bug found while fixing the sizing: virtual mode's layout
  // rules were written as `:host(:has(> lr-virtual-list))`, and `:has()` is invalid inside
  // `:host()` (Chromium reports `CSS.supports('selector(:host(:has(> em)))')` as false), so the
  // whole rule was dropped -- [part="scroll"] kept its own padding and overflow in virtual mode
  // and [part="content"] never got a resolvable height for the list to size against.
  it('hands scrolling to the slotted list: [part="scroll"] stops scrolling and drops its padding', async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = getComputedStyle(
      el.shadowRoot!.querySelector('[part="scroll"]') as HTMLElement
    );
    expect(scroll.overflowY).to.equal("visible");
    expect(scroll.paddingTop).to.equal("0px");

    const slotted = (await fixture(
      html`<lr-chat-viewport style="block-size:120px"
        >${row("only")}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await slotted.updateComplete;
    await nextFrame();
    const slottedScroll = getComputedStyle(
      slotted.shadowRoot!.querySelector('[part="scroll"]') as HTMLElement
    );
    expect(slottedScroll.overflowY).to.equal("auto");
    expect(parseFloat(slottedScroll.paddingTop)).to.be.greaterThan(0);
  });

  it("removes the dead wrapper tab stop while the virtual list owns scrolling and focus", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    const scroll = el.shadowRoot!.querySelector('[part="scroll"]')!;
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    expect(scroll.hasAttribute("tabindex")).to.be.false;
    expect(
      list.shadowRoot!.querySelector('[part="base"]')!.getAttribute("tabindex")
    ).to.equal("0");
  });

  it("ignores scroll events bubbling from a nested consumer list", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    const owned = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const nested = document.createElement("lr-virtual-list");
    owned.append(nested);
    (el as unknown as { pendingUserIntent: boolean }).pendingUserIntent = true;

    nested.dispatchEvent(
      new CustomEvent("lr-virtual-scroll", {
        detail: { scrollTop: 0, viewportHeight: 0 },
        bubbles: true,
        composed: true,
      })
    );

    expect(el.follow).to.be.true;
    expect((el as unknown as { pendingUserIntent: boolean }).pendingUserIntent)
      .to.be.true;
  });

  it('only searches for focus when the jump pill owns it and stops at the first target', async () => {
    const viewport = await fixture<LyraChatViewport>(virtualFixtureMarkup(20));
    const list = viewport.querySelector<LyraVirtualList>('lr-virtual-list')!;
    await list.updateComplete;
    const base = list.scrollContainer!;
    const later = document.createElement('button');
    base.append(later);
    for (const focused of [false, true]) {
      viewport.follow = false;
      await viewport.updateComplete;
      if (focused) await focusByKeyboard(viewport.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-pill"]')!);
      const original = window.getComputedStyle;
      let extraReads = 0;
      try {
        window.getComputedStyle = (element, pseudo) => {
          if (element === later || (!focused && element === base)) extraReads++;
          return original.call(window, element, pseudo);
        };
        viewport.follow = true;
        await viewport.updateComplete;
      } finally {
        window.getComputedStyle = original;
      }
      expect(list.shadowRoot!.activeElement === base).to.equal(focused);
      expect(extraReads).to.equal(0);
    }
  });

  it("sizes the slotted list to the full bounded viewport with no consumer CSS", async () => {
    const wrapper = await fixture(
      unsizedVirtualFixtureMarkup(
        60,
        "block-size:700px; display:flex; flex-direction:column;"
      )
    );
    const el = wrapper.querySelector("lr-chat-viewport") as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getBoundingClientRect().height).to.be.closeTo(700, 1);
    expect(base.scrollHeight).to.be.greaterThan(base.clientHeight);
  });

  it("does not collapse the slotted list to zero height in an auto-height container", async () => {
    const wrapper = await fixture(
      unsizedVirtualFixtureMarkup(60, "display:flex; flex-direction:column;")
    );
    const el = wrapper.querySelector("lr-chat-viewport") as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getBoundingClientRect().height).to.be.greaterThan(0);
  });

  it("lets a consumer-set --lr-virtual-list-height keep winning", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getBoundingClientRect().height).to.be.closeTo(120, 1);
  });

  it("detects a single slotted lr-virtual-list and defers scrolling to it", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    el.follow = false;
    await el.updateComplete;
    base.scrollTop = 0;
    base.dispatchEvent(new Event("scroll"));
    await nextFrame();

    el.scrollToBottom({ behavior: "auto" });
    await nextFrame();
    expect(base.scrollTop).to.be.greaterThan(0);
  });

  it("re-engages follow once the visible range reaches the last item", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    base.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, composed: true })
    );
    base.scrollTop = 0;
    base.dispatchEvent(new Event("scroll"));
    await nextFrame();
    expect(el.follow).to.be.false;

    const eventPromise = oneEvent(el, "lr-follow-change");
    base.scrollTop = base.scrollHeight - base.clientHeight;
    base.dispatchEvent(new Event("scroll"));
    const ev = await eventPromise;
    expect(ev.detail).to.deep.equal({ following: true });
  });

  it("does not misattribute a later append as user-caused after a wheel gesture that changed no visible range settles", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    // A wheel-down gesture at the bottom that moves nothing: no scroll event follows, so nothing
    // ever consumes the pending user-intent flag it set -- it must expire on its own instead.
    base.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, composed: true })
    );
    // Longer than the frame-based expiry markUserIntent() schedules, well under any realistic gap
    // to an unrelated later event.
    await nextFrame();
    await nextFrame();

    let fired = false;
    el.addEventListener("lr-follow-change", () => (fired = true));
    // A later, unrelated scroll away from the bottom -- never actually user-caused.
    base.scrollTop = 0;
    list.dispatchEvent(new CustomEvent("lr-virtual-scroll", { detail: { scrollTop: 0, viewportHeight: 120 } }));
    expect(
      fired,
      "a stuck pendingUserIntent would misattribute this as a user release"
    ).to.be.false;
    expect(el.follow).to.be.true;
  });

  it("does not misattribute a same-burst streamed append as user-caused after a wheel gesture that changed nothing", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    // A wheel-down gesture at the bottom that moves nothing.
    base.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, composed: true })
    );
    // A realistic streamed-token append cadence: far sooner than a wall-clock timeout could ever
    // safely expire on (active token streaming fires scroll events much more often than
    // once every few hundred milliseconds), but well after the gesture's own settle window, so a
    // fix that proactively clears a no-op gesture's intent (rather than waiting out a generous
    // fixed timeout) must not misattribute this.
    // wait-reason: gesture-intent timing: append must land after the gesture settle window but far inside the wall-clock expiry
    await new Promise<void>((r) => setTimeout(r, 50));

    let fired = false;
    el.addEventListener("lr-follow-change", () => (fired = true));
    base.scrollTop = 0;
    list.dispatchEvent(new CustomEvent("lr-virtual-scroll", { detail: { scrollTop: 0, viewportHeight: 120 } }));
    expect(
      fired,
      "a same-burst append must not be misattributed as a user release"
    ).to.be.false;
    expect(el.follow).to.be.true;
  });

  function autoHeightFixture(heights: number[]) {
    return html`
      <lr-chat-viewport style="block-size:120px">
        <lr-virtual-list
          style="--lr-virtual-list-height:120px"
          row-height="auto"
          .items=${heights.map((h, id) => ({ id, h }))}
          .renderItem=${(item: { id: number; h: number }) =>
            html`<div style="block-size:${item.h}px">row ${item.id}</div>`}
          .keyFunction=${(item: { id: number }) => item.id}
        ></lr-virtual-list>
      </lr-chat-viewport>
    `;
  }

  const distanceFromEnd = (base: HTMLElement) =>
    base.scrollHeight - base.scrollTop - base.clientHeight;

  it("follows an appended row and a last row that grows in place", async () => {
    const el = (await fixture(autoHeightFixture(Array(8).fill(40)))) as LyraChatViewport;
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    await nextFrame();
    await nextFrame();
    const base = list.scrollContainer!;
    expect(distanceFromEnd(base)).to.be.at.most(1);

    list.items = [...list.items, { id: 8, h: 40 }];
    await waitUntil(() => distanceFromEnd(base) <= 1, "append was not followed");

    const last = list.renderedRows.at(-1)!.querySelector("div")!;
    last.style.blockSize = "300px";
    await waitUntil(
      () => base.scrollHeight > 600 && distanceFromEnd(base) <= 1,
      "growth of the last row was not followed"
    );
    expect(el.follow).to.be.true;
  });

  it("releases follow on a user scroll inside a last row taller than the viewport", async () => {
    const el = (await fixture(autoHeightFixture([40, 40, 400]))) as LyraChatViewport;
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    await nextFrame();
    await nextFrame();
    const base = list.scrollContainer!;
    expect(distanceFromEnd(base)).to.be.at.most(1);

    base.dispatchEvent(new WheelEvent("wheel", { bubbles: true, composed: true }));
    base.scrollTop -= 100;
    await waitUntil(() => !el.follow, "follow was not released");
  });

  it('moves jump-button focus to the virtual transcript scroll container', async () => {
    const viewport = await fixture<LyraChatViewport>(virtualFixtureMarkup(20));
    const list = viewport.querySelector('lr-virtual-list')!;
    await list.updateComplete;
    viewport.follow = false;
    await viewport.updateComplete;
    const jump = viewport.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-pill"]')!;
    await focusByKeyboard(jump);
    await sendKeys({ press: 'Enter' });
    await viewport.updateComplete;
    expect(viewport.follow).to.equal(true);
    expect(list.shadowRoot!.activeElement === list.scrollContainer).to.equal(true);
  });

  it('opens at the first unread row, keeps it while rows are measured, and follows a new one', async () => {
    const height = (index: number) => 30 + (index % 4) * 25;
    const items = Array.from({ length: 60 }, (_, index) => index);
    const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:200px" unread-start-index="30">
      <lr-virtual-list .items=${items} .keyFunction=${(item: unknown) => item as number}
        .renderItem=${(item: unknown) => html`<div data-row=${item} style=${`height:${height(item as number)}px`}>row ${item}</div>`}></lr-virtual-list>
    </lr-chat-viewport>`);
    const list = el.querySelector<LyraVirtualList>('lr-virtual-list')!;
    const top = (): number => {
      const row = list.shadowRoot!.querySelector('[data-row="30"]') ?? list.querySelector('[data-row="30"]');
      return row ? row.getBoundingClientRect().top - list.scrollContainer!.getBoundingClientRect().top : NaN;
    };
    await waitUntil(() => Math.abs(top()) <= 2, 'the first unread row is at the top');
    for (let frame = 0; frame < 6; frame++) await nextFrame();
    expect(top()).to.be.closeTo(0, 2);
    expect(el.follow).to.equal(true);
    list.items = [...items, 60];
    await waitUntil(() => distanceFromEnd(list.scrollContainer!) <= 1, 'a new row is followed');
  });

  it('releases follow when the reader leaves the first unread row', async () => {
    const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:120px" unread-start-index="10">
      <lr-virtual-list row-height="40" .items=${Array.from({ length: 50 }, (_, index) => index)}
        .renderItem=${(item: unknown) => html`row ${item}`} .keyFunction=${(item: unknown) => item as number}></lr-virtual-list>
    </lr-chat-viewport>`);
    const base = el.querySelector<LyraVirtualList>('lr-virtual-list')!.scrollContainer!;
    await waitUntil(() => Math.abs(base.scrollTop - 400) <= 1);
    await nextFrame();
    base.scrollTop = 600;
    await waitUntil(() => !el.follow);
    expect(base.scrollTop).to.be.closeTo(600, 1);
  });

  it("counts and scrolls a list fed through source", async () => {
    const el = (await fixture(html`
      <lr-chat-viewport style="block-size:120px" unread-start-index="45">
        <lr-virtual-list
          style="--lr-virtual-list-height:120px"
          row-height="40"
          .source=${{ count: 50, itemAt: (i: number) => i }}
          .renderItem=${(item: unknown) => html`row ${item}`}
        ></lr-virtual-list>
      </lr-chat-viewport>
    `)) as LyraChatViewport;
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    await nextFrame();
    const base = list.scrollContainer!;
    await waitUntil(() => Math.abs(base.scrollTop - 45 * 40) <= 1, 'opens at the first unread row');

    el.follow = false;
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector('[part="jump-pill"]')!;
    expect(pill.textContent).to.contain("5");
    base.scrollTop = 0;
    expect(el.scrollToUnread({ behavior: "auto" })).to.be.true;
  });

  it("scrollToUnread() defers to the slotted list, returning false when the index is out of range", async () => {
    const el = (await fixture(virtualFixtureMarkup(20))) as LyraChatViewport;
    el.unreadStartIndex = 15;
    await el.updateComplete;
    await nextFrame();
    const list = el.querySelector("lr-virtual-list") as LyraVirtualList;
    const base = list.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.scrollTop = 0;

    const result = el.scrollToUnread({ behavior: "auto" });
    await nextFrame();
    expect(result).to.be.true;
    expect(base.scrollTop).to.be.greaterThan(0);

    el.unreadStartIndex = 100;
    await el.updateComplete;
    expect(el.scrollToUnread()).to.be.false;
  });
});
