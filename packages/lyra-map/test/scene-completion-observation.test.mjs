import assert from 'node:assert/strict';
import test from 'node:test';
import { captureSceneGlyphObservation, createSceneGlyphRenderer, drawSceneGlyphObservation, readSceneGlyphObservation } from '../src/scene/bridge-glyph.mjs';
import { createSceneCompletionObservation } from '../src/scene/completion-observation.mjs';
import { readNativeFrameAuthority } from '../src/scene/native-frame-authority.mjs';
import { createObservationFixture } from './fixtures/scene-completion-observation.mjs';

const calls = (item, name) => item.gpu.calls.filter(call => call[0] === name);
const live = (item, kind) => [...item.gpu.created].filter(value => value.kind === kind && !item.gpu.deleted.has(value));
const mode = draw => draw.uniforms.u_lr_observation_mode?.[0];
const refuse = item => {
  const created = item.gpu.created.size, draws = item.gpu.draws.length;
  assert.doesNotThrow(() => assert.equal(item.issue(), undefined));
  assert.equal(item.gpu.created.size, created); assert.equal(item.gpu.draws.length, draws);
  assert.equal(item.completed.length, 0);
};
const settled = item => { const issue = item.issue(); assert.ok(issue); item.finish(); item.settle(); return issue; };

// Admission: six cases. Existing point-envelope baseline tests remain authoritative for ordinary drawing.
test('observation admits the current default target and retains exact native depth range and scissor', () => {
  const item = createObservationFixture(); item.gpu.state.set('DEPTH_RANGE', [0.125, 0.875]); item.begin();
  const before = item.gpu.snapshot(), offset = item.gpu.draws.length; settled(item);
  assert.equal(item.completed.length, 1); assert.deepEqual(item.gpu.snapshot(), before);
  for (const draw of item.gpu.draws.slice(offset)) {
    assert.deepEqual(draw.state.values.find(([key]) => key === 'DEPTH_RANGE')[1], [0.125, 0.875]);
    assert.deepEqual(draw.state.values.find(([key]) => key === 'SCISSOR_BOX')[1], before.values.find(([key]) => key === 'SCISSOR_BOX')[1]);
    assert.deepEqual(draw.state.values.find(([key]) => key === 'COLOR_WRITEMASK')[1], [false, false, false, false]);
    assert.equal(draw.state.values.find(([key]) => key === 'DEPTH_WRITEMASK')[1], false);
  }
  item.stop();
});

test('observation refuses a nondefault draw or read framebuffer before acquisition', () => {
  for (const binding of ['DRAW_FRAMEBUFFER_BINDING', 'READ_FRAMEBUFFER_BINDING']) {
    const item = createObservationFixture(); item.begin(); item.gpu.state.set(binding, item.gpu.nativeFramebuffer);
    refuse(item); item.finish(); item.stop();
  }
});

test('observation refuses viewport and validated backing disagreement before acquisition', () => {
  const item = createObservationFixture(); item.begin(); item.gpu.state.set('VIEWPORT', [0, 0, 320, 480]);
  refuse(item); item.finish(); item.stop();
});

test('observation refuses changed reversed or nonstandard native depth without changing policy', () => {
  for (const [parameter, value] of [['DEPTH_FUNC', 'ALWAYS'], ['DEPTH_RANGE', [1, 0]], ['DEPTH_RANGE', [0.4, 0.4]], ['DEPTH_RANGE', [0.125, 0.875]]]) {
    const item = createObservationFixture(); item.begin(); item.gpu.state.set(parameter, value);
    const before = item.gpu.snapshot(); refuse(item); assert.deepEqual(item.gpu.snapshot(), before); item.finish(); item.stop();
  }
});

test('foreign sample and timer queries are refused without ending or deleting them', () => {
  for (const target of ['ANY_SAMPLES_PASSED', 'ANY_SAMPLES_PASSED_CONSERVATIVE', 'TRANSFORM_FEEDBACK_PRIMITIVES_WRITTEN', 'timer']) {
    const item = createObservationFixture(); item.begin();
    if (target === 'timer') item.gpu.setTimerQuery(true); else item.gpu.foreignQuery(item.gl[target]);
    refuse(item); assert.equal(calls(item, 'endQuery').length, 0); assert.equal(calls(item, 'deleteQuery').length, 0);
    item.gpu.queries.clear(); item.gpu.setTimerQuery(false); item.finish(); item.stop();
  }
});

test('active and paused transform feedback refuse observation without resuming or ending it', () => {
  for (const paused of [false, true]) {
    const item = createObservationFixture(); item.begin(); item.gpu.state.set('TRANSFORM_FEEDBACK_ACTIVE', true);
    item.gpu.state.set('TRANSFORM_FEEDBACK_PAUSED', paused); refuse(item);
    assert.equal(item.gpu.state.get('TRANSFORM_FEEDBACK_ACTIVE'), true); assert.equal(item.gpu.state.get('TRANSFORM_FEEDBACK_PAUSED'), paused);
    item.gpu.state.set('TRANSFORM_FEEDBACK_ACTIVE', false); item.gpu.state.set('TRANSFORM_FEEDBACK_PAUSED', false); item.finish(); item.stop();
  }
});

// Exact query lifecycle: eight cases.
test('only the original current glyph plan and native authority can issue closed observation work', () => {
  const item = createObservationFixture(); item.begin(); const before = item.gpu.created.size;
  for (const plan of [{}, { ...item.plan }, Object.create(item.plan)]) assert.equal(item.observation.issue({ plan, authority: item.authority }), undefined);
  assert.equal(item.observation.issue({ plan: item.plan, authority: {} }), undefined);
  const other = createObservationFixture(); other.begin(); const otherBefore = other.gpu.created.size;
  assert.equal(item.issue({ plan: item.plan, authority: other.authority }), undefined);
  assert.equal(item.issue({ plan: other.plan, authority: item.authority }), undefined);
  assert.equal(other.issue({ plan: other.plan, authority: item.authority }), undefined);
  assert.equal(other.issue({ plan: item.plan, authority: other.authority }), undefined);
  assert.equal(other.gpu.created.size, otherBefore); other.finish(); other.stop();
  assert.equal(item.gpu.created.size, before); const oldPlan = item.plan;
  settled(item); assert.equal(item.completed.length, 1);
  item.open();
  assert.throws(() => captureSceneGlyphObservation(item.renderer, item.frame, item.marker, item.authority),
    { name: 'TypeError', message: 'Scene glyph rendering is unavailable.' }, 'a fresh authority cannot relabel an older paint');
  assert.equal(item.issue({ plan: oldPlan, authority: item.authority }), undefined); item.finish();
  item.begin(); const latest = item.gpu.created.size;
  assert.equal(item.issue({ plan: oldPlan, authority: item.authority }), undefined);
  assert.equal(item.gpu.created.size, latest);
  const currentPlan = captureSceneGlyphObservation(item.renderer, item.frame, item.marker, item.authority);
  assert.equal(currentPlan, item.plan, 'capture retrieves the exact last paint record');
  settled(item); assert.equal(item.completed.length, 2); item.stop();
});

test('paired anchor and object queries begin and end sequentially on the exact sample target', () => {
  const item = createObservationFixture(); item.begin(); const offset = item.gpu.calls.length; const issue = settled(item);
  assert.ok(Object.isFrozen(issue)); assert.deepEqual(Reflect.ownKeys(issue), []);
  const sequence = item.gpu.calls.slice(offset).filter(call => ['beginQuery', 'endQuery'].includes(call[0]));
  assert.deepEqual(sequence.map(call => call[0]), ['beginQuery', 'endQuery', 'beginQuery', 'endQuery']);
  assert.ok(sequence.every(call => call[1] === item.gl.ANY_SAMPLES_PASSED));
  assert.notEqual(sequence[0][2], sequence[2][2]); assert.equal(item.gpu.queries.size, 0); item.stop();
});

test('unavailable query results are never read or published synchronously', () => {
  const item = createObservationFixture(); item.begin(); item.issue(); item.finish();
  for (let i = 0; i < 3; i++) item.raf.step();
  assert.ok(calls(item, 'getQueryParameter').some(call => call[2] === item.gl.QUERY_RESULT_AVAILABLE));
  assert.equal(calls(item, 'getQueryParameter').some(call => call[2] === item.gl.QUERY_RESULT), false);
  assert.equal(item.completed.length, 0); item.settle(); assert.equal(item.completed.length, 1); item.stop();
});

test('anchor and object outcomes remain separate in all four query truth-table combinations', () => {
  for (const [anchor, object] of [[true, true], [true, false], [false, true], [false, false]]) {
    const item = createObservationFixture(); item.begin(); const issue = item.issue(); item.finish(); item.settle([anchor, object]);
    assert.equal(item.completed.length, 1); assert.equal(item.completed[0].issue, issue);
    assert.deepEqual(item.completed[0].result, { anchor, object }); assert.ok(Object.isFrozen(item.completed[0].result)); item.stop();
  }
});

test('zero-alpha object observation retains a coverage mode distinct from its anchor query', () => {
  const item = createObservationFixture({ alpha: 0 }); item.begin(); const offset = item.gpu.draws.length;
  assert.deepEqual(item.paintCounts, { created: 0, draws: 0 }, 'transparent paint stays allocation and draw free before opted-in preparation');
  assert.equal(offset, 0, 'completion preparation does not paint color');
  item.issue(); item.finish(); item.settle([true, false]);
  const draws = item.gpu.draws.slice(offset); assert.equal(draws.length, 2);
  assert.deepEqual(draws.map(mode), [1, 2]); assert.equal(draws[1].uniforms.u_lr_color[3], 0);
  assert.deepEqual(item.completed[0].result, { anchor: true, object: false }); item.stop();
  let entered = false, snapshot;
  const failing = createObservationFixture({ alpha: 0, beforeCapture(gpu) {
    snapshot = gpu.snapshot(); gpu.beforeCall = name => {
      if (name === 'compileShader') { entered = true; throw new Error('private shader failure'); }
    };
  } });
  assert.throws(() => failing.begin(), { name: 'TypeError', message: 'Scene glyph rendering is unavailable.' });
  failing.gpu.beforeCall = undefined; assert.equal(entered, true);
  assert.deepEqual(failing.gpu.snapshot(), snapshot); assert.equal(failing.gpu.draws.length, 0);
  failing.finish(false); failing.stop();
});

test('a failed observation program does not wedge the next ordinary paint', () => {
  const failing = createObservationFixture({ alpha: 0, beforeCapture(gpu) {
    gpu.beforeCall = name => { if (name === 'compileShader') throw new Error('private shader failure'); };
  } });
  assert.throws(() => failing.begin(), TypeError);
  failing.gpu.beforeCall = undefined; failing.finish(false); failing.open();
  const opaque = Object.freeze({ ...failing.marker, rgba: Object.freeze([1, 0, 0, 1]) });
  assert.doesNotThrow(() => failing.renderer.render(failing.frame, [opaque], failing.authority));
  assert.ok(failing.gpu.draws.length > 0);
  failing.finish(); failing.stop();
});

test('a failed observation reservation release still releases the staging reservation', () => {
  const leases = [];
  const item = createObservationFixture({ reserve: () => {
    const lease = { released: false, release() {
      if (leases.indexOf(lease) === 1) throw new Error('retained');
      lease.released = true;
    } };
    leases.push(lease); return lease;
  } });
  item.begin(); item.finish();
  assert.equal(leases.length, 2, 'staging and observation reservations');
  assert.throws(() => item.renderer.dispose(), TypeError);
  assert.equal(leases[0].released, true);
  item.observation.dispose(); item.envelope?.dispose?.();
});

test('observed loss at query allocation begin draw or end stops every later raw GL operation', () => {
  for (const boundary of ['createQuery', 'beginQuery', 'drawArrays', 'endQuery']) {
    const item = createObservationFixture(); item.begin(); let fired = false;
    item.gpu.afterCall = name => { if (!fired && name === boundary) { fired = true; item.gpu.lose(); } };
    assert.doesNotThrow(() => item.issue()); assert.equal(fired, true); item.gpu.afterCall = undefined;
    const lostAt = item.gpu.calls.findIndex(call => call[0] === 'context-loss');
    item.raf.step(); item.observation.dispose({ contextLost: true });
    assert.ok(item.gpu.calls.slice(lostAt + 1).every(call => call[0] === 'isContextLost'));
    assert.equal(item.completed.length, 0); item.stop();
  }
});

test('live throwing query draw ends only the owned query and independently restores entry state', () => {
  const item = createObservationFixture(); item.begin(); const before = item.gpu.snapshot(); let fired = false;
  item.gpu.beforeCall = name => { if (!fired && name === 'drawArrays') { fired = true; throw new Error('draw refused'); } };
  assert.doesNotThrow(() => item.issue()); item.gpu.beforeCall = undefined;
  assert.equal(fired, true); assert.equal(item.gpu.queries.size, 0); assert.deepEqual(item.gpu.snapshot(), before);
  assert.equal(item.completed.length, 0); assert.equal(item.unavailable.length, 1);
  assert.equal(item.unavailable[0].code, 'completion-unavailable');
  assert.ok(Object.isFrozen(item.unavailable[0].issue)); assert.deepEqual(Reflect.ownKeys(item.unavailable[0].issue), []);
  item.finish(); item.stop(); assert.equal(item.unavailable.length, 1);
});

test('a query ownership mismatch never ends an unrelated active query', () => {
  const item = createObservationFixture(); item.begin(); let foreign, fired = false;
  item.gpu.afterCall = name => {
    if (!fired && name === 'beginQuery') { fired = true; foreign = item.gpu.foreignQuery(); }
  };
  const before = calls(item, 'endQuery').length; assert.doesNotThrow(() => item.issue()); item.gpu.afterCall = undefined;
  assert.equal(item.gpu.queries.get(item.gl.ANY_SAMPLES_PASSED), foreign); assert.equal(calls(item, 'endQuery').length, before);
  assert.equal(item.completed.length, 0); item.gpu.lose(); item.stop();
});

// Restoration and retained capacity: six cases.
test('the declared raster and binding inventory is restored after completed observation', () => {
  const item = createObservationFixture(); item.begin(); const before = item.gpu.snapshot(); settled(item);
  assert.deepEqual(item.gpu.snapshot(), before); assert.equal(live(item, 'Query').length, 0); assert.equal(live(item, 'Sync').length, 0);
  assert.equal(item.completed.length, 1); item.stop();
});

test('one failed restoration group cannot skip independent later live groups or publish', () => {
  const item = createObservationFixture(); item.begin(); const before = item.gpu.snapshot(); let ended = 0, failed = false;
  const originalMask = before.values.find(([key]) => key === 'COLOR_WRITEMASK')[1];
  item.gpu.afterCall = name => { if (name === 'endQuery') ended++; };
  item.gpu.beforeCall = (name, args) => {
    if (ended === 2 && !failed && name === 'colorMask' && args.every((value, index) => value === originalMask[index])) {
      failed = true; throw new Error('restore refused');
    }
  };
  assert.doesNotThrow(() => item.issue()); item.gpu.beforeCall = undefined; item.gpu.afterCall = undefined;
  assert.equal(failed, true); assert.equal(item.gpu.state.get('CURRENT_PROGRAM'), before.values.find(([key]) => key === 'CURRENT_PROGRAM')[1]);
  assert.equal(item.gpu.state.get('VERTEX_ARRAY_BINDING'), before.values.find(([key]) => key === 'VERTEX_ARRAY_BINDING')[1]);
  assert.equal(item.gpu.state.get('DEPTH_WRITEMASK'), before.values.find(([key]) => key === 'DEPTH_WRITEMASK')[1]);
  item.finish(); item.settle(); assert.equal(item.completed.length, 0); item.stop();
});

test('actual framebuffer drift during query work refuses the candidate without rebinding native targets', () => {
  const item = createObservationFixture(); item.begin(); let changed = false;
  item.gpu.afterCall = name => { if (!changed && name === 'drawArrays') { changed = true; item.gpu.state.set('DRAW_FRAMEBUFFER_BINDING', item.gpu.nativeFramebuffer); } };
  assert.doesNotThrow(() => item.issue()); item.gpu.afterCall = undefined; item.finish(); item.settle();
  assert.equal(item.completed.length, 0); assert.equal(calls(item, 'bindFramebuffer').length, 0);
  item.gpu.state.set('DRAW_FRAMEBUFFER_BINDING', null); item.stop();
});

test('failed query deletion remains charged across replacement attempts and cannot exceed eight handles', () => {
  const item = createObservationFixture(); item.gpu.beforeCall = name => { if (name === 'deleteQuery') throw new Error('delete refused'); };
  for (let i = 0; i < 6; i++) {
    item.begin(); item.issue(); item.finish(); item.observation.invalidate();
    assert.ok(live(item, 'Query').length <= 8, 'failed retirement is included in the handle cap');
    assert.equal(live(item, 'Sync').length, 0, 'query retirement failure cannot skip independent sync cleanup');
    const attempted = new Set(calls(item, 'deleteQuery').map(call => call[1]));
    assert.ok(live(item, 'Query').every(query => attempted.has(query)), 'each independent query retirement is attempted');
  }
  assert.ok(live(item, 'Query').length > 0); const count = calls(item, 'createQuery').length;
  item.begin(); item.issue(); item.finish(); assert.equal(calls(item, 'createQuery').length, count, 'full retained capacity blocks replacement');
  item.gpu.beforeCall = undefined; item.observation.dispose(); assert.equal(item.observation.retired(), true); item.stop();
});

test('failed sync deletion keeps the one-sync capacity occupied across replacement', () => {
  const item = createObservationFixture(); item.begin(); item.issue(); item.finish();
  item.gpu.beforeCall = name => { if (name === 'deleteSync') throw new Error('sync delete refused'); };
  item.observation.invalidate(); assert.equal(live(item, 'Sync').length, 1);
  assert.equal(live(item, 'Query').length, 0, 'sync retirement failure cannot skip independent query cleanup');
  assert.equal(new Set(calls(item, 'deleteQuery').map(call => call[1])).size, 2);
  const queries = calls(item, 'createQuery').length, syncs = calls(item, 'fenceSync').length;
  item.begin(); assert.equal(item.issue(), undefined); item.finish();
  assert.equal(calls(item, 'createQuery').length, queries); assert.equal(calls(item, 'fenceSync').length, syncs);
  item.gpu.beforeCall = undefined; item.observation.dispose(); assert.equal(item.observation.retired(), true); item.stop();
});

test('actual loss retires retained query and sync ownership without issuing lost-context deletes', () => {
  const item = createObservationFixture(); item.begin(); item.issue(); item.finish();
  item.gpu.beforeCall = name => { if (name === 'deleteQuery' || name === 'deleteSync') throw new Error('retained'); };
  item.observation.dispose(); assert.equal(item.observation.retired(), false); item.gpu.beforeCall = undefined; item.gpu.lose();
  const offset = item.gpu.calls.length; item.observation.dispose({ contextLost: true });
  assert.equal(item.observation.retired(), true); assert.ok(item.gpu.calls.slice(offset).every(call => call[0] === 'isContextLost'));
  assert.equal(item.completed.length, 0); item.stop();
});

// Read-only polling and completed publication: six cases.
test('GPU polling neither draws nor begins another query or native paint', () => {
  const item = createObservationFixture(); item.begin(); item.issue(); item.finish();
  const draws = item.gpu.draws.length, queries = calls(item, 'beginQuery').length, created = item.gpu.created.size;
  for (let i = 0; i < 4; i++) item.raf.step();
  assert.equal(item.gpu.draws.length, draws); assert.equal(calls(item, 'beginQuery').length, queries);
  assert.equal(item.gpu.created.size, created); assert.equal(item.completed.length, 0); item.stop();
});

test('one in-flight issue owns at most one RAF callback and cannot be replaced by repeated issue calls', () => {
  const item = createObservationFixture(); item.begin(); const first = item.issue(); assert.ok(first);
  const queries = calls(item, 'createQuery').length;
  for (let i = 0; i < 5; i++) assert.equal(item.issue(), undefined);
  assert.equal(calls(item, 'createQuery').length, queries); assert.equal(item.raf.pending, 1);
  item.finish(); for (let i = 0; i < 4; i++) { item.raf.step(); assert.ok(item.raf.pending <= 1); }
  item.stop(); assert.equal(item.raf.pending, 0);
});

test('polling does not inspect completion in the issue task and uses zero-timeout sync reads', () => {
  const item = createObservationFixture(); item.begin(); item.issue();
  assert.equal(calls(item, 'getQueryParameter').length, 0); assert.equal(calls(item, 'clientWaitSync').length, 0);
  item.finish(); item.raf.step();
  assert.ok(calls(item, 'clientWaitSync').every(call => call[2] === 0 && call[3] === 0));
  assert.equal(calls(item, 'finish').length, 0); assert.ok(item.raf.pending <= 1); item.stop();
});

test('numeric sample-query results normalize to booleans and malformed numbers fail closed', () => {
  const item = createObservationFixture(); item.begin(); item.issue(); item.finish(); item.settle([1, 0]);
  assert.deepEqual(item.completed[0].result, { anchor: true, object: false }); item.stop();
  for (const bad of [Number.NaN, -1, 0.5]) {
    const other = createObservationFixture(); other.begin(); const issue = other.issue(); other.finish(); other.settle([bad, 1]);
    assert.equal(other.completed.length, 0); assert.deepEqual(other.unavailable, [{ issue, code: 'completion-unavailable' }]); other.stop();
  }
});

test('available paired results cannot bypass an unsignaled completion fence', () => {
  const item = createObservationFixture(); item.begin(); item.issue(); item.finish();
  item.gpu.settleQueries([true, true]); item.gpu.setFenceStatus(item.gl.TIMEOUT_EXPIRED); item.raf.step();
  assert.equal(item.completed.length, 0); item.gpu.setFenceStatus(undefined); item.settle();
  assert.equal(item.completed.length, 1); item.stop();
});

test('timeout and hidden cancellation deliver no frame and cannot autonomously restart observation', () => {
  for (const reason of ['callback-limit', 'time-limit', 'hidden']) {
    const item = createObservationFixture(); item.begin(); const issue = item.issue(); assert.ok(issue); item.finish();
    if (reason === 'hidden') item.observation.setVisible(false);
    else if (reason === 'time-limit') item.raf.step(2001);
    else for (let i = 0; i < 121; i++) item.raf.step(0);
    const queries = calls(item, 'createQuery').length; assert.equal(item.raf.pending, 0); assert.equal(item.completed.length, 0);
    for (let i = 0; i < 4; i++) item.raf.step();
    assert.equal(calls(item, 'createQuery').length, queries);
    assert.deepEqual(item.unavailable, reason === 'hidden' ? [] : [{ issue, code: 'completion-unavailable' }]);
    item.stop(); assert.deepEqual(item.unavailable, reason === 'hidden' ? [] : [{ issue, code: 'completion-unavailable' }]);
  }
});

test('GPU availability cannot publish without normal native tail sealing and final currentness', () => {
  for (const reason of ['unsealed', 'native-abort', 'stale-input']) {
    const item = createObservationFixture(); item.begin(); item.issue();
    if (reason === 'native-abort') item.finish(false);
    else if (reason === 'stale-input') { item.finish(); item.expire(); }
    item.settle(); assert.equal(item.completed.length, 0);
    if (reason === 'unsealed') item.finish(false); item.stop();
  }
});

// Closed scope and observation shader mode checks.
test('an outside anchor remains clipped while its larger marker can retain object coverage', () => {
  const item = createObservationFixture({ position: [-1.125, 0, 0], radiusCss: 100 }); item.begin(); item.issue(); item.finish(); item.settle([false, true]);
  assert.deepEqual(item.completed[0].result, { anchor: false, object: true });
  assert.equal(item.gpu.draws.some(draw => mode(draw) === 2), true); item.stop();
});

test('paint anchor and object modes share the exact owned linked program and anchor packet', () => {
  const item = createObservationFixture(); item.begin(); const paint = item.gpu.draws.at(-1), offset = item.gpu.draws.length;
  settled(item); const observed = item.gpu.draws.slice(offset); assert.equal(observed.length, 2);
  assert.ok(observed.every(draw => draw.program === paint.program && draw.vao === paint.vao));
  assert.deepEqual(observed.map(mode), [1, 2]);
  assert.ok(observed.every(draw => JSON.stringify(draw.uniforms.u_lr_anchor) === JSON.stringify(paint.uniforms.u_lr_anchor)));
  item.stop();
});

test('later native layers or multiple opaque marker plans cannot gain single-marker scope', () => {
  const item = createObservationFixture();
  item.begin({ orderedLayers: [{ id: 'base', type: 'background' }, { id: 'scene', type: 'custom' }, { id: 'later', type: 'fill-extrusion' }] });
  refuse(item); item.finish(); item.stop();
  const multiple = createObservationFixture();
  const front = Object.freeze({ ...multiple.marker, id: 'front' });
  multiple.begin({}, [multiple.marker, front]);
  assert.equal(multiple.gpu.draws.length, 2, 'the eligible native scope contains two actual painted markers');
  refuse(multiple); multiple.finish(); multiple.stop();
});

test('terrain custom debug transition and unknown native phases refuse positive scope', () => {
  for (const options of [{ terrain: true }, { reference: 'terrain' }, { debug: true }, { tailDraws: true }, { projection: 'vertical-perspective', transition: 1 },
    { uploadedTransition: 'missing' }, { uploadedTransition: 0.25 }, { horizonMode: 'sphere' }]) {
    const item = createObservationFixture(options); item.begin(); refuse(item); item.finish(); item.stop();
  }
  const item = createObservationFixture();
  item.begin({ orderedLayers: [{ id: 'foreign', type: 'custom' }, { id: 'scene', type: 'custom' }] }); refuse(item); item.finish();
  assert.equal(item.observation.issue({ plan: item.plan, authority: undefined }), undefined); item.stop();
});

test('a shader uniform outside the mat4 vec4 float vocabulary refuses paint and observation draws', () => {
  const extraUniforms = [{ name: 'u_projection_fallback_matrix', type: 'vec3', value: [0, 0, 0] }];
  const painted = createObservationFixture({ extraUniforms });
  painted.open(); const before = painted.gpu.snapshot();
  assert.throws(() => painted.renderer.render(painted.frame, [painted.marker], painted.authority),
    { name: 'TypeError', message: 'Scene glyph rendering is unavailable.' });
  assert.equal(painted.gpu.draws.length, 0); assert.deepEqual(painted.gpu.snapshot(), before);
  painted.finish(false); painted.stop();
  // A transparent marker is drawn only by the opted-in observation, so its packet reaches that draw path.
  const observed = createObservationFixture({ alpha: 0, extraUniforms }); observed.begin();
  const after = observed.gpu.snapshot();
  assert.doesNotThrow(() => assert.equal(observed.issue(), undefined));
  assert.equal(observed.gpu.draws.length, 0); assert.equal(observed.completed.length, 0);
  assert.equal(observed.unavailable.length, 1); assert.equal(observed.gpu.queries.size, 0);
  assert.deepEqual(observed.gpu.snapshot(), after);
  observed.finish(); observed.stop();
});

test('a query that fails to begin is closed without ending any query and its handle is deleted', () => {
  const item = createObservationFixture(); item.begin(); const before = item.gpu.snapshot(); let fired = false;
  item.gpu.beforeCall = name => { if (!fired && name === 'beginQuery') { fired = true; throw new Error('begin refused'); } };
  assert.doesNotThrow(() => assert.equal(item.issue(), undefined)); item.gpu.beforeCall = undefined;
  assert.equal(fired, true); assert.equal(calls(item, 'endQuery').length, 0);
  assert.equal(live(item, 'Query').length, 0); assert.equal(item.gpu.queries.size, 0);
  assert.deepEqual(item.gpu.snapshot(), before);
  assert.equal(item.unavailable.length, 1); assert.equal(item.completed.length, 0);
  item.finish(); item.stop();
});

test('animation-frame scheduling survives re-entrant hiding, throwing and synchronous callbacks', () => {
  for (const behavior of ['hide', 'hide-cancel-throws', 'throw', 'synchronous']) {
    const item = createObservationFixture(); item.begin();
    const request = item.raf.request.bind(item.raf), cancel = item.raf.cancel.bind(item.raf);
    let requested;
    item.raf.request = callback => {
      if (behavior === 'throw') throw new Error('frame scheduling refused');
      requested = request(callback);
      if (behavior.startsWith('hide')) item.observation.setVisible(false);
      if (behavior === 'synchronous') callback(0);
      return requested;
    };
    if (behavior === 'hide-cancel-throws') item.raf.cancel = id => { cancel(id); throw new Error('cancel refused'); };
    assert.doesNotThrow(() => assert.equal(item.issue(), undefined), behavior);
    item.raf.request = request; item.raf.cancel = cancel;
    if (requested !== undefined) assert.ok(item.raf.cancels.includes(requested), `${behavior} cancels its frame`);
    assert.equal(item.raf.pending, 0, behavior);
    assert.equal(item.completed.length, 0, behavior);
    // Hidden work is withdrawn silently; a refused schedule reports the issue unavailable.
    assert.equal(item.unavailable.length, behavior.startsWith('hide') ? 0 : 1, behavior);
    item.finish(); item.settle(); assert.equal(item.completed.length, 0, behavior);
    item.stop(); assert.equal(item.observation.retired(), true, behavior);
  }
});

test('observation guards constructor args, null GL allocations, bad sync/time, throwing onComplete, and disposal edges', () => {
  // Invalid constructor options throw TypeError.
  assert.throws(() => createSceneCompletionObservation({}), TypeError);
  assert.throws(() => createSceneCompletionObservation({ gl: { isContextLost: () => false }, isCurrent: 'no', requestAnimationFrame: () => 0, cancelAnimationFrame: () => {}, now: () => 0, onComplete: () => {}, onUnavailable: () => {} }), TypeError);

  // issue() with no arguments returns undefined cleanly.
  const empty = createObservationFixture();
  assert.equal(empty.observation.issue(), undefined);
  empty.stop();

  // createQuery returning null and fenceSync returning null fail closed without publishing.
  for (const nullOp of ['createQuery', 'fenceSync']) {
    const item = createObservationFixture(); item.begin();
    const orig = item.gl[nullOp];
    item.gl[nullOp] = () => null;
    assert.equal(item.issue(), undefined);
    item.gl[nullOp] = orig;
    item.finish(); item.stop();
  }

  // Negative or non-finite now() refuses issue; bad clientWaitSync status or backward clock discards poll.
  const badStart = createObservationFixture(); badStart.begin();
  const origNow = badStart.raf.now.bind(badStart.raf);
  badStart.raf.now = () => -1;
  assert.equal(badStart.issue(), undefined);
  badStart.raf.now = origNow;
  badStart.finish(); badStart.stop();

  for (const fault of ['wait-failed', 'clock-backward', 'retire-fails', 'onComplete-throws', 'dispose-in-onComplete']) {
    const item = createObservationFixture(); item.begin();
    const issue = item.issue(); assert.ok(issue); item.finish();
    if (fault === 'wait-failed') {
      item.gpu.setFenceStatus(item.gl.WAIT_FAILED);
      item.raf.step();
      assert.equal(item.completed.length, 0);
      assert.equal(item.unavailable.length, 1);
    } else if (fault === 'clock-backward') {
      item.raf.now = () => -5;
      item.raf.step();
      assert.equal(item.completed.length, 0);
      assert.equal(item.unavailable.length, 1);
    } else if (fault === 'retire-fails') {
      item.gpu.beforeCall = name => { if (name === 'deleteQuery') throw new Error('del fail'); };
      item.settle();
      item.gpu.beforeCall = undefined;
      assert.equal(item.completed.length, 0);
      assert.equal(item.unavailable.length, 1);
    } else if (fault === 'onComplete-throws') {
      const origComplete = item.onComplete;
      item.setOnComplete?.(() => { throw new Error('cb err'); });
      item.settle();
      if (origComplete) item.setOnComplete?.(origComplete);
    } else if (fault === 'dispose-in-onComplete') {
      item.settle();
      item.observation.dispose();
    }
    item.stop();
  }

  // Stale RAF callback fired after invalidation is ignored; setVisible after dispose is a no-op; dispose({ contextLost: true }) swallows isContextLost throw.
  const stale = createObservationFixture(); stale.begin();
  let capturedRaf;
  const origReq = stale.raf.request.bind(stale.raf);
  stale.raf.request = cb => { capturedRaf = cb; return origReq(cb); };
  assert.ok(stale.issue());
  stale.observation.invalidate();
  capturedRaf?.(16);
  stale.finish();
  stale.observation.dispose();
  stale.observation.setVisible(true);
  const origLost = stale.gl.isContextLost;
  stale.gl.isContextLost = () => { throw new Error('lost err'); };
  assert.doesNotThrow(() => stale.observation.dispose({ contextLost: true }));
  stale.gl.isContextLost = origLost;
  stale.stop();

  // Direct bridge-glyph guard branches: bad renderer args, closed/reentrant render, bad observation plans, bad target/packets/uniforms, active dispose.
  assert.throws(() => createSceneGlyphRenderer({}), TypeError);
  assert.throws(() => captureSceneGlyphObservation({}, {}, {}, {}), TypeError);
  assert.throws(() => readSceneGlyphObservation({}, {}, {}), TypeError);
  assert.throws(() => drawSceneGlyphObservation({}, {}, {}, 1), TypeError);

  const g = createObservationFixture(); g.begin();
  // Calling drawSceneGlyphObservation with invalid mode (0) throws.
  assert.throws(() => drawSceneGlyphObservation(g.plan, g.gl, g.authority, 0), TypeError);
  // Mismatched marker not in lastPaint throws.
  assert.throws(() => captureSceneGlyphObservation(g.renderer, g.frame, { id: 'other' }, g.authority), TypeError);
  // Unresolved marker is skipped; behind-camera clip clamps depth; invalid clip/radius/rgba/mismatched shader throw.
  const baseGeo = g.frame.geographic;
  const unresolvedFrame = Object.freeze({ ...g.frame, geographic: Object.freeze({ ...baseGeo, resolve: () => ({ status: 'pending' }) }) });
  assert.doesNotThrow(() => g.renderer.render(unresolvedFrame, [g.marker]));
  const behindNegFrame = Object.freeze({ ...g.frame, geographic: Object.freeze({ ...baseGeo, project: () => ({ clip: [0, 0, -5, -1] }) }) });
  assert.doesNotThrow(() => g.renderer.render(behindNegFrame, [g.marker]));
  const behindPosFrame = Object.freeze({ ...g.frame, geographic: Object.freeze({ ...baseGeo, project: () => ({ clip: [0, 0, 5, -1] }) }) });
  assert.doesNotThrow(() => g.renderer.render(behindPosFrame, [g.marker]));
  const badClipFrame = Object.freeze({ ...g.frame, geographic: Object.freeze({ ...baseGeo, project: () => ({ clip: [0, 0, Number.NaN, 1] }) }) });
  assert.throws(() => g.renderer.render(badClipFrame, [g.marker]), TypeError);
  assert.throws(() => g.renderer.render(g.frame, [{ ...g.marker, radiusCss: 0 }]), TypeError);
  assert.throws(() => g.renderer.render(g.frame, [{ ...g.marker, rgba: [2, 0, 0, 1] }]), TypeError);
  // Two markers with different shaders fail.
  let shaderIdx = 0;
  const diffShaderFrame = Object.freeze({
    ...g.frame,
    geographic: Object.freeze({
      ...baseGeo,
      shader: () => ({ ...baseGeo.shader(), defines: `#define V ${++shaderIdx}` }),
    }),
  });
  assert.throws(() => g.renderer.render(diffShaderFrame, [g.marker, { ...g.marker, id: 'm2' }]), TypeError);
  // Invalid target dimensions fail admitTarget.
  assert.throws(() => g.renderer.render(Object.freeze({ ...g.frame, width: 0 }), [g.marker]), TypeError);
  // Re-entrant render and dispose while active, then render after dispose.
  const reentrantFrame = Object.freeze({
    ...g.frame,
    geographic: Object.freeze({
      ...baseGeo,
      resolve: pos => {
        assert.throws(() => g.renderer.render(g.frame, [g.marker]), TypeError);
        g.renderer.dispose();
        return baseGeo.resolve(pos);
      },
    }),
  });
  assert.throws(() => g.renderer.render(reentrantFrame, [g.marker]), TypeError);
  assert.throws(() => g.renderer.render(g.frame, [g.marker]), TypeError);
  g.finish(); g.stop();

  // Additional observation & glyph branches: cancelAnimationFrame throw, post-draw wrong CURRENT_QUERY,
  // dispose inside isCurrent during issue, dispose/invalidate/throw inside onComplete, context loss during retire,
  // re-entrant retire, cleanupCall live() false, CURRENT_PROGRAM/VERTEX_ARRAY_BINDING bound on retire,
  // completionLease release throw, >1 shader variants, huge dimensions, readAuthority throw before/after draw.
  {
    // 1) cancelAnimationFrame throws; post-draw getQuery returns wrong handle; dispose during issue; context loss during retire.
    const o1 = createObservationFixture();
    o1.begin();
    const origCancel = o1.raf.cancel.bind(o1.raf);
    o1.raf.cancel = () => { throw new Error('cancel boom'); };
    assert.ok(o1.issue());
    o1.observation.invalidate();
    o1.raf.cancel = origCancel;
    o1.finish();
    o1.stop();

    const o2 = createObservationFixture();
    o2.begin();
    let drewObs = false;
    const origDrawArr = o2.gl.drawArrays.bind(o2.gl);
    o2.gl.drawArrays = (...args) => { drewObs = true; return origDrawArr(...args); };
    const origGetQuery = o2.gl.getQuery.bind(o2.gl);
    o2.gl.getQuery = (target, pname) => (drewObs ? {} : origGetQuery(target, pname));
    assert.equal(o2.issue(), undefined);
    o2.gl.drawArrays = origDrawArr;
    o2.gl.getQuery = origGetQuery;
    o2.finish();
    o2.stop();

    // Post-readNativeFrameAuthority context loss inside check() (line 40) + re-entrant retire outside poll (lines 94 & 117).
    const o3 = createObservationFixture();
    o3.begin();
    let lostCalls = 0;
    const origLost3 = o3.gl.isContextLost.bind(o3.gl);
    o3.gl.isContextLost = () => (++lostCalls === 3 ? true : origLost3());
    assert.equal(o3.issue(), undefined);
    o3.gl.isContextLost = origLost3;
    o3.finish();
    o3.stop();

    const o4 = createObservationFixture();
    o4.begin();
    assert.ok(o4.issue());
    o4.finish();
    let reenteredRetire = false;
    const origDelSync4 = o4.gl.deleteSync.bind(o4.gl);
    o4.gl.deleteSync = s => {
      if (!reenteredRetire) {
        reenteredRetire = true;
        // Re-entering invalidate() and dispose() while retiring === true and working === false hits lines 94 & 117.
        o4.observation.invalidate();
        o4.observation.dispose();
      }
      return origDelSync4(s);
    };
    o4.observation.invalidate();
    o4.gl.deleteSync = origDelSync4;
    o4.stop();

    // Direct createSceneCompletionObservation for onComplete throw, dispose in onComplete, dispose in isCurrent during issue,
    // invalidate during check before onComplete, re-entrant retire, and gl.isContextLost() flipping true mid-retire.
    let currentFlag = true;
    let onCompleteHook = () => {};
    let isCurrentHook = () => currentFlag;
    let rafId = 0;
    const rafCallbacks = new Map();
    const gDirect = createObservationFixture();
    const directObs = createSceneCompletionObservation({
      gl: gDirect.gl,
      isCurrent: () => isCurrentHook(),
      requestAnimationFrame: cb => { const id = ++rafId; rafCallbacks.set(id, cb); return id; },
      cancelAnimationFrame: id => { rafCallbacks.delete(id); },
      now: () => gDirect.raf.now(),
      onComplete: (ticket, res) => onCompleteHook(ticket, res),
      onUnavailable: () => {},
    });
    const runRaf = () => {
      for (const [id, cb] of [...rafCallbacks]) { rafCallbacks.delete(id); cb(); }
    };
    // 1a) onComplete throws -> caught and discarded cleanly.
    gDirect.begin();
    onCompleteHook = () => { throw new Error('complete boom'); };
    assert.ok(directObs.issue({ plan: gDirect.plan, authority: gDirect.authority }));
    gDirect.finish();
    gDirect.gpu.settleQueries([true, true]); gDirect.gpu.signal();
    runRaf();
    // 1b) invalidate inside isCurrent check right after retire during poll -> pending !== record triggers fail().
    gDirect.begin();
    onCompleteHook = () => {};
    assert.ok(directObs.issue({ plan: gDirect.plan, authority: gDirect.authority }));
    gDirect.finish();
    gDirect.gpu.settleQueries([true, true]); gDirect.gpu.signal();
    let deleteSyncCount = 0;
    const origDelSync = gDirect.gl.deleteSync.bind(gDirect.gl);
    gDirect.gl.deleteSync = s => {
      deleteSyncCount++;
      // Re-entrant invalidate() during deleteSync exercises retiring guard (lines 94 & 117).
      if (deleteSyncCount === 1) directObs.invalidate();
      return origDelSync(s);
    };
    runRaf();
    gDirect.gl.deleteSync = origDelSync;
    // 1c) dispose() inside onComplete hits line 264 (if (closed) envelope.dispose()).
    gDirect.begin();
    onCompleteHook = () => { directObs.dispose(); };
    assert.ok(directObs.issue({ plan: gDirect.plan, authority: gDirect.authority }));
    gDirect.finish();
    gDirect.gpu.settleQueries([true, true]); gDirect.gpu.signal();
    runRaf();
    gDirect.stop();

    // 1d) dispose() inside isCurrent during issue hits line 317 (if (closed) envelope.dispose()) + line 40 (post-read closed) + line 62 (envelope.isCurrent catch).
    const gDisp = createObservationFixture();
    let obsDisp;
    let checks = 0;
    obsDisp = createSceneCompletionObservation({
      gl: gDisp.gl,
      isCurrent: () => {
        checks++;
        if (checks === 5) { obsDisp.dispose(); }
        return true;
      },
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => {},
      now: () => 0,
      onComplete: () => {},
      onUnavailable: () => {},
    });
    gDisp.begin();
    assert.equal(obsDisp.issue({ plan: gDisp.plan, authority: gDisp.authority }), undefined);
    gDisp.finish();
    gDisp.stop();

    // 1e) gl.isContextLost() flips true mid-retire -> hits line 56 (!live() in cleanupCall) and line 108 (if (lost) forgetLost()).
    const gLoss = createObservationFixture();
    gLoss.begin();
    assert.ok(gLoss.issue());
    gLoss.finish();
    const origDelQuery = gLoss.gl.deleteQuery.bind(gLoss.gl);
    gLoss.gl.deleteQuery = q => {
      gLoss.gpu.lose();
      return origDelQuery(q);
    };
    gLoss.observation.invalidate();
    gLoss.gl.deleteQuery = origDelQuery;
    gLoss.stop();
  }

  // 2) Direct bridge-glyph edges: readAuthority throw before & after draw, huge dimensions, bound program/VAO on retire,
  //    completionLease release throw, >1 shader variants when prior variant failed retirement, and closed mid-draw loop.
  {
    let reserveCount = 0;
    let completionThrew = false;
    const g2 = createObservationFixture({
      reserve: () => {
        reserveCount++;
        const idx = reserveCount;
        return {
          release() {
            if (idx === 2 && !completionThrew) {
              completionThrew = true;
              throw new Error('completion lease boom');
            }
          },
        };
      },
    });
    let firstProgram;
    let vaoHandle;
    const origCreateProg = g2.gl.createProgram.bind(g2.gl);
    g2.gl.createProgram = () => { const p = origCreateProg(); firstProgram ??= p; return p; };
    const origCreateVao = g2.gl.createVertexArray.bind(g2.gl);
    g2.gl.createVertexArray = () => { const v = origCreateVao(); vaoHandle ??= v; return v; };
    g2.begin();
    // readAuthority throws before draw (line 277) -> render still completes ordinary paint without throwing.
    assert.doesNotThrow(() => g2.renderer.render(g2.frame, [g2.marker], g2.authority, () => { throw new Error('pre-draw auth'); }));
    // readAuthority throws only on the 3rd call (post-draw line 287) -> render still completes without throwing.
    let authCalls = 0;
    assert.doesNotThrow(() => g2.renderer.render(g2.frame, [g2.marker], g2.authority, (a, gl, stage) => {
      authCalls++;
      if (authCalls === 3) throw new Error('post-draw auth');
      return readNativeFrameAuthority(a, gl, stage);
    }));
    // Oversized non-safe-integer rounded dimensions fail admitTarget (line 174).
    assert.throws(() => g2.renderer.render(Object.freeze({ ...g2.frame, width: 1e16, pixelRatio: 2 }), [g2.marker]), TypeError);
    // Bound CURRENT_PROGRAM blocks old variant deletion (line 102) -> leaves variants.size === 2 so 3rd shader fails line 140!
    const origGetParam = g2.gl.getParameter.bind(g2.gl);
    const shaderV = n => Object.freeze({
      ...g2.frame,
      geographic: Object.freeze({
        ...g2.frame.geographic,
        shader: () => ({ ...g2.frame.geographic.shader(), defines: `#define SV ${n}` }),
      }),
    });
    assert.ok(firstProgram);
    g2.gl.getParameter = p => (p === g2.gl.CURRENT_PROGRAM ? firstProgram : origGetParam(p));
    assert.throws(() => g2.renderer.render(shaderV(2), [g2.marker]), TypeError);
    assert.throws(() => g2.renderer.render(shaderV(3), [g2.marker]), TypeError);
    g2.gl.getParameter = origGetParam;
    // Bound VERTEX_ARRAY_BINDING blocks VAO deletion during dispose (line 115).
    assert.ok(vaoHandle);
    g2.gl.getParameter = p => (p === g2.gl.VERTEX_ARRAY_BINDING ? vaoHandle : origGetParam(p));
    assert.throws(() => g2.renderer.dispose(), TypeError);
    g2.gl.getParameter = origGetParam;
    g2.finish();
    // g2's completionLease threw once on first dispose, setting releaseFailed = true; clean up observation without re-throwing renderer.dispose().
    g2.observation.dispose({ contextLost: g2.gl.isContextLost() });

    // Disposing renderer mid-draw loop (between two markers) hits bridge-glyph.mjs:244 (if (closed) fail()).
    const gMid = createObservationFixture();
    gMid.begin();
    let midDisposed = false;
    const origUniform3fv = gMid.gl.uniform3fv.bind(gMid.gl);
    gMid.gl.uniform3fv = (...args) => {
      origUniform3fv(...args);
      if (!midDisposed) { midDisposed = true; gMid.renderer.dispose(); }
    };
    assert.throws(() => gMid.renderer.render(gMid.frame, [gMid.marker, { ...gMid.marker, id: 'm2' }]), TypeError);
    gMid.gl.uniform3fv = origUniform3fv;
    gMid.finish();
    gMid.stop();
  }
});

test('cleanupCall post-call context loss, glyph Float32Array allocation failure, and primary lease release failure', () => {
  // 1) completion-observation.mjs line 56: context lost during deleteQuery hits post-call !live() check.
  const obsCtx = createObservationFixture();
  obsCtx.begin();
  assert.ok(obsCtx.issue());
  obsCtx.finish();
  const origDelQuery = obsCtx.gl.deleteQuery.bind(obsCtx.gl);
  obsCtx.gl.deleteQuery = query => {
    origDelQuery(query);
    obsCtx.gpu.lose();
  };
  obsCtx.observation.invalidate();
  assert.equal(obsCtx.observation.retired(), false);
  obsCtx.observation.dispose({ contextLost: true });
  assert.equal(obsCtx.observation.retired(), true);
  obsCtx.renderer.dispose({ contextLost: true });

  // 2) bridge-glyph.mjs line 75: Float32Array allocation failure still returns a disposable renderer that releases its lease.
  let releasedStaging = 0;
  const origFloat32 = globalThis.Float32Array;
  let oomRenderer;
  try {
    globalThis.Float32Array = class extends origFloat32 {
      constructor(...args) {
        if (args[0] === 9) throw new RangeError('allocation failed');
        super(...args);
      }
    };
    const item = createObservationFixture({ reserve: () => ({ release() { releasedStaging++; } }) });
    oomRenderer = item.renderer;
    item.observation.dispose({ contextLost: false });
  } finally {
    globalThis.Float32Array = origFloat32;
  }
  assert.doesNotThrow(() => oomRenderer.dispose());
  assert.equal(releasedStaging, 1);

  // 3) bridge-glyph.mjs line 133: primary staging lease throwing during dispose sets releaseFailed and throws TypeError.
  let count = 0;
  const badPrimary = createObservationFixture({
    reserve: () => {
      const idx = ++count;
      return {
        release() {
          if (idx === 1) throw new Error('primary staging lease boom');
        },
      };
    },
  });
  badPrimary.begin();
  badPrimary.finish();
  assert.throws(() => badPrimary.renderer.dispose(), TypeError);
  badPrimary.observation.dispose({ contextLost: false });
});
