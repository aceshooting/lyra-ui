import assert from 'node:assert/strict';
import test from 'node:test';
import * as three from 'three';
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js';
import { createGraphEngine } from '../dist/graph/engine.js';
import * as orbit from '../dist/core/orbit.js';
import * as style from '../dist/core/style.js';
import { attributesOf, graphData, state, uploadRecorder, viewportHarness, visualSnapshot } from './performance-fixture.mjs';

async function fixture(spatial, translucent, next = state(), yaw = 0, extra = {}) {
  const h = viewportHarness(three, orbit, style);
  const engine = createGraphEngine({ viewport: () => h.viewport,
    task: () => ({ mode: 'main-thread', stop() {}, update() {} }) });
  engine.setData({ ...graphData(128, spatial, translucent), ...extra }, 0); engine.setState(next);
  engine.setCamera({ ...orbit.DEFAULT_ORBIT_CAMERA, yaw });
  try { await engine.mount({}, h.host); } catch (error) { engine.dispose(); throw error; }
  return { ...h, engine };
}

test('moving a pinned leaf updates just its node and incident edge in both classic passes', async t => {
  const chain = graphData(8);
  // Remove the closing edge. Explicit positions keep every node pinned.
  chain.source = chain.source.slice(0, -1);
  chain.target = chain.target.slice(0, -1);
  const f = await fixture(false, false, state(), 0, chain);
  f.viewport.tick(0);
  const gpu = uploadRecorder(attributesOf(f.viewport), WebGLAttributes);
  try {
    const writes = [];
    for (const root of [f.viewport.world, f.viewport.pickWorld]) {
      const [nodes, edges] = root.children;
      assert.deepEqual([nodes.count, edges.count], [8, 7]);
      writes.push(t.mock.method(nodes, 'setMatrixAt'), t.mock.method(edges, 'setMatrixAt'));
    }
    for (const y of [5, 10, 15]) {
      const positions = new Float32Array([70, y, 0]);
      f.engine.setPins({ indices: new Uint32Array([7]), positions, pinned: new Uint8Array([1]) });
      f.viewport.tick(y);
      assert.deepEqual(f.engine.positionOf(7), { x: 70, y, z: 0 });
      chain.positions.set(positions, 7 * 3);
      const control = await fixture(false, false, state(), 0, chain);
      try {
        control.viewport.tick(y);
        gpu.flush();
        assert.deepEqual(gpu.mirrors(), visualSnapshot(control.viewport).attributes, 'both passes match a full rebuild');
      } finally { control.engine.dispose(); }
    }
    assert.deepEqual(writes.map(write => write.mock.callCount()), [3, 3, 3, 3], 'one matrix per mesh per move');
  } finally { gpu.dispose(); f.engine.dispose(); }
});

test('classic pin uploads merge across moves and preserve a pending full camera refresh', async () => {
  const data = {
    ...graphData(6),
    source: new Uint32Array([0, 1, 2, 1, 3]),
    target: new Uint32Array([1, 1, 3, 0, 4]),
  };
  const f = await fixture(false, false, state(), 0, data);
  const gpu = uploadRecorder(attributesOf(f.viewport), WebGLAttributes);
  const move = (index, y) => {
    const positions = new Float32Array([index * 10, y, 0]);
    f.engine.setPins({ indices: new Uint32Array([index]), positions, pinned: new Uint8Array([1]) });
    data.positions.set(positions, index * 3);
  };
  const compare = async yaw => {
    const reference = await fixture(false, false, state(), yaw, data);
    try { assert.deepEqual(gpu.mirrors(), visualSnapshot(reference.viewport).attributes); }
    finally { reference.engine.dispose(); }
  };
  try {
    move(1, 10); // Incoming, loop and outgoing edge.
    move(5, 20); // Isolated node.
    const bytes = gpu.flush().reduce((sum, call) => sum + call.bytes, 0);
    await compare(0);
    assert.equal(bytes, 2 * (2 + 3) * 16 * Float32Array.BYTES_PER_ELEMENT);
    move(4, 30);
    f.engine.setCamera({ ...orbit.DEFAULT_ORBIT_CAMERA, yaw: 0.6 });
    move(2, 40);
    move(0, 50);
    f.viewport.tick(1);
    gpu.flush();
    await compare(0.6);
  } finally { gpu.dispose(); f.engine.dispose(); }
});

test('classic directed edge hover repaints only its base and arrow colors', async () => {
  const extra = { directed: new Uint8Array(128).fill(1) };
  const f = await fixture(false, false, state({ hover: 128 }), 0, extra);
  f.viewport.tick(0);
  const attributes = attributesOf(f.viewport), gpu = uploadRecorder(attributes, WebGLAttributes);
  let control;
  try {
    const before = new Map([...attributes].map(([key, attr]) => [key, attr.version]));
    f.engine.setState(state({ hover: 129 })); f.viewport.tick(1);
    control = await fixture(false, false, state({ hover: 129 }), 0, extra); control.viewport.tick(1);
    assert.deepEqual(visualSnapshot(f.viewport), visualSnapshot(control.viewport));
    for (const [key, attr] of attributes) if (key.endsWith('/instanceMatrix')) assert.equal(attr.version, before.get(key));
    const calls = gpu.flush();
    assert.ok(calls.length > 0); assert.ok(calls.reduce((sum, call) => sum + call.bytes, 0) <= 48);
    assert.deepEqual(gpu.mirrors(), visualSnapshot(f.viewport).attributes);
  } finally { control?.engine.dispose(); gpu.dispose(); f.engine.dispose(); }
});

for (const [spatial, translucent] of [[false, false], [true, false], [true, true]]) {
  test(`sparse graph hover reaches the final draw buffers (${spatial ? translucent ? 'spatial translucent' : 'spatial opaque' : 'classic'})`, async () => {
    const f = await fixture(spatial, translucent, state({ hover: 0 }));
    const attrs = attributesOf(f.viewport), gpu = uploadRecorder(attrs, WebGLAttributes);
    let reference;
    try {
      // Establish a nontrivial existing painter permutation before changing state.
      f.engine.setCamera({ ...orbit.DEFAULT_ORBIT_CAMERA, yaw: 0.7 }); f.viewport.tick(0); gpu.flush();
      const versions = new Map([...attrs].map(([key, attr]) => [key, attr.version]));
      f.engine.setState(state({ hover: 1 }));
      reference = await fixture(spatial, translucent, state({ hover: 1 }), 0.7);
      assert.deepEqual(visualSnapshot(f.viewport), visualSnapshot(reference.viewport), 'sparse paint equals a fresh full paint at the same camera');
      for (const [key, attr] of attrs) if (/\/(nodePosition|nodeSize|nodeShape|edgeStart|edgeEnd|edgePath|pickColor|instanceMatrix|payload0)$/u.test(key)) {
        assert.equal(attr.version, versions.get(key), `hover must not dirty ${key}`);
      }
      const uploads = gpu.flush();
      assert.ok(uploads.length > 0, 'the visual change must reach upload dispatch');
      // Two node rows, at most five vec4 source fields and five vec4 composite fields each.
      // This conservative structural ceiling is independent of graph size, not a size budget.
      assert.ok(uploads.reduce((n, call) => n + call.bytes, 0) <= 320, 'two changed nodes cannot upload whole graph buffers');
      assert.deepEqual(gpu.mirrors(), visualSnapshot(f.viewport).attributes);
      const stable = [...attrs.values()].map(a => a.version);
      f.engine.setState(state({ hover: 1 }));
      assert.deepEqual([...attrs.values()].map(a => a.version), stable);
      assert.deepEqual(gpu.flush(), []);
    } finally { reference?.engine.dispose(); gpu.dispose(); f.engine.dispose(); }
  });
}
