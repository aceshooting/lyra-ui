import { withUnavailableInternals } from '../../../../test/contracts/form-lifecycle.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-checkbox.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf as centerOf } from '../../../../test/geometry.js';

describe("aria-describedby forwarding", () => {
  it('resolves host description ids onto the inner role="checkbox" element', async () => {
    const el = (await fixture(html`
      <div>
        <span id="description"
          >This option is unavailable during maintenance.</span
        >
        <lr-checkbox aria-describedby="description">Advanced mode</lr-checkbox>
      </div>
    `)) as HTMLElement;
    const checkbox = el.querySelector("lr-checkbox") as LyraCheckbox;
    const description = el.querySelector("#description")!;
    const base = checkbox.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement & {
      ariaDescribedByElements?: Element[];
    };
    if (Reflect.has(base, "ariaDescribedByElements")) {
      expect(base.ariaDescribedByElements?.length).to.equal(1);
      expect(base.ariaDescribedByElements?.[0] === description).to.equal(true);
      expect(base.getAttribute("aria-describedby")).to.equal("");
    } else {
      expect(base.getAttribute("aria-describedby")).to.equal("description");
    }
  });

  it("updates forwarding when the host description attribute is added, changed, or removed", async () => {
    const wrapper = await fixture(html`
      <div>
        <span id="first-description">First description</span>
        <span id="second-description">Second description</span>
        <lr-checkbox>Advanced mode</lr-checkbox>
      </div>
    `);
    const checkbox = wrapper.querySelector("lr-checkbox") as LyraCheckbox;
    const first = wrapper.querySelector("#first-description")!;
    const second = wrapper.querySelector("#second-description")!;
    const base = checkbox.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement & {
      ariaDescribedByElements?: Element[];
    };
    expect(base.hasAttribute("aria-describedby")).to.be.false;

    checkbox.setAttribute("aria-describedby", "first-description");
    await checkbox.updateComplete;
    if (Reflect.has(base, "ariaDescribedByElements")) {
      expect(base.ariaDescribedByElements?.length).to.equal(1);
      expect(base.ariaDescribedByElements?.[0] === first).to.equal(true);
    } else {
      expect(base.getAttribute("aria-describedby")).to.equal(
        "first-description"
      );
    }

    checkbox.setAttribute("aria-describedby", "second-description");
    await checkbox.updateComplete;
    if (Reflect.has(base, "ariaDescribedByElements")) {
      expect(base.ariaDescribedByElements?.length).to.equal(1);
      expect(base.ariaDescribedByElements?.[0] === second).to.equal(true);
    } else {
      expect(base.getAttribute("aria-describedby")).to.equal(
        "second-description"
      );
    }

    checkbox.removeAttribute("aria-describedby");
    await checkbox.updateComplete;
    if (Reflect.has(base, "ariaDescribedByElements")) {
      expect(base.ariaDescribedByElements?.length ?? 0).to.equal(0);
    } else {
      expect(base.hasAttribute("aria-describedby")).to.be.false;
    }
  });
});

describe("indeterminate", () => {
  it('reflects aria-checked="mixed" regardless of the underlying checked value', async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(base.getAttribute("aria-checked")).to.equal("mixed");

    el.checked = true;
    await el.updateComplete;
    expect(
      base.getAttribute("aria-checked"),
      "indeterminate still wins over checked"
    ).to.equal("mixed");
  });

  it("does not itself affect the checked value", async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    expect(el.checked).to.be.false;
  });

  it("is cleared by a user toggle (click), matching native input semantics", async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    setTimeout(() => base.click());
    await oneEvent(el, "lr-change");
    expect(el.indeterminate).to.be.false;
    expect(el.checked).to.be.true;
  });

  it("is cleared by a user toggle (keyboard)", async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    setTimeout(() =>
      base.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: " ",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    await oneEvent(el, "lr-change");
    expect(el.indeterminate).to.be.false;
  });

  it("is not cleared by a programmatic checked assignment", async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    el.checked = true;
    await el.updateComplete;
    expect(el.indeterminate).to.be.true;
  });
});

describe("validity styling", () => {
  it("does not reflect aria-invalid/data-invalid before the control has been touched", async () => {
    const el = (await fixture(
      html`<lr-checkbox required>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(base.getAttribute("aria-invalid")).to.equal("false");
    expect(el.hasAttribute("data-invalid")).to.be.false;
  });

  it("reflects aria-invalid and data-invalid once a required, unchecked control is blurred", async () => {
    const el = (await fixture(
      html`<lr-checkbox required>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    base.dispatchEvent(new FocusEvent("blur"));
    expect(el.hasAttribute("data-invalid"), "data-invalid is synchronous").to.be
      .true;
    await el.updateComplete;
    expect(base.getAttribute("aria-invalid")).to.equal("true");

    el.checked = true;
    expect(el.hasAttribute("data-invalid")).to.be.false;
    await el.updateComplete;
    expect(base.getAttribute("aria-invalid")).to.equal("false");
  });

  it("never reflects aria-invalid/data-invalid on a non-required, touched control", async () => {
    const el = (await fixture(
      html`<lr-checkbox>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    base.dispatchEvent(new FocusEvent("blur"));
    await el.updateComplete;
    expect(base.getAttribute("aria-invalid")).to.equal("false");
    expect(el.hasAttribute("data-invalid")).to.be.false;
  });
});

describe("validationMessage localization", () => {
  it("defaults to the built-in English validationMessage for a required, unchecked control", async () => {
    const el = (await fixture(
      html`<lr-checkbox required>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    expect(el.validationMessage).to.equal(
      "Please check this box if you want to continue."
    );
  });

  it("localizes the validationMessage via this.localize() when .strings overrides checkboxRequired", async () => {
    const el = (await fixture(html`
      <lr-checkbox
        required
        .strings=${{
          checkboxRequired: "Veuillez cocher cette case pour continuer.",
        }}
        >Agree</lr-checkbox
      >
    `)) as LyraCheckbox;
    expect(el.validationMessage).to.equal(
      "Veuillez cocher cette case pour continuer."
    );

    el.checked = true;
    expect(el.validationMessage).to.equal("");
  });
});

describe("ElementInternals availability", () => {
  it("does not throw when constructed in an environment without a real ElementInternals implementation (e.g. a downstream Vitest + happy-dom suite)", () => {
    withUnavailableInternals(() => {
      let el: LyraCheckbox | undefined;
      expect(() => {
        el = document.createElement("lr-checkbox") as LyraCheckbox;
      }).to.not.throw();
      // Confirm the fallback keeps the rest of the public surface usable rather than merely
      // swallowing the constructor error.
      expect(el!.checkValidity()).to.be.true;
      expect(el!.form === null).to.equal(true);
    });
  });
});

describe("checked-state cssprop escape hatch", () => {
  // Same probe idiom as lr-source-picker's identical checked-state cssprop test: resolve a raw
  // declaration inside the same shadow root so the comparison format (rgb(...)) always matches
  // getComputedStyle's, rather than comparing a raw custom-property string against it.

  it("renders byte-identical to --lr-color-brand when --lr-checkbox-checked-bg/-border are unset", async () => {
    const el = (await fixture(
      html`<lr-checkbox checked>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    expect(getComputedStyle(box).backgroundColor).to.equal(
      resolvedInShadow(
        el,
        "background: var(--lr-color-brand)",
        "background-color"
      )
    );
    expect(getComputedStyle(box).borderTopColor).to.equal(
      resolvedInShadow(
        el,
        "border-color: var(--lr-color-brand)",
        "border-top-color"
      )
    );
  });

  it("retints just the checked/indeterminate fill through --lr-checkbox-checked-bg/-border instead of the shared --lr-color-brand token", async () => {
    const el = (await fixture(
      html`<lr-checkbox
        checked
        style="--lr-checkbox-checked-bg: rgb(1, 2, 3); --lr-checkbox-checked-border-color: rgb(4, 5, 6);"
      ></lr-checkbox>`
    )) as LyraCheckbox;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    expect(getComputedStyle(box).backgroundColor).to.equal("rgb(1, 2, 3)");
    expect(getComputedStyle(box).borderTopColor).to.equal("rgb(4, 5, 6)");
  });
});

// -- Degraded-DOM form-association fallback ---------------------------------

describe("ElementInternals fallback (lr-checkbox)", () => {
  /** Mirrors a DOM implementation without form-association support (a consumer's happy-dom/Vitest
   *  suite). `attachInternals()` is browser-only, so the component swaps in inert no-op internals
   *  rather than throwing at construction -- every member has to answer, and value changes must
   *  still work with form participation simply unavailable. */
  const withoutAttachInternals = async (
    impl: undefined | (() => never),
    assertion: (el: LyraCheckbox) => void | Promise<void>
  ): Promise<void> => {
    const proto = HTMLElement.prototype as unknown as {
      attachInternals?: unknown;
    };
    const original = proto.attachInternals;
    if (impl === undefined) delete proto.attachInternals;
    else proto.attachInternals = impl;
    try {
      const el = (await fixture(
        html`<lr-checkbox>Label</lr-checkbox>`
      )) as LyraCheckbox;
      await el.updateComplete;
      await assertion(el);
    } finally {
      proto.attachInternals = original;
    }
  };

  it("answers inertly when attachInternals is missing", async () => {
    await withoutAttachInternals(undefined, async (el) => {
      const internals = (el as unknown as { internals: ElementInternals })
        .internals;
      expect(internals.form === null).to.equal(true);
      expect(internals.willValidate).to.be.false;
      expect(internals.validationMessage).to.equal("");
      expect(internals.checkValidity()).to.be.true;
      expect(internals.reportValidity()).to.be.true;
      expect(() => internals.setFormValue("x")).to.not.throw();
      expect(() => internals.setValidity({}, "")).to.not.throw();
      el.checked = true;
      await el.updateComplete;
    });
  });

  it("answers inertly when attachInternals throws", async () => {
    await withoutAttachInternals(
      () => {
        throw new DOMException("unsupported");
      },
      (el) => {
        const internals = (el as unknown as { internals: ElementInternals })
          .internals;
        expect(internals.willValidate).to.be.false;
        expect(internals.reportValidity()).to.be.true;
        expect(internals.checkValidity()).to.be.true;
      }
    );
  });
});

describe("size", () => {
  async function boxOf(markup: unknown): Promise<DOMRect> {
    const el = (await fixture(markup as never)) as LyraCheckbox;
    await el.updateComplete;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    return box.getBoundingClientRect();
  }

  it('defaults to the "m" tier and reflects it', async () => {
    const el = (await fixture(
      html`<lr-checkbox>Label</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    expect(el.size).to.equal("m");
    expect(el.getAttribute("size")).to.equal("m");
  });

  it('grows the rendered box from size="s" to size="l"', async () => {
    const small = await boxOf(html`<lr-checkbox size="s">Label</lr-checkbox>`);
    const large = await boxOf(html`<lr-checkbox size="l">Label</lr-checkbox>`);
    expect(large.width).to.be.greaterThan(small.width);
    expect(large.height).to.be.greaterThan(small.height);
  });

  it("keeps a label-less compact checkbox on the shared minimum target floor", async () => {
    for (const size of ["2xs", "xs", "s", "m", "l", "xl"] as const) {
      const el = (await fixture(
        html`<lr-checkbox size=${size} aria-label="Accept terms"></lr-checkbox>`
      )) as LyraCheckbox;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
      const label = el.shadowRoot!.querySelector(
        '[part="label"]'
      ) as HTMLElement;
      const targetRect = base.getBoundingClientRect();
      const boxRect = box.getBoundingClientRect();

      expect(label.hidden, `${size} label remains absent`).to.be.true;
      expect(targetRect.width, `${size} compact target width`).to.be.at.least(
        36
      );
      expect(targetRect.height, `${size} compact target height`).to.be.at.least(
        36
      );
      expect(
        boxRect.width,
        `${size} visible box remains tier-sized`
      ).to.be.lessThan(40);
      expect(
        boxRect.height,
        `${size} visible box remains tier-sized`
      ).to.be.lessThan(40);
    }
  });

  it('renders "small"/"large" at the same geometry as "s"/"l"', async () => {
    const s = await boxOf(html`<lr-checkbox size="s">Label</lr-checkbox>`);
    const small = await boxOf(
      html`<lr-checkbox size="small">Label</lr-checkbox>`
    );
    const l = await boxOf(html`<lr-checkbox size="l">Label</lr-checkbox>`);
    const large = await boxOf(
      html`<lr-checkbox size="large">Label</lr-checkbox>`
    );
    expect(small.width).to.be.closeTo(s.width, 0.5);
    expect(large.width).to.be.closeTo(l.width, 0.5);
  });

  it("keeps the rendered label indent in step with the box at every tier", async () => {
    // The published --lr-checkbox-label-indent promises "box floor + gap"; measure that the label
    // really starts there rather than trusting the declaration, and that the promise survives every
    // tier now that the box is no longer a constant.
    let previous = 0;
    for (const size of ["2xs", "xs", "s", "m", "l", "xl"] as const) {
      const el = (await fixture(
        html`<lr-checkbox size=${size}>Label</lr-checkbox>`
      )) as LyraCheckbox;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
      const label = el.shadowRoot!.querySelector(
        '[part="label"]'
      ) as HTMLElement;
      const boxWidth = box.getBoundingClientRect().width;
      const measured =
        label.getBoundingClientRect().left - base.getBoundingClientRect().left;
      const ownerWidth = base.getBoundingClientRect().width;
      const labelMargin = Number.parseFloat(
        getComputedStyle(label).marginInlineStart
      );
      expect(measured, `${size} indent`).to.be.closeTo(
        ownerWidth + labelMargin,
        0.5
      );
      expect(boxWidth, `${size} box grows with the tier`).to.be.greaterThan(
        previous
      );
      previous = boxWidth;
    }
  });

  it("is accessible at a non-default tier", async () => {
    const el = (await fixture(
      html`<lr-checkbox size="l">Label</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

// `internals.states` (CustomStateSet) reached Chromium 125 / Safari 17.4 / Firefox 126, and the
// `:state()` SELECTOR landed separately from the API. Both are guarded because the helper no-ops
// where either is missing -- an unguarded assertion fails on WebKit rather than skipping.
const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === "function";
  } catch {
    return false;
  }
})();

const supportsStateSelector = (() => {
  try {
    document.createElement("div").matches(":state(x)");
    return true;
  } catch {
    return false;
  }
})();

describe("lr-checkbox validity custom states", () => {
  it("publishes required/optional and valid/invalid from the first render", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox required>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    expect(el.matches(":state(required)"), "required").to.be.true;
    expect(el.matches(":state(optional)"), "optional").to.be.false;
    expect(el.matches(":state(invalid)"), "invalid").to.be.true;
    expect(el.matches(":state(valid)"), "valid").to.be.false;

    const optional = (await fixture(
      html`<lr-checkbox>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    await optional.updateComplete;
    expect(optional.matches(":state(optional)")).to.be.true;
    expect(optional.matches(":state(required)")).to.be.false;
    expect(optional.matches(":state(valid)")).to.be.true;
  });

  it("withholds user-valid/user-invalid until the user has actually interacted", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox required>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    expect(el.matches(":state(invalid)")).to.be.true;
    expect(
      el.matches(":state(user-invalid)"),
      "pristine required must not read as an error"
    ).to.be.false;
    expect(el.matches(":state(user-valid)")).to.be.false;

    el.click();
    await el.updateComplete;
    expect(el.checked).to.be.true;
    expect(el.matches(":state(valid)")).to.be.true;
    expect(el.matches(":state(user-valid)"), "user-valid after a real toggle")
      .to.be.true;
    expect(el.matches(":state(user-invalid)")).to.be.false;
  });

  it("counts a reportValidity() call -- what a submit attempt runs -- as interaction", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox required>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)")).to.be.false;
    el.reportValidity();
    expect(el.matches(":state(user-invalid)")).to.be.true;
  });

  it("goes pristine again after a form reset", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const form = await fixture<HTMLFormElement>(
      html`<form><lr-checkbox name="terms" required>Terms</lr-checkbox></form>`
    );
    const el = form.querySelector("lr-checkbox") as LyraCheckbox;
    await el.updateComplete;
    el.reportValidity();
    expect(el.matches(":state(user-invalid)")).to.be.true;
    form.reset();
    await el.updateComplete;
    expect(
      el.matches(":state(user-invalid)"),
      "reset returns the control to pristine"
    ).to.be.false;
    expect(
      el.matches(":state(invalid)"),
      "still intrinsically invalid, just not user-invalid"
    ).to.be.true;
  });
});

describe("lr-checkbox hover and press feedback", () => {

  it("rings the box while pressed, on top of the hover border it already carries", async () => {
    // The box's fill IS the state readout (surface unchecked, brand checked), so the pressed
    // treatment is a ring rather than a tint -- asserted on the rendered box, since a stylesheet
    // match cannot tell a ring that paints from one behind a selector that never matches.
    const el = (await fixture(
      html`<lr-checkbox data-lr-theme-scope style="--lr-transition-fast: 0s">Terms</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    const restingBorder = getComputedStyle(box).borderTopColor;
    expect(getComputedStyle(box).boxShadow, "no ring at rest").to.equal("none");
    try {
      await sendMouse({ type: "move", position: centerOf(base) });
      await waitUntil(
        () =>
          base.matches(":hover") &&
          getComputedStyle(box).borderTopColor !== restingBorder,
        "the checkbox never painted its hovered border"
      );
      expect(
        getComputedStyle(box).borderTopColor,
        "hover moves the border"
      ).to.not.equal(restingBorder);
      expect(
        getComputedStyle(box).boxShadow,
        "hover alone must not ring"
      ).to.equal("none");
      await sendMouse({ type: "down" });
      await waitUntil(
        () =>
          base.matches(":active") &&
          getComputedStyle(box).boxShadow !== "none",
        "the checkbox never painted its pressed ring"
      );
      expect(
        getComputedStyle(box).boxShadow,
        "pressed rings the box"
      ).to.not.equal("none");
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }
  });

  it("lets a consumer retint hover, press, and invalid paint independently", async () => {
    const el = (await fixture(html`
      <lr-checkbox data-lr-theme-scope
        style="--lr-transition-fast: 0s; --lr-checkbox-hover-border-color: rgb(1, 2, 3); --lr-checkbox-active-border-color: rgb(4, 5, 6); --lr-checkbox-active-ring-color: rgb(7, 8, 9);"
        >Terms</lr-checkbox
      >
    `)) as LyraCheckbox;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    try {
      await sendMouse({ type: "move", position: centerOf(base) });
      await waitUntil(
        () =>
          base.matches(":hover") &&
          getComputedStyle(box).borderTopColor === "rgb(1, 2, 3)",
        "the checkbox never painted its themed hover border"
      );
      expect(getComputedStyle(box).borderTopColor).to.equal("rgb(1, 2, 3)");
      await sendMouse({ type: "down" });
      await waitUntil(
        () =>
          base.matches(":active") &&
          getComputedStyle(box).borderTopColor === "rgb(4, 5, 6)" &&
          getComputedStyle(box).boxShadow.includes("rgb(7, 8, 9)"),
        "the checkbox never painted its themed pressed state"
      );
      expect(getComputedStyle(box).borderTopColor).to.equal("rgb(4, 5, 6)");
      expect(getComputedStyle(box).boxShadow).to.contain("rgb(7, 8, 9)");
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }

    el.style.setProperty("--lr-checkbox-invalid-border-color", "rgb(10, 11, 12)");
    el.setAttribute("data-invalid", "");
    expect(getComputedStyle(box).borderTopColor).to.equal("rgb(10, 11, 12)");
  });
});

describe("lr-checkbox setCustomValidity()", () => {
  it("blocks form submission and becomes the validationMessage", async () => {
    const form = (await fixture(html`
      <form>
        <lr-checkbox name="terms" value="yes" checked>Agree</lr-checkbox>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-checkbox") as LyraCheckbox;
    let submits = 0;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submits += 1;
    });

    form.requestSubmit();
    expect(submits, "an otherwise-valid checkbox submits").to.equal(1);

    el.setCustomValidity("That box is spoken for");
    expect(el.validationMessage).to.equal("That box is spoken for");
    expect(el.validity.customError, "customError").to.be.true;
    expect(el.checkValidity()).to.be.false;

    form.requestSubmit();
    expect(submits, "a custom error blocks submission").to.equal(1);
  });

  it("survives an intrinsic revalidation", async () => {
    const el = (await fixture(
      html`<lr-checkbox required>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    el.setCustomValidity("Server says no");
    el.checked = true; // clears valueMissing and re-runs the intrinsic recompute
    expect(el.validity.valueMissing, "valueMissing cleared").to.be.false;
    expect(el.validity.customError, "custom error survives the recompute").to.be
      .true;
    expect(el.validationMessage).to.equal("Server says no");
  });

  // Native `setCustomValidity()` is sticky: `form.reset()` restores values, never the custom
  // error, which only another `setCustomValidity('')` clears. Matching that here.
  it("keeps the custom error across a form reset", async () => {
    const form = (await fixture(
      html` <form><lr-checkbox name="terms">Agree</lr-checkbox></form> `
    )) as HTMLFormElement;
    const el = form.querySelector("lr-checkbox") as LyraCheckbox;
    el.setCustomValidity("Server says no");
    form.reset();
    await el.updateComplete;
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage).to.equal("Server says no");
  });

  it("resetValidity() restores computed validity rather than forcing the control valid", async () => {
    const el = (await fixture(
      html`<lr-checkbox required>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    el.setCustomValidity("Server says no");
    el.resetValidity();
    expect(el.validity.customError, "custom error cleared").to.be.false;
    expect(
      el.validity.valueMissing,
      "an empty custom error must not force a still-empty required control valid"
    ).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.not.equal("");
    el.checked = true;
    expect(el.checkValidity()).to.be.true;
  });

  it("drives the valid/invalid custom states", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox>Agree</lr-checkbox>`
    )) as LyraCheckbox;
    await el.updateComplete;
    expect(el.matches(":state(valid)"), "valid before").to.be.true;
    el.setCustomValidity("Server says no");
    expect(el.matches(":state(invalid)"), "invalid while a custom error is set")
      .to.be.true;
    expect(el.matches(":state(valid)")).to.be.false;
    el.setCustomValidity("");
    expect(el.matches(":state(valid)"), "valid again once cleared").to.be.true;
  });
});

/** Records every write that reaches `checked`'s own setter on one instance, then restores the
 *  prototype accessor. A veto that lets the control flip and then writes it back does so inside
 *  the same task, so Lit coalesces both writes into one render and neither the property nor the
 *  rendered `aria-checked` can tell "never flipped" from "flipped and snapped back" afterwards.
 *  The write log can. */
function recordCheckedWrites(box: LyraCheckbox): {
  writes: boolean[];
  release: () => void;
} {
  // The accessor lives on a mixin prototype, so walk the chain to the class that defines it.
  let owner = Object.getPrototypeOf(box) as object;
  while (!Object.prototype.hasOwnProperty.call(owner, 'checked')) owner = Object.getPrototypeOf(owner) as object;
  const descriptor = Object.getOwnPropertyDescriptor(owner, 'checked')!;
  const writes: boolean[] = [];
  Object.defineProperty(box, 'checked', {
    configurable: true,
    get: () => descriptor.get!.call(box) as boolean,
    set: (next: boolean) => {
      writes.push(Boolean(next));
      descriptor.set!.call(box, next);
    },
  });
  return {
    writes,
    release: () => {
      delete (box as unknown as Record<string, unknown>)['checked'];
    },
  };
}

describe('lr-checkbox-toggle-request', () => {
  it('proposes the next checked state before anything is written, then commits in the shipped event order', async () => {
    const el = (await fixture(
      html`<lr-checkbox>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const seen: Array<{
      proposed: boolean;
      liveChecked: boolean;
      liveAria: string | null;
      cancelable: boolean;
    }> = [];
    const order: string[] = [];
    el.addEventListener('lr-checkbox-toggle-request', (event) => {
      seen.push({
        proposed: (event as CustomEvent<{ checked: boolean }>).detail.checked,
        liveChecked: el.checked,
        liveAria: base.getAttribute('aria-checked'),
        cancelable: event.cancelable,
      });
      order.push(event.type);
    });
    for (const name of ['input', 'change', 'lr-input', 'lr-change'] as const) {
      el.addEventListener(name, (event) => order.push(event.type));
    }

    base.click();

    expect(seen).to.deep.equal([
      { proposed: true, liveChecked: false, liveAria: 'false', cancelable: true },
    ]);
    expect(order).to.deep.equal([
      'lr-checkbox-toggle-request',
      'input',
      'lr-input',
      'change',
      'lr-change',
    ]);
    expect(el.checked).to.be.true;
  });

  it('carries the current value in lr-checkbox-toggle-request, lr-input and lr-change detail, including a custom value', async () => {
    const el = (await fixture(
      html`<lr-checkbox value="custom-value">Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const seen: Record<string, string> = {};
    for (const name of ['lr-checkbox-toggle-request', 'lr-input', 'lr-change'] as const) {
      el.addEventListener(name, (event) => {
        seen[name] = (event as CustomEvent<{ checked: boolean; value: string }>).detail.value;
      });
    }

    base.click();
    await el.updateComplete;

    expect(seen['lr-checkbox-toggle-request']).to.equal('custom-value');
    expect(seen['lr-input']).to.equal('custom-value');
    expect(seen['lr-change']).to.equal('custom-value');
    expect(el.value).to.equal('custom-value');
  });

  it('never flips checked or aria-checked when a listener vetoes the request', async () => {
    const el = (await fixture(
      html`<lr-checkbox checked>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const spy = recordCheckedWrites(el);
    let requests = 0;
    const changes: string[] = [];
    el.addEventListener('lr-checkbox-toggle-request', (event) => {
      requests += 1;
      event.preventDefault();
    });
    for (const name of ['input', 'change', 'lr-input', 'lr-change'] as const) {
      el.addEventListener(name, (event) => changes.push(event.type));
    }

    try {
      base.click();
      await el.updateComplete;

      expect(requests, 'the veto point fired once').to.equal(1);
      expect(spy.writes, 'checked is never written at all').to.deep.equal([]);
      expect(el.checked).to.be.true;
      expect(base.getAttribute('aria-checked')).to.equal('true');
      expect(changes).to.deep.equal([]);
    } finally {
      spy.release();
    }
  });

  it('takes the same request and veto path for Space on the focused checkbox', async () => {
    const el = (await fixture(
      html`<lr-checkbox>Label</lr-checkbox>`
    )) as LyraCheckbox;
    el.focus();
    const focusedPart = (
      el.shadowRoot!.activeElement as HTMLElement | null
    )?.getAttribute('part');
    expect(focusedPart, 'the semantic checkbox owner holds focus').to.equal(
      'base checkbox'
    );

    const spy = recordCheckedWrites(el);
    let requests = 0;
    el.addEventListener('lr-checkbox-toggle-request', (event) => {
      requests += 1;
      event.preventDefault();
    });
    try {
      (el.shadowRoot!.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', {
          key: ' ',
          bubbles: true,
          cancelable: true,
        })
      );
      await el.updateComplete;

      expect(requests).to.equal(1);
      expect(spy.writes).to.deep.equal([]);
      expect(el.checked).to.be.false;
    } finally {
      spy.release();
    }
  });

  it('fires no toggle request at all while disabled', async () => {
    const el = (await fixture(
      html`<lr-checkbox disabled>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    let requests = 0;
    el.addEventListener('lr-checkbox-toggle-request', () => (requests += 1));

    base.click();
    base.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    );
    el.click();

    expect(requests).to.equal(0);
    expect(el.checked).to.be.false;
  });

  it('leaves the commit to a listener that resolves the request by writing checked itself', async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    el.addEventListener('lr-checkbox-toggle-request', () => {
      // No preventDefault(): the listener answers by writing the value it wants, which is the
      // value the control already holds. A before/after value compare cannot see this write.
      el.checked = false;
    });

    base.click();
    await el.updateComplete;

    expect(el.checked, "the listener's own write survives").to.be.false;
    expect(
      el.indeterminate,
      'the vetoed commit never clears the mixed state either'
    ).to.be.true;
  });

  it('behaves exactly as before when nothing listens for the request', async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const order: string[] = [];
    for (const name of ['input', 'change', 'lr-input', 'lr-change'] as const) {
      el.addEventListener(name, (event) => order.push(event.type));
    }

    base.click();
    await el.updateComplete;

    expect(el.checked).to.be.true;
    expect(el.indeterminate).to.be.false;
    expect(base.getAttribute('aria-checked')).to.equal('true');
    expect(order).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  });

  it('does not mark a required checkbox interacted when the toggle is refused', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox required>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    el.addEventListener('lr-checkbox-toggle-request', (event) =>
      event.preventDefault()
    );
    await el.updateComplete;

    base.click();
    await el.updateComplete;
    // The silent query, not reportValidity(): it re-runs the reflect without itself counting as
    // interaction, which is exactly the "next reflect" that used to reveal the refused toggle.
    expect(el.checkValidity(), 'still intrinsically invalid').to.be.false;
    await el.updateComplete;

    expect(el.checked, 'the refused toggle never happened').to.be.false;
    expect(el.matches(':state(invalid)')).to.be.true;
    expect(
      el.matches(':state(user-invalid)'),
      'a refused toggle is not an interaction the user can be shown an error for'
    ).to.be.false;
    expect(el.matches(':state(user-valid)')).to.be.false;
  });

  it('marks the control interacted as soon as an allowed toggle commits', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-checkbox required>Terms</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    let requests = 0;
    el.addEventListener('lr-checkbox-toggle-request', () => (requests += 1));
    await el.updateComplete;

    base.click();
    await el.updateComplete;

    expect(requests, 'the request still fires on the allowed path').to.equal(1);
    expect(el.checked).to.be.true;
    expect(
      el.matches(':state(user-valid)'),
      'an allowed toggle still reveals validity, exactly as before'
    ).to.be.true;
  });
});

// The pointer rules outrank the checked rule, so a themed checked border used to snap back to the
// brand default under the pointer. Unset hover/active hooks now fall back to the checked border.
describe("lr-checkbox checked border under the pointer", () => {
  for (const state of ["checked", "indeterminate"] as const) {
    it(`keeps --lr-checkbox-checked-border-color while ${state} and hovered or pressed`, async () => {
      const el = (await fixture(html`
        <lr-checkbox data-lr-theme-scope
          ?checked=${state === "checked"}
          ?indeterminate=${state === "indeterminate"}
          style="--lr-transition-fast: 0s; --lr-checkbox-checked-border-color: rgb(10, 20, 30);"
          >Terms</lr-checkbox
        >
      `)) as LyraCheckbox;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
      const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
      expect(getComputedStyle(box).borderTopColor, "resting").to.equal("rgb(10, 20, 30)");
      try {
        await hoverUntilMatched(base, "the checkbox base never reported :hover");
        await waitUntil(
          () => getComputedStyle(box).borderTopColor === "rgb(10, 20, 30)",
          "hovering replaced the themed checked border"
        );
        await sendMouse({ type: "down" });
        await waitUntil(() => base.matches(":active"), "the checkbox never reported :active");
        await waitUntil(
          () => getComputedStyle(box).borderTopColor === "rgb(10, 20, 30)",
          "pressing replaced the themed checked border"
        );
      } finally {
        await sendMouse({ type: "up" });
        await resetMouse();
      }
    });
  }

  it("still lets an explicit hover hook win while checked", async () => {
    const el = (await fixture(html`
      <lr-checkbox data-lr-theme-scope
        checked
        style="--lr-transition-fast: 0s; --lr-checkbox-checked-border-color: rgb(10, 20, 30); --lr-checkbox-hover-border-color: rgb(1, 2, 3);"
        >Terms</lr-checkbox
      >
    `)) as LyraCheckbox;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const box = el.shadowRoot!.querySelector('[part~="box"]') as HTMLElement;
    try {
      await hoverUntilMatched(base, "the checkbox base never reported :hover");
      await waitUntil(
        () => getComputedStyle(box).borderTopColor === "rgb(1, 2, 3)",
        "the explicit hover hook did not apply while checked"
      );
    } finally {
      await resetMouse();
    }
  });
});
