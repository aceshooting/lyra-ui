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
import type { LyraColorPicker } from '../../lr-color-picker.js';
import { activateOverlay } from '../../../utilities/overlay-manager.js';
import { centerOf } from '../../../../test/geometry.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import { settleComboboxSource } from '../../../../test/wtr-combobox.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { requiredItem, basic, typeQuery } from '../../../../test/combobox-fixtures.js';

beforeEach(() => rearmDevWarnings('lr-combobox-source-rejected'));

async function affectedStatusTexts(overrides: {
  loadingText: string;
  emptyText: string;
  overflowText: string;
}): Promise<string[]> {
  const strings = {
    loading: "Chargement…",
    noMatches: "Aucun résultat",
    comboboxOverflow: "+{n} de plus",
  };
  const loading = (await fixture(
    html`<lr-combobox .strings=${strings}></lr-combobox>`
  )) as LyraCombobox;
  Object.assign(loading, overrides);
  loading.source = () => new Promise(() => {});
  loading.open = true;
  await loading.updateComplete;
  await settleComboboxSource(loading);
  await loading.updateComplete;

  const empty = (await fixture(
    html`<lr-combobox open .strings=${strings}></lr-combobox>`
  )) as LyraCombobox;
  Object.assign(empty, overrides);
  await empty.updateComplete;

  const overflow = (await fixture(
    html`<lr-combobox open max-render="3" .strings=${strings}>
      <lr-option value="0">Item 0</lr-option>
      <lr-option value="1">Item 1</lr-option>
      <lr-option value="2">Item 2</lr-option>
      <lr-option value="3">Item 3</lr-option>
    </lr-combobox>`
  )) as LyraCombobox;
  Object.assign(overflow, overrides);
  await overflow.updateComplete;

  return [
    loading.shadowRoot!.querySelector(".loading")!.textContent!.trim(),
    empty.shadowRoot!.querySelector(".empty")!.textContent!.trim(),
    overflow
      .shadowRoot!.querySelector('[part="option-overflow"]')!
      .textContent!.trim(),
  ];
}

it("keeps gap/radius defaults private and consumes inherited public hooks first", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
  const probe = document.createElement('div');
  probe.style.cssText = 'padding-inline-start: var(--lr-space-xs); border-start-start-radius: var(--lr-form-control-radius)';
  el.shadowRoot!.append(probe);
  const expectedGap = getComputedStyle(probe).paddingInlineStart;
  const expectedRadius = getComputedStyle(probe).borderStartStartRadius;
  probe.remove();
  expect(expectedGap).to.not.equal('0px');
  expect(getComputedStyle(row).columnGap).to.equal(expectedGap);
  expect(getComputedStyle(row).borderStartStartRadius).to.equal(expectedRadius);

  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-combobox-gap: 13px; --lr-combobox-radius: 9px">${basic()}</div>
  `);
  const themed = wrapper.querySelector('lr-combobox') as LyraCombobox;
  await themed.updateComplete;
  const themedRow = themed.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
  expect(getComputedStyle(themedRow).columnGap).to.equal('13px');
  expect(getComputedStyle(themedRow).borderStartStartRadius).to.equal('9px');
});

it("hides the error and hint parts when empty, shows them once populated", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  await el.updateComplete;

  const errorPart = el.shadowRoot!.querySelector(
    '[part="error"]'
  ) as HTMLElement;
  const hintPart = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
  // Neither part can rely on `:empty` — each always contains a literal
  // `<slot>` child element, so `:empty` never matches regardless of
  // assigned/text content (same bug class fixed for lr-stat).
  expect(getComputedStyle(errorPart).display).to.equal("none");
  expect(getComputedStyle(hintPart).display).to.equal("none");

  el.errorText = "Selection required";
  el.hint = "Pick a fruit";
  await el.updateComplete;
  expect(getComputedStyle(errorPart).display).to.not.equal("none");
  expect(getComputedStyle(hintPart).display).to.not.equal("none");
});

it("does not mark touched from a blur caused by the control itself becoming disabled", async () => {
  // Regression test: disabling a focused native form control forces
  // a browser blur that is plain native HTML behavior, not a real user interaction, and must not
  // flip the interaction-tracking `touched` state (the same fix already landed on <lr-input>'s own
  // onBlur).
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.focus();
  expect(el.shadowRoot!.activeElement === input).to.be.true;

  el.disabled = true;
  await el.updateComplete;

  expect(el.hasAttribute("disabled")).to.be.true;
  expect((el as unknown as { touched: boolean }).touched).to.be.false;
});

it('ignores a synthetic focus event on the input while disabled instead of relaying it or reopening', async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.disabled = true;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;

  let hostFocusCount = 0;
  el.addEventListener("focus", () => {
    hostFocusCount += 1;
  });
  input.dispatchEvent(
    new FocusEvent("focus", { bubbles: true, composed: true })
  );
  await el.updateComplete;

  expect(el.open, "focus while disabled must not open the listbox").to.be
    .false;
  expect(
    hostFocusCount,
    "the focus event must not be relayed to the host while disabled"
  ).to.equal(0);
});

it('ignores keyboard navigation on the input while disabled', async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.disabled = true;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  await el.updateComplete;

  expect(el.open, "ArrowDown must not open the listbox while disabled").to.be
    .false;
});

it("still marks touched from a real blur unrelated to the control becoming disabled", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.focus();
  input.blur();

  expect((el as unknown as { touched: boolean }).touched).to.be.true;
});

it("applies the shared focus-ring tokens to the clear and tag-remove buttons", async () => {
  const el = (await fixture(html`
    <lr-combobox data-lr-theme-scope multiple with-clear style="--lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(1, 2, 3)">
      <lr-option value="a" selected>Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  for (const part of ['clear-button', 'tag__remove-button']) {
    const control = el.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!;
    expect(control, part).to.not.equal(null);
    await focusByKeyboard(control);
    const style = getComputedStyle(control);
    expect(style.outlineWidth, part).to.equal('3px');
    expect(style.outlineColor, part).to.equal('rgb(1, 2, 3)');
  }
});

it("sanitizes maxOptionsVisible/maxRender to finite non-negative integers instead of poisoning the row cap/tag cap with NaN", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;

  el.maxOptionsVisible = NaN;
  expect(el.maxOptionsVisible).to.equal(3); // falls back to the documented default

  el.maxOptionsVisible = -5;
  expect(el.maxOptionsVisible).to.equal(0); // clamped to the non-negative floor

  el.maxRender = NaN;
  expect(el.maxRender).to.equal(200); // falls back to the documented default

  el.maxRender = -5;
  expect(el.maxRender).to.equal(0); // clamped to the non-negative floor

  el.maxRender = Number.MAX_SAFE_INTEGER;
  expect(el.maxRender).to.equal(1000); // bounded resource ceiling, not an effectively-unlimited scan
  el.maxRender = 0;

  // A capped-to-0 maxRender must not crash renderRows()/renderedRows -- rendering falls through to
  // the empty-listbox message (no rows survive the 0-sized cap), rather than throwing.
  const opt = document.createElement("lr-option");
  opt.value = "0";
  opt.textContent = "Item 0";
  el.appendChild(opt);
  el.open = true;
  expect(async () => await el.updateComplete).to.not.throw();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(0);
});

it("caps rendered rows at maxRender and shows an overflow indicator", async () => {
  const el = (await fixture(
    html`<lr-combobox max-render="3"></lr-combobox>`
  )) as LyraCombobox;
  for (let i = 0; i < 10; i++) {
    const opt = document.createElement("lr-option");
    opt.value = `${i}`;
    opt.textContent = `Item ${i}`;
    el.appendChild(opt);
  }
  el.open = true;
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(3);
  expect(
    el.shadowRoot!.querySelector('[part="option-overflow"]')!.textContent
  ).to.contain("+7 more");
});

it("keeps a create action in a capped filtered list and reports only hidden option rows as overflow", async () => {
  const el = (await fixture(html`
    <lr-combobox allow-create max-render="1">
      <lr-option value="a">Apple</lr-option>
      <lr-option value="b">Banana</lr-option>
      <lr-option value="c">Cherry</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  // An application-owned filter can keep contextual options visible while the
  // entered value is still new and therefore eligible for creation.
  el.filter = () => true;

  await typeQuery(el, "Dragonfruit");

  expect(el.shadowRoot!.querySelectorAll('[part="option"]')).to.have.length(2);
  expect(el.shadowRoot!.querySelector("[data-create]")?.textContent).to.contain(
    "Dragonfruit"
  );
  expect(
    el.shadowRoot!.querySelector('[part="option-overflow"]')!.textContent
  ).to.contain("+2 more");
});

it("always keeps the current selection visible even when capped out", async () => {
  const el = (await fixture(
    html`<lr-combobox max-render="3"></lr-combobox>`
  )) as LyraCombobox;
  for (let i = 0; i < 10; i++) {
    const opt = document.createElement("lr-option");
    opt.value = `${i}`;
    opt.textContent = `Item ${i}`;
    el.appendChild(opt);
  }
  el.value = "9";
  el.open = true;
  await el.updateComplete;

  const rows = Array.from(el.shadowRoot!.querySelectorAll('[part="option"]'));
  expect(rows.some((r) => r.textContent?.includes("Item 9"))).to.be.true;
});

it("passes a hard limit to sources and exposes truthful envelope totals/truncation", async () => {
  const el = (await fixture(
    html`<lr-combobox source-delay="0"></lr-combobox>`
  )) as LyraCombobox;
  let receivedLimit = 0;
  el.source = async (_query, options) => {
    receivedLimit = options.limit;
    return {
      rows: [
        { value: "a", label: "Alpha" },
        { value: "b", label: "Beta" },
      ],
      total: 5_000,
    };
  };
  el.open = true;
  await waitUntil(
    () => el.sourceTotal === 5_000,
    "bounded source response never settled"
  );
  await el.updateComplete;

  expect(receivedLimit).to.equal(2_000);
  expect(el.sourceTruncated).to.be.true;
  expect(el.shadowRoot!.querySelectorAll('[part="option"]')).to.have.length(2);
  expect(
    el.shadowRoot!.querySelector('[part="option-overflow"]')!.textContent
  ).to.contain("+4,998 more");
});

it("shows a loading row while an in-flight source call is pending", async () => {
  const el = (await fixture(
    html`<lr-combobox source-delay="500"></lr-combobox>`
  )) as LyraCombobox;
  let resolve!: (rows: { value: string; label: string }[]) => void;
  el.source = () => new Promise((r) => (resolve = r));
  el.open = true;
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.querySelector(".loading") !== null,
    "loading state was not rendered after the source debounce",
    { timeout: 2000 }
  );

  // Resolving the source promise only fires the `.then()` -> set asyncRows -> `.finally()` ->
  // set loading=false chain on later microtask ticks (`.finally()` is itself a `.then()` under
  // the hood), so a single already-scheduled `updateComplete` await can resolve before that
  // chain -- and the render it triggers -- has actually run. `aTimeout(0)` forces a macrotask
  // boundary that lets all of those microtasks (and the resulting Lit update) drain first.
  resolve([{ value: "x", label: "Found" }]);
  await aTimeout(0);
  await el.updateComplete;

  // Boolean-cast rather than `.to.not.exist` on the live element: if this ever regresses, chai/
  // loupe formatting a failing HTMLElement can stall long enough to blow through the test
  // runner's timeout, hiding the real assertion failure behind a misleading "did not finish" hang.
  expect(!!el.shadowRoot!.querySelector(".loading")).to.equal(false);
});

it("ignores a stale source response that resolves after a newer query", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  const resolvers: Array<(rows: { value: string; label: string }[]) => void> =
    [];
  el.source = () => new Promise((r) => resolvers.push(r));
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);

  await typeQuery(el, "second");
  await settleComboboxSource(el);

  expect(resolvers).to.have.length(2);
  requiredItem(resolvers, 0, 'stale source resolver')([{ value: "stale", label: "Stale result" }]);
  await aTimeout(0);
  await el.updateComplete;
  requiredItem(resolvers, 1, 'fresh source resolver')([{ value: "fresh", label: "Fresh result" }]);
  // See the comment in the "shows a loading row" test above: resolving triggers a `.then()` ->
  // set asyncRows -> render chain that needs a macrotask boundary to fully settle before a
  // subsequent `updateComplete` reliably reflects it.
  await aTimeout(0);
  await el.updateComplete;

  // `.trim()`: `[part="option-label"]`'s textContent includes the template's own whitespace
  // (it wraps the label in a nested `<span>` alongside a conditional `sub` span), so comparing
  // the raw textContent against a bare label string was never actually going to match.
  const labels = Array.from(
    el.shadowRoot!.querySelectorAll('[part="option-label"]')
  ).map((n) => n.textContent?.trim());
  expect(labels).to.deep.equal(["Fresh result"]);
});

it("registers the click-outside listener and fires lr-show/lr-hide when `open` is set directly, bypassing show()/hide()", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  await el.updateComplete;

  setTimeout(() => {
    el.open = true;
  });
  await oneEvent(el, "lr-show");
  await el.updateComplete;
  expect(el.open).to.be.true;

  // A pointerdown anywhere outside the element must still dismiss it, even
  // though `show()` (which normally registers the listener) was never called.
  setTimeout(() => {
    document.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true })
    );
  });
  await oneEvent(el, "lr-hide");
  expect(el.open).to.be.false;
});

it("closes the listbox on a pointerdown outside the element after it was opened via focus", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.dispatchEvent(new FocusEvent("focus"));
  await el.updateComplete;
  expect(el.open).to.be.true;

  document.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('dismisses on an outside click without taking focus back when help takes over the same overlay host', async () => {
  const root = await fixture(html`<div>
    <input aria-label="Notes">
    <lr-combobox><span slot="hint">Choose a fruit</span><lr-option value="a">Apple</lr-option></lr-combobox>
  </div>`);
  const combo = root.querySelector<LyraCombobox>('lr-combobox')!;
  const outside = root.querySelector('input')!;
  const hint = combo.querySelector('span')!;
  // Open without focusing the input so blur cannot dismiss the listbox for us.
  await combo.show();
  const help = activateOverlay({
    host: combo, panel: () => hint, modal: false, trapFocus: false,
    onEscape: () => { hint.hidden = true; },
  });
  try {
    expect(combo.open).to.be.true;
    const hidden = oneEvent(combo, 'lr-after-hide');
    await sendMouse({ type: 'click', position: centerOf(outside) });
    await hidden;
    expect(combo.open).to.be.false;
    expect(document.activeElement === outside).to.be.true;
  } finally {
    help.deactivate({ restoreFocus: false });
    await resetMouse();
  }
});

it('keeps the listbox open for a pointerdown whose composed path targets the combobox itself', async () => {
  // Distinct from the mousedown-on-[part=combobox] coverage elsewhere: `onDocPointer` listens for
  // 'pointerdown' specifically, so this proves the document-level listener's own
  // `composedPath().includes(this)` early return, not `onComboMouseDown`'s separate guard.
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.dispatchEvent(new FocusEvent("focus"));
  await el.updateComplete;
  expect(el.open).to.be.true;

  input.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(
    el.open,
    "a pointerdown that composes back to the host itself must not be treated as outside"
  ).to.be.true;
});

it("shares visual order and topmost dismissal with other managed nonmodal overlays", async () => {
  const root = (await fixture(html`
    <div>
      <lr-color-picker label="Accent"></lr-color-picker>
      ${basic()}
      <button id="outside" type="button">Outside</button>
    </div>
  `)) as HTMLElement;
  const color = root.querySelector("lr-color-picker") as LyraColorPicker;
  const combo = root.querySelector("lr-combobox") as LyraCombobox;
  const outside = root.querySelector("#outside") as HTMLButtonElement;
  const input = combo.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  const listbox = combo.shadowRoot!.querySelector(
    '[part="listbox"]'
  ) as HTMLElement;

  color.open = true;
  await color.updateComplete;
  input.focus();
  combo.open = true;
  await combo.updateComplete;
  await aTimeout(0);
  const comboOverlay = (
    combo as unknown as {
      listbox: { overlay?: { isActive(): boolean; isTopmost(): boolean } };
    }
  ).listbox.overlay;
  expect(comboOverlay?.isActive()).to.be.true;
  expect(comboOverlay?.isTopmost()).to.be.true;

  const colorStack = Number.parseInt(
    color.style.getPropertyValue("--lr-overlay-stack-index"),
    10
  );
  const comboStack = Number.parseInt(
    combo.style.getPropertyValue("--lr-overlay-stack-index"),
    10
  );
  expect(Number.isFinite(colorStack)).to.be.true;
  expect(comboStack).to.be.greaterThan(colorStack);
  expect(Number.parseInt(getComputedStyle(listbox).zIndex, 10)).to.equal(
    comboStack
  );

  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      composed: true,
    })
  );
  await combo.updateComplete;
  await color.updateComplete;
  expect(combo.open, "Escape closes only the newest overlay").to.be.false;
  expect(color.open, "the older overlay remains open").to.be.true;

  combo.open = true;
  await combo.updateComplete;
  outside.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true })
  );
  outside.focus();
  await combo.updateComplete;
  await color.updateComplete;
  expect(combo.open, "outside pointer closes only the newest overlay").to.be
    .false;
  expect(
    color.open,
    "the older overlay remains open after the same pointer event"
  ).to.be.true;
  // The combobox closed while focus sat on the pressed outside control, not in its listbox, so the
  // manager must leave that focus alone instead of pulling it into the older overlay beneath.
  expect(
    document.activeElement === outside,
    "the pressed outside control keeps focus"
  ).to.be.true;
  expect(
    color.shadowRoot!.activeElement === null,
    "the surviving overlay beneath does not take focus"
  ).to.be.true;

  color.open = false;
  await color.updateComplete;

  combo.open = true;
  await combo.updateComplete;
  color.open = true;
  await color.updateComplete;
  await aTimeout(0);
  const reverseComboStack = Number.parseInt(
    combo.style.getPropertyValue("--lr-overlay-stack-index"),
    10
  );
  const reverseColorStack = Number.parseInt(
    color.style.getPropertyValue("--lr-overlay-stack-index"),
    10
  );
  const colorPanel = color.shadowRoot!.querySelector(
    '[part~="panel"]'
  ) as HTMLElement;
  expect(reverseColorStack).to.be.greaterThan(reverseComboStack);
  expect(Number.parseInt(getComputedStyle(colorPanel).zIndex, 10)).to.equal(
    reverseColorStack
  );

  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    })
  );
  await color.updateComplete;
  await combo.updateComplete;
  expect(color.open, "reverse order Escape closes only the newest color picker")
    .to.be.false;
  expect(combo.open, "reverse order leaves the older combobox open").to.be.true;

  combo.open = false;
  await combo.updateComplete;
});

it('returns automatic focus handling to the surviving older combobox when a newer stacked overlay dismisses via outside pointer', async () => {
  const root = (await fixture(html`
    <div>
      ${basic()}
      <lr-color-picker label="Accent"></lr-color-picker>
      <button id="outside" type="button">Outside</button>
    </div>
  `)) as HTMLElement;
  const combo = root.querySelector("lr-combobox") as LyraCombobox;
  const color = root.querySelector("lr-color-picker") as LyraColorPicker;
  const outside = root.querySelector("#outside") as HTMLButtonElement;

  // Deliberately never focuses the combobox's own input: color-picker grabs real DOM focus for
  // itself as soon as it activates (its `activatePanel()` calls `focusInitial()` unconditionally),
  // and a real blur of the combobox's input closes it immediately (`onInputBlur`) -- unrelated to
  // the outside-pointer/overlay-stack behavior this test targets.
  combo.open = true;
  await combo.updateComplete;
  color.open = true;
  await color.updateComplete;
  await aTimeout(0);

  outside.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true })
  );
  await combo.updateComplete;
  await color.updateComplete;

  expect(
    color.open,
    "outside pointer dismisses only the newest, topmost overlay"
  ).to.be.false;
  expect(
    combo.open,
    "the older combobox underneath stays open and resumes stack ownership"
  ).to.be.true;

  combo.open = false;
  await combo.updateComplete;
});

it("seeds the selection from a <lr-option selected> appended after the initial slotchange", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  await el.updateComplete;
  expect(el.value).to.equal("");

  const opt = document.createElement("lr-option");
  opt.setAttribute("value", "d");
  opt.textContent = "Date";
  opt.selected = true;
  el.appendChild(opt);
  // slotchange fires on its own microtask queue -- force a macrotask
  // boundary (see the source-debounce tests above) before asserting.
  await aTimeout(0);
  await el.updateComplete;

  expect(el.value).to.equal("d");
  expect(opt.selected).to.be.true;
});

it("clears the pending debounced source timer on disconnect so a detached element never invokes a stale fetch", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  let called = false;
  el.source = async () => {
    called = true;
    return [];
  };
  await typeQuery(el, "ban");
  el.remove();
  await settleComboboxSource(el);
  expect(called).to.be.false;
});

it('caps visible tags at maxOptionsVisible and shows a "+N" overflow tag', async () => {
  const el = (await fixture(html`
    <lr-combobox multiple max-options-visible="2">
      <lr-option value="a">Apple</lr-option>
      <lr-option value="b">Banana</lr-option>
      <lr-option value="c">Cherry</lr-option>
      <lr-option value="d">Date</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  el.value = ["a", "b", "c", "d"];
  await el.updateComplete;

  // [part~=] because the overflow tag now carries both 'tag' and 'tag-overflow'.
  const tags = el.shadowRoot!.querySelectorAll('[part~="tag"]');
  expect(tags.length).to.equal(3);
  const overflowTag = requiredItem(tags, 2, 'overflow tag');
  expect(overflowTag.getAttribute('part')).to.equal('tag tag-overflow');
  expect(overflowTag.textContent?.trim()).to.equal("+2 more");
});

it("shows the empty-state message with a custom emptyText when no rows match", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.emptyText = "Nothing here";
  el.open = true;
  await el.updateComplete;

  await typeQuery(el, "zzz");
  const empty = el.shadowRoot!.querySelector(".empty");
  expect(empty !== null).to.be.true;
  expect(empty!.textContent).to.equal("Nothing here");
});

// (covered by the emptyText test above).
it("resolves the loading message through .strings when loadingText is unset", async () => {
  const el = (await fixture(
    html`<lr-combobox .strings=${{ loading: "Chargement…" }}></lr-combobox>`
  )) as LyraCombobox;
  el.source = () => new Promise(() => {});
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector(".loading")!.textContent).to.equal(
    "Chargement…"
  );
});

it("resolves the no-matches message through .strings when emptyText is unset", async () => {
  const el = (await fixture(
    html`<lr-combobox
      .strings=${{ noMatches: "Aucun résultat" }}
    ></lr-combobox>`
  )) as LyraCombobox;
  el.open = true;
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector(".empty")!.textContent).to.equal(
    "Aucun résultat"
  );
});

it("resolves the overflow indicator through .strings, interpolating {n}, when overflowText is unset", async () => {
  const el = (await fixture(
    html`<lr-combobox
      max-render="3"
      .strings=${{ comboboxOverflow: "+{n} de plus" }}
    ></lr-combobox>`
  )) as LyraCombobox;
  for (let i = 0; i < 10; i++) {
    const opt = document.createElement("lr-option");
    opt.value = `${i}`;
    opt.textContent = `Item ${i}`;
    el.appendChild(opt);
  }
  el.open = true;
  await el.updateComplete;

  expect(
    el.shadowRoot!.querySelector('[part="option-overflow"]')!.textContent
  ).to.contain("+7 de plus");
});

it("keeps explicit built-in status text ahead of .strings and still interpolates {n}", async () => {
  expect(
    await affectedStatusTexts({
      loadingText: "Loading…",
      emptyText: "No matches",
      overflowText: "+{n} more — refine your search",
    })
  ).to.deep.equal(["Loading…", "No matches", "+1 more — refine your search"]);
});

it("keeps explicit empty status text empty", async () => {
  expect(
    await affectedStatusTexts({
      loadingText: "",
      emptyText: "",
      overflowText: "",
    })
  ).to.deep.equal(["", "", ""]);
});

it('normalizes a numeric badge and a disabled flag from an async source row', async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  el.source = async () => [
    {
      value: "a",
      label: "Alpha",
      badge: 42,
      disabled: true,
      dotColor: "#ff0000",
      group: "Greek",
    },
    { value: "b", label: "Beta" },
  ];
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;

  const rows = [...el.shadowRoot!.querySelectorAll('[part="option"]')];
  expect(rows.length).to.equal(2);
  const alpha = rows[0]!;
  expect(alpha.querySelector('[part="option-badge"]')?.textContent).to.equal(
    "42"
  );
  expect(alpha.getAttribute("aria-disabled")).to.equal("true");
  expect(rows[1]!.getAttribute("aria-disabled")).to.equal("false");
  expect(alpha.querySelector('[part="option-dot"]')).to.exist;
  expect(
    el.shadowRoot!.querySelector('[part="group-label"]')?.textContent
  ).to.equal("Greek");
});

it('throws on a non-array, non-{rows} source result instead of silently accepting it', async () => {
  const el = (await fixture(
    html`<lr-combobox source-delay="0" open></lr-combobox>`
  )) as LyraCombobox;
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    el.source = async () => "not a valid envelope" as unknown as never;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('.source-error') !== null, 'the malformed result fails closed');
    await el.updateComplete;

    expect(
      el.shadowRoot!.querySelector(".source-error") !== null,
      "a malformed (non-array, non-object) result fails closed"
    ).to.equal(true);
  } finally {
    console.warn = originalWarn;
  }
});

it('stops accepting rows once the cumulative text ceiling is exceeded, truncating the rest', async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  const bigValue = "v".repeat(4000);
  const bigLabel = "l".repeat(4000);
  // 8,000 units/row; the 250,000-unit ceiling (MAX_SOURCE_TEXT_UNITS) is crossed partway through
  // 40 rows, so the tail must be dropped by the accumulator's `break`, not merely capped by count.
  const hugeRowSet = Array.from({ length: 40 }, (_, i) => ({
    value: `${bigValue}${i}`,
    label: bigLabel,
  }));
  el.source = async () => hugeRowSet;
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;

  expect(
    el.sourceTotal,
    "the provider-reported total is preserved even though rows were dropped"
  ).to.equal(40);
  expect(
    el.shadowRoot!.querySelectorAll('[part="option"]').length,
    "rows past the text-unit ceiling must not be retained"
  ).to.be.lessThan(40);
  expect(el.sourceTruncated).to.be.true;
});

it("retains a loaded async row when its value is selected programmatically before a later query omits it", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  const payload = { kind: "city", longitude: 6.13 };
  el.source = async (query) =>
    query ? [] : [{ value: "lux", label: "Luxembourg", data: payload }];
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;

  el.value = "lux";
  await el.updateComplete;
  await typeQuery(el, "elsewhere");
  await settleComboboxSource(el);
  await el.updateComplete;

  expect(el.selectedRows).to.have.length(1);
  expect(el.selectedRows[0]!.data).to.equal(payload);
});

it("closes the listbox when the input blurs (e.g. tabbing away), not just on outside click or Escape", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.dispatchEvent(new FocusEvent("focus"));
  await el.updateComplete;
  expect(el.open).to.be.true;

  input.dispatchEvent(new FocusEvent("blur"));
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("ignores a mousedown on the combobox container while disabled", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.disabled = true;
  await el.updateComplete;

  const container = el.shadowRoot!.querySelector(
    '[part="combobox"]'
  ) as HTMLElement;
  container.dispatchEvent(
    new MouseEvent("mousedown", { bubbles: true, cancelable: true })
  );
  await el.updateComplete;

  expect(el.open).to.be.false;
});

it("reflects `name` onto the attribute synchronously, with no await/microtask in between", async () => {
  // `reflect: true` alone defers the attribute write to Lit's async update
  // cycle (a microtask), not the property setter itself -- so
  // `el.name = 'b'; new FormData(form)` (no `await` in between) could still
  // observe the stale attribute. The hand-written `name` accessor must write
  // the attribute inline, matching the `FormAssociated.name` contract.
  const el = (await fixture(basic())) as LyraCombobox;
  el.name = "b";
  expect(el.getAttribute("name")).to.equal("b");
});

it("keeps the clear and tag-remove buttons disabled while the combobox is disabled", async () => {
  const el = (await fixture(html`
    <lr-combobox disabled multiple with-clear
      ><lr-option value="x" selected></lr-option
    ></lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  const clearBtn = el.shadowRoot!.querySelector(
    '[part="clear-button"]'
  ) as HTMLButtonElement | null;
  const removeBtn = el.shadowRoot!.querySelector(
    '[part~="tag__remove-button"]'
  ) as HTMLButtonElement | null;
  expect(clearBtn?.disabled).to.be.true;
  expect(removeBtn?.disabled).to.be.true;
});

it("resets `open` to false on disconnect so a reconnect never resumes half-open with stale positioning/listeners", async () => {
  // The actual fix behavior: `disconnectedCallback()` sets `open = false`
  // rather than leaving it `true` across the disconnect -- a naive assertion
  // that `listbox.style.position` is non-empty after reconnect would pass
  // regardless, since that inline style is set once on first open and never
  // cleared, whether or not reconnect logic runs at all.
  const el = (await fixture(
    html`<lr-combobox open><lr-option value="x"></lr-option></lr-combobox>`
  )) as LyraCombobox;
  await el.updateComplete;
  expect(el.open).to.be.true;

  const parent = el.parentElement!;
  let teardownHide: CustomEvent | undefined;
  el.addEventListener(
    "lr-hide",
    (event) => (teardownHide = event as CustomEvent)
  );
  el.remove();
  await el.updateComplete;
  expect(teardownHide !== undefined).to.be.true;
  expect(
    teardownHide!.cancelable,
    "a disconnected control cannot honour a hide veto"
  ).to.be.false;
  parent.appendChild(el);
  await el.updateComplete;
  expect(el.open).to.be.false;
});
