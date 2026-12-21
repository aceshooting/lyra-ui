import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-command-palette.js';
import '../../lr-dialog.js';
import { expectFocusReturnsToReshownOpener } from '../../../../test/hidden-opener.js';
import type { LyraCommandPalette } from '../../lr-command-palette.js';

expectLocaleFallback('tr', ['clear', 'commandPaletteLabel', 'commandPalettePlaceholder', 'commandPaletteResults', 'commandPaletteResultCount']);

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
