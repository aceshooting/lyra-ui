import assert from 'node:assert/strict';
import test from 'node:test';
import { snapshotModelInput } from '../dist/model/model-admission-policy.js';
import { createModelAdmissionWork } from '../dist/model/model-admission-kernel.js';
import { createModelDecoderServices } from '../dist/model/model-decoder-services.js';
import { createModelDescriptorValidation } from '../dist/model/model-descriptor-validation.js';
import { createModelMaterialization } from '../dist/model/model-materialization.js';
import { decodePreparedModel } from '../dist/model/model-preparation-kernel.js';
import { prepareModelAsset } from '../dist/model/model-asset.js';
import { admitModel } from '../dist/model/admission.js';
import { parseModel } from '../dist/model/model-parsers.js';
import { createModelGeneratorWork } from '../dist/model/model-work-generator.js';
import { runModelWork } from '../dist/model/model-work-runner.js';
import { drainModelWork } from '../dist/model/model-work.js';
import { createPreparedGltf } from '../dist/model/parsers/prepared-gltf.js';
import { createPreparedObj } from '../dist/model/parsers/prepared-obj.js';
import { createPreparedPcd } from '../dist/model/parsers/prepared-pcd.js';
import { createPreparedPly } from '../dist/model/parsers/prepared-ply.js';
import { createPreparedStl } from '../dist/model/parsers/prepared-stl.js';
import { bytesOf, dataUri, png, triangleJson, utf8 } from './model-fixtures.mjs';
import { appendAttribute } from './fixtures/model-prepared-gltf.mjs';
import { pcdFixture, plyFixture } from './fixtures/model-prepared-binary.mjs';
import { binaryStl } from './fixtures/model-prepared-text.mjs';

const OBJ = utf8('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
const admit = (bytes, format) => drainModelWork(createModelAdmissionWork(snapshotModelInput(bytes, format)));
const refused = { name: 'ModelAdmissionError' };
async function prepared(bytes, format) { const admitted = admit(bytes, format); return { admitted, descriptor: await decodePreparedModel(admitted) }; }
const validate = (descriptor, admitted) => drainModelWork(createModelDescriptorValidation(descriptor, admitted));

for (const [format, bytes] of [['obj', OBJ], ['stl', binaryStl()], ['ply', plyFixture({ faces: [[0, 1, 2]] }).input.input.bytes], ['pcd', pcdFixture().input.input.bytes],
  ['xyz', utf8('0 0 0 1 2 3\n')], ['gltf', utf8(JSON.stringify(triangleJson()))]]) {
  test(`aborting from a ${format} allocation hook rejects once and publishes nothing`, async () => {
    const admitted = admit(bytes, format);
    for (let target = 1; target <= 3; target++) {
      const controller = new AbortController(); let calls = 0;
      const pending = decodePreparedModel(admitted, controller.signal, { reserve() { if (++calls === target) controller.abort(); } });
      if (calls < target) { const settled = await pending.then(() => 'done', error => error); if (calls < target) break; assert.equal(settled.name, 'AbortError'); }
      else await assert.rejects(pending, { name: 'AbortError' });
      assert.equal(calls, target, 'no further allocation follows the abort');
    }
  });
}

for (const [format, create, fixture] of [['ply', createPreparedPly, plyFixture({ faces: [[0, 1, 2]] })], ['pcd', createPreparedPcd, pcdFixture()]])
  test(`${format} decoding stops when its allocation hook disposes it`, () => {
    const admitted = admit(fixture.input.input.bytes, format);
    for (let target = 1; target <= 2; target++) {
      let work, calls = 0; const { services } = createModelDecoderServices(admitted, { reserve() { if (++calls === target) work.dispose(); } });
      work = create(admitted, services);
      if (target > 1 && format === 'pcd') { drainModelWork(work); continue; }
      assert.throws(() => drainModelWork(work), /no longer active/); assert.equal(calls, target);
    }
  });

test('disposal from inside a step ends the work and unwinds its generator', () => {
  for (const batch of [false, true]) {
    let unwound = 0, resumed = false;
    const work = createModelGeneratorWork(function* () {
      try {
        if (batch) yield { unit: 'records', run() { work.dispose(); return { used: 1, done: true }; } };
        else { yield 'records'; work.dispose(); }
        yield 'records'; resumed = true; return 'value';
      } finally { unwound++; }
    });
    const budget = { bytes: 8, scalars: 8, records: 8 };
    assert.throws(() => work.step(budget), /no longer active/);
    assert.equal(unwound, 1); assert.equal(resumed, false);
    work.dispose(); assert.equal(unwound, 1); assert.throws(() => work.step(budget), /no longer active/);
  }
});

test('a materialization cancelled from its own step releases every image and never resolves', async () => {
  const { admitted, descriptor } = await prepared(OBJ, 'obj');
  const colored = structuredClone(descriptor); const position = colored.geometries[0].attributes.position;
  colored.geometries[0].attributes.color = { ...position, array: new Float64Array(9), colorConversion: { space: 'srgb', scale: 1, output: 'f32' } };
  const controller = new AbortController(); let closed = 0;
  const work = createModelMaterialization(colored, admitted, new Map([[0, { close() { closed++; } }]]), { allocations: { reserve() { controller.abort(); } } });
  await assert.rejects(runModelWork(work, controller.signal), { name: 'AbortError' });
  assert.equal(closed, 1);
});

test('materialization charges the real size of storage that reports another one', async () => {
  const { admitted, descriptor } = await prepared(OBJ, 'obj');
  const { position } = descriptor.geometries[0].attributes, reserved = new Float32Array(admitted.counts.decodedBytes + 64);
  reserved.set(position.array);
  position.array = reserved.subarray(0, position.array.length);
  Object.defineProperty(reserved.buffer, 'byteLength', { value: 36 });
  const work = createModelMaterialization(descriptor, admitted, new Map());
  await assert.rejects(runModelWork(work), /admission failed: limit/u);
});

test('descriptor validation refuses hidden members, odd arrays, shadowed storage and projective matrices', async () => {
  const { admitted, descriptor } = await prepared(OBJ, 'obj');
  const position = value => value.geometries[0].attributes.position;
  let reads = 0; const getter = { enumerable: true, configurable: true, get() { reads++; return 0; } };
  const mutations = {
    'non-enumerable member': value => { Object.defineProperty(value.nodes[0], 'extra', { value: 1, enumerable: false }); },
    'symbol member': value => { value.materials[0][Symbol('extra')] = 1; },
    'accessor on position': value => { Object.defineProperty(position(value), 'itemSize', getter); },
    'list accessor': value => { Object.defineProperty(value.nodes[1].matrix, '0', getter); },
    'list member': value => { value.roots.extra = 1; },
    'list prototype': value => { Object.setPrototypeOf(value.nodes, { __proto__: Array.prototype }); },
    'shadowed buffer': value => { Object.defineProperty(position(value).array, 'buffer', { value: new ArrayBuffer(0) }); },
    'shadowed length': value => { Object.defineProperty(position(value).array, 'length', getter); },
    'foreign storage prototype': value => { Object.setPrototypeOf(position(value).array, { __proto__: Float32Array.prototype }); },
    'index storage prototype': value => { value.geometries[0].index = Object.setPrototypeOf(Uint16Array.of(0, 1, 2), { __proto__: Uint16Array.prototype }); },
    'shadowed storage size': value => { Object.defineProperty(position(value).array.buffer, 'byteLength', { value: 36 }); },
    'storage size accessor': value => { Object.defineProperty(position(value).array.buffer, 'byteLength', getter); },
    'storage subclass': value => { Object.setPrototypeOf(position(value).array.buffer, Object.create(ArrayBuffer.prototype, { byteLength: getter })); },
    'non-enumerable attribute': value => { const { attributes } = value.geometries[0]; Object.defineProperty(attributes, 'color', { value: attributes.position, enumerable: false }); },
    'projective row': value => { value.nodes[1].matrix[3] = 0.5; },
    'scaled homogeneous term': value => { value.nodes[1].matrix[15] = 2; },
  };
  validate(structuredClone(descriptor), admitted);
  const roomy = { ...admitted, counts: { ...admitted.counts, indices: 3 } };
  for (const [name, mutate] of Object.entries(mutations)) {
    const value = structuredClone(descriptor); mutate(value);
    assert.throws(() => validate(value, roomy), refused, name);
  }
  assert.equal(reads, 0, 'validation never runs an accessor');
});

/** One strided view; each accessor is [offset, components, componentType, normalized, semantic]. */
function strided({ stride, length, count = 3, accessors, fill }) {
  const document = triangleJson(); const bytes = new Uint8Array(length); const view = new DataView(bytes.buffer);
  for (const [offset, value] of fill) if (offset + 4 <= length) view.setFloat32(offset, value, true);
  document.buffers = [{ byteLength: length, uri: dataUri(bytes) }];
  document.bufferViews = [{ buffer: 0, byteLength: length, byteStride: stride }];
  document.accessors = accessors.map(([byteOffset, components, componentType, normalized]) => ({ bufferView: 0, byteOffset, componentType, count, type: ['SCALAR', 'VEC2', 'VEC3', 'VEC4'][components - 1],
    ...(normalized ? { normalized } : {}), ...(componentType === 5126 && components === 3 ? { min: [0, 0, 0], max: [1, 1, 0] } : {}) }));
  document.meshes[0].primitives[0].attributes = Object.fromEntries(accessors.map((entry, index) => [entry[4], index]));
  return document;
}
const triangleAt = (offset, stride) => [0, 0, 0, 1, 0, 0, 0, 1, 0].map((value, index) => [offset + Math.floor(index / 3) * stride + index % 3 * 4, value]);
const values = attribute => Array.from({ length: attribute.count * attribute.itemSize }, (_, index) => attribute.getComponent(Math.floor(index / attribute.itemSize), index % attribute.itemSize));
async function bothDecoders(document) {
  const bytes = utf8(JSON.stringify(document)); const { admitted, descriptor } = await prepared(bytes, 'gltf'); validate(descriptor, admitted);
  const models = [await parseModel(admitModel(bytes, 'gltf')), drainModelWork(createModelMaterialization(descriptor, admitted, new Map()))];
  return { descriptor, admitted, geometries: models.map(model => { let found; model.object.traverse(node => { found ??= node.geometry; }); model.dispose(); return found; }) };
}

test('strided glTF accessors load when the last row is unpadded or a row crosses a stride boundary', async () => {
  const unpadded = strided({ stride: 24, length: 2 * 24 + 12, accessors: [[0, 3, 5126, false, 'POSITION']], fill: triangleAt(0, 24) });
  const crossing = strided({ stride: 16, length: 8 + 2 * 16 + 12, accessors: [[8, 3, 5126, false, 'POSITION']], fill: triangleAt(8, 16) });
  for (const document of [unpadded, crossing]) for (const geometry of (await bothDecoders(document)).geometries)
    assert.deepEqual(values(geometry.attributes.position), [0, 0, 0, 1, 0, 0, 0, 1, 0]);
});

test('accessors with many row layouts cannot multiply one strided view', async () => {
  const stride = 252, count = 3, length = stride * (count + 40);
  const document = strided({ stride, length, count, accessors: [[0, 3, 5126, false, 'POSITION']], fill: triangleAt(0, stride) });
  for (let row = 1; row < 40; row++) document.accessors.push({ ...document.accessors[0], byteOffset: 0, componentType: 5121, normalized: true, type: 'VEC4', min: undefined, max: undefined, count });
  document.meshes[0].primitives = document.accessors.slice(1).map((_, index) => ({ attributes: { POSITION: 0, COLOR_0: index + 1 } }));
  const { descriptor } = await bothDecoders(document);
  const buffers = new Set(descriptor.geometries.flatMap(geometry => Object.values(geometry.attributes).map(attribute => attribute.array.buffer)));
  assert.ok([...buffers].reduce((sum, buffer) => sum + buffer.byteLength, 0) <= count * stride + 39 * count * 4);
});

test('glTF materials share one texture descriptor per used sampler, color space and channel', async () => {
  const document = triangleJson(); document.images = [{ uri: dataUri(png(), 'image/png') }]; document.textures = [{ source: 0 }];
  document.meshes[0].primitives[0].attributes.TEXCOORD_1 = appendAttribute(document, new Float32Array(6), 2);
  const info = { index: 0, texCoord: 1 };
  document.materials = Array.from({ length: 4 }, () => ({ pbrMetallicRoughness: { baseColorTexture: info, metallicRoughnessTexture: info }, emissiveTexture: info }));
  document.meshes[0].primitives = document.materials.map((_, material) => ({ ...document.meshes[0].primitives[0], material }));
  const { admitted, descriptor } = await prepared(utf8(JSON.stringify(document)), 'gltf'); validate(descriptor, admitted);
  assert.deepEqual(descriptor.textures.map(texture => [texture.texCoord, texture.colorSpace]), [[1, 'srgb'], [1, 'none']]);
});

test('budget leases are read once and malformed leases are refused', async () => {
  const input = { format: 'obj', bytes: OBJ };
  const budget = reserve => ({ reserve, admitCounts() {}, noteNativeImage() {} });
  for (const lease of [null, undefined, 'lease', {}, { key: 'a' }, { key: 'a', release: 1 }])
    await assert.rejects(prepareModelAsset(input, { execution: 'local', budget: budget(() => lease) }), { ...refused, code: 'invalid' });
  let released = 0;
  await assert.rejects(prepareModelAsset(input, { execution: 'local', budget: budget(() => ({ key: '', release() { released++; } })) }), { ...refused, code: 'invalid' });
  assert.equal(released, 1, 'a granted but unnamed lease is returned');
  const tokens = []; let live = 0, reads = 0;
  const asset = await prepareModelAsset(input, { execution: 'local', budget: budget(request => {
    tokens.push(request.token); live++; let keyReads = 0;
    return { get key() { reads++; return keyReads++ ? 7 : `key-${tokens.length}`; }, release() { live--; } };
  }) });
  assert.equal(reads, tokens.length); assert.equal(new Set(tokens).size, tokens.length); assert.ok(tokens.some(token => token.endsWith('scratch-0')));
  asset.dispose(); assert.equal(live, 0);
  let index = 0;
  await assert.rejects(prepareModelAsset(input, { execution: 'local', budget: budget(request => request.purpose === 'scratch' ? null : { key: `k${index++}`, release() {} }) }), { ...refused, code: 'invalid' });
});

test('decoding, validation and materialization resume per block rather than per value', async () => {
  const count = 30000; const positions = new Float32Array(count * 3).fill(1);
  const document = triangleJson(); document.buffers = [{ byteLength: positions.byteLength, uri: dataUri(bytesOf(positions)) }]; document.bufferViews = [{ buffer: 0, byteLength: positions.byteLength }];
  document.accessors = [{ bufferView: 0, componentType: 5126, count, type: 'VEC3', min: [1, 1, 1], max: [1, 1, 1] }];
  document.meshes[0].primitives[0] = { attributes: { POSITION: 0 }, mode: 5 };
  const cloud = utf8('v 1 1 1\n'.repeat(count));
  const prototype = Object.getPrototypeOf(Object.getPrototypeOf((function* () {})())); const next = prototype.next; let resumes = 0;
  const budget = { bytes: 4096, scalars: 4096, records: 4096 };
  const measure = work => { resumes = 0; prototype.next = function (value) { resumes++; return next.call(this, value); }; try { return drainModelWork(work, budget); } finally { prototype.next = next; } };
  for (const [bytes, format, create, limit] of [[utf8(JSON.stringify(document)), 'gltf', createPreparedGltf, 100], [binaryStl({ facets: count / 3, color: true }), 'stl', createPreparedStl, 100], [cloud, 'obj', createPreparedObj, count * 8]]) {
    const admitted = admit(bytes, format);
    const descriptor = measure(create(admitted, createModelDecoderServices(admitted).services)); assert.ok(resumes < limit, `${format} decode resumed ${resumes} times`);
    measure(createModelDescriptorValidation(descriptor, admitted)); assert.ok(resumes < 150, `${format} validation resumed ${resumes} times`);
    const parsed = measure(createModelMaterialization(descriptor, admitted, new Map())); assert.ok(resumes < 150, `${format} materialization resumed ${resumes} times`); parsed.dispose();
  }
});
