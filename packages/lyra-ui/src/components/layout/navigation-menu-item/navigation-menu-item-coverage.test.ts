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

it('caches icon-only label text across unrelated property updates', async () => {
  const frame = await fixture<HTMLDivElement>(html`<div style="inline-size: 200px">
    <lr-navigation-menu mobile-breakpoint="auto" auto-compact="icons">
      <lr-navigation-menu-item id="home" href="#home"><span slot="start">★</span>Overview Dashboard</lr-navigation-menu-item>
      <lr-navigation-menu-item href="#reports"><span slot="start">★</span>Analytics Reports</lr-navigation-menu-item>
      <lr-navigation-menu-item href="#settings"><span slot="start">★</span>Workspace Settings</lr-navigation-menu-item>
    </lr-navigation-menu>
  </div>`);
  const item = frame.querySelector<LyraNavigationMenuItem>('#home')!;
  await waitUntil(() => base(item).getAttribute('data-compact') === 'icons', 'menu compacts to icons');
  expect(base(item).getAttribute('title')).to.equal('Overview Dashboard');

  item.current = true;
  await item.updateComplete;
  expect(base(item).getAttribute('aria-current')).to.equal('page');
  expect(base(item).getAttribute('title')).to.equal('Overview Dashboard');
});

it('handles pointer departure when a hover-open item disconnects in the same event and ignores a late hover show timer', async () => {
  const menu = await fixture<HTMLElement>(html`<lr-navigation-menu show-delay="30" hide-delay="0"
    style="--lr-navigation-menu-show-duration:0ms;--lr-navigation-menu-hide-duration:0ms">
    <lr-navigation-menu-item id="first">First<div slot="panel"><a href="#a">A</a></div></lr-navigation-menu-item>
    <lr-navigation-menu-item id="second">Second<div slot="panel"><a href="#b">B</a></div></lr-navigation-menu-item>
  </lr-navigation-menu>`);
  const first = menu.querySelector<LyraNavigationMenuItem>('#first')!;
  const second = menu.querySelector<LyraNavigationMenuItem>('#second')!;

  // Start the hover show timer on `first`, then open it programmatically before the timer fires.
  const toggles: boolean[] = [];
  first.addEventListener('lr-toggle', (event) => toggles.push(event.detail.expanded));
  base(first).dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true, pointerType: 'mouse' }));
  first.open = true;
  await first.updateComplete;
  await waitUntil(() => toggles.length === 1, 'programmatic open emits once');
  // wait-reason: verifies the already-scheduled 30ms hover show timer settles idempotently on the open item
  await aTimeout(100);
  expect(first.open).to.equal(true);
  expect(toggles).to.deep.equal([true]);
  first.open = false;
  await first.updateComplete;

  // Hover-open `second`, then disconnect it during pointerout before the owning menu handles pointerout.
  base(second).dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true, pointerType: 'mouse' }));
  await waitUntil(() => second.open, 'second opens on hover');
  second.addEventListener('pointerout', () => { second.remove(); }, { once: true });
  base(second).dispatchEvent(new PointerEvent('pointerout', { bubbles: true, composed: true, pointerType: 'mouse', relatedTarget: document.body }));
  await nextFrame();
  expect(second.isConnected).to.equal(false);
  expect(second.open).to.equal(false);
});

it('ignores a synchronous button click after href is assigned and releases floating overlay when switching to flow layout', async () => {
  const menu = await fixture<HTMLElement & { mobileBreakpoint: string; updateComplete: Promise<boolean> }>(html`
    <lr-navigation-menu mobile-breakpoint="100px" style="display: block; inline-size: 600px; --lr-navigation-menu-show-duration:0ms; --lr-navigation-menu-hide-duration:0ms">
      <lr-navigation-menu-item id="trigger">Products<div slot="panel"><a href="#p">Plans</a></div></lr-navigation-menu-item>
      <lr-navigation-menu-item id="swap">Docs<div slot="panel"><a href="#d">Guide</a></div></lr-navigation-menu-item>
    </lr-navigation-menu>
  `);
  const trigger = menu.querySelector<LyraNavigationMenuItem>('#trigger')!;
  const swap = menu.querySelector<LyraNavigationMenuItem>('#swap')!;
  await trigger.updateComplete;
  await swap.updateComplete;

  // Assigning href turns `swap` into a link immediately; clicking the still-mounted button before
  // re-render must not open its disclosure panel.
  swap.href = 'https://example.com';
  swap.click();
  expect(swap.open).to.equal(false);
  await swap.updateComplete;
  expect(base(swap).localName).to.equal('a');

  // Open `trigger` in floating bar layout, then collapse the owning menu into stacked flow layout.
  trigger.open = true;
  await trigger.updateComplete;
  const panel = trigger.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  await waitUntil(() => panel.dataset['layout'] === 'floating' && !panel.hidden, 'panel renders floating');
  menu.mobileBreakpoint = '2000px';
  await menu.updateComplete;
  await trigger.updateComplete;
  await waitUntil(() => panel.dataset['layout'] === 'flow', 'panel switches to flow layout');
  expect(trigger.open).to.equal(false);
  expect(panel.hidden).to.equal(true);
});

it('skips panel morph resizing under reduced motion or when the target panel has zero size', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <style>
      #zero-morph-panel::part(panel) {
        padding: 0;
        border: 0;
        inline-size: 0;
        block-size: 0;
        min-inline-size: 0;
        min-block-size: 0;
      }
      #zero-height-panel::part(panel) {
        padding: 0;
        border: 0;
        inline-size: 120px;
        block-size: 0;
        min-inline-size: 0;
        min-block-size: 0;
      }
    </style>
    <lr-navigation-menu panel-anchor="menu" style="display: block; inline-size: 600px; --lr-navigation-menu-switch-duration: 60ms">
      <lr-navigation-menu-item id="m1">First<div slot="panel" style="inline-size: 160px; block-size: 80px">One</div></lr-navigation-menu-item>
      <lr-navigation-menu-item id="zero-morph-panel">Zero<div slot="panel" style="inline-size: 0; block-size: 0"></div></lr-navigation-menu-item>
      <lr-navigation-menu-item id="zero-height-panel">Flat<div slot="panel" style="inline-size: 120px; block-size: 0"></div></lr-navigation-menu-item>
      <lr-navigation-menu-item id="m3">Third<div slot="panel" style="inline-size: 240px; block-size: 120px">Three</div></lr-navigation-menu-item>
    </lr-navigation-menu>
  </div>`);
  const menu = wrapper.querySelector('lr-navigation-menu')!;
  const m1 = wrapper.querySelector<LyraNavigationMenuItem>('#m1')!;
  const zero = wrapper.querySelector<LyraNavigationMenuItem>('#zero-morph-panel')!;
  const flat = wrapper.querySelector<LyraNavigationMenuItem>('#zero-height-panel')!;
  const m3 = wrapper.querySelector<LyraNavigationMenuItem>('#m3')!;
  const panelOf = (item: LyraNavigationMenuItem) => item.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;

  base(m1).click();
  await waitUntil(() => {
    const rect = panelOf(m1).getBoundingClientRect();
    return m1.open && rect.width > 0 && rect.height > 0;
  }, 'first panel laid out');

  // Switching to a zero-width/zero-height panel skips morph sizing cleanly.
  base(zero).click();
  await waitUntil(() => zero.open && !m1.open, 'switched to zero-sized panel');
  await nextFrame();
  expect(panelOf(zero).hasAttribute('data-morphing')).to.equal(false);

  // Switching to a positive-width, zero-height panel also skips morph sizing.
  base(m1).click();
  await waitUntil(() => m1.open && panelOf(m1).getBoundingClientRect().height > 0, 'first panel restored');
  base(flat).click();
  await waitUntil(() => flat.open && !m1.open, 'switched to zero-height panel');
  await nextFrame();
  expect(panelOf(flat).hasAttribute('data-morphing')).to.equal(false);

  // Switching between two non-zero panels completes morphing cleanly.
  base(m1).click();
  await waitUntil(() => m1.open && panelOf(m1).getBoundingClientRect().height > 0, 'first panel restored again');
  base(m3).click();
  await waitUntil(() => m3.open && !m1.open && !panelOf(m3).hasAttribute('data-morphing'), 'normal morph settled');

  // Reopen m1, trigger switch to m3, and enable reduced motion before placement settles.
  base(m1).click();
  await waitUntil(() => {
    const rect = panelOf(m1).getBoundingClientRect();
    return m1.open && rect.width > 0 && rect.height > 0;
  }, 'first panel reopened');
  base(m3).click();
  menu.setAttribute('data-lr-motion', 'reduce');
  await waitUntil(() => m3.open && !m1.open, 'switched to third panel');
  await nextFrame();
  await nextFrame();
  expect(panelOf(m3).hasAttribute('data-morphing')).to.equal(false);
});
