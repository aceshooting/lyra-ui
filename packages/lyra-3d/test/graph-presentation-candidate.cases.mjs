import assert from 'node:assert/strict';
import test from 'node:test';
import * as fc from 'fast-check';
import {
  createGraphPresentationSnapshotWork,
  createGraphPresentationWork,
  readGraphPresentationCandidate,
} from '../dist/graph/presentation-work.js';
import { resolveLyra3dStyle } from '../dist/core/style.js';
import { createHash } from 'node:crypto';
import { BufferAttribute, Group } from 'three';
import { createGraphDataPreparationWork } from '../dist/graph/data-preparation.js';
import { DEFAULT_ORBIT_CAMERA } from '../dist/core/orbit.js';
import {
  commitGraphPresentationSwap,
  prepareGraphPresentationSwap,
  createGraphPresentationSlots,
} from '../dist/graph/presentation-roots.js';
import {
  PRESENTATION_NATIVE,
  PRESENTATION_ORACLES,
  preparePresentationFixture,
  finishPresentation,
  presentationCanvas,
  invalidState,
  retirePresentation,
  emptyPresentationStorage,
  drainPresentationChild,
  emptyState,
  tinyPresentationFixture,
  presentationTriangle,
  number,
  uniqueNumbers,
} from './graph-presentation-work-fixtures.mjs';

function presentationDigest(array) { return createHash('sha256').update(Buffer.from(array.buffer, array.byteOffset, array.byteLength)).digest('hex'); }
const presentationSphere = value => value == null ? null : { center: value.center.toArray(), radius: value.radius };
function presentationAttribute(value) {
  if (!value) return null;
  return { arrayType: value.array.constructor.name, byteOffset: value.array.byteOffset, byteLength: value.array.byteLength,
    itemSize: value.itemSize, count: value.count, normalized: value.normalized, usage: value.usage, version: value.version,
    updateRanges: value.updateRanges.map(range => ({ ...range })), defaultUploadCallback: value.onUploadCallback === BufferAttribute.prototype.onUploadCallback,
    sha256: presentationDigest(value.array) };
}
function presentationMesh(mesh) {
  const material = mesh.material, geometry = mesh.geometry;
  const uniform = value => value?.isTexture ? { texture: true } : value && typeof value.toArray === 'function' ? value.toArray()
    : value === undefined ? { value: 'undefined' } : value;
  return JSON.parse(JSON.stringify({ type: mesh.type, renderOrder: mesh.renderOrder, visible: mesh.visible, frustumCulled: mesh.frustumCulled,
    count: mesh.isInstancedMesh ? mesh.count : null, boundingSphere: presentationSphere(mesh.boundingSphere),
    geometry: { type: geometry.type, instanceCount: geometry.instanceCount, boundingSphere: presentationSphere(geometry.boundingSphere),
      index: presentationAttribute(geometry.index), attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([key, value]) => [key, presentationAttribute(value)])) },
    instanceMatrix: presentationAttribute(mesh.instanceMatrix), instanceColor: presentationAttribute(mesh.instanceColor),
    material: { type: material.type, transparent: material.transparent, depthWrite: material.depthWrite, depthTest: material.depthTest,
      toneMapped: material.toneMapped, fog: material.fog, blending: material.blending, side: material.side, forceSinglePass: material.forceSinglePass,
      visible: material.visible, version: material.version, vertexColors: material.vertexColors, color: material.color?.toArray() ?? null,
      uniformsNeedUpdate: material.uniformsNeedUpdate, uniforms: Object.fromEntries(Object.entries(material.uniforms ?? {}).map(([key, value]) => [key, uniform(value.value)])) } }));
}
function presentationOwnerMeshes(owner) {
  const r = owner.resources;
  if (r.nodes) return { nodes: r.nodes, nodePick: r.nodePick, edges: r.edges, edgePick: r.edgePick };
  if (r.arrows) return { arrows: r.arrows, arrowPick: r.arrowPick, particles: r.particles, ...(r.labelMesh ? { labels: r.labelMesh } : {}) };
  return { mesh: r.mesh, ...(r.pick ? { pick: r.pick } : {}), ...(r.customPick ? { customPick: r.customPick } : {}) };
}
function assertPresentationOwner(owner, oracle) {
  assert.deepEqual(owner.ownedBuffers.map(buffer => buffer.byteLength), oracle.ownedBytes);
  assert.deepEqual(owner.borrowedBuffers.map(buffer => buffer.byteLength), oracle.borrowedBytes);
  const meshes = presentationOwnerMeshes(owner); assert.deepEqual(Object.keys(meshes), Object.keys(oracle.meshes));
  for (const [key, mesh] of Object.entries(meshes)) assert.deepEqual(presentationMesh(mesh), PRESENTATION_NATIVE[oracle.meshes[key]]);
  if (oracle.storage) assert.deepEqual(owner.storage, oracle.storage);
  if (oracle.kind === 'composite') {
    const allocation = owner.batch.allocations(); assert.deepEqual(allocation.customStorage, oracle.customStorage ?? undefined);
    assert.equal(allocation.sortKeyBytes, oracle.sortKeyBytes);
  }
}
function presentationOwners(record) {
  return [...(record.shared ? [record.shared.nodes, record.shared.edges] : []),
    ...[record.primary, record.fitted].filter(Boolean).flatMap(view => [view.ordinary ?? view.composite, view.decorations])];
}
function nativePresentationMeshes(record) {
  return [...(record.shared ? [record.shared.nodes.resources.pick, record.shared.edges.resources.pick] : []),
    ...[record.primary, record.fitted].filter(Boolean).flatMap(view => ['world', 'pick', 'overlay'].flatMap(key => view.roots[key].children))];
}
function presentationInventory(record, input) {
  const cpuBackings = new Set(), gpuAttributes = new Set(), textures = new Set(), canvases = new Set();
  const data = record.prepared.data, start = record.prepared.start.data;
  const add = value => { if (value) cpuBackings.add(ArrayBuffer.isView(value) ? value.buffer : value); };
  for (const key of ['source', 'target', 'positions', 'pinned', 'sizes', 'categories', 'directed']) add(data[key]);
  for (const key of ['source', 'target', 'positions', 'pinned']) add(start[key]);
  if (data.spatialAppearance) {
    for (const key of ['nodeShapes', 'nodeColors', 'expandable', 'edgeColors', 'edgeWidths', 'edgeCurvatures', 'dangling']) add(data.spatialAppearance[key]);
    for (const body of data.spatialAppearance.nodeMeshes ?? []) if (body) { add(body.positions); add(body.normals); }
  }
  for (const buffer of input?.retainedHostBuffers ?? []) add(buffer);
  for (const owner of presentationOwners(record)) for (const buffer of [...owner.ownedBuffers, ...owner.borrowedBuffers]) add(buffer);
  for (const mesh of nativePresentationMeshes(record)) {
    const attributes = [...Object.values(mesh.geometry.attributes), mesh.geometry.index,
      ...(mesh.isInstancedMesh ? [mesh.instanceMatrix, mesh.instanceColor] : [])].filter(Boolean);
    for (const attribute of attributes) { gpuAttributes.add(attribute); add(attribute.array); }
  }
  if (record.shared) textures.add(record.shared.edges.resources.texture);
  for (const view of [record.primary, record.fitted].filter(Boolean)) {
    if (view.decorations.resources.labelTexture) textures.add(view.decorations.resources.labelTexture);
    if (view.decorations.resources.canvas) canvases.add(view.decorations.resources.canvas);
  }
  for (const texture of textures) if (ArrayBuffer.isView(texture.image.data)) add(texture.image.data);
  return { cpuBackings, gpuAttributes, textures, canvases,
    cpuBytes: [...cpuBackings].reduce((sum, buffer) => sum + buffer.byteLength, 0),
    gpuAttributeBytes: [...gpuAttributes].reduce((sum, attribute) => sum + attribute.array.byteLength, 0),
    gpuTextureBytes: [...textures].reduce((sum, texture) => sum + (ArrayBuffer.isView(texture.image.data) ? texture.image.data.byteLength : 4 * texture.image.width * texture.image.height), 0),
    canvasBackingEstimateBytes: [...canvases].reduce((sum, canvas) => sum + 4 * canvas.width * canvas.height, 0) };
}
function assertPresentationStorage(record, input, oracle) {
  const expected = presentationInventory(record, input), storage = record.storage;
  for (const key of Object.keys(expected)) assert.deepEqual(storage[key], expected[key], key);
  if (oracle) {
    for (const key of ['cpuBytes', 'gpuAttributeBytes', 'gpuTextureBytes', 'canvasBackingEstimateBytes']) assert.equal(storage[key], oracle[key]);
    for (const [field, count] of [['cpuBackings', 'cpuBackingCount'], ['gpuAttributes', 'gpuAttributeCount'], ['textures', 'gpuTextureCount'], ['canvases', 'canvasCount']]) assert.equal(storage[field].size, oracle[count]);
  }
}
function assertPresentationCounters(result, oracle, dual) {
  const index = Number(dual), m = dual ? 2 : 1, s = Number(Boolean(result.record.shared));
  const children = [oracle.factsCounters, ...Object.values(oracle.shared).map(owner => owner.counters),
    ...oracle.views.slice(0, m).flatMap(view => [view.body.counters, view.decorations.counters])];
  const sum = key => children.reduce((total, item) => total + (item[key] ?? 0), 0);
  assert.equal(result.totals.childOperations, sum('operations')); assert.equal(result.totals.allocatedBytes, sum('allocatedBytes'));
  assert.equal(result.totals.coordinatorOperations, 11 + 7 * m + 28 * s);
  assert.equal(result.totals.inventoryEntries, oracle.inventoryEntries[index]); assert.equal(result.totals.rootLinks, oracle.rootLinks[index]);
  assert.equal(result.totals.operations, oracle.operations[index]);
  const storage = result.record.storage;
  for (const [counter, field] of [['registeredCpuBytes', 'cpuBytes'], ['registeredGpuAttributeBytes', 'gpuAttributeBytes'], ['registeredGpuTextureBytes', 'gpuTextureBytes'], ['registeredCanvasEstimateBytes', 'canvasBackingEstimateBytes']]) assert.equal(result.totals[counter], storage[field]);
  for (const [counter, field] of [['registeredCpuBackings', 'cpuBackings'], ['registeredGpuAttributes', 'gpuAttributes'], ['registeredTextures', 'textures'], ['registeredCanvases', 'canvases']]) assert.equal(result.totals[counter], storage[field].size);
}

for (const [name, oracle] of Object.entries(PRESENTATION_ORACLES)) for (const dual of [true, false]) {
  test(`detached ${name} ${dual ? 'dual views' : 'replacement'} preserves captured native output and exact accounting`, () => {
    for (const budget of [1, 7, 4096]) {
      const fixture = preparePresentationFixture(name, dual), work = createGraphPresentationWork(fixture.input, fixture.createCanvas);
      let result;
      try {
        result = finishPresentation(work, budget); const record = result.record;
        assert.equal(record.prepared, fixture.input.prepared); assert.equal(record.presentation, fixture.input.presentation); assert.equal(record.dependencies, fixture.input.dependencies);
        assert.deepEqual(JSON.parse(JSON.stringify(record.facts)), oracle.facts); assert.equal(record.selectedView, record.primary); assert.equal(Boolean(record.fitted), dual);
        assert.equal(record.slots.current, record.primary.roots); for (const root of Object.values(record.roots)) assert.equal(root.parent, null);
        const names = new Map();
        if (record.shared) for (const key of ['nodes', 'edges']) {
          assertPresentationOwner(record.shared[key], oracle.shared[key]);
          for (const [meshName, mesh] of Object.entries(presentationOwnerMeshes(record.shared[key]))) names.set(mesh, `shared.${key}.${meshName}`);
        }
        for (const [index, view] of [record.primary, record.fitted].filter(Boolean).entries()) {
          const expected = oracle.views[index]; assert.equal(view.name, expected.label);
          assert.deepEqual(view.orbit, expected.view.orbit); assert.equal(view.fittedDistance, expected.view.fittedDistance); assert.equal(view.revision, expected.view.revision);
          assertPresentationOwner(view.ordinary ?? view.composite, expected.body); assertPresentationOwner(view.decorations, expected.decorations);
          for (const [kind, owner] of [['body', view.ordinary ?? view.composite], ['decorations', view.decorations]]) {
            for (const [meshName, mesh] of Object.entries(presentationOwnerMeshes(owner))) names.set(mesh, `${view.name}.${kind}.${meshName}`);
          }
          for (const key of ['world', 'pick', 'overlay']) assert.deepEqual(view.roots[key].children.map(mesh => ({ name: names.get(mesh), renderOrder: mesh.renderOrder })), expected.roots[key]);
          const canvas = fixture.canvases[index]; assert.deepEqual(canvas ? canvas.snapshot() : presentationCanvas(fixture.options).snapshot(), expected.canvas);
        }
        assertPresentationStorage(record, fixture.input, dual ? oracle.inventory : undefined); assertPresentationCounters(result, oracle, dual);
        const actualTextures = [...record.storage.textures];
        for (const expected of oracle.textures.filter(texture => texture.dataBuffer !== null && texture.payload)) {
          const texture = actualTextures.find(value => ArrayBuffer.isView(value.image.data)); assert.ok(texture);
          const payload = expected.payload; assert.equal(presentationDigest(texture.image.data), payload.sha256 ?? createHash('sha256').update(Buffer.from(payload.hex, 'hex')).digest('hex'));
        }
        work.dispose(); assert.equal(readGraphPresentationCandidate(result.candidate), record); assert.throws(() => work.step(0), invalidState);
      } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
    }
  });
}

test('candidate CPU inventory retains distinct data/start backings and deduplicates topology aliases', () => {
  const fixture = preparePresentationFixture(), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work, 1); const { data, start } = result.record.prepared;
    assert.equal(start.data.source, data.source); assert.equal(start.data.target, data.target);
    assert.notEqual(start.data.positions.buffer, data.positions.buffer); assert.notEqual(start.data.pinned.buffer, data.pinned.buffer);
    assert.deepEqual([...data.pinned], [1, 0, 1]); assert.deepEqual([...start.data.pinned], [1, 0, 1]);
    for (const array of [data.positions, data.pinned, start.data.positions, start.data.pinned]) assert.equal(result.record.storage.cpuBackings.has(array.buffer), true);
    assert.equal(Object.is(data.positions[0], -0), true); assert.equal(Object.is(start.data.positions[0], -0), true);
    assertPresentationStorage(result.record, fixture.input);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('custom pick attributes reserve separate uploads while sharing their staging CPU tails', () => {
  const fixture = preparePresentationFixture('customCss'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work, 7); const record = result.record;
    for (const view of [record.primary, record.fitted]) {
      const { mesh, customPick } = view.composite.resources;
      for (let index = 0; index < 5; index++) {
        const visual = mesh.geometry.getAttribute(`payload${index}`), pick = customPick.geometry.getAttribute(`payload${index}`);
        assert.notEqual(visual, pick); assert.notEqual(visual.array.buffer, pick.array.buffer);
        assert.ok(view.composite.ownedBuffers.includes(pick.array.buffer)); assert.ok(record.storage.gpuAttributes.has(pick));
      }
      assert.equal(customPick.geometry.index, mesh.geometry.index);
      for (const key of ['position', 'normal', 'uv']) assert.equal(customPick.geometry.getAttribute(key), mesh.geometry.getAttribute(key));
    }
    assertPresentationStorage(record, fixture.input, PRESENTATION_ORACLES.customCss.inventory);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('context-null label canvases are counted without inventing textures or overlay attributes', () => {
  const fixture = preparePresentationFixture('ordinaryNullContext'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work, 1); const record = result.record;
    assert.equal(record.storage.canvases.size, 2); assert.equal(record.storage.canvasBackingEstimateBytes, 3496);
    assert.equal(record.storage.textures.size, 0); assert.equal(record.storage.gpuTextureBytes, 0);
    for (const view of [record.primary, record.fitted]) { assert.equal(view.roots.overlay.children.length, 0); assert.equal(view.decorations.resources.labelTexture, undefined); }
    assertPresentationStorage(record, fixture.input);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('unattached zero-count decorations retain CPU ownership without GPU geometry reservations', () => {
  const fixture = preparePresentationFixture('ordinaryEmpty'), work = createGraphPresentationWork(fixture.input); let result;
  try {
    result = finishPresentation(work, 7); const record = result.record;
    for (const view of [record.primary, record.fitted]) {
      assert.equal(view.roots.world.children.length, 2); assert.equal(view.roots.pick.children.length, 2);
      for (const mesh of Object.values(presentationOwnerMeshes(view.decorations))) {
        assert.equal(mesh.count, 0); assert.equal(mesh.parent, null);
        for (const attribute of Object.values(mesh.geometry.attributes)) { assert.ok(record.storage.cpuBackings.has(attribute.array.buffer)); assert.equal(record.storage.gpuAttributes.has(attribute), false); }
      }
    }
    assert.equal(record.storage.gpuAttributeBytes, 7840); assertPresentationStorage(record, fixture.input);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('peak CPU uses a current-plus-candidate identity union and drops prior identities after preparation', () => {
  const fixture = preparePresentationFixture('ordinaryNoDecor'), previous = emptyPresentationStorage(), exclusive = new ArrayBuffer(31);
  previous.cpuBackings.add(fixture.input.prepared.data.positions.buffer); previous.cpuBackings.add(exclusive);
  previous.cpuBytes = fixture.input.prepared.data.positions.byteLength + 31; previous.gpuAttributeBytes = 37; previous.gpuTextureBytes = 41;
  previous.canvasBackingEstimateBytes = 43; fixture.input.previousStorage = previous;
  const work = createGraphPresentationWork(fixture.input); let result;
  try {
    result = finishPresentation(work, 1); const storage = result.record.storage;
    assert.equal(storage.peak.cpuBytes, storage.cpuBytes + 31); assert.equal(storage.peak.gpuAttributeBytes, storage.gpuAttributeBytes + 37);
    assert.equal(storage.peak.gpuTextureBytes, 41); assert.equal(storage.peak.canvasBackingEstimateBytes, 43);
    assert.equal(storage.cpuBackings.has(exclusive), false); assert.notEqual(storage.cpuBackings, previous.cpuBackings);
    previous.cpuBackings.clear(); assert.equal(storage.peak.cpuBytes, storage.cpuBytes + 31); assertPresentationStorage(result.record, fixture.input);
    assert.equal(result.totals.inventoryEntries, PRESENTATION_ORACLES.ordinaryNoDecor.inventoryEntries[1] + 2);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('host backing identities and semantic row counts remain distinct from custom policy reservations', () => {
  const fixture = preparePresentationFixture('customCss'), host = new ArrayBuffer(53);
  fixture.input.retainedHostBuffers = [host, fixture.input.prepared.data.positions.buffer, host];
  const work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work, 7); const storage = result.record.storage;
    assert.equal(storage.cpuBytes, PRESENTATION_ORACLES.customCss.inventory.cpuBytes + 53);
    assert.equal(storage.hostReservationBytes, 48 * 2 + 32 * 2 + 16 * 3);
    const data = fixture.input.prepared.data;
    assert.deepEqual(storage.semantic, { selectedRows: 2, dimmedRows: 2, labelRows: 6,
      labelTextUnits: [...data.labels, ...data.edgeLabels].reduce((sum, label) => sum + label.length, 0), dashRows: 3, dashValues: 6, customRows: 2 });
    assert.equal(result.totals.inventoryEntries, PRESENTATION_ORACLES.customCss.inventoryEntries[1] + 3); assertPresentationStorage(result.record, fixture.input);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('completed ownership survives input container revocation and work disposal', () => {
  const fixture = preparePresentationFixture('ordinaryNoDecor'), proxy = Proxy.revocable(fixture.input, {});
  const work = createGraphPresentationWork(proxy.proxy); let result;
  try {
    result = finishPresentation(work, 1); proxy.revoke(); work.dispose();
    assert.equal(result.record.prepared, fixture.input.prepared); assert.equal(result.record.presentation, fixture.input.presentation);
    assert.deepEqual(presentationMesh(result.record.primary.ordinary.resources.nodes), PRESENTATION_NATIVE[PRESENTATION_ORACLES.ordinaryNoDecor.views[0].body.meshes.nodes]);
    assertPresentationStorage(result.record, fixture.input);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('dual views have disjoint native owners and retain shared spatial children only once', () => {
  const fixture = preparePresentationFixture('customCss'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work); const record = result.record;
    assert.notEqual(record.primary.composite.resources, record.fitted.composite.resources);
    assert.notEqual(record.primary.decorations.resources, record.fitted.decorations.resources);
    for (const a of record.primary.composite.ownedBuffers) for (const b of record.fitted.composite.ownedBuffers) assert.notEqual(a, b);
    const shared = record.shared;
    assert.deepEqual(record.roots.pick.children.slice(0, 2), [shared.nodes.resources.pick, shared.edges.resources.pick]);
    for (const view of [record.primary, record.fitted]) {
      assert.equal(view.composite.resources.material.uniforms.dashAtlas, shared.edges.resources.material.uniforms.dashAtlas);
      assert.equal(view.composite.resources.material.uniforms.worldSizes, shared.nodes.resources.material.uniforms.worldSizes);
      assert.equal(view.composite.resources.customPick.parent, view.roots.pick);
    }
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('completed composites expose consumed shared changes and inert unchanged first updates', () => {
  const fixture = preparePresentationFixture('customCss'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work, 1); const record = result.record;
    for (const owner of [record.shared.nodes, record.shared.edges]) { assert.equal(owner.batch.revision, 1); assert.deepEqual(owner.batch.takeChanges(), { full: false, rows: [] }); }
    const before = [record.primary, record.fitted].map(view => presentationMesh(view.composite.resources.mesh));
    for (const view of [record.primary, record.fitted]) view.composite.batch.update({ width: fixture.input.width, height: fixture.input.height, orbit: view.orbit, invalidate() { assert.fail('unchanged initial view invalidated'); } });
    assert.deepEqual([record.primary, record.fitted].map(view => presentationMesh(view.composite.resources.mesh)), before);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('shared pick records preserve twenty vector components and four native material flag targets', () => {
  const fixture = preparePresentationFixture('spatialWorldCurved'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work); const { record } = result, nodes = record.shared.nodes.resources, edges = record.shared.edges.resources;
    const expectedTargets = [[nodes.material.uniforms.viewportSize.value, ['x', 'y']], [nodes.pickMaterial.uniforms.viewportSize.value, ['x', 'y']],
      [nodes.material.uniforms.lyraView.value, ['x', 'y', 'z', 'w']], [edges.material.uniforms.viewWindow.value, ['x', 'y', 'z', 'w']],
      [edges.pickMaterial.uniforms.viewWindow.value, ['x', 'y', 'z', 'w']], [edges.material.uniforms.lyraView.value, ['x', 'y', 'z', 'w']]];
    assert.equal(record.pickWrites.length, 24);
    const expected = expectedTargets.flatMap(([target, keys]) => keys.map(key => ({ target, key })));
    expected.push(...[nodes.material, nodes.pickMaterial, edges.material, edges.pickMaterial].map(target => ({ target, key: 'uniformsNeedUpdate' })));
    for (const item of expected) {
      const writes = record.pickWrites.filter(write => write.target === item.target && write.key === item.key); assert.equal(writes.length, 1);
      const write = writes[0], descriptor = Object.getOwnPropertyDescriptor(write.target, write.key); assert.equal(descriptor.writable, true);
      if (write.key === 'uniformsNeedUpdate') { assert.equal(write.primary, true); assert.equal(write.fitted, true); }
      else for (const mode of ['primary', 'fitted']) {
        const view = record[mode], window = item.target === edges.material.uniforms.viewWindow.value || item.target === edges.pickMaterial.uniforms.viewWindow.value;
        const lyra = item.target === nodes.material.uniforms.lyraView.value || item.target === edges.material.uniforms.lyraView.value;
        const values = window ? [0, 0, fixture.input.width, fixture.input.height] : lyra
          ? [Math.max(1, fixture.input.width), Math.max(1, fixture.input.height), Math.max(0.01, view.orbit.distance * 0.001), Math.max(Math.max(0.01, view.orbit.distance * 0.001) * 10, view.orbit.distance * 4 + 10000)]
          : [Math.max(1, fixture.input.width), Math.max(1, fixture.input.height)];
        assert.equal(write[mode], values[['x', 'y', 'z', 'w'].indexOf(write.key)]);
      }
    }
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('a repeated canvas identity is rejected before a second view can resize or paint it', () => {
  const fixture = preparePresentationFixture(), canvas = presentationCanvas(fixture.options); let calls = 0, before;
  const work = createGraphPresentationWork(fixture.input, () => { calls++; if (calls === 2) before = canvas.snapshot(); return canvas.create(); });
  try {
    assert.throws(() => finishPresentation(work, 1), { name: 'TypeError' }); assert.equal(calls, 2);
    const after = canvas.snapshot().trace.slice(before.trace.length);
    assert.equal(after.filter(row => row[0] === 'getContext' || row[0] === 'fillText' || row[0] === 'setTransform').length, 0);
    assert.equal(after.filter(row => row[0] === 'width').length, 1); assert.equal(after.filter(row => row[0] === 'height').length, 1);
  } finally { work.dispose(); }
});

test('a current-owner canvas is refused before context acquisition, mutation or disposal', () => {
  const fixture = preparePresentationFixture(), previous = emptyPresentationStorage(), canvas = presentationCanvas(fixture.options);
  previous.canvases.add(canvas.canvas); previous.canvasBackingEstimateBytes = 4 * fixture.options.canvasWidth * fixture.options.canvasHeight;
  fixture.input.previousStorage = previous; const before = canvas.snapshot();
  const work = createGraphPresentationWork(fixture.input, () => canvas.canvas);
  try { assert.throws(() => finishPresentation(work, 1), { name: 'TypeError' }); assert.deepEqual(canvas.snapshot(), before); }
  finally { work.dispose(); }
});

test('detached primary linking leaves outer roots fresh and the fitted swap single-use', () => {
  const fixture = preparePresentationFixture('ordinaryNoDecor'), work = createGraphPresentationWork(fixture.input); let result;
  try {
    result = finishPresentation(work); const record = result.record, parents = { world: new Group(), pick: new Group(), overlay: new Group() };
    const slots = createGraphPresentationSlots(parents), outer = prepareGraphPresentationSwap(slots, record.roots);
    assert.equal(commitGraphPresentationSwap(outer), null); assert.equal(commitGraphPresentationSwap(record.fittedSwap), record.primary.roots);
    record.selectedView = record.fitted; assert.throws(() => commitGraphPresentationSwap(record.fittedSwap), invalidState);
    for (const root of Object.values(record.roots)) root.removeFromParent();
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('prepared ordinary and static decoration caches avoid another initialization on unchanged attachment', () => {
  const fixture = preparePresentationFixture();
  fixture.input.presentation = drainPresentationChild(createGraphPresentationSnapshotWork({ presentation: {
    style: { ...fixture.options.rawStyle, reducedMotion: true }, state: fixture.options.state },
    inheritedStyle: resolveLyra3dStyle(), inheritedState: emptyState() }));
  const work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work); const record = result.record;
    for (const view of [record.primary, record.fitted]) {
      const before = Object.values(presentationOwnerMeshes(view.ordinary)).map(presentationMesh), decorationBefore = Object.values(presentationOwnerMeshes(view.decorations)).map(presentationMesh);
      const presentation = { width: fixture.input.width, height: fixture.input.height, orbit: view.orbit, style: record.presentation.style };
      view.ordinary.batch.updateTransforms(presentation, record.prepared.data.positions, view.revision);
      assert.deepEqual(Object.values(presentationOwnerMeshes(view.ordinary)).map(presentationMesh), before);
      const positions = record.prepared.data.positions;
      view.decorations.batch.update(presentation, { positionOf: row => ({ x: positions[row * 3], y: positions[row * 3 + 1], z: positions[row * 3 + 2] }),
        state: record.presentation.state, fittedDistance: view.fittedDistance, revision: view.revision, time: 0 });
      assert.deepEqual(Object.values(presentationOwnerMeshes(view.decorations)).map(presentationMesh), decorationBefore);
    }
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

function independentPresentationFit(positions, width, height) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < positions.length; index++) { const axis = index % 3; lo[axis] = Math.min(lo[axis], positions[index]); hi[axis] = Math.max(hi[axis], positions[index]); }
  if (!positions.length) return { yaw: 0, pitch: 0, distance: 500, target: { x: 0, y: 0, z: 0 } };
  const radius = Math.max(1, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);
  const w = Math.max(1, width), h = Math.max(1, height), padding = Math.min(24, Math.min(w, h) * 0.45);
  const angle = Math.atan(Math.tan(Math.PI / 8) * Math.min((w - 2 * padding) / h, (h - 2 * padding) / h));
  return { yaw: 0, pitch: 0, distance: radius / Math.sin(angle), target: { x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2 } };
}

test('generated ordinary fitted cameras follow independent bounds and default-padding math', () => {
  fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: -100, max: 100 }), fc.integer({ min: -100, max: 100 }), fc.integer({ min: -100, max: 100 })), { maxLength: 5 }),
    fc.integer({ min: 1, max: 1000 }), fc.integer({ min: 1, max: 1000 }), (points, width, height) => {
      const fixture = tinyPresentationFixture(); fixture.input.width = width; fixture.input.height = height;
      fixture.input.prepared = drainPresentationChild(createGraphDataPreparationWork({ nodeCount: points.length, positions: new Float32Array(points.flat()), source: new Uint32Array(), target: new Uint32Array() }));
      const work = createGraphPresentationWork(fixture.input); let result;
      try {
        result = finishPresentation(work, 7); const expected = independentPresentationFit(fixture.input.prepared.data.positions, width, height);
        assert.deepEqual(result.record.fitted.orbit, expected); assert.equal(result.record.fitted.fittedDistance, expected.distance);
        assert.deepEqual(result.record.primary.orbit, fixture.input.orbit);
      } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
    }), { seed: 20261030, numRuns: 200 });
});

test('generated custom reservations independently preserve shared allowances across one or two views', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 4 }), fc.boolean(), fc.boolean(), (rows, dual, opaque) => {
    const fixture = tinyPresentationFixture(true); fixture.input.firstOwner = dual;
    fixture.input.prepared = drainPresentationChild(createGraphDataPreparationWork({ nodeCount: rows, positions: new Float32Array(rows * 3),
      source: new Uint32Array(), target: new Uint32Array(), spatialAppearance: { sizeUnits: 'world', dimmedOpacity: 1,
        nodeMeshes: Array.from({ length: rows }, () => presentationTriangle([0.2, 0.4, 0.6, opaque ? 1 : 0.5])) } }));
    const work = createGraphPresentationWork(fixture.input); let result;
    try {
      result = finishPresentation(work, 7); const m = dual ? 2 : 1, cpu = (96 + 200 * m) * rows + 32 * rows + (16 + 5 * m) * rows + 8 * m * rows + 4 * m;
      assert.deepEqual(result.record.storage.customPreflight, { cpuBytes: cpu, gpuBytes: 160 * m * rows, accountedBytes: cpu + 160 * m * rows });
      const views = [result.record.primary, result.record.fitted].filter(Boolean), records = views.map(view => view.composite.batch.allocations().customStorage);
      const shared = 2 * (48 * rows + 16 * rows) + 16 * rows, actual = shared + records.reduce((sum, record) => sum + record.cpuBytes - shared, 0);
      assert.equal(result.record.storage.customActual.cpuBytes, actual); assert.ok(actual <= cpu); assertPresentationStorage(result.record, fixture.input);
    } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
  }), { seed: 20261031, numRuns: 200 });
});

test('generated ordinary inventory and counters are budget invariant with duplicate host aliases', () => {
  fc.assert(fc.property(fc.integer({ min: 0, max: 5 }), fc.boolean(), (rows, dual) => {
    let expected;
    for (const budget of [1, 7, 4096]) {
      const fixture = tinyPresentationFixture(); fixture.input.firstOwner = dual;
      fixture.input.prepared = drainPresentationChild(createGraphDataPreparationWork({ nodeCount: rows, positions: new Float32Array(rows * 3), source: new Uint32Array(), target: new Uint32Array() }));
      fixture.input.retainedHostBuffers = [fixture.input.prepared.data.positions.buffer, fixture.input.prepared.data.positions.buffer];
      const work = createGraphPresentationWork(fixture.input); let result;
      try {
        result = finishPresentation(work, budget); assertPresentationStorage(result.record, fixture.input);
        if (expected) assert.deepEqual(result.totals, expected); else expected = result.totals;
        assert.equal(result.totals.coordinatorOperations, 11 + 7 * (dual ? 2 : 1));
      } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
    }
  }), { seed: 20261101, numRuns: 200 });
});

test('generated prospective numeric membership and style remain the authoritative candidate snapshot', () => {
  fc.assert(fc.property(fc.array(number, { maxLength: 6 }), fc.array(number, { maxLength: 6 }), number, number, (selected, dimmed, hover, focus) => {
    const fixture = tinyPresentationFixture();
    fixture.input.presentation = drainPresentationChild(createGraphPresentationSnapshotWork({ presentation: { state: { selected, dimmed, hover, focus }, style: { pointSize: 19 } },
      inheritedStyle: resolveLyra3dStyle(), inheritedState: emptyState() }));
    const work = createGraphPresentationWork(fixture.input); let result;
    try {
      result = finishPresentation(work, 7); assert.equal(result.record.presentation, fixture.input.presentation);
      assert.deepEqual([...result.record.presentation.state.selected], uniqueNumbers(selected)); assert.deepEqual([...result.record.presentation.state.dimmed], uniqueNumbers(dimmed));
      assert.equal(Object.is(result.record.presentation.state.hover, hover), true); assert.equal(Object.is(result.record.presentation.state.focus, focus), true);
      assert.equal(result.record.presentation.style.pointSize, 19);
    } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
  }), { seed: 20261102, numRuns: 200 });
});

test('detached spatial root ordering matches staged route order with shared picks outside variant slots', () => {
  const fixture = preparePresentationFixture('spatialOpaqueCss'), work = createGraphPresentationWork(fixture.input, fixture.createCanvas); let result;
  try {
    result = finishPresentation(work); const record = result.record, names = new Map([[record.shared.nodes.resources.pick, 'nodePick'], [record.shared.edges.resources.pick, 'edgePick']]);
    const capturedNormal = [{ name: 'edgePick', renderOrder: 0 }, { name: 'nodePick', renderOrder: 1 }];
    const capturedStaged = [{ name: 'nodePick', renderOrder: 1 }, { name: 'edgePick', renderOrder: 0 }];
    const actual = record.roots.pick.children.filter(child => names.has(child)).map(child => ({ name: names.get(child), renderOrder: child.renderOrder }));
    assert.deepEqual(actual, capturedStaged); assert.notDeepEqual(actual, capturedNormal);
    assert.equal(record.slots.pick.parent, record.roots.pick); assert.equal(record.primary.roots.pick.parent, record.slots.pick);
    assert.equal(record.fitted.roots.pick.parent, null);
  } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
});

test('empty first owners still prepare two alternatives while replacements retain only primary', () => {
  for (const firstOwner of [true, false]) for (const name of ['ordinaryEmpty', 'spatialEmpty']) {
    const fixture = preparePresentationFixture(name, firstOwner), work = createGraphPresentationWork(fixture.input); let result;
    try {
      result = finishPresentation(work, 1); assert.equal(Boolean(result.record.fitted), firstOwner); assert.equal(Boolean(result.record.fittedSwap), firstOwner);
      if (firstOwner) assert.deepEqual(result.record.fitted.orbit, DEFAULT_ORBIT_CAMERA);
      assert.equal(result.record.selectedView, result.record.primary);
    } finally { if (result) retirePresentation(result.candidate); work.dispose(); }
  }
});
