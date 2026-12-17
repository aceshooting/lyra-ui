import { fixture, expect, oneEvent, html } from '@open-wc/testing';
import '../../lr-date-input.js';
import '../../lr-button.js';
import type { LyraDateInput } from '../../lr-date-input.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import '../../../translations/fr/forms.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fa/forms.js';
import '../../../translations/fa/shared.js';

describe("spellcheck/autocapitalize/autocorrect passthrough", () => {
  it("spellcheck defaults to true", async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    expect(input.spellcheck).to.be.true;
  });

  it("forwards spellcheck=false, autocapitalize, and autocorrect onto the native input", async () => {
    const el = (await fixture(html`
      <lr-date-input
        spellcheck="false"
        autocapitalize="off"
        autocorrect="off"
      ></lr-date-input>
    `)) as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    expect(input.spellcheck).to.be.false;
    expect(input.getAttribute("autocapitalize")).to.equal("off");
    expect(input.getAttribute("autocorrect")).to.equal("off");
  });

  it("forwards autocomplete, inputmode, and enterkeyhint onto the native input", async () => {
    const el = (await fixture(
      html`<lr-date-input
        autocomplete="bday"
        inputmode="numeric"
        enterkeyhint="next"
      ></lr-date-input>`
    )) as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    expect(input.getAttribute("autocomplete")).to.equal("bday");
    expect(input.getAttribute("inputmode")).to.equal("numeric");
    expect(input.getAttribute("enterkeyhint")).to.equal("next");
  });
});

describe("touched state under disabled-forced blur", () => {
  // Regression test: the platform itself force-blurs a focused native control when it becomes
  // `disabled` (nothing to do with custom elements) -- that is not a real user interaction, and
  // marking `touched` for it could reenter an in-flight Lit update and trip Lit's dev-mode
  // "scheduled an update after an update completed" warning. Checks the private `touched` state
  // directly (not `aria-invalid`, which can lag a render behind and give false confidence).
  it("does not mark touched from a blur caused by the control itself becoming disabled", async () => {
    const el = (await fixture(
      html`<lr-date-input required></lr-date-input>`
    )) as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    input.focus();
    expect(
      el.shadowRoot!.activeElement === input,
      "input must be focused before it is disabled"
    ).to.be.true;

    el.disabled = true;
    await el.updateComplete;

    expect(
      (el as unknown as { touched: boolean }).touched,
      "a disable-forced blur must not mark the field touched"
    ).to.be.false;
  });

  it("still marks touched from a real blur while enabled", async () => {
    const el = (await fixture(
      html`<lr-date-input required></lr-date-input>`
    )) as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    input.focus();
    input.blur();
    await el.updateComplete;

    expect(
      (el as unknown as { touched: boolean }).touched,
      "a real user-driven blur must still mark the field touched"
    ).to.be.true;
  });
});

describe("selection accessors before the internal input has rendered", () => {
  it("selectionStart/selectionEnd/selectionDirection getters all return null before the internal input exists", () => {
    const el = document.createElement("lr-date-input") as LyraDateInput;
    expect(el.selectionStart).to.equal(null);
    expect(el.selectionEnd).to.equal(null);
    expect(el.selectionDirection).to.equal(null);
  });

  it("setRangeText() no-ops when the internal input has not rendered yet", () => {
    const el = document.createElement("lr-date-input") as LyraDateInput;
    expect(() => el.setRangeText("x")).to.not.throw();
  });
});

describe("lr-date-input custom validators", () => {
  it("runs a function/object-validate validator through every result shape", async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;

    el.validators = [() => true];
    expect(el.checkValidity(), "a true result passes").to.be.true;

    el.validators = [() => "Explicit message"];
    expect(el.checkValidity()).to.be.false;
    expect(el.internals.validity.customError).to.be.true;
    expect(el.internals.validationMessage).to.equal("Explicit message");

    el.validators = [() => false];
    expect(el.checkValidity()).to.be.false;
    expect(el.internals.validity.customError).to.be.true;
    expect(el.internals.validationMessage.length).to.be.greaterThan(0);

    el.validators = [() => ({ rangeOverflow: true })];
    expect(el.checkValidity()).to.be.false;
    expect(el.internals.validity.rangeOverflow).to.be.true;

    el.validators = [
      () => {
        throw new Error("boom");
      },
    ];
    expect(el.checkValidity()).to.be.false;
    expect(el.internals.validity.customError).to.be.true;

    el.validators = [{ validate: () => "Object-shaped validator message" }];
    expect(el.checkValidity()).to.be.false;
    expect(el.internals.validationMessage).to.equal(
      "Object-shaped validator message"
    );
  });

  it("supports an object checkValidity() validator, mapping invalidKeys and revalidating through observedAttributes", async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    let allowed = false;
    el.validators = [
      {
        observedAttributes: ["data-external-flag"],
        checkValidity: () =>
          allowed
            ? { isValid: true, invalidKeys: [], message: "" }
            : {
                isValid: false,
                invalidKeys: [
                  "rangeOverflow",
                  "not-a-real-key",
                ] as unknown as Exclude<keyof ValidityState, "valid">[],
                message: "External system rejected this date",
              },
      },
    ];
    await el.updateComplete;

    expect(el.checkValidity()).to.be.false;
    expect(el.internals.validity.rangeOverflow).to.be.true;
    expect(el.internals.validationMessage).to.equal(
      "External system rejected this date"
    );

    allowed = true;
    const priv = el as unknown as { validityRevision: number };
    const revisionBefore = priv.validityRevision;
    el.setAttribute("data-external-flag", "go");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(
      priv.validityRevision,
      "the MutationObserver-driven revalidation ran"
    ).to.be.greaterThan(revisionBefore);
    expect(
      el.internals.validity.rangeOverflow,
      "revalidated without an explicit checkValidity() call"
    ).to.be.false;
  });

  it("falls back through checkValidity()'s own message to the validator's static or function message, and synthesizes customError when invalidKeys maps to nothing", async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;

    el.validators = [
      {
        checkValidity: () => ({ isValid: false, invalidKeys: [], message: "" }),
        message: "Static object message",
      },
    ];
    expect(el.checkValidity()).to.be.false;
    expect(
      el.internals.validity.customError,
      "no mapped invalidKeys synthesizes customError"
    ).to.be.true;
    expect(el.internals.validationMessage).to.equal("Static object message");

    el.validators = [
      {
        checkValidity: () => ({ isValid: false, invalidKeys: [], message: "" }),
        message: () => "Function-derived object message",
      },
    ];
    expect(el.checkValidity()).to.be.false;
    expect(el.internals.validationMessage).to.equal(
      "Function-derived object message"
    );
  });

  it("falls back to the localized default message when neither checkValidity() nor the validator supplies one", async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    el.validators = [
      {
        checkValidity: () => ({
          isValid: false,
          invalidKeys: ["customError"] as unknown as Exclude<
            keyof ValidityState,
            "valid"
          >[],
          message: "",
        }),
      },
    ];
    expect(el.checkValidity()).to.be.false;
    expect(el.internals.validity.customError).to.be.true;
    expect(el.internals.validationMessage.length).to.be.greaterThan(0);
  });

  it("ignores a validator whose observedAttributes getter throws", async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    el.validators = [
      {
        get observedAttributes(): string[] {
          throw new Error("boom");
        },
        checkValidity: () => ({ isValid: true, invalidKeys: [], message: "" }),
      },
    ];
    await el.updateComplete;
    expect(el.checkValidity()).to.be.true;
  });

  it("disconnects the MutationObserver it just created if observe() itself throws", async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    const originalObserve = MutationObserver.prototype.observe;
    const originalDisconnect = MutationObserver.prototype.disconnect;
    let disconnectCalls = 0;
    MutationObserver.prototype.observe = function () {
      throw new Error("forced failure for coverage");
    };
    MutationObserver.prototype.disconnect = function (...args: []) {
      disconnectCalls += 1;
      return originalDisconnect.apply(this, args);
    };
    try {
      el.validators = [
        {
          observedAttributes: ["data-flag"],
          checkValidity: () => ({
            isValid: true,
            invalidKeys: [],
            message: "",
          }),
        },
      ];
      await el.updateComplete;
    } finally {
      MutationObserver.prototype.observe = originalObserve;
      MutationObserver.prototype.disconnect = originalDisconnect;
    }
    expect(
      disconnectCalls,
      "a failed observe() triggers a disconnect() cleanup"
    ).to.be.greaterThan(0);
  });
});

describe("lr-date-input cross-document and reconnect listener guards", () => {
  it("a stale visibilitychange listener whose tracked reference changed underneath it no-ops", async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-14" disable-past></lr-date-input>`
    )) as LyraDateInput;
    const priv = el as unknown as {
      now: () => Date;
      visibilityListener?: () => void;
    };
    priv.now = () => new Date(2026, 6, 14, 23, 59);
    expect(el.checkValidity()).to.be.true;
    priv.now = () => new Date(2026, 6, 15, 0, 1);

    expect(priv.visibilityListener).to.be.a("function");
    priv.visibilityListener = () => {};
    el.ownerDocument.dispatchEvent(new Event("visibilitychange"));
    await el.updateComplete;
    expect(
      el.internals.validity.rangeUnderflow,
      "the stale listener does not revalidate"
    ).to.be.false;
  });

  it("a stale pointerdown listener whose tracked reference changed underneath it no-ops", async () => {
    const el = (await fixture(
      html`<lr-date-input open></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;
    const priv = el as unknown as {
      popupController: { pointer: { listener?: (e: PointerEvent) => void } };
    };
    const pointer = priv.popupController.pointer;
    expect(pointer.listener).to.be.a("function");
    const boundListener = pointer.listener;
    pointer.listener = () => {};
    try {
      document.body.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, composed: true })
      );
      expect(el.open, "the stale listener no-ops instead of hiding").to.be.true;
    } finally {
      pointer.listener = boundListener;
    }
  });

  it("a reconnect that finds the popup already open repositions it and reactivates the overlay", async () => {
    const el = (await fixture(html`
      <lr-date-input
        open
        style="--show-duration: 1ms; --hide-duration: 1ms"
      ></lr-date-input>
    `)) as LyraDateInput;
    await el.updateComplete;
    expect(el.open).to.be.true;

    el.remove();
    expect(el.open, "disconnect resets open").to.be.false;
    el.open = true; // force a still-open state going into the reconnect

    document.body.appendChild(el);
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await el.updateComplete;

    const priv = el as unknown as {
      cleanupFn?: () => void;
      overlayHandle?: unknown;
    };
    expect(priv.cleanupFn, "popup repositioned on reconnect").to.be.a(
      "function"
    );
    expect(priv.overlayHandle, "overlay reactivated on reconnect").to.exist;

    // Reconnection takes a separate overlay-activation path. Its replacement overlay must still
    // own Escape rather than leaving an open, keyboard-undismissable popup behind.
    const afterHide = oneEvent(el, "lr-after-hide");
    const escape = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    el.ownerDocument.dispatchEvent(escape);
    await afterHide;
    expect(escape.defaultPrevented).to.equal(true);
    expect(el.open).to.equal(false);

    el.remove();
  });

  // Two simultaneously open date-inputs on one document, the lower one reconnected while open so
  // its overlay entry is registered through `reconnectOpenPopup()`'s own `panel` resolver rather
  // than `updated()`'s (see the previous test). `#outside` holds focus throughout, so it is also
  // the upper popup's captured focus-return target.
  async function stackAboveReconnectedDateInput(): Promise<{
    lower: LyraDateInput;
    upper: LyraDateInput;
    outside: HTMLButtonElement;
  }> {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-date-input
          id="lower"
          style="--show-duration: 1ms; --hide-duration: 1ms"
        ></lr-date-input>
        <lr-date-input
          id="upper"
          style="--show-duration: 1ms; --hide-duration: 1ms"
        ></lr-date-input>
        <button id="outside">Outside</button>
      </div>
    `);
    const lower = wrapper.querySelector("#lower") as LyraDateInput;
    const upper = wrapper.querySelector("#upper") as LyraDateInput;
    const outside = wrapper.querySelector("#outside") as HTMLButtonElement;
    outside.focus();

    await lower.show();
    await lower.updateComplete;
    expect(lower.open).to.be.true;

    lower.remove();
    expect(lower.open, "disconnect resets open").to.be.false;
    (lower as unknown as { open: boolean }).open = true; // still-open state going into the reconnect
    wrapper.appendChild(lower);
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await lower.updateComplete;
    expect(lower.open, "lower stays open across the reconnect").to.be.true;

    await upper.show();
    await upper.updateComplete;
    expect(upper.open, "upper stacks above the already-reconnected lower").to
      .be.true;
    return { lower, upper, outside };
  }

  it("hands focus to a reconnected instance's own popup resolver when a stacked overlay above it closes while holding focus", async () => {
    // The reconnect-sourced `panel` resolver is only ever invoked by the overlay manager itself:
    // when the entry stacked above it closes while holding focus and focus cannot return to where
    // it came from, focus falls through to whichever entry is now topmost. Focus is placed inside
    // the upper popup and its captured return target is removed, so closing it must exercise the
    // reconnected resolver instead of leaving it dead code.
    const { lower, upper, outside } = await stackAboveReconnectedDateInput();
    const picker = upper.shadowRoot!.querySelector(
      "lr-date-picker"
    ) as LyraDatePicker;
    await picker.updateComplete;
    const day = picker.shadowRoot!.querySelector(
      '[part~="day"][tabindex="0"]'
    ) as HTMLButtonElement;
    day.focus();
    expect(picker.shadowRoot!.activeElement === day).to.equal(true);
    outside.remove();

    const afterHide = oneEvent(upper, "lr-after-hide");
    void upper.hide();
    await upper.updateComplete;
    await afterHide;
    expect(upper.open, "the topmost stacked instance closed").to.be.false;
    expect(
      lower.open,
      "the reconnected instance underneath is untouched"
    ).to.be.true;
    expect(
      lower.shadowRoot!.activeElement?.tagName.toLowerCase(),
      "closing the entry above hands focus into the still-open reconnected popup"
    ).to.equal("lr-date-picker");
  });

  it("leaves outside focus alone when a stacked overlay above a still-open reconnected instance closes without holding it", async () => {
    // The overlay that closes never held focus, so the shared stack must not pull focus out of
    // an unrelated control and into the popup that happens to sit beneath it.
    const { lower, upper } = await stackAboveReconnectedDateInput();

    const afterHide = oneEvent(upper, "lr-after-hide");
    void upper.hide();
    await upper.updateComplete;
    await afterHide;
    expect(upper.open, "the topmost stacked instance closed").to.be.false;
    expect(
      lower.open,
      "the reconnected instance underneath is untouched"
    ).to.be.true;
    expect(
      document.activeElement?.id ?? document.activeElement?.localName ?? "none",
      "focus stays on the unrelated control"
    ).to.equal("outside");
    expect(
      lower.shadowRoot!.activeElement === null,
      "the popup beneath does not take focus"
    ).to.equal(true);
  });

  it("adoptedCallback tears down positioning, the overlay, and cross-document listeners", async () => {
    const el = (await fixture(
      html`<lr-date-input open></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;
    const priv = el as unknown as {
      cleanupFn?: () => void;
      overlayHandle?: { deactivate: (opts: { restoreFocus: boolean }) => void };
      visibilityListener?: () => void;
      visibilityListenerDocument?: Document;
      popupController: { pointer: { document?: Document } };
      adoptedCallback(): void;
    };
    expect(priv.cleanupFn, "positioned while open").to.be.a("function");
    expect(priv.overlayHandle, "overlay active while open").to.exist;
    expect(
      priv.visibilityListenerDocument != null,
      "visibility listener bound"
    ).to.equal(true);
    expect(
      priv.popupController.pointer.document != null,
      "pointer listener bound"
    ).to.equal(true);

    const previousVisibilityListener = priv.visibilityListener;
    let deactivated = false;
    priv.overlayHandle!.deactivate = () => {
      deactivated = true;
    };

    priv.adoptedCallback();

    expect(deactivated, "the overlay handle was deactivated").to.be.true;
    expect(priv.cleanupFn, "positioning cleanup cleared").to.equal(undefined);
    expect(priv.overlayHandle, "overlay handle cleared").to.equal(undefined);
    expect(
      priv.visibilityListener !== previousVisibilityListener &&
        priv.visibilityListenerDocument === document,
      "connected adoption replaces the visibility listener on the current document"
    ).to.equal(true);
    expect(
      priv.popupController.pointer.document === undefined,
      "pointer listener unbound"
    ).to.equal(true);

    el.remove();
    priv.adoptedCallback();
    expect(
      priv.visibilityListenerDocument === undefined,
      "detached adoption leaves the visibility listener unbound"
    ).to.equal(true);
  });
});

describe('lr-date-input adornment allocation', () => {
  const part = (el: LyraDateInput, name: string) =>
    el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
  const contentWidth = (node: Element) => {
    const style = getComputedStyle(node);
    return node.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
  };
  const textWidth = (reference: Element, text: string) => {
    const style = getComputedStyle(reference);
    const probe = document.createElement('span');
    probe.textContent = text;
    probe.style.cssText = 'position: absolute; visibility: hidden; white-space: pre';
    for (const property of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing'] as const) {
      probe.style[property] = style[property];
    }
    document.body.append(probe);
    try {
      return probe.getBoundingClientRect().width;
    } finally {
      probe.remove();
    }
  };

  it('keeps a short end adornment whole while the date field shrinks first, mirrored under RTL', async () => {
    for (const direction of ['ltr', 'rtl'] as const) {
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${direction} style="inline-size: 180px">
          <lr-date-input value="2026-01-01" aria-label="Billing date"><span slot="end">UTC</span></lr-date-input>
        </div>
      `);
      const el = wrapper.querySelector('lr-date-input') as LyraDateInput;
      await el.updateComplete;
      const unit = el.querySelector('span')!;
      const end = part(el, 'end');
      const native = part(el, 'input');
      const row = part(el, 'input-wrapper');
      expect(unit.scrollWidth, `${direction}: the adornment text is clipped`).to.be.at.most(unit.clientWidth);
      expect(end.scrollWidth, `${direction}: the end part clips its adornment`).to.be.at.most(end.clientWidth);
      expect(contentWidth(native), `${direction}: the date field collapsed`).to.be.at.least(
        textWidth(native, '0000'),
      );
      expect(row.scrollWidth, `${direction}: the row overflows`).to.be.at.most(row.clientWidth);
      const endBox = end.getBoundingClientRect();
      const inputBox = native.getBoundingClientRect();
      if (direction === 'ltr') {
        expect(endBox.left, 'ltr: the adornment trails the field').to.be.at.least(inputBox.right - 0.5);
      } else {
        expect(endBox.right, 'rtl: the adornment trails the field on the left').to.be.at.most(inputBox.left + 0.5);
      }
    }
  });

  it('sizes a short adornment to its content instead of reserving 40% of a wide row', async () => {
    const el = await fixture<LyraDateInput>(html`
      <lr-date-input style="inline-size: 400px" value="2026-01-01" aria-label="Billing date"
        ><span slot="end">UTC</span></lr-date-input
      >
    `);
    const unit = el.querySelector('span')!;
    expect(part(el, 'end').getBoundingClientRect().width).to.be.closeTo(unit.getBoundingClientRect().width, 1);
  });

  it('caps a long adornment at 40% of the row', async () => {
    for (const slot of ['start', 'end'] as const) {
      const el = await fixture<LyraDateInput>(html`
        <lr-date-input style="inline-size: 240px" aria-label="Billing date"
          ><span slot=${slot}>Adornment text that is far too long.</span></lr-date-input
        >
      `);
      const row = part(el, 'input-wrapper');
      expect(part(el, slot).getBoundingClientRect().width, slot).to.be.at.most(contentWidth(row) * 0.4 + 0.5);
      expect(row.scrollWidth, `${slot}: the row overflows`).to.be.at.most(row.clientWidth);
    }
  });

  it('keeps a four-character field floor between two long adornments', async () => {
    const el = await fixture<LyraDateInput>(html`
      <lr-date-input style="inline-size: 240px" value="2026-01-01" aria-label="Billing date"
        ><span slot="start">VeryLongLeadingAdornment</span
        ><span slot="end">VeryLongTrailingAdornment</span></lr-date-input
      >
    `);
    const native = part(el, 'input');
    const row = part(el, 'input-wrapper');
    expect(native.getBoundingClientRect().width, 'the date field collapsed').to.be.at.least(
      textWidth(native, '0000') - 0.5,
    );
    expect(row.scrollWidth).to.be.at.most(row.clientWidth);
  });

  it('lets the date field of a row without adornments yield to its clear and calendar actions', async () => {
    // The field floor only protects against adornments: with none, the field is the only item that
    // can shrink, so a narrow row must still fit both fixed actions inside its border. The widths
    // clear the two actions' own minimum but not that minimum plus a 4-character floor.
    for (const width of [120, 130]) {
      for (const direction of ['ltr', 'rtl'] as const) {
        const wrapper = await fixture<HTMLElement>(html`
          <div dir=${direction} style=${`inline-size: ${width}px`}>
            <lr-date-input with-clear value="2026-01-01" aria-label="Billing date"></lr-date-input>
          </div>
        `);
        const el = wrapper.querySelector('lr-date-input') as LyraDateInput;
        await el.updateComplete;
        const row = part(el, 'input-wrapper');
        const rowBox = row.getBoundingClientRect();
        expect(row.scrollWidth, `${width}px ${direction}: the row overflows`).to.be.at.most(row.clientWidth);
        for (const action of ['clear-button', 'expand-button']) {
          const box = part(el, action).getBoundingClientRect();
          expect(box.left, `${width}px ${direction}: ${action} leaves the row`).to.be.at.least(rowBox.left - 0.5);
          expect(box.right, `${width}px ${direction}: ${action} leaves the row`).to.be.at.most(rowBox.right + 0.5);
        }
      }
    }
  });
});

describe('lr-date-input value assignment and accessor hardening', () => {
  it('discards an uncommitted typed draft when the committed value is assigned again', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-07-15"></lr-date-input>`);
    const input = el.input!;
    const shown = input.value;
    input.value = 'not a date';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    const committed = el.value;
    el.value = committed;
    expect(input.value).to.equal(shown);
    input.dispatchEvent(new FocusEvent('blur'));
    expect(el.validity.badInput).to.equal(false);
    expect(el.value).to.equal('2026-07-15');
  });

  it('reads Date setters through the native date slot, ignoring overridden instance methods', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input></lr-date-input>`);
    const hostile = (date: Date): Date => Object.assign(date, {
      getTime(): number { throw new Error('tampered'); },
      getUTCFullYear(): number { throw new Error('tampered'); },
    });
    el.valueAsLocalDate = hostile(new Date(2026, 0, 2));
    expect(el.value).to.equal('2026-01-02');
    el.valueAsUTCDate = hostile(new Date(Date.UTC(2026, 0, 3)));
    expect(el.value).to.equal('2026-01-03');
    el.mode = 'range';
    el.valueAsRange = { from: hostile(new Date(2026, 0, 9)), to: hostile(new Date(2026, 0, 5)) };
    expect(el.value).to.equal('2026-01-05/2026-01-09');
  });

  it('widens the popup for side presets only when the nested calendar can render them', async () => {
    const presets = [{ label: 'First week', start: '2026-01-01', end: '2026-01-07' }];
    const el = await fixture<LyraDateInput>(html`<lr-date-input mode="range" presets-placement="start"
      .presets=${presets} open></lr-date-input>`);
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    expect(popup.hasAttribute('data-side-presets')).to.equal(true);
    el.granularity = 'week';
    await el.updateComplete;
    expect(popup.hasAttribute('data-side-presets'), 'week ranges render no preset row').to.equal(false);
    el.granularity = 'day';
    el.presets = { length: 1 } as unknown as typeof presets;
    await el.updateComplete;
    expect(popup.hasAttribute('data-side-presets'), 'a non-array assignment renders no preset row').to.equal(false);
  });

  it('treats a whitespace-only host aria-label as absent when naming the field', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input aria-label="   "></lr-date-input>`);
    expect(el.input!.getAttribute('aria-label')).to.equal('Date');
    el.setAttribute('aria-label', 'Due date');
    await el.updateComplete;
    expect(el.input!.getAttribute('aria-label')).to.equal('Due date');
  });

  it('skips the visibility revalidation render when no constraint depends on the current day', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input value="2026-07-14"></lr-date-input>`);
    const priv = el as unknown as { validityRevision: number };
    const before = priv.validityRevision;
    el.ownerDocument.dispatchEvent(new Event('visibilitychange'));
    await el.updateComplete;
    expect(priv.validityRevision).to.equal(before);
    el.disableFuture = true;
    el.ownerDocument.dispatchEvent(new Event('visibilitychange'));
    await el.updateComplete;
    expect(priv.validityRevision).to.equal(before + 1);
  });

  it('deactivates any prior overlay handle before replacing it and rebinds observers across document adoption', async () => {
    const el = await fixture<LyraDateInput>(html`<lr-date-input open></lr-date-input>`);
    await el.updateComplete;
    const priv = el as unknown as {
      overlayHandle?: { deactivate: (opts: { restoreFocus: boolean }) => void };
      daySlotObserver?: MutationObserver;
      visibilityListenerDocument?: Document;
      adoptedCallback(): void;
      updated(changed: Map<string, unknown>): void;
    };
    let deactivated = 0;
    const originalDeactivate = priv.overlayHandle!.deactivate.bind(priv.overlayHandle);
    priv.overlayHandle!.deactivate = (opts) => {
      deactivated += 1;
      originalDeactivate(opts);
    };
    priv.updated(new Map([['open', false]]));
    expect(deactivated, 'previous overlay handle deactivated before overwrite').to.equal(1);
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const doc = frame.contentDocument!;
    doc.body.append(el);
    await el.updateComplete;
    expect(priv.visibilityListenerDocument === doc, 'visibility listener bound to adopted document').to.equal(true);
    expect(priv.daySlotObserver, 'day slot observer rebound in adopted document').to.exist;
    const prevObserver = priv.daySlotObserver;
    el.remove();
    expect(priv.daySlotObserver).to.equal(undefined);
    expect(prevObserver).to.exist;
  });
});
