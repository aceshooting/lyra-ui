import { expect, fixture, html } from '@open-wc/testing';
import { isComposedFocusAvailable, isComposedSubtreeAvailable } from './focus-navigation.js';

describe('focus availability of elements without a box of their own', () => {
  it('needs the whole ancestor chain within its node budget before it admits a contents wrapper', async () => {
    const root = await fixture<HTMLElement>(html`<div><div style="display:contents"><div style="display:contents">
      <span id="leaf" style="display:contents">Text</span></div></div></div>`);
    const leaf = root.querySelector('#leaf')!;
    const answers = Array.from({ length: 40 }, (_, maxNodes) => isComposedSubtreeAvailable(leaf, { maxNodes }));
    const first = answers.indexOf(true);
    expect(first).to.be.greaterThan(3);
    expect(answers.slice(first).every(Boolean), 'a larger budget never withdraws the answer').to.equal(true);
    expect(isComposedSubtreeAvailable(leaf, { maxDepth: 1 })).to.equal(false);
  });

  it('follows contents wrappers to an ancestor that renders nothing', async () => {
    const root = await fixture<HTMLElement>(html`<div style="visibility:hidden"><span id="shown" style="display:contents;visibility:visible">Text</span></div>`);
    expect(isComposedSubtreeAvailable(root.querySelector('#shown')!)).to.equal(true);
    const host = await fixture<HTMLElement>(html`<div><span id="unslotted" style="display:contents">Text</span></div>`);
    host.attachShadow({ mode: 'open' }).innerHTML = '<p>No slot</p>';
    expect(isComposedSubtreeAvailable(host.querySelector('#unslotted')!)).to.equal(false);
  });

  it('refuses an element of an unknown namespace and an area without a rendered image', async () => {
    const root = await fixture<HTMLElement>(html`<div><map name="unused-focus-map"><area id="area" href="#x" shape="rect" coords="0,0,5,5"></map></div>`);
    const foreign = root.appendChild(document.createElementNS('urn:lyra-test', 'node'));
    expect([isComposedSubtreeAvailable(foreign), isComposedFocusAvailable(foreign)]).to.deep.equal([false, false]);
    expect(isComposedFocusAvailable(root.querySelector('#area')!)).to.equal(false);
  });
});
