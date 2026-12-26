import { expect } from '@open-wc/testing';
import { html, noChange, nothing, render } from 'lit';
import { PartType, type PartInfo } from 'lit/directive.js';
import { getDirectiveClass } from 'lit/directive-helpers.js';
import { rowAttributes } from '../components/data/table/table-row-attributes.js';
import { scrollRegion } from '../components/viewers/notebook-viewer/scroll-region-directive.js';

const elementPart = { type: PartType.ELEMENT } as PartInfo;

it('rejects element directives bound to an attribute value', () => {
  const host = document.createElement('div');
  expect(() => render(html`<p title=${rowAttributes(new Map([['data-a', '1']]))}></p>`, host)).to.throw('rowAttributes() belongs on an element');
  expect(() => render(html`<p title=${scrollRegion()}></p>`, document.createElement('div'))).to.throw('scrollRegion() belongs on an element');
});

it('leaves server markup untouched, where directives only render', () => {
  const Row = getDirectiveClass(rowAttributes(undefined))!;
  expect(new Row(elementPart).render(new Map([['data-a', '1']]))).to.equal(noChange);
  const Region = getDirectiveClass(scrollRegion())!;
  expect(new Region(elementPart).render()).to.equal(nothing);
});

it('replaces, keeps and clears the attributes a row received', () => {
  const host = document.createElement('div');
  const draw = (attributes: ReadonlyMap<string, string> | undefined) => {
    render(html`<p ${rowAttributes(attributes)}></p>`, host);
    return host.querySelector('p')!.getAttributeNames().sort();
  };
  expect(draw(new Map([['data-a', '1'], ['data-b', '2']]))).to.deep.equal(['data-a', 'data-b']);
  expect(draw(new Map([['data-b', '3'], ['data-c', '4']]))).to.deep.equal(['data-b', 'data-c']);
  expect(host.querySelector('p')!.getAttribute('data-b')).to.equal('3');
  expect(draw(undefined)).to.deep.equal([]);
});
