import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';

import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-command-palette.js';
import '../../lr-dialog.js';
import type { LyraCommandPalette } from '../../lr-command-palette.js';

expectLocaleFallback('tr', ['clear', 'commandPaletteLabel', 'commandPalettePlaceholder', 'commandPaletteResults', 'commandPaletteResultCount']);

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
