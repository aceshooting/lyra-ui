import assert from 'node:assert/strict';
import test from 'node:test';
import { triangleMesh } from './graph-node-mesh-fixtures.mjs';

// The admission modules cache intrinsic getters when they are evaluated, so the counting wrappers
// are installed before importing them. Only calls whose receiver is a watched caller column count.
const typedPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const lengthDescriptor = Object.getOwnPropertyDescriptor(typedPrototype, 'length');
const valuesDescriptor = Object.getOwnPropertyDescriptor(typedPrototype, 'values');
const NativeUint8Array = globalThis.Uint8Array;
const watched = new Set();
const watchedBuffers = new Set();
const counts = { length: 0, values: 0, emptyViews: 0 };
Object.defineProperty(typedPrototype, 'length', { ...lengthDescriptor, get() {
  if (watched.has(this)) counts.length++;
  return lengthDescriptor.get.call(this);
} });
Object.defineProperty(typedPrototype, 'values', { ...valuesDescriptor, value: function values() {
  if (watched.has(this)) counts.values++;
  return valuesDescriptor.value.call(this);
} });
const modules = {
  dag: await import('../dist/graph-layout/index.js'),
  columns: await import('../dist/graph/data-columns-work.js'),
  decorations: await import('../dist/graph/data-appearance-work.js'),
  appearance: await import('../dist/graph/spatial-appearance.js'),
  meshes: await import('../dist/graph/node-mesh.js'),
};
test.after(() => {
  Object.defineProperty(typedPrototype, 'length', lengthDescriptor);
  Object.defineProperty(typedPrototype, 'values', valuesDescriptor);
});
function measure(columns, run) {
  watched.clear(); watchedBuffers.clear();
  for (const column of columns) { watched.add(column); watchedBuffers.add(column.buffer); }
  counts.length = 0; counts.values = 0; counts.emptyViews = 0;
  globalThis.Uint8Array = new Proxy(NativeUint8Array, { construct(target, args) {
    if (watchedBuffers.has(args[0])) counts.emptyViews++;
    return Reflect.construct(target, args);
  } });
  try { return run(); } finally { globalThis.Uint8Array = NativeUint8Array; watched.clear(); watchedBuffers.clear(); }
}
function drain(work, budget = 1) {
  try {
    for (let calls = 0; calls < 1_000_000; calls++) { const step = work.step(budget); if (step.done) return step.value; }
    assert.fail('work did not finish');
  } finally { work.dispose(); }
}

test('DAG snapshot reads each borrowed edge column without per-edge reflective checks', () => {
  const edges = 2000, source = new Uint32Array(edges), target = new Uint32Array(edges);
  for (let edge = 0; edge < edges; edge++) { source[edge] = edge; target[edge] = edge + 1; }
  const result = measure([source, target], () => modules.dag.layoutGraphDag({ nodeCount: edges + 1, source, target }));
  assert.equal(result.positions.length, (edges + 1) * 3);
  assert.ok(counts.length <= 4, `borrowed column length was reflected ${counts.length} times`);
});

test('DAG snapshot still fails closed when a borrowed column detaches between slices', async () => {
  const edges = 150_000, source = new Uint32Array(edges), target = new Uint32Array(edges);
  for (let edge = 0; edge < edges; edge++) { source[edge] = edge; target[edge] = edge + 1; }
  let detached = false;
  await assert.rejects(modules.dag.layoutGraphDagAsync({ nodeCount: edges + 1, source, target }, undefined, {
    onProgress() { if (!detached) { detached = true; structuredClone(source.buffer, { transfer: [source.buffer] }); } },
  }), error => error.code === 'invalid-input');
  assert.equal(detached, true);
});

test('graph column, mask, appearance and mesh attachment checks allocate no iterators or probe views', () => {
  const nodes = 64, edges = 64;
  const source = new Uint32Array(edges), target = new Uint32Array(edges).fill(1);
  const positions = new Float32Array(nodes * 3);
  measure([source, target, positions], () => drain(modules.columns.createGraphDataColumnWork({ nodeCount: nodes, source, target, positions })));
  assert.deepEqual({ values: counts.values, emptyViews: counts.emptyViews }, { values: 0, emptyViews: 0 });

  const directed = new NativeUint8Array(edges).fill(1);
  measure([directed], () => drain(modules.decorations.createGraphDecorationWork({ directed }, nodes, edges)));
  assert.deepEqual({ values: counts.values, emptyViews: counts.emptyViews }, { values: 0, emptyViews: 0 });

  const widths = new Float32Array(edges).fill(1), dangling = new NativeUint8Array(edges);
  measure([widths, dangling], () => drain(modules.appearance.createGraphSpatialAppearanceWork({ edgeWidths: widths, dangling }, nodes, edges)));
  assert.deepEqual({ values: counts.values, emptyViews: counts.emptyViews }, { values: 0, emptyViews: 0 });

  const mesh = triangleMesh(1, [1, .25, 0, .5]);
  measure([mesh.positions, mesh.normals], () => drain(modules.meshes.createGraphNodeMeshWork([mesh, null], 2)));
  assert.deepEqual({ values: counts.values, emptyViews: counts.emptyViews }, { values: 0, emptyViews: 0 });
});
