import { expect, fixture, html } from '@open-wc/testing';
import { allDefined } from './defined.js';

class Unreadable extends HTMLElement {
  get updateComplete(): Promise<unknown> { throw new Error('denied'); }
}

it('waits for the readable siblings of an element whose update promise cannot be read', async () => {
  const root = await fixture<HTMLElement>(html`<div></div>`);
  let settled = false;
  class Late extends HTMLElement {
    readonly updateComplete = new Promise<void>((resolve) => setTimeout(() => { settled = true; resolve(); }, 10));
  }
  root.innerHTML = '<defined-unreadable-probe></defined-unreadable-probe><defined-late-probe></defined-late-probe>';
  const ready = allDefined({ root, match: (tag) => tag.startsWith('defined-'), timeout: Infinity });
  customElements.define('defined-unreadable-probe', Unreadable);
  customElements.define('defined-late-probe', Late);
  await ready;
  expect(settled).to.equal(true);
});

it('does not wait on a registry whose whenDefined returns nothing to wait for', async () => {
  const root = await fixture<HTMLElement>(html`<div><defined-never-probe></defined-never-probe></div>`);
  const native = customElements.whenDefined;
  Object.defineProperty(customElements, 'whenDefined', { configurable: true, value: () => undefined });
  try {
    await allDefined({ root, match: (tag) => tag === 'defined-never-probe', timeout: Infinity });
    expect(customElements.get('defined-never-probe')).to.equal(undefined);
  } finally {
    Reflect.deleteProperty(customElements, 'whenDefined');
  }
  expect(customElements.whenDefined === native).to.equal(true);
});
