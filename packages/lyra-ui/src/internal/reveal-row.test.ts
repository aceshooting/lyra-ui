import { expect, fixture, html } from '@open-wc/testing';
import { revealInOwnScroller } from './reveal-row.js';

async function nested(style = '') {
  const outer = await fixture<HTMLElement>(html`
    <div style="block-size: 200px; overflow: auto; ${style}">
      <div style="block-size: 400px"></div>
      <div data-inner style="block-size: 100px; overflow: auto">
        <div style="block-size: 300px"></div>
        <div data-target style="block-size: 20px">Target</div>
        <div style="block-size: 300px"></div>
      </div>
      <div style="block-size: 400px"></div>
    </div>
  `);
  return { outer, inner: outer.querySelector<HTMLElement>('[data-inner]')!, target: outer.querySelector<HTMLElement>('[data-target]')! };
}

describe('revealInOwnScroller', () => {
  it('scrolls only the owned scrollport, never an outer scroller', async () => {
    const { outer, inner, target } = await nested();
    revealInOwnScroller(target);
    expect(outer.scrollTop).to.equal(0);
    expect(inner.scrollTop).to.equal(220);
    revealInOwnScroller(target, 'center');
    expect(inner.scrollTop).to.equal(260);
    revealInOwnScroller(target);
    expect(inner.scrollTop, 'an already visible target stays put').to.equal(260);
  });

  it('measures in layout pixels under a scaled ancestor', async () => {
    const { outer, inner, target } = await nested('transform: scale(0.5); transform-origin: 0 0');
    revealInOwnScroller(target);
    expect(outer.scrollTop).to.equal(0);
    expect(inner.scrollTop).to.equal(220);
  });

  it('falls back to a nearest reveal when nothing inside its tree scrolls', async () => {
    const outer = await fixture<HTMLElement>(html`<div><span data-target>Visible</span></div>`);
    const before = document.scrollingElement!.scrollTop;
    revealInOwnScroller(outer.querySelector('[data-target]')!);
    expect(document.scrollingElement!.scrollTop).to.equal(before);
  });

  it('independently scrolls distinct vertical and horizontal scrollers inside the same shadow tree', async () => {
    const outer = await fixture<HTMLElement>(html`
      <div style="inline-size: 200px; block-size: 200px; overflow: auto">
        <div style="inline-size: 1000px; block-size: 1000px">
          <div data-host></div>
        </div>
      </div>
    `);
    const host = outer.querySelector<HTMLElement>('[data-host]')!;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <div data-board style="display: flex; inline-size: 200px; overflow-x: auto; overflow-y: visible">
        <div style="flex: 0 0 250px; block-size: 100px"></div>
        <div style="flex: 0 0 250px; block-size: 100px"></div>
        <div data-column style="flex: 0 0 200px; block-size: 100px; overflow-y: auto; overflow-x: hidden">
          <div style="block-size: 300px"></div>
          <div data-card style="block-size: 20px">Card</div>
          <div style="block-size: 300px"></div>
        </div>
      </div>
    `;
    const board = shadow.querySelector<HTMLElement>('[data-board]')!;
    const column = shadow.querySelector<HTMLElement>('[data-column]')!;
    const card = shadow.querySelector<HTMLElement>('[data-card]')!;

    revealInOwnScroller(card);

    expect(outer.scrollLeft, 'outer scroller beyond shadow boundary stays untouched').to.equal(0);
    expect(outer.scrollTop, 'outer scroller beyond shadow boundary stays untouched').to.equal(0);
    expect(column.scrollTop, 'inner vertical scroller reveals the card vertically').to.equal(220);
    expect(board.scrollLeft, 'outer horizontal scroller reveals the column horizontally').to.equal(500);
  });

  it('issues a single scrollTo when the same element scrolls on both axes', async () => {
    const scroller = await fixture<HTMLElement>(html`
      <div style="inline-size: 120px; block-size: 100px; overflow: auto">
        <div style="position: relative; inline-size: 500px; block-size: 500px">
          <div data-target style="position: absolute; inset-inline-start: 300px; inset-block-start: 280px; inline-size: 40px; block-size: 20px"></div>
        </div>
      </div>
    `);
    const target = scroller.querySelector<HTMLElement>('[data-target]')!;
    const calls: ScrollToOptions[] = [];
    const origScrollTo = scroller.scrollTo.bind(scroller);
    scroller.scrollTo = ((options: ScrollToOptions) => {
      calls.push(options);
      origScrollTo(options);
    }) as typeof scroller.scrollTo;
    try {
      revealInOwnScroller(target);
      expect(calls.length).to.equal(1);
      expect(scroller.scrollLeft).to.be.greaterThan(0);
      expect(scroller.scrollTop).to.be.greaterThan(0);
    } finally {
      scroller.scrollTo = origScrollTo;
    }
  });

  it('uses knownScroller directly without calling getComputedStyle on ancestors', async () => {
    const { outer, inner, target } = await nested();
    const origGetComputedStyle = window.getComputedStyle;
    let styleReads = 0;
    window.getComputedStyle = function (...args: Parameters<typeof getComputedStyle>) {
      styleReads += 1;
      return Reflect.apply(origGetComputedStyle, this, args);
    };
    try {
      revealInOwnScroller(target, 'nearest', 'auto', inner);
      expect(styleReads).to.equal(0);
      expect(outer.scrollTop).to.equal(0);
      expect(inner.scrollTop).to.equal(220);
      revealInOwnScroller(target, 'center', 'auto', inner);
      expect(styleReads).to.equal(0);
      expect(inner.scrollTop).to.equal(260);
    } finally {
      window.getComputedStyle = origGetComputedStyle;
    }
  });

  it('falls back to ownedScrollers when knownScroller does not contain target', async () => {
    const { inner, target } = await nested();
    const unrelated = document.createElement('div');
    revealInOwnScroller(target, 'nearest', 'auto', unrelated);
    expect(inner.scrollTop).to.equal(220);
  });

  it('falls back to scrollIntoView when knownScroller does not overflow', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="overflow: auto"><span data-target>Visible</span></div>`);
    const target = scroller.querySelector('[data-target]')!;
    let scrolledIntoView = 0;
    const orig = target.scrollIntoView;
    target.scrollIntoView = () => { scrolledIntoView += 1; };
    try {
      revealInOwnScroller(target, 'nearest', 'auto', scroller);
      expect(scrolledIntoView).to.equal(1);
    } finally {
      target.scrollIntoView = orig;
    }
  });
});
