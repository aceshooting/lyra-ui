import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  COMPANION_MANIFESTS,
  companionForTag,
  companionTagSince,
  mergeManifests,
  stampCompanionManifestsSource,
  unreleasedCompanionSinceFindings,
} from './companion-manifests.mjs';

test('names each companion element once, with a family and import path', () => {
  const tags = COMPANION_MANIFESTS.flatMap((companion) => companion.tags);
  assert.equal(new Set(tags).size, tags.length);
  for (const companion of COMPANION_MANIFESTS) {
    assert.match(companion.importPath, new RegExp(`^${companion.package}/`, 'u'));
    assert.match(companion.classImportPath, new RegExp(`^${companion.package}/`, 'u'));
    assert.ok(companion.family && companion.status && companion.since);
    for (const tag of companion.tags) assert.ok(companionTagSince(companion, tag));
  }
  assert.equal(companionForTag('lr-gen-view')?.directory, 'lyra-gen');
  assert.equal(companionForTag('lr-live-chat')?.directory, 'lyra-live');
  assert.equal(companionForTag('lr-button'), undefined);
});

test('stampCompanionManifestsSource stamps only unreleased tags of released companions', () => {
  const source = readFileSync(new URL('./companion-manifests.mjs', import.meta.url), 'utf8');
  assert.equal(
    stampCompanionManifestsSource(source, new Map([['@aceshooting/lyra-gen', '3.0.0']])),
    source,
    'an unrelated companion release leaves lyra-docs unreleased',
  );
  const stamped = stampCompanionManifestsSource(source, new Map([['@aceshooting/lyra-docs', '0.12.0']]));
  const manifestBlock = stamped.slice(
    stamped.indexOf('export const COMPANION_MANIFESTS'),
    stamped.indexOf('\n]);') + 4,
  );
  assert.match(manifestBlock, /'lr-xlsx-editor':[\s\S]*?since: '0\.12\.0'/u);
  assert.doesNotMatch(manifestBlock, /since: 'unreleased'/u);
  assert.throws(
    () => stampCompanionManifestsSource(source, new Map([['@aceshooting/lyra-docs', '0.12.0-beta.1']])),
    /invalid version/u,
  );
});

test('unreleasedCompanionSinceFindings rejects since="unreleased" on untagged release versions', () => {
  const manifest = {
    modules: [{ declarations: [{ customElement: true, tagName: 'lr-xlsx-editor', since: 'unreleased' }] }],
  };
  assert.deepEqual(unreleasedCompanionSinceFindings(manifest, { directory: 'lyra-docs', version: '0.11.0', isTagged: true }), []);
  const findings = unreleasedCompanionSinceFindings(manifest, { directory: 'lyra-docs', version: '0.12.0', isTagged: false });
  assert.equal(findings.length, 1);
  assert.match(findings[0], /lr-xlsx-editor.*since="unreleased".*0\.12\.0/u);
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
