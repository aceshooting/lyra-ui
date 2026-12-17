import { fixture, expect, html, aTimeout, waitUntil } from '@open-wc/testing';
import { LitElement, type PropertyValues } from 'lit';
import '../../lr-combobox.js';
import '../../lr-option.js';
import '../../lr-input.js';
import '../../lr-select.js';
import '../../lr-button.js';
import '../../lr-token-input.js';
import '../../lr-color-picker.js';
import '../../lr-segmented.js';
import type { LyraCombobox } from '../../lr-combobox.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import { settleComboboxSource } from '../../../../test/wtr-combobox.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { requiredItem, basic, typeQuery } from '../../../../test/combobox-fixtures.js';

beforeEach(() => rearmDevWarnings('lr-combobox-source-rejected'));

it('never settles a stale lr-after-show promise when disconnected mid-transition', async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  let afterShowFired = false;
  el.addEventListener("lr-after-show", () => {
    afterShowFired = true;
  });

  el.open = true;
  await el.updateComplete; // updated() runs while still connected: settleTransition('lr-after-show')
  // starts and is awaiting its own internal updateComplete/rAF chain.
  el.remove(); // disconnectedCallback() bumps transitionToken synchronously before that chain settles.
  // wait-reason: asserting a removed combobox never fires lr-after-show (negative assertion)
  await aTimeout(50);

  expect(
    afterShowFired,
    "a disconnect mid-transition must not fire a stale lr-after-show"
  ).to.be.false;
});

it('resolves a pending show promise when adoption supersedes its paint', async () => {
  const el = await fixture<LyraCombobox>(basic());
  const opened = el.show();
  await el.updateComplete;
  (el as unknown as { adoptedCallback(): void }).adoptedCallback();
  // wait-reason: Bound a transition promise that must settle after adoption cancels its paint.
  expect(await Promise.race([opened.then(() => true), aTimeout(100).then(() => false)])).to.equal(true);
});

it('binds the outside-pointer listener only once when reopening races the queued reconnect handler', async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.open = true;
  await el.updateComplete;
  const parent = el.parentElement!;
  el.remove();
  await el.updateComplete;
  expect(el.open, "disconnectedCallback() forces the listbox closed").to.be
    .false;

  const originalAdd = document.addEventListener.bind(document);
  let pointerAddCalls = 0;
  document.addEventListener = ((
    ...args: Parameters<typeof originalAdd>
  ) => {
    if (args[0] === "pointerdown") pointerAddCalls++;
    return originalAdd(...args);
  }) as typeof document.addEventListener;
  try {
    // Reconnecting then immediately reopening in the same synchronous tick races
    // connectedCallback()'s queued reconnectOpenPopup() microtask against updated()'s own
    // open-driven activateListboxOverlay() call -- both may bind the document pointer listener,
    // and bindDocumentPointer()'s idempotency check must keep the real registration to one.
    parent.appendChild(el);
    el.open = true;
    await el.updateComplete;
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await el.updateComplete;

    expect(
      pointerAddCalls,
      "reopening on reconnect must not double-register the outside-pointer listener"
    ).to.equal(1);
  } finally {
    document.addEventListener = originalAdd;
  }
});

it("recovers loading=false and does not throw when source() rejects", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  // A bare `.finally()` (with no `.catch()`) would also reset `loading` back
  // to `false` while leaving the rejection unhandled -- spy on
  // `console.warn` to prove the `.catch()` handler itself specifically ran
  // and consumed the rejection, not just that `loading` incidentally ended
  // up `false` via a code path that was never actually broken.
  const originalWarn = console.warn;
  const warnCalls: unknown[][] = [];
  console.warn = (...args: unknown[]) => {
    warnCalls.push(args);
  };
  try {
    el.source = async () => {
      throw new Error("network failure");
    };
    el.open = true;
    await el.updateComplete;
    await settleComboboxSource(el);
    expect((el as unknown as { sourceLoading: boolean }).sourceLoading).to.be.false;
    expect(warnCalls.length).to.be.greaterThan(0);
    expect(String(requiredItem(requiredItem(warnCalls, 0, 'warning call'), 0, 'warning argument'))).to.include("rejected");
  } finally {
    console.warn = originalWarn;
  }
});

it("recovers loading=false when source() throws synchronously instead of returning a rejected promise", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  const error = new Error("synchronous failure");
  const originalWarn = console.warn;
  const warnCalls: unknown[][] = [];
  console.warn = (...args: unknown[]) => warnCalls.push(args);
  try {
    el.source = (() => {
      throw error;
    }) as unknown as (
      query: string
    ) => Promise<import("../../lr-combobox.js").ComboboxSourceRow[]>;
    el.open = true;
    await el.updateComplete;
    await settleComboboxSource(el);
    expect((el as unknown as { sourceLoading: boolean }).sourceLoading).to.be.false;
  } finally {
    console.warn = originalWarn;
  }
  expect(warnCalls.flat()).to.contain(error);
  expect(String(requiredItem(requiredItem(warnCalls, 0, 'warning call'), 0, 'warning argument'))).to.include("rejected");
});

it("fails closed with the source-error state when a resolved source result's rows getter throws", async () => {
  const el = (await fixture(
    html`<lr-combobox source-delay="0" open></lr-combobox>`
  )) as LyraCombobox;
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    el.source = async () =>
      ({
        get rows(): never {
          throw new Error("hostile getter");
        },
      }) as unknown as import("../../lr-combobox.js").ComboboxSourceResult;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('.source-error') !== null, 'the hostile result fails closed');
    await el.updateComplete;

    const error = el.shadowRoot!.querySelector(".source-error");
    expect(error !== null, "a hostile result fails closed, not open").to.equal(
      true
    );
    expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(
      0
    );
  } finally {
    console.warn = originalWarn;
  }
});

it("invalidates an in-flight request when source is replaced and clamps active state after shrink", async () => {
  let resolveOld!: (rows: import("../../lr-combobox.js").ComboboxSourceRow[]) => void;
  const oldRows = new Promise<import("../../lr-combobox.js").ComboboxSourceRow[]>(
    (resolve) => {
      resolveOld = resolve;
    }
  );
  const el = (await fixture(
    html`<lr-combobox source-delay="0" open></lr-combobox>`
  )) as LyraCombobox;
  el.source = () => oldRows;
  await el.updateComplete;
  // wait-reason: lets the first async source settle before it is replaced; no event marks it
  await aTimeout(10);

  el.source = async () => [{ value: "new", label: "New" }];
  await el.updateComplete;
  // wait-reason: lets the replacement source settle before the stale one resolves; no event marks it
  await aTimeout(10);
  await el.updateComplete;
  resolveOld([{ value: "old", label: "Old" }]);
  await aTimeout(0);
  await el.updateComplete;

  const labels = [...el.shadowRoot!.querySelectorAll('[part="option"]')].map(
    (row) => row.textContent?.trim()
  );
  expect(labels).to.deep.equal(["New"]);
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  expect(input.hasAttribute("aria-activedescendant")).to.be.false;
});

it("resets an abandoned single-select filter query on close (Escape) so a reopen does not show stale text", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.open = true;
  await el.updateComplete;

  const input = await typeQuery(el, "ban");
  expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(1);
  const overlay = (
    el as unknown as {
      listbox: { overlay?: { isActive(): boolean; isTopmost(): boolean } };
    }
  ).listbox.overlay;
  expect(overlay?.isActive()).to.be.true;
  expect(overlay?.isTopmost()).to.be.true;

  // Dismiss via Escape without picking a row.
  const escape = new KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
  });
  input.dispatchEvent(escape);
  expect(escape.defaultPrevented, "the topmost combobox owns Escape").to.be
    .true;
  expect(el.open, "Escape closes synchronously before the render").to.be.false;
  await el.updateComplete;
  expect(el.open).to.be.false;

  el.open = true;
  await el.updateComplete;
  const reopenedInput = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  expect(reopenedInput.value).to.equal("");
  expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(3);
});

it("resets an abandoned single-select filter query on close (blur) so a reopen does not show stale text", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.open = true;
  await el.updateComplete;

  const input = await typeQuery(el, "ban");
  input.dispatchEvent(new FocusEvent("blur"));
  await el.updateComplete;
  expect(el.open).to.be.false;

  el.open = true;
  await el.updateComplete;
  const reopenedInput = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  expect(reopenedInput.value).to.equal("");
});

it("keeps a preserved out-of-cap selection in its own group instead of duplicating the group header at the tail", async () => {
  const el = (await fixture(
    html`<lr-combobox multiple max-render="4"></lr-combobox>`
  )) as LyraCombobox;
  for (const v of ["a0", "a1", "a2", "a3", "a4", "a5"]) {
    const opt = document.createElement("lr-option");
    opt.value = v;
    opt.setAttribute("group", "Fruits");
    opt.textContent = v;
    el.appendChild(opt);
  }
  for (const v of ["b0", "b1", "b2"]) {
    const opt = document.createElement("lr-option");
    opt.value = v;
    opt.setAttribute("group", "Vegetables");
    opt.textContent = v;
    el.appendChild(opt);
  }
  await el.updateComplete;

  // 'b0' precedes 'a4' in `_selected` even though 'a4' comes first in
  // document order -- the old append-at-the-tail logic rendered them in
  // this (wrong) relative order, splitting the "Fruits" group into two
  // blocks separated by "Vegetables" and duplicating its header.
  el.value = ["b0", "a4"];
  el.open = true;
  await el.updateComplete;

  const groupLabels = Array.from(
    el.shadowRoot!.querySelectorAll(".group-label")
  ).map((n) => n.textContent);
  expect(groupLabels).to.deep.equal(["Fruits", "Vegetables"]);
});

it("uses a custom loadingText instead of the hardcoded default while a source call is pending", async () => {
  const el = (await fixture(
    html`<lr-combobox loading-text="Fetching…"></lr-combobox>`
  )) as LyraCombobox;
  el.source = () => new Promise(() => {});
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector(".loading")!.textContent).to.equal(
    "Fetching…"
  );
});

it('re-runs an active async source when inputValue is set programmatically', async () => {
  const el = (await fixture(
    html`<lr-combobox source-delay="0"></lr-combobox>`
  )) as LyraCombobox;
  const queries: string[] = [];
  el.source = async (query: string) => {
    queries.push(query);
    return query === "ban" ? [{ value: "b", label: "Banana" }] : [];
  };
  await el.updateComplete;

  el.inputValue = "ban";
  await el.updateComplete;
  // wait-reason: asserting the debounced search issued exactly one query (negative assertion)
  await aTimeout(50);
  await el.updateComplete;

  expect(queries).to.deep.equal(["ban"]);
  expect(el.inputValue).to.equal("ban");
});

it('normalizes a nullish inputValue write to an empty string', async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  (el as unknown as { inputValue: string }).inputValue =
    null as unknown as string;
  expect(el.inputValue).to.equal("");
});

it("jumps to the first row on Home and the last navigable row on End", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.focus();
  el.open = true;
  await el.updateComplete;

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  await el.updateComplete;
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  await el.updateComplete;

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Home", bubbles: true })
  );
  await el.updateComplete;
  let activeRow = el.shadowRoot!.getElementById(
    input.getAttribute("aria-activedescendant")!
  );
  expect(activeRow?.textContent).to.contain("Apple");

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true })
  );
  await el.updateComplete;
  activeRow = el.shadowRoot!.getElementById(
    input.getAttribute("aria-activedescendant")!
  );
  expect(activeRow?.textContent).to.contain("Cherry");
});

it("skips a trailing disabled option so End lands on the last navigable row", async () => {
  const el = (await fixture(html`
    <lr-combobox>
      <lr-option value="a">Apple</lr-option>
      <lr-option value="b">Banana</lr-option>
      <lr-option value="c" disabled>Cherry</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.focus();
  el.open = true;
  await el.updateComplete;

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true })
  );
  await el.updateComplete;
  const activeRow = el.shadowRoot!.getElementById(
    input.getAttribute("aria-activedescendant")!
  );
  expect(activeRow?.textContent).to.contain("Banana");
});

it("normalizes the active descendant after local option removal and disablement", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="combobox-input"]'
  )!;
  el.open = true;
  await el.updateComplete;

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true, composed: true })
  );
  await el.updateComplete;
  let activeId = input.getAttribute("aria-activedescendant");
  expect(
    el.shadowRoot!.getElementById(activeId ?? "")?.getAttribute("data-value")
  ).to.equal("c");

  el.querySelector<HTMLElement>('lr-option[value="c"]')!.remove();
  await aTimeout(0);
  await el.updateComplete;
  activeId = input.getAttribute("aria-activedescendant");
  expect(
    el.shadowRoot!.getElementById(activeId ?? "")?.getAttribute("data-value")
  ).to.equal("b");

  (
    el.querySelector('lr-option[value="b"]') as HTMLElement & {
      disabled: boolean;
    }
  ).disabled = true;
  await aTimeout(0);
  await el.updateComplete;
  activeId = input.getAttribute("aria-activedescendant");
  expect(
    el.shadowRoot!.getElementById(activeId ?? "")?.getAttribute("data-value")
  ).to.equal("a");

  (
    el.querySelector('lr-option[value="a"]') as HTMLElement & {
      disabled: boolean;
    }
  ).disabled = true;
  await aTimeout(0);
  await el.updateComplete;
  expect(input.hasAttribute("aria-activedescendant")).to.be.false;

  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(input.hasAttribute("aria-activedescendant")).to.be.false;
});

it("scrolls the keyboard-active option into view in a scrolling listbox", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  for (let i = 0; i < 20; i++) {
    const opt = document.createElement("lr-option");
    opt.value = `${i}`;
    opt.textContent = `Item ${i}`;
    el.appendChild(opt);
  }
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.focus();
  el.open = true;
  await el.updateComplete;
  const box = el.shadowRoot!.querySelector('[part="listbox"]') as HTMLElement;

  // The listbox is height-capped (max-block-size: 18rem) and scrollable --
  // 20 rows overflow it, so arrowing this far down would otherwise leave the
  // active row scrolled out of view (same fix/test shape as
  // lr-mention-popover's identical listbox).
  for (let i = 0; i < 15; i++) {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
  }

  const activeRow = el.shadowRoot!.querySelector(
    '[part="option"][data-active]'
  ) as HTMLElement;
  expect(activeRow !== null).to.be.true;
  const rowRect = activeRow.getBoundingClientRect();
  const boxRect = box.getBoundingClientRect();
  expect(
    rowRect.top >= boxRect.top - 1,
    "active row top must be within the scrolled listbox viewport"
  ).to.be.true;
  expect(
    rowRect.bottom <= boxRect.bottom + 1,
    "active row bottom must be within the scrolled listbox viewport"
  ).to.be.true;
});

it("prunes _selectedLabelCache back to the live selection instead of growing unboundedly", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  el.source = async () => [{ value: "lux", label: "Luxembourg" }];
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;

  // pickRow() -- driven here via a real row click, not a direct `value`
  // assignment -- is the only place that ever writes into
  // `_selectedLabelCache`.
  const row = el.shadowRoot!.querySelector('[part="option"]') as HTMLElement;
  row.click();
  await el.updateComplete;
  const labelCache = (
    el as unknown as { catalog: { selectedLabelsByValue: Map<string, string> } }
  ).catalog.selectedLabelsByValue;
  expect(labelCache.has("lux")).to.be.true;

  // Deselecting -- the same `value` setter that already prunes
  // `_selectedRowCache` back to the live selection -- must prune the label
  // cache the same way instead of leaving a permanent orphaned entry.
  el.value = "";
  await el.updateComplete;
  expect(labelCache.has("lux")).to.be.false;
});

it("registers the outside-click pointerdown listener on this.ownerDocument, not the bare global document", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const fakeDoc = document.implementation.createHTMLDocument("fake");
  let pointerAddCalls = 0;
  let pointerRemoveCalls = 0;
  const originalAdd = fakeDoc.addEventListener.bind(fakeDoc);
  const originalRemove = fakeDoc.removeEventListener.bind(fakeDoc);
  fakeDoc.addEventListener = ((...args: Parameters<typeof originalAdd>) => {
    if (args[0] === "pointerdown") pointerAddCalls++;
    return originalAdd(...args);
  }) as typeof fakeDoc.addEventListener;
  fakeDoc.removeEventListener = ((
    ...args: Parameters<typeof originalRemove>
  ) => {
    if (args[0] === "pointerdown") pointerRemoveCalls++;
    return originalRemove(...args);
  }) as typeof fakeDoc.removeEventListener;
  // Swaps what `this.ownerDocument` resolves to for this instance only --
  // proves the listener is registered against the *instance's own*
  // document rather than the bare global `document` the module closure
  // captured at evaluation time (the bug this regression guards against
  // only manifests when those two differ, e.g. a same-origin iframe).
  Object.defineProperty(el, "ownerDocument", {
    value: fakeDoc,
    configurable: true,
  });

  el.open = true;
  await el.updateComplete;
  expect(pointerAddCalls).to.equal(1);

  el.open = false;
  await el.updateComplete;
  expect(pointerRemoveCalls).to.equal(1);
});

it('leaves the default content-sized listbox clamp at 28rem when sync is unset', async () => {
  const el = (await fixture(html`
    <lr-combobox data-lr-theme-scope style="width: 500px; --lr-transition-fast: 0s">
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="combobox-input"]'
  )!;
  const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

  input.focus();
  await waitUntil(
    () =>
      el.open &&
      listbox.hasAttribute('data-positioned') &&
      getComputedStyle(listbox).visibility === 'visible',
    'the focused combobox did not show a positioned listbox'
  );

  expect(listbox.getBoundingClientRect().width).to.be.lessThan(500);
});

it('syncs the listbox width to a wider trigger when sync="width" is set', async () => {
  const el = (await fixture(html`
    <lr-combobox data-lr-theme-scope sync="width" style="width: 500px; --lr-transition-fast: 0s">
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const anchor = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="combobox-input"]'
  )!;
  const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

  input.focus();
  await waitUntil(
    () =>
      el.open &&
      listbox.hasAttribute('data-positioned') &&
      getComputedStyle(listbox).visibility === 'visible',
    'the focused combobox did not show a positioned listbox'
  );
  await waitUntil(
    () =>
      Math.round(listbox.getBoundingClientRect().width) ===
      Math.round(anchor.getBoundingClientRect().width),
    'the synced listbox width never matched the anchor'
  );

  expect(Math.round(listbox.getBoundingClientRect().width)).to.equal(
    Math.round(anchor.getBoundingClientRect().width)
  );
});

// or the reposition guard cannot silently strand a listbox at its anchor's width.
it('releases the synced inline width when sync is unset while the listbox is open', async () => {
  const el = (await fixture(html`
    <lr-combobox data-lr-theme-scope sync="width" style="width: 500px; --lr-transition-fast: 0s">
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const anchor = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="combobox-input"]'
  )!;
  const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

  input.focus();
  await waitUntil(
    () =>
      el.open &&
      listbox.hasAttribute('data-positioned') &&
      getComputedStyle(listbox).visibility === 'visible',
    'the focused combobox did not show a positioned listbox'
  );
  await waitUntil(
    () =>
      Math.round(listbox.getBoundingClientRect().width) ===
      Math.round(anchor.getBoundingClientRect().width),
    'the synced listbox width never matched the anchor'
  );

  el.sync = undefined;
  await el.updateComplete;
  await waitUntil(
    () =>
      Math.round(listbox.getBoundingClientRect().width) <
      Math.round(anchor.getBoundingClientRect().width),
    'the listbox stayed at the anchor width after sync was unset'
  );

  expect(
    Math.round(listbox.getBoundingClientRect().width),
    'an unsynced listbox falls back to its own content-sized clamp'
  ).to.be.lessThan(Math.round(anchor.getBoundingClientRect().width));
});

it('matches a width-synced listbox to an anchor wider than the viewport clamp', async () => {
  // `--lr-popover-viewport-clamp` defaults to 92vw, so a trigger wider than 92vw is exactly a
  // trigger wider than the clamp. Authoring the token below the anchor width reproduces that
  // relationship deterministically at any test-runner window size. Before the fix the synced
  // listbox rendered at the clamp (200px) against a 500px anchor.
  const el = (await fixture(html`
    <lr-combobox data-lr-theme-scope
      sync="width"
      style="width: 500px; --lr-popover-viewport-clamp: 200px; --lr-transition-fast: 0s"
    >
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const anchor = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="combobox-input"]'
  )!;
  const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

  input.focus();
  await waitUntil(
    () =>
      el.open &&
      listbox.hasAttribute('data-positioned') &&
      getComputedStyle(listbox).visibility === 'visible',
    'the focused combobox did not show a positioned listbox'
  );

  const anchorWidth = anchor.getBoundingClientRect().width;
  expect(anchorWidth, 'the fixture anchor is wider than the authored clamp').to.be.greaterThan(200);
  expect(
    listbox.getBoundingClientRect().width,
    'the width-synced listbox is still short of its own anchor'
  ).to.be.closeTo(anchorWidth, 0.5);
});

it('still bounds a width-synced listbox by the measured available inline space', async () => {
  // The viewport-clamp term is gone, but the available-space term must still keep an anchor far
  // wider than the viewport from pushing the listbox off-screen.
  const el = (await fixture(html`
    <lr-combobox data-lr-theme-scope sync="width" style="width: 3000px; --lr-transition-fast: 0s">
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const anchor = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="combobox-input"]'
  )!;
  const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

  input.focus();
  await waitUntil(
    () =>
      el.open &&
      listbox.hasAttribute('data-positioned') &&
      getComputedStyle(listbox).visibility === 'visible',
    'the focused combobox did not show a positioned listbox'
  );

  const available = Number.parseFloat(
    listbox.style.getPropertyValue('--lr-positioner-available-inline-size')
  );
  expect(available, 'the positioner published an available inline size').to.be.greaterThan(0);
  const rendered = listbox.getBoundingClientRect().width;
  expect(rendered, 'the over-wide anchor width was not copied verbatim').to.be.lessThan(
    anchor.getBoundingClientRect().width
  );
  expect(rendered, 'the listbox settles on the measured available space').to.be.closeTo(
    available,
    0.5
  );
});

it('keeps the unsynced listbox capped by the viewport clamp under an over-wide trigger', async () => {
  // The paired half of the two rules above: with `sync` unset the content clamp is unchanged, so
  // a wide trigger must NOT widen the listbox past `min(--lr-popover-viewport-clamp, 28rem)`.
  const el = (await fixture(html`
    <lr-combobox data-lr-theme-scope
      style="width: 500px; --lr-popover-viewport-clamp: 200px; --lr-transition-fast: 0s"
    >
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="combobox-input"]'
  )!;
  const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

  input.focus();
  await waitUntil(
    () =>
      el.open &&
      listbox.hasAttribute('data-positioned') &&
      getComputedStyle(listbox).visibility === 'visible',
    'the focused combobox did not show a positioned listbox'
  );
  await waitUntil(
    () => getComputedStyle(listbox).maxInlineSize === '200px',
    'the unsynced listbox did not keep the viewport clamp'
  );

  expect(listbox.getBoundingClientRect().width).to.be.at.most(200);
});

it('inherits a 20px host font into clear and tag-remove controls and their one-em glyphs', async () => {
  const el = (await fixture(html`
    <lr-combobox
      multiple
      clearable
      style="font: 20px/1 monospace; --lr-combobox-font-size: 20px; --lr-font-size-m: 20px"
    >
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  el.value = ['a'];
  await el.updateComplete;

  const clear = el.shadowRoot!.querySelector<HTMLElement>('[part="clear-button"]')!;
  const clearGlyph = clear.querySelector<SVGElement>('svg')!;
  const remove = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="tag__remove-button"]'
  )!;
  const removeGlyph = remove.querySelector<SVGElement>('svg')!;

  expect(getComputedStyle(el).fontSize).to.equal('20px');
  expect(getComputedStyle(clear).fontSize).to.equal('20px');
  expect(getComputedStyle(clear).fontFamily).to.equal(getComputedStyle(el).fontFamily);
  expect(getComputedStyle(clearGlyph).width).to.equal('20px');
  expect(getComputedStyle(clearGlyph).height).to.equal('20px');
  expect(getComputedStyle(remove).fontSize).to.equal('20px');
  expect(getComputedStyle(remove).fontFamily).to.equal(getComputedStyle(el).fontFamily);
  expect(getComputedStyle(removeGlyph).width).to.equal('20px');
  expect(getComputedStyle(removeGlyph).height).to.equal('20px');
});

it("colors the combobox-input's placeholder text instead of leaving the UA default", async () => {
  const el = (await fixture(html`<lr-combobox placeholder="Pick"></lr-combobox>`)) as LyraCombobox;
  const input = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox-input"]')!;
  const probe = document.createElement('span');
  probe.style.color = 'var(--lr-color-text-quiet)';
  el.shadowRoot!.append(probe);
  const quiet = getComputedStyle(probe).color;
  probe.remove();
  expect(getComputedStyle(input, '::placeholder').color).to.equal(quiet);
});

// -- Host click() forwarding -------------------------------------------------
it("forwards host click() to opening the listbox and focusing the filter input", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  expect(el.open).to.be.false;

  el.click();
  await el.updateComplete;

  expect(el.open).to.be.true;
  const input = el.shadowRoot!.querySelector('[part="combobox-input"]');
  expect(el.shadowRoot!.activeElement === input).to.be.true;
});

it("does not open or steal focus when host click() is called while disabled", async () => {
  const el = (await fixture(html`
    <lr-combobox disabled>
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;

  el.click();
  await el.updateComplete;

  expect(el.open).to.be.false;
});

// -- Lifecycle super calls ---------------------------------------------------
it("chains willUpdate() to super.willUpdate() so a mixin layered under LyraElement would still run", async () => {
  // No shared mixin actually overrides willUpdate() today, so the only way to prove the chain is
  // live (rather than grepping source text for the call) is to patch the base-class hook itself
  // -- the exact hook a future mixin would extend -- and confirm it actually fires.
  const hadOwn = Object.prototype.hasOwnProperty.call(
    LitElement.prototype,
    "willUpdate"
  );
  const original = (
    LitElement.prototype as unknown as {
      willUpdate?: (changed: PropertyValues) => void;
    }
  ).willUpdate;
  let called = false;
  (
    LitElement.prototype as unknown as {
      willUpdate: (changed: PropertyValues) => void;
    }
  ).willUpdate = function (this: LitElement, changed: PropertyValues) {
    called = true;
    original?.call(this, changed);
  };
  try {
    // Deliberately no slotted `<lr-option>` children: they're LyraElement subclasses too, and if
    // this used `basic()` a passing result couldn't distinguish "the combobox itself chained the
    // call" from "some sibling LyraElement in the fixture happened to trigger the patched hook".
    const el = (await fixture(
      html`<lr-combobox></lr-combobox>`
    )) as LyraCombobox;
    await el.updateComplete;
    expect(called).to.be.true;
  } finally {
    if (hadOwn) {
      (LitElement.prototype as unknown as { willUpdate: unknown }).willUpdate =
        original;
    } else {
      delete (LitElement.prototype as unknown as { willUpdate?: unknown })
        .willUpdate;
    }
  }
});
