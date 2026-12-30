import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-button.js';
import '../../lr-dropdown.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';
import type { LyraDropdown } from './dropdown.class.js';
import type { LyraPopover } from './popover.class.js';
import type { LyraTooltip } from './tooltip.class.js';

const FIELDS = ['hasAttribute', 'localName', 'nodeType', 'ownerDocument', 'isConnected'];

function shadowedForm(): HTMLFormElement {
  const form = document.createElement('form');
  for (const name of FIELDS) {
    const field = document.createElement('input');
    // Set through the attribute: the element is not in the form yet, so nothing is hidden here.
    field.setAttribute('name', name);
    form.append(field);
  }
  const text = document.createElement('p');
  text.textContent = 'Text';
  form.append(text);
  return form;
}

/** The parts of a press that the overlays listen to. */
function press(target: Element): void {
  target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, button: 0 }));
  target.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, button: 0 }));
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
}

const markup = (tag: string): string => `<${tag} style="--lr-transition-fast: 0ms; --lr-duration-base: 0ms">
  <button slot="trigger">Open</button><button class="inside">Inside</button></${tag}>`;

afterEach(async () => { await resetMouse(); });

for (const tag of ['lr-popover', 'lr-dropdown'] as const) {
  it(`${tag}: a press inside a form whose fields are named like DOM members`, async () => {
    const page = await fixture<HTMLElement>(`<div>${markup(tag)}</div>`);
    const el = page.querySelector<LyraPopover>(tag)!;
    const form = shadowedForm();
    page.append(form);
    const text = form.lastElementChild!;
    await el.show();
    press(text);
    expect(el.open, 'an outside form closes it').to.equal(false);
    el.interactionBoundary = form;
    await el.show();
    press(text);
    expect(el.open, 'a form as boundary keeps it open').to.equal(true);
    await el.hide();

    el.querySelector('[slot="trigger"]')!.remove();
    await nextFrame();
    el.interactionBoundary = null;
    el.forElement = form;
    await el.updateComplete;
    press(text);
    expect(el.open, 'a form as owner opens it').to.equal(true);
    await el.hide();
  });

  it(`${tag}: presses inside a closed application root`, async () => {
    const outer = await fixture<HTMLElement>('<div></div>');
    const root = outer.attachShadow({ mode: 'closed' });
    root.innerHTML = `${markup(tag)}<button id="sibling">Sibling</button>`;
    const el = root.querySelector<LyraPopover>(tag)!;
    await el.updateComplete;
    await nextFrame();
    await el.show();
    el.querySelector('.inside')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    expect(el.open, 'inside').to.equal(true);
    press(el.querySelector('[slot="trigger"]')!);
    expect(el.open, 'the trigger closes it and does not open it again').to.equal(false);
    await el.updateComplete;
    await el.show();
    const sibling = root.querySelector<HTMLButtonElement>('#sibling')!;
    sibling.focus();
    press(sibling);
    await el.updateComplete;
    expect([el.open, root.activeElement === sibling], 'a control beside it keeps the focus').to.deep.equal([false, true]);
  });
}

it('lets the last write of a listener decide before the first render, as it does afterwards', () => {
  const rows: [method: 'show' | 'hide', write: boolean, prevent: boolean, open: boolean][] = [
    ['show', true, false, true], ['show', false, false, false], ['show', true, true, false],
    ['hide', false, false, false], ['hide', true, false, true], ['hide', false, true, true],
  ];
  for (const tag of ['lr-popover', 'lr-dropdown', 'lr-tooltip'] as const) {
    for (const [method, write, prevent, open] of rows) {
      const el = document.createElement(tag) as LyraPopover | LyraTooltip;
      if (method === 'hide') el.open = true;
      let events = 0;
      el.addEventListener(`lr-${method}`, (event) => {
        events += 1;
        el.open = write;
        if (prevent) event.preventDefault();
      });
      void el[method]();
      expect([el.open, events], `${tag} ${method} write=${write} prevent=${prevent}`).to.deep.equal([open, 1]);
    }
  }
});

it('opens a shared hover card for the row that the keyboard reached, and leaves it closed after Escape', async () => {
  const page = await fixture<HTMLElement>(html`<div>
    <ul><li tabindex="0">Alpha</li><li tabindex="0">Beta</li></ul>
    <lr-popover trigger="hover-card" style="--lr-duration-base: 0ms"><span>Card</span></lr-popover>
  </div>`);
  const el = page.querySelector('lr-popover')!;
  const [alpha, beta] = [...page.querySelectorAll('li')];
  page.querySelector('ul')!.addEventListener('focusin', (event) => { el.forElement = event.target as HTMLElement; });
  await focusByKeyboard(alpha!);
  await waitUntil(() => el.open, 'keyboard focus opens the card');
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !el.open);
  await nextFrame();
  await nextFrame();
  expect(el.open).to.equal(false);
  await focusAfterPointer(beta!);
  await el.updateComplete;
  // wait-reason: a wrong opening would come after a zero delay timer.
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  expect([el.open, el.forElement === beta]).to.deep.equal([false, true]);
  beta!.blur();
});

it('returns the focus on Escape from the inside of its anchor and of its boundary', async () => {
  const page = await fixture<HTMLElement>(html`<div>
    <lr-button id="anchor">Anchor</lr-button>
    <div id="boundary"><button>Tool</button></div>
    <button id="target">Target</button>
    <lr-popover style="--lr-duration-base: 0ms"><p>Details</p></lr-popover>
  </div>`);
  const el = page.querySelector('lr-popover')!;
  const target = page.querySelector<HTMLElement>('#target')!;
  el.anchor = page.querySelector('#anchor');
  el.interactionBoundary = page.querySelector('#boundary');
  el.returnFocusTo = target;
  for (const origin of page.querySelectorAll<HTMLElement>('#anchor, #boundary button')) {
    await el.show();
    origin.focus();
    expect(document.activeElement === origin).to.equal(true);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !el.open);
    await el.updateComplete;
    expect(document.activeElement?.id, origin.localName).to.equal('target');
  }
});

it('leaves the focus on the control of the trigger that has it when Escape closes, unless a target is set', async () => {
  for (const trigger of ['hover-card', 'hover focus']) {
    const page = await fixture<HTMLElement>(`<div>
      <ul><li id="row"><button id="a">A</button><button id="b">B</button></li></ul><button id="target">Target</button>
      <lr-popover for="row" trigger="${trigger}" style="--lr-duration-base: 0ms"><p>Details</p></lr-popover>
    </div>`);
    const el = page.querySelector('lr-popover')!;
    await el.updateComplete;
    for (const expected of ['b', 'target']) {
      if (expected === 'target') el.returnFocusTo = page.querySelector<HTMLElement>('#target');
      await focusByKeyboard(page.querySelector<HTMLElement>('#a')!);
      await waitUntil(() => el.open, `${trigger} opens`);
      await focusByKeyboard(page.querySelector<HTMLElement>('#b')!);
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !el.open);
      await el.updateComplete;
      expect(document.activeElement?.id, `${trigger} ${expected}`).to.equal(expected);
    }
    page.remove();
  }
});

it('does not reopen a dismissed hover card that moves while its owner keeps the keyboard focus', async () => {
  const page = await fixture<HTMLElement>(html`<div>
    <button id="a">A</button><button id="b">B</button><section></section>
    <lr-popover trigger="hover-card" style="--lr-duration-base: 0ms"><span>Card</span></lr-popover>
  </div>`);
  const el = page.querySelector('lr-popover')!;
  const row = page.querySelector<HTMLElement>('#a')!;
  el.forElement = row;
  await el.updateComplete;
  await focusByKeyboard(row);
  await waitUntil(() => el.open);
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !el.open);
  await el.updateComplete;
  page.querySelector('section')!.append(el);
  // wait-reason: a wrong opening would come after a zero delay timer.
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  expect([el.open, document.activeElement === row]).to.deep.equal([false, true]);
  // Another owner that has the focus still opens it, also when it was assigned while detached.
  const other = page.querySelector<HTMLElement>('#b')!;
  el.remove();
  await focusByKeyboard(other);
  el.forElement = other;
  page.append(el);
  await waitUntil(() => el.open, 'the new owner opens it');
});

it('uses the hide() option it was called with', async () => {
  const el = await fixture<LyraPopover>(markup('lr-popover'));
  await el.show();
  el.querySelector<HTMLElement>('.inside')!.focus();
  const options = { focusTrigger: true };
  el.addEventListener('lr-hide', () => { options.focusTrigger = false; }, { once: true });
  await el.hide(options);
  expect(document.activeElement?.getAttribute('slot')).to.equal('trigger');
});

it('opens a dropdown with the arrow keys without a defined menu, and not at all in manual mode', async () => {
  const el = await fixture<LyraDropdown>(markup('lr-dropdown'));
  const arrow = (): boolean => {
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true });
    el.querySelector('[slot="trigger"]')!.dispatchEvent(event);
    return event.defaultPrevented;
  };
  el.trigger = 'manual';
  expect([arrow(), el.open]).to.deep.equal([false, false]);
  el.trigger = 'click';
  // What an `lr-menu` that is not defined in this registry looks like.
  Object.defineProperty(el.getMenu()!, 'focusContained', { configurable: true, value: undefined });
  expect([arrow(), el.open]).to.deep.equal([true, true]);
  await el.hide();
});

it('follows an empty aria-label that is set and removed on a tooltip', async () => {
  const el = await fixture<LyraTooltip>(html`<lr-tooltip label-mode="label" content="Save"><button>x</button></lr-tooltip>`);
  const name = (): string => el.querySelector('[data-lyra-tooltip-description]')!.textContent!;
  expect(name()).to.equal('Save');
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(name()).to.equal('');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(name()).to.equal('Save');
});

it('follows tooltip content and a wrapped trigger that are defined late', async () => {
  const page = await fixture<HTMLElement>(html`<div>
    <lr-tooltip label-mode="label" manual><test-late-content></test-late-content><button slot="trigger">x</button></lr-tooltip>
    <lr-popover><span slot="trigger"><test-late-trigger></test-late-trigger></span><p>Details</p></lr-popover>
  </div>`);
  // wait-reason: longer than the frames in which an open tooltip looks for a shadow root.
  await new Promise((resolve) => { setTimeout(resolve, 150); });
  for (const [name, content] of [['test-late-content', 'Late text'], ['test-late-trigger', '<button>Late</button>']] as const) {
    customElements.define(name, class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).innerHTML = content;
      }
    });
  }
  await waitUntil(() => page.querySelector('[data-lyra-tooltip-description]')!.textContent === 'Late text', 'content');
  const button = page.querySelector('test-late-trigger')!.shadowRoot!.querySelector('button')!;
  await waitUntil(() => button.getAttribute('aria-expanded') === 'false', 'trigger');
});

it('keeps the focus ring of a hovered close button visible in forced colors', async () => {
  const el = await fixture<LyraPopover>(html`<lr-popover closable><button slot="trigger">Open</button><p>Details</p></lr-popover>`);
  await el.show();
  if (!(await enterForcedColors())) return;
  try {
    const close = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
    await focusByKeyboard(close, document.body);
    await hoverUntilMatched(close, 'the pointer is on the close button');
    const style = getComputedStyle(close);
    expect(close.matches(':focus-visible')).to.equal(true);
    expect(style.outlineColor).to.not.equal(style.backgroundColor);
  } finally {
    await setForcedColors('none');
  }
});

for (const tag of ['lr-popover', 'lr-dropdown', 'lr-tooltip'] as const) {
  it(`${tag} stays visible when reopened after hide() returns before first render`, async () => {
    const root = await fixture<HTMLElement>(html`<div><button>Options</button></div>`);
    const el = document.createElement(tag);
    el.anchor = root.querySelector('button')!;
    el.setAttribute('trigger', 'manual');
    el.textContent = 'Options';
    const events: string[] = [];
    for (const type of ['lr-after-hide', 'lr-after-show']) {
      root.addEventListener(type, () => events.push(type));
    }
    root.append(el);
    el.open = true;
    const hiding = el.hide();
    el.open = true;
    await hiding;
    await waitUntil(() => events.length > 0);
    expect(events).to.deep.equal(['lr-after-show']);
    expect(el.open).to.equal(true);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!.hidden).to.equal(false);
  });
}
