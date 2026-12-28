import { fixture, expect, oneEvent, html } from '@open-wc/testing';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-model-select.js';
import type { LyraModelSelect } from '../../lr-model-select.js';
import { CATALOG, trigger, input, rows, rejectScheduledUpdateWarnings } from '../../../../test/model-select-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());
rejectScheduledUpdateWarnings();


// -- Free-text mode -------------------------------------------------------

it("filters suggestions by id/label substring, case-insensitively, as the user types", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "QWEN";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  const visible = rows(el);
  expect(visible.length).to.equal(1);
    expect(visible[0]!.textContent).to.contain("qwen2.5-coder");
});

it("shows the localized empty-listbox message when no suggestions match the typed query", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "no-such-model";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  const empty = el.shadowRoot!.querySelector('[part="empty"]') as HTMLElement;
  expect(empty != null).to.equal(true);
  expect(empty.textContent).to.equal("No matches");
});

it("localizes the empty-listbox message via this.localize() when .strings overrides noMatches", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      .catalog=${CATALOG}
      .strings=${{ noMatches: "Aucun résultat" }}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "no-such-model";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  const empty = el.shadowRoot!.querySelector('[part="empty"]') as HTMLElement;
  expect(empty.textContent).to.equal("Aucun résultat");
});

it("commits a highlighted suggestion with Enter, emitting lr-change with inCatalog true", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  await el.updateComplete;
  inp.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;

  let detail: { value: string; inCatalog: boolean } | undefined;
  el.addEventListener("lr-change", (e) => (detail = (e as CustomEvent).detail));
  setTimeout(() =>
    inp.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("llama3.1");
  expect(detail).to.deep.equal({ value: "llama3.1", inCatalog: true });
});

it("commits raw typed text not in the catalog when allow-custom is set, with inCatalog false", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "my-custom-model";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  let detail: { value: string; inCatalog: boolean } | undefined;
  el.addEventListener("lr-change", (e) => (detail = (e as CustomEvent).detail));
  setTimeout(() =>
    inp.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("my-custom-model");
  expect(detail).to.deep.equal({ value: "my-custom-model", inCatalog: false });
});

it("commits arbitrary typed text when there is no catalog at all", async () => {
  const el = (await fixture(
    html`<lr-model-select></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "whatever-i-want";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  setTimeout(() =>
    inp.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await oneEvent(el, "lr-change");
  expect(el.value).to.equal("whatever-i-want");
});

it("reverts typed text back to the current value on Escape, without committing", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      value="mistral"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  await el.updateComplete;
  inp.value = "something-else-entirely";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;
  expect(el.open).to.be.true;

  inp.dispatchEvent(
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
  expect(input(el).value).to.equal("mistral");
});

it("shows a synthetic suggestion for a stale value in free-text mode", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      value="ancient-model"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  await el.updateComplete;

  const all = rows(el);
  const synthetic = Array.from(all).find(
      (r) => r.dataset["value"] === "ancient-model"
  );
  expect(synthetic != null).to.equal(true);
  expect(synthetic!.hasAttribute("data-synthetic")).to.be.true;
});

it("opens the free-text suggestion popup on ArrowDown when not yet open", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  expect(el.open).to.be.false;
  inp.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.true;
});

it("navigates free-text suggestions with ArrowUp (opens when closed, moves the active index up while open, floored at 0)", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open, "ArrowUp must open the popup when it starts closed").to.be
    .true;

  inp.dispatchEvent(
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

it("jumps to the first and last suggestion rows with Home/End in free-text mode", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  el.open = true;
  await el.updateComplete;

  inp.dispatchEvent(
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

  inp.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Home",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(0);
});

it("suppresses the free-text input blur handler during a mode switch back to the closed dropdown", async () => {
  const el = (await fixture(
    html`<lr-model-select allow-custom .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  await el.updateComplete;
  expect(el.open, "focusing the free-text input opens the suggestion popup").to
    .be.true;

  el.allowCustom = false; // switches to closed-dropdown mode while the input is still focused,
  // which structurally blurs it synchronously mid-render (see suppressControlBlur's own doc).
  await el.updateComplete;
  expect(
    (el as unknown as { touched: boolean }).touched,
    "the structural blur during the mode switch must not mark the control touched"
  ).to.be.false;
});

it("returns focus externally when a replacement mode owner is disabled or inert", async () => {
  for (const unavailable of ["disabled", "inert"] as const) {
    const wrapper = await fixture(html`
      <div>
        <button id="model-select-return-${unavailable}">Before picker</button>
        <lr-model-select .catalog=${CATALOG}></lr-model-select>
      </div>
    `);
    const el = wrapper.querySelector("lr-model-select") as LyraModelSelect;
    const outside = wrapper.querySelector<HTMLElement>(
      `#model-select-return-${unavailable}`
    )!;
    outside.focus();
    trigger(el).focus();
    expect(
      (el as unknown as { focusReturnTarget?: HTMLElement })
        .focusReturnTarget === outside,
      `${unavailable} return target is captured before replacement`
    ).to.equal(true);

    el.allowCustom = true;
    if (unavailable === "disabled") el.disabled = true;
    else el.inert = true;
    await el.updateComplete;

    expect(el.ownerDocument.activeElement === outside, unavailable).to.equal(
      true
    );
  }
});

it("focuses the stable form-control owner when a disabled replacement has no external return target", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  trigger(el).focus();
  (el as unknown as { focusReturnTarget?: HTMLElement }).focusReturnTarget =
    undefined;

  el.allowCustom = true;
  el.disabled = true;
  await el.updateComplete;

  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "form-control"
  );
});

it("keeps the active row by id when an open catalog is replaced", async () => {
  const el = (await fixture(
    html`<lr-model-select .catalog=${CATALOG}></lr-model-select>`
  )) as LyraModelSelect;
  el.open = true;
  await el.updateComplete;
  trigger(el).dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(0);

  el.catalog = [CATALOG[0]!, "replacement"];
  await el.updateComplete;
  let changed = false;
  el.addEventListener("lr-change", () => (changed = true));
  trigger(el).dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    })
  );

  expect(changed).to.be.true;
  expect(el.value).to.equal(CATALOG[0]);
});

it("preserves an open free-text draft while a replacement catalog is refiltered", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      value="mistral"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "fresh";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  el.catalog = ["fresh-model", "unrelated"];
  await el.updateComplete;

  expect(input(el).value).to.equal("fresh");
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(-1);
  expect([...rows(el)].map((row) => row.textContent?.trim())).to.deep.equal([
    "fresh-model",
  ]);
  expect(el.value, "a catalog refresh must not commit the draft").to.equal(
    "mistral"
  );
});

it("rebases an open free-text query when the controlled value changes", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      value="mistral"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "obsolete draft";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  el.value = "qwen2.5-coder";
  await el.updateComplete;

  expect(input(el).value).to.equal("qwen2.5-coder");
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(-1);
});

it("does not revive a stale free-text query after an open mode round trip", async () => {
  const el = (await fixture(
    html`<lr-model-select
      allow-custom
      value="mistral"
      .catalog=${CATALOG}
    ></lr-model-select>`
  )) as LyraModelSelect;
  const inp = input(el);
  inp.focus();
  inp.value = "obsolete draft";
  inp.dispatchEvent(new Event("input"));
  await el.updateComplete;

  el.allowCustom = false;
  await el.updateComplete;
  el.allowCustom = true;
  await el.updateComplete;

  expect(input(el).value).to.equal("mistral");
  expect((el as unknown as { activeIndex: number }).activeIndex).to.equal(-1);
});

for (const [name, start, replaced] of [
  ['is disabled', [{ id: 'gpt', label: 'GPT', disabled: true }], undefined],
  ['a change request listener disables', [{ id: 'gpt', label: 'GPT' }], [{ id: 'gpt', label: 'GPT', disabled: true }]],
] as const) {
  it(`never commits a typed id that ${name}`, async () => {
    const el = await fixture<LyraModelSelect>(html`<lr-model-select allow-custom .catalog=${start}></lr-model-select>`);
    const events: string[] = [];
    el.addEventListener('lr-change', (event) => events.push(event.detail.value));
    el.addEventListener('lr-change-request', () => { if (replaced) el.catalog = [...replaced]; });
    const type = (value: string): void => {
      const field = input(el);
      field.focus();
      field.value = value;
      field.dispatchEvent(new Event('input'));
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    };
    type('gpt');
    expect([el.value, ...events]).to.deep.equal(['']);
    type('own-model');
    expect([el.value, ...events]).to.deep.equal(['own-model', 'own-model']);
    el.value = 'gpt';
    expect(el.value, 'an assignment is taken').to.equal('gpt');
  });
}

for (const [title, label, placeholder, name] of [
  ['a blank label', '   ', '', 'Model'],
  ['a blank placeholder', '', '   ', 'Model'],
  ['a blank label beside a placeholder', '   ', 'Pick one', 'Pick one'],
  ['a real label', ' Engine ', '', null],
] as const) {
  it(`names the field with ${title}`, async () => {
    const el = (await fixture(html`
      <lr-model-select allow-custom label=${label} placeholder=${placeholder} .catalog=${CATALOG}></lr-model-select>
    `)) as LyraModelSelect;
    expect(input(el).getAttribute('aria-label')).to.equal(name);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="form-control-label"]')!.hidden).to.equal(name !== null);
  });
}

it('keeps the chosen id when the label is edited and typed back before Enter', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-model-select']>(html`<lr-model-select allow-custom value="a-1"
    .catalog=${[{ id: 'a-1', label: 'Alpha (Maker)' }]}></lr-model-select>`);
  const field = el.shadowRoot!.querySelector<HTMLInputElement>('input[role="combobox"]')!;
  await focusByKeyboard(field);
  for (const text of ['Alpha', 'Alpha (Maker)']) {
    field.value = text;
    field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await el.updateComplete;
  }
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
  await el.updateComplete;
  expect(el.value).to.equal('a-1');
});

for (const { keys, renamed } of [
  { keys: ['Enter'] },
  { keys: ['Escape', 'ArrowDown', 'Enter'] },
  { keys: ['Enter'], renamed: 'Beta' },
]) {
  it(`keeps the chosen id on ${keys.join(', ')} in an untouched field${renamed ? ' after a rename' : ''}`, async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-model-select']>(html`<lr-model-select allow-custom value="a-1"
      .catalog=${[{ id: 'a-1', label: 'Alpha (Maker)' }]}></lr-model-select>`);
    const field = el.shadowRoot!.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    const changes: unknown[] = [];
    el.addEventListener('lr-change', (event) => changes.push(event.detail));
    await focusByKeyboard(field);
    await el.updateComplete;
    expect(el.open).to.equal(true);
    if (renamed) {
      el.catalog = [{ id: 'a-1', label: renamed }];
      await el.updateComplete;
      expect(field.value).to.equal(renamed);
    }
    for (const key of keys) {
      field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
    }
    expect([el.value, el.open, changes.length]).to.deep.equal(['a-1', false, 0]);
    expect(field.value).to.equal(renamed ?? 'Alpha (Maker)');
  });
}
