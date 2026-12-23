import { aTimeout, expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraHelp } from './help.class.js';
import type { LyraPopover } from '../../lr-popover.js';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-help.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

function parts(el: LyraHelp) {
  const popover = el.shadowRoot!.querySelector<LyraPopover>('[part~="popover"]')!;
  const trigger = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part~="trigger"]')!;
  const control = (): HTMLButtonElement => trigger.shadowRoot!.querySelector('button')!;
  return { popover, trigger, control };
}

async function settle(el: LyraHelp): Promise<LyraHelp> {
  await el.updateComplete;
  const { popover, trigger } = parts(el);
  await Promise.all([popover.updateComplete, trigger.updateComplete]);
  return el;
}

/** `mouseenter`/`mouseleave` do not bubble, so a synthetic one goes to the exact node the popover
 *  listens on (the trigger host). Real-pointer behaviour is covered separately below. */
const enter = (node: Element): void => {
  node.dispatchEvent(new MouseEvent('mouseenter', { composed: true }));
};
const leave = (node: Element, relatedTarget: Element | null = null): void => {
  node.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget, composed: true }));
};

describe('lr-help trigger, delays, hover bridge and group', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('keeps the click-and-keyboard-focus default when trigger is never authored', async () => {
    const el = await settle(await fixture<LyraHelp>(html`<lr-help>Body</lr-help>`));
    const { popover, trigger } = parts(el);
    expect(el.trigger).to.equal('click focus');
    expect(popover.trigger).to.equal('click focus');
    expect(el.showDelay).to.equal(0);
    expect(el.hideDelay).to.equal(0);
    expect(el.hoverBridge).to.equal(false);
    expect(el.group).to.equal('');
    expect(popover.hoverBridge).to.equal(false);
    expect(popover.group).to.equal('');
    for (const name of ['trigger', 'show-delay', 'hide-delay', 'hover-bridge', 'group']) {
      expect(el.hasAttribute(name), `${name} default is not reflected onto the host`).to.equal(false);
    }
    enter(trigger);
    await nextFrame();
    await nextFrame();
    expect(popover.open, 'hover does not open the default help').to.equal(false);
  });

  it('forwards trigger, show-delay, hide-delay, hover-bridge and group to its popover', async () => {
    const el = await settle(
      await fixture<LyraHelp>(
        html`<lr-help trigger="hover focus click" show-delay="40" hide-delay="120" hover-bridge group="metric">Body</lr-help>`
      )
    );
    const { popover } = parts(el);
    expect(popover.trigger).to.equal('hover focus click');
    expect(popover.showDelay).to.equal(40);
    expect(popover.hideDelay).to.equal(120);
    expect(popover.hoverBridge).to.equal(true);
    expect(popover.group).to.equal('metric');
    el.trigger = 'click';
    el.hoverBridge = false;
    el.group = '';
    await settle(el);
    expect(popover.trigger).to.equal('click');
    expect(popover.hoverBridge).to.equal(false);
    expect(popover.group).to.equal('');
  });

  it('keeps blank delay attributes at their zero default', async () => {
    const el = await settle(await fixture<LyraHelp>(html`<lr-help trigger="hover" show-delay="" hide-delay=" ">Body</lr-help>`));
    expect(el.showDelay).to.equal(0);
    expect(el.hideDelay).to.equal(0);
  });

  it('opens on hover after the show delay and closes after the hide delay', async () => {
    const el = await settle(
      await fixture<LyraHelp>(html`<lr-help trigger="hover focus click" show-delay="30" hide-delay="30">Body</lr-help>`)
    );
    const { popover, trigger } = parts(el);
    enter(trigger);
    expect(popover.open, 'the show delay defers the reveal').to.equal(false);
    await waitUntil(() => popover.open, 'hover reveals the explanation');
    leave(trigger);
    expect(popover.open, 'the hide delay keeps it open briefly').to.equal(true);
    await waitUntil(() => !popover.open, 'leaving the trigger closes it');
  });

  it('keeps the bubble open while a real pointer travels across the hover bridge onto it', async () => {
    const el = await settle(
      await fixture<LyraHelp>(
        html`<div style="padding: 6rem"><lr-help trigger="hover focus click" hover-bridge hide-delay="60" placement="bottom"
          ><p>A long explanation the pointer moves onto.</p></lr-help
        ></div>`
      ).then((wrapper) => wrapper.querySelector<LyraHelp>('lr-help')!)
    );
    const { popover, trigger } = parts(el);
    // The popup reaches its final place only once it has been positioned and shown.
    const shown = oneEvent(popover, 'lr-after-show');
    await hoverUntilMatched(trigger, 'pointer reaches the trigger');
    await shown;
    const popup = popover.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    await waitUntil(() => popover.shadowRoot!.querySelector('[part~="hover-bridge"]') !== null, 'bridge renders while open');
    // Travel from the trigger over the bridge onto the bubble without leaving both, as a real
    // pointer does; resetting the mouse first would start the hide delay away from either.
    const triggerRect = trigger.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();
    const x = Math.round(triggerRect.left + triggerRect.width / 2);
    await sendMouse({ type: 'move', position: [x, Math.round((triggerRect.bottom + popupRect.top) / 2)] });
    await sendMouse({ type: 'move', position: [Math.round(popupRect.left + popupRect.width / 2), Math.round(popupRect.top + popupRect.height / 2)] });
    await waitUntil(() => popup.matches(':hover'), 'pointer reaches the popup');
    // wait-reason: outlast the 60 ms hide delay with margin; a bubble the pointer reached stays open.
    await aTimeout(150);
    expect(popover.open, 'the bubble stays open under the pointer').to.equal(true);
  });

  it('closes another member of the same group when one opens', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-help group="metric" trigger="hover focus click">First</lr-help>
      <lr-help group="metric" trigger="hover focus click">Second</lr-help>
    </div>`);
    const [first, second] = [...wrapper.querySelectorAll<LyraHelp>('lr-help')];
    await Promise.all([settle(first!), settle(second!)]);
    parts(first!).control().click();
    await waitUntil(() => parts(first!).popover.open, 'first opens');
    parts(second!).control().click();
    await waitUntil(() => parts(second!).popover.open, 'second opens');
    await waitUntil(() => !parts(first!).popover.open, 'the group closes the first');
  });

  it('opens once per touch tap: the tap that hovered it open pins it rather than toggling it closed', async () => {
    const el = await settle(await fixture<LyraHelp>(html`<lr-help trigger="hover focus click">Body</lr-help>`));
    const { popover, trigger, control } = parts(el);
    // A touch tap delivers pointerdown, compatibility mouseenter, then click.
    control().dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, composed: true }));
    enter(trigger);
    control().click();
    await settlePointer();
    expect(popover.open, 'one tap leaves it open').to.equal(true);
    leave(trigger);
    await settlePointer();
    expect(popover.open, 'the tap pinned it, so the compatibility leave does not close it').to.equal(true);
    control().dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, composed: true }));
    enter(trigger);
    control().click();
    await waitUntil(() => !popover.open, 'a second tap closes it');
  });

  it('with hover enabled still opens on keyboard focus only, and Escape closes it on the trigger', async () => {
    const el = await settle(await fixture<LyraHelp>(html`<lr-help trigger="hover focus click">Body</lr-help>`));
    const { popover, control } = parts(el);
    await focusAfterPointer(control());
    await settlePointer();
    expect(popover.open, 'pointer focus does not open').to.equal(false);
    control().blur();
    await focusByKeyboard(control());
    await waitUntil(() => popover.open, 'keyboard focus opens');
    const hidden = oneEvent(popover, 'lr-after-hide');
    await sendKeys({ press: 'Escape' });
    await hidden;
    expect(el.shadowRoot!.activeElement === parts(el).trigger).to.equal(true);
  });

  it('opens from hover under RTL and stays accessible while open', async () => {
    const el = await settle(await fixture<LyraHelp>(html`<lr-help dir="rtl" trigger="hover">Body</lr-help>`));
    const { popover, trigger } = parts(el);
    // axe reads blended colours while the popup is still fading in.
    const shown = oneEvent(popover, 'lr-after-show');
    enter(trigger);
    await shown;
    expect(popover.open, 'hover opens under RTL').to.equal(true);
    await expect(el).to.be.accessible();
  });
});
