import { expect } from '@open-wc/testing';
import { inNewPage } from '../../test/new-page.js';

/** Component, attributes, property, value before the definition, later value. */
const CASES: [string, string, string, unknown, unknown][] = [
  ['carousel', 'currentslide="1"', 'loop', true, false],
  ['carousel', 'currentslide="1"', 'navigation', true, false],
  ['carousel', 'currentslide="1"', 'currentSlide', 2, 0],
  ['carousel', 'navigation currentslide="1"', 'slidesPerPage', 3, 2],
  ['video', 'current-time="5"', 'src', '/early.mp4', '/later.mp4'],
  ['video', 'current-time="5"', 'poster', '/early.png', '/later.png'],
  ['video', 'src="/a.mp4" current-time="5"', 'muted', true, false],
  ['video', 'src="/a.mp4"', 'muted', true, false],
  ['dropdown', 'popup-role="dialog"', 'placement', 'top', 'bottom'],
  ['dropdown', 'popup-role="dialog"', 'open', true, false],
  ['dropdown', 'popup-role="menu"', 'open', true, false],
  ['dropdown-item', 'value="x" submenuopen', 'value', 'early', 'later'],
  ['rating', 'aria-label="A" role="img"', 'value', 3, 1],
  ['menu-item', 'aria-label="A"', 'value', 'early', 'later'],
  ['split-panel', 'position="30"', 'position', 40, 60],
  ['map', 'aria-busy="true"', 'zoom', 4, 6],
  ['popover', 'id="p"', 'placement', 'top', 'bottom'],
  ['input', 'value="a" data-x="1"', 'value', 'early', 'later'],
  ['date-input', 'value="2026-01-02" clear-label="C"', 'clearLabel', 'early', 'later'],
  ['date-picker', 'previous-label="C"', 'previousLabel', 'early', 'later'],
];

for (const [tag, attributes, property, early, later] of CASES) {
  it(`lr-${tag} ${attributes} keeps a ${property} written right after the definition`, async () => {
    const value = await inNewPage<unknown>(`
      document.body.innerHTML = '<lr-${tag} ${attributes}></lr-${tag}>';
      const el = document.body.firstElementChild;
      el.${property} = ${JSON.stringify(early)};
      await load('components/lr-${tag}.ts');
      el.${property} = ${JSON.stringify(later)};
      await settle(el);
      return el.${property};
    `);
    expect(value).to.equal(later);
  });
}

it('keeps later writes when a subclass handles its own observed attribute without calling super', async () => {
  const value = await inNewPage<unknown>(`
    const { LyraInput } = await load('components/forms/input/input.class.ts');
    class App extends LyraInput {
      static get observedAttributes() { return [...super.observedAttributes, 'foo']; }
      attributeChangedCallback(name, old, next) { if (name === 'foo') this.foo = next; else super.attributeChangedCallback(name, old, next); }
    }
    document.body.innerHTML = '<app-input value="a" foo="x"></app-input>';
    const el = document.body.firstElementChild;
    el.value = 'early';
    customElements.define('app-input', App);
    el.value = 'later';
    await settle(el);
    return el.value;
  `);
  expect(value).to.equal('later');
});

it('keeps a property that the setter of another one writes', async () => {
  const values = await inNewPage<unknown>(`
    const { LyraElement } = await load('internal/lyra-element.ts');
    class Probe extends LyraElement {
      static properties = { a: {}, b: {} };
      get a() { return this._a; }
      set a(value) { this._a = value; this.b = 'from-a'; }
    }
    const el = Object.assign(document.createElement('x-probe'), { a: '1', b: 'early' });
    document.body.append(el);
    customElements.define('x-probe', Probe);
    el.a = '2';
    await settle(el);
    return [el.a, el.b];
  `);
  expect(values).to.deep.equal(['2', 'from-a']);
});

it('copies of a waiting element get its attributes only', async () => {
  const got = await inNewPage<unknown>(`
    const src = document.createElement('lr-input'); src.setAttribute('value', 'a'); src.value = 'early';
    const inert = document.implementation.createHTMLDocument('').createElement('lr-input'); inert.value = 'early';
    const inert2 = document.implementation.createHTMLDocument('').createElement('lr-input'); inert2.setAttribute('value', 'a'); inert2.value = 'early';
    const copy = src.cloneNode(true), imported = document.importNode(inert2, true);
    await load('components/lr-input.ts');
    customElements.upgrade(src); customElements.upgrade(copy);
    const lateCopy = src.cloneNode(true);
    document.body.append(src, copy, imported, inert, inert2, lateCopy);
    inert.value = 'later'; inert2.value = 'later';
    for (const e of [src, copy, imported, inert, inert2, lateCopy]) await settle(e);
    return [src, copy, imported, inert, inert2, lateCopy].map((e) => e.value);
  `);
  expect(got).to.deep.equal(['early', 'a', 'a', 'later', 'later', 'a']);
});
it('a radio group and its radios can be defined in either order', async () => {
  for (const order of [['radio', 'radio-group'], ['radio-group', 'radio']]) for (const connected of [true, false]) {
    const got = await inNewPage<unknown>(`
      const f = document.createElement('form'); f.innerHTML = '<lr-radio-group name="g"><lr-radio value="a" checked>A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group>';
      const g = f.firstElementChild; const [a, b] = g.children; b.checked = true; g.required = true;
      if (${connected}) document.body.append(f);
      for (const n of ${JSON.stringify(order)}) { await load('components/lr-' + n + '.ts'); customElements.upgrade(f); }
      document.body.append(f); for (const e of [g, a, b]) await settle(e);
      return [g.value, a.checked, b.checked, [...new FormData(f)].join()];
    `);
    expect(got, `${order} ${connected}`).to.deep.equal(['b', false, true, 'g,b']);
  }
});
