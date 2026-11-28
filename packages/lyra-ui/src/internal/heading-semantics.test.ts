import { expect } from '@open-wc/testing';
import { hasHeadingSemantics, slotHoldsHeading, slottedElements } from './heading-semantics.js';

function element(markup: string): Element {
  const template = document.createElement('template');
  template.innerHTML = markup;
  return template.content.firstElementChild!;
}

describe('heading-semantics', () => {
  it('recognizes native headings and a leading explicit heading role only', () => {
    for (const markup of ['<h1></h1>', '<h6></h6>', '<div role="heading"></div>', '<span role=" Heading presentation"></span>']) {
      expect(hasHeadingSemantics(element(markup)), markup).to.equal(true);
    }
    for (const markup of ['<h7></h7>', '<header></header>', '<div role="presentation heading"></div>', '<div></div>', '<hgroup></hgroup>']) {
      expect(hasHeadingSemantics(element(markup)), markup).to.equal(false);
    }
  });

  it('reads direct slot children before the slot exists, then the flattened assignment', () => {
    const host = document.createElement('div');
    host.innerHTML = '<h2 slot="title">A</h2><span slot="other">B</span>';
    document.body.append(host);
    try {
      expect(slottedElements(host, 'title').map((el) => el.localName)).to.deep.equal(['h2']);
      expect(slotHoldsHeading(host, 'title')).to.equal(true);
      expect(slotHoldsHeading(host, 'other')).to.equal(false);

      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = '<slot name="other"></slot>';
      expect(slotHoldsHeading(host, 'title'), 'a root not rendering the slot still reads the children').to.equal(true);
      expect(slottedElements(host, 'other').map((el) => el.localName)).to.deep.equal(['span']);
    } finally {
      host.remove();
    }
  });
});
