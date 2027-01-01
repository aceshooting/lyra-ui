import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-menu.js';
import '../../lr-dropdown.js';
import '../../lr-dropdown-item.js';
import type { LyraMenu } from './menu.class.js';
import type { LyraMenuItem } from './menu-item.class.js';
import type { LyraDropdown } from '../../overlays/overlay/dropdown.class.js';
import type { LyraDropdownItem } from './dropdown-item.class.js';

const hover = (target: Element): void => {
  target.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true, pointerType: 'mouse' }));
};
const key = (target: HTMLElement, value: string): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

describe('lr-menu-item loading spinner', () => {
  it('animates the spinner with the ambient duration and a linear easing', async () => {
    const item = await fixture<LyraMenuItem>(html`<lr-menu-item loading>Saving</lr-menu-item>`);
    const spinner = item.shadowRoot!.querySelector<HTMLElement>('[part~="spinner"]')!;
    const style = getComputedStyle(spinner);
    expect(style.animationName).to.equal('lr-menu-item-spin');
    expect(style.animationTimingFunction).to.equal('linear');
    expect(style.animationIterationCount).to.equal('infinite');
  });

  it('stops or flattens the spinner under reduced motion', async () => {
    await setReducedMotion('reduce');
    try {
      const item = await fixture<LyraMenuItem>(html`<lr-menu-item loading>Saving</lr-menu-item>`);
      const spinner = item.shadowRoot!.querySelector<HTMLElement>('[part~="spinner"]')!;
      const style = getComputedStyle(spinner);
      expect(style.animationName === 'none' || parseFloat(style.animationDuration) < 0.01).to.equal(true);
    } finally {
      await setReducedMotion('no-preference');
    }
  });
});

describe('lr-menu submenu hover-intent close', () => {
  it('closes a submenu opened by hovering past another one once the pointer moves on', async () => {
    const menu = await fixture<LyraMenu>(html`
      <lr-menu label="Actions">
        <lr-menu-item id="a">Share<lr-menu slot="submenu"><lr-menu-item>Email</lr-menu-item></lr-menu></lr-menu-item>
        <lr-menu-item id="b">Export<lr-menu slot="submenu"><lr-menu-item>PDF</lr-menu-item></lr-menu></lr-menu-item>
        <lr-menu-item id="c">Rename</lr-menu-item>
      </lr-menu>
    `);
    const a = menu.querySelector<LyraMenuItem>('#a')!;
    const b = menu.querySelector<LyraMenuItem>('#b')!;
    const c = menu.querySelector<LyraMenuItem>('#c')!;
    await waitUntil(() => a.hasSubmenu && b.hasSubmenu);
    await a.openSubmenu('none');
    expect(a.submenuOpen).to.equal(true);
    hover(b);
    await waitUntil(() => b.submenuOpen, 'hovering the second parent opens its submenu');
    expect(a.submenuOpen).to.equal(false);
    hover(c);
    // wait-reason: real timing semantics, the close delay must elapse after the pointer left
    await aTimeout(700);
    expect(b.submenuOpen).to.equal(false);
  });

  const withSubmenu = async (): Promise<[LyraDropdown, LyraDropdownItem]> => {
    const el = await fixture<LyraDropdown>(html`
      <lr-dropdown>
        <button slot="trigger">Actions</button>
        <lr-dropdown-item>Rename</lr-dropdown-item>
        <lr-dropdown-item id="share">Share
          <lr-dropdown-item slot="submenu" value="email">Email</lr-dropdown-item>
        </lr-dropdown-item>
      </lr-dropdown>
    `);
    const row = el.querySelector<LyraDropdownItem>('#share')!;
    el.querySelector<HTMLButtonElement>('button')!.click();
    await waitUntil(() => el.open && row.hasSubmenu && el.contains(document.activeElement));
    return [el, row];
  };

  it('keeps a submenu closed that Escape closed right after a click opened it', async () => {
    const [el, row] = await withSubmenu();
    hover(row);
    row.click();
    await waitUntil(() => row.submenuOpen, 'the click opens the submenu');
    key(document.activeElement as HTMLElement, 'Escape');
    expect(row.submenuOpen).to.equal(false);
    // wait-reason: negative assertion, the hover that began before the click must not open it again
    await aTimeout(300);
    expect(row.submenuOpen).to.equal(false);
    key(document.activeElement as HTMLElement, 'Escape');
    await waitUntil(() => !el.open, 'the next Escape closes the menu');
  });

  it('opens nothing for a resting pointer once the keyboard moves through the menu', async () => {
    const [el, row] = await withSubmenu();
    hover(row);
    key(el.querySelector<LyraDropdownItem>('lr-dropdown-item')!, 'Home');
    // wait-reason: negative assertion, longer than the hover delay
    await aTimeout(300);
    expect(row.submenuOpen).to.equal(false);
  });
});

describe('lr-menu stay-open nested selection', () => {
  it('keeps a stay-open dropdown and its submenu open without cancelling the nested lr-select', async () => {
    const el = await fixture<LyraDropdown>(html`
      <lr-dropdown stay-open-on-select>
        <button slot="trigger">Actions</button>
        <lr-dropdown-item id="share">Share
          <lr-dropdown-item slot="submenu" value="email">Email</lr-dropdown-item>
        </lr-dropdown-item>
      </lr-dropdown>
    `);
    const parent = el.querySelector<LyraDropdownItem>('#share')!;
    el.querySelector<HTMLButtonElement>('button')!.click();
    await el.updateComplete;
    await waitUntil(() => parent.hasSubmenu);
    await parent.openSubmenu('none');
    const prevented: boolean[] = [];
    document.addEventListener('lr-select', (event) => prevented.push(event.defaultPrevented), { once: true });
    el.querySelector<LyraDropdownItem>('[value="email"]')!.select();
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await el.updateComplete;
    // wait-reason: negative assertion, no deferred dismissal may follow the selection
    await aTimeout(50);
    expect(prevented).to.deep.equal([false]);
    expect(el.open).to.equal(true);
    expect(parent.submenuOpen).to.equal(true);
  });
});

describe('lr-menu arrow keys follow the rendered direction', () => {
  it('opens a submenu with ArrowRight when CSS direction overrides an RTL dir attribute', async () => {
    const menu = await fixture<LyraMenu>(html`
      <lr-menu label="Actions" dir="rtl" style="direction: ltr">
        <lr-menu-item id="share">Share<lr-menu slot="submenu"><lr-menu-item>Email</lr-menu-item></lr-menu></lr-menu-item>
      </lr-menu>
    `);
    const share = menu.querySelector<LyraMenuItem>('#share')!;
    await waitUntil(() => share.hasSubmenu && share.tabIndex === 0);
    share.focus();
    const event = key(share, 'ArrowRight');
    expect(event.defaultPrevented).to.equal(true);
    await waitUntil(() => share.submenuOpen);
  });

  it('still opens a submenu with ArrowLeft in a genuinely RTL menu', async () => {
    const menu = await fixture<LyraMenu>(html`
      <lr-menu label="Actions" dir="rtl">
        <lr-menu-item id="share">Share<lr-menu slot="submenu"><lr-menu-item>Email</lr-menu-item></lr-menu></lr-menu-item>
      </lr-menu>
    `);
    const share = menu.querySelector<LyraMenuItem>('#share')!;
    await waitUntil(() => share.hasSubmenu && share.tabIndex === 0);
    share.focus();
    expect(key(share, 'ArrowRight').defaultPrevented).to.equal(false);
    expect(key(share, 'ArrowLeft').defaultPrevented).to.equal(true);
    await waitUntil(() => share.submenuOpen);
  });
});

describe('lr-menu-item submenu name', () => {
  it('follows a label edit made while open when the row has a dangling aria-labelledby', async () => {
    const menu = await fixture<LyraMenu>(html`
      <lr-menu label="Actions">
        <lr-menu-item id="share" aria-labelledby="missing-label">Share<lr-menu slot="submenu"><lr-menu-item>Email</lr-menu-item></lr-menu></lr-menu-item>
      </lr-menu>
    `);
    const share = menu.querySelector<LyraMenuItem>('#share')!;
    const panel = share.querySelector('lr-menu')!;
    await waitUntil(() => share.hasSubmenu && panel.getAttribute('aria-label') === 'Share');
    await share.openSubmenu('none');
    share.firstChild!.textContent = 'Send';
    await waitUntil(() => panel.getAttribute('aria-label') === 'Send', 'the open submenu follows the row label');
    await share.closeSubmenu();
  });
});

describe('lr-menu-item attribute normalization', () => {
  it('restores defaults on removal and repairs invalid closed-set attributes', async () => {
    const item = await fixture<LyraMenuItem>(html`<lr-menu-item value="x" size="l" variant="danger" type="checkbox">Row</lr-menu-item>`);
    item.removeAttribute('value');
    item.removeAttribute('size');
    item.removeAttribute('variant');
    item.removeAttribute('type');
    await item.updateComplete;
    expect([item.value, item.size, item.variant, item.type]).to.deep.equal(['', 'm', 'neutral', 'normal']);
    item.setAttribute('size', 'huge');
    item.setAttribute('variant', 'loud');
    item.setAttribute('type', 'toggle');
    await item.updateComplete;
    expect([item.size, item.variant, item.type]).to.deep.equal(['m', 'neutral', 'normal']);
    expect(['size', 'variant', 'type'].map((name) => item.getAttribute(name))).to.deep.equal(['m', 'neutral', 'normal']);
    item.setAttribute('variant', 'default');
    await item.updateComplete;
    expect(item.variant).to.equal('neutral');
    expect(item.getAttribute('variant')).to.equal('neutral');
    const loose = item as unknown as Record<'size' | 'variant' | 'type', unknown>;
    loose.size = 'enormous';
    loose.variant = 42;
    loose.type = null;
    expect([item.size, item.variant, item.type]).to.deep.equal(['m', 'neutral', 'normal']);
  });

  it('keeps the established initial reflection of size, variant and type', async () => {
    const item = await fixture<LyraMenuItem>(html`<lr-menu-item>Row</lr-menu-item>`);
    expect(['size', 'variant', 'type'].map((name) => item.getAttribute(name))).to.deep.equal(['m', 'neutral', 'normal']);
    item.size = 's';
    await item.updateComplete;
    expect(item.getAttribute('size')).to.equal('s');
  });
});
