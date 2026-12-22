import { expectLabelInName } from '../../../../test/reviewed-labels.js';
import { aTimeout, expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys, setViewport } from '@web/test-runner-commands';
import '../../lr-context-menu.js';
import '../../lr-dropdown-item.js';
import '../../lr-menu-label.js';
import '../../lr-dropdown.js';
import '../../lr-dialog.js';
import '../../lr-button.js';
import type { LyraContextMenu } from './context-menu.class.js';
import type { LyraMenuItem } from '../../layout/menu/menu-item.class.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';
import { GAP, HOLD_MS, record, shell, popup, deepActiveId, byId, rightClick, openByRightClick, syntheticContextMenu, touch, near, frames, basic } from '../../../../test/context-menu-fixtures.js';
(customElements.get('lr-context-menu') as unknown as { longPressDelayMs: number }).longPressDelayMs = 100;

afterEach(async () => {
  await resetMouse();
});

describe('<lr-context-menu>', () => {
  describe('rendering and API', () => {
    it('is layout-transparent and hides the unused dropdown trigger wrapper', async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div style="display: flex; gap: 12px">
          <span style="inline-size: 40px">A</span>
          <lr-context-menu><span slot="trigger" id="with">B</span></lr-context-menu>
        </div>
      `);
      const reference = await fixture<HTMLElement>(html`
        <div style="display: flex; gap: 12px">
          <span style="inline-size: 40px">A</span>
          <span id="without">B</span>
        </div>
      `);
      const menu = wrapper.querySelector('lr-context-menu') as LyraContextMenu;
      await menu.updateComplete;
      const withLeft = byId(wrapper, 'with').getBoundingClientRect().left - wrapper.getBoundingClientRect().left;
      const withoutLeft = byId(reference, 'without').getBoundingClientRect().left - reference.getBoundingClientRect().left;
      expect(near(withLeft, withoutLeft, 0.5)).to.equal(true);
      const triggerPart = shell(menu).shadowRoot!.querySelector('[part="trigger"]') as HTMLElement;
      expect(getComputedStyle(triggerPart).display).to.equal('none');
    });

    it('has the documented defaults', async () => {
      const el = await fixture<LyraContextMenu>(html`<lr-context-menu></lr-context-menu>`);
      expect(el.disabled).to.equal(false);
      expect(el.size).to.equal('m');
      expect(el.label).to.equal(undefined);
      expect(el.open).to.equal(false);
      expect(el.matches(':state(open)')).to.equal(false);
    });
  });

  describe('pointer', () => {
    it('opens once beside the pointer on a native right-click and prevents the platform menu', async () => {
      const el = await basic();
      const events = record(el);
      let nativePrevented: boolean | undefined;
      const onNative = (event: Event): void => {
        nativePrevented = event.defaultPrevented;
      };
      window.addEventListener('contextmenu', onNative);
      try {
        const [x, y] = center(byId(el, 'plain'));
        await openByRightClick(el, x, y);
        expect(events.count('lr-show')).to.equal(1);
        expect(events.count('lr-after-show')).to.equal(1);
        const detail = events.shows[0]!;
        expect(detail.source).to.equal('pointer');
        expect(near(detail.clientX, x)).to.equal(true);
        expect(near(detail.clientY, y)).to.equal(true);
        expect(detail.target?.id).to.equal('plain');
        expect(detail.originalEvent?.type).to.equal('contextmenu');
        expect(nativePrevented).to.equal(true);
        const rect = popup(el).getBoundingClientRect();
        expect(near(rect.left, x + GAP)).to.equal(true);
        expect(near(rect.top, y)).to.equal(true);
        expect(el.open).to.equal(true);
        expect(el.matches(':state(open)')).to.equal(true);
      } finally {
        window.removeEventListener('contextmenu', onNative);
      }
    });

    it('mirrors to the inline-start side of the pointer under RTL', async () => {
      const el = await basic({ dir: 'rtl' });
      const [x, y] = center(byId(el, 'plain'));
      await openByRightClick(el, x, y);
      expect(near(popup(el).getBoundingClientRect().right, x - GAP)).to.equal(true);
    });

    it('flips at the viewport edges', async () => {
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
          <div slot="trigger" id="area" style="position: fixed; inset: 0"></div>
          <lr-menu-item value="a">Alpha row with some width</lr-menu-item>
          <lr-menu-item value="b">Beta</lr-menu-item>
        </lr-context-menu>
      `);
      const x = window.innerWidth - 10;
      const y = window.innerHeight - 10;
      await openByRightClick(el, x, 40);
      expect(popup(el).getBoundingClientRect().right <= x - GAP + 1).to.equal(true);
      const hidden = oneEvent(el, 'lr-after-hide');
      void el.hide();
      await hidden;
      await openByRightClick(el, 40, y);
      expect(popup(el).getBoundingClientRect().bottom <= y + 1).to.equal(true);
    });

    it('leaves the platform menu alone when lr-show is vetoed', async () => {
      const el = await basic();
      const events = record(el);
      el.addEventListener('lr-show', (event) => event.preventDefault());
      let nativePrevented: boolean | undefined;
      const onNative = (event: Event): void => {
        nativePrevented = event.defaultPrevented;
      };
      window.addEventListener('contextmenu', onNative);
      try {
        const [x, y] = center(byId(el, 'plain'));
        await rightClick(x, y);
        await frames();
        expect(events.count('lr-show')).to.equal(1);
        expect(events.count('lr-after-show')).to.equal(0);
        expect(nativePrevented).to.equal(false);
        expect(el.open).to.equal(false);
      } finally {
        window.removeEventListener('contextmenu', onNative);
      }
    });

    it('ignores gestures while disabled and closes when disabled while open', async () => {
      const el = await basic();
      const events = record(el);
      el.disabled = true;
      await el.updateComplete;
      const area = byId(el, 'area');
      expect(syntheticContextMenu(area, ...center(area))).to.equal(true);
      expect(events.count('lr-show')).to.equal(0);
      el.disabled = false;
      await el.updateComplete;
      await openByRightClick(el, ...center(byId(el, 'plain')));
      const hidden = oneEvent(el, 'lr-after-hide');
      el.disabled = true;
      await hidden;
      expect(events.count('lr-hide')).to.equal(1);
      expect(el.open).to.equal(false);
    });

    it('ignores a contextmenu a descendant already prevented', async () => {
      const el = await basic();
      const events = record(el);
      const plain = byId(el, 'plain');
      plain.addEventListener('contextmenu', (event) => event.preventDefault());
      syntheticContextMenu(plain, ...center(plain));
      await frames();
      expect(events.count('lr-show')).to.equal(0);
    });

    it('claims surface right-clicks and keeps the native menu only for editable surface targets', async () => {
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
          <div slot="trigger" id="area" style="inline-size: 300px; block-size: 120px"></div>
          <lr-menu label="Actions">
            <input slot="header" id="filter" aria-label="Filter" />
            <lr-menu-label id="label">Group</lr-menu-label>
            <lr-menu-item value="a" id="row">Alpha</lr-menu-item>
            <hr id="sep" />
            <lr-menu-item value="b">Beta</lr-menu-item>
          </lr-menu>
        </lr-context-menu>
      `);
      const events = record(el);
      await openByRightClick(el, 20, 20);
      for (const id of ['row', 'label', 'sep']) {
        const target = byId(el, id);
        expect(syntheticContextMenu(target, ...center(target)), id).to.equal(false);
      }
      const filter = byId(el, 'filter');
      expect(syntheticContextMenu(filter, ...center(filter))).to.equal(true);
      let paddingPrevented: boolean | undefined;
      const onNative = (event: Event): void => {
        paddingPrevented = event.defaultPrevented;
      };
      window.addEventListener('contextmenu', onNative);
      try {
        const rect = popup(el).getBoundingClientRect();
        await rightClick(Math.round(rect.right - 2), Math.round(rect.bottom - 2));
        await frames();
      } finally {
        window.removeEventListener('contextmenu', onNative);
      }
      expect(paddingPrevented).to.equal(true);
      expect(events.count('lr-show')).to.equal(1);
      expect(el.open).to.equal(true);
    });

    it('closes and reopens at the new point on a second right-click in the region', async () => {
      const el = await basic();
      const area = byId(el, 'area');
      const rect = area.getBoundingClientRect();
      await openByRightClick(el, Math.round(rect.left + 20), Math.round(rect.top + 20));
      const events = record(el);
      const x = Math.round(rect.left + 200);
      const y = Math.round(rect.top + 120);
      await openByRightClick(el, x, y);
      expect(events.count('lr-hide')).to.equal(1);
      expect(events.count('lr-show')).to.equal(1);
      expect(events.count('lr-after-show')).to.equal(1);
      const afterHide = events.log.indexOf('lr-after-hide');
      expect(events.count('lr-after-hide') <= 1).to.equal(true);
      if (afterHide !== -1) expect(afterHide < events.log.indexOf('lr-show')).to.equal(true);
      expect(near(events.shows[0]!.clientX, x)).to.equal(true);
      expect(near(popup(el).getBoundingClientRect().left, x + GAP)).to.equal(true);
      expect(el.open).to.equal(true);
    });

    it('closes on an outside primary click and lets the pointer keep its focus', async () => {
      const el = await basic();
      const events = record(el);
      await openByRightClick(el, ...center(byId(el, 'plain')));
      const hidden = oneEvent(el, 'lr-after-hide');
      await sendMouse({ type: 'click', position: center(document.getElementById('after')!) });
      await hidden;
      await frames();
      expect(el.open).to.equal(false);
      expect(events.count('lr-hide')).to.equal(1);
      expect(deepActiveId()).to.equal('after');
    });

    it('opens with a gap so the pointer never starts over the surface', async () => {
      const el = await fixture<LyraContextMenu>(html`
        <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
          <div slot="trigger" id="area" style="inline-size: 300px; block-size: 160px"></div>
          <lr-menu-item value="more" id="parent">
            More
            <lr-menu-item slot="submenu" value="child">Child</lr-menu-item>
          </lr-menu-item>
          <lr-menu-item value="b">Beta</lr-menu-item>
        </lr-context-menu>
      `);
      const [x, y] = center(byId(el, 'area'));
      await openByRightClick(el, x, y);
      const hit = document.elementFromPoint(x, y);
      expect(hit?.id).to.equal('area');
      // wait-reason: asserting no row gains hover while the menu stays idle
      await aTimeout(250);
      const rows = [...el.querySelectorAll('lr-menu-item')];
      expect(rows.some((row) => row.matches(':hover'))).to.equal(false);
      expect((byId(el, 'parent') as LyraMenuItem).submenuOpen ?? false).to.equal(false);
    });
  });

  describe('anchor movement', () => {
    async function scrolling(): Promise<{ scroller: HTMLElement; el: LyraContextMenu }> {
      const scroller = await fixture<HTMLElement>(html`
        <div id="scroller" style="block-size: 200px; overflow: auto">
          <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
            <div slot="trigger" id="card" style="block-size: 80px"><button id="btn">Row</button></div>
            <lr-menu-item value="a" id="a">Alpha</lr-menu-item>
          </lr-context-menu>
          <div style="block-size: 1200px"></div>
        </div>
      `);
      return { scroller, el: scroller.querySelector('lr-context-menu') as LyraContextMenu };
    }

    it('closes when the anchor scrolls away, once even when the close is vetoed', async () => {
      const { scroller, el } = await scrolling();
      const events = record(el);
      await openByRightClick(el, ...center(byId(el, 'card')));
      const hidden = oneEvent(el, 'lr-after-hide');
      scroller.scrollTop += 40;
      await hidden;
      expect(events.count('lr-hide')).to.equal(1);
      expect(el.open).to.equal(false);

      scroller.scrollTop = 0;
      await frames();
      await openByRightClick(el, ...center(byId(el, 'card')));
      el.addEventListener('lr-hide', (event) => event.preventDefault());
      scroller.scrollTop += 40;
      await frames();
      scroller.scrollTop += 40;
      await frames();
      scroller.scrollTop += 40;
      await frames();
      expect(events.count('lr-hide')).to.equal(2);
      expect(el.open).to.equal(true);
    });

    it('closes when the anchor element is removed', async () => {
      const el = await basic();
      await openByRightClick(el, ...center(byId(el, 'btn')));
      const hidden = oneEvent(el, 'lr-after-hide');
      byId(el, 'btn').remove();
      await hidden;
      expect(el.open).to.equal(false);
    });

    it('stays open through hover lift, press spring-back, resize, layout shift and unrelated scrolls', async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <style>
            .lift:hover { transform: translateY(-4px); }
            .pressed { transform: scale(0.95); }
          </style>
          <div id="before"></div>
          <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
            <div slot="trigger" id="card" class="lift" style="inline-size: 240px; block-size: 100px"></div>
            <lr-menu-item value="a" id="a">Alpha</lr-menu-item>
          </lr-context-menu>
          <div id="other" style="block-size: 100px; overflow: auto">
            <div style="block-size: 1000px"></div>
          </div>
        </div>
      `);
      const el = wrapper.querySelector('lr-context-menu') as LyraContextMenu;
      const events = record(el);
      const card = byId(wrapper, 'card');
      card.classList.add('pressed');
      await openByRightClick(el, ...center(card));
      card.classList.remove('pressed');
      await hoverUntilMatched(byId(el, 'a'), 'pointer reached the first row');
      await frames();
      card.style.padding = '8px';
      await frames();
      const spacer = document.createElement('div');
      spacer.style.blockSize = '30px';
      byId(wrapper, 'before').append(spacer);
      await frames();
      byId(wrapper, 'other').scrollTop = 200;
      await frames();
      // wait-reason: asserting that no hide fires after an unrelated scroll
      await aTimeout(50);
      expect(events.count('lr-hide')).to.equal(0);
      expect(el.open).to.equal(true);
    });

    it('does not fight the scroll and returns focus without scrolling when focus was in the menu', async () => {
      const { scroller, el } = await scrolling();
      const events = record(el);
      const pageScroll = document.scrollingElement?.scrollTop ?? 0;
      byId(el, 'btn').focus();
      let shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'a', 'row focused');
      let hidden = oneEvent(el, 'lr-after-hide');
      scroller.scrollTop = 400;
      await hidden;
      await frames();
      expect(events.count('lr-hide')).to.equal(1);
      expect(near(scroller.scrollTop, 400, 1)).to.equal(true);
      expect(document.scrollingElement?.scrollTop ?? 0).to.equal(pageScroll);
      expect(deepActiveId()).to.equal('btn');

      scroller.scrollTop = 0;
      await frames();
      const elsewhere = document.createElement('div');
      elsewhere.tabIndex = -1;
      elsewhere.id = 'elsewhere';
      document.body.append(elsewhere);
      try {
        // With the only row disabled, focus stays on the region button, so moving it elsewhere
        // does not leave the menu surface and the menu stays open until the scroll closes it.
        (byId(el, 'a') as LyraMenuItem).disabled = true;
        byId(el, 'btn').focus();
        shown = oneEvent(el, 'lr-after-show');
        await sendKeys({ press: 'Shift+F10' });
        await shown;
        elsewhere.focus();
        await frames();
        expect(el.open, 'open before the scroll').to.equal(true);
        hidden = oneEvent(el, 'lr-after-hide');
        scroller.scrollTop = 400;
        await hidden;
        await frames();
        expect(events.count('lr-hide')).to.equal(2);
        expect(deepActiveId()).to.equal('elsewhere');
      } finally {
        elsewhere.remove();
      }
    });
  });

  describe('programmatic', () => {
    it('opens at a point with a programmatic detail', async () => {
      const el = await basic();
      const events = record(el);
      const shown = oneEvent(el, 'lr-after-show');
      el.showAt({ x: 60, y: 70 });
      await shown;
      const detail = events.shows[0]!;
      expect(detail.source).to.equal('programmatic');
      expect(detail.target === null).to.equal(true);
      expect(detail.path.length).to.equal(0);
      expect(detail.originalEvent === null).to.equal(true);
      expect(el.open).to.equal(true);
      await el.hide();
      const plain = byId(el, 'plain');
      el.showAt({ x: 60, y: 70, contextElement: plain });
      expect(events.shows[1]!.path.map((node) => node.id)).to.deep.equal(['plain', 'area']);
    });

    it('ignores non-finite points and a disabled instance', async () => {
      const el = await basic();
      const events = record(el);
      el.showAt({ x: Number.NaN, y: 10 });
      el.disabled = true;
      await el.updateComplete;
      el.showAt({ x: 10, y: 10 });
      expect(events.count('lr-show')).to.equal(0);
      expect(el.open).to.equal(false);
    });

    it('re-anchors silently while open and keeps the original return target', async () => {
      const el = await basic();
      const events = record(el);
      byId(el, 'btn').focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      el.showAt({ x: 200, y: 300 });
      await waitUntil(() => near(popup(el).getBoundingClientRect().top, 300), 'popup moved');
      expect(events.count('lr-show')).to.equal(1);
      expect(events.count('lr-after-show')).to.equal(1);
      await waitUntil(() => deepActiveId() === 'copy', 'row focused after re-anchor');
      const hidden = oneEvent(el, 'lr-after-hide');
      await sendKeys({ press: 'Escape' });
      await hidden;
      await waitUntil(() => deepActiveId() === 'btn', 'retained return target focused');
    });

    it('hide() resolves after lr-after-hide and can leave focus alone', async () => {
      const el = await basic();
      const log: string[] = [];
      el.addEventListener('lr-after-hide', () => log.push('after-hide'));
      byId(el, 'btn').focus();
      let shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await el.hide();
      log.push('resolved');
      expect(log).to.deep.equal(['after-hide', 'resolved']);
      shown = oneEvent(el, 'lr-after-show');
      el.showAt({ x: 40, y: 40 });
      await shown;
      document.getElementById('after')!.focus();
      await el.hide({ focusTrigger: false });
      expect(deepActiveId()).to.equal('after');
    });
  });

  describe('lifecycle hygiene', () => {
    it('delivers each lifecycle event exactly once and never leaks the internal dropdown', async () => {
      const el = await basic();
      const hostEvents = record(el);
      const documentLog: string[] = [];
      let leaked = false;
      const names = ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'];
      const onDocument = (event: Event): void => {
        if (event.composedPath()[0] === shell(el)) leaked = true;
        if (event.target === el) documentLog.push(event.type);
      };
      for (const name of names) document.addEventListener(name, onDocument);
      try {
        await openByRightClick(el, ...center(byId(el, 'plain')));
        const hidden = oneEvent(el, 'lr-after-hide');
        void el.hide();
        await hidden;
      } finally {
        for (const name of names) document.removeEventListener(name, onDocument);
      }
      expect(hostEvents.log).to.deep.equal(names);
      expect(documentLog).to.deep.equal(names);
      expect(leaked).to.equal(false);
    });

    it('resets open state across a reconnect and drops a pending press', async () => {
      const el = await basic();
      const parent = el.parentElement!;
      const events = record(el);
      await openByRightClick(el, ...center(byId(el, 'plain')));
      const before = events.log.length;
      el.remove();
      expect(el.matches(':state(open)')).to.equal(false);
      expect(el.open).to.equal(false);
      parent.append(el);
      await el.updateComplete;
      await frames();
      expect(el.matches(':state(open)')).to.equal(false);
      expect(el.open).to.equal(false);
      expect(events.log.slice(before)).to.deep.equal([]);

      const plain = byId(el, 'plain');
      const [x, y] = center(plain);
      touch('pointerdown', plain, x, y);
      el.remove();
      parent.append(el);
      // wait-reason: the long-press timer must survive a reconnect for the full delay
      await aTimeout(HOLD_MS);
      touch('pointerup', plain, x, y);
      expect(events.count('lr-show')).to.equal(1);

      await openByRightClick(el, ...center(byId(el, 'plain')));
      expect(el.open).to.equal(true);
    });

    it('focuses the new first row when rows are replaced in lr-show, and a consumer menu owns the name', async () => {
      const el = await basic();
      el.addEventListener('lr-show', () => {
        for (const row of [...el.querySelectorAll('lr-menu-item')]) row.remove();
        const row = document.createElement('lr-menu-item') as LyraMenuItem;
        row.id = 'fresh';
        row.value = 'fresh';
        row.textContent = 'Fresh';
        el.append(row);
      }, { once: true });
      byId(el, 'btn').focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'fresh', 'replacement row focused');
    });
  });

  describe('accessibility and localization', () => {
    async function populated(attrs: { label?: string; ariaLabel?: string; dir?: string } = {}): Promise<LyraContextMenu> {
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${attrs.dir ?? 'ltr'}>
          <lr-context-menu
            style="--show-duration: 0ms; --hide-duration: 0ms"
            label=${attrs.label ?? ''}
            aria-label=${attrs.ariaLabel ?? ''}
          >
            <div slot="trigger"><button id="btn">Row</button></div>
            <lr-menu-label>Edit</lr-menu-label>
            <lr-menu-item value="copy" id="copy"><span id="copy-label">Copy</span><span slot="details">Ctrl+C</span></lr-menu-item>
            <lr-menu-item value="wrap" type="checkbox" checked>Wrap lines</lr-menu-item>
            <hr />
            <lr-menu-item value="list" type="radio" group="view" checked>List</lr-menu-item>
            <lr-menu-item value="grid" type="radio" group="view">Grid</lr-menu-item>
            <lr-menu-item value="more" id="more">
              <span id="more-label">More</span>
              <lr-menu-item slot="submenu" value="child" id="child">Child</lr-menu-item>
            </lr-menu-item>
          </lr-context-menu>
        </div>
      `);
      const el = wrapper.querySelector('lr-context-menu') as LyraContextMenu;
      if (!attrs.ariaLabel) el.removeAttribute('aria-label');
      if (!attrs.label) el.removeAttribute('label');
      await el.updateComplete;
      return el;
    }

    async function openFromKeyboard(el: LyraContextMenu): Promise<void> {
      byId(el, 'btn').focus();
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'copy', 'first row focused');
      expect(getComputedStyle(popup(el)).visibility).to.equal('visible');
    }

    it('passes axe while open, with a submenu open, in RTL and with a host aria-label', async () => {
      let el = await populated({ label: 'Row actions' });
      const assertLabels = async (): Promise<void> => {
        await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
        await expectLabelInName(el, [
          { target: byId(el, 'copy'), label: [el.querySelector('#copy-label')!], reason: 'Ctrl+C describes the keyboard shortcut, separate from the visible Copy action label.' },
          { target: byId(el, 'more'), label: [el.querySelector('#more-label')!], reason: 'The open submenu contains independent actions, separate from the More label.' },
        ]);
      };
      await openFromKeyboard(el);
      await assertLabels();
      byId(el, 'more').focus();
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => deepActiveId() === 'child', 'submenu opened');
      await assertLabels();
      await el.hide({ focusTrigger: false });

      el = await populated({ label: 'Row actions', dir: 'rtl' });
      await openFromKeyboard(el);
      await assertLabels();
      await el.hide({ focusTrigger: false });

      el = await populated({ ariaLabel: 'Row actions' });
      await openFromKeyboard(el);
      await assertLabels();
      await el.hide({ focusTrigger: false });
    });

    it('resolves the menu name with the documented precedence', async () => {
      const menuName = (el: LyraContextMenu): string | null => {
        const list = shell(el).shadowRoot!
          .querySelector('[part~="menu"]')
          ?.shadowRoot?.querySelector('[role="menu"]');
        return list?.getAttribute('aria-label') ?? null;
      };
      const settle = async (el: LyraContextMenu): Promise<void> => {
        await el.updateComplete;
        await shell(el).updateComplete;
        await frames();
      };

      let el = await populated();
      await settle(el);
      expect(menuName(el)).to.equal('Menu');

      el.strings = { menuLabel: 'Aktionen' };
      await settle(el);
      expect(menuName(el)).to.equal('Aktionen');

      el.label = '';
      await settle(el);
      expect(menuName(el)).to.equal('Aktionen');

      el.label = 'Row actions';
      await settle(el);
      expect(menuName(el)).to.equal('Row actions');

      el.setAttribute('aria-label', 'Zeilen');
      await settle(el);
      expect(menuName(el)).to.equal('Zeilen');

      el.setAttribute('aria-label', '');
      await settle(el);
      expect(menuName(el)).to.equal('Row actions');

      el = await fixture<LyraContextMenu>(html`
        <lr-context-menu label="Row actions" aria-label="Zeilen">
          <div slot="trigger"><button>Row</button></div>
          <lr-menu label="X"><lr-menu-item value="a">Alpha</lr-menu-item></lr-menu>
        </lr-context-menu>
      `);
      await settle(el);
      const consumer = el.querySelector('lr-menu')!;
      await (consumer as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
      expect(consumer.shadowRoot!.querySelector('[role="menu"]')?.getAttribute('aria-label')).to.equal('X');
    });
  });

  describe('motion and responsive layout', () => {
    it('flattens the registry motion under reduced motion and keeps both after-events', async () => {
      const originalAnimate = Element.prototype.animate;
      const durations: unknown[] = [];
      Element.prototype.animate = function animate(
        this: Element,
        keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
        options?: number | KeyframeAnimationOptions,
      ): Animation {
        if (this.matches('[part~="popup"]')) {
          durations.push(typeof options === 'number' ? options : options?.duration);
        }
        return originalAnimate.call(this, keyframes, options);
      };
      try {
        for (const preference of ['reduce', 'no-preference'] as const) {
          await setReducedMotion(preference);
          durations.length = 0;
          const el = await fixture<LyraContextMenu>(html`
            <lr-context-menu style="--show-duration: 200ms; --hide-duration: 200ms">
              <div slot="trigger"><button>Row</button></div>
              <lr-menu-item value="a">Alpha</lr-menu-item>
            </lr-context-menu>
          `);
          const shown = oneEvent(el, 'lr-after-show');
          el.showAt({ x: 40, y: 40 });
          await shown;
          const hidden = oneEvent(el, 'lr-after-hide');
          void el.hide();
          await hidden;
          const expected = preference === 'reduce' ? 0 : 200;
          expect(durations, preference).to.deep.equal([expected, expected]);
        }
      } finally {
        Element.prototype.animate = originalAnimate;
        await setReducedMotion('no-preference');
      }
    });

    it('keeps the menu inside a 320px viewport for pointer and keyboard opens', async () => {
      const original = { width: window.innerWidth, height: window.innerHeight };
      await setViewport({ width: 320, height: 640 });
      try {
        // Firefox applies the viewport change asynchronously; place nothing until it has settled.
        await waitUntil(
          () => window.innerWidth === 320 && document.documentElement.clientWidth <= 320,
          'viewport did not settle at 320px',
        );
        await frames();
        const el = await fixture<LyraContextMenu>(html`
          <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms">
            <div slot="trigger" style="inline-size: 100%; block-size: 200px">
              <button id="btn" style="inline-size: 100%">Row</button>
            </div>
            <lr-menu-item value="a" id="long">
              A very long row label that has to wrap inside the narrow menu surface without overflowing it
            </lr-menu-item>
          </lr-context-menu>
        `);
        await openByRightClick(el, 310, 150);
        // Firefox can report one placement computed before the size cap applied; assert the
        // settled placement, which the positioner reaches within a few frames.
        await waitUntil(() => {
          const settled = popup(el).getBoundingClientRect();
          return settled.left >= 0 && settled.right <= 320;
        }, 'pointer open did not settle inside the viewport', { timeout: 1000 });
        let rect = popup(el).getBoundingClientRect();
        expect(rect.left, 'pointer popup left').to.be.at.least(0);
        expect(rect.right, 'pointer popup right').to.be.at.most(320);
        expect(byId(el, 'long').getBoundingClientRect().right, 'long row right').to.be.at.most(320);
        await el.hide({ focusTrigger: false });

        byId(el, 'btn').focus();
        const shown = oneEvent(el, 'lr-after-show');
        await sendKeys({ press: 'Shift+F10' });
        await shown;
        await waitUntil(() => {
          const settled = popup(el).getBoundingClientRect();
          return settled.left >= 0 && settled.right <= 320;
        }, 'keyboard open did not settle inside the viewport', { timeout: 1000 });
        rect = popup(el).getBoundingClientRect();
        expect(rect.left, 'keyboard popup left').to.be.at.least(0);
        expect(rect.right, 'keyboard popup right').to.be.at.most(320);
      } finally {
        await setViewport(original);
      }
    });
  });});

describe('<lr-context-menu> forced colors', () => {
  it('keeps the popup edge, the keyboard-focused row and the separator visible', async function () {
    try {
      await setForcedColors('active');
      // WebKit applies an emulated media preference on the next rendering update.
      await nextFrame();
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await basic();
      await focusByKeyboard(byId(el, 'btn'));
      const shown = oneEvent(el, 'lr-after-show');
      await sendKeys({ press: 'Shift+F10' });
      await shown;
      await waitUntil(() => deepActiveId() === 'copy', 'first row focused');
      const edge = getComputedStyle(popup(el));
      expect(edge.borderTopStyle).to.equal('solid');
      expect(parseFloat(edge.borderTopWidth)).to.be.greaterThan(0);
      // A real arrow key, so every engine treats the row focus as keyboard focus.
      await sendKeys({ press: 'ArrowDown' });
      await waitUntil(() => deepActiveId() === 'paste', 'second row focused');
      const focusedRow = byId(el, 'paste').shadowRoot!.querySelector('[part~="base"]')!;
      expect(getComputedStyle(focusedRow).outlineStyle).to.equal('solid');
      expect(parseFloat(getComputedStyle(focusedRow).outlineWidth)).to.be.greaterThan(0);
      const restingRow = byId(el, 'copy').shadowRoot!.querySelector('[part~="base"]')!;
      expect(getComputedStyle(restingRow).outlineStyle).to.equal('none');
      const separator = getComputedStyle(byId(el, 'sep'));
      expect(separator.borderTopStyle).to.not.equal('none');
      expect(parseFloat(separator.borderTopWidth)).to.be.greaterThan(0);
      await el.hide({ focusTrigger: false });
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('<lr-context-menu> tokens, converters, and forwarding', () => {
  it('normalizes size, forwards strings and aria-label to lr-dropdown, and honours --lr-context-menu-color and -font-family', async () => {
    const el = await fixture<LyraContextMenu>(html`
      <lr-context-menu
        size="s"
        label="Row actions"
        style="--lr-context-menu-color: rgb(15, 25, 35); --lr-context-menu-font-family: monospace; --show-duration: 0ms; --hide-duration: 0ms"
      >
        <div slot="trigger" tabindex="0">Target</div>
        <lr-menu-item value="a">Alpha</lr-menu-item>
      </lr-context-menu>
    `);
    el.strings = { menuLabel: 'Custom Menu' };
    await el.updateComplete;
    const dropdown = el.shadowRoot!.querySelector<HTMLElement & { strings?: Record<string, unknown> }>('lr-dropdown')!;
    expect(dropdown.getAttribute('aria-label')).to.equal('Row actions');
    expect(dropdown.strings?.['menuLabel']).to.equal('Custom Menu');

    el.showAt({ x: 40, y: 40 });
    await el.updateComplete;
    const surface = popup(el);
    expect(getComputedStyle(surface).color).to.equal('rgb(15, 25, 35)');
    expect(getComputedStyle(surface).fontFamily).to.equal('monospace');
    await el.hide({ focusTrigger: false });

    el.removeAttribute('size');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    el.setAttribute('size', 'bogus');
    await el.updateComplete;
    expect(el.size).to.equal('m');
  });
});
