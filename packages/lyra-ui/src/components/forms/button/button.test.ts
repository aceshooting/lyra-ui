import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import "../../lr-button.js";
import type { LyraButton } from "./button.class.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { setReducedMotion } from "../../../../test/wtr-media.js";
import { sendKeys } from "@web/test-runner-commands";
import { contrastRatio, resolvedColorToken, toRgba } from '../../../../test/color-contrast.js';

describe("lr-button", () => {
  it("emits a cancelable lr-invalid alias and forwards its veto to the native invalid event", async () => {
    const el = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
    let alias: CustomEvent | undefined;
    let aliasTargetedHost = false;
    el.addEventListener("lr-invalid", (event) => {
      alias = event;
      aliasTargetedHost = event.target === el;
      event.preventDefault();
    });
    const native = new Event("invalid", { cancelable: true });

    expect(el.dispatchEvent(native)).to.equal(false);
    expect(aliasTargetedHost).to.equal(true);
    expect(alias?.bubbles && alias.composed).to.equal(true);
    expect(alias?.cancelable).to.equal(true);
    expect(alias?.defaultPrevented).to.equal(true);
    expect(native.defaultPrevented).to.equal(true);
  });

  it("defaults to neutral/accent/m/button with a slotted label", async () => {
    const el = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
    expect(el.variant).to.equal("neutral");
    expect(el.getAttribute("variant")).to.equal("neutral");
    expect(el.appearance).to.equal("accent");
    expect(el.size).to.equal("m");
    expect(el.type).to.equal("button");
    expect(el.loading).to.equal(false);
    expect(el.disabled).to.equal(false);
    const button = el.shadowRoot!.querySelector(
      'button[part~="base"]'
    ) as HTMLButtonElement;
    expect(button.type).to.equal("button");
  });

  describe('pressed property', () => {
    it('leaves the existing native button output unchanged when unset', async () => {
      const el = await fixture<LyraButton>(html`<lr-button>Save</lr-button>`);
      const button = el.shadowRoot!.querySelector('button[part~="base"]') as HTMLButtonElement;
      expect(el.pressed).to.equal(null);
      expect(el.hasAttribute('pressed')).to.equal(false);
      expect(el.hasAttribute('aria-pressed')).to.equal(false);
      expect(button.hasAttribute('aria-pressed')).to.equal(false);
      await expect(el).to.be.accessible();
    });

    it('renders true, false, and mixed on the native button without reflecting to the host', async () => {
      const el = await fixture<LyraButton>(html`<lr-button .pressed=${false}>Monthly</lr-button>`);
      const button = el.shadowRoot!.querySelector('button[part~="base"]') as HTMLButtonElement;
      expect(button.getAttribute('aria-pressed')).to.equal('false');
      expect(el.hasAttribute('pressed')).to.equal(false);
      expect(el.hasAttribute('aria-pressed')).to.equal(false);
      await expect(el).to.be.accessible();

      el.pressed = true;
      await el.updateComplete;
      expect(button.getAttribute('aria-pressed')).to.equal('true');
      expect(el.hasAttribute('aria-pressed')).to.equal(false);

      el.pressed = 'mixed';
      await el.updateComplete;
      expect(button.getAttribute('aria-pressed')).to.equal('mixed');

      el.pressed = null;
      await el.updateComplete;
      expect(button.hasAttribute('aria-pressed')).to.equal(false);
    });

    it('takes precedence over the compatibility host attribute and restores it when cleared', async () => {
      const el = await fixture<LyraButton>(html`<lr-button aria-pressed="true">Monthly</lr-button>`);
      const button = el.shadowRoot!.querySelector('button[part~="base"]') as HTMLButtonElement;
      expect(button.getAttribute('aria-pressed')).to.equal('true');

      el.pressed = false;
      await el.updateComplete;
      expect(button.getAttribute('aria-pressed')).to.equal('false');

      el.setAttribute('aria-pressed', 'mixed');
      await el.updateComplete;
      expect(button.getAttribute('aria-pressed')).to.equal('false');

      el.pressed = null;
      await el.updateComplete;
      expect(button.getAttribute('aria-pressed')).to.equal('mixed');
    });

    it('omits the toggle state from links and restores it when returning to button mode', async () => {
      const el = await fixture<LyraButton>(html`<lr-button .pressed=${true} href="https://example.com">Go</lr-button>`);
      const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
      expect(anchor.hasAttribute('aria-pressed')).to.equal(false);
      expect(el.hasAttribute('aria-pressed')).to.equal(false);
      await expect(el).to.be.accessible();

      el.removeAttribute('href');
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('button[part~="base"]') as HTMLButtonElement;
      expect(button.getAttribute('aria-pressed')).to.equal('true');
    });
  });

  it("reflects variant/appearance/size/disabled as host attributes", async () => {
    const el = (await fixture(
      html`<lr-button variant="danger" appearance="outlined" size="l" disabled
        >Delete</lr-button
      >`
    )) as LyraButton;
    expect(el.getAttribute("variant")).to.equal("danger");
    expect(el.getAttribute("appearance")).to.equal("outlined");
    expect(el.getAttribute("size")).to.equal("l");
    const button = el.shadowRoot!.querySelector(
      'button[part~="base"]'
    ) as HTMLButtonElement;
    expect(button.disabled).to.be.true;
  });

  it("reflects the pinned Web Awesome href and submitter value properties", async () => {
    const el = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
    el.href = "/account";
    el.value = "save-account";
    await el.updateComplete;

    expect(el.getAttribute("href")).to.equal("/account");
    expect(el.getAttribute("value")).to.equal("save-account");

    el.href = undefined;
    await el.updateComplete;
    expect(el.hasAttribute("href")).to.be.false;
  });

  it("fires a native click that bubbles and composes through the shadow boundary when enabled", async () => {
    const el = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
    const button = el.shadowRoot!.querySelector(
      'button[part~="base"]'
    ) as HTMLButtonElement;
    setTimeout(() => button.click());
    const ev = await oneEvent(el, "click");
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it("relays exactly one native focus/blur pair and never fires the removed lr-focus/lr-blur aliases", async () => {
    const wrapper = await fixture<HTMLElement>(
      html`<div><lr-button>Save</lr-button></div>`
    );
    const el = wrapper.querySelector("lr-button") as LyraButton;
    const nativeEvents: FocusEvent[] = [];
    const aliases: string[] = [];
    wrapper.addEventListener("focus", (event) =>
      nativeEvents.push(event as FocusEvent)
    );
    wrapper.addEventListener("blur", (event) =>
      nativeEvents.push(event as FocusEvent)
    );
    wrapper.addEventListener("lr-focus", () => aliases.push("lr-focus"));
    wrapper.addEventListener("lr-blur", () => aliases.push("lr-blur"));

    el.focus();
    el.blur();

    assertNativeFocusBlurPair(el, nativeEvents, aliases);
  });

  it("never fires click while disabled or loading (native disabled button semantics)", async () => {
    const disabledEl = (await fixture(
      html`<lr-button disabled>Save</lr-button>`
    )) as LyraButton;
    let calls = 0;
    disabledEl.addEventListener("click", () => calls++);
    (
      disabledEl.shadowRoot!.querySelector(
        'button[part~="base"]'
      ) as HTMLButtonElement
    ).click();

    const loadingEl = (await fixture(
      html`<lr-button .loading=${true}>Save</lr-button>`
    )) as LyraButton;
    loadingEl.addEventListener("click", () => calls++);
    (
      loadingEl.shadowRoot!.querySelector(
        'button[part~="base"]'
      ) as HTMLButtonElement
    ).click();

    expect(calls).to.equal(0);
  });

  it("renders a spinner part only while loading, and sets aria-busy", async () => {
    const el = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
    expect(el.shadowRoot!.querySelector('[part="spinner"]') === null).to.be
      .true;
    el.loading = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="spinner"]')).to.not.be.null;
    const button = el.shadowRoot!.querySelector(
      'button[part~="base"]'
    ) as HTMLButtonElement;
    expect(button.getAttribute("aria-busy")).to.equal("true");
  });

  it("forwards a host aria-label onto the internal button as a literal string", async () => {
    const el = (await fixture(
      html`<lr-button aria-label="Close dialog" appearance="plain"
        ><svg slot="start"></svg
      ></lr-button>`
    )) as LyraButton;
    const button = el.shadowRoot!.querySelector(
      'button[part~="base"]'
    ) as HTMLButtonElement;
    expect(button.getAttribute("aria-label")).to.equal("Close dialog");
  });

  it("reacts when a mounted host aria-label changes or is removed", async () => {
    const el = (await fixture(
      html`<lr-button aria-label="Close dialog" appearance="plain"
        ><svg slot="start"></svg
      ></lr-button>`
    )) as LyraButton;
    const button = el.shadowRoot!.querySelector(
      'button[part~="base"]'
    ) as HTMLButtonElement;
    expect(el.accessibleLabel).to.equal("Close dialog");

    el.setAttribute("aria-label", "Dismiss dialog");
    await el.updateComplete;
    expect(el.accessibleLabel).to.equal("Dismiss dialog");
    expect(button.getAttribute("aria-label")).to.equal("Dismiss dialog");

    el.removeAttribute("aria-label");
    await el.updateComplete;
    expect(el.accessibleLabel).to.equal(null);
    expect(button.hasAttribute("aria-label")).to.be.false;
  });

  it("keeps accessibleLabel reactive in anchor mode too", async () => {
    const el = (await fixture(
      html`<lr-button href="/settings" aria-label="Open settings"
        >Settings</lr-button
      >`
    )) as LyraButton;
    const anchor = el.shadowRoot!.querySelector(
      'a[part~="base"]'
    ) as HTMLAnchorElement;
    expect(anchor.getAttribute("aria-label")).to.equal("Open settings");

    el.accessibleLabel = "Manage settings";
    await el.updateComplete;
    expect(anchor.getAttribute("aria-label")).to.equal("Manage settings");
  });

  it('type="submit" requests submit on the closest ancestor form (a shadow-internal button cannot do this on its own)', async () => {
    const form = (await fixture(html`
      <form>
        <lr-button type="submit">Save</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    let submitted = false;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submitted = true;
    });
    (
      el.shadowRoot!.querySelector('button[part~="base"]') as HTMLButtonElement
    ).click();
    expect(submitted).to.be.true;
  });

  it('type="reset" resets the closest ancestor form', async () => {
    const form = (await fixture(html`
      <form>
        <input name="field" />
        <lr-button type="reset">Reset</lr-button>
      </form>
    `)) as HTMLFormElement;
    const input = form.querySelector("input") as HTMLInputElement;
    input.value = "changed";
    const el = form.querySelector("lr-button") as LyraButton;
    (
      el.shadowRoot!.querySelector('button[part~="base"]') as HTMLButtonElement
    ).click();
    expect(input.value).to.equal("");
  });

  it("lets a canceled host click veto the submit default action", async () => {
    const form = (await fixture(html`
      <form><lr-button type="submit">Save</lr-button></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    let submitted = false;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = true;
    });
    el.addEventListener("click", (event) => event.preventDefault());

    el.click();
    await Promise.resolve();
    expect(submitted).to.equal(false);
  });

  it("lets a canceled host click veto the reset default action", async () => {
    const form = (await fixture(html`
      <form>
        <input name="field" value="initial" />
        <lr-button type="reset">Reset</lr-button>
      </form>
    `)) as HTMLFormElement;
    const input = form.querySelector("input") as HTMLInputElement;
    input.value = "changed";
    const el = form.querySelector("lr-button") as LyraButton;
    el.addEventListener("click", (event) => event.preventDefault());

    el.click();
    await Promise.resolve();
    expect(input.value).to.equal("changed");
  });

  it("still performs the submit default action when propagation stops without cancellation", async () => {
    const form = (await fixture(html`
      <form><lr-button type="submit">Save</lr-button></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    let submitted = false;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = true;
    });
    el.addEventListener("click", (event) => event.stopPropagation());

    el.click();
    await Promise.resolve();
    expect(submitted).to.equal(true);
  });

  it("reads submitter state changed by the host click before performing the default action", async () => {
    const form = (await fixture(html`
      <form><lr-button type="submit">Save</lr-button></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    let action: FormDataEntryValue | null = null;
    el.addEventListener("click", () => {
      el.name = "action";
      el.value = "save-after-click";
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      action = new FormData(form, event.submitter).get("action");
    });

    el.click();
    expect(action).to.equal("save-after-click");
  });

  it("submits and resets through an external form owner, including submitter overrides", async () => {
    const root = await fixture(html`
      <div>
        <form id="external-button-owner">
          <input name="field" value="initial" />
        </form>
        <lr-button
          form="external-button-owner"
          type="submit"
          name="action"
          value="save"
          formmethod="post"
          >Save</lr-button
        >
      </div>
    `);
    const form = root.querySelector("form") as HTMLFormElement;
    const input = form.querySelector("input") as HTMLInputElement;
    const el = root.querySelector("lr-button") as LyraButton;
    const seen: { action: FormDataEntryValue | null; method: string } = {
      action: null,
      method: "",
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      seen.action = new FormData(form, event.submitter).get("action");
      seen.method = (event.submitter as HTMLButtonElement).formMethod;
    });

    el.click();
    expect(seen.action).to.equal("save");
    expect(seen.method).to.equal("post");
    expect(
      form.querySelectorAll("button").length,
      "transient submitter is removed"
    ).to.equal(0);

    input.value = "changed";
    el.type = "reset";
    el.click();
    expect(input.value).to.equal("initial");
  });

  it("forwards host click() to the internal native button", async () => {
    const form = (await fixture(
      html`<form><lr-button type="submit">Save</lr-button></form>`
    )) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    let submitted = false;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = true;
    });
    el.click();
    expect(submitted).to.be.true;
  });

  describe("ElementInternals availability", () => {
    it("does not throw when constructed in an environment without a real ElementInternals implementation (e.g. a downstream Vitest + happy-dom suite)", () => {
      const original = HTMLElement.prototype.attachInternals;
      // @ts-expect-error -- simulating an environment that lacks ElementInternals entirely
      delete HTMLElement.prototype.attachInternals;
      try {
        let el: LyraButton | undefined;
        expect(() => {
          el = document.createElement("lr-button") as LyraButton;
        }).to.not.throw();
        // Confirm the fallback keeps the rest of the public surface usable rather than merely
        // swallowing the constructor error.
        expect(el!.disabled).to.be.false;
      } finally {
        HTMLElement.prototype.attachInternals = original;
      }
    });
  });

  it("is accessible", async () => {
    const el = await fixture(html`<lr-button>Save</lr-button>`);
    await expect(el).to.be.accessible();
  });

  it("is accessible while loading", async () => {
    const el = await fixture(
      html`<lr-button .loading=${true}>Save</lr-button>`
    );
    await expect(el).to.be.accessible();
  });

  it("exposes the loading spinner timing as an override layered over the shared ambient token", async () => {
    const el = (await fixture(
      html`<lr-button .loading=${true}>Save</lr-button>`
    )) as LyraButton;
    const spinner = el.shadowRoot!.querySelector(
      '[part="spinner"]'
    ) as HTMLElement;
    expect(getComputedStyle(spinner).animationDuration).to.equal("1.8s");
    // A full rotation on an eased curve stalls once per turn; the default turns at a constant rate.
    expect(getComputedStyle(spinner).animationTimingFunction).to.equal("linear");

    el.style.setProperty("--lr-button-spinner-duration", "2.4s");
    await el.updateComplete;
    expect(getComputedStyle(spinner).animationDuration).to.equal("2.4s");
  });

  it("keeps the rendered label space while loading and centers the spinner", async () => {
    const el = (await fixture(
      html`<lr-button loading style="inline-size: 180px">Save</lr-button>`
    )) as LyraButton;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
    const spinner = el.shadowRoot!.querySelector<HTMLElement>('[part="spinner"]')!;
    const animation = spinner.getAnimations()[0];
    if (!animation) throw new Error('The loading spinner has no animation.');
    animation.pause();
    animation.currentTime = 0;
    const baseRect = base.getBoundingClientRect();
    const spinnerRect = spinner.getBoundingClientRect();

    expect(getComputedStyle(label).opacity).to.equal("0");
    expect(spinnerRect.width).to.be.closeTo(parseFloat(getComputedStyle(spinner).fontSize), 1);
    expect(spinnerRect.height).to.be.closeTo(parseFloat(getComputedStyle(spinner).fontSize), 1);
    expect(spinnerRect.left + spinnerRect.width / 2).to.be.closeTo(
      baseRect.left + baseRect.width / 2,
      1
    );
    expect(spinnerRect.top + spinnerRect.height / 2).to.be.closeTo(
      baseRect.top + baseRect.height / 2,
      1
    );
  });

  it("uses the strong outlined border default while honoring the public border hook", async () => {
    const el = (await fixture(html`
      <lr-button
        appearance="outlined"
        style="--lr-transition-interactive: none; --lr-color-border-strong: rgb(4, 5, 6); --lr-button-border: rgb(7, 8, 9)"
        >Save</lr-button
      >
    `)) as LyraButton;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

    expect(getComputedStyle(base).borderTopColor).to.equal("rgb(4, 5, 6)");
    el.style.setProperty("--lr-button-outlined-border", "rgb(1, 2, 3)");
    await el.updateComplete;
    expect(getComputedStyle(base).borderTopColor).to.equal("rgb(1, 2, 3)");
  });

  it('supports appearance="quiet": muted border/text tokens, transparent until hover', async () => {
    // Rendered results, not stylesheet text: a selector that never matches reads identically in
    // the source, and the hover half of this pair shipped for two majors resolving to the page
    // surface -- i.e. no hover at all -- while a source assertion on it stayed green.
    const el = (await fixture(
      html`<lr-button appearance="quiet">Save</lr-button>`
    )) as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const computed = getComputedStyle(base);
    expect(computed.backgroundColor, "quiet is transparent at rest").to.equal(
      "rgba(0, 0, 0, 0)"
    );
    expect(
      computed.color,
      "quiet text is the muted token, not the body text"
    ).to.not.equal(getComputedStyle(el).color);
    // The two quiet knobs reach the rendered box: re-point each and watch the box follow. The
    // canonical color token controls text even when the removed spelling is present.
    for (const style of [
      "--lr-button-quiet-color: rgb(1, 2, 3); --lr-button-quiet-border: rgb(4, 5, 6);",
      "--lr-button-quiet-color: rgb(1, 2, 3); --lr-button-quiet-text: rgb(9, 9, 9); --lr-button-quiet-border: rgb(4, 5, 6);",
    ]) {
      const retuned = (await fixture(html`
        <lr-button appearance="quiet" style=${style}>Save</lr-button>
      `)) as LyraButton;
      await retuned.updateComplete;
      const retunedBase = getComputedStyle(
        retuned.shadowRoot!.querySelector('[part~="base"]') as HTMLElement
      );
      expect(retunedBase.color, style).to.equal("rgb(1, 2, 3)");
      expect(retunedBase.borderTopColor, style).to.equal("rgb(4, 5, 6)");
    }
  });

  it('keeps appearance="quiet"\'s text/border independent of variant (unlike outlined)', async () => {
    const neutralEl = (await fixture(
      html`<lr-button appearance="quiet" variant="neutral">Save</lr-button>`
    )) as LyraButton;
    const dangerEl = (await fixture(
      html`<lr-button appearance="quiet" variant="danger">Save</lr-button>`
    )) as LyraButton;
    expect(dangerEl.getAttribute("appearance")).to.equal("quiet");
    const neutralBase = neutralEl.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    const dangerBase = dangerEl.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    expect(getComputedStyle(neutralBase).color).to.equal(
      getComputedStyle(dangerBase).color
    );
    expect(getComputedStyle(neutralBase).borderColor).to.equal(
      getComputedStyle(dangerBase).borderColor
    );
  });

  it("withdraws the rendered active transform under reduced motion", async () => {
    try {
      await setReducedMotion("no-preference");
      const el = (await fixture(
        html`<lr-button data-lr-theme-scope style="--lr-transition-fast: 0ms">Save</lr-button>`
      )) as LyraButton;
      const target = el.shadowRoot!.querySelector<HTMLElement>(
        '[part~="base"]'
      )!;
      await resetMouse();
      await hoverUntilMatched(target, "button never received the pointer hover state");
      await sendMouse({ type: "down" });
      await waitUntil(
        () => getComputedStyle(target).transform !== "none",
        "button active transform did not render"
      );

      await setReducedMotion("reduce");
      await waitUntil(
        () => getComputedStyle(target).transform === "none",
        "button active transform remained under reduced motion"
      );
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
      await setReducedMotion("no-preference");
    }
  });

  it("is form-associated, participating in an ancestor form.elements the same way wa-button does", async () => {
    const form = (await fixture(html`
      <form>
        <lr-button type="submit">Save</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    expect(Array.from(form.elements)).to.include(el);
  });

  it("reflects disabled synchronously on assignment, with no await", async () => {
    const el = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
    expect(el.hasAttribute("disabled")).to.be.false;

    // No `await`: the `disabled` setter must synchronously reflect the host attribute before any
    // same-tick native form API (e.g. a `<fieldset>` toggle or `:disabled` check) runs.
    el.disabled = true;
    expect(
      el.hasAttribute("disabled"),
      "the host attribute must be set synchronously"
    ).to.be.true;
    expect(el.effectiveDisabled).to.be.true;

    el.disabled = false;
    expect(el.hasAttribute("disabled")).to.be.false;
    expect(el.effectiveDisabled).to.be.false;
  });

  it("cascades disabled state from an ancestor fieldset without mutating the disabled property", async () => {
    const form = (await fixture(html`
      <form>
        <fieldset>
          <lr-button>Save</lr-button>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
    await el.updateComplete;
    expect(el.effectiveDisabled).to.be.false;

    // No `await` before these assertions: `formDisabledCallback` fires synchronously when the
    // fieldset's `disabled` property is set, and it must never mutate the button's own `disabled`
    // property/attribute -- mirrors `<lr-checkbox>`'s/`<lr-token-input>`'s identical tests.
    fieldset.disabled = true;
    expect(el.disabled, "fieldset state must not mutate the public property").to
      .be.false;
    expect(
      el.hasAttribute("disabled"),
      "fieldset state must not mutate the host attribute either"
    ).to.be.false;
    expect(el.effectiveDisabled, "the button reflects inherited fieldset state")
      .to.be.true;

    await el.updateComplete;
    const button = el.shadowRoot!.querySelector(
      'button[part~="base"]'
    ) as HTMLButtonElement;
    expect(
      button.disabled,
      "the internal native button reflects the inherited state"
    ).to.be.true;

    fieldset.disabled = false;
    await el.updateComplete;
    expect(el.effectiveDisabled).to.be.false;
    expect(button.disabled).to.be.false;
  });

  it('supports appearance="accent" as a loud filled tier distinct from "filled" for variant="neutral"', async () => {
    const filledEl = (await fixture(
      html`<lr-button appearance="filled" variant="neutral">Save</lr-button>`
    )) as LyraButton;
    const accentEl = (await fixture(
      html`<lr-button appearance="accent" variant="neutral">Save</lr-button>`
    )) as LyraButton;
    expect(accentEl.appearance).to.equal("accent");
    expect(accentEl.getAttribute("appearance")).to.equal("accent");
    const filledBase = filledEl.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    const accentBase = accentEl.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    expect(getComputedStyle(accentBase).backgroundColor).to.not.equal(
      getComputedStyle(filledBase).backgroundColor
    );
  });

  it("reads the standard medium tier from the shared ladder and keeps the floor rethemeable", async () => {
    const el = (await fixture(html`<lr-button>Go</lr-button>`)) as LyraButton;
    const baseEl = el.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    expect(getComputedStyle(baseEl).fontSize).to.equal("14px");
    expect(getComputedStyle(baseEl).minBlockSize).to.equal("36px");
    // The per-tier floor still reaches min-block-size through --lr-button-size-*, so overriding one
    // tier for buttons alone stays a one-property change rather than a ::part(base) rule.
    el.style.setProperty("--lr-button-size-m", "52px");
    await el.updateComplete;
    expect(getComputedStyle(baseEl).minBlockSize).to.equal("52px");
  });

  it("matches lr-input's/lr-select's shared control height at every size tier so a button never sits shorter than its row neighbors", async () => {
    // The one form-control ladder, measured rather than grepped: these are the same six values
    // lr-input's and lr-select's own tier tests assert.
    const expected: Record<string, string> = {
      "2xs": "20px",
      xs: "24px",
      s: "32px",
      m: "36px",
      l: "40px",
      xl: "56px",
    };
    for (const [size, px] of Object.entries(expected)) {
      const el = (await fixture(
        html`<lr-button size=${size}>Go</lr-button>`
      )) as LyraButton;
      const baseEl = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      expect(getComputedStyle(baseEl).minBlockSize, `size=${size}`).to.equal(
        px
      );
    }
  });

  it("keeps compact circle and icon-only buttons on the shared minimum target floor", async () => {
    for (const size of ["2xs", "xs", "s", "m", "l", "xl"] as const) {
      const fixtures = [
        html`<lr-button size=${size} circle aria-label="Settings"></lr-button>`,
        html`<lr-button size=${size} aria-label="Settings"
          ><svg aria-hidden="true"></svg
        ></lr-button>`,
      ];

      for (const markup of fixtures) {
        const el = (await fixture(markup)) as LyraButton;
        await el.updateComplete;
        const base = el.shadowRoot!.querySelector(
          '[part~="base"]'
        ) as HTMLElement;
        const rect = base.getBoundingClientRect();
        expect(rect.width, `${size} compact target width`).to.be.at.least(36);
        expect(rect.height, `${size} compact target height`).to.be.at.least(36);
      }
    }
  });

  it("propagates inherited consumer width to the rendered button while direct-host values remain authoritative", async () => {
    const wrapper = await fixture(html`
      <div
        style="--lr-button-width: 180px; --lr-button-min-height: 61px; --lr-button-radius: 9px; --lr-button-fill: rgb(1, 2, 3);"
      >
        <lr-button id="inherited" appearance="filled" size="xs" pill
          >Inherited</lr-button
        >
        <lr-button
          id="direct"
          appearance="filled"
          size="xs"
          pill
          style="--lr-button-width: 120px; --lr-button-min-height: 63px; --lr-button-radius: 11px; --lr-button-fill: rgb(7, 8, 9);"
          >Direct</lr-button
        >
      </div>
    `);
    const inherited = wrapper.querySelector("#inherited") as LyraButton;
    const direct = wrapper.querySelector("#direct") as LyraButton;
    await Promise.all([inherited.updateComplete, direct.updateComplete]);

    const inheritedBase = inherited.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    const directBase = direct.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    const inheritedStyle = getComputedStyle(inheritedBase);
    expect(inheritedStyle.inlineSize).to.equal("180px");
    expect(inheritedStyle.minBlockSize).to.equal("61px");
    expect(inheritedStyle.borderRadius).to.equal("9px");
    expect(inheritedStyle.backgroundColor).to.equal("rgb(1, 2, 3)");

    const directStyle = getComputedStyle(directBase);
    expect(directStyle.inlineSize).to.equal("120px");
    expect(directStyle.minBlockSize).to.equal("63px");
    expect(directStyle.borderRadius).to.equal("11px");
    expect(directStyle.backgroundColor).to.equal("rgb(7, 8, 9)");
  });

  it('renders appearance="link" as zero-chrome underlined inline text (no border, no padding, no min-height floor)', async () => {
    const el = (await fixture(
      html`<lr-button appearance="link" variant="brand">Retry</lr-button>`
    )) as LyraButton;
    expect(el.getAttribute("appearance")).to.equal("link");
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const cs = getComputedStyle(base);
    // No border (the base rule's transparent-but-present border is dropped entirely).
    expect(cs.borderTopWidth).to.equal("0px");
    expect(cs.borderInlineStartWidth).to.equal("0px");
    // Zero padding on every side, unlike every real "size".
    expect(cs.paddingTop).to.equal("0px");
    expect(cs.paddingBottom).to.equal("0px");
    expect(cs.paddingLeft).to.equal("0px");
    expect(cs.paddingRight).to.equal("0px");
    // No enforced min-height floor.
    expect(cs.minHeight).to.equal("0px");
    // Transparent background and an underline.
    expect(cs.backgroundColor).to.equal("rgba(0, 0, 0, 0)");
    expect(cs.textDecorationLine).to.include("underline");
  });

  it('colors appearance="link" from the same accent token appearance="plain" uses', async () => {
    const linkEl = (await fixture(
      html`<lr-button appearance="link" variant="brand">Retry</lr-button>`
    )) as LyraButton;
    const plainEl = (await fixture(
      html`<lr-button appearance="plain" variant="brand">Retry</lr-button>`
    )) as LyraButton;
    const linkBase = linkEl.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    const plainBase = plainEl.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    expect(getComputedStyle(linkBase).color).to.equal(
      getComputedStyle(plainBase).color
    );
  });

  it('inherits the ambient font-size for appearance="link" instead of forcing a per-size font-size', async () => {
    const el = (await fixture(html`
      <div style="font-size: 21px;">
        <lr-button appearance="link" size="m">Retry</lr-button>
      </div>
    `)) as HTMLElement;
    const button = el.querySelector("lr-button") as LyraButton;
    const base = button.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    expect(getComputedStyle(base).fontSize).to.equal("21px");
  });

  it('renders the link underline offset and focus-visible outline through their public tokens', async () => {
    const el = (await fixture(html`
      <lr-button data-lr-theme-scope
        appearance="link"
        style="--lr-size-0-15rem: 5px; --lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(4, 5, 6); --lr-focus-ring-offset: 2px"
        >Retry</lr-button
      >
    `)) as LyraButton;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

    expect(getComputedStyle(base).textDecorationLine).to.include("underline");
    expect(getComputedStyle(base).textUnderlineOffset).to.equal("5px");
    await sendKeys({ press: "Tab" });
    base.focus();
    await waitUntil(() => {
      const computed = getComputedStyle(base);
      return (
        computed.outlineWidth === "3px" &&
        computed.outlineColor === "rgb(4, 5, 6)" &&
        computed.outlineOffset === "2px"
      );
    }, "link focus-visible outline did not resolve its tokens");
  });

  it("is accessible as an inline link", async () => {
    const el = await fixture(
      html`<lr-button appearance="link" variant="brand">Retry</lr-button>`
    );
    await expect(el).to.be.accessible();
  });

  it('supports size="2xs": tighter than xs, with the ladder\'s tightest floor', async () => {
    const el = (await fixture(
      html`<lr-button size="2xs">Go</lr-button>`
    )) as LyraButton;
    const xsEl = (await fixture(
      html`<lr-button size="xs">Go</lr-button>`
    )) as LyraButton;
    const cs = getComputedStyle(
      el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement
    );
    const xsCs = getComputedStyle(
      xsEl.shadowRoot!.querySelector('[part~="base"]') as HTMLElement
    );
    expect(cs.minBlockSize).to.equal("20px");
    expect(parseFloat(cs.fontSize)).to.be.lessThan(parseFloat(xsCs.fontSize));
    expect(parseFloat(cs.paddingInlineStart)).to.be.lessThan(
      parseFloat(xsCs.paddingInlineStart)
    );
  });

  it('reflects size="2xs" as a host attribute', async () => {
    const el = (await fixture(
      html`<lr-button size="2xs">Go</lr-button>`
    )) as LyraButton;
    expect(el.size).to.equal("2xs");
    expect(el.getAttribute("size")).to.equal("2xs");
  });

  describe("sizing custom properties", () => {
    // The geometry each tier renders, hardcoded in px (root font-size is 16px) rather than
    // re-derived from the same tokens the stylesheet uses, so a token edit cannot make this test
    // agree with itself. Since 8.0.0 every value comes from the one shared form-control ladder
    // (internal/sizes.styles.ts): the min-heights are unchanged tier for tier, while padding and
    // font-size moved onto the ladder's own steps.
    const tiers = [
      {
        size: "2xs",
        padInline: "2px",
        padBlock: "0px",
        fontSize: "10px",
        minHeight: "20px",
      },
      {
        size: "xs",
        padInline: "4px",
        padBlock: "0px",
        fontSize: "12px",
        minHeight: "24px",
      },
      {
        size: "s",
        padInline: "8px",
        padBlock: "2px",
        fontSize: "13px",
        minHeight: "32px",
      },
      {
        size: "m",
        padInline: "12px",
        padBlock: "4px",
        fontSize: "14px",
        minHeight: "36px",
      },
      {
        size: "l",
        padInline: "16px",
        padBlock: "8px",
        fontSize: "18px",
        minHeight: "40px",
      },
      {
        size: "xl",
        padInline: "16px",
        padBlock: "8px",
        fontSize: "20px",
        minHeight: "56px",
      },
    ];

    const base = (el: LyraButton) =>
      el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    it("renders the ladder's padding/font-size/min-height at all six tiers when the properties are untouched", async () => {
      for (const tier of tiers) {
        const el = (await fixture(
          html`<lr-button size=${tier.size}>Go</lr-button>`
        )) as LyraButton;
        const cs = getComputedStyle(base(el));
        expect(cs.paddingLeft, `size=${tier.size} padding-inline`).to.equal(
          tier.padInline
        );
        expect(cs.paddingRight, `size=${tier.size} padding-inline`).to.equal(
          tier.padInline
        );
        const lineBox = document.createElement('span');
        lineBox.style.cssText = 'position: absolute; block-size: 1lh; font: inherit; visibility: hidden';
        base(el).append(lineBox);
        const availablePadding = Math.max(
          0,
          (parseFloat(cs.minHeight) - parseFloat(getComputedStyle(lineBox).blockSize)
            - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth)) / 2
        );
        lineBox.remove();
        const expectedPadding = Math.min(parseFloat(tier.padBlock), availablePadding);
        expect(parseFloat(cs.paddingTop), `size=${tier.size} padding-block`).to.be.closeTo(
          expectedPadding, 0.05
        );
        expect(parseFloat(cs.paddingBottom), `size=${tier.size} padding-block`).to.be.closeTo(
          expectedPadding, 0.05
        );
        expect(cs.fontSize, `size=${tier.size} font-size`).to.equal(
          tier.fontSize
        );
        expect(cs.minHeight, `size=${tier.size} min-block-size`).to.equal(
          tier.minHeight
        );
      }
    });

    it('lets a consumer pin a size="s" button to a compact toolbar tier with no ::part(base) rule', async () => {
      const el = (await fixture(
        html`<lr-button size="s">Go</lr-button>`
      )) as LyraButton;
      el.style.setProperty("--lr-button-padding-block", "1px");
      el.style.setProperty("--lr-button-padding-inline", "6px");
      el.style.setProperty("--lr-button-font-size", "11px");
      await el.updateComplete;
      const cs = getComputedStyle(base(el));
      expect(cs.paddingTop).to.equal("1px");
      expect(cs.paddingBottom).to.equal("1px");
      expect(cs.paddingLeft).to.equal("6px");
      expect(cs.paddingRight).to.equal("6px");
      expect(cs.fontSize).to.equal("11px");
    });

    it('keeps appearance="link" winning over the geometry knobs (zero padding, inherited font)', async () => {
      const wrapper = (await fixture(html`
        <div style="font-size: 21px;">
          <lr-button appearance="link" size="xl">Retry</lr-button>
        </div>
      `)) as HTMLElement;
      const el = wrapper.querySelector("lr-button") as LyraButton;
      el.style.setProperty("--lr-button-padding-block", "20px");
      el.style.setProperty("--lr-button-padding-inline", "20px");
      el.style.setProperty("--lr-button-font-size", "40px");
      await el.updateComplete;
      const cs = getComputedStyle(base(el));
      expect(cs.paddingTop).to.equal("0px");
      expect(cs.paddingBottom).to.equal("0px");
      expect(cs.paddingLeft).to.equal("0px");
      expect(cs.paddingRight).to.equal("0px");
      expect(cs.fontSize).to.equal("21px");
    });

    it("pins every tier to an exact height via --lr-button-height", async () => {
      for (const tier of tiers) {
        const el = (await fixture(
          html`<lr-button size=${tier.size}>Go</lr-button>`
        )) as LyraButton;
        el.style.setProperty("--lr-button-height", "44px");
        await el.updateComplete;
        const cs = getComputedStyle(base(el));
        expect(cs.blockSize, `size=${tier.size} block-size`).to.equal("44px");
        expect(cs.minHeight, `size=${tier.size} min-block-size`).to.equal(
          "44px"
        );
      }
    });

    it("exposes --lr-button-gap and --lr-button-radius, defaulting to the shared token defaults", async () => {
      const el = (await fixture(html`<lr-button>Go</lr-button>`)) as LyraButton;
      const cs = getComputedStyle(base(el));
      expect(cs.gap).to.equal("2px");
      expect(cs.borderRadius).to.equal("8px");
    });

    it("retunes the icon/label gap and corner radius with no ::part(base) rule", async () => {
      const el = (await fixture(html`<lr-button>Go</lr-button>`)) as LyraButton;
      el.style.setProperty("--lr-button-gap", "12px");
      el.style.setProperty("--lr-button-radius", "3px");
      await el.updateComplete;
      const cs = getComputedStyle(base(el));
      expect(cs.gap).to.equal("12px");
      expect(cs.borderRadius).to.equal("3px");
    });

    it('keeps appearance="link" winning over --lr-button-radius (zero radius)', async () => {
      const el = (await fixture(
        html`<lr-button appearance="link">Retry</lr-button>`
      )) as LyraButton;
      el.style.setProperty("--lr-button-radius", "20px");
      await el.updateComplete;
      expect(getComputedStyle(base(el)).borderRadius).to.equal("0px");
    });

    it("keeps the gap constant across tiers while the radius follows the shared ladder", async () => {
      const mEl = (await fixture(
        html`<lr-button>Go</lr-button>`
      )) as LyraButton;
      const xsEl = (await fixture(
        html`<lr-button size="xs">Go</lr-button>`
      )) as LyraButton;
      expect(getComputedStyle(base(mEl)).gap).to.equal("2px");
      expect(getComputedStyle(base(xsEl)).gap).to.equal("2px");
      // The radius does vary: an 8px corner on a 24px-tall button reads as a lozenge.
      expect(getComputedStyle(base(mEl)).borderTopLeftRadius).to.equal("8px");
      expect(getComputedStyle(base(xsEl)).borderTopLeftRadius).to.equal("4px");
    });

    it("uses the min-height fallback until --lr-button-height is explicitly pinned", async () => {
      const el = (await fixture(
        html`<lr-button style="--lr-button-min-height: 61px">Go</lr-button>`
      )) as LyraButton;
      const control = base(el);

      expect(getComputedStyle(control).minBlockSize).to.equal("61px");
      expect(getComputedStyle(control).blockSize).to.equal("61px");
      el.style.setProperty("--lr-button-height", "44px");
      await el.updateComplete;
      expect(getComputedStyle(control).minBlockSize).to.equal("44px");
      expect(getComputedStyle(control).blockSize).to.equal("44px");
      el.style.removeProperty("--lr-button-height");
      await el.updateComplete;
      expect(getComputedStyle(control).minBlockSize).to.equal("61px");
      expect(getComputedStyle(control).blockSize).to.equal("61px");
    });

    it('leaves appearance="link" unaffected by a pinned --lr-button-height', async () => {
      const el = (await fixture(
        html`<lr-button appearance="link">Retry</lr-button>`
      )) as LyraButton;
      el.style.setProperty("--lr-button-height", "44px");
      await el.updateComplete;
      const cs = getComputedStyle(base(el));
      expect(cs.minHeight).to.equal("0px");
      expect(cs.blockSize).to.not.equal("44px");
    });
  });

  describe("start/end adornment wrappers collapse when unslotted", () => {
    it("collapses both adornment wrappers (display:none) when nothing is slotted into start/end", async () => {
      const el = (await fixture(
        html`<lr-button>Label</lr-button>`
      )) as LyraButton;
      const startWrapper = el.shadowRoot!.querySelector(
        '[part~="start"]'
      ) as HTMLElement;
      const endWrapper = el.shadowRoot!.querySelector(
        '[part~="end"]'
      ) as HTMLElement;
      // Assert the *rendered* result, not the stylesheet text: a silently-inert :empty rule
      // (a <slot> is an element child, so :empty never matched) is invisible to CSS-text asserts.
      expect(getComputedStyle(startWrapper).display).to.equal("none");
      expect(getComputedStyle(endWrapper).display).to.equal("none");
    });

    it("keeps the start wrapper visible when content is slotted into start", async () => {
      const el = (await fixture(
        html`<lr-button><span slot="start">*</span>Label</lr-button>`
      )) as LyraButton;
      const startWrapper = el.shadowRoot!.querySelector(
        '[part~="start"]'
      ) as HTMLElement;
      const endWrapper = el.shadowRoot!.querySelector(
        '[part~="end"]'
      ) as HTMLElement;
      expect(getComputedStyle(startWrapper).display).to.not.equal("none");
      // The unused end wrapper still collapses.
      expect(getComputedStyle(endWrapper).display).to.equal("none");
    });
  });

  describe("start/end adornment flex-basis", () => {
    it("does not let a small start-slot icon squeeze the label into ellipsizing", async () => {
      // The label's natural (unconstrained) width is a font-metric-dependent measurement --
      // different engines/environments substitute a different fallback font for the same
      // text, so a hardcoded container width tuned against one environment's metrics can sit
      // right at (or past) the edge of what a wider fallback font needs, flaking cross-
      // environment. Measure it live instead, same self-referential pattern as the switch/card
      // overflow-wrap regression tests, and size the container with real headroom above it.
      const reference = (await fixture(
        html`<lr-button>New workspace</lr-button>`
      )) as LyraButton;
      await reference.updateComplete;
      const naturalLabelWidth = reference.shadowRoot!
        .querySelector('[part="label"]')!
        .getBoundingClientRect().width;

      const el = (await fixture(html`
        <lr-button style="inline-size: ${Math.ceil(naturalLabelWidth) + 60}px;">
          <svg slot="start" width="16" height="16" viewBox="0 0 16 16"><circle r="8" cx="8" cy="8"/></svg>
          New workspace
        </lr-button>
      `)) as LyraButton;
      await el.updateComplete;

      const startBox = el.shadowRoot!
        .querySelector('[part~="start"]')!
        .getBoundingClientRect();
      const labelPart = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;

      expect(
        startBox.width,
        'the start wrapper is sized to its 16px icon, not a 40%-of-row basis'
      ).to.be.lessThan(30);
      expect(
        labelPart.scrollWidth,
        'the label is not clipped below its own content width'
      ).to.be.at.most(labelPart.clientWidth + 1);
    });

    it("still caps an oversized start-slot adornment at 40% of the control", async () => {
      const el = (await fixture(html`
        <lr-button style="inline-size: 200px;">
          <span slot="start" style="display: inline-block; inline-size: 300px;">wide</span>
          Label
        </lr-button>
      `)) as LyraButton;
      await el.updateComplete;

      const startBox = el.shadowRoot!
        .querySelector('[part~="start"]')!
        .getBoundingClientRect();
      const baseBox = el.shadowRoot!
        .querySelector('[part~="base"]')!
        .getBoundingClientRect();

      expect(
        startBox.width,
        'a genuinely oversized adornment is still capped at 40% of the control'
      ).to.be.at.most(baseBox.width * 0.4 + 1);
    });
  });

  describe("lr-button: label layout centers a stretched icon+label pair (decision 26)", () => {
    it("gives a stretched outlined button with a start icon and one-word label equal leading/trailing slack and an icon-to-text gap equal to --lr-button-gap", async () => {
      const el = (await fixture(html`
        <lr-button appearance="outlined" style="inline-size: 160px;">
          <svg slot="start" width="16" height="16" viewBox="0 0 16 16"><circle r="8" cx="8" cy="8"/></svg>
          <span>Save</span>
        </lr-button>
      `)) as LyraButton;
      await el.updateComplete;

      const base = el.shadowRoot!.querySelector('[part~="base"]')!.getBoundingClientRect();
      const icon = el.shadowRoot!.querySelector('[part~="start"]')!.getBoundingClientRect();
      // The actual rendered text run, not the (possibly grown, invisibly wider) `[part="label"]`
      // wrapper box -- measuring the wrapper alone cannot see text floating away from its start.
      const label = el.querySelector("span")!.getBoundingClientRect();
      const gap = parseFloat(
        getComputedStyle(el.shadowRoot!.querySelector('[part~="base"]')!).columnGap
      );

      const leadingSlack = icon.left - base.left;
      const trailingSlack = base.right - label.right;
      const iconToLabelGap = label.left - icon.right;

      expect(
        Math.abs(leadingSlack - trailingSlack),
        `leading slack ${leadingSlack} and trailing slack ${trailingSlack} must match -- a grown label used to leave all the slack on the trailing side`
      ).to.be.lessThan(1.5);
      expect(
        Math.abs(iconToLabelGap - gap),
        `icon-to-label gap ${iconToLabelGap} must equal the declared --lr-button-gap (${gap}), not a wider gap opened by a grown label`
      ).to.be.lessThan(1.5);
    });

    it("does not regress a plain non-stretched button's rendered size versus the pre-16.0.0 always-grow label (unset-regression)", async () => {
      const defaultEl = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
      await defaultEl.updateComplete;
      const restoredEl = (await fixture(
        html`<lr-button style="--lr-button-label-grow: 1;">Save</lr-button>`
      )) as LyraButton;
      await restoredEl.updateComplete;

      const defaultBase = defaultEl.shadowRoot!.querySelector('[part~="base"]')!.getBoundingClientRect();
      const restoredBase = restoredEl.shadowRoot!.querySelector('[part~="base"]')!.getBoundingClientRect();

      // A non-stretched (content-sized) host has no free space for flex-grow to claim either way,
      // so the new flex-grow: 0 default must render identically to the old flex-grow: 1 behavior.
      expect(Math.round(defaultBase.width)).to.equal(Math.round(restoredBase.width));
      expect(Math.round(defaultBase.height)).to.equal(Math.round(restoredBase.height));
    });
  });

  describe('appearance="outlined" fill', () => {
    it("stays transparent when --lr-button-outlined-fill is unset", async () => {
      const el = (await fixture(
        html`<lr-button appearance="outlined">Save</lr-button>`
      )) as LyraButton;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      expect(getComputedStyle(base).backgroundColor).to.equal(
        "rgba(0, 0, 0, 0)"
      );
    });

    it("tints an outlined button through --lr-button-outlined-fill with no ::part() rule", async () => {
      const el = (await fixture(
        html`<lr-button appearance="outlined">Save</lr-button>`
      )) as LyraButton;
      el.style.setProperty("--lr-button-outlined-fill", "rgb(12, 34, 56)");
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      expect(getComputedStyle(base).backgroundColor).to.equal(
        "rgb(12, 34, 56)"
      );
    });

    it("is accessible with a tinted outlined fill and a pinned height", async () => {
      const el = (await fixture(html`
        <lr-button
          appearance="outlined"
          size="s"
          style="--lr-button-outlined-fill: #f1f5f9; --lr-button-height: 28px; --lr-button-padding-inline: 6px;"
          >Save</lr-button
        >
      `)) as LyraButton;
      await el.updateComplete;
      await expect(el).to.be.accessible();
    });
  });

  describe("--lr-button-shadow", () => {
    it("applies a box-shadow through the token", async () => {
      const el = (await fixture(
        html`<lr-button>Save</lr-button>`
      )) as LyraButton;
      el.style.setProperty(
        "--lr-button-shadow",
        "0 4px 8px rgba(0, 0, 0, 0.3)"
      );
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      const probe = document.createElement("span");
      probe.style.boxShadow = "0 4px 8px rgba(0, 0, 0, 0.3)";
      document.body.appendChild(probe);
      const expected = getComputedStyle(probe).boxShadow;
      document.body.removeChild(probe);
      expect(getComputedStyle(base).boxShadow).to.equal(expected);
    });

    it("renders no box-shadow when the token is unset (regression)", async () => {
      const el = (await fixture(
        html`<lr-button>Save</lr-button>`
      )) as LyraButton;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      expect(getComputedStyle(base).boxShadow).to.equal("none");
    });

    it('keeps appearance="link" chromeless even while --lr-button-shadow is set', async () => {
      const el = (await fixture(
        html`<lr-button appearance="link">Save</lr-button>`
      )) as LyraButton;
      el.style.setProperty(
        "--lr-button-shadow",
        "0 4px 8px rgba(0, 0, 0, 0.3)"
      );
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      expect(getComputedStyle(base).boxShadow).to.equal("none");
    });
  });

  describe("anchor mode (href/target/download)", () => {
    it("renders a real <a> when href is set", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com">Go</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector(
        'a[part~="base"]'
      ) as HTMLAnchorElement;
      expect(anchor != null).to.equal(true);
      expect(anchor.getAttribute("href")).to.equal("https://example.com");
      expect(el.shadowRoot!.querySelector('button[part~="base"]') == null).to.be
        .true;
    });

    it("still renders the label/start/end/spinner content inside the anchor", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com"
          ><span slot="start">*</span>Go</lr-button
        >`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector(
        'a[part~="base"]'
      ) as HTMLAnchorElement;
      expect(anchor.querySelector('[part="label"]')).to.exist;
      expect(anchor.querySelector('[part~="start"]')).to.exist;
      expect(anchor.querySelector('[part~="end"]')).to.exist;
    });

    it('derives rel="noopener noreferrer" when target is set on a link button', async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com" target="_blank"
          >Go</lr-button
        >`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector("a") as HTMLAnchorElement;
      expect(anchor.getAttribute("target")).to.equal("_blank");
      expect(anchor.getAttribute("rel")).to.equal("noopener noreferrer");
    });

    it("omits rel entirely when neither target nor an author rel is set", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com">Go</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector("a") as HTMLAnchorElement;
      expect(anchor.hasAttribute("rel")).to.be.false;
    });

    it("forwards download to the anchor", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com/file.zip" download="file.zip"
          >Go</lr-button
        >`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector("a") as HTMLAnchorElement;
      expect(anchor.getAttribute("download")).to.equal("file.zip");
    });

    it("preserves an empty download attribute and applies the downloadable URL policy", async () => {
      const downloadable = (await fixture(html`
        <lr-button href="https://example.com/file.zip" download
          >Download</lr-button
        >
      `)) as LyraButton;
      const anchor = downloadable.shadowRoot!.querySelector(
        "a"
      ) as HTMLAnchorElement;
      expect(anchor.hasAttribute("download")).to.be.true;
      expect(anchor.getAttribute("download")).to.equal("");

      const mail = (await fixture(html`
        <lr-button href="mailto:hello@example.com" download>Email</lr-button>
      `)) as LyraButton;
      expect(mail.shadowRoot!.querySelector("a") === null).to.be.true;
      expect(mail.shadowRoot!.querySelector("button")).to.exist;

      mail.download = undefined;
      await mail.updateComplete;
      expect(
        mail.shadowRoot!.querySelector("a")!.getAttribute("href")
      ).to.equal("mailto:hello@example.com");
      expect(mail.shadowRoot!.querySelector("a")!.hasAttribute("download")).to
        .be.false;
    });

    it('stops downloading when the download attribute is removed', async () => {
      const mail = (await fixture(html`
        <lr-button href="mailto:hello@example.com" download>Email</lr-button>
      `)) as LyraButton;
      expect(mail.shadowRoot!.querySelector('a') === null).to.be.true;
      mail.removeAttribute('download');
      await mail.updateComplete;
      const anchor = mail.shadowRoot!.querySelector('a')!;
      expect(anchor.getAttribute('href')).to.equal('mailto:hello@example.com');
      expect(anchor.hasAttribute('download')).to.be.false;
    });

    it("allows a mailto: href (anchor-safe link scheme)", async () => {
      const el = (await fixture(
        html`<lr-button href="mailto:hello@example.com">Email</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector(
        'a[part~="base"]'
      ) as HTMLAnchorElement;
      expect(anchor != null).to.equal(true);
      expect(anchor.getAttribute("href")).to.equal("mailto:hello@example.com");
    });

    // `download` flips the anchor from a navigation sink to a resource sink, and the two have
    // different allowlists: a mail handoff is a legitimate destination but names no retrievable
    // bytes, so it cannot be a download target. Same href, opposite verdict, decided by `download`.
    it("rejects a mailto: href when download is set, falling back to the native button", async () => {
      const el = (await fixture(
        html`<lr-button href="mailto:hello@example.com" download="contact"
          >Email</lr-button
        >`
      )) as LyraButton;
      // Assert on the root's tag name rather than node existence: a failing `to.not.exist` on a
      // DOM node hangs the whole file while chai tries to serialize it as `actual`.
      expect(
        el.shadowRoot!.querySelector('[part~="base"]')!.localName
      ).to.equal("button");
    });

    it("renders tel: and sms: hrefs as contact-handoff anchors", async () => {
      for (const href of ["tel:+40700000100", "sms:+40700000100?body=Hello"]) {
        const el = (await fixture(
          html`<lr-button href=${href}>Contact</lr-button>`
        )) as LyraButton;
        const base = el.shadowRoot!.querySelector('[part~="base"]')!;
        expect(base.localName, href).to.equal("a");
        expect(base.getAttribute("href"), href).to.equal(href);
      }
    });

    it("keeps the target rel guard on a tel: anchor and drops a tel: href under download", async () => {
      const el = (await fixture(
        html`<lr-button href="tel:+40700000100" target="_blank" rel="opener">Call</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector("a")!;
      const rel = anchor.getAttribute("rel")!.split(/\s+/);
      expect(rel).to.include.members(["noopener", "noreferrer"]);
      expect(rel).to.not.include("opener");
      el.download = "card";
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part~="base"]')!.localName).to.equal("button");
    });

    it("ignores an unsafe href scheme, falling back to the native button", async () => {
      const el = (await fixture(
        html`<lr-button href="javascript:alert(1)">Go</lr-button>`
      )) as LyraButton;
      expect(el.shadowRoot!.querySelector('a[part~="base"]') == null).to.be
        .true;
      expect(el.shadowRoot!.querySelector('button[part~="base"]')).to.exist;
    });

    it("forwards a host aria-label onto the internal anchor as a literal string", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com" aria-label="Open the site"
          >Go</lr-button
        >`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector(
        'a[part~="base"]'
      ) as HTMLAnchorElement;
      expect(anchor.getAttribute("aria-label")).to.equal("Open the site");
    });

    it("forwards host click()/focus()/blur() to the internal anchor", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com">Go</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector(
        'a[part~="base"]'
      ) as HTMLAnchorElement;
      let clicked = 0;
      // Prevent the default navigation that host click() would otherwise trigger.
      anchor.addEventListener("click", (e) => {
        e.preventDefault();
        clicked++;
      });
      el.click();
      expect(clicked).to.equal(1);
      el.focus();
      // Compare booleans, never DOM nodes, as chai's actual/expected (a failed node comparison
      // hangs the whole file until the per-file watchdog).
      expect(
        el.shadowRoot!.activeElement === anchor,
        "focus() should focus the anchor"
      ).to.be.true;
      el.blur();
      expect(
        el.shadowRoot!.activeElement === anchor,
        "blur() should unfocus the anchor"
      ).to.be.false;
    });

    it("is accessible as a link button", async () => {
      const el = await fixture(
        html`<lr-button href="https://example.com">Go</lr-button>`
      );
      await expect(el).to.be.accessible();
    });

    // An <a> carries the UA stylesheet's link underline and a native <button> does not, so without
    // a reset on the shared base every non-link appearance rendered an underlined label only in
    // anchor mode.
    describe("text decoration matches button mode", () => {
      const baseDecoration = (el: LyraButton) =>
        getComputedStyle(
          el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement
        ).textDecorationLine;

      it("renders no underline for any non-link appearance, in either mode", async () => {
        for (const appearance of [
          "accent",
          "filled",
          "filled-outlined",
          "outlined",
          "plain",
          "quiet",
        ]) {
          const link = (await fixture(
            html`<lr-button appearance=${appearance} href="https://example.com"
              >Go</lr-button
            >`
          )) as LyraButton;
          const native = (await fixture(
            html`<lr-button appearance=${appearance}>Go</lr-button>`
          )) as LyraButton;
          expect(baseDecoration(link), `${appearance} anchor`).to.equal("none");
          expect(baseDecoration(native), `${appearance} button`).to.equal(
            "none"
          );
        }
      });

      it("renders no underline for the boolean outline alias in anchor mode", async () => {
        const el = (await fixture(
          html`<lr-button outline href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        expect(baseDecoration(el)).to.equal("none");
      });

      it('keeps appearance="link" underlined in both modes', async () => {
        const link = (await fixture(
          html`<lr-button appearance="link" href="https://example.com"
            >Go</lr-button
          >`
        )) as LyraButton;
        const native = (await fixture(
          html`<lr-button appearance="link">Go</lr-button>`
        )) as LyraButton;
        expect(baseDecoration(link)).to.equal("underline");
        expect(baseDecoration(native)).to.equal("underline");
      });

      it("renders no underline on the disabled, href-less anchor", async () => {
        const el = (await fixture(
          html`<lr-button disabled appearance="accent" href="https://example.com"
            >Go</lr-button
          >`
        )) as LyraButton;
        expect(baseDecoration(el)).to.equal("none");
      });

      it("lets a consumer ::part(base) text-decoration win over the reset", async () => {
        const wrapper = await fixture(html`
          <div>
            <style>
              .decorated::part(base) {
                text-decoration: line-through;
              }
            </style>
            <lr-button class="decorated" href="https://example.com"
              >Go</lr-button
            >
          </div>
        `);
        const el = wrapper.querySelector("lr-button") as LyraButton;
        await el.updateComplete;
        expect(baseDecoration(el)).to.equal("line-through");
      });
    });

    // `aria-pressed` is not in `role="link"`'s supported set -- only a button can be a toggle --
    // so forwarding a host `aria-pressed` onto the anchor fails axe's `aria-allowed-attr`.
    it('never forwards aria-pressed onto the anchor, while aria-current (global) still reaches it', async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com" aria-pressed="true" aria-current="page">Go</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
      expect(anchor.hasAttribute('aria-pressed'), 'role="link" does not support aria-pressed').to.equal(false);
      expect(anchor.getAttribute('aria-current')).to.equal('page');
      await expect(el).to.be.accessible();
    });

    it('still forwards aria-pressed once the same button loses its href and renders a <button>', async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com" aria-pressed="true">Go</lr-button>`
      )) as LyraButton;
      expect(el.shadowRoot!.querySelector('a[part~="base"]')!.hasAttribute('aria-pressed')).to.equal(false);
      el.removeAttribute('href');
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('button[part~="base"]') as HTMLButtonElement;
      expect(button.getAttribute('aria-pressed')).to.equal('true');
    });

    describe("a disabled link button omits href and cannot navigate", () => {
      it("renders an <a> with NO href attribute when disabled", async () => {
        const el = (await fixture(
          html`<lr-button disabled href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        expect(anchor != null).to.equal(true);
        expect(
          anchor.hasAttribute("href"),
          "a disabled link button must not carry href"
        ).to.be.false;
        expect(anchor.getAttribute("aria-disabled")).to.equal("true");
      });

      // Dropping href also drops the anchor's implicit role, and aria-label/aria-haspopup/
      // aria-expanded/aria-current are prohibited on the generic element that leaves behind
      // (axe aria-prohibited-attr). The explicit role is what keeps them legal.
      it('replaces the dropped implicit role with an explicit role="link" while disabled', async () => {
        const el = (await fixture(
          html`<lr-button disabled href="https://example.com" aria-label="Go to the report">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
        expect(anchor.getAttribute('role')).to.equal('link');
        expect(anchor.getAttribute('aria-label')).to.equal('Go to the report');
        await expect(el).to.be.accessible();
      });

      it('carries no explicit role while enabled, leaving the native link role in place', async () => {
        const el = (await fixture(
          html`<lr-button href="https://example.com" aria-label="Go to the report">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
        expect(anchor.hasAttribute('role')).to.equal(false);
        expect(anchor.getAttribute('href')).to.equal('https://example.com');
      });

      it("does not navigate on click while disabled (an anchor with no href is not activatable)", async () => {
        const el = (await fixture(
          html`<lr-button disabled href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        let navigations = 0;
        // A default-prevented, href-less anchor fires no navigation; count any that slip through.
        anchor.addEventListener("click", (e) => {
          if (!e.defaultPrevented && anchor.hasAttribute("href")) navigations++;
          e.preventDefault();
        });
        anchor.click();
        expect(navigations).to.equal(0);
        expect(anchor.hasAttribute("href")).to.be.false;
      });

      it("restores href once re-enabled", async () => {
        const el = (await fixture(
          html`<lr-button disabled href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        el.disabled = false;
        await el.updateComplete;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        expect(anchor.getAttribute("href")).to.equal("https://example.com");
        expect(anchor.getAttribute("aria-disabled")).to.equal("false");
      });

      it("dims the disabled anchor and shows not-allowed, exactly like the native button path", async () => {
        // An <a> can never match :disabled, so the [part~='base']:disabled rule that dims the
        // <button> render path is unreachable here -- without a companion rule keyed off the
        // attribute the anchor DOES carry, a disabled link button looks fully clickable and
        // silently does nothing.
        const el = (await fixture(
          html`<lr-button disabled href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        const anchorStyle = getComputedStyle(anchor);
        expect(
          Number(anchorStyle.opacity) < 1,
          "disabled link must be dimmed"
        ).to.equal(true);
        expect(anchorStyle.cursor).to.equal("not-allowed");

        const native = (await fixture(
          html`<lr-button disabled>Go</lr-button>`
        )) as LyraButton;
        const button = native.shadowRoot!.querySelector(
          'button[part~="base"]'
        ) as HTMLButtonElement;
        const buttonStyle = getComputedStyle(button);
        expect(anchorStyle.opacity).to.equal(buttonStyle.opacity);
        expect(anchorStyle.cursor).to.equal(buttonStyle.cursor);
      });

      it("leaves an enabled link at full opacity with a pointer cursor", async () => {
        const el = (await fixture(
          html`<lr-button href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        const style = getComputedStyle(anchor);
        expect(Number(style.opacity)).to.equal(1);
        expect(style.cursor).to.equal("pointer");
      });

      it("dims a link disabled purely by an ancestor fieldset", async () => {
        const form = (await fixture(html`
          <form>
            <fieldset>
              <lr-button href="https://example.com">Go</lr-button>
            </fieldset>
          </form>
        `)) as HTMLFormElement;
        const el = form.querySelector("lr-button") as LyraButton;
        const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
        fieldset.disabled = true;
        await el.updateComplete;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        const style = getComputedStyle(anchor);
        expect(
          Number(style.opacity) < 1,
          "fieldset-disabled link must be dimmed"
        ).to.equal(true);
        expect(style.cursor).to.equal("not-allowed");
      });

      it("omits href when disabled by an ancestor fieldset", async () => {
        const form = (await fixture(html`
          <form>
            <fieldset>
              <lr-button href="https://example.com">Go</lr-button>
            </fieldset>
          </form>
        `)) as HTMLFormElement;
        const el = form.querySelector("lr-button") as LyraButton;
        const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
        fieldset.disabled = true;
        await el.updateComplete;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        expect(anchor.hasAttribute("href")).to.be.false;
        expect(anchor.getAttribute("aria-disabled")).to.equal("true");
      });
    });

    describe("unset-regression: href unset renders the native button unchanged", () => {
      it("still renders a native <button> and honors variant/appearance/size when href is unset", async () => {
        const el = (await fixture(
          html`<lr-button variant="brand" appearance="outlined" size="l"
            >Go</lr-button
          >`
        )) as LyraButton;
        expect(el.shadowRoot!.querySelector('button[part~="base"]')).to.exist;
        expect(el.shadowRoot!.querySelector('a[part~="base"]') == null).to.be
          .true;
      });

      it("exposes href/target/download as undefined by default", async () => {
        const el = (await fixture(
          html`<lr-button>Go</lr-button>`
        )) as LyraButton;
        expect(el.href).to.be.undefined;
        expect(el.target).to.be.undefined;
        expect(el.download).to.be.undefined;
      });

      it('type="submit" still submits the ancestor form when href is unset', async () => {
        const form = (await fixture(html`
          <form>
            <lr-button type="submit">Save</lr-button>
          </form>
        `)) as HTMLFormElement;
        const el = form.querySelector("lr-button") as LyraButton;
        let submitted = false;
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          submitted = true;
        });
        (
          el.shadowRoot!.querySelector(
            'button[part~="base"]'
          ) as HTMLButtonElement
        ).click();
        expect(submitted).to.be.true;
      });
    });
  });
});

it("makes a loading anchor busy and fully inoperable", async () => {
  const el = (await fixture(
    html`<lr-button href="https://example.com" loading>Save</lr-button>`
  )) as LyraButton;
  const anchor = el.shadowRoot!.querySelector(
    'a[part~="base"]'
  ) as HTMLAnchorElement;
  let clicks = 0;
  anchor.addEventListener("click", (event) => {
    clicks++;
    event.preventDefault();
  });

  expect(anchor.hasAttribute("href")).to.be.false;
  expect(anchor.getAttribute("aria-disabled")).to.equal("true");
  expect(anchor.getAttribute("aria-busy")).to.equal("true");
  // No `tabindex`: an href-less anchor is then genuinely unfocusable (a `tabindex="-1"` would
  // make it pointer- and script-focusable).
  expect(anchor.hasAttribute("tabindex")).to.be.false;
  anchor.focus();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  el.click();
  expect(clicks).to.equal(0);
});

it("tracks slotted end content through slotchange", async () => {
  const el = (await fixture(html`
    <lr-button>Save<span slot="end">&rarr;</span></lr-button>
  `)) as LyraButton;
  await el.updateComplete;
  const end = el.shadowRoot!.querySelector<HTMLElement>('[part~="end"]')!;
  expect(end.hidden).to.be.false;
  el.querySelector('[slot="end"]')!.remove();
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await el.updateComplete;
  expect(end.hidden).to.be.true;
});

describe("lr-button: pill", () => {
  it("rounds the base to the pill radius token", async () => {
    const el = (await fixture(
      html`<lr-button pill>Save</lr-button>`
    )) as LyraButton;
    expect(el.pill).to.be.true;
    expect(el.getAttribute("pill")).to.equal("");
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    // Rendered result, not stylesheet text: --lr-radius-pill resolves to 999px by default.
    expect(getComputedStyle(base).borderRadius).to.equal("999px");
  });

  it("rounds a pill link button’s anchor the same way", async () => {
    const el = (await fixture(
      html`<lr-button pill href="https://example.com">Go</lr-button>`
    )) as LyraButton;
    const base = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLElement;
    expect(getComputedStyle(base).borderRadius).to.equal("999px");
  });

  it("leaves the corner radius on --lr-button-radius when pill is unset (regression)", async () => {
    const el = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
    expect(el.pill).to.be.false;
    expect(el.hasAttribute("pill")).to.be.false;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    // --lr-radius (0.5rem) at the default 16px root font size.
    expect(getComputedStyle(base).borderRadius).to.equal("8px");
  });

  it("drops back to the default radius when pill is turned off again", async () => {
    const el = (await fixture(
      html`<lr-button pill>Save</lr-button>`
    )) as LyraButton;
    el.pill = false;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(getComputedStyle(base).borderRadius).to.equal("8px");
  });

  it('keeps appearance="link" at zero radius even while pill is set', async () => {
    const el = (await fixture(
      html`<lr-button pill appearance="link">Retry</lr-button>`
    )) as LyraButton;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(getComputedStyle(base).borderRadius).to.equal("0px");
  });

  it("is accessible as a pill button", async () => {
    const el = await fixture(
      html`<lr-button pill variant="brand">Save</lr-button>`
    );
    await expect(el).to.be.accessible();
  });
});

describe("lr-button: with-caret", () => {
  it("renders no caret part by default (regression)", async () => {
    const el = (await fixture(html`<lr-button>Menu</lr-button>`)) as LyraButton;
    expect(el.withCaret).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="caret"]').length).to.equal(
      0
    );
  });

  it("renders a decorative caret glyph when with-caret is set", async () => {
    const el = (await fixture(
      html`<lr-button with-caret>Menu</lr-button>`
    )) as LyraButton;
    expect(el.withCaret).to.be.true;
    expect(el.getAttribute("with-caret")).to.equal("");
    const caret = el.shadowRoot!.querySelector('[part="caret"]') as HTMLElement;
    // The glyph carries no accessible name: the label already names the trigger.
    expect(caret.getAttribute("aria-hidden")).to.equal("true");
    expect(
      el.shadowRoot!.querySelectorAll('[part="caret"] svg').length
    ).to.equal(1);
  });

  it("reflects the Shoelace caret property in both directions", async () => {
    const el = (await fixture(html`<lr-button>Menu</lr-button>`)) as LyraButton;

    el.caret = true;
    await el.updateComplete;
    expect(el.hasAttribute("caret")).to.be.true;
    expect(el.withCaret).to.be.true;

    el.caret = false;
    await el.updateComplete;
    expect(el.hasAttribute("caret")).to.be.false;
    expect(el.withCaret).to.be.false;

    el.setAttribute("caret", "");
    await el.updateComplete;
    expect(el.caret).to.be.true;
    expect(el.withCaret).to.be.true;
  });

  it("points the caret down by rotating the wrapping part’s glyph", async () => {
    const el = (await fixture(
      html`<lr-button with-caret>Menu</lr-button>`
    )) as LyraButton;
    const glyph = el.shadowRoot!.querySelector(
      '[part="caret"] svg'
    ) as unknown as HTMLElement;
    // rotate(90deg) on the shared right-pointing chevron == matrix(0, 1, -1, 0, 0, 0).
    expect(getComputedStyle(glyph).transform).to.equal(
      "matrix(0, 1, -1, 0, 0, 0)"
    );
  });

  it("renders the caret in anchor mode too", async () => {
    const el = (await fixture(
      html`<lr-button with-caret href="https://example.com">Menu</lr-button>`
    )) as LyraButton;
    expect(
      el.shadowRoot!.querySelectorAll('a[part~="base"] [part="caret"]').length
    ).to.equal(1);
  });

  it("hides the caret behind the loading spinner, like the label and adornments", async () => {
    const el = (await fixture(
      html`<lr-button with-caret .loading=${true}>Menu</lr-button>`
    )) as LyraButton;
    const caret = el.shadowRoot!.querySelector('[part="caret"]') as HTMLElement;
    expect(getComputedStyle(caret).opacity).to.equal("0");
  });

  it("removes the caret again when with-caret is turned off", async () => {
    const el = (await fixture(
      html`<lr-button with-caret>Menu</lr-button>`
    )) as LyraButton;
    el.withCaret = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="caret"]').length).to.equal(
      0
    );
    expect(el.hasAttribute("with-caret")).to.be.false;
  });

  it("keeps the caret at the inline end under RTL, with the glyph un-mirrored, pinned with symmetric slack when stretched", async () => {
    const el = (await fixture(
      html`<lr-button dir="rtl" with-caret style="inline-size: 220px;">القائمة</lr-button>`
    )) as LyraButton;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const caret = el.shadowRoot!.querySelector('[part="caret"]') as HTMLElement;
    const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
    const baseRect = base.getBoundingClientRect();
    const caretRect = caret.getBoundingClientRect();
    const labelRect = label.getBoundingClientRect();
    // Inline-end under RTL is physically to the left of the label.
    expect(caretRect.left).to.be.lessThan(labelRect.left);
    // A downward caret is direction-neutral: it must not flip with the writing direction.
    const glyph = el.shadowRoot!.querySelector(
      '[part="caret"] svg'
    ) as unknown as HTMLElement;
    expect(getComputedStyle(glyph).transform).to.equal(
      "matrix(0, 1, -1, 0, 0, 0)"
    );
    // The with-caret grow keeps the label growing so the caret stays pinned to the trailing
    // (physical-left, under RTL) content edge with no leftover dead gap: the slack outside the
    // label on its own physical edge and the slack outside the caret on its own physical edge
    // must both equal the same declared inline padding -- symmetric, not just correctly ordered.
    const paddingInline = parseFloat(getComputedStyle(base).paddingInlineStart);
    const labelOuterSlack = baseRect.right - labelRect.right;
    const caretOuterSlack = caretRect.left - baseRect.left;
    expect(
      Math.abs(labelOuterSlack - paddingInline),
      `label's outer slack ${labelOuterSlack} should equal the declared inline padding ${paddingInline}`
    ).to.be.lessThan(1.5);
    expect(
      Math.abs(caretOuterSlack - paddingInline),
      `caret's outer slack ${caretOuterSlack} should equal the declared inline padding ${paddingInline}`
    ).to.be.lessThan(1.5);
    expect(
      Math.abs(labelOuterSlack - caretOuterSlack),
      'the two pinned edges must carry the same slack, not an asymmetric leftover gap'
    ).to.be.lessThan(1.5);
  });

  it("is accessible as a caret-bearing dropdown trigger", async () => {
    const el = await fixture(
      html`<lr-button with-caret aria-haspopup="menu" aria-expanded="false"
        >Actions</lr-button
      >`
    );
    await expect(el).to.be.accessible();
  });
});

describe('lr-button: appearance="filled-outlined"', () => {
  it("combines the filled fill with the outlined border color", async () => {
    const filledEl = (await fixture(
      html`<lr-button appearance="filled" variant="brand">Save</lr-button>`
    )) as LyraButton;
    const outlinedEl = (await fixture(
      html`<lr-button appearance="outlined" variant="brand">Save</lr-button>`
    )) as LyraButton;
    const bothEl = (await fixture(
      html`<lr-button appearance="filled-outlined" variant="brand"
        >Save</lr-button
      >`
    )) as LyraButton;
    expect(bothEl.appearance).to.equal("filled-outlined");
    expect(bothEl.getAttribute("appearance")).to.equal("filled-outlined");

    const filled = getComputedStyle(
      filledEl.shadowRoot!.querySelector('[part~="base"]')!
    );
    const outlined = getComputedStyle(
      outlinedEl.shadowRoot!.querySelector('[part~="base"]')!
    );
    const both = getComputedStyle(
      bothEl.shadowRoot!.querySelector('[part~="base"]')!
    );

    expect(both.backgroundColor).to.equal(filled.backgroundColor);
    expect(both.color).to.equal(filled.color);
    expect(both.borderTopColor).to.equal(outlined.borderTopColor);
    // The whole point of the tier: a border that reads distinctly against its own fill.
    expect(both.borderTopColor).to.not.equal(filled.borderTopColor);
  });

  it("is accessible", async () => {
    const el = await fixture(
      html`<lr-button appearance="filled-outlined" variant="brand"
        >Save</lr-button
      >`
    );
    await expect(el).to.be.accessible();
  });
});

describe("lr-button: named submitter and form-submission overrides", () => {
  it("contributes its name/value pair to the submitted FormData", async () => {
    const form = (await fixture(html`
      <form>
        <input name="q" value="hello" />
        <lr-button type="submit" name="action" value="save">Save</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const captured: Record<string, string | null> = {};
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(form, event.submitter);
      captured['action'] = data.get("action") as string | null;
      captured['q'] = data.get("q") as string | null;
    });
    el.click();
    expect(captured['action']).to.equal("save");
    expect(captured['q']).to.equal("hello");
  });

  it("contributes an empty value for a named button with no value", async () => {
    const form = (await fixture(html`
      <form><lr-button type="submit" name="action">Save</lr-button></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const captured: Record<string, string | null> = { action: null };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      captured['action'] = new FormData(form, event.submitter).get("action") as
        | string
        | null;
    });
    el.click();
    expect(captured['action']).to.equal("");
  });

  it("leaves the submitted FormData and event.submitter untouched when nothing is named (regression)", async () => {
    const form = (await fixture(html`
      <form>
        <input name="q" value="hello" />
        <lr-button type="submit">Save</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const seen: { submitterIsNull: boolean; keys: string[] } = {
      submitterIsNull: false,
      keys: [],
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      seen.submitterIsNull = event.submitter === null;
      seen.keys = Array.from(new FormData(form, event.submitter).keys());
    });
    el.click();
    expect(seen.submitterIsNull).to.be.true;
    expect(seen.keys).to.deep.equal(["q"]);
  });

  it("leaves no transient submitter behind in the form", async () => {
    const form = (await fixture(html`
      <form>
        <lr-button type="submit" name="action" value="save">Save</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const elementCountBefore = form.elements.length;
    form.addEventListener("submit", (event) => event.preventDefault());
    el.click();
    expect(form.querySelectorAll("button").length).to.equal(0);
    expect(form.elements.length).to.equal(elementCountBefore);
  });

  it("runs constraint validation on the real submission, blocking an invalid form", async () => {
    const form = (await fixture(html`
      <form>
        <input name="q" required />
        <lr-button type="submit" name="action" value="save">Save</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    let submitted = false;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = true;
    });
    el.click();
    expect(submitted).to.be.false;
  });

  it("skips constraint validation when formnovalidate is set", async () => {
    const form = (await fixture(html`
      <form>
        <input name="q" required />
        <lr-button type="submit" name="action" value="save" formnovalidate
          >Save</lr-button
        >
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    expect(el.formNoValidate).to.be.true;
    let submitted = false;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = true;
    });
    el.click();
    expect(submitted).to.be.true;
  });

  it("applies formaction/formenctype/formmethod/formtarget to the element the browser submits with", async () => {
    const form = (await fixture(html`
      <form action="/default-endpoint" method="get">
        <lr-button
          type="submit"
          name="action"
          value="save"
          formaction="/custom-endpoint"
          formenctype="multipart/form-data"
          formmethod="post"
          formtarget="_blank"
          >Save</lr-button
        >
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    expect(el.formAction).to.equal("/custom-endpoint");
    expect(el.formEnctype).to.equal("multipart/form-data");
    expect(el.formMethod).to.equal("post");
    expect(el.formTarget).to.equal("_blank");

    const seen: Record<string, string> = {};
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const submitter = event.submitter as HTMLButtonElement;
      Object.assign(seen, {
        tag: submitter.localName,
        type: submitter.type,
        name: submitter.name,
        value: submitter.value,
        action: submitter.formAction,
        enctype: submitter.formEnctype,
        method: submitter.formMethod,
        target: submitter.formTarget,
      });
    });
    el.click();

    expect(seen['tag']).to.equal("button");
    expect(seen['type']).to.equal("submit");
    expect(seen['name']).to.equal("action");
    expect(seen['value']).to.equal("save");
    expect(seen['action']).to.include("/custom-endpoint");
    expect(seen['enctype']).to.equal("multipart/form-data");
    expect(seen['method']).to.equal("post");
    expect(seen['target']).to.equal("_blank");
  });

  it("preserves present-empty native submitter overrides instead of inheriting the form values", async () => {
    const form = (await fixture(html`
      <form
        action="/inherited"
        method="post"
        enctype="multipart/form-data"
        target="inherited"
      >
        <lr-button
          type="submit"
          formaction=""
          formenctype=""
          formmethod=""
          formtarget=""
          >Submit</lr-button
        >
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const seen: Record<string, string | null> = {};
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const submitter = event.submitter as HTMLButtonElement;
      for (const name of [
        "formaction",
        "formenctype",
        "formmethod",
        "formtarget",
      ]) {
        seen[name] = submitter.getAttribute(name);
      }
    });

    el.click();

    expect(seen).to.deep.equal({
      formaction: "",
      formenctype: "",
      formmethod: "",
      formtarget: "",
    });
  });

  it("distinguishes absent submitter overrides from explicit empty property values", async () => {
    const form = (await fixture(html`
      <form><lr-button type="submit">Submit</lr-button></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const submitters: Array<EventTarget | null> = [];
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitters.push(event.submitter);
    });

    el.click();
    el.formTarget = "";
    el.click();

    expect(submitters[0]).to.equal(null);
    expect(
      (submitters[1] as HTMLButtonElement).getAttribute("formtarget")
    ).to.equal("");
  });

  it('closes an ancestor dialog with its value through formmethod="dialog"', async () => {
    const dialog = (await fixture(html`
      <dialog>
        <form>
          <lr-button
            type="submit"
            name="action"
            value="save"
            formmethod="dialog"
            >Save</lr-button
          >
        </form>
      </dialog>
    `)) as HTMLDialogElement;
    const el = dialog.querySelector("lr-button") as LyraButton;
    dialog.show();
    expect(dialog.open).to.be.true;
    el.click();
    expect(dialog.open).to.be.false;
    expect(dialog.returnValue).to.equal("save");
  });

  it("reflects name synchronously on assignment, with no await", async () => {
    const el = (await fixture(
      html`<lr-button type="submit">Save</lr-button>`
    )) as LyraButton;
    el.name = "action";
    expect(el.getAttribute("name")).to.equal("action");
    el.name = "";
    expect(el.hasAttribute("name")).to.be.false;
  });

  it("submits with a name assigned in the same tick as the click", async () => {
    const form = (await fixture(html`
      <form><lr-button type="submit">Save</lr-button></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const captured: Record<string, string | null> = { action: null };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      captured['action'] = new FormData(form, event.submitter).get("action") as
        | string
        | null;
    });
    // No `await el.updateComplete` between the two: a rename must reach the submission
    // synchronously, not on Lit's async update cycle.
    el.name = "action";
    el.value = "save";
    el.click();
    expect(captured['action']).to.equal("save");
  });

  it("exposes the submitter overrides as unset by default (regression)", async () => {
    const el = (await fixture(
      html`<lr-button type="submit">Save</lr-button>`
    )) as LyraButton;
    expect(el.name).to.equal("");
    expect(el.value).to.equal("");
    expect(el.formAction).to.be.undefined;
    expect(el.formEnctype).to.be.undefined;
    expect(el.formMethod).to.be.undefined;
    expect(el.formTarget).to.be.undefined;
    expect(el.formNoValidate).to.be.false;
  });

  it("never submits from a named button whose type is not submit", async () => {
    const form = (await fixture(html`
      <form><lr-button name="action" value="save">Save</lr-button></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    let submitted = false;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = true;
    });
    el.click();
    expect(submitted).to.be.false;
    expect(form.querySelectorAll("button").length).to.equal(0);
  });

  it('still resets from a named type="reset" button, with no transient submitter', async () => {
    const form = (await fixture(html`
      <form>
        <input name="q" />
        <lr-button type="reset" name="action" value="clear">Reset</lr-button>
      </form>
    `)) as HTMLFormElement;
    const input = form.querySelector("input") as HTMLInputElement;
    input.value = "changed";
    const el = form.querySelector("lr-button") as LyraButton;
    el.click();
    expect(input.value).to.equal("");
    expect(form.querySelectorAll("button").length).to.equal(0);
  });

  it("ignores the submitter surface entirely in anchor mode", async () => {
    const form = (await fixture(html`
      <form>
        <lr-button
          type="submit"
          name="action"
          value="save"
          href="https://example.com"
          >Go</lr-button
        >
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const anchor = el.shadowRoot!.querySelector(
      'a[part~="base"]'
    ) as HTMLAnchorElement;
    let submitted = false;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = true;
    });
    anchor.addEventListener("click", (event) => event.preventDefault());
    el.click();
    expect(submitted).to.be.false;
    expect(form.querySelectorAll("button").length).to.equal(0);
  });
});

describe("lr-button — the shared styling vocabulary", () => {
  const base = (el: LyraButton) =>
    el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const height = (el: LyraButton) => base(el).getBoundingClientRect().height;

  it("defaults appearance to the loud accent tier, matching the upstream default", async () => {
    const el = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
    expect(el.appearance).to.equal("accent");
    expect(el.getAttribute("appearance")).to.equal("accent");
  });

  // A migrating consumer keeps `size="small"` from wa-*/sl-* markup; it has to land on exactly the
  // same tier `size="s"` does, geometry included, or the rename is only half a migration.
  it("renders the Web Awesome size spellings at the same height as the canonical steps", async () => {
    for (const [alias, step] of [
      ["small", "s"],
      ["medium", "m"],
      ["large", "l"],
    ] as const) {
      const aliasEl = (await fixture(
        html`<lr-button size=${alias}>Go</lr-button>`
      )) as LyraButton;
      const stepEl = (await fixture(
        html`<lr-button size=${step}>Go</lr-button>`
      )) as LyraButton;
      expect(height(aliasEl), `size=${alias} height`).to.equal(height(stepEl));
      expect(
        getComputedStyle(base(aliasEl)).fontSize,
        `size=${alias} font-size`
      ).to.equal(getComputedStyle(base(stepEl)).fontSize);
      expect(
        getComputedStyle(base(aliasEl)).paddingLeft,
        `size=${alias} padding-inline`
      ).to.equal(getComputedStyle(base(stepEl)).paddingLeft);
    }
  });

  it("reads its control height from the shared form-control ladder at every tier", async () => {
    const expected: Record<string, number> = {
      "2xs": 20,
      xs: 24,
      s: 32,
      m: 36,
      l: 40,
      xl: 56,
    };
    for (const [size, px] of Object.entries(expected)) {
      const el = (await fixture(
        html`<lr-button size=${size}>Go</lr-button>`
      )) as LyraButton;
      expect(height(el), `size=${size}`).to.equal(px);
    }
  });

  // Before 8.0.0 both tiers resolved to the same loud token for the four chromatic variants, so
  // `accent` and `filled` painted identically and the distinction existed only in the docs.
  it('paints appearance="accent" differently from appearance="filled" for every variant', async () => {
    for (const variant of [
      "neutral",
      "brand",
      "success",
      "warning",
      "danger",
    ] as const) {
      const filledEl = (await fixture(
        html`<lr-button appearance="filled" variant=${variant}>Save</lr-button>`
      )) as LyraButton;
      const accentEl = (await fixture(
        html`<lr-button appearance="accent" variant=${variant}>Save</lr-button>`
      )) as LyraButton;
      const filled = getComputedStyle(base(filledEl));
      const accent = getComputedStyle(base(accentEl));
      expect(
        accent.backgroundColor,
        `variant=${variant} background`
      ).to.not.equal(filled.backgroundColor);
      expect(accent.color, `variant=${variant} foreground`).to.not.equal(
        filled.color
      );
      // ...and neither tier may fall back to "no fill at all" on the page surface.
      expect(
        filled.backgroundColor,
        `variant=${variant} filled must not be transparent`
      ).to.not.equal("rgba(0, 0, 0, 0)");
    }
  });

  // The grid's shape is identical in both modes -- only which ramp step each slot points at moves --
  // so the accent/filled split must survive the theme switch rather than being a light-mode accident.
  it("keeps accent and filled apart in dark mode too", async () => {
    for (const variant of ["neutral", "brand", "danger"] as const) {
      const wrapper = (await fixture(html`
        <div data-lr-theme="dark">
          <lr-button appearance="filled" variant=${variant}>Save</lr-button>
          <lr-button appearance="accent" variant=${variant}>Save</lr-button>
        </div>
      `)) as HTMLElement;
      const [filledEl, accentEl] = Array.from(
        wrapper.querySelectorAll("lr-button")
      ) as LyraButton[];
      const filled = getComputedStyle(base(filledEl!));
      const accent = getComputedStyle(base(accentEl!));
      expect(
        accent.backgroundColor,
        `dark variant=${variant} background`
      ).to.not.equal(filled.backgroundColor);
      expect(
        filled.backgroundColor,
        `dark variant=${variant} filled must not be transparent`
      ).to.not.equal("rgba(0, 0, 0, 0)");
    }
  });

  it("is accessible in its new default appearance, and as a pill textarea-adjacent control", async () => {
    await expect(
      await fixture(html`<lr-button>Save</lr-button>`)
    ).to.be.accessible();
    await expect(
      await fixture(
        html`<lr-button pill variant="danger" appearance="filled"
          >Delete</lr-button
        >`
      )
    ).to.be.accessible();
  });
});

describe("lr-button hover and press feedback", () => {
  // Every fixture below zeroes --lr-transition-fast: [part~='base'] transitions its background, so
  // reading getComputedStyle one frame after the pointer arrives would otherwise catch the
  // INTERPOLATED colour -- still the resting one at t=0 -- and report a working hover as broken.
  // The colour a fill has to differ FROM, resolved through the same token cascade the component
  // itself reads. Painted onto a throwaway node inside the button's own shadow root so the value
  // comes back as a normalised rgb()/color() string -- reading the custom property directly would
  // hand back the raw token text, which is not comparable to a computed background-color, and
  // hardcoding a hex would go stale the moment the generated palette moves.
  function surfaceColor(el: LyraButton): string {
    const probe = document.createElement("div");
    probe.style.background = "var(--lr-color-surface)";
    el.shadowRoot!.appendChild(probe);
    const painted = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return painted;
  }

  for (const appearance of ["quiet", "plain"] as const) {
    it(`paints a hovered appearance="${appearance}" button something other than the page surface`, async () => {
      const el = (await fixture(
        html`<lr-button data-lr-theme-scope
          appearance=${appearance}
          style="--lr-transition-fast: 0s"
          >Save</lr-button
        >`
      )) as LyraButton;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      const surface = surfaceColor(el);
      const resting = getComputedStyle(base).backgroundColor;
      try {
        await hoverUntilMatched(base, `${appearance} button never received the pointer hover state`);
        await waitUntil(
          () => getComputedStyle(base).backgroundColor !== resting,
          `${appearance} hover vs resting never rendered`,
        );
        const hovered = getComputedStyle(base).backgroundColor;
        // Both hover defaults used to resolve to --lr-color-surface itself, i.e. the page
        // background, so hovering changed nothing at all on a default page.
        expect(hovered, `${appearance} hover vs page surface`).to.not.equal(
          surface
        );
        expect(hovered, `${appearance} hover vs resting`).to.not.equal(resting);
      } finally {
        await resetMouse();
      }
    });
  }

  it("presses a quiet button to a background stronger than -- and different from -- its hover", async () => {
    const el = (await fixture(
      html`<lr-button data-lr-theme-scope appearance="quiet" style="--lr-transition-fast: 0s"
        >Save</lr-button
      >`
    )) as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const resting = getComputedStyle(base).backgroundColor;
    try {
      await hoverUntilMatched(base, "quiet button never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(base).backgroundColor !== resting,
        "quiet button hover never rendered",
      );
      const hovered = getComputedStyle(base).backgroundColor;
      await sendMouse({ type: "down" });
      await waitUntil(
        () => getComputedStyle(base).backgroundColor !== hovered,
        "quiet button pressed background never rendered",
      );
      const pressed = getComputedStyle(base).backgroundColor;
      expect(pressed, "pressed vs hovered").to.not.equal(hovered);
      expect(pressed, "pressed vs page surface").to.not.equal(surfaceColor(el));
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }
  });

  it("moves an accent button away from its own fill on hover, without the pre-8.0.0 filter", async () => {
    const el = (await fixture(
      html`<lr-button data-lr-theme-scope
        appearance="accent"
        variant="brand"
        style="--lr-transition-fast: 0s"
        >Save</lr-button
      >`
    )) as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const resting = getComputedStyle(base).backgroundColor;
    try {
      await hoverUntilMatched(base, "accent button never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(base).backgroundColor !== resting,
        "accent button hover never rendered",
      );
      const hovered = getComputedStyle(base);
      expect(hovered.backgroundColor, "accent hover vs resting").to.not.equal(
        resting
      );
      // A filter applies to the whole subtree, so the old brightness lift dimmed the label with
      // the box. A background mix leaves everything but the background alone.
      expect(hovered.filter).to.equal("none");
    } finally {
      await resetMouse();
    }
  });
});

describe("--lr-button-hover-bg / --lr-button-active-bg and their deprecated -background aliases", () => {
  for (const [name, style] of [
    ["canonical", "--lr-button-hover-bg: rgb(1, 2, 3); --lr-button-active-bg: rgb(4, 5, 6);"],
    ["deprecated", "--lr-button-hover-background: rgb(1, 2, 3); --lr-button-active-background: rgb(4, 5, 6);"],
    [
      "canonical over deprecated",
      "--lr-button-hover-bg: rgb(1, 2, 3); --lr-button-active-bg: rgb(4, 5, 6); --lr-button-hover-background: rgb(9, 9, 9); --lr-button-active-background: rgb(8, 8, 8);",
    ],
  ] as const) {
    it(`checks ${name} hover and press background reach`, async () => {
      const el = (await fixture(
        html`<lr-button data-lr-theme-scope style=${`--lr-transition-fast: 0s; ${style}`}>Save</lr-button>`
      )) as LyraButton;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      try {
        await hoverUntilMatched(base, `${name} button never received the pointer hover state`);
        await waitUntil(
          () => (getComputedStyle(base).backgroundColor === "rgb(1, 2, 3)") === !name.startsWith('deprecated'),
          `${name} hover background never rendered`
        );
        await sendMouse({ type: "down" });
        await waitUntil(() => base.matches(':active'), 'button is pressed');
        await waitUntil(
          () => (getComputedStyle(base).backgroundColor === "rgb(4, 5, 6)") === !name.startsWith('deprecated'),
          `${name} press background never rendered`
        );
        await sendMouse({ type: "up" });
      } finally {
        await resetMouse();
      }
    });
  }
});

describe("--lr-button-hover-color / --lr-button-hover-border-color", () => {
  const appearances = [
    "filled",
    "accent",
    "outlined",
    "filled-outlined",
    "plain",
    "quiet",
  ] as const;

  for (const appearance of appearances) {
    it(`preserves appearance="${appearance}"'s default hover foreground and border treatment`, async () => {
      const el = (await fixture(
        html`<lr-button data-lr-theme-scope
          appearance=${appearance}
          style="--lr-transition-fast: 0s"
          >Save</lr-button
        >`
      )) as LyraButton;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const restingColor = getComputedStyle(base).color;
      const restingBorderColor = getComputedStyle(base).borderColor;
      try {
        await hoverUntilMatched(
          base,
          `${appearance} button never received the pointer hover state`
        );
        if (appearance === 'quiet') {
          await waitUntil(() => getComputedStyle(base).color !== restingColor, 'quiet hover foreground never rendered');
          expect(getComputedStyle(base).color, 'quiet hover foreground preserves contrast').to.not.equal(restingColor);
        } else {
          expect(getComputedStyle(base).color, `${appearance} hover color`).to.equal(restingColor);
        }
        expect(
          getComputedStyle(base).borderColor,
          `${appearance} hover border color`
        ).to.equal(restingBorderColor);
      } finally {
        await resetMouse();
      }
    });
  }

  it('keeps the Shoelace-compatible outline boolean\'s resting text/border colour on hover when unset (regression)', async () => {
    const el = (await fixture(
      html`<lr-button data-lr-theme-scope outline style="--lr-transition-fast: 0s">Save</lr-button>`
    )) as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const restingColor = getComputedStyle(base).color;
    const restingBorderColor = getComputedStyle(base).borderColor;
    try {
      await hoverUntilMatched(base, "outline button never received the pointer hover state");
      expect(getComputedStyle(base).color).to.equal(restingColor);
      expect(getComputedStyle(base).borderColor).to.equal(restingBorderColor);
    } finally {
      await resetMouse();
    }
  });

  it("overrides hover text and border colour through the new hooks", async () => {
    const el = (await fixture(
      html`<lr-button data-lr-theme-scope
        appearance="quiet"
        style="--lr-transition-fast: 0s; --lr-button-hover-color: rgb(1, 2, 3); --lr-button-hover-border-color: rgb(4, 5, 6);"
        >Save</lr-button
      >`
    )) as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    try {
      await hoverUntilMatched(base, "quiet button never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(base).color === "rgb(1, 2, 3)",
        "hover color override never rendered"
      );
      expect(getComputedStyle(base).color).to.equal("rgb(1, 2, 3)");
      expect(getComputedStyle(base).borderColor).to.equal("rgb(4, 5, 6)");
    } finally {
      await resetMouse();
    }
  });

  it("inherits the hover hooks from an ancestor", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope
        style="--lr-transition-fast: 0s; --lr-button-hover-color: rgb(7, 8, 9); --lr-button-hover-border-color: rgb(10, 11, 12);"
      >
        <lr-button appearance="outlined">Save</lr-button>
      </div>
    `);
    const el = wrapper.querySelector("lr-button") as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    try {
      await hoverUntilMatched(base, "outlined button never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(base).color === "rgb(7, 8, 9)",
        "inherited hover color override never rendered"
      );
      expect(getComputedStyle(base).borderColor).to.equal("rgb(10, 11, 12)");
    } finally {
      await resetMouse();
    }
  });

  it('leaves appearance="link"\'s hover colour driven by its own colour-mix, ignoring --lr-button-hover-color', async () => {
    const el = (await fixture(
      html`<lr-button data-lr-theme-scope
        appearance="link"
        style="--lr-transition-fast: 0s"
        >Save</lr-button
      >`
    )) as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const restingColor = getComputedStyle(base).color;
    try {
      await hoverUntilMatched(base, "link button never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(base).color !== restingColor,
        "link hover colour-mix never rendered"
      );
      const withoutOverride = getComputedStyle(base).color;
      await resetMouse();

      el.style.setProperty("--lr-button-hover-color", "rgb(13, 14, 15)");
      await el.updateComplete;
      await hoverUntilMatched(base, "link button never received the pointer hover state (2)");
      await waitUntil(
        () => getComputedStyle(base).color !== restingColor,
        "link hover colour-mix never rendered (2)"
      );
      expect(getComputedStyle(base).color).to.equal(withoutOverride);
      expect(getComputedStyle(base).color).to.not.equal("rgb(13, 14, 15)");
    } finally {
      await resetMouse();
    }
  });
});

describe('quiet button pointer contrast', () => {
  for (const mode of ['light', 'dark'] as const) {
    for (const variant of ['neutral', 'brand', 'success', 'warning', 'danger'] as const) {
      it(`keeps ${mode} ${variant} quiet hover and press text at 4.5:1 while preserving rest`, async () => {
        const el = await fixture<LyraButton>(html`<lr-button appearance="quiet" variant=${variant} data-lr-theme=${mode} style="--lr-transition-fast: 0s">Save</lr-button>`);
        await el.updateComplete;
        const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
        const resting = getComputedStyle(base).color;
        const restingBorder = getComputedStyle(base).borderColor;
        const surface = resolvedColorToken(el.shadowRoot!, '--lr-color-surface');
        expect(toRgba(resting), 'quiet keeps its muted resting foreground').to.deep.equal(toRgba(resolvedColorToken(el.shadowRoot!, '--lr-color-text-quiet')));
        expect(toRgba(getComputedStyle(base).backgroundColor)[3], 'quiet remains transparent at rest').to.equal(0);
        expect(contrastRatio(resting, surface), `${mode} resting contrast`).to.be.at.least(4.5);
        try {
          await hoverUntilMatched(base, `${mode} ${variant} quiet button never received hover`);
          await waitUntil(() => toRgba(getComputedStyle(base).backgroundColor)[3] === 255, 'quiet hover fill never rendered');
          const hover = { color: getComputedStyle(base).color, background: getComputedStyle(base).backgroundColor };
          expect(contrastRatio(hover.color, hover.background), `${mode} ${variant} hover contrast`).to.be.at.least(4.5);
          expect(hover.color, 'hover foreground moves away from muted rest').to.not.equal(resting);
          expect(getComputedStyle(base).borderColor, 'hover border remains unchanged').to.equal(restingBorder);
          await sendMouse({ type: 'down' });
          await waitUntil(() => base.matches(':active') && getComputedStyle(base).backgroundColor !== hover.background, 'quiet press fill never rendered');
          const pressed = getComputedStyle(base);
          expect(contrastRatio(pressed.color, pressed.backgroundColor), `${mode} ${variant} pressed contrast`).to.be.at.least(4.5);
          expect(pressed.color, 'press foreground moves beyond hover').to.not.equal(hover.color);
          expect(pressed.borderColor, 'press border remains unchanged').to.equal(restingBorder);
        } finally {
          await resetMouse();
        }
        await waitUntil(() => !base.matches(':hover, :active'), 'quiet pointer state did not clear');
        expect(getComputedStyle(base).color, 'resting foreground returns unchanged').to.equal(resting);
        expect(toRgba(getComputedStyle(base).backgroundColor)[3], 'resting fill returns transparent').to.equal(0);
      });
    }

    it(`preserves ${mode} inherited quiet appearance and public hover overrides in both pointer states`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div style="--lr-button-quiet-color: rgb(80, 100, 120); --lr-button-quiet-border: rgb(70, 80, 90);"><lr-button appearance="quiet" data-lr-theme=${mode} style="--lr-transition-fast: 0s">Save</lr-button></div>`);
      const el = wrapper.querySelector<LyraButton>('lr-button')!;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      expect(getComputedStyle(base).color, 'inherited appearance foreground reaches rest').to.equal('rgb(80, 100, 120)');
      expect(getComputedStyle(base).borderColor).to.equal('rgb(70, 80, 90)');
      try {
        await hoverUntilMatched(base, 'retuned quiet button never received hover');
        await waitUntil(() => getComputedStyle(base).color !== 'rgb(80, 100, 120)', 'retuned quiet pointer foreground never rendered');
        const defaultPointer = getComputedStyle(base).color;
        wrapper.style.setProperty('--lr-button-quiet-color', 'rgb(100, 120, 140)');
        await waitUntil(() => getComputedStyle(base).color !== defaultPointer, 'quiet appearance override did not retune the pointer foreground');
        wrapper.style.setProperty('--lr-button-hover-color', 'rgb(10, 20, 30)');
        wrapper.style.setProperty('--lr-button-hover-border-color', 'rgb(40, 50, 60)');
        await waitUntil(() => getComputedStyle(base).color === 'rgb(10, 20, 30)', 'inherited public hover foreground never rendered');
        expect(getComputedStyle(base).borderColor).to.equal('rgb(40, 50, 60)');
        const hoverFill = getComputedStyle(base).backgroundColor;
        await sendMouse({ type: 'down' });
        await waitUntil(() => base.matches(':active') && getComputedStyle(base).backgroundColor !== hoverFill, 'retuned quiet press never rendered');
        expect(getComputedStyle(base).color, 'public hover foreground also owns press').to.equal('rgb(10, 20, 30)');
        expect(getComputedStyle(base).borderColor).to.equal('rgb(40, 50, 60)');
        el.style.setProperty('--lr-button-hover-color', 'rgb(1, 2, 3)');
        await waitUntil(() => getComputedStyle(base).color === 'rgb(1, 2, 3)', 'local public pointer foreground did not win');
      } finally {
        await resetMouse();
      }
      expect(getComputedStyle(base).color, 'quiet appearance override retains resting precedence').to.equal('rgb(100, 120, 140)');
      expect(getComputedStyle(base).borderColor).to.equal('rgb(70, 80, 90)');
    });
  }
});

describe("lr-button — mapped Shoelace and Web Awesome surface", () => {
  it("keeps Lyra defaults while accepting Shoelace variant spellings", async () => {
    const defaultEl = (await fixture(
      html`<lr-button variant="default">Default</lr-button>`
    )) as LyraButton;
    const primaryEl = (await fixture(
      html`<lr-button variant="primary">Primary</lr-button>`
    )) as LyraButton;
    const textEl = (await fixture(
      html`<lr-button variant="text">Text</lr-button>`
    )) as LyraButton;

    expect(defaultEl.variant).to.equal("neutral");
    expect(defaultEl.appearance).to.equal("accent");
    expect(primaryEl.variant).to.equal("brand");
    expect(textEl.variant).to.equal("neutral");
    expect(textEl.appearance).to.equal("plain");
  });

  it("maps caret, outline, and circle without replacing their Lyra counterparts", async () => {
    const caret = (await fixture(
      html`<lr-button caret>Menu</lr-button>`
    )) as LyraButton;
    expect(caret.caret).to.be.true;
    expect(caret.withCaret).to.be.true;
    expect(
      caret.shadowRoot!.querySelectorAll('[part="caret"]').length
    ).to.equal(1);

    const outlined = (await fixture(
      html`<lr-button outline>Outlined</lr-button>`
    )) as LyraButton;
    const outlinedBase = outlined.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    expect(outlined.outline).to.be.true;
    expect(getComputedStyle(outlinedBase).backgroundColor).to.equal(
      "rgba(0, 0, 0, 0)"
    );

    const circle = (await fixture(
      html`<lr-button circle aria-label="Settings"
        ><svg aria-hidden="true"></svg
      ></lr-button>`
    )) as LyraButton;
    const circleBase = circle.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    const box = circleBase.getBoundingClientRect();
    expect(circle.circle).to.be.true;
    expect(box.width).to.be.closeTo(box.height, 1);
    expect(
      Number.parseFloat(getComputedStyle(circleBase).borderRadius)
    ).to.be.at.least(box.height / 2);
  });

  it("projects prefix/suffix aliases through the same start/end wrappers and parts", async () => {
    const el = (await fixture(html`
      <lr-button>
        <span slot="prefix">Before</span>
        Save
        <span slot="suffix">After</span>
      </lr-button>
    `)) as LyraButton;
    await el.updateComplete;

    const start = el.shadowRoot!.querySelector(
      '[part~="start"]'
    ) as HTMLElement;
    const prefix = el.shadowRoot!.querySelector(
      '[part~="prefix"]'
    ) as HTMLElement;
    const end = el.shadowRoot!.querySelector('[part~="end"]') as HTMLElement;
    const suffix = el.shadowRoot!.querySelector(
      '[part~="suffix"]'
    ) as HTMLElement;
    expect(start.isSameNode(prefix)).to.be.true;
    expect(end.isSameNode(suffix)).to.be.true;
    expect(start.hidden).to.be.false;
    expect(end.hidden).to.be.false;
    expect(start.querySelector('slot[name="prefix"]')).to.exist;
    expect(end.querySelector('slot[name="suffix"]')).to.exist;
  });

  it("honors with-start/with-end as SSR presence hints without requiring assigned content", async () => {
    const el = (await fixture(
      html`<lr-button with-start with-end>Save</lr-button>`
    )) as LyraButton;
    expect(el.withStart).to.be.true;
    expect(el.withEnd).to.be.true;
    expect(
      (el.shadowRoot!.querySelector('[part~="start"]') as HTMLElement).hidden
    ).to.be.false;
    expect(
      (el.shadowRoot!.querySelector('[part~="end"]') as HTMLElement).hidden
    ).to.be.false;
  });

  it("keeps only canonical native submitter attributes", async () => {
    // Deliberately the non-canonical, hyphenated spelling Lit's own default attribute-name
    // conversion would produce for a camelCase property with no explicit `attribute:` override
    // -- exactly what the dev-mode unknown-attribute diagnostic is designed to flag, so it's
    // expected here, not silenced as an oversight.
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    let el: LyraButton;
    try {
      el = (await fixture(html`
        <lr-button
          form-action="/legacy"
          form-enctype="multipart/form-data"
          form-method="post"
          form-no-validate
          form-target="legacy-result"
          >Submit</lr-button
        >
      `)) as LyraButton;
    } finally {
      console.warn = originalWarn;
    }
    expect(el.formAction).to.be.undefined;
    expect(el.formEnctype).to.be.undefined;
    expect(el.formMethod).to.be.undefined;
    expect(el.formNoValidate).to.be.false;
    expect(el.formTarget).to.be.undefined;
    expect(warnings.length).to.be.greaterThan(0);
  });

  it("exposes synchronous required/custom validity and state restoration without changing submitter semantics", async () => {
    const el = (await fixture(
      html`<lr-button required>Submit</lr-button>`
    )) as LyraButton;
    el.strings = { fieldRequired: "Choose a submit action." };
    el.value = "";
    expect(el.required).to.be.true;
    expect(el.validity.valueMissing).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Choose a submit action.");

    el.value = "publish";
    expect(el.checkValidity()).to.be.true;

    el.setCustomValidity("Approval is required");
    expect(el.customError).to.equal("Approval is required");
    expect(el.getAttribute("custom-error")).to.equal("Approval is required");
    expect(el.validity.customError).to.be.true;
    expect(el.reportValidity()).to.be.false;

    el.resetValidity();
    expect(el.customError).to.equal(null);
    expect(el.validity.valid).to.be.true;

    el.formStateRestoreCallback("restored", "restore");
    expect(el.value).to.equal("restored");
  });

  it("publishes disabled/loading/link/icon-button custom states as live rendered facts", async () => {
    const el = (await fixture(html`
      <lr-button href="https://example.com" aria-label="Settings"
        ><svg aria-hidden="true"></svg
      ></lr-button>
    `)) as LyraButton;
    const states = (el as unknown as { internals: ElementInternals }).internals
      .states;
    expect(states.has("link")).to.be.true;
    expect(states.has("icon-button")).to.be.true;
    expect(states.has("disabled")).to.be.false;
    expect(states.has("loading")).to.be.false;

    el.loading = true;
    await el.updateComplete;
    expect(states.has("loading")).to.be.true;
    expect(states.has("disabled")).to.be.true;

    el.loading = false;
    el.disabled = true;
    await el.updateComplete;
    expect(states.has("loading")).to.be.false;
    expect(states.has("disabled")).to.be.true;
  });

  it("strips opener and force-adds the guard whenever target is set, even against an unsafe author rel", async () => {
    const el = (await fixture(html`
      <lr-button href="https://example.com" target="_blank" rel="opener"
        >Open</lr-button
      >
    `)) as LyraButton;
    const anchor = el.shadowRoot!.querySelector(
      'a[part~="base"]'
    ) as HTMLAnchorElement;
    // The author value round-trips on the property (it is settable now) ...
    expect(el.rel).to.equal("opener");
    // ... but `opener` never reaches the rendered anchor, and the guard is force-added.
    const rendered = anchor.getAttribute("rel")!.split(" ");
    expect(rendered).to.not.include("opener");
    expect(rendered).to.include("noopener");
    expect(rendered).to.include("noreferrer");
  });

  it("preserves author rel tokens a migrating wa-/sl- consumer actually uses", async () => {
    // The whole point of making `rel` settable: these survive a wa-/sl- -> lr- rename instead of
    // being silently dropped. With no `target` there is no new browsing context, so no guard is
    // added and the author's tokens render verbatim.
    const el = (await fixture(html`
      <lr-button href="https://example.com" rel="nofollow me"
        >Profile</lr-button
      >
    `)) as LyraButton;
    const anchor = el.shadowRoot!.querySelector(
      'a[part~="base"]'
    ) as HTMLAnchorElement;
    expect(anchor.getAttribute("rel")).to.equal("nofollow me");
  });

  it("merges author tokens with the guard rather than replacing either", async () => {
    const el = (await fixture(html`
      <lr-button href="https://example.com" target="_blank" rel="nofollow"
        >Go</lr-button
      >
    `)) as LyraButton;
    const anchor = el.shadowRoot!.querySelector(
      'a[part~="base"]'
    ) as HTMLAnchorElement;
    const rendered = anchor.getAttribute("rel")!.split(" ");
    expect(rendered).to.include("nofollow");
    expect(rendered).to.include("noopener");
    expect(rendered).to.include("noreferrer");

    // Clearing target drops only the guard, leaving the author's own token intact.
    el.target = undefined;
    await el.updateComplete;
    expect(anchor.getAttribute("rel")).to.equal("nofollow");
  });
});

it("exposes the native validation surface of its form association", async () => {
  const form = (await fixture(html`
    <form>
      <label id="send-label" for="send">Send</label>
      <lr-button id="send" name="action" value="send" type="submit"
        >Send</lr-button
      >
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-button") as LyraButton;
  expect(el.form === form).to.equal(true);
  expect(el.getForm() === form).to.equal(true);
  expect(el.willValidate).to.equal(true);
  expect(el.validity.valid).to.equal(true);
  expect(el.validationMessage).to.equal("");
  expect([...el.labels].map((node) => (node as Element).id)).to.deep.equal([
    "send-label",
  ]);
});

it('tracks a late external label\'s text and releases it after reassociation', async () => {
  const container = (await fixture(html`
    <div><lr-button id="late-button">Send</lr-button></div>
  `)) as HTMLDivElement;
  const el = container.querySelector('lr-button') as LyraButton;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const label = document.createElement('label');
  label.htmlFor = el.id;
  label.textContent = 'Late label';
  container.prepend(label);
  // The first label a page ever gains after connect may wait for the association observer chunk.
  await waitUntil(() => base.getAttribute('aria-label') === 'Late label', 'the late label names the button');

  label.textContent = 'Updated label';
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(base.getAttribute('aria-label')).to.equal('Updated label');

  label.htmlFor = 'another-button';
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(base.hasAttribute('aria-label')).to.equal(false);
});

it('retains generic label support when a full form control loads after the lean button entry', async () => {
  await import('../../lr-input.js');
  const container = (await fixture(html`
    <div>
      <label for="later-generic-control">Loaded later</label>
      <lr-input id="later-generic-control"></lr-input>
    </div>
  `)) as HTMLDivElement;
  const control = container.querySelector('lr-input') as HTMLElement & {
    readonly updateComplete: Promise<unknown>;
  };
  await control.updateComplete;
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  const semantic = control.shadowRoot?.querySelector('input');
  expect(semantic?.getAttribute('aria-label') ?? null).to.equal('Loaded later');
});

it('uses captured ElementInternals labels as the authority instead of rediscovering a DOM label', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(ElementInternals.prototype, 'labels');
  const nativeGet = descriptor?.get;
  expect(typeof nativeGet).to.equal('function');
  const emptyLabels = document.createElement('div').querySelectorAll('label');
  Object.defineProperty(ElementInternals.prototype, 'labels', {
    ...descriptor,
    configurable: true,
    get() {
      return emptyLabels;
    },
  });
  try {
    const container = (await fixture(html`
      <div>
        <label for="captured-label-button">Ignored fallback label</label>
        <lr-button id="captured-label-button">Send</lr-button>
      </div>
    `)) as HTMLDivElement;
    const el = container.querySelector('lr-button') as LyraButton;
    await el.updateComplete;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.hasAttribute('aria-label')).to.equal(false);
  } finally {
    if (descriptor) Object.defineProperty(ElementInternals.prototype, 'labels', descriptor);
  }
});

it('does not claim an implicit label whose first labelable descendant is another control', async () => {
  const label = (await fixture(html`
    <label>Native field <input><lr-button>Send</lr-button></label>
  `)) as HTMLLabelElement;
  const el = label.querySelector('lr-button') as LyraButton;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  await el.updateComplete;
  expect(label.control?.localName).to.equal('input');
  expect(base.hasAttribute('aria-label')).to.equal(false);
});

it('does not re-read every button label for an unrelated root mutation', async () => {
  const container = (await fixture(html`
    <div>
      ${Array.from({ length: 24 }, (_, index) => html`
        <label for=${`indexed-button-${index}`}>Button ${index}</label>
        <lr-button id=${`indexed-button-${index}`}>Action</lr-button>
      `)}
      <p id="unrelated-button-prose">Unrelated prose</p>
    </div>
  `)) as HTMLDivElement;
  const buttons = [...container.querySelectorAll<LyraButton>('lr-button')];
  await Promise.all(buttons.map((button) => button.updateComplete));
  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  const descriptor = Object.getOwnPropertyDescriptor(ElementInternals.prototype, 'labels');
  const nativeGet = descriptor?.get;
  expect(typeof nativeGet).to.equal('function');
  let reads = 0;
  Object.defineProperty(ElementInternals.prototype, 'labels', {
    ...descriptor,
    configurable: true,
    get(this: ElementInternals) {
      reads++;
      return nativeGet!.call(this) as NodeList;
    },
  });
  try {
    container.querySelector('#unrelated-button-prose')!.textContent = 'Changed prose';
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(reads).to.equal(0);
  } finally {
    if (descriptor) Object.defineProperty(ElementInternals.prototype, 'labels', descriptor);
  }
});

it("bars required validity while disabled, loading, or rendered as a link and restores it", async () => {
  const el = (await fixture(html`
    <lr-button required value="">Submit</lr-button>
  `)) as LyraButton;
  expect(el.validity.valueMissing).to.be.true;

  el.disabled = true;
  expect(el.validity.valid).to.be.true;
  el.disabled = false;
  expect(el.validity.valueMissing).to.be.true;

  el.loading = true;
  await el.updateComplete;
  expect(el.validity.valid).to.be.true;
  el.loading = false;
  await el.updateComplete;
  expect(el.validity.valueMissing).to.be.true;

  el.href = "https://example.com";
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector("a")).to.exist;
  expect(el.validity.valid).to.be.true;
  el.href = undefined;
  await el.updateComplete;
  expect(el.validity.valueMissing).to.be.true;
});

it("retains consumer custom validity while validation is barred and restores it afterward", async () => {
  const el = (await fixture(html`<lr-button>Submit</lr-button>`)) as LyraButton;
  el.setCustomValidity("Approval required");
  expect(el.validity.customError).to.be.true;
  el.loading = true;
  await el.updateComplete;
  expect(el.validity.valid).to.be.true;
  el.loading = false;
  await el.updateComplete;
  expect(el.validity.customError).to.be.true;
  expect(el.validationMessage).to.equal("Approval required");
});

it("contains unbroken labels and end adornments in a 320px LTR or RTL allocation", async () => {
  const unbroken = "LocalizedButtonLabel".repeat(48);
  const adornment = "EndAdornment".repeat(48);
  for (const direction of ["ltr", "rtl"] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div
        dir=${direction}
        style="inline-size: 320px; max-inline-size: 320px; overflow: auto"
      >
        <lr-button> ${unbroken}<span slot="end">${adornment}</span> </lr-button>
      </div>
    `);
    const el = wrapper.querySelector("lr-button") as LyraButton;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(
      wrapper.scrollWidth,
      `${direction} wrapper scroll width`
    ).to.be.at.most(wrapper.clientWidth);
    expect(
      el.getBoundingClientRect().width,
      `${direction} host width`
    ).to.be.at.most(wrapper.getBoundingClientRect().width);
    expect(base.scrollWidth, `${direction} base scroll width`).to.be.at.most(
      base.clientWidth
    );
  }
});

it("treats missing light-DOM collections as empty during nested SSR state seeding", () => {
  const el = document.createElement("lr-button") as LyraButton;
  Object.defineProperty(el, "children", {
    configurable: true,
    value: undefined,
  });
  Object.defineProperty(el, "childNodes", {
    configurable: true,
    value: undefined,
  });
  const internals = el as unknown as {
    willUpdate(changed: Map<PropertyKey, unknown>): void;
    startAdornment?: 'graphic' | 'content';
    endAdornment?: 'graphic' | 'content';
    isIconButton: boolean;
  };
  internals.startAdornment = 'graphic';
  internals.endAdornment = 'content';
  internals.isIconButton = true;

  expect(() => internals.willUpdate(new Map())).to.not.throw();
  expect(internals.startAdornment).to.equal(undefined);
  expect(internals.endAdornment).to.equal(undefined);
  expect(internals.isIconButton).to.be.false;
});

it("keeps [part~='base'] border-box -- and sized to a fixed host width -- even when a light-DOM reset gives the host content-box (bug)", async () => {
  // A common global reset ("* { box-sizing: content-box }" or similar) targets the host element
  // directly -- lr-button is a normal light-DOM node, so such a selector does reach :host's own
  // computed box-sizing. [part~='base'] lives in a separate shadow root and declares a literal
  // "box-sizing: border-box" (not "inherit"), so it stays immune regardless: box-sizing is not an
  // inherited CSS property, and a shadow tree only inherits genuinely-inherited properties from
  // :host's computed values in the first place. An explicit host width makes the distinction
  // observable: under content-box a border/padding-bearing host would render wider than its
  // declared width, so this only proves the fix if [part~='base'] (100% of that width) still
  // fits the host's actual rendered box rather than the declared number alone.
  const styleOverride = document.createElement("style");
  styleOverride.textContent =
    "lr-button.content-box-host { box-sizing: content-box; inline-size: 150px; border: 3px solid; padding: 10px; }";
  document.head.append(styleOverride);
  try {
    const el = (await fixture(
      html`<lr-button class="content-box-host">Click</lr-button>`
    )) as LyraButton;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(getComputedStyle(el).boxSizing, "host box-sizing").to.equal(
      "content-box"
    );
    expect(getComputedStyle(base).boxSizing, "base box-sizing").to.equal(
      "border-box"
    );
    const hostRect = el.getBoundingClientRect();
    const baseRect = base.getBoundingClientRect();
    expect(hostRect.width, "content-box host renders wider than its declared 150px").to.be.greaterThan(
      150
    );
    expect(baseRect.width, "base must not exceed the host's own rendered box").to.be.at.most(
      hostRect.width + 0.5
    );
    expect(baseRect.height, "base must not exceed the host's own rendered box").to.be.at.most(
      hostRect.height + 0.5
    );
  } finally {
    styleOverride.remove();
  }
});

it('drops the internal aria-controls relationship once the host idref stops resolving', async function () {
  const control = (await fixture(html`
    <div>
      <lr-button aria-controls="panel-one">Toggle</lr-button>
      <div id="panel-one"></div>
    </div>
  `)) as HTMLDivElement;
  const el = control.querySelector('lr-button') as LyraButton;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement & {
    ariaControlsElements?: Element[] | null;
  };
  if (!('ariaControlsElements' in base)) this.skip();

  expect((base.ariaControlsElements ?? []).map((element) => element.id)).to.deep.equal([
    'panel-one',
  ]);

  // The host attribute now names an id that resolves to nothing (renamed away here) -- the
  // internal control must not keep pointing at the previous panel.
  el.setAttribute('aria-controls', 'panel-missing');
  await el.updateComplete;

  expect((base.ariaControlsElements ?? []).length).to.equal(0);
});

it('forwards host aria-keyshortcuts through button/link changes and removal', async () => {
  const el = await fixture<LyraButton>(html`<lr-button aria-keyshortcuts="Control+B">Toggle</lr-button>`);
  const control = () => el.shadowRoot!.querySelector('button, a')!;
  expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.href = '/settings'; await el.updateComplete;
  expect(control().localName).to.equal('a'); expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.href = ''; await el.updateComplete;
  expect(control().localName).to.equal('button'); expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.removeAttribute('aria-keyshortcuts'); await el.updateComplete;
  expect(control().hasAttribute('aria-keyshortcuts')).to.equal(false);
});

describe('lr-button content-aware shared padding', () => {
  it('keeps the legacy large tier padding while honoring authored padding and larger text', async () => {
    const legacy = await fixture<LyraButton>(html`
      <lr-button size="l" style="--lr-theme-form-control-height-l: 3rem">Save</lr-button>
    `);
    const legacyBase = legacy.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(legacyBase.getBoundingClientRect().height).to.equal(48);
    expect(getComputedStyle(legacyBase).paddingBlock).to.equal('8px');

    const padded = await fixture<LyraButton>(html`
      <lr-button size="l" style="--lr-button-padding-block: 12px">Save</lr-button>
    `);
    const paddedBase = padded.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(getComputedStyle(paddedBase).paddingBlock).to.equal('12px');
    expect(paddedBase.getBoundingClientRect().height).to.be.greaterThan(40);

    const enlarged = await fixture<LyraButton>(html`
      <lr-button size="l" style="--lr-button-font-size: 2rem; line-height: 2">Save</lr-button>
    `);
    const enlargedBase = enlarged.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(getComputedStyle(enlargedBase).fontSize).to.equal('32px');
    expect(enlargedBase.getBoundingClientRect().height).to.be.at.least(64);
  });

  it('grows for wrapping localized labels without clipping the content to its tier', async () => {
    const el = await fixture<LyraButton>(html`
      <lr-button size="l" wrap style="inline-size: 100px" lang="de">Einstellungen dauerhaft speichern</lr-button>
    `);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.getBoundingClientRect().height).to.be.greaterThan(40);
    expect(base.scrollHeight).to.be.at.most(base.clientHeight);
    expect(getComputedStyle(base).overflowY).to.equal('visible');
  });
});

it('supports an inherited font weight override on native button and link surfaces', async () => {
  const group = await fixture<HTMLDivElement>(html`
    <div>
      <lr-button appearance="plain">Save</lr-button>
      <lr-button appearance="plain" href="/settings">Settings</lr-button>
    </div>
  `);
  const buttons = Array.from(group.querySelectorAll<LyraButton>('lr-button'));
  const bases = buttons.map((button) => button.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!);
  for (const base of bases) expect(getComputedStyle(base).fontWeight).to.equal('600');
  group.style.setProperty('--lr-button-font-weight', '400');
  for (const base of bases) expect(getComputedStyle(base).fontWeight).to.equal('400');
});

it('lets an explicit --lr-button-width stretch appearance="link", which stays text-wide by default', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 300px">
      <lr-button appearance="link" style="inline-size: 100%">Plain link</lr-button>
      <lr-button appearance="link" style="inline-size: 100%; --lr-button-width: 100%">Full link</lr-button>
    </div>
  `);
  const [plain, full] = [...wrapper.querySelectorAll('lr-button')] as LyraButton[];
  await Promise.all([plain!.updateComplete, full!.updateComplete]);
  const width = (el: LyraButton) => el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.getBoundingClientRect().width;
  expect(width(full!)).to.equal(300);
  expect(width(plain!)).to.be.below(150);
});
