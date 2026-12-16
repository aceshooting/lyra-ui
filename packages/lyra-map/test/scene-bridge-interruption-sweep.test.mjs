import assert from 'node:assert/strict';
import test from 'node:test';
import { absolute, fixture, flush, marker, ownedLive, packet, sanitized } from './scene-bridge-fixture.mjs';

// The engine, the graphics context and the host can all re-enter the bridge from inside any call it
// makes to them. Each test interrupts one run at every distinct such call in turn, then requires that the
// bridge either recovers with the latest input or releases everything it owned.

const MAP_CALLS = ['getCanvas', 'getLayer', 'getCenter', 'getZoom', 'getPitch', 'getBearing', 'getTerrain', 'getProjection',
  'isStyleLoaded', 'prepareFeatures', 'addLayer', 'triggerRepaint'];
const HOST_CALLS = ['isCurrent', 'captureRenderInput', 'onState', 'onError'];
const GL_CALLS = ['createProgram', 'linkProgram', 'createBuffer', 'createTexture', 'drawArraysInstanced', 'fenceSync', 'clientWaitSync'];
const changed = () => packet({ acceptedSceneRevision: 2, presentationRevision: 2, markers: [marker('next'), absolute('sea')] });

/** The bridge lines an external call came from, which tell one call from another across runs. */
function callSite(name, stack) {
  const frames = stack.split('\n').filter(line => line.includes('/scene/bridge.mjs')).slice(0, 3);
  return `${name} ${frames.map(line => line.slice(line.lastIndexOf('bridge.mjs')).replace(')', '')).join(' < ')}`;
}

/** Runs a bridge to its first drawn frames, calling `interrupt` after the first external call from `at`. */
async function run(at, interrupt, visited) {
  const item = fixture({ input: packet({ markers: [marker(), absolute('flat')] }) });
  let interrupted = false;
  const wrap = (owner, names) => {
    for (const name of names) {
      const original = owner[name];
      if (typeof original !== 'function') continue;
      owner[name] = function (...args) {
        const result = Reflect.apply(original, this, args);
        if (interrupted || !visited && !at.startsWith(`${name} `)) return result;
        const { stack } = new Error();
        // This sweep does not cover interruptions inside the native layer installation itself.
        if (/\binstall \(.*lifetime\.mjs/.test(stack)) return result;
        const site = callSite(name, stack);
        visited?.add(site);
        if (site === at) { interrupted = true; interrupt(item); }
        return result;
      };
    }
  };
  wrap(item.map, MAP_CALLS); wrap(item.host, HOST_CALLS); wrap(item.gl, GL_CALLS); wrap(item.args, ['getProjectionData', 'renderTerrainHeightMap']);
  item.start();
  await item.ready();
  await item.frames(3);
  item.replace(packet({ acceptedSceneRevision: 1, presentationRevision: 3, markers: [marker('anchor', { rgba: [1, 0, 0, 1] }), absolute('flat')] }));
  await item.ready();
  await item.frames(2);
  return { item, interrupted };
}

/** Every distinct external call of an uninterrupted run. */
async function positions() {
  const visited = new Set();
  const { item } = await run(undefined, () => undefined, visited);
  item.stop(); await flush();
  assert.ok(visited.size > 40, 'the run makes enough external calls to interrupt');
  return visited;
}

function released(item, context) {
  for (const kind of ['program', 'shader', 'buffer', 'texture', 'framebuffer', 'vao', 'sync']) assert.equal(ownedLive(item, kind).length, 0, `${context} releases every ${kind}`);
  assert.equal(item.nativeEvents.count(), 0, `${context} removes native listeners`);
  assert.equal(item.canvasEvents.count(), 0, `${context} removes canvas listeners`);
  assert.equal(item.calls.unsubscribe, item.calls.subscribe, `${context} releases the input subscription`);
  assert.equal(item.layers.size, 0, `${context} removes its layer`);
}

for (const [name, interrupt] of [
  ['disposal', item => item.stop()],
  ['host abort', item => item.controller.abort()],
]) {
  test(`${name} during any external call releases every native resource`, async () => {
    for (const at of await positions()) {
      const { item, interrupted } = await run(at, interrupt);
      item.stop(); await flush();
      sanitized(item);
      if (interrupted) released(item, `${name} at ${at}`);
    }
  });
}

for (const [name, interrupt] of [
  ['accepted input replacement', item => item.replace(changed())],
  ['camera movement', item => item.view({ zoom: 3 })],
  ['style invalidation', item => { item.bridge?.invalidateStyle(); item.nativeEvents.emit('style.load'); }],
  ['a visibility round trip', item => { item.bridge?.setVisible(false); item.bridge?.setVisible(true); }],
  ['context loss and restoration', item => { item.loss(); queueMicrotask(() => item.restore()); }],
]) {
  test(`${name} during any external call still ends with the latest input installed and drawn`, async () => {
    for (const at of await positions()) {
      const { item } = await run(at, interrupt);
      const final = packet({ acceptedSceneRevision: 9, presentationRevision: 9, markers: [absolute('final')] });
      item.replace(final); await item.ready(); await item.frames(3);
      item.gpu.draws.length = 0; await item.frames(1);
      sanitized(item);
      assert.equal(item.states.at(-1)?.acceptedSceneRevision, 9, `${name} at ${at} publishes the final revision`);
      assert.equal(item.states.at(-1)?.state, 'installed', `${name} at ${at} installs the final input`);
      assert.ok(item.gpu.draws.length > 0, `${name} at ${at} draws the final input`);
      item.stop(); await flush();
      released(item, `${name} at ${at}`);
    }
  });
}

test('losing host currency during any external call stops publication and drawing', async () => {
  for (const at of await positions()) {
    let published = -1;
    const { item, interrupted } = await run(at, value => { value.expire(); published = value.states.length; value.gpu.draws.length = 0; });
    if (!interrupted) { item.stop(); await flush(); continue; }
    // The call that expired the host may finish its own notification or draw, but nothing follows it.
    const states = item.states.length, draws = item.gpu.draws.length;
    assert.ok(states - published <= 1, `expiry at ${at} publishes nothing further`);
    item.replace(changed()); await item.ready(); await item.frames(2);
    assert.equal(item.states.length, states); assert.equal(item.gpu.draws.length, draws);
    item.stop(); await flush();
    sanitized(item);
  }
});

test('a host whose error callback throws still recovers, and one that accepts errors sees each once', async () => {
  for (const throws of [true, false]) {
    const item = fixture({ input: packet({ markers: [absolute()] }) });
    if (throws) item.controls.onError = () => { throw new Error('host failure'); };
    item.start(); await item.ready(); await item.frames(1);
    const repaint = item.map.triggerRepaint;
    item.map.triggerRepaint = () => { throw new Error('repaint refused'); };
    assert.doesNotThrow(() => item.bridge.requestFrame());
    assert.deepEqual(item.errors, ['engine']);
    item.map.triggerRepaint = repaint;
    const before = item.calls.repaint;
    item.bridge.requestFrame();
    assert.equal(item.calls.repaint, before + 1);
    item.stop(); await flush();
    sanitized(item);
  }
});
