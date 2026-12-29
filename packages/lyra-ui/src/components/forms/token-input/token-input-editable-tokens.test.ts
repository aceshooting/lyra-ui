import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-token-input.js';
import '../../lr-button.js';
import type { LyraTokenInput } from '../../lr-token-input.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';
import { tokenLabels, tokenLabel, editor, removeButtons, typeInto, press } from '../../../../test/token-input-fixtures.js';

const RULE = "Bash(git status:*)";

describe("editable tokens", () => {
  it("renders byte-identical token markup while editable is unset", async () => {
    const el = (await fixture(
      html`<lr-token-input .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    expect(el.editable, "editable must default to false").to.be.false;
    const token = el.shadowRoot!.querySelector('[part~="token"]') as HTMLElement;
    // Today's markup: <span part="token"><span>alpha</span><button part="remove" …></button></span>
    expect(token.getAttributeNames()).to.deep.equal(["part"]);
    const label = token.querySelector("span") as HTMLElement;
    expect(
      label.getAttributeNames(),
      "the plain label span gains only the `tag__content` part alias"
    ).to.deep.equal(["part"]);
    expect(label.getAttribute("part")).to.equal("tag__content");
    expect(label.textContent).to.equal("alpha");
    expect(
      tokenLabels(el).length,
      "token-label is an editable-only part"
    ).to.equal(0);
    expect(
      editor(el) === null,
      "token-editor is an editable-only part"
    ).to.equal(true);
    expect(
      el
        .shadowRoot!.querySelector('[part~="input-wrapper"]')!
        .getAttribute("role"),
      "the row role is unchanged"
    ).to.equal("group");
  });

  it("opens a focused editor holding the full token when a token is clicked", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${[RULE]}></lr-token-input>`
    )) as LyraTokenInput;
    const label = tokenLabel(el, 0);
    expect(label.textContent).to.equal(RULE);
    label.click();
    await el.updateComplete;
    const field = editor(el)!;
    expect(field != null, "clicking a token opens its editor").to.equal(true);
    expect(
      field.value,
      "the editor holds the whole token, not a delimiter-split fragment"
    ).to.equal(RULE);
    expect(el.shadowRoot!.activeElement!.getAttribute("part")?.split(' ')[0]).to.equal(
      "token-editor"
    );
  });

  it("opens the editor from the keyboard with Enter, Space, and F2", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    for (const key of ["Enter", " ", "F2"]) {
      const event = press(tokenLabel(el, 0), key);
      await el.updateComplete;
      expect(editor(el) != null, `${key} must open the editor`).to.equal(true);
      expect(event.defaultPrevented, `${key} must not also scroll or submit`).to
        .be.true;
      press(editor(el)!, "Escape");
      await el.updateComplete;
    }
  });

  it("commits an edit on Enter and reports the previous value", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${[RULE, "other"]}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    const field = editor(el)!;
    typeInto(field, "Bash(git diff:*)");
    const edited = oneEvent(el, "lr-token-edit-request");
    press(field, "Enter");
    const event = await edited;
    expect(event.cancelable).to.be.true;
    expect(event.detail).to.deep.equal({
      value: "Bash(git diff:*)",
      previousValue: RULE,
      index: 0,
    });
    await el.updateComplete;
    expect(el.value).to.deep.equal(["Bash(git diff:*)", "other"]);
    expect(editor(el) === null, "the editor closes on commit").to.equal(true);
    expect(
      el.shadowRoot!.activeElement!.getAttribute("part")?.split(' ')[0],
      "focus returns to the token"
    ).to.equal("token-label");
  });

  it("keeps the editor open with the edited text intact when a host calls preventDefault() on lr-token-edit-request", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${[RULE, "other"]}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    const field = editor(el)!;
    typeInto(field, "Bash(git diff:*)");
    el.addEventListener("lr-token-edit-request", (e) => e.preventDefault());
    press(field, "Enter");
    await el.updateComplete;
    expect(el.value, "a vetoed edit must not reach value").to.deep.equal([
      RULE,
      "other",
    ]);
    expect(
      editor(el) !== null,
      "the editor stays open so the user can correct it, rather than closing and discarding it"
    ).to.equal(true);
    expect(
      editor(el)!.value,
      "the edited (uncommitted) text is retained"
    ).to.equal("Bash(git diff:*)");
  });

  it("emits exactly one change for a committed edit, even though the editor blurs in the same tick", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    const field = editor(el)!;
    let changes = 0;
    let inputs = 0;
    el.addEventListener("change", () => changes++);
    el.addEventListener("input", () => inputs++);
    typeInto(field, "beta");
    press(field, "Enter");
    // The editor is torn down while focused; a late blur must not commit a second time.
    field.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(el.value).to.deep.equal(["beta"]);
    expect(changes, "one commit is one change").to.equal(1);
    expect(inputs).to.equal(1);
  });

  it("commits an inline edit before relaying its native blur, and never lr-blur", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    const field = editor(el)!;
    typeInto(field, "beta");
    const order: string[] = [];
    el.addEventListener("input", (event) => {
      expect(event instanceof InputEvent).to.be.true;
      order.push("input");
    });
    el.addEventListener("lr-input", (event) => {
      expect((event as CustomEvent).detail).to.deep.equal({ value: ["beta"], previousValue: ["alpha"] });
      order.push("lr-input");
    });
    el.addEventListener("change", (event) => {
      expect(event instanceof CustomEvent).to.be.false;
      order.push("change");
    });
    el.addEventListener("lr-change", () => order.push("lr-change"));
    el.addEventListener("blur", (event) => {
      expect(event instanceof FocusEvent).to.be.true;
      order.push("blur");
    });
    el.addEventListener("lr-blur", () => order.push("lr-blur"));

    field.dispatchEvent(new FocusEvent("blur"));
    await el.updateComplete;
    expect(order).to.deep.equal([
      "input",
      "lr-input",
      "change",
      "lr-change",
      "blur",
    ]);
    // v9 dropped the v8 lr-focus/lr-blur compatibility aliases -- only the native pair remains.
    expect(order).to.not.include("lr-blur");
  });

  it("discards transient edits and drafts without user-change events when disabling the control", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    typeInto(editor(el)!, "beta");
    const main = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
    typeInto(main, "pending-new-token");
    let emitted = 0;
    for (const name of ["input", "change", "lr-token-edit-request"])
      el.addEventListener(name, () => emitted++);

    el.disabled = true;
    await el.updateComplete;

    expect(el.value).to.deep.equal(["alpha"]);
    expect(editor(el) === null, "the inline editor is torn down").to.equal(
      true
    );
    expect(main.value, "an uncommitted new-token draft is discarded").to.equal(
      ""
    );
    expect(emitted, "a lifecycle transition is not a user edit").to.equal(0);
  });

  it("discards an inline edit without emitting when editable is turned off", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    typeInto(editor(el)!, "beta");
    let emitted = 0;
    for (const name of ["input", "change", "lr-token-edit-request"])
      el.addEventListener(name, () => emitted++);

    el.editable = false;
    await el.updateComplete;

    expect(el.value).to.deep.equal(["alpha"]);
    expect(editor(el) === null).to.equal(true);
    expect(emitted).to.equal(0);
  });

  it("discards transient edits and drafts across fieldset disablement and disconnect", async () => {
    const form = (await fixture(html`
      <form>
        <fieldset>
          <lr-token-input editable .value=${["alpha"]}></lr-token-input>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
    const el = form.querySelector("lr-token-input") as LyraTokenInput;
    let emitted = 0;
    for (const name of ["input", "change", "lr-token-edit-request"])
      el.addEventListener(name, () => emitted++);

    tokenLabel(el, 0).click();
    await el.updateComplete;
    typeInto(editor(el)!, "fieldset-edit");
    fieldset.disabled = true;
    await el.updateComplete;
    expect(el.value).to.deep.equal(["alpha"]);
    expect(editor(el) === null).to.equal(true);

    fieldset.disabled = false;
    await el.updateComplete;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    typeInto(editor(el)!, "disconnect-edit");
    typeInto(
      el.shadowRoot!.querySelector("#input") as HTMLInputElement,
      "stale-draft"
    );
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;

    expect(el.value).to.deep.equal(["alpha"]);
    expect(editor(el) === null).to.equal(true);
    expect(
      (el.shadowRoot!.querySelector("#input") as HTMLInputElement).value
    ).to.equal("");
    expect(emitted).to.equal(0);
  });

  it("commits the main draft and opens the editor without doubling change events", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    const main = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
    let changes = 0;
    el.addEventListener("change", () => changes++);
    typeInto(main, "gamma");
    main.dispatchEvent(new Event("blur"));
    tokenLabel(el, 0).click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(["alpha", "gamma"]);
    expect(
      changes,
      "only the draft commit emitted change; opening an editor emits nothing"
    ).to.equal(1);
    expect(editor(el) != null).to.equal(true);
  });

  it("reverts on Escape without emitting", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    const field = editor(el)!;
    let emitted = 0;
    for (const name of ["input", "change", "lr-token-edit-request"])
      el.addEventListener(name, () => emitted++);
    typeInto(field, "beta");
    const event = press(field, "Escape");
    await el.updateComplete;
    expect(el.value).to.deep.equal(["alpha"]);
    expect(emitted, "a reverted edit emits nothing").to.equal(0);
    expect(editor(el) === null).to.equal(true);
    expect(event.defaultPrevented).to.be.true;
    expect(el.shadowRoot!.activeElement!.getAttribute("part")?.split(' ')[0]).to.equal(
      "token-label"
    );
  });

  it("keeps Escape inside an open editor from reaching an enclosing dismissible layer", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    let outer = 0;
    const onKeyDown = (): void => void outer++;
    document.addEventListener("keydown", onKeyDown);
    try {
      press(editor(el)!, "Escape");
    } finally {
      document.removeEventListener("keydown", onKeyDown);
    }
    expect(outer, "the editor consumes its own Escape").to.equal(0);
  });

  it("discards an edit that would duplicate an existing token unless allowDuplicates is set", async () => {
    const el = (await fixture(
      html`<lr-token-input
        editable
        .value=${["alpha", "beta"]}
      ></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 1).click();
    await el.updateComplete;
    let emitted = 0;
    for (const name of ["input", "change", "lr-token-edit-request"])
      el.addEventListener(name, () => emitted++);
    typeInto(editor(el)!, "alpha");
    press(editor(el)!, "Enter");
    await el.updateComplete;
    expect(
      el.value,
      "the colliding edit is discarded, like a duplicate draft"
    ).to.deep.equal(["alpha", "beta"]);
    expect(emitted).to.equal(0);
    expect(editor(el) === null, "the editor still closes").to.equal(true);

    el.allowDuplicates = true;
    await el.updateComplete;
    tokenLabel(el, 1).click();
    await el.updateComplete;
    typeInto(editor(el)!, "alpha");
    press(editor(el)!, "Enter");
    await el.updateComplete;
    expect(el.value).to.deep.equal(["alpha", "alpha"]);
  });

  it("treats an emptied editor as a cancel rather than a removal", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    typeInto(editor(el)!, "   ");
    press(editor(el)!, "Enter");
    await el.updateComplete;
    expect(el.value).to.deep.equal(["alpha"]);
    expect(editor(el) === null).to.equal(true);
  });

  it("gives the token row a roving tabindex that clamps when the token list shrinks", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["a", "b", "c"]}></lr-token-input>`
    )) as LyraTokenInput;
    expect(tokenLabels(el).map((label) => label.tabIndex)).to.deep.equal([
      0, -1, -1,
    ]);

    press(tokenLabel(el, 0), "ArrowRight");
    await el.updateComplete;
    press(tokenLabel(el, 1), "ArrowRight");
    await el.updateComplete;
    expect(tokenLabels(el).map((label) => label.tabIndex)).to.deep.equal([
      -1, -1, 0,
    ]);
    expect(el.shadowRoot!.activeElement!.textContent).to.equal("c");

    el.value = ["a"];
    await el.updateComplete;
    expect(
      tokenLabels(el).map((label) => label.tabIndex),
      "the roving index must clamp instead of leaving no tab stop"
    ).to.deep.equal([0]);
  });

  it('moves real focus to the nearest token when a controlled value shrink removes the focused tail', async () => {
    const el = (await fixture(html`
      <lr-token-input
        editable
        .value=${['alpha', 'beta', 'gamma']}
      ></lr-token-input>
    `)) as LyraTokenInput;
    tokenLabel(el, 2).focus();
    expect(el.shadowRoot!.activeElement === tokenLabel(el, 2)).to.equal(true);

    el.value = ['alpha', 'beta'];
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement === tokenLabel(el, 1)).to.equal(true);
    expect(tokenLabel(el, 1).textContent).to.equal('beta');
  });

  for (const passedOn of [false, true]) {
    it(`${passedOn ? 'does not scroll' : 'scrolls'} to the nearest token when a focus handler ${passedOn ? 'passed' : 'did not pass'} the focus on`, async () => {
      const root = await fixture(html`<div><lr-token-input editable .value=${['alpha', 'beta', 'gamma']}></lr-token-input><input aria-label="Outside"></div>`);
      const el = root.querySelector('lr-token-input')!;
      const outside = root.querySelector('input')!;
      await el.updateComplete;
      tokenLabel(el, 2).focus();
      const next = tokenLabel(el, 1);
      let scrolled = 0;
      next.scrollIntoView = () => { scrolled += 1; };
      if (passedOn) next.addEventListener('focusin', () => outside.focus(), { once: true });
      el.value = ['alpha', 'beta'];
      await el.updateComplete;
      expect(document.activeElement === (passedOn ? outside : el)).to.equal(true);
      expect(scrolled).to.equal(passedOn ? 0 : 1);
    });
  }

  it('moves real focus to the nearest remove action when a pristine default shrinks', async () => {
    const el = (await fixture(html`
      <lr-token-input
        editable
        value='["alpha","beta","gamma"]'
      ></lr-token-input>
    `)) as LyraTokenInput;
    const focused = removeButtons(el)[2]!;
    focused.focus();
    expect(el.shadowRoot!.activeElement === focused).to.equal(true);

    el.defaultValue = ['alpha', 'beta'];
    await el.updateComplete;

    expect(el.value).to.deep.equal(['alpha', 'beta']);
    expect(el.shadowRoot!.activeElement === removeButtons(el)[1]).to.equal(
      true
    );
  });

  it('falls back to the surviving remove action when the captured token-label surface stops existing because editable was turned off before the repair applied', async () => {
    const el = (await fixture(html`
      <lr-token-input editable .value=${['alpha', 'beta']}></lr-token-input>
    `)) as LyraTokenInput;
    tokenLabel(el, 1).focus();
    expect(el.shadowRoot!.activeElement === tokenLabel(el, 1)).to.equal(true);

    // Both synchronous, same task: the shrink captures a 'label' repair target, then editable
    // turns off before that repair is applied in `updated()`, so no token-label part exists
    // anywhere once the row re-renders.
    el.value = ['alpha'];
    el.editable = false;
    await el.updateComplete;

    expect(el.value).to.deep.equal(['alpha']);
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.matches('[part~="remove"]'),
      'focus must land on the remaining remove action instead of being lost to the body'
    ).to.equal(true);
  });

  it('does not reclaim focus moved outside after a controlled shrink', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-token-input
          editable
          .value=${['alpha', 'beta']}
        ></lr-token-input>
        <button type="button">Outside</button>
      </div>
    `);
    const el = wrapper.querySelector('lr-token-input') as LyraTokenInput;
    const outside = wrapper.querySelector('button')!;
    tokenLabel(el, 1).focus();

    el.value = ['alpha'];
    outside.focus();
    await el.updateComplete;

    expect(el.ownerDocument.activeElement === outside).to.equal(true);
  });

  it('swaps the roving arrow keys under dir="rtl"', async () => {
    const wrapper = await fixture(html`
      <div dir="rtl">
        <lr-token-input editable .value=${["a", "b"]}></lr-token-input>
      </div>
    `);
    const el = wrapper.querySelector("lr-token-input") as LyraTokenInput;
    await el.updateComplete;
    press(tokenLabel(el, 0), "ArrowLeft");
    await el.updateComplete;
    expect(tokenLabels(el).map((label) => label.tabIndex)).to.deep.equal([
      -1, 0,
    ]);
    press(tokenLabel(el, 1), "ArrowRight");
    await el.updateComplete;
    expect(tokenLabels(el).map((label) => label.tabIndex)).to.deep.equal([
      0, -1,
    ]);
  });

  it("navigates back with plain ArrowLeft, and jumps with Home/End, outside rtl", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["a", "b", "c"]}></lr-token-input>`
    )) as LyraTokenInput;
    press(tokenLabel(el, 0), "ArrowRight");
    await el.updateComplete;
    expect(tokenLabels(el).map((label) => label.tabIndex)).to.deep.equal([
      -1, 0, -1,
    ]);

    const back = press(tokenLabel(el, 1), "ArrowLeft");
    await el.updateComplete;
    expect(back.defaultPrevented).to.be.true;
    expect(tokenLabels(el).map((label) => label.tabIndex)).to.deep.equal([
      0, -1, -1,
    ]);
    expect(el.shadowRoot!.activeElement!.textContent).to.equal("a");

    const end = press(tokenLabel(el, 0), "End");
    await el.updateComplete;
    expect(end.defaultPrevented).to.be.true;
    expect(tokenLabels(el).map((label) => label.tabIndex)).to.deep.equal([
      -1, -1, 0,
    ]);
    expect(el.shadowRoot!.activeElement!.textContent).to.equal("c");

    const home = press(tokenLabel(el, 2), "Home");
    await el.updateComplete;
    expect(home.defaultPrevented).to.be.true;
    expect(tokenLabels(el).map((label) => label.tabIndex)).to.deep.equal([
      0, -1, -1,
    ]);
    expect(el.shadowRoot!.activeElement!.textContent).to.equal("a");
  });

  it("removes disabled token labels from focus, exposes state, and restores one roving stop", async () => {
    const el = (await fixture(
      html`<lr-token-input
        editable
        disabled
        .value=${["alpha", "beta"]}
      ></lr-token-input>`
    )) as LyraTokenInput;
    expect(
      tokenLabels(el).map((label) => label.hasAttribute("tabindex"))
    ).to.deep.equal([false, false]);
    expect(
      tokenLabels(el).map((label) => label.getAttribute("aria-disabled"))
    ).to.deep.equal(["true", "true"]);
    tokenLabel(el, 0).focus();
    expect(
      el.shadowRoot!.activeElement?.getAttribute("part")?.split(' ')[0] ?? ""
    ).to.not.equal("token-label");
    press(tokenLabel(el, 0), "Enter");
    await el.updateComplete;
    expect(
      editor(el) === null,
      "Enter must not open an editor while disabled"
    ).to.equal(true);
    press(tokenLabel(el, 0), "ArrowRight");
    await el.updateComplete;
    expect(
      tokenLabels(el).map((label) => label.hasAttribute("tabindex"))
    ).to.deep.equal([false, false]);

    el.disabled = false;
    await el.updateComplete;
    expect(tokenLabels(el).map((label) => label.tabIndex)).to.deep.equal([
      0, -1,
    ]);
    expect(
      tokenLabels(el).map((label) => label.getAttribute("aria-disabled"))
    ).to.deep.equal(["false", "false"]);

    tokenLabel(el, 1).focus();
    await el.updateComplete;
    el.disabled = true;
    await el.updateComplete;
    expect(
      el.shadowRoot!.activeElement?.getAttribute("part")?.split(' ')[0] ?? ""
    ).to.not.equal("token-label");
    expect(
      tokenLabels(el).map((label) => label.hasAttribute("tabindex"))
    ).to.deep.equal([false, false]);
  });

  it("applies the same token focus contract to live fieldset disablement", async () => {
    const form = (await fixture(html`
      <form>
        <fieldset>
          <lr-token-input editable .value=${["alpha", "beta"]}></lr-token-input>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
    const el = form.querySelector("lr-token-input") as LyraTokenInput;
    tokenLabel(el, 1).focus();
    await el.updateComplete;

    fieldset.disabled = true;
    await el.updateComplete;
    expect(
      tokenLabels(el).map((label) => label.hasAttribute("tabindex"))
    ).to.deep.equal([false, false]);
    expect(
      tokenLabels(el).map((label) => label.getAttribute("aria-disabled"))
    ).to.deep.equal(["true", "true"]);
    expect(
      el.shadowRoot!.activeElement?.getAttribute("part")?.split(' ')[0] ?? ""
    ).to.not.equal("token-label");

    fieldset.disabled = false;
    await el.updateComplete;
    expect(tokenLabels(el).map((label) => label.tabIndex)).to.deep.equal([
      -1, 0,
    ]);
    expect(
      tokenLabels(el).map((label) => label.getAttribute("aria-disabled"))
    ).to.deep.equal(["false", "false"]);
  });

  it("does not paint enabled hover feedback on a disabled editable token", async () => {
    const el = (await fixture(html`
      <lr-token-input
        editable
        style="--lr-token-input-action-hover-bg: rgb(1, 2, 3)"
        .value=${["alpha"]}
      ></lr-token-input>
    `)) as LyraTokenInput;
    const label = tokenLabel(el, 0);
    try {
      await hoverUntilMatched(label, "token label never reported :hover");
      await waitUntil(
        () => getComputedStyle(label).backgroundColor === "rgb(1, 2, 3)",
        "enabled hover background never eased to the configured colour"
      );

      el.disabled = true;
      await el.updateComplete;
      await waitUntil(
        () => getComputedStyle(label).backgroundColor === "rgba(0, 0, 0, 0)",
        "disabled token background never eased back to transparent"
      );
    } finally {
      await resetMouse();
    }
  });

  it("themes edit and remove hover/pressed surfaces independently", async function () {
    // Four live pointer surfaces require several Playwright browser-command round-trips. Keep
    // their full-sweep contention budget scoped to this rendered contract.
    this.timeout(15_000);
    const el = (await fixture(html`
      <lr-token-input
        editable
        style="
          --lr-token-input-edit-hover-bg: rgb(1, 2, 3);
          --lr-token-input-edit-active-bg: rgb(4, 5, 6);
          --lr-token-input-remove-hover-bg: rgb(7, 8, 9);
          --lr-token-input-remove-active-bg: rgb(10, 11, 12);
        "
        .value=${["alpha"]}
      ></lr-token-input>
    `)) as LyraTokenInput;
    const label = tokenLabel(el, 0);
    let remove = el.shadowRoot!.querySelector('[part~="remove"]') as HTMLElement;
    try {
      await sendMouse({ type: "move", position: center(label) });
      // A remote mouse command completing is not a paint barrier in Firefox. Poll each live
      // pseudo-class surface while its pointer state is still held instead of snapshotting once.
      await waitUntil(
        () => getComputedStyle(label).backgroundColor === "rgb(1, 2, 3)",
        "the edit hover surface never painted"
      );
      await sendMouse({ type: "down" });
      await waitUntil(
        () => getComputedStyle(label).backgroundColor === "rgb(4, 5, 6)",
        "the edit pressed surface never painted"
      );
      await sendMouse({ type: "move", position: [0, 0] });
      await sendMouse({ type: "up" });

      await el.updateComplete;
      const openedEditor = editor(el);
      if (openedEditor) {
        press(openedEditor, "Escape");
        await el.updateComplete;
      }
      remove = el.shadowRoot!.querySelector('[part~="remove"]') as HTMLElement;
      await sendMouse({ type: "move", position: center(remove) });
      await waitUntil(
        () => getComputedStyle(remove).backgroundColor === "rgb(7, 8, 9)",
        "the remove hover surface never painted"
      );
      await sendMouse({ type: "down" });
      await waitUntil(
        () => getComputedStyle(remove).backgroundColor === "rgb(10, 11, 12)",
        "the remove pressed surface never painted"
      );
      await sendMouse({ type: "up" });
    } finally {
      await resetMouse();
    }
  });

  it('keeps an inline draft and focus across unchanged bindings but accepts an in-place value edit', async () => {
    const source = ['alpha'];
    const el = await fixture<LyraTokenInput>(html`<lr-token-input editable .value=${source}></lr-token-input>`);
    tokenLabel(el, 0).click();
    await el.updateComplete;
    const field = editor(el)!;
    typeInto(field, 'uncommitted');
    await el.updateComplete;

    for (const binding of [source, [...source]]) {
      el.value = binding;
      await el.updateComplete;
      expect(editor(el) === field).to.equal(true);
      expect(el.shadowRoot!.activeElement === field).to.equal(true);
      expect(field.value).to.equal('uncommitted');
      expect(el.value).to.deep.equal(['alpha']);
    }

    source[0] = 'replacement';
    el.value = source;
    await el.updateComplete;
    expect(el.value).to.deep.equal(['replacement']);
    expect(editor(el) === null).to.equal(true);
    expect(el.shadowRoot!.activeElement === tokenLabel(el, 0)).to.equal(true);
  });

  it("closes an open editor and discards its draft when a different token is removed out from under it", async () => {
    const el = (await fixture(
      html`<lr-token-input
        editable
        .value=${["alpha", "beta", "gamma"]}
      ></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 1).click(); // open the editor on 'beta'
    await el.updateComplete;
    typeInto(editor(el)!, "uncommitted-edit");
    const removeButtons = el.shadowRoot!.querySelectorAll('[part~="remove"]');
    (removeButtons[0] as HTMLButtonElement).click(); // remove 'alpha' while 'beta' is mid-edit
    await el.updateComplete;
    expect(
      el.value,
      "alpha is removed and beta's uncommitted edit is discarded rather than committed against a stale index"
    ).to.deep.equal(["beta", "gamma"]);
    expect(
      editor(el) === null,
      "the editor must close rather than keep editing a reindexed token"
    ).to.equal(true);
  });

  it("is a no-op when Escape is pressed twice on the same already-closing editor", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    const field = editor(el)!;
    press(field, "Escape"); // closes the editor (state updates synchronously; DOM not yet re-rendered)
    const second = press(field, "Escape"); // same stale node; cancelEdit() is already a no-op
    await el.updateComplete;
    expect(
      second.defaultPrevented,
      "Escape is still consumed even once the editor state is already closed"
    ).to.be.true;
    expect(el.value).to.deep.equal(["alpha"]);
    expect(editor(el) === null).to.equal(true);
    expect(el.shadowRoot!.activeElement!.getAttribute("part")?.split(' ')[0]).to.equal(
      "token-label"
    );
  });

  it("ignores a stale click on a token label whose index no longer exists after a synchronous removal", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    const label = tokenLabel(el, 0);
    const removeBtn = el.shadowRoot!.querySelector(
      '[part~="remove"]'
    ) as HTMLButtonElement;
    removeBtn.click(); // synchronously empties `value`; Lit has not yet re-rendered the stale `label` out
    label.click(); // stale DOM node still bound to index 0, now out of range
    await el.updateComplete;
    expect(el.value, "the token stays removed").to.deep.equal([]);
    expect(
      editor(el) === null,
      "an out-of-range stale click must not open an editor"
    ).to.equal(true);
  });

  it("ignores a stale arrow-key press on a token label removed via a synchronous update", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    const label = tokenLabel(el, 0);
    el.value = []; // synchronous mutation; the stale `label` node is still live in the shadow DOM
    press(label, "ArrowRight"); // must not throw or resurrect a roving index into an empty list
    await el.updateComplete;
    expect(el.value).to.deep.equal([]);
    expect(tokenLabels(el).length, "no tokens left to roam").to.equal(0);
  });

  it("does not remove the last token when Backspace is pressed inside an open editor", async () => {
    const el = (await fixture(
      html`<lr-token-input
        editable
        .value=${["alpha", "beta"]}
      ></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    typeInto(editor(el)!, "");
    press(editor(el)!, "Backspace");
    await el.updateComplete;
    expect(el.value).to.deep.equal(["alpha", "beta"]);
  });

  it("keeps focus() and the validity anchor on the main input while an editor is open", async () => {
    const el = (await fixture(
      html`<lr-token-input
        editable
        required
        .value=${["alpha"]}
      ></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    expect(editor(el) != null).to.equal(true);
    typeInto(editor(el)!, "beta");
    el.focus();
    expect(
      el.shadowRoot!.activeElement!.id,
      "focus() must reach the main input, not the editor"
    ).to.equal("input");
    await el.updateComplete;
    // A blur commit applies the edit but must not pull focus back onto the token.
    expect(el.value).to.deep.equal(["beta"]);
    expect(el.shadowRoot!.activeElement!.id).to.equal("input");
  });

  it("does not open an editor while disabled", async () => {
    const el = (await fixture(
      html`<lr-token-input
        editable
        disabled
        .value=${["alpha"]}
      ></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    expect(editor(el) === null).to.equal(true);
  });

  it('discards a stale keyboard commit whose Enter lands in the same task disablement starts', async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${['alpha']}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    const field = editor(el)!;
    typeInto(field, 'beta');
    let emitted = 0;
    for (const name of ['input', 'change', 'lr-token-edit-request'])
      el.addEventListener(name, () => emitted++);

    // Synchronous disablement; the stale editor is still rendered until the next Lit update.
    el.disabled = true;
    press(field, 'Enter');
    expect(
      el.value,
      'a same-task disabled Enter must not commit the edit'
    ).to.deep.equal(['alpha']);
    expect(emitted).to.equal(0);
  });

  it('contains a stale editor input delivered during same-task disablement', async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${['alpha']}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    const field = editor(el)!;
    let relayed = 0;
    el.addEventListener('input', () => relayed++);

    el.disabled = true;
    field.value = 'stale edit';
    field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));

    expect((el as unknown as { editDraft: string }).editDraft).to.equal('');
    expect(el.value).to.deep.equal(['alpha']);
    expect(relayed).to.equal(0);
  });

  it('contains a stale native focus on the token editor in the same task that disablement starts', async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${['alpha']}></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    const field = editor(el)!;
    let hostFocuses = 0;
    el.addEventListener('focus', () => hostFocuses++);

    el.disabled = true;
    field.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));
    expect(
      hostFocuses,
      'a same-task disabled editor focus must not relay through the host'
    ).to.equal(0);
  });

  it("localizes the token edit accessible name via .strings", async () => {
    const el = (await fixture(
      html`<lr-token-input editable .value=${["alpha"]}></lr-token-input>`
    )) as LyraTokenInput;
    expect(tokenLabel(el, 0).getAttribute("aria-label")).to.equal(
      "Edit alpha"
    );
    el.strings = { tokenInputEditWithContext: "Modifier {label}" };
    await el.updateComplete;
    expect(tokenLabel(el, 0).getAttribute("aria-label")).to.equal(
      "Modifier alpha"
    );
  });

  it("is accessible with an open token editor", async () => {
    const el = (await fixture(
      html`<lr-token-input
        editable
        label="Permissions"
        .value=${[RULE, "other"]}
      ></lr-token-input>`
    )) as LyraTokenInput;
    tokenLabel(el, 0).click();
    await el.updateComplete;
    expect(
      editor(el) != null,
      "the axe run must cover the open-editor state"
    ).to.equal(true);
    await expect(el).to.be.accessible();
  });
});

describe("delimiter", () => {
  it("inserts a literal comma instead of committing when delimiter is null", async () => {
    const el = (await fixture(
      html`<lr-token-input .delimiter=${null}></lr-token-input>`
    )) as LyraTokenInput;
    const main = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
    typeInto(main, "a,b");
    const comma = press(main, ",");
    expect(
      comma.defaultPrevented,
      "a comma is just a character when delimiter is null"
    ).to.be.false;
    expect(el.value).to.deep.equal([]);
    press(main, "Enter");
    await el.updateComplete;
    expect(el.value, "a null delimiter must not split the draft").to.deep.equal(
      ["a,b"]
    );
  });

  it('maps delimiter="none" and delimiter="" to a null delimiter from an attribute', async () => {
    const el = (await fixture(
      html`<lr-token-input delimiter="none"></lr-token-input>`
    )) as LyraTokenInput;
    expect(el.delimiter).to.equal(null);
    const main = el.shadowRoot!.querySelector("#input") as HTMLInputElement;
    typeInto(main, "a,b");
    press(main, "Enter");
    await el.updateComplete;
    expect(el.value).to.deep.equal(["a,b"]);

    el.setAttribute("delimiter", "");
    expect(
      el.delimiter,
      "an empty delimiter must not explode the draft into characters"
    ).to.equal(null);
    el.setAttribute("delimiter", ";");
    expect(el.delimiter).to.equal(";");
    el.removeAttribute("delimiter");
    expect(
      el.delimiter,
      "removing the attribute restores the default"
    ).to.equal(",");
  });
});

// -- Degraded-DOM form-association fallback ---------------------------------

describe("ElementInternals fallback", () => {
  /** Mirrors a DOM implementation without form-association support: token edits must still work
   *  and the internals writes must degrade to no-ops instead of throwing. */
  const withoutAttachInternals = async (
    impl: undefined | (() => never),
    assertion: (el: LyraTokenInput) => void | Promise<void>
  ): Promise<void> => {
    const proto = HTMLElement.prototype as unknown as {
      attachInternals?: unknown;
    };
    const original = proto.attachInternals;
    if (impl === undefined) delete proto.attachInternals;
    else proto.attachInternals = impl;
    try {
      const el = (await fixture(
        html`<lr-token-input .value=${["alpha"]}></lr-token-input>`
      )) as LyraTokenInput;
      await el.updateComplete;
      await assertion(el);
    } finally {
      proto.attachInternals = original;
    }
  };

  it("still accepts token changes when attachInternals is missing", async () => {
    await withoutAttachInternals(undefined, async (el) => {
      el.value = ["alpha", "beta"];
      await el.updateComplete;
      expect(el.value).to.deep.equal(["alpha", "beta"]);
    });
  });

  it("still accepts token changes when attachInternals throws", async () => {
    await withoutAttachInternals(
      () => {
        throw new DOMException("unsupported");
      },
      async (el) => {
        el.value = ["gamma"];
        await el.updateComplete;
        expect(el.value).to.deep.equal(["gamma"]);
      }
    );
  });
});
