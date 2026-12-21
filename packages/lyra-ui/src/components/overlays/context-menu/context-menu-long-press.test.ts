import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-context-menu.js';
import '../../lr-dropdown-item.js';
import '../../lr-menu-label.js';
import '../../lr-dropdown.js';
import '../../lr-dialog.js';
import '../../lr-button.js';
import type { LyraContextMenu } from './context-menu.class.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';
import { HOLD_MS, record, popup, byId, openByRightClick, touch, hold, release, near, basic } from '../../../../test/context-menu-fixtures.js';
(customElements.get('lr-context-menu') as unknown as { longPressDelayMs: number }).longPressDelayMs = 100;

afterEach(async () => {
  await resetMouse();
});

describe('<lr-context-menu>', () => {

  describe('long-press', () => {
    it('retires a pending hold after a programmatic open without opening twice or changing the anchor', async () => {
      const el = await basic();
      const plain = byId(el, 'plain'), events = record(el);
      const [x, y] = center(plain);
      touch('pointerdown', plain, x, y);
      const shown = oneEvent(el, 'lr-after-show');
      el.showAt({ x: x + 30, y: y + 20, contextElement: plain });
      await shown;
      const bounds = popup(el).getBoundingClientRect();
      // wait-reason: Keep the original press active past its timer to detect a duplicate open.
      await aTimeout(HOLD_MS);
      release(plain);
      expect(events.log).to.deep.equal(['lr-show', 'lr-after-show']);
      expect(events.shows[0]?.source).to.equal('programmatic');
      expect(el.open).to.equal(true);
      expect(popup(el).getBoundingClientRect().left).to.be.closeTo(bounds.left, 1);
      expect(popup(el).getBoundingClientRect().top).to.be.closeTo(bounds.top, 1);

      await el.hide();
      const reopened = oneEvent(el, 'lr-after-show');
      await hold(plain);
      await reopened;
      release(plain);
      expect(events.count('lr-show')).to.equal(2);
      expect(events.shows[1]?.source).to.equal('long-press');
      expect(el.open).to.equal(true);
    });

    it('honors the normal press duration before opening', async () => {
      const el = await basic();
      const menu = customElements.get('lr-context-menu') as typeof LyraContextMenu;
      const previous = menu.longPressDelayMs;
      const events = record(el);
      const area = byId(el, 'area');
      menu.longPressDelayMs = 500;
      try {
        touch('pointerdown', area, ...center(area));
        // wait-reason: observe before the normal product timer expires, then await the actual event.
        await aTimeout(150);
        expect(events.count('lr-show')).to.equal(0);
        await waitUntil(() => events.count('lr-show') === 1, 'normal long-press timer opened', { timeout: 1500 });
        release(area);
      } finally {
        menu.longPressDelayMs = previous;
      }
    });

    it('opens after a touch hold with the press point and path', async () => {
      const el = await basic();
      const events = record(el);
      const plain = byId(el, 'plain');
      const [x, y] = center(plain);
      const shown = oneEvent(el, 'lr-after-show');
      const down = await hold(plain);
      await shown;
      release(plain);
      expect(events.count('lr-show')).to.equal(1);
      const detail = events.shows[0]!;
      expect(detail.source).to.equal('long-press');
      expect(near(detail.clientX, x)).to.equal(true);
      expect(near(detail.clientY, y)).to.equal(true);
      expect(detail.originalEvent === down).to.equal(true);
      expect(detail.path[0]?.id).to.equal('plain');
    });

    for (const pointerType of ['touch', 'pen']) {
      it(`cancels a pending ${pointerType} hold on native container scroll and opens on a fresh hold`, async () => {
        const scroller = await fixture<HTMLElement>(html`
          <div style="block-size: 200px; overflow: auto">
            <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
              <div slot="trigger" id="area" style="block-size: 160px">Row actions</div>
              <lr-menu-item value="copy">Copy</lr-menu-item>
            </lr-context-menu>
            <div style="block-size: 1200px"></div>
          </div>
        `);
        const el = scroller.querySelector('lr-context-menu') as LyraContextMenu;
        await el.updateComplete;
        const area = byId(el, 'area');
        const events = record(el);
        const scrolled = oneEvent(scroller, 'scroll');
        touch('pointerdown', area, ...center(area), { pointerType });
        scroller.scrollTop = 40;
        const scrollEvent = await scrolled;
        expect(scrollEvent.target === scroller).to.equal(true);
        expect(scrollEvent.isTrusted).to.equal(true);
        expect(scroller.scrollTop).to.equal(40);
        expect(events.count('lr-show'), 'native scroll settled before the hold opened').to.equal(0);
        // wait-reason: the long-press timer must expire to prove a scroll cancelled it
        await aTimeout(HOLD_MS);
        expect(events.count('lr-show'), 'scroll cancels the pending hold').to.equal(0);
        expect(el.open).to.equal(false);
        touch('pointerup', area, ...center(area), { pointerType });

        const shown = oneEvent(el, 'lr-after-show');
        await hold(area, { pointerType });
        await shown;
        touch('pointerup', area, ...center(area), { pointerType });
        expect(events.count('lr-show')).to.equal(1);
        expect(events.count('lr-after-show')).to.equal(1);
        expect(events.shows[0]!.source).to.equal('long-press');
        expect(el.open).to.equal(true);
      });
    }

    it('does not open after a held press moves beyond the threshold', async () => {
      const el = await basic();
      const events = record(el);
      const plain = byId(el, 'plain');
      const [x, y] = center(plain);

      touch('pointerdown', plain, x, y);
      touch('pointermove', plain, x + 20, y);
      // wait-reason: the long-press timer must expire to prove movement cancelled it
      await aTimeout(HOLD_MS);
      touch('pointerup', plain, x + 20, y);
      expect(events.count('lr-show')).to.equal(0);
      expect(el.open).to.equal(false);
    });

    it('does not open after a held press is cancelled', async () => {
      const el = await basic();
      const events = record(el);
      const plain = byId(el, 'plain');
      const [x, y] = center(plain);

      touch('pointerdown', plain, x, y);
      touch('pointercancel', plain, x, y);
      // wait-reason: the long-press timer must expire to prove pointercancel cancelled it
      await aTimeout(HOLD_MS);
      expect(events.count('lr-show')).to.equal(0);
      expect(el.open).to.equal(false);
    });

    it('does not open after a short press ends before the hold delay', async () => {
      const el = await basic();
      const events = record(el);
      const plain = byId(el, 'plain');
      const [x, y] = center(plain);

      touch('pointerdown', plain, x, y);
      // wait-reason: real press duration shorter than the long-press delay
      await aTimeout(40);
      touch('pointerup', plain, x, y);
      // wait-reason: remainder of the long-press delay must elapse after an early release
      await aTimeout(HOLD_MS - 40);
      expect(events.count('lr-show')).to.equal(0);
      expect(el.open).to.equal(false);
    });

    it('does not open after a second touch interrupts a held press', async () => {
      const el = await basic();
      const events = record(el);
      const plain = byId(el, 'plain');
      const [x, y] = center(plain);

      touch('pointerdown', plain, x, y);
      touch('pointerdown', plain, x + 30, y, { pointerId: 8, isPrimary: false });
      // wait-reason: the long-press timer must expire to prove a second pointer cancelled it
      await aTimeout(HOLD_MS);
      touch('pointerup', plain, x, y);
      touch('pointerup', plain, x + 30, y, { pointerId: 8, isPrimary: false });
      expect(events.count('lr-show')).to.equal(0);
      expect(el.open).to.equal(false);
    });

    it('does not open after a mouse button is held', async () => {
      const el = await basic();
      const events = record(el);
      const plain = byId(el, 'plain');
      const [x, y] = center(plain);

      touch('pointerdown', plain, x, y, { pointerType: 'mouse' });
      // wait-reason: the long-press timer must expire to prove a mouse pointer never long-presses
      await aTimeout(HOLD_MS);
      touch('pointerup', plain, x, y, { pointerType: 'mouse' });
      expect(events.count('lr-show')).to.equal(0);
      expect(el.open).to.equal(false);
    });

    it('does not open after a pen barrel button is held', async () => {
      const el = await basic();
      const events = record(el);
      const plain = byId(el, 'plain');
      const [x, y] = center(plain);

      touch('pointerdown', plain, x, y, { pointerType: 'pen', button: 2 });
      // wait-reason: the long-press timer must expire to prove a non-touch secondary button never long-presses
      await aTimeout(HOLD_MS);
      touch('pointerup', plain, x, y, { pointerType: 'pen' });
      expect(events.count('lr-show')).to.equal(0);
      expect(el.open).to.equal(false);
    });

    it('does not open when disabled during a held press', async () => {
      const el = await basic();
      const events = record(el);
      const plain = byId(el, 'plain');
      const [x, y] = center(plain);

      touch('pointerdown', plain, x, y);
      // wait-reason: real elapsed time before disabling mid-press
      await aTimeout(40);
      el.disabled = true;
      // wait-reason: the long-press timer must expire to prove disabling cancelled it
      await aTimeout(HOLD_MS);
      touch('pointerup', plain, x, y);

      expect(events.count('lr-show')).to.equal(0);
      expect(el.open).to.equal(false);
    });

    it('swallows the click that ends the opening press, but not a later click', async () => {
      const el = await basic();
      const button = byId(el, 'btn');
      let clicks = 0;
      button.addEventListener('click', () => {
        clicks += 1;
      });
      const shown = oneEvent(el, 'lr-after-show');
      await hold(button);
      await shown;
      release(button);
      button.click();
      expect(clicks).to.equal(0);
      const [x, y] = center(button);
      touch('pointerdown', button, x, y);
      touch('pointerup', button, x, y);
      button.click();
      expect(clicks).to.equal(1);
    });

    it('dedupes the platform touch contextmenu in both orders', async () => {
      const el = await basic();
      const events = record(el);
      const plain = byId(el, 'plain');
      const [x, y] = center(plain);
      const platform = (): boolean => {
        const event = new PointerEvent('contextmenu', {
          bubbles: true,
          composed: true,
          cancelable: true,
          pointerType: 'touch',
          clientX: x,
          clientY: y,
        });
        return plain.dispatchEvent(event);
      };

      let shown = oneEvent(el, 'lr-after-show');
      await hold(plain);
      await shown;
      expect(platform()).to.equal(false);
      release(plain);
      expect(events.count('lr-show')).to.equal(1);
      let hidden = oneEvent(el, 'lr-after-hide');
      void el.hide();
      await hidden;

      const veto = (event: Event): void => event.preventDefault();
      el.addEventListener('lr-show', veto);
      await hold(plain);
      expect(platform()).to.equal(true);
      release(plain);
      expect(events.count('lr-show')).to.equal(2);
      el.removeEventListener('lr-show', veto);

      shown = oneEvent(el, 'lr-after-show');
      touch('pointerdown', plain, x, y);
      expect(platform()).to.equal(false);
      await shown;
      // wait-reason: keep the press held across the long-press delay before release
      await aTimeout(HOLD_MS);
      release(plain);
      expect(events.count('lr-show')).to.equal(3);
      hidden = oneEvent(el, 'lr-after-hide');
      void el.hide();
      await hidden;
    });

    it('clears a selection the press created, but keeps pre-existing and editable selections', async function () {
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
          <div slot="trigger">
            <p id="text">Some selectable words in the region</p>
            <input id="field" value="editable text" aria-label="Field" />
          </div>
          <lr-menu-item value="a">Alpha</lr-menu-item>
        </lr-context-menu>
      `);
      const text = byId(el, 'text');
      const selection = document.getSelection()!;
      // Read the selection in the microtask right after the opening press decides, before the
      // menu takes focus: some engines collapse the document selection on that focus move.
      const selectionAfterShow = (): Promise<string> => new Promise((resolve) => {
        el.addEventListener('lr-show', () => {
          queueMicrotask(() => resolve(selection.toString()));
        }, { once: true });
      });
      selection.removeAllRanges();
      const [x, y] = center(text);
      let shown = oneEvent(el, 'lr-after-show');
      let observed = selectionAfterShow();
      touch('pointerdown', text, x, y);
      const range = document.createRange();
      range.selectNodeContents(text);
      selection.addRange(range);
      if (selection.rangeCount === 0) this.skip();
      // wait-reason: hold the press across the long-press delay with the selection live
      await aTimeout(HOLD_MS);
      await shown;
      release(text);
      expect(await observed).to.equal('');
      let hidden = oneEvent(el, 'lr-after-hide');
      void el.hide({ focusTrigger: false });
      await hidden;

      selection.removeAllRanges();
      const existing = document.createRange();
      existing.selectNodeContents(text);
      selection.addRange(existing);
      if (selection.rangeCount === 0) this.skip();
      shown = oneEvent(el, 'lr-after-show');
      observed = selectionAfterShow();
      await hold(text);
      await shown;
      release(text);
      expect((await observed).length > 0).to.equal(true);
      hidden = oneEvent(el, 'lr-after-hide');
      void el.hide({ focusTrigger: false });
      await hidden;

      selection.removeAllRanges();
      const field = byId(el, 'field');
      const [fx, fy] = center(field);
      shown = oneEvent(el, 'lr-after-show');
      observed = selectionAfterShow();
      touch('pointerdown', field, fx, fy);
      const fieldRange = document.createRange();
      fieldRange.selectNodeContents(text);
      selection.addRange(fieldRange);
      if (selection.rangeCount === 0) this.skip();
      // wait-reason: hold the press across the long-press delay with the selection live
      await aTimeout(HOLD_MS);
      await shown;
      release(field);
      expect((await observed).length > 0).to.equal(true);
      selection.removeAllRanges();
    });

    it('suppresses the touch callout only while enabled and honours a consumer opt-back-in', async function () {
      if (!CSS.supports('-webkit-touch-callout', 'none')) this.skip();
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu>
          <div slot="trigger" id="area">
            <a id="kept" href="#x" style="-webkit-touch-callout: default">Link</a>
          </div>
        </lr-context-menu>
      `);
      const area = byId(el, 'area');
      const callout = (target: Element): string =>
        getComputedStyle(target).getPropertyValue('-webkit-touch-callout');
      expect(callout(area)).to.equal('none');
      expect(callout(byId(el, 'kept'))).to.equal('default');
      el.disabled = true;
      await el.updateComplete;
      expect(callout(area)).to.equal('default');
    });

    it('closes and reopens on a long-press while open, unless the close is vetoed', async () => {
      const el = await basic();
      const area = byId(el, 'area');
      const rect = area.getBoundingClientRect();
      await openByRightClick(el, Math.round(rect.left + 20), Math.round(rect.top + 20));
      const events = record(el);
      const plain = byId(el, 'plain');
      const shown = oneEvent(el, 'lr-after-show');
      await hold(plain);
      await shown;
      release(plain);
      expect(events.count('lr-hide')).to.equal(1);
      expect(events.count('lr-show')).to.equal(1);
      expect(events.shows[0]!.source).to.equal('long-press');

      const veto = (event: Event): void => event.preventDefault();
      el.addEventListener('lr-hide', veto);
      await hold(byId(el, 'btn'), {}, 'lr-hide');
      release(byId(el, 'btn'));
      expect(events.count('lr-hide')).to.equal(2);
      expect(events.count('lr-show')).to.equal(1);
      expect(el.open).to.equal(true);
      el.removeEventListener('lr-hide', veto);
    });
  });});
