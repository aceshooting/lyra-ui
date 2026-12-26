import {
  describeBooleanToggleValidityContracts,
  recordCheckedWrites,
} from '../../../../test/contracts/boolean-toggle-validity.js';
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

describe('validationMessage localization', () => {
  it('defaults to the built-in English validationMessage for a required, unchecked control', async () => {
    const el = (await fixture(html`<lr-checkbox required>Agree</lr-checkbox>`)) as LyraCheckbox;
    expect(el.validationMessage).to.equal('Please check this box if you want to continue.');
  });

  it('localizes the validationMessage via this.localize() when .strings overrides checkboxRequired', async () => {
    const el = (await fixture(html`
      <lr-checkbox required .strings=${{ checkboxRequired: 'Veuillez cocher cette case pour continuer.' }}>
        Agree
      </lr-checkbox>
    `)) as LyraCheckbox;
    expect(el.validationMessage).to.equal('Veuillez cocher cette case pour continuer.');

    el.checked = true;
    expect(el.validationMessage).to.equal('');
  });
});

describeBooleanToggleValidityContracts({
  tagName: 'lr-checkbox',
  geometryPart: 'box',
  customErrorMessage: 'That box is spoken for',
  recheckAfterRefusedToggle: el => {
    expect(el.checkValidity(), 'still intrinsically invalid').to.be.false;
  },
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

describe("size", () => {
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

describe('checkbox lr-change-request (indeterminate and keyboard specifics)', () => {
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
    el.addEventListener('lr-change-request', (event) => {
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

  it('leaves the commit to a listener that resolves the request by writing checked itself', async () => {
    const el = (await fixture(
      html`<lr-checkbox indeterminate>Label</lr-checkbox>`
    )) as LyraCheckbox;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    el.addEventListener('lr-change-request', () => {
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
