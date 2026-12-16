import assert from 'node:assert/strict';
import test from 'node:test';
import { ColorManagement, SRGBColorSpace } from 'three';
import { admitModel } from '../dist/model/admission.js';
import { createPreparedStl } from '../dist/model/parsers/prepared-stl.js';
import { assertParity, asciiStlWithBinaryProbe, binaryStl, drain, encode, isolatedInput, services } from './fixtures/model-prepared-text.mjs';
const solid = name => `solid ${name}\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid ${name}\n`;
for (const [name, bytes] of [['ascii', encode(solid('first') + solid('second'))], ['binary', binaryStl()], ['magics', binaryStl({ color: true })], ['magics-header-end', binaryStl({ color: true, colorOffset: 70 })], ['unnamed', encode(solid(''))], ['empty-padded', encode(`solid ${'name'.repeat(20)}\nendsolid ${'name'.repeat(20)}\n`)]]) {
  test(`sliced STL ${name} retains native geometry and material`, async () => {
    for (const quota of [1, 2, 7, 65536]) await assertParity(bytes, 'stl', createPreparedStl, quota);
  });
}
test('STL work yields before completion and disposal releases unpublished work', () => {
  const { prepared } = isolatedInput(binaryStl({ facets: 40 }), 'stl');
  const work = createPreparedStl(prepared, services());
  assert.equal(work.step({ bytes: 1, scalars: 1, records: 1 }).done, false);
  work.dispose(); work.dispose(); assert.throws(() => drain(work, 1), /active/);
});

test('STL raw color transport retains main-realm color settings', async () => {
  const enabled = ColorManagement.enabled; const working = ColorManagement.workingColorSpace;
  try {
    ColorManagement.enabled = false;
    await assertParity(binaryStl({ color: true }), 'stl', createPreparedStl, 7);
    ColorManagement.enabled = true; ColorManagement.workingColorSpace = SRGBColorSpace;
    await assertParity(binaryStl({ color: true }), 'stl', createPreparedStl, 7);
  } finally { ColorManagement.enabled = enabled; ColorManagement.workingColorSpace = working; }
});

test('STL short or indented ASCII files load through both decoders', async () => {
  for (const text of ['solid a\nendsolid a\n', 'solid empty\nendsolid empty\n', ' \n\t     ' + solid('indented')]) {
    for (const quota of [1, 2, 7, 65536]) await assertParity(encode(text), 'stl', createPreparedStl, quota);
  }
});

test('STL admission refuses control characters that disguise a binary face count', () => {
  for (const facets of [0, 1, 0x20202020]) assert.throws(() => admitModel(asciiStlWithBinaryProbe(facets), 'stl'), { name: 'ModelAdmissionError', code: 'unsupported' });
  const bytes = encode(`     solid ${'x'.repeat(75)}\nendsolid x`);
  bytes.set(encode('COLOR='), 12); bytes.set([0, 0, 0, 4], 80);
  assert.throws(() => admitModel(bytes, 'stl'), { name: 'ModelAdmissionError', code: 'unsupported' });
});

test('STL decodes the admitted variant and refuses a plan that overstates its bytes', () => {
  const { prepared } = isolatedInput(encode(solid('a')), 'stl');
  const probed = asciiStlWithBinaryProbe(1);
  const result = drain(createPreparedStl({ ...prepared, input: { ...prepared.input, bytes: probed } }, services()), 7).value;
  assert.ok(result.geometries[0].groupNames);
  const binary = isolatedInput(binaryStl(), 'stl').prepared; const allocator = services();
  const truncated = { ...binary, input: { ...binary.input, bytes: binary.input.bytes.slice(0, -1) } };
  assert.throws(() => drain(createPreparedStl(truncated, allocator), 1), { name: 'ModelAdmissionError', code: 'invalid' });
  assert.equal(allocator.allocations.length, 0);
});

test('STL bare solid headers preserve native multiline group-name capture', async () => {
  const bare = solid('').replace('solid \n', 'solid\n');
  const cases = [
    { text: bare, names: ['facet normal 0 0 1'] },
    { text: bare.replace('solid\n', 'solid\n\n'), names: [''] },
    { text: 'solid\nendsolid\n' + solid('following'), names: ['endsolid', 'following'] },
  ];
  for (const { text, names } of cases) for (const quota of [1, 2, 7, 65536]) {
    const result = await assertParity(encode(text), 'stl', createPreparedStl, quota);
    assert.deepEqual(result.geometries[0].groupNames, names);
  }
});
