import { expect } from '@open-wc/testing';
import { DocumentPointerListener } from './document-pointer.js';

type Mode = 'open' | 'closed';

/** Nested hosts, outermost first, each with a button in its light DOM and a sibling with a closed root.
 *  The innermost root holds the listening host with a slot in it. */
function build(modes: readonly Mode[]) {
  const page = document.createElement('div');
  document.body.append(page);
  const targets: Record<string, Element> = { page };
  let parent: Element | ShadowRoot = page;
  modes.forEach((mode, index) => {
    const outer = document.createElement('div');
    const light = document.createElement('button');
    outer.append(light);
    const sibling = document.createElement('div');
    const siblingButton = document.createElement('button');
    sibling.attachShadow({ mode: 'closed' }).append(siblingButton);
    parent.append(outer, sibling);
    parent = outer.attachShadow({ mode });
    Object.assign(targets, { [`host${index + 1}`]: outer, [`light${index + 1}`]: light, [`sibling${index + 1}`]: siblingButton });
  });
  const host = document.createElement('section');
  const inside = document.createElement('button');
  host.append(inside, document.createElement('slot'));
  parent.append(host);
  return { page, host, targets: { ...targets, inside, host } as Record<string, Element> };
}

describe('DocumentPointerListener', () => {
  const press = (target: Element) =>
    target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, cancelable: true }));
  const cases: ReadonlyArray<readonly [string, readonly Mode[], Readonly<Record<string, boolean>>]> = [
    ['the page', [], { inside: true, host: true, page: false }],
    ['an open root', ['open'], { inside: true, light1: true, host1: false, sibling1: false, page: false }],
    ['a closed root', ['closed'], { inside: true, host: true, light1: true, host1: false, sibling1: false, page: false }],
    ['two closed roots', ['closed', 'closed'],
      { inside: true, light1: false, light2: true, host1: false, host2: false, sibling1: false, sibling2: false, page: false }],
    ['an open root in a closed one', ['closed', 'open'],
      { inside: true, light1: false, light2: true, host1: false, host2: false, sibling2: false, page: false }],
    ['a closed root in an open one', ['open', 'closed'],
      { inside: true, light1: false, light2: true, host1: false, host2: false, sibling2: false, page: false }],
  ];
  for (const [name, modes, expected] of cases) {
    it(`handles each press once and knows whether it was inside, with the host in ${name}`, () => {
      const { page, host, targets } = build(modes);
      const seen: boolean[] = [];
      const pointer = new DocumentPointerListener(host, (event) => { seen.push(event.composedPath().includes(host)); });
      try {
        pointer.bind();
        for (const [target, inside] of Object.entries(expected)) {
          seen.length = 0;
          press(targets[target]!);
          expect(seen, target).to.deep.equal([inside]);
        }
        pointer.unbind();
        seen.length = 0;
        for (const target of Object.keys(expected)) press(targets[target]!);
        expect(seen.length, 'after unbind').to.equal(0);
      } finally {
        pointer.unbind();
        page.remove();
      }
    });
  }

  it('sees a press on content that reaches the inner root through two slots', () => {
    const { page, host, targets } = build(['closed', 'closed']);
    const through = document.createElement('slot');
    targets['light2']!.replaceWith(through);
    const seen: boolean[] = [];
    const pointer = new DocumentPointerListener(host, (event) => { seen.push(event.composedPath().includes(host)); });
    try {
      pointer.bind();
      press(targets['light1']!);
      expect(seen).to.deep.equal([true]);
    } finally {
      pointer.unbind();
      page.remove();
    }
  });
});
