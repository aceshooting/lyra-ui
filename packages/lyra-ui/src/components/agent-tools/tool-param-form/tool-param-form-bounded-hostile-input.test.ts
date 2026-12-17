import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-tool-param-form.js';
import type { LyraToolParamForm, FlatToolParamSchema, ToolParamFormProperty, ToolParamFormValue } from '../../lr-tool-param-form.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';
import { basicSchema, field } from '../../../../test/tool-param-form-fixtures.js';

describe('bounded hostile input snapshots', () => {
  it('fails closed for revoked value and schema proxies', async () => {
    const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form></lr-tool-param-form>`);
    const valueProxy = Proxy.revocable({}, {});
    valueProxy.revoke();
    el.value = valueProxy.proxy as ToolParamFormValue;
    expect(el.value).to.deep.equal({});
    expect(el.validity.customError).to.equal(true);

    const schemaProxy = Proxy.revocable({}, {});
    schemaProxy.revoke();
    el.schema = schemaProxy.proxy as FlatToolParamSchema;
    await el.updateComplete;
    expect(Object.keys(el.schema.properties)).to.deep.equal([]);
    expect(el.validity.customError).to.equal(true);
  });

  it('contains revoked and prototype-hostile nested values without invoking traps or retaining them', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    let prototypeReads = 0;
    const prototypeHostile = new Proxy({}, {
      getPrototypeOf() {
        prototypeReads += 1;
        throw new Error('prototype denied');
      },
    });

    el.value = { revoked: revoked.proxy, prototypeHostile };

    expect(el.validity.customError).to.equal(true);
    expect(prototypeReads).to.equal(1);
    expect(Object.hasOwn(el.value, 'revoked')).to.equal(false);
    expect(Object.hasOwn(el.value, 'prototypeHostile')).to.equal(false);
  });

  it('rejects forged record prototypes while retaining null and foreign-realm records', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const foreignWindow = frame.contentWindow as Window & typeof globalThis;
    const foreignRecord = foreignWindow.JSON.parse('{"retained":"foreign"}') as Record<string, unknown>;
    const nullRecord: Record<string, unknown> = Object.create(null);
    nullRecord['retained'] = 'null';

    const forgedLayer: Record<string, unknown> = Object.create(Object.create(null));
    forgedLayer['unsafe'] = 'forged layer';
    const forgedConstructor = function Object(): void {};
    Object.setPrototypeOf(forgedConstructor.prototype, null);
    const constructorNameSpoof: Record<string, unknown> = Object.create(forgedConstructor.prototype);
    constructorNameSpoof['unsafe'] = 'constructor-name spoof';

    const form = (await fixture(html`
      <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
    el.value = { foreignRecord, nullRecord, forgedLayer, constructorNameSpoof };
    await el.updateComplete;

    expect(el.value['foreignRecord']).to.deep.equal({ retained: 'foreign' });
    expect(el.value['foreignRecord'] === foreignRecord).to.equal(false);
    expect(el.value['nullRecord']).to.deep.equal({ retained: 'null' });
    expect(Object.hasOwn(el.value, 'forgedLayer')).to.equal(false);
    expect(Object.hasOwn(el.value, 'constructorNameSpoof')).to.equal(false);
    expect(el.validity.customError).to.equal(true);
    expect(new FormData(form).has('args')).to.equal(false);
  });

  it('omits forged-prototype schema fields and rejects forged schema properties records', async () => {
    const forgedField = Object.defineProperty(Object.create(Object.create(null)), 'type', {
      value: 'string',
      enumerable: true,
    }) as ToolParamFormProperty;
    const forgedConstructor = function Object(): void {};
    Object.setPrototypeOf(forgedConstructor.prototype, null);
    const constructorNameSpoof = Object.defineProperty(
      Object.create(forgedConstructor.prototype),
      'type',
      { value: 'string', enumerable: true },
    ) as ToolParamFormProperty;

    const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form></lr-tool-param-form>`);
    el.schema = {
      type: 'object',
      properties: {
        retained: { type: 'boolean' },
        forgedField,
        constructorNameSpoof,
      },
    };
    await el.updateComplete;

    expect(Object.keys(el.schema.properties)).to.deep.equal(['retained']);
    expect(el.formError).to.equal('Schema properties must be a flat object.');

    const forgedProperties: Record<string, ToolParamFormProperty> = Object.create(Object.create(null));
    forgedProperties['city'] = { type: 'string' };
    el.schema = { type: 'object', properties: forgedProperties };
    await el.updateComplete;
    expect(Object.keys(el.schema.properties)).to.deep.equal([]);
    expect(el.validity.customError).to.equal(true);
  });

  it('detaches safe nested values while omitting unsafe branches without retaining caller identity', async () => {
    class CallerOwnedValue {
      note = 'initial';
    }
    const source = {
      safe: { nested: { value: 'initial' } },
      sparse: ['first', , 'third'],
      callable: () => 'unsafe',
      instance: new CallerOwnedValue(),
    };
    const form = (await fixture(html`
      <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;

    el.value = source;
    source.safe.nested.value = 'mutated after assignment';
    source.instance.note = 'mutated after assignment';
    await el.updateComplete;

    const safe = el.value['safe'] as { nested: { value: string } };
    const sparse = el.value['sparse'] as unknown[];
    expect(safe.nested.value).to.equal('initial');
    expect((safe) === (source.safe)).to.equal(false);
    expect(Object.hasOwn(el.value, 'callable')).to.equal(false);
    expect(Object.hasOwn(el.value, 'instance')).to.equal(false);
    expect(sparse.length).to.equal(3);
    expect(Object.hasOwn(sparse, 1)).to.equal(false);
    expect(el.validity.customError).to.equal(true);
    expect(new FormData(form).has('args')).to.equal(false);
  });

  it('rolls back a failed proxy clone before retrying the same source at a later valid sibling', async () => {
    let descriptorPasses = 0;
    const source = new Proxy({ retained: 'later value' }, {
      ownKeys(target) {
        descriptorPasses += 1;
        if (descriptorPasses === 1) throw new Error('first reflection denied');
        return Reflect.ownKeys(target);
      },
    });
    const form = (await fixture(html`
      <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;

    el.value = { failedFirst: source, retainedLater: source };
    await el.updateComplete;

    expect(Object.hasOwn(el.value, 'failedFirst')).to.equal(false);
    expect(el.value['retainedLater']).to.deep.equal({ retained: 'later value' });
    expect((el.value['retainedLater']) === (source)).to.equal(false);
    expect(Object.isFrozen(el.value['retainedLater'] as object)).to.equal(true);
    expect(el.formError).to.equal('Value must be JSON-serializable.');
    expect(new FormData(form).has('args')).to.equal(false);
  });

  it('does not let unsafe entries consume a record budget before a later valid sibling', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    const unsafeBeforeValid: Record<string, unknown> = Object.create(null);
    for (let index = 0; index < 10_000; index += 1) {
      unsafeBeforeValid[`unsafe-${index}`] = () => 'unsafe';
    }
    unsafeBeforeValid['retained'] = { answer: 'safe' };

    el.value = { unsafeBeforeValid };

    const retained = (el.value['unsafeBeforeValid'] as Record<string, unknown>)['retained'];
    expect(retained).to.deep.equal({ answer: 'safe' });
    expect(Object.keys(el.value['unsafeBeforeValid'] as object)).to.deep.equal(['retained']);
    expect(el.validity.customError).to.equal(true);
  });

  it('keeps a valid sibling after five full unsafe records without refunding inspection work', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    const records = Array.from({ length: 5 }, () => {
      const record: Record<string, unknown> = Object.create(null);
      for (let index = 0; index < 10_000; index += 1) record[`unsafe-${index}`] = () => 'unsafe';
      return record;
    });

    el.value = {
      first: records[0],
      second: records[1],
      third: records[2],
      fourth: records[3],
      fifth: records[4],
      retained: { answer: 'safe' },
    };

    expect(el.value['retained']).to.deep.equal({ answer: 'safe' });
    expect(Object.keys(el.value['first'] as object)).to.deep.equal([]);
    expect(el.validity.customError).to.equal(true);
  });

  it('caps hostile record descriptor inspection before a tail can be materialized', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    const hostile: Record<string, unknown> = Object.create(null);
    const unsafe = () => 'unsafe';
    for (let index = 0; index < 100_001; index += 1) hostile[`unsafe-${index}`] = unsafe;
    hostile['tail'] = { retained: 'unsafe tail' };

    const originalDescriptor = Object.getOwnPropertyDescriptor;
    const originalDescriptors = Object.getOwnPropertyDescriptors;
    let inspected = 0;
    let batchReads = 0;
    Object.getOwnPropertyDescriptor = function <T>(value: T, key: PropertyKey) {
      if ((value as unknown) === hostile) inspected += 1;
      return originalDescriptor(value, key);
    };
    Object.getOwnPropertyDescriptors = function <T>(value: T) {
      if ((value as unknown) === hostile) batchReads += 1;
      return originalDescriptors(value);
    };
    try {
      el.value = { hostile };
    } finally {
      Object.getOwnPropertyDescriptor = originalDescriptor;
      Object.getOwnPropertyDescriptors = originalDescriptors;
    }

    expect(batchReads).to.equal(0);
    expect(inspected).to.be.at.most(100_000);
    expect(Object.hasOwn(el.value['hostile'] as object, 'tail')).to.equal(false);
    expect(el.validity.customError).to.equal(true);
  });

  it('caps inspection across unsafe bounded arrays before a later tail can be materialized', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    const unsafe = () => 'unsafe';
    const arrays = Array.from({ length: 11 }, () => Array.from({ length: 10_000 }, () => unsafe));
    const source: Record<string, unknown> = Object.create(null);
    for (let index = 0; index < arrays.length; index += 1) source[`array-${index}`] = arrays[index];
    source['tail'] = { retained: 'unsafe tail' };

    const sources = new Set<object>(arrays);
    const originalDescriptor = Object.getOwnPropertyDescriptor;
    let inspected = 0;
    Object.getOwnPropertyDescriptor = function <T>(value: T, key: PropertyKey) {
      if (sources.has(value as object)) inspected += 1;
      return originalDescriptor(value, key);
    };
    try {
      el.value = source;
    } finally {
      Object.getOwnPropertyDescriptor = originalDescriptor;
    }

    expect(inspected).to.be.at.most(100_000);
    expect(Object.hasOwn(el.value, 'tail')).to.equal(false);
    expect(el.validity.customError).to.equal(true);
  });

  it('rolls back unsafe node consumption across bounded arrays before retaining a later root sibling', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    const unsafe = () => 'unsafe';
    const arrays = Array.from({ length: 5 }, () => Array.from({ length: 10_000 }, () => unsafe));

    el.value = {
      first: arrays[0],
      second: arrays[1],
      third: arrays[2],
      fourth: arrays[3],
      fifth: arrays[4],
      retained: { answer: 'safe' },
    };

    expect(el.value['retained']).to.deep.equal({ answer: 'safe' });
    expect((el.value['first'] as unknown[])).to.have.length(10_000);
    expect(Object.hasOwn(el.value['first'] as object, 0)).to.equal(false);
    expect(el.validity.customError).to.equal(true);
  });

  it('rejects array and primitive root values and descriptor-hostile schema roots', async () => {
    const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form></lr-tool-param-form>`);
    el.value = [] as unknown as ToolParamFormValue;
    expect(el.value).to.deep.equal({});
    expect(el.validity.customError).to.equal(true);

    el.value = 'invalid' as unknown as ToolParamFormValue;
    expect(el.value).to.deep.equal({});

    el.schema = [] as unknown as FlatToolParamSchema;
    expect(el.schema).to.deep.equal({ type: 'object', properties: {} });

    const hostileRoot = new Proxy({ type: 'object', properties: {} }, {
      ownKeys() {
        throw new Error('schema descriptors denied');
      },
    });
    el.schema = hostileRoot as FlatToolParamSchema;
    await el.updateComplete;
    expect(Object.keys(el.schema.properties)).to.deep.equal([]);
    expect(el.validity.customError).to.equal(true);
  });

  it('rejects malformed required entries without dropping their constraints', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    let calls = 0;
    const accessor = ['field'];
    Object.defineProperty(accessor, '0', { get() { calls++; return 'field'; } });
    const hostile = new Proxy(['field'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('denied');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    for (const required of [[123], accessor, hostile, new Array(1)]) {
      el.schema = { type: 'object', properties: { field: { type: 'string' } }, required: required as string[] };
      expect(el.validity.customError).to.equal(true);
    }
    expect(calls).to.equal(0);
  });

  it('rejects hostile required descriptors and malformed property snapshots without getters', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    const revokedRequired = Proxy.revocable([] as string[], {});
    revokedRequired.revoke();
    el.schema = {
      type: 'object',
      properties: { field: { type: 'string' } },
      required: revokedRequired.proxy,
    };
    expect(el.validity.customError).to.equal(true);

    const lengthHostile = new Proxy(['field'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('required length denied');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    el.schema = {
      type: 'object',
      properties: { field: { type: 'string' } },
      required: lengthHostile,
    };
    expect(el.schema.required).to.deep.equal([]);

    let requiredGetterCalls = 0;
    const accessorSchema = {
      type: 'object' as const,
      properties: { field: { type: 'string' as const } },
    } as FlatToolParamSchema;
    Object.defineProperty(accessorSchema, 'required', {
      enumerable: true,
      get() {
        requiredGetterCalls += 1;
        return ['field'];
      },
    });
    el.schema = accessorSchema;
    expect(requiredGetterCalls).to.equal(0);
    expect(el.validity.customError).to.equal(true);

    const revokedNested = Proxy.revocable({}, {});
    revokedNested.revoke();
    el.schema = {
      type: 'object',
      properties: {
        field: { type: 'string', nested: revokedNested.proxy } as ToolParamFormProperty,
      },
    };
    expect(el.validity.customError).to.equal(true);
  });

  it('bounds an object with more enumerable fields than the retained-entry ceiling', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    const oversized = Object.fromEntries(
      Array.from({ length: 10_001 }, (_, index) => [`field-${index}`, index]),
    );

    el.value = { oversized };

    expect(el.validity.customError).to.equal(true);
    expect(Object.keys(el.value['oversized'] as object)).to.have.length(10_000);
  });

  it('bounds deeply nested and oversized array values without retaining live input', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    let nested: unknown = 'leaf';
    for (let depth = 0; depth < 20; depth += 1) nested = { next: nested };
    el.value = { nested, oversized: new Array(10_001) };
    expect(Object.isFrozen(el.value)).to.equal(true);
    expect(el.validity.customError).to.equal(true);
  });

  it('keeps the supported prefix for a genuine array-entry limit while reporting the existing limit error', async () => {
    const form = (await fixture(html`
      <form><lr-tool-param-form name="args"></lr-tool-param-form></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-tool-param-form') as LyraToolParamForm;
    const source = Array.from({ length: 10_001 }, (_, index) => index);

    el.value = { source };
    await el.updateComplete;

    const retained = el.value['source'] as number[];
    expect(retained).to.have.length(10_000);
    expect(retained[0]).to.equal(0);
    expect(retained[9_999]).to.equal(9_999);
    expect(el.formError).to.equal('Value must be JSON-serializable.');
    expect(new FormData(form).has('args')).to.equal(false);
  });

  it('rejects accessor and throwing array descriptors without invoking consumer getters', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    let getterCalls = 0;
    const accessorArray: unknown[] = [];
    Object.defineProperty(accessorArray, '0', {
      enumerable: true,
      get() {
        getterCalls += 1;
        return 'unsafe';
      },
    });
    Object.defineProperty(accessorArray, 'length', { value: 1 });

    const indexTrap = new Proxy(['unsafe'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') throw new Error('index descriptor denied');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const lengthTrap = new Proxy(['unsafe'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('length descriptor denied');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });

    el.value = { accessorArray, indexTrap, lengthTrap };
    expect(getterCalls).to.equal(0);
    const retainedAccessorArray = el.value['accessorArray'] as unknown[];
    expect(retainedAccessorArray).to.have.length(1);
    expect(Object.hasOwn(retainedAccessorArray, 0)).to.equal(false);
    expect(Object.hasOwn(el.value, 'lengthTrap')).to.equal(false);
    expect(el.validity.customError).to.equal(true);
  });

  it('fails closed when record or schema descriptor enumeration throws', async () => {
    const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form></lr-tool-param-form>`);
    const descriptorsDenied = new Proxy({}, {
      ownKeys() {
        throw new Error('descriptor enumeration denied');
      },
    });
    el.value = { nested: descriptorsDenied };
    expect(el.validity.customError).to.equal(true);

    el.schema = {
      type: 'object',
      properties: descriptorsDenied,
    } as FlatToolParamSchema;
    await el.updateComplete;
    expect(Object.keys(el.schema.properties)).to.deep.equal([]);
    expect(el.validity.customError).to.equal(true);
  });

  it('reads required arrays through data descriptors only', () => {
    const el = document.createElement('lr-tool-param-form') as LyraToolParamForm;
    let getterCalls = 0;
    const accessorRequired: string[] = [];
    Object.defineProperty(accessorRequired, '0', {
      enumerable: true,
      get() {
        getterCalls += 1;
        return 'field';
      },
    });
    Object.defineProperty(accessorRequired, 'length', { value: 1 });
    el.schema = {
      type: 'object',
      properties: { field: { type: 'string' } },
      required: accessorRequired,
    };
    expect(getterCalls).to.equal(0);
    expect(el.schema.required).to.deep.equal([]);

    const requiredWithIndexTrap = new Proxy(['field'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') throw new Error('required index denied');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    el.schema = {
      type: 'object',
      properties: { field: { type: 'string' } },
      required: requiredWithIndexTrap,
    };
    expect(el.schema.required).to.deep.equal([]);
  });

  it('omits only malformed enum fields while retaining bounded string choices and rendered selects', async () => {
    let accessorCalls = 0;
    const accessorEnum: ToolParamFormProperty = { type: 'string' };
    Object.defineProperty(accessorEnum, 'enum', {
      enumerable: true,
      get() {
        accessorCalls += 1;
        return ['unsafe'];
      },
    });
    const sparseChoices = ['first', , 'third'] as unknown as readonly string[];
    const schema = {
      type: 'object' as const,
      properties: {
        nonArray: { type: 'string' as const, enum: 'impossible' as unknown as readonly string[] },
        nonString: { type: 'string' as const, enum: ['safe', 7] as unknown as readonly string[] },
        accessor: accessorEnum,
        sparse: { type: 'string' as const, enum: sparseChoices },
        bounded: {
          type: 'string' as const,
          enum: Array.from({ length: 501 }, (_, index) => `option-${index}`),
        },
        enabled: { type: 'boolean' as const },
        undefinedEnum: { type: 'string' as const, enum: undefined },
      },
    } as FlatToolParamSchema;
    const el = (await fixture(html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`)) as LyraToolParamForm;
    await el.updateComplete;

    expect(accessorCalls).to.equal(0);
    expect(Object.keys(el.schema.properties)).to.deep.equal(['sparse', 'bounded', 'enabled', 'undefinedEnum']);
    expect(field(el, 'nonArray') === null).to.equal(true);
    expect(field(el, 'nonString') === null).to.equal(true);
    expect(field(el, 'accessor') === null).to.equal(true);
    expect(Array.from(field(el, 'sparse').querySelectorAll('lr-option'), (option) => option.getAttribute('value')))
      .to.deep.equal(['first', 'third']);
    expect(field(el, 'bounded').querySelectorAll('lr-option')).to.have.length(500);
    expect(field(el, 'enabled').querySelector('lr-select')).to.exist;
    expect(Object.hasOwn(el.schema.properties['undefinedEnum']!, 'enum')).to.equal(true);
    expect(el.schema.properties['undefinedEnum']!.enum).to.be.undefined;
    expect(el.formError).to.equal('Schema properties must be a flat object.');
  });
});

describe('lr-tool-param-form hostile enum descriptors', () => {
  it('bounds nested arrays without submitting a truncated parameter tree', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-tool-param-form name="args"></lr-tool-param-form></form>`);
    const el = form.querySelector<LyraToolParamForm>('lr-tool-param-form')!;
    let nested: unknown = 'deep leaf';
    for (let depth = 0; depth < 32; depth++) nested = [nested];
    el.value = { nested };
    await el.updateComplete;
    let retained = el.value['nested'];
    let depth = 0;
    while (Array.isArray(retained)) {
      expect(Object.isFrozen(retained)).to.equal(true);
      depth++;
      retained = retained[0];
    }
    expect(depth).to.be.greaterThan(0).and.lessThan(32);
    expect(retained).to.equal(undefined);
    expect(el.validity.customError).to.equal(true);
    expect(new FormData(form).has('args')).to.equal(false);
    el.value = { nested: ['safe leaf'] };
    await el.updateComplete;
    expect(el.validity.customError).to.equal(false);
    expect(JSON.parse(String(new FormData(form).get('args')))).to.deep.equal({ nested: ['safe leaf'] });
  });

  it('omits unreadable enum fields while keeping safe fields and restoring validity after repair', async () => {
    const el = await fixture<LyraToolParamForm>(html`<lr-tool-param-form></lr-tool-param-form>`);
    const revoked = Proxy.revocable(['unsafe'], {});
    revoked.revoke();
    const deniedLength = new Proxy(['unsafe'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') return undefined;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const invalidLength = new Proxy(['unsafe'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') return { value: -1, writable: true, enumerable: false, configurable: false };
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const deniedIndex = new Proxy(['unsafe'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') throw new Error('enum index descriptor denied');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const deniedProperty = new Proxy({ type: 'string' as const }, {
      ownKeys() { throw new Error('property descriptors denied'); },
    });
    el.schema = {
      type: 'object',
      properties: {
        revoked: { type: 'string', enum: revoked.proxy },
        deniedLength: { type: 'string', enum: deniedLength },
        invalidLength: { type: 'string', enum: invalidLength },
        deniedIndex: { type: 'string', enum: deniedIndex },
        deniedProperty,
        safe: { type: 'string', enum: ['retained'] },
      },
    };
    await el.updateComplete;
    expect(Object.keys(el.schema.properties)).to.deep.equal(['safe']);
    expect(el.validity.customError).to.equal(true);
    expect(field(el, 'safe').querySelectorAll('lr-option').length).to.equal(1);
    el.schema = { type: 'object', properties: { safe: { type: 'string' } } };
    await el.updateComplete;
    expect(el.validity.customError).to.equal(false);
  });
});

describe("lr-tool-param-form contains the composed lr-select's lr-activate", () => {
  const containmentCase = async (key: 'units' | 'notify', selected: string): Promise<void> => {
    const el = (await fixture(
      html`<lr-tool-param-form .schema=${basicSchema}></lr-tool-param-form>`,
    )) as LyraToolParamForm;
    await el.updateComplete;
    const select = field(el, key).querySelector('lr-select') as LyraSelect;
    expect(select.value, `the ${key} control starts on the row this test re-picks`).to.equal(selected);
    select.open = true;
    await select.updateComplete;
    await waitUntil(
      () => select.shadowRoot!.querySelectorAll('[part="option"]').length > 0,
      'expected the composed select to render its rows',
    );
    const row = select.shadowRoot!.querySelector<HTMLElement>(
      `[part="option"][data-value="${selected}"]`,
    );
    expect(row, `the ${key} control renders the already-picked row`).to.exist;

    let escaped = 0;
    let onChild = 0;
    let formInputs = 0;
    const escapedListener = (): void => {
      escaped += 1;
    };
    // Added AFTER the template's own `@lr-activate` binding, on the same node: `stopPropagation()`
    // does not silence a same-node listener, so this proves the child really emitted rather than
    // the assertion passing because nothing fired at all.
    const childListener = (): void => {
      onChild += 1;
    };
    const formListener = (): void => {
      formInputs += 1;
    };
    document.addEventListener('lr-activate', escapedListener);
    select.addEventListener('lr-activate', childListener);
    el.addEventListener('lr-input', formListener);
    try {
      row!.click();
      await el.updateComplete;
    } finally {
      document.removeEventListener('lr-activate', escapedListener);
      select.removeEventListener('lr-activate', childListener);
      el.removeEventListener('lr-input', formListener);
    }

    expect(onChild, `the composed ${key} select did report the repeat pick`).to.equal(1);
    expect(formInputs, 're-picking the row already held moves nothing on the form').to.equal(0);
    expect(
      escaped,
      "this form's documented surface is lr-input/lr-submit; the child's raw event never escapes",
    ).to.equal(0);
  };

  it('swallows it from the enum select, like lr-input/lr-change/lr-show/lr-hide', async () => {
    await containmentCase('units', 'celsius');
  });

  it('swallows it from the boolean select, like lr-input/lr-change/lr-show/lr-hide', async () => {
    await containmentCase('notify', '');
  });
});

describe('lr-tool-param-form localized numeric drafts and nested control containment', () => {
  async function typeNumericDraft(
    el: LyraToolParamForm,
    control: LyraNumberInput,
    text: string,
  ): Promise<void> {
    await control.updateComplete;
    const native = control.input!;
    native.value = text;
    native.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      composed: true,
      inputType: 'insertText',
      data: text,
    }));
    await el.updateComplete;
    await control.updateComplete;
  }

  it('preserves partial localized number drafts while typing -2, 1.8 from 1.5, and 1,000 in en locale', async () => {
    const schema: FlatToolParamSchema = {
      type: 'object',
      properties: {
        days: { type: 'integer', default: 3 },
        amount: { type: 'number' },
      },
    };
    const el = await fixture<LyraToolParamForm>(html`
      <lr-tool-param-form locale="en" .schema=${schema} .value=${{ amount: 1.5 }}></lr-tool-param-form>
    `);
    const daysControl = field(el, 'days').querySelector<LyraNumberInput>('lr-number-input')!;
    const amountControl = field(el, 'amount').querySelector<LyraNumberInput>('lr-number-input')!;

    await typeNumericDraft(el, daysControl, '-');
    expect(daysControl.input!.value).to.equal('-');
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.badInput).to.equal(true);
    expect(el.errors['days']).to.equal('Must be a whole number.');

    await typeNumericDraft(el, daysControl, '-2');
    expect(daysControl.input!.value).to.equal('-2');
    expect(el.effectiveValue['days']).to.equal(-2);
    expect(el.checkValidity()).to.equal(true);
    expect(el.validity.badInput).to.equal(false);

    await typeNumericDraft(el, amountControl, '1.');
    expect(amountControl.input!.value).to.equal('1.');
    await typeNumericDraft(el, amountControl, '1.8');
    expect(amountControl.input!.value).to.equal('1.8');
    expect(el.effectiveValue['amount']).to.equal(1.8);
    expect(el.checkValidity()).to.equal(true);

    for (const partial of ['1', '1,', '1,0', '1,00']) {
      await typeNumericDraft(el, amountControl, partial);
      expect(amountControl.input!.value).to.equal(partial);
    }
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.badInput).to.equal(true);

    await typeNumericDraft(el, amountControl, '1,000');
    expect(amountControl.input!.value).to.equal('1,000');
    expect(el.effectiveValue['amount']).to.equal(1000);
    expect(el.checkValidity()).to.equal(true);
    expect(el.validity.badInput).to.equal(false);
  });

  it('reports badInput and localized numeric errors for unparseable text in optional and required numeric fields', async () => {
    const cases: readonly {
      readonly type: 'number' | 'integer';
      readonly required: boolean;
      readonly expected: string;
    }[] = [
      { type: 'number', required: false, expected: 'Must be a finite number.' },
      { type: 'number', required: true, expected: 'Must be a finite number.' },
      { type: 'integer', required: false, expected: 'Must be a whole number.' },
      { type: 'integer', required: true, expected: 'Must be a whole number.' },
    ];
    for (const entry of cases) {
      const schema: FlatToolParamSchema = {
        type: 'object',
        properties: { amount: { type: entry.type } },
        ...(entry.required ? { required: ['amount'] } : {}),
      };
      const el = await fixture<LyraToolParamForm>(html`
        <lr-tool-param-form locale="en" .schema=${schema}></lr-tool-param-form>
      `);
      const control = field(el, 'amount').querySelector<LyraNumberInput>('lr-number-input')!;
      await typeNumericDraft(el, control, 'abc');
      expect(control.input!.value, `${entry.type}/${entry.required}`).to.equal('abc');
      expect(el.checkValidity(), `${entry.type}/${entry.required}`).to.equal(false);
      expect(el.validity.badInput, `${entry.type}/${entry.required}`).to.equal(true);
      expect(el.errors['amount'], `${entry.type}/${entry.required}`).to.equal(entry.expected);

      // An assignment that leaves the field unchanged (a host echo) keeps the draft.
      el.value = {};
      await el.updateComplete;
      await control.updateComplete;
      expect(control.input!.value).to.equal('abc');
      expect(el.validity.badInput).to.equal(true);

      el.value = { amount: 2 };
      await el.updateComplete;
      await control.updateComplete;
      expect(control.input!.value).to.equal('2');
      expect(el.validity.badInput).to.equal(false);
    }
  });

  it('replaces a numeric draft when an assignment restores the schema default', async () => {
    const schema: FlatToolParamSchema = {
      type: 'object',
      properties: { days: { type: 'integer', default: 3 } },
    };
    for (const draft of ['-', '']) {
      const el = await fixture<LyraToolParamForm>(html`
        <lr-tool-param-form locale="en" .schema=${schema}></lr-tool-param-form>
      `);
      const control = field(el, 'days').querySelector<LyraNumberInput>('lr-number-input')!;
      await typeNumericDraft(el, control, draft);
      expect(control.input!.value, `"${draft}" typed`).to.equal(draft);

      // The field is still cleared by this echo, so the draft stays.
      el.value = { days: undefined };
      await el.updateComplete;
      await control.updateComplete;
      expect(control.input!.value, `"${draft}" echoed`).to.equal(draft);

      el.value = {};
      await el.updateComplete;
      await control.updateComplete;
      expect(el.effectiveValue['days'], `"${draft}" effective`).to.equal(3);
      expect(control.input!.value, `"${draft}" replaced`).to.equal('3');
      expect(el.validity.badInput, `"${draft}" badInput`).to.equal(false);
      expect(el.checkValidity(), `"${draft}" valid`).to.equal(true);
    }
  });

  it('drops numeric drafts when the assigned value cannot be retained', async () => {
    const schema: FlatToolParamSchema = {
      type: 'object',
      properties: { days: { type: 'integer', default: 3 }, amount: { type: 'number' } },
    };
    const el = await fixture<LyraToolParamForm>(html`
      <lr-tool-param-form locale="en" .schema=${schema}></lr-tool-param-form>
    `);
    const days = field(el, 'days').querySelector<LyraNumberInput>('lr-number-input')!;
    const amount = field(el, 'amount').querySelector<LyraNumberInput>('lr-number-input')!;
    await typeNumericDraft(el, days, '-');
    await typeNumericDraft(el, amount, 'abc');
    expect(el.validity.badInput).to.equal(true);

    el.value = { callback: () => undefined };
    await el.updateComplete;
    await Promise.all([days.updateComplete, amount.updateComplete]);
    expect(el.formError).to.not.equal('');
    expect([days.input!.value, amount.input!.value]).to.deep.equal(['', '']);

    el.value = {};
    await el.updateComplete;
    await Promise.all([days.updateComplete, amount.updateComplete]);
    expect([days.input!.value, amount.input!.value]).to.deep.equal(['3', '']);
    expect(el.validity.badInput).to.equal(false);
    expect(el.checkValidity()).to.equal(true);
  });

  it('contains lr-change-request from nested number inputs so document listeners cannot veto commits', async () => {
    const schema: FlatToolParamSchema = {
      type: 'object',
      properties: { count: { type: 'integer', default: 3 } },
    };
    const el = await fixture<LyraToolParamForm>(html`
      <lr-tool-param-form locale="en" .schema=${schema}></lr-tool-param-form>
    `);
    const control = field(el, 'count').querySelector<LyraNumberInput>('lr-number-input')!;
    await control.updateComplete;

    let escapedRequests = 0;
    const vetoListener = (event: Event): void => {
      escapedRequests += 1;
      event.preventDefault();
    };
    document.addEventListener('lr-change-request', vetoListener);
    try {
      const increment = control.shadowRoot!.querySelector<HTMLButtonElement>('[part~="stepper-increment"]')!;
      increment.click();
      await el.updateComplete;
      await control.updateComplete;
      expect(escapedRequests).to.equal(0);
      expect(control.value).to.equal('4');
      expect(el.effectiveValue['count']).to.equal(4);

      await typeNumericDraft(el, control, '7');
      control.input!.dispatchEvent(new Event('change', { bubbles: true }));
      await el.updateComplete;
      await control.updateComplete;
      expect(escapedRequests).to.equal(0);
      expect(control.value).to.equal('7');
      expect(el.effectiveValue['count']).to.equal(7);
    } finally {
      document.removeEventListener('lr-change-request', vetoListener);
    }
  });
});
