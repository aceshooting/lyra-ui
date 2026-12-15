import { expect } from '@open-wc/testing';
import { sameApprovalArgs } from './approval-args.js';

describe('sameApprovalArgs', () => {
  it('treats NaN leaves as unchanged so a fresh equal snapshot keeps the draft', () => {
    expect(sameApprovalArgs({ x: NaN }, { x: NaN })).to.equal(true);
    expect(sameApprovalArgs([NaN, { y: NaN }], [NaN, { y: NaN }])).to.equal(true);
    expect(sameApprovalArgs(NaN, NaN)).to.equal(true);
  });

  it('keeps signed zeros equal, as the JSON comparison did, and still detects real changes', () => {
    expect(sameApprovalArgs({ x: 0 }, { x: -0 })).to.equal(true);
    expect(sameApprovalArgs({ x: NaN }, { x: 0 })).to.equal(false);
    expect(sameApprovalArgs({ x: 1 }, { x: 2 })).to.equal(false);
    expect(sameApprovalArgs({ x: 'NaN' }, { x: NaN })).to.equal(false);
  });
});
