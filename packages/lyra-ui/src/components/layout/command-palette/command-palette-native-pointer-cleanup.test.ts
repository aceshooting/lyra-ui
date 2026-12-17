import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { sendKeys } from '@web/test-runner-commands';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-command-palette.js';
import '../../lr-dialog.js';
import type { LyraCommandPalette } from '../../lr-command-palette.js';

expectLocaleFallback('tr', ['clear', 'commandPaletteLabel', 'commandPalettePlaceholder', 'commandPaletteResults', 'commandPaletteResultCount']);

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
