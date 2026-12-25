import { expect, fixture, html } from '@open-wc/testing';
import { snapshotPublicCollection } from './collection-snapshot.js';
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
  isoDateText,
  nodeContainsSlot,
  readDateEpochMs,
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

it('writes a Date from any realm as ISO 8601 and leaves every other value to its caller', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const frameWindow = frame.contentWindow as Window & typeof globalThis;
  const time = Date.UTC(2026, 0, 5, 8, 30);
  expect(isoDateText(new Date(time))).to.equal('2026-01-05T08:30:00.000Z');
  expect(isoDateText(new frameWindow.Date(time))).to.equal('2026-01-05T08:30:00.000Z');
  expect(isoDateText(new Date(NaN))).to.equal('');
  for (const other of [time, '2026-01-05', null, undefined, {}, { getTime: () => time }]) expect(isoDateText(other)).to.equal(undefined);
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
  expect(imageMapImageFor(orphanArea) === null).to.equal(true);

  const unnamedMap = document.createElement('map');
  unnamedMap.append(orphanArea);
  expect(imageMapImageFor(orphanArea) === null).to.equal(true);

  const map = document.createElement('map');
  map.name = 'detached-map';
  const image = document.createElement('img');
  image.useMap = '#detached-map';
  const area = document.createElement('area');
  map.append(image, area);

  expect(map.getRootNode() === map).to.equal(true);
  expect(imageMapImageFor(area) === image).to.equal(true);
  expect(imageMapImageFor(area, { maxNodes: 0 }) === null).to.equal(true);
  expect(imageMapImageFor(map, { consume: () => false }) === null).to.equal(true);
  let work = 0;
  expect(imageMapImageFor(map, { consume: () => ++work === 1 }) === null).to.equal(true);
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
  // Element-like node without querySelector returns false safely in nodeContainsSlot.
  expect(nodeContainsSlot({ nodeType: 1, localName: 'div' } as unknown as Node)).to.equal(false);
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
  expect(cachedImageMapImageFor(new Map(), area, () => false) === null).to.equal(true);
  const drawn = document.createElementNS('http://www.w3.org/2000/svg', 'area');
  expect(cachedImageMapImageFor(cache, drawn, consume) === null, 'an SVG element of that name').to.equal(true);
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
  expect(isShadowRoot(root)).to.equal(true);
  expect(isShadowRootNode(inertDocument.createDocumentFragment())).to.equal(false);
  expect(isShadowRootNode(null)).to.equal(false);
});

it('fails closed for a fragment posing as a shadow root and a shadowed namespace', () => {
  const fragment = document.createDocumentFragment();
  Object.defineProperty(fragment, 'host', { value: document.body });
  expect(isShadowRoot(fragment)).to.equal(false);
  expect(isShadowRoot(document.createElement('div').attachShadow({ mode: 'open' }))).to.equal(true);
  const svg = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
  expect(isHtmlElement(svg)).to.equal(true);
  const realSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  Object.defineProperty(realSvg, 'namespaceURI', { value: 'http://www.w3.org/1999/xhtml' });
  expect(isHtmlElement(realSvg)).to.equal(false);
  expect(isSvgElement(realSvg)).to.equal(true);
});

it('handles primitive, hostile, and non-matching inputs across element, date, and shadow-root guards', async () => {
  expect(isDateObject(null)).to.equal(false);
  expect(isDateObject(undefined)).to.equal(false);
  expect(isDateObject(0)).to.equal(false);
  expect(isDateObject('2026-01-01')).to.equal(false);
  expect(isDateObject(new Date(Number.NaN))).to.equal(true);

  const fnLike = Object.assign(() => undefined, { nodeType: 1 });
  expect(isElementNode(null)).to.equal(false);
  expect(isElementNode(undefined)).to.equal(false);
  expect(isElementNode('div')).to.equal(false);
  expect(isElementNode(fnLike)).to.equal(false);
  expect(isElementNode({ nodeType: 1 })).to.equal(false);
  expect(isElementNode(document.createTextNode('x'))).to.equal(false);

  expect(isShadowRoot(null)).to.equal(false);
  expect(isShadowRoot(undefined)).to.equal(false);
  expect(isShadowRoot('root')).to.equal(false);
  expect(isShadowRoot(document.createElement('div'))).to.equal(false);
  const hostileShadow = Object.defineProperty({}, 'nodeType', {
    get() {
      throw new Error('hostile shadow nodeType');
    },
  });
  expect(isShadowRoot(hostileShadow)).to.equal(false);

  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const frameDoc = frame.contentDocument!;
  const frameWin = frame.contentWindow as Window & typeof globalThis;
  const foreignDiv = frameDoc.createElement('div');
  const foreignShadow = foreignDiv.attachShadow({ mode: 'open' });
  // When a realm shadows `namespaceURI` with a data property, `hasElementBrand` falls back cleanly.
  Object.defineProperty(frameWin.Element.prototype, 'namespaceURI', {
    configurable: true,
    value: 'http://www.w3.org/1999/xhtml',
  });
  expect(isHtmlElement(foreignDiv)).to.equal(true);
  // A throwing `namespaceURI` getter fails closed.
  Object.defineProperty(frameWin.Element.prototype, 'namespaceURI', {
    configurable: true,
    get() {
      throw new Error('boom');
    },
  });
  expect(isHtmlElement(foreignDiv)).to.equal(false);
  // A realm missing the native `ShadowRoot.prototype.host` getter fails closed.
  Object.defineProperty(frameWin.ShadowRoot.prototype, 'host', {
    configurable: true,
    value: foreignDiv,
  });
  expect(isShadowRoot(foreignShadow)).to.equal(false);
});

it('rejects non-map elements, non-HTML map ancestors, budget exhaustion during walk, and unmatched maps', async () => {
  const div = document.createElement('div');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  expect(imageMapImageFor(div) === null).to.equal(true);
  expect(imageMapImageFor(svg) === null).to.equal(true);

  // HTML <area> nested inside an SVG <map> fails the HTML-map brand check.
  const svgMap = document.createElementNS('http://www.w3.org/2000/svg', 'map');
  const areaInSvgMap = document.createElement('area');
  svgMap.append(areaInSvgMap);
  expect(imageMapImageFor(areaInSvgMap) === null).to.equal(true);

  // Deeply nested <area> exhausts a small finite budget while walking up to <map>.
  const container = await fixture<HTMLDivElement>(html`
    <div>
      <img usemap="#other-map" alt="Other" />
      <map name="unmatched-map">
        <div><span><area href="#a" alt="Deep" /></span></div>
      </map>
    </div>
  `);
  const deepArea = container.querySelector('area')!;
  expect(imageMapImageFor(deepArea, { maxNodes: 1 }) === null).to.equal(true);
  expect(imageMapImageFor(deepArea, { maxNodes: -5 }) === null).to.equal(true);
  // Named map with only a non-matching image returns null after walking the root.
  expect(imageMapImageFor(deepArea, { maxNodes: Number.NaN }) === null).to.equal(true);
});

it('treats a closed details element without a summary as closed for every child', async () => {
  const details = await fixture<HTMLDetailsElement>(html`<details><p>Body only</p></details>`);
  const body = details.querySelector('p')!;
  expect(isClosedDetailsBranchBounded(details, body, () => true)).to.equal(true);
});

it('skips non-map elements without caching and scans once across multiple areas of one map', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <p>Plain content</p>
      <map name="multi-area-map">
        <area id="first" href="#a" alt="A" />
        <area id="second" href="#b" alt="B" />
        <area id="third" href="#c" alt="C" />
      </map>
      <img usemap="#multi-area-map" alt="" />
    </div>
  `);
  const paragraph = wrapper.querySelector('p')!;
  const map = wrapper.querySelector('map')!;
  const areas = Array.from(wrapper.querySelectorAll('area'));
  const image = wrapper.querySelector('img')!;
  const cache = new Map<Element, HTMLImageElement | null>();
  let work = 0;
  const consume = (): boolean => { work += 1; return true; };

  expect(cachedImageMapImageFor(cache, paragraph, consume) === null).to.equal(true);
  expect(cache.size).to.equal(0);
  expect(work).to.equal(0);

  let scans = 0;
  const originalCreateTreeWalker = document.createTreeWalker.bind(document);
  document.createTreeWalker = ((...args: Parameters<Document['createTreeWalker']>) => {
    scans += 1;
    return originalCreateTreeWalker(...args);
  }) as Document['createTreeWalker'];
  try {
    for (const area of areas) {
      expect(cachedImageMapImageFor(cache, area, consume) === image).to.equal(true);
    }
    expect(cachedImageMapImageFor(cache, map, consume) === image).to.equal(true);
    expect(scans).to.equal(1);
    expect(cache.get(map) === image).to.equal(true);
  } finally {
    document.createTreeWalker = originalCreateTreeWalker;
  }

  // Non-area/non-map elements fail fast on localName before probing the element brand.
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const frameWin = frame.contentWindow as Window & typeof globalThis;
  const foreignDiv = frame.contentDocument!.createElement('div');
  let probes = 0;
  const originalGetAttribute = frameWin.Element.prototype.getAttribute;
  frameWin.Element.prototype.getAttribute = function (this: Element, name: string) {
    probes += 1;
    return originalGetAttribute.call(this, name);
  };
  try {
    expect(imageMapImageFor(foreignDiv) === null).to.equal(true);
    expect(probes).to.equal(0);
  } finally {
    frameWin.Element.prototype.getAttribute = originalGetAttribute;
  }
});

it('fails closed when global Element or ShadowRoot constructors are unavailable', () => {
  const elementDesc = Object.getOwnPropertyDescriptor(globalThis, 'Element');
  if (elementDesc?.configurable) {
    Object.defineProperty(globalThis, 'Element', { value: undefined, configurable: true, writable: true });
    try {
      expect(isElementNode({ nodeType: 1 })).to.equal(false);
    } finally {
      Object.defineProperty(globalThis, 'Element', elementDesc);
    }
  }
  const shadowDesc = Object.getOwnPropertyDescriptor(globalThis, 'ShadowRoot');
  if (shadowDesc?.configurable) {
    Object.defineProperty(globalThis, 'ShadowRoot', { value: undefined, configurable: true, writable: true });
    try {
      expect(isShadowRoot({ nodeType: 11 })).to.equal(false);
    } finally {
      Object.defineProperty(globalThis, 'ShadowRoot', shadowDesc);
    }
  }
});

describe('nodeContainsSlot', () => {
  it('finds a slot at any depth and never queries a childless element', async () => {
    const { nodeContainsSlot } = await import('./dom-guards.js');
    const leaf = document.createElement('span');
    let queries = 0;
    leaf.querySelector = ((...args: Parameters<Element['querySelector']>) => {
      queries++;
      return Element.prototype.querySelector.apply(leaf, args);
    }) as Element['querySelector'];
    expect(nodeContainsSlot(leaf)).to.equal(false);
    expect(queries).to.equal(0);
    const branch = document.createElement('div');
    branch.innerHTML = '<p><b><slot></slot></b></p>';
    expect(nodeContainsSlot(branch)).to.equal(true);
    expect(nodeContainsSlot(document.createElement('slot'))).to.equal(true);
    expect(nodeContainsSlot(document.createTextNode('x'))).to.equal(false);
  });

  it('recognizes readonly Date snapshots in readDateEpochMs, isDateObject, and isoDateText', () => {
    const [row] = snapshotPublicCollection([
      { when: new Date('2026-08-15T12:00:00.000Z'), invalid: new Date(Number.NaN) },
    ]) as [{ when: Date; invalid: Date }];

    expect(isDateObject(row.when)).to.equal(true);
    expect(isDateObject(row.invalid)).to.equal(true);
    expect(readDateEpochMs(row.when)).to.equal(Date.UTC(2026, 7, 15, 12, 0, 0));
    expect(Number.isNaN(readDateEpochMs(row.invalid)!)).to.equal(true);
    expect(isoDateText(row.when)).to.equal('2026-08-15T12:00:00.000Z');
    expect(isoDateText(row.invalid)).to.equal('');
    expect(readDateEpochMs({})).to.equal(undefined);
    expect(readDateEpochMs(null)).to.equal(undefined);
  });

  it('handles form named-property shadowing in element guards, slot checks, and image-map traversal', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <img usemap="#shadowed-map" alt="Shadowed map" />
        <map name="shadowed-map">
          <form id="shadowed-form">
            <input name="nodeType" />
            <input name="ownerDocument" />
            <input name="namespaceURI" />
            <input name="querySelector" />
            <input name="firstElementChild" />
            <input name="localName" />
            <input name="parentElement" />
            <area id="shadowed-area" href="#target" alt="Target" />
          </form>
        </map>
      </div>
    `);
    const form = wrapper.querySelector('#shadowed-form')!;
    const area = wrapper.querySelector('#shadowed-area')!;
    const img = wrapper.querySelector('img')!;

    expect(isElementNode(form)).to.equal(true);
    expect(isHtmlElement(form)).to.equal(true);
    expect(isSvgElement(form)).to.equal(false);
    expect(nodeContainsSlot(form)).to.equal(false);
    form.append(document.createElement('slot'));
    expect(nodeContainsSlot(form)).to.equal(true);
    expect(imageMapImageFor(area) === img).to.equal(true);
  });
});
