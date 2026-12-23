import { expect, fixture, html } from '@open-wc/testing';
import { isElementNode, isShadowRoot, nodeContainsSlot } from './dom-guards.js';
import { isObjectLike, isSafeNonArrayObject } from './object-guards.js';

describe('shared DOM and object guards', () => {
  it('accepts cross-realm elements and shadow roots, rejects lookalikes', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const doc = frame.contentDocument!;
    const foreign = doc.createElement('div');
    const root = foreign.attachShadow({ mode: 'open' });
    expect(foreign instanceof Element).to.equal(false);
    expect(isElementNode(foreign)).to.equal(true);
    expect(isElementNode(doc.createElementNS('http://www.w3.org/2000/svg', 'g'))).to.equal(true);
    expect(isShadowRoot(root)).to.equal(true);
    expect(isShadowRoot(doc.createDocumentFragment())).to.equal(false);
    expect(isElementNode({ nodeType: 1, ownerDocument: document })).to.equal(false);
    expect(isElementNode(document.createTextNode('x'))).to.equal(false);
    expect(isShadowRoot({ nodeType: 11, host: document.body })).to.equal(false);
    expect(isElementNode(null)).to.equal(false);
  });

  it('finds slots across deeply nested trees without recursion', () => {
    const root = document.createElement('div');
    let leaf: HTMLElement = root;
    for (let depth = 0; depth < 500; depth += 1) {
      const child = document.createElement('span');
      leaf.append(child);
      leaf = child;
    }
    expect(nodeContainsSlot(root)).to.equal(false);
    leaf.append(document.createElement('slot'));
    expect(nodeContainsSlot(root)).to.equal(true);
  });

  it('treats Proxy and throwing getters safely', () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    expect(isSafeNonArrayObject(proxy)).to.equal(true);
    revoke();
    expect(isSafeNonArrayObject(proxy)).to.equal(false);
    expect(isSafeNonArrayObject([])).to.equal(false);
    expect(isSafeNonArrayObject(null)).to.equal(false);
    expect(isSafeNonArrayObject(new (class Sample { get boom() { throw new Error('x'); } })())).to.equal(true);
    expect(isObjectLike(() => 1)).to.equal(true);
    expect(isObjectLike(null)).to.equal(false);
    expect(isObjectLike('s')).to.equal(false);
  });
});

it('brands elements and shadow roots without the Node, Element or ShadowRoot globals', () => {
  const ownerless = document.implementation.createHTMLDocument('ownerless');
  const element = ownerless.createElement('div');
  const root = element.attachShadow({ mode: 'open' });
  const without = (names: readonly string[], run: () => void): void => {
    const saved = names.map((name) => [name, Object.getOwnPropertyDescriptor(window, name)!] as const);
    try {
      for (const name of names) Object.defineProperty(window, name, { configurable: true, writable: true, value: undefined });
      run();
    } finally {
      for (const [name, descriptor] of saved) Object.defineProperty(window, name, descriptor);
    }
  };
  const seen: boolean[] = [];
  without(['Node', 'ShadowRoot'], () => {
    seen.push(isElementNode(element), isElementNode(document.body), isShadowRoot(root), nodeContainsSlot(element));
  });
  without(['Element'], () => {
    seen.push(isElementNode(element), nodeContainsSlot(element));
  });
  expect(seen).to.deep.equal([true, true, false, false, false, false]);
});
