import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';
import type { LyraBottomNav } from '../../lr-bottom-nav.js';
import '../../lr-bottom-nav.js';

async function settled(nav: LyraBottomNav): Promise<LyraAppRailItem[]> {
  await nav.updateComplete;
  const items = [...nav.querySelectorAll<LyraAppRailItem>('lr-app-rail-item')];
  await Promise.all(items.map((item) => item.updateComplete));
  await nextFrame();
  return items;
}

describe('<lr-bottom-nav> RTL and keyboard qualification', () => {
  it('reverses item horizontal order cleanly under dir="rtl"', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div dir="rtl" style="inline-size: 360px">
        <lr-bottom-nav inline>
          <lr-app-rail-item href="#home" current><span slot="start">H</span>Home</lr-app-rail-item>
          <lr-app-rail-item href="#search"><span slot="start">S</span>Search</lr-app-rail-item>
          <lr-app-rail-item href="#inbox"><span slot="start">I</span>Inbox</lr-app-rail-item>
        </lr-bottom-nav>
      </div>
    `);
    const nav = wrap.querySelector<LyraBottomNav>('lr-bottom-nav')!;
    const items = await settled(nav);

    expect(getComputedStyle(nav).direction).to.equal('rtl');
    const rects = items.map((item) => item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.getBoundingClientRect());
    expect(rects[0]!.left).to.be.greaterThan(rects[1]!.left);
    expect(rects[1]!.left).to.be.greaterThan(rects[2]!.left);
  });

  it('supports sequential keyboard focus traversal and Enter activation across items', async () => {
    const nav = await fixture<LyraBottomNav>(html`
      <lr-bottom-nav inline>
        <lr-app-rail-item current><span slot="start">H</span>Home</lr-app-rail-item>
        <lr-app-rail-item><span slot="start">S</span>Search</lr-app-rail-item>
        <lr-app-rail-item><span slot="start">I</span>Inbox</lr-app-rail-item>
      </lr-bottom-nav>
    `);
    const items = await settled(nav);
    const secondButton = items[1]!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    let activations = 0;
    items[1]!.addEventListener('click', () => {
      activations += 1;
    });

    await focusByKeyboard(items[0]!);
    await sendKeys({ press: 'Tab' });
    expect(items[1]!.shadowRoot!.activeElement === secondButton).to.equal(true);

    await sendKeys({ press: 'Enter' });
    expect(activations).to.equal(1);
  });
});
