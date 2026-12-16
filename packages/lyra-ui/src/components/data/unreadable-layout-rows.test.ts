import { expect } from '@open-wc/testing';
import { layoutChord } from './chord/chord-layout.js';
import { countSankeyCrossings, layoutSankey } from './sankey/sankey-layout.js';

/** A list whose own properties cannot be inspected, such as one behind a failing proxy. */
const unreadable = <T>(): T[] => new Proxy([] as T[], { getOwnPropertyDescriptor: () => { throw new Error('unreadable'); } });

it('lays out no chord diagram from entities or a matrix it cannot read', () => {
  const entities = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  const matrix = [[0, 1], [1, 0]];
  expect(layoutChord(unreadable(), matrix).status).to.equal('invalid');
  expect(layoutChord(entities, unreadable()).status).to.equal('invalid');
  expect(layoutChord(entities, 'none' as unknown as number[][]).status).to.equal('invalid');
  expect(layoutChord(entities, [[0, 1]]).status).to.equal('invalid');
  expect(layoutChord(entities, matrix).status).to.equal('ready');
});

it('lays out no flow diagram from unreadable nodes and no ribbons from unreadable links', () => {
  const nodes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  const links = [{ id: 'ab', source: 'a', target: 'b', value: 1 }] as unknown as Parameters<typeof layoutSankey>[1];
  expect(layoutSankey(unreadable(), links, 100, 100).nodes.length).to.equal(0);
  expect(layoutSankey(nodes, unreadable(), 100, 100).links.length).to.equal(0);
  expect(layoutSankey(nodes, links, 100, 100).links.length).to.equal(1);
});

it('counts only crossings between flows whose stages are known', () => {
  const rank = new Map([['a', { stage: 0, order: 0 }], ['b', { stage: 0, order: 1 }], ['x', { stage: 1, order: 0 }], ['y', { stage: 1, order: 1 }]]);
  const crossing = [{ source: 'a', target: 'y' }, { source: 'b', target: 'x' }];
  expect(countSankeyCrossings(crossing, rank)).to.equal(1);
  expect(countSankeyCrossings([...crossing, { source: 'a', target: 'gone' }, { source: 'gone', target: 'x' }], rank)).to.equal(1);
});
