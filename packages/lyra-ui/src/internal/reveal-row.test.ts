import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import {
  detectBoundedViewport,
  hasExternalHostBlockSize,
  revealInKnownScrollers,
  revealInOwnScroller,
  revealRow,
} from './reveal-row.js';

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

  it('uses distinct { horizontal, vertical } knownScrollers without calling getComputedStyle', async () => {
    const outer = await fixture<HTMLElement>(html`
      <div data-v style="inline-size: 200px; block-size: 100px; overflow-y: auto">
        <div style="block-size: 260px"></div>
        <div data-h style="inline-size: 160px; overflow-x: auto; overflow-y: hidden">
          <div style="display: flex; inline-size: 500px">
            <div style="flex: 0 0 300px; block-size: 20px"></div>
            <div data-target style="flex: 0 0 40px; block-size: 20px">Item</div>
          </div>
        </div>
        <div style="block-size: 260px"></div>
      </div>
    `);
    const h = outer.querySelector<HTMLElement>('[data-h]')!;
    const target = outer.querySelector<HTMLElement>('[data-target]')!;
    const origGetComputedStyle = window.getComputedStyle;
    let styleReads = 0;
    window.getComputedStyle = function (...args: Parameters<typeof getComputedStyle>) {
      styleReads += 1;
      return Reflect.apply(origGetComputedStyle, this, args);
    };
    try {
      revealInOwnScroller(target, 'nearest', 'auto', { horizontal: h, vertical: outer });
      expect(styleReads).to.equal(0);
      expect(h.scrollLeft).to.be.greaterThan(0);
      expect(outer.scrollTop).to.be.greaterThan(0);
    } finally {
      window.getComputedStyle = origGetComputedStyle;
    }
  });

  it('falls back to ownedScrollers when neither { horizontal, vertical } scroller contains target', async () => {
    const { inner, target } = await nested();
    const unrelated = document.createElement('div');
    revealInOwnScroller(target, 'nearest', 'auto', { horizontal: unrelated, vertical: unrelated });
    expect(inner.scrollTop).to.equal(220);
  });

  it('writes scrollLeft/scrollTop directly via revealInKnownScrollers without getComputedStyle', async () => {
    const outer = await fixture<HTMLElement>(html`
      <div data-v style="inline-size: 200px; block-size: 100px; overflow-y: auto">
        <div style="block-size: 260px"></div>
        <div data-h style="inline-size: 160px; overflow-x: auto; overflow-y: hidden">
          <div style="display: flex; inline-size: 500px">
            <div style="flex: 0 0 300px; block-size: 20px"></div>
            <div data-target style="flex: 0 0 40px; block-size: 20px">Item</div>
          </div>
        </div>
        <div style="block-size: 260px"></div>
      </div>
    `);
    const h = outer.querySelector<HTMLElement>('[data-h]')!;
    const target = outer.querySelector<HTMLElement>('[data-target]')!;
    const origGetComputedStyle = window.getComputedStyle;
    let styleReads = 0;
    window.getComputedStyle = function (...args: Parameters<typeof getComputedStyle>) {
      styleReads += 1;
      return Reflect.apply(origGetComputedStyle, this, args);
    };
    try {
      revealInKnownScrollers(target, null);
      revealInKnownScrollers(target, document.createElement('div'));
      revealInKnownScrollers(target, { horizontal: h, vertical: outer });
      expect(styleReads).to.equal(0);
      expect(h.scrollLeft).to.be.greaterThan(0);
      expect(outer.scrollTop).to.be.greaterThan(0);
    } finally {
      window.getComputedStyle = origGetComputedStyle;
    }
  });
});

describe('detectBoundedViewport and hasExternalHostBlockSize', () => {
  it('detects max-height prop, CSS custom property, base max-block-size, host height/max-height, host overflow, and scrolling ancestor', async () => {
    const detached = document.createElement('div');
    expect(hasExternalHostBlockSize(detached)).to.equal(false);
    expect(detectBoundedViewport(detached, null, false, '--lr-test-max-height').bounded).to.equal(false);

    const uncapped = await fixture<HTMLElement>(html`<div></div>`);
    expect(hasExternalHostBlockSize(uncapped)).to.equal(false);
    expect(detectBoundedViewport(uncapped, null, false, '--lr-test-max-height').bounded).to.equal(false);
    expect(detectBoundedViewport(uncapped, null, true, '--lr-test-max-height')).to.deep.equal({
      bounded: true,
      hostHeightBounded: false,
      hostMaxBounded: false,
      scroller: undefined,
    });

    const cssVarWrap = await fixture<HTMLElement>(html`<div style="--lr-test-max-height: 240px"><div data-host></div></div>`);
    const cssVarHost = cssVarWrap.querySelector<HTMLElement>('[data-host]')!;
    expect(detectBoundedViewport(cssVarHost, null, false, '--lr-test-max-height').bounded).to.equal(true);

    const baseCapHost = await fixture<HTMLElement>(html`<div><div data-base style="max-block-size: 180px"></div></div>`);
    const baseEl = baseCapHost.querySelector<HTMLElement>('[data-base]')!;
    const baseResult = detectBoundedViewport(baseCapHost, baseEl, false, '--lr-test-max-height');
    expect(baseResult.bounded).to.equal(true);
    expect(baseResult.scroller === baseEl).to.equal(true);

    const inlineHeight = await fixture<HTMLElement>(html`<div style="height: 240px"></div>`);
    expect(hasExternalHostBlockSize(inlineHeight)).to.equal(false);
    expect(detectBoundedViewport(inlineHeight, null, false, '--lr-test-max-height')).to.deep.equal({
      bounded: true,
      hostHeightBounded: true,
      hostMaxBounded: false,
      scroller: undefined,
    });

    const maxHeightOnly = await fixture<HTMLElement>(html`<div style="max-height: 240px"></div>`);
    expect(detectBoundedViewport(maxHeightOnly, null, false, '--lr-test-max-height')).to.deep.equal({
      bounded: true,
      hostHeightBounded: false,
      hostMaxBounded: true,
      scroller: undefined,
    });

    const scrollableHost = await fixture<HTMLElement>(html`<div style="height: 240px; overflow-y: auto"></div>`);
    const scrollableResult = detectBoundedViewport(scrollableHost, null, false, '--lr-test-max-height');
    expect(scrollableResult.bounded).to.equal(true);
    expect(scrollableResult.hostHeightBounded).to.equal(false);
    expect(scrollableResult.hostMaxBounded).to.equal(false);
    expect(scrollableResult.scroller === scrollableHost).to.equal(true);

    const externalCssWrap = await fixture<HTMLElement>(html`
      <div>
        <style>.ext-fixed-h { display: block; height: 220px; }</style>
        <div class="ext-fixed-h"></div>
      </div>
    `);
    const extHost = externalCssWrap.querySelector<HTMLElement>('.ext-fixed-h')!;
    expect(hasExternalHostBlockSize(extHost)).to.equal(true);
    expect(detectBoundedViewport(extHost, null, false, '--lr-test-max-height', true).hostHeightBounded).to.equal(true);

    const ancestorWrap = await fixture<HTMLElement>(html`
      <div style="height: 200px; overflow-y: auto"><div data-child></div></div>
    `);
    const child = ancestorWrap.querySelector<HTMLElement>('[data-child]')!;
    const ancestorResult = detectBoundedViewport(child, null, false, '--lr-test-max-height');
    expect(ancestorResult.bounded).to.equal(true);
    expect(ancestorResult.scroller === ancestorWrap).to.equal(true);
  });
});

it('treats a collapsed or zero-scaled scrollport as unscaled', async () => {
  const scroller = async (style: string) => {
    const box = await fixture<HTMLElement>(html`<div style="overflow: auto; ${style}"><div style="inline-size: 400px; block-size: 400px; position: relative"><span style="position: absolute; inset: 300px auto auto 300px">t</span></div></div>`);
    return { box, target: box.querySelector('span')! };
  };
  const narrow = await scroller('inline-size: 0; block-size: 50px');
  revealInKnownScrollers(narrow.target, narrow.box);
  expect(narrow.box.scrollTop).to.be.greaterThan(0);
  narrow.box.scrollTo(0, 0);
  revealInOwnScroller(narrow.target, 'nearest', 'auto', narrow.box);
  await waitUntil(() => narrow.box.scrollTop > 0);

  // Every client rect collapses with the box, so there is nothing to scroll toward.
  const hidden = await scroller('inline-size: 50px; block-size: 50px; transform: scale(0)');
  revealInKnownScrollers(hidden.target, hidden.box);
  revealInOwnScroller(hidden.target, 'nearest', 'auto', hidden.box);
  expect(hidden.box.scrollTop).to.equal(0);
});

it('leaves a collapsed or non-overflowing container where it is', async () => {
  const hidden = await fixture<HTMLElement>(html`<div style="display: none"><div>Row</div></div>`);
  revealRow(hidden, hidden.firstElementChild as HTMLElement);
  expect(hidden.scrollTop).to.equal(0);
  const roomy = await fixture<HTMLElement>(html`<div style="block-size: 100px; overflow: auto"><div style="block-size: 20px">Row</div></div>`);
  revealInKnownScrollers(roomy.firstElementChild!, roomy);
  expect([roomy.scrollTop, roomy.scrollLeft]).to.deep.equal([0, 0]);
});
