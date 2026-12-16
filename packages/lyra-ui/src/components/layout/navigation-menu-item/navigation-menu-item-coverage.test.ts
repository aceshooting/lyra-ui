import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraNavigationMenuItem, LyraNavigationMenuToggleDetail } from './navigation-menu-item.class.js';
import '../../lr-navigation-menu-item.js';
import '../../lr-navigation-menu.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

function base(item: LyraNavigationMenuItem): HTMLElement {
  return item.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
}

async function click(target: HTMLElement): Promise<void> {
  const rect = target.getBoundingClientRect();
  await sendMouse({
    type: 'click',
    position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
  });
}

it('normalizes an initial open write when its panel is removed before the first render, then recovers', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const item = document.createElement('lr-navigation-menu-item') as LyraNavigationMenuItem;
  const panel = document.createElement('div');
  panel.slot = 'panel';
  panel.textContent = 'Temporary panel';
  item.append(panel);
  item.open = true;
  const events: LyraNavigationMenuToggleDetail[] = [];
  item.addEventListener('lr-toggle', (event) => {
    events.push((event as CustomEvent<LyraNavigationMenuToggleDetail>).detail);
  });
  wrapper.append(item);
  panel.remove();
  await item.updateComplete;
  await nextFrame();
  expect(item.open, 'the pre-render write is normalized when the panel is gone').to.equal(false);
  expect(events).to.have.length(0);

  const replacement = document.createElement('div');
  replacement.slot = 'panel';
  replacement.textContent = 'Available panel';
  item.append(replacement);
  await waitUntil(() => base(item).getAttribute('aria-expanded') === 'false');
  item.open = true;
  await item.updateComplete;
  expect(item.open).to.equal(true);
  expect(item.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!.hidden).to.equal(false);
  expect(events.map(({ expanded }) => expanded)).to.deep.equal([true]);
});

it('pins an owned hover-open panel after a real click and pointer departure', async () => {
  const menu = await fixture(html`<lr-navigation-menu data-lr-theme-scope style="--lr-navigation-menu-show-duration:0ms;--lr-navigation-menu-hide-duration:0ms">
    <lr-navigation-menu-item id="products">Products
      <ul slot="panel" style="inline-size:12rem;margin:0"><li><a href="#plans">Plans</a></li></ul>
    </lr-navigation-menu-item>
  </lr-navigation-menu>`);
  const item = menu.querySelector<LyraNavigationMenuItem>('#products')!;
  try {
    await hoverUntilMatched(base(item), 'the pointer did not reach the navigation item');
    await waitUntil(() => item.open, 'the owned menu did not open on hover');
    // wait-reason: negative assertion, a pointer-held panel stays open beyond the hide delay
    await aTimeout(350);
    expect(item.open).to.equal(true);

    await click(base(item));
    await item.updateComplete;
    await sendMouse({ type: 'move', position: [800, 600] });
    // wait-reason: negative assertion, a pinned panel stays open after the pointer-leave hide delay
    await aTimeout(350);
    expect(item.open, 'clicking the hovered trigger pins its panel').to.equal(true);
    expect(item.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!.hidden).to.equal(false);
  } finally {
    await sendMouse({ type: 'move', position: [800, 600] });
  }
});


it('forwards keyboard and host link activation without opening slotted disclosure content', async () => {
  const item = await fixture<LyraNavigationMenuItem>(html`<lr-navigation-menu-item href="#destination">Documentation
    <div slot="panel"><button>Details</button></div>
  </lr-navigation-menu-item>`);
  const clicks: boolean[] = [];
  const toggles: boolean[] = [];
  item.addEventListener('click', event => {
    event.preventDefault();
    clicks.push(event.composedPath()[0] === base(item));
  });
  item.addEventListener('lr-toggle', event => toggles.push(event.detail.expanded));
  await focusByKeyboard(base(item));
  await sendKeys({ press: 'Enter' });
  item.click();
  await item.updateComplete;
  expect(base(item).localName).to.equal('a');
  expect(clicks).to.deep.equal([true, true]);
  expect(toggles).to.deep.equal([]);
  expect(item.open).to.equal(false);
  expect(base(item).hasAttribute('aria-expanded')).to.equal(false);
  expect(item.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')?.hidden ?? true).to.equal(true);
});

it('keeps focus when a link loses its destination and becomes a keyboard disclosure', async () => {
  const item = await fixture<LyraNavigationMenuItem>(html`
    <lr-navigation-menu-item href="/documentation">Documentation
      <div slot="panel"><button>Details</button></div>
    </lr-navigation-menu-item>
  `);
  const toggles: boolean[] = [];
  item.addEventListener('lr-toggle', ({ detail }) => toggles.push(detail.expanded));
  await focusByKeyboard(base(item));
  expect(base(item).localName).to.equal('a');
  expect(item.open).to.equal(false);

  item.href = '';
  await waitUntil(() => base(item).localName === 'button' && item.shadowRoot!.activeElement === base(item));
  expect(base(item).getAttribute('aria-expanded')).to.equal('false');
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => item.open && toggles.length === 1);
  expect(base(item).getAttribute('aria-expanded')).to.equal('true');
  expect(toggles).to.deep.equal([true]);
});

it('discloses nothing from a standalone item without a panel, and its panel once it has one', async () => {
  const item = await fixture<LyraNavigationMenuItem>(html`<lr-navigation-menu-item>Action</lr-navigation-menu-item>`);
  base(item).click();
  await item.updateComplete;
  expect(item.open).to.equal(false);
  const panel = document.createElement('div');
  panel.slot = 'panel';
  panel.textContent = 'Details';
  item.append(panel);
  await waitUntil(() => base(item).hasAttribute('aria-expanded'));
  base(item).click();
  await item.updateComplete;
  expect(item.open).to.equal(true);
  base(item).click();
  await item.updateComplete;
  expect(item.open).to.equal(false);
});
