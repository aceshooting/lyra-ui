import assert from 'node:assert/strict';
import test from 'node:test';
import { diffPublicApi, minimumRequiredBump, normalizePublicApi } from './public-api-diff.mjs';

function inheritedMethodFixture(ownMembers, baseMembers = 'disconnectedCallback(): void;', middleMembers = '') {
  return {
    packageJson: {
      name: '@aceshooting/lyra-ui', version: '1.0.0',
      exports: { './sample.js': './dist/sample.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/base.d.ts': `export declare class Base<T> { ${baseMembers} }`,
        'dist/sample.d.ts': `import { Base as Parent } from './base.js';
          declare class Middle extends Parent<string> { ${middleMembers} }
          export declare class Sample extends Middle { ${ownMembers} }
          export type Props = Partial<Sample>;`,
      },
      packageFiles: ['dist/base.d.ts', 'dist/sample.d.ts', 'dist/sample.js'],
    },
  };
}

test('identical inherited method overrides do not add API or change reachable contracts', () => {
  const baseMembers = 'connectedCallback(): void; disconnectedCallback(): void;';
  const before = normalizePublicApi(inheritedMethodFixture('private pendingFrame;', baseMembers));
  const after = normalizePublicApi(inheritedMethodFixture(
    'private pendingFrame; private cancelFrame; disconnectedCallback(): void;', baseMembers,
  ));
  assert.deepEqual(diffPublicApi(before, after), []);
  assert.deepEqual(diffPublicApi(after, before), []);
});

test('inherited method normalization retains new methods and changed signatures', () => {
  for (const ownMembers of [
    'newMethod(): void;',
    'disconnectedCallback(reason: string): void;',
    'disconnectedCallback(): string;',
    'protected disconnectedCallback(): void;',
    'static disconnectedCallback(): void;',
    'disconnectedCallback(): void; disconnectedCallback(reason: string): void;',
  ]) {
    const before = normalizePublicApi(inheritedMethodFixture(''));
    const after = normalizePublicApi(inheritedMethodFixture(ownMembers));
    assert.ok(diffPublicApi(before, after).length > 0, ownMembers);
  }
});

test('an intervening declaration blocks matching a more distant ancestor method', () => {
  const before = normalizePublicApi(inheritedMethodFixture('', 'disconnectedCallback(): void;',
    'protected disconnectedCallback(): void;'));
  const after = normalizePublicApi(inheritedMethodFixture('disconnectedCallback(): void;',
    'disconnectedCallback(): void;', 'protected disconnectedCallback(): void;'));
  assert.ok(diffPublicApi(before, after).length > 0);
});

test('method normalization does not equate unresolved scoped types or generic parameters', () => {
  const fixture = (own) => {
    const input = inheritedMethodFixture(own, 'read(): T;');
    input.declarations.files['dist/sample.d.ts'] += "\ntype T = 'narrow';";
    return normalizePublicApi(input);
  };
  const before = fixture('');
  const after = fixture('read(): T;');
  assert.ok(diffPublicApi(before, after).length > 0);
});

test('changed overrides retain breaking signature and visibility classification', () => {
  const before = normalizePublicApi(inheritedMethodFixture('disconnectedCallback(): void;'));
  for (const ownMembers of [
    'disconnectedCallback(reason: string): void;',
    'disconnectedCallback(): string;',
    'protected disconnectedCallback(): void;',
  ]) {
    const after = normalizePublicApi(inheritedMethodFixture(ownMembers));
    assert.equal(minimumRequiredBump(diffPublicApi(before, after)), 'major', ownMembers);
  }
});

test('base method changes remain breaking through an unchanged explicit override', () => {
  const before = normalizePublicApi(inheritedMethodFixture('disconnectedCallback(): void;'));
  const after = normalizePublicApi(inheritedMethodFixture('disconnectedCallback(): void;',
    'disconnectedCallback(reason: string): void;'));
  assert.equal(minimumRequiredBump(diffPublicApi(before, after)), 'major');
});

test('inherited overload groups compare as a whole and retain removals', () => {
  const overloads = 'read(): string; read(index: number): string;';
  const before = normalizePublicApi(inheritedMethodFixture('', overloads));
  const identical = normalizePublicApi(inheritedMethodFixture(overloads, overloads));
  assert.deepEqual(diffPublicApi(before, identical), []);
  const narrowed = normalizePublicApi(inheritedMethodFixture('read(): string;', overloads));
  assert.equal(minimumRequiredBump(diffPublicApi(before, narrowed)), 'major');
});

function forwardingMethodFixture(own = '', base = "requestUpdate(...args: Parameters<External['requestUpdate']>): void;", parent = 'Base') {
  return {
    packageJson: { name: 'sample', version: '1.0.0', exports: { './sample.js': './dist/sample.js' } },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/base.d.ts': `export declare class Base { ${base} }`,
        'dist/sample.d.ts': `import { Base as Parent } from './base.js';
          export declare class Sample extends ${parent === 'Base' ? 'Parent' : parent} { ${own} }
          export type Props = Partial<Sample>;`,
      },
      packageFiles: ['dist/base.d.ts', 'dist/sample.d.ts', 'dist/sample.js'],
    },
  };
}

test('exact inherited parameter forwarding does not add a public API', () => {
  const before = normalizePublicApi(forwardingMethodFixture());
  const after = normalizePublicApi(forwardingMethodFixture(
    "requestUpdate(...args: Parameters<Parent['requestUpdate']>): void;",
  ));
  assert.equal(minimumRequiredBump(diffPublicApi(before, after)), 'none');
  assert.equal(minimumRequiredBump(diffPublicApi(after, before)), 'none');
});

test('parameter forwarding accepts a generic base only when its method is independent of type arguments', () => {
  const input = (own) => {
    const result = forwardingMethodFixture(own);
    result.declarations.files['dist/base.d.ts'] = result.declarations.files['dist/base.d.ts']
      .replace('class Base', 'class Base<Events = Record<string, Event>>');
    result.declarations.files['dist/sample.d.ts'] = result.declarations.files['dist/sample.d.ts']
      .replace('extends Parent', 'extends Parent<{ change: Event }>');
    return normalizePublicApi(result);
  };
  const before = input('');
  const after = input("requestUpdate(...args: Parameters<Parent['requestUpdate']>): void;");
  assert.equal(minimumRequiredBump(diffPublicApi(before, after)), 'none');
  assert.equal(minimumRequiredBump(diffPublicApi(after, before)), 'none');
});

test('forwarded primitive signatures retain inherited changes and removals', () => {
  const forwarding = "requestUpdate(...args: Parameters<Parent['requestUpdate']>): void;";
  const normalize = (own, base) => normalizePublicApi(forwardingMethodFixture(own, base));
  const before = normalize('', 'requestUpdate(value?: string): void;');
  const after = normalize(forwarding, 'requestUpdate(value?: string): void;');
  assert.equal(minimumRequiredBump(diffPublicApi(before, after)), 'none');
  assert.equal(minimumRequiredBump(diffPublicApi(after, before)), 'none');
  assert.equal(minimumRequiredBump(diffPublicApi(after,
    normalize(forwarding, 'requestUpdate(value: number): void;'))), 'major');
  assert.equal(minimumRequiredBump(diffPublicApi(after, normalize('', ''))), 'major');
});

test('parameter forwarding retains changed signatures and unsupported inherited shapes', () => {
  const forwarding = "requestUpdate(...args: Parameters<Parent['requestUpdate']>): void;";
  const cases = [
    { own: forwarding.replace('): void', '): string') },
    { own: `protected ${forwarding}` },
    { own: `static ${forwarding}` },
    { own: forwarding.replace("['requestUpdate']", "['other']") },
    { own: forwarding.replace('...args:', 'args:') },
    { own: forwarding, base: 'requestUpdate<T>(value: T): void;' },
    { own: forwarding, base: 'requestUpdate(): void; requestUpdate(value: string): void;' },
    { own: forwarding, base: 'protected requestUpdate(value: string): void;' },
    { own: forwarding, base: 'static requestUpdate(value: string): void;' },
    { own: forwarding, base: 'requestUpdate(this: Base, value: string): void;' },
    { own: forwarding, base: 'requestUpdate(value: this): void;' },
    { own: forwarding, base: 'requestUpdate(value: typeof this): void;' },
    { own: forwarding, base: 'requestUpdate(value: Array<T>): void;', generic: true },
    { own: forwarding.replace('requestUpdate(', 'requestUpdate<T>(') },
    { own: forwarding.replace('requestUpdate(', 'requestUpdate?(') },
    { own: `${forwarding} requestUpdate(value: string): void;` },
    { own: forwarding, base: 'requestUpdate(value: string): string;' },
    { own: forwarding, tail: 'type Parameters<T> = [boolean];' },
    { own: forwarding, base: 'requestUpdate(value: T): void;', generic: true },
  ];
  for (const entry of cases) {
    const input = (own) => {
      const result = forwardingMethodFixture(own, entry.base);
      if (entry.tail) result.declarations.files['dist/sample.d.ts'] += entry.tail;
      if (entry.generic) {
        result.declarations.files['dist/base.d.ts'] = result.declarations.files['dist/base.d.ts'].replace('class Base', 'class Base<T>');
        result.declarations.files['dist/sample.d.ts'] = result.declarations.files['dist/sample.d.ts'].replace('extends Parent', 'extends Parent<string>');
      }
      return normalizePublicApi(result);
    };
    assert.notEqual(minimumRequiredBump(diffPublicApi(input(''), input(entry.own))), 'none', JSON.stringify(entry));
  }
});
