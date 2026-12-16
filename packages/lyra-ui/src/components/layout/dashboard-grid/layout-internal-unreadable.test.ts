import { expect } from '@open-wc/testing';
import { snapshotDashboardLayout } from './layout-internal.js';

it('reads no cells from a layout whose length is unusable', () => {
  const cells = [{ cellId: 'a', x: 0, y: 0, w: 1, h: 1 }, { cellId: 'b', x: 1, y: 0, w: 1, h: 1 }];
  const unreadable = new Proxy(cells, { get: (target, key, receiver) => {
    if (key === 'length') throw new Error('unreadable');
    return Reflect.get(target, key, receiver) as unknown;
  }, getOwnPropertyDescriptor: (target, key) => {
    if (key === 'length') throw new Error('unreadable');
    return Reflect.getOwnPropertyDescriptor(target, key);
  } });
  let omitted = 0;
  expect(snapshotDashboardLayout(unreadable, count => { omitted += count; })).to.deep.equal([]);
  expect(snapshotDashboardLayout(cells, count => { omitted += count; }).length).to.equal(2);
  expect(omitted).to.equal(0);
});
