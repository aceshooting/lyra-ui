import { fixture, expect, oneEvent, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';
import type { LyraOption } from '../../lr-option.js';
import { basic, requiredItem, trigger, rows, multi, overflowTag } from '../../../../test/select-fixtures.js';

describe("getTag", () => {
  it("renders a consumer-supplied chip per selected option, with its index", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.getTag = (option, index) =>
      html`<span class="custom" data-index=${index}
        >${option.label.toUpperCase()}</span
      >`;
    el.value = ["a", "b"];
    await el.updateComplete;

    const custom = [
      ...el.shadowRoot!.querySelectorAll(".custom"),
    ] as HTMLElement[];
    expect(custom.map((node) => node.textContent)).to.deep.equal([
      "APPLE",
      "BANANA",
    ]);
    expect(custom.map((node) => node.dataset["index"])).to.deep.equal([
      "0",
      "1",
    ]);
    expect(
      el.shadowRoot!.querySelector('[part="tag-label"]') === null
    ).to.equal(true);
  });

  it("renders a returned string as text, never as markup", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.getTag = () => "<b>bold</b>";
    el.value = ["a"];
    await el.updateComplete;
    const container = el.shadowRoot!.querySelector(
      '[part="tags"]'
    ) as HTMLElement;
    expect(container.querySelector("b") === null).to.equal(true);
    expect(container.textContent).to.contain("<b>bold</b>");
  });

  it("still collapses past max-options-visible", async () => {
    const el = (await fixture(multi())) as LyraSelect;
    el.getTag = (option) => option.value;
    el.maxOptionsVisible = 1;
    el.strings = { selectSelectedOverflow: "+{n}" };
    el.value = ["a", "b", "c"];
    await el.updateComplete;
    expect(overflowTag(el)!.textContent!.trim()).to.equal("+2");
  });
});

describe("placement", () => {
  it("defaults to mapped bottom and reflects", async () => {
    const el = (await fixture(basic())) as LyraSelect;
    expect(el.placement).to.equal("bottom");
    await el.updateComplete;
    expect(el.getAttribute("placement")).to.equal("bottom");
  });

  it("positions the listbox above the trigger when asked to", async () => {
    const wrapper = await fixture(html`
      <div style="padding-block-start: 320px;">
        <lr-select placement="top-start">
          <lr-option value="a">Apple</lr-option>
          <lr-option value="b">Banana</lr-option>
        </lr-select>
      </div>
    `);
    const el = wrapper.querySelector("lr-select") as LyraSelect;
    const shown = oneEvent(el, 'lr-after-show');
    el.open = true;
    await el.updateComplete;
    await shown;

    const listbox = el
      .shadowRoot!.querySelector('[part="listbox"]')!
      .getBoundingClientRect();
    const anchor = trigger(el).getBoundingClientRect();
    expect(listbox.bottom).to.be.at.most(anchor.top + 1);
  });

  it("refreshes placement and hoist strategy in place while already open", async () => {
    const wrapper = await fixture(html`
      <div style="padding-block: 280px;">
        <lr-select placement="bottom-start">
          <lr-option value="a">Apple</lr-option>
          <lr-option value="b">Banana</lr-option>
        </lr-select>
      </div>
    `);
    const el = wrapper.querySelector("lr-select") as LyraSelect;
    const shown = oneEvent(el, 'lr-after-show');
    el.open = true;
    await el.updateComplete;
    await shown;
    const initialCleanup = (el as unknown as { cleanup?: () => void }).cleanup;
    const overlay = (el as unknown as { overlayHandle?: unknown })
      .overlayHandle;

    el.placement = "top-start";
    await el.updateComplete;
    await (el as unknown as { cleanup: { ready: Promise<boolean> } }).cleanup.ready;
    const listbox =
      el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    expect(listbox.getBoundingClientRect().bottom).to.be.at.most(
      trigger(el).getBoundingClientRect().top + 1
    );
    expect(
      (el as unknown as { cleanup?: () => void }).cleanup !== initialCleanup
    ).to.be.true;
    expect(
      (el as unknown as { overlayHandle?: unknown }).overlayHandle === overlay,
      "refresh does not reorder the stack"
    ).to.be.true;

    const placementCleanup = (el as unknown as { cleanup?: () => void })
      .cleanup;
    el.hoist = true;
    await el.updateComplete;
    // wait-reason: hoist re-places through a path with no observable hook
    await aTimeout(20);
    expect(getComputedStyle(listbox).position).to.equal("fixed");
    expect(
      (el as unknown as { cleanup?: () => void }).cleanup !== placementCleanup
    ).to.be.true;
    expect(
      (el as unknown as { overlayHandle?: unknown }).overlayHandle === overlay
    ).to.be.true;
  });

  it("refreshes live position options when a same-batch close is vetoed", async () => {
    const wrapper = await fixture(html`
      <div style="padding-block: 280px;">
        <lr-select placement="bottom-start">
          <lr-option value="a">Apple</lr-option>
          <lr-option value="b">Banana</lr-option>
        </lr-select>
      </div>
    `);
    const el = wrapper.querySelector("lr-select") as LyraSelect;
    const shown = oneEvent(el, 'lr-after-show');
    el.open = true;
    await el.updateComplete;
    await shown;
    const initialCleanup = (el as unknown as { cleanup?: () => void }).cleanup;
    const overlay = (el as unknown as { overlayHandle?: unknown })
      .overlayHandle;
    el.addEventListener("lr-hide", (event) => event.preventDefault(), {
      once: true,
    });

    // Keep all three writes in one Lit batch. The close is vetoed in willUpdate(), but the two
    // live position options still have to reach the already-open popup during that same update.
    el.open = false;
    el.placement = "top-start";
    el.hoist = true;
    await el.updateComplete;
    // wait-reason: asserting the vetoed close still applies live position options; no event marks it
    await aTimeout(40);

    const listbox =
      el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    expect(el.open, "the close veto keeps the popup open").to.be.true;
    expect(getComputedStyle(listbox).position).to.equal("fixed");
    expect(listbox.getBoundingClientRect().bottom).to.be.at.most(
      trigger(el).getBoundingClientRect().top + 1
    );
    expect(
      (el as unknown as { cleanup?: () => void }).cleanup !== initialCleanup
    ).to.be.true;
    expect(
      (el as unknown as { overlayHandle?: unknown }).overlayHandle === overlay,
      "position refresh preserves the existing stack lease"
    ).to.be.true;
  });

  it("refreshes logical left/right placement when effective direction changes while open", async () => {
    const el = (await fixture(html`
      <lr-select placement="left-start"
        ><lr-option value="a">Apple</lr-option></lr-select
      >
    `)) as LyraSelect;
    el.open = true;
    await el.updateComplete;
    const before = (el as unknown as { cleanup?: () => void }).cleanup;
    const overlay = (el as unknown as { overlayHandle?: unknown })
      .overlayHandle;

    el.dir = "rtl";
    await el.updateComplete;
    await (el as unknown as { cleanup: { ready: Promise<boolean> } }).cleanup.ready;
    expect((el as unknown as { cleanup?: () => void }).cleanup !== before).to.be
      .true;
    expect(
      (el as unknown as { overlayHandle?: unknown }).overlayHandle === overlay
    ).to.be.true;
  });
});

describe("lr-select mapped Select parity surface", () => {
  it("exposes defaultValue and a writable selectedOptions snapshot", async () => {
    const el = (await fixture(html`
      <lr-select default-value="b">
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-select>
    `)) as LyraSelect & {
      defaultValue: string | string[];
      selectedOptions: LyraOption[];
    };
    await el.updateComplete;
    expect(el.defaultValue).to.equal("b");
    expect(el.value).to.equal("b");
    expect(el.selectedOptions.map((option) => option.value)).to.deep.equal([
      "b",
    ]);
    el.value = "a";
    el.formResetCallback();
    expect(el.value).to.equal("b");
  });

  it("exposes selectedData -- the selected option's own opaque data, by reference", async () => {
    const payload = { record: "b" };
    const el = (await fixture(html`
      <lr-select>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-select>
    `)) as LyraSelect & { selectedData: readonly unknown[] };
    const [, banana] = [...el.querySelectorAll("lr-option")] as LyraOption[];
    banana!.data = payload;
    el.value = "b";
    await el.updateComplete;

    expect(el.selectedData.length).to.equal(1);
    expect(el.selectedData[0]).to.equal(payload);

    el.value = "a";
    await el.updateComplete;
    expect(el.selectedData).to.deep.equal([undefined]);
  });

  it("surfaces the newly selected option's data by reference in lr-input/lr-change details", async () => {
    const payload = { record: "b" };
    const el = (await fixture(html`
      <lr-select>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-select>
    `)) as LyraSelect;
    const [, banana] = [...el.querySelectorAll("lr-option")] as LyraOption[];
    banana!.data = payload;
    el.open = true;
    await el.updateComplete;

    const seen: unknown[] = [];
    for (const type of ["lr-input", "lr-change"]) {
      el.addEventListener(type, (e) =>
        seen.push((e as CustomEvent<{ data: unknown[] }>).detail.data)
      );
    }
    requiredItem(rows(el), 1, "second option row").click();
    await el.updateComplete;

    expect(seen.length).to.equal(2);
    for (const data of seen) {
      expect((data as unknown[])[0]).to.equal(payload);
    }
  });

  it("keeps selectedData and the lr-change data detail index-aligned with value when a stale committed value has no live option", async () => {
    const payload = { record: "b" };
    const el = (await fixture(html`
      <lr-select multiple>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-select>
    `)) as LyraSelect & { selectedData: readonly unknown[] };
    const [, banana] = [...el.querySelectorAll("lr-option")] as LyraOption[];
    banana!.data = payload;
    // A stale committed value that currently matches no live option -- see `isUnknownValue()`.
    el.value = ["stale"];
    await el.updateComplete;
    expect(el.selectedData).to.deep.equal([undefined]);

    el.open = true;
    await el.updateComplete;
    const seen: unknown[][] = [];
    for (const type of ["lr-input", "lr-change"]) {
      el.addEventListener(type, (e) =>
        seen.push((e as CustomEvent<{ data: unknown[] }>).detail.data)
      );
    }
    requiredItem(rows(el), 1, "second option row").click();
    await el.updateComplete;

    expect(el.value).to.deep.equal(["stale", "b"]);
    // `data` stays the same length as `value`: the stale value's own slot is `undefined`, never
    // dropped, so `b`'s payload lands at index 1 -- not shifted into index 0.
    expect(el.selectedData.length).to.equal(2);
    expect(el.selectedData[0]).to.equal(undefined);
    expect(el.selectedData[1]).to.equal(payload);
    expect(seen.length).to.equal(2);
    for (const data of seen) {
      expect(data.length).to.equal(2);
      expect(data[0]).to.equal(undefined);
      expect(data[1]).to.equal(payload);
    }
  });

  it("accepts a direct defaultValue property write in both single and multiple shapes", async () => {
    const el = (await fixture(html`
      <lr-select>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-select>
    `)) as LyraSelect & { defaultValue: string | string[] };
    await el.updateComplete;
    expect(el.defaultValue).to.equal("");

    // Array input in single mode keeps only the first entry.
    el.defaultValue = ["a", "b"];
    await el.updateComplete;
    expect(el.defaultValue).to.equal("a");
    expect(el.value).to.equal("a");

    // Falsy input clears it back to the empty string.
    el.defaultValue = "";
    await el.updateComplete;
    expect(el.defaultValue).to.equal("");
    expect(el.value).to.equal("");

    el.multiple = true;
    await el.updateComplete;
    // A plain string in multiple mode becomes a one-element array.
    el.defaultValue = "b";
    await el.updateComplete;
    expect(el.defaultValue).to.deep.equal(["b"]);
    expect(el.value).to.deep.equal(["b"]);
  });

  it("treats a non-array selectedOptions write as an empty selection", async () => {
    const el = (await fixture(
      html`<lr-select><lr-option value="a">Apple</lr-option></lr-select>`
    )) as LyraSelect;
    await el.updateComplete;
    el.value = "a";
    await el.updateComplete;
    expect(el.value).to.equal("a");

    (el as unknown as { selectedOptions: unknown }).selectedOptions = null;
    await el.updateComplete;
    expect(el.value).to.equal("");
    expect(el.selectedOptions).to.deep.equal([]);
  });

  it("falls back to the raw value when a programmatic value has no matching option", async () => {
    const el = (await fixture(
      html`<lr-select><lr-option value="a">Apple</lr-option></lr-select>`
    )) as LyraSelect;
    await el.updateComplete;
    el.value = "ghost";
    await el.updateComplete;
    const display = el.shadowRoot!.querySelector(
      '[part="display-input"]'
    ) as HTMLElement;
    // The raw value stays reachable in the visible text, but the trigger
    // now also flags it as unknown (a trailing "not in catalog" badge) rather than rendering it as
    // an ordinary, unexplained label -- see the dedicated describe block below for the full contract.
    expect(display.textContent).to.contain("ghost");
    expect(display.hasAttribute("data-unknown-value")).to.be.true;
  });

  it("commits live selectedOptions occurrences silently and keeps returned arrays detached", async () => {
    const el = (await fixture(html`
      <lr-select multiple name="fruit">
        <lr-option value="same">First occurrence</lr-option>
        <lr-option value="same">Second occurrence</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-select>
    `)) as LyraSelect;
    await el.updateComplete;
    const [first, second, banana] = [
      ...el.querySelectorAll("lr-option"),
    ] as LyraOption[];
    if (!first || !second || !banana) {
      throw new Error('Expected all selected-options fixtures.');
    }
    const events: string[] = [];
    el.addEventListener("input", () => events.push("input"));
    el.addEventListener("change", () => events.push("change"));

    el.selectedOptions = [second, banana];
    await el.updateComplete;

    expect(el.value).to.deep.equal(["same", "b"]);
    expect(el.selectedOptions).to.deep.equal([second, banana]);
    expect([first.selected, second.selected, banana.selected]).to.deep.equal([
      false,
      true,
      true,
    ]);
    expect(events).to.deep.equal([]);

    const snapshot = el.selectedOptions;
    snapshot.length = 0;
    expect(el.selectedOptions).to.deep.equal([second, banana]);

    const foreign = document.createElement("lr-option") as LyraOption;
    foreign.value = "foreign";
    first.remove();
    el.selectedOptions = [foreign, first];
    await el.updateComplete;
    expect(el.value).to.deep.equal([]);
    expect(el.selectedOptions).to.deep.equal([]);

    el.multiple = false;
    await el.updateComplete;
    el.selectedOptions = [banana, second];
    await el.updateComplete;
    expect(el.value).to.equal("b");
    expect(el.selectedOptions).to.deep.equal([banana]);
  });

  it("renders legal removable multi-value tags with every mapped subpart", async () => {
    const el = (await fixture(html`
      <lr-select multiple .value=${["a", "b"]}>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-select>
    `)) as LyraSelect & { selectedOptions: LyraOption[] };
    await el.updateComplete;
    const remove = el.shadowRoot!.querySelector(
      '[part~="tag__remove-button"]'
    ) as HTMLButtonElement;
    expect(remove != null).to.equal(true);
    expect(remove.closest('button[part~="trigger"]') === null).to.equal(true);
    expect(remove.part.contains("tag__remove-button__button")).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part~="tag__base"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part~="tag__content"]')).to.exist;
    remove.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(["b"]);
    expect(el.selectedOptions.map((option) => option.value)).to.deep.equal([
      "b",
    ]);
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute("part")
    ).to.contain("tag__remove-button");
  });

  it("accepts hoist/filled/help-text/prefix/suffix aliases and clear/expand icon slots", async () => {
    const el = (await fixture(html`
      <lr-select hoist filled help-text="Alias hint" with-clear value="a">
        <span slot="prefix">P</span><span slot="suffix">S</span>
        <span slot="clear-icon">clear</span
        ><span slot="expand-icon">expand</span>
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect & { hoist: boolean; filled: boolean; helpText: string };
    expect(el.hoist).to.be.true;
    expect(el.filled).to.be.true;
    const prefix = el.shadowRoot!.querySelector(
      'slot[part="prefix"]'
    ) as HTMLSlotElement;
    const suffix = el.shadowRoot!.querySelector(
      'slot[part="suffix"]'
    ) as HTMLSlotElement;
    expect(prefix.assignedElements()[0]?.textContent).to.equal("P");
    expect(suffix.assignedElements()[0]?.textContent).to.equal("S");
    expect(el.shadowRoot!.querySelector('[part~="form-control-help-text"]')).to
      .exist;
    expect(
      el.shadowRoot!.querySelector('[part~="hint"]')?.textContent
    ).to.contain("Alias hint");
    const clear = el.shadowRoot!.querySelector(
      'slot[name="clear-icon"]'
    ) as HTMLSlotElement;
    const expand = el.shadowRoot!.querySelector(
      'slot[name="expand-icon"]'
    ) as HTMLSlotElement;
    expect(clear.assignedElements()[0]?.textContent).to.equal("clear");
    expect(expand.assignedElements()[0]?.textContent).to.equal("expand");
    await el.show();
    expect(
      (el.shadowRoot!.querySelector('[part="listbox"]') as HTMLElement).style
        .position
    ).to.equal("fixed");
  });

  it("forwards autofocus/title and reflects the blank custom state", async () => {
    const el = (await fixture(html`
      <lr-select autofocus title="Choose fruit"
        ><lr-option value="a">Apple</lr-option></lr-select
      >
    `)) as LyraSelect;
    const button = trigger(el);
    expect(button.autofocus).to.be.true;
    expect(button.title).to.equal("Choose fruit");
    expect(el.matches(":state(blank)")).to.be.true;
    el.value = "a";
    await el.updateComplete;
    expect(el.matches(":state(blank)")).to.be.false;
  });

  it("returns promises that settle after matching after-events", async () => {
    const el = (await fixture(basic())) as LyraSelect & {
      show(): Promise<void>;
      hide(): Promise<void>;
    };
    const seen: string[] = [];
    el.addEventListener("lr-show", () => seen.push("show"));
    el.addEventListener("lr-after-show", () => seen.push("after-show"));
    await el.show();
    expect(seen).to.deep.equal(["show", "after-show"]);
    el.addEventListener("lr-hide", () => seen.push("hide"));
    el.addEventListener("lr-after-hide", () => seen.push("after-hide"));
    await el.hide();
    expect(seen).to.deep.equal(["show", "after-show", "hide", "after-hide"]);
  });

  it("renders a large option set through the delegated listbox path", async () => {
    const el = document.createElement("lr-select") as LyraSelect;
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < 1000; index++) {
      const option = document.createElement("lr-option") as LyraOption;
      option.value = String(index);
      option.textContent = `Option ${index}`;
      fragment.append(option);
    }
    el.append(fragment);
    const started = performance.now();
    document.body.append(el);
    try {
      el.open = true;
      await el.updateComplete;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );
      expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(200);
      expect(performance.now() - started).to.be.below(3000);
    } finally {
      el.remove();
    }
  });
});

// An empty-valued <lr-option> must be a stable controlled selection.
// Contract: assigning `undefined`/`null` to `value`/`defaultValue` clears the selection; every
// string, INCLUDING `''`, is a candidate value resolved against the current options instead.
describe('empty-valued option as a stable controlled selection', () => {
  const withEmptyOption = () => html`
    <lr-select>
      <lr-option value="">None</lr-option>
      <lr-option value="a">Apple</lr-option>
    </lr-select>
  `;

  it('selects the empty-valued option when assigned programmatically', async () => {
    const el = (await fixture(withEmptyOption())) as LyraSelect;
    el.value = 'a';
    await el.updateComplete;
    el.value = '';
    await el.updateComplete;
    expect(el.value, 'the empty-valued option is selected, not cleared').to.equal('');
    expect(el.selectedOptions.length, 'an option actually matched').to.equal(1);
    expect(el.selectedOptions[0]!.value).to.equal('');
    expect(el.matches(':state(blank)'), 'a real selection is not the blank state').to.be.false;
  });

  it('selects the empty-valued option when its row is clicked (pointer path)', async () => {
    const el = (await fixture(withEmptyOption())) as LyraSelect;
    el.open = true;
    await el.updateComplete;
    setTimeout(() => requiredItem(rows(el), 0, 'empty-valued option row').click());
    await oneEvent(el, 'change');
    expect(el.value).to.equal('');
    expect(el.selectedOptions.length, 'the pointer path already worked; the fix must not regress it').to.equal(1);
  });

  it('undefined clears an existing selection, distinct from selecting the empty-valued option', async () => {
    const el = (await fixture(withEmptyOption())) as LyraSelect;
    el.value = 'a';
    await el.updateComplete;
    el.value = undefined;
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(el.selectedOptions.length, 'no option matched -- this really is a clear').to.equal(0);
    expect(el.matches(':state(blank)')).to.be.true;
  });

  it('null clears an existing selection, distinct from selecting the empty-valued option', async () => {
    const el = (await fixture(withEmptyOption())) as LyraSelect;
    el.value = 'a';
    await el.updateComplete;
    el.value = null;
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(el.selectedOptions.length).to.equal(0);
    expect(el.matches(':state(blank)')).to.be.true;
  });

  it('multiple mode: an empty string in the array selects the empty-valued occurrence alongside others', async () => {
    const el = (await fixture(html`
      <lr-select multiple>
        <lr-option value="">None</lr-option>
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    el.value = ['', 'a'];
    await el.updateComplete;
    expect(el.value).to.deep.equal(['', 'a']);
    expect(el.selectedOptions.map((option) => option.value)).to.deep.equal(['', 'a']);
  });

  it('multiple mode: an empty array still clears, distinct from selecting the empty-valued option', async () => {
    const el = (await fixture(html`
      <lr-select multiple>
        <lr-option value="">None</lr-option>
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    el.value = ['', 'a'];
    await el.updateComplete;
    el.value = [];
    await el.updateComplete;
    expect(el.value).to.deep.equal([]);
    expect(el.matches(':state(blank)')).to.be.true;
  });

  it('default-value="" targets the empty-valued option too, and a form reset restores it', async () => {
    const form = (await fixture(html`
      <form>
        <lr-select name="choice" default-value="">
          <lr-option value="">None</lr-option>
          <lr-option value="a">Apple</lr-option>
        </lr-select>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-select') as LyraSelect;
    await el.updateComplete;
    expect(el.value, 'the declared default-value="" selects the empty-valued option').to.equal('');
    expect(el.selectedOptions.length).to.equal(1);

    el.value = 'a';
    await el.updateComplete;
    form.reset();
    expect(el.value).to.equal('');
    expect(
      el.selectedOptions.length,
      'reset restores the matched empty-valued option, not a bare clear'
    ).to.equal(1);
  });
});

// A committed value matching no option must not leak its raw string to
// the trigger with no explanation. Mirrors lr-model-select's dashed/italic "not in catalog"
// treatment (see model-select.class.ts's effectiveEntries), adapted to this component's own
// trigger label and multiple-mode tags. The raw value itself stays fully reachable through
// `value`/`selectedOptions` -- only the presentation changes.
describe('unknown committed value presentation', () => {
  it('flags the trigger label as unknown when the committed value matches no option', async () => {
    const el = (await fixture(html`
      <lr-select value="ghost">
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    await el.updateComplete;

    expect(el.value, 'the raw value is still reachable').to.equal('ghost');
    const displayInput = el.shadowRoot!.querySelector('[part="display-input"]')!;
    expect(displayInput.hasAttribute('data-unknown-value')).to.be.true;
    expect(displayInput.textContent).to.contain('ghost');
    const badge = displayInput.querySelector('[part="unknown-value"]');
    expect(badge, 'a distinguishing badge renders next to the raw value').to.exist;
  });

  it('shows the placeholder, not an unknown badge, when a matched value is cleared to an empty string', async () => {
    const el = (await fixture(html`
      <lr-select placeholder="Paragraph style" value="Normal">
        <lr-option value="Normal">Normal</lr-option>
      </lr-select>
    `)) as LyraSelect;
    await el.updateComplete;
    el.querySelector('lr-option')!.remove();
    el.value = '';
    await waitUntil(() => {
      const display = el.shadowRoot!.querySelector('[part="display-input"]')!;
      return !display.hasAttribute('data-unknown-value') && !display.querySelector('[part="unknown-value"]') &&
        (display.textContent ?? '').includes('Paragraph style');
    }, 'a cleared value renders the placeholder');
    expect(el.value).to.equal('');
  });

  it('still labels an explicit empty-valued option', async () => {
    const el = (await fixture(html`
      <lr-select value="">
        <lr-option value="">None</lr-option>
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    await el.updateComplete;
    const display = el.shadowRoot!.querySelector('[part="display-input"]')!;
    expect(display.textContent).to.contain('None');
    expect(display.hasAttribute('data-unknown-value')).to.be.false;
  });

  it('retints the open-listbox "not in catalog" badge from --lr-select-option-badge-bg', async () => {
    const el = (await fixture(html`
      <lr-select value="ghost" with-unknown-option style="--lr-select-option-badge-bg: rgb(1, 2, 3);">
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    const badge = el.shadowRoot!.querySelector('[part="option-badge"]') as HTMLElement;
    expect(badge, 'the synthetic unmatched-value row renders its badge while open').to.exist;
    expect(getComputedStyle(badge).backgroundColor).to.equal('rgb(1, 2, 3)');
  });

  it('renders the shipped English default for the unknown-value badge with no locale registered', async () => {
    const el = (await fixture(html`
      <lr-select value="ghost">
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    await el.updateComplete;
    const displayInput = el.shadowRoot!.querySelector('[part="display-input"]')!;
    const badge = displayInput.querySelector('[part="unknown-value"]');
    expect(badge?.textContent).to.equal('not in catalog');
  });

  it("localizes the unknown-value badge through a .strings override", async () => {
    const el = (await fixture(html`
      <lr-select value="ghost">
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    el.strings = { notInCatalog: 'Hors catalogue' };
    await el.updateComplete;
    const displayInput = el.shadowRoot!.querySelector('[part="display-input"]')!;
    const badge = displayInput.querySelector('[part="unknown-value"]');
    expect(badge?.textContent).to.equal('Hors catalogue');
  });

  it('does not flag a value that matches an option', async () => {
    const el = (await fixture(basic())) as LyraSelect;
    el.value = 'a';
    await el.updateComplete;
    const displayInput = el.shadowRoot!.querySelector('[part="display-input"]')!;
    expect(displayInput.hasAttribute('data-unknown-value')).to.be.false;
    expect(displayInput.querySelector('[part="unknown-value"]') === null).to.be.true;
  });

  it('flags only the unmatched tag in multiple mode, not every selected tag', async () => {
    const el = (await fixture(html`
      <lr-select multiple>
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    el.value = ['a', 'ghost'];
    await el.updateComplete;

    const tags = el.shadowRoot!.querySelectorAll('[part~="tag"]');
    expect(tags).to.have.length(2);
    expect(
      requiredItem(tags, 0, 'matched tag').hasAttribute('data-unknown-value'),
      'the matched value is not flagged'
    ).to.be.false;
    expect(
      requiredItem(tags, 1, 'unmatched tag').hasAttribute('data-unknown-value'),
      'the unmatched value is flagged'
    ).to.be.true;
    expect(
      requiredItem(tags, 1, 'unmatched tag').querySelector('[part="unknown-value"]'),
      'the unmatched chip carries the badge'
    ).to.exist;
  });
});
