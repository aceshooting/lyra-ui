import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import '../../lr-dropdown-item.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';

describe('lr-menu-item canonical start/end slots and parts', () => {
  for (const tagName of ['lr-menu-item', 'lr-dropdown-item'] as const) {
    it(`${tagName} projects canonical start and end slots with start/end parts, aliases, and description wiring`, async () => {
      const host = await fixture<HTMLDivElement>(html`
        <div>
          <style>
            ${tagName}::part(start) { color: rgb(11, 22, 33); }
            ${tagName}::part(end) { color: rgb(44, 55, 66); }
          </style>
          <lr-menu label="Actions">
            ${tagName === 'lr-menu-item'
              ? html`<lr-menu-item id="item">
                  <span slot="start">S</span>
                  Action
                  <span slot="end" id="end-note">⌘K</span>
                </lr-menu-item>`
              : html`<lr-dropdown-item id="item">
                  <span slot="start">S</span>
                  Action
                  <span slot="end" id="end-note">⌘K</span>
                </lr-dropdown-item>`}
          </lr-menu>
        </div>
      `);
      const item = host.querySelector<LyraMenuItem>('#item')!;
      await item.updateComplete;
      await waitUntil(() => !item.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!.hidden);

      const startPart = item.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!;
      const endPart = item.shadowRoot!.querySelector<HTMLElement>('[part~="end"]')!;
      expect(startPart.getAttribute('part')!.split(/\s+/)).to.include.members(['start', 'icon']);
      expect(endPart.getAttribute('part')!.split(/\s+/)).to.include.members(['end', 'suffix']);
      expect(startPart.hidden).to.equal(false);
      expect(endPart.hidden).to.equal(false);
      expect(getComputedStyle(startPart).color).to.equal('rgb(11, 22, 33)');
      expect(getComputedStyle(endPart).color).to.equal('rgb(44, 55, 66)');
      expect(item.getAttribute('aria-describedby')).to.include('end-note');

      // Removing start/end content hides both wrappers cleanly.
      item.querySelector('[slot="start"]')!.remove();
      item.querySelector('[slot="end"]')!.remove();
      await waitUntil(() => startPart.hidden && endPart.hidden);
      expect(startPart.hidden).to.equal(true);
      expect(endPart.hidden).to.equal(true);
    });
  }
});
