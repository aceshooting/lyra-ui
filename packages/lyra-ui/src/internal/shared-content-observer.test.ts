import { expect } from '@open-wc/testing';
import { followContent } from './shared-content-observer.js';

const settle = () => new Promise((resolve) => setTimeout(resolve));

it('tells each host about its own content only, until it stops', async () => {
  const [outer, inner, other] = [0, 1, 2].map(() => document.createElement('div')) as [HTMLDivElement, HTMLDivElement, HTMLDivElement];
  outer.append(inner);
  const heard: string[] = [];
  const stop = followContent(inner, (records) => heard.push(`inner ${records.length}`));
  followContent(outer, (records) => heard.push(`outer ${records.length}`));
  followContent(other, (records) => heard.push(`other ${records.length}`));
  inner.append('text');
  inner.firstChild!.nodeValue = 'changed';
  await settle();
  expect(heard.sort()).to.deep.equal(['inner 2', 'outer 2']);
  heard.length = 0;
  stop!();
  inner.append(document.createElement('b'));
  await settle();
  expect(heard).to.deep.equal(['outer 1']);
  heard.length = 0;
  (inner.lastChild as Element).slot = 'start';
  await settle();
  expect(heard).to.deep.equal(['outer 1']);
});

it('does nothing in a document without a window', () => {
  expect(followContent(document.implementation.createHTMLDocument('').createElement('div'), () => undefined)).to.equal(undefined);
});
