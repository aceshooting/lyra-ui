import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../test/wtr-media.js';
import '../lr-app-rail.js';
import '../lr-card.js';
import '../lr-carousel.js';
import '../lr-dashboard-grid.js';
import '../lr-dock-panel.js';
import '../lr-multi-split.js';
import '../lr-navigation-menu.js';
import '../lr-responsive-panel.js';
import '../lr-section-nav.js';
import '../lr-split-panel.js';
import '../lr-tab-group.js';
import '../lr-virtual-list.js';
import '../lr-widget.js';
import type { LyraCarousel } from '../lr-carousel.js';
import type { LyraDashboardGrid } from '../lr-dashboard-grid.js';
import type { LyraDockPanel } from '../lr-dock-panel.js';
import type { LyraMultiSplit } from '../lr-multi-split.js';
import type { LyraNavigationMenu } from '../lr-navigation-menu.js';
import type { LyraNavigationMenuItem } from '../lr-navigation-menu-item.js';
import type { LyraResponsivePanel } from '../lr-responsive-panel.js';
import type { LyraSplitPanel } from '../lr-split-panel.js';
import type { LyraTabGroup } from '../lr-tab-group.js';
import type { LyraVirtualList } from '../lr-virtual-list.js';
import type { LyraWidget } from '../lr-widget.js';

const press = (target: EventTarget, key: string): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
};
const pointer = (target: EventTarget, type: string, x: number, y: number, more: PointerEventInit = {}): void => {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, composed: true, cancelable: true, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y, ...more,
  }));
};
const part = (el: Element, name: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

describe('layout component names with a blank translation', () => {
  for (const [markup, key, landmark] of [
    ['<lr-section-nav selector="h2"></lr-section-nav>', 'navigation', '[part="base"]'],
    ['<lr-app-rail><a href="#a">A</a></lr-app-rail>', 'navigation', '[part="nav"]'],
    ['<lr-responsive-panel mode="overlay" open>Body</lr-responsive-panel>', 'responsivePanel', '[aria-modal], [role="dialog"], [part="base"]'],
  ] as const) {
    it(`${/<([\w-]+)/.exec(markup)![1]!} never shows the word "undefined" as its name`, async () => {
      const box = await fixture<HTMLElement>(html`<div .innerHTML=${markup}></div>`);
      const el = box.firstElementChild as HTMLElement & { updateComplete: Promise<unknown>; strings: Record<string, string> };
      el.strings = { [key]: ' ' };
      await el.updateComplete;
      const names = [...el.shadowRoot!.querySelectorAll(landmark)].map(node => (node.getAttribute('aria-label') ?? '').trim());
      expect(names.length > 0 && names.every(name => name === '')).to.equal(true);
      el.remove();
    });
  }
});

describe('layout components at the edges of an interaction', () => {
  it('lr-widget returns the page to its scroll position after fullscreen', async () => {
    const box = await fixture<HTMLElement>(html`<div><div style="block-size:3000px"></div><lr-widget label="Sales">Body</lr-widget></div>`);
    const widget = box.querySelector<LyraWidget>('lr-widget')!;
    window.scrollTo({ top: 400, behavior: 'instant' });
    try {
      widget.fullscreen = true;
      await widget.updateComplete;
      await nextFrame();
      window.scrollTo({ top: 0, behavior: 'instant' });
      widget.fullscreen = false;
      await widget.updateComplete;
      await waitUntil(() => Math.abs(window.scrollY - 400) < 2);
    } finally {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  });

  it('lr-carousel reports no corrected slide when another listener already moved on', async () => {
    const carousel = await fixture<LyraCarousel>(html`<lr-carousel style="inline-size:300px">
      <div>One</div><div>Two</div><div>Three</div><div>Four</div></lr-carousel>`);
    carousel.currentSlide = 3;
    await carousel.updateComplete;
    const seen: number[] = [];
    carousel.addEventListener('lr-slide-change', event => seen.push(event.detail.index));
    carousel.slidesPerPage = 3;
    await carousel.updateComplete;
    expect(carousel.currentSlide <= 3 && seen.every(index => index === carousel.currentSlide)).to.equal(true);
  });

  it('lr-carousel keeps a valid slide when the application removes the slides after the first', async () => {
    const carousel = await fixture<LyraCarousel>(html`<lr-carousel current-slide="2" style="inline-size:300px">
      <div>One</div><div aria-hidden="true">Two</div><div>Three</div></lr-carousel>`);
    carousel.currentSlide = 1;
    await carousel.updateComplete;
    carousel.replaceChildren(carousel.children[0]!);
    await waitUntil(() => carousel.currentSlide === 0);
    expect((carousel.children[0] as HTMLElement).inert).to.equal(false);
  });

  it('lr-dashboard-grid ignores a resize started while it is scaled to nothing', async () => {
    const grid = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid cells-resizable style="inline-size:600px;transform:scale(0)"
      .layout=${[{ cellId: 'a', x: 0, y: 0, w: 1, h: 1 }]}><div slot="a">A</div></lr-dashboard-grid>`);
    pointer(part(grid, 'resize-handle'), 'pointerdown', 0, 0);
    pointer(window, 'pointermove', 0, 0);
    await nextFrame();
    pointer(window, 'pointerup', 0, 0);
    await grid.updateComplete;
    expect(grid.layout.map(({ w, h }) => [w, h])).to.deep.equal([[1, 1]]);
  });

  it('lr-split-panel without any space answers no key, and reads a snap that is not text as none', async () => {
    const split = await fixture<LyraSplitPanel>(html`<lr-split-panel style="inline-size:0;block-size:100px">
      <div slot="start">One</div><div slot="end">Two</div></lr-split-panel>`);
    let resizes = 0;
    split.addEventListener('lr-resize', () => { resizes += 1; });
    press(part(split, 'divider'), 'ArrowRight');
    expect(resizes).to.equal(0);
    split.snap = 50 as unknown as string;
    split.style.inlineSize = '600px';
    await waitUntil(() => {
      press(part(split, 'divider'), 'ArrowRight');
      return resizes > 0;
    });
    expect(Number.isFinite(split.position)).to.equal(true);
  });

  it('lr-dock-panel at the bottom follows a vertical drag', async () => {
    const box = await fixture<HTMLElement>(html`<div style="inline-size:400px;block-size:600px">
      <lr-dock-panel placement="bottom" extent="200px" min-extent="50px" max-extent="500px">Body</lr-dock-panel></div>`);
    const panel = box.querySelector<LyraDockPanel>('lr-dock-panel')!;
    const handle = part(panel, 'handle');
    pointer(handle, 'pointerdown', 10, 300);
    pointer(handle, 'pointermove', 10, 260);
    pointer(handle, 'pointerup', 10, 260);
    await panel.updateComplete;
    expect(Number.parseFloat(panel.extent) > 200).to.equal(true);
  });

  it('lr-multi-split drawer opens from a focused drawing and closes again', async () => {
    const box = await fixture<HTMLElement>(html`<div><svg tabindex="0" width="10" height="10"><rect width="10" height="10"></rect></svg>
      <lr-multi-split collapse="start" style="inline-size:300px;block-size:200px">
        <div><button>Drawer action</button></div><div>Content</div></lr-multi-split></div>`);
    const split = box.querySelector<LyraMultiSplit>('lr-multi-split')!;
    await waitUntil(() => split.collapseState === 'floating');
    box.querySelector('svg')!.focus();
    split.expandPane();
    await split.updateComplete;
    expect(split.open).to.equal(true);
    split.collapsePane({ returnFocusTo: null });
    await split.updateComplete;
    expect(split.open).to.equal(false);
  });

  it('lr-card lets a right click pass without following its link', async () => {
    const card = await fixture<HTMLElement>(html`<lr-card href="#card-edge"><span>Body</span></lr-card>`);
    let clicks = 0;
    card.addEventListener('auxclick', () => { clicks += 1; });
    card.querySelector('span')!.dispatchEvent(new MouseEvent('auxclick', { button: 2, bubbles: true, composed: true, cancelable: true }));
    expect([clicks, location.hash === '#card-edge']).to.deep.equal([1, false]);
  });

  it('lr-responsive-panel keeps an explicit mode when the window resizes in the same task', async () => {
    const panel = await fixture<LyraResponsivePanel>(html`<lr-responsive-panel mode="auto" overlay-breakpoint="50vw" label="Tools"
      style="inline-size:300px">Body</lr-responsive-panel>`);
    await nextFrame();
    panel.mode = 'overlay';
    window.dispatchEvent(new Event('resize'));
    await panel.updateComplete;
    await nextFrame();
    expect(panel.mode).to.equal('overlay');
  });

  it('lr-app-rail publishes its block size as footprint in vertical writing', async () => {
    const box = await fixture<HTMLElement>(html`<div style="writing-mode:vertical-rl"><lr-app-rail publish-footprint label="Main">
      <a href="#a">A</a></lr-app-rail></div>`);
    await waitUntil(() => box.style.getPropertyValue('--lr-app-rail-inline-footprint') !== '');
    expect(Number.parseFloat(box.style.getPropertyValue('--lr-app-rail-inline-footprint')) > 0).to.equal(true);
  });

  it('lr-tab-group ends on the last of two selections made in the same task', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group style="inline-size:120px">
      <lr-tab panel="a">Alpha tab</lr-tab><lr-tab panel="b">Beta tab</lr-tab><lr-tab panel="c">Gamma tab</lr-tab>
      <lr-tab-panel name="a">A</lr-tab-panel><lr-tab-panel name="b">B</lr-tab-panel><lr-tab-panel name="c">C</lr-tab-panel></lr-tab-group>`);
    group.show('c');
    group.active = 'a';
    await group.updateComplete;
    expect(group.shadowRoot!.querySelector('[part="tab"][aria-selected="true"]')!.getAttribute('data-slot')).to.equal('a');
  });

  it('lr-virtual-list shows rows although groups, keys and lookups are unreadable', async () => {
    const list = await fixture<LyraVirtualList>(html`<lr-virtual-list style="--lr-virtual-list-height:160px"
      .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list>`);
    list.keyFunction = (() => ({})) as unknown as typeof list.keyFunction;
    list.items = ['a', 'b', 'c'];
    await list.updateComplete;
    const shown = (text: string): boolean => (list.shadowRoot!.textContent + list.textContent!).includes(text);
    await waitUntil(() => shown('c'));
    const { proxy, revoke } = Proxy.revocable([{ key: 'g', label: 'G', startIndex: 0 }], {});
    list.groups = [{ key: 'g', label: 'G', startIndex: 0 }];
    revoke();
    list.groups = proxy;
    list.items = ['d', 'e'];
    await list.updateComplete;
    await waitUntil(() => shown('d'));
    expect(shown('c')).to.equal(false);
  });
});

describe('lr-navigation-menu while the pointer and the keyboard disagree', () => {
  const setup = async (): Promise<{ menu: LyraNavigationMenu; items: LyraNavigationMenuItem[]; base: (index: number) => HTMLElement }> => {
    const menu = await fixture<LyraNavigationMenu>(html`<lr-navigation-menu label="Main" show-delay="30" hide-delay="30" skip-delay="0">
      <lr-navigation-menu-item>One<div slot="panel"><a href="#a">A link</a></div></lr-navigation-menu-item>
      <lr-navigation-menu-item>Two<div slot="panel"><a href="#b">B link that is longer</a></div></lr-navigation-menu-item>
      <lr-navigation-menu-item href="#c">Three</lr-navigation-menu-item></lr-navigation-menu>`);
    const items = [...menu.querySelectorAll<LyraNavigationMenuItem>('lr-navigation-menu-item')];
    await Promise.all(items.map(item => item.updateComplete));
    await waitUntil(() => part(items[0]!, 'base') !== null);
    return { menu, items, base: index => part(items[index]!, 'base') };
  };

  it('keeps a hovered panel open on leave once a click has pinned it', async () => {
    const { items, base } = await setup();
    pointer(base(0), 'pointerover', 5, 5);
    await waitUntil(() => items[0]!.open);
    base(0).click();
    pointer(base(0), 'pointerout', 5, 5, { relatedTarget: document.body });
    pointer(base(1), 'pointerover', 5, 5);
    await waitUntil(() => items[1]!.open);
    expect(items[0]!.open).to.equal(false);
  });

  it('opens nothing for a hovered item that the application removes before the delay ends', async () => {
    const { items, base } = await setup();
    pointer(base(0), 'pointerover', 5, 5);
    items[0]!.remove();
    pointer(base(1), 'pointerover', 5, 5);
    await waitUntil(() => items[1]!.open);
    expect(items[0]!.open).to.equal(false);
  });

  it('does not move on from an item that was hidden in the same task', async () => {
    const { items, base } = await setup();
    base(0).focus();
    items[0]!.hidden = true;
    press(base(0), 'ArrowRight');
    await items[0]!.updateComplete;
    expect(items[1]!.open).to.equal(false);
  });

  it('switches panels without animation under reduced motion', async () => {
    await setReducedMotion('reduce');
    try {
      const { items, base } = await setup();
      base(0).click();
      await waitUntil(() => items[0]!.open);
      await nextFrame();
      pointer(base(1), 'pointerover', 5, 5);
      await waitUntil(() => items[1]!.open && !items[0]!.open);
      expect(part(items[1]!, 'panel').getAnimations({ subtree: true }).filter(({ playState }) => playState === 'running').length).to.equal(0);
    } finally {
      await setReducedMotion('no-preference');
    }
  });
});
