import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraTooltip } from './tooltip.class.js';
import '../../lr-tooltip.js';

const settle = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

function popupOf(el: LyraTooltip): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
}

afterEach(async () => {
  await resetMouse();
});

describe('content wrapping independent of the trigger context', () => {
  it('wraps prose inside the bubble when the tooltip sits in a nowrap table header', async () => {
    const prose = 'This column reports the energy produced over the selected period, net of losses. '.repeat(4);
    const longWord = 'Supercalifragilisticexpialidocious'.repeat(4);
    const table = await fixture<HTMLTableElement>(html`
      <table style="margin:120px 40px">
        <thead>
          <tr>
            <th style="white-space: nowrap">
              <lr-tooltip manual open placement="bottom">
                <button slot="trigger">Energy</button>
                <span>${prose} ${longWord}</span>
              </lr-tooltip>
            </th>
          </tr>
        </thead>
      </table>
    `);
    const el = table.querySelector<LyraTooltip>('lr-tooltip')!;
    const popup = popupOf(el);
    await waitUntil(() => !popup.hasAttribute('data-hidden'), 'tooltip is positioned');
    const content = el.querySelector('span:not([slot])')!;
    const popupRect = popup.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(content);
    const textRect = range.getBoundingClientRect();
    expect(getComputedStyle(popup).whiteSpace).to.equal('normal');
    expect(popupRect.width, 'bubble respects its maximum inline size').to.be.at.most(321);
    expect(textRect.right, 'text stays inside the bubble (end edge)').to.be.at.most(popupRect.right + 1);
    expect(textRect.left, 'text stays inside the bubble (start edge)').to.be.at.least(popupRect.left - 1);
    expect(textRect.height, 'prose wraps onto several lines').to.be.greaterThan(40);
    // The trigger keeps the header's own nowrap layout.
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    expect(getComputedStyle(trigger).whiteSpace).to.equal('nowrap');
  });

  it('lets a consumer opt the bubble back into preserved line breaks through the popup part', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <style>.pre::part(popup) { white-space: pre-line; }</style>
        <lr-tooltip class="pre" manual open content=${'One\nTwo'}><button>Help</button></lr-tooltip>
      </div>
    `);
    const el = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
    await el.updateComplete;
    expect(getComputedStyle(popupOf(el)).whiteSpace).to.equal('pre-line');
  });
});

describe('touch activation of a hover + click tooltip', () => {
  /** The event order a touch tap produces: pointer events first, then the compatibility mouse
   *  events (`mouseenter` included), then `click`. */
  function tap(trigger: HTMLElement, hovered: boolean): void {
    trigger.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, composed: true }));
    trigger.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', bubbles: true, composed: true }));
    if (!hovered) trigger.dispatchEvent(new MouseEvent('mouseenter'));
    trigger.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  }

  for (const showDelay of [0, 150]) {
    it(`opens once and stays open after one tap with show-delay=${showDelay}`, async () => {
      const el = await fixture<LyraTooltip>(html`
        <lr-tooltip trigger="hover focus click" show-delay=${showDelay} hide-delay="350" content="Help text">
          <button slot="trigger">?</button>
        </lr-tooltip>
      `);
      const trigger = el.querySelector<HTMLButtonElement>('button')!;
      const shows: Event[] = [];
      const hides: Event[] = [];
      el.addEventListener('lr-show', (event) => shows.push(event));
      el.addEventListener('lr-hide', (event) => hides.push(event));
      tap(trigger, false);
      expect(el.open, 'open right after the tap').to.be.true;
      await settle(showDelay + 450);
      expect(el.open, 'still open after both delays elapsed').to.be.true;
      expect(shows.length).to.equal(1);
      expect(hides.length).to.equal(0);

      // A second tap on the already-open trigger dismisses it.
      tap(trigger, true);
      expect(el.open, 'second tap closes').to.be.false;
    });
  }

  it('keeps the mouse click toggle unchanged', async () => {
    const el = await fixture<LyraTooltip>(html`
      <lr-tooltip trigger="click" content="Help text"><button slot="trigger">?</button></lr-tooltip>
    `);
    const trigger = el.querySelector<HTMLButtonElement>('button')!;
    trigger.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true, composed: true }));
    trigger.click();
    expect(el.open).to.be.true;
    trigger.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true, composed: true }));
    trigger.click();
    expect(el.open).to.be.false;
  });

  it('forgets a cancelled touch so a later keyboard click toggles normally', async () => {
    const el = await fixture<LyraTooltip>(html`
      <lr-tooltip trigger="click" content="Help text"><button slot="trigger">?</button></lr-tooltip>
    `);
    const trigger = el.querySelector<HTMLButtonElement>('button')!;
    await el.show();
    trigger.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, composed: true }));
    trigger.dispatchEvent(new PointerEvent('pointercancel', { pointerType: 'touch', bubbles: true, composed: true }));
    await el.hide();
    trigger.click();
    expect(el.open).to.be.true;
    trigger.click();
    expect(el.open).to.be.false;
  });
});

describe('hoverable plain-text content', () => {
  async function hoverOpened(): Promise<{ el: LyraTooltip; trigger: HTMLButtonElement; popup: HTMLElement }> {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="padding:120px">
        <lr-tooltip trigger="hover" show-delay="0" hide-delay="300" placement="bottom" distance="8"
          content="Plain help text that a reader may want to hover while reading">
          <button slot="trigger">Help</button>
        </lr-tooltip>
      </div>
    `);
    const el = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
    const trigger = el.querySelector<HTMLButtonElement>('button')!;
    const popup = popupOf(el);
    const shown = oneEvent(el, 'lr-after-show');
    await hoverUntilMatched(trigger, 'trigger is hovered');
    await shown;
    // Cross the distance gap first, then land on the bubble, as a real pointer does.
    const triggerRect = trigger.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();
    const x = Math.round(triggerRect.left + triggerRect.width / 2);
    await sendMouse({ type: 'move', position: [x, Math.round((triggerRect.bottom + popupRect.top) / 2)] });
    await sendMouse({ type: 'move', position: [Math.round(popupRect.left + popupRect.width / 2), Math.round(popupRect.top + popupRect.height / 2)] });
    await waitUntil(() => popup.matches(':hover'), 'bubble is hovered');
    return { el, trigger, popup };
  }

  it('stays open while the pointer rests on the bubble past the hide delay', async () => {
    const { el } = await hoverOpened();
    // wait-reason: proving the tooltip stays open needs real time past its hide delay
    await settle(500);
    expect(el.open).to.be.true;
  });

  it('closes once the pointer leaves both the trigger and the bubble', async () => {
    const { el } = await hoverOpened();
    await sendMouse({ type: 'move', position: [5, 5] });
    await waitUntil(() => !el.open, 'closes after leaving the bubble');
  });

  it('stays open when the pointer returns from the bubble to the trigger', async () => {
    const { el, trigger } = await hoverOpened();
    const rect = trigger.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
    await waitUntil(() => trigger.matches(':hover'), 'trigger is hovered again');
    // wait-reason: proving the tooltip stays open needs real time past its hide delay
    await settle(450);
    expect(el.open).to.be.true;
  });

  it('still closes on Escape while the pointer is over the bubble', async () => {
    const { el } = await hoverOpened();
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !el.open, 'Escape closes');
  });
});

it('keeps click-opened interactive content available when the pointer leaves and returns Escape focus to its trigger', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="padding:80px">
    <lr-tooltip trigger="click" placement="bottom" hide-delay="0">
      <button slot="trigger">Help</button>
      <button>Read instructions</button>
    </lr-tooltip>
  </div>`);
  const el = wrapper.querySelector<LyraTooltip>('lr-tooltip')!;
  const trigger = el.querySelector<HTMLButtonElement>('[slot="trigger"]')!;
  const action = el.querySelector<HTMLButtonElement>('button:not([slot])')!;
  const shown = oneEvent(el, 'lr-after-show');
  trigger.click();
  await shown;
  await hoverUntilMatched(action, 'the pointer reached the action');
  await sendMouse({ type: 'move', position: [1, 1] });
  await waitUntil(() => !popupOf(el).matches(':hover'), 'the pointer left the popup');
  expect(el.open).to.equal(true);
  await focusByKeyboard(action, wrapper);
  expect(document.activeElement === action).to.equal(true);
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !el.open, 'Escape closes the click-opened tooltip');
  expect(document.activeElement === trigger).to.equal(true);
});

it('guards disconnected overlay registration, hide-reentry focus, viewless delays, hovered for-retargeting, pending show retention, and closing click-tooltip focus', async () => {
  // 1. Disconnected tooltip showAt() does not register on document's overlay stack (L676).
  const detached = await fixture<LyraTooltip>(html`<lr-tooltip content="Tip"></lr-tooltip>`);
  detached.remove();
  detached.open = true;
  detached.showAt({ x: 40, y: 40, width: 10, height: 10 });
  let detachedHides = 0;
  detached.addEventListener('lr-hide', () => { detachedHides += 1; });
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(detached.open).to.equal(true);
  expect(detachedHides).to.equal(0);

  // 2. Focusing an interactive popup inside lr-hide does not supersede and abort hide() (L958).
  const hideReentry = await fixture<LyraTooltip>(html`
    <lr-tooltip trigger="hover focus">
      <button slot="trigger" type="button">Trigger</button>
      <button id="act" type="button">Act</button>
    </lr-tooltip>
  `);
  await hideReentry.show();
  const act = hideReentry.querySelector<HTMLButtonElement>('#act')!;
  hideReentry.addEventListener('lr-hide', () => { act.focus(); }, { once: true });
  await hideReentry.hide();
  expect(hideReentry.open).to.equal(false);

  // 3. Mouseenter on a tooltip adopted into a viewless document reads delay fallback cleanly (L992).
  const inertDoc = document.implementation.createHTMLDocument('detached');
  const viewless = await fixture<LyraTooltip>(html`<lr-tooltip trigger="hover" content="Tip"><button slot="trigger" type="button">T</button></lr-tooltip>`);
  inertDoc.body.append(inertDoc.adoptNode(viewless));
  viewless.querySelector('button')!.dispatchEvent(new MouseEvent('mouseenter'));
  expect(viewless.open).to.equal(false);

  // 4. Retargeting `for` onto an already-hovered trigger keeps a pointer-opened tooltip open (L1039).
  const retargetWrap = await fixture<HTMLDivElement>(html`
    <div style="display:flex;gap:16px;padding:40px">
      <button id="btn-a" type="button">A</button>
      <button id="btn-b" type="button">B</button>
      <lr-tooltip for="btn-a" show-delay="0" hide-delay="2000" content="Tip"></lr-tooltip>
    </div>
  `);
  const btnA = retargetWrap.querySelector<HTMLButtonElement>('#btn-a')!;
  const btnB = retargetWrap.querySelector<HTMLButtonElement>('#btn-b')!;
  const retarget = retargetWrap.querySelector<LyraTooltip>('lr-tooltip')!;
  await hoverUntilMatched(btnA, 'hovered btnA');
  await waitUntil(() => retarget.open, 'opened on btnA');
  await hoverUntilMatched(btnB, 'hovered btnB');
  retarget.for = 'btn-b';
  await retarget.updateComplete;
  expect(retarget.open).to.equal(true);
  await retarget.hide();
  await resetMouse();

  // 5. Pending delayed show survives trigger narrowing when held by hover or focus, and drops when trigger no longer matches (L1048-1049).
  const pendingWrap = await fixture<HTMLDivElement>(html`
    <div style="padding:40px">
      <lr-tooltip trigger="hover focus" show-delay="60" content="Tip">
        <button slot="trigger" type="button">Trigger</button>
      </lr-tooltip>
    </div>
  `);
  const pendingTip = pendingWrap.querySelector<LyraTooltip>('lr-tooltip')!;
  const pendingBtn = pendingTip.querySelector<HTMLButtonElement>('button')!;
  await hoverUntilMatched(pendingBtn, 'hover starts delayed show');
  pendingTip.trigger = 'hover';
  await pendingTip.updateComplete;
  await waitUntil(() => pendingTip.open, 'hover-held pending show opened');
  await pendingTip.hide();
  await resetMouse();

  pendingTip.trigger = 'hover focus';
  await pendingTip.updateComplete;
  await focusByKeyboard(pendingBtn, pendingWrap);
  pendingTip.trigger = 'hover';
  await pendingTip.updateComplete;
  // wait-reason: confirm the 60ms show delay was cancelled after removing focus trigger
  await settle(100);
  expect(pendingTip.open).to.equal(false);

  pendingBtn.blur();
  pendingTip.trigger = 'hover focus';
  await pendingTip.updateComplete;
  await focusByKeyboard(pendingBtn, pendingWrap);
  pendingTip.trigger = 'focus';
  await pendingTip.updateComplete;
  await waitUntil(() => pendingTip.open, 'focus-held pending show opened');
  await pendingTip.hide();

  // 6. Focusing interactive content inside a closing trigger="click" tooltip does not reopen it (L1143).
  const closingClick = await fixture<LyraTooltip>(html`
    <lr-tooltip data-lr-theme-scope trigger="click" style="--lr-transition-fast: 120ms">
      <button slot="trigger" type="button">Trigger</button>
      <button id="click-act" type="button">Act</button>
    </lr-tooltip>
  `);
  await closingClick.show();
  const clickAct = closingClick.querySelector<HTMLButtonElement>('#click-act')!;
  const hiding = closingClick.hide();
  await closingClick.updateComplete;
  clickAct.focus();
  await hiding;
  expect(closingClick.open).to.equal(false);
});
