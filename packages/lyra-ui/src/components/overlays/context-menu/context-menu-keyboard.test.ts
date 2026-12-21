import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-context-menu.js';
import '../../lr-dropdown-item.js';
import '../../lr-menu-label.js';
import '../../lr-dropdown.js';
import '../../lr-dialog.js';
import '../../lr-button.js';
import type { LyraContextMenu } from './context-menu.class.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { GAP, record, popup, deepActiveId, byId, syntheticContextMenu, near, frames, basic } from '../../../../test/context-menu-fixtures.js';
(customElements.get('lr-context-menu') as unknown as { longPressDelayMs: number }).longPressDelayMs = 100;

afterEach(async () => {
  await resetMouse();
});

describe('<lr-context-menu>', () => {

  describe('keyboard', () => {
    it('opens below the focused element on Shift+F10 and focuses the first row', async () => {
      const el = await basic();
      const events = record(el);
      const button = byId(el, 'btn');
      button.focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'copy', 'first row focused');
      expect(events.count('lr-show')).to.equal(1);
      expect(events.shows[0]!.source).to.equal('keyboard');
      expect(events.shows[0]!.target?.id).to.equal('btn');
      const anchor = button.getBoundingClientRect();
      const rect = popup(el).getBoundingClientRect();
      expect(near(rect.top, anchor.bottom)).to.equal(true);
      expect(near(rect.left, anchor.left + GAP)).to.equal(true);
    });

    it('opens on the ContextMenu key', async () => {
      const el = await basic();
      const events = record(el);
      byId(el, 'btn').focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'ContextMenu' });
      await shown;
      expect(events.shows[0]!.source).to.equal('keyboard');
      await waitUntil(() => deepActiveId() === 'copy', 'first row focused');
    });

    it('anchors at the inline-start edge of the focused element under RTL', async () => {
      const el = await basic({ dir: 'rtl' });
      const button = byId(el, 'btn');
      button.focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      expect(near(popup(el).getBoundingClientRect().right, button.getBoundingClientRect().right - GAP))
        .to.equal(true);
    });

    it('dedupes the platform contextmenu that follows a keyboard gesture', async () => {
      const el = await basic();
      const events = record(el);
      const button = byId(el, 'btn');
      button.focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      expect(syntheticContextMenu(button)).to.equal(false);
      expect(events.count('lr-show')).to.equal(1);
    });

    it('does not ask twice after a vetoed keyboard gesture, and asks again after a new key', async () => {
      const el = await basic();
      const events = record(el);
      el.addEventListener('lr-show', (event) => event.preventDefault());
      const button = byId(el, 'btn');
      button.focus();
      const natives: boolean[] = [];
      const onNative = (event: Event): void => {
        natives.push(event.defaultPrevented);
      };
      window.addEventListener('contextmenu', onNative);
      try {
        await sendKeys({ press: 'Shift+F10' });
        await frames();
        if (natives.length === 0) expect(syntheticContextMenu(button)).to.equal(true);
        else expect(natives.every((prevented) => !prevented)).to.equal(true);
        expect(events.count('lr-show')).to.equal(1);
        button.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, composed: true }));
        expect(syntheticContextMenu(button)).to.equal(true);
        expect(events.count('lr-show')).to.equal(2);
      } finally {
        window.removeEventListener('contextmenu', onNative);
      }
    });

    it('ignores modified, composing and already-prevented keys', async () => {
      const el = await basic();
      const events = record(el);
      const button = byId(el, 'btn');
      const key = (init: KeyboardEventInit): void => {
        button.dispatchEvent(new KeyboardEvent('keydown', {
          bubbles: true,
          composed: true,
          cancelable: true,
          ...init,
        }));
      };
      key({ key: 'F10', shiftKey: true, ctrlKey: true });
      key({ key: 'F10', shiftKey: true, altKey: true });
      key({ key: 'F10', shiftKey: true, metaKey: true });
      key({ key: 'ContextMenu', isComposing: true });
      const prevented = (event: Event): void => event.preventDefault();
      button.addEventListener('keydown', prevented);
      key({ key: 'ContextMenu' });
      button.removeEventListener('keydown', prevented);
      await frames();
      expect(events.count('lr-show')).to.equal(0);
    });

    it('silently re-anchors on Shift+F10 while open', async () => {
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
          <div slot="trigger" style="padding: 8px"><button id="btn">Row</button></div>
          <lr-menu-item value="a" disabled>Only</lr-menu-item>
        </lr-context-menu>
      `);
      const events = record(el);
      const button = byId(el, 'btn');
      button.focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      expect(deepActiveId()).to.equal('btn');
      button.style.marginTop = '40px';
      let prevented: boolean | undefined;
      const onKey = (event: KeyboardEvent): void => {
        if (event.key === 'F10') prevented = event.defaultPrevented;
      };
      window.addEventListener('keydown', onKey);
      try {
        await sendKeys({ press: 'Shift+F10' });
      } finally {
        window.removeEventListener('keydown', onKey);
      }
      await waitUntil(
        () => near(popup(el).getBoundingClientRect().top, button.getBoundingClientRect().bottom),
        'popup re-anchored below the moved button',
      );
      expect(prevented).to.equal(true);
      expect(events.count('lr-show')).to.equal(1);
      expect(events.count('lr-after-show')).to.equal(1);
      expect(el.open).to.equal(true);
    });
  });});
