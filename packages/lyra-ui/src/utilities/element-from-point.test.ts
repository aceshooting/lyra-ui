import { expect, fixture, html } from '@open-wc/testing';
import { composedParentElement, deepElementFromPoint } from './element-from-point.js';

function center(element: Element): [number, number] {
  const rect = element.getBoundingClientRect();
  return [rect.left + rect.width / 2, rect.top + rect.height / 2];
}

/** A host with an open shadow root holding `markup`. */
function shadowHost(id: string, markup: string, mode: ShadowRootMode = 'open'): HTMLElement {
  const host = document.createElement('div');
  host.id = id;
  const root = host.attachShadow({ mode });
  root.innerHTML = markup;
  return host;
}

describe('deepElementFromPoint', () => {
  it('descends through nested open shadow roots to the painted element', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const outer = shadowHost('outer', '<div id="frame" style="padding: 8px"></div>');
    const inner = shadowHost('inner', '<span id="leaf" style="display:block;inline-size:80px;block-size:30px">x</span>');
    outer.shadowRoot!.getElementById('frame')!.append(inner);
    wrapper.append(outer);
    const leaf = inner.shadowRoot!.getElementById('leaf')!;
    const [x, y] = center(leaf);

    expect(document.elementFromPoint(x, y)?.id).to.equal('outer');
    expect(deepElementFromPoint(x, y)?.id).to.equal('leaf');
  });

  it('reports slotted light-DOM content where it is rendered, with its slot as composed parent', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const host = shadowHost('card', '<header id="head" style="block-size:20px">Head</header><div id="body"><slot></slot></div>');
    const slotted = document.createElement('p');
    slotted.id = 'slotted';
    slotted.textContent = 'Slotted text';
    slotted.style.margin = '0';
    host.append(slotted);
    wrapper.append(host);
    const [x, y] = center(slotted);

    expect(deepElementFromPoint(x, y)?.id).to.equal('slotted');
    expect(composedParentElement(slotted)?.localName).to.equal('slot');
    const [hx, hy] = center(host.shadowRoot!.getElementById('head')!);
    expect(deepElementFromPoint(hx, hy)?.id).to.equal('head');
  });

  it('skips excluded elements and their composed subtrees, reporting what lies underneath', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="position: relative; inline-size: 200px; block-size: 100px">
        <div id="below" style="position: absolute; inset: 0"></div>
      </div>
    `);
    const container = wrapper.firstElementChild ?? wrapper;
    const overlay = shadowHost('overlay', '<div id="chrome" style="block-size:100px"></div>');
    overlay.style.cssText = 'position: absolute; inset: 0';
    container.append(overlay);
    const [x, y] = center(overlay);

    expect(deepElementFromPoint(x, y)?.id).to.equal('chrome');
    expect(deepElementFromPoint(x, y, { exclude: [overlay] })?.id).to.equal('below');
    expect(deepElementFromPoint(x, y, { exclude: (element) => element.id === 'overlay' })?.id).to.equal('below');
  });

  it('keeps closed shadow roots opaque and returns their host', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const host = shadowHost('closed', '<div style="block-size:40px">secret</div>', 'closed');
    wrapper.append(host);
    const [x, y] = center(host);
    expect(deepElementFromPoint(x, y)?.id).to.equal('closed');
  });

  it('returns null for non-finite or off-viewport coordinates', () => {
    expect(deepElementFromPoint(Number.NaN, 10) === null).to.equal(true);
    expect(deepElementFromPoint(10, Number.POSITIVE_INFINITY) === null).to.equal(true);
    expect(deepElementFromPoint(-50, -50) === null).to.equal(true);
  });

  it('confines a shadow-root start to that root', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const host = shadowHost('scoped', '<div id="part" style="block-size:40px"></div>');
    wrapper.append(host);
    const [x, y] = center(host);
    expect(deepElementFromPoint(x, y, { root: host.shadowRoot! })?.id).to.equal('part');
  });

  it('descends into a shadow host underneath an excluded overlay, including when scoped to its shadow root', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="position: relative; inline-size: 200px; block-size: 100px"></div>
    `);
    const container = wrapper.firstElementChild ?? wrapper;
    const host = shadowHost('under', '<span id="shadow-leaf" style="display:block;inline-size:200px;block-size:100px"></span>');
    host.style.cssText = 'position: absolute; inset: 0';
    const overlay = document.createElement('div');
    overlay.id = 'cover';
    overlay.style.cssText = 'position: absolute; inset: 0';
    container.append(host, overlay);
    const [x, y] = center(overlay);

    expect(deepElementFromPoint(x, y)?.id).to.equal('cover');
    expect(deepElementFromPoint(x, y, { exclude: [overlay] })?.id).to.equal('shadow-leaf');
    expect(deepElementFromPoint(x, y, { root: host.shadowRoot! }) === null).to.equal(true);
    expect(deepElementFromPoint(x, y, { root: host.shadowRoot!, exclude: [overlay] })?.id).to.equal('shadow-leaf');
  });
});

describe('composedParentElement', () => {
  it('crosses from a shadow root to its host and stops at the document element', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div id="wrap"></div>`);
    const host = shadowHost('host', '<b id="inside"></b>');
    wrapper.append(host);
    const inside = host.shadowRoot!.getElementById('inside')!;
    expect(composedParentElement(inside)?.id).to.equal('host');
    expect(composedParentElement(host)?.id).to.equal('wrap');
    expect(composedParentElement(document.documentElement) === null).to.equal(true);
  });
});
