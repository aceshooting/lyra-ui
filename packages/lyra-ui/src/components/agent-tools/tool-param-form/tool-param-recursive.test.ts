import { expect } from '@open-wc/testing';
import {
  appendRepeatableArrayItem, collectMissingRequiredKeys, deleteValueAtSegments, encodeFieldPath, readPropertyAtSegments,
  readValueAtSegments, removeRepeatableArrayItem, resolveEffectiveSchemaValue, resolveToolParamSchema, setValueAtSegments,
  validateToolParamSchema,
} from './tool-param-recursive.js';
import type { FlatToolParamSchema, ToolParamFormProperty } from './tool-param-types.js';

const schema = (properties: Record<string, unknown>, extra: Record<string, unknown> = {}): FlatToolParamSchema =>
  ({ type: 'object', properties, ...extra }) as unknown as FlatToolParamSchema;
const prop = (value: unknown): ToolParamFormProperty => value as ToolParamFormProperty;
const nest = (depth: number): unknown => (depth === 0 ? { type: 'string' } : { type: 'object', properties: { next: nest(depth - 1) } });
const validate = (target: FlatToolParamSchema, effective: Record<string, unknown>, drafts: [string, boolean][] = []) =>
  validateToolParamSchema({ schema: target, effective, numberDrafts: new Map(drafts), effectiveLocale: 'en' }, key => key);

describe('tool parameter schema references', () => {
  it('resolves local references through objects and arrays', () => {
    const { schema: resolved, refError, exceededLimits } = resolveToolParamSchema(schema(
      { who: { $ref: '#/$defs/person', description: 'Owner' }, all: { type: 'array', items: { $ref: '#/definitions/a~1b' } } },
      { $defs: { person: { type: 'object', properties: { name: { type: 'string' } } } }, definitions: { 'a/b': { type: 'integer' } } },
    ));
    expect([refError, exceededLimits]).to.deep.equal(['', false]);
    expect(resolved.properties['who']).to.deep.include({ type: 'object', description: 'Owner' });
    expect(prop(resolved.properties['all']!.items).type).to.equal('integer');
  });

  it('reports references that are malformed, unknown, cyclic or too deep', () => {
    const outcome = (properties: Record<string, unknown>, extra = {}) => {
      const result = resolveToolParamSchema(schema(properties, extra));
      return result.refError || (result.exceededLimits ? 'limit' : 'ok');
    };
    for (const $ref of [7, 'https://example.test/x', '#/$defs', '#/other/x', '#/$defs/missing', '#/$defs/text/deeper']) {
      expect(outcome({ a: { $ref } }, { $defs: { text: 'plain' } }), String($ref)).to.equal('invalid');
    }
    expect(outcome({ a: { $ref: '#/$defs/a' } }, { $defs: { a: { $ref: 5 } } })).to.equal('invalid');
    expect(outcome({ a: { $ref: '#/$defs/a' } }, { $defs: { a: { type: 'object', properties: { self: { $ref: '#/$defs/a' } } } } })).to.equal('cycle');
    expect(outcome({ a: nest(9) })).to.equal('limit');
    let list: unknown = { type: 'string' };
    for (let i = 0; i < 9; i += 1) list = { type: 'array', items: list };
    expect(outcome({ a: list })).to.equal('limit');
    const chain = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`d${i}`, { type: 'object', properties: { n: { $ref: `#/$defs/d${i + 1}` } } }]));
    expect(outcome({ a: { $ref: '#/$defs/d0' } }, { $defs: { ...chain, d9: { type: 'string' } } })).to.equal('limit');
  });
});

describe('tool parameter nested values', () => {
  const item = prop({ type: 'object', properties: { qty: { type: 'integer', minimum: 1.5 }, tag: { type: 'string', default: 'x' } } });
  const target = schema({
    order: { type: 'object', default: { note: 'hi' }, properties: { note: { type: 'string' }, code: { type: 'string', const: 'C' } } },
    lines: { type: 'array', items: item, default: [{ qty: 2 }, 'odd'] },
  });

  it('fills defaults inside nested objects and list entries', () => {
    const value = resolveEffectiveSchemaValue(target, {}) as Record<string, unknown>;
    expect(value['order']).to.deep.equal({ note: 'hi', code: 'C' });
    expect(value['lines']).to.deep.equal([{ qty: 2, tag: 'x' }, 'odd']);
  });

  it('reads, writes, deletes, appends and removes by path', () => {
    expect(encodeFieldPath(['lines', 0, 'qty'])).to.equal('lines[0].qty');
    const effective = resolveEffectiveSchemaValue(target, {});
    expect(readValueAtSegments(effective, ['lines', 0, 'qty'])).to.deep.equal({ present: true, value: 2 });
    for (const path of [['lines', 5], ['lines', -1], ['order', 0], ['order', 'none'], ['lines', 'x']]) {
      expect(readValueAtSegments(effective, path).present, path.join()).to.equal(false);
    }
    expect(readPropertyAtSegments(target, ['lines', 0, 'qty'])?.type).to.equal('integer');
    for (const path of [[], [0], ['none'], ['order', 0], ['order', 'none']]) {
      expect(readPropertyAtSegments(target, path), path.join()).to.equal(undefined);
    }
    expect(setValueAtSegments({}, effective, ['lines', 0, 'qty'], 9)).to.deep.equal({ lines: [{ qty: 9, tag: 'x' }, 'odd'] });
    expect(setValueAtSegments({}, {}, ['made', 0, 'up'], 1)).to.deep.equal({ made: [{ up: 1 }] });
    expect(deleteValueAtSegments({ order: { note: 'a', code: 'b' } }, effective, ['order', 'note'])).to.deep.equal({ order: { code: 'b' } });
    expect(deleteValueAtSegments({}, effective, ['order', 'note'])).to.deep.equal({ order: { code: 'C' } });
    expect(deleteValueAtSegments({}, {}, ['made', 'up'])).to.deep.equal({ made: {} });
    expect(deleteValueAtSegments({ order: 1 }, effective, ['order'])).to.deep.equal({});
    const root = { lines: [1] };
    expect(deleteValueAtSegments(root, effective, ['lines', 0])).to.equal(root);
    expect(appendRepeatableArrayItem({}, effective, ['lines'], item)['lines']).to.have.lengthOf(3);
    const added = (type: unknown) => (appendRepeatableArrayItem({}, {}, ['l'], prop(type))['l'] as unknown[])[0];
    expect([
      { type: 'string' }, { type: 'string', enum: ['b', 'c'] }, { type: 'number', minimum: 1.5 }, { type: 'number' },
      { type: 'integer', minimum: 1.5 }, { type: 'boolean' }, { type: 'object' }, { type: 'array' }, { type: 'null' },
    ].map(added)).to.deep.equal(['', 'b', 1.5, 0, 2, false, {}, [], '']);
    expect(removeRepeatableArrayItem({}, effective, ['lines'], 0)['lines']).to.deep.equal(['odd']);
    expect(removeRepeatableArrayItem(root, effective, ['lines'], 7)).to.equal(root);
  });

  it('reports each kind of nested type error at its own path', () => {
    const mixed = schema({
      s: { type: 'string' }, n: { type: 'number' }, i: { type: 'integer' }, b: { type: 'boolean' },
      o: { type: 'object', properties: { deep: { type: 'string' } }, required: ['deep'] },
      l: { type: 'array', items: { type: 'object', properties: { v: { type: 'integer' } } }, maxItems: 1 },
      bad: { type: 'null' }, badItems: { type: 'array', items: { type: 'object', properties: { x: { type: 'weird' } } } },
      absent: { type: 'object', properties: { x: { type: 'weird' }, y: { type: 'string', minLength: -1 } } },
    }, { required: ['s'] });
    const wrong = validate(mixed, { s: 1, n: 'x', i: 1.5, b: 'x', o: {}, l: [{ v: 'x' }, {}] });
    expect(Object.keys(wrong.errors)).to.include.members(['s', 'n', 'i', 'b', 'o.deep', 'l', 'l[0].v', 'bad', 'badItems', 'absent.x']);
    expect(wrong.flags).to.include({ typeMismatch: true, stepMismatch: true, valueMissing: true, customError: true });
    const shapes = validate(mixed, { o: 'x', l: 'x', i: 'x' }, [['n', true]]);
    expect([shapes.errors['s'], shapes.errors['o'], shapes.errors['l'], shapes.errors['i']])
      .to.deep.equal(['fieldRequired', 'schemaMustBeObject', 'valueInvalid', 'fieldMustBeInteger']);
    expect(shapes.errors['n']).to.equal('fieldMustBeNumber');
    expect(shapes.flags.badInput).to.equal(true);
    const undeclared = schema({ o: { type: 'object', properties: { v: { type: 'string' } }, required: ['v', 'gone'] } }, { required: ['ghost'] });
    expect(collectMissingRequiredKeys(undeclared, { ghost: 'x', 'o.gone': 'x', 'o.v': 'x' })).to.deep.equal(['ghost', 'o.gone']);
  });
});

describe('tool parameter recursion bounds', () => {
  const deep = (depth: number, leaf: unknown): unknown =>
    depth === 0 ? leaf : { type: 'object', properties: { next: deep(depth - 1, leaf) } };
  const value = (depth: number): unknown => (depth === 0 ? {} : { next: value(depth - 1) });

  it('rejects a reference to a non-schema value and stops at the node budget', () => {
    expect(resolveToolParamSchema(schema({ a: { $ref: '#/$defs/text' } }, { $defs: { text: 'plain' } })).refError).to.equal('invalid');
    const many = Object.fromEntries(Array.from({ length: 450 }, (_, i) => [`k${i}`, { type: 'string' }]));
    expect(resolveToolParamSchema(schema(many)).exceededLimits).to.equal(true);
  });

  it('materializes array rows and stops filling defaults past the depth limit', () => {
    const rows = schema({ rows: { type: 'array', items: { type: 'object', properties: { n: { type: 'integer', default: 2 } } } } });
    expect(resolveEffectiveSchemaValue(rows, { rows: [{}, 'bad'] } as never)).to.deep.equal({ rows: [{ n: 2 }, 'bad'] });
    const fallback = schema({ rows: { type: 'array', default: [{}, 'bad'], items: { type: 'object', properties: { n: { type: 'integer', default: 2 } } } } });
    expect(resolveEffectiveSchemaValue(fallback, {})).to.deep.equal({ rows: [{ n: 2 }, 'bad'] });
    const nested = schema({ next: deep(9, { type: 'string', default: 'x' }) });
    expect(() => resolveEffectiveSchemaValue(nested, { next: value(9) } as never)).to.not.throw();
  });

  it('builds new rows for constants, integer minimums and very deep objects', () => {
    const row = (itemProp: unknown) => appendRepeatableArrayItem({}, {}, ['rows'], prop(itemProp))['rows'];
    expect(row({ type: 'string', const: 'fixed' })).to.deep.equal(['fixed']);
    expect(row({ type: 'integer', minimum: 1.5 })).to.deep.equal([2]);
    expect(row({ type: 'integer' })).to.deep.equal([0]);
    expect(row(deep(9, { type: 'string' }))).to.have.lengthOf(1);
  });

  it('copies the effective record when a nested write has no current record', () => {
    expect(setValueAtSegments({}, { a: { kept: 1 } }, ['a', 'b'], 2)).to.deep.equal({ a: { kept: 1, b: 2 } });
    expect(setValueAtSegments({}, {}, ['a', 'b'], 2)).to.deep.equal({ a: { b: 2 } });
  });

  it('flags invalid constraints inside absent and deeply repeated item schemas', () => {
    const badItems = { type: 'array', items: { type: 'object', properties: { s: { type: 'string', minLength: -1 } } } };
    const absent = validate(schema({ outer: { type: 'object', properties: { rows: badItems } } }), {});
    expect(Object.values(absent.errors)).to.deep.equal(['toolParamInvalidConstraint']);
    let list: unknown = { type: 'string' };
    for (let i = 0; i < 9; i += 1) list = { type: 'array', items: list };
    expect(() => validate(schema({ list }), {})).to.not.throw();
    expect(() => validate(schema({ next: deep(9, { type: 'string' }) }), {})).to.not.throw();
    expect(() => validate(schema({ next: deep(9, { type: 'string' }) }), { next: value(9) })).to.not.throw();
    expect(Object.keys(validate(schema({ rows: { type: 'array', items: { type: 'string', minLength: -1 } } }), {}).errors)).to.have.lengthOf(1);
  });
});
