import { expect } from '@open-wc/testing';
import { sceneBackingHarness, sceneStateHarness, sceneTarget } from '../../test/map-scene-session-fixtures.js';
import { createMapSceneSessionFacade } from './fixtures/map-scene-session.js';
import type { MapSceneSessionState, SceneTargetEntry, SceneTargetProjection } from './map-scene-contract.js';

function setup() {
  const h = sceneStateHarness();
  h.set([sceneTarget()]);
  const facade = createMapSceneSessionFacade({ connection: h.connection });
  expect(facade.bindState(h.state)).to.equal(true);
  return { h, facade, a: facade.attachment, backing: sceneBackingHarness(h) };
}
const throws = (run: () => unknown): boolean => { try { run(); return false; } catch { return true; } };

describe('map scene session revisions and superseded frames', () => {
  it('refuses state whose revisions move backwards or stand still under a change', () => {
    const { h, facade, a } = setup();
    try {
      const moved = sceneTarget('target', 5, 2);
      const { acceptedSceneRevision, registryRevision } = h.snapshot;
      const rejected: ReadonlyArray<readonly [readonly SceneTargetEntry[], { acceptedSceneRevision: number; registryRevision: number }]> = [
        [[moved], { acceptedSceneRevision: acceptedSceneRevision + 1, registryRevision: registryRevision - 1 }],
        [[moved], { acceptedSceneRevision: acceptedSceneRevision + 1, registryRevision }],
        [[moved], { acceptedSceneRevision, registryRevision: registryRevision + 1 }],
        [[sceneTarget('target', 5, 1)], { acceptedSceneRevision: acceptedSceneRevision + 1, registryRevision: registryRevision + 1 }],
      ];
      for (const [targets, revisions] of rejected) {
        h.set(targets, { ...revisions, notify: false });
        expect(throws(() => a.target('target')), JSON.stringify(revisions)).to.equal(true);
      }
      h.set([moved], { acceptedSceneRevision: acceptedSceneRevision + 2, registryRevision: registryRevision + 2 });
      const found = a.target('target');
      expect(found.status === 'accepted' && found.target === moved).to.equal(true);
    } finally { facade.close(); }
  });

  it('does not report an unsupported entry that only changed identity', () => {
    const { h, facade, a } = setup();
    try {
      const line = (): SceneTargetEntry => Object.freeze({ id: 'path', kind: 'path' });
      const target = h.snapshot.targets[0]!;
      h.set([target, line()]);
      const changes: string[][] = [];
      a.subscribeTargets(notice => changes.push([...notice.changedIds]));
      h.set([target, line()]);
      expect(changes).to.deep.equal([]);
      expect(a.target('path').status).to.equal('unsupported-kind');
      h.set([target]);
      expect(changes).to.deep.equal([['path']]);
    } finally { facade.close(); }
  });

  it('answers every projection status and rejects an unknown one', () => {
    const { facade, a, backing } = setup();
    try {
      facade.promote(backing.backing);
      const frame = backing.frame(1);
      backing.emit(frame);
      for (const status of ['terrain-pending', 'terrain-unavailable', 'model-pending', 'visibility-pending', 'clipped', 'occluded', 'unavailable', 'lost']) {
        backing.setProjection(Object.freeze({ acceptedPositionRevision: 1, status, visible: false }) as SceneTargetProjection);
        expect(a.projectTarget(frame, 'target')?.status, status).to.equal(status === 'lost' ? undefined : status);
      }
    } finally { facade.close(); }
  });

  it('never accepts a frame from a second owner', () => {
    const { h, facade, a, backing } = setup();
    try {
      const serials: number[] = [];
      a.subscribeCompletedFrames(frame => serials.push(frame.stamp.paintFrameSerial));
      facade.promote(backing.backing);
      const first = backing.frame(1);
      backing.emit(first);
      const next = sceneBackingHarness(h);
      facade.promote(next.backing);
      const receipt = sceneTarget();
      next.emit(first);
      expect(a.current(first, receipt)).to.equal(false);
      next.emit(next.frame(2));
      expect(serials).to.deep.equal([1, 2]);
    } finally { facade.close(); }
  });

  it('delivers only the newest frame that still matches the state once its watches are ready', () => {
    for (const [name, emit, expected] of [
      ['older after newer', (_h, backing) => { backing.emit(backing.frame(3)); backing.emit(backing.frame(2)); }, [3]],
      ['state moved between frames', (h, backing) => {
        backing.emit(backing.frame(5)); h.set([sceneTarget('target', 1, 2)], { notify: false }); backing.emit(backing.frame(4));
      }, [4]],
      ['state moved after the last frame', (h, backing) => {
        backing.emit(backing.frame(1)); h.set([sceneTarget('target', 1, 2)], { notify: false });
      }, []],
    ] as ReadonlyArray<readonly [string, (h: ReturnType<typeof sceneStateHarness>, backing: ReturnType<typeof sceneBackingHarness>) => void, number[]]>) {
      const { h, facade, a, backing } = setup();
      try {
        const serials: number[] = [];
        a.subscribeCompletedFrames(frame => serials.push(frame.stamp.paintFrameSerial));
        a.watchTarget('target');
        let emitted = false;
        backing.hooks.watch = () => { if (!emitted) { emitted = true; emit(h, backing); } };
        facade.promote(backing.backing);
        expect(serials, name).to.deep.equal(expected);
      } finally { facade.close(); }
    }
  });

  it('keeps the newest backing when releasing the old one promotes another', () => {
    const { h, facade, a, backing } = setup();
    try {
      const skipped = sceneBackingHarness(h), newest = sceneBackingHarness(h);
      facade.promote(backing.backing);
      backing.hooks.release = () => { facade.promote(newest.backing); };
      facade.promote(skipped.backing);
      expect([skipped.subscriptions, newest.subscriptions, backing.releases]).to.deep.equal([0, 1, 1]);
      const serials: number[] = [];
      a.subscribeCompletedFrames(frame => serials.push(frame.stamp.paintFrameSerial));
      newest.emit(newest.frame(1));
      expect(serials).to.deep.equal([1]);
    } finally { facade.close(); }
  });

  it('ignores a state notification kept after the session closed', () => {
    const h = sceneStateHarness();
    h.set([sceneTarget()]);
    let notify: (() => void) | undefined;
    const state: MapSceneSessionState = Object.freeze({ connection: h.connection, capture: () => h.state.capture(),
      subscribe(listener: () => void) { notify = listener; return h.state.subscribe(listener); } });
    const facade = createMapSceneSessionFacade({ connection: h.connection });
    facade.bindState(state);
    let notices = 0;
    facade.attachment.subscribeTargets(() => { notices++; });
    facade.close();
    const captures = h.captures;
    h.set([sceneTarget('other', 2, 3)], { notify: false });
    notify!();
    expect([notices, h.captures]).to.deep.equal([0, captures]);
    expect(facade.attachment.target('other').status).to.equal('absent');
  });
});
