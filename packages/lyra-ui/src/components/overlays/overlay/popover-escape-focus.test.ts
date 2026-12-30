import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-popover.js';
import '../../lr-switch.js';
import '../../lr-dropdown.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-responsive-panel.js';
import '../../lr-dialog.js';
import '../../lr-drawer.js';
import type { LyraPopover } from './popover.class.js';

afterEach(() => resetMouse());

async function pressInside(element: Element): Promise<void> {
  const box = element.getBoundingClientRect();
  expect(box.width).to.be.greaterThan(0);
  await sendMouse({ type: 'click', position: [box.left + box.width / 2, box.top + box.height / 2] });
}

for (const part of ['text', 'label'] as const) {
  it(`returns to the trigger on Escape after clicking ${part} inside a popover in a focusable ancestor`, async () => {
    const main = await fixture<HTMLElement>(html`
      <main tabindex="-1">
        <lr-popover>
          <button slot="trigger">Open</button>
          <p>Explanation</p>
          <lr-switch>Include completed tasks</lr-switch>
        </lr-popover>
      </main>
    `);
    const popover = main.querySelector<LyraPopover>('lr-popover')!;
    const trigger = main.querySelector('button')!;
    await focusByKeyboard(trigger);
    await popover.show();
    await twoFrames();
    const control = main.querySelector('lr-switch')!;
    const target = part === 'label'
      ? control.shadowRoot!.querySelector('[part~="label"]')!
      : main.querySelector('p')!;
    await pressInside(target);
    expect(popover.open).to.equal(true);
    if (part === 'label') expect(control.checked).to.equal(true);
    const recipient = document.activeElement?.localName;
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !popover.open);
    await twoFrames();
    expect(document.activeElement === trigger, `before Escape ${recipient}, after ${document.activeElement?.localName}`).to.equal(true);
  });
}

async function escapeTo(root: HTMLElement, isOpen: () => boolean, target: HTMLElement): Promise<void> {
  const spot = root.querySelector('#spot')!;
  await waitUntil(() => spot.getBoundingClientRect().width > 0);
  await twoFrames();
  await pressInside(spot);
  expect(isOpen(), 'still open after the click').to.equal(true);
  const recipient = document.activeElement?.localName;
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !isOpen(), 'closes on Escape');
  await waitUntil(() => document.activeElement === target, `returns focus from ${recipient} to ${target.id}`);
}

it('returns from a dropdown menu header to the opener', async () => {
  const root = await fixture<HTMLElement>(html`
    <main tabindex="-1">
      <lr-dropdown>
        <button id="open" slot="trigger">Actions</button>
        <lr-menu>
          <div slot="header" id="spot">Available actions</div>
          <lr-menu-item id="copy">Copy</lr-menu-item>
        </lr-menu>
      </lr-dropdown>
    </main>
  `);
  const target = root.querySelector<HTMLButtonElement>('#open')!;
  await focusByKeyboard(target);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => document.activeElement?.id === 'copy', 'first item focused');
  await escapeTo(root, () => root.querySelector('lr-dropdown')!.open, target);
});

it('returns from a submenu header to the parent item', async () => {
  const root = await fixture<HTMLElement>(html`
    <main tabindex="-1">
      <lr-menu>
        <lr-menu-item id="share">Share
          <lr-menu slot="submenu">
            <div slot="header" id="spot">Send a copy</div>
            <lr-menu-item id="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </lr-menu>
    </main>
  `);
  const target = root.querySelector('lr-menu-item')!;
  await focusByKeyboard(target);
  await target.openSubmenu('first');
  await waitUntil(() => document.activeElement?.id === 'email', 'submenu item focused');
  await escapeTo(root, () => target.submenuOpen, target);
});

it('returns from a responsive popover to its opener', async () => {
  const root = await fixture<HTMLElement>(html`
    <main tabindex="-1">
      <button id="open">Filters</button>
      <lr-responsive-panel mode="overlay" shape="popover" for="open" label="Filters">
        <input aria-label="Filter"><div id="spot">Filter the results</div>
      </lr-responsive-panel>
    </main>
  `);
  const target = root.querySelector('button')!;
  const panel = root.querySelector('lr-responsive-panel')!;
  await focusByKeyboard(target);
  await panel.show();
  await panel.updateComplete;
  const surface = panel.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
  await waitUntil(() => surface.style.left !== '' && getComputedStyle(surface).visibility === 'visible');
  expect(surface.hasAttribute('aria-modal')).to.equal(false);
  await focusByKeyboard(root.querySelector('input')!);
  await escapeTo(root, () => panel.open, target);
});

for (const tag of ['lr-dialog', 'lr-drawer'] as const) {
  it(`returns from a ${tag} body to its opener`, async () => {
    const root = await fixture<HTMLElement>(html`<main tabindex="-1"><button id="open">Open</button></main>`);
    const target = root.querySelector('button')!;
    const surface = document.createElement(tag);
    surface.label = 'Details';
    surface.innerHTML = '<button autofocus>Inside</button><div id="spot">Information</div>';
    root.append(surface);
    await surface.updateComplete;
    await focusByKeyboard(target);
    await surface.show();
    await waitUntil(() => surface.contains(document.activeElement), 'inside action focused');
    await escapeTo(root, () => surface.open, target);
  });
}

async function openedInMain(): Promise<{ main: HTMLElement; popover: LyraPopover; trigger: HTMLButtonElement }> {
  const main = await fixture<HTMLElement>(html`
    <main tabindex="-1">
      <lr-popover><button slot="trigger">Open</button><p>Explanation</p></lr-popover>
      <input aria-label="Elsewhere">
    </main>
  `);
  const popover = main.querySelector<LyraPopover>('lr-popover')!;
  const trigger = main.querySelector('button')!;
  await focusByKeyboard(trigger);
  await popover.show();
  await twoFrames();
  return { main, popover, trigger };
}

it('returns to the trigger after a second click on the same plain content', async () => {
  const { main, popover, trigger } = await openedInMain();
  await pressInside(main.querySelector('p')!);
  await pressInside(main.querySelector('p')!);
  expect(document.activeElement === main).to.equal(true);
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !popover.open);
  await twoFrames();
  expect(document.activeElement === trigger).to.equal(true);
});

it('leaves the focus on an ancestor that the application focused itself', async () => {
  const { main, popover } = await openedInMain();
  main.focus();
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !popover.open);
  await twoFrames();
  expect(document.activeElement === main).to.equal(true);
});

it('leaves the focus on a control that got it after the click', async () => {
  const { main, popover } = await openedInMain();
  await pressInside(main.querySelector('p')!);
  main.querySelector('input')!.focus();
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !popover.open);
  await twoFrames();
  expect(document.activeElement?.localName).to.equal('input');
});
