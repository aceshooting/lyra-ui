import { expect, fixture, html } from '@open-wc/testing';
import {
  findDeclarativeAction,
  isDeclarativeActionInert,
  registerDeclarativeOverlay,
} from './declarative-overlay-action.js';

describe('declarative overlay actions', () => {
  it('finds the nearest carrier of the attribute within the path bound', async () => {
    const root = await fixture<HTMLElement>(html`
      <div id="outer" data-thing="close"><span id="inner" data-thing="other"><b id="leaf"></b></span></div>
    `);
    const leaf = root.querySelector('#leaf')!;
    const path = [leaf, root.querySelector('#inner')!, root, document.body, document, window];
    expect(findDeclarativeAction(path, 'data-thing')?.id).to.equal('inner');
    expect(findDeclarativeAction(path, 'data-thing', path.length, (value) => value === 'close')?.id).to.equal('outer');
    expect(findDeclarativeAction(path, 'data-thing', 1) === undefined).to.equal(true);
  });

  it('treats disabled, aria-disabled and inert elements as inert', async () => {
    const root = await fixture<HTMLElement>(html`
      <div>
        <button id="enabled"></button>
        <button id="disabled" disabled></button>
        <span id="aria" aria-disabled=" TRUE "></span>
        <span id="aria-false" aria-disabled="false"></span>
        <div inert><span id="inert"></span></div>
      </div>
    `);
    const inert = (id: string): boolean => isDeclarativeActionInert(root.querySelector(`#${id}`)!);
    expect(inert('enabled')).to.equal(false);
    expect(inert('aria-false')).to.equal(false);
    expect(inert('disabled')).to.equal(true);
    expect(inert('aria')).to.equal(true);
    expect(inert('inert')).to.equal(true);
    const custom = Object.assign(document.createElement('span'), { effectiveDisabled: true });
    expect(isDeclarativeActionInert(custom)).to.equal(true);
  });

  it('routes open and close to the registered host and stops after release', async () => {
    const root = await fixture<HTMLElement>(html`
      <div>
        <button id="open" data-dialog="OPEN target">Open</button>
        <section id="target"><button id="close" data-dialog="  close  ">Close</button></section>
      </div>
    `);
    const host = root.querySelector('#target')!;
    const calls: string[] = [];
    const release = registerDeclarativeOverlay(host, {
      kind: () => 'dialog',
      open: (source) => calls.push(`open:${source.id}`),
      close: (source) => calls.push(`close:${source.id}`),
    });
    root.querySelector<HTMLButtonElement>('#open')!.click();
    root.querySelector<HTMLButtonElement>('#close')!.click();
    release();
    release();
    root.querySelector<HTMLButtonElement>('#open')!.click();
    expect(calls).to.deep.equal(['open:open', 'close:close']);
  });
});

it('treats an action in a shadow root beneath an inert host as inert', () => {
  const inertHost = document.createElement('div');
  inertHost.inert = true;
  const inner = document.createElement('div');
  inertHost.append(inner);
  const shadowAction = document.createElement('button');
  inner.attachShadow({ mode: 'open' }).append(shadowAction);
  const live = document.createElement('button');
  document.body.append(inertHost, live);
  try {
    expect([shadowAction, live].map(isDeclarativeActionInert)).to.deep.equal([true, false]);
  } finally {
    inertHost.remove();
    live.remove();
  }
});

it('treats native and form-associated controls disabled by an ancestor fieldset as inert', async () => {
  const faceTag = 'test-declarative-overlay-action-face';
  if (!customElements.get(faceTag)) {
    customElements.define(
      faceTag,
      class extends HTMLElement {
        static readonly formAssociated = true;
        constructor() {
          super();
          this.attachInternals();
        }
      },
    );
  }
  const root = await fixture<HTMLElement>(html`
    <div>
      <fieldset id="group" disabled>
        <legend><button id="legend-btn" data-dialog="open target">Legend</button></legend>
        <button id="fieldset-btn" data-dialog="open target">Inside</button>
      </fieldset>
      <section id="target"></section>
    </div>
  `);
  const fieldset = root.querySelector<HTMLFieldSetElement>('#group')!;
  const legendBtn = root.querySelector<HTMLButtonElement>('#legend-btn')!;
  const fieldsetBtn = root.querySelector<HTMLButtonElement>('#fieldset-btn')!;
  const face = document.createElement(faceTag);
  face.id = 'fieldset-face';
  face.setAttribute('data-dialog', 'open target');
  fieldset.append(face);

  expect(isDeclarativeActionInert(legendBtn)).to.equal(false);
  expect(isDeclarativeActionInert(fieldsetBtn)).to.equal(true);
  expect(face.matches(':disabled')).to.equal(true);
  expect(isDeclarativeActionInert(face)).to.equal(true);

  const opens: string[] = [];
  const release = registerDeclarativeOverlay(root.querySelector('#target')!, {
    kind: () => 'dialog',
    open: (source) => opens.push(source.id),
    close: () => undefined,
  });
  try {
    fieldsetBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    face.click();
    legendBtn.click();
    expect(opens).to.deep.equal(['legend-btn']);

    fieldset.disabled = false;
    expect(isDeclarativeActionInert(fieldsetBtn)).to.equal(false);
    expect(isDeclarativeActionInert(face)).to.equal(false);
    face.click();
    expect(opens).to.deep.equal(['legend-btn', 'fieldset-face']);
  } finally {
    release();
  }
});
