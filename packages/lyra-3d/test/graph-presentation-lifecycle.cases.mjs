import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, Material, Texture, InstancedMesh, Object3D, Group } from 'three';
import {
  createGraphPresentationWork,
  readGraphPresentationCandidate,
  prepareGraphPresentationRetirement,
} from '../dist/graph/presentation-work.js';
import {
  withProperty,
  invalidState,
  tinyPresentationFixture,
  finishPresentation,
  retirePresentation,
  aborted,
  preparePresentationFixture,
  presentationCanvas,
  emptyPresentationStorage,
} from './graph-presentation-work-fixtures.mjs';

function presentationMethod(prototype, key, wrap, action) {
  const previous = Object.getOwnPropertyDescriptor(prototype, key), original = prototype[key];
  Object.defineProperty(prototype, key, { configurable: true, writable: true, value: wrap(original) });
  try { return action(); } finally { if (previous) Object.defineProperty(prototype, key, previous); else delete prototype[key]; }
}
function observePresentationNatives(action, onRelease) {
  const acquired = new Set(), released = new Map();
  const capture = original => function (...args) { acquired.add(this); return Reflect.apply(original, this, args); };
  const release = original => function (...args) { released.set(this, (released.get(this) ?? 0) + 1); const value = Reflect.apply(original, this, args); onRelease?.(this); return value; };
  const hooks = [[Material.prototype, 'setValues', capture], [InstancedMesh.prototype, 'updateMorphTargets', capture],
    [BufferGeometry.prototype, 'dispose', release], [Material.prototype, 'dispose', release],
    [Texture.prototype, 'dispose', release], [InstancedMesh.prototype, 'dispose', release]];
  const observed = { acquired, released, assertReleased() {
    for (const resource of acquired) assert.equal(released.get(resource), 1);
    for (const count of released.values()) assert.equal(count, 1);
  } };
  const install = index => index === hooks.length ? action(observed)
    : presentationMethod(...hooks[index], () => install(index + 1));
  const textureUpdate = Object.getOwnPropertyDescriptor(Texture.prototype, 'needsUpdate');
  assert.equal(Object.getOwnPropertyDescriptor(BufferGeometry.prototype, 'type'), undefined);
  return withProperty(BufferGeometry.prototype, 'type', { configurable: true, set(value) {
    Object.defineProperty(this, 'type', { value, writable: true, enumerable: true, configurable: true }); acquired.add(this);
  } }, () => withProperty(Texture.prototype, 'needsUpdate', { ...textureUpdate, set(value) {
    acquired.add(this); textureUpdate.set.call(this, value);
  } }, () => install(0)));
}

test('presentation construction is inert and closed/running state precedes invalid budgets', () => {
  let callbacks = 0;
  const work = createGraphPresentationWork(new Proxy({}, { get() { assert.fail('factory read input'); } }), () => { callbacks++; }, () => { callbacks++; return true; });
  assert.equal(callbacks, 0); work.dispose(); work.dispose(); assert.throws(() => work.step(0), invalidState);
  const fixture = tinyPresentationFixture(), active = createGraphPresentationWork(fixture.input); let result;
  try {
    for (const budget of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => active.step(budget), { name: 'RangeError' });
    result = finishPresentation(active, 1); assert.throws(() => active.step(0), invalidState);
  } finally { if (result) retirePresentation(result.candidate); active.dispose(); }
});

for (const spatial of [false, true]) test(`every partial ${spatial ? 'spatial' : 'ordinary'} coordinator cursor retires acquired native owners`, () => {
  const controlFixture = tinyPresentationFixture(spatial), control = createGraphPresentationWork(controlFixture.input);
  const complete = finishPresentation(control, 1), total = complete.totals.operations; retirePresentation(complete.candidate); control.dispose();
  for (let stop = 0; stop < total; stop++) {
    const fixture = tinyPresentationFixture(spatial);
    observePresentationNatives(observed => {
      const work = createGraphPresentationWork(fixture.input);
      try {
        for (let step = 0; step < stop; step++) assert.equal(work.step(1).done, false);
        work.dispose(); work.dispose(); observed.assertReleased(); assert.throws(() => work.step(0), invalidState);
      } finally { work.dispose(); }
    });
  }
});

for (const spatial of [false, true]) test(`every ${spatial ? 'spatial' : 'ordinary'} coordinator guard fences cancellation and nested stepping`, () => {
  let total = 0; const fixture = tinyPresentationFixture(spatial), control = createGraphPresentationWork(fixture.input, undefined, () => { total++; return true; });
  const complete = finishPresentation(control, 1); retirePresentation(complete.candidate); control.dispose();
  for (let stop = 1; stop <= total; stop++) for (const mode of ['stale', 'dispose', 'reenter']) {
    let calls = 0, work; const fresh = tinyPresentationFixture(spatial);
    observePresentationNatives(observed => {
      work = createGraphPresentationWork(fresh.input, undefined, () => {
        if (++calls === stop) {
          if (mode === 'stale') return false;
          if (mode === 'dispose') work.dispose(); else assert.throws(() => work.step(0), invalidState);
        }
        return true;
      });
      let result;
      try {
        if (mode === 'reenter') { result = finishPresentation(work, 1); assert.equal(calls, total); retirePresentation(result.candidate); result = undefined; }
        else { assert.throws(() => finishPresentation(work, 1), aborted); assert.equal(calls, stop); }
        observed.assertReleased(); assert.throws(() => work.step(0), invalidState);
      } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
    });
  }
});

test('originating guard failures including falsey values survive throwing native cleanup', () => {
  for (const original of [undefined, null, false, 0, '', new Error('guard stopped')]) {
    const fixture = tinyPresentationFixture(true); let fail = false, caught = false;
    observePresentationNatives(observed => {
      const work = createGraphPresentationWork(fixture.input, undefined, () => { if (fail) throw original; return true; });
      try {
        for (let calls = 0; calls < 1000 && observed.acquired.size < 4; calls++) work.step(1);
        assert.ok(observed.acquired.size >= 4); fail = true;
        try { work.step(1); } catch (error) { caught = true; assert.equal(error, original); }
        assert.equal(caught, true); observed.assertReleased();
      } finally { work.dispose(); }
    }, () => { if (fail) throw new Error('cleanup failed'); });
  }
});

test('native construction callback cancellation adopts returned owners before disposal', () => {
  const controlFixture = tinyPresentationFixture(); let count = 0;
  presentationMethod(Material.prototype, 'setValues', original => function (...args) { count++; return Reflect.apply(original, this, args); }, () => {
    const work = createGraphPresentationWork(controlFixture.input), result = finishPresentation(work); retirePresentation(result.candidate); work.dispose();
  });
  for (let stop = 1; stop <= count; stop++) {
    const fixture = tinyPresentationFixture(); let calls = 0, work;
    observePresentationNatives(observed => presentationMethod(Material.prototype, 'setValues', original => function (...args) {
      const value = Reflect.apply(original, this, args); if (++calls === stop) work.dispose(); return value;
    }, () => {
      work = createGraphPresentationWork(fixture.input);
      try { assert.throws(() => finishPresentation(work, 1), aborted); assert.equal(calls, stop); observed.assertReleased(); }
      finally { work.dispose(); }
    }));
  }
});

test('a native backing allocation failure retires all previously completed child owners', () => {
  const fixture = tinyPresentationFixture(true), Original = Float32Array, descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Float32Array');
  let calls = 0, failed = false;
  const originalError = new Error('allocation failed'), work = createGraphPresentationWork(fixture.input);
  observePresentationNatives(observed => withProperty(globalThis, 'Float32Array', { ...descriptor, value: new Proxy(Original, {
    construct(target, args, newTarget) { if (++calls === 14) { failed = true; throw originalError; } return Reflect.construct(target, args, newTarget); },
  }) }, () => {
    try { assert.throws(() => finishPresentation(work, 1), error => error === originalError); assert.equal(failed, true); observed.assertReleased(); }
    finally { work.dispose(); }
  }));
});

test('canvas factory cancellation disposes its returned canvas and all completed views', () => {
  const fixture = preparePresentationFixture(), canvases = []; let work;
  observePresentationNatives(observed => {
    work = createGraphPresentationWork(fixture.input, () => {
      const canvas = presentationCanvas(fixture.options); canvases.push(canvas); if (canvases.length === 2) work.dispose(); return canvas.create();
    });
    try {
      assert.throws(() => finishPresentation(work, 1), aborted); assert.equal(canvases.length, 2); observed.assertReleased();
      for (const canvas of canvases) { assert.equal(canvas.canvas.width, 1); assert.equal(canvas.canvas.height, 1); }
    } finally { work.dispose(); }
  });
});

test('canvas context failures retain their original error and retire an already prepared view', () => {
  const fixture = preparePresentationFixture(), original = new Error('context failed'), canvases = []; let work;
  observePresentationNatives(observed => {
    work = createGraphPresentationWork(fixture.input, () => {
      const canvas = presentationCanvas(fixture.options); canvases.push(canvas);
      if (canvases.length === 2) Object.defineProperty(canvas.canvas, 'getContext', { get() { throw original; } });
      return canvas.create();
    });
    try {
      assert.throws(() => finishPresentation(work, 1), error => error === original); assert.equal(canvases.length, 2); observed.assertReleased();
      for (const canvas of canvases) { assert.equal(canvas.canvas.width, 1); assert.equal(canvas.canvas.height, 1); }
    } finally { work.dispose(); }
  });
});

test('every detached root-add callback can cancel without publishing or leaking a native owner', () => {
  let total = 0; const controlFixture = tinyPresentationFixture(true);
  presentationMethod(Object3D.prototype, 'add', original => function (...args) { total++; return Reflect.apply(original, this, args); }, () => {
    const work = createGraphPresentationWork(controlFixture.input), result = finishPresentation(work); retirePresentation(result.candidate); work.dispose();
  });
  for (let stop = 1; stop <= total; stop++) {
    const fixture = tinyPresentationFixture(true); let calls = 0, work, fired = false;
    observePresentationNatives(observed => presentationMethod(Object3D.prototype, 'add', original => function (...args) {
      const value = Reflect.apply(original, this, args); if (++calls === stop) { fired = true; work.dispose(); } return value;
    }, () => {
      work = createGraphPresentationWork(fixture.input);
      try { assert.throws(() => finishPresentation(work, 1), aborted); assert.equal(fired, true); observed.assertReleased(); }
      finally { work.dispose(); }
    }));
  }
});

test('the final transfer guard cannot publish after disposing while returning true', () => {
  const fixture = tinyPresentationFixture(true); let total = 0;
  const control = createGraphPresentationWork(fixture.input, undefined, () => { total++; return true; }), complete = finishPresentation(control, 1);
  retirePresentation(complete.candidate); control.dispose();
  const fresh = tinyPresentationFixture(true); let calls = 0, work;
  observePresentationNatives(observed => {
    work = createGraphPresentationWork(fresh.input, undefined, () => { if (++calls === total) work.dispose(); return true; });
    try { assert.throws(() => finishPresentation(work, 1), aborted); assert.equal(calls, total); observed.assertReleased(); }
    finally { work.dispose(); }
  });
});

test('malformed previous storage amounts reject before any native construction', () => {
  const paths = [['cpuBytes'], ['gpuAttributeBytes'], ['gpuTextureBytes'], ['canvasBackingEstimateBytes'], ['customActual', 'cpuBytes'],
    ['customActual', 'gpuBytes'], ['customActual', 'accountedBytes'], ['hostReservationBytes']];
  for (const path of paths) for (const value of [-1, 0.5, NaN, Number.MAX_SAFE_INTEGER + 2, '1']) {
    const fixture = tinyPresentationFixture(), previous = emptyPresentationStorage();
    if (path.length === 1) previous[path[0]] = value; else previous[path[0]][path[1]] = value;
    fixture.input.previousStorage = previous;
    observePresentationNatives(observed => {
      const work = createGraphPresentationWork(fixture.input);
      try {
        assert.throws(() => finishPresentation(work, 1), { name: 'RangeError', message: 'Invalid previous graph presentation storage' });
        assert.equal(observed.acquired.size, 0); assert.throws(() => work.step(1), invalidState);
      } finally { work.dispose(); }
    });
  }
});

for (const spatial of [false, true]) test(`a ${spatial ? 'spatial' : 'ordinary'} slot constructor failure detaches the wrappers it already linked`, () => {
  for (const failAt of [1, 2, 3]) {
    const fixture = tinyPresentationFixture(spatial), original = new Error(`slot link ${failAt} failed`), linked = [];
    let calls = 0;
    observePresentationNatives(observed => presentationMethod(Object3D.prototype, 'add', add => function (...objects) {
      if (new Error().stack.includes('createGraphPresentationSlots')) {
        if (++calls === failAt) throw original;
        linked.push(...objects);
      }
      return Reflect.apply(add, this, objects);
    }, () => {
      const work = createGraphPresentationWork(fixture.input);
      try {
        assert.throws(() => finishPresentation(work, 1), error => error === original);
        assert.equal(calls, failAt); assert.equal(linked.length, failAt - 1);
        for (const wrapper of linked) { assert.ok(wrapper instanceof Group); assert.equal(wrapper.parent, null); }
        observed.assertReleased(); assert.throws(() => work.step(1), invalidState);
      } finally { work.dispose(); }
    }));
  }
});

test('a view that lost its body owner is refused before retirement touches any native owner', () => {
  const fixture = tinyPresentationFixture(), work = createGraphPresentationWork(fixture.input); let result;
  try {
    result = finishPresentation(work); const { record } = result, primary = record.primary;
    observePresentationNatives(observed => {
      record.primary = { ...primary, ordinary: undefined, composite: undefined }; record.selectedView = record.primary;
      try { assert.throws(() => prepareGraphPresentationRetirement(result.candidate), invalidState); }
      finally { record.primary = primary; record.selectedView = primary; }
      assert.equal(observed.released.size, 0);
    });
    assert.equal(readGraphPresentationCandidate(result.candidate), record);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('malformed presentation scalars and dependencies reject before any native construction', () => {
  const cases = [['width', -1], ['width', NaN], ['height', -0.5], ['height', Infinity], ['fittedDistance', 0], ['fittedDistance', NaN],
    ['revision', -1], ['revision', 0.5], ['revision', Number.MAX_SAFE_INTEGER + 1], ['firstOwner', 1], ['dependencies', null], ['dependencies', 'scope']];
  for (const [key, value] of cases) {
    const fixture = tinyPresentationFixture(); fixture.input[key] = value;
    observePresentationNatives(observed => {
      const work = createGraphPresentationWork(fixture.input);
      try {
        assert.throws(() => finishPresentation(work, 1), { name: 'RangeError', message: 'Invalid graph presentation inputs' }, `${key}: ${String(value)}`);
        assert.equal(observed.acquired.size, 0); assert.throws(() => work.step(1), invalidState);
      } finally { work.dispose(); }
    });
  }
  const control = tinyPresentationFixture(); Object.assign(control.input, { width: 0, height: 0, revision: 0, firstOwner: false });
  const work = createGraphPresentationWork(control.input); let result;
  try { result = finishPresentation(work); assert.equal(result.record.fitted, undefined); }
  finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});
