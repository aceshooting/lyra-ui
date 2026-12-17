import { fixture, html } from '@open-wc/testing';
import type { LyraMenuItem } from '../src/components/lr-menu-item.js';
import type { LyraMenu } from '../src/components/lr-menu.js';

// role="menuitem" requires a role="menu"/"menubar"/"group" ancestor to
// satisfy axe's aria-required-parent rule -- <lr-menu> normally supplies
// that; a plain wrapper stands in for it here since this file tests
// <lr-menu-item> in isolation, mirroring lr-conversation-item's
// identical fixtureInListbox helper for its own role="option".
export async function fixtureInMenu(
  item: import('lit').TemplateResult
): Promise<LyraMenuItem> {
  const wrapper = (await fixture(
    html`<div role="menu" aria-label="Actions">${item}</div>`
  )) as HTMLElement;
  return wrapper.querySelector('lr-menu-item') as LyraMenuItem;
}

export async function fixtureInOwnedMenu(
  item: import('lit').TemplateResult
): Promise<{ menu: LyraMenu; item: LyraMenuItem }> {
  const menu = await fixture<LyraMenu>(
    html`<lr-menu label="Actions">${item}</lr-menu>`
  );
  return { menu, item: menu.querySelector('lr-menu-item') as LyraMenuItem };
}

export class MenuItemLabelForwardWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <div role="menu" aria-label="Actions">
        <lr-menu-item id="item" value="share">
          <slot>Forwarded fallback</slot>
          <lr-menu id="panel" slot="submenu">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `;
  }
}
