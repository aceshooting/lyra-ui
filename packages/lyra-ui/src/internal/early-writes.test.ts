import { expect } from '@open-wc/testing';
import { inNewPage } from '../../test/new-page.js';

/** Page code: `atDefinition(tag, write)` runs `write` in the same task as the definition of `tag`, before
 *  the first update. A write after `await load()` can come after that update and would prove nothing. */
const AT_DEFINITION = `
  const define = customElements.define;
  const atDefinition = (tag, write) => {
    customElements.define = function (name, ...rest) {
      define.call(this, name, ...rest);
      if (name === tag) write();
    };
  };
`;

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
    const value = await inNewPage<unknown>(`${AT_DEFINITION}
      document.body.innerHTML = '<lr-${tag} ${attributes}></lr-${tag}>';
      const el = document.body.firstElementChild;
      el.${property} = ${JSON.stringify(early)};
      let pending;
      atDefinition('lr-${tag}', () => { pending = !el.hasUpdated; el.${property} = ${JSON.stringify(later)}; });
      await load('components/lr-${tag}.ts');
      await settle(el);
      return [pending, el.${property}];
    `);
    expect(value).to.deep.equal([true, later]);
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

it('lr-slider keeps a sibling written after a reset, and an early value beside a new range', async () => {
  const values = await inNewPage<unknown>(`
    const cases = [
      ['', { value: 40 }, (el) => { el.min = 5; }],
      ['value="80"', { value: 40 }, (el) => { el.max = 50; }],
      ['range min-value="10" max-value="20"', { minValue: 30 }, (el) => { el.form.reset(); el.value = 15; }],
      ['range min-value="10" max-value="20"', { maxValue: 60 }, (el) => { el.form.reset(); el.minValue = 12; }],
    ].map(([attributes, early, later]) => {
      const form = document.createElement('form');
      form.innerHTML = '<lr-slider name="s" label="L" ' + attributes + '></lr-slider>';
      document.body.append(form);
      return { form, el: Object.assign(form.firstElementChild, early), later };
    });
    await load('components/lr-slider.ts');
    for (const { el, later } of cases) later(el);
    for (const { el } of cases) await settle(el);
    return cases.map(({ form, el }) => [[...new FormData(form).values()].join(), el.value]);
  `);
  expect(values).to.deep.equal([['40', 40], ['40', 40], ['10,20', 15], ['12,20', 0]]);
});

it('lr-slider keeps a reset from before its first connection', async () => {
  const values = await inNewPage<unknown>(`
    const cases = [['value="10"', 'value', 40], ['range min-value="10" max-value="50"', 'minValue', 30]].map(([attributes, name, early]) => {
      const form = document.createElement('form');
      form.innerHTML = '<lr-slider name="s" label="L" ' + attributes + '></lr-slider>';
      form.firstElementChild[name] = early;
      return [form, name];
    });
    await load('components/lr-slider.ts');
    const values = [];
    for (const [form, name] of cases) {
      customElements.upgrade(form);
      form.reset();
      document.body.append(form);
      await settle(form.firstElementChild);
      values.push(form.firstElementChild[name]);
    }
    return values;
  `);
  expect(values).to.deep.equal([10, 10]);
});

it('runs the formResetCallback() of a subclass once', async () => {
  const calls = await inNewPage<unknown>(`
    const { LyraRadioGroup } = await load('components/forms/radio/radio-group.class.ts');
    let calls = 0;
    class App extends LyraRadioGroup { formResetCallback() { calls += 1; super.formResetCallback(); } }
    const form = document.createElement('form');
    form.innerHTML = '<app-group name="g"></app-group>';
    const el = Object.assign(form.firstElementChild, { value: 'early' });
    document.body.append(form);
    customElements.define('app-group', App);
    form.reset();
    await settle(el);
    return [calls, el.value];
  `);
  expect(calls).to.deep.equal([1, '']);
});

for (const [tag, first, second] of [
  ['log-viewer', 'query', 'search'], ['log-viewer', 'search', 'query'],
  ['flame-graph', 'query', 'search'], ['flame-graph', 'search', 'query'],
  ['document-library', 'query', 'searchTerm'], ['document-library', 'searchTerm', 'query'],
] as const) {
  it(`lr-${tag} clears an early ${first} through ${second}`, async () => {
    const values = await inNewPage<unknown>(`${AT_DEFINITION}
      const el = Object.assign(document.createElement('lr-${tag}'), { ${first}: 'early' });
      document.body.append(el);
      let pending;
      atDefinition('lr-${tag}', () => { pending = !el.hasUpdated; el.${second} = ''; });
      await load('components/lr-${tag}.ts');
      await settle(el);
      return [pending, el.${first}, el.${second}];
    `);
    expect(values).to.deep.equal([true, '', '']);
  });
}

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
