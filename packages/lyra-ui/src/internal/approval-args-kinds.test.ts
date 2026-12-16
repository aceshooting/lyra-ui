import { expect } from '@open-wc/testing';
import { sameApprovalArgs } from './approval-args.js';

it('tells lists, records and other objects apart when comparing arguments', () => {
  const when = new Date(0);
  const cases: [unknown, unknown, boolean][] = [
    [[1, [2]], [1, [2]], true], [[1, 2], [1], false], [[1], { 0: 1 }, false], [{ 0: 1 }, [1], false],
    [{ a: { b: 1 } }, { a: { b: 1 } }, true], [{ a: when }, { a: new Date(0) }, false], [{ a: {} }, { a: new Map() }, false],
  ];
  expect(cases.map(([before, after]) => sameApprovalArgs(before, after))).to.deep.equal(cases.map(([, , same]) => same));
});

it('treats unreadable arguments as changed', () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  expect(sameApprovalArgs({ path: revoked.proxy }, { path: {} })).to.equal(false);
  expect(sameApprovalArgs({ path: {} }, { path: {} })).to.equal(true);
});
