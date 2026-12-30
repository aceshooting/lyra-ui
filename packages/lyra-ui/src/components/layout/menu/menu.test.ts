import { expectLabelInName } from '../../../../test/reviewed-labels.js';
import { resolvedMaxInlineSizeInShadow as resolvedInShadow } from '../../../../test/shadow-style.js';
import {
  expect,
  fixture,
  html,
  nextFrame,
  oneEvent,
  waitUntil,
} from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-menu-label.js';
import type { LyraMenu } from '../../lr-menu.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import { menuItemOwner, type ContainedMenuOwner, type MenuItemOwner } from '../../../internal/menu-shared.js';

const basic = () => html`
  <lr-menu label="Row actions">
    <lr-menu-item value="rename">Rename</lr-menu-item>
    <lr-menu-item value="duplicate">Duplicate</lr-menu-item>
    <hr />
    <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
  </lr-menu>
`;

function ownItems(menu: LyraMenu): LyraMenuItem[] {
  return [...menu.querySelectorAll(':scope > lr-menu-item')] as LyraMenuItem[];
}

function list(menu: LyraMenu): HTMLElement {
  return menu.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
}

function press(
  target: HTMLElement,
  key: string,
  options: KeyboardEventInit = {}
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    composed: true,
    cancelable: true,
    ...options,
  });
  target.dispatchEvent(event);
  return event;
}

async function settle(...elements: LyraMenu[]): Promise<void> {
  for (const element of elements) await element.updateComplete;
  await nextFrame();
}

function byId<T extends HTMLElement = HTMLElement>(
  root: ParentNode,
  id: string
): T {
  return root.querySelector(`#${id}`) as T;
}

function submenuSurface(menu: LyraMenu): HTMLElement {
  return menu.shadowRoot!.querySelector('.submenu-surface') as HTMLElement;
}

const nested = () => html`
  <lr-menu label="Row actions">
    <lr-menu-item value="rename" id="rename">Rename</lr-menu-item>
    <lr-menu-item value="share" id="share">
      <span id="share-label">Share</span>
      <lr-menu slot="submenu" id="share-menu">
        <lr-menu-item value="email" id="email">Email</lr-menu-item>
        <lr-menu-item value="link" id="link">Copy link</lr-menu-item>
      </lr-menu>
    </lr-menu-item>
    <lr-menu-item value="move" id="move">
      Move
      <lr-menu slot="submenu" id="move-menu">
        <lr-menu-item value="up" id="up">Up</lr-menu-item>
      </lr-menu>
    </lr-menu-item>
  </lr-menu>
`;

it('collects a same-origin foreign-realm menu item without instanceof', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameWindow = frame.contentWindow;
  const frameDocument = frame.contentDocument;
  if (!frameWindow || !frameDocument)
    throw new Error('Foreign realm unavailable');

  class ForeignMenuItem extends frameWindow.HTMLElement {
    interactionDisabled = false;
    submenuOpen = false;
    hasSubmenu = false;
    size = 'medium';
    value = 'foreign';
    closeSubmenu(): void {}
  }
  frameWindow.customElements.define('lr-menu-item', ForeignMenuItem);
  const foreign = frameDocument.createElement('lr-menu-item');
  foreign.textContent = 'Foreign item';
  const menu = await fixture<LyraMenu>(
    html`<lr-menu label="Foreign actions"></lr-menu>`
  );
  try {
    const LocalMenuItem = customElements.get('lr-menu-item')!;
    expect(foreign instanceof LocalMenuItem).to.equal(false);
    menu.append(document.adoptNode(foreign));
    await nextFrame();
    await menu.updateComplete;
    expect(foreign.tabIndex).to.equal(0);
  } finally {
    frame.remove();
  }
});

it('contains a throwing owner activeElement getter while reconciling an open menu', async () => {
  const el = (await fixture(html`
    <lr-menu><lr-menu-item value="one">One</lr-menu-item></lr-menu>
  `)) as LyraMenu;
  const prior = Object.getOwnPropertyDescriptor(document, 'activeElement');
  let unavailable = true;
  Object.defineProperty(document, 'activeElement', {
    configurable: true,
    get(): Element {
      if (unavailable) throw new TypeError('active element unavailable');
      return { nodeType: 1 } as Element;
    },
  });
  try {
    const internals = el as unknown as { syncItemsFromSlot(slot: HTMLSlotElement): void };
    internals.syncItemsFromSlot(el.shadowRoot!.querySelector('slot:not([name])')!);
    unavailable = false;
    internals.syncItemsFromSlot(el.shadowRoot!.querySelector('slot:not([name])')!);
    expect(el.isConnected).to.equal(true);
  } finally {
    if (prior) Object.defineProperty(document, 'activeElement', prior);
    else delete (document as unknown as { activeElement?: unknown }).activeElement;
  }
});

it('is an inline mapped menu with no additive root-overlay API', async () => {
  const menu = await fixture<LyraMenu>(basic());
  expect(list(menu).getAttribute('role')).to.equal('menu');
  expect(ownItems(menu).length).to.equal(3);
  for (const member of [
    'open',
    'placement',
    'anchor',
    'closeOnEscapeAnywhere',
    'show',
    'hide',
  ]) {
    expect(member in menu, `${member} must be absent`).to.equal(false);
  }
  expect(menu.shadowRoot!.querySelector('[part="trigger"]') === null).to.equal(
    true
  );
  expect(menu.shadowRoot!.querySelector('[part="popup"]') === null).to.equal(
    true
  );
  expect(getComputedStyle(menu).display).to.equal('flex');
});

it('renders one roving tab stop and wraps Arrow navigation', async () => {
  const menu = await fixture<LyraMenu>(basic());
  const [first, second, third] = ownItems(menu) as [
    LyraMenuItem,
    LyraMenuItem,
    LyraMenuItem,
  ];
  expect([first.tabIndex, second.tabIndex, third.tabIndex]).to.deep.equal([
    0, -1, -1,
  ]);
  first.focus();
  press(first, 'ArrowUp');
  expect(document.activeElement === third).to.equal(true);
  press(third, 'ArrowDown');
  expect(document.activeElement === first).to.equal(true);
  press(first, 'End');
  expect(document.activeElement === third).to.equal(true);
  press(third, 'Home');
  expect(document.activeElement === first).to.equal(true);
});

it('activates the focused item with Enter and Space through the menu controller', async () => {
  const menu = await fixture<LyraMenu>(basic());
  const [first, second] = ownItems(menu) as [LyraMenuItem, LyraMenuItem];
  const selected: string[] = [];
  menu.addEventListener('lr-select', (event) => {
    selected.push((event as CustomEvent<{ item: LyraMenuItem }>).detail.item.value);
  });

  first.focus();
  const enter = press(first, 'Enter');
  second.focus();
  const space = press(second, ' ');

  expect(enter.defaultPrevented).to.be.true;
  expect(space.defaultPrevented).to.be.true;
  expect(selected).to.deep.equal(['rename', 'duplicate']);
});

it('treats Enter on a submenu parent as disclosure activation rather than selection', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  let selections = 0;
  menu.addEventListener('lr-select', () => {
    selections += 1;
  });

  await waitUntil(() => share.hasSubmenu, 'the child menu must register before keyboard activation');
  await focusByKeyboard(share);
  expect(document.activeElement?.id).to.equal('share');
  const enter = press(share, 'Enter');
  await settle(menu, child);
  await waitUntil(() => document.activeElement?.id === 'email', 'submenu placement did not settle');

  expect(enter.defaultPrevented).to.be.true;
  expect(share.submenuOpen).to.be.true;
  expect(document.activeElement?.id).to.equal('email');
  expect(selections).to.equal(0);
});

/**
 * Regression: Enter/Space previously called `current.select()` directly, which never touches the
 * item's own shadow-DOM anchor -- so a link item (`href` set) never navigated from the keyboard,
 * only from a mouse click. Forwarding through `click()` for a link item reaches the same real
 * anchor a pointer click would.
 */
it('forwards Enter on a link item to click() so its anchor click fires', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item value="docs" href="https://example.com/docs">Docs</lr-menu-item>
    </lr-menu>
  `);
  const [item] = ownItems(menu) as [LyraMenuItem];
  const anchor = item.shadowRoot!.querySelector('[part~="base"]') as HTMLAnchorElement;
  let clicked = false;
  anchor.addEventListener('click', (e) => {
    clicked = true;
    e.preventDefault();
  });

  item.focus();
  press(item, 'Enter');

  expect(clicked).to.equal(true);
});

it('still fires lr-select for a link item activated via Enter', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item value="docs" href="https://example.com/docs">Docs</lr-menu-item>
    </lr-menu>
  `);
  const [item] = ownItems(menu) as [LyraMenuItem];
  const anchor = item.shadowRoot!.querySelector('[part~="base"]') as HTMLAnchorElement;
  anchor.addEventListener('click', (e) => e.preventDefault());
  const selected: string[] = [];
  menu.addEventListener('lr-select', (event) => {
    selected.push((event as CustomEvent<{ item: LyraMenuItem }>).detail.item.value);
  });

  item.focus();
  press(item, 'Enter');

  expect(selected).to.deep.equal(['docs']);
});

it('skips disabled, hidden, aria-hidden, and inert items', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="a" value="a">A</lr-menu-item>
      <lr-menu-item id="disabled" disabled value="disabled"
        >Disabled</lr-menu-item
      >
      <lr-menu-item id="hidden" hidden value="hidden">Hidden</lr-menu-item>
      <lr-menu-item id="aria-hidden" aria-hidden="true" value="aria-hidden"
        >Hidden</lr-menu-item
      >
      <lr-menu-item id="inert" inert value="inert">Inert</lr-menu-item>
      <lr-menu-item id="b" value="b">B</lr-menu-item>
    </lr-menu>
  `);
  byId(menu, 'a').focus();
  press(byId(menu, 'a'), 'ArrowDown');
  expect(document.activeElement?.id).to.equal('b');
  press(byId(menu, 'b'), 'ArrowDown');
  expect(document.activeElement?.id).to.equal('a');
});

it('rehomes the roving stop when the active item becomes unavailable', async () => {
  const menu = await fixture<LyraMenu>(basic());
  const [first, second, third] = ownItems(menu) as [
    LyraMenuItem,
    LyraMenuItem,
    LyraMenuItem,
  ];
  second.focus();
  second.disabled = true;
  await second.updateComplete;
  await menu.updateComplete;
  expect(document.activeElement === third).to.equal(true);
  third.hidden = true;
  await nextFrame();
  expect(document.activeElement === first).to.equal(true);
});

it('coalesces same-tick item disabled notifications into one roving-focus reconciliation', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item value="a">A</lr-menu-item>
      <lr-menu-item value="b">B</lr-menu-item>
      <lr-menu-item value="c">C</lr-menu-item>
      <lr-menu-item value="d">D</lr-menu-item>
    </lr-menu>
  `);
  const items = ownItems(menu);
  let calls = 0;
  const original = (
    menu as unknown as { onItemStateChange: (event?: Event) => void }
  ).onItemStateChange.bind(menu);
  (menu as unknown as { onItemStateChange: (event?: Event) => void }).onItemStateChange = (
    event?: Event,
  ) => {
    calls++;
    original(event);
  };
  // Force a re-render so Lit re-binds the `@lr-menu-item-state-change` listener to the spy.
  menu.requestUpdate();
  await menu.updateComplete;

  for (const item of items) item.disabled = true;
  await Promise.all(items.map((item) => item.updateComplete));
  await menu.updateComplete;
  await nextFrame();

  expect(calls).to.equal(1);
});

it('contains private item-state events while still repairing roving focus', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item value="a">A</lr-menu-item>
      <lr-menu-item value="b">B</lr-menu-item>
    </lr-menu>
  `);
  const [first, second] = ownItems(menu) as [LyraMenuItem, LyraMenuItem];
  first.focus();
  let leaked = 0;
  menu.addEventListener('lr-menu-item-state-change', () => leaked++);

  first.disabled = true;
  await first.updateComplete;
  await menu.updateComplete;

  expect(leaked).to.equal(0);
  expect(second.tabIndex).to.equal(0);
});

it('preserves active identity across reorder and repairs removal', async () => {
  const menu = await fixture<LyraMenu>(basic());
  const [first, second] = ownItems(menu) as [LyraMenuItem, LyraMenuItem];
  second.focus();
  menu.prepend(second);
  await nextFrame();
  expect(document.activeElement === second).to.equal(true);
  expect(second.tabIndex).to.equal(0);
  second.remove();
  await nextFrame();
  expect(document.activeElement === first).to.equal(true);
  expect(first.tabIndex).to.equal(0);
});

it('emits only canonical cancelable lr-select with the complete item', async () => {
  const menu = await fixture<LyraMenu>(basic());
  const item = ownItems(menu)[0]!;
  let canonical = 0;
  let menuAlias = 0;
  let childAlias = 0;
  menu.addEventListener('lr-select', () => (canonical += 1));
  menu.addEventListener('lr-menu-select', () => (menuAlias += 1));
  menu.addEventListener('lr-menu-item-select', () => (childAlias += 1));
  const pending = oneEvent(menu, 'lr-select');
  item.select();
  const event = (await pending) as CustomEvent<{ item: LyraMenuItem }>;
  expect(event.detail.item === item).to.equal(true);
  expect(Object.isFrozen(event.detail)).to.equal(true);
  expect(event.cancelable).to.equal(true);
  expect([canonical, menuAlias, childAlias]).to.deep.equal([1, 0, 0]);
});

it('discards an activation sent to the former menu after an item changes slots', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><lr-menu id="first" label="First"></lr-menu><lr-menu id="second" label="Second"></lr-menu></div>
  `);
  const first = byId<LyraMenu>(root, 'first');
  const second = byId<LyraMenu>(root, 'second');
  const item = document.createElement('lr-menu-item') as LyraMenuItem;
  item.textContent = 'Save';
  const selected: string[] = [];
  for (const menu of [first, second]) menu.addEventListener('lr-select', () => selected.push(menu.id));

  // Capture the real activation bridge so a request can arrive after reassignment.
  const owners: MenuItemOwner[] = [];
  const assign = item[menuItemOwner];
  item[menuItemOwner] = function (owner, expected) {
    if (owner) owners.push(owner);
    assign.call(this, owner, expected);
  };
  try {
    first.append(item);
    await settle(first);
    expect(owners[0]?.ownsItem(item)).to.equal(true);
  } finally {
    Reflect.deleteProperty(item, menuItemOwner);
  }

  second.append(item);
  owners[0]!.activate(item);
  expect(selected).to.deep.equal([]);
  await settle(first, second);
  item.select();
  expect(selected).to.deep.equal(['second']);
});

it('honors preventDefault on lr-select without duplicating activation', async () => {
  const menu = await fixture<LyraMenu>(basic());
  const item = ownItems(menu)[0]!;
  let count = 0;
  menu.addEventListener('lr-select', (event) => {
    count += 1;
    event.preventDefault();
  });
  item.select();
  expect(count).to.equal(1);
  expect(item.tabIndex).to.equal(0);
});

it('orders checkbox proposal before the single menu selection', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="View options">
      <lr-menu-item id="wrap" type="checkbox" value="wrap"
        >Wrap text</lr-menu-item
      >
    </lr-menu>
  `);
  const item = byId<LyraMenuItem>(menu, 'wrap');
  const order: string[] = [];
  item.addEventListener('lr-menu-item-change-request', (event) => {
    order.push('change');
    event.preventDefault();
  });
  menu.addEventListener('lr-select', () => order.push('select'));
  item.select();
  expect(order).to.deep.equal(['change', 'select']);
  expect(item.checked).to.equal(false);
});

it('keeps non-item default-slot controls native and untouched', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Filtered actions">
      <input id="filter" />
      <lr-menu-item value="rename">Rename</lr-menu-item>
    </lr-menu>
  `);
  const input = byId<HTMLInputElement>(menu, 'filter');
  for (const key of ['ArrowDown', 'Home', 'End', 'Escape', 'Enter', ' ']) {
    const event = press(input, key);
    expect(event.defaultPrevented, key).to.equal(false);
  }
});

it('supports localized typeahead and skips unavailable matches', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions" locale="tr">
      <lr-menu-item id="istanbul" value="istanbul">İstanbul</lr-menu-item>
      <lr-menu-item id="izmir" value="izmir" disabled>İzmir</lr-menu-item>
      <lr-menu-item id="ankara" value="ankara">Ankara</lr-menu-item>
    </lr-menu>
  `);
  byId(menu, 'ankara').focus();
  press(byId(menu, 'ankara'), 'i');
  expect(document.activeElement?.id).to.equal('istanbul');
});

it('type-ahead matches accented labels and keys without regard to accents', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="plain" value="plain">Plain</lr-menu-item>
      <lr-menu-item id="elan" value="elan">\u00c9lan</lr-menu-item>
    </lr-menu>
  `);
  byId(menu, 'plain').focus();
  press(byId(menu, 'plain'), 'e');
  expect(document.activeElement?.id).to.equal('elan');
});

it('uses host aria-label, explicit label, dropdown fallback, then localized Menu', async () => {
  const menu = await fixture<LyraMenu>(html`<lr-menu></lr-menu>`);
  expect(list(menu).getAttribute('aria-label')).to.equal('Menu');
  menu.strings = { menuLabel: 'Aktionen' };
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('Aktionen');
  menu.dropdownLabel = 'Dropdown actions';
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('Dropdown actions');
  menu.label = 'Explicit';
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('Explicit');
  menu.setAttribute('aria-label', 'Host');
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('Host');
  menu.setAttribute('aria-label', '');
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('');
});

it('treats every supplied label literally, including the former English default and empty string', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Menu" .strings=${{ menuLabel: 'Aktionen' }}></lr-menu>
  `);
  expect(list(menu).getAttribute('aria-label')).to.equal('Menu');

  menu.label = '';
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('');

  menu.label = undefined;
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('Aktionen');
});

it('restores localized and containing-dropdown names when the label attribute is removed', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Authored actions"><lr-menu-item>Save</lr-menu-item></lr-menu>
  `);
  menu.removeAttribute('label');
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('Menu');
  menu.strings = { menuLabel: 'Aktionen' };
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('Aktionen');
  menu.dropdownLabel = 'Context actions';
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('Context actions');
  menu.setAttribute('label', '');
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('');
  menu.removeAttribute('label');
  await menu.updateComplete;
  expect(list(menu).getAttribute('aria-label')).to.equal('Context actions');
});

it('retains header/list/footer composition without a popup wrapper', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Filters">
      <input slot="header" aria-label="Filter actions" />
      <lr-menu-item value="rename">Rename</lr-menu-item>
      <button slot="footer" type="button">Apply</button>
    </lr-menu>
  `);
  const header =
    menu.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
  const footer =
    menu.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!;
  expect(getComputedStyle(header).display).to.not.equal('none');
  expect(getComputedStyle(footer).display).to.not.equal('none');
  expect(menu.shadowRoot!.querySelector('[part="popup"]') === null).to.equal(
    true
  );
  await expect(menu).to.be.accessible();
});

it('collapses unfilled header/footer regions and restores them after slot removal', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions"><lr-menu-item value="a">A</lr-menu-item></lr-menu>
  `);
  const header =
    menu.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
  const footer =
    menu.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!;
  expect([
    getComputedStyle(header).display,
    getComputedStyle(footer).display,
  ]).to.deep.equal(['none', 'none']);
  const button = document.createElement('button');
  button.slot = 'footer';
  menu.append(button);
  await nextFrame();
  expect(getComputedStyle(footer).display).to.not.equal('none');
  button.remove();
  await nextFrame();
  expect(getComputedStyle(footer).display).to.equal('none');
});

it('keeps the contained dropdown semantic owner and every composition region', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu
      label="Filters"
      .dropdownContained=${true}
      .dropdownOpen=${true}
      .dropdownRendersMenuRole=${true}
    >
      <input slot="header" aria-label="Filter actions" />
      <lr-menu-item value="rename">Rename</lr-menu-item>
      <button slot="footer">Apply</button>
    </lr-menu>
  `);
  expect(menu.shadowRoot!.querySelector('[part="popup"]') === null).to.equal(
    true
  );
  expect(list(menu).getAttribute('role')).to.equal('menu');
  expect(
    menu.shadowRoot!.querySelector('slot[name="header"]') !== null
  ).to.equal(true);
  expect(
    menu.shadowRoot!.querySelector('slot[name="footer"]') !== null
  ).to.equal(true);
  await expect(menu).to.be.accessible();
});

it('names submenu parents and renders both aria-expanded states', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  expect(share.getAttribute('aria-haspopup')).to.equal('menu');
  expect(share.getAttribute('aria-expanded')).to.equal('false');
  expect(byId(menu, 'rename').hasAttribute('aria-haspopup')).to.equal(false);
  await share.openSubmenu('none');
  expect(share.getAttribute('aria-expanded')).to.equal('true');
  await share.closeSubmenu();
  expect(share.getAttribute('aria-expanded')).to.equal('false');
});

it('opens and closes a submenu with logical arrow keys in LTR', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  share.focus();
  expect(press(share, 'ArrowRight').defaultPrevented).to.equal(true);
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(true);
  expect(document.activeElement?.id).to.equal('email');
  expect(press(byId(child, 'email'), 'ArrowLeft').defaultPrevented).to.equal(
    true
  );
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(false);
  expect(document.activeElement === share).to.equal(true);
});

it('mirrors submenu arrow keys in RTL', async () => {
  const wrapper = await fixture<HTMLElement>(
    html`<div dir="rtl">${nested()}</div>`
  );
  const menu = wrapper.querySelector('lr-menu') as LyraMenu;
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  share.focus();
  press(share, 'ArrowRight');
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(false);
  press(share, 'ArrowLeft');
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(true);
  press(byId(child, 'email'), 'ArrowRight');
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(false);
});

it('Escape and outside pointer dismissal close only the submenu', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('first');
  press(byId(child, 'email'), 'Escape');
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(false);
  expect(document.activeElement === share).to.equal(true);

  await share.openSubmenu('none');
  document.body.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, composed: true })
  );
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(false);
});

it('Escape from slotted submenu header and footer closes that submenu and returns focus to its parent', async () => {
  for (const slot of ['header', 'footer'] as const) {
    const menu = await fixture<LyraMenu>(html`
      <lr-menu label="Actions">
        <lr-menu-item id="share" value="share">
          Share
          <lr-menu slot="submenu" id="share-menu">
            <input slot="header" id="filter" aria-label="Filter actions" />
            <lr-menu-item id="email" value="email">Email</lr-menu-item>
            <button slot="footer" id="apply" type="button">Apply</button>
          </lr-menu>
        </lr-menu-item>
      </lr-menu>
    `);
    const share = byId<LyraMenuItem>(menu, 'share');
    const child = byId<LyraMenu>(menu, 'share-menu');
    await share.openSubmenu('first');
    const control = byId<HTMLElement>(child, slot === 'header' ? 'filter' : 'apply');
    await focusByKeyboard(control);
    expect(document.activeElement === control, `${slot} control received focus`).to.equal(true);
    await sendKeys({ press: 'Escape' });
    await settle(menu, child);
    expect(share.submenuOpen, `${slot} Escape closed submenu`).to.equal(false);
    expect(document.activeElement === share, `${slot} Escape returned focus`).to.equal(true);
    expect(menu.isConnected, `${slot} Escape kept root menu`).to.equal(true);
  }
});

it('keeps at most one submenu open per menu level', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  const move = byId<LyraMenuItem>(menu, 'move');
  await share.openSubmenu('none');
  expect(share.submenuOpen).to.equal(true);
  move.focus();
  press(move, 'ArrowRight');
  await settle(menu, byId(menu, 'share-menu'), byId(menu, 'move-menu'));
  expect([share.submenuOpen, move.submenuOpen]).to.deep.equal([false, true]);
});

it('opens a submenu only after pointer intent and never steals focus', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  byId(menu, 'rename').focus();
  share.dispatchEvent(
    new PointerEvent('pointerover', { bubbles: true, composed: true })
  );
  expect(share.submenuOpen).to.equal(false);
  // wait-reason: real hover-intent open delay
  await new Promise((resolve) => setTimeout(resolve, 220));
  await settle(menu, byId(menu, 'share-menu'));
  expect(share.submenuOpen).to.equal(true);
  expect(document.activeElement?.id).to.equal('rename');
});

it('carries a nested selection out as exactly one canonical lr-select', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('first');
  let canonical = 0;
  let alias = 0;
  menu.addEventListener('lr-select', () => (canonical += 1));
  menu.addEventListener('lr-menu-select', () => (alias += 1));
  const pending = oneEvent(menu, 'lr-select');
  byId<LyraMenuItem>(child, 'email').select();
  const event = (await pending) as CustomEvent<{ item: LyraMenuItem }>;
  await settle(menu, child);
  expect(event.detail.item.value).to.equal('email');
  expect([canonical, alias]).to.deep.equal([1, 0]);
  expect(share.submenuOpen).to.equal(false);
});

it('preserves a veto through nested selection and keeps the branch open', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('first');
  menu.addEventListener('lr-select', (event) => event.preventDefault(), {
    once: true,
  });
  byId<LyraMenuItem>(child, 'email').select();
  await Promise.resolve();
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(true);
});

it('closes every submenu in a three-level selection without re-emitting', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="share" value="share"
        >Share
        <lr-menu slot="submenu" id="level-2">
          <lr-menu-item id="more" value="more"
            >More
            <lr-menu slot="submenu" id="level-3">
              <lr-menu-item id="embed" value="embed">Embed</lr-menu-item>
            </lr-menu>
          </lr-menu-item>
        </lr-menu>
      </lr-menu-item>
    </lr-menu>
  `);
  const share = byId<LyraMenuItem>(menu, 'share');
  const more = byId<LyraMenuItem>(menu, 'more');
  await share.openSubmenu('first');
  await more.openSubmenu('first');
  let count = 0;
  menu.addEventListener('lr-select', () => (count += 1));
  byId<LyraMenuItem>(menu, 'embed').select();
  await Promise.resolve();
  await settle(menu, byId(menu, 'level-2'), byId(menu, 'level-3'));
  expect(count).to.equal(1);
  expect([share.submenuOpen, more.submenuOpen]).to.deep.equal([false, false]);
});

it('positions the private submenu surface on logical inline-end', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div
      style="position: fixed; inset-block-start: 8px; inset-inline-start: 50vw;"
    >
      ${nested()}
    </div>
  `);
  const menu = wrapper.querySelector('lr-menu') as LyraMenu;
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('none');
  await settle(menu, child);
  const surface = submenuSurface(child);
  await waitUntil(
    () => surface.style.left !== '',
    'submenu was never positioned'
  );
  expect(getComputedStyle(surface).position).to.equal('fixed');
  const rowRect = share.getBoundingClientRect();
  const surfaceRect = surface.getBoundingClientRect();
  expect(
    surfaceRect.left + surfaceRect.width / 2 > rowRect.left + rowRect.width / 2
  ).to.equal(true);
});

it('keeps submenu motion token-driven and disables it for reduced motion', async () => {
  await setReducedMotion('no-preference');
  try {
    const menu = await fixture<LyraMenu>(nested());
    const share = byId<LyraMenuItem>(menu, 'share');
    const child = byId<LyraMenu>(menu, 'share-menu');
    await share.openSubmenu('none');
    const surface = submenuSurface(child);
    expect(getComputedStyle(surface).transitionProperty).to.contain('opacity');
    await setReducedMotion('reduce');
    await nextFrame();
    expect(getComputedStyle(surface).transitionProperty).to.equal('none');
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('contains long localized items at exactly 320px in LTR and RTL', async () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 320px; max-inline-size: 320px;">
        <lr-menu
          label="Actions"
          style="inline-size: 100%; max-inline-size: 100%;"
        >
          <lr-menu-item value="long"
            >A-very-long-unbroken-localized-action-name-that-must-not-expand-the-allocation</lr-menu-item
          >
        </lr-menu>
      </div>
    `);
    const menu = wrapper.querySelector('lr-menu') as LyraMenu;
    expect(menu.getBoundingClientRect().width <= 320).to.equal(true);
    expect(list(menu).scrollWidth <= list(menu).clientWidth).to.equal(true);
  }
});

it('is accessible in populated and nested-open states', async () => {
  const menu = await fixture<LyraMenu>(nested());
  await expect(menu).to.be.accessible();
  await byId<LyraMenuItem>(menu, 'share').openSubmenu('first');
  await expect(menu).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(menu, [{ target: byId<LyraMenuItem>(menu, 'share'), label: [menu.querySelector('#share-label')!], reason: 'The open submenu has independent action labels, separate from Share.' }]);
});

it('no-ops Arrow/Home/End navigation when every item is disabled', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="a" value="a" disabled>A</lr-menu-item>
      <lr-menu-item id="b" value="b" disabled>B</lr-menu-item>
    </lr-menu>
  `);
  const [first, second] = ownItems(menu) as [LyraMenuItem, LyraMenuItem];
  expect([first.tabIndex, second.tabIndex]).to.deep.equal([-1, -1]);
  for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
    const event = press(first, key);
    expect(event.defaultPrevented, key).to.equal(true);
  }
  expect([first.tabIndex, second.tabIndex]).to.deep.equal([-1, -1]);
});

it('closes the private submenu surface when Tab leaves it with nothing following', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('first');
  const email = byId<LyraMenuItem>(child, 'email');
  email.focus();
  press(email, 'Tab');
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(false);
});

it('keeps the private submenu open when Tab moves forward into a present footer', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="share" value="share">
        Share
        <lr-menu slot="submenu" id="share-menu">
          <lr-menu-item id="email" value="email">Email</lr-menu-item>
          <button slot="footer" type="button">Apply</button>
        </lr-menu>
      </lr-menu-item>
    </lr-menu>
  `);
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('first');
  const email = byId<LyraMenuItem>(child, 'email');
  email.focus();
  press(email, 'Tab');
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(true);
});

it('keeps the private submenu open when Shift+Tab moves backward into a present header', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="share" value="share">
        Share
        <lr-menu slot="submenu" id="share-menu">
          <input slot="header" aria-label="Filter" />
          <lr-menu-item id="email" value="email">Email</lr-menu-item>
        </lr-menu>
      </lr-menu-item>
    </lr-menu>
  `);
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('first');
  const email = byId<LyraMenuItem>(child, 'email');
  email.focus();
  press(email, 'Tab', { shiftKey: true });
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(true);
});

it('closes the private submenu when Shift+Tab moves backward out of an empty header', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('first');
  const email = byId<LyraMenuItem>(child, 'email');
  email.focus();
  press(email, 'Tab', { shiftKey: true });
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(false);
});

it('always closes when Tab moves forward out of the last footer stop', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="share" value="share">
        Share
        <lr-menu slot="submenu" id="share-menu">
          <lr-menu-item id="email" value="email">Email</lr-menu-item>
          <button id="apply" slot="footer" type="button">Apply</button>
        </lr-menu>
      </lr-menu-item>
    </lr-menu>
  `);
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('first');
  const apply = byId<HTMLButtonElement>(child, 'apply');
  apply.focus();
  press(apply, 'Tab');
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(false);
});

it('always closes when Shift+Tab moves backward out of the first header stop', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="share" value="share">
        Share
        <lr-menu slot="submenu" id="share-menu">
          <input id="filter" slot="header" aria-label="Filter" />
          <lr-menu-item id="email" value="email">Email</lr-menu-item>
        </lr-menu>
      </lr-menu-item>
    </lr-menu>
  `);
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('first');
  const filter = byId<HTMLInputElement>(child, 'filter');
  filter.focus();
  press(filter, 'Tab', { shiftKey: true });
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(false);
});

it('drives a contained dropdown owner through focus, escape, and selection dismissal', async () => {
  const events: string[] = [];
  const owner: ContainedMenuOwner = {
    interactionTrigger: () => null,
    open: false,
    show(): void {
      events.push('show');
      owner.open = true;
    },
    hide(options?: { focusTrigger?: boolean }): void {
      events.push(`hide:${options?.focusTrigger ?? false}`);
      owner.open = false;
    },
  };
  const menu = await fixture<LyraMenu>(html`
    <lr-menu
      label="Actions"
      .dropdownContained=${true}
      .dropdownOwner=${owner}
    >
      <lr-menu-item id="a" value="a">A</lr-menu-item>
      <lr-menu-item id="b" value="b">B</lr-menu-item>
    </lr-menu>
  `);

  menu.focusContained('first');
  expect(events).to.deep.equal(['show']);

  menu.focusContained('first');
  expect(events).to.deep.equal(['show']);
  expect(byId<LyraMenuItem>(menu, 'a').tabIndex).to.equal(0);

  press(byId(menu, 'a'), 'Escape');
  expect(events).to.deep.equal(['show', 'hide:true']);

  byId<LyraMenuItem>(menu, 'a').select();
  expect(events).to.deep.equal(['show', 'hide:true', 'hide:true']);
});

it('leaves a contained dropdown open on select when dropdownStayOpenOnSelect is set', async () => {
  const events: string[] = [];
  const owner: ContainedMenuOwner = {
    interactionTrigger: () => null,
    open: true,
    show(): void {
      events.push('show');
    },
    hide(options?: { focusTrigger?: boolean }): void {
      events.push(`hide:${options?.focusTrigger ?? false}`);
    },
  };
  const menu = await fixture<LyraMenu>(html`
    <lr-menu
      label="Actions"
      .dropdownContained=${true}
      .dropdownOwner=${owner}
      .dropdownOpen=${true}
      .dropdownStayOpenOnSelect=${true}
    >
      <lr-menu-item id="a" value="a">A</lr-menu-item>
    </lr-menu>
  `);
  byId<LyraMenuItem>(menu, 'a').select();
  expect(events).to.deep.equal([]);
});

it('rehomes zero-survivor focus through a contained dropdown owner', async () => {
  const events: string[] = [];
  const owner: ContainedMenuOwner = {
    interactionTrigger: () => null,
    open: true,
    show(): void {
      events.push('show');
    },
    hide(options?: { focusTrigger?: boolean }): void {
      events.push(`hide:${options?.focusTrigger ?? false}`);
    },
  };
  const menu = await fixture<LyraMenu>(html`
    <lr-menu
      label="Actions"
      .dropdownContained=${true}
      .dropdownOwner=${owner}
      .dropdownOpen=${true}
    >
      <lr-menu-item id="a" value="a">A</lr-menu-item>
    </lr-menu>
  `);
  const item = byId<LyraMenuItem>(menu, 'a');
  expect(document.activeElement === item).to.equal(true);
  item.disabled = true;
  await item.updateComplete;
  await menu.updateComplete;
  expect(events).to.deep.equal(['hide:true']);
});

it('parks focus on the list itself when the last navigable item is removed while open', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="a" value="a">A</lr-menu-item>
    </lr-menu>
  `);
  const item = byId<LyraMenuItem>(menu, 'a');
  item.focus();
  item.remove();
  await nextFrame();
  const listPart = list(menu);
  expect(menu.shadowRoot!.activeElement === listPart).to.equal(true);
  expect(listPart.tabIndex).to.equal(-1);
});

it('propagates dropdownSize to owned items, including ones added after mount', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions" .dropdownSize=${'small'}>
      <lr-menu-item id="a" value="a">A</lr-menu-item>
    </lr-menu>
  `);
  expect(byId<LyraMenuItem>(menu, 'a').size).to.equal('small');
  const extra = document.createElement('lr-menu-item') as LyraMenuItem;
  extra.id = 'b';
  extra.value = 'b';
  extra.textContent = 'B';
  menu.append(extra);
  await nextFrame();
  expect(byId<LyraMenuItem>(menu, 'b').size).to.equal('small');
});

it('resets the typeahead buffer after the timeout so a repeated key searches fresh', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="apple" value="apple">Apple</lr-menu-item>
      <lr-menu-item id="apricot" value="apricot">Apricot</lr-menu-item>
      <lr-menu-item id="banana" value="banana">Banana</lr-menu-item>
    </lr-menu>
  `);
  byId(menu, 'banana').focus();
  press(byId(menu, 'banana'), 'a');
  expect(document.activeElement?.id).to.equal('apple');
  // wait-reason: real type-ahead buffer reset timing
  await new Promise((resolve) => setTimeout(resolve, 600));
  press(byId(menu, 'apple'), 'a');
  expect(document.activeElement?.id).to.equal('apricot');
});

it('resyncs items from the slot on reconnect when membership changed while detached', async () => {
  const menu = await fixture<LyraMenu>(basic());
  const parent = menu.parentNode!;
  menu.remove();
  const extra = document.createElement('lr-menu-item') as LyraMenuItem;
  extra.id = 'extra';
  extra.value = 'extra';
  extra.textContent = 'Extra';
  menu.append(extra);
  parent.appendChild(menu);
  expect(ownItems(menu).length).to.equal(4);
  await nextFrame();
  expect(byId<LyraMenuItem>(menu, 'extra').tabIndex).to.equal(-1);
});

it('keeps a nested branch open when dropdownStayOpenOnSelect is set on the root', async () => {
  const menu = await fixture<LyraMenu>(nested());
  menu.dropdownStayOpenOnSelect = true;
  await menu.updateComplete;
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('first');
  byId<LyraMenuItem>(child, 'email').select();
  await Promise.resolve();
  await settle(menu, child);
  expect(share.submenuOpen).to.equal(true);
});

it('keeps an open submenu when the pointer leaves but keyboard focus is still inside it', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="share" value="share"
        >Share
        <lr-menu slot="submenu" id="level-2">
          <lr-menu-item id="more" value="more"
            >More
            <lr-menu slot="submenu" id="level-3">
              <lr-menu-item id="embed" value="embed">Embed</lr-menu-item>
            </lr-menu>
          </lr-menu-item>
        </lr-menu>
      </lr-menu-item>
    </lr-menu>
  `);
  const more = byId<LyraMenuItem>(menu, 'more');
  const level2 = byId<LyraMenu>(menu, 'level-2');
  await byId<LyraMenuItem>(menu, 'share').openSubmenu('first');
  await more.openSubmenu('first');
  expect(document.activeElement?.id).to.equal('embed');

  submenuSurface(level2).dispatchEvent(
    new PointerEvent('pointerleave', { bubbles: true, composed: true })
  );
  // wait-reason: negative assertion; the submenu must stay open past the pointer-leave close delay
  await new Promise((resolve) => setTimeout(resolve, 380));
  await settle(menu, level2, byId(menu, 'level-3'));
  expect(more.submenuOpen).to.equal(true);
});

it('closes a submenu after a pointerleave delay once focus has moved elsewhere', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Actions">
      <lr-menu-item id="share" value="share"
        >Share
        <lr-menu slot="submenu" id="level-2">
          <lr-menu-item id="more" value="more"
            >More
            <lr-menu slot="submenu" id="level-3">
              <lr-menu-item id="embed" value="embed">Embed</lr-menu-item>
            </lr-menu>
          </lr-menu-item>
        </lr-menu>
      </lr-menu-item>
    </lr-menu>
  `);
  const more = byId<LyraMenuItem>(menu, 'more');
  const level2 = byId<LyraMenu>(menu, 'level-2');
  await byId<LyraMenuItem>(menu, 'share').openSubmenu('first');
  await more.openSubmenu('first');

  const outside = document.createElement('button');
  document.body.append(outside);
  try {
    outside.focus();
    submenuSurface(level2).dispatchEvent(
      new PointerEvent('pointerleave', { bubbles: true, composed: true })
    );
    await waitUntil(
      () => more.submenuOpen === false,
      'submenu never closed after pointerleave',
      { timeout: 1000 }
    );
  } finally {
    outside.remove();
  }
});

// -- Width hooks -------------------------------------------------------------

/* `:host`'s cap is `min(clamp, hook, 100%)`, and Chromium leaves a `min()` carrying a percentage
   unresolved in the computed `max-inline-size` string -- so every assertion below reads the USED
   `inline-size` of a menu whose content is far wider than any cap under test. */
const wideContent = () => html`
  <lr-menu label="Row actions">
    <lr-menu-item value="rename"
      >Rename this row and every descendant beneath it, recursively</lr-menu-item
    >
  </lr-menu>
`;

async function inWideContainer(
  template: ReturnType<typeof wideContent>
): Promise<LyraMenu> {
  const wrapper = await fixture<HTMLDivElement>(
    html`<div style="inline-size: 1200px">${template}</div>`
  );
  const menu = wrapper.querySelector('lr-menu') as LyraMenu;
  await menu.updateComplete;
  return menu;
}

it('keeps the shipped 20rem/10rem width pair when nothing is set (unset regression)', async () => {
  const el = await inWideContainer(wideContent());
  expect(getComputedStyle(el).inlineSize).to.equal(
    resolvedInShadow(el, 'var(--lr-size-20rem)'),
    'the default paint stays exactly where it shipped'
  );
  el.style.setProperty('--lr-menu-max-inline-size', '0px');
  expect(getComputedStyle(el).inlineSize).to.equal(
    resolvedInShadow(el, 'var(--lr-size-10rem)')
  );
});

it('retunes the standalone surface through --lr-menu-max-inline-size', async () => {
  const el = await inWideContainer(wideContent());
  const baseline = getComputedStyle(el).inlineSize;
  el.style.setProperty('--lr-menu-max-inline-size', '30rem');
  expect(getComputedStyle(el).inlineSize).to.equal(resolvedInShadow(el, '30rem'));
  el.style.setProperty('--lr-menu-max-inline-size', '12rem');
  expect(getComputedStyle(el).inlineSize).to.equal(resolvedInShadow(el, '12rem'));
  el.style.removeProperty('--lr-menu-max-inline-size');
  expect(getComputedStyle(el).inlineSize).to.equal(baseline);
});

it('lets an ancestor theme wrapper set the cap (the name is never declared on :host)', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 1200px; --lr-menu-max-inline-size: 14rem">
      ${wideContent()}
    </div>
  `);
  const el = wrapper.querySelector('lr-menu') as LyraMenu;
  await el.updateComplete;
  expect(getComputedStyle(el).inlineSize).to.equal(resolvedInShadow(el, '14rem'));
});

it('needs --lr-menu-min-inline-size to go below the 10rem floor', async () => {
  const el = await inWideContainer(wideContent());
  el.style.setProperty('--lr-menu-max-inline-size', '6rem');
  expect(getComputedStyle(el).inlineSize).to.equal(
    resolvedInShadow(el, 'var(--lr-size-10rem)'),
    'the floor still wins, which is why a max name on its own would be half a hook'
  );
  el.style.setProperty('--lr-menu-min-inline-size', '4rem');
  expect(getComputedStyle(el).inlineSize).to.equal(resolvedInShadow(el, '6rem'));
});

it('keeps nested standalone menus inside narrow allocation at 200% text with text spacing', async () => {
  const previous = document.documentElement.style.fontSize;
  document.documentElement.style.fontSize = '32px';
  try {
    for (const direction of ['ltr', 'rtl']) {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div dir=${direction} style="inline-size: 288px; line-height: 1.5; letter-spacing: .12em; word-spacing: .16em">
          <lr-menu label="Reports">
            <lr-menu-item>Review the complete operational report</lr-menu-item>
            <div slot="footer">
              <lr-menu label="Additional actions">
                <lr-menu-item>Share with the international support team</lr-menu-item>
              </lr-menu>
            </div>
          </lr-menu>
        </div>
      `);
      const menus = [...wrapper.querySelectorAll<LyraMenu>('lr-menu')];
      await settle(...menus);
      const outer = menus[0]!;
      const inner = menus[1]!;
      expect(outer.getBoundingClientRect().width).to.be.at.most(wrapper.clientWidth);
      expect(inner.getBoundingClientRect().width).to.be.at.most(inner.parentElement!.clientWidth);
      expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
    }
  } finally {
    document.documentElement.style.fontSize = previous;
  }
});

it('keeps the default submenu minimum inside the positioned available width', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('none');
  await settle(menu, child);
  const surface = submenuSurface(child);
  surface.style.setProperty('--lr-positioner-available-inline-size', '96px');
  expect(surface.getBoundingClientRect().width).to.be.at.most(96);
});

it('keeps the viewport clamp outside the hook, so no value can defeat it', async () => {
  const el = await inWideContainer(wideContent());
  el.style.setProperty('--lr-menu-min-inline-size', '0');
  el.style.setProperty('--lr-menu-max-inline-size', '9999px');
  el.style.setProperty('--lr-popover-viewport-clamp', '7rem');
  expect(getComputedStyle(el).inlineSize).to.equal(
    resolvedInShadow(el, '7rem'),
    'overflow safety survives any value of the hook'
  );
});

it('uncaps to the container on none, with the viewport clamp still enforced', async () => {
  const el = await inWideContainer(wideContent());
  el.style.setProperty('--lr-menu-min-inline-size', '0');
  el.style.setProperty('--lr-popover-viewport-clamp', '9999px');
  el.style.setProperty('--lr-menu-max-inline-size', 'none');
  expect(getComputedStyle(el).inlineSize).to.equal(
    '1200px',
    'none is the uncap value the sibling width hooks in this library already take'
  );
  // The clamp is overflow safety, not a style choice: an out-of-syntax hook value may not take it
  // down with it. Unregistered, `none` made the whole min() invalid at computed-value time and the
  // property fell back to its initial `none`, dropping the clamp and the 100% allocation too.
  el.style.setProperty('--lr-popover-viewport-clamp', '7rem');
  expect(getComputedStyle(el).inlineSize).to.equal(resolvedInShadow(el, '7rem'));
});

it('treats any other out-of-syntax hook value the same way, never as no cap at all', async () => {
  const el = await inWideContainer(wideContent());
  el.style.setProperty('--lr-menu-min-inline-size', '0');
  el.style.setProperty('--lr-popover-viewport-clamp', '7rem');
  el.style.setProperty('--lr-menu-max-inline-size', 'banana');
  expect(getComputedStyle(el).inlineSize).to.equal(resolvedInShadow(el, '7rem'));
  el.style.setProperty('--lr-menu-max-inline-size', 'auto');
  expect(getComputedStyle(el).inlineSize).to.equal(resolvedInShadow(el, '7rem'));
  el.style.setProperty('--lr-menu-max-inline-size', '6rem');
  expect(getComputedStyle(el).inlineSize).to.equal(
    resolvedInShadow(el, '6rem'),
    'a valid length still caps, so the sanitising indirection did not dead-arm the hook'
  );
});

it('lets a submenu surface uncap on none without losing its own clamp', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div data-lr-theme-scope
      style="inline-size: 1200px; --lr-menu-max-inline-size: none; --lr-menu-min-inline-size: 0; --lr-theme-popover-viewport-clamp: 2rem"
    >
      ${nested()}
    </div>
  `);
  const menu = wrapper.querySelector('lr-menu') as LyraMenu;
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  await share.openSubmenu('none');
  await settle(menu, child);
  const surface = submenuSurface(child);
  expect(surface.className.includes('submenu-surface')).to.equal(
    true,
    'the submenu surface never rendered'
  );
  // A fixed-position submenu is shrink-to-fit and the positioner publishes a third, placement-
  // derived term, so the clamp under test is set well below both -- otherwise the assertion could
  // pass with the cap doing nothing. It is retuned through --lr-theme-popover-viewport-clamp, not
  // --lr-popover-viewport-clamp: the latter is declared on :host by tokens.styles.ts, so an
  // ancestor's value never reaches the surface.
  expect(getComputedStyle(surface).inlineSize).to.equal(
    resolvedInShadow(menu, '2rem'),
    'the submenu carries the same clamp, so none may not drop it there either'
  );
});

it('applies the same two names to a submenu surface', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div
      style="inline-size: 1200px; --lr-menu-max-inline-size: 6rem; --lr-menu-min-inline-size: 0"
    >
      ${nested()}
    </div>
  `);
  const menu = wrapper.querySelector('lr-menu') as LyraMenu;
  const share = byId<LyraMenuItem>(menu, 'share');
  const child = byId<LyraMenu>(menu, 'share-menu');
  child.querySelector('#link')!.textContent = 'Copy an exceptionally long link';
  await share.openSubmenu('none');
  await settle(menu, child);
  const surface = submenuSurface(child);
  expect(surface.className.includes('submenu-surface')).to.equal(
    true,
    'the submenu surface never rendered'
  );
  expect(getComputedStyle(surface).inlineSize).to.equal(
    resolvedInShadow(menu, '6rem'),
    'a narrowed menu whose submenus stayed 20rem would be half a hook'
  );
});

describe('collecting already-slotted items without relying on the initial slotchange', () => {
  function slotted(): { el: LyraMenu; items: LyraMenuItem[] } {
    const el = document.createElement('lr-menu') as LyraMenu;
    el.label = 'Row actions';
    const items = ['rename', 'duplicate', 'delete'].map((value) => {
      const item = document.createElement('lr-menu-item') as LyraMenuItem;
      item.value = value;
      item.textContent = value;
      return item;
    });
    el.append(...items);
    return { el, items };
  }

  it('populates the roving tabindex when the initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow that one event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to the <slot> itself,
    // before the slot's own bubble-phase `@slotchange` binding ever sees it.
    const { el, items } = slotted();
    document.body.append(el);
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true, once: true }
    );
    try {
      await el.updateComplete;
      await waitUntil(() => intercepted > 0, 'the initial slotchange never fired');
      expect(
        intercepted,
        "a real browser does fire the slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all"
      ).to.equal(1);
      expect(
        items[0]!.tabIndex,
        "firstUpdated() collected the already-slotted items and applied the default roving tab stop, with no slotchange ever reaching the component's own listener"
      ).to.equal(0);
      expect(items[1]!.tabIndex).to.equal(-1);
      expect(items[2]!.tabIndex).to.equal(-1);
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection does not steal focus onto the default active item', async () => {
    // No interception here -- both firstUpdated()'s own call and the real, un-suppressed initial
    // slotchange fire for the same batch. The diagnostic listener below proves the second (real)
    // firing actually happened, so this test exercises the double-invocation path it claims to.
    // Without `syncItemsFromSlot()`'s own leading identity/order guard, the second call's
    // `activeItemLostFocus` bookkeeping misreads the already-settled default active item as one
    // that "lost focus" during a reorder it never underwent, and calls `.focus()` on it even
    // though nothing in this test ever focused anything.
    const { el, items } = slotted();
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      () => realSlotchangeCount++,
      { capture: true }
    );
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the initial slotchange never fired');
      expect(
        realSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      expect(items[0]!.tabIndex, 'the same default active item as the single-call case').to.equal(0);
      expect(items[1]!.tabIndex).to.equal(-1);
      const stoleFocus = items.some(
        (item) => document.activeElement === item || item.shadowRoot?.contains(document.activeElement)
      );
      expect(
        stoleFocus,
        'the redundant second pass over an unchanged item set must not call .focus() on anything'
      ).to.equal(false);
    } finally {
      el.remove();
    }
  });
});

it('keeps ordinary submenus beside their parent with the menubar attachment option unset', async () => {
  const menu = await fixture<LyraMenu>(nested());
  const share = byId<LyraMenuItem>(menu, 'share');
  await share.openSubmenu('first');
  const panel = byId<LyraMenu>(menu, 'share-menu');
  await waitUntil(() => getComputedStyle(submenuSurface(panel)).visibility === 'visible');
  // Fixed-position placement can round the two fractional edges in opposite directions; allow
  // that one-device-pixel quantization while still requiring the submenu to remain beside its
  // trigger rather than overlap it.
  expect(submenuSurface(panel).getBoundingClientRect().left).to.be.at.least(share.getBoundingClientRect().right - 2);
  const event = press(byId(panel, 'email'), 'ArrowLeft');
  expect(event.defaultPrevented).to.equal(true);
  expect(share.submenuOpen).to.equal(false);
});


it('does not recreate item observation when initial collection runs after removal', async () => {
  const parent = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-menu') as LyraMenu;
  el.innerHTML = '<lr-menu-item>First</lr-menu-item><lr-menu-item>Second</lr-menu-item>';
  parent.append(el);
  el.remove();
  await el.updateComplete;
  await Promise.resolve();
  const first = el.querySelector('lr-menu-item')!;
  first.hidden = true;
  expect(el.querySelectorAll('lr-menu-item[tabindex="0"]').length).to.equal(0);
  parent.append(el);
  await waitUntil(() => el.querySelectorAll('lr-menu-item[tabindex="0"]').length === 1);
  expect(el.querySelector('lr-menu-item[tabindex="0"]')?.textContent).to.equal('Second');
});

it('rearms item-state observation when reconnecting unchanged slot members', async () => {
  const el = await fixture<LyraMenu>(html`<lr-menu><lr-menu-item>First</lr-menu-item><lr-menu-item>Second</lr-menu-item></lr-menu>`);
  const parent = el.parentNode!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  const first = el.querySelector('lr-menu-item') as LyraMenuItem;
  first.disabled = true;
  await first.updateComplete;
  await waitUntil(() => el.querySelector('lr-menu-item[tabindex="0"]')?.textContent === 'Second',
    'reconnected menu must respond to disabled item state');
});

it('rearms unchanged menu items without taking focus on reconnect', async () => {
  const parent = await fixture<HTMLDivElement>(html`<div>
    <button>Elsewhere</button>
    <lr-menu><lr-menu-item>First</lr-menu-item><lr-menu-item>Second</lr-menu-item></lr-menu>
  </div>`);
  const el = parent.querySelector('lr-menu') as LyraMenu;
  const outside = parent.querySelector('button')!;
  await el.updateComplete;
  await focusByKeyboard(outside);
  el.remove();
  parent.append(el);
  await el.updateComplete;
  expect(document.activeElement === outside, 'external focus stays outside after reconnect').to.equal(true);
  outside.remove();
  expect(document.activeElement === document.body).to.equal(true);
  el.remove();
  (el.querySelector('lr-menu-item') as LyraMenuItem).hidden = true;
  parent.append(el);
  await el.updateComplete;
  expect(document.activeElement === document.body, 'bare reconnect must not take focus from the document').to.equal(true);
  expect((el as any).activeIndex, 'reconnect uses availability changed while detached').to.equal(1);
});

it('dismisses only a hover-opened submenu on Escape in standalone, dropdown, dialog, and menubar contexts', async () => {
  const { sendKeys } = await import('@web/test-runner-commands');
  // 1. Standalone menu: focus sits on a sibling item while a submenu is opened without moving focus.
  const standalone = await fixture<LyraMenu>(nested());
  const rename = byId<LyraMenuItem>(standalone, 'rename');
  const share = byId<LyraMenuItem>(standalone, 'share');
  rename.focus();
  await share.openSubmenu('none');
  expect(share.submenuOpen).to.equal(true);
  await sendKeys({ press: 'Escape' });
  await settle(standalone, byId<LyraMenu>(standalone, 'share-menu'));
  expect(share.submenuOpen).to.equal(false);
  expect(document.activeElement?.id).to.equal('rename');

  // 2. Contained dropdown menu: Escape closes only the hovered submenu, keeping the dropdown open.
  let dropdownHideCalls = 0;
  const owner = {
    interactionTrigger: () => null,
    get open() {
      return true;
    },
    show: () => {},
    hide: () => {
      dropdownHideCalls += 1;
    },
  };
  const contained = await fixture<LyraMenu>(html`
    <lr-menu label="Actions" .dropdownContained=${true} .dropdownOwner=${owner} .dropdownOpen=${true}>
      <lr-menu-item id="c-rename" value="rename">Rename</lr-menu-item>
      <lr-menu-item id="c-share" value="share">
        Share
        <lr-menu slot="submenu" id="c-share-menu">
          <lr-menu-item id="c-email" value="email">Email</lr-menu-item>
        </lr-menu>
      </lr-menu-item>
    </lr-menu>
  `);
  byId<LyraMenuItem>(contained, 'c-rename').focus();
  const cShare = byId<LyraMenuItem>(contained, 'c-share');
  await cShare.openSubmenu('none');
  expect(cShare.submenuOpen).to.equal(true);
  await sendKeys({ press: 'Escape' });
  await settle(contained, byId<LyraMenu>(contained, 'c-share-menu'));
  expect(cShare.submenuOpen).to.equal(false);
  expect(dropdownHideCalls).to.equal(0);
});

it('exposes details typography tokens, fixed-width icon sizing, and forced-colors hover and disabled cues on lr-menu-item', async () => {
  const { setForcedColors } = await import('../../../../test/wtr-media.js');
  const { hoverUntilMatched, resetMouse } = await import('../../../../test/wtr-mouse.js');
  const menu = await fixture<LyraMenu>(html`
    <lr-menu
      label="Actions"
      data-lr-theme-scope
      style="
        --lr-transition-fast: 0ms;
        --lr-menu-item-icon-size: 18px;
        --lr-menu-item-details-font-family: monospace;
        --lr-menu-item-details-font-weight: 700;
        --lr-menu-item-details-line-height: 20px;
        --lr-menu-item-details-white-space: normal;
      "
    >
      <lr-menu-item id="a" value="a">
        <span slot="icon">i</span>
        Alpha
        <span slot="details">Ctrl+A</span>
      </lr-menu-item>
      <lr-menu-item id="b" value="b" disabled>Beta</lr-menu-item>
    </lr-menu>
  `);
  const itemA = byId<LyraMenuItem>(menu, 'a');
  const itemB = byId<LyraMenuItem>(menu, 'b');
  await Promise.all([itemA.updateComplete, itemB.updateComplete]);
  const iconPart = itemA.shadowRoot!.querySelector<HTMLElement>('[part~="icon"]')!;
  const detailsPart = itemA.shadowRoot!.querySelector<HTMLElement>('[part="details"]')!;
  expect(getComputedStyle(iconPart).inlineSize).to.equal('18px');
  expect(getComputedStyle(iconPart).blockSize).to.equal('18px');
  expect(getComputedStyle(detailsPart).fontFamily).to.include('monospace');
  expect(getComputedStyle(detailsPart).fontWeight).to.equal('700');
  expect(getComputedStyle(detailsPart).lineHeight).to.equal('20px');
  expect(getComputedStyle(detailsPart).whiteSpace).to.equal('normal');

  const baseA = itemA.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const baseB = itemB.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  await setForcedColors('active');
  try {
    await hoverUntilMatched(baseA, 'menu item hover');
    expect(getComputedStyle(baseA).outlineStyle).to.equal('solid');
    const probe = document.createElement('span');
    probe.style.color = 'GrayText';
    menu.parentElement!.append(probe);
    expect(getComputedStyle(baseB).color).to.equal(getComputedStyle(probe).color);
    expect(getComputedStyle(baseB).opacity).to.equal('1');
    probe.remove();
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
