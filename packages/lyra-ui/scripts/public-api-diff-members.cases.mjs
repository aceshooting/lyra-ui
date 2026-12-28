import assert from 'node:assert/strict';
import test from 'node:test';
import { memberEntry, reachableSnapshot, typeSnapshot } from './public-api-diff-snapshot-fixtures.mjs';
import { diffPublicApi, minimumRequiredBump, normalizePublicApi } from './public-api-diff.mjs';

function callableFixture(options, { extra = '', parameters = undefined, result = 'void', metadata = {} } = {}) {
  const args = parameters ?? [{ name: 'options', type: { text: options }, optional: true }];
  return {
    packageJson: { name: '@aceshooting/lyra-ui', version: '1.0.0', exports: {
      '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' },
    } },
    manifest: { modules: [{ path: 'sample.js', declarations: [{ kind: 'class', name: 'Sample',
      customElement: true, tagName: 'lr-sample', members: [{ kind: 'method', name: 'open',
        parameters: args, return: { type: { text: result } }, ...metadata,
      }],
    }] }] },
    declarations: { named: `export class Sample { open(options?: ${options}): ${result}; ${extra} }` },
  };
}

function accessorFixture(members, { kind = 'interface', generic = '', exported = true, support = '' } = {}) {
  return {
    packageJson: { name: '@aceshooting/lyra-ui', version: '1.0.0', exports: {
      '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' },
      './fields.js': { types: './dist/fields.d.ts', default: './dist/fields.js' },
    } },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/lyra.d.ts': "export * from './fields.js';",
        'dist/fields.d.ts': `${support}
          ${exported ? 'export ' : ''}${kind} Field${generic} { ${members} }
          export interface Consumer { field: Field; }
          export declare function createField(): Field;`,
      },
      packageFiles: ['dist/lyra.d.ts', 'dist/lyra.js', 'dist/fields.d.ts', 'dist/fields.js'],
    },
  };
}

function accessorChanges(before, after, options) {
  return diffPublicApi(normalizePublicApi(accessorFixture(before, options)),
    normalizePublicApi(accessorFixture(after, options)));
}

test('a property and a typed accessor pair are interchangeable in an interface but not in a class', () => {
  for (const [kind, bump] of [['interface', 'none'], ['declare class', 'major']]) {
    for (const [property, accessors] of [
      ['value: string;', 'get value(): string; set value(next: string);'],
      ['readonly value: string;', 'get value(): string;'],
    ]) {
      assert.equal(minimumRequiredBump(accessorChanges(property, accessors, { kind })), bump);
      assert.equal(minimumRequiredBump(accessorChanges(accessors, property, { kind })), bump);
    }
  }
});

test('asymmetric setter widening is minor through named, subpath and dependency contracts', () => {
  for (const before of ['defaultValue: string;', 'get defaultValue(): string; set defaultValue(value: string);']) {
    const changes = accessorChanges(before, 'get defaultValue(): string; set defaultValue(value: string | null);');
    assert.equal(minimumRequiredBump(changes), 'minor');
    for (const id of [
      'named-export:Field:property:defaultValue:type',
      'subpath-export:./fields.js:Field:contract',
      'named-export:Consumer:dependencies',
      'named-export:createField:dependencies',
      'subpath-export:./fields.js:createField:dependencies',
    ]) assert.ok(changes.some((change) => change.id === id && change.bump === 'minor'), id);
    assert.equal(changes.some((change) => change.bump === 'major'), false);
  }
});

test('accessor compatibility remains bounded by canonical interface generic parameters', () => {
  const before = normalizePublicApi(accessorFixture('value: T;', { generic: '<T extends string = string>' }));
  const after = normalizePublicApi(accessorFixture('get value(): U; set value(next: U | null);', {
    generic: '<U extends string = string>',
  }));
  assert.equal(minimumRequiredBump(diffPublicApi(before, after)), 'minor');
  for (const generic of ['<T extends number = number>', "<T extends string = 'fixed'>"]) {
    const changed = normalizePublicApi(accessorFixture('get value(): T; set value(next: T | null);', { generic }));
    assert.equal(minimumRequiredBump(diffPublicApi(before, changed)), 'major');
  }
});

test('changed accessor reads, narrowed writes and removed access remain breaking', () => {
  for (const [before, after] of [
    ['value: string;', 'get value(): string | null; set value(next: string | null);'],
    ['get value(): string; set value(next: string | null);', 'value: string | null;'],
    ['get value(): string; set value(next: string | null);', 'value: string;'],
    ['value: string;', "get value(): string; set value(next: 'fixed');"],
    ['value: string;', 'get value(): string;'],
    ['value: string;', 'set value(next: string);'],
    ['get value(): string; set value(next: string);', 'set value(next: string);'],
    ['get value(): string; set value(next: string);', 'get value(): string;'],
    ['get value(): string;', 'get value(): string | null;'],
    ['get value(): string;', 'readonly value?: string;'],
    ['get value(): string; set value(next: string);', 'value?: string;'],
    ['get value(): () => string | undefined;', 'readonly value?: () => string;'],
    ['set value(next: string | null);', 'set value(next: string);'],
    ['value?: string;', 'get value(): string; set value(next: string);'],
  ]) {
    const changes = accessorChanges(before, after);
    assert.equal(minimumRequiredBump(changes), 'major', `${before} -> ${after}`);
    assert.ok(changes.some((change) => change.id === 'named-export:Consumer:dependencies' && change.bump === 'major'));
  }
});

test('adding explicitly typed read or write access remains additive', () => {
  for (const [before, after] of [
    ['get value(): string;', 'get value(): string; set value(next: string | null);'],
    ['set value(next: string);', 'get value(): string; set value(next: string);'],
    ['set value(next: string);', 'set value(next: string | null);'],
  ]) assert.equal(minimumRequiredBump(accessorChanges(before, after)), 'minor');
});

test('accessor order and setter parameter spelling do not affect the property contract', () => {
  assert.deepEqual(accessorChanges('get value(): string; set value(next: string | null);',
    'set value(replacement: null | string); get value(): string;'), []);
});

test('accessor writes do not assume covariance of generic callback inputs', () => {
  assert.equal(minimumRequiredBump(accessorChanges(
    "get value(): string; set value(next: Sink<'a'>);",
    "get value(): string; set value(next: Sink<'a' | 'b'>);",
    { support: 'type Sink<T> = (value: T) => void;' })), 'major');
});

test('unexported accessor contracts are classified through their reachable declarations', () => {
  const options = { exported: false };
  for (const [after, bump] of [
    ['get value(): string; set value(next: string | null);', 'minor'],
    ['get value(): number; set value(next: string | null);', 'major'],
    ['get value(): string;', 'major'],
  ]) {
    const changes = accessorChanges('value: string;', after, options);
    assert.equal(minimumRequiredBump(changes), bump);
    assert.ok(changes.some((change) => change.id === 'named-export:Consumer:dependencies' && change.bump === bump));
  }
});

test('class accessor grouping preserves static sides, visibility and unrelated members', () => {
  const options = { kind: 'declare class' };
  assert.equal(minimumRequiredBump(accessorChanges(
    'protected get value(): string; protected set value(next: string);',
    'protected get value(): string; protected set value(next: string | null);', options)), 'minor');
  assert.equal(minimumRequiredBump(accessorChanges(
    'static value: string; value: number;',
    'static get value(): string; static set value(next: string | null); value: number;', options)), 'minor');
  for (const [before, after] of [
    ['value: string;', 'static get value(): string; static set value(next: string | null);'],
    ['value: string;', 'protected get value(): string; protected set value(next: string | null);'],
    ['value: string;', 'get value(): string; private set value(next: string | null);'],
    ['value: string;', 'get value(): string; protected set value(next: string | null);'],
    ['value: string; keep: number;', 'get value(): string; set value(next: string | null);'],
  ]) assert.equal(minimumRequiredBump(accessorChanges(before, after, options)), 'major');
});

test('static property presence cannot collide with an instance property static flag', () => {
  for (const members of [
    'static value: string; value: number;',
    'static get value(): string; static set value(next: string | null); value: number;',
  ]) {
    const { entries } = normalizePublicApi(accessorFixture(members, { kind: 'declare class' }));
    const presence = entries['named-export:Field:static-property:value'];
    const instanceFlag = entries['named-export:Field:property:value:static'];
    assert.equal(presence.semantic, 'presence');
    assert.equal(presence.value, true);
    assert.equal(instanceFlag.semantic, 'static');
    assert.equal(instanceFlag.value, false);
    assert.equal(entries['named-export:Field:static-property:value:static'].value, true);
  }
});

test('unsupported static and instance accessors retain separate conservative contracts', () => {
  const options = { kind: 'declare class' };
  const before = "static get ['value'](): string; get ['value'](): number;";
  const after = "static get ['value'](): string | null; get ['value'](): number;";
  const { entries } = normalizePublicApi(accessorFixture(before, options));
  assert.equal(entries['named-export:Field:static-unsupported-accessor:value'].semantic, 'presence');
  assert.equal(entries['named-export:Field:static-unsupported-accessor:value:static'].value, true);
  assert.equal(entries['named-export:Field:unsupported-accessor:value:static'].semantic, 'static');
  assert.equal(entries['named-export:Field:unsupported-accessor:value:static'].value, false);
  assert.equal(minimumRequiredBump(accessorChanges(before, after, options)), 'major');
  assert.deepEqual(accessorChanges(before,
    "get ['value'](): number; static get ['value'](): string;", options), []);
});

test('unsupported computed, ambiguous and untyped accessor shapes remain conservative', () => {
  for (const [before, after] of [
    ["['value']: string;", "get ['value'](): string; set ['value'](next: string | null);"],
    ['value: string;', 'get value(); set value(next: string | null);'],
    ['value: string;', 'get value(): string; set value(next);'],
    ['value: string;', 'get value(): string; get value(): string; set value(next: string | null);'],
    ['value: string;', 'value: string; get value(): string; set value(next: string | null);'],
  ]) assert.equal(minimumRequiredBump(accessorChanges(before, after)), 'major');
});

test('recognizes optional method option additions in CEM and reachable declaration contracts', () => {
  const changes = diffPublicApi(
    normalizePublicApi(callableFixture('{ target?: HTMLElement }')),
    normalizePublicApi(callableFixture('{ target?: HTMLElement; boundary?: Element }')),
  );
  assert.equal(minimumRequiredBump(changes), 'minor');
  assert.equal(changes.some((change) => change.bump === 'major'), false);
});

test('retains method narrowing, required options, return, defaults and metadata breaks', () => {
  const original = normalizePublicApi(callableFixture('{ target?: HTMLElement }'));
  for (const next of [
    callableFixture('{ target?: HTMLButtonElement }'),
    callableFixture('{ target: HTMLElement }'),
    callableFixture('{ target?: HTMLElement; boundary: Element }'),
    callableFixture('{ target?: HTMLElement; boundary?: Element }', { result: 'string' }),
    callableFixture('{ target?: HTMLElement; boundary?: Element }', { result: 'void | string' }),
    callableFixture('{ target?: HTMLElement; boundary?: Element }', { metadata: { reflects: true } }),
    callableFixture('{ target?: HTMLElement; boundary?: Element }', { parameters: [
      { name: 'options', type: { text: '{ target?: HTMLElement; boundary?: Element }' }, optional: true, default: '{}' },
    ] }),
    callableFixture('{ target?: HTMLElement; boundary?: Element }', { parameters: [
      { name: 'options', type: { text: '{ target?: HTMLElement; boundary?: Element }' } },
    ] }),
  ]) assert.equal(minimumRequiredBump(diffPublicApi(original, normalizePublicApi(next))), 'major');
});

function exportedFunctionFixture(signatures) {
  return normalizePublicApi({
    packageJson: { name: '@aceshooting/lyra-ui', version: '1.0.0', exports: {
      '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' },
      './sample.js': { types: './dist/sample.d.ts', default: './dist/sample.js' },
    } },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/lyra.d.ts': "export { project } from './sample.js';",
        'dist/sample.d.ts': signatures,
      },
      packageFiles: ['dist/lyra.d.ts', 'dist/lyra.js', 'dist/sample.d.ts', 'dist/sample.js'],
    },
  });
}

test('a property inherited from a plain interface keeps its effective public contract', () => {
  const sample = (source) => normalizePublicApi({
    packageJson: { name: '@aceshooting/lyra-ui', version: '1.0.0', exports: {
      '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' },
    } },
    manifest: { modules: [] },
    declarations: { files: { 'dist/lyra.d.ts': source }, packageFiles: ['dist/lyra.d.ts', 'dist/lyra.js'] },
  });
  const original = sample('export interface Preset { readonly start?: string; }');
  const compare = (parent) => diffPublicApi(original, sample(`interface Bounds { ${parent} } export interface Preset extends Bounds {}`));
  assert.equal(minimumRequiredBump(compare('readonly start?: string;')), 'minor');
  for (const changed of ['', 'readonly start?: number;', 'readonly start: string;']) {
    assert.equal(minimumRequiredBump(compare(changed)), 'major');
  }
});

test('callback alias trailing optional arguments preserve consumers and implementations', () => {
  const before = typeSnapshot('(value:number)=>string');
  const compare = (next) => minimumRequiredBump(diffPublicApi(before, typeSnapshot(next)));
  assert.equal(compare("(value:number,role?:'min'|'max')=>string"), 'minor');
  for (const next of [
    '(value:number,role:string)=>string', '(value:1,role?:string)=>string',
    '(value:number,role?:string)=>string|null', '(value:number,...roles:string[])=>string',
  ]) assert.equal(compare(next), 'major');
});

test('exported function optional parameters remain additive through root and subpath contracts', () => {
  const before = exportedFunctionFixture('export declare function project(values: readonly unknown[], active?: string | null): string[];');
  const after = exportedFunctionFixture('export declare function project(values: readonly unknown[], active?: string | null, limit?: number): string[];');
  const changes = diffPublicApi(before, after);
  assert.equal(minimumRequiredBump(changes), 'minor');
  assert.ok(changes.some((change) => change.id.startsWith('named-export:project:overload:')));
  assert.ok(changes.some((change) => change.id === 'subpath-export:./sample.js:project:contract'));
});

test('exported function matching retains required parameters, narrowing, returns and generic breaks', () => {
  const before = exportedFunctionFixture('export declare function project(value: string, active?: string | null): string[];');
  for (const signature of [
    'export declare function project(value: string, active: string | null, limit: number): string[];',
    "export declare function project(value: 'fixed', active?: string | null, limit?: number): string[];",
    'export declare function project(value: string, active?: string | null, limit?: number): readonly string[];',
    'export declare function project(value: string): string[];',
  ]) assert.equal(minimumRequiredBump(diffPublicApi(before, exportedFunctionFixture(signature))), 'major');
  const generic = exportedFunctionFixture("export declare function project<T extends string = 'a'>(value: T): T;");
  for (const signature of [
    "export declare function project<T extends string = 'b'>(value: T, limit?: number): T;",
    'export declare function project<T extends number = 1>(value: T, limit?: number): T;',
  ]) assert.equal(minimumRequiredBump(diffPublicApi(generic, exportedFunctionFixture(signature))), 'major');
});

test('exported function overload matching remains one-to-one and does not hide removals', () => {
  const before = exportedFunctionFixture('export declare function project(value: string): void; export declare function project(value: number): void;');
  const widened = exportedFunctionFixture('export declare function project(value: string, limit?: number): void; export declare function project(value: number, limit?: number): void;');
  assert.equal(minimumRequiredBump(diffPublicApi(before, widened)), 'minor');
  for (const signature of [
    'export declare function project(value: string | number, limit?: number): void;',
    'export declare function project(value: string, limit?: number): void;',
    'export declare function project(value: string, limit?: number): void; export declare function project(value: 1, limit?: number): void;',
  ]) assert.equal(minimumRequiredBump(diffPublicApi(before, exportedFunctionFixture(signature))), 'major');
});

test('matches method overloads individually without concealing a removed or narrowed overload', () => {
  const fixture = (methods) => ({
    packageJson: { name: '@aceshooting/lyra-ui', version: '1.0.0', exports: {
      '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' },
    } },
    manifest: { modules: [] },
    declarations: { named: `export class Sample { ${methods} }` },
  });
  const old = normalizePublicApi(fixture('open(value: string): void; open(value: number): void;'));
  const added = normalizePublicApi(fixture('open(value: string): void; open(value: number): void; open(value: boolean): void;'));
  assert.equal(minimumRequiredBump(diffPublicApi(old, added)), 'minor');
  const removed = normalizePublicApi(fixture('open(value: string | number): void;'));
  assert.equal(minimumRequiredBump(diffPublicApi(old, removed)), 'major');
  const narrowed = normalizePublicApi(fixture('open(value: string): void; open(value: 1): void;'));
  assert.equal(minimumRequiredBump(diffPublicApi(old, narrowed)), 'major');
});

test('accepts optional positional parameters but rejects parameter and method removals', () => {
  const fixture = (parameters, signature) => {
    const input = callableFixture('string', { parameters });
    input.declarations.named = `export class Sample { ${signature} }`;
    return normalizePublicApi(input);
  };
  const value = { name: 'value', type: { text: 'string' } };
  const boundary = { name: 'boundary', type: { text: 'Element' }, optional: true };
  const before = fixture([value], 'open(value: string): void;');
  assert.equal(minimumRequiredBump(diffPublicApi(before,
    fixture([value, boundary], 'open(value: string, boundary?: Element): void;'))), 'minor');
  assert.equal(minimumRequiredBump(diffPublicApi(before,
    fixture([], 'open(): void;'))), 'major');
  const removed = callableFixture('string');
  removed.manifest.modules[0].declarations[0].members = [];
  removed.declarations.named = 'export class Sample {}';
  assert.equal(minimumRequiredBump(diffPublicApi(before, normalizePublicApi(removed))), 'major');
});

test('does not erase method generic constraints or defaults when matching signatures', () => {
  const fixture = (generic) => normalizePublicApi({
    packageJson: { name: '@aceshooting/lyra-ui', version: '1.0.0', exports: {
      '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' },
    } }, manifest: { modules: [] },
    declarations: { named: `export class Sample { open<${generic}>(value: T): void; }` },
  });
  const before = fixture("T extends string = 'a'");
  for (const generic of ["T extends string = 'b'", 'T extends number = 1']) {
    assert.equal(minimumRequiredBump(diffPublicApi(before, fixture(generic))), 'major');
  }
});

test('does not assume covariance of generic callback parameters', () => {
  const fixture = (type) => {
    const input = callableFixture(type, { parameters: [{ name: 'callback', type: { text: type } }] });
    input.declarations.named = `type Sink<T> = (value: T) => void; export class Sample { open(callback: ${type}): void; }`;
    return normalizePublicApi(input);
  };
  assert.equal(minimumRequiredBump(diffPublicApi(fixture("Sink<'a'>"), fixture("Sink<'a' | 'b'>"))), 'major');
});

test('keeps required-to-rest parameter changes breaking', () => {
  const fixture = (parameter) => normalizePublicApi({
    packageJson: { name: '@aceshooting/lyra-ui', version: '1.0.0', exports: {
      '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' },
    } }, manifest: { modules: [] },
    declarations: { named: `export class Sample { open(${parameter}): void; }` },
  });
  assert.equal(minimumRequiredBump(diffPublicApi(fixture('value: string'), fixture('...value: string[]'))), 'major');
});

test('rechecks reachable contracts when snapshots change between comparisons', () => {
  const before = reachableSnapshot('before', { edgeCount: 1, reachable: { 'mod#Row': 'c1' } }, {
    c1: { 'mod#Row:member:a': memberEntry('string') },
  });
  const after = reachableSnapshot('after', { edgeCount: 1, reachable: { 'mod#Row': 'c2' } }, {
    c2: { 'mod#Row:member:a': memberEntry('string'), 'mod#Row:member:b': memberEntry('number') },
  });
  assert.equal(minimumRequiredBump(diffPublicApi(before, after)), 'minor');
  delete after.contracts.c2['mod#Row:member:a'];
  assert.equal(minimumRequiredBump(diffPublicApi(before, after)), 'major');
});
