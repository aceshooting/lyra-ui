import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-dropdown-item.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-menu-label.js';
import type { LyraMenuItem } from './menu-item.class.js';
import type { LyraMenu } from './menu.class.js';

for (const change of ['disable', 'remove'] as const) {
  for (const focus of ['outside', 'header', 'footer', 'item'] as const) {
    it(`repairs ${change} roving state while preserving ${focus} focus`, async () => {
      const root = await fixture<HTMLElement>(html`<div>
        <button id="outside">Outside</button>
        <lr-menu>
          <button id="header" slot="header">Header</button>
          <lr-menu-label>Caption</lr-menu-label>
          <lr-menu-item id="first">First</lr-menu-item>
          <lr-menu-item id="middle">Middle</lr-menu-item>
          <lr-menu-item id="last">Last</lr-menu-item>
          <button id="footer" slot="footer">Footer</button>
        </lr-menu>
      </div>`);
      const item = root.querySelector<LyraMenuItem>('#middle')!;
      item.focus();
      await waitUntil(() => item.tabIndex === 0);
      if (focus !== 'item') root.querySelector<HTMLElement>(`#${focus}`)!.focus();
      if (change === 'disable') item.disabled = true;
      else item.remove();
      await waitUntil(() => [...root.querySelectorAll<LyraMenuItem>('lr-menu-item')].some(candidate => candidate.id !== 'middle' && candidate.tabIndex === 0));
      const stop = root.querySelector<LyraMenuItem>('lr-menu-item[tabindex="0"]')!;
      expect(stop.interactionDisabled).to.equal(false);
      if (focus === 'item') expect(document.activeElement?.id).to.equal(stop.id);
      else expect(document.activeElement?.id).to.equal(focus);
      expect(root.querySelectorAll('lr-menu-item[tabindex="0"]').length).to.equal(1);
    });
  }
}

/**
 * Regression: ARIA idrefs do not cross a shadow boundary -- a host-authored `aria-describedby`
 * never reached `[part="list"]`'s own `role="menu"`, which is the element that actually owns the
 * accessible description.
 */
describe('lr-menu host aria-describedby reflection', () => {
  it('merges a host-authored aria-describedby onto the list description', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <p id="extra-context">Extra context for the menu.</p>
      <lr-menu label="Actions" aria-describedby="extra-context">
        <lr-menu-item value="rename">Rename</lr-menu-item>
      </lr-menu>
    </div>`);
    const menu = root.querySelector('lr-menu') as LyraMenu;
    await menu.updateComplete;

    const list = menu.shadowRoot!.querySelector('[part="list"]') as HTMLElement & {
      ariaDescribedByElements?: Element[] | null;
    };
    const extra = root.querySelector('#extra-context') as HTMLElement;
    if (Reflect.has(list, 'ariaDescribedByElements')) {
      expect(list.ariaDescribedByElements ?? [], 'reflected description').to.include(extra);
    } else {
      expect(list.getAttribute('aria-describedby') ?? '', 'fallback description').to.contain(
        'extra-context'
      );
    }
  });
});

describe('menu type-ahead reset debounce', () => {
  const menuFixture = (): Promise<LyraMenu> =>
    fixture<LyraMenu>(html`<lr-menu>
      <lr-menu-item>Delete</lr-menu-item>
      <lr-menu-item>Details</lr-menu-item>
      <lr-menu-item>Export</lr-menu-item>
    </lr-menu>`);
  const bufferOf = (el: LyraMenu): string =>
    (el as unknown as { typeBuffer: { text: string } }).typeBuffer.text;
  const typeAhead = (el: LyraMenu, char: string): void => {
    (el as unknown as { typeAhead(char: string): void }).typeAhead(char);
  };

  it('restarts the reset on every keystroke instead of clearing a buffer a later one owns', async () => {
    const el = await menuFixture();
    typeAhead(el, 'd');
    expect(bufferOf(el)).to.equal('d');
    // wait-reason: real type-ahead reset timing; the buffer resets on its own schedule
    await aTimeout(300);
    typeAhead(el, 'e');
    expect(bufferOf(el), 'a second keystroke extends the buffer').to.equal('de');
    // wait-reason: real type-ahead reset timing; negative assertion that the superseded reset does not fire
    await aTimeout(350);
    expect(bufferOf(el), 'the superseded reset must not clear it').to.equal('de');
    // wait-reason: real type-ahead reset timing; the surviving reset fires on its own schedule
    await aTimeout(400);
    expect(bufferOf(el), 'the surviving reset still fires on its own schedule').to.equal('');
  });

  it('still resets its buffer after a disconnect and reconnect', async () => {
    // The reset runs on the shared DebounceController. Teardown must `cancel()` it, never
    // `dispose()` it: a disconnect here may be a re-parent, and a disposed controller silently
    // refuses every later push, leaving a reconnected menu with a buffer that never clears.
    const el = await menuFixture();
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    typeAhead(el, 'e');
    expect(bufferOf(el), 'a reconnected menu still accumulates').to.equal('e');
    // wait-reason: real type-ahead reset timing after reconnect
    await aTimeout(700);
    expect(bufferOf(el), 'and its reset still fires').to.equal('');
  });
});

describe('menu keys, disabled press, type-ahead and label observation', () => {
  const press = (target: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };

  it('leaves modified and composing keys to the browser', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu><lr-menu-item id="a">A</lr-menu-item><lr-menu-item id="b">B</lr-menu-item></lr-menu>`);
    const a = menu.querySelector<LyraMenuItem>('#a')!;
    a.focus();
    await waitUntil(() => a.tabIndex === 0);
    let selected = 0;
    menu.addEventListener('lr-select', () => selected++);
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true }]) {
      for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ']) {
        expect(press(a, key, init).defaultPrevented, `${key} with ${Object.keys(init)[0]}`).to.equal(false);
      }
    }
    expect(selected).to.equal(0);
    expect(document.activeElement?.id).to.equal('a');
  });

  it('keeps the roving stop when a disabled item is pressed with the mouse or focused by script', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu><lr-menu-item id="a">A</lr-menu-item><lr-menu-item id="b" disabled>B</lr-menu-item><lr-menu-item id="c">C</lr-menu-item></lr-menu>`);
    const [a, b, c] = ['a', 'b', 'c'].map((id) => menu.querySelector<LyraMenuItem>(`#${id}`)!);
    a!.focus();
    await waitUntil(() => a!.tabIndex === 0);
    try {
      const rect = b!.getBoundingClientRect();
      await sendMouse({ type: 'click', position: [Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2)] });
    } finally {
      await resetMouse();
    }
    expect(document.activeElement?.id, 'the press leaves focus where it was').to.equal('a');
    b!.focus();
    await nextFrame();
    expect([a!.tabIndex, b!.tabIndex, c!.tabIndex]).to.deep.equal([0, -1, -1]);
    a!.focus();
    press(a!, 'ArrowDown');
    expect(document.activeElement?.id).to.equal('c');
  });

  it('matches type-ahead against cached labels without reading styles', async () => {
    const root = await fixture<HTMLElement>(html`<div><div><div><div><lr-menu>
      ${Array.from({ length: 24 }, (_, index) => html`<lr-menu-item id=${`i${index}`}>Row ${index}</lr-menu-item>`)}
      <lr-menu-item id="zeta">Zeta</lr-menu-item>
    </lr-menu></div></div></div></div>`);
    const first = root.querySelector<LyraMenuItem>('#i0')!;
    first.focus();
    await waitUntil(() => first.tabIndex === 0);
    await nextFrame();
    const original = window.getComputedStyle;
    let reads = 0;
    window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
      reads += 1;
      return original.call(window, element, pseudo);
    }) as typeof window.getComputedStyle;
    try {
      press(first, 'z');
    } finally {
      window.getComputedStyle = original;
    }
    expect(document.activeElement?.id).to.equal('zeta');
    expect(reads).to.be.at.most(10);
  });

  it('ignores ancestor writes that cannot change an item name but follows an ancestor that hides and shows it', async () => {
    const wrap = await fixture<HTMLElement>(html`<div><lr-menu><lr-menu-item id="item"><span><b style="display: var(--menu-test-label-display, inline)">Beta</b></span></lr-menu-item></lr-menu></div>`);
    const item = wrap.querySelector<LyraMenuItem>('#item')!;
    await waitUntil(() => item.getAttribute('aria-label') === 'Beta');
    wrap.style.width = '10px';
    await nextFrame();
    const access = item as unknown as { readSlottedLabel: (...args: unknown[]) => string };
    const read = access.readSlottedLabel.bind(item);
    let reads = 0;
    access.readSlottedLabel = (...args: unknown[]) => {
      reads += 1;
      return read(...args);
    };
    wrap.style.left = '12px';
    wrap.style.top = '4px';
    wrap.className = 'moved';
    // wait-reason: negative assertion; ancestor writes must not trigger a label re-read
    await aTimeout(50);
    expect(reads).to.equal(0);
    wrap.style.setProperty('--menu-test-label-display', 'none');
    await waitUntil(() => !item.hasAttribute('aria-label'));
    wrap.style.removeProperty('--menu-test-label-display');
    await waitUntil(() => item.getAttribute('aria-label') === 'Beta');
    wrap.style.display = 'none';
    await waitUntil(() => !item.hasAttribute('aria-label'));
    wrap.style.display = '';
    await waitUntil(() => item.getAttribute('aria-label') === 'Beta');
  });

  it('names a plain text item once however often its ancestors hide, until an element joins its label', async () => {
    const wrap = await fixture<HTMLElement>(html`<div><lr-menu><lr-menu-item id="item">Beta<i slot="icon"></i></lr-menu-item></lr-menu></div>`);
    const item = wrap.querySelector<LyraMenuItem>('#item')!;
    await waitUntil(() => item.getAttribute('aria-label') === 'Beta');
    await nextFrame();
    const access = item as unknown as { readSlottedLabel: (...args: unknown[]) => string };
    const read = access.readSlottedLabel.bind(item);
    let reads = 0;
    access.readSlottedLabel = (...args: unknown[]) => {
      reads += 1;
      return read(...args);
    };
    for (const display of ['none', '', 'none', '']) {
      wrap.style.display = display;
      await nextFrame();
    }
    // wait-reason: negative assertion; hiding an ancestor must not trigger a label re-read
    await aTimeout(50);
    expect([reads, item.getAttribute('aria-label')]).to.deep.equal([0, 'Beta']);

    const extra = document.createElement('b');
    extra.style.display = 'var(--menu-test-extra-display, inline)';
    extra.textContent = ' two';
    item.append(extra);
    await waitUntil(() => item.getAttribute('aria-label') === 'Beta two');
    wrap.style.setProperty('--menu-test-extra-display', 'none');
    await waitUntil(() => item.getAttribute('aria-label') === 'Beta');
  });

  for (const tagName of ['lr-menu-item', 'lr-dropdown-item'] as const) {
    it(`keeps plain-text ${tagName} named when mounted hidden by an ancestor style and then shown`, async () => {
      const root = await fixture<HTMLElement>(html`<div>
        <style>.collapsed ${tagName} { display: none; }</style>
        <div id="wrap" class="collapsed"><lr-menu></lr-menu></div>
      </div>`);
      const wrap = root.querySelector<HTMLElement>('#wrap')!;
      const item = document.createElement(tagName) as LyraMenuItem;
      item.textContent = 'Beta';
      wrap.querySelector('lr-menu')!.append(item);
      await item.updateComplete;
      await nextFrame();
      wrap.classList.remove('collapsed');
      await nextFrame();
      await item.updateComplete;
      expect(item.getAttribute('aria-label')).to.equal('Beta');
      expect(item.getTextLabel()).to.equal('Beta');
    });

    it(`keeps plain-text ${tagName} named when hidden, edited, and then shown again`, async () => {
      const root = await fixture<HTMLElement>(html`<div>
        <style>.collapsed ${tagName}::part(base) { display: none; }</style>
        <div id="wrap"><lr-menu></lr-menu></div>
      </div>`);
      const wrap = root.querySelector<HTMLElement>('#wrap')!;
      const item = document.createElement(tagName) as LyraMenuItem;
      item.textContent = 'Beta';
      wrap.querySelector('lr-menu')!.append(item);
      await waitUntil(() => item.getAttribute('aria-label') === 'Beta');
      wrap.classList.add('collapsed');
      await nextFrame();
      item.firstChild!.textContent = 'Gamma';
      await nextFrame();
      await item.updateComplete;
      wrap.classList.remove('collapsed');
      await nextFrame();
      await item.updateComplete;
      expect(item.getAttribute('aria-label')).to.equal('Gamma');
      expect(item.getTextLabel()).to.equal('Gamma');
    });
  }
});

describe('submenu pointer handling', () => {
  it('handles one pointerover once inside an open submenu', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu label="Actions">
      <lr-menu-item id="share">Share
        <lr-menu slot="submenu" id="share-menu"><lr-menu-item id="email">Email</lr-menu-item></lr-menu>
      </lr-menu-item>
    </lr-menu>`);
    const share = menu.querySelector<LyraMenuItem>('#share')!;
    const child = menu.querySelector<LyraMenu>('#share-menu')!;
    const email = child.querySelector<HTMLElement>('#email')!;
    share.focus();
    share.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
    await waitUntil(() => share.submenuOpen, 'the submenu did not open');
    await child.updateComplete;
    const internals = child as unknown as { openSubmenuItem: () => unknown };
    const original = internals.openSubmenuItem;
    let calls = 0;
    internals.openSubmenuItem = function (this: unknown) {
      calls += 1;
      return original.call(this);
    };
    try {
      email.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true }));
    } finally {
      internals.openSubmenuItem = original;
    }
    expect(calls).to.equal(1);
  });
});

it('refreshes the menu description when a referenced element appears or is replaced', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><lr-menu aria-describedby="menu-late-help" label="Actions"></lr-menu></div>
  `);
  const menu = wrapper.querySelector('lr-menu')!;
  const list = menu.shadowRoot!.querySelector<HTMLElement>('[part="list"]')!;
  const first = document.createElement('p');
  first.id = 'menu-late-help';
  wrapper.append(first);
  await waitUntil(() => list.ariaDescribedByElements?.[0] === first);

  const second = first.cloneNode() as HTMLElement;
  first.replaceWith(second);
  await waitUntil(() => list.ariaDescribedByElements?.[0] === second);

  second.remove();
  await waitUntil(() => (list.ariaDescribedByElements?.length ?? 0) === 0);
});

describe('menu item state, naming and paint', () => {
  const base = (item: LyraMenuItem): HTMLElement => item.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const row = (root: ParentNode, id: string): LyraMenuItem => root.querySelector<LyraMenuItem>(`#${id}`)!;

  it('never follows the link of a disabled, loading or submenu-parent row', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu label="Links">
      <lr-menu-item id="off" href="#menu-off" disabled>Off</lr-menu-item>
      <lr-menu-item id="busy" href="#menu-busy" loading>Busy</lr-menu-item>
      <lr-menu-item id="parent" href="#menu-parent">Parent<lr-menu-item slot="submenu">Child</lr-menu-item></lr-menu-item>
      <lr-menu-item id="live" href="#menu-live">Live</lr-menu-item>
    </lr-menu>`);
    const start = location.href;
    await waitUntil(() => row(menu, 'parent').hasSubmenu);
    try {
      for (const id of ['off', 'busy', 'parent']) {
        base(row(menu, id)).click();
        await nextFrame();
        expect(location.hash, id).to.equal('');
      }
      await waitUntil(() => row(menu, 'parent').submenuOpen, 'the parent opened its branch instead');
      base(row(menu, 'live')).click();
      await waitUntil(() => location.hash === '#menu-live', 'an enabled link row still navigates');
    } finally {
      history.replaceState(null, '', start);
    }
  });

  it('closes an open branch once its row stops being navigable', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu label="Actions">
      <lr-menu-item id="first">First</lr-menu-item>
      <lr-menu-item id="share">Share<lr-menu slot="submenu"><lr-menu-item>Email</lr-menu-item></lr-menu></lr-menu-item>
    </lr-menu>`);
    const share = row(menu, 'share');
    await waitUntil(() => share.hasSubmenu);
    for (const change of ['disabled', 'loading', 'inert', 'hidden'] as const) {
      await share.openSubmenu('none');
      expect(share.submenuOpen, `${change} opens first`).to.equal(true);
      share[change] = true;
      await waitUntil(() => !share.submenuOpen && share.getAttribute('aria-expanded') === 'false', `${change} closes the branch`);
      share[change] = false;
      await share.updateComplete;
    }
  });

  it('paints checked state only on rows announced as checked', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu data-lr-theme-scope label="View" style="--lr-transition-fast: 0ms; --lr-menu-item-checked-bg: rgb(1, 2, 3)">
      <lr-menu-item id="plain" checked>Plain</lr-menu-item>
      <lr-menu-item id="parent" type="checkbox" checked>More<lr-menu-item slot="submenu">Child</lr-menu-item></lr-menu-item>
      <lr-menu-item id="box" type="checkbox" checked>Box</lr-menu-item>
    </lr-menu>`);
    const parent = row(menu, 'parent');
    await waitUntil(() => parent.hasSubmenu && parent.getAttribute('role') === 'menuitem');
    await parent.updateComplete;
    expect(getComputedStyle(base(row(menu, 'plain'))).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    await waitUntil(() => getComputedStyle(base(parent)).backgroundColor === 'rgba(0, 0, 0, 0)', 'a submenu parent drops the checked fill');
    expect(getComputedStyle(base(row(menu, 'box'))).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(parent.shadowRoot!.querySelector('[part="checkmark"]') === null, 'no checkmark beside the chevron').to.equal(true);
  });

  it('names a submenu and a link anchor from the row authored name', async () => {
    const root = await fixture<HTMLElement>(html`<div><span id="more-name">More actions</span><lr-menu label="Actions">
      <lr-menu-item id="icon" aria-label="More"><span slot="icon">*</span><lr-menu slot="submenu" id="panel-a"><lr-menu-item>One</lr-menu-item></lr-menu></lr-menu-item>
      <lr-menu-item id="labelled" aria-labelledby="more-name"><span slot="icon">*</span><lr-menu slot="submenu" id="panel-b"><lr-menu-item>Two</lr-menu-item></lr-menu></lr-menu-item>
      <lr-menu-item id="link" href="/docs" aria-labelledby="more-name"><span slot="icon">*</span></lr-menu-item>
    </lr-menu></div>`);
    const panelA = root.querySelector<HTMLElement>('#panel-a')!;
    const panelB = root.querySelector<HTMLElement>('#panel-b')!;
    await waitUntil(() => panelA.getAttribute('aria-label') === 'More', 'an aria-label names the submenu');
    await waitUntil(() => panelB.getAttribute('aria-label') === 'More actions', 'an aria-labelledby names the submenu');
    await waitUntil(() => base(row(root, 'link')).getAttribute('aria-label') === 'More actions', 'the anchor repeats the referenced name');
    row(root, 'icon').setAttribute('aria-label', 'Overflow');
    await waitUntil(() => panelA.getAttribute('aria-label') === 'Overflow', 'the submenu follows an authored rename');
    root.querySelector('#more-name')!.textContent = 'Other actions';
    await nextFrame();
    await row(root, 'link').updateComplete;
    expect([panelB.getAttribute('aria-label'), base(row(root, 'link')).getAttribute('aria-label')])
      .to.deep.equal(['Other actions', 'Other actions']);
  });

  it('tracks a replacement label and falls back to the link text when the label goes away', async () => {
    const root = await fixture<HTMLElement>(html`<div><span id="guide-name">Guide</span><lr-menu>
      <lr-menu-item id="link" href="/docs" aria-labelledby="guide-name">Docs</lr-menu-item>
    </lr-menu></div>`);
    const link = row(root, 'link');
    const name = () => base(link).getAttribute('aria-label');
    await waitUntil(() => name() === 'Guide');
    const replacement = Object.assign(document.createElement('span'), { id: 'guide-name', textContent: 'Manual' });
    root.querySelector('#guide-name')!.replaceWith(replacement);
    await nextFrame();
    await link.updateComplete;
    expect(name()).to.equal('Manual');
    replacement.remove();
    await waitUntil(() => name() === 'Docs', 'the visible label takes over');
  });

  it('keeps a disabled row still under the pointer and presses a danger row from its hover hook', async function () {
    this.timeout(15_000);
    const menu = await fixture<LyraMenu>(html`<lr-menu data-lr-theme-scope label="Rows" style="--lr-transition-fast: 0ms; --lr-menu-item-checked-bg: rgb(1, 2, 3); --lr-menu-item-danger-hover-bg: rgb(200, 0, 0)">
      <lr-menu-item id="off" type="checkbox" checked disabled>Off</lr-menu-item>
      <lr-menu-item id="danger" variant="danger">Delete</lr-menu-item>
    </lr-menu>`);
    const off = base(row(menu, 'off'));
    const danger = base(row(menu, 'danger'));
    const probe = document.createElement('span');
    probe.setAttribute('style', 'background: color-mix(in oklab, rgb(200, 0, 0), var(--lr-color-mix-partner) var(--lr-color-mix-active))');
    row(menu, 'danger').shadowRoot!.append(probe);
    const pressed = getComputedStyle(probe).backgroundColor;
    probe.remove();
    try {
      await hoverUntilMatched(off, 'the disabled row never reported :hover');
      await settlePointer();
      expect(getComputedStyle(off).backgroundColor, 'hovered').to.equal('rgb(1, 2, 3)');
      await sendMouse({ type: 'down' });
      await settlePointer();
      expect(getComputedStyle(off).backgroundColor, 'pressed').to.equal('rgb(1, 2, 3)');
      await sendMouse({ type: 'up' });
      await hoverUntilMatched(danger, 'the danger row never reported :hover');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(danger).backgroundColor === pressed, 'the danger press mixes from its hover hook');
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('keeps an empty forwarded icon or suffix hidden and out of the description', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<lr-menu label="Rows"><lr-menu-item id="row"><slot name="lead" slot="icon"></slot>Row<slot name="trail" slot="suffix"></slot></lr-menu-item></lr-menu>';
    const item = row(shadow, 'row');
    await item.updateComplete;
    await nextFrame();
    const part = (name: string): HTMLElement => item.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
    expect(part('icon').hidden, 'empty icon').to.equal(true);
    expect(part('suffix').hidden, 'empty suffix').to.equal(true);
    expect(item.hasAttribute('aria-describedby'), 'no description from an empty forward').to.equal(false);
    const trail = document.createElement('span');
    trail.slot = 'trail';
    trail.id = 'trail';
    trail.textContent = 'Ctrl+R';
    const lead = document.createElement('span');
    lead.slot = 'lead';
    lead.textContent = '*';
    host.append(trail, lead);
    await waitUntil(() => !part('icon').hidden && !part('suffix').hidden, 'forwarded content shows both parts');
    const described = (item as HTMLElement & { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements;
    if (described !== undefined) expect((described ?? []).map((element) => element.id)).to.deep.equal(['trail']);
  });
});

describe('menu focus, keys and submenu reach', () => {
  const row = (root: ParentNode, id: string): LyraMenuItem => root.querySelector<LyraMenuItem>(`#${id}`)!;
  const press = (target: HTMLElement, key: string): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };

  it('repairs a background change in an untouched menu without taking focus', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu label="Actions"><lr-menu-item id="a">A</lr-menu-item><lr-menu-item id="b">B</lr-menu-item><lr-menu-item id="c">C</lr-menu-item></lr-menu>`);
    await waitUntil(() => row(menu, 'a').tabIndex === 0);
    (document.activeElement as HTMLElement | null)?.blur();
    row(menu, 'a').disabled = true;
    await waitUntil(() => row(menu, 'b').tabIndex === 0);
    row(menu, 'b').remove();
    await waitUntil(() => row(menu, 'c').tabIndex === 0);
    expect(document.activeElement === document.body, 'focus stays on the document').to.equal(true);
  });

  it('activates only the focused row with Enter, Space or the into-branch arrow', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu label="Actions">
      <lr-menu-item id="share">Share<lr-menu slot="submenu"><lr-menu-item>Email</lr-menu-item></lr-menu></lr-menu-item>
      <lr-menu-item id="off" disabled>Off</lr-menu-item>
    </lr-menu>`);
    const share = row(menu, 'share');
    const off = row(menu, 'off');
    await waitUntil(() => share.hasSubmenu && share.tabIndex === 0);
    let selected = 0;
    menu.addEventListener('lr-select', () => selected++);
    await focusByKeyboard(off);
    for (const key of ['Enter', ' ', 'ArrowRight']) press(off, key);
    await nextFrame();
    expect(share.submenuOpen).to.equal(false);
    expect(selected).to.equal(0);
  });

  it('ignores touch hover and a row made unavailable during the open delay', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu label="Actions">
      <lr-menu-item id="share">Share<lr-menu slot="submenu"><lr-menu-item>Email</lr-menu-item></lr-menu></lr-menu-item>
    </lr-menu>`);
    const share = row(menu, 'share');
    await waitUntil(() => share.hasSubmenu);
    share.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true, pointerType: 'touch' }));
    // wait-reason: negative assertion; the hover open delay is 150ms
    await aTimeout(250);
    expect(share.submenuOpen, 'touch').to.equal(false);
    share.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true, pointerType: 'mouse' }));
    share.inert = true;
    // wait-reason: negative assertion; the hover open delay is 150ms
    await aTimeout(250);
    expect(share.submenuOpen, 'inert').to.equal(false);
  });

  it('keeps an outer submenu open while Tab moves inside a nested one', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu data-lr-theme-scope label="Actions" style="--lr-transition-fast: 0ms">
      <lr-menu-item id="outer">Outer<lr-menu slot="submenu" id="level-1">
        <lr-menu-item id="inner">Inner<lr-menu slot="submenu" id="level-2">
          <lr-menu-item id="leaf">Leaf</lr-menu-item>
          <button slot="footer" id="done">Done</button>
        </lr-menu></lr-menu-item>
      </lr-menu></lr-menu-item>
    </lr-menu>`);
    const outer = row(menu, 'outer');
    const inner = row(menu, 'inner');
    await waitUntil(() => outer.hasSubmenu && inner.hasSubmenu);
    await outer.openSubmenu('first');
    await inner.openSubmenu('first');
    await waitUntil(() => document.activeElement?.id === 'leaf', 'focus reached the nested leaf');
    await sendKeys({ press: 'Tab' });
    await waitUntil(() => document.activeElement?.id === 'done', 'Tab moved to the nested footer');
    expect(inner.submenuOpen, 'nested').to.equal(true);
    expect(outer.submenuOpen, 'outer').to.equal(true);
  });

  it('leaves Escape a header control already handled to that control', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu label="Actions">
      <lr-menu-item id="share">Share<lr-menu slot="submenu"><input slot="header" id="filter" aria-label="Filter" /><lr-menu-item>Email</lr-menu-item></lr-menu></lr-menu-item>
    </lr-menu>`);
    const share = row(menu, 'share');
    await waitUntil(() => share.hasSubmenu);
    await share.openSubmenu('none');
    const filter = menu.querySelector<HTMLInputElement>('#filter')!;
    filter.addEventListener('keydown', (event) => event.preventDefault());
    press(filter, 'Escape');
    expect(share.submenuOpen).to.equal(true);
  });

  it('applies a live top-layer change to a submenu generated from direct items', async () => {
    const menu = await fixture<LyraMenu>(html`<lr-menu data-lr-theme-scope label="Actions" style="--lr-transition-fast: 0ms">
      <lr-menu-item id="share">Share<lr-menu-item slot="submenu">Email</lr-menu-item></lr-menu-item>
    </lr-menu>`);
    const share = row(menu, 'share');
    await waitUntil(() => share.hasSubmenu);
    await share.openSubmenu('none');
    const generated = share.shadowRoot!.querySelector<LyraMenu>('[data-generated-submenu]')!;
    const surface = generated.shadowRoot!.querySelector<HTMLElement>('.submenu-surface')!;
    await waitUntil(() => surface.style.left !== '', 'the generated submenu is placed');
    expect(surface.matches(':popover-open')).to.equal(false);
    menu.topLayer = true;
    await waitUntil(() => surface.matches(':popover-open'), 'the generated submenu is promoted');
    await share.closeSubmenu();
  });
});
