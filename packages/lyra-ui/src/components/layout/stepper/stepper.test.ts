import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { layoutPassDone } from '../../../../test/layout-pass.js';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-stepper.js';
import type { LyraStepper } from '../../lr-stepper.js';
import { loopErrors, steps, installResizeObserverSpy } from '../../../../test/stepper-fixtures.js';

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

it('skips host allocation reads without a usable container orientation breakpoint', async () => {
  const spy = installResizeObserverSpy({ inert: true });
  try {
    for (const breakpoint of [undefined, 'invalid', '500'] as const) {
      const el = document.createElement('lr-stepper');
      el.steps = steps();
      el.orientationBreakpoint = breakpoint;
      if (breakpoint === '500') el.orientationBreakpointBasis = 'viewport';
      const originalRect = el.getBoundingClientRect;
      let reads = 0;
      el.getBoundingClientRect = (): DOMRect => {
        reads += 1;
        return originalRect.call(el);
      };
      try {
        document.body.append(el);
        await el.updateComplete;
        expect(reads, `unused host seed for ${String(breakpoint)}`).to.equal(0);
        el.remove();
        document.body.append(el);
        await el.updateComplete;
        expect(reads, 'reconnect also skips the unused seed').to.equal(0);
      } finally {
        el.remove();
      }
    }
  } finally {
    spy.restore();
  }
});

it('uses container width only for overflow when orientation does not consume allocation', async () => {
  const spy = installResizeObserverSpy({ inert: true });
  try {
    for (const viewport of [false, true]) {
      const el = document.createElement('lr-stepper');
      el.steps = steps();
      if (viewport) {
        el.orientationBreakpoint = '99999';
        el.orientationBreakpointBasis = 'viewport';
      }
      try {
        document.body.append(el);
        await el.updateComplete;
        const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
        const clientWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!.get!;
        const scrollWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')!.get!;
        let widthReads = 0;
        let overflowReads = 0;
        Object.defineProperties(base, {
          clientWidth: { configurable: true, get(): number { widthReads += 1; return clientWidth.call(base) as number; } },
          scrollWidth: { configurable: true, get(): number { overflowReads += 1; return scrollWidth.call(base) as number; } },
        });
        el.narrowOrientation = 'horizontal';
        el.orientation = 'vertical';
        await el.updateComplete;
        await layoutPassDone();
        expect(overflowReads, 'the independent overflow controller still measures').to.be.greaterThan(0);
        expect(widthReads, 'no extra orientation allocation read').to.equal(overflowReads);
        expect(el.effectiveOrientation).to.equal(viewport ? 'horizontal' : 'vertical');
      } finally {
        el.remove();
      }
    }
  } finally {
    spy.restore();
  }
});

it('seeds a container breakpoint assigned after connection before its first render', async () => {
  const spy = installResizeObserverSpy({ inert: true });
  const el = document.createElement('lr-stepper');
  el.style.cssText = 'display:block;inline-size:300px';
  el.steps = steps();
  try {
    document.body.append(el);
    el.orientationBreakpoint = 500;
    await el.updateComplete;
    expect(el.effectiveOrientation).to.equal('vertical');
    expect(el.getAttribute('data-effective-orientation')).to.equal('vertical');
  } finally {
    el.remove();
    spy.restore();
  }
});

/**
 * A read-only strip renders every step as a plain `<div>`, so it has no tabbable descendant at
 * all. An overflowing scroll container with nothing tabbable inside is unreachable by keyboard --
 * axe reports it as `scrollable-region-focusable` -- so `[part="base"]` takes the stop itself,
 * and only while both halves of that condition genuinely hold.
 */
describe("lr-stepper read-only scroll tab stop", () => {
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

  function baseEl(el: LyraStepper): HTMLElement {
    return el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  }

  /** Two frames, matching what the `horizontal step row overflow` suite already waits for before
   *  reading any measured overflow state. */
  function settleLayout(): Promise<void> {
    return new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
  }

  it("gives an overflowing read-only strip its own tab stop, because no step can take one", async () => {
    const el = (await fixture(
      html`<lr-stepper
        readonly
        aria-label="Onboarding progress"
        style="display: block; max-inline-size: 90px"
        .steps=${mixedSteps()}
      ></lr-stepper>`
    )) as LyraStepper;
    const base = baseEl(el);
    await settleLayout();

    expect(
      base.scrollWidth,
      "sanity: the strip must genuinely overflow"
    ).to.be.greaterThan(base.clientWidth);
    expect(
      base.getAttribute("tabindex"),
      "the scroll container takes the stop its steps no longer provide"
    ).to.equal("0");
    expect(
      [
        ...el.shadowRoot!.querySelectorAll('[part="step"]'),
      ].map((step) => step.hasAttribute("tabindex")),
      "no step takes a stop back"
    ).to.deep.equal([false, false, false]);
    expect(
      el.shadowRoot!.querySelectorAll('[tabindex="0"]').length,
      "exactly one stop, and it is the container"
    ).to.equal(1);
    expect(
      base.getAttribute("role"),
      "the list semantics are unchanged by the stop"
    ).to.equal("list");
  });

  it("leaves a read-only strip that fits entirely out of the tab order", async () => {
    const el = (await fixture(
      html`<lr-stepper readonly .steps=${mixedSteps()}></lr-stepper>`
    )) as LyraStepper;
    const base = baseEl(el);
    await settleLayout();

    expect(
      base.scrollWidth - base.clientWidth,
      "sanity: the strip must fit"
    ).to.be.at.most(1);
    expect(
      base.hasAttribute("tabindex"),
      "a strip with nothing to scroll to owes no tab stop"
    ).to.equal(false);
    expect(el.shadowRoot!.querySelectorAll('[tabindex="0"]').length).to.equal(0);
  });

  it("keeps an overflowing interactive strip's container out of the tab order, so a stepper still costs one tab", async () => {
    const el = (await fixture(
      html`<lr-stepper
        style="display: block; max-inline-size: 90px"
        .steps=${mixedSteps()}
      ></lr-stepper>`
    )) as LyraStepper;
    const base = baseEl(el);
    await settleLayout();

    expect(
      base.scrollWidth,
      "sanity: the strip must genuinely overflow"
    ).to.be.greaterThan(base.clientWidth);
    expect(
      base.hasAttribute("tabindex"),
      "the roving step already provides the one stop"
    ).to.equal(false);
    expect(
      el.shadowRoot!.querySelectorAll('[part="step"][tabindex="0"]').length,
      "the roving stop is still on a step"
    ).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[tabindex="0"]').length).to.equal(1);
  });

  it("takes no tab stop on the vertical axis, whose rules never let the strip scroll", async () => {
    const el = (await fixture(
      html`<lr-stepper
        readonly
        orientation="vertical"
        style="display: block; max-inline-size: 90px"
        .steps=${mixedSteps()}
      ></lr-stepper>`
    )) as LyraStepper;
    const base = baseEl(el);
    await settleLayout();

    expect(
      getComputedStyle(base).overflowX,
      "sanity: the vertical axis never scrolls"
    ).to.equal("visible");
    expect(base.hasAttribute("tabindex")).to.equal(false);
    expect(el.shadowRoot!.querySelectorAll('[tabindex="0"]').length).to.equal(0);
  });

  it("adds and drops the stop as the same read-only strip starts and stops overflowing, with no host update in between", async () => {
    // Drives the ScrollOverflowController's own ResizeObserver path: nothing about the component's
    // reactive state changes here, so `updated()` never runs and only the controller's onResize
    // hook can keep the stop in sync.
    const el = (await fixture(
      html`<lr-stepper
        readonly
        style="display: block; max-inline-size: 90px"
        .steps=${mixedSteps()}
      ></lr-stepper>`
    )) as LyraStepper;
    const base = baseEl(el);
    await settleLayout();
    expect(base.getAttribute("tabindex"), "starts overflowing").to.equal("0");

    el.style.maxInlineSize = "1000px";
    await waitUntil(
      () => !base.hasAttribute("tabindex"),
      "the stop was never dropped once the strip fit again"
    );
    expect(
      base.scrollWidth - base.clientWidth,
      "sanity: the strip now fits"
    ).to.be.at.most(1);

    el.style.maxInlineSize = "90px";
    await waitUntil(
      () => base.getAttribute("tabindex") === "0",
      "the stop never came back once the strip overflowed again"
    );
  });

  it("drops the stop the moment a read-only overflowing strip becomes interactive again", async () => {
    const el = (await fixture(
      html`<lr-stepper
        readonly
        style="display: block; max-inline-size: 90px"
        .steps=${mixedSteps()}
      ></lr-stepper>`
    )) as LyraStepper;
    const base = baseEl(el);
    await settleLayout();
    expect(base.getAttribute("tabindex")).to.equal("0");

    el.readonly = false;
    await el.updateComplete;

    expect(
      base.hasAttribute("tabindex"),
      "the roving step owns the stop again"
    ).to.equal(false);
    expect(
      el.shadowRoot!.querySelectorAll('[part="step"][tabindex="0"]').length
    ).to.equal(1);
  });

  it("reaches the stop by Tab and paints the shared focus ring on it", async () => {
    // Keyboard modality is what makes :focus-visible match; a bare focus() does not match it
    // reliably across engines (same reasoning details.test.ts's summary ring test records).
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="before">before</button>
        <lr-stepper data-lr-theme-scope
          readonly
          aria-label="Onboarding progress"
          style="display: block; max-inline-size: 90px; --lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(1, 2, 3); --lr-focus-ring-offset: 4px"
          .steps=${mixedSteps()}
        ></lr-stepper>
      </div>
    `);
    const el = wrapper.querySelector("lr-stepper") as LyraStepper;
    await el.updateComplete;
    const base = baseEl(el);
    await settleLayout();
    expect(base.getAttribute("tabindex"), "sanity: the stop exists").to.equal(
      "0"
    );

    wrapper.querySelector<HTMLElement>("#before")!.focus();
    await sendKeys({ press: "Tab" });
    await waitUntil(
      () => base.matches(":focus-visible"),
      "Tab never reached the read-only scroll stop"
    );

    const ring = getComputedStyle(base);
    expect(ring.outlineStyle).to.equal("solid");
    expect(ring.outlineWidth).to.equal("3px");
    expect(ring.outlineColor).to.equal("rgb(1, 2, 3)");
    expect(ring.outlineOffset).to.equal("4px");
  });

  it("is accessible as an overflowing read-only progress display", async () => {
    // The regression this guards: with every step a plain <div>, an overflowing [part="base"] had
    // zero tabbable descendants -- axe's scrollable-region-focusable violation, and a strip whose
    // off-screen steps no keyboard user could reach. A 3-step default-width fixture never
    // overflows, so it can never reproduce this.
    const el = (await fixture(
      html`<lr-stepper
        readonly
        aria-label="Onboarding progress"
        style="display: block; max-inline-size: 90px"
        .steps=${mixedSteps()}
      ></lr-stepper>`
    )) as LyraStepper;
    const base = baseEl(el);
    await settleLayout();
    expect(
      base.scrollWidth,
      "sanity: the strip must genuinely overflow"
    ).to.be.greaterThan(base.clientWidth);

    await expect(el).to.be.accessible();
  });
});

it('paints the idle index, error index and completed check from public tokens', async () => {
  const el = (await fixture(html`<lr-stepper
    .steps=${[
      { stepId: 'done', label: 'Done', state: 'completed' as const },
      { stepId: 'broken', label: 'Broken', state: 'error' as const },
      { stepId: 'next', label: 'Next', state: 'pending' as const },
    ]}
    style="--lr-stepper-check-color: rgb(1, 2, 3); --lr-stepper-error-index-bg: rgb(4, 5, 6); --lr-stepper-index-bg: rgb(7, 8, 9)"
  ></lr-stepper>`)) as LyraStepper;
  await el.updateComplete;
  const root = el.shadowRoot!;
  expect(getComputedStyle(root.querySelector('[part="step-check"]')!).color).to.equal('rgb(1, 2, 3)');
  const indices = [...root.querySelectorAll('[part="step-index"]')].map((index) => getComputedStyle(index).backgroundColor);
  expect(indices).to.deep.equal(['rgb(4, 5, 6)', 'rgb(7, 8, 9)']);
});

it('emits lr-step-change when goTo targets a step appended in the same turn as another reactive update', async () => {
  await import('../../lr-step.js');
  const el = await fixture<LyraStepper>(html`<lr-stepper linear><lr-step name="s1">One</lr-step></lr-stepper>`);
  await el.updateComplete;
  const changes: string[] = [];
  el.addEventListener('lr-step-change', (e) => changes.push(e.detail.name));

  const step2 = document.createElement('lr-step');
  step2.setAttribute('name', 's2');
  step2.textContent = 'Two';
  el.linear = false;
  el.append(step2);
  el.goTo('s2');
  await el.updateComplete;
  await Promise.resolve();
  expect(el.active).to.equal('s2');
  expect(changes).to.deep.equal(['s2']);
});

it('uses HighlightText for horizontal inset focus rings on the current step and GrayText for disabled steps under forced colors', async () => {
  const { setForcedColors } = await import('../../../../test/wtr-media.js');
  const { focusByKeyboard } = await import('../../../../test/wtr-focus.js');
  const el = await fixture<LyraStepper>(html`<lr-stepper
    data-lr-theme-scope
    style="--lr-transition-fast: 0ms"
    .steps=${[
      { stepId: 'one', label: 'One', state: 'current' as const },
      { stepId: 'two', label: 'Two', state: 'pending' as const, disabled: true },
    ]}
  ></lr-stepper>`);
  await el.updateComplete;
  const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="step"]');
  const current = buttons[0]!;
  const disabled = buttons[1]!;
  await setForcedColors('active');
  try {
    await focusByKeyboard(current);
    const probe = document.createElement('span');
    probe.style.outline = '1px solid HighlightText';
    probe.style.color = 'GrayText';
    el.parentElement!.append(probe);
    const expected = getComputedStyle(probe);
    expect(getComputedStyle(current).outlineColor).to.equal(expected.outlineColor);
    expect(getComputedStyle(disabled).color).to.equal(expected.color);
    expect(getComputedStyle(disabled).opacity).to.equal('1');
    probe.remove();
  } finally {
    await setForcedColors('none');
  }
});
