import assert from 'node:assert/strict';
import test from 'node:test';
import { diffPublicApi, normalizePublicApi } from './public-api-diff.mjs';

test('tracks inline import types and ignores local import-alias spelling', () => {
  const fixture = ({ alias = 'LocalOptions', value = 'string', inline = false } = {}) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': inline
          ? "export declare function use(value: import('./types.js').Options): void;\n"
          : `import type { Options as ${alias} } from './types.js';\nexport declare function use(value: ${alias}): void;\n`,
        'dist/types.d.ts': `export interface Options { value: ${value}; }\n`,
      },
      packageFiles: [
        'dist/consumer.d.ts',
        'dist/consumer.js',
        'dist/types.d.ts',
        'dist/types.js',
      ],
    },
  });

  const aliasChanges = diffPublicApi(
    normalizePublicApi(fixture({ alias: 'LocalOptions' })),
    normalizePublicApi(fixture({ alias: 'RenamedLocally' })),
  );
  assert.deepEqual(aliasChanges, []);

  const importTypeChanges = diffPublicApi(
    normalizePublicApi(fixture({ inline: true, value: 'string' })),
    normalizePublicApi(fixture({ inline: true, value: 'number' })),
  );
  assert.ok(
    importTypeChanges.some(
      (change) =>
        change.id === 'subpath-export:./consumer.js:use:dependencies'
        && change.bump === 'major',
    ),
  );
});

test('keeps dependency contracts bound to each public route', () => {
  const fixture = (aTarget) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: {
        './a.js': './dist/a.js',
        './b.js': './dist/b.js',
        './c.js': './dist/c.js',
      },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/a.d.ts': `import type { Options } from './${aTarget}.js';\nexport declare function use(value: Options): void;\n`,
        'dist/b.d.ts': "import type { Options } from './number.js';\nexport declare function use(value: Options): void;\n",
        'dist/c.d.ts': "import type { Options } from './string.js';\nexport declare function use(value: Options): void;\n",
        'dist/string.d.ts': 'export interface Options { value: string; }\n',
        'dist/number.d.ts': 'export interface Options { value: number; }\n',
      },
      packageFiles: [
        'dist/a.d.ts', 'dist/a.js', 'dist/b.d.ts', 'dist/b.js', 'dist/c.d.ts', 'dist/c.js',
        'dist/string.d.ts', 'dist/string.js', 'dist/number.d.ts', 'dist/number.js',
      ],
    },
  });
  const changes = diffPublicApi(
    normalizePublicApi(fixture('string')),
    normalizePublicApi(fixture('number')),
  );
  assert.deepEqual(changes.map(({ id, bump }) => ({ id, bump })), [{
    id: 'subpath-export:./a.js:use:dependencies',
    bump: 'major',
  }]);
});

test('keeps dependency identities bound within one exported signature', () => {
  const fixture = ({ leftType, rightType }) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': "import type { Left } from './left.js';\nimport type { Right } from './right.js';\nexport declare function use(left: Left, right: Right): void;\n",
        'dist/left.d.ts': `export interface Left { value: ${leftType}; }\n`,
        'dist/right.d.ts': `export interface Right { value: ${rightType}; }\n`,
      },
      packageFiles: [
        'dist/consumer.d.ts', 'dist/consumer.js',
        'dist/left.d.ts', 'dist/left.js',
        'dist/right.d.ts', 'dist/right.js',
      ],
    },
  });
  const changes = diffPublicApi(
    normalizePublicApi(fixture({ leftType: 'string', rightType: 'number' })),
    normalizePublicApi(fixture({ leftType: 'number', rightType: 'string' })),
  );
  assert.deepEqual(changes.map(({ id, bump }) => ({ id, bump })), [{
    id: 'subpath-export:./consumer.js:use:dependencies',
    bump: 'major',
  }]);
});

test('distinguishes same-named dependencies imported from different modules', () => {
  const fixture = ({ firstType, secondType }) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': "import type { Hidden as A } from './first.js';\nimport type { Hidden as B } from './second.js';\nexport declare function use(left: A, right: B): void;\n",
        'dist/first.d.ts': `export interface Hidden { value: ${firstType}; }\n`,
        'dist/second.d.ts': `export interface Hidden { value: ${secondType}; }\n`,
      },
      packageFiles: [
        'dist/consumer.d.ts', 'dist/consumer.js',
        'dist/first.d.ts', 'dist/first.js',
        'dist/second.d.ts', 'dist/second.js',
      ],
    },
  });
  const changes = diffPublicApi(
    normalizePublicApi(fixture({ firstType: 'string', secondType: 'number' })),
    normalizePublicApi(fixture({ firstType: 'number', secondType: 'string' })),
  );
  assert.deepEqual(changes.map(({ id, bump }) => ({ id, bump })), [{
    id: 'subpath-export:./consumer.js:use:dependencies',
    bump: 'major',
  }]);
});

test('resolves namespace-import members and canonicalizes aliases in generic and heritage types', () => {
  const namespaceFixture = (valueType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': "import type * as Types from './types.js';\nexport declare function use(value: Types.Options): void;\n",
        'dist/types.d.ts': `export interface Options { value: ${valueType}; }\n`,
      },
      packageFiles: ['dist/consumer.d.ts', 'dist/consumer.js', 'dist/types.d.ts', 'dist/types.js'],
    },
  });
  const namespaceChanges = diffPublicApi(
    normalizePublicApi(namespaceFixture('string')),
    normalizePublicApi(namespaceFixture('number')),
  );
  assert.ok(namespaceChanges.some(
    (change) => change.id === 'subpath-export:./consumer.js:use:dependencies',
  ));

  const aliasFixture = (alias) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': `import type { Options as ${alias} } from './types.js';\nexport interface Box<T extends ${alias} = ${alias}> extends ${alias} {}\n`,
        'dist/types.d.ts': 'export interface Options { value: string; }\n',
      },
      packageFiles: ['dist/consumer.d.ts', 'dist/consumer.js', 'dist/types.d.ts', 'dist/types.js'],
    },
  });
  assert.deepEqual(
    diffPublicApi(
      normalizePublicApi(aliasFixture('LocalOptions')),
      normalizePublicApi(aliasFixture('RenamedOptions')),
    ),
    [],
  );
});

test('tracks nested namespace members through namespace and inline imports', () => {
  const fixture = ({ valueType, inline }) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': inline
          ? "export declare function use(value: import('./types.js').Outer.Inner.Options): void;\n"
          : "import type * as Types from './types.js';\nexport declare function use(value: Types.Outer.Inner.Options): void;\n",
        'dist/types.d.ts': `export namespace Outer { export namespace Inner { export interface Options { value: ${valueType}; } } }\n`,
      },
      packageFiles: [
        'dist/consumer.d.ts', 'dist/consumer.js', 'dist/types.d.ts', 'dist/types.js',
      ],
    },
  });

  for (const inline of [false, true]) {
    const changes = diffPublicApi(
      normalizePublicApi(fixture({ inline, valueType: 'string' })),
      normalizePublicApi(fixture({ inline, valueType: 'number' })),
    );
    assert.deepEqual(changes.map(({ id, bump }) => ({ id, bump })), [{
      id: 'subpath-export:./consumer.js:use:dependencies',
      bump: 'major',
    }]);
  }
});

test('tracks the complete exported surface of qualifier-less module import types', () => {
  const fixture = (valueType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': "export declare const moduleApi: typeof import('./types.js');\n",
        'dist/types.d.ts': `export declare const answer: ${valueType};\n`,
      },
      packageFiles: [
        'dist/consumer.d.ts', 'dist/consumer.js', 'dist/types.d.ts', 'dist/types.js',
      ],
    },
  });

  const changes = diffPublicApi(
    normalizePublicApi(fixture('string')),
    normalizePublicApi(fixture('number')),
  );
  assert.deepEqual(changes.map(({ id, bump }) => ({ id, bump })), [{
    id: 'subpath-export:./consumer.js:moduleApi:dependencies',
    bump: 'major',
  }]);
});

test('tracks transitive declaration dependencies without expanding every path', () => {
  const fixture = (valueType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': "import type { A } from './types.js';\nexport declare function use(value: A): void;\n",
        'dist/types.d.ts': `export interface A { nested: B; }\nexport interface B { value: ${valueType}; }\n`,
      },
      packageFiles: [
        'dist/consumer.d.ts', 'dist/consumer.js', 'dist/types.d.ts', 'dist/types.js',
      ],
    },
  });

  const changes = diffPublicApi(
    normalizePublicApi(fixture('string')),
    normalizePublicApi(fixture('number')),
  );
  assert.deepEqual(changes.map(({ id, bump }) => ({ id, bump })), [{
    id: 'subpath-export:./consumer.js:use:dependencies',
    bump: 'major',
  }]);
});

test('uses stable declaration identities when unrelated private declarations move offsets', () => {
  const fixture = (prefix) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': "import type { Options } from './types.js';\nexport declare function use(value: Options): void;\n",
        'dist/types.d.ts': `${prefix}export interface Options { value: string; }\n`,
      },
      packageFiles: ['dist/consumer.d.ts', 'dist/consumer.js', 'dist/types.d.ts', 'dist/types.js'],
    },
  });
  assert.deepEqual(
    diffPublicApi(
      normalizePublicApi(fixture('')),
      normalizePublicApi(fixture('interface PrivatePrefix { ignored: true; }\n')),
    ),
    [],
  );
});

test('tracks local, dotted, nested, and re-exported namespace leaves', () => {
  const fixture = (shape, valueType) => {
    const files = {
      'dist/consumer.d.ts': '',
      'dist/types.d.ts': '',
    };
    if (shape === 'local') {
      files['dist/consumer.d.ts'] =
        `declare namespace Local { export namespace Inner { export interface Options { value: ${valueType}; } } }\n` +
        'export { Local as API };\n';
    } else if (shape === 'dotted') {
      files['dist/consumer.d.ts'] =
        `export namespace API.Inner { export interface Options { value: ${valueType}; } }\n`;
    } else {
      files['dist/consumer.d.ts'] = "export { Source as API } from './types.js';\n";
      files['dist/types.d.ts'] =
        `export namespace Source { export namespace Inner { export interface Options { value: ${valueType}; } } }\n`;
    }
    return {
      packageJson: {
        name: '@aceshooting/lyra-ui',
        version: '8.0.0',
        exports: { './consumer.js': './dist/consumer.js' },
      },
      manifest: { modules: [] },
      declarations: {
        files,
        packageFiles: [
          'dist/consumer.d.ts', 'dist/consumer.js', 'dist/types.d.ts', 'dist/types.js',
        ],
      },
    };
  };

  for (const shape of ['local', 'dotted', 're-exported']) {
    const changes = diffPublicApi(
      normalizePublicApi(fixture(shape, 'string')),
      normalizePublicApi(fixture(shape, 'number')),
    );
    assert.ok(
      changes.some(
        (change) => change.id.startsWith('subpath-export:./consumer.js:API:')
          && change.bump === 'major',
      ),
      shape,
    );
  }
});

test('includes the default export in qualifier-less typeof-import module contracts', () => {
  const fixture = (valueType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': "export declare const moduleApi: typeof import('./types.js');\n",
        'dist/types.d.ts':
          `declare const answer: ${valueType};\nexport default answer;\nexport declare const stable: true;\n`,
      },
      packageFiles: [
        'dist/consumer.d.ts', 'dist/consumer.js', 'dist/types.d.ts', 'dist/types.js',
      ],
    },
  });

  const changes = diffPublicApi(
    normalizePublicApi(fixture('string')),
    normalizePublicApi(fixture('number')),
  );
  assert.deepEqual(changes.map(({ id, bump }) => ({ id, bump })), [{
    id: 'subpath-export:./consumer.js:moduleApi:dependencies',
    bump: 'major',
  }]);
});

test('tracks distinct declaration variants selected by root export conditions', () => {
  const fixture = (requireType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: {
        import: { types: './dist/root-import.d.ts', default: './dist/root-import.js' },
        require: { types: './dist/root-require.d.ts', default: './dist/root-require.js' },
      },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/root-import.d.ts': 'export interface Options { value: string; }\n',
        'dist/root-require.d.ts': `export interface Options { value: ${requireType}; }\n`,
      },
      packageFiles: [
        'dist/root-import.d.ts', 'dist/root-import.js',
        'dist/root-require.d.ts', 'dist/root-require.js',
      ],
    },
  });

  const changes = diffPublicApi(
    normalizePublicApi(fixture('string')),
    normalizePublicApi(fixture('number')),
  );
  assert.ok(changes.some(
    (change) =>
      change.id === 'subpath-export:.:require.types:Options:contract'
      && change.bump === 'major',
  ));
  assert.equal(changes.some((change) => change.id.includes(':import.types:Options:contract')), false);
});

test('tracks export-star namespace declarations and their nested leaves', () => {
  const fixture = (valueType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': "export * as API from './types.js';\n",
        'dist/types.d.ts':
          `export namespace Inner { export interface Options { value: ${valueType}; } }\n`,
      },
      packageFiles: [
        'dist/consumer.d.ts', 'dist/consumer.js', 'dist/types.d.ts', 'dist/types.js',
      ],
    },
  });

  const changes = diffPublicApi(
    normalizePublicApi(fixture('string')),
    normalizePublicApi(fixture('number')),
  );
  assert.ok(changes.some(
    (change) => change.id === 'subpath-export:./consumer.js:API:dependencies'
      && change.bump === 'major',
  ));
});

test('tracks default class, function, and value declaration contracts', () => {
  const cases = [
    [
      'class',
      (valueType) => `export default class Service { value: ${valueType}; }\n`,
    ],
    [
      'function',
      (valueType) => `export default function create(): ${valueType};\n`,
    ],
    [
      'value',
      (valueType) => `declare const value: ${valueType};\nexport default value;\n`,
    ],
  ];

  for (const [label, declaration] of cases) {
    const fixture = (valueType) => ({
      packageJson: {
        name: '@aceshooting/lyra-ui',
        version: '8.0.0',
        exports: { './default.js': './dist/default.js' },
      },
      manifest: { modules: [] },
      declarations: {
        files: { 'dist/default.d.ts': declaration(valueType) },
        packageFiles: ['dist/default.d.ts', 'dist/default.js'],
      },
    });
    const changes = diffPublicApi(
      normalizePublicApi(fixture('string')),
      normalizePublicApi(fixture('number')),
    );
    assert.ok(changes.some(
      (change) => change.id === 'subpath-export:./default.js:default:contract'
        && change.bump === 'major',
    ), label);
  }
});

test('normalizes equivalent resolved import path spellings', () => {
  const fixture = ({ source, imported = 'Options', facade = false }) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts':
          `import type { ${imported} as LocalOptions } from '${source}';\n` +
          `export declare function use(value: LocalOptions, inline: import('${source}').${imported}): void;\n`,
        'dist/types.d.ts': 'export interface Options { value: string; }\n',
        ...(facade
          ? { 'dist/facade.d.ts': "export { Options as PublicOptions } from './types.js';\n" }
          : {}),
      },
      packageFiles: [
        'dist/consumer.d.ts', 'dist/consumer.js', 'dist/types.d.ts', 'dist/types.js',
        ...(facade ? ['dist/facade.d.ts', 'dist/facade.js'] : []),
      ],
    },
  });

  assert.deepEqual(
    diffPublicApi(
      normalizePublicApi(fixture({ source: './types.js' })),
      normalizePublicApi(fixture({ source: './nested/../types.js' })),
    ),
    [],
  );
  assert.deepEqual(
    diffPublicApi(
      normalizePublicApi(fixture({ source: './types.js' })),
      normalizePublicApi(fixture({
        source: './facade.js',
        imported: 'PublicOptions',
        facade: true,
      })),
    ),
    [],
  );
});

test('keeps deep dependencies associated with structurally identical owners', () => {
  const fixture = ({ leftType, rightType }) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts':
          "import type { Owner as Left } from './left/owner.js';\n" +
          "import type { Owner as Right } from './right/owner.js';\n" +
          'export declare function use(left: Left, right: Right): void;\n',
        'dist/left/owner.d.ts':
          "import type { Leaf } from './leaf.js';\nexport interface Owner { value: Leaf; }\n",
        'dist/right/owner.d.ts':
          "import type { Leaf } from './leaf.js';\nexport interface Owner { value: Leaf; }\n",
        'dist/left/leaf.d.ts': `export interface Leaf { value: ${leftType}; }\n`,
        'dist/right/leaf.d.ts': `export interface Leaf { value: ${rightType}; }\n`,
      },
      packageFiles: [
        'dist/consumer.d.ts', 'dist/consumer.js',
        'dist/left/owner.d.ts', 'dist/left/owner.js',
        'dist/right/owner.d.ts', 'dist/right/owner.js',
        'dist/left/leaf.d.ts', 'dist/right/leaf.d.ts',
      ],
    },
  });

  const changes = diffPublicApi(
    normalizePublicApi(fixture({ leftType: 'string', rightType: 'number' })),
    normalizePublicApi(fixture({ leftType: 'number', rightType: 'string' })),
  );
  assert.deepEqual(changes.map(({ id, bump }) => ({ id, bump })), [{
    id: 'subpath-export:./consumer.js:use:dependencies',
    bump: 'major',
  }]);
});

test('keeps same-named namespace leaves bound to their full identity paths', () => {
  const fixture = ({ leftType, rightType }) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts':
          'export declare function use(left: API.Left.Options, right: API.Right.Options): void;\n' +
          `export namespace API {\n` +
          `  export namespace Left { export interface Options { value: ${leftType}; } }\n` +
          `  export namespace Right { export interface Options { value: ${rightType}; } }\n` +
          '}\n',
      },
      packageFiles: ['dist/consumer.d.ts', 'dist/consumer.js'],
    },
  });

  const changes = diffPublicApi(
    normalizePublicApi(fixture({ leftType: 'string', rightType: 'number' })),
    normalizePublicApi(fixture({ leftType: 'number', rightType: 'string' })),
  );
  assert.ok(changes.some(
    (change) => change.id === 'subpath-export:./consumer.js:use:dependencies'
      && change.bump === 'major',
  ));
});

test('alpha-normalizes generic binders while preserving their lexical scope', () => {
  const fixture = (source) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './generics.js': './dist/generics.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: { 'dist/generics.d.ts': source },
      packageFiles: ['dist/generics.d.ts', 'dist/generics.js'],
    },
  });
  const before = [
    'export interface Box<T extends object = Record<string, never>> {',
    '  map<U extends T>(value: T, mapper: <V extends U>(item: V) => T): U;',
    '}',
    'export type Keys<T> = { [K in keyof T as K extends string ? K : never]: T[K] };',
    'export type Element<T> = T extends Array<infer U> ? U : T;',
  ].join('\n');
  const renamed = [
    'export interface Box<A extends object = Record<string, never>> {',
    '  map<B extends A>(value: A, mapper: <C extends B>(item: C) => A): B;',
    '}',
    'export type Keys<X> = { [P in keyof X as P extends string ? P : never]: X[P] };',
    'export type Element<Y> = Y extends Array<infer I> ? I : Y;',
  ].join('\n');
  assert.deepEqual(
    diffPublicApi(normalizePublicApi(fixture(before)), normalizePublicApi(fixture(renamed))),
    [],
  );

  const rebound = renamed.replace('(value: A, mapper:', '(value: B, mapper:');
  assert.ok(diffPublicApi(
    normalizePublicApi(fixture(renamed)),
    normalizePublicApi(fixture(rebound)),
  ).some((change) => change.bump === 'major'));
});

test('excludes inline-import dependencies reachable only through private class members', () => {
  const fixture = (secretType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './service.js': './dist/service.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/service.d.ts':
          "export declare class Service { private secret: import('./secret.js').Secret; value: string; }\n",
        'dist/secret.d.ts': `export interface Secret { value: ${secretType}; }\n`,
      },
      packageFiles: [
        'dist/service.d.ts', 'dist/service.js', 'dist/secret.d.ts', 'dist/secret.js',
      ],
    },
  });

  assert.deepEqual(
    diffPublicApi(
      normalizePublicApi(fixture('string')),
      normalizePublicApi(fixture('number')),
    ),
    [],
  );
});

test('tracks global and external-module augmentation contracts', () => {
  const fixture = ({ windowType = 'string', tag = 'lr-x', vueType = 'string' } = {}) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './augmentations.js': './dist/augmentations.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/augmentations.d.ts': [
          'export declare class X {}',
          `declare global { interface Window { lyraValue: ${windowType}; } }`,
          `declare global { interface HTMLElementTagNameMap { '${tag}': X; } }`,
          `declare module 'vue' { interface GlobalComponents { LrX: ${vueType}; } }`,
        ].join('\n'),
      },
      packageFiles: ['dist/augmentations.d.ts', 'dist/augmentations.js'],
    },
  });

  for (const after of [
    { windowType: 'number' },
    { tag: 'lr-y' },
    { vueType: 'number' },
  ]) {
    const changes = diffPublicApi(
      normalizePublicApi(fixture()),
      normalizePublicApi(fixture(after)),
    );
    assert.ok(changes.some(
      (change) => change.id.startsWith('augmentation:') && change.bump === 'major',
    ), JSON.stringify(after));
  }

  const additive = structuredClone(fixture());
  additive.declarations.files['dist/augmentations.d.ts'] +=
    "\ndeclare global { interface Window { lyraAdded?: boolean; } }\n";
  const additiveChanges = diffPublicApi(
    normalizePublicApi(fixture()),
    normalizePublicApi(additive),
  );
  assert.ok(additiveChanges.some(
    (change) => change.id.startsWith('augmentation:') && change.bump === 'minor',
  ));
  assert.equal(additiveChanges.some((change) => change.bump === 'major'), false);
});

test('compares merged computed members by unique symbol binding across module scopes', () => {
  const snapshot = (localType, alias = 'key', sharedType = 'boolean') => normalizePublicApi({
    packageJson: { name: 'symbols', version: '1.0.0', exports: { '.': './dist/index.js' } },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/index.d.ts': "import './a.js'; import './b.js'; export {};",
        'dist/shared.d.ts': 'export declare const common: unique symbol;',
        'dist/a.d.ts': `import { common as ${alias} } from './shared.js';
          declare const keyA: unique symbol;
          declare global { interface Window { keyA: boolean; [keyA]?: ${localType}; [${alias}]: boolean; } }`,
        'dist/b.d.ts': `import { common } from './shared.js'; declare const keyA: unique symbol;
          declare global { interface Window { [keyA]?: number; [common]: ${sharedType}; } }`,
      },
      packageFiles: ['dist/index.d.ts', 'dist/index.js'],
    },
  });
  const baseline = snapshot('string');
  assert.deepEqual(diffPublicApi(baseline, snapshot('string', 'anotherAlias')), []);
  assert.ok(diffPublicApi(baseline, snapshot('Date')).some((change) =>
    change.id.startsWith('augmentation:') && change.bump === 'major'));
  assert.throws(() => snapshot('string', 'key', 'number'), /Conflicting merged public declaration entry/);
});

test('preserves unresolved external import authorities in public signatures', () => {
  const fixture = (peer, privateOnly = false) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/consumer.d.ts': privateOnly
          ? `import type { Options } from '${peer}';\nexport declare class Service { private options: Options; value: string; }\n`
          : `import type { Options } from '${peer}';\nexport declare function use(value: Options): void;\n`,
      },
      packageFiles: ['dist/consumer.d.ts', 'dist/consumer.js'],
    },
  });

  const changes = diffPublicApi(
    normalizePublicApi(fixture('peer-a')),
    normalizePublicApi(fixture('peer-b')),
  );
  assert.ok(changes.some(
    (change) => change.id === 'subpath-export:./consumer.js:use:contract'
      && change.bump === 'major',
  ));
  assert.deepEqual(
    diffPublicApi(
      normalizePublicApi(fixture('peer-a', true)),
      normalizePublicApi(fixture('peer-b', true)),
    ),
    [],
  );
});

test('collects augmentations from the reachable side-effect-import and re-export closure', () => {
  const fixture = (mode, valueType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { '.': './dist/index.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/index.d.ts': mode === 'import'
          ? "import './globals.js';\nexport interface X { value: string; }\n"
          : "export * from './globals.js';\nexport interface X { value: string; }\n",
        'dist/globals.d.ts':
          `export {};\ndeclare global { interface Window { transitivelyVisible: ${valueType}; } }\n`,
        'dist/unreachable.d.ts':
          'export {};\ndeclare global { interface Window { ignored: string; } }\n',
      },
      packageFiles: [
        'dist/index.d.ts', 'dist/index.js', 'dist/globals.d.ts', 'dist/unreachable.d.ts',
      ],
    },
  });

  for (const mode of ['import', 're-export']) {
    const before = normalizePublicApi(fixture(mode, 'string'));
    const changes = diffPublicApi(before, normalizePublicApi(fixture(mode, 'number')));
    assert.ok(changes.some(
      (change) => change.id.startsWith('augmentation:') && change.bump === 'major',
    ), mode);
    const changedUnreachable = fixture(mode, 'string');
    changedUnreachable.declarations.files['dist/unreachable.d.ts'] =
      'export {};\ndeclare global { interface Window { ignored: number; } }\n';
    assert.deepEqual(
      before,
      normalizePublicApi(changedUnreachable),
      `${mode} unreachable declarations must stay private`,
    );
  }
});

test('preserves unresolved external re-export authorities', () => {
  const fixture = (statement) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './consumer.js': './dist/consumer.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: { 'dist/consumer.d.ts': `${statement}\n` },
      packageFiles: ['dist/consumer.d.ts', 'dist/consumer.js'],
    },
  });
  const statements = [
    (peer) => `export { Options } from '${peer}';`,
    (peer) => `export { default } from '${peer}';`,
    (peer) => `export * as API from '${peer}';`,
    (peer) => `export * from '${peer}';`,
  ];
  for (const statement of statements) {
    const changes = diffPublicApi(
      normalizePublicApi(fixture(statement('peer-a'))),
      normalizePublicApi(fixture(statement('peer-b'))),
    );
    assert.ok(changes.some((change) => change.bump === 'major'), statement('peer-a'));
  }
});

test('binds augmentations and external re-export authorities to public declaration variants', () => {
  const augmentationFixture = (owner) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: {
        './a.js': './dist/a.js',
        './b.js': './dist/b.js',
      },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/a.d.ts': owner === 'a'
          ? 'export {}; declare global { interface Window { routeOwned: string; } }\n'
          : 'export {};\n',
        'dist/b.d.ts': owner === 'b'
          ? 'export {}; declare global { interface Window { routeOwned: string; } }\n'
          : 'export {};\n',
      },
      packageFiles: ['dist/a.d.ts', 'dist/a.js', 'dist/b.d.ts', 'dist/b.js'],
    },
  });
  const moved = diffPublicApi(
    normalizePublicApi(augmentationFixture('a')),
    normalizePublicApi(augmentationFixture('b')),
  );
  assert.ok(moved.some(
    (change) => change.id.startsWith('augmentation:./a.js:') && change.bump === 'major',
  ));
  assert.ok(moved.some(
    (change) => change.id.startsWith('augmentation:./b.js:') && change.bump === 'minor',
  ));

  const authorityFixture = (requirePeer) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: {
        import: { types: './dist/import.d.ts', default: './dist/import.js' },
        require: { types: './dist/require.d.ts', default: './dist/require.js' },
      },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/import.d.ts': "export { Options } from 'peer-a';\n",
        'dist/require.d.ts': `export { Options } from '${requirePeer}';\n`,
      },
      packageFiles: [
        'dist/import.d.ts', 'dist/import.js', 'dist/require.d.ts', 'dist/require.js',
      ],
    },
  });
  const authorityChanges = diffPublicApi(
    normalizePublicApi(authorityFixture('peer-b')),
    normalizePublicApi(authorityFixture('peer-c')),
  );
  assert.ok(authorityChanges.some(
    (change) => change.id.includes(':require.types:') && change.bump === 'major',
  ));
  assert.equal(authorityChanges.some((change) => change.id.includes(':import.types:')), false);
});
