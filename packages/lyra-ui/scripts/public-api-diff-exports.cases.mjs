import assert from 'node:assert/strict';
import test from 'node:test';
import { additive, baseline, breaking } from './public-api-diff-test-fixtures.mjs';
import { diffPublicApi, minimumRequiredBump, normalizePublicApi, normalizeType } from './public-api-diff.mjs';

test('classifies additive CEM, export, framework, and named-export surface as minor', () => {
  const changes = diffPublicApi(normalizePublicApi(baseline), normalizePublicApi(additive));
  assert.equal(minimumRequiredBump(changes), 'minor');
  assert.ok(changes.some((change) => change.id === 'package-export:./theme.js:default'));
  assert.ok(changes.some((change) => change.id === 'cem:lr-sample:member:field:count'));
  assert.ok(changes.some((change) => change.id === 'cem:lr-sample:event:lr-open'));
  assert.ok(changes.some((change) => change.id === 'named-export:invalidateLyraTheme'));
  assert.ok(changes.some((change) => change.id.includes('framework:vue')));
  assert.ok(changes.every((change) => change.bump !== 'major'));
});

test('classifies removals, narrowing, defaults, events, and reflection changes as major', () => {
  const changes = diffPublicApi(normalizePublicApi(baseline), normalizePublicApi(breaking));
  assert.equal(minimumRequiredBump(changes), 'major');

  const majorIds = new Set(changes.filter((change) => change.bump === 'major').map((change) => change.id));
  assert.ok(majorIds.has('package-export:./custom-elements.json:default'));
  assert.ok(majorIds.has('cem:lr-sample:member:field:mode:type'));
  assert.ok(majorIds.has('cem:lr-sample:member:field:mode:default'));
  assert.ok(majorIds.has('cem:lr-sample:member:field:mode:reflects'));
  assert.ok(majorIds.has('cem:lr-sample:event:lr-change'));
  assert.ok(majorIds.has('cem:lr-sample:css-part:base'));
  assert.ok(majorIds.has('named-export:SampleMode'));
});

test('follows named re-exports and export stars into declaration shapes', () => {
  const declarationFixture = (detailType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' } },
    },
    manifest: { modules: [] },
    declarations: {
      named: "export * from './events.js';\nexport type { PublicOptions } from './options.js';\n",
      files: {
        'dist/lyra.d.ts': "export * from './events.js';\nexport type { PublicOptions } from './options.js';\n",
        'dist/events.d.ts': `type ChangeDetail = ${detailType};\nexport interface LyraSampleEventMap { 'lr-change': CustomEvent<ChangeDetail>; }\n`,
        'dist/options.d.ts': "export interface PublicOptions { readonly mode?: 'quiet' | 'loud'; }\n",
      },
      packageFiles: ['dist/lyra.d.ts', 'dist/lyra.js', 'dist/events.d.ts', 'dist/options.d.ts'],
    },
  });

  const before = normalizePublicApi(declarationFixture("{ mode: 'quiet' | 'loud' }"));
  const narrowed = normalizePublicApi(declarationFixture("{ mode: 'quiet' }"));
  const changes = diffPublicApi(before, narrowed);

  assert.ok(before.entries['named-export:LyraSampleEventMap']);
  assert.ok(before.entries['named-export:PublicOptions']);
  assert.ok(
    changes.some(
      (change) =>
        change.id === 'named-export:LyraSampleEventMap:dependencies' &&
        change.bump === 'major',
    ),
  );
});

test('tracks generic constraints and defaults on public declarations', () => {
  const declarationFixture = (constraint, defaultType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' } },
    },
    manifest: { modules: [] },
    declarations: {
      named: `export interface Box<T extends ${constraint} = ${defaultType}> { value: T; }\n` +
        `export declare function identity<T extends ${constraint} = ${defaultType}>(value: T): T;\n`,
    },
  });

  const before = normalizePublicApi(declarationFixture('string', "'default'"));
  const after = normalizePublicApi(declarationFixture('unknown', 'string'));
  const changes = diffPublicApi(before, after);

  assert.ok(
    changes.some(
      (change) =>
        change.id.includes('named-export:Box:type-parameters') && change.bump === 'major',
    ),
  );
  assert.ok(
    changes.some(
      (change) =>
        change.id.includes('named-export:identity') &&
        change.id.includes('type-parameters') &&
        change.bump === 'major',
    ),
  );
});

test('expands wildcard package exports against the actual package file inventory', () => {
  const fixture = (packageFiles) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './components/*': './dist/components/*' },
    },
    manifest: { modules: [] },
    declarations: { packageFiles },
  });
  const before = normalizePublicApi(fixture(['dist/components/a.js']));
  const after = normalizePublicApi(fixture(['dist/components/a.js', 'dist/components/b.js']));
  const changes = diffPublicApi(before, after);

  assert.ok(before.entries['package-export:./components/a.js:default']);
  assert.equal(before.entries['package-export:./components/a.d.ts:default'], undefined);
  assert.ok(changes.some((change) => change.id === 'package-export:./components/b.js:default'));
  assert.equal(minimumRequiredBump(changes), 'minor');

  const explicitOverride = normalizePublicApi({
    ...fixture(['dist/components/a.js', 'dist/special-a.js']),
    packageJson: {
      ...fixture([]).packageJson,
      exports: {
        './components/*': './dist/components/*',
        './components/a.js': './dist/special-a.js',
      },
    },
  });
  assert.equal(
    explicitOverride.entries['package-export:./components/a.js:default'].value,
    './dist/special-a.js',
  );
});

test('a wildcard export needs a non-empty capture its prefix and suffix do not share', () => {
  const api = normalizePublicApi({
    packageJson: { name: '@aceshooting/lyra-ui', version: '8.0.0', exports: { './a*': './dist/ab*ba.js' } },
    manifest: { modules: [] },
    declarations: { packageFiles: ['dist/aba.js', 'dist/abba.js', 'dist/abxba.js'] },
  });
  const routes = Object.keys(api.entries).filter((id) => id.startsWith('package-export:') && !id.includes('*'));
  assert.deepEqual(routes, ['package-export:./ax:default']);
});

test('an arrow head inside a type argument list does not close the list', () => {
  assert.equal(normalizeType("Map<string, (a: string) => 'b' | 'a'>"), "Map<string,(a:string)=>'a'|'b'>");
  assert.equal(normalizeType('Array<() => void> | null'), 'Array<()=>void>|null');
  assert.equal(normalizeType('Box<() => void, B | A>'), 'Box<()=>void,A|B>');
});

test('treats conditional export key order as part of the supported route contract', () => {
  const fixture = (rootExport) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { '.': rootExport },
    },
    manifest: { modules: [] },
    declarations: {
      named: 'export {};\n',
      files: { 'dist/lyra.d.ts': 'export {};\n' },
      packageFiles: ['dist/lyra.d.ts', 'dist/lyra.js'],
    },
  });
  const changes = diffPublicApi(
    normalizePublicApi(fixture({ types: './dist/lyra.d.ts', default: './dist/lyra.js' })),
    normalizePublicApi(fixture({ default: './dist/lyra.js', types: './dist/lyra.d.ts' })),
  );
  assert.deepEqual(changes.map(({ id, bump }) => ({ id, bump })), [{
    id: 'package-export:.:root:condition-order',
    bump: 'major',
  }]);
});

test('recognizes root conditional-export sugar as the package root', () => {
  const fixture = (rootExport) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: rootExport,
    },
    manifest: { modules: [] },
    declarations: {
      named: 'export {};\n',
      files: { 'dist/lyra.d.ts': 'export {};\n' },
      packageFiles: ['dist/lyra.d.ts', 'dist/lyra.js'],
    },
  });
  const before = normalizePublicApi(
    fixture({ types: './dist/lyra.d.ts', default: './dist/lyra.js' }),
  );
  assert.ok(before.entries['package-export:.:types']);
  assert.ok(before.entries['package-export:.:default']);
  assert.equal(before.entries['package-export:types:default'], undefined);
  const changes = diffPublicApi(
    before,
    normalizePublicApi(fixture({ default: './dist/lyra.js', types: './dist/lyra.d.ts' })),
  );
  assert.deepEqual(changes.map(({ id, bump }) => ({ id, bump })), [{
    id: 'package-export:.:root:condition-order',
    bump: 'major',
  }]);
});

test('classifies declaration changes behind explicit non-root subpaths as breaking', () => {
  const fixture = (valueType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: {
        '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' },
        './utility.js': {
          types: './dist/utility.d.ts',
          default: './dist/utility.js',
        },
      },
    },
    manifest: { modules: [] },
    declarations: {
      named: 'export {};\n',
      files: {
        'dist/lyra.d.ts': 'export {};\n',
        'dist/utility.d.ts': `export interface UtilityOptions { value: ${valueType}; }\n`,
      },
      packageFiles: [
        'dist/lyra.d.ts',
        'dist/lyra.js',
        'dist/utility.d.ts',
        'dist/utility.js',
      ],
    },
  });

  const before = normalizePublicApi(fixture('string'));
  const after = normalizePublicApi(fixture('number'));
  const changes = diffPublicApi(before, after);

  assert.ok(before.entries['subpath-export:./utility.js:UtilityOptions']);
  assert.ok(
    changes.some(
      (change) =>
        change.id === 'subpath-export:./utility.js:UtilityOptions:contract'
        && change.bump === 'major',
    ),
  );
});

test('tracks additive and breaking declaration surfaces behind wildcard subpaths', () => {
  const fixture = (helperSource) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: { './utilities/*': './dist/utilities/*' },
    },
    manifest: { modules: [] },
    declarations: {
      files: { 'dist/utilities/helper.d.ts': helperSource },
      packageFiles: ['dist/utilities/helper.d.ts', 'dist/utilities/helper.js'],
    },
  });

  const before = normalizePublicApi(fixture(
    'export interface UtilityOptions { value: string; }\n',
  ));
  const additive = normalizePublicApi(fixture(
    'export interface UtilityOptions { value: string; }\nexport type UtilityMode = \'safe\';\n',
  ));
  const breaking = normalizePublicApi(fixture('export {};\n'));
  const addedChanges = diffPublicApi(before, additive);
  const removedChanges = diffPublicApi(before, breaking);

  assert.ok(before.entries['subpath-export:./utilities/helper.js:UtilityOptions']);
  assert.ok(
    addedChanges.some(
      (change) =>
        change.id === 'subpath-export:./utilities/helper.js:UtilityMode'
        && change.bump === 'minor',
    ),
  );
  assert.ok(
    removedChanges.some(
      (change) =>
        change.id === 'subpath-export:./utilities/helper.js:UtilityOptions'
        && change.bump === 'major',
    ),
  );
});

test('tracks divergent declaration contracts for every supported export condition', () => {
  const fixture = (requireType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '8.0.0',
      exports: {
        './dual.js': {
          import: {
            types: './dist/dual-import.d.ts',
            default: './dist/dual-import.js',
          },
          require: {
            types: './dist/dual-require.d.ts',
            default: './dist/dual-require.js',
          },
        },
      },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/dual-import.d.ts': 'export interface Options { value: string; }\n',
        'dist/dual-require.d.ts': `export interface Options { value: ${requireType}; }\n`,
      },
      packageFiles: [
        'dist/dual-import.d.ts',
        'dist/dual-import.js',
        'dist/dual-require.d.ts',
        'dist/dual-require.js',
      ],
    },
  });

  const changes = diffPublicApi(
    normalizePublicApi(fixture('string')),
    normalizePublicApi(fixture('number')),
  );

  assert.ok(
    changes.some(
      (change) =>
        change.id === 'subpath-export:./dual.js:require.types:Options:contract'
        && change.bump === 'major',
    ),
  );
  assert.equal(
    changes.some((change) => change.id.includes(':import.types:')),
    false,
  );
});
