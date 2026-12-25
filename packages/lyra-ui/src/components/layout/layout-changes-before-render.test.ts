import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import '../lr-app-rail-group.js';
import '../lr-card.js';
import '../lr-carousel.js';
import '../lr-multi-split.js';
import '../lr-navigation-menu.js';
import '../lr-stepper.js';
import '../lr-virtual-list.js';
import '../lr-widget.js';
import { LyraAppRailItem } from './app-rail/app-rail-item.class.js';
import type { LyraAppRailGroup } from '../lr-app-rail-group.js';
import type { LyraCard } from '../lr-card.js';
import type { LyraCarousel } from '../lr-carousel.js';
import type { LyraMultiSplit } from '../lr-multi-split.js';
import type { LyraNavigationMenu } from '../lr-navigation-menu.js';
import type { LyraStepper } from '../lr-stepper.js';
import type { LyraVirtualList } from '../lr-virtual-list.js';
import type { LyraWidget } from '../lr-widget.js';

const press = (target: EventTarget, key: string): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
};
const otherDocument = (): Document => document.implementation.createHTMLDocument('other');

describe('layout components changed again before their next render', () => {
  it('lr-multi-split accepts a collapse while it is out of the document', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-multi-split collapse="start" style="inline-size:900px;block-size:120px">
      <div>One</div><div>Two</div></lr-multi-split></div>`);
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    await waitUntil(() => split.collapseState === 'wide');
    split.remove();
    split.collapsePane();
    split.collapseState = 'rail';
    wrapper.append(split);
    await split.updateComplete;
    expect(split.collapseState).to.equal('rail');
  });

  it('lr-multi-split releases a panel that another split takes while its own update is pending', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-multi-split style="inline-size:600px;block-size:120px">
      <div>One</div><div>Two</div><div id="moved">Three</div></lr-multi-split></div>`);
    const first = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    const second = document.createElement('lr-multi-split') as LyraMultiSplit;
    first.sizes = [20, 30, 50];
    second.append(document.createElement('div'), wrapper.querySelector('#moved')!);
    wrapper.append(second);
    await first.updateComplete;
    await second.updateComplete;
    await waitUntil(() => first.shadowRoot!.querySelectorAll('[part="divider"]').length === 1);
    expect(second.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(1);
  });

  it('lr-multi-split keeps finite sizes when an arrow key follows cleared sizes', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split style="inline-size:600px;block-size:120px">
      <div>One</div><div>Two</div></lr-multi-split>`);
    const seen: number[] = [];
    for (const type of ['lr-multi-split-resize', 'lr-resize', 'lr-reposition']) {
      split.addEventListener(type, event => seen.push(...((event as CustomEvent<{ sizes?: number[] }>).detail?.sizes ?? [])));
    }
    const divider = split.shadowRoot!.querySelector('[part="divider"]')!;
    split.sizes = [];
    press(divider, 'ArrowRight');
    expect([...seen, ...split.sizes].filter(size => !Number.isFinite(size))).to.deep.equal([]);
    await split.updateComplete;
    expect(split.sizes.every(Number.isFinite)).to.equal(true);
  });

  it('lr-virtual-list can move after a row failed to render', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-virtual-list style="--lr-virtual-list-height:160px"
      .items=${['a', 'b']} .keyFunction=${(item: unknown) => String(item)}
      .renderItem=${(item: unknown) => html`<span>${String(item)}</span>`}></lr-virtual-list></div>`);
    const list = wrapper.querySelector<LyraVirtualList>('lr-virtual-list')!;
    const renderItem = list.renderItem;
    list.renderItem = ((item: unknown) => {
      if (item === 'broken') throw new Error('row failed');
      return html`<span>${String(item)}</span>`;
    }) as typeof renderItem;
    // The move starts another update, for which Lit rejects once more with the row's error. The test
    // runner reports that on the console; every other message still fails the test.
    const reportError = console.error;
    console.error = (...args: unknown[]): void => {
      if (!/in a Promise outside a test|row failed/.test(String(args[0]))) reportError(...args);
    };
    list.items = ['broken', 'a', 'b'];
    try {
      expect(await list.updateComplete.then(() => 'rendered', (error: Error) => error.message)).to.equal('row failed');
      wrapper.prepend(list);
      list.renderItem = renderItem;
      await list.updateComplete;
      await waitUntil(() => list.textContent!.includes('broken') || list.shadowRoot!.textContent!.includes('broken'));
    } finally {
      // The browser reports a rejection only after the task that caused it.
      await nextFrame();
      await nextFrame();
      console.error = reportError;
    }
  });

  it('lr-app-rail-group forwards click and blur to the host before its first connection', () => {
    const group = document.createElement('lr-app-rail-group') as LyraAppRailGroup;
    group.collapsible = true;
    let clicks = 0;
    group.addEventListener('click', () => { clicks += 1; });
    group.click();
    group.blur();
    expect(clicks).to.equal(1);
  });

  it('lr-card lets a content click through while a re-enabled link is not rendered yet', async () => {
    const card = await fixture<LyraCard>(html`<lr-card href="#card-target" disabled><span>Body</span></lr-card>`);
    let clicks = 0;
    card.addEventListener('click', () => { clicks += 1; });
    card.disabled = false;
    card.querySelector('span')!.click();
    expect(clicks).to.equal(1);
  });

  it('lr-card activates its link in a document without a window', async () => {
    const card = await fixture<LyraCard>(html`<lr-card href="#card-target"><span>Body</span></lr-card>`);
    otherDocument().body.append(card);
    await card.updateComplete;
    let activations = 0;
    card.shadowRoot!.querySelector('a[part~="base"]')!.addEventListener('click', event => {
      event.preventDefault();
      activations += 1;
    });
    card.querySelector('span')!.click();
    expect(activations).to.equal(1);
    card.remove();
  });

  it('lr-app-rail-item upgraded around a focused nested link stays usable', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><late-rail-item icon-only>Section
      <a slot="children" href="#nested">Nested</a></late-rail-item></div>`);
    await focusByKeyboard(wrapper.querySelector('a')!);
    customElements.define('late-rail-item', class extends LyraAppRailItem {});
    const item = wrapper.querySelector<LyraAppRailItem>('late-rail-item')!;
    await item.updateComplete;
    expect(item.shadowRoot!.querySelectorAll('[part="base"]').length).to.equal(1);
    expect(document.activeElement !== document.body).to.equal(true);
  });

  const steps = Array.from({ length: 8 }, (_, i) => ({ stepId: `s${i}`, label: `Step ${i}`, state: 'pending' as const }));
  const narrowStepper = async (style: string): Promise<LyraStepper> => {
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size:300px"><lr-stepper orientation="auto"
      style=${style} .steps=${steps}></lr-stepper></div>`);
    const stepper = wrapper.querySelector<LyraStepper>('lr-stepper')!;
    await waitUntil(() => stepper.getAttribute('data-effective-orientation') === 'vertical');
    return stepper;
  };

  it('lr-stepper stacks in a narrow box even with a zero font size', async () => {
    const stepper = await narrowStepper('font-size:0');
    expect(stepper.shadowRoot!.querySelectorAll('[part="step"]').length).to.equal(8);
  });

  it('lr-stepper takes new steps in a document without a window', async () => {
    const stepper = await narrowStepper('');
    otherDocument().body.append(stepper);
    stepper.steps = steps.slice(0, 3);
    await stepper.updateComplete;
    expect(stepper.shadowRoot!.querySelectorAll('[part="step"]').length).to.equal(3);
    stepper.remove();
  });

  it('lr-widget ignores Escape once the application has left fullscreen', async () => {
    const widget = await fixture<LyraWidget>(html`<lr-widget label="Sales" fullscreen>Body</lr-widget>`);
    await nextFrame();
    const events: string[] = [];
    for (const type of ['lr-fullscreen-request', 'lr-fullscreen-change']) widget.addEventListener(type, () => events.push(type));
    widget.fullscreen = false;
    press(widget.shadowRoot!.querySelector('[part="base"]') ?? widget, 'Escape');
    await widget.updateComplete;
    expect(events).to.deep.equal([]);
  });

  it('lr-navigation-menu keeps primary clicks working beside an item that is not defined', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><iframe title="Other page"></iframe>
      <lr-navigation-menu label="Main"></lr-navigation-menu></div>`);
    const page = wrapper.querySelector('iframe')!.contentDocument!;
    const menu = wrapper.querySelector<LyraNavigationMenu>('lr-navigation-menu')!;
    const item = page.createElement('lr-navigation-menu-item');
    item.innerHTML = '<a href="#docs">Docs</a>';
    page.body.append(menu);
    menu.append(item);
    await menu.updateComplete;
    const errors: string[] = [];
    const onError = (event: ErrorEvent): void => { event.preventDefault(); errors.push(event.message); };
    page.defaultView!.addEventListener('error', onError);
    window.addEventListener('error', onError);
    try {
      item.querySelector('a')!.click();
    } finally {
      window.removeEventListener('error', onError);
    }
    expect(errors).to.deep.equal([]);
  });

  it('lr-carousel restores its slides when a focus listener removes it during a slide change', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-carousel style="inline-size:300px">
      <div><button>First</button></div><div>Second</div></lr-carousel></div>`);
    const carousel = wrapper.querySelector<LyraCarousel>('lr-carousel')!;
    const slides = [...carousel.children] as HTMLElement[];
    await focusByKeyboard(carousel.querySelector('button')!);
    carousel.addEventListener('focusout', () => carousel.remove(), { once: true });
    carousel.currentSlide = 1;
    await carousel.updateComplete;
    expect(carousel.isConnected).to.equal(false);
    wrapper.append(carousel);
    await carousel.updateComplete;
    expect(slides.map(slide => slide.inert)).to.deep.equal([true, false]);
  });
});
