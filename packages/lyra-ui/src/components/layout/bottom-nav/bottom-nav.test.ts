import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';
import type { LyraBottomNav } from '../../lr-bottom-nav.js';
import '../../lr-bottom-nav.js';
import '../../lr-toast.js';

const token = '--lr-bottom-nav-block-footprint';
const published = () => document.documentElement.style.getPropertyValue(token);
const part = (el: Element, name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
const itemsOf = (nav: Element) => [...nav.querySelectorAll<LyraAppRailItem>('lr-app-rail-item')];

const bar = (inline = false) => html`<lr-bottom-nav ?inline=${inline}>
  <lr-app-rail-item href="#home" current><span slot="start">H</span>Home</lr-app-rail-item>
  <lr-app-rail-item href="#search"><span slot="start">S</span>Search</lr-app-rail-item>
  <lr-app-rail-item href="#inbox"><span slot="start">I</span>Inbox<span slot="meta">3 new</span></lr-app-rail-item>
  <lr-app-rail-item href="#library"><span slot="start">L</span>Donaudampfschifffahrt</lr-app-rail-item>
  <lr-app-rail-item href="https://example.com/" target="_blank"><span slot="start">E</span>Site</lr-app-rail-item>
</lr-bottom-nav>`;

async function settled(nav: LyraBottomNav): Promise<void> {
  await nav.updateComplete;
  await Promise.all(itemsOf(nav).map((item) => item.updateComplete));
  await nextFrame();
}

describe('<lr-bottom-nav>', () => {
  it('lays out equal, tall enough icon-over-label links at 320px without overflow', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="inline-size:320px">${bar(true)}</div>`);
    const nav = wrap.querySelector<LyraBottomNav>('lr-bottom-nav')!;
    await settled(nav);
    expect(part(nav, 'base').localName).to.equal('nav');
    expect(nav.scrollWidth).to.be.at.most(320);
    for (const item of itemsOf(nav)) {
      const base = part(item, 'base').getBoundingClientRect();
      const icon = part(item, 'icon').getBoundingClientRect();
      const label = part(item, 'label').getBoundingClientRect();
      expect(base.width).to.be.closeTo(64, 0.5);
      expect(base.height).to.be.at.least(44);
      expect(icon.bottom).to.be.at.most(label.top + 1);
      expect(icon.left + icon.width / 2).to.be.closeTo(base.left + base.width / 2, 1);
      expect(label.left).to.be.at.least(base.left);
      expect(label.right).to.be.at.most(base.right);
    }
    const long = part(itemsOf(nav)[3]!, 'label');
    expect(long.scrollWidth).to.be.greaterThan(long.clientWidth);
  });

  it('is accessible with a current item and a badge', async () => {
    const nav = await fixture<LyraBottomNav>(html`<lr-bottom-nav>
      <lr-app-rail-item href="#home" current><span slot="start">H</span>Home</lr-app-rail-item>
      <lr-app-rail-item href="#inbox"><span slot="start">I</span>Inbox<span slot="meta">3 new</span></lr-app-rail-item>
      <lr-app-rail-item><span slot="start">M</span>More</lr-app-rail-item>
    </lr-bottom-nav>`);
    await settled(nav);
    expect(part(itemsOf(nav)[1]!, 'meta').hidden).to.equal(false);
    await expect(nav).to.be.accessible();
  });

  it('marks the current page, describes a link by its badge and guards external links', async () => {
    const nav = await fixture<LyraBottomNav>(bar(true));
    await settled(nav);
    const [home, search, inbox, , site] = itemsOf(nav);
    expect(part(home!, 'base').getAttribute('aria-current')).to.equal('page');
    expect(part(search!, 'base').getAttribute('aria-current')).to.equal('false');
    expect(part(inbox!, 'base').getAttribute('aria-describedby')).to.equal(part(inbox!, 'meta').id);
    expect(part(site!, 'base').getAttribute('rel')).to.equal('noopener noreferrer');
    const badge = inbox!.querySelector<HTMLElement>('[slot="meta"]')!;
    nav.style.inlineSize = '320px';
    for (const dir of ['ltr', 'rtl']) {
      nav.dir = dir;
      const tile = part(inbox!, 'base').getBoundingClientRect();
      const middle = tile.left + tile.width / 2;
      badge.textContent = '3';
      const short = badge.getBoundingClientRect();
      expect(dir === 'ltr' ? short.left - middle : middle - short.right).to.be.closeTo(4, 0.5);
      // A count too wide for the trailing half stays whole and inside its item.
      badge.textContent = '1000+';
      const wide = badge.getBoundingClientRect();
      expect(badge.scrollWidth).to.be.at.most(Math.ceil(wide.width));
      expect(wide.width).to.be.greaterThan(tile.width / 2 - 4);
      expect(wide.left).to.be.at.least(tile.left - 0.5);
      expect(wide.right).to.be.at.most(tile.right + 0.5);
    }
    const first = part(home!, 'base').getBoundingClientRect();
    expect(first.left).to.be.greaterThan(part(search!, 'base').getBoundingClientRect().left);
  });

  it('names the landmark from the localized default, a strings override or the host aria-label', async () => {
    const nav = await fixture<LyraBottomNav>(html`<lr-bottom-nav inline></lr-bottom-nav>`);
    const name = () => part(nav, 'base').getAttribute('aria-label');
    expect(name()).to.equal('Navigation');
    nav.strings = { navigation: 'Navigation principale' };
    await nav.updateComplete;
    expect(name()).to.equal('Navigation principale');
    nav.setAttribute('aria-label', 'Main');
    await nav.updateComplete;
    expect(name()).to.equal('Main');
  });

  it('publishes the covered height only while fixed, visible and connected', async () => {
    const nav = await fixture<LyraBottomNav>(bar());
    await waitUntil(() => parseFloat(published()) >= 44);
    const rect = nav.getBoundingClientRect();
    expect(parseFloat(published())).to.be.closeTo(rect.height, 1);
    expect(rect.bottom).to.be.closeTo(window.innerHeight, 1);
    expect(rect.width).to.be.closeTo(document.documentElement.clientWidth, 1);

    // A second, hidden bar never replaces the height of the visible one.
    const second = document.createElement('lr-bottom-nav');
    second.style.display = 'none';
    nav.parentElement!.append(second);
    await settled(nav);
    expect(parseFloat(published())).to.be.closeTo(rect.height, 1);
    second.remove();

    nav.style.display = 'none';
    await waitUntil(() => published() === '0px');
    nav.style.display = '';
    await waitUntil(() => parseFloat(published()) >= 44);
    nav.inline = true;
    await nav.updateComplete;
    expect(published()).to.equal('');
    expect(getComputedStyle(nav).position).to.equal('static');
    nav.inline = false;
    await waitUntil(() => parseFloat(published()) >= 44);
    const parent = nav.parentElement!;
    nav.remove();
    expect(published()).to.equal('');
    parent.append(nav);
    await waitUntil(() => parseFloat(published()) >= 44);
  });

  it('keeps bottom toast regions above the bar and leaves them alone without one', async () => {
    const toast = await fixture<HTMLElement>(html`<lr-toast placement="bottom-end"></lr-toast>`);
    const inset = () => parseFloat(getComputedStyle(toast).insetBlockEnd);
    const resting = inset();
    expect(resting).to.be.greaterThan(0);
    const nav = await fixture<LyraBottomNav>(bar());
    await waitUntil(() => parseFloat(published()) >= 44);
    expect(inset()).to.be.closeTo(resting + parseFloat(published()), 0.5);
    nav.remove();
    expect(inset()).to.equal(resting);
  });

  it('stacks items added later and restores items that leave, unless another bar took them', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>${bar(true)}<lr-bottom-nav inline></lr-bottom-nav></div>`);
    const [nav, other] = [...wrap.querySelectorAll<LyraBottomNav>('lr-bottom-nav')];
    await settled(nav!);
    const [home, search] = itemsOf(nav!);
    expect(home!.stacked).to.equal(true);
    wrap.append(home!);
    other!.append(search!);
    await waitUntil(() => !home!.stacked);
    await nextFrame();
    expect(search!.stacked).to.equal(true);
    const added = document.createElement('lr-app-rail-item');
    nav!.append(added);
    await waitUntil(() => added.stacked);
  });

  it('draws a visible focus ring inside the item, also on the current one in forced colors', async function () {
    const nav = await fixture<LyraBottomNav>(bar(true));
    await settled(nav);
    const base = part(itemsOf(nav)[0]!, 'base');
    await focusByKeyboard(base);
    const ring = getComputedStyle(base);
    expect(ring.outlineStyle).to.equal('solid');
    expect(parseFloat(ring.outlineOffset)).to.be.lessThan(0);
    if (!(await enterForcedColors())) this.skip();
    try {
      expect(getComputedStyle(base).outlineColor).to.not.equal(getComputedStyle(base).backgroundColor);
    } finally {
      await setForcedColors('none');
      await resetMouse();
    }
  });

  it('releases stacked on disconnect without clobbering another bar, forwards aria-describedby, and omits empty aria-label', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <p id="nav-desc">Primary app sections</p>
        <lr-bottom-nav inline aria-describedby="nav-desc">
          <lr-app-rail-item id="item-a" href="#a"><span slot="start">A</span>Alpha</lr-app-rail-item>
          <lr-app-rail-item id="item-b" href="#b"><span slot="start">B</span>Beta</lr-app-rail-item>
        </lr-bottom-nav>
        <lr-bottom-nav id="other" inline></lr-bottom-nav>
      </div>
    `);
    const nav = wrap.querySelector<LyraBottomNav>('lr-bottom-nav')!;
    const other = wrap.querySelector<LyraBottomNav>('#other')!;
    await settled(nav);

    const itemA = wrap.querySelector<LyraAppRailItem>('#item-a')!;
    const itemB = wrap.querySelector<LyraAppRailItem>('#item-b')!;
    const desc = wrap.querySelector<HTMLElement>('#nav-desc')!;
    const base = part(nav, 'base');

    // Host aria-describedby projects onto <nav part="base">.
    const described = (base as HTMLElement & { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements;
    if (described !== undefined) {
      expect(described?.includes(desc)).to.equal(true);
    } else {
      expect(base.getAttribute('aria-describedby')).to.include('nav-desc');
    }

    // Explicit empty host aria-label omits aria-label on <nav> instead of emitting aria-label="".
    nav.setAttribute('aria-label', '');
    await nav.updateComplete;
    expect(base.hasAttribute('aria-label')).to.equal(false);

    // Transfer itemB to another bar before disconnecting nav: nav releases itemA only.
    expect(itemA.stacked).to.equal(true);
    expect(itemB.stacked).to.equal(true);
    other.append(itemB);
    await waitUntil(() => itemB.stacked && other.contains(itemB));
    nav.remove();
    expect(itemA.hasAttribute('stacked')).to.equal(false);
    expect(itemB.hasAttribute('stacked')).to.equal(true);

    // Reconnecting nav restores stacked on its remaining children.
    wrap.append(nav);
    await settled(nav);
    expect(itemA.hasAttribute('stacked')).to.equal(true);

    // Adoption into an iframe refreshes description and footprint cleanly.
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      iframeDoc.body.appendChild(iframeDoc.adoptNode(nav));
      await nav.updateComplete;
      expect(nav.ownerDocument === iframeDoc).to.equal(true);
    } finally {
      iframe.remove();
    }
  });

  it('supports sequential Tab and Shift+Tab keyboard traversal, disabled skips, and Enter/Space activation', async () => {
    const activated: string[] = [];
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <button type="button" id="before">Before</button>
        <lr-bottom-nav inline>
          <lr-app-rail-item id="nav-home" href="#home" current @click=${(e: Event) => { e.preventDefault(); activated.push('home'); }}><span slot="start">H</span>Home</lr-app-rail-item>
          <lr-app-rail-item id="nav-disabled" disabled><span slot="start">D</span>Disabled</lr-app-rail-item>
          <lr-app-rail-item id="nav-action" @click=${() => activated.push('action')}><span slot="start">A</span>Action</lr-app-rail-item>
          <lr-app-rail-item id="nav-more" @click=${() => activated.push('more')}><span slot="start">M</span>More</lr-app-rail-item>
        </lr-bottom-nav>
        <button type="button" id="after">After</button>
      </div>
    `);
    const nav = wrap.querySelector<LyraBottomNav>('lr-bottom-nav')!;
    await settled(nav);
    const before = wrap.querySelector<HTMLButtonElement>('#before')!;
    const after = wrap.querySelector<HTMLButtonElement>('#after')!;
    const home = wrap.querySelector<LyraAppRailItem>('#nav-home')!;
    const action = wrap.querySelector<LyraAppRailItem>('#nav-action')!;
    const more = wrap.querySelector<LyraAppRailItem>('#nav-more')!;

    await focusByKeyboard(before);
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === home).to.equal(true);
    await sendKeys({ press: 'Enter' });
    expect(activated).to.deep.equal(['home']);

    // Disabled item is skipped cleanly during Tab traversal.
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === action).to.equal(true);
    await sendKeys({ press: ' ' });
    expect(activated).to.deep.equal(['home', 'action']);

    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === more).to.equal(true);
    await sendKeys({ press: 'Enter' });
    expect(activated).to.deep.equal(['home', 'action', 'more']);

    // Tab exits to #after, and Shift+Tab traverses backwards skipping the disabled item.
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === after).to.equal(true);
    await sendKeys({ press: 'Shift+Tab' });
    expect(document.activeElement === more).to.equal(true);
    await sendKeys({ press: 'Shift+Tab' });
    expect(document.activeElement === action).to.equal(true);
    await sendKeys({ press: 'Shift+Tab' });
    expect(document.activeElement === home).to.equal(true);
  });

  it('orders items right-to-left without overflow and preserves keyboard traversal and a11y under dir="rtl"', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 320px;">
        <lr-bottom-nav inline>
          <lr-app-rail-item id="rtl-home" href="#home" current><span slot="start">H</span>الرئيسية</lr-app-rail-item>
          <lr-app-rail-item id="rtl-search" href="#search"><span slot="start">S</span>بحث</lr-app-rail-item>
          <lr-app-rail-item id="rtl-inbox" href="#inbox"><span slot="start">I</span>الوارد<span slot="meta">5</span></lr-app-rail-item>
          <lr-app-rail-item id="rtl-more"><span slot="start">M</span>المزيد</lr-app-rail-item>
        </lr-bottom-nav>
      </div>
    `);
    const nav = wrap.querySelector<LyraBottomNav>('lr-bottom-nav')!;
    await settled(nav);

    expect(nav.scrollWidth).to.be.at.most(320);
    const items = itemsOf(nav);
    const rects = items.map((item) => part(item, 'base').getBoundingClientRect());
    for (let index = 0; index < rects.length; index++) {
      expect(rects[index]!.width).to.be.closeTo(80, 0.5);
      expect(rects[index]!.height).to.be.at.least(44);
      if (index > 0) {
        expect(rects[index - 1]!.left).to.be.greaterThan(rects[index]!.left);
      }
    }

    await focusByKeyboard(part(items[0]!, 'base'));
    expect(document.activeElement === items[0]).to.equal(true);
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === items[1]).to.equal(true);
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === items[2]).to.equal(true);
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === items[3]).to.equal(true);
    await expect(nav).to.be.accessible();
  });
});
