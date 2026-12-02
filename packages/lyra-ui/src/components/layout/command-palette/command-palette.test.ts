import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { sendKeys } from '@web/test-runner-commands';
import {
  fixture,
  expect,
  html,
  oneEvent,
  waitUntil,
} from "@open-wc/testing";
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from "../../../../test/wtr-mouse.js";
import "../../lr-command-palette.js";
import "../../lr-dialog.js";
import type { LyraDialog } from "../../lr-dialog.js";
import { expectFocusReturnsToReshownOpener } from "../../../../test/hidden-opener.js";
import type { LyraCommandPalette } from "../../lr-command-palette.js";
import { setForcedColors } from "../../../../test/wtr-media.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";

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

it('rejects accessor-backed commands without invoking them while retaining source identity for selection', async () => {
  let labelReads = 0;
  const accessorBacked: Record<string, unknown> = {
    commandId: 'accessor-backed',
    onSelect: () => undefined,
  };
  Object.defineProperty(accessorBacked, 'label', {
    enumerable: true,
    get(): never {
      labelReads += 1;
      throw new Error('do not invoke command accessors');
    },
  });
  const command = { commandId: 'safe', label: 'Safe command', onSelect: () => undefined };
  const el = (await fixture(html`<lr-command-palette></lr-command-palette>`)) as LyraCommandPalette;
  el.commands = [
    accessorBacked as unknown as import('../../lr-command-palette.js').LyraCommand,
    command,
  ];
  el.openPalette();
  await el.updateComplete;

  expect(labelReads).to.equal(0);
  const selected = oneEvent(el, 'lr-select');
  (el.shadowRoot!.querySelector('[part="command"]') as HTMLButtonElement).click();
  expect((await selected as CustomEvent).detail.command).to.equal(command);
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

it("preserves the active command by commandId across replacement/reorder and repairs it after removal", async () => {
  const alpha = { commandId: "a", label: "Alpha" };
  const bravo = { commandId: "b", label: "Bravo" };
  const charlie = { commandId: "c", label: "Charlie" };
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[alpha, bravo, charlie]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input")!;
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="command"][data-active="true"]')!
      .textContent
  ).to.contain("Bravo");

  el.commands = [
    { commandId: "c", label: "Charlie replacement" },
    { commandId: "a", label: "Alpha replacement" },
    { commandId: "b", label: "Bravo replacement" },
  ];
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="command"][data-active="true"]')!
      .textContent
  ).to.contain("Bravo");
  expect((el.shadowRoot!.getElementById(input.getAttribute("aria-activedescendant")!)) != null, "the reconciled active descendant remains rendered").to.equal(true);

  el.commands = [charlie, alpha];
  await el.updateComplete;
  expect((el.shadowRoot!.getElementById(input.getAttribute("aria-activedescendant")!)) != null).to.equal(true);
});

it("requires unique nonempty commandId values and deterministically keeps the first command", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[
        { commandId: "", label: "Empty" },
        { commandId: "same", label: "First" },
        { commandId: "same", label: "Duplicate" },
        { commandId: "other", label: "Other" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;

  el.openPalette();
  await el.updateComplete;
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part=command]')];
  expect(rows.map((row) => row.textContent?.trim())).to.deep.equal(["First", "Other"]);

  const selected = oneEvent(el, "lr-select");
  rows[0]!.click();
  expect((await selected).detail.command.commandId).to.equal("same");
});

it('drops commands with empty or whitespace-only labels while retaining an accessible valid row', async () => {
  const el = (await fixture(html`
    <lr-command-palette
      .commands=${[
        { commandId: 'empty', label: '' },
        { commandId: 'blank', label: '   ' },
        { commandId: 'valid', label: 'Valid command' },
      ]}
    ></lr-command-palette>
  `)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;

  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="command"]')];
  expect(rows.length).to.equal(1);
  expect(rows[0]!.textContent?.trim()).to.equal('Valid command');
  await expect(el).to.be.accessible();
});

it('omits a command whose identity accessor throws while retaining valid neighbors', async () => {
  const hostile = { label: 'Hostile' } as { label: string; commandId: string };
  Object.defineProperty(hostile, 'commandId', {
    enumerable: true,
    get: () => {
      throw new Error('hostile command identity');
    },
  });
  const el = (await fixture(
    html`<lr-command-palette></lr-command-palette>`
  )) as LyraCommandPalette;

  el.commands = [
    { commandId: 'before', label: 'Before' },
    hostile,
    { commandId: 'after', label: 'After' },
  ];
  el.openPalette();
  await el.updateComplete;

  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="command"]')];
  expect(rows.map((row) => row.textContent?.trim())).to.deep.equal(['Before', 'After']);
});

it('ignores malformed keyword collections without dropping valid commands or search', async () => {
  const el = (await fixture(
    html`<lr-command-palette></lr-command-palette>`
  )) as LyraCommandPalette;
  el.commands = [
    { commandId: 'number', label: 'Numeric keywords', keywords: 42 },
    { commandId: 'object', label: 'Object keywords', keywords: {} },
    { commandId: 'valid', label: 'Valid keywords', keywords: ['find-me'] },
  ] as unknown as typeof el.commands;

  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  input.value = 'find-me';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;

  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="command"]')];
  expect(rows.map((row) => row.textContent?.trim())).to.deep.equal(['Valid keywords']);
});

it('matches commands regardless of accents and Unicode normalization form', async () => {
  const el = (await fixture(
    html`<lr-command-palette></lr-command-palette>`
  )) as LyraCommandPalette;
  el.commands = [
    { commandId: 'cafe', label: 'Caf\u00e9 menu' },
    { commandId: 'uber', label: 'Plain', keywords: ['\u00dcber'] },
    { commandId: 'nfd', label: 'Re\u0301sume\u0301 export' },
    { commandId: 'other', label: 'Other' },
  ];
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  const search = async (query: string) => {
    input.value = query;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="command"]')]
      .map((row) => row.getAttribute('data-command-id') ?? row.textContent?.trim());
  };
  expect((await search('cafe')).length, 'cafe').to.equal(1);
  expect((await search('uber')).length, 'uber').to.equal(1);
  expect((await search('r\u00e9sum\u00e9')).length, 'NFC query against NFD label').to.equal(1);
  expect((await search('CAF\u00c9')).length, 'accented upper-case query').to.equal(1);
});

it("case-folds command search with the effective locale", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      lang="tr"
      .commands=${[
        { commandId: "istanbul", label: "İstanbul" },
        { commandId: "izmir", label: "İzmir" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "istanbul";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await el.updateComplete;
  const rows = el.shadowRoot!.querySelectorAll('[part="command"]');
  expect(rows).to.have.length(1);
  expect(rows[0]!.textContent).to.contain("İstanbul");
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

it("virtualizes a 5,000-command catalog while keeping the active descendant mounted", async () => {
  const commands = Array.from({ length: 5000 }, (_, index) => ({
    commandId: `command-${index}`,
    label: `Command ${index}`,
    group: `Group ${Math.floor(index / 100)}`,
  }));
  const el = (await fixture(
    html`<lr-command-palette .commands=${commands}></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const rendered = el.shadowRoot!.querySelectorAll('[part="command"]');
  const input = el.shadowRoot!.querySelector("input")!;
  expect(rendered.length).to.be.lessThan(100);
  expect((el.shadowRoot!.getElementById(input.getAttribute("aria-activedescendant")!)) != null).to.equal(true);
});

it('projects only visible groups in source order while retaining an off-window active option', async () => {
  const commands = Array.from({ length: 45 }, (_, index) => ({
    commandId: `command-${index}`,
    label: `Command ${index}`,
    group: index < 10 ? 'First' : index < 30 ? 'Middle' : 'Last',
  }));
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${commands}></lr-command-palette>`);
  el.openPalette();
  await el.updateComplete;
  type Row = { index: number; top: number; groupIndex: number };
  type Group = { index: number; rows: Row[] };
  const internals = el as unknown as {
    readonly resultModel: { rows: Row[]; groups: Group[] };
    visibleGroups(model: { rows: Row[]; groups: Group[] }): Group[];
    listScrollTop: number;
    listViewportHeight: number;
    rowPitch: number;
    activeIndex: number;
  };
  const model = internals.resultModel;
  internals.listViewportHeight = internals.rowPitch * 2;
  for (const [scrollTop, activeIndex] of [
    [0, 0],
    [internals.rowPitch * 20, 0],
    [internals.rowPitch * 20, 44],
    [model.rows[44]!.top, -1],
  ] as const) {
    internals.listScrollTop = scrollTop;
    internals.activeIndex = activeIndex;
    const minimum = Math.max(0, scrollTop - internals.rowPitch * 6);
    const maximum = scrollTop + internals.listViewportHeight + internals.rowPitch * 6;
    const expectedIndexes = new Set(model.rows
      .filter((row) => row.top + internals.rowPitch >= minimum && row.top <= maximum)
      .map((row) => row.index));
    if (activeIndex >= 0) expectedIndexes.add(activeIndex);
    const expected = model.groups
      .map((group) => ({ index: group.index, rows: group.rows.filter((row) => expectedIndexes.has(row.index)).map((row) => row.index) }))
      .filter((group) => group.rows.length > 0);
    const actual = internals.visibleGroups(model)
      .map((group) => ({ index: group.index, rows: group.rows.map((row) => row.index) }));
    expect(actual).to.deep.equal(expected);
  }

  el.commands = [];
  await el.updateComplete;
  expect(internals.visibleGroups(internals.resultModel)).to.deep.equal([]);

  el.commands = [{ commandId: 'only', label: 'Only', group: 'Single' }];
  await el.updateComplete;
  internals.activeIndex = 0;
  internals.listScrollTop = internals.rowPitch * 100;
  expect(internals.visibleGroups(internals.resultModel)
    .map((group) => ({ index: group.index, rows: group.rows.map((row) => row.index) })))
    .to.deep.equal([{ index: 0, rows: [0] }]);
});

it('reads group metadata only for the visible window and active option', async () => {
  const commands = Array.from({ length: 200 }, (_, index) => ({
    commandId: `command-${index}`,
    label: `Command ${index}`,
    group: `Group ${index}`,
  }));
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${commands}></lr-command-palette>`);
  el.openPalette();
  await el.updateComplete;
  type Group = { index: number; rows: Array<{ index: number; top: number; groupIndex: number }> };
  const internals = el as unknown as {
    readonly resultModel: { rows: Group['rows']; groups: Group[] };
    visibleGroups(model: { rows: Group['rows']; groups: Group[] }): Group[];
    listScrollTop: number;
    listViewportHeight: number;
    rowPitch: number;
    activeIndex: number;
  };
  const model = internals.resultModel;
  const accessed = new Set<number>();
  const groups = new Proxy(model.groups, {
    get(target, property, receiver) {
      if (typeof property === 'string' && /^(0|[1-9]\d*)$/.test(property)) accessed.add(Number(property));
      return Reflect.get(target, property, receiver);
    },
  });
  internals.listScrollTop = 0;
  internals.listViewportHeight = internals.rowPitch;
  internals.activeIndex = 199;
  const projected = internals.visibleGroups({ ...model, groups });
  expect(projected.at(-1)?.rows[0]?.index).to.equal(199);
  expect(accessed.size).to.be.lessThan(20);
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
          description: "Search every file in the current workspace by name or path",
          shortcut: "\u2318P",
        },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const shortcut = el.shadowRoot!.querySelector('[part="shortcut"]') as HTMLElement;
  const description = el.shadowRoot!.querySelector('[part="description"]') as HTMLElement;
  expect(description.scrollWidth, "description overflows").to.be.greaterThan(description.clientWidth);
  expect(shortcut.scrollWidth).to.be.at.most(shortcut.clientWidth);
});

it("traps focus by inerting sibling content while open, releasing it on close", async () => {
  const wrapper = await fixture(html`<div>
    <button id="outside">Outside</button>
    <lr-command-palette
      .commands=${[{ commandId: "save", label: "Save" }]}
    ></lr-command-palette>
  </div>`);
  const el = wrapper.querySelector("lr-command-palette") as LyraCommandPalette;
  const outside = wrapper.querySelector("#outside") as HTMLButtonElement & {
    inert: boolean;
  };
  el.openPalette();
  await el.updateComplete;
  expect(outside.inert).to.be.true;
  el.close();
  await el.updateComplete;
  expect(outside.inert).to.be.false;
});

it("closes on a document-level Escape via the shared overlay manager", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[{ commandId: "save", label: "Save" }]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  expect(el.open).to.be.true;
  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('closes when the backdrop itself is activated', async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[{ commandId: 'save', label: 'Save' }]}
    ></lr-command-palette>`,
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const closed = oneEvent(el, 'lr-close');

  (el.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement).click();

  await closed;
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it('remains usable when ResizeObserver is unavailable', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'ResizeObserver');
  try {
    Object.defineProperty(window, 'ResizeObserver', {
      configurable: true,
      value: undefined,
    });
    const el = (await fixture(html`
      <lr-command-palette
        .commands=${[{ commandId: 'save', label: 'Save' }]}
      ></lr-command-palette>
    `)) as LyraCommandPalette;

    el.openPalette();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="command"]')).to.have.lengthOf(1);
  } finally {
    if (descriptor) Object.defineProperty(window, 'ResizeObserver', descriptor);
    else Reflect.deleteProperty(window, 'ResizeObserver');
  }
});

it("locks document scroll while open and releases it on close", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[{ commandId: "save", label: "Save" }]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  expect(document.documentElement.style.overflow).to.equal("hidden");
  el.close();
  await el.updateComplete;
  expect(document.documentElement.style.overflow).to.not.equal("hidden");
});

it("restores overlay ownership when an open palette reconnects", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[{ commandId: "save", label: "Save" }]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
  list.dispatchEvent(new Event("scroll"));
  const parent = el.parentElement!;
  el.remove();
  expect(document.documentElement.style.overflow).to.not.equal("hidden");

  parent.appendChild(el);
  await el.updateComplete;
  await Promise.resolve();
  expect(el.open).to.be.true;
  expect(document.documentElement.style.overflow).to.equal("hidden");
  el.close();
  await el.updateComplete;
});

it("supports an explicit ctrl hotkey without requiring the platform mod key", async () => {
  const el = (await fixture(
    html`<lr-command-palette hotkey="ctrl+p"></lr-command-palette>`
  )) as LyraCommandPalette;
  window.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "p",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.true;
});

it("lets a bare-key hotkey type into text fields and ignores it in a hidden subtree", async () => {
  const wrapper = await fixture<HTMLDivElement>(
    html`<div><input aria-label="Search" /><lr-command-palette hotkey="/"></lr-command-palette></div>`
  );
  const el = wrapper.querySelector("lr-command-palette") as LyraCommandPalette;
  const input = wrapper.querySelector("input")!;
  const press = (target: EventTarget): KeyboardEvent => {
    const event = new KeyboardEvent("keydown", { key: "/", bubbles: true, composed: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };
  const typed = press(input);
  await el.updateComplete;
  expect(typed.defaultPrevented).to.equal(false);
  expect(el.open).to.equal(false);

  wrapper.hidden = true;
  const hiddenPress = press(document.body);
  await el.updateComplete;
  expect(hiddenPress.defaultPrevented).to.equal(false);
  expect(el.open).to.equal(false);

  wrapper.hidden = false;
  const page = press(document.body);
  await el.updateComplete;
  expect(page.defaultPrevented).to.equal(true);
  expect(el.open).to.equal(true);
  el.open = false;
  await el.updateComplete;
});

it("binds its global shortcut to the adopted owner window", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameWindow = frame.contentWindow!;
  const frameDocument = frame.contentDocument!;
  const NativeResizeObserver = frameWindow.ResizeObserver;
  const resizeDescriptor = Object.getOwnPropertyDescriptor(frameWindow, "ResizeObserver");
  const styleDescriptor = Object.getOwnPropertyDescriptor(frameWindow, "getComputedStyle");
  let constructions = 0;
  let hostStyleReads = 0;
  const observed: Element[] = [];
  class TrackingResizeObserver extends NativeResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      constructions += 1;
    }
    override observe(target: Element, options?: ResizeObserverOptions): void {
      observed.push(target);
      super.observe(target, options);
    }
  }
  Object.defineProperty(frameWindow, "ResizeObserver", {
    configurable: true,
    value: TrackingResizeObserver,
  });
  const nativeGetComputedStyle = frameWindow.getComputedStyle.bind(frameWindow);
  const el = document.createElement("lr-command-palette") as LyraCommandPalette;
  el.hotkey = "ctrl+p";
  Object.defineProperty(frameWindow, "getComputedStyle", {
    configurable: true,
    value: (element: Element, pseudo?: string | null) => {
      if (element === el) hostStyleReads += 1;
      return nativeGetComputedStyle(element, pseudo);
    },
  });

  try {
    document.body.append(el);
    await el.updateComplete;
    el.openPalette();
    await el.updateComplete;
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    await Promise.resolve();
    const list = el.shadowRoot!.querySelector('[part="list"]')!;
    expect(constructions).to.be.greaterThan(0);
    expect(observed.includes(list)).to.be.true;
    expect(hostStyleReads).to.be.greaterThan(0);
    const hotkey = new frameWindow.KeyboardEvent("keydown", {
      key: "p",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    frameWindow.dispatchEvent(hotkey);
    await el.updateComplete;
    expect(el.open).to.be.true;
    expect(hotkey.defaultPrevented).to.be.true;
  } finally {
    el.remove();
    if (resizeDescriptor) Object.defineProperty(frameWindow, "ResizeObserver", resizeDescriptor);
    if (styleDescriptor) Object.defineProperty(frameWindow, "getComputedStyle", styleDescriptor);
    frame.remove();
  }
});

it("does not match the default mod+k shortcut when an extra Shift modifier is held", async () => {
  const el = (await fixture(
    html`<lr-command-palette></lr-command-palette>`
  )) as LyraCommandPalette;
  const modInit: KeyboardEventInit = {
    key: "k",
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  };
  if (navigator.platform.includes("Mac")) modInit.metaKey = true;
  else modInit.ctrlKey = true;
  window.dispatchEvent(new KeyboardEvent("keydown", modInit));
  await el.updateComplete;
  expect(el.open).to.be.false;
  const plainInit: KeyboardEventInit = {
    key: "k",
    bubbles: true,
    cancelable: true,
  };
  if (navigator.platform.includes("Mac")) plainInit.metaKey = true;
  else plainInit.ctrlKey = true;
  window.dispatchEvent(new KeyboardEvent("keydown", plainInit));
  await el.updateComplete;
  expect(el.open).to.be.true;
});

it('resolves mod+k from Client Hints when navigator.platform is reduced', async () => {
  const platformDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'platform'
  );
  const userAgentDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'userAgent'
  );
  const userAgentDataDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'userAgentData'
  );
  Object.defineProperty(navigator, 'userAgentData', {
    configurable: true,
    value: { platform: 'macOS' },
  });
  Object.defineProperty(navigator, 'platform', {
    configurable: true,
    value: '',
  });
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: 'Reduced User Agent',
  });

  let el: LyraCommandPalette | undefined;
  try {
    el = (await fixture(
      html`<lr-command-palette></lr-command-palette>`
    )) as LyraCommandPalette;
    await el.updateComplete;
    const chord = new KeyboardEvent('keydown', {
      key: 'k',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(chord);
    await el.updateComplete;

    expect(chord.defaultPrevented).to.be.true;
    expect(el.open).to.be.true;
  } finally {
    el?.remove();
    if (platformDescriptor)
      Object.defineProperty(navigator, 'platform', platformDescriptor);
    else Reflect.deleteProperty(navigator, 'platform');
    if (userAgentDescriptor)
      Object.defineProperty(navigator, 'userAgent', userAgentDescriptor);
    else Reflect.deleteProperty(navigator, 'userAgent');
    if (userAgentDataDescriptor)
      Object.defineProperty(navigator, 'userAgentData', userAgentDataDescriptor);
    else Reflect.deleteProperty(navigator, 'userAgentData');
  }
});

it('falls back to the user agent for mod+k when newer platform hints are empty', async () => {
  const platformDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'platform'
  );
  const userAgentDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'userAgent'
  );
  const userAgentDataDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'userAgentData'
  );
  Object.defineProperty(navigator, 'userAgentData', {
    configurable: true,
    value: { platform: '' },
  });
  Object.defineProperty(navigator, 'platform', {
    configurable: true,
    value: '',
  });
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  });

  let el: LyraCommandPalette | undefined;
  try {
    el = (await fixture(
      html`<lr-command-palette></lr-command-palette>`
    )) as LyraCommandPalette;
    await el.updateComplete;
    const chord = new KeyboardEvent('keydown', {
      key: 'k',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(chord);
    await el.updateComplete;

    expect(chord.defaultPrevented).to.be.true;
    expect(el.open).to.be.true;
  } finally {
    el?.remove();
    if (platformDescriptor)
      Object.defineProperty(navigator, 'platform', platformDescriptor);
    else Reflect.deleteProperty(navigator, 'platform');
    if (userAgentDescriptor)
      Object.defineProperty(navigator, 'userAgent', userAgentDescriptor);
    else Reflect.deleteProperty(navigator, 'userAgent');
    if (userAgentDataDescriptor)
      Object.defineProperty(navigator, 'userAgentData', userAgentDataDescriptor);
    else Reflect.deleteProperty(navigator, 'userAgentData');
  }
});

it("ignores repeated hotkeys and gives one last-connected palette ownership", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-command-palette></lr-command-palette>
      <lr-command-palette></lr-command-palette>
    </div>
  `);
  const [first, second] = [...wrapper.querySelectorAll("lr-command-palette")] as LyraCommandPalette[];
  const chord: KeyboardEventInit = { key: "k", bubbles: true, cancelable: true };
  if (navigator.platform.includes("Mac")) chord.metaKey = true;
  else chord.ctrlKey = true;

  window.dispatchEvent(new KeyboardEvent("keydown", { ...chord, repeat: true }));
  await Promise.all([first!.updateComplete, second!.updateComplete]);
  expect(first!.open).to.be.false;
  expect(second!.open).to.be.false;

  window.dispatchEvent(new KeyboardEvent("keydown", chord));
  await Promise.all([first!.updateComplete, second!.updateComplete]);
  expect(first!.open).to.be.false;
  expect(second!.open).to.be.true;

  second!.close();
  await second!.updateComplete;
  second!.remove();
  window.dispatchEvent(new KeyboardEvent("keydown", chord));
  await first!.updateComplete;
  expect(first!.open).to.be.true;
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

describe("active-command cssprop", () => {

  async function themed(style: string): Promise<LyraCommandPalette> {
    const wrapper = (await fixture(html`
      <div style=${style}>
        <lr-command-palette
          .commands=${[
            { commandId: "save", label: "Save" },
            { commandId: "close", label: "Close" },
          ]}
        ></lr-command-palette>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector(
      "lr-command-palette"
    ) as LyraCommandPalette;
    el.openPalette();
    await el.updateComplete;
    return el;
  }

  it("recolors the active command from an ancestor, not a :host-declared prop", async () => {
    const el = await themed("--lr-command-palette-active-bg: rgb(0, 51, 102);");
    const active = el.shadowRoot!.querySelector(
      '[part="command"][data-active="true"]'
    ) as HTMLElement;
    expect((active) != null).to.equal(true);
    expect(getComputedStyle(active).backgroundColor).to.equal(
      "rgb(0, 51, 102)"
    );
    // A non-active command keeps its transparent resting background -- the prop is scoped to
    // [data-active='true'] only.
    const inactive = el.shadowRoot!.querySelector(
      '[part="command"][data-active="false"]'
    ) as HTMLElement;
    expect(getComputedStyle(inactive).backgroundColor).to.equal(
      "rgba(0, 0, 0, 0)"
    );
  });

  it("renders byte-identically to the pre-cssprop output when the prop is unset", async () => {
    const el = await themed("");
    const active = el.shadowRoot!.querySelector(
      '[part="command"][data-active="true"]'
    ) as HTMLElement;
    expect(getComputedStyle(active).backgroundColor).to.equal(
      resolvedInShadow(
        el,
        "background: var(--lr-color-brand-quiet)",
        "background-color"
      )
    );
  });

  it("is accessible with the active-command prop themed", async () => {
    const el = await themed("--lr-command-palette-active-bg: rgb(0, 51, 102);");
    await expect(el).to.be.accessible();
  });
});

it("renders the search-input's ::placeholder in the shared quiet-text token's color, opacity undone", async () => {
  // Reads the actual rendered pseudo-element, so a rule that stops matching the real DOM fails.
  const el = (await fixture(
    html`<lr-command-palette
      style="--lr-color-text-quiet: rgb(12, 34, 56)"
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  expect(getComputedStyle(input, "::placeholder").color).to.equal(
    "rgb(12, 34, 56)"
  );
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

it("derives the virtual row pitch from the row-height tokens, not a hardcoded pixel value", async () => {
  const el = (await fixture(
    html`<lr-command-palette style="--lr-command-palette-row-height: 60px; --lr-command-palette-group-height: 40px"></lr-command-palette>`,
  )) as LyraCommandPalette;
  el.commands = Array.from({ length: 20 }, (_, i) => ({ commandId: `c${i}`, label: `Command ${i}` }));
  el.openPalette();
  await el.updateComplete;
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await el.updateComplete;

  // Rows are absolutely positioned at this pitch while being painted at the token height. A
  // hardcoded 48 would overlap every row by 12px once the token resolves to anything else --
  // which is exactly what a raised browser font size does to the 3rem default.
  expect((el as unknown as { rowPitch: number }).rowPitch).to.equal(60);
  expect((el as unknown as { groupPitch: number }).groupPitch).to.equal(40);
});

function virtualGeometry(el: LyraCommandPalette): {
  rows: string[];
  groups: string[];
  spacer: string;
} {
  return {
    rows: [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="command"]'),
    ].map((row) => row.style.transform),
    groups: [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="group"]'),
    ].map((group) => group.style.transform),
    spacer: el.shadowRoot!.querySelector<HTMLElement>(
      '[part="list-spacer"]'
    )!.style.blockSize,
  };
}

async function settleRowPitch(el: LyraCommandPalette): Promise<void> {
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  await el.updateComplete;
}

it("rebuilds virtual transforms and spacer extent from the measured pitches", async () => {
  const el = (await fixture(html`
    <lr-command-palette
      style="--lr-command-palette-row-height: 60px; --lr-command-palette-group-height: 40px"
      .commands=${[
        { commandId: "save", label: "Save", group: "File" },
        { commandId: "close", label: "Close", group: "File" },
        { commandId: "copy", label: "Copy", group: "Edit" },
      ]}
    ></lr-command-palette>
  `)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  await settleRowPitch(el);

  expect(virtualGeometry(el)).to.deep.equal({
    rows: ["translateY(40px)", "translateY(100px)", "translateY(200px)"],
    groups: ["translateY(0px)", "translateY(160px)"],
    spacer: "260px",
  });
});

it('aligns virtual rows and spacer extent with CSS math token heights', async () => {
  const el = await fixture<LyraCommandPalette>(html`
    <lr-command-palette
      style="--lr-command-palette-row-height: max(calc(80px * 0.75), 24px); --lr-command-palette-group-height: calc(20px * 2)"
      .commands=${[
        { commandId: 'save', label: 'Save', group: 'File' },
        { commandId: 'close', label: 'Close', group: 'File' },
        { commandId: 'copy', label: 'Copy', group: 'Edit' },
      ]}
    ></lr-command-palette>
  `);
  el.openPalette();
  await el.updateComplete;
  await settleRowPitch(el);
  expect(virtualGeometry(el)).to.deep.equal({
    rows: ['translateY(40px)', 'translateY(100px)', 'translateY(200px)'],
    groups: ['translateY(0px)', 'translateY(160px)'],
    spacer: '260px',
  });
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part="command"]')!;
  expect(Number.parseFloat(getComputedStyle(row).height)).to.equal(60);
});

it("rebuilds virtual geometry after live row and group token changes", async () => {
  const el = (await fixture(html`
    <lr-command-palette
      style="--lr-command-palette-row-height: 60px; --lr-command-palette-group-height: 40px"
      .commands=${[
        { commandId: "save", label: "Save", group: "File" },
        { commandId: "close", label: "Close", group: "File" },
        { commandId: "copy", label: "Copy", group: "Edit" },
      ]}
    ></lr-command-palette>
  `)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  await settleRowPitch(el);

  el.style.setProperty("--lr-command-palette-row-height", "72px");
  el.style.setProperty("--lr-command-palette-group-height", "36px");
  await settleRowPitch(el);

  expect(virtualGeometry(el)).to.deep.equal({
    rows: ["translateY(36px)", "translateY(108px)", "translateY(216px)"],
    groups: ["translateY(0px)", "translateY(180px)"],
    spacer: "288px",
  });
});

it("does not schedule a Lit update from the initial row-pitch measurement", async () => {
  // `measureRowPitch()` writes reactive state. Called synchronously from the observer-attach path
  // -- which runs inside Lit's `updated()` -- that write logs "scheduled an update after an update
  // completed" for every consumer with Lit's dev build. Same precedent as `<lr-virtual-list>`'s
  // initial container measurement: queue the read out of the lifecycle callback.
  const globalWarnings = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
  globalWarnings?.forEach((warning) => {
    if (warning.includes("scheduled an update")) globalWarnings.delete(warning);
  });
  const originalWarn = console.warn;
  const calls: unknown[][] = [];
  console.warn = (...args: unknown[]) => calls.push(args);
  try {
    // The tokens must resolve to something *other* than the 48/32 fallbacks, or `measureRowPitch()`
    // changes no state and schedules no update either way -- the test would pass vacuously.
    const el = (await fixture(
      html`<lr-command-palette
        style="--lr-command-palette-row-height: 60px; --lr-command-palette-group-height: 40px"
      ></lr-command-palette>`
    )) as LyraCommandPalette;
    el.commands = Array.from({ length: 20 }, (_, i) => ({ commandId: `c${i}`, label: `Command ${i}` }));
    el.openPalette();
    await el.updateComplete;
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    await el.updateComplete;
  } finally {
    console.warn = originalWarn;
  }
  const scheduled = calls.filter((args) =>
    args.some((a) => typeof a === "string" && a.includes("scheduled an update"))
  );
  expect(scheduled, JSON.stringify(scheduled)).to.have.length(0);
});

it("emits a cancelable lr-show before mutating open, and skips the mutation when it is vetoed", async () => {
  const el = (await fixture(html`<lr-command-palette></lr-command-palette>`)) as LyraCommandPalette;
  const seen: boolean[] = [];
  el.addEventListener("lr-show", (event) => {
    seen.push(el.open);
    event.preventDefault();
  });
  el.openPalette();
  expect(seen, "open must still be false while lr-show is being dispatched").to.deep.equal([false]);
  expect(el.open, "a defaultPrevented lr-show must not open the palette").to.be.false;
});

it("fires lr-show once and does not emit the removed lr-open alias", async () => {
  const el = (await fixture(html`<lr-command-palette></lr-command-palette>`)) as LyraCommandPalette;
  const seen: string[] = [];
  let removedAliasEvents = 0;
  el.addEventListener("lr-show", (event) => seen.push(String((event as CustomEvent).detail)));
  el.addEventListener("lr-open", () => removedAliasEvents++);
  el.openPalette();
  expect(seen).to.deep.equal(["null"]);
  expect(removedAliasEvents).to.equal(0);
  expect(el.open).to.be.true;
});

it("vetoes opening through the canonical lr-show request", async () => {
  const el = (await fixture(html`<lr-command-palette></lr-command-palette>`)) as LyraCommandPalette;
  let removedAliasEvents = 0;
  el.addEventListener("lr-open", () => removedAliasEvents++);
  el.addEventListener("lr-show", (event) => event.preventDefault());
  el.openPalette();
  expect(el.open).to.be.false;
  expect(removedAliasEvents).to.equal(0);
});

it("emits a cancelable lr-close-request before mutating open, and skips the mutation when it is vetoed", async () => {
  const el = (await fixture(html`<lr-command-palette></lr-command-palette>`)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const seen: boolean[] = [];
  el.addEventListener("lr-close-request", (event) => {
    seen.push(el.open);
    event.preventDefault();
  });
  el.close();
  expect(seen, "open must still be true while lr-close-request is being dispatched").to.deep.equal([true]);
  expect(el.open, "a defaultPrevented lr-close-request must not close the palette").to.be.true;
});

it("routes direct IDL and attribute writes through the same synchronous lifecycle", async () => {
  const el = (await fixture(html`<lr-command-palette></lr-command-palette>`)) as LyraCommandPalette;
  const order: string[] = [];
  el.addEventListener("lr-show", () => order.push(`open:${el.open}`));
  el.addEventListener("lr-close", () => order.push(`close:${el.open}`));

  el.open = true;
  expect(order).to.deep.equal(["open:false"]);
  expect(el.open).to.be.true;
  await el.updateComplete;

  el.removeAttribute("open");
  expect(order).to.deep.equal(["open:false", "close:false"]);
  expect(el.open).to.be.false;
});

it("restores a vetoed reflected attribute write and avoids opening side effects", async () => {
  const el = (await fixture(html`
    <lr-command-palette
      .commands=${[
        { commandId: "save", label: "Save" },
        { commandId: "close", label: "Close" },
      ]}
    ></lr-command-palette>
  `)) as LyraCommandPalette;
  el.addEventListener("lr-show", (event) => event.preventDefault(), { once: true });

  el.setAttribute("open", "");
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect(el.hasAttribute("open")).to.be.false;
});

it("resets search state for every accepted opening entry path", async () => {
  const el = (await fixture(html`
    <lr-command-palette
      .commands=${[
        { commandId: "save", label: "Save" },
        { commandId: "close", label: "Close" },
      ]}
    ></lr-command-palette>
  `)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "close";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await el.updateComplete;
  el.close();
  await el.updateComplete;

  el.open = true;
  await el.updateComplete;

  expect((el.shadowRoot!.querySelector("input") as HTMLInputElement).value).to.equal("");
  expect(el.shadowRoot!.querySelectorAll('[part="command"]')).to.have.length(2);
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

describe("pressed feedback on the keyboard-highlighted row", () => {

  /** Each native state transition retains the existing input-arrival budget. */
  const POINTER_STATE_TIMEOUT = 15_000;
  // Reserve five seconds for hover admission (four 1.2s attempts), plus five seconds for
  // fixture setup, native commands and cleanup outside the state poll.
  const POINTER_TEST_TIMEOUT = POINTER_STATE_TIMEOUT + 10_000;

  async function openThemed(): Promise<LyraCommandPalette> {
    const wrapper = (await fixture(html`
      <div style="--lr-command-palette-active-bg: rgb(0, 51, 102);">
        <lr-command-palette
          .commands=${[
            { commandId: "save", label: "Save" },
            { commandId: "close", label: "Close" },
          ]}
        ></lr-command-palette>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector(
      "lr-command-palette"
    ) as LyraCommandPalette;
    el.openPalette();
    await el.updateComplete;
    return el;
  }

  it("darkens the highlighted row while it is held under the pointer", async function () {
    this.timeout(POINTER_TEST_TIMEOUT);
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const el = await openThemed();
    const row = el.shadowRoot!.querySelector(
      '[part="command"][data-active="true"]'
    ) as HTMLElement;
    expect(row != null, "expected a highlighted command row").to.equal(true);
    expect(getComputedStyle(row).backgroundColor).to.equal("rgb(0, 51, 102)");

    const pressed = resolvedInShadow(
      el,
      "background: color-mix(in oklab, rgb(0, 51, 102), var(--lr-color-mix-partner) var(--lr-color-mix-active))",
      "background-color"
    );
    expect(pressed).to.not.equal("rgb(0, 51, 102)");

    try {
      await resetMouse();
      await hoverUntilMatched(row, "the pointer must reach the highlighted row");
      expect(row.isConnected, "the highlighted row must remain mounted").to.equal(true);
      expect(row.getAttribute("data-active")).to.equal("true");
      await sendMouse({ type: "down" });
      // Margined timeout, not the 1s default. This waits on a real pointer-down round-tripping
      // through CDP into the browser's own :active bookkeeping -- a genuine input-latency wait
      // whose duration scales with machine load, not a paint that settles on its own schedule.
      // The stylesheet declares no transition on [part="command"], so once :active engages the
      // fill is exact immediately; the only thing being waited on is the event arriving. Under a
      // fully-parallel 490-file run this exceeded 1s and failed two separate release attempts.
      await waitUntil(
        () => row.isConnected && row.getAttribute("data-active") === "true" &&
          row.matches(":active") && getComputedStyle(row).backgroundColor === pressed,
        "the highlighted row kept its resting fill while held",
        { timeout: POINTER_STATE_TIMEOUT }
      );
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }
  });

  it("restores the highlighted row's resting fill once the pointer is released", async function () {
    // Both sequential state polls retain their existing budget.
    this.timeout(POINTER_TEST_TIMEOUT + POINTER_STATE_TIMEOUT);
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const el = await openThemed();
    // The click that ends the press selects the command and closes the palette, taking the row
    // being asserted on with it -- vetoing the close keeps the row mounted so the released state
    // is observable at all.
    el.addEventListener("lr-close-request", (event) => event.preventDefault());
    const row = el.shadowRoot!.querySelector(
      '[part="command"][data-active="true"]'
    ) as HTMLElement;
    const pressed = resolvedInShadow(
      el,
      "background: color-mix(in oklab, rgb(0, 51, 102), var(--lr-color-mix-partner) var(--lr-color-mix-active))",
      "background-color"
    );
    expect(pressed).to.not.equal("rgb(0, 51, 102)");
    try {
      await resetMouse();
      await hoverUntilMatched(row, "the pointer must reach the highlighted row");
      expect(row.isConnected, "the highlighted row must remain mounted").to.equal(true);
      expect(row.getAttribute("data-active")).to.equal("true");
      await sendMouse({ type: "down" });
      await waitUntil(
        () => row.isConnected && row.getAttribute("data-active") === "true" &&
          row.matches(":active") && getComputedStyle(row).backgroundColor === pressed,
        "the highlighted row must show its held fill before release",
        { timeout: POINTER_STATE_TIMEOUT }
      );
      await sendMouse({ type: "up" });
      await waitUntil(
        () => row.isConnected && row.getAttribute("data-active") === "true" &&
          !row.matches(":active") && getComputedStyle(row).backgroundColor === "rgb(0, 51, 102)",
        "the highlighted row never returned to its resting fill",
        { timeout: POINTER_STATE_TIMEOUT }
      );
      expect(el.open).to.equal(true);
    } finally {
      await resetMouse();
    }
  });
});

describe('native pointer cleanup', () => {
  async function pointerTarget(): Promise<HTMLButtonElement> {
    const target = await fixture<HTMLButtonElement>(html`<button style="inline-size: 120px; block-size: 48px">Pointer target</button>`);
    target.addEventListener('contextmenu', event => event.preventDefault());
    await hoverUntilMatched(target, 'the native pointer must reach its cleanup target');
    target.focus();
    return target;
  }

  it('leaves a focused palette and its rows unchanged when no mouse button is held', async () => {
    const selection = await fixture<HTMLInputElement>(html`<input value="alpha">`);
    selection.focus();
    await sendKeys({ press: 'Home' });
    for (let index = 0; index < 3; index += 1) await sendKeys({ press: 'Shift+ArrowRight' });
    expect(selection.value.slice(selection.selectionStart!, selection.selectionEnd!)).to.equal('alp');
    selection.remove();
    const palette = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${[{ commandId: 'save', label: 'Save' }]}></lr-command-palette>`);
    palette.openPalette();
    await palette.updateComplete;
    const input = palette.shadowRoot!.querySelector<HTMLInputElement>('input')!;
    input.focus();
    const row = palette.shadowRoot!.querySelector<HTMLElement>('[part="command"]')!;
    const released: number[] = [];
    const inputTypes: string[] = [];
    const onRelease = (event: MouseEvent) => released.push(event.button);
    const onInput = (event: Event) => inputTypes.push((event as InputEvent).inputType);
    window.addEventListener('mouseup', onRelease, true);
    input.addEventListener('input', onInput);
    try {
      await resetMouse();
      await resetMouse();
      await settlePointer();
      expect(released, 'idle cleanup must not synthesize native releases').to.deep.equal([]);
      expect(inputTypes, 'idle cleanup must not paste into the focused search').to.deep.equal([]);
      expect(input.value).to.equal('');
      expect(palette.shadowRoot!.activeElement === input).to.equal(true);
      expect(row.isConnected).to.equal(true);
      expect(palette.shadowRoot!.querySelector('[part="command"]') === row).to.equal(true);
    } finally {
      window.removeEventListener('mouseup', onRelease, true);
      input.removeEventListener('input', onInput);
      await resetMouse();
    }
  });

  for (const [button, nativeButton] of [['left', 0], ['middle', 1], ['right', 2]] as const) {
    it(`releases a held ${button} button exactly once and retains explicit releases`, async () => {
      const target = await pointerTarget();
      const down: number[] = [];
      const up: number[] = [];
      target.addEventListener('mousedown', event => down.push(event.button));
      target.addEventListener('mouseup', event => up.push(event.button));
      try {
        await sendMouse({ type: 'down', button });
        await waitUntil(() => down.length === 1, 'the native button must be held');
        await resetMouse();
        await waitUntil(() => up.length === 1, 'cleanup must release the held native button');
        await resetMouse();
        await settlePointer();
        expect(up).to.deep.equal([nativeButton]);
        await hoverUntilMatched(target, 'the target must remain usable after cleanup');
        await sendMouse({ type: 'down', button });
        await sendMouse({ type: 'up', button });
        await resetMouse();
        await settlePointer();
        expect(down).to.deep.equal([nativeButton, nativeButton]);
        expect(up).to.deep.equal([nativeButton, nativeButton]);
      } finally {
        await resetMouse();
      }
    });
  }

  it('releases a real three-button chord only once across concurrent resets', async () => {
    const target = await pointerTarget();
    const released: { button: number; buttons: number }[] = [];
    target.addEventListener('mouseup', event => released.push({ button: event.button, buttons: event.buttons }));
    try {
      for (const button of ['left', 'middle', 'right'] as const) await sendMouse({ type: 'down', button });
      await Promise.all([resetMouse(), resetMouse()]);
      await waitUntil(() => released.length === 3, 'every held native button must be released');
      expect(released.map(event => event.button)).to.deep.equal([0, 1, 2]);
      expect(released[2]!.buttons).to.equal(0);
    } finally {
      await resetMouse();
    }
  });

  it('keeps pending presses and cleanup in invocation order', async () => {
    const target = await pointerTarget();
    const events: string[] = [];
    const onDown = (event: MouseEvent) => events.push(`down:${event.button}`);
    const onUp = (event: MouseEvent) => events.push(`up:${event.button}`);
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('mouseup', onUp, true);
    try {
      const first = sendMouse({ type: 'down', button: 'left' });
      const clean = resetMouse();
      const second = sendMouse({ type: 'down', button: 'right' });
      await Promise.all([first, clean, second]);
      await resetMouse();
      await waitUntil(() => events.length === 4, 'queued native press and release commands must complete');
      expect(events).to.deep.equal(['down:0', 'up:0', 'down:2', 'up:2']);
      expect(target.isConnected).to.equal(true);
    } finally {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('mouseup', onUp, true);
      await resetMouse();
    }
  });

  it('does not release a completed native click again during cleanup', async () => {
    const target = await pointerTarget();
    const rect = target.getBoundingClientRect();
    const up: number[] = [];
    window.addEventListener('mouseup', onUp, true);
    function onUp(event: MouseEvent): void { up.push(event.button); }
    try {
      await sendMouse({ type: 'click', position: [Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2)] });
      await resetMouse();
      await settlePointer();
      expect(up).to.deep.equal([0]);
    } finally {
      window.removeEventListener('mouseup', onUp, true);
      await resetMouse();
    }
  });
});

describe('RTL', () => {
  it('mirrors search-row, result-row and group-header physical layout under dir="rtl"', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl">
        <lr-command-palette
          .commands=${[
            { commandId: 'new', label: 'New document', description: 'Create a blank file', shortcut: '⌘N', group: 'File' },
            { commandId: 'search', label: 'Search workspace', group: 'Navigation' },
          ]}
        ></lr-command-palette>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-command-palette') as LyraCommandPalette;
    el.openPalette();
    await el.updateComplete;

    const dialog = el.shadowRoot!.querySelector('[part="dialog"]') as HTMLElement;
    expect(dialog.matches(':dir(rtl)')).to.be.true;

    // Search row: the leading glyph stays the inline-start element, which under dir="rtl"
    // is the physical RIGHT edge of the row -- so its box sits to the right of the input's.
    const searchIcon = el.shadowRoot!.querySelector('[part="search"] svg') as SVGElement;
    const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLElement;
    expect(searchIcon.getBoundingClientRect().left).to.be.greaterThan(
      input.getBoundingClientRect().left
    );

    // Result row: icon (first), label, shortcut (last) keep source order in the DOM but flow
    // physically right-to-left, so each successive part sits further LEFT than the one before it.
    const row = el.shadowRoot!.querySelector('[part="command"]') as HTMLElement;
    const icon = row.querySelector('[part="icon"]') as HTMLElement | null;
    const label = row.querySelector('[part="label"]') as HTMLElement;
    const shortcut = row.querySelector('[part="shortcut"]') as HTMLElement;
    expect(label.getBoundingClientRect().left).to.be.greaterThan(
      shortcut.getBoundingClientRect().left
    );
    if (icon) {
      expect(icon.getBoundingClientRect().left).to.be.greaterThan(
        label.getBoundingClientRect().left
      );
    }

    // Group header renders and inherits the same RTL direction as the rest of the dialog.
    const group = el.shadowRoot!.querySelector('[part="group"]') as HTMLElement;
    expect(group.textContent!.trim()).to.equal('File');
    expect(group.matches(':dir(rtl)')).to.be.true;
  });
});

it('ignores a removed hotkey and key-less autofill keydown events', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette hotkey="mod+k"></lr-command-palette>`);
  const errors: string[] = []; const record = (event: ErrorEvent) => errors.push(event.message);
  window.addEventListener('error', record);
  try {
    window.dispatchEvent(new Event('keydown'));
    el.removeAttribute('hotkey'); await el.updateComplete;
    expect(el.hotkey).to.equal(null);
    for (const init of [{ ctrlKey: true }, { metaKey: true }]) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ...init }));
    expect(el.open).to.equal(false); expect(errors).to.deep.equal([]);
  } finally { window.removeEventListener('error', record); }
});

it('matches a non-Latin shortcut through its physical letter code', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette hotkey="ctrl+k"></lr-command-palette>`);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'л', code: 'KeyK', ctrlKey: true }));
  await el.updateComplete; expect(el.open).to.equal(true);
});

it("returns focus to an opener the host re-shows only after lr-close", async () => {
  const el = (await fixture(html`<lr-command-palette></lr-command-palette>`)) as LyraCommandPalette;
  el.commands = [{ commandId: 'one', label: 'One', onSelect: () => undefined }];
  await expectFocusReturnsToReshownOpener({
    host: el,
    closeEvent: "lr-close",
    open: async () => {
      el.openPalette();
      await el.updateComplete;
    },
    close: async () => {
      el.close("api");
      await el.updateComplete;
    },
  });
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
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette style="--lr-overlay-surface: rgb(1, 2, 3)"></lr-command-palette>`);
  el.openPalette();
  await el.updateComplete;
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="dialog"]')!).backgroundColor).to.equal('rgb(1, 2, 3)');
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

it('opens from a property set before the first update', async () => {
  const el = document.createElement('lr-command-palette') as LyraCommandPalette;
  el.commands = [{ commandId: 'early', label: 'Early' }];
  el.open = true;
  expect(el.open).to.be.true;
  document.body.append(el);
  try {
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="command"]').length === 1, 'early-open rows did not render');
    expect(el.open).to.be.true;
  } finally {
    el.close();
    el.remove();
  }
});

function revokedProxy<T extends object>(target: T): T {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}

it('degrades hostile or revoked proxies in the command list, a command, or its keywords without throwing', async () => {
  const el = (await fixture(html`<lr-command-palette></lr-command-palette>`)) as LyraCommandPalette;
  const rows = () => el.shadowRoot!.querySelectorAll('[part="command"]');
  el.commands = new Proxy([], {
    getOwnPropertyDescriptor(): never {
      throw new Error('hostile descriptor');
    },
  }) as unknown as LyraCommandPalette['commands'];
  el.show();
  await el.updateComplete;
  expect(el.open).to.be.true;
  expect(rows().length, 'an array whose descriptor lookup throws is an empty list').to.equal(0);
  el.commands = revokedProxy<unknown[]>([]) as LyraCommandPalette['commands'];
  await el.updateComplete;
  expect(rows().length).to.equal(0);

  el.commands = [
    revokedProxy({ commandId: 'dead', label: 'Dead' }) as unknown as LyraCommandPalette['commands'][number],
    { commandId: 'live', label: 'Live', keywords: revokedProxy<string[]>([]) },
  ];
  await el.updateComplete;
  const labels = [...el.shadowRoot!.querySelectorAll('[part="command"]')].map((row) => row.textContent!.trim());
  expect(labels.length).to.equal(1);
  expect(labels[0]).to.include('Live');
  el.hide();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('renders grouped virtual rows without inline style attribute writes (style-src CSP)', async () => {
  const commands = Array.from({ length: 12 }, (_, index) => ({
    commandId: `command-${index}`,
    label: `Command ${index}`,
    group: index < 6 ? 'First' : 'Second',
  }));
  let el!: LyraCommandPalette;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${commands}></lr-command-palette>`);
    el.openPalette();
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const spacer = el.shadowRoot!.querySelector<HTMLElement>('[part="list-spacer"]')!;
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="command"]')];
  const groups = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="group"]')];
  expect(spacer.style.blockSize).to.match(/^\d+(\.\d+)?px$/);
  expect(rows.length).to.be.greaterThan(0);
  expect(rows.every((row) => row.style.transform.startsWith('translateY('))).to.equal(true);
  expect(groups.length).to.be.greaterThan(0);
  expect(groups.every((group) => group.style.transform.startsWith('translateY('))).to.equal(true);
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
