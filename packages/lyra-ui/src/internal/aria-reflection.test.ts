import { expect, fixture, html } from '@open-wc/testing';
import { syncAriaControlsElements } from './aria-reflection.js';

type Reflected = HTMLElement & {
  ariaControlsElements?: Element[] | null;
};

describe('aria-reflection: stale idref retargeting (aria-controls)', () => {
  it('clears ariaControlsElements when a resolving id is replaced by one that no longer resolves', async function () {
    if (!('ariaControlsElements' in HTMLElement.prototype)) this.skip();
    const root = await fixture<HTMLElement>(html`
      <div><button></button><span id="panel-one"></span></div>
    `);
    const target = root.querySelector<Reflected>('button')!;

    syncAriaControlsElements(root, target, 'panel-one');

    // The host's aria-controls attribute now names an id that resolves to nothing (removed,
    // renamed, or not yet rendered) -- the previously reflected element must not linger.
    syncAriaControlsElements(root, target, 'panel-missing');
    expect((target.ariaControlsElements ?? []).length).to.equal(0);
  });
});

describe('aria-reflection: clearing aria-controls', () => {
  it('clears with null so the internal control never carries an empty aria-controls attribute', async function () {
    if (!('ariaControlsElements' in HTMLElement.prototype)) this.skip();
    const root = await fixture<HTMLElement>(html`<div><button></button><span id="controlled-one"></span></div>`);
    const target = root.querySelector<Reflected>('button')!;
    syncAriaControlsElements(root, target, null);
    const neverSet = target.hasAttribute('aria-controls');
    syncAriaControlsElements(root, target, 'controlled-one');
    const reflected = (target.ariaControlsElements ?? []).map((element) => element.id);
    syncAriaControlsElements(root, target, 'controlled-missing');
    expect([neverSet, reflected, target.hasAttribute('aria-controls')]).to.deep.equal([false, ['controlled-one'], false]);
  });

  it('forwards deduplicated host ariaControlsElements when the host attribute is empty', async function () {
    if (!('ariaControlsElements' in HTMLElement.prototype)) this.skip();
    const root = await fixture<HTMLElement>(html`
      <div>
        <div id="host"></div>
        <section id="panel-a"></section>
        <section id="panel-b"></section>
      </div>
    `);
    const host = root.querySelector<Reflected>('#host')!;
    const control = document.createElement('button') as Reflected;
    host.attachShadow({ mode: 'open' }).append(control);
    const panelA = root.querySelector<HTMLElement>('#panel-a')!;
    const panelB = root.querySelector<HTMLElement>('#panel-b')!;

    host.ariaControlsElements = [panelA, panelB, panelA];
    expect(host.getAttribute('aria-controls')).to.equal('');

    syncAriaControlsElements(host, control, host.getAttribute('aria-controls'));
    expect((control.ariaControlsElements ?? []).map((element) => element.id)).to.deep.equal([
      'panel-a',
      'panel-b',
    ]);

    host.ariaControlsElements = [];
    syncAriaControlsElements(host, control, host.getAttribute('aria-controls'));
    expect(control.hasAttribute('aria-controls')).to.equal(false);
    expect(control.ariaControlsElements === null).to.equal(true);
  });
});
