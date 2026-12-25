import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-button.js';
import type { LyraButton } from './button.class.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { sendKeys } from '@web/test-runner-commands';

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

  it('floors button tiers at 44px on coarse pointers except appearance="link", while keeping per-tier overrides live', async () => {
    const tiers = ['2xs', 'xs', 's', 'small', 'm', 'medium', 'l', 'large', 'xl'] as const;
    for (const size of tiers) {
      const el = await fixture<LyraButton>(html`<lr-button size=${size}>Go</lr-button>`);
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const restore = forceCoarsePointer(el);
      try {
        const expected = size === 'xl' ? 56 : 44;
        expect(getComputedStyle(base).minBlockSize, `coarse size=${size}`).to.equal(`${expected}px`);
        expect(base.getBoundingClientRect().height, `coarse height size=${size}`).to.be.at.least(expected);
      } finally {
        restore();
      }
    }

    // Unset default (m) and plain appearance also take the 44px touch floor; link appearance stays unfloored.
    const defaultBtn = await fixture<LyraButton>(html`<lr-button>Go</lr-button>`);
    const plainBtn = await fixture<LyraButton>(html`<lr-button appearance="plain" size="s">Go</lr-button>`);
    const linkBtn = await fixture<LyraButton>(html`<lr-button appearance="link" size="s">Retry</lr-button>`);
    const restoreAppearances = forceCoarsePointer(defaultBtn);
    try {
      expect(getComputedStyle(defaultBtn.shadowRoot!.querySelector('[part~="base"]')!).minBlockSize).to.equal('44px');
      expect(getComputedStyle(plainBtn.shadowRoot!.querySelector('[part~="base"]')!).minBlockSize).to.equal('44px');
      expect(getComputedStyle(linkBtn.shadowRoot!.querySelector('[part~="base"]')!).minBlockSize).to.equal('0px');
    } finally {
      restoreAppearances();
    }

    // Consumer per-tier --lr-button-size-* properties override the coarse-pointer floor cleanly.
    for (const [size, prop] of [
      ['xs', '--lr-button-size-xs'],
      ['s', '--lr-button-size-s'],
      ['m', '--lr-button-size-m'],
      ['l', '--lr-button-size-l'],
    ] as const) {
      const el = await fixture<LyraButton>(html`<lr-button size=${size}>Go</lr-button>`);
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const restore = forceCoarsePointer(el);
      try {
        el.style.setProperty(prop, '34px');
        expect(getComputedStyle(base).minBlockSize, `${size} smaller override`).to.equal('34px');
        el.style.setProperty(prop, '52px');
        expect(getComputedStyle(base).minBlockSize, `${size} larger override`).to.equal('52px');
      } finally {
        restore();
      }
    }
  });

  it('updates adornment wrappers and icon-only state via delegated slotchange and omits default empty value reflection', async () => {
    const el = await fixture<LyraButton>(html`<lr-button>Save</lr-button>`);
    expect(el.hasAttribute('value'), 'default empty value is not reflected').to.equal(false);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const startWrap = el.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!;
    const endWrap = el.shadowRoot!.querySelector<HTMLElement>('[part~="end"]')!;
    expect(startWrap.hidden).to.equal(true);
    expect(endWrap.hidden).to.equal(true);
    expect(base.hasAttribute('data-icon-button')).to.equal(false);

    const prefix = document.createElement('span');
    prefix.slot = 'start';
    prefix.textContent = '+';
    el.append(prefix);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(startWrap.hidden).to.equal(false);

    prefix.remove();
    const suffix = document.createElement('span');
    suffix.slot = 'end';
    suffix.textContent = '>';
    el.append(suffix);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(startWrap.hidden).to.equal(true);
    expect(endWrap.hidden).to.equal(false);

    // Replace text label with an icon-only default slot child and verify icon-button detection updates.
    suffix.remove();
    el.setAttribute('aria-label', 'Save');
    el.textContent = '';
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    el.append(icon);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(base.hasAttribute('data-icon-button')).to.equal(true);
    expect(endWrap.hidden).to.equal(true);
  });
});

it('writes only the attributes a plain button needs while it mounts', async () => {
  const el = document.createElement('lr-button') as LyraButton;
  el.textContent = 'Save';
  const removed: string[] = [];
  const original = el.removeAttribute;
  el.removeAttribute = function counted(name: string) { removed.push(name); original.call(this, name); };
  document.body.append(el);
  await el.updateComplete;
  expect(removed.filter((name) => ['pill', 'circle', 'outline', 'wrap', 'loading', 'with-caret'].includes(name)))
    .to.deep.equal([]);
  el.loading = true;
  await el.updateComplete;
  expect(el.hasAttribute('loading')).to.equal(true);
  el.removeAttribute('loading');
  expect(el.loading).to.equal(false);
  el.remove();
});
