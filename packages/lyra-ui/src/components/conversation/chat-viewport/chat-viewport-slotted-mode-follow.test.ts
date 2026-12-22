import { sendKeys } from '@web/test-runner-commands';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-chat-viewport.js';
import '../../lr-chat-message.js';
import '../../lr-virtual-list.js';
import type { LyraChatViewport } from '../../lr-chat-viewport.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { row, dispatchScrollbarPointerDown } from '../../../../test/chat-viewport-fixtures.js';

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', ['chatViewportLabel', 'newMessages']);

describe("slotted mode -- follow/release/re-engage state machine", () => {
  it("auto-scrolls to the end as content grows while following", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:120px" unread-start-index="0"
        >${[1, 2, 3].map((n) => row(`m${n}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;
    const before = scroll.scrollTop;

    const extra = document.createElement("div");
    extra.style.blockSize = "40px";
    extra.textContent = "m4";
    el.appendChild(extra);
    await nextFrame();
    await nextFrame();

    expect(scroll.scrollTop).to.be.greaterThan(before);
    expect(scroll.scrollTop + scroll.clientHeight).to.be.closeTo(
      scroll.scrollHeight,
      1
    );
  });

  it("releases follow on a user wheel scroll-up past bottomThreshold, and fires lr-follow-change", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;
    expect(scroll.scrollTop + scroll.clientHeight).to.be.closeTo(
      scroll.scrollHeight,
      1
    );

    const eventPromise = oneEvent(el, "lr-follow-change");
    scroll.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, composed: true })
    );
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
    const ev = await eventPromise;
    expect(ev.detail).to.deep.equal({ following: false });
    expect(el.follow).to.be.false;
  });

  it("falls back to the documented default distance when bottom-threshold is non-finite or negative, instead of permanently blocking re-engagement", async () => {
    const expectReengages = async (bottomThreshold: string) => {
      const el = (await fixture(
        html`<lr-chat-viewport
          style="block-size:100px"
          bottom-threshold=${bottomThreshold}
          >${Array.from({ length: 10 }, (_, i) =>
            row(`m${i}`)
          )}</lr-chat-viewport
        >`
      )) as LyraChatViewport;
      el.follow = false;
      await el.updateComplete;
      await nextFrame();
      const scroll = el.shadowRoot!.querySelector(
        '[part="scroll"]'
      ) as HTMLElement;
      scroll.scrollTop = scroll.scrollHeight - scroll.clientHeight; // exactly at the end
      scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
      expect(
        el.follow,
        `bottom-threshold="${bottomThreshold}" must not permanently block reaching the bottom (a NaN comparison is always false)`
      ).to.be.true;
    };
    await expectReengages("not-a-number");
    await expectReengages("-10");
  });

  it("does not release follow for a programmatic/layout-driven scroll with no preceding intent gesture", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;

    let fired = false;
    el.addEventListener("lr-follow-change", () => (fired = true));
    // A scroll event with no preceding wheel/touch/keydown/pointerdown intent gesture -- e.g. the
    // component's own scrollTo() call settling, or a layout shift.
    scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
    await nextFrame();
    expect(fired).to.be.false;
    expect(el.follow).to.be.true;
  });

  it("re-engages follow once scroll naturally reaches the bottom again", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;

    scroll.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, composed: true })
    );
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
    await nextFrame();
    expect(el.follow).to.be.false;

    const eventPromise = oneEvent(el, "lr-follow-change");
    scroll.scrollTop = scroll.scrollHeight - scroll.clientHeight;
    scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
    const ev = await eventPromise;
    expect(ev.detail).to.deep.equal({ following: true });
    expect(el.follow).to.be.true;
  });

  it("never fires lr-follow-change for the initial mount state", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport></lr-chat-viewport>`
    )) as LyraChatViewport;
    let fired = false;
    el.addEventListener("lr-follow-change", () => (fired = true));
    await el.updateComplete;
    await nextFrame();
    expect(fired).to.be.false;
  });

  it("does not treat a pointer press on transcript content as a scrollbar drag", async () => {
    const el = (await fixture(html`
      <lr-chat-viewport style="block-size:100px"
        ><button>Message action</button></lr-chat-viewport
      >
    `)) as LyraChatViewport;
    const button = el.querySelector("button")!;
    button.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        composed: true,
        button: 0,
      })
    );
    expect(
      (el as unknown as { scrollbarDragActive: boolean }).scrollbarDragActive
    ).to.be.false;
  });

  it("clears scrollbarDragActive on a pointerup outside the scroll part, so a later layout-shift scroll away from the bottom does not spuriously release follow", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;

    // A scrollbar-drag start, then a release that lands outside [part="scroll"] entirely (e.g.
    // the native scrollbar thumb, or the pointer having left the element mid-drag) -- dispatched
    // directly on window, never bubbling through the scroll part.
    dispatchScrollbarPointerDown(scroll);
    window.dispatchEvent(new PointerEvent("pointerup"));

    let fired = false;
    el.addEventListener("lr-follow-change", () => (fired = true));
    // A layout shift moves the scroll position away from the bottom with no wheel/touch/keydown
    // gesture, and -- assuming the drag above actually ended -- no active scrollbar drag either.
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
    expect(
      fired,
      "a stuck scrollbarDragActive flag would misattribute this as a user release"
    ).to.be.false;
    expect(el.follow).to.be.true;
  });

  for (const releaseEventType of ["pointercancel", "lostpointercapture"]) {
    it(`clears scrollbarDragActive on a ${releaseEventType} (drag interrupted without a pointerup), so a later layout-shift scroll away from the bottom does not spuriously release follow`, async () => {
      const el = (await fixture(
        html`<lr-chat-viewport style="block-size:100px"
          >${Array.from({ length: 10 }, (_, i) =>
            row(`m${i}`)
          )}</lr-chat-viewport
        >`
      )) as LyraChatViewport;
      await el.updateComplete;
      await nextFrame();
      const scroll = el.shadowRoot!.querySelector(
        '[part="scroll"]'
      ) as HTMLElement;

      // A scrollbar-drag start interrupted by a system gesture (pointercancel) or a loss of
      // implicit pointer capture (lostpointercapture) -- neither is a pointerup, so a listener
      // that only tears down on pointerup would never see this and would leave the flag stuck.
      dispatchScrollbarPointerDown(scroll);
      window.dispatchEvent(new PointerEvent(releaseEventType));

      let fired = false;
      el.addEventListener("lr-follow-change", () => (fired = true));
      scroll.scrollTop = 0;
      scroll.dispatchEvent(new Event("scroll", { bubbles: true }));
      expect(
        fired,
        "a stuck scrollbarDragActive flag would misattribute this as a user release"
      ).to.be.false;
      expect(el.follow).to.be.true;
    });
  }
});

describe("scrollToBottom()", () => {
  it("scrolls to the end and re-engages a released follow", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px" follow="false"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;
    scroll.scrollTop = 0;

    el.scrollToBottom({ behavior: "auto" });
    await nextFrame();
    expect(el.follow).to.be.true;
    expect(scroll.scrollTop + scroll.clientHeight).to.be.closeTo(
      scroll.scrollHeight,
      1
    );
  });

  it('forces an instant scroll under prefers-reduced-motion', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (query: string) => {
      const nativeQuery = originalMatchMedia.call(window, query);
      return new Proxy(nativeQuery, {
        get(target, property) {
          if (property === 'matches') return query === "(prefers-reduced-motion: reduce)";
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
    try {
      const el = (await fixture(
        html`<lr-chat-viewport style="block-size:100px"
          >${Array.from({ length: 10 }, (_, i) =>
            row(`m${i}`)
          )}</lr-chat-viewport
        >`
      )) as LyraChatViewport;
      await el.updateComplete;
      await nextFrame();
      const scroll = el.shadowRoot!.querySelector(
        '[part="scroll"]'
      ) as HTMLElement;
      scroll.scrollTop = 0;
      el.scrollToBottom({ behavior: "smooth" });
      await nextFrame();
      // Reduced motion forces an immediate jump rather than an animated scroll.
      expect(scroll.scrollTop + scroll.clientHeight).to.be.closeTo(
        scroll.scrollHeight,
        1
      );
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

describe("jump pill", () => {
  it("is absent while following and appears once follow is released", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.querySelector('[part="jump-pill"]') == null).to.be
      .true;

    el.follow = false;
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector('[part="jump-pill"]');
    expect(pill != null).to.equal(true);
  });

  it('shows the shipped text label when icon-only mode is unset', async () => {
    const viewport = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport follow="false" style="block-size:100px">
        ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
      </lr-chat-viewport>
    `);
    const pill = viewport.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-pill"]')!;
    expect(pill.textContent?.trim()).to.equal('Jump to latest');
    expect(pill.hasAttribute('aria-label')).to.equal(false);
    expect(pill.querySelectorAll('svg')).to.have.lengthOf(0);
  });

  it('keeps the localized icon button action, unread description, and keyboard focus repair', async () => {
    const viewport = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport
        follow="false"
        jump-icon-only
        unread-start-index="8"
        style="block-size:100px"
        .strings=${{ jumpToLatest: 'Go to the end' }}
      >
        ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
      </lr-chat-viewport>
    `);
    const pill = viewport.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-pill"]')!;
    expect(pill.textContent?.trim()).to.equal('');
    expect(pill.getAttribute('aria-label')).to.equal('Go to the end');
    expect(pill.getAttribute('aria-description')).to.equal('2 new messages');
    expect(pill.querySelector('svg')?.getAttribute('aria-hidden')).to.equal('true');
    const rect = pill.getBoundingClientRect();
    expect(rect.width).to.be.closeTo(rect.height, 0.1);
    expect(rect.width).to.be.at.least(parseFloat(getComputedStyle(pill).minInlineSize));
    await expect(viewport).to.be.accessible();
    await focusByKeyboard(pill);
    await sendKeys({ press: 'Enter' });
    await viewport.updateComplete;
    expect(viewport.follow).to.equal(true);
    expect(viewport.shadowRoot!.activeElement?.getAttribute('part')).to.equal('scroll');
  });

  it("shows a pluralized unread count once unreadStartIndex yields a positive count", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px" unread-start-index="8"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector('[part="jump-pill"]')!;
    expect(pill.textContent).to.include("2"); // 10 total - 8 unread-start = 2 new
  });

  it("formats the unread count with the effective locale and honors a strings override", async () => {
    const el = (await fixture(html`
      <lr-chat-viewport
        lang="ar-EG"
        style="block-size:100px"
        unread-start-index="8"
        .strings=${{
          newMessagesCount: {
            one: "{count} رسالة جديدة",
            other: "{count} رسائل جديدة",
          },
        }}
      >
        ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
      </lr-chat-viewport>
    `)) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector('[part="jump-pill"]')!;
    expect(pill.textContent?.trim()).to.equal("٢ رسائل جديدة");
  });

  it("activating the pill calls scrollToBottom()", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    (
      el.shadowRoot!.querySelector('[part="jump-pill"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(el.follow).to.be.true;
  });

  it("moves focus from the disappearing jump pill to the slotted transcript scroll owner", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;

    const pill = el.shadowRoot!.querySelector(
      '[part="jump-pill"]'
    ) as HTMLButtonElement;
    pill.focus();
    pill.click();
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
      "scroll"
    );
  });

  it('repairs focus with preventScroll so smooth jump-to-bottom scroll reaches the end', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (query: string) => {
      const nativeQuery = originalMatchMedia.call(window, query);
      return new Proxy(nativeQuery, {
        get(target, property) {
          if (property === 'matches' && query === '(prefers-reduced-motion: reduce)') return false;
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
    try {
      const el = await fixture<LyraChatViewport>(
        html`<lr-chat-viewport style="block-size:120px"
          >${Array.from({ length: 40 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
        >`
      );
      await el.updateComplete;
      await nextFrame();
      const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
      scroll.dispatchEvent(new WheelEvent('wheel', { bubbles: true, composed: true }));
      scroll.scrollTop = 0;
      scroll.dispatchEvent(new Event('scroll', { bubbles: true }));
      await el.updateComplete;
      expect(el.follow).to.equal(false);

      const focusCalls: Array<readonly unknown[]> = [];
      const nativeFocus = scroll.focus.bind(scroll);
      scroll.focus = function (...args: Parameters<HTMLElement['focus']>) {
        focusCalls.push([...args]);
        return nativeFocus(...args);
      };

      const pill = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="jump-pill"]')!;
      pill.focus();
      pill.click();
      await el.updateComplete;

      expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('scroll');
      expect(focusCalls).to.deep.equal([[{ preventScroll: true }]]);
      await waitUntil(
        () => Math.abs(scroll.scrollTop + scroll.clientHeight - scroll.scrollHeight) <= 1,
        'smooth scroll reached the bottom without being aborted by focus repair',
      );
      expect(el.follow).to.equal(true);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("does not reclaim focus when a pill activation moves it to an external target", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-chat-viewport style="block-size:100px">
          ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
        </lr-chat-viewport>
        <button id="newer-chat-focus">Newer focus</button>
      </div>
    `);
    const el = wrapper.querySelector("lr-chat-viewport") as LyraChatViewport;
    const newer = wrapper.querySelector(
      "#newer-chat-focus"
    ) as HTMLButtonElement;
    el.follow = false;
    await el.updateComplete;

    const pill = el.shadowRoot!.querySelector(
      '[part="jump-pill"]'
    ) as HTMLButtonElement;
    pill.focus();
    el.addEventListener("click", () => newer.focus(), { once: true });
    pill.click();
    await el.updateComplete;

    expect(document.activeElement?.id).to.equal("newer-chat-focus");
  });

  it("renders the jump-pill hover state", async () => {
    const el = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport
        .follow=${false}
        style="block-size:100px; --lr-color-brand-quiet: rgb(1, 2, 3)"
      >
        ${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}
      </lr-chat-viewport>
    `);
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector<HTMLElement>('[part="jump-pill"]')!;
    try {
      await hoverUntilMatched(pill, 'the real pointer never hovered the jump pill');
      await waitUntil(
        () => getComputedStyle(pill).backgroundColor === 'rgb(1, 2, 3)',
        'the jump pill did not paint its hover fill',
      );
    } finally {
      await resetMouse();
    }
  });

  it('shows "Jump to latest" when there is no positive unread count', async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    el.follow = false;
    await el.updateComplete;
    const pill = el.shadowRoot!.querySelector('[part="jump-pill"]')!;
    expect(pill.textContent?.trim()).to.equal("Jump to latest");
  });
});

describe("unread divider (slotted mode)", () => {
  it("positions the divider above the child at unreadStartIndex", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:200px" unread-start-index="2"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const divider = el.shadowRoot!.querySelector(
      '[part="unread-divider"]'
    ) as HTMLElement;
    expect(divider != null).to.equal(true);
    expect(divider.getAttribute("aria-hidden")).to.equal("true");
    const semanticBoundary = el.querySelector(
      "[data-lr-chat-viewport-unread-boundary]"
    ) as HTMLElement;
    expect(semanticBoundary.getAttribute("role")).to.equal("separator");
    expect(semanticBoundary.getAttribute("aria-label")).to.equal(
      "New messages"
    );
    expect(semanticBoundary.nextElementSibling?.textContent?.trim()).to.equal(
      "m2"
    );
    expect(parseFloat(divider.style.top)).to.equal(80); // 2 rows * 40px
  });

  it("updates both unread-divider names after a strings override", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:200px" unread-start-index="2"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();

    const semanticBoundary = el.querySelector(
      "[data-lr-chat-viewport-unread-boundary]"
    ) as HTMLElement;
    expect(semanticBoundary.getAttribute("aria-label")).to.equal("New messages");

    el.strings = { newMessages: "Unread updates" };
    await el.updateComplete;

    const divider = el.shadowRoot!.querySelector(
      '[part="unread-divider"]'
    ) as HTMLElement;
    expect(divider.textContent?.trim()).to.equal("Unread updates");
    expect(semanticBoundary.getAttribute("aria-label")).to.equal(
      "Unread updates"
    );
  });

  it("repositions the divider for a post-mount unreadStartIndex change within a single update", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:200px" unread-start-index="1"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();

    el.unreadStartIndex = 3;
    // `updateComplete` resolves `false` exactly when a property written during the update cycle
    // scheduled *another* update -- the same condition behind Lit's dev-mode "scheduled an update
    // after an update completed" warning, which `WTR_STRICT_CONSOLE=1` (full-engine.yml) turns
    // into a thrown error that rejects this very promise. Measuring the divider's offset after
    // the commit and writing it back to reactive state is precisely that pattern, so this
    // assertion is red in both modes until the measurement moves ahead of render.
    const settledInOneUpdate = await el.updateComplete;
    expect(
      settledInOneUpdate,
      "repositioning the unread divider must not schedule a second update"
    ).to.equal(true);

    // Geometry, not just presence: [part='unread-divider'] is translateY(-50%)'d over its own
    // `top`, so its vertical center must land on the leading edge of the first unread row.
    const divider = el.shadowRoot!.querySelector(
      '[part="unread-divider"]'
    ) as HTMLElement;
    const boundary = el.querySelector(
      "[data-lr-chat-viewport-unread-boundary]"
    ) as HTMLElement;
    const firstUnread = boundary.nextElementSibling as HTMLElement;
    expect(firstUnread.textContent?.trim()).to.equal("m3");
    const dividerRect = divider.getBoundingClientRect();
    const firstUnreadRect = firstUnread.getBoundingClientRect();
    expect(
      dividerRect.top + dividerRect.height / 2,
      "the divider must render centered on the top edge of the first unread row"
    ).to.be.closeTo(firstUnreadRect.top, 1);
    expect(parseFloat(divider.style.top)).to.equal(120); // 3 rows * 40px
  });

  it("renders no divider when unreadStartIndex is null", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:200px"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.querySelector('[part="unread-divider"]') == null).to
      .be.true;
    // `null` is the one true "disabled" sentinel -- confirmed untouched by the clamping in the
    // next test, which normalizes every other (non-null) value to a safe non-negative integer.
    expect(el.unreadStartIndex).to.equal(null);
  });

  it("clamps a non-finite or negative unread-start-index to a safe non-negative index instead of silently disabling the divider", async () => {
    const negative = (await fixture(
      html`<lr-chat-viewport style="block-size:200px" unread-start-index="-3"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await negative.updateComplete;
    await nextFrame();
    const negativeDivider = negative.shadowRoot!.querySelector(
      '[part="unread-divider"]'
    ) as HTMLElement;
    expect(
      negativeDivider != null,
      "a negative index must clamp to 0, not silently disable the divider"
    ).to.equal(true);
    expect(parseFloat(negativeDivider.style.top)).to.equal(0);

    const nonFinite = (await fixture(
      html`<lr-chat-viewport
        style="block-size:200px"
        unread-start-index="not-a-number"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await nonFinite.updateComplete;
    await nextFrame();
    expect(
      nonFinite.shadowRoot!.querySelector('[part="unread-divider"]'),
      "NaN must clamp the same way as a negative index"
    ).to.exist;
  });

  it("scrollToUnread scrolls to the divider and returns true; false when unreadStartIndex is null", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:100px" unread-start-index="8"
        >${Array.from({ length: 10 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    const scroll = el.shadowRoot!.querySelector(
      '[part="scroll"]'
    ) as HTMLElement;
    scroll.scrollTop = 0;

    const result = el.scrollToUnread({ behavior: "auto" });
    await nextFrame();
    expect(result).to.be.true;
    expect(scroll.scrollTop).to.be.closeTo(320, 1); // 8 rows * 40px

    const noUnread = (await fixture(
      html`<lr-chat-viewport style="block-size:100px"
        >${row("only")}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    expect(noUnread.scrollToUnread()).to.be.false;
  });

  it("renders no divider when unreadStartIndex is beyond the available children", async () => {
    const el = (await fixture(
      html`<lr-chat-viewport style="block-size:200px" unread-start-index="50"
        >${Array.from({ length: 5 }, (_, i) => row(`m${i}`))}</lr-chat-viewport
      >`
    )) as LyraChatViewport;
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.querySelector('[part="unread-divider"]') == null).to
      .be.true;
    expect(el.querySelector("[data-lr-chat-viewport-unread-boundary]") == null)
      .to.be.true;
  });
});
