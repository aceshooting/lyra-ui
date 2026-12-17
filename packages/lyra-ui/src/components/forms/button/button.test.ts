import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-button.js';
import type { LyraButton } from './button.class.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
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
