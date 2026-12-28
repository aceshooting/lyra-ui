import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createSceneBridge } from '../src/scene/bridge.mjs';
import { fixture, marker, packet, absolute, latest, sanitized, events, ownedLive, sampleCalls, hasUniform } from './scene-bridge-fixture.mjs';

for (const [name, change] of [
  ['missing revision', input => { delete input.acceptedSceneRevision; }],
  ['zero scene revision', input => { input.acceptedSceneRevision = 0; }],
  ['fractional presentation revision', input => { input.presentationRevision = 1.5; }],
  ['non-boolean motion', input => { input.reducedMotion = 'true'; }],
  ['negative padding', input => { input.allocation.padding.top = -1; }],
  ['nonfinite padding', input => { input.allocation.padding.left = NaN; }],
  ['non-array markers', input => { input.markers = {}; }],
  ['subclassed markers', input => { input.markers = new (class extends Array {})(...input.markers); }],
  ['sparse markers', input => { input.markers = Array(1); }],
  ['excessive markers', input => { input.markers = Array(2001).fill(input.markers[0]); }],
  ['invalid marker color size', input => { input.markers[0].rgba = [1, 1, 1]; }],
  ['invalid marker altitude reference', input => { input.markers[0].position.altitudeReference = 'relative'; }],
]) {
  test(`bridge rejects ${name} without allocating and recovers on a valid packet`, async () => {
    const input = structuredClone(packet({ markers: [absolute()] })); change(input);
    const item = fixture({ input }); item.start();
    try {
      await item.ready(); await item.frames();
      assert.equal(item.calls.add.length, 0); assert.equal(item.gpu.created.size, 0);
      assert.ok(item.errors.length > 0);
      item.replace(packet({ acceptedSceneRevision: 2, presentationRevision: 2, markers: [absolute()] }));
      await item.ready(); await item.frames();
      assert.equal(latest(item).state, 'installed'); assert.equal(latest(item).acceptedSceneRevision, 2);
      assert.ok(item.gpu.draws.length > 0); sanitized(item);
    } finally { item.stop(); }
    assert.equal(item.nativeEvents.count(), 0); assert.equal(item.canvasEvents.count(), 0);
  });
}

test('null packets and accessor-bearing marker records fail without invoking caller getters', async () => {
  const item = fixture(); item.replace(null); item.start();
  let reads = 0;
  try {
    await item.ready(); assert.equal(item.calls.add.length, 0); assert.ok(item.errors.length > 0);
    const input = structuredClone(packet({ markers: [absolute()] }));
    Object.defineProperty(input.markers[0], 'id', { get() { reads++; return 'injected'; } });
    item.replace(input); await item.ready();
    assert.equal(reads, 0); assert.equal(item.gpu.created.size, 0);
    item.replace(packet({ markers: [absolute()] })); await item.ready(); await item.frames();
    assert.equal(latest(item).state, 'installed');
  } finally { item.stop(); }
});

for (const method of ['captureInput', 'subscribeInput', 'claimPaintSerial', 'captureCameraFacts']) {
  test(`missing completion ${method} refuses construction before listener installation`, () => {
    const item = fixture();
    item.host.completion = { captureInput() {}, subscribeInput() {}, claimPaintSerial() {}, captureCameraFacts() {} };
    item.host.completion[method] = null;
    assert.throws(() => item.start(), TypeError);
    assert.equal(item.nativeEvents.count(), 0); assert.equal(item.canvasEvents.count(), 0);
    assert.equal(item.calls.subscribe, 0);
  });
}

for (const field of ['isCurrent', 'captureRenderInput', 'subscribeRenderInput', 'onState', 'onError']) {
  test(`missing host ${field} refuses construction without native work`, () => {
    const item = fixture(); item.host[field] = null;
    assert.throws(() => item.start(), TypeError);
    assert.equal(item.nativeEvents.count(), 0); assert.equal(item.canvasEvents.count(), 0);
    assert.equal(item.gpu.created.size, 0);
  });
}

for (const canvas of [null, {}, { addEventListener() {} }, { removeEventListener() {} }]) {
  test(`incomplete native canvas ${Object.keys(canvas ?? {}).join(',') || 'none'} refuses construction`, () => {
    const item = fixture(); item.map.getCanvas = () => canvas;
    assert.throws(() => item.start(), TypeError);
    assert.equal(item.nativeEvents.count(), 0); assert.equal(item.calls.subscribe, 0);
  });
}

test('a failed input subscription unwinds all listeners registered during bridge construction', () => {
  const item = fixture();
  item.host.subscribeRenderInput = () => { throw new Error('Input subscription failed'); };
  assert.throws(() => createSceneBridge(item.map, item.host), /Input subscription failed/);
  assert.equal(item.nativeEvents.count(), 0);
  assert.equal(item.canvasEvents.count(), 0);
  assert.equal(item.gpu.created.size, 0);
});

for (const operation of ['native observer', 'canvas observer']) {
  test(`failed bridge construction preserves its original cause when removing a ${operation} also throws`, () => {
    const item = fixture(), failure = new Error('Input subscription failed');
    item.host.subscribeRenderInput = () => { throw failure; };
    if (operation === 'native observer') {
      const off = item.map.off;
      item.map.off = (name, callback) => { off(name, callback); throw new Error('Native cleanup failed'); };
    } else {
      const remove = item.gl.canvas.removeEventListener;
      item.gl.canvas.removeEventListener = (...args) => { remove(...args); throw new Error('Canvas cleanup failed'); };
    }
    assert.throws(() => item.start(), error => error === failure);
    assert.equal(item.nativeEvents.count(), 0); assert.equal(item.canvasEvents.count(), 0);
  });

  test(`bridge disposal completes resource retirement despite a throwing ${operation}`, async () => {
    const item = fixture({ input: packet({ markers: [absolute()] }) }); item.start();
    await item.ready(); await item.frames(); assert.ok(ownedLive(item, 'Program').length > 0);
    if (operation === 'native observer') {
      const off = item.map.off;
      item.map.off = (name, callback) => { off(name, callback); throw new Error('Native cleanup failed'); };
    } else {
      const remove = item.gl.canvas.removeEventListener;
      item.gl.canvas.removeEventListener = (...args) => { remove(...args); throw new Error('Canvas cleanup failed'); };
    }
    assert.doesNotThrow(() => item.stop()); await item.ready();
    assert.equal(item.nativeEvents.count(), 0); assert.equal(item.canvasEvents.count(), 0);
    assert.equal(item.calls.unsubscribe, 1); assert.equal(item.layers.size, 0);
    for (const kind of ['Program', 'Shader', 'VertexArray', 'Buffer', 'Texture']) assert.equal(ownedLive(item, kind).length, 0);
  });
}

for (const cleanupThrows of [false, true]) test(`failed visibility registration releases the attached listener${cleanupThrows ? ' even when removal throws' : ''}`, () => {
  const item = fixture(), visibility = events(), failure = new Error('Visibility registration failed');
  item.host.completion = { captureInput() {}, subscribeInput() { return () => {}; }, claimPaintSerial() {}, captureCameraFacts() {} };
  item.gl.canvas.ownerDocument = {
    hidden: false,
    addEventListener(name, callback) { visibility.add(name, callback); throw failure; },
    removeEventListener(name, callback) { visibility.remove(name, callback); if (cleanupThrows) throw new Error('Visibility cleanup failed'); },
  };
  assert.throws(() => item.start(), error => error === failure);
  assert.equal(visibility.count(), 0); assert.equal(item.nativeEvents.count(), 0);
  assert.equal(item.canvasEvents.count(), 0);
});

for (const event of ['move', 'resize', 'terrain', 'projectiontransition', 'sourcedata', 'style.load', 'render']) {
  test(`failed ${event} listener registration unwinds an interrupted native subscription`, () => {
    const item = fixture(), on = item.map.on;
    item.map.on = (name, callback) => {
      on(name, callback);
      if (name === event) throw new Error('Native registration failed');
      return item.map;
    };
    assert.throws(() => item.start(), /Native registration failed/);
    assert.equal(item.nativeEvents.count(), 0); assert.equal(item.canvasEvents.count(), 0);
  });
}

for (const event of ['webglcontextlost', 'webglcontextrestored']) {
  test(`failed ${event} listener registration retires both canvas and map observers`, () => {
    const item = fixture(), add = item.gl.canvas.addEventListener;
    item.gl.canvas.addEventListener = (name, callback, options) => {
      add(name, callback, options);
      if (name === event) throw new Error('Canvas registration failed');
    };
    assert.throws(() => item.start(), /Canvas registration failed/);
    assert.equal(item.nativeEvents.count(), 0); assert.equal(item.canvasEvents.count(), 0);
  });
}

test('synchronous abort during subscription releases the returned subscription once', async () => {
  const item = fixture(), subscribe = item.host.subscribeRenderInput;
  item.host.subscribeRenderInput = callback => {
    const release = subscribe(callback); item.controller.abort(); return release;
  };
  item.start(); await item.ready();
  assert.equal(item.calls.unsubscribe, 1); assert.equal(item.calls.add.length, 0);
  assert.equal(item.nativeEvents.count(), 0); assert.equal(item.canvasEvents.count(), 0);
  item.stop(); assert.equal(item.calls.unsubscribe, 1);
});

test('a missing release callback rejects construction and removes native observers', () => {
  const item = fixture(); item.host.subscribeRenderInput = () => undefined;
  assert.throws(() => item.start(), TypeError);
  assert.equal(item.nativeEvents.count(), 0); assert.equal(item.canvasEvents.count(), 0);
});

test('throwing presentation and unsubscribe callbacks cannot prevent native cleanup', async () => {
  const item = fixture({ input: packet({ markers: [absolute()] }) }), subscribe = item.host.subscribeRenderInput;
  item.controls.onState = () => { throw new Error('Presentation failed'); };
  item.host.subscribeRenderInput = callback => {
    const release = subscribe(callback); return () => { release(); throw new Error('Subscription cleanup failed'); };
  };
  item.start(); await item.ready(); await item.frames();
  assert.ok(item.gpu.draws.length > 0);
  item.stop(); await item.ready();
  assert.equal(item.calls.unsubscribe, 1);
  assert.equal(item.nativeEvents.count(), 0); assert.equal(item.canvasEvents.count(), 0);
});

test('a missing optional preparation method still permits ordinary native layer installation', async () => {
  const item = fixture({ input: packet({ markers: [absolute()] }) }); delete item.map.prepareFeatures;
  item.start();
  try {
    await item.ready(); await item.frames();
    assert.equal(item.calls.add.length, 1); assert.ok(item.gpu.draws.length > 0);
    assert.equal(latest(item).state, 'installed');
  } finally { item.stop(); }
});

test('context loss reports the context-lost code once through status and errors', async () => {
  const item = fixture(); item.start(); await item.ready(); await item.frames();
  item.loss(); item.loss(); await item.ready();
  assert.deepEqual(item.errors.filter(code => code === 'context-lost'), ['context-lost']);
  assert.deepEqual([item.states.at(-1).state, item.states.at(-1).code], ['unavailable', 'context-lost']);
  item.stop();
});

test('more markers than the packet bound report the limit code', async () => {
  const markers = Array.from({ length: 2001 }, (_, index) => marker(`m${index}`));
  const item = fixture({ input: packet({ markers }) }); item.start(); await item.ready();
  assert.deepEqual(item.errors, ['limit']); assert.equal(item.calls.add.length, 0);
  item.stop();
});

test('terrain markers on the Mercator latitude bound install without an engine failure', async () => {
  const edge = (id, latitude) => marker(id, { position: { lngLat: [0, latitude], altitude: 0, altitudeReference: 'terrain' } });
  const item = fixture({ input: packet({ markers: [edge('north', 85.0511287798066), edge('south', -85.0511287798066)] }) });
  item.start(); await item.ready(); await item.frames();
  assert.deepEqual(item.errors, []); assert.equal(item.calls.add.length, 1);
  item.stop();
});

test('vertex attribute snapshots accept typed arrays from another realm', async () => {
  const foreign = runInNewContext('({ Float32Array, Int32Array, Uint32Array })');
  const item = fixture(), original = item.gl.getVertexAttrib;
  item.gl.getVertexAttrib = function (...values) { const value = original.apply(this, values); return new foreign[value.constructor.name](value); };
  item.gpu.setCoverage(125, 1); item.start(); await item.ready(); await item.frames();
  assert.equal(sampleCalls(item), 1, 'terrain sampling snapshots and restores vertex attributes');
  assert.ok(item.gpu.draws.some(draw => hasUniform(draw, [4096, 4096, 132])));
  item.stop();
});

test('synthetic map context loss and restoration on worker restart releases live GPU handles and restores markers', async () => {
  const item = fixture({ input: packet({ markers: [absolute()] }) });
  item.start();
  try {
    await item.ready(); await item.frames();
    assert.ok(ownedLive(item, 'Program').length > 0);
    assert.ok(ownedLive(item, 'VertexArray').length > 0);
    // WorkerPool.restart() fires synthetic webglcontextlost on the map without DOM canvas events
    // and while gl.isContextLost() remains false.
    item.nativeEvents.emit('webglcontextlost');
    await item.ready();
    for (const kind of ['Program', 'Shader', 'VertexArray', 'Buffer', 'Texture']) {
      assert.equal(ownedLive(item, kind).length, 0, `${kind} handles must be deleted on synthetic worker restart`);
    }
    assert.equal(latest(item).state, 'unavailable');
    assert.equal(latest(item).code, 'context-lost');
    // Simulate MapLibre rebuilding the style without custom layers, then firing webglcontextrestored on map.
    item.layers.clear();
    item.gpu.draws.length = 0;
    item.nativeEvents.emit('webglcontextrestored');
    await item.ready(); await item.frames();
    assert.equal(latest(item).state, 'installed');
    assert.ok(item.gpu.draws.length > 0, 'markers must re-render after synthetic worker restart');
  } finally { item.stop(); }
});

test('bridge defers listener cleanup during active render disposal and rejects style readiness while awaiting style', async () => {
  // 1) Disposing bridge during an active render callback defers listener cleanup via microtask cleanly.
  const item = fixture({ input: packet({ markers: [absolute()] }) });
  let disposedMidRender = false;
  const origDraw = item.gl.drawArrays.bind(item.gl);
  item.gl.drawArrays = (...args) => {
    origDraw(...args);
    if (!disposedMidRender) {
      disposedMidRender = true;
      item.stop();
    }
  };
  item.start();
  await item.ready();
  await item.frames();
  await item.ready();
  assert.equal(disposedMidRender, true);
  assert.equal(item.canvasEvents.count(), 0);

  // 2) invalidateStyle() puts bridge into awaitingStyle until style.load arrives, rejecting premature mount attempts.
  const item2 = fixture({ input: packet({ markers: [absolute()] }) });
  let prepareResolve;
  item2.controls.onPrepare = () => new Promise(resolve => { prepareResolve = resolve; });
  item2.start();
  await item2.ready();
  item2.bridge.invalidateStyle();
  prepareResolve?.();
  await item2.ready();
  assert.equal(item2.calls.add.length, 0);
  item2.stop();
});

test('bridge guards deferPendingInput races, operationCurrent reentry, cleanupListeners deferral, cleanupOwner reentry, and point-dispose inUse', async () => {
  // 1) Lines 233 & 234: deferPendingInput returns false when capture() invalidates local state (line 233)
  //    or map.getLayer() changes handle between checks (line 234).
  for (const mode of ['invalidate-on-capture', 'swap-layer']) {
    const item = fixture({ input: packet({ markers: [absolute()] }) });
    const origCapture = item.host.captureRenderInput;
    let intercept = false;
    let capCalls = 0;
    const nextInput = packet({ acceptedSceneRevision: 2, presentationRevision: 2, markers: [absolute()] });
    item.host.captureRenderInput = () => {
      if (!intercept) return origCapture();
      capCalls++;
      if (mode === 'invalidate-on-capture' && capCalls === 2) item.bridge.invalidateStyle();
      return nextInput;
    };
    item.start();
    await item.ready();
    await item.frames();
    const layerEntry = [...item.layers.values()][0];
    const origGetLayer = item.map.getLayer;
    let getLayerCalls = 0;
    if (mode === 'swap-layer') {
      item.map.getLayer = id => {
        getLayerCalls++;
        if (getLayerCalls === 2) return {};
        return origGetLayer(id);
      };
    }
    intercept = true;
    layerEntry.layer.render.call(layerEntry.layer, item.gl, item.args);
    intercept = false;
    item.map.getLayer = origGetLayer;
    assert.ok(mode === 'swap-layer' ? getLayerCalls >= 2 : capCalls >= 2);
    item.stop();
  }

  // 3) Line 306: operationCurrent returns false when gl.isContextLost() mutates visibility while returning false.
  {
    const item = fixture({ input: packet({ markers: [absolute()] }) });
    item.start();
    await item.ready();
    await item.frames();
    const origIsLost = item.gl.isContextLost.bind(item.gl);
    let isLostCalls = 0;
    let flipped = false;
    item.gl.isContextLost = () => {
      isLostCalls++;
      // Call 1 is the render() entry check; call 2 runs inside operationCurrent().
      if (isLostCalls === 2) { flipped = true; item.bridge.setVisible(false); }
      return origIsLost();
    };
    await item.frames();
    item.gl.isContextLost = origIsLost;
    assert.equal(flipped, true);
    item.stop();
  }

  // 4) Line 335: synchronous webglcontextlost before glyph staging lease while disposed mid-render
  //    removes the last owner while activeCallback is live, so cleanupListeners defers via queueMicrotask.
  {
    const item = fixture({ input: packet({ markers: [absolute()] }) });
    item.start();
    await item.ready();
    await item.frames();
    let triggered = false;
    const origIsLost = item.gl.isContextLost.bind(item.gl);
    item.gl.isContextLost = () => {
      if (!triggered) {
        triggered = true;
        item.stop();
        item.canvasEvents.emit('webglcontextlost', { preventDefault() {} });
      }
      return origIsLost();
    };
    await item.frames();
    await item.ready();
    item.gl.isContextLost = origIsLost;
    assert.equal(triggered, true);
    assert.equal(item.canvasEvents.count(), 0);
  }

  // 5) Lines 369 & 389: during point-dispose (activeCallback is undefined, operation.owner === owner),
  //    re-entering cleanupOwner via webglcontextlost hits owner.cleaning guard, and during terrain-dispose
  //    (operation.owner === owner.sampler), layer.onRemove hits operation.owner === owner.sampler in inUse().
  {
    const item = fixture({ input: packet({ markers: [absolute()] }) });
    item.start();
    await item.ready();
    await item.frames();
    const layerEntry = [...item.layers.values()][0];
    let reentered = false;
    const origDelProgram = item.gl.deleteProgram.bind(item.gl);
    item.gl.deleteProgram = program => {
      if (!reentered) {
        reentered = true;
        layerEntry.layer.onRemove?.(item.map, item.gl);
        item.canvasEvents.emit('webglcontextlost', { preventDefault() {} });
      }
      origDelProgram(program);
    };
    item.bridge.invalidateStyle();
    item.gl.deleteProgram = origDelProgram;
    await item.ready();
    assert.equal(reentered, true);
    item.stop();
  }

  {
    const item = fixture();
    item.gpu.setCoverage(125, 1);
    item.start();
    await item.ready();
    await item.frames();
    assert.equal(sampleCalls(item), 1);
    const layerEntry = [...item.layers.values()][0];
    let reenteredDuringSamplerDispose = false;
    const origDelFb = item.gl.deleteFramebuffer.bind(item.gl);
    item.gl.deleteFramebuffer = fb => {
      if (!reenteredDuringSamplerDispose) {
        reenteredDuringSamplerDispose = true;
        layerEntry.layer.onRemove?.(item.map, item.gl);
      }
      origDelFb(fb);
    };
    item.bridge.invalidateStyle();
    item.gl.deleteFramebuffer = origDelFb;
    await item.ready();
    assert.equal(reenteredDuringSamplerDispose, true);
    item.stop();
  }
});

test('a wrapped map without the context events recovers through the canvas', async () => {
  for (const missing of [['webglcontextlost', 'webglcontextrestored'], ['webglcontextlost'], ['webglcontextrestored']]) {
    const item = fixture();
    for (const method of ['on', 'off']) {
      const call = item.map[method];
      item.map[method] = (name, callback) => { if (missing.includes(name)) throw new Error('Unknown event'); return call(name, callback); };
    }
    item.start(); await item.ready(); await item.frames();
    assert.equal(latest(item).state, 'installed');
    assert.equal(item.nativeEvents.count('webglcontextlost'), 0, 'loss is never heard without its restoration');
    item.loss(); assert.equal(latest(item).code, 'context-lost');
    item.restore(); await item.ready(); await item.frames();
    assert.equal(latest(item).state, 'installed');
    item.stop(); assert.equal(item.nativeEvents.count(), 0); assert.equal(item.canvasEvents.count(), 0);
  }
});
