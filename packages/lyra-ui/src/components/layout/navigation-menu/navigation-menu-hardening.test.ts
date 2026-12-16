import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { activateNonmodalOverlay } from '../../../internal/nonmodal-overlay-manager.js';
import type { LyraNavigationMenuItem } from '../navigation-menu-item/navigation-menu-item.class.js';
import type { LyraNavigationMenu } from './navigation-menu.class.js';
import '../../lr-navigation-menu.js';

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
/** Opens a panel and waits for its placement: the panel stays `visibility: hidden` until it is
 *  positioned, and a control inside it cannot take focus before then. */
async function openPlaced(menu: LyraNavigationMenu, target: LyraNavigationMenuItem): Promise<void> {
  target.open = true;
  await settle(menu);
  const panel = target.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  await waitUntil(
    () => target.open && getComputedStyle(panel).visibility === 'visible',
    'the open panel was never placed',
  );
}
function key(target: HTMLElement, value: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}
function hover(target: Element): void {
  target.dispatchEvent(new PointerEvent('pointerover', {
    bubbles: true, composed: true, cancelable: true, pointerType: 'mouse', isPrimary: true, button: 0,
  }));
}

const panelMenu = () => html`
  <lr-navigation-menu>
    <lr-navigation-menu-item id="products"
      >Products<div slot="panel" style="inline-size: 14rem"
        ><a id="first" href="#first">First</a>
        <button id="hidden-step" tabindex="-1">Step</button>
        <div id="nested"><button id="nested-a">Nested A</button><button id="nested-b">Nested B</button></div>
        <a id="last" href="#last">Last</a></div
      ></lr-navigation-menu-item
    >
    <lr-navigation-menu-item id="resources"
      >Resources<div slot="panel"><a id="guides" href="#guides">Guides</a></div></lr-navigation-menu-item
    >
  </lr-navigation-menu>`;

describe('lr-navigation-menu panel arrow keys', () => {
  it('leaves arrow keys to an overlay open inside the panel', async () => {
    const menu = await fixture<LyraNavigationMenu>(panelMenu());
    await settle(menu);
    const products = item(menu, 'products');
    await openPlaced(menu, products);
    const nested = menu.querySelector<HTMLElement>('#nested')!;
    const handle = activateNonmodalOverlay({ host: nested, panel: () => nested, onEscape: () => {} });
    try {
      const origin = menu.querySelector<HTMLElement>('#nested-a')!;
      origin.focus();
      expect(document.activeElement?.id).to.equal('nested-a');
      const event = key(origin, 'ArrowDown');
      expect([event.defaultPrevented, document.activeElement?.id === 'nested-b']).to.deep.equal([false, false]);
    } finally {
      handle.deactivate();
    }
    products.open = false;
    await settle(menu);
  });

  it('does not jump to the first control from a control outside the arrow sequence', async () => {
    const menu = await fixture<LyraNavigationMenu>(panelMenu());
    await settle(menu);
    const products = item(menu, 'products');
    await openPlaced(menu, products);
    const origin = menu.querySelector<HTMLElement>('#hidden-step')!;
    origin.focus();
    expect(document.activeElement?.id).to.equal('hidden-step');
    const event = key(origin, 'ArrowDown');
    expect(event.defaultPrevented).to.equal(false);
    expect(document.activeElement?.id).to.equal('hidden-step');
    // A collected control still steps through the panel.
    const first = menu.querySelector<HTMLElement>('#first')!;
    first.focus();
    expect(key(first, 'ArrowDown').defaultPrevented).to.equal(true);
    expect(document.activeElement?.id).to.equal('nested-a');
    products.open = false;
    await settle(menu);
  });
});

describe('lr-navigation-menu lifecycle state', () => {
  it('applies the show delay when the recorded close time belongs to another clock', async () => {
    const menu = await fixture<LyraNavigationMenu>(html`<lr-navigation-menu show-delay="200" skip-delay="300">
      <lr-navigation-menu-item id="products">Products<div slot="panel"><a href="#a">A</a></div></lr-navigation-menu-item>
    </lr-navigation-menu>`);
    await settle(menu);
    const products = item(menu, 'products');
    // A close recorded on a clock that started earlier than this window's reads as "in the future".
    (menu as unknown as { lastCloseAt: number }).lastCloseAt = performance.now() + 1e6;
    hover(base(products));
    await nextFrame();
    expect(products.open).to.equal(false);
    // wait-reason: real timing semantics, the show delay must still open the panel afterwards
    await aTimeout(400);
    expect(products.open).to.equal(true);
    products.open = false;
    await settle(menu);
  });

  it('forgets placement-bound measurements and the close clock when detached or adopted', async () => {
    const menu = await fixture<LyraNavigationMenu>(html`<lr-navigation-menu mobile-breakpoint="auto">
      <lr-navigation-menu-item id="products">Products<div slot="panel"><a href="#a">A</a></div></lr-navigation-menu-item>
    </lr-navigation-menu>`);
    await settle(menu);
    const state = menu as unknown as { lastCloseAt: number; lastInlineSize?: number; autoRow?: unknown };
    await waitUntil(() => state.lastInlineSize !== undefined, 'the allocation was measured');
    state.lastCloseAt = 1;
    const parent = menu.parentElement!;
    menu.remove();
    expect([state.lastInlineSize, state.autoRow]).to.deep.equal([undefined, undefined]);
    parent.append(menu);
    await settle(menu);
    state.lastCloseAt = 1;
    const other = document.implementation.createHTMLDocument('other');
    other.body.append(menu);
    expect(state.lastCloseAt).to.equal(Number.NEGATIVE_INFINITY);
    expect([state.lastInlineSize, state.autoRow]).to.deep.equal([undefined, undefined]);
  });
});
