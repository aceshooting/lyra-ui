import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { completePlugin, src } from '../scripts/complete-transform.mjs';
import { transformMessageCodec } from '../scripts/message-transform.mjs';

const classes = ['TransferableGridIndex', 'Color', 'CompoundExpression', 'ResolvedImage', 'StylePropertyFunction',
  'StyleExpression', 'ZoomDependentExpression', 'ZoomConstantExpression', 'AJAXError', 'ImageData',
  'CanonicalTileID', 'OverscaledTileID'];

/** The shipped codec, with a count of how many values went through the class checks. */
async function codecHarness() {
  const id = join(src, 'util/web_worker_transfer.ts');
  const { code } = await completePlugin.transform(await readFile(id, 'utf8'), id);
  const javascript = stripTypeScriptTypes(code, { mode: 'transform' }).replace(/^import[\s\S]*?;\n/gm, '').replace(/^export /gm, '');
  const checks = { count: 0 };
  const dependencies = Object.fromEntries(classes.map(name => [name, class {}]));
  dependencies.expressions = {};
  dependencies.isImageBitmap = () => { checks.count++; return false; };
  const codec = new Function(...Object.keys(dependencies), `${javascript}\nreturn { registerClass: register, serialize, deserialize };`)(...Object.values(dependencies));
  return { ...codec, checks };
}

const feature = (index) => ({
  type: 'Feature', id: index, geometry: { type: 'Point', coordinates: [index / 10, -0] },
  properties: { name: `Point ${index}`, active: index % 2 === 0, note: null, ratio: NaN },
});

test('GeoJSON crosses the codec both ways without a class check for any value', async () => {
  const { serialize, deserialize, checks } = await codecHarness();
  const input = { type: 'FeatureCollection', features: Array.from({ length: 50 }, (_, index) => feature(index)) };
  const wire = serialize(input);
  assert.deepEqual(wire, input);
  assert.notEqual(wire.features[0].geometry.coordinates, input.features[0].geometry.coordinates);
  assert.deepEqual(deserialize(structuredClone(wire)), input);
  assert.equal(checks.count, 0);
});

test('fields without a value are left out and empty array places stay', async () => {
  const { serialize, deserialize } = await codecHarness();
  const wire = serialize({ kept: 0, missing: undefined, list: [undefined, 1] });
  assert.deepEqual(Object.keys(wire), ['kept', 'list']);
  assert.deepEqual(wire.list, [undefined, 1]);
  // eslint-disable-next-line no-sparse-arrays
  assert.equal(1 in deserialize([1, , 3]), false);
});

test('buffers inside plain objects and arrays are still transferred', async () => {
  const { serialize } = await codecHarness();
  const transferables = [];
  const bytes = new Uint8Array([1, 2]), buffer = new ArrayBuffer(4);
  const wire = serialize({ nested: [{ bytes }], buffer }, transferables);
  assert.equal(wire.nested[0].bytes, bytes);
  assert.deepEqual(transferables, [bytes.buffer, buffer]);
});

test('reserved names, own prototype fields and classes keep the full path', async () => {
  const { registerClass, serialize, deserialize } = await codecHarness();
  assert.throws(() => serialize({ $name: 'Object' }), /\$name property is reserved/);
  assert.throws(() => serialize({ $name: 'Anything' }), /Anything is not registered/);
  assert.equal(Object.hasOwn(deserialize({ $name: '', value: 1 }), '$name'), false);
  const named = JSON.parse('{"list":[{"__proto__":{"index":1}}]}');
  const copy = deserialize(structuredClone(serialize(named)));
  assert.equal(Object.getPrototypeOf(copy.list[0]), Object.prototype);
  assert.deepEqual(copy.list[0]['__proto__'], { index: 1 });
  class Reading { constructor() { this.value = 7; } }
  assert.throws(() => serialize({ reading: new Reading() }), /unregistered class Reading/);
  registerClass('MessageReading', Reading);
  const [reading] = deserialize(structuredClone(serialize([new Reading()])));
  assert.ok(reading instanceof Reading);
  assert.equal(reading.value, 7);
});

test('the class of a value comes from its prototype, not from a field', async () => {
  const { registerClass, serialize, deserialize } = await codecHarness();
  class Reading { constructor() { this.value = 7; } }
  registerClass('MessageReading', Reading);
  const disguised = Object.defineProperty(new Reading(), 'constructor', { value: Object });
  assert.equal(serialize([disguised])[0].$name, 'MessageReading');
  assert.ok(deserialize(structuredClone(serialize([disguised])))[0] instanceof Reading);
  assert.throws(() => serialize([Object.create({ $name: 'Missing' })]), /Missing is not registered/);
  for (const constructor of ['field', { name: 'ArrayBuffer' }]) {
    const transferables = [];
    const wire = serialize({ constructor }, transferables);
    assert.deepEqual(transferables, []);
    assert.deepEqual(deserialize(structuredClone(wire, { transfer: transferables })), { constructor });
  }
});

test('values that cannot cross are refused at any depth', async () => {
  const { serialize } = await codecHarness();
  for (const value of [() => {}, Symbol('s'), 1n]) {
    assert.throws(() => serialize(value), /can't serialize object of type/);
    assert.throws(() => serialize({ list: [value] }), /can't serialize object of type/);
  }
});

test('the codec change refuses a source whose functions it does not recognise', () => {
  assert.throws(() => transformMessageCodec('export function serialize() {}'), /Patch mismatch/);
});
