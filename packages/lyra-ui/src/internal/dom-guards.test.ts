import { expect, fixture, html } from '@open-wc/testing';
import {
  cachedImageMapImageFor,
  consumeBoundedNodeWork,
  imageMapImageFor,
  isClosedDetailsBranchBounded,
  isDateObject,
  isElementNode,
  isShadowRoot,
  isShadowRootNode,
  isHtmlElement,
  isSvgElement,
  nodeContainsSlot,
  someListedNode,
} from './dom-guards.js';

it('recognizes genuine HTML elements and Dates from another same-origin realm', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow as Window & typeof globalThis;
  const foreignButton = frameDocument.createElement('button');
  const foreignSvgLink = frameDocument.createElementNS('http://www.w3.org/2000/svg', 'a');
  const foreignDate = new frameWindow.Date(2026, 6, 14);

  expect(foreignButton instanceof HTMLElement).to.equal(false);
  expect(foreignDate instanceof Date).to.equal(false);
  expect(isHtmlElement(foreignButton)).to.equal(true);
  expect(isSvgElement(foreignSvgLink)).to.equal(true);
  expect(isDateObject(foreignDate)).to.equal(true);
});

it('keeps recognizing a foreign-branded HTML element after adoption changes ownerDocument', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const foreignButton = frame.contentDocument!.createElement('button');
  const foreignSvgLink = frame.contentDocument!.createElementNS('http://www.w3.org/2000/svg', 'a');
  document.body.append(foreignButton);
  document.body.append(foreignSvgLink);
  try {
    expect(foreignButton instanceof HTMLElement).to.equal(false);
    expect(foreignButton.ownerDocument === document).to.equal(true);
    expect(isHtmlElement(foreignButton)).to.equal(true);
    expect(isSvgElement(foreignSvgLink)).to.equal(true);
  } finally {
    foreignButton.remove();
    foreignSvgLink.remove();
  }
});

it('rejects forged element and Date lookalikes without invoking hostile getters', () => {
  const forgedElement = {
    nodeType: 1,
    namespaceURI: 'http://www.w3.org/1999/xhtml',
    ownerDocument: document,
  };
  const forgedDate = { getTime: () => 0, [Symbol.toStringTag]: 'Date' };
  const hostile = Object.defineProperty({}, 'nodeType', {
    get() {
      throw new Error('hostile nodeType');
    },
  });

  expect(isHtmlElement(forgedElement)).to.equal(false);
  expect(isSvgElement(forgedElement)).to.equal(false);
  expect(isDateObject(forgedDate)).to.equal(false);
  expect(isHtmlElement(hostile)).to.equal(false);
});

it('resolves an image-map association inside the map tree instead of the light document', async () => {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <img usemap="#shadow-map" alt="Mapped image" />
    <map name="shadow-map"><area href="#target" alt="Mapped action" /></map>
  `;
  const image = root.querySelector('img')!;
  const area = root.querySelector('area')!;

  expect(imageMapImageFor(area) === image).to.equal(true);
});

it('fails closed for malformed or over-budget image maps and supports a detached map root', () => {
  const orphanArea = document.createElement('area');
  expect(imageMapImageFor(orphanArea)).to.equal(null);

  const unnamedMap = document.createElement('map');
  unnamedMap.append(orphanArea);
  expect(imageMapImageFor(orphanArea)).to.equal(null);

  const map = document.createElement('map');
  map.name = 'detached-map';
  const image = document.createElement('img');
  image.useMap = '#detached-map';
  const area = document.createElement('area');
  map.append(image, area);

  expect(map.getRootNode() === map).to.equal(true);
  expect(imageMapImageFor(area) === image).to.equal(true);
  expect(imageMapImageFor(area, { maxNodes: 0 })).to.equal(null);
  expect(imageMapImageFor(map, { consume: () => false })).to.equal(null);
  let work = 0;
  expect(imageMapImageFor(map, { consume: () => ++work === 1 })).to.equal(null);
  expect(work).to.equal(2);
});

it('finds a slot at or below a node and scans a node list root by root', () => {
  const wrapper = document.createElement('div');
  const slot = document.createElement('slot');
  expect(nodeContainsSlot(slot)).to.equal(true);
  expect(nodeContainsSlot(wrapper)).to.equal(false);
  wrapper.append(document.createElement('p'));
  wrapper.firstElementChild!.append(slot);
  expect(nodeContainsSlot(wrapper)).to.equal(true);
  expect(nodeContainsSlot(document.createTextNode('text'))).to.equal(false);
  expect(someListedNode(wrapper.childNodes, nodeContainsSlot)).to.equal(true);
  expect(someListedNode([document.createTextNode('a')], nodeContainsSlot)).to.equal(false);
  expect(someListedNode([], nodeContainsSlot)).to.equal(false);
});

it('classifies shadow roots structurally and rejects documents, fragments and nullish values', () => {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  expect(isShadowRootNode(root)).to.equal(true);
  expect(isShadowRootNode(document.createDocumentFragment())).to.equal(false);
  expect(isShadowRootNode(document)).to.equal(false);
  expect(isShadowRootNode(host)).to.equal(false);
  expect(isShadowRootNode(null)).to.equal(false);
  expect(isShadowRootNode(undefined)).to.equal(false);
});

it('memoizes image-map lookups per traversal cache and charges work only on a miss', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><map name="cached-map"><area href="#a"></map><img usemap="#cached-map" alt=""></div>`);
  const area = wrapper.querySelector('area')!;
  const image = wrapper.querySelector('img')!;
  const cache = new Map<Element, HTMLImageElement | null>();
  let work = 0;
  const consume = (): boolean => { work += 1; return true; };
  expect(cachedImageMapImageFor(cache, area, consume) === image).to.equal(true);
  const spent = work;
  expect(spent).to.be.greaterThan(0);
  expect(cachedImageMapImageFor(cache, area, consume) === image).to.equal(true);
  expect(work).to.equal(spent);
  expect(cachedImageMapImageFor(new Map(), area, () => false)).to.equal(null);
});

it('charges bounded node work until the ceiling, then records the nodes truncation', () => {
  const context = { workUnits: 0, maxNodes: 2, reasons: new Set<string>() };
  expect(consumeBoundedNodeWork(context)).to.equal(true);
  expect(consumeBoundedNodeWork(context)).to.equal(true);
  expect(context.reasons.size).to.equal(0);
  expect(consumeBoundedNodeWork(context)).to.equal(false);
  expect(context.workUnits).to.equal(2);
  expect([...context.reasons]).to.deep.equal(['nodes']);
});

it('classifies closed details branches against the first summary under a work budget', async () => {
  const details = await fixture<HTMLDetailsElement>(
    html`<details><p id="before"></p><summary id="first"></summary><summary id="second"></summary></details>`,
  );
  const before = details.querySelector('#before')!;
  const first = details.querySelector('#first')!;
  const second = details.querySelector('#second')!;
  const budget = (): (() => boolean) => () => true;
  expect(isClosedDetailsBranchBounded(details, first, budget())).to.equal(false);
  expect(isClosedDetailsBranchBounded(details, second, budget())).to.equal(true);
  expect(isClosedDetailsBranchBounded(details, before, () => true)).to.equal(true);
  expect(isClosedDetailsBranchBounded(details, null, budget())).to.equal(false);
  expect(isClosedDetailsBranchBounded(details, first, () => false)).to.equal(true);
  const exhausted = { workUnits: 1, maxNodes: 1, reasons: new Set<string>() };
  expect(isClosedDetailsBranchBounded(details, first, () => consumeBoundedNodeWork(exhausted))).to.equal(true);
  expect([...exhausted.reasons]).to.deep.equal(['nodes']);
  details.open = true;
  expect(isClosedDetailsBranchBounded(details, second, budget())).to.equal(false);
  expect(isClosedDetailsBranchBounded(before, first, budget())).to.equal(false);
});

it('recognizes retained elements and shadow roots after adoption into a document without a window', () => {
  const inertDocument = document.implementation.createHTMLDocument();
  const host = document.createElement('section');
  const root = host.attachShadow({ mode: 'open' });
  const button = document.createElement('button');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  root.append(button, svg);
  inertDocument.body.append(inertDocument.adoptNode(host));
  expect(root.ownerDocument.defaultView).to.equal(null);
  expect(isElementNode(button)).to.equal(true);
  expect(isHtmlElement(button)).to.equal(true);
  expect(isSvgElement(svg)).to.equal(true);
  expect(isShadowRootNode(root)).to.equal(true);
  expect(isShadowRootNode(inertDocument.createDocumentFragment())).to.equal(false);
  expect(isShadowRootNode(null)).to.equal(false);
});

it('fails closed for a fragment posing as a shadow root and a shadowed namespace', () => {
  const fragment = document.createDocumentFragment();
  Object.defineProperty(fragment, 'host', { value: document.body });
  expect(isShadowRoot(fragment)).to.equal(false);
  expect(isShadowRoot(document.createElement('div').attachShadow({ mode: 'open' }))).to.equal(true);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  Object.defineProperty(svg, 'namespaceURI', { value: 'http://www.w3.org/1999/xhtml' });
  expect(isHtmlElement(svg)).to.equal(false);
  expect(isSvgElement(svg)).to.equal(true);
});
