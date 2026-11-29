import { expect } from '@open-wc/testing';
import { sameEditorState, snapshotEditorState } from './image-editor-state.js';

it('captures detached, deeply frozen editor state without rounding crop geometry', () => {
  const input = { adjustments: { exposure: 15 }, aspect: 7 / 9, freeCrop: true, cropX: 43.125, cropScale: 46.75 };
  const state = snapshotEditorState(input);
  input.adjustments.exposure = 20;
  expect(Object.isFrozen(state)).to.equal(true);
  expect(Object.isFrozen(state.adjustments)).to.equal(true);
  expect([state.adjustments.exposure, state.aspect, state.freeCrop, state.cropX, state.cropScale])
    .to.deep.equal([15, 7 / 9, true, 43.125, 46.75]);
  expect(sameEditorState(state, snapshotEditorState(state))).to.equal(true);
  expect(sameEditorState(state, snapshotEditorState(input))).to.equal(false);
});

it('bounds edited values and ignores accessors, inherited properties and coercion', () => {
  const input = Object.create({ flipX: true }, {
    flipY: { value: true },
    cropX: { value: -10 },
    cropY: { value: '20' },
    cropScale: { value: Infinity },
    straighten: { value: -20 },
    turns: { value: -1 },
    aspect: { value: NaN },
    freeCrop: { value: 1 },
    adjustments: { value: {
      exposure: -123,
      vignette: -3,
      tint: Infinity,
      get warmth() { throw new Error('accessor'); },
    } },
  }) as unknown;
  const state = snapshotEditorState(input);
  expect(state).to.deep.equal({
    ...snapshotEditorState(null), flipY: true, cropX: 0, straighten: -10, turns: 3,
    adjustments: { ...snapshotEditorState(null).adjustments, exposure: -100 },
  });
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  expect(sameEditorState(snapshotEditorState(revoked.proxy), snapshotEditorState(null))).to.equal(true);
});
