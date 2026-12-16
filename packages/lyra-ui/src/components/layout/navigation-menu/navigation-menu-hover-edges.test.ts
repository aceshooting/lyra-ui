import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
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

  it('keeps a hover-opened panel open when the pointer reaches its panel before hide-delay elapses', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="0" hide-delay="150">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    const events = recordToggles(menu);
    hover(base(products));
    await settle(menu);
    expect(products.open, 'hover never opened').to.equal(true);
    const link = menu.querySelector<HTMLElement>('#products-a')!;
    base(products).dispatchEvent(new PointerEvent('pointerout', {
      bubbles: true, composed: true, pointerType: 'mouse', relatedTarget: document.body,
    }));
    hover(link);
    // wait-reason: negative assertion, the cancelled hide timer must not close the panel after its delay
    await aTimeout(250);
    expect(products.open, 'the pointer crossing into the panel did not cancel the pending close').to.equal(true);
    expect(events).to.deep.equal(['products:open:user']);
    // Control: leaving without returning closes once the hide-delay elapses.
    link.dispatchEvent(new PointerEvent('pointerout', {
      bubbles: true, composed: true, pointerType: 'mouse', relatedTarget: document.body,
    }));
    await waitUntil(() => !products.open, 'leaving the open item never closed its hover panel');
    expect(events).to.deep.equal(['products:open:user', 'products:close:user']);
  });

  it('closes the open panel when a panel link or a top-level link item is activated', async () => {
    const menu = await menuFixture(html`<lr-navigation-menu>
      <lr-navigation-menu-item id="home" href="#home">Home</lr-navigation-menu-item>
      ${items()}
    </lr-navigation-menu>`);
    // A router owns navigation: the activation still closes the panel.
    menu.addEventListener('click', (event) => event.preventDefault());
    const products = item(menu, 'products');
    const events = recordToggles(menu);
    base(products).click();
    await settle(menu);
    expect(products.open).to.equal(true);
    menu.querySelector<HTMLElement>('#products-a')!.click();
    await settle(menu);
    expect(products.open, 'a panel link activation left the panel open').to.equal(false);
    base(products).click();
    await settle(menu);
    expect(products.open).to.equal(true);
    base(item(menu, 'home')).click();
    await settle(menu);
    expect(products.open, 'a link item activation left the panel open').to.equal(false);
    expect(events).to.deep.equal(['products:open:user', 'products:close:user', 'products:open:user', 'products:close:user']);
  });

  it('abandons a pending hover open when focus enters a panel opened meanwhile', async () => {
    const menu = await menuFixture(
      html`<lr-navigation-menu show-delay="60" skip-delay="0">${items()}</lr-navigation-menu>`,
    );
    const products = item(menu, 'products');
    const resources = item(menu, 'resources');
    hover(base(resources));
    products.open = true;
    await settle(menu);
    const link = menu.querySelector<HTMLElement>('#products-a')!;
    link.focus();
    // wait-reason: negative assertion, the pending show timer must not switch away from focused content
    await aTimeout(160);
    expect(products.open).to.equal(true);
    expect(resources.open).to.equal(false);
    expect(document.activeElement === link).to.equal(true);
  });
});
