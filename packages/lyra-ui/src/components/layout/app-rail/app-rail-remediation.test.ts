import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-app-rail.js';
import '../../lr-app-rail-group.js';
import type { LyraAppRail } from '../../lr-app-rail.js';

for (const continuation of ['mobile', 'full', 'disconnected'] as const) {
  it(`restores a rail opened while detached and honors a ${continuation} continuation before the queued reveal`, async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-app-rail force-mode="full" style="--lr-transition-base:0ms">
      <button id="destination">Destination</button>
    </lr-app-rail></div>`);
    const rail = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
    const overflow = document.documentElement.style.overflow;
    rail.remove(); rail.forceMode = 'auto'; rail.mobileBreakpoint = '99999px'; rail.open = true;
    wrapper.append(rail);
    if (continuation === 'full') {
      // A pinned rail still tracks the mobile breakpoint, so leave it synchronously.
      rail.forceMode = 'full';
      (rail as unknown as { onMobileChange(e: { matches: boolean }): void }).onMobileChange({ matches: false });
    }
    else if (continuation === 'disconnected') rail.remove();
    await rail.updateComplete; await Promise.resolve();
    if (continuation === 'mobile') {
      expect(rail.mode).to.equal('mobile'); expect(rail.open).to.equal(true);
      expect(document.documentElement.style.overflow).to.equal('hidden');
      const panel = rail.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
      expect(getComputedStyle(panel).visibility).to.equal('visible');
      await focusByKeyboard(rail.querySelector<HTMLButtonElement>('#destination')!, rail);
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !rail.open, 'reconnected overlay closes on Escape');
      expect(document.documentElement.style.overflow).to.equal(overflow);
    } else {
      expect(document.documentElement.style.overflow).to.equal(overflow);
      if (continuation === 'full') {
        expect(rail.mode).to.equal('full');
        expect(rail.shadowRoot!.querySelectorAll('[part="panel"]').length).to.equal(0);
      } else {
        expect(rail.isConnected).to.equal(false);
        rail.open = false; wrapper.append(rail); await rail.updateComplete;
        expect(rail.open).to.equal(false); expect(document.documentElement.style.overflow).to.equal(overflow);
      }
    }
  });
}

describe('resize request continuation', () => {
  for (const revoke of ['resizable', 'mode', 'disconnect'] as const) {
    for (const interaction of ['keyboard', 'pointer'] as const) {
      it(`preserves listener state when ${interaction} resize revokes ${revoke}`, async () => {
        const el = await fixture<LyraAppRail>(html`
          <lr-app-rail data-lr-theme-scope force-mode="full" resizable rail-width="240"
            style="block-size: 16rem; --lr-transition-fast: 0ms;"></lr-app-rail>
        `);
        const resizer = el.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
        let requests = 0;
        let commits = 0;
        el.addEventListener('lr-rail-resize', () => commits++);
        el.addEventListener('lr-rail-resize-request', () => {
          requests++;
          if (revoke === 'resizable') el.resizable = false;
          else if (revoke === 'mode') el.forceMode = 'icon-only';
          else el.remove();
          el.railWidth = 300;
        });
        try {
          if (interaction === 'keyboard') {
            resizer.focus();
            await sendKeys({ press: 'ArrowRight' });
          } else {
            await hoverUntilMatched(resizer, 'The rail resizer receives the pointer');
            const rect = resizer.getBoundingClientRect();
            await sendMouse({ type: 'down' });
            await waitUntil(() => el.dragging, 'The resize gesture starts');
            await sendMouse({ type: 'move', position: [Math.round(rect.x + rect.width / 2 + 24), Math.round(rect.y + rect.height / 2)] });
            await waitUntil(() => requests === 1, 'The move dispatches one resize request');
            await sendMouse({ type: 'up' });
          }
          await el.updateComplete;
          await settlePointer();
          expect(requests).to.equal(1);
          expect(el.railWidth).to.equal(300);
          expect(commits).to.equal(0);
          expect(el.dragging).to.equal(false);
        } finally {
          await resetMouse();
        }
      });
    }
  }

  it('keeps the width when a request listener withdraws resizing without writing a replacement', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail force-mode="full" resizable rail-width="240"></lr-app-rail>`);
    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
    const commits: number[] = [];
    el.addEventListener('lr-rail-resize-request', () => { el.resizable = false; });
    el.addEventListener('lr-rail-resize', event => commits.push(event.detail.widthPx));
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(el.resizable).to.equal(false);
    expect(el.railWidth).to.equal(240);
    expect(commits).to.deep.equal([]);
  });

  for (const veto of [false, true]) {
    it(`keeps a width-only listener assignment ${veto ? 'when explicitly vetoed' : 'without an explicit veto'}`, async () => {
      const el = await fixture<LyraAppRail>(html`
        <lr-app-rail force-mode="full" resizable rail-width="240"></lr-app-rail>
      `);
      const commits: number[] = [];
      el.addEventListener('lr-rail-resize', (event) => commits.push((event as CustomEvent<{ widthPx: number }>).detail.widthPx));
      el.addEventListener('lr-rail-resize-request', (event) => {
        el.railWidth = 300;
        if (veto) event.preventDefault();
      });
      el.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!.focus();
      await sendKeys({ press: 'ArrowRight' });
      await el.updateComplete;
      expect(el.railWidth).to.equal(300);
      expect(commits).to.deep.equal([]);
    });
  }
});

describe('rail overlay clicks, resizer keys and label', () => {
  it('measures its width only while a resizer renders', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail force-mode="full"></lr-app-rail>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const measure = base.getBoundingClientRect.bind(base);
    let reads = 0;
    base.getBoundingClientRect = () => {
      reads += 1;
      return measure();
    };
    el.requestUpdate();
    await el.updateComplete;
    expect(reads).to.equal(0);
  });

  it('keeps the mobile overlay open for disclosures, header actions and item end content, and closes it for a link', async () => {
    const el = await fixture<LyraAppRail>(html`
      <lr-app-rail mobile-breakpoint="9999px">
        <lr-app-rail-group heading="Projects" collapsible>
          <button slot="header-actions" id="add">Add</button>
          <lr-app-rail-item href="#rail-target" id="item">A<span slot="meta" id="count">3</span><button slot="end" id="more">More</button></lr-app-rail-item>
        </lr-app-rail-group>
      </lr-app-rail>
    `);
    await waitUntil(() => el.mode === 'mobile');
    el.open = true;
    await el.updateComplete;
    const group = el.querySelector('lr-app-rail-group')!;
    const item = el.querySelector('lr-app-rail-item')!;
    await item.updateComplete;
    const clicks: Array<() => void> = [
      () => group.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.click(),
      () => el.querySelector<HTMLElement>('#add')!.click(),
      () => el.querySelector<HTMLElement>('#more')!.click(),
      () => el.querySelector<HTMLElement>('#count')!.click(),
    ];
    for (const click of clicks) {
      click();
      await el.updateComplete;
      expect(el.open).to.equal(true);
    }
    item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.click();
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });

  it('leaves modified keys to the browser and jumps to the limits with Home and End', async () => {
    const el = await fixture<LyraAppRail>(html`
      <lr-app-rail force-mode="full" resizable rail-width="240" min-rail-width="200" max-rail-width="400"></lr-app-rail>
    `);
    const resizer = el.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
    const press = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
      resizer.dispatchEvent(event);
      return event;
    };
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true }]) {
      expect(press('ArrowLeft', init).defaultPrevented, Object.keys(init)[0]).to.equal(false);
    }
    expect(el.railWidth).to.equal(240);
    press('Home');
    expect(el.railWidth).to.equal(200);
    press('End');
    expect(el.railWidth).to.equal(400);
  });

  it('treats an empty label as unset and exposes accessibleLabel for the host aria-label', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail label=""></lr-app-rail>`);
    expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label')).to.equal('Navigation');
    expect(el.accessibleLabel).to.equal(null);
    el.setAttribute('aria-label', 'Main');
    await el.updateComplete;
    expect(el.accessibleLabel).to.equal('Main');
    expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label')).to.equal('Main');
  });

  it('eases the mobile toggle fill on hover and press like the collapse control', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail></lr-app-rail>`);
    const style = getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!);
    expect(style.transitionProperty).to.contain('background-color');
    expect(Number.parseFloat(style.transitionDuration)).to.be.greaterThan(0);
  });
});

describe('non-resizable rail measuring', () => {
  it('does not measure the base on a plain re-render', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail label="Main"></lr-app-rail>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const original = base.getBoundingClientRect;
    let reads = 0;
    base.getBoundingClientRect = () => {
      reads += 1;
      return original.call(base);
    };
    try {
      el.label = 'Other';
      await el.updateComplete;
    } finally {
      base.getBoundingClientRect = original;
    }
    expect(reads).to.equal(0);
  });
});

describe('pre-render writes, overlay ownership and peek focus', () => {
  it('applies breakpoint and preference writes made after connect but before the first render', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const mobile = document.createElement('lr-app-rail') as LyraAppRail;
    host.append(mobile);
    mobile.mobileBreakpoint = '99999px';
    await mobile.updateComplete;
    expect(mobile.mode).to.equal('mobile');

    const preferred = document.createElement('lr-app-rail') as LyraAppRail;
    preferred.setAttribute('icon-only-breakpoint', '1px');
    preferred.setAttribute('mobile-breakpoint', '0px');
    host.append(preferred);
    const modes: string[] = [];
    preferred.addEventListener('lr-mode-change', (event) => modes.push(event.detail.mode));
    preferred.preferredMode = 'icon-only';
    await preferred.updateComplete;
    expect(preferred.mode).to.equal('icon-only');
    expect(modes).to.deep.equal(['icon-only']);
  });

  it('hides the empty header of an auto-hide collapsible strip and keeps the peeking header a row', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail auto-hide collapsible force-mode="icon-only"><button>Inbox</button></lr-app-rail>`);
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    expect(getComputedStyle(header).display).to.equal('none');
    await focusByKeyboard(el.querySelector('button')!);
    await waitUntil(() => el.peeking, 'keyboard focus peeks the strip open');
    await el.updateComplete;
    expect(getComputedStyle(header).display).to.equal('flex');
    expect(getComputedStyle(header).flexDirection).to.equal('row');
  });

  it('keeps focus in the strip when Escape ends a peek from the pin', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail auto-hide force-mode="icon-only"><button>Apply</button></lr-app-rail>`);
    await focusByKeyboard(el.querySelector('button')!);
    await waitUntil(() => el.peeking, 'keyboard focus peeks the strip open');
    await el.updateComplete;
    await sendKeys({ press: 'Shift+Tab' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('pin-button');
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !el.peeking, 'Escape ends the peek');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
    expect(el.peeking, 'the dismissed peek stays closed').to.equal(false);
  });

  it('keeps focus in the strip when Escape hides a content-only body it held', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail auto-hide content-only force-mode="icon-only" peek-open-delay="0"
      style="block-size: 12rem"><button>Apply</button></lr-app-rail>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    try {
      const rect = base.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);
      await sendMouse({ type: 'move', position: [x, y] });
      await sendMouse({ type: 'move', position: [x, y + 4] });
      await waitUntil(() => el.peeking, 'pointer movement peeks the strip open');
      await el.updateComplete;
      await focusByKeyboard(el.querySelector('button')!, el);
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !el.peeking, 'Escape ends the peek');
      await el.updateComplete;
      expect(getComputedStyle(el.shadowRoot!.querySelector('[part="nav"]')!).display).to.equal('none');
      expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
    } finally {
      await resetMouse();
    }
  });

  it('keeps a dismissed peek closed while keyboard focus moves to a focusable graphic inside it', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail auto-hide force-mode="icon-only">
      <button>Inbox</button><svg tabindex="0" aria-label="Chart" role="img" width="16" height="16"></svg>
    </lr-app-rail>`);
    await focusByKeyboard(el.querySelector('button')!);
    await waitUntil(() => el.peeking, 'keyboard focus peeks the strip open');
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !el.peeking, 'Escape ends the peek');
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement?.localName).to.equal('svg');
    await el.updateComplete;
    expect(el.peeking).to.equal(false);
  });

  it('keeps the mobile overlay open for a keep-open graphic', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail mobile-breakpoint="99999px">
      <svg data-lr-rail-keep-open width="16" height="16"></svg><a href="#x">X</a>
    </lr-app-rail>`);
    await waitUntil(() => el.mode === 'mobile');
    el.open = true;
    await el.updateComplete;
    el.querySelector('svg')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open).to.equal(true);
  });

  it('returns focus to the external trigger after a vetoed built-in toggle click', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button id="menu">Menu</button>
      <lr-app-rail mobile-breakpoint="99999px"><a href="#x">X</a></lr-app-rail>
    </div>`);
    const el = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
    const menu = wrapper.querySelector<HTMLButtonElement>('#menu')!;
    await waitUntil(() => el.mode === 'mobile');
    el.trigger = menu;
    el.addEventListener('lr-toggle-request', (event) => event.preventDefault(), { once: true });
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
    await el.updateComplete;
    expect(el.open).to.equal(false);
    await focusByKeyboard(menu);
    el.open = true;
    await el.updateComplete;
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !el.open, 'Escape closes the overlay');
    await waitUntil(() => document.activeElement?.id === 'menu', 'focus returns to the external trigger');
  });
});

describe('hotkey, resizer and slot presence', () => {
  it('advertises no shortcut while forceMode pins the rail', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail hotkey="ctrl+b" collapsible force-mode="full"></lr-app-rail>`);
    const collapse = (): Element => el.shadowRoot!.querySelector('[part="collapse-toggle"]')!;
    expect(collapse().hasAttribute('aria-keyshortcuts')).to.equal(false);
    el.forceMode = 'auto';
    await el.updateComplete;
    expect(collapse().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  });

  it('keeps the resizer value inside its range while the rail is not laid out', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display: none"><lr-app-rail resizable force-mode="full"></lr-app-rail></div>`);
    const el = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
    await el.updateComplete;
    const resizer = el.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
    const now = Number(resizer.getAttribute('aria-valuenow'));
    expect(now).to.be.at.least(Number(resizer.getAttribute('aria-valuemin')));
    expect(now).to.be.at.most(Number(resizer.getAttribute('aria-valuemax')));
  });

  it('mixes the pinned hover from an authored pressed fill and keeps the plain hover otherwise', async () => {
    for (const authored of [true, false]) {
      const el = await fixture<LyraAppRail>(html`<lr-app-rail auto-hide force-mode="full" style="
        --lr-transition-interactive: none; --lr-app-rail-pin-hover-bg: rgb(1, 2, 3);
        ${authored ? '--lr-app-rail-pin-pressed-bg: rgb(0, 0, 200); --lr-app-rail-pin-pressed-color: rgb(255, 255, 255);' : ''}"></lr-app-rail>`);
      const pin = el.shadowRoot!.querySelector<HTMLElement>('[part="pin-button"]')!;
      expect(pin.getAttribute('aria-pressed')).to.equal('true');
      try {
        await hoverUntilMatched(pin, 'the pin never reported :hover');
        await settlePointer();
        const style = getComputedStyle(pin);
        if (authored) {
          expect(style.backgroundColor, 'pinned hover mixes from the pressed fill').to.not.equal('rgb(1, 2, 3)');
          expect(style.color).to.equal('rgb(255, 255, 255)');
        } else {
          expect(style.backgroundColor, 'unset regression').to.equal('rgb(1, 2, 3)');
        }
      } finally {
        await resetMouse();
      }
    }
  });

  it('treats only real content forwarded into collapse-icon as a custom glyph', async () => {
    const host = await fixture<HTMLElement>(html`<app-rail-collapse-icon-forwarder>
      </app-rail-collapse-icon-forwarder>`);
    const rail = host.shadowRoot!.querySelector<LyraAppRail>('lr-app-rail')!;
    await rail.updateComplete;
    await Promise.resolve();
    await rail.updateComplete;
    const icon = rail.shadowRoot!.querySelector('[part="collapse-icon"]')!;
    expect(icon.hasAttribute('data-custom-glyph')).to.equal(false);
  });

  it('does not steal focus from an external target when mobile closes on a responsive resize', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-app-rail mobile-breakpoint="99999px" icon-only-breakpoint="0px"><button id="inside">Inside</button></lr-app-rail>
    </div>`);
    const rail = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
    await waitUntil(() => rail.mode === 'mobile');
    rail.open = true;
    await rail.updateComplete;
    const dialog = document.createElement('dialog');
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    dialog.append(outside);
    document.body.append(dialog);
    try {
      dialog.showModal();
      outside.focus();
      expect(document.activeElement === outside).to.equal(true);
      rail.mobileBreakpoint = '0px';
      await waitUntil(() => rail.mode === 'full' && !rail.open);
      await rail.updateComplete;
      expect(document.activeElement === outside, 'external focus is untouched').to.equal(true);
    } finally {
      dialog.close();
      dialog.remove();
    }
  });

  it('respects external focus moved by a mode-change listener during responsive mobile close', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button id="modal-btn">Modal</button>
      <lr-app-rail mobile-breakpoint="99999px" icon-only-breakpoint="0px"><button id="inside">Inside</button></lr-app-rail>
    </div>`);
    const rail = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
    const modalBtn = wrapper.querySelector<HTMLButtonElement>('#modal-btn')!;
    const inside = wrapper.querySelector<HTMLButtonElement>('#inside')!;
    await waitUntil(() => rail.mode === 'mobile');
    rail.open = true;
    await rail.updateComplete;
    await focusByKeyboard(inside, rail);
    rail.addEventListener('lr-mode-change', () => {
      modalBtn.focus();
    }, { once: true });
    rail.mobileBreakpoint = '0px';
    await waitUntil(() => rail.mode === 'full' && !rail.open);
    await rail.updateComplete;
    expect(document.activeElement === modalBtn).to.equal(true);
  });

  it('tears down active overlay, hotkey, external trigger and footprint on cross-document adoption', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const wrapper = await fixture<HTMLDivElement>(html`<section style="display:flex">
      <button id="ext-trigger">Menu</button>
      <lr-app-rail publish-footprint hotkey="ctrl+b" mobile-breakpoint="99999px"><button>Item</button></lr-app-rail>
    </section>`);
    const rail = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
    const ext = wrapper.querySelector<HTMLButtonElement>('#ext-trigger')!;
    await waitUntil(() => rail.mode === 'mobile');
    rail.trigger = ext;
    rail.open = true;
    await rail.updateComplete;
    expect(ext.getAttribute('aria-expanded')).to.equal('true');
    const overflow = document.documentElement.style.overflow;
    expect(overflow).to.equal('hidden');
    try {
      frame.contentDocument!.body.append(rail);
      expect(ext.hasAttribute('aria-expanded'), 'external trigger ARIA lease released').to.equal(false);
      expect(document.documentElement.style.overflow, 'scroll lock released on adoption').to.equal('');
      expect(wrapper.style.getPropertyValue('--lr-app-rail-inline-footprint')).to.equal('');
    } finally {
      rail.remove();
      frame.remove();
    }
  });

  it('repositions the resizer edge when an ancestor flips dir to rtl', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 400px">
      <style>.rtl-resizer-host::part(base) { margin-left: 20px; }</style>
      <lr-app-rail class="rtl-resizer-host" resizable force-mode="full" rail-width="200" style="--lr-transition-base: 0s"></lr-app-rail>
    </div>`);
    const rail = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
    await rail.updateComplete;
    const base = rail.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const resizer = rail.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
    await waitUntil(() => Math.abs(resizer.getBoundingClientRect().left - base.getBoundingClientRect().right) < 2,
      'LTR resizer starts on base right edge');
    wrapper.dir = 'rtl';
    rail.requestUpdate();
    await rail.updateComplete;
    await waitUntil(() => Math.abs(resizer.getBoundingClientRect().right - base.getBoundingClientRect().left) < 2,
      'RTL resizer moves to base left edge');
  });

  it('paints the active foreground on the pin button for both unpressed and pressed states', async () => {
    for (const pinned of [false, true]) {
      const el = await fixture<LyraAppRail>(html`<lr-app-rail auto-hide force-mode=${pinned ? 'full' : 'icon-only'} style="
        --lr-transition-base: 0s;
        --lr-transition-interactive: none;
        --lr-app-rail-pin-hover-color: rgb(11, 22, 33);
        --lr-app-rail-pin-pressed-color: rgb(44, 55, 66);
      "><button>Inbox</button></lr-app-rail>`);
      if (!pinned) {
        await focusByKeyboard(el.querySelector('button')!);
        await waitUntil(() => el.peeking, 'strip peeks open');
        await el.updateComplete;
      }
      const pin = el.shadowRoot!.querySelector<HTMLElement>('[part="pin-button"]')!;
      expect(pin.getAttribute('aria-pressed')).to.equal(String(pinned));
      try {
        await hoverUntilMatched(pin, 'pointer reached pin button');
        await sendMouse({ type: 'down' });
        await waitUntil(() => pin.matches(':active'), 'pin button active');
        expect(getComputedStyle(pin).color).to.equal(pinned ? 'rgb(44, 55, 66)' : 'rgb(11, 22, 33)');
      } finally {
        await sendMouse({ type: 'up' });
        await resetMouse();
      }
    }
  });
});

if (!customElements.get('app-rail-collapse-icon-forwarder')) {
  customElements.define('app-rail-collapse-icon-forwarder', class extends HTMLElement {
    constructor() {
      super();
      const rail = document.createElement('lr-app-rail');
      rail.setAttribute('collapsible', '');
      rail.setAttribute('force-mode', 'full');
      const slot = document.createElement('slot');
      slot.slot = 'collapse-icon';
      rail.append(slot);
      this.attachShadow({ mode: 'open' }).append(rail);
    }
  });
}
