import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { sameEditorState, snapshotEditorState } from './image-editor-state.js';

it('normalizes arbitrary numeric edits into finite, idempotent snapshots', async () => {
  const number = fc.double();
  await fc.assert(fc.property(fc.record({
    adjustments: fc.record({ exposure: number, vignette: number }),
    aspect: number, cropScale: number, cropX: number, cropY: number, straighten: number, turns: number,
    freeCrop: fc.boolean(), flipX: fc.boolean(), flipY: fc.boolean(),
  }), input => {
    const state = snapshotEditorState(input);
    expect(sameEditorState(state, snapshotEditorState(state))).to.equal(true);
    expect(state.adjustments.exposure).to.be.within(-100, 100);
    expect(state.adjustments.vignette).to.be.within(0, 100);
    expect(Number.isFinite(state.aspect) && state.aspect >= 0).to.equal(true);
    expect(state.cropScale).to.be.within(1, 100);
    expect(state.cropX).to.be.within(0, 100);
    expect(state.cropY).to.be.within(0, 100);
    expect(state.straighten).to.be.within(-10, 10);
    expect(Number.isInteger(state.turns)).to.equal(true);
    expect(state.turns).to.be.within(0, 3);
  }), propertyRuns());
});
