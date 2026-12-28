import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { activateOverlayStack } from './overlay-stack.js';
import { activatePassiveOverlay, type PassiveOverlayHandle } from './passive-overlay.js';

const stackIndex = (host: HTMLElement): number => Number(host.style.getPropertyValue('--lr-overlay-stack-index'));

async function popup(): Promise<{ host: HTMLElement; panel: HTMLElement; inside: HTMLButtonElement }> {
  const host = await fixture<HTMLElement>(html`<section><div tabindex="-1"><button>In</button><button>Last</button></div></section>`);
  return { host, panel: host.querySelector('div')!, inside: host.querySelector('button')! };
}

/** A tooltip host that opens its passive popup and records Escape. */
async function tooltip(): Promise<{ host: HTMLElement; handle: PassiveOverlayHandle; escapes: () => number }> {
  const host = await fixture<HTMLElement>(html`<span><i inert>Text</i></span>`);
  let count = 0;
  const handle = activatePassiveOverlay({ host, panel: () => host.querySelector('i'), onEscape: () => { count += 1; } });
  return { host, handle, escapes: () => count };
}

// First in the file: no overlay that can hold the focus has opened on this page yet.
it('gives Escape to the topmost of two passive popups and leaves Tab and the focus alone', async () => {
  const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
  outside.focus();
  const lower = await tooltip();
  const upper = await tooltip();
  expect(stackIndex(upper.host)).to.be.greaterThan(stackIndex(lower.host));
  expect(upper.host.getAttribute('data-lr-open-overlay-descendant')).to.equal('open');
  const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  outside.dispatchEvent(tab);
  expect(tab.defaultPrevented).to.equal(false);
  await sendKeys({ press: 'Escape' });
  expect([lower.escapes(), upper.escapes()]).to.deep.equal([0, 1]);

  upper.handle.deactivate({ restoreFocus: false });
  expect(upper.handle.isActive()).to.equal(false);
  expect(lower.handle.isTopmost()).to.equal(true);
  expect(upper.host.hasAttribute('data-lr-open-overlay-descendant')).to.equal(false);
  expect(stackIndex(upper.host)).to.equal(0);
  lower.handle.deactivate();
  expect(document.activeElement === outside).to.equal(true);
});

it('replaces the open popup of the same host and leaves the stack while suspended', async () => {
  const { host, handle, escapes } = await tooltip();
  const second = activatePassiveOverlay({ host, panel: () => host.querySelector('i'), onEscape: () => undefined });
  expect(handle.isActive()).to.equal(false);
  second.suspend();
  expect(second.isTopmost()).to.equal(false);
  expect(stackIndex(host)).to.equal(0);
  second.resume();
  expect(second.isTopmost()).to.equal(true);
  second.suspend();
  host.remove();
  await nextFrame();
  expect(second.isActive()).to.equal(false);
  expect(escapes()).to.equal(0);
});

it('leaves the press that closes a popup, and the focus, to the overlay below', async () => {
  const opener = await fixture<HTMLButtonElement>(html`<button>Opener</button>`);
  const outside = await fixture<HTMLElement>(html`<p>Outside</p>`);
  opener.focus();
  const { host, panel } = await popup();
  let backdrops = 0;
  const modal = activateOverlayStack({
    host, panel: () => panel, onEscape: () => undefined, onBackdrop: () => { backdrops += 1; }, modal: true, trapFocus: true,
  });
  modal.focusInitial();
  const pressed = await tooltip();
  outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, button: 0 }));
  pressed.handle.deactivate();
  expect([modal.dismissBackdrop(), backdrops]).to.deep.equal([true, 1]);
  outside.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, button: 0 }));
  const above = await tooltip();
  modal.deactivate();
  expect(document.activeElement === opener).to.equal(true);
  above.handle.deactivate({ restoreFocus: false });
});

it('shares the stack with an overlay that opens later and traps the focus', async () => {
  const passive = await tooltip();
  const { host, panel, inside } = await popup();
  let backdrops = 0;
  const modal = activateOverlayStack({
    host, panel: () => panel, onEscape: () => undefined, onBackdrop: () => { backdrops += 1; }, modal: true, trapFocus: true,
  });
  modal.focusInitial();
  expect(document.activeElement === inside).to.equal(true);
  expect(stackIndex(host)).to.be.greaterThan(stackIndex(passive.host));

  const above = await tooltip();
  expect(modal.isTopmost()).to.equal(false);
  await sendKeys({ press: 'Shift+Tab' });
  expect(document.activeElement?.textContent).to.equal('Last');
  (document.activeElement as HTMLElement).blur();
  await fixture<HTMLButtonElement>(html`<button>Elsewhere</button>`).then((button) => { button.focus(); });
  // The trap below takes the focus back once the passive popup above it is gone.
  above.handle.deactivate({ restoreFocus: false });
  expect(panel.contains(document.activeElement)).to.equal(true);
  expect(modal.dismissBackdrop()).to.equal(true);
  expect(backdrops).to.equal(1);
  modal.deactivate({ restoreFocus: false });
  expect(passive.handle.isTopmost()).to.equal(true);
  passive.handle.deactivate({ restoreFocus: false });
});
