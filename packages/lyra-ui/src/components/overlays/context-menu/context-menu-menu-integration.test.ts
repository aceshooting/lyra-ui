import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-context-menu.js';
import '../../lr-dropdown-item.js';
import '../../lr-menu-label.js';
import '../../lr-dropdown.js';
import '../../lr-dialog.js';
import '../../lr-button.js';
import type { LyraContextMenu } from './context-menu.class.js';
import type { LyraMenuItem } from '../../layout/menu/menu-item.class.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { record, shell, deepActiveId, byId, hold, release, frames, basic } from '../../../../test/context-menu-fixtures.js';
(customElements.get('lr-context-menu') as unknown as { longPressDelayMs: number }).longPressDelayMs = 100;

afterEach(async () => {
  await resetMouse();
});

describe('<lr-context-menu>', () => {

  describe('focus return', () => {
    it('returns focus only to a target related to the gesture', async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <input id="outside" aria-label="Search" />
          <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
            <div slot="trigger" id="area" style="inline-size: 200px; block-size: 80px">
              <button id="btn">Row</button>
            </div>
            <lr-menu-item value="a" id="first">Alpha</lr-menu-item>
          </lr-context-menu>
        </div>
      `);
      const el = wrapper.querySelector('lr-context-menu') as LyraContextMenu;
      const outside = byId<HTMLInputElement>(wrapper, 'outside');

      outside.focus();
      let shown = oneEvent(el, 'lr-after-show');
      const down = await hold(byId(el, 'area'));
      await shown;
      release(byId(el, 'area'));
      void down;
      await waitUntil(() => deepActiveId() === 'first', 'first row focused after long-press');
      let hidden = oneEvent(el, 'lr-after-hide');
      await sendKeys({ press: 'Enter' });
      await hidden;
      await frames();
      expect(deepActiveId()).to.not.equal('outside');

      byId(el, 'btn').focus();
      shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'first', 'first row focused after keyboard open');
      hidden = oneEvent(el, 'lr-after-hide');
      await sendKeys({ press: 'Escape' });
      await hidden;
      await waitUntil(() => deepActiveId() === 'btn', 'focus returned to the region button');

      outside.focus();
      shown = oneEvent(el, 'lr-after-show');
      el.showAt({ x: 50, y: 50 });
      await shown;
      hidden = oneEvent(el, 'lr-after-hide');
      await sendKeys({ press: 'Escape' });
      await hidden;
      await frames();
      expect(deepActiveId()).to.not.equal('outside');

      outside.focus();
      shown = oneEvent(el, 'lr-after-show');
      el.showAt({ x: 50, y: 50 }, { returnFocusTo: outside });
      await shown;
      await waitUntil(() => deepActiveId() === 'first', 'first row focused after showAt');
      hidden = oneEvent(el, 'lr-after-hide');
      await sendKeys({ press: 'Escape' });
      await hidden;
      await waitUntil(() => deepActiveId() === 'outside', 'explicit return target focused');
    });
  });

  describe('menu integration', () => {
    it('navigates rows and skips disabled and inert rows', async () => {
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
          <div slot="trigger"><button id="btn">Row</button></div>
          <lr-menu-item value="a" id="a">Alpha</lr-menu-item>
          <lr-menu-item value="b" id="b" disabled>Bravo</lr-menu-item>
          <lr-menu-item value="c" id="c" inert>Charlie</lr-menu-item>
          <lr-menu-item value="d" id="d">Delta</lr-menu-item>
          <lr-menu-item value="e" id="e">Echo</lr-menu-item>
        </lr-context-menu>
      `);
      byId(el, 'btn').focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'a', 'first row focused');
      await sendKeys({ press: 'ArrowDown' });
      expect(deepActiveId()).to.equal('d');
      await sendKeys({ press: 'End' });
      expect(deepActiveId()).to.equal('e');
      await sendKeys({ press: 'Home' });
      expect(deepActiveId()).to.equal('a');
      await sendKeys({ press: 'e' });
      await waitUntil(() => deepActiveId() === 'e', 'type-ahead moves to Echo');
    });

    it('opens and closes submenus and returns focus after the final Escape', async () => {
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
          <div slot="trigger"><button id="btn">Row</button></div>
          <lr-menu-item value="more" id="parent">
            More
            <lr-menu-item slot="submenu" value="child" id="child">Child</lr-menu-item>
          </lr-menu-item>
        </lr-context-menu>
      `);
      byId(el, 'btn').focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'parent', 'parent focused');
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => deepActiveId() === 'child', 'submenu opened');
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => deepActiveId() === 'parent', 'submenu closed');
      expect(el.open).to.equal(true);
      const hidden = oneEvent(el, 'lr-after-hide');
      await sendKeys({ press: 'Escape' });
      await hidden;
      await waitUntil(() => deepActiveId() === 'btn', 'focus returned');
    });

    it('opens submenus with ArrowLeft under RTL', async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div dir="rtl">
          <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
            <div slot="trigger"><button id="btn">Row</button></div>
            <lr-menu-item value="more" id="parent">
              <span id="more-label">More</span>
              <lr-menu-item slot="submenu" value="child" id="child">Child</lr-menu-item>
            </lr-menu-item>
          </lr-context-menu>
        </div>
      `);
      const el = wrapper.querySelector('lr-context-menu') as LyraContextMenu;
      byId(el, 'btn').focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'parent', 'parent focused');
      await sendKeys({ press: 'ArrowLeft' });
      await waitUntil(() => deepActiveId() === 'child', 'submenu opened with ArrowLeft');
    });

    it('lets lr-select through once and keeps the menu open when it is prevented', async () => {
      const el = await basic();
      const selected: string[] = [];
      el.addEventListener('lr-select', (event) => {
        selected.push(((event as CustomEvent<{ item: LyraMenuItem }>).detail.item.value) ?? '');
      });
      const events = record(el);
      byId(el, 'btn').focus();
      let shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'copy', 'first row focused');
      const hidden = oneEvent(el, 'lr-after-hide');
      await sendKeys({ press: 'Enter' });
      await hidden;
      expect(selected).to.deep.equal(['copy']);
      expect(events.count('lr-hide')).to.equal(1);
      await waitUntil(() => deepActiveId() === 'btn', 'focus returned after activation');

      const veto = (event: Event): void => event.preventDefault();
      el.addEventListener('lr-select', veto);
      shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'copy', 'first row focused again');
      await sendKeys({ press: 'Enter' });
      await frames();
      expect(el.open).to.equal(true);
      el.removeEventListener('lr-select', veto);
    });

    it('stays open when lr-hide is vetoed on Escape', async () => {
      const el = await basic();
      byId(el, 'btn').focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'copy', 'first row focused');
      const veto = (event: Event): void => event.preventDefault();
      el.addEventListener('lr-hide', veto);
      await sendKeys({ press: 'Escape' });
      await frames();
      expect(el.open).to.equal(true);
      expect(el.matches(':state(open)')).to.equal(true);
      el.removeEventListener('lr-hide', veto);
    });

    it('closes without restoring focus when Tab leaves the surface', async () => {
      const el = await basic();
      const events = record(el);
      byId(el, 'btn').focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'copy', 'first row focused');
      const hidden = oneEvent(el, 'lr-after-hide');
      await sendKeys({ press: 'Tab' });
      await hidden;
      await frames();
      expect(events.count('lr-hide')).to.equal(1);
      expect(deepActiveId()).to.equal('after');
    });

    it('stays open while Tab moves between a consumer menu header, rows and footer', async () => {
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
          <div slot="trigger"><button id="btn">Row</button></div>
          <lr-menu label="Actions">
            <input slot="header" id="filter" aria-label="Filter" />
            <lr-menu-item value="a" id="a">Alpha</lr-menu-item>
            <button slot="footer" id="footer">Manage</button>
          </lr-menu>
        </lr-context-menu>
      `);
      byId(el, 'btn').focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      byId(el, 'filter').focus();
      await sendKeys({ press: 'Tab' });
      await sendKeys({ press: 'Tab' });
      await frames();
      expect(deepActiveId()).to.equal('footer');
      expect(el.open).to.equal(true);
    });

    it('propagates size to the rows', async () => {
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu size="s">
          <div slot="trigger"><button>Row</button></div>
          <lr-menu-item value="a" id="a">Alpha</lr-menu-item>
        </lr-context-menu>
      `);
      await el.updateComplete;
      await shell(el).updateComplete;
      await waitUntil(() => (byId(el, 'a') as LyraMenuItem).size === 's', 'row size propagated');
    });
  });});
