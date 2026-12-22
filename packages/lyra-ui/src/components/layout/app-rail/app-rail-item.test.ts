import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-app-rail-item.js';
import '../../lr-app-rail.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import type { LyraAppRail } from '../../lr-app-rail.js';

if (!customElements.get('app-rail-icon-forwarder')) {
  customElements.define(
    'app-rail-icon-forwarder',
    class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).append(document.createElement('slot'));
      }
    },
  );
}

it("renders a labeled link with icon and label parts", async () => {
  const el = (await fixture(html`
    <lr-app-rail-item href="/inbox" aria-label="Inbox">
      <span slot="start" aria-hidden="true">📥</span>Inbox
    </lr-app-rail-item>
  `)) as LyraAppRailItem;

  expect(el.shadowRoot!.querySelector('[part="base"]')!.tagName).to.equal("A");
  expect(el.shadowRoot!.querySelector('[part="icon"]')).to.exist;
  expect(el.textContent).to.include("Inbox");
});

it('does not inspect an unavailable render root during the server-side first update', () => {
  const el = document.createElement('lr-app-rail-item') as LyraAppRailItem;
  el.href = '/inbox';
  const access = el as unknown as { willUpdate(changed: Map<PropertyKey, unknown>): void };

  expect(() => access.willUpdate(new Map([['href', '']]))).not.to.throw();
});

it('inherits independent hover and pressed paint from an ancestor', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="
      --lr-app-rail-item-hover-bg: rgb(1, 2, 3);
      --lr-app-rail-item-hover-color: rgb(4, 5, 6);
      --lr-app-rail-item-active-bg: rgb(7, 8, 9);
      --lr-app-rail-item-active-color: rgb(10, 11, 12);
    ">
      <lr-app-rail-item>Reports</lr-app-rail-item>
    </div>
  `);
  const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
  const target = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  try {
    await hoverUntilMatched(target, 'the app-rail-item never reported :hover');
    await waitUntil(
      () => getComputedStyle(target).backgroundColor === 'rgb(1, 2, 3)',
      'target background color never reached its hover value',
    );
    expect(getComputedStyle(target).color).to.equal('rgb(4, 5, 6)');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(target).backgroundColor === 'rgb(7, 8, 9)', 'target background color never reached rgb(7, 8, 9)');
    expect(getComputedStyle(target).color).to.equal('rgb(10, 11, 12)');
  } finally {
    await resetMouse();
  }
});

it("renders a disabled button when no href is available", async () => {
  const el = (await fixture(
    html`<lr-app-rail-item disabled>Settings</lr-app-rail-item>`
  )) as LyraAppRailItem;
  const button = el.shadowRoot!.querySelector(
    '[part="base"]'
  ) as HTMLButtonElement;
  expect(button.tagName).to.equal("BUTTON");
  expect(button.disabled).to.be.true;
  expect(button.getAttribute("aria-disabled")).to.equal("true");
});

it('keeps disabled rail-item paint unchanged on hover and press', async () => {
  const el = (await fixture(html`
    <lr-app-rail-item data-lr-theme-scope
      disabled
      style="--lr-app-rail-item-hover-bg:rgb(1,2,3);--lr-app-rail-item-active-bg:rgb(4,5,6);--lr-transition-fast:0s"
    >Settings</lr-app-rail-item>
  `)) as LyraAppRailItem;
  const target = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const rest = getComputedStyle(target).backgroundColor;
  try {
    // One move to a rect read beforehand proves nothing: sendMouse resolves when the synthesized
    // command completes, not when the browser processed the pointer event, and a late layout settle
    // can move the target out from under the dispatched position -- so "nothing changed" would pass
    // with the pointer never on the item. Land :hover for real, then settle, so the read separates
    // an inert disabled control from a missed one. --lr-transition-fast is zeroed on the fixture:
    // the base transitions its background, so an erroneous tint would still read as the resting
    // colour one frame in.
    await hoverUntilMatched(target, 'the disabled rail item never reported :hover');
    // A hover that must change nothing cannot be polled for; settle first so the read is real.
    await settlePointer();
    expect(getComputedStyle(target).backgroundColor).to.equal(rest);
    await sendMouse({ type: 'down' });
    // A press that must change nothing cannot be polled for; settle first so the read is real.
    await settlePointer();
    expect(getComputedStyle(target).backgroundColor).to.equal(rest);
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('declares a non-zero transition on the base paint so hover/press ease rather than snap', async () => {
  const el = (await fixture(html`<lr-app-rail-item>Reports</lr-app-rail-item>`)) as LyraAppRailItem;
  const target = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const computed = getComputedStyle(target);
  expect(computed.transitionDuration).to.not.equal('0s');
  expect(computed.transitionProperty).to.include('background-color');
  expect(computed.transitionProperty).to.include('color');
});

it('declares a non-zero transition on the disclosure toggle paint so hover/press ease rather than snap', async () => {
  const el = (await fixture(html`
    <lr-app-rail-item href="/projects">
      Projects
      <lr-app-rail-item slot="children" href="/projects/one">One</lr-app-rail-item>
    </lr-app-rail-item>
  `)) as LyraAppRailItem;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!;
  const computed = getComputedStyle(toggle);
  expect(computed.transitionDuration).to.not.equal('0s');
  expect(computed.transitionProperty).to.include('background-color');
  expect(computed.transitionProperty).to.include('color');
});

it("preserves focus when href changes replace the native link and button owners", async () => {
  const el = (await fixture(
    html`<lr-app-rail-item href="/inbox">Inbox</lr-app-rail-item>`
  )) as LyraAppRailItem;
  (el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).focus();

  el.href = "";
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.tagName).to.equal("BUTTON");

  el.href = "/archive";
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.tagName).to.equal("A");
});

it("does not move external focus when href changes its native owner", async () => {
  const wrapper = await fixture(html`
    <div>
      <button id="outside">Outside</button>
      <lr-app-rail-item href="/inbox">Inbox</lr-app-rail-item>
    </div>
  `);
  const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
  wrapper.querySelector<HTMLElement>('#outside')!.focus();
  el.href = "";
  await el.updateComplete;
  expect(el.ownerDocument.activeElement?.id).to.equal('outside');
});

it('returns focus externally when a replacement owner is disabled or inert', async () => {
  for (const unavailable of ['disabled', 'inert'] as const) {
    const wrapper = await fixture(html`
      <div>
        <button id="app-rail-return-${unavailable}">Before rail</button>
        <lr-app-rail-item href="/inbox">Inbox</lr-app-rail-item>
      </div>
    `);
    const el = wrapper.querySelector('lr-app-rail-item') as LyraAppRailItem;
    const outside = wrapper.querySelector<HTMLElement>(`#app-rail-return-${unavailable}`)!;
    outside.focus();
    el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.focus();

    el.href = '';
    if (unavailable === 'disabled') el.disabled = true;
    else el.inert = true;
    await el.updateComplete;

    expect(el.ownerDocument.activeElement === outside, unavailable).to.equal(true);
  }
});

it('focuses the stable owning rail when a disabled replacement has no external return target', async () => {
  const rail = await fixture<HTMLElement>(html`
    <lr-app-rail>
      <lr-app-rail-item href="/inbox">Inbox</lr-app-rail-item>
    </lr-app-rail>
  `);
  const el = rail.querySelector('lr-app-rail-item') as LyraAppRailItem;
  el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.focus();
  (el as unknown as { focusReturnTarget?: HTMLElement }).focusReturnTarget = undefined;

  el.href = '';
  el.disabled = true;
  await el.updateComplete;

  expect(rail.shadowRoot!.activeElement?.getAttribute('part')).to.contain('base');
});

it('renders a stable initial tooltip label when MutationObserver is unavailable', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
  Object.defineProperty(window, 'MutationObserver', {
    configurable: true,
    value: undefined,
  });
  try {
    const el = await fixture<LyraAppRailItem>(html`
      <lr-app-rail-item tooltip icon-only>Static dashboard</lr-app-rail-item>
    `);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    base.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="tooltip"]')?.textContent?.trim()).to.equal(
      'Static dashboard',
    );
  } finally {
    if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
    else Reflect.deleteProperty(window, 'MutationObserver');
  }
});

it('renders aria-disabled="false" on an enabled item', async () => {
  const el = (await fixture(
    html`<lr-app-rail-item href="/settings">Settings</lr-app-rail-item>`
  )) as LyraAppRailItem;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-disabled")
  ).to.equal("false");
});

it("hardens links opened in a new browsing context", async () => {
  const el = (await fixture(
    html`<lr-app-rail-item href="https://example.test" target="_blank"
      >Open</lr-app-rail-item
    >`
  )) as LyraAppRailItem;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("rel")
  ).to.equal("noopener noreferrer");
});

it("floors the row at the shared target size without inflating it from the icon box", async () => {
  const el = (await fixture(html`
    <lr-app-rail-item href="/inbox" aria-label="Inbox">
      <span slot="start" aria-hidden="true">📥</span>Inbox
    </lr-app-rail-item>
  `)) as LyraAppRailItem;
  const icon = el.shadowRoot!.querySelector('[part="icon"]')!;
  expect(getComputedStyle(icon).minInlineSize).to.equal("36px");
  expect(icon.getBoundingClientRect().width).to.be.at.least(36);
  // The row's tappable height comes from [part='base']'s own min-block-size, not from the icon.
  // Flooring the icon's block axis too would add nothing for target size while forcing every row
  // to --lr-icon-button-size + 2x --lr-space-s (52px at defaults) -- a density regression.
  expect(getComputedStyle(icon).minBlockSize).to.equal("auto");
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const rowStyle = getComputedStyle(row);
  expect(rowStyle.minBlockSize).to.equal('36px');
  expect(row.getBoundingClientRect().height).to.equal(Math.max(
    36,
    icon.getBoundingClientRect().height + Number.parseFloat(rowStyle.paddingTop) + Number.parseFloat(rowStyle.paddingBottom),
  ));
});

it("is accessible", async () => {
  const el = (await fixture(
    html`<lr-app-rail-item href="/home" aria-label="Home"
      >Home</lr-app-rail-item
    >`
  )) as LyraAppRailItem;
  await expect(el).to.be.accessible();
});

it("hides the icon slot wrapper from assistive tech even without a host aria-label", async () => {
  const el = (await fixture(html`
    <lr-app-rail-item href="/inbox">
      <span slot="start">📥</span>Inbox
    </lr-app-rail-item>
  `)) as LyraAppRailItem;
  const icon = el.shadowRoot!.querySelector('[part="icon"]')!;
  expect(icon.getAttribute("aria-hidden")).to.equal("true");
});

it('keeps flattened interactive icon content visible but inert and outside the focus order', async () => {
  const root = await fixture<HTMLElement>(html`
    <div>
      <button id="before-app-rail-icon" type="button">Before</button>
      <lr-app-rail-item href="/inbox">
        <app-rail-icon-forwarder slot="start">
          <button id="nested-app-rail-icon" type="button">Decorative icon control</button>
        </app-rail-icon-forwarder>
        Inbox
      </lr-app-rail-item>
      <a id="after-app-rail-icon" href="#after-app-rail-icon">After</a>
    </div>
  `);
  const el = root.querySelector<LyraAppRailItem>('lr-app-rail-item')!;
  const nested = root.querySelector<HTMLButtonElement>('#nested-app-rail-icon')!;
  const before = root.querySelector<HTMLButtonElement>('#before-app-rail-icon')!;
  const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="start"]')!;

  expect(slot.assignedElements({ flatten: true }).length).to.equal(1);
  expect(slot.closest<HTMLElement>('[inert]')?.getAttribute('aria-hidden')).to.equal('true');
  expect(nested.getBoundingClientRect().width).to.be.greaterThan(0);

  before.focus();
  nested.focus();
  expect(document.activeElement?.id).to.equal(before.id);
  await expect(el).to.be.accessible();
});

it('no longer projects the removed icon slot', async () => {
  const el = await fixture<LyraAppRailItem>(
    html`<lr-app-rail-item href="/inbox"><span id="removed-icon-slot" slot="icon">I</span>Inbox</lr-app-rail-item>`
  );
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('slot[name="icon"]').length).to.equal(0);
  expect(el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="start"]')!.assignedNodes().length).to.equal(0);
  expect((el.querySelector('#removed-icon-slot') as HTMLElement).assignedSlot === null).to.equal(true);
});

it('marks the base part aria-current="page" when current', async () => {
  const el = (await fixture(
    html`<lr-app-rail-item href="/home" current>Home</lr-app-rail-item>`
  )) as LyraAppRailItem;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute("aria-current")).to.equal("page");
});

it('renders aria-current="false" (not omitted) when not current', async () => {
  const el = (await fixture(
    html`<lr-app-rail-item href="/home">Home</lr-app-rail-item>`
  )) as LyraAppRailItem;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute("aria-current")).to.equal("false");
});

it("reflects current as a host attribute", async () => {
  const el = (await fixture(
    html`<lr-app-rail-item href="/home" current>Home</lr-app-rail-item>`
  )) as LyraAppRailItem;
  expect(el.hasAttribute("current")).to.be.true;
  el.current = false;
  await el.updateComplete;
  expect(el.hasAttribute("current")).to.be.false;
});

it('hides nested disclosure in icon-only while preserving its expansion and accessible item', async () => {
  const rail = await fixture<import('./app-rail.class.js').LyraAppRail>(html`<lr-app-rail force-mode="icon-only" label="Workspace"><lr-app-rail-item expanded><span slot="start">A</span>Account<lr-app-rail-item slot="children">Profile</lr-app-rail-item></lr-app-rail-item></lr-app-rail>`);
  const el = rail.querySelector<LyraAppRailItem>('lr-app-rail-item')!;
  await el.updateComplete;
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="toggle"]')!).display).to.equal('none');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="children"]')!).display).to.equal('none');
  expect(el.expanded).to.equal(true);
  await expect(el).to.be.accessible();
  rail.forceMode = 'full'; await rail.updateComplete; await el.updateComplete;
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="toggle"]')!).display).not.to.equal('none');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="children"]')!).display).not.to.equal('none');
  expect(el.expanded).to.equal(true);
});

it('themes resting text and the base radius independently of current text color', async () => {
  const el = await fixture<LyraAppRailItem>(html`
    <lr-app-rail-item data-lr-theme-scope href="/home" style="--lr-app-rail-item-color: rgb(40, 50, 60);
      --lr-app-rail-item-current-color: rgb(50, 60, 70); --lr-app-rail-item-radius: 17px;
      --lr-transition-fast: 0s;">
      Home
    </lr-app-rail-item>
  `);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(getComputedStyle(base).color).to.equal('rgb(40, 50, 60)');
  expect(getComputedStyle(base).borderRadius).to.equal('17px');
  el.current = true;
  el.setAttribute('icon-only', '');
  await el.updateComplete;
  expect(getComputedStyle(base).color).to.equal('rgb(50, 60, 70)');
  expect(getComputedStyle(base).borderRadius).to.equal('17px');
});

it('keeps the flyout while either hover or keyboard focus remains', async () => {
  const el = await fixture<LyraAppRailItem>(html`<lr-app-rail-item tooltip icon-only>Home</lr-app-rail-item>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  await focusByKeyboard(base);
  base.dispatchEvent(new MouseEvent('mouseenter'));
  base.dispatchEvent(new MouseEvent('mouseleave'));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(1);
  base.dispatchEvent(new MouseEvent('mouseenter'));
  base.blur();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(1);
  base.dispatchEvent(new MouseEvent('mouseleave'));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(0);
});

it('inherits the resting weight and keeps current weight independent', async () => {
  const parent = await fixture<HTMLElement>(html`<div style="font-weight:300">
    <lr-app-rail-item href="#one">One</lr-app-rail-item>
    <lr-app-rail-item current>Two</lr-app-rail-item>
  </div>`);
  const weights = () => [...parent.querySelectorAll('lr-app-rail-item')].map(item =>
    getComputedStyle(item.shadowRoot!.querySelector('[part="base"]')!).fontWeight);
  expect(weights()[0]).to.equal('300');
  parent.style.setProperty('--lr-app-rail-item-font-weight', '500');
  parent.style.setProperty('--lr-app-rail-item-current-font-weight', '800');
  expect(weights()).to.deep.equal(['500', '800']);
});

it('emits one activation from the owning base and keeps nested actions independent', async () => {
  const parent = await fixture<LyraAppRailItem>(html`<lr-app-rail-item expanded>Projects
    <button slot="end">Settings</button>
    <lr-app-rail-item slot="children">Archive</lr-app-rail-item>
  </lr-app-rail-item>`);
  const child = parent.querySelector('lr-app-rail-item')!;
  const activated: string[] = [];
  parent.addEventListener('lr-activate', event => {
    expect(Object.isFrozen(event.detail)).to.equal(true);
    expect(event.detail.item === event.target).to.equal(true);
    activated.push(event.detail.item === parent ? 'parent' : 'child');
  });
  child.click();
  parent.click();
  parent.querySelector('button')!.click();
  parent.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
  child.disabled = true;
  child.click();
  expect(activated).to.deep.equal(['child', 'parent']);
});

it('projects the visible composed default label into the icon-only flyout', async () => {
  const label = document.createElement('span');
  label.attachShadow({ mode: 'open' }).textContent = 'Reports';
  const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item tooltip icon-only>
    ${label}<span aria-hidden="true">Decoration</span><span slot="meta">Count</span>
  </lr-app-rail-item>`);
  const control = item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  await focusByKeyboard(control);
  await item.updateComplete;
  expect(item.shadowRoot!.querySelector('[part="tooltip"]')?.textContent?.trim()).to.equal('Reports');
});

it('does not claim focus for a child removed long before the last one', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-app-rail-item expanded>Projects
      <lr-app-rail-item slot="children" id="one">One</lr-app-rail-item>
      <lr-app-rail-item slot="children" id="two">Two</lr-app-rail-item>
    </lr-app-rail-item></div>`);
  const el = wrapper.querySelector<LyraAppRailItem>('lr-app-rail-item')!;
  await el.updateComplete;
  const child = (id: string): LyraAppRailItem => wrapper.querySelector<LyraAppRailItem>(`#${id}`)!;
  await child('one').updateComplete;
  child('one').focus();
  expect(document.activeElement === child('one')).to.equal(true);
  child('one').remove();
  el.requestUpdate();
  await waitUntil(() => !el.isUpdatePending);
  expect(document.activeElement === document.body).to.equal(true);
  child('two').remove();
  await waitUntil(() => el.shadowRoot!.querySelector('[part="toggle"]') === null);
  await el.updateComplete;
  expect(document.activeElement === document.body).to.equal(true);
});

it('repairs focus to the rail fallback when collapsing a disabled parent item programmatically', async () => {
  const rail = await fixture<LyraAppRail>(html`
    <lr-app-rail force-mode="full">
      <lr-app-rail-item id="parent" disabled expanded href="/p">
        Parent
        <lr-app-rail-item slot="children" id="child" href="/c">Child</lr-app-rail-item>
      </lr-app-rail-item>
    </lr-app-rail>
  `);
  const parent = rail.querySelector<LyraAppRailItem>('#parent')!;
  const child = rail.querySelector<LyraAppRailItem>('#child')!;
  await Promise.all([rail.updateComplete, parent.updateComplete, child.updateComplete]);
  child.focus();
  expect(document.activeElement === child).to.equal(true);

  parent.expanded = false;
  await parent.updateComplete;
  const railBase = rail.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(rail.shadowRoot!.activeElement === railBase).to.equal(true);
  expect(document.activeElement === document.body).to.equal(false);
});

it('anchors the icon-only tooltip inward when the owning rail has placement="end" and reacts live', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="inline-size: 400px; margin-inline: auto; display: flex; justify-content: flex-end;">
      <lr-app-rail placement="end" force-mode="icon-only">
        <lr-app-rail-item id="item" tooltip href="/settings">
          <span slot="start" aria-hidden="true">S</span>Settings
        </lr-app-rail-item>
      </lr-app-rail>
    </div>
  `);
  const rail = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
  const item = wrapper.querySelector<LyraAppRailItem>('#item')!;
  await Promise.all([rail.updateComplete, item.updateComplete]);
  const base = item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  await focusByKeyboard(base);
  await waitUntil(() => item.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]') !== null);
  const tooltip = item.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
  await waitUntil(() => tooltip.getBoundingClientRect().right <= base.getBoundingClientRect().left + 1);
  expect(tooltip.getBoundingClientRect().right).to.be.at.most(base.getBoundingClientRect().left + 1);

  rail.placement = 'start';
  await Promise.all([rail.updateComplete, item.updateComplete]);
  await waitUntil(() => tooltip.getBoundingClientRect().left >= base.getBoundingClientRect().right - 1);
  expect(tooltip.getBoundingClientRect().left).to.be.at.least(base.getBoundingClientRect().right - 1);
});

it('paints a forced-colors hover outline on non-current items', async () => {
  const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item href="/inbox">Inbox</lr-app-rail-item>`);
  await item.updateComplete;
  const base = item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  try {
    await setForcedColors('active');
    await resetMouse();
    await hoverUntilMatched(base, 'app-rail item hover');
    expect(getComputedStyle(base).outlineStyle).to.equal('solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
