import assert from 'node:assert/strict';
import test from 'node:test';
import { memberEntry, reachableSnapshot, typeSnapshot } from './public-api-diff-snapshot-fixtures.mjs';
import { baseline } from './public-api-diff-test-fixtures.mjs';
import { diffPublicApi, minimumRequiredBump, normalizePublicApi, normalizeType } from './public-api-diff.mjs';

// A `:dependencies` entry fingerprints the set of declarations transitively REACHABLE from a public
// export, reduced to an edge count (the full closure is deliberately not retained -- see
// `reachableContractValue`'s comment about hundreds of megabytes). It was classified as an
// unconditional `major`, which made the gate unusable for additive releases: adding one property to
// a widely-composed base class rewrites the fingerprint of every subclass and every subpath that
// re-exports it. In 11.0.0 that produced 287 "breaking" changes, none of which removed or altered a
// single public member.
function dependencySnapshot(version, digest, edgeCount) {
  return {
    packageName: '@aceshooting/lyra-ui',
    version,
    entries: {
      'named-export:LyraSample:dependencies': {
        surface: 'named-export',
        semantic: 'dependency-contract-ref',
        value: digest,
        label: 'named-export:LyraSample reachable declaration contract',
      },
    },
    contracts: {},
    dependencies: { [digest]: { edgeCount } },
  };
}

test('treats a public event cancelability change as breaking', () => {
  const beforeFixture = structuredClone(baseline);
  const afterFixture = structuredClone(baseline);
  beforeFixture.manifest.modules[0].declarations[0].events[0].cancelable = true;
  afterFixture.manifest.modules[0].declarations[0].events[0].cancelable = false;

  const changes = diffPublicApi(
    normalizePublicApi(beforeFixture),
    normalizePublicApi(afterFixture),
  );
  assert.ok(
    changes.some(
      (change) => change.id === 'cem:lr-sample:event:lr-change:cancelable' && change.bump === 'major',
    ),
  );
});

test('treats removal of a public CSS custom state as breaking', () => {
  const beforeFixture = structuredClone(baseline);
  const afterFixture = structuredClone(baseline);
  beforeFixture.manifest.modules[0].declarations[0].cssStates = [{ name: 'busy' }];

  const changes = diffPublicApi(
    normalizePublicApi(beforeFixture),
    normalizePublicApi(afterFixture),
  );
  assert.ok(
    changes.some(
      (change) => change.id === 'cem:lr-sample:css-state:busy' && change.bump === 'major',
    ),
  );
});

test('does not mistake non-cancelable event prose for a cancelable contract', () => {
  for (const spelling of ['non-cancelable', 'noncancelable', 'non cancelable']) {
    const beforeFixture = structuredClone(baseline);
    const afterFixture = structuredClone(baseline);
    beforeFixture.manifest.modules[0].declarations[0].events[0].description =
      `This event is ${spelling}.`;
    afterFixture.manifest.modules[0].declarations[0].events[0].description =
      'This event is cancelable.';

    const changes = diffPublicApi(
      normalizePublicApi(beforeFixture),
      normalizePublicApi(afterFixture),
    );
    assert.ok(
      changes.some(
        (change) =>
          change.id === 'cem:lr-sample:event:lr-change:cancelable' && change.bump === 'major',
      ),
      spelling,
    );
  }
});

test('treats a GROWN reachable-declaration graph as minor, not breaking', () => {
  const changes = diffPublicApi(
    dependencySnapshot('1.0.0', 'digest-before', 10),
    dependencySnapshot('1.0.0', 'digest-after', 12),
  );

  assert.equal(changes.length, 1);
  assert.equal(changes[0].bump, 'minor');
  assert.equal(minimumRequiredBump(changes), 'minor');
});

test('keeps a SHRUNK reachable-declaration graph breaking', () => {
  const changes = diffPublicApi(
    dependencySnapshot('1.0.0', 'digest-before', 12),
    dependencySnapshot('1.0.0', 'digest-after', 10),
  );

  assert.equal(changes[0].bump, 'major');
});

test('keeps an equal-sized but rewired reachable graph breaking', () => {
  // Same edge count, different digest: one edge could have been swapped for another, which can
  // hide a removal. Nothing in the retained fingerprint can tell the two apart, so stay strict.
  const changes = diffPublicApi(
    dependencySnapshot('1.0.0', 'digest-before', 11),
    dependencySnapshot('1.0.0', 'digest-after', 11),
  );

  assert.equal(changes[0].bump, 'major');
});

test('keeps a dependency change breaking when either edge count is unknown', () => {
  const before = dependencySnapshot('1.0.0', 'digest-before', 10);
  const after = dependencySnapshot('1.0.0', 'digest-after', 12);
  delete after.dependencies['digest-after'];

  const changes = diffPublicApi(before, after);
  assert.equal(changes[0].bump, 'major');
});

test('treats a union whose object member widened AND which gained a literal as minor', () => {
  const changes = diffPublicApi(
    typeSnapshot("{'a'?:string}|'x'"),
    typeSnapshot("{'a'?:string;'b'?:number}|'x'|'y'"),
  );

  assert.equal(changes[0].bump, 'minor');
});

test('keeps a union breaking when an old member vanished with no widened counterpart', () => {
  const changes = diffPublicApi(
    typeSnapshot("{'a'?:string}|'x'|'gone'"),
    typeSnapshot("{'a'?:string;'b'?:number}|'x'|'y'"),
  );

  assert.equal(changes[0].bump, 'major');
});

test('keeps a union breaking when its object member NARROWED', () => {
  const changes = diffPublicApi(
    typeSnapshot("{'a'?:string;'b'?:number}|'x'"),
    typeSnapshot("{'a'?:string}|'x'|'y'"),
  );

  assert.equal(changes[0].bump, 'major');
});

function readonlySsrTagsFixture(tags) {
  const array = `readonly (${tags})[]`;
  return {
    packageJson: {
      name: '@aceshooting/lyra-ui', version: '1.0.0',
      exports: { './ssr.js': './dist/ssr.js', './ssr/all.js': './dist/ssr/all.js' },
    },
    manifest: { modules: [] },
    declarations: {
      files: {
        'dist/ssr.d.ts': `export declare const LYRA_SSR_CLIENT_RENDER_TAGS: ${array};
          export declare const LYRA_SSR_RENDER_AND_HYDRATE_TAGS: ${array};
          export declare const LYRA_SSR_SUPPORT_MATRIX: Readonly<{
            declarativeShadowDom: Readonly<{ mode: 'render-and-hydrate'; tags: ${array} }>;
            browserFallback: Readonly<{ mode: 'client-render'; tags: ${array} }>;
          }>;`,
        'dist/ssr/all.d.ts': "export * from '../ssr.js';",
      },
      packageFiles: ['dist/ssr.js', 'dist/ssr.d.ts', 'dist/ssr/all.js', 'dist/ssr/all.d.ts'],
    },
  };
}

test('readonly tag array additions stay minor through both SSR export routes', () => {
  const before = normalizePublicApi(readonlySsrTagsFixture("'lr-a' | 'lr-c'"));
  const after = normalizePublicApi(readonlySsrTagsFixture("'lr-a' | 'lr-b' | 'lr-c'"));
  const changes = diffPublicApi(before, after);
  assert.deepEqual(changes.map((change) => [change.id, change.bump]),
    ['./ssr.js', './ssr/all.js'].flatMap((route) => [
      'LYRA_SSR_CLIENT_RENDER_TAGS', 'LYRA_SSR_RENDER_AND_HYDRATE_TAGS', 'LYRA_SSR_SUPPORT_MATRIX',
    ].map((name) => [`subpath-export:${route}:${name}:contract`, 'minor'])));
  assert.equal(minimumRequiredBump(diffPublicApi(after, before)), 'major');
  assert.deepEqual(diffPublicApi(after,
    normalizePublicApi(readonlySsrTagsFixture("'lr-c' | 'lr-a' | 'lr-b'"))), []);
});

test('readonly literal arrays recognize single-element and parenthesized union widening', () => {
  for (const before of ["readonly 'lr-a'[]", "readonly ('lr-a')[]"]) {
    const changes = diffPublicApi(typeSnapshot(before), typeSnapshot("readonly ('lr-a' | 'lr-b')[]"));
    assert.equal(changes[0].bump, 'minor', before);
  }
  assert.equal(diffPublicApi(
    typeSnapshot("Readonly<{ readonly tags?: readonly 'lr-a'[]; mode: 'static' }>"),
    typeSnapshot("Readonly<{ readonly tags?: readonly ('lr-a' | 'lr-b')[]; mode: 'static' }>"),
  )[0].bump, 'minor');
});

test('readonly literal array widening does not relax mutable, tuple, mixed or generic types', () => {
  for (const [before, after] of [
    ["('lr-a' | 'lr-c')[]", "('lr-a' | 'lr-b' | 'lr-c')[]"],
    ["readonly ('lr-a' | 'lr-c')[]", "('lr-a' | 'lr-b' | 'lr-c')[]"],
    ["readonly ['lr-a', 'lr-c']", "readonly ['lr-a', 'lr-b', 'lr-c']"],
    ["readonly ['lr-a', ...'lr-c'[]]", "readonly ['lr-a', ...('lr-b' | 'lr-c')[]]"],
    ["readonly ['lr-a', 'lr-c'?]", "readonly ['lr-a', 'lr-b'?, 'lr-c'?]"],
    ["readonly ('lr-a' | 'lr-c')[]", "readonly ('lr-a' | 'lr-b')[]"],
    ["readonly ('lr-a' | 1)[]", "readonly ('lr-a' | 'lr-b' | 1)[]"],
    ["readonly 'lr-a'[]", "readonly ('lr-a' | Unknown)[]"],
    ["readonly never[]", "readonly 'lr-a'[]"],
    ["Arbitrary<readonly 'lr-a'[]>", "Arbitrary<readonly ('lr-a' | 'lr-b')[]>"],
    ["Arbitrary<Readonly<{ tags: readonly 'lr-a'[] }>>", "Arbitrary<Readonly<{ tags: readonly ('lr-a' | 'lr-b')[] }>>"],
    ["readonly 'lr-a'[] | undefined", "readonly ('lr-a' | 'lr-b')[] | undefined"],
    ["{ tags: readonly 'lr-a'[] }", "{ tags: readonly ('lr-a' | 'lr-b')[] }"],
  ]) {
    assert.equal(diffPublicApi(typeSnapshot(before), typeSnapshot(after))[0].bump, 'major', before);
  }
});

test('readonly object projections preserve properties, modifiers and every unrelated leaf', () => {
  const array = "readonly ('lr-a' | 'lr-b')[]";
  const before = `Readonly<{ readonly tags?: ${array}; mode: 'static' | 'dynamic'; other: ${array} }>`;
  for (const after of [
    `Readonly<{ readonly tags?: ${array}; mode: 'static' | 'dynamic' }>`,
    `Readonly<{ readonly renamed?: ${array}; mode: 'static' | 'dynamic'; other: ${array} }>`,
    `Readonly<{ readonly tags: ${array}; mode: 'static' | 'dynamic'; other: ${array} }>`,
    `Readonly<{ tags?: ${array}; mode: 'static' | 'dynamic'; other: ${array} }>`,
    `Readonly<{ readonly tags?: readonly ('lr-a' | 'lr-b' | 'lr-c')[]; mode: 'static'; other: ${array} }>`,
    `Readonly<{ readonly tags?: readonly ('lr-a' | 'lr-b' | 'lr-c')[]; mode: 'static' | 'dynamic'; other: readonly 'lr-a'[] }>`,
    `Readonly<{ readonly tags?: readonly ('lr-a' | 'lr-b' | 'lr-c')[]; mode: 'static' | 'dynamic' | 'new'; other: ${array} }>`,
  ]) {
    assert.equal(diffPublicApi(typeSnapshot(before), typeSnapshot(after))[0].bump, 'major', after);
  }
  assert.equal(diffPublicApi(
    typeSnapshot("Readonly<{ inner: { tags: readonly 'lr-a'[] } }>"),
    typeSnapshot("Readonly<{ inner: { tags: readonly ('lr-a' | 'lr-b')[] } }>"),
  )[0].bump, 'major');
});

test('readonly collection widening stays disabled through arbitrary generic alias resolution', () => {
  const before = typeSnapshot('Arbitrary<Tags>');
  const after = typeSnapshot('Arbitrary<MoreTags>');
  before.typeAliases = { Tags: ["readonly 'lr-a'[]"] };
  after.typeAliases = { MoreTags: ["readonly ('lr-a' | 'lr-b')[]"] };
  assert.equal(diffPublicApi(before, after)[0].bump, 'major');
});

test('readonly object widening rejects unsupported member forms and duplicate keys', () => {
  for (const member of [
    'read(): void;',
    '(): void;',
    'new (): object;',
    '[key: string]: unknown;',
    '[Symbol.iterator]: unknown;',
    "tags: readonly 'lr-a'[];",
  ]) {
    assert.equal(diffPublicApi(
      typeSnapshot(`Readonly<{ ${member} tags: readonly 'lr-a'[] }>`),
      typeSnapshot(`Readonly<{ ${member} tags: readonly ('lr-a' | 'lr-b')[] }>`),
    )[0].bump, 'major', member);
  }
});

test('a package-local Readonly declaration does not inherit the standard helper proof', () => {
  const fixture = (tags) => {
    const input = readonlySsrTagsFixture(tags);
    input.declarations.files['dist/ssr.d.ts'] += '\ntype Readonly<T> = { wrapped: T };';
    return normalizePublicApi(input);
  };
  const before = fixture("'lr-a' | 'lr-c'");
  const after = fixture("'lr-a' | 'lr-b' | 'lr-c'");
  assert.equal(before.shadowedReadonly, true);
  assert.equal(after.shadowedReadonly, true);
  const changes = diffPublicApi(before, after);
  const matrices = changes.filter((change) => change.id.endsWith(':LYRA_SSR_SUPPORT_MATRIX:contract'));
  assert.equal(matrices.length, 2);
  assert.ok(matrices.every((change) => change.bump === 'major'));
});

test('treats a real multi-argument generated framework prop type gaining one event as minor', () => {
  // A faithful reproduction of the real generated shape that broke: LyraReactElementProps<Host,
  // PropsUnion, {}, EventMap, EventsUnion, CssPropsUnion, AttrAliases> gaining one member in the
  // EventsUnion argument only.
  const changes = diffPublicApi(
    typeSnapshot(
      "LyraReactElementProps<LyraHeatmap,'accessibleCells'|'annotations'|'data',{},LyraHeatmapEventMap,'lr-cell-click','--lr-heatmap-scale-hi'|'--lr-heatmap-scale-lo',{'cell-size'?:LyraHeatmap['cellSize']}>",
    ),
    typeSnapshot(
      "LyraReactElementProps<LyraHeatmap,'accessibleCells'|'annotations'|'data',{},LyraHeatmapEventMap,'lr-cell-click'|'lr-matrix-geometry-change','--lr-heatmap-scale-hi'|'--lr-heatmap-scale-lo',{'cell-size'?:LyraHeatmap['cellSize']}>",
    ),
  );

  assert.equal(changes[0].bump, 'minor');
});

test('treats the generated framework prop type gaining its first event as minor', () => {
  const changes = diffPublicApi(
    typeSnapshot(
      "LyraReactElementProps<LyraTimeline,'items',{}, {},never,'--lr-timeline-gap',{}>",
    ),
    typeSnapshot(
      "LyraReactElementProps<LyraTimeline,'collision'|'items',{},LyraTimelineEventMap,'lr-cluster-activate','--lr-timeline-cluster-size'|'--lr-timeline-gap',{}>",
    ),
  );

  assert.equal(changes[0].bump, 'minor');
});

test('keeps an arbitrary generic changing from an empty object to a named type breaking', () => {
  const changes = diffPublicApi(
    typeSnapshot('Arbitrary<{},never>'),
    typeSnapshot("Arbitrary<RequiredMap,'event'>"),
  );

  assert.equal(changes[0].bump, 'major');
});

test('resolves a unique type alias before classifying a public member widening', () => {
  const fixture = (memberType, aliasType) => ({
    packageJson: {
      name: '@aceshooting/lyra-ui',
      version: '1.0.0',
      exports: { '.': { types: './dist/lyra.d.ts', default: './dist/lyra.js' } },
    },
    manifest: { modules: [] },
    declarations: {
      named: `${aliasType ? `export type ZoomValue = ${aliasType};\n` : ''}` +
        `export interface HeatmapOptions { radius?: ${memberType}; }\n`,
    },
  });
  const changes = diffPublicApi(
    normalizePublicApi(fixture('number')),
    normalizePublicApi(fixture('ZoomValue', 'number | readonly (readonly [number, number])[]')),
  );

  assert.equal(minimumRequiredBump(changes), 'minor');
  assert.equal(
    changes.some((change) =>
      change.id.includes('HeatmapOptions') && change.bump === 'major'),
    false,
  );
});

test('keeps an ambiguous type alias replacement breaking', () => {
  const before = typeSnapshot('number');
  const after = typeSnapshot('Value');
  after.typeAliases = { Value: ['number|string', 'number|boolean'] };

  assert.equal(diffPublicApi(before, after)[0].bump, 'major');
});

function tupleElementAliasFixture(tuple, {
  alias = '(typeof TAGS)[number]',
  parameters = '',
  extraExports = '',
  payload = 'string | number',
} = {}) {
  return {
    packageJson: {
      name: '@aceshooting/lyra-ui', version: '1.0.0',
      exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
    },
    manifest: { modules: [] },
    declarations: {
      namedEntry: 'dist/index.d.ts',
      named: `export type { Tag } from './tags.js';
        export type { EventMap, FrameworkProps } from './consumer.js'; ${extraExports}`,
      files: {
        'dist/tags.d.ts': `export declare const TAGS: ${tuple};
          export type Tag${parameters} = ${alias};`,
        'dist/consumer.d.ts': `import type { Tag } from './tags.js';
          export interface EventMap { loaded: CustomEvent<{ tag: Tag; value: ${payload} }>; }
          export type FrameworkProps = { onLoaded?: (event: EventMap['loaded']) => void };`,
      },
      packageFiles: ['dist/index.d.ts', 'dist/index.js', 'dist/tags.d.ts', 'dist/consumer.d.ts'],
    },
  };
}

test('projects readonly string tuple elements without propagating tuple insertion breaks', () => {
  const before = normalizePublicApi(tupleElementAliasFixture("readonly ['lr-a', 'lr-c']"));
  const after = normalizePublicApi(tupleElementAliasFixture("readonly ['lr-a', 'lr-b', 'lr-c']"));
  const changes = diffPublicApi(before, after);
  assert.equal(after.entries['named-export:Tag:type'].value, normalizeType('"lr-a"|"lr-b"|"lr-c"'));
  assert.deepEqual(after.typeAliases.Tag, [after.entries['named-export:Tag:type'].value]);
  assert.equal(minimumRequiredBump(changes), 'minor');
  for (const name of ['EventMap', 'FrameworkProps']) {
    assert.ok(changes.some((change) =>
      change.id === `named-export:${name}:dependencies` && change.bump === 'minor'));
  }
  assert.equal(minimumRequiredBump(diffPublicApi(after, before)), 'major');
});

test('tuple element unions ignore ordering and repeated literal elements', () => {
  const before = normalizePublicApi(tupleElementAliasFixture("readonly ['lr-a', 'lr-c']"));
  const after = normalizePublicApi(tupleElementAliasFixture("readonly ['lr-c', 'lr-a', 'lr-c']"));
  assert.deepEqual(diffPublicApi(before, after), []);
  assert.deepEqual(diffPublicApi(after, before), []);
});

test('tuple projection resolves import aliases and namespace-qualified variables', () => {
  for (const [declaration, query] of [
    ["import { TAGS as Registry } from './registry.js';", 'Registry'],
    ["import * as Registry from './registry.js';", 'Registry.TAGS'],
    ['declare namespace Registry { const TAGS: TUPLE; }', 'Registry.TAGS'],
  ]) {
    const fixture = (tuple) => {
      const input = tupleElementAliasFixture(tuple);
      input.declarations.files['dist/registry.d.ts'] = `export declare const TAGS: ${tuple};`;
      input.declarations.files['dist/tags.d.ts'] = `${declaration.replace('TUPLE', tuple)}
        export type Tag = (typeof ${query})[number];`;
      input.declarations.packageFiles.push('dist/registry.d.ts');
      return normalizePublicApi(input);
    };
    assert.equal(minimumRequiredBump(diffPublicApi(
      fixture("readonly ['lr-a', 'lr-c']"),
      fixture("readonly ['lr-a', 'lr-b', 'lr-c']"),
    )), 'minor', query);
  }
});

test('tuple projection preserves raw tuple and fixed-index contracts', () => {
  for (const options of [
    { extraExports: "export { TAGS } from './tags.js';" },
    { alias: 'typeof TAGS' },
    { alias: '(typeof TAGS)[1]' },
    { alias: "(typeof TAGS)['length']" },
    { alias: '{ element: (typeof TAGS)[number]; tuple: typeof TAGS }' },
  ]) {
    const changes = diffPublicApi(
      normalizePublicApi(tupleElementAliasFixture("readonly ['lr-a', 'lr-c']", options)),
      normalizePublicApi(tupleElementAliasFixture("readonly ['lr-a', 'lr-b', 'lr-c']", options)),
    );
    assert.equal(minimumRequiredBump(changes), 'major', JSON.stringify(options));
  }
});

test('tuple projection retains conservative dependencies for unsupported tuple shapes', () => {
  for (const [before, after, options] of [
    ['readonly []', "readonly ['lr-a']", {}],
    ["['lr-a', 'lr-c']", "['lr-a', 'lr-b', 'lr-c']", {}],
    ["readonly ['lr-a', string]", "readonly ['lr-a', 'lr-b', string]", {}],
    ["readonly ['lr-a', ...string[]]", "readonly ['lr-a', 'lr-b', ...string[]]", {}],
    ["readonly ['lr-a', 'lr-c'?]", "readonly ['lr-a', 'lr-b', 'lr-c'?]", {}],
    ["readonly ['lr-a', 'lr-c']", "readonly ['lr-a', 'lr-b', 'lr-c']", { parameters: '<T = unknown>' }],
  ]) {
    assert.equal(minimumRequiredBump(diffPublicApi(
      normalizePublicApi(tupleElementAliasFixture(before, options)),
      normalizePublicApi(tupleElementAliasFixture(after, options)),
    )), 'major', before);
  }
});

test('tuple element additions do not hide narrowing elsewhere in a reachable event contract', () => {
  const before = normalizePublicApi(tupleElementAliasFixture("readonly ['lr-a', 'lr-c']"));
  const after = normalizePublicApi(tupleElementAliasFixture("readonly ['lr-a', 'lr-b', 'lr-c']", {
    payload: 'string',
  }));
  const changes = diffPublicApi(before, after);
  assert.equal(minimumRequiredBump(changes), 'major');
  assert.ok(changes.some((change) =>
    change.id === 'named-export:FrameworkProps:dependencies' && change.bump === 'major'));
});

test('tuple projection leaves unresolved references and duplicate declarations unprojected', () => {
  const unresolved = normalizePublicApi(tupleElementAliasFixture("readonly ['lr-a']", {
    alias: '(typeof Missing)[number]',
  }));
  assert.equal(unresolved.entries['named-export:Tag:type'].value, normalizeType('(typeof Missing)[number]'));
  const fixture = (tuple) => {
    const input = tupleElementAliasFixture(tuple);
    input.declarations.files['dist/tags.d.ts'] += `\nexport declare const TAGS: ${tuple};`;
    return normalizePublicApi(input);
  };
  const before = fixture("readonly ['lr-a', 'lr-c']");
  const after = fixture("readonly ['lr-a', 'lr-b', 'lr-c']");
  assert.equal(after.entries['named-export:Tag:type'].value, normalizeType('(typeof TAGS)[number]'));
  assert.equal(minimumRequiredBump(diffPublicApi(before, after)), 'major');
});

test('tuple projection does not select one ambiguous star re-export authority', () => {
  const fixture = (tuple) => {
    const input = tupleElementAliasFixture(tuple);
    input.declarations.files['dist/tags.d.ts'] = `import { TAGS } from './registry.js';
      export type Tag = (typeof TAGS)[number];`;
    input.declarations.files['dist/registry.d.ts'] = "export * from './a.js'; export * from './b.js';";
    input.declarations.files['dist/a.d.ts'] = `export declare const TAGS: ${tuple};`;
    input.declarations.files['dist/b.d.ts'] = "export declare const TAGS: readonly ['other'];";
    return normalizePublicApi(input);
  };
  const before = fixture("readonly ['lr-a', 'lr-c']");
  const after = fixture("readonly ['lr-a', 'lr-b', 'lr-c']");
  assert.equal(after.entries['named-export:Tag:type'].value, normalizeType('(typeof TAGS)[number]'));
  assert.equal(minimumRequiredBump(diffPublicApi(before, after)), 'major');
});

test('treats a leading-bar single-member union gaining a member as minor', () => {
  const changes = diffPublicApi(
    typeSnapshot("| 'lr-cell-click'"),
    typeSnapshot("| 'lr-cell-click'\n  | 'lr-matrix-geometry-change'"),
  );

  assert.equal(changes[0].bump, 'minor');
});

test('treats a generic argument widening from one leading-bar event to two as minor', () => {
  // Mirrors the real generated shape: LyraReactElementProps<Host, PropsUnion, {}, EventMap,
  // EventsUnion, CssPropsUnion, AttrAliases> -- only the events-union argument changes.
  const changes = diffPublicApi(
    typeSnapshot("Wrap<Host,'a'|'b',{},EventMap,| 'lr-cell-click','--x',{'a'?:X}>"),
    typeSnapshot(
      "Wrap<Host,'a'|'b',{},EventMap,| 'lr-cell-click'\n  | 'lr-matrix-geometry-change','--x',{'a'?:X}>",
    ),
  );

  assert.equal(changes[0].bump, 'minor');
});

test('classifies a reachable declaration gaining a member as minor', () => {
  const changes = diffPublicApi(
    reachableSnapshot('before', { edgeCount: 7, reachable: { 'mod#Row': 'c1' } }, {
      c1: { 'mod#Row:member:a': memberEntry('string') },
    }),
    reachableSnapshot('after', { edgeCount: 7, reachable: { 'mod#Row': 'c2' } }, {
      c2: {
        'mod#Row:member:a': memberEntry('string'),
        'mod#Row:member:b': memberEntry('number'),
      },
    }),
  );

  assert.equal(changes[0].bump, 'minor');
});

test('classifies a reachable declaration LOSING a member as major', () => {
  const changes = diffPublicApi(
    reachableSnapshot('before', { edgeCount: 7, reachable: { 'mod#Row': 'c1' } }, {
      c1: {
        'mod#Row:member:a': memberEntry('string'),
        'mod#Row:member:b': memberEntry('number'),
      },
    }),
    reachableSnapshot('after', { edgeCount: 7, reachable: { 'mod#Row': 'c2' } }, {
      c2: { 'mod#Row:member:a': memberEntry('string') },
    }),
  );

  assert.equal(changes[0].bump, 'major');
});

test('classifies a declaration becoming UNREACHABLE as major', () => {
  const changes = diffPublicApi(
    reachableSnapshot('before', {
      edgeCount: 7,
      reachable: { 'mod#Row': 'c1', 'mod#Gone': 'c1' },
    }, { c1: { 'mod#Row:member:a': memberEntry('string') } }),
    reachableSnapshot('after', { edgeCount: 6, reachable: { 'mod#Row': 'c1' } }, {
      c1: { 'mod#Row:member:a': memberEntry('string') },
    }),
  );

  assert.equal(changes[0].bump, 'major');
});

test('classifies a newly reachable declaration as minor', () => {
  const changes = diffPublicApi(
    reachableSnapshot('before', { edgeCount: 6, reachable: { 'mod#Row': 'c1' } }, {
      c1: { 'mod#Row:member:a': memberEntry('string') },
    }),
    reachableSnapshot('after', {
      edgeCount: 7,
      reachable: { 'mod#Row': 'c1', 'mod#Added': 'c1' },
    }, { c1: { 'mod#Row:member:a': memberEntry('string') } }),
  );

  assert.equal(changes[0].bump, 'minor');
});

test('falls back to the edge count when a snapshot predates the reachable map', () => {
  // A baseline produced by an older release has no `reachable`, so the comparison degrades to the
  // count rule rather than failing or silently passing.
  const changes = diffPublicApi(
    reachableSnapshot('before', { edgeCount: 7 }, {}),
    reachableSnapshot('after', { edgeCount: 9 }, {}),
  );
  assert.equal(changes[0].bump, 'minor');

  const shrunk = diffPublicApi(
    reachableSnapshot('before', { edgeCount: 9 }, {}),
    reachableSnapshot('after', { edgeCount: 7 }, {}),
  );
  assert.equal(shrunk[0].bump, 'major');
});
