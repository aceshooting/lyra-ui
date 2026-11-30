import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraNavigationMenu } from '../../src/components/layout/navigation-menu/navigation-menu.class.js';

it('serves the named header actions before hydration and keeps them visible beside the measured toggle', async () => {
  const template = html`<lr-navigation-menu aria-label="Library" mobile-breakpoint="auto"
    auto-compact-actions="before-items" style="inline-size: 120px">
    <lr-navigation-menu-item>Recent activity<a href="#history" slot="panel">View history</a></lr-navigation-menu-item>
    <button slot="actions" type="button">Search</button>
  </lr-navigation-menu>`;
  const server = await ssrStaticDocument(template);
  const serverMenu = server.querySelector('lr-navigation-menu')!;
  const actions = serverMenu.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
  expect(actions.hidden).to.equal(false);
  expect(actions.querySelector('slot')?.name).to.equal('actions');
  const menu = await ssrFixture<LyraNavigationMenu>(template);
  await waitUntil(() => menu.collapsed && menu.matches(':state(actions-compact)'));
  const toggle = menu.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
  expect(toggle.getAttribute('aria-controls')).to.equal(menu.shadowRoot!.querySelector('[role="list"]')!.id);
  const item = menu.querySelector('lr-navigation-menu-item')!;
  const trigger = item.shadowRoot!.querySelector('button')!;
  expect(trigger.getAttribute('aria-controls')).to.equal(item.shadowRoot!.querySelector('[part="panel"]')!.id);
  const button = menu.querySelector('button')!;
  expect(button.assignedSlot?.name).to.equal('actions');
  expect(button.getBoundingClientRect().width).to.be.greaterThan(0);
});
