import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { toRgba } from '../../../../test/color-contrast.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraAppRail } from './app-rail.class.js';
import '../../lr-app-rail.js';

function mobile(rail: LyraAppRail, matches = true): void {
  (rail as unknown as { onMobileChange(event: { matches: boolean }): void }).onMobileChange({ matches });
}
function panel(rail: LyraAppRail): HTMLElement { return rail.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!; }
const openElevation = (rail: LyraAppRail): string => resolvedInShadow(rail, 'box-shadow: var(--lr-shadow-l)', 'box-shadow');
function sliding(element: HTMLElement): boolean {
  return element.getAnimations().some(animation => 'transitionProperty' in animation && animation.transitionProperty === 'transform' && animation.playState === 'running');
}

describe('app rail mobile panel paint', () => {
  const parkedCases = [
    ...['ltr', 'rtl'].flatMap(direction => ['280px', '280.5px'].map(width => ({ direction, width, theme: 'light' }))),
    // The dark theme's heavier --lr-shadow-l made the closed band most visible; it must be gone too.
    { direction: 'ltr', width: '280px', theme: 'dark' },
    { direction: 'rtl', width: '280px', theme: 'dark' },
  ];
  for (const { direction, width, theme } of parkedCases) it(`settles closed ${direction} ${width} ${theme} panels out of layout without shadow`, async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail dir=${direction} data-lr-theme=${theme} style=${`--lr-transition-base:0ms;--lr-app-rail-mobile-width:${width}`}><button>One</button></lr-app-rail>`);
    mobile(el); await el.updateComplete; await el.updateComplete;
    const surface = panel(el);
    expect(surface.hidden).to.equal(true);
    expect(getComputedStyle(surface).display).to.equal('none');
    expect(getComputedStyle(surface).boxShadow).to.equal('none');
    const rect = surface.getBoundingClientRect();
    expect(rect.width).to.equal(0);
    expect(rect.height).to.equal(0);
    expect(surface.getAnimations().length).to.equal(0); expect(surface.hasAttribute('data-sliding')).to.equal(false);
  });

  it('snaps elevation while preserving real opening and closing slides', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail style="--lr-transition-base:300ms linear"><button>One</button></lr-app-rail>`);
    mobile(el); await el.updateComplete; await nextFrame();
    el.open = true; await el.updateComplete;
    expect(panel(el).hidden).to.equal(false);
    expect(getComputedStyle(panel(el)).boxShadow).to.equal(openElevation(el)); expect(openElevation(el)).not.to.equal('none');
    expect(sliding(panel(el))).to.equal(true);
    await waitUntil(() => !panel(el).hasAttribute('data-sliding'));
    el.open = false; await el.updateComplete;
    expect(getComputedStyle(panel(el)).boxShadow).to.equal('none'); expect(sliding(panel(el))).to.equal(true);
    await waitUntil(() => !panel(el).hasAttribute('data-sliding') && panel(el).hidden);
    expect(getComputedStyle(panel(el)).display).to.equal('none');
    mobile(el, false); await el.updateComplete;
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!).boxShadow).to.equal('none');
  });

  it('never paints a panel shadow token while closed and supports suppressing open elevation', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail style="--lr-transition-base:0ms;--lr-app-rail-panel-shadow:0 0 0 3px rgb(255, 0, 0)"><button>One</button></lr-app-rail>`);
    mobile(el); await el.updateComplete; expect(getComputedStyle(panel(el)).boxShadow).to.equal('none');
    el.open = true; await el.updateComplete;
    expect(getComputedStyle(panel(el)).boxShadow).to.equal(resolvedInShadow(el, 'box-shadow: 0 0 0 3px rgb(255, 0, 0)', 'box-shadow'));
    el.open = false; await el.updateComplete; expect(getComputedStyle(panel(el)).boxShadow).to.equal('none');
    el.style.setProperty('--lr-app-rail-panel-shadow', 'none'); el.open = true; await el.updateComplete;
    expect(getComputedStyle(panel(el)).boxShadow).to.equal('none');
  });

  it('does not animate closed direction changes or entry into mobile mode', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail style="--lr-transition-base:300ms linear"></lr-app-rail>`);
    (el as unknown as { onIconOnlyChange(event: { matches: boolean }): void }).onIconOnlyChange({ matches: false });
    await el.updateComplete; await nextFrame();
    expect(el.mode, 'the rail starts docked').to.equal('full'); expect(el.shadowRoot!.querySelector('[part="panel"]') === null).to.equal(true);
    // The full -> mobile crossing flips the part to "panel" and applies the parked transform; with
    // no real open/close it must land there at once instead of sliding out from on-screen.
    mobile(el); await el.updateComplete; await el.updateComplete;
    expect(panel(el).getAnimations().length).to.equal(0); expect(panel(el).hasAttribute('data-sliding')).to.equal(false);
    expect(panel(el).hidden).to.equal(true);
    const direction = document.documentElement.dir;
    try {
      document.documentElement.dir = 'rtl'; await nextFrame();
      expect(panel(el).getAnimations().length).to.equal(0); expect(panel(el).hasAttribute('data-sliding')).to.equal(false);
      expect(panel(el).hidden).to.equal(true);
    } finally { document.documentElement.dir = direction; }
  });

  it('keeps closed content outside native focus traversal and is accessible', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button id="before">Before</button><lr-app-rail><span slot="header">Navigation</span><button id="a">A</button><button id="b">B</button><span slot="footer">Account</span></lr-app-rail><button id="after">After</button></div>`);
    const el = wrapper.querySelector<LyraAppRail>('lr-app-rail')!; mobile(el); await el.updateComplete; await el.updateComplete;
    el.querySelector<HTMLButtonElement>('#a')!.focus(); expect(document.activeElement?.id).not.to.equal('a');
    wrapper.querySelector<HTMLButtonElement>('#before')!.focus(); await sendKeys({ press: 'Tab' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toggle');
    await sendKeys({ press: 'Tab' }); expect(document.activeElement?.id).to.equal('after');
    await sendKeys({ press: 'Shift+Tab' }); expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toggle');
    await expect(el).to.be.accessible();
    el.open = true; await el.updateComplete; el.querySelector<HTMLButtonElement>('#a')!.focus(); expect(document.activeElement?.id).to.equal('a');
  });

  it('retains slotted initial focus and toggle return under reduced motion', async () => {
    await setReducedMotion('reduce');
    try {
      const el = await fixture<LyraAppRail>(html`<lr-app-rail><button id="first">First</button></lr-app-rail>`);
      mobile(el); await el.updateComplete;
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click(); await el.updateComplete;
      expect(document.activeElement?.id).to.equal('first'); expect(panel(el).getAnimations().length).to.equal(0);
      expect(panel(el).hasAttribute('data-sliding')).to.equal(false); expect(getComputedStyle(panel(el)).boxShadow).to.equal(openElevation(el));
      expect(openElevation(el)).not.to.equal('none');
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click(); await el.updateComplete;
      expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toggle');
      expect(getComputedStyle(panel(el)).boxShadow).to.equal('none'); expect(panel(el).getAnimations().length).to.equal(0);
      expect(panel(el).hasAttribute('data-sliding')).to.equal(false);
    } finally { await setReducedMotion('no-preference'); }
  });
});

it('paints the open mobile panel from the shared modal surface family', async () => {
  const el = await fixture<LyraAppRail>(html`<lr-app-rail data-lr-surface="solid" style="--lr-transition-base:0ms;--lr-overlay-surface: rgb(1, 2, 3); --lr-overlay-shadow-modal: 0 0 0 3px rgb(255, 0, 0);"><button>One</button></lr-app-rail>`);
  mobile(el); el.open = true; await el.updateComplete;
  expect(toRgba(getComputedStyle(panel(el)).backgroundColor)).to.deep.equal([1, 2, 3, 255]);
  expect(getComputedStyle(panel(el)).boxShadow).to.equal(resolvedInShadow(el, 'box-shadow: 0 0 0 3px rgb(255, 0, 0)', 'box-shadow'));
});
