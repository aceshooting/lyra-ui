import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPANION_MANIFESTS, companionForTag, mergeManifests } from './companion-manifests.mjs';

test('names each companion element once, with a family and import path', () => {
  const tags = COMPANION_MANIFESTS.flatMap((companion) => companion.tags);
  assert.equal(new Set(tags).size, tags.length);
  for (const companion of COMPANION_MANIFESTS) {
    assert.match(companion.importPath, new RegExp(`^${companion.package}/`, 'u'));
    assert.match(companion.classImportPath, new RegExp(`^${companion.package}/`, 'u'));
    assert.ok(companion.family && companion.status && companion.since);
  }
  assert.equal(companionForTag('lr-gen-view')?.directory, 'lyra-gen');
  assert.equal(companionForTag('lr-live-chat')?.directory, 'lyra-live');
  assert.equal(companionForTag('lr-button'), undefined);
});

test('merges companion modules after the base, under their package directory', () => {
  const merged = mergeManifests(
    { schemaVersion: '2.0.0', modules: [{ path: 'src/a.ts' }] },
    [{ directory: 'lyra-x', manifest: { modules: [{ path: 'src/b.ts' }] } }],
  );
  assert.deepEqual(merged.modules.map((module) => module.path), ['src/a.ts', 'lyra-x/src/b.ts']);
});

test('moves every reference to a companion module with it, relative specifiers included', () => {
  const module = (reference) => ({ declaration: { name: 'X', module: reference } });
  const merged = mergeManifests({ modules: [] }, [{ directory: 'lyra-x', manifest: { modules: [
    { path: '/src/docx/editor.ts', exports: [
      module('./editor.class.js'), module('/src/docx/editor.class.ts'), module('../strings.js'), module('./unlisted.js'),
      module('../../../outside.js'), module('src/elsewhere.ts'),
      { declaration: { name: 'Base', package: '@aceshooting/lyra-ui', module: './editor.class.js' } },
    ] },
    { path: 'src/docx/editor.class.ts' }, { path: 'src/strings.ts' },
  ] } }]);
  assert.deepEqual(merged.modules.map((entry) => entry.path), ['lyra-x/src/docx/editor.ts', 'lyra-x/src/docx/editor.class.ts', 'lyra-x/src/strings.ts']);
  assert.deepEqual(merged.modules[0].exports.map((entry) => entry.declaration.module), [
    'lyra-x/src/docx/editor.class.ts', 'lyra-x/src/docx/editor.class.ts', 'lyra-x/src/strings.ts', 'lyra-x/src/docx/unlisted.js',
    '../../../outside.js', 'src/elsewhere.ts', './editor.class.js',
  ]);
});
