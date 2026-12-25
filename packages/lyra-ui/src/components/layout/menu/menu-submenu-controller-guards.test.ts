import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import type { LyraMenu } from '../../lr-menu.js';

interface Controller {
  readonly open: boolean;
  attach(anchor: HTMLElement, changed: (open: boolean) => void): void;
  detach(anchor: HTMLElement): void;
  show(): Promise<void>;
}
const controllerOf = (menu: LyraMenu): Controller => {
  const key = Object.getOwnPropertySymbols(menu).find((symbol) =>
    typeof (menu as unknown as Record<symbol, Partial<Controller> | undefined>)[symbol]?.attach === 'function')!;
  return (menu as unknown as Record<symbol, Controller>)[key]!;
};

describe('a menu handed between submenu openers', () => {
  it('opens only for an attached opener and closes for the previous one', async () => {
    const root = await fixture<HTMLElement>(html`
      <div><button id="a">A</button><button id="b">B</button>
        <lr-menu aria-label="More"><lr-menu-item>One</lr-menu-item><lr-menu-item>Two</lr-menu-item></lr-menu></div>`);
    const menu = root.querySelector<LyraMenu>('lr-menu')!;
    await menu.updateComplete;
    const [a, b] = [root.querySelector<HTMLElement>('#a')!, root.querySelector<HTMLElement>('#b')!];
    const controller = controllerOf(menu);
    await controller.show();
    expect(controller.open, 'nothing is attached').to.equal(false);

    const states: boolean[] = [];
    controller.attach(a, (open) => states.push(open));
    await controller.show();
    expect(controller.open).to.equal(true);
    controller.attach(b, () => {});
    expect(states).to.deep.equal([true, false]);
    controller.detach(a);
    await controller.show();
    expect(controller.open, 'a stale opener cannot detach the menu').to.equal(true);
    controller.detach(b);
    expect(controller.open).to.equal(false);
    await menu.updateComplete;
    expect(menu.hasAttribute('data-inline')).to.equal(true);
  });
});
