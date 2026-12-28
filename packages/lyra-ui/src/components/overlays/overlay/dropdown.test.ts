import { expectLabelInName } from '../../../../test/reviewed-labels.js';
import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-dropdown.js';
import '../../lr-dialog.js';
import '../../lr-dropdown-item.js';
import '../../lr-menu.js';
import { LyraDropdown } from './dropdown.class.js';
import type { LyraDropdownItem } from '../../layout/menu/dropdown-item.class.js';
import type { LyraMenu } from '../../layout/menu/menu.class.js';
import { hoverUntilMatched, resetMouse, sendMouse, sendWheel } from '../../../../test/wtr-mouse.js';
import { focusAfterPointer } from '../../../../test/wtr-focus.js';

function trigger(el: LyraDropdown): HTMLButtonElement {
  return el.querySelector('[slot="trigger"]') as HTMLButtonElement;
}

function items(el: LyraDropdown): LyraDropdownItem[] {
  return [...el.querySelectorAll(':scope > lr-dropdown-item')] as LyraDropdownItem[];
}

async function basic(extra = ''): Promise<LyraDropdown> {
  return fixture(html`
    <lr-dropdown aria-label="Row actions">
      <button slot="trigger">Actions</button>
      <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
      <lr-dropdown-item value="archive" ?disabled=${extra === 'disabled'}>Archive</lr-dropdown-item>
      <lr-dropdown-item value="delete" variant="danger">Delete</lr-dropdown-item>
    </lr-dropdown>
  `) as Promise<LyraDropdown>;
}

it('keeps dropdown rendering and lifecycle available when attachInternals throws', async () => {
  const prototype = LyraDropdown.prototype as unknown as object;
  const original = Object.getOwnPropertyDescriptor(prototype, 'attachInternals');
  let calls = 0;
  let receiverWasDropdown = false;
  Object.defineProperty(prototype, 'attachInternals', {
    configurable: true,
    value(this: HTMLElement): ElementInternals {
      calls += 1;
      receiverWasDropdown = this instanceof LyraDropdown;
      throw new Error('partial DOM attachInternals callable');
    },
  });
  let el!: LyraDropdown;
  try {
    el = new LyraDropdown();
  } finally {
    if (original) Object.defineProperty(prototype, 'attachInternals', original);
    else delete (prototype as { attachInternals?: unknown }).attachInternals;
  }

  expect(calls).to.equal(1);
  expect(receiverWasDropdown).to.equal(true);
  el.style.setProperty('--show-duration', '0ms');
  el.style.setProperty('--hide-duration', '0ms');
  const button = document.createElement('button');
  button.slot = 'trigger';
  button.textContent = 'Actions';
  const item = document.createElement('lr-dropdown-item');
  item.textContent = 'Rename';
  el.append(button, item);
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(el.getMenu()?.localName).to.equal('lr-menu');

    await el.show();
    expect(el.open).to.equal(true);
    expect(el.hasAttribute('open')).to.equal(true);
    expect(el.shadowRoot?.querySelector('[part~="popup"]')?.hasAttribute('data-hidden')).to.equal(
      false,
    );

    await el.hide({ focusTrigger: false });
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
  } finally {
    el.remove();
  }
});

it('keeps menu and trigger imperative helpers inert on a hydration-shaped pre-render root', () => {
  const el = document.createElement('lr-dropdown') as LyraDropdown;
  const hydrationState = el as unknown as {
    createRenderRoot(): ShadowRoot;
    renderRoot: ShadowRoot;
  };
  hydrationState.renderRoot = hydrationState.createRenderRoot();

  expect(el.getMenu() === null).to.equal(true);
  expect(() => {
    el.focusOnTrigger({ preventScroll: true });
    el.reposition();
  }).to.not.throw();
});

it('keeps the positioning shell neutral while the generated menu owns role and name', async () => {
  const el = await basic();
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  const engine = el.shadowRoot!.querySelector('lr-menu[part~="menu"]') as LyraMenu | null;
  const menuRole = engine?.shadowRoot?.querySelector('[role="menu"]');

  expect(popup.getAttribute('role')).to.equal(null);
  expect(popup.getAttribute('aria-label')).to.equal(null);
  expect(popup.getAttribute('part')?.split(/\s+/)).to.include.members([
    'popup',
    'base',
    'base__popup',
    'panel',
  ]);
  expect(engine?.localName).to.equal('lr-menu');
  expect(menuRole?.getAttribute('role')).to.equal('menu');
  expect(menuRole?.getAttribute('aria-label')).to.equal('Row actions');
});

for (const direction of ['ltr', 'rtl'] as const) {
  it(`keeps a fixed dropdown menu at full size inside a transformed short virtual row (${direction})`, async () => {
    const dropdownMarkup =
      direction === 'ltr'
        ? html`<lr-dropdown data-lr-theme-scope hoist style="--lr-transition-fast: 0ms">
            <button slot="trigger">Actions</button>
            <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
            <lr-dropdown-item value="delete">Delete</lr-dropdown-item>
          </lr-dropdown>`
        : html`<lr-dropdown data-lr-theme-scope positioning-strategy="fixed" style="--lr-transition-fast: 0ms">
            <button slot="trigger">Actions</button>
            <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
            <lr-dropdown-item value="delete">Delete</lr-dropdown-item>
          </lr-dropdown>`;
    const wrapper = (await fixture(html`
      <div dir=${direction} style="block-size: 100px; inline-size: 240px; overflow: auto; position: relative">
        <div style="block-size: 240px"></div>
        <div style="block-size: 32px; transform: translateY(-180px)">${dropdownMarkup}</div>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-dropdown') as LyraDropdown;
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

    await el.show();
    await waitUntil(() => popup.style.left !== '' && popup.getBoundingClientRect().height > 0);

    expect(popup.matches(':popover-open'), 'fixed menus are promoted out of the transformed row').to.be.true;
    expect(popup.getBoundingClientRect().height).to.be.greaterThan(48);
    const hiding = el.hide({ focusTrigger: false });
    expect(popup.matches(':popover-open'), 'the exit transition stays above the virtual row').to.be.true;
    await hiding;
    expect(popup.matches(':popover-open')).to.be.false;

    await el.show();
    expect(popup.matches(':popover-open'), 'reopening re-enters the top layer').to.be.true;
    const parent = el.parentElement!;
    el.remove();
    expect(popup.matches(':popover-open'), 'disconnecting releases the top-layer popup').to.be.false;
    parent.append(el);
    await el.updateComplete;
    await waitUntil(() => popup.matches(':popover-open'), 'an open dropdown reconnects into the top layer');
    await el.hide({ focusTrigger: false });
  });
}

it('honors a same-as-default hoist property over an inherited fixed strategy', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-positioning-strategy:fixed">
      <lr-dropdown data-lr-theme-scope style="--lr-transition-fast:0ms">
        <button slot="trigger">Actions</button>
        <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
      </lr-dropdown>
    </div>
  `);
  const dropdown = wrapper.querySelector('lr-dropdown') as LyraDropdown;
  const popup = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

  dropdown.hoist = false;
  expect(dropdown.hasAttribute('hoist')).to.be.false;
  await dropdown.show();
  await waitUntil(() => popup.style.left !== '');

  expect(popup.style.position).to.equal('absolute');
  expect(popup.matches(':popover-open'), 'the explicit default does not inherit top-layer positioning').to.be.false;
  await dropdown.hide({ focusTrigger: false });
});

it('promotes a trapped fixed dropdown above an open dialog and leaves an untrapped one on z-index', async () => {
  const dialog = await fixture<HTMLElement>(html`
    <lr-dialog label="Actions">
      <div id="trap" style="transform: translateY(0); overflow: hidden; block-size: 40px">
        <lr-dropdown data-lr-theme-scope id="trapped" hoist style="--lr-transition-fast: 0ms">
          <button slot="trigger">Actions</button>
          <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
          <lr-dropdown-item value="delete">Delete</lr-dropdown-item>
        </lr-dropdown>
      </div>
      <lr-dropdown data-lr-theme-scope id="plain" hoist style="--lr-transition-fast: 0ms">
        <button slot="trigger">More</button>
        <lr-dropdown-item value="copy">Copy</lr-dropdown-item>
      </lr-dropdown>
    </lr-dialog>
  `);
  const dropdown = dialog.querySelector('#trapped') as LyraDropdown;
  const plain = dialog.querySelector('#plain') as LyraDropdown;
  const popup = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
  const plainPopup = plain.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
  const close = (dialog as HTMLElement & { close(reason?: string): Promise<void> }).close.bind(dialog);
  const show = (dialog as HTMLElement & { show(): Promise<void> }).show.bind(dialog);

  try {
    await show();
    expect(dialog.matches(':popover-open')).to.be.true;
    await dropdown.show();
    await waitUntil(() => popup.matches(':popover-open') && popup.style.left !== '');
    expect(dialog.matches(':popover-open'), 'the dropdown does not light-dismiss the containing dialog').to.be.true;
    expect(popup.getBoundingClientRect().height).to.be.greaterThan(48);
    const items = [...dropdown.querySelectorAll('lr-dropdown-item')];
    const deleteRect = items[1]!.getBoundingClientRect();
    const trapRect = dialog.querySelector('#trap')!.getBoundingClientRect();
    expect(deleteRect.top, 'the second item lies outside the clipping trap').to.be.greaterThan(trapRect.bottom);
    const hit = document.elementFromPoint(deleteRect.left + deleteRect.width / 2, deleteRect.top + deleteRect.height / 2);
    expect(hit?.closest('lr-dropdown-item')?.getAttribute('value'), 'the promoted menu paints above the dialog panel').to.equal('delete');
    await dropdown.hide({ focusTrigger: false });
    expect(dialog.matches(':popover-open')).to.be.true;
    expect(popup.matches(':popover-open')).to.be.false;
    expect(popup.hasAttribute('popover')).to.be.false;

    await plain.show();
    await waitUntil(() => plainPopup.style.left !== '');
    expect(plainPopup.matches(':popover-open'), 'an untrapped fixed dropdown inside the dialog is not promoted').to.be.false;
    expect(plainPopup.hasAttribute('data-lr-top-layer')).to.be.false;
    await plain.hide({ focusTrigger: false });
  } finally {
    await close('api');
  }
});

it('keeps a parent dropdown top layer open for nested and canceled hide events', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="transform: translateY(0); overflow: hidden; block-size: 40px">
      <lr-dropdown data-lr-theme-scope hoist style="--lr-transition-fast: 0ms; --hide-duration: 120ms">
        <button slot="trigger">Outer</button>
        <lr-dropdown data-lr-theme-scope hoist style="--lr-transition-fast: 0ms">
          <button slot="trigger">Inner</button>
          <lr-dropdown-item value="inner-action">Inner action</lr-dropdown-item>
        </lr-dropdown>
      </lr-dropdown>
    </div>
  `);
  const dropdowns = [...wrapper.querySelectorAll('lr-dropdown')] as LyraDropdown[];
  const outer = dropdowns[0]!;
  const inner = dropdowns[1]!;
  const outerPopup = outer.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
  const innerPopup = inner.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

  await outer.show();
  await inner.show();
  expect(outerPopup.matches(':popover-open'), 'the trapped outer menu is promoted').to.be.true;
  // Floating UI would still measure the nested menu against the scroller its parent escaped, so a
  // surface nested in a promoted popup is promoted too, above its parent.
  expect(innerPopup.matches(':popover-open'), 'the nested menu inside a promoted popup is promoted').to.be.true;
  await inner.hide({ focusTrigger: false });
  expect(outerPopup.matches(':popover-open'), 'a nested lr-after-hide must not close its ancestor').to.be.true;

  const staleHide = outer.hide({ focusTrigger: false });
  await outer.updateComplete;
  await outer.show();
  await staleHide;
  expect(outer.open).to.be.true;
  expect(outerPopup.matches(':popover-open'), 'a stale hide cannot remove a reopened popup').to.be.true;
  await outer.hide({ focusTrigger: false });
  await waitUntil(() => !outerPopup.hasAttribute('popover'), 'settling closed releases the promotion');
});

it('normalizes the additive inherited popup-role instead of corrupting dropdown semantics', async () => {
  const el = (await fixture(html`
    <lr-dropdown popup-role="dialog" aria-label="Actions dialog">
      <button slot="trigger">Actions</button>
      <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
    </lr-dropdown>
  `)) as LyraDropdown;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  const engine = el.shadowRoot!.querySelector('lr-menu[part~="menu"]') as LyraMenu;
  const triggerButton = el.querySelector('button')!;
  const menuRole = engine.shadowRoot!.querySelector('[role="menu"]')!;

  expect(el.popupRole).to.equal('menu');
  expect(el.getAttribute('popup-role')).to.equal('menu');
  expect(popup.getAttribute('role')).to.equal(null);
  expect(popup.getAttribute('aria-label')).to.equal(null);
  expect(triggerButton.getAttribute('aria-haspopup')).to.equal('menu');
  expect(menuRole.getAttribute('aria-label')).to.equal('Actions dialog');
  await expect(el).to.be.accessible();
});

it('releases a live consumer menu structurally without standalone lifecycle events', async () => {
  const el = (await fixture(html`
    <lr-dropdown>
      <button slot="trigger">Actions</button>
      <lr-menu label="Actions">
        <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
      </lr-menu>
    </lr-dropdown>
  `)) as LyraDropdown;
  const menu = el.querySelector('lr-menu') as LyraMenu;
  await el.show();
  await menu.updateComplete;
  const events: string[] = [];
  menu.addEventListener('lr-show', () => events.push('show'));
  menu.addEventListener('lr-hide', () => events.push('hide'));

  menu.slot = 'retired';
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await menu.updateComplete;

  expect(menu.dropdownOpen).to.equal(false);
  expect(events).to.deep.equal([]);
});

it('restores every author-owned consumer-menu field when containment ends', async () => {
  const el = document.createElement('lr-dropdown') as LyraDropdown;
  const button = document.createElement('button');
  button.slot = 'trigger';
  button.textContent = 'Actions';
  const menu = document.createElement('lr-menu') as LyraMenu;
  menu.dropdownContained = true;
  menu.dropdownRendersMenuRole = true;
  menu.dropdownStayOpenOnSelect = true;
  menu.dropdownSize = 'large';
  menu.dropdownLabel = 'Original fallback';
  menu.dropdownOpen = true;
  el.append(button, menu);
  document.body.append(el);
  try {
    await el.updateComplete;
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(menu.dropdownOwner === el).to.equal(true);
    expect(menu.dropdownSize).to.equal('m');
    expect(menu.dropdownLabel).to.equal('Menu');
    expect(menu.dropdownOpen).to.equal(false);

    menu.slot = 'retired';
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await menu.updateComplete;
    expect(menu.dropdownOwner).to.equal(null);
    expect(menu.dropdownContained).to.equal(true);
    expect(menu.dropdownRendersMenuRole).to.equal(true);
    expect(menu.dropdownStayOpenOnSelect).to.equal(true);
    expect(menu.dropdownSize).to.equal('large');
    expect(menu.dropdownLabel).to.equal('Original fallback');
    expect(menu.dropdownOpen).to.equal(true);
  } finally {
    el.remove();
  }
});

it('exposes the current menu and an imperative trigger focus method across reconnect', async () => {
  const el = await basic();
  const engine = el.shadowRoot!.querySelector('lr-menu[part~="menu"]') as LyraMenu;
  expect(el.getMenu() === engine).to.equal(true);
  el.focusOnTrigger();
  expect(document.activeElement === trigger(el)).to.equal(true);
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  expect(el.getMenu() === engine).to.equal(true);
  el.focusOnTrigger({ preventScroll: true });
  expect(document.activeElement === trigger(el)).to.equal(true);
});

it('uses the mapped distance=0 default without changing an explicit distance', async () => {
  const implicit = await basic();
  expect(implicit.distance).to.equal(0);

  const explicit = (await fixture(html`
    <lr-dropdown distance="12">
      <button slot="trigger">Actions</button>
      <lr-dropdown-item>Rename</lr-dropdown-item>
    </lr-dropdown>
  `)) as LyraDropdown;
  expect(explicit.distance).to.equal(12);
});

it('returns lifecycle promises that settle after the matching after-event', async () => {
  const el = await basic();
  let afterShow = false;
  let afterHide = false;
  el.addEventListener('lr-after-show', () => {
    afterShow = true;
  });
  el.addEventListener('lr-after-hide', () => {
    afterHide = true;
  });

  const showing = el.show();
  expect(showing).to.be.instanceOf(Promise);
  await showing;
  expect(afterShow).to.equal(true);

  const hiding = el.hide();
  expect(hiding).to.be.instanceOf(Promise);
  await hiding;
  expect(afterHide).to.equal(true);
});

it('opens from ArrowDown/ArrowUp and reuses disabled-skipping roving focus', async () => {
  const el = await basic('disabled');
  const [first, , last] = items(el);

  trigger(el).dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowDown',
    bubbles: true,
    cancelable: true,
  }));
  await el.updateComplete;
  expect(el.open).to.equal(true);
  await waitUntil(
    () => document.activeElement === first,
    'the first enabled item receives focus once initial placement makes the popup visible',
  );
  expect((document.activeElement as HTMLElement).getAttribute('value')).to.equal(first?.value);

  el.hide();
  await el.updateComplete;
  trigger(el).dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowUp',
    bubbles: true,
    cancelable: true,
  }));
  await el.updateComplete;
  await waitUntil(
    () => document.activeElement === last,
    'the last enabled item receives focus once initial placement makes the popup visible',
  );
  expect((document.activeElement as HTMLElement).getAttribute('value')).to.equal(last?.value);
});

it('emits one cancelable lr-select with detail.item, closes, and returns focus', async () => {
  const el = await basic();
  trigger(el).click();
  await el.updateComplete;
  let count = 0;
  let legacyAliasCount = 0;
  let event: CustomEvent<{ item: LyraDropdownItem }> | undefined;
  el.addEventListener('lr-select', (received) => {
    count += 1;
    event = received as CustomEvent<{ item: LyraDropdownItem }>;
  });
  el.addEventListener('lr-menu-select', () => {
    legacyAliasCount += 1;
  });

  const selected = items(el)[1]!;
  selected.select();
  await el.updateComplete;

  expect(event?.cancelable).to.equal(true);
  expect(event?.detail.item.localName).to.equal('lr-dropdown-item');
  expect(event?.detail.item.value).to.equal('archive');
  expect(count).to.equal(1);
  expect(legacyAliasCount).to.equal(0);
  expect(el.open).to.equal(false);
  expect((document.activeElement as HTMLElement).localName).to.equal('button');
});

it('keeps the dropdown open when lr-select is prevented or stay-open-on-select is set', async () => {
  const prevented = await basic();
  prevented.addEventListener('lr-select', (event) => event.preventDefault());
  trigger(prevented).click();
  await prevented.updateComplete;
  items(prevented)[0]!.select();
  await prevented.updateComplete;
  expect(prevented.open).to.equal(true);

  const persistent = (await fixture(html`
    <lr-dropdown stay-open-on-select>
      <button slot="trigger">Actions</button>
      <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
    </lr-dropdown>
  `)) as LyraDropdown;
  trigger(persistent).click();
  await persistent.updateComplete;
  (persistent.querySelector('lr-dropdown-item') as LyraDropdownItem).select();
  await persistent.updateComplete;
  expect(persistent.open).to.equal(true);
});

it('disabled blocks pointer and keyboard opening and closes an already-open dropdown', async () => {
  const el = await basic();
  el.disabled = true;
  await el.updateComplete;
  trigger(el).click();
  trigger(el).dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowDown',
    bubbles: true,
    cancelable: true,
  }));
  await el.updateComplete;
  expect(el.open).to.equal(false);

  el.disabled = false;
  el.show();
  await el.updateComplete;
  expect(el.open).to.equal(true);
  el.disabled = true;
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it('normalizes disabled plus open initial markup to closed in either attribute order', async () => {
  const cases = [
    html`<lr-dropdown disabled open>
      <button slot="trigger">Actions</button>
      <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
    </lr-dropdown>`,
    html`<lr-dropdown open disabled>
      <button slot="trigger">Actions</button>
      <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
    </lr-dropdown>`,
  ];
  for (const [index, template] of cases.entries()) {
    const el = (await fixture(template)) as LyraDropdown;
    await el.updateComplete;
    const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    const engine = el.shadowRoot!.querySelector('lr-menu[part~="menu"]') as LyraMenu;
    expect(el.open, `case ${index}`).to.equal(false);
    expect(el.hasAttribute('open'), `case ${index}`).to.equal(false);
    expect(popup.hasAttribute('data-hidden'), `case ${index}`).to.equal(true);
    expect(engine.dropdownOpen, `case ${index}`).to.equal(false);
  }
});

it('normalizes disabled plus open property writes made before custom-element upgrade', async () => {
  const localName = `lr-test-dropdown-disabled-${Math.random().toString(36).slice(2)}`;
  const first = document.createElement(localName) as HTMLElement & {
    open: boolean;
    disabled: boolean;
    updateComplete: Promise<unknown>;
  };
  const second = document.createElement(localName) as typeof first;
  first.open = true;
  first.disabled = true;
  second.disabled = true;
  second.open = true;
  document.body.append(first, second);
  customElements.define(localName, class extends LyraDropdown {});
  await Promise.all([first.updateComplete, second.updateComplete]);
  try {
    for (const el of [first, second]) {
      expect(el.open).to.equal(false);
      expect(el.hasAttribute('open')).to.equal(false);
      expect(el.disabled).to.equal(true);
    }
  } finally {
    first.remove();
    second.remove();
  }
});

it('propagates the dropdown size to mapped items without changing the shared item ladder', async () => {
  const el = (await fixture(html`
    <lr-dropdown size="small">
      <button slot="trigger">Actions</button>
      <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
    </lr-dropdown>
  `)) as LyraDropdown;
  await el.updateComplete;
  const item = el.querySelector('lr-dropdown-item') as LyraDropdownItem;
  expect(el.size).to.equal('small');
  expect(item.size).to.equal('small');
});

it('accepts a consumer-supplied lr-menu as the sole menu role owner', async () => {
  const el = (await fixture(html`
    <lr-dropdown>
      <button slot="trigger">Actions</button>
      <lr-menu label="Actions">
        <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
        <lr-dropdown-item value="archive">Archive</lr-dropdown-item>
      </lr-menu>
    </lr-dropdown>
  `)) as LyraDropdown;
  const supplied = el.querySelector('lr-menu') as LyraMenu;
  trigger(el).click();
  await el.updateComplete;
  await supplied.updateComplete;

  let selectCount = 0;
  let legacyAliasCount = 0;
  el.addEventListener('lr-select', () => {
    selectCount += 1;
  });
  el.addEventListener('lr-menu-select', () => {
    legacyAliasCount += 1;
  });
  (supplied.querySelector('[value="rename"]') as LyraDropdownItem).select();
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('lr-menu[part~="menu"]').length).to.equal(0);
  expect(supplied.shadowRoot!.querySelector('[role="menu"]')?.getAttribute('aria-label')).to.equal('Actions');
  expect(selectCount).to.equal(1);
  expect(legacyAliasCount).to.equal(0);
});

it('preserves a consumer menu header/list/footer, live regions, focus order, and supplied name', async () => {
  const el = (await fixture(html`
    <lr-dropdown aria-label="Dropdown fallback" style="--show-duration:0ms;--hide-duration:0ms">
      <button id="actions-trigger" slot="trigger">Actions</button>
      <lr-menu label="Filter actions">
        <input id="filter" slot="header" aria-label="Filter actions" />
        <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
        <button id="apply" slot="footer">Apply</button>
      </lr-menu>
    </lr-dropdown>
  `)) as LyraDropdown;
  const supplied = el.querySelector('lr-menu') as LyraMenu;
  await el.show();
  await supplied.updateComplete;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  await waitUntil(
    () => !popup.hasAttribute('data-hidden'),
    'the contained menu becomes focusable after placement',
  );
  const list = supplied.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
  const header = supplied.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
  const footer = supplied.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  const filter = supplied.querySelector('#filter') as HTMLInputElement;
  const apply = supplied.querySelector('#apply') as HTMLButtonElement;

  expect(popup.getAttribute('role')).to.equal(null);
  expect(list.getAttribute('role')).to.equal('menu');
  expect(list.getAttribute('aria-label')).to.equal('Filter actions');
  expect(filter.assignedSlot?.name).to.equal('header');
  expect(apply.assignedSlot?.name).to.equal('footer');
  expect(getComputedStyle(header).display).to.not.equal('none');
  expect(getComputedStyle(footer).display).to.not.equal('none');

  const item = supplied.querySelector('lr-dropdown-item') as LyraDropdownItem;
  expect(item.getAttribute('aria-label')).to.equal('Rename');
  item.focus();
  expect(document.activeElement?.getAttribute('value')).to.equal('rename');
  const tab = new KeyboardEvent('keydown', {
    key: 'Tab',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  item.dispatchEvent(tab);
  await supplied.updateComplete;
  expect(tab.defaultPrevented).to.equal(false);
  expect(el.open).to.equal(true);
  apply.focus();
  expect(document.activeElement?.id).to.equal('apply');

  filter.slot = 'retired';
  const replacement = document.createElement('input');
  replacement.id = 'replacement-filter';
  replacement.slot = 'header';
  replacement.setAttribute('aria-label', 'Replacement filter');
  supplied.append(replacement);
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await supplied.updateComplete;
  expect(item.getAttribute('aria-label')).to.equal('Rename');
  expect(replacement.assignedSlot?.name).to.equal('header');
  expect(filter.assignedSlot?.name ?? null).to.equal(null);
  await expect(el).to.be.accessible();
});

it('uses the dropdown label only as a consumer menu fallback', async () => {
  const el = (await fixture(html`
    <lr-dropdown aria-label="Dropdown actions">
      <button slot="trigger">Actions</button>
      <lr-menu><lr-dropdown-item value="rename">Rename</lr-dropdown-item></lr-menu>
    </lr-dropdown>
  `)) as LyraDropdown;
  const supplied = el.querySelector('lr-menu') as LyraMenu;
  await el.updateComplete;
  await supplied.updateComplete;
  const list = supplied.shadowRoot!.querySelector('[role="menu"]')!;
  expect(list.getAttribute('aria-label')).to.equal('Dropdown actions');

  supplied.label = 'Supplied actions';
  await supplied.updateComplete;
  expect(list.getAttribute('aria-label')).to.equal('Supplied actions');
  supplied.setAttribute('aria-label', 'Host-owned actions');
  await supplied.updateComplete;
  expect(list.getAttribute('aria-label')).to.equal('Host-owned actions');
});

it('rejoins the contained menu engine after an open dropdown is reparented', async () => {
  const el = await basic();
  const fixtureParent = el.parentElement!;
  trigger(el).click();
  await el.updateComplete;
  const engine = el.shadowRoot!.querySelector('lr-menu[part~="menu"]') as LyraMenu;
  await engine.updateComplete;
  expect(engine.dropdownOpen).to.equal(true);

  el.remove();
  expect(engine.dropdownOpen).to.equal(false);
  fixtureParent.append(el);
  await el.updateComplete;
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await engine.updateComplete;

  expect(el.open).to.equal(true);
  expect(engine.dropdownOpen).to.equal(true);
  engine.focusContained('last');
  await waitUntil(
    () => document.activeElement?.getAttribute('value') === 'delete',
    'the reconnected popup restores its selected roving item after placement',
  );
  expect((document.activeElement as HTMLElement).getAttribute('value')).to.equal('delete');
});

it('uses the direct-item WA submenu shape for nested keyboard selection and one outer lr-select', async () => {
  const el = (await fixture(html`
    <lr-dropdown>
      <button slot="trigger">Actions</button>
      <lr-dropdown-item id="share">
        Share
        <lr-dropdown-item slot="submenu" value="email">Email</lr-dropdown-item>
        <lr-dropdown-item slot="submenu" value="copy">Copy link</lr-dropdown-item>
      </lr-dropdown-item>
      <lr-dropdown-item value="move">Move</lr-dropdown-item>
    </lr-dropdown>
  `)) as LyraDropdown;
  const parent = el.querySelector('#share') as LyraDropdownItem;
  trigger(el).click();
  await el.updateComplete;
  await parent.updateComplete;

  parent.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowRight',
    bubbles: true,
    composed: true,
    cancelable: true,
  }));
  await parent.updateComplete;
  expect(parent.submenuOpen).to.equal(true);
  await waitUntil(
    () => (document.activeElement as HTMLElement | null)?.getAttribute('value') === 'email',
    'the submenu did not focus its first item after deferred placement',
  );
  expect((document.activeElement as HTMLElement).getAttribute('value')).to.equal('email');

  let selectedValue = '';
  let selectCount = 0;
  let legacyAliasCount = 0;
  el.addEventListener('lr-select', (event) => {
    selectedValue = event.detail.item.value;
    selectCount += 1;
  });
  el.addEventListener('lr-menu-select', () => {
    legacyAliasCount += 1;
  });
  (document.activeElement as LyraDropdownItem).select();
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await el.updateComplete;
  expect(selectedValue).to.equal('email');
  expect(selectCount).to.equal(1);
  expect(legacyAliasCount).to.equal(0);
  expect(el.open).to.equal(false);
  expect((document.activeElement as HTMLElement).textContent).to.equal('Actions');
});

it('mirrors submenu arrows and preserves the safe pointer corridor under RTL', async () => {
  const el = (await fixture(html`
    <lr-dropdown dir="rtl">
      <button slot="trigger">Actions</button>
      <lr-dropdown-item id="share">
        <span id="share-label">Share</span>
        <lr-dropdown-item slot="submenu" value="email">Email</lr-dropdown-item>
      </lr-dropdown-item>
      <lr-dropdown-item value="move">Move</lr-dropdown-item>
    </lr-dropdown>
  `)) as LyraDropdown;
  const parent = el.querySelector('#share') as LyraDropdownItem;
  trigger(el).click();
  await el.updateComplete;
  await parent.updateComplete;

  parent.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowLeft',
    bubbles: true,
    composed: true,
    cancelable: true,
  }));
  await parent.updateComplete;
  expect(parent.submenuOpen).to.equal(true);
  await waitUntil(
    () => (document.activeElement as HTMLElement | null)?.getAttribute('value') === 'email',
    'the RTL submenu did not focus its first item after deferred placement',
  );
  expect((document.activeElement as HTMLElement).getAttribute('value')).to.equal('email');

  (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowRight',
    bubbles: true,
    composed: true,
    cancelable: true,
  }));
  await parent.updateComplete;
  expect(parent.submenuOpen).to.equal(false);
  await waitUntil(
    () => (document.activeElement as HTMLElement | null)?.id === 'share',
    'submenu focus returns once its outer dropdown has completed placement',
  );
  expect((document.activeElement as HTMLElement).id).to.equal('share');

  // Pointer intent opens after 150ms. Leaving the outer list schedules a 300ms close; reaching
  // the submenu before that deadline cancels it, which is the safe-corridor behavior.
  parent.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true }));
  await waitUntil(() => parent.submenuOpen, 'pointer intent opened the submenu', { timeout: 2000 });
  expect(parent.submenuOpen).to.equal(true);
  const engine = el.shadowRoot!.querySelector('lr-menu[part~="menu"]') as LyraMenu;
  const engineSlot = engine.shadowRoot!.querySelector('slot') as HTMLSlotElement;
  engineSlot.dispatchEvent(new PointerEvent('pointerleave'));
  const nestedItem = parent.querySelector('[slot="submenu"]') as LyraDropdownItem;
  nestedItem.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true }));
  // wait-reason: wait past the 300ms safe-corridor close deadline to prove it was cancelled
  await new Promise((resolve) => setTimeout(resolve, 330));
  expect(parent.submenuOpen).to.equal(true);
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, [{ target: parent, label: [parent.querySelector('#share-label')!], reason: 'The visible Share label excludes the separately navigable submenu actions.' }]);
});

for (const shape of ['direct', 'nested'] as const) {
  for (const { hoist, arrow } of [
    { hoist: false, arrow: false },
    { hoist: true, arrow: false },
    { hoist: true, arrow: true },
  ]) {
    for (const direction of ['ltr', 'rtl'] as const) {
      it(`receives pointer selection outside the popup with ${shape} submenus, hoist=${hoist}, arrow=${arrow}, ${direction}`, async () => {
        const languages = (slot: string) => html`
          <lr-dropdown-item slot=${slot} value="en">English</lr-dropdown-item>
          <lr-dropdown-item slot=${slot} value="fr">Français</lr-dropdown-item>
          <lr-dropdown-item slot=${slot} value="ar">العربية</lr-dropdown-item>
        `;
        const wrapper = await fixture<HTMLElement>(html`
          <div dir=${direction}>
            <div style="position: fixed; inset: 0; background: white;"></div>
            <div style="position: fixed; inset-block-start: 32px; inset-inline-start: 16px; inline-size: 390px; max-inline-size: calc(100vw - 32px); display: flex; justify-content: end;">
              <lr-dropdown data-lr-theme-scope
                placement="bottom-end"
                .hoist=${hoist}
                .withoutArrow=${!arrow}
                style="--show-duration: 0ms; --hide-duration: 0ms; --lr-transition-fast: 0ms;"
              >
                <button slot="trigger" type="button">Settings</button>
                <lr-dropdown-item id="language">
                  Language
                  ${shape === 'direct'
                    ? languages('submenu')
                    : html`<lr-menu slot="submenu">${languages('')}</lr-menu>`}
                </lr-dropdown-item>
              </lr-dropdown>
            </div>
          </div>
        `);
        const el = wrapper.querySelector('lr-dropdown') as LyraDropdown;
        const parent = el.querySelector('#language') as LyraDropdownItem;
        const child = el.querySelector('[value="fr"]') as LyraDropdownItem;
        const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
        const selected: string[] = [];
        el.addEventListener('lr-select', (event) => selected.push(event.detail.item.value));

        try {
          await hoverUntilMatched(trigger(el), 'the settings trigger receives the pointer');
          const triggerRect = trigger(el).getBoundingClientRect();
          await sendMouse({ type: 'click', position: [
            Math.round(triggerRect.left + triggerRect.width / 2),
            Math.round(triggerRect.top + triggerRect.height / 2),
          ] });
          await waitUntil(() => el.open && !popup.hasAttribute('data-hidden'), 'the dropdown opens');
          await hoverUntilMatched(parent, 'the submenu parent receives the pointer');
          await waitUntil(() => parent.submenuOpen, 'pointer intent opens the submenu');
          await waitUntil(() => {
            const rect = child.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 &&
              getComputedStyle(child).visibility === 'visible';
          }, 'the submenu child is visible');

          const childRect = child.getBoundingClientRect();
          const popupRect = popup.getBoundingClientRect();
          const x = Math.round(childRect.left + childRect.width / 2);
          const y = Math.round(childRect.top + childRect.height / 2);
          expect(x < popupRect.left || x > popupRect.right).to.equal(true);
          await waitUntil(
            () => document.elementFromPoint(x, y)?.closest('lr-dropdown-item')?.getAttribute('value') === 'fr',
            'the visible submenu child must receive hits outside the dropdown popup',
          );
          await hoverUntilMatched(child, 'the submenu child receives the pointer');
          const clickRect = child.getBoundingClientRect();
          await sendMouse({ type: 'click', position: [
            Math.round(clickRect.left + clickRect.width / 2),
            Math.round(clickRect.top + clickRect.height / 2),
          ] });
          await waitUntil(() => selected.length > 0 && !el.open, 'selection closes the dropdown');
          expect(selected).to.deep.equal(['fr']);
          await waitUntil(() => document.activeElement === trigger(el), 'selection returns focus to the trigger');
        } finally {
          await resetMouse();
        }
      });
    }
  }
}

const WHEEL_ATTEMPTS = 3;

/**
 * Scrolls `list` with a native wheel and waits for it to move. `waitUntil` measures a wall-clock budget,
 * so a stall of the page longer than the budget rejects the wait even though the list has scrolled by
 * the time the rejection is handled (measured: a 1.1 s main-thread stall against a 1 s wait). A healthy
 * wheel scrolls within about 20 ms, so after a timeout give the page one frame and read the list again
 * before calling the wheel unanswered, then land the pointer and send the wheel again. Three one-second
 * attempts stay inside mocha's six-second limit.
 */
async function wheelUntilScrolled(list: HTMLElement): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    await hoverUntilMatched(list, 'the scrolling list receives the pointer');
    await sendWheel({ deltaX: 0, deltaY: 300 });
    try {
      await waitUntil(
        () => list.scrollTop > 0,
        `the menu list responds to native wheel input (wheel ${attempt} of ${WHEEL_ATTEMPTS})`,
        { timeout: 1000 },
      );
      return;
    } catch (error) {
      await nextFrame();
      if (list.scrollTop > 0) return;
      if (attempt === WHEEL_ATTEMPTS) throw error;
    }
  }
}

for (const consumerMenu of [false, true]) {
  for (const arrow of [false, true]) {
    it(`keeps long menu lists scrollable within the popup, consumerMenu=${consumerMenu}, arrow=${arrow}`, async () => {
      const rows = Array.from({ length: 30 }, (_, index) => html`
        <lr-dropdown-item value=${String(index)}>Action ${index + 1}</lr-dropdown-item>
      `);
      const el = await fixture<LyraDropdown>(html`
        <lr-dropdown data-lr-theme-scope .withoutArrow=${!arrow} style="--show-duration: 0ms; --hide-duration: 0ms; --lr-transition-fast: 0ms;">
          <button slot="trigger" type="button">Actions</button>
          ${consumerMenu ? html`
            <lr-menu>
              <button slot="header" type="button">Filter actions</button>
              ${rows}
              <button slot="footer" type="button">Manage actions</button>
            </lr-menu>
          ` : rows}
        </lr-dropdown>
      `);
      const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
      popup.style.maxBlockSize = '180px';
      const selected: string[] = [];
      el.addEventListener('lr-select', (event) => selected.push(event.detail.item.value));

      try {
        await el.show();
        const menu = el.getMenu()!;
        await menu.updateComplete;
        const list = menu.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
        const popupRect = popup.getBoundingClientRect();
        const listRect = list.getBoundingClientRect();
        expect(list.scrollHeight).to.be.greaterThan(list.clientHeight);
        expect(listRect.top).to.be.at.least(popupRect.top);
        expect(listRect.bottom).to.be.at.most(popupRect.bottom);
        expect(popup.scrollHeight).to.be.at.most(popup.clientHeight + 1);
        for (const slot of ['header', 'footer']) {
          const control = el.querySelector(`[slot="${slot}"]`);
          if (control) {
            const rect = control.getBoundingClientRect();
            expect(rect.top).to.be.at.least(popupRect.top);
            expect(rect.bottom).to.be.at.most(popupRect.bottom);
          }
        }

        await wheelUntilScrolled(list);
        (el.querySelector('[value="0"]') as LyraDropdownItem).focus();
        await sendKeys({ press: 'End' });
        const last = el.querySelector('[value="29"]') as LyraDropdownItem;
        await waitUntil(
          () => document.activeElement === last && list.scrollTop >= list.scrollHeight - list.clientHeight - 1,
          'End focuses and reveals the last menu item',
        );
        await hoverUntilMatched(last, 'the last item receives the pointer after scrolling');
        const rect = last.getBoundingClientRect();
        await sendMouse({ type: 'click', position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ] });
        await waitUntil(() => selected.length > 0 && !el.open, 'the last item can be selected');
        expect(selected).to.deep.equal(['29']);
      } finally {
        await resetMouse();
      }
    });
  }
}

it('maps hoist and sync into positioning and exposes an immediate reposition method', async () => {
  const el = (await fixture(html`
    <lr-dropdown hoist sync="width">
      <button slot="trigger" style="inline-size: 180px">Actions</button>
      <lr-dropdown-item>Rename</lr-dropdown-item>
    </lr-dropdown>
  `)) as LyraDropdown;
  el.show();
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  expect(popup.style.position).to.equal('fixed');
  expect(Math.round(popup.getBoundingClientRect().width)).to.equal(
    Math.round(trigger(el).getBoundingClientRect().width),
  );
  expect(() => el.reposition()).not.to.throw();
});

it('matches a synchronized width to a trigger wider than the default popup maximum', async () => {
  const el = await fixture<LyraDropdown>(html`
    <lr-dropdown sync="width">
      <button slot="trigger" style="inline-size: 500px">Actions</button>
      <lr-dropdown-item>Rename</lr-dropdown-item>
    </lr-dropdown>
  `);
  await el.show();
  const width = () => Math.round(el.shadowRoot!.querySelector('[part~="popup"]')!.getBoundingClientRect().width);
  await waitUntil(() => width() === 500, `the popup is ${width()}px wide`);
  el.style.setProperty('--max-width', '400px');
  await waitUntil(() => width() === 400, 'an own maximum still counts');
});

it('positions a hoisted popup directly under its trigger under a backdrop-filter ancestor', async () => {
  // Regression test for the shared positioner (src/internal/positioner.ts): in WebKit,
  // `backdrop-filter` establishes a containing block for a `position: fixed` descendant, and
  // Floating UI's own containing-block detection missed it there, so a hoisted popup landed far
  // outside the viewport. lr-select's own listbox is the reported repro; this proves the fix at
  // the shared positioner also covers a non-select hoisted overlay.
  const panel = await fixture<HTMLElement>(html`
    <div
      style="position: absolute; inset-block-start: 24px; inset-inline-end: 40px;
        inline-size: 260px; block-size: 200px; backdrop-filter: blur(8px);"
    >
      <lr-dropdown hoist>
        <button slot="trigger">Actions</button>
        <lr-dropdown-item>Rename</lr-dropdown-item>
      </lr-dropdown>
    </div>
  `);
  const el = panel.querySelector('lr-dropdown') as LyraDropdown;
  el.show();
  await el.updateComplete;
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  await waitUntil(() => popup.style.left !== '', 'the hoisted popup is positioned');

  const triggerRect = trigger(el).getBoundingClientRect();
  const popupRect = popup.getBoundingClientRect();
  expect(
    popupRect.left,
    'a backdrop-filter ancestor must not shift the hoisted popup away from its trigger',
  ).to.be.closeTo(triggerRect.left, 2);
  expect(popupRect.left, 'the popup must stay inside the viewport').to.be.at.least(-1);
  expect(popupRect.right, 'the popup must stay inside the viewport').to.be.at.most(
    window.innerWidth + 1,
  );
});

it('uses absolute positioning by default and treats containingElement as inside light dismiss', async () => {
  const containing = document.createElement('div');
  const inside = document.createElement('button');
  inside.textContent = 'Inside containing element';
  containing.append(inside);
  document.body.append(containing);
  try {
    const el = await basic();
    el.containingElement = containing;
    el.show();
    await el.updateComplete;
    const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
    expect(popup.style.position).to.equal('absolute');

    inside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open).to.equal(true);

    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open).to.equal(false);
  } finally {
    containing.remove();
  }
});

it('lets a pointer activation on a for target close the open dropdown without reopening it', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="external-pointer-dropdown">External trigger</button>
      <lr-dropdown
        for="external-pointer-dropdown"
        style="--show-duration: 0ms; --hide-duration: 0ms"
      >
        <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
      </lr-dropdown>
    </div>
  `);
  const trigger = wrapper.querySelector<HTMLButtonElement>('#external-pointer-dropdown')!;
  const el = wrapper.querySelector<LyraDropdown>('lr-dropdown')!;
  await el.show();
  let shows = 0;
  el.addEventListener('lr-show', () => shows += 1);
  const rect = trigger.getBoundingClientRect();

  try {
    await sendMouse({
      type: 'move',
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'up' });
    await el.updateComplete;

    expect({ open: el.open, shows }).to.deep.equal({ open: false, shows: 0 });
  } finally {
    await resetMouse();
  }
});

it('opens from menu arrow keys on an external for trigger and focuses the requested edge item', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="external-keyboard-dropdown">External trigger</button>
      <lr-dropdown
        for="external-keyboard-dropdown"
        style="--show-duration: 0ms; --hide-duration: 0ms"
      >
        <lr-dropdown-item value="first">First</lr-dropdown-item>
        <lr-dropdown-item value="disabled" disabled>Disabled</lr-dropdown-item>
        <lr-dropdown-item value="last">Last</lr-dropdown-item>
      </lr-dropdown>
    </div>
  `);
  const external = wrapper.querySelector<HTMLButtonElement>('#external-keyboard-dropdown')!;
  const el = wrapper.querySelector<LyraDropdown>('lr-dropdown')!;
  const [first, , last] = items(el);

  external.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.equal(true);
  await waitUntil(() => document.activeElement === first, 'first item did not receive focus');

  await el.hide({ focusTrigger: false });
  external.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowUp',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  await waitUntil(() => document.activeElement === last, 'last item did not receive focus');
});

it('uses an external `for` anchor while keeping the slotted trigger as the focus-return owner', async () => {
  const wrapper = await fixture(html`
    <div style="position: relative">
      <button id="external" style="position: absolute; inset-inline-start: 240px">Anchor</button>
      <lr-dropdown for="external">
        <button slot="trigger">Actions</button>
        <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
      </lr-dropdown>
    </div>
  `);
  const el = wrapper.querySelector('lr-dropdown') as LyraDropdown;
  el.show();
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const popup = el.shadowRoot!.querySelector('[part~="popup"]') as HTMLElement;
  expect(Math.abs(popup.getBoundingClientRect().left - wrapper.querySelector('#external')!.getBoundingClientRect().left)).to.be.lessThan(2);

  (el.querySelector('lr-dropdown-item') as LyraDropdownItem).select();
  await el.updateComplete;
  expect((document.activeElement as HTMLElement).textContent).to.equal('Actions');
});

it('is accessible populated and open with mapped items', async () => {
  const el = await basic('disabled');
  await expect(el).to.be.accessible();
  trigger(el).click();
  await el.updateComplete;
  // LyraDropdown extends LyraPopover, so opening it starts the inherited WAAPI fade
  // (animateRegistered() on its own `[part~="popup"]`), still running right after the click
  // settles. Left running, axe's color-contrast check factors in the popup's current
  // (transitional) opacity, so sampling mid-fade blends its text and background toward each other
  // and reports a false "serious" violation. Finishing it outright matches the idiom
  // overlay.test.ts already uses for this same kind of reveal animation.
  el.shadowRoot!.querySelector('[part~="popup"]')?.getAnimations().forEach((animation) => animation.finish());
  await expect(el).to.be.accessible();
});

// Lit resolves `updateComplete` to `false` when a render scheduled another render. Closing an
// overlay used to do exactly that: the paint-gating `anchorPositioned` state was cleared from
// `updated()`, after the update had completed, costing an extra render that changed nothing
// visible and emitting Lit's change-in-update warning to every consumer on a dev build.
// Asserting the boolean measures the wasted render directly, rather than a console message Lit
// only ever emits once per tag per page.
it('settles closing in a single render, scheduling no follow-up update', async () => {
  const el = await basic();
  const shown = oneEvent(el, 'lr-after-show');
  el.open = true;
  await el.updateComplete;
  await shown;

  el.open = false;
  expect(await el.updateComplete, 'closing scheduled a second render').to.be.true;
});

// The render tree carries two independent slots (the named `trigger` slot inherited from
// `<lr-popover>`, and the default content slot this describe block is about), each firing its OWN
// initial `slotchange` in a real browser, in no order this suite should rely on. Filtering on
// `e.target`'s slot name targets exactly the content slot -- the trigger's own initial event is
// left alone and unrelated to this defect.
const isContentSlot = (event: Event): boolean =>
  (event.target as HTMLSlotElement | null)?.getAttribute('name') === null;

describe('collecting an already-slotted consumer menu without relying on the initial slotchange', () => {
  it('adopts an already-slotted <lr-menu> as the contained engine when the content slot initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment, but fires normally for every later mutation to an already-connected slot. This
    // suite runs in a real browser, which DOES fire the initial event too -- so to reproduce the
    // happy-dom condition deterministically here, swallow only THAT first content-slot event with
    // a capture-phase listener on the render root (capture-phase fires on the way down to the
    // <slot> itself, before the slot's own bubble-phase `@slotchange` binding
    // (`onContentSlotChange`) ever sees it), then remove the interceptor so every later event --
    // including the ordinary reassignment `<lr-dropdown>` itself triggers when it swaps
    // `renderPopupContent()` from the generated-wrapper branch to the bare-slot branch once the
    // menu is adopted -- is delivered exactly as it would be for a real, un-suppressed slotchange.
    // A persistent (never-removed) interceptor over-suppresses that later, unrelated reassignment
    // traffic too, which defeats the component's own self-healing and produces a false failure
    // unrelated to this defect.
    const button = document.createElement('button');
    button.slot = 'trigger';
    button.textContent = 'Actions';
    const menu = document.createElement('lr-menu') as LyraMenu;
    menu.label = 'Actions';
    const item = document.createElement('lr-dropdown-item') as LyraDropdownItem;
    item.value = 'rename';
    item.textContent = 'Rename';
    menu.append(item);
    const el = document.createElement('lr-dropdown') as LyraDropdown;
    el.append(button, menu);
    document.body.append(el);
    // Synchronously after connect: `renderRoot` already exists (created in the constructor,
    // before the first render), well before the browser can dispatch the initial event.
    let intercepted = 0;
    const interceptor = (e: Event): void => {
      if (!isContentSlot(e)) return;
      intercepted++;
      e.stopImmediatePropagation();
      el.renderRoot!.removeEventListener('slotchange', interceptor, { capture: true });
    };
    el.renderRoot!.addEventListener('slotchange', interceptor, { capture: true });
    try {
      await el.updateComplete;
      // Give a real initial slotchange (queued around slot assignment) time to arrive and be
      // swallowed, so the assertions below only see whatever `firstUpdated()` alone collected.
      await waitUntil(() => intercepted > 0, 'the initial content slotchange arrived');
      await nextFrame();
      expect(
        intercepted,
        "a real browser does fire the content slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all"
      ).to.equal(1);
      await waitUntil(
        () => el.getMenu() === menu,
        "firstUpdated() collected the already-slotted consumer menu, with no slotchange ever reaching the component's own listener"
      );
      expect(
        el.shadowRoot!.querySelector('[part~="menu"]') === null,
        'no second, generated <lr-menu> wraps the consumer-supplied one'
      ).to.equal(true);
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection still adopts the consumer menu exactly once', async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed
    // initial `slotchange` fire for the same assignment. The diagnostic listener below proves the
    // second (real) firing actually happened, so this test exercises the double-invocation path
    // it claims to, rather than accidentally passing because the browser only fired the event
    // once.
    const button = document.createElement('button');
    button.slot = 'trigger';
    button.textContent = 'Actions';
    const menu = document.createElement('lr-menu') as LyraMenu;
    menu.label = 'Actions';
    const item = document.createElement('lr-dropdown-item') as LyraDropdownItem;
    item.value = 'rename';
    item.textContent = 'Rename';
    menu.append(item);
    const el = document.createElement('lr-dropdown') as LyraDropdown;
    el.append(button, menu);
    document.body.append(el);
    let realContentSlotchangeCount = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        if (isContentSlot(e)) realContentSlotchangeCount++;
      },
      { capture: true }
    );
    try {
      await el.updateComplete;
      await waitUntil(() => realContentSlotchangeCount > 0, 'the initial content slotchange arrived');
      expect(
        realContentSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      expect(el.getMenu() === menu, 'the declaratively-slotted menu is adopted exactly once').to.equal(true);
      expect(
        el.shadowRoot!.querySelector('[part~="menu"]') === null,
        'no second, generated <lr-menu> wraps the consumer-supplied one'
      ).to.equal(true);
      // A double-managed containment handoff would leave the menu re-released/re-adopted with a
      // stale owner instead of this stable, single-owner outcome.
      expect(menu.dropdownOwner === el, 'the consumer menu is owned by the dropdown exactly once').to.equal(true);
    } finally {
      el.remove();
    }
  });
});

it('uses without-arrow as the dropdown arrow control', async () => {
  const el = await basic();
  expect(el.withoutArrow).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part~="arrow"]') !== null).to.equal(true);
  el.withoutArrow = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part~="arrow"]') === null).to.equal(true);
  el.removeAttribute('without-arrow');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part~="arrow"]') !== null).to.equal(true);
  expect(el.withoutArrow).to.equal(false);
});


it('does not reacquire consumer menu ownership after removal before its first update', async () => {
  const parent = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-dropdown') as LyraDropdown;
  el.innerHTML = '<button slot="trigger">Actions</button><lr-menu><lr-menu-item>First</lr-menu-item></lr-menu>';
  const menu = el.querySelector('lr-menu') as LyraMenu;
  parent.append(el);
  el.remove();
  await el.updateComplete;
  await Promise.resolve();
  expect(menu.dropdownOwner === null, 'detached initial collection must leave consumer ownership released').to.equal(true);
  expect(menu.dropdownContained).to.equal(false);
  parent.append(el);
  await el.updateComplete;
  await waitUntil(() => menu.dropdownOwner === el && menu.dropdownContained);
  expect(el.getMenu() === menu).to.equal(true);
});

it('ignores a queued notification from a replaced content slot', async () => {
  const el = await fixture<LyraDropdown>(html`<lr-dropdown aria-label="Actions"><button slot="trigger">Actions</button></lr-dropdown>`);
  const previousSlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([name])')!;
  const menu = document.createElement('lr-menu');
  menu.innerHTML = '<lr-menu-item>Rename</lr-menu-item>';
  el.append(menu);
  await waitUntil(() => el.getMenu() === menu);
  await el.updateComplete;
  expect(previousSlot.isConnected).to.equal(false);
  // A browser may deliver an already-queued event after Lit replaced this slot's branch.
  previousSlot.dispatchEvent(new Event('slotchange'));
  expect(el.getMenu() === menu).to.equal(true);
  expect(menu.dropdownOwner === el).to.equal(true);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('lr-menu').length).to.equal(0);
});

it('defers detached slot changes and collects the latest consumer menu on reconnect', async () => {
  const parent = await fixture<HTMLDivElement>(html`<div><lr-dropdown aria-label="Actions"><button slot="trigger">Actions</button><lr-menu><lr-menu-item>Original</lr-menu-item></lr-menu></lr-dropdown></div>`);
  const el = parent.querySelector<LyraDropdown>('lr-dropdown')!;
  const original = el.querySelector('lr-menu')!;
  await waitUntil(() => el.getMenu() === original);
  await el.updateComplete;
  const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([name])')!;
  el.remove();
  const replacement = document.createElement('lr-menu');
  replacement.innerHTML = '<lr-menu-item value="replacement">Replacement</lr-menu-item>';
  original.replaceWith(replacement);
  slot.dispatchEvent(new Event('slotchange'));
  expect(el.getMenu() === null).to.equal(true);
  expect(original.dropdownOwner === null).to.equal(true);
  expect(original.dropdownContained).to.equal(false);
  expect(replacement.dropdownOwner === null).to.equal(true);
  await Promise.resolve();
  parent.append(el);
  await waitUntil(() => el.getMenu() === replacement && replacement.dropdownOwner === el);
  expect(replacement.dropdownContained).to.equal(true);
  await el.show();
  expect(replacement.dropdownOpen).to.equal(true);
  await expect(el).to.be.accessible();
  const selected = oneEvent(el, 'lr-select');
  replacement.querySelector<HTMLElement>('lr-menu-item')!.click();
  expect((await selected as CustomEvent<{ item: HTMLElement }>).detail.item.getAttribute('value')).to.equal('replacement');
  await el.hide();
});

it('defers a re-entrant reconnect triggered while releasing its consumer menu on disconnect', async () => {
  const parent = await fixture<HTMLDivElement>(html`<div>
    <lr-dropdown aria-label="Actions">
      <button slot="trigger">Actions</button>
      <lr-menu><lr-menu-item value="one">One</lr-menu-item></lr-menu>
    </lr-dropdown>
  </div>`);
  const el = parent.querySelector<LyraDropdown>('lr-dropdown')!;
  const menu = el.querySelector<LyraMenu>('lr-menu')!;
  await waitUntil(() => el.getMenu() === menu);
  await el.updateComplete;

  let reentered = false;
  let current = menu.dropdownOwner;
  Object.defineProperty(menu, 'dropdownOwner', {
    configurable: true,
    get: () => current,
    set: (value: LyraMenu['dropdownOwner']) => {
      current = value;
      if (value === null && !reentered) {
        reentered = true;
        parent.append(el);
      }
    },
  });
  try {
    el.remove();
    await waitUntil(() => el.getMenu() === menu && menu.dropdownOwner === el, 'replayed connect re-adopts the menu');
    expect(reentered).to.equal(true);
    expect(menu.dropdownContained).to.equal(true);
    trigger(el).click();
    await waitUntil(() => el.open && menu.dropdownOpen, 'trigger interaction survives re-entrant reconnect');
    await el.hide();
  } finally {
    Reflect.deleteProperty(menu, 'dropdownOwner');
    menu.dropdownOwner = current;
  }
});

it('leaves modified, composing, and consumed trigger arrows to their owner', async () => {
  const el = await basic();
  const button = trigger(el);
  for (const options of [
    { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true },
    { isComposing: true }, { keyCode: 229 },
  ]) {
    const arrow = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true, ...options });
    button.dispatchEvent(arrow);
    expect(arrow.defaultPrevented).to.be.false;
    expect(el.open).to.be.false;
  }
  button.addEventListener('keydown', event => event.preventDefault(), { once: true });
  button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
  expect(el.open).to.be.false;
});

it('keeps menu trigger ARIA under the popover-only hover-card keyword and opens on hover', async () => {
  const el = (await fixture(html`
    <lr-dropdown trigger="hover-card">
      <button slot="trigger">Actions</button>
      <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
    </lr-dropdown>
  `)) as LyraDropdown;
  await el.updateComplete;
  const button = trigger(el);
  expect(button.getAttribute('aria-haspopup')).to.equal('menu');
  expect(button.getAttribute('aria-expanded')).to.equal('false');
  const shown = oneEvent(el, 'lr-after-show');
  await hoverUntilMatched(button, 'trigger hovered');
  await shown;
  expect(el.open).to.be.true;
  expect(button.getAttribute('aria-expanded')).to.equal('true');
  await resetMouse();
});

it('keeps the flush distance default for a blank or removed distance attribute', async () => {
  const el = await basic();
  el.setAttribute('distance', '');
  expect(el.distance).to.equal(0);
  el.setAttribute('distance', '4');
  expect(el.distance).to.equal(4);
  el.removeAttribute('distance');
  expect(el.distance).to.equal(0);
});

it('leaves focus on an authored autofocus control instead of the active item on click open', async () => {
  const el = (await fixture(html`
    <lr-dropdown style="--show-duration:0ms;--hide-duration:0ms">
      <button slot="trigger">Actions</button>
      <lr-menu>
        <input slot="header" aria-label="Filter actions" autofocus />
        <lr-dropdown-item value="rename">Rename</lr-dropdown-item>
      </lr-menu>
    </lr-dropdown>
  `)) as LyraDropdown;
  const filter = el.querySelector('input')!;
  await focusAfterPointer(trigger(el));
  const shown = oneEvent(el, 'lr-after-show');
  trigger(el).click();
  await shown;
  await waitUntil(() => document.activeElement === filter, 'the autofocus control lost focus to the menu item');
  await nextFrame();
  expect(document.activeElement?.localName).to.equal('input');
  await el.hide({ focusTrigger: false });
});

it('focuses a for, forElement, or wrapped trigger control from focusOnTrigger()', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <button id="dropdown-focus-owner">Owner</button>
      <button id="dropdown-element-owner">Element owner</button>
      <lr-dropdown for="dropdown-focus-owner"><lr-dropdown-item>One</lr-dropdown-item></lr-dropdown>
      <lr-dropdown><div slot="trigger"><button id="dropdown-wrapped">Wrapped</button></div><lr-dropdown-item>One</lr-dropdown-item></lr-dropdown>
    </div>
  `);
  const [external, wrapped] = Array.from(wrapper.querySelectorAll('lr-dropdown'));
  await external!.updateComplete;
  external!.focusOnTrigger();
  expect(document.activeElement?.id).to.equal('dropdown-focus-owner');
  external!.forElement = wrapper.querySelector<HTMLButtonElement>('#dropdown-element-owner');
  await external!.updateComplete;
  external!.focusOnTrigger();
  expect(document.activeElement?.id).to.equal('dropdown-element-owner');
  await wrapped!.updateComplete;
  wrapped!.focusOnTrigger();
  expect(document.activeElement?.id).to.equal('dropdown-wrapped');
});

describe('default arrow geometry', () => {
  for (const placement of ['top', 'bottom', 'left', 'right'] as const) {
    it(`lets the default arrow tip touch, not cover, the trigger on the ${placement}`, async () => {
      const el = (await fixture(html`
        <lr-dropdown placement=${placement}
          style="position: fixed; left: 300px; top: 260px; --show-duration: 0ms; --hide-duration: 0ms">
          <button slot="trigger">Actions</button>
          <lr-dropdown-item value="one">One</lr-dropdown-item>
        </lr-dropdown>
      `)) as LyraDropdown;
      expect(el.distance).to.equal(0);
      const popup = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
      const arrow = el.shadowRoot!.querySelector<HTMLElement>('[part~="arrow"]')!;
      try {
        await el.show();
        await waitUntil(() => !popup.hasAttribute('data-hidden'), 'the popup was never placed');
        await waitUntil(() => (arrow.getAttribute('part') ?? '').split(' ').includes(`arrow-${placement}`));
        const button = trigger(el).getBoundingClientRect();
        const tip = arrow.getBoundingClientRect();
        // Positive when the tip stops short of the trigger edge, negative when it covers it.
        const gap = {
          bottom: tip.top - button.bottom,
          top: button.top - tip.bottom,
          left: button.left - tip.right,
          right: tip.left - button.right,
        }[placement];
        expect(gap, `arrow tip to trigger edge on the ${placement}`).to.be.at.least(-1);
        expect(gap, `arrow tip to trigger edge on the ${placement}`).to.be.at.most(1);
      } finally {
        await el.hide({ focusTrigger: false });
      }
    });
  }

  it('lets the default arrow tip touch the trigger inside zoomed content', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="zoom: 2; inline-size: 200px; block-size: 120px">
        <lr-dropdown style="--show-duration: 0ms; --hide-duration: 0ms">
          <button slot="trigger" style="margin: 10px">Actions</button>
          <lr-dropdown-item value="one">One</lr-dropdown-item>
        </lr-dropdown>
      </div>
    `);
    const el = wrapper.querySelector('lr-dropdown') as LyraDropdown;
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    const arrow = el.shadowRoot!.querySelector<HTMLElement>('[part~="arrow"]')!;
    try {
      await el.show();
      await waitUntil(() => !popup.hasAttribute('data-hidden') && popup.style.left !== '', 'the popup was never placed');
      await waitUntil(
        () => Math.abs(arrow.getBoundingClientRect().top - trigger(el).getBoundingClientRect().bottom) <= 1,
        'the zoomed arrow tip does not meet the trigger edge',
      );
    } finally {
      await el.hide({ focusTrigger: false });
    }
  });

  it('keeps the panel flush against the trigger without an arrow', async () => {
    const el = (await fixture(html`
      <lr-dropdown without-arrow style="position: fixed; left: 300px; top: 260px; --show-duration: 0ms; --hide-duration: 0ms">
        <button slot="trigger">Actions</button>
        <lr-dropdown-item value="one">One</lr-dropdown-item>
      </lr-dropdown>
    `)) as LyraDropdown;
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    try {
      await el.show();
      await waitUntil(() => !popup.hasAttribute('data-hidden'), 'the popup was never placed');
      expect(popup.getBoundingClientRect().top - trigger(el).getBoundingClientRect().bottom).to.be.closeTo(0, 1);
    } finally {
      await el.hide({ focusTrigger: false });
    }
  });
});

it('survives repeated removal before the first update and adopts the menu present at reconnection', async () => {
  const parent = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-dropdown') as LyraDropdown;
  el.innerHTML = '<button slot="trigger">Actions</button><lr-menu><lr-menu-item>First</lr-menu-item></lr-menu>';
  const original = el.querySelector('lr-menu') as LyraMenu;
  parent.append(el);
  el.remove();
  await el.updateComplete;
  parent.append(el);
  expect(() => el.remove()).not.to.throw();
  const replacement = document.createElement('lr-menu') as LyraMenu;
  replacement.innerHTML = '<lr-menu-item>Second</lr-menu-item>';
  original.replaceWith(replacement);
  parent.append(el);
  await waitUntil(() => el.getMenu() === replacement);
  expect(original.dropdownOwner === null).to.equal(true);
  expect(replacement.dropdownOwner === el).to.equal(true);
});
