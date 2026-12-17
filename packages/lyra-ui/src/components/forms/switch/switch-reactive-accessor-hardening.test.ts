import { withUnavailableInternals } from '../../../../test/contracts/form-lifecycle.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-switch.js';
import type { LyraSwitch } from '../../lr-switch.js';

describe("ElementInternals availability", () => {
  it("does not throw when constructed in an environment without a real ElementInternals implementation (e.g. a downstream Vitest + happy-dom suite)", () => {
    withUnavailableInternals(() => {
      let el: LyraSwitch | undefined;
      expect(() => {
        el = document.createElement("lr-switch") as LyraSwitch;
      }).to.not.throw();
      // Confirm the fallback keeps the rest of the public surface usable rather than merely
      // swallowing the constructor error.
      expect(el!.checkValidity()).to.be.true;
      expect(el!.form === null).to.equal(true);
    });
  });
});

describe("native form event contract", () => {
  /** Records the complete ordered native/prefixed pair a single activation produces. */
  const recordSequence = (
    el: LyraSwitch
  ): Array<{ type: string; event: Event }> => {
    const seen: Array<{ type: string; event: Event }> = [];
    for (const name of ["input", "lr-input", "change", "lr-change"]) {
      el.addEventListener(name, (event) =>
        seen.push({ type: event.type, event })
      );
    }
    return seen;
  };

  it("emits exactly one native event pair and one typed alias pair on a pointer click", async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const seen = recordSequence(el);

    base.click();
    expect(seen.map(({ type }) => type)).to.deep.equal([
      "input",
      "lr-input",
      "change",
      "lr-change",
    ]);
    const [nativeInput, aliasInput, nativeChange] = seen;
    if (!nativeInput || !aliasInput || !nativeChange) {
      throw new Error('The switch event sequence was incomplete.');
    }
    expect(nativeInput.event.constructor === Event).to.be.true;
    expect(nativeChange.event.constructor === Event).to.be.true;
    expect(nativeInput.event.target === el && nativeChange.event.target === el).to.be.true;
    expect(aliasInput.event instanceof CustomEvent).to.be.true;
    expect((aliasInput.event as CustomEvent).detail).to.deep.equal({
      checked: true,
      value: "on",
    });
    expect(el.checked).to.be.true;
  });

  it("emits input and change on Space while leaving Enter to the surrounding form", async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const seen = recordSequence(el);

    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: " ",
        bubbles: true,
        cancelable: true,
      })
    );
    expect(seen.map(({ type }) => type)).to.deep.equal([
      "input",
      "lr-input",
      "change",
      "lr-change",
    ]);

    const enter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    base.dispatchEvent(enter);
    expect(seen.map(({ type }) => type)).to.deep.equal([
      "input",
      "lr-input",
      "change",
      "lr-change",
    ]);
    expect(enter.defaultPrevented).to.be.false;
    expect(el.checked).to.be.true;
  });

  it("emits input and change from the programmatic host click() activation path", async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    const seen = recordSequence(el);

    el.click();
    expect(seen.map(({ type }) => type)).to.deep.equal([
      "input",
      "lr-input",
      "change",
      "lr-change",
    ]);
  });

  it("makes input and change bubbling, composed and non-cancelable", async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;

    const inputPromise = oneEvent(el, "input");
    el.click();
    const inputEvent = await inputPromise;
    expect(inputEvent.bubbles).to.be.true;
    expect(inputEvent.composed).to.be.true;
    expect(inputEvent.cancelable).to.be.false;

    const changePromise = oneEvent(el, "change");
    el.click();
    const changeEvent = await changePromise;
    expect(changeEvent.bubbles).to.be.true;
    expect(changeEvent.composed).to.be.true;
    expect(changeEvent.cancelable).to.be.false;
  });

  it("emits neither input nor change while disabled, nor for a programmatic .checked assignment", async () => {
    const el = (await fixture(
      html`<lr-switch disabled>Label</lr-switch>`
    )) as LyraSwitch;
    const seen = recordSequence(el);

    el.click();
    el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: " ",
        bubbles: true,
        cancelable: true,
      })
    );
    expect(seen).to.have.lengthOf(0);

    el.disabled = false;
    await el.updateComplete;
    el.checked = true;
    await el.updateComplete;
    expect(seen).to.have.lengthOf(0);
  });

  it("emits neither input nor change from form.reset() or session-state restoration", async () => {
    const form = (await fixture(html`
      <form><lr-switch name="notify" checked>Notify me</lr-switch></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-switch") as LyraSwitch;
    const seen = recordSequence(el);

    form.reset();
    el.formStateRestoreCallback("checked", "restore");
    expect(seen).to.have.lengthOf(0);
  });
});

describe("validationMessage localization", () => {
  it("defaults to the built-in English validationMessage for a required, unchecked control", async () => {
    const el = (await fixture(
      html`<lr-switch required>Agree</lr-switch>`
    )) as LyraSwitch;
    expect(el.validationMessage).to.equal("Please turn this on.");
  });

  it("localizes the validationMessage via this.localize() when .strings overrides switchRequired", async () => {
    const el = (await fixture(html`
      <lr-switch
        required
        .strings=${{ switchRequired: "Veuillez activer ceci." }}
        >Agree</lr-switch
      >
    `)) as LyraSwitch;
    expect(el.validationMessage).to.equal("Veuillez activer ceci.");

    el.checked = true;
    expect(el.validationMessage).to.equal("");
  });
});

describe("hint/error chrome", () => {
  it("renders no hint/error chrome when hint/errorText are unset (today's exact bare output)", async () => {
    const el = (await fixture(
      html`<lr-switch>Enable notifications</lr-switch>`
    )) as LyraSwitch;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(hint.hidden).to.be.true;
    expect(error.hidden).to.be.true;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(base.hasAttribute("aria-describedby")).to.be.false;
  });

  it("renders hint/errorText text and un-hides the matching parts", async () => {
    const el = (await fixture(
      html`<lr-switch hint="You can change this later" error-text="Required"
        >Enable notifications</lr-switch
      >`
    )) as LyraSwitch;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(hint.hidden).to.be.false;
    expect(hint.textContent).to.contain("You can change this later");
    expect(error.hidden).to.be.false;
    expect(error.textContent).to.contain("Required");
  });

  it("wires aria-describedby on the inner switch to the rendered error/hint ids", async () => {
    const el = (await fixture(
      html`<lr-switch hint="Hint text" error-text="Err text"
        >Enable notifications</lr-switch
      >`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(base.getAttribute("aria-describedby")).to.equal(
      "switch-error switch-hint"
    );
  });

  it("supports slotted hint/error content in place of the text props, without disturbing the default-slot label", async () => {
    const el = (await fixture(html`
      <lr-switch>
        Enable notifications
        <span slot="hint">Slotted hint</span>
        <span slot="error">Slotted error</span>
      </lr-switch>
    `)) as LyraSwitch;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
    expect(hint.hidden).to.be.false;
    expect(error.hidden).to.be.false;
    expect(label.hidden).to.be.false;
  });

  it("does not treat a slotted hint/error-only switch (no default-slot text) as having a label", async () => {
    const el = (await fixture(html`
      <lr-switch>
        <span slot="hint">Slotted hint</span>
      </lr-switch>
    `)) as LyraSwitch;
    const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
    expect(label.hidden).to.be.true;
  });
});

// -- Degraded-DOM form-association fallback ---------------------------------

describe("ElementInternals fallback (lr-switch)", () => {
  /** Mirrors a DOM implementation without form-association support (a consumer's happy-dom/Vitest
   *  suite). `attachInternals()` is browser-only, so the component swaps in inert no-op internals
   *  rather than throwing at construction -- every member has to answer, and value changes must
   *  still work with form participation simply unavailable. */
  const withoutAttachInternals = async (
    impl: undefined | (() => never),
    assertion: (el: LyraSwitch) => void | Promise<void>
  ): Promise<void> => {
    const proto = HTMLElement.prototype as unknown as {
      attachInternals?: unknown;
    };
    const original = proto.attachInternals;
    if (impl === undefined) delete proto.attachInternals;
    else proto.attachInternals = impl;
    try {
      const el = (await fixture(
        html`<lr-switch>Label</lr-switch>`
      )) as LyraSwitch;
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
  async function trackOf(markup: unknown): Promise<DOMRect> {
    const el = (await fixture(markup as never)) as LyraSwitch;
    await el.updateComplete;
    const track = el.shadowRoot!.querySelector(
      '[part~="track"]'
    ) as HTMLElement;
    return track.getBoundingClientRect();
  }

  it('defaults to the "m" tier and reflects it', async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    await el.updateComplete;
    expect(el.size).to.equal("m");
    expect(el.getAttribute("size")).to.equal("m");
  });

  it("keeps the 2xs label-less switch role owner at the shared target floor while centering the compact track", async () => {
    const el = (await fixture(
      html`<lr-switch size="2xs" aria-label="Notifications"></lr-switch>`
    )) as LyraSwitch;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const track = el.shadowRoot!.querySelector(
      '[part~="track"]'
    ) as HTMLElement;
    const baseBounds = base.getBoundingClientRect();
    const trackBounds = track.getBoundingClientRect();

    expect(base.getAttribute("role")).to.equal("switch");
    expect(baseBounds.width).to.be.at.least(36);
    expect(baseBounds.height).to.be.at.least(36);
    expect(trackBounds.width).to.be.closeTo(18, 0.5);
    expect(trackBounds.height).to.be.closeTo(10, 0.5);
    expect(trackBounds.left + trackBounds.width / 2).to.be.closeTo(
      baseBounds.left + baseBounds.width / 2,
      0.5
    );
    expect(trackBounds.top + trackBounds.height / 2).to.be.closeTo(
      baseBounds.top + baseBounds.height / 2,
      0.5
    );
  });

  it('grows the rendered track from size="s" to size="l"', async () => {
    const small = await trackOf(html`<lr-switch size="s">Label</lr-switch>`);
    const large = await trackOf(html`<lr-switch size="l">Label</lr-switch>`);
    expect(large.width).to.be.greaterThan(small.width);
    expect(large.height).to.be.greaterThan(small.height);
  });

  it('renders "small"/"large" at the same geometry as "s"/"l"', async () => {
    const s = await trackOf(html`<lr-switch size="s">Label</lr-switch>`);
    const small = await trackOf(
      html`<lr-switch size="small">Label</lr-switch>`
    );
    const l = await trackOf(html`<lr-switch size="l">Label</lr-switch>`);
    const large = await trackOf(
      html`<lr-switch size="large">Label</lr-switch>`
    );
    expect(small.width).to.be.closeTo(s.width, 0.5);
    expect(large.width).to.be.closeTo(l.width, 0.5);
  });

  it("keeps the thumb inside the track and travelling its full width at every tier", async () => {
    let previous = 0;
    for (const size of ["2xs", "xs", "s", "m", "l", "xl"] as const) {
      const el = (await fixture(
        html`<lr-switch size=${size} checked>Label</lr-switch>`
      )) as LyraSwitch;
      await el.updateComplete;
      const track = (
        el.shadowRoot!.querySelector('[part~="track"]') as HTMLElement
      ).getBoundingClientRect();
      const thumb = (
        el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement
      ).getBoundingClientRect();
      expect(thumb.height, `${size} thumb fits`).to.be.lessThan(track.height);
      expect(thumb.right, `${size} thumb stays inside`).to.be.at.most(
        track.right + 0.5
      );
      expect(
        track.width,
        `${size} track grows with the tier`
      ).to.be.greaterThan(previous);
      previous = track.width;
    }
  });

  it("is accessible at a non-default tier", async () => {
    const el = (await fixture(
      html`<lr-switch size="l">Label</lr-switch>`
    )) as LyraSwitch;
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

describe("lr-switch validity custom states", () => {
  it("publishes required/optional and valid/invalid from the first render", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-switch required>Notifications</lr-switch>`
    )) as LyraSwitch;
    await el.updateComplete;
    expect(el.matches(":state(required)"), "required").to.be.true;
    expect(el.matches(":state(optional)"), "optional").to.be.false;
    expect(el.matches(":state(invalid)"), "invalid").to.be.true;
    expect(el.matches(":state(valid)"), "valid").to.be.false;

    const optional = (await fixture(
      html`<lr-switch>Notifications</lr-switch>`
    )) as LyraSwitch;
    await optional.updateComplete;
    expect(optional.matches(":state(optional)")).to.be.true;
    expect(optional.matches(":state(valid)")).to.be.true;
  });

  it("withholds user-valid/user-invalid until the user has actually interacted", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-switch required>Notifications</lr-switch>`
    )) as LyraSwitch;
    await el.updateComplete;
    expect(
      el.matches(":state(user-invalid)"),
      "pristine required must not read as an error"
    ).to.be.false;

    el.click();
    await el.updateComplete;
    expect(el.checked).to.be.true;
    expect(el.matches(":state(valid)")).to.be.true;
    expect(el.matches(":state(user-valid)"), "user-valid after a real toggle")
      .to.be.true;
  });

  it("does not turn a disabled blur into user interaction after re-enabling", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-switch required>Notifications</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    el.disabled = true;
    base.dispatchEvent(new FocusEvent("blur"));
    el.disabled = false;
    await el.updateComplete;

    expect(
      el.matches(":state(user-invalid)"),
      "a disable-forced blur leaves the control pristine"
    ).to.be.false;
  });

  it("counts a reportValidity() call -- what a submit attempt runs -- as interaction", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-switch required>Notifications</lr-switch>`
    )) as LyraSwitch;
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)")).to.be.false;
    el.reportValidity();
    expect(el.matches(":state(user-invalid)")).to.be.true;
  });

  it("goes pristine again after a form reset", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const form = await fixture<HTMLFormElement>(
      html`<form>
        <lr-switch name="notify" required>Notifications</lr-switch>
      </form>`
    );
    const el = form.querySelector("lr-switch") as LyraSwitch;
    await el.updateComplete;
    el.reportValidity();
    expect(el.matches(":state(user-invalid)")).to.be.true;
    form.reset();
    await el.updateComplete;
    expect(
      el.matches(":state(user-invalid)"),
      "reset returns the control to pristine"
    ).to.be.false;
    expect(el.matches(":state(invalid)")).to.be.true;
  });
});

describe("lr-switch setCustomValidity()", () => {
  it("blocks form submission and becomes the validationMessage", async () => {
    const form = (await fixture(html`
      <form>
        <lr-switch name="notify" value="yes" checked>Notify me</lr-switch>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-switch") as LyraSwitch;
    let submits = 0;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submits += 1;
    });

    form.requestSubmit();
    expect(submits, "an otherwise-valid switch submits").to.equal(1);

    el.setCustomValidity("Notifications are disabled for your plan");
    expect(el.validationMessage).to.equal(
      "Notifications are disabled for your plan"
    );
    expect(el.validity.customError, "customError").to.be.true;
    expect(el.checkValidity()).to.be.false;

    form.requestSubmit();
    expect(submits, "a custom error blocks submission").to.equal(1);
  });

  it("survives an intrinsic revalidation", async () => {
    const el = (await fixture(
      html`<lr-switch required>Agree</lr-switch>`
    )) as LyraSwitch;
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
    const form = (await fixture(html`
      <form><lr-switch name="notify">Notify me</lr-switch></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-switch") as LyraSwitch;
    el.setCustomValidity("Server says no");
    form.reset();
    await el.updateComplete;
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage).to.equal("Server says no");
  });

  it("resetValidity() restores computed validity rather than forcing the control valid", async () => {
    const el = (await fixture(
      html`<lr-switch required>Agree</lr-switch>`
    )) as LyraSwitch;
    el.setCustomValidity("Server says no");
    el.resetValidity();
    expect(el.validity.customError, "custom error cleared").to.be.false;
    expect(
      el.validity.valueMissing,
      "an empty custom error must not force a still-unchecked required control valid"
    ).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.not.equal("");
    el.checked = true;
    expect(el.checkValidity()).to.be.true;
  });

  it("drives the valid/invalid custom states", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-switch>Notify me</lr-switch>`
    )) as LyraSwitch;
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

describe('reactive-accessor hardening', () => {
  it('short-circuits re-entrant defaultChecked reflection instead of re-running the attribute toggle twice', async () => {
    const el = (await fixture(html`<lr-switch></lr-switch>`)) as LyraSwitch;
    let toggleCalls = 0;
    const original = el.toggleAttribute.bind(el);
    const replacement: typeof el.toggleAttribute = (name, force) => {
      if (name === 'checked') toggleCalls += 1;
      return original(name, force);
    };
    (el as unknown as { toggleAttribute: typeof el.toggleAttribute }).toggleAttribute = replacement;
    try {
      el.defaultChecked = true;
      await el.updateComplete;
      expect(toggleCalls, 'the reentrant attributeChangedCallback must not re-run the reflection body').to.equal(1);
      expect(el.hasAttribute('checked')).to.be.true;
      expect(el.defaultChecked).to.be.true;
    } finally {
      delete (el as unknown as Record<string, unknown>)['toggleAttribute'];
    }
  });

  it('restores the unset default when name is written as null (unset-regression)', async () => {
    const el = (await fixture(html`<lr-switch name="first"></lr-switch>`)) as LyraSwitch;
    el.name = null;
    await el.updateComplete;
    expect(el.name).to.equal('');
    expect(el.hasAttribute('name')).to.be.false;
  });

  it('restores the "on" default and removes the attribute when value is written as null (unset-regression)', async () => {
    const el = (await fixture(html`<lr-switch value="custom"></lr-switch>`)) as LyraSwitch;
    expect(el.hasAttribute('value')).to.be.true;
    el.value = null;
    await el.updateComplete;
    expect(el.value).to.equal('on');
    expect(el.hasAttribute('value')).to.be.false;

    // Writing null again while the attribute is already absent must not throw or misbehave.
    el.value = null;
    await el.updateComplete;
    expect(el.hasAttribute('value')).to.be.false;
  });

  it('mounts without a MutationObserver, leaving label detection intact but unobserved', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
    try {
      // @ts-expect-error deliberately removing the global for this assertion
      delete window.MutationObserver;
      const el = (await fixture(html`<lr-switch>Enable notifications</lr-switch>`)) as LyraSwitch;
      const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
      expect(label.hidden).to.be.false;
    } finally {
      if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
    }
  });

  it('walks through an intermediate light-DOM wrapper to arm the mutation observer on a nested forwarding slot', async () => {
    const NativeMutationObserver = window.MutationObserver;
    let assigned!: Text;
    let observedAssignedText = false;
    class TrackingMutationObserver extends NativeMutationObserver {
      override observe(target: Node, options?: MutationObserverInit): void {
        if (target === assigned && options?.characterData) observedAssignedText = true;
        super.observe(target, options);
      }
    }
    const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
    Object.defineProperty(window, 'MutationObserver', { configurable: true, value: TrackingMutationObserver });
    try {
      const wrapper = (await fixture(html`<div></div>`)) as HTMLDivElement;
      assigned = wrapper.ownerDocument.createTextNode('Nested forwarded label');
      wrapper.append(assigned);
      const root = wrapper.attachShadow({ mode: 'open' });
      root.innerHTML = `
        <lr-switch>
          <div class="label-wrapper"><slot></slot></div>
        </lr-switch>
      `;
      const el = root.querySelector('lr-switch') as LyraSwitch;
      await el.updateComplete;
      expect(
        observedAssignedText,
        "the observer must reach through the wrapper div to the forwarding slot's assigned text",
      ).to.be.true;
    } finally {
      if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
    }
  });

  it("samples a forwarding slot's own fallback content before first paint when nothing is assigned to it", () => {
    const wrapper = document.createElement('div');
    document.body.append(wrapper);
    try {
      const root = wrapper.attachShadow({ mode: 'open' });
      root.innerHTML = `<lr-switch><slot>Fallback switch label</slot></lr-switch>`;
      const el = root.querySelector('lr-switch') as unknown as { hasLabelSlot: boolean };
      expect(el.hasLabelSlot, 'the fallback slot content stands in for label text before hydration/first paint').to.be.true;
    } finally {
      wrapper.remove();
    }
  });

  it('ignores a slotchange bubbling from a forwarding slot outside the default label section', async () => {
    const NativeMutationObserver = window.MutationObserver;
    let disconnects = 0;
    let labelHost: LyraSwitch | undefined;
    class TrackingMutationObserver extends NativeMutationObserver {
      private watchesLabel = false;
      override observe(target: Node, options?: MutationObserverInit): void {
        if (target === labelHost && options?.characterData && options.subtree) this.watchesLabel = true;
        super.observe(target, options);
      }
      override disconnect(): void {
        if (this.watchesLabel) disconnects += 1;
        super.disconnect();
      }
    }
    const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
    Object.defineProperty(window, 'MutationObserver', { configurable: true, value: TrackingMutationObserver });
    try {
      const wrapper = (await fixture(html`<div></div>`)) as HTMLDivElement;
      const assigned = wrapper.ownerDocument.createTextNode('Hint text');
      wrapper.append(assigned);
      const root = wrapper.attachShadow({ mode: 'open' });
      root.innerHTML = `<lr-switch><span slot="hint"><slot></slot></span></lr-switch>`;
      const el = root.querySelector('lr-switch') as LyraSwitch;
      labelHost = el;
      await waitUntil(() => el.shadowRoot?.querySelector<HTMLElement>('[part~="hint"]')?.hidden === false);
      await new Promise((resolve) => setTimeout(resolve, 0));
      await el.updateComplete;
      disconnects = 0;
      assigned.data = 'Updated hint text';
      await new Promise((resolve) => setTimeout(resolve, 0));
      await el.updateComplete;
      expect(
        disconnects,
        'a slotchange from a non-default (hint) forwarding slot must not rebind label observer targets',
      ).to.equal(0);
      el.append(document.createTextNode('Visible label'));
      await waitUntil(() => disconnects > 0);
      expect(el.shadowRoot?.querySelector<HTMLElement>('[part="label"]')?.hidden).to.equal(false);
    } finally {
      if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
    }
  });

  it('tolerates a null hint/helpText value without throwing during render (defensive ?? guard)', async () => {
    const el = (await fixture(html`<lr-switch></lr-switch>`)) as LyraSwitch;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    (el as unknown as { hint: string | null }).hint = null;
    await el.updateComplete;
    expect(hint.hasAttribute('hidden')).to.be.true;

    (el as unknown as { helpText: string | null }).helpText = null;
    await el.updateComplete;
    expect(hint.hasAttribute('hidden')).to.be.true;
  });
});

/** Records every write that reaches `checked`'s own setter on one instance, then restores the
 *  prototype accessor. A veto that lets the control flip and then writes it back does so inside
 *  the same task, so Lit coalesces both writes into one render and neither the property nor the
 *  rendered `aria-checked` can tell "never flipped" from "flipped and snapped back" afterwards.
 *  The write log can. */
function recordCheckedWrites(control: LyraSwitch): {
  writes: boolean[];
  release: () => void;
} {
  // The accessor lives on a mixin prototype, so walk the chain to the class that defines it.
  let owner = Object.getPrototypeOf(control) as object;
  while (!Object.prototype.hasOwnProperty.call(owner, 'checked')) owner = Object.getPrototypeOf(owner) as object;
  const descriptor = Object.getOwnPropertyDescriptor(owner, 'checked')!;
  const writes: boolean[] = [];
  Object.defineProperty(control, 'checked', {
    configurable: true,
    get: () => descriptor.get!.call(control) as boolean,
    set: (next: boolean) => {
      writes.push(Boolean(next));
      descriptor.set!.call(control, next);
    },
  });
  return {
    writes,
    release: () => {
      delete (control as unknown as Record<string, unknown>)['checked'];
    },
  };
}

describe('lr-switch-toggle-request', () => {
  it('proposes the next checked state before anything is written, then commits in the shipped event order', async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const seen: Array<{
      proposed: boolean;
      liveChecked: boolean;
      liveAria: string | null;
      cancelable: boolean;
    }> = [];
    const order: string[] = [];
    el.addEventListener('lr-switch-toggle-request', (event) => {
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
      'lr-switch-toggle-request',
      'input',
      'lr-input',
      'change',
      'lr-change',
    ]);
    expect(el.checked).to.be.true;
  });

  it('carries the current value in lr-switch-toggle-request, lr-input and lr-change detail, including a custom value', async () => {
    const el = (await fixture(
      html`<lr-switch value="custom-value">Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const seen: Record<string, string> = {};
    for (const name of ['lr-switch-toggle-request', 'lr-input', 'lr-change'] as const) {
      el.addEventListener(name, (event) => {
        seen[name] = (event as CustomEvent<{ checked: boolean; value: string }>).detail.value;
      });
    }

    base.click();
    await el.updateComplete;

    expect(seen['lr-switch-toggle-request']).to.equal('custom-value');
    expect(seen['lr-input']).to.equal('custom-value');
    expect(seen['lr-change']).to.equal('custom-value');
    expect(el.value).to.equal('custom-value');
  });

  it('never flips checked or aria-checked when a listener vetoes the request', async () => {
    const el = (await fixture(
      html`<lr-switch checked>Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const spy = recordCheckedWrites(el);
    let requests = 0;
    const changes: string[] = [];
    el.addEventListener('lr-switch-toggle-request', (event) => {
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

  it('takes the same request and veto path for Space and the logical arrow keys on the focused switch', async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    el.focus();
    const focusedPart = (
      el.shadowRoot!.activeElement as HTMLElement | null
    )?.getAttribute('part');
    expect(focusedPart, 'the semantic switch owner holds focus').to.equal(
      'base switch wrapper'
    );

    const spy = recordCheckedWrites(el);
    const proposals: boolean[] = [];
    el.addEventListener('lr-switch-toggle-request', (event) => {
      proposals.push((event as CustomEvent<{ checked: boolean }>).detail.checked);
      event.preventDefault();
    });
    try {
      for (const key of [' ', 'ArrowRight'] as const) {
        (el.shadowRoot!.activeElement as HTMLElement).dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
        );
      }
      await el.updateComplete;

      expect(proposals).to.deep.equal([true, true]);
      expect(spy.writes).to.deep.equal([]);
      expect(el.checked).to.be.false;
    } finally {
      spy.release();
    }
  });

  it('fires no toggle request at all while disabled', async () => {
    const el = (await fixture(
      html`<lr-switch disabled>Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    let requests = 0;
    el.addEventListener('lr-switch-toggle-request', () => (requests += 1));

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
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const changes: string[] = [];
    el.addEventListener('lr-switch-toggle-request', () => {
      // No preventDefault(): the listener answers by writing the value it wants, which is the
      // value the control already holds. A before/after value compare cannot see this write.
      el.checked = false;
    });
    el.addEventListener('lr-change', (event) => changes.push(event.type));

    base.click();
    await el.updateComplete;

    expect(el.checked, "the listener's own write survives").to.be.false;
    expect(changes, 'no settled event announces a toggle that never happened').to.deep.equal([]);
  });

  it('behaves exactly as before when nothing listens for the request', async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const order: string[] = [];
    for (const name of ['input', 'change', 'lr-input', 'lr-change'] as const) {
      el.addEventListener(name, (event) => order.push(event.type));
    }

    base.click();
    await el.updateComplete;

    expect(el.checked).to.be.true;
    expect(base.getAttribute('aria-checked')).to.equal('true');
    expect(order).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  });

  it('does not mark a required switch interacted when the toggle is refused', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-switch required>Notifications</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    el.addEventListener('lr-switch-toggle-request', (event) =>
      event.preventDefault()
    );
    await el.updateComplete;

    base.click();
    await el.updateComplete;
    // Any later reflect would reveal a stale interaction flag; `resetValidity()` runs one without
    // itself counting as interaction (unlike `reportValidity()`, which deliberately does).
    el.resetValidity();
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
      html`<lr-switch required>Notifications</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    let requests = 0;
    el.addEventListener('lr-switch-toggle-request', () => (requests += 1));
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
