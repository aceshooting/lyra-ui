import { measureListboxRow } from '../../../../test/row-style.js';
import { fixture, expect, oneEvent, html, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-option.js';
import '../../lr-input.js';
import '../../lr-select.js';
import '../../lr-button.js';
import '../../lr-token-input.js';
import '../../lr-color-picker.js';
import '../../lr-segmented.js';
import type { LyraCombobox } from '../../lr-combobox.js';
import type { LyraOption } from '../../lr-option.js';
import { chooseOption } from '../../../testing/interaction-drivers.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import { settleComboboxSource } from '../../../../test/wtr-combobox.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';

beforeEach(() => rearmDevWarnings('lr-combobox-source-rejected'));

async function typeQuery(el: LyraCombobox, text: string) {
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.value = text;
  input.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      composed: true,
      data: text,
      inputType: "insertText",
    })
  );
  await el.updateComplete;
  return input;
}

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
    const el = document.createElement('lr-combobox') as LyraCombobox;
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
      const values = Array.from(
        el.renderRoot!.querySelectorAll<HTMLElement>('[part="option"]')
      ).map((row) => row.dataset['value']);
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
    const el = document.createElement('lr-combobox') as LyraCombobox;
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
      const values = Array.from(
        el.renderRoot!.querySelectorAll<HTMLElement>('[part="option"]')
      ).map((row) => row.dataset['value']);
      expect(values).to.deep.equal(['a', 'b']);
    } finally {
      el.remove();
    }
  });
});

describe("row state feedback on the already-selected option", () => {


  const openWithSelectedMiddleRow = async (): Promise<LyraCombobox> => {
    const el = (await fixture(html`
      <lr-combobox data-lr-theme-scope
        value="b"
        style="--lr-transition-fast: 0s; --lr-combobox-option-active-bg: rgb(1, 2, 3);"
      >
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
        <lr-option value="c">Cherry</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    const shown = oneEvent(el, 'lr-after-show');
    el.open = true;
    await el.updateComplete;
    // The listbox is placed by the Floating UI positioner a tick after the open render, so a
    // getBoundingClientRect() taken before that points the pointer at the pre-placement box.
    await shown;
    return el;
  };

  it("keeps the active-descendant highlight visible after arrowing onto the selected row", async () => {
    const el = await openWithSelectedMiddleRow();
    const input = el.shadowRoot!.querySelector<HTMLInputElement>(
      '[part="combobox-input"]'
    )!;
    // Driven through the component's own keyboard handling rather than by hand-stamping
    // [data-active], so this covers the rendered aria-activedescendant highlight itself.
    for (const key of ["ArrowUp", "ArrowDown"]) {
      input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      await el.updateComplete;
    }
    const active = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="option"][data-active]'
    )!;
    expect(
      active.getAttribute("aria-selected"),
      "the arrowed-to row is the selected one"
    ).to.equal("true");
    expect(
      getComputedStyle(active).backgroundColor,
      "aria-activedescendant highlight on the selected row"
    ).to.equal("rgb(1, 2, 3)");
  });

  const measureRow = (pick: (rows: HTMLElement[]) => HTMLElement) =>
    measureListboxRow(openWithSelectedMiddleRow, pick);

  it("hovers and presses the selected row exactly like an unselected one", async function () {
    const control = await measureRow(
      (rows) => rows.find((row) => row.getAttribute("aria-selected") !== "true")!
    );
    const selected = await measureRow(
      (rows) => rows.find((row) => row.getAttribute("aria-selected") === "true")!
    );
    expect(control.hover, "an unselected row hovers to the row tint").to.equal(
      "rgb(1, 2, 3)"
    );
    expect(selected.hover, "hovered selected row").to.equal(control.hover);
    // Compared against the unselected row rather than asserted absolutely: an option cancels its
    // own mousedown, and Firefox suppresses :active for a cancelled activation while Chromium
    // keeps it. Equality is the contract either way -- the selected row must not be the only one
    // without pressed feedback.
    expect(selected.press, "pressed selected row").to.equal(control.press);
  });
});

describe("source AbortSignal and configurable debounce", () => {
  it("passes an AbortSignal and aborts the prior request when a newer query supersedes it", async () => {
    const el = (await fixture(
      html`<lr-combobox></lr-combobox>`
    )) as LyraCombobox;
    const signals: AbortSignal[] = [];
    el.source = (_query: string, { signal }: { signal: AbortSignal }) => {
      signals.push(signal);
      return new Promise(() => {
        /* never resolves — kept in-flight so a newer query must abort it */
      });
    };
    el.open = true;
    await el.updateComplete;
    await settleComboboxSource(el);

    await typeQuery(el, "newer");
    await settleComboboxSource(el);

    expect(signals.length).to.equal(2);
    expect(
      signals[0]!.aborted,
      "the first request should be aborted by the second"
    ).to.equal(true);
    expect(
      signals[1]!.aborted,
      "the current request should still be live"
    ).to.equal(false);
  });

  it("aborts the in-flight request on disconnect", async () => {
    const el = (await fixture(
      html`<lr-combobox></lr-combobox>`
    )) as LyraCombobox;
    let captured!: AbortSignal;
    el.source = (_query: string, { signal }: { signal: AbortSignal }) => {
      captured = signal;
      return new Promise(() => {});
    };
    el.open = true;
    await el.updateComplete;
    await settleComboboxSource(el);
    expect(captured.aborted).to.equal(false);

    el.remove();
    await el.updateComplete;
    expect(captured.aborted).to.equal(true);
  });

  it("remains compatible with a legacy single-argument source", async () => {
    const el = (await fixture(
      html`<lr-combobox></lr-combobox>`
    )) as LyraCombobox;
    // A source that ignores the options bag (the pre-7.x signature) must still work.
    const legacy = ((query: string) =>
      Promise.resolve([
        { value: "x", label: `Result "${query}"` },
      ])) as unknown as typeof el.source;
    el.source = legacy;
    el.open = true;
    await el.updateComplete;
    await settleComboboxSource(el);
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="option"] [part="option-label"]')!
        .textContent
    ).to.contain('Result ""');
  });

  it("honours a custom sourceDelay (sanitized to a finite non-negative duration)", async () => {
    const el = (await fixture(
      html`<lr-combobox source-delay="0"></lr-combobox>`
    )) as LyraCombobox;
    await el.updateComplete;
    expect(el.sourceDelay).to.equal(0);
    el.sourceDelay = -50;
    expect(el.sourceDelay, "negative clamps to 0").to.equal(0);
    el.sourceDelay = Number.NaN;
    expect(el.sourceDelay, "NaN falls back to the default").to.equal(200);
  });
});

describe("explicitly empty host aria-label", () => {
  it("keeps the combobox input explicitly unnamed instead of substituting the localized fallback", async () => {
    const explicit = (await fixture(
      html`<lr-combobox aria-label=""><lr-option value="a">A</lr-option></lr-combobox>`
    )) as LyraCombobox;
    await explicit.updateComplete;
    const input = explicit.shadowRoot!.querySelector('[part="combobox-input"]')!;
    expect(input.hasAttribute("aria-label")).to.equal(true);
    expect(input.getAttribute("aria-label")).to.equal("");

    const omitted = (await fixture(
      html`<lr-combobox><lr-option value="a">A</lr-option></lr-combobox>`
    )) as LyraCombobox;
    await omitted.updateComplete;
    expect(
      omitted.shadowRoot!.querySelector('[part="combobox-input"]')!.getAttribute("aria-label")
    ).to.equal("Combobox");
  });
});

describe('visible-options cap', () => {
  function manyOptions(count: number): unknown[] {
    return Array.from(
      { length: count },
      (_unused, index) => html`<lr-option value=${`v${index}`}>Option ${index}</lr-option>`,
    );
  }

  async function openWith(attrs: string, count = 30): Promise<LyraCombobox> {
    const el = (await fixture(
      html`<lr-combobox>${manyOptions(count)}</lr-combobox>`,
    )) as LyraCombobox;
    if (attrs) {
      const [name, value] = attrs.split('=');
      el.setAttribute(name!, value!);
    }
    el.open = true;
    await el.updateComplete;
    await aTimeout(0);
    return el;
  }

  const listbox = (el: LyraCombobox): HTMLElement =>
    el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

  it('imposes no bound of its own while unset', async () => {
    const el = await openWith('');
    expect(el.visibleOptions).to.equal(undefined);
    expect(
      listbox(el).style.getPropertyValue('max-block-size'),
      'nothing applied, so the stylesheet max-block-size chain is untouched',
    ).to.equal('');
  });

  it('bounds the listbox to the requested row count and leaves the rest scrollable', async () => {
    const el = await openWith('visible-options=3');
    expect(el.visibleOptions).to.equal(3);
    const box = listbox(el);
    await waitUntil(
      () => box.style.getPropertyValue('max-block-size') !== '',
      'the cap is measured and published',
    );

    expect(box.scrollHeight, 'the remainder is reachable by scrolling').to.be.greaterThan(
      box.clientHeight,
    );
  });

  it('imposes no bound when there are fewer options than the cap', async () => {
    const el = await openWith('visible-options=10', 3);
    expect(
      listbox(el).style.getPropertyValue('max-block-size'),
      'nothing to cap',
    ).to.equal('');
  });

  it('normalizes a garbage, zero, or negative cap instead of collapsing the popup', async () => {
    for (const raw of ['not-a-number', '0', '-4']) {
      const el = await openWith(`visible-options=${raw}`);
      expect(
        listbox(el).style.getPropertyValue('max-block-size'),
        `${raw} must not collapse the listbox`,
      ).to.equal('');
    }
  });
});

describe("lr-combobox activation event", () => {
  const openCombobox = async (
    template = html`
      <lr-combobox value="b">
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
        <lr-option value="c">Cherry</lr-option>
      </lr-combobox>
    `
  ): Promise<LyraCombobox> => {
    const el = (await fixture(template)) as LyraCombobox;
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    await aTimeout(0);
    return el;
  };

  const rows = (el: LyraCombobox): HTMLElement[] =>
    [...el.shadowRoot!.querySelectorAll('[part="option"]')] as HTMLElement[];

  it("fires lr-activate without change/lr-change when the already-selected row is picked again", async () => {
    const el = await openCombobox();
    const activated: string[] = [];
    let changeCount = 0;
    el.addEventListener("change", () => changeCount++);
    el.addEventListener("lr-change", () => changeCount++);
    el.addEventListener("lr-activate", (e) =>
      activated.push((e as CustomEvent<{ value: string }>).detail.value)
    );
    rows(el)[1]!.click();
    await el.updateComplete;
    expect(activated).to.deep.equal(["b"]);
    expect(el.value).to.equal("b");
    expect(changeCount, "re-picking the current row is not a change").to.equal(0);
  });

  it("emits change and lr-change before lr-activate for a moving pick, and bubbles composed and uncancelable", async () => {
    const el = await openCombobox();
    const order: string[] = [];
    const flags: Array<Record<string, boolean>> = [];
    el.addEventListener("change", () => order.push("change"));
    el.addEventListener("lr-change", () => order.push("lr-change"));
    const documentListener = (e: Event): void => {
      order.push("lr-activate");
      flags.push({
        bubbles: e.bubbles,
        cancelable: e.cancelable,
        composed: e.composed,
      });
    };
    document.addEventListener("lr-activate", documentListener);
    try {
      rows(el)[2]!.click();
      await el.updateComplete;
    } finally {
      document.removeEventListener("lr-activate", documentListener);
    }
    expect(el.value).to.equal("c");
    expect(order).to.deep.equal(["change", "lr-change", "lr-activate"]);
    expect(flags).to.deep.equal([
      { bubbles: true, cancelable: false, composed: true },
    ]);
  });

  it("stays silent for a disabled row and for a programmatic value assignment", async () => {
    const el = await openCombobox(html`
      <lr-combobox value="a">
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b" disabled>Banana</lr-option>
      </lr-combobox>
    `);
    let activateCount = 0;
    el.addEventListener("lr-activate", () => activateCount++);
    rows(el)[1]!.click();
    await el.updateComplete;
    expect(el.value, "the disabled row never selects").to.equal("a");
    expect(activateCount, "a disabled row activates nothing").to.equal(0);

    el.value = "b";
    await el.updateComplete;
    expect(el.value, "the assignment still lands").to.equal("b");
    expect(
      activateCount,
      "a host writing `value` is not a user activation"
    ).to.equal(0);
  });
});
