import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-stepper.js';
import type { LyraStepper } from '../../lr-stepper.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { loopErrors, steps, stepButtons } from '../../../../test/stepper-fixtures.js';

window.addEventListener(
  "error",
  (event) => {
    if (!event.message.includes("ResizeObserver loop")) return;
    loopErrors.push(event.message);
    event.preventDefault();
    event.stopImmediatePropagation();
  },
  true
);

describe("horizontal step row overflow", () => {
  it("pairs overflow-y with overflow-x on the horizontal (default) axis to avoid a phantom vertical scrollbar", async () => {
    const el = (await fixture(
      html`<lr-stepper .steps=${steps()}></lr-stepper>`
    )) as LyraStepper;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const computed = getComputedStyle(base);
    expect(computed.overflowX).to.equal("auto");
    expect(computed.overflowY).to.equal("hidden");
  });

  it('leaves overflow-x/-y both visible under orientation="vertical", with no leftover horizontal mask', async () => {
    const el = (await fixture(
      html`<lr-stepper orientation="vertical" .steps=${steps()}></lr-stepper>`
    )) as LyraStepper;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const computed = getComputedStyle(base);
    expect(computed.overflowX).to.equal("visible");
    expect(computed.overflowY).to.equal("visible");
    const maskImage =
      computed.getPropertyValue("mask-image") ||
      computed.getPropertyValue("-webkit-mask-image");
    expect(maskImage).to.equal("none");
  });

  it("shows a mask-image edge fade on the horizontally-scrolling step row once it overflows, matching lr-tab-group/lr-segmented", async () => {
    const el = (await fixture(
      html`<lr-stepper
        style="display: block; max-inline-size: 90px"
        .steps=${steps()}
      ></lr-stepper>`
    )) as LyraStepper;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
    const computed = getComputedStyle(base);
    const maskImage =
      computed.getPropertyValue("mask-image") ||
      computed.getPropertyValue("-webkit-mask-image");
    expect(maskImage).to.not.equal("none");
    expect(maskImage).to.contain("gradient");
  });

  it("keeps the edge fade opaque when a consumer themes the shadow color translucent", async () => {
    // The regression this guards: the mask's opaque stops used to be var(--lr-color-shadow), a
    // documented consumer theming input. A mask reads alpha only, so a translucent shadow theme
    // dropped mask alpha across the whole step row rather than just its edges.
    const el = (await fixture(
      html`<lr-stepper data-lr-theme-scope
        style="display: block; max-inline-size: 90px; --lr-theme-color-shadow: rgb(0 0 0 / 0.25)"
        .steps=${steps()}
      ></lr-stepper>`
    )) as LyraStepper;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
    const computed = getComputedStyle(base);
    const maskImage =
      computed.getPropertyValue("mask-image") ||
      computed.getPropertyValue("-webkit-mask-image");
    expect(maskImage).to.contain("gradient");
    expect(maskImage).to.not.contain("0.25");
  });

  it("leaves a horizontal step row that fits completely unmasked", async () => {
    // The regression this guards: the fade used to be painted unconditionally, dimming the first
    // and last step of a row with nothing to scroll to.
    const el = (await fixture(
      html`<lr-stepper .steps=${steps()}></lr-stepper>`
    )) as LyraStepper;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
    expect(base.scrollWidth - base.clientWidth).to.be.at.most(1);
    const computed = getComputedStyle(base);
    const maskImage =
      computed.getPropertyValue("mask-image") ||
      computed.getPropertyValue("-webkit-mask-image");
    expect(maskImage).to.equal("none");
  });

  it("flips the edge fade on once a step's own content grows, without any host update or [part=\"base\"] resize/scroll", async () => {
    // The gap this guards: ScrollOverflowController's plain ResizeObserver only watches
    // [part="base"]'s own border box. A step's content (a long localized label swapped in, a web
    // font finishing its swap, an icon loading) can grow scrollWidth without base's own box
    // changing at all -- [part="base"] is a block-level flex container with no width of its own
    // (see stepper.styles.ts), so `max-inline-size` genuinely pins its own border box regardless
    // of content, unlike a shrink-to-fit `inline-flex` box that would just grow along with it.
    // `scrollbar-width: none` additionally removes the classic scrollbar's own reserved
    // block-axis space, so the fits -> overflows transition itself cannot change base's
    // clientHeight and spuriously re-trigger the existing plain ResizeObserver for an unrelated
    // reason. Leaving `scrollLeft` untouched at its default `0` avoids Chromium re-firing a
    // genuine native `scroll` event whenever an overflowing track's `scrollWidth` changes while
    // scrolled away from position `0` -- itself a real, useful side effect of this fix's new
    // scroll listener, but not the one this test targets. Growing the step via an explicit
    // flex-basis (rather than appending text, which [part="step"]'s `flex: 0 0 auto` already
    // resists but a nested label span might not) gives a deterministic box growth, matching
    // `<lr-timeline-item style="flex: 0 0 200px">` in timeline.test.ts. Setting it directly on
    // the rendered step (bypassing the `steps` property, so no Lit re-render/hostUpdated() run
    // happens either) isolates the ResizeObserver path from the synchronous hostUpdated()
    // measurement.
    const el = (await fixture(
      html`<lr-stepper
        style="display: block; max-inline-size: 280px"
        .steps=${steps()}
      ></lr-stepper>`
    )) as LyraStepper;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.style.scrollbarWidth = "none";
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
    expect(
      base.scrollWidth - base.clientWidth,
      "sanity check: the row must fit before the content grows"
    ).to.be.at.most(1);
    expect(base.hasAttribute("data-scroll-overflow")).to.be.false;

    const clientWidthBefore = base.clientWidth;
    const clientHeightBefore = base.clientHeight;

    const lastStep = stepButtons(el).at(-1)!;
    lastStep.style.flex = "0 0 400px";
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );

    expect(
      base.clientWidth,
      "sanity check: base's own inline border box must not have changed"
    ).to.equal(clientWidthBefore);
    expect(
      base.clientHeight,
      "sanity check: base's own block border box must not have changed either"
    ).to.equal(clientHeightBefore);
    expect(base.scrollLeft, "sanity check: never programmatically scrolled").to.equal(0);
    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(base.hasAttribute("data-scroll-overflow")).to.be.true;
    const computed = getComputedStyle(base);
    const maskImage =
      computed.getPropertyValue("mask-image") ||
      computed.getPropertyValue("-webkit-mask-image");
    expect(maskImage).to.contain("gradient");
  });

  it("fades only the reachable logical edge, RTL-aware, instead of dimming an edge already fully in view", async () => {
    for (const direction of ["ltr", "rtl"] as const) {
      const el = (await fixture(
        html`<lr-stepper
          dir=${direction}
          style="display: block; max-inline-size: 90px"
          .steps=${steps()}
        ></lr-stepper>`
      )) as LyraStepper;
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      );
      expect(base.scrollWidth, `${direction} sanity: must overflow`).to.be.greaterThan(
        base.clientWidth
      );
      expect(base.hasAttribute("data-scroll-start"), `${direction} initial start`).to.be
        .false;
      expect(base.hasAttribute("data-scroll-end"), `${direction} initial end`).to.be.true;

      const maximum = base.scrollWidth - base.clientWidth;
      base.scrollLeft = direction === "rtl" ? -maximum : maximum;
      base.dispatchEvent(new Event("scroll"));
      expect(base.hasAttribute("data-scroll-start"), `${direction} final start`).to.be
        .true;
      expect(base.hasAttribute("data-scroll-end"), `${direction} final end`).to.be.false;
    }
  });

  it("actually renders no mask under forced colors, in both LTR and RTL, while only one logical edge is reachable", async () => {
    // Stylesheet-text substring checks (the test above) cannot catch a specificity regression:
    // the one-sided mask rules use more attribute selectors (higher specificity) than the
    // forced-colors override's plain [data-scroll-overflow] selector, so without the
    // :where()-wrapping that keeps their specificity pinned to that baseline, the gradient mask
    // would keep winning the cascade even under forced-colors. Assert the real computed style.
    try {
      await setForcedColors("active");
      for (const direction of ["ltr", "rtl"] as const) {
        const el = (await fixture(
          html`<lr-stepper
            dir=${direction}
            style="display: block; max-inline-size: 90px"
            .steps=${steps()}
          ></lr-stepper>`
        )) as LyraStepper;
        const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        );
        expect(base.hasAttribute("data-scroll-overflow"), `${direction} sanity: overflowing`)
          .to.be.true;
        expect(base.hasAttribute("data-scroll-end"), `${direction} sanity: one-sided state`)
          .to.be.true;
        const computed = getComputedStyle(base);
        const maskImage =
          computed.getPropertyValue("mask-image") ||
          computed.getPropertyValue("-webkit-mask-image");
        expect(maskImage, `${direction} forced-colors mask`).to.equal("none");
      }
    } finally {
      await setForcedColors("none");
    }
  });
});

describe("step hover specificity", () => {
  it('the internal [part="step"]:hover rule is :where()-wrapped, so a consumer ::part(step):hover override wins without needing !important', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <style>
          lr-stepper::part(step):hover {
            background-color: rgb(7, 8, 9);
          }
        </style>
        <lr-stepper data-lr-theme-scope
          style="--lr-transition-fast: 0ms"
          .steps=${steps()}
        ></lr-stepper>
      </div>
    `);
    const el = wrapper.querySelector("lr-stepper") as LyraStepper;
    const target = stepButtons(el)[2]!;
    try {
      // A rect measured once and dispatched once can miss: a late layout settle moves the step out
      // from under the already-sent position, and a single move can lose :hover under a busy
      // multi-page run. Land the pointer until :hover really matches, then poll the paint.
      await hoverUntilMatched(target, "the consumer-overridden step never reported :hover");
      await waitUntil(
        () => getComputedStyle(target).backgroundColor === "rgb(7, 8, 9)",
        "consumer step hover background did not win"
      );
      expect(getComputedStyle(target).backgroundColor).to.equal("rgb(7, 8, 9)");
    } finally {
      await resetMouse();
    }
  });
});

describe("state-styling cssprops", () => {

  const themedSteps = () => [
    { stepId: "basics", label: "Basics", state: "completed" as const },
    { stepId: "inputs", label: "Inputs", state: "current" as const },
    { stepId: "oops", label: "Oops", state: "error" as const },
    { stepId: "review", label: "Review", state: "pending" as const },
  ];

  const overrides =
    "--lr-stepper-current-color: rgb(0, 51, 102);" +
    "--lr-stepper-current-font-weight: 900;" +
    "--lr-stepper-error-color: rgb(102, 0, 0);" +
    "--lr-stepper-current-index-bg: rgb(10, 20, 30);" +
    "--lr-stepper-current-index-color: rgb(200, 210, 220);";

  async function themed(style: string): Promise<LyraStepper> {
    const wrapper = (await fixture(
      html`<div style=${style}>
        <lr-stepper .steps=${themedSteps()}></lr-stepper>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-stepper") as LyraStepper;
    await el.updateComplete;
    return el;
  }

  function stepEl(el: LyraStepper, state: string): HTMLElement {
    return el.shadowRoot!.querySelector(
      `[part="step"][data-state="${state}"]`
    ) as HTMLElement;
  }

  it('sizes the step target and keeps its resting color independent of current and error', async () => {
    const el = await themed(overrides +
      '--lr-stepper-step-padding: 4px 9px; --lr-stepper-step-min-block-size: 44px; --lr-stepper-step-radius: 8px; --lr-stepper-step-color: rgb(1, 2, 3)');
    const pending = getComputedStyle(stepEl(el, 'pending'));
    expect([pending.padding, pending.minBlockSize, pending.borderRadius, pending.color])
      .to.deep.equal(['4px 9px', '44px', '8px', 'rgb(1, 2, 3)']);
    expect(getComputedStyle(stepEl(el, 'current')).color).to.equal('rgb(0, 51, 102)');
    expect(getComputedStyle(stepEl(el, 'error')).color).to.equal('rgb(102, 0, 0)');
  });

  it("recolors current/error steps and the current index chip from an ancestor, not a :host-declared prop", async () => {
    const el = await themed(overrides);
    const current = stepEl(el, "current");
    const error = stepEl(el, "error");
    const currentIndex = current.querySelector('[part="step-index"]')!;
    expect(getComputedStyle(current).color).to.equal("rgb(0, 51, 102)");
    // The current step's font-weight has its own dedicated cssprop, decoupled from the shared
    // --lr-font-weight-semibold token every other semibold-weighted element in the page also
    // reads -- retheming it must not repaint any of those.
    expect(getComputedStyle(current).fontWeight).to.equal("900");
    expect(getComputedStyle(error).color).to.equal("rgb(102, 0, 0)");
    expect(getComputedStyle(currentIndex).backgroundColor).to.equal(
      "rgb(10, 20, 30)"
    );
    expect(getComputedStyle(currentIndex).color).to.equal("rgb(200, 210, 220)");
  });

  it("renders byte-identically to the pre-cssprop output when the props are unset", async () => {
    const el = await themed("");
    const current = stepEl(el, "current");
    const error = stepEl(el, "error");
    const currentIndex = current.querySelector('[part="step-index"]')!;
    expect(getComputedStyle(current).color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-text)", "color")
    );
    expect(getComputedStyle(current).fontWeight).to.equal(
      resolvedInShadow(
        el,
        "font-weight: var(--lr-font-weight-semibold)",
        "font-weight"
      )
    );
    expect(getComputedStyle(error).color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-danger)", "color")
    );
    expect(getComputedStyle(currentIndex).backgroundColor).to.equal(
      resolvedInShadow(
        el,
        "background: var(--lr-color-brand)",
        "background-color"
      )
    );
    expect(getComputedStyle(currentIndex).color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-on-brand)", "color")
    );
  });

  it("inherits independent hover and active longhands from an ancestor without recoloring stateful siblings", async () => {
    const el = await themed(
      "--lr-stepper-hover-bg: rgb(1, 2, 3);" +
        "--lr-stepper-hover-color: rgb(4, 5, 6);" +
        "--lr-stepper-active-bg: rgb(7, 8, 9);" +
        "--lr-stepper-active-color: rgb(10, 11, 12);"
    );
    const hovered = stepEl(el, "completed");
    const current = stepEl(el, "current");
    const error = stepEl(el, "error");

    try {
      await hoverUntilMatched(hovered, "completed step never reported :hover");
      await waitUntil(
        () => getComputedStyle(hovered).backgroundColor === "rgb(1, 2, 3)",
        "hovered background color never eased to the configured colour"
      );
      expect(getComputedStyle(hovered).color).to.equal("rgb(4, 5, 6)");

      await sendMouse({ type: "down" });
      await waitUntil(() => getComputedStyle(hovered).backgroundColor === "rgb(7, 8, 9)", 'hovered background color never reached "rgb(7, 8, 9)"');
      expect(getComputedStyle(hovered).color).to.equal("rgb(10, 11, 12)");
      expect(getComputedStyle(current).backgroundColor).to.equal(
        "rgba(0, 0, 0, 0)"
      );
      expect(getComputedStyle(current).color).to.equal(
        resolvedInShadow(el, "color: var(--lr-color-text)", "color")
      );
      expect(getComputedStyle(error).color).to.equal(
        resolvedInShadow(el, "color: var(--lr-color-danger)", "color")
      );
    } finally {
      await resetMouse();
    }
  });

  it("retains the existing hover and active renderings when the new props are unset", async () => {
    const el = await themed("");
    const interactive = stepEl(el, "completed");

    try {
      const restingHoverBg = resolvedInShadow(
        el,
        "background: var(--lr-color-brand-quiet)",
        "background-color"
      );
      await hoverUntilMatched(interactive, "completed step never reported :hover");
      await waitUntil(
        () => getComputedStyle(interactive).backgroundColor === restingHoverBg,
        "interactive background color never eased to the default hover colour"
      );
      expect(getComputedStyle(interactive).color).to.equal(
        resolvedInShadow(el, "color: var(--lr-color-text)", "color")
      );

      await sendMouse({ type: "down" });
      await waitUntil(() => getComputedStyle(interactive).backgroundColor === resolvedInShadow( el, "background: color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))", "background-color" ), 'interactive background color never reached its pressed value');
      expect(getComputedStyle(interactive).color).to.equal(
        resolvedInShadow(el, "color: var(--lr-color-text)", "color")
      );
    } finally {
      await resetMouse();
    }
  });

  it("is accessible with the state-styling props themed", async () => {
    const el = await themed(overrides);
    await expect(el).to.be.accessible();
  });
});

/**
 * Regression: ARIA idrefs do not cross a shadow boundary -- a host-authored `aria-describedby`
 * never reached `[part="base"]`'s own `role="list"`, which is the element that actually owns the
 * accessible description.
 */
describe("lr-stepper host aria-describedby reflection", () => {
  it("merges a host-authored aria-describedby onto the base list description", async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <p id="extra-context">Extra context for the stepper.</p>
      <lr-stepper
        aria-describedby="extra-context"
        .steps=${[{ stepId: "a", label: "A", state: "current" }]}
      ></lr-stepper>
    </div>`);
    const stepper = root.querySelector("lr-stepper") as LyraStepper;
    await stepper.updateComplete;

    const base = stepper.shadowRoot!.querySelector("[part='base']") as HTMLElement & {
      ariaDescribedByElements?: Element[] | null;
    };
    const extra = root.querySelector("#extra-context") as HTMLElement;
    if (Reflect.has(base, "ariaDescribedByElements")) {
      expect(base.ariaDescribedByElements ?? [], "reflected description").to.include(extra);
    } else {
      expect(base.getAttribute("aria-describedby") ?? "", "fallback description").to.contain(
        "extra-context"
      );
    }
  });
});

/**
 * `readonly` turns the strip into a passive progress display: the steps stop being buttons
 * entirely rather than becoming disabled ones. The distinction is the whole point -- `disabled`
 * means "you may not do this", read-only means "there is nothing to do here", and a dimmed
 * progress display reads as broken rather than as informational.
 */
describe("lr-stepper read-only mode", () => {
  const mixedSteps = () => [
    { stepId: "basics", label: "Basics", state: "completed" as const },
    { stepId: "inputs", label: "Inputs", state: "current" as const },
    {
      stepId: "review",
      label: "Review",
      state: "pending" as const,
      disabled: true,
      title: "Finish Inputs first",
    },
  ];

  function stepEls(el: LyraStepper): HTMLElement[] {
    return [
      ...el.shadowRoot!.querySelectorAll('[part="step"]'),
    ] as HTMLElement[];
  }

  /** Real timers with a margined threshold -- @sinonjs/fake-timers does not work under wtr. */
  // wait-reason: negative assertion (no lr-step-select may fire for read-only steps)
  function settle(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 60));
  }

  it("renders read-only steps as non-interactive list items with no button semantics", async () => {
    const el = (await fixture(
      html`<lr-stepper readonly .steps=${mixedSteps()}></lr-stepper>`
    )) as LyraStepper;

    const rendered = stepEls(el);
    expect(rendered.length, "rendered step count").to.equal(3);
    expect(
      rendered.map((step) => step.localName),
      "read-only steps must not be buttons"
    ).to.deep.equal(["div", "div", "div"]);
    expect(
      rendered.map((step) => step.hasAttribute("tabindex")),
      "read-only steps must carry no tabindex at all"
    ).to.deep.equal([false, false, false]);
    expect(
      rendered.map((step) => step.hasAttribute("aria-disabled")),
      "a non-interactive item has no availability to report"
    ).to.deep.equal([false, false, false]);
    expect(
      el.shadowRoot!.querySelectorAll('[tabindex="0"]').length,
      "a read-only strip that fits takes no tab stop anywhere in its shadow root"
    ).to.equal(0);
    expect(
      el.shadowRoot!.querySelector("button") === null,
      "no button of any kind survives read-only"
    ).to.equal(true);
  });

  it("keeps the state glyphs, the current-step marker and the per-step title while read-only", async () => {
    const el = (await fixture(
      html`<lr-stepper readonly .steps=${mixedSteps()}></lr-stepper>`
    )) as LyraStepper;

    const rendered = stepEls(el);
    expect(
      rendered.map((step) => step.getAttribute("aria-current")),
      "the current-step marker survives"
    ).to.deep.equal(["false", "step", "false"]);
    expect(
      rendered.map((step) => step.getAttribute("data-state"))
    ).to.deep.equal(["completed", "current", "pending"]);
    expect(
      rendered[0]!.querySelector('[part="step-check"]') === null,
      "completed step keeps its checkmark glyph"
    ).to.equal(false);
    expect(
      rendered[1]!.querySelector('[part="step-index"]')?.textContent,
      "current step keeps its numbered index chip"
    ).to.equal(new Intl.NumberFormat("en").format(2));
    expect(rendered[2]!.getAttribute("title")).to.equal("Finish Inputs first");
    expect(
      el.shadowRoot!.querySelectorAll('[role="listitem"]').length,
      "each step stays a list item"
    ).to.equal(3);
  });

  it("renders read-only steps at normal opacity, including one whose data is disabled", async () => {
    const el = (await fixture(
      html`<lr-stepper readonly .steps=${mixedSteps()}></lr-stepper>`
    )) as LyraStepper;

    expect(
      stepEls(el).map((step) => getComputedStyle(step).opacity),
      "a read-only progress display is never dimmed"
    ).to.deep.equal(["1", "1", "1"]);

    // The same data without `readonly` still dims its disabled step, so the assertion above is a
    // real difference rather than a stylesheet that never dimmed anything.
    el.readonly = false;
    await el.updateComplete;
    const interactive = stepEls(el);
    expect(
      Number(getComputedStyle(interactive[2]!).opacity),
      "the interactive disabled step is still dimmed"
    ).to.be.lessThan(1);
  });

  it("withdraws the click affordance instead of showing a not-allowed cursor", async () => {
    const el = (await fixture(
      html`<lr-stepper readonly .steps=${mixedSteps()}></lr-stepper>`
    )) as LyraStepper;

    expect(
      stepEls(el).map((step) => getComputedStyle(step).cursor)
    ).to.deep.equal(["default", "default", "default"]);
  });

  it("fires no lr-step-select from a click on a read-only step", async () => {
    const el = (await fixture(
      html`<lr-stepper readonly .steps=${mixedSteps()}></lr-stepper>`
    )) as LyraStepper;
    let selections = 0;
    el.addEventListener("lr-step-select", () => {
      selections += 1;
    });

    const target = stepEls(el)[0]!;
    target.click();
    target.dispatchEvent(
      new MouseEvent("click", { bubbles: true, composed: true })
    );
    await el.updateComplete;
    await settle();

    expect(selections, "a read-only step is not selectable").to.equal(0);
  });

  it("fires no lr-step-select from Enter or Space while read-only", async () => {
    const el = (await fixture(
      html`<lr-stepper readonly .steps=${mixedSteps()}></lr-stepper>`
    )) as LyraStepper;
    let selections = 0;
    el.addEventListener("lr-step-select", () => {
      selections += 1;
    });

    const target = stepEls(el)[1]!;
    target.focus();
    expect(
      el.shadowRoot!.activeElement === null,
      "a read-only step cannot take focus"
    ).to.equal(true);

    for (const key of ["Enter", " "]) {
      target.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
      );
    }
    await el.updateComplete;
    await settle();

    expect(selections).to.equal(0);
  });

  it("moves no focus from the arrow keys while read-only, in either text direction", async () => {
    for (const direction of ["ltr", "rtl"] as const) {
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${direction}>
          <lr-stepper readonly .steps=${mixedSteps()}></lr-stepper>
        </div>
      `);
      const el = wrapper.querySelector("lr-stepper") as LyraStepper;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

      for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "Home", "End"]) {
        base.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
        );
      }
      await el.updateComplete;

      expect(
        el.shadowRoot!.activeElement === null,
        `${direction}: read-only roving navigation must not focus anything`
      ).to.equal(true);
      expect(
        el.shadowRoot!.querySelectorAll('[tabindex="0"]').length,
        `${direction}: a read-only strip that fits leaves no tab stop to rove between`
      ).to.equal(0);
    }
  });

  it("leaves the interactive contract byte-for-byte unchanged when readonly is unset", async () => {
    const el = (await fixture(
      html`<lr-stepper .steps=${mixedSteps()}></lr-stepper>`
    )) as LyraStepper;

    expect(el.readonly, "readonly defaults to false").to.equal(false);
    expect(el.hasAttribute("readonly"), "nothing reflects by default").to.equal(
      false
    );
    const rendered = stepEls(el);
    expect(rendered.map((step) => step.localName)).to.deep.equal([
      "button",
      "button",
      "button",
    ]);
    expect(
      rendered.map((step) => step.getAttribute("tabindex")),
      "the roving stop still lands on the current step"
    ).to.deep.equal(["-1", "0", "-1"]);
    expect(
      rendered.map((step) => step.getAttribute("aria-disabled"))
    ).to.deep.equal(["false", "false", "true"]);

    const selection = oneEvent(el, "lr-step-select");
    rendered[0]!.click();
    expect((await selection).detail).to.deep.equal({
      stepId: "basics",
      index: 0,
    });
  });

  it("restores button semantics and exactly one tab stop when readonly is turned back off", async () => {
    const el = (await fixture(
      html`<lr-stepper readonly .steps=${mixedSteps()}></lr-stepper>`
    )) as LyraStepper;
    expect(el.shadowRoot!.querySelectorAll('[tabindex="0"]').length).to.equal(0);

    el.readonly = false;
    await el.updateComplete;

    const rendered = stepEls(el);
    expect(rendered.map((step) => step.localName)).to.deep.equal([
      "button",
      "button",
      "button",
    ]);
    expect(
      el.shadowRoot!.querySelectorAll('[tabindex="0"]').length,
      "roving tabindex is back to exactly one stop"
    ).to.equal(1);

    const selection = oneEvent(el, "lr-step-select");
    rendered[1]!.click();
    expect((await selection).detail).to.deep.equal({
      stepId: "inputs",
      index: 1,
    });
  });

  it("keeps an all-disabled read-only strip out of the tab order without erasing its progress", async () => {
    const el = (await fixture(
      html`<lr-stepper
        readonly
        .steps=${[
          {
            stepId: "one",
            label: "One",
            state: "completed" as const,
            disabled: true,
          },
          {
            stepId: "two",
            label: "Two",
            state: "current" as const,
            disabled: true,
          },
        ]}
      ></lr-stepper>`
    )) as LyraStepper;

    const rendered = stepEls(el);
    expect(rendered.map((step) => step.getAttribute("data-state"))).to.deep.equal(
      ["completed", "current"]
    );
    expect(
      rendered.map((step) => getComputedStyle(step).opacity)
    ).to.deep.equal(["1", "1"]);
    expect(el.shadowRoot!.querySelectorAll('[tabindex="0"]').length).to.equal(0);
  });

  it("still honors the state-styling custom properties while read-only", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-stepper-current-index-bg: rgb(1, 2, 3)">
        <lr-stepper readonly .steps=${mixedSteps()}></lr-stepper>
      </div>
    `);
    const el = wrapper.querySelector("lr-stepper") as LyraStepper;
    await el.updateComplete;
    const chip = stepEls(el)[1]!.querySelector(
      '[part="step-index"]'
    ) as HTMLElement;

    expect(getComputedStyle(chip).backgroundColor).to.equal("rgb(1, 2, 3)");
  });

  it("stays read-only and step-free of tab stops across a disconnect and reconnect", async () => {
    const el = (await fixture(
      html`<lr-stepper readonly .steps=${mixedSteps()}></lr-stepper>`
    )) as LyraStepper;
    const parent = el.parentNode as ParentNode;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;

    expect(el.readonly).to.equal(true);
    expect(
      stepEls(el).map((step) => step.localName)
    ).to.deep.equal(["div", "div", "div"]);
    expect(el.shadowRoot!.querySelectorAll('[tabindex="0"]').length).to.equal(0);
  });

  it("moves focus to the list when the strip becomes read-only mid-session", async () => {
    const el = (await fixture(
      html`<lr-stepper .steps=${mixedSteps()}></lr-stepper>`
    )) as LyraStepper;
    stepEls(el)[1]!.focus();
    expect(
      el.shadowRoot!.activeElement?.getAttribute("data-step-id"),
      "the current step starts focused"
    ).to.equal("inputs");

    el.readonly = true;
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal("base");
    expect(el.shadowRoot!.querySelectorAll('[tabindex="0"]').length).to.equal(0);
  });

  it("is accessible as a populated read-only progress display", async () => {
    const el = (await fixture(
      html`<lr-stepper
        readonly
        aria-label="Onboarding progress"
        .steps=${mixedSteps()}
      ></lr-stepper>`
    )) as LyraStepper;

    await expect(el).to.be.accessible();
  });

  it("never repaints a read-only step under a real pointer, while the same data still lights up once it is interactive", async () => {
    // The load-bearing style change is narrowing the hover/active selectors to
    // `button[part="step"]` so the read-only <div> stops matching. `styles.cssText` proves only
    // that the selector was typed; this lands a real pointer and reads the rendered paint on both
    // sides of the same element, which is what a future selector regression would actually break.
    const el = (await fixture(
      html`<lr-stepper data-lr-theme-scope
        readonly
        style="--lr-transition-fast: 0ms; --lr-stepper-hover-bg: rgb(1, 2, 3)"
        .steps=${mixedSteps()}
      ></lr-stepper>`
    )) as LyraStepper;

    try {
      const readOnlyStep = stepEls(el)[0]!;
      const restingBackground = getComputedStyle(readOnlyStep).backgroundColor;
      await hoverUntilMatched(
        readOnlyStep,
        "the read-only step never reported :hover"
      );
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      );
      expect(
        getComputedStyle(readOnlyStep).backgroundColor,
        "a read-only step must not paint a hover fill"
      ).to.equal(restingBackground);
      expect(
        restingBackground,
        "sanity: the resting read-only background is the transparent default"
      ).to.equal("rgba(0, 0, 0, 0)");

      // Same element position, same pointer, same stylesheet -- only `readonly` differs, so the
      // assertion above is a real exclusion rather than a hover rule that never fires at all.
      el.readonly = false;
      await el.updateComplete;
      const interactiveStep = stepEls(el)[0]!;
      await hoverUntilMatched(
        interactiveStep,
        "the interactive step never reported :hover"
      );
      await waitUntil(
        () =>
          getComputedStyle(interactiveStep).backgroundColor === "rgb(1, 2, 3)",
        "the interactive step never painted its hover fill"
      );
    } finally {
      await resetMouse();
    }
  });
});

describe("lr-stepper host aria-labelledby reflection", () => {
  type Named = HTMLElement & { ariaLabelledByElements?: Element[] | null };
  const names = (owner: Named, id: string): boolean =>
    Reflect.has(owner, "ariaLabelledByElements")
      ? (owner.ariaLabelledByElements ?? []).some((element) => element.id === id)
      : (owner.getAttribute("aria-labelledby") ?? "").includes(id);

  it("names the list, follows later changes and a reconnect", async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <h2 id="checkout-heading">Checkout</h2>
      <h2 id="other-heading">Returns</h2>
      <lr-stepper aria-labelledby="checkout-heading" .steps=${steps()}></lr-stepper>
    </div>`);
    const stepper = root.querySelector("lr-stepper") as LyraStepper;
    await stepper.updateComplete;
    const list = () => stepper.shadowRoot!.querySelector<Named>('[role="list"]')!;
    expect(names(list(), "checkout-heading")).to.equal(true);
    await expect(stepper).to.be.accessible();

    stepper.setAttribute("aria-labelledby", "other-heading");
    await stepper.updateComplete;
    expect(names(list(), "other-heading")).to.equal(true);
    expect(names(list(), "checkout-heading")).to.equal(false);

    stepper.remove();
    expect(names(list(), "other-heading")).to.equal(false);
    root.append(stepper);
    await stepper.updateComplete;
    expect(names(list(), "other-heading")).to.equal(true);

    stepper.removeAttribute("aria-labelledby");
    await stepper.updateComplete;
    expect(names(list(), "other-heading")).to.equal(false);
  });

  it("names the group or navigation landmark around lr-step children", async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <h2 id="child-heading">Checkout</h2>
      <lr-stepper aria-labelledby="child-heading"><lr-step label="A"></lr-step><lr-step label="B"></lr-step></lr-stepper>
    </div>`);
    const stepper = root.querySelector("lr-stepper") as LyraStepper;
    await stepper.updateComplete;
    const owner = () => stepper.shadowRoot!.querySelector<Named>('[part="stepper"]')!;
    expect(owner().localName).to.equal("div");
    expect(names(owner(), "child-heading")).to.equal(true);
    expect(names(stepper.shadowRoot!.querySelector<Named>('[role="list"]')!, "child-heading")).to.equal(false);
    stepper.clickable = true;
    await stepper.updateComplete;
    expect(owner().localName).to.equal("nav");
    expect(names(owner(), "child-heading")).to.equal(true);
  });
});
