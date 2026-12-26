import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { sendKeys } from '@web/test-runner-commands';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { toRgba } from '../../../../test/color-contrast.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-command-palette.js';
import '../../lr-dialog.js';
import type { LyraDialog } from '../../lr-dialog.js';
import type { LyraCommandPalette } from '../../lr-command-palette.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';

expectLocaleFallback('tr', ['clear', 'commandPaletteLabel', 'commandPalettePlaceholder', 'commandPaletteResults', 'commandPaletteResultCount']);

it("repaints an enabled, non-active command row on :hover", async () => {
  const el = (await fixture(html`
    <lr-command-palette
      .commands=${[
        { commandId: "save", label: "Save" },
        { commandId: "close", label: "Close" },
        { commandId: "off", label: "Off", disabled: true },
      ]}
    ></lr-command-palette>
  `)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part="command"][data-active="false"]:not(:disabled)')!;
  const rest = getComputedStyle(row).backgroundColor;
  try {
    await hoverUntilMatched(row, 'the command row never matched :hover');
    await waitUntil(
      () => getComputedStyle(row).backgroundColor !== rest,
      'the command row did not repaint on :hover'
    );
  } finally {
    await resetMouse();
  }
});

it('inherits a 20px command action font and renders its 1em glyph at that size', async () => {
  const el = (await fixture(html`
    <lr-command-palette
      style="font-size:20px"
      .commands=${[{
        commandId: 'font-proof',
        label: 'Font proof',
        icon: html`<span style="display:inline-block;inline-size:1em;block-size:1em"></span>`,
      }]}
    ></lr-command-palette>
  `)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;

  const action = el.shadowRoot!.querySelector('[part="command"]') as HTMLButtonElement;
  const glyph = el.shadowRoot!.querySelector('[part="icon"] span') as HTMLElement;
  expect(getComputedStyle(action).fontSize).to.equal('20px');
  expect(parseFloat(getComputedStyle(glyph).inlineSize)).to.equal(20);
  expect(parseFloat(getComputedStyle(glyph).blockSize)).to.equal(20);
});

it("keeps an explicitly empty aria-label distinct from an omitted one", async () => {
  const omitted = (await fixture(
    html`<lr-command-palette></lr-command-palette>`
  )) as LyraCommandPalette;
  expect(omitted.accessibleLabel).to.equal(null);
  omitted.openPalette();
  await omitted.updateComplete;
  expect(
    omitted.shadowRoot!.querySelector('[part="dialog"]')!.getAttribute("aria-label")
  ).to.equal("Command palette");

  const explicitEmpty = (await fixture(
    html`<lr-command-palette aria-label=""></lr-command-palette>`
  )) as LyraCommandPalette;
  expect(explicitEmpty.accessibleLabel).to.equal("");
  explicitEmpty.openPalette();
  await explicitEmpty.updateComplete;
  expect(
    explicitEmpty.shadowRoot!.querySelector('[part="dialog"]')!.getAttribute("aria-label")
  ).to.equal("");
});

it("opens, filters, and selects a command", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[
        { commandId: "save", label: "Save", group: "File" },
        { commandId: "close", label: "Close" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = 'שלום!';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(getComputedStyle(input).direction).to.equal('rtl');
  input.value = "save";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await el.updateComplete;
  const selected = oneEvent(el, "lr-select");
  el.shadowRoot!.querySelector('[part="command"]')!.dispatchEvent(
    new MouseEvent("click", { bubbles: true })
  );
  expect((await selected).detail.command.commandId).to.equal("save");
  expect(el.open).to.be.false;
});

it("registers and unregisters commands through the public API", async () => {
  let selections = 0;
  const el = (await fixture(
    html`<lr-command-palette></lr-command-palette>`
  )) as LyraCommandPalette;
  const command = {
    commandId: "registered",
    label: "Registered command",
    onSelect: () => selections++,
  };
  const unregister = el.registerCommand(command);
  el.openPalette();
  await el.updateComplete;
  const selected = oneEvent(el, "lr-select");
  (
    el.shadowRoot!.querySelector('[part="command"]') as HTMLButtonElement
  ).click();
  expect((await selected).detail.command).to.equal(command);
  expect(selections).to.equal(1);

  unregister();
  await el.updateComplete;
  expect(el.commands).to.deep.equal([]);
});

it("selects the active command with Enter and ignores Enter when no enabled command exists", async () => {
  const el = (await fixture(html`<lr-command-palette
    .commands=${[
      { commandId: "disabled", label: "Disabled", disabled: true },
      { commandId: "open", label: "Open" },
    ]}
  ></lr-command-palette>`)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input")!;
  const selected = oneEvent(el, "lr-select");
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    })
  );
  expect((await selected).detail.command.commandId).to.equal("open");

  el.commands = [{ commandId: "disabled", label: "Disabled", disabled: true }];
  el.openPalette();
  await el.updateComplete;
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(el.open).to.be.true;
});

it("does not navigate or activate while an IME composition key is committing", async () => {
  const el = (await fixture(html`<lr-command-palette
    .commands=${[
      { commandId: "first", label: "First" },
      { commandId: "second", label: "Second" },
    ]}
  ></lr-command-palette>`)) as LyraCommandPalette;
  let selections = 0;
  el.addEventListener("lr-select", () => selections += 1);
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input")!;
  for (const key of ["ArrowDown", "Enter"]) {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    Object.defineProperty(event, "isComposing", { value: true });
    input.dispatchEvent(event);
    expect(event.defaultPrevented, `${key} remains owned by the IME`).to.be.false;
  }
  const legacy = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  Object.defineProperty(legacy, "keyCode", { value: 229 });
  input.dispatchEvent(legacy);
  await el.updateComplete;
  expect(selections).to.equal(0);
  expect(el.open).to.be.true;
  expect(input.getAttribute("aria-activedescendant")).to.equal(
    el.shadowRoot!.querySelector('[part="command"]')!.id
  );
});

it("contains the native search input event at the component boundary", async () => {
  const el = (await fixture(html`<lr-command-palette
    .commands=${[{ commandId: "save", label: "Save" }]}
  ></lr-command-palette>`)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  let leaked = 0;
  el.addEventListener("input", () => leaked += 1);
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "save";
  input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(leaked).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part="command"]')).to.have.length(1);
});

it("renders a localized, keyboard-reachable clear button once the search field has a value, and hides it again once empty", async () => {
  const el = (await fixture(html`<lr-command-palette
    .commands=${[{ commandId: "save", label: "Save" }]}
  ></lr-command-palette>`)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="clear-button"]') === null).to.be.true;

  const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  input.value = "save";
  input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
  await el.updateComplete;

  const clearButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]');
  expect(clearButton).to.not.equal(null);
  expect(clearButton!.tagName).to.equal("BUTTON");
  expect(clearButton!.getAttribute("type")).to.equal("button");
  expect(clearButton!.getAttribute("aria-label")).to.equal("Clear");
  expect(clearButton!.tabIndex).to.equal(0);

  clearButton!.click();
  await el.updateComplete;

  expect(input.value).to.equal("");
  expect(el.shadowRoot!.activeElement === input).to.be.true;
  expect(el.shadowRoot!.querySelector('[part="clear-button"]') === null).to.be.true;
});

it("Enter on the focused clear button clears the query instead of running the active command", async () => {
  const el = (await fixture(html`<lr-command-palette
    .commands=${[{ commandId: "save", label: "Save" }]}
  ></lr-command-palette>`)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  await waitUntil(() => el.shadowRoot!.activeElement === input, "the search field takes focus on open");
  await sendKeys({ type: "save" });
  await el.updateComplete;
  let selected = 0;
  el.addEventListener("lr-select", () => { selected += 1; });
  await sendKeys({ press: "Tab" });
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal("clear-button");
  await sendKeys({ press: "Enter" });
  await el.updateComplete;
  expect(selected).to.equal(0);
  expect(el.open).to.be.true;
  expect(input.value).to.equal("");
  expect(el.shadowRoot!.activeElement === input).to.be.true;
});

it("anchors the clear-button glyph to the inherited font size instead of the UA button default", async () => {
  const el = (await fixture(html`<lr-command-palette
    .commands=${[{ commandId: "save", label: "Save" }]}
  ></lr-command-palette>`)) as LyraCommandPalette;
  el.style.fontSize = "40px";
  el.openPalette();
  await el.updateComplete;

  const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  input.value = "save";
  input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
  await el.updateComplete;

  const clearButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]');
  expect(getComputedStyle(clearButton!).fontSize).to.equal("40px");
});

it("is accessible while open", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[{ commandId: "save", label: "Save" }]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it("wires aria-activedescendant to a stable id on the active command row", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[
        { commandId: "save", label: "Save" },
        { commandId: "close", label: "Close" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input")!;
  const rows = el.shadowRoot!.querySelectorAll('[part="command"]');
  expect(rows[0]!.id).to.not.equal("");
  expect(input.getAttribute("aria-activedescendant")).to.equal(rows[0]!.id);
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(input.getAttribute("aria-activedescendant")).to.equal(rows[1]!.id);
});

it("keeps aria-activedescendant-owned command options out of the sequential tab order", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[
        { commandId: "save", label: "Save" },
        { commandId: "close", label: "Close" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;

  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="command"]'),
  ];
  input.focus();

  expect(rows.map((row) => row.tabIndex)).to.deep.equal([-1, -1]);
  expect((el.shadowRoot!.activeElement as HTMLElement | null)?.localName).to.equal(
    "input"
  );
  expect(input.getAttribute("aria-activedescendant")).to.equal(rows[0]!.id);
});

it("skips disabled commands during arrow navigation and marks them aria-disabled", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[
        { commandId: "a", label: "Alpha" },
        { commandId: "b", label: "Bravo", disabled: true },
        { commandId: "c", label: "Charlie" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input")!;
  const rows = el.shadowRoot!.querySelectorAll('[part="command"]');
  expect(rows[0]!.getAttribute("aria-disabled")).to.equal("false");
  expect(rows[1]!.getAttribute("aria-disabled")).to.equal("true");
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(input.getAttribute("aria-activedescendant")).to.equal(rows[2]!.id);
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(input.getAttribute("aria-activedescendant")).to.equal(rows[0]!.id);
});

it("never rests the active option on a disabled command when one leads the list", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[
        { commandId: "a", label: "Alpha", disabled: true },
        { commandId: "b", label: "Bravo" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input")!;
  const rows = el.shadowRoot!.querySelectorAll('[part="command"]');
  expect(input.getAttribute("aria-activedescendant")).to.equal(rows[1]!.id);
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(input.getAttribute("aria-activedescendant")).to.equal(rows[1]!.id);
});

it("owns grouped options through labeled ARIA groups", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[
        { commandId: "save", label: "Save", group: "File" },
        { commandId: "close", label: "Close", group: "File" },
        { commandId: "copy", label: "Copy", group: "Edit" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const groups = [
    ...el.shadowRoot!.querySelectorAll('[part="command-group"][role="group"]'),
  ];
  expect(groups).to.have.length(2);
  for (const group of groups) {
    const heading = el.shadowRoot!.getElementById(
      group.getAttribute("aria-labelledby")!
    );
    expect(heading?.getAttribute("part")).to.equal("group");
    expect(group.querySelectorAll('[role="option"]').length).to.be.greaterThan(
      0
    );
  }
  await expect(el).to.be.accessible();
});

it("renders a visible focus indicator on the auto-focused search input", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[{ commandId: "save", label: "Save" }]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.focus();
  expect(getComputedStyle(input).outlineStyle).to.not.equal("none");
  expect(parseFloat(getComputedStyle(input).outlineWidth)).to.be.greaterThan(0);
});

it("contains long labels and shortcuts inside a 320px dialog", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      style="--lr-command-palette-max-inline-size: 320px"
      .commands=${[
        {
          commandId: "long",
          label: "AnExtremelyLongUnbrokenLocalizedCommandLabelThatMustShrink",
          description:
            "AnEquallyLongUnbrokenDescriptionThatMustRemainContained",
          shortcut: "Control+Option+Shift+AnExtremelyLongUnbrokenShortcut",
        },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
  expect(list.scrollWidth).to.be.at.most(list.clientWidth + 1);
});

it("keeps a short shortcut whole beside an overflowing label and description", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      style="--lr-command-palette-max-inline-size: 320px"
      .commands=${[
        {
          commandId: "open",
          label: "Open file",
          description: "Search every file in the current workspace by name or path. ".repeat(3),
          shortcut: "\u2318P",
        },
        { commandId: "print", label: "Print", shortcut: "\u2318P" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const shortcuts = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="shortcut"]');
  const shortcut = shortcuts.item(0);
  const description = el.shadowRoot!.querySelector('[part="description"]') as HTMLElement;
  expect(description.scrollWidth, "description overflows").to.be.greaterThan(description.clientWidth);
  expect(shortcut.scrollWidth).to.be.at.most(shortcut.clientWidth);
  // Integer scroll metrics can hide a fractional loss that clips a glyph with another font.
  expect(shortcut.getBoundingClientRect().width).to.equal(shortcuts.item(1).getBoundingClientRect().width);
});

it("keeps the shortcut inside a narrow command row when an icon also takes space", async () => {
  const el = await fixture<LyraCommandPalette>(html`
    <lr-command-palette
      style="--lr-command-palette-max-inline-size: 70px"
      .commands=${[{
        commandId: "print",
        label: "Print",
        icon: html`<svg width="20" height="20"></svg>`,
        shortcut: "Control+P",
      }]}
    ></lr-command-palette>
  `);
  el.openPalette();
  await el.updateComplete;
  const row = el.shadowRoot!.querySelector('[part="command"]')!.getBoundingClientRect();
  const shortcut = el.shadowRoot!.querySelector('[part="shortcut"]')!.getBoundingClientRect();
  expect(shortcut.width).to.be.greaterThan(0);
  expect(shortcut.right).to.be.at.most(row.right);
});

it("paints the active row distinctly while pressed and with an outline under forced colors", async () => {
  const el = (await fixture(html`
    <lr-command-palette
      .commands=${[
        { commandId: "save", label: "Save" },
        { commandId: "close", label: "Close" },
        { commandId: "off", label: "Off", disabled: true },
      ]}
    ></lr-command-palette>
  `)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const active = el.shadowRoot!.querySelector<HTMLElement>('[part="command"][data-active="true"]')!;
  const resting = getComputedStyle(active).backgroundColor;
  expect(getComputedStyle(active).outlineStyle).to.equal('none');
  try {
    await setForcedColors('active');
    await waitUntil(
      () => getComputedStyle(active).outlineStyle === 'solid',
      'the active row has no forced-colors outline'
    );
  } finally {
    await setForcedColors('none');
  }
  // Last: releasing the press selects the row and closes the palette.
  try {
    await hoverUntilMatched(active, 'the active command row never matched :hover');
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => getComputedStyle(active).backgroundColor !== resting,
      'the pressed active row did not take the held fill'
    );
  } finally {
    await resetMouse();
  }
});

it("renders the search-input's ::placeholder in the shared quiet-text token's color, opacity undone", async () => {
  // Reads the actual rendered pseudo-element, so a rule that stops matching the real DOM fails.
  const el = (await fixture(
    html`<lr-command-palette
      data-lr-surface="solid"
      data-lr-theme-scope
      style="--lr-theme-color-text-quiet: rgb(12, 34, 56)"
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  expect(toRgba(getComputedStyle(input, "::placeholder").color)).to.deep.equal([12, 34, 56, 255]);
  expect(getComputedStyle(input, "::placeholder").opacity).to.equal("1");
});

it("resets supported native search decorations, replacing them with the component's own clear button", async () => {
  const el = (await fixture(
    html`<lr-command-palette .commands=${[{ commandId: "search", label: "Search" }]}></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const search = el.shadowRoot!.querySelector('[part="search"]') as HTMLElement;
  const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLInputElement;
  if (!CSS.supports('selector(input::-webkit-search-cancel-button)')) {
    // Firefox exposes no WebKit search pseudo-controls, so there is nothing to positive-control
    // against here; the empty-query state still renders no clear button at all.
    expect(search.querySelectorAll("button").length).to.equal(0);
    return;
  }

  // Chromium/WebKit do not consistently surface pseudo-element `appearance` through
  // getComputedStyle(). Instead, prove the real native affordance is actionable when deliberately
  // restored, then prove the component's rendered styling removes that exact hit target.
  const nativeDecoration = document.createElement('style');
  nativeDecoration.textContent = `
    [part='input']::-webkit-search-cancel-button {
      appearance: auto !important;
      -webkit-appearance: searchfield-cancel-button !important;
      display: block !important;
      opacity: 1 !important;
      pointer-events: auto !important;
    }
  `;
  el.shadowRoot!.append(nativeDecoration);
  input.focus();
  try {
    let cancelPosition: [number, number] | undefined;
    for (let offset = 2; offset <= 48; offset += 2) {
      input.value = 'clear me';
      input.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );
      // Captured fresh each iteration (not once, up front): the sibling `[part='clear-button']`
      // this component now renders once the field is non-empty shrinks the input's own box, so a
      // rect taken before that button ever mounted would place candidates past the input's real
      // right edge -- inside the *new* button's box instead of the native glyph's zone the input
      // itself paints. Re-measuring keeps every candidate inside the input, which is the surface
      // under test here.
      const rect = input.getBoundingClientRect();
      const candidate: [number, number] = [
        Math.round(rect.right - offset),
        Math.round(rect.top + rect.height / 2),
      ];
      await sendMouse({ type: 'click', position: candidate });
      // `sendMouse` resolves when the synthesized command completes, not when the browser has
      // processed the resulting native click. A probe cannot poll for the clear -- "this offset
      // missed the control" is a legitimate outcome -- so settle two frames to make a miss a real
      // miss. Otherwise a late arrival is credited to the NEXT offset, and the negative control
      // below then clicks a position that never sat over the native control at all.
      await settlePointer();
      if (input.value === '') {
        cancelPosition = candidate;
        break;
      }
    }
    expect(
      cancelPosition !== undefined,
      'positive control exposes the native clear action'
    ).to.equal(true);

    input.value = 'keep me';
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    nativeDecoration.remove();
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    await sendMouse({ type: 'click', position: cancelPosition! });
    // Nothing may change here, so there is nothing to poll for: read synchronously and "the press
    // has not been processed yet" is indistinguishable from "the press was correctly inert", and
    // the assertion passes vacuously. Two frames make it a real read.
    await settlePointer();
    expect(
      input.value,
      'component styling removes the native clear action'
    ).to.equal('keep me');
  } finally {
    nativeDecoration.remove();
    await resetMouse();
  }
});

it("shrinks a long, unbreakable command description instead of overflowing the dialog", async () => {
  // Deliberately has no space/hyphen/slash break opportunities anywhere -- with the UA default
  // `min-width: auto` a flex:1 child still refuses to shrink below its own (here: full-string)
  // min-content width, forcing this row -- and the whole list -- wider than the dialog.
  const longDescription = "x".repeat(120);
  const el = (await fixture(html`<lr-command-palette
    style="--lr-command-palette-max-inline-size: 320px;"
    .commands=${[
      { commandId: "open", label: "Open File", description: longDescription },
    ]}
  ></lr-command-palette>`)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
  expect(list.scrollWidth).to.be.at.most(list.clientWidth + 1);
});

it("renders a leading icon on a command that has one, and omits the part for commands that do not", async () => {
  const icon = html`<svg class="save-icon"></svg>`;
  const el = (await fixture(html`<lr-command-palette
    .commands=${[
      { commandId: "save", label: "Save", icon },
      { commandId: "close", label: "Close" },
    ]}
  ></lr-command-palette>`)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const rows = el.shadowRoot!.querySelectorAll('[part="command"]');
  expect(rows[0]!.querySelector('[part="icon"] svg.save-icon')).to.not.equal(
    null
  );
  expect((rows[1]!.querySelector('[part="icon"]')) === (null)).to.equal(true);
});

it("renders localized strings from a .strings override for the dialog label, placeholder, results label, and empty message", async () => {
  const el = (await fixture(html`<lr-command-palette
    .commands=${[{ commandId: "save", label: "Save" }]}
    .strings=${{
      commandPaletteLabel: "Palette de commandes",
      commandPalettePlaceholder: "Rechercher des commandes…",
      commandPaletteResults: "Commandes",
      commandPaletteEmpty: "Aucune commande correspondante.",
    }}
  ></lr-command-palette>`)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const dialog = el.shadowRoot!.querySelector('[part="dialog"]') as HTMLElement;
  expect(dialog.getAttribute("aria-label")).to.equal("Palette de commandes");
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  expect(input.placeholder).to.equal("Rechercher des commandes…");
  const list = el.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
  expect(list.getAttribute("aria-label")).to.equal("Commandes");
  input.value = "no such command";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await el.updateComplete;
  const empty = el.shadowRoot!.querySelector('[part="empty"]') as HTMLElement;
  expect(empty.textContent?.trim()).to.equal("Aucune commande correspondante.");
});

it("bridges the search input's native focus/blur out through the shadow boundary as host focus/blur events", async () => {
  // Native focus/blur neither bubble nor cross the shadow boundary, so a host listener on
  // <lr-command-palette> itself never hears them without an explicit bridge -- mirrors
  // <lr-tool-param-form>'s identical native-input focus/blur bridge.
  const el = (await fixture(
    html`<lr-command-palette></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;

  const focusPromise = oneEvent(el, "focus");
  input.dispatchEvent(new Event("focus"));
  const focusEvent = await focusPromise;
  expect(focusEvent.bubbles).to.be.true;
  expect(focusEvent.composed).to.be.true;

  const blurPromise = oneEvent(el, "blur");
  input.dispatchEvent(new Event("blur"));
  const blurEvent = await blurPromise;
  expect(blurEvent.bubbles).to.be.true;
  expect(blurEvent.composed).to.be.true;
});

it("declares a non-zero transition on the command row background so hover/active paint eases like lr-button", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[{ commandId: "save", label: "Save" }]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const row = el.shadowRoot!.querySelector('[part="command"]') as HTMLElement;
  const computed = getComputedStyle(row);
  expect(computed.transitionDuration).to.not.equal("0s");
  expect(computed.transitionProperty).to.include("background-color");
});

it("leaves the resting (non-highlighted) command row background transparent (unset-regression)", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[
        { commandId: "save", label: "Save" },
        { commandId: "close", label: "Close" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const rows = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="command"]');
  // The first row is the keyboard-highlighted default; the second is the one with no data-active
  // styling to interfere with the resting-background assertion.
  const row = [...rows].find((r) => r.getAttribute("data-active") !== "true")!;
  expect(row, "expected a non-highlighted row").to.exist;
  expect(getComputedStyle(row).backgroundColor).to.equal("rgba(0, 0, 0, 0)");
});

it('paints above an open lr-dialog', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><lr-dialog label="Settings" open>Body</lr-dialog><lr-command-palette></lr-command-palette></div>`);
  const dialog = wrapper.querySelector('lr-dialog') as LyraDialog;
  await waitUntil(() => dialog.matches(':popover-open'), 'the dialog never reached the top layer');
  const el = wrapper.querySelector('lr-command-palette') as LyraCommandPalette;
  el.commands = [{ commandId: 'one', label: 'One' }];
  el.openPalette();
  await el.updateComplete;
  // Hit testing skips the inert dialog, so painting order is asserted through top-layer membership.
  expect(el.shadowRoot!.querySelector('[part="backdrop"]')!.matches(':popover-open')).to.equal(true);
  el.close();
});

it('stays open when a press inside the panel is released over the scrim', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);
  el.commands = [{ commandId: 'one', label: 'One' }];
  el.openPalette();
  await el.updateComplete;
  const box = el.shadowRoot!.querySelector<HTMLElement>('[part="input"]')!.getBoundingClientRect();
  try {
    await sendMouse({ type: 'move', position: [Math.round(box.left + 8), Math.round(box.top + box.height / 2)] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [4, 4] });
    await sendMouse({ type: 'up' });
    await el.updateComplete;
    expect(el.open).to.equal(true);
  } finally {
    await resetMouse();
    el.close();
  }
});

it('reveals the active command by scrolling only its list, never through scrollIntoView', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);
  el.commands = Array.from({ length: 30 }, (_, index) => ({ commandId: `c${index}`, label: `Command ${index}` }));
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  const original = Element.prototype.scrollIntoView;
  let calls = 0;
  Element.prototype.scrollIntoView = function (this: Element, ...args: Parameters<Element['scrollIntoView']>) {
    calls += 1;
    original.apply(this, args);
  };
  try {
    for (let index = 0; index < 15; index += 1) {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
    }
    expect(calls).to.equal(0);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="list"]')!.scrollTop).to.be.greaterThan(0);
  } finally {
    Element.prototype.scrollIntoView = original;
    el.close();
  }
});

it('announces when a query matches no command', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);
  el.commands = [{ commandId: 'one', label: 'One' }];
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  input.value = 'zzz';
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  await waitUntil(
    () => document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent?.includes('No matching commands.') === true,
    'the empty result was never announced',
  );
  el.close();
});

it('announces localized positive result counts once per changed result, including formatted counts', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette lang="en-US"></lr-command-palette>`);
  el.strings = { commandPaletteResultCount: { one: '{count} action', other: '{count} actions' } };
  el.commands = [
    { commandId: 'a', label: 'Item A' },
    { commandId: 'b', label: 'Item B' },
  ];
  const priorAnnouncements = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.childElementCount ?? 0;
  el.openPalette();
  await el.updateComplete;
  expect(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.childElementCount ?? 0).to.equal(priorAnnouncements);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  input.value = 'item';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  expect(sink.lastElementChild?.textContent).to.equal('2 actions');
  const firstCount = sink.children.length;
  input.value = 'ite';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(sink.children.length).to.equal(firstCount);
  el.commands = Array.from({ length: 1001 }, (_, index) => ({ commandId: `item-${index}`, label: `Item ${index}` }));
  await el.updateComplete;
  expect(sink.lastElementChild?.textContent).to.equal('1,001 actions');
  el.close();
});

it('paints its dialog with the shared overlay-surface family', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette data-lr-surface="solid" style="--lr-overlay-surface: rgb(1, 2, 3)"></lr-command-palette>`);
  el.openPalette();
  await el.updateComplete;
  expect(toRgba(getComputedStyle(el.shadowRoot!.querySelector('[part="dialog"]')!).backgroundColor)).to.deep.equal([1, 2, 3, 255]);
  el.close();
});

it('moves the active command with Home, End, PageDown and PageUp', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);
  el.commands = Array.from({ length: 30 }, (_, index) => ({ commandId: `c${index}`, label: `Command ${index}` }));
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  const press = async (key: string): Promise<string | null> => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    return el.shadowRoot!.querySelector('[part="command"][data-active="true"]')?.textContent?.trim() ?? null;
  };
  expect(await press('End')).to.include('Command 29');
  expect(await press('Home')).to.include('Command 0');
  expect(await press('PageDown')).to.not.include('Command 0');
  expect(await press('PageUp')).to.include('Command 0');
  el.close();
});

it('clears and reports the query only once when two activations reach the same button', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open></lr-command-palette>`);
  el.query = 'reports';
  await el.updateComplete;
  const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
  const queries: string[] = [];
  el.addEventListener('lr-query-change', ({ detail }) => queries.push(detail.query));
  clear.click();
  clear.click();
  await el.updateComplete;
  expect(el.query).to.equal('');
  expect(queries).to.deep.equal(['']);
  expect(el.shadowRoot!.querySelector('[part="clear-button"]') === null).to.equal(true);
});

it('re-syncs the native search input value via live binding when query is unchanged', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open></lr-command-palette>`);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  input.value = 'stale';
  el.query = '';
  el.requestUpdate();
  await el.updateComplete;
  expect(input.value).to.equal('');
});

it('paints a forced-colors hover outline on inactive commands and clear button', async () => {
  const { setForcedColors } = await import('../../../../test/wtr-media.js');
  const { hoverUntilMatched, resetMouse } = await import('../../../../test/wtr-mouse.js');
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open></lr-command-palette>`);
  el.commands = [
    { commandId: 'first', label: 'First' },
    { commandId: 'second', label: 'Second' },
  ];
  el.query = 'f';
  el.query = '';
  await el.updateComplete;
  const second = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="command"]')[1]!;
  await setForcedColors('active');
  try {
    await hoverUntilMatched(second, 'command palette item hover');
    expect(getComputedStyle(second).outlineStyle).to.equal('solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

describe('manual-filter async result activation', () => {
  const activeOptionId = (el: LyraCommandPalette): string =>
    el.shadowRoot!.querySelector<HTMLElement>('[part="command"][aria-selected="true"] [part="label"]')?.textContent?.trim() ?? '';

  it('activates the new first enabled row when async manual-filter results arrive after a query change', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open manual-filter></lr-command-palette>`);
    el.commands = [
      { commandId: 'notes', label: 'Alpha notes' },
      { commandId: 'beta', label: 'Beta' },
    ];
    el.query = 'al';
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Alpha notes');

    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    let pending!: Promise<void>;
    el.addEventListener('lr-query-change', ({ detail }) => {
      pending = Promise.resolve().then(() => {
        if (detail.query === 'alp') {
          el.commands = [
            { commandId: 'alpha', label: 'Alpha' },
            { commandId: 'notes', label: 'Alpha notes' },
          ];
        } else if (detail.query === '') {
          el.commands = [
            { commandId: 'recent', label: 'Recent' },
            { commandId: 'alpha', label: 'Alpha' },
          ];
        }
      });
    });

    input.value = 'alp';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    await pending;
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Alpha');

    // Clearing the query and delivering async default rows also activates the new top match.
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!.click();
    await el.updateComplete;
    await pending;
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Recent');

    // Macrotask replacement after another query change selects the new top match on Enter.
    const top = { commandId: 'top', label: 'Top match' };
    const timer = new Promise<void>((resolve) => {
      setTimeout(() => {
        el.commands = [top, { commandId: 'recent', label: 'Recent' }];
        resolve();
      }, 10);
    });
    input.value = 'top';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    await timer;
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Top match');

    let pickedId = '';
    el.addEventListener('lr-select', (event) => { pickedId = event.detail.command.commandId; });
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    expect(pickedId).to.equal('top');
  });

  it('keeps commandId preservation when the user moved the highlight before async results arrive', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open manual-filter></lr-command-palette>`);
    el.commands = [
      { commandId: 'notes', label: 'Alpha notes' },
      { commandId: 'beta', label: 'Beta' },
      { commandId: 'gamma', label: 'Gamma' },
    ];
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;

    input.value = 'alp';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    // User explicitly navigates to 'beta' before the async response arrives.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Beta');

    el.commands = [
      { commandId: 'alpha', label: 'Alpha' },
      { commandId: 'notes', label: 'Alpha notes' },
      { commandId: 'beta', label: 'Beta' },
    ];
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Beta');

    // PageDown also cancels pending query reset.
    input.value = 'gamma';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Beta');

    el.commands = [
      { commandId: 'gamma', label: 'Gamma' },
      { commandId: 'beta', label: 'Beta' },
    ];
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Beta');

    let pickedId = '';
    el.addEventListener('lr-select', (event) => { pickedId = event.detail.command.commandId; });
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    expect(pickedId).to.equal('beta');
  });

  it('skips disabled leading rows and clears active state on empty async manual-filter results', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open manual-filter></lr-command-palette>`);
    el.commands = [{ commandId: 'notes', label: 'Alpha notes' }];
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;

    input.value = 'alp';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    el.commands = [
      { commandId: 'disabled-first', label: 'Unavailable', disabled: true },
      { commandId: 'alpha', label: 'Alpha' },
      { commandId: 'notes', label: 'Alpha notes' },
    ];
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Alpha');

    input.value = 'zzz';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    el.commands = [];
    await el.updateComplete;
    expect(input.hasAttribute('aria-activedescendant')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
  });

  it('keeps synchronous lr-query-change updates working and clears pending state on sync replace, close, or mode switch', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open manual-filter></lr-command-palette>`);
    el.commands = [{ commandId: 'notes', label: 'Alpha notes' }];
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;

    const onQuery = ({ detail }: CustomEvent<Readonly<{ query: string }>>) => {
      if (detail.query === 'sync') {
        el.commands = [
          { commandId: 'alpha', label: 'Alpha' },
          { commandId: 'notes', label: 'Alpha notes' },
        ];
      }
    };
    el.addEventListener('lr-query-change', onQuery);

    input.value = 'sync';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Alpha');

    // A later unrelated refresh after a synchronous replacement keeps commandId preservation.
    el.commands = [
      { commandId: 'promoted', label: 'Promoted' },
      { commandId: 'alpha', label: 'Alpha' },
    ];
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Alpha');

    // A sync update that follows an unanswered async query also clears pending state.
    input.value = 'unanswered';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    input.value = 'sync';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Alpha');

    // Closing and reopening drops any pending async query state.
    input.value = 'closing';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    el.close();
    await el.updateComplete;
    el.openPalette();
    await el.updateComplete;
    el.commands = [
      { commandId: 'new-top', label: 'New top' },
      { commandId: 'alpha', label: 'Alpha' },
    ];
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Alpha');

    // Switching manualFilter off clears pending state.
    input.value = 'alpha';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    el.manualFilter = false;
    await el.updateComplete;
    el.manualFilter = true;
    await el.updateComplete;
    el.commands = [
      { commandId: 'other', label: 'Other' },
      { commandId: 'alpha', label: 'Alpha' },
    ];
    await el.updateComplete;
    expect(activeOptionId(el)).to.equal('Alpha');
    el.close();
  });
});
