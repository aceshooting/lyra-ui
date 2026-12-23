import { expect, fixture, html } from '@open-wc/testing';
import { EMPTY_SCHEMA, MAX_ENUM_OPTIONS, MAX_SCHEMA_DEPTH, MAX_SCHEMA_FIELDS, snapshotSchema } from './tool-param-snapshot.js';
import type { LyraToolParamForm } from '../../lr-tool-param-form.js';
import '../../lr-tool-param-form.js';

const schemaOf = (field: unknown): unknown => ({ type: 'object', properties: { field, safe: { type: 'string' } } });
const getter = (key: string, extra: object = {}): object => Object.defineProperty({ ...extra }, key, { enumerable: true, get: () => ['a'] });
const revoked = (): unknown => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  return proxy;
};
/** An array whose reported length is `length`. */
const withLength = (length: unknown): unknown => new Proxy([] as unknown[], {
  getOwnPropertyDescriptor: (target, key) =>
    key === 'length' ? { value: length, writable: true, enumerable: false, configurable: false } : Reflect.getOwnPropertyDescriptor(target, key),
});
/** An array whose own property `failing` cannot be inspected. */
const throwingAt = (failing: string, length = 1): unknown => new Proxy(Array.from({ length }, () => 'a'), {
  getOwnPropertyDescriptor: (target, key) => {
    if (key === failing) throw new Error('denied');
    return Reflect.getOwnPropertyDescriptor(target, key);
  },
});
const unreadable = (): unknown => new Proxy({}, { ownKeys: () => { throw new Error('denied'); } });
const accessorEntry = (length = 1): unknown[] =>
  Object.defineProperty(Array.from({ length }, () => 'a'), 0, { enumerable: true, configurable: true, get: () => 'a' });

describe('tool param schema snapshot', () => {
  const malformed: Record<string, () => unknown> = {
    'an unreadable field': unreadable,
    'an accessor keyword': () => getter('title', { type: 'string' }),
    'a keyword holding a function': () => ({ type: 'string', title: () => 'x' }),
    'an accessor enum': () => getter('enum', { type: 'string' }),
    'a revoked enum': () => ({ type: 'string', enum: revoked() }),
    'an enum object': () => ({ type: 'string', enum: {} }),
    'an enum with a negative length': () => ({ type: 'string', enum: withLength(-1) }),
    'an enum whose length cannot be read': () => ({ type: 'string', enum: throwingAt('length') }),
    'an enum whose entry cannot be read': () => ({ type: 'string', enum: throwingAt('0') }),
    'an enum of numbers': () => ({ type: 'string', enum: [1] }),
    'an accessor oneOf': () => getter('oneOf', { type: 'string' }),
    'a revoked oneOf': () => ({ type: 'string', oneOf: revoked() }),
    'a oneOf function': () => ({ type: 'string', oneOf: () => [] }),
    'a oneOf with a fractional length': () => ({ type: 'string', oneOf: withLength(1.5) }),
    'a oneOf with a text length': () => ({ type: 'string', oneOf: withLength('1') }),
    'a oneOf with a negative length': () => ({ type: 'string', oneOf: withLength(-1) }),
    'a oneOf whose length cannot be read': () => ({ type: 'string', oneOf: throwingAt('length') }),
    'a oneOf whose entry cannot be read': () => ({ type: 'string', oneOf: throwingAt('0') }),
    'a oneOf with an accessor entry': () => ({ type: 'string', oneOf: accessorEntry() }),
    'a oneOf with a function entry': () => ({ type: 'string', oneOf: [() => 'a'] }),
    'accessor items': () => getter('items', { type: 'array' }),
    'function items': () => ({ type: 'array', items: () => 'x' }),
    'items that are not a plain record': () => ({ type: 'array', items: new Date(0) }),
    'unreadable items': () => ({ type: 'array', items: unreadable() }),
    'items with an accessor keyword': () => ({ type: 'array', items: getter('type') }),
    'items with a function keyword': () => ({ type: 'array', items: { type: () => 'string' } }),
    'items with an accessor enum': () => ({ type: 'array', items: getter('enum', { type: 'string' }) }),
    'items with a revoked anyOf': () => ({ type: 'array', items: { anyOf: revoked() } }),
  };
  for (const [name, field] of Object.entries(malformed)) {
    it(`drops a field with ${name} and keeps the others`, () => {
      const snapshot = snapshotSchema(schemaOf(field()));
      expect(snapshot.shapeError).to.equal('properties');
      expect(snapshot.exceededLimits).to.equal(false);
      expect(Object.keys(snapshot.schema.properties)).to.deep.equal(['safe']);
    });
  }

  it('reports a list that is both too long and malformed as over the limit', () => {
    const tooLong = MAX_ENUM_OPTIONS + 1;
    for (const field of [
      { type: 'string', enum: throwingAt('0', tooLong) },
      { type: 'string', oneOf: throwingAt('0', tooLong) },
      { type: 'string', oneOf: accessorEntry(tooLong) },
      { type: 'array', items: { anyOf: accessorEntry(tooLong) } },
    ]) {
      const { shapeError, exceededLimits, schema } = snapshotSchema(schemaOf(field));
      expect([shapeError, exceededLimits]).to.deep.equal(['properties', true]);
      expect(Object.keys(schema.properties)).to.deep.equal(['safe']);
    }
  });

  it('copies array item schemas, sparse choice lists and undefined keywords without keeping caller objects', () => {
    const items = { type: 'string', enum: ['a'], anyOf: [{ const: 'b', title: 'B' }] };
    const sparse: unknown[] = [];
    sparse[1] = 'b';
    const snapshot = snapshotSchema({
      type: 'object',
      properties: {
        list: { type: 'array', items },
        names: { type: 'string', enum: undefined, enumNames: 'Names', oneOf: undefined },
        sparse: { type: 'string', enum: sparse, enumNames: sparse },
        open: { type: 'array', items: undefined },
        nothing: { type: 'array', items: null },
        text: { type: 'array', items: 'string' },
        pair: { type: 'array', items: [{ type: 'string' }] },
        empty: { type: 'array', items: { enum: undefined } },
      },
    });
    expect([snapshot.shapeError, snapshot.exceededLimits]).to.deep.equal(['', false]);
    const properties = snapshot.schema.properties as Record<string, { items?: unknown; enum?: unknown; enumNames?: unknown }>;
    expect(properties['list']!.items).to.deep.equal(items);
    expect(properties['list']!.items === items).to.equal(false);
    items.enum.push('later');
    expect(properties['list']!.items).to.have.property('enum').that.deep.equals(['a']);
    expect(properties['names']).to.deep.equal({ type: 'string', enum: undefined, enumNames: 'Names', oneOf: undefined });
    expect(properties['sparse']!.enum).to.deep.equal(['b']);
    expect((properties['sparse']!.enumNames as unknown[])[1]).to.equal('b');
    expect(properties['open']).to.deep.equal({ type: 'array', items: undefined });
    expect(properties['nothing']!.items).to.equal(null);
    expect(properties['text']!.items).to.equal('string');
    expect(properties['pair']!.items).to.deep.equal([{ type: 'string' }]);
    expect(properties['empty']!.items).to.deep.equal({ enum: undefined });
  });

  it('ignores hidden and symbol keys and caps the number of fields', () => {
    const properties: Record<PropertyKey, unknown> = { [Symbol('hidden')]: { type: 'string' } };
    Object.defineProperty(properties, 'secret', { enumerable: false, value: { type: 'string' } });
    const items = Object.defineProperty({ type: 'string' }, 'note', { enumerable: false, value: 'x' });
    properties['first'] = Object.defineProperty({ type: 'array', items }, 'note', { enumerable: false, value: 'x' });
    const visible = snapshotSchema({ type: 'object', properties });
    expect(visible.schema.properties).to.deep.equal({ first: { type: 'array', items: { type: 'string' } } });
    for (let index = 0; index < MAX_SCHEMA_FIELDS; index += 1) properties[`f${index}`] = { type: 'string' };
    const capped = snapshotSchema({ type: 'object', properties });
    expect(Object.keys(capped.schema.properties)).to.have.length(MAX_SCHEMA_FIELDS);
    expect(capped.exceededLimits).to.equal(true);
  });

  it('reports required lists that are not plain string arrays', () => {
    const properties = { a: { type: 'string' } };
    const read = (required: unknown) => {
      const { schema, shapeError, exceededLimits } = snapshotSchema({ type: 'object', properties, required });
      return [schema.required, shapeError, exceededLimits];
    };
    expect(read(['a'])).to.deep.equal([['a'], '', false]);
    for (const required of [revoked(), 'a', undefined]) expect(read(required)).to.deep.equal([undefined, 'properties', false]);
    for (const required of [withLength(-1), throwingAt('length'), throwingAt('0'), [1]]) {
      expect(read(required)).to.deep.equal([[], 'properties', false]);
    }
    expect(read(Array.from({ length: MAX_SCHEMA_FIELDS + 1 }, () => 'a')).slice(1)).to.deep.equal(['', true]);
    const accessor = snapshotSchema(getter('required', { type: 'object', properties }));
    expect([accessor.schema.required, accessor.shapeError]).to.deep.equal([undefined, 'properties']);
  });

  it('falls back to the empty schema when the root or its properties cannot be read', () => {
    const cases: [unknown, string][] = [
      [undefined, ''], [revoked(), 'object'], [[], 'object'], ['x', 'object'], [unreadable(), 'object'], [{ type: 'array' }, 'object'],
      [{ type: 'object', properties: [] }, 'properties'], [{ type: 'object', properties: unreadable() }, 'properties'],
      [getter('properties', { type: 'object' }), 'properties'],
    ];
    for (const [value, shapeError] of cases) {
      expect(snapshotSchema(value)).to.deep.equal({ schema: EMPTY_SCHEMA, shapeError, exceededLimits: false });
    }
  });

  it('renders the readable fields of a partly malformed schema and reports the problem', async () => {
    const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form></lr-tool-param-form>`);
    el.schema = schemaOf({ type: 'string', oneOf: throwingAt('0') }) as LyraToolParamForm['schema'];
    await el.updateComplete;
    expect(Object.keys(el.schema!.properties)).to.deep.equal(['safe']);
    expect(el.formError).to.not.equal('');
    el.schema = schemaOf({ type: 'string' }) as LyraToolParamForm['schema'];
    await el.updateComplete;
    expect([el.formError, Object.keys(el.schema!.properties).join()]).to.deep.equal(['', 'field,safe']);
  });

  it('validates choice item keywords, revoked object items, and deep recursive array items', () => {
    // Non-enumerable keyword on choice items is ignored while enumerable choices survive.
    const itemsWithHidden = Object.defineProperty({ type: 'string', enum: ['a'] }, 'hiddenNote', {
      enumerable: false,
      value: 'ignored',
    });
    const cleanChoice = snapshotSchema({
      type: 'object',
      properties: { tags: { type: 'array', items: itemsWithHidden } },
    });
    expect([cleanChoice.shapeError, cleanChoice.exceededLimits]).to.deep.equal(['', false]);
    expect((cleanChoice.schema.properties['tags'] as { items?: unknown }).items).to.deep.equal({
      type: 'string',
      enum: ['a'],
    });

    // Accessor and function keywords on choice items are rejected.
    const choiceWithAccessor = getter('title', { enum: ['a'] });
    const choiceWithFn = { type: () => 'string', enum: ['a'] };
    const revokedObject = (() => {
      const { proxy, revoke } = Proxy.revocable({}, {});
      revoke();
      return proxy;
    })();
    for (const badItems of [choiceWithAccessor, choiceWithFn, revokedObject]) {
      const result = snapshotSchema(schemaOf({ type: 'array', items: badItems }));
      expect([result.shapeError, result.exceededLimits]).to.deep.equal(['properties', false]);
      expect(Object.keys(result.schema.properties)).to.deep.equal(['safe']);
    }

    // Recursive array items exceeding MAX_SCHEMA_DEPTH are capped cleanly.
    let deep: Record<string, unknown> = { type: 'string' };
    for (let level = 0; level <= MAX_SCHEMA_DEPTH; level += 1) {
      deep = { type: 'array', items: deep };
    }
    const capped = snapshotSchema({ type: 'object', properties: { nested: deep } });
    expect([capped.shapeError, capped.exceededLimits]).to.deep.equal(['', true]);
  });

  it('rejects malformed nested properties and required lists and reports nested required limits', () => {
    const tooManyRequired = Array.from({ length: MAX_SCHEMA_FIELDS + 1 }, (_, i) => `k${i}`);
    for (const badNested of [
      getter('properties', { type: 'object' }),
      { type: 'object', properties: [] },
      { type: 'object', properties: null },
      { type: 'object', properties: { inner: 123 } },
      getter('required', { type: 'object', properties: { a: { type: 'string' } } }),
      { type: 'object', properties: { a: { type: 'string' } }, required: [1] },
    ]) {
      const result = snapshotSchema(schemaOf(badNested));
      expect(result.shapeError).to.equal('properties');
      expect(Object.keys(result.schema.properties)).to.deep.equal(['safe']);
    }

    const overRequired = snapshotSchema({
      type: 'object',
      properties: {
        group: {
          type: 'object',
          properties: { a: { type: 'string' } },
          required: tooManyRequired,
        },
      },
    });
    expect([overRequired.shapeError, overRequired.exceededLimits]).to.deep.equal(['', true]);
  });

  it('validates root $defs and definitions accessors, undefined values, malformed maps, and limits', () => {
    const baseProps = { a: { type: 'string' } };

    // Enumerable accessor on $defs flags shapeError; non-enumerable accessor is ignored cleanly.
    const enumAccessor = snapshotSchema(getter('$defs', { type: 'object', properties: baseProps }));
    expect([enumAccessor.shapeError, enumAccessor.schema.$defs]).to.deep.equal(['properties', undefined]);

    const nonEnumAccessor = Object.defineProperty(
      { type: 'object', properties: baseProps },
      '$defs',
      { enumerable: false, get: () => ({ x: { type: 'string' } }) },
    );
    const nonEnumResult = snapshotSchema(nonEnumAccessor);
    expect([nonEnumResult.shapeError, nonEnumResult.schema.$defs]).to.deep.equal(['', undefined]);

    // Undefined $defs is skipped cleanly.
    const undefDefs = snapshotSchema({ type: 'object', properties: baseProps, $defs: undefined });
    expect([undefDefs.shapeError, undefDefs.schema.$defs]).to.deep.equal(['', undefined]);

    // Malformed $defs (non-plain or bad entry) reports shapeError.
    const badDefsArray = snapshotSchema({ type: 'object', properties: baseProps, $defs: [] });
    expect(badDefsArray.shapeError).to.equal('properties');
    const badDefsEntry = snapshotSchema({ type: 'object', properties: baseProps, $defs: { broken: 42 } });
    expect(badDefsEntry.shapeError).to.equal('properties');

    // Valid definitions are snapshotted, and oversized definitions report exceededLimits.
    const validDefs = snapshotSchema({
      type: 'object',
      properties: baseProps,
      definitions: { item: { type: 'string' } },
    });
    expect([validDefs.shapeError, validDefs.exceededLimits]).to.deep.equal(['', false]);
    expect(Object.keys(validDefs.schema.definitions ?? {})).to.deep.equal(['item']);

    const hugeDefs: Record<string, unknown> = {};
    for (let i = 0; i <= MAX_SCHEMA_FIELDS; i += 1) hugeDefs[`d${i}`] = { type: 'string' };
    const overDefs = snapshotSchema({ type: 'object', properties: baseProps, definitions: hugeDefs });
    expect(overDefs.exceededLimits).to.equal(true);
    expect(Object.keys(overDefs.schema.definitions ?? {})).to.have.length(MAX_SCHEMA_FIELDS);
  });
});
