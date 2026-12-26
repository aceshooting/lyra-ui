import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraAppRail } from './app-rail.class.js';
import '../../lr-app-rail.js';

function mobile(rail: LyraAppRail, matches = true): void {
  (rail as unknown as { onMobileChange(event: { matches: boolean }): void }).onMobileChange({ matches });
}
const part = (rail: LyraAppRail, name: string): HTMLElement =>
  rail.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
const viewport = (): number => document.documentElement.clientWidth;

async function mountMobile(markup: ReturnType<typeof html>): Promise<LyraAppRail> {
  const el = await fixture<LyraAppRail>(markup);
  mobile(el);
  await el.updateComplete;
  await el.updateComplete;
  return el;
}

describe('app rail placement', () => {
  it('defaults to the inline-start placement and reflects an explicit end placement', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail><button>One</button></lr-app-rail>`);
    expect(el.placement).to.equal('start');
    expect(el.hasAttribute('placement')).to.equal(false);
    el.placement = 'end';
    await el.updateComplete;
    expect(el.getAttribute('placement')).to.equal('end');
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`parks and opens the end-placed mobile panel at the inline-end edge in ${dir}`, async () => {
      const el = await mountMobile(html`<lr-app-rail dir=${dir} placement="end" style="--lr-transition-base: 0ms"
        ><button>One</button></lr-app-rail>`);
      const surface = part(el, 'panel');
      expect(surface.hidden).to.equal(true);
      expect(getComputedStyle(surface).display).to.equal('none');
      // Temporarily unhide to verify the parked off-edge coordinate used during enter/exit slides.
      surface.hidden = false;
      const closed = surface.getBoundingClientRect();
      surface.hidden = true;
      if (dir === 'ltr') expect(closed.left).to.be.at.least(viewport() + 0.5);
      else expect(closed.right).to.be.at.most(-0.5);
      el.open = true;
      await el.updateComplete;
      const open = part(el, 'panel').getBoundingClientRect();
      if (dir === 'ltr') expect(Math.round(open.right)).to.equal(viewport());
      else expect(Math.round(open.left)).to.equal(0);
      expect(Math.round(open.width)).to.equal(288);
    });

    it(`keeps the start-placed mobile panel at the inline-start edge in ${dir}`, async () => {
      const el = await mountMobile(html`<lr-app-rail dir=${dir} style="--lr-transition-base: 0ms"
        ><button>One</button></lr-app-rail>`);
      el.open = true;
      await el.updateComplete;
      const open = part(el, 'panel').getBoundingClientRect();
      if (dir === 'ltr') expect(Math.round(open.left)).to.equal(0);
      else expect(Math.round(open.right)).to.equal(viewport());
    });
  }

  it('caps the mobile panel at 85vw by default and lifts the cap through its token', async () => {
    const capped = await mountMobile(html`<lr-app-rail style="--lr-transition-base: 0ms; --lr-app-rail-mobile-width: 100vw"
      ><button>One</button></lr-app-rail>`);
    capped.open = true;
    await capped.updateComplete;
    expect(Math.abs(part(capped, 'panel').getBoundingClientRect().width - window.innerWidth * 0.85)).to.be.below(1);

    const full = await mountMobile(html`<lr-app-rail placement="end" style="--lr-transition-base: 0ms; --lr-app-rail-mobile-width: 100%; --lr-app-rail-mobile-max-inline-size: 100%"
      ><button>One</button></lr-app-rail>`);
    full.open = true;
    await full.updateComplete;
    const rect = part(full, 'panel').getBoundingClientRect();
    expect([Math.round(rect.left), Math.round(rect.right)]).to.deep.equal([0, viewport()]);
  });

  it('traps focus, closes on Escape and returns focus to the toggle when end-placed', async () => {
    const el = await mountMobile(html`<lr-app-rail content-only placement="end" label="Assistant" style="--lr-transition-base: 0ms"
      ><input id="prompt" aria-label="Prompt"></lr-app-rail>`);
    const toggle = part(el, 'toggle');
    await focusByKeyboard(toggle);
    toggle.click();
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(document.activeElement?.id).to.equal('prompt');
    expect(part(el, 'panel').getAttribute('role')).to.equal('dialog');
    await expect(el).to.be.accessible();
    await sendKeys({ press: 'Tab' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part'), 'Tab wraps to the in-panel toggle').to.equal('toggle');
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.open).to.equal(false);
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'toggle');
  });

  it('opens the end-placed panel without a slide under reduced motion', async () => {
    await setReducedMotion('reduce');
    try {
      const el = await mountMobile(html`<lr-app-rail placement="end" style="--lr-transition-base: 300ms linear"
        ><button>One</button></lr-app-rail>`);
      await nextFrame();
      el.open = true;
      await el.updateComplete;
      const panel = part(el, 'panel');
      expect(panel.getAnimations().length).to.equal(0);
      expect(Math.round(panel.getBoundingClientRect().right)).to.equal(viewport());
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('slides the end-placed panel in from the inline-end edge with motion', async () => {
    const el = await mountMobile(html`<lr-app-rail placement="end" style="--lr-transition-base: 300ms linear"
      ><button>One</button></lr-app-rail>`);
    await nextFrame();
    el.open = true;
    await el.updateComplete;
    const panel = part(el, 'panel');
    expect(panel.getAnimations().some((a) => 'transitionProperty' in a && a.transitionProperty === 'transform')).to.equal(true);
    await waitUntil(() => !panel.hasAttribute('data-sliding'));
    expect(Math.round(panel.getBoundingClientRect().right)).to.equal(viewport());
  });
});

describe('app rail toggle-icon slot', () => {
  it('replaces the closed-state glyph and keeps the close glyph while open', async () => {
    const el = await mountMobile(html`<lr-app-rail content-only style="--lr-transition-base: 0ms"
      ><svg slot="toggle-icon" id="glyph" aria-hidden="true" viewBox="0 0 16 16" width="1em" height="1em"><circle cx="8" cy="8" r="6"></circle></svg
      ><button>One</button></lr-app-rail>`);
    const toggle = part(el, 'toggle');
    const slot = toggle.querySelector<HTMLSlotElement>('slot[name="toggle-icon"]');
    expect(slot?.assignedElements().map((node) => node.id)).to.deep.equal(['glyph']);
    expect(part(el, 'toggle-icon').getAttribute('aria-hidden')).to.equal('true');
    expect(el.querySelector('#glyph')!.getBoundingClientRect().width).to.be.above(0);
    el.open = true;
    await el.updateComplete;
    expect(toggle.querySelector('slot[name="toggle-icon"]') === null, 'the toggle-icon slot is gone').to.equal(true);
    expect(toggle.querySelector('svg'), 'the built-in close glyph').to.not.equal(null);
    expect(el.querySelector('#glyph')!.getBoundingClientRect().width).to.equal(0);
  });

  it('falls back to the built-in menu glyph when nothing is slotted', async () => {
    const el = await mountMobile(html`<lr-app-rail><button>One</button></lr-app-rail>`);
    const slot = part(el, 'toggle').querySelector<HTMLSlotElement>('slot[name="toggle-icon"]')!;
    expect(slot.assignedNodes().length).to.equal(0);
    expect(slot.querySelector('svg')).to.not.equal(null);
  });
});

describe('app rail docked end placement', () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    it(`draws the edge border on the content-facing inline-start side in ${dir}`, async () => {
      const el = await fixture<LyraAppRail>(html`<lr-app-rail dir=${dir} placement="end" force-mode="full"
        ><button>One</button></lr-app-rail>`);
      const style = getComputedStyle(part(el, 'base'));
      const contentFacing = dir === 'ltr' ? style.borderLeftWidth : style.borderRightWidth;
      const outer = dir === 'ltr' ? style.borderRightWidth : style.borderLeftWidth;
      expect(parseFloat(contentFacing)).to.be.above(0);
      expect(parseFloat(outer)).to.equal(0);
    });

    it(`puts the resizer outside the inline-start edge and widens toward it in ${dir}`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div dir=${dir} style="display: flex; justify-content: flex-end; inline-size: 700px">
        <lr-app-rail placement="end" force-mode="full" resizable rail-width="240" style="--lr-transition-base: 0ms"
          ><button>One</button></lr-app-rail></div>`);
      const el = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
      await el.updateComplete;
      await nextFrame();
      const base = part(el, 'base').getBoundingClientRect();
      const resizer = part(el, 'resizer');
      const hit = resizer.getBoundingClientRect();
      if (dir === 'ltr') expect(Math.round(hit.right)).to.equal(Math.round(base.left));
      else expect(Math.round(hit.left)).to.equal(Math.round(base.right));
      const track = part(el, 'resizer-track').getBoundingClientRect();
      if (dir === 'ltr') expect(Math.round(track.right)).to.equal(Math.round(base.left));
      else expect(Math.round(track.left)).to.equal(Math.round(base.right));
      await focusByKeyboard(resizer);
      await sendKeys({ press: dir === 'ltr' ? 'ArrowLeft' : 'ArrowRight' });
      await el.updateComplete;
      expect(el.railWidth).to.equal(248);
    });
  }

  it('points the collapse glyph toward the inline-end edge it collapses to', async () => {
    const start = await fixture<LyraAppRail>(html`<lr-app-rail collapsible force-mode="full"><button>a</button></lr-app-rail>`);
    const end = await fixture<LyraAppRail>(html`<lr-app-rail collapsible placement="end" force-mode="full"><button>a</button></lr-app-rail>`);
    const startTransform = getComputedStyle(part(start, 'collapse-icon')).transform;
    const endTransform = getComputedStyle(part(end, 'collapse-icon')).transform;
    expect(startTransform).to.not.equal('none');
    expect(endTransform).to.equal('none');
  });

  it('peeks over the content toward the inline-start side while its strip footprint stays put', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display: flex; justify-content: flex-end; inline-size: 700px">
      <lr-app-rail placement="end" auto-hide style="--lr-transition-base: 0ms"><button>One</button></lr-app-rail></div>`);
    const el = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
    await el.updateComplete;
    const host = el.getBoundingClientRect();
    await focusByKeyboard(el.querySelector('button')!);
    await waitUntil(() => el.peeking);
    await el.updateComplete;
    const base = part(el, 'base').getBoundingClientRect();
    expect(Math.round(base.right)).to.equal(Math.round(host.right));
    expect(base.width).to.be.above(host.width);
    expect(Math.round(el.getBoundingClientRect().width)).to.equal(Math.round(host.width));
  });
});
