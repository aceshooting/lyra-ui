import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../lr-app-rail.js';
import '../lr-app-rail-group.js';
import '../lr-app-rail-item.js';
import '../lr-carousel.js';
import '../lr-drilldown-panel.js';
import '../lr-filter-bar.js';
import '../lr-menu.js';
import '../lr-menu-item.js';
import '../lr-menubar.js';
import '../lr-menubar-item.js';
import '../lr-multi-split.js';
import '../lr-navigation-menu.js';
import '../lr-navigation-menu-item.js';
import '../lr-reorder-item.js';
import '../lr-reorder-list.js';
import '../lr-step.js';
import '../lr-stepper.js';
import '../lr-tab-group.js';
import type { LyraAppRailItem } from '../lr-app-rail-item.js';
import type { LyraCarousel } from '../lr-carousel.js';
import type { LyraDrilldownPanel } from '../lr-drilldown-panel.js';
import type { LyraFilterBar } from '../lr-filter-bar.js';
import type { LyraMenuItem } from '../lr-menu-item.js';
import type { LyraMenubar } from '../lr-menubar.js';
import type { LyraMenubarItem } from '../lr-menubar-item.js';
import type { LyraMultiSplit } from '../lr-multi-split.js';
import type { LyraNavigationMenu } from '../lr-navigation-menu.js';
import type { LyraNavigationMenuItem } from '../lr-navigation-menu-item.js';
import type { LyraReorderList } from '../lr-reorder-list.js';
import type { LyraStepper } from '../lr-stepper.js';
import type { LyraTabGroup } from '../lr-tab-group.js';

const part = (el: Element, name: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
const press = (target: EventTarget, key: string, more: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...more }));
};

describe('lr-menu-item whose submenu is replaced by a listener', () => {
  for (const [type, open] of [['lr-show', true], ['lr-hide', false]] as const) {
    it(`follows the new submenu when ${type} replaces the old one`, async () => {
      const menu = await fixture<HTMLElement>(html`<lr-menu label="Main"><lr-menu-item>More
        <lr-menu slot="submenu" label="Old"><lr-menu-item>Old entry</lr-menu-item></lr-menu></lr-menu-item></lr-menu>`);
      const item = menu.querySelector<LyraMenuItem>('lr-menu-item')!;
      await item.updateComplete;
      const old = item.querySelector('lr-menu')!;
      if (!open) await item.openSubmenu();
      const next = document.createElement('lr-menu');
      next.slot = 'submenu';
      next.append(Object.assign(document.createElement('lr-menu-item'), { textContent: 'New entry' }));
      item.addEventListener(type, () => queueMicrotask(() => old.replaceWith(next)), { once: true });
      await (open ? item.openSubmenu() : item.closeSubmenu());
      await waitUntil(() => next.isConnected);
      await nextFrame();
      await item.updateComplete;
      expect(part(item, 'base').getAttribute('aria-expanded') ?? item.getAttribute('aria-expanded')).to.equal('false');
      await item.openSubmenu();
      await waitUntil(() => part(next, 'list').getBoundingClientRect().height > 0);
      expect(old.isConnected).to.equal(false);
    });
  }
});

describe('lr-menubar whose open menu loses its title', () => {
  const setup = async (): Promise<{ bar: LyraMenubar; items: LyraMenubarItem[] }> => {
    const bar = await fixture<LyraMenubar>(html`<lr-menubar label="App">
      <lr-menubar-item>File<lr-menu slot="menu" label="File"><lr-menu-item>New</lr-menu-item></lr-menu></lr-menubar-item>
      <lr-menubar-item>Edit<lr-menu slot="menu" label="Edit"><lr-menu-item>Undo</lr-menu-item></lr-menu></lr-menubar-item></lr-menubar>`);
    const items = [...bar.querySelectorAll<LyraMenubarItem>('lr-menubar-item')];
    await waitUntil(() => items[0]!.hasMenu && items[0]!.tabIndex === 0);
    items[0]!.focus();
    press(items[0]!, 'ArrowDown');
    await waitUntil(() => items[0]!.getAttribute('aria-expanded') === 'true');
    return { bar, items };
  };
  for (const [name, change] of [
    ['is assigned to another slot', (item: LyraMenubarItem) => { item.slot = 'elsewhere'; }],
    ['is hidden', (item: LyraMenubarItem) => { item.hidden = true; }],
    ['loses its menu', (item: LyraMenubarItem) => { item.querySelector('lr-menu')!.remove(); }],
  ] as const) {
    it(`closes when the title ${name}`, async () => {
      const { items } = await setup();
      change(items[0]!);
      await waitUntil(() => items[0]!.getAttribute('aria-expanded') !== 'true');
      expect(items[1]!.getAttribute('aria-expanded')).to.not.equal('true');
    });
  }

  it('moves nowhere when every title is disabled in the task of the key', async () => {
    const { items } = await setup();
    for (const item of items) item.disabled = true;
    press(items[0]!, 'ArrowRight');
    await Promise.all(items.map(item => item.updateComplete));
    expect(items.map(item => item.getAttribute('aria-expanded') === 'true')).to.deep.equal([false, false]);
  });
});

describe('layout components changed by a listener or in the task of the interaction', () => {
  it('lr-drilldown-panel shows its empty state when the category listener clears the path', async () => {
    const panel = await fixture<LyraDrilldownPanel>(html`<lr-drilldown-panel .path=${[{
      nodeId: 'a', label: 'A', documents: [{ documentId: 'd', name: 'D' }], entities: [{ entityId: 'e', label: 'E', type: 'place' }],
    }]}></lr-drilldown-panel>`);
    await panel.updateComplete;
    const tabs = panel.shadowRoot!.querySelector<LyraTabGroup>('lr-tab-group')!;
    await tabs.updateComplete;
    panel.addEventListener('lr-drilldown-category-change', () => { panel.path = []; });
    [...tabs.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"]')].at(-1)!.click();
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelectorAll('lr-tab-group').length).to.equal(0);
  });

  it('lr-reorder-list completes a move whose listener moves the list elsewhere, and drops one that removes it', async () => {
    const list = await fixture<LyraReorderList>(html`<lr-reorder-list label="Order">
      <lr-reorder-item value="a">A</lr-reorder-item><lr-reorder-item value="b">B</lr-reorder-item></lr-reorder-list>`);
    await nextFrame();
    const parent = list.parentElement!;
    const order = (): (string | null)[] => [...list.children].map(item => item.getAttribute('value'));
    list.addEventListener('lr-reorder-request', () => parent.append(list), { once: true });
    press(list.children[0]!, 'ArrowDown', { ctrlKey: true });
    await list.updateComplete;
    expect(order()).to.deep.equal(['b', 'a']);
    list.addEventListener('lr-reorder-request', () => list.remove(), { once: true });
    press(list.children[0]!, 'ArrowDown', { ctrlKey: true });
    await list.updateComplete;
    expect(order()).to.deep.equal(['b', 'a']);
  });

  it('lr-carousel reports no correction for a slide a listener has already replaced', async () => {
    const carousel = await fixture<LyraCarousel>(html`<lr-carousel slides-per-page="2" style="inline-size:300px">
      <div>One</div><div>Two</div><div>Three</div><div>Four</div></lr-carousel>`);
    carousel.currentSlide = 2;
    await carousel.updateComplete;
    const seen: number[] = [];
    carousel.addEventListener('lr-slide-change', event => seen.push(event.detail.index));
    carousel.slidesPerPage = 4;
    void carousel.updateComplete.then(() => { carousel.currentSlide = 0; });
    await carousel.updateComplete;
    await nextFrame();
    expect(seen.every(index => index === 0)).to.equal(true);
  });

  it('lr-stepper lets focus go when its only step is disabled', async () => {
    const stepper = await fixture<LyraStepper>(html`<lr-stepper><lr-step name="a">A</lr-step></lr-stepper>`);
    const step = stepper.querySelector('lr-step')!;
    await step.updateComplete;
    step.focus();
    step.disabled = true;
    await step.updateComplete;
    await stepper.updateComplete;
    expect(step.shadowRoot!.querySelectorAll('button:not(:disabled)').length).to.equal(0);
  });

  it('lr-multi-split gives a folded panel its space back when another panel loses its id', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split style="inline-size:600px;block-size:200px">
      <div panel-id="a">One</div><div panel-id="b">Two</div><div panel-id="c">Three</div></lr-multi-split>`);
    await split.updateComplete;
    const width = (): number => split.children[1]!.getBoundingClientRect().width;
    const open = width();
    split.collapsedPanels = ['b'];
    await split.updateComplete;
    await waitUntil(() => width() < open / 2);
    split.children[0]!.removeAttribute('panel-id');
    split.requestUpdate();
    await split.updateComplete;
    await waitUntil(() => width() > open / 2);
    expect(split.sizes.every(size => size > 0)).to.equal(true);
  });

  it('lr-filter-bar renders a combobox filter without options and one renamed while the bar is away', async () => {
    const bar = await fixture<LyraFilterBar>(html`<lr-filter-bar label="Filters"
      .filters=${[{ filterId: 'a', label: 'City', type: 'combobox' }] as unknown as LyraFilterBar['filters']}></lr-filter-bar>`);
    expect(bar.shadowRoot!.querySelectorAll('lr-combobox lr-option').length).to.equal(0);
    const parent = bar.parentElement!;
    bar.remove();
    bar.filters = [{ filterId: 'b', label: 'Name', type: 'text' }];
    parent.append(bar);
    await bar.updateComplete;
    expect(bar.shadowRoot!.querySelectorAll('[data-filter-id="b"]').length > 0).to.equal(true);
  });

  it('lr-app-rail-item keeps nested items of a group with that group and ignores other added content', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item expanded>Parent
      <div slot="children"><lr-app-rail-group heading="Group"><lr-app-rail-item href="#x">X</lr-app-rail-item></lr-app-rail-group>
        <lr-app-rail-item href="#y">Y</lr-app-rail-item></div></lr-app-rail-item>`);
    const nested = item.querySelectorAll<LyraAppRailItem>('lr-app-rail-item');
    item.setAttribute('icon-only', '');
    await item.updateComplete;
    expect([...nested].map(child => child.hasAttribute('icon-only'))).to.deep.equal([false, true]);
    const holder = item.querySelector('div')!;
    const wrapper = document.createElement('section');
    wrapper.innerHTML = '<lr-app-rail-item href="#z">Z</lr-app-rail-item>';
    holder.append('text', document.createElement('span'), wrapper);
    await waitUntil(() => wrapper.firstElementChild!.hasAttribute('icon-only'));
  });
});

describe('lr-navigation-menu hover beside an open panel', () => {
  const setup = async (): Promise<{ items: LyraNavigationMenuItem[]; over: (index: number) => void; out: (index: number) => void }> => {
    const menu = await fixture<LyraNavigationMenu>(html`<lr-navigation-menu label="Main" show-delay="20" hide-delay="20" skip-delay="0">
      <lr-navigation-menu-item>One<div slot="panel"><a href="#a">A link</a></div></lr-navigation-menu-item>
      <lr-navigation-menu-item>Two<div slot="panel"><a href="#b">B link</a></div></lr-navigation-menu-item></lr-navigation-menu>`);
    const items = [...menu.querySelectorAll<LyraNavigationMenuItem>('lr-navigation-menu-item')];
    await Promise.all(items.map(item => item.updateComplete));
    const send = (type: string, index: number): void => {
      part(items[index]!, 'base').dispatchEvent(new PointerEvent(type, {
        bubbles: true, composed: true, pointerType: 'mouse', ...(type === 'pointerout' ? { relatedTarget: document.body } : {}),
      }));
    };
    return { items, over: index => send('pointerover', index), out: index => send('pointerout', index) };
  };

  it('stays with the panel that holds focus', async () => {
    const { items, over } = await setup();
    part(items[0]!, 'base').click();
    await waitUntil(() => items[0]!.open);
    await nextFrame();
    items[0]!.querySelector('a')!.focus();
    over(1);
    await aTimeout(60);
    expect(items.map(item => item.open)).to.deep.equal([true, false]);
  });

  it('does not close the panel opened by a click while the hovered one was about to close', async () => {
    const { items, over, out } = await setup();
    over(0);
    await waitUntil(() => items[0]!.open);
    out(0);
    part(items[1]!, 'base').click();
    await aTimeout(60);
    expect(items.map(item => item.open)).to.deep.equal([false, true]);
  });

  it('keeps a hovered panel after leaving once the keyboard entered it', async () => {
    const { items, over, out } = await setup();
    over(0);
    await waitUntil(() => items[0]!.open);
    press(part(items[0]!, 'base'), 'ArrowDown');
    await waitUntil(() => document.activeElement === items[0]!.querySelector('a'));
    out(0);
    await aTimeout(60);
    expect(items[0]!.open).to.equal(true);
  });
});
