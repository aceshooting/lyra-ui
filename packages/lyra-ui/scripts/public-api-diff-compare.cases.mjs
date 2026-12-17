import assert from 'node:assert/strict';
import test from 'node:test';
import { diffPublicApi, minimumRequiredBump, normalizePublicApi } from './public-api-diff.mjs';
import './public-api-diff-inheritance.cases.mjs';
import './public-api-diff-exports.cases.mjs';
import './public-api-diff-references.cases.mjs';
import './public-api-diff-widening.cases.mjs';
import './public-api-diff-members.cases.mjs';

function declarationCommentFixture(geometryMembers) {
  return {
    packageJson: {
      name: '@aceshooting/lyra-ui', version: '1.0.0',
      exports: { '.': './dist/geometry.js' },
    },
    manifest: { modules: [] },
    declarations: {
      named: "export type { Geometry, GeometryEvents } from './geometry.js';",
      files: {
        'dist/bounds.d.ts': 'export interface Bounds { value: number; }',
        'dist/geometry.d.ts': `import type { Bounds as ImportedBounds } from './bounds.js';
          export type Geometry = { ${geometryMembers} };
          export interface GeometryEvents { 'lr-geometry-change': CustomEvent<Geometry>; }
          declare global {
            interface HTMLElementEventMap { 'lr-geometry-change': CustomEvent<Geometry>; }
          }`,
      },
      packageFiles: ['dist/bounds.d.ts', 'dist/geometry.d.ts', 'dist/geometry.js'],
    },
  };
}

test('declaration comments do not become members or alter reachable type contracts', () => {
  const clean = declarationCommentFixture(`
    cellSize: number;
    cellWidth?: number;
    nested?: { bounds: ImportedBounds };
    literal?: '/* literal; { < > } */';
    url?: 'https://example.test/cell;size';
    staticTemplate?: \`/* static; */ // tail\`;
    label?: \`cell-\${string}\`;
  `);
  const documented = declarationCommentFixture(`
    /** Cell pitch; café 🚀; unmatched { < ' punctuation. */
    cellSize: /* inline; } > */ number;
    /** Painted bounds; omitted for default cells. */ cellWidth?: number;
    // Nested bounds; unmatched } > ' punctuation.
    nested?: { /* Coordinates; } < */ bounds: ImportedBounds };
    literal?: '/* literal; { < > } */';
    url?: 'https://example.test/cell;size';
    staticTemplate?: \`/* static; */ // tail\`;
    label?: \`cell-\${/* interpolation; } > */ string}\`;
  `);
  const before = normalizePublicApi(clean);
  const after = normalizePublicApi(documented);
  assert.deepEqual(after, before);
  assert.deepEqual(diffPublicApi(before, after), []);
  assert.deepEqual(diffPublicApi(after, before), []);
  assert.ok(after.entries['named-export:Geometry:property:cellWidth']);
  assert.ok(Object.keys(after.entries).every((key) => !key.includes('omitted for default cells')));
});

test('commented optional type members remain additive through event dependencies', () => {
  const before = normalizePublicApi(declarationCommentFixture(`
    cellSize: number;
    /** Custom painted bounds; omitted for the default separators. */ cellWidth?: number;
  `));
  const after = normalizePublicApi(declarationCommentFixture(`
    cellSize: number;
    /** Vertical row pitch; omitted when it equals cellSize. */ rowHeight?: number;
    /** Painted bounds; present for rectangular rows, omitted for default cells. */ cellWidth?: number;
  `));
  const changes = diffPublicApi(before, after);
  assert.equal(minimumRequiredBump(changes), 'minor');
  assert.ok(changes.every((change) => change.bump !== 'major'));
  assert.ok(after.entries['named-export:Geometry:property:rowHeight']);
  assert.equal(minimumRequiredBump(diffPublicApi(after, before)), 'major');
});

test('ignoring declaration comments preserves real member and literal breaking changes', () => {
  const members = `
    /** Custom painted bounds; omitted for default cells. */ cellWidth?: number;
    literal: '/* original; */';
    url: 'https://example.test/original;';
    template: \`/* original; */ // original;\`;
  `;
  const before = normalizePublicApi(declarationCommentFixture(members));
  for (const changed of [
    members.replace('cellWidth?: number;', 'cellWidth?: string;'),
    members.replace('cellWidth?: number;', ''),
    members.replace('/* original; */', '/* changed; */'),
    members.replace('https://example.test/original;', 'https://example.test/changed;'),
    members.replace('template: `/* original; */', 'template: `/* changed; */'),
    members.replace('// original;', '// changed;'),
  ]) {
    assert.equal(
      minimumRequiredBump(diffPublicApi(before, normalizePublicApi(declarationCommentFixture(changed)))),
      'major',
      changed,
    );
  }
});

test('classifies the first generated CSS names as additive for framework consumers', () => {
  const snapshot = (type, field = 'cssNames') => normalizePublicApi({
    packageJson: { name: 'sample', version: '1.0.0', exports: { './framework-types': './dist/framework-types.js' } },
    manifest: { modules: [] },
    declarations: { files: { 'dist/framework-types.d.ts': [
      `export interface LyraComponentTypeMap { 'lr-sample': { ${field}: ${type} } }`,
      "export type Consumer = LyraComponentTypeMap['lr-sample'];",
    ].join('\n') }, packageFiles: ['dist/framework-types.js', 'dist/framework-types.d.ts'] },
  });
  const compare = (before, after, field) => diffPublicApi(snapshot(before, field), snapshot(after, field));
  const first = compare('never', "'--lr-label' | '--lr-size'");
  assert.equal(first.find(change => change.id.endsWith(':Consumer:dependencies'))?.bump, 'minor');
  assert.equal(minimumRequiredBump(first), 'minor');
  assert.equal(minimumRequiredBump(compare("'--lr-size'", 'never')), 'major');
  assert.equal(minimumRequiredBump(compare('never', 'string')), 'major');
  assert.equal(minimumRequiredBump(compare('never', "'--lr-size'", 'result')), 'major');
});

function literalAliasFixture(body, extra = {}) {
  const files = { 'dist/index.d.ts': body, ...extra };
  return normalizePublicApi({
    packageJson: { name: 'literal-alias', version: '1.0.0', exports: { '.': './dist/index.js' } },
    manifest: { modules: [] },
    declarations: { namedEntry: 'dist/index.d.ts', files, packageFiles: Object.keys(files) },
  });
}

test('only equal resolved finite string aliases preserve their direct type contract', () => {
  const before = literalAliasFixture("export type Mode = 'auto' | 'none' | 'both';");
  const imported = "import type { Native as Base } from './native.js'; export type Mode = 'auto' | Base;";
  const after = literalAliasFixture(imported, { 'dist/native.d.ts': "export type Native = 'both' | 'none';" });
  const root = ['named-export:Mode:type', 'subpath-export:.:Mode:contract'];
  const changes = diffPublicApi(before, after);
  assert.ok(!changes.some(change => root.includes(change.id)));
  assert.ok(changes.some(change => change.id.endsWith(':Mode:dependencies')),
    'the new dependency edge remains observable');
  const narrow = literalAliasFixture(imported, { 'dist/native.d.ts': "export type Native = 'none';" });
  assert.ok(diffPublicApi(before, narrow).some(change => root.includes(change.id) && change.bump === 'major'));

  for (const [source, files] of [
    ["import type { Native } from 'external'; export type Mode = Native;", {}],
    ["import type { Native } from './unknown.js'; export type Mode = Native;", {}],
    ["export type Mode = Loop; type Loop = Mode;", {}],
    ["type Box<T> = 'auto' | 'none' | 'both'; export type Mode = Box<unknown>;", {}],
    ["import type { Native } from './barrel.js'; export type Mode = Native;", {
      'dist/barrel.d.ts': "export * from './a.js'; export * from './b.js';",
      'dist/a.d.ts': "export type Native = 'auto' | 'none' | 'both';",
      'dist/b.d.ts': "export type Native = 'auto' | 'none';",
    }],
  ]) {
    assert.ok(diffPublicApi(before, literalAliasFixture(source, files))
      .some(change => root.includes(change.id) && change.bump === 'major'));
  }

  const stars = "export * from './a.js'; export * from './b.js';";
  const ambiguous = type => literalAliasFixture(stars, {
    'dist/a.d.ts': type, 'dist/b.d.ts': "export type Mode = 'unrelated';",
  });
  // An ambiguous route gets no literal-set proof. Extracting a uniquely defined local alias is
  // still structurally the same declaration, but the alias carrying a different set is not.
  assert.ok(!diffPublicApi(ambiguous("export type Mode = 'a' | 'b';"),
    ambiguous("type Local = 'a' | 'b'; export type Mode = Local;"))
    .some(change => root.includes(change.id) && change.bump === 'major'));
  assert.ok(diffPublicApi(ambiguous("export type Mode = 'a' | 'b';"),
    ambiguous("type Local = 'a'; export type Mode = Local;"))
    .some(change => root.includes(change.id) && change.bump === 'major'));

  // The original declaration still exists, so pointing at a same-named one elsewhere is a
  // rewiring rather than a move.
  const keep = literalAliasFixture(`${imported} export type { Native as Kept } from './native.js';`,
    { 'dist/native.d.ts': "export type Native = 'both' | 'none';" });
  const rewiredKept = literalAliasFixture(
    `${imported.replace('./native.js', './replacement.js')} export type { Native as Kept } from './native.js';`,
    {
      'dist/native.d.ts': "export type Native = 'both' | 'none';",
      'dist/replacement.d.ts': "export type Native = 'both' | 'none';",
    },
  );
  assert.ok(diffPublicApi(keep, rewiredKept).some(change => change.id.endsWith(':Mode:dependencies') &&
    change.bump === 'major'), 'an equal literal set cannot hide a replaced dependency');
});
