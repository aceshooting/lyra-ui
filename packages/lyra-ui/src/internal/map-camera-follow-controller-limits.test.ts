import { expect } from '@open-wc/testing';
import { prepareMapCameraFollow, startMapCameraFollow, type MapCameraFollowOwner,
  type MapCameraFollowSnapshot } from './map-camera-follow-controller.js';
import type { MapCameraFollowFrame, MapCameraFollowStamp } from './fixtures/map-camera-follow-scene.js';

function follow() {
  const state = { current: true, unreadableFrames: false, released: 0, lateRelease: false };
  const published: MapCameraFollowSnapshot[] = [];
  let deliver!: (frame: MapCameraFollowFrame) => void;
  const identity = Object.freeze({});
  const stamp: MapCameraFollowStamp = { owner: identity, context: 1, style: 1, view: 1, position: 1, placement: 1 };
  const plan = prepareMapCameraFollow({ objectId: 'vehicle', mode: 'geographic-visual' }, {
    current: () => state.current,
    capture: () => ({ center: [0, 0], zoom: 8, bearing: 0, pitch: 60 }),
    reducedMotion: () => false,
    scene: {
      target: () => ({ kind: 'eligible', objectKind: 'model', positionRevision: 1, center: [0, 0], altitude: 0, altitudeReference: 'sea-level' }),
      subscribeTargets: () => () => { state.released += 1; },
      watchTarget: () => () => { state.released += 1; },
      subscribeFrames: (_id, listener) => { deliver = listener; return () => { state.released += 1; }; },
      current: () => true,
      requestFrame: () => {},
    },
  });
  const owner: MapCameraFollowOwner = {
    current: () => state.current, prepareGround: () => ({}), commitGround: () => true,
    preparePan: () => ({}), commitPan: () => true, publish: (snapshot) => { published.push(snapshot); },
  };
  const runner = startMapCameraFollow(plan, owner);
  const frame = (serial: number): MapCameraFollowFrame => ({ serial, stamp, profile: {}, result: { status: 'pending' }, width: 640, height: 480 });
  return { state, published, runner, frame, deliver: (value: MapCameraFollowFrame) => deliver(value) };
}

describe('map camera follow frame limits', () => {
  it('ignores a frame whose serial is not a whole number', () => {
    const { published, deliver, frame, runner } = follow();
    const before = published.length;
    deliver(frame(0.5));
    expect(published.length).to.equal(before);
    runner.dispose();
  });

  it('reports the engine as unavailable once when a frame cannot be read', () => {
    const { published, deliver, state, frame, runner } = follow();
    const unreadable = { ...frame(2), get stamp(): never { throw new Error('denied'); } };
    deliver(unreadable);
    deliver(frame(3));
    expect(runner.snapshot).to.deep.include({ status: 'unavailable', reason: 'engine' });
    expect(published.filter((snapshot) => snapshot.reason === 'engine')).to.have.length(1);
    expect(state.released).to.equal(3);
  });

  it('retires without publishing when its owner ended before the failure', () => {
    const { published, deliver, state, frame, runner } = follow();
    const before = published.length;
    deliver({ ...frame(2), get stamp(): never { state.current = false; throw new Error('denied'); } });
    expect([published.length, state.released]).to.deep.equal([before, 3]);
    runner.dispose();
    expect(state.released).to.equal(3);
  });
});
