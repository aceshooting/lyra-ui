import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-context-menu.js';
import '../../lr-dropdown-item.js';
import '../../lr-menu-label.js';
import '../../lr-dropdown.js';
import '../../lr-dialog.js';
import '../../lr-button.js';
import type { LyraContextMenu } from './context-menu.class.js';
import type { LyraDropdown } from '../overlay/dropdown.class.js';
import type { LyraDialog } from '../dialog/dialog.class.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';
import { HOLD_MS, record, popup, deepActiveId, byId, rightClick, syntheticContextMenu, touch, hold, release, frames } from '../../../../test/context-menu-fixtures.js';
(customElements.get('lr-context-menu') as unknown as { longPressDelayMs: number }).longPressDelayMs = 100;

afterEach(async () => {
  await resetMouse();
});

describe('<lr-context-menu>', () => {

  describe('nesting, surfaces and retargeting', () => {
    async function nested(): Promise<{ outer: LyraContextMenu; inner: LyraContextMenu }> {
      const outer = await fixture<LyraContextMenu>(html`
        <lr-context-menu id="outer" style="--show-duration: 0ms; --hide-duration: 0ms">
          <div slot="trigger" id="outer-area" style="padding: 16px">
            <lr-context-menu id="inner">
              <div slot="trigger" id="inner-area" style="inline-size: 200px; block-size: 80px">
                <button id="inner-btn">Inner</button>
              </div>
              <lr-menu label="Inner actions">
                <input slot="header" id="inner-filter" aria-label="Filter" />
                <lr-menu-item value="x" id="inner-row">Inner row</lr-menu-item>
              </lr-menu>
            </lr-context-menu>
          </div>
          <lr-menu-item value="o">Outer row</lr-menu-item>
        </lr-context-menu>
      `);
      const inner = outer.querySelector('#inner') as LyraContextMenu;
      await inner.updateComplete;
      return { outer, inner };
    }

    it('lets the innermost enabled region win and a veto claim the gesture', async () => {
      const { outer, inner } = await nested();
      const outerEvents = record(outer);
      const innerEvents = record(inner);
      const area = byId(inner, 'inner-area');
      expect(syntheticContextMenu(area, ...center(area))).to.equal(false);
      expect(innerEvents.count('lr-show')).to.equal(1);
      expect(outerEvents.count('lr-show')).to.equal(0);
      await inner.hide();

      inner.disabled = true;
      await inner.updateComplete;
      expect(syntheticContextMenu(area, ...center(area))).to.equal(false);
      expect(outerEvents.count('lr-show')).to.equal(1);
      await outer.hide();
      inner.disabled = false;
      await inner.updateComplete;

      inner.addEventListener('lr-show', (event) => event.preventDefault());
      expect(syntheticContextMenu(area, ...center(area))).to.equal(true);
      expect(outerEvents.count('lr-show')).to.equal(1);
    });

    it('lets only the inner region claim a nested long-press', async () => {
      const { outer, inner } = await nested();
      const outerEvents = record(outer);
      const innerEvents = record(inner);
      const area = byId(inner, 'inner-area');
      await hold(area);
      release(area);
      expect(innerEvents.count('lr-show')).to.equal(1);
      expect(outerEvents.count('lr-show')).to.equal(0);
    });

    it('never opens the outer menu from gestures inside the open inner menu', async () => {
      const { outer, inner } = await nested();
      const outerEvents = record(outer);
      const innerEvents = record(inner);
      byId(inner, 'inner-btn').focus();
      const shown = oneEvent(inner, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'inner-row', 'inner row focused');

      const filter = byId(inner, 'inner-filter');
      expect(syntheticContextMenu(filter, ...center(filter))).to.equal(true);
      const rect = popup(inner).getBoundingClientRect();
      await rightClick(Math.round(rect.right - 2), Math.round(rect.bottom - 2));
      await frames();
      let keyPrevented: boolean | undefined;
      const onKey = (event: KeyboardEvent): void => {
        if (event.key === 'F10') keyPrevented = event.defaultPrevented;
      };
      window.addEventListener('keydown', onKey);
      try {
        byId(inner, 'inner-row').focus();
        await sendKeys({ press: 'Shift+F10' });
      } finally {
        window.removeEventListener('keydown', onKey);
      }
      expect(keyPrevented).to.equal(true);
      await hold(byId(inner, 'inner-row'), {}, null);
      release(byId(inner, 'inner-row'));
      expect(outerEvents.count('lr-show')).to.equal(0);
      expect(innerEvents.count('lr-show')).to.equal(1);
    });

    it('claims gestures on the inner surface while its close is still animating', async () => {
      const { outer, inner } = await nested();
      inner.style.setProperty('--hide-duration', '400ms');
      const outerEvents = record(outer);
      const area = byId(inner, 'inner-area');
      const shown = oneEvent(inner, 'lr-after-show');
      syntheticContextMenu(area, ...center(area));
      await shown;
      const hidden = oneEvent(inner, 'lr-after-hide');
      void inner.hide({ focusTrigger: false });
      // The close has committed (`open` is false), so only the surface's own claims keep an
      // enclosing region from treating gestures on the fading rows as its own.
      expect(inner.open).to.equal(false);
      const row = byId(inner, 'inner-row');
      expect(syntheticContextMenu(row, ...center(row))).to.equal(false);
      touch('pointerdown', row, ...center(row));
      // wait-reason: hold the press across the long-press delay on a fading row
      await aTimeout(HOLD_MS);
      release(row);
      await hidden;
      expect(outerEvents.count('lr-show')).to.equal(0);
      expect(outer.open).to.equal(false);
    });

    it('leaves an open lr-dropdown surface in the region alone but opens from its trigger', async () => {
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
          <div slot="trigger" style="padding: 8px">
            <lr-dropdown id="dd" style="--show-duration: 0ms; --hide-duration: 0ms">
              <button slot="trigger" id="dd-trigger">Menu</button>
              <lr-dropdown-item value="one" id="dd-row">One</lr-dropdown-item>
            </lr-dropdown>
          </div>
          <lr-menu-item value="a">Alpha</lr-menu-item>
        </lr-context-menu>
      `);
      const events = record(el);
      const dropdown = byId<LyraDropdown>(el, 'dd');
      const opened = oneEvent(dropdown, 'lr-after-show');
      void dropdown.show();
      await opened;
      const row = byId(el, 'dd-row');
      expect(syntheticContextMenu(row, ...center(row))).to.equal(true);
      expect(events.count('lr-show')).to.equal(0);
      const closed = oneEvent(dropdown, 'lr-after-hide');
      void dropdown.hide();
      await closed;
      const trigger = byId(el, 'dd-trigger');
      expect(syntheticContextMenu(trigger, ...center(trigger))).to.equal(false);
      expect(events.count('lr-show')).to.equal(1);
    });

    it('reports retargeted targets and a frozen composed path', async () => {
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
          <div slot="trigger" id="region">
            <div id="open-host"></div>
            <div id="closed-host"></div>
            <div data-id="7"><lr-button id="lr-btn">Row</lr-button></div>
          </div>
          <lr-menu-item value="a">Alpha</lr-menu-item>
        </lr-context-menu>
      `);
      const openRoot = byId(el, 'open-host').attachShadow({ mode: 'open' });
      openRoot.innerHTML = '<span id="deep">Deep</span><slot></slot>';
      const closedRoot = byId(el, 'closed-host').attachShadow({ mode: 'closed' });
      closedRoot.innerHTML = '<span id="hidden-deep">Hidden</span>';
      const slotted = document.createElement('span');
      slotted.id = 'slotted';
      slotted.textContent = 'Slotted';
      byId(el, 'open-host').append(slotted);
      const events = record(el);

      syntheticContextMenu(openRoot.getElementById('deep')!, 1, 1);
      await el.hide({ focusTrigger: false });
      closedRoot.getElementById('hidden-deep')!.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true,
        composed: true,
        cancelable: true,
      }));
      await el.hide({ focusTrigger: false });
      syntheticContextMenu(slotted, 1, 1);
      await el.hide({ focusTrigger: false });
      const button = byId(el, 'lr-btn');
      await (button as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
      const inner = button.shadowRoot!.querySelector('button, [part~="base"]')!;
      syntheticContextMenu(inner, ...center(inner));

      expect(events.shows.map((detail) => detail.target?.id ?? detail.target?.localName)).to.deep.equal([
        'deep',
        'closed-host',
        'slotted',
        events.shows[3]!.target?.id ?? events.shows[3]!.target?.localName,
      ]);
      const last = events.shows[3]!;
      expect(last.target?.getRootNode() !== document).to.equal(true);
      expect(last.path.find((node) => node.matches('[data-id]'))?.getAttribute('data-id')).to.equal('7');
      expect(Object.isFrozen(last.path)).to.equal(true);
      expect(last.path[last.path.length - 1]?.id).to.equal('region');
    });

    it('closes only the menu on the first Escape inside a dialog', async () => {
      const dialog = await fixture<LyraDialog>(html`
        <lr-dialog label="Dialog" style="--show-duration: 0ms; --hide-duration: 0ms">
          <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
            <div slot="trigger"><button id="btn">Row</button></div>
            <lr-menu-item value="a" id="a">Alpha</lr-menu-item>
          </lr-context-menu>
        </lr-dialog>
      `);
      const dialogShown = oneEvent(dialog, 'lr-after-show');
      void dialog.show();
      await dialogShown;
      const el = dialog.querySelector('lr-context-menu') as LyraContextMenu;
      byId(el, 'btn').focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'a', 'row focused');
      const hidden = oneEvent(el, 'lr-after-hide');
      await sendKeys({ press: 'Escape' });
      await hidden;
      expect(dialog.open).to.equal(true);
      await waitUntil(() => deepActiveId() === 'btn', 'focus returned inside the dialog');
      const dialogHidden = oneEvent(dialog, 'lr-after-hide');
      await sendKeys({ press: 'Escape' });
      await dialogHidden;
      expect(dialog.open).to.equal(false);
    });
  });});
