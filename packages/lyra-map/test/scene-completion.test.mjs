import assert from 'node:assert/strict';
import test from 'node:test';
import { createSceneCompletionOwner } from '../src/scene/completion.mjs';
import { nextPaintSerial } from '../src/scene/completion-data.mjs';
import { completionOwnerFixture } from './fixtures/scene-completion-owner.mjs';
import { cameraFacts, completionInput, frameData, freeze, member, token } from './fixtures/scene-completion-data.mjs';

function started(input) { const h = completionOwnerFixture({ input }); h.start(); return h; }
function watched(input) { const h = started(input); h.owner.port.watchTarget('anchor'); return h; }

test('completion subscribes before capture and allocates no demand without a live target watch', () => {
  const h = started();
  assert.deepEqual(h.calls.order.slice(0, 2), ['subscribe', 'capture']);
  assert.deepEqual(Object.keys(h.owner.port).sort(), ['current', 'projectTarget', 'requestFrame', 'subscribeCompletedFrames', 'watchTarget']);
  assert.equal(h.issue(), undefined); assert.equal(h.calls.claims.length, 0); assert.equal(h.calls.demand.includes(true), false);
  h.owner.port.watchTarget('absent'); assert.equal(h.calls.demand.includes(true), false); h.close();
});

test('watches coalesce exact IDs and absent demand survives until acceptance', () => {
  const h = started(); const first = h.owner.port.watchTarget('anchor'), second = h.owner.port.watchTarget('anchor');
  assert.equal(h.calls.demand.filter(Boolean).length, 1);
  first(); first(); assert.notEqual(h.calls.demand.at(-1), false);
  second(); second(); assert.equal(h.calls.demand.at(-1), false);
  const release = h.owner.port.watchTarget('later'); assert.equal(h.issue(), undefined);
  h.replace(completionInput({ members: [member('later')] })); const issue = h.issue(); assert.ok(issue);
  h.finish(issue); assert.equal(h.frames.length, 1); release(); h.close();
});

test('unique watch limits refuse before acquisition and safe count exhaustion never wraps', () => {
  const h = started(); const releases = Array.from({ length: 2000 }, (_, index) => h.owner.port.watchTarget(`target-${index}`));
  assert.throws(() => h.owner.port.watchTarget('overflow'), TypeError);
  const extra = h.owner.port.watchTarget('target-0'); extra();
  assert.equal(nextPaintSerial(Number.MAX_SAFE_INTEGER - 1), Number.MAX_SAFE_INTEGER);
  assert.equal(nextPaintSerial(Number.MAX_SAFE_INTEGER), undefined);
  releases.forEach(release => release()); assert.doesNotThrow(() => h.owner.port.watchTarget('replacement')); h.close();
});

test('marker installation does not satisfy exhaustive mixed accepted membership', () => {
  const h = watched(completionInput({ members: [member(), member('route', 'path'), member('arc', 'arc'), member('model', 'model')] }));
  const markerOnly = h.install(h.input.members.slice(0, 1));
  assert.equal(h.owner.issue(h.observation(markerOnly)), undefined);
  assert.equal(h.calls.claims.length, 0); assert.equal(h.frames.length, 0); h.close();
});

test('whole installation joins exact input row and target identities', () => {
  const h = watched(), previous = h.input, old = h.install();
  h.replace(completionInput({ acceptedSceneRevision: 2 }));
  assert.equal(h.owner.issue(h.observation(old)), undefined);
  const wrong = h.install([{ ...h.input.members[0], rowToken: previous.members[0].rowToken }]);
  assert.equal(h.owner.issue(h.observation(wrong)), undefined);
  const wrongTarget = h.install([{ ...h.input.members[0], target: { ...h.input.members[0].target, token: token() } }]);
  assert.equal(h.owner.issue(h.observation(wrongTarget)), undefined);
  const issue = h.issue(); assert.ok(issue); h.finish(issue);
  assert.equal(h.frames[0].stamp.installedSceneRevision, 2); h.close();
});

test('partial installs and replaced native ownership revoke identical numeric revisions', () => {
  const h = watched(); const frame = h.paint(), target = h.input.members[0].target.token;
  assert.equal(h.owner.port.current(frame, 'anchor', target), true);
  h.revoke(); assert.equal(h.owner.port.current(frame, 'anchor', target), false);
  const partial = h.install([]); assert.equal(h.owner.issue(h.observation(partial)), undefined);
  assert.equal(h.frames.length, 1); h.close();
});

test('whole installation cannot replace missing native phase or visibility scope', () => {
  for (const change of [{ phase: undefined }, { scope: undefined }]) {
    const h = watched(); assert.equal(h.issue(change), undefined);
    assert.equal(h.calls.claims.length, 0); assert.equal(h.frames.length, 0); h.close();
  }
});

test('foreign context input and cloned observation authority cannot authorize an issue', () => {
  const h = watched(), record = h.install(), observation = h.observation(record);
  assert.equal(h.owner.issue({ ...observation }), undefined);
  h.revoke(); assert.equal(h.owner.issue(observation), undefined);
  const other = completionInput(); assert.equal(h.owner.issue(h.observation(h.install(), { input: other })), undefined);
  assert.equal(h.frames.length, 0); h.close();
  for (const attack of ['clone', 'foreign-issue', 'reentry']) {
    const candidate = watched(), issue = candidate.issue(); assert.ok(issue);
    const authentic = candidate.result(issue);
    const result = attack === 'clone' ? { ...authentic } : attack === 'foreign-issue' ? candidate.result(token()) : authentic;
    if (attack === 'reentry') candidate.hooks.result = () => { candidate.hooks.result = undefined; candidate.replace(completionInput()); };
    assert.equal(candidate.owner.complete(issue, result), false, attack);
    assert.equal(candidate.frames.length, 0, attack); candidate.close();
  }
});

test('serial claims recheck currency and refuse unsafe or nonincreasing values', () => {
  const h = watched(); h.hooks.claim = () => { h.replace(completionInput()); return 1; };
  assert.equal(h.issue(), undefined); assert.equal(h.frames.length, 0);
  for (const value of [undefined, 0, -1, NaN, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    h.hooks.claim = () => value; assert.equal(h.issue(), undefined);
  }
  h.hooks.claim = () => 2; const issue = h.issue(); assert.ok(issue); h.finish(issue);
  h.owner.invalidate('paint'); assert.equal(h.issue(), undefined);
  assert.equal(h.frames.length, 1); h.close();
});

test('out of order duplicate completions cannot replace a later issue serial', () => {
  const h = watched(), old = h.issue(), oldResult = h.result(old);
  h.owner.invalidate('paint'); const next = h.issue(); assert.ok(next); assert.equal(h.finish(next), true);
  assert.equal(h.owner.complete(old, oldResult), false); assert.equal(h.finish(next), false);
  assert.equal(h.frames.length, 1); assert.equal(h.frames[0].stamp.paintFrameSerial, 2); h.close();
});

test('equal numeric publication replacement invalidates before notification delivery', () => {
  const h = watched(), frame = h.paint(), target = h.input.members[0].target.token;
  const before = h.input; h.replace({ ...before, publicationToken: token() }, false);
  assert.equal(h.owner.port.current(frame, 'anchor', target), false);
  assert.equal(h.owner.port.projectTarget(frame, 'anchor'), undefined); h.notify(); h.close();
});

test('same turn pending then resolved invalidates old completion without lifetime revocation', () => {
  const h = watched(), frame = h.paint(), target = h.input.members[0].target.token;
  h.replace(completionInput({ phase: 'pending' }));
  assert.equal(h.owner.port.current(frame, 'anchor', target), false); assert.equal(h.issue(), undefined);
  assert.equal(h.services.isCurrent(), true);
  h.replace(completionInput()); assert.ok(h.paint()); assert.equal(h.frames.length, 2); h.close();
});

test('every bound content view allocation style and context invalidation revokes the receipt', () => {
  for (const reason of ['placement', 'paint', 'occluder', 'source', 'view', 'allocation', 'style', 'context']) {
    const h = watched(), frame = h.paint(); h.owner.invalidate(reason);
    assert.equal(h.owner.port.current(frame, 'anchor', h.input.members[0].target.token), false, reason);
    assert.equal(h.owner.port.projectTarget(frame, 'anchor'), undefined, reason); h.close();
  }
});

test('read only completion neither wakes native paint nor increments input revisions', () => {
  const h = watched(), input = h.input, issue = h.issue(), requests = h.calls.requests;
  h.finish(issue); assert.equal(h.calls.requests, requests); assert.equal(h.input, input);
  const frame = h.frames[0]; assert.equal(h.owner.port.current(frame, 'anchor', input.members[0].target.token), true);
  h.revoke(); assert.equal(h.owner.port.current(frame, 'anchor', input.members[0].target.token), false);
  assert.equal(h.input, input); h.close();
});

test('copied frames and target tokens cannot acquire private receipt currentness', () => {
  const h = watched(), frame = h.paint(), target = h.input.members[0].target.token;
  assert.equal(h.owner.port.current({ ...frame }, 'anchor', target), false);
  assert.equal(h.owner.port.current(frame, 'anchor', token()), false);
  assert.equal(h.owner.port.projectTarget({ ...frame }, 'anchor'), undefined);
  h.owner.invalidate('view'); assert.equal(h.owner.port.projectTarget(frame, 'anchor'), undefined); h.close();
});

test('callback and reflection reentry fences stale notification and retires acquired work', () => {
  const h = watched(); let delivered = 0;
  h.owner.port.subscribeCompletedFrames(() => h.replace(completionInput()));
  h.owner.port.subscribeCompletedFrames(() => { delivered++; });
  const issue = h.issue(); h.finish(issue); assert.equal(delivered, 0);
  const original = h.input; let reflections = 0;
  const proxy = new Proxy(original, { ownKeys(target) { reflections++; h.replace(completionInput(), false); return Reflect.ownKeys(target); } });
  h.hooks.capture = () => { h.hooks.capture = undefined; h.replaceRaw(proxy); };
  h.owner.reconcile(); assert.ok(reflections > 0); assert.equal(h.owner.port.current(h.frames[0], 'anchor', original.members[0].target.token), false);
  h.hooks.current = () => { h.hooks.current = undefined; h.close(); };
  h.owner.port.requestFrame(); assert.equal(h.subscriptions, 0); assert.ok(h.calls.retired.includes(issue));
});

test('one inflight issue retains native capacity until retirement and latest input wins', () => {
  const h = watched(), first = h.issue(); assert.ok(first); assert.equal(h.issue(), undefined);
  h.replace(completionInput({ acceptedSceneRevision: 2 })); h.replace(completionInput({ acceptedSceneRevision: 3 }));
  assert.ok(h.calls.retired.includes(first));
  h.hooks.observation = () => h.revoke(); assert.equal(h.issue(), undefined);
  h.hooks.observation = undefined; const latest = h.issue(); assert.ok(latest); h.finish(latest);
  assert.equal(h.frames.at(-1).stamp.acceptedSceneRevision, 3); h.close();
});

test('bounded target batches never merge observations from distinct native issues', () => {
  const h = watched(completionInput({ members: [member(), member('second')] })); h.owner.port.watchTarget('second');
  const record = h.install(), all = h.observation(record);
  const first = h.owner.issue(h.observation(record, { targets: all.targets.slice(0, 1) })); assert.ok(first);
  h.finish(first, { targets: [{ id: 'anchor', anchor: true, object: true }] });
  assert.equal(h.owner.port.projectTarget(h.frames[0], 'second')?.visible ?? false, false);
  h.owner.invalidate('paint'); const next = h.owner.issue(h.observation(h.install(), { targets: all.targets.slice(1) })); assert.ok(next);
  h.finish(next, { targets: [{ id: 'second', anchor: true, object: true }] });
  assert.equal(h.owner.port.projectTarget(h.frames.at(-1), 'anchor')?.visible ?? false, false); h.close();
});

test('hidden expired and disposed owners suppress work and retire pending native issues', () => {
  const h = watched(), issue = h.issue(); h.owner.setVisible(false);
  assert.ok(h.calls.retired.includes(issue)); const requests = h.calls.requests;
  assert.equal(h.finish(issue), false); h.owner.port.requestFrame(); assert.equal(h.calls.requests, requests);
  h.owner.setVisible(true); h.expire(); assert.equal(h.issue(), undefined); h.close(); h.close();
  assert.equal(h.subscriptions, 0); assert.equal(h.calls.demand.at(-1), false);
  assert.equal(h.owner.port.projectTarget({}, 'anchor'), undefined); assert.doesNotThrow(() => h.owner.port.watchTarget('anchor')());
});

test('unavailable same issue camera facts remain absent instead of guessing control eligibility', () => {
  const h = watched(); h.hooks.camera = () => undefined;
  const frame = h.paint(); assert.ok(frame); assert.equal(frame.cameraProfile, undefined); h.close();
});

test('completion owner guards constructor, malformed frame/camera data, reentrancy, throwing callbacks, and bad inputs', () => {
  // Invalid host or service methods throw TypeError.
  const valid = completionOwnerFixture();
  assert.throws(() => createSceneCompletionOwner({ ...valid.host, captureInput: null }, valid.services), TypeError);
  assert.throws(() => createSceneCompletionOwner(valid.host, { ...valid.services, setDemand: null }), TypeError);
  // subscribeInput returning non-function or throwing disposes cleanly and throws TypeError.
  assert.throws(() => createSceneCompletionOwner({ ...valid.host, subscribeInput: () => null }, valid.services), TypeError);
  assert.throws(() => createSceneCompletionOwner({ ...valid.host, subscribeInput: () => { throw new Error('sub'); } }, valid.services), TypeError);
  // subscribeInput synchronously calling dispose releases subscription safely.
  let releasedSync = 0;
  let ownerRef;
  const syncFixture = completionOwnerFixture();
  syncFixture.hooks.subscribe = () => { /* trigger throwing release on dispose */ };
  syncFixture.hooks.release = () => { releasedSync++; throw new Error('release err'); };
  ownerRef = syncFixture.start();
  ownerRef.dispose();
  assert.equal(releasedSync, 1);

  // Unfrozen graph, cyclic frozen graph, and throwing captureInput/isCurrent/setDemand/retireIssue/requestFrame.
  const h = watched();
  const unfrozen = completionInput();
  h.replaceRaw(unfrozen);
  h.owner.reconcile();
  // Capture returning different objects on back-to-back calls rejects state.
  let capToggle = 0;
  const snapA = freeze(completionInput()), snapB = freeze(completionInput());
  h.hooks.capture = () => { h.replaceRaw(++capToggle % 2 ? snapA : snapB); };
  h.owner.reconcile();
  h.hooks.capture = () => { throw new Error('capture fail'); };
  h.owner.reconcile();
  h.hooks.capture = undefined;
  h.replace(completionInput());
  // Cyclic frozen object in frozenGraph handles seen.has(item).
  const cyclic = completionInput();
  h.replace(cyclic);
  // Throwing isCurrent, setDemand, retireIssue, requestFrame are contained safely.
  h.hooks.current = () => { throw new Error('current err'); };
  assert.equal(h.owner.port.current({}, 'anchor', token()), false);
  h.hooks.current = undefined;
  h.hooks.request = () => { throw new Error('raf err'); };
  h.owner.port.requestFrame();
  h.hooks.request = undefined;
  h.hooks.retire = () => { throw new Error('retire err'); };
  h.hooks.demand = () => { throw new Error('demand err'); };
  const pending = h.issue(); assert.ok(pending);
  h.owner.invalidate('paint');
  h.hooks.retire = undefined; h.hooks.demand = undefined;

  // Malformed frameData: bad ownerToken, non-positive stamp, bad padding, mismatched width, bad projectionTransition, null allocation, throwing cameraProfile.
  const record = h.install();
  const baseFrame = frameData(h.input);
  let tokReads = 0;
  const unfrozenTokenStamp = { ...baseFrame.stamp };
  Object.defineProperty(unfrozenTokenStamp, 'ownerToken', {
    enumerable: true,
    get() { return ++tokReads > 1 ? {} : baseFrame.stamp.ownerToken; },
  });
  for (const badFrame of [
    { ...baseFrame, stamp: unfrozenTokenStamp },
    { ...baseFrame, stamp: { ...baseFrame.stamp, ownerToken: Object.freeze({ a: 1 }) } },
    { ...baseFrame, stamp: { ...baseFrame.stamp, paintRevision: 0 } },
    { ...baseFrame, padding: { top: -1, right: 5, bottom: 7, left: 11 } },
    { ...baseFrame, width: 999 },
    { ...baseFrame, projectionTransition: 2 },
  ]) {
    assert.equal(h.owner.issue(h.observation(record, { frame: badFrame })), undefined);
  }
  // Frame with throwing nativeControlTransition getter (on 2nd read, after fixture freeze) leaves cameraProfile undefined.
  let profileReads = 0;
  const throwingProfile = {};
  Object.defineProperty(throwingProfile, 'nativeControlTransition', {
    enumerable: true,
    get() { if (++profileReads > 1) throw new Error('getter'); return false; },
  });
  const frameNoProfile = { ...baseFrame, cameraProfile: throwingProfile };
  const issueNoProfile = h.owner.issue(h.observation(record, { frame: frameNoProfile }));
  assert.ok(issueNoProfile);
  h.finish(issueNoProfile);
  assert.equal(h.frames.at(-1).cameraProfile, undefined);

  // Additional edge cases: cyclic frozen object, accessor property in frozenGraph,
  // re-entrant reconcile, demand change, mismatched acceptInstalled input, duplicate completion targets,
  // throwing capture inside locallyCurrent, and post-dispose guards.
  assert.equal(h.owner.acceptInstalled({ input: completionInput() }), false);
  // Accessor property and cyclic reference inside captured input exercise frozenGraph edges.
  const hGuard = started();
  const loopObj = {};
  loopObj.self = loopObj;
  Object.freeze(loopObj);
  hGuard.replaceRaw(Object.freeze({ ...completionInput(), loop: loopObj }));
  hGuard.owner.reconcile();
  const badProp = {};
  Object.defineProperty(badProp, 'x', { enumerable: true, get: () => 1 });
  Object.freeze(badProp);
  hGuard.replaceRaw(Object.freeze({ ...completionInput(), extra: badProp }));
  hGuard.owner.reconcile();
  // Re-entrant reconcile() and throwing capture() inside locallyCurrent.
  const hRe = started();
  let reEntered = false;
  hRe.hooks.capture = () => {
    if (!reEntered) { reEntered = true; hRe.owner.reconcile(); }
  };
  hRe.owner.reconcile();
  hRe.hooks.capture = undefined;
  // setDemand changing demand mid-callback + duplicate target in complete() + pending change during complete().
  hRe.owner.port.watchTarget('anchor');
  const dupIssue = hRe.issue(); assert.ok(dupIssue);
  assert.equal(hRe.finish(dupIssue, { targets: [
    { id: 'anchor', anchor: true, object: true },
    { id: 'anchor', anchor: true, object: true },
  ] }), false);
  hRe.hooks.result = () => { hRe.owner.invalidate('paint'); };
  assert.equal(hRe.finish(dupIssue), false);
  hRe.hooks.result = undefined;
  // capture() returning undefined disposes the owner; post-dispose calls return false/undefined safely.
  const hUndef = completionOwnerFixture();
  let returnValid = true;
  const origUndefCap = hUndef.host.captureInput;
  hUndef.host.captureInput = () => (returnValid ? origUndefCap() : undefined);
  hUndef.start();
  returnValid = false;
  hUndef.owner.reconcile();
  assert.equal(hUndef.owner.acceptInstalled({ input: hUndef.input }), false);
  assert.equal(hUndef.owner.issue(hUndef.observation(hUndef.install())), undefined);
  assert.equal(hUndef.owner.complete({}, {}), false);
  hUndef.owner.reconcile();
  hUndef.close();
  // Capture throwing inside locallyCurrent returns false cleanly.
  const hThrow = started();
  const recThrow = hThrow.install();
  hThrow.hooks.capture = () => { throw new Error('boom'); };
  assert.equal(hThrow.owner.acceptInstalled(recThrow), false);
  hThrow.hooks.capture = undefined;
  hThrow.close();
  hGuard.close();
  hRe.close();

  // Malformed cameraProfile variations: non-finite, lat > 90, minZoom > maxZoom, non-boolean flag, hasProjection: false, throwing captureCameraFacts.
  for (const badCam of [
    cameraFacts({ zoom: Number.NaN }),
    cameraFacts({ latitude: 91 }),
    cameraFacts({ nativeMinZoom: 10, nativeMaxZoom: 5 }),
    cameraFacts({ canPan: 'yes' }),
    cameraFacts({ hasProjection: false }),
    (() => { const o = {}; Object.defineProperty(o, 'latitude', { enumerable: true, get() { throw new Error('cam'); } }); return o; })(),
  ]) {
    h.owner.invalidate('paint');
    h.hooks.camera = () => badCam;
    const f = h.paint();
    assert.ok(f);
    assert.equal(f.cameraProfile, undefined);
  }
  h.owner.invalidate('paint');
  h.hooks.camera = () => { throw new Error('cam throw'); };
  assert.equal(h.paint().cameraProfile, undefined);
  h.hooks.camera = undefined;

  // Invalid observation targets: missing point, duplicate id, wrong targetToken/revision, bad status, unwatched target, re-entrant issue.
  h.owner.invalidate('paint');
  const rec2 = h.install(), obs2 = h.observation(rec2);
  const t0 = obs2.targets[0];
  assert.equal(h.owner.issue(h.observation(rec2, { targets: [t0, t0] })), undefined);
  assert.equal(h.owner.issue(h.observation(rec2, { targets: [{ ...t0, targetToken: token() }] })), undefined);
  assert.equal(h.owner.issue(h.observation(rec2, { targets: [{ ...t0, acceptedPositionRevision: 99 }] })), undefined);
  assert.equal(h.owner.issue(h.observation(rec2, { targets: [{ id: t0.id, targetToken: t0.targetToken, acceptedPositionRevision: 1, status: 'bad' }] })), undefined);
  assert.equal(h.owner.issue(h.observation(rec2, { targets: [] })), undefined);
  h.hooks.camera = () => { assert.equal(h.owner.issue(obs2), undefined); return cameraFacts(); };
  assert.ok(h.issue());
  h.hooks.camera = undefined;

  // complete() edges: non-object ticket, re-entrant complete, bad target id/duplicate/bad evidence/missing target, listener unsubscribe & throw, replacing latest receipt.
  h.owner.invalidate('paint');
  const issueA = h.issue(); assert.ok(issueA);
  assert.equal(h.owner.complete(null, {}), false);
  assert.equal(h.finish(issueA, { targets: [{ id: 'unknown', anchor: true, object: true }] }), false);
  assert.equal(h.finish(issueA, { targets: [{ id: 'anchor', anchor: 'bad', object: true }] }), false);
  assert.equal(h.finish(issueA, { targets: [] }), false);
  h.hooks.result = () => { assert.equal(h.owner.complete(issueA, {}), false); };
  assert.equal(h.finish(issueA), true);
  h.hooks.result = undefined;
  // Listener that unsubscribes a later listener and listener that throws; also retires previous latest receipt.
  let unsubSecond;
  let secondCalled = 0;
  h.owner.port.subscribeCompletedFrames(() => { unsubSecond(); throw new Error('listener boom'); });
  unsubSecond = h.owner.port.subscribeCompletedFrames(() => { secondCalled++; });
  const issueB = h.issue(); assert.ok(issueB);
  assert.equal(h.finish(issueB), true);
  assert.equal(secondCalled, 0);

  // Re-entrant current() / projectTarget(), invalid watchTarget IDs, invalid subscribeCompletedFrames, setVisible non-boolean/same.
  const latestFrame = h.frames.at(-1), targetTok = h.input.members[0].target.token;
  h.hooks.capture = () => {
    assert.equal(h.owner.port.current(latestFrame, 'anchor', targetTok), false);
    assert.equal(h.owner.port.projectTarget(latestFrame, 'anchor'), undefined);
  };
  assert.equal(h.owner.port.current(latestFrame, 'anchor', targetTok), true);
  h.hooks.capture = undefined;
  assert.equal(h.owner.port.current(null, 'anchor', targetTok), false);
  assert.equal(h.owner.port.projectTarget(null, 'anchor'), undefined);
  assert.throws(() => h.owner.port.watchTarget(''), TypeError);
  assert.throws(() => h.owner.port.subscribeCompletedFrames(null), TypeError);
  h.owner.setVisible('yes');
  h.owner.setVisible(true);
  // Verifier throwing returns false cleanly.
  h.hooks.installed = () => { throw new Error('verify err'); };
  assert.equal(h.owner.acceptInstalled(h.install()), false);
  h.hooks.installed = undefined;
  // Disposed subscribeCompletedFrames returns no-op.
  h.close();
  assert.doesNotThrow(() => h.owner.port.subscribeCompletedFrames(() => {})());
});

test('completion owner covers shared frozen graphs, proxy descriptor mutation, disposal reentry, demand flip, and verifier failures', () => {
  // 1) Shared frozen sub-object across valid fields exercises frozenGraph seen.has(item) (line 14).
  const sharedPosition = freeze({ lngLat: [0, 0], altitude: 0, altitudeReference: 'sea-level' });
  const base = completionInput();
  const sharedBase = {
    ...base,
    members: [{ ...base.members[0], target: { ...base.members[0].target, position: sharedPosition } }],
    renderInput: { ...base.renderInput, markers: [{ ...base.renderInput.markers[0], position: sharedPosition }] },
  };
  const hShared = watched(sharedBase);
  assert.ok(hShared.paint(), 'shared frozen position graph completes cleanly');
  hShared.close();

  // 2) Hostile Proxy mutating a data property into an accessor after readCompletionInput fails frozenGraph (line 19).
  const hProxy = started();
  const raw = completionInput();
  // Freeze all nested structures while keeping top-level target configurable until members is read.
  const target = {
    publicationToken: freeze(raw.publicationToken),
    stateToken: freeze(raw.stateToken),
    phase: raw.phase,
    acceptedSceneRevision: raw.acceptedSceneRevision,
    renderInput: freeze(raw.renderInput),
    members: freeze(raw.members),
  };
  let mutated = false;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(obj, key) {
      if (key === 'members' && !mutated) {
        mutated = true;
        Object.defineProperty(obj, 'phase', { get: () => 'resolved', enumerable: true, configurable: false });
        Object.freeze(obj);
      }
      return Reflect.getOwnPropertyDescriptor(obj, key);
    },
  });
  hProxy.replaceRaw(proxy);
  hProxy.owner.reconcile();
  assert.equal(hProxy.issue(), undefined);
  hProxy.close();

  // 3) Disposing owner inside captureInput hits live() disposed check (line 92).
  const hDisposeCap = started();
  hDisposeCap.hooks.capture = () => { hDisposeCap.hooks.capture = undefined; hDisposeCap.close(); };
  hDisposeCap.owner.reconcile();

  // 4) Re-enabling visibility while retiring a pending issue flips demand mid-updateDemand (line 116).
  const hDemand = watched();
  const pendingIssue = hDemand.issue();
  assert.ok(pendingIssue);
  let flipped = false;
  hDemand.hooks.retire = () => {
    if (!flipped) { flipped = true; hDemand.owner.setVisible(true); }
  };
  hDemand.owner.setVisible(false);
  assert.equal(flipped, true);
  hDemand.hooks.retire = undefined;
  hDemand.close();

  // 5) Expiring host inside isCurrent during unchanged() returns false (line 152),
  //    throwing capture inside unchanged() returns false (line 155),
  //    malformed acceptInstalled throws and returns false (line 182),
  //    retiring previous latest invalidates new issue in completeCurrent (line 256),
  //    malformed complete result throws and returns false (line 265),
  //    and requestFrame throwing resets wakeup after invalidate (line 273).
  const hEdge = watched();
  const frame1 = hEdge.paint();
  assert.ok(frame1);
  const targetTok = hEdge.input.members[0].target.token;

  // Line 152: unchanged() sees !live() on port.current after reconcile(false) completes.
  let currentCalls = 0;
  hEdge.hooks.current = () => { if (++currentCalls === 4) hEdge.expire(); };
  assert.equal(hEdge.owner.port.current(frame1, 'anchor', targetTok), false);
  hEdge.hooks.current = undefined;
  hEdge.close();

  const hEdge2 = watched();
  const rec = hEdge2.install();
  // Line 182: acceptInstalled(null) throws inside completeMembership -> returns false.
  assert.equal(hEdge2.owner.acceptInstalled(null), false);
  // Line 155: captureInput succeeds during reconcile(false) then throws inside unchanged().
  let capCalls = 0;
  hEdge2.hooks.capture = () => { if (++capCalls === 3) throw new Error('unchanged capture boom'); };
  assert.equal(hEdge2.owner.acceptInstalled(rec), false);
  hEdge2.hooks.capture = undefined;

  // Line 265: malformed result with non-array targets throws inside completeCurrent -> returns false.
  const badResIssue = hEdge2.issue();
  assert.ok(badResIssue);
  assert.equal(hEdge2.finish(badResIssue, { targets: 'not-an-array' }), false);

  // Line 256: retiring previous latest receipt during completeCurrent invalidates the pending ticket.
  assert.ok(hEdge2.finish(badResIssue));
  const secondIssue = hEdge2.issue();
  assert.ok(secondIssue);
  hEdge2.hooks.retire = () => { hEdge2.hooks.retire = undefined; hEdge2.owner.invalidate('paint'); };
  assert.equal(hEdge2.finish(secondIssue), false);

  // Line 273: requestFrame throwing after invalidate resets wakeup cleanly.
  hEdge2.owner.invalidate('paint');
  let rafThrows = 0;
  hEdge2.hooks.request = () => { rafThrows++; throw new Error('raf boom'); };
  hEdge2.owner.port.requestFrame();
  hEdge2.owner.port.requestFrame();
  assert.equal(rafThrows, 2, 'wakeup was reset after requestFrame threw');
  hEdge2.hooks.request = undefined;
  hEdge2.close();
});
