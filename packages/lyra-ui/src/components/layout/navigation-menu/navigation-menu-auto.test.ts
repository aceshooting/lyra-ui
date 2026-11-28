import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { nothing } from 'lit';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import type { LyraNavigationMenu } from './navigation-menu.class.js';
import '../../lr-navigation-menu.js';

ignoreResizeObserverLoopErrors('auto collapse toggles host block size');

interface AutoFixture {
  frame: HTMLDivElement;
  menu: LyraNavigationMenu;
}

async function autoFixture(width: number, dir = 'ltr', breakpoint: string | null = 'auto'): Promise<AutoFixture> {
  const frame = await fixture<HTMLDivElement>(html`<div dir=${dir} style="inline-size:${width}px">
    <lr-navigation-menu mobile-breakpoint=${breakpoint ?? nothing} style="--lr-navigation-menu-auto-collapse-margin: 24px">
      <lr-navigation-menu-item href="#a">Documentation</lr-navigation-menu-item>
      <lr-navigation-menu-item href="#b">Components</lr-navigation-menu-item>
      <lr-navigation-menu-item href="#c">Design tokens</lr-navigation-menu-item>
      <lr-navigation-menu-item href="#d">Changelog</lr-navigation-menu-item>
    </lr-navigation-menu>
  </div>`);
  const menu = frame.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
  await menu.updateComplete;
  await settle();
  return { frame, menu };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i += 1) await nextFrame();
}

/** The one-row natural inline size, read while the bar layout is showing. */
function naturalRow(menu: LyraNavigationMenu): number {
  const items = [...menu.querySelectorAll('lr-navigation-menu-item')];
  const list = menu.shadowRoot!.querySelector<HTMLElement>('[part="list"]')!;
  const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
  return items.reduce((sum, item) => sum + item.getBoundingClientRect().width, 0) + gap * (items.length - 1);
}

for (const dir of ['ltr', 'rtl']) {
  describe(`lr-navigation-menu mobile-breakpoint="auto" (${dir})`, () => {
    it('collapses when the labels do not fit on one row and expands when they do', async () => {
      const { frame, menu } = await autoFixture(160, dir);
      await waitUntil(() => menu.collapsed, 'a narrow menu should collapse');
      expect(menu.shadowRoot!.querySelectorAll('[part="toggle"]').length).to.equal(1);
      frame.style.inlineSize = '2000px';
      await waitUntil(() => !menu.collapsed, 'a wide menu should expand');
      const tops = new Set([...menu.querySelectorAll('lr-navigation-menu-item')].map(item => Math.round(item.getBoundingClientRect().top)));
      expect(tops.size, 'the expanded bar is one row').to.equal(1);
    });

    it('keeps its layout inside the hysteresis band and expands only past the margin', async () => {
      const { frame, menu } = await autoFixture(2000, dir);
      expect(menu.collapsed).to.equal(false);
      const needed = naturalRow(menu);
      frame.style.inlineSize = `${Math.floor(needed - 2)}px`;
      await waitUntil(() => menu.collapsed, 'one row no longer fits');
      let flips = 0;
      const record = (): void => { flips += 1; };
      const observer = new MutationObserver(record);
      observer.observe(menu.shadowRoot!, { childList: true, subtree: true });
      // Inside the band (needed .. needed + 24px margin): stays collapsed through several frames.
      frame.style.inlineSize = `${Math.ceil(needed + 8)}px`;
      await settle();
      await aTimeout(50);
      await settle();
      observer.disconnect();
      expect(menu.collapsed, 'still collapsed inside the band').to.equal(true);
      expect(flips, 'no layout flips inside the band').to.equal(0);
      frame.style.inlineSize = `${Math.ceil(needed + 30)}px`;
      await waitUntil(() => !menu.collapsed, 'expands once available clears needed + margin');
      await settle();
      expect(menu.collapsed, 'stays expanded at needed + margin').to.equal(false);
    });

    it('re-evaluates when an item label changes, in either layout', async () => {
      const { menu } = await autoFixture(2000, dir);
      const needed = naturalRow(menu);
      menu.parentElement!.style.inlineSize = `${Math.ceil(needed + 40)}px`;
      await settle();
      expect(menu.collapsed).to.equal(false);
      const label = menu.querySelector('lr-navigation-menu-item')!;
      label.textContent = 'A considerably longer documentation label';
      await waitUntil(() => menu.collapsed, 'a longer label should collapse the menu');
      label.textContent = 'Docs';
      await waitUntil(() => !menu.collapsed, 'a shorter label should expand the collapsed menu');
    });
  });
}

it('mobile-breakpoint="auto" re-evaluates when an item is added or the mode is removed', async () => {
  const { frame, menu } = await autoFixture(2000);
  frame.style.inlineSize = `${Math.ceil(naturalRow(menu) + 40)}px`;
  await settle();
  expect(menu.collapsed).to.equal(false);
  const extra = document.createElement('lr-navigation-menu-item');
  extra.setAttribute('href', '#e');
  extra.textContent = 'Accessibility guidelines';
  menu.append(extra);
  await waitUntil(() => menu.collapsed, 'an added item should collapse the menu');
  menu.mobileBreakpoint = undefined;
  await menu.updateComplete;
  await waitUntil(() => !menu.collapsed, 'removing the mode leaves the collapsed layout');
});

it('leaves an unset mobile-breakpoint never collapsing, with a wrapping row', async () => {
  const { menu } = await autoFixture(160, 'ltr', null);
  expect(menu.hasAttribute('mobile-breakpoint')).to.equal(false);
  expect(menu.collapsed).to.equal(false);
  expect(menu.shadowRoot!.querySelectorAll('[part="toggle"]').length).to.equal(0);
  const tops = new Set([...menu.querySelectorAll('lr-navigation-menu-item')].map(item => Math.round(item.getBoundingClientRect().top)));
  expect(tops.size, 'the unset row wraps').to.be.greaterThan(1);
  expect(menu.shadowRoot!.querySelector('[part="list"]')!.hasAttribute('data-measure')).to.equal(false);
});
