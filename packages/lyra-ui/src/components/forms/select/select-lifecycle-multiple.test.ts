import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { assertCallsBaseWillUpdate } from '../../../../test/contracts/form-lifecycle.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import type { PropertyValues } from 'lit';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';
import type { LyraOption } from '../../lr-option.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { chooseOption } from '../../../testing/interaction-drivers.js';
import { basic, requiredItem, trigger, rows, multi, tags, overflowTag, clearButton } from '../../../../test/select-fixtures.js';

describe('collecting already-slotted options without relying on the initial slotchange', () => {
  it('populates options and lets chooseOption() succeed when the initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow that one event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to the <slot> itself,
    // before the slot's own bubble-phase `@slotchange` binding (`collectOptions`) ever sees it.
    const a = document.createElement('lr-option') as LyraOption;
    a.value = 'a';
    a.textContent = 'Apple';
    const b = document.createElement('lr-option') as LyraOption;
    b.value = 'b';
    b.textContent = 'Banana';
    const el = document.createElement('lr-select') as LyraSelect;
    el.append(a, b);
    document.body.append(el);
    // Synchronously after connect: `renderRoot` already exists (created in the constructor,
    // before the first render), well before the browser can dispatch the initial event.
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true, once: true }
    );
    try {
      await el.updateComplete;
      // Give a real initial slotchange (queued around slot assignment) time to arrive and be
      // swallowed, so the assertions below only see whatever `firstUpdated()` alone collected.
      await waitUntil(() => intercepted === 1, 'the initial slotchange was intercepted');
      expect(
        intercepted,
        "a real browser does fire the slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all"
      ).to.equal(1);
      el.open = true;
      await el.updateComplete;
      const values = Array.from(rows(el)).map((row) => row.dataset['value']);
      expect(
        values,
        "firstUpdated() collected the already-slotted options and rendered a row per option, with no slotchange ever reaching the component's own listener"
      ).to.deep.equal(['a', 'b']);
      await chooseOption(el, 'b');
      expect(el.value).to.equal('b');
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection does not double-apply declarative selection', async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed
    // initial `slotchange` fire for the same batch. The diagnostic listener below proves the
    // second (real) firing actually happened, so this test exercises the double-invocation path
    // it claims to, rather than accidentally passing because the browser only fired the event
    // once (or fixture timing let `firstUpdated()` win a race that never actually repeats).
    const a = document.createElement('lr-option') as LyraOption;
    a.value = 'a';
    a.textContent = 'Apple';
    const b = document.createElement('lr-option') as LyraOption;
    b.value = 'b';
    b.textContent = 'Banana';
    b.selected = true;
    const el = document.createElement('lr-select') as LyraSelect;
    el.append(a, b);
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      () => realSlotchangeCount++,
      { capture: true }
    );
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the real initial slotchange fired');
      expect(
        realSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      // Same outcome as the suppressed-event test above: one seeded selection, no duplicated
      // rows, no thrown error from a second pass over an already-known element set.
      expect(el.value, 'the declaratively-selected option wins, exactly once').to.equal('b');
      el.open = true;
      await el.updateComplete;
      const values = Array.from(rows(el)).map((row) => row.dataset['value']);
      expect(values).to.deep.equal(['a', 'b']);
    } finally {
      el.remove();
    }
  });
});

describe("adoptedCallback", () => {
  it('resolves both public transition promises when adoption supersedes settling', async () => {
    const el = await fixture<LyraSelect>(html`
      <lr-select><lr-option value="a">Apple</lr-option></lr-select>
    `);
    const opened = el.show();
    await el.updateComplete;
    (el as unknown as { adoptedCallback(): void }).adoptedCallback();
    // wait-reason: Bound the pending open transition after adoption cancels its paint.
    expect(await Promise.race([opened.then(() => true), aTimeout(100).then(() => false)])).to.equal(true);

    const closed = el.hide();
    await el.updateComplete;
    (el as unknown as { adoptedCallback(): void }).adoptedCallback();
    // wait-reason: Bound the pending close transition after adoption cancels its paint.
    expect(await Promise.race([closed.then(() => true), aTimeout(100).then(() => false)])).to.equal(true);
  });
  it("tears down positioning cleanup and pending listeners when adopted into another document", async () => {
    const el = (await fixture(
      html`<lr-select open><lr-option value="a">Apple</lr-option></lr-select>`
    )) as LyraSelect;
    await el.updateComplete;
    // Opening while connected sets a live positioning `cleanup` callback (see `updated()`).
    expect(
      (el as unknown as { cleanup?: () => void }).cleanup,
      "a live popup has a cleanup callback"
    ).to.not.equal(undefined);
    (el as unknown as { adoptedCallback(): void }).adoptedCallback();
    expect(
      (el as unknown as { cleanup?: () => void }).cleanup,
      "adoption tears the cleanup down"
    ).to.equal(undefined);
  });

  it("no-ops when adopted with no positioning cleanup pending", () => {
    const el = document.createElement("lr-select") as LyraSelect;
    expect(() =>
      (el as unknown as { adoptedCallback(): void }).adoptedCallback()
    ).to.not.throw();
  });

  it("moves a live overlay between real documents without retaining old stack or listeners", async () => {
    const root = (await fixture(html`
      <div>
        <lr-select open><lr-option value="a">Apple</lr-option></lr-select>
        <iframe title="Adoption target"></iframe>
      </div>
    `)) as HTMLElement;
    const el = root.querySelector("lr-select") as LyraSelect;
    const frame = root.querySelector("iframe") as HTMLIFrameElement;
    await waitUntil(
      () => Boolean(frame.contentDocument?.body),
      "the iframe document never became ready"
    );
    await el.updateComplete;
    const oldHandle = (
      el as unknown as {
        overlayHandle?: { isActive(): boolean; isTopmost(): boolean };
      }
    ).overlayHandle;
    expect(oldHandle?.isActive()).to.be.true;
    expect(oldHandle?.isTopmost()).to.be.true;
    expect(el.style.getPropertyValue("--lr-overlay-stack-index")).to.not.equal(
      ""
    );

    const frameDocument = frame.contentDocument!;
    frameDocument.adoptNode(el);
    await el.updateComplete;
    expect(el.ownerDocument === frameDocument).to.be.true;
    expect(el.open, "real adoption runs the disconnect close invariant").to.be
      .false;
    expect(
      oldHandle?.isActive(),
      "the old document no longer owns a stack entry"
    ).to.be.false;
    expect(
      el.style.getPropertyValue("--lr-overlay-stack-index"),
      "the old stack lease is released"
    ).to.equal("");
    expect(
      (el as unknown as { popupController: { pointer: { document?: Document } } })
        .popupController.pointer.document === undefined
    ).to.be.true;

    frameDocument.body.append(el);
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    const newHandle = (
      el as unknown as {
        overlayHandle?: { isActive(): boolean; isTopmost(): boolean };
      }
    ).overlayHandle;
    expect(newHandle?.isActive()).to.be.true;
    expect(newHandle?.isTopmost()).to.be.true;
    expect(
      newHandle === oldHandle,
      "reconnect gets a new owner-document stack entry"
    ).to.be.false;
    expect(
      (el as unknown as { popupController: { pointer: { document?: Document } } })
        .popupController.pointer.document === frameDocument,
      "the capture listener belongs only to the adopted document"
    ).to.be.true;
    expect(el.style.getPropertyValue("--lr-overlay-stack-index")).to.not.equal(
      ""
    );

    document.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(el.open, "the former owner document has no listener left behind").to
      .be.true;
    frameDocument.dispatchEvent(
      new frame.contentWindow!.PointerEvent("pointerdown", {
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;
    expect(el.open, "the new owner document dismisses the reconnected overlay")
      .to.be.false;
  });
});

describe("reconnectOpenPopup (connectedCallback re-arming)", () => {
  // `disconnectedCallback()` always resets `open` back to `false` (see the test above), so
  // `connectedCallback()`'s `hasUpdated && open` gate for `reconnectOpenPopup()` can only ever be
  // satisfied by flipping `open` back on again *while still detached*, before reconnecting --
  // mirroring a drag-drop reparent that wants the popup to reappear already open.

  it("re-arms positioning when open is restored before reconnecting", async () => {
    const el = (await fixture(
      html`<lr-select open hoist><lr-option value="x">X</lr-option></lr-select>`
    )) as LyraSelect;
    await el.updateComplete;
    const parent = el.parentElement!;
    el.remove();
    await el.updateComplete;
    expect(el.open, "disconnecting closed it").to.be.false;

    el.open = true;
    await el.updateComplete;
    parent.appendChild(el);
    await el.updateComplete;
    // wait-reason: asserting the queued reconnect handler did not close the select (negative assertion)
    await aTimeout(20);

    expect(el.open).to.be.true;
    expect(
      (el as unknown as { cleanup?: () => void }).cleanup,
      "reconnectOpenPopup() re-armed the positioning cleanup"
    ).to.not.equal(undefined);
    el.remove();
  });

  it("tears down and replaces an already-live cleanup when called again while still open", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    await el.show();
    const before = (el as unknown as { cleanup?: () => void }).cleanup;
    expect(before, "show() already set a live cleanup").to.not.equal(undefined);
    (el as unknown as { reconnectOpenPopup(): void }).reconnectOpenPopup();
    const after = (el as unknown as { cleanup?: () => void }).cleanup;
    expect(
      after,
      "reconnectOpenPopup() replaced the live cleanup with a fresh one"
    ).to.not.equal(undefined);
  });

  it("no-ops if the element is disconnected again before its queued microtask runs", async () => {
    const el = (await fixture(
      html`<lr-select open><lr-option value="x">X</lr-option></lr-select>`
    )) as LyraSelect;
    await el.updateComplete;
    const parent = el.parentElement!;
    el.remove();
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;

    parent.appendChild(el);
    el.remove(); // synchronously, before the microtask connectedCallback() just queued can run
    await el.updateComplete;
    // wait-reason: asserting the queued reconnect handler does nothing after a synchronous remove (negative assertion)
    await aTimeout(20);

    expect(el.isConnected).to.be.false;
  });

  it("no-ops if open is toggled off again before its queued microtask runs", async () => {
    const el = (await fixture(
      html`<lr-select open><lr-option value="x">X</lr-option></lr-select>`
    )) as LyraSelect;
    await el.updateComplete;
    const parent = el.parentElement!;
    el.remove();
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;

    parent.appendChild(el);
    el.open = false; // synchronously, before the microtask connectedCallback() just queued can run
    await el.updateComplete;
    // wait-reason: asserting the queued reconnect handler does not reopen the select (negative assertion)
    await aTimeout(20);

    expect(el.open).to.be.false;
    el.remove();
  });
});

describe("bindDocumentPointer (internal, defensive guards)", () => {
  it("no-ops when called while disconnected", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    await el.updateComplete;
    el.remove();
    expect(() =>
      (el as unknown as { popupController: { bindPointer(): void } }).popupController.bindPointer()
    ).to.not.throw();
  });

  it("is idempotent for an already-bound owner document", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    await el.show();
    const pointer = (el as unknown as { popupController: { pointer: { listener?: unknown } } })
      .popupController.pointer;
    const before = pointer.listener;
    expect(before, "show() already bound a listener").to.not.equal(undefined);
    (el as unknown as { popupController: { bindPointer(): void } }).popupController.bindPointer();
    const after = pointer.listener;
    expect(
      after,
      "rebinding for the same document is a no-op, not a fresh listener"
    ).to.equal(before);
  });
});

describe("host click() forwarding", () => {
  it("forwards host click() to the internal trigger button, opening the listbox", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    expect(el.open).to.be.false;
    el.click();
    await el.updateComplete;
    expect(el.open).to.be.true;
  });

  it("does not forward click() when the trigger is disabled, matching a native disabled <button>", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    el.disabled = true;
    await el.updateComplete;
    el.click();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });
});

describe("lifecycle super calls", () => {
  const LyraSelectCtor = customElements.get("lr-select")!;

  it("calls super.willUpdate so a future LyraElement/mixin lifecycle hook stays wired in", async () => {
    await assertCallsBaseWillUpdate('lr-select', async () =>
      (await fixture(basic())) as LyraSelect
    );
  });

  it("calls super.updated so a future LyraElement/mixin lifecycle hook stays wired in", async () => {
    const proto = LyraElement.prototype as unknown as {
      updated: (changed: PropertyValues) => void;
    };
    const original = proto.updated;
    let calledOnSelect = false;
    proto.updated = function (
      this: LyraElement,
      changed: PropertyValues
    ): void {
      if (this instanceof LyraSelectCtor) calledOnSelect = true;
      original.call(this, changed);
    };
    try {
      const el = (await fixture(basic())) as LyraSelect;
      await el.updateComplete;
      expect(calledOnSelect).to.be.true;
    } finally {
      proto.updated = original;
    }
  });
});

describe("multiple", () => {
  /**
   * Regression: `value`'s setter truncates to a single entry while `multiple` is still (or
   * defaults to) `false` -- a `.value=${array}` binding placed before a later `.multiple=${true}`
   * in the same template (Lit commits property bindings in source order) permanently dropped every
   * entry past the first, with no error, event, or recovery path.
   */
  it("resolves an initial multi-value binding set before multiple in the same template", async () => {
    const el = (await fixture(html`
      <lr-select .value=${["a", "c"]} .multiple=${true}>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
        <lr-option value="c">Cherry</lr-option>
      </lr-select>
    `)) as LyraSelect;
    await el.updateComplete;

    expect(el.value).to.deep.equal(["a", "c"]);
  });

  it("resolves an initial default-value binding set before multiple in the same template", async () => {
    const el = (await fixture(html`
      <lr-select .defaultValue=${["a", "c"]} .multiple=${true}>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
        <lr-option value="c">Cherry</lr-option>
      </lr-select>
    `)) as LyraSelect;
    await el.updateComplete;

    expect(el.defaultValue).to.deep.equal(["a", "c"]);
    expect(el.value).to.deep.equal(["a", "c"]);
  });

  it("exposes an array value and keeps the listbox open while picking several options", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    expect(el.multiple).to.be.true;
    expect(el.value).to.deep.equal([]);

    el.open = true;
    await el.updateComplete;
    requiredItem(rows(el), 0, 'first option row').click();
    await el.updateComplete;
    expect(el.open, "the listbox stays open in multiple mode").to.be.true;
    requiredItem(rows(el), 2, 'third option row').click();
    await el.updateComplete;

    expect(el.value).to.deep.equal(["a", "c"]);
    expect(
      [...rows(el)].map((row) => row.getAttribute("aria-selected"))
    ).to.deep.equal(["true", "false", "true"]);
  });

  it("toggles a already-selected row back off and emits the new array", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.value = ["a", "b"];
    el.open = true;
    await el.updateComplete;

    const detail: unknown[] = [];
    el.addEventListener("lr-change", (e) =>
      detail.push((e as CustomEvent).detail)
    );
    requiredItem(rows(el), 0, 'first option row').click();
    await el.updateComplete;

    expect(el.value).to.deep.equal(["b"]);
    expect(detail).to.deep.equal([{ value: ["b"], previousValue: ["a", "b"], data: [undefined] }]);
  });

  it("renders one tag per selected option instead of a single label", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.value = ["a", "b"];
    await el.updateComplete;
    expect(tags(el).map((tag) => tag.textContent!.trim())).to.deep.equal([
      "Apple",
      "Banana",
    ]);
  });

  it("exposes every selected label once through a genuinely visually-hidden current-value node", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.maxOptionsVisible = 1;
    el.value = ["a", "b", "c"];
    await el.updateComplete;

    const currentValue = trigger(el).querySelector<HTMLElement>(
      '[part="display-input"]'
    )!;
    expect(currentValue.textContent?.trim()).to.equal("Apple, Banana, Cherry");
    expect(currentValue.classList.contains("sr-only")).to.be.true;
    expect(getComputedStyle(currentValue).visibility).to.equal("visible");
    expect(
      trigger(el).getAttribute("aria-describedby")?.split(/\s+/)
    ).to.include(currentValue.id);
    expect(
      [...el.shadowRoot!.querySelectorAll('[part="tag__content"]')].every(
        (content) => content.getAttribute("aria-hidden") === "true"
      ),
      "painted chips do not duplicate the trigger value in the accessibility tree"
    ).to.be.true;
    expect(overflowTag(el)!.getAttribute("aria-hidden")).to.equal("true");
  });

  it("marks the listbox as multi-selectable, rendering both ARIA states", async () => {
    const single = (await fixture(basic())) as LyraSelect;
    expect(
      single
        .shadowRoot!.querySelector('[part="listbox"]')!
        .getAttribute("aria-multiselectable")
    ).to.equal("false");
    const el = (await fixture(multi())) as LyraSelect;
    expect(
      el
        .shadowRoot!.querySelector('[part="listbox"]')!
        .getAttribute("aria-multiselectable")
    ).to.equal("true");
  });

  it("submits every selected value under the control name", async () => {
    const form = (await fixture(html`
      <form>
        <lr-select name="fruit" multiple>
          <lr-option value="a">Apple</lr-option>
          <lr-option value="b">Banana</lr-option>
        </lr-select>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-select") as LyraSelect;
    el.value = ["a", "b"];
    await el.updateComplete;
    expect(new FormData(form).getAll("fruit")).to.deep.equal(["a", "b"]);
  });

  it("preserves duplicate-valued option occurrences through pick, tags, removal, FormData, and restoration", async () => {
    const form = (await fixture(html`
      <form>
        <lr-select name="fruit" multiple>
          <lr-option value="same">First occurrence</lr-option>
          <lr-option value="same">Second occurrence</lr-option>
        </lr-select>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-select") as LyraSelect;
    const options = [...el.querySelectorAll("lr-option")] as LyraOption[];
    el.open = true;
    await el.updateComplete;
    requiredItem(rows(el), 0, 'first duplicate option row').click();
    requiredItem(rows(el), 1, 'second duplicate option row').click();
    await el.updateComplete;

    expect(el.value).to.deep.equal(["same", "same"]);
    expect(el.selectedOptions).to.deep.equal(options);
    expect(tags(el).map((tag) => tag.textContent!.trim())).to.deep.equal([
      "First occurrence",
      "Second occurrence",
    ]);
    expect(new FormData(form).getAll("fruit")).to.deep.equal(["same", "same"]);

    const removeButtons = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
        '[part~="tag__remove-button"]'
      ),
    ];
    requiredItem(removeButtons, 1, 'second tag remove button').click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(["same"]);
    expect(el.selectedOptions).to.deep.equal([options[0]]);

    el.formStateRestoreCallback('["same","same"]', "restore");
    await el.updateComplete;
    expect(el.value).to.deep.equal(["same", "same"]);
    expect(el.selectedOptions).to.deep.equal(options);
  });

  it("contributes no form entry at all while unnamed", async () => {
    const form = (await fixture(html`
      <form>
        <lr-select multiple>
          <lr-option value="a">Apple</lr-option>
        </lr-select>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-select") as LyraSelect;
    el.value = ["a"];
    await el.updateComplete;
    expect([...new FormData(form).keys()]).to.deep.equal([]);
  });

  it("restores a multiple selection from persisted state, and a plain string in single mode", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.formStateRestoreCallback('["a","c"]', "restore");
    expect(el.value).to.deep.equal(["a", "c"]);
    expect(() =>
      el.formStateRestoreCallback('{"not":"an array"}', "restore")
    ).to.not.throw();
    expect(el.value).to.deep.equal([]);

    const single = (await fixture(basic())) as LyraSelect;
    single.formStateRestoreCallback("b", "restore");
    expect(single.value).to.equal("b");
  });

  it("restores an empty selection from genuinely malformed (unparsable) persisted state", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.value = ["a", "b"];
    expect(el.value).to.deep.equal(["a", "b"]);
    // Unlike `{"not":"an array"}` above (valid JSON that simply isn't an array), this string fails
    // `JSON.parse()` itself, exercising the catch clause rather than the array-shape check.
    expect(() =>
      el.formStateRestoreCallback("not valid json{", "restore")
    ).to.not.throw();
    expect(el.value).to.deep.equal([]);
  });

  it("collapses to the first selected value when `multiple` is turned off with several selected", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.value = ["a", "b", "c"];
    await el.updateComplete;
    expect(el.value).to.deep.equal(["a", "b", "c"]);

    el.multiple = false;
    await el.updateComplete;
    expect(
      el.value,
      "only the first selection survives leaving multiple mode"
    ).to.equal("a");
    expect(el.selectedOptions.map((option) => option.value)).to.deep.equal([
      "a",
    ]);
  });

  it("stays invalid while required and empty, and validates once anything is selected", async () => {
    const el = (await fixture(html`
      <lr-select multiple required>
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    expect(el.validity.valueMissing).to.be.true;
    el.value = ["a"];
    expect(el.validity.valueMissing).to.be.false;
  });

  it("seeds every declaratively-selected option and restores them all on form.reset()", async () => {
    const form = (await fixture(html`
      <form>
        <lr-select name="fruit" multiple>
          <lr-option value="a" selected>Apple</lr-option>
          <lr-option value="b">Banana</lr-option>
          <lr-option value="c" selected>Cherry</lr-option>
        </lr-select>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-select") as LyraSelect;
    await el.updateComplete;
    expect(el.value).to.deep.equal(["a", "c"]);

    el.value = ["b"];
    form.reset();
    expect(el.value).to.deep.equal(["a", "c"]);
  });

  it("removes the last selected value with Backspace on the trigger", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.value = ["a", "b"];
    await el.updateComplete;
    let changes = 0;
    el.addEventListener("change", () => changes++);
    trigger(el).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Backspace",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.deep.equal(["a"]);
    expect(changes).to.equal(1);
  });

  it("ignores removing a value that is not selected, or while disabled", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.value = ["a", "b"];
    await el.updateComplete;
    const removeValue = (value: string): void => {
      const selected = el.value as string[];
      (el as unknown as { removeValueAt(index: number): void }).removeValueAt(
        selected.indexOf(value)
      );
    };

    el.disabled = true;
    removeValue("a");
    expect(
      el.value,
      "disabled blocks removal even of a selected value"
    ).to.deep.equal(["a", "b"]);

    el.disabled = false;
    removeValue("not-selected");
    expect(el.value, "removing an unselected value is a no-op").to.deep.equal([
      "a",
      "b",
    ]);

    removeValue("a");
    expect(el.value).to.deep.equal(["b"]);
  });

  it("focuses the trigger when removing the last remaining tag leaves no remove buttons behind", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.value = ["a"];
    await el.updateComplete;
    const removeButton = el.shadowRoot!.querySelector(
      '[part~="tag__remove-button"]'
    ) as HTMLButtonElement;
    removeButton.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal([]);
    expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.contain(
      "trigger"
    );
  });

  it("ignores a stale remove action after the selected values change", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.value = ["a", "b"];
    await el.updateComplete;
    const stale = el.shadowRoot!.querySelector(
      '[part~="tag__remove-button"]'
    ) as HTMLButtonElement;

    el.value = ["b"];
    stale.click();
    await el.updateComplete;

    expect(el.value).to.deep.equal(["b"]);
  });

  it("never removes an already-selected option through closed-state type-ahead", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.value = ["a"];
    await el.updateComplete;
    trigger(el).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "A",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.deep.equal(["a"]);

    // Let the ~500ms type-ahead buffer lapse, so the next keystroke starts a fresh search
    // instead of extending this one into 'ab'.
    // wait-reason: the type-ahead buffer reset (~500 ms real timer) is the behavior under test
    await aTimeout(600);
    trigger(el).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "B",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(el.value).to.deep.equal(["a", "b"]);
  });

  it("continues closed type-ahead past selected occurrences to the next unselected match", async () => {
    const el = (await fixture(html`
      <lr-select multiple>
        <lr-option value="same">Apple</lr-option>
        <lr-option value="same">Apricot</lr-option>
        <lr-option value="same">Avocado</lr-option>
      </lr-select>
    `)) as LyraSelect;
    el.open = true;
    await el.updateComplete;
    const optionRows = rows(el);
    requiredItem(optionRows, 0, 'first type-ahead option row').click();
    requiredItem(optionRows, 2, 'third type-ahead option row').click();
    el.open = false;
    await el.updateComplete;

    // The last selected occurrence is Avocado, so the bounded circular search first encounters
    // the already-selected Apple before reaching the unselected same-valued Apricot occurrence.
    trigger(el).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "A",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;

    expect(el.value).to.deep.equal(["same", "same", "same"]);
    expect(el.selectedOptions.map((option) => option.label)).to.deep.equal([
      "Apple",
      "Avocado",
      "Apricot",
    ]);
  });

  it("is accessible with tags rendered and the listbox open", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.label = "Fruit";
    el.value = ["a", "b"];
    await el.show();
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="listbox"]')!).opacity).to.equal('1');
    await expect(el).to.be.accessible();
  });
});

describe("max-options-visible", () => {
  const many = async (): Promise<LyraSelect> =>
    (await fixture(html`
      <lr-select multiple>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
        <lr-option value="c">Cherry</lr-option>
        <lr-option value="d">Date</lr-option>
        <lr-option value="e">Elderberry</lr-option>
      </lr-select>
    `)) as LyraSelect;

  it('defaults to three tags and collapses the rest behind a "+N" indicator', async () => {
    const el = await many();
    expect(el.maxOptionsVisible).to.equal(3);
    el.strings = { selectSelectedOverflow: "+{n} more" };
    el.value = ["a", "b", "c", "d", "e"];
    await el.updateComplete;

    expect(tags(el).length).to.equal(4);
    expect(overflowTag(el)!.textContent!.trim()).to.equal("+2 more");
  });

  it("shows every tag with no indicator when set to 0", async () => {
    const el = await many();
    el.maxOptionsVisible = 0;
    el.value = ["a", "b", "c", "d", "e"];
    await el.updateComplete;
    expect(tags(el).length).to.equal(5);
    expect(overflowTag(el) === null).to.equal(true);
  });

  it("falls back to three for a non-finite attribute value", async () => {
    const el = await many();
    el.setAttribute("max-options-visible", "not-a-number");
    await el.updateComplete;
    expect(el.maxOptionsVisible).to.equal(3);
  });

  it("formats the hidden count with the effective locale", async () => {
    expectLocaleFallback('ar-EG', ['select', 'removeWithContext']);
    const el = await many();
    el.locale = "ar-EG";
    el.strings = { selectSelectedOverflow: "+{n}" };
    el.value = ["a", "b", "c", "d", "e"];
    await el.updateComplete;
    expect(overflowTag(el)!.textContent!.trim()).to.equal(
      `+${new Intl.NumberFormat("ar-EG").format(2)}`
    );
  });
});

describe("with-clear", () => {
  it("renders no clear button until there is something to clear", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    el.withClear = true;
    await el.updateComplete;
    expect(clearButton(el) === null).to.equal(true);

    el.value = "b";
    await el.updateComplete;
    expect(clearButton(el) !== null).to.equal(true);
  });

  it("stays absent while unset, even with a value", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    el.value = "b";
    await el.updateComplete;
    expect(clearButton(el) === null).to.equal(true);
  });

  it("clear() no-ops while disabled, or with nothing selected", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    el.withClear = true;
    await el.updateComplete;
    const clear = (): void => (el as unknown as { clear(): void }).clear();
    let clears = 0;
    el.addEventListener("lr-clear", () => clears++);

    clear();
    expect(clears, "nothing selected to begin with").to.equal(0);

    el.value = "a";
    el.disabled = true;
    clear();
    expect(
      clears,
      "disabled blocks clearing even with something selected"
    ).to.equal(0);
    expect(el.value).to.equal("a");

    el.disabled = false;
    clear();
    expect(clears).to.equal(1);
    expect(el.value).to.equal("");
  });

  it("clears the selection and announces it once", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    el.withClear = true;
    el.value = "b";
    await el.updateComplete;

    const seen: string[] = [];
    for (const type of ["input", "change", "lr-change", "lr-clear"]) {
      el.addEventListener(type, () => seen.push(type));
    }
    clearButton(el)!.click();
    await el.updateComplete;

    expect(el.value).to.equal("");
    expect(seen).to.deep.equal(["input", "change", "lr-change", "lr-clear"]);
    expect(clearButton(el) === null).to.equal(true);
  });

  it("clears every value at once in multiple mode", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.withClear = true;
    el.value = ["a", "b"];
    await el.updateComplete;
    clearButton(el)!.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal([]);
  });

  it("does not open the listbox when the clear button is pressed", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    el.withClear = true;
    el.value = "b";
    await el.updateComplete;
    clearButton(el)!.click();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  it("carries a localized accessible name and the shared icon-button hit-area floor", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    el.withClear = true;
    el.value = "b";
    el.strings = { clear: "Alles löschen" };
    await el.updateComplete;

    const button = clearButton(el)!;
    expect(button.getAttribute("aria-label")).to.equal("Alles löschen");
    const box = button.getBoundingClientRect();
    expect(box.width).to.be.at.least(36);
    expect(box.height).to.be.at.least(36);
  });

  it("disables the clear button alongside the rest of the control", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    el.withClear = true;
    el.value = "b";
    el.disabled = true;
    await el.updateComplete;
    expect(clearButton(el)!.disabled).to.be.true;
  });

  it("reserves an inline-end band on the trigger so its content never runs under the button", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    const base = getComputedStyle(trigger(el)).paddingInlineEnd;
    el.withClear = true;
    el.value = "b";
    await el.updateComplete;
    expect(getComputedStyle(trigger(el)).paddingInlineEnd).to.equal("36px");
    expect(base).to.not.equal("40px");
  });

  it("moves the clear button to the trailing edge under RTL", async () => {
    const ltr = (await fixture(basic())) as LyraSelect;
    ltr.withClear = true;
    ltr.value = "b";
    await ltr.updateComplete;
    const ltrTrigger = trigger(ltr).getBoundingClientRect();
    expect(clearButton(ltr)!.getBoundingClientRect().right).to.be.closeTo(
      ltrTrigger.right,
      2
    );

    const wrapper = await fixture(html`
      <div dir="rtl">
        <lr-select with-clear>
          <lr-option value="a">Apple</lr-option>
          <lr-option value="b">Banana</lr-option>
        </lr-select>
      </div>
    `);
    const rtl = wrapper.querySelector("lr-select") as LyraSelect;
    rtl.value = "b";
    await rtl.updateComplete;
    const rtlTrigger = trigger(rtl).getBoundingClientRect();
    expect(clearButton(rtl)!.getBoundingClientRect().left).to.be.closeTo(
      rtlTrigger.left,
      2
    );
  });

  it("paints pointer and keyboard feedback on the clear button", async () => {
    const el = await fixture<LyraSelect>(basic());
    el.withClear = true;
    el.value = "b";
    el.style.setProperty("--lr-focus-ring-color", "rgb(7, 8, 9)");
    await el.updateComplete;
    const control = clearButton(el)!;
    const rest = getComputedStyle(control).color;
    try {
      await hoverUntilMatched(control, "the clear button must receive hover");
      await waitUntil(() => getComputedStyle(control).color !== rest);
    } finally {
      await resetMouse();
    }
    await focusByKeyboard(control);
    expect(getComputedStyle(control).outlineColor).to.equal("rgb(7, 8, 9)");
    expect(getComputedStyle(control).outlineStyle).to.equal("solid");
  });

  it("is accessible with the clear button rendered", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    el.label = "Fruit";
    el.withClear = true;
    el.value = "b";
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});
