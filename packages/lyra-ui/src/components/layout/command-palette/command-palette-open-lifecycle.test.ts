import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { pageOverflow } from '../../../../test/scroll-lock-state.js';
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
  expect(pageOverflow()).to.equal("hidden");
  el.close();
  await el.updateComplete;
  expect(pageOverflow()).to.not.equal("hidden");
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
  expect(pageOverflow()).to.not.equal("hidden");

  parent.appendChild(el);
  await el.updateComplete;
  await Promise.resolve();
  expect(el.open).to.be.true;
  expect(pageOverflow()).to.equal("hidden");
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

it('aborts opening when lr-show disconnects the palette or reentrantly closes it', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const disconnected = document.createElement('lr-command-palette') as LyraCommandPalette;
  disconnected.commands = [{ commandId: 'a', label: 'A' }];
  host.append(disconnected);
  await disconnected.updateComplete;
  let afterShows = 0;
  disconnected.addEventListener('lr-show', () => { disconnected.remove(); });
  disconnected.addEventListener('lr-after-show', () => { afterShows += 1; });
  disconnected.openPalette();
  await disconnected.updateComplete;
  expect(disconnected.open).to.equal(false);
  expect(disconnected.isConnected).to.equal(false);
  expect(afterShows).to.equal(0);

  const superseded = document.createElement('lr-command-palette') as LyraCommandPalette;
  superseded.commands = [{ commandId: 'b', label: 'B' }];
  host.append(superseded);
  await superseded.updateComplete;
  let supersededAfterShows = 0;
  superseded.addEventListener('lr-show', () => { superseded.open = false; });
  superseded.addEventListener('lr-after-show', () => { supersededAfterShows += 1; });
  superseded.openPalette();
  await superseded.updateComplete;
  expect(superseded.open).to.equal(false);
  expect(supersededAfterShows).to.equal(0);
});

it('aborts closing on disconnect/reopen and emits unmount teardown on lasting disconnect', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);

  const onCloseReq = document.createElement('lr-command-palette') as LyraCommandPalette;
  onCloseReq.commands = [{ commandId: 'a', label: 'A' }];
  host.append(onCloseReq);
  onCloseReq.openPalette();
  await onCloseReq.updateComplete;
  const reqEvents: string[] = [];
  onCloseReq.addEventListener('lr-close-request', () => { reqEvents.push('close-request'); onCloseReq.remove(); });
  onCloseReq.addEventListener('lr-hide', (event) => { reqEvents.push(`hide:${event.detail.reason}`); });
  onCloseReq.addEventListener('lr-close', (event) => { reqEvents.push(`close:${event.detail.reason}`); });
  onCloseReq.addEventListener('lr-after-hide', () => { reqEvents.push('after-hide'); });
  onCloseReq.close('api');
  // Synchronously, disconnect inside lr-close-request aborted the 'api' close.
  expect(reqEvents).to.deep.equal(['close-request']);
  // After the disconnect proves lasting, unmount teardown closes the palette non-cancelably.
  await onCloseReq.updateComplete;
  expect(onCloseReq.open).to.equal(false);
  expect(reqEvents).to.deep.equal(['close-request', 'hide:unmount', 'close:unmount', 'after-hide']);

  const onHideDisconnect = document.createElement('lr-command-palette') as LyraCommandPalette;
  onHideDisconnect.commands = [{ commandId: 'b', label: 'B' }];
  host.append(onHideDisconnect);
  onHideDisconnect.openPalette();
  await onHideDisconnect.updateComplete;
  const hideEvents: string[] = [];
  onHideDisconnect.addEventListener('lr-hide', () => { hideEvents.push('hide'); onHideDisconnect.remove(); });
  onHideDisconnect.addEventListener('lr-close', () => { hideEvents.push('close'); });
  onHideDisconnect.addEventListener('lr-after-hide', () => { hideEvents.push('after-hide'); });
  onHideDisconnect.close('api');
  await onHideDisconnect.updateComplete;
  expect(hideEvents).to.deep.equal(['hide']);

  const onHideReopen = document.createElement('lr-command-palette') as LyraCommandPalette;
  onHideReopen.commands = [{ commandId: 'c', label: 'C' }];
  host.append(onHideReopen);
  onHideReopen.openPalette();
  await onHideReopen.updateComplete;
  let closes = 0;
  onHideReopen.addEventListener('lr-hide', () => { onHideReopen.open = true; });
  onHideReopen.addEventListener('lr-close', () => { closes += 1; });
  onHideReopen.close('api');
  await onHideReopen.updateComplete;
  expect(onHideReopen.open).to.equal(true);
  expect(closes).to.equal(0);
  onHideReopen.remove();
});

it('keeps a palette that a command or listener opened again', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);
  const reopen = (): void => { el.hide(); el.show(); };
  let runs = 0;
  const pick = async (): Promise<void> => {
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="command"]') !== null);
    el.shadowRoot!.querySelector<HTMLElement>('[part="command"]')!.click();
  };
  el.commands = [{ commandId: 'more', label: 'More', onSelect: () => {
    runs += 1;
    if (runs > 1) return;
    el.commands = [{ commandId: 'next', label: 'Next', onSelect: () => { runs += 10; } }];
    reopen();
  } }];
  el.show();
  await pick();
  expect([runs, el.open]).to.deep.equal([1, true]);
  el.addEventListener('lr-select', reopen, { once: true });
  await pick();
  expect([runs, el.open], 'the command of the earlier opening does not run').to.deep.equal([1, true]);
  await pick();
  expect([runs, el.open]).to.deep.equal([11, false]);
});
