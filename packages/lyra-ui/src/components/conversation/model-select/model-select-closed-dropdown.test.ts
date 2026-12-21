import { fixture, expect, oneEvent, html } from '@open-wc/testing';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-model-select.js';
import type { LyraModelSelect } from '../../lr-model-select.js';
import { CATALOG, trigger, rows, rejectScheduledUpdateWarnings } from '../../../../test/model-select-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

const LONG_PROVIDER = `provider-${"unbroken-model-provider-name-".repeat(12)}`;
rejectScheduledUpdateWarnings();


// -- Closed-dropdown mode -----------------------------------------------

it("opens the closed dropdown by clicking the trigger and selects an option, emitting lr-change", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  let detail: { value: string; inCatalog: boolean } | undefined;
  el.addEventListener("lr-change", (e) => (detail = (e as CustomEvent).detail));
    setTimeout(() => rows(el)[1]!.click());
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("mistral");
  expect(el.open).to.be.false;
  expect(detail).to.deep.equal({ value: "mistral", inCatalog: true });
});

it("navigates the closed dropdown with ArrowDown and commits with Enter", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.true;

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  setTimeout(() =>
    btn.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("llama3.1");
});

it("jumps to the last row with End and commits it", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  el.open = true;
  await el.updateComplete;

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "End",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  setTimeout(() =>
    btn.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("qwen2.5-coder");
});

it("closes the closed dropdown on Escape without changing the value", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  el.value = "mistral";
  el.open = true;
  await el.updateComplete;

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(el.value).to.equal("mistral");
});

it("navigates the closed dropdown with ArrowUp (opens when closed, moves the active index up while open, floored at 0)", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open, "ArrowUp must open the dropdown when it starts closed").to.be
    .true;

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(
    (el as unknown as { activeIndex: number }).activeIndex,
    "floored at 0, not negative"
  ).to.equal(0);
});

it("jumps to the first row with Home in the closed dropdown", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  el.open = true;
  await el.updateComplete;

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "End",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(
    CATALOG.length - 1
  );

  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Home",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(0);
});

it("Enter with no active row simply closes the closed dropdown without selecting anything", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.true;
  expect(
    (el as unknown as { activeIndex: number }).activeIndex,
    "opening via ArrowDown leaves no row active"
  ).to.equal(-1);

  let changeFired = false;
  el.addEventListener("lr-change", () => (changeFired = true));
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(changeFired, "no row was active, so Enter must not commit a value").to
    .be.false;
});

it("closes the closed dropdown by clicking the trigger a second time while it is open", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const btn = trigger(el);
  btn.click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  btn.click();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("onTriggerClick guards against a stale effectiveDisabled state (defensive branch, unreachable via a real disabled-button click)", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  el.disabled = true;
  (el as unknown as { onTriggerClick(): void }).onTriggerClick();
  expect(el.open).to.be.false;
});

it("shows a synthetic, distinctly-marked row for a stale value not present in the catalog", async () => {
  const el = (await fixture(
    html`<lr-model-select
      value="ancient-model"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;

  const all = rows(el);
  expect(all.length).to.equal(4);
    const synthetic = all[all.length - 1]!;
    expect(synthetic.dataset["value"]).to.equal("ancient-model");
  expect(synthetic.hasAttribute("data-synthetic")).to.be.true;
  expect(synthetic.querySelector('[part="option-badge"]')).to.exist;
  // The trigger label still shows the stale value's text, unmarked.
  expect(trigger(el).textContent).to.contain("ancient-model");
});

it("keeps a long provider badge inside a 320px allocation in both modes and text directions", async () => {
  for (const direction of ["ltr", "rtl"] as const) {
    for (const allowCustom of [false, true]) {
      const allocation = (await fixture(html`
        <div
          dir=${direction}
          style="display: grid; inline-size: 320px; max-inline-size: 100%"
        >
          <lr-model-select
            provider=${LONG_PROVIDER}
            ?allow-custom=${allowCustom}
            .catalog=${CATALOG}
          ></lr-model-select>
        </div>
      `)) as HTMLDivElement;
      const el = allocation.querySelector("lr-model-select") as LyraModelSelect;
      const control = allowCustom
        ? (el.shadowRoot!.querySelector('[part="combobox"]') as HTMLElement)
        : trigger(el);
      const badge = el.shadowRoot!.querySelector(
        '[part="provider-badge"]'
      ) as HTMLElement;
      const allocationRect = allocation.getBoundingClientRect();
      const controlRect = control.getBoundingClientRect();
      const badgeRect = badge.getBoundingClientRect();
      const context = `${direction} ${
        allowCustom ? "free-text" : "closed"
      } mode`;

      expect(
        controlRect.left,
        `${context}: control stays inside its allocation`
      ).to.be.at.least(allocationRect.left - 0.5);
      expect(
        controlRect.right,
        `${context}: control stays inside its allocation`
      ).to.be.at.most(allocationRect.right + 0.5);
      expect(
        badgeRect.left,
        `${context}: badge stays inside its control`
      ).to.be.at.least(controlRect.left - 0.5);
      expect(
        badgeRect.right,
        `${context}: badge stays inside its control`
      ).to.be.at.most(controlRect.right + 0.5);
      expect(
        badge.scrollWidth,
        `${context}: badge actually truncates long text`
      ).to.be.greaterThan(badge.clientWidth);
      expect(
        getComputedStyle(badge).textOverflow,
        `${context}: truncation has an ellipsis`
      ).to.equal("ellipsis");
    }
  }
});

it('localizes the synthetic-row "not in catalog" badge via this.localize(), not hardcoded English', async () => {
  const el = (await fixture(
    html`<lr-model-select
      value="ancient-model"
      .catalog=${CATALOG}
      .strings=${{ notInCatalog: "absent du catalogue" }}
    ></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;
    const synthetic = rows(el)[rows(el).length - 1]!;
  expect(
    synthetic.querySelector('[part="option-badge"]')!.textContent
  ).to.equal("absent du catalogue");
});

it('defaults to English "not in catalog" when no strings override is set', async () => {
  const el = (await fixture(
    html`<lr-model-select
      value="ancient-model"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;
    const synthetic = rows(el)[rows(el).length - 1]!;
  expect(
    synthetic.querySelector('[part="option-badge"]')!.textContent
  ).to.equal("not in catalog");
});

it("does not append a synthetic row when catalog is empty, even for a set value", async () => {
  const el = (await fixture(
    html`<lr-model-select value="anything"></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;
  expect(rows(el).length).to.equal(0);
});
