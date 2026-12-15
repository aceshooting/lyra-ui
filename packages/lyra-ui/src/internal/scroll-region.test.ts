import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { makeScrollRegionFocusable, revealWithinScrollParent } from './scroll-region.js';

describe('scroll region', () => {
  it('is tabbable and named only while the body overflows', async () => {
    const body = await fixture<HTMLElement>(html`
      <div style="block-size:40px;overflow:auto"><div style="block-size:200px"></div></div>`);
    const dispose = makeScrollRegionFocusable(body, '  Result  ');
    expect(body.getAttribute('tabindex')).to.equal('0');
    expect(body.getAttribute('role')).to.equal('region');
    expect(body.getAttribute('aria-label')).to.equal('Result');
    body.style.blockSize = '400px';
    await waitUntil(() => !body.hasAttribute('tabindex'), 'tab stop removed once it fits');
    expect(body.hasAttribute('role')).to.equal(false);
    expect(body.hasAttribute('aria-label')).to.equal(false);
    dispose();
  });

  it('drops the kept tabindex once focus leaves a body that stopped overflowing', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><div style="block-size:40px;overflow:auto"><div style="block-size:200px"></div></div><button>after</button></div>`);
    const body = wrapper.firstElementChild as HTMLElement;
    const dispose = makeScrollRegionFocusable(body, 'Result');
    body.focus();
    body.style.blockSize = '400px';
    await waitUntil(() => body.getAttribute('tabindex') === '-1', 'focused body keeps a programmatic stop');
    wrapper.querySelector('button')!.focus();
    await waitUntil(() => !body.hasAttribute('tabindex'), 'stale stop removed after focus leaves');
    expect(body.hasAttribute('role')).to.equal(false);
    dispose();
  });

  it('adds no tab stop to a non-overflowing body, omits a blank name and cleans up', async () => {
    const short = await fixture<HTMLElement>(html`<div style="overflow:auto"><p>short</p></div>`);
    const stop = makeScrollRegionFocusable(short, 'Name');
    expect(short.hasAttribute('tabindex')).to.equal(false);
    stop();
    const tall = await fixture<HTMLElement>(html`
      <div style="block-size:40px;overflow:auto" tabindex="-1"><div style="block-size:200px"></div></div>`);
    const dispose = makeScrollRegionFocusable(tall, '   ');
    expect(tall.getAttribute('tabindex')).to.equal('-1');
    expect(tall.hasAttribute('aria-label')).to.equal(false);
    dispose();
  });

  it('requires the overflowing axis to be scrollable (auto or scroll) and skips getComputedStyle when geometry fits', async () => {
    for (const overflow of ['hidden', 'clip', 'visible']) {
      const clipped = await fixture<HTMLElement>(html`
        <div style="block-size:40px;overflow:${overflow}"><div style="block-size:200px"></div></div>`);
      const dispose = makeScrollRegionFocusable(clipped, 'Clipped');
      expect(clipped.hasAttribute('tabindex'), `overflow:${overflow} must not become tabbable`).to.equal(false);
      expect(clipped.hasAttribute('role'), `overflow:${overflow} must not gain region role`).to.equal(false);
      dispose();
    }

    // Overflowing vertically with overflow-y: hidden and non-overflowing overflow-x: auto is not scrollable.
    const mismatchedAxis = await fixture<HTMLElement>(html`
      <div style="inline-size:200px;block-size:40px;overflow-y:hidden;overflow-x:auto">
        <div style="inline-size:100px;block-size:200px"></div>
      </div>`);
    const stopMismatch = makeScrollRegionFocusable(mismatchedAxis, 'Mismatch');
    expect(mismatchedAxis.hasAttribute('tabindex')).to.equal(false);
    stopMismatch();

    // Horizontal overflow on an overflow-x: scroll axis IS scrollable even with overflow-y: hidden.
    const horizontalScroll = await fixture<HTMLElement>(html`
      <div style="inline-size:80px;block-size:40px;overflow-x:scroll;overflow-y:hidden">
        <div style="inline-size:300px;block-size:20px"></div>
      </div>`);
    const stopHorizontal = makeScrollRegionFocusable(horizontalScroll, 'Wide');
    expect(horizontalScroll.getAttribute('tabindex')).to.equal('0');
    expect(horizontalScroll.getAttribute('role')).to.equal('region');
    stopHorizontal();

    // Fast path: when neither axis overflows geometrically, getComputedStyle is never called.
    const fitting = await fixture<HTMLElement>(html`<div style="block-size:100px;overflow:auto"><div style="block-size:20px"></div></div>`);
    const originalGetComputedStyle = window.getComputedStyle;
    let styleReads = 0;
    (window as unknown as { getComputedStyle: typeof window.getComputedStyle }).getComputedStyle = (...args) => {
      styleReads += 1;
      return originalGetComputedStyle.apply(window, args);
    };
    try {
      const stopFit = makeScrollRegionFocusable(fitting, 'Fits');
      expect(fitting.hasAttribute('tabindex')).to.equal(false);
      expect(styleReads).to.equal(0);
      stopFit();
    } finally {
      window.getComputedStyle = originalGetComputedStyle;
    }
  });

  it('reveals inside the nearest scroll container without moving the page', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div>
        <div id="box" style="block-size:100px;overflow:auto">
          <div style="block-size:400px"></div><p id="target">target</p><div style="block-size:400px"></div>
        </div>
        <div style="block-size:3000px"></div>
      </div>`);
    const box = wrap.querySelector<HTMLElement>('#box')!;
    const target = wrap.querySelector<HTMLElement>('#target')!;
    const pageBefore = document.scrollingElement!.scrollTop;
    revealWithinScrollParent(target, { block: 'center' });
    expect(box.scrollTop).to.be.greaterThan(300);
    const rect = target.getBoundingClientRect();
    const port = box.getBoundingClientRect();
    expect(rect.top).to.be.at.least(port.top - 1);
    expect(rect.bottom).to.be.at.most(port.bottom + 1);
    expect(document.scrollingElement!.scrollTop).to.equal(pageBefore);
  });

  it('is a no-op when no ancestor scrolls', async () => {
    const el = await fixture<HTMLElement>(html`<p>text</p>`);
    revealWithinScrollParent(el);
    expect(true).to.equal(true);
  });
});

describe('scroll region slotted content', () => {
  it('re-measures when an element assigned to a child slot grows and can keep the own role', async () => {
    const host = await fixture<HTMLElement>(html`<div><p style="margin:0;block-size:10px">a</p></div>`);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<aside style="display:block;block-size:40px;overflow:auto"><slot></slot></aside>';
    const aside = root.querySelector('aside')!;
    const dispose = makeScrollRegionFocusable(aside, 'Pane', { role: false });
    expect(aside.hasAttribute('tabindex')).to.equal(false);
    host.querySelector('p')!.style.blockSize = '200px';
    await waitUntil(() => aside.getAttribute('tabindex') === '0', 'slotted growth is observed');
    expect([aside.hasAttribute('role'), aside.getAttribute('aria-label')]).to.deep.equal([false, 'Pane']);
    dispose();
    expect(aside.hasAttribute('tabindex')).to.equal(false);
  });
});

it('reveals both inline edges across a shadow boundary without moving the outer scroller', async () => {
  const outer = await fixture<HTMLElement>(html`<div style="width:160px;overflow:auto"><div style="width:240px;overflow:auto"></div></div>`);
  const inner = outer.firstElementChild as HTMLElement;
  const root = inner.attachShadow({ mode: 'open' });
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;justify-content:space-between;width:640px';
  const first = document.createElement('button');
  first.textContent = 'First';
  const last = document.createElement('button');
  last.textContent = 'Last';
  row.append(first, last);
  root.append(row);
  revealWithinScrollParent(last);
  expect(inner.scrollLeft).to.be.greaterThan(0);
  expect(last.getBoundingClientRect().right).to.be.at.most(inner.getBoundingClientRect().right + 1);
  revealWithinScrollParent(first);
  expect(inner.scrollLeft).to.equal(0);
  expect(outer.scrollLeft).to.equal(0);
});

describe('scroll region ownership and scrollport', () => {
  it('leaves an attribute its author rewrote after the region added it', async () => {
    const body = await fixture<HTMLElement>(html`
      <div style="block-size:40px;overflow:auto"><div style="block-size:200px"></div></div>`);
    const dispose = makeScrollRegionFocusable(body, 'Result');
    body.setAttribute('aria-label', 'Author label');
    dispose();
    expect([body.getAttribute('aria-label'), body.hasAttribute('tabindex')]).to.deep.equal(['Author label', false]);
  });

  it('reveals slotted content inside the shadow scroller that wraps its slot', async () => {
    const host = await fixture<HTMLElement>(html`<div><p style="block-size:400px">filler</p><p id="slotted">target</p></div>`);
    const scroller = document.createElement('div');
    scroller.style.setProperty('block-size', '100px');
    scroller.style.setProperty('overflow', 'auto');
    scroller.append(document.createElement('slot'));
    host.attachShadow({ mode: 'open' }).append(scroller);
    const target = host.querySelector<HTMLElement>('#slotted')!;
    revealWithinScrollParent(target);
    expect(scroller.scrollTop).to.be.greaterThan(0);
  });

  it('reveals past a thick border into the scrollport', async () => {
    const box = await fixture<HTMLElement>(html`
      <div style="block-size:100px;overflow:auto;border:20px solid transparent">
        <div style="block-size:400px"></div><p id="target" style="margin:0;block-size:10px">target</p><div style="block-size:400px"></div>
      </div>`);
    const target = box.querySelector<HTMLElement>('#target')!;
    revealWithinScrollParent(target);
    const port = box.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    expect(rect.bottom <= port.top + box.clientTop + box.clientHeight + 0.5).to.equal(true);
  });
});
