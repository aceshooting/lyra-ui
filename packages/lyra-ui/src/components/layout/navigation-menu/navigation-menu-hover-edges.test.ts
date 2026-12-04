import { aTimeout, expect, fixture, html, nextFrame } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import type {
  LyraNavigationMenuItem,
  LyraNavigationMenuToggleDetail,
} from '../navigation-menu-item/navigation-menu-item.class.js';
import type { LyraNavigationMenu } from './navigation-menu.class.js';
import '../../lr-navigation-menu.js';

function items(): TemplateResult {
  return html`
    <lr-navigation-menu-item id="products"
      >Products<ul slot="panel" style="inline-size: 12rem; margin: 0"
        ><li><a id="products-a" href="#analytics">Analytics</a></li></ul
      ></lr-navigation-menu-item
    >
    <lr-navigation-menu-item id="resources"
      >Resources<ul slot="panel" style="inline-size: 14rem; margin: 0"
        ><li><a id="resources-a" href="#guides">Guides</a></li></ul
      ></lr-navigation-menu-item
    >
    <lr-navigation-menu-item id="plain">Plain action</lr-navigation-menu-item>
  `;
}

function item(menu: Element, id: string): LyraNavigationMenuItem {
  return menu.querySelector<LyraNavigationMenuItem>(`#${id}`)!;
}

function base(target: LyraNavigationMenuItem): HTMLElement {
  return target.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
}

async function settle(menu: LyraNavigationMenu): Promise<void> {
  await menu.updateComplete;
  for (const entry of menu.querySelectorAll<LyraNavigationMenuItem>('lr-navigation-menu-item')) {
    await entry.updateComplete;
  }
  await nextFrame();
  await menu.updateComplete;
}

async function menuFixture(template: TemplateResult): Promise<LyraNavigationMenu> {
  const menu = await fixture<LyraNavigationMenu>(template);
  await settle(menu);
  return menu;
}

function hover(target: Element): void {
  target.dispatchEvent(new PointerEvent('pointerover', {
    bubbles: true, composed: true, cancelable: true, pointerType: 'mouse', isPrimary: true, button: 0,
  }));
}

function recordToggles(menu: Element): string[] {
  const events: string[] = [];
  menu.addEventListener('lr-toggle', (event) => {
    const target = event.target as Element;
    if (target.localName !== 'lr-navigation-menu-item') return;
    const detail = (event as CustomEvent<LyraNavigationMenuToggleDetail>).detail;
    events.push(`${target.id}:${detail.expanded ? 'open' : 'close'}:${detail.source}`);
  });
  return events;
}

describe('<lr-navigation-menu> hover and activation edges', () => {
  it('closes a pinned panel when a plain (panel-less, link-less) item is clicked', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>${items()}</lr-navigation-menu>`);
    const products = item(menu, 'products');
    const events = recordToggles(menu);
    base(products).click();
    await settle(menu);
    expect(products.open).to.equal(true);
    base(item(menu, 'plain')).click();
    await settle(menu);
    expect(products.open, 'the plain item left the pinned panel open').to.equal(false);
    expect(events).to.deep.equal(['products:open:user', 'products:close:user']);
  });

  it('drops a pending hover open when its item is removed before show-delay elapses', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="120" skip-delay="0">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    const events = recordToggles(menu);
    hover(base(products));
    products.remove();
    // wait-reason: negative assertion, the pending show timer must never open a detached item
    await aTimeout(220);
    expect(products.open, 'a removed item opened from its stale hover').to.equal(false);
    expect(events).to.deep.equal([]);
    expect(item(menu, 'resources').open).to.equal(false);
  });

  it('opens once when a hovered item is opened programmatically before its show-delay elapses', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="120" skip-delay="0" hide-delay="0">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    const events = recordToggles(menu);
    hover(base(products));
    products.open = true;
    await settle(menu);
    // wait-reason: real timing semantics, the hover timer fires after the programmatic open
    await aTimeout(220);
    await settle(menu);
    expect(products.open).to.equal(true);
    expect(events, 'the late hover commit re-announced an already open item').to.deep.equal(['products:open:programmatic']);
    // The programmatic open is not a hover interaction: leaving the trigger keeps it open.
    base(products).dispatchEvent(new PointerEvent('pointerout', {
      bubbles: true, composed: true, pointerType: 'mouse', relatedTarget: document.body,
    }));
    await settle(menu);
    // wait-reason: negative assertion, a zero hide-delay would already have closed a hover panel
    await aTimeout(50);
    expect(products.open, 'pointer exit closed a programmatically opened panel').to.equal(true);
  });
});
